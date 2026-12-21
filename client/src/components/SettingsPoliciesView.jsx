import { useEffect, useState } from 'react';
import {
  Clock,
  Calendar,
  Layers,
  ShieldCheck,
  Bell,
  Database,
  Building2,
  ChevronRight,
  History,
  Save,
  RotateCcw,
  FileText,
  Zap,
  Umbrella,
  Users,
  CalendarDays,
  UserCog,
} from 'lucide-react';
import { api } from '../api';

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
  companyName: 'HRAMS',
  codePrefix: 'YY',
  workingDays: 'Mon – Sat',
  shiftStart: '09:00',
  shiftEnd: '17:30',
};

function Toggle({ checked, onChange }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${
        checked ? 'bg-indigo-600' : 'bg-slate-300'
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

export default function SettingsPoliciesView({ user, onUserUpdated, onNavigate }) {
  const [category, setCategory] = useState('attendance');
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // HR Profile state (inside Data & Security / Profile)
  const [hrName, setHrName] = useState(user.name || '');
  const [hrEmail, setHrEmail] = useState(user.email || '');
  const [hrCode, setHrCode] = useState(user.employee_code || '');
  const [hrDept, setHrDept] = useState(user.department || 'Human Resources');
  const [hrPassword, setHrPassword] = useState('');

  useEffect(() => {
    setLoading(true);
    api
      .getSettings()
      .then((res) => {
        if (res.settings) setSettings({ ...DEFAULT_SETTINGS, ...res.settings });
        setUpdatedAt(res.updatedAt || null);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const handleSaveSettings = async (e) => {
    if (e) e.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const res = await api.saveSettings(settings);
      setSettings(res.settings);
      setUpdatedAt(new Date().toISOString());
      setMessage('Policy & settings saved successfully.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefault = () => {
    setSettings(DEFAULT_SETTINGS);
    setMessage('Reset to default values. Click Save to persist.');
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const payload = {
        name: hrName,
        email: hrEmail,
        employeeCode: hrCode,
        department: hrDept,
      };
      if (hrPassword.trim()) payload.newPassword = hrPassword.trim();
      const res = await api.updateProfile(payload);
      onUserUpdated(res.user);
      setHrPassword('');
      setMessage('HR Profile updated successfully.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const categories = [
    {
      id: 'attendance',
      title: 'Attendance Policy',
      desc: 'Check-in, check-out, late arrival and attendance rules',
      icon: Clock,
    },
    {
      id: 'leave',
      title: 'Leave Policy',
      desc: 'Leave types, entitlement, carry forward and restrictions',
      icon: Calendar,
    },
    {
      id: 'hours',
      title: 'Working Hours & Gate Pass',
      desc: 'Office shift timings, gate pass & overtime rules',
      icon: Layers,
    },
    {
      id: 'approvals',
      title: 'Approval & Permissions',
      desc: 'Role access, approval hierarchy and responsibilities',
      icon: ShieldCheck,
    },
    {
      id: 'notifications',
      title: 'Notifications & Alerts',
      desc: 'Late arrival, absent, missing punch and approval alerts',
      icon: Bell,
    },
    {
      id: 'security',
      title: 'Data & Security (HR Profile)',
      desc: 'HR profile, password security and retention',
      icon: Database,
    },
    {
      id: 'company',
      title: 'Company Configuration',
      desc: 'Company details, working days and defaults',
      icon: Building2,
    },
  ];

  const activeCat = categories.find((c) => c.id === category) || categories[0];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Settings &amp; Policies</h2>
        <p className="text-sm text-slate-500">
          Configure attendance, leave, shift, approvals and other company policies.
        </p>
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

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Menu */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 p-3 shadow-sm space-y-1.5">
          {categories.map((cat) => {
            const Icon = cat.icon;
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setCategory(cat.id);
                  setMessage('');
                  setError('');
                }}
                className={`w-full p-3 rounded-xl flex items-center justify-between gap-3 text-left transition ${
                  active
                    ? 'bg-indigo-50/90 border border-indigo-200/80'
                    : 'hover:bg-slate-50 border border-transparent'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`p-2 rounded-xl shrink-0 ${
                      active ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <p
                      className={`text-xs font-bold ${
                        active ? 'text-indigo-900' : 'text-slate-900'
                      }`}
                    >
                      {cat.title}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{cat.desc}</p>
                  </div>
                </div>
                {active && <ChevronRight className="w-4 h-4 text-indigo-600 shrink-0" />}
              </button>
            );
          })}
        </div>

        {/* Right Content Panel */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
                <activeCat.icon className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">{activeCat.title}</h3>
                <p className="text-xs text-slate-500">{activeCat.desc}</p>
              </div>
            </div>
            {updatedAt && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-[11px] font-semibold text-slate-600">
                <History className="w-3.5 h-3.5" />
                Updated {String(updatedAt).slice(0, 10)}
              </span>
            )}
          </div>

          {loading ? (
            <div className="py-8 text-center text-sm text-slate-500">Loading settings...</div>
          ) : category === 'attendance' ? (
            <form onSubmit={handleSaveSettings} className="space-y-5">
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                {/* Attendance Rules */}
                <div className="xl:col-span-8 space-y-3 bg-slate-50/70 rounded-2xl p-4 border border-slate-100">
                  <p className="text-xs font-bold text-slate-800">Attendance Rules</p>
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                      <label className="font-semibold text-slate-700">Monthly Late Allowance</label>
                      <div className="flex gap-2">
                        <input
                          type="number"
                          value={settings.monthlyLateAllowance}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              monthlyLateAllowance: Number(e.target.value),
                            })
                          }
                          className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
                        />
                        <span className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-500">
                          minutes / month
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                      <label className="font-semibold text-slate-700">
                        Grace Period (Check-in)
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="number"
                          value={settings.gracePeriodMinutes}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              gracePeriodMinutes: Number(e.target.value),
                            })
                          }
                          className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
                        />
                        <span className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-500">
                          minutes
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                      <label className="font-semibold text-slate-700">Half Day Threshold</label>
                      <div className="flex gap-2">
                        <input
                          type="number"
                          value={settings.halfDayThresholdHours}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              halfDayThresholdHours: Number(e.target.value),
                            })
                          }
                          className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
                        />
                        <span className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-500">
                          hours worked (&lt;=)
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                      <label className="font-semibold text-slate-700">Absent Rule</label>
                      <select
                        value={settings.absentRule}
                        onChange={(e) => setSettings({ ...settings, absentRule: e.target.value })}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700"
                      >
                        <option value="No check-in for full shift">
                          No check-in for full shift
                        </option>
                        <option value="Gate pass < 4h no return">Gate pass &lt; 4h no return</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                      <label className="font-semibold text-slate-700">
                        Missing Punch Handling
                      </label>
                      <select
                        value={settings.missingPunchHandling}
                        onChange={(e) =>
                          setSettings({ ...settings, missingPunchHandling: e.target.value })
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700"
                      >
                        <option value="Send to HR for review">Send to HR for review</option>
                        <option value="Auto-mark Half Day">Auto-mark Half Day</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Policy Summary Card */}
                <div className="xl:col-span-4 bg-indigo-50/70 rounded-2xl p-4 border border-indigo-100 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-900">
                    <FileText className="w-4 h-4 text-indigo-600" />
                    Policy Summary
                  </div>
                  <ul className="text-[11px] text-indigo-900/90 space-y-1.5">
                    <li>
                      ✓ Default Shift: <strong>09:00 AM – 05:30 PM</strong>
                    </li>
                    <li>
                      ✓ Grace Time: <strong>{settings.gracePeriodMinutes} minutes</strong>
                    </li>
                    <li>
                      ✓ Late Allowance:{' '}
                      <strong>{settings.monthlyLateAllowance} minutes / month</strong>
                    </li>
                    <li>
                      ✓ Half Day: <strong>&lt;= {settings.halfDayThresholdHours} hrs worked</strong>
                    </li>
                    <li>
                      ✓ Missing Punch: <strong>{settings.missingPunchHandling}</strong>
                    </li>
                  </ul>
                </div>
              </div>

              {/* Additional Settings Toggles */}
              <div className="bg-slate-50/70 rounded-2xl p-4 border border-slate-100 space-y-3">
                <p className="text-xs font-bold text-slate-800">Additional Settings</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {[
                    ['autoMarkAbsent', 'Auto mark absent (no punch)'],
                    ['allowWorkplaceCheckin', 'Allow workplace check-in (geo/IP)'],
                    ['allowManualAttendance', 'Allow manual attendance (HR only)'],
                    ['attendanceReminder', 'Attendance reminder to employees'],
                    ['calculateOvertime', 'Calculate overtime'],
                    ['enableShiftWiseRules', 'Enable shift-wise attendance rules'],
                  ].map(([key, label]) => (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-slate-200/80"
                    >
                      <span className="font-medium text-slate-700">{label}</span>
                      <Toggle
                        checked={Boolean(settings[key])}
                        onChange={(v) => setSettings({ ...settings, [key]: v })}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={handleResetDefault}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset to Default
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Saving...' : 'Save Attendance Policy'}
                </button>
              </div>
            </form>
          ) : category === 'security' ? (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">HR Full Name</label>
                  <input
                    type="text"
                    required
                    value={hrName}
                    onChange={(e) => setHrName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Email</label>
                  <input
                    type="email"
                    required
                    value={hrEmail}
                    onChange={(e) => setHrEmail(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">HR Code</label>
                  <input
                    type="text"
                    value={hrCode}
                    onChange={(e) => setHrCode(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Department</label>
                  <input
                    type="text"
                    value={hrDept}
                    onChange={(e) => setHrDept(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">
                    New Password (leave blank to keep current)
                  </label>
                  <input
                    type="password"
                    value={hrPassword}
                    onChange={(e) => setHrPassword(e.target.value)}
                    placeholder="Minimum 6 characters..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                >
                  <UserCog className="w-3.5 h-3.5" />
                  {saving ? 'Saving...' : 'Update HR Profile'}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSaveSettings} className="space-y-4 text-xs">
              {category === 'leave' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      Casual Leave (days/yr)
                    </label>
                    <input
                      type="number"
                      value={settings.casualLeaveQuota}
                      onChange={(e) =>
                        setSettings({ ...settings, casualLeaveQuota: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      Sick Leave (days/yr)
                    </label>
                    <input
                      type="number"
                      value={settings.sickLeaveQuota}
                      onChange={(e) =>
                        setSettings({ ...settings, sickLeaveQuota: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      Earned Leave (days/yr)
                    </label>
                    <input
                      type="number"
                      value={settings.earnedLeaveQuota}
                      onChange={(e) =>
                        setSettings({ ...settings, earnedLeaveQuota: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                </div>
              )}

              {category === 'hours' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      Default Shift Start
                    </label>
                    <input
                      type="time"
                      value={settings.shiftStart}
                      onChange={(e) => setSettings({ ...settings, shiftStart: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      Default Shift End
                    </label>
                    <input
                      type="time"
                      value={settings.shiftEnd}
                      onChange={(e) => setSettings({ ...settings, shiftEnd: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                </div>
              )}

              {category === 'approvals' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between bg-slate-50 p-3 rounded-xl">
                    <span className="font-semibold text-slate-700">
                      Require HR approval for all Leave Requests
                    </span>
                    <Toggle
                      checked={Boolean(settings.requireHrApproval)}
                      onChange={(v) => setSettings({ ...settings, requireHrApproval: v })}
                    />
                  </div>
                  <div className="flex items-center justify-between bg-slate-50 p-3 rounded-xl">
                    <span className="font-semibold text-slate-700">
                      Require Personal Approver Name on Gate Pass
                    </span>
                    <Toggle
                      checked={Boolean(settings.gatePassApprovalRequired)}
                      onChange={(v) => setSettings({ ...settings, gatePassApprovalRequired: v })}
                    />
                  </div>
                </div>
              )}

              {category === 'notifications' && (
                <div className="space-y-3">
                  {[
                    ['notifyLateArrival', 'Notify HR on Late Arrivals'],
                    ['notifyMissingPunch', 'Alert HR on Missing Check-outs'],
                    ['notifyGatePass', 'Notify HR on Employee Gate Pass'],
                  ].map(([k, lbl]) => (
                    <div key={k} className="flex items-center justify-between bg-slate-50 p-3 rounded-xl">
                      <span className="font-semibold text-slate-700">{lbl}</span>
                      <Toggle
                        checked={Boolean(settings[k])}
                        onChange={(v) => setSettings({ ...settings, [k]: v })}
                      />
                    </div>
                  ))}
                </div>
              )}

              {category === 'company' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Company Name</label>
                    <input
                      type="text"
                      value={settings.companyName}
                      onChange={(e) => setSettings({ ...settings, companyName: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      Employee Code Prefix (HR / TL / Staff / Worker)
                    </label>
                    <input
                      type="text"
                      maxLength={6}
                      value={settings.codePrefix || 'YY'}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          codePrefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                        })
                      }
                      placeholder="YY"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 uppercase font-bold"
                    />
                    <p className="text-[10px] text-slate-400 mt-1">
                      All codes start with this prefix (e.g. {(settings.codePrefix || 'YY')}-001,{' '}
                      {(settings.codePrefix || 'YY')}-201). Change anytime here.
                    </p>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Working Days</label>
                    <input
                      type="text"
                      value={settings.workingDays}
                      onChange={(e) => setSettings({ ...settings, workingDays: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Saving...' : 'Save Settings'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Bottom Quick Access */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Zap className="w-4 h-4 text-indigo-600" />
          Quick Access
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Manage Shifts', icon: Calendar, tab: 'shifts', bg: 'bg-indigo-50 text-indigo-700' },
            { label: 'Leave Types', icon: Umbrella, tab: null, cat: 'leave', bg: 'bg-emerald-50 text-emerald-700' },
            { label: 'Departments', icon: Users, tab: 'employees', bg: 'bg-sky-50 text-sky-700' },
            { label: 'Working Days', icon: CalendarDays, tab: null, cat: 'company', bg: 'bg-amber-50 text-amber-800' },
            { label: 'Holidays', icon: CalendarDays, tab: 'holidays', bg: 'bg-rose-50 text-rose-700' },
            { label: 'User Roles', icon: UserCog, tab: null, cat: 'approvals', bg: 'bg-purple-50 text-purple-700' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  if (item.tab && onNavigate) onNavigate(item.tab);
                  else if (item.cat) setCategory(item.cat);
                }}
                className={`p-3.5 rounded-2xl flex flex-col items-center justify-center gap-2 text-xs font-bold hover:opacity-90 transition ${item.bg}`}
              >
                <Icon className="w-5 h-5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
