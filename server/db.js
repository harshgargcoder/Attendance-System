import mysql from 'mysql2/promise';
import { hashPassword } from './auth.js';

export function formatDateISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function initDatabase() {
  const host = process.env.DB_HOST || 'localhost';
  const port = Number(process.env.DB_PORT || 3306);
  const user = process.env.DB_USER || 'root';
  const password = process.env.DB_PASSWORD ?? '';
  const database = process.env.DB_NAME || 'attendflow';

  // Ensure database exists first
  const adminConn = await mysql.createConnection({ host, port, user, password });
  await adminConn.query(
    `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await adminConn.end();

  const pool = mysql.createPool({
    host,
    port,
    user,
    password,
    database,
    dateStrings: true,
    waitForConnections: true,
    connectionLimit: 10,
  });

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      email VARCHAR(190) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      role ENUM('teacher', 'student') NOT NULL,
      roll_number VARCHAR(50) NULL,
      department VARCHAR(120) DEFAULT 'Computer Science',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS attendance (
      id INT AUTO_INCREMENT PRIMARY KEY,
      student_id INT NOT NULL,
      date DATE NOT NULL,
      status ENUM('present', 'absent') NOT NULL,
      marked_by INT NOT NULL,
      marked_by_role ENUM('teacher', 'student') NOT NULL,
      note VARCHAR(255) DEFAULT '',
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_student_date (student_id, date),
      CONSTRAINT fk_att_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_att_marker FOREIGN KEY (marked_by) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS leave_requests (
      id INT AUTO_INCREMENT PRIMARY KEY,
      student_id INT NOT NULL,
      start_date DATE NOT NULL,
      end_date DATE NOT NULL,
      reason TEXT NOT NULL,
      status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
      reviewed_by INT NULL,
      review_note VARCHAR(255) DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      reviewed_at TIMESTAMP NULL,
      CONSTRAINT fk_leave_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_leave_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
    )
  `);

  const [rows] = await pool.query('SELECT COUNT(*) AS count FROM users');
  if (rows[0].count === 0) {
    await seedDatabase(pool);
  }

  return pool;
}

async function seedDatabase(pool) {
  const teacherHash = hashPassword('teacher123');
  const studentHash = hashPassword('student123');

  const [teacherRes] = await pool.execute(
    'INSERT INTO users (name, email, password_hash, role, roll_number, department) VALUES (?, ?, ?, ?, ?, ?)',
    ['Prof. Elena Vance', 'teacher@school.edu', teacherHash, 'teacher', null, 'Computer Science']
  );
  const teacherId = teacherRes.insertId;

  const students = [
    ['Alex Rivera', 'alex@school.edu', 'CS-101'],
    ['Priya Patel', 'priya@school.edu', 'CS-102'],
    ['Marcus Chen', 'marcus@school.edu', 'CS-103'],
    ['Sofia Kim', 'sofia@school.edu', 'CS-104'],
    ["Liam O'Connor", 'liam@school.edu', 'CS-105'],
  ];

  const studentIds = [];
  for (const [name, email, roll] of students) {
    const [res] = await pool.execute(
      'INSERT INTO users (name, email, password_hash, role, roll_number, department) VALUES (?, ?, ?, ?, ?, ?)',
      [name, email, studentHash, 'student', roll, 'Computer Science']
    );
    studentIds.push(res.insertId);
  }

  const today = new Date();
  for (let daysAgo = 13; daysAgo >= 1; daysAgo--) {
    const d = new Date(today);
    d.setDate(today.getDate() - daysAgo);
    if (d.getDay() === 0) continue;
    const dateStr = formatDateISO(d);

    for (let idx = 0; idx < studentIds.length; idx++) {
      const sid = studentIds[idx];
      const isAbsent = (daysAgo + idx * 3) % 7 === 0 || (idx === 2 && daysAgo % 4 === 0);
      const status = isAbsent ? 'absent' : 'present';
      const byRole = isAbsent || (daysAgo + idx) % 2 === 0 ? 'teacher' : 'student';
      const markedBy = byRole === 'teacher' ? teacherId : sid;
      await pool.execute(
        'INSERT INTO attendance (student_id, date, status, marked_by, marked_by_role, note) VALUES (?, ?, ?, ?, ?, ?)',
        [sid, dateStr, status, markedBy, byRole, '']
      );
    }
  }

  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  const dayAfter = new Date(today);
  dayAfter.setDate(today.getDate() + 2);
  const pastStart = new Date(today);
  pastStart.setDate(today.getDate() - 5);
  const pastEnd = new Date(today);
  pastEnd.setDate(today.getDate() - 4);

  await pool.execute(
    'INSERT INTO leave_requests (student_id, start_date, end_date, reason, status, reviewed_by, review_note, reviewed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [
      studentIds[0],
      formatDateISO(tomorrow),
      formatDateISO(dayAfter),
      'Attending inter-college hackathon in neighboring city.',
      'pending',
      null,
      '',
      null,
    ]
  );

  await pool.execute(
    'INSERT INTO leave_requests (student_id, start_date, end_date, reason, status, reviewed_by, review_note, reviewed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [
      studentIds[2],
      formatDateISO(tomorrow),
      formatDateISO(tomorrow),
      'Medical dental appointment in the morning.',
      'pending',
      null,
      '',
      null,
    ]
  );

  await pool.execute(
    'INSERT INTO leave_requests (student_id, start_date, end_date, reason, status, reviewed_by, review_note, reviewed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [
      studentIds[1],
      formatDateISO(pastStart),
      formatDateISO(pastEnd),
      'Family wedding ceremony.',
      'approved',
      teacherId,
      'Approved. Please collect class notes from peers.',
      pastStart,
    ]
  );
}
