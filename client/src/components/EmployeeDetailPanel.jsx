import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Mail,
  Building2,
  CalendarDays,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Pencil,
  CalendarCheck,
  User,
  Briefcase,
  DoorOpen,
  FileText,
  History,
  Printer,
  Wallet,
} from 'lucide-react';
import { api } from '../api';
import AttendanceCalendar from './AttendanceCalendar';
import Pagination from './Pagination';
import { calculateOvertimeMinutes, formatOvertimeLabel } from '../utils/overtime';
import { isMobileWebView, shareOrDownloadFile } from '../utils/exportFile';

function currentMonthISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function formatDuration(mins) {
  if (mins == null) return '—';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

export default function EmployeeDetailPanel({ employeeIdOrCode, onBack }) {
  const [month, setMonth] = useState(currentMonthISO());
  const [rateScope, setRateScope] = useState('monthly');
  const [data, setData] = useState(null);
  const [birthdays, setBirthdays] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [detailPage, setDetailPage] = useState(1);
  const [subTab, setSubTab] = useState(
    () => sessionStorage.getItem('hrams_emp_detail_tab') || 'attendance'
  );

  useEffect(() => {
    sessionStorage.setItem('hrams_emp_detail_tab', subTab);
  }, [subTab]);

  // Manual Update Attendance & Time form (HR)
  const [markDate, setMarkDate] = useState(todayISO());
  const [markStatus, setMarkStatus] = useState('present');
  const [markEntryTime, setMarkEntryTime] = useState('09:00');
  const [markExitTime, setMarkExitTime] = useState('');
  const [markShift, setMarkShift] = useState('General (09:00 - 17:30)');
  const [markNote, setMarkNote] = useState('');
  const [markingAtt, setMarkingAtt] = useState(false);
  const [markMsg, setMarkMsg] = useState('');

  // HR Profile Adjustment form
  const [fullDayDelta, setFullDayDelta] = useState(0);
  const [halfDayDelta, setHalfDayDelta] = useState(0);
  const [absentDelta, setAbsentDelta] = useState(0);
  const [adjReason, setAdjReason] = useState('');
  const [savingAdj, setSavingAdj] = useState(false);
  const [adjMessage, setAdjMessage] = useState('');
  const [editingProfile, setEditingProfile] = useState(false);

  // Per-employee Payroll tab state
  const [payrollRow, setPayrollRow] = useState(null);
  const [payrollDaysInMonth, setPayrollDaysInMonth] = useState(30);
  const [payrollLoading, setPayrollLoading] = useState(false);
  const [payrollSaving, setPayrollSaving] = useState(false);
  const [payrollMsg, setPayrollMsg] = useState('');
  const [payrollErr, setPayrollErr] = useState('');
  const [payForm, setPayForm] = useState({
    baseSalary: '',
    bonusDays: '',
    bonusAmount: '',
    otHours: '',
    otPay: '',
    extraDeduction: '',
    extraAllowance: '',
    note: '',
  });

  const loadEmployeePayroll = async (empId, ym) => {
    if (!empId) return;
    setPayrollLoading(true);
    setPayrollErr('');
    try {
      const rep = await api.getMonthlyHRReport(ym);
      setPayrollDaysInMonth(rep?.daysInMonth || 30);
      const row = (rep?.rows || []).find((r) => r.id === empId) || null;
      setPayrollRow(row);
      if (row) {
        const ov = row.overrideData || {};
        setPayForm({
          baseSalary: ov.baseSalary ?? row.salary ?? '',
          bonusDays: ov.bonusDays ?? row.attendanceExtraDays ?? '',
          bonusAmount: ov.bonusAmount ?? '',
          otHours: ov.otHours ?? row.otHours ?? '',
          otPay: ov.otPay ?? '',
          extraDeduction: ov.extraDeduction ?? '',
          extraAllowance: ov.extraAllowance ?? '',
          note: ov.note ?? '',
        });
      }
    } catch (err) {
      setPayrollErr(err.message || 'Failed to load payroll');
    } finally {
      setPayrollLoading(false);
    }
  };

  useEffect(() => {
    if (subTab === 'payroll' && data?.employee?.id) {
      loadEmployeePayroll(data.employee.id, month);
    }
  }, [subTab, month, data?.employee?.id]);

  const handleSaveEmployeePayroll = async (e) => {
    e.preventDefault();
    if (!data?.employee?.id) return;
    setPayrollSaving(true);
    setPayrollMsg('');
    setPayrollErr('');
    try {
      await api.savePayrollOverride(month, data.employee.id, {
        baseSalary: payForm.baseSalary === '' ? null : Number(payForm.baseSalary),
        bonusDays: payForm.bonusDays === '' ? null : Number(payForm.bonusDays),
        bonusAmount: payForm.bonusAmount === '' ? null : Number(payForm.bonusAmount),
        otHours: payForm.otHours === '' ? null : Number(payForm.otHours),
        otPay: payForm.otPay === '' ? null : Number(payForm.otPay),
        extraDeduction: payForm.extraDeduction === '' ? 0 : Number(payForm.extraDeduction),
        extraAllowance: payForm.extraAllowance === '' ? 0 : Number(payForm.extraAllowance),
        note: String(payForm.note || '').trim(),
      });
      setPayrollMsg(`Payroll saved for ${data.employee.name} (${month}).`);
      await loadEmployeePayroll(data.employee.id, month);
    } catch (err) {
      setPayrollErr(err.message || 'Failed to save payroll');
    } finally {
      setPayrollSaving(false);
    }
  };

  const handleResetEmployeePayroll = async () => {
    if (!data?.employee?.id) return;
    setPayrollSaving(true);
    setPayrollMsg('');
    setPayrollErr('');
    try {
      await api.savePayrollOverride(month, data.employee.id, null);
      setPayrollMsg(`Payroll reset to auto-calculation (${month}).`);
      await loadEmployeePayroll(data.employee.id, month);
    } catch (err) {
      setPayrollErr(err.message || 'Failed to reset payroll');
    } finally {
      setPayrollSaving(false);
    }
  };

  const fmtINR = (v) =>
    `₹${Number(v || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [sendingReset, setSendingReset] = useState(false);

  const handleSendPasswordReset = async () => {
    if (!data?.employee?.email) return;
    if (!window.confirm(`Send a password reset link to ${data.employee.email}?`)) return;
    setSendingReset(true);
    setProfileMsg('');
    setError('');
    try {
      await api.sendEmployeePasswordReset(data.employee.email);
      setProfileMsg(`Password reset email sent to ${data.employee.email}.`);
    } catch (err) {
      setError(err.message || 'Failed to send password reset email');
    } finally {
      setSendingReset(false);
    }
  };
  const [profileForm, setProfileForm] = useState({
    category: 'S',
    factory: 'YYU',
    name: '',
    father_name: '',
    employee_code: '',
    date_of_birth: '',
    department: '',
    joining_date: '',
    shift_name: 'General (09:00 - 17:30)',
    working_experience: '',
    skill_level: '',
    designation: '',
    qualification: '',
    address: '',
    phone: '',
    bank_details: '',
    salary: '',
    nationality: 'Indian',
    gender: '',
    marital_status: '',
    employment_status: 'active',
    document_1: '',
    document_1_name: '',
    document_2: '',
    document_2_name: '',
    photo_url: '',
    photo_name: '',
  });

  const handleFilePick = (file, urlKey, nameKey, maxKb = 700) => {
    if (!file) return;
    if (file.size > maxKb * 1024) {
      setError(`File is larger than ${maxKb} KB. Please use the Document Link option (Google Drive / URL) for large files.`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setProfileForm((prev) => ({
        ...prev,
        [urlKey]: String(reader.result || ''),
        [nameKey]: file.name,
      }));
      setError('');
    };
    reader.readAsDataURL(file);
  };

  const loadDetails = () => {
    setLoading(true);
    setError('');
    return Promise.all([
      api.getEmployeeDetails(employeeIdOrCode, month),
      api.getHolidays().catch(() => ({ birthdays: [] })),
    ])
      .then(([res, holRes]) => {
        setData(res);
        setBirthdays(holRes.birthdays || []);
        setHolidays(holRes.holidays || []);
        if (res?.employee?.shift_name) {
          setMarkShift(res.employee.shift_name);
        }
        if (res?.employee) {
          const e = res.employee;
          setProfileForm({
            category: e.category || 'S',
            factory: e.factory || 'YYU',
            name: e.name || '',
            father_name: e.father_name || '',
            employee_code: e.employee_code || '',
            date_of_birth: e.date_of_birth || '',
            department: e.department || 'Engineering',
            joining_date: e.joining_date || '',
            shift_name: e.shift_name || 'General (09:00 - 17:30)',
            working_experience: e.working_experience || '',
            skill_level: e.skill_level || '',
            designation: e.designation || '',
            qualification: e.qualification || '',
            address: e.address || '',
            phone: e.phone || '',
            bank_details: e.bank_details || '',
            salary: e.salary != null ? String(e.salary) : '',
            nationality: e.nationality || 'Indian',
            gender: e.gender || '',
            marital_status: e.marital_status || '',
            employment_status: e.employment_status || 'active',
            document_1: e.document_1 || '',
            document_1_name: e.document_1_name || '',
            document_2: e.document_2 || '',
            document_2_name: e.document_2_name || '',
            photo_url: e.photo_url || '',
            photo_name: e.photo_name || '',
          });
        }
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setDetailPage(1);
    loadDetails();
  }, [employeeIdOrCode, month]);

  useEffect(() => {
    const existing = (data?.attendanceRecords || []).find((r) => r.date === markDate);
    if (existing) {
      setMarkStatus(existing.status || 'present');
      setMarkEntryTime(existing.entry_time || '');
      setMarkExitTime(existing.exit_time || '');
      setMarkNote(existing.note || '');
    } else {
      setMarkStatus('present');
      setMarkEntryTime('09:00');
      setMarkExitTime('');
      setMarkNote('');
    }
  }, [markDate, data]);

  const handleManualMark = async (e) => {
    e.preventDefault();
    if (!data?.employee?.id) return;
    setMarkingAtt(true);
    setMarkMsg('');
    setError('');
    try {
      const res = await api.markAttendance({
        employeeId: data.employee.id,
        date: markDate,
        status: markStatus,
        entryTime: markStatus === 'absent' ? '' : markEntryTime || '',
        exitTime: markStatus === 'absent' ? '' : markExitTime || '',
        note: markNote.trim() || `Manual HR update (${markShift})`,
      });
      const finalSt = res?.record?.status || markStatus;
      setMarkMsg(`Attendance updated (${finalSt.replace('_', ' ')}) for ${markDate}.`);
      await loadDetails();
    } catch (err) {
      setError(err.message);
    } finally {
      setMarkingAtt(false);
    }
  };

  const handleSaveProfileDetails = async (e) => {
    e.preventDefault();
    if (!data?.employee?.id) return;
    setSavingProfile(true);
    setProfileMsg('');
    setError('');
    try {
      await api.updateEmployee(data.employee.id, profileForm);
      setProfileMsg('Employee details updated.');
      setEditingProfile(false);
      await loadDetails();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAdjustmentSubmit = async (e) => {
    e.preventDefault();
    setSavingAdj(true);
    setAdjMessage('');
    setError('');
    try {
      await api.adjustEmployeeProfile(employeeIdOrCode, {
        fullDayDelta: Number(fullDayDelta),
        halfDayDelta: Number(halfDayDelta),
        absentDelta: Number(absentDelta),
        reason: adjReason,
      });
      setFullDayDelta(0);
      setHalfDayDelta(0);
      setAbsentDelta(0);
      setAdjReason('');
      setAdjMessage('Employee profile updated with valid reason.');
      await loadDetails();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingAdj(false);
    }
  };

  const handlePrintOrShareDoc = async (title, bodyHtml) => {
    const html = `<html><head><meta charset="utf-8"><title>${title}</title><style>body{font-family:Arial,sans-serif;padding:32px;color:#0f172a}h1{font-size:20px;margin-bottom:4px;color:#4338ca}p.sub{color:#64748b;font-size:12px;margin-top:0}.box{border:1px solid #cbd5e1;border-radius:12px;padding:18px;margin-top:16px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;font-size:13px}.label{color:#64748b;font-size:11px;text-transform:uppercase}.val{font-weight:700;margin-top:2px}</style></head><body>${bodyHtml}</body></html>`;
    if (isMobileWebView()) {
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const safeName = `${title.replace(/[^a-z0-9-_]+/gi, '-')}.html`;
      await shareOrDownloadFile(blob, safeName, title);
      return;
    }
    const win = window.open('', '_blank', 'width=800,height=600');
    if (!win) return;
    win.document.write(html);
    win.document.close();
    win.print();
  };

  const gatePassRecords = (data?.attendanceRecords || []).filter((r) => r.gate_pass_out);

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition shadow-sm"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Employee Roster
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 py-1">
            <label className="text-[11px] font-semibold text-slate-500">Month:</label>
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="text-xs font-semibold text-slate-700 focus:outline-none bg-transparent"
            />
          </div>
          <button
            type="button"
            disabled={sendingReset}
            onClick={handleSendPasswordReset}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800 hover:bg-amber-100 shadow-sm disabled:opacity-50"
            title="Send Firebase password reset email to this employee"
          >
            {sendingReset ? 'Sending...' : 'Reset Password'}
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('profile');
              setEditingProfile((v) => (subTab === 'profile' ? !v : true));
              setProfileMsg('');
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold shadow-sm transition ${
              subTab === 'profile' && editingProfile
                ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Pencil className="w-3.5 h-3.5" />
            {subTab === 'profile' && editingProfile ? 'Cancel Edit' : 'Edit / Adjust'}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('attendance')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 shadow-sm"
          >
            <CalendarCheck className="w-3.5 h-3.5" />
            Mark Attendance
          </button>
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          Loading employee details...
        </div>
      ) : error ? (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl p-4 text-sm font-medium">
          {error}
        </div>
      ) : data ? (
        <>
          {/* Employee Profile Summary Header Card */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
            <div className="lg:col-span-5 flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-indigo-600 text-white font-bold text-xl flex items-center justify-center shrink-0">
                {data.employee.name
                  .split(' ')
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg font-bold text-slate-900 truncate">{data.employee.name}</h2>
                  <span
                    className={`text-xs px-2.5 py-0.5 rounded-full font-bold ${
                      String(data.employee.category || 'S').toUpperCase() === 'W'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-indigo-100 text-indigo-700'
                    }`}
                  >
                    {data.employee.employee_code || 'N/A'} ({String(data.employee.category || 'S').toUpperCase() === 'W' ? 'W' : 'S'})
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1">
                  <span className="inline-flex items-center gap-1 truncate">
                    <Mail className="w-3.5 h-3.5 shrink-0" />
                    {data.employee.email}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5 shrink-0" />
                    {data.employee.department}
                  </span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-4 flex flex-wrap items-center gap-4 border-t lg:border-t-0 lg:border-l border-slate-100 pt-3 lg:pt-0 lg:pl-4 text-xs">
              <div>
                <p className="text-[11px] text-slate-400">Status</p>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[11px] capitalize mt-0.5">
                  {data.employee.employment_status || 'active'}
                </span>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Designation</p>
                <p className="font-semibold text-slate-800 mt-0.5">
                  {data.employee.designation || 'Employee'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Joined</p>
                <p className="font-semibold text-slate-800 mt-0.5">
                  {data.employee.joining_date || '—'}
                </p>
              </div>
            </div>

            <div className="lg:col-span-3 text-left lg:text-right border-t lg:border-t-0 lg:border-l border-slate-100 pt-3 lg:pt-0 lg:pl-4">
              <div className="flex items-center lg:justify-end gap-1.5 mb-1">
                <span className="text-xs text-slate-500 font-medium">
                  {rateScope === 'monthly' ? `Monthly (${month})` : 'Overall'} Rate
                </span>
                <div className="inline-flex bg-slate-100 p-0.5 rounded-lg text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => setRateScope('monthly')}
                    className={`px-2 py-0.5 rounded-md transition ${
                      rateScope === 'monthly' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-500'
                    }`}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    onClick={() => setRateScope('overall')}
                    className={`px-2 py-0.5 rounded-md transition ${
                      rateScope === 'overall' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-500'
                    }`}
                  >
                    Overall
                  </button>
                </div>
              </div>
              {(() => {
                const mRecs = (data.attendanceRecords || []).filter(
                  (r) => String(r.date || '').slice(0, 7) === month
                );
                const workingRecs = mRecs.filter(
                  (r) => r.status !== 'weekoff' && r.status !== 'holiday'
                );
                const mPresent = mRecs.filter((r) => r.status === 'present').length;
                const mHalf = mRecs.filter((r) => r.status === 'half_day').length;
                const mAbsent = mRecs.filter((r) => r.status === 'absent').length;
                const mRate =
                  workingRecs.length > 0
                    ? Math.round(((mPresent + mHalf * 0.5) / workingRecs.length) * 100)
                    : 0;

                const showRate = rateScope === 'monthly' ? mRate : data.summary.attendanceRate;
                const showFull =
                  rateScope === 'monthly' ? mPresent : data.summary.effectivePresentDays;
                const showHalf =
                  rateScope === 'monthly' ? mHalf : data.summary.effectiveHalfDayDays;
                const showAbsent =
                  rateScope === 'monthly' ? mAbsent : data.summary.effectiveAbsentDays;

                return (
                  <>
                    <p className="text-2xl font-bold text-indigo-600">{showRate}%</p>
                    <p className="text-[11px] text-slate-500">
                      {showFull} Full · {showHalf} Half · {showAbsent} Absent
                    </p>
                  </>
                );
              })()}
              {(() => {
                const totalOt = (data.attendanceRecords || []).reduce(
                  (sum, r) =>
                    sum +
                    (Number(r.overtime_minutes || 0) > 0
                      ? Number(r.overtime_minutes)
                      : calculateOvertimeMinutes(r.exit_time)),
                  0
                );
                return (
                  <p className="text-[11px] font-semibold text-indigo-700 mt-0.5">
                    Overtime: {formatOvertimeLabel(totalOt)}
                  </p>
                );
              })()}
            </div>
          </div>

          {/* Sub-Tabs Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {[
              { id: 'profile', label: 'Profile', icon: User },
              { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
              { id: 'leaves', label: `Leave History (${data.leaveRequests.length})`, icon: CalendarDays },
              { id: 'gatepasses', label: `Gate Passes (${gatePassRecords.length})`, icon: DoorOpen },
              { id: 'payroll', label: 'Payroll', icon: Wallet },
              { id: 'documents', label: 'Documents', icon: FileText },
              { id: 'history', label: `Notes / History (${data.adjustments.length})`, icon: History },
            ].map((t) => {
              const TIcon = t.icon;
              const active = subTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSubTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
                    active
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <TIcon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 1: PROFILE & ADJUSTMENTS */}
          {subTab === 'profile' && (
            <div className="space-y-5">
              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
                <div className="flex items-center gap-2 mb-4">
                  <Briefcase className="w-4 h-4 text-indigo-600" />
                  <h3 className="text-sm font-bold text-slate-900">Personal &amp; Employment Details</h3>
                </div>

                {profileMsg && (
                  <div className="mb-3 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
                    {profileMsg}
                  </div>
                )}

                {editingProfile ? (
                  <form onSubmit={handleSaveProfileDetails} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Factory</label>
                      <select
                        value={profileForm.factory || 'YYU'}
                        onChange={(e) => setProfileForm({ ...profileForm, factory: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-semibold"
                      >
                        <option value="YYU">YYU</option>
                        <option value="FNF">FNF</option>
                        <option value="YFT">YFT</option>
                        <option value="YYF">YYF</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Category</label>
                      <select
                        value={profileForm.category}
                        onChange={(e) => setProfileForm({ ...profileForm, category: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        <option value="S">Staff (S)</option>
                        <option value="W">Worker (W)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Employee Name *</label>
                      <input
                        type="text"
                        required
                        value={profileForm.name}
                        onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Father Name</label>
                      <input
                        type="text"
                        value={profileForm.father_name}
                        onChange={(e) => setProfileForm({ ...profileForm, father_name: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Employee Code</label>
                      <input
                        type="text"
                        value={profileForm.employee_code}
                        onChange={(e) => setProfileForm({ ...profileForm, employee_code: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Date of Birth</label>
                      <input
                        type="date"
                        value={profileForm.date_of_birth}
                        onChange={(e) => setProfileForm({ ...profileForm, date_of_birth: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Department</label>
                      <input
                        type="text"
                        value={profileForm.department}
                        onChange={(e) => setProfileForm({ ...profileForm, department: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Joining Date</label>
                      <input
                        type="date"
                        value={profileForm.joining_date}
                        onChange={(e) => setProfileForm({ ...profileForm, joining_date: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Assigned Shift</label>
                      <select
                        value={profileForm.shift_name}
                        onChange={(e) => setProfileForm({ ...profileForm, shift_name: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        <option value="Staff (09:00 - 17:30)">Staff (09:00 - 17:30)</option>
                        <option value="Worker (08:00 - 18:00)">Worker (08:00 - 18:00)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Working Exp.</label>
                      <input
                        type="text"
                        placeholder="e.g. 2 years"
                        value={profileForm.working_experience}
                        onChange={(e) => setProfileForm({ ...profileForm, working_experience: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Skill Level During Join</label>
                      <select
                        value={profileForm.skill_level}
                        onChange={(e) => setProfileForm({ ...profileForm, skill_level: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        <option value="">Select Skill Level</option>
                        <option value="Unskilled">Unskilled</option>
                        <option value="Semi-Skilled">Semi-Skilled</option>
                        <option value="Skilled">Skilled</option>
                        <option value="Highly Skilled">Highly Skilled</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Designation</label>
                      <input
                        type="text"
                        value={profileForm.designation}
                        onChange={(e) => setProfileForm({ ...profileForm, designation: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Qualification</label>
                      <input
                        type="text"
                        value={profileForm.qualification}
                        onChange={(e) => setProfileForm({ ...profileForm, qualification: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Address</label>
                      <input
                        type="text"
                        value={profileForm.address}
                        onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Contact Number</label>
                      <input
                        type="text"
                        value={profileForm.phone}
                        onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Bank Details</label>
                      <input
                        type="text"
                        placeholder="A/C No. / IFSC / Bank"
                        value={profileForm.bank_details}
                        onChange={(e) => setProfileForm({ ...profileForm, bank_details: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Salary (₹)</label>
                      <input
                        type="number"
                        value={profileForm.salary}
                        onChange={(e) => setProfileForm({ ...profileForm, salary: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Nationality</label>
                      <input
                        type="text"
                        value={profileForm.nationality}
                        onChange={(e) => setProfileForm({ ...profileForm, nationality: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Gender</label>
                      <select
                        value={profileForm.gender}
                        onChange={(e) => setProfileForm({ ...profileForm, gender: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        <option value="">Select Gender</option>
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Marital Status</label>
                      <select
                        value={profileForm.marital_status}
                        onChange={(e) => setProfileForm({ ...profileForm, marital_status: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        <option value="">Select Status</option>
                        <option value="Single">Single</option>
                        <option value="Married">Married</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Status</label>
                      <select
                        value={profileForm.employment_status}
                        onChange={(e) => setProfileForm({ ...profileForm, employment_status: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        <option value="active">Active</option>
                        <option value="inactive">Inactive</option>
                        <option value="resigned">Resigned</option>
                      </select>
                    </div>

                    {/* Documents & Photo: Both Upload File AND Paste Link */}
                    {[
                      { label: 'Document 1 - Address Proof', urlKey: 'document_1', nameKey: 'document_1_name', accept: '.pdf,.jpg,.jpeg,.png,.doc,.docx' },
                      { label: 'Document 2 - Bank Pass Book', urlKey: 'document_2', nameKey: 'document_2_name', accept: '.pdf,.jpg,.jpeg,.png,.doc,.docx' },
                      { label: 'Photo', urlKey: 'photo_url', nameKey: 'photo_name', accept: 'image/*' },
                    ].map((docField) => (
                      <div
                        key={docField.urlKey}
                        className="sm:col-span-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <label className="font-semibold text-slate-700">{docField.label} (Upload File or Paste Link)</label>
                          {profileForm[docField.urlKey] && (
                            <button
                              type="button"
                              onClick={() =>
                                setProfileForm((prev) => ({
                                  ...prev,
                                  [docField.urlKey]: '',
                                  [docField.nameKey]: '',
                                }))
                              }
                              className="text-[11px] font-semibold text-rose-600 hover:underline"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            type="file"
                            accept={docField.accept}
                            onChange={(e) =>
                              handleFilePick(e.target.files?.[0], docField.urlKey, docField.nameKey)
                            }
                            className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-[11px]"
                          />
                          <input
                            type="url"
                            placeholder={`Or paste ${docField.label} link (Google Drive / URL)`}
                            value={
                              String(profileForm[docField.urlKey] || '').startsWith('data:')
                                ? ''
                                : profileForm[docField.urlKey] || ''
                            }
                            onChange={(e) =>
                              setProfileForm((prev) => ({
                                ...prev,
                                [docField.urlKey]: e.target.value,
                                [docField.nameKey]: e.target.value ? `${docField.label} Link` : '',
                              }))
                            }
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>
                        {profileForm[docField.urlKey] && (
                          <div className="text-[11px] text-emerald-700 font-semibold flex items-center gap-2">
                            <span>
                              Attached: {profileForm[docField.nameKey] || docField.label}
                            </span>
                            <a
                              href={profileForm[docField.urlKey]}
                              target="_blank"
                              rel="noreferrer"
                              className="text-indigo-600 underline"
                            >
                              Open / Preview
                            </a>
                          </div>
                        )}
                      </div>
                    ))}

                    <div className="sm:col-span-3 flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditingProfile(false)}
                        className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingProfile}
                        className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold"
                      >
                        {savingProfile ? 'Saving...' : 'Save Changes'}
                      </button>
                    </div>
                  </form>
                ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                    <div>
                      <p className="text-slate-400">Factory</p>
                      <p className="font-bold text-indigo-700 mt-0.5">{data.employee.factory || 'YYU'}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Category</p>
                      <p className="font-bold text-slate-900 mt-0.5">
                        {String(data.employee.category || 'S').toUpperCase() === 'W' ? 'Worker (W)' : 'Staff (S)'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">Employee Name</p>
                      <p className="font-bold text-slate-900 mt-0.5">{data.employee.name}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Father Name</p>
                      <p className="font-semibold text-slate-800 mt-0.5">{data.employee.father_name || '—'}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Employee Code</p>
                      <p className="font-bold text-slate-900 mt-0.5">{data.employee.employee_code}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Date of Birth</p>
                      <p className="font-semibold text-slate-800 mt-0.5">{data.employee.date_of_birth || '—'}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Department</p>
                      <p className="font-semibold text-slate-800 mt-0.5">{data.employee.department}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Joining Date</p>
                      <p className="font-semibold text-slate-800 mt-0.5">{data.employee.joining_date || '—'}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Assigned Shift</p>
                      <p className="font-semibold text-slate-800 mt-0.5">
                        {data.employee.shift_name || 'General (09:00 - 17:30)'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">Working Exp.</p>
                      <p className="font-semibold text-slate-800 mt-0.5">{data.employee.working_experience || '—'}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Skill Level During Join</p>
                      <p className="font-semibold text-slate-800 mt-0.5">{data.employee.skill_level || '—'}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Designation</p>
                      <p className="font-semibold text-slate-800 mt-0.5">{data.employee.designation || 'Employee'}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Qualification</p>
                      <p className="font-semibold text-slate-800 mt-0.5">{data.employee.qualification || '—'}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Address</p>
                      <p className="font-semibold text-slate-800 mt-0.5">{data.employee.address || '—'}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Contact Number</p>
                      <p className="font-semibold text-slate-800 mt-0.5">{data.employee.phone || '—'}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Bank Details</p>
                      <p className="font-semibold text-slate-800 mt-0.5">{data.employee.bank_details || '—'}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Salary</p>
                      <p className="font-bold text-slate-900 mt-0.5">
                        ₹{Number(data.employee.salary || 0).toLocaleString('en-IN')}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">Nationality</p>
                      <p className="font-semibold text-slate-800 mt-0.5">{data.employee.nationality || '—'}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Gender</p>
                      <p className="font-semibold text-slate-800 mt-0.5">{data.employee.gender || '—'}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Marital Status</p>
                      <p className="font-semibold text-slate-800 mt-0.5">{data.employee.marital_status || '—'}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Status</p>
                      <p className="font-bold uppercase text-slate-900 mt-0.5">
                        {data.employee.employment_status || 'active'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">Monthly Late Usage</p>
                      <p className="font-bold text-amber-700 mt-0.5">
                        {data.summary?.monthlyLateUsed ?? 0} / {data.summary?.monthlyLateLimit ?? 30}m
                      </p>
                    </div>
                  </div>

                  {/* Documents & Photo Preview */}
                  <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    {[
                      { label: 'Document 1 - Address Proof', url: data.employee.document_1, name: data.employee.document_1_name },
                      { label: 'Document 2 - Bank Pass Book', url: data.employee.document_2, name: data.employee.document_2_name },
                      { label: 'Photo', url: data.employee.photo_url, name: data.employee.photo_name, isImg: true },
                    ].map((item) => (
                      <div key={item.label} className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                        <p className="text-slate-400 font-semibold mb-1">{item.label}</p>
                        {item.url ? (
                          <div className="flex items-center gap-2">
                            {item.isImg && (
                              <img
                                src={item.url}
                                alt="Employee"
                                className="w-10 h-10 rounded-lg object-cover border border-slate-200"
                              />
                            )}
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-indigo-600 font-semibold hover:underline truncate"
                            >
                              {item.name || `View ${item.label}`}
                            </a>
                          </div>
                        ) : (
                          <p className="text-slate-400">— Not uploaded</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
                )}
              </div>

              <form
                onSubmit={handleAdjustmentSubmit}
                className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3"
              >
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    HR Profile Adjustment (Valid Reason)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Update how many Full Days, Half Days, or Absents are counted on this employee&apos;s
                    profile with a valid reason.
                  </p>
                </div>
                {adjMessage && (
                  <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
                    {adjMessage}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Full Day (+/-)
                    </label>
                    <input
                      type="number"
                      value={fullDayDelta}
                      onChange={(e) => setFullDayDelta(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Half Day (+/-)
                    </label>
                    <input
                      type="number"
                      value={halfDayDelta}
                      onChange={(e) => setHalfDayDelta(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Absent (+/-)
                    </label>
                    <input
                      type="number"
                      value={absentDelta}
                      onChange={(e) => setAbsentDelta(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Valid Reason *
                    </label>
                    <input
                      type="text"
                      required
                      value={adjReason}
                      onChange={(e) => setAdjReason(e.target.value)}
                      placeholder="e.g. Medical emergency verified"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingAdj}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition disabled:opacity-60"
                  >
                    {savingAdj ? 'Saving...' : 'Update Profile'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* TAB 2: ATTENDANCE (Manual Mark + Calendar + Records Table) */}
          {subTab === 'attendance' && (
            <div className="space-y-5">
              {/* Manual Mark Attendance Card */}
              <form
                onSubmit={handleManualMark}
                className="bg-indigo-50/50 rounded-2xl border border-indigo-100 p-5 shadow-sm space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Update Attendance &amp; Time (Manual)</h3>
                    <p className="text-xs text-slate-500">
                      Manually update attendance status, Punch In, and Punch Out time for this employee.
                    </p>
                  </div>
                  {markMsg && (
                    <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
                      {markMsg}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Date</label>
                    <input
                      type="date"
                      required
                      value={markDate}
                      onChange={(e) => setMarkDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Status
                    </label>
                    <select
                      value={markStatus}
                      onChange={(e) => setMarkStatus(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                    >
                      <option value="present">Present</option>
                      <option value="half_day">Half Day</option>
                      <option value="absent">Absent</option>
                      <option value="holiday">Holiday</option>
                      <option value="weekoff">Week Off</option>
                      <option value="leave">Leave</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Punch In Time
                    </label>
                    <input
                      type="time"
                      disabled={markStatus === 'absent'}
                      value={markStatus === 'absent' ? '' : markEntryTime}
                      onChange={(e) => setMarkEntryTime(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Punch Out Time
                    </label>
                    <input
                      type="time"
                      disabled={markStatus === 'absent'}
                      value={markStatus === 'absent' ? '' : markExitTime}
                      onChange={(e) => setMarkExitTime(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Remarks (Optional)
                    </label>
                    <input
                      type="text"
                      value={markNote}
                      onChange={(e) => setMarkNote(e.target.value)}
                      placeholder="Add remarks..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={markingAtt}
                    className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm disabled:opacity-60"
                  >
                    {markingAtt ? 'Updating...' : 'Update Attendance'}
                  </button>
                </div>
              </form>

              {/* Calendar View + Legend */}
              <AttendanceCalendar
                month={month}
                onMonthChange={setMonth}
                records={data.attendanceRecords}
                approvedLeaves={data.leaveRequests.filter((l) => l.status !== 'rejected')}
                birthdays={birthdays}
                holidays={holidays}
              />

              {/* Attendance Records Table */}
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CalendarDays className="w-4 h-4 text-indigo-600" />
                    <h3 className="text-sm font-bold text-slate-900">
                      Attendance Records ({data.attendanceRecords.length})
                    </h3>
                  </div>
                  <span className="text-xs text-slate-500">Page {detailPage}</span>
                </div>
                {data.attendanceRecords.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-400">
                    No attendance records found for {month}. Mark attendance manually above if needed.
                  </div>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-slate-50/70 border-b border-slate-200 text-left text-[11px] font-bold text-slate-500 uppercase">
                            <th className="py-3 px-4">Date</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4">In / Out</th>
                            <th className="py-3 px-4">Worked &amp; OT</th>
                            <th className="py-3 px-4">Gate Pass</th>
                            <th className="py-3 px-4">Late</th>
                            <th className="py-3 px-4">Marked By</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {data.attendanceRecords
                            .slice((detailPage - 1) * 10, detailPage * 10)
                            .map((rec) => (
                              <tr key={rec.id} className="hover:bg-slate-50/70">
                                <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                                  {rec.date}
                                </td>
                                <td className="py-3 px-4 whitespace-nowrap">
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                      rec.status === 'present'
                                        ? 'bg-emerald-100 text-emerald-700'
                                        : rec.status === 'half_day'
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-rose-100 text-rose-700'
                                    }`}
                                  >
                                    {rec.status === 'present'
                                      ? 'Present'
                                      : rec.status === 'half_day'
                                      ? 'Half Day'
                                      : 'Absent'}
                                  </span>
                                </td>
                                <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                                  {rec.entry_time || '—'} → {rec.exit_time || '—'}
                                </td>
                                <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                                  <div>{formatDuration(rec.worked_minutes)}</div>
                                  {(() => {
                                    const ot =
                                      Number(rec.overtime_minutes || 0) > 0
                                        ? Number(rec.overtime_minutes)
                                        : calculateOvertimeMinutes(rec.exit_time);
                                    if (ot <= 0) return null;
                                    return (
                                      <span className="inline-block mt-0.5 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold text-[10px]">
                                        OT: {formatOvertimeLabel(ot)}
                                        {rec.overtime_from && rec.overtime_to
                                          ? ` (${rec.overtime_from}–${rec.overtime_to})`
                                          : ''}
                                      </span>
                                    );
                                  })()}
                                </td>
                                <td className="py-3 px-4 text-slate-600 max-w-[200px]">
                                  {rec.gate_pass_out ? (
                                    <div className="text-[11px] text-indigo-700">
                                      <div className="font-semibold">
                                        {rec.gate_pass_out}–{rec.gate_pass_in || '—'}
                                      </div>
                                      <div className="truncate" title={rec.gate_pass_reason}>
                                        {rec.gate_pass_reason} ({rec.gate_pass_approved_by})
                                      </div>
                                    </div>
                                  ) : (
                                    '—'
                                  )}
                                </td>
                                <td className="py-3 px-4 whitespace-nowrap">
                                  {rec.late_minutes > 0 ? (
                                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-semibold text-[11px]">
                                      +{rec.late_minutes}m
                                    </span>
                                  ) : (
                                    '0m'
                                  )}
                                </td>
                                <td className="py-3 px-4 whitespace-nowrap">
                                  {rec.marked_by_role === 'hr' ? (
                                    <div>
                                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 font-bold text-[10px]">
                                        HR Manual
                                      </span>
                                      <div className="text-[11px] text-slate-600 mt-0.5">
                                        {rec.marked_by_name}
                                        {rec.updated_at ? ` · ${String(rec.updated_at).slice(0, 16)}` : ''}
                                      </div>
                                    </div>
                                  ) : (
                                    <div>
                                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[10px]">
                                        Self Check-in
                                      </span>
                                      {rec.updated_at && (
                                        <div className="text-[11px] text-slate-400 mt-0.5">
                                          {String(rec.updated_at).slice(0, 16)}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                    <Pagination
                      currentPage={detailPage}
                      totalItems={data.attendanceRecords.length}
                      pageSize={10}
                      onPageChange={setDetailPage}
                    />
                  </>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: LEAVE HISTORY */}
          {subTab === 'leaves' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                Leave History ({data.leaveRequests.length})
              </h3>
              {data.leaveRequests.length === 0 ? (
                <p className="text-xs text-slate-400">No leave requests submitted.</p>
              ) : (
                <div className="space-y-2">
                  {data.leaveRequests.map((lv) => (
                    <div
                      key={lv.id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <p className="font-bold text-slate-800">
                          {lv.start_date} → {lv.end_date}{' '}
                          <span className="uppercase text-[10px] text-indigo-600 ml-1">
                            ({lv.leave_type || 'casual'})
                          </span>
                        </p>
                        <p className="text-slate-600 mt-0.5">{lv.reason}</p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold capitalize ${
                          lv.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-700'
                            : lv.status === 'rejected'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {lv.status === 'approved' && <CheckCircle2 className="w-3 h-3" />}
                        {lv.status === 'rejected' && <XCircle className="w-3 h-3" />}
                        {lv.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: GATE PASSES */}
          {subTab === 'gatepasses' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                Gate Pass History ({gatePassRecords.length})
              </h3>
              {gatePassRecords.length === 0 ? (
                <p className="text-xs text-slate-400">No gate passes logged for {month}.</p>
              ) : (
                <div className="space-y-2">
                  {gatePassRecords.map((gp) => (
                    <div
                      key={gp.id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <p className="font-bold text-slate-800">
                          {gp.date} · {gp.gate_pass_out} – {gp.gate_pass_in || 'Not returned'}
                        </p>
                        <p className="text-slate-600 mt-0.5">
                          {gp.gate_pass_reason} (Approved by: {gp.gate_pass_approved_by})
                        </p>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[11px] font-bold">
                        Logged
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 5: DOCUMENTS */}
          {subTab === 'documents' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
                <h3 className="text-sm font-bold text-slate-900">Employee ID Card</h3>
                <p className="text-xs text-slate-500">
                  Official ID card for {data.employee.name} ({data.employee.employee_code}).
                </p>
                <button
                  type="button"
                  onClick={() =>
                    handlePrintOrShareDoc(
                      `Employee-ID-${data.employee.employee_code}`,
                      `<h1>HRAMS · Employee ID Card</h1><p class="sub">Official Identification</p><div class="box grid"><div><div class="label">Name</div><div class="val">${data.employee.name}</div></div><div><div class="label">Code</div><div class="val">${data.employee.employee_code}</div></div><div><div class="label">Department</div><div class="val">${data.employee.department}</div></div><div><div class="label">Designation</div><div class="val">${data.employee.designation || 'Employee'}</div></div></div>`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print / Open With
                </button>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
                <h3 className="text-sm font-bold text-slate-900">Employment Verification</h3>
                <p className="text-xs text-slate-500">
                  Active status, joining date ({data.employee.joining_date || 'N/A'}), and shift details.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    handlePrintOrShareDoc(
                      `Verification-${data.employee.employee_code}`,
                      `<h1>HRAMS · Employment Verification</h1><p class="sub">Generated by HR Portal</p><div class="box"><p>This confirms <strong>${data.employee.name}</strong> (${data.employee.employee_code}) is employed in <strong>${data.employee.department}</strong> as <strong>${data.employee.designation || 'Employee'}</strong>.</p></div>`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print / Open With
                </button>
              </div>
            </div>
          )}

          {/* TAB: PAYROLL */}
          {subTab === 'payroll' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-indigo-600" />
                    Payroll — {data.employee.name} ({month})
                    {payrollRow?.hasOverride && (
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                        EDITED
                      </span>
                    )}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Exact calculation (no rounding) · {payrollDaysInMonth} days in month · Shift:{' '}
                    {String(data.employee.category || 'S').toUpperCase() === 'W'
                      ? 'Worker (10h, OT >6PM full hrs)'
                      : 'Staff (8.5h, No OT)'}
                  </p>
                </div>
              </div>

              {payrollMsg && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
                  {payrollMsg}
                </div>
              )}
              {payrollErr && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                  {payrollErr}
                </div>
              )}

              {payrollLoading ? (
                <div className="py-8 text-center text-xs text-slate-400">Loading payroll...</div>
              ) : !payrollRow ? (
                <div className="py-8 text-center text-xs text-slate-400">No payroll record found.</div>
              ) : (
                <>
                  {/* Summary Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                      <p className="text-[10px] text-slate-500 font-semibold">Base Salary</p>
                      <p className="font-bold text-slate-900 mt-0.5">{fmtINR(payrollRow.salary)}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                      <p className="text-[10px] text-slate-500 font-semibold">Per Day / Hour</p>
                      <p className="font-bold text-slate-900 mt-0.5">{fmtINR(payrollRow.perDay)}</p>
                      <p className="text-[10px] text-slate-400">{fmtINR(payrollRow.perHour)}/h</p>
                    </div>
                    <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200/70">
                      <p className="text-[10px] text-rose-700 font-semibold">Total Deductions</p>
                      <p className="font-bold text-rose-700 mt-0.5">-{fmtINR(payrollRow.totalDeduction)}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-200/70">
                      <p className="text-[10px] text-sky-700 font-semibold">OT Pay (Workers)</p>
                      <p className="font-bold text-sky-700 mt-0.5">
                        {fmtINR(payrollRow.otPayThisMonth)} ({payrollRow.otHours}h)
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/70">
                      <p className="text-[10px] text-emerald-700 font-semibold">Bonus (+1d)</p>
                      <p className="font-bold text-emerald-700 mt-0.5">
                        {fmtINR(payrollRow.attendanceExtra)}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200">
                      <p className="text-[10px] text-indigo-700 font-semibold">Net Total Salary</p>
                      <p className="font-bold text-indigo-700 mt-0.5 text-sm">
                        {fmtINR(payrollRow.totalSalary)}
                      </p>
                    </div>
                  </div>

                  {/* Breakdown */}
                  <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
                    <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                      Paid Days: {payrollRow.paidDays}/{payrollDaysInMonth}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700">
                      Abs/Leave ({payrollRow.absentDays + payrollRow.leaveDays}d): -{fmtINR(payrollRow.absentLeaveDeduction)}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800">
                      HD ({payrollRow.halfDayCount}d · {payrollRow.halfDayShortHours}h): -{fmtINR(payrollRow.halfDayDeduction)}
                    </span>
                    {payrollRow.gatePassDeduction > 0 && (
                      <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700">
                        GP Excess ({Math.floor((payrollRow.gpExcessMinutes || 0) / 60)}h {(payrollRow.gpExcessMinutes || 0) % 60}m): -{fmtINR(payrollRow.gatePassDeduction)}
                      </span>
                    )}
                    {payrollRow.lateDeduction > 0 && (
                      <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700">
                        Late (-{payrollRow.lateDeductionDays}d): -{fmtINR(payrollRow.lateDeduction)}
                      </span>
                    )}
                  </div>

                  {/* Modify Payroll Form */}
                  <form
                    onSubmit={handleSaveEmployeePayroll}
                    className="pt-4 border-t border-slate-100 space-y-3 text-xs"
                  >
                    <h4 className="text-xs font-bold text-slate-800">Modify Payroll ({month})</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">Base Salary (₹)</label>
                        <input
                          type="number"
                          step="0.01"
                          value={payForm.baseSalary}
                          onChange={(e) => setPayForm((p) => ({ ...p, baseSalary: e.target.value }))}
                          className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">Bonus Days (+1d)</label>
                        <input
                          type="number"
                          step="0.5"
                          value={payForm.bonusDays}
                          onChange={(e) => setPayForm((p) => ({ ...p, bonusDays: e.target.value }))}
                          className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">Bonus Amount (₹)</label>
                        <input
                          type="number"
                          step="0.01"
                          placeholder="Auto: days × perDay"
                          value={payForm.bonusAmount}
                          onChange={(e) => setPayForm((p) => ({ ...p, bonusAmount: e.target.value }))}
                          className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">OT Hours (Workers)</label>
                        <input
                          type="number"
                          step="1"
                          value={payForm.otHours}
                          onChange={(e) => setPayForm((p) => ({ ...p, otHours: e.target.value }))}
                          className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">OT Pay Override (₹)</label>
                        <input
                          type="number"
                          step="0.01"
                          placeholder="Auto: hrs × perHour"
                          value={payForm.otPay}
                          onChange={(e) => setPayForm((p) => ({ ...p, otPay: e.target.value }))}
                          className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">Extra Deduction (₹)</label>
                        <input
                          type="number"
                          step="0.01"
                          placeholder="0.00"
                          value={payForm.extraDeduction}
                          onChange={(e) => setPayForm((p) => ({ ...p, extraDeduction: e.target.value }))}
                          className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">Extra Allowance (₹)</label>
                        <input
                          type="number"
                          step="0.01"
                          placeholder="0.00"
                          value={payForm.extraAllowance}
                          onChange={(e) => setPayForm((p) => ({ ...p, extraAllowance: e.target.value }))}
                          className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">Note / Reason</label>
                        <input
                          type="text"
                          placeholder="e.g. Advance cut, bonus..."
                          value={payForm.note}
                          onChange={(e) => setPayForm((p) => ({ ...p, note: e.target.value }))}
                          className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-2">
                      {payrollRow.hasOverride && (
                        <button
                          type="button"
                          disabled={payrollSaving}
                          onClick={handleResetEmployeePayroll}
                          className="px-3.5 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold transition"
                        >
                          Reset to Auto
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={payrollSaving}
                        className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold shadow-sm transition disabled:opacity-50"
                      >
                        {payrollSaving ? 'Saving...' : 'Save Payroll'}
                      </button>
                    </div>
                  </form>
                </>
              )}
            </div>
          )}

          {/* TAB 6: NOTES / HISTORY */}
          {subTab === 'history' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                HR Adjustment History ({data.adjustments.length})
              </h3>
              {data.adjustments.length === 0 ? (
                <p className="text-xs text-slate-400">No HR adjustments logged.</p>
              ) : (
                <div className="space-y-2">
                  {data.adjustments.map((adj) => (
                    <div
                      key={adj.id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-bold text-slate-800">{adj.reason}</span>
                        <span className="text-slate-500 ml-2">by {adj.adjusted_by_name}</span>
                      </div>
                      <span className="font-semibold text-indigo-700">
                        Full: {adj.full_day_delta >= 0 ? `+${adj.full_day_delta}` : adj.full_day_delta} ·
                        Half: {adj.half_day_delta >= 0 ? `+${adj.half_day_delta}` : adj.half_day_delta} ·
                        Absent: {adj.absent_delta >= 0 ? `+${adj.absent_delta}` : adj.absent_delta}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
