import { useEffect, useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  XCircle,
  Clock,
  MessageSquare,
  Calendar,
  Search,
  Plane,
  ArrowRight,
  FileText,
} from 'lucide-react';
import { api } from '../api';

function calcDays(start, end) {
  if (!start || !end) return 1;
  const diff = Math.round((new Date(end) - new Date(start)) / 86400000) + 1;
  return Math.max(diff, 1);
}

function todayISO() {
  const d = new Date();
  return d.toISOString().slice(0, 10);
}

export default function LeavesView({ user, initialFilter = 'all', onSelectEmployee }) {
  const isHR = user.role === 'hr';
  const [leaves, setLeaves] = useState([]);
  const [filter, setFilter] = useState(initialFilter);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Employee form state
  const [startDate, setStartDate] = useState(todayISO());
  const [endDate, setEndDate] = useState(todayISO());
  const [leaveType, setLeaveType] = useState('casual');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // HR review notes per leave id
  const [notes, setNotes] = useState({});
  const [reviewingId, setReviewingId] = useState(null);

  // Employee full leaves for balance + HR attendance corrections
  const [allLeaves, setAllLeaves] = useState([]);
  const [corrections, setCorrections] = useState([]);
  const [corrNotes, setCorrNotes] = useState({});
  const [reviewingCorrId, setReviewingCorrId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showCorrections, setShowCorrections] = useState(initialFilter === 'pending');
  const [hrPermissions, setHrPermissions] = useState([]);

  const loadLeaves = async () => {
    setLoading(true);
    setError('');
    try {
      const [data, allData, corrData, permData] = await Promise.all([
        api.getLeaves(filter === 'all' ? undefined : filter),
        api.getLeaves(),
        isHR
          ? api.getAttendanceCorrections(filter === 'all' ? undefined : filter).catch(() => ({ corrections: [] }))
          : Promise.resolve({ corrections: [] }),
        isHR
          ? api.getPermissions(filter === 'all' ? {} : { status: filter }).catch(() => ({ permissions: [] }))
          : Promise.resolve({ permissions: [] }),
      ]);
      setLeaves(data.leaves || []);
      setAllLeaves(allData.leaves || []);
      if (isHR) {
        setCorrections(corrData.corrections || []);
        setHrPermissions(permData.permissions || []);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setFilter(initialFilter);
  }, [initialFilter]);

  useEffect(() => {
    loadLeaves();
  }, [filter]);

  const handleApplyLeave = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      await api.applyLeave({ startDate, endDate, leaveType, reason });
      setReason('');
      setSuccess('Leave application submitted! Awaiting HR confirmation.');
      await loadLeaves();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReview = async (id, status) => {
    setReviewingId(id);
    setError('');
    setSuccess('');
    try {
      await api.reviewLeave(id, status, notes[id] || '');
      setSuccess(`Leave request ${status}.`);
      await loadLeaves();
    } catch (err) {
      setError(err.message);
    } finally {
      setReviewingId(null);
    }
  };

  const handleReviewCorrection = async (id, status) => {
    setReviewingCorrId(id);
    setError('');
    setSuccess('');
    try {
      await api.reviewAttendanceCorrection(id, status, corrNotes[id] || '');
      setSuccess(
        status === 'approved'
          ? 'Attendance correction approved and attendance record updated.'
          : 'Attendance correction rejected.'
      );
      await loadLeaves();
    } catch (err) {
      setError(err.message);
    } finally {
      setReviewingCorrId(null);
    }
  };

  const statusBadge = (status, teamLeaderName) => {
    if (status === 'approved') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Approved
        </span>
      );
    }
    if (status === 'rejected') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-100 text-rose-700">
          <XCircle className="w-3.5 h-3.5" />
          Rejected
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-700">
        <Clock className="w-3.5 h-3.5" />
        {teamLeaderName ? `Pending TL (${teamLeaderName})` : 'Pending HR Approval'}
      </span>
    );
  };

  const totalCount = allLeaves.length;
  const approvedCount = allLeaves.filter((l) => l.status === 'approved').length;
  const pendingCount = allLeaves.filter((l) => l.status === 'pending').length;
  const rejectedCount = allLeaves.filter((l) => l.status === 'rejected').length;

  const visibleLeaves = leaves.filter((l) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      String(l.employee_name || '').toLowerCase().includes(q) ||
      String(l.employee_code || '').toLowerCase().includes(q) ||
      String(l.reason || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <CalendarPlus className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              {isHR ? 'Leave & Request Monitor' : 'Leave Applications'}
            </h2>
            <p className="text-xs text-slate-500">
              {isHR
                ? 'Monitor employee leave requests, Team Leader decisions, and review unassigned requests.'
                : 'Apply for leave — approval is granted by HR confirmation only.'}
            </p>
          </div>
        </div>
      </div>

      {/* HR 4 KPI Cards */}
      {isHR && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <Plane className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-slate-500 font-medium">Total Requests</p>
              <p className="text-xl font-bold text-slate-900">{totalCount}</p>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-slate-500 font-medium">Approved</p>
              <p className="text-xl font-bold text-slate-900">{approvedCount}</p>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-slate-500 font-medium">Pending</p>
              <p className="text-xl font-bold text-slate-900">{pendingCount}</p>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <XCircle className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-slate-500 font-medium">Rejected</p>
              <p className="text-xl font-bold text-slate-900">{rejectedCount}</p>
            </div>
          </div>
        </div>
      )}

      {/* Filter Pills + Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'all', label: `All Requests (${totalCount})` },
            { id: 'pending', label: `Pending (${pendingCount})` },
            { id: 'approved', label: `Approved (${approvedCount})` },
            { id: 'rejected', label: `Rejected (${rejectedCount})` },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
                filter === f.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, code or reason..."
            className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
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

      {/* Employee Leave Balance Cards (CL, SL, EL: Available, Used, Pending) */}
      {!isHR && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[
            { key: 'casual', label: 'Casual Leave (CL)', quota: 6, color: 'indigo' },
            { key: 'sick', label: 'Sick Leave (SL)', quota: 8, color: 'emerald' },
            { key: 'earned', label: 'Earned Leave (EL)', quota: 12, color: 'violet' },
          ].map((item) => {
            const used = allLeaves.filter(
              (l) => (l.leave_type || 'casual') === item.key && l.status === 'approved'
            ).length;
            const pending = allLeaves.filter(
              (l) => (l.leave_type || 'casual') === item.key && l.status === 'pending'
            ).length;
            const available = Math.max(0, item.quota - used);
            return (
              <div
                key={item.key}
                className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">{item.label}</span>
                  <span className="text-[11px] font-semibold text-slate-400">Quota: {item.quota}</span>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl font-bold text-slate-900">{available}</span>
                  <span className="text-xs text-slate-500">available</span>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-semibold">
                  <span className="text-emerald-700">Used: {used}</span>
                  <span className="text-amber-700">Pending: {pending}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Employee Leave Application Form */}
      {!isHR && (
        <form
          onSubmit={handleApplyLeave}
          className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <CalendarPlus className="w-4 h-4 text-indigo-600" />
            Apply for Leave
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Leave Type</label>
              <select
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="casual">Casual Leave</option>
                <option value="sick">Sick Leave</option>
                <option value="earned">Earned Leave</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Start Date</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">End Date</label>
              <input
                type="date"
                required
                value={endDate}
                min={startDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Reason</label>
            <textarea
              required
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why you need leave..."
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl shadow-sm transition disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Submit Leave Request'}
            </button>
          </div>
        </form>
      )}

      {/* Leave Requests List */}
      <div className="space-y-3">
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            Loading leave requests...
          </div>
        ) : visibleLeaves.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            No leave requests found.
          </div>
        ) : (
          visibleLeaves.map((leave) => {
            const initials = String(leave.employee_name || 'E')
              .split(' ')
              .map((p) => p[0])
              .join('')
              .slice(0, 2)
              .toUpperCase();
            const daysCnt = calcDays(leave.start_date, leave.end_date);
            return (
              <div
                key={leave.id}
                className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-sm space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() =>
                        isHR && onSelectEmployee?.(leave.employee_code || leave.employee_id)
                      }
                      title={isHR ? `Open ${leave.employee_name} details` : undefined}
                      className={`w-10 h-10 rounded-full bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center shrink-0 ${
                        isHR ? 'hover:bg-indigo-200 cursor-pointer transition' : ''
                      }`}
                    >
                      {initials}
                    </button>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() =>
                            isHR && onSelectEmployee?.(leave.employee_code || leave.employee_id)
                          }
                          title={isHR ? `Open ${leave.employee_name} details` : undefined}
                          className={`font-bold text-sm text-slate-900 text-left ${
                            isHR ? 'hover:text-indigo-700 hover:underline cursor-pointer' : ''
                          }`}
                        >
                          {leave.employee_name}
                        </button>
                        {leave.employee_code && (
                          <button
                            type="button"
                            onClick={() =>
                              isHR && onSelectEmployee?.(leave.employee_code || leave.employee_id)
                            }
                            title={isHR ? `Open ${leave.employee_name} details` : undefined}
                            className={`text-[11px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold ${
                              isHR ? 'hover:bg-indigo-100 cursor-pointer underline-offset-2 hover:underline' : ''
                            }`}
                          >
                            {leave.employee_code}
                          </button>
                        )}
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold uppercase">
                          {leave.leave_type || 'casual'}
                        </span>
                        {leave.team_leader_name && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 font-semibold">
                            ★ TL: {leave.team_leader_name}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>
                          {leave.start_date} → {leave.end_date} ({daysCnt}{' '}
                          {daysCnt === 1 ? 'Day' : 'Days'})
                        </span>
                      </p>
                      <p className="text-xs text-slate-700 mt-1 flex items-start gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span>{leave.reason}</span>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                    {statusBadge(leave.status, leave.team_leader_name)}
                  </div>
                </div>

                {leave.review_note && (
                  <div className="flex items-start gap-2 text-xs text-slate-600 bg-indigo-50/70 rounded-xl px-3.5 py-2.5 border border-indigo-100">
                    <MessageSquare className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold text-indigo-900">
                        {leave.team_leader_id ? 'TL' : 'HR'} Note (
                        {leave.reviewed_by_name || (leave.team_leader_id ? 'Team Leader' : 'HR')}):{' '}
                      </span>
                      {leave.review_note}
                    </div>
                  </div>
                )}

                {isHR && leave.status === 'pending' && leave.team_leader_id && (
                  <div className="pt-2 border-t border-slate-100 text-xs font-medium text-amber-700 bg-amber-50/70 px-3 py-2 rounded-xl">
                    Awaiting Team Leader decision ({leave.team_leader_name || 'Assigned TL'}
                    {leave.team_leader_code ? ` · ${leave.team_leader_code}` : ''})
                  </div>
                )}

                {isHR && leave.status === 'pending' && !leave.team_leader_id && (
                  <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="text"
                      value={notes[leave.id] || ''}
                      onChange={(e) => setNotes((prev) => ({ ...prev, [leave.id]: e.target.value }))}
                      placeholder="Optional HR confirmation note..."
                      className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleReview(leave.id, 'approved')}
                        disabled={reviewingId === leave.id}
                        className="flex-1 sm:flex-none px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition disabled:opacity-60"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => handleReview(leave.id, 'rejected')}
                        disabled={reviewingId === leave.id}
                        className="flex-1 sm:flex-none px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition disabled:opacity-60"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* HR Attendance Correction Requests Summary Bar + Collapsible List */}
      {isHR && (
        <div className="space-y-3 pt-1">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <CalendarPlus className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Attendance Correction Requests ({corrections.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Approving a correction automatically updates the employee&apos;s attendance record.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowCorrections((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <span>{showCorrections ? 'Hide Requests' : 'View Requests'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {showCorrections &&
            (corrections.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-6 text-center text-xs text-slate-400">
                No {filter === 'all' ? '' : filter} attendance correction requests.
              </div>
            ) : (
              corrections.map((corr) => (
              <div
                key={corr.id}
                className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          isHR && onSelectEmployee?.(corr.employee_code || corr.employee_id)
                        }
                        className="font-bold text-slate-900 hover:text-indigo-700 hover:underline cursor-pointer"
                      >
                        {corr.employee_name}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          isHR && onSelectEmployee?.(corr.employee_code || corr.employee_id)
                        }
                        title={isHR ? `Open ${corr.employee_name} details` : undefined}
                        className="text-xs px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold hover:bg-indigo-100 cursor-pointer hover:underline"
                      >
                        {corr.employee_code}
                      </button>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">
                        {corr.issue_type}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-indigo-600 mt-1">
                      Date: {corr.date} · Requested Entry: {corr.requested_entry || '—'} · Exit:{' '}
                      {corr.requested_exit || '—'}
                    </p>
                  </div>
                  {statusBadge(corr.status)}
                </div>

                <p className="text-sm text-slate-700 bg-slate-50 rounded-xl px-3.5 py-2.5 border border-slate-100">
                  {corr.reason}
                </p>

                {corr.review_note && (
                  <p className="text-xs text-slate-600 flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-indigo-500" />
                    <span>
                      <strong>HR Note:</strong> {corr.review_note}
                    </span>
                  </p>
                )}

                {corr.status === 'pending' && corr.team_leader_id && (
                  <div className="pt-2 border-t border-slate-100 text-xs font-medium text-amber-700 bg-amber-50/70 px-3 py-2 rounded-xl">
                    Awaiting Team Leader decision ({corr.team_leader_name || 'Assigned TL'}
                    {corr.team_leader_code ? ` · ${corr.team_leader_code}` : ''})
                  </div>
                )}

                {corr.status === 'pending' && !corr.team_leader_id && (
                  <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="text"
                      value={corrNotes[corr.id] || ''}
                      onChange={(e) =>
                        setCorrNotes((prev) => ({ ...prev, [corr.id]: e.target.value }))
                      }
                      placeholder="Optional HR review note..."
                      className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleReviewCorrection(corr.id, 'approved')}
                        disabled={reviewingCorrId === corr.id}
                        className="flex-1 sm:flex-none px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition disabled:opacity-60"
                      >
                        Approve &amp; Update Record
                      </button>
                      <button
                        onClick={() => handleReviewCorrection(corr.id, 'rejected')}
                        disabled={reviewingCorrId === corr.id}
                        className="flex-1 sm:flex-none px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition disabled:opacity-60"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                )}
              </div>
              ))
            ))}
        </div>
      )}

      {isHR && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Employee Permission Requests (Team Leader Workflow)
              </h3>
              <p className="text-[11px] text-slate-500">
                Monitor permission requests, Team Leader decisions, and HR notification status.
              </p>
            </div>
            <span className="text-[11px] font-semibold text-slate-500">
              {hrPermissions.length} total
            </span>
          </div>
          {hrPermissions.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              No permission requests match this filter.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {hrPermissions.map((p) => (
                <div key={p.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-slate-900">{p.employee_name}</span>
                      <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[11px] font-bold">
                        {p.employee_code}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold">
                        {p.permission_type}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Date: {String(p.request_date).slice(0, 10)}
                      {p.from_time ? ` (${p.from_time}–${p.to_time || '--'})` : ''} · Team Leader:{' '}
                      <strong className="text-slate-700">
                        {p.team_leader_name ? `${p.team_leader_name} (${p.team_leader_code || ''})` : 'Unassigned'}
                      </strong>
                    </p>
                    <p className="text-xs text-slate-700">{p.reason}</p>
                    {p.decision_note && (
                      <p className="text-[11px] text-slate-500">TL Note: {p.decision_note}</p>
                    )}
                  </div>
                  <div className="flex flex-col items-start sm:items-end gap-1 shrink-0">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold capitalize ${
                        p.status === 'approved'
                          ? 'bg-emerald-100 text-emerald-700'
                          : p.status === 'rejected'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      {p.status}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {p.decided_at
                        ? `Decided ${new Date(p.decided_at).toLocaleString()}`
                        : 'Awaiting Team Leader'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
