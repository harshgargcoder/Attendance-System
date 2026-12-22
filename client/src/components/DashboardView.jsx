import { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Users,
  CheckCircle2,
  Clock,
  TrendingUp,
  CalendarCheck,
  Sparkles,
  Bell,
  UserX,
  ClipboardList,
  Download,
  FileText,
  Radio,
  X,
} from 'lucide-react';
import { api, subscribeRealtimeEvents } from '../api';
import HROperationsSections from './HROperationsSections';
import HRAnalyticsSection from './HRAnalyticsSection';
import { formatOvertimeLabel } from '../utils/overtime';
import { shareOrDownloadFile, exportPdfTable } from '../utils/exportFile';

const PIE_COLORS = ['#10b981', '#f59e0b', '#f43f5e'];
const PUNCTUALITY_COLORS = ['#10b981', '#f59e0b', '#f43f5e'];
const LEAVE_COLORS = ['#4f46e5', '#06b6d4', '#10b981', '#f59e0b'];

function currentHHMM() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatDuration(mins) {
  if (mins == null) return '—';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

function StatCard({ title, value, subtitle, icon: Icon, accent }) {
  const accents = {
    indigo: 'bg-indigo-50 text-indigo-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    rose: 'bg-rose-50 text-rose-600',
    amber: 'bg-amber-50 text-amber-600',
  };
  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex items-start justify-between gap-3">
      <div>
        <p className="text-xs font-medium text-slate-500">{title}</p>
        <p className="text-2xl font-bold text-slate-900 mt-1">{value}</p>
        {subtitle && <p className="text-xs text-slate-500 mt-1">{subtitle}</p>}
      </div>
      <div className={`p-2.5 rounded-xl ${accents[accent] || accents.indigo}`}>
        <Icon className="w-5 h-5" />
      </div>
    </div>
  );
}

