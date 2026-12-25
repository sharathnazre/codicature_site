import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Building2,
  Database,
  FileSpreadsheet,
  Globe,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Users,
  X,
} from 'lucide-react';
import {
  AuthUser,
  Client,
  DashboardSummary,
  Invoice,
  NotificationLog,
  PortalUserRecord,
  Quotation,
} from '../../types';
import {
  apiClient,
  getCurrentUser,
  isLiveApiMode,
} from '../../services/apiClient';
import { PortalAuth } from './PortalAuth';
import { DashboardOverview } from './DashboardOverview';
import { ClientsRegistry } from './ClientsRegistry';
import { RenewalRow, RenewalsCenter } from './RenewalsCenter';
import { QuotationsQueue } from './QuotationsQueue';
import { GstBilling, InvoicePrefill } from './GstBilling';
import { HostingerSetup } from './HostingerSetup';
import { SettingsModule } from './SettingsModule';
import { UsersRoles } from './UsersRoles';
import { getServiceByPillarId } from '../../data/servicesContent';

export type PortalTab =
  | 'dashboard'
  | 'clients'
  | 'renewals'
  | 'quotations'
  | 'invoices'
  | 'settings'
  | 'users'
  | 'setup';

interface AdminPortalProps {
  initialTab?: PortalTab;
  onBackToSite: () => void;
}

const NAV_ITEMS: { id: PortalTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'clients', label: 'Clients & Services', icon: Building2 },
  { id: 'renewals', label: 'Renewals & Alerts', icon: Bell },
  { id: 'quotations', label: 'Quotations Queue', icon: Inbox },
  { id: 'invoices', label: 'GST Billing', icon: FileSpreadsheet },
  { id: 'settings', label: 'Business Settings', icon: Settings },
  { id: 'users', label: 'Users & Roles', icon: Users },
  { id: 'setup', label: 'Hostinger Setup', icon: Database },
];

