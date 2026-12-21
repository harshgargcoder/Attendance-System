import { useState } from 'react';
import {
  Clock,
  LogOut,
  CalendarCheck,
  ClipboardList,
  Users,
  Building2,
  Timer,
  Layers,
  CalendarDays,
  Cake,
  UserPlus,
  Wallet,
  Plus,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../api';
import { formatOvertimeLabel } from '../utils/overtime';
import Pagination from './Pagination';

function formatDuration(mins) {
  if (mins == null) return '—';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

export default function HROperationsSections({
  operations,
  currentMonth,
  onNavigate,
  onRefresh,
  onSelectEmployee,
}) {
  const [reviewingId, setReviewingId] = useState(null);
  const [showAddHoliday, setShowAddHoliday] = useState(false);
  const [holidayTitle, setHolidayTitle] = useState('');
  const [holidayDate, setHolidayDate] = useState('');
  const [savingHoliday, setSavingHoliday] = useState(false);
  const [payPage, setPayPage] = useState(1);
  const PAY_PAGE_SIZE = 10;

  if (!operations) return null;

  const {
    lateArrivalsList = [],
    earlyCheckoutsList = [],
    missingPunchList = [],
    leaveSummary = { pending: 0, approved: 0, rejected: 0, total: 0 },
    pendingApprovalsList = [],
    todayAttendanceList = [],
    departmentStats = [],
    overtimeList = [],
    overtimeEntries = [],
    shiftStats = [],
    upcomingHolidays = [],
    upcomingEvents = [],
    newJoiners = [],
    payrollSummary = [],
  } = operations;

  const handleQuickLeave = async (id, status) => {
    setReviewingId(id);
    try {
      await api.reviewLeave(id, status, '');
      await onRefresh();
    } catch {
      // ignore
    } finally {
      setReviewingId(null);
    }
  };

  const handleAddHoliday = async (e) => {
    e.preventDefault();
    setSavingHoliday(true);
    try {
      await api.createHoliday({ title: holidayTitle, date: holidayDate });
      setHolidayTitle('');
      setHolidayDate('');
      setShowAddHoliday(false);
      await onRefresh();
    } catch {
      // ignore
    } finally {
      setSavingHoliday(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Row 1: Late Arrivals + Early Check-out + Missing Punch Alerts + Leave Summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        {/* 1. Late Arrivals */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-600" />
              <h3 className="text-sm font-bold text-slate-900">Late Arrivals (Today)</h3>
            </div>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">
              {lateArrivalsList.length}
            </span>
          </div>
          {lateArrivalsList.length === 0 ? (
            <p className="text-xs text-slate-500">No late arrivals today.</p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-52 overflow-y-auto">
              {lateArrivalsList.map((e) => (
                <div key={e.id} className="py-2 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{e.name}</p>
                    <p className="text-[11px] text-slate-500">
                      <button
                        type="button"
                        onClick={() => onSelectEmployee?.(e.employee_code)}
                        className="font-semibold text-indigo-600 hover:underline cursor-pointer"
                      >
                        {e.employee_code}
                      </button>{' '}
                      · In: {e.entry_time}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">
                    +{e.late_minutes}m
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 2. Early Check-out */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <LogOut className="w-4 h-4 text-rose-600" />
              <h3 className="text-sm font-bold text-slate-900">Early Check-out (&lt; 05:30 PM)</h3>
            </div>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
              {earlyCheckoutsList.length}
            </span>
          </div>
          {earlyCheckoutsList.length === 0 ? (
            <p className="text-xs text-slate-500">No early check-outs today.</p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-52 overflow-y-auto">
              {earlyCheckoutsList.map((e) => (
                <div key={e.id} className="py-2 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{e.name}</p>
                    <p className="text-[11px] text-slate-500">
                      <button
                        type="button"
                        onClick={() => onSelectEmployee?.(e.employee_code)}
                        className="font-semibold text-indigo-600 hover:underline cursor-pointer"
                      >
                        {e.employee_code}
                      </button>{' '}
                      · Out: {e.exit_time}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold">
                    -{e.early_minutes}m
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 2b. Missing Punch Alerts */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              <h3 className="text-sm font-bold text-slate-900">Missing Punch Alerts</h3>
            </div>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
              {missingPunchList.length}
            </span>
          </div>
          {missingPunchList.length === 0 ? (
            <p className="text-xs text-slate-500">No missing check-outs.</p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-52 overflow-y-auto">
              {missingPunchList.map((m) => (
                <div key={m.id} className="py-2 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{m.name}</p>
                    <p className="text-[11px] text-slate-500">
                      <button
                        type="button"
                        onClick={() => onSelectEmployee?.(m.employee_code)}
                        className="font-semibold text-indigo-600 hover:underline cursor-pointer"
                      >
                        {m.employee_code}
                      </button>{' '}
                      · {m.date} · In: {m.entry_time}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-semibold text-[11px]">
                    No Out
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 3. Leave Summary */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarCheck className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">Leave Summary</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('leaves')}
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              Manage
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1">
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-100 text-center">
              <p className="text-lg font-bold text-emerald-700">{leaveSummary.approved}</p>
              <p className="text-[11px] font-semibold text-emerald-800">Approved</p>
            </div>
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-100 text-center">
              <p className="text-lg font-bold text-amber-700">{leaveSummary.pending}</p>
              <p className="text-[11px] font-semibold text-amber-800">Pending</p>
            </div>
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-100 text-center">
              <p className="text-lg font-bold text-rose-700">{leaveSummary.rejected}</p>
              <p className="text-[11px] font-semibold text-rose-800">Rejected</p>
            </div>
          </div>
          <p className="text-[11px] text-slate-500">
            Total leave requests recorded: <strong>{leaveSummary.total}</strong>
          </p>
        </div>
      </div>

      {/* Row 2: Pending Approvals + Today's Attendance List */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* 4. Pending Approvals */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">Pending Approvals</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('leaves')}
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              View All
            </button>
          </div>
          {pendingApprovalsList.length === 0 ? (
            <p className="text-xs text-slate-500">All caught up! No pending approvals.</p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
              {pendingApprovalsList.map((lv) => (
                <div key={lv.id} className="py-2.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">
                      {lv.employee_name}{' '}
                      <button
                        type="button"
                        onClick={() => onSelectEmployee?.(lv.employee_code)}
                        className="px-1.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold text-[10px] hover:bg-indigo-100 cursor-pointer"
                      >
                        {lv.employee_code}
                      </button>
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {lv.start_date} → {lv.end_date}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 truncate">{lv.reason}</p>
                  {lv.team_leader_id ? (
                    <div className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-semibold inline-block">
                      Awaiting TL ({lv.team_leader_name || 'Assigned TL'})
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={reviewingId === lv.id}
                        onClick={() => handleQuickLeave(lv.id, 'approved')}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold disabled:opacity-50"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={reviewingId === lv.id}
                        onClick={() => handleQuickLeave(lv.id, 'rejected')}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 5. Today's Attendance List */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">Today&apos;s Employee Activity</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              Open Roster
            </button>
          </div>
          <div className="overflow-x-auto max-h-64 overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold text-slate-500 uppercase">
                  <th className="py-2.5 px-4">Employee</th>
                  <th className="py-2.5 px-4">Department</th>
                  <th className="py-2.5 px-4">Check-in</th>
                  <th className="py-2.5 px-4">Check-out</th>
                  <th className="py-2.5 px-4">Working Hrs</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {todayAttendanceList.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                      {e.name}{' '}
                      <button
                        type="button"
                        onClick={() => onSelectEmployee?.(e.employee_code)}
                        className="text-[11px] px-1.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold hover:bg-indigo-100 cursor-pointer"
                      >
                        {e.employee_code}
                      </button>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{e.department}</td>
                    <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                      {e.entry_time || '—'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                      {e.exit_time || '—'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                      {formatDuration(e.worked_minutes)}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          e.status === 'present'
                            ? 'bg-emerald-100 text-emerald-700'
                            : e.status === 'half_day'
                            ? 'bg-amber-100 text-amber-700'
                            : e.status === 'absent'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {e.status.replace('_', ' ')}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Row 3: Department-wise + Shift-wise + Overtime Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* 6. Department-wise Attendance */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">Department-wise Attendance</h3>
          </div>
          <div className="space-y-2.5">
            {departmentStats.map((d) => (
              <div key={d.department} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-slate-800">{d.department}</span>
                  <span className="text-slate-500">
                    {d.present}/{d.total} ({d.rate}%)
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div className="h-full bg-indigo-600 rounded-full" style={{ width: `${d.rate}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 7. Shift-wise Attendance */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">Shift-wise Attendance</h3>
          </div>
          <div className="space-y-2.5">
            {shiftStats.map((s) => (
              <div
                key={s.shift_name}
                className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs space-y-1"
              >
                <div className="flex justify-between font-bold text-slate-800">
                  <span>{s.shift_name}</span>
                  <span className="text-indigo-600">{s.rate}%</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Total: {s.total} · Present: {s.present} · Half Day: {s.halfDay} · Absent:{' '}
                  {s.absent}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* 8. Overtime Summary */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2">
            <Timer className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-bold text-slate-900">Overtime Summary ({currentMonth})</h3>
          </div>
          {overtimeEntries.length === 0 && overtimeList.length === 0 ? (
            <p className="text-xs text-slate-500">No Worker overtime logged past 06:00 PM this month.</p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
              {(overtimeEntries.length > 0 ? overtimeEntries : overtimeList).map((o) => (
                <div key={o.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{o.name}</p>
                    <p className="text-[11px] text-slate-500 truncate">
                      <button
                        type="button"
                        onClick={() => onSelectEmployee?.(o.employee_code)}
                        className="font-semibold text-indigo-600 hover:underline cursor-pointer"
                      >
                        {o.employee_code}
                      </button>
                      {o.date ? ` · ${o.date}` : ` · ${o.days} day(s)`}
                      {o.overtime_from && o.overtime_to ? ` · ${o.overtime_from} – ${o.overtime_to}` : ''}
                    </p>
                  </div>
                  <span className="shrink-0 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold">
                    +{formatOvertimeLabel(o.overtime_minutes)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Row 4: Holiday Calendar + Birthdays/Anniversaries + New Joiners */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* 9. Holiday Calendar */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">Holiday Calendar</h3>
            </div>
            <button
              type="button"
              onClick={() => setShowAddHoliday((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>
          {showAddHoliday && (
            <form onSubmit={handleAddHoliday} className="flex gap-2">
              <input
                type="text"
                required
                value={holidayTitle}
                onChange={(e) => setHolidayTitle(e.target.value)}
                placeholder="Holiday name"
                className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
              />
              <input
                type="date"
                required
                value={holidayDate}
                onChange={(e) => setHolidayDate(e.target.value)}
                className="px-2 py-1.5 rounded-lg border border-slate-300 text-xs"
              />
              <button
                type="submit"
                disabled={savingHoliday}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold"
              >
                Save
              </button>
            </form>
          )}
          {upcomingHolidays.length === 0 ? (
            <p className="text-xs text-slate-500">No upcoming holidays.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {upcomingHolidays.map((h) => (
                <div key={h.id} className="py-2 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{h.title}</p>
                    <p className="text-[11px] text-slate-500">{h.type}</p>
                  </div>
                  <span className="font-semibold text-indigo-700">{h.date}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 10. Employee Birthday / Anniversary */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2">
            <Cake className="w-4 h-4 text-rose-500" />
            <h3 className="text-sm font-bold text-slate-900">Birthdays &amp; Anniversaries</h3>
          </div>
          {upcomingEvents.length === 0 ? (
            <p className="text-xs text-slate-500">No upcoming events in the next 45 days.</p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-52 overflow-y-auto">
              {upcomingEvents.map((ev) => (
                <div key={ev.id} className="py-2 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{ev.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {ev.type} · {ev.event_date}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-semibold text-[11px]">
                    {ev.days_away === 0 ? 'Today!' : `In ${ev.days_away}d`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 11. New Joiners */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-bold text-slate-900">New Joiners</h3>
          </div>
          {newJoiners.length === 0 ? (
            <p className="text-xs text-slate-500">No recent joiners.</p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-52 overflow-y-auto">
              {newJoiners.map((j) => (
                <div key={j.id} className="py-2 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {j.name}{' '}
                      <button
                        type="button"
                        onClick={() => onSelectEmployee?.(j.employee_code)}
                        className="text-[11px] px-1.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold hover:bg-indigo-100 cursor-pointer"
                      >
                        {j.employee_code}
                      </button>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {j.department}
                      {j.designation ? ` · ${j.designation}` : ''}
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold text-emerald-700">{j.joined_on}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Row 5: 12. Payroll Summary */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Payroll Summary — Payable Days ({currentMonth})
            </h3>
          </div>
          <span className="text-[11px] text-slate-500">
            Payable = Full Days + (0.5 × Half Days) + Approved Leaves
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold text-slate-500 uppercase">
                <th className="py-2.5 px-4">Employee</th>
                <th className="py-2.5 px-4">Department</th>
                <th className="py-2.5 px-4">Full Days</th>
                <th className="py-2.5 px-4">Half Days</th>
                <th className="py-2.5 px-4">Approved Leaves</th>
                <th className="py-2.5 px-4">Absent</th>
                <th className="py-2.5 px-4">Payable Days</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {payrollSummary
                .slice((payPage - 1) * PAY_PAGE_SIZE, payPage * PAY_PAGE_SIZE)
                .map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/60">
                  <td className="py-2.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                    {p.name}{' '}
                    <button
                      type="button"
                      onClick={() => onSelectEmployee?.(p.employee_code)}
                      className="text-[11px] px-1.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold hover:bg-indigo-100 cursor-pointer"
                    >
                      {p.employee_code}
                    </button>
                  </td>
                  <td className="py-2.5 px-4 text-slate-600">{p.department}</td>
                  <td className="py-2.5 px-4 text-emerald-700 font-semibold">{p.presentDays}</td>
                  <td className="py-2.5 px-4 text-amber-700 font-semibold">{p.halfDayDays}</td>
                  <td className="py-2.5 px-4 text-indigo-700 font-semibold">
                    {p.approvedLeaveDays}
                  </td>
                  <td className="py-2.5 px-4 text-rose-700 font-semibold">{p.absentDays}</td>
                  <td className="py-2.5 px-4">
                    <span className="px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 font-bold">
                      {p.payableDays}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination
          currentPage={payPage}
          totalItems={payrollSummary.length}
          pageSize={PAY_PAGE_SIZE}
          onPageChange={setPayPage}
        />
      </div>
    </div>
  );
}
