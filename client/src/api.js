import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import {
  DEFAULT_SETTINGS,
  MONTHLY_LATE_LIMIT_MINUTES,
  calcLateMinutes,
  calcOvertimeMinutes,
  calcWorkedMinutes,
  createAuthUserWithSecondary,
  enrichUsers,
  ensureInitialSeed,
  formatDateISO,
  getAllDocs,
  getCurrentUserProfile,
  getMonthlyLateSummary,
  normalizeDateStr,
  resolveEmployeeByIdOrCode,
  resolveShiftForEmployee,
  syncEmployeeDirectoryEntry,
} from './services/firebaseCore';
import {
  getDashboardStats,
  getEmployeePerforma,
  getExportData,
  getHRAnalytics,
  getMonthlyHRReport,
} from './services/firebaseAnalytics';
import { shareOrDownloadFile } from './utils/exportFile';
import { getGoogleIndianHolidays } from './services/indianHolidays';

// Backwards-compatible helpers (no-ops / Firebase-backed)
export function getApiBaseUrl() {
  return '';
}
export function setApiBaseUrl() {}
export function getToken() {
  return auth.currentUser ? 'firebase-session' : null;
}
export function setToken() {}

async function requireCurrentUser() {
  if (!auth.currentUser) {
    await new Promise((resolve) => {
      const unsub = onAuthStateChanged(auth, () => {
        unsub();
        resolve();
      });
    });
  }
  const profile = await getCurrentUserProfile();
  if (!profile) throw new Error('Authentication required');
  return profile;
}

export function subscribeRealtimeEvents(onEvent) {
  const unsubs = [
    onSnapshot(collection(db, 'attendance'), () => onEvent({ type: 'attendance_updated' }), () => {}),
    onSnapshot(collection(db, 'leave_requests'), () => onEvent({ type: 'leave_updated' }), () => {}),
    onSnapshot(collection(db, 'permission_requests'), () => onEvent({ type: 'permission_updated' }), () => {}),
    onSnapshot(collection(db, 'notifications'), () => onEvent({ type: 'notification_updated' }), () => {}),
  ];
  return () => unsubs.forEach((u) => u());
}

async function seedDemoUsersIfNeeded() {
  const existingUsers = await getAllDocs('users');
  if (existingUsers.length > 0) return;

  await ensureInitialSeed();

  // Create demo HR account + demo employee account (YY-101)
  try {
    const hrUid = await createAuthUserWithSecondary('hr@company.com', 'hr1234');
    const hrDoc = {
      name: 'HR Admin',
      email: 'hr@company.com',
      role: 'hr',
      employee_code: 'HR-001',
      department: 'Human Resources',
      designation: 'HR Manager',
      phone: '',
      shift_name: 'General (09:00 - 17:30)',
      employment_status: 'active',
      category: 'S',
      salary: 0,
      nationality: 'Indian',
      created_at: new Date().toISOString(),
    };
    await setDoc(doc(db, 'users', hrUid), hrDoc);
    await syncEmployeeDirectoryEntry({ id: hrUid, ...hrDoc });
  } catch {
    // Ignore if already exists in Auth
  }

  try {
    const empUid = await createAuthUserWithSecondary('emp101@company.com', 'admin123');
    const empDoc = {
      name: 'Alex Sharma',
      email: 'emp101@company.com',
      role: 'employee',
      employee_code: 'YY-101',
      department: 'Engineering',
      designation: 'Software Engineer',
      phone: '9876543210',
      shift_name: 'General (09:00 - 17:30)',
      employment_status: 'active',
      category: 'S',
      salary: 35000,
      nationality: 'Indian',
      joining_date: `${new Date().getFullYear()}-01-15`,
      created_at: new Date().toISOString(),
    };
    await setDoc(doc(db, 'users', empUid), empDoc);
    await syncEmployeeDirectoryEntry({ id: empUid, ...empDoc });
  } catch {
    // Ignore if already exists in Auth
  }
}

