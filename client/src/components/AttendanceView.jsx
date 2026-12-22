import { Fragment, useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Check,
  X,
  Search,
  Calendar,
  Lock,
  Shield,
  Clock,
  AlertCircle,
  Eye,
  DoorOpen,
  UserPlus,
  Download,
  Upload,
  FileText,
  Users,
  CheckCircle2,
  XCircle,
  CalendarCheck,
  RotateCcw,
} from 'lucide-react';
import { api, subscribeRealtimeEvents } from '../api';
import { shareOrDownloadFile, exportPdfTable } from '../utils/exportFile';
import EmployeeDetailPanel from './EmployeeDetailPanel';
import AttendanceCalendar from './AttendanceCalendar';
import Pagination from './Pagination';

function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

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

function parseTimeToMins(hhmm) {
  if (!hhmm) return null;
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

const DEPT_COLORS = [
  'bg-indigo-100 text-indigo-700',
  'bg-sky-100 text-sky-700',
  'bg-emerald-100 text-emerald-700',
  'bg-amber-100 text-amber-800',
  'bg-purple-100 text-purple-700',
];

export default function AttendanceView({
  user,
  selectedEmployeeFromNav = null,
  onClearNavEmployee = () => {},
  filterGatePassOnly = false,
}) {
  const isHR = user.role === 'hr';
  const [selectedDate, setSelectedDate] = useState(todayISO());
  const [employees, setEmployees] = useState([]);
  const [records, setRecords] = useState([]);
  const [approvedLeaves, setApprovedLeaves] = useState([]);
  const [birthdays, setBirthdays] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [monthlyLateSummary, setMonthlyLateSummary] = useState(null);

  // HR filters & pagination
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [shiftFilter, setShiftFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedIds, setSelectedIds] = useState([]);
  const [hrPageSize, setHrPageSize] = useState(10);
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Bulk Attendance Excel / CSV Import modal state
  const [showImportModal, setShowImportModal] = useState(false);
  const [importRows, setImportRows] = useState([]);
  const [importFileName, setImportFileName] = useState('');
  const [importingAtt, setImportingAtt] = useState(false);
  const [importErr, setImportErr] = useState('');

  useEffect(() => {
    const t = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const [selectedEmployeeIdOrCode, setSelectedEmployeeIdOrCode] = useState(
    () => sessionStorage.getItem('hrams_selected_emp_att') || null
  );

  useEffect(() => {
    if (selectedEmployeeIdOrCode) {
      sessionStorage.setItem('hrams_selected_emp_att', String(selectedEmployeeIdOrCode));
    } else {
      sessionStorage.removeItem('hrams_selected_emp_att');
    }
  }, [selectedEmployeeIdOrCode]);

  useEffect(() => {
    const onClear = () => setSelectedEmployeeIdOrCode(null);
    window.addEventListener('hrams:clear-emp', onClear);
    return () => window.removeEventListener('hrams:clear-emp', onClear);
  }, []);
  const [hrPage, setHrPage] = useState(1);
  const [empPage, setEmpPage] = useState(1);
  const [calendarMonth, setCalendarMonth] = useState(todayISO().slice(0, 7));
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // HR quick Add Employee form state
  const [showAddEmp, setShowAddEmp] = useState(false);

  // HR manual Holiday / Week Off / Leave modal state
  const [showSpecialModal, setShowSpecialModal] = useState(false);
  const [specialScope, setSpecialScope] = useState('single'); // 'single' | 'multiple' | 'all'
  const [specialType, setSpecialType] = useState('holiday'); // 'holiday' | 'weekoff' | 'leave'
  const [specialStartDate, setSpecialStartDate] = useState(todayISO());
  const [specialEndDate, setSpecialEndDate] = useState(todayISO());
  const [specialSingleEmpId, setSpecialSingleEmpId] = useState('');
  const [specialMultiEmpIds, setSpecialMultiEmpIds] = useState([]);
  const [specialSearch, setSpecialSearch] = useState('');
  const [specialNote, setSpecialNote] = useState('');
  const [specialSaving, setSpecialSaving] = useState(false);
  const [newEmp, setNewEmp] = useState({
    name: '',
    employeeCode: '',
    email: '',
    department: 'Engineering',
    designation: '',
    phone: '',
    password: 'admin123',
  });

  // HR inline editor state for a specific employee row
  const [editingEmpId, setEditingEmpId] = useState(null);
  const [hrForm, setHrForm] = useState({
    status: 'present',
    entryTime: '',
    exitTime: '',
    gatePassOut: '',
    gatePassIn: '',
    gatePassReason: '',
    gatePassApprovedBy: '',
    note: '',
  });

  // Employee entry/gate pass/exit inputs
  const [entryTime, setEntryTime] = useState(currentHHMM());
  const [exitTime, setExitTime] = useState('');
  const [gatePassOut, setGatePassOut] = useState('');
  const [gatePassIn, setGatePassIn] = useState('');
  const [gatePassReason, setGatePassReason] = useState('');
  const [gatePassApprovedBy, setGatePassApprovedBy] = useState('');

  const loadData = async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      if (isHR) {
        const data = await api.getEmployees(selectedDate);
        setEmployees(data.employees || []);
        setSelectedIds([]);
      } else {
        const [data, holRes] = await Promise.all([
          api.getAttendance(),
          api.getHolidays().catch(() => ({ birthdays: [] })),
        ]);
        const recs = data.records || [];
        setRecords(recs);
        setApprovedLeaves(data.approvedLeaves || []);
        setBirthdays(holRes.birthdays || []);
        setHolidays(holRes.holidays || []);
        setMonthlyLateSummary(data.monthlyLateSummary || null);
        const todayRec = recs.find((r) => r.date === todayISO());
        if (todayRec) {
          if (todayRec.entry_time) setEntryTime(todayRec.entry_time);
          setExitTime(todayRec.exit_time || '');
          setGatePassOut(todayRec.gate_pass_out || '');
          setGatePassIn(todayRec.gate_pass_in || '');
          setGatePassReason(todayRec.gate_pass_reason || '');
          setGatePassApprovedBy(todayRec.gate_pass_approved_by || '');
        }
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedEmployeeFromNav) {
      setSelectedEmployeeIdOrCode(selectedEmployeeFromNav);
    }
  }, [selectedEmployeeFromNav]);

  useEffect(() => {
    setHrPage(1);
  }, [search, deptFilter, shiftFilter, statusFilter, selectedDate, filterGatePassOnly, hrPageSize]);

  useEffect(() => {
    loadData();
  }, [selectedDate, isHR]);

  // Refresh silently when returning from EmployeeDetailPanel
  useEffect(() => {
    if (!selectedEmployeeIdOrCode && isHR) {
      loadData(true);
    }
  }, [selectedEmployeeIdOrCode, isHR]);

  // Live Firestore updates for HR so any employee/HR attendance mark updates instantly
  useEffect(() => {
    if (!isHR) return;
    return subscribeRealtimeEvents((msg) => {
      if (msg.type === 'attendance_updated' || msg.type === 'leave_updated') {
        loadData(true);
      }
    });
  }, [isHR, selectedDate]);

  const handleHRMark = async (employeeId, status) => {
    const targetEmp = employees.find((e) => e.id === employeeId);
    if (status === 'present' && targetEmp?.today_status === 'present') {
      setError(`${targetEmp.name} is already marked Present. Use "Fill Times" to edit times.`);
      return;
    }
    setSavingId(employeeId);
    setMessage('');
    setError('');
    try {
      await api.markAttendance({ employeeId, date: selectedDate, status });
      setEmployees((prev) =>
        prev.map((e) =>
          e.id === employeeId ? { ...e, today_status: status, today_marked_by_role: 'hr' } : e
        )
      );
      setMessage(`Updated attendance for ${selectedDate}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId(null);
    }
  };

  const openHREditor = (emp) => {
    if (editingEmpId === emp.id) {
      setEditingEmpId(null);
      return;
    }
    setEditingEmpId(emp.id);
    setHrForm({
      status: emp.today_status || 'present',
      entryTime: emp.today_entry_time || '09:00',
      exitTime: emp.today_exit_time || '',
      gatePassOut: emp.today_gate_pass_out || '',
      gatePassIn: emp.today_gate_pass_in || '',
      gatePassReason: emp.today_gate_pass_reason || '',
      gatePassApprovedBy: emp.today_gate_pass_approved_by || user.name || '',
      note: emp.today_note || '',
    });
  };

  const handleHRSaveDetails = async (e, empId) => {
    e.preventDefault();
    setSavingId(empId);
    setMessage('');
    setError('');
    try {
      await api.markAttendance({
        employeeId: empId,
        date: selectedDate,
        ...hrForm,
      });
      setMessage(`Saved attendance & gate pass record for ${selectedDate}.`);
      setEditingEmpId(null);
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId(null);
    }
  };

  // Safe bulk mark: filters out already-present / half-day / on-leave employees
  // so Select All or Mark All never overwrites or mismatches existing attendance.
  const getSafeBulkTargets = (status, targetList) =>
    targetList.filter((e) => {
      if (e.on_leave_today) return false;
      if (e.today_status === 'present' || e.today_status === 'half_day') return false;
      if (status === 'absent' && e.today_status === 'absent') return false;
      return true;
    });

  const handleBulkMark = async (status, targetList) => {
    if (targetList.length === 0) return;
    const eligible = getSafeBulkTargets(status, targetList);
    if (eligible.length === 0) {
      setError(
        `No eligible unmarked/absent employees in selection. Already-present employees cannot be overwritten — use "Fill Times" to edit times.`
      );
      return;
    }
    setSavingId('bulk');
    setMessage('');
    setError('');
    try {
      const res = await api.bulkMarkAttendance(
        selectedDate,
        eligible.map((e) => ({ employeeId: e.id, status }))
      );
      const skipped = targetList.length - eligible.length + Number(res.skipped || 0);
      setMessage(
        `Marked ${res.updated ?? eligible.length} employee(s) as ${status} for ${selectedDate}${
          skipped > 0 ? ` (${skipped} already marked/on-leave skipped safely)` : ''
        }.`
      );
      setSelectedIds([]);
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId(null);
    }
  };

  const handleCreateEmployee = async (e) => {
    e.preventDefault();
    setSavingId('create-emp');
    setMessage('');
    setError('');
    try {
      const res = await api.createEmployee(newEmp);
      setMessage(
        `Created employee ${res.employee.name} (${res.employee.employee_code}). Employee can now log in with code "${res.employee.employee_code}" and password "${newEmp.password}".`
      );
      setNewEmp({
        name: '',
        employeeCode: '',
        email: '',
        department: 'Engineering',
        designation: '',
        phone: '',
        password: 'admin123',
      });
      setShowAddEmp(false);
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId(null);
    }
  };

  const handlePunchIn = async () => {
    if (!entryTime) {
      setError('Please select your Punch In time.');
      return;
    }
    setSavingId('punch_in');
    setMessage('');
    setError('');
    try {
      const res = await api.markAttendance({
        date: todayISO(),
        entryTime,
      });
      const rec = res.record;
      if (rec.late_minutes > 0) {
        setMessage(`Punch In (${rec.entry_time}) recorded. Marked down ${rec.late_minutes} min late & HR notified.`);
      } else {
        setMessage(`Punch In (${rec.entry_time}) recorded successfully!`);
      }
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId(null);
    }
  };

  const handlePunchOut = async () => {
    if (!exitTime) {
      setError('Please select your Punch Out time.');
      return;
    }
    setSavingId('punch_out');
    setMessage('');
    setError('');
    try {
      const res = await api.markAttendance({
        date: todayISO(),
        exitTime,
      });
      const rec = res.record;
      if (rec.status === 'absent') {
        setMessage(
          `Punch Out (${rec.exit_time}) recorded. Worked ${formatDuration(rec.worked_minutes)} (< 4 hrs without gate pass) — marked as Absent & HR notified.`
        );
      } else if (rec.status === 'half_day') {
        setMessage(
          `Punch Out (${rec.exit_time}) recorded. Worked ${formatDuration(rec.worked_minutes)} (< 8h 30m) — marked as Half Day & HR notified.`
        );
      } else {
        setMessage(`Punch Out (${rec.exit_time}) recorded successfully!`);
      }
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId(null);
    }
  };

  const handleEmployeeTimeSubmit = async (e) => {
    e.preventDefault();
    setSavingId('self');
    setMessage('');
    setError('');
    try {
      const res = await api.markAttendance({
        date: todayISO(),
        entryTime,
        exitTime: exitTime || '',
        gatePassOut: gatePassOut || '',
        gatePassIn: gatePassIn || '',
        gatePassReason: gatePassReason || '',
        gatePassApprovedBy: gatePassApprovedBy || '',
      });
      const rec = res.record;
      if (rec.status === 'absent') {
        setMessage(
          'Marked Absent: Worked < 4 hours and did not return from gate pass. HR notified (HR can update if there is a valid reason).'
        );
      } else if (rec.status === 'half_day') {
        setMessage(
          `Exit time (${rec.exit_time}) saved. Worked ${formatDuration(rec.worked_minutes)} (< 8h 30m) — marked as Half Day & HR notified.`
        );
      } else if (rec.late_minutes > 0) {
        setMessage(
          `Attendance & gate-pass record saved. Marked down ${rec.late_minutes} min late & HR notified.`
        );
      } else {
        setMessage('Attendance & gate-pass record saved for today!');
      }
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId(null);
    }
  };

  if (isHR) {
    if (selectedEmployeeIdOrCode) {
      return (
        <EmployeeDetailPanel
          employeeIdOrCode={selectedEmployeeIdOrCode}
          onBack={() => {
            setSelectedEmployeeIdOrCode(null);
            onClearNavEmployee();
          }}
        />
      );
    }

    const totalCount = employees.length;
    const presentCount = employees.filter((e) => e.today_status === 'present').length;
    const absentCount = employees.filter((e) => e.today_status === 'absent').length;
    const lateCount = employees.filter((e) => e.today_late_minutes > 0).length;
    const openSpecialModal = () => {
      setSpecialStartDate(selectedDate);
      setSpecialEndDate(selectedDate);
      setSpecialNote('');
      setSpecialSearch('');
      setSpecialType('holiday');
      if (selectedIds.length > 1) {
        setSpecialScope('multiple');
        setSpecialMultiEmpIds(selectedIds);
      } else if (selectedIds.length === 1) {
        setSpecialScope('single');
        setSpecialSingleEmpId(selectedIds[0]);
      } else {
        setSpecialScope('single');
        setSpecialSingleEmpId(employees[0]?.id || '');
        setSpecialMultiEmpIds([]);
      }
      setShowSpecialModal(true);
    };

    const handleSpecialSubmit = async (e) => {
      e.preventDefault();
      setError('');
      setMessage('');
      let targetIds = [];
      if (specialScope === 'all') {
        targetIds = employees.map((emp) => emp.id);
      } else if (specialScope === 'multiple') {
        targetIds = specialMultiEmpIds;
      } else if (specialSingleEmpId) {
        targetIds = [specialSingleEmpId];
      }
      if (targetIds.length === 0) {
        setError('Please select at least one employee');
        return;
      }
      setSpecialSaving(true);
      try {
        const res = await api.bulkMarkSpecialStatus({
          employeeIds: targetIds,
          startDate: specialStartDate,
          endDate: specialEndDate,
          status: specialType,
          note: specialNote,
        });
        const label =
          specialType === 'holiday'
            ? 'Holiday'
            : specialType === 'weekoff'
            ? 'Week Off'
            : 'Leave';
        setMessage(
          `Marked ${label} for ${res.employeeCount} employee(s) across ${res.dayCount} day(s) (${res.startDate} to ${res.endDate}).`
        );
        setShowSpecialModal(false);
        setSelectedIds([]);
        await loadData();
      } catch (err) {
        setError(err.message);
      } finally {
        setSpecialSaving(false);
      }
    };

    const onLeaveCount = employees.filter(
      (e) => e.on_leave_today || e.today_status === 'leave'
    ).length;
    const halfDayCount = employees.filter((e) => e.today_status === 'half_day').length;
    const unmarkedCount = employees.filter(
      (e) => !e.today_status && !e.on_leave_today
    ).length;
    const pct = (n) => (totalCount > 0 ? `${((n / totalCount) * 100).toFixed(1)}%` : '0.0%');

    const departments = Array.from(new Set(employees.map((e) => e.department).filter(Boolean)));
    const shifts = Array.from(new Set(employees.map((e) => e.shift_name).filter(Boolean)));

    const q = search.trim().toLowerCase();
    const filtered = employees.filter((e) => {
      const matchesSearch =
        !q ||
        (e.employee_code || '').toLowerCase().includes(q) ||
        (e.name || '').toLowerCase().includes(q) ||
        (e.department || '').toLowerCase().includes(q) ||
        (e.designation || '').toLowerCase().includes(q) ||
        (e.email || '').toLowerCase().includes(q);
      if (!matchesSearch) return false;
      if (deptFilter !== 'all' && e.department !== deptFilter) return false;
      if (shiftFilter !== 'all' && e.shift_name !== shiftFilter) return false;
      if (filterGatePassOnly && !e.today_gate_pass_out) return false;

      if (statusFilter === 'present' && e.today_status !== 'present') return false;
      if (statusFilter === 'absent' && e.today_status !== 'absent') return false;
      if (statusFilter === 'half_day' && e.today_status !== 'half_day') return false;
      if (statusFilter === 'late' && !(e.today_late_minutes > 0)) return false;
      if (statusFilter === 'on_leave' && !e.on_leave_today) return false;
      if (statusFilter === 'unmarked' && (e.today_status || e.on_leave_today)) return false;
      return true;
    });

    const pageSlice = filtered.slice((hrPage - 1) * hrPageSize, hrPage * hrPageSize);
    const allPageSelected =
      pageSlice.length > 0 && pageSlice.every((e) => selectedIds.includes(e.id));

    const toggleSelectAllPage = () => {
      if (allPageSelected) {
        setSelectedIds((prev) => prev.filter((id) => !pageSlice.some((e) => e.id === id)));
      } else {
        setSelectedIds((prev) => Array.from(new Set([...prev, ...pageSlice.map((e) => e.id)])));
      }
    };

    const toggleSelectOne = (id) => {
      setSelectedIds((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      );
    };

    const bulkTargets =
      selectedIds.length > 0 ? employees.filter((e) => selectedIds.includes(e.id)) : filtered;

    const handleCodeLookup = (e) => {
      e.preventDefault();
      const trimmed = search.trim();
      if (!trimmed) return;
      const exactCodeMatch = employees.find(
        (emp) => (emp.employee_code || '').toLowerCase() === trimmed.toLowerCase()
      );
      setSelectedEmployeeIdOrCode(exactCodeMatch ? exactCodeMatch.id : trimmed);
    };

    const resetFilters = () => {
      setSearch('');
      setDeptFilter('all');
      setShiftFilter('all');
      setStatusFilter('all');
    };

    const handleExportExcel = async () => {
      try {
        await api.downloadExportCsv(selectedDate.slice(0, 7), deptFilter);
      } catch (err) {
        setError(err.message);
      }
    };

    const handleExportPdf = async () => {
      try {
        const month = selectedDate.slice(0, 7);
        const report = await api.getMonthlyHRReport(month, deptFilter);
        const dayCols = (report.dayMeta || report.dayHeaders.map((d) => ({ day: d, weekday: '' }))).map(
          (meta) => (meta.weekday ? `${meta.day}` : String(meta.day))
        );
        const columns = ['Code', 'Name', 'Dept', ...dayCols, 'Work', 'Abs', 'OT'];
        const firstDayCol = 3;
        const statusColumns = dayCols.map((_, idx) => firstDayCol + idx);
        const rows = (report.rows || []).map((r) => [
          r.employee_code || '',
          r.name || '',
          r.department || '',
          ...(r.days || []),
          r.workingDays ?? 0,
          r.absentDays ?? 0,
          r.otHours ?? 0,
        ]);
        await exportPdfTable({
          title: `HRAMS Monthly Attendance (${report.month})`,
          subtitle: `Department: ${deptFilter === 'all' ? 'All Departments' : deptFilter} · P=Present, HD=Half Day, A=Absent, L=Leave, H=Holiday, W=Week Off`,
          columns,
          rows,
          statusColumns,
          filename: `attendance-${report.month}${deptFilter !== 'all' ? `-${deptFilter}` : ''}.pdf`,
        });
      } catch (err) {
        setError(err.message);
      }
    };

    const normalizeExcelDate = (val) => {
      if (!val && val !== 0) return '';
      if (typeof val === 'number') {
        const utcDays = Math.floor(val - 25569);
        const d = new Date(utcDays * 86400 * 1000);
        return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
      }
      const s = String(val).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
      const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
      if (dmy) {
        return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
      }
      return s.slice(0, 10);
    };

    const normalizeExcelTime = (val) => {
      if (val === undefined || val === null || val === '') return '';
      if (typeof val === 'number') {
        const totalMins = Math.round(val * 24 * 60);
        const hh = Math.floor(totalMins / 60) % 24;
        const mm = totalMins % 60;
        return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      }
      const s = String(val).trim();
      const m = /^(\d{1,2}):(\d{2})/.exec(s);
      return m ? `${m[1].padStart(2, '0')}:${m[2]}` : s.slice(0, 5);
    };

    const handleAttendanceFileChange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      setImportErr('');
      setImportFileName(file.name);
      try {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const raw = XLSX.utils.sheet_to_json(ws, { defval: '' });
        const parsed = raw
          .map((r) => {
            const get = (keys) => {
              for (const k of Object.keys(r)) {
                const norm = k.toLowerCase().replace(/[^a-z0-9]/g, '');
                if (keys.includes(norm)) return r[k];
              }
              return '';
            };
            return {
              employeeCode: String(get(['employeecode', 'empcode', 'code', 'id', 'empid']) || '').trim(),
              email: String(get(['email', 'empemail']) || '').trim(),
              date: normalizeExcelDate(get(['date', 'attendancedate'])),
              status: String(get(['status', 'attendancestatus']) || 'present').trim(),
              entryTime: normalizeExcelTime(get(['entrytime', 'punchin', 'in', 'checkin'])),
              exitTime: normalizeExcelTime(get(['exittime', 'punchout', 'out', 'checkout'])),
              gatePassOut: normalizeExcelTime(get(['gatepassout', 'gpout'])),
              gatePassIn: normalizeExcelTime(get(['gatepassin', 'gpin'])),
              gatePassReason: String(get(['gatepassreason', 'gpreason']) || '').trim(),
              overtimeFrom: normalizeExcelTime(get(['overtimefrom', 'otfrom'])),
              overtimeTo: normalizeExcelTime(get(['overtimeto', 'otto'])),
              note: String(get(['note', 'remarks']) || '').trim(),
            };
          })
          .filter((r) => (r.employeeCode || r.email) && r.date);
        if (parsed.length === 0) {
          setImportErr(
            'No valid attendance rows found. Check column headers (employeeCode, date, status, entryTime, exitTime).'
          );
        }
        setImportRows(parsed);
      } catch (err) {
        setImportErr(err.message || 'Failed to parse file');
        setImportRows([]);
      }
    };

    const handleDownloadAttendanceTemplate = async () => {
      const sample = [
        'employeeCode,date,status,entryTime,exitTime,gatePassOut,gatePassIn,gatePassReason,overtimeFrom,overtimeTo,note',
        `YY-101,${selectedDate},present,09:00,17:30,,,,,,On time`,
        `YY-102,${selectedDate},half_day,09:15,13:30,,,,,,Half day`,
        `YY-103,${selectedDate},absent,,,,,,,,Absent`,
      ].join('\r\n');
      const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
      await shareOrDownloadFile(blob, 'attendance-import-template.csv', 'Attendance Import Template');
    };

    const handleConfirmImportAttendance = async () => {
      if (importRows.length === 0 || importingAtt) return;
      setImportingAtt(true);
      setImportErr('');
      setMessage('');
      try {
        const res = await api.importAttendanceRows(importRows);
        setMessage(
          `Attendance import complete: ${res.imported} imported, ${res.skipped} skipped.${
            res.errors?.length ? ` (${res.errors[0]})` : ''
          }`
        );
        setShowImportModal(false);
        setImportRows([]);
        setImportFileName('');
        await loadData();
      } catch (err) {
        setImportErr(err.message || 'Import failed');
      } finally {
        setImportingAtt(false);
      }
    };

    return (
      <div className="space-y-5">
        {/* Header Row */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              {filterGatePassOnly ? 'Gate Passes' : 'Manage Employee Attendance'}
            </h2>
            <p className="text-sm text-slate-500">
              HR access: fill or review entry/exit, gate pass &amp; monthly late minutes
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <button
              type="button"
              onClick={openSpecialModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-semibold shadow-sm transition"
            >
              <CalendarCheck className="w-4 h-4 text-amber-600" />
              Mark Holiday / Off
            </button>
            <button
              type="button"
              onClick={() => {
                setImportErr('');
                setShowImportModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition"
            >
              <Upload className="w-4 h-4" />
              Import Excel/CSV
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-emerald-50 hover:border-emerald-200 text-slate-700 hover:text-emerald-800 text-xs font-semibold shadow-sm transition"
              title="Export color-coded Excel (.xlsx)"
            >
              <Download className="w-4 h-4 text-emerald-600" />
              Export Excel
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-indigo-50 hover:border-indigo-200 text-slate-700 hover:text-indigo-800 text-xs font-semibold shadow-sm transition"
              title="Export color-coded PDF (.pdf)"
            >
              <FileText className="w-4 h-4 text-indigo-600" />
              Export PDF
            </button>
          </div>
        </div>

        {/* Company Attendance Policy Strip (Rules 5–11) */}
        <div className="bg-indigo-50/70 border border-indigo-200/80 rounded-2xl px-4 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-indigo-950">
          <span className="inline-flex items-center gap-1.5 font-bold text-indigo-700 uppercase tracking-wide">
            <Shield className="w-3.5 h-3.5" />
            Policy (5–11):
          </span>
          <span>
            <strong>GP:</strong> 2h/day · 3h/mo (&gt;2h = HD)
          </span>
          <span>
            <strong>Duty &lt;4h:</strong> Absent
          </span>
          <span>
            <strong>Late:</strong> &gt;10m counted · &gt;30m/mo → 3rd late = HD
          </span>
          <span>
            <strong>Week Off / Holiday:</strong> Paid
          </span>
          <span>
            <strong>Bonus:</strong> +1d extra pay (0 leave / adj)
          </span>
          <span>
            <strong>Staff:</strong> 09:00–17:30 (No OT) · <strong>Worker:</strong> 08:00–18:00 (OT after 6 PM, full hrs)
          </span>
        </div>

        {/* 6 KPI Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
            <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500">Total Employees</p>
              <p className="text-lg font-bold text-slate-900">{totalCount}</p>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
            <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500">Present</p>
              <p className="text-lg font-bold text-slate-900">
                {presentCount}{' '}
                <span className="text-[11px] font-semibold text-emerald-600">
                  ({pct(presentCount)})
                </span>
              </p>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
            <div className="p-2 rounded-xl bg-rose-50 text-rose-600">
              <XCircle className="w-4 h-4" />
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500">Absent</p>
              <p className="text-lg font-bold text-slate-900">
                {absentCount}{' '}
                <span className="text-[11px] font-semibold text-rose-600">
                  ({pct(absentCount)})
                </span>
              </p>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
            <div className="p-2 rounded-xl bg-amber-50 text-amber-600">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500">Late</p>
              <p className="text-lg font-bold text-slate-900">
                {lateCount}{' '}
                <span className="text-[11px] font-semibold text-amber-600">
                  ({pct(lateCount)})
                </span>
              </p>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
            <div className="p-2 rounded-xl bg-sky-50 text-sky-600">
              <CalendarCheck className="w-4 h-4" />
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500">On Leave</p>
              <p className="text-lg font-bold text-slate-900">
                {onLeaveCount}{' '}
                <span className="text-[11px] font-semibold text-sky-600">
                  ({pct(onLeaveCount)})
                </span>
              </p>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
            <div className="p-2 rounded-xl bg-purple-50 text-purple-600">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500">Half Day</p>
              <p className="text-lg font-bold text-slate-900">
                {halfDayCount}{' '}
                <span className="text-[11px] font-semibold text-purple-600">
                  ({pct(halfDayCount)})
                </span>
              </p>
            </div>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-sm grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setHrPage(1);
              }}
              placeholder="Search by name, code (YY-101), department..."
              className="w-full pl-9 pr-8 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setHrPage(1);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                title="Clear search"
              >
                ×
              </button>
            )}
          </div>
          <div className="md:col-span-2">
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">All Departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              value={shiftFilter}
              onChange={(e) => setShiftFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">All Shifts</option>
              {shifts.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">All Status</option>
              <option value="present">Present</option>
              <option value="absent">Absent</option>
              <option value="late">Late</option>
              <option value="on_leave">On Leave</option>
              <option value="half_day">Half Day</option>
              <option value="unmarked">Unmarked</option>
            </select>
          </div>
          <div className="md:col-span-1">
            <button
              type="button"
              onClick={resetFilters}
              className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition"
              title="Reset filters"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>

        {/* Status Pill Tabs + Bulk Actions */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'all', label: `All Employees (${totalCount})`, dot: null },
              { id: 'unmarked', label: `Not Marked (${unmarkedCount})`, dot: 'bg-slate-400' },
              { id: 'present', label: `Present (${presentCount})`, dot: 'bg-emerald-500' },
              { id: 'absent', label: `Absent (${absentCount})`, dot: 'bg-rose-500' },
              { id: 'late', label: `Late (${lateCount})`, dot: 'bg-amber-500' },
              { id: 'on_leave', label: `On Leave (${onLeaveCount})`, dot: 'bg-sky-500' },
              { id: 'half_day', label: `Half Day (${halfDayCount})`, dot: 'bg-purple-500' },
            ].map((pill) => {
              const active = statusFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setStatusFilter(pill.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                    active
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {pill.dot && (
                    <span
                      className={`w-2 h-2 rounded-full ${active ? 'bg-white' : pill.dot}`}
                    />
                  )}
                  {pill.label}
                </button>
              );
            })}
          </div>

          <div className="flex gap-2">
            <button
              onClick={() => handleBulkMark('present', bulkTargets)}
              disabled={
                savingId === 'bulk' || getSafeBulkTargets('present', bulkTargets).length === 0
              }
              title={
                getSafeBulkTargets('present', bulkTargets).length === 0
                  ? 'All selected/filtered employees are already marked Present or on leave'
                  : 'Mark eligible unmarked/absent employees as Present'
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Check className="w-3.5 h-3.5" />
              {selectedIds.length > 0
                ? `Mark Selected Present (${getSafeBulkTargets('present', bulkTargets).length})`
                : `Mark Unmarked Present (${getSafeBulkTargets('present', bulkTargets).length})`}
            </button>
            <button
              onClick={() => handleBulkMark('absent', bulkTargets)}
              disabled={savingId === 'bulk' || bulkTargets.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold transition disabled:opacity-50"
            >
              <X className="w-3.5 h-3.5" />
              {selectedIds.length > 0
                ? `Mark Selected Absent (${selectedIds.length})`
                : 'Mark All Absent'}
            </button>
          </div>
        </div>

        {message && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
            {message}
          </div>
        )}
        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
            {error}
          </div>
        )}

        {/* Employee Attendance List Table */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">Employee Attendance List</h3>
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <span>
                Showing{' '}
                {filtered.length === 0
                  ? 0
                  : `${(hrPage - 1) * hrPageSize + 1}–${Math.min(
                      hrPage * hrPageSize,
                      filtered.length
                    )}`}{' '}
                of {filtered.length}
              </span>
              <select
                value={hrPageSize}
                onChange={(e) => setHrPageSize(Number(e.target.value))}
                className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700"
              >
                <option value={10}>10 per page</option>
                <option value={20}>20 per page</option>
                <option value={50}>50 per page</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">Loading employees...</div>
          ) : filtered.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No employees match your filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-4 w-10">
                      <input
                        type="checkbox"
                        checked={allPageSelected}
                        onChange={toggleSelectAllPage}
                        className="rounded border-slate-300"
                      />
                    </th>
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Department</th>
                    <th className="py-3 px-4">Attendance Details</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {pageSlice.map((emp, idx) => {
                    const overLimit = emp.monthly_late_minutes > 30;
                    const isEditing = editingEmpId === emp.id;
                    const deptBadgeClass =
                      DEPT_COLORS[(emp.department || '').length % DEPT_COLORS.length];

                    return (
                      <Fragment key={emp.id}>
                        <tr className="hover:bg-slate-50/60 transition">
                          <td className="py-3.5 px-4">
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(emp.id)}
                              onChange={() => toggleSelectOne(emp.id)}
                              className="rounded border-slate-300"
                            />
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => setSelectedEmployeeIdOrCode(emp.id)}
                                title={`Open ${emp.name} details`}
                                className="w-9 h-9 rounded-full bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center shrink-0 hover:bg-indigo-200 cursor-pointer transition"
                              >
                                {emp.name.charAt(0)}
                              </button>
                              <div>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedEmployeeIdOrCode(emp.id)}
                                    title={`Open ${emp.name} details`}
                                    className="font-bold text-slate-900 hover:text-indigo-700 hover:underline cursor-pointer text-left"
                                  >
                                    {emp.name}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedEmployeeIdOrCode(emp.id)}
                                    title={`Open ${emp.name} details`}
                                    className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold hover:bg-indigo-100 hover:underline cursor-pointer"
                                  >
                                    {emp.employee_code || 'N/A'}
                                  </button>
                                  {(emp.is_team_leader || /\b(team\s*lead(er)?|tl)\b/i.test(emp.designation || '')) && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 font-bold">
                                      ★ TL
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-500">
                                  {emp.designation || emp.shift_name || 'Employee'}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span
                              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${deptBadgeClass}`}
                            >
                              {emp.department || 'General'}
                            </span>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="space-y-1 text-[11px] text-slate-600">
                              <div className="flex items-center gap-3 flex-wrap">
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-slate-400" />
                                  In: <strong>{emp.today_entry_time || '—'}</strong>
                                </span>
                                <span>
                                  Out: <strong>{emp.today_exit_time || '—'}</strong>
                                </span>
                                <span>
                                  Work: <strong>{formatDuration(emp.today_worked_minutes)}</strong>
                                </span>
                              </div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span
                                  className={`px-2 py-0.5 rounded-full font-semibold ${
                                    overLimit
                                      ? 'bg-rose-100 text-rose-700'
                                      : emp.monthly_late_minutes > 0
                                      ? 'bg-amber-100 text-amber-700'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  Month Late: {emp.monthly_late_minutes}/30m
                                  {emp.monthly_late_count > 0 ? ` (${emp.monthly_late_count}×)` : ''}
                                </span>
                                {emp.monthly_late_half_days > 0 && (
                                  <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold">
                                    Rule 11: -{emp.monthly_late_half_days * 0.5}d (HD)
                                  </span>
                                )}
                                {emp.monthly_gate_pass_minutes > 0 && (
                                  <span
                                    className={`px-2 py-0.5 rounded-full font-semibold ${
                                      emp.monthly_gate_pass_exceeded
                                        ? 'bg-rose-100 text-rose-700'
                                        : 'bg-indigo-50 text-indigo-700'
                                    }`}
                                  >
                                    GP Month: {(emp.monthly_gate_pass_minutes / 60).toFixed(1)}/3h
                                  </span>
                                )}
                                {emp.today_gate_pass_minutes > 120 && (
                                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">
                                    GP &gt;2h → HD
                                  </span>
                                )}
                                {emp.today_worked_minutes != null &&
                                  emp.today_worked_minutes > 0 &&
                                  emp.today_worked_minutes < 240 &&
                                  !emp.today_gate_pass_out && (
                                    <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold">
                                      Duty &lt;4h → Absent
                                    </span>
                                  )}
                                {emp.today_gate_pass_out && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">
                                    <DoorOpen className="w-3 h-3" />
                                    Gate Pass: {emp.today_gate_pass_out}–
                                    {emp.today_gate_pass_in || '—'} ({emp.today_gate_pass_reason})
                                  </span>
                                )}
                                {emp.today_marked_by_role && (
                                  <span className="inline-flex items-center gap-1 text-slate-400">
                                    <Shield className="w-3 h-3" />
                                    By {emp.today_marked_by_role.toUpperCase()}
                                  </span>
                                )}
                                {(emp.guard_entry_time || emp.guard_exit_time || emp.guard_gate_pass_out) && (() => {
                                  const inMatch =
                                    !emp.guard_entry_time ||
                                    emp.guard_entry_time === emp.today_entry_time;
                                  const outMatch =
                                    !emp.guard_exit_time ||
                                    emp.guard_exit_time === emp.today_exit_time;
                                  const matched = inMatch && outMatch;
                                  return (
                                    <span
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${
                                        matched
                                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                          : 'bg-amber-50 text-amber-800 border border-amber-300'
                                      }`}
                                      title="Security Guard Sheet (visible only to HR)"
                                    >
                                      <Shield className="w-3 h-3" />
                                      Guard: {emp.guard_entry_time || '—'}–{emp.guard_exit_time || '—'}
                                      {emp.guard_gate_pass_out
                                        ? ` · GP ${emp.guard_gate_pass_out}–${emp.guard_gate_pass_in || '—'}`
                                        : ''}
                                      <span>{matched ? ' ✓ Match' : ' ⚠ Diff'}</span>
                                    </span>
                                  );
                                })()}
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {emp.on_leave_today || emp.today_status === 'leave' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-sky-100 text-sky-700">
                                Leave
                              </span>
                            ) : emp.today_status === 'holiday' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-indigo-100 text-indigo-700">
                                Holiday
                              </span>
                            ) : emp.today_status === 'weekoff' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800">
                                Week Off
                              </span>
                            ) : emp.today_late_minutes > 0 && emp.today_status === 'present' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800">
                                Late (+{emp.today_late_minutes}m)
                              </span>
                            ) : emp.today_status === 'present' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700">
                                Present
                              </span>
                            ) : emp.today_status === 'half_day' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-purple-100 text-purple-700">
                                Half Day
                              </span>
                            ) : emp.today_status === 'absent' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-700">
                                Absent
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-500">
                                Unmarked
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                onClick={() => setSelectedEmployeeIdOrCode(emp.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100 transition"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Details
                              </button>
                              <button
                                onClick={() => openHREditor(emp)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition ${
                                  isEditing
                                    ? 'bg-slate-800 text-white border-slate-800'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                <Clock className="w-3.5 h-3.5" />
                                {isEditing ? 'Close' : 'Fill Times'}
                              </button>
                              <button
                                onClick={() => handleHRMark(emp.id, 'present')}
                                disabled={savingId === emp.id || emp.today_status === 'present'}
                                title={
                                  emp.today_status === 'present'
                                    ? 'Already marked Present — use Fill Times to edit times'
                                    : 'Mark Present'
                                }
                                className={`p-1.5 rounded-lg border transition ${
                                  emp.today_status === 'present'
                                    ? 'bg-emerald-600 text-white border-emerald-600 opacity-75 cursor-not-allowed'
                                    : 'bg-white text-slate-500 border-slate-200 hover:text-emerald-700 hover:border-emerald-300'
                                }`}
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleHRMark(emp.id, 'absent')}
                                disabled={savingId === emp.id}
                                title="Mark Absent"
                                className={`p-1.5 rounded-lg border transition ${
                                  emp.today_status === 'absent'
                                    ? 'bg-rose-600 text-white border-rose-600'
                                    : 'bg-white text-slate-500 border-slate-200 hover:text-rose-700 hover:border-rose-300'
                                }`}
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>

                        {isEditing && (
                          <tr className="bg-slate-50/80">
                            <td colSpan={6} className="p-4">
                              <form
                                onSubmit={(e) => handleHRSaveDetails(e, emp.id)}
                                className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
                              >
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      Entry Time (Morning 09:00 AM)
                                    </label>
                                    <input
                                      type="time"
                                      value={hrForm.entryTime}
                                      onChange={(e) =>
                                        setHrForm({ ...hrForm, entryTime: e.target.value })
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      Exit Time (Office End 05:30 PM)
                                    </label>
                                    <input
                                      type="time"
                                      value={hrForm.exitTime}
                                      onChange={(e) =>
                                        setHrForm({ ...hrForm, exitTime: e.target.value })
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                                    />
                                  </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      Gate Pass Out
                                    </label>
                                    <input
                                      type="time"
                                      value={hrForm.gatePassOut}
                                      onChange={(e) =>
                                        setHrForm({ ...hrForm, gatePassOut: e.target.value })
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      Gate Pass In
                                    </label>
                                    <input
                                      type="time"
                                      value={hrForm.gatePassIn}
                                      onChange={(e) =>
                                        setHrForm({ ...hrForm, gatePassIn: e.target.value })
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      Gate Pass Reason
                                    </label>
                                    <input
                                      type="text"
                                      value={hrForm.gatePassReason}
                                      onChange={(e) =>
                                        setHrForm({ ...hrForm, gatePassReason: e.target.value })
                                      }
                                      placeholder="Bank / personal work..."
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      Approved By (Personal Name)
                                    </label>
                                    <input
                                      type="text"
                                      value={hrForm.gatePassApprovedBy}
                                      onChange={(e) =>
                                        setHrForm({ ...hrForm, gatePassApprovedBy: e.target.value })
                                      }
                                      placeholder="Approver name..."
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                                    />
                                  </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      Override Status
                                    </label>
                                    <select
                                      value={hrForm.status}
                                      onChange={(e) =>
                                        setHrForm({ ...hrForm, status: e.target.value })
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                                    >
                                      <option value="present">Present (Full Day)</option>
                                      <option value="half_day">Half Day</option>
                                      <option value="absent">Absent</option>
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      HR Reason / Note
                                    </label>
                                    <input
                                      type="text"
                                      value={hrForm.note}
                                      onChange={(e) => setHrForm({ ...hrForm, note: e.target.value })}
                                      placeholder="Valid reason if overriding..."
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                                    />
                                  </div>
                                  <div className="flex justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setEditingEmpId(null)}
                                      className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="submit"
                                      disabled={savingId === emp.id}
                                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition disabled:opacity-60"
                                    >
                                      {savingId === emp.id ? 'Saving...' : 'Save Record'}
                                    </button>
                                  </div>
                                </div>
                              </form>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <Pagination
            currentPage={hrPage}
            totalItems={filtered.length}
            pageSize={hrPageSize}
            onPageChange={setHrPage}
          />
        </div>

        {/* Manual Holiday / Week Off / Leave Modal */}
        {showSpecialModal && (() => {
          const sq = specialSearch.trim().toLowerCase();
          const modalEmps = employees.filter(
            (e) =>
              !sq ||
              (e.name || '').toLowerCase().includes(sq) ||
              (e.employee_code || '').toLowerCase().includes(sq) ||
              (e.department || '').toLowerCase().includes(sq)
          );
          const toggleMulti = (id) => {
            setSpecialMultiEmpIds((prev) =>
              prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
            );
          };
          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4">
              <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Mark Holiday / Week Off / Leave
                    </h3>
                    <p className="text-xs text-slate-500">
                      Manually update status for single, multiple, or all employees
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSpecialModal(false)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handleSpecialSubmit} className="p-5 space-y-4">
                  {/* Status Type */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Mark As
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { id: 'holiday', label: 'Holiday', code: 'H', active: 'bg-indigo-600 text-white border-indigo-600' },
                        { id: 'weekoff', label: 'Week Off', code: 'W', active: 'bg-amber-500 text-white border-amber-500' },
                        { id: 'leave', label: 'Leave', code: 'L', active: 'bg-sky-600 text-white border-sky-600' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSpecialType(opt.id)}
                          className={`py-2.5 px-3 rounded-xl border text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
                            specialType === opt.id
                              ? `${opt.active} shadow-sm`
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span>{opt.label}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              specialType === opt.id
                                ? 'bg-white/25 text-white'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {opt.code}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Date Range */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        From Date
                      </label>
                      <input
                        type="date"
                        required
                        value={specialStartDate}
                        onChange={(e) => {
                          const v = e.target.value;
                          setSpecialStartDate(v);
                          if (v > specialEndDate) setSpecialEndDate(v);
                        }}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        To Date
                      </label>
                      <input
                        type="date"
                        required
                        min={specialStartDate}
                        value={specialEndDate}
                        onChange={(e) => setSpecialEndDate(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>

                  {/* Employee Scope */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Employees
                    </label>
                    <div className="grid grid-cols-3 gap-2 mb-2.5">
                      {[
                        { id: 'single', label: 'Single' },
                        { id: 'multiple', label: `Multiple (${specialMultiEmpIds.length})` },
                        { id: 'all', label: `All (${employees.length})` },
                      ].map((sc) => (
                        <button
                          key={sc.id}
                          type="button"
                          onClick={() => setSpecialScope(sc.id)}
                          className={`py-1.5 px-2.5 rounded-lg border text-xs font-semibold transition ${
                            specialScope === sc.id
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {sc.label}
                        </button>
                      ))}
                    </div>

                    {specialScope === 'single' && (
                      <select
                        value={specialSingleEmpId}
                        onChange={(e) => setSpecialSingleEmpId(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        <option value="">Select Employee</option>
                        {employees.map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.employee_code ? `${e.employee_code} - ` : ''}
                            {e.name} ({e.department || 'General'})
                          </option>
                        ))}
                      </select>
                    )}

                    {specialScope === 'multiple' && (
                      <div className="border border-slate-200 rounded-xl overflow-hidden">
                        <div className="flex items-center gap-2 p-2 bg-slate-50 border-b border-slate-200">
                          <input
                            type="text"
                            placeholder="Search name, code, dept..."
                            value={specialSearch}
                            onChange={(e) => setSpecialSearch(e.target.value)}
                            className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500"
                          />
                          <button
                            type="button"
                            onClick={() => setSpecialMultiEmpIds(modalEmps.map((e) => e.id))}
                            className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 whitespace-nowrap"
                          >
                            Select All
                          </button>
                          <button
                            type="button"
                            onClick={() => setSpecialMultiEmpIds([])}
                            className="text-[11px] font-semibold text-slate-500 hover:text-slate-700 whitespace-nowrap"
                          >
                            Clear
                          </button>
                        </div>
                        <div className="max-h-40 overflow-y-auto divide-y divide-slate-100">
                          {modalEmps.map((e) => (
                            <label
                              key={e.id}
                              className="flex items-center gap-2.5 px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={specialMultiEmpIds.includes(e.id)}
                                onChange={() => toggleMulti(e.id)}
                                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                              />
                              <span className="font-semibold text-slate-800">{e.name}</span>
                              {e.employee_code && (
                                <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold">
                                  {e.employee_code}
                                </span>
                              )}
                              <span className="ml-auto text-[10px] text-slate-500">
                                {e.department || 'General'}
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                    )}

                    {specialScope === 'all' && (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 font-medium">
                        This will apply to all <strong>{employees.length}</strong> employees from{' '}
                        <strong>{specialStartDate}</strong> to <strong>{specialEndDate}</strong>.
                      </div>
                    )}
                  </div>

                  {/* Optional Note */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Note / Reason (optional)
                    </label>
                    <input
                      type="text"
                      value={specialNote}
                      onChange={(e) => setSpecialNote(e.target.value)}
                      placeholder="e.g. Festival Holiday, Weekly Off, Casual Leave..."
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  {/* Actions */}
                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setShowSpecialModal(false)}
                      className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={specialSaving}
                      className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition disabled:opacity-50"
                    >
                      {specialSaving ? 'Updating...' : 'Update'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          );
        })()}

        {/* Bulk Attendance Import Modal (.csv / .xlsx) */}
        {showImportModal && (
          <div
            className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setShowImportModal(false)}
          >
            <div
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Import Attendance (.csv / .xlsx)</h3>
                  <p className="text-xs text-slate-500">
                    Upload attendance records for multiple employees and multiple dates at once.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <div className="text-xs text-slate-600">
                    Required columns: <strong>employeeCode</strong>, <strong>date</strong> (YYYY-MM-DD),{' '}
                    <strong>status</strong> (present / half_day / absent / holiday / weekoff / leave)
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadAttendanceTemplate}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Sample CSV
                  </button>
                </div>

                <div>
                  <input
                    type="file"
                    accept=".csv,.xlsx,.xls"
                    onChange={handleAttendanceFileChange}
                    className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100"
                  />
                  {importFileName && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      Selected: <strong>{importFileName}</strong> ({importRows.length} rows parsed)
                    </p>
                  )}
                </div>

                {importErr && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                    {importErr}
                  </div>
                )}

                {importRows.length > 0 && (
                  <div className="border border-slate-200 rounded-xl overflow-hidden max-h-56 overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 sticky top-0">
                        <tr>
                          <th className="py-2 px-3">Code</th>
                          <th className="py-2 px-3">Date</th>
                          <th className="py-2 px-3">Status</th>
                          <th className="py-2 px-3">Punch In</th>
                          <th className="py-2 px-3">Punch Out</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {importRows.slice(0, 15).map((r, idx) => (
                          <tr key={idx}>
                            <td className="py-1.5 px-3 font-semibold">{r.employeeCode || r.email}</td>
                            <td className="py-1.5 px-3">{r.date}</td>
                            <td className="py-1.5 px-3 capitalize">{r.status}</td>
                            <td className="py-1.5 px-3">{r.entryTime || '—'}</td>
                            <td className="py-1.5 px-3">{r.exitTime || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={importRows.length === 0 || importingAtt}
                  onClick={handleConfirmImportAttendance}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {importingAtt ? 'Importing...' : `Import ${importRows.length} Records`}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Employee View
  const today = todayISO();
  const todayRecord = records.find((r) => r.date === today);
  const lockedAbsentByHR =
    todayRecord?.marked_by_role === 'hr' && todayRecord?.status === 'absent';

  const previewEntryMins = parseTimeToMins(entryTime);
  const previewExitMins = parseTimeToMins(exitTime);
  const previewLate = previewEntryMins !== null ? Math.max(previewEntryMins - 540, 0) : 0;
  const previewWorked =
    previewEntryMins !== null && previewExitMins !== null && previewExitMins > previewEntryMins
      ? previewExitMins - previewEntryMins
      : null;

  const lateUsed = monthlyLateSummary?.used ?? 0;
  const lateLimit = monthlyLateSummary?.limit ?? 30;
  const latePct = Math.min(Math.round((lateUsed / lateLimit) * 100), 100);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">
          {filterGatePassOnly ? 'My Gate Passes' : 'My Attendance'}
        </h2>
        <p className="text-sm text-slate-500">
          {filterGatePassOnly
            ? 'Log Gate Pass Out, Gate Pass In, Reason, and Approver for stepping out during office hours.'
            : 'Morning Entry (09:00 AM) → Exit Time (05:30 PM) · > 4h & < 8h 30m = Half Day · < 4h (no gate pass) = Absent'}
        </p>
      </div>

      {/* Monthly Late Allowance Card */}
      {monthlyLateSummary && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-slate-700">
              Monthly Late Allowance ({monthlyLateSummary.month})
            </span>
            <span className={monthlyLateSummary.exceeded > 0 ? 'text-rose-600' : 'text-slate-700'}>
              {lateUsed} / {lateLimit} min used (
              {monthlyLateSummary.exceeded > 0
                ? `${monthlyLateSummary.exceeded} min over limit`
                : `${monthlyLateSummary.remaining} min remaining`}
              )
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                monthlyLateSummary.exceeded > 0
                  ? 'bg-rose-500'
                  : lateUsed >= 20
                  ? 'bg-amber-500'
                  : 'bg-emerald-500'
              }`}
              style={{ width: `${latePct}%` }}
            />
          </div>
        </div>
      )}

      {/* Employee Monthly & Overall Attendance Summary Card */}
      {!filterGatePassOnly && (() => {
        const allRecs = records || [];
        const ovPresent = allRecs.filter((r) => r.status === 'present').length;
        const ovHalf = allRecs.filter((r) => r.status === 'half_day').length;
        const ovAbsent = allRecs.filter((r) => r.status === 'absent').length;
        const ovRate =
          allRecs.length > 0
            ? Math.round(((ovPresent + ovHalf * 0.5) / allRecs.length) * 100)
            : 0;

        const mRecs = allRecs.filter((r) => String(r.date || '').slice(0, 7) === calendarMonth);
        const mPresent = mRecs.filter((r) => r.status === 'present').length;
        const mHalf = mRecs.filter((r) => r.status === 'half_day').length;
        const mAbsent = mRecs.filter((r) => r.status === 'absent').length;
        const mRate =
          mRecs.length > 0
            ? Math.round(((mPresent + mHalf * 0.5) / mRecs.length) * 100)
            : 0;

        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-700">Monthly Attendance</span>
                  <input
                    type="month"
                    value={calendarMonth}
                    onChange={(e) => setCalendarMonth(e.target.value)}
                    className="px-2 py-0.5 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-700 bg-slate-50"
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  {mPresent} Full · {mHalf} Half · {mAbsent} Absent ({mRecs.length} days)
                </p>
              </div>
              <span className="text-2xl font-bold text-indigo-600">{mRate}%</span>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-slate-700">Overall Attendance</p>
                <p className="text-[11px] text-slate-500 mt-1">
                  {ovPresent} Full · {ovHalf} Half · {ovAbsent} Absent ({allRecs.length} days)
                </p>
              </div>
              <span className="text-2xl font-bold text-emerald-600">{ovRate}%</span>
            </div>
          </div>
        );
      })()}

      {/* Employee Check-In / Gate Pass / Exit Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
              Today ({today})
            </span>
            {todayRecord && (
              <span
                className={`text-xs px-2.5 py-0.5 rounded-full font-semibold ${
                  todayRecord.status === 'present'
                    ? 'bg-emerald-100 text-emerald-700'
                    : todayRecord.status === 'half_day'
                    ? 'bg-amber-100 text-amber-700'
                    : 'bg-rose-100 text-rose-700'
                }`}
              >
                {todayRecord.status.replace('_', ' ').toUpperCase()}
              </span>
            )}
          </div>
          {lockedAbsentByHR && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-slate-100 text-slate-600 text-xs font-semibold">
              <Lock className="w-3.5 h-3.5" />
              Marked Absent by HR
            </div>
          )}
        </div>

        {!lockedAbsentByHR && (() => {
          const isWorker = String(user?.category || 'S').toUpperCase() === 'W';
          const nowDt = new Date(nowTick);
          const nowMins = nowDt.getHours() * 60 + nowDt.getMinutes();
          const inCutoffMins = isWorker ? 9 * 60 : 10 * 60;
          const outCutoffMins = isWorker ? 19 * 60 : 18 * 60 + 30;
          const inWindowLabel = isWorker ? '08:00 AM – 09:00 AM' : '09:00 AM – 10:00 AM';
          const outWindowLabel = isWorker ? '06:00 PM – 07:00 PM' : '05:30 PM – 06:30 PM';
          const pastInWindow = nowMins >= inCutoffMins;
          const pastOutWindow = nowMins >= outCutoffMins;
          const hasPunchedIn = Boolean(todayRecord?.entry_time);
          const hasPunchedOut = Boolean(todayRecord?.exit_time);

          if (!hasPunchedIn && pastInWindow) {
            const key = `hrams_missed_in_${user.id}_${todayISO()}`;
            if (!sessionStorage.getItem(key)) {
              sessionStorage.setItem(key, '1');
              api.reportMissedPunch('in').catch(() => {});
            }
          }
          if (hasPunchedIn && !hasPunchedOut && pastOutWindow) {
            const key = `hrams_missed_out_${user.id}_${todayISO()}`;
            if (!sessionStorage.getItem(key)) {
              sessionStorage.setItem(key, '1');
              api.reportMissedPunch('out').catch(() => {});
            }
          }

          return (
            <form onSubmit={handleEmployeeTimeSubmit} className="space-y-4">
              {/* 1. Punch In (only in My Attendance) */}
              {!filterGatePassOnly && (
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-600">
                    1. Punch In Time ({inWindowLabel} · marks Present)
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="time"
                      disabled={hasPunchedIn || pastInWindow}
                      value={hasPunchedIn ? todayRecord.entry_time : entryTime}
                      onChange={(e) => setEntryTime(e.target.value)}
                      className="w-full sm:w-64 px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                    />
                    {hasPunchedIn ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
                        <CheckCircle2 className="w-4 h-4" />
                        Punched In at {todayRecord.entry_time}
                      </span>
                    ) : !pastInWindow ? (
                      <button
                        type="button"
                        disabled={savingId === 'punch_in'}
                        onClick={handlePunchIn}
                        className="inline-flex items-center justify-center gap-2 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition disabled:opacity-60"
                      >
                        <Check className="w-4 h-4" />
                        {savingId === 'punch_in' ? 'Punching In...' : 'Punch In'}
                      </button>
                    ) : null}
                  </div>
                  {!hasPunchedIn && pastInWindow && (
                    <p className="text-[11px] font-medium text-amber-700 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      Punch In window ({inWindowLabel}) closed. HR has been notified to fill your Punch In time manually.
                    </p>
                  )}
                </div>
              )}

              {/* Gate Pass (only in Gate Passes tab) */}
              {filterGatePassOnly && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-600">
                    Gate Pass (fill when stepping out during office hours)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                        Gate Pass Out
                      </label>
                      <input
                        type="time"
                        value={gatePassOut}
                        onChange={(e) => setGatePassOut(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                        Gate Pass In
                      </label>
                      <input
                        type="time"
                        value={gatePassIn}
                        onChange={(e) => setGatePassIn(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                        Gate Pass Reason
                      </label>
                      <input
                        type="text"
                        value={gatePassReason}
                        onChange={(e) => setGatePassReason(e.target.value)}
                        placeholder="Urgent / personal work..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                        Approved By (Personal Name)
                      </label>
                      <input
                        type="text"
                        value={gatePassApprovedBy}
                        onChange={(e) => setGatePassApprovedBy(e.target.value)}
                        placeholder="Manager / HR name..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* 2. Punch Out (only in My Attendance) */}
              {!filterGatePassOnly && (
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <label className="block text-xs font-semibold text-slate-600">
                    2. Punch Out Time ({outWindowLabel})
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="time"
                      disabled={!hasPunchedIn || hasPunchedOut || pastOutWindow}
                      value={hasPunchedOut ? todayRecord.exit_time : hasPunchedIn ? exitTime : ''}
                      onChange={(e) => setExitTime(e.target.value)}
                      className="w-full sm:w-64 px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                    />
                    {hasPunchedOut ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
                        <CheckCircle2 className="w-4 h-4" />
                        Punched Out at {todayRecord.exit_time}
                      </span>
                    ) : !pastOutWindow ? (
                      <button
                        type="button"
                        disabled={!hasPunchedIn || !exitTime || savingId === 'punch_out'}
                        onClick={handlePunchOut}
                        className="inline-flex items-center justify-center gap-2 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <Check className="w-4 h-4" />
                        {savingId === 'punch_out' ? 'Punching Out...' : 'Punch Out'}
                      </button>
                    ) : null}
                  </div>
                  {!hasPunchedIn && (
                    <p className="text-[11px] font-medium text-amber-700 flex items-center gap-1">
                      <Lock className="w-3 h-3 shrink-0" />
                      Punch Out is locked until your Punch In time is recorded (HR will fill manually if missed).
                    </p>
                  )}
                  {hasPunchedIn && !hasPunchedOut && pastOutWindow && (
                    <p className="text-[11px] font-medium text-amber-700 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      Punch Out window ({outWindowLabel}) closed. HR has been notified to fill your exit time manually.
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap gap-3 text-xs">
                  {previewLate > 0 && (
                    <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                      <AlertCircle className="w-3.5 h-3.5" />
                      {previewLate} min late (marked down &amp; HR notified)
                    </span>
                  )}
                  {previewWorked !== null && (
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        previewWorked <= 240 && !gatePassOut
                          ? 'text-rose-700'
                          : previewWorked < 510
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5" />
                      Worked: {formatDuration(previewWorked)}
                      {previewWorked <= 240 && !gatePassOut
                        ? ' (< 4 hrs without gate pass → Absent)'
                        : previewWorked < 510
                          ? ' (< 8h 30m → Half Day)'
                          : ''}
                    </span>
                  )}
                </div>

                {filterGatePassOnly && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEntryTime(todayRecord?.entry_time || currentHHMM());
                        setExitTime(todayRecord?.exit_time || '');
                        setGatePassOut(todayRecord?.gate_pass_out || '');
                        setGatePassIn(todayRecord?.gate_pass_in || '');
                        setGatePassReason(todayRecord?.gate_pass_reason || '');
                        setGatePassApprovedBy(todayRecord?.gate_pass_approved_by || '');
                        setError('');
                        setMessage('');
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition"
                    >
                      <X className="w-4 h-4" />
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingId === 'self'}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition disabled:opacity-60"
                    >
                      <Check className="w-4 h-4" />
                      {savingId === 'self' ? 'Saving...' : 'Save Gate Pass'}
                    </button>
                  </div>
                )}
              </div>
            </form>
          );
        })()}
      </div>

      {message && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
          {message}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {error}
        </div>
      )}

      {/* Employee Attendance & Leave Calendar */}
      <AttendanceCalendar
        records={records}
        approvedLeaves={approvedLeaves}
        birthdays={birthdays}
        holidays={holidays}
        month={calendarMonth}
        onMonthChange={setCalendarMonth}
      />

      {/* History Table (10 per page) */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Attendance History Table</h3>
          <span className="text-xs text-slate-500">{records.length} records</span>
        </div>
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading history...</div>
        ) : records.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No attendance records yet.</div>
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
                    <th className="py-3 px-4">Marked By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {records.slice((empPage - 1) * 10, empPage * 10).map((rec) => (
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
                        {formatDuration(rec.worked_minutes)}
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
              currentPage={empPage}
              totalItems={records.length}
              pageSize={10}
              onPageChange={setEmpPage}
            />
          </>
        )}
      </div>
    </div>
  );
}
