import React, { useMemo, useState } from 'react';
import {
  LayoutDashboard,
  FileCode2,
  Briefcase,
  Layers,
  Image as ImageIcon,
  Menu,
  Palette,
  Inbox,
  Users,
  Building2,
  Package,
  RefreshCw,
  CalendarClock,
  ShieldCheck,
  FolderKanban,
  LifeBuoy,
  FileText,
  Receipt,
  CreditCard,
  TrendingDown,
  BarChart3,
  Bell,
  Plug,
  UserCog,
  ClipboardList,
  Settings,
  Database,
  Server,
  LogOut,
  Search,
  ExternalLink,
  PanelLeftClose,
  PanelLeftOpen,
  Lock,
  KeyRound,
  AlertTriangle,
} from 'lucide-react';
import { EnterpriseStoreState, EnterpriseUser, ModuleKey } from '../../types/enterprise';
import {
  canAccessModule,
  getSessionUser,
  loginAdmin,
  logoutAdmin,
  saveUserAccount,
} from '../../services/platformStore';
import { DashboardPanel } from './DashboardPanel';
import {
  CmsContentPanel,
  EnquiriesPanel,
  MediaLibraryPanel,
  NavigationBuilderPanel,
  PagesBuilderPanel,
  ServicesManagerPanel,
  ThemeCustomizerPanel,
} from './CmsManager';
import {
  AmcPanel,
  ClientsPanel,
  ProductsPanel,
  ProjectsPanel,
  RenewalsPanel,
  SubscriptionsPanel,
  TicketsPanel,
  VendorsPanel,
} from './BusinessManager';
import {
  ExpensesPanel,
  InvoicesPanel,
  PaymentsPanel,
  QuotationsPanel,
  ReportsPanel,
} from './FinanceManager';
import {
  AuditLogsPanel,
  BackupsPanel,
  HostingerSetupPanel,
  IntegrationsPanel,
  NotificationsPanel,
  SettingsPanel,
  UsersRolesPanel,
} from './AdminSystem';
import { btnPrimaryCls, btnSecondaryCls, inputCls, labelCls, ModalShell } from './AdminUi';

