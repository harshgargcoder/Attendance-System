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
  if (userRoleType.includes('teacher') || userRoleType.includes('student') || userRoleType.includes('supervisor')) {
    await pool.query("UPDATE users SET role = 'hr' WHERE role = 'teacher'");
    await pool.query("UPDATE users SET role = 'employee' WHERE role IN ('student', 'supervisor')");
    await pool.query(
      "ALTER TABLE users MODIFY COLUMN role ENUM('hr', 'employee') NOT NULL"
    );
  }
  if (!(await columnExists(pool, database, 'users', 'reporting_to'))) {
    await pool.query('ALTER TABLE users ADD COLUMN reporting_to INT NULL AFTER date_of_birth');
    await pool.query(
      'ALTER TABLE users ADD CONSTRAINT fk_users_reporting_to FOREIGN KEY (reporting_to) REFERENCES users(id) ON DELETE SET NULL'
    );
  }
  const extraUserCols = [
    ['category', "ENUM('S', 'W') NOT NULL DEFAULT 'S'"],
    ['father_name', "VARCHAR(120) DEFAULT ''"],
    ['working_experience', "VARCHAR(80) DEFAULT ''"],
    ['skill_level', "VARCHAR(80) DEFAULT ''"],
    ['qualification', "VARCHAR(120) DEFAULT ''"],
    ['address', "VARCHAR(255) DEFAULT ''"],
    ['bank_details', "VARCHAR(160) DEFAULT ''"],
    ['salary', 'DECIMAL(10,2) NOT NULL DEFAULT 0'],
    ['nationality', "VARCHAR(80) DEFAULT 'Indian'"],
    ['gender', "VARCHAR(20) DEFAULT ''"],
    ['marital_status', "VARCHAR(30) DEFAULT ''"],
    ['document_1', 'VARCHAR(255) NULL'],
    ['document_2', 'VARCHAR(255) NULL'],
    ['last_increment_date', 'DATE NULL'],
    ['last_increment_pct', 'DECIMAL(5,2) NULL'],
    ['left_date', 'DATE NULL'],
  ];
  for (const [colName, colDef] of extraUserCols) {
    if (!(await columnExists(pool, database, 'users', colName))) {
      await pool.query(`ALTER TABLE users ADD COLUMN ${colName} ${colDef}`);
    }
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
  if (attRoleType.includes('teacher') || attRoleType.includes('student') || attRoleType.includes('supervisor')) {
    await pool.query("UPDATE attendance SET marked_by_role = 'hr' WHERE marked_by_role = 'teacher'");
    await pool.query(
      "UPDATE attendance SET marked_by_role = 'employee' WHERE marked_by_role IN ('student', 'supervisor')"
    );
    await pool.query(
      "ALTER TABLE attendance MODIFY COLUMN marked_by_role ENUM('hr', 'employee') NOT NULL"
    );
  }

  const notifRoleType = await getColumnType(pool, database, 'notifications', 'recipient_role');
  if (notifRoleType && notifRoleType.includes('supervisor')) {
    await pool.query("UPDATE notifications SET recipient_role = 'employee' WHERE recipient_role = 'supervisor'");
    await pool.query(
      "ALTER TABLE notifications MODIFY COLUMN recipient_role ENUM('hr', 'employee') NOT NULL DEFAULT 'hr'"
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
  if (!(await columnExists(pool, database, 'attendance', 'overtime_from'))) {
    await pool.query(
      'ALTER TABLE attendance ADD COLUMN overtime_from VARCHAR(5) NULL AFTER worked_minutes'
    );
  }
  if (!(await columnExists(pool, database, 'attendance', 'overtime_to'))) {
    await pool.query(
      'ALTER TABLE attendance ADD COLUMN overtime_to VARCHAR(5) NULL AFTER overtime_from'
    );
  }
  if (!(await columnExists(pool, database, 'attendance', 'overtime_minutes'))) {
    await pool.query(
      'ALTER TABLE attendance ADD COLUMN overtime_minutes INT NOT NULL DEFAULT 0 AFTER overtime_to'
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
  if (!(await columnExists(pool, database, 'leave_requests', 'team_leader_id'))) {
    await pool.query('ALTER TABLE leave_requests ADD COLUMN team_leader_id INT NULL AFTER status');
    await pool.query(
      'ALTER TABLE leave_requests ADD CONSTRAINT fk_leave_tl FOREIGN KEY (team_leader_id) REFERENCES users(id) ON DELETE SET NULL'
    );
  }
  if (!(await columnExists(pool, database, 'leave_requests', 'hr_notified'))) {
    await pool.query('ALTER TABLE leave_requests ADD COLUMN hr_notified TINYINT(1) NOT NULL DEFAULT 0 AFTER review_note');
  }
  if (!(await columnExists(pool, database, 'attendance_corrections', 'team_leader_id'))) {
    await pool.query('ALTER TABLE attendance_corrections ADD COLUMN team_leader_id INT NULL AFTER status');
    await pool.query(
      'ALTER TABLE attendance_corrections ADD CONSTRAINT fk_corr_tl FOREIGN KEY (team_leader_id) REFERENCES users(id) ON DELETE SET NULL'
    );
  }
  if (!(await columnExists(pool, database, 'attendance_corrections', 'hr_notified'))) {
    await pool.query('ALTER TABLE attendance_corrections ADD COLUMN hr_notified TINYINT(1) NOT NULL DEFAULT 0 AFTER review_note');
  }
}

export async function initDatabase() {
  const host = process.env.DB_HOST || 'localhost';
  const port = Number(process.env.DB_PORT || 3306);
  const user = process.env.DB_USER || 'root';
  const password = process.env.DB_PASSWORD ?? '';
  const database = process.env.DB_NAME || 'attendflow';

  // Ensure database exists first
  const adminConn = await mysql.createConnection({
    host,
    port,
    user,
    password,
    allowPublicKeyRetrieval: true,
  });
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
    allowPublicKeyRetrieval: true,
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
      reporting_to INT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_users_reporting_to FOREIGN KEY (reporting_to) REFERENCES users(id) ON DELETE SET NULL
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
      overtime_from VARCHAR(5) NULL,
      overtime_to VARCHAR(5) NULL,
      overtime_minutes INT NOT NULL DEFAULT 0,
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

  await pool.query(`
    CREATE TABLE IF NOT EXISTS attendance_corrections (
      id INT AUTO_INCREMENT PRIMARY KEY,
      employee_id INT NOT NULL,
      date DATE NOT NULL,
      issue_type VARCHAR(80) NOT NULL,
      requested_entry VARCHAR(5) NULL,
      requested_exit VARCHAR(5) NULL,
      reason TEXT NOT NULL,
      status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
      reviewed_by INT NULL,
      review_note VARCHAR(255) DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      reviewed_at TIMESTAMP NULL,
      CONSTRAINT fk_corr_employee FOREIGN KEY (employee_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_corr_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS permission_requests (
      id INT AUTO_INCREMENT PRIMARY KEY,
      employee_id INT NOT NULL,
      team_leader_id INT NULL,
      request_date DATE NOT NULL,
      permission_type VARCHAR(80) NOT NULL,
      from_time VARCHAR(5) NULL,
      to_time VARCHAR(5) NULL,
      reason TEXT NOT NULL,
      status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
      decision_by INT NULL,
      decision_note VARCHAR(255) DEFAULT '',
      hr_notified TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      decided_at TIMESTAMP NULL,
      CONSTRAINT fk_perm_employee FOREIGN KEY (employee_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_perm_tl FOREIGN KEY (team_leader_id) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT fk_perm_decider FOREIGN KEY (decision_by) REFERENCES users(id) ON DELETE SET NULL
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS salary_increments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      employee_id INT NOT NULL,
      old_salary DECIMAL(10,2) NOT NULL,
      increment_pct DECIMAL(5,2) NOT NULL,
      new_salary DECIMAL(10,2) NOT NULL,
      applied_by INT NULL,
      applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_inc_employee FOREIGN KEY (employee_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_inc_hr FOREIGN KEY (applied_by) REFERENCES users(id) ON DELETE SET NULL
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

  // Ensure a default Team Leader (YY-109) exists and Engineering employees report to them if unassigned
  const [tlRows] = await pool.query(
    "SELECT id FROM users WHERE LOWER(employee_code) = 'yy-109' OR LOWER(email) = 'priya@company.com' LIMIT 1"
  );
  let defaultTlId = tlRows[0]?.id || null;
  if (!defaultTlId) {
    const tlHash = hashPassword('admin123');
    const [tlInsert] = await pool.execute(
      `INSERT INTO users
        (name, email, password_hash, role, employee_code, department, designation, phone, shift_name, employment_status, joining_date, date_of_birth)
       VALUES (?, ?, ?, 'employee', ?, ?, ?, ?, ?, 'active', ?, ?)`,
      [
        'Priya Deshmukh',
        'priya@company.com',
        tlHash,
        'YY-109',
        'Engineering',
        'Team Leader',
        '+91 98101 11209',
        'General',
        '2023-06-10',
        '1993-05-14',
      ]
    );
    defaultTlId = tlInsert.insertId;
  }
  if (defaultTlId) {
    await pool.execute(
      `UPDATE users
       SET reporting_to = ?
       WHERE role = 'employee' AND id != ? AND reporting_to IS NULL AND employee_code IN ('YY-101', 'YY-102', 'YY-105')`,
      [defaultTlId, defaultTlId]
    );
  }

  return pool;
}

async function seedDatabase(pool) {
  const hrHash = hashPassword('hr123');

  const [hrRes] = await pool.execute(
    'INSERT INTO users (name, email, password_hash, role, employee_code, department, designation, phone, shift_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['Elena Vance', 'hr@company.com', hrHash, 'hr', 'HR-001', 'Human Resources', 'HR Manager', '+91 98765 43210', 'General (09:00 - 17:30)']
  );
  await seedEmployeesWithTwoWeeks(pool, hrRes.insertId);
}

export async function seedEmployeesWithTwoWeeks(pool, hrId) {
  const employeeHash = hashPassword('admin123');
  const today = new Date();

  const employees = [
    ['Aarav Sharma', 'aarav@company.com', 'YY-101', 'Engineering', 'Software Engineer', '+91 98101 11201', 'General (09:00 - 17:30)', '2024-02-12', '1996-04-18'],
    ['Ananya Verma', 'ananya@company.com', 'YY-102', 'Engineering', 'QA Analyst', '+91 98101 11202', 'General (09:00 - 17:30)', '2024-03-04', '1997-08-22'],
    ['Rohan Kulkarni', 'rohan@company.com', 'YY-103', 'Operations', 'Production Supervisor', '+91 98101 11203', 'Morning (06:00 - 14:30)', '2023-11-15', '1994-01-09'],
    ['Meera Nair', 'meera@company.com', 'YY-104', 'Design', 'UI/UX Designer', '+91 98101 11204', 'General (09:00 - 17:30)', '2024-05-20', '1998-11-30'],
    ['Kabir Malhotra', 'kabir@company.com', 'YY-105', 'Engineering', 'Backend Developer', '+91 98101 11205', 'General (09:00 - 17:30)', '2024-01-08', '1995-07-14'],
    ['Sneha Iyer', 'sneha@company.com', 'YY-106', 'Product', 'Product Analyst', '+91 98101 11206', 'General (09:00 - 17:30)', '2024-06-10', '1997-03-25'],
    ['Vikram Singh', 'vikram@company.com', 'YY-107', 'Maintenance', 'Maintenance Technician', '+91 98101 11207', 'Morning (06:00 - 14:30)', '2023-09-01', '1992-12-05'],
    ['Divya Joshi', 'divya@company.com', 'YY-108', 'Finance', 'Accounts Executive', '+91 98101 11208', 'General (09:00 - 17:30)', '2024-04-15', '1996-09-11'],
  ];

  const employeeIds = [];
  for (const [name, email, code, dept, designation, phone, shiftName, joiningDate, dob] of employees) {
    const [res] = await pool.execute(
      `INSERT INTO users
        (name, email, password_hash, role, employee_code, department, designation, phone, shift_name, employment_status, joining_date, date_of_birth)
       VALUES (?, ?, ?, 'employee', ?, ?, ?, ?, ?, 'active', ?, ?)`,
      [name, email, employeeHash, code, dept, designation, phone, shiftName, joiningDate, dob]
    );
    employeeIds.push({ id: res.insertId, name, code });
  }

  const gatePassReasons = [
    ['Bank work nearby', 'Elena Vance'],
    ['Personal medical checkup', 'Elena Vance'],
    ['Client document drop-off', 'Elena Vance'],
    ['Family emergency errand', 'Elena Vance'],
  ];

  const monthlyLateTotals = new Map();

  for (let daysAgo = 14; daysAgo >= 1; daysAgo--) {
    const d = new Date(today);
    d.setDate(today.getDate() - daysAgo);
    if (d.getDay() === 0) continue; // Skip Sundays
    const dateStr = formatDateISO(d);

    for (let idx = 0; idx < employeeIds.length; idx++) {
      const emp = employeeIds[idx];
      const isAbsent = (daysAgo + idx * 3) % 11 === 0;
      const isHalfDay = !isAbsent && ((idx === 2 && daysAgo === 4) || (idx === 5 && daysAgo === 9));
      const hasGatePass = !isAbsent && !isHalfDay && (daysAgo + idx) % 7 === 0;
      const status = isAbsent ? 'absent' : isHalfDay ? 'half_day' : 'present';

      let entryTime = null;
      let exitTime = null;
      let gatePassOut = null;
      let gatePassIn = null;
      let gatePassReason = '';
      let gatePassApprovedBy = '';
      let lateMinutes = 0;
      let workedMinutes = null;
      let note = '';

      if (status !== 'absent') {
        const late = (daysAgo + idx) % 4 === 0 ? ((idx + daysAgo) % 6) + 2 : 0;
        lateMinutes = late;
        entryTime = `09:${String(late).padStart(2, '0')}`;

        if (isHalfDay) {
          exitTime = '13:00';
          workedMinutes = 240 - late;
          note = 'Half-day exit approved';
        } else {
          exitTime = '17:30';
          workedMinutes = 510 - late;
        }

        if (hasGatePass) {
          const [gpReason, gpApprover] = gatePassReasons[(daysAgo + idx) % gatePassReasons.length];
          gatePassOut = '14:15';
          gatePassIn = '15:00';
          gatePassReason = gpReason;
          gatePassApprovedBy = gpApprover;
        }
      } else {
        note = 'Unplanned absence';
      }

      const byRole = isAbsent || (daysAgo + idx) % 2 === 0 ? 'hr' : 'employee';
      const markedBy = byRole === 'hr' ? hrId : emp.id;

      const [attRes] = await pool.execute(
        `INSERT INTO attendance
          (employee_id, date, status, entry_time, exit_time, gate_pass_out, gate_pass_in, gate_pass_reason, gate_pass_approved_by, late_minutes, worked_minutes, marked_by, marked_by_role, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          emp.id,
          dateStr,
          status,
          entryTime,
          exitTime,
          gatePassOut,
          gatePassIn,
          gatePassReason,
          gatePassApprovedBy,
          lateMinutes,
          workedMinutes,
          markedBy,
          byRole,
          note,
        ]
      );

      if (lateMinutes > 0) {
        const prevTotal = monthlyLateTotals.get(emp.id) || 0;
        const newTotal = prevTotal + lateMinutes;
        monthlyLateTotals.set(emp.id, newTotal);
        await pool.execute(
          `INSERT INTO notifications
            (recipient_role, employee_id, attendance_id, type, title, message, late_minutes, monthly_late_total, is_read)
           VALUES ('hr', ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            emp.id,
            attRes.insertId,
            newTotal > 30 ? 'late_limit_exceeded' : 'late_entry',
            newTotal > 30
              ? `Monthly late limit exceeded: ${emp.name} (${emp.code})`
              : `Late entry: ${emp.name} (${emp.code})`,
            `${emp.name} arrived ${lateMinutes} min late at ${entryTime} on ${dateStr}. Monthly late total: ${newTotal}/30 min.`,
            lateMinutes,
            newTotal,
            daysAgo > 3 ? 1 : 0,
          ]
        );
      }

      if (isHalfDay) {
        await pool.execute(
          `INSERT INTO notifications
            (recipient_role, employee_id, attendance_id, type, title, message, late_minutes, monthly_late_total, is_read)
           VALUES ('hr', ?, ?, 'half_day_exit', ?, ?, 0, ?, ?)`,
          [
            emp.id,
            attRes.insertId,
            `Half-day marked: ${emp.name} (${emp.code})`,
            `${emp.name} exited at ${exitTime} on ${dateStr} (${workedMinutes} mins worked) and was marked Half Day.`,
            monthlyLateTotals.get(emp.id) || 0,
            daysAgo > 4 ? 1 : 0,
          ]
        );
      }
    }
  }

  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  const dayAfter = new Date(today);
  dayAfter.setDate(today.getDate() + 2);
  const pastStart = new Date(today);
  pastStart.setDate(today.getDate() - 6);
  const pastEnd = new Date(today);
  pastEnd.setDate(today.getDate() - 5);
  const pastStart2 = new Date(today);
  pastStart2.setDate(today.getDate() - 10);

  await pool.execute(
    'INSERT INTO leave_requests (employee_id, start_date, end_date, leave_type, reason, status, reviewed_by, review_note, reviewed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      employeeIds[0].id,
      formatDateISO(tomorrow),
      formatDateISO(dayAfter),
      'casual',
      'Attending family function out of station.',
      'pending',
      null,
      '',
      null,
    ]
  );

  await pool.execute(
    'INSERT INTO leave_requests (employee_id, start_date, end_date, leave_type, reason, status, reviewed_by, review_note, reviewed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      employeeIds[3].id,
      formatDateISO(tomorrow),
      formatDateISO(tomorrow),
      'sick',
      'Scheduled dental checkup in the morning.',
      'pending',
      null,
      '',
      null,
    ]
  );

  await pool.execute(
    'INSERT INTO leave_requests (employee_id, start_date, end_date, leave_type, reason, status, reviewed_by, review_note, reviewed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      employeeIds[1].id,
      formatDateISO(pastStart),
      formatDateISO(pastEnd),
      'earned',
      'Personal travel plans.',
      'approved',
      hrId,
      'Approved. Have a safe trip!',
      pastStart,
    ]
  );

  await pool.execute(
    'INSERT INTO leave_requests (employee_id, start_date, end_date, leave_type, reason, status, reviewed_by, review_note, reviewed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      employeeIds[4].id,
      formatDateISO(pastStart2),
      formatDateISO(pastStart2),
      'sick',
      'Seasonal fever and rest.',
      'approved',
      hrId,
      'Approved. Take care!',
      pastStart2,
    ]
  );
}
