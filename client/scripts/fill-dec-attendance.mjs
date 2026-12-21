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
const YEAR = 2026;
const MONTH = 12;
const END_DAY = 21; // Current date: 2026-12-21

const app = getApps().find((a) => a.name === '[DEFAULT]') || initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

async function main() {
  const hrCred = await signInWithEmailAndPassword(auth, HR_EMAIL, HR_PASSWORD);
  const hrUid = hrCred.user.uid;
  console.log(`Signed in as HR uid=${hrUid}`);

  const [usersSnap, attSnap] = await Promise.all([
    getDocs(collection(db, 'users')),
    getDocs(collection(db, 'attendance')),
  ]);

  const employees = [];
  usersSnap.forEach((d) => {
    const data = d.data();
    if (data.role === 'employee') {
      employees.push({ id: d.id, ...data });
    }
  });
  employees.sort((a, b) =>
    String(a.employee_code || a.name).localeCompare(String(b.employee_code || b.name), undefined, {
      numeric: true,
    })
  );

  const existingById = new Map();
  attSnap.forEach((d) => existingById.set(d.id, d.data()));

  const ops = [];
  let preserved = 0;
  let filledPresent = 0;
  let filledWeekoff = 0;

  for (let i = 0; i < employees.length; i++) {
    const emp = employees[i];
    for (let day = 1; day <= END_DAY; day++) {
      const dt = new Date(YEAR, MONTH - 1, day);
      const dateStr = `${YEAR}-${String(MONTH).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const docId = `${emp.id}_${dateStr}`;
      const existing = existingById.get(docId);

      if (dt.getDay() === 0) {
        // Sunday -> ensure marked as weekoff
        if (existing?.status === 'weekoff') {
          preserved += 1;
          continue;
        }
        ops.push({
          docId,
          data: {
            employee_id: emp.id,
            date: dateStr,
            status: 'weekoff',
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
            note: 'Weekly Off (Sunday)',
            marked_by: hrUid,
            marked_by_role: 'hr',
            updated_at: new Date().toISOString(),
          },
        });
        filledWeekoff += 1;
        continue;
      }

      if (existing) {
        preserved += 1;
        continue;
      }

      const entryMin = 50 + ((i * 3 + day) % 10); // 08:50 - 08:59
      const exitMin = 30 + ((i * 5 + day) % 16); // 17:30 - 17:45
      const entryTime = `08:${String(entryMin).padStart(2, '0')}`;
      const exitTime = `17:${String(exitMin).padStart(2, '0')}`;
      const workedMinutes = 17 * 60 + exitMin - (8 * 60 + entryMin) - 30;

      ops.push({
        docId,
        data: {
          employee_id: emp.id,
          date: dateStr,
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
          note: 'Filled up to current date',
          late_minutes: 0,
          worked_minutes: workedMinutes,
          overtime_minutes: 0,
          marked_by: hrUid,
          marked_by_role: 'hr',
          updated_at: new Date().toISOString(),
        },
      });
      filledPresent += 1;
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

  console.log(
    `Done! Employees: ${employees.length} | Filled Present: ${filledPresent} | Filled Week Off (Sundays): ${filledWeekoff} | Preserved existing: ${preserved}`
  );
  process.exit(0);
}

main().catch((err) => {
  console.error('Fill failed:', err);
  process.exit(1);
});
