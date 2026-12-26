import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  ChevronRight,
  Star,
  Globe,
  X,
} from 'lucide-react';
import { EnterpriseUser, ModuleKey, RoleDefinition } from '../../types/enterprise';
import { canAccessModule } from '../../services/platformStore';

export type NavIconComponent = React.ComponentType<{ className?: string }>;

export interface AdminNavItem {
  key: ModuleKey;
  label: string;
  icon: NavIconComponent;
  keywords?: string[];
}

export interface AdminNavGroup {
  id: string;
  title: string;
  icon: NavIconComponent;
  items: AdminNavItem[];
}

export const ADMIN_DASHBOARD_ITEM: AdminNavItem = {
  key: 'dashboard',
  label: 'Dashboard',
  icon: LayoutDashboard,
  keywords: ['home', 'overview', 'kpi', 'summary'],
};

export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    id: 'client_management',
    title: 'Client Management',
    icon: Users,
    items: [
      { key: 'clients', label: 'Clients CRM', icon: Users, keywords: ['customers', 'accounts', 'companies', 'crm'] },
      { key: 'enquiries', label: 'Enquiries', icon: Inbox, keywords: ['leads', 'messages', 'contact', 'inbox'] },
    ],
  },
  {
    id: 'products_vendors',
    title: 'Products & Vendors',
    icon: Package,
    items: [
      { key: 'products', label: 'Product Catalog', icon: Package, keywords: ['catalog', 'items', 'plans', 'pricing', 'sku'] },
      { key: 'vendors', label: 'Vendors', icon: Building2, keywords: ['suppliers', 'providers', 'registrars', 'partners'] },
    ],
  },
  {
    id: 'service_management',
    title: 'Service Management',
    icon: RefreshCw,
    items: [
      { key: 'subscriptions', label: 'Subscriptions', icon: RefreshCw, keywords: ['recurring', 'hosting', 'domains', 'ssl', 'email'] },
      { key: 'renewals', label: 'Renewals Center', icon: CalendarClock, keywords: ['expiry', 'expiring', 'due', 'renewal'] },
      { key: 'amc', label: 'AMC Contracts', icon: ShieldCheck, keywords: ['maintenance', 'contracts', 'sla', 'annual'] },
      { key: 'projects', label: 'Projects', icon: FolderKanban, keywords: ['tasks', 'deliverables', 'milestones'] },
      { key: 'tickets', label: 'Support Tickets', icon: LifeBuoy, keywords: ['helpdesk', 'issues', 'requests', 'support'] },
    ],
  },
  {
    id: 'finance_billing',
    title: 'Finance & Billing',
    icon: Receipt,
    items: [
      { key: 'quotations', label: 'Quotations', icon: FileText, keywords: ['quotes', 'estimates', 'proposals'] },
      { key: 'invoices', label: 'Invoices & GST', icon: Receipt, keywords: ['billing', 'tax', 'gst', 'create invoice', 'bills'] },
      { key: 'payments', label: 'Payments', icon: CreditCard, keywords: ['receipts', 'transactions', 'collections', 'paid'] },
      { key: 'expenses', label: 'Expenses', icon: TrendingDown, keywords: ['costs', 'spend', 'outgoing', 'bills'] },
      { key: 'reports', label: 'Reports & Export', icon: BarChart3, keywords: ['analytics', 'csv', 'summary', 'export', 'finance'] },
    ],
  },
  {
    id: 'website_management',
    title: 'Website Management',
    icon: Globe,
    items: [
      { key: 'cms_pages', label: 'Pages & Builder', icon: FileCode2, keywords: ['cms', 'builder', 'sections', 'landing', 'seo'] },
      { key: 'cms_services', label: 'Services', icon: Briefcase, keywords: ['offerings', 'website services'] },
      { key: 'cms_content', label: 'Solutions & Blog', icon: Layers, keywords: ['blog', 'articles', 'case studies', 'portfolio', 'faq'] },
      { key: 'cms_media', label: 'Media Library', icon: ImageIcon, keywords: ['images', 'uploads', 'files', 'assets'] },
      { key: 'cms_navigation', label: 'Navigation & Footer', icon: Menu, keywords: ['header', 'footer', 'menu', 'links'] },
      { key: 'cms_theme', label: 'Theme & Brand', icon: Palette, keywords: ['colors', 'logo', 'fonts', 'branding'] },
    ],
  },
  {
    id: 'administration',
    title: 'Administration',
    icon: UserCog,
    items: [
      { key: 'notifications', label: 'Notifications', icon: Bell, keywords: ['alerts', 'reminders', 'emails', 'templates'] },
      { key: 'integrations', label: 'Integrations', icon: Plug, keywords: ['smtp', 'whatsapp', 'razorpay', 'api', 'webhooks'] },
      { key: 'users', label: 'Users & Roles', icon: UserCog, keywords: ['rbac', 'permissions', 'staff', 'admins', 'access'] },
      { key: 'audit', label: 'Audit Logs', icon: ClipboardList, keywords: ['history', 'activity', 'security', 'logs'] },
      { key: 'settings', label: 'Settings', icon: Settings, keywords: ['company', 'bank', 'gstin', 'preferences', 'config'] },
    ],
  },
  {
    id: 'system_maintenance',
    title: 'System & Maintenance',
    icon: Server,
    items: [
      { key: 'backups', label: 'Backups', icon: Database, keywords: ['restore', 'export', 'snapshot', 'database'] },
      { key: 'setup', label: 'Hostinger Setup', icon: Server, keywords: ['mysql', 'diagnostics', 'env', 'migrations', 'hosting'] },
    ],
  },
];

