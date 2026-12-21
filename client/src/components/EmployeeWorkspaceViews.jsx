import { useEffect, useState } from 'react';
import {
  Bell,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  FileBadge,
  FileText,
  HelpCircle,
  IdCard,
  LogOut as GateIcon,
  MessageSquarePlus,
  Printer,
  Search,
  Send,
  ShieldCheck,
  Users,
  Eye,
} from 'lucide-react';
import { api } from '../api';
import { isMobileWebView, shareOrDownloadFile, exportPdfTable } from '../utils/exportFile';

export default function EmployeeWorkspaceViews({ section, user, onNavigate }) {
  const [loading, setLoading] = useState(true);
  const [records, setRecords] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [lateSummary, setLateSummary] = useState(null);

  // My Requests filters
  const [reqFilter, setReqFilter] = useState('all');
  const [reqSearch, setReqSearch] = useState('');

  // Attendance Correction requests (API-backed)
  const [corrections, setCorrections] = useState([]);
  const [showCorrForm, setShowCorrForm] = useState(false);
  const [corrDate, setCorrDate] = useState(new Date().toISOString().slice(0, 10));
  const [corrType, setCorrType] = useState('Missing Exit Punch');
  const isWorker = String(user?.category || 'S').toUpperCase() === 'W';
  const [corrEntry, setCorrEntry] = useState(isWorker ? '08:00' : '09:00');
  const [corrExit, setCorrExit] = useState(isWorker ? '18:00' : '17:30');
  const [corrReason, setCorrReason] = useState('');
  const [corrSaved, setCorrSaved] = useState('');
  const [corrSubmitting, setCorrSubmitting] = useState(false);

  // Reports state
  const [reportMonth, setReportMonth] = useState(new Date().toISOString().slice(0, 7));

  // Employee Permission Requests (Employee -> Team Leader -> HR Notification)
  const [permissions, setPermissions] = useState([]);
  const [showPermForm, setShowPermForm] = useState(false);
  const [permDate, setPermDate] = useState(new Date().toISOString().slice(0, 10));
  const [permType, setPermType] = useState('Short Leave / Gate Pass');
  const [permFrom, setPermFrom] = useState('11:00');
  const [permTo, setPermTo] = useState('12:30');
  const [permReason, setPermReason] = useState('');
  const [permSaved, setPermSaved] = useState('');
  const [permError, setPermError] = useState('');
  const [permSubmitting, setPermSubmitting] = useState(false);

  // Gate Pass Request form (via Permission -> Team Leader -> HR Notification)
  const [showGateForm, setShowGateForm] = useState(false);
  const [gateDate, setGateDate] = useState(new Date().toISOString().slice(0, 10));
  const [gateOutTime, setGateOutTime] = useState('14:00');
  const [gateInTime, setGateInTime] = useState('15:00');
  const [gateReason, setGateReason] = useState('');
  const [gateSubmitting, setGateSubmitting] = useState(false);

  // Leave Request form (Employee -> Team Leader -> HR Notification)
  const [showLeaveForm, setShowLeaveForm] = useState(false);
  const [lvStart, setLvStart] = useState(new Date().toISOString().slice(0, 10));
  const [lvEnd, setLvEnd] = useState(new Date().toISOString().slice(0, 10));
  const [lvType, setLvType] = useState('casual');
  const [lvReason, setLvReason] = useState('');
  const [lvSubmitting, setLvSubmitting] = useState(false);

  // Team Leader Permission / Leave / Correction Approvals state
  const [teamPerms, setTeamPerms] = useState([]);
  const [teamLeaves, setTeamLeaves] = useState([]);
  const [teamCorrs, setTeamCorrs] = useState([]);
  const [teamPermsLoading, setTeamPermsLoading] = useState(false);
  const [teamFilter, setTeamFilter] = useState('pending');
  const [teamNotes, setTeamNotes] = useState({});
  const [decidingId, setDecidingId] = useState(null);
  const [teamActionMsg, setTeamActionMsg] = useState('');

  // Support tickets state (persisted per employee)
  const ticketKey = `attendflow_support_${user?.employee_code || user?.id}`;
  const [tickets, setTickets] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(ticketKey) || '[]');
    } catch {
      return [];
    }
  });
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketCategory, setTicketCategory] = useState('Attendance Correction');
  const [ticketMessage, setTicketMessage] = useState('');
  const [ticketSent, setTicketSent] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [attRes, lvRes, holRes, corrRes, permRes] = await Promise.all([
          api.getAttendance().catch(() => ({ records: [] })),
          api.getLeaves().catch(() => ({ leaves: [] })),
          api.getHolidays().catch(() => ({ holidays: [] })),
          api.getAttendanceCorrections().catch(() => ({ corrections: [] })),
          api.getPermissions().catch(() => ({ permissions: [] })),
        ]);
        if (!active) return;
        setRecords(attRes.records || []);
        setLateSummary(attRes.monthlyLateSummary || null);
        setLeaves(lvRes.leaves || []);
        setHolidays(holRes.holidays || []);
        setCorrections(corrRes.corrections || []);
        setPermissions(permRes.permissions || []);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [section]);

  useEffect(() => {
    if (section !== 'team_requests') return;
    let active = true;
    const loadTeamPerms = async () => {
      setTeamPermsLoading(true);
      try {
        const [pRes, lRes, cRes] = await Promise.all([
          api.getPermissions({ scope: 'team' }).catch(() => ({ permissions: [] })),
          api.getLeaves({ scope: 'team' }).catch(() => ({ leaves: [] })),
          api.getAttendanceCorrections({ scope: 'team' }).catch(() => ({ corrections: [] })),
        ]);
        if (active) {
          setTeamPerms(pRes.permissions || []);
          setTeamLeaves(lRes.leaves || []);
          setTeamCorrs(cRes.corrections || []);
        }
      } catch {
        if (active) {
          setTeamPerms([]);
          setTeamLeaves([]);
          setTeamCorrs([]);
        }
      } finally {
        if (active) setTeamPermsLoading(false);
      }
    };
    loadTeamPerms();
    return () => {
      active = false;
    };
  }, [section]);

  const handleSubmitPermission = async (e) => {
    e.preventDefault();
    if (!permReason.trim() || permSubmitting) return;
    setPermSubmitting(true);
    setPermSaved('');
    setPermError('');
    try {
      const res = await api.createPermission({
        requestDate: permDate,
        permissionType: permType,
        fromTime: permFrom || null,
        toTime: permTo || null,
        reason: permReason.trim(),
      });
      if (res.permission) {
        setPermissions((prev) => [res.permission, ...prev]);
      }
      setPermReason('');
      setShowPermForm(false);
      setPermSaved('Permission request sent to your assigned Team Leader.');
    } catch (err) {
      setPermError(err.message || 'Failed to submit permission request.');
    } finally {
      setPermSubmitting(false);
    }
  };

  const handleSubmitGatePassRequest = async (e) => {
    e.preventDefault();
    if (!gateReason.trim() || gateSubmitting) return;
    setGateSubmitting(true);
    setPermSaved('');
    setPermError('');
    try {
      const res = await api.createPermission({
        requestDate: gateDate,
        permissionType: 'Gate Pass',
        fromTime: gateOutTime || null,
        toTime: gateInTime || null,
        reason: gateReason.trim(),
      });
      if (res.permission) {
        setPermissions((prev) => [res.permission, ...prev]);
      }
      setGateReason('');
      setShowGateForm(false);
      setPermSaved('Gate pass request sent to your assigned Team Leader.');
    } catch (err) {
      setPermError(err.message || 'Failed to submit gate pass request.');
    } finally {
      setGateSubmitting(false);
    }
  };

  const handleSubmitLeaveRequest = async (e) => {
    e.preventDefault();
    if (!lvReason.trim() || lvSubmitting) return;
    setLvSubmitting(true);
    setPermSaved('');
    setPermError('');
    try {
      const res = await api.applyLeave({
        startDate: lvStart,
        endDate: lvEnd,
        leaveType: lvType,
        reason: lvReason.trim(),
      });
      if (res.leave) {
        setLeaves((prev) => [res.leave, ...prev]);
      }
      setLvReason('');
      setShowLeaveForm(false);
      setPermSaved(
        user?.reporting_to_name
          ? 'Leave request sent to your assigned Team Leader.'
          : 'Leave request submitted.'
      );
    } catch (err) {
      setPermError(err.message || 'Failed to submit leave request.');
    } finally {
      setLvSubmitting(false);
    }
  };

  const handleTeamDecision = async (itemKey, kind, rawId, status) => {
    if (decidingId) return;
    setDecidingId(itemKey);
    setTeamActionMsg('');
    const note = teamNotes[itemKey] || '';
    try {
      if (kind === 'permission') {
        const res = await api.decidePermission(rawId, { status, decisionNote: note });
        if (res.permission) {
          setTeamPerms((prev) => prev.map((p) => (p.id === rawId ? res.permission : p)));
        }
      } else if (kind === 'leave') {
        const res = await api.reviewLeave(rawId, status, note);
        if (res.leave) {
          setTeamLeaves((prev) => prev.map((l) => (l.id === rawId ? res.leave : l)));
        }
      } else if (kind === 'correction') {
        const res = await api.reviewAttendanceCorrection(rawId, status, note);
        if (res.correction) {
          setTeamCorrs((prev) => prev.map((c) => (c.id === rawId ? res.correction : c)));
        }
      }
      setTeamActionMsg(
        `Request ${status === 'approved' ? 'approved' : 'rejected'} and HR has been notified.`
      );
    } catch (err) {
      setTeamActionMsg(err.message || 'Failed to update decision.');
    } finally {
      setDecidingId(null);
    }
  };

  const gatePasses = records.filter((r) => r.gate_pass_out);

  const handleDownloadCsv = async (rows, filename) => {
    const headers = [
      'Date',
      'Status',
      'Entry Time',
      'Exit Time',
      'Late (min)',
      'Worked (min)',
      'Gate Pass Out',
      'Gate Pass In',
      'Gate Pass Reason',
      'Approved By',
    ];
    const lines = [
      headers.join(','),
      ...rows.map((r) =>
        [
          r.date,
          r.status,
          r.entry_time || '',
          r.exit_time || '',
          r.late_minutes ?? 0,
          r.worked_minutes ?? '',
          r.gate_pass_out || '',
          r.gate_pass_in || '',
          `"${String(r.gate_pass_reason || '').replace(/"/g, '""')}"`,
          `"${String(r.gate_pass_approved_by || '').replace(/"/g, '""')}"`,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    await shareOrDownloadFile(blob, filename, 'HRAMS Attendance Export');
  };

  const handlePrintSlip = async (title, bodyHtml) => {
    const fullHtml = `
      <html>
        <head>
          <meta charset="utf-8" />
          <title>${title}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 32px; color: #0f172a; }
            h1 { font-size: 20px; margin-bottom: 4px; color: #4338ca; }
            p.sub { color: #64748b; font-size: 12px; margin-top: 0; }
            .box { border: 1px solid #cbd5e1; border-radius: 12px; padding: 18px; margin-top: 16px; }
            .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; font-size: 13px; }
            .label { color: #64748b; font-size: 11px; text-transform: uppercase; }
            .val { font-weight: 700; margin-top: 2px; }
            table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 12px; }
            th, td { border: 1px solid #e2e8f0; padding: 8px; text-align: left; }
            th { background: #f8fafc; }
          </style>
        </head>
        <body>
          ${bodyHtml}
        </body>
      </html>
    `;
    if (isMobileWebView()) {
      const blob = new Blob([fullHtml], { type: 'text/html;charset=utf-8' });
      const safeName = `${title.replace(/[^a-z0-9-_]+/gi, '-')}.html`;
      await shareOrDownloadFile(blob, safeName, title);
      return;
    }
    const win = window.open('', '_blank', 'width=800,height=650');
    if (!win) return;
    win.document.write(fullHtml);
    win.document.close();
    win.print();
  };

  const handleSubmitTicket = (e) => {
    e.preventDefault();
    if (!ticketSubject.trim() || !ticketMessage.trim()) return;
    const newTicket = {
      id: Date.now(),
      subject: ticketSubject.trim(),
      category: ticketCategory,
      message: ticketMessage.trim(),
      status: 'Submitted',
      createdAt: new Date().toLocaleString(),
    };
    const next = [newTicket, ...tickets];
    setTickets(next);
    localStorage.setItem(ticketKey, JSON.stringify(next));
    setTicketSubject('');
    setTicketMessage('');
    setTicketSent('Your query has been logged for HR review.');
    setTimeout(() => setTicketSent(''), 4000);
  };

  const handleSubmitCorrection = async (e) => {
    e.preventDefault();
    if (!corrReason.trim() || corrSubmitting) return;
    setCorrSubmitting(true);
    try {
      const res = await api.createAttendanceCorrection({
        date: corrDate,
        issueType: corrType,
        requestedEntry: corrEntry || null,
        requestedExit: corrExit || null,
        reason: corrReason.trim(),
      });
      if (res.correction) {
        setCorrections((prev) => [res.correction, ...prev]);
      }
      setCorrReason('');
      setShowCorrForm(false);
      setCorrSaved(
        user?.reporting_to_name
          ? 'Attendance correction request sent to your assigned Team Leader.'
          : 'Attendance correction request submitted for HR approval.'
      );
      setTimeout(() => setCorrSaved(''), 4000);
    } catch (err) {
      setCorrSaved(err.message || 'Failed to submit correction request.');
    } finally {
      setCorrSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/80 p-8 text-center text-sm text-slate-500">
        Loading {section}...
      </div>
    );
  }

  /* 1. MY REQUESTS */
  if (section === 'requests') {
    const combined = [
      ...permissions.map((p) => ({
        id: `pm-${p.id}`,
        kind: 'permission',
        title: `Permission · ${p.permission_type}`,
        subtitle: `${String(p.request_date).slice(0, 10)}${
          p.from_time ? ` (${p.from_time}–${p.to_time || '--'})` : ''
        } · Team Leader: ${p.team_leader_name || 'Not Assigned'}${
          p.decision_by_name ? ` · Decided by ${p.decision_by_name}` : ''
        }${p.decision_note ? ` · Note: ${p.decision_note}` : ''}`,
        detail: p.reason,
        status: p.status,
        date: String(p.request_date).slice(0, 10),
      })),
      ...leaves.map((l) => ({
        id: `lv-${l.id}`,
        kind: 'leave',
        title: `Leave Request (${(l.leave_type || 'casual').toUpperCase()})`,
        subtitle: `${String(l.start_date).slice(0, 10)} → ${String(l.end_date).slice(0, 10)}${
          l.team_leader_name ? ` · Team Leader: ${l.team_leader_name}` : ''
        }${l.reviewed_by_name ? ` · Decided by ${l.reviewed_by_name}` : ''}${
          l.review_note ? ` · Note: ${l.review_note}` : ''
        }`,
        detail: l.reason,
        status: l.status,
        date: String(l.start_date).slice(0, 10),
      })),
      ...gatePasses.map((g) => ({
        id: `gp-${g.id}`,
        kind: 'gatepass',
        title: `Gate Pass (${g.gate_pass_out} – ${g.gate_pass_in || 'Not returned'})`,
        subtitle: `Approved by: ${g.gate_pass_approved_by || 'HR'}`,
        detail: g.gate_pass_reason || 'Official / Personal exit',
        status: 'logged',
        date: g.date,
      })),
      ...corrections.map((c) => ({
        id: `cr-${c.id}`,
        kind: 'correction',
        title: `Attendance Correction · ${c.issue_type || c.type}`,
        subtitle: `Requested: ${c.requested_entry || c.entryTime || '--'} – ${
          c.requested_exit || c.exitTime || '--'
        }${c.team_leader_name ? ` · Team Leader: ${c.team_leader_name}` : ''}${
          c.reviewed_by_name ? ` · Decided by ${c.reviewed_by_name}` : ''
        }${c.review_note ? ` · Note: ${c.review_note}` : ''}`,
        detail: c.reason,
        status: c.status,
        date: c.date,
      })),
    ].sort((a, b) => String(b.date).localeCompare(String(a.date)));

    const filtered = combined.filter((item) => {
      if (reqFilter === 'permissions' && item.kind !== 'permission') return false;
      if (reqFilter === 'leaves' && item.kind !== 'leave') return false;
      if (reqFilter === 'gatepasses' && item.kind !== 'gatepass') return false;
      if (reqFilter === 'corrections' && item.kind !== 'correction') return false;
      if (reqSearch.trim()) {
        const q = reqSearch.toLowerCase();
        return (
          item.title.toLowerCase().includes(q) ||
          item.detail.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q)
        );
      }
      return true;
    });

    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900">My Requests</h2>
            <p className="text-xs text-slate-500">
              Track all your leave applications, gate pass logs (lunch 12:30–1:00 PM excluded · max 3h/mo free), and attendance correction requests.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setShowPermForm((v) => !v)}
              className="px-3.5 py-2 rounded-xl border border-sky-200 bg-sky-50 text-xs font-semibold text-sky-700 hover:bg-sky-100"
            >
              {showPermForm ? 'Close Permission Form' : '+ Raise Permission'}
            </button>
            <button
              onClick={() => setShowCorrForm((v) => !v)}
              className="px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              {showCorrForm ? 'Close Correction Form' : '+ Attendance Correction'}
            </button>
            <button
              onClick={() => setShowGateForm((v) => !v)}
              className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {showGateForm ? 'Close Gate Pass Form' : 'Log Gate Pass'}
            </button>
            <button
              onClick={() => setShowLeaveForm((v) => !v)}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              {showLeaveForm ? 'Close Leave Form' : '+ Apply for Leave'}
            </button>
          </div>
        </div>

        {permSaved && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            {permSaved}
          </div>
        )}

        {permError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
            {permError}
          </div>
        )}

        {showPermForm && (
          <form
            onSubmit={handleSubmitPermission}
            className="bg-white rounded-2xl border border-sky-200 p-5 shadow-sm space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">Raise Permission Request</h3>
              <span className="text-[11px] font-semibold text-sky-700 bg-sky-50 px-2.5 py-1 rounded-full border border-sky-200">
                Assigned Team Leader: {user?.reporting_to_name ? `${user.reporting_to_name} (${user.reporting_to_code || ''})` : 'Not Assigned'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={permDate}
                  onChange={(e) => setPermDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Permission Type</label>
                <select
                  value={permType}
                  onChange={(e) => setPermType(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                >
                  <option>Short Leave / Gate Pass</option>
                  <option>Late Entry Permission</option>
                  <option>Early Exit Permission</option>
                  <option>Half Day Permission</option>
                  <option>Work From Home / Field Visit</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">From Time</label>
                <input
                  type="time"
                  value={permFrom}
                  onChange={(e) => setPermFrom(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">To Time</label>
                <input
                  type="time"
                  value={permTo}
                  onChange={(e) => setPermTo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Reason</label>
              <input
                type="text"
                required
                value={permReason}
                onChange={(e) => setPermReason(e.target.value)}
                placeholder="Explain your permission request for your Team Leader..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPermForm(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={permSubmitting}
                className="px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 disabled:opacity-50"
              >
                {permSubmitting ? 'Submitting...' : 'Submit to Team Leader'}
              </button>
            </div>
          </form>
        )}

        {showGateForm && (
          <form
            onSubmit={handleSubmitGatePassRequest}
            className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">Request Gate Pass</h3>
              <span className="text-[11px] font-semibold text-sky-700 bg-sky-50 px-2.5 py-1 rounded-full border border-sky-200">
                Assigned Team Leader: {user?.reporting_to_name ? `${user.reporting_to_name} (${user.reporting_to_code || ''})` : 'Not Assigned'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={gateDate}
                  onChange={(e) => setGateDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Out Time</label>
                <input
                  type="time"
                  value={gateOutTime}
                  onChange={(e) => setGateOutTime(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Expected Return</label>
                <input
                  type="time"
                  value={gateInTime}
                  onChange={(e) => setGateInTime(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Reason</label>
              <input
                type="text"
                required
                value={gateReason}
                onChange={(e) => setGateReason(e.target.value)}
                placeholder="Reason for gate pass (sent to your Team Leader)..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowGateForm(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={gateSubmitting}
                className="px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 disabled:opacity-50"
              >
                {gateSubmitting ? 'Submitting...' : 'Submit to Team Leader'}
              </button>
            </div>
          </form>
        )}

        {showLeaveForm && (
          <form
            onSubmit={handleSubmitLeaveRequest}
            className="bg-white rounded-2xl border border-indigo-200 p-5 shadow-sm space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">Apply for Leave</h3>
              <span className="text-[11px] font-semibold text-sky-700 bg-sky-50 px-2.5 py-1 rounded-full border border-sky-200">
                Assigned Team Leader: {user?.reporting_to_name ? `${user.reporting_to_name} (${user.reporting_to_code || ''})` : 'HR Review'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Start Date</label>
                <input
                  type="date"
                  required
                  value={lvStart}
                  onChange={(e) => setLvStart(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">End Date</label>
                <input
                  type="date"
                  required
                  value={lvEnd}
                  onChange={(e) => setLvEnd(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Leave Type</label>
                <select
                  value={lvType}
                  onChange={(e) => setLvType(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                >
                  <option value="casual">Casual Leave</option>
                  <option value="sick">Sick Leave</option>
                  <option value="earned">Earned Leave</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Reason</label>
              <input
                type="text"
                required
                value={lvReason}
                onChange={(e) => setLvReason(e.target.value)}
                placeholder="Reason for leave..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowLeaveForm(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={lvSubmitting}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50"
              >
                {lvSubmitting ? 'Submitting...' : user?.reporting_to_name ? 'Submit to Team Leader' : 'Submit Leave'}
              </button>
            </div>
          </form>
        )}

        {corrSaved && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            {corrSaved}
          </div>
        )}

        {showCorrForm && (
          <form
            onSubmit={handleSubmitCorrection}
            className="bg-white rounded-2xl border border-indigo-200 p-5 shadow-sm space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">Request Attendance Correction</h3>
              <span className="text-[11px] font-semibold text-sky-700 bg-sky-50 px-2.5 py-1 rounded-full border border-sky-200">
                Assigned Team Leader: {user?.reporting_to_name ? `${user.reporting_to_name} (${user.reporting_to_code || ''})` : 'HR Review'}
              </span>
            </div>
              <span className="text-[11px] text-slate-500">Missing punch / incorrect time</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={corrDate}
                  onChange={(e) => setCorrDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Issue Type</label>
                <select
                  value={corrType}
                  onChange={(e) => setCorrType(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                >
                  <option>Missing Entry Punch</option>
                  <option>Missing Exit Punch</option>
                  <option>Incorrect Entry/Exit Time</option>
                  <option>Gate Pass Adjustment</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Actual Entry</label>
                <input
                  type="time"
                  value={corrEntry}
                  onChange={(e) => setCorrEntry(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Actual Exit</label>
                <input
                  type="time"
                  value={corrExit}
                  onChange={(e) => setCorrExit(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Reason</label>
              <input
                type="text"
                required
                value={corrReason}
                onChange={(e) => setCorrReason(e.target.value)}
                placeholder="Explain why the punch was missed or incorrect..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCorrForm(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
              >
                Submit Correction Request
              </button>
            </div>
          </form>
        )}

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl w-fit">
              {[
                { id: 'all', label: `All (${combined.length})` },
                { id: 'permissions', label: `Permissions (${permissions.length})` },
                { id: 'leaves', label: `Leaves (${leaves.length})` },
                { id: 'gatepasses', label: `Gate Passes (${gatePasses.length})` },
                { id: 'corrections', label: `Corrections (${corrections.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setReqFilter(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    reqFilter === t.id
                      ? 'bg-white text-indigo-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={reqSearch}
                onChange={(e) => setReqSearch(e.target.value)}
                placeholder="Search requests..."
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              No matching requests found.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filtered.map((item) => (
                <div
                  key={item.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        item.kind === 'leave'
                          ? 'bg-indigo-50 text-indigo-600'
                          : 'bg-amber-50 text-amber-600'
                      }`}
                    >
                      {item.kind === 'leave' ? (
                        <Calendar className="w-4 h-4" />
                      ) : (
                        <GateIcon className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900">{item.title}</p>
                      <p className="text-xs text-slate-500">{item.subtitle}</p>
                      <p className="text-xs text-slate-600 mt-0.5">{item.detail}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-slate-400">{item.date}</span>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold capitalize ${
                        item.status === 'approved'
                          ? 'bg-emerald-100 text-emerald-700'
                          : item.status === 'rejected'
                          ? 'bg-rose-100 text-rose-700'
                          : item.status === 'logged'
                          ? 'bg-indigo-100 text-indigo-700'
                          : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  /* 1B. SHIFT SCHEDULE & HOLIDAY CALENDAR */
  if (section === 'shift_schedule') {
    const holidayDates = new Map(holidays.map((h) => [h.date, h]));
    const upcomingDays = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() + i);
      const iso = d.toISOString().slice(0, 10);
      const dayName = d.toLocaleDateString('en-US', { weekday: 'long' });
      const isSunday = d.getDay() === 0;
      const holiday = holidayDates.get(iso);
      return { iso, dayName, isSunday, holiday };
    });

    return (
      <div className="space-y-5">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Shift Schedule &amp; Holiday Calendar</h2>
          <p className="text-xs text-slate-500">
            View your assigned shift, weekly off, upcoming 7-day schedule, and company holidays.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
            <p className="text-xs text-slate-500 font-medium">Assigned Shift</p>
            <p className="text-base font-bold text-indigo-700 mt-1">
              {user.shift_name || 'General (09:00 - 17:30)'}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">Grace Time: 10 min · Half Day: &lt;= 4 hrs</p>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
            <p className="text-xs text-slate-500 font-medium">Weekly Off</p>
            <p className="text-base font-bold text-emerald-700 mt-1">Every Sunday</p>
            <p className="text-[11px] text-slate-500 mt-1">6 Working Days (Mon – Sat)</p>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
            <p className="text-xs text-slate-500 font-medium">Upcoming Holidays</p>
            <p className="text-base font-bold text-violet-700 mt-1">{holidays.length} Scheduled</p>
            <p className="text-[11px] text-slate-500 mt-1">
              {holidays[0] ? `Next: ${holidays[0].title} (${holidays[0].date})` : 'Check calendar below'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">Upcoming 7-Day Shift Roster</h3>
            </div>
            <div className="space-y-2">
              {upcomingDays.map((day) => (
                <div
                  key={day.iso}
                  className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs"
                >
                  <div>
                    <p className="font-bold text-slate-800">{day.dayName}</p>
                    <p className="text-[11px] text-slate-500">{day.iso}</p>
                  </div>
                  {day.holiday ? (
                    <span className="px-2.5 py-1 rounded-full bg-violet-100 text-violet-700 font-bold text-[11px]">
                      Holiday · {day.holiday.title}
                    </span>
                  ) : day.isSunday ? (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[11px]">
                      Weekly Off
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-700 font-bold text-[11px]">
                      {user.shift_name || 'General (09:00 - 17:30)'}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-violet-600" />
              <h3 className="text-sm font-bold text-slate-900">Company Holiday Calendar</h3>
            </div>
            {holidays.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">No holidays scheduled.</p>
            ) : (
              <div className="space-y-2">
                {holidays.map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs"
                  >
                    <div>
                      <p className="font-bold text-slate-800">{h.title}</p>
                      <p className="text-[11px] text-slate-500">
                        {h.date} · {h.applicable_to || 'All Departments'}
                      </p>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-violet-100 text-violet-700 font-bold text-[11px]">
                      {h.type || 'Public Holiday'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  /* 2. REPORTS */
  if (section === 'reports') {
    const monthRecords = records.filter((r) => String(r.date).startsWith(reportMonth));
    const presentCount = monthRecords.filter((r) => r.status === 'present').length;
    const halfCount = monthRecords.filter((r) => r.status === 'half_day').length;
    const absentCount = monthRecords.filter((r) => r.status === 'absent').length;
    const totalLate = monthRecords.reduce((acc, r) => acc + (Number(r.late_minutes) || 0), 0);

    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900">My Attendance Reports</h2>
            <p className="text-xs text-slate-500">
              Download your monthly attendance, late minutes, and gate pass summary.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              value={reportMonth}
              onChange={(e) => setReportMonth(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
            />
            <button
              onClick={() =>
                handleDownloadCsv(
                  monthRecords,
                  `${user.employee_code || 'employee'}-${reportMonth}-attendance.csv`
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
            >
              <Download className="w-3.5 h-3.5" />
              Download CSV
            </button>
            <button
              onClick={() =>
                isMobileWebView()
                  ? exportPdfTable({
                      title: `HRAMS · Monthly Attendance (${reportMonth})`,
                      subtitle: `${user.name} (${user.employee_code}) · Present: ${presentCount} | Half: ${halfCount} | Absent: ${absentCount} | Late: ${totalLate}m`,
                      columns: ['Date', 'Status', 'Entry', 'Exit', 'Late', 'Gate Pass'],
                      rows: monthRecords.map((r) => [
                        r.date,
                        r.status,
                        r.entry_time || '—',
                        r.exit_time || '—',
                        `${r.late_minutes || 0}m`,
                        r.gate_pass_out ? `${r.gate_pass_out}-${r.gate_pass_in || ''}` : '—',
                      ]),
                      filename: `${user.employee_code || 'employee'}-${reportMonth}.pdf`,
                    })
                  : handlePrintSlip(
                  `Attendance Report - ${reportMonth}`,
                  `<h1>HRAMS · Monthly Attendance Report (${reportMonth})</h1>
                   <p class="sub">${user.name} (${user.employee_code}) · ${user.department || 'Department'}</p>
                   <div class="box grid">
                     <div><div class="label">Present Days</div><div class="val">${presentCount}</div></div>
                     <div><div class="label">Half Days</div><div class="val">${halfCount}</div></div>
                     <div><div class="label">Absent Days</div><div class="val">${absentCount}</div></div>
                     <div><div class="label">Late Minutes</div><div class="val">${totalLate} min</div></div>
                   </div>
                   <table>
                     <thead><tr><th>Date</th><th>Status</th><th>Entry</th><th>Exit</th><th>Late</th><th>Gate Pass</th></tr></thead>
                     <tbody>
                       ${monthRecords
                         .map(
                           (r) =>
                             `<tr><td>${r.date}</td><td>${r.status}</td><td>${r.entry_time || '-'}</td><td>${r.exit_time || '-'}</td><td>${r.late_minutes || 0}m</td><td>${r.gate_pass_out ? `${r.gate_pass_out}-${r.gate_pass_in || ''}` : '-'}</td></tr>`
                         )
                         .join('')}
                     </tbody>
                   </table>`
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / PDF
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
            <p className="text-xs text-slate-500 font-medium">Present Days</p>
            <p className="text-2xl font-bold text-emerald-600 mt-1">{presentCount}</p>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
            <p className="text-xs text-slate-500 font-medium">Half Days</p>
            <p className="text-2xl font-bold text-amber-600 mt-1">{halfCount}</p>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
            <p className="text-xs text-slate-500 font-medium">Absent Days</p>
            <p className="text-2xl font-bold text-rose-600 mt-1">{absentCount}</p>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
            <p className="text-xs text-slate-500 font-medium">Total Late Minutes</p>
            <p className="text-2xl font-bold text-indigo-600 mt-1">{totalLate}m</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-sm">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Records for {reportMonth} ({monthRecords.length})
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Entry</th>
                  <th className="px-4 py-3">Exit</th>
                  <th className="px-4 py-3">Late</th>
                  <th className="px-4 py-3">Gate Pass</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthRecords.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                      No attendance records found for {reportMonth}.
                    </td>
                  </tr>
                ) : (
                  monthRecords.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-semibold text-slate-800">{r.date}</td>
                      <td className="px-4 py-3 capitalize font-semibold">{r.status.replace('_', ' ')}</td>
                      <td className="px-4 py-3">{r.entry_time || '—'}</td>
                      <td className="px-4 py-3">{r.exit_time || '—'}</td>
                      <td className="px-4 py-3">{r.late_minutes || 0} min</td>
                      <td className="px-4 py-3">
                        {r.gate_pass_out
                          ? `${r.gate_pass_out} – ${r.gate_pass_in || 'Out'} (${r.gate_pass_reason || ''})`
                          : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  /* 3. MY DOCUMENTS */
  if (section === 'documents') {
    const docs = [
      {
        id: 'id-card',
        title: 'Digital Employee ID Card',
        desc: `Official ID card for ${user.name} (${user.employee_code})`,
        icon: IdCard,
        action: () =>
          handlePrintSlip(
            `Employee ID Card - ${user.employee_code}`,
            `<h1>HRAMS · Digital Employee ID Card</h1>
             <p class="sub">Official Organization Identification</p>
             <div class="box grid">
               <div><div class="label">Employee Name</div><div class="val">${user.name}</div></div>
               <div><div class="label">Employee Code</div><div class="val">${user.employee_code}</div></div>
               <div><div class="label">Department</div><div class="val">${user.department || 'General'}</div></div>
               <div><div class="label">Designation</div><div class="val">${user.designation || 'Employee'}</div></div>
               <div><div class="label">Assigned Shift</div><div class="val">${user.shift_name || '09:00 AM - 05:30 PM'}</div></div>
               <div><div class="label">Joining Date</div><div class="val">${user.joining_date || 'N/A'}</div></div>
             </div>`
          ),
      },
      {
        id: 'employment-letter',
        title: 'Employment Verification Letter',
        desc: 'Active employment confirmation with department & joining details',
        icon: FileBadge,
        action: () =>
          handlePrintSlip(
            `Employment Confirmation - ${user.employee_code}`,
            `<h1>Employment Verification Certificate</h1>
             <p class="sub">Issued via HRAMS HR Portal</p>
             <div class="box">
               <p>This is to confirm that <strong>${user.name}</strong> (Employee Code: <strong>${user.employee_code}</strong>) is currently employed as <strong>${user.designation || 'Employee'}</strong> in the <strong>${user.department || 'General'}</strong> department.</p>
               <p>Joining Date: <strong>${user.joining_date || 'N/A'}</strong> · Status: <strong>Active</strong></p>
             </div>`
          ),
      },
      {
        id: 'attendance-summary',
        title: 'Monthly Punctuality & Attendance Slip',
        desc: `Current month late usage (${lateSummary?.used ?? 0}/${lateSummary?.limit ?? 30} min) & attendance summary`,
        icon: FileText,
        action: () =>
          handlePrintSlip(
            `Attendance Summary - ${user.employee_code}`,
            `<h1>Attendance & Punctuality Summary</h1>
             <p class="sub">${user.name} (${user.employee_code})</p>
             <div class="box grid">
               <div><div class="label">Total Logged Days</div><div class="val">${records.length}</div></div>
               <div><div class="label">Monthly Late Used</div><div class="val">${lateSummary?.used ?? 0} / ${lateSummary?.limit ?? 30} min</div></div>
               <div><div class="label">Approved Leaves</div><div class="val">${leaves.filter((l) => l.status === 'approved').length}</div></div>
               <div><div class="label">Gate Passes Logged</div><div class="val">${gatePasses.length}</div></div>
             </div>`
          ),
      },
    ];

    return (
      <div className="space-y-5">
        <div>
          <h2 className="text-xl font-bold text-slate-900">My Documents</h2>
          <p className="text-xs text-slate-500">
            View and print your official employee ID card, verification letter, and attendance slips.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {docs.map((doc) => {
            const Icon = doc.icon;
            return (
              <div
                key={doc.id}
                className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">{doc.title}</h3>
                  <p className="text-xs text-slate-500">{doc.desc}</p>
                </div>
                <button
                  onClick={doc.action}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
                >
                  <Printer className="w-3.5 h-3.5" />
                  View &amp; Print / PDF
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  /* 4. NOTIFICATIONS & ANNOUNCEMENTS */
  if (section === 'notifications') {
    return (
      <div className="space-y-5">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Notifications &amp; Announcements</h2>
          <p className="text-xs text-slate-500">
            Company updates, upcoming holidays, and your attendance policy reminders.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">Policy &amp; Personal Alerts</h3>
            </div>
            <div className="space-y-2.5">
              <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-100">
                <p className="text-xs font-bold text-indigo-900">Monthly Late Allowance Status</p>
                <p className="text-xs text-slate-600 mt-0.5">
                  You have used <strong>{lateSummary?.used ?? 0}</strong> of your{' '}
                  <strong>{lateSummary?.limit ?? 30} min</strong> monthly late allowance.
                </p>
              </div>
              {leaves.slice(0, 4).map((lv) => (
                <div key={lv.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-800">
                      Leave {lv.status === 'approved' ? 'Approved' : lv.status === 'rejected' ? 'Rejected' : 'Pending'}
                    </p>
                    <span className="text-[11px] text-slate-400">
                      {lv.start_date} → {lv.end_date}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">{lv.review_note || lv.reason}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-violet-600" />
              <h3 className="text-sm font-bold text-slate-900">Upcoming Holidays</h3>
            </div>
            {holidays.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">No holidays configured.</p>
            ) : (
              <div className="space-y-2.5">
                {holidays.map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-100"
                  >
                    <div>
                      <p className="text-xs font-bold text-slate-800">{h.title}</p>
                      <p className="text-[11px] text-slate-500">
                        {h.date} · {h.applicable_to || 'All Departments'}
                      </p>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-violet-100 text-violet-700 text-[11px] font-bold">
                      {h.type || 'Holiday'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  /* 5. HELP & SUPPORT */
  if (section === 'support') {
    return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Help &amp; Support</h2>
        <p className="text-xs text-slate-500">
          Attendance policy quick reference and direct HR query desk.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">Attendance &amp; Gate Pass Rules</h3>
          </div>
          <div className="space-y-2.5 text-xs text-slate-600">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
              <p className="font-bold text-slate-800">1. Shift &amp; Late Allowance</p>
              <p className="mt-0.5">
                Standard office timing is 09:00 AM – 05:30 PM. Arrival after 09:00 notifies HR and deducts from your 30 min/month late allowance.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
              <p className="font-bold text-slate-800">2. Half-Day &amp; Gate Pass Rule</p>
              <p className="mt-0.5">
                Exiting after 4 hours of work marks Half Day. Leaving on a gate pass with less than 4 hours worked and not returning marks Absent.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
              <p className="font-bold text-slate-800">3. HR Contact</p>
              <p className="mt-0.5">Email: hr@company.com · HR Code: HR-001 (Elena Vance)</p>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <MessageSquarePlus className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">Raise a Query to HR</h3>
          </div>
          <form onSubmit={handleSubmitTicket} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Category
                </label>
                <select
                  value={ticketCategory}
                  onChange={(e) => setTicketCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                >
                  <option>Attendance Correction</option>
                  <option>Gate Pass Inquiry</option>
                  <option>Leave Balance</option>
                  <option>Profile / Shift Change</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Subject
                </label>
                <input
                  type="text"
                  required
                  value={ticketSubject}
                  onChange={(e) => setTicketSubject(e.target.value)}
                  placeholder="e.g. Missed exit punch on Dec 12"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Details
              </label>
              <textarea
                rows={3}
                required
                value={ticketMessage}
                onChange={(e) => setTicketMessage(e.target.value)}
                placeholder="Describe your request clearly for HR..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>
            {ticketSent && (
              <p className="text-xs font-semibold text-emerald-600 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                {ticketSent}
              </p>
            )}
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
            >
              <Send className="w-3.5 h-3.5" />
              Submit Query
            </button>
          </form>

          {tickets.length > 0 && (
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <p className="text-xs font-bold text-slate-700">Recent Queries ({tickets.length})</p>
              {tickets.slice(0, 3).map((t) => (
                <div key={t.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-800">{t.subject}</span>
                    <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold">
                      {t.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {t.category} · {t.createdAt}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
  }

  if (section === 'team_requests') {
    const teamItems = [
      ...teamPerms.map((p) => ({
        itemKey: `perm-${p.id}`,
        kind: 'permission',
        rawId: p.id,
        category: p.permission_type === 'Gate Pass' ? 'Gate Pass' : 'Permission',
        badgeText: p.permission_type,
        employee_name: p.employee_name,
        employee_code: p.employee_code,
        dateInfo: `${String(p.request_date).slice(0, 10)}${p.from_time ? ` · ${p.from_time} – ${p.to_time || '--'}` : ''}`,
        reason: p.reason,
        status: p.status,
        note: p.decision_note,
        decidedAt: p.decided_at,
        hrNotified: p.hr_notified,
        sortDate: p.created_at || p.request_date,
      })),
      ...teamLeaves.map((l) => ({
        itemKey: `leave-${l.id}`,
        kind: 'leave',
        rawId: l.id,
        category: 'Leave',
        badgeText: `${(l.leave_type || 'casual').toUpperCase()} Leave`,
        employee_name: l.employee_name,
        employee_code: l.employee_code,
        dateInfo: `${String(l.start_date).slice(0, 10)} → ${String(l.end_date).slice(0, 10)}`,
        reason: l.reason,
        status: l.status,
        note: l.review_note,
        decidedAt: l.reviewed_at,
        hrNotified: l.hr_notified,
        sortDate: l.created_at || l.start_date,
      })),
      ...teamCorrs.map((c) => ({
        itemKey: `corr-${c.id}`,
        kind: 'correction',
        rawId: c.id,
        category: 'Correction',
        badgeText: `Correction · ${c.issue_type}`,
        employee_name: c.employee_name,
        employee_code: c.employee_code,
        dateInfo: `${String(c.date).slice(0, 10)} · ${c.requested_entry || '--'} – ${c.requested_exit || '--'}`,
        reason: c.reason,
        status: c.status,
        note: c.review_note,
        decidedAt: c.reviewed_at,
        hrNotified: c.hr_notified,
        sortDate: c.created_at || c.date,
      })),
    ].sort((a, b) => String(b.sortDate).localeCompare(String(a.sortDate)));

    const filteredTeam = teamItems.filter((p) =>
      teamFilter === 'all' ? true : p.status === teamFilter
    );
    const pendingCount = teamItems.filter((p) => p.status === 'pending').length;
    const approvedCount = teamItems.filter((p) => p.status === 'approved').length;
    const rejectedCount = teamItems.filter((p) => p.status === 'rejected').length;

    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Team Approvals</h2>
            <p className="text-xs text-slate-500">
              Approve or reject Permission, Gate Pass, Leave, and Attendance Correction requests from your assigned team. HR is notified after your decision.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl w-fit">
            {[
              { id: 'pending', label: `Pending (${pendingCount})` },
              { id: 'approved', label: `Approved (${approvedCount})` },
              { id: 'rejected', label: `Rejected (${rejectedCount})` },
              { id: 'all', label: `All (${teamItems.length})` },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setTeamFilter(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  teamFilter === t.id
                    ? 'bg-white text-indigo-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {teamActionMsg && (
          <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-xs font-semibold text-indigo-700">
            {teamActionMsg}
          </div>
        )}

        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          {teamPermsLoading ? (
            <div className="p-8 text-center text-xs text-slate-400">Loading team requests...</div>
          ) : filteredTeam.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No {teamFilter === 'all' ? '' : teamFilter} requests from your assigned team.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredTeam.map((p) => (
                <div key={p.itemKey} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{p.employee_name}</span>
                      <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[11px] font-bold">
                        {p.employee_code}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold">
                        {p.badgeText}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold capitalize ${
                          p.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-700'
                            : p.status === 'rejected'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-amber-100 text-amber-700'
                        }`}
                      >
                        {p.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      <strong className="text-slate-700">{p.dateInfo}</strong>
                    </p>
                    <p className="text-xs text-slate-700">{p.reason}</p>
                    {p.note && (
                      <p className="text-[11px] text-slate-500">Decision note: {p.note}</p>
                    )}
                  </div>

                  {p.status === 'pending' ? (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                      <input
                        type="text"
                        value={teamNotes[p.itemKey] || ''}
                        onChange={(e) => setTeamNotes((prev) => ({ ...prev, [p.itemKey]: e.target.value }))}
                        placeholder="Optional note..."
                        className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs w-full sm:w-44"
                      />
                      <button
                        type="button"
                        disabled={decidingId === p.itemKey}
                        onClick={() => handleTeamDecision(p.itemKey, p.kind, p.rawId, 'approved')}
                        className="px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={decidingId === p.itemKey}
                        onClick={() => handleTeamDecision(p.itemKey, p.kind, p.rawId, 'rejected')}
                        className="px-3.5 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </div>
                  ) : (
                    <div className="text-right text-[11px] text-slate-400 shrink-0">
                      {p.decidedAt ? `Decided ${new Date(p.decidedAt).toLocaleString()}` : ''}
                      {p.hrNotified ? ' · HR Notified' : ''}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return null;
}
