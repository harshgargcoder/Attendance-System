import { useEffect, useState } from 'react';
import {
  UserCog,
  UserPlus,
  ClipboardPlus,
  CheckCircle2,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../api';

function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default function HRProfileView({ user, onUserUpdated }) {
  // 1. HR Profile state
  const [name, setName] = useState(user.name || '');
  const [email, setEmail] = useState(user.email || '');
  const [employeeCode, setEmployeeCode] = useState(user.employee_code || '');
  const [department, setDepartment] = useState(user.department || 'Human Resources');
  const [newPassword, setNewPassword] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');

  // 2. Add Employee state
  const [empName, setEmpName] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empCode, setEmpCode] = useState('');
  const [empDept, setEmpDept] = useState('Engineering');
  const [empDesignation, setEmpDesignation] = useState('');
  const [empPhone, setEmpPhone] = useState('');
  const [empPassword, setEmpPassword] = useState('admin123');
  const [savingEmp, setSavingEmp] = useState(false);
  const [empMsg, setEmpMsg] = useState('');
  const [empErr, setEmpErr] = useState('');

  // 3. Add / Log Attendance Data state
  const [employees, setEmployees] = useState([]);
  const [attEmpId, setAttEmpId] = useState('');
  const [attDate, setAttDate] = useState(todayISO());
  const [attStatus, setAttStatus] = useState('present');
  const [attEntry, setAttEntry] = useState('09:00');
  const [attExit, setAttExit] = useState('');
  const [attGpOut, setAttGpOut] = useState('');
  const [attGpIn, setAttGpIn] = useState('');
  const [attGpReason, setAttGpReason] = useState('');
  const [attGpApprover, setAttGpApprover] = useState(user.name || '');
  const [attNote, setAttNote] = useState('');
  const [savingAtt, setSavingAtt] = useState(false);
  const [attMsg, setAttMsg] = useState('');
  const [attErr, setAttErr] = useState('');

  const loadEmployees = async () => {
    try {
      const data = await api.getEmployees();
      const list = data.employees || [];
      setEmployees(list);
      if (list.length > 0 && !attEmpId) {
        setAttEmpId(String(list[0].id));
      }
      // Suggest next YY-1xx code
      const maxNum = list.reduce((max, e) => {
        const m = /^YY-(\d+)$/i.exec(e.employee_code || '');
        return m ? Math.max(max, Number(m[1])) : max;
      }, 105);
      if (!empCode) setEmpCode(`YY-${maxNum + 1}`);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadEmployees();
  }, []);

  const handleProfileSave = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg('');
    setProfileErr('');
    try {
      const payload = { name, email, employeeCode, department };
      if (newPassword.trim()) payload.newPassword = newPassword.trim();
      const res = await api.updateProfile(payload);
      onUserUpdated(res.user);
      setNewPassword('');
      setProfileMsg('HR profile updated successfully!');
    } catch (err) {
      setProfileErr(err.message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddEmployee = async (e) => {
    e.preventDefault();
    setSavingEmp(true);
    setEmpMsg('');
    setEmpErr('');
    try {
      const res = await api.createEmployee({
        name: empName,
        email: empEmail,
        employeeCode: empCode,
        department: empDept,
        designation: empDesignation,
        phone: empPhone,
        password: empPassword || 'admin123',
      });
      setEmpMsg(
        `Added employee ${res.employee.name} (${res.employee.employee_code}). They can now sign in with code "${res.employee.employee_code}" and password "${empPassword || 'admin123'}".`
      );
      setEmpName('');
      setEmpEmail('');
      setEmpCode('');
      setEmpDesignation('');
      setEmpPhone('');
      await loadEmployees();
    } catch (err) {
      setEmpErr(err.message);
    } finally {
      setSavingEmp(false);
    }
  };

  const handleAddAttendanceRecord = async (e) => {
    e.preventDefault();
    if (!attEmpId) return;
    setSavingAtt(true);
    setAttMsg('');
    setAttErr('');
    try {
      await api.markAttendance({
        employeeId: Number(attEmpId),
        date: attDate,
        status: attStatus,
        entryTime: attEntry || '',
        exitTime: attExit || '',
        gatePassOut: attGpOut || '',
        gatePassIn: attGpIn || '',
        gatePassReason: attGpReason || '',
        gatePassApprovedBy: attGpApprover || '',
        note: attNote || '',
      });
      setAttMsg(`Attendance & gate pass record saved for ${attDate}.`);
      setAttNote('');
    } catch (err) {
      setAttErr(err.message);
    } finally {
      setSavingAtt(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">HR Profile &amp; Data Management</h2>
        <p className="text-sm text-slate-500">
          View or edit your HR profile, add new employees, and log attendance or break records
        </p>
      </div>

      {/* 1. My HR Profile */}
      <form
        onSubmit={handleProfileSave}
        className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-4"
      >
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white font-bold text-lg flex items-center justify-center">
              {(user.name || 'H').charAt(0)}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-900">My HR Profile</h3>
                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-semibold">
                  <ShieldCheck className="w-3 h-3" />
                  HR
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Code: {user.employee_code || 'N/A'} · {user.department}
              </p>
            </div>
          </div>
        </div>

        {profileMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {profileMsg}
          </div>
        )}
        {profileErr && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
            {profileErr}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">HR Code</label>
            <input
              type="text"
              value={employeeCode}
              onChange={(e) => setEmployeeCode(e.target.value)}
              placeholder="HR-001"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Department</label>
            <input
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              New Password (leave blank to keep current)
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 6 characters..."
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition disabled:opacity-60"
          >
            <UserCog className="w-4 h-4" />
            {savingProfile ? 'Saving...' : 'Save HR Profile'}
          </button>
        </div>
      </form>

      {/* 2. Add New Employee */}
      <form
        onSubmit={handleAddEmployee}
        className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-4"
      >
        <div className="flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-indigo-600" />
          <h3 className="text-sm font-bold text-slate-900">Add New Employee</h3>
        </div>

        {empMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
            {empMsg}
          </div>
        )}
        {empErr && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
            {empErr}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name *</label>
            <input
              type="text"
              required
              value={empName}
              onChange={(e) => setEmpName(e.target.value)}
              placeholder="Rohan Verma"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Employee Code *
            </label>
            <input
              type="text"
              required
              value={empCode}
              onChange={(e) => setEmpCode(e.target.value)}
              placeholder="YY-106"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Email *</label>
            <input
              type="email"
              required
              value={empEmail}
              onChange={(e) => setEmpEmail(e.target.value)}
              placeholder="rohan@company.com"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Department</label>
            <input
              type="text"
              value={empDept}
              onChange={(e) => setEmpDept(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Designation</label>
            <input
              type="text"
              value={empDesignation}
              onChange={(e) => setEmpDesignation(e.target.value)}
              placeholder="Software Engineer"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Phone</label>
            <input
              type="text"
              value={empPhone}
              onChange={(e) => setEmpPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Temporary Login Password *
            </label>
            <input
              type="text"
              required
              value={empPassword}
              onChange={(e) => setEmpPassword(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingEmp}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition disabled:opacity-60"
          >
            <UserPlus className="w-4 h-4" />
            {savingEmp ? 'Adding...' : 'Add Employee'}
          </button>
        </div>
      </form>

      {/* 3. Add / Log Attendance & Break Data */}
      <form
        onSubmit={handleAddAttendanceRecord}
        className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-4"
      >
        <div className="flex items-center gap-2">
          <ClipboardPlus className="w-4 h-4 text-indigo-600" />
          <h3 className="text-sm font-bold text-slate-900">
            Add Attendance &amp; Gate Pass Record
          </h3>
        </div>

        {attMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
            {attMsg}
          </div>
        )}
        {attErr && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
            {attErr}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Employee</label>
            <select
              value={attEmpId}
              onChange={(e) => setAttEmpId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.employee_code} — {emp.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Date</label>
            <input
              type="date"
              required
              value={attDate}
              onChange={(e) => setAttDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Status</label>
            <select
              value={attStatus}
              onChange={(e) => setAttStatus(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="present">Present (Full Day)</option>
              <option value="half_day">Half Day</option>
              <option value="absent">Absent</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Entry Time (Morning 09:00 AM)
            </label>
            <input
              type="time"
              value={attEntry}
              onChange={(e) => setAttEntry(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Exit Time (Office End 05:30 PM)
            </label>
            <input
              type="time"
              value={attExit}
              onChange={(e) => setAttExit(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Gate Pass Out
            </label>
            <input
              type="time"
              value={attGpOut}
              onChange={(e) => setAttGpOut(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Gate Pass In
            </label>
            <input
              type="time"
              value={attGpIn}
              onChange={(e) => setAttGpIn(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Gate Pass Reason
            </label>
            <input
              type="text"
              value={attGpReason}
              onChange={(e) => setAttGpReason(e.target.value)}
              placeholder="Reason..."
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Approved By (Name)
            </label>
            <input
              type="text"
              value={attGpApprover}
              onChange={(e) => setAttGpApprover(e.target.value)}
              placeholder="Approver name..."
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">HR Note</label>
            <input
              type="text"
              value={attNote}
              onChange={(e) => setAttNote(e.target.value)}
              placeholder="Optional note..."
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingAtt}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition disabled:opacity-60"
          >
            <ClipboardPlus className="w-4 h-4" />
            {savingAtt ? 'Saving...' : 'Save Attendance Data'}
          </button>
        </div>
      </form>
    </div>
  );
}
