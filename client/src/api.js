import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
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
  HALF_DAY_THRESHOLD_MINUTES,
  MAX_DAILY_GATE_PASS_MINUTES,
  MONTHLY_LATE_LIMIT_MINUTES,
  calcGatePassMinutes,
  calcLateMinutes,
  calcOvertimeMinutes,
  calcWorkedMinutes,
  createAuthUserWithSecondary,
  enrichUsers,
  ensureInitialSeed,
  formatDateISO,
  getAllDocs,
  getDocsForEmployee,
  getDocsForEmployeeOrTL,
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
  getMyPayroll,
} from './services/firebaseAnalytics';
import XLSXStyle from 'xlsx-js-style';
import { getAttendanceStatusStyle, shareOrDownloadFile } from './utils/exportFile';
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
    onSnapshot(collection(db, 'guard_attendance'), () => onEvent({ type: 'attendance_updated' }), () => {}),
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
      employee_code: 'YYF-001',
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
      employee_code: 'YYF-101',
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

  try {
    const guardUid = await createAuthUserWithSecondary('guard@company.com', 'guard123');
    const guardDoc = {
      name: 'Main Gate Security',
      email: 'guard@company.com',
      role: 'guard',
      employee_code: 'YYF-301',
      department: 'Security',
      designation: 'Security Guard',
      phone: '',
      shift_name: 'General (09:00 - 17:30)',
      employment_status: 'active',
      category: 'S',
      salary: 0,
      nationality: 'Indian',
      created_at: new Date().toISOString(),
    };
    await setDoc(doc(db, 'users', guardUid), guardDoc);
    await syncEmployeeDirectoryEntry({ id: guardUid, ...guardDoc });
  } catch {
    // Ignore if already exists in Auth
  }
}

