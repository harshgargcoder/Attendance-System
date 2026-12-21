import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  AlertTriangle,
  Cake,
  CalendarCheck,
  Clock,
  Download,
  Eye,
  FileWarning,
  Printer,
  RefreshCw,
  Search,
  Sparkles,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { api } from '../api';
import { shareOrDownloadFile } from '../utils/exportFile';
import EmployeePerformaModal from './EmployeePerformaModal';
import Pagination from './Pagination';

function ymOffset(baseDate, deltaMonths) {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth() + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function HRAnalyticsSection({ onSelectEmployee, onNavigate }) {
  const now = new Date();
  const curYM = ymOffset(now, 0);

  const [preset, setPreset] = useState('last6');
  const [fromMonth, setFromMonth] = useState(ymOffset(now, -5));
  const [toMonth, setToMonth] = useState(curYM);
  const [department, setDepartment] = useState('all');
  const [category, setCategory] = useState('all');

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dirSearch, setDirSearch] = useState('');
  const [incEdits, setIncEdits] = useState({});
  const [applyingId, setApplyingId] = useState(null);
  const [incMsg, setIncMsg] = useState('');
  const [performaEmpId, setPerformaEmpId] = useState(null);
  const [incPage, setIncPage] = useState(1);
  const [dirPage, setDirPage] = useState(1);
  const PAGE_SIZE = 10;

  // Month-wise Attendance Award state (falls back to previous month if no perfect attendance)
  const [awardMonth, setAwardMonth] = useState(curYM);
  const [awardDisplayMonth, setAwardDisplayMonth] = useState(curYM);
  const [awardFallbackFrom, setAwardFallbackFrom] = useState(null);
  const [awardRows, setAwardRows] = useState([]);
  const [awardLoading, setAwardLoading] = useState(false);

  const prevMonthOf = (ym) => {
    const [y, m] = String(ym).split('-').map(Number);
    const d = new Date(y, m - 2, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };

  const buildAwardRows = (report) => {
    const rows = (report?.rows || [])
      .filter((r) => category === 'all' || (r.category || 'S') === category)
      .map((r) => {
        const isPerfect =
          r.attendanceExtraDays > 0 ||
          (r.absentDays === 0 &&
            r.halfDayCount === 0 &&
            r.leaveDays === 0 &&
            (r.lateHalfDays || 0) === 0 &&
            !r.hasAdjustmentLeave &&
            r.workingDays >= r.scheduledWorkingDays &&
            r.scheduledWorkingDays > 0);
        const attendanceRate =
          r.scheduledWorkingDays > 0
            ? Math.min(100, Math.round((r.workingDays / r.scheduledWorkingDays) * 100))
            : 0;
        return {
          id: r.id,
          employee_code: r.employee_code,
          name: r.name,
          department: r.department,
          absentDays: r.absentDays,
          halfDayCount: r.halfDayCount || 0,
          gatePassHours: Math.abs(Number(r.gatePassHours || 0)),
          otHours: Number(r.otHours || 0),
          attendanceRate,
          isPerfect,
          bonusDays: r.attendanceExtraDays || 0,
        };
      });
    rows.sort((a, b) => {
      if (a.isPerfect !== b.isPerfect) return a.isPerfect ? -1 : 1;
      if (a.absentDays !== b.absentDays) return a.absentDays - b.absentDays;
      if (a.halfDayCount !== b.halfDayCount) return a.halfDayCount - b.halfDayCount;
      if (a.gatePassHours !== b.gatePassHours) return a.gatePassHours - b.gatePassHours;
      if (a.otHours !== b.otHours) return b.otHours - a.otHours;
      return b.attendanceRate - a.attendanceRate;
    });
    return rows.map((r, i) => ({ ...r, rank: i + 1 }));
  };

  useEffect(() => {
    let active = true;
    const loadMonthAwards = async () => {
      setAwardLoading(true);
      try {
        const curReport = await api.getMonthlyHRReport(awardMonth, department);
        const curRows = buildAwardRows(curReport);
        const curPerfect = curRows.filter((r) => r.isPerfect);
        if (curPerfect.length > 0 || !active) {
          if (active) {
            setAwardDisplayMonth(awardMonth);
            setAwardFallbackFrom(null);
            setAwardRows(curRows);
          }
          return;
        }
        // Fallback to previous month when current/selected month has NO perfect attendance
        const prevYM = prevMonthOf(awardMonth);
        const prevReport = await api.getMonthlyHRReport(prevYM, department);
        const prevRows = buildAwardRows(prevReport);
        if (active) {
          setAwardDisplayMonth(prevYM);
          setAwardFallbackFrom(awardMonth);
          setAwardRows(prevRows);
        }
      } catch {
        if (active) setAwardRows([]);
      } finally {
        if (active) setAwardLoading(false);
      }
    };
    loadMonthAwards();
    return () => {
      active = false;
    };
  }, [awardMonth, department, category]);

  const loadAnalytics = async (f = fromMonth, t = toMonth, dept = department, cat = category) => {
    setLoading(true);
    try {
      const res = await api.getHRAnalytics({
        fromMonth: f,
        toMonth: t,
        department: dept,
        category: cat,
      });
      setData(res);
      const nextEdits = {};
      for (const r of res.incrementRecommendations || []) {
        nextEdits[r.id] = r.suggestedPct;
      }
      setIncEdits(nextEdits);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics();
  }, []);

  const applyPreset = (id) => {
    setPreset(id);
    const d = new Date();
    let f = curYM;
    let t = curYM;
    if (id === 'this_month') {
      f = curYM;
      t = curYM;
    } else if (id === 'last_month') {
      f = ymOffset(d, -1);
      t = ymOffset(d, -1);
    } else if (id === 'last3') {
      f = ymOffset(d, -2);
      t = curYM;
    } else if (id === 'last6') {
      f = ymOffset(d, -5);
      t = curYM;
    } else if (id === 'last12') {
      f = ymOffset(d, -11);
      t = curYM;
    } else if (id === 'this_year') {
      f = `${d.getFullYear()}-01`;
      t = curYM;
    } else if (id === 'fy') {
      const fyStartYear = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
      f = `${fyStartYear}-04`;
      t = curYM;
    }
    setFromMonth(f);
    setToMonth(t);
    loadAnalytics(f, t, department, category);
  };

  const handleApplyIncrement = async (empId) => {
    const pct = Number(incEdits[empId] || 0);
    if (pct <= 0 || pct > 100) return;
    setApplyingId(empId);
    setIncMsg('');
    try {
      const res = await api.applyEmployeeIncrement(empId, pct);
      setIncMsg(
        `Applied ${res.incrementPct}% increment (₹${res.oldSalary.toLocaleString()} → ₹${res.newSalary.toLocaleString()}).`
      );
      await loadAnalytics();
    } catch (err) {
      setIncMsg(err.message);
    } finally {
      setApplyingId(null);
    }
  };

  const exportCsv = async (filename, headers, rows) => {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
    await shareOrDownloadFile(filename, csv, 'text/csv;charset=utf-8;');
  };

  const directory = data?.directory || [];
  const departments = useMemo(
    () => Array.from(new Set(directory.map((d) => d.department).filter(Boolean))),
    [directory]
  );

  const filteredDirectory = useMemo(() => {
    const q = dirSearch.trim().toLowerCase();
    if (!q) return directory;
    return directory.filter(
      (e) =>
        String(e.name || '').toLowerCase().includes(q) ||
        String(e.employee_code || '').toLowerCase().includes(q) ||
        String(e.department || '').toLowerCase().includes(q) ||
        String(e.designation || '').toLowerCase().includes(q)
    );
  }, [directory, dirSearch]);

  const kpis = data?.kpis || {};
  const monthlyTrend = data?.monthlyTrend || [];
  const dailyPresence = data?.dailyPresence || [];
  const deptAtt = data?.departmentAttendance || [];
  const awards = data?.awards || [];
  const increments = data?.incrementRecommendations || [];
  const insights = data?.insights || {};

  const todayTotal =
    (kpis.presentToday || 0) +
    (kpis.absentToday || 0) +
    (kpis.offHolVacToday || 0) +
    (kpis.notMarkedToday || 0);
  const presentDeg = todayTotal > 0 ? Math.round(((kpis.presentToday || 0) / todayTotal) * 360) : 360;

  return (
    <div className="space-y-6">
      {/* Period Presets & Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            ['this_month', 'This month'],
            ['last_month', 'Last month'],
            ['last3', 'Last 3 months'],
            ['last6', 'Last 6 months'],
            ['last12', 'Last 12 months'],
            ['this_year', 'This year'],
            ['fy', 'Financial year'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => applyPreset(id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                preset === id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs">
            <span className="font-semibold text-slate-500">From</span>
            <input
              type="month"
              value={fromMonth}
              onChange={(e) => {
                setPreset('custom');
                setFromMonth(e.target.value);
              }}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold"
            />
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <span className="font-semibold text-slate-500">To</span>
            <input
              type="month"
              value={toMonth}
              onChange={(e) => {
                setPreset('custom');
                setToMonth(e.target.value);
              }}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold"
            />
          </div>
          <select
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
          >
            <option value="all">All departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
          >
            <option value="all">All categories</option>
            <option value="S">Staff (S)</option>
            <option value="W">Worker (W)</option>
          </select>
          <button
            type="button"
            onClick={() => loadAnalytics()}
            className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition"
          >
            Apply
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
          <button
            type="button"
            onClick={() => loadAnalytics()}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 ml-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Reload data
          </button>
        </div>
      </div>

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
        {[
          {
            label: 'Active employees',
            val: kpis.activeCount ?? 0,
            sub: `Staff: ${kpis.catSCount ?? 0} · Worker: ${kpis.catWCount ?? 0}`,
            icon: Users,
            tone: 'text-indigo-600 bg-indigo-50',
          },
          {
            label: 'Present today',
            val: kpis.presentToday ?? 0,
            sub: `Absent ${kpis.absentToday ?? 0} · Leave ${kpis.offHolVacToday ?? 0} · Unmarked ${kpis.notMarkedToday ?? 0}`,
            icon: UserCheck,
            tone: 'text-emerald-600 bg-emerald-50',
          },
          {
            label: 'Avg attendance',
            val: `${kpis.avgAttendanceRate ?? 0}%`,
            sub: `${fromMonth} – ${toMonth}`,
            icon: TrendingUp,
            tone: 'text-sky-600 bg-sky-50',
          },
          {
            label: 'Total absences',
            val: kpis.totalAbsences ?? 0,
            sub: 'days in period',
            icon: AlertTriangle,
            tone: 'text-rose-600 bg-rose-50',
          },
          {
            label: 'Overtime',
            val: `${kpis.overtimeHours ?? 0} h`,
            sub: 'in period',
            icon: Clock,
            tone: 'text-violet-600 bg-violet-50',
          },
          {
            label: 'Gate pass',
            val: `${kpis.gatePassHours ?? 0} h`,
            sub: 'in period',
            icon: CalendarCheck,
            tone: 'text-amber-600 bg-amber-50',
          },
          {
            label: `Payroll (${toMonth.slice(5)}/${toMonth.slice(2, 4)})`,
            val: `₹${Number(kpis.payrollEstimate || 0).toLocaleString()}`,
            sub: 'current salaries',
            icon: Wallet,
            tone: 'text-emerald-700 bg-emerald-50',
          },
          {
            label: 'Joined / Left',
            val: `${kpis.joinedInPeriod ?? 0} / ${kpis.leftInPeriod ?? 0}`,
            sub: 'in period',
            icon: Users,
            tone: 'text-slate-600 bg-slate-100',
          },
        ].map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold text-slate-500 truncate">{c.label}</span>
                <span className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${c.tone}`}>
                  <Icon className="w-3.5 h-3.5" />
                </span>
              </div>
              <p className="text-lg font-bold text-slate-900 mt-1 truncate">{c.val}</p>
              <p className="text-[10px] text-slate-400 truncate mt-0.5">{c.sub}</p>
            </div>
          );
        })}
      </div>

      {/* 4 Charts Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Today Donut */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm space-y-3">
          <h3 className="text-xs font-bold text-slate-800">Today</h3>
          <div className="flex items-center gap-4">
            <div
              className="w-24 h-24 rounded-full flex items-center justify-center shrink-0"
              style={{
                background: `conic-gradient(#10b981 0deg ${presentDeg}deg, #f43f5e ${presentDeg}deg 360deg)`,
              }}
            >
              <div className="w-14 h-14 rounded-full bg-white flex items-center justify-center text-sm font-bold text-slate-900">
                {kpis.presentToday ?? 0}
              </div>
            </div>
            <div className="text-[11px] space-y-1 font-medium text-slate-600">
              <p className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                Present: <strong>{kpis.presentToday ?? 0}</strong>
              </p>
              <p className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-rose-500" />
                Absent: <strong>{kpis.absentToday ?? 0}</strong>
              </p>
              <p className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-indigo-500" />
                Leave/Hol: <strong>{kpis.offHolVacToday ?? 0}</strong>
              </p>
              <p className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-400" />
                Not marked: <strong>{kpis.notMarkedToday ?? 0}</strong>
              </p>
            </div>
          </div>
        </div>

        {/* Attendance % by month */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm space-y-2">
          <h3 className="text-xs font-bold text-slate-800">Attendance % by month</h3>
          <div className="flex items-end gap-1.5 h-28 pt-3">
            {monthlyTrend.map((m) => (
              <div key={m.month} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                <span className="text-[9px] font-bold text-slate-500">{m.attendanceRate}%</span>
                <div className="w-full max-w-[28px] bg-slate-100 rounded-t-md h-16 flex items-end overflow-hidden">
                  <div
                    className="w-full bg-indigo-600 rounded-t-md"
                    style={{ height: `${Math.max(m.attendanceRate, 2)}%` }}
                  />
                </div>
                <span className="text-[9px] text-slate-500">{m.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Daily presence */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm space-y-2">
          <h3 className="text-xs font-bold text-slate-800">Daily presence ({toMonth})</h3>
          <div className="flex items-end gap-0.5 h-28 pt-3 overflow-x-auto">
            {dailyPresence.map((d) => {
              const total = d.present + d.halfDay + d.absent;
              const hPct = kpis.activeCount > 0 ? Math.min(100, Math.round(((d.present + d.halfDay) / kpis.activeCount) * 100)) : 0;
              return (
                <div
                  key={d.day}
                  title={`${d.date}: Present ${d.present}, Half ${d.halfDay}, Absent ${d.absent}`}
                  className="flex-1 min-w-[6px] flex flex-col items-center justify-end h-full gap-1"
                >
                  <div className="w-full bg-slate-100 rounded-t-xs h-20 flex items-end overflow-hidden">
                    <div
                      className={`w-full rounded-t-xs ${total === 0 ? 'bg-slate-200' : 'bg-emerald-500'}`}
                      style={{ height: `${hPct}%` }}
                    />
                  </div>
                  <span className="text-[8px] text-slate-400">{d.day % 5 === 0 || d.day === 1 ? d.day : ''}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Department attendance % */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm space-y-2.5">
          <h3 className="text-xs font-bold text-slate-800">Department attendance %</h3>
          <div className="space-y-2 max-h-28 overflow-y-auto pr-1">
            {deptAtt.map((d) => (
              <div key={d.department} className="space-y-0.5">
                <div className="flex justify-between text-[11px] font-semibold text-slate-700">
                  <span>
                    {d.department} ({d.count})
                  </span>
                  <span>{d.attendanceRate}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div className="h-full bg-indigo-600 rounded-full" style={{ width: `${d.attendanceRate}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Attendance Award Leaderboard (Month-wise) */}
      {(() => {
        const monthAwards = awardRows;
        const perfectAwards = monthAwards.filter((a) => a.isPerfect);
        const highlightCards = perfectAwards.length > 0 ? perfectAwards : monthAwards.slice(0, 2);
        return (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Award className="w-4 h-4 text-amber-500" />
                <h3 className="text-sm font-bold text-slate-900">
                  Attendance Award — {awardDisplayMonth}
                </h3>
                {awardFallbackFrom && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-semibold">
                    Showing {awardDisplayMonth} (no perfect attendance in {awardFallbackFrom})
                  </span>
                )}
                <span className="text-[11px] text-slate-400">
                  (Perfect attendance first → fewest absences → least GP → most OT)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="month"
                  value={awardMonth}
                  onChange={(e) => setAwardMonth(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  onClick={() =>
                    exportCsv(
                      `attendance-awards-${awardDisplayMonth}.csv`,
                      ['Rank', 'ID', 'Name', 'Dept', 'Absent', 'Half Day', 'Gate Pass h', 'OT h', 'Attendance %', 'Status'],
                      monthAwards.map((a) => [
                        a.rank,
                        a.employee_code,
                        a.name,
                        a.department,
                        a.absentDays,
                        a.halfDayCount,
                        a.gatePassHours,
                        a.otHours,
                        `${a.attendanceRate}%`,
                        a.isPerfect ? 'PERFECT (+1d)' : '',
                      ])
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                >
                  <Download className="w-3 h-3" />
                  CSV
                </button>
              </div>
            </div>

            {awardLoading ? (
              <div className="py-6 text-center text-xs text-slate-400">Loading monthly awards...</div>
            ) : (
              <>
                {highlightCards.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {highlightCards.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => setPerformaEmpId(a.id)}
                        className="p-4 rounded-2xl bg-amber-50/50 border border-amber-200/80 hover:border-amber-400 text-center space-y-1 transition cursor-pointer"
                      >
                        <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-amber-500 text-white text-xs font-bold">
                          #{a.rank}
                        </span>
                        <p className="text-sm font-bold text-slate-900 hover:text-indigo-700 hover:underline">{a.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {a.employee_code} · {a.department}
                        </p>
                        <p className="text-[11px] font-semibold text-slate-700">
                          {a.absentDays} abs · {a.halfDayCount} HD · GP {a.gatePassHours}h · OT {a.otHours}h
                        </p>
                        {a.isPerfect && (
                          <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                            PERFECT ATTENDANCE (+1d)
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                        <th className="py-2 px-3">Rank</th>
                        <th className="py-2 px-3">ID</th>
                        <th className="py-2 px-3">Name</th>
                        <th className="py-2 px-3">Dept</th>
                        <th className="py-2 px-3">Absent</th>
                        <th className="py-2 px-3">Half Day</th>
                        <th className="py-2 px-3">Gate pass h</th>
                        <th className="py-2 px-3">OT h</th>
                        <th className="py-2 px-3">Attendance</th>
                        <th className="py-2 px-3"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(perfectAwards.length > 10 ? perfectAwards : monthAwards.slice(0, Math.max(10, perfectAwards.length))).map((a) => (
                        <tr key={a.id} className={a.isPerfect ? 'bg-emerald-50/40 hover:bg-emerald-50/70' : 'hover:bg-slate-50/70'}>
                          <td className="py-2 px-3 font-bold text-amber-600">#{a.rank}</td>
                          <td className="py-2 px-3 font-semibold text-slate-600">{a.employee_code}</td>
                          <td className="py-2 px-3">
                            <button
                              type="button"
                              onClick={() => setPerformaEmpId(a.id)}
                              className="font-bold text-indigo-700 hover:underline cursor-pointer text-left"
                            >
                              {a.name}
                            </button>
                          </td>
                          <td className="py-2 px-3 text-slate-600">{a.department}</td>
                          <td className="py-2 px-3">{a.absentDays}</td>
                          <td className="py-2 px-3">{a.halfDayCount}</td>
                          <td className="py-2 px-3">{a.gatePassHours}</td>
                          <td className="py-2 px-3">{a.otHours}</td>
                          <td className="py-2 px-3 font-bold text-emerald-700">{a.attendanceRate}%</td>
                          <td className="py-2 px-3">
                            {a.isPerfect && (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                                PERFECT (+1d)
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        );
      })()}

      {/* Increment Recommendation */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Increment recommendation{' '}
              <span className="text-[11px] font-normal text-slate-500">
                (service ≥ 12 months · slabs 0:10%, 2:7%, 5:5%)
              </span>
            </h3>
            {(data?.periodMonths || 1) < 12 && (
              <p className="text-[11px] text-amber-700 mt-0.5">
                Selected period is shorter than 12 months — absences are counted only for this period.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() =>
              exportCsv(
                `increment-recommendations-${toMonth}.csv`,
                ['ID', 'Name', 'Service', 'Absent', 'Gate pass h', 'Attendance %', 'Salary', 'Increment %', 'New Salary'],
                increments.map((r) => [
                  r.employee_code,
                  r.name,
                  r.serviceLabel,
                  r.absentDays,
                  r.gatePassHours,
                  `${r.attendanceRate}%`,
                  r.salary,
                  incEdits[r.id] ?? r.suggestedPct,
                  Math.round(r.salary * (1 + Number(incEdits[r.id] ?? r.suggestedPct) / 100)),
                ])
              )
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
          >
            <Download className="w-3 h-3" />
            CSV
          </button>
        </div>

        {incMsg && (
          <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700">
            {incMsg}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                <th className="py-2 px-3">ID</th>
                <th className="py-2 px-3">Name</th>
                <th className="py-2 px-3">Service</th>
                <th className="py-2 px-3">Absent</th>
                <th className="py-2 px-3">Gate pass h</th>
                <th className="py-2 px-3">Attendance</th>
                <th className="py-2 px-3">Last increment</th>
                <th className="py-2 px-3">Salary</th>
                <th className="py-2 px-3">Increment %</th>
                <th className="py-2 px-3">New salary</th>
                <th className="py-2 px-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {increments.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-6 text-center text-slate-400">
                    No employees with ≥ 12 months service in the current filter.
                  </td>
                </tr>
              ) : (
                increments
                  .slice((incPage - 1) * PAGE_SIZE, incPage * PAGE_SIZE)
                  .map((r) => {
                  const pct = Number(incEdits[r.id] ?? r.suggestedPct);
                  const newSal = Math.round(r.salary * (1 + pct / 100));
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="py-2 px-3 font-semibold">{r.employee_code}</td>
                      <td className="py-2 px-3 font-bold text-slate-900">{r.name}</td>
                      <td className="py-2 px-3">{r.serviceLabel}</td>
                      <td className="py-2 px-3">{r.absentDays}</td>
                      <td className="py-2 px-3">{r.gatePassHours}</td>
                      <td className="py-2 px-3">{r.attendanceRate}%</td>
                      <td className="py-2 px-3 text-slate-500">
                        {r.last_increment_date ? String(r.last_increment_date).slice(0, 10) : '—'}
                      </td>
                      <td className="py-2 px-3 font-semibold">₹{r.salary.toLocaleString()}</td>
                      <td className="py-2 px-3">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={pct}
                          onChange={(e) => setIncEdits((p) => ({ ...p, [r.id]: e.target.value }))}
                          className="w-16 px-2 py-1 rounded-lg border border-slate-300 text-xs font-semibold"
                        />
                      </td>
                      <td className="py-2 px-3 font-bold text-emerald-700">₹{newSal.toLocaleString()}</td>
                      <td className="py-2 px-3">
                        <button
                          type="button"
                          disabled={applyingId === r.id || pct <= 0}
                          onClick={() => handleApplyIncrement(r.id)}
                          className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold disabled:opacity-50"
                        >
                          {applyingId === r.id ? '...' : 'Apply'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          currentPage={incPage}
          totalItems={increments.length}
          pageSize={PAGE_SIZE}
          onPageChange={setIncPage}
        />
      </div>

      {/* 5 Insight Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          {
            title: 'High absence (≥3 days)',
            icon: AlertTriangle,
            tone: 'text-rose-600',
            items: (insights.highAbsence || []).map((e) => ({ id: e.id, text: `${e.name} — ${e.absentDays} days` })),
          },
          {
            title: 'Gate pass over 3h in a month',
            icon: Clock,
            tone: 'text-amber-600',
            items: (insights.gatePassOver3h || []).map((e) => ({
              id: e.id,
              text: `${e.name} — ${e.gatePassHours}h total, ${e.gpOverMonths} mo`,
            })),
          },
          {
            title: 'Birthdays this month',
            icon: Cake,
            tone: 'text-pink-600',
            items: (insights.birthdaysThisMonth || []).map((e) => ({
              id: e.id,
              text: `${e.name} (${String(e.date_of_birth).slice(5, 10)})`,
            })),
          },
          {
            title: 'Work anniversaries this month',
            icon: Sparkles,
            tone: 'text-indigo-600',
            items: (insights.anniversariesThisMonth || []).map((e) => ({
              id: e.id,
              text: `${e.name} (${e.serviceLabel})`,
            })),
          },
          {
            title: `Incomplete profiles (${(insights.incompleteProfiles || []).length})`,
            icon: FileWarning,
            tone: 'text-slate-600',
            items: (insights.incompleteProfiles || []).slice(0, 5).map((e) => ({
              id: e.id,
              text: `${e.name} — missing ${e.missing.join(', ')}`,
            })),
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.title} className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm space-y-2">
              <div className="flex items-center gap-1.5">
                <Icon className={`w-3.5 h-3.5 ${card.tone}`} />
                <h4 className="text-xs font-bold text-slate-800">{card.title}</h4>
              </div>
              {card.items.length === 0 ? (
                <p className="text-[11px] text-slate-400 italic">None</p>
              ) : (
                <div className="space-y-1">
                  {card.items.map((it) => (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => setPerformaEmpId(it.id)}
                      className="block text-left text-[11px] text-indigo-700 hover:underline font-medium truncate w-full cursor-pointer"
                    >
                      {it.text}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Employee Directory & Performance */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">Employee directory &amp; performance</h3>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={dirSearch}
              onChange={(e) => {
                setDirSearch(e.target.value);
                setDirPage(1);
              }}
              placeholder="Search..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-3">ID</th>
                <th className="py-2.5 px-3">Cat</th>
                <th className="py-2.5 px-3">Name</th>
                <th className="py-2.5 px-3">Dept</th>
                <th className="py-2.5 px-3">Designation</th>
                <th className="py-2.5 px-3">Service</th>
                <th className="py-2.5 px-3">Attend.</th>
                <th className="py-2.5 px-3">Absent</th>
                <th className="py-2.5 px-3">GP h</th>
                <th className="py-2.5 px-3">OT h</th>
                <th className="py-2.5 px-3">Salary</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredDirectory
                .slice((dirPage - 1) * PAGE_SIZE, dirPage * PAGE_SIZE)
                .map((emp) => (
                <tr key={emp.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-3 font-semibold text-slate-700">{emp.employee_code}</td>
                  <td className="py-2.5 px-3">
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-bold text-[10px]">
                      {emp.category === 'W' ? 'Worker (W)' : 'Staff (S)'}
                    </span>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-slate-900">{emp.name}</span>
                      {emp.is_team_leader && (
                        <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-bold">
                          ★ TL
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">{emp.department}</td>
                  <td className="py-2.5 px-3 text-slate-600">{emp.designation || '—'}</td>
                  <td className="py-2.5 px-3 text-slate-600">{emp.serviceLabel}</td>
                  <td className="py-2.5 px-3 font-bold text-emerald-700">{emp.attendanceRate}%</td>
                  <td className="py-2.5 px-3 font-semibold text-rose-600">{emp.absentDays}</td>
                  <td className="py-2.5 px-3">{emp.gatePassHours}</td>
                  <td className="py-2.5 px-3">{emp.otHours}</td>
                  <td className="py-2.5 px-3 font-semibold">₹{emp.salary.toLocaleString()}</td>
                  <td className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => setPerformaEmpId(emp.id)}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold transition"
                    >
                      <Eye className="w-3 h-3" />
                      View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination
          currentPage={dirPage}
          totalItems={filteredDirectory.length}
          pageSize={PAGE_SIZE}
          onPageChange={setDirPage}
        />
      </div>

      {performaEmpId && (
        <EmployeePerformaModal
          employeeId={performaEmpId}
          fromMonth={fromMonth}
          toMonth={toMonth}
          onClose={() => setPerformaEmpId(null)}
          onEditEmployee={(emp) => {
            if (onSelectEmployee) onSelectEmployee(emp.employee_code || emp.id);
            else if (onNavigate) onNavigate('employees');
          }}
        />
      )}
    </div>
  );
}
