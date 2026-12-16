import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Mail,
  Building2,
  CalendarDays,
  AlertTriangle,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import AttendanceCalendar from './AttendanceCalendar';
import Pagination from './Pagination';
import { calculateOvertimeMinutes, formatOvertimeLabel } from '../utils/overtime';

function currentMonthISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function formatDuration(mins) {
  if (mins == null) return '—';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

export default function EmployeeDetailPanel({ employeeIdOrCode, onBack }) {
  const [month, setMonth] = useState(currentMonthISO());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [detailPage, setDetailPage] = useState(1);

  // HR Profile Adjustment form
  const [fullDayDelta, setFullDayDelta] = useState(0);
  const [halfDayDelta, setHalfDayDelta] = useState(0);
  const [absentDelta, setAbsentDelta] = useState(0);
  const [adjReason, setAdjReason] = useState('');
  const [savingAdj, setSavingAdj] = useState(false);
  const [adjMessage, setAdjMessage] = useState('');

  const loadDetails = () => {
    setLoading(true);
    setError('');
    return api
      .getEmployeeDetails(employeeIdOrCode, month)
      .then((res) => setData(res))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setDetailPage(1);
    loadDetails();
  }, [employeeIdOrCode, month]);

  const handleAdjustmentSubmit = async (e) => {
    e.preventDefault();
    setSavingAdj(true);
    setAdjMessage('');
    setError('');
    try {
      await api.adjustEmployeeProfile(employeeIdOrCode, {
        fullDayDelta: Number(fullDayDelta),
        halfDayDelta: Number(halfDayDelta),
        absentDelta: Number(absentDelta),
        reason: adjReason,
      });
      setFullDayDelta(0);
      setHalfDayDelta(0);
      setAbsentDelta(0);
      setAdjReason('');
      setAdjMessage('Employee profile updated with valid reason.');
      await loadDetails();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingAdj(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 self-start px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition shadow-sm"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Employee Roster
        </button>

        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-slate-600">Month:</label>
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          Loading employee details...
        </div>
      ) : error ? (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl p-4 text-sm font-medium">
          {error}
        </div>
      ) : data ? (
        <>
          {/* Employee Profile Header */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-indigo-600 text-white font-bold text-xl flex items-center justify-center shrink-0">
                {data.employee.name.charAt(0)}
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg font-bold text-slate-900">{data.employee.name}</h2>
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-bold">
                    {data.employee.employee_code || 'N/A'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 mt-1">
                  <span className="inline-flex items-center gap-1">
                    <Mail className="w-3.5 h-3.5" />
                    {data.employee.email}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5" />
                    {data.employee.department}
                  </span>
                </div>
              </div>
            </div>

            <div className="text-left sm:text-right">
              <p className="text-xs text-slate-500 font-medium">Effective Attendance Rate</p>
              <p className="text-2xl font-bold text-indigo-600">{data.summary.attendanceRate}%</p>
              <p className="text-[11px] text-slate-500">
                {data.summary.effectivePresentDays} Full Day · {data.summary.effectiveHalfDayDays}{' '}
                Half Day · {data.summary.effectiveAbsentDays} Absent
              </p>
              {(() => {
                const totalOt = (data.attendanceRecords || []).reduce(
                  (sum, r) =>
                    sum +
                    (Number(r.overtime_minutes || 0) > 0
                      ? Number(r.overtime_minutes)
                      : calculateOvertimeMinutes(r.exit_time)),
                  0
                );
                return (
                  <p className="text-[11px] font-semibold text-indigo-700 mt-1">
                    Overtime: {formatOvertimeLabel(totalOt)} (30-min slabs)
                  </p>
                );
              })()}
              {(data.summary.fullDayAdjustment !== 0 ||
                data.summary.halfDayAdjustment !== 0 ||
                data.summary.absentAdjustment !== 0) && (
                <p className="text-[10px] text-indigo-600 font-semibold mt-0.5">
                  Includes HR Adjustments ({data.summary.fullDayAdjustment >= 0 ? '+' : ''}
                  {data.summary.fullDayAdjustment} Full,{' '}
                  {data.summary.halfDayAdjustment >= 0 ? '+' : ''}
                  {data.summary.halfDayAdjustment} Half,{' '}
                  {data.summary.absentAdjustment >= 0 ? '+' : ''}
                  {data.summary.absentAdjustment} Absent)
                </p>
              )}
            </div>
          </div>

          {/* HR Profile Attendance Adjustment Form */}
          <form
            onSubmit={handleAdjustmentSubmit}
            className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3"
          >
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                HR Profile Adjustment (Valid Reason)
              </h3>
              <p className="text-xs text-slate-500">
                Update how many Full Days, Half Days, or Absents are counted on this employee&apos;s
                profile with a valid reason.
              </p>
            </div>
            {adjMessage && (
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
                {adjMessage}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Full Day (+/-)
                </label>
                <input
                  type="number"
                  value={fullDayDelta}
                  onChange={(e) => setFullDayDelta(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Half Day (+/-)
                </label>
                <input
                  type="number"
                  value={halfDayDelta}
                  onChange={(e) => setHalfDayDelta(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Absent (+/-)
                </label>
                <input
                  type="number"
                  value={absentDelta}
                  onChange={(e) => setAbsentDelta(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Valid Reason (Required)
                </label>
                <input
                  type="text"
                  required
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="Valid medical / official reason..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={savingAdj}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition disabled:opacity-60"
              >
                {savingAdj ? 'Updating...' : 'Update Profile'}
              </button>
            </div>
            {data.adjustments?.length > 0 && (
              <div className="pt-2 border-t border-slate-100 space-y-1.5">
                <p className="text-[11px] font-bold text-slate-600">Recent Profile Adjustments:</p>
                {data.adjustments.slice(0, 5).map((adj) => (
                  <div
                    key={adj.id}
                    className="text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3 py-1.5 rounded-lg"
                  >
                    <span>
                      <strong>
                        {adj.full_day_delta ? `${adj.full_day_delta > 0 ? '+' : ''}${adj.full_day_delta} Full ` : ''}
                        {adj.half_day_delta ? `${adj.half_day_delta > 0 ? '+' : ''}${adj.half_day_delta} Half ` : ''}
                        {adj.absent_delta ? `${adj.absent_delta > 0 ? '+' : ''}${adj.absent_delta} Absent` : ''}
                      </strong>
                      {' · '}Reason: {adj.reason}
                    </span>
                    <span className="text-[11px] text-slate-400">By {adj.adjusted_by_name}</span>
                  </div>
                ))}
              </div>
            )}
          </form>

          {/* Monthly KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
              <p className="text-xs text-slate-500 font-medium">Month Present ({data.month})</p>
              <p className="text-2xl font-bold text-emerald-600 mt-1">
                {data.summary.monthlyPresentDays}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {data.summary.monthlyHalfDayDays} half day · {data.summary.monthlyAbsentDays} absent
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
              <p className="text-xs text-slate-500 font-medium">Monthly Late Used</p>
              <p
                className={`text-2xl font-bold mt-1 ${
                  data.summary.monthlyLateExceeded > 0 ? 'text-rose-600' : 'text-amber-600'
                }`}
              >
                {data.summary.monthlyLateUsed} / {data.summary.monthlyLateLimit}m
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {data.summary.monthlyLateExceeded > 0
                  ? `${data.summary.monthlyLateExceeded}m over limit`
                  : `${data.summary.monthlyLateRemaining}m remaining`}
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
              <p className="text-xs text-slate-500 font-medium">Avg Worked Time</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">
                {formatDuration(data.summary.avgWorkedMinutes)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">Per logged workday</p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
              <p className="text-xs text-slate-500 font-medium">Leave Requests</p>
              <p className="text-2xl font-bold text-indigo-600 mt-1">
                {data.leaveRequests.length}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">Total submitted</p>
            </div>
          </div>

          {/* Monthly Attendance Logs */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Attendance Log ({data.month})
                </h3>
              </div>
              <span className="text-xs text-slate-500">
                {data.attendanceRecords.length} records
              </span>
            </div>

            {data.attendanceRecords.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">
                No attendance records for {data.month}.
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Entry / Exit</th>
                        <th className="py-3 px-4">Worked</th>
                        <th className="py-3 px-4">Gate Pass</th>
                        <th className="py-3 px-4">Late</th>
                        <th className="py-3 px-4">By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {data.attendanceRecords
                        .slice((detailPage - 1) * 10, detailPage * 10)
                        .map((rec) => (
                          <tr key={rec.id} className="hover:bg-slate-50/60">
                            <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                              {rec.date}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                                  rec.status === 'present'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : rec.status === 'half_day'
                                    ? 'bg-amber-100 text-amber-700'
                                    : 'bg-rose-100 text-rose-700'
                                }`}
                              >
                                {rec.status === 'present'
                                  ? 'Present'
                                  : rec.status === 'half_day'
                                  ? 'Half Day'
                                  : 'Absent'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                              {rec.entry_time || '—'} → {rec.exit_time || '—'}
                            </td>
                            <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                              <div>{formatDuration(rec.worked_minutes)}</div>
                              {(() => {
                                const ot =
                                  Number(rec.overtime_minutes || 0) > 0
                                    ? Number(rec.overtime_minutes)
                                    : calculateOvertimeMinutes(rec.exit_time);
                                if (ot <= 0) return null;
                                return (
                                  <span className="inline-block mt-0.5 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold text-[10px]">
                                    OT: {formatOvertimeLabel(ot)}
                                    {rec.overtime_from && rec.overtime_to
                                      ? ` (${rec.overtime_from}–${rec.overtime_to})`
                                      : ''}
                                  </span>
                                );
                              })()}
                            </td>
                            <td className="py-3 px-4 text-slate-600 max-w-[200px]">
                              {rec.gate_pass_out ? (
                                <div className="text-[11px] text-indigo-700">
                                  <div className="font-semibold">
                                    {rec.gate_pass_out}–{rec.gate_pass_in || '—'}
                                  </div>
                                  <div className="truncate" title={rec.gate_pass_reason}>
                                    {rec.gate_pass_reason} ({rec.gate_pass_approved_by})
                                  </div>
                                </div>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              {rec.late_minutes > 0 ? (
                                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-semibold text-[11px]">
                                  +{rec.late_minutes}m
                                </span>
                              ) : (
                                '0m'
                              )}
                            </td>
                            <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                              {rec.marked_by_role === 'hr' ? `HR (${rec.marked_by_name})` : 'Self'}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  currentPage={detailPage}
                  totalItems={data.attendanceRecords.length}
                  pageSize={10}
                  onPageChange={setDetailPage}
                />
              </>
            )}
          </div>

          {/* Monthly Attendance & Leave Calendar */}
          <AttendanceCalendar
            records={data.attendanceRecords}
            approvedLeaves={(data.leaveRequests || []).filter((l) => l.status === 'approved')}
            month={month}
            onMonthChange={setMonth}
          />

          {/* Alerts & Leave Requests */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <h3 className="text-sm font-bold text-slate-900">Late &amp; Half-Day Alerts</h3>
              </div>
              {data.notifications.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">No alerts recorded.</div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                  {data.notifications.map((n) => (
                    <div key={n.id} className="p-4 space-y-1">
                      <p className="text-xs font-bold text-slate-900">{n.title}</p>
                      <p className="text-xs text-slate-600">{n.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">Leave History</h3>
              </div>
              {data.leaveRequests.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  No leave requests submitted.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                  {data.leaveRequests.map((l) => (
                    <div key={l.id} className="p-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          {l.start_date} → {l.end_date}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            l.status === 'approved'
                              ? 'bg-emerald-100 text-emerald-700'
                              : l.status === 'rejected'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-amber-100 text-amber-700'
                          }`}
                        >
                          {l.status === 'approved' && <CheckCircle2 className="w-3 h-3" />}
                          {l.status === 'rejected' && <XCircle className="w-3 h-3" />}
                          {l.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">{l.reason}</p>
                      {l.review_note && (
                        <p className="text-[11px] text-indigo-700">HR Note: {l.review_note}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