interface NavGroup {
  title: string;
  items: { key: ModuleKey; label: string; icon: React.ComponentType<{ className?: string }> }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Overview',
    items: [{ key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    title: 'Website Management',
    items: [
      { key: 'cms_pages', label: 'Pages & Builder', icon: FileCode2 },
      { key: 'cms_services', label: 'Services', icon: Briefcase },
      { key: 'cms_content', label: 'Solutions & Blog', icon: Layers },
      { key: 'cms_media', label: 'Media Library', icon: ImageIcon },
      { key: 'cms_navigation', label: 'Nav & Footer', icon: Menu },
      { key: 'cms_theme', label: 'Theme & Brand', icon: Palette },
      { key: 'enquiries', label: 'Enquiries', icon: Inbox },
    ],
  },
  {
    title: 'Client Management',
    items: [{ key: 'clients', label: 'Clients CRM', icon: Users }],
  },
  {
    title: 'Products & Vendors',
    items: [
      { key: 'vendors', label: 'Vendors', icon: Building2 },
      { key: 'products', label: 'Products Catalog', icon: Package },
    ],
  },
  {
    title: 'Service Management',
    items: [
      { key: 'subscriptions', label: 'Subscriptions', icon: RefreshCw },
      { key: 'renewals', label: 'Renewals Center', icon: CalendarClock },
      { key: 'amc', label: 'AMC Contracts', icon: ShieldCheck },
      { key: 'projects', label: 'Projects', icon: FolderKanban },
      { key: 'tickets', label: 'Support Tickets', icon: LifeBuoy },
    ],
  },
  {
    title: 'Finance',
    items: [
      { key: 'quotations', label: 'Quotations', icon: FileText },
      { key: 'invoices', label: 'Invoices & GST', icon: Receipt },
      { key: 'payments', label: 'Payments', icon: CreditCard },
      { key: 'expenses', label: 'Expenses', icon: TrendingDown },
      { key: 'reports', label: 'Reports & Export', icon: BarChart3 },
    ],
  },
  {
    title: 'Administration',
    items: [
      { key: 'notifications', label: 'Notifications', icon: Bell },
      { key: 'integrations', label: 'Integrations', icon: Plug },
      { key: 'users', label: 'Users & Roles', icon: UserCog },
      { key: 'audit', label: 'Audit Logs', icon: ClipboardList },
      { key: 'settings', label: 'Settings', icon: Settings },
      { key: 'backups', label: 'Backups', icon: Database },
      { key: 'setup', label: 'Hostinger Setup', icon: Server },
    ],
  },
];

export function EnterpriseAdmin({
  state,
  initialModule,
  onNavigate,
}: {
  state: EnterpriseStoreState;
  initialModule?: string;
  onNavigate: (path: string) => void;
}) {
  const [user, setUser] = useState<EnterpriseUser | null>(() => getSessionUser());
  const [activeMod, setActiveMod] = useState<ModuleKey>((initialModule as ModuleKey) || 'dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const [showChangePw, setShowChangePw] = useState(false);
  const [newPw, setNewPw] = useState('');
  const [pwMsg, setPwMsg] = useState('');

  // Login form state
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [loginErr, setLoginErr] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const visibleGroups = useMemo(() => {
    return NAV_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((item) => canAccessModule(user, item.key, state.roles)),
    })).filter((g) => g.items.length > 0);
  }, [user, state.roles]);

  const selectModule = (mod: ModuleKey) => {
    setActiveMod(mod);
    setMobileMenuOpen(false);
    onNavigate(`/admin/${mod}`);
  };

  const quickHits = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q) return [];
    const hits: { label: string; sub: string; mod: ModuleKey }[] = [];
    state.clients
      .filter((c) => c.organization_name.toLowerCase().includes(q))
      .slice(0, 3)
      .forEach((c) => hits.push({ label: c.organization_name, sub: 'Client', mod: 'clients' }));
    state.subscriptions
      .filter((s) => s.service_name.toLowerCase().includes(q) || s.resource_identifier.toLowerCase().includes(q))
      .slice(0, 3)
      .forEach((s) => hits.push({ label: s.service_name, sub: `Subscription · ${s.expiry_date}`, mod: 'renewals' }));
    state.invoices
      .filter((i) => i.invoice_number.toLowerCase().includes(q) || i.client_name.toLowerCase().includes(q))
      .slice(0, 3)
      .forEach((i) => hits.push({ label: i.invoice_number, sub: `Invoice · ${i.client_name}`, mod: 'invoices' }));
    state.pages
      .filter((p) => p.title.toLowerCase().includes(q))
      .slice(0, 2)
      .forEach((p) => hits.push({ label: p.title, sub: 'CMS Page', mod: 'cms_pages' }));
    return hits;
  }, [globalQuery, state]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginErr('');
    setLoggingIn(true);
    try {
      const signed = await loginAdmin(loginUser, loginPass);
      setUser(signed);
      if (signed.must_change_password) {
        setShowChangePw(true);
      }
    } catch (err) {
      setLoginErr(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handlePasswordChange = async () => {
    if (!user || newPw.length < 8) {
      setPwMsg('New password must be at least 8 characters.');
      return;
    }
    await saveUserAccount({
      id: user.id,
      username: user.username,
      full_name: user.full_name,
      email: user.email,
      role: user.role,
      custom_modules: user.custom_modules,
      is_active: user.is_active,
      password: newPw,
      two_factor_enabled: user.two_factor_enabled,
    });
    setUser(getSessionUser());
    setNewPw('');
    setPwMsg('');
    setShowChangePw(false);
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-[#F5F5F7] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl bg-white border border-[#1D1D1F]/10 shadow-xl p-8 space-y-6">
          <div className="text-center space-y-2">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#123B5D] text-white mb-1">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#1D1D1F]">
              {state.theme.logoTextPrimary}
              <span className="text-[#007AFF]">{state.theme.logoTextAccent}</span> Console
            </h1>
            <p className="text-sm text-[#6E6E73]">Private administration & business management portal</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className={labelCls}>Username</label>
              <input
                className={inputCls}
                autoComplete="username"
                value={loginUser}
                onChange={(e) => setLoginUser(e.target.value)}
                required
              />
            </div>
            <div>
              <label className={labelCls}>Password</label>
              <input
                type="password"
                className={inputCls}
                autoComplete="current-password"
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
                required
              />
            </div>
            {loginErr && (
              <div className="rounded-xl bg-[#FEF2F2] border border-[#DC2626]/20 px-3.5 py-2.5 text-xs text-[#991B1B]">
                {loginErr}
              </div>
            )}
            <button type="submit" disabled={loggingIn} className={`${btnPrimaryCls} w-full py-3`}>
              {loggingIn ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="rounded-2xl bg-[#F5F5F7] border border-[#1D1D1F]/8 p-3.5 text-xs text-[#6E6E73] space-y-1">
            <p className="font-semibold text-[#1D1D1F]">Local Preview Initial Setup</p>
            <p>
              Use username <code className="font-mono text-[#123B5D]">admin</code> and initial setup password{' '}
              <code className="font-mono text-[#123B5D]">admin@123</code> for preview only. Change this password immediately before production deployment.
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="w-full text-center text-xs font-medium text-[#6E6E73] hover:text-[#123B5D] cursor-pointer"
          >
            ← Return to public website
          </button>
        </div>
      </div>
    );
  }

  const renderPanel = () => {
    if (!canAccessModule(user, activeMod, state.roles)) {
      return (
        <div className="rounded-2xl bg-white border border-[#1D1D1F]/10 p-10 text-center">
          <h3 className="text-lg font-bold text-[#1D1D1F]">Access Restricted</h3>
          <p className="text-sm text-[#6E6E73] mt-1">Your role ({user.role}) does not have permission for this module.</p>
        </div>
      );
    }
    switch (activeMod) {
      case 'dashboard':
        return <DashboardPanel state={state} onJump={selectModule} />;
      case 'cms_pages':
        return <PagesBuilderPanel state={state} onNavigate={onNavigate} />;
      case 'cms_services':
        return <ServicesManagerPanel state={state} />;
      case 'cms_content':
        return <CmsContentPanel state={state} />;
      case 'cms_media':
        return <MediaLibraryPanel state={state} />;
      case 'cms_navigation':
        return <NavigationBuilderPanel state={state} />;
      case 'cms_theme':
        return <ThemeCustomizerPanel state={state} />;
      case 'enquiries':
        return <EnquiriesPanel state={state} />;
      case 'clients':
        return <ClientsPanel state={state} />;
      case 'vendors':
        return <VendorsPanel state={state} />;
      case 'products':
        return <ProductsPanel state={state} />;
      case 'subscriptions':
        return <SubscriptionsPanel state={state} />;
      case 'renewals':
        return <RenewalsPanel state={state} />;
      case 'amc':
        return <AmcPanel state={state} />;
      case 'projects':
        return <ProjectsPanel state={state} />;
      case 'tickets':
        return <TicketsPanel state={state} />;
      case 'quotations':
        return <QuotationsPanel state={state} />;
      case 'invoices':
        return <InvoicesPanel state={state} />;
      case 'payments':
        return <PaymentsPanel state={state} />;
      case 'expenses':
        return <ExpensesPanel state={state} />;
      case 'reports':
        return <ReportsPanel state={state} />;
      case 'notifications':
        return <NotificationsPanel state={state} />;
      case 'integrations':
        return <IntegrationsPanel state={state} />;
      case 'users':
        return <UsersRolesPanel state={state} />;
      case 'audit':
        return <AuditLogsPanel state={state} />;
      case 'settings':
        return <SettingsPanel state={state} />;
      case 'backups':
        return <BackupsPanel state={state} />;
      case 'setup':
        return <HostingerSetupPanel />;
      default:
        return <DashboardPanel state={state} onJump={selectModule} />;
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F5F7] flex">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col bg-white border-r border-[#1D1D1F]/8 transition-all duration-200 shrink-0 no-print ${
          sidebarOpen ? 'w-64' : 'w-[72px]'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-[#1D1D1F]/8">
          {sidebarOpen && (
            <button
              type="button"
              onClick={() => selectModule('dashboard')}
              className="text-lg font-extrabold tracking-tight text-[#1D1D1F] truncate cursor-pointer"
            >
              {state.theme.logoTextPrimary}
              <span className="text-[#007AFF]">{state.theme.logoTextAccent}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setSidebarOpen((s) => !s)}
            className="p-2 rounded-lg text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-[#F5F5F7] cursor-pointer"
            aria-label="Toggle sidebar"
          >
            {sidebarOpen ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {visibleGroups.map((group) => (
            <div key={group.title}>
              {sidebarOpen && (
                <div className="px-3 mb-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-[#6E6E73]">
                  {group.title}
                </div>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeMod === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => selectModule(item.key)}
                      title={item.label}
                      className={`w-full flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition cursor-pointer ${
                        active
                          ? 'bg-[#123B5D] text-white'
                          : 'text-[#1D1D1F]/80 hover:bg-[#F5F5F7] hover:text-[#1D1D1F]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      {sidebarOpen && <span className="truncate">{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-[#1D1D1F]/8 space-y-1">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="w-full flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium text-[#6E6E73] hover:bg-[#F5F5F7] hover:text-[#1D1D1F] cursor-pointer"
          >
            <ExternalLink className="w-4 h-4 shrink-0" />
            {sidebarOpen && <span>View Public Website</span>}
          </button>
          <button
            type="button"
            onClick={() => {
              logoutAdmin();
              setUser(null);
            }}
            className="w-full flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-semibold text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {sidebarOpen && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[85vw] bg-white h-full shadow-2xl overflow-y-auto p-4 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#1D1D1F]/8">
              <span className="text-lg font-extrabold text-[#1D1D1F]">codiCature Admin</span>
              <button type="button" onClick={() => setMobileMenuOpen(false)} className="text-sm text-[#6E6E73]">Close</button>
            </div>
            {visibleGroups.map((group) => (
              <div key={group.title} className="space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#6E6E73] px-2">{group.title}</div>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => selectModule(item.key)}
                      className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium ${
                        activeMod === item.key ? 'bg-[#123B5D] text-white' : 'text-[#1D1D1F]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="flex-1 bg-black/40" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white/90 backdrop-blur-md border-b border-[#1D1D1F]/8 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg hover:bg-[#F5F5F7] text-[#1D1D1F]"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#6E6E73] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                className="w-full rounded-full bg-[#F5F5F7] pl-10 pr-4 py-2 text-sm text-[#1D1D1F] placeholder:text-[#6E6E73] focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20"
                placeholder="Quick search clients, renewals, invoices, pages..."
                value={globalQuery}
                onChange={(e) => setGlobalQuery(e.target.value)}
              />
              {quickHits.length > 0 && (
                <div className="absolute left-0 right-0 mt-2 rounded-2xl bg-white border border-[#1D1D1F]/10 shadow-xl p-2 z-50">
                  {quickHits.map((h, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        selectModule(h.mod);
                        setGlobalQuery('');
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#F5F5F7] flex items-center justify-between text-xs cursor-pointer"
                    >
                      <span className="font-semibold text-[#1D1D1F]">{h.label}</span>
                      <span className="text-[#6E6E73]">{h.sub}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setShowChangePw(true)}
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F] cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" /> Password
            </button>
            <div className="text-right hidden sm:block">
              <div className="text-xs font-bold text-[#1D1D1F]">{user.full_name}</div>
              <div className="text-[10px] font-mono text-[#6E6E73]">{user.role}</div>
            </div>
            <button
              type="button"
              onClick={() => {
                logoutAdmin();
                setUser(null);
              }}
              className="lg:hidden p-2 rounded-lg text-[#DC2626] hover:bg-[#FEF2F2]"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {user.must_change_password && (
          <div className="mx-4 sm:mx-6 mt-4 rounded-2xl border border-[#DC2626]/20 bg-[#FEF2F2] px-4 py-3 flex flex-wrap items-center justify-between gap-2 no-print">
            <div className="flex items-center gap-2 text-xs font-medium text-[#991B1B]">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              Security reminder: change the initial preview setup password before using in production.
            </div>
            <button type="button" onClick={() => setShowChangePw(true)} className="text-xs font-bold text-[#991B1B] underline cursor-pointer">
              Change Password
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">{renderPanel()}</main>
      </div>

      <ModalShell
        open={showChangePw}
        title="Change Password"
        size="md"
        onClose={() => setShowChangePw(false)}
        footer={
          <>
            <button type="button" onClick={() => setShowChangePw(false)} className={btnSecondaryCls}>Later</button>
            <button type="button" onClick={handlePasswordChange} className={btnPrimaryCls}>Update Password</button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-[#6E6E73]">Choose a strong unique password with at least 8 characters.</p>
          <input type="password" className={inputCls} placeholder="New password" value={newPw} onChange={(e) => setNewPw(e.target.value)} />
          {pwMsg && <p className="text-xs text-[#B91C1C]">{pwMsg}</p>}
        </div>
      </ModalShell>
    </div>
  );
}
