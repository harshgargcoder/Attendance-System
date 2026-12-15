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
  requireAuth,
  requireTeacher,
} from './auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4000);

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
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }
    const [rows] = await pool.execute(
      'SELECT id, name, email, password_hash, role, roll_number, department FROM users WHERE LOWER(email) = LOWER(?)',
      [String(email).trim()]
    );
    const user = rows[0];

    if (!user || !verifyPassword(String(password), user.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const token = signToken(user);
    const { password_hash: _ignored, ...safeUser } = user;
    res.json({ token, user: safeUser });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password, role = 'student', rollNumber = null, department = 'Computer Science' } = req.body || {};
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required' });
    }
    if (!['student', 'teacher'].includes(role)) {
      return res.status(400).json({ error: 'Role must be student or teacher' });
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

    const [info] = await pool.execute(
      'INSERT INTO users (name, email, password_hash, role, roll_number, department) VALUES (?, ?, ?, ?, ?, ?)',
      [
        String(name).trim(),
        String(email).trim().toLowerCase(),
        hashPassword(String(password)),
        role,
        role === 'student' ? (rollNumber ? String(rollNumber).trim() : `CS-${Math.floor(200 + Math.random() * 800)}`) : null,
        String(department).trim() || 'Computer Science',
      ]
    );

    const [users] = await pool.execute(
      'SELECT id, name, email, role, roll_number, department FROM users WHERE id = ?',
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

// -------------------- Students (Teacher only) --------------------
app.get('/api/students', requireAuth(pool), requireTeacher, async (req, res) => {
  try {
    const date = req.query.date ? String(req.query.date) : formatDateISO(new Date());
    const [students] = await pool.execute(
      `SELECT
        u.id,
        u.name,
        u.email,
        u.roll_number,
        u.department,
        a.status AS today_status,
        a.marked_by_role AS today_marked_by_role,
        a.note AS today_note,
        (SELECT COUNT(*) FROM attendance WHERE student_id = u.id AND status = 'present') AS present_count,
        (SELECT COUNT(*) FROM attendance WHERE student_id = u.id) AS total_count
      FROM users u
      LEFT JOIN attendance a ON a.student_id = u.id AND a.date = ?
      WHERE u.role = 'student'
      ORDER BY u.roll_number ASC, u.name ASC`,
      [date]
    );

    res.json({
      date,
      students: students.map((s) => ({
        ...s,
        present_count: Number(s.present_count || 0),
        total_count: Number(s.total_count || 0),
        attendance_rate:
          Number(s.total_count) > 0
            ? Math.round((Number(s.present_count) / Number(s.total_count)) * 100)
            : 0,
      })),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------- Attendance --------------------
app.get('/api/attendance', requireAuth(pool), async (req, res) => {
  try {
    const date = req.query.date ? String(req.query.date) : null;
    const studentIdParam = req.query.studentId ? Number(req.query.studentId) : null;

    if (req.user.role === 'student') {
      const [rows] = date
        ? await pool.execute(
            `SELECT a.*, u.name AS student_name, u.roll_number, m.name AS marked_by_name
             FROM attendance a
             JOIN users u ON u.id = a.student_id
             JOIN users m ON m.id = a.marked_by
             WHERE a.student_id = ? AND a.date = ?
             ORDER BY a.date DESC`,
            [req.user.id, date]
          )
        : await pool.execute(
            `SELECT a.*, u.name AS student_name, u.roll_number, m.name AS marked_by_name
             FROM attendance a
             JOIN users u ON u.id = a.student_id
             JOIN users m ON m.id = a.marked_by
             WHERE a.student_id = ?
             ORDER BY a.date DESC
             LIMIT 60`,
            [req.user.id]
          );

      return res.json({ records: rows });
    }

    let query = `
      SELECT a.*, u.name AS student_name, u.roll_number, m.name AS marked_by_name
      FROM attendance a
      JOIN users u ON u.id = a.student_id
      JOIN users m ON m.id = a.marked_by
      WHERE 1=1
    `;
    const params = [];
    if (date) {
      query += ' AND a.date = ?';
      params.push(date);
    }
    if (studentIdParam) {
      query += ' AND a.student_id = ?';
      params.push(studentIdParam);
    }
    query += ' ORDER BY a.date DESC, u.roll_number ASC LIMIT 200';

    const [rows] = await pool.execute(query, params);
    res.json({ records: rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/attendance/mark', requireAuth(pool), async (req, res) => {
  try {
    const { studentId, date, status, note = '' } = req.body || {};
    const targetDate = date ? String(date) : formatDateISO(new Date());

    if (!['present', 'absent'].includes(status)) {
      return res.status(400).json({ error: 'Status must be present or absent' });
    }

    const targetStudentId = studentId ? Number(studentId) : req.user.id;

    if (req.user.role === 'student') {
      if (targetStudentId !== req.user.id) {
        return res.status(403).json({ error: 'Students can only mark their own attendance' });
      }
      if (status !== 'present') {
        return res.status(403).json({ error: 'Students can only mark themselves as present' });
      }
      const todayStr = formatDateISO(new Date());
      if (targetDate !== todayStr) {
        return res.status(403).json({ error: 'Students can only mark present for today' });
      }

      const [existingRows] = await pool.execute(
        'SELECT id, status, marked_by_role FROM attendance WHERE student_id = ? AND date = ?',
        [targetStudentId, targetDate]
      );
      const existing = existingRows[0];

      if (existing && existing.marked_by_role === 'teacher') {
        return res.status(403).json({
          error: `Attendance for ${targetDate} was already finalized as "${existing.status}" by a teacher`,
        });
      }
    } else {
      const [students] = await pool.execute(
        "SELECT id FROM users WHERE id = ? AND role = 'student'",
        [targetStudentId]
      );
      if (students.length === 0) {
        return res.status(404).json({ error: 'Student not found' });
      }
    }

    await pool.execute(
      `INSERT INTO attendance (student_id, date, status, marked_by, marked_by_role, note)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         status = VALUES(status),
         marked_by = VALUES(marked_by),
         marked_by_role = VALUES(marked_by_role),
         note = VALUES(note),
         updated_at = CURRENT_TIMESTAMP`,
      [targetStudentId, targetDate, status, req.user.id, req.user.role, String(note || '').trim()]
    );

    const [records] = await pool.execute(
      `SELECT a.*, u.name AS student_name, u.roll_number
       FROM attendance a
       JOIN users u ON u.id = a.student_id
       WHERE a.student_id = ? AND a.date = ?`,
      [targetStudentId, targetDate]
    );

    res.json({ record: records[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/attendance/bulk', requireAuth(pool), requireTeacher, async (req, res) => {
  const { date, entries } = req.body || {};
  const targetDate = date ? String(date) : formatDateISO(new Date());
  if (!Array.isArray(entries) || entries.length === 0) {
    return res.status(400).json({ error: 'entries array is required' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const item of entries) {
      if (!item.studentId || !['present', 'absent'].includes(item.status)) {
        throw new Error('Invalid entry in bulk attendance payload');
      }
      await conn.execute(
        `INSERT INTO attendance (student_id, date, status, marked_by, marked_by_role, note)
         VALUES (?, ?, ?, ?, 'teacher', ?)
         ON DUPLICATE KEY UPDATE
           status = VALUES(status),
           marked_by = VALUES(marked_by),
           marked_by_role = 'teacher',
           note = VALUES(note),
           updated_at = CURRENT_TIMESTAMP`,
        [Number(item.studentId), targetDate, item.status, req.user.id, String(item.note || '')]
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

// -------------------- Leave Requests --------------------
app.get('/api/leaves', requireAuth(pool), async (req, res) => {
  try {
    const statusFilter = req.query.status ? String(req.query.status) : null;
    let query = `
      SELECT l.*,
        s.name AS student_name,
        s.roll_number AS student_roll_number,
        s.email AS student_email,
        r.name AS reviewed_by_name
      FROM leave_requests l
      JOIN users s ON s.id = l.student_id
      LEFT JOIN users r ON r.id = l.reviewed_by
      WHERE 1=1
    `;
    const params = [];

    if (req.user.role === 'student') {
      query += ' AND l.student_id = ?';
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
    const { startDate, endDate, reason } = req.body || {};
    if (!startDate || !endDate || !reason || !String(reason).trim()) {
      return res.status(400).json({ error: 'Start date, end date, and reason are required' });
    }
    if (String(endDate) < String(startDate)) {
      return res.status(400).json({ error: 'End date cannot be before start date' });
    }

    const [info] = await pool.execute(
      `INSERT INTO leave_requests (student_id, start_date, end_date, reason, status)
       VALUES (?, ?, ?, ?, 'pending')`,
      [req.user.id, String(startDate), String(endDate), String(reason).trim()]
    );

    const [leaves] = await pool.execute(
      `SELECT l.*, s.name AS student_name, s.roll_number AS student_roll_number
       FROM leave_requests l
       JOIN users s ON s.id = l.student_id
       WHERE l.id = ?`,
      [info.insertId]
    );

    res.status(201).json({ leave: leaves[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/leaves/:id/review', requireAuth(pool), requireTeacher, async (req, res) => {
  try {
    const leaveId = Number(req.params.id);
    const { status, reviewNote = '' } = req.body || {};
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Review status must be approved or rejected' });
    }

    const [existingRows] = await pool.execute('SELECT * FROM leave_requests WHERE id = ?', [leaveId]);
    if (existingRows.length === 0) {
      return res.status(404).json({ error: 'Leave request not found' });
    }

    await pool.execute(
      `UPDATE leave_requests
       SET status = ?, reviewed_by = ?, review_note = ?, reviewed_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [status, req.user.id, String(reviewNote || '').trim(), leaveId]
    );

    const [updatedRows] = await pool.execute(
      `SELECT l.*, s.name AS student_name, s.roll_number AS student_roll_number, r.name AS reviewed_by_name
       FROM leave_requests l
       JOIN users s ON s.id = l.student_id
       LEFT JOIN users r ON r.id = l.reviewed_by
       WHERE l.id = ?`,
      [leaveId]
    );

    res.json({ leave: updatedRows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// -------------------- Dashboard & Graph Analytics --------------------
app.get('/api/dashboard/stats', requireAuth(pool), async (req, res) => {
  try {
    const today = formatDateISO(new Date());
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

    if (req.user.role === 'teacher') {
      const [[{ totalStudents }]] = await pool.query(
        "SELECT COUNT(*) AS totalStudents FROM users WHERE role = 'student'"
      );
      const [[todayCounts]] = await pool.execute(
        `SELECT
          SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present_today,
          SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absent_today
         FROM attendance WHERE date = ?`,
        [today]
      );

      const presentToday = Number(todayCounts.present_today || 0);
      const absentToday = Number(todayCounts.absent_today || 0);
      const unmarkedToday = Math.max(Number(totalStudents) - presentToday - absentToday, 0);

      const [[{ pendingLeaves }]] = await pool.query(
        "SELECT COUNT(*) AS pendingLeaves FROM leave_requests WHERE status = 'pending'"
      );

      const [[overall]] = await pool.query(
        `SELECT
          SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present_total,
          COUNT(*) AS total_records
         FROM attendance`
      );

      const presentTotal = Number(overall.present_total || 0);
      const totalRecords = Number(overall.total_records || 0);
      const absentTotal = totalRecords - presentTotal;
      const overallRate = totalRecords > 0 ? Math.round((presentTotal / totalRecords) * 100) : 0;

      const [trendRows] = await pool.execute(
        `SELECT date,
          SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present,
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
        const absent = Number(row?.absent || 0);
        const total = present + absent;
        return {
          date,
          label,
          present,
          absent,
          rate: total > 0 ? Math.round((present / total) * 100) : 0,
        };
      });

      const [studentRateRows] = await pool.query(
        `SELECT u.id, u.name, u.roll_number,
          SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) AS present,
          SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) AS absent,
          COUNT(a.id) AS total
         FROM users u
         LEFT JOIN attendance a ON a.student_id = u.id
         WHERE u.role = 'student'
         GROUP BY u.id
         ORDER BY u.roll_number ASC`
      );

      const studentRates = studentRateRows.map((s) => ({
        ...s,
        present: Number(s.present || 0),
        absent: Number(s.absent || 0),
        total: Number(s.total || 0),
        rate: Number(s.total) > 0 ? Math.round((Number(s.present || 0) / Number(s.total)) * 100) : 0,
      }));

      return res.json({
        role: 'teacher',
        today,
        summary: {
          totalStudents: Number(totalStudents),
          presentToday,
          absentToday,
          unmarkedToday,
          pendingLeaves: Number(pendingLeaves),
          overallRate,
        },
        statusBreakdown: [
          { name: 'Present', value: presentTotal },
          { name: 'Absent', value: absentTotal },
        ],
        dailyTrend,
        studentRates,
      });
    }

    // Student dashboard stats
    const [[myOverall]] = await pool.execute(
      `SELECT
        SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present_days,
        SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absent_days,
        COUNT(*) AS total_days
       FROM attendance WHERE student_id = ?`,
      [req.user.id]
    );

    const [todayRows] = await pool.execute(
      'SELECT status, marked_by_role FROM attendance WHERE student_id = ? AND date = ?',
      [req.user.id, today]
    );
    const todayRecord = todayRows[0];

    const [[leaveCounts]] = await pool.execute(
      `SELECT
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved,
        SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejected
       FROM leave_requests WHERE student_id = ?`,
      [req.user.id]
    );

    const presentDays = Number(myOverall.present_days || 0);
    const absentDays = Number(myOverall.absent_days || 0);
    const totalDays = Number(myOverall.total_days || 0);
    const attendanceRate = totalDays > 0 ? Math.round((presentDays / totalDays) * 100) : 0;

    const [myTrendRows] = await pool.execute(
      'SELECT date, status FROM attendance WHERE student_id = ? AND date >= ?',
      [req.user.id, startDate]
    );
    const myTrendMap = new Map(myTrendRows.map((r) => [r.date, r.status]));

    const dailyTrend = dateList.map(({ date, label }) => {
      const status = myTrendMap.get(date);
      return {
        date,
        label,
        present: status === 'present' ? 1 : 0,
        absent: status === 'absent' ? 1 : 0,
        rate: status === 'present' ? 100 : status === 'absent' ? 0 : null,
      };
    });

    res.json({
      role: 'student',
      today,
      summary: {
        presentDays,
        absentDays,
        totalDays,
        attendanceRate,
        todayStatus: todayRecord?.status || 'unmarked',
        todayMarkedByRole: todayRecord?.marked_by_role || null,
        pendingLeaves: Number(leaveCounts.pending || 0),
        approvedLeaves: Number(leaveCounts.approved || 0),
        rejectedLeaves: Number(leaveCounts.rejected || 0),
      },
      statusBreakdown: [
        { name: 'Present', value: presentDays },
        { name: 'Absent', value: absentDays },
      ],
      dailyTrend,
    });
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
