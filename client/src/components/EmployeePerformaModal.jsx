import { useEffect, useState } from 'react';
import { X, FileText, Pencil, Calendar } from 'lucide-react';
import { api } from '../api';

export default function EmployeePerformaModal({
  employeeId,
  fromMonth,
  toMonth,
  onClose,
  onEditEmployee,
}) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!employeeId) return;
    let active = true;
    setLoading(true);
    setError('');
    api
      .getEmployeePerforma(employeeId, { fromMonth, toMonth })
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Failed to load employee performa');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [employeeId, fromMonth, toMonth]);

  if (!employeeId) return null;

  const emp = data?.employee;
  const breakdown = data?.monthlyBreakdown || [];

  const detailFields = emp
    ? [
        ['EMPLOYEE ID', emp.employee_code || '—'],
        ['CATEGORY', emp.category === 'W' ? 'Worker (W)' : 'Staff (S)'],
        ['FATHER NAME', emp.father_name || '—'],
        ['DATE OF BIRTH', emp.date_of_birth ? String(emp.date_of_birth).slice(0, 10) : '—'],
        ['DEPARTMENT', emp.department || '—'],
        ['JOINING DATE', emp.joining_date ? String(emp.joining_date).slice(0, 10) : '—'],
        ['WORKING EXP.', emp.working_experience || '—'],
        ['SKILL LEVEL DURING JOIN', emp.skill_level || '—'],
        ['DESIGNATION', emp.designation || '—'],
        ['QUALIFICATION', emp.qualification || '—'],
        ['ADDRESS', emp.address || '—'],
        ['CONTACT NUMBER', emp.phone || '—'],
        ['BANK DETAILS', emp.bank_details || '—'],
        ['SALARY', emp.salary ? `₹${Number(emp.salary).toLocaleString()}` : '₹0'],
        ['NATIONALITY', emp.nationality || 'Indian'],
        ['GENDER', emp.gender || '—'],
        ['MARITAL STATUS', emp.marital_status || '—'],
        ['STATUS', String(emp.employment_status || 'active').toUpperCase()],
      ]
    : [];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 bg-white/95 backdrop-blur px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              {emp ? emp.name : 'Employee Performa'}
            </h3>
            {emp && (
              <p className="text-xs text-slate-500 mt-0.5">
                {emp.employee_code} · {emp.department} · {emp.designation || 'Employee'}
                {emp.serviceLabel ? ` · Service: ${emp.serviceLabel}` : ''}
              </p>
            )}
            {emp && (emp.document_1 || emp.document_2) && (
              <div className="flex flex-wrap items-center gap-3 mt-1.5">
                {emp.document_1 && (
                  <a
                    href={emp.document_1}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    DOCUMENT-1
                  </a>
                )}
                {emp.document_2 && (
                  <a
                    href={emp.document_2}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    DOCUMENT-2
                  </a>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-400">Loading performa...</div>
          ) : error ? (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {error}
            </div>
          ) : (
            <>
              {/* 3-Column Profile Details Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-5 gap-y-3.5 bg-slate-50/70 p-4 rounded-2xl border border-slate-100">
                {detailFields.map(([label, val]) => (
                  <div key={label} className="min-w-0">
                    <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">
                      {label}
                    </p>
                    <p className="text-xs font-bold text-slate-800 mt-0.5 break-words">{val}</p>
                  </div>
                ))}
              </div>

              {/* Attendance in selected period bar chart */}
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-indigo-600" />
                  <h4 className="text-xs font-bold text-slate-800">
                    Attendance in selected period
                  </h4>
                </div>
                <div className="bg-white rounded-2xl border border-slate-200/80 p-4">
                  <div className="grid grid-cols-6 sm:grid-cols-12 gap-2 items-end h-32 pt-4">
                    {breakdown.map((m) => (
                      <div key={m.month} className="flex flex-col items-center gap-1 h-full justify-end">
                        <span className="text-[10px] font-bold text-slate-600">
                          {m.attendanceRate}%
                        </span>
                        <div className="w-full max-w-[34px] bg-slate-100 rounded-t-lg overflow-hidden h-20 flex items-end">
                          <div
                            className="w-full bg-indigo-600 rounded-t-lg transition-all"
                            style={{ height: `${Math.max(m.attendanceRate, 2)}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-medium text-slate-500">{m.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Monthly Breakdown Table */}
              <div className="border border-slate-200/80 rounded-2xl overflow-hidden">
                <div className="overflow-x-auto max-h-56">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
                      <tr className="text-[11px] font-bold text-slate-600">
                        <th className="py-2.5 px-3.5">Month</th>
                        <th className="py-2.5 px-3.5">Working days</th>
                        <th className="py-2.5 px-3.5">Absent</th>
                        <th className="py-2.5 px-3.5">Gate pass h</th>
                        <th className="py-2.5 px-3.5">OT h</th>
                        <th className="py-2.5 px-3.5">+Add leave</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {breakdown.map((m) => (
                        <tr key={m.month} className="hover:bg-slate-50/70">
                          <td className="py-2 px-3.5 font-semibold text-slate-800">{m.label}</td>
                          <td className="py-2 px-3.5 text-slate-700">{m.workingDays}</td>
                          <td className="py-2 px-3.5 text-rose-600 font-semibold">{m.absentDays}</td>
                          <td className="py-2 px-3.5 text-amber-700">
                            {m.gatePassHours > 0 ? `-${m.gatePassHours}` : 0}
                          </td>
                          <td className="py-2 px-3.5 text-emerald-700">{m.otHours}</td>
                          <td className="py-2 px-3.5 text-indigo-700">{m.leaveDays}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
          {emp && onEditEmployee && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onEditEmployee(emp);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition"
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit / Update details
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