export default function DashboardView({ user, onNavigate, onSelectEmployee }) {
  const isHR = user.role === 'hr';
  const [stats, setStats] = useState(null);
  const [days, setDays] = useState(14);
  const [loading, setLoading] = useState(true);
  const [marking, setMarking] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [entryTime, setEntryTime] = useState(currentHHMM());
  const [exitTime, setExitTime] = useState('');
  const [overtimeFrom, setOvertimeFrom] = useState('');
  const [overtimeTo, setOvertimeTo] = useState('');
  const [liveConnected, setLiveConnected] = useState(false);
  const [exportDept, setExportDept] = useState('all');
  const [exportMonth, setExportMonth] = useState(new Date().toISOString().slice(0, 7));
  const [exporting, setExporting] = useState(false);
  const [pdfReportData, setPdfReportData] = useState(null);
  const [empLeaves, setEmpLeaves] = useState([]);
  const [empGatePasses, setEmpGatePasses] = useState([]);
  const [empHolidays, setEmpHolidays] = useState([]);

  const loadStats = async () => {
    setLoading(true);
    try {
      const data = await api.getDashboardStats(days);
      setStats(data);
      if (data.role === 'employee') {
        if (data.summary?.todayEntryTime) setEntryTime(data.summary.todayEntryTime);
        if (data.summary?.todayExitTime) setExitTime(data.summary.todayExitTime);
        if (data.summary?.todayOvertimeFrom) setOvertimeFrom(data.summary.todayOvertimeFrom);
        if (data.summary?.todayOvertimeTo) setOvertimeTo(data.summary.todayOvertimeTo);
        const [lvRes, attRes, holRes] = await Promise.all([
          api.getLeaves().catch(() => ({ leaves: [] })),
          api.getAttendance().catch(() => ({ records: [] })),
          api.getHolidays().catch(() => ({ holidays: [] })),
        ]);
        setEmpLeaves(lvRes.leaves || []);
        setEmpGatePasses((attRes.records || []).filter((r) => r.gate_pass_out));
        setEmpHolidays(holRes.holidays || []);
      }
    } catch (err) {
      setFeedback(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStats();
  }, [days]);

  // Live Firestore updates for HR
  useEffect(() => {
    if (!isHR) return;
    setLiveConnected(true);
    const unsub = subscribeRealtimeEvents((msg) => {
      if (msg.type === 'attendance_updated' || msg.type === 'leave_updated') {
        loadStats();
      }
    });
    return () => {
      unsub();
      setLiveConnected(false);
    };
  }, [isHR, days]);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      await api.downloadExportCsv(exportMonth, exportDept);
    } catch (err) {
      setFeedback(err.message);
    } finally {
      setExporting(false);
    }
  };

  useEffect(() => {
    if (!pdfReportData) return;
    window.history.pushState({ pdfPreview: true }, '');
    const onPop = () => setPdfReportData(null);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [pdfReportData]);

  const handleExportPdf = async () => {
    setExporting(true);
    try {
      const data = await api.getExportData(exportMonth, exportDept);
      setPdfReportData(data);
    } catch (err) {
      setFeedback(err.message);
    } finally {
      setExporting(false);
    }
  };

  const handleSharePdfReport = async () => {
    if (!pdfReportData) return;
    await exportPdfTable({
      title: `HRAMS — Attendance Report (${pdfReportData.month})`,
      subtitle: `Department: ${pdfReportData.department} · Total Records: ${(pdfReportData.rows || []).length}`,
      columns: ['Code', 'Name', 'Department', 'Date', 'Status', 'In', 'Out', 'Late', 'Gate Pass'],
      rows: (pdfReportData.rows || []).map((r) => [
        r.employee_code || '',
        r.name || '',
        r.department || '',
        r.date || '',
        String(r.status || '').toUpperCase(),
        r.entry_time || '—',
        r.exit_time || '—',
        `${r.late_minutes || 0}m`,
        r.gate_pass_out
          ? `${r.gate_pass_out}-${r.gate_pass_in || '—'} (${r.gate_pass_reason || ''})`
          : '—',
      ]),
      filename: `HRAMS-Report-${pdfReportData.month}-${pdfReportData.department}.pdf`,
    });
  };

  const handleDashPunch = async (kind) => {
    setMarking(true);
    setFeedback('');
    try {
      const payload =
        kind === 'in'
          ? { entryTime }
          : {
              exitTime,
              overtimeFrom: overtimeFrom || undefined,
              overtimeTo: overtimeTo || undefined,
            };
      const res = await api.markAttendance(payload);
      const rec = res.record;
      if (kind === 'in') {
        setFeedback(
          rec.late_minutes > 0
            ? `Punch In (${rec.entry_time}) recorded (${rec.late_minutes} min late). Marked down & HR notified.`
            : `Punch In (${rec.entry_time}) recorded!`
        );
      } else if (rec.status === 'absent') {
        setFeedback(
          `Punch Out (${rec.exit_time}) recorded. Worked ${formatDuration(rec.worked_minutes)} (< 4 hrs without gate pass) — marked as Absent.`
        );
      } else if (rec.status === 'half_day') {
        setFeedback(
          `Punch Out (${rec.exit_time}) recorded. Worked ${formatDuration(rec.worked_minutes)} (< 8h 30m) — marked as Half Day.`
        );
      } else {
        setFeedback(`Punch Out (${rec.exit_time}) recorded!`);
      }
      await loadStats();
    } catch (err) {
      setFeedback(err.message);
    } finally {
      setMarking(false);
    }
  };

  const handleEmployeeTimeSubmit = async (e) => {
    e.preventDefault();
    setMarking(true);
    setFeedback('');
    try {
      const res = await api.markAttendance({
        entryTime,
        exitTime: exitTime || undefined,
        overtimeFrom: overtimeFrom || undefined,
        overtimeTo: overtimeTo || undefined,
      });
      const rec = res.record;
      if (rec.status === 'absent') {
        setFeedback(
          `Exit logged (${rec.exit_time}). Worked ${formatDuration(rec.worked_minutes)} (< 4 hrs without gate pass) — marked as Absent.`
        );
      } else if (rec.status === 'half_day') {
        setFeedback(
          `Exit logged (${rec.exit_time}). Worked ${formatDuration(rec.worked_minutes)} (< 8h 30m) — marked as Half Day.`
        );
      } else if (rec.late_minutes > 0) {
        setFeedback(
          `Checked in at ${rec.entry_time} (${rec.late_minutes} min late). Marked down ${rec.late_minutes} min & HR notified.`
        );
      } else {
        setFeedback('Attendance time saved!');
      }
      await loadStats();
    } catch (err) {
      setFeedback(err.message);
    } finally {
      setMarking(false);
    }
  };

  if (loading && !stats) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 bg-white rounded-2xl border border-slate-200" />
        ))}
      </div>
    );
  }

  if (!stats) return null;

  const {
    summary,
    dailyTrend = [],
    statusBreakdown = [],
    employeeRates = [],
    punctualityAnalytics = [],
    leaveAnalytics = [],
    monthlyLateSummary,
    approvedLeavesList = [],
  } = stats;
  const departments = Array.from(
    new Set((stats.operations?.departmentStats || []).map((d) => d.department))
  );

  return (
    <div className="space-y-6">
      {/* Header & Range Filter */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-bold text-slate-900">
              {isHR ? 'HR Attendance Dashboard' : 'My Attendance Dashboard'}
            </h2>
            {isHR && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                  liveConnected
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                <Radio className="w-3 h-3" />
                {liveConnected ? 'Live' : 'Connecting'}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500">
            Shift: {stats.shiftStartTime || '09:00'} – {stats.shiftEndTime || '17:30'} · 30 min/month
            late allowance · As of {stats.today}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isHR && (
            <div className="flex flex-wrap items-center gap-2 bg-white px-2.5 py-1.5 rounded-xl border border-slate-200">
              <input
                type="month"
                value={exportMonth}
                onChange={(e) => setExportMonth(e.target.value)}
                className="text-xs font-semibold text-slate-700 focus:outline-none"
              />
              <select
                value={exportDept}
                onChange={(e) => setExportDept(e.target.value)}
                className="text-xs font-semibold text-slate-700 bg-transparent border-l border-slate-200 pl-2 focus:outline-none"
              >
                <option value="all">All Depts</option>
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
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold transition disabled:opacity-50"
              >
                <Download className="w-3 h-3" />
                Excel
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={handleExportPdf}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold transition disabled:opacity-50"
              >
                <FileText className="w-3 h-3" />
                PDF
              </button>
            </div>
          )}

          {[7, 14, 30].map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                days === d
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              {d} Days
            </button>
          ))}
        </div>
      </div>

      {/* Employee Quick Entry & Exit Banner */}
      {!isHR && (
        <form
          onSubmit={handleEmployeeTimeSubmit}
          className="bg-gradient-to-r from-indigo-600 to-indigo-500 rounded-2xl p-5 text-white shadow-md space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-indigo-100 text-xs font-semibold uppercase tracking-wider">
                <Sparkles className="w-4 h-4" />
                Today&apos;s Status: {String(summary.todayStatus).replace('_', ' ')}
              </div>
              <h3 className="text-lg font-bold mt-1">
                {summary.todayStatus === 'half_day'
                  ? `Half Day Marked (${formatDuration(summary.todayWorkedMinutes)} worked)`
                  : summary.todayStatus === 'present'
                  ? `Checked in at ${summary.todayEntryTime || '—'}${
                      summary.todayLateMinutes > 0 ? ` (+${summary.todayLateMinutes}m late)` : ''
                    }`
                  : summary.todayStatus === 'absent'
                  ? 'Marked Absent by HR'
                  : 'Log your Entry & Exit Time for today'}
              </h3>
              <p className="text-xs text-indigo-100 mt-0.5">
                Entry after 09:00 notifies HR &amp; deducts from your 30 min/month allowance. Exit
                within 4 hrs marks Half Day.
              </p>
              {summary.todayGatePassOut && (
                <div className="flex flex-wrap gap-2 mt-2 text-[11px] text-indigo-50">
                  <span className="px-2 py-0.5 rounded-lg bg-white/15">
                    Gate Pass: {summary.todayGatePassOut}–{summary.todayGatePassIn || '—'} (
                    {summary.todayGatePassReason})
                  </span>
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-2 self-start sm:self-center">
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="px-4 py-2 bg-white/15 hover:bg-white/25 text-white font-semibold text-xs rounded-xl border border-white/20 transition"
              >
                Gate Pass &amp; History
              </button>
              <button
                type="button"
                onClick={() => onNavigate('leaves')}
                className="px-4 py-2 bg-indigo-700/60 hover:bg-indigo-700 text-white font-semibold text-xs rounded-xl border border-white/20 transition"
              >
                Apply for Leave
              </button>
            </div>
          </div>

          {!(summary.todayMarkedByRole === 'hr' && summary.todayStatus === 'absent') && (() => {
            const isWorker = String(user?.category || 'S').toUpperCase() === 'W';
            const nowDt = new Date();
            const nowMins = nowDt.getHours() * 60 + nowDt.getMinutes();
            // 1-hour window from shift start / shift end:
            // Worker: IN 08:00–09:00 (540), OUT 18:00–19:00 (1140)
            // Staff:  IN 09:00–10:00 (600), OUT 17:30–18:30 (1110)
            const inCutoffMins = isWorker ? 9 * 60 : 10 * 60;
            const outCutoffMins = isWorker ? 19 * 60 : 18 * 60 + 30;
            const inWindowLabel = isWorker ? '08:00 – 09:00 AM' : '09:00 – 10:00 AM';
            const outWindowLabel = isWorker ? '06:00 – 07:00 PM' : '05:30 – 06:30 PM';
            const pastInWindow = nowMins >= inCutoffMins;
            const pastOutWindow = nowMins >= outCutoffMins;
            const hasPunchedIn = Boolean(summary.todayEntryTime);
            const hasPunchedOut = Boolean(summary.todayExitTime);

            // Auto-notify HR once when 1-hour window expires without punch
            if (!hasPunchedIn && pastInWindow) {
              const key = `hrams_missed_in_${user.id}_${new Date().toISOString().slice(0, 10)}`;
              if (!sessionStorage.getItem(key)) {
                sessionStorage.setItem(key, '1');
                api.reportMissedPunch('in').catch(() => {});
              }
            }
            if (hasPunchedIn && !hasPunchedOut && pastOutWindow) {
              const key = `hrams_missed_out_${user.id}_${new Date().toISOString().slice(0, 10)}`;
              if (!sessionStorage.getItem(key)) {
                sessionStorage.setItem(key, '1');
                api.reportMissedPunch('out').catch(() => {});
              }
            }

            return (
              <div className="space-y-3 pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                  <div>
                    <label className="block text-[11px] font-semibold text-indigo-100 mb-1">
                      Punch In ({inWindowLabel})
                    </label>
                    <input
                      type="time"
                      disabled={hasPunchedIn || pastInWindow}
                      value={hasPunchedIn ? summary.todayEntryTime : entryTime}
                      onChange={(e) => setEntryTime(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white text-slate-900 text-sm font-semibold focus:outline-none disabled:bg-white/70 disabled:text-slate-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-indigo-100 mb-1">
                      Punch Out ({outWindowLabel})
                    </label>
                    <input
                      type="time"
                      disabled={!hasPunchedIn || hasPunchedOut || pastOutWindow}
                      value={hasPunchedOut ? summary.todayExitTime : hasPunchedIn ? exitTime : ''}
                      onChange={(e) => setExitTime(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white text-slate-900 text-sm font-semibold focus:outline-none disabled:bg-white/70 disabled:text-slate-400"
                    />
                  </div>
                  {isWorker && (
                    <>
                      <div>
                        <label className="block text-[11px] font-semibold text-indigo-100 mb-1">
                          Overtime From (after 6 PM)
                        </label>
                        <input
                          type="time"
                          value={overtimeFrom}
                          onChange={(e) => setOvertimeFrom(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-white text-slate-900 text-sm font-semibold focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-indigo-100 mb-1">
                          Overtime To (full hrs)
                        </label>
                        <input
                          type="time"
                          value={overtimeTo}
                          onChange={(e) => setOvertimeTo(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-white text-slate-900 text-sm font-semibold focus:outline-none"
                        />
                      </div>
                    </>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {!hasPunchedIn && !pastInWindow && (
                      <button
                        type="button"
                        disabled={marking}
                        onClick={() => handleDashPunch('in')}
                        className="flex-1 px-3 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-white font-semibold text-xs rounded-xl transition shadow-sm disabled:opacity-60"
                      >
                        {marking ? '...' : 'Punch In'}
                      </button>
                    )}
                    {!hasPunchedOut && !pastOutWindow && (
                      <button
                        type="button"
                        disabled={marking || !hasPunchedIn || !exitTime}
                        onClick={() => handleDashPunch('out')}
                        className="flex-1 px-3 py-2.5 bg-white text-indigo-700 font-semibold text-xs rounded-xl hover:bg-indigo-50 transition shadow-sm disabled:opacity-50"
                      >
                        {marking ? '...' : 'Punch Out'}
                      </button>
                    )}
                  </div>
                </div>
                {!hasPunchedIn && pastInWindow && (
                  <p className="text-[11px] text-amber-200 font-medium">
                    Punch In closed ({inWindowLabel}) — HR has been notified to fill it manually.
                  </p>
                )}
                {hasPunchedIn && !hasPunchedOut && pastOutWindow && (
                  <p className="text-[11px] text-amber-200 font-medium">
                    Punch Out closed ({outWindowLabel}) — HR has been notified to fill your exit time manually.
                  </p>
                )}
              {(summary.todayOvertimeMinutes > 0 || summary.monthlyOvertimeMinutes > 0) && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-indigo-100">
                  {summary.todayOvertimeMinutes > 0 && (
                    <span className="px-2.5 py-1 rounded-full bg-white/15 font-semibold">
                      Today Overtime: {summary.todayOvertimeFrom} – {summary.todayOvertimeTo} (
                      {formatOvertimeLabel(summary.todayOvertimeMinutes)})
                    </span>
                  )}
                  <span className="px-2.5 py-1 rounded-full bg-white/15 font-semibold">
                    This Month Overtime: {formatOvertimeLabel(summary.monthlyOvertimeMinutes)}
                  </span>
                </div>
              )}
              </div>
            );
          })()}
        </form>
      )}

      {feedback && (
        <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs font-medium">
          {feedback}
        </div>
      )}

      {/* KPI Cards */}
      {isHR ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title="Total Employees"
              value={summary.totalEmployees}
              subtitle={`${summary.unmarkedToday} unmarked today`}
              icon={Users}
              accent="indigo"
            />
            <StatCard
              title="Present Today"
              value={summary.presentToday}
              subtitle={`${summary.totalEmployees > 0 ? Math.round((summary.presentToday / summary.totalEmployees) * 100) : 0}% today · ${summary.halfDayToday} half day`}
              icon={CheckCircle2}
              accent="emerald"
            />
            <StatCard
              title="Overall Rate (Historical)"
              value={`${summary.overallRate}%`}
              subtitle="Historical avg across all records"
              icon={TrendingUp}
              accent="indigo"
            />
            <StatCard
              title="HR Alerts"
              value={summary.unreadNotifications ?? 0}
              subtitle="Unread notifications"
              icon={Bell}
              accent={(summary.unreadNotifications ?? 0) > 0 ? 'rose' : 'amber'}
            />
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title="Absent Today"
              value={summary.absentToday}
              subtitle="Employees absent"
              icon={UserX}
              accent="rose"
            />
            <StatCard
              title="Late Arrivals"
              value={summary.lateArrivalsToday ?? 0}
              subtitle="Late check-ins today"
              icon={Clock}
              accent="amber"
            />
            <StatCard
              title="On Leave"
              value={summary.onLeaveToday ?? 0}
              subtitle="Employees on leave today"
              icon={CalendarCheck}
              accent="emerald"
            />
            <StatCard
              title="Pending Approvals"
              value={summary.pendingLeaves}
              subtitle="Pending TL / HR review"
              icon={ClipboardList}
              accent="indigo"
            />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            title="Attendance Rate"
            value={`${summary.attendanceRate}%`}
            subtitle={`${summary.totalDays} total workdays`}
            icon={TrendingUp}
            accent="indigo"
          />
          <StatCard
            title="Days Present"
            value={summary.presentDays}
            subtitle={`${summary.halfDayDays} half days · ${summary.absentDays} absent`}
            icon={CheckCircle2}
            accent="emerald"
          />
          <StatCard
            title="Monthly Late Used"
            value={`${monthlyLateSummary?.used ?? 0} / ${monthlyLateSummary?.limit ?? 30}m`}
            subtitle={
              monthlyLateSummary?.exceeded > 0
                ? `${monthlyLateSummary.exceeded}m over monthly limit!`
                : `${monthlyLateSummary?.remaining ?? 30}m remaining this month`
            }
            icon={Clock}
            accent={monthlyLateSummary?.exceeded > 0 ? 'rose' : 'amber'}
          />
          {(() => {
            const used = { casual: 0, sick: 0, earned: 0 };
            empLeaves
              .filter((l) => l.status === 'approved')
              .forEach((l) => {
                const t = l.leave_type || 'casual';
                used[t] = (used[t] || 0) + 1;
              });
            const cl = Math.max(0, 6 - used.casual);
            const sl = Math.max(0, 8 - used.sick);
            const el = Math.max(0, 12 - used.earned);
            return (
              <StatCard
                title="Leave Balance"
                value={`CL: ${cl} · SL: ${sl}`}
                subtitle={`EL: ${el} · ${summary.pendingLeaves} pending`}
                icon={CalendarCheck}
                accent="indigo"
              />
            );
          })()}
        </div>
      )}

      {/* Employee Approved Leaves Summary (visible immediately on login) */}
      {!isHR && approvedLeavesList.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarCheck className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">
                My Approved Leaves ({approvedLeavesList.length})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              View on Calendar
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {approvedLeavesList.slice(0, 6).map((lv) => (
              <div
                key={lv.id}
                className="p-3 rounded-xl bg-indigo-50/60 border border-indigo-100 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-indigo-900">
                    {lv.start_date} → {lv.end_date}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold">
                    Approved
                  </span>
                </div>
                <p className="text-slate-600 truncate" title={lv.reason}>
                  {lv.reason}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Trend Graph */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {isHR ? 'Daily Attendance Trend' : 'My Attendance Trend'}
              </h3>
              <p className="text-xs text-slate-500">
                {isHR ? 'Present, Half Day & Absent counts' : 'Present, Half Day & Absent per day'}
              </p>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailyTrend} margin={{ top: 8, right: 20, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="presentGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="absentGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#f43f5e" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area
                  type="monotone"
                  dataKey="present"
                  name="Present"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  fill="url(#presentGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="halfDay"
                  name="Half Day"
                  stroke="#f59e0b"
                  strokeWidth={2}
                  fillOpacity={0}
                />
                <Area
                  type="monotone"
                  dataKey="absent"
                  name="Absent"
                  stroke="#f43f5e"
                  strokeWidth={2}
                  fill="url(#absentGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Donut Breakdown */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col">
          <h3 className="text-sm font-bold text-slate-900">Overall Distribution</h3>
          <p className="text-xs text-slate-500 mb-2">Present, Half Day &amp; Absent ratio</p>
          <div className="h-56 w-full flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={statusBreakdown}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={78}
                  paddingAngle={4}
                >
                  {statusBreakdown.map((entry, index) => (
                    <Cell key={entry.name} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Employee Bottom Row: My Recent Requests & Announcements */}
      {!isHR && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* My Recent Requests */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">My Recent Requests</h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('requests')}
                className="text-xs font-semibold text-indigo-600 hover:underline"
              >
                View All
              </button>
            </div>
            {empLeaves.length === 0 && empGatePasses.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">No recent leave or gate pass requests.</p>
            ) : (
              <div className="space-y-2.5">
                {empLeaves.slice(0, 3).map((lv) => (
                  <div
                    key={`lv-${lv.id}`}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-800 truncate">
                        Leave Request ({(lv.leave_type || 'casual').toUpperCase()})
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {lv.start_date} → {lv.end_date} · {lv.reason}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-bold capitalize ${
                        lv.status === 'approved'
                          ? 'bg-emerald-100 text-emerald-700'
                          : lv.status === 'rejected'
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      {lv.status}
                    </span>
                  </div>
                ))}
                {empGatePasses.slice(0, 2).map((gp) => (
                  <div
                    key={`gp-${gp.id}`}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-800 truncate">
                        Gate Pass ({gp.gate_pass_reason || 'Official/Personal'})
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {gp.date} · {gp.gate_pass_out} – {gp.gate_pass_in || 'Not returned'}
                      </p>
                    </div>
                    <span className="shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-700">
                      Logged
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Announcements */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">Announcements &amp; Holidays</h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                className="text-xs font-semibold text-indigo-600 hover:underline"
              >
                View All
              </button>
            </div>
            <div className="space-y-2.5">
              <div className="p-3 rounded-xl bg-indigo-50/60 border border-indigo-100">
                <p className="text-xs font-bold text-indigo-900">Shift &amp; Punctuality Policy</p>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  General shift is 09:00 AM – 05:30 PM. Monthly late allowance is 30 min; exit within 4 hrs marks Half Day.
                </p>
              </div>
              {empHolidays.slice(0, 3).map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-800 truncate">{h.title}</p>
                    <p className="text-[11px] text-slate-500">
                      {h.date} · {h.applicable_to || 'All Departments'}
                    </p>
                  </div>
                  <span className="shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-violet-100 text-violet-700">
                    {h.type || 'Holiday'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* HR Additional Charts (Step 3: Department-wise, Punctuality, Leave Analytics) */}
      {isHR && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Department-wise Attendance Chart */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
            <div className="mb-3">
              <h3 className="text-sm font-bold text-slate-900">Department-wise Attendance</h3>
              <p className="text-xs text-slate-500">Present vs Absent across departments</p>
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={stats.operations?.departmentStats || []}
                  margin={{ top: 5, right: 10, left: -20, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="department" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip
                    contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="present" name="Present" fill="#10b981" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="halfDay" name="Half Day" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="absent" name="Absent" fill="#f43f5e" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Punctuality Analytics Chart */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
            <div className="mb-3">
              <h3 className="text-sm font-bold text-slate-900">Punctuality Analytics</h3>
              <p className="text-xs text-slate-500">On-time, Late arrivals &amp; Early exits</p>
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={punctualityAnalytics}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={72}
                    paddingAngle={4}
                  >
                    {punctualityAnalytics.map((entry, idx) => (
                      <Cell key={entry.name} fill={PUNCTUALITY_COLORS[idx % PUNCTUALITY_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Leave Analytics Chart */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
            <div className="mb-3">
              <h3 className="text-sm font-bold text-slate-900">Leave Analytics</h3>
              <p className="text-xs text-slate-500">Casual, Sick, Earned &amp; Pending breakdown</p>
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={leaveAnalytics} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748b' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip
                    contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                  />
                  <Bar dataKey="value" name="Requests" radius={[6, 6, 0, 0]}>
                    {leaveAnalytics.map((entry, idx) => (
                      <Cell key={entry.name} fill={LEAVE_COLORS[idx % LEAVE_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* HR Operational Sections */}
      {isHR && (
        <>
          <HRAnalyticsSection onSelectEmployee={onSelectEmployee} onNavigate={onNavigate} />
          <HROperationsSections
            operations={stats.operations}
            currentMonth={stats.currentMonth}
            onNavigate={onNavigate}
            onRefresh={loadStats}
            onSelectEmployee={onSelectEmployee}
          />
        </>
      )}

      {/* In-App Report Preview Modal (prevents mobile WebView exit on Back) */}
      {pdfReportData && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
          <div className="w-full max-w-4xl max-h-[90vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  HRAMS Attendance Report ({pdfReportData.month})
                </h3>
                <p className="text-xs text-slate-500">
                  Department: {pdfReportData.department} · {(pdfReportData.rows || []).length} records
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                >
                  <Download className="w-3.5 h-3.5" />
                  Excel (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={handleSharePdfReport}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Open With PDF
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Print
                </button>
                <button
                  type="button"
                  onClick={() => setPdfReportData(null)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                  title="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-4">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 text-slate-600 uppercase text-[11px] sticky top-0">
                  <tr>
                    <th className="p-2.5 border-b border-slate-200">Code</th>
                    <th className="p-2.5 border-b border-slate-200">Name</th>
                    <th className="p-2.5 border-b border-slate-200">Dept</th>
                    <th className="p-2.5 border-b border-slate-200">Date</th>
                    <th className="p-2.5 border-b border-slate-200">Status</th>
                    <th className="p-2.5 border-b border-slate-200">In</th>
                    <th className="p-2.5 border-b border-slate-200">Out</th>
                    <th className="p-2.5 border-b border-slate-200">Late</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(pdfReportData.rows || []).map((r, i) => (
                    <tr key={i} className="hover:bg-slate-50">
                      <td className="p-2.5 font-semibold">{r.employee_code}</td>
                      <td className="p-2.5">{r.name}</td>
                      <td className="p-2.5">{r.department}</td>
                      <td className="p-2.5">{r.date}</td>
                      <td className="p-2.5 uppercase font-semibold">{r.status}</td>
                      <td className="p-2.5">{r.entry_time || '—'}</td>
                      <td className="p-2.5">{r.exit_time || '—'}</td>
                      <td className="p-2.5">{r.late_minutes || 0}m</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
