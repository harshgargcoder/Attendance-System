import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { auth, db, getSecondaryAuth } from '../firebase';

export const SHIFT_START_TIME = '09:00';
export const FACTORY_CODES = ['YYU', 'FNF', 'YFT', 'YYF'];
export const SHIFT_END_TIME = '17:30';
export const STAFF_SHIFT_START = '09:00';
export const STAFF_SHIFT_END = '17:30';
export const STAFF_SHIFT_HOURS = 8.5;
export const WORKER_SHIFT_START = '08:00';
export const WORKER_SHIFT_END = '18:00';
export const WORKER_SHIFT_HOURS = 10;
export const GRACE_MINUTES = 10; // Rule 11: > 10 min counted as late
export const MONTHLY_LATE_LIMIT_MINUTES = 30; // Rule 11: > 30 min triggers 3rd-late half-day rule
export const LATE_DEDUCTION_EVERY_NTH = 3; // Rule 11: every 3rd late = half day
export const HALF_DAY_THRESHOLD_MINUTES = 240; // Rule 6: < 4 hours duty = Absent
export const MAX_DAILY_GATE_PASS_MINUTES = 120; // Rule 5: > 2 hours gate pass = Half Day
export const MAX_MONTHLY_GATE_PASS_MINUTES = 180; // Rule 5: max 3 hours/month gate pass
export const LUNCH_START_TIME = '12:30'; // 750 min
export const LUNCH_END_TIME = '13:00'; // 780 min

export const DEFAULT_SETTINGS = {
  companyName: 'AttendFlow HRAMS',
  shiftStartTime: '09:00',
  shiftEndTime: '17:30',
  graceMinutes: 10,
  monthlyLateLimitMinutes: 30,
  halfDayThresholdMinutes: 240,
  weeklyOffDays: ['Sunday'],
  leaveTypes: ['casual', 'sick', 'earned'],
  annualCasualLeaves: 12,
  annualSickLeaves: 8,
  annualEarnedLeaves: 15,
  allowEmployeeSelfPunch: true,
  requireApprovalForCorrection: true,
};

export function formatDateISO(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function normalizeDateStr(val) {
  if (!val) return '';
  if (typeof val === 'string') return val.slice(0, 10);
  if (val.toDate) return formatDateISO(val.toDate());
  return formatDateISO(new Date(val));
}

export function isTeamLeaderDesignation(designation) {
  return /\b(team\s*lead(er)?|tl)\b/i.test(String(designation || ''));
}

export function timeToMinutes(hhmm) {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(String(hhmm))) return null;
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
}

export function calcLateMinutes(
  entryTime,
  shiftStart = SHIFT_START_TIME,
  graceMinutes = GRACE_MINUTES
) {
  const entryMins = timeToMinutes(entryTime);
  const startMins = timeToMinutes(shiftStart);
  if (entryMins == null || startMins == null) return 0;
  const diff = entryMins - startMins;
  // Rule 11: Late is counted ONLY when arrival exceeds grace period (> 10 minutes)
  if (diff <= Number(graceMinutes ?? GRACE_MINUTES)) return 0;
  return diff;
}

export function calcWorkedMinutes(record) {
  const entry = timeToMinutes(record.entry_time);
  const exit = timeToMinutes(record.exit_time);
  if (entry == null || exit == null || exit < entry) return null;
  let total = exit - entry;
  const lOut = timeToMinutes(record.lunch_out);
  const lIn = timeToMinutes(record.lunch_in);
  if (lOut != null && lIn != null && lIn > lOut) total -= lIn - lOut;
  const tOut = timeToMinutes(record.tea_out);
  const tIn = timeToMinutes(record.tea_in);
  if (tOut != null && tIn != null && tIn > tOut) total -= tIn - tOut;
  const gpOut = timeToMinutes(record.gate_pass_out);
  const gpIn = timeToMinutes(record.gate_pass_in);
  if (gpOut != null && gpIn != null && gpIn > gpOut) total -= gpIn - gpOut;
  return Math.max(total, 0);
}

export function calcGatePassMinutes(record) {
  const gpOut = timeToMinutes(record.gate_pass_out);
  const gpIn = timeToMinutes(record.gate_pass_in);
  if (gpOut == null || gpIn == null || gpIn <= gpOut) return 0;
  const totalSpan = gpIn - gpOut;
  // Exclude any overlap with Lunch Time (12:30 PM - 01:00 PM)
  const lunchStart = timeToMinutes(LUNCH_START_TIME); // 750
  const lunchEnd = timeToMinutes(LUNCH_END_TIME); // 780
  const lunchOverlap = Math.max(0, Math.min(gpIn, lunchEnd) - Math.max(gpOut, lunchStart));
  return Math.max(0, totalSpan - lunchOverlap);
}

