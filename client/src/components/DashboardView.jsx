import { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Users,
  CheckCircle2,
  XCircle,
  Clock,
  TrendingUp,
  CalendarCheck,
  Sparkles,
} from 'lucide-react';
import { api } from '../api';

const PIE_COLORS = ['#10b981', '#f43f5e'];

function StatCard({ title, value, subtitle, icon: Icon, accent }) {
  const accents = {
    indigo: 'bg-indigo-50 text-indigo-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    rose: 'bg-rose-50 text-rose-600',
    amber: 'bg-amber-50 text-amber-600',
  };
  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex items-start justify-between gap-3">
      <div>
        <p className="text-xs font-medium text-slate-500">{title}</p>
        <p className="text-2xl font-bold text-slate-900 mt-1">{value}</p>
        {subtitle && <p className="text-xs text-slate-500 mt-1">{subtitle}</p>}
      </div>
      <div className={`p-2.5 rounded-xl ${accents[accent] || accents.indigo}`}>
        <Icon className="w-5 h-5" />
      </div>
    </div>
  );
}

export default function DashboardView({ user, onNavigate }) {
  const [stats, setStats] = useState(null);
  const [days, setDays] = useState(14);
  const [loading, setLoading] = useState(true);
  const [marking, setMarking] = useState(false);
  const [feedback, setFeedback] = useState('');

  const loadStats = async () => {
    setLoading(true);
    try {
      const data = await api.getDashboardStats(days);
      setStats(data);
    } catch (err) {
      setFeedback(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStats();
  }, [days]);

  const handleQuickMarkPresent = async () => {
    setMarking(true);
    setFeedback('');
    try {
      await api.markAttendance({ status: 'present' });
      setFeedback('Marked present for today!');
      await loadStats();
    } catch (err) {
      setFeedback(err.message);
    } finally {
      setMarking(false);
    }
  };

  if (loading && !stats) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 bg-white rounded-2xl border border-slate-200" />
        ))}
      </div>
    );
  }

  if (!stats) return null;

  const isTeacher = user.role === 'teacher';
  const { summary, dailyTrend = [], statusBreakdown = [], studentRates = [] } = stats;

  return (
    <div className="space-y-6">
      {/* Header & Range Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {isTeacher ? 'Class Attendance Dashboard' : 'My Attendance Dashboard'}
          </h2>
          <p className="text-sm text-slate-500">
            Overview and analytics as of {stats.today}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {[7, 14, 30].map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                days === d
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              {d} Days
            </button>
          ))}
        </div>
      </div>

      {/* Student Quick Check-In Banner */}
      {!isTeacher && (
        <div className="bg-gradient-to-r from-indigo-600 to-indigo-500 rounded-2xl p-5 text-white shadow-md flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-indigo-100 text-xs font-semibold uppercase tracking-wider">
              <Sparkles className="w-4 h-4" />
              Today&apos;s Status: {summary.todayStatus}
            </div>
            <h3 className="text-lg font-bold mt-1">
              {summary.todayStatus === 'present'
                ? 'You are marked Present today'
                : summary.todayStatus === 'absent'
                ? 'Marked Absent by Teacher'
                : 'Ready to check in for today?'}
            </h3>
            <p className="text-xs text-indigo-100 mt-0.5">
              Students can mark themselves Present only. Need time off? Apply for leave.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {summary.todayStatus === 'unmarked' && (
              <button
                onClick={handleQuickMarkPresent}
                disabled={marking}
                className="px-4 py-2.5 bg-white text-indigo-700 font-semibold text-sm rounded-xl hover:bg-indigo-50 transition shadow-sm disabled:opacity-60"
              >
                {marking ? 'Marking...' : 'Mark Present Now'}
              </button>
            )}
            <button
              onClick={() => onNavigate('leaves')}
              className="px-4 py-2.5 bg-indigo-700/60 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl border border-white/20 transition"
            >
              Apply for Leave
            </button>
          </div>
        </div>
      )}

      {feedback && (
        <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs font-medium">
          {feedback}
        </div>
      )}

      {/* KPI Cards */}
      {isTeacher ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            title="Total Students"
            value={summary.totalStudents}
            subtitle={`${summary.unmarkedToday} unmarked today`}
            icon={Users}
            accent="indigo"
          />
          <StatCard
            title="Present Today"
            value={summary.presentToday}
            subtitle={`${summary.absentToday} absent today`}
            icon={CheckCircle2}
            accent="emerald"
          />
          <StatCard
            title="Overall Rate"
            value={`${summary.overallRate}%`}
            subtitle="All recorded sessions"
            icon={TrendingUp}
            accent="indigo"
          />
          <StatCard
            title="Pending Leaves"
            value={summary.pendingLeaves}
            subtitle="Awaiting confirmation"
            icon={Clock}
            accent="amber"
          />
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            title="Attendance Rate"
            value={`${summary.attendanceRate}%`}
            subtitle={`${summary.totalDays} total sessions`}
            icon={TrendingUp}
            accent="indigo"
          />
          <StatCard
            title="Days Present"
            value={summary.presentDays}
            subtitle="Confirmed sessions"
            icon={CheckCircle2}
            accent="emerald"
          />
          <StatCard
            title="Days Absent"
            value={summary.absentDays}
            subtitle="Recorded absences"
            icon={XCircle}
            accent="rose"
          />
          <StatCard
            title="Leave Requests"
            value={summary.pendingLeaves}
            subtitle={`${summary.approvedLeaves} approved`}
            icon={CalendarCheck}
            accent="amber"
          />
        </div>
      )}

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Trend Graph */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {isTeacher ? 'Daily Attendance Trend' : 'My Attendance Trend'}
              </h3>
              <p className="text-xs text-slate-500">
                {isTeacher ? 'Present vs Absent counts over time' : 'Present (1) vs Absent (0) per day'}
              </p>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailyTrend} margin={{ top: 8, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="presentGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="absentGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#f43f5e" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area
                  type="monotone"
                  dataKey="present"
                  name="Present"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  fill="url(#presentGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="absent"
                  name="Absent"
                  stroke="#f43f5e"
                  strokeWidth={2}
                  fill="url(#absentGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Donut Breakdown */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col">
          <h3 className="text-sm font-bold text-slate-900">Overall Distribution</h3>
          <p className="text-xs text-slate-500 mb-2">Total Present vs Absent ratio</p>
          <div className="h-56 w-full flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={statusBreakdown}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={78}
                  paddingAngle={4}
                >
                  {statusBreakdown.map((entry, index) => (
                    <Cell key={entry.name} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Teacher Student-Wise Bar Chart */}
      {isTeacher && studentRates.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-slate-900">Student Attendance Rate (%)</h3>
            <p className="text-xs text-slate-500">Individual attendance percentage across all sessions</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={studentRates} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip
                  formatter={(value) => [`${value}%`, 'Attendance Rate']}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="rate" name="Attendance %" fill="#4f46e5" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
