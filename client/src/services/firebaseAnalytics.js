import {
  SHIFT_END_TIME,
  SHIFT_START_TIME,
  LATE_DEDUCTION_EVERY_NTH,
  MAX_DAILY_GATE_PASS_MINUTES,
  MAX_MONTHLY_GATE_PASS_MINUTES,
  MONTHLY_LATE_LIMIT_MINUTES,
  calcGatePassMinutes,
  calcServiceMonths,
  enrichUsers,
  formatDateISO,
  getAllDocs,
  getDocsForEmployee,
  getMonthlyLateSummary,
  normalizeDateStr,
  timeToMinutes,
} from './firebaseCore';

function getRecentDates(days = 14) {
  const list = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    list.push(formatDateISO(d));
  }
  return list;
}

function getMonthRange(fromMonth, toMonth, fallbackMonths = 6) {
  const now = new Date();
  if (fromMonth && toMonth) {
    const [fy, fm] = fromMonth.split('-').map(Number);
    const [ty, tm] = toMonth.split('-').map(Number);
    const res = [];
    let y = fy;
    let m = fm;
    while (y < ty || (y === ty && m <= tm)) {
      res.push(`${y}-${String(m).padStart(2, '0')}`);
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
      if (res.length > 36) break;
    }
    return res;
  }
  const res = [];
  for (let i = fallbackMonths - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    res.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  return res;
}

export async function getDashboardStats(currentUser, days = 14) {
  const today = formatDateISO();
  const currentMonth = today.slice(0, 7);
  const isHR = currentUser.role === 'hr';
  const [rawUsers, allAtt, allLeaves, allNotifs, allAdj] = await Promise.all([
    getAllDocs('users'),
    isHR ? getAllDocs('attendance') : getDocsForEmployee('attendance', currentUser.id),
    isHR ? getAllDocs('leave_requests') : getDocsForEmployee('leave_requests', currentUser.id),
    isHR ? getAllDocs('notifications') : getDocsForEmployee('notifications', currentUser.id),
    isHR
      ? getAllDocs('employee_adjustments').catch(() => [])
      : getDocsForEmployee('employee_adjustments', currentUser.id).catch(() => []),
  ]);
  const users = await enrichUsers(rawUsers);
  const employees = users.filter((u) => u.role === 'employee');

  if (currentUser.role === 'hr') {
    const todayAtt = allAtt.filter((a) => a.date === today);
    const presentToday = todayAtt.filter((a) => a.status === 'present').length;
    const halfDayToday = todayAtt.filter((a) => a.status === 'half_day').length;
    const absentToday = todayAtt.filter((a) => a.status === 'absent').length;
    const holidayToday = todayAtt.filter((a) => a.status === 'holiday').length;
    const weekoffToday = todayAtt.filter((a) => a.status === 'weekoff').length;
    const manualLeaveToday = todayAtt.filter((a) => a.status === 'leave').length;
    const lateArrivalsToday = todayAtt.filter((a) => Number(a.late_minutes || 0) > 10).length;
    const approvedLeaveTodayIds = new Set(
      allLeaves
        .filter((l) => l.status === 'approved' && l.start_date <= today && l.end_date >= today)
        .map((l) => l.employee_id)
    );
    todayAtt.forEach((a) => {
      if (a.status === 'leave') approvedLeaveTodayIds.add(a.employee_id);
    });
    const onLeaveToday = approvedLeaveTodayIds.size;
    const unmarkedToday = Math.max(employees.length - todayAtt.length, 0);

    const empMap = new Map(employees.map((e) => [e.id, e]));
    const missingPunchList = todayAtt
      .filter((a) => (a.status === 'present' || a.status === 'half_day') && a.entry_time && !a.exit_time)
      .map((a) => {
        const emp = empMap.get(a.employee_id) || {};
        return {
          ...a,
          employee_name: emp.name || 'Employee',
          employee_code: emp.employee_code || '',
          department: emp.department || '',
        };
      });

    const lateArrivalsList = todayAtt
      .filter((a) => Number(a.late_minutes || 0) > 10)
      .map((a) => {
        const emp = empMap.get(a.employee_id) || {};
        return {
          ...a,
          employee_name: emp.name || 'Employee',
          employee_code: emp.employee_code || '',
          department: emp.department || '',
        };
      });

    const shiftEndMins = timeToMinutes(SHIFT_END_TIME) || 1050;
    const earlyCheckoutsList = todayAtt
      .filter((a) => {
        const ex = timeToMinutes(a.exit_time);
        return ex != null && ex < shiftEndMins - 15;
      })
      .map((a) => {
        const emp = empMap.get(a.employee_id) || {};
        return {
          ...a,
          employee_name: emp.name || 'Employee',
          employee_code: emp.employee_code || '',
          department: emp.department || '',
        };
      });

    const pendingLeaves = allLeaves.filter((l) => l.status === 'pending').length;
    const unreadNotifications = allNotifs.filter(
      (n) => n.recipient_role === 'hr' && !n.is_read
    ).length;

    const recentDates = getRecentDates(days);
    const dailyTrend = recentDates.map((d) => {
      const recs = allAtt.filter((a) => a.date === d);
      const workingRecs = recs.filter((a) => a.status !== 'weekoff' && a.status !== 'holiday');
      const present = workingRecs.filter((a) => a.status === 'present').length;
      const halfDay = workingRecs.filter((a) => a.status === 'half_day').length;
      const absent = workingRecs.filter((a) => a.status === 'absent').length;
      return {
        date: d,
        label: d.slice(5),
        present,
        halfDay,
        absent,
        rate:
          workingRecs.length > 0
            ? Math.round(((present + halfDay * 0.5) / workingRecs.length) * 100)
            : 0,
      };
    });

    const presentTotal = allAtt.filter((a) => a.status === 'present').length;
    const halfDayTotal = allAtt.filter((a) => a.status === 'half_day').length;
    const absentTotal = allAtt.filter((a) => a.status === 'absent').length;
    const totalAll = presentTotal + halfDayTotal + absentTotal;
    const overallRate =
      totalAll > 0 ? Math.round(((presentTotal + halfDayTotal * 0.5) / totalAll) * 100) : 0;

    const employeeRates = employees.slice(0, 15).map((e) => {
      const recs = allAtt.filter(
        (a) => a.employee_id === e.id && a.status !== 'weekoff' && a.status !== 'holiday'
      );
      const p = recs.filter((a) => a.status === 'present').length;
      const h = recs.filter((a) => a.status === 'half_day').length;
      return {
        id: e.id,
        name: e.name,
        employee_code: e.employee_code,
        rate: recs.length > 0 ? Math.round(((p + h * 0.5) / recs.length) * 100) : 0,
      };
    });

    // Live Department-wise Attendance chart stats (working days only, excludes weekoff/holiday)
    const hrDeptMap = new Map();
    for (const a of allAtt) {
      if (a.status === 'weekoff' || a.status === 'holiday') continue;
      const emp = empMap.get(a.employee_id);
      if (!emp) continue;
      const dept = emp.department || 'General';
      if (!hrDeptMap.has(dept)) {
        hrDeptMap.set(dept, { department: dept, present: 0, halfDay: 0, absent: 0, total: 0 });
      }
      const dEntry = hrDeptMap.get(dept);
      if (a.status === 'present') {
        dEntry.present += 1;
        dEntry.total += 1;
      } else if (a.status === 'half_day') {
        dEntry.halfDay += 1;
        dEntry.total += 1;
      } else if (a.status === 'absent') {
        dEntry.absent += 1;
        dEntry.total += 1;
      }
    }
    const departmentStats = Array.from(hrDeptMap.values())
      .map((d) => ({
        ...d,
        rate: d.total > 0 ? Math.round(((d.present + d.halfDay * 0.5) / d.total) * 100) : 0,
      }))
      .sort((a, b) => a.department.localeCompare(b.department));

    // Live Shift-wise Attendance stats
    const hrShiftMap = new Map();
    for (const a of allAtt) {
      if (a.status === 'weekoff' || a.status === 'holiday') continue;
      const emp = empMap.get(a.employee_id);
      if (!emp) continue;
      const shiftName =
        emp.shift_name ||
        (String(emp.category || 'S').toUpperCase() === 'W'
          ? 'Worker (08:00 - 18:00)'
          : 'General (09:00 - 17:30)');
      if (!hrShiftMap.has(shiftName)) {
        hrShiftMap.set(shiftName, { shift_name: shiftName, total: 0, present: 0, halfDay: 0, absent: 0 });
      }
      const sEntry = hrShiftMap.get(shiftName);
      if (a.status === 'present') {
        sEntry.present += 1;
        sEntry.total += 1;
      } else if (a.status === 'half_day') {
        sEntry.halfDay += 1;
        sEntry.total += 1;
      } else if (a.status === 'absent') {
        sEntry.absent += 1;
        sEntry.total += 1;
      }
    }
    const shiftStats = Array.from(hrShiftMap.values())
      .map((s) => ({
        ...s,
        rate: s.total > 0 ? Math.round(((s.present + s.halfDay * 0.5) / s.total) * 100) : 0,
      }))
      .sort((a, b) => a.shift_name.localeCompare(b.shift_name));

    // Live Overtime Summary for currentMonth (Workers ONLY, whole hours after 06:00 PM)
    const overtimeEntries = allAtt
      .filter((a) => {
        if (!String(a.date || '').startsWith(currentMonth)) return false;
        const emp = empMap.get(a.employee_id);
        if (!emp || String(emp.category || 'S').toUpperCase() !== 'W') return false;
        return Math.floor(Number(a.overtime_minutes || 0) / 60) >= 1;
      })
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .map((a) => {
        const emp = empMap.get(a.employee_id) || {};
        const wholeMins = Math.floor(Number(a.overtime_minutes || 0) / 60) * 60;
        return {
          id: a.id || `${a.employee_id}_${a.date}`,
          employee_id: a.employee_id,
          name: emp.name || 'Worker',
          employee_code: emp.employee_code || '',
          date: a.date,
          overtime_from: a.overtime_from || '18:00',
          overtime_to: a.overtime_to || '',
          overtime_minutes: wholeMins,
        };
      });

    const otByWorker = new Map();
    for (const o of overtimeEntries) {
      if (!otByWorker.has(o.employee_id)) {
        otByWorker.set(o.employee_id, {
          id: o.employee_id,
          name: o.name,
          employee_code: o.employee_code,
          days: 0,
          overtime_minutes: 0,
        });
      }
      const w = otByWorker.get(o.employee_id);
      w.days += 1;
      w.overtime_minutes += o.overtime_minutes;
    }
    const overtimeList = Array.from(otByWorker.values()).sort(
      (a, b) => b.overtime_minutes - a.overtime_minutes
    );

    // Live monthly payroll & policy summary (Rules 5–11)
    const monthReport = await getMonthlyHRReport(currentMonth).catch(() => null);
    const bonusEligibleCount = monthReport
      ? monthReport.rows.filter((r) => r.attendanceExtraDays > 0).length
      : 0;
    const gatePassExceededCount = monthReport
      ? monthReport.rows.filter((r) => r.gatePassExceeded).length
      : 0;
    const lateRuleDeductionsCount = monthReport
      ? monthReport.rows.filter((r) => r.lateHalfDays > 0).length
      : 0;
    const payrollSummary = monthReport
      ? monthReport.rows.map((r) => ({
          ...r,
          presentDays: r.workingDays,
          halfDayDays: r.halfDayCount || 0,
          approvedLeaveDays: r.leaveDays || 0,
          payableDays: r.paidDays ?? r.workingDays,
        }))
      : [];

    const pendingApprovalsList = allLeaves
      .filter((l) => l.status === 'pending')
      .slice(0, 10)
      .map((l) => {
        const emp = empMap.get(l.employee_id) || {};
        return {
          ...l,
          employee_name: emp.name || 'Employee',
          employee_code: emp.employee_code || '',
          department: emp.department || '',
        };
      });

    return {
      role: 'hr',
      today,
      currentMonth,
      shiftStartTime: SHIFT_START_TIME,
      shiftEndTime: SHIFT_END_TIME,
      monthlyLateLimit: MONTHLY_LATE_LIMIT_MINUTES,
      summary: {
        totalEmployees: employees.length,
        presentToday,
        halfDayToday,
        absentToday,
        lateArrivalsToday,
        onLeaveToday,
        holidayToday,
        weekoffToday,
        bonusEligibleCount,
        gatePassExceededCount,
        lateRuleDeductionsCount,
        missingPunchCount: missingPunchList.length,
        unmarkedToday,
        pendingLeaves,
        unreadNotifications,
        overallRate,
      },
      statusBreakdown: [
        { name: 'Present', value: presentTotal },
        { name: 'Half Day', value: halfDayTotal },
        { name: 'Absent', value: absentTotal },
      ],
      dailyTrend,
      employeeRates,
      punctualityAnalytics: [
        {
          name: 'On-Time Check-ins',
          value: Math.max(presentToday + halfDayToday - lateArrivalsToday, 0),
        },
        { name: 'Late Arrivals', value: lateArrivalsToday },
        { name: 'Early Exits', value: earlyCheckoutsList.length },
      ],
      leaveAnalytics: [
        {
          name: 'Casual Leave',
          value:
            allLeaves.filter((l) => (l.leave_type || 'casual') === 'casual').length +
            allAtt.filter((a) => a.status === 'leave' && /casual/i.test(a.note || '')).length,
        },
        {
          name: 'Sick Leave',
          value:
            allLeaves.filter((l) => l.leave_type === 'sick').length +
            allAtt.filter((a) => a.status === 'leave' && /sick/i.test(a.note || '')).length,
        },
        {
          name: 'Earned Leave',
          value:
            allLeaves.filter((l) => l.leave_type === 'earned').length +
            allAtt.filter((a) => a.status === 'leave' && /earned/i.test(a.note || '')).length,
        },
        { name: 'Pending', value: pendingLeaves },
      ],
      operations: {
        lateArrivalsList,
        earlyCheckoutsList,
        missingPunchList,
        leaveSummary: {
          pending: pendingLeaves,
          approved: allLeaves.filter((l) => l.status === 'approved').length,
        },
        pendingApprovalsList,
        todayAttendanceList: todayAtt.map((a) => {
          const emp = empMap.get(a.employee_id) || {};
          return {
            ...a,
            employee_name: emp.name || 'Employee',
            employee_code: emp.employee_code || '',
            department: emp.department || '',
          };
        }),
        departmentStats,
        overtimeList,
        overtimeEntries,
        shiftStats,
        upcomingHolidays: [],
        upcomingEvents: [],
        newJoiners: [],
        payrollSummary,
      },
    };
  }

  // Employee Dashboard
  const myAtt = allAtt.filter((a) => a.employee_id === currentUser.id);
  const myLeaves = allLeaves.filter((l) => l.employee_id === currentUser.id);
  const myAdj = allAdj.filter((a) => a.employee_id === currentUser.id);

  const presentDays = myAtt.filter((a) => a.status === 'present').length;
  const halfDayDays = myAtt.filter((a) => a.status === 'half_day').length;
  const absentDays = myAtt.filter((a) => a.status === 'absent').length;

  const fullDayDelta = myAdj.reduce((s, a) => s + Number(a.full_day_delta || 0), 0);
  const halfDayDelta = myAdj.reduce((s, a) => s + Number(a.half_day_delta || 0), 0);
  const absentDelta = myAdj.reduce((s, a) => s + Number(a.absent_delta || 0), 0);

  const effectivePresentDays = Math.max(presentDays + fullDayDelta, 0);
  const effectiveHalfDayDays = Math.max(halfDayDays + halfDayDelta, 0);
  const effectiveAbsentDays = Math.max(absentDays + absentDelta, 0);
  const effectiveTotal = effectivePresentDays + effectiveHalfDayDays + effectiveAbsentDays;
  const attendanceRate =
    effectiveTotal > 0
      ? Math.round(((effectivePresentDays + effectiveHalfDayDays * 0.5) / effectiveTotal) * 100)
      : 0;

  const todayRecord = myAtt.find((a) => a.date === today) || null;
  const isWorker = String(currentUser.category || 'S').toUpperCase() === 'W';
  const myMonthAtt = myAtt.filter((a) => String(a.date || '').startsWith(currentMonth));
  // Staff (S) have NO overtime; Workers (W) earn whole hours only
  const monthlyOvertimeMinutes = isWorker
    ? myMonthAtt.reduce((s, a) => s + Math.floor(Number(a.overtime_minutes || 0) / 60) * 60, 0)
    : 0;
  const monthlyGatePassMinutes = myMonthAtt.reduce((s, a) => s + calcGatePassMinutes(a), 0);
  const monthlyGatePassExcessMinutes = Math.max(
    0,
    monthlyGatePassMinutes - MAX_MONTHLY_GATE_PASS_MINUTES
  );

  const monthlyLateSummary = await getMonthlyLateSummary(currentUser.id, currentMonth);
  const recentDates = getRecentDates(days);
  const dailyTrend = recentDates.map((d) => {
    const rec = myAtt.find((a) => a.date === d);
    return {
      date: d,
      label: d.slice(5),
      present: rec?.status === 'present' ? 1 : 0,
      halfDay: rec?.status === 'half_day' ? 1 : 0,
      absent: rec?.status === 'absent' ? 1 : 0,
    };
  });

  return {
    role: 'employee',
    today,
    shiftStartTime: SHIFT_START_TIME,
    shiftEndTime: SHIFT_END_TIME,
    monthlyLateSummary,
    summary: {
      presentDays: effectivePresentDays,
      halfDayDays: effectiveHalfDayDays,
      absentDays: effectiveAbsentDays,
      totalDays: effectiveTotal,
      attendanceRate,
      todayStatus: todayRecord?.status || 'unmarked',
      todayEntryTime: todayRecord?.entry_time || null,
      todayExitTime: todayRecord?.exit_time || null,
      todayLunchOut: todayRecord?.lunch_out || null,
      todayLunchIn: todayRecord?.lunch_in || null,
      todayTeaOut: todayRecord?.tea_out || null,
      todayTeaIn: todayRecord?.tea_in || null,
      todayGatePassOut: todayRecord?.gate_pass_out || null,
      todayGatePassIn: todayRecord?.gate_pass_in || null,
      todayGatePassReason: todayRecord?.gate_pass_reason || '',
      todayGatePassApprovedBy: todayRecord?.gate_pass_approved_by || '',
      todayLateMinutes: Number(todayRecord?.late_minutes || 0),
      todayWorkedMinutes: todayRecord?.worked_minutes != null ? Number(todayRecord.worked_minutes) : null,
      todayOvertimeFrom: todayRecord?.overtime_from || null,
      todayOvertimeTo: todayRecord?.overtime_to || null,
      todayOvertimeMinutes: Number(todayRecord?.overtime_minutes || 0),
      monthlyOvertimeMinutes,
      monthlyGatePassMinutes,
      monthlyGatePassExcessMinutes,
      todayMarkedByRole: todayRecord?.marked_by_role || null,
      pendingLeaves: myLeaves.filter((l) => l.status === 'pending').length,
      approvedLeaves: myLeaves.filter((l) => l.status === 'approved').length,
      rejectedLeaves: myLeaves.filter((l) => l.status === 'rejected').length,
    },
    adjustments: myAdj,
    approvedLeavesList: myLeaves.filter((l) => l.status === 'approved'),
    statusBreakdown: [
      { name: 'Present', value: presentDays },
      { name: 'Half Day', value: halfDayDays },
      { name: 'Absent', value: absentDays },
    ],
    dailyTrend,
  };
}

export async function getHRAnalytics(params = {}) {
  const [rawUsers, allAtt, allLeaves, allHolidays] = await Promise.all([
    getAllDocs('users'),
    getAllDocs('attendance'),
    getAllDocs('leave_requests'),
    getAllDocs('holidays'),
  ]);
  const users = await enrichUsers(rawUsers);
  let employees = users.filter((u) => u.role === 'employee');

  if (params.department && params.department !== 'all') {
    employees = employees.filter((u) => u.department === params.department);
  }
  if (params.category && params.category !== 'all') {
    employees = employees.filter((u) => (u.category || 'S') === params.category);
  }

  const activeUsers = employees.filter((u) => (u.employment_status || 'active') === 'active');
  const today = formatDateISO();
  const effectiveMonths = getMonthRange(params.fromMonth, params.toMonth, 6);
  const fromMonth = effectiveMonths[0];
  const toMonth = effectiveMonths[effectiveMonths.length - 1];

  const todayAtt = allAtt.filter((a) => a.date === today);
  const empIds = new Set(activeUsers.map((u) => u.id));
  const presentToday = todayAtt.filter((a) => empIds.has(a.employee_id) && (a.status === 'present' || a.status === 'half_day')).length;
  const absentToday = todayAtt.filter((a) => empIds.has(a.employee_id) && a.status === 'absent').length;
  const isHolidayToday = allHolidays.some((h) => h.date === today && h.status !== 'inactive');
  const offHolVacToday = isHolidayToday
    ? activeUsers.length
    : allLeaves.filter((l) => empIds.has(l.employee_id) && l.status === 'approved' && l.start_date <= today && l.end_date >= today).length;
  const notMarkedToday = Math.max(activeUsers.length - presentToday - absentToday, 0);

  const periodAtt = allAtt.filter((a) => {
    const ym = String(a.date || '').slice(0, 7);
    return empIds.has(a.employee_id) && ym >= fromMonth && ym <= toMonth;
  });

  const totalPresentAll = periodAtt.filter((a) => a.status === 'present').length;
  const totalHalfAll = periodAtt.filter((a) => a.status === 'half_day').length;
  const totalAbsentAll = periodAtt.filter((a) => a.status === 'absent').length;
  const totalRecs = totalPresentAll + totalHalfAll + totalAbsentAll;
  const avgAttendanceRate =
    totalRecs > 0 ? Math.round(((totalPresentAll + totalHalfAll * 0.5) / totalRecs) * 100) : 0;

  const totalOtMinsAll = periodAtt.reduce((s, a) => s + Number(a.overtime_minutes || 0), 0);
  const totalGpMinsAll = periodAtt.reduce((s, a) => s + calcGatePassMinutes(a), 0);
  const payrollEstimate = activeUsers.reduce((s, u) => s + Number(u.salary || 0), 0);

  const monthlyTrend = effectiveMonths.map((ym) => {
    const mRecs = periodAtt.filter(
      (a) =>
        String(a.date || '').startsWith(ym) &&
        a.status !== 'weekoff' &&
        a.status !== 'holiday'
    );
    const p = mRecs.filter((a) => a.status === 'present').length;
    const h = mRecs.filter((a) => a.status === 'half_day').length;
    const ab = mRecs.filter((a) => a.status === 'absent').length;
    const denom = p + h + ab;
    const attendanceRate = denom > 0 ? Math.round(((p + h * 0.5) / denom) * 100) : 0;
    const [yy, mm] = ym.split('-');
    return {
      month: ym,
      label: `${mm}/${yy.slice(2)}`,
      present: p,
      halfDay: h,
      absent: ab,
      rate: attendanceRate,
      attendanceRate,
    };
  });

  // Full days of toMonth for Daily presence bar chart
  const [tmY, tmM] = toMonth.split('-').map(Number);
  const daysInToMonth = new Date(tmY, tmM, 0).getDate();
  const dailyPresence = Array.from({ length: daysInToMonth }, (_, idx) => {
    const day = idx + 1;
    const d = `${toMonth}-${String(day).padStart(2, '0')}`;
    const recs = allAtt.filter((a) => empIds.has(a.employee_id) && a.date === d);
    return {
      day,
      date: d,
      label: d.slice(5),
      present: recs.filter((a) => a.status === 'present').length,
      halfDay: recs.filter((a) => a.status === 'half_day').length,
      absent: recs.filter((a) => a.status === 'absent').length,
    };
  });

  const deptMap = new Map();
  for (const u of activeUsers) {
    const dept = u.department || 'General';
    if (!deptMap.has(dept)) {
      deptMap.set(dept, { department: dept, headcount: 0, count: 0, present: 0, total: 0 });
    }
    deptMap.get(dept).headcount += 1;
    deptMap.get(dept).count += 1;
  }
  const userDeptMap = new Map(activeUsers.map((u) => [u.id, u.department || 'General']));
  for (const a of periodAtt) {
    if (a.status === 'weekoff' || a.status === 'holiday') continue;
    const dept = userDeptMap.get(a.employee_id);
    if (!dept || !deptMap.has(dept)) continue;
    const entry = deptMap.get(dept);
    if (a.status === 'present' || a.status === 'half_day' || a.status === 'absent') {
      entry.total += 1;
      if (a.status === 'present') entry.present += 1;
      else if (a.status === 'half_day') entry.present += 0.5;
    }
  }
  const departmentAttendance = Array.from(deptMap.values()).map((d) => {
    const attendanceRate = d.total > 0 ? Math.round((d.present / d.total) * 100) : 0;
    return {
      ...d,
      rate: attendanceRate,
      attendanceRate,
    };
  });

  // Per-employee stats in selected period
  const empPeriodStats = employees.map((u) => {
    const recs = periodAtt.filter((a) => a.employee_id === u.id);
    const workingRecs = recs.filter(
      (a) => a.status === 'present' || a.status === 'half_day' || a.status === 'absent'
    );
    const presentDays = workingRecs.filter((a) => a.status === 'present').length;
    const halfDays = workingRecs.filter((a) => a.status === 'half_day').length;
    const absentDays = workingRecs.filter((a) => a.status === 'absent').length;
    const attendanceRate =
      workingRecs.length > 0
        ? Math.round(((presentDays + halfDays * 0.5) / workingRecs.length) * 100)
        : 0;
    const gpMins = recs.reduce((s, a) => s + calcGatePassMinutes(a), 0);
    const isWorker = String(u.category || 'S').toUpperCase() === 'W';
    // Policy: Staff (S) have NO overtime. Workers (W) earn OT in whole hours only.
    const otHours = isWorker
      ? recs.reduce((s, a) => s + Math.floor(Number(a.overtime_minutes || 0) / 60), 0)
      : 0;

    // Count months where gate pass exceeded 3h (180 min)
    const gpByMonth = new Map();
    for (const a of recs) {
      const ym = String(a.date || '').slice(0, 7);
      gpByMonth.set(ym, (gpByMonth.get(ym) || 0) + calcGatePassMinutes(a));
    }
    let gpOverMonths = 0;
    for (const mMins of gpByMonth.values()) {
      if (mMins > MAX_MONTHLY_GATE_PASS_MINUTES) gpOverMonths += 1;
    }

    const svc = calcServiceMonths(u.joining_date);
    return {
      ...u,
      salary: Number(u.salary || 0),
      serviceMonths: svc.months,
      serviceLabel: svc.label,
      presentDays,
      halfDays,
      absentDays,
      attendanceRate,
      gatePassHours: Number((gpMins / 60).toFixed(1)),
      otHours,
      gpOverMonths,
      isPerfect: workingRecs.length > 0 && absentDays === 0 && halfDays === 0,
    };
  });

  const directory = empPeriodStats;

  const awards = [...empPeriodStats]
    .filter((e) => (e.employment_status || 'active') === 'active')
    .sort((a, b) => {
      if (a.absentDays !== b.absentDays) return a.absentDays - b.absentDays;
      if (a.gatePassHours !== b.gatePassHours) return a.gatePassHours - b.gatePassHours;
      if (a.otHours !== b.otHours) return b.otHours - a.otHours;
      return b.attendanceRate - a.attendanceRate;
    })
    .map((e, idx) => ({ ...e, rank: idx + 1 }));

  const incrementRecommendations = empPeriodStats
    .filter((e) => (e.employment_status || 'active') === 'active' && e.serviceMonths >= 12)
    .map((e) => {
      const suggestedPct = e.absentDays === 0 ? 10 : e.absentDays <= 2 ? 7 : e.absentDays <= 5 ? 5 : 3;
      return { ...e, suggestedPct };
    })
    .sort((a, b) => b.serviceMonths - a.serviceMonths);

  const highAbsence = empPeriodStats
    .filter((e) => (e.employment_status || 'active') === 'active' && e.absentDays >= 3)
    .sort((a, b) => b.absentDays - a.absentDays);

  const gatePassOver3h = empPeriodStats
    .filter((e) => (e.employment_status || 'active') === 'active' && e.gpOverMonths > 0)
    .sort((a, b) => b.gatePassHours - a.gatePassHours);

  const currentM = today.slice(5, 7);
  const birthdaysThisMonth = activeUsers.filter(
    (u) => u.date_of_birth && normalizeDateStr(u.date_of_birth).slice(5, 7) === currentM
  );
  const anniversariesThisMonth = activeUsers.filter(
    (u) => u.joining_date && normalizeDateStr(u.joining_date).slice(5, 7) === currentM
  );

  return {
    fromMonth,
    toMonth,
    periodMonths: effectiveMonths.length,
    kpis: {
      activeCount: activeUsers.length,
      catSCount: activeUsers.filter((u) => (u.category || 'S') === 'S').length,
      catWCount: activeUsers.filter((u) => u.category === 'W').length,
      presentToday,
      absentToday,
      offHolVacToday,
      notMarkedToday,
      avgAttendanceRate,
      totalAbsences: totalAbsentAll,
      overtimeHours: empPeriodStats.reduce((s, e) => s + e.otHours, 0),
      gatePassHours: Number((totalGpMinsAll / 60).toFixed(1)),
      payrollEstimate,
      joinedInPeriod: activeUsers.filter(
        (u) => u.joining_date && normalizeDateStr(u.joining_date).slice(0, 7) >= fromMonth && normalizeDateStr(u.joining_date).slice(0, 7) <= toMonth
      ).length,
      leftInPeriod: employees.filter(
        (u) => u.left_date && normalizeDateStr(u.left_date).slice(0, 7) >= fromMonth && normalizeDateStr(u.left_date).slice(0, 7) <= toMonth
      ).length,
    },
    monthlyTrend,
    dailyPresence,
    departmentAttendance,
    awards,
    incrementRecommendations,
    insights: {
      highAbsence,
      gatePassOver3h,
      birthdaysThisMonth,
      anniversariesThisMonth,
      incompleteProfiles: activeUsers.filter((u) => !u.phone || !u.joining_date),
    },
    directory,
  };
}

export async function getEmployeePerforma(id, params = {}) {
  const [rawUsers, allAtt, allLeaves, allIncs] = await Promise.all([
    getAllDocs('users'),
    getAllDocs('attendance'),
    getAllDocs('leave_requests'),
    getAllDocs('salary_increments'),
  ]);
  const users = await enrichUsers(rawUsers);
  const emp = users.find((u) => u.id === id || u.employee_code === id);
  if (!emp) throw new Error('Employee not found');

  const months = getMonthRange(params.fromMonth, params.toMonth, 6);
  const myAtt = allAtt.filter((a) => a.employee_id === emp.id);
  const myLeaves = allLeaves.filter((l) => l.employee_id === emp.id && l.status === 'approved');
  const increments = allIncs
    .filter((i) => i.employee_id === emp.id)
    .sort((a, b) => String(b.applied_at || '').localeCompare(String(a.applied_at || '')));

  const monthlyBreakdown = months.map((ym) => {
    const mRecs = myAtt.filter((a) => String(a.date || '').startsWith(ym));
    const workingDays =
      mRecs.filter((a) => a.status === 'present').length +
      mRecs.filter((a) => a.status === 'half_day').length * 0.5;
    const absentDays = mRecs.filter((a) => a.status === 'absent').length;
    const gpMins = mRecs.reduce((s, a) => s + calcGatePassMinutes(a), 0);
    const otMins = mRecs.reduce((s, a) => s + Number(a.overtime_minutes || 0), 0);
    const mLeaves = myLeaves.filter((l) => {
      const s = normalizeDateStr(l.start_date).slice(0, 7);
      const e = normalizeDateStr(l.end_date).slice(0, 7);
      return s <= ym && e >= ym;
    }).length;
    const rate = mRecs.length > 0 ? Math.round((workingDays / mRecs.length) * 100) : 0;
    const [yy, mm] = ym.split('-');
    return {
      month: ym,
      label: `${mm}/${yy.slice(2)}`,
      workingDays,
      absentDays,
      gatePassHours: Number((gpMins / 60).toFixed(1)),
      otHours: Number((otMins / 60).toFixed(1)),
      leaveDays: mLeaves,
      attendanceRate: rate,
    };
  });

  return {
    employee: {
      ...emp,
      salary: Number(emp.salary || 0),
      serviceLabel: calcServiceMonths(emp.joining_date).label,
    },
    monthlyBreakdown,
    increments,
  };
}

function formatSignedHours(hours, sign) {
  const num = Number(hours || 0);
  if (!num) return '';
  const rounded = Number(num.toFixed(1));
  const str = Number.isInteger(rounded)
    ? String(rounded)
    : String(rounded).replace(/^0\./, '.');
  return `${sign}${str}`;
}

export async function getMyPayroll(currentUser, monthParam) {
  const month = monthParam || formatDateISO().slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const weekdayLetters = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const dayMeta = Array.from({ length: daysInMonth }, (_, i) => {
    const dt = new Date(y, m - 1, i + 1);
    return { day: i + 1, weekday: weekdayLetters[dt.getDay()], isSunday: dt.getDay() === 0 };
  });
  const sundayCount = dayMeta.filter((d) => d.isSunday).length;
  const scheduledWorkingDays = daysInMonth - sundayCount;

  const [myAtt, myLeaves, myAdj, allHolidays, allSettings] = await Promise.all([
    getDocsForEmployee('attendance', currentUser.id),
    getDocsForEmployee('leave_requests', currentUser.id),
    getDocsForEmployee('employee_adjustments', currentUser.id).catch(() => []),
    getAllDocs('holidays').catch(() => []),
    getAllDocs('company_settings').catch(() => []),
  ]);

  const overrideDoc = allSettings.find((s) => s.id === `payroll_overrides_${month}`);
  const ov = overrideDoc?.overrides?.[currentUser.id] || null;

  const monthHolidays = new Set(
    allHolidays
      .filter((h) => String(h.date || '').startsWith(month) && h.status !== 'inactive')
      .map((h) => h.date)
  );
  const attByDate = new Map(
    myAtt
      .filter((a) => String(a.date || '').startsWith(month))
      .map((a) => [a.date, a])
  );

  const isWorker = String(currentUser.category || 'S').toUpperCase() === 'W';
  const shiftHours = isWorker ? 10 : 8.5;
  let presentDays = 0;
  let halfDayCount = 0;
  let halfDayShortHours = 0;
  let halfDayFallbackCount = 0;
  let workingDays = 0;
  let absentDays = 0;
  let holidayDays = 0;
  let weekoffDays = 0;
  let manualLeaveDays = 0;
  let gpMins = 0;
  let otHoursTotal = 0;
  let totalLateMins = 0;
  let lateOccurrences = 0;

  for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
    const dateStr = `${month}-${String(dayNum).padStart(2, '0')}`;
    const rec = attByDate.get(dateStr);
    if (rec) {
      if (rec.status === 'holiday') {
        holidayDays += 1;
        continue;
      }
      if (rec.status === 'weekoff') {
        weekoffDays += 1;
        continue;
      }
      if (rec.status === 'leave') {
        manualLeaveDays += 1;
        continue;
      }
      const recGpMins = calcGatePassMinutes(rec);
      gpMins += recGpMins;
      if (isWorker) {
        if (Number(rec.overtime_minutes || 0) > 0) {
          otHoursTotal += Math.floor(Number(rec.overtime_minutes || 0) / 60);
        } else if (rec.exit_time) {
          const exitMins = timeToMinutes(rec.exit_time);
          if (exitMins != null && exitMins > 1080) {
            otHoursTotal += Math.floor((exitMins - 1080) / 60);
          }
        }
      }
      const lm = Number(rec.late_minutes || 0);
      if (lm > 10) {
        totalLateMins += lm;
        lateOccurrences += 1;
      }
      if (
        rec.status !== 'absent' &&
        rec.worked_minutes != null &&
        Number(rec.worked_minutes) > 0 &&
        Number(rec.worked_minutes) < 240 &&
        recGpMins === 0
      ) {
        absentDays += 1;
      } else if (rec.status === 'present') {
        if (recGpMins > MAX_DAILY_GATE_PASS_MINUTES) {
          halfDayCount += 1;
          workingDays += 0.5;
          halfDayShortHours +=
            rec.worked_minutes != null && Number(rec.worked_minutes) > 0
              ? Math.max(0, shiftHours - Number(rec.worked_minutes) / 60)
              : recGpMins / 60;
        } else {
          presentDays += 1;
          workingDays += 1;
        }
      } else if (rec.status === 'half_day') {
        halfDayCount += 1;
        workingDays += 0.5;
        if (rec.worked_minutes != null && Number(rec.worked_minutes) > 0) {
          halfDayShortHours += Math.max(0, shiftHours - Number(rec.worked_minutes) / 60);
        } else {
          halfDayFallbackCount += 1;
        }
      } else {
        absentDays += 1;
      }
    } else if (monthHolidays.has(dateStr)) {
      holidayDays += 1;
    } else if (dayMeta[dayNum - 1].isSunday) {
      weekoffDays += 1;
    }
  }

  const approvedLeaveDays = myLeaves.filter(
    (l) =>
      l.status === 'approved' &&
      String(l.start_date || '').slice(0, 7) <= month &&
      String(l.end_date || '').slice(0, 7) >= month
  ).length;
  const leaveDays = approvedLeaveDays + manualLeaveDays;
  const hasAdjustmentLeave = myAdj.some(
    (adj) =>
      String(adj.created_at || adj.month || '').startsWith(month) &&
      (Number(adj.present_delta || 0) > 0 || Number(adj.absent_delta || 0) < 0)
  );

  const round2 = (n) => Number(Number(n || 0).toFixed(2));
  const baseSalary =
    ov?.baseSalary != null && ov.baseSalary !== '' ? Number(ov.baseSalary) : Number(currentUser.salary || 0);
  const perDay = daysInMonth > 0 ? baseSalary / daysInMonth : 0;
  const perHour = perDay / shiftHours;

  const lateHalfDays =
    totalLateMins > MONTHLY_LATE_LIMIT_MINUTES
      ? Math.floor(lateOccurrences / LATE_DEDUCTION_EVERY_NTH)
      : 0;
  const lateDeductionDays = lateHalfDays * 0.5;

  const absentLeaveDeduction = (absentDays + leaveDays) * perDay;
  const halfDayDeduction = halfDayShortHours * perHour + halfDayFallbackCount * 0.5 * perDay;
  const lateDeduction = lateDeductionDays * perDay;
  const gpExcessMinutes = Math.max(0, gpMins - MAX_MONTHLY_GATE_PASS_MINUTES);
  const gatePassDeduction = (gpExcessMinutes / 60) * perHour;
  const autoDeductionTotal =
    absentLeaveDeduction + halfDayDeduction + lateDeduction + gatePassDeduction;
  const extraDeduction = ov?.extraDeduction != null && ov.extraDeduction !== '' ? Number(ov.extraDeduction) : 0;
  const extraAllowance = ov?.extraAllowance != null && ov.extraAllowance !== '' ? Number(ov.extraAllowance) : 0;

  const paidDays = Math.max(
    0,
    Math.min(daysInMonth, workingDays + holidayDays + weekoffDays) - lateDeductionDays
  );
  const eligibleForFullBonus =
    absentDays === 0 &&
    halfDayCount === 0 &&
    leaveDays === 0 &&
    !hasAdjustmentLeave &&
    lateHalfDays === 0 &&
    scheduledWorkingDays > 0 &&
    presentDays + holidayDays >= scheduledWorkingDays;
  const autoBonusDays = eligibleForFullBonus ? 1 : 0;
  const attendanceExtraDays =
    ov?.bonusDays != null && ov.bonusDays !== '' ? Number(ov.bonusDays) : autoBonusDays;
  const attendanceExtra =
    ov?.bonusAmount != null && ov.bonusAmount !== ''
      ? Number(ov.bonusAmount)
      : attendanceExtraDays * perDay;
  const otHours =
    ov?.otHours != null && ov.otHours !== '' ? Number(ov.otHours) : isWorker ? otHoursTotal : 0;
  const salaryThisMonth = round2(
    Math.max(0, baseSalary - autoDeductionTotal - extraDeduction + extraAllowance)
  );
  const otPayThisMonth = round2(
    ov?.otPay != null && ov.otPay !== '' ? Number(ov.otPay) : otHours * perHour
  );
  const totalSalary = round2(salaryThisMonth + otPayThisMonth + attendanceExtra);

  return {
    month,
    daysInMonth,
    scheduledWorkingDays,
    sundayCount,
    isWorker,
    shiftHours,
    salary: round2(baseSalary),
    perDay: round2(perDay),
    perHour: round2(perHour),
    paidDays: round2(paidDays),
    presentDays,
    holidayDays,
    weekoffDays,
    absentDays,
    leaveDays,
    halfDayCount,
    halfDayShortHours: round2(halfDayShortHours),
    gpMins,
    gpExcessMinutes,
    gatePassDeduction: round2(gatePassDeduction),
    totalLateMins,
    lateOccurrences,
    lateHalfDays,
    lateDeductionDays,
    absentLeaveDeduction: round2(absentLeaveDeduction),
    halfDayDeduction: round2(halfDayDeduction),
    lateDeduction: round2(lateDeduction),
    extraDeduction: round2(extraDeduction),
    extraAllowance: round2(extraAllowance),
    totalDeduction: round2(autoDeductionTotal + extraDeduction),
    otHours,
    otPayThisMonth,
    attendanceExtraDays,
    attendanceExtra: round2(attendanceExtra),
    salaryThisMonth,
    totalSalary,
    hasOverride: Boolean(ov),
    overrideNote: ov?.note || '',
  };
}

