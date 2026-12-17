import { useEffect, useState } from 'react';
import {
  DoorOpen,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Search,
  PlusCircle,
  UserCheck,
  Download,
  FileText,
} from 'lucide-react';
import { api } from '../api';
import Pagination from './Pagination';
import { shareOrDownloadFile, exportPdfTable } from '../utils/exportFile';

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

export default function GatePassesView({ user, onSelectEmployee }) {
  const isHR = user.role === 'hr';
  const [records, setRecords] = useState([]);
  const [gatePassRequests, setGatePassRequests] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Search & Filter
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // all | active | returned
  const [page, setPage] = useState(1);

  // Issue / Log Gate Pass Form
  const [showForm, setShowForm] = useState(!isHR);
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [gpDate, setGpDate] = useState(todayISO());
  const [gpOut, setGpOut] = useState('');
  const [gpIn, setGpIn] = useState('');
  const [gpReason, setGpReason] = useState('');
  const [gpApprovedBy, setGpApprovedBy] = useState(isHR ? user.name || '' : '');
  const [todayEntryTime, setTodayEntryTime] = useState('');
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [attRes, empRes, permRes] = await Promise.all([
        api.getAttendance(),
        isHR ? api.getEmployees() : Promise.resolve({ employees: [] }),
        api.getPermissions().catch(() => ({ permissions: [] })),
      ]);
      const allAtt = attRes.records || [];
      setRecords(allAtt.filter((r) => r.gate_pass_out));
      setGatePassRequests(
        (permRes.permissions || []).filter((p) => p.permission_type === 'Gate Pass')
      );
      if (isHR) {
        const emps = empRes.employees || [];
        setEmployees(emps);
        if (!selectedEmpId && emps.length > 0) {
          setSelectedEmpId(String(emps[0].id));
        }
      } else {
        const todayRec = allAtt.find((r) => r.date === todayISO());
        if (todayRec) {
          setTodayEntryTime(todayRec.entry_time || '');
          setGpOut(todayRec.gate_pass_out || '');
          setGpIn(todayRec.gate_pass_in || '');
          setGpReason(todayRec.gate_pass_reason || '');
          setGpApprovedBy(todayRec.gate_pass_approved_by || '');
        }
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [isHR]);

  const handleSaveGatePass = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      if (isHR) {
        const payload = {
          date: gpDate,
          gatePassOut: gpOut || undefined,
          gatePassIn: gpIn || undefined,
          gatePassReason: gpReason,
          gatePassApprovedBy: gpApprovedBy,
          employeeId: Number(selectedEmpId),
        };
        await api.markAttendance(payload);
        setSuccess('Gate pass saved successfully.');
        setGpOut('');
        setGpIn('');
        setGpReason('');
        setShowForm(false);
      } else {
        await api.createPermission({
          requestDate: todayISO(),
          permissionType: 'Gate Pass',
          fromTime: gpOut,
          toTime: gpIn || null,
          reason: gpReason.trim(),
        });
        setSuccess('Gate pass approval raised and sent to your Team Leader.');
        setGpOut('');
        setGpIn('');
        setGpReason('');
      }
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const activeOutCount = records.filter((r) => r.gate_pass_out && !r.gate_pass_in).length;
  const returnedCount = records.filter((r) => r.gate_pass_out && r.gate_pass_in).length;
  const absentNoReturnCount = records.filter(
    (r) => r.gate_pass_out && !r.gate_pass_in && r.status === 'absent'
  ).length;

  const q = search.trim().toLowerCase();
  const filtered = records.filter((r) => {
    if (statusFilter === 'active' && r.gate_pass_in) return false;
    if (statusFilter === 'returned' && !r.gate_pass_in) return false;
    if (q) {
      return (
        String(r.employee_name || '').toLowerCase().includes(q) ||
        String(r.employee_code || '').toLowerCase().includes(q) ||
        String(r.gate_pass_reason || '').toLowerCase().includes(q) ||
        String(r.gate_pass_approved_by || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const pageSlice = filtered.slice((page - 1) * 10, page * 10);

  const handleExportExcel = async () => {
    const headers = ['Employee', 'Code', 'Date', 'Out', 'In', 'Reason', 'Approved By', 'Status'];
    const lines = [
      headers.join(','),
      ...filtered.map((r) =>
        [
          `"${String(r.employee_name || user.name || '').replace(/"/g, '""')}"`,
          r.employee_code || user.employee_code || '',
          r.date,
          r.gate_pass_out || '',
          r.gate_pass_in || '',
          `"${String(r.gate_pass_reason || '').replace(/"/g, '""')}"`,
          `"${String(r.gate_pass_approved_by || '').replace(/"/g, '""')}"`,
          r.gate_pass_in ? 'Returned' : r.status === 'absent' ? 'Absent (No Return)' : 'Active Out',
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    await shareOrDownloadFile(blob, 'HRAMS-Gate-Passes.csv', 'HRAMS Gate Passes');
  };

  const handleExportPdf = async () => {
    await exportPdfTable({
      title: isHR ? 'HRAMS — Employee Gate Passes' : `HRAMS — My Gate Passes (${user.employee_code})`,
      subtitle: `Total Records: ${filtered.length}`,
      columns: ['Employee', 'Code', 'Date', 'Out', 'In', 'Reason', 'Approved By', 'Status'],
      rows: filtered.map((r) => [
        r.employee_name || user.name || '',
        r.employee_code || user.employee_code || '',
        r.date,
        r.gate_pass_out || '—',
        r.gate_pass_in || 'Not returned',
        r.gate_pass_reason || '—',
        r.gate_pass_approved_by || '—',
        r.gate_pass_in ? 'Returned' : r.status === 'absent' ? 'Absent' : 'Active Out',
      ]),
      filename: 'HRAMS-Gate-Passes.pdf',
    });
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <DoorOpen className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              {isHR ? 'Gate Passes' : 'My Gate Passes'}
            </h2>
            <p className="text-xs text-slate-500">
              {isHR
                ? 'Issue, review & track employee gate passes (out/in time, reason & approval).'
                : 'Log a gate pass for today and track your gate pass history.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 shadow-sm"
          >
            <FileText className="w-3.5 h-3.5 text-indigo-600" />
            PDF
          </button>
          {isHR && (
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 shadow-sm"
            >
              <PlusCircle className="w-4 h-4" />
              {showForm ? 'Close Form' : 'Issue Gate Pass'}
            </button>
          )}
        </div>
      </div>

      {/* 4 Gate Pass KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <DoorOpen className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">Total Gate Passes</p>
            <p className="text-xl font-bold text-slate-900">{records.length}</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">Active (Out)</p>
            <p className="text-xl font-bold text-slate-900">{activeOutCount}</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">Returned</p>
            <p className="text-xl font-bold text-slate-900">{returnedCount}</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">No-Return Absent</p>
            <p className="text-xl font-bold text-slate-900">{absentNoReturnCount}</p>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {error}
        </div>
      )}
      {success && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
          {success}
        </div>
      )}

      {/* Issue / Log Gate Pass Form */}
      {showForm && (
        <form
          onSubmit={handleSaveGatePass}
          className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">
                {isHR ? 'Issue / Log Employee Gate Pass' : "Log Today's Gate Pass"}
              </h3>
            </div>
            <span className="text-[11px] text-amber-700 bg-amber-50 px-2.5 py-1 rounded-full font-medium">
              Rule: &lt; 4 hrs worked + gate pass without return = Absent
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            {isHR && (
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Employee *
                </label>
                <select
                  required
                  value={selectedEmpId}
                  onChange={(e) => setSelectedEmpId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.employee_code})
                    </option>
                  ))}
                </select>
              </div>
            )}
            {isHR && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Date *</label>
                <input
                  type="date"
                  required
                  value={gpDate}
                  onChange={(e) => setGpDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
            )}
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Gate Pass Out *
              </label>
              <input
                type="time"
                required
                value={gpOut}
                onChange={(e) => setGpOut(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Gate Pass In
              </label>
              <input
                type="time"
                value={gpIn}
                onChange={(e) => setGpIn(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            {isHR ? (
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Approved By *
                </label>
                <input
                  type="text"
                  required
                  value={gpApprovedBy}
                  onChange={(e) => setGpApprovedBy(e.target.value)}
                  placeholder="Personal name"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Team Leader
                </label>
                <div className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-amber-50/70 text-xs font-bold text-amber-900 truncate">
                  {user?.reporting_to_name
                    ? `${user.reporting_to_name}${user.reporting_to_code ? ` (${user.reporting_to_code})` : ''}`
                    : 'Not Assigned'}
                </div>
              </div>
            )}
            <div className={isHR ? 'sm:col-span-2 lg:col-span-5' : 'sm:col-span-2 lg:col-span-2'}>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Reason *
              </label>
              <input
                type="text"
                required
                value={gpReason}
                onChange={(e) => setGpReason(e.target.value)}
                placeholder="e.g. Bank work, personal medical errand..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm disabled:opacity-60"
            >
              {saving ? 'Submitting...' : isHR ? 'Save Gate Pass' : 'Raise Approval'}
            </button>
          </div>
        </form>
      )}

      {/* Gate Pass Approval Requests (Employee -> Team Leader -> HR Notification) */}
      {gatePassRequests.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Gate Pass Approval Requests ({gatePassRequests.length})
            </h3>
            <span className="text-[11px] text-slate-500">Team Leader Approval · HR Notified on Decision</span>
          </div>
          <div className="divide-y divide-slate-100">
            {gatePassRequests.map((req) => (
              <div key={req.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    {isHR && req.employee_name ? `${req.employee_name} (${req.employee_code || ''}) · ` : ''}
                    {String(req.request_date).slice(0, 10)} · {req.from_time || '--'} – {req.to_time || '--'}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">{req.reason}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Team Leader: {req.team_leader_name || 'Not Assigned'}
                    {req.decision_note ? ` · Note: ${req.decision_note}` : ''}
                  </p>
                </div>
                <span
                  className={`self-start sm:self-center px-2.5 py-0.5 rounded-full text-[11px] font-bold capitalize ${
                    req.status === 'approved'
                      ? 'bg-emerald-100 text-emerald-700'
                      : req.status === 'rejected'
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-amber-100 text-amber-700'
                  }`}
                >
                  {req.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-slate-200 w-fit">
          {[
            { id: 'all', label: `All (${records.length})` },
            { id: 'active', label: `Active Out (${activeOutCount})` },
            { id: 'returned', label: `Returned (${returnedCount})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setStatusFilter(t.id);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                statusFilter === t.id
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search name, code, reason..."
            className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </div>

      {/* Gate Pass History Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            Gate Pass Records ({filtered.length})
          </h3>
          <span className="text-xs text-slate-500">Page {page}</span>
        </div>
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading gate passes...</div>
        ) : pageSlice.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            No gate pass records found.
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase">
                  <tr>
                    {isHR && <th className="py-3 px-4">Employee</th>}
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Out → In</th>
                    <th className="py-3 px-4">Reason</th>
                    <th className="py-3 px-4">Approved By</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pageSlice.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      {isHR && (
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => onSelectEmployee?.(r.employee_code || r.employee_id)}
                              className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center shrink-0 hover:bg-indigo-200 cursor-pointer"
                            >
                              {String(r.employee_name || 'E').charAt(0)}
                            </button>
                            <div>
                              <button
                                type="button"
                                onClick={() =>
                                  onSelectEmployee?.(r.employee_code || r.employee_id)
                                }
                                className="font-bold text-slate-900 hover:text-indigo-700 hover:underline cursor-pointer block text-left"
                              >
                                {r.employee_name}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onSelectEmployee?.(r.employee_code || r.employee_id)
                                }
                                className="text-[11px] text-indigo-600 font-semibold hover:underline cursor-pointer"
                              >
                                {r.employee_code}
                              </button>
                            </div>
                          </div>
                        </td>
                      )}
                      <td className="py-3 px-4 font-semibold text-slate-800 whitespace-nowrap">
                        {r.date}
                      </td>
                      <td className="py-3 px-4 font-semibold text-indigo-700 whitespace-nowrap">
                        {r.gate_pass_out} → {r.gate_pass_in || 'Not returned'}
                      </td>
                      <td className="py-3 px-4 text-slate-700 max-w-[240px] truncate" title={r.gate_pass_reason}>
                        {r.gate_pass_reason || '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {r.gate_pass_approved_by || '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {r.gate_pass_in ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-bold">
                            Returned
                          </span>
                        ) : r.status === 'absent' ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[11px] font-bold">
                            Absent (No Return)
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">
                            Active Out
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={page}
              totalItems={filtered.length}
              pageSize={10}
              onPageChange={setPage}
            />
          </>
        )}
      </div>
    </div>
  );
}
