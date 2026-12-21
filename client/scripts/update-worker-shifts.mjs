import { initializeApp, getApps } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { collection, doc, getDocs, getFirestore, setDoc, writeBatch } from 'firebase/firestore';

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
const WORKER_SHIFT_NAME = 'Worker (08:00 - 18:00)';

const app = getApps().find((a) => a.name === '[DEFAULT]') || initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

async function main() {
  await signInWithEmailAndPassword(auth, HR_EMAIL, HR_PASSWORD);
  console.log('Signed in as HR');

  // 1. Ensure Worker (08:00 - 18:00) shift exists in Firestore `shifts`
  await setDoc(doc(db, 'shifts', 'worker-08-00-18-00'), {
    name: WORKER_SHIFT_NAME,
    start_time: '08:00',
    end_time: '18:00',
    grace_minutes: 10,
    late_limit_minutes: 30,
    half_day_hours: 4,
    is_default: false,
    status: 'active',
    created_at: new Date().toISOString(),
  }, { merge: true });
  console.log(`Ensured shift: ${WORKER_SHIFT_NAME}`);

  // 2. Find all Workers (category === 'W') and update their shift_name
  const usersSnap = await getDocs(collection(db, 'users'));
  const workerIds = new Set();
  const userBatch = writeBatch(db);
  const updatedWorkers = [];

  usersSnap.forEach((d) => {
    const data = d.data();
    if (data.role === 'employee' && String(data.category || 'S').toUpperCase() === 'W') {
      workerIds.add(d.id);
      userBatch.update(doc(db, 'users', d.id), { shift_name: WORKER_SHIFT_NAME });
      updatedWorkers.push(`${data.employee_code || d.id} ${data.name}`);
    }
  });

  if (workerIds.size > 0) {
    await userBatch.commit();
  }
  console.log(`Updated shift_name for ${workerIds.size} workers:`);
  updatedWorkers.forEach((w) => console.log(`  - ${w}`));

  // 3. Update present attendance records of workers to 08:00-18:00 timing (preserving OT after 18:00 in full hours)
  const attSnap = await getDocs(collection(db, 'attendance'));
  const attOps = [];

  attSnap.forEach((d) => {
    const rec = d.data();
    if (!workerIds.has(rec.employee_id)) return;
    if (rec.status !== 'present') return;

    const day = Number(String(rec.date || '').slice(-2)) || 1;
    const isLate = Number(rec.late_minutes || 0) > 10;
    const entryTime = isLate
      ? `08:${String(12 + (day % 18)).padStart(2, '0')}`
      : `07:${String(50 + (day % 10)).padStart(2, '0')}`;
    const lateMinutes = isLate ? 12 + (day % 18) : 0;

    // Preserve whole-hour OT after 18:00
    const otHours = Math.floor(Number(rec.overtime_minutes || 0) / 60);
    const otFrom = otHours > 0 ? '18:00' : null;
    const otTo = otHours > 0 ? `${String(18 + otHours).padStart(2, '0')}:00` : null;
    const exitTime = otHours > 0 ? otTo : `18:${String(day % 15).padStart(2, '0')}`;

    const [eh, em] = entryTime.split(':').map(Number);
    const [xh, xm] = exitTime.split(':').map(Number);
    let gpMins = 0;
    if (rec.gate_pass_out && rec.gate_pass_in) {
      const [gh1, gm1] = rec.gate_pass_out.split(':').map(Number);
      const [gh2, gm2] = rec.gate_pass_in.split(':').map(Number);
      gpMins = Math.max(0, gh2 * 60 + gm2 - (gh1 * 60 + gm1));
    }
    const workedMinutes = Math.max(0, xh * 60 + xm - (eh * 60 + em) - 30 - gpMins);

    attOps.push({
      id: d.id,
      updates: {
        entry_time: entryTime,
        exit_time: exitTime,
        late_minutes: lateMinutes,
        overtime_from: otFrom,
        overtime_to: otTo,
        overtime_minutes: otHours * 60,
        worked_minutes: workedMinutes,
        updated_at: new Date().toISOString(),
      },
    });
  });

  const CHUNK = 400;
  for (let i = 0; i < attOps.length; i += CHUNK) {
    const batch = writeBatch(db);
    for (const op of attOps.slice(i, i + CHUNK)) {
      batch.update(doc(db, 'attendance', op.id), op.updates);
    }
    await batch.commit();
  }

  console.log(`Updated ${attOps.length} worker attendance records to 08:00 - 18:00 shift timings.`);
  process.exit(0);
}

main().catch((err) => {
  console.error('Update failed:', err);
  process.exit(1);
});