const DEFAULT_EXPANDED_GROUP_IDS = [
  'client_management',
  'products_vendors',
  'service_management',
  'finance_billing',
];

const DEFAULT_PINNED_KEYS: ModuleKey[] = [
  'clients',
  'invoices',
  'products',
  'renewals',
  'payments',
];

const ALL_ITEMS_BY_KEY: Record<ModuleKey, { item: AdminNavItem; groupTitle?: string }> = (() => {
  const map = {} as Record<ModuleKey, { item: AdminNavItem; groupTitle?: string }>;
  map[ADMIN_DASHBOARD_ITEM.key] = { item: ADMIN_DASHBOARD_ITEM };
  for (const group of ADMIN_NAV_GROUPS) {
    for (const item of group.items) {
      map[item.key] = { item, groupTitle: group.title };
    }
  }
  return map;
})();

export function findParentGroupId(mod: ModuleKey): string | null {
  for (const group of ADMIN_NAV_GROUPS) {
    if (group.items.some((item) => item.key === mod)) {
      return group.id;
    }
  }
  return null;
}

export function getAllNavModuleKeys(): ModuleKey[] {
  return [
    ADMIN_DASHBOARD_ITEM.key,
    ...ADMIN_NAV_GROUPS.flatMap((g) => g.items.map((item) => item.key)),
  ];
}

export function filterNavGroupsForUser(
  user: EnterpriseUser | null,
  roles: RoleDefinition[]
): AdminNavGroup[] {
  return ADMIN_NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => canAccessModule(user, item.key, roles)),
  })).filter((group) => group.items.length > 0);
}

function getUserStorageSuffix(user: EnterpriseUser): string {
  if (typeof user.id === 'number' && Number.isFinite(user.id)) return String(user.id);
  return (user.username || 'admin').trim().toLowerCase() || 'admin';
}