export function calcOvertimeMinutes(fromTime, toTime, category = 'W') {
  // Policy: Staff (S) have NO overtime. Workers (W) earn OT in whole hours only.
  if (String(category || 'W').toUpperCase() === 'S') return 0;
  const f = timeToMinutes(fromTime);
  const t = timeToMinutes(toTime);
  if (f == null || t == null || t <= f) return 0;
  return Math.floor((t - f) / 60) * 60;
}

export function calcOvertimeHours(otMinutes, category = 'W') {
  if (String(category || 'W').toUpperCase() === 'S') return 0;
  return Math.floor(Math.max(Number(otMinutes || 0), 0) / 60);
}

export function calcServiceMonths(joiningDate) {
  if (!joiningDate) return { months: 0, label: '—' };
  const start = new Date(normalizeDateStr(joiningDate));
  if (Number.isNaN(start.getTime())) return { months: 0, label: '—' };
  const now = new Date();
  const months =
    (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
  const safeMonths = Math.max(0, months);
  const yrs = Math.floor(safeMonths / 12);
  const rem = safeMonths % 12;
  const label = yrs > 0 ? `${yrs}y ${rem}m` : `${rem}m`;
  return { months: safeMonths, label };
}

export async function getAllDocs(colName) {
  const snap = await getDocs(collection(db, colName));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function getDocsForEmployee(colName, employeeId) {
  const snap = await getDocs(
    query(collection(db, colName), where('employee_id', '==', employeeId))
  );
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function getDocsForEmployeeOrTL(colName, uid) {
  const [ownSnap, tlSnap] = await Promise.all([
    getDocs(query(collection(db, colName), where('employee_id', '==', uid))).catch(() => ({ docs: [] })),
    getDocs(query(collection(db, colName), where('team_leader_id', '==', uid))).catch(() => ({ docs: [] })),
  ]);
  const map = new Map();
  for (const d of ownSnap.docs) map.set(d.id, { id: d.id, ...d.data() });
  for (const d of tlSnap.docs) map.set(d.id, { id: d.id, ...d.data() });
  return Array.from(map.values());
}

export async function syncEmployeeDirectoryEntry(user) {
  if (!user?.employee_code || !user?.email) return;
  const codeKey = String(user.employee_code).trim().toUpperCase();
  if (!codeKey) return;
  await setDoc(doc(db, 'employee_directory', codeKey), {
    email: String(user.email).trim().toLowerCase(),
    uid: user.id,
    employee_code: String(user.employee_code).trim(),
  });
}

export async function enrichUsers(users) {
  const byId = new Map(users.map((u) => [u.id, u]));
  const teamMemberCounts = new Map();
  for (const u of users) {
    if (u.reporting_to) {
      teamMemberCounts.set(u.reporting_to, (teamMemberCounts.get(u.reporting_to) || 0) + 1);
    }
  }
  return users.map((u) => {
    const tl = u.reporting_to ? byId.get(u.reporting_to) : null;
    const hasMembers = (teamMemberCounts.get(u.id) || 0) > 0;
    return {
      ...u,
      reporting_to_name: tl?.name || null,
      reporting_to_code: tl?.employee_code || null,
      has_team_members: hasMembers,
      is_team_leader:
        u.role === 'employee' && (isTeamLeaderDesignation(u.designation) || hasMembers),
    };
  });
}

export async function getCurrentUserProfile() {
  const fbUser = auth.currentUser;
  if (!fbUser) return null;
  const snap = await getDoc(doc(db, 'users', fbUser.uid));
  if (!snap.exists()) return null;
  const allUsers = await getAllDocs('users');
  const enriched = await enrichUsers(allUsers);
  return enriched.find((u) => u.id === fbUser.uid) || { id: fbUser.uid, ...snap.data() };
}

export async function createAuthUserWithSecondary(email, password) {
  const secondaryAuth = getSecondaryAuth();
  const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
  const uid = cred.user.uid;
  await signOut(secondaryAuth);
  return uid;
}

export async function ensureInitialSeed() {
  const settingsRef = doc(db, 'company_settings', 'default');
  const settingsSnap = await getDoc(settingsRef);
  if (settingsSnap.exists()) return;

  await setDoc(settingsRef, {
    settings: DEFAULT_SETTINGS,
    updated_at: new Date().toISOString(),
  });

  const defaultShifts = [
    {
      name: 'General (09:00 - 17:30)',
      start_time: '09:00',
      end_time: '17:30',
      grace_minutes: 10,
      late_limit_minutes: 30,
      half_day_hours: 4,
      is_default: true,
      status: 'active',
    },
    {
      name: 'Morning (08:00 - 16:30)',
      start_time: '08:00',
      end_time: '16:30',
      grace_minutes: 10,
      late_limit_minutes: 30,
      half_day_hours: 4,
      is_default: false,
      status: 'active',
    },
    {
      name: 'Evening (14:00 - 22:30)',
      start_time: '14:00',
      end_time: '22:30',
      grace_minutes: 10,
      late_limit_minutes: 30,
      half_day_hours: 4,
      is_default: false,
      status: 'active',
    },
  ];
  for (const s of defaultShifts) {
    const id = s.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    await setDoc(doc(db, 'shifts', id), { ...s, created_at: new Date().toISOString() });
  }

  const year = new Date().getFullYear();
  const defaultHolidays = [
    { title: 'New Year Day', date: `${year}-01-01`, type: 'Public Holiday', applicable_to: 'All Departments', status: 'active' },
    { title: 'Republic Day', date: `${year}-01-26`, type: 'National Holiday', applicable_to: 'All Departments', status: 'active' },
    { title: 'Independence Day', date: `${year}-08-15`, type: 'National Holiday', applicable_to: 'All Departments', status: 'active' },
    { title: 'Gandhi Jayanti', date: `${year}-10-02`, type: 'National Holiday', applicable_to: 'All Departments', status: 'active' },
    { title: 'Christmas Day', date: `${year}-12-25`, type: 'Public Holiday', applicable_to: 'All Departments', status: 'active' },
  ];
  for (const h of defaultHolidays) {
    await setDoc(doc(db, 'holidays', h.date), { ...h, created_at: new Date().toISOString() });
  }
}

export async function resolveEmployeeByIdOrCode(idOrCode) {
  const users = await getAllDocs('users');
  const enriched = await enrichUsers(users);
  const key = String(idOrCode || '').trim();
  return (
    enriched.find((u) => u.id === key) ||
    enriched.find((u) => String(u.employee_code || '').toLowerCase() === key.toLowerCase()) ||
    null
  );
}

export async function resolveShiftForEmployee(emp) {
  const isWorker = String(emp?.category || 'S').toUpperCase() === 'W';
  if (isWorker) {
    return {
      name: 'Worker (08:00 - 18:00)',
      start_time: WORKER_SHIFT_START,
      end_time: WORKER_SHIFT_END,
      shift_hours: WORKER_SHIFT_HOURS,
      grace_minutes: GRACE_MINUTES,
      late_limit_minutes: MONTHLY_LATE_LIMIT_MINUTES,
      half_day_hours: 4,
    };
  }
  const shifts = await getAllDocs('shifts');
  return (
    shifts.find((s) => s.name === emp?.shift_name) ||
    shifts.find((s) => s.is_default) || {
      name: 'Staff (09:00 - 17:30)',
      start_time: STAFF_SHIFT_START,
      end_time: STAFF_SHIFT_END,
      shift_hours: STAFF_SHIFT_HOURS,
      grace_minutes: GRACE_MINUTES,
      late_limit_minutes: MONTHLY_LATE_LIMIT_MINUTES,
      half_day_hours: 4,
    }
  );
}

export async function getMonthlyLateSummary(employeeId, month) {
  const snap = await getDocs(
    query(collection(db, 'attendance'), where('employee_id', '==', employeeId))
  );
  let used = 0;
  let occurrences = 0;
  for (const d of snap.docs) {
    const rec = d.data();
    if (String(rec.date || '').startsWith(month)) {
      const lm = Number(rec.late_minutes || 0);
      // Rule 11: only > 10 min is counted as late
      if (lm > GRACE_MINUTES) {
        used += lm;
        occurrences += 1;
      }
    }
  }
  const lateHalfDays =
    used > MONTHLY_LATE_LIMIT_MINUTES ? Math.floor(occurrences / LATE_DEDUCTION_EVERY_NTH) : 0;
  return {
    month,
    used,
    occurrences,
    lateHalfDays,
    limit: MONTHLY_LATE_LIMIT_MINUTES,
    remaining: Math.max(MONTHLY_LATE_LIMIT_MINUTES - used, 0),
    exceeded: Math.max(used - MONTHLY_LATE_LIMIT_MINUTES, 0),
  };
}
