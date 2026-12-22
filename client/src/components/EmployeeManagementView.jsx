import { Fragment, useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Users,
  CheckCircle2,
  PauseCircle,
  Hourglass,
  UserX,
  Search,
  Download,
  Eye,
  Pencil,
  Calendar,
  Upload,
  UserPlus,
  RotateCcw,
  Briefcase,
  Settings,
  Info,
  Save,
  ArrowLeft,
} from 'lucide-react';
import { api } from '../api';
import Pagination from './Pagination';
import EmployeeDetailPanel from './EmployeeDetailPanel';

const DEPT_COLORS = [
  'bg-indigo-100 text-indigo-700',
  'bg-sky-100 text-sky-700',
  'bg-emerald-100 text-emerald-700',
  'bg-amber-100 text-amber-800',
  'bg-purple-100 text-purple-700',
];

export default function EmployeeManagementView() {
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('directory');
  const [selectedEmpId, setSelectedEmpId] = useState(
    () => sessionStorage.getItem('hrams_selected_emp_mgmt') || null
  );

  useEffect(() => {
    if (selectedEmpId) {
      sessionStorage.setItem('hrams_selected_emp_mgmt', String(selectedEmpId));
    } else {
      sessionStorage.removeItem('hrams_selected_emp_mgmt');
    }
  }, [selectedEmpId]);

  useEffect(() => {
    const onClear = () => setSelectedEmpId(null);
    window.addEventListener('hrams:clear-emp', onClear);
    return () => window.removeEventListener('hrams:clear-emp', onClear);
  }, []);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Filters & pagination
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [factoryFilter, setFactoryFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);

  const getNextCodeForFactory = (factoryCode, empList = employees) => {
    const prefix = String(factoryCode || 'YYU').trim().toUpperCase();
    let maxNum = 0;
    for (const e of empList) {
      const code = String(e.employee_code || '').trim().toUpperCase();
      const match = code.match(new RegExp(`^${prefix}-(\\d+)$`));
      if (match) {
        const n = Number(match[1]);
        if (n > maxNum) maxNum = n;
      }
    }
    const nextNum = maxNum + 1;
    return `${prefix}-${String(nextNum).padStart(3, '0')}`;
  };

  // Add Employee form
  const defaultNewEmp = {
    name: '',
    employeeCode: '',
    email: '',
    department: 'Production',
    factory: 'YYU',
    designation: 'Production Supervisor',
    phone: '',
    dateOfBirth: '',
    gender: 'Male',
    empRole: 'Employee',
    joiningDate: new Date().toISOString().slice(0, 10),
    employmentType: 'Full Time',
    shiftName: 'Staff (09:00 - 17:30)',
    overtimePolicy: 'Not Applicable',
    employmentStatus: 'active',
    reportingTo: '',
    remarks: '',
    password: 'admin123',
    category: 'S',
    fatherName: '',
    workingExperience: '',
    skillLevel: '',
    qualification: '',
    address: '',
    bankDetails: '',
    salary: '',
    nationality: 'Indian',
    maritalStatus: 'Single',
    document1: '',
    document2: '',
  };
  const [newEmp, setNewEmp] = useState(defaultNewEmp);
  const [saving, setSaving] = useState(false);

  // Inline Edit Employee state
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({
    name: '',
    email: '',
    department: '',
    designation: '',
    phone: '',
    joiningDate: '',
    employmentStatus: 'active',
  });

  // Bulk upload CSV text & Excel/CSV file import state
  const [bulkText, setBulkText] = useState(
    'employeeCode,factory,name,fatherName,email,phone,category,department,designation,shiftName,joiningDate,dateOfBirth,salary,qualification,workingExperience,skillLevel,address,bankDetails,nationality,gender,maritalStatus,password\nYYF-221,YYF,Kiran Rao,Ramesh Rao,kiran@company.com,9876543210,S,Engineering,QA Engineer,Staff (09:00 - 17:30),2026-12-21,1995-04-12,42000,B.Tech,2 years,Skilled,Delhi,SBI 123456,Indian,Female,Single,emp123456\nFNF-001,FNF,Raju Verma,Mohan Verma,raju@company.com,9876543211,W,Production,Machine Operator,Worker (08:00 - 18:00),2026-12-21,1994-08-20,26000,ITI,3 years,Skilled,Noida,HDFC 654321,Indian,Male,Married,emp123456'
  );
  const [importRows, setImportRows] = useState([]);
  const [importFileName, setImportFileName] = useState('');

  const handleParseExcelOrCsv = async (file) => {
    if (!file) return;
    setError('');
    setMessage('');
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json(firstSheet, { defval: '' });
      const norm = (obj, keys) => {
        for (const k of Object.keys(obj)) {
          const clean = k.trim().toLowerCase().replace(/[\s_-]+/g, '');
          if (keys.includes(clean)) return String(obj[k] ?? '').trim();
        }
        return '';
      };
      const parsed = raw
        .map((r) => ({
          name: norm(r, ['name', 'fullname', 'employeename']),
          employeeCode: norm(r, ['employeecode', 'code', 'empcode', 'id']),
          email: norm(r, ['email', 'emailaddress', 'mail']),
          department: norm(r, ['department', 'dept']) || 'Engineering',
          designation: norm(r, ['designation', 'role', 'jobtitle', 'title']),
          phone: norm(r, ['phone', 'mobile', 'phonenumber', 'contact']),
          shiftName: norm(r, ['shiftname', 'shift']) || 'General (09:00 - 17:30)',
          joiningDate: norm(r, ['joiningdate', 'dateofjoining', 'joined']),
          dateOfBirth: norm(r, ['dateofbirth', 'dob', 'birthday']),
          password: norm(r, ['password', 'temppassword']) || 'admin123',
        }))
        .filter((r) => r.name && r.employeeCode && r.email);
      if (parsed.length === 0) {
        setError('No valid rows found. Ensure columns include Name, Employee Code, and Email.');
        setImportRows([]);
        setImportFileName('');
        return;
      }
      setImportRows(parsed);
      setImportFileName(file.name);
    } catch (err) {
      setError(`Failed to parse file: ${err.message}`);
    }
  };

  const handleConfirmFileImport = async () => {
    if (importRows.length === 0) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const res = await api.bulkCreateEmployees(importRows);
      setMessage(
        `Imported from "${importFileName}": ${res.created} created, ${res.skipped} skipped (duplicates/invalid).`
      );
      setImportRows([]);
      setImportFileName('');
      await loadEmployees();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadSampleTemplate = () => {
    const sample =
      'employeeCode,factory,name,fatherName,email,phone,category,department,designation,shiftName,joiningDate,dateOfBirth,salary,qualification,workingExperience,skillLevel,address,bankDetails,nationality,gender,maritalStatus,password\nYYF-221,YYF,Rohan Verma,Suresh Verma,rohan@company.com,9876543210,S,Production,Production Supervisor,Staff (09:00 - 17:30),2026-12-21,1996-05-14,45000,B.Tech,2 years,Skilled,Delhi,SBI 001122,Indian,Male,Single,emp123456\nFNF-001,FNF,Amit Kumar,Rajesh Kumar,amit@company.com,9876543211,W,Production,Machine Operator,Worker (08:00 - 18:00),2026-12-21,1994-03-10,26000,ITI,3 years,Skilled,Noida,PNB 334455,Indian,Male,Married,emp123456';
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'HRAMS-Employee-Import-Template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const loadEmployees = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getEmployees();
      setEmployees(data.employees || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEmployees();
  }, []);

  useEffect(() => {
    setPage(1);
  }, [search, deptFilter, factoryFilter, categoryFilter, statusFilter]);

  if (selectedEmpId) {
    return (
      <EmployeeDetailPanel
        employeeIdOrCode={selectedEmpId}
        onBack={() => setSelectedEmpId(null)}
      />
    );
  }

  const total = employees.length;
  const onLeaveCount = employees.filter((e) => e.on_leave_today).length;
  const resignedCount = employees.filter((e) => e.employment_status === 'resigned').length;
  const inactiveCount = employees.filter((e) => e.employment_status === 'inactive').length;
  const activeCount = employees.filter(
    (e) => (e.employment_status || 'active') === 'active' && !e.on_leave_today
  ).length;
  const pct = (n) => (total > 0 ? `${((n / total) * 100).toFixed(1)}%` : '0.0%');

  const departments = Array.from(new Set(employees.map((e) => e.department).filter(Boolean)));

  const filtered = employees.filter((e) => {
    const q = search.trim().toLowerCase();
    if (q) {
      const match =
        e.name.toLowerCase().includes(q) ||
        (e.employee_code || '').toLowerCase().includes(q) ||
        (e.email || '').toLowerCase().includes(q) ||
        (e.phone || '').toLowerCase().includes(q);
      if (!match) return false;
    }
    if (deptFilter !== 'all' && e.department !== deptFilter) return false;
    if (
      factoryFilter !== 'all' &&
      String(e.factory || 'YYU').toUpperCase() !== factoryFilter
    ) {
      return false;
    }
    if (
      categoryFilter !== 'all' &&
      String(e.category || 'S').toUpperCase() !== categoryFilter
    ) {
      return false;
    }
    if (statusFilter === 'on_leave' && !e.on_leave_today) return false;
    if (
      statusFilter !== 'all' &&
      statusFilter !== 'on_leave' &&
      (e.employment_status || 'active') !== statusFilter
    ) {
      return false;
    }
    return true;
  });

  const pageSlice = filtered.slice((page - 1) * 10, page * 10);

  const openEdit = (emp) => {
    if (editingId === emp.id) {
      setEditingId(null);
      return;
    }
    setEditingId(emp.id);
    setEditForm({
      name: emp.name || '',
      email: emp.email || '',
      department: emp.department || 'Engineering',
      designation: emp.designation || '',
      phone: emp.phone || '',
      joiningDate: emp.joining_date || '',
      employmentStatus: emp.employment_status || 'active',
      reportingTo: emp.reporting_to ? String(emp.reporting_to) : '',
      category: emp.category || 'S',
      fatherName: emp.father_name || '',
      workingExperience: emp.working_experience || '',
      skillLevel: emp.skill_level || '',
      qualification: emp.qualification || '',
      address: emp.address || '',
      bankDetails: emp.bank_details || '',
      salary: emp.salary != null ? String(emp.salary) : '',
      nationality: emp.nationality || 'Indian',
      gender: emp.gender || '',
      maritalStatus: emp.marital_status || '',
      document1: emp.document_1 || '',
      document2: emp.document_2 || '',
    });
  };

  const handleSaveEdit = async (e, empId) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');
    try {
      await api.updateEmployee(empId, editForm);
      setMessage('Employee record updated.');
      setEditingId(null);
      await loadEmployees();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const submitNewEmployee = async (keepOpen = false) => {
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const res = await api.createEmployee({
        name: newEmp.name,
        email: newEmp.email,
        employeeCode: newEmp.employeeCode,
        department: newEmp.department,
        factory: newEmp.factory || 'YYU',
        designation: newEmp.designation,
        phone: newEmp.phone,
        password: newEmp.password,
        joiningDate: newEmp.joiningDate || null,
        dateOfBirth: newEmp.dateOfBirth || null,
        shiftName: newEmp.shiftName,
        employmentStatus: newEmp.employmentStatus,
        role: 'employee',
        reportingTo: newEmp.reportingTo ? String(newEmp.reportingTo) : null,
        category: newEmp.category || 'S',
        fatherName: newEmp.fatherName || '',
        workingExperience: newEmp.workingExperience || '',
        skillLevel: newEmp.skillLevel || '',
        qualification: newEmp.qualification || '',
        address: newEmp.address || '',
        bankDetails: newEmp.bankDetails || '',
        salary: Number(newEmp.salary) || 0,
        nationality: newEmp.nationality || 'Indian',
        gender: newEmp.gender || '',
        maritalStatus: newEmp.maritalStatus || '',
        document1: newEmp.document1 || '',
        document1Name: newEmp.document1Name || '',
        document2: newEmp.document2 || '',
        document2Name: newEmp.document2Name || '',
        photoUrl: newEmp.photoUrl || '',
        photoName: newEmp.photoName || '',
      });
      setMessage(
        `Added ${res.employee.name} (${res.employee.employee_code}). Employee can now log in with password "${newEmp.password}".`
      );
      setNewEmp(defaultNewEmp);
      if (!keepOpen) {
        setActiveTab('directory');
      }
      await loadEmployees();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateEmployee = async (e) => {
    e.preventDefault();
    await submitNewEmployee(false);
  };

  const handleBulkUpload = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const lines = bulkText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 2) {
        throw new Error('Provide a header row and at least one employee row.');
      }
      const headers = lines[0].split(',').map((h) => h.trim());
      const rows = lines.slice(1).map((line) => {
        const cols = line.split(',').map((s) => (s || '').trim());
        const obj = {};
        headers.forEach((h, i) => {
          obj[h] = cols[i] ?? '';
        });
        const cat = String(obj.category || obj.cat || 'S').toUpperCase() === 'W' ? 'W' : 'S';
        return {
          name: obj.name || '',
          employeeCode: obj.employeeCode || obj.employee_code || obj.code || '',
          factory: String(obj.factory || 'YYF').trim().toUpperCase(),
          fatherName: obj.fatherName || obj.father_name || '',
          email: obj.email || '',
          phone: obj.phone || obj.contact || '',
          category: cat,
          department: obj.department || obj.dept || 'Engineering',
          designation: obj.designation || '',
          shiftName:
            obj.shiftName ||
            obj.shift_name ||
            (cat === 'W' ? 'Worker (08:00 - 18:00)' : 'Staff (09:00 - 17:30)'),
          joiningDate: obj.joiningDate || obj.joining_date || null,
          dateOfBirth: obj.dateOfBirth || obj.date_of_birth || null,
          salary: Number(obj.salary || 0),
          qualification: obj.qualification || '',
          workingExperience: obj.workingExperience || obj.working_experience || '',
          skillLevel: obj.skillLevel || obj.skill_level || '',
          address: obj.address || '',
          bankDetails: obj.bankDetails || obj.bank_details || '',
          nationality: obj.nationality || 'Indian',
          gender: obj.gender || '',
          maritalStatus: obj.maritalStatus || obj.marital_status || '',
          password: obj.password || 'emp123456',
        };
      });
      const res = await api.bulkCreateEmployees(rows);
      const createdCount = res.createdCount ?? res.created ?? 0;
      const errCount = res.errors?.length ?? res.skipped ?? 0;
      setMessage(`Bulk upload complete: ${createdCount} created, ${errCount} failed/skipped.`);
      setActiveTab('directory');  
      await loadEmployees();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleExportDirectoryCsv = () => {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = [
      'Code',
      'Factory',
      'Category',
      'Name',
      'Father Name',
      'Email',
      'Phone',
      'Department',
      'Designation',
      'Shift',
      'Joining Date',
      'Date of Birth',
      'Salary',
      'Qualification',
      'Working Exp',
      'Skill Level',
      'Address',
      'Bank Details',
      'Nationality',
      'Gender',
      'Marital Status',
      'Status',
      'Month Late (min)',
      'Month GP (min)',
      'Bonus Eligible (+1d)',
    ];
    const lines = [headers.map(esc).join(',')];
    for (const emp of filtered) {
      lines.push(
        [
          emp.employee_code,
          emp.factory || 'YYU',
          emp.category || 'S',
          emp.name,
          emp.father_name || '',
          emp.email,
          emp.phone || '',
          emp.department,
          emp.designation || '',
          emp.shift_name || '',
          emp.joining_date || '',
          emp.date_of_birth || '',
          emp.salary ?? 0,
          emp.qualification || '',
          emp.working_experience || '',
          emp.skill_level || '',
          emp.address || '',
          emp.bank_details || '',
          emp.nationality || '',
          emp.gender || '',
          emp.marital_status || '',
          emp.on_leave_today ? 'On Leave' : emp.employment_status || 'active',
          emp.monthly_late_minutes ?? 0,
          emp.monthly_gate_pass_minutes ?? 0,
          emp.monthly_bonus_eligible ? 'Yes' : 'No',
        ]
          .map(esc)
          .join(',')
      );
    }
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'employee-directory.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Employee Management</h2>
        <p className="text-sm text-slate-500">
          Manage employee records, view details, add new employees and control employment status.
        </p>
      </div>

      {/* 5 KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
          <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
            <Users className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Total Employees</p>
            <p className="text-lg font-bold text-slate-900">{total}</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
          <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Active</p>
            <p className="text-lg font-bold text-slate-900">
              {activeCount}{' '}
              <span className="text-[11px] font-semibold text-emerald-600">({pct(activeCount)})</span>
            </p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
          <div className="p-2 rounded-xl bg-amber-50 text-amber-600">
            <PauseCircle className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">On Leave</p>
            <p className="text-lg font-bold text-slate-900">
              {onLeaveCount}{' '}
              <span className="text-[11px] font-semibold text-amber-600">({pct(onLeaveCount)})</span>
            </p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
          <div className="p-2 rounded-xl bg-purple-50 text-purple-600">
            <Hourglass className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Resigned</p>
            <p className="text-lg font-bold text-slate-900">
              {resignedCount}{' '}
              <span className="text-[11px] font-semibold text-purple-600">({pct(resignedCount)})</span>
            </p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
          <div className="p-2 rounded-xl bg-rose-50 text-rose-600">
            <UserX className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Inactive</p>
            <p className="text-lg font-bold text-slate-900">
              {inactiveCount}{' '}
              <span className="text-[11px] font-semibold text-rose-600">({pct(inactiveCount)})</span>
            </p>
          </div>
        </div>
      </div>

      {/* 4 Sub-Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'directory', label: 'Employee Directory' },
          { id: 'add', label: 'Add Employee' },
          { id: 'bulk', label: 'Bulk Upload' },
          { id: 'export', label: 'Import / Export' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
              activeTab === t.id
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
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

      {/* Tab 1: Employee Directory */}
      {activeTab === 'directory' && (
        <>
          <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col lg:flex-row gap-2.5 items-stretch lg:items-center">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, code, email or phone..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <select
              value={factoryFilter}
              onChange={(e) => setFactoryFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white font-semibold"
            >
              <option value="all">All Factories</option>
              <option value="YYU">YYU</option>
              <option value="FNF">FNF</option>
              <option value="YFT">YFT</option>
              <option value="YYF">YYF</option>
            </select>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
            >
              <option value="all">All Departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white font-medium"
            >
              <option value="all">All Categories</option>
              <option value="S">Staff (S)</option>
              <option value="W">Worker (W)</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
            >
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="on_leave">On Leave</option>
              <option value="resigned">Resigned</option>
              <option value="inactive">Inactive</option>
            </select>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setFactoryFilter('all');
                setDeptFilter('all');
                setCategoryFilter('all');
                setStatusFilter('all');
              }}
              className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
            <button
              type="button"
              onClick={handleExportDirectoryCsv}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5" />
              Export Excel
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
              <Users className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">
                Employee Directory ({filtered.length})
              </h3>
            </div>
            {loading ? (
              <div className="p-8 text-center text-sm text-slate-500">Loading employees...</div>
            ) : (
              <div className="overflow-x-auto lg:overflow-x-visible">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/70 text-[10px] font-bold text-slate-500 uppercase tracking-wide whitespace-nowrap">
                      <th className="py-2.5 px-2.5">Employee</th>
                      <th className="py-2.5 px-2">Code</th>
                      <th className="py-2.5 px-2">Dept</th>
                      <th className="py-2.5 px-2">Designation</th>
                      <th className="py-2.5 px-2">Policy Status</th>
                      <th className="py-2.5 px-2">Joined</th>
                      <th className="py-2.5 px-2">Status</th>
                      <th className="py-2.5 px-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pageSlice.map((emp) => {
                      const deptCls =
                        DEPT_COLORS[(emp.department || '').length % DEPT_COLORS.length];
                      const isEditing = editingId === emp.id;
                      const empStatus = emp.on_leave_today
                        ? 'on_leave'
                        : emp.employment_status || 'active';

                      const isTL = emp.is_team_leader || /\b(team\s*lead(er)?|tl)\b/i.test(emp.designation || '');
                      return (
                        <Fragment key={emp.id}>
                          <tr className={isTL ? 'bg-amber-50/40 hover:bg-amber-50/70' : 'hover:bg-slate-50/60'}>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2.5">
                                <button
                                  type="button"
                                  onClick={() => setSelectedEmpId(emp.id)}
                                  title={`Open ${emp.name} details`}
                                  className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center shrink-0 hover:bg-indigo-200 cursor-pointer transition"
                                >
                                  {emp.name.charAt(0)}
                                </button>
                                <div>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedEmpId(emp.id)}
                                    title={`Open ${emp.name} details`}
                                    className="font-bold text-slate-900 hover:text-indigo-700 hover:underline cursor-pointer text-left inline-flex items-center gap-1.5"
                                  >
                                    <span>{emp.name}</span>
                                    {isTL && (
                                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 font-bold">
                                        ★ Team Leader
                                      </span>
                                    )}
                                  </button>
                                  <p className="text-[11px] text-slate-500">
                                    {emp.email}
                                    {emp.reporting_to_name ? ` · Reports to ${emp.reporting_to_name}` : ''}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <button
                                type="button"
                                onClick={() => setSelectedEmpId(emp.id)}
                                title={`Open ${emp.name} details`}
                                className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold text-xs whitespace-nowrap inline-block hover:bg-indigo-100 hover:underline cursor-pointer"
                              >
                                {emp.employee_code}
                              </button>
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${deptCls}`}
                              >
                                {emp.department}
                              </span>
                            </td>
                            <td className="py-2.5 px-2 text-slate-700 max-w-[130px] truncate" title={emp.designation || ''}>
                              {emp.designation || '—'}
                            </td>
                            <td className="py-2.5 px-2">
                              <div className="flex flex-wrap items-center gap-1 text-[10px] font-semibold">
                                <span
                                  className={`px-2 py-0.5 rounded-full ${
                                    emp.monthly_late_minutes > 30
                                      ? 'bg-rose-100 text-rose-700'
                                      : emp.monthly_late_minutes > 0
                                      ? 'bg-amber-100 text-amber-700'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  Late: {emp.monthly_late_minutes || 0}/30m
                                </span>
                                {emp.monthly_gate_pass_minutes > 0 && (
                                  <span
                                    className={`px-2 py-0.5 rounded-full ${
                                      emp.monthly_gate_pass_exceeded
                                        ? 'bg-rose-100 text-rose-700'
                                        : 'bg-indigo-50 text-indigo-700'
                                    }`}
                                  >
                                    GP: {(emp.monthly_gate_pass_minutes / 60).toFixed(1)}/3h
                                  </span>
                                )}
                                {emp.monthly_late_half_days > 0 ? (
                                  <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold">
                                    -{emp.monthly_late_half_days * 0.5}d
                                  </span>
                                ) : emp.monthly_bonus_eligible ? (
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                                    +1d Bonus OK
                                  </span>
                                ) : null}
                              </div>
                            </td>
                            <td className="py-2.5 px-2 text-slate-600 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="w-3 h-3 text-slate-400" />
                                {emp.joining_date || '—'}
                              </span>
                            </td>
                            <td className="py-2.5 px-2 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${
                                  empStatus === 'active'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : empStatus === 'on_leave'
                                    ? 'bg-amber-100 text-amber-800'
                                    : empStatus === 'resigned'
                                    ? 'bg-purple-100 text-purple-700'
                                    : 'bg-rose-100 text-rose-700'
                                }`}
                              >
                                {empStatus === 'active'
                                  ? '✓ Active'
                                  : empStatus === 'on_leave'
                                  ? 'On Leave'
                                  : empStatus === 'resigned'
                                  ? 'Resigned'
                                  : 'Inactive'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setSelectedEmpId(emp.id)}
                                  className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
                                  title="View Employee Details"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEdit(emp)}
                                  className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                                  title="Edit Employee"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await api.toggleEmployeeLeft(emp.id, emp.employment_status === 'resigned');
                                    await loadEmployees();
                                  }}
                                  className={`px-2 py-1 rounded-lg text-[10px] font-bold transition ${
                                    emp.employment_status === 'resigned'
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                                      : 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                                  }`}
                                  title={emp.employment_status === 'resigned' ? 'Restore Employee' : 'Mark Employee Left'}
                                >
                                  {emp.employment_status === 'resigned' ? 'RESTORE' : 'EMP. LEFT'}
                                </button>
                              </div>
                            </td>
                          </tr>

                          {isEditing && (
                            <tr className="bg-slate-50/80">
                              <td colSpan={7} className="p-4">
                                <form
                                  onSubmit={(e) => handleSaveEdit(e, emp.id)}
                                  className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
                                >
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      Name
                                    </label>
                                    <input
                                      type="text"
                                      required
                                      value={editForm.name}
                                      onChange={(e) =>
                                        setEditForm({ ...editForm, name: e.target.value })
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      Department
                                    </label>
                                    <input
                                      type="text"
                                      value={editForm.department}
                                      onChange={(e) =>
                                        setEditForm({ ...editForm, department: e.target.value })
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      Designation
                                    </label>
                                    <input
                                      type="text"
                                      value={editForm.designation}
                                      onChange={(e) =>
                                        setEditForm({ ...editForm, designation: e.target.value })
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      Employment Status
                                    </label>
                                    <select
                                      value={editForm.employmentStatus}
                                      onChange={(e) =>
                                        setEditForm({
                                          ...editForm,
                                          employmentStatus: e.target.value,
                                        })
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                                    >
                                      <option value="active">Active</option>
                                      <option value="resigned">Resigned</option>
                                      <option value="inactive">Inactive</option>
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      Joining Date
                                    </label>
                                    <input
                                      type="date"
                                      value={editForm.joiningDate}
                                      onChange={(e) =>
                                        setEditForm({ ...editForm, joiningDate: e.target.value })
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      Reporting To (Team Leader)
                                    </label>
                                    <select
                                      value={editForm.reportingTo || ''}
                                      onChange={(e) =>
                                        setEditForm({ ...editForm, reportingTo: e.target.value })
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                                    >
                                      <option value="">None / Unassigned</option>
                                      {employees
                                        .filter((candidate) => candidate.id !== emp.id)
                                        .map((candidate) => (
                                          <option key={candidate.id} value={candidate.id}>
                                            {candidate.name} ({candidate.employee_code})
                                            {candidate.designation ? ` — ${candidate.designation}` : ''}
                                          </option>
                                        ))}
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      Phone
                                    </label>
                                    <input
                                      type="text"
                                      value={editForm.phone}
                                      onChange={(e) =>
                                        setEditForm({ ...editForm, phone: e.target.value })
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                                    />
                                  </div>
                                  <div className="sm:col-span-2 flex justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setEditingId(null)}
                                      className="px-4 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="submit"
                                      disabled={saving}
                                      className="px-4 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold"
                                    >
                                      Save Changes
                                    </button>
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
              currentPage={page}
              totalItems={filtered.length}
              pageSize={10}
              onPageChange={setPage}
            />
          </div>
        </>
      )}

      {/* Tab 2: Add Employee */}
      {activeTab === 'add' && (
        <form onSubmit={handleCreateEmployee} className="space-y-4">
          {/* Header with Back Arrow */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveTab('directory')}
              className="w-9 h-9 rounded-xl border border-slate-200 bg-white flex items-center justify-center text-slate-600 hover:bg-slate-50"
              title="Back to Employee Directory"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h3 className="text-lg font-bold text-slate-900">Add New Employee</h3>
              <p className="text-xs text-slate-500">
                Create a new employee record with role, department and designation details.
              </p>
            </div>
          </div>

          {/* Personal Details + Initial Avatar Preview (no photo upload) */}
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
            <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-sm">
              <div className="px-5 py-3 bg-indigo-50/70 border-b border-indigo-100 flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-indigo-600" />
                <h4 className="text-xs font-bold text-slate-900">Personal Details</h4>
              </div>
              <div className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Full Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={newEmp.name}
                    onChange={(e) => setNewEmp({ ...newEmp, name: e.target.value })}
                    placeholder="e.g. Rohan Verma"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Employee Code <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={newEmp.employeeCode}
                    onChange={(e) => setNewEmp({ ...newEmp, employeeCode: e.target.value })}
                    placeholder="e.g. YY-109"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Email <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="email"
                    required
                    value={newEmp.email}
                    onChange={(e) => setNewEmp({ ...newEmp, email: e.target.value })}
                    placeholder="rohan@company.com"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Phone <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={newEmp.phone}
                    onChange={(e) => setNewEmp({ ...newEmp, phone: e.target.value })}
                    placeholder="+91 98765 43210"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Date of Birth
                  </label>
                  <input
                    type="date"
                    value={newEmp.dateOfBirth}
                    onChange={(e) => setNewEmp({ ...newEmp, dateOfBirth: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">
                    Gender
                  </label>
                  <div className="flex items-center gap-4 pt-1 text-xs text-slate-700">
                    {['Male', 'Female', 'Other'].map((g) => (
                      <label key={g} className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="gender"
                          checked={newEmp.gender === g}
                          onChange={() => setNewEmp({ ...newEmp, gender: g })}
                          className="accent-indigo-600"
                        />
                        <span>{g}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Read-only Initial Badge Card (no profile photo upload) */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col items-center justify-center text-center gap-2">
              <div className="w-16 h-16 rounded-full bg-indigo-100 text-indigo-700 font-bold text-xl flex items-center justify-center border-2 border-indigo-200">
                {(newEmp.name || 'E').trim().charAt(0).toUpperCase()}
              </div>
              <p className="text-xs font-bold text-slate-900 truncate max-w-full">
                {newEmp.name || 'New Employee'}
              </p>
              <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">
                {newEmp.employeeCode ? newEmp.employeeCode.toUpperCase() : 'YY-XXX'}
              </span>
              <p className="text-[11px] text-slate-400">Initial-letter avatar</p>
            </div>
          </div>

          {/* Employment Details + About these fields */}
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
            <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-sm">
              <div className="px-5 py-3 bg-indigo-50/70 border-b border-indigo-100 flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-indigo-600" />
                <h4 className="text-xs font-bold text-slate-900">Employment Details</h4>
              </div>
              <div className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Role <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={newEmp.empRole}
                    onChange={(e) => setNewEmp({ ...newEmp, empRole: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="Employee">Employee</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Department <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={newEmp.department}
                    onChange={(e) => setNewEmp({ ...newEmp, department: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option>Production</option>
                    <option>Engineering</option>
                    <option>Operations</option>
                    <option>Sales</option>
                    <option>Quality</option>
                    <option>Maintenance</option>
                    <option>Design</option>
                    <option>Product</option>
                    <option>Finance</option>
                    <option>Human Resources</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Designation <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={newEmp.designation}
                    onChange={(e) => setNewEmp({ ...newEmp, designation: e.target.value })}
                    placeholder="e.g. Production Supervisor"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Date of Joining <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={newEmp.joiningDate}
                    onChange={(e) => setNewEmp({ ...newEmp, joiningDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Employment Type
                  </label>
                  <select
                    value={newEmp.employmentType}
                    onChange={(e) => setNewEmp({ ...newEmp, employmentType: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option>Full Time</option>
                    <option>Part Time</option>
                    <option>Contract</option>
                    <option>Intern</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Shift <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={newEmp.shiftName}
                    onChange={(e) => setNewEmp({ ...newEmp, shiftName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="Staff (09:00 - 17:30)">Staff (09:00 AM - 05:30 PM)</option>
                    <option value="Worker (08:00 - 18:00)">Worker (08:00 AM - 06:00 PM)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Overtime Calculation
                  </label>
                  <select
                    value={newEmp.overtimePolicy}
                    onChange={(e) => setNewEmp({ ...newEmp, overtimePolicy: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="Not Applicable">Not Applicable (Staff — No OT)</option>
                    <option value="Worker Whole Hours">Workers Only — Full Hours after 06:00 PM</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="bg-indigo-50/40 rounded-2xl border border-indigo-100 p-4 space-y-2 text-[11px] text-slate-600">
              <div className="flex items-center gap-1.5 font-bold text-slate-900 text-xs">
                <Info className="w-4 h-4 text-indigo-600" />
                <span>About these fields</span>
              </div>
              <p>
                <strong>Role:</strong> Employee, Supervisor, Team Leader, Manager, Department Head
              </p>
              <p>
                <strong>Department:</strong> Production, Engineering, Sales, Quality, Maintenance
              </p>
              <p>
                <strong>Designation:</strong> Employee&apos;s job title, e.g., Production Supervisor, Software Engineer
              </p>
              <p>
                <strong>Shift:</strong> Staff (09:00 AM – 05:30 PM, 8.5h) · Worker (08:00 AM – 06:00 PM, 10h)
              </p>
              <p>
                <strong>Overtime:</strong> Staff: No OT · Workers: Strict full hours after 06:00 PM (perDay ÷ 10)
              </p>
            </div>
          </div>

          {/* Access & Other Details */}
          <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-sm">
            <div className="px-5 py-3 bg-indigo-50/70 border-b border-indigo-100 flex items-center gap-2">
              <Settings className="w-4 h-4 text-indigo-600" />
              <h4 className="text-xs font-bold text-slate-900">Access &amp; Other Details</h4>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-4 gap-4 items-start">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-2">Status</label>
                <button
                  type="button"
                  onClick={() =>
                    setNewEmp({
                      ...newEmp,
                      employmentStatus: newEmp.employmentStatus === 'active' ? 'inactive' : 'active',
                    })
                  }
                  className="inline-flex items-center gap-2.5"
                >
                  <span
                    className={`w-10 h-5 rounded-full p-0.5 transition flex items-center ${
                      newEmp.employmentStatus === 'active' ? 'bg-indigo-600 justify-end' : 'bg-slate-300 justify-start'
                    }`}
                  >
                    <span className="w-4 h-4 rounded-full bg-white shadow" />
                  </span>
                  <span className="text-xs font-semibold text-slate-800 capitalize">
                    {newEmp.employmentStatus}
                  </span>
                </button>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Temp Password <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newEmp.password}
                  onChange={(e) => setNewEmp({ ...newEmp, password: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Reporting To / Team Leader (Optional)
                </label>
                <select
                  value={newEmp.reportingTo}
                  onChange={(e) => setNewEmp({ ...newEmp, reportingTo: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  <option value="">Select Team Leader</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.employee_code})
                      {emp.designation ? ` — ${emp.designation}` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Remarks (Optional)
                </label>
                <input
                  type="text"
                  value={newEmp.remarks}
                  onChange={(e) => setNewEmp({ ...newEmp, remarks: e.target.value })}
                  placeholder="Additional notes (e.g. location)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Factory</label>
                <select
                  value={newEmp.factory || 'YYU'}
                  onChange={(e) => {
                    const nextFactory = e.target.value;
                    const nextCode = getNextCodeForFactory(nextFactory);
                    setNewEmp((prev) => ({
                      ...prev,
                      factory: nextFactory,
                      employeeCode: nextCode,
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white font-semibold"
                >
                  <option value="YYU">YYU</option>
                  <option value="FNF">FNF</option>
                  <option value="YFT">YFT</option>
                  <option value="YYF">YYF</option>
                </select>
                <p className="text-[10px] text-indigo-600 mt-0.5 font-medium">
                  Next auto code: <strong>{getNextCodeForFactory(newEmp.factory || 'YYU')}</strong>
                </p>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Category</label>
                <select
                  value={newEmp.category}
                  onChange={(e) => {
                    const cat = e.target.value;
                    setNewEmp({
                      ...newEmp,
                      category: cat,
                      shiftName: cat === 'W' ? 'Worker (08:00 - 18:00)' : 'Staff (09:00 - 17:30)',
                      overtimePolicy: cat === 'W' ? 'Worker Whole Hours' : 'Not Applicable',
                    });
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  <option value="S">Staff (S)</option>
                  <option value="W">Worker (W)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Father Name</label>
                <input
                  type="text"
                  value={newEmp.fatherName}
                  onChange={(e) => setNewEmp({ ...newEmp, fatherName: e.target.value })}
                  placeholder="Father's name"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Salary (₹/month)</label>
                <input
                  type="number"
                  min="0"
                  value={newEmp.salary}
                  onChange={(e) => setNewEmp({ ...newEmp, salary: e.target.value })}
                  placeholder="e.g. 28000"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Working Exp.</label>
                <input
                  type="text"
                  value={newEmp.workingExperience}
                  onChange={(e) => setNewEmp({ ...newEmp, workingExperience: e.target.value })}
                  placeholder="e.g. 4 years"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Skill Level During Join</label>
                <select
                  value={newEmp.skillLevel}
                  onChange={(e) => setNewEmp({ ...newEmp, skillLevel: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  <option value="">Select Skill Level</option>
                  <option value="Unskilled">Unskilled</option>
                  <option value="Semi-Skilled">Semi-Skilled</option>
                  <option value="Skilled">Skilled</option>
                  <option value="Highly Skilled">Highly Skilled</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Qualification</label>
                <input
                  type="text"
                  value={newEmp.qualification}
                  onChange={(e) => setNewEmp({ ...newEmp, qualification: e.target.value })}
                  placeholder="e.g. B.Tech / Diploma"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Address</label>
                <input
                  type="text"
                  value={newEmp.address}
                  onChange={(e) => setNewEmp({ ...newEmp, address: e.target.value })}
                  placeholder="City / Full address"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Bank Details</label>
                <input
                  type="text"
                  value={newEmp.bankDetails}
                  onChange={(e) => setNewEmp({ ...newEmp, bankDetails: e.target.value })}
                  placeholder="Bank name / Account"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nationality</label>
                <input
                  type="text"
                  value={newEmp.nationality}
                  onChange={(e) => setNewEmp({ ...newEmp, nationality: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Marital Status</label>
                <select
                  value={newEmp.maritalStatus}
                  onChange={(e) => setNewEmp({ ...newEmp, maritalStatus: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  <option value="Single">Single</option>
                  <option value="Married">Married</option>
                </select>
              </div>
              {[
                { label: 'Document 1 - Address Proof', key: 'document1', nameKey: 'document1Name', accept: '.pdf,.jpg,.jpeg,.png,.doc,.docx' },
                { label: 'Document 2 - Bank Pass Book', key: 'document2', nameKey: 'document2Name', accept: '.pdf,.jpg,.jpeg,.png,.doc,.docx' },
                { label: 'Photo', key: 'photoUrl', nameKey: 'photoName', accept: 'image/*' },
              ].map((docField) => (
                <div
                  key={docField.key}
                  className="sm:col-span-2 lg:col-span-4 p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-semibold text-slate-700">
                      {docField.label} (Upload File or Paste Link)
                    </label>
                    {newEmp[docField.key] && (
                      <button
                        type="button"
                        onClick={() =>
                          setNewEmp((prev) => ({
                            ...prev,
                            [docField.key]: '',
                            [docField.nameKey]: '',
                          }))
                        }
                        className="text-[11px] font-semibold text-rose-600 hover:underline"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="file"
                      accept={docField.accept}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        if (file.size > 700 * 1024) {
                          setError('File is larger than 700 KB. Please use the Paste Link option (Google Drive / URL) for large files.');
                          return;
                        }
                        const reader = new FileReader();
                        reader.onload = () => {
                          setNewEmp((prev) => ({
                            ...prev,
                            [docField.key]: String(reader.result || ''),
                            [docField.nameKey]: file.name,
                          }));
                        };
                        reader.readAsDataURL(file);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-[11px]"
                    />
                    <input
                      type="url"
                      placeholder={`Or paste ${docField.label} link (Google Drive / URL)`}
                      value={
                        String(newEmp[docField.key] || '').startsWith('data:')
                          ? ''
                          : newEmp[docField.key] || ''
                      }
                      onChange={(e) =>
                        setNewEmp((prev) => ({
                          ...prev,
                          [docField.key]: e.target.value,
                          [docField.nameKey]: e.target.value ? `${docField.label} Link` : '',
                        }))
                      }
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
                    />
                  </div>
                  {newEmp[docField.key] && (
                    <div className="text-[11px] text-emerald-700 font-semibold flex items-center gap-2">
                      <span>Attached: {newEmp[docField.nameKey] || docField.label}</span>
                      <a
                        href={newEmp[docField.key]}
                        target="_blank"
                        rel="noreferrer"
                        className="text-indigo-600 underline"
                      >
                        Open / Preview
                      </a>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => setActiveTab('directory')}
              className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => submitNewEmployee(true)}
                className="px-4 py-2.5 rounded-xl border border-indigo-200 bg-white text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-60"
              >
                Save &amp; Add Another
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Creating...' : 'Create Employee'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Tab 3: Bulk Upload */}
      {activeTab === 'bulk' && (
        <form
          onSubmit={handleBulkUpload}
          className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3"
        >
          <div className="flex items-center gap-2">
            <Upload className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">Bulk Upload Employees (CSV)</h3>
          </div>
          <p className="text-xs text-slate-500">
            Paste CSV lines with columns: <code>name,employeeCode,email,department,designation,phone</code>{' '}
            (temporary password defaults to <code>admin123</code>).
          </p>
          <textarea
            rows={5}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            className="w-full p-3 rounded-xl border border-slate-300 text-xs font-mono"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
            >
              {saving ? 'Uploading...' : 'Upload Employees'}
            </button>
          </div>
        </form>
      )}

      {/* Tab 4: Import / Export */}
      {activeTab === 'export' && (
        <div className="space-y-4">
          {/* Import Excel / CSV Card */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Import Employees (Excel / CSV)
                </h3>
                <p className="text-xs text-slate-500">
                  Upload a <code>.xlsx</code>, <code>.xls</code>, or <code>.csv</code> file to add
                  employees to both HR and Employee portals (default password: <code>admin123</code>).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadSampleTemplate}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Sample CSV
                </button>
                <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer shadow-sm">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import Excel / CSV</span>
                  <input
                    type="file"
                    accept=".csv,.xlsx,.xls"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleParseExcelOrCsv(f);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {importRows.length > 0 && (
              <div className="border border-indigo-100 rounded-2xl overflow-hidden bg-indigo-50/30">
                <div className="px-4 py-3 border-b border-indigo-100 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-indigo-900">
                    Preview: {importFileName} ({importRows.length} employees ready to import)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setImportRows([]);
                        setImportFileName('');
                      }}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600"
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleConfirmFileImport}
                      className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-60"
                    >
                      {saving ? 'Importing...' : `Confirm Import (${importRows.length})`}
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto max-h-60">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-white/80 text-[11px] font-bold text-slate-500 uppercase border-b border-indigo-100">
                      <tr>
                        <th className="py-2 px-3">Code</th>
                        <th className="py-2 px-3">Name</th>
                        <th className="py-2 px-3">Email</th>
                        <th className="py-2 px-3">Department</th>
                        <th className="py-2 px-3">Designation</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-indigo-100/70 bg-white">
                      {importRows.slice(0, 20).map((r, i) => (
                        <tr key={i}>
                          <td className="py-2 px-3 font-bold text-indigo-700">{r.employeeCode}</td>
                          <td className="py-2 px-3 font-semibold text-slate-800">{r.name}</td>
                          <td className="py-2 px-3 text-slate-600">{r.email}</td>
                          <td className="py-2 px-3 text-slate-600">{r.department}</td>
                          <td className="py-2 px-3 text-slate-600">{r.designation || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Export Employee Directory Card */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Export Employee Directory</h3>
              <p className="text-xs text-slate-500">
                Download all {filtered.length} filtered employee records as an Excel-compatible CSV file.
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportDirectoryCsv}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              <Download className="w-4 h-4" />
              Export Excel (CSV)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
