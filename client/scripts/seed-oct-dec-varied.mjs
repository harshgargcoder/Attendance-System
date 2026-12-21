import { initializeApp, getApps } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { collection, doc, getDocs, getFirestore, writeBatch } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: process.env.VITE_FIREBASE_API_KEY || 'AIzaSyDJ_jC6R4BwboWbGEQSDeb2kkgZois6BsI',
  authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN || 'ycrm-v2o.firebaseapp.com',
  projectId: process.env.VITE_FIREBASE_PROJECT_ID || 'ycrm-v2o',
  storageBucket: process.env.VITE_FIREBASE_STORAGE_BUCKET || 'ycrm-v2o.firebasestorage.app',
  messagingSenderId: process.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '233630699246',
  appId: process.env.VITE_FIREBASE_APP_ID || '1:233630699246:web:bad3efd7e68693223aadff',
  measurementId: process.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-6KZK8N53J8',
};

const HR_EMAIL = process.env.HR_EMAIL || 'hr@company.com';
const HR_PASSWORD = process.env.HR_PASSWORD || 'hr1234';

const START_DATE = '2026-10-01';
const END_DATE = '2026-12-21';
const HOLIDAYS = new Set(['2026-10-02']); // Gandhi Jayanti
const FULL_NOV_CODES = new Set(['YY-201', 'YY-202', 'YY-203', 'YY-204']);

const app = getApps().find((a) => a.name === '[DEFAULT]') || initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

function getDateRange(startIso, endIso) {
  const list = [];
  const cur = new Date(`${startIso}T00:00:00`);
  const end = new Date(`${endIso}T00:00:00`);
  while (cur <= end) {
    const y = cur.getFullYear();
    const m = String(cur.getMonth() + 1).padStart(2, '0');
    const d = String(cur.getDate()).padStart(2, '0');
    list.push({ date: `${y}-${m}-${d}`, dayOfWeek: cur.getDay(), month: `${y}-${m}`, day: cur.getDate() });
    cur.setDate(cur.getDate() + 1);
  }
  return list;
}

