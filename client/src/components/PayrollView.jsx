import { useEffect, useMemo, useState } from 'react';
import {
  Wallet,
  Download,
  RefreshCw,
  Search,
  Sparkles,
  Clock,
  TrendingDown,
  Banknote,
  Shield,
  Pencil,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { api } from '../api';
import { shareOrDownloadFile } from '../utils/exportFile';

function currentYM() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatINR(val) {
  const num = Number(val || 0);
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function PayrollView() {
  const [month, setMonth] = useState(currentYM());
  const [department, setDepartment] = useState('all');
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  // Modify Payroll Modal state
  const [editingRow, setEditingRow] = useState(null);
  const [editForm, setEditForm] = useState({
    baseSalary: '',
    otHours: '',
    otPay: '',
    bonusDays: '',
    bonusAmount: '',
    extraDeduction: '',
    extraAllowance: '',
    note: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);

  const loadPayroll = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getMonthlyHRReport(month, department);
      setReport(data);
    } catch (err) {
      setError(err.message || 'Failed to load payroll');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPayroll();
  }, [month, department]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (report?.rows || []).filter((r) => {
      if (category !== 'all' && String(r.category || 'S').toUpperCase() !== category) return false;
      if (!q) return true;
      return (
        String(r.name || '').toLowerCase().includes(q) ||
        String(r.employee_code || '').toLowerCase().includes(q) ||
        String(r.department || '').toLowerCase().includes(q)
      );
    });
  }, [report, category, search]);

  const departments = useMemo(() => {
    const all = (report?.rows || []).map((r) => r.department).filter(Boolean);
    return Array.from(new Set(all)).sort();
  }, [report]);

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => {
        acc.baseSalary += Number(r.salary || 0);
        acc.earnedSalary += Number(r.salaryThisMonth || 0);
        acc.otPay += Number(r.otPayThisMonth || 0);
        acc.otHours += Number(r.otHours || 0);
        acc.bonus += Number(r.attendanceExtra || 0);
        acc.bonusCount += Number(r.attendanceExtraDays || 0) > 0 ? 1 : 0;
        acc.deductions += Number(r.totalDeduction || 0);
        acc.netTotal += Number(r.totalSalary || 0);
        return acc;
      },
      {
        baseSalary: 0,
        earnedSalary: 0,
        otPay: 0,
        otHours: 0,
        bonus: 0,
        bonusCount: 0,
        deductions: 0,
        netTotal: 0,
      }
    );
  }, [rows]);

  const openEditModal = (r) => {
    const ov = r.overrideData || {};
    setEditingRow(r);
    setEditForm({
      baseSalary: ov.baseSalary ?? r.salary ?? '',
      otHours: ov.otHours ?? r.otHours ?? '',
      otPay: ov.otPay ?? '',
      bonusDays: ov.bonusDays ?? r.attendanceExtraDays ?? '',
      bonusAmount: ov.bonusAmount ?? '',
      extraDeduction: ov.extraDeduction ?? '',
      extraAllowance: ov.extraAllowance ?? '',
      note: ov.note ?? '',
    });
  };

  const handleSaveOverride = async (e) => {
    e.preventDefault();
    if (!editingRow) return;
    setSavingEdit(true);
    setError('');
    setMessage('');
    try {
      await api.savePayrollOverride(month, editingRow.id, {
        baseSalary: editForm.baseSalary === '' ? null : Number(editForm.baseSalary),
        otHours: editForm.otHours === '' ? null : Number(editForm.otHours),
        otPay: editForm.otPay === '' ? null : Number(editForm.otPay),
        bonusDays: editForm.bonusDays === '' ? null : Number(editForm.bonusDays),
        bonusAmount: editForm.bonusAmount === '' ? null : Number(editForm.bonusAmount),
        extraDeduction: editForm.extraDeduction === '' ? 0 : Number(editForm.extraDeduction),
        extraAllowance: editForm.extraAllowance === '' ? 0 : Number(editForm.extraAllowance),
        note: String(editForm.note || '').trim(),
      });
      setMessage(`Payroll updated for ${editingRow.name} (${month}).`);
      setEditingRow(null);
      await loadPayroll();
    } catch (err) {
      setError(err.message || 'Failed to update payroll');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleResetOverride = async () => {
    if (!editingRow) return;
    setSavingEdit(true);
    setError('');
    setMessage('');
    try {
      await api.savePayrollOverride(month, editingRow.id, null);
      setMessage(`Payroll reset to auto-calculation for ${editingRow.name} (${month}).`);
      setEditingRow(null);
      await loadPayroll();
    } catch (err) {
      setError(err.message || 'Failed to reset payroll');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleExportExcel = async () => {
    const headers = [
      'Sr',
      'ID',
      'Name',
      'Cat',
      'Dept',
      'Base Salary',
      'Per Day (Exact)',
      'Per Hour (Exact)',
      'Days In Month',
      'Paid Days',
      'Absent',
      'Leave',
      'Half Days',
      'HD Short Hrs',
      'Absent/Leave Deduction',
      'Half Day Hrs Deduction',
      'Gate Pass Excess (min)',
      'Gate Pass Excess Deduction',
      'Late Deduction',
      'Extra Deduction',
      'Extra Allowance',
      'OT Hours (Workers)',
      'OT Pay (Exact)',
      'Bonus Days (+1d)',
      'Bonus Amount (Exact)',
      'Earned Salary (Exact)',
      'Net Total Salary (Exact)',
      'Note',
    ];
    const dataRows = rows.map((r, i) => [
      i + 1,
      r.employee_code || '',
      r.name || '',
      r.category || 'S',
      r.department || '',
      Number(r.salary || 0),
      Number(r.perDay || 0),
      Number(r.perHour || 0),
      report?.daysInMonth || 0,
      Number(r.paidDays ?? r.workingDays ?? 0),
      Number(r.absentDays || 0),
      Number(r.leaveDays || 0),
      Number(r.halfDayCount || 0),
      Number(r.halfDayShortHours || 0),
      Number(r.absentLeaveDeduction || 0),
      Number(r.halfDayDeduction || 0),
      Number(r.gpExcessMinutes || 0),
      Number(r.gatePassDeduction || 0),
      Number(r.lateDeduction || 0),
      Number(r.extraDeduction || 0),
      Number(r.extraAllowance || 0),
      Number(r.otHours || 0),
      Number(r.otPayThisMonth || 0),
      Number(r.attendanceExtraDays || 0),
      Number(r.attendanceExtra || 0),
      Number(r.salaryThisMonth || 0),
      Number(r.totalSalary || 0),
      r.overrideNote || '',
    ]);
    const ws = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
    ws['!cols'] = headers.map((h) => ({ wch: Math.max(12, h.length + 2) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `Payroll ${month}`);
    const wbOut = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbOut], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    await shareOrDownloadFile(blob, `payroll-${month}.xlsx`, `HRAMS Payroll ${month}`);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Wallet className="w-5 h-5 text-indigo-600" />
            Payroll Management
          </h2>
          <p className="text-sm text-slate-500">
            Exact salary calculation (no rounding off) · Half Day by short work hrs · Absent/Leave per day · Manual modify enabled
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            type="button"
            onClick={loadPayroll}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-sm transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            Export Excel
          </button>
        </div>
      </div>

      {/* Policy Summary Strip */}
      <div className="bg-indigo-50/70 border border-indigo-200/80 rounded-2xl px-4 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-indigo-950">
        <span className="inline-flex items-center gap-1.5 font-bold text-indigo-700 uppercase tracking-wide">
          <Shield className="w-3.5 h-3.5" />
          Exact Payroll Rules (No Rounding):
        </span>
        <span>
          <strong>Half Day:</strong> deducted by short work hrs (short hrs × perHr)
        </span>
        <span>
          <strong>Absent / Leave:</strong> exact perDay deducted
        </span>
        <span>
          <strong>Gate Pass:</strong> Lunch 12:30–1:00 PM excluded · &gt;3h/mo excess deducted (exact min × perHr)
        </span>
        <span>
          <strong>OT:</strong> Workers only &gt;6 PM (full hrs)
        </span>
        <span>
          <strong>Bonus:</strong> exact +1×perDay (0 abs/HD/leave/adj)
        </span>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-500">Net Total Payroll</span>
            <Wallet className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-lg font-bold text-indigo-700 mt-1">{formatINR(totals.netTotal)}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {rows.length} employees · {month}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-500">Earned Salary</span>
            <Banknote className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-lg font-bold text-slate-900 mt-1">{formatINR(totals.earnedSalary)}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">Base: {formatINR(totals.baseSalary)}</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-500">Worker OT Pay</span>
            <Clock className="w-4 h-4 text-sky-600" />
          </div>
          <p className="text-lg font-bold text-slate-900 mt-1">{formatINR(totals.otPay)}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">{totals.otHours} full hrs (Workers only)</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-500">+1d Bonus Payout</span>
            <Sparkles className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-lg font-bold text-emerald-700 mt-1">{formatINR(totals.bonus)}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">{totals.bonusCount} perfect attendance</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-500">Total Deductions</span>
            <TrendingDown className="w-4 h-4 text-rose-500" />
          </div>
          <p className="text-lg font-bold text-rose-600 mt-1">{formatINR(totals.deductions)}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">Exact hrs / perDay</p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search employee name, code, department..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <select
          value={department}
          onChange={(e) => setDepartment(e.target.value)}
          className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <option value="all">All Departments</option>
          {departments.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <option value="all">All Categories</option>
          <option value="S">Staff (S)</option>
          <option value="W">Workers (W)</option>
        </select>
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

      {/* Payroll Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-400">Calculating payroll...</div>
        ) : rows.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400">No employees found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold text-slate-500 uppercase">
                  <th className="py-3 px-3">ID</th>
                  <th className="py-3 px-3">Employee</th>
                  <th className="py-3 px-3">Cat</th>
                  <th className="py-3 px-3 text-right">Base Salary</th>
                  <th className="py-3 px-3 text-right">Per Day / Hr</th>
                  <th className="py-3 px-3">Deductions (Exact)</th>
                  <th className="py-3 px-3 text-right">OT (Workers)</th>
                  <th className="py-3 px-3 text-right">Bonus (+1d)</th>
                  <th className="py-3 px-3 text-right">Earned</th>
                  <th className="py-3 px-3 text-right">Net Total</th>
                  <th className="py-3 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => {
                  const isWorker = String(r.category || 'S').toUpperCase() === 'W';
                  const hasBonus = Number(r.attendanceExtraDays || 0) > 0;
                  return (
                    <tr
                      key={r.id}
                      className={
                        hasBonus
                          ? 'bg-emerald-50/40 hover:bg-emerald-50/70'
                          : 'hover:bg-slate-50/70'
                      }
                    >
                      <td className="py-3 px-3 font-semibold text-indigo-700 whitespace-nowrap">
                        {r.employee_code || '—'}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="font-bold text-slate-900 flex items-center gap-1.5">
                          <span>{r.name}</span>
                          {r.hasOverride && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-bold">
                              EDITED
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500">{r.department}</div>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            isWorker
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-indigo-50 text-indigo-700'
                          }`}
                        >
                          {isWorker ? 'Worker' : 'Staff'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-medium text-slate-700 whitespace-nowrap">
                        {formatINR(r.salary)}
                      </td>
                      <td className="py-3 px-3 text-right text-slate-500 whitespace-nowrap text-[11px]">
                        <div>{formatINR(r.perDay)}/d</div>
                        <div className="text-[10px] text-slate-400">{formatINR(r.perHour)}/h</div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="space-y-0.5 text-[10px]">
                          {(r.absentDays > 0 || r.leaveDays > 0) && (
                            <div className="text-rose-700 font-semibold">
                              Abs/Leave ({r.absentDays + r.leaveDays}d): -{formatINR(r.absentLeaveDeduction)}
                            </div>
                          )}
                          {r.halfDayCount > 0 && (
                            <div className="text-amber-800 font-semibold">
                              HD ({r.halfDayCount}d · {r.halfDayShortHours}h): -{formatINR(r.halfDayDeduction)}
                            </div>
                          )}
                          {r.gatePassDeduction > 0 && (
                            <div className="text-rose-700 font-semibold">
                              GP Excess ({Math.floor((r.gpExcessMinutes || 0) / 60)}h {(r.gpExcessMinutes || 0) % 60}m): -{formatINR(r.gatePassDeduction)}
                            </div>
                          )}
                          {r.lateDeductionDays > 0 && (
                            <div className="text-rose-700 font-semibold">
                              Late (-{r.lateDeductionDays}d): -{formatINR(r.lateDeduction)}
                            </div>
                          )}
                          {r.extraDeduction > 0 && (
                            <div className="text-rose-700 font-semibold">
                              Extra Ded: -{formatINR(r.extraDeduction)}
                            </div>
                          )}
                          {r.extraAllowance > 0 && (
                            <div className="text-emerald-700 font-semibold">
                              Allow: +{formatINR(r.extraAllowance)}
                            </div>
                          )}
                          {r.totalDeduction === 0 && r.extraAllowance === 0 && (
                            <span className="text-emerald-600 font-semibold">₹0.00</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        {!isWorker ? (
                          <span className="text-[10px] text-slate-400">No OT</span>
                        ) : r.otHours > 0 ? (
                          <span className="font-semibold text-sky-700">
                            +{r.otHours}h ({formatINR(r.otPayThisMonth)})
                          </span>
                        ) : (
                          <span className="text-slate-400">0h</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        {hasBonus ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                            +{r.attendanceExtraDays}d ({formatINR(r.attendanceExtra)})
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-semibold text-slate-800 whitespace-nowrap">
                        {formatINR(r.salaryThisMonth)}
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-indigo-700 whitespace-nowrap">
                        {formatINR(r.totalSalary)}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditModal(r)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-700 text-[11px] font-semibold transition"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50 font-bold text-slate-900">
                  <td colSpan={3} className="py-3 px-3 text-xs uppercase">
                    Grand Total ({rows.length})
                  </td>
                  <td className="py-3 px-3 text-right whitespace-nowrap">{formatINR(totals.baseSalary)}</td>
                  <td />
                  <td className="py-3 px-3 text-rose-600 whitespace-nowrap">-{formatINR(totals.deductions)}</td>
                  <td className="py-3 px-3 text-right text-sky-700 whitespace-nowrap">{formatINR(totals.otPay)}</td>
                  <td className="py-3 px-3 text-right text-emerald-700 whitespace-nowrap">{formatINR(totals.bonus)}</td>
                  <td className="py-3 px-3 text-right whitespace-nowrap">{formatINR(totals.earnedSalary)}</td>
                  <td className="py-3 px-3 text-right text-indigo-700 text-sm whitespace-nowrap">{formatINR(totals.netTotal)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Modify Payroll Modal */}
      {editingRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Modify Payroll — {editingRow.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {editingRow.employee_code} · {month} · Exact no-rounding adjustments
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveOverride} className="p-5 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Base Salary (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editForm.baseSalary}
                    onChange={(e) => setEditForm((p) => ({ ...p, baseSalary: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Bonus Days (+1d)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={editForm.bonusDays}
                    onChange={(e) => setEditForm((p) => ({ ...p, bonusDays: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Bonus Amount Override (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Auto: days × perDay"
                    value={editForm.bonusAmount}
                    onChange={(e) => setEditForm((p) => ({ ...p, bonusAmount: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">OT Hours (Workers)</label>
                  <input
                    type="number"
                    step="1"
                    value={editForm.otHours}
                    onChange={(e) => setEditForm((p) => ({ ...p, otHours: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">OT Pay Override (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Auto: hrs × perHour"
                    value={editForm.otPay}
                    onChange={(e) => setEditForm((p) => ({ ...p, otPay: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Extra Deduction (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={editForm.extraDeduction}
                    onChange={(e) => setEditForm((p) => ({ ...p, extraDeduction: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Extra Allowance / Adjustment (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={editForm.extraAllowance}
                    onChange={(e) => setEditForm((p) => ({ ...p, extraAllowance: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Note / Reason</label>
                  <input
                    type="text"
                    placeholder="e.g. Advance deducted, manual bonus adjustment..."
                    value={editForm.note}
                    onChange={(e) => setEditForm((p) => ({ ...p, note: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                {editingRow.hasOverride ? (
                  <button
                    type="button"
                    disabled={savingEdit}
                    onClick={handleResetOverride}
                    className="px-3 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold transition"
                  >
                    Reset to Auto
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingRow(null)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold shadow-sm transition disabled:opacity-50"
                  >
                    {savingEdit ? 'Saving...' : 'Save Payroll'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
