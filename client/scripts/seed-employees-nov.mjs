import { initializeApp, getApps } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  setDoc,
  writeBatch,
} from 'firebase/firestore';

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
const DEFAULT_EMP_PASSWORD = process.env.EMP_PASSWORD || 'emp123456';
const YEAR = Number(process.env.SEED_YEAR || 2026);
const MONTH = 11; // November

const app = getApps().find((a) => a.name === '[DEFAULT]') || initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

function getSecondaryAuth() {
  const existing = getApps().find((a) => a.name === 'seed-worker');
  const secondaryApp = existing || initializeApp(firebaseConfig, 'seed-worker');
  return getAuth(secondaryApp);
}

const EMPLOYEES = [
  // First 4 get FULL attendance for November
  { employee_code: 'YY-201', name: 'Aarav Mehta', email: 'aarav.mehta@company.com', department: 'Engineering', designation: 'Senior Software Engineer', phone: '9876500201', gender: 'Male', salary: 65000, joining_date: '2024-03-10', category: 'S', qualification: 'B.Tech CSE' },
  { employee_code: 'YY-202', name: 'Priya Nair', email: 'priya.nair@company.com', department: 'Engineering', designation: 'Frontend Developer', phone: '9876500202', gender: 'Female', salary: 52000, joining_date: '2024-06-15', category: 'S', qualification: 'B.Tech IT' },
  { employee_code: 'YY-203', name: 'Rohan Kulkarni', email: 'rohan.kulkarni@company.com', department: 'Operations', designation: 'Operations Lead', phone: '9876500203', gender: 'Male', salary: 58000, joining_date: '2023-11-01', category: 'S', qualification: 'MBA' },
  { employee_code: 'YY-204', name: 'Ananya Verma', email: 'ananya.verma@company.com', department: 'Finance', designation: 'Senior Accountant', phone: '9876500204', gender: 'Female', salary: 54000, joining_date: '2024-01-20', category: 'S', qualification: 'M.Com' },
  // Remaining 16 employees
  { employee_code: 'YY-205', name: 'Vikram Singh', email: 'vikram.singh@company.com', department: 'Production', designation: 'Shift Supervisor', phone: '9876500205', gender: 'Male', salary: 45000, joining_date: '2023-08-12', category: 'S', qualification: 'B.E Mechanical' },
  { employee_code: 'YY-206', name: 'Sneha Patel', email: 'sneha.patel@company.com', department: 'HR', designation: 'HR Executive', phone: '9876500206', gender: 'Female', salary: 40000, joining_date: '2025-02-03', category: 'S', qualification: 'MBA HR' },
  { employee_code: 'YY-207', name: 'Arjun Reddy', email: 'arjun.reddy@company.com', department: 'Engineering', designation: 'Backend Developer', phone: '9876500207', gender: 'Male', salary: 56000, joining_date: '2024-09-02', category: 'S', qualification: 'B.Tech CSE' },
  { employee_code: 'YY-208', name: 'Kavya Iyer', email: 'kavya.iyer@company.com', department: 'Quality', designation: 'QA Analyst', phone: '9876500208', gender: 'Female', salary: 42000, joining_date: '2025-01-10', category: 'S', qualification: 'B.Sc CS' },
  { employee_code: 'YY-209', name: 'Siddharth Joshi', email: 'siddharth.joshi@company.com', department: 'Sales', designation: 'Sales Executive', phone: '9876500209', gender: 'Male', salary: 38000, joining_date: '2025-04-14', category: 'S', qualification: 'BBA' },
  { employee_code: 'YY-210', name: 'Neha Gupta', email: 'neha.gupta@company.com', department: 'Marketing', designation: 'Marketing Specialist', phone: '9876500210', gender: 'Female', salary: 44000, joining_date: '2024-11-18', category: 'S', qualification: 'MBA Marketing' },
  { employee_code: 'YY-211', name: 'Karan Malhotra', email: 'karan.malhotra@company.com', department: 'Logistics', designation: 'Dispatch Coordinator', phone: '9876500211', gender: 'Male', salary: 32000, joining_date: '2024-05-06', category: 'W', qualification: 'B.Com' },
  { employee_code: 'YY-212', name: 'Pooja Deshmukh', email: 'pooja.deshmukh@company.com', department: 'Design', designation: 'UI/UX Designer', phone: '9876500212', gender: 'Female', salary: 49000, joining_date: '2025-03-01', category: 'S', qualification: 'B.Des' },
  { employee_code: 'YY-213', name: 'Rahul Chawla', email: 'rahul.chawla@company.com', department: 'Production', designation: 'Machine Operator', phone: '9876500213', gender: 'Male', salary: 26000, joining_date: '2023-07-22', category: 'W', qualification: 'ITI' },
  { employee_code: 'YY-214', name: 'Meera Krishnan', email: 'meera.krishnan@company.com', department: 'Finance', designation: 'Accounts Executive', phone: '9876500214', gender: 'Female', salary: 36000, joining_date: '2025-05-12', category: 'S', qualification: 'B.Com' },
  { employee_code: 'YY-215', name: 'Deepak Yadav', email: 'deepak.yadav@company.com', department: 'Maintenance', designation: 'Maintenance Technician', phone: '9876500215', gender: 'Male', salary: 28000, joining_date: '2024-02-19', category: 'W', qualification: 'Diploma Electrical' },
  { employee_code: 'YY-216', name: 'Ritu Sharma', email: 'ritu.sharma@company.com', department: 'Admin', designation: 'Admin Executive', phone: '9876500216', gender: 'Female', salary: 34000, joining_date: '2024-08-05', category: 'S', qualification: 'B.A' },
  { employee_code: 'YY-217', name: 'Manish Tiwari', email: 'manish.tiwari@company.com', department: 'Logistics', designation: 'Warehouse Assistant', phone: '9876500217', gender: 'Male', salary: 24000, joining_date: '2025-06-09', category: 'W', qualification: '12th Pass' },
  { employee_code: 'YY-218', name: 'Divya Menon', email: 'divya.menon@company.com', department: 'Quality', designation: 'Quality Engineer', phone: '9876500218', gender: 'Female', salary: 46000, joining_date: '2024-04-22', category: 'S', qualification: 'B.Tech ECE' },
  { employee_code: 'YY-219', name: 'Suresh Kumar', email: 'suresh.kumar@company.com', department: 'Production', designation: 'Assembly Technician', phone: '9876500219', gender: 'Male', salary: 27000, joining_date: '2023-10-16', category: 'W', qualification: 'ITI Fitter' },
  { employee_code: 'YY-220', name: 'Nisha Agarwal', email: 'nisha.agarwal@company.com', department: 'Sales', designation: 'Key Account Manager', phone: '9876500220', gender: 'Female', salary: 55000, joining_date: '2024-07-08', category: 'S', qualification: 'MBA' },
];