async function createAndSignInGuardDemoUser() {
  const cred = await createUserWithEmailAndPassword(auth, 'guard@company.com', 'guard123');
  const guardUid = cred.user.uid;
  const guardDoc = {
    name: 'Main Gate Security',
    email: 'guard@company.com',
    role: 'guard',
    employee_code: 'YYF-301',
    department: 'Security',
    designation: 'Security Guard',
    phone: '',
    shift_name: 'General (09:00 - 17:30)',
    employment_status: 'active',
    category: 'S',
    salary: 0,
    nationality: 'Indian',
    created_at: new Date().toISOString(),
  };
  await setDoc(doc(db, 'users', guardUid), guardDoc);
  await syncEmployeeDirectoryEntry({ id: guardUid, ...guardDoc });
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
        email = 'emp101@company.com';
      } else if (raw.toUpperCase() === 'YYF-301') {
        email = 'guard@company.com';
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
      } else if (email === 'guard@company.com' && password === 'guard123') {
        try {
          await createAndSignInGuardDemoUser();
        } catch (createErr) {
          throw new Error(createErr?.message || err?.message || 'Unable to sign in as Security Guard');
        }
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
    const category = String(payload.category || 'S').toUpperCase() === 'W' ? 'W' : 'S';
    const defaultShift = category === 'W' ? 'Worker (08:00 - 18:00)' : 'Staff (09:00 - 17:30)';
    const empDoc = {
      name: String(payload.name || '').trim(),
      email,
      role: 'employee',
      employee_code: String(payload.employeeCode || payload.employee_code || '').trim() || null,
      department: String(payload.department || 'Engineering').trim(),
      factory: String(payload.factory || 'YYU').trim().toUpperCase(),
      designation: String(payload.designation || '').trim(),
      phone: String(payload.phone || '').trim(),
      shift_name: String(payload.shiftName || payload.shift_name || defaultShift),
      employment_status: payload.employment_status || payload.employmentStatus || 'active',
      joining_date: payload.joining_date || payload.joiningDate || null,
      date_of_birth: payload.date_of_birth || payload.dateOfBirth || null,
      reporting_to: payload.reporting_to || payload.reportingTo || null,
      category,
      father_name: payload.father_name || payload.fatherName || '',
      working_experience: payload.working_experience || payload.workingExperience || '',
      skill_level: payload.skill_level || payload.skillLevel || '',
      qualification: payload.qualification || '',
      address: payload.address || '',
      bank_details: payload.bank_details || payload.bankDetails || '',
      salary: Number(payload.salary || 0),
      nationality: payload.nationality || 'Indian',
      gender: payload.gender || '',
      marital_status: payload.marital_status || payload.maritalStatus || '',
      document_1: payload.document_1 || payload.document1 || '',
      document_1_name: payload.document_1_name || payload.document1Name || '',
      document_2: payload.document_2 || payload.document2 || '',
      document_2_name: payload.document_2_name || payload.document2Name || '',
      photo_url: payload.photo_url || payload.photoUrl || '',
      photo_name: payload.photo_name || payload.photoName || '',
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

  sendEmployeePasswordReset: async (email) => {
    const current = await requireCurrentUser();
    if (current.role !== 'hr') throw new Error('HR access required');
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail) throw new Error('Employee email is required');
    await sendPasswordResetEmail(auth, cleanEmail);
    return { sent: true, email: cleanEmail };
  },

  updateEmployee: async (id, payload) => {
    const current = await requireCurrentUser();
    if (current.role !== 'hr') throw new Error('HR access required');
    const fieldMap = {
      employeeCode: 'employee_code',
      factory: 'factory',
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

  getMyPayroll: async (month) => {
    const user = await requireCurrentUser();
    return getMyPayroll(user, month);
  },

  getMonthlyHRReport: async (month, department = 'all') => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr') throw new Error('HR access required');
    return getMonthlyHRReport(month, department);
  },

  savePayrollOverride: async (month, employeeId, override) => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr') throw new Error('HR access required');
    const docRef = doc(db, 'company_settings', `payroll_overrides_${month}`);
    const snap = await getDoc(docRef);
    const current = snap.exists() ? snap.data()?.overrides || {} : {};
    if (override === null) {
      delete current[employeeId];
    } else {
      current[employeeId] = {
        ...override,
        updated_by: user.id,
        updated_at: new Date().toISOString(),
      };
    }
    await setDoc(docRef, {
      month,
      overrides: current,
      updated_at: new Date().toISOString(),
    });
    return { success: true };
  },

  getEmployees: async (dateParam) => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr' && user.role !== 'guard') throw new Error('HR or Security access required');
    const date = dateParam || formatDateISO();
    const month = date.slice(0, 7);
    const isGuardUser = user.role === 'guard';
    const [rawUsers, allAtt, allGuardAtt, allLeaves] = await Promise.all([
      getAllDocs('users'),
      isGuardUser ? getAllDocs('guard_attendance') : getAllDocs('attendance'),
      user.role === 'hr' ? getAllDocs('guard_attendance').catch(() => []) : Promise.resolve([]),
      user.role === 'hr' ? getAllDocs('leave_requests') : Promise.resolve([]),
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
        const guardRec =
          user.role === 'hr'
            ? allGuardAtt.find((g) => g.employee_id === e.id && g.date === date)
            : null;
        const monthAtt = empAtt.filter((a) => String(a.date || '').startsWith(month));
        const workingAtt = empAtt.filter(
          (a) => a.status !== 'weekoff' && a.status !== 'holiday'
        );
        const present = workingAtt.filter((a) => a.status === 'present').length;
        const halfDay = workingAtt.filter((a) => a.status === 'half_day').length;
        const total = workingAtt.length;
        const monthlyLate = monthAtt.reduce(
          (s, a) => s + (Number(a.late_minutes || 0) > 10 ? Number(a.late_minutes || 0) : 0),
          0
        );
        const monthlyLateCount = monthAtt.filter((a) => Number(a.late_minutes || 0) > 10).length;
        const monthlyLateHalfDays =
          monthlyLate > MONTHLY_LATE_LIMIT_MINUTES ? Math.floor(monthlyLateCount / 3) : 0;
        const monthlyGatePassMinutes = monthAtt.reduce(
          (s, a) => s + calcGatePassMinutes(a),
          0
        );
        const monthlyAbsent = monthAtt.filter((a) => a.status === 'absent').length;
        const monthlyHalf = monthAtt.filter((a) => a.status === 'half_day').length;
        const monthlyHolidays = monthAtt.filter((a) => a.status === 'holiday').length;
        const monthlyWeekoffs = monthAtt.filter((a) => a.status === 'weekoff').length;
        const monthlyManualLeaves = monthAtt.filter((a) => a.status === 'leave').length;
        const monthlyApprovedLeaves = allLeaves.filter(
          (l) =>
            l.employee_id === e.id &&
            l.status === 'approved' &&
            String(l.start_date || '').slice(0, 7) <= month &&
            String(l.end_date || '').slice(0, 7) >= month
        ).length;
        const onLeaveToday = allLeaves.some(
          (l) =>
            l.employee_id === e.id &&
            l.status === 'approved' &&
            l.start_date <= date &&
            l.end_date >= date
        );
        const todayGatePassMinutes = todayRec ? calcGatePassMinutes(todayRec) : 0;
        const monthlyBonusEligible =
          monthlyAbsent === 0 &&
          monthlyHalf === 0 &&
          monthlyManualLeaves === 0 &&
          monthlyApprovedLeaves === 0 &&
          monthlyLateHalfDays === 0;
        return {
          ...e,
          today: todayRec || null,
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
          today_gate_pass_minutes: todayGatePassMinutes,
          today_gate_pass_reason: todayRec?.gate_pass_reason || '',
          today_gate_pass_approved_by: todayRec?.gate_pass_approved_by || '',
          today_note: todayRec?.note || '',
          guard_status: guardRec?.status || null,
          guard_entry_time: guardRec?.entry_time || null,
          guard_exit_time: guardRec?.exit_time || null,
          guard_gate_pass_out: guardRec?.gate_pass_out || null,
          guard_gate_pass_in: guardRec?.gate_pass_in || null,
          guard_gate_pass_reason: guardRec?.gate_pass_reason || '',
          guard_note: guardRec?.note || '',
          present_count: present,
          half_day_count: halfDay,
          total_count: total,
          monthly_late_minutes: monthlyLate,
          monthly_late_count: monthlyLateCount,
          monthly_late_half_days: monthlyLateHalfDays,
          monthly_late_remaining: Math.max(MONTHLY_LATE_LIMIT_MINUTES - monthlyLate, 0),
          monthly_gate_pass_minutes: monthlyGatePassMinutes,
          monthly_gate_pass_exceeded: monthlyGatePassMinutes > 180,
          monthly_holiday_count: monthlyHolidays,
          monthly_weekoff_count: monthlyWeekoffs,
          monthly_bonus_eligible: monthlyBonusEligible,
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
      user.role === 'hr'
        ? getAllDocs('permission_requests')
        : getDocsForEmployeeOrTL('permission_requests', user.id),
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
      decision_by_name: user.name || '',
      decision_note: payload.decisionNote || '',
      decided_at: new Date().toISOString(),
      hr_notified: true,
    };
    await updateDoc(doc(db, 'permission_requests', id), updates);
    const snap = await getDoc(doc(db, 'permission_requests', id));
    const perm = { id, ...snap.data() };

    // Notify HR when Team Leader (or non-HR) approves/rejects a Gate Pass / Permission
    if (user.role !== 'hr') {
      const empSnap = await getDoc(doc(db, 'users', perm.employee_id)).catch(() => null);
      const emp = empSnap?.exists() ? empSnap.data() : {};
      await addDoc(collection(db, 'notifications'), {
        recipient_role: 'hr',
        employee_id: perm.employee_id,
        permission_id: id,
        type: 'gate_pass_decision',
        title: `Gate Pass ${status.toUpperCase()}: ${emp.name || 'Employee'} (${emp.employee_code || ''})`,
        message: `Team Leader ${user.name || ''} ${status} ${emp.name || 'Employee'}'s ${perm.permission_type || 'Gate Pass'} request for ${perm.date || ''}.${payload.decisionNote ? ` Note: ${payload.decisionNote}` : ''}`,
        is_read: false,
        created_at: new Date().toISOString(),
      });
    }
    return { permission: perm };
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
    const isHR = user.role === 'hr';
    const [allAtt, rawUsers, allLeaves] = await Promise.all([
      isHR ? getAllDocs('attendance') : getDocsForEmployee('attendance', user.id),
      getAllDocs('users'),
      isHR
        ? getAllDocs('leave_requests')
        : getDocsForEmployeeOrTL('leave_requests', user.id),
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
    const canMarkOthers = user.role === 'hr' || user.role === 'guard';
    const targetEmpId =
      canMarkOthers && payload.employeeId ? String(payload.employeeId) : user.id;
    const date = normalizeDateStr(payload.date || formatDateISO());
    const docId = `${targetEmpId}_${date}`;
    const targetCol = user.role === 'guard' ? 'guard_attendance' : 'attendance';
    const existingSnap = await getDoc(doc(db, targetCol, docId));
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
      merged.status === 'absent' ||
      merged.status === 'holiday' ||
      merged.status === 'weekoff' ||
      merged.status === 'leave'
        ? 0
        : calcLateMinutes(merged.entry_time, shift.start_time, shift.grace_minutes);
    merged.worked_minutes = calcWorkedMinutes(merged);
    merged.overtime_minutes = calcOvertimeMinutes(
      merged.overtime_from,
      merged.overtime_to,
      emp.category || 'S'
    );

    const recGatePassMins = calcGatePassMinutes(merged);
    const isSpecial =
      merged.status === 'holiday' || merged.status === 'weekoff' || merged.status === 'leave';

    // Rule 6: Duty < 4 hours (240 min) is treated as full-day Absent
    if (
      !isSpecial &&
      merged.worked_minutes != null &&
      merged.worked_minutes > 0 &&
      merged.worked_minutes < Number(shift.half_day_hours || 4) * 60 &&
      recGatePassMins === 0 &&
      user.role !== 'hr'
    ) {
      merged.status = 'absent';
    } else if (
      // Rule 5: Gate pass > 2 hours (120 min) is treated as Half Day
      !isSpecial &&
      recGatePassMins > MAX_DAILY_GATE_PASS_MINUTES &&
      merged.status === 'present'
    ) {
      merged.status = 'half_day';
    }

    await setDoc(doc(db, targetCol, docId), merged);

    if (user.role !== 'guard' && merged.late_minutes > 0 && !existing.late_minutes) {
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

  requestProfileCorrection: async ({ field, currentValue = '', correctValue = '', reason = '' }) => {
    const user = await requireCurrentUser();
    if (!field || !String(correctValue || '').trim()) {
      throw new Error('Please select a field and enter the correct value');
    }
    const payload = {
      recipient_role: 'hr',
      employee_id: user.id,
      type: 'profile_correction_request',
      title: `Data Correction Request: ${user.name || 'Employee'} (${user.employee_code || ''})`,
      message: `${user.name || 'Employee'} requested to update "${field}" from "${currentValue || '—'}" to "${correctValue}". Reason: ${reason || 'Data mismatch'}`,
      field_name: field,
      current_value: String(currentValue || ''),
      requested_value: String(correctValue || ''),
      reason: String(reason || ''),
      is_read: false,
      created_at: new Date().toISOString(),
    };
    const docRef = await addDoc(collection(db, 'notifications'), payload);
    return { id: docRef.id, ...payload };
  },

  reportMissedPunch: async (type = 'in') => {
    const user = await requireCurrentUser();
    if (user.role === 'hr') return null;
    const today = formatDateISO();
    const docId = `missed_${user.id}_${today}_${type}`;
    const existing = await getDoc(doc(db, 'notifications', docId));
    if (existing.exists()) return existing.data();

    const isWorker = String(user.category || 'S').toUpperCase() === 'W';
    const label = type === 'out' ? 'Punch Out' : 'Punch In';
    const windowText =
      type === 'out'
        ? isWorker
          ? '06:00 PM – 07:00 PM'
          : '05:30 PM – 06:30 PM'
        : isWorker
        ? '08:00 AM – 09:00 AM'
        : '09:00 AM – 10:00 AM';

    const payload = {
      recipient_role: 'hr',
      employee_id: user.id,
      type: type === 'out' ? 'missed_punch_out' : 'missed_punch_in',
      title: `Missed ${label}: ${user.name || 'Employee'} (${user.employee_code || ''})`,
      message: `${user.name || 'Employee'} missed ${label} window (${windowText}) on ${today}. Please fill manually.`,
      is_read: false,
      created_at: new Date().toISOString(),
    };
    await setDoc(doc(db, 'notifications', docId), payload, { merge: true });
    return payload;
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

  importAttendanceRows: async (rows = []) => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr') throw new Error('HR access required');
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new Error('No attendance rows to import');
    }

    const allUsers = await getAllDocs('users');
    const byCode = new Map();
    const byEmail = new Map();
    for (const u of allUsers) {
      if (u.employee_code) byCode.set(String(u.employee_code).trim().toLowerCase(), u);
      if (u.email) byEmail.set(String(u.email).trim().toLowerCase(), u);
    }

    const allowedStatuses = new Set(['present', 'half_day', 'absent', 'holiday', 'weekoff', 'leave']);
    const shiftCache = new Map();
    let imported = 0;
    let skipped = 0;
    const errors = [];

    // Process in chunks of 400 (Firestore batch limit is 500)
    for (let i = 0; i < rows.length; i += 400) {
      const chunk = rows.slice(i, i + 400);
      const batch = writeBatch(db);
      let chunkWrites = 0;

      for (const r of chunk) {
        const codeKey = String(r.employeeCode || r.employee_code || '').trim().toLowerCase();
        const emailKey = String(r.email || '').trim().toLowerCase();
        const emp = (codeKey && byCode.get(codeKey)) || (emailKey && byEmail.get(emailKey));
        const rawDate = String(r.date || '').trim();
        const date = normalizeDateStr(rawDate);

        if (!emp || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          skipped += 1;
          errors.push(
            !emp
              ? `Employee not found (${r.employeeCode || r.email || 'blank'})`
              : `Invalid date (${rawDate}) for ${emp.employee_code || emp.name}`
          );
          continue;
        }

        let shift = shiftCache.get(emp.id);
        if (!shift) {
          shift = await resolveShiftForEmployee(emp);
          shiftCache.set(emp.id, shift);
        }
        const rawStatus = String(r.status || 'present').trim().toLowerCase().replace(/\s+/g, '_');
        const status = allowedStatuses.has(rawStatus) ? rawStatus : 'present';
        const isSpecial = status === 'holiday' || status === 'weekoff' || status === 'leave';

        const entryTime =
          status === 'absent' || isSpecial ? null : r.entryTime ? String(r.entryTime).trim().slice(0, 5) : null;
        const exitTime =
          status === 'absent' || isSpecial ? null : r.exitTime ? String(r.exitTime).trim().slice(0, 5) : null;
        const gpOut = r.gatePassOut ? String(r.gatePassOut).trim().slice(0, 5) : null;
        const gpIn = r.gatePassIn ? String(r.gatePassIn).trim().slice(0, 5) : null;
        const otFrom = r.overtimeFrom ? String(r.overtimeFrom).trim().slice(0, 5) : null;
        const otTo = r.overtimeTo ? String(r.overtimeTo).trim().slice(0, 5) : null;

        const docObj = {
          employee_id: emp.id,
          date,
          status,
          entry_time: entryTime,
          exit_time: exitTime,
          gate_pass_out: gpOut,
          gate_pass_in: gpIn,
          gate_pass_reason: String(r.gatePassReason || '').trim(),
          gate_pass_approved_by: String(r.gatePassApprovedBy || (gpOut ? user.name : '')).trim(),
          overtime_from: otFrom,
          overtime_to: otTo,
          note: String(r.note || '').trim(),
          marked_by: user.id,
          marked_by_role: 'hr',
          updated_at: new Date().toISOString(),
        };

        docObj.late_minutes =
          status === 'absent' || isSpecial
            ? 0
            : calcLateMinutes(entryTime, shift.start_time, shift.grace_minutes);
        docObj.worked_minutes = calcWorkedMinutes(docObj);
        docObj.overtime_minutes = calcOvertimeMinutes(otFrom, otTo, emp.category || 'S');

        batch.set(doc(db, 'attendance', `${emp.id}_${date}`), docObj, { merge: true });
        chunkWrites += 1;
        imported += 1;
      }

      if (chunkWrites > 0) {
        await batch.commit();
      }
    }

    return { imported, skipped, errors: errors.slice(0, 10) };
  },

  bulkMarkSpecialStatus: async ({
    employeeIds = [],
    startDate,
    endDate,
    status = 'holiday',
    note = '',
  }) => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr') throw new Error('HR access required');
    const allowed = new Set(['holiday', 'weekoff', 'leave']);
    if (!allowed.has(status)) throw new Error('Invalid status type');
    if (!employeeIds.length) throw new Error('Please select at least one employee');

    const start = normalizeDateStr(startDate || formatDateISO());
    const end = normalizeDateStr(endDate || start);
    if (end < start) throw new Error('To Date cannot be before From Date');

    const dates = [];
    const cur = new Date(`${start}T00:00:00`);
    const last = new Date(`${end}T00:00:00`);
    let guard = 0;
    while (cur <= last && guard < 366) {
      dates.push(formatDateISO(cur));
      cur.setDate(cur.getDate() + 1);
      guard += 1;
    }

    const label =
      status === 'holiday' ? 'Holiday' : status === 'weekoff' ? 'Week Off' : 'Leave';
    const ops = [];
    for (const empId of employeeIds) {
      for (const date of dates) {
        ops.push({
          docId: `${empId}_${date}`,
          data: {
            employee_id: String(empId),
            date,
            status,
            entry_time: null,
            exit_time: null,
            lunch_out: null,
            lunch_in: null,
            tea_out: null,
            tea_in: null,
            gate_pass_out: null,
            gate_pass_in: null,
            overtime_from: null,
            overtime_to: null,
            late_minutes: 0,
            worked_minutes: null,
            overtime_minutes: 0,
            note: String(note || '').trim() || `Marked as ${label} by HR`,
            marked_by: user.id,
            marked_by_role: 'hr',
            updated_at: new Date().toISOString(),
          },
        });
      }
    }

    const CHUNK = 400;
    for (let i = 0; i < ops.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + CHUNK)) {
        batch.set(doc(db, 'attendance', op.docId), op.data, { merge: true });
      }
      await batch.commit();
    }

    return {
      updated: ops.length,
      employeeCount: employeeIds.length,
      dayCount: dates.length,
      status,
      startDate: start,
      endDate: end,
    };
  },

  getNotifications: async () => {
    const user = await requireCurrentUser();
    const all =
      user.role === 'hr'
        ? await getAllDocs('notifications')
        : await getDocsForEmployee('notifications', user.id);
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
    const all =
      user.role === 'hr'
        ? await getAllDocs('notifications')
        : await getDocsForEmployee('notifications', user.id);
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
      user.role === 'hr'
        ? getAllDocs('leave_requests')
        : getDocsForEmployeeOrTL('leave_requests', user.id),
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
      reviewed_by_name: user.name || '',
      review_note: reviewNote,
      reviewed_at: new Date().toISOString(),
      hr_notified: true,
    });
    const snap = await getDoc(doc(db, 'leave_requests', id));
    const leave = { id, ...snap.data() };

    // Notify HR when Team Leader (or non-HR) approves/rejects a Leave request
    if (user.role !== 'hr') {
      const empSnap = await getDoc(doc(db, 'users', leave.employee_id)).catch(() => null);
      const emp = empSnap?.exists() ? empSnap.data() : {};
      await addDoc(collection(db, 'notifications'), {
        recipient_role: 'hr',
        employee_id: leave.employee_id,
        leave_id: id,
        type: 'leave_decision',
        title: `Leave ${status.toUpperCase()}: ${emp.name || 'Employee'} (${emp.employee_code || ''})`,
        message: `Team Leader ${user.name || ''} ${status} ${emp.name || 'Employee'}'s ${leave.leave_type || 'leave'} request (${leave.start_date} to ${leave.end_date}).${reviewNote ? ` Note: ${reviewNote}` : ''}`,
        is_read: false,
        created_at: new Date().toISOString(),
      });
    }
    return { leave };
  },

  getAttendanceCorrections: async (arg) => {
    const user = await requireCurrentUser();
    const params = typeof arg === 'string' ? { status: arg } : arg || {};
    const [all, rawUsers] = await Promise.all([
      user.role === 'hr'
        ? getAllDocs('attendance_corrections')
        : getDocsForEmployeeOrTL('attendance_corrections', user.id),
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
    const prevSnap = await getDoc(doc(db, 'shifts', id));
    const prevName = prevSnap.exists() ? prevSnap.data()?.name : null;
    await updateDoc(doc(db, 'shifts', id), payload);
    // Keep employees assigned to this shift in sync when shift is renamed
    if (prevName && payload.name && String(payload.name).trim() !== prevName) {
      const nextName = String(payload.name).trim();
      const usersSnap = await getDocs(collection(db, 'users'));
      const batch = writeBatch(db);
      let updatedCount = 0;
      usersSnap.forEach((d) => {
        if (d.data()?.shift_name === prevName) {
          batch.update(doc(db, 'users', d.id), { shift_name: nextName });
          updatedCount += 1;
        }
      });
      if (updatedCount > 0) await batch.commit();
    }
    const snap = await getDoc(doc(db, 'shifts', id));
    return { shift: { id, ...snap.data() } };
  },

  deleteShift: async (id) => {
    const user = await requireCurrentUser();
    if (user.role !== 'hr') throw new Error('HR access required');
    await deleteDoc(doc(db, 'shifts', id));
    return { deleted: true, id };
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
    const report = await api.getMonthlyHRReport(month, department);
    const dayCols = (report.dayMeta || report.dayHeaders.map((d) => ({ day: d, weekday: '' }))).map(
      (meta) => (meta.weekday ? `${meta.day}\n${meta.weekday}` : String(meta.day))
    );

    const headerRow = [
      'Sr',
      'ID',
      'Cat',
      'Name',
      'Father',
      'Dept',
      ...dayCols,
      'Gate Pass',
      'Holiday this month',
      'Working days this month',
      'Absence this month',
      'OT this month',
      '+Add leave',
    ];

    const dataRows = (report.rows || []).map((r, idx) => [
      r.srNo || idx + 1,
      r.employee_code || '',
      r.category || 'S',
      r.name || '',
      r.father_name || '',
      r.department || '',
      ...(r.days || []),
      r.gatePassHours ?? 0,
      r.holidayDays ?? 0,
      r.workingDays ?? 0,
      r.absentDays ?? 0,
      r.otHours ?? 0,
      r.leaveDays ?? 0,
    ]);

    const worksheet = XLSXStyle.utils.aoa_to_sheet([headerRow, ...dataRows]);
    worksheet['!cols'] = [
      { wch: 5 },  // Sr
      { wch: 9 },  // ID
      { wch: 5 },  // Cat
      { wch: 24 }, // Name
      { wch: 22 }, // Father
      { wch: 15 }, // Dept
      ...dayCols.map(() => ({ wch: 4.5 })),
      { wch: 10 }, // Gate Pass
      { wch: 16 }, // Holiday this month
      { wch: 21 }, // Working days this month
      { wch: 17 }, // Absence this month
      { wch: 13 }, // OT this month
      { wch: 11 }, // +Add leave
    ];
    worksheet['!rows'] = [
      { hpt: 28 },
      ...dataRows.map(() => ({ hpt: 20 })),
    ];

    const thinBorder = {
      top: { style: 'thin', color: { rgb: 'CBD5E1' } },
      bottom: { style: 'thin', color: { rgb: 'CBD5E1' } },
      left: { style: 'thin', color: { rgb: 'CBD5E1' } },
      right: { style: 'thin', color: { rgb: 'CBD5E1' } },
    };
    const firstDayCol = 6;
    const lastDayCol = firstDayCol + dayCols.length - 1;
    const totalCols = headerRow.length;

    // Style header row matching app UI
    for (let c = 0; c < totalCols; c += 1) {
      const addr = XLSXStyle.utils.encode_cell({ r: 0, c });
      if (!worksheet[addr]) continue;
      worksheet[addr].s = {
        fill: { patternType: 'solid', fgColor: { rgb: '4F46E5' } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: 'FFFFFF' } },
        alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
        border: thinBorder,
      };
    }

    // Style data rows and apply exact AttendanceCalendar colors to day cells
    for (let rIdx = 0; rIdx < dataRows.length; rIdx += 1) {
      const sheetRow = rIdx + 1;
      for (let c = 0; c < totalCols; c += 1) {
        const addr = XLSXStyle.utils.encode_cell({ r: sheetRow, c });
        if (!worksheet[addr]) continue;
        if (c >= firstDayCol && c <= lastDayCol) {
          const st = getAttendanceStatusStyle(worksheet[addr].v);
          worksheet[addr].s = st
            ? {
                fill: { patternType: 'solid', fgColor: { rgb: st.bgHex } },
                font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: st.fgHex } },
                alignment: { horizontal: 'center', vertical: 'center' },
                border: thinBorder,
              }
            : {
                font: { name: 'Calibri', sz: 10, color: { rgb: '334155' } },
                alignment: { horizontal: 'center', vertical: 'center' },
                border: thinBorder,
              };
        } else {
          worksheet[addr].s = {
            font: { name: 'Calibri', sz: 10, color: { rgb: '1E293B' } },
            alignment: { horizontal: c === 3 || c === 4 || c === 5 ? 'left' : 'center', vertical: 'center' },
            border: thinBorder,
          };
        }
      }
    }

    const workbook = XLSXStyle.utils.book_new();
    XLSXStyle.utils.book_append_sheet(workbook, worksheet, `Attendance ${report.month}`);
    const wbOut = XLSXStyle.write(workbook, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbOut], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const filename = `attendance-${report.month}${department !== 'all' ? `-${department}` : ''}.xlsx`;
    await shareOrDownloadFile(blob, filename, 'HRAMS Attendance Sheet');
  },

  getGuardReportData: async ({ period = 'day', date } = {}) => {
    const user = await requireCurrentUser();
    if (user.role !== 'guard' && user.role !== 'hr') {
      throw new Error('Security Guard or HR access required');
    }
    const anchorDate = normalizeDateStr(date || formatDateISO());
    const [ay, am, ad] = anchorDate.split('-').map(Number);

    let startDate = anchorDate;
    let endDate = anchorDate;
    let label = `End of Day Report (${anchorDate})`;

    if (period === 'week') {
      const endDt = new Date(Date.UTC(ay, am - 1, ad));
      const startDt = new Date(endDt);
      startDt.setUTCDate(endDt.getUTCDate() - 6);
      startDate = startDt.toISOString().slice(0, 10);
      endDate = anchorDate;
      label = `End of Week Report (${startDate} to ${endDate})`;
    } else if (period === 'month') {
      const monthStr = anchorDate.slice(0, 7);
      const lastDay = new Date(Date.UTC(ay, am, 0)).getUTCDate();
      startDate = `${monthStr}-01`;
      endDate = `${monthStr}-${String(lastDay).padStart(2, '0')}`;
      label = `End of Month Report (${monthStr})`;
    }

    const [rawUsers, allAtt] = await Promise.all([
      getAllDocs('users'),
      getAllDocs('guard_attendance'),
    ]);
    const employees = rawUsers
      .filter((u) => u.role === 'employee')
      .sort((a, b) =>
        String(a.employee_code || a.name || '').localeCompare(
          String(b.employee_code || b.name || ''),
          undefined,
          { numeric: true, sensitivity: 'base' }
        )
      );
    const empMap = new Map(employees.map((e) => [e.id, e]));

    const filteredAtt = allAtt
      .filter((a) => {
        const d = String(a.date || '');
        return d >= startDate && d <= endDate && empMap.has(a.employee_id);
      })
      .sort((a, b) => {
        if (a.date !== b.date) return String(b.date).localeCompare(String(a.date));
        const ea = empMap.get(a.employee_id) || {};
        const eb = empMap.get(b.employee_id) || {};
        return String(ea.employee_code || '').localeCompare(String(eb.employee_code || ''), undefined, {
          numeric: true,
        });
      });

    const rows = filteredAtt.map((r) => {
      const emp = empMap.get(r.employee_id) || {};
      return {
        employee_id: r.employee_id,
        employee_code: emp.employee_code || '',
        name: emp.name || 'Employee',
        department: emp.department || '',
        date: r.date || '',
        status: r.status || 'present',
        entry_time: r.entry_time || '',
        exit_time: r.exit_time || '',
        gate_pass_out: r.gate_pass_out || '',
        gate_pass_in: r.gate_pass_in || '',
        gate_pass_reason: r.gate_pass_reason || '',
        late_minutes: Number(r.late_minutes || 0),
        note: r.note || '',
      };
    });

    const summary = {
      period,
      startDate,
      endDate,
      label,
      totalEmployees: employees.length,
      totalRecords: rows.length,
      present: rows.filter((r) => r.status === 'present').length,
      halfDay: rows.filter((r) => r.status === 'half_day').length,
      absent: rows.filter((r) => r.status === 'absent').length,
      leave: rows.filter((r) => r.status === 'leave').length,
      gatePasses: rows.filter((r) => Boolean(r.gate_pass_out)).length,
      gatePassesOpen: rows.filter((r) => Boolean(r.gate_pass_out) && !r.gate_pass_in).length,
    };

    return { rows, summary };
  },

  sendGuardReportToHR: async ({ period = 'day', date, summary }) => {
    const user = await requireCurrentUser();
    if (user.role !== 'guard' && user.role !== 'hr') {
      throw new Error('Security Guard or HR access required');
    }
    const periodLabel =
      period === 'month' ? 'End of Month' : period === 'week' ? 'End of Week' : 'End of Day';
    const refDate = normalizeDateStr(date || formatDateISO());
    const message = `${periodLabel} gate report submitted by ${user.name} (${user.employee_code || 'Security'}) for ${summary?.startDate || refDate}${
      summary?.endDate && summary.endDate !== summary.startDate ? ` to ${summary.endDate}` : ''
    }: ${summary?.present ?? 0} Present, ${summary?.halfDay ?? 0} Half Day, ${summary?.absent ?? 0} Absent, ${summary?.gatePasses ?? 0} Gate Pass(es).`;

    await addDoc(collection(db, 'notifications'), {
      recipient_role: 'hr',
      type: 'guard_report',
      title: `Security ${periodLabel} Report`,
      message,
      is_read: false,
      sender_id: user.id,
      sender_name: user.name,
      created_at: new Date().toISOString(),
    });
    return { ok: true, message };
  },
};