export const api = {
  login: async (identifier, password) => {
    const raw = String(identifier || '').trim();
    if (!raw || !password) throw new Error('Email/code and password are required');

    let email = raw.toLowerCase();
    if (!raw.includes('@')) {
      const dirSnap = await getDoc(doc(db, 'employee_directory', raw.toUpperCase()));
      if (dirSnap.exists()) {
        email = dirSnap.data().email;
      } else if (raw.toUpperCase() === 'YY-101') {
        await seedDemoUsersIfNeeded();
        email = 'emp101@company.com';
      } else {
        throw new Error('Employee code not found');
      }
    }

    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      if (
        (email === 'hr@company.com' && password === 'hr1234') ||
        (email === 'emp101@company.com' && password === 'admin123')
      ) {
        await seedDemoUsersIfNeeded();
        await signInWithEmailAndPassword(auth, email, password);
      } else {
        throw new Error(err?.message || 'Invalid credentials');
      }
    }

    await ensureInitialSeed();
    const user = await getCurrentUserProfile();
    if (!user) throw new Error('User profile not found in Firestore');
    return { token: 'firebase-session', user };
  },

  register: async (payload) => {
    const email = String(payload.email || '').trim().toLowerCase();
    const password = String(payload.password || '');
    if (password.length < 6) {
      throw new Error('Password must be at least 6 characters for Firebase Auth');
    }
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    const uid = cred.user.uid;
    const userDoc = {
      name: String(payload.name || 'HR Admin').trim(),
      email,
      role: payload.role === 'employee' ? 'employee' : 'hr',
      employee_code: String(payload.employeeCode || '').trim() || null,
      department: String(payload.department || 'Human Resources').trim(),
      designation: String(payload.designation || 'HR Manager').trim(),
      phone: String(payload.phone || '').trim(),
      shift_name: 'General (09:00 - 17:30)',
      employment_status: 'active',
      category: 'S',
      salary: 0,
      nationality: 'Indian',
      created_at: new Date().toISOString(),
    };
    await setDoc(doc(db, 'users', uid), userDoc);
    await syncEmployeeDirectoryEntry({ id: uid, ...userDoc });
    await ensureInitialSeed();
    const user = await getCurrentUserProfile();
    return { token: 'firebase-session', user };
  },

  logout: async () => {
    await signOut(auth);
  },

  me: async () => {
    const user = await requireCurrentUser();
    return { user };
  },

  updateProfile: async (payload) => {
    const current = await requireCurrentUser();
    const updates = {};
    const allowed = [
      'name',
      'phone',
      'department',
      'designation',
      'address',
      'bank_details',
      'gender',
      'marital_status',
      'nationality',
      'qualification',
      'date_of_birth',
    ];
    for (const key of allowed) {
      if (payload[key] !== undefined) updates[key] = payload[key];
    }
    if (payload.newPassword) {
      if (String(payload.newPassword).length < 6) {
        throw new Error('New password must be at least 6 characters');
      }
      await updatePassword(auth.currentUser, payload.newPassword);
    }
    if (Object.keys(updates).length > 0) {
      await updateDoc(doc(db, 'users', current.id), updates);
    }
    const user = await getCurrentUserProfile();
    return { user };
  },

  createEmployee: async (payload) => {
    const current = await requireCurrentUser();
    if (current.role !== 'hr') throw new Error('HR access required');
    const email = String(payload.email || '').trim().toLowerCase();
    const password = String(payload.password || 'emp123456');
    if (!email) throw new Error('Email is required');
    if (password.length < 6) throw new Error('Password must be at least 6 characters');

    const uid = await createAuthUserWithSecondary(email, password);
    const empDoc = {
      name: String(payload.name || '').trim(),
      email,
      role: 'employee',
      employee_code: String(payload.employeeCode || payload.employee_code || '').trim() || null,
      department: String(payload.department || 'Engineering').trim(),
      designation: String(payload.designation || '').trim(),
      phone: String(payload.phone || '').trim(),
      shift_name: String(payload.shiftName || payload.shift_name || 'General (09:00 - 17:30)'),
      employment_status: payload.employment_status || 'active',
      joining_date: payload.joining_date || payload.joiningDate || null,
      date_of_birth: payload.date_of_birth || payload.dateOfBirth || null,
      reporting_to: payload.reporting_to || payload.reportingTo || null,
      category: payload.category || 'S',
      father_name: payload.father_name || payload.fatherName || '',
      working_experience: payload.working_experience || '',
      skill_level: payload.skill_level || '',
      qualification: payload.qualification || '',
      address: payload.address || '',
      bank_details: payload.bank_details || '',
      salary: Number(payload.salary || 0),
      nationality: payload.nationality || 'Indian',
      gender: payload.gender || '',
      marital_status: payload.marital_status || '',
      created_at: new Date().toISOString(),
    };
    await setDoc(doc(db, 'users', uid), empDoc);
    await syncEmployeeDirectoryEntry({ id: uid, ...empDoc });
    return { employee: { id: uid, ...empDoc } };
  },

  bulkCreateEmployees: async (employees = []) => {
    const created = [];
    const errors = [];
    for (const emp of employees) {
      try {
        const res = await api.createEmployee(emp);
        created.push(res.employee);
      } catch (err) {
        errors.push({ email: emp.email, error: err.message });
      }
    }
    return { createdCount: created.length, created, errors };
  },

  updateEmployee: async (id, payload) => {
    const current = await requireCurrentUser();
    if (current.role !== 'hr') throw new Error('HR access required');
    const fieldMap = {
      employeeCode: 'employee_code',
      shiftName: 'shift_name',
      joiningDate: 'joining_date',
      dateOfBirth: 'date_of_birth',
      employmentStatus: 'employment_status',
      reportingTo: 'reporting_to',
      fatherName: 'father_name',
      workingExperience: 'working_experience',
      skillLevel: 'skill_level',
      bankDetails: 'bank_details',
      maritalStatus: 'marital_status',
      document1: 'document_1',
      document2: 'document_2',
    };
    const updates = {};
    for (const [k, v] of Object.entries(payload || {})) {
      if (k === 'id' || k === 'password' || v === undefined) continue;
      const targetKey = fieldMap[k] || k;
      if (targetKey === 'salary') {
        updates[targetKey] = Number(v || 0);
      } else if (targetKey === 'reporting_to') {
        updates[targetKey] = v ? String(v) : null;
      } else if (targetKey === 'joining_date' || targetKey === 'date_of_birth') {
        updates[targetKey] = v ? String(v).slice(0, 10) : null;
      } else {
        updates[targetKey] = v;
      }
    }
    updates.updated_at = new Date().toISOString();
    await updateDoc(doc(db, 'users', String(id)), updates);
    const snap = await getDoc(doc(db, 'users', String(id)));
    const employee = { id: String(id), ...snap.data() };
    await syncEmployeeDirectoryEntry(employee);
    return { employee };
  },

  getDashboardStats: async (days = 14) => {
    const user = await requireCurrentUser();
    return getDashboardStats(user, days);
  },

  getHRAnalytics: async (params = {}) => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr') throw new Error('HR access required');
    return getHRAnalytics(params);
  },

  getEmployeePerforma: async (id, params = {}) => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr') throw new Error('HR access required');
    return getEmployeePerforma(id, params);
  },

  applyEmployeeIncrement: async (id, incrementPct) => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr') throw new Error('HR access required');
    const snap = await getDoc(doc(db, 'users', id));
    if (!snap.exists()) throw new Error('Employee not found');
    const emp = snap.data();
    const oldSalary = Number(emp.salary || 0);
    const pct = Number(incrementPct || 0);
    const newSalary = Number((oldSalary * (1 + pct / 100)).toFixed(2));
    const today = formatDateISO();
    await updateDoc(doc(db, 'users', id), {
      salary: newSalary,
      last_increment_date: today,
      last_increment_pct: pct,
    });
    await addDoc(collection(db, 'salary_increments'), {
      employee_id: id,
      old_salary: oldSalary,
      increment_pct: pct,
      new_salary: newSalary,
      applied_by: user.id,
      applied_at: new Date().toISOString(),
    });
    return { ok: true, oldSalary, newSalary, incrementPct: pct };
  },

  toggleEmployeeLeft: async (id, restore = false) => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr') throw new Error('HR access required');
    await updateDoc(doc(db, 'users', id), {
      employment_status: restore ? 'active' : 'resigned',
      left_date: restore ? null : formatDateISO(),
    });
    return { ok: true };
  },

  getMonthlyHRReport: async (month) => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr') throw new Error('HR access required');
    return getMonthlyHRReport(month);
  },

  getEmployees: async (dateParam) => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr') throw new Error('HR access required');
    const date = dateParam || formatDateISO();
    const month = date.slice(0, 7);
    const [rawUsers, allAtt, allLeaves] = await Promise.all([
      getAllDocs('users'),
      getAllDocs('attendance'),
      getAllDocs('leave_requests'),
    ]);
    const users = await enrichUsers(rawUsers);
    const employees = users
      .filter((u) => u.role === 'employee')
      .sort((a, b) => String(a.employee_code || a.name).localeCompare(String(b.employee_code || b.name)));

    return {
      date,
      month,
      monthlyLateLimit: MONTHLY_LATE_LIMIT_MINUTES,
      employees: employees.map((e) => {
        const empAtt = allAtt.filter((a) => a.employee_id === e.id);
        const todayRec = empAtt.find((a) => a.date === date);
        const monthAtt = empAtt.filter((a) => String(a.date || '').startsWith(month));
        const present = empAtt.filter((a) => a.status === 'present').length;
        const halfDay = empAtt.filter((a) => a.status === 'half_day').length;
        const total = empAtt.length;
        const monthlyLate = monthAtt.reduce((s, a) => s + Number(a.late_minutes || 0), 0);
        const onLeaveToday = allLeaves.some(
          (l) => l.employee_id === e.id && l.status === 'approved' && l.start_date <= date && l.end_date >= date
        );
        return {
          ...e,
          on_leave_today: onLeaveToday,
          today_status: todayRec?.status || null,
          today_entry_time: todayRec?.entry_time || null,
          today_exit_time: todayRec?.exit_time || null,
          today_late_minutes: Number(todayRec?.late_minutes || 0),
          today_worked_minutes:
            todayRec?.worked_minutes != null ? Number(todayRec.worked_minutes) : null,
          today_marked_by_role: todayRec?.marked_by_role || null,
          today_gate_pass_out: todayRec?.gate_pass_out || null,
          today_gate_pass_in: todayRec?.gate_pass_in || null,
          today_gate_pass_reason: todayRec?.gate_pass_reason || '',
          today_gate_pass_approved_by: todayRec?.gate_pass_approved_by || '',
          today_note: todayRec?.note || '',
          present_count: present,
          half_day_count: halfDay,
          total_count: total,
          monthly_late_minutes: monthlyLate,
          monthly_late_remaining: Math.max(MONTHLY_LATE_LIMIT_MINUTES - monthlyLate, 0),
          attendance_rate: total > 0 ? Math.round(((present + halfDay * 0.5) / total) * 100) : 0,
        };
      }),
    };
  },

  getOrgLeaders: async () => {
    await requireCurrentUser();
    const rawUsers = await getAllDocs('users');
    const enriched = await enrichUsers(rawUsers);
    const hr = enriched.filter((u) => u.role === 'hr');
    const teamLeaders = enriched.filter((u) => u.is_team_leader);
    return { hr, teamLeaders };
  },

  getPermissions: async (params = {}) => {
    const user = await requireCurrentUser();
    const [allPerms, rawUsers] = await Promise.all([
      getAllDocs('permission_requests'),
      getAllDocs('users'),
    ]);
    const empMap = new Map(rawUsers.map((u) => [u.id, u]));
    let list = allPerms;
    if (user.role !== 'hr') {
      list = list.filter(
        (p) => p.employee_id === user.id || p.team_leader_id === user.id
      );
    }
    if (params.status && params.status !== 'all') {
      list = list.filter((p) => p.status === params.status);
    }
    list.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    return {
      permissions: list.map((p) => {
        const emp = empMap.get(p.employee_id) || {};
        return {
          ...p,
          employee_name: emp.name || 'Employee',
          employee_code: emp.employee_code || '',
          department: emp.department || '',
        };
      }),
    };
  },

  createPermission: async (payload) => {
    const user = await requireCurrentUser();
    const docData = {
      employee_id: user.id,
      team_leader_id: payload.teamLeaderId || user.reporting_to || null,
      request_date: payload.requestDate || formatDateISO(),
      permission_type: payload.permissionType || 'Gate Pass',
      from_time: payload.fromTime || null,
      to_time: payload.toTime || null,
      reason: String(payload.reason || '').trim(),
      status: 'pending',
      decision_by: null,
      decision_note: '',
      hr_notified: false,
      created_at: new Date().toISOString(),
      decided_at: null,
    };
    const ref = await addDoc(collection(db, 'permission_requests'), docData);
    return { permission: { id: ref.id, ...docData } };
  },

  decidePermission: async (id, payload) => {
    const user = await requireCurrentUser();
    const status = payload.status;
    if (!['approved', 'rejected'].includes(status)) throw new Error('Invalid status');
    const updates = {
      status,
      decision_by: user.id,
      decision_note: payload.decisionNote || '',
      decided_at: new Date().toISOString(),
    };
    await updateDoc(doc(db, 'permission_requests', id), updates);
    const snap = await getDoc(doc(db, 'permission_requests', id));
    return { permission: { id, ...snap.data() } };
  },

  getEmployeeDetails: async (idOrCode, monthParam) => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr') throw new Error('HR access required');
    const emp = await resolveEmployeeByIdOrCode(idOrCode);
    if (!emp) throw new Error('Employee not found');
    const month = monthParam || formatDateISO().slice(0, 7);

    const [allAtt, allLeaves, allNotifs, allAdj] = await Promise.all([
      getAllDocs('attendance'),
      getAllDocs('leave_requests'),
      getAllDocs('notifications'),
      getAllDocs('employee_adjustments'),
    ]);

    const attendanceRecords = allAtt
      .filter((a) => a.employee_id === emp.id)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const leaveRequests = allLeaves
      .filter((l) => l.employee_id === emp.id)
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    const notifications = allNotifs
      .filter((n) => n.employee_id === emp.id)
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    const adjustments = allAdj
      .filter((a) => a.employee_id === emp.id)
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));

    const presentDays = attendanceRecords.filter((a) => a.status === 'present').length;
    const halfDayDays = attendanceRecords.filter((a) => a.status === 'half_day').length;
    const absentDays = attendanceRecords.filter((a) => a.status === 'absent').length;
    const totalDays = attendanceRecords.length;

    const fullDayAdjustment = adjustments.reduce((s, a) => s + Number(a.full_day_delta || 0), 0);
    const halfDayAdjustment = adjustments.reduce((s, a) => s + Number(a.half_day_delta || 0), 0);
    const absentAdjustment = adjustments.reduce((s, a) => s + Number(a.absent_delta || 0), 0);

    const effectivePresentDays = Math.max(presentDays + fullDayAdjustment, 0);
    const effectiveHalfDayDays = Math.max(halfDayDays + halfDayAdjustment, 0);
    const effectiveAbsentDays = Math.max(absentDays + absentAdjustment, 0);
    const effectiveTotal = effectivePresentDays + effectiveHalfDayDays + effectiveAbsentDays;

    const monthlyRecs = attendanceRecords.filter((a) => String(a.date || '').startsWith(month));
    const monthlyLateUsed = monthlyRecs.reduce((s, a) => s + Number(a.late_minutes || 0), 0);
    const workedList = monthlyRecs.map((r) => r.worked_minutes).filter((v) => v != null);
    const avgWorkedMinutes =
      workedList.length > 0
        ? Math.round(workedList.reduce((s, v) => s + Number(v), 0) / workedList.length)
        : null;

    return {
      employee: emp,
      month,
      summary: {
        totalDays,
        presentDays,
        halfDayDays,
        absentDays,
        fullDayAdjustment,
        halfDayAdjustment,
        absentAdjustment,
        effectivePresentDays,
        effectiveHalfDayDays,
        effectiveAbsentDays,
        attendanceRate:
          effectiveTotal > 0
            ? Math.round(((effectivePresentDays + effectiveHalfDayDays * 0.5) / effectiveTotal) * 100)
            : 0,
        monthlyPresentDays: monthlyRecs.filter((r) => r.status === 'present').length,
        monthlyHalfDayDays: monthlyRecs.filter((r) => r.status === 'half_day').length,
        monthlyAbsentDays: monthlyRecs.filter((r) => r.status === 'absent').length,
        monthlyLateUsed,
        monthlyLateLimit: MONTHLY_LATE_LIMIT_MINUTES,
        monthlyLateRemaining: Math.max(MONTHLY_LATE_LIMIT_MINUTES - monthlyLateUsed, 0),
        monthlyLateExceeded: Math.max(monthlyLateUsed - MONTHLY_LATE_LIMIT_MINUTES, 0),
        avgWorkedMinutes,
      },
      attendanceRecords,
      leaveRequests,
      notifications,
      adjustments,
    };
  },

  adjustEmployeeProfile: async (idOrCode, payload) => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr') throw new Error('HR access required');
    const emp = await resolveEmployeeByIdOrCode(idOrCode);
    if (!emp) throw new Error('Employee not found');
    const docData = {
      employee_id: emp.id,
      full_day_delta: Number(payload.fullDayDelta || 0),
      half_day_delta: Number(payload.halfDayDelta || 0),
      absent_delta: Number(payload.absentDelta || 0),
      reason: String(payload.reason || 'Manual adjustment').trim(),
      adjusted_by: user.id,
      created_at: new Date().toISOString(),
    };
    const ref = await addDoc(collection(db, 'employee_adjustments'), docData);
    return { adjustment: { id: ref.id, ...docData } };
  },

  getAttendance: async (params = {}) => {
    const user = await requireCurrentUser();
    const [allAtt, rawUsers, allLeaves] = await Promise.all([
      getAllDocs('attendance'),
      getAllDocs('users'),
      getAllDocs('leave_requests'),
    ]);
    const empMap = new Map(rawUsers.map((u) => [u.id, u]));

    let rows = allAtt;
    if (user.role !== 'hr') {
      rows = rows.filter((a) => a.employee_id === user.id);
    } else if (params.employeeId) {
      rows = rows.filter((a) => a.employee_id === String(params.employeeId));
    }
    if (params.date) {
      rows = rows.filter((a) => a.date === params.date);
    }
    rows.sort((a, b) => String(b.date).localeCompare(String(a.date)));

    const enriched = rows.map((r) => {
      const emp = empMap.get(r.employee_id) || {};
      return {
        ...r,
        employee_name: emp.name || 'Employee',
        employee_code: emp.employee_code || '',
        department: emp.department || '',
      };
    });

    if (user.role !== 'hr') {
      const month = (params.date || formatDateISO()).slice(0, 7);
      const monthlyLateSummary = await getMonthlyLateSummary(user.id, month);
      const approvedLeaves = allLeaves.filter(
        (l) => l.employee_id === user.id && l.status === 'approved'
      );
      return { records: enriched, monthlyLateSummary, approvedLeaves };
    }

    return { records: enriched };
  },

  markAttendance: async (payload) => {
    const user = await requireCurrentUser();
    const targetEmpId =
      user.role === 'hr' && payload.employeeId ? String(payload.employeeId) : user.id;
    const date = normalizeDateStr(payload.date || formatDateISO());
    const docId = `${targetEmpId}_${date}`;
    const existingSnap = await getDoc(doc(db, 'attendance', docId));
    const existing = existingSnap.exists() ? existingSnap.data() : {};

    const empSnap = await getDoc(doc(db, 'users', targetEmpId));
    const emp = empSnap.exists() ? { id: targetEmpId, ...empSnap.data() } : user;
    const shift = await resolveShiftForEmployee(emp);

    const merged = {
      employee_id: targetEmpId,
      date,
      status: payload.status || existing.status || 'present',
      entry_time: payload.entryTime !== undefined ? payload.entryTime : existing.entry_time || null,
      exit_time: payload.exitTime !== undefined ? payload.exitTime : existing.exit_time || null,
      lunch_out: payload.lunchOut !== undefined ? payload.lunchOut : existing.lunch_out || null,
      lunch_in: payload.lunchIn !== undefined ? payload.lunch_in : existing.lunch_in || null,
      tea_out: payload.teaOut !== undefined ? payload.teaOut : existing.tea_out || null,
      tea_in: payload.teaIn !== undefined ? payload.teaIn : existing.tea_in || null,
      gate_pass_out:
        payload.gatePassOut !== undefined ? payload.gatePassOut : existing.gate_pass_out || null,
      gate_pass_in:
        payload.gatePassIn !== undefined ? payload.gatePassIn : existing.gate_pass_in || null,
      gate_pass_reason:
        payload.gatePassReason !== undefined
          ? payload.gatePassReason
          : existing.gate_pass_reason || '',
      gate_pass_approved_by:
        payload.gatePassApprovedBy !== undefined
          ? payload.gatePassApprovedBy
          : existing.gate_pass_approved_by || '',
      overtime_from:
        payload.overtimeFrom !== undefined ? payload.overtimeFrom : existing.overtime_from || null,
      overtime_to:
        payload.overtimeTo !== undefined ? payload.overtimeTo : existing.overtime_to || null,
      note: payload.note !== undefined ? payload.note : existing.note || '',
      marked_by: user.id,
      marked_by_role: user.role,
      updated_at: new Date().toISOString(),
    };

    merged.late_minutes =
      merged.status === 'absent'
        ? 0
        : calcLateMinutes(merged.entry_time, shift.start_time, shift.grace_minutes);
    merged.worked_minutes = calcWorkedMinutes(merged);
    merged.overtime_minutes = calcOvertimeMinutes(merged.overtime_from, merged.overtime_to);

    if (
      merged.worked_minutes != null &&
      merged.worked_minutes > 0 &&
      merged.worked_minutes < Number(shift.half_day_hours || 4) * 60 &&
      merged.status === 'present' &&
      user.role !== 'hr'
    ) {
      merged.status = 'half_day';
    }

    await setDoc(doc(db, 'attendance', docId), merged);

    if (merged.late_minutes > 0 && !existing.late_minutes) {
      await addDoc(collection(db, 'notifications'), {
        recipient_role: 'hr',
        employee_id: targetEmpId,
        attendance_id: docId,
        type: 'late_entry',
        title: `Late Entry: ${emp.name || 'Employee'}`,
        message: `${emp.name || 'Employee'} arrived ${merged.late_minutes} min late on ${date}.`,
        late_minutes: merged.late_minutes,
        monthly_late_total: merged.late_minutes,
        is_read: false,
        created_at: new Date().toISOString(),
      });
    }

    const monthlyLateSummary = await getMonthlyLateSummary(targetEmpId, date.slice(0, 7));
    return { record: { id: docId, ...merged }, monthlyLateSummary };
  },

  bulkMarkAttendance: async (dateParam, entries = []) => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr') throw new Error('HR access required');
    const targetDate = normalizeDateStr(dateParam || formatDateISO());
    const [allAtt, allLeaves] = await Promise.all([
      getAllDocs('attendance'),
      getAllDocs('leave_requests'),
    ]);
    const existingByEmp = new Map(
      allAtt.filter((a) => a.date === targetDate).map((a) => [a.employee_id, a])
    );
    const onLeaveSet = new Set(
      allLeaves
        .filter((l) => l.status === 'approved' && l.start_date <= targetDate && l.end_date >= targetDate)
        .map((l) => l.employee_id)
    );

    const batch = writeBatch(db);
    let updated = 0;
    let skipped = 0;

    for (const entry of entries) {
      const empId = String(entry.employeeId);
      const nextStatus = entry.status || 'present';
      const existing = existingByEmp.get(empId);

      // Never overwrite already-marked Present / Half-Day or Approved Leave records
      if (
        onLeaveSet.has(empId) ||
        existing?.status === 'present' ||
        existing?.status === 'half_day' ||
        (nextStatus === 'absent' && existing?.status === 'absent')
      ) {
        skipped += 1;
        continue;
      }

      const docId = `${empId}_${targetDate}`;
      batch.set(
        doc(db, 'attendance', docId),
        {
          employee_id: empId,
          date: targetDate,
          status: nextStatus,
          entry_time: entry.entryTime || null,
          exit_time: entry.exitTime || null,
          late_minutes: 0,
          overtime_minutes: 0,
          marked_by: user.id,
          marked_by_role: 'hr',
          note: entry.note || '',
          updated_at: new Date().toISOString(),
        },
        { merge: true }
      );
      updated += 1;
    }

    if (updated > 0) {
      await batch.commit();
    }
    return { updated, skipped, date: targetDate };
  },

  getNotifications: async () => {
    const user = await requireCurrentUser();
    const all = await getAllDocs('notifications');
    const filtered = all
      .filter((n) =>
        user.role === 'hr' ? n.recipient_role === 'hr' : n.employee_id === user.id
      )
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    const unreadCount = filtered.filter((n) => !n.is_read).length;
    return { notifications: filtered, unreadCount };
  },

  markNotificationRead: async (id) => {
    await requireCurrentUser();
    await updateDoc(doc(db, 'notifications', id), { is_read: true });
    return { ok: true };
  },

  markAllNotificationsRead: async () => {
    const user = await requireCurrentUser();
    const all = await getAllDocs('notifications');
    const batch = writeBatch(db);
    for (const n of all) {
      const match = user.role === 'hr' ? n.recipient_role === 'hr' : n.employee_id === user.id;
      if (match && !n.is_read) {
        batch.update(doc(db, 'notifications', n.id), { is_read: true });
      }
    }
    await batch.commit();
    return { ok: true };
  },

  getLeaves: async (arg) => {
    const user = await requireCurrentUser();
    const params = typeof arg === 'string' ? { status: arg } : arg || {};
    const [allLeaves, rawUsers] = await Promise.all([
      getAllDocs('leave_requests'),
      getAllDocs('users'),
    ]);
    const empMap = new Map(rawUsers.map((u) => [u.id, u]));

    let list = allLeaves;
    if (user.role !== 'hr') {
      list = list.filter((l) => l.employee_id === user.id || l.team_leader_id === user.id);
    }
    if (params.status && params.status !== 'all') {
      list = list.filter((l) => l.status === params.status);
    }
    list.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));

    return {
      leaves: list.map((l) => {
        const emp = empMap.get(l.employee_id) || {};
        return {
          ...l,
          employee_name: emp.name || 'Employee',
          employee_code: emp.employee_code || '',
          department: emp.department || '',
        };
      }),
    };
  },

  applyLeave: async (payload) => {
    const user = await requireCurrentUser();
    const docData = {
      employee_id: user.id,
      start_date: normalizeDateStr(payload.startDate),
      end_date: normalizeDateStr(payload.endDate),
      leave_type: payload.leaveType || 'casual',
      reason: String(payload.reason || '').trim(),
      status: 'pending',
      team_leader_id: payload.teamLeaderId || user.reporting_to || null,
      reviewed_by: null,
      review_note: '',
      hr_notified: false,
      created_at: new Date().toISOString(),
      reviewed_at: null,
    };
    const ref = await addDoc(collection(db, 'leave_requests'), docData);
    return { leave: { id: ref.id, ...docData } };
  },

  reviewLeave: async (id, status, reviewNote = '') => {
    const user = await requireCurrentUser();
    if (!['approved', 'rejected'].includes(status)) throw new Error('Invalid status');
    await updateDoc(doc(db, 'leave_requests', id), {
      status,
      reviewed_by: user.id,
      review_note: reviewNote,
      reviewed_at: new Date().toISOString(),
    });
    const snap = await getDoc(doc(db, 'leave_requests', id));
    return { leave: { id, ...snap.data() } };
  },

  getAttendanceCorrections: async (arg) => {
    const user = await requireCurrentUser();
    const params = typeof arg === 'string' ? { status: arg } : arg || {};
    const [all, rawUsers] = await Promise.all([
      getAllDocs('attendance_corrections'),
      getAllDocs('users'),
    ]);
    const empMap = new Map(rawUsers.map((u) => [u.id, u]));
    let list = all;
    if (user.role !== 'hr') {
      list = list.filter((c) => c.employee_id === user.id || c.team_leader_id === user.id);
    }
    if (params.status && params.status !== 'all') {
      list = list.filter((c) => c.status === params.status);
    }
    list.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    return {
      corrections: list.map((c) => {
        const emp = empMap.get(c.employee_id) || {};
        return {
          ...c,
          employee_name: emp.name || 'Employee',
          employee_code: emp.employee_code || '',
          department: emp.department || '',
        };
      }),
    };
  },

  createAttendanceCorrection: async (payload) => {
    const user = await requireCurrentUser();
    const docData = {
      employee_id: user.id,
      date: normalizeDateStr(payload.date),
      issue_type: payload.issueType || 'Missed Punch',
      requested_entry: payload.requestedEntry || null,
      requested_exit: payload.requestedExit || null,
      reason: String(payload.reason || '').trim(),
      status: 'pending',
      team_leader_id: payload.teamLeaderId || user.reporting_to || null,
      reviewed_by: null,
      review_note: '',
      hr_notified: false,
      created_at: new Date().toISOString(),
      reviewed_at: null,
    };
    const ref = await addDoc(collection(db, 'attendance_corrections'), docData);
    return { correction: { id: ref.id, ...docData } };
  },

  reviewAttendanceCorrection: async (id, status, reviewNote = '') => {
    const user = await requireCurrentUser();
    if (!['approved', 'rejected'].includes(status)) throw new Error('Invalid status');
    const corrRef = doc(db, 'attendance_corrections', id);
    const corrSnap = await getDoc(corrRef);
    if (!corrSnap.exists()) throw new Error('Correction request not found');
    const corr = corrSnap.data();

    await updateDoc(corrRef, {
      status,
      reviewed_by: user.id,
      review_note: reviewNote,
      reviewed_at: new Date().toISOString(),
    });

    if (status === 'approved') {
      const attId = `${corr.employee_id}_${corr.date}`;
      const attRef = doc(db, 'attendance', attId);
      const attSnap = await getDoc(attRef);
      const existing = attSnap.exists() ? attSnap.data() : {};
      const nextEntry = corr.requested_entry || existing.entry_time || null;
      const nextExit = corr.requested_exit || existing.exit_time || null;
      const updatedAtt = {
        ...existing,
        employee_id: corr.employee_id,
        date: corr.date,
        status: existing.status || 'present',
        entry_time: nextEntry,
        exit_time: nextExit,
        marked_by: user.id,
        marked_by_role: user.role,
        updated_at: new Date().toISOString(),
      };
      updatedAtt.worked_minutes = calcWorkedMinutes(updatedAtt);
      await setDoc(attRef, updatedAtt);
    }

    const updatedSnap = await getDoc(corrRef);
    return { correction: { id, ...updatedSnap.data() } };
  },

  getHolidays: async () => {
    await requireCurrentUser();
    const [fsHolidays, rawUsers, googleHolidays] = await Promise.all([
      getAllDocs('holidays'),
      getAllDocs('users'),
      getGoogleIndianHolidays().catch(() => []),
    ]);
    const mergedMap = new Map();
    for (const gh of googleHolidays) {
      if (gh?.date) mergedMap.set(gh.date, gh);
    }
    for (const h of fsHolidays) {
      if (h?.date) mergedMap.set(h.date, h);
    }
    const holidays = Array.from(mergedMap.values()).sort((a, b) =>
      String(a.date).localeCompare(String(b.date))
    );
    const birthdays = rawUsers
      .filter((u) => u.date_of_birth)
      .map((u) => ({
        id: u.id,
        name: u.name,
        employee_code: u.employee_code || '',
        department: u.department || '',
        date_of_birth: normalizeDateStr(u.date_of_birth),
      }));
    return { holidays, birthdays };
  },

  syncGoogleIndianHolidays: async () => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr') throw new Error('HR access required');
    const googleHolidays = await getGoogleIndianHolidays(true);
    const batch = writeBatch(db);
    for (const h of googleHolidays) {
      batch.set(
        doc(db, 'holidays', h.date),
        {
          title: h.title,
          date: h.date,
          type: h.type || 'Festival Holiday',
          applicable_to: 'All Departments',
          status: 'active',
          source: 'google-indian-calendar',
          updated_at: new Date().toISOString(),
        },
        { merge: true }
      );
    }
    await batch.commit();
    return { synced: googleHolidays.length };
  },

  createHoliday: async (payload) => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr') throw new Error('HR access required');
    const date = normalizeDateStr(payload.date);
    const data = {
      title: String(payload.title || '').trim(),
      date,
      type: payload.type || 'Public Holiday',
      applicable_to: payload.applicable_to || 'All Departments',
      status: payload.status || 'active',
      created_at: new Date().toISOString(),
    };
    await setDoc(doc(db, 'holidays', date), data);
    return { holiday: { id: date, ...data } };
  },

  deleteHoliday: async (id) => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr') throw new Error('HR access required');
    await deleteDoc(doc(db, 'holidays', id));
    return { ok: true };
  },

  getSettings: async () => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr') throw new Error('HR access required');
    await ensureInitialSeed();
    const snap = await getDoc(doc(db, 'company_settings', 'default'));
    return {
      settings: {
        ...DEFAULT_SETTINGS,
        ...(snap.exists() ? snap.data().settings || {} : {}),
      },
    };
  },

  saveSettings: async (settings) => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr') throw new Error('HR access required');
    const merged = { ...DEFAULT_SETTINGS, ...settings };
    await setDoc(doc(db, 'company_settings', 'default'), {
      settings: merged,
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    });
    return { settings: merged };
  },

  getShifts: async () => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr') throw new Error('HR access required');
    await ensureInitialSeed();
    const [shifts, rawUsers] = await Promise.all([
      getAllDocs('shifts'),
      getAllDocs('users'),
    ]);
    const employees = rawUsers.filter((u) => u.role === 'employee');
    return {
      shifts: shifts.map((s) => ({
        ...s,
        assigned_count: employees.filter((e) => e.shift_name === s.name).length,
      })),
    };
  },

  createShift: async (payload) => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr') throw new Error('HR access required');
    const name = String(payload.name || '').trim();
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const data = {
      name,
      start_time: payload.start_time || '09:00',
      end_time: payload.end_time || '17:30',
      grace_minutes: Number(payload.grace_minutes ?? 10),
      late_limit_minutes: Number(payload.late_limit_minutes ?? 30),
      half_day_hours: Number(payload.half_day_hours ?? 4),
      is_default: Boolean(payload.is_default),
      status: payload.status || 'active',
      created_at: new Date().toISOString(),
    };
    await setDoc(doc(db, 'shifts', id), data);
    return { shift: { id, ...data } };
  },

  updateShift: async (id, payload) => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr') throw new Error('HR access required');
    await updateDoc(doc(db, 'shifts', id), payload);
    const snap = await getDoc(doc(db, 'shifts', id));
    return { shift: { id, ...snap.data() } };
  },

  assignEmployeeShift: async (idOrBulk, payload) => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr') throw new Error('HR access required');
    const shiftName = payload.shiftName || payload.shift_name;
    if (idOrBulk === 'bulk' && Array.isArray(payload.employeeIds)) {
      const batch = writeBatch(db);
      for (const empId of payload.employeeIds) {
        batch.update(doc(db, 'users', String(empId)), { shift_name: shiftName });
      }
      await batch.commit();
      return { updated: payload.employeeIds.length, shiftName };
    }
    await updateDoc(doc(db, 'users', String(idOrBulk)), { shift_name: shiftName });
    return { ok: true, shiftName };
  },

  getExportData: async (month, department = 'all') => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr') throw new Error('HR access required');
    return getExportData(month, department);
  },

  downloadExportCsv: async (month, department = 'all') => {
    const { rows } = await api.getExportData(month, department);
    const headers = [
      'Date',
      'Employee Code',
      'Name',
      'Department',
      'Status',
      'Entry Time',
      'Exit Time',
      'Late Minutes',
      'Worked Minutes',
      'Overtime Minutes',
      'Note',
    ];
    const csvLines = [
      headers.join(','),
      ...rows.map((r) =>
        [
          r.date,
          r.employee_code,
          `"${String(r.name || '').replace(/"/g, '""')}"`,
          `"${String(r.department || '').replace(/"/g, '""')}"`,
          r.status,
          r.entry_time,
          r.exit_time,
          r.late_minutes,
          r.worked_minutes,
          r.overtime_minutes,
          `"${String(r.note || '').replace(/"/g, '""')}"`,
        ].join(',')
      ),
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const filename = `attendance-${month}${department !== 'all' ? `-${department}` : ''}.csv`;
    await shareOrDownloadFile(blob, filename, 'HRAMS Attendance Export');
  },
};
