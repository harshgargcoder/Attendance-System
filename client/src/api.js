import { shareOrDownloadFile } from './utils/exportFile';

const TOKEN_KEY = 'attendflow_token';
const API_URL_KEY = 'attendflow_api_url';

export function getApiBaseUrl() {
  const saved = localStorage.getItem(API_URL_KEY);
  if (saved) return saved.replace(/\/$/, '');
  if (import.meta.env.VITE_API_URL) return String(import.meta.env.VITE_API_URL).replace(/\/$/, '');
  return '';
}

export function setApiBaseUrl(url) {
  const cleaned = String(url || '').trim().replace(/\/$/, '');
  if (cleaned) {
    localStorage.setItem(API_URL_KEY, cleaned);
  } else {
    localStorage.removeItem(API_URL_KEY);
  }
}

export function getToken() {
  // Clear any legacy localStorage token so closing the app requires logging in again
  if (localStorage.getItem(TOKEN_KEY)) {
    localStorage.removeItem(TOKEN_KEY);
  }
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  localStorage.removeItem(TOKEN_KEY);
  if (token) sessionStorage.setItem(TOKEN_KEY, token);
  else sessionStorage.removeItem(TOKEN_KEY);
}

async function request(path, options = {}) {
  const baseUrl = getApiBaseUrl();
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  login: (identifier, password) =>
    request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    }),
  register: (payload) =>
    request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  me: () => request('/api/auth/me'),
  updateProfile: (payload) =>
    request('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  createEmployee: (payload) =>
    request('/api/employees', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  bulkCreateEmployees: (employees) =>
    request('/api/employees/bulk', {
      method: 'POST',
      body: JSON.stringify({ employees }),
    }),
  updateEmployee: (id, payload) =>
    request(`/api/employees/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getDashboardStats: (days = 14) => request(`/api/dashboard/stats?days=${days}`),
  getHRAnalytics: (params = {}) => {
    const qs = new URLSearchParams(
      Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''))
    ).toString();
    return request(`/api/hr/analytics${qs ? `?${qs}` : ''}`);
  },
  getEmployeePerforma: (id, params = {}) => {
    const qs = new URLSearchParams(
      Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''))
    ).toString();
    return request(`/api/hr/employees/${id}/performa${qs ? `?${qs}` : ''}`);
  },
  applyEmployeeIncrement: (id, incrementPct) =>
    request(`/api/hr/employees/${id}/increment`, {
      method: 'POST',
      body: JSON.stringify({ incrementPct }),
    }),
  toggleEmployeeLeft: (id, restore = false) =>
    request(`/api/hr/employees/${id}/left`, {
      method: 'PATCH',
      body: JSON.stringify({ restore }),
    }),
  getMonthlyHRReport: (month) =>
    request(`/api/hr/reports/monthly${month ? `?month=${encodeURIComponent(month)}` : ''}`),
  getEmployees: (date) => request(`/api/employees${date ? `?date=${encodeURIComponent(date)}` : ''}`),
  getPermissions: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/api/permissions${qs ? `?${qs}` : ''}`);
  },
  getOrgLeaders: () => request('/api/org/leaders'),
  createPermission: (payload) =>
    request('/api/permissions', { method: 'POST', body: JSON.stringify(payload) }),
  decidePermission: (id, payload) =>
    request(`/api/permissions/${id}/decision`, { method: 'PATCH', body: JSON.stringify(payload) }),
  getEmployeeDetails: (idOrCode, month) =>
    request(
      `/api/employees/${encodeURIComponent(idOrCode)}/details${
        month ? `?month=${encodeURIComponent(month)}` : ''
      }`
    ),
  adjustEmployeeProfile: (idOrCode, payload) =>
    request(`/api/employees/${encodeURIComponent(idOrCode)}/adjustments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAttendance: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.date) qs.set('date', params.date);
    if (params.employeeId) qs.set('employeeId', String(params.employeeId));
    const q = qs.toString();
    return request(`/api/attendance${q ? `?${q}` : ''}`);
  },
  markAttendance: (payload) =>
    request('/api/attendance/mark', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  bulkMarkAttendance: (date, entries) =>
    request('/api/attendance/bulk', {
      method: 'POST',
      body: JSON.stringify({ date, entries }),
    }),
  getNotifications: () => request('/api/notifications'),
  markNotificationRead: (id) =>
    request(`/api/notifications/${id}/read`, { method: 'PATCH' }),
  markAllNotificationsRead: () =>
    request('/api/notifications/read-all', { method: 'PATCH' }),
  getLeaves: (arg) => {
    const params = typeof arg === 'string' ? { status: arg } : arg || {};
    const qs = new URLSearchParams(
      Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''))
    ).toString();
    return request(`/api/leaves${qs ? `?${qs}` : ''}`);
  },
  applyLeave: (payload) =>
    request('/api/leaves', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  reviewLeave: (id, status, reviewNote = '') =>
    request(`/api/leaves/${id}/review`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reviewNote }),
    }),
  getAttendanceCorrections: (arg) => {
    const params = typeof arg === 'string' ? { status: arg } : arg || {};
    const qs = new URLSearchParams(
      Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''))
    ).toString();
    return request(`/api/attendance-corrections${qs ? `?${qs}` : ''}`);
  },
  createAttendanceCorrection: (payload) =>
    request('/api/attendance-corrections', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  reviewAttendanceCorrection: (id, status, reviewNote = '') =>
    request(`/api/attendance-corrections/${id}/review`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reviewNote }),
    }),
  getHolidays: () => request('/api/holidays'),
  createHoliday: (payload) =>
    request('/api/holidays', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteHoliday: (id) =>
    request(`/api/holidays/${id}`, {
      method: 'DELETE',
    }),
  getSettings: () => request('/api/settings'),
  saveSettings: (settings) =>
    request('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({ settings }),
    }),
  getShifts: () => request('/api/shifts'),
  createShift: (payload) =>
    request('/api/shifts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateShift: (id, payload) =>
    request(`/api/shifts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  assignEmployeeShift: (idOrBulk, payload) =>
    request(`/api/employees/${idOrBulk}/shift`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getExportData: (month, department = 'all') =>
    request(
      `/api/attendance/export?month=${encodeURIComponent(month)}&department=${encodeURIComponent(
        department
      )}&format=json`
    ),
  downloadExportCsv: async (month, department = 'all') => {
    const baseUrl = getApiBaseUrl();
    const token = getToken();
    const res = await fetch(
      `${baseUrl}/api/attendance/export?month=${encodeURIComponent(
        month
      )}&department=${encodeURIComponent(department)}&format=csv`,
      { headers: token ? { Authorization: `Bearer ${token}` } : {} }
    );
    if (!res.ok) throw new Error('Failed to export CSV');
    const blob = await res.blob();
    const filename = `attendance-${month}${department !== 'all' ? `-${department}` : ''}.csv`;
    await shareOrDownloadFile(blob, filename, 'HRAMS Attendance Export');
  },
};