export function AdminPortal({ initialTab = 'dashboard', onBackToSite }: AdminPortalProps) {
  const [user, setUser] = useState<AuthUser | null>(() => getCurrentUser());
  const [activeTab, setActiveTab] = useState<PortalTab>(initialTab);
  const [renewalFilter, setRenewalFilter] = useState('all');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [renewals, setRenewals] = useState<RenewalRow[]>([]);
  const [notifications, setNotifications] = useState<NotificationLog[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [portalUsers, setPortalUsers] = useState<PortalUserRecord[]>([]);
  const [invoicePrefill, setInvoicePrefill] = useState<InvoicePrefill | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const canAccess = useCallback(
    (tab: PortalTab, u: AuthUser | null) => {
      if (!u) return false;
      return u.role === 'super_admin' || u.permissions.includes(tab);
    },
    []
  );

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3400);
  }, []);

  const loadAllData = useCallback(
    async (filterOverride?: string) => {
      if (!user) return;
      setLoading(true);
      setError('');
      try {
        const [dash, cl, ren, notif, qt, inv, usr] = await Promise.all([
          apiClient.getDashboard(),
          canAccess('clients', user) ? apiClient.getClients() : Promise.resolve([]),
          canAccess('renewals', user) ? apiClient.getRenewals(filterOverride ?? renewalFilter) : Promise.resolve([]),
          canAccess('renewals', user) ? apiClient.getNotifications() : Promise.resolve([]),
          canAccess('quotations', user) ? apiClient.getQuotations() : Promise.resolve([]),
          canAccess('invoices', user) ? apiClient.getInvoices() : Promise.resolve([]),
          canAccess('users', user) ? apiClient.getUsers() : Promise.resolve([]),
        ]);
        setSummary(dash);
        setClients(cl);
        setRenewals(ren);
        setNotifications(notif);
        setQuotations(qt);
        setInvoices(inv);
        setPortalUsers(usr);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load portal data.');
      } finally {
        setLoading(false);
      }
    },
    [renewalFilter, user, canAccess]
  );

  useEffect(() => {
    if (!user) return;
    if (!canAccess(activeTab, user)) {
      const firstAllowed = NAV_ITEMS.find((item) => canAccess(item.id, user));
      if (firstAllowed && firstAllowed.id !== activeTab) {
        setActiveTab(firstAllowed.id);
      }
    }
    loadAllData();
  }, [user, activeTab, canAccess, loadAllData]);

  const handleFilterChange = async (nextFilter: string) => {
    setRenewalFilter(nextFilter);
    try {
      const ren = await apiClient.getRenewals(nextFilter);
      setRenewals(ren);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to filter renewals.');
    }
  };

  const handleNavigate = (tab: string, filter?: string) => {
    setActiveTab(tab as PortalTab);
    setMobileNavOpen(false);
    if (tab === 'renewals' && filter) {
      handleFilterChange(filter);
    }
  };

  const handleCreateInvoiceFromService = (row: RenewalRow) => {
    setInvoicePrefill({
      client_id: row.client_id,
      client_name: row.company_name,
      client_gstin: row.gstin,
      client_state_code: row.state_code,
      client_state_name: row.state_name,
      client_address: row.state_name,
      description: `${row.service_name} (${row.billing_cycle} Renewal)`,
      sac_code: row.sac_code,
      unit_price: row.charge_inr,
    });
    setActiveTab('invoices');
  };

  const handleCreateInvoiceFromQuotation = (q: Quotation) => {
    const matched = getServiceByPillarId(q.service_category);
    setInvoicePrefill({
      client_id: q.converted_client_id,
      client_name: q.company_name,
      client_gstin: '',
      client_state_code: q.state_code,
      client_state_name: q.state_name,
      client_address: q.state_name,
      description: `${q.service_category} (${q.reference_no})`,
      sac_code: matched?.sacCode || '998314',
      unit_price: q.estimated_budget || 0,
    });
    setActiveTab('invoices');
  };

  const handleSignOut = async () => {
    await apiClient.logout();
    setUser(null);
  };

  if (!user) {
    return (
      <PortalAuth
        onAuthenticated={(authenticatedUser) => {
          setUser(authenticatedUser);
        }}
        onBackToSite={onBackToSite}
      />
    );
  }

  const visibleNavItems = NAV_ITEMS.filter((item) => canAccess(item.id, user));
  const currentNav = visibleNavItems.find((n) => n.id === activeTab) || visibleNavItems[0] || NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-[#060B16] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 shrink-0 bg-[#0A1122] border-r border-[#16233B] no-print">
        <div className="h-16 px-6 flex items-center border-b border-[#16233B]">
          <button
            type="button"
            onClick={onBackToSite}
            className="font-display text-xl font-extrabold tracking-tight text-white whitespace-nowrap"
          >
            codi<span className="text-blue-500">Cature</span>
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const badgeCount =
              item.id === 'quotations'
                ? quotations.filter((q) => q.status === 'New').length
                : item.id === 'renewals' && summary
                  ? summary.expiry_buckets.overdue + summary.kpis.upcoming_renewals_30
                  : 0;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600/15 text-blue-300 border border-blue-500/30'
                    : 'text-slate-400 hover:text-white hover:bg-[#101A30] border border-transparent'
                }`}
              >
                <span className="inline-flex items-center gap-3 min-w-0 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {badgeCount > 0 && (
                  <span className="font-mono text-xs tabular-nums text-slate-300">
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#16233B] space-y-2">
          <div className="px-2 pb-2">
            <p className="text-xs font-semibold text-white truncate">
              {user.full_name || user.username}
            </p>
            <p className="text-[11px] text-slate-400 truncate capitalize">
              {user.role.replace('_', ' ')} · {isLiveApiMode() ? 'Live MySQL' : 'Preview'}
            </p>
          </div>
          <button
            type="button"
            onClick={onBackToSite}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white bg-[#101A30] hover:bg-[#172541] rounded-lg transition-colors"
          >
            <Globe className="w-3.5 h-3.5" />
            Public Website
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-400 hover:text-red-300 hover:bg-red-950/25 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-950/75"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-[#0A1122] border-r border-[#16233B] flex flex-col z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-[#16233B]">
              <span className="font-display text-lg font-extrabold text-white">
                codi<span className="text-blue-500">Cature</span>
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      active
                        ? 'bg-blue-600/15 text-blue-300'
                        : 'text-slate-400 hover:text-white hover:bg-[#101A30]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[#16233B] space-y-2">
              <button
                type="button"
                onClick={onBackToSite}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-[#101A30] rounded-lg"
              >
                <Globe className="w-3.5 h-3.5" />
                Public Website
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-400 hover:text-red-300 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-8 bg-[#060B16]/95 backdrop-blur-md border-b border-[#16233B] flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 text-slate-300 hover:text-white border border-[#1E2D4A] rounded-lg"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <p className="text-xs text-slate-400 truncate">
                Admin Portal / {currentNav.label}
              </p>
              <h1 className="text-base sm:text-lg font-bold text-white truncate leading-tight">
                {currentNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs text-slate-400">
              {isLiveApiMode() ? 'Hostinger MySQL' : 'Preview Mode'}
            </span>
            <button
              type="button"
              onClick={onBackToSite}
              className="px-3.5 py-2 text-xs font-medium text-slate-200 bg-[#0F172A] hover:bg-[#172541] border border-[#243554] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              View Site
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1360px] w-full mx-auto">
          {error && (
            <div className="mb-5 rounded-xl bg-red-950/40 border border-red-900/60 px-4 py-3 text-sm text-red-300">
              {error}
            </div>
          )}

          {loading && !summary ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-28 rounded-xl bg-[#0D1629] border border-[#1E2D4A] animate-pulse"
                />
              ))}
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && summary && (
                <DashboardOverview
                  summary={summary}
                  quotations={quotations}
                  invoices={invoices}
                  onNavigate={handleNavigate}
                />
              )}

              {activeTab === 'clients' && (
                <ClientsRegistry
                  clients={clients}
                  onRefresh={() => loadAllData()}
                  onToast={showToast}
                />
              )}

              {activeTab === 'renewals' && (
                <RenewalsCenter
                  renewals={renewals}
                  notifications={notifications}
                  activeFilter={renewalFilter}
                  onFilterChange={handleFilterChange}
                  onRefresh={() => loadAllData()}
                  onCreateInvoiceFromService={handleCreateInvoiceFromService}
                  onToast={showToast}
                />
              )}

              {activeTab === 'quotations' && (
                <QuotationsQueue
                  quotations={quotations}
                  onRefresh={() => loadAllData()}
                  onToast={showToast}
                  onConvertedToClient={() => handleNavigate('clients')}
                  onConvertToInvoice={handleCreateInvoiceFromQuotation}
                />
              )}

              {activeTab === 'invoices' && (
                <GstBilling
                  clients={clients}
                  invoices={invoices}
                  prefill={invoicePrefill}
                  onClearPrefill={() => setInvoicePrefill(null)}
                  onRefresh={() => loadAllData()}
                  onToast={showToast}
                />
              )}

              {activeTab === 'settings' && canAccess('settings', user) && (
                <SettingsModule onToast={showToast} />
              )}

              {activeTab === 'users' && canAccess('users', user) && (
                <UsersRoles
                  currentUser={user}
                  users={portalUsers}
                  onRefresh={() => loadAllData()}
                  onToast={showToast}
                />
              )}

              {activeTab === 'setup' && canAccess('setup', user) && (
                <HostingerSetup
                  onModeChanged={() => {
                    if (isLiveApiMode()) {
                      setUser(null);
                    } else {
                      loadAllData();
                    }
                  }}
                  onToast={showToast}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Inline Toast Feedback */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 no-print max-w-sm rounded-lg bg-[#12203B] border border-blue-500/50 text-white text-xs font-medium px-4 py-3 shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}
