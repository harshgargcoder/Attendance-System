CREATE DATABASE IF NOT EXISTS attendflow CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE attendflow;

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
  shift_name VARCHAR(80) DEFAULT 'General (09:00 - 17:30)',
  employment_status ENUM('active', 'resigned', 'inactive') NOT NULL DEFAULT 'active',
  joining_date DATE NULL,
  date_of_birth DATE NULL,
  reporting_to INT NULL,
  category ENUM('S', 'W') NOT NULL DEFAULT 'S',
  father_name VARCHAR(120) DEFAULT '',
  working_experience VARCHAR(80) DEFAULT '',
  skill_level VARCHAR(80) DEFAULT '',
  qualification VARCHAR(120) DEFAULT '',
  address VARCHAR(255) DEFAULT '',
  bank_details VARCHAR(160) DEFAULT '',
  salary DECIMAL(10,2) NOT NULL DEFAULT 0,
  nationality VARCHAR(80) DEFAULT 'Indian',
  gender VARCHAR(20) DEFAULT '',
  marital_status VARCHAR(30) DEFAULT '',
  document_1 VARCHAR(255) NULL,
  document_2 VARCHAR(255) NULL,
  last_increment_date DATE NULL,
  last_increment_pct DECIMAL(5,2) NULL,
  left_date DATE NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_users_reporting_to FOREIGN KEY (reporting_to) REFERENCES users(id) ON DELETE SET NULL
);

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
);

CREATE TABLE IF NOT EXISTS leave_requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  employee_id INT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  leave_type ENUM('casual', 'sick', 'earned') NOT NULL DEFAULT 'casual',
  reason TEXT NOT NULL,
  status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  team_leader_id INT NULL,
  reviewed_by INT NULL,
  review_note VARCHAR(255) DEFAULT '',
  hr_notified TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TIMESTAMP NULL,
  CONSTRAINT fk_leave_employee FOREIGN KEY (employee_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_leave_tl FOREIGN KEY (team_leader_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_leave_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
);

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
);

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
);

CREATE TABLE IF NOT EXISTS holidays (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(120) NOT NULL,
  date DATE NOT NULL UNIQUE,
  type VARCHAR(40) DEFAULT 'Public Holiday',
  applicable_to VARCHAR(120) DEFAULT 'All Departments',
  status ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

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
);

CREATE TABLE IF NOT EXISTS company_settings (
  id INT PRIMARY KEY DEFAULT 1,
  settings_json JSON NOT NULL,
  updated_by INT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS attendance_corrections (
  id INT AUTO_INCREMENT PRIMARY KEY,
  employee_id INT NOT NULL,
  date DATE NOT NULL,
  issue_type VARCHAR(80) NOT NULL,
  requested_entry VARCHAR(5) NULL,
  requested_exit VARCHAR(5) NULL,
  reason TEXT NOT NULL,
  status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  team_leader_id INT NULL,
  reviewed_by INT NULL,
  review_note VARCHAR(255) DEFAULT '',
  hr_notified TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TIMESTAMP NULL,
  CONSTRAINT fk_corr_employee FOREIGN KEY (employee_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_corr_tl FOREIGN KEY (team_leader_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_corr_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
);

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
);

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
);
