import { useState } from 'react';
import {
  ShieldCheck,
  UserCheck,
  Settings2,
  CheckCircle2,
  Eye,
  EyeOff,
  LogIn,
  UserPlus,
  Mail,
  Lock,
  CalendarCheck,
  Users,
  Umbrella,
  BarChart3,
  Link2,
  Search,
} from 'lucide-react';
import { api, getApiBaseUrl, setApiBaseUrl, setToken } from '../api';
import BrandLogo from './BrandLogo';

export default function AuthScreen({ onAuthSuccess }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('hr@company.com');
  const [password, setPassword] = useState('hr1234');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [role] = useState('hr');
  const [employeeCode, setEmployeeCode] = useState('');
  const [department, setDepartment] = useState('Human Resources');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showForgotHint, setShowForgotHint] = useState(false);

  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverUrl, setServerUrl] = useState(getApiBaseUrl());
  const [serverSaved, setServerSaved] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data =
        mode === 'login'
          ? await api.login(email, password)
          : await api.register({ name, email, password, role, employeeCode, department });
      setToken(data.token);
      onAuthSuccess(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (type) => {
    setMode('login');
    setError('');
    if (type === 'hr') {
      setEmail('hr@company.com');
      setPassword('hr1234');
    } else if (type === 'guard') {
      setEmail('YYF-301');
      setPassword('guard123');
    } else {
      setEmail('YY-101');
      setPassword('admin123');
    }
  };

  const saveServerUrl = () => {
    setApiBaseUrl(serverUrl);
    setServerSaved(true);
    setTimeout(() => setServerSaved(false), 2000);
  };

  const features = [
    { icon: CalendarCheck, label: 'Attendance Tracking' },
    { icon: Users, label: 'Employee Management' },
    { icon: Umbrella, label: 'Leave Management' },
    { icon: BarChart3, label: 'Reports & Analytics' },
  ];

  return (
    <div className="min-h-screen w-full bg-slate-950 relative overflow-hidden flex flex-col justify-center px-4 py-6 sm:px-8 lg:px-16 xl:px-24 pt-safe pb-safe">
      {/* Live Cinematic Campus Backdrop (Ken Burns Pan & Zoom) */}
      <img
        src="/campus-bg.jpg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover object-bottom animate-ken-burns opacity-75"
      />

      {/* Deep Indigo-Violet Cinema Gradient Overlay */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-slate-950/90 via-indigo-950/75 to-violet-900/70" />

      {/* Drifting Aurora Light Waves */}
      <div className="pointer-events-none absolute -top-28 -left-24 w-[32rem] h-[32rem] rounded-full bg-indigo-500/25 blur-3xl animate-aurora" />
      <div
        className="pointer-events-none absolute -bottom-32 -right-24 w-[34rem] h-[34rem] rounded-full bg-violet-500/30 blur-3xl animate-aurora"
        style={{ animationDelay: '-8s' }}
      />

      {/* Floating Ambient Light Motes */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {[
          { left: '12%', bottom: '18%', delay: '0s', size: 'w-2 h-2' },
          { left: '24%', bottom: '10%', delay: '2.2s', size: 'w-1.5 h-1.5' },
          { left: '38%', bottom: '22%', delay: '4.1s', size: 'w-2.5 h-2.5' },
          { left: '54%', bottom: '14%', delay: '1.5s', size: 'w-1.5 h-1.5' },
          { left: '72%', bottom: '20%', delay: '3.4s', size: 'w-2 h-2' },
          { left: '85%', bottom: '12%', delay: '5.2s', size: 'w-1.5 h-1.5' },
        ].map((p, idx) => (
          <span
            key={idx}
            style={{ left: p.left, bottom: p.bottom, animationDelay: p.delay }}
            className={`absolute rounded-full bg-violet-200/70 blur-[1px] animate-spark ${p.size}`}
          />
        ))}
      </div>

      {/* Flowing Indigo / Violet / Lavender Waves Matching Reference Image */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {/* Top-Right Sweeping Lavender-Violet Arc */}
        <svg
          viewBox="0 0 700 420"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="absolute -top-6 -right-10 w-[55vw] max-w-[760px] h-auto animate-wind-slow opacity-70"
        >
          <path
            d="M220 0C360 120 510 175 700 110V0H220Z"
            fill="url(#topRightArc)"
          />
          <path
            d="M140 0C310 155 500 225 700 155"
            stroke="#DDD6FE"
            strokeOpacity="0.32"
            strokeWidth="1.5"
          />
          <defs>
            <linearGradient id="topRightArc" x1="220" y1="0" x2="700" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#6D28D9" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#A78BFA" stopOpacity="0.55" />
            </linearGradient>
          </defs>
        </svg>

        {/* Bottom-Left Overlapping Deep Indigo & Electric Violet Curves */}
        <svg
          viewBox="0 0 820 420"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="absolute -bottom-6 -left-10 w-[62vw] max-w-[820px] h-auto animate-wind-fast opacity-90"
        >
          <path
            d="M0 90C155 110 250 250 430 355C530 412 630 420 710 420H0V90Z"
            fill="url(#blWaveBack)"
          />
          <path
            d="M0 215C165 215 290 315 470 420H0V215Z"
            fill="url(#blWaveFront)"
          />
          <path
            d="M0 190C180 205 310 310 500 420"
            stroke="#C4B5FD"
            strokeOpacity="0.55"
            strokeWidth="1.5"
          />
          <defs>
            <linearGradient id="blWaveBack" x1="0" y1="90" x2="540" y2="420" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#4338CA" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#312E81" stopOpacity="0.85" />
            </linearGradient>
            <linearGradient id="blWaveFront" x1="0" y1="215" x2="450" y2="420" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#7C3AED" stopOpacity="0.92" />
              <stop offset="60%" stopColor="#5B21B6" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#3730A3" stopOpacity="0.9" />
            </linearGradient>
          </defs>
        </svg>

        {/* Bottom-Right Soft Periwinkle-Lavender Curve */}
        <svg
          viewBox="0 0 760 360"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="absolute -bottom-4 -right-8 w-[58vw] max-w-[760px] h-auto animate-wind-slow opacity-75"
        >
          <path
            d="M120 360C320 275 510 195 760 85V360H120Z"
            fill="url(#brLavenderWave)"
          />
          <path
            d="M90 360C300 265 505 180 760 65"
            stroke="#E0E7FF"
            strokeOpacity="0.4"
            strokeWidth="1.4"
          />
          <defs>
            <linearGradient id="brLavenderWave" x1="120" y1="360" x2="760" y2="85" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#818CF8" stopOpacity="0.35" />
              <stop offset="55%" stopColor="#A78BFA" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#C4B5FD" stopOpacity="0.7" />
            </linearGradient>
          </defs>
        </svg>
      </div>

      {/* Desktop Top-Left Brand Header (pinned to full-page padding) */}
      <div className="hidden lg:flex items-center gap-3.5 absolute top-8 left-16 xl:left-24 z-10 text-white">
        <BrandLogo size="md" className="ring-1 ring-white/25" />
        <span className="text-xl font-bold tracking-tight">HRAMS</span>
        <span className="text-white/30">|</span>
        <span className="text-sm text-indigo-100/90 font-medium">
          HR &amp; Attendance Management System
        </span>
      </div>

      <div className="relative z-10 w-full max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Desktop Left Hero Section */}
        <div className="hidden lg:flex lg:col-span-6 flex-col justify-center text-white space-y-7">
          <div className="space-y-4">
            <h1 className="text-[48px] xl:text-[56px] font-bold tracking-tight leading-[1.12]">
              Manage People, <br />
              Attendance &amp; <span className="text-violet-400">Workforce</span>
            </h1>
            <p className="text-lg text-indigo-100/85 max-w-[520px] leading-relaxed">
              A simple and organized solution for attendance, leaves, gate passes and employee
              management.
            </p>
          </div>

          <div className="grid grid-cols-4 gap-4 max-w-[580px] pt-2">
            {features.map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.label}
                  className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 py-5 px-3 flex flex-col items-center text-center gap-2.5 hover:bg-white/15 transition"
                >
                  <div className="p-2.5 rounded-xl bg-white/10 text-violet-200">
                    <Icon className="w-6 h-6" />
                  </div>
                  <span className="text-xs font-semibold text-indigo-100 leading-snug">
                    {f.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Mobile Top Branding */}
        <div className="lg:hidden flex flex-col items-center text-center text-white space-y-2.5 pt-2">
          <div className="flex items-center gap-3">
            <BrandLogo size="xl" className="ring-2 ring-white/25" />
            <span className="text-3xl font-extrabold tracking-tight">HRAMS</span>
          </div>
          <p className="text-sm text-indigo-200 font-medium">
            HR &amp; Attendance Management System
          </p>
          <p className="text-lg font-bold pt-1">
            Manage People, Attendance &amp; <span className="text-violet-300">Workforce</span>
          </p>
        </div>

        {/* Right Login / Register Card (Web & Mobile) */}
        <div className="lg:col-span-6 w-full max-w-[540px] mx-auto lg:ml-auto lg:mr-0 bg-white rounded-3xl shadow-2xl border border-white/60 overflow-hidden">
          <div className="p-7 sm:p-9 space-y-5">
            {/* Card Header */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3.5">
                <BrandLogo size="xl" />
                <div>
                  <h2 className="text-2xl font-extrabold text-slate-900 leading-none">HRAMS</h2>
                  <p className="text-sm text-slate-500 mt-1.5">
                    HR &amp; Attendance Management System
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowServerConfig((v) => !v)}
                title="Configure API Server URL (for Mobile APK)"
                className={`p-2.5 rounded-xl border transition ${
                  showServerConfig
                    ? 'bg-indigo-50 border-indigo-200 text-indigo-600'
                    : 'bg-slate-50 border-slate-200 text-slate-500 hover:text-indigo-600'
                }`}
              >
                <Settings2 className="w-5 h-5" />
              </button>
            </div>

            {/* Collapsible API Server URL (for Android/iOS APK) */}
            {showServerConfig && (
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                  <Link2 className="w-3.5 h-3.5 text-indigo-600" />
                  API Server URL (leave blank for same-origin web)
                </label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={serverUrl}
                    onChange={(e) => setServerUrl(e.target.value)}
                    placeholder="http://192.168.1.10:5000"
                    className="flex-1 text-xs px-3 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={saveServerUrl}
                    className="px-3.5 py-2 text-xs font-semibold bg-indigo-600 text-white rounded-xl hover:bg-indigo-700"
                  >
                    {serverSaved ? <CheckCircle2 className="w-4 h-4" /> : 'Save'}
                  </button>
                </div>
              </div>
            )}

            {/* Sign In / Create Account Tabs */}
            <div className="flex rounded-xl bg-slate-100 p-1.5">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`flex-1 inline-flex items-center justify-center gap-2 py-2.5 text-sm font-semibold rounded-lg transition ${
                  mode === 'login'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LogIn className="w-4 h-4" />
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`flex-1 inline-flex items-center justify-center gap-2 py-2.5 text-sm font-semibold rounded-lg transition ${
                  mode === 'register'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserPlus className="w-4 h-4" />
                Create Account
              </button>
            </div>

            {/* Quick Demo Switcher */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => fillDemo('hr')}
                className="flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border border-indigo-200 bg-indigo-50/80 text-indigo-700 text-xs font-semibold hover:bg-indigo-100 transition"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                HR
              </button>
              <button
                type="button"
                onClick={() => fillDemo('employee')}
                className="flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border border-emerald-200 bg-emerald-50/80 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 transition"
              >
                <UserCheck className="w-4 h-4 shrink-0" />
                Employee
              </button>
              <button
                type="button"
                onClick={() => fillDemo('guard')}
                className="flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border border-amber-200 bg-amber-50/80 text-amber-800 text-xs font-semibold hover:bg-amber-100 transition"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                Security
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === 'register' && (
                <>
                  <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-800 text-[11px] font-medium">
                    Employee accounts are created by HR. Register here to create an HR account.
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Jordan Taylor"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        HR Code
                      </label>
                      <input
                        type="text"
                        value={employeeCode}
                        onChange={(e) => setEmployeeCode(e.target.value)}
                        placeholder="HR-002"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Department
                      </label>
                      <input
                        type="text"
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>
                </>
              )}

              <div>
                <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 mb-1.5">
                  <Mail className="w-4 h-4 text-slate-500" />
                  <span>{mode === 'login' ? 'Employee Code or Email' : 'Email Address'}</span>
                </label>
                <div className="relative">
                  <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={mode === 'login' ? 'text' : 'email'}
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={mode === 'login' ? 'YY-101 or hr@company.com' : 'you@company.com'}
                    className="w-full pl-11 pr-4 py-3 rounded-xl border border-slate-300 text-base focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 mb-1.5">
                  <Lock className="w-4 h-4 text-slate-500" />
                  <span>Password</span>
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-4 pr-11 py-3 rounded-xl border border-slate-300 text-base focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    title={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-5 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 disabled:opacity-60 text-white font-semibold rounded-xl text-base shadow-md transition"
              >
                <LogIn className="w-5 h-5" />
                {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
              </button>
            </form>

            {mode === 'login' && (
              <div className="text-center space-y-2">
                <button
                  type="button"
                  onClick={() => setShowForgotHint((v) => !v)}
                  className="text-sm font-semibold text-indigo-600 hover:underline"
                >
                  Forgot Password?
                </button>
                {showForgotHint && (
                  <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                    Contact HR (<code>hr@company.com</code> / <code>HR-001</code>) to reset your
                    password. New employees use temporary password <code>admin123</code>.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
