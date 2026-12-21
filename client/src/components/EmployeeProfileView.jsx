import { useEffect, useState } from 'react';
import { UserCog, CheckCircle2, Clock, ShieldAlert, KeyRound, CalendarCheck } from 'lucide-react';
import { api } from '../api';

export default function EmployeeProfileView({ user, onUserUpdated }) {
  const [name, setName] = useState(user.name || '');
  const [email, setEmail] = useState(user.email || '');
  const [department, setDepartment] = useState(user.department || 'Engineering');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [stats, setStats] = useState(null);
  const [leaders, setLeaders] = useState({ hr: [], teamLeaders: [] });

  // Data mismatch correction request state
  const [showFixForm, setShowFixForm] = useState(false);
  const [fixField, setFixField] = useState('Phone / Contact Number');
  const [fixValue, setFixValue] = useState('');
  const [fixReason, setFixReason] = useState('');
  const [fixSending, setFixSending] = useState(false);
  const [fixMsg, setFixMsg] = useState('');
  const [fixErr, setFixErr] = useState('');

  const isWorker = String(user.category || 'S').toUpperCase() === 'W';

  const getCurrentFieldValue = (label) => {
    const map = {
      'Full Name': user.name,
      'Father Name': user.father_name,
      'Date of Birth': user.date_of_birth,
      'Phone / Contact Number': user.phone,
      Department: user.department,
      Designation: user.designation,
      'Assigned Shift': user.shift_name,
      'Joining Date': user.joining_date,
      Qualification: user.qualification,
      'Working Exp.': user.working_experience,
      'Skill Level During Join': user.skill_level,
      Address: user.address,
      'Bank Details': user.bank_details,
      Salary: user.salary ? `₹${user.salary}` : '',
      Nationality: user.nationality,
      Gender: user.gender,
      'Marital Status': user.marital_status,
      'Document 1 - Address Proof': user.document_1_name || user.document_1,
      'Document 2 - Bank Pass Book': user.document_2_name || user.document_2,
    };
    return map[label] || '';
  };

  const handleRequestCorrection = async (e) => {
    e.preventDefault();
    setFixSending(true);
    setFixMsg('');
    setFixErr('');
    try {
      await api.requestProfileCorrection({
        field: fixField,
        currentValue: getCurrentFieldValue(fixField),
        correctValue: fixValue,
        reason: fixReason,
      });
      setFixMsg('Correction request sent to HR! You will see the updated value once HR approves it.');
      setFixValue('');
      setFixReason('');
      setShowFixForm(false);
    } catch (err) {
      setFixErr(err.message || 'Failed to send request.');
    } finally {
      setFixSending(false);
    }
  };

  useEffect(() => {
    api
      .getDashboardStats(30)
      .then((res) => setStats(res))
      .catch(() => {});
    api
      .getOrgLeaders()
      .then((res) => setLeaders({ hr: res.hr || [], teamLeaders: res.teamLeaders || [] }))
      .catch(() => {});
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const payload = { name, email, department };
      if (newPassword.trim()) payload.newPassword = newPassword.trim();
      const res = await api.updateProfile(payload);
      onUserUpdated(res.user);
      setNewPassword('');
      setMessage('Profile updated successfully!');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const lateSummary = stats?.monthlyLateSummary;
  const summary = stats?.summary;
  const adjustments = stats?.adjustments || [];
  const approvedLeavesList = stats?.approvedLeavesList || [];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">My Profile &amp; Account</h2>
        <p className="text-sm text-slate-500">
          Update your personal details, change your temporary password, and review HR attendance
          adjustments
        </p>
      </div>

      {/* Profile Header + Effective Summary */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-emerald-600 text-white font-bold text-xl flex items-center justify-center shrink-0">
            {(user.name || 'E').charAt(0)}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-lg font-bold text-slate-900">{user.name}</h3>
              <span
                className={`text-xs px-2.5 py-0.5 rounded-full font-bold ${
                  isWorker ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'
                }`}
              >
                {user.employee_code || 'Employee'} ({isWorker ? 'W' : 'S'})
              </span>
              {user.is_team_leader && (
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 font-bold">
                  ★ Team Leader
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {user.email} · {user.department} · Shift:{' '}
              {user.shift_name || (isWorker ? 'Worker (08:00 - 18:00)' : 'Staff (09:00 - 17:30)')}
            </p>
          </div>
        </div>

        {summary && (
          <div className="text-left sm:text-right">
            <p className="text-xs text-slate-500 font-medium">Effective Attendance</p>
            <p className="text-2xl font-bold text-indigo-600">{summary.attendanceRate}%</p>
            <p className="text-[11px] text-slate-500">
              {summary.presentDays} Full · {summary.halfDayDays} Half · {summary.absentDays} Absent
            </p>
          </div>
        )}
      </div>

      {/* Highlighted HR & Team Leaders Directory */}
      {(leaders.hr.length > 0 || leaders.teamLeaders.length > 0) && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">HR &amp; Team Leaders</h3>
              <p className="text-[11px] text-slate-500">
                Highlighted leadership contacts for permission approvals and HR support.
              </p>
            </div>
            {user.reporting_to_name && (
              <span className="text-[11px] px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-300 font-bold">
                Your Team Leader: {user.reporting_to_name} ({user.reporting_to_code || ''})
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {leaders.hr.map((h) => (
              <div
                key={`hr-${h.id}`}
                className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate">{h.name}</p>
                  <p className="text-[11px] text-slate-500 truncate">{h.email}</p>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-bold shrink-0">
                  ★ HR{h.employee_code ? ` · ${h.employee_code}` : ''}
                </span>
              </div>
            ))}
            {leaders.teamLeaders.map((tl) => {
              const isAssigned = Boolean(user.reporting_to) && String(user.reporting_to) === String(tl.id);
              return (
                <div
                  key={`tl-${tl.id}`}
                  className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                    isAssigned
                      ? 'bg-amber-100/70 border-amber-300'
                      : 'bg-amber-50/50 border-amber-200'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">
                      {tl.name}
                      {isAssigned ? ' (Your TL)' : ''}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {tl.department || 'General'} · {tl.employee_code}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-bold shrink-0">
                    ★ Team Leader
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Full Employee Details (Read-Only) + Request Correction Button */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">My Full Record &amp; Documents</h3>
            <p className="text-[11px] text-slate-500">
              Review all your details saved by HR. If anything looks wrong, raise a correction request.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setShowFixForm((v) => !v);
              setFixMsg('');
              setFixErr('');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-semibold transition"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            {showFixForm ? 'Close Request Form' : 'Data Mismatch? Request HR Correction'}
          </button>
        </div>

        {fixMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {fixMsg}
          </div>
        )}
        {fixErr && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
            {fixErr}
          </div>
        )}

        {showFixForm && (
          <form
            onSubmit={handleRequestCorrection}
            className="p-4 rounded-xl bg-amber-50/50 border border-amber-200 space-y-3 text-xs"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Field with Mismatch</label>
                <select
                  value={fixField}
                  onChange={(e) => setFixField(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {[
                    'Full Name',
                    'Father Name',
                    'Date of Birth',
                    'Phone / Contact Number',
                    'Department',
                    'Designation',
                    'Assigned Shift',
                    'Joining Date',
                    'Qualification',
                    'Working Exp.',
                    'Skill Level During Join',
                    'Address',
                    'Bank Details',
                    'Salary',
                    'Nationality',
                    'Gender',
                    'Marital Status',
                    'Document 1 - Address Proof',
                    'Document 2 - Bank Pass Book',
                  ].map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Correct Value *</label>
                <input
                  type="text"
                  required
                  value={fixValue}
                  onChange={(e) => setFixValue(e.target.value)}
                  placeholder={`Current: ${getCurrentFieldValue(fixField) || '—'}`}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Reason / Note</label>
                <input
                  type="text"
                  value={fixReason}
                  onChange={(e) => setFixReason(e.target.value)}
                  placeholder="Why should HR update this?"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowFixForm(false)}
                className="px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-600 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={fixSending}
                className="px-4 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold disabled:opacity-60"
              >
                {fixSending ? 'Sending...' : 'Send Request to HR'}
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          {[
            ['Category', isWorker ? 'Worker (W)' : 'Staff (S)'],
            ['Employee Code', user.employee_code || '—'],
            ['Father Name', user.father_name || '—'],
            ['Date of Birth', user.date_of_birth || '—'],
            ['Department', user.department || '—'],
            ['Designation', user.designation || '—'],
            ['Assigned Shift', user.shift_name || (isWorker ? 'Worker (08:00 - 18:00)' : 'Staff (09:00 - 17:30)')],
            ['Joining Date', user.joining_date || '—'],
            ['Contact Number', user.phone || '—'],
            ['Qualification', user.qualification || '—'],
            ['Working Exp.', user.working_experience || '—'],
            ['Skill Level', user.skill_level || '—'],
            ['Address', user.address || '—'],
            ['Bank Details', user.bank_details || '—'],
            ['Salary', user.salary ? `₹${Number(user.salary).toLocaleString('en-IN')}` : '—'],
            ['Nationality', user.nationality || '—'],
            ['Gender', user.gender || '—'],
            ['Marital Status', user.marital_status || '—'],
          ].map(([label, val]) => (
            <div key={label} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
              <p className="text-[10px] text-slate-400 font-semibold">{label}</p>
              <p className="font-semibold text-slate-800 mt-0.5 truncate" title={String(val)}>
                {val}
              </p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-2 border-t border-slate-100">
          {[
            { label: 'Document 1 - Address Proof', url: user.document_1, name: user.document_1_name },
            { label: 'Document 2 - Bank Pass Book', url: user.document_2, name: user.document_2_name },
            { label: 'Photo', url: user.photo_url, name: user.photo_name, isImg: true },
          ].map((docItem) => (
            <div key={docItem.label} className="p-3 rounded-xl bg-slate-50 border border-slate-100">
              <p className="text-[10px] text-slate-400 font-semibold mb-1">{docItem.label}</p>
              {docItem.url ? (
                <div className="flex items-center gap-2">
                  {docItem.isImg && (
                    <img src={docItem.url} alt="Employee" className="w-9 h-9 rounded-lg object-cover border border-slate-200" />
                  )}
                  <a href={docItem.url} target="_blank" rel="noreferrer" className="text-indigo-600 font-semibold hover:underline truncate">
                    {docItem.name || `View ${docItem.label}`}
                  </a>
                </div>
              ) : (
                <p className="text-slate-400">— Not uploaded</p>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Edit Profile & Change Password */}
      <form
        onSubmit={handleSave}
        className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-4"
      >
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-indigo-600" />
          <h3 className="text-sm font-bold text-slate-900">Edit Details &amp; Password</h3>
        </div>

        {message && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {message}
          </div>
        )}
        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Employee Code (Assigned by HR)
            </label>
            <input
              type="text"
              disabled
              value={user.employee_code || ''}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-100 text-slate-500 text-sm font-semibold cursor-not-allowed"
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
              New Password (change from temporary &quot;admin123&quot; — leave blank to keep
              current)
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
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition disabled:opacity-60"
          >
            <UserCog className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save My Profile'}
          </button>
        </div>
      </form>

      {/* Monthly Late & HR Adjustments */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {lateSummary && (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-600" />
              <h3 className="text-sm font-bold text-slate-900">
                Monthly Late Allowance ({lateSummary.month})
              </h3>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-2xl font-bold text-slate-900">
                {lateSummary.used} / {lateSummary.limit} min
              </span>
              <span
                className={`text-xs font-semibold ${
                  lateSummary.exceeded > 0 ? 'text-rose-600' : 'text-emerald-600'
                }`}
              >
                {lateSummary.exceeded > 0
                  ? `${lateSummary.exceeded} min over limit`
                  : `${lateSummary.remaining} min remaining`}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full ${
                  lateSummary.exceeded > 0 ? 'bg-rose-500' : 'bg-amber-500'
                }`}
                style={{
                  width: `${Math.min(
                    Math.round((lateSummary.used / lateSummary.limit) * 100),
                    100
                  )}%`,
                }}
              />
            </div>
          </div>
        )}

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">HR Profile Adjustments</h3>
          </div>
          {adjustments.length === 0 ? (
            <p className="text-xs text-slate-500">No HR profile adjustments recorded.</p>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {adjustments.map((adj) => (
                <div
                  key={adj.id}
                  className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs space-y-0.5"
                >
                  <div className="flex items-center justify-between font-semibold text-slate-800">
                    <span>
                      {adj.full_day_delta
                        ? `${adj.full_day_delta > 0 ? '+' : ''}${adj.full_day_delta} Full Day `
                        : ''}
                      {adj.half_day_delta
                        ? `${adj.half_day_delta > 0 ? '+' : ''}${adj.half_day_delta} Half Day `
                        : ''}
                      {adj.absent_delta
                        ? `${adj.absent_delta > 0 ? '+' : ''}${adj.absent_delta} Absent`
                        : ''}
                    </span>
                    <span className="text-[11px] text-slate-400">By {adj.adjusted_by_name}</span>
                  </div>
                  <p className="text-slate-600">Reason: {adj.reason}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Approved Leave Dates */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
        <div className="flex items-center gap-2">
          <CalendarCheck className="w-4 h-4 text-indigo-600" />
          <h3 className="text-sm font-bold text-slate-900">
            My Approved Leaves ({approvedLeavesList.length})
          </h3>
        </div>
        {approvedLeavesList.length === 0 ? (
          <p className="text-xs text-slate-500">No approved leaves yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {approvedLeavesList.map((lv) => (
              <div
                key={lv.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div>
                  <span className="font-bold text-slate-900">
                    {lv.start_date} → {lv.end_date}
                  </span>
                  <p className="text-slate-600 mt-0.5">{lv.reason}</p>
                </div>
                <span className="self-start sm:self-center px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 font-semibold text-[11px] shrink-0">
                  Approved{lv.reviewed_by_name ? ` by ${lv.reviewed_by_name}` : ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
