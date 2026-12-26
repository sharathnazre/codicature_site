import React, { useEffect, useMemo, useState } from 'react';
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
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { EnterpriseStoreState, EnterpriseUser, ModuleKey } from '../../types/enterprise';
import {
  AdminDiagnosticsResult,
  ApiAuthStatus,
  applyDatabaseUpdates,
  canAccessModule,
  changeMyPassword,
  checkApiAuthStatus,
  DbTestResult,
  fetchAdminDiagnostics,
  getSessionUser,
  getSyncInfo,
  loginAdmin,
  logoutAdmin,
  runInitialInstall,
  subscribeStore,
  testDatabaseConnection,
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
import { ErrorBoundary } from '../common/ErrorBoundary';

const VALID_MODULES: ModuleKey[] = [
  'dashboard',
  'cms_pages',
  'cms_services',
  'cms_content',
  'cms_media',
  'cms_navigation',
  'cms_theme',
  'enquiries',
  'clients',
  'vendors',
  'products',
  'subscriptions',
  'renewals',
  'amc',
  'projects',
  'tickets',
  'quotations',
  'invoices',
  'payments',
  'expenses',
  'reports',
  'notifications',
  'integrations',
  'users',
  'audit',
  'settings',
  'backups',
  'setup',
];

const MODULE_ALIASES: Record<string, ModuleKey> = {
  cms: 'cms_pages',
  pages: 'cms_pages',
  website: 'cms_pages',
  services: 'cms_services',
  content: 'cms_content',
  blog: 'cms_content',
  portfolio: 'cms_content',
  media: 'cms_media',
  navigation: 'cms_navigation',
  nav: 'cms_navigation',
  theme: 'cms_theme',
  branding: 'cms_theme',
  roles: 'users',
  permissions: 'users',
  logs: 'audit',
  backup: 'backups',
  hostinger: 'setup',
  diagnostics: 'setup',
};

function resolveAdminModule(raw?: string): { key: ModuleKey; unknown?: string } {
  const clean = (raw || '').trim().toLowerCase();
  if (!clean) return { key: 'dashboard' };
  if (VALID_MODULES.includes(clean as ModuleKey)) return { key: clean as ModuleKey };
  if (MODULE_ALIASES[clean]) return { key: MODULE_ALIASES[clean] };
  return { key: 'dashboard', unknown: clean };
}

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
  const resolvedInit = useMemo(() => resolveAdminModule(initialModule), [initialModule]);
  const [user, setUser] = useState<EnterpriseUser | null>(() => getSessionUser());
  const [activeMod, setActiveMod] = useState<ModuleKey>(resolvedInit.key);
  const [unknownSlug, setUnknownSlug] = useState<string | undefined>(resolvedInit.unknown);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setActiveMod(resolvedInit.key);
    setUnknownSlug(resolvedInit.unknown);
  }, [resolvedInit]);
  const [globalQuery, setGlobalQuery] = useState('');
  const [showChangePw, setShowChangePw] = useState(false);
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwMsg, setPwMsg] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  // Live MySQL sync status (private admin header only)
  const [syncInfo, setSyncInfo] = useState(() => getSyncInfo());

  // Login & first-run installer state
  const [authStatus, setAuthStatus] = useState<ApiAuthStatus & { checked: boolean }>({
    checked: false,
    isLive: false,
    dbConnected: false,
    schemaReady: false,
    isInstalled: false,
    needsSetup: false,
    requiresInstallToken: false,
  });
  const [dbCheck, setDbCheck] = useState<DbTestResult | null>(null);
  const [checkingDb, setCheckingDb] = useState(false);
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [loginErr, setLoginErr] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [setupDoneMsg, setSetupDoneMsg] = useState('');

  // First-run Installation Wizard form
  const [setupUsername, setSetupUsername] = useState('admin');
  const [setupFullName, setSetupFullName] = useState('Super Administrator');
  const [setupEmail, setSetupEmail] = useState('info@codicature.com');
  const [setupPass, setSetupPass] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [installToken, setInstallToken] = useState('');
  const [requirePwChange, setRequirePwChange] = useState(false);
  const [setupErr, setSetupErr] = useState('');
  const [settingUp, setSettingUp] = useState(false);

  // Administrator-only pending database update check (never runs on public requests)
  const [pendingMig, setPendingMig] = useState<NonNullable<AdminDiagnosticsResult['migrations']> | null>(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [applyingUpdate, setApplyingUpdate] = useState(false);
  const [retryFailedAck, setRetryFailedAck] = useState(false);
  const [updateResult, setUpdateResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const unsub = subscribeStore(() => {
      setSyncInfo(getSyncInfo());
    });
    return unsub;
  }, []);

  const refreshAuthStatus = async () => {
    const res = await checkApiAuthStatus();
    setAuthStatus({ checked: true, ...res });
    // Only run secondary DB test when auth endpoint itself responded and reported setup needed or DB down
    if (res.isLive && res.state !== 'api_error' && !res.isInstalled && !res.locked && (!res.dbConnected || res.needsSetup)) {
      setCheckingDb(true);
      try {
        setDbCheck(await testDatabaseConnection());
      } catch {
        setDbCheck({ ok: false, error: 'Unable to run database connection test.' });
      } finally {
        setCheckingDb(false);
      }
    }
  };

  useEffect(() => {
    if (user) return;
    refreshAuthStatus().catch(() => {
      setAuthStatus((prev) => ({ ...prev, checked: true, isLive: false }));
    });
  }, [user]);

  useEffect(() => {
    if (!user || !syncInfo.isLive || (user.role !== 'super_admin' && user.role !== 'administrator')) {
      setPendingMig(null);
      return;
    }
    fetchAdminDiagnostics()
      .then((d) => {
        if (
          d.migrations &&
          (d.migrations.pending_count > 0 ||
            d.migrations.failed_count > 0 ||
            (d.migrations.checksum_mismatches?.length || 0) > 0)
        ) {
          setPendingMig(d.migrations);
        } else {
          setPendingMig(null);
        }
      })
      .catch(() => {
        // Ignore silent background check failures; manual Diagnostics reports real errors
      });
  }, [user, syncInfo.isLive]);

  const handleApplyDbUpdate = async () => {
    setApplyingUpdate(true);
    setUpdateResult(null);
    try {
      const res = await applyDatabaseUpdates({ retry_failed: retryFailedAck });
      if (!res.ok) {
        setUpdateResult({ ok: false, text: res.error || 'Database update stopped safely. Existing data was preserved.' });
        return;
      }
      const bkpNote = res.backup?.filename ? ` Validated backup saved (${res.backup.filename}).` : '';
      setUpdateResult({
        ok: true,
        text: `Applied ${res.applied_now.length} migration(s) safely.${bkpNote}`,
      });
      setRetryFailedAck(false);
      const refreshed = await fetchAdminDiagnostics().catch(() => null);
      if (
        refreshed?.migrations &&
        (refreshed.migrations.pending_count > 0 ||
          refreshed.migrations.failed_count > 0 ||
          (refreshed.migrations.checksum_mismatches?.length || 0) > 0)
      ) {
        setPendingMig(refreshed.migrations);
      } else {
        setPendingMig(null);
      }
    } catch (err) {
      setUpdateResult({ ok: false, text: err instanceof Error ? err.message : 'Unable to apply database update.' });
    } finally {
      setApplyingUpdate(false);
    }
  };

  const visibleGroups = useMemo(() => {
    const roles = Array.isArray(state.roles) ? state.roles : [];
    return NAV_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((item) => canAccessModule(user, item.key, roles)),
    })).filter((g) => g.items.length > 0);
  }, [user, state.roles]);

  const selectModule = (mod: ModuleKey) => {
    setActiveMod(mod);
    setUnknownSlug(undefined);
    setMobileMenuOpen(false);
    onNavigate(`/admin/${mod}`);
  };

  const quickHits = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q) return [];
    const hits: { label: string; sub: string; mod: ModuleKey }[] = [];
    (state.clients || [])
      .filter((c) => (c.organization_name || '').toLowerCase().includes(q))
      .slice(0, 3)
      .forEach((c) => hits.push({ label: c.organization_name, sub: 'Client', mod: 'clients' }));
    (state.subscriptions || [])
      .filter(
        (s) =>
          (s.service_name || '').toLowerCase().includes(q) ||
          (s.resource_identifier || '').toLowerCase().includes(q)
      )
      .slice(0, 3)
      .forEach((s) => hits.push({ label: s.service_name, sub: `Subscription · ${s.expiry_date}`, mod: 'renewals' }));
    (state.invoices || [])
      .filter(
        (i) =>
          (i.invoice_number || '').toLowerCase().includes(q) ||
          (i.client_name || '').toLowerCase().includes(q)
      )
      .slice(0, 3)
      .forEach((i) => hits.push({ label: i.invoice_number, sub: `Invoice · ${i.client_name}`, mod: 'invoices' }));
    (state.pages || [])
      .filter((p) => (p.title || '').toLowerCase().includes(q))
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

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupErr('');
    if (setupUsername.trim().length < 3) {
      setSetupErr('Username must be at least 3 characters.');
      return;
    }
    if (setupPass.length < 8) {
      setSetupErr('Password must be at least 8 characters.');
      return;
    }
    if (setupPass !== setupConfirm) {
      setSetupErr('Passwords do not match.');
      return;
    }
    setSettingUp(true);
    try {
      const result = await runInitialInstall({
        username: setupUsername.trim(),
        full_name: setupFullName.trim() || 'Super Administrator',
        email: setupEmail.trim(),
        password: setupPass,
        require_password_change: requirePwChange,
        install_token: installToken.trim(),
      });
      setLoginUser(setupUsername.trim().toLowerCase());
      setSetupPass('');
      setSetupConfirm('');
      setInstallToken('');
      setSetupDoneMsg(result.message + ' Sign in below with your administrator credentials.');
      setAuthStatus((prev) => ({ ...prev, checked: true, schemaReady: true, isInstalled: true, needsSetup: false }));
    } catch (err) {
      setSetupErr(err instanceof Error ? err.message : 'Unable to complete initial setup.');
    } finally {
      setSettingUp(false);
    }
  };

  const handlePasswordChange = async () => {
    if (!user || newPw.length < 8) {
      setPwMsg('New password must be at least 8 characters.');
      return;
    }
    if (!user.must_change_password && authStatus.isLive && !currentPw) {
      setPwMsg('Please enter your current password.');
      return;
    }
    setSavingPw(true);
    setPwMsg('');
    try {
      await changeMyPassword(newPw, currentPw);
      setUser(getSessionUser());
      setCurrentPw('');
      setNewPw('');
      setShowChangePw(false);
    } catch (err) {
      setPwMsg(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setSavingPw(false);
    }
  };

  if (!user) {
    if (!authStatus.checked) {
      return (
        <div className="min-h-screen bg-[#F5F5F7] flex items-center justify-center p-4">
          <div className="flex flex-col items-center gap-3 text-[#6E6E73]">
            <Loader2 className="w-6 h-6 animate-spin text-[#123B5D]" />
            <p className="text-sm font-medium">Loading administration console…</p>
          </div>
        </div>
      );
    }
    // Only display the Initial Installer when the API explicitly confirmed DB is connected and NOT installed/locked
    const showInitialInstaller =
      authStatus.isLive &&
      authStatus.state === 'needs_setup' &&
      authStatus.dbConnected &&
      !authStatus.isInstalled &&
      !authStatus.locked &&
      authStatus.needsSetup;
    if (showInitialInstaller) {
      return (
        <div className="min-h-screen bg-[#F5F5F7] flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-3xl bg-white border border-[#1D1D1F]/10 shadow-xl p-8 space-y-6">
            <div className="text-center space-y-2">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#123B5D] text-white mb-1">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight text-[#1D1D1F]">
                codiCature Initial Installer
              </h1>
              <p className="text-sm text-[#6E6E73]">
                Validates MySQL connectivity, installs missing tables safely without overwriting records, initializes INR / Asia/Kolkata settings, and locks setup permanently.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('/install')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#007AFF] hover:underline cursor-pointer"
              >
                Open Full 8-Step Installation Wizard (/install)
              </button>
            </div>

            {/* Real MySQL Connectivity Status (zero credentials exposed) */}
            <div className={`rounded-2xl border p-4 text-xs space-y-2 ${
              authStatus.dbConnected
                ? 'bg-[#ECFDF5] border-[#10B981]/25 text-[#065F46]'
                : 'bg-[#FEF2F2] border-[#DC2626]/20 text-[#991B1B]'
            }`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold">
                  {checkingDb ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : authStatus.dbConnected ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {authStatus.dbConnected
                      ? 'MySQL Connected (Ready to Install)'
                      : 'MySQL Not Connected Yet'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={refreshAuthStatus}
                  className="text-[11px] font-bold underline cursor-pointer"
                >
                  Re-test
                </button>
              </div>
              <p>
                {dbCheck?.database?.message || authStatus.error || (authStatus.dbConnected
                  ? `Database verified · ${dbCheck?.database?.tables_count ?? 0} tables detected · ${authStatus.timezone || 'Asia/Kolkata'} · ${authStatus.defaultCurrency || 'INR'}`
                  : 'Configure DB_HOST, DB_PORT, DB_NAME, DB_USER, and DB_PASS in your server .env file outside public_html, then click Re-test.')}
              </p>
              {dbCheck?.requirements && (
                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-current/15 text-[10px] font-semibold">
                  {[
                    [`PHP ${dbCheck.requirements.php_version}`, dbCheck.requirements.php_version_ok],
                    ['PDO MySQL', dbCheck.requirements.ext_pdo_mysql],
                    ['uploads writable', dbCheck.requirements.uploads_writable],
                    ['.env loaded', dbCheck.requirements.env_configured],
                    ['DB grants', dbCheck.database?.privileges_ok !== false],
                  ].map(([lbl, ok]) => (
                    <span
                      key={String(lbl)}
                      className={`rounded-full px-2 py-0.5 bg-white/75 border ${
                        ok ? 'border-[#10B981]/30 text-[#065F46]' : 'border-[#DC2626]/25 text-[#991B1B]'
                      }`}
                    >
                      {ok ? '✓' : '✕'} {lbl}
                    </span>
                  ))}
                  {typeof dbCheck.database?.pending_migrations_count === 'number' && dbCheck.database.pending_migrations_count > 0 && (
                    <span className="rounded-full px-2 py-0.5 bg-white/75 border border-[#D97706]/30 text-[#92400E]">
                      {dbCheck.database.pending_migrations_count} migration(s) ready
                    </span>
                  )}
                </div>
              )}
            </div>

            {authStatus.dbConnected && (
              <form onSubmit={handleSetup} className="space-y-4">
                {authStatus.requiresInstallToken && (
                  <div>
                    <label className={labelCls}>Installation Token (from server .env INSTALL_TOKEN)</label>
                    <input
                      type="password"
                      className={inputCls}
                      value={installToken}
                      onChange={(e) => setInstallToken(e.target.value)}
                      required
                    />
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls}>Admin Username</label>
                    <input
                      className={inputCls}
                      autoComplete="username"
                      value={setupUsername}
                      onChange={(e) => setSetupUsername(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Full Name</label>
                    <input
                      className={inputCls}
                      value={setupFullName}
                      onChange={(e) => setSetupFullName(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <div>
                  <label className={labelCls}>Administrator Email</label>
                  <input
                    type="email"
                    className={inputCls}
                    value={setupEmail}
                    onChange={(e) => setSetupEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls}>Password (min 8 chars)</label>
                    <input
                      type="password"
                      className={inputCls}
                      autoComplete="new-password"
                      value={setupPass}
                      onChange={(e) => setSetupPass(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Confirm Password</label>
                    <input
                      type="password"
                      className={inputCls}
                      autoComplete="new-password"
                      value={setupConfirm}
                      onChange={(e) => setSetupConfirm(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-[#6E6E73] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requirePwChange}
                    onChange={(e) => setRequirePwChange(e.target.checked)}
                  />
                  Require password change on first sign-in (check if using a temporary setup password)
                </label>
                {setupErr && (
                  <div className="rounded-xl bg-[#FEF2F2] border border-[#DC2626]/20 px-3.5 py-2.5 text-xs text-[#991B1B]">
                    {setupErr}
                  </div>
                )}
                <button type="submit" disabled={settingUp} className={`${btnPrimaryCls} w-full py-3`}>
                  {settingUp ? 'Installing Database & Locking Setup...' : 'Run Secure Installation'}
                </button>
              </form>
            )}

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

    return (
      <div className="min-h-screen bg-[#F5F5F7] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl bg-white border border-[#1D1D1F]/10 shadow-xl p-8 space-y-6">
          <div className="text-center space-y-2">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#123B5D] text-white mb-1">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#1D1D1F]">
              {state.theme?.logoTextPrimary || 'codi'}
              <span className="text-[#007AFF]">{state.theme?.logoTextAccent || 'Cature'}</span> Console
            </h1>
            <p className="text-sm text-[#6E6E73]">Private administration & business management portal</p>
          </div>

          {setupDoneMsg && (
            <div className="rounded-xl bg-[#ECFDF5] border border-[#10B981]/25 px-3.5 py-2.5 text-xs text-[#065F46] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{setupDoneMsg}</span>
            </div>
          )}

          {authStatus.isLive && (authStatus.state === 'api_error' || authStatus.state === 'db_unavailable') && (
            <div className="rounded-xl bg-[#FEF2F2] border border-[#DC2626]/20 px-3.5 py-3 text-xs text-[#991B1B] space-y-1.5">
              <div className="flex items-center justify-between gap-2 font-bold">
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  {authStatus.state === 'api_error' ? 'API Connection Issue' : 'Database Temporarily Unavailable'}
                </span>
                <button
                  type="button"
                  onClick={refreshAuthStatus}
                  className="text-[11px] underline cursor-pointer shrink-0"
                >
                  Retry
                </button>
              </div>
              <p>
                {authStatus.error || 'Unable to verify server status. Your installation and data remain untouched.'}
              </p>
              {authStatus.httpStatus !== undefined && authStatus.httpStatus > 0 && authStatus.endpoint && (
                <p className="font-mono text-[10px] opacity-80">
                  HTTP {authStatus.httpStatus} · {authStatus.endpoint}
                </p>
              )}
            </div>
          )}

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

          {authStatus.checked && !authStatus.isLive && (
            <div className="rounded-2xl bg-[#F5F5F7] border border-[#1D1D1F]/8 p-3.5 text-xs text-[#6E6E73] space-y-1">
              <p className="font-semibold text-[#1D1D1F]">Local Preview Initial Setup</p>
              <p>
                Use username <code className="font-mono text-[#123B5D]">admin</code> and initial setup password{' '}
                <code className="font-mono text-[#123B5D]">admin@123</code> for preview only. Production deployments use MySQL authentication with zero default credentials.
              </p>
            </div>
          )}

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
    if (unknownSlug) {
      return (
        <div className="rounded-2xl bg-white border border-[#1D1D1F]/10 p-10 text-center space-y-3">
          <h3 className="text-lg font-bold text-[#1D1D1F]">Admin Page Not Found</h3>
          <p className="text-sm text-[#6E6E73]">
            No console module matches <code className="font-mono text-[#123B5D]">/admin/{unknownSlug}</code>.
          </p>
          <button
            type="button"
            onClick={() => selectModule('dashboard')}
            className={`${btnPrimaryCls} mx-auto`}
          >
            Go to Dashboard
          </button>
        </div>
      );
    }
    if (!canAccessModule(user, activeMod, state.roles || [])) {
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
              {state.theme?.logoTextPrimary || 'codi'}
              <span className="text-[#007AFF]">{state.theme?.logoTextAccent || 'Cature'}</span>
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
            <div
              title={syncInfo.error || (syncInfo.isLive ? `MySQL v${syncInfo.version}` : 'Local preview mode')}
              className={`hidden md:inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold border ${
                syncInfo.state === 'error'
                  ? 'bg-[#FEF2F2] border-[#DC2626]/20 text-[#991B1B]'
                  : syncInfo.state === 'syncing'
                    ? 'bg-[#EFF6FF] border-[#2563EB]/20 text-[#1D4ED8]'
                    : syncInfo.isLive
                      ? 'bg-[#ECFDF5] border-[#10B981]/25 text-[#065F46]'
                      : 'bg-[#F5F5F7] border-[#1D1D1F]/10 text-[#6E6E73]'
              }`}
            >
              {syncInfo.state === 'syncing' ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : syncInfo.state === 'error' ? (
                <AlertTriangle className="w-3 h-3" />
              ) : syncInfo.isLive ? (
                <CheckCircle2 className="w-3 h-3" />
              ) : (
                <Database className="w-3 h-3" />
              )}
              <span>
                {syncInfo.state === 'syncing'
                  ? 'Syncing…'
                  : syncInfo.state === 'error'
                    ? 'Sync error'
                    : syncInfo.isLive
                      ? 'MySQL Saved'
                      : 'Preview Mode'}
              </span>
            </div>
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

        {pendingMig && (
          <div className="mx-4 sm:mx-6 mt-4 rounded-2xl border border-[#D97706]/30 bg-[#FFFBEB] px-4 py-3 flex flex-wrap items-center justify-between gap-2 no-print">
            <div className="flex items-center gap-2 text-xs font-medium text-[#92400E]">
              <Database className="w-4 h-4 shrink-0" />
              <span>
                Database update attention: {pendingMig.pending_count} pending, {pendingMig.failed_count} failed
                {(pendingMig.checksum_mismatches?.length || 0) > 0 ? `, ${pendingMig.checksum_mismatches?.length} checksum mismatch` : ''} (Schema {pendingMig.schema_version}).
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setUpdateResult(null);
                setShowUpdateModal(true);
              }}
              className="text-xs font-bold text-[#92400E] underline cursor-pointer"
            >
              Review & Apply Update
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
          <ErrorBoundary
            resetKey={`${activeMod}:${unknownSlug || ''}`}
            title="Unable to display this admin module"
            description="A runtime error occurred while rendering this section. Your data has not been modified."
            onGoHome={() => selectModule('dashboard')}
            homeLabel="Go to Dashboard"
          >
            {renderPanel()}
          </ErrorBoundary>
        </main>
      </div>

      <ModalShell
        open={showUpdateModal}
        title="Pending Database Update"
        size="md"
        onClose={() => {
          if (!applyingUpdate) setShowUpdateModal(false);
        }}
        footer={
          <>
            <button type="button" disabled={applyingUpdate} onClick={() => setShowUpdateModal(false)} className={btnSecondaryCls}>
              Close
            </button>
            {user.role === 'super_admin' && pendingMig && (
              <button
                type="button"
                disabled={
                  applyingUpdate ||
                  (pendingMig.checksum_mismatches?.length || 0) > 0 ||
                  (pendingMig.failed_count > 0 && !retryFailedAck)
                }
                onClick={handleApplyDbUpdate}
                className={btnPrimaryCls}
              >
                {applyingUpdate ? <Loader2 className="w-4 h-4 animate-spin" /> : <Database className="w-4 h-4" />}
                {applyingUpdate ? 'Backing Up & Updating…' : 'Apply Database Update'}
              </button>
            )}
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <p className="text-[#6E6E73]">
            A validated private database backup is created outside <code>public_html</code> before any schema changes run. If backup or migration fails, the update stops safely and preserves all existing business records.
          </p>
          {pendingMig && pendingMig.pending.length > 0 && (
            <div className="rounded-xl bg-[#F5F5F7] p-3 space-y-1">
              <div className="font-bold text-[#1D1D1F]">Pending Migrations ({pendingMig.pending.length})</div>
              {pendingMig.pending.map((f) => (
                <div key={f} className="font-mono text-[#123B5D]">{f}</div>
              ))}
            </div>
          )}
          {pendingMig && pendingMig.failed.length > 0 && (
            <div className="rounded-xl bg-[#FEF2F2] border border-[#DC2626]/20 p-3 space-y-2 text-[#991B1B]">
              <div className="font-bold">Failed Migrations Requiring Review</div>
              {pendingMig.failed.map((f) => (
                <div key={f.filename} className="font-mono">{f.filename}: {f.error}</div>
              ))}
              <label className="flex items-center gap-2 font-medium cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={retryFailedAck}
                  onChange={(e) => setRetryFailedAck(e.target.checked)}
                />
                I have reviewed the failure above and authorize retrying.
              </label>
            </div>
          )}
          {pendingMig && (pendingMig.checksum_mismatches?.length || 0) > 0 && (
            <div className="rounded-xl bg-[#FEF2F2] border border-[#DC2626]/20 p-3 space-y-1 text-[#991B1B]">
              <div className="font-bold">Checksum Mismatch Detected (Update Blocked)</div>
              {pendingMig.checksum_mismatches?.map((m) => (
                <div key={m.filename} className="font-mono">
                  {m.filename} (expected {m.expected}…, found {m.actual}…)
                </div>
              ))}
            </div>
          )}
          {user.role !== 'super_admin' && (
            <div className="rounded-xl bg-[#EFF6FF] border border-[#2563EB]/20 p-3 text-[#1D4ED8]">
              Only a Super Administrator can execute database migrations.
            </div>
          )}
          {updateResult && (
            <div className={`rounded-xl border px-3 py-2.5 font-medium ${
              updateResult.ok
                ? 'bg-[#ECFDF5] border-[#10B981]/25 text-[#065F46]'
                : 'bg-[#FEF2F2] border-[#DC2626]/20 text-[#991B1B]'
            }`}>
              {updateResult.text}
            </div>
          )}
        </div>
      </ModalShell>

      <ModalShell
        open={showChangePw || (authStatus.isLive && Boolean(user.must_change_password))}
        title={user.must_change_password ? 'Password Change Required' : 'Change Password'}
        size="md"
        onClose={() => {
          if (!(authStatus.isLive && user.must_change_password)) setShowChangePw(false);
        }}
        footer={
          <>
            {!(authStatus.isLive && user.must_change_password) && (
              <button type="button" onClick={() => setShowChangePw(false)} className={btnSecondaryCls}>Later</button>
            )}
            <button type="button" disabled={savingPw} onClick={handlePasswordChange} className={btnPrimaryCls}>
              {savingPw ? 'Updating...' : 'Update Password'}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-[#6E6E73]">Choose a strong unique password with at least 8 characters.</p>
          {!user.must_change_password && authStatus.isLive && (
            <input
              type="password"
              className={inputCls}
              placeholder="Current password"
              autoComplete="current-password"
              value={currentPw}
              onChange={(e) => setCurrentPw(e.target.value)}
            />
          )}
          <input
            type="password"
            className={inputCls}
            placeholder="New password"
            autoComplete="new-password"
            value={newPw}
            onChange={(e) => setNewPw(e.target.value)}
          />
          {pwMsg && <p className="text-xs text-[#B91C1C]">{pwMsg}</p>}
        </div>
      </ModalShell>
    </div>
  );
}
