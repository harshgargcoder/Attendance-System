import { useEffect, useState } from 'react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import {
  Layers,
  CheckCircle2,
  Calendar,
  Clock,
  Plus,
  Settings,
  Pencil,
  Trash2,
  Users,
  RefreshCw,
  CalendarCog,
  Zap,
} from 'lucide-react';
import { api } from '../api';

const SHIFT_COLORS = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899'];

function formatTime12(hhmm) {
  if (!hhmm) return '—';
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h)) return hhmm;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ampm}`;
}

function calcWorkingHours(start, end) {
  if (!start || !end) return '—';
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  let diff = eh * 60 + em - (sh * 60 + sm);
  if (diff <= 0) diff += 24 * 60; // overnight shift
  const hrs = Math.floor(diff / 60);
  const mins = diff % 60;
  return `${hrs} h ${mins} min`;
}

function isOvernight(start, end) {
  if (!start || !end) return false;
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  return eh * 60 + em <= sh * 60 + sm;
}

export default function ShiftManagementView() {
  const [shifts, setShifts] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('config');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Add / Edit Shift modal/drawer state
  const [showForm, setShowForm] = useState(false);
  const [editingShiftId, setEditingShiftId] = useState(null);
  const [shiftForm, setShiftForm] = useState({
    name: '',
    startTime: '09:00',
    endTime: '17:30',
    graceMinutes: 10,
    lateLimitMinutes: 30,
    halfDayHours: 4,
    isDefault: false,
  });
  const [saving, setSaving] = useState(false);

  // Shift Rotation state
  const [rotDept, setRotDept] = useState('all');
  const [rotTargetShift, setRotTargetShift] = useState('General');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getShifts();
      setShifts(data.shifts || []);
      setEmployees(data.employees || []);
      if (data.shifts?.length > 0 && !rotTargetShift) {
        setRotTargetShift(data.shifts[0].name);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openAddForm = () => {
    setEditingShiftId(null);
    setShiftForm({
      name: '',
      startTime: '09:00',
      endTime: '17:30',
      graceMinutes: 10,
      lateLimitMinutes: 30,
      halfDayHours: 4,
      isDefault: false,
    });
    setShowForm(true);
  };

  const openEditForm = (s) => {
    setEditingShiftId(s.id);
    setShiftForm({
      name: s.name,
      startTime: s.start_time,
      endTime: s.end_time,
      graceMinutes: s.grace_minutes,
      lateLimitMinutes: s.late_limit_minutes,
      halfDayHours: s.half_day_hours,
      isDefault: s.is_default,
    });
    setShowForm(true);
  };

  const handleSaveShift = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');
    try {
      if (editingShiftId) {
        await api.updateShift(editingShiftId, shiftForm);
        setMessage(`Updated shift "${shiftForm.name}".`);
      } else {
        await api.createShift(shiftForm);
        setMessage(`Created shift "${shiftForm.name}".`);
      }
      setShowForm(false);
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleDefaultShift = async (s) => {
    try {
      await api.updateShift(s.id, { is_default: !s.is_default });
      setMessage(
        !s.is_default
          ? `Marked "${s.name}" as Default shift.`
          : `Removed Default from "${s.name}".`
      );
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to update default shift');
    }
  };

  const handleToggleShiftStatus = async (s) => {
    try {
      const next = s.status === 'active' ? 'inactive' : 'active';
      await api.updateShift(s.id, { status: next });
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteShift = async (s) => {
    const count = Number(s.assigned_count || 0);
    const warn =
      count > 0
        ? `Delete "${s.name}"?\n\nWarning: ${count} employee(s) are currently assigned to this shift.`
        : `Delete shift "${s.name}"?`;
    if (!window.confirm(warn)) return;
    setMessage('');
    setError('');
    try {
      await api.deleteShift(s.id);
      if (editingShiftId === s.id) {
        setEditingShiftId(null);
        setShowForm(false);
      }
      setMessage(`Deleted shift "${s.name}".`);
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to delete shift');
    }
  };

  const handleAssignEmployee = async (empId, shiftName) => {
    setMessage('');
    setError('');
    try {
      await api.assignEmployeeShift(empId, { shiftName });
      setMessage('Updated employee shift assignment.');
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleApplyRotation = async (e) => {
    e.preventDefault();
    const targetEmps =
      rotDept === 'all' ? employees : employees.filter((emp) => emp.department === rotDept);
    if (targetEmps.length === 0) return;
    setSaving(true);
    setMessage('');
    setError('');
    try {
      await api.assignEmployeeShift('bulk', {
        employeeIds: targetEmps.map((emp) => emp.id),
        shiftName: rotTargetShift,
      });
      setMessage(
        `Rotated ${targetEmps.length} employee(s) to "${rotTargetShift}" shift.`
      );
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading && shifts.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
        Loading shifts...
      </div>
    );
  }

  const totalAssigned =
    shifts.reduce((sum, s) => sum + Number(s.assigned_count || 0), 0) || employees.length;
  const defaultShift = shifts.find((s) => s.is_default) || shifts[0];
  const coveredCount = employees.filter((e) =>
    shifts.some((s) => s.name === e.shift_name && s.status === 'active')
  ).length;
  const coveragePct = totalAssigned > 0 ? Math.round((coveredCount / totalAssigned) * 100) : 100;

  const donutData = shifts.map((s) => ({
    name: s.name,
    value: s.assigned_count,
  }));
  const departments = Array.from(new Set(employees.map((e) => e.department).filter(Boolean)));

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Shift Management</h2>
          <p className="text-sm text-slate-500">
            Create and manage shifts, assign employees, set rules (late limit, half day, grace
            time) and view shift-wise allocation.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('rules')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-sm transition"
          >
            <Settings className="w-3.5 h-3.5" />
            Shift Settings
          </button>
          <button
            type="button"
            onClick={openAddForm}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Shift
          </button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex items-center gap-3.5">
          <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-600">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">Total Shifts</p>
            <p className="text-2xl font-bold text-slate-900">{shifts.length}</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex items-center gap-3.5">
          <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">Assigned Employees</p>
            <p className="text-2xl font-bold text-slate-900">{totalAssigned}</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex items-center gap-3.5">
          <div className="p-2.5 rounded-xl bg-sky-50 text-sky-600">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">Today&apos;s Active Shift</p>
            <p className="text-lg font-bold text-slate-900 leading-tight">
              {defaultShift?.name || 'General'}
            </p>
            <p className="text-[11px] text-slate-500">
              {defaultShift
                ? `${formatTime12(defaultShift.start_time)} – ${formatTime12(defaultShift.end_time)}`
                : '09:00 AM – 05:30 PM'}
            </p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex items-center gap-3.5">
          <div className="p-2.5 rounded-xl bg-amber-50 text-amber-600">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">Shift Coverage</p>
            <p className="text-2xl font-bold text-slate-900">{coveragePct}%</p>
          </div>
        </div>
      </div>

      {/* Add / Edit Shift Form */}
      {showForm && (
        <form
          onSubmit={handleSaveShift}
          className="bg-white rounded-2xl border border-indigo-200 p-5 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              {editingShiftId ? 'Edit Shift' : 'Create New Shift'}
            </h3>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={shiftForm.isDefault}
                onChange={(e) => setShiftForm({ ...shiftForm, isDefault: e.target.checked })}
                className="rounded border-slate-300"
              />
              Set as Default Shift
            </label>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Shift Name *
              </label>
              <input
                type="text"
                required
                value={shiftForm.name}
                onChange={(e) => setShiftForm({ ...shiftForm, name: e.target.value })}
                placeholder="Afternoon"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Start Time *
              </label>
              <input
                type="time"
                required
                value={shiftForm.startTime}
                onChange={(e) => setShiftForm({ ...shiftForm, startTime: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                End Time *
              </label>
              <input
                type="time"
                required
                value={shiftForm.endTime}
                onChange={(e) => setShiftForm({ ...shiftForm, endTime: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Grace (min)
              </label>
              <input
                type="number"
                value={shiftForm.graceMinutes}
                onChange={(e) => setShiftForm({ ...shiftForm, graceMinutes: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Late Limit (min/mo)
              </label>
              <input
                type="number"
                value={shiftForm.lateLimitMinutes}
                onChange={(e) => setShiftForm({ ...shiftForm, lateLimitMinutes: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Half Day (&lt;= hrs)
              </label>
              <input
                type="number"
                value={shiftForm.halfDayHours}
                onChange={(e) => setShiftForm({ ...shiftForm, halfDayHours: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
            >
              {saving ? 'Saving...' : editingShiftId ? 'Update Shift' : 'Create Shift'}
            </button>
          </div>
        </form>
      )}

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

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'config', label: 'Shift Configuration' },
          { id: 'assign', label: 'Shift Assignment' },
          { id: 'rotation', label: 'Shift Rotation' },
          { id: 'rules', label: 'Shift Rules' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
              activeTab === t.id
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Shift Configuration */}
      {activeTab === 'config' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">Configured Shifts</h3>
              </div>
              <button
                type="button"
                onClick={() => openCreateForm()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Shift
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold text-slate-500 uppercase">
                    <th className="py-3 px-4">Shift Name</th>
                    <th className="py-3 px-4">Timing</th>
                    <th className="py-3 px-4">Working Hours</th>
                    <th className="py-3 px-4">Grace Time</th>
                    <th className="py-3 px-4">Late Limit</th>
                    <th className="py-3 px-4">Half Day</th>
                    <th className="py-3 px-4">Assigned Employees</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shifts.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/60">
                      <td className="py-3.5 px-4 font-bold text-slate-900 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span>{s.name}</span>
                          <button
                            type="button"
                            onClick={() => handleToggleDefaultShift(s)}
                            title={s.is_default ? 'Click to unset Default' : 'Click to mark as Default'}
                            className={`text-[10px] px-2 py-0.5 rounded-full font-semibold transition cursor-pointer ${
                              s.is_default
                                ? 'bg-indigo-100 text-indigo-700 hover:bg-indigo-200'
                                : 'bg-slate-100 text-slate-500 hover:bg-indigo-50 hover:text-indigo-600'
                            }`}
                          >
                            {s.is_default ? '★ Default' : 'Set Default'}
                          </button>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 whitespace-nowrap">
                        {formatTime12(s.start_time)} – {formatTime12(s.end_time)}
                        {isOvernight(s.start_time, s.end_time) && (
                          <span className="ml-1 text-[10px] text-indigo-600 font-bold">(+1)</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">
                        {calcWorkingHours(s.start_time, s.end_time)}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">{s.grace_minutes} min</td>
                      <td className="py-3.5 px-4 text-slate-600">
                        {s.late_limit_minutes} min / month
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">&lt;= {s.half_day_hours} hrs</td>
                      <td className="py-3.5 px-4 font-bold text-slate-900">{s.assigned_count}</td>
                      <td className="py-3.5 px-4">
                        <button
                          type="button"
                          onClick={() => handleToggleShiftStatus(s)}
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                            s.status === 'active'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {s.status === 'active' ? '✓ Active' : 'Inactive'}
                        </button>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditForm(s)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 transition"
                            title="Edit Shift"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteShift(s)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition"
                            title="Delete Shift"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Shift-wise Employee Distribution Donut */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Shift-wise Employee Distribution
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 items-center gap-4">
                <div className="h-44 relative">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={donutData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={48}
                        outerRadius={70}
                        paddingAngle={3}
                      >
                        {donutData.map((entry, idx) => (
                          <Cell
                            key={entry.name}
                            fill={SHIFT_COLORS[idx % SHIFT_COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-lg font-bold text-slate-900">{totalAssigned}</span>
                    <span className="text-[10px] text-slate-500 font-semibold">Employees</span>
                  </div>
                </div>
                <div className="space-y-2 text-xs">
                  {shifts.map((s, idx) => {
                    const pctVal =
                      totalAssigned > 0
                        ? ((s.assigned_count / totalAssigned) * 100).toFixed(1)
                        : '0.0';
                    return (
                      <div key={s.id} className="flex items-center gap-2 font-semibold text-slate-700">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: SHIFT_COLORS[idx % SHIFT_COLORS.length] }}
                        />
                        <span>
                          {s.name} — <strong>{s.assigned_count}</strong> ({pctVal}%)
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
              <div className="flex items-center gap-2">
                <Zap className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">Quick Actions</h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('assign')}
                  className="p-4 rounded-2xl bg-indigo-50/70 hover:bg-indigo-100/70 border border-indigo-100 flex flex-col items-center text-center gap-2 transition"
                >
                  <Users className="w-6 h-6 text-indigo-600" />
                  <span className="text-xs font-bold text-indigo-900">
                    Assign Shifts to Employees
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('rotation')}
                  className="p-4 rounded-2xl bg-emerald-50/70 hover:bg-emerald-100/70 border border-emerald-100 flex flex-col items-center text-center gap-2 transition"
                >
                  <RefreshCw className="w-6 h-6 text-emerald-600" />
                  <span className="text-xs font-bold text-emerald-900">Set Shift Rotation</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('rules')}
                  className="p-4 rounded-2xl bg-sky-50/70 hover:bg-sky-100/70 border border-sky-100 flex flex-col items-center text-center gap-2 transition"
                >
                  <CalendarCog className="w-6 h-6 text-sky-600" />
                  <span className="text-xs font-bold text-sky-900">Update Shift Rules</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Shift Assignment */}
      {activeTab === 'assign' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900">Assign Shifts to Employees</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold text-slate-500 uppercase">
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Assigned Shift</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-50/60">
                    <td className="py-3 px-4 font-bold text-slate-700">{emp.employee_code}</td>
                    <td className="py-3 px-4 font-semibold text-slate-900">{emp.name}</td>
                    <td className="py-3 px-4 text-slate-600">{emp.department}</td>
                    <td className="py-3 px-4">
                      <select
                        value={emp.shift_name}
                        onChange={(e) => handleAssignEmployee(emp.id, e.target.value)}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        {shifts.map((s) => (
                          <option key={s.id} value={s.name}>
                            {s.name} ({formatTime12(s.start_time)} – {formatTime12(s.end_time)})
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Shift Rotation */}
      {activeTab === 'rotation' && (
        <form
          onSubmit={handleApplyRotation}
          className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-4"
        >
          <div>
            <h3 className="text-sm font-bold text-slate-900">Department / Bulk Shift Rotation</h3>
            <p className="text-xs text-slate-500">
              Rotate an entire department or all employees to a target shift in one click.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Department</label>
              <select
                value={rotDept}
                onChange={(e) => setRotDept(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              >
                <option value="all">All Departments ({employees.length})</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Target Shift
              </label>
              <select
                value={rotTargetShift}
                onChange={(e) => setRotTargetShift(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              >
                {shifts.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name} ({formatTime12(s.start_time)} – {formatTime12(s.end_time)})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
            >
              {saving ? 'Rotating...' : 'Apply Shift Rotation'}
            </button>
          </div>
        </form>
      )}

      {/* Tab 4: Shift Rules */}
      {activeTab === 'rules' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {shifts.map((s) => (
            <div
              key={s.id}
              className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">{s.name} Rules</h3>
                <button
                  type="button"
                  onClick={() => openEditForm(s)}
                  className="text-xs font-semibold text-indigo-600 hover:underline"
                >
                  Edit
                </button>
              </div>
              <div className="text-xs text-slate-600 space-y-1">
                <p>
                  Timing: <strong>{formatTime12(s.start_time)} – {formatTime12(s.end_time)}</strong>
                </p>
                <p>
                  Grace Time: <strong>{s.grace_minutes} min</strong>
                </p>
                <p>
                  Monthly Late Limit: <strong>{s.late_limit_minutes} min / month</strong>
                </p>
                <p>
                  Half Day Threshold: <strong>&lt;= {s.half_day_hours} hrs</strong>
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
