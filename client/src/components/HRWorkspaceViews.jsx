import { useEffect, useState } from 'react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import {
  Clock,
  CalendarDays,
  Plus,
  Download,
  FileText,
  Layers,
  Timer,
  Building2,
  Cake,
  Users,
  CheckCircle2,
  XCircle,
  CalendarCheck,
  Search,
} from 'lucide-react';
import { api } from '../api';
import {
  isMobileWebView,
  shareOrDownloadFile,
  exportPdfTable,
  getAttendanceStatusStyle,
} from '../utils/exportFile';
import Pagination from './Pagination';
import ShiftManagementView from './ShiftManagementView';
import HolidayCalendarView from './HolidayCalendarView';

function formatDuration(mins) {
  if (mins == null) return '—';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

const OT_COLORS = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#f43f5e'];

export default function HRWorkspaceViews({ section }) {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Holiday form
  const [holidayTitle, setHolidayTitle] = useState('');
  const [holidayDate, setHolidayDate] = useState('');
  const [holidayType, setHolidayType] = useState('Public Holiday');
  const [savingHoliday, setSavingHoliday] = useState(false);

  // Reports state
  const [exportMonth, setExportMonth] = useState(new Date().toISOString().slice(0, 7));
  const [exportDept, setExportDept] = useState('all');
  const [exporting, setExporting] = useState(false);
  const [reportTab, setReportTab] = useState('attendance');
  const [reportSearch, setReportSearch] = useState('');
  const [reportPage, setReportPage] = useState(1);
  const [monthlyReport, setMonthlyReport] = useState(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [data, mRep] = await Promise.all([
        api.getDashboardStats(30),
        section === 'reports'
          ? api.getMonthlyHRReport(exportMonth).catch(() => null)
          : Promise.resolve(null),
      ]);
      setStats(data);
      if (mRep) setMonthlyReport(mRep);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [section]);

  useEffect(() => {
    setReportPage(1);
  }, [reportTab, reportSearch, exportDept]);

  const handleAddHoliday = async (e) => {
    e.preventDefault();
    setSavingHoliday(true);
    try {
      await api.createHoliday({ title: holidayTitle, date: holidayDate, type: holidayType });
      setHolidayTitle('');
      setHolidayDate('');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingHoliday(false);
    }
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      await api.downloadExportCsv(exportMonth, exportDept);
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  const handleExportPdf = async () => {
    setExporting(true);
    try {
      const data = await api.getExportData(exportMonth, exportDept);
      const rowsHtml = (data.rows || [])
        .map((r) => {
          const st = getAttendanceStatusStyle(r.status);
          const statusStyle = st
            ? `style="background:#${st.bgHex};color:#${st.fgHex};font-weight:700;"`
            : '';
          return `
          <tr>
            <td>${r.employee_code || ''}</td><td>${r.name || ''}</td><td>${r.department || ''}</td>
            <td>${r.date || ''}</td><td ${statusStyle}>${String(r.status || '').toUpperCase()}</td>
            <td>${r.entry_time || '—'}</td><td>${r.exit_time || '—'}</td><td>${r.late_minutes || 0}m</td>
          </tr>`;
        })
        .join('');
      const html = `<html><head><meta charset="utf-8"><title>HRAMS Report</title><style>body{font-family:Arial;padding:24px;-webkit-print-color-adjust:exact;print-color-adjust:exact}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left}th{background:#4f46e5;color:#fff}</style></head><body><h2>HRAMS Report (${data.month})</h2><table><thead><tr><th>Code</th><th>Name</th><th>Dept</th><th>Date</th><th>Status</th><th>In</th><th>Out</th><th>Late</th></tr></thead><tbody>${rowsHtml}</tbody></table></body></html>`;
      if (isMobileWebView()) {
        await exportPdfTable({
          title: `HRAMS Report (${data.month})`,
          subtitle: `Department: ${data.department || exportDept}`,
          columns: ['Code', 'Name', 'Dept', 'Date', 'Status', 'In', 'Out', 'Late'],
          rows: (data.rows || []).map((r) => [
            r.employee_code || '',
            r.name || '',
            r.department || '',
            r.date || '',
            String(r.status || '').toUpperCase(),
            r.entry_time || '—',
            r.exit_time || '—',
            `${r.late_minutes || 0}m`,
          ]),
          filename: `HRAMS-Report-${data.month}.pdf`,
        });
        return;
      }
      const win = window.open('', '_blank', 'width=960,height=700');
      if (!win) return;
      win.document.write(html);
      win.document.close();
      win.focus();
      win.print();
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  if (loading && !stats) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
        Loading...
      </div>
    );
  }

  const ops = stats?.operations || {};
  const summary = stats?.summary || {};

  if (section === 'shifts') {
    return <ShiftManagementView />;
  }

  if (section === 'holidays') {
    return <HolidayCalendarView />;
  }

  // Reports & Analytics
  const departments = Array.from(new Set((ops.departmentStats || []).map((d) => d.department)));
  const totalEmployees = Number(summary.totalEmployees || 0);
  const pct = (n) => (totalEmployees > 0 ? `${((n / totalEmployees) * 100).toFixed(1)}%` : '0.0%');

  const otList = ops.overtimeList || [];
  const totalOtMinutes = otList.reduce((sum, o) => sum + Number(o.overtime_minutes || 0), 0);
  const otByDeptMap = new Map();
  for (const o of otList) {
    const d = o.department || 'General';
    otByDeptMap.set(d, (otByDeptMap.get(d) || 0) + Number(o.overtime_minutes || 0));
  }
  const otDonutData = Array.from(otByDeptMap.entries()).map(([name, value]) => ({ name, value }));

  const payrollRows = (ops.payrollSummary || []).filter((p) => {
    if (exportDept !== 'all' && p.department !== exportDept) return false;
    const q = reportSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) || (p.employee_code || '').toLowerCase().includes(q)
    );
  });

  const reportTabs = [
    { id: 'attendance', label: 'Attendance Summary' },
    { id: 'monthly_grid', label: 'Attendance Report (1–31)' },
    { id: 'salary_report', label: 'Salary Report' },
    { id: 'department', label: 'Department Report' },
    { id: 'overtime', label: 'Overtime Report' },
    { id: 'late', label: 'Late Arrival Report' },
    { id: 'leave', label: 'Leave Report' },
    { id: 'shift', label: 'Shift-wise Report' },
  ];

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Reports &amp; Analytics</h2>
          <p className="text-sm text-slate-500">
            Export monthly attendance (Excel CSV / PDF) and review department, overtime &amp;
            attendance summaries
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={exportMonth}
            onChange={(e) => {
              const m = e.target.value;
              setExportMonth(m);
              api.getMonthlyHRReport(m).then((r) => setMonthlyReport(r)).catch(() => {});
            }}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none"
          />
          <select
            value={exportDept}
            onChange={(e) => setExportDept(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none"
          >
            <option value="all">All Departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition"
          >
            <FileText className="w-3.5 h-3.5" />
            Export PDF
          </button>
        </div>
      </div>

      {/* 6 KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
          <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
            <Users className="w-4 h-4" />
          </div>
          <div>
            <p className="text-lg font-bold text-slate-900">{totalEmployees}</p>
            <p className="text-[11px] font-medium text-slate-500">Total Employees</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
          <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div>
            <p className="text-lg font-bold text-slate-900">
              {summary.presentToday ?? 0}{' '}
              <span className="text-[11px] font-semibold text-emerald-600">
                ({pct(summary.presentToday ?? 0)})
              </span>
            </p>
            <p className="text-[11px] font-medium text-slate-500">Present Today</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
          <div className="p-2 rounded-xl bg-rose-50 text-rose-600">
            <XCircle className="w-4 h-4" />
          </div>
          <div>
            <p className="text-lg font-bold text-slate-900">
              {summary.absentToday ?? 0}{' '}
              <span className="text-[11px] font-semibold text-rose-600">
                ({pct(summary.absentToday ?? 0)})
              </span>
            </p>
            <p className="text-[11px] font-medium text-slate-500">Absent Today</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
          <div className="p-2 rounded-xl bg-amber-50 text-amber-600">
            <Clock className="w-4 h-4" />
          </div>
          <div>
            <p className="text-lg font-bold text-slate-900">
              {summary.lateArrivalsToday ?? 0}{' '}
              <span className="text-[11px] font-semibold text-amber-600">
                ({pct(summary.lateArrivalsToday ?? 0)})
              </span>
            </p>
            <p className="text-[11px] font-medium text-slate-500">Late Today</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
          <div className="p-2 rounded-xl bg-sky-50 text-sky-600">
            <CalendarCheck className="w-4 h-4" />
          </div>
          <div>
            <p className="text-lg font-bold text-slate-900">
              {summary.onLeaveToday ?? 0}{' '}
              <span className="text-[11px] font-semibold text-sky-600">
                ({pct(summary.onLeaveToday ?? 0)})
              </span>
            </p>
            <p className="text-[11px] font-medium text-slate-500">On Leave</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
          <div className="p-2 rounded-xl bg-purple-50 text-purple-600">
            <Clock className="w-4 h-4" />
          </div>
          <div>
            <p className="text-lg font-bold text-slate-900">
              {summary.halfDayToday ?? 0}{' '}
              <span className="text-[11px] font-semibold text-purple-600">
                ({pct(summary.halfDayToday ?? 0)})
              </span>
            </p>
            <p className="text-[11px] font-medium text-slate-500">Half Day</p>
          </div>
        </div>
      </div>

      {/* Department Comparison + Overtime Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">Department Comparison</h3>
          </div>
          <div className="space-y-3">
            {(ops.departmentStats || []).map((d) => (
              <div key={d.department} className="space-y-1 text-xs">
                <div className="flex justify-between font-semibold">
                  <span className="text-slate-800">{d.department}</span>
                  <span className="text-slate-600">
                    {d.present}/{d.total} ({d.rate}%)
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full bg-indigo-600 rounded-full"
                    style={{ width: `${d.rate}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2">
            <Timer className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Overtime Summary ({stats?.currentMonth})
            </h3>
          </div>
          {otDonutData.length === 0 ? (
            <div className="h-44 flex flex-col items-center justify-center text-xs text-slate-500">
              <p className="text-xl font-bold text-slate-800">0h 0m</p>
              <p>Total OT logged past 05:30 PM this month</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 items-center gap-4">
              <div className="h-44 relative">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={otDonutData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={70}
                      paddingAngle={3}
                    >
                      {otDonutData.map((entry, idx) => (
                        <Cell key={entry.name} fill={OT_COLORS[idx % OT_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val) => formatDuration(val)} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-sm font-bold text-slate-900">
                    {formatDuration(totalOtMinutes)}
                  </span>
                  <span className="text-[10px] text-slate-500 font-semibold">Total OT</span>
                </div>
              </div>
              <div className="space-y-2 text-xs">
                {otDonutData.map((item, idx) => (
                  <div key={item.name} className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-semibold text-slate-700">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: OT_COLORS[idx % OT_COLORS.length] }}
                      />
                      {item.name}
                    </span>
                    <span className="font-bold text-slate-900">
                      {formatDuration(item.value)} (
                      {totalOtMinutes > 0
                        ? `${((item.value / totalOtMinutes) * 100).toFixed(1)}%`
                        : '0%'}
                      )
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Report Sub-Tabs */}
      <div className="flex flex-wrap gap-2">
        {reportTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setReportTab(t.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
              reportTab === t.id
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Dynamic Report Table Card */}
      {reportTab === 'attendance' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">
                Attendance Summary ({stats?.currentMonth})
              </h3>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={reportSearch}
                onChange={(e) => setReportSearch(e.target.value)}
                placeholder="Search employee (name or code)..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold text-slate-500 uppercase">
                  <th className="py-2.5 px-4">Employee</th>
                  <th className="py-2.5 px-4">Department</th>
                  <th className="py-2.5 px-4">Full Days</th>
                  <th className="py-2.5 px-4">Half Days</th>
                  <th className="py-2.5 px-4">Leaves</th>
                  <th className="py-2.5 px-4">Absent</th>
                  <th className="py-2.5 px-4">Payable Days</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {payrollRows.slice((reportPage - 1) * 10, reportPage * 10).map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">
                      {p.name} <span className="text-slate-400">({p.employee_code})</span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{p.department}</td>
                    <td className="py-2.5 px-4 text-emerald-700 font-bold">{p.presentDays}</td>
                    <td className="py-2.5 px-4 text-amber-700 font-bold">{p.halfDayDays}</td>
                    <td className="py-2.5 px-4 text-indigo-700 font-bold">
                      {p.approvedLeaveDays}
                    </td>
                    <td className="py-2.5 px-4 text-rose-700 font-bold">{p.absentDays}</td>
                    <td className="py-2.5 px-4 font-bold text-indigo-800">{p.payableDays}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            currentPage={reportPage}
            totalItems={payrollRows.length}
            pageSize={10}
            onPageChange={setReportPage}
          />
        </div>
      )}

      {reportTab === 'department' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900">Department Report (Today)</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold text-slate-500 uppercase">
                  <th className="py-2.5 px-4">Department</th>
                  <th className="py-2.5 px-4">Total</th>
                  <th className="py-2.5 px-4">Present</th>
                  <th className="py-2.5 px-4">Half Day</th>
                  <th className="py-2.5 px-4">Absent</th>
                  <th className="py-2.5 px-4">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(ops.departmentStats || []).map((d) => (
                  <tr key={d.department}>
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{d.department}</td>
                    <td className="py-2.5 px-4">{d.total}</td>
                    <td className="py-2.5 px-4 text-emerald-700 font-bold">{d.present}</td>
                    <td className="py-2.5 px-4 text-amber-700 font-bold">{d.halfDay}</td>
                    <td className="py-2.5 px-4 text-rose-700 font-bold">{d.absent}</td>
                    <td className="py-2.5 px-4 font-bold text-indigo-700">{d.rate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportTab === 'overtime' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900">
              Overtime Report ({stats?.currentMonth})
            </h3>
          </div>
          {otList.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">No overtime logged.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold text-slate-500 uppercase">
                    <th className="py-2.5 px-4">Employee</th>
                    <th className="py-2.5 px-4">Department</th>
                    <th className="py-2.5 px-4">OT Days</th>
                    <th className="py-2.5 px-4">Total Overtime</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {otList.map((o) => (
                    <tr key={o.id}>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">
                        {o.name} ({o.employee_code})
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">{o.department}</td>
                      <td className="py-2.5 px-4">{o.days}</td>
                      <td className="py-2.5 px-4 font-bold text-emerald-700">
                        +{formatDuration(o.overtime_minutes)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {reportTab === 'late' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900">Late Arrival Report (Today)</h3>
          </div>
          {(ops.lateArrivalsList || []).length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">No late arrivals today.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold text-slate-500 uppercase">
                    <th className="py-2.5 px-4">Employee</th>
                    <th className="py-2.5 px-4">Department</th>
                    <th className="py-2.5 px-4">Entry Time</th>
                    <th className="py-2.5 px-4">Late</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(ops.lateArrivalsList || []).map((e) => (
                    <tr key={e.id}>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">
                        {e.name} ({e.employee_code})
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">{e.department}</td>
                      <td className="py-2.5 px-4">{e.entry_time}</td>
                      <td className="py-2.5 px-4 font-bold text-amber-700">+{e.late_minutes}m</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {reportTab === 'leave' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Leave Report</h3>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="p-3 rounded-xl bg-emerald-50 text-emerald-800">
              <p className="text-lg font-bold">{ops.leaveSummary?.approved ?? 0}</p>
              <p className="text-xs font-semibold">Approved</p>
            </div>
            <div className="p-3 rounded-xl bg-amber-50 text-amber-800">
              <p className="text-lg font-bold">{ops.leaveSummary?.pending ?? 0}</p>
              <p className="text-xs font-semibold">Pending</p>
            </div>
            <div className="p-3 rounded-xl bg-rose-50 text-rose-800">
              <p className="text-lg font-bold">{ops.leaveSummary?.rejected ?? 0}</p>
              <p className="text-xs font-semibold">Rejected</p>
            </div>
          </div>
        </div>
      )}

      {reportTab === 'monthly_grid' && monthlyReport && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Monthly Attendance Report ({monthlyReport.month})
              </h3>
              <div className="flex flex-wrap items-center gap-2 mt-1 text-[10px] font-semibold">
                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">P Present</span>
                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">W Week off</span>
                <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700">V Vacation</span>
                <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-700">H Holiday</span>
                <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">A Absence</span>
                <span className="px-1.5 py-0.5 rounded bg-teal-100 text-teal-700">+n OT hrs</span>
                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">-n Gate pass hrs</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Print
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-bold">
                  <th className="py-2 px-2">Sr</th>
                  <th className="py-2 px-2">ID</th>
                  <th className="py-2 px-2">Cat</th>
                  <th className="py-2 px-2 min-w-[130px]">Name</th>
                  <th className="py-2 px-2">Dept</th>
                  {(monthlyReport.dayHeaders || []).map((dh) => (
                    <th key={dh.day} className="py-2 px-1 text-center min-w-[26px]">
                      <div>{dh.day}</div>
                      <div className="text-[9px] text-slate-400">{dh.weekday}</div>
                    </th>
                  ))}
                  <th className="py-2 px-2 text-center">Gate Pass</th>
                  <th className="py-2 px-2 text-center">Holiday</th>
                  <th className="py-2 px-2 text-center">Working</th>
                  <th className="py-2 px-2 text-center">Absence</th>
                  <th className="py-2 px-2 text-center">OT</th>
                  <th className="py-2 px-2 text-center">+Leave</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(monthlyReport.rows || []).map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className="py-2 px-2">{r.srNo}</td>
                    <td className="py-2 px-2 font-semibold">{r.employee_code}</td>
                    <td className="py-2 px-2">{r.category === 'W' ? 'Worker (W)' : 'Staff (S)'}</td>
                    <td className="py-2 px-2 font-bold text-slate-900">{r.name}</td>
                    <td className="py-2 px-2 text-slate-600">{r.department}</td>
                    {r.days.map((cell, i) => {
                      const cls =
                        cell.tone === 'present'
                          ? 'bg-emerald-50 text-emerald-700'
                          : cell.tone === 'absent'
                            ? 'bg-rose-50 text-rose-700'
                            : cell.tone === 'ot'
                              ? 'bg-teal-50 text-teal-700'
                              : cell.tone === 'gp' || cell.tone === 'half'
                                ? 'bg-amber-50 text-amber-800'
                                : cell.tone === 'leave'
                                  ? 'bg-indigo-50 text-indigo-700'
                                  : cell.tone === 'holiday'
                                    ? 'bg-sky-50 text-sky-700'
                                    : cell.tone === 'weekoff'
                                      ? 'bg-slate-100 text-slate-500'
                                      : '';
                      return (
                        <td key={i} className={`py-1.5 px-1 text-center font-bold border-x border-slate-100 ${cls}`}>
                          {cell.code}
                        </td>
                      );
                    })}
                    <td className="py-2 px-2 text-center text-amber-700 font-semibold">
                      {r.gatePassHours > 0 ? `-${r.gatePassHours}` : 0}
                    </td>
                    <td className="py-2 px-2 text-center">{r.holidayDays}</td>
                    <td className="py-2 px-2 text-center font-bold text-emerald-700">{r.workingDays}</td>
                    <td className="py-2 px-2 text-center font-bold text-rose-600">{r.absentDays}</td>
                    <td className="py-2 px-2 text-center font-bold text-teal-700">{r.otHours}</td>
                    <td className="py-2 px-2 text-center text-indigo-700">{r.leaveDays}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportTab === 'salary_report' && monthlyReport && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">
              Salary Report ({monthlyReport.month})
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Print
              </button>
              <button
                type="button"
                onClick={async () => {
                  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
                  const hdr = [
                    'SR. NO.',
                    'EMPLOYEE ID',
                    'CATEGORY',
                    'EMPLOYEE NAME',
                    'FATHER NAME',
                    'DEPARTMENT',
                    'SALARY',
                    'PER DAY',
                    'PER HRS',
                    'WORKING DAY',
                    'OVER TIME',
                    'ATTENDANCE EXTRA',
                    'SALARY THIS MONTH (Rs)',
                    'TOTAL OVER TIME THIS MONTH (Rs)',
                    'TOTAL SALARY (Rs)',
                  ];
                  const lines = [
                    hdr.map(esc).join(','),
                    ...(monthlyReport.rows || []).map((r) =>
                      [
                        r.srNo,
                        r.employee_code,
                        r.category,
                        r.name,
                        r.father_name,
                        r.department,
                        r.salary,
                        r.perDay,
                        r.perHour,
                        r.workingDays,
                        r.otHours,
                        r.attendanceExtra,
                        r.salaryThisMonth,
                        r.otPayThisMonth,
                        r.totalSalary,
                      ]
                        .map(esc)
                        .join(',')
                    ),
                  ];
                  await shareOrDownloadFile(
                    `salary-report-${monthlyReport.month}.csv`,
                    lines.join('\r\n'),
                    'text/csv;charset=utf-8;'
                  );
                }}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                Download CSV
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold text-slate-600 uppercase">
                  <th className="py-2.5 px-3">Sr</th>
                  <th className="py-2.5 px-3">Emp ID</th>
                  <th className="py-2.5 px-3">Cat</th>
                  <th className="py-2.5 px-3">Employee Name</th>
                  <th className="py-2.5 px-3">Father Name</th>
                  <th className="py-2.5 px-3">Department</th>
                  <th className="py-2.5 px-3">Salary</th>
                  <th className="py-2.5 px-3">Per Day</th>
                  <th className="py-2.5 px-3">Per Hrs</th>
                  <th className="py-2.5 px-3">Working Day</th>
                  <th className="py-2.5 px-3">Over Time</th>
                  <th className="py-2.5 px-3">Extra</th>
                  <th className="py-2.5 px-3">Salary (Rs)</th>
                  <th className="py-2.5 px-3">OT Pay (Rs)</th>
                  <th className="py-2.5 px-3">Total Salary (Rs)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(monthlyReport.rows || []).map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className="py-2 px-3">{r.srNo}</td>
                    <td className="py-2 px-3 font-semibold">{r.employee_code}</td>
                    <td className="py-2 px-3">{r.category === 'W' ? 'Worker (W)' : 'Staff (S)'}</td>
                    <td className="py-2 px-3 font-bold text-slate-900">{r.name}</td>
                    <td className="py-2 px-3 text-slate-600">{r.father_name || '—'}</td>
                    <td className="py-2 px-3 text-slate-600">{r.department}</td>
                    <td className="py-2 px-3">₹{r.salary.toLocaleString()}</td>
                    <td className="py-2 px-3">{r.perDay}</td>
                    <td className="py-2 px-3">{r.perHour}</td>
                    <td className="py-2 px-3 font-semibold">{r.workingDays}</td>
                    <td className="py-2 px-3">{r.otHours}</td>
                    <td className="py-2 px-3">
                      {r.attendanceExtra > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[10px]">
                          +1d (₹{r.attendanceExtra.toLocaleString()})
                        </span>
                      ) : (
                        0
                      )}
                    </td>
                    <td className="py-2 px-3 font-semibold">₹{r.salaryThisMonth.toLocaleString()}</td>
                    <td className="py-2 px-3 font-semibold text-teal-700">₹{r.otPayThisMonth.toLocaleString()}</td>
                    <td className="py-2 px-3 font-bold text-indigo-700">₹{r.totalSalary.toLocaleString()}</td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-bold border-t-2 border-slate-200">
                  <td colSpan={14} className="py-2.5 px-3 text-right text-slate-700 uppercase">
                    Grand Total
                  </td>
                  <td className="py-2.5 px-3 text-indigo-800 text-sm">
                    ₹{Number(monthlyReport.grandTotal || 0).toLocaleString()}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportTab === 'shift' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900">Shift-wise Report</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold text-slate-500 uppercase">
                  <th className="py-2.5 px-4">Shift</th>
                  <th className="py-2.5 px-4">Total</th>
                  <th className="py-2.5 px-4">Present</th>
                  <th className="py-2.5 px-4">Half Day</th>
                  <th className="py-2.5 px-4">Absent</th>
                  <th className="py-2.5 px-4">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(ops.shiftStats || []).map((s) => (
                  <tr key={s.shift_name}>
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{s.shift_name}</td>
                    <td className="py-2.5 px-4">{s.total}</td>
                    <td className="py-2.5 px-4 text-emerald-700 font-bold">{s.present}</td>
                    <td className="py-2.5 px-4 text-amber-700 font-bold">{s.halfDay}</td>
                    <td className="py-2.5 px-4 text-rose-700 font-bold">{s.absent}</td>
                    <td className="py-2.5 px-4 font-bold text-indigo-700">{s.rate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
