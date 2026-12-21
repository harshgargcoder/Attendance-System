import { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  Calendar,
  Star,
  Building,
  Search,
  Plus,
  ChevronLeft,
  ChevronRight,
  Trash2,
} from 'lucide-react';
import { api } from '../api';
import Pagination from './Pagination';

const TYPE_STYLES = {
  'Public Holiday': 'bg-indigo-100 text-indigo-700',
  'National Holiday': 'bg-sky-100 text-sky-700',
  'Festival Holiday': 'bg-amber-100 text-amber-800',
  'Restricted Holiday': 'bg-purple-100 text-purple-700',
  'Optional Holiday': 'bg-emerald-100 text-emerald-700',
  'Plant Shutdown': 'bg-rose-100 text-rose-700',
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function HolidayCalendarView() {
  const [holidays, setHolidays] = useState([]);
  const [birthdays, setBirthdays] = useState([]);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('all');
  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;

  useEffect(() => {
    setPage(1);
  }, [search, yearFilter, deptFilter, activeTab]);
  const [typeFilter, setTypeFilter] = useState('all');
  const [calMonth, setCalMonth] = useState(new Date().toISOString().slice(0, 7));

  const [showAddForm, setShowAddForm] = useState(false);
  const [form, setForm] = useState({
    title: '',
    date: '',
    type: 'Public Holiday',
    applicableTo: 'All Departments',
  });
  const [saving, setSaving] = useState(false);
  const [syncingGoogle, setSyncingGoogle] = useState(false);
  const [error, setError] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [hRes, dRes] = await Promise.all([api.getHolidays(), api.getDashboardStats(30)]);
      setHolidays(hRes.holidays || []);
      setBirthdays(hRes.birthdays || []);
      setEvents(dRes.operations?.upcomingEvents || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleAddHoliday = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api.createHoliday(form);
      setForm({ title: '', date: '', type: 'Public Holiday', applicableTo: 'All Departments' });
      setShowAddForm(false);
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteHoliday = async (id) => {
    try {
      await api.deleteHoliday(id);
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSyncGoogleIndianHolidays = async () => {
    setSyncingGoogle(true);
    setError('');
    try {
      await api.syncGoogleIndianHolidays();
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSyncingGoogle(false);
    }
  };

  const totalHolidays = holidays.length;
  const publicCount = holidays.filter(
    (h) => h.type === 'Public Holiday' || h.type === 'National Holiday'
  ).length;
  const restrictedCount = holidays.filter((h) => h.type === 'Restricted Holiday').length;
  const optionalCount = holidays.filter(
    (h) => h.type === 'Optional Holiday' || h.type === 'Festival Holiday'
  ).length;
  const shutdownCount = holidays.filter((h) => h.type === 'Plant Shutdown').length;

  const years = Array.from(
    new Set(holidays.map((h) => String(h.date || '').slice(0, 4)).filter(Boolean))
  ).sort();
  const types = Array.from(new Set(holidays.map((h) => h.type).filter(Boolean)));
  const depts = Array.from(
    new Set(holidays.map((h) => h.applicable_to || 'All Departments').filter(Boolean))
  );

  const todayISO = new Date().toISOString().slice(0, 10);
  const currentYM = todayISO.slice(0, 7);

  const filtered = holidays
    .filter((h) => {
      if (activeTab === 'optional' && !['Optional Holiday', 'Festival Holiday'].includes(h.type))
        return false;
      if (activeTab === 'shutdown' && h.type !== 'Plant Shutdown') return false;
      if (yearFilter !== 'all' && !String(h.date).startsWith(yearFilter)) return false;
      if (deptFilter !== 'all' && (h.applicable_to || 'All Departments') !== deptFilter) return false;
      if (typeFilter !== 'all' && h.type !== typeFilter) return false;
      const q = search.trim().toLowerCase();
      if (q && !h.title.toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((a, b) => {
      const da = String(a.date || '').slice(0, 10);
      const db = String(b.date || '').slice(0, 10);
      const aCur = da.startsWith(currentYM);
      const bCur = db.startsWith(currentYM);
      if (aCur !== bCur) return aCur ? -1 : 1; // Current month & year ALWAYS at top
      const aUp = da >= todayISO;
      const bUp = db >= todayISO;
      if (aUp !== bUp) return aUp ? -1 : 1; // Upcoming before past
      return aUp ? da.localeCompare(db) : db.localeCompare(da);
    });

  // Mini Calendar computation
  const [calYear, calMon] = calMonth.split('-').map(Number);
  const holidayDateSet = useMemo(() => new Set(holidays.map((h) => h.date)), [holidays]);
  const birthdayMap = useMemo(() => {
    const map = new Map();
    for (const b of birthdays) {
      if (!b.date_of_birth) continue;
      const mmdd = String(b.date_of_birth).slice(5, 10);
      if (!mmdd) continue;
      const list = map.get(mmdd) || [];
      list.push(b);
      map.set(mmdd, list);
    }
    return map;
  }, [birthdays]);
  const todayStr = new Date().toISOString().slice(0, 10);

  const calCells = useMemo(() => {
    const first = new Date(calYear, calMon - 1, 1);
    const daysInMon = new Date(calYear, calMon, 0).getDate();
    const offset = first.getDay();
    const cells = [];
    for (let i = 0; i < offset; i++) cells.push(null);
    for (let d = 1; d <= daysInMon; d++) {
      const iso = `${calYear}-${String(calMon).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, date: iso });
    }
    return cells;
  }, [calYear, calMon]);

  const shiftCalMonth = (delta) => {
    const d = new Date(calYear, calMon - 1 + delta, 1);
    setCalMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const calTitle = new Date(calYear, calMon - 1, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Holiday &amp; Calendar</h2>
        <p className="text-sm text-slate-500">
          Manage company holidays, weekly offs, optional holidays and important dates.
        </p>
      </div>

      {/* 5 KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
          <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
            <CalendarDays className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Total Holidays</p>
            <p className="text-lg font-bold text-slate-900">{totalHolidays}</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
          <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Public Holidays</p>
            <p className="text-lg font-bold text-slate-900">{publicCount}</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
          <div className="p-2 rounded-xl bg-sky-50 text-sky-600">
            <Calendar className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Restricted Holidays</p>
            <p className="text-lg font-bold text-slate-900">{restrictedCount}</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
          <div className="p-2 rounded-xl bg-amber-50 text-amber-600">
            <Star className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Optional Holidays</p>
            <p className="text-lg font-bold text-slate-900">{optionalCount}</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex items-center gap-3">
          <div className="p-2 rounded-xl bg-rose-50 text-rose-600">
            <Building className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Plant Shutdown</p>
            <p className="text-lg font-bold text-slate-900">{shutdownCount}</p>
          </div>
        </div>
      </div>

      {/* 4 Sub-Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'all', label: 'Holidays' },
          { id: 'weekly', label: 'Weekly Offs' },
          { id: 'optional', label: 'Optional Holidays' },
          { id: 'shutdown', label: 'Plant Shutdown' },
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

      {/* Filter Bar + Add Holiday */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col lg:flex-row gap-2.5 items-stretch lg:items-center">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search holiday (e.g. Christmas)..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <select
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
        >
          <option value="all">All Years</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
        >
          <option value="all">All Departments</option>
          {depts.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
        >
          <option value="all">All Types</option>
          {types.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={handleSyncGoogleIndianHolidays}
          disabled={syncingGoogle}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white text-xs font-semibold transition shrink-0"
        >
          <Star className="w-3.5 h-3.5" />
          {syncingGoogle ? 'Syncing...' : 'Sync Indian Festivals'}
        </button>
        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition shrink-0"
        >
          <Plus className="w-4 h-4" />
          {showAddForm ? 'Close' : 'Add Holiday'}
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {showAddForm && (
        <form
          onSubmit={handleAddHoliday}
          className="bg-white rounded-2xl border border-indigo-200 p-5 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
        >
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Holiday Title *
            </label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Independence Day"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Date *</label>
            <input
              type="date"
              required
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Type</label>
            <select
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
            >
              <option value="Public Holiday">Public Holiday</option>
              <option value="National Holiday">National Holiday</option>
              <option value="Festival Holiday">Festival Holiday</option>
              <option value="Restricted Holiday">Restricted Holiday</option>
              <option value="Optional Holiday">Optional Holiday</option>
              <option value="Plant Shutdown">Plant Shutdown</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Applicable To
            </label>
            <input
              type="text"
              value={form.applicableTo}
              onChange={(e) => setForm({ ...form, applicableTo: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
          >
            {saving ? 'Saving...' : 'Save Holiday'}
          </button>
        </form>
      )}

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left 2/3: Holiday List or Weekly Offs */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          {activeTab === 'weekly' ? (
            <div className="p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Company Weekly Offs</h3>
              <p className="text-xs text-slate-500">
                Standard weekly off schedule for all departments:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-100">
                  <p className="text-sm font-bold text-indigo-900">Sunday</p>
                  <p className="text-xs text-indigo-700 mt-0.5">Full Weekly Off — All Departments</p>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-sm font-bold text-slate-800">Monday – Saturday</p>
                  <p className="text-xs text-slate-500 mt-0.5">Working Days (09:00 AM – 05:30 PM)</p>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Holiday List {yearFilter !== 'all' ? `(${yearFilter})` : ''}
                </h3>
              </div>
              {loading ? (
                <div className="p-8 text-center text-sm text-slate-500">Loading holidays...</div>
              ) : filtered.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">No holidays found.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold text-slate-500 uppercase">
                        <th className="py-3 px-4">#</th>
                        <th className="py-3 px-4">Holiday Title</th>
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-4">Type</th>
                        <th className="py-3 px-4">Applicable To</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filtered
                        .slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
                        .map((h, idx) => (
                        <tr key={h.id} className="hover:bg-slate-50/60">
                          <td className="py-3 px-4 text-slate-400 font-semibold">
                            {(page - 1) * PAGE_SIZE + idx + 1}
                          </td>
                          <td className="py-3 px-4 font-bold text-slate-900">{h.title}</td>
                          <td className="py-3 px-4 font-semibold text-slate-700 whitespace-nowrap">
                            {h.date}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                                TYPE_STYLES[h.type] || 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {h.type}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-600">
                            {h.applicable_to || 'All Departments'}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700">
                              ✓ Active
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteHoliday(h.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                              title="Remove Holiday"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {!loading && filtered.length > 0 && (
                <Pagination
                  currentPage={page}
                  totalItems={filtered.length}
                  pageSize={PAGE_SIZE}
                  onPageChange={setPage}
                />
              )}
            </>
          )}
        </div>

        {/* Right 1/3: Mini Calendar + Upcoming Events */}
        <div className="space-y-5">
          {/* Mini Calendar */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-indigo-600" />
                <span className="text-sm font-bold text-slate-900">{calTitle}</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => shiftCalMonth(-1)}
                  className="p-1 rounded-lg hover:bg-slate-100 text-slate-600"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => shiftCalMonth(1)}
                  className="p-1 rounded-lg hover:bg-slate-100 text-slate-600"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[11px]">
              {WEEKDAYS.map((w) => (
                <div key={w} className="font-bold text-slate-400 py-1">
                  {w}
                </div>
              ))}
              {calCells.map((c, idx) => {
                if (!c) return <div key={`e-${idx}`} className="h-8" />;
                const isToday = c.date === todayStr;
                const isHoliday = holidayDateSet.has(c.date);
                const dayBirthdays = birthdayMap.get(c.date.slice(5, 10)) || [];
                const isBirthday = dayBirthdays.length > 0;
                const tip = [
                  isHoliday ? 'Holiday' : '',
                  ...dayBirthdays.map((b) => `🎂 ${b.name}'s Birthday`),
                ]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <div
                    key={c.date}
                    title={tip || undefined}
                    className={`h-8 rounded-lg flex items-center justify-center font-semibold relative ${
                      isToday
                        ? 'bg-indigo-600 text-white font-bold'
                        : isHoliday
                        ? 'bg-indigo-100 text-indigo-800 font-bold'
                        : isBirthday
                        ? 'bg-rose-100 text-rose-700 font-bold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {c.day}
                    {isBirthday && (
                      <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-rose-500" />
                    )}
                  </div>
                );
              })}
            </div>
            <div className="flex items-center gap-3 pt-2 border-t border-slate-100 text-[10px] text-slate-500 font-semibold">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded bg-indigo-100 inline-block" /> Holiday
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded bg-rose-100 border border-rose-300 inline-block" />{' '}
                Birthday
              </span>
            </div>
          </div>

          {/* Upcoming Events */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm space-y-3">
            <div className="flex items-center gap-2">
              <Star className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">Upcoming Events</h3>
            </div>
            <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
              {holidays
                .filter((h) => String(h.date || '').slice(0, 10) >= todayISO)
                .sort((a, b) => String(a.date).localeCompare(String(b.date)))
                .slice(0, 4)
                .map((h) => (
                <div key={`h-${h.id}`} className="py-2 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-bold text-slate-900">{h.title}</p>
                    <p className="text-[11px] text-slate-500">{h.date}</p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      TYPE_STYLES[h.type] || 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {h.type}
                  </span>
                </div>
              ))}
              {events.slice(0, 4).map((ev) => (
                <div key={ev.id} className="py-2 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{ev.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {ev.type} · {ev.event_date}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-semibold text-[10px]">
                    In {ev.days_away}d
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
