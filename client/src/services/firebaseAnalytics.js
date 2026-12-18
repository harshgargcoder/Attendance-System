import {
  SHIFT_END_TIME,
  SHIFT_START_TIME,
  MONTHLY_LATE_LIMIT_MINUTES,
  calcGatePassMinutes,
  calcServiceMonths,
  enrichUsers,
  formatDateISO,
  getAllDocs,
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
  const [rawUsers, allAtt, allLeaves, allNotifs, allAdj] = await Promise.all([
    getAllDocs('users'),
    getAllDocs('attendance'),
    getAllDocs('leave_requests'),
    getAllDocs('notifications'),
    getAllDocs('employee_adjustments'),
  ]);
  const users = await enrichUsers(rawUsers);
  const employees = users.filter((u) => u.role === 'employee');

  if (currentUser.role === 'hr') {
    const todayAtt = allAtt.filter((a) => a.date === today);
    const presentToday = todayAtt.filter((a) => a.status === 'present').length;
    const halfDayToday = todayAtt.filter((a) => a.status === 'half_day').length;
    const absentToday = todayAtt.filter((a) => a.status === 'absent').length;
    const lateArrivalsToday = todayAtt.filter((a) => Number(a.late_minutes || 0) > 0).length;
    const onLeaveToday = allLeaves.filter(
      (l) => l.status === 'approved' && l.start_date <= today && l.end_date >= today
    ).length;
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
      .filter((a) => Number(a.late_minutes || 0) > 0)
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
      const present = recs.filter((a) => a.status === 'present').length;
      const halfDay = recs.filter((a) => a.status === 'half_day').length;
      const absent = recs.filter((a) => a.status === 'absent').length;
      return {
        date: d,
        label: d.slice(5),
        present,
        halfDay,
        absent,
        rate: recs.length > 0 ? Math.round(((present + halfDay * 0.5) / recs.length) * 100) : 0,
      };
    });

    const presentTotal = allAtt.filter((a) => a.status === 'present').length;
    const halfDayTotal = allAtt.filter((a) => a.status === 'half_day').length;
    const absentTotal = allAtt.filter((a) => a.status === 'absent').length;
    const totalAll = presentTotal + halfDayTotal + absentTotal;
    const overallRate =
      totalAll > 0 ? Math.round(((presentTotal + halfDayTotal * 0.5) / totalAll) * 100) : 0;

    const employeeRates = employees.slice(0, 15).map((e) => {
      const recs = allAtt.filter((a) => a.employee_id === e.id);
      const p = recs.filter((a) => a.status === 'present').length;
      const h = recs.filter((a) => a.status === 'half_day').length;
      return {
        id: e.id,
        name: e.name,
        employee_code: e.employee_code,
        rate: recs.length > 0 ? Math.round(((p + h * 0.5) / recs.length) * 100) : 0,
      };
    });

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
          value: allLeaves.filter((l) => (l.leave_type || 'casual') === 'casual').length,
        },
        {
          name: 'Sick Leave',
          value: allLeaves.filter((l) => l.leave_type === 'sick').length,
        },
        {
          name: 'Earned Leave',
          value: allLeaves.filter((l) => l.leave_type === 'earned').length,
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
        departmentStats: [],
        overtimeList: [],
        overtimeEntries: [],
        shiftStats: [],
        upcomingHolidays: [],
        upcomingEvents: [],
        newJoiners: [],
        payrollSummary: [],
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
  const monthlyOvertimeMinutes = myAtt
    .filter((a) => String(a.date || '').startsWith(currentMonth))
    .reduce((s, a) => s + Number(a.overtime_minutes || 0), 0);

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
    const mRecs = periodAtt.filter((a) => String(a.date || '').startsWith(ym));
    const p = mRecs.filter((a) => a.status === 'present').length;
    const h = mRecs.filter((a) => a.status === 'half_day').length;
    const ab = mRecs.filter((a) => a.status === 'absent').length;
    const [yy, mm] = ym.split('-');
    return {
      month: ym,
      label: `${mm}/${yy.slice(2)}`,
      present: p,
      halfDay: h,
      absent: ab,
      rate: mRecs.length > 0 ? Math.round(((p + h * 0.5) / mRecs.length) * 100) : 0,
    };
  });

  const dailyPresence = getRecentDates(14).map((d) => {
    const recs = allAtt.filter((a) => empIds.has(a.employee_id) && a.date === d);
    return {
      date: d,
      label: d.slice(5),
      present: recs.filter((a) => a.status === 'present' || a.status === 'half_day').length,
      absent: recs.filter((a) => a.status === 'absent').length,
    };
  });

  const deptMap = new Map();
  for (const u of activeUsers) {
    const dept = u.department || 'General';
    if (!deptMap.has(dept)) deptMap.set(dept, { department: dept, headcount: 0, present: 0, total: 0 });
    deptMap.get(dept).headcount += 1;
  }
  const userDeptMap = new Map(activeUsers.map((u) => [u.id, u.department || 'General']));
  for (const a of periodAtt) {
    const dept = userDeptMap.get(a.employee_id);
    if (!dept || !deptMap.has(dept)) continue;
    const entry = deptMap.get(dept);
    entry.total += 1;
    if (a.status === 'present') entry.present += 1;
    else if (a.status === 'half_day') entry.present += 0.5;
  }
  const departmentAttendance = Array.from(deptMap.values()).map((d) => ({
    ...d,
    rate: d.total > 0 ? Math.round((d.present / d.total) * 100) : 0,
  }));

  const directory = employees.map((u) => ({
    ...u,
    salary: Number(u.salary || 0),
    serviceLabel: calcServiceMonths(u.joining_date).label,
  }));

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
      overtimeHours: Number((totalOtMinsAll / 60).toFixed(1)),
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
    awards: [],
    incrementRecommendations: [],
    insights: {
      highAbsence: [],
      gatePassOver3h: [],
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

export async function getMonthlyHRReport(monthParam) {
  const month = monthParam || formatDateISO().slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const dayHeaders = Array.from({ length: daysInMonth }, (_, i) => i + 1);

  const [rawUsers, allAtt, allHolidays, allLeaves] = await Promise.all([
    getAllDocs('users'),
    getAllDocs('attendance'),
    getAllDocs('holidays'),
    getAllDocs('leave_requests'),
  ]);
  const employees = rawUsers.filter((u) => u.role === 'employee');
  const monthHolidays = new Set(
    allHolidays
      .filter((h) => String(h.date || '').startsWith(month) && h.status !== 'inactive')
      .map((h) => h.date)
  );

  const rows = employees.map((emp, idx) => {
    const empAtt = allAtt.filter(
      (a) => a.employee_id === emp.id && String(a.date || '').startsWith(month)
    );
    const attByDate = new Map(empAtt.map((a) => [a.date, a]));
    let workingDays = 0;
    let absentDays = 0;
    let holidayDays = 0;
    let gpMins = 0;
    let otMins = 0;

    const days = dayHeaders.map((dayNum) => {
      const dateStr = `${month}-${String(dayNum).padStart(2, '0')}`;
      const rec = attByDate.get(dateStr);
      if (rec) {
        gpMins += calcGatePassMinutes(rec);
        otMins += Number(rec.overtime_minutes || 0);
        if (rec.status === 'present') {
          workingDays += 1;
          return 'P';
        }
        if (rec.status === 'half_day') {
          workingDays += 0.5;
          return 'HD';
        }
        absentDays += 1;
        return 'A';
      }
      if (monthHolidays.has(dateStr)) {
        holidayDays += 1;
        return 'H';
      }
      return '-';
    });

    const leaveDays = allLeaves.filter(
      (l) =>
        l.employee_id === emp.id &&
        l.status === 'approved' &&
        l.start_date.slice(0, 7) <= month &&
        l.end_date.slice(0, 7) >= month
    ).length;

    const salary = Number(emp.salary || 0);
    const perDay = daysInMonth > 0 ? salary / daysInMonth : 0;
    const perHour = perDay / 8;
    const paidDays = workingDays + holidayDays;
    const gpHours = Number((gpMins / 60).toFixed(1));
    const otHours = Number((otMins / 60).toFixed(1));
    const salaryThisMonth = Math.round(paidDays * perDay);
    const otPayThisMonth = Math.round(otHours * perHour);
    const totalSalary = salaryThisMonth + otPayThisMonth;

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
      holidayDays,
      workingDays: paidDays,
      absentDays,
      otHours,
      leaveDays,
      salary,
      perDay: Number(perDay.toFixed(2)),
      perHour: Number(perHour.toFixed(2)),
      salaryThisMonth,
      otPayThisMonth,
      attendanceExtraDays: 0,
      attendanceExtra: 0,
      totalSalary,
    };
  });

  const grandTotal = rows.reduce((acc, r) => acc + r.totalSalary, 0);
  return { month, daysInMonth, dayHeaders, rows, grandTotal };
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
