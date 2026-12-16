import { useEffect, useState } from 'react';
import { CalendarPlus, CheckCircle2, XCircle, Clock, MessageSquare } from 'lucide-react';
import { api } from '../api';

function todayISO() {
  const d = new Date();
  return d.toISOString().slice(0, 10);
}

export default function LeavesView({ user, initialFilter = 'all' }) {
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

  const loadLeaves = async () => {
    setLoading(true);
    setError('');
    try {
      const [data, allData, corrData] = await Promise.all([
        api.getLeaves(filter === 'all' ? undefined : filter),
        !isHR ? api.getLeaves() : Promise.resolve({ leaves: [] }),
        isHR
          ? api.getAttendanceCorrections(filter === 'all' ? undefined : filter).catch(() => ({ corrections: [] }))
          : Promise.resolve({ corrections: [] }),
      ]);
      setLeaves(data.leaves || []);
      if (!isHR) setAllLeaves(allData.leaves || []);
      if (isHR) setCorrections(corrData.corrections || []);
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

  const statusBadge = (status) => {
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
        Pending HR Approval
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {isHR ? 'Leave Approvals' : 'Leave Applications'}
          </h2>
          <p className="text-sm text-slate-500">
            {isHR
              ? 'Approve or reject employee leave requests (HR confirmation required)'
              : 'Apply for leave — approval is granted by HR confirmation only'}
          </p>
        </div>

        <div className="flex gap-1.5 bg-white p-1 rounded-xl border border-slate-200">
          {['all', 'pending', 'approved', 'rejected'].map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition ${
                filter === f ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {f}
            </button>
          ))}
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
        ) : leaves.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            No leave requests found.
          </div>
        ) : (
          leaves.map((leave) => (
            <div
              key={leave.id}
              className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm text-slate-900">
                      {leave.employee_name}
                    </span>
                    {leave.employee_code && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">
                        {leave.employee_code}
                      </span>
                    )}
                    <span className="text-xs text-slate-500 font-medium">
                      {leave.start_date} → {leave.end_date}
                    </span>
                  </div>
                </div>
                {statusBadge(leave.status)}
              </div>

              <p className="text-sm text-slate-700 bg-slate-50 rounded-xl p-3 border border-slate-100">
                {leave.reason}
              </p>

              {leave.review_note && (
                <div className="flex items-start gap-2 text-xs text-slate-600 bg-indigo-50/60 rounded-xl p-3 border border-indigo-100">
                  <MessageSquare className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-indigo-900">
                      HR Note ({leave.reviewed_by_name || 'HR'}):{' '}
                    </span>
                    {leave.review_note}
                  </div>
                </div>
              )}

              {isHR && leave.status === 'pending' && (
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
          ))
        )}
      </div>

      {/* HR Attendance Correction Requests */}
      {isHR && (
        <div className="space-y-3 pt-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Attendance Correction Requests ({corrections.length})
            </h3>
            <p className="text-xs text-slate-500">
              Approving a correction automatically updates the employee&apos;s attendance record.
            </p>
          </div>
          {corrections.length === 0 ? (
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
                      <span className="font-bold text-slate-900">{corr.employee_name}</span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">
                        {corr.employee_code}
                      </span>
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

                {corr.status === 'pending' && (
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
          )}
        </div>
      )}
    </div>
  );
}
