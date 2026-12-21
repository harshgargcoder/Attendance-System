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

const app = getApps().find((a) => a.name === '[DEFAULT]') || initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

function toMins(hhmm) {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

// Lunch window 12:30 (750) - 13:00 (780)
function billableGatePassMins(gpOut, gpIn) {
  const o = toMins(gpOut);
  const i = toMins(gpIn);
  if (o == null || i == null || i <= o) return 0;
  const lunchOverlap = Math.max(0, Math.min(i, 780) - Math.max(o, 750));
  return Math.max(0, i - o - lunchOverlap);
}

async function main() {
  const cred = await signInWithEmailAndPassword(auth, HR_EMAIL, HR_PASSWORD);
  const hrUid = cred.user.uid;
  console.log('Signed in as HR');

  const [usersSnap, attSnap] = await Promise.all([
    getDocs(collection(db, 'users')),
    getDocs(collection(db, 'attendance')),
  ]);

  const empByCode = new Map();
  const empById = new Map();
  usersSnap.forEach((d) => {
    const data = d.data();
    if (data.role === 'employee') {
      empById.set(d.id, { id: d.id, ...data });
      if (data.employee_code) empByCode.set(data.employee_code.toUpperCase(), { id: d.id, ...data });
    }
  });

  const ops = [];
  const recomputed = [];

  // 1. Recompute worked_minutes for ALL existing attendance docs that have a gate pass
  attSnap.forEach((d) => {
    const rec = d.data();
    if (!rec.gate_pass_out || !rec.gate_pass_in) return;
    const emp = empById.get(rec.employee_id);
    if (!emp) return;

    const entry = toMins(rec.entry_time);
    const exit = toMins(rec.exit_time);
    const gpMins = billableGatePassMins(rec.gate_pass_out, rec.gate_pass_in);
    let workedMinutes = rec.worked_minutes;
    if (entry != null && exit != null && exit > entry) {
      workedMinutes = Math.max(0, exit - entry - 30 - gpMins);
    }

    ops.push({
      id: d.id,
      data: {
        worked_minutes: workedMinutes,
        updated_at: new Date().toISOString(),
      },
    });
    recomputed.push({ id: d.id, gpMins });
  });

  // 2. Seed exact user-rule examples in December 2026 for YY-206 (4h 10m total -> 1h 10m excess!)
  //    and YY-211 (4h 30m total -> 1h 30m excess!)
  const sneha = empByCode.get('YY-206');
  const karan = empByCode.get('YY-211');
  const explicitExamples = [];

  if (sneha) {
    // Total billable GP = 60m + 90m + 100m = 250m (4h 10m) -> Excess = 70m (1h 10m)!
    explicitExamples.push(
      { emp: sneha, date: '2026-12-03', out: '11:30', in: '12:39', reason: 'Personal work (9m in lunch excluded → 1h 0m)' },
      { emp: sneha, date: '2026-12-09', out: '11:30', in: '13:30', reason: 'Bank visit (30m lunch excluded → 1h 30m)' },
      { emp: sneha, date: '2026-12-15', out: '13:00', in: '14:40', reason: 'Clinic visit (1h 40m)' }
    );
  }
  if (karan) {
    // Total billable GP = 90m + 120m + 60m = 270m (4h 30m) -> Excess = 90m (1h 30m)!
    explicitExamples.push(
      { emp: karan, date: '2026-12-04', out: '11:30', in: '13:30', reason: 'Family work (30m lunch excluded → 1h 30m)' },
      { emp: karan, date: '2026-12-11', out: '13:00', in: '15:00', reason: 'Bank work (2h 0m)' },
      { emp: karan, date: '2026-12-16', out: '11:30', in: '12:39', reason: 'Short errand (9m in lunch excluded → 1h 0m)' }
    );
  }

  // Clear other Dec 2026 gate passes for Sneha/Karan first so their monthly totals are EXACT
  const targetDecIds = new Set(explicitExamples.map((ex) => `${ex.emp.id}_${ex.date}`));
  attSnap.forEach((d) => {
    const rec = d.data();
    if (!String(rec.date || '').startsWith('2026-12')) return;
    if (
      (sneha && rec.employee_id === sneha.id) ||
      (karan && rec.employee_id === karan.id)
    ) {
      if (rec.gate_pass_out && !targetDecIds.has(d.id)) {
        ops.push({
          id: d.id,
          data: {
            gate_pass_out: null,
            gate_pass_in: null,
            gate_pass_reason: '',
            gate_pass_approved_by: '',
            updated_at: new Date().toISOString(),
          },
        });
      }
    }
  });

  for (const ex of explicitExamples) {
    const isWorker = String(ex.emp.category || 'S').toUpperCase() === 'W';
    const entryTime = isWorker ? '07:55' : '08:55';
    const exitTime = isWorker ? '18:05' : '17:35';
    const gpMins = billableGatePassMins(ex.out, ex.in);
    const workedMinutes = Math.max(0, toMins(exitTime) - toMins(entryTime) - 30 - gpMins);
    ops.push({
      id: `${ex.emp.id}_${ex.date}`,
      data: {
        employee_id: ex.emp.id,
        date: ex.date,
        status: 'present',
        entry_time: entryTime,
        exit_time: exitTime,
        lunch_out: '12:30',
        lunch_in: '13:00',
        gate_pass_out: ex.out,
        gate_pass_in: ex.in,
        gate_pass_reason: ex.reason,
        gate_pass_approved_by: 'HR Admin',
        late_minutes: 0,
        worked_minutes: workedMinutes,
        overtime_minutes: 0,
        note: 'Gate pass (lunch-excluded rule)',
        marked_by: hrUid,
        marked_by_role: 'hr',
        updated_at: new Date().toISOString(),
      },
    });
  }

  const CHUNK = 400;
  for (let i = 0; i < ops.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + CHUNK)) {
      batch.set(doc(db, 'attendance', op.id), op.data, { merge: true });
    }
    await batch.commit();
  }

  console.log(
    `Done! Recomputed ${recomputed.length} gate-pass records & applied ${explicitExamples.length} exact lunch-rule examples (total writes: ${ops.length}).`
  );
  console.log('  - YY-206 Sneha Patel (Dec 2026): 4h 10m total GP → 1h 10m excess deducted');
  console.log('  - YY-211 Karan Malhotra (Dec 2026): 4h 30m total GP → 1h 30m excess deducted');
  process.exit(0);
}

main().catch((err) => {
  console.error('Update failed:', err);
  process.exit(1);
});
