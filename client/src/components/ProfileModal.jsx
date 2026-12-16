import { useEffect, useState } from 'react';
import { User, Lock, Bell, Settings, X, Save, CheckCircle2 } from 'lucide-react';
import { api } from '../api';

export default function ProfileModal({
  user,
  initialTab = 'info',
  onClose,
  onUserUpdated,
}) {
  const isHR = user.role === 'hr';
  const [tab, setTab] = useState(initialTab);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Profile info
  const [name, setName] = useState(user.name || '');
  const [email, setEmail] = useState(user.email || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [designation, setDesignation] = useState(user.designation || '');
  const [department, setDepartment] = useState(user.department || '');
  const [employeeCode, setEmployeeCode] = useState(user.employee_code || '');

  // Password
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Notification settings (HR)
  const [notifSettings, setNotifSettings] = useState({
    notifyLateArrival: true,
    notifyMissingPunch: true,
    notifyGatePass: true,
  });

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (isHR && tab === 'notifications') {
      api
        .getSettings()
        .then((res) => {
          if (res.settings) {
            setNotifSettings({
              notifyLateArrival: Boolean(res.settings.notifyLateArrival),
              notifyMissingPunch: Boolean(res.settings.notifyMissingPunch),
              notifyGatePass: Boolean(res.settings.notifyGatePass),
            });
          }
        })
        .catch(() => {});
    }
  }, [isHR, tab]);

  const handleSaveInfo = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const res = await api.updateProfile({
        name,
        email,
        phone,
        designation,
        department,
        ...(isHR ? { employeeCode } : {}),
      });
      onUserUpdated(res.user);
      setMessage('Profile updated successfully.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSavePassword = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSaving(true);
    try {
      await api.updateProfile({ newPassword });
      setNewPassword('');
      setConfirmPassword('');
      setMessage('Password updated successfully.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveNotifications = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const cur = await api.getSettings();
      await api.saveSettings({ ...(cur.settings || {}), ...notifSettings });
      setMessage('Notification preferences saved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const tabs = [
    { id: 'info', label: 'Profile Information', icon: User },
    { id: 'password', label: 'Change Password', icon: Lock },
    ...(isHR ? [{ id: 'notifications', label: 'Notification Settings', icon: Bell }] : []),
    { id: 'preferences', label: 'Preferences', icon: Settings },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-indigo-600 text-white">
              <User className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">My Profile</h3>
              <p className="text-xs text-slate-500">View and update your personal information</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="grid grid-cols-1 md:grid-cols-12 min-h-[380px]">
          {/* Left Tabs */}
          <div className="md:col-span-4 bg-slate-50/70 border-b md:border-b-0 md:border-r border-slate-100 p-3 space-y-1">
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id);
                    setMessage('');
                    setError('');
                  }}
                  className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition ${
                    active
                      ? 'bg-indigo-100/80 text-indigo-700'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* Right Content */}
          <div className="md:col-span-8 p-6 space-y-4">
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

            {tab === 'info' && (
              <form onSubmit={handleSaveInfo} className="space-y-4">
                <div className="flex items-center gap-3.5 pb-2">
                  <div className="w-14 h-14 rounded-full bg-indigo-600 text-white font-bold text-xl flex items-center justify-center shrink-0">
                    {(user.name || 'U').charAt(0)}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-bold text-slate-900">{user.name}</h4>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-semibold">
                        {isHR ? 'HR' : 'Employee'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {isHR ? 'HR Code' : 'Employee Code'}: {user.employee_code || 'N/A'} |
                      Department: {user.department}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Full Name *</label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Email *</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Phone</label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Designation</label>
                    <input
                      type="text"
                      value={designation}
                      onChange={(e) => setDesignation(e.target.value)}
                      placeholder={isHR ? 'HR Manager' : 'Software Engineer'}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Department</label>
                    <input
                      type="text"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      {isHR ? 'HR Code' : 'Employee Code'}
                    </label>
                    <input
                      type="text"
                      disabled={!isHR}
                      value={employeeCode}
                      onChange={(e) => setEmployeeCode(e.target.value)}
                      className={`w-full px-3 py-2 rounded-xl border ${
                        isHR
                          ? 'border-slate-300 bg-white'
                          : 'border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed'
                      }`}
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? 'Saving...' : 'Update Profile'}
                  </button>
                </div>
              </form>
            )}

            {tab === 'password' && (
              <form onSubmit={handleSavePassword} className="space-y-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">
                    New Password (min 6 characters)
                  </label>
                  <input
                    type="password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">
                    Confirm New Password
                  </label>
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl border border-slate-300 font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                  >
                    {saving ? 'Updating...' : 'Update Password'}
                  </button>
                </div>
              </form>
            )}

            {tab === 'notifications' && isHR && (
              <form onSubmit={handleSaveNotifications} className="space-y-4 text-xs">
                {[
                  ['notifyLateArrival', 'Late Arrival Alerts'],
                  ['notifyMissingPunch', 'Missing Check-out Punch Alerts'],
                  ['notifyGatePass', 'Employee Gate Pass Notifications'],
                ].map(([k, lbl]) => (
                  <label
                    key={k}
                    className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer"
                  >
                    <span className="font-semibold text-slate-700">{lbl}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(notifSettings[k])}
                      onChange={(e) =>
                        setNotifSettings({ ...notifSettings, [k]: e.target.checked })
                      }
                      className="rounded border-slate-300"
                    />
                  </label>
                ))}
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl border border-slate-300 font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                  >
                    {saving ? 'Saving...' : 'Save Preferences'}
                  </button>
                </div>
              </form>
            )}

            {tab === 'preferences' && (
              <div className="space-y-3 text-xs text-slate-600">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <p className="font-bold text-slate-900">Shift &amp; Attendance Preferences</p>
                  <p>
                    Default Shift: <strong>09:00 AM – 05:30 PM</strong>
                  </p>
                  <p>
                    Monthly Late Allowance: <strong>30 minutes / month</strong>
                  </p>
                  <p>
                    Half Day Rule: <strong>&lt;= 4 hours worked</strong>
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