function readJsonStorage<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonStorage(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function matchesSearch(item: AdminNavItem, groupTitle: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (item.label.toLowerCase().includes(q)) return true;
  if (item.key.toLowerCase().includes(q)) return true;
  if (groupTitle.toLowerCase().includes(q)) return true;
  if (item.keywords?.some((kw) => kw.toLowerCase().includes(q))) return true;
  return false;
}

interface AdminSidebarProps {
  user: EnterpriseUser;
  roles: RoleDefinition[];
  activeMod: ModuleKey;
  logoPrimary?: string;
  logoAccent?: string;
  desktopOpen: boolean;
  onToggleDesktop: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectModule: (mod: ModuleKey) => void;
  onViewPublicSite: () => void;
  onSignOut: () => void;
}

interface FlyoutState {
  groupId: string;
  top: number;
  left: number;
}

interface TooltipState {
  label: string;
  top: number;
  left: number;
}

export function AdminSidebar({
  user,
  roles,
  activeMod,
  logoPrimary,
  logoAccent,
  desktopOpen,
  onToggleDesktop,
  mobileOpen,
  onCloseMobile,
  onSelectModule,
  onViewPublicSite,
  onSignOut,
}: AdminSidebarProps) {
  const userSuffix = useMemo(() => getUserStorageSuffix(user), [user]);
  const expandedStorageKey = `cc_admin_nav_expanded_v1:${userSuffix}`;
  const pinsStorageKey = `cc_admin_nav_pins_v1:${userSuffix}`;
  const quickOpenStorageKey = `cc_admin_nav_quick_open_v1:${userSuffix}`;

  const [expandedGroups, setExpandedGroups] = useState<string[]>(() => {
    const saved = readJsonStorage<string[] | null>(expandedStorageKey, null);
    const validIds = new Set(ADMIN_NAV_GROUPS.map((g) => g.id));
    const base = Array.isArray(saved)
      ? saved.filter((id) => validIds.has(id))
      : DEFAULT_EXPANDED_GROUP_IDS;
    const activeParent = findParentGroupId(activeMod);
    if (activeParent && !base.includes(activeParent)) {
      return [...base, activeParent];
    }
    return base;
  });

  const [pinnedKeys, setPinnedKeys] = useState<ModuleKey[]>(() => {
    const saved = readJsonStorage<string[] | null>(pinsStorageKey, null);
    if (Array.isArray(saved)) {
      return saved.filter((k): k is ModuleKey => k in ALL_ITEMS_BY_KEY);
    }
    return DEFAULT_PINNED_KEYS.filter((k) => k in ALL_ITEMS_BY_KEY);
  });

  const [quickOpen, setQuickOpen] = useState<boolean>(() => {
    const saved = readJsonStorage<boolean | null>(quickOpenStorageKey, null);
    return typeof saved === 'boolean' ? saved : true;
  });

  const [menuQuery, setMenuQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement | null>(null);

  const [flyout, setFlyout] = useState<FlyoutState | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const flyoutTimerRef = useRef<number | null>(null);

  // Reload per-user preferences when switching logged-in account
  useEffect(() => {
    const savedExpanded = readJsonStorage<string[] | null>(expandedStorageKey, null);
    const validIds = new Set(ADMIN_NAV_GROUPS.map((g) => g.id));
    const base = Array.isArray(savedExpanded)
      ? savedExpanded.filter((id) => validIds.has(id))
      : DEFAULT_EXPANDED_GROUP_IDS;
    const activeParent = findParentGroupId(activeMod);
    setExpandedGroups(
      activeParent && !base.includes(activeParent) ? [...base, activeParent] : base
    );

    const savedPins = readJsonStorage<string[] | null>(pinsStorageKey, null);
    setPinnedKeys(
      Array.isArray(savedPins)
        ? savedPins.filter((k): k is ModuleKey => k in ALL_ITEMS_BY_KEY)
        : DEFAULT_PINNED_KEYS.filter((k) => k in ALL_ITEMS_BY_KEY)
    );

    const savedQuick = readJsonStorage<boolean | null>(quickOpenStorageKey, null);
    setQuickOpen(typeof savedQuick === 'boolean' ? savedQuick : true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandedStorageKey, pinsStorageKey, quickOpenStorageKey]);

  // Auto-expand parent group of the active module on mount, navigation, and Back/Forward
  useEffect(() => {
    const parentId = findParentGroupId(activeMod);
    if (!parentId) return;
    setExpandedGroups((prev) => {
      if (prev.includes(parentId)) return prev;
      const next = [...prev, parentId];
      writeJsonStorage(expandedStorageKey, next);
      return next;
    });
  }, [activeMod, expandedStorageKey]);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  // Clear floating popovers when sidebar expands
  useEffect(() => {
    if (desktopOpen) {
      setFlyout(null);
      setTooltip(null);
    }
  }, [desktopOpen]);

  useEffect(() => {
    return () => {
      if (flyoutTimerRef.current) window.clearTimeout(flyoutTimerRef.current);
    };
  }, []);

  const safeRoles = useMemo(() => (Array.isArray(roles) ? roles : []), [roles]);

  const canSeeDashboard = useMemo(
    () => canAccessModule(user, ADMIN_DASHBOARD_ITEM.key, safeRoles),
    [user, safeRoles]
  );

  const visibleGroups = useMemo(
    () => filterNavGroupsForUser(user, safeRoles),
    [user, safeRoles]
  );

  const trimmedQuery = menuQuery.trim();
  const isSearching = trimmedQuery.length > 0;

  const dashboardMatches = useMemo(
    () => canSeeDashboard && matchesSearch(ADMIN_DASHBOARD_ITEM, 'Dashboard', trimmedQuery),
    [canSeeDashboard, trimmedQuery]
  );

  const filteredGroups = useMemo(() => {
    if (!isSearching) return visibleGroups;
    return visibleGroups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => matchesSearch(item, group.title, trimmedQuery)),
      }))
      .filter((group) => group.items.length > 0);
  }, [visibleGroups, isSearching, trimmedQuery]);

  const visiblePinnedItems = useMemo(() => {
    return pinnedKeys
      .map((key) => ALL_ITEMS_BY_KEY[key]?.item)
      .filter((item): item is AdminNavItem => Boolean(item) && canAccessModule(user, item.key, safeRoles));
  }, [pinnedKeys, user, safeRoles]);

  const toggleGroup = (groupId: string) => {
    setExpandedGroups((prev) => {
      const next = prev.includes(groupId)
        ? prev.filter((id) => id !== groupId)
        : [...prev, groupId];
      writeJsonStorage(expandedStorageKey, next);
      return next;
    });
  };

  const toggleQuickOpen = () => {
    setQuickOpen((prev) => {
      const next = !prev;
      writeJsonStorage(quickOpenStorageKey, next);
      return next;
    });
  };

  const togglePin = (key: ModuleKey, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setPinnedKeys((prev) => {
      const next = prev.includes(key)
        ? prev.filter((k) => k !== key)
        : [...prev, key];
      writeJsonStorage(pinsStorageKey, next);
      return next;
    });
  };

  const handleSelect = (key: ModuleKey) => {
    setFlyout(null);
    setTooltip(null);
    onSelectModule(key);
    if (isSearching) {
      setMenuQuery('');
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      if (menuQuery) {
        e.stopPropagation();
        setMenuQuery('');
      } else if (mobileOpen) {
        onCloseMobile();
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (dashboardMatches) {
        handleSelect(ADMIN_DASHBOARD_ITEM.key);
        return;
      }
      const firstGroup = filteredGroups[0];
      const firstItem = firstGroup?.items[0];
      if (firstItem) {
        handleSelect(firstItem.key);
      }
    }
  };

  const cancelFlyoutClose = () => {
    if (flyoutTimerRef.current) {
      window.clearTimeout(flyoutTimerRef.current);
      flyoutTimerRef.current = null;
    }
  };

  const scheduleFlyoutClose = () => {
    cancelFlyoutClose();
    flyoutTimerRef.current = window.setTimeout(() => {
      setFlyout(null);
    }, 120);
  };

  const openFlyout = (groupId: string, el: HTMLElement) => {
    cancelFlyoutClose();
    setTooltip(null);
    const rect = el.getBoundingClientRect();
    const maxTop = typeof window !== 'undefined' ? Math.max(12, window.innerHeight - 320) : rect.top;
    setFlyout({
      groupId,
      top: Math.min(rect.top, maxTop),
      left: rect.right + 8,
    });
  };

  const showTooltip = (label: string, el: HTMLElement) => {
    if (flyout) return;
    const rect = el.getBoundingClientRect();
    setTooltip({
      label,
      top: rect.top + rect.height / 2,
      left: rect.right + 10,
    });
  };

  const hideTooltip = () => setTooltip(null);

  const activeFlyoutGroup = flyout
    ? visibleGroups.find((g) => g.id === flyout.groupId) || null
    : null;

  const renderExpandedNav = (searchRef: React.RefObject<HTMLInputElement | null>) => (
    <>
      {/* Menu Search */}
      <div className="px-3 pt-3 pb-2 shrink-0">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#6E6E73] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchRef}
            type="text"
            value={menuQuery}
            onChange={(e) => setMenuQuery(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder="Search menu..."
            aria-label="Search admin menu"
            className="w-full rounded-xl bg-[#F5F5F7] pl-8 pr-7 py-2 text-xs font-medium text-[#1D1D1F] placeholder:text-[#6E6E73] border border-transparent focus:border-[#007AFF]/30 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#007AFF]/15 transition"
          />
          {menuQuery && (
            <button
              type="button"
              onClick={() => setMenuQuery('')}
              aria-label="Clear menu search"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded-md text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-[#1D1D1F]/8 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Menu Body */}
      <nav aria-label="Admin navigation" className="flex-1 min-h-0 overflow-y-auto px-3 pb-4 pt-1 space-y-2">
        {/* Dashboard (Top-Level) */}
        {dashboardMatches && (
          <div className="group/item relative">
            <button
              type="button"
              onClick={() => handleSelect(ADMIN_DASHBOARD_ITEM.key)}
              aria-current={activeMod === ADMIN_DASHBOARD_ITEM.key ? 'page' : undefined}
              className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-semibold transition cursor-pointer ${
                activeMod === ADMIN_DASHBOARD_ITEM.key
                  ? 'bg-[#123B5D] text-white shadow-sm'
                  : 'text-[#1D1D1F] hover:bg-[#F5F5F7]'
              }`}
            >
              <ADMIN_DASHBOARD_ITEM.icon className="w-4 h-4 shrink-0" />
              <span className="truncate flex-1 text-left">{ADMIN_DASHBOARD_ITEM.label}</span>
            </button>
          </div>
        )}

        {/* Quick Access / Favorites */}
        {!isSearching && (
          <div className="pt-1 pb-1 border-b border-[#1D1D1F]/6">
            <button
              type="button"
              onClick={toggleQuickOpen}
              aria-expanded={quickOpen}
              className="w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-[0.09em] text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-[#F5F5F7]/70 transition cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Star className="w-3 h-3 text-[#007AFF] fill-[#007AFF]/15" />
                Quick Access
              </span>
              <ChevronRight
                className={`w-3.5 h-3.5 transition-transform duration-200 ${quickOpen ? 'rotate-90' : ''}`}
              />
            </button>
            <div
              className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                quickOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
              }`}
            >
              <div className="overflow-hidden">
                {visiblePinnedItems.length > 0 ? (
                  <div className="pt-1 pb-1 space-y-0.5">
                    {visiblePinnedItems.map((item) => {
                      const Icon = item.icon;
                      const active = activeMod === item.key;
                      return (
                        <div key={`pin-${item.key}`} className="group/pin flex items-center">
                          <button
                            type="button"
                            onClick={() => handleSelect(item.key)}
                            aria-current={active ? 'page' : undefined}
                            className={`w-full flex items-center gap-2.5 rounded-xl pl-3 pr-2 py-1.5 text-[12.5px] font-medium transition cursor-pointer ${
                              active
                                ? 'bg-[#123B5D] text-white'
                                : 'text-[#1D1D1F]/80 hover:bg-[#F5F5F7] hover:text-[#1D1D1F]'
                            }`}
                          >
                            <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-white' : 'text-[#007AFF]'}`} />
                            <span className="truncate flex-1 text-left">{item.label}</span>
                            <span
                              role="button"
                              tabIndex={0}
                              title={`Unpin ${item.label}`}
                              aria-label={`Unpin ${item.label} from Quick Access`}
                              onClick={(e) => togglePin(item.key, e)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  togglePin(item.key, e as unknown as React.MouseEvent);
                                }
                              }}
                              className={`p-1 rounded-md opacity-0 group-hover/pin:opacity-100 focus:opacity-100 transition ${
                                active
                                  ? 'text-white/75 hover:text-white hover:bg-white/15'
                                  : 'text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-[#1D1D1F]/8'
                              }`}
                            >
                              <X className="w-3 h-3" />
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="px-3 py-1.5 text-[11px] text-[#6E6E73]">
                    Star any module below to pin it here.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Collapsible Parent Groups */}
        <div className="space-y-1 pt-1">
          {filteredGroups.map((group) => {
            const GroupIcon = group.icon;
            const isExpanded = isSearching || expandedGroups.includes(group.id);
            const hasActiveChild = group.items.some((item) => item.key === activeMod);

            return (
              <div key={group.id} className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={isExpanded}
                  className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-[12.5px] font-semibold transition cursor-pointer ${
                    hasActiveChild
                      ? 'text-[#123B5D] bg-[#123B5D]/[0.06] hover:bg-[#123B5D]/[0.1]'
                      : 'text-[#1D1D1F]/85 hover:bg-[#F5F5F7] hover:text-[#1D1D1F]'
                  }`}
                >
                  <GroupIcon
                    className={`w-4 h-4 shrink-0 ${
                      hasActiveChild ? 'text-[#007AFF]' : 'text-[#6E6E73]'
                    }`}
                  />
                  <span className="truncate flex-1 text-left">{group.title}</span>
                  {hasActiveChild && !isExpanded && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#007AFF] shrink-0" />
                  )}
                  <ChevronRight
                    className={`w-3.5 h-3.5 shrink-0 text-[#6E6E73] transition-transform duration-200 ${
                      isExpanded ? 'rotate-90 text-[#123B5D]' : ''
                    }`}
                  />
                </button>

                <div
                  className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                    isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="ml-[19px] pl-2.5 py-0.5 border-l border-[#1D1D1F]/10 space-y-0.5">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const active = activeMod === item.key;
                        const isPinned = pinnedKeys.includes(item.key);
                        return (
                          <div key={item.key} className="group/sub flex items-center">
                            <button
                              type="button"
                              onClick={() => handleSelect(item.key)}
                              aria-current={active ? 'page' : undefined}
                              className={`w-full flex items-center gap-2 rounded-lg pl-2.5 pr-1.5 py-1.5 text-[12.5px] font-medium transition cursor-pointer ${
                                active
                                  ? 'bg-[#123B5D] text-white shadow-sm'
                                  : 'text-[#6E6E73] hover:bg-[#F5F5F7] hover:text-[#1D1D1F]'
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate flex-1 text-left">{item.label}</span>
                              <span
                                role="button"
                                tabIndex={0}
                                title={isPinned ? `Unpin ${item.label}` : `Pin ${item.label} to Quick Access`}
                                aria-label={isPinned ? `Unpin ${item.label}` : `Pin ${item.label} to Quick Access`}
                                onClick={(e) => togglePin(item.key, e)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    togglePin(item.key, e as unknown as React.MouseEvent);
                                  }
                                }}
                                className={`p-1 rounded transition ${
                                  isPinned
                                    ? active
                                      ? 'text-[#FFD60A] opacity-100'
                                      : 'text-[#007AFF] opacity-80 hover:opacity-100'
                                    : active
                                    ? 'text-white/60 hover:text-white opacity-0 group-hover/sub:opacity-100 focus:opacity-100'
                                    : 'text-[#6E6E73]/70 hover:text-[#007AFF] opacity-0 group-hover/sub:opacity-100 focus:opacity-100'
                                }`}
                              >
                                <Star className={`w-3 h-3 ${isPinned ? 'fill-current' : ''}`} />
                              </span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {isSearching && !dashboardMatches && filteredGroups.length === 0 && (
          <div className="px-3 py-6 text-center space-y-2">
            <p className="text-xs font-medium text-[#6E6E73]">No matching menu items</p>
            <button
              type="button"
              onClick={() => setMenuQuery('')}
              className="text-xs font-semibold text-[#007AFF] hover:underline cursor-pointer"
            >
              Clear search
            </button>
          </div>
        )}
      </nav>
    </>
  );

  const renderCollapsedDesktopNav = () => (
    <nav
      aria-label="Admin navigation (compact)"
      className="flex-1 min-h-0 overflow-y-auto px-2 py-3 flex flex-col items-center gap-1.5"
    >
      {/* Search Trigger */}
      <button
        type="button"
        onClick={() => {
          onToggleDesktop();
          window.setTimeout(() => searchInputRef.current?.focus(), 220);
        }}
        onMouseEnter={(e) => showTooltip('Search menu', e.currentTarget)}
        onMouseLeave={hideTooltip}
        aria-label="Search admin menu"
        className="w-10 h-10 rounded-xl flex items-center justify-center text-[#6E6E73] bg-[#F5F5F7] hover:text-[#1D1D1F] hover:bg-[#1D1D1F]/8 transition cursor-pointer mb-1"
      >
        <Search className="w-4 h-4" />
      </button>

      {/* Dashboard */}
      {canSeeDashboard && (
        <button
          type="button"
          onClick={() => handleSelect(ADMIN_DASHBOARD_ITEM.key)}
          onMouseEnter={(e) => showTooltip(ADMIN_DASHBOARD_ITEM.label, e.currentTarget)}
          onMouseLeave={hideTooltip}
          aria-label={ADMIN_DASHBOARD_ITEM.label}
          aria-current={activeMod === ADMIN_DASHBOARD_ITEM.key ? 'page' : undefined}
          className={`w-10 h-10 rounded-xl flex items-center justify-center transition cursor-pointer ${
            activeMod === ADMIN_DASHBOARD_ITEM.key
              ? 'bg-[#123B5D] text-white shadow-sm'
              : 'text-[#6E6E73] hover:bg-[#F5F5F7] hover:text-[#1D1D1F]'
          }`}
        >
          <ADMIN_DASHBOARD_ITEM.icon className="w-4 h-4" />
        </button>
      )}

      <div className="w-7 h-px bg-[#1D1D1F]/8 my-1" />

      {/* Parent Group Icons with Floating Submenu Flyout */}
      {visibleGroups.map((group) => {
        const GroupIcon = group.icon;
        const hasActiveChild = group.items.some((item) => item.key === activeMod);
        const isFlyoutOpen = flyout?.groupId === group.id;
        return (
          <button
            key={group.id}
            type="button"
            onClick={(e) => openFlyout(group.id, e.currentTarget)}
            onMouseEnter={(e) => openFlyout(group.id, e.currentTarget)}
            onMouseLeave={scheduleFlyoutClose}
            aria-label={group.title}
            aria-expanded={isFlyoutOpen}
            className={`w-10 h-10 rounded-xl flex items-center justify-center transition cursor-pointer relative ${
              hasActiveChild
                ? 'bg-[#123B5D] text-white shadow-sm'
                : isFlyoutOpen
                ? 'bg-[#F5F5F7] text-[#1D1D1F]'
                : 'text-[#6E6E73] hover:bg-[#F5F5F7] hover:text-[#1D1D1F]'
            }`}
          >
            <GroupIcon className="w-4 h-4" />
          </button>
        );
      })}
    </nav>
  );

  const renderFooter = (expanded: boolean) => (
    <div className="p-3 border-t border-[#1D1D1F]/8 space-y-1 shrink-0 bg-white">
      <button
        type="button"
        onClick={onViewPublicSite}
        onMouseEnter={!expanded ? (e) => showTooltip('View Public Website', e.currentTarget) : undefined}
        onMouseLeave={!expanded ? hideTooltip : undefined}
        aria-label="View Public Website"
        className={`w-full flex items-center ${
          expanded ? 'gap-2.5 px-3' : 'justify-center px-2'
        } rounded-xl py-2 text-xs font-medium text-[#6E6E73] hover:bg-[#F5F5F7] hover:text-[#1D1D1F] transition cursor-pointer`}
      >
        <ExternalLink className="w-4 h-4 shrink-0" />
        {expanded && <span className="truncate">View Public Website</span>}
      </button>
      <button
        type="button"
        onClick={onSignOut}
        onMouseEnter={!expanded ? (e) => showTooltip('Sign Out', e.currentTarget) : undefined}
        onMouseLeave={!expanded ? hideTooltip : undefined}
        aria-label="Sign Out"
        className={`w-full flex items-center ${
          expanded ? 'gap-2.5 px-3' : 'justify-center px-2'
        } rounded-xl py-2 text-xs font-semibold text-[#DC2626] hover:bg-[#FEF2F2] transition cursor-pointer`}
      >
        <LogOut className="w-4 h-4 shrink-0" />
        {expanded && <span className="truncate">Sign Out</span>}
      </button>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col h-screen sticky top-0 bg-white border-r border-[#1D1D1F]/8 transition-[width] duration-200 ease-out shrink-0 no-print z-40 ${
          desktopOpen ? 'w-64' : 'w-[72px]'
        }`}
      >
        {/* Fixed Brand Header */}
        <div
          className={`h-16 shrink-0 flex items-center border-b border-[#1D1D1F]/8 ${
            desktopOpen ? 'px-4 justify-between' : 'px-2 justify-center'
          }`}
        >
          {desktopOpen && (
            <button
              type="button"
              onClick={() => handleSelect('dashboard')}
              className="text-lg font-extrabold tracking-tight text-[#1D1D1F] truncate cursor-pointer"
            >
              {logoPrimary || 'codi'}
              <span className="text-[#007AFF]">{logoAccent || 'Cature'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleDesktop}
            onMouseEnter={!desktopOpen ? (e) => showTooltip('Expand sidebar', e.currentTarget) : undefined}
            onMouseLeave={!desktopOpen ? hideTooltip : undefined}
            className="p-2 rounded-lg text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-[#F5F5F7] transition cursor-pointer"
            aria-label={desktopOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          >
            {desktopOpen ? (
              <PanelLeftClose className="w-4 h-4" />
            ) : (
              <PanelLeftOpen className="w-4 h-4" />
            )}
          </button>
        </div>

        {desktopOpen ? renderExpandedNav(searchInputRef) : renderCollapsedDesktopNav()}
        {renderFooter(desktopOpen)}
      </aside>

      {/* Compact Mode Floating Submenu Popover (unclipped outside overflow-y-auto) */}
      {!desktopOpen && flyout && activeFlyoutGroup && (
        <div
          style={{ top: flyout.top, left: flyout.left }}
          onMouseEnter={cancelFlyoutClose}
          onMouseLeave={scheduleFlyoutClose}
          className="hidden lg:block fixed z-50 w-56 rounded-2xl bg-white border border-[#1D1D1F]/10 shadow-xl p-2"
        >
          <div className="px-2.5 pt-1 pb-2 text-[10px] font-bold uppercase tracking-[0.09em] text-[#6E6E73] border-b border-[#1D1D1F]/6 mb-1.5 flex items-center gap-1.5">
            <activeFlyoutGroup.icon className="w-3.5 h-3.5 text-[#007AFF]" />
            <span className="truncate">{activeFlyoutGroup.title}</span>
          </div>
          <div className="space-y-0.5 max-h-[60vh] overflow-y-auto">
            {activeFlyoutGroup.items.map((item) => {
              const Icon = item.icon;
              const active = activeMod === item.key;
              const isPinned = pinnedKeys.includes(item.key);
              return (
                <div key={item.key} className="group/fly flex items-center">
                  <button
                    type="button"
                    onClick={() => handleSelect(item.key)}
                    aria-current={active ? 'page' : undefined}
                    className={`w-full flex items-center gap-2 rounded-xl pl-2.5 pr-1.5 py-2 text-xs font-medium transition cursor-pointer ${
                      active
                        ? 'bg-[#123B5D] text-white'
                        : 'text-[#1D1D1F]/85 hover:bg-[#F5F5F7] hover:text-[#1D1D1F]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate flex-1 text-left">{item.label}</span>
                    <span
                      role="button"
                      tabIndex={0}
                      aria-label={isPinned ? `Unpin ${item.label}` : `Pin ${item.label}`}
                      onClick={(e) => togglePin(item.key, e)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          togglePin(item.key, e as unknown as React.MouseEvent);
                        }
                      }}
                      className={`p-1 rounded transition ${
                        isPinned
                          ? active
                            ? 'text-[#FFD60A]'
                            : 'text-[#007AFF]'
                          : active
                          ? 'text-white/60 hover:text-white'
                          : 'text-[#6E6E73]/60 hover:text-[#007AFF]'
                      }`}
                    >
                      <Star className={`w-3 h-3 ${isPinned ? 'fill-current' : ''}`} />
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Compact Mode Hover Tooltip */}
      {!desktopOpen && !flyout && tooltip && (
        <div
          style={{ top: tooltip.top, left: tooltip.left }}
          className="hidden lg:block fixed -translate-y-1/2 z-50 px-2.5 py-1.5 rounded-lg bg-[#1D1D1F] text-white text-xs font-medium shadow-lg pointer-events-none whitespace-nowrap"
        >
          {tooltip.label}
        </div>
      )}

      {/* Mobile & Tablet Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print" role="dialog" aria-modal="true" aria-label="Admin navigation menu">
          <div className="w-72 max-w-[85vw] bg-white h-full shadow-2xl flex flex-col">
            <div className="h-16 px-4 shrink-0 flex items-center justify-between border-b border-[#1D1D1F]/8">
              <button
                type="button"
                onClick={() => handleSelect('dashboard')}
                className="text-lg font-extrabold tracking-tight text-[#1D1D1F] truncate cursor-pointer"
              >
                {logoPrimary || 'codi'}
                <span className="text-[#007AFF]">{logoAccent || 'Cature'}</span>
              </button>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="p-2 rounded-lg text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-[#F5F5F7] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderExpandedNav(mobileSearchInputRef)}
            {renderFooter(true)}
          </div>
          <div
            className="flex-1 bg-black/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
        </div>
      )}
    </>
  );
}
