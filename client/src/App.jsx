import { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  ClipboardCheck,
  CalendarClock,
  LogOut,
  Building2,
  Bell,
  AlertTriangle,
  CheckCheck,
  DoorOpen,
  Search,
  RefreshCw,
  Clock,
  UserCog,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Users,
  ClipboardList,
  CalendarDays,
  BarChart3,
  Wallet,
  Settings,
  User,
  Lock,
  Pin,
  PinOff,
  SlidersHorizontal,
  ArrowUp,
  ArrowDown,
  Sun,
  Moon,
  Monitor,
  X,
  FolderOpen,
  HelpCircle,
  Inbox,
  Menu,
} from 'lucide-react';
import { api, getToken, setToken } from './api';
import AuthScreen from './components/AuthScreen';
import DashboardView from './components/DashboardView';
import AttendanceView from './components/AttendanceView';
import GatePassesView from './components/GatePassesView';
import LeavesView from './components/LeavesView';
import EmployeeProfileView from './components/EmployeeProfileView';
import EmployeeWorkspaceViews from './components/EmployeeWorkspaceViews';
import HRWorkspaceViews from './components/HRWorkspaceViews';
import EmployeeManagementView from './components/EmployeeManagementView';
import PayrollView from './components/PayrollView';
import SettingsPoliciesView from './components/SettingsPoliciesView';
import ProfileModal from './components/ProfileModal';
import BrandLogo from './components/BrandLogo';
import SecurityGuardPortal from './components/SecurityGuardPortal';

