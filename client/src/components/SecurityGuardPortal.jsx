import { useEffect, useMemo, useState } from 'react';
import XLSXStyle from 'xlsx-js-style';
import {
  Search,
  LogIn,
  LogOut,
  DoorOpen,
  FileText,
  Download,
  Send,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  RefreshCw,
  Calendar,
  LayoutGrid,
  List,
  Edit3,
  X,
} from 'lucide-react';
import { api, subscribeRealtimeEvents } from '../api';
import {
  exportPdfTable,
  getAttendanceStatusStyle,
  shareOrDownloadFile,
} from '../utils/exportFile';

function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function nowHHMM() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function format12Hour(hhmm) {
  if (!hhmm || typeof hhmm !== 'string' || !hhmm.includes(':')) return '—';
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const hr12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(hr12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

export default function SecurityGuardPortal({ user, activeTab = 'guard_attendance' }) {
  const [selectedDate, setSelectedDate] = useState(todayISO());
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [viewMode, setViewMode] = useState('grid'); // grid (tablet-friendly) | list
  const [clockText, setClockText] = useState(() => new Date().toLocaleTimeString());

  // Manual In/Out edit modal
  const [editEmp, setEditEmp] = useState(null);
  const [editIn, setEditIn] = useState('');
  const [editOut, setEditOut] = useState('');
  const [editNote, setEditNote] = useState('');

  // Gate pass issue modal
  const [gpEmp, setGpEmp] = useState(null);
  const [gpOut, setGpOut] = useState('');
  const [gpIn, setGpIn] = useState('');
  const [gpReason, setGpReason] = useState('');

  // Reports tab state
  const [reportPeriod, setReportPeriod] = useState('day'); // day | week | month
  const [reportDate, setReportDate] = useState(todayISO());
  const [reportData, setReportData] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [sendingHR, setSendingHR] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => {
      setClockText(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const loadEmployees = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getEmployees(selectedDate);
      setEmployees(res.employees || []);
    } catch (err) {
      setError(err.message || 'Failed to load employees');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEmployees();
  }, [selectedDate]);

  useEffect(() => {
    return subscribeRealtimeEvents((ev) => {
      if (ev?.type === 'attendance_updated') {
        loadEmployees();
      }
    });
  }, [selectedDate]);

  const loadReport = async (period = reportPeriod, date = reportDate) => {
    setReportLoading(true);
    setError('');
    try {
      const data = await api.getGuardReportData({ period, date });
      setReportData(data);
    } catch (err) {
      setError(err.message || 'Failed to load report');
    } finally {
      setReportLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'guard_reports') {
      loadReport(reportPeriod, reportDate);
    }
  }, [activeTab, reportPeriod, reportDate]);

  const departments = useMemo(() => {
    const set = new Set();
    employees.forEach((e) => {
      if (e.department) set.add(e.department);
    });
    return ['all', ...Array.from(set).sort()];
  }, [employees]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (deptFilter !== 'all' && e.department !== deptFilter) return false;
      if (!q) return true;
      return (
        String(e.name || '').toLowerCase().includes(q) ||
        String(e.employee_code || '').toLowerCase().includes(q) ||
        String(e.department || '').toLowerCase().includes(q)
      );
    });
  }, [employees, search, deptFilter]);

  const stats = useMemo(() => {
    let punchedIn = 0;
    let punchedOut = 0;
    let gpActive = 0;
    let gpTotal = 0;
    employees.forEach((e) => {
      const t = e.today || {};
      if (t.entry_time) punchedIn += 1;
      if (t.exit_time) punchedOut += 1;
      if (t.gate_pass_out) {
        gpTotal += 1;
        if (!t.gate_pass_in) gpActive += 1;
      }
    });
    return {
      total: employees.length,
      punchedIn,
      punchedOut,
      notIn: Math.max(0, employees.length - punchedIn),
      gpActive,
      gpTotal,
    };
  }, [employees]);

  const showNotice = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3500);
  };

  const handleQuickPunchIn = async (emp) => {
    if (busyId) return;
    setBusyId(emp.id);
    setError('');
    try {
      const t = nowHHMM();
      await api.markAttendance({
        employeeId: emp.id,
        date: selectedDate,
        status: 'present',
        entryTime: t,
        note: `Marked IN by ${user.name || 'Security'}`,
      });
      showNotice(`${emp.name} (${emp.employee_code}) marked IN at ${format12Hour(t)}`);
      await loadEmployees();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickPunchOut = async (emp) => {
    if (busyId) return;
    setBusyId(emp.id);
    setError('');
    try {
      const t = nowHHMM();
      await api.markAttendance({
        employeeId: emp.id,
        date: selectedDate,
        status: emp.today?.status || 'present',
        entryTime: emp.today?.entry_time || null,
        exitTime: t,
        note: `Marked OUT by ${user.name || 'Security'}`,
      });
      showNotice(`${emp.name} (${emp.employee_code}) marked OUT at ${format12Hour(t)}`);
      await loadEmployees();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const openEditTimes = (emp) => {
    setEditEmp(emp);
    setEditIn(emp.today?.entry_time || '');
    setEditOut(emp.today?.exit_time || '');
    setEditNote(emp.today?.note || '');
  };

  const handleSaveEditTimes = async (e) => {
    e.preventDefault();
    if (!editEmp) return;
    setBusyId(editEmp.id);
    setError('');
    try {
      await api.markAttendance({
        employeeId: editEmp.id,
        date: selectedDate,
        status: editIn ? 'present' : editEmp.today?.status || 'present',
        entryTime: editIn || null,
        exitTime: editOut || null,
        note: editNote || `Updated by ${user.name || 'Security'}`,
      });
      showNotice(`Updated In/Out for ${editEmp.name} (${editEmp.employee_code})`);
      setEditEmp(null);
      await loadEmployees();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const openGatePassModal = (emp) => {
    setGpEmp(emp);
    setGpOut(emp.today?.gate_pass_out || nowHHMM());
    setGpIn(emp.today?.gate_pass_in || '');
    setGpReason(emp.today?.gate_pass_reason || '');
  };

  const handleSaveGatePass = async (e) => {
    e.preventDefault();
    if (!gpEmp) return;
    setBusyId(gpEmp.id);
    setError('');
    try {
      await api.markAttendance({
        employeeId: gpEmp.id,
        date: selectedDate,
        status: gpEmp.today?.status || 'present',
        gatePassOut: gpOut || null,
        gatePassIn: gpIn || null,
        gatePassReason: gpReason.trim(),
        gatePassApprovedBy: user.name || 'Security',
      });
      showNotice(`Gate Pass saved for ${gpEmp.name} (${gpEmp.employee_code})`);
      setGpEmp(null);
      await loadEmployees();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickGatePassReturn = async (emp) => {
    if (busyId) return;
    setBusyId(emp.id);
    setError('');
    try {
      const t = nowHHMM();
      await api.markAttendance({
        employeeId: emp.id,
        date: selectedDate,
        status: emp.today?.status || 'present',
        gatePassOut: emp.today?.gate_pass_out,
        gatePassIn: t,
      });
      showNotice(`${emp.name} returned from gate pass at ${format12Hour(t)}`);
      await loadEmployees();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleExportReportExcel = async () => {
    if (!reportData) return;
    const headers = [
      'Code',
      'Name',
      'Department',
      'Date',
      'Status',
      'Entry Time',
      'Exit Time',
      'Gate Pass Out',
      'Gate Pass In',
      'Reason',
      'Late (m)',
      'Note',
    ];
    const body = (reportData.rows || []).map((r) => [
      r.employee_code,
      r.name,
      r.department,
      r.date,
      String(r.status || '').toUpperCase(),
      r.entry_time || '—',
      r.exit_time || '—',
      r.gate_pass_out || '—',
      r.gate_pass_in || '—',
      r.gate_pass_reason || '',
      r.late_minutes || 0,
      r.note || '',
    ]);

    const ws = XLSXStyle.utils.aoa_to_sheet([headers, ...body]);
    ws['!cols'] = [
      { wch: 10 },
      { wch: 22 },
      { wch: 15 },
      { wch: 12 },
      { wch: 12 },
      { wch: 11 },
      { wch: 11 },
      { wch: 13 },
      { wch: 12 },
      { wch: 20 },
      { wch: 9 },
      { wch: 24 },
    ];
    const thinBorder = {
      top: { style: 'thin', color: { rgb: 'CBD5E1' } },
      bottom: { style: 'thin', color: { rgb: 'CBD5E1' } },
      left: { style: 'thin', color: { rgb: 'CBD5E1' } },
      right: { style: 'thin', color: { rgb: 'CBD5E1' } },
    };
    for (let c = 0; c < headers.length; c += 1) {
      const addr = XLSXStyle.utils.encode_cell({ r: 0, c });
      if (!ws[addr]) continue;
      ws[addr].s = {
        fill: { patternType: 'solid', fgColor: { rgb: '4F46E5' } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: 'FFFFFF' } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: thinBorder,
      };
    }
    for (let rIdx = 0; rIdx < body.length; rIdx += 1) {
      for (let c = 0; c < headers.length; c += 1) {
        const addr = XLSXStyle.utils.encode_cell({ r: rIdx + 1, c });
        if (!ws[addr]) continue;
        if (c === 4) {
          const st = getAttendanceStatusStyle(ws[addr].v);
          ws[addr].s = st
            ? {
                fill: { patternType: 'solid', fgColor: { rgb: st.bgHex } },
                font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: st.fgHex } },
                alignment: { horizontal: 'center', vertical: 'center' },
                border: thinBorder,
              }
            : { border: thinBorder, alignment: { horizontal: 'center', vertical: 'center' } };
        } else {
          ws[addr].s = {
            font: { name: 'Calibri', sz: 10, color: { rgb: '1E293B' } },
            alignment: { horizontal: c === 1 || c === 2 || c === 9 || c === 11 ? 'left' : 'center', vertical: 'center' },
            border: thinBorder,
          };
        }
      }
    }
    const wb = XLSXStyle.utils.book_new();
    XLSXStyle.utils.book_append_sheet(wb, ws, 'Gate Report');
    const out = XLSXStyle.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([out], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const filename = `security-${reportPeriod}-report-${reportDate}.xlsx`;
    await shareOrDownloadFile(blob, filename, reportData.summary.label);
  };

  const handleExportReportPdf = async () => {
    if (!reportData) return;
    await exportPdfTable({
      title: `HRAMS Security ${reportData.summary.label}`,
      subtitle: `Prepared by ${user.name} · Present: ${reportData.summary.present} | Half Day: ${reportData.summary.halfDay} | Absent: ${reportData.summary.absent} | Gate Passes: ${reportData.summary.gatePasses}`,
      columns: ['Code', 'Name', 'Dept', 'Date', 'Status', 'In', 'Out', 'GP Out', 'GP In', 'Reason'],
      rows: (reportData.rows || []).map((r) => [
        r.employee_code,
        r.name,
        r.department,
        r.date,
        String(r.status || '').toUpperCase(),
        r.entry_time || '—',
        r.exit_time || '—',
        r.gate_pass_out || '—',
        r.gate_pass_in || '—',
        r.gate_pass_reason || '—',
      ]),
      filename: `security-${reportPeriod}-report-${reportDate}.pdf`,
    });
  };

  const handleSendToHR = async () => {
    if (!reportData || sendingHR) return;
    setSendingHR(true);
    setError('');
    try {
      const res = await api.sendGuardReportToHR({
        period: reportPeriod,
        date: reportDate,
        summary: reportData.summary,
      });
      showNotice(`Report sent to HR! ${res.message}`);
    } catch (err) {
      setError(err.message || 'Failed to send report to HR');
    } finally {
      setSendingHR(false);
    }
  };

  const gpRows = filtered.filter((e) => Boolean(e.today?.gate_pass_out));

  return (
    <div className="space-y-5">
      {/* Live Security Header Bar */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-4 sm:p-5 text-white shadow-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-300">
            Security Gate Console
          </p>
          <h2 className="text-xl sm:text-2xl font-bold leading-tight mt-0.5">
            {activeTab === 'guard_gatepasses'
              ? 'Gate Pass Register'
              : activeTab === 'guard_reports'
                ? 'Reports & Send to HR'
                : 'Employee In / Out Attendance'}
          </h2>
          <p className="text-xs text-slate-300 mt-1">
            Operator: <strong>{user.name}</strong> ({user.employee_code || 'YYF-301'})
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <div className="bg-white/10 border border-white/15 rounded-xl px-3.5 py-2 flex items-center gap-2">
            <Clock className="w-4 h-4 text-emerald-300" />
            <span className="font-mono text-sm sm:text-base font-bold">{clockText}</span>
          </div>
          {activeTab !== 'guard_reports' && (
            <div className="relative">
              <Calendar className="w-4 h-4 text-indigo-200 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="pl-9 pr-3 py-2.5 rounded-xl bg-white/10 border border-white/20 text-white text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
            </div>
          )}
        </div>
      </div>

      {/* Feedback banners */}
      {error && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-medium">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="flex-1">{error}</span>
          <button type="button" onClick={() => setError('')} className="text-rose-500 hover:text-rose-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* TAB 1 & TAB 2: IN/OUT ATTENDANCE & GATE PASS */}
      {activeTab !== 'guard_reports' && (
        <>
          {/* Live KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs font-semibold text-slate-500">Total Staff</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{stats.total}</p>
            </div>
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
              <p className="text-xs font-semibold text-emerald-700">Punched In</p>
              <p className="text-2xl font-bold text-emerald-900 mt-1">{stats.punchedIn}</p>
            </div>
            <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4">
              <p className="text-xs font-semibold text-indigo-700">Punched Out</p>
              <p className="text-2xl font-bold text-indigo-900 mt-1">{stats.punchedOut}</p>
            </div>
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
              <p className="text-xs font-semibold text-amber-700">Gate Pass Out</p>
              <p className="text-2xl font-bold text-amber-900 mt-1">
                {stats.gpActive}
                <span className="text-xs font-medium text-amber-600 ml-1">/ {stats.gpTotal}</span>
              </p>
            </div>
          </div>

          {/* Search & Department Filter Bar (Tablet-friendly) */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by code (YYF-101), name, or department..."
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={loadEmployees}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                {activeTab === 'guard_attendance' && (
                  <div className="inline-flex rounded-xl border border-slate-200 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setViewMode('grid')}
                      className={`px-3 py-3 text-xs font-semibold ${
                        viewMode === 'grid' ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600'
                      }`}
                      title="Card Grid (Tablet)"
                    >
                      <LayoutGrid className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('list')}
                      className={`px-3 py-3 text-xs font-semibold ${
                        viewMode === 'list' ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600'
                      }`}
                      title="List View (Desktop)"
                    >
                      <List className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {departments.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDeptFilter(d)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                    deptFilter === d
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {d === 'all' ? 'All Departments' : d}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* TAB 1: IN / OUT ATTENDANCE */}
      {activeTab === 'guard_attendance' && (
        loading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
            Loading employees...
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
            No employees match your search.
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filtered.map((emp) => {
              const t = emp.today || {};
              const hasIn = Boolean(t.entry_time);
              const hasOut = Boolean(t.exit_time);
              const hasGpOpen = Boolean(t.gate_pass_out) && !t.gate_pass_in;
              const isBusy = busyId === emp.id;

              return (
                <div
                  key={emp.id}
                  className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="inline-block px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 text-[11px] font-bold">
                          {emp.employee_code || '—'}
                        </span>
                        <h3 className="text-sm font-bold text-slate-900 mt-1 truncate">
                          {emp.name}
                        </h3>
                        <p className="text-xs text-slate-500 truncate">
                          {emp.department || 'General'} · {emp.designation || 'Staff'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openEditTimes(emp)}
                        className="p-2 rounded-xl text-slate-400 hover:text-indigo-600 hover:bg-indigo-50"
                        title="Edit In/Out Time"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2 mt-3">
                      <div className="rounded-xl bg-emerald-50/70 border border-emerald-100 px-3 py-2">
                        <p className="text-[10px] font-bold uppercase text-emerald-700">In</p>
                        <p className="text-xs font-bold text-emerald-950">
                          {hasIn ? format12Hour(t.entry_time) : '—'}
                        </p>
                      </div>
                      <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 px-3 py-2">
                        <p className="text-[10px] font-bold uppercase text-indigo-700">Out</p>
                        <p className="text-xs font-bold text-indigo-950">
                          {hasOut ? format12Hour(t.exit_time) : '—'}
                        </p>
                      </div>
                    </div>

                    {t.gate_pass_out && (
                      <div className="mt-2 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 font-semibold flex items-center justify-between gap-2">
                        <span>
                          GP: {format12Hour(t.gate_pass_out)} →{' '}
                          {t.gate_pass_in ? format12Hour(t.gate_pass_in) : 'OUT'}
                        </span>
                        {hasGpOpen && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleQuickGatePassReturn(emp)}
                            className="underline text-amber-800 hover:text-amber-950"
                          >
                            Mark In
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Large touch-friendly action buttons for tablet/system */}
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isBusy || hasIn}
                      onClick={() => handleQuickPunchIn(emp)}
                      className={`min-h-[44px] inline-flex items-center justify-center gap-1 rounded-xl text-xs font-bold transition ${
                        hasIn
                          ? 'bg-emerald-100 text-emerald-700 cursor-default'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                      }`}
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      {hasIn ? 'In ✓' : 'In'}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || hasOut}
                      onClick={() => handleQuickPunchOut(emp)}
                      className={`min-h-[44px] inline-flex items-center justify-center gap-1 rounded-xl text-xs font-bold transition ${
                        hasOut
                          ? 'bg-indigo-100 text-indigo-700 cursor-default'
                          : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm'
                      }`}
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      {hasOut ? 'Out ✓' : 'Out'}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openGatePassModal(emp)}
                      className="min-h-[44px] inline-flex items-center justify-center gap-1 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white shadow-sm transition"
                    >
                      <DoorOpen className="w-3.5 h-3.5" />
                      GP
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3 text-left">Code</th>
                  <th className="px-4 py-3 text-left">Employee</th>
                  <th className="px-4 py-3 text-left">Dept</th>
                  <th className="px-4 py-3 text-center">In</th>
                  <th className="px-4 py-3 text-center">Out</th>
                  <th className="px-4 py-3 text-center">Gate Pass</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((emp) => {
                  const t = emp.today || {};
                  const hasIn = Boolean(t.entry_time);
                  const hasOut = Boolean(t.exit_time);
                  const isBusy = busyId === emp.id;
                  return (
                    <tr key={emp.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-bold text-indigo-700 whitespace-nowrap">
                        {emp.employee_code}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{emp.name}</td>
                      <td className="px-4 py-3 text-slate-600">{emp.department || '—'}</td>
                      <td className="px-4 py-3 text-center font-semibold text-emerald-700">
                        {hasIn ? format12Hour(t.entry_time) : '—'}
                      </td>
                      <td className="px-4 py-3 text-center font-semibold text-indigo-700">
                        {hasOut ? format12Hour(t.exit_time) : '—'}
                      </td>
                      <td className="px-4 py-3 text-center text-xs text-amber-700 font-semibold">
                        {t.gate_pass_out
                          ? `${format12Hour(t.gate_pass_out)} - ${t.gate_pass_in ? format12Hour(t.gate_pass_in) : 'OUT'}`
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          disabled={isBusy || hasIn}
                          onClick={() => handleQuickPunchIn(emp)}
                          className={`px-3 py-2 rounded-lg text-xs font-bold ${
                            hasIn ? 'bg-emerald-100 text-emerald-700' : 'bg-emerald-600 text-white hover:bg-emerald-700'
                          }`}
                        >
                          {hasIn ? 'In ✓' : 'In'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || hasOut}
                          onClick={() => handleQuickPunchOut(emp)}
                          className={`px-3 py-2 rounded-lg text-xs font-bold ${
                            hasOut ? 'bg-indigo-100 text-indigo-700' : 'bg-indigo-600 text-white hover:bg-indigo-700'
                          }`}
                        >
                          {hasOut ? 'Out ✓' : 'Out'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openGatePassModal(emp)}
                          className="px-3 py-2 rounded-lg text-xs font-bold bg-amber-500 text-white hover:bg-amber-600"
                        >
                          GP
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditTimes(emp)}
                          className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
                          title="Edit"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* TAB 2: GATE PASS REGISTER */}
      {activeTab === 'guard_gatepasses' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <h3 className="text-sm font-bold text-slate-900 mb-3">
              Active & Logged Gate Passes ({gpRows.length}) — {selectedDate}
            </h3>
            {gpRows.length === 0 ? (
              <p className="text-sm text-slate-500 py-4 text-center">
                No gate passes logged yet for {selectedDate}. Select any employee below to issue one.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {gpRows.map((emp) => {
                  const t = emp.today || {};
                  const open = !t.gate_pass_in;
                  return (
                    <div
                      key={emp.id}
                      className={`rounded-2xl border p-4 flex items-center justify-between gap-3 ${
                        open ? 'bg-amber-50 border-amber-300' : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div>
                        <p className="text-xs font-bold text-indigo-700">{emp.employee_code}</p>
                        <p className="text-sm font-bold text-slate-900">{emp.name}</p>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Out: <strong>{format12Hour(t.gate_pass_out)}</strong> · In:{' '}
                          <strong>{t.gate_pass_in ? format12Hour(t.gate_pass_in) : 'Still Out'}</strong>
                        </p>
                        {t.gate_pass_reason && (
                          <p className="text-xs text-slate-500 mt-0.5">Reason: {t.gate_pass_reason}</p>
                        )}
                      </div>
                      <div className="flex flex-col gap-1.5">
                        {open ? (
                          <button
                            type="button"
                            disabled={busyId === emp.id}
                            onClick={() => handleQuickGatePassReturn(emp)}
                            className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                          >
                            Mark Return
                          </button>
                        ) : (
                          <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold text-center">
                            Returned
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => openGatePassModal(emp)}
                          className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-100"
                        >
                          Edit
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <h3 className="text-sm font-bold text-slate-900 mb-3">Issue Gate Pass</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {filtered.map((emp) => (
                <button
                  key={emp.id}
                  type="button"
                  onClick={() => openGatePassModal(emp)}
                  className="min-h-[52px] text-left rounded-xl border border-slate-200 hover:border-amber-400 hover:bg-amber-50/50 p-3 flex items-center justify-between gap-2 transition"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-indigo-700">{emp.employee_code}</p>
                    <p className="text-sm font-semibold text-slate-900 truncate">{emp.name}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500 text-white text-xs font-bold shrink-0">
                    <DoorOpen className="w-3.5 h-3.5" />
                    GP
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: REPORTS & SHARE TO HR (EOD / EOW / EOM) */}
      {activeTab === 'guard_reports' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'day', label: 'End of Day' },
                  { id: 'week', label: 'End of Week' },
                  { id: 'month', label: 'End of Month' },
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setReportPeriod(p.id)}
                    className={`min-h-[42px] px-4 rounded-xl text-xs font-bold transition ${
                      reportPeriod === p.id
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <input
                type={reportPeriod === 'month' ? 'month' : 'date'}
                value={reportPeriod === 'month' ? reportDate.slice(0, 7) : reportDate}
                onChange={(e) => {
                  const val = e.target.value;
                  setReportDate(reportPeriod === 'month' ? `${val}-01` : val);
                }}
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {reportData?.summary && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <p className="text-[11px] font-semibold text-slate-500">Records</p>
                  <p className="text-xl font-bold text-slate-900">{reportData.summary.totalRecords}</p>
                </div>
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
                  <p className="text-[11px] font-semibold text-emerald-700">Present</p>
                  <p className="text-xl font-bold text-emerald-900">{reportData.summary.present}</p>
                </div>
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3">
                  <p className="text-[11px] font-semibold text-amber-700">Half Day</p>
                  <p className="text-xl font-bold text-amber-900">{reportData.summary.halfDay}</p>
                </div>
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3">
                  <p className="text-[11px] font-semibold text-rose-700">Absent</p>
                  <p className="text-xl font-bold text-rose-900">{reportData.summary.absent}</p>
                </div>
                <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-3">
                  <p className="text-[11px] font-semibold text-indigo-700">Gate Passes</p>
                  <p className="text-xl font-bold text-indigo-900">{reportData.summary.gatePasses}</p>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={!reportData || reportLoading}
                onClick={handleExportReportExcel}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm"
              >
                <Download className="w-4 h-4" />
                Export Excel (.xlsx)
              </button>
              <button
                type="button"
                disabled={!reportData || reportLoading}
                onClick={handleExportReportPdf}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm"
              >
                <FileText className="w-4 h-4" />
                Export PDF (.pdf)
              </button>
              <button
                type="button"
                disabled={!reportData || sendingHR || reportLoading}
                onClick={handleSendToHR}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold shadow-sm"
              >
                <Send className="w-4 h-4" />
                {sendingHR ? 'Sending...' : 'Notify / Share to HR'}
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto shadow-sm">
            {reportLoading ? (
              <div className="p-10 text-center text-sm text-slate-500">Generating report...</div>
            ) : !reportData || reportData.rows.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No attendance records found for this period.
              </div>
            ) : (
              <table className="w-full text-xs sm:text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                  <tr>
                    <th className="px-3 py-3 text-left">Code</th>
                    <th className="px-3 py-3 text-left">Name</th>
                    <th className="px-3 py-3 text-left">Date</th>
                    <th className="px-3 py-3 text-center">Status</th>
                    <th className="px-3 py-3 text-center">In</th>
                    <th className="px-3 py-3 text-center">Out</th>
                    <th className="px-3 py-3 text-center">Gate Pass</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reportData.rows.slice(0, 100).map((r, i) => {
                    const st = getAttendanceStatusStyle(r.status);
                    return (
                      <tr key={`${r.employee_id}_${r.date}_${i}`} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 font-bold text-indigo-700 whitespace-nowrap">
                          {r.employee_code}
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-slate-900">{r.name}</td>
                        <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">{r.date}</td>
                        <td className="px-3 py-2.5 text-center">
                          <span
                            className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                            style={
                              st
                                ? { backgroundColor: `#${st.bgHex}`, color: `#${st.fgHex}` }
                                : undefined
                            }
                          >
                            {String(r.status || '').toUpperCase()}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-center text-slate-700">
                          {format12Hour(r.entry_time)}
                        </td>
                        <td className="px-3 py-2.5 text-center text-slate-700">
                          {format12Hour(r.exit_time)}
                        </td>
                        <td className="px-3 py-2.5 text-center text-amber-700 font-medium">
                          {r.gate_pass_out
                            ? `${format12Hour(r.gate_pass_out)} - ${r.gate_pass_in ? format12Hour(r.gate_pass_in) : 'OUT'}`
                            : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Manual In/Out Edit Modal */}
      {editEmp && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditTimes}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Edit In / Out Time</h3>
                <p className="text-xs text-slate-500">
                  {editEmp.name} ({editEmp.employee_code}) · {selectedDate}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditEmp(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Punch In</label>
                <input
                  type="time"
                  value={editIn}
                  onChange={(e) => setEditIn(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Punch Out</label>
                <input
                  type="time"
                  value={editOut}
                  onChange={(e) => setEditOut(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Note (optional)</label>
              <input
                type="text"
                value={editNote}
                onChange={(e) => setEditNote(e.target.value)}
                placeholder="e.g. Gate entry verified"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditEmp(null)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === editEmp.id}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
              >
                Save Times
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Gate Pass Modal */}
      {gpEmp && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveGatePass}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Log Gate Pass</h3>
                <p className="text-xs text-slate-500">
                  {gpEmp.name} ({gpEmp.employee_code}) · {selectedDate}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGpEmp(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Out Time</label>
                <input
                  type="time"
                  required
                  value={gpOut}
                  onChange={(e) => setGpOut(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Return Time</label>
                <input
                  type="time"
                  value={gpIn}
                  onChange={(e) => setGpIn(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Reason</label>
              <input
                type="text"
                value={gpReason}
                onChange={(e) => setGpReason(e.target.value)}
                placeholder="e.g. Bank work, Medical, Personal"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setGpEmp(null)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === gpEmp.id}
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold"
              >
                Save Gate Pass
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
