import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { initDatabase, formatDateISO } from './db.js';
import {
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  requireAuth,
  requireHR,
  isTeamLeaderDesignation,
} from './auth.js';

const sseClients = new Set();
function broadcastToHR(eventPayload) {
  const dataStr = `data: ${JSON.stringify(eventPayload)}\n\n`;
  for (const clientRes of sseClients) {
    try {
      clientRes.write(dataStr);
    } catch {
      sseClients.delete(clientRes);
    }
  }
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4000);
const SHIFT_START_TIME = process.env.SHIFT_START_TIME || '09:00';
const SHIFT_END_TIME = process.env.SHIFT_END_TIME || '17:30';
const MONTHLY_LATE_LIMIT_MINUTES = 30;
const HALF_DAY_MAX_MINUTES = 240; // 4 hours
const FULL_DAY_MIN_MINUTES = 510; // 8 hours 30 minutes

function parseTimeToMinutes(hhmm) {
  if (!hhmm || typeof hhmm !== 'string') return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function formatDuration(totalMinutes) {
  if (totalMinutes == null) return '';
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hrs}h ${mins}m`;
}

async function getMonthlyLateSummary(pool, employeeId, dateStr) {
  const month = String(dateStr).slice(0, 7);
  const [[row]] = await pool.execute(
    `SELECT COALESCE(SUM(late_minutes), 0) AS used
     FROM attendance
     WHERE employee_id = ? AND DATE_FORMAT(date, '%Y-%m') = ?`,
    [employeeId, month]
  );
  const used = Number(row?.used || 0);
  return {
    month,
    used,
    limit: MONTHLY_LATE_LIMIT_MINUTES,
    remaining: Math.max(MONTHLY_LATE_LIMIT_MINUTES - used, 0),
    exceeded: Math.max(used - MONTHLY_LATE_LIMIT_MINUTES, 0),
  };
}

const pool = await initDatabase();
const app = express();

app.use(cors());
app.use(express.json());

// Health check
app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', db: 'mysql', time: new Date().toISOString() });
  } catch (err) {
    res.status(500).json({ status: 'error', error: err.message });
  }
});

// -------------------- Auth --------------------
app.post('/api/auth/login', async (req, res) => {
  try {
    const { identifier, email, employeeCode, password } = req.body || {};
    const loginId = String(identifier || employeeCode || email || '').trim();
    if (!loginId || !password) {
      return res.status(400).json({ error: 'Employee code/email and password are required' });
    }
    const [rows] = await pool.execute(
      `SELECT u.id, u.name, u.email, u.password_hash, u.role, u.employee_code, u.department, u.designation, u.phone, u.reporting_to,
              tl.name AS reporting_to_name, tl.employee_code AS reporting_to_code,
              EXISTS(SELECT 1 FROM users m WHERE m.reporting_to = u.id) AS has_team_members
       FROM users u
       LEFT JOIN users tl ON tl.id = u.reporting_to
       WHERE LOWER(u.email) = LOWER(?) OR LOWER(u.employee_code) = LOWER(?)`,
      [loginId, loginId]
    );
    const user = rows[0];

    if (!user || !verifyPassword(String(password), user.password_hash)) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    user.is_team_leader =
      user.role === 'employee' &&
      (isTeamLeaderDesignation(user.designation) || Boolean(user.has_team_members));

    const token = signToken(user);
    const { password_hash: _ignored, ...safeUser } = user;
    res.json({ token, user: safeUser });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      role = 'employee',
      employeeCode = null,
      department = 'Engineering',
    } = req.body || {};
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required' });
    }
    if (!['employee', 'hr'].includes(role)) {
      return res.status(400).json({ error: 'Role must be employee or hr' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const [existing] = await pool.execute('SELECT id FROM users WHERE LOWER(email) = LOWER(?)', [
      String(email).trim(),
    ]);
    if (existing.length > 0) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const generatedCode =
      role === 'employee'
        ? employeeCode
          ? String(employeeCode).trim()
          : `YY-${Math.floor(106 + Math.random() * 890)}`
        : employeeCode
        ? String(employeeCode).trim()
        : `HR-${Math.floor(10 + Math.random() * 90)}`;

    const [info] = await pool.execute(
      'INSERT INTO users (name, email, password_hash, role, employee_code, department) VALUES (?, ?, ?, ?, ?, ?)',
      [
        String(name).trim(),
        String(email).trim().toLowerCase(),
        hashPassword(String(password)),
        role,
        generatedCode,
        String(department).trim() || (role === 'hr' ? 'Human Resources' : 'Engineering'),
      ]
    );

    const [users] = await pool.execute(
      'SELECT id, name, email, role, employee_code, department FROM users WHERE id = ?',
      [info.insertId]
    );
    const user = users[0];

    const token = signToken(user);
    res.status(201).json({ token, user });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/auth/me', requireAuth(pool), (req, res) => {
  res.json({ user: req.user });
});

app.patch('/api/auth/profile', requireAuth(pool), async (req, res) => {
  try {
    const { name, email, department, employeeCode, phone, designation, newPassword } = req.body || {};
    const nextName = name !== undefined ? String(name).trim() : req.user.name;
    const nextEmail = email !== undefined ? String(email).trim().toLowerCase() : req.user.email;
    const nextDept = department !== undefined ? String(department).trim() : req.user.department;
    const nextPhone = phone !== undefined ? String(phone).trim() : req.user.phone || '';
    const nextDesig =
      designation !== undefined ? String(designation).trim() : req.user.designation || '';
    const nextCode =
      req.user.role === 'hr' && employeeCode !== undefined
        ? String(employeeCode).trim()
        : req.user.employee_code;

    if (!nextName || !nextEmail) {
      return res.status(400).json({ error: 'Name and email are required' });
    }
    if (newPassword && String(newPassword).length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters' });
    }

    const [dupEmail] = await pool.execute(
      'SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND id != ?',
      [nextEmail, req.user.id]
    );
    if (dupEmail.length > 0) {
      return res.status(409).json({ error: 'Email is already in use by another account' });
    }

    if (nextCode) {
      const [dupCode] = await pool.execute(
        'SELECT id FROM users WHERE LOWER(employee_code) = LOWER(?) AND id != ?',
        [nextCode, req.user.id]
      );
      if (dupCode.length > 0) {
        return res.status(409).json({ error: 'Code is already in use by another account' });
      }
    }

    if (newPassword) {
      await pool.execute(
        'UPDATE users SET name = ?, email = ?, department = ?, employee_code = ?, phone = ?, designation = ?, password_hash = ? WHERE id = ?',
        [
          nextName,
          nextEmail,
          nextDept,
          nextCode || null,
          nextPhone,
          nextDesig,
          hashPassword(String(newPassword)),
          req.user.id,
        ]
      );
    } else {
      await pool.execute(
        'UPDATE users SET name = ?, email = ?, department = ?, employee_code = ?, phone = ?, designation = ? WHERE id = ?',
        [nextName, nextEmail, nextDept, nextCode || null, nextPhone, nextDesig, req.user.id]
      );
    }

    const [rows] = await pool.execute(
      'SELECT id, name, email, role, employee_code, department, designation, phone FROM users WHERE id = ?',
      [req.user.id]
    );
    res.json({ user: rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------- Employees (HR only) --------------------
app.post('/api/employees', requireAuth(pool), requireHR, async (req, res) => {
  try {
    const {
      name,
      email,
      employeeCode,
      department = 'Engineering',
      designation = '',
      phone = '',
      password = 'admin123',
      joiningDate = null,
      dateOfBirth = null,
      shiftName = 'General (09:00 - 17:30)',
      employmentStatus = 'active',
      role = 'employee',
      reportingTo = null,
      category = 'S',
      fatherName = '',
      workingExperience = '',
      skillLevel = '',
      qualification = '',
      address = '',
      bankDetails = '',
      salary = 0,
      nationality = 'Indian',
      gender = '',
      maritalStatus = '',
      document1 = null,
      document2 = null,
    } = req.body || {};

    if (!name || !email || !employeeCode) {
      return res.status(400).json({ error: 'Name, email, and employee code are required' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const cleanCode = String(employeeCode).trim().toUpperCase();
    const cleanRole = 'employee';
    const cleanReportingTo =
      reportingTo !== null && reportingTo !== undefined && String(reportingTo).trim() !== ''
        ? Number(reportingTo)
        : null;
    if (cleanReportingTo !== null && (Number.isNaN(cleanReportingTo) || cleanReportingTo <= 0)) {
      return res.status(400).json({ error: 'Invalid Team Leader user ID' });
    }
    if (cleanReportingTo !== null) {
      const [tlCheck] = await pool.execute("SELECT id FROM users WHERE id = ? AND role = 'employee'", [cleanReportingTo]);
      if (tlCheck.length === 0) {
        return res.status(400).json({ error: 'Selected Team Leader does not exist' });
      }
    }

    const [dupEmail] = await pool.execute('SELECT id FROM users WHERE LOWER(email) = LOWER(?)', [
      cleanEmail,
    ]);
    if (dupEmail.length > 0) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const [dupCode] = await pool.execute(
      'SELECT id FROM users WHERE LOWER(employee_code) = LOWER(?)',
      [cleanCode]
    );
    if (dupCode.length > 0) {
      return res.status(409).json({ error: `Employee code "${cleanCode}" already exists` });
    }

    const cleanStatus = ['active', 'resigned', 'inactive'].includes(employmentStatus)
      ? employmentStatus
      : 'active';
    const cleanCategory = ['S', 'W'].includes(String(category).toUpperCase())
      ? String(category).toUpperCase()
      : 'S';
    const cleanSalary = Math.max(0, Number(salary) || 0);

    const [info] = await pool.execute(
      `INSERT INTO users
        (name, email, password_hash, role, employee_code, department, designation, phone, shift_name, employment_status, joining_date, date_of_birth, reporting_to,
         category, father_name, working_experience, skill_level, qualification, address, bank_details, salary, nationality, gender, marital_status, document_1, document_2)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        String(name).trim(),
        cleanEmail,
        hashPassword(String(password)),
        cleanRole,
        cleanCode,
        String(department).trim() || 'Engineering',
        String(designation || '').trim(),
        String(phone || '').trim(),
        String(shiftName || 'General (09:00 - 17:30)').trim(),
        cleanStatus,
        joiningDate || null,
        dateOfBirth || null,
        cleanReportingTo,
        cleanCategory,
        String(fatherName || '').trim(),
        String(workingExperience || '').trim(),
        String(skillLevel || '').trim(),
        String(qualification || '').trim(),
        String(address || '').trim(),
        String(bankDetails || '').trim(),
        cleanSalary,
        String(nationality || 'Indian').trim(),
        String(gender || '').trim(),
        String(maritalStatus || '').trim(),
        document1 ? String(document1).trim() : null,
        document2 ? String(document2).trim() : null,
      ]
    );

    const [rows] = await pool.execute(
      `SELECT id, name, email, role, employee_code, department, designation, phone, shift_name, employment_status, joining_date, date_of_birth, reporting_to,
              category, father_name, working_experience, skill_level, qualification, address, bank_details, salary, nationality, gender, marital_status, document_1, document_2
       FROM users WHERE id = ?`,
      [info.insertId]
    );
    res.status(201).json({ employee: rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/employees/bulk', requireAuth(pool), requireHR, async (req, res) => {
  try {
    const { employees } = req.body || {};
    if (!Array.isArray(employees) || employees.length === 0) {
      return res.status(400).json({ error: 'employees array is required' });
    }
    let created = 0;
    let skipped = 0;
    const defaultHash = hashPassword('admin123');
    for (const item of employees) {
      const name = String(item.name || '').trim();
      const email = String(item.email || '').trim().toLowerCase();
      const code = String(item.employeeCode || item.employee_code || '').trim().toUpperCase();
      if (!name || !email || !code) {
        skipped++;
        continue;
      }
      const [dup] = await pool.execute(
        'SELECT id FROM users WHERE LOWER(email) = LOWER(?) OR LOWER(employee_code) = LOWER(?)',
        [email, code]
      );
      if (dup.length > 0) {
        skipped++;
        continue;
      }
      await pool.execute(
        `INSERT INTO users (name, email, password_hash, role, employee_code, department, designation, phone, shift_name, joining_date, date_of_birth, employment_status)
         VALUES (?, ?, ?, 'employee', ?, ?, ?, ?, ?, ?, ?, 'active')`,
        [
          name,
          email,
          item.password ? hashPassword(String(item.password)) : defaultHash,
          code,
          String(item.department || 'Engineering').trim(),
          String(item.designation || '').trim(),
          String(item.phone || '').trim(),
          String(item.shiftName || item.shift_name || 'General (09:00 - 17:30)').trim(),
          item.joiningDate || item.joining_date || formatDateISO(new Date()),
          item.dateOfBirth || item.date_of_birth || null,
        ]
      );
      created++;
    }
    res.status(201).json({ created, skipped });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/employees/:id', requireAuth(pool), requireHR, async (req, res) => {
  try {
    const empId = Number(req.params.id);
    const {
      name,
      email,
      department,
      designation,
      phone,
      joiningDate,
      dateOfBirth,
      employmentStatus,
      shiftName,
      role,
      reportingTo,
      category,
      fatherName,
      workingExperience,
      skillLevel,
      qualification,
      address,
      bankDetails,
      salary,
      nationality,
      gender,
      maritalStatus,
      document1,
      document2,
    } = req.body || {};

    const [existingRows] = await pool.execute(
      "SELECT * FROM users WHERE id = ? AND role = 'employee'",
      [empId]
    );
    const existing = existingRows[0];
    if (!existing) {
      return res.status(404).json({ error: 'Employee not found' });
    }

    const nextStatus =
      employmentStatus && ['active', 'resigned', 'inactive'].includes(employmentStatus)
        ? employmentStatus
        : existing.employment_status || 'active';
    const nextRole = 'employee';
    let nextReportingTo = existing.reporting_to ?? null;
    if (reportingTo !== undefined) {
      if (reportingTo === null || String(reportingTo).trim() === '') {
        nextReportingTo = null;
      } else {
        const parsedRep = Number(reportingTo);
        if (Number.isNaN(parsedRep) || parsedRep <= 0 || parsedRep === empId) {
          return res.status(400).json({ error: 'Invalid Team Leader' });
        }
        const [tlCheck] = await pool.execute("SELECT id FROM users WHERE id = ? AND role = 'employee'", [parsedRep]);
        if (tlCheck.length === 0) {
          return res.status(400).json({ error: 'Selected Team Leader does not exist' });
        }
        nextReportingTo = parsedRep;
      }
    }

    await pool.execute(
      `UPDATE users
       SET name = ?, email = ?, department = ?, designation = ?, phone = ?, joining_date = ?, date_of_birth = ?,
           employment_status = ?, shift_name = ?, role = ?, reporting_to = ?,
           category = ?, father_name = ?, working_experience = ?, skill_level = ?, qualification = ?,
           address = ?, bank_details = ?, salary = ?, nationality = ?, gender = ?, marital_status = ?,
           document_1 = ?, document_2 = ?, left_date = ?
       WHERE id = ?`,
      [
        name !== undefined ? String(name).trim() : existing.name,
        email !== undefined ? String(email).trim().toLowerCase() : existing.email,
        department !== undefined ? String(department).trim() : existing.department,
        designation !== undefined ? String(designation).trim() : existing.designation,
        phone !== undefined ? String(phone).trim() : existing.phone,
        joiningDate !== undefined ? joiningDate || null : existing.joining_date,
        dateOfBirth !== undefined ? dateOfBirth || null : existing.date_of_birth,
        nextStatus,
        shiftName !== undefined ? String(shiftName).trim() : existing.shift_name,
        nextRole,
        nextReportingTo,
        category !== undefined && ['S', 'W'].includes(String(category).toUpperCase())
          ? String(category).toUpperCase()
          : existing.category || 'S',
        fatherName !== undefined ? String(fatherName || '').trim() : existing.father_name || '',
        workingExperience !== undefined
          ? String(workingExperience || '').trim()
          : existing.working_experience || '',
        skillLevel !== undefined ? String(skillLevel || '').trim() : existing.skill_level || '',
        qualification !== undefined ? String(qualification || '').trim() : existing.qualification || '',
        address !== undefined ? String(address || '').trim() : existing.address || '',
        bankDetails !== undefined ? String(bankDetails || '').trim() : existing.bank_details || '',
        salary !== undefined ? Math.max(0, Number(salary) || 0) : Number(existing.salary || 0),
        nationality !== undefined ? String(nationality || '').trim() : existing.nationality || 'Indian',
        gender !== undefined ? String(gender || '').trim() : existing.gender || '',
        maritalStatus !== undefined ? String(maritalStatus || '').trim() : existing.marital_status || '',
        document1 !== undefined ? (document1 ? String(document1).trim() : null) : existing.document_1,
        document2 !== undefined ? (document2 ? String(document2).trim() : null) : existing.document_2,
        nextStatus === 'resigned' ? existing.left_date || formatDateISO(new Date()) : null,
        empId,
      ]
    );
    const [rows] = await pool.execute(
      `SELECT id, name, email, role, employee_code, department, designation, phone, joining_date, date_of_birth,
              employment_status, shift_name, reporting_to, category, father_name, working_experience, skill_level,
              qualification, address, bank_details, salary, nationality, gender, marital_status, document_1, document_2, left_date
       FROM users WHERE id = ?`,
      [empId]
    );
    res.json({ employee: rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
app.get('/api/employees', requireAuth(pool), requireHR, async (req, res) => {
  try {
    const date = req.query.date ? String(req.query.date) : formatDateISO(new Date());
    const month = date.slice(0, 7);

    const [employees] = await pool.execute(
      `SELECT
        u.id,
        u.name,
        u.email,
        u.role,
        u.employee_code,
        u.department,
        u.designation,
        u.phone,
        u.reporting_to,
        sup.name AS reporting_to_name,
        sup.employee_code AS reporting_to_code,
        COALESCE(u.employment_status, 'active') AS employment_status,
        u.joining_date,
        u.date_of_birth,
        COALESCE(u.category, 'S') AS category,
        COALESCE(u.father_name, '') AS father_name,
        COALESCE(u.working_experience, '') AS working_experience,
        COALESCE(u.skill_level, '') AS skill_level,
        COALESCE(u.qualification, '') AS qualification,
        COALESCE(u.address, '') AS address,
        COALESCE(u.bank_details, '') AS bank_details,
        COALESCE(u.salary, 0) AS salary,
        COALESCE(u.nationality, 'Indian') AS nationality,
        COALESCE(u.gender, '') AS gender,
        COALESCE(u.marital_status, '') AS marital_status,
        u.document_1,
        u.document_2,
        u.last_increment_date,
        u.last_increment_pct,
        u.left_date,
        COALESCE(u.shift_name, 'General (09:00 - 17:30)') AS shift_name,
        EXISTS(
          SELECT 1 FROM leave_requests l
          WHERE l.employee_id = u.id AND l.status = 'approved' AND l.start_date <= ? AND l.end_date >= ?
        ) AS on_leave_today,
        a.status AS today_status,
        a.entry_time AS today_entry_time,
        a.exit_time AS today_exit_time,
        a.lunch_out AS today_lunch_out,
        a.lunch_in AS today_lunch_in,
        a.tea_out AS today_tea_out,
        a.tea_in AS today_tea_in,
        a.gate_pass_out AS today_gate_pass_out,
        a.gate_pass_in AS today_gate_pass_in,
        a.gate_pass_reason AS today_gate_pass_reason,
        a.gate_pass_approved_by AS today_gate_pass_approved_by,
        a.late_minutes AS today_late_minutes,
        a.worked_minutes AS today_worked_minutes,
        a.marked_by_role AS today_marked_by_role,
        a.note AS today_note,
        (SELECT COUNT(*) FROM attendance WHERE employee_id = u.id AND status = 'present') AS present_count,
        (SELECT COUNT(*) FROM attendance WHERE employee_id = u.id AND status = 'half_day') AS half_day_count,
        (SELECT COUNT(*) FROM attendance WHERE employee_id = u.id) AS total_count,
        (SELECT COALESCE(SUM(late_minutes), 0) FROM attendance WHERE employee_id = u.id AND DATE_FORMAT(date, '%Y-%m') = ?) AS monthly_late_minutes,
        EXISTS(SELECT 1 FROM users m WHERE m.reporting_to = u.id) AS has_team_members
      FROM users u
      LEFT JOIN users sup ON sup.id = u.reporting_to
      LEFT JOIN attendance a ON a.employee_id = u.id AND a.date = ?
      WHERE u.role = 'employee'
      ORDER BY u.employee_code ASC, u.name ASC`,
      [date, date, month, date]
    );

    res.json({
      date,
      month,
      monthlyLateLimit: MONTHLY_LATE_LIMIT_MINUTES,
      employees: employees.map((e) => {
        const present = Number(e.present_count || 0);
        const halfDay = Number(e.half_day_count || 0);
        const total = Number(e.total_count || 0);
        const monthlyLate = Number(e.monthly_late_minutes || 0);
        return {
          ...e,
          is_team_leader: Boolean(isTeamLeaderDesignation(e.designation) || e.has_team_members),
          on_leave_today: Boolean(e.on_leave_today),
          present_count: present,
          half_day_count: halfDay,
          total_count: total,
          today_late_minutes: Number(e.today_late_minutes || 0),
          today_worked_minutes: e.today_worked_minutes != null ? Number(e.today_worked_minutes) : null,
          monthly_late_minutes: monthlyLate,
          monthly_late_remaining: Math.max(MONTHLY_LATE_LIMIT_MINUTES - monthlyLate, 0),
          attendance_rate:
            total > 0 ? Math.round(((present + halfDay * 0.5) / total) * 100) : 0,
        };
      }),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Highlighted HR & Team Leaders directory visible to all authenticated users
app.get('/api/org/leaders', requireAuth(pool), async (_req, res) => {
  try {
    const [hrRows] = await pool.execute(
      `SELECT id, name, email, role, employee_code, department, designation
       FROM users
       WHERE role = 'hr'
       ORDER BY id ASC`
    );
    const [empRows] = await pool.execute(
      `SELECT u.id, u.name, u.email, u.role, u.employee_code, u.department, u.designation,
              (SELECT COUNT(*) FROM users m WHERE m.reporting_to = u.id) AS team_size
       FROM users u
       WHERE u.role = 'employee' AND COALESCE(u.employment_status, 'active') = 'active'
       ORDER BY u.employee_code ASC, u.name ASC`
    );
    const teamLeaders = empRows
      .filter((u) => isTeamLeaderDesignation(u.designation) || Number(u.team_size || 0) > 0)
      .map((u) => ({
        ...u,
        team_size: Number(u.team_size || 0),
        is_team_leader: true,
      }));
    res.json({ hr: hrRows, teamLeaders });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/employees/:id/details', requireAuth(pool), requireHR, async (req, res) => {
  try {
    const idOrCode = String(req.params.id || '').trim();
    const month = req.query.month
      ? String(req.query.month)
      : formatDateISO(new Date()).slice(0, 7);

    const isNumeric = /^\d+$/.test(idOrCode);
    const [empRows] = await pool.execute(
      isNumeric
        ? "SELECT id, name, email, role, employee_code, department, designation, phone, shift_name, employment_status, joining_date, date_of_birth, reporting_to, created_at FROM users WHERE id = ? AND role = 'employee'"
        : "SELECT id, name, email, role, employee_code, department, designation, phone, shift_name, employment_status, joining_date, date_of_birth, reporting_to, created_at FROM users WHERE LOWER(employee_code) = LOWER(?) AND role = 'employee'",
      [idOrCode]
    );
    const employee = empRows[0];
    if (!employee) {
      return res.status(404).json({ error: 'Employee not found' });
    }

    const [[overall]] = await pool.execute(
      `SELECT
        SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present_days,
        SUM(CASE WHEN status = 'half_day' THEN 1 ELSE 0 END) AS half_day_days,
        SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absent_days,
        COUNT(*) AS total_days
       FROM attendance WHERE employee_id = ?`,
      [employee.id]
    );

    const [[monthlyStats]] = await pool.execute(
      `SELECT
        SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present_days,
        SUM(CASE WHEN status = 'half_day' THEN 1 ELSE 0 END) AS half_day_days,
        SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absent_days,
        COALESCE(SUM(late_minutes), 0) AS late_used,
        AVG(worked_minutes) AS avg_worked_minutes
       FROM attendance
       WHERE employee_id = ? AND DATE_FORMAT(date, '%Y-%m') = ?`,
      [employee.id, month]
    );

    const [attendanceRecords] = await pool.execute(
      `SELECT a.*, m.name AS marked_by_name
       FROM attendance a
       JOIN users m ON m.id = a.marked_by
       WHERE a.employee_id = ? AND DATE_FORMAT(a.date, '%Y-%m') = ?
       ORDER BY a.date DESC`,
      [employee.id, month]
    );

    const [leaveRequests] = await pool.execute(
      `SELECT l.*, r.name AS reviewed_by_name
       FROM leave_requests l
       LEFT JOIN users r ON r.id = l.reviewed_by
       WHERE l.employee_id = ?
       ORDER BY l.created_at DESC
       LIMIT 30`,
      [employee.id]
    );

    const [notifications] = await pool.execute(
      `SELECT id, type, title, message, late_minutes, monthly_late_total, is_read, created_at
       FROM notifications
       WHERE employee_id = ?
       ORDER BY created_at DESC
       LIMIT 20`,
      [employee.id]
    );

    const [adjustments] = await pool.execute(
      `SELECT a.*, h.name AS adjusted_by_name
       FROM employee_adjustments a
       JOIN users h ON h.id = a.adjusted_by
       WHERE a.employee_id = ?
       ORDER BY a.created_at DESC`,
      [employee.id]
    );

    const [[adjSums]] = await pool.execute(
      `SELECT
        COALESCE(SUM(full_day_delta), 0) AS full_day_adj,
        COALESCE(SUM(half_day_delta), 0) AS half_day_adj,
        COALESCE(SUM(absent_delta), 0) AS absent_adj
       FROM employee_adjustments
       WHERE employee_id = ?`,
      [employee.id]
    );

    const presentDays = Number(overall.present_days || 0);
    const halfDayDays = Number(overall.half_day_days || 0);
    const absentDays = Number(overall.absent_days || 0);
    const totalDays = Number(overall.total_days || 0);
    const fullDayAdjustment = Number(adjSums.full_day_adj || 0);
    const halfDayAdjustment = Number(adjSums.half_day_adj || 0);
    const absentAdjustment = Number(adjSums.absent_adj || 0);
    const effectivePresentDays = Math.max(presentDays + fullDayAdjustment, 0);
    const effectiveHalfDayDays = Math.max(halfDayDays + halfDayAdjustment, 0);
    const effectiveAbsentDays = Math.max(absentDays + absentAdjustment, 0);
    const effectiveTotal = effectivePresentDays + effectiveHalfDayDays + effectiveAbsentDays;
    const monthlyLateUsed = Number(monthlyStats.late_used || 0);

    res.json({
      employee,
      month,
      summary: {
        totalDays,
        presentDays,
        halfDayDays,
        absentDays,
        fullDayAdjustment,
        halfDayAdjustment,
        absentAdjustment,
        effectivePresentDays,
        effectiveHalfDayDays,
        effectiveAbsentDays,
        attendanceRate:
          effectiveTotal > 0
            ? Math.round(((effectivePresentDays + effectiveHalfDayDays * 0.5) / effectiveTotal) * 100)
            : 0,
        monthlyPresentDays: Number(monthlyStats.present_days || 0),
        monthlyHalfDayDays: Number(monthlyStats.half_day_days || 0),
        monthlyAbsentDays: Number(monthlyStats.absent_days || 0),
        monthlyLateUsed,
        monthlyLateLimit: MONTHLY_LATE_LIMIT_MINUTES,
        monthlyLateRemaining: Math.max(MONTHLY_LATE_LIMIT_MINUTES - monthlyLateUsed, 0),
        monthlyLateExceeded: Math.max(monthlyLateUsed - MONTHLY_LATE_LIMIT_MINUTES, 0),
        avgWorkedMinutes:
          monthlyStats.avg_worked_minutes != null
            ? Math.round(Number(monthlyStats.avg_worked_minutes))
            : null,
      },
      attendanceRecords,
      leaveRequests,
      notifications,
      adjustments,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/employees/:id/adjustments', requireAuth(pool), requireHR, async (req, res) => {
  try {
    const idOrCode = String(req.params.id || '').trim();
    const {
      fullDayDelta = 0,
      halfDayDelta = 0,
      absentDelta = 0,
      reason = '',
    } = req.body || {};

    if (!String(reason).trim()) {
      return res.status(400).json({ error: 'A valid reason is required for profile adjustment' });
    }
    const fDelta = Number(fullDayDelta || 0);
    const hDelta = Number(halfDayDelta || 0);
    const aDelta = Number(absentDelta || 0);
    if (!Number.isInteger(fDelta) || !Number.isInteger(hDelta) || !Number.isInteger(aDelta)) {
      return res.status(400).json({ error: 'Adjustment counts must be whole numbers' });
    }
    if (fDelta === 0 && hDelta === 0 && aDelta === 0) {
      return res.status(400).json({ error: 'At least one adjustment value must be non-zero' });
    }

    const isNumeric = /^\d+$/.test(idOrCode);
    const [empRows] = await pool.execute(
      isNumeric
        ? "SELECT id FROM users WHERE id = ? AND role = 'employee'"
        : "SELECT id FROM users WHERE LOWER(employee_code) = LOWER(?) AND role = 'employee'",
      [idOrCode]
    );
    const employee = empRows[0];
    if (!employee) {
      return res.status(404).json({ error: 'Employee not found' });
    }

    const [info] = await pool.execute(
      `INSERT INTO employee_adjustments (employee_id, full_day_delta, half_day_delta, absent_delta, reason, adjusted_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [employee.id, fDelta, hDelta, aDelta, String(reason).trim(), req.user.id]
    );

    const [rows] = await pool.execute(
      `SELECT a.*, h.name AS adjusted_by_name
       FROM employee_adjustments a
       JOIN users h ON h.id = a.adjusted_by
       WHERE a.id = ?`,
      [info.insertId]
    );
    res.status(201).json({ adjustment: rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------- Permission Requests (Employee -> Team Leader -> HR Notification) --------------------
app.get('/api/permissions', requireAuth(pool), async (req, res) => {
  try {
    const scope = String(req.query.scope || '').toLowerCase();
    const statusFilter = req.query.status ? String(req.query.status).toLowerCase() : null;

    let query = `
      SELECT p.*,
        e.name AS employee_name,
        e.employee_code AS employee_code,
        e.department AS department,
        e.designation AS employee_designation,
        tl.name AS team_leader_name,
        tl.employee_code AS team_leader_code,
        d.name AS decision_by_name,
        d.employee_code AS decision_by_code
      FROM permission_requests p
      JOIN users e ON e.id = p.employee_id
      LEFT JOIN users tl ON tl.id = p.team_leader_id
      LEFT JOIN users d ON d.id = p.decision_by
      WHERE 1=1
    `;
    const params = [];

    if (req.user.role === 'hr') {
      // HR can monitor all permission requests across the company
    } else if (scope === 'team') {
      if (!req.user.is_team_leader) {
        return res.status(403).json({ error: 'Team Leader access required for team permission requests' });
      }
      query += ' AND p.team_leader_id = ?';
      params.push(req.user.id);
    } else {
      query += ' AND p.employee_id = ?';
      params.push(req.user.id);
    }

    if (statusFilter && ['pending', 'approved', 'rejected'].includes(statusFilter)) {
      query += ' AND p.status = ?';
      params.push(statusFilter);
    }

    query += " ORDER BY CASE WHEN p.status = 'pending' THEN 0 ELSE 1 END, p.created_at DESC LIMIT 200";
    const [permissions] = await pool.execute(query, params);
    res.json({ permissions });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/permissions', requireAuth(pool), async (req, res) => {
  try {
    if (req.user.role === 'hr') {
      return res.status(403).json({ error: 'Employees raise permission requests; HR monitors decisions' });
    }
    const {
      requestDate,
      permissionType = 'Short Leave / Gate Pass',
      fromTime = null,
      toTime = null,
      reason = '',
    } = req.body || {};

    if (!requestDate || !String(reason).trim()) {
      return res.status(400).json({ error: 'Request date and reason are required' });
    }

    const [empRows] = await pool.execute('SELECT id, reporting_to FROM users WHERE id = ?', [req.user.id]);
    const emp = empRows[0];
    if (!emp || !emp.reporting_to) {
      return res.status(400).json({
        error: 'No Team Leader is assigned to your profile. Please contact HR to assign a Team Leader.',
      });
    }

    const cleanFrom = fromTime ? String(fromTime).slice(0, 5) : null;
    const cleanTo = toTime ? String(toTime).slice(0, 5) : null;

    const [info] = await pool.execute(
      `INSERT INTO permission_requests
        (employee_id, team_leader_id, request_date, permission_type, from_time, to_time, reason, status, hr_notified)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 0)`,
      [
        req.user.id,
        emp.reporting_to,
        String(requestDate),
        String(permissionType).trim() || 'Permission',
        cleanFrom,
        cleanTo,
        String(reason).trim(),
      ]
    );

    const [rows] = await pool.execute(
      `SELECT p.*,
        e.name AS employee_name, e.employee_code,
        tl.name AS team_leader_name, tl.employee_code AS team_leader_code
       FROM permission_requests p
       JOIN users e ON e.id = p.employee_id
       LEFT JOIN users tl ON tl.id = p.team_leader_id
       WHERE p.id = ?`,
      [info.insertId]
    );

    // Note: HR is intentionally NOT notified here; HR is notified ONLY after Team Leader decision.
    res.status(201).json({ permission: rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/permissions/:id/decision', requireAuth(pool), async (req, res) => {
  try {
    const permId = Number(req.params.id);
    const { status, decisionNote = '' } = req.body || {};

    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Decision status must be approved or rejected' });
    }

    const [existingRows] = await pool.execute(
      `SELECT p.*, e.name AS employee_name, e.employee_code
       FROM permission_requests p
       JOIN users e ON e.id = p.employee_id
       WHERE p.id = ?`,
      [permId]
    );
    if (existingRows.length === 0) {
      return res.status(404).json({ error: 'Permission request not found' });
    }
    const perm = existingRows[0];

    if (req.user.role !== 'employee' || !req.user.is_team_leader || Number(perm.team_leader_id) !== Number(req.user.id)) {
      return res.status(403).json({
        error: 'Only the assigned Team Leader can approve or reject this permission request',
      });
    }

    if (perm.status !== 'pending' || Number(perm.hr_notified) === 1) {
      return res.status(409).json({ error: 'This permission request has already been decided' });
    }

    const cleanNote = String(decisionNote || '').trim().slice(0, 255);
    const [upd] = await pool.execute(
      `UPDATE permission_requests
       SET status = ?, decision_by = ?, decision_note = ?, decided_at = CURRENT_TIMESTAMP, hr_notified = 1
       WHERE id = ? AND status = 'pending' AND hr_notified = 0`,
      [status, req.user.id, cleanNote, permId]
    );

    if (upd.affectedRows === 0) {
      return res.status(409).json({ error: 'This permission request has already been decided' });
    }

    if (status === 'approved' && perm.permission_type === 'Gate Pass' && perm.from_time) {
      const reqDateStr = formatDateISO(new Date(perm.request_date));
      await pool.execute(
        `INSERT INTO attendance
          (employee_id, date, status, entry_time, gate_pass_out, gate_pass_in, gate_pass_reason, gate_pass_approved_by, marked_by, marked_by_role, note)
         VALUES (?, ?, 'present', ?, ?, ?, ?, ?, ?, 'employee', ?)
         ON DUPLICATE KEY UPDATE
           gate_pass_out = VALUES(gate_pass_out),
           gate_pass_in = COALESCE(VALUES(gate_pass_in), gate_pass_in),
           gate_pass_reason = VALUES(gate_pass_reason),
           gate_pass_approved_by = VALUES(gate_pass_approved_by)`,
        [
          perm.employee_id,
          reqDateStr,
          perm.from_time,
          perm.from_time,
          perm.to_time || null,
          String(perm.reason || '').slice(0, 255),
          `${req.user.name} (${req.user.employee_code || 'TL'})`,
          req.user.id,
          'Gate pass approved by Team Leader',
        ]
      );
    }

    const decisionLabel = status === 'approved' ? 'Approved' : 'Rejected';
    const notifTitle = `Permission ${decisionLabel}: ${perm.employee_name} (${perm.employee_code || 'EMP'})`;
    const notifMessage =
      `Team Leader ${req.user.name} (${req.user.employee_code || 'TL'}) ${status} ${perm.permission_type} for ${perm.employee_name} on ${formatDateISO(new Date(perm.request_date))}.` +
      (cleanNote ? ` Note: ${cleanNote}` : '');

    await pool.execute(
      `INSERT INTO notifications
        (recipient_role, employee_id, type, title, message, late_minutes, monthly_late_total, is_read)
       VALUES ('hr', ?, 'info', ?, ?, 0, 0, 0)`,
      [perm.employee_id, notifTitle, notifMessage]
    );

    broadcastToHR({
      type: 'permission_decided',
      status,
      employeeName: perm.employee_name,
      teamLeaderName: req.user.name,
    });

    const [updatedRows] = await pool.execute(
      `SELECT p.*,
        e.name AS employee_name, e.employee_code, e.department,
        tl.name AS team_leader_name, tl.employee_code AS team_leader_code,
        d.name AS decision_by_name, d.employee_code AS decision_by_code
       FROM permission_requests p
       JOIN users e ON e.id = p.employee_id
       LEFT JOIN users tl ON tl.id = p.team_leader_id
       LEFT JOIN users d ON d.id = p.decision_by
       WHERE p.id = ?`,
      [permId]
    );

    res.json({ permission: updatedRows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/attendance', requireAuth(pool), async (req, res) => {
  try {
    const date = req.query.date ? String(req.query.date) : null;
    const employeeIdParam = req.query.employeeId ? Number(req.query.employeeId) : null;

    if (req.user.role !== 'hr') {
      const [rows] = date
        ? await pool.execute(
            `SELECT a.*, u.name AS employee_name, u.employee_code, m.name AS marked_by_name
             FROM attendance a
             JOIN users u ON u.id = a.employee_id
             JOIN users m ON m.id = a.marked_by
             WHERE a.employee_id = ? AND a.date = ?
             ORDER BY a.date DESC`,
            [req.user.id, date]
          )
        : await pool.execute(
            `SELECT a.*, u.name AS employee_name, u.employee_code, m.name AS marked_by_name
             FROM attendance a
             JOIN users u ON u.id = a.employee_id
             JOIN users m ON m.id = a.marked_by
             WHERE a.employee_id = ?
             ORDER BY a.date DESC
             LIMIT 365`,
            [req.user.id]
          );

      const monthlyLateSummary = await getMonthlyLateSummary(
        pool,
        req.user.id,
        date || formatDateISO(new Date())
      );

      const [approvedLeaves] = await pool.execute(
        `SELECT l.id, l.start_date, l.end_date, l.leave_type, l.status, l.reason, l.review_note, l.reviewed_at, r.name AS reviewed_by_name
         FROM leave_requests l
         LEFT JOIN users r ON r.id = l.reviewed_by
         WHERE l.employee_id = ? AND l.status IN ('approved', 'pending')
         ORDER BY l.start_date DESC`,
        [req.user.id]
      );

      return res.json({ records: rows, monthlyLateSummary, approvedLeaves });
    }

    let query = `
      SELECT a.*, u.name AS employee_name, u.employee_code, m.name AS marked_by_name
      FROM attendance a
      JOIN users u ON u.id = a.employee_id
      JOIN users m ON m.id = a.marked_by
      WHERE 1=1
    `;
    const params = [];
    if (date) {
      query += ' AND a.date = ?';
      params.push(date);
    }
    if (employeeIdParam) {
      query += ' AND a.employee_id = ?';
      params.push(employeeIdParam);
    }
    query += ' ORDER BY a.date DESC, u.employee_code ASC LIMIT 200';

    const [rows] = await pool.execute(query, params);
    res.json({ records: rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/attendance/mark', requireAuth(pool), async (req, res) => {
  try {
    const {
      employeeId,
      date,
      status,
      entryTime,
      exitTime,
      lunchOut,
      lunchIn,
      teaOut,
      teaIn,
      gatePassOut,
      gatePassIn,
      gatePassReason,
      gatePassApprovedBy,
      overtimeFrom,
      overtimeTo,
      note = '',
    } = req.body || {};
    const targetDate = date ? String(date) : formatDateISO(new Date());
    const targetEmployeeId = employeeId ? Number(employeeId) : req.user.id;

    let targetEmployee = req.user;
    if (req.user.role !== 'hr') {
      if (targetEmployeeId !== req.user.id) {
        return res.status(403).json({ error: 'Employees can only mark their own attendance' });
      }
      if (status && !['present', 'half_day'].includes(status)) {
        return res.status(403).json({ error: 'Employees cannot mark themselves absent' });
      }
      const todayStr = formatDateISO(new Date());
      if (targetDate !== todayStr) {
        return res.status(403).json({ error: 'Employees can only mark attendance for today' });
      }
    } else {
      const [employees] = await pool.execute(
        "SELECT id, name, email, employee_code FROM users WHERE id = ? AND role = 'employee'",
        [targetEmployeeId]
      );
      if (employees.length === 0) {
        return res.status(404).json({ error: 'Employee not found' });
      }
      targetEmployee = employees[0];
    }

    const [existingRows] = await pool.execute(
      'SELECT * FROM attendance WHERE employee_id = ? AND date = ?',
      [targetEmployeeId, targetDate]
    );
    const existing = existingRows[0];

    if (
      req.user.role !== 'hr' &&
      existing &&
      existing.marked_by_role === 'hr' &&
      existing.status === 'absent'
    ) {
      return res.status(403).json({
        error: `Attendance for ${targetDate} was marked as "absent" by HR`,
      });
    }

    let finalStatus = status || existing?.status || 'present';
    if (!['present', 'absent', 'half_day'].includes(finalStatus)) {
      return res.status(400).json({ error: 'Status must be present, half_day, or absent' });
    }

    const pickTime = (incoming, fallback) => {
      if (incoming === undefined) return fallback || null;
      const trimmed = String(incoming || '').trim();
      return trimmed || null;
    };

    let finalEntryTime = pickTime(entryTime, existing?.entry_time);
    let finalExitTime = pickTime(exitTime, existing?.exit_time);

    if (req.user.role !== 'hr') {
      const now = new Date();
      const todayStr = formatDateISO(now);
      const isPast10AM = now.getHours() >= 10;
      const isPast630PM = now.getHours() > 18 || (now.getHours() === 18 && now.getMinutes() >= 30);
      const incomingEntry = entryTime !== undefined && String(entryTime || '').trim() !== '';
      const incomingExit = exitTime !== undefined && String(exitTime || '').trim() !== '';

      if (incomingEntry && existing?.entry_time && String(entryTime).trim() !== existing.entry_time) {
        return res.status(400).json({ error: 'Punch In is already recorded for today and cannot be changed.' });
      }
      if (incomingEntry && !existing?.entry_time && targetDate === todayStr && isPast10AM) {
        return res.status(400).json({
          error: 'Punch In window (09:00 AM – 10:00 AM) has closed. Please contact HR to add your Punch In time.',
        });
      }
      if (incomingExit && existing?.exit_time && String(exitTime).trim() !== existing.exit_time) {
        return res.status(400).json({ error: 'Punch Out is already recorded for today and cannot be changed.' });
      }
      if (incomingExit && !existing?.entry_time) {
        return res.status(400).json({
          error:
            'Punch Out is locked because your Punch In time is not recorded. Please contact HR to add your Punch In time first.',
        });
      }
      if (incomingExit && !existing?.exit_time && targetDate === todayStr && isPast630PM) {
        return res.status(400).json({
          error:
            'Punch Out window (05:30 PM – 06:30 PM) has closed. Please inform HR tomorrow to add your exit time.',
        });
      }
    }
    let finalLunchOut = pickTime(lunchOut, existing?.lunch_out);
    let finalLunchIn = pickTime(lunchIn, existing?.lunch_in);
    let finalTeaOut = pickTime(teaOut, existing?.tea_out);
    let finalTeaIn = pickTime(teaIn, existing?.tea_in);
    let finalGatePassOut = pickTime(gatePassOut, existing?.gate_pass_out);
    let finalGatePassIn = pickTime(gatePassIn, existing?.gate_pass_in);
    let finalGatePassReason =
      gatePassReason !== undefined
        ? String(gatePassReason || '').trim()
        : existing?.gate_pass_reason || '';
    let finalGatePassApprovedBy =
      gatePassApprovedBy !== undefined
        ? String(gatePassApprovedBy || '').trim()
        : existing?.gate_pass_approved_by || '';

    let lateMinutes = 0;
    let workedMinutes = null;
    let gatePassNoReturnAbsent = false;
    let finalOvertimeFrom =
      overtimeFrom !== undefined ? overtimeFrom || null : existing?.overtime_from || null;
    let finalOvertimeTo =
      overtimeTo !== undefined ? overtimeTo || null : existing?.overtime_to || null;
    let overtimeMinutes = Number(existing?.overtime_minutes || 0);

    if (finalStatus === 'absent' && req.user.role === 'hr') {
      finalEntryTime = null;
      finalExitTime = null;
      finalLunchOut = null;
      finalLunchIn = null;
      finalTeaOut = null;
      finalTeaIn = null;
      finalGatePassOut = null;
      finalGatePassIn = null;
      finalGatePassReason = '';
      finalGatePassApprovedBy = '';
      lateMinutes = 0;
      workedMinutes = null;
      finalOvertimeFrom = null;
      finalOvertimeTo = null;
      overtimeMinutes = 0;
    } else {
      const timeFields = [
        ['Lunch Out', finalLunchOut],
        ['Lunch In', finalLunchIn],
        ['Tea Out', finalTeaOut],
        ['Tea In', finalTeaIn],
        ['Gate Pass Out', finalGatePassOut],
        ['Gate Pass In', finalGatePassIn],
        ['Overtime From', finalOvertimeFrom],
        ['Overtime To', finalOvertimeTo],
      ];
      for (const [label, val] of timeFields) {
        if (val && parseTimeToMinutes(val) === null) {
          return res.status(400).json({ error: `Invalid ${label} time format (use HH:MM)` });
        }
      }

      if ((finalGatePassOut || finalGatePassIn) && !finalGatePassReason) {
        return res.status(400).json({ error: 'Gate pass reason is required when logging gate pass time' });
      }
      if ((finalGatePassOut || finalGatePassIn) && !finalGatePassApprovedBy) {
        return res.status(400).json({
          error: 'Approval by personal name is required for gate pass',
        });
      }

      if (req.user.role !== 'hr' && !finalEntryTime) {
        return res.status(400).json({ error: 'Entry time is required (e.g. 09:01)' });
      }

      if (finalEntryTime) {
        const entryMins = parseTimeToMinutes(finalEntryTime);
        if (entryMins === null) {
          return res.status(400).json({ error: 'Invalid entry time format (use HH:MM)' });
        }
        const shiftStartMins = parseTimeToMinutes(SHIFT_START_TIME) ?? 540;
        lateMinutes = Math.max(entryMins - shiftStartMins, 0);

        if (finalExitTime) {
          const exitMins = parseTimeToMinutes(finalExitTime);
          if (exitMins === null) {
            return res.status(400).json({ error: 'Invalid exit time format (use HH:MM)' });
          }
          if (exitMins <= entryMins) {
            return res.status(400).json({ error: 'Exit time must be after entry time' });
          }
          workedMinutes = exitMins - entryMins;
          const effectiveFullMinutes = workedMinutes + Math.min(lateMinutes, MONTHLY_LATE_LIMIT_MINUTES);
          if (effectiveFullMinutes >= FULL_DAY_MIN_MINUTES) {
            if (finalStatus === 'half_day' && req.user.role !== 'hr') {
              finalStatus = 'present';
            }
          } else if (workedMinutes > HALF_DAY_MAX_MINUTES) {
            // More than 4 hours and less than 8 hours 30 minutes -> Half Day
            finalStatus = 'half_day';
          } else {
            // Less than or equal to 4 hours without gate pass -> Absent
            finalStatus = finalGatePassOut && finalGatePassIn ? 'half_day' : 'absent';
          }
        }

        // Rule: If employee works < 4 hours and leaves on Gate Pass without returning -> Absent
        // (HR can still explicitly override status with a valid reason)
        if (finalGatePassOut && !finalGatePassIn && !(req.user.role === 'hr' && status)) {
          const gpOutMins = parseTimeToMinutes(finalGatePassOut);
          const effectiveWorked =
            workedMinutes !== null
              ? workedMinutes
              : gpOutMins !== null && gpOutMins >= entryMins
              ? gpOutMins - entryMins
              : null;
          if (effectiveWorked !== null && effectiveWorked < HALF_DAY_MAX_MINUTES) {
            finalStatus = 'absent';
            gatePassNoReturnAbsent = true;
          }
        }
      } else if (finalExitTime) {
        return res.status(400).json({ error: 'Please provide entry time before exit time' });
      }

      if (finalOvertimeFrom && finalOvertimeTo) {
        const otFromMins = parseTimeToMinutes(finalOvertimeFrom);
        const otToMins = parseTimeToMinutes(finalOvertimeTo);
        if (otToMins <= otFromMins) {
          return res.status(400).json({ error: 'Overtime To time must be after Overtime From time' });
        }
        overtimeMinutes = Math.floor((otToMins - otFromMins) / 30) * 30;
      } else if (overtimeFrom !== undefined && overtimeTo !== undefined && !finalOvertimeFrom && !finalOvertimeTo) {
        overtimeMinutes = 0;
      }
    }

    const effectiveMarkerRole =
      existing?.marked_by_role === 'hr' && req.user.role !== 'hr' ? 'hr' : req.user.role;
    const effectiveMarkerId =
      existing?.marked_by_role === 'hr' && req.user.role !== 'hr'
        ? existing.marked_by
        : req.user.id;

    const [upsertRes] = await pool.execute(
      `INSERT INTO attendance
        (employee_id, date, status, entry_time, exit_time, lunch_out, lunch_in, tea_out, tea_in,
         gate_pass_out, gate_pass_in, gate_pass_reason, gate_pass_approved_by,
         late_minutes, worked_minutes, overtime_from, overtime_to, overtime_minutes,
         marked_by, marked_by_role, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         status = VALUES(status),
         entry_time = VALUES(entry_time),
         exit_time = VALUES(exit_time),
         lunch_out = VALUES(lunch_out),
         lunch_in = VALUES(lunch_in),
         tea_out = VALUES(tea_out),
         tea_in = VALUES(tea_in),
         gate_pass_out = VALUES(gate_pass_out),
         gate_pass_in = VALUES(gate_pass_in),
         gate_pass_reason = VALUES(gate_pass_reason),
         gate_pass_approved_by = VALUES(gate_pass_approved_by),
         late_minutes = VALUES(late_minutes),
         worked_minutes = VALUES(worked_minutes),
         overtime_from = VALUES(overtime_from),
         overtime_to = VALUES(overtime_to),
         overtime_minutes = VALUES(overtime_minutes),
         marked_by = VALUES(marked_by),
         marked_by_role = VALUES(marked_by_role),
         note = VALUES(note),
         updated_at = CURRENT_TIMESTAMP`,
      [
        targetEmployeeId,
        targetDate,
        finalStatus,
        finalEntryTime,
        finalExitTime,
        finalLunchOut,
        finalLunchIn,
        finalTeaOut,
        finalTeaIn,
        finalGatePassOut,
        finalGatePassIn,
        finalGatePassReason,
        finalGatePassApprovedBy,
        lateMinutes,
        workedMinutes,
        finalOvertimeFrom,
        finalOvertimeTo,
        overtimeMinutes,
        effectiveMarkerId,
        effectiveMarkerRole,
        String(note || existing?.note || '').trim(),
      ]
    );

    const [records] = await pool.execute(
      `SELECT a.*, u.name AS employee_name, u.employee_code
       FROM attendance a
       JOIN users u ON u.id = a.employee_id
       WHERE a.employee_id = ? AND a.date = ?`,
      [targetEmployeeId, targetDate]
    );
    const savedRecord = records[0];
    const attendanceId = savedRecord?.id || upsertRes.insertId || null;

    const monthlyLateSummary = await getMonthlyLateSummary(pool, targetEmployeeId, targetDate);

    // Notify HR when an employee or supervisor logs a late entry or exits with a half day
    if (req.user.role !== 'hr') {
      const entryChanged = entryTime && entryTime !== existing?.entry_time;
      const exitChanged = exitTime && exitTime !== existing?.exit_time;

      if (entryChanged && lateMinutes > 0) {
        const exceeded = monthlyLateSummary.exceeded > 0;
        const notifType = exceeded ? 'late_limit_exceeded' : 'late_entry';
        const title = exceeded
          ? `Late Limit Exceeded: ${targetEmployee.name} (+${lateMinutes}m)`
          : `Late Entry: ${targetEmployee.name} (+${lateMinutes} min)`;
        const message = exceeded
          ? `${targetEmployee.name} arrived at ${finalEntryTime} (${lateMinutes} min late) on ${targetDate}. Marked down ${lateMinutes} min. Monthly 30-min allowance exceeded (${monthlyLateSummary.used}/${MONTHLY_LATE_LIMIT_MINUTES} min used).`
          : `${targetEmployee.name} arrived at ${finalEntryTime} (${lateMinutes} min late) on ${targetDate}. Marked down ${lateMinutes} min. Monthly late used: ${monthlyLateSummary.used}/${MONTHLY_LATE_LIMIT_MINUTES} min (${monthlyLateSummary.remaining} min remaining).`;

        await pool.execute(
          `INSERT INTO notifications
            (recipient_role, employee_id, attendance_id, type, title, message, late_minutes, monthly_late_total)
           VALUES ('hr', ?, ?, ?, ?, ?, ?, ?)`,
          [
            targetEmployeeId,
            attendanceId,
            notifType,
            title,
            message,
            lateMinutes,
            monthlyLateSummary.used,
          ]
        );
      }

      if (exitChanged && finalStatus === 'half_day') {
        const title = `Half Day Marked: ${targetEmployee.name}`;
        const message = `${targetEmployee.name} exited at ${finalExitTime} after working ${formatDuration(workedMinutes)} (> 4h & < 8h 30m) on ${targetDate}. Attendance marked as Half Day.`;
        await pool.execute(
          `INSERT INTO notifications
            (recipient_role, employee_id, attendance_id, type, title, message, late_minutes, monthly_late_total)
           VALUES ('hr', ?, ?, 'half_day_exit', ?, ?, ?, ?)`,
          [
            targetEmployeeId,
            attendanceId,
            title,
            message,
            lateMinutes,
            monthlyLateSummary.used,
          ]
        );
      }

      const gatePassChanged =
        gatePassOut &&
        (gatePassOut !== existing?.gate_pass_out || gatePassReason !== existing?.gate_pass_reason);
      if (gatePassNoReturnAbsent) {
        const title = `Absent Marked (Gate Pass No-Return): ${targetEmployee.name}`;
        const message = `${targetEmployee.name} worked < 4 hrs and did not return from gate pass (${finalGatePassOut}) on ${targetDate}. Reason: "${finalGatePassReason}" · Approved by: ${finalGatePassApprovedBy}. Marked as Absent.`;
        await pool.execute(
          `INSERT INTO notifications
            (recipient_role, employee_id, attendance_id, type, title, message, late_minutes, monthly_late_total)
           VALUES ('hr', ?, ?, 'info', ?, ?, ?, ?)`,
          [
            targetEmployeeId,
            attendanceId,
            title,
            message,
            lateMinutes,
            monthlyLateSummary.used,
          ]
        );
      } else if (gatePassChanged) {
        const title = `Gate Pass: ${targetEmployee.name} (${finalGatePassOut})`;
        const message = `${targetEmployee.name} logged a gate pass at ${finalGatePassOut}${finalGatePassIn ? ` – ${finalGatePassIn}` : ''} on ${targetDate}. Reason: "${finalGatePassReason}" · Approved by: ${finalGatePassApprovedBy}.`;
        await pool.execute(
          `INSERT INTO notifications
            (recipient_role, employee_id, attendance_id, type, title, message, late_minutes, monthly_late_total)
           VALUES ('hr', ?, ?, 'info', ?, ?, ?, ?)`,
          [
            targetEmployeeId,
            attendanceId,
            title,
            message,
            lateMinutes,
            monthlyLateSummary.used,
          ]
        );
      }
    }

    const todayStr = formatDateISO(new Date());
    if (finalStatus !== 'absent') {
      const missingIn = !finalEntryTime;
      const missingOut = !finalExitTime && targetDate < todayStr;
      if (missingIn || missingOut) {
        await notifyMissingPunch(pool, {
          employeeId: targetEmployeeId,
          employeeName: targetEmployee.name,
          employeeCode: targetEmployee.employee_code,
          reportingTo: targetEmployee.reporting_to,
          date: targetDate,
          attendanceId,
          missingIn,
          missingOut,
        });
      }
    }

    broadcastToHR({
      type: 'attendance_updated',
      employeeId: targetEmployeeId,
      employeeName: targetEmployee.name,
      status: finalStatus,
      date: targetDate,
    });

    res.json({ record: savedRecord, monthlyLateSummary });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/attendance/bulk', requireAuth(pool), requireHR, async (req, res) => {
  const { date, entries } = req.body || {};
  const targetDate = date ? String(date) : formatDateISO(new Date());
  if (!Array.isArray(entries) || entries.length === 0) {
    return res.status(400).json({ error: 'entries array is required' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const item of entries) {
      if (!item.employeeId || !['present', 'absent', 'half_day'].includes(item.status)) {
        throw new Error('Invalid entry in bulk attendance payload');
      }
      const entryTime = item.status === 'absent' ? null : item.entryTime || null;
      const exitTime = item.status === 'absent' ? null : item.exitTime || null;
      const shiftStartMins = parseTimeToMinutes(SHIFT_START_TIME) ?? 540;
      const entryMins = parseTimeToMinutes(entryTime);
      const exitMins = parseTimeToMinutes(exitTime);
      const lateMinutes = entryMins !== null ? Math.max(entryMins - shiftStartMins, 0) : 0;
      const workedMinutes =
        entryMins !== null && exitMins !== null && exitMins > entryMins
          ? exitMins - entryMins
          : null;

      await conn.execute(
        `INSERT INTO attendance
          (employee_id, date, status, entry_time, exit_time, late_minutes, worked_minutes, marked_by, marked_by_role, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'hr', ?)
         ON DUPLICATE KEY UPDATE
           status = VALUES(status),
           entry_time = COALESCE(VALUES(entry_time), entry_time),
           exit_time = COALESCE(VALUES(exit_time), exit_time),
           late_minutes = COALESCE(VALUES(late_minutes), late_minutes),
           worked_minutes = COALESCE(VALUES(worked_minutes), worked_minutes),
           marked_by = VALUES(marked_by),
           marked_by_role = 'hr',
           note = VALUES(note),
           updated_at = CURRENT_TIMESTAMP`,
        [
          Number(item.employeeId),
          targetDate,
          item.status,
          entryTime,
          exitTime,
          lateMinutes,
          workedMinutes,
          req.user.id,
          String(item.note || ''),
        ]
      );
    }
    await conn.commit();
    res.json({ updated: entries.length, date: targetDate });
  } catch (err) {
    await conn.rollback();
    res.status(400).json({ error: err.message });
  } finally {
    conn.release();
  }
});

// -------------------- Live SSE Stream (HR) --------------------
app.get('/api/events/stream', (req, res) => {
  const token = req.query.token ? String(req.query.token) : '';
  const decoded = verifyToken(token);
  if (!decoded || decoded.role !== 'hr') {
    return res.status(401).json({ error: 'HR token required' });
  }
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`data: ${JSON.stringify({ type: 'connected' })}\n\n`);
  sseClients.add(res);
  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
    }
  }, 25000);
  req.on('close', () => {
    clearInterval(keepAlive);
    sseClients.delete(res);
  });
});

// -------------------- Attendance Export (HR) --------------------
app.get('/api/attendance/export', requireAuth(pool), requireHR, async (req, res) => {
  try {
    const month = req.query.month ? String(req.query.month) : formatDateISO(new Date()).slice(0, 7);
    const department = req.query.department ? String(req.query.department).trim() : '';
    const format = req.query.format === 'json' ? 'json' : 'csv';

    let query = `
      SELECT u.employee_code, u.name, u.department, u.designation,
        a.date, a.status, a.entry_time, a.exit_time, a.late_minutes, a.worked_minutes,
        a.gate_pass_out, a.gate_pass_in, a.gate_pass_reason, a.gate_pass_approved_by, a.note
      FROM attendance a
      JOIN users u ON u.id = a.employee_id
      WHERE u.role = 'employee' AND DATE_FORMAT(a.date, '%Y-%m') = ?
    `;
    const params = [month];
    if (department && department !== 'all') {
      query += ' AND u.department = ?';
      params.push(department);
    }
    query += ' ORDER BY a.date DESC, u.employee_code ASC';

    const [rows] = await pool.execute(query, params);
    if (format === 'json') {
      return res.json({ month, department: department || 'All', rows });
    }

    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = [
      'Employee Code',
      'Name',
      'Department',
      'Date',
      'Status',
      'Entry Time',
      'Exit Time',
      'Late (min)',
      'Worked (min)',
      'Gate Pass Out',
      'Gate Pass In',
      'Gate Pass Reason',
      'Approved By',
      'Note',
    ];
    const csvLines = [headers.map(esc).join(',')];
    for (const r of rows) {
      csvLines.push(
        [
          r.employee_code,
          r.name,
          r.department,
          r.date,
          r.status,
          r.entry_time || '',
          r.exit_time || '',
          r.late_minutes ?? 0,
          r.worked_minutes ?? '',
          r.gate_pass_out || '',
          r.gate_pass_in || '',
          r.gate_pass_reason || '',
          r.gate_pass_approved_by || '',
          r.note || '',
        ]
          .map(esc)
          .join(',')
      );
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="attendance-${month}${department && department !== 'all' ? `-${department}` : ''}.csv"`
    );
    res.send(csvLines.join('\r\n'));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

async function notifyMissingPunch(
  pool,
  { employeeId, employeeName, employeeCode, reportingTo, date, attendanceId, missingIn, missingOut }
) {
  if (!missingIn && !missingOut) return;
  const label =
    missingIn && missingOut
      ? 'Missing Punch In & Punch Out'
      : missingIn
        ? 'Missing Punch In'
        : 'Missing Punch Out';
  const title = `${label}: ${employeeName} (${employeeCode || 'EMP'}) on ${date}`;
  const message =
    missingIn && !missingOut
      ? `${employeeName} (${employeeCode || 'EMP'}) forgot to Punch In between 09:00 AM – 10:00 AM on ${date}. HR can manually add the entry time in Attendance.`
      : !missingIn && missingOut
        ? `${employeeName} (${employeeCode || 'EMP'}) did not Punch Out between 05:30 PM – 06:30 PM on ${date}. HR can manually add the exit time.`
        : `${employeeName} (${employeeCode || 'EMP'}) did not record Punch In or Punch Out on ${date}.`;

  // Notify HR (deduplicated per title)
  const [hrDup] = await pool.execute(
    "SELECT id FROM notifications WHERE recipient_role = 'hr' AND employee_id = ? AND title = ? LIMIT 1",
    [employeeId, title]
  );
  if (hrDup.length === 0) {
    await pool.execute(
      `INSERT INTO notifications
        (recipient_role, recipient_user_id, employee_id, attendance_id, type, title, message, is_read)
       VALUES ('hr', NULL, ?, ?, 'info', ?, ?, 0)`,
      [employeeId, attendanceId || null, title, message]
    );
  }

  // Notify assigned Team Leader (deduplicated per recipient_user_id & title)
  if (reportingTo) {
    const [tlDup] = await pool.execute(
      "SELECT id FROM notifications WHERE recipient_role = 'employee' AND recipient_user_id = ? AND employee_id = ? AND title = ? LIMIT 1",
      [reportingTo, employeeId, title]
    );
    if (tlDup.length === 0) {
      await pool.execute(
        `INSERT INTO notifications
          (recipient_role, recipient_user_id, employee_id, attendance_id, type, title, message, is_read)
         VALUES ('employee', ?, ?, ?, 'info', ?, ?, 0)`,
        [reportingTo, employeeId, attendanceId || null, title, message]
      );
    }
  }
}

async function syncMissingPunchNotifications(pool) {
  // Rule 1: After 10:00 AM today, notify HR & TL for active employees who forgot to Punch In (09:00 - 10:00 AM)
  const now = new Date();
  if (now.getHours() >= 10 && now.getDay() !== 0) {
    const todayStr = formatDateISO(now);
    const [missedToday] = await pool.query(
      `SELECT u.id AS employee_id, u.name AS employee_name, u.employee_code, u.reporting_to,
              a.id AS attendance_id
       FROM users u
       LEFT JOIN attendance a ON a.employee_id = u.id AND a.date = CURDATE()
       WHERE u.role = 'employee'
         AND COALESCE(u.employment_status, 'active') = 'active'
         AND (a.id IS NULL OR (a.status != 'absent' AND (a.entry_time IS NULL OR a.entry_time = '')))
         AND NOT EXISTS (
           SELECT 1 FROM leave_requests l
           WHERE l.employee_id = u.id AND l.status = 'approved'
             AND l.start_date <= CURDATE() AND l.end_date >= CURDATE()
         )
       LIMIT 50`
    );
    for (const emp of missedToday) {
      await notifyMissingPunch(pool, {
        employeeId: emp.employee_id,
        employeeName: emp.employee_name,
        employeeCode: emp.employee_code,
        reportingTo: emp.reporting_to,
        date: todayStr,
        attendanceId: emp.attendance_id || null,
        missingIn: true,
        missingOut: false,
      });
    }
  }

  // Punch Out Rule: After 06:30 PM today, notify HR & TL for active employees who punched in but did not Punch Out (05:30 - 06:30 PM)
  if ((now.getHours() > 18 || (now.getHours() === 18 && now.getMinutes() >= 30)) && now.getDay() !== 0) {
    const todayStr = formatDateISO(now);
    const [missedOutToday] = await pool.query(
      `SELECT u.id AS employee_id, u.name AS employee_name, u.employee_code, u.reporting_to,
              a.id AS attendance_id
       FROM attendance a
       JOIN users u ON u.id = a.employee_id
       WHERE u.role = 'employee'
         AND COALESCE(u.employment_status, 'active') = 'active'
         AND a.date = CURDATE()
         AND a.status IN ('present', 'half_day')
         AND a.entry_time IS NOT NULL AND a.entry_time != ''
         AND (a.exit_time IS NULL OR a.exit_time = '')
       LIMIT 50`
    );
    for (const emp of missedOutToday) {
      await notifyMissingPunch(pool, {
        employeeId: emp.employee_id,
        employeeName: emp.employee_name,
        employeeCode: emp.employee_code,
        reportingTo: emp.reporting_to,
        date: todayStr,
        attendanceId: emp.attendance_id,
        missingIn: false,
        missingOut: true,
      });
    }
  }

  // Past 14 days: notify HR & TL for records missing Punch In or Punch Out
  const [rows] = await pool.query(
    `SELECT a.id AS attendance_id, a.employee_id, a.date, a.entry_time, a.exit_time,
            u.name AS employee_name, u.employee_code, u.reporting_to
     FROM attendance a
     JOIN users u ON u.id = a.employee_id
     WHERE u.role = 'employee'
       AND a.status IN ('present', 'half_day')
       AND a.date < CURDATE()
       AND a.date >= DATE_SUB(CURDATE(), INTERVAL 14 DAY)
       AND (a.entry_time IS NULL OR a.entry_time = '' OR a.exit_time IS NULL OR a.exit_time = '')
     ORDER BY a.date DESC
     LIMIT 30`
  );
  for (const r of rows) {
    await notifyMissingPunch(pool, {
      employeeId: r.employee_id,
      employeeName: r.employee_name,
      employeeCode: r.employee_code,
      reportingTo: r.reporting_to,
      date: formatDateISO(new Date(r.date)),
      attendanceId: r.attendance_id,
      missingIn: !r.entry_time,
      missingOut: !r.exit_time,
    });
  }
}

// -------------------- Notifications (HR & Team Leaders) --------------------
app.get('/api/notifications', requireAuth(pool), async (req, res) => {
  try {
    const isHR = req.user.role === 'hr';
    const isTL = req.user.role === 'employee' && Boolean(req.user.is_team_leader);
    if (!isHR && !isTL) {
      return res.status(403).json({ error: 'HR or Team Leader access required' });
    }

    await syncMissingPunchNotifications(pool);

    if (isHR) {
      const [notifications] = await pool.query(
        `SELECT n.*, u.name AS employee_name, u.employee_code
         FROM notifications n
         JOIN users u ON u.id = n.employee_id
         WHERE n.recipient_role = 'hr'
         ORDER BY n.is_read ASC, n.created_at DESC
         LIMIT 50`
      );
      const [[{ unreadCount }]] = await pool.query(
        "SELECT COUNT(*) AS unreadCount FROM notifications WHERE recipient_role = 'hr' AND is_read = 0"
      );
      return res.json({ notifications, unreadCount: Number(unreadCount || 0) });
    }

    const [notifications] = await pool.execute(
      `SELECT n.*, u.name AS employee_name, u.employee_code
       FROM notifications n
       JOIN users u ON u.id = n.employee_id
       WHERE n.recipient_role = 'employee' AND n.recipient_user_id = ?
       ORDER BY n.is_read ASC, n.created_at DESC
       LIMIT 50`,
      [req.user.id]
    );
    const [[{ unreadCount }]] = await pool.execute(
      "SELECT COUNT(*) AS unreadCount FROM notifications WHERE recipient_role = 'employee' AND recipient_user_id = ? AND is_read = 0",
      [req.user.id]
    );
    res.json({ notifications, unreadCount: Number(unreadCount || 0) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/notifications/read-all', requireAuth(pool), async (req, res) => {
  try {
    const isHR = req.user.role === 'hr';
    const isTL = req.user.role === 'employee' && Boolean(req.user.is_team_leader);
    if (!isHR && !isTL) {
      return res.status(403).json({ error: 'HR or Team Leader access required' });
    }
    if (isHR) {
      await pool.query("UPDATE notifications SET is_read = 1 WHERE recipient_role = 'hr'");
    } else {
      await pool.execute(
        "UPDATE notifications SET is_read = 1 WHERE recipient_role = 'employee' AND recipient_user_id = ?",
        [req.user.id]
      );
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/notifications/:id/read', requireAuth(pool), async (req, res) => {
  try {
    const isHR = req.user.role === 'hr';
    const isTL = req.user.role === 'employee' && Boolean(req.user.is_team_leader);
    if (!isHR && !isTL) {
      return res.status(403).json({ error: 'HR or Team Leader access required' });
    }
    if (isHR) {
      await pool.execute("UPDATE notifications SET is_read = 1 WHERE id = ? AND recipient_role = 'hr'", [
        Number(req.params.id),
      ]);
    } else {
      await pool.execute(
        "UPDATE notifications SET is_read = 1 WHERE id = ? AND recipient_role = 'employee' AND recipient_user_id = ?",
        [Number(req.params.id), req.user.id]
      );
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------- Leave Requests --------------------
app.get('/api/leaves', requireAuth(pool), async (req, res) => {
  try {
    const scope = String(req.query.scope || '').toLowerCase();
    const statusFilter = req.query.status ? String(req.query.status) : null;
    let query = `
      SELECT l.*,
        e.name AS employee_name,
        e.employee_code AS employee_code,
        e.email AS employee_email,
        tl.name AS team_leader_name,
        tl.employee_code AS team_leader_code,
        r.name AS reviewed_by_name
      FROM leave_requests l
      JOIN users e ON e.id = l.employee_id
      LEFT JOIN users tl ON tl.id = l.team_leader_id
      LEFT JOIN users r ON r.id = l.reviewed_by
      WHERE 1=1
    `;
    const params = [];

    if (req.user.role === 'hr') {
      // HR sees all leaves
    } else if (scope === 'team') {
      if (!req.user.is_team_leader) {
        return res.status(403).json({ error: 'Team Leader access required for team leave requests' });
      }
      query += ' AND l.team_leader_id = ?';
      params.push(req.user.id);
    } else {
      query += ' AND l.employee_id = ?';
      params.push(req.user.id);
    }
    if (statusFilter && ['pending', 'approved', 'rejected'].includes(statusFilter)) {
      query += ' AND l.status = ?';
      params.push(statusFilter);
    }
    query += " ORDER BY CASE WHEN l.status = 'pending' THEN 0 ELSE 1 END, l.created_at DESC";

    const [leaves] = await pool.execute(query, params);
    res.json({ leaves });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/leaves', requireAuth(pool), async (req, res) => {
  try {
    const { startDate, endDate, reason, leaveType = 'casual' } = req.body || {};
    if (!startDate || !endDate || !reason || !String(reason).trim()) {
      return res.status(400).json({ error: 'Start date, end date, and reason are required' });
    }
    if (String(endDate) < String(startDate)) {
      return res.status(400).json({ error: 'End date cannot be before start date' });
    }
    const cleanType = ['casual', 'sick', 'earned'].includes(leaveType) ? leaveType : 'casual';

    const [empRows] = await pool.execute('SELECT reporting_to FROM users WHERE id = ?', [req.user.id]);
    const teamLeaderId = empRows[0]?.reporting_to || null;

    const [info] = await pool.execute(
      `INSERT INTO leave_requests (employee_id, team_leader_id, start_date, end_date, leave_type, reason, status, hr_notified)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', 0)`,
      [req.user.id, teamLeaderId, String(startDate), String(endDate), cleanType, String(reason).trim()]
    );

    const [leaves] = await pool.execute(
      `SELECT l.*, e.name AS employee_name, e.employee_code AS employee_code,
              tl.name AS team_leader_name, tl.employee_code AS team_leader_code
       FROM leave_requests l
       JOIN users e ON e.id = l.employee_id
       LEFT JOIN users tl ON tl.id = l.team_leader_id
       WHERE l.id = ?`,
      [info.insertId]
    );

    // Notify HR immediately only if no Team Leader is assigned; otherwise HR is notified after TL decision.
    if (!teamLeaderId) {
      broadcastToHR({ type: 'leave_applied', employeeName: req.user.name });
    }
    res.status(201).json({ leave: leaves[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/leaves/:id/review', requireAuth(pool), async (req, res) => {
  try {
    const leaveId = Number(req.params.id);
    const { status, reviewNote = '' } = req.body || {};
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Review status must be approved or rejected' });
    }

    const [existingRows] = await pool.execute(
      `SELECT l.*, e.name AS employee_name, e.employee_code
       FROM leave_requests l
       JOIN users e ON e.id = l.employee_id
       WHERE l.id = ?`,
      [leaveId]
    );
    if (existingRows.length === 0) {
      return res.status(404).json({ error: 'Leave request not found' });
    }
    const leave = existingRows[0];

    if (leave.team_leader_id) {
      if (
        req.user.role !== 'employee' ||
        !req.user.is_team_leader ||
        Number(leave.team_leader_id) !== Number(req.user.id)
      ) {
        return res.status(403).json({
          error: 'Only the assigned Team Leader can approve or reject this leave request',
        });
      }
    } else if (req.user.role !== 'hr') {
      return res.status(403).json({ error: 'HR access required for this action' });
    }

    if (leave.status !== 'pending') {
      return res.status(409).json({ error: 'Leave request has already been decided' });
    }

    const cleanNote = String(reviewNote || '').trim().slice(0, 255);
    const [upd] = await pool.execute(
      `UPDATE leave_requests
       SET status = ?, reviewed_by = ?, review_note = ?, reviewed_at = CURRENT_TIMESTAMP, hr_notified = ?
       WHERE id = ? AND status = 'pending'`,
      [status, req.user.id, cleanNote, leave.team_leader_id ? 1 : 0, leaveId]
    );
    if (upd.affectedRows === 0) {
      return res.status(409).json({ error: 'Leave request has already been decided' });
    }

    if (leave.team_leader_id) {
      const decisionLabel = status === 'approved' ? 'Approved' : 'Rejected';
      const notifTitle = `Leave ${decisionLabel}: ${leave.employee_name} (${leave.employee_code || 'EMP'})`;
      const notifMessage =
        `Team Leader ${req.user.name} (${req.user.employee_code || 'TL'}) ${status} ${leave.leave_type} leave for ${leave.employee_name} (${formatDateISO(new Date(leave.start_date))} to ${formatDateISO(new Date(leave.end_date))}).` +
        (cleanNote ? ` Note: ${cleanNote}` : '');

      await pool.execute(
        `INSERT INTO notifications
          (recipient_role, employee_id, type, title, message, late_minutes, monthly_late_total, is_read)
         VALUES ('hr', ?, 'info', ?, ?, 0, 0, 0)`,
        [leave.employee_id, notifTitle, notifMessage]
      );
      broadcastToHR({ type: 'leave_decided', status, employeeName: leave.employee_name });
    }

    const [updatedRows] = await pool.execute(
      `SELECT l.*, e.name AS employee_name, e.employee_code AS employee_code,
              tl.name AS team_leader_name, tl.employee_code AS team_leader_code,
              r.name AS reviewed_by_name
       FROM leave_requests l
       JOIN users e ON e.id = l.employee_id
       LEFT JOIN users tl ON tl.id = l.team_leader_id
       LEFT JOIN users r ON r.id = l.reviewed_by
       WHERE l.id = ?`,
      [leaveId]
    );

    res.json({ leave: updatedRows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------- Attendance Corrections --------------------
app.get('/api/attendance-corrections', requireAuth(pool), async (req, res) => {
  try {
    const scope = String(req.query.scope || '').toLowerCase();
    const statusFilter = req.query.status ? String(req.query.status) : null;
    if (req.user.role !== 'hr') {
      if (scope === 'team') {
        if (!req.user.is_team_leader) {
          return res.status(403).json({ error: 'Team Leader access required for team corrections' });
        }
        let teamQuery = `
          SELECT c.*, e.name AS employee_name, e.employee_code, e.department,
                 tl.name AS team_leader_name, tl.employee_code AS team_leader_code,
                 r.name AS reviewed_by_name
          FROM attendance_corrections c
          JOIN users e ON e.id = c.employee_id
          LEFT JOIN users tl ON tl.id = c.team_leader_id
          LEFT JOIN users r ON r.id = c.reviewed_by
          WHERE c.team_leader_id = ?
        `;
        const teamParams = [req.user.id];
        if (statusFilter && ['pending', 'approved', 'rejected'].includes(statusFilter)) {
          teamQuery += ' AND c.status = ?';
          teamParams.push(statusFilter);
        }
        teamQuery += ' ORDER BY c.created_at DESC LIMIT 200';
        const [rows] = await pool.execute(teamQuery, teamParams);
        return res.json({ corrections: rows });
      }

      const [rows] = await pool.execute(
        `SELECT c.*, e.name AS employee_name, e.employee_code,
                tl.name AS team_leader_name, tl.employee_code AS team_leader_code,
                r.name AS reviewed_by_name
         FROM attendance_corrections c
         JOIN users e ON e.id = c.employee_id
         LEFT JOIN users tl ON tl.id = c.team_leader_id
         LEFT JOIN users r ON r.id = c.reviewed_by
         WHERE c.employee_id = ?
         ORDER BY c.created_at DESC`,
        [req.user.id]
      );
      return res.json({ corrections: rows });
    }

    let query = `
      SELECT c.*, e.name AS employee_name, e.employee_code, e.department,
             tl.name AS team_leader_name, tl.employee_code AS team_leader_code,
             r.name AS reviewed_by_name
      FROM attendance_corrections c
      JOIN users e ON e.id = c.employee_id
      LEFT JOIN users tl ON tl.id = c.team_leader_id
      LEFT JOIN users r ON r.id = c.reviewed_by
      WHERE 1=1
    `;
    const params = [];
    if (statusFilter && ['pending', 'approved', 'rejected'].includes(statusFilter)) {
      query += ' AND c.status = ?';
      params.push(statusFilter);
    }
    query += ' ORDER BY c.created_at DESC LIMIT 200';
    const [rows] = await pool.execute(query, params);
    res.json({ corrections: rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/attendance-corrections', requireAuth(pool), async (req, res) => {
  try {
    const {
      date,
      issueType = 'Missing Punch',
      requestedEntry = null,
      requestedExit = null,
      reason = '',
    } = req.body || {};

    if (!date || !String(reason).trim()) {
      return res.status(400).json({ error: 'Date and reason are required' });
    }

    const cleanEntry = requestedEntry ? String(requestedEntry).slice(0, 5) : null;
    const cleanExit = requestedExit ? String(requestedExit).slice(0, 5) : null;

    const [empRows] = await pool.execute('SELECT reporting_to FROM users WHERE id = ?', [req.user.id]);
    const teamLeaderId = empRows[0]?.reporting_to || null;

    const [info] = await pool.execute(
      `INSERT INTO attendance_corrections
        (employee_id, team_leader_id, date, issue_type, requested_entry, requested_exit, reason, status, hr_notified)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 0)`,
      [req.user.id, teamLeaderId, String(date), String(issueType), cleanEntry, cleanExit, String(reason).trim()]
    );

    // Notify HR immediately only if no Team Leader is assigned; otherwise HR is notified after TL decision.
    if (!teamLeaderId) {
      await pool.execute(
        `INSERT INTO notifications
          (recipient_role, employee_id, type, title, message, late_minutes, monthly_late_total, is_read)
         VALUES ('hr', ?, 'info', ?, ?, 0, 0, 0)`,
        [
          req.user.id,
          `Attendance Correction Request: ${req.user.name} (${req.user.employee_code || 'EMP'})`,
          `${req.user.name} requested a correction for ${date} (${issueType}): ${String(reason).trim()}`,
        ]
      );
      broadcastToHR({ type: 'attendance_updated', employeeName: req.user.name });
    }

    const [rows] = await pool.execute(
      `SELECT c.*, e.name AS employee_name, e.employee_code,
              tl.name AS team_leader_name, tl.employee_code AS team_leader_code
       FROM attendance_corrections c
       JOIN users e ON e.id = c.employee_id
       LEFT JOIN users tl ON tl.id = c.team_leader_id
       WHERE c.id = ?`,
      [info.insertId]
    );

    res.status(201).json({ correction: rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/attendance-corrections/:id/review', requireAuth(pool), async (req, res) => {
  try {
    const corrId = Number(req.params.id);
    const { status, reviewNote = '' } = req.body || {};
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Review status must be approved or rejected' });
    }

    const [existing] = await pool.execute(
      `SELECT c.*, e.name AS employee_name, e.employee_code
       FROM attendance_corrections c
       JOIN users e ON e.id = c.employee_id
       WHERE c.id = ?`,
      [corrId]
    );
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Attendance correction request not found' });
    }
    const corr = existing[0];

    if (corr.team_leader_id) {
      if (
        req.user.role !== 'employee' ||
        !req.user.is_team_leader ||
        Number(corr.team_leader_id) !== Number(req.user.id)
      ) {
        return res.status(403).json({
          error: 'Only the assigned Team Leader can approve or reject this correction request',
        });
      }
    } else if (req.user.role !== 'hr') {
      return res.status(403).json({ error: 'HR access required for this action' });
    }

    if (corr.status !== 'pending') {
      return res.status(409).json({ error: 'Attendance correction request has already been decided' });
    }

    const cleanNote = String(reviewNote || '').trim().slice(0, 255);
    const [upd] = await pool.execute(
      `UPDATE attendance_corrections
       SET status = ?, reviewed_by = ?, review_note = ?, reviewed_at = CURRENT_TIMESTAMP, hr_notified = ?
       WHERE id = ? AND status = 'pending'`,
      [status, req.user.id, cleanNote, corr.team_leader_id ? 1 : 0, corrId]
    );
    if (upd.affectedRows === 0) {
      return res.status(409).json({ error: 'Attendance correction request has already been decided' });
    }

    if (status === 'approved') {
      const [attRows] = await pool.execute(
        'SELECT * FROM attendance WHERE employee_id = ? AND date = ? LIMIT 1',
        [corr.employee_id, corr.date]
      );
      const prev = attRows[0] || null;
      const finalEntry = corr.requested_entry || prev?.entry_time || null;
      const finalExit = corr.requested_exit || prev?.exit_time || null;

      const shiftStartMins = parseTimeToMinutes(SHIFT_START_TIME) ?? 540;
      const entryMins = parseTimeToMinutes(finalEntry);
      const exitMins = parseTimeToMinutes(finalExit);
      const lateMinutes = entryMins !== null && entryMins > shiftStartMins ? entryMins - shiftStartMins : 0;
      const workedMinutes =
        entryMins !== null && exitMins !== null && exitMins >= entryMins ? exitMins - entryMins : prev?.worked_minutes ?? null;
      let attStatus = 'present';
      if (workedMinutes !== null) {
        const effectiveFull = workedMinutes + Math.min(lateMinutes, MONTHLY_LATE_LIMIT_MINUTES);
        if (effectiveFull >= FULL_DAY_MIN_MINUTES) {
          attStatus = 'present';
        } else if (workedMinutes > HALF_DAY_MAX_MINUTES) {
          attStatus = 'half_day';
        } else {
          attStatus = prev?.gate_pass_out && prev?.gate_pass_in ? 'half_day' : 'absent';
        }
      }
      const noteText = `Correction approved (${corr.issue_type}): ${corr.reason}`.slice(0, 250);
      const markerRole = req.user.role === 'hr' ? 'hr' : 'employee';

      await pool.execute(
        `INSERT INTO attendance
          (employee_id, date, status, entry_time, exit_time, late_minutes, worked_minutes, marked_by, marked_by_role, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           status = VALUES(status),
           entry_time = VALUES(entry_time),
           exit_time = VALUES(exit_time),
           late_minutes = VALUES(late_minutes),
           worked_minutes = VALUES(worked_minutes),
           marked_by = VALUES(marked_by),
           marked_by_role = VALUES(marked_by_role),
           note = VALUES(note)`,
        [
          corr.employee_id,
          corr.date,
          attStatus,
          finalEntry,
          finalExit,
          lateMinutes,
          workedMinutes,
          req.user.id,
          markerRole,
          noteText,
        ]
      );
    }

    if (corr.team_leader_id) {
      const decisionLabel = status === 'approved' ? 'Approved' : 'Rejected';
      const notifTitle = `Correction ${decisionLabel}: ${corr.employee_name} (${corr.employee_code || 'EMP'})`;
      const notifMessage =
        `Team Leader ${req.user.name} (${req.user.employee_code || 'TL'}) ${status} attendance correction (${corr.issue_type}) for ${corr.employee_name} on ${formatDateISO(new Date(corr.date))}.` +
        (cleanNote ? ` Note: ${cleanNote}` : '');

      await pool.execute(
        `INSERT INTO notifications
          (recipient_role, employee_id, type, title, message, late_minutes, monthly_late_total, is_read)
         VALUES ('hr', ?, 'info', ?, ?, 0, 0, 0)`,
        [corr.employee_id, notifTitle, notifMessage]
      );
      broadcastToHR({ type: 'attendance_updated' });
    } else if (status === 'approved') {
      broadcastToHR({ type: 'attendance_updated' });
    }

    const [updatedRows] = await pool.execute(
      `SELECT c.*, e.name AS employee_name, e.employee_code, e.department,
              tl.name AS team_leader_name, tl.employee_code AS team_leader_code,
              r.name AS reviewed_by_name
       FROM attendance_corrections c
       JOIN users e ON e.id = c.employee_id
       LEFT JOIN users tl ON tl.id = c.team_leader_id
       LEFT JOIN users r ON r.id = c.reviewed_by
       WHERE c.id = ?`,
      [corrId]
    );

    res.json({ correction: updatedRows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------- Shifts (HR) --------------------
app.get('/api/shifts', requireAuth(pool), requireHR, async (_req, res) => {
  try {
    const [shifts] = await pool.query(
      `SELECT s.*,
        (SELECT COUNT(*) FROM users u WHERE u.role = 'employee' AND COALESCE(NULLIF(u.shift_name, ''), 'General') = s.name) AS assigned_count
       FROM shifts s
       ORDER BY s.is_default DESC, s.id ASC`
    );
    const [employees] = await pool.query(
      `SELECT id, name, email, employee_code, department, designation,
        COALESCE(NULLIF(shift_name, ''), 'General') AS shift_name
       FROM users
       WHERE role = 'employee'
       ORDER BY employee_code ASC, name ASC`
    );
    res.json({
      shifts: shifts.map((s) => ({
        ...s,
        assigned_count: Number(s.assigned_count || 0),
        is_default: Boolean(s.is_default),
      })),
      employees,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/shifts', requireAuth(pool), requireHR, async (req, res) => {
  try {
    const {
      name,
      startTime,
      endTime,
      graceMinutes = 10,
      lateLimitMinutes = 30,
      halfDayHours = 4,
      isDefault = false,
    } = req.body || {};
    if (!name || !startTime || !endTime) {
      return res.status(400).json({ error: 'Shift name, start time, and end time are required' });
    }
    if (isDefault) {
      await pool.query('UPDATE shifts SET is_default = 0');
    }
    const [info] = await pool.execute(
      `INSERT INTO shifts (name, start_time, end_time, grace_minutes, late_limit_minutes, half_day_hours, is_default, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active')`,
      [
        String(name).trim(),
        String(startTime).trim(),
        String(endTime).trim(),
        Number(graceMinutes || 10),
        Number(lateLimitMinutes || 30),
        Number(halfDayHours || 4),
        isDefault ? 1 : 0,
      ]
    );
    const [rows] = await pool.execute('SELECT * FROM shifts WHERE id = ?', [info.insertId]);
    res.status(201).json({ shift: rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/shifts/:id', requireAuth(pool), requireHR, async (req, res) => {
  try {
    const shiftId = Number(req.params.id);
    const {
      name,
      startTime,
      endTime,
      graceMinutes,
      lateLimitMinutes,
      halfDayHours,
      status,
      isDefault,
    } = req.body || {};

    const [existingRows] = await pool.execute('SELECT * FROM shifts WHERE id = ?', [shiftId]);
    const existing = existingRows[0];
    if (!existing) {
      return res.status(404).json({ error: 'Shift not found' });
    }

    if (isDefault) {
      await pool.query('UPDATE shifts SET is_default = 0');
    }

    const nextName = name !== undefined ? String(name).trim() : existing.name;
    await pool.execute(
      `UPDATE shifts
       SET name = ?, start_time = ?, end_time = ?, grace_minutes = ?, late_limit_minutes = ?, half_day_hours = ?, status = ?, is_default = ?
       WHERE id = ?`,
      [
        nextName,
        startTime !== undefined ? String(startTime).trim() : existing.start_time,
        endTime !== undefined ? String(endTime).trim() : existing.end_time,
        graceMinutes !== undefined ? Number(graceMinutes) : existing.grace_minutes,
        lateLimitMinutes !== undefined ? Number(lateLimitMinutes) : existing.late_limit_minutes,
        halfDayHours !== undefined ? Number(halfDayHours) : existing.half_day_hours,
        status && ['active', 'inactive'].includes(status) ? status : existing.status,
        isDefault !== undefined ? (isDefault ? 1 : 0) : existing.is_default,
        shiftId,
      ]
    );
    if (nextName !== existing.name) {
      await pool.execute('UPDATE users SET shift_name = ? WHERE shift_name = ?', [
        nextName,
        existing.name,
      ]);
    }
    const [rows] = await pool.execute('SELECT * FROM shifts WHERE id = ?', [shiftId]);
    res.json({ shift: rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/employees/:id/shift', requireAuth(pool), requireHR, async (req, res) => {
  try {
    const { shiftName, employeeIds } = req.body || {};
    if (!shiftName) {
      return res.status(400).json({ error: 'shiftName is required' });
    }
    if (req.params.id === 'bulk' && Array.isArray(employeeIds) && employeeIds.length > 0) {
      const placeholders = employeeIds.map(() => '?').join(',');
      await pool.execute(
        `UPDATE users SET shift_name = ? WHERE role = 'employee' AND id IN (${placeholders})`,
        [String(shiftName).trim(), ...employeeIds.map(Number)]
      );
      return res.json({ updated: employeeIds.length, shiftName });
    }
    await pool.execute("UPDATE users SET shift_name = ? WHERE id = ? AND role = 'employee'", [
      String(shiftName).trim(),
      Number(req.params.id),
    ]);
    res.json({ ok: true, shiftName });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------- Company Settings & Policies (HR) --------------------
const DEFAULT_SETTINGS = {
  monthlyLateAllowance: 30,
  gracePeriodMinutes: 10,
  halfDayThresholdHours: 4,
  absentRule: 'No check-in for full shift',
  missingPunchHandling: 'Send to HR for review',
  autoMarkAbsent: true,
  allowWorkplaceCheckin: true,
  allowManualAttendance: true,
  attendanceReminder: true,
  calculateOvertime: true,
  enableShiftWiseRules: true,
  casualLeaveQuota: 12,
  sickLeaveQuota: 8,
  earnedLeaveQuota: 15,
  carryForwardLeaves: true,
  requireHrApproval: true,
  gatePassApprovalRequired: true,
  notifyLateArrival: true,
  notifyMissingPunch: true,
  notifyGatePass: true,
  companyName: 'AttendFlow',
  workingDays: 'Mon – Sat',
  shiftStart: '09:00',
  shiftEnd: '17:30',
};

app.get('/api/settings', requireAuth(pool), requireHR, async (_req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT settings_json, updated_at FROM company_settings WHERE id = 1'
    );
    const saved = rows[0]?.settings_json
      ? typeof rows[0].settings_json === 'string'
        ? JSON.parse(rows[0].settings_json)
        : rows[0].settings_json
      : {};
    res.json({
      settings: { ...DEFAULT_SETTINGS, ...saved },
      updatedAt: rows[0]?.updated_at || null,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/settings', requireAuth(pool), requireHR, async (req, res) => {
  try {
    const incoming = req.body?.settings || req.body || {};
    const merged = { ...DEFAULT_SETTINGS, ...incoming };
    await pool.execute(
      `INSERT INTO company_settings (id, settings_json, updated_by)
       VALUES (1, ?, ?)
       ON DUPLICATE KEY UPDATE settings_json = VALUES(settings_json), updated_by = VALUES(updated_by)`,
      [JSON.stringify(merged), req.user.id]
    );
    res.json({ settings: merged });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------- Holidays (HR) --------------------
app.get('/api/holidays', requireAuth(pool), async (_req, res) => {
  try {
    const [holidays] = await pool.query('SELECT * FROM holidays ORDER BY date ASC');
    const [birthdays] = await pool.query(
      `SELECT id, name, employee_code, department, date_of_birth
       FROM users
       WHERE role = 'employee' AND date_of_birth IS NOT NULL
       ORDER BY name ASC`
    );
    res.json({ holidays, birthdays });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/holidays', requireAuth(pool), requireHR, async (req, res) => {
  try {
    const {
      title,
      date,
      type = 'Public Holiday',
      applicableTo = 'All Departments',
    } = req.body || {};
    if (!title || !date) {
      return res.status(400).json({ error: 'Holiday title and date are required' });
    }
    const [info] = await pool.execute(
      `INSERT INTO holidays (title, date, type, applicable_to, status)
       VALUES (?, ?, ?, ?, 'active')
       ON DUPLICATE KEY UPDATE title = VALUES(title), type = VALUES(type), applicable_to = VALUES(applicable_to)`,
      [
        String(title).trim(),
        String(date),
        String(type).trim() || 'Public Holiday',
        String(applicableTo).trim() || 'All Departments',
      ]
    );
    const [rows] = await pool.execute('SELECT * FROM holidays WHERE date = ?', [String(date)]);
    res.status(201).json({ holiday: rows[0] || { id: info.insertId, title, date, type } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/holidays/:id', requireAuth(pool), requireHR, async (req, res) => {
  try {
    await pool.execute('DELETE FROM holidays WHERE id = ?', [Number(req.params.id)]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------- Dashboard & Graph Analytics --------------------
app.get('/api/dashboard/stats', requireAuth(pool), async (req, res) => {
  try {
    const today = formatDateISO(new Date());
    const currentMonth = today.slice(0, 7);
    const days = Math.min(Math.max(Number(req.query.days || 14), 7), 30);

    const dateList = [];
    const base = new Date();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(base);
      d.setDate(base.getDate() - i);
      dateList.push({
        date: formatDateISO(d),
        label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      });
    }
    const startDate = dateList[0].date;

    if (req.user.role === 'hr') {
      const [[{ totalEmployees }]] = await pool.query(
        "SELECT COUNT(*) AS totalEmployees FROM users WHERE role = 'employee'"
      );
      const [[todayCounts]] = await pool.execute(
        `SELECT
          SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present_today,
          SUM(CASE WHEN status = 'half_day' THEN 1 ELSE 0 END) AS half_day_today,
          SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absent_today,
          SUM(CASE WHEN late_minutes > 0 THEN 1 ELSE 0 END) AS late_arrivals_today
         FROM attendance WHERE date = ?`,
        [today]
      );

      const presentToday = Number(todayCounts.present_today || 0);
      const halfDayToday = Number(todayCounts.half_day_today || 0);
      const absentToday = Number(todayCounts.absent_today || 0);
      const lateArrivalsToday = Number(todayCounts.late_arrivals_today || 0);
      const unmarkedToday = Math.max(
        Number(totalEmployees) - presentToday - halfDayToday - absentToday,
        0
      );

      const [[{ onLeaveToday }]] = await pool.execute(
        `SELECT COUNT(DISTINCT employee_id) AS onLeaveToday
         FROM leave_requests
         WHERE status = 'approved' AND start_date <= ? AND end_date >= ?`,
        [today, today]
      );

      const [[{ pendingLeaves }]] = await pool.query(
        "SELECT COUNT(*) AS pendingLeaves FROM leave_requests WHERE status = 'pending'"
      );
      const [[{ unreadNotifications }]] = await pool.query(
        "SELECT COUNT(*) AS unreadNotifications FROM notifications WHERE recipient_role = 'hr' AND is_read = 0"
      );

      const [[overall]] = await pool.query(
        `SELECT
          SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present_total,
          SUM(CASE WHEN status = 'half_day' THEN 1 ELSE 0 END) AS half_day_total,
          SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absent_total,
          COUNT(*) AS total_records
         FROM attendance`
      );

      const presentTotal = Number(overall.present_total || 0);
      const halfDayTotal = Number(overall.half_day_total || 0);
      const absentTotal = Number(overall.absent_total || 0);
      const totalRecords = Number(overall.total_records || 0);
      const overallRate =
        totalRecords > 0
          ? Math.round(((presentTotal + halfDayTotal * 0.5) / totalRecords) * 100)
          : 0;

      const [trendRows] = await pool.execute(
        `SELECT date,
          SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present,
          SUM(CASE WHEN status = 'half_day' THEN 1 ELSE 0 END) AS half_day,
          SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absent
         FROM attendance
         WHERE date >= ?
         GROUP BY date`,
        [startDate]
      );

      const trendMap = new Map(trendRows.map((r) => [r.date, r]));
      const dailyTrend = dateList.map(({ date, label }) => {
        const row = trendMap.get(date);
        const present = Number(row?.present || 0);
        const halfDay = Number(row?.half_day || 0);
        const absent = Number(row?.absent || 0);
        const total = present + halfDay + absent;
        return {
          date,
          label,
          present,
          halfDay,
          absent,
          rate: total > 0 ? Math.round(((present + halfDay * 0.5) / total) * 100) : 0,
        };
      });

      const [employeeRateRows] = await pool.execute(
        `SELECT u.id, u.name, u.employee_code,
          SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) AS present,
          SUM(CASE WHEN a.status = 'half_day' THEN 1 ELSE 0 END) AS half_day,
          SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) AS absent,
          COUNT(a.id) AS total,
          (SELECT COALESCE(SUM(late_minutes), 0) FROM attendance WHERE employee_id = u.id AND DATE_FORMAT(date, '%Y-%m') = ?) AS monthly_late_minutes
         FROM users u
         LEFT JOIN attendance a ON a.employee_id = u.id
         WHERE u.role = 'employee'
         GROUP BY u.id
         ORDER BY u.employee_code ASC`,
        [currentMonth]
      );

      const employeeRates = employeeRateRows.map((e) => {
        const present = Number(e.present || 0);
        const halfDay = Number(e.half_day || 0);
        const total = Number(e.total || 0);
        return {
          ...e,
          present,
          halfDay,
          absent: Number(e.absent || 0),
          total,
          monthly_late_minutes: Number(e.monthly_late_minutes || 0),
          rate: total > 0 ? Math.round(((present + halfDay * 0.5) / total) * 100) : 0,
        };
      });

      const shiftEndMins = parseTimeToMinutes(SHIFT_END_TIME) ?? 1050; // 17:30

      // 1. Today's Attendance List (employee-wise) + Late Arrivals + Early Check-outs + Overtime
      const [todayEmpRows] = await pool.execute(
        `SELECT u.id, u.name, u.employee_code, u.department,
          COALESCE(u.shift_name, 'General (09:00 - 17:30)') AS shift_name,
          u.joining_date, u.date_of_birth, u.designation,
          a.status AS today_status, a.entry_time, a.exit_time, a.late_minutes, a.worked_minutes
         FROM users u
         LEFT JOIN attendance a ON a.employee_id = u.id AND a.date = ?
         WHERE u.role = 'employee'
         ORDER BY u.employee_code ASC`,
        [today]
      );

      const todayAttendanceList = todayEmpRows.map((r) => ({
        id: r.id,
        name: r.name,
        employee_code: r.employee_code,
        department: r.department,
        shift_name: r.shift_name,
        status: r.today_status || 'unmarked',
        entry_time: r.entry_time,
        exit_time: r.exit_time,
        late_minutes: Number(r.late_minutes || 0),
        worked_minutes: r.worked_minutes != null ? Number(r.worked_minutes) : null,
      }));

      const lateArrivalsList = todayAttendanceList.filter((r) => r.late_minutes > 0);
      const earlyCheckoutsList = todayAttendanceList
        .filter((r) => {
          const exitM = parseTimeToMinutes(r.exit_time);
          return exitM !== null && exitM < shiftEndMins;
        })
        .map((r) => ({
          ...r,
          early_minutes: shiftEndMins - parseTimeToMinutes(r.exit_time),
        }));

      // Overtime Summary (for current month: explicit overtime range or exit > shift end, 30-min slabs)
      const [overtimeRows] = await pool.execute(
        `SELECT a.employee_id AS id, u.name, u.employee_code, u.department, a.date, a.exit_time, a.worked_minutes,
                a.overtime_from, a.overtime_to, a.overtime_minutes
         FROM attendance a
         JOIN users u ON u.id = a.employee_id
         WHERE DATE_FORMAT(a.date, '%Y-%m') = ?
           AND (a.overtime_minutes > 0 OR a.exit_time IS NOT NULL)
         ORDER BY a.date DESC, a.id DESC`,
        [currentMonth]
      );
      const overtimeMap = new Map();
      const overtimeEntries = [];
      for (const row of overtimeRows) {
        const exitM = parseTimeToMinutes(row.exit_time);
        const explicitOt = Number(row.overtime_minutes || 0);
        const fallbackOt =
          exitM !== null && exitM > shiftEndMins ? Math.floor((exitM - shiftEndMins) / 30) * 30 : 0;
        const otMins = explicitOt > 0 ? explicitOt : fallbackOt;
        if (otMins > 0) {
          const cur = overtimeMap.get(row.id) || {
            id: row.id,
            name: row.name,
            employee_code: row.employee_code,
            department: row.department,
            overtime_minutes: 0,
            days: 0,
          };
          cur.overtime_minutes += otMins;
          cur.days += 1;
          overtimeMap.set(row.id, cur);
          overtimeEntries.push({
            id: `${row.id}-${row.date}`,
            employee_id: row.id,
            name: row.name,
            employee_code: row.employee_code,
            department: row.department,
            date: row.date,
            overtime_from: row.overtime_from || SHIFT_END_TIME,
            overtime_to: row.overtime_to || row.exit_time,
            overtime_minutes: otMins,
          });
        }
      }
      const overtimeList = Array.from(overtimeMap.values()).sort(
        (a, b) => b.overtime_minutes - a.overtime_minutes
      );

      // Leave Summary & Pending Approvals
      const [[leaveAgg]] = await pool.query(
        `SELECT
          SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
          SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved,
          SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejected,
          COUNT(*) AS total
         FROM leave_requests`
      );
      const leaveSummary = {
        pending: Number(leaveAgg.pending || 0),
        approved: Number(leaveAgg.approved || 0),
        rejected: Number(leaveAgg.rejected || 0),
        total: Number(leaveAgg.total || 0),
      };

      const [pendingApprovalsList] = await pool.query(
        `SELECT l.id, l.start_date, l.end_date, l.reason, u.name AS employee_name, u.employee_code
         FROM leave_requests l
         JOIN users u ON u.id = l.employee_id
         WHERE l.status = 'pending'
         ORDER BY l.created_at DESC
         LIMIT 6`
      );

      // Department-wise & Shift-wise Attendance (today)
      const deptMap = new Map();
      const shiftMap = new Map();
      for (const emp of todayAttendanceList) {
        const dKey = emp.department || 'General';
        const dObj = deptMap.get(dKey) || {
          department: dKey,
          total: 0,
          present: 0,
          halfDay: 0,
          absent: 0,
        };
        dObj.total += 1;
        if (emp.status === 'present') dObj.present += 1;
        else if (emp.status === 'half_day') dObj.halfDay += 1;
        else if (emp.status === 'absent') dObj.absent += 1;
        deptMap.set(dKey, dObj);

        const sKey = emp.shift_name || 'General (09:00 - 17:30)';
        const sObj = shiftMap.get(sKey) || {
          shift_name: sKey,
          total: 0,
          present: 0,
          halfDay: 0,
          absent: 0,
        };
        sObj.total += 1;
        if (emp.status === 'present') sObj.present += 1;
        else if (emp.status === 'half_day') sObj.halfDay += 1;
        else if (emp.status === 'absent') sObj.absent += 1;
        shiftMap.set(sKey, sObj);
      }
      const departmentStats = Array.from(deptMap.values()).map((d) => ({
        ...d,
        rate: d.total > 0 ? Math.round(((d.present + d.halfDay * 0.5) / d.total) * 100) : 0,
      }));
      const shiftStats = Array.from(shiftMap.values()).map((s) => ({
        ...s,
        rate: s.total > 0 ? Math.round(((s.present + s.halfDay * 0.5) / s.total) * 100) : 0,
      }));

      // Upcoming Holidays
      const [upcomingHolidays] = await pool.execute(
        'SELECT id, title, date, type FROM holidays WHERE date >= ? ORDER BY date ASC LIMIT 6',
        [today]
      );

      // New Joiners
      const [newJoiners] = await pool.query(
        `SELECT id, name, employee_code, department, designation,
          COALESCE(joining_date, DATE(created_at)) AS joined_on
         FROM users
         WHERE role = 'employee'
         ORDER BY joined_on DESC, id DESC
         LIMIT 5`
      );

      // Upcoming Birthdays & Work Anniversaries (next 45 days)
      const upcomingEvents = [];
      const todayDateObj = new Date(`${today}T00:00:00Z`);
      for (const emp of todayEmpRows) {
        const checkEvent = (dateStr, kind) => {
          if (!dateStr) return;
          const [, mm, dd] = String(dateStr).split('-').map(Number);
          if (!mm || !dd) return;
          const candidate = new Date(Date.UTC(todayDateObj.getUTCFullYear(), mm - 1, dd));
          if (candidate < todayDateObj) {
            candidate.setUTCFullYear(candidate.getUTCFullYear() + 1);
          }
          const diffDays = Math.round((candidate - todayDateObj) / 86400000);
          if (diffDays >= 0 && diffDays <= 45) {
            upcomingEvents.push({
              id: `${emp.id}-${kind}`,
              name: emp.name,
              employee_code: emp.employee_code,
              department: emp.department,
              type: kind,
              event_date: candidate.toISOString().slice(0, 10),
              days_away: diffDays,
            });
          }
        };
        checkEvent(emp.date_of_birth, 'Birthday');
        checkEvent(emp.joining_date, 'Work Anniversary');
      }
      upcomingEvents.sort((a, b) => a.days_away - b.days_away);

      // Payroll Summary (current month payable days per employee)
      const [monthAttRows] = await pool.execute(
        `SELECT u.id, u.name, u.employee_code, u.department,
          SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) AS present_days,
          SUM(CASE WHEN a.status = 'half_day' THEN 1 ELSE 0 END) AS half_day_days,
          SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) AS absent_days
         FROM users u
         LEFT JOIN attendance a ON a.employee_id = u.id AND DATE_FORMAT(a.date, '%Y-%m') = ?
         WHERE u.role = 'employee'
         GROUP BY u.id
         ORDER BY u.employee_code ASC`,
        [currentMonth]
      );
      const [monthApprovedLeaves] = await pool.execute(
        `SELECT employee_id, start_date, end_date
         FROM leave_requests
         WHERE status = 'approved' AND (DATE_FORMAT(start_date, '%Y-%m') = ? OR DATE_FORMAT(end_date, '%Y-%m') = ?)`,
        [currentMonth, currentMonth]
      );
      const leaveDaysByEmp = new Map();
      for (const lv of monthApprovedLeaves) {
        const [sy, sm, sd] = lv.start_date.split('-').map(Number);
        const [ey, em, ed] = lv.end_date.split('-').map(Number);
        const cur = new Date(Date.UTC(sy, sm - 1, sd));
        const end = new Date(Date.UTC(ey, em - 1, ed));
        let cnt = 0;
        while (cur <= end && cnt < 31) {
          if (cur.toISOString().slice(0, 7) === currentMonth) cnt++;
          cur.setUTCDate(cur.getUTCDate() + 1);
        }
        leaveDaysByEmp.set(lv.employee_id, (leaveDaysByEmp.get(lv.employee_id) || 0) + cnt);
      }

      const payrollSummary = monthAttRows.map((p) => {
        const presentDays = Number(p.present_days || 0);
        const halfDayDays = Number(p.half_day_days || 0);
        const absentDays = Number(p.absent_days || 0);
        const approvedLeaveDays = leaveDaysByEmp.get(p.id) || 0;
        const payableDays = presentDays + halfDayDays * 0.5 + approvedLeaveDays;
        return {
          id: p.id,
          name: p.name,
          employee_code: p.employee_code,
          department: p.department,
          presentDays,
          halfDayDays,
          absentDays,
          approvedLeaveDays,
          payableDays,
        };
      });

      // Missing Punch Alerts (checked in, no check-out)
      const [missingPunchList] = await pool.execute(
        `SELECT a.id, a.date, a.entry_time, a.status, u.id AS employee_id, u.name, u.employee_code, u.department
         FROM attendance a
         JOIN users u ON u.id = a.employee_id
         WHERE u.role = 'employee' AND a.date >= ? AND a.entry_time IS NOT NULL AND a.exit_time IS NULL AND a.status != 'absent'
         ORDER BY a.date DESC, a.entry_time ASC
         LIMIT 20`,
        [startDate]
      );

      // Punctuality Analytics (for selected range)
      const [punctualityRows] = await pool.execute(
        `SELECT entry_time, exit_time, late_minutes
         FROM attendance
         WHERE date >= ? AND status != 'absent' AND entry_time IS NOT NULL`,
        [startDate]
      );
      let onTimeCount = 0;
      let lateCount = 0;
      let earlyExitCount = 0;
      for (const p of punctualityRows) {
        if (Number(p.late_minutes || 0) > 0) lateCount++;
        else onTimeCount++;
        const exitM = parseTimeToMinutes(p.exit_time);
        if (exitM !== null && exitM < shiftEndMins) earlyExitCount++;
      }
      const punctualityAnalytics = [
        { name: 'On-Time Check-ins', value: onTimeCount },
        { name: 'Late Arrivals', value: lateCount },
        { name: 'Early Exits', value: earlyExitCount },
      ];

      // Leave Analytics (Casual, Sick, Earned, Pending)
      const [[leaveTypeAgg]] = await pool.query(
        `SELECT
          SUM(CASE WHEN leave_type = 'casual' THEN 1 ELSE 0 END) AS casual,
          SUM(CASE WHEN leave_type = 'sick' THEN 1 ELSE 0 END) AS sick,
          SUM(CASE WHEN leave_type = 'earned' THEN 1 ELSE 0 END) AS earned,
          SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending
         FROM leave_requests`
      );
      const leaveAnalytics = [
        { name: 'Casual Leave', value: Number(leaveTypeAgg.casual || 0) },
        { name: 'Sick Leave', value: Number(leaveTypeAgg.sick || 0) },
        { name: 'Earned Leave', value: Number(leaveTypeAgg.earned || 0) },
        { name: 'Pending', value: Number(leaveTypeAgg.pending || 0) },
      ];

      return res.json({
        role: 'hr',
        today,
        currentMonth,
        shiftStartTime: SHIFT_START_TIME,
        shiftEndTime: SHIFT_END_TIME,
        monthlyLateLimit: MONTHLY_LATE_LIMIT_MINUTES,
        summary: {
          totalEmployees: Number(totalEmployees),
          presentToday,
          halfDayToday,
          absentToday,
          lateArrivalsToday,
          onLeaveToday: Number(onLeaveToday || 0),
          missingPunchCount: missingPunchList.length,
          unmarkedToday,
          pendingLeaves: Number(pendingLeaves),
          unreadNotifications: Number(unreadNotifications),
          overallRate,
        },
        statusBreakdown: [
          { name: 'Present', value: presentTotal },
          { name: 'Half Day', value: halfDayTotal },
          { name: 'Absent', value: absentTotal },
        ],
        dailyTrend,
        employeeRates,
        punctualityAnalytics,
        leaveAnalytics,
        operations: {
          lateArrivalsList,
          earlyCheckoutsList,
          missingPunchList,
          leaveSummary,
          pendingApprovalsList,
          todayAttendanceList,
          departmentStats,
          overtimeList,
          overtimeEntries: overtimeEntries.slice(0, 12),
          shiftStats,
          upcomingHolidays,
          upcomingEvents: upcomingEvents.slice(0, 8),
          newJoiners,
          payrollSummary,
        },
      });
    }

    // Employee dashboard stats
    const [[myOverall]] = await pool.execute(
      `SELECT
        SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present_days,
        SUM(CASE WHEN status = 'half_day' THEN 1 ELSE 0 END) AS half_day_days,
        SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absent_days,
        COUNT(*) AS total_days
       FROM attendance WHERE employee_id = ?`,
      [req.user.id]
    );

    const [todayRows] = await pool.execute(
      `SELECT status, entry_time, exit_time, lunch_out, lunch_in, tea_out, tea_in,
              gate_pass_out, gate_pass_in, gate_pass_reason, gate_pass_approved_by,
              late_minutes, worked_minutes, overtime_from, overtime_to, overtime_minutes, marked_by_role
       FROM attendance WHERE employee_id = ? AND date = ?`,
      [req.user.id, today]
    );
    const todayRecord = todayRows[0];

    const [[myOvertimeAgg]] = await pool.execute(
      `SELECT COALESCE(SUM(overtime_minutes), 0) AS total_ot
       FROM attendance
       WHERE employee_id = ? AND DATE_FORMAT(date, '%Y-%m') = ?`,
      [req.user.id, currentMonth]
    );

    const monthlyLateSummary = await getMonthlyLateSummary(pool, req.user.id, today);

    const [adjustments] = await pool.execute(
      `SELECT a.*, h.name AS adjusted_by_name
       FROM employee_adjustments a
       JOIN users h ON h.id = a.adjusted_by
       WHERE a.employee_id = ?
       ORDER BY a.created_at DESC`,
      [req.user.id]
    );

    const [[adjSums]] = await pool.execute(
      `SELECT
        COALESCE(SUM(full_day_delta), 0) AS full_day_adj,
        COALESCE(SUM(half_day_delta), 0) AS half_day_adj,
        COALESCE(SUM(absent_delta), 0) AS absent_adj
       FROM employee_adjustments
       WHERE employee_id = ?`,
      [req.user.id]
    );

    const [[leaveCounts]] = await pool.execute(
      `SELECT
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved,
        SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejected
       FROM leave_requests WHERE employee_id = ?`,
      [req.user.id]
    );

    const [approvedLeavesList] = await pool.execute(
      `SELECT l.id, l.start_date, l.end_date, l.reason, l.review_note, l.reviewed_at, r.name AS reviewed_by_name
       FROM leave_requests l
       LEFT JOIN users r ON r.id = l.reviewed_by
       WHERE l.employee_id = ? AND l.status = 'approved'
       ORDER BY l.start_date DESC`,
      [req.user.id]
    );

    const presentDays = Number(myOverall.present_days || 0);
    const halfDayDays = Number(myOverall.half_day_days || 0);
    const absentDays = Number(myOverall.absent_days || 0);
    const totalDays = Number(myOverall.total_days || 0);
    const effectivePresentDays = Math.max(presentDays + Number(adjSums.full_day_adj || 0), 0);
    const effectiveHalfDayDays = Math.max(halfDayDays + Number(adjSums.half_day_adj || 0), 0);
    const effectiveAbsentDays = Math.max(absentDays + Number(adjSums.absent_adj || 0), 0);
    const effectiveTotal = effectivePresentDays + effectiveHalfDayDays + effectiveAbsentDays;
    const attendanceRate =
      effectiveTotal > 0
        ? Math.round(((effectivePresentDays + effectiveHalfDayDays * 0.5) / effectiveTotal) * 100)
        : 0;

    const [myTrendRows] = await pool.execute(
      'SELECT date, status FROM attendance WHERE employee_id = ? AND date >= ?',
      [req.user.id, startDate]
    );
    const myTrendMap = new Map(myTrendRows.map((r) => [r.date, r.status]));

    const dailyTrend = dateList.map(({ date, label }) => {
      const status = myTrendMap.get(date);
      return {
        date,
        label,
        present: status === 'present' ? 1 : 0,
        halfDay: status === 'half_day' ? 1 : 0,
        absent: status === 'absent' ? 1 : 0,
        rate:
          status === 'present' ? 100 : status === 'half_day' ? 50 : status === 'absent' ? 0 : null,
      };
    });

    res.json({
      role: 'employee',
      today,
      shiftStartTime: SHIFT_START_TIME,
      shiftEndTime: SHIFT_END_TIME,
      monthlyLateSummary,
      summary: {
        presentDays: effectivePresentDays,
        halfDayDays: effectiveHalfDayDays,
        absentDays: effectiveAbsentDays,
        totalDays: effectiveTotal,
        attendanceRate,
        todayStatus: todayRecord?.status || 'unmarked',
        todayEntryTime: todayRecord?.entry_time || null,
        todayExitTime: todayRecord?.exit_time || null,
        todayLunchOut: todayRecord?.lunch_out || null,
        todayLunchIn: todayRecord?.lunch_in || null,
        todayTeaOut: todayRecord?.tea_out || null,
        todayTeaIn: todayRecord?.tea_in || null,
        todayGatePassOut: todayRecord?.gate_pass_out || null,
        todayGatePassIn: todayRecord?.gate_pass_in || null,
        todayGatePassReason: todayRecord?.gate_pass_reason || '',
        todayGatePassApprovedBy: todayRecord?.gate_pass_approved_by || '',
        todayLateMinutes: Number(todayRecord?.late_minutes || 0),
        todayWorkedMinutes:
          todayRecord?.worked_minutes != null ? Number(todayRecord.worked_minutes) : null,
        todayOvertimeFrom: todayRecord?.overtime_from || null,
        todayOvertimeTo: todayRecord?.overtime_to || null,
        todayOvertimeMinutes: Number(todayRecord?.overtime_minutes || 0),
        monthlyOvertimeMinutes: Number(myOvertimeAgg?.total_ot || 0),
        todayMarkedByRole: todayRecord?.marked_by_role || null,
        pendingLeaves: Number(leaveCounts.pending || 0),
        approvedLeaves: Number(leaveCounts.approved || 0),
        rejectedLeaves: Number(leaveCounts.rejected || 0),
      },
      adjustments,
      approvedLeavesList,
      statusBreakdown: [
        { name: 'Present', value: presentDays },
        { name: 'Half Day', value: halfDayDays },
        { name: 'Absent', value: absentDays },
      ],
      dailyTrend,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

function listMonthsBetween(fromYM, toYM) {
  const [fy, fm] = String(fromYM).split('-').map(Number);
  const [ty, tm] = String(toYM).split('-').map(Number);
  if (!fy || !fm || !ty || !tm) return [];
  const res = [];
  let y = fy;
  let m = fm;
  while ((y < ty || (y === ty && m <= tm)) && res.length < 24) {
    res.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return res;
}

function calcServiceMonths(joiningDateStr, refDate = new Date()) {
  if (!joiningDateStr) return { months: 0, label: '0y 0m' };
  const j = new Date(joiningDateStr);
  if (Number.isNaN(j.getTime())) return { months: 0, label: '0y 0m' };
  let months = (refDate.getFullYear() - j.getFullYear()) * 12 + (refDate.getMonth() - j.getMonth());
  if (refDate.getDate() < j.getDate()) months -= 1;
  months = Math.max(0, months);
  return { months, label: `${Math.floor(months / 12)}y ${months % 12}m` };
}

function calcGatePassMinutes(gpOut, gpIn) {
  const m1 = parseTimeToMinutes(gpOut);
  const m2 = parseTimeToMinutes(gpIn);
  if (m1 !== null && m2 !== null && m2 > m1) return m2 - m1;
  if (m1 !== null) return 60; // default 1h if active/no return
  return 0;
}

// -------------------- HR Analytics, Performa, Increment, Left & Reports (HR only) --------------------
app.get('/api/hr/analytics', requireAuth(pool), requireHR, async (req, res) => {
  try {
    const today = new Date();
    const todayStr = formatDateISO(today);
    const defaultYM = todayStr.slice(0, 7);
    const fromMonth = req.query.fromMonth ? String(req.query.fromMonth).slice(0, 7) : defaultYM;
    const toMonth = req.query.toMonth ? String(req.query.toMonth).slice(0, 7) : defaultYM;
    const department = req.query.department ? String(req.query.department) : 'all';
    const category = req.query.category ? String(req.query.category) : 'all';

    const months = listMonthsBetween(fromMonth, toMonth);
    const effectiveMonths = months.length > 0 ? months : [defaultYM];
    const startDate = `${effectiveMonths[0]}-01`;
    const [ey, em] = effectiveMonths[effectiveMonths.length - 1].split('-').map(Number);
    const lastDay = new Date(ey, em, 0).getDate();
    const endDate = `${effectiveMonths[effectiveMonths.length - 1]}-${String(lastDay).padStart(2, '0')}`;

    const [allUsers] = await pool.query(
      `SELECT u.*, EXISTS(SELECT 1 FROM users m WHERE m.reporting_to = u.id) AS has_team_members
       FROM users u
       WHERE u.role = 'employee'
       ORDER BY u.employee_code ASC, u.name ASC`
    );

    const filteredUsers = allUsers.filter((u) => {
      if (department !== 'all' && u.department !== department) return false;
      if (category !== 'all' && (u.category || 'S') !== category) return false;
      return true;
    });
    const activeUsers = filteredUsers.filter((u) => (u.employment_status || 'active') === 'active');

    const [attRows] = await pool.execute(
      `SELECT * FROM attendance WHERE date >= ? AND date <= ?`,
      [startDate, endDate]
    );
    const [leaveRows] = await pool.execute(
      `SELECT * FROM leave_requests WHERE status = 'approved' AND start_date <= ? AND end_date >= ?`,
      [endDate, startDate]
    );

    const attByEmp = new Map();
    for (const r of attRows) {
      if (!attByEmp.has(r.employee_id)) attByEmp.set(r.employee_id, []);
      attByEmp.get(r.employee_id).push(r);
    }

    // Today donut
    const todayAttMap = new Map();
    for (const r of attRows) {
      if (formatDateISO(new Date(r.date)) === todayStr) todayAttMap.set(r.employee_id, r);
    }
    const onLeaveTodaySet = new Set(
      leaveRows
        .filter((l) => formatDateISO(new Date(l.start_date)) <= todayStr && formatDateISO(new Date(l.end_date)) >= todayStr)
        .map((l) => l.employee_id)
    );
    let presentToday = 0;
    let absentToday = 0;
    let offHolVacToday = 0;
    let notMarkedToday = 0;
    for (const u of activeUsers) {
      const rec = todayAttMap.get(u.id);
      if (rec) {
        if (rec.status === 'absent') absentToday += 1;
        else presentToday += 1;
      } else if (onLeaveTodaySet.has(u.id)) {
        offHolVacToday += 1;
      } else {
        notMarkedToday += 1;
      }
    }

    // Per-employee directory & metrics
    let totalPresentAll = 0;
    let totalHalfAll = 0;
    let totalAbsentAll = 0;
    let totalRecordsAll = 0;
    let totalOtMinsAll = 0;
    let totalGpMinsAll = 0;

    const directory = activeUsers.map((u) => {
      const recs = attByEmp.get(u.id) || [];
      let p = 0;
      let h = 0;
      let a = 0;
      let otMins = 0;
      let gpMins = 0;
      const gpByMonth = new Map();

      for (const r of recs) {
        if (r.status === 'present') p += 1;
        else if (r.status === 'half_day') h += 1;
        else if (r.status === 'absent') a += 1;
        otMins += Number(r.overtime_minutes || 0);
        const gpm = calcGatePassMinutes(r.gate_pass_out, r.gate_pass_in);
        gpMins += gpm;
        if (gpm > 0) {
          const ym = formatDateISO(new Date(r.date)).slice(0, 7);
          gpByMonth.set(ym, (gpByMonth.get(ym) || 0) + gpm);
        }
      }

      totalPresentAll += p;
      totalHalfAll += h;
      totalAbsentAll += a;
      totalRecordsAll += recs.length;
      totalOtMinsAll += otMins;
      totalGpMinsAll += gpMins;

      const attRate = recs.length > 0 ? Math.round(((p + h * 0.5) / recs.length) * 100) : 0;
      const svc = calcServiceMonths(u.joining_date, today);
      const gpOverMonths = Array.from(gpByMonth.values()).filter((m) => m > 180).length;

      return {
        id: u.id,
        employee_code: u.employee_code,
        category: u.category || 'S',
        name: u.name,
        email: u.email,
        department: u.department || 'Engineering',
        designation: u.designation || '',
        salary: Number(u.salary || 0),
        joining_date: u.joining_date,
        date_of_birth: u.date_of_birth,
        last_increment_date: u.last_increment_date,
        last_increment_pct: u.last_increment_pct != null ? Number(u.last_increment_pct) : null,
        serviceMonths: svc.months,
        serviceLabel: svc.label,
        attendanceRate: attRate,
        presentDays: p,
        halfDays: h,
        absentDays: a,
        totalRecords: recs.length,
        gatePassHours: Number((gpMins / 60).toFixed(1)),
        otHours: Number((otMins / 60).toFixed(1)),
        gpOverMonths,
        bank_details: u.bank_details || '',
        address: u.address || '',
        qualification: u.qualification || '',
        document_1: u.document_1 || null,
        is_team_leader: Boolean(isTeamLeaderDesignation(u.designation) || u.has_team_members),
      };
    });

    // Monthly trend
    const monthlyTrend = effectiveMonths.map((ym) => {
      const mRecs = attRows.filter((r) => {
        if (formatDateISO(new Date(r.date)).slice(0, 7) !== ym) return false;
        return activeUsers.some((u) => u.id === r.employee_id);
      });
      const p = mRecs.filter((r) => r.status === 'present').length;
      const h = mRecs.filter((r) => r.status === 'half_day').length;
      const a = mRecs.filter((r) => r.status === 'absent').length;
      const rate = mRecs.length > 0 ? Math.round(((p + h * 0.5) / mRecs.length) * 100) : 0;
      const [yy, mm] = ym.split('-');
      return {
        month: ym,
        label: `${mm}/${yy.slice(2)}`,
        attendanceRate: rate,
        presentCount: p + h,
        absentCount: a,
      };
    });

    // Daily presence for toMonth
    const dailyPresence = [];
    for (let day = 1; day <= lastDay; day++) {
      const iso = `${effectiveMonths[effectiveMonths.length - 1]}-${String(day).padStart(2, '0')}`;
      const dRecs = attRows.filter(
        (r) => formatDateISO(new Date(r.date)) === iso && activeUsers.some((u) => u.id === r.employee_id)
      );
      dailyPresence.push({
        day,
        date: iso,
        present: dRecs.filter((r) => r.status === 'present').length,
        halfDay: dRecs.filter((r) => r.status === 'half_day').length,
        absent: dRecs.filter((r) => r.status === 'absent').length,
      });
    }

    // Department attendance %
    const deptMap = new Map();
    for (const emp of directory) {
      if (!deptMap.has(emp.department)) {
        deptMap.set(emp.department, { count: 0, presentEq: 0, total: 0 });
      }
      const d = deptMap.get(emp.department);
      d.count += 1;
      d.presentEq += emp.presentDays + emp.halfDays * 0.5;
      d.total += emp.totalRecords;
    }
    const departmentAttendance = Array.from(deptMap.entries()).map(([dept, d]) => ({
      department: dept,
      count: d.count,
      attendanceRate: d.total > 0 ? Math.round((d.presentEq / d.total) * 100) : 0,
    }));

    // Attendance Award leaderboard
    const awards = [...directory]
      .filter((e) => e.totalRecords > 0)
      .sort((a, b) => {
        if (a.absentDays !== b.absentDays) return a.absentDays - b.absentDays;
        if (a.gatePassHours !== b.gatePassHours) return a.gatePassHours - b.gatePassHours;
        if (b.otHours !== a.otHours) return b.otHours - a.otHours;
        return b.attendanceRate - a.attendanceRate;
      })
      .map((e, i) => ({
        ...e,
        rank: i + 1,
        isPerfect: e.absentDays === 0 && e.totalRecords > 0,
      }));

    // Increment recommendations (service >= 12 months)
    const incrementRecommendations = directory
      .filter((e) => e.serviceMonths >= 12)
      .map((e) => {
        let suggestedPct = 0;
        if (e.absentDays === 0) suggestedPct = 10;
        else if (e.absentDays <= 2) suggestedPct = 7;
        else if (e.absentDays <= 5) suggestedPct = 5;
        const newSalary = Math.round(e.salary * (1 + suggestedPct / 100));
        return { ...e, suggestedPct, newSalary };
      });

    // 5 Insights
    const curMonthNum = today.getMonth() + 1;
    const curYearNum = today.getFullYear();
    const highAbsence = directory.filter((e) => e.absentDays >= 3);
    const gatePassOver3h = directory.filter((e) => e.gpOverMonths > 0);
    const birthdaysThisMonth = directory.filter((e) => {
      if (!e.date_of_birth) return false;
      return Number(String(e.date_of_birth).slice(5, 7)) === curMonthNum;
    });
    const anniversariesThisMonth = directory.filter((e) => {
      if (!e.joining_date) return false;
      const jd = new Date(e.joining_date);
      return jd.getMonth() + 1 === curMonthNum && jd.getFullYear() < curYearNum;
    });
    const incompleteProfiles = directory
      .map((e) => {
        const missing = [];
        if (!e.bank_details) missing.push('bank details');
        if (!e.address) missing.push('address');
        if (!e.qualification) missing.push('qualification');
        if (!e.document_1) missing.push('document-1');
        return missing.length > 0 ? { id: e.id, name: e.name, employee_code: e.employee_code, missing } : null;
      })
      .filter(Boolean);

    const joinedInPeriod = filteredUsers.filter(
      (u) => u.joining_date && formatDateISO(new Date(u.joining_date)) >= startDate && formatDateISO(new Date(u.joining_date)) <= endDate
    ).length;
    const leftInPeriod = filteredUsers.filter(
      (u) => u.left_date && formatDateISO(new Date(u.left_date)) >= startDate && formatDateISO(new Date(u.left_date)) <= endDate
    ).length;

    const payrollEstimate = activeUsers.reduce((acc, u) => acc + Number(u.salary || 0), 0);
    const avgAttendanceRate =
      totalRecordsAll > 0 ? Math.round(((totalPresentAll + totalHalfAll * 0.5) / totalRecordsAll) * 100) : 0;

    res.json({
      fromMonth: effectiveMonths[0],
      toMonth: effectiveMonths[effectiveMonths.length - 1],
      periodMonths: effectiveMonths.length,
      kpis: {
        activeCount: activeUsers.length,
        catSCount: activeUsers.filter((u) => (u.category || 'S') === 'S').length,
        catWCount: activeUsers.filter((u) => u.category === 'W').length,
        presentToday,
        absentToday,
        offHolVacToday,
        notMarkedToday,
        avgAttendanceRate,
        totalAbsences: totalAbsentAll,
        overtimeHours: Number((totalOtMinsAll / 60).toFixed(1)),
        gatePassHours: Number((totalGpMinsAll / 60).toFixed(1)),
        payrollEstimate,
        joinedInPeriod,
        leftInPeriod,
      },
      monthlyTrend,
      dailyPresence,
      departmentAttendance,
      awards,
      incrementRecommendations,
      insights: {
        highAbsence,
        gatePassOver3h,
        birthdaysThisMonth,
        anniversariesThisMonth,
        incompleteProfiles,
      },
      directory,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/hr/employees/:id/performa', requireAuth(pool), requireHR, async (req, res) => {
  try {
    const empId = Number(req.params.id);
    const todayStr = formatDateISO(new Date());
    const toMonth = req.query.toMonth ? String(req.query.toMonth).slice(0, 7) : todayStr.slice(0, 7);
    const dFrom = new Date(`${toMonth}-01T00:00:00Z`);
    dFrom.setUTCMonth(dFrom.getUTCMonth() - 5);
    const defaultFrom = `${dFrom.getUTCFullYear()}-${String(dFrom.getUTCMonth() + 1).padStart(2, '0')}`;
    const fromMonth = req.query.fromMonth ? String(req.query.fromMonth).slice(0, 7) : defaultFrom;

    const [rows] = await pool.execute(
      `SELECT u.*, tl.name AS reporting_to_name, tl.employee_code AS reporting_to_code
       FROM users u
       LEFT JOIN users tl ON tl.id = u.reporting_to
       WHERE u.id = ? AND u.role = 'employee'`,
      [empId]
    );
    const emp = rows[0];
    if (!emp) return res.status(404).json({ error: 'Employee not found' });

    const months = listMonthsBetween(fromMonth, toMonth);
    const startDate = `${months[0]}-01`;
    const [ey, em] = months[months.length - 1].split('-').map(Number);
    const endDate = `${months[months.length - 1]}-${String(new Date(ey, em, 0).getDate()).padStart(2, '0')}`;

    const [attRows] = await pool.execute(
      'SELECT * FROM attendance WHERE employee_id = ? AND date >= ? AND date <= ?',
      [empId, startDate, endDate]
    );
    const [leaveRows] = await pool.execute(
      "SELECT * FROM leave_requests WHERE employee_id = ? AND status = 'approved' AND start_date <= ? AND end_date >= ?",
      [empId, endDate, startDate]
    );
    const [increments] = await pool.execute(
      'SELECT * FROM salary_increments WHERE employee_id = ? ORDER BY applied_at DESC LIMIT 10',
      [empId]
    );

    const monthlyBreakdown = months.map((ym) => {
      const mRecs = attRows.filter((r) => formatDateISO(new Date(r.date)).slice(0, 7) === ym);
      let workingDays = 0;
      let absentDays = 0;
      let gpMins = 0;
      let otMins = 0;
      for (const r of mRecs) {
        if (r.status === 'present') workingDays += 1;
        else if (r.status === 'half_day') workingDays += 0.5;
        else if (r.status === 'absent') absentDays += 1;
        otMins += Number(r.overtime_minutes || 0);
        gpMins += calcGatePassMinutes(r.gate_pass_out, r.gate_pass_in);
      }
      const mLeaves = leaveRows.filter((l) => {
        const s = formatDateISO(new Date(l.start_date)).slice(0, 7);
        const e = formatDateISO(new Date(l.end_date)).slice(0, 7);
        return s <= ym && e >= ym;
      }).length;
      const rate = mRecs.length > 0 ? Math.round((workingDays / mRecs.length) * 100) : 0;
      const [yy, mm] = ym.split('-');
      return {
        month: ym,
        label: `${mm}/${yy.slice(2)}`,
        workingDays,
        absentDays,
        gatePassHours: Number((gpMins / 60).toFixed(1)),
        otHours: Number((otMins / 60).toFixed(1)),
        leaveDays: mLeaves,
        attendanceRate: rate,
      };
    });

    const { password_hash: _ignored, ...safeEmp } = emp;
    res.json({
      employee: {
        ...safeEmp,
        salary: Number(safeEmp.salary || 0),
        serviceLabel: calcServiceMonths(safeEmp.joining_date).label,
      },
      monthlyBreakdown,
      increments,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/hr/employees/:id/increment', requireAuth(pool), requireHR, async (req, res) => {
  try {
    const empId = Number(req.params.id);
    const pct = Number(req.body?.incrementPct);
    if (Number.isNaN(pct) || pct <= 0 || pct > 100) {
      return res.status(400).json({ error: 'Increment percentage must be between 1 and 100' });
    }
    const [rows] = await pool.execute("SELECT id, salary FROM users WHERE id = ? AND role = 'employee'", [empId]);
    const emp = rows[0];
    if (!emp) return res.status(404).json({ error: 'Employee not found' });

    const oldSalary = Number(emp.salary || 0);
    const newSalary = Math.round(oldSalary * (1 + pct / 100));
    await pool.execute(
      'UPDATE users SET salary = ?, last_increment_date = CURDATE(), last_increment_pct = ? WHERE id = ?',
      [newSalary, pct, empId]
    );
    await pool.execute(
      'INSERT INTO salary_increments (employee_id, old_salary, increment_pct, new_salary, applied_by) VALUES (?, ?, ?, ?, ?)',
      [empId, oldSalary, pct, newSalary, req.user.id]
    );
    res.json({ oldSalary, incrementPct: pct, newSalary });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/hr/employees/:id/left', requireAuth(pool), requireHR, async (req, res) => {
  try {
    const empId = Number(req.params.id);
    const restore = Boolean(req.body?.restore);
    const [rows] = await pool.execute("SELECT id FROM users WHERE id = ? AND role = 'employee'", [empId]);
    if (rows.length === 0) return res.status(404).json({ error: 'Employee not found' });

    if (restore) {
      await pool.execute("UPDATE users SET employment_status = 'active', left_date = NULL WHERE id = ?", [empId]);
    } else {
      await pool.execute("UPDATE users SET employment_status = 'resigned', left_date = CURDATE() WHERE id = ?", [empId]);
    }
    res.json({ ok: true, status: restore ? 'active' : 'resigned' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/hr/reports/monthly', requireAuth(pool), requireHR, async (req, res) => {
  try {
    const month = req.query.month ? String(req.query.month).slice(0, 7) : formatDateISO(new Date()).slice(0, 7);
    const [y, m] = month.split('-').map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const startDate = `${month}-01`;
    const endDate = `${month}-${String(daysInMonth).padStart(2, '0')}`;

    const [employees] = await pool.query(
      `SELECT id, name, employee_code, category, father_name, department, designation, salary, employment_status
       FROM users
       WHERE role = 'employee' AND COALESCE(employment_status, 'active') = 'active'
       ORDER BY employee_code ASC, name ASC`
    );
    const [attRows] = await pool.execute('SELECT * FROM attendance WHERE date >= ? AND date <= ?', [startDate, endDate]);
    const [leaveRows] = await pool.execute(
      "SELECT * FROM leave_requests WHERE status = 'approved' AND start_date <= ? AND end_date >= ?",
      [endDate, startDate]
    );
    const [holidayRows] = await pool.execute(
      "SELECT date, title FROM holidays WHERE status = 'active' AND date >= ? AND date <= ?",
      [startDate, endDate]
    );

    const holidaySet = new Set(holidayRows.map((h) => formatDateISO(new Date(h.date))));
    const dayHeaders = Array.from({ length: daysInMonth }, (_, i) => {
      const iso = `${month}-${String(i + 1).padStart(2, '0')}`;
      const wd = ['S', 'M', 'T', 'W', 'T', 'F', 'S'][new Date(`${iso}T00:00:00Z`).getUTCDay()];
      return { day: i + 1, date: iso, weekday: wd };
    });

    const attendanceGrid = employees.map((emp, idx) => {
      const empAtt = new Map();
      for (const r of attRows) {
        if (r.employee_id === emp.id) empAtt.set(formatDateISO(new Date(r.date)), r);
      }
      const empLeaves = leaveRows.filter((l) => l.employee_id === emp.id);

      let workingDays = 0;
      let fullPresentDays = 0;
      let halfDayCount = 0;
      let absentDays = 0;
      let holidayDays = 0;
      let leaveDays = 0;
      let gpMins = 0;
      let otMins = 0;
      const sundayCount = dayHeaders.filter((dh) => dh.weekday === 'S').length;

      const days = dayHeaders.map((dh) => {
        const rec = empAtt.get(dh.date);
        const onLeave = empLeaves.some(
          (l) => formatDateISO(new Date(l.start_date)) <= dh.date && formatDateISO(new Date(l.end_date)) >= dh.date
        );
        const isSun = dh.weekday === 'S';
        const isHol = holidaySet.has(dh.date);

        if (rec) {
          const ot = Number(rec.overtime_minutes || 0);
          const gp = calcGatePassMinutes(rec.gate_pass_out, rec.gate_pass_in);
          otMins += ot;
          gpMins += gp;
          if (rec.status === 'absent') {
            absentDays += 1;
            return { code: 'A', tone: 'absent' };
          }
          if (rec.status === 'half_day') {
            workingDays += 0.5;
            halfDayCount += 1;
            return { code: '.5', tone: 'half' };
          }
          workingDays += 1;
          fullPresentDays += 1;
          if (ot > 0) return { code: `+${Math.round(ot / 60)}`, tone: 'ot' };
          if (gp > 0) return { code: `-${Number((gp / 60).toFixed(1))}`, tone: 'gp' };
          return { code: 'P', tone: 'present' };
        }
        if (onLeave) {
          leaveDays += 1;
          return { code: 'V', tone: 'leave' };
        }
        if (isHol) {
          holidayDays += 1;
          return { code: 'H', tone: 'holiday' };
        }
        if (isSun) return { code: 'W', tone: 'weekoff' };
        return { code: '', tone: 'empty' };
      });

      const salary = Number(emp.salary || 0);
      const perDay = Number((salary / 30).toFixed(2));
      const perHour = Number((perDay / 8).toFixed(2));
      const otHours = Number((otMins / 60).toFixed(1));
      const gpHours = Number((gpMins / 60).toFixed(1));
      const expectedWorkingDays = Math.max(0, daysInMonth - sundayCount - holidayDays);
      const isFullMonthPerfect =
        expectedWorkingDays > 0 &&
        fullPresentDays === expectedWorkingDays &&
        halfDayCount === 0 &&
        absentDays === 0 &&
        leaveDays === 0;
      const paidDays = isFullMonthPerfect ? daysInMonth : workingDays;
      const attendanceExtraDays = isFullMonthPerfect ? 1 : 0;
      const attendanceExtra = isFullMonthPerfect ? Math.round(perDay * 1) : 0;
      const salaryThisMonth = Math.round(perDay * paidDays);
      const otPayThisMonth = Math.round(perHour * otHours);
      const totalSalary = salaryThisMonth + attendanceExtra + otPayThisMonth;

      return {
        srNo: idx + 1,
        id: emp.id,
        employee_code: emp.employee_code,
        category: emp.category || 'S',
        name: emp.name,
        father_name: emp.father_name || '',
        department: emp.department || 'Engineering',
        days,
        gatePassHours: gpHours,
        holidayDays,
        workingDays: paidDays,
        absentDays,
        otHours,
        leaveDays,
        salary,
        perDay,
        perHour,
        salaryThisMonth,
        otPayThisMonth,
        attendanceExtraDays,
        attendanceExtra,
        totalSalary,
      };
    });

    const grandTotal = attendanceGrid.reduce((acc, r) => acc + r.totalSalary, 0);
    res.json({ month, daysInMonth, dayHeaders, rows: attendanceGrid, grandTotal });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Serve built React frontend in production if it exists
const distPath = path.resolve(__dirname, '../client/dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`Attendance API & Web server listening on http://localhost:${PORT}`);
});