export async function getMonthlyHRReport(monthParam, department = 'all') {
  const month = monthParam || formatDateISO().slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const dayHeaders = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const weekdayLetters = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const dayMeta = dayHeaders.map((dayNum) => {
    const dt = new Date(y, m - 1, dayNum);
    const dow = dt.getDay();
    return {
      day: dayNum,
      weekday: weekdayLetters[dow],
      isSunday: dow === 0,
    };
  });

  const [rawUsers, allAtt, allHolidays, allLeaves, allAdjustments, allSettings] = await Promise.all([
    getAllDocs('users'),
    getAllDocs('attendance'),
    getAllDocs('holidays'),
    getAllDocs('leave_requests'),
    getAllDocs('employee_adjustments').catch(() => []),
    getAllDocs('company_settings').catch(() => []),
  ]);
  const overrideDoc = allSettings.find((s) => s.id === `payroll_overrides_${month}`);
  const overridesMap = overrideDoc?.overrides || {};
  let employees = rawUsers
    .filter((u) => u.role === 'employee')
    .sort((a, b) =>
      String(a.employee_code || a.name || '').localeCompare(
        String(b.employee_code || b.name || ''),
        undefined,
        { numeric: true, sensitivity: 'base' }
      )
    );
  if (department && department !== 'all') {
    employees = employees.filter((e) => e.department === department);
  }

  const monthHolidays = new Set(
    allHolidays
      .filter((h) => String(h.date || '').startsWith(month) && h.status !== 'inactive')
      .map((h) => h.date)
  );

  const sundayCount = dayMeta.filter((d) => d.isSunday).length;
  const scheduledWorkingDays = daysInMonth - sundayCount;

  const rows = employees.map((emp, idx) => {
    const empAtt = allAtt.filter(
      (a) => a.employee_id === emp.id && String(a.date || '').startsWith(month)
    );
    const attByDate = new Map(empAtt.map((a) => [a.date, a]));
    let presentDays = 0;
    let halfDayCount = 0;
    let workingDays = 0;
    let absentDays = 0;
    let holidayDays = 0;
    let weekoffDays = 0;
    let manualLeaveDays = 0;
    let gpMins = 0;
    const isWorker = String(emp.category || 'S').toUpperCase() === 'W';
    const shiftHours = isWorker ? 10 : 8.5; // Worker: 08:00-18:00 (10h), Staff: 09:00-17:30 (8.5h)
    let otHoursTotal = 0;
    let totalLateMins = 0;
    let lateOccurrences = 0;
    let halfDayShortHours = 0;
    let halfDayFallbackCount = 0;

    const days = dayHeaders.map((dayNum, dIdx) => {
      const dateStr = `${month}-${String(dayNum).padStart(2, '0')}`;
      const rec = attByDate.get(dateStr);
      if (rec) {
        if (rec.status === 'holiday') {
          holidayDays += 1;
          return 'H';
        }
        if (rec.status === 'weekoff') {
          weekoffDays += 1;
          return 'W';
        }
        if (rec.status === 'leave') {
          manualLeaveDays += 1;
          return 'L';
        }
        const recGpMins = calcGatePassMinutes(rec);
        let recOtHours = 0;
        if (isWorker) {
          // Worker shift ends at 18:00 (1080 min). OT counts ONLY in strict full hours after 18:00.
          if (Number(rec.overtime_minutes || 0) > 0) {
            recOtHours = Math.floor(Number(rec.overtime_minutes || 0) / 60);
          } else if (rec.exit_time) {
            const exitMins = timeToMinutes(rec.exit_time);
            if (exitMins != null && exitMins > 1080) {
              recOtHours = Math.floor((exitMins - 1080) / 60);
            }
          }
        }
        const recLateMins = Number(rec.late_minutes || 0);
        gpMins += recGpMins;
        otHoursTotal += recOtHours;
        if (recLateMins > 10) {
          totalLateMins += recLateMins;
          lateOccurrences += 1;
        }
        // Rule 6: Duty < 4 hours (240 min) = Absent (unless excused by holiday/weekoff/leave/gate pass)
        if (
          rec.status !== 'absent' &&
          rec.worked_minutes != null &&
          Number(rec.worked_minutes) > 0 &&
          Number(rec.worked_minutes) < 240 &&
          recGpMins === 0
        ) {
          absentDays += 1;
          return 'A';
        }
        if (rec.status === 'present') {
          // Rule 5: Gate pass > 2 hours (120 min) = Half Day (deduct by actual short work hours)
          if (recGpMins > MAX_DAILY_GATE_PASS_MINUTES) {
            halfDayCount += 1;
            workingDays += 0.5;
            if (rec.worked_minutes != null && Number(rec.worked_minutes) > 0) {
              halfDayShortHours += Math.max(0, shiftHours - Number(rec.worked_minutes) / 60);
            } else {
              halfDayShortHours += recGpMins / 60;
            }
            return formatSignedHours(recGpMins / 60, '-');
          }
          presentDays += 1;
          workingDays += 1;
          if (recGpMins > 0) return formatSignedHours(recGpMins / 60, '-');
          if (recOtHours > 0) return `+${recOtHours}`;
          return 'P';
        }
        if (rec.status === 'half_day') {
          halfDayCount += 1;
          workingDays += 0.5;
          if (rec.worked_minutes != null && Number(rec.worked_minutes) > 0) {
            halfDayShortHours += Math.max(0, shiftHours - Number(rec.worked_minutes) / 60);
          } else {
            halfDayFallbackCount += 1;
          }
          if (recGpMins > 0) return formatSignedHours(recGpMins / 60, '-');
          return 'HD';
        }
        absentDays += 1;
        return 'A';
      }
      if (monthHolidays.has(dateStr)) {
        holidayDays += 1;
        return 'H';
      }
      if (dayMeta[dIdx].isSunday) {
        weekoffDays += 1;
        return 'W';
      }
      return '';
    });

    const approvedLeaveDays = allLeaves.filter(
      (l) =>
        l.employee_id === emp.id &&
        l.status === 'approved' &&
        l.start_date.slice(0, 7) <= month &&
        l.end_date.slice(0, 7) >= month
    ).length;
    const leaveDays = approvedLeaveDays + manualLeaveDays;

    // Rule 10: Check if any adjustment leave exists in this month (no bonus on adjusted leave)
    const hasAdjustmentLeave = allAdjustments.some(
      (adj) =>
        adj.employee_id === emp.id &&
        String(adj.created_at || adj.month || '').startsWith(month) &&
        (Number(adj.present_delta || 0) > 0 || Number(adj.absent_delta || 0) < 0)
    );

    const round2 = (n) => Number(Number(n || 0).toFixed(2));
    const ov = overridesMap[emp.id] || null;
    const baseSalary = ov?.baseSalary != null && ov.baseSalary !== '' ? Number(ov.baseSalary) : Number(emp.salary || 0);
    const perDay = daysInMonth > 0 ? baseSalary / daysInMonth : 0;
    const perHour = perDay / shiftHours;

    // Rule 11: If monthly late > 30 min, every 3rd late (> 10 min) deducts 1 half day (0.5 day)
    const lateHalfDays =
      totalLateMins > MONTHLY_LATE_LIMIT_MINUTES
        ? Math.floor(lateOccurrences / LATE_DEDUCTION_EVERY_NTH)
        : 0;
    const lateDeductionDays = lateHalfDays * 0.5;

    // EXACT NO-ROUNDING PAYROLL RULE:
    // - Week offs and holidays are PAID (no deduction)
    // - Half day deduction = ACTUAL short work hours * perHour (fallback 0.5 * perDay if no work hrs)
    // - Absent & Leave deduction = exact per day amount ((absentDays + leaveDays) * perDay)
    // - Late rule deduction = lateHalfDays * 0.5 * perDay
    // - Gate Pass excess deduction (lunch 12:30-13:00 excluded) = (max(0, gpMins - 180) / 60) * perHour
    // - NO rounding off anywhere (even on perfect attendance)
    const absentLeaveDeduction = (absentDays + leaveDays) * perDay;
    const halfDayDeduction = halfDayShortHours * perHour + halfDayFallbackCount * 0.5 * perDay;
    const lateDeduction = lateDeductionDays * perDay;
    const gpExcessMinutes = Math.max(0, gpMins - MAX_MONTHLY_GATE_PASS_MINUTES);
    const gatePassDeduction = (gpExcessMinutes / 60) * perHour;
    const autoDeductionTotal =
      absentLeaveDeduction + halfDayDeduction + lateDeduction + gatePassDeduction;
    const extraDeduction = ov?.extraDeduction != null && ov.extraDeduction !== '' ? Number(ov.extraDeduction) : 0;
    const extraAllowance = ov?.extraAllowance != null && ov.extraAllowance !== '' ? Number(ov.extraAllowance) : 0;

    const paidDays = Math.max(
      0,
      Math.min(daysInMonth, workingDays + holidayDays + weekoffDays) - lateDeductionDays
    );
    const eligibleForFullBonus =
      absentDays === 0 &&
      halfDayCount === 0 &&
      leaveDays === 0 &&
      !hasAdjustmentLeave &&
      lateHalfDays === 0 &&
      scheduledWorkingDays > 0 &&
      presentDays + holidayDays >= scheduledWorkingDays;
    const autoBonusDays = eligibleForFullBonus ? 1 : 0;
    const attendanceExtraDays =
      ov?.bonusDays != null && ov.bonusDays !== '' ? Number(ov.bonusDays) : autoBonusDays;
    const attendanceExtra =
      ov?.bonusAmount != null && ov.bonusAmount !== ''
        ? Number(ov.bonusAmount)
        : attendanceExtraDays * perDay;

    const gpHours = gpMins > 0 ? -Number((gpMins / 60).toFixed(1)) : 0;
    const gatePassExceeded = gpMins > MAX_MONTHLY_GATE_PASS_MINUTES;
    const otHours =
      ov?.otHours != null && ov.otHours !== ''
        ? Number(ov.otHours)
        : isWorker
        ? otHoursTotal
        : 0;
    const salaryThisMonth = round2(Math.max(0, baseSalary - autoDeductionTotal - extraDeduction + extraAllowance));
    const otPayThisMonth = round2(
      ov?.otPay != null && ov.otPay !== '' ? Number(ov.otPay) : otHours * perHour
    );
    const totalSalary = round2(salaryThisMonth + otPayThisMonth + attendanceExtra);

    return {
      srNo: idx + 1,
      id: emp.id,
      employee_code: emp.employee_code || '',
      category: emp.category || 'S',
      name: emp.name,
      father_name: emp.father_name || '',
      department: emp.department || 'Engineering',
      days,
      gatePassHours: gpHours,
      gpExcessMinutes,
      gatePassDeduction: round2(gatePassDeduction),
      gatePassExceeded,
      holidayDays,
      weekoffDays,
      workingDays: workingDays + holidayDays,
      paidDays: round2(paidDays),
      scheduledWorkingDays,
      sundayCount,
      halfDayCount,
      halfDayShortHours: round2(halfDayShortHours),
      absentDays,
      totalLateMins,
      lateOccurrences,
      lateHalfDays,
      lateDeductionDays,
      hasAdjustmentLeave,
      otHours,
      leaveDays,
      salary: round2(baseSalary),
      shiftHours,
      perDay: round2(perDay),
      perHour: round2(perHour),
      absentLeaveDeduction: round2(absentLeaveDeduction),
      halfDayDeduction: round2(halfDayDeduction),
      lateDeduction: round2(lateDeduction),
      extraDeduction: round2(extraDeduction),
      extraAllowance: round2(extraAllowance),
      totalDeduction: round2(autoDeductionTotal + extraDeduction),
      salaryThisMonth,
      otPayThisMonth,
      attendanceExtraDays,
      attendanceExtra: round2(attendanceExtra),
      totalSalary,
      hasOverride: Boolean(ov),
      overrideNote: ov?.note || '',
      overrideData: ov,
    };
  });

  const grandTotal = rows.reduce((acc, r) => acc + r.totalSalary, 0);
  return { month, daysInMonth, dayHeaders, dayMeta, rows, grandTotal };
}

export async function getExportData(monthParam, department = 'all') {
  const month = monthParam || formatDateISO().slice(0, 7);
  const [rawUsers, allAtt] = await Promise.all([
    getAllDocs('users'),
    getAllDocs('attendance'),
  ]);
  let employees = rawUsers.filter((u) => u.role === 'employee');
  if (department && department !== 'all') {
    employees = employees.filter((u) => u.department === department);
  }
  const empMap = new Map(employees.map((e) => [e.id, e]));
  const rows = allAtt
    .filter((a) => empMap.has(a.employee_id) && String(a.date || '').startsWith(month))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .map((a) => {
      const emp = empMap.get(a.employee_id) || {};
      return {
        date: a.date,
        employee_code: emp.employee_code || '',
        name: emp.name || '',
        department: emp.department || '',
        status: a.status,
        entry_time: a.entry_time || '',
        exit_time: a.exit_time || '',
        late_minutes: Number(a.late_minutes || 0),
        worked_minutes: a.worked_minutes != null ? Number(a.worked_minutes) : '',
        overtime_minutes: Number(a.overtime_minutes || 0),
        note: a.note || '',
      };
    });

  return { month, department: department || 'All', rows };
}