function formatLiveClock(date) {
  return date.toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const MENU_CONFIG_KEY = 'attendflow_hr_menu_config';
const THEME_KEY = 'attendflow_theme';

export default function App() {
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activeTab, setActiveTab] = useState(
    () => sessionStorage.getItem('hrams_active_tab') || 'dashboard'
  );
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    sessionStorage.setItem('hrams_active_tab', activeTab);
  }, [activeTab]);
  const [now, setNow] = useState(new Date());

  // Sidebar collapse / pin / customize / theme state
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarPinned, setSidebarPinned] = useState(true);
  const [showCustomizeMenu, setShowCustomizeMenu] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileProfileOpen, setMobileProfileOpen] = useState(false);
  const [hiddenMenuIds, setHiddenMenuIds] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(MENU_CONFIG_KEY) || '{}');
      return saved.hidden || [];
    } catch {
      return [];
    }
  });
  const [menuOrder, setMenuOrder] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(MENU_CONFIG_KEY) || '{}');
      return saved.order || null;
    } catch {
      return null;
    }
  });
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) || 'light');

  // Navbar quick employee code search (HR)
  const [navSearch, setNavSearch] = useState('');
  const [navSelectedEmp, setNavSelectedEmp] = useState(null);
  const [hrEmployees, setHrEmployees] = useState([]);

  // Sidebar & Navbar live summary data
  const [pendingLeavesCount, setPendingLeavesCount] = useState(0);
  const [empLateSummary, setEmpLateSummary] = useState(null);

  // Navbar HR notifications & user dropdown state
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [profileModalTab, setProfileModalTab] = useState(null);
  const [exitToast, setExitToast] = useState(false);
  const notifRef = useRef(null);
  const tabHistoryRef = useRef(['dashboard']);
  const lastBackTimeRef = useRef(0);

  useEffect(() => {
    const hist = tabHistoryRef.current;
    if (hist[hist.length - 1] !== activeTab) {
      hist.push(activeTab);
      if (hist.length > 20) hist.shift();
    }
  }, [activeTab]);

  const backStateRef = useRef({});
  backStateRef.current = {
    profileModalTab,
    showCustomizeMenu,
    mobileProfileOpen,
    mobileMenuOpen,
    notifOpen,
    activeTab,
  };

  // Shared Back handler for both Native Android Back Button and Browser popstate
  const handleAppBack = () => {
    const s = backStateRef.current;
    if (s.profileModalTab) {
      setProfileModalTab(null);
      return true;
    }
    if (s.showCustomizeMenu) {
      setShowCustomizeMenu(false);
      return true;
    }
    if (s.mobileProfileOpen) {
      setMobileProfileOpen(false);
      return true;
    }
    if (s.mobileMenuOpen) {
      setMobileMenuOpen(false);
      return true;
    }
    if (s.notifOpen) {
      setNotifOpen(false);
      return true;
    }

    if (
      sessionStorage.getItem('hrams_selected_emp_att') ||
      sessionStorage.getItem('hrams_selected_emp_mgmt')
    ) {
      sessionStorage.removeItem('hrams_selected_emp_att');
      sessionStorage.removeItem('hrams_selected_emp_mgmt');
      setNavSelectedEmp(null);
      window.dispatchEvent(new Event('hrams:clear-emp'));
      return true;
    }

    const hist = tabHistoryRef.current;
    if (hist.length > 1) {
      hist.pop();
      const prevTab = hist[hist.length - 1] || 'dashboard';
      setActiveTab(prevTab);
      return true;
    }

    if (s.activeTab !== 'dashboard') {
      setActiveTab('dashboard');
      return true;
    }

    const nowMs = Date.now();
    if (nowMs - lastBackTimeRef.current < 2000) {
      return false; // Allow app exit on second back press within 2s
    }
    lastBackTimeRef.current = nowMs;
    setExitToast(true);
    setTimeout(() => setExitToast(false), 2000);
    return true;
  };

  // Global Back Button Handler (Native Android bridge + Browser popstate)
  useEffect(() => {
    window.__hramsHandleBack = handleAppBack;
    window.history.pushState({ hramsGuard: true }, '');

    const handlePopState = () => {
      const handled = handleAppBack();
      if (handled) {
        window.history.pushState({ hramsGuard: true }, '');
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      delete window.__hramsHandleBack;
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    localStorage.setItem(THEME_KEY, theme);
    const root = document.documentElement;
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    const useDark = theme === 'dark' || (theme === 'system' && prefersDark);
    root.classList.toggle('dark', useDark);
  }, [theme]);

  useEffect(() => {
    api
      .me()
      .then((data) => setUser(data.user))
      .catch(() => setToken(null))
      .finally(() => setCheckingAuth(false));
  }, []);

  const loadShellData = async () => {
    if (!user || user.role === 'guard') return;
    try {
      const stats = await api.getDashboardStats(7);
      if (user.role === 'hr') {
        setPendingLeavesCount(Number(stats.summary?.pendingLeaves || 0));
        const [notifData, empData] = await Promise.all([
          api.getNotifications(),
          api.getEmployees().catch(() => ({ employees: [] })),
        ]);
        setNotifications(notifData.notifications || []);
        setUnreadCount(Number(notifData.unreadCount || 0));
        setHrEmployees(empData.employees || []);
      } else {
        setEmpLateSummary(stats.monthlyLateSummary || null);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (user?.role === 'guard') {
      if (!['guard_attendance', 'guard_gatepasses', 'guard_reports'].includes(activeTab)) {
        setActiveTab('guard_attendance');
      }
    }
  }, [user, activeTab]);

  useEffect(() => {
    if (user) {
      loadShellData();
    } else {
      setNotifications([]);
      setUnreadCount(0);
      setPendingLeavesCount(0);
      setEmpLateSummary(null);
    }
  }, [user, activeTab, refreshKey]);

  const handleMarkRead = async (id) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: 1 } : n)));
    setUnreadCount((c) => Math.max(c - 1, 0));
    try {
      await api.markNotificationRead(id);
    } catch {
      loadShellData();
    }
  };

  const handleMarkAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
    setUnreadCount(0);
    try {
      await api.markAllNotificationsRead();
    } catch {
      loadShellData();
    }
  };

  const openEmployeeDetails = (codeOrId) => {
    if (!codeOrId || !isHR) return;
    const val = String(codeOrId);
    sessionStorage.setItem('hrams_selected_emp_att', val);
    setNavSelectedEmp(val);
    setActiveTab('attendance');
  };

  const navSearchQuery = navSearch.trim().toLowerCase();
  const navSearchResults = navSearchQuery
    ? hrEmployees
        .filter(
          (emp) =>
            (emp.employee_code || '').toLowerCase().includes(navSearchQuery) ||
            (emp.name || '').toLowerCase().includes(navSearchQuery) ||
            (emp.department || '').toLowerCase().includes(navSearchQuery)
        )
        .slice(0, 6)
    : [];

  const handleNavSearchSubmit = (e) => {
    e.preventDefault();
    const code = navSearch.trim();
    if (!code) return;
    const target = navSearchResults[0]
      ? navSearchResults[0].employee_code || navSearchResults[0].id
      : code;
    openEmployeeDetails(target);
    setNavSearch('');
  };

  const handleLogout = async () => {
    await api.logout().catch(() => {});
    setToken(null);
    setUser(null);
    sessionStorage.removeItem('hrams_active_tab');
    sessionStorage.removeItem('hrams_selected_emp_mgmt');
    sessionStorage.removeItem('hrams_selected_emp_att');
    sessionStorage.removeItem('hrams_emp_detail_tab');
    setActiveTab('dashboard');
    setNotifOpen(false);
    setUserMenuOpen(false);
    setProfileModalTab(null);
    setNavSelectedEmp(null);
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-sm font-medium text-slate-500">Loading HRAMS...</div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthSuccess={(u) => setUser(u)} />;
  }

  const isHR = user.role === 'hr';
  const isGuard = user.role === 'guard';
  const isTeamLeader = !isHR && !isGuard && Boolean(user.is_team_leader);

  const baseHrItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'MAIN' },
    { id: 'attendance', label: 'Attendance', icon: ClipboardCheck, group: 'MAIN' },
    { id: 'leaves', label: 'Leave Management', icon: CalendarClock, group: 'MAIN' },
    { id: 'gatepasses', label: 'Gate Passes', icon: DoorOpen, group: 'MAIN' },
    { id: 'approvals', label: 'Approvals', icon: ClipboardList, badge: pendingLeavesCount, group: 'MAIN' },
    { id: 'employees', label: 'Employee Management', icon: Users, group: 'WORKFORCE' },
    { id: 'shifts', label: 'Shift Management', icon: Clock, group: 'WORKFORCE' },
    { id: 'holidays', label: 'Holiday & Calendar', icon: CalendarDays, group: 'WORKFORCE' },
    { id: 'payroll', label: 'Payroll', icon: Wallet, group: 'INSIGHTS' },
    { id: 'reports', label: 'Reports & Analytics', icon: BarChart3, group: 'INSIGHTS' },
    { id: 'profile', label: 'Settings & Policies', icon: Settings, group: 'ADMIN' },
  ];

  const orderedHrItems = menuOrder
    ? [...baseHrItems].sort((a, b) => {
        const ia = menuOrder.indexOf(a.id);
        const ib = menuOrder.indexOf(b.id);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      })
    : baseHrItems;

  const guardItems = [
    { id: 'guard_attendance', label: 'In / Out Attendance', icon: ClipboardCheck, group: 'SECURITY GATE' },
    { id: 'guard_gatepasses', label: 'Gate Passes', icon: DoorOpen, group: 'SECURITY GATE' },
    { id: 'guard_reports', label: 'Reports & Send HR', icon: BarChart3, group: 'SECURITY GATE' },
  ];

  const navItems = isGuard
    ? guardItems
    : isHR
      ? orderedHrItems.filter((item) => !hiddenMenuIds.includes(item.id))
      : [
          { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'MAIN' },
          ...(isTeamLeader
            ? [{ id: 'team_requests', label: 'Team Permissions', icon: Users, group: 'MAIN' }]
            : []),
          { id: 'attendance', label: 'My Attendance', icon: ClipboardCheck, group: 'MAIN' },
          { id: 'gatepasses', label: 'Gate Passes', icon: DoorOpen, group: 'MAIN' },
          { id: 'leaves', label: 'Leaves', icon: CalendarClock, group: 'MAIN' },
          { id: 'requests', label: 'My Requests', icon: Inbox, group: 'MAIN' },
          { id: 'notifications', label: 'Notifications', icon: Bell, group: 'SELF SERVICE' },
          { id: 'my_payroll', label: 'My Payroll', icon: Wallet, group: 'SELF SERVICE' },
          { id: 'documents', label: 'My Documents', icon: FolderOpen, group: 'SELF SERVICE' },
          { id: 'profile', label: 'My Profile', icon: UserCog, group: 'SELF SERVICE' },
          { id: 'support', label: 'Help & Support', icon: HelpCircle, group: 'SELF SERVICE' },
        ];

  const activeNavLabel =
    (isHR ? orderedHrItems : navItems).find((n) => n.id === activeTab)?.label ||
    (isGuard ? 'In / Out Attendance' : 'Dashboard');

  const groups = isGuard
    ? ['SECURITY GATE']
    : isHR
      ? ['MAIN', 'WORKFORCE', 'INSIGHTS', 'ADMIN']
      : ['MAIN', 'SELF SERVICE'];

  const saveMenuConfig = (nextHidden, nextOrder) => {
    setHiddenMenuIds(nextHidden);
    setMenuOrder(nextOrder);
    localStorage.setItem(MENU_CONFIG_KEY, JSON.stringify({ hidden: nextHidden, order: nextOrder }));
  };

  const moveMenuItem = (id, dir) => {
    const curOrder = orderedHrItems.map((i) => i.id);
    const idx = curOrder.indexOf(id);
    const target = idx + dir;
    if (idx === -1 || target < 0 || target >= curOrder.length) return;
    const next = [...curOrder];
    [next[idx], next[target]] = [next[target], next[idx]];
    saveMenuConfig(hiddenMenuIds, next);
  };

  const toggleMenuVisibility = (id) => {
    if (id === 'dashboard') return; // always keep dashboard
    const next = hiddenMenuIds.includes(id)
      ? hiddenMenuIds.filter((x) => x !== id)
      : [...hiddenMenuIds, id];
    saveMenuConfig(next, menuOrder);
  };

  const notificationBell = isHR && (
    <div className="relative" ref={notifRef}>
      <button
        type="button"
        onClick={() => {
          const next = !notifOpen;
          setNotifOpen(next);
          if (next) loadShellData();
        }}
        className="relative p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-indigo-600 transition"
        title="HR Notifications"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {notifOpen && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setNotifOpen(false)}
          />
          <div className="fixed sm:absolute right-3 sm:right-0 top-16 sm:top-auto sm:mt-2 w-[calc(100vw-1.5rem)] max-w-sm sm:w-96 bg-white rounded-2xl shadow-xl border border-slate-200 z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-900">HR Notifications</span>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-rose-100 text-rose-700">
                  {unreadCount} new
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Mark all read
              </button>
            )}
          </div>

          {notifications.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">No notifications yet.</div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
              {notifications.slice(0, 20).map((n) => (
                <div
                  key={n.id}
                  className={`p-3.5 flex items-start justify-between gap-2.5 ${
                    n.is_read ? 'opacity-60' : 'bg-amber-50/40'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      className={`w-4 h-4 mt-0.5 shrink-0 ${
                        n.type === 'late_limit_exceeded'
                          ? 'text-rose-600'
                          : n.type === 'half_day_exit'
                          ? 'text-indigo-600'
                          : 'text-amber-600'
                      }`}
                    />
                    <div>
                      <p className="text-xs font-bold text-slate-900">{n.title}</p>
                      <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                        {n.message}
                      </p>
                    </div>
                  </div>
                  {!n.is_read && (
                    <button
                      type="button"
                      onClick={() => handleMarkRead(n.id)}
                      className="text-[11px] font-semibold text-indigo-600 hover:underline shrink-0"
                    >
                      Read
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          </div>
        </>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row">
      {/* Desktop Sidebar: Expanded (left) vs Collapsed Icon Rail (right) */}
      <aside
        onMouseEnter={() => {
          if (!sidebarPinned) setSidebarOpen(true);
        }}
        onMouseLeave={() => {
          if (!sidebarPinned) setSidebarOpen(false);
        }}
        className={`hidden md:flex md:flex-col md:sticky md:top-0 md:h-screen md:overflow-y-auto bg-white border-r border-slate-200/80 justify-between shrink-0 transition-all duration-200 ${
          sidebarOpen ? 'md:w-[272px] p-4' : 'md:w-[74px] py-4 px-2.5 items-center'
        }`}
      >
        {sidebarOpen ? (
          <>
            {/* Expanded Sidebar */}
            <div className="space-y-4">
              <div className="flex items-center justify-between px-1 pt-1">
                <div className="flex items-center gap-2.5">
                  <BrandLogo size="md" />
                  <div>
                    <h1 className="font-bold text-base text-slate-900 leading-tight">HRAMS</h1>
                    <p className="text-[11px] text-slate-500">
                      {isHR ? 'HR Portal' : isGuard ? 'Security Gate Portal' : 'Employee Portal'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSidebarPinned((p) => !p)}
                    title={sidebarPinned ? 'Unpin (auto-collapse)' : 'Pin sidebar open'}
                    className={`p-1.5 rounded-lg transition ${
                      sidebarPinned
                        ? 'text-indigo-600 bg-indigo-50'
                        : 'text-slate-400 hover:bg-slate-100'
                    }`}
                  >
                    {sidebarPinned ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSidebarOpen(false)}
                    title="Collapse sidebar"
                    className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <nav className="space-y-3">
                {groups.map((grp) => {
                  const grpItems = navItems.filter((i) => i.group === grp);
                  if (grpItems.length === 0) return null;
                  return (
                    <div key={grp} className="space-y-1">
                      {isHR && (
                        <p className="px-3 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                          {grp}
                        </p>
                      )}
                      {grpItems.map((item) => {
                        const Icon = item.icon;
                        const active = activeTab === item.id;
                        return (
                          <button
                            key={item.id}
                            onClick={() => {
                              setNavSelectedEmp(null);
                              setActiveTab(item.id);
                            }}
                            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13px] font-semibold transition ${
                              active
                                ? 'bg-indigo-50 text-indigo-700'
                                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 truncate">
                              <Icon className="w-4 h-4 shrink-0" />
                              <span className="truncate">{item.label}</span>
                            </span>
                            {item.badge > 0 && (
                              <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-indigo-100 text-indigo-700">
                                {item.badge}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </nav>

              {/* Shift Policy Widget */}
              <div className="mx-1 p-3 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                    <Clock className="w-3.5 h-3.5 text-indigo-600" />
                    Shift Policy
                  </div>
                  {isHR && (
                    <button
                      type="button"
                      onClick={() => setShowCustomizeMenu(true)}
                      title="Customize Sidebar Menu"
                      className="text-[11px] text-indigo-600 hover:underline inline-flex items-center gap-1 font-semibold"
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                      Customize
                    </button>
                  )}
                </div>
                <div className="text-[11px] text-slate-600 space-y-0.5">
                  <p>
                    Staff: <strong className="text-slate-800">09:00–17:30</strong> (No OT)
                  </p>
                  <p>
                    Worker: <strong className="text-slate-800">08:00–18:00</strong> (OT &gt;6PM, full hr)
                  </p>
                  <p>
                    Gate Pass: <strong className="text-slate-800">2h/day · 3h/mo</strong> (&gt;2h = HD)
                  </p>
                  <p>
                    Late: <strong className="text-slate-800">&gt;10m · 30m/mo</strong> (3rd = HD)
                  </p>
                  <p>
                    Duty &lt;4h: <strong className="text-rose-700">Absent</strong> · Bonus: <strong className="text-emerald-700">+1d</strong>
                  </p>
                </div>
                {!isHR && empLateSummary && (
                  <div className="pt-1 border-t border-slate-200/80 space-y-1">
                    <div className="flex justify-between text-[11px] font-semibold">
                      <span className="text-slate-600">My Late Used</span>
                      <span
                        className={
                          empLateSummary.exceeded > 0 ? 'text-rose-600' : 'text-indigo-700'
                        }
                      >
                        {empLateSummary.used}/{empLateSummary.limit}m
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          empLateSummary.exceeded > 0 ? 'bg-rose-500' : 'bg-indigo-600'
                        }`}
                        style={{
                          width: `${Math.min(
                            Math.round((empLateSummary.used / empLateSummary.limit) * 100),
                            100
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="border-t border-slate-200 pt-3 space-y-2.5 mt-3">
              <div className="px-2">
                <p className="text-sm font-bold text-slate-900 truncate">{user.name}</p>
                <p className="text-xs text-slate-500 truncate">{user.email}</p>
                <span
                  className={`inline-block mt-1 text-[11px] px-2 py-0.5 rounded-full font-bold ${
                    isHR
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : isGuard
                        ? 'bg-amber-500 text-white shadow-sm'
                        : isTeamLeader
                          ? 'bg-amber-100 text-amber-800 border border-amber-300'
                          : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {isHR ? '★ HR' : isGuard ? '★ Security' : isTeamLeader ? '★ Team Leader' : 'Employee'}
                  {user.employee_code ? ` · ${user.employee_code}` : ''}
                </span>
              </div>
              <button
                onClick={handleLogout}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 transition"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Collapsed Icon-Only Sidebar */}
            <div className="flex flex-col items-center gap-4 w-full">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="hover:opacity-90 transition"
                title="Expand HRAMS"
              >
                <BrandLogo size="md" />
              </button>

              <nav className="flex flex-col items-center gap-1.5 w-full">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setNavSelectedEmp(null);
                        setActiveTab(item.id);
                      }}
                      title={item.label}
                      className={`relative p-2.5 rounded-xl transition ${
                        active
                          ? 'bg-indigo-100 text-indigo-700'
                          : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                      {item.badge > 0 && (
                        <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-indigo-600" />
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="flex flex-col items-center gap-3 w-full pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setProfileModalTab('info')}
                title={user.name}
                className="w-9 h-9 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center"
              >
                {(user.name || 'U').charAt(0)}
              </button>
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                title="Expand Sidebar"
                className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 transition"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </>
        )}
      </aside>

      {/* Mobile Top Bar */}
      <header className="md:hidden sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 pt-safe pb-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="p-2 -ml-1 rounded-xl text-slate-600 hover:bg-slate-100 transition"
            title="Open Menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <BrandLogo size="sm" />
          <div>
            <h1 className="font-bold text-sm text-slate-900 leading-none">HRAMS</h1>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {user.name} ({isHR ? 'HR' : isGuard ? `Security · ${user.employee_code || 'YYF-301'}` : isTeamLeader ? `Team Leader · ${user.employee_code || ''}` : user.employee_code || 'Employee'})
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {notificationBell}
          <button
            onClick={() => setRefreshKey((k) => k + 1)}
            className="p-2 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-slate-100 transition"
            title="Refresh"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => setMobileProfileOpen((v) => !v)}
              className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center"
              title="Account Menu"
            >
              {(user.name || 'U').charAt(0)}
            </button>

            {mobileProfileOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setMobileProfileOpen(false)}
                />
                <div className="absolute right-0 top-full mt-2 w-60 bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden z-50">
                  <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-100">
                    <p className="text-xs font-bold text-slate-900 truncate">{user.name}</p>
                    <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
                  </div>
                  <div className="p-1.5 space-y-0.5">
                    {[
                      { id: 'info', label: 'My Profile', icon: User },
                      { id: 'password', label: 'Change Password', icon: Lock },
                      { id: 'notifications', label: 'Notification Settings', icon: Bell },
                      { id: 'preferences', label: 'Preferences', icon: Settings },
                    ].map((opt) => {
                      const OptIcon = opt.icon;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setMobileProfileOpen(false);
                            setProfileModalTab(opt.id);
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 transition"
                        >
                          <OptIcon className="w-4 h-4" />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      onClick={() => {
                        setMobileProfileOpen(false);
                        handleLogout();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 transition"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Right Column: Desktop Top Navbar + Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="hidden md:flex sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200/80 px-6 lg:px-8 h-16 items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-sm font-bold text-slate-900 truncate">{activeNavLabel}</span>
            <span className="text-xs text-slate-400">·</span>
            <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
              {formatLiveClock(now)}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {isHR ? (
              <form onSubmit={handleNavSearchSubmit} className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={navSearch}
                  onChange={(e) => setNavSearch(e.target.value)}
                  placeholder="Search code or name (e.g. YY-101)..."
                  className="w-56 lg:w-72 pl-8 pr-7 py-1.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
                />
                {navSearch && (
                  <button
                    type="button"
                    onClick={() => setNavSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                  >
                    ×
                  </button>
                )}
                {navSearchQuery && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden z-50">
                    {navSearchResults.length === 0 ? (
                      <div className="p-3 text-xs text-slate-400 text-center">
                        No matching employees
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                        {navSearchResults.map((emp) => (
                          <button
                            key={emp.id}
                            type="button"
                            onClick={() => {
                              openEmployeeDetails(emp.employee_code || emp.id);
                              setNavSearch('');
                            }}
                            className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-indigo-50/70 transition"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 text-[11px] font-bold flex items-center justify-center shrink-0">
                                {emp.name.charAt(0)}
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-slate-900 truncate">
                                  {emp.name}
                                </p>
                                <p className="text-[10px] text-slate-500 truncate">
                                  {emp.department || 'General'}
                                </p>
                              </div>
                            </div>
                            <span className="shrink-0 text-[10px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold">
                              {emp.employee_code}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </form>
            ) : (
              empLateSummary && (
                <div className="flex items-center gap-2">
                  <span className="text-xs px-2.5 py-1 rounded-xl bg-slate-100 text-slate-700 font-semibold">
                    Shift: 09:00 AM – 05:30 PM
                  </span>
                  <span
                    className={`text-xs px-2.5 py-1 rounded-xl font-semibold ${
                      empLateSummary.exceeded > 0
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    Late: {empLateSummary.used}/{empLateSummary.limit}m
                  </span>
                </div>
              )
            )}

            <button
              type="button"
              onClick={() => setRefreshKey((k) => k + 1)}
              className="p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-indigo-600 transition"
              title="Refresh data"
            >
              <RefreshCw className="w-4 h-4" />
            </button>

            {notificationBell}

            <div
              className="relative pl-2 border-l border-slate-200"
              onMouseEnter={() => setUserMenuOpen(true)}
              onMouseLeave={() => setUserMenuOpen(false)}
            >
              <button
                type="button"
                onClick={() => setUserMenuOpen((v) => !v)}
                className="flex items-center gap-2 py-1 px-2 rounded-xl hover:bg-slate-100 transition cursor-pointer"
              >
                <span className="text-xs font-semibold text-slate-700">{user.name}</span>
                <span
                  className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold ${
                    isHR
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : isGuard
                        ? 'bg-amber-500 text-white shadow-sm'
                        : isTeamLeader
                          ? 'bg-amber-100 text-amber-800 border border-amber-300'
                          : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {isHR
                    ? '★ HR'
                    : isGuard
                      ? `★ Security · ${user.employee_code || 'SEC'}`
                      : isTeamLeader
                        ? `★ TL · ${user.employee_code || ''}`
                        : user.employee_code || 'Employee'}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 top-full pt-1.5 w-60 z-50">
                  <div className="bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
                    <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-100">
                      <p className="text-xs font-bold text-slate-900 truncate">{user.name}</p>
                      <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
                    </div>

                    <div className="p-1.5 space-y-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileModalTab('info');
                          setUserMenuOpen(false);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 transition"
                      >
                        <User className="w-3.5 h-3.5" />
                        My Profile
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileModalTab('password');
                          setUserMenuOpen(false);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 transition"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        Change Password
                      </button>
                      {isHR && (
                        <button
                          type="button"
                          onClick={() => {
                            setProfileModalTab('notifications');
                            setUserMenuOpen(false);
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 transition"
                        >
                          <Bell className="w-3.5 h-3.5" />
                          Notification Settings
                        </button>
                      )}
                    </div>

                    <div className="p-1.5 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 transition"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Sign Out
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 md:pb-8 max-w-6xl w-full mx-auto">
          {isGuard && (
            <SecurityGuardPortal
              key={`guard-${refreshKey}`}
              user={user}
              activeTab={
                ['guard_attendance', 'guard_gatepasses', 'guard_reports'].includes(activeTab)
                  ? activeTab
                  : 'guard_attendance'
              }
            />
          )}
          {!isGuard && activeTab === 'dashboard' && (
            <DashboardView
              key={`dash-${refreshKey}`}
              user={user}
              onNavigate={setActiveTab}
              onSelectEmployee={openEmployeeDetails}
            />
          )}
          {!isGuard && activeTab === 'attendance' && (
            <AttendanceView
              key={`att-${refreshKey}`}
              user={user}
              selectedEmployeeFromNav={navSelectedEmp}
              onClearNavEmployee={() => setNavSelectedEmp(null)}
            />
          )}
          {!isGuard && activeTab === 'gatepasses' && (
            <GatePassesView
              key={`gp-${refreshKey}`}
              user={user}
              onSelectEmployee={openEmployeeDetails}
            />
          )}
          {!isGuard && activeTab === 'leaves' && (
            <LeavesView
              key={`leaves-${refreshKey}`}
              user={user}
              initialFilter="all"
              onSelectEmployee={openEmployeeDetails}
            />
          )}
          {activeTab === 'approvals' && isHR && (
            <LeavesView
              key={`approvals-${refreshKey}`}
              user={user}
              initialFilter="pending"
              onSelectEmployee={openEmployeeDetails}
            />
          )}
          {activeTab === 'payroll' && isHR && (
            <PayrollView key={`payroll-${refreshKey}`} />
          )}
          {(activeTab === 'shifts' || activeTab === 'holidays' || activeTab === 'reports') &&
            isHR && (
              <HRWorkspaceViews key={`ws-${activeTab}-${refreshKey}`} section={activeTab} />
            )}
          {activeTab === 'employees' && isHR && (
            <EmployeeManagementView key={`emps-${refreshKey}`} />
          )}
          {activeTab === 'profile' && isHR && (
            <SettingsPoliciesView
              key={`settings-${refreshKey}`}
              user={user}
              onUserUpdated={(updated) => setUser(updated)}
              onNavigate={setActiveTab}
            />
          )}
          {activeTab === 'profile' && !isHR && (
            <EmployeeProfileView
              key={`emp-profile-${refreshKey}`}
              user={user}
              onUserUpdated={(updated) => setUser(updated)}
            />
          )}
          {!isHR &&
            ['team_requests', 'requests', 'shift_schedule', 'reports', 'my_payroll', 'documents', 'notifications', 'support'].includes(
              activeTab
            ) && (
              <EmployeeWorkspaceViews
                key={`emp-ws-${activeTab}-${refreshKey}`}
                section={activeTab}
                user={user}
                onNavigate={setActiveTab}
              />
            )}
        </main>
      </div>

      {/* Mobile Bottom Navigation (APK-style + More drawer for all features) */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-white border-t border-slate-200 px-1.5 pt-1.5 pb-safe flex justify-around">
        {navItems.slice(0, 4).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                setNavSelectedEmp(null);
                setActiveTab(item.id);
              }}
              className={`flex flex-col items-center gap-0.5 py-1 px-2 rounded-xl text-[10px] font-semibold transition ${
                active ? 'text-indigo-600' : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate max-w-[68px]">{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className={`flex flex-col items-center gap-0.5 py-1 px-2 rounded-xl text-[10px] font-semibold transition ${
            mobileMenuOpen || !navItems.slice(0, 4).some((i) => i.id === activeTab)
              ? 'text-indigo-600'
              : 'text-slate-500'
          }`}
        >
          <Menu className="w-5 h-5" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile Full-Feature Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-80 max-w-[85vw] bg-white h-full shadow-2xl flex flex-col z-10 overflow-y-auto pt-safe pb-safe">
            <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <BrandLogo size="sm" />
                <div>
                  <p className="font-bold text-sm text-slate-900 leading-none">HRAMS</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {isHR ? 'HR Portal' : isGuard ? 'Security Gate Portal' : 'Employee Portal'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isHR && (
              <form
                onSubmit={(e) => {
                  handleNavSearchSubmit(e);
                  setMobileMenuOpen(false);
                }}
                className="p-3 border-b border-slate-100"
              >
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={navSearch}
                    onChange={(e) => setNavSearch(e.target.value)}
                    placeholder="Lookup code (e.g. YY-101)..."
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </form>
            )}

            <div className="flex-1 p-3 space-y-4 overflow-y-auto">
              {groups.map((grp) => {
                const grpItems = navItems.filter((i) => i.group === grp);
                if (grpItems.length === 0) return null;
                return (
                  <div key={grp} className="space-y-1">
                    <p className="px-2.5 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                      {grp}
                    </p>
                    {grpItems.map((item) => {
                      const Icon = item.icon;
                      const active = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          onClick={() => {
                            setNavSelectedEmp(null);
                            setActiveTab(item.id);
                            setMobileMenuOpen(false);
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition ${
                            active
                              ? 'bg-indigo-50 text-indigo-700'
                              : 'text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <Icon className="w-4 h-4" />
                            <span>{item.label}</span>
                          </span>
                          {item.badge > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold">
                              {item.badge}
                            </span>
                          )}
                          {item.id === 'notifications' && unreadCount > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold">
                              {unreadCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            <div className="p-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  handleLogout();
                }}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-rose-50 text-rose-600 text-xs font-bold hover:bg-rose-100 transition"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Customize Sidebar Menu Modal */}
      {showCustomizeMenu && isHR && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
                  <SlidersHorizontal className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Customize Menu</h3>
                  <p className="text-[11px] text-slate-500">
                    Show, hide, or reorder menu items for your organization.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomizeMenu(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 divide-y divide-slate-100 max-h-80 overflow-y-auto">
              {orderedHrItems.map((item, idx) => {
                const Icon = item.icon;
                const visible = !hiddenMenuIds.includes(item.id);
                return (
                  <div key={item.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2.5">
                      <div className="flex flex-col">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveMenuItem(item.id, -1)}
                          className="text-slate-400 hover:text-slate-700 disabled:opacity-30"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === orderedHrItems.length - 1}
                          onClick={() => moveMenuItem(item.id, 1)}
                          className="text-slate-400 hover:text-slate-700 disabled:opacity-30"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                      <Icon className="w-4 h-4 text-slate-500" />
                      <span className="font-semibold text-slate-800">{item.label}</span>
                    </div>
                    <button
                      type="button"
                      disabled={item.id === 'dashboard'}
                      onClick={() => toggleMenuVisibility(item.id)}
                      className={`w-10 h-5 rounded-full relative transition-colors disabled:opacity-50 ${
                        visible ? 'bg-indigo-600' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                          visible ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="px-5 py-3 border-t border-slate-100 flex justify-between">
              <button
                type="button"
                onClick={() => saveMenuConfig([], null)}
                className="px-3.5 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Reset to Default
              </button>
              <button
                type="button"
                onClick={() => setShowCustomizeMenu(false)}
                className="px-4 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {profileModalTab && (
        <ProfileModal
          user={user}
          initialTab={profileModalTab}
          onClose={() => setProfileModalTab(null)}
          onUserUpdated={(updated) => setUser(updated)}
        />
      )}

      {exitToast && (
        <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-slate-900/90 text-white text-xs font-semibold shadow-lg">
          Press back again to exit HRAMS
        </div>
      )}
    </div>
  );
}