// Deterministic pseudo-random helper so re-runs are identical
function hash(seed) {
  let x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

async function main() {
  const hrCred = await signInWithEmailAndPassword(auth, HR_EMAIL, HR_PASSWORD);
  const hrUid = hrCred.user.uid;
  console.log(`Signed in as HR uid=${hrUid}`);

  const usersSnap = await getDocs(collection(db, 'users'));
  const employees = [];
  usersSnap.forEach((d) => {
    const data = d.data();
    if (data.role === 'employee') employees.push({ id: d.id, ...data });
  });
  employees.sort((a, b) =>
    String(a.employee_code || a.name).localeCompare(String(b.employee_code || b.name), undefined, {
      numeric: true,
    })
  );

  const dates = getDateRange(START_DATE, END_DATE);
  const attOps = [];
  const leaveOps = [];

  for (let idx = 0; idx < employees.length; idx++) {
    const emp = employees[idx];
    const code = emp.employee_code || '';
    const isPerfectNov = FULL_NOV_CODES.has(code);
    const isHighAbsenceEmp = idx === 6 || idx === 9 || idx === 12; // 3+ absences
    const isHeavyGpEmp = idx === 5 || idx === 11; // > 3h gate pass in a month
    const isOtEmp = idx === 1 || idx === 3 || idx === 4 || idx === 13 || idx === 18;

    let gpUsedThisOct = 0;
    let gpUsedThisDec = 0;

    for (let dIdx = 0; dIdx < dates.length; dIdx++) {
      const { date, dayOfWeek, month, day } = dates[dIdx];
      const docId = `${emp.id}_${date}`;
      const r = hash((idx + 1) * 1000 + dIdx + 7);

      // Sundays -> weekoff
      if (dayOfWeek === 0) {
        attOps.push({
          docId,
          data: {
            employee_id: emp.id,
            date,
            status: 'weekoff',
            entry_time: null,
            exit_time: null,
            lunch_out: null,
            lunch_in: null,
            tea_out: null,
            tea_in: null,
            gate_pass_out: null,
            gate_pass_in: null,
            gate_pass_reason: '',
            gate_pass_approved_by: '',
            overtime_from: null,
            overtime_to: null,
            late_minutes: 0,
            worked_minutes: null,
            overtime_minutes: 0,
            note: 'Weekly Off (Sunday)',
            marked_by: hrUid,
            marked_by_role: 'hr',
            updated_at: new Date().toISOString(),
          },
        });
        continue;
      }

      // Public holidays -> holiday
      if (HOLIDAYS.has(date)) {
        attOps.push({
          docId,
          data: {
            employee_id: emp.id,
            date,
            status: 'holiday',
            entry_time: null,
            exit_time: null,
            lunch_out: null,
            lunch_in: null,
            tea_out: null,
            tea_in: null,
            gate_pass_out: null,
            gate_pass_in: null,
            gate_pass_reason: '',
            gate_pass_approved_by: '',
            overtime_from: null,
            overtime_to: null,
            late_minutes: 0,
            worked_minutes: null,
            overtime_minutes: 0,
            note: 'Gandhi Jayanti',
            marked_by: hrUid,
            marked_by_role: 'hr',
            updated_at: new Date().toISOString(),
          },
        });
        continue;
      }

      // Keep 4 employees (YY-201..204) 100% PERFECT attendance across Oct-Dec 21 (+1d Bonus eligible!)
      if (isPerfectNov) {
        const entryMin = 50 + ((idx * 3 + day) % 10); // 08:50 - 08:59
        const exitMin = 30 + ((idx * 5 + day) % 16); // 17:30 - 17:45
        const entryTime = `08:${String(entryMin).padStart(2, '0')}`;
        const exitTime = `17:${String(exitMin).padStart(2, '0')}`;
        const workedMinutes = 17 * 60 + exitMin - (8 * 60 + entryMin) - 30;
        attOps.push({
          docId,
          data: {
            employee_id: emp.id,
            date,
            status: 'present',
            entry_time: entryTime,
            exit_time: exitTime,
            lunch_out: '13:00',
            lunch_in: '13:30',
            tea_out: null,
            tea_in: null,
            gate_pass_out: null,
            gate_pass_in: null,
            gate_pass_reason: '',
            gate_pass_approved_by: '',
            overtime_from: null,
            overtime_to: null,
            late_minutes: 0,
            worked_minutes: workedMinutes,
            overtime_minutes: 0,
            note: 'Full attendance (November)',
            marked_by: hrUid,
            marked_by_role: 'hr',
            updated_at: new Date().toISOString(),
          },
        });
        continue;
      }

      // Varied statuses (absent, leave, half_day, gate_pass, overtime, late, present)
      const absentChance = isHighAbsenceEmp ? 0.11 : 0.035;
      if (r < absentChance && day !== 21) {
        attOps.push({
          docId,
          data: {
            employee_id: emp.id,
            date,
            status: 'absent',
            entry_time: null,
            exit_time: null,
            lunch_out: null,
            lunch_in: null,
            tea_out: null,
            tea_in: null,
            gate_pass_out: null,
            gate_pass_in: null,
            gate_pass_reason: '',
            gate_pass_approved_by: '',
            overtime_from: null,
            overtime_to: null,
            late_minutes: 0,
            worked_minutes: null,
            overtime_minutes: 0,
            note: 'Unplanned absence',
            marked_by: hrUid,
            marked_by_role: 'hr',
            updated_at: new Date().toISOString(),
          },
        });
        continue;
      }

      if (r >= absentChance && r < absentChance + 0.035 && day !== 21) {
        const leaveType = r < absentChance + 0.014 ? 'sick' : r < absentChance + 0.026 ? 'casual' : 'earned';
        attOps.push({
          docId,
          data: {
            employee_id: emp.id,
            date,
            status: 'leave',
            entry_time: null,
            exit_time: null,
            lunch_out: null,
            lunch_in: null,
            tea_out: null,
            tea_in: null,
            gate_pass_out: null,
            gate_pass_in: null,
            gate_pass_reason: '',
            gate_pass_approved_by: '',
            overtime_from: null,
            overtime_to: null,
            late_minutes: 0,
            worked_minutes: null,
            overtime_minutes: 0,
            note: `Approved ${leaveType} leave`,
            marked_by: hrUid,
            marked_by_role: 'hr',
            updated_at: new Date().toISOString(),
          },
        });
        leaveOps.push({
          docId: `seed_${emp.id}_${date}`,
          data: {
            employee_id: emp.id,
            start_date: date,
            end_date: date,
            leave_type: leaveType,
            reason:
              leaveType === 'sick'
                ? 'Medical rest'
                : leaveType === 'casual'
                ? 'Personal work'
                : 'Planned time off',
            status: 'approved',
            review_note: 'Approved by HR',
            created_at: `${date}T08:00:00.000Z`,
          },
        });
        continue;
      }

      if (r >= absentChance + 0.035 && r < absentChance + 0.075 && day !== 21) {
        attOps.push({
          docId,
          data: {
            employee_id: emp.id,
            date,
            status: 'half_day',
            entry_time: '09:00',
            exit_time: '13:30',
            lunch_out: null,
            lunch_in: null,
            tea_out: null,
            tea_in: null,
            gate_pass_out: null,
            gate_pass_in: null,
            gate_pass_reason: '',
            gate_pass_approved_by: '',
            overtime_from: null,
            overtime_to: null,
            late_minutes: 0,
            worked_minutes: 270,
            overtime_minutes: 0,
            note: 'Half day',
            marked_by: hrUid,
            marked_by_role: 'hr',
            updated_at: new Date().toISOString(),
          },
        });
        continue;
      }

      // Present day (possibly with late > 10m, gate pass, or overtime)
      const isLateDay = r > 0.88 && r <= 0.94;
      const entryTime = isLateDay ? `09:${String(12 + (day % 18)).padStart(2, '0')}` : `08:${String(50 + (day % 10)).padStart(2, '0')}`;
      const lateMinutes = isLateDay ? 12 + (day % 18) : 0;

      let gpOut = null;
      let gpIn = null;
      let gpMins = 0;
      let gpReason = '';
      if (isHeavyGpEmp && month === '2026-10' && gpUsedThisOct < 240 && day % 5 === 0) {
        gpOut = '14:00';
        gpIn = '15:30';
        gpMins = 90;
        gpReason = 'Bank / Personal work';
        gpUsedThisOct += 90;
      } else if (isHeavyGpEmp && month === '2026-12' && gpUsedThisDec < 210 && day % 4 === 0) {
        gpOut = '11:00';
        gpIn = '12:30';
        gpMins = 90;
        gpReason = 'Clinic visit';
        gpUsedThisDec += 90;
      } else if (r > 0.80 && r <= 0.83) {
        gpOut = '15:00';
        gpIn = '16:00';
        gpMins = 60;
        gpReason = 'Short gate pass';
      }

      let otFrom = null;
      let otTo = null;
      let otMins = 0;
      let exitTime = `17:${String(30 + (day % 15)).padStart(2, '0')}`;
      if (isOtEmp && day % 3 === 0) {
        otFrom = '17:30';
        otTo = day % 6 === 0 ? '19:30' : '18:30';
        otMins = day % 6 === 0 ? 120 : 60;
        exitTime = otTo;
      }

      const [eh, em] = entryTime.split(':').map(Number);
      const [xh, xm] = exitTime.split(':').map(Number);
      const workedMinutes = Math.max(0, xh * 60 + xm - (eh * 60 + em) - 30 - gpMins);

      attOps.push({
        docId,
        data: {
          employee_id: emp.id,
          date,
          status: 'present',
          entry_time: entryTime,
          exit_time: exitTime,
          lunch_out: '13:00',
          lunch_in: '13:30',
          tea_out: null,
          tea_in: null,
          gate_pass_out: gpOut,
          gate_pass_in: gpIn,
          gate_pass_reason: gpReason,
          gate_pass_approved_by: gpOut ? 'HR Admin' : '',
          overtime_from: otFrom,
          overtime_to: otTo,
          late_minutes: lateMinutes,
          worked_minutes: workedMinutes,
          overtime_minutes: otMins,
          note: gpOut ? 'Gate pass availed' : otMins > 0 ? 'OT slip submitted' : '',
          marked_by: hrUid,
          marked_by_role: 'hr',
          updated_at: new Date().toISOString(),
        },
      });
    }
  }

  // Add 2 pending leave requests so Pending bar shows in Leave Analytics
  if (employees.length >= 2) {
    leaveOps.push({
      docId: `seed_pending_1`,
      data: {
        employee_id: employees[0].id,
        start_date: '2026-12-23',
        end_date: '2026-12-24',
        leave_type: 'casual',
        reason: 'Family function',
        status: 'pending',
        created_at: '2026-12-20T09:00:00.000Z',
      },
    });
    leaveOps.push({
      docId: `seed_pending_2`,
      data: {
        employee_id: employees[1].id,
        start_date: '2026-12-28',
        end_date: '2026-12-29',
        leave_type: 'sick',
        reason: 'Routine checkup',
        status: 'pending',
        created_at: '2026-12-21T08:30:00.000Z',
      },
    });
  }

  const CHUNK = 400;
  for (let i = 0; i < attOps.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const op of attOps.slice(i, i + CHUNK)) {
      batch.set(doc(db, 'attendance', op.docId), op.data);
    }
    await batch.commit();
  }
  let leaveWritten = 0;
  try {
    for (let i = 0; i < leaveOps.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const op of leaveOps.slice(i, i + CHUNK)) {
        batch.set(doc(db, 'leave_requests', op.docId), op.data);
      }
      await batch.commit();
      leaveWritten += Math.min(CHUNK, leaveOps.length - i);
    }
  } catch (err) {
    console.warn(`Skipped leave_requests write (Firestore rule allows create only by owner): ${err.code || err.message}`);
  }

  console.log(
    `Done! Seeded ${attOps.length} attendance records (${START_DATE} to ${END_DATE}) for ${employees.length} employees and ${leaveWritten} leave requests.`
  );
  process.exit(0);
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
