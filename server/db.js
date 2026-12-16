import mysql from 'mysql2/promise';
import { hashPassword } from './auth.js';

export function formatDateISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function columnExists(pool, database, table, column) {
  const [rows] = await pool.execute(
    `SELECT COUNT(*) AS cnt
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [database, table, column]
  );
  return Number(rows[0]?.cnt || 0) > 0;
}

async function getColumnType(pool, database, table, column) {
  const [rows] = await pool.execute(
    `SELECT COLUMN_TYPE
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [database, table, column]
  );
  return rows[0]?.COLUMN_TYPE || '';
}

async function dropForeignKeysForColumn(pool, database, table, column) {
  const [fks] = await pool.execute(
    `SELECT CONSTRAINT_NAME
     FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ? AND REFERENCED_TABLE_NAME IS NOT NULL`,
    [database, table, column]
  );
  for (const fk of fks) {
    await pool.query(`ALTER TABLE \`${table}\` DROP FOREIGN KEY \`${fk.CONSTRAINT_NAME}\``);
  }
}

async function migrateExistingSchema(pool, database) {
  // 1. Migrate users table: roll_number -> employee_code, teacher/student -> hr/employee
  if (
    (await columnExists(pool, database, 'users', 'roll_number')) &&
    !(await columnExists(pool, database, 'users', 'employee_code'))
  ) {
    await pool.query('ALTER TABLE users CHANGE COLUMN roll_number employee_code VARCHAR(50) NULL');
  }
  if (!(await columnExists(pool, database, 'users', 'designation'))) {
    await pool.query("ALTER TABLE users ADD COLUMN designation VARCHAR(120) DEFAULT '' AFTER department");
  }
  if (!(await columnExists(pool, database, 'users', 'phone'))) {
    await pool.query("ALTER TABLE users ADD COLUMN phone VARCHAR(30) DEFAULT '' AFTER designation");
  }
  if (!(await columnExists(pool, database, 'users', 'shift_name'))) {
    await pool.query(
      "ALTER TABLE users ADD COLUMN shift_name VARCHAR(80) DEFAULT 'General (09:00 - 17:30)' AFTER phone"
    );
  }
  if (!(await columnExists(pool, database, 'users', 'employment_status'))) {
    await pool.query(
      "ALTER TABLE users ADD COLUMN employment_status ENUM('active', 'resigned', 'inactive') NOT NULL DEFAULT 'active' AFTER shift_name"
    );
  }
  if (!(await columnExists(pool, database, 'users', 'joining_date'))) {
    await pool.query('ALTER TABLE users ADD COLUMN joining_date DATE NULL AFTER shift_name');
  }
  if (!(await columnExists(pool, database, 'users', 'date_of_birth'))) {
    await pool.query('ALTER TABLE users ADD COLUMN date_of_birth DATE NULL AFTER joining_date');
  }

  const userRoleType = await getColumnType(pool, database, 'users', 'role');
  if (userRoleType.includes('teacher') || userRoleType.includes('student')) {
    await pool.query(
      "ALTER TABLE users MODIFY COLUMN role ENUM('teacher', 'student', 'hr', 'employee') NOT NULL"
    );
    await pool.query("UPDATE users SET role = 'hr' WHERE role = 'teacher'");
    await pool.query("UPDATE users SET role = 'employee' WHERE role = 'student'");
    await pool.query("ALTER TABLE users MODIFY COLUMN role ENUM('hr', 'employee') NOT NULL");
  }

  // 2. Migrate attendance table
  if (
    (await columnExists(pool, database, 'attendance', 'student_id')) &&
    !(await columnExists(pool, database, 'attendance', 'employee_id'))
  ) {
    await dropForeignKeysForColumn(pool, database, 'attendance', 'student_id');
    await pool.query('ALTER TABLE attendance CHANGE COLUMN student_id employee_id INT NOT NULL');
    await pool.query(
      'ALTER TABLE attendance ADD CONSTRAINT fk_att_employee FOREIGN KEY (employee_id) REFERENCES users(id) ON DELETE CASCADE'
    );
  }

  const attRoleType = await getColumnType(pool, database, 'attendance', 'marked_by_role');
  if (attRoleType.includes('teacher') || attRoleType.includes('student')) {
    await pool.query(
      "ALTER TABLE attendance MODIFY COLUMN marked_by_role ENUM('teacher', 'student', 'hr', 'employee') NOT NULL"
    );
    await pool.query("UPDATE attendance SET marked_by_role = 'hr' WHERE marked_by_role = 'teacher'");
    await pool.query(
      "UPDATE attendance SET marked_by_role = 'employee' WHERE marked_by_role = 'student'"
    );
    await pool.query(
      "ALTER TABLE attendance MODIFY COLUMN marked_by_role ENUM('hr', 'employee') NOT NULL"
    );
  }

  const attStatusType = await getColumnType(pool, database, 'attendance', 'status');
  if (!attStatusType.includes('half_day')) {
    await pool.query(
      "ALTER TABLE attendance MODIFY COLUMN status ENUM('present', 'absent', 'half_day') NOT NULL"
    );
  }

  if (!(await columnExists(pool, database, 'attendance', 'entry_time'))) {
    await pool.query('ALTER TABLE attendance ADD COLUMN entry_time VARCHAR(5) NULL AFTER status');
  }
  if (!(await columnExists(pool, database, 'attendance', 'exit_time'))) {
    await pool.query('ALTER TABLE attendance ADD COLUMN exit_time VARCHAR(5) NULL AFTER entry_time');
  }
  if (!(await columnExists(pool, database, 'attendance', 'lunch_out'))) {
    await pool.query('ALTER TABLE attendance ADD COLUMN lunch_out VARCHAR(5) NULL AFTER exit_time');
  }
  if (!(await columnExists(pool, database, 'attendance', 'lunch_in'))) {
    await pool.query('ALTER TABLE attendance ADD COLUMN lunch_in VARCHAR(5) NULL AFTER lunch_out');
  }
  if (!(await columnExists(pool, database, 'attendance', 'tea_out'))) {
    await pool.query('ALTER TABLE attendance ADD COLUMN tea_out VARCHAR(5) NULL AFTER lunch_in');
  }
  if (!(await columnExists(pool, database, 'attendance', 'tea_in'))) {
    await pool.query('ALTER TABLE attendance ADD COLUMN tea_in VARCHAR(5) NULL AFTER tea_out');
  }
  if (!(await columnExists(pool, database, 'attendance', 'gate_pass_out'))) {
    await pool.query('ALTER TABLE attendance ADD COLUMN gate_pass_out VARCHAR(5) NULL AFTER tea_in');
  }
  if (!(await columnExists(pool, database, 'attendance', 'gate_pass_in'))) {
    await pool.query('ALTER TABLE attendance ADD COLUMN gate_pass_in VARCHAR(5) NULL AFTER gate_pass_out');
  }
  if (!(await columnExists(pool, database, 'attendance', 'gate_pass_reason'))) {
    await pool.query(
      "ALTER TABLE attendance ADD COLUMN gate_pass_reason VARCHAR(255) DEFAULT '' AFTER gate_pass_in"
    );
  }
  if (!(await columnExists(pool, database, 'attendance', 'gate_pass_approved_by'))) {
    await pool.query(
      "ALTER TABLE attendance ADD COLUMN gate_pass_approved_by VARCHAR(120) DEFAULT '' AFTER gate_pass_reason"
    );
  }
  if (!(await columnExists(pool, database, 'attendance', 'late_minutes'))) {
    await pool.query(
      'ALTER TABLE attendance ADD COLUMN late_minutes INT NOT NULL DEFAULT 0 AFTER gate_pass_approved_by'
    );
  }
  if (!(await columnExists(pool, database, 'attendance', 'worked_minutes'))) {
    await pool.query(
      'ALTER TABLE attendance ADD COLUMN worked_minutes INT NULL AFTER late_minutes'
    );
  }

  if (!(await columnExists(pool, database, 'holidays', 'applicable_to'))) {
    await pool.query(
      "ALTER TABLE holidays ADD COLUMN applicable_to VARCHAR(120) DEFAULT 'All Departments' AFTER type"
    );
  }
  if (!(await columnExists(pool, database, 'holidays', 'status'))) {
    await pool.query(
      "ALTER TABLE holidays ADD COLUMN status ENUM('active', 'inactive') NOT NULL DEFAULT 'active' AFTER applicable_to"
    );
  }
  // Migrate old seeded employee codes (CS-101 / EMP-101 -> YY-101) & temporary password admin123
  const [oldSeeded] = await pool.query(
    "SELECT id, employee_code FROM users WHERE role = 'employee' AND (employee_code LIKE 'CS-10%' OR employee_code LIKE 'EMP-10%')"
  );
  if (oldSeeded.length > 0) {
    const tempHash = hashPassword('admin123');
    for (const u of oldSeeded) {
      const newCode = u.employee_code.replace(/^(CS|EMP)-/, 'YY-');
      await pool.execute('UPDATE users SET employee_code = ?, password_hash = ? WHERE id = ?', [
        newCode,
        tempHash,
        u.id,
      ]);
    }
  }

  // Migrate old seeded teacher@school.edu -> hr@company.com / HR-001 / hr123
  const [oldHr] = await pool.query(
    "SELECT id FROM users WHERE role = 'hr' AND email = 'teacher@school.edu'"
  );
  if (oldHr.length > 0) {
    await pool.execute(
      "UPDATE users SET email = 'hr@company.com', employee_code = 'HR-001', password_hash = ?, department = 'Human Resources' WHERE id = ?",
      [hashPassword('hr123'), oldHr[0].id]
    );
  }

  // 3. Migrate leave_requests table
  if (
    (await columnExists(pool, database, 'leave_requests', 'student_id')) &&
    !(await columnExists(pool, database, 'leave_requests', 'employee_id'))
  ) {
    await dropForeignKeysForColumn(pool, database, 'leave_requests', 'student_id');
    await pool.query('ALTER TABLE leave_requests CHANGE COLUMN student_id employee_id INT NOT NULL');
    await pool.query(
      'ALTER TABLE leave_requests ADD CONSTRAINT fk_leave_employee FOREIGN KEY (employee_id) REFERENCES users(id) ON DELETE CASCADE'
    );
  }
  if (!(await columnExists(pool, database, 'leave_requests', 'leave_type'))) {
    await pool.query(
      "ALTER TABLE leave_requests ADD COLUMN leave_type ENUM('casual', 'sick', 'earned') NOT NULL DEFAULT 'casual' AFTER end_date"
    );
  }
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
      role ENUM('hr', 'employee') NOT NULL,
      employee_code VARCHAR(50) NULL,
      department VARCHAR(120) DEFAULT 'Engineering',
      designation VARCHAR(120) DEFAULT '',
      phone VARCHAR(30) DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS attendance (
      id INT AUTO_INCREMENT PRIMARY KEY,
      employee_id INT NOT NULL,
      date DATE NOT NULL,
      status ENUM('present', 'absent', 'half_day') NOT NULL,
      entry_time VARCHAR(5) NULL,
      exit_time VARCHAR(5) NULL,
      lunch_out VARCHAR(5) NULL,
      lunch_in VARCHAR(5) NULL,
      tea_out VARCHAR(5) NULL,
      tea_in VARCHAR(5) NULL,
      gate_pass_out VARCHAR(5) NULL,
      gate_pass_in VARCHAR(5) NULL,
      gate_pass_reason VARCHAR(255) DEFAULT '',
      gate_pass_approved_by VARCHAR(120) DEFAULT '',
      late_minutes INT NOT NULL DEFAULT 0,
      worked_minutes INT NULL,
      marked_by INT NOT NULL,
      marked_by_role ENUM('hr', 'employee') NOT NULL,
      note VARCHAR(255) DEFAULT '',
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_employee_date (employee_id, date),
      CONSTRAINT fk_att_employee FOREIGN KEY (employee_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_att_marker FOREIGN KEY (marked_by) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS leave_requests (
      id INT AUTO_INCREMENT PRIMARY KEY,
      employee_id INT NOT NULL,
      start_date DATE NOT NULL,
      end_date DATE NOT NULL,
      leave_type ENUM('casual', 'sick', 'earned') NOT NULL DEFAULT 'casual',
      reason TEXT NOT NULL,
      status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
      reviewed_by INT NULL,
      review_note VARCHAR(255) DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      reviewed_at TIMESTAMP NULL,
      CONSTRAINT fk_leave_employee FOREIGN KEY (employee_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_leave_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS notifications (
      id INT AUTO_INCREMENT PRIMARY KEY,
      recipient_role ENUM('hr', 'employee') NOT NULL DEFAULT 'hr',
      employee_id INT NOT NULL,
      attendance_id INT NULL,
      type ENUM('late_entry', 'late_limit_exceeded', 'half_day_exit', 'info') NOT NULL DEFAULT 'info',
      title VARCHAR(160) NOT NULL,
      message TEXT NOT NULL,
      late_minutes INT NOT NULL DEFAULT 0,
      monthly_late_total INT NOT NULL DEFAULT 0,
      is_read TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_notif_employee FOREIGN KEY (employee_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS employee_adjustments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      employee_id INT NOT NULL,
      full_day_delta INT NOT NULL DEFAULT 0,
      half_day_delta INT NOT NULL DEFAULT 0,
      absent_delta INT NOT NULL DEFAULT 0,
      reason VARCHAR(255) NOT NULL,
      adjusted_by INT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_adj_employee FOREIGN KEY (employee_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_adj_hr FOREIGN KEY (adjusted_by) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS holidays (
      id INT AUTO_INCREMENT PRIMARY KEY,
      title VARCHAR(120) NOT NULL,
      date DATE NOT NULL UNIQUE,
      type VARCHAR(40) DEFAULT 'Public Holiday',
      applicable_to VARCHAR(120) DEFAULT 'All Departments',
      status ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS shifts (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(80) NOT NULL UNIQUE,
      start_time VARCHAR(5) NOT NULL,
      end_time VARCHAR(5) NOT NULL,
      grace_minutes INT NOT NULL DEFAULT 10,
      late_limit_minutes INT NOT NULL DEFAULT 30,
      half_day_hours INT NOT NULL DEFAULT 4,
      is_default TINYINT(1) NOT NULL DEFAULT 0,
      status ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS company_settings (
      id INT PRIMARY KEY DEFAULT 1,
      settings_json JSON NOT NULL,
      updated_by INT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);

  await migrateExistingSchema(pool, database);

  // Seed default upcoming holidays if empty
  const [[{ holidayCount }]] = await pool.query('SELECT COUNT(*) AS holidayCount FROM holidays');
  if (Number(holidayCount) === 0) {
    await pool.query(
      `INSERT IGNORE INTO holidays (title, date, type) VALUES
       ('Christmas Day', '2026-12-25', 'Public Holiday'),
       ('New Year Day', '2027-01-01', 'Public Holiday'),
       ('Republic Day', '2027-01-26', 'National Holiday'),
       ('Holi', '2027-03-22', 'Festival Holiday')`
    );
  }

  // Seed default shifts if empty & normalize existing shift_name
  const [[{ shiftCount }]] = await pool.query('SELECT COUNT(*) AS shiftCount FROM shifts');
  if (Number(shiftCount) === 0) {
    await pool.query(
      `INSERT IGNORE INTO shifts (name, start_time, end_time, grace_minutes, late_limit_minutes, half_day_hours, is_default, status) VALUES
       ('General', '09:00', '17:30', 10, 30, 4, 1, 'active'),
       ('Morning', '06:00', '14:30', 10, 30, 4, 0, 'active'),
       ('Night', '22:00', '06:30', 10, 30, 4, 0, 'active')`
    );
  }
  await pool.query(
    "UPDATE users SET shift_name = 'General' WHERE shift_name IS NULL OR shift_name = '' OR shift_name LIKE 'General (%'"
  );

  // Backfill joining_date & date_of_birth for existing employees if null
  const [empMissingDates] = await pool.query(
    "SELECT id, created_at FROM users WHERE role = 'employee' AND (joining_date IS NULL OR date_of_birth IS NULL)"
  );
  for (let i = 0; i < empMissingDates.length; i++) {
    const u = empMissingDates[i];
    const today = new Date();
    const dob = new Date(today);
    dob.setFullYear(1996 + (i % 5));
    dob.setDate(today.getDate() + ((i * 5 + 2) % 25));
    const join = new Date(today);
    join.setFullYear(today.getFullYear() - (i % 2));
    join.setDate(today.getDate() - (i * 7 + 3));
    await pool.execute(
      'UPDATE users SET joining_date = COALESCE(joining_date, ?), date_of_birth = COALESCE(date_of_birth, ?) WHERE id = ?',
      [formatDateISO(join), formatDateISO(dob), u.id]
    );
  }

  const [rows] = await pool.query('SELECT COUNT(*) AS count FROM users');
  if (rows[0].count === 0) {
    await seedDatabase(pool);
  }

  return pool;
}

async function seedDatabase(pool) {
  const hrHash = hashPassword('hr123');
  const employeeHash = hashPassword('admin123');

  const [hrRes] = await pool.execute(
    'INSERT INTO users (name, email, password_hash, role, employee_code, department) VALUES (?, ?, ?, ?, ?, ?)',
    ['Elena Vance', 'hr@company.com', hrHash, 'hr', 'HR-001', 'Human Resources']
  );
  const hrId = hrRes.insertId;

  const employees = [
    ['Alex Rivera', 'alex@company.com', 'YY-101', 'Engineering'],
    ['Priya Patel', 'priya@company.com', 'YY-102', 'Engineering'],
    ['Marcus Chen', 'marcus@company.com', 'YY-103', 'Product'],
    ['Sofia Kim', 'sofia@company.com', 'YY-104', 'Design'],
    ["Liam O'Connor", 'liam@company.com', 'YY-105', 'Engineering'],
  ];

  const employeeIds = [];
  for (const [name, email, code, dept] of employees) {
    const [res] = await pool.execute(
      'INSERT INTO users (name, email, password_hash, role, employee_code, department) VALUES (?, ?, ?, ?, ?, ?)',
      [name, email, employeeHash, 'employee', code, dept]
    );
    employeeIds.push(res.insertId);
  }

  const today = new Date();
  for (let daysAgo = 13; daysAgo >= 1; daysAgo--) {
    const d = new Date(today);
    d.setDate(today.getDate() - daysAgo);
    if (d.getDay() === 0) continue;
    const dateStr = formatDateISO(d);

    for (let idx = 0; idx < employeeIds.length; idx++) {
      const eid = employeeIds[idx];
      const isAbsent = (daysAgo + idx * 3) % 9 === 0;
      const isHalfDay = !isAbsent && idx === 2 && daysAgo === 3;
      const status = isAbsent ? 'absent' : isHalfDay ? 'half_day' : 'present';

      let entryTime = null;
      let exitTime = null;
      let lateMinutes = 0;
      let workedMinutes = null;

      if (status !== 'absent') {
        const late = (daysAgo + idx) % 4 === 0 ? ((idx + 1) % 5) + 1 : 0;
        lateMinutes = late;
        entryTime = `09:${String(late).padStart(2, '0')}`;
        if (isHalfDay) {
          exitTime = '13:00';
          workedMinutes = 240 - late;
        } else {
          exitTime = '17:30';
          workedMinutes = 510 - late;
        }
      }

      const byRole = isAbsent || (daysAgo + idx) % 2 === 0 ? 'hr' : 'employee';
      const markedBy = byRole === 'hr' ? hrId : eid;
      await pool.execute(
        `INSERT INTO attendance
          (employee_id, date, status, entry_time, exit_time, late_minutes, worked_minutes, marked_by, marked_by_role, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [eid, dateStr, status, entryTime, exitTime, lateMinutes, workedMinutes, markedBy, byRole, '']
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
    'INSERT INTO leave_requests (employee_id, start_date, end_date, reason, status, reviewed_by, review_note, reviewed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [
      employeeIds[0],
      formatDateISO(tomorrow),
      formatDateISO(dayAfter),
      'Attending annual tech summit out of town.',
      'pending',
      null,
      '',
      null,
    ]
  );

  await pool.execute(
    'INSERT INTO leave_requests (employee_id, start_date, end_date, reason, status, reviewed_by, review_note, reviewed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [
      employeeIds[2],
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
    'INSERT INTO leave_requests (employee_id, start_date, end_date, reason, status, reviewed_by, review_note, reviewed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [
      employeeIds[1],
      formatDateISO(pastStart),
      formatDateISO(pastEnd),
      'Family wedding ceremony.',
      'approved',
      hrId,
      'Approved. Enjoy the celebration!',
      pastStart,
    ]
  );
}