function getNovemberWorkingDays(year) {
  const days = [];
  const daysInNov = new Date(year, MONTH, 0).getDate(); // 30
  for (let d = 1; d <= daysInNov; d++) {
    const dt = new Date(year, MONTH - 1, d);
    if (dt.getDay() === 0) continue; // Sunday is weekly off
    const iso = `${year}-11-${String(d).padStart(2, '0')}`;
    days.push(iso);
  }
  return days;
}

async function ensureAuthUser(email, password) {
  const secAuth = getSecondaryAuth();
  try {
    const cred = await createUserWithEmailAndPassword(secAuth, email, password);
    const uid = cred.user.uid;
    await signOut(secAuth);
    return uid;
  } catch (err) {
    if (err.code === 'auth/email-already-in-use') {
      try {
        const cred = await signInWithEmailAndPassword(secAuth, email, password);
        const uid = cred.user.uid;
        await signOut(secAuth);
        return uid;
      } catch {
        return null;
      }
    }
    throw err;
  }
}

async function main() {
  console.log(`Signing in as HR (${HR_EMAIL})...`);
  const hrCred = await signInWithEmailAndPassword(auth, HR_EMAIL, HR_PASSWORD);
  const hrUid = hrCred.user.uid;
  console.log(`Signed in as HR uid=${hrUid}`);

  // Map existing users by email/code
  const usersSnap = await getDocs(collection(db, 'users'));
  const existingByEmail = new Map();
  const existingByCode = new Map();
  usersSnap.forEach((d) => {
    const data = d.data();
    if (data.email) existingByEmail.set(data.email.toLowerCase(), d.id);
    if (data.employee_code) existingByCode.set(data.employee_code.toUpperCase(), d.id);
  });

  const seededEmployees = [];
  for (const emp of EMPLOYEES) {
    const existingUid =
      existingByEmail.get(emp.email.toLowerCase()) ||
      existingByCode.get(emp.employee_code.toUpperCase());

    let uid = existingUid;
    let status = 'existing';

    if (!uid) {
      uid = await ensureAuthUser(emp.email, DEFAULT_EMP_PASSWORD);
      if (!uid) {
        const dirSnap = await getDoc(doc(db, 'employee_directory', emp.employee_code.toUpperCase()));
        uid = dirSnap.exists() ? dirSnap.data().uid : null;
      }
      if (!uid) {
        throw new Error(`Could not create or resolve Auth UID for ${emp.email}`);
      }
      status = 'created';
    }

    const empDoc = {
      name: emp.name,
      email: emp.email.toLowerCase(),
      role: 'employee',
      employee_code: emp.employee_code,
      department: emp.department,
      designation: emp.designation,
      phone: emp.phone,
      shift_name: 'General (09:00 - 17:30)',
      employment_status: 'active',
      joining_date: emp.joining_date,
      date_of_birth: null,
      reporting_to: null,
      category: emp.category,
      qualification: emp.qualification,
      salary: emp.salary,
      nationality: 'Indian',
      gender: emp.gender,
      marital_status: '',
      created_at: new Date().toISOString(),
    };

    await setDoc(doc(db, 'users', uid), empDoc, { merge: true });
    await setDoc(doc(db, 'employee_directory', emp.employee_code.toUpperCase()), {
      email: emp.email.toLowerCase(),
      uid,
      employee_code: emp.employee_code,
    });

    seededEmployees.push({ id: uid, ...empDoc });
    console.log(`[${status}] ${emp.employee_code} - ${emp.name} (${uid})`);
  }

  // Mark full attendance for the first 4 employees for November
  const workingDays = getNovemberWorkingDays(YEAR);
  const fullAttEmployees = seededEmployees.slice(0, 4);
  console.log(
    `\nMarking FULL attendance for November ${YEAR} (${workingDays.length} working days, Mon-Sat) for:`
  );
  fullAttEmployees.forEach((e) => console.log(`  - ${e.employee_code} ${e.name}`));

  const batch = writeBatch(db);
  let attCount = 0;

  for (let i = 0; i < fullAttEmployees.length; i++) {
    const emp = fullAttEmployees[i];
    for (const date of workingDays) {
      const entryMin = 50 + ((i * 3 + Number(date.slice(-2))) % 10); // 08:50 - 08:59 (on time)
      const exitMin = 30 + ((i * 5 + Number(date.slice(-2))) % 16); // 17:30 - 17:45
      const entryTime = `08:${String(entryMin).padStart(2, '0')}`;
      const exitTime = `17:${String(exitMin).padStart(2, '0')}`;
      const workedMinutes = 17 * 60 + exitMin - (8 * 60 + entryMin) - 30; // minus 30m lunch

      const docId = `${emp.id}_${date}`;
      batch.set(
        doc(db, 'attendance', docId),
        {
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
          note: 'Full attendance (seeded)',
          late_minutes: 0,
          worked_minutes: workedMinutes,
          overtime_minutes: 0,
          marked_by: hrUid,
          marked_by_role: 'hr',
          updated_at: new Date().toISOString(),
        },
        { merge: true }
      );
      attCount += 1;
    }
  }

  await batch.commit();
  console.log(`\nDone! Seeded ${seededEmployees.length} employees and ${attCount} November attendance records.`);
  console.log(`Default password for newly created employees: ${DEFAULT_EMP_PASSWORD}`);
  process.exit(0);
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
