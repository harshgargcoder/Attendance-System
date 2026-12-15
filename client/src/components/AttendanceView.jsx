import { useEffect, useState } from 'react';
import { Check, X, Search, Calendar, Lock, UserCheck, Shield } from 'lucide-react';
import { api } from '../api';

function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default function AttendanceView({ user }) {
  const isTeacher = user.role === 'teacher';
  const [selectedDate, setSelectedDate] = useState(todayISO());
  const [students, setStudents] = useState([]);
  const [records, setRecords] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      if (isTeacher) {
        const data = await api.getStudents(selectedDate);
        setStudents(data.students || []);
      } else {
        const data = await api.getAttendance();
        setRecords(data.records || []);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedDate, isTeacher]);

  const handleTeacherMark = async (studentId, status) => {
    setSavingId(studentId);
    setMessage('');
    setError('');
    try {
      await api.markAttendance({ studentId, date: selectedDate, status });
      setStudents((prev) =>
        prev.map((s) =>
          s.id === studentId ? { ...s, today_status: status, today_marked_by_role: 'teacher' } : s
        )
      );
      setMessage(`Updated attendance for ${selectedDate}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId(null);
    }
  };

  const handleBulkMark = async (status) => {
    if (students.length === 0) return;
    setSavingId('bulk');
    setMessage('');
    setError('');
    try {
      await api.bulkMarkAttendance(
        selectedDate,
        students.map((s) => ({ studentId: s.id, status }))
      );
      setMessage(`Marked all ${students.length} students as ${status} for ${selectedDate}.`);
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId(null);
    }
  };

  const handleStudentMarkPresent = async () => {
    setSavingId('self');
    setMessage('');
    setError('');
    try {
      await api.markAttendance({ status: 'present', date: todayISO() });
      setMessage('You are marked Present for today!');
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId(null);
    }
  };

  if (isTeacher) {
    const filtered = students.filter(
      (s) =>
        s.name.toLowerCase().includes(search.toLowerCase()) ||
        (s.roll_number || '').toLowerCase().includes(search.toLowerCase())
    );

    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Manage Class Attendance</h2>
            <p className="text-sm text-slate-500">
              Full teacher access: mark any student Present or Absent
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>
        </div>

        {/* Search & Bulk Actions */}
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-sm">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student by name or roll number..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => handleBulkMark('present')}
              disabled={savingId === 'bulk'}
              className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition disabled:opacity-60"
            >
              Mark All Present
            </button>
            <button
              onClick={() => handleBulkMark('absent')}
              disabled={savingId === 'bulk'}
              className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition disabled:opacity-60"
            >
              Mark All Absent
            </button>
          </div>
        </div>

        {message && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
            {message}
          </div>
        )}
        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
            {error}
          </div>
        )}

        {/* Roster List */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">Loading students...</div>
          ) : filtered.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No students match your search.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filtered.map((student) => (
                <div
                  key={student.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-indigo-100 text-indigo-700 font-bold text-sm flex items-center justify-center shrink-0">
                      {student.name.charAt(0)}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-slate-900">{student.name}</span>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">
                          {student.roll_number || 'N/A'}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-xs text-slate-500 mt-0.5">
                        <span>Overall: {student.attendance_rate}%</span>
                        {student.today_marked_by_role && (
                          <span className="inline-flex items-center gap-1 text-slate-400">
                            <Shield className="w-3 h-3" />
                            Marked by {student.today_marked_by_role}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleTeacherMark(student.id, 'present')}
                      disabled={savingId === student.id}
                      className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
                        student.today_status === 'present'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-400 hover:text-emerald-700'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      Present
                    </button>
                    <button
                      onClick={() => handleTeacherMark(student.id, 'absent')}
                      disabled={savingId === student.id}
                      className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
                        student.today_status === 'absent'
                          ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-rose-400 hover:text-rose-700'
                      }`}
                    >
                      <X className="w-3.5 h-3.5" />
                      Absent
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Student View
  const today = todayISO();
  const todayRecord = records.find((r) => r.date === today);
  const lockedByTeacher = todayRecord?.marked_by_role === 'teacher';

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">My Attendance</h2>
        <p className="text-sm text-slate-500">
          Mark yourself Present for today and review your attendance log
        </p>
      </div>

      {/* Student Check-In Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
              Today ({today})
            </span>
            {todayRecord && (
              <span
                className={`text-xs px-2.5 py-0.5 rounded-full font-semibold ${
                  todayRecord.status === 'present'
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-rose-100 text-rose-700'
                }`}
              >
                {todayRecord.status.toUpperCase()}
              </span>
            )}
          </div>
          <p className="text-sm font-semibold text-slate-900">
            {lockedByTeacher
              ? `Finalized as ${todayRecord.status} by Teacher`
              : todayRecord?.status === 'present'
              ? 'You have checked in as Present today'
              : 'You have not marked Present yet today'}
          </p>
          <p className="text-xs text-slate-500">
            Students can only mark Present. Absence or overrides are managed by your teacher.
          </p>
        </div>

        {lockedByTeacher ? (
          <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-semibold">
            <Lock className="w-4 h-4" />
            Teacher Finalized
          </div>
        ) : todayRecord?.status === 'present' ? (
          <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-semibold border border-emerald-200">
            <UserCheck className="w-4 h-4" />
            Present Today
          </div>
        ) : (
          <button
            onClick={handleStudentMarkPresent}
            disabled={savingId === 'self'}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition disabled:opacity-60"
          >
            <Check className="w-4 h-4" />
            {savingId === 'self' ? 'Marking...' : 'Mark Present'}
          </button>
        )}
      </div>

      {message && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
          {message}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {error}
        </div>
      )}

      {/* History List */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-900">Attendance History</h3>
        </div>
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading history...</div>
        ) : records.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No attendance records yet.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {records.map((rec) => (
              <div key={rec.id} className="px-5 py-3.5 flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{rec.date}</p>
                  <p className="text-xs text-slate-500">
                    Marked by {rec.marked_by_role === 'teacher' ? `Teacher (${rec.marked_by_name})` : 'Self'}
                  </p>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-semibold ${
                    rec.status === 'present'
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-rose-100 text-rose-700'
                  }`}
                >
                  {rec.status === 'present' ? 'Present' : 'Absent'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
