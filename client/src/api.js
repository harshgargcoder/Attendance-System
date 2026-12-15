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
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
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
  login: (email, password) =>
    request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  register: (payload) =>
    request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  me: () => request('/api/auth/me'),
  getDashboardStats: (days = 14) => request(`/api/dashboard/stats?days=${days}`),
  getStudents: (date) => request(`/api/students${date ? `?date=${encodeURIComponent(date)}` : ''}`),
  getAttendance: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.date) qs.set('date', params.date);
    if (params.studentId) qs.set('studentId', String(params.studentId));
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
  getLeaves: (status) => request(`/api/leaves${status ? `?status=${encodeURIComponent(status)}` : ''}`),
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
};
