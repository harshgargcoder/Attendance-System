import { Fragment, useEffect, useState } from 'react';
import {
  Users,
  CheckCircle2,
  PauseCircle,
  Hourglass,
  UserX,
  Search,
  Download,
  Eye,
  Pencil,
  Calendar,
  Upload,
  UserPlus,
  RotateCcw,
} from 'lucide-react';
import { api } from '../api';
import Pagination from './Pagination';
import EmployeeDetailPanel from './EmployeeDetailPanel';

const DEPT_COLORS = [
  'bg-indigo-100 text-indigo-700',
  'bg-sky-100 text-sky-700',
  'bg-emerald-100 text-emerald-700',
  'bg-amber-100 text-amber-800',
  'bg-purple-100 text-purple-700',
];

export default function EmployeeManagementView() {
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('directory');
  const [selectedEmpId, setSelectedEmpId] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Filters & pagination
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);

  // Add Employee form
  const [newEmp, setNewEmp] = useState({
    name: '',
    employeeCode: '',
    email: '',
    department: 'Engineering',
    designation: '',
    phone: '',
    password: 'admin123',
  });
  const [saving, setSaving] = useState(false);

  // Inline Edit Employee state
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({
    name: '',
    email: '',
    department: '',
    designation: '',
    phone: '',
    joiningDate: '',
    employmentStatus: 'active',
  });

  // Bulk upload CSV text
  const [bulkText, setBulkText] = useState(
    'name,employeeCode,email,department,designation,phone\nKiran Rao,YY-108,kiran@company.com,Engineering,QA Engineer,+91 9876543210'
  );

  const loadEmployees = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getEmployees();
      setEmployees(data.employees || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEmployees();
  }, []);

  useEffect(() => {
    setPage(1);
  }, [search, deptFilter, statusFilter]);

  if (selectedEmpId) {
    return (
      <EmployeeDetailPanel
        employeeIdOrCode={selectedEmpId}
        onBack={() => setSelectedEmpId(null)}
      />
    );
  }

  const total = employees.length;
  const onLeaveCount = employees.filter((e) => e.on_leave_today).length;
  const resignedCount = employees.filter((e) => e.employment_status === 'resigned').length;
  const inactiveCount = employees.filter((e) => e.employment_status === 'inactive').length;
  const activeCount = employees.filter(
    (e) => (e.employment_status || 'active') === 'active' && !e.on_leave_today
  ).length;
  const pct = (n) => (total > 0 ? `${((n / total) * 100).toFixed(1)}%` : '0.0%');

  const departments = Array.from(new Set(employees.map((e) => e.department).filter(Boolean)));

  const filtered = employees.filter((e) => {
    const q = search.trim().toLowerCase();
    if (q) {
      const match =
        e.name.toLowerCase().includes(q) ||
        (e.employee_code || '').toLowerCase().includes(q) ||
        (e.email || '').toLowerCase().includes(q) ||
        (e.phone || '').toLowerCase().includes(q);
      if (!match) return false;
    }
    if (deptFilter !== 'all' && e.department !== deptFilter) return false;
    if (statusFilter === 'on_leave' && !e.on_leave_today) return false;
    if (
      statusFilter !== 'all' &&
      statusFilter !== 'on_leave' &&
      (e.employment_status || 'active') !== statusFilter
    ) {
      return false;
    }
    return true;
  });

  const pageSlice = filtered.slice((page - 1) * 10, page * 10);

  const openEdit = (emp) => {
    if (editingId === emp.id) {
      setEditingId(null);
      return;
    }
    setEditingId(emp.id);
    setEditForm({
      name: emp.name || '',
      email: emp.email || '',
      department: emp.department || 'Engineering',
      designation: emp.designation || '',
      phone: emp.phone || '',
      joiningDate: emp.joining_date || '',
      employmentStatus: emp.employment_status || 'active',
    });
  };

  const handleSaveEdit = async (e, empId) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');
    try {
      await api.updateEmployee(empId, editForm);
      setMessage('Employee record updated.');
      setEditingId(null);
      await loadEmployees();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateEmployee = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const res = await api.createEmployee(newEmp);
      setMessage(
        `Added ${res.employee.name} (${res.employee.employee_code}). Employee can now log in.`
      );
      setNewEmp({
        name: '',
        employeeCode: '',
        email: '',
        department: 'Engineering',
        designation: '',
        phone: '',
        password: 'admin123',
      });
      setActiveTab('directory');
      await loadEmployees();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleBulkUpload = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const lines = bulkText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 2) {
        throw new Error('Provide a header row and at least one employee row.');
      }
      const rows = lines.slice(1).map((line) => {
        const [name, employeeCode, email, department, designation, phone] = line
          .split(',')
          .map((s) => (s || '').trim());
        return { name, employeeCode, email, department, designation, phone };
      });
      const res = await api.bulkCreateEmployees(rows);
      setMessage(`Bulk upload complete: ${res.created} created, ${res.skipped} skipped.`);
      setActiveTab('directory');
      await loadEmployees();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleExportDirectoryCsv = () => {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = ['Code', 'Name', 'Email', 'Department', 'Designation', 'Phone', 'Joining Date', 'Status'];
    const lines = [headers.map(esc).join(',')];
    for (const emp of filtered) {
      lines.push(
        [
          emp.employee_code,
          emp.name,
          emp.email,
          emp.department,
          emp.designation || '',
          emp.phone || '',
          emp.joining_date || '',
          emp.on_leave_today ? 'On Leave' : emp.employment_status || 'active',
        ]
          .map(esc)
          .join(',')
      );
    }
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'employee-directory.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Employee Management</h2>
        <p className="text-sm text-slate-500">
          Manage employee records, view details, add new employees and control employment status.
        </p>
      </div>

      {/* 5 KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
          <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
            <Users className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Total Employees</p>
            <p className="text-lg font-bold text-slate-900">{total}</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
          <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Active</p>
            <p className="text-lg font-bold text-slate-900">
              {activeCount}{' '}
              <span className="text-[11px] font-semibold text-emerald-600">({pct(activeCount)})</span>
            </p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
          <div className="p-2 rounded-xl bg-amber-50 text-amber-600">
            <PauseCircle className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">On Leave</p>
            <p className="text-lg font-bold text-slate-900">
              {onLeaveCount}{' '}
              <span className="text-[11px] font-semibold text-amber-600">({pct(onLeaveCount)})</span>
            </p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
          <div className="p-2 rounded-xl bg-purple-50 text-purple-600">
            <Hourglass className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Resigned</p>
            <p className="text-lg font-bold text-slate-900">
              {resignedCount}{' '}
              <span className="text-[11px] font-semibold text-purple-600">({pct(resignedCount)})</span>
            </p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
          <div className="p-2 rounded-xl bg-rose-50 text-rose-600">
            <UserX className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Inactive</p>
            <p className="text-lg font-bold text-slate-900">
              {inactiveCount}{' '}
              <span className="text-[11px] font-semibold text-rose-600">({pct(inactiveCount)})</span>
            </p>
          </div>
        </div>
      </div>

      {/* 4 Sub-Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'directory', label: 'Employee Directory' },
          { id: 'add', label: 'Add Employee' },
          { id: 'bulk', label: 'Bulk Upload' },
          { id: 'export', label: 'Import / Export' },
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

      {/* Tab 1: Employee Directory */}
      {activeTab === 'directory' && (
        <>
          <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col lg:flex-row gap-2.5 items-stretch lg:items-center">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, code, email or phone..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
            >
              <option value="all">All Departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
            >
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="on_leave">On Leave</option>
              <option value="resigned">Resigned</option>
              <option value="inactive">Inactive</option>
            </select>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setDeptFilter('all');
                setStatusFilter('all');
              }}
              className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
            <button
              type="button"
              onClick={handleExportDirectoryCsv}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5" />
              Export Excel
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
              <Users className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">
                Employee Directory ({filtered.length})
              </h3>
            </div>
            {loading ? (
              <div className="p-8 text-center text-sm text-slate-500">Loading employees...</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold text-slate-500 uppercase">
                      <th className="py-3 px-4">Employee</th>
                      <th className="py-3 px-4">Code</th>
                      <th className="py-3 px-4">Department</th>
                      <th className="py-3 px-4">Designation</th>
                      <th className="py-3 px-4">Joining Date</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pageSlice.map((emp) => {
                      const deptCls =
                        DEPT_COLORS[(emp.department || '').length % DEPT_COLORS.length];
                      const isEditing = editingId === emp.id;
                      const empStatus = emp.on_leave_today
                        ? 'on_leave'
                        : emp.employment_status || 'active';

                      return (
                        <Fragment key={emp.id}>
                          <tr className="hover:bg-slate-50/60">
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center shrink-0">
                                  {emp.name.charAt(0)}
                                </div>
                                <div>
                                  <p className="font-bold text-slate-900">{emp.name}</p>
                                  <p className="text-[11px] text-slate-500">{emp.email}</p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4 font-bold text-slate-700">
                              {emp.employee_code}
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${deptCls}`}
                              >
                                {emp.department}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-slate-700">{emp.designation || '—'}</td>
                            <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                                {emp.joining_date || '—'}
                              </span>
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                                  empStatus === 'active'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : empStatus === 'on_leave'
                                    ? 'bg-amber-100 text-amber-800'
                                    : empStatus === 'resigned'
                                    ? 'bg-purple-100 text-purple-700'
                                    : 'bg-rose-100 text-rose-700'
                                }`}
                              >
                                {empStatus === 'active'
                                  ? '✓ Active'
                                  : empStatus === 'on_leave'
                                  ? 'On Leave'
                                  : empStatus === 'resigned'
                                  ? 'Resigned'
                                  : 'Inactive'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setSelectedEmpId(emp.id)}
                                  className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
                                  title="View Employee Details"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEdit(emp)}
                                  className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                                  title="Edit Employee"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>

                          {isEditing && (
                            <tr className="bg-slate-50/80">
                              <td colSpan={7} className="p-4">
                                <form
                                  onSubmit={(e) => handleSaveEdit(e, emp.id)}
                                  className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
                                >
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      Name
                                    </label>
                                    <input
                                      type="text"
                                      required
                                      value={editForm.name}
                                      onChange={(e) =>
                                        setEditForm({ ...editForm, name: e.target.value })
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      Department
                                    </label>
                                    <input
                                      type="text"
                                      value={editForm.department}
                                      onChange={(e) =>
                                        setEditForm({ ...editForm, department: e.target.value })
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      Designation
                                    </label>
                                    <input
                                      type="text"
                                      value={editForm.designation}
                                      onChange={(e) =>
                                        setEditForm({ ...editForm, designation: e.target.value })
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      Employment Status
                                    </label>
                                    <select
                                      value={editForm.employmentStatus}
                                      onChange={(e) =>
                                        setEditForm({
                                          ...editForm,
                                          employmentStatus: e.target.value,
                                        })
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                                    >
                                      <option value="active">Active</option>
                                      <option value="resigned">Resigned</option>
                                      <option value="inactive">Inactive</option>
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      Joining Date
                                    </label>
                                    <input
                                      type="date"
                                      value={editForm.joiningDate}
                                      onChange={(e) =>
                                        setEditForm({ ...editForm, joiningDate: e.target.value })
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      Phone
                                    </label>
                                    <input
                                      type="text"
                                      value={editForm.phone}
                                      onChange={(e) =>
                                        setEditForm({ ...editForm, phone: e.target.value })
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                                    />
                                  </div>
                                  <div className="sm:col-span-2 flex justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setEditingId(null)}
                                      className="px-4 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="submit"
                                      disabled={saving}
                                      className="px-4 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold"
                                    >
                                      Save Changes
                                    </button>
                                  </div>
                                </form>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <Pagination
              currentPage={page}
              totalItems={filtered.length}
              pageSize={10}
              onPageChange={setPage}
            />
          </div>
        </>
      )}

      {/* Tab 2: Add Employee */}
      {activeTab === 'add' && (
        <form
          onSubmit={handleCreateEmployee}
          className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-4"
        >
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">Add New Employee</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              type="text"
              required
              value={newEmp.name}
              onChange={(e) => setNewEmp({ ...newEmp, name: e.target.value })}
              placeholder="Full Name *"
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <input
              type="text"
              required
              value={newEmp.employeeCode}
              onChange={(e) => setNewEmp({ ...newEmp, employeeCode: e.target.value })}
              placeholder="Employee Code * (e.g. YY-106)"
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
            />
            <input
              type="email"
              required
              value={newEmp.email}
              onChange={(e) => setNewEmp({ ...newEmp, email: e.target.value })}
              placeholder="Email *"
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <input
              type="text"
              value={newEmp.department}
              onChange={(e) => setNewEmp({ ...newEmp, department: e.target.value })}
              placeholder="Department"
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <input
              type="text"
              value={newEmp.designation}
              onChange={(e) => setNewEmp({ ...newEmp, designation: e.target.value })}
              placeholder="Designation"
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <input
              type="text"
              value={newEmp.phone}
              onChange={(e) => setNewEmp({ ...newEmp, phone: e.target.value })}
              placeholder="Phone"
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <input
              type="text"
              required
              value={newEmp.password}
              onChange={(e) => setNewEmp({ ...newEmp, password: e.target.value })}
              placeholder="Temp Password"
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              {saving ? 'Creating...' : 'Create Employee'}
            </button>
          </div>
        </form>
      )}

      {/* Tab 3: Bulk Upload */}
      {activeTab === 'bulk' && (
        <form
          onSubmit={handleBulkUpload}
          className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3"
        >
          <div className="flex items-center gap-2">
            <Upload className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">Bulk Upload Employees (CSV)</h3>
          </div>
          <p className="text-xs text-slate-500">
            Paste CSV lines with columns: <code>name,employeeCode,email,department,designation,phone</code>{' '}
            (temporary password defaults to <code>admin123</code>).
          </p>
          <textarea
            rows={5}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            className="w-full p-3 rounded-xl border border-slate-300 text-xs font-mono"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
            >
              {saving ? 'Uploading...' : 'Upload Employees'}
            </button>
          </div>
        </form>
      )}

      {/* Tab 4: Import / Export */}
      {activeTab === 'export' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Export Employee Directory</h3>
            <p className="text-xs text-slate-500">
              Download all {filtered.length} filtered employee records as an Excel-compatible CSV file.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportDirectoryCsv}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
          >
            <Download className="w-4 h-4" />
            Export Excel (CSV)
          </button>
        </div>
      )}
    </div>
  );
}
