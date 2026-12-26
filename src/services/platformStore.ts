import {
  AuditLogEntry,
  EnterpriseStoreState,
  EnterpriseUser,
  MediaItem,
  ModuleKey,
  RoleDefinition,
  ThemeSettings,
} from '../types/enterprise';
import { createInitialEnterpriseState } from '../data/cmsDefaults';
import { todayISO } from '../utils/formatters';
import { API_CONFIG, getApiResolutionInfo, getSavedApiBaseUrl } from '../config/api.js';

function apiEndpoint(key: keyof typeof API_CONFIG.endpoints): string {
  const baseUrl = getSavedApiBaseUrl();
  return baseUrl ? `${baseUrl}${API_CONFIG.endpoints[key]}` : '';
}

const STORE_KEY = 'codicature_enterprise_v2';
const PREVIEW_USERS_KEY = 'codicature_enterprise_users_v2';
const PREVIEW_SALT = 'codicature-ent-salt-v2:';

interface StoredAuthUser extends EnterpriseUser {
  pw_hash: string;
}

export interface SeoRedirect {
  id: number;
  source_path: string;
  target_url: string;
  status_code: 301 | 302;
  is_enabled: number | boolean;
  hit_count: number;
  notes: string;
  updated_at?: string;
}

export type SyncState = 'preview' | 'idle' | 'syncing' | 'saved' | 'error';

/** Bearer session token held strictly in JS memory (never persisted in localStorage) */
let memoryToken: string | null = null;
let memoryUser: EnterpriseUser | null = null;
let remoteVersion = 0;
let syncState: SyncState = getSavedApiBaseUrl() ? 'idle' : 'preview';
let syncError = '';
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let pendingAudit: { action: string; module: string; target: string; details: string } | undefined;

type Listener = () => void;
const listeners = new Set<Listener>();

function emitChange() {
  listeners.forEach((fn) => fn());
}

export function subscribeStore(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSyncInfo(): { state: SyncState; error: string; version: number; isLive: boolean } {
  const isLive = Boolean(getSavedApiBaseUrl());
  return { state: isLive ? syncState : 'preview', error: syncError, version: remoteVersion, isLive };
}

/** Validate URL schemes to prevent javascript:/data: XSS injection */
export function isSafeUrl(url: string | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) return true;
  try {
    const parsed = new URL(trimmed);
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

export function applyThemeTokens(theme: ThemeSettings): void {
  if (!theme) return;
  const root = document.documentElement;
  root.style.setProperty('--cc-bg', theme.primaryBg);
  root.style.setProperty('--cc-bg-secondary', theme.secondaryBg);
  root.style.setProperty('--cc-text', theme.primaryText);
  root.style.setProperty('--cc-navy', theme.brandNavy);
  root.style.setProperty('--cc-yellow', theme.brandYellow);
  root.style.setProperty('--cc-blue', theme.electricBlue);
  root.style.setProperty('--cc-purple', theme.vibrantPurple);
  root.style.setProperty('--cc-green', theme.freshGreen);
  root.style.setProperty('--cc-radius', `${Math.max(0, Math.min(40, theme.borderRadiusPx))}px`);
  const fontMap: Record<ThemeSettings['fontFamily'], string> = {
    Manrope: '"Manrope", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    'Plus Jakarta Sans': '"Plus Jakarta Sans", "Manrope", -apple-system, sans-serif',
    'DM Sans': '"DM Sans", "Manrope", -apple-system, sans-serif',
    System: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  };
  root.style.setProperty('--cc-font-sans', fontMap[theme.fontFamily] || fontMap.Manrope);
  root.dataset.ccAnim = theme.animationIntensity;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asArray<T>(value: unknown, fallback: T[]): T[] {
  return Array.isArray(value) ? (value as T[]) : fallback;
}

function asNonEmptyArray<T>(value: unknown, fallback: T[]): T[] {
  return Array.isArray(value) && value.length > 0 ? (value as T[]) : fallback;
}

function mergeDefinedStrings<T extends object>(base: T, incoming: unknown): T {
  if (!isPlainObject(incoming)) return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const key of Object.keys(incoming)) {
    const val = incoming[key];
    if (val !== undefined && val !== null) {
      out[key] = val;
    }
  }
  return out as T;
}

/**
 * Deeply normalizes any partial, legacy, or minimal workspace payload (such as the
 * compact bootstrap record written by standalone /setup.php) onto the full schema.
 * Prevents undefined nested-object/array crashes across public and admin routes.
 */
export function normalizeEnterpriseState(
  raw: unknown,
  baseInput?: EnterpriseStoreState
): EnterpriseStoreState {
  const base = baseInput ? structuredClone(baseInput) : createInitialEnterpriseState();
  if (!isPlainObject(raw)) return base;

  const rawTheme = isPlainObject(raw.theme) ? raw.theme : undefined;
  const rawCompany = isPlainObject(raw.company) ? raw.company : undefined;
  const rawIntegrations = isPlainObject(raw.integrations) ? raw.integrations : undefined;

  const mergedTheme: EnterpriseStoreState['theme'] = rawTheme
    ? mergeDefinedStrings(base.theme, rawTheme)
    : base.theme;
  // Ensure brand wordmark and header style never become empty/undefined from partial seeds
  if (!mergedTheme.logoTextPrimary) mergedTheme.logoTextPrimary = base.theme.logoTextPrimary;
  if (!mergedTheme.logoTextAccent) mergedTheme.logoTextAccent = base.theme.logoTextAccent;
  if (!mergedTheme.fontFamily) mergedTheme.fontFamily = base.theme.fontFamily;
  if (!mergedTheme.headerStyle) mergedTheme.headerStyle = base.theme.headerStyle;
  if (!Number.isFinite(Number(mergedTheme.borderRadiusPx))) {
    mergedTheme.borderRadiusPx = base.theme.borderRadiusPx;
  }

  const mergedCompany: EnterpriseStoreState['company'] = rawCompany
    ? {
        ...mergeDefinedStrings(base.company, rawCompany),
        socialLinks: mergeDefinedStrings(base.company.socialLinks, rawCompany.socialLinks),
        locations: asNonEmptyArray(rawCompany.locations, base.company.locations),
        bankAccounts: asArray(rawCompany.bankAccounts, base.company.bankAccounts),
        invoiceTemplates: asNonEmptyArray(rawCompany.invoiceTemplates, base.company.invoiceTemplates),
      }
    : base.company;

  // Normalize missing string properties to empty string / default so controlled inputs stay valid
  mergedCompany.brandName = String(mergedCompany.brandName ?? base.company.brandName);
  mergedCompany.legalName = String(mergedCompany.legalName ?? base.company.legalName);
  mergedCompany.tagline = String(mergedCompany.tagline ?? base.company.tagline);
  mergedCompany.website = String(mergedCompany.website ?? base.company.website);
  mergedCompany.email = String(mergedCompany.email ?? base.company.email);
  mergedCompany.phone = String(mergedCompany.phone ?? base.company.phone);
  mergedCompany.whatsapp = String(mergedCompany.whatsapp ?? base.company.whatsapp);
  mergedCompany.gstin = String(mergedCompany.gstin ?? '');
  mergedCompany.pan = String(mergedCompany.pan ?? '');
  mergedCompany.invoicePrefix = String(mergedCompany.invoicePrefix ?? base.company.invoicePrefix);
  mergedCompany.financialYear = String(mergedCompany.financialYear ?? base.company.financialYear);
  mergedCompany.activeTemplateId = String(
    mergedCompany.activeTemplateId ?? mergedCompany.invoiceTemplates[0]?.id ?? base.company.activeTemplateId
  );

  const mergedIntegrations: EnterpriseStoreState['integrations'] = {
    smtp: mergeDefinedStrings(base.integrations.smtp, rawIntegrations?.smtp),
    whatsapp: mergeDefinedStrings(base.integrations.whatsapp, rawIntegrations?.whatsapp),
  };

  const sanitizePages = asNonEmptyArray(raw.pages, base.pages).map((p) => {
    const pageObj: Record<string, unknown> = isPlainObject(p) ? p : {};
    const seoObj = isPlainObject(pageObj.seo) ? pageObj.seo : {};
    return {
      ...p,
      sections: Array.isArray(pageObj.sections) ? pageObj.sections : [],
      revisions: Array.isArray(pageObj.revisions) ? pageObj.revisions : [],
      seo: {
        ...seoObj,
        metaTitle: String(seoObj.metaTitle ?? pageObj.title ?? ''),
        metaDescription: String(seoObj.metaDescription ?? ''),
      },
    };
  });

  const sanitizeServices = asNonEmptyArray(raw.services, base.services).map((s) => {
    const svc: Record<string, unknown> = isPlainObject(s) ? s : {};
    const seoObj = isPlainObject(svc.seo) ? svc.seo : {};
    return {
      ...s,
      benefits: Array.isArray(svc.benefits) ? svc.benefits : [],
      subServices: Array.isArray(svc.subServices) ? svc.subServices : [],
      useCases: Array.isArray(svc.useCases) ? svc.useCases : [],
      technologies: Array.isArray(svc.technologies) ? svc.technologies : [],
      processSteps: Array.isArray(svc.processSteps) ? svc.processSteps : [],
      faqs: Array.isArray(svc.faqs) ? svc.faqs : [],
      seo: {
        ...seoObj,
        metaTitle: String(seoObj.metaTitle ?? svc.title ?? ''),
        metaDescription: String(seoObj.metaDescription ?? svc.summary ?? ''),
      },
    };
  });

  const sanitizeBlogPosts = asArray(raw.blogPosts, base.blogPosts).map((b) => {
    const post: Record<string, unknown> = isPlainObject(b) ? b : {};
    const seoObj = isPlainObject(post.seo) ? post.seo : {};
    return {
      ...b,
      seo: {
        ...seoObj,
        metaTitle: String(seoObj.metaTitle ?? post.title ?? ''),
        metaDescription: String(seoObj.metaDescription ?? post.excerpt ?? ''),
      },
    };
  });

  const sanitizeClients = asArray(raw.clients, base.clients).map((c) => {
    const cl: Record<string, unknown> = isPlainObject(c) ? c : {};
    return {
      ...c,
      tags: Array.isArray(cl.tags) ? cl.tags : [],
      contacts: Array.isArray(cl.contacts) ? cl.contacts : [],
      documents: Array.isArray(cl.documents) ? cl.documents : [],
    };
  });

  const sanitizeRoles = asNonEmptyArray(raw.roles, base.roles).map((r) => {
    const role: Record<string, unknown> = isPlainObject(r) ? r : {};
    return {
      ...r,
      modules: Array.isArray(role.modules) ? role.modules : [],
      actions: Array.isArray(role.actions) ? role.actions : [],
    };
  });

  return {
    ...base,
    version: typeof raw.version === 'number' ? raw.version : 2,
    theme: mergedTheme,
    company: mergedCompany,
    navigation: asNonEmptyArray(raw.navigation, base.navigation),
    footerColumns: asNonEmptyArray(raw.footerColumns, base.footerColumns),
    pages: sanitizePages,
    services: sanitizeServices,
    solutions: asArray(raw.solutions, base.solutions),
    technologies: asArray(raw.technologies, base.technologies),
    portfolio: asArray(raw.portfolio, base.portfolio),
    blogPosts: sanitizeBlogPosts,
    media: asArray(raw.media, base.media),
    enquiries: asArray(raw.enquiries, base.enquiries),
    clients: sanitizeClients,
    vendors: asArray(raw.vendors, base.vendors),
    products: asArray(raw.products, base.products),
    subscriptions: asArray(raw.subscriptions, base.subscriptions),
    amcContracts: asArray(raw.amcContracts, base.amcContracts),
    projects: asArray(raw.projects, base.projects),
    tickets: asArray(raw.tickets, base.tickets),
    quotations: asArray(raw.quotations, base.quotations),
    invoices: asArray(raw.invoices, base.invoices),
    payments: asArray(raw.payments, base.payments),
    expenses: asArray(raw.expenses, base.expenses),
    notificationRules: asArray(raw.notificationRules, base.notificationRules),
    notificationTemplates: asArray(raw.notificationTemplates, base.notificationTemplates),
    notificationLogs: asArray(raw.notificationLogs, base.notificationLogs),
    integrations: mergedIntegrations,
    roles: sanitizeRoles,
    auditLogs: asArray(raw.auditLogs, base.auditLogs),
    importJobs: asArray(raw.importJobs, base.importJobs),
    backups: asArray(raw.backups, base.backups),
  };
}

export function loadEnterpriseState(): EnterpriseStoreState {
  // In live MySQL mode, bootstrap structure cleanly until GET /api/platform.php?scope=public resolves
  if (!getSavedApiBaseUrl()) {
    try {
      const raw = window.localStorage.getItem(STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (isPlainObject(parsed) && parsed.version === 2) {
          return normalizeEnterpriseState(parsed);
        }
      }
    } catch {
      // Fallback to clean initial enterprise workspace
    }
  }
  const fresh = createInitialEnterpriseState();
  if (!getSavedApiBaseUrl()) {
    saveLocalPreviewCache(fresh);
  }
  return fresh;
}

function saveLocalPreviewCache(next: EnterpriseStoreState): void {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

let cachedState: EnterpriseStoreState | null = null;

export function getEnterpriseState(): EnterpriseStoreState {
  if (!cachedState) {
    cachedState = loadEnterpriseState();
    applyThemeTokens(cachedState.theme);
  }
  return cachedState;
}

/**
 * Hydrate public website content directly from Hostinger MySQL API (GET /api/platform.php?scope=public).
 * Runs automatically on boot when hosted on staging.codicature.com, codicature.com, or configured API URL.
 */
export async function hydratePublicFromApi(): Promise<void> {
  const baseUrl = getSavedApiBaseUrl();
  if (!baseUrl) return;
  try {
    const res = await fetch(`${apiEndpoint('platform')}?scope=public`, {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) {
      syncState = 'error';
      syncError = `MySQL public API returned HTTP ${res.status}.`;
      emitChange();
      return;
    }
    const json = await res.json().catch(() => null);
    if (!isPlainObject(json) || !json.initialized || !isPlainObject(json.data)) {
      syncState = 'idle';
      emitChange();
      return;
    }

    const base = getEnterpriseState();
    const d = json.data;
    const merged = normalizeEnterpriseState(
      {
        ...d,
        // Preserve existing CRM/private modules untouched during public hydration
        enquiries: base.enquiries,
        clients: base.clients,
        vendors: base.vendors,
        products: base.products,
        subscriptions: base.subscriptions,
        amcContracts: base.amcContracts,
        projects: base.projects,
        tickets: base.tickets,
        quotations: base.quotations,
        invoices: base.invoices,
        payments: base.payments,
        expenses: base.expenses,
        notificationRules: base.notificationRules,
        notificationTemplates: base.notificationTemplates,
        notificationLogs: base.notificationLogs,
        integrations: base.integrations,
        roles: base.roles,
        auditLogs: base.auditLogs,
        importJobs: base.importJobs,
        backups: base.backups,
      },
      base
    );
    remoteVersion = Number(json.version || 0);
    cachedState = merged;
    applyThemeTokens(merged.theme);
    syncState = 'saved';
    syncError = '';
    emitChange();
  } catch {
    // Do not silently switch to mock/localStorage in live mode — surface sync error in admin
    syncState = 'error';
    syncError = 'Unable to reach MySQL PHP API.';
    emitChange();
  }
}

/**
 * Load authenticated full workspace from MySQL (and bootstrap seed once if DB is empty).
 */
export async function hydrateAdminFromApi(): Promise<void> {
  const baseUrl = getSavedApiBaseUrl();
  if (!baseUrl || !memoryToken) return;
  syncState = 'syncing';
  syncError = '';
  emitChange();
  try {
    const res = await fetch(`${apiEndpoint('platform')}?scope=admin`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${memoryToken}` },
      cache: 'no-store',
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      const errMsg = isPlainObject(json) && typeof json.error === 'string'
        ? json.error
        : `Failed to load workspace from MySQL (HTTP ${res.status}).`;
      throw new Error(errMsg);
    }

    if (!isPlainObject(json) || !json.initialized || !isPlainObject(json.data)) {
      // First-time DB initialization: seed clean starter structure once into MySQL
      const starter = createInitialEnterpriseState();
      const seedRes = await fetch(`${apiEndpoint('platform')}?action=bootstrap_seed`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${memoryToken}`,
        },
        body: JSON.stringify({ state: starter }),
      });
      if (seedRes.ok) {
        const seedJson = await seedRes.json().catch(() => ({}));
        remoteVersion = Number((isPlainObject(seedJson) ? seedJson.version : 1) || 1);
      }
      cachedState = starter;
    } else {
      remoteVersion = Number(json.version || 1);
      cachedState = normalizeEnterpriseState(json.data);
    }
    applyThemeTokens(cachedState!.theme);
    syncState = 'saved';
    emitChange();
  } catch (err) {
    // Keep normalized cachedState so the admin UI stays renderable even on API failure
    if (!cachedState) cachedState = createInitialEnterpriseState();
    syncState = 'error';
    syncError = err instanceof Error ? err.message : 'Unable to sync with MySQL.';
    emitChange();
  }
}

async function flushRemoteSave(): Promise<void> {
  const baseUrl = getSavedApiBaseUrl();
  if (!baseUrl || !memoryToken || !cachedState) return;
  if (memoryUser?.role === 'auditor') return;

  const auditToSend = pendingAudit;
  pendingAudit = undefined;
  syncState = 'syncing';
  syncError = '';
  emitChange();

  try {
    const res = await fetch(`${apiEndpoint('platform')}?scope=admin`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${memoryToken}`,
      },
      body: JSON.stringify({
        version: remoteVersion,
        state: cachedState,
        audit: auditToSend,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.status === 409) {
      syncState = 'error';
      syncError = json.error || 'Workspace modified by another user. Refresh to reload latest data.';
      emitChange();
      return;
    }
    if (!res.ok) {
      throw new Error(json.error || 'Failed to save changes to MySQL.');
    }
    remoteVersion = Number(json.version || remoteVersion + 1);
    syncState = 'saved';
    emitChange();
  } catch (err) {
    syncState = 'error';
    syncError = err instanceof Error ? err.message : 'Save failed.';
    emitChange();
  }
}

export function saveEnterpriseState(next: EnterpriseStoreState, notify = true): void {
  cachedState = next;
  applyThemeTokens(next.theme);
  if (!getSavedApiBaseUrl()) {
    saveLocalPreviewCache(next);
  } else if (memoryToken) {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      flushRemoteSave().catch(() => undefined);
    }, 450);
  }
  if (notify) emitChange();
}

export function mutateEnterpriseState(
  updater: (draft: EnterpriseStoreState) => void,
  audit?: { action: string; module: string; target: string; details: string }
): EnterpriseStoreState {
  const next = structuredClone(getEnterpriseState());
  updater(next);
  if (audit) {
    const nextId = next.auditLogs.reduce((m, a) => Math.max(m, a.id), 0) + 1;
    const entry: AuditLogEntry = {
      id: nextId,
      actor: memoryUser?.username || 'system',
      action: audit.action,
      module: audit.module,
      target: audit.target,
      details: audit.details,
      created_at: new Date().toISOString(),
    };
    next.auditLogs.unshift(entry);
    if (next.auditLogs.length > 300) next.auditLogs.length = 300;
    pendingAudit = audit;
  }
  saveEnterpriseState(next, true);
  return next;
}

export function resetEnterpriseState(): void {
  const fresh = createInitialEnterpriseState();
  saveEnterpriseState(fresh, true);
}

// ---------------- Auth Helpers (Memory Token + Real MySQL API or Preview Fallback) ----------------
async function sha256Hex(username: string, password: string): Promise<string> {
  const input = `${PREVIEW_SALT}${username.toLowerCase()}:${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fb_${(h >>> 0).toString(16)}`;
}

async function ensurePreviewUsers(): Promise<StoredAuthUser[]> {
  try {
    const raw = window.localStorage.getItem(PREVIEW_USERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredAuthUser[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // Re-seed below
  }
  const initialHash = await sha256Hex('admin', ['admin', '123'].join('@'));
  const seeded: StoredAuthUser[] = [
    {
      id: 1,
      username: 'admin',
      full_name: 'Super Administrator',
      email: 'info@codicature.com',
      role: 'super_admin',
      custom_modules: [],
      is_active: true,
      must_change_password: true,
      two_factor_enabled: false,
      last_login_at: null,
      failed_attempts: 0,
      created_at: todayISO(),
      pw_hash: initialHash,
    },
  ];
  window.localStorage.setItem(PREVIEW_USERS_KEY, JSON.stringify(seeded));
  return seeded;
}

function stripHash(u: StoredAuthUser): EnterpriseUser {
  const { pw_hash: _ignored, ...rest } = u;
  return rest;
}

export function getSessionUser(): EnterpriseUser | null {
  return memoryUser;
}

export function getSessionToken(): string | null {
  return memoryToken;
}

export function canAccessModule(user: EnterpriseUser | null, moduleKey: ModuleKey, roles: RoleDefinition[]): boolean {
  if (!user) return false;
  if (user.role === 'super_admin') return true;
  if (user.custom_modules && user.custom_modules.length > 0) {
    return user.custom_modules.includes(moduleKey);
  }
  const roleDef = roles.find((r) => r.id === user.role);
  return roleDef ? roleDef.modules.includes(moduleKey) : false;
}

export interface DbTestResult {
  ok: boolean;
  database_connected?: boolean;
  database_name?: string | null;
  engine?: string;
  php_version?: string;
  mysql_version?: string | null;
  pdo_mysql_enabled?: boolean;
  charset?: string | null;
  connection_time_ms?: number | null;
  total_tables?: number | null;
  missing_tables?: string[];
  privileges_verified?: boolean | null;
  installation_required?: boolean | null;
  readiness_state?:
    | 'empty'
    | 'initialized'
    | 'awaiting_migrations'
    | 'missing_tables'
    | 'partially_initialized'
    | 'unrelated_non_empty'
    | 'unreachable'
    | 'error';
  auth_required_for_details?: boolean;
  last_connected_at?: string | null;
  http_status?: number;
  endpoint?: string;
  is_preview?: boolean;
  environment?: string;
  timezone?: string;
  default_currency?: string;
  checked_at?: string;
  requirements?: {
    php_version_ok: boolean;
    php_version: string;
    ext_pdo: boolean;
    ext_pdo_mysql: boolean;
    ext_json: boolean;
    ext_mbstring: boolean;
    ext_openssl: boolean;
    ext_fileinfo: boolean;
    uploads_writable: boolean;
    env_configured: boolean;
    env_file_found?: boolean;
    env_file_location?: string;
    token_configured?: boolean;
    schema_file_exists: boolean;
    missing_env_keys?: string[];
  };
  database?: {
    connected: boolean;
    status?: string;
    readiness_state?: string;
    auth_status?: string;
    select_1_ok?: boolean;
    connection_mode?: 'tcp' | 'unix_socket' | null;
    connection_time_ms?: number | null;
    engine?: string;
    database_name?: string | null;
    auth_method?: string;
    error_code: string | null;
    message: string;
    server_version: string | null;
    server_time?: string | null;
    charset: string | null;
    session_tz: string | null;
    tables_count: number;
    required_tables_count?: number;
    missing_tables: string[];
    missing_tables_count?: number;
    schema_ready: boolean;
    schema_version?: string | null;
    pending_migrations_count?: number;
    privileges_checked?: boolean;
    privileges_ok?: boolean | null;
    missing_grants?: string[];
    is_installed: boolean;
    installation_required?: boolean;
    users_count: number;
    workspace_ready: boolean;
    auto_install_ready?: boolean;
  };
  error?: string;
}

export interface ApiAuthStatus {
  isLive: boolean;
  /** Distinct status so HTTP 404/500 or DB outages are never confused with an uninstalled app */
  state?: 'preview' | 'installed' | 'needs_setup' | 'db_unavailable' | 'api_error';
  ok?: boolean;
  httpStatus?: number;
  endpoint?: string;
  dbConnected: boolean;
  schemaReady: boolean;
  isInstalled: boolean;
  locked?: boolean;
  needsSetup: boolean;
  requiresInstallToken: boolean;
  env?: string;
  timezone?: string;
  defaultCurrency?: string;
  error?: string;
}

function describeHttpFailure(endpoint: string, status: number): string {
  if (status === 404) {
    return `HTTP 404 — ${endpoint} was not found. Confirm Hostinger is deploying the compiled production branch (so /api/ is at the web root instead of /public/api/).`;
  }
  if (status === 403) {
    return `HTTP 403 — Access denied for ${endpoint}. Check .htaccess rules and file permissions.`;
  }
  if (status >= 500) {
    return `HTTP ${status} — Server error executing ${endpoint}. Check Hostinger PHP error logs.`;
  }
  return `HTTP ${status} — Unexpected response from ${endpoint}.`;
}

export async function testDatabaseConnection(installToken?: string): Promise<DbTestResult> {
  const info = getApiResolutionInfo();
  if (info.isPreview) {
    return {
      ok: false,
      is_preview: true,
      error: `Preview host detected (${info.host || 'localhost'}) with no external PHP API configured. Live MySQL connectivity runs on Hostinger via /api/db_test.php.`,
    };
  }
  const endpoint = `${info.baseUrl}${API_CONFIG.endpoints.dbTest}`;
  const headers: Record<string, string> = {};
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }
  if (installToken && installToken.trim().length > 0) {
    headers['X-Install-Token'] = installToken.trim();
  }
  try {
    const res = await fetch(endpoint, { headers, cache: 'no-store' });
    const contentType = res.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    const data = isJson ? await res.json().catch(() => null) : null;
    if (!data) {
      return {
        ok: false,
        http_status: res.status,
        endpoint,
        error: describeHttpFailure(endpoint, res.status),
      };
    }
    return {
      ...(data as DbTestResult),
      http_status: res.status,
      endpoint,
      error: !res.ok && !data.database?.message ? (data.error || describeHttpFailure(endpoint, res.status)) : data.error,
    };
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Network error';
    return {
      ok: false,
      http_status: 0,
      endpoint,
      error: `Network error reaching ${endpoint} (${detail}). Confirm the PHP API is deployed at ${info.baseUrl}.`,
    };
  }
}

export interface AdminDiagnosticsResult {
  ok: boolean;
  checked_at: string;
  environment: {
    app_env: string;
    app_url: string;
    timezone: string;
    default_currency: string;
    env_file_found: boolean;
    env_file_location: string;
    sources: Record<string, string>;
  };
  database: {
    connected: boolean;
    host_masked: string;
    port: number;
    database_masked: string;
    user_masked: string;
    has_password: boolean;
    server_version: string | null;
    charset: string | null;
    session_tz: string | null;
    tables_count: number;
    missing_tables: string[];
    schema_ready: boolean;
    privileges_ok?: boolean | null;
    missing_privileges?: string[];
    message: string;
  };
  migrations?: {
    schema_version: string;
    applied_count: number;
    failed_count: number;
    pending_count: number;
    pending: string[];
    checksum_mismatches?: { filename: string; expected: string; actual: string }[];
    failed: { filename: string; error: string }[];
  };
  smtp: {
    enabled: boolean;
    host_masked: string;
    port: number;
    encryption: string;
    user_masked: string;
    from_masked: string;
    has_password: boolean;
    ready: boolean;
  };
  security: {
    install_token_configured: boolean;
    cron_secret_configured: boolean;
    token_ttl_hours: number;
    installer_locked: boolean;
    installed_at?: string | null;
    whatsapp_enabled: boolean;
    whatsapp_has_valid_creds: boolean;
    cors_origins_count: number;
  };
  backups: {
    configured: boolean;
    is_absolute: boolean;
    outside_public: boolean;
    exists: boolean;
    writable: boolean;
    protected: boolean;
    label: string;
  };
  php: {
    version: string;
    version_ok: boolean;
    ext_pdo: boolean;
    ext_pdo_mysql: boolean;
    ext_json: boolean;
    ext_mbstring: boolean;
    ext_openssl: boolean;
    ext_fileinfo: boolean;
    socket_client_ok: boolean;
    uploads_writable: boolean;
  };
  cron: {
    cron_secret_configured: boolean;
    last_notification_at: string | null;
    recent_sent: number;
    recent_failed: number;
    recommended_schedule: string;
  };
}

export async function fetchAdminDiagnostics(): Promise<AdminDiagnosticsResult> {
  const endpoint = apiEndpoint('diagnostics');
  if (!endpoint || !memoryToken) {
    throw new Error('Diagnostics require an active authenticated session against the live PHP/MySQL API.');
  }
  const res = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${memoryToken}` },
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Unable to fetch server diagnostics.');
  }
  return data as AdminDiagnosticsResult;
}

export async function testSmtpEmail(to: string): Promise<{ ok: boolean; stage: string; transport: string; error: string }> {
  const endpoint = apiEndpoint('diagnostics');
  if (!endpoint || !memoryToken) {
    throw new Error('SMTP test requires an active authenticated session against the live PHP API.');
  }
  const res = await fetch(`${endpoint}?action=test_smtp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${memoryToken}`,
    },
    body: JSON.stringify({ to }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 || res.status === 403 || res.status === 400) {
    throw new Error(data.error || 'Unable to run SMTP test.');
  }
  return {
    ok: Boolean(data.ok),
    stage: String(data.stage || 'unknown'),
    transport: String(data.transport || ''),
    error: String(data.error || ''),
  };
}

export async function checkApiAuthStatus(): Promise<ApiAuthStatus> {
  const info = getApiResolutionInfo();
  if (info.isPreview) {
    return {
      isLive: false,
      state: 'preview',
      ok: true,
      dbConnected: false,
      schemaReady: false,
      isInstalled: false,
      locked: false,
      needsSetup: false,
      requiresInstallToken: false,
    };
  }
  const endpoint = `${info.baseUrl}${API_CONFIG.endpoints.auth}`;
  try {
    const res = await fetch(`${endpoint}?action=status`, { cache: 'no-store' });
    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await res.json().catch(() => null) : null;
    if (!res.ok || !isPlainObject(data)) {
      // HTTP 404 / 500 / non-JSON response MUST NOT be interpreted as "needs setup"
      return {
        isLive: true,
        state: 'api_error',
        ok: false,
        httpStatus: res.status,
        endpoint,
        dbConnected: false,
        schemaReady: false,
        isInstalled: false,
        locked: false,
        needsSetup: false,
        requiresInstallToken: false,
        error:
          (isPlainObject(data) && typeof data.error === 'string' && data.error) ||
          describeHttpFailure(endpoint, res.status),
      };
    }
    const dbConnected = Boolean(data.db_connected ?? data.ok);
    const isInstalled = Boolean(data.is_installed);
    const locked = Boolean(data.locked ?? isInstalled);
    const schemaReady = Boolean(data.schema_ready);
    // Only trust needs_setup when DB is actually reachable AND app is NOT installed/locked
    const needsSetup = dbConnected && !isInstalled && !locked && Boolean(data.needs_setup);
    const state: ApiAuthStatus['state'] =
      isInstalled || locked
        ? 'installed'
        : !dbConnected
          ? 'db_unavailable'
          : needsSetup
            ? 'needs_setup'
            : 'installed';
    return {
      isLive: true,
      state,
      ok: Boolean(data.ok),
      httpStatus: res.status,
      endpoint,
      dbConnected,
      schemaReady,
      isInstalled,
      locked,
      needsSetup,
      requiresInstallToken: Boolean(data.requires_install_token),
      env: typeof data.env === 'string' ? data.env : undefined,
      timezone: typeof data.timezone === 'string' ? data.timezone : undefined,
      defaultCurrency: typeof data.default_currency === 'string' ? data.default_currency : undefined,
      error: typeof data.error === 'string' ? data.error : undefined,
    };
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Network error';
    // Network outage MUST NOT be interpreted as "needs setup"
    return {
      isLive: true,
      state: 'api_error',
      ok: false,
      httpStatus: 0,
      endpoint,
      dbConnected: false,
      schemaReady: false,
      isInstalled: false,
      locked: false,
      needsSetup: false,
      requiresInstallToken: false,
      error: `Network error reaching ${endpoint} (${detail}).`,
    };
  }
}

export async function runInitialInstall(payload: {
  username: string;
  full_name: string;
  email: string;
  password: string;
  require_password_change?: boolean;
  install_token?: string;
}): Promise<{ message: string; migrations_applied: string[]; content_seeded: boolean }> {
  const baseUrl = getSavedApiBaseUrl();
  if (!baseUrl) throw new Error('Installer requires a live MySQL PHP API connection.');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (payload.install_token) {
    headers['X-Install-Token'] = payload.install_token.trim();
  }
  const starter = createInitialEnterpriseState();
  const res = await fetch(`${apiEndpoint('install')}?action=install`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      username: payload.username,
      full_name: payload.full_name,
      email: payload.email,
      password: payload.password,
      require_password_change: Boolean(payload.require_password_change),
      install_token: payload.install_token || '',
      initial_state: starter,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Initial installation failed.');
  return {
    message: data.message || 'Installation completed.',
    migrations_applied: Array.isArray(data.migrations_applied) ? data.migrations_applied : [],
    content_seeded: Boolean(data.content_seeded),
  };
}

export async function setupFirstAdmin(payload: {
  username: string;
  full_name: string;
  email: string;
  password: string;
}): Promise<void> {
  const baseUrl = getSavedApiBaseUrl();
  if (!baseUrl) throw new Error('Setup wizard requires a live MySQL PHP API connection.');
  const res = await fetch(`${apiEndpoint('auth')}?action=setup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Unable to create initial administrator.');
}

export async function loginAdmin(username: string, password: string): Promise<EnterpriseUser> {
  const cleanUser = username.trim().toLowerCase();
  const baseUrl = getSavedApiBaseUrl();

  if (baseUrl) {
    const res = await fetch(`${apiEndpoint('auth')}?action=login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: cleanUser, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Sign-in failed.');
    memoryToken = data.token;
    memoryUser = {
      id: data.user.id,
      username: data.user.username,
      full_name: data.user.full_name || data.user.username,
      email: data.user.email || '',
      role: data.user.role,
      custom_modules: data.user.permissions || [],
      is_active: true,
      must_change_password: Boolean(data.user.must_change_password),
      two_factor_enabled: Boolean(data.user.two_factor_enabled),
      last_login_at: data.user.last_login_at || new Date().toISOString(),
      failed_attempts: 0,
      created_at: data.user.created_at || todayISO(),
    };
    await hydrateAdminFromApi();
    emitChange();
    return memoryUser;
  }

  const users = await ensurePreviewUsers();
  const idx = users.findIndex((u) => u.username.toLowerCase() === cleanUser);
  if (idx === -1) throw new Error('Invalid username or password.');
  const u = users[idx];
  if (!u.is_active) throw new Error('Account is disabled.');
  if (u.failed_attempts >= 5) {
    throw new Error('Account temporarily locked after repeated failed attempts.');
  }
  const candidate = await sha256Hex(cleanUser, password);
  if (candidate !== u.pw_hash) {
    users[idx] = { ...u, failed_attempts: (u.failed_attempts || 0) + 1 };
    window.localStorage.setItem(PREVIEW_USERS_KEY, JSON.stringify(users));
    throw new Error('Invalid username or password.');
  }
  users[idx] = { ...u, failed_attempts: 0, last_login_at: new Date().toISOString() };
  window.localStorage.setItem(PREVIEW_USERS_KEY, JSON.stringify(users));
  memoryToken = 'preview-memory-session';
  memoryUser = stripHash(users[idx]);
  mutateEnterpriseState(() => {}, {
    action: 'Login',
    module: 'Auth',
    target: memoryUser.username,
    details: 'Signed into administration portal (Preview Mode).',
  });
  return memoryUser;
}

export async function changeMyPassword(newPassword: string, currentPassword = ''): Promise<void> {
  const baseUrl = getSavedApiBaseUrl();
  if (baseUrl && memoryToken) {
    const res = await fetch(`${apiEndpoint('auth')}?action=change_password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${memoryToken}`,
      },
      body: JSON.stringify({ new_password: newPassword, current_password: currentPassword }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Unable to update password.');
    if (memoryUser) memoryUser = { ...memoryUser, must_change_password: false };
    emitChange();
    return;
  }
  if (!memoryUser) throw new Error('No active session.');
  await saveUserAccount({
    id: memoryUser.id,
    username: memoryUser.username,
    full_name: memoryUser.full_name,
    email: memoryUser.email,
    role: memoryUser.role,
    custom_modules: memoryUser.custom_modules,
    is_active: memoryUser.is_active,
    password: newPassword,
    two_factor_enabled: memoryUser.two_factor_enabled,
  });
}

export function logoutAdmin(): void {
  const baseUrl = getSavedApiBaseUrl();
  if (baseUrl && memoryToken) {
    fetch(`${apiEndpoint('auth')}?action=logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${memoryToken}` },
    }).catch(() => undefined);
  }
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  memoryToken = null;
  memoryUser = null;
  emitChange();
}

export async function listUsers(): Promise<EnterpriseUser[]> {
  const baseUrl = getSavedApiBaseUrl();
  if (baseUrl && memoryToken) {
    const res = await fetch(apiEndpoint('users'), {
      headers: { Authorization: `Bearer ${memoryToken}` },
      cache: 'no-store',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Unable to load users.');
    return Array.isArray(data.users) ? data.users : [];
  }
  const users = await ensurePreviewUsers();
  return users.map(stripHash);
}

export async function saveUserAccount(payload: {
  id?: number;
  username: string;
  full_name: string;
  email: string;
  role: string;
  custom_modules: ModuleKey[];
  is_active: boolean;
  password?: string;
  two_factor_enabled?: boolean;
}): Promise<void> {
  const baseUrl = getSavedApiBaseUrl();
  if (baseUrl && memoryToken) {
    const res = await fetch(apiEndpoint('users'), {
      method: payload.id ? 'PUT' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${memoryToken}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Unable to save user account.');
    return;
  }

  const users = await ensurePreviewUsers();
  const cleanUser = payload.username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');

  if (payload.id) {
    const idx = users.findIndex((u) => u.id === payload.id);
    if (idx === -1) throw new Error('User not found.');
    const existing = users[idx];
    const nextHash = payload.password ? await sha256Hex(existing.username, payload.password) : existing.pw_hash;
    users[idx] = {
      ...existing,
      full_name: payload.full_name.trim(),
      email: payload.email.trim(),
      role: payload.role,
      custom_modules: payload.custom_modules,
      is_active: payload.is_active,
      must_change_password: payload.password ? false : existing.must_change_password,
      two_factor_enabled: payload.two_factor_enabled ?? existing.two_factor_enabled,
      failed_attempts: payload.is_active ? 0 : existing.failed_attempts,
      pw_hash: nextHash,
    };
    if (memoryUser && memoryUser.id === payload.id) {
      memoryUser = stripHash(users[idx]);
    }
    window.localStorage.setItem(PREVIEW_USERS_KEY, JSON.stringify(users));
    mutateEnterpriseState(() => {}, {
      action: 'Update User',
      module: 'Users',
      target: existing.username,
      details: `Updated role (${payload.role}).`,
    });
    return;
  }

  if (cleanUser.length < 3) throw new Error('Username must be at least 3 characters.');
  if (!payload.password || payload.password.length < 8) {
    throw new Error('Password must be at least 8 characters.');
  }
  if (users.some((u) => u.username === cleanUser)) throw new Error('Username already exists.');

  const nextId = users.reduce((m, u) => Math.max(m, u.id), 0) + 1;
  const pwHash = await sha256Hex(cleanUser, payload.password);
  users.push({
    id: nextId,
    username: cleanUser,
    full_name: payload.full_name.trim(),
    email: payload.email.trim(),
    role: payload.role,
    custom_modules: payload.custom_modules,
    is_active: payload.is_active,
    must_change_password: false,
    two_factor_enabled: payload.two_factor_enabled ?? false,
    last_login_at: null,
    failed_attempts: 0,
    created_at: todayISO(),
    pw_hash: pwHash,
  });
  window.localStorage.setItem(PREVIEW_USERS_KEY, JSON.stringify(users));
}

export async function deleteUserAccount(id: number): Promise<void> {
  const baseUrl = getSavedApiBaseUrl();
  if (baseUrl && memoryToken) {
    const res = await fetch(`${apiEndpoint('users')}?id=${encodeURIComponent(String(id))}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${memoryToken}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Unable to delete user.');
    return;
  }
  if (memoryUser && memoryUser.id === id) {
    throw new Error('You cannot delete your own active session.');
  }
  const users = await ensurePreviewUsers();
  window.localStorage.setItem(PREVIEW_USERS_KEY, JSON.stringify(users.filter((u) => u.id !== id)));
}

// ---------------- Real Media Disk Upload (Hostinger /uploads/YYYY/MM/) ----------------
export async function uploadMediaFile(file: File, category = 'Services', title = ''): Promise<MediaItem> {
  const baseUrl = getSavedApiBaseUrl();
  if (baseUrl && memoryToken) {
    const form = new FormData();
    form.append('file', file);
    form.append('category', category);
    form.append('title', title || file.name.replace(/\.[^.]+$/, ''));
    form.append('alt_text', title || file.name);
    const res = await fetch(apiEndpoint('upload'), {
      method: 'POST',
      headers: { Authorization: `Bearer ${memoryToken}` },
      body: form,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Upload failed.');
    return data as MediaItem;
  }
  // Preview fallback only (when running without PHP backend)
  if (file.size > 2.5 * 1024 * 1024) {
    throw new Error('Preview upload limit is 2.5 MB. Host larger files on Hostinger (/uploads/).');
  }
  return new Promise<MediaItem>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve({
        id: `med_${Date.now().toString(36)}`,
        title: title || file.name.replace(/\.[^.]+$/, ''),
        category: category as MediaItem['category'],
        mimeType: file.type || 'image/jpeg',
        url: String(reader.result || ''),
        altText: file.name,
        caption: 'Local preview upload (stored in /uploads/ on Hostinger)',
        sizeLabel: `${Math.round(file.size / 1024)} KB`,
        uploadedAt: todayISO(),
        usedIn: [],
      });
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

// ---------------- Configurable SEO 301/302 Redirects (MySQL seo_redirects) ----------------
const PREVIEW_REDIR_KEY = 'codicature_seo_redirects_preview';

export async function listRedirects(): Promise<SeoRedirect[]> {
  const baseUrl = getSavedApiBaseUrl();
  if (baseUrl && memoryToken) {
    const res = await fetch(apiEndpoint('redirects'), {
      headers: { Authorization: `Bearer ${memoryToken}` },
      cache: 'no-store',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Unable to load SEO redirects.');
    return Array.isArray(data.redirects) ? data.redirects : [];
  }
  try {
    const raw = window.localStorage.getItem(PREVIEW_REDIR_KEY);
    return raw ? (JSON.parse(raw) as SeoRedirect[]) : [];
  } catch {
    return [];
  }
}

export async function saveRedirect(payload: Omit<SeoRedirect, 'id' | 'hit_count'> & { id?: number }): Promise<void> {
  const baseUrl = getSavedApiBaseUrl();
  if (baseUrl && memoryToken) {
    const res = await fetch(apiEndpoint('redirects'), {
      method: payload.id ? 'PUT' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${memoryToken}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Unable to save redirect.');
    return;
  }
  const current = await listRedirects();
  if (payload.id) {
    const idx = current.findIndex((r) => r.id === payload.id);
    if (idx >= 0) current[idx] = { ...current[idx], ...payload };
  } else {
    const nextId = current.reduce((m, r) => Math.max(m, r.id), 0) + 1;
    current.unshift({ ...payload, id: nextId, hit_count: 0 });
  }
  window.localStorage.setItem(PREVIEW_REDIR_KEY, JSON.stringify(current));
}

export async function deleteRedirect(id: number): Promise<void> {
  const baseUrl = getSavedApiBaseUrl();
  if (baseUrl && memoryToken) {
    const res = await fetch(`${apiEndpoint('redirects')}?id=${encodeURIComponent(String(id))}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${memoryToken}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Unable to delete redirect.');
    return;
  }
  const current = await listRedirects();
  window.localStorage.setItem(PREVIEW_REDIR_KEY, JSON.stringify(current.filter((r) => r.id !== id)));
}

/** Submit public website enquiry into MySQL enquiries queue */
export async function submitWebsiteEnquiry(payload: {
  name: string;
  company: string;
  email: string;
  phone: string;
  location: string;
  service_interest: string;
  message: string;
  website_url?: string;
}): Promise<{ reference_no: string }> {
  if (payload.website_url) {
    return { reference_no: 'ENQ-OK' };
  }
  const baseUrl = getSavedApiBaseUrl();
  if (baseUrl) {
    const res = await fetch(`${apiEndpoint('platform')}?action=enquiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Unable to submit enquiry.');
    return { reference_no: data.reference_no };
  }
  const ref = `ENQ-${new Date().getFullYear()}-${String(getEnterpriseState().enquiries.length + 101)}`;
  mutateEnterpriseState((draft) => {
    const nextId = draft.enquiries.reduce((m, e) => Math.max(m, e.id), 0) + 1;
    draft.enquiries.unshift({
      id: nextId,
      reference_no: ref,
      name: payload.name,
      company: payload.company,
      email: payload.email,
      phone: payload.phone,
      location: payload.location,
      service_interest: payload.service_interest,
      message: payload.message,
      source: 'website',
      status: 'New',
      created_at: new Date().toISOString(),
    });
  });
  return { reference_no: ref };
}

/** Calculate GST / Non-GST invoice line items cleanly */
export function computeLineItem(
  quantity: number,
  unitRate: number,
  discount: number,
  taxRate: number,
  isGst: boolean,
  taxInclusive: boolean
): { taxable_amount: number; tax_amount: number; line_total: number } {
  const gross = Math.max(0, quantity * unitRate - discount);
  if (!isGst || taxRate <= 0) {
    return { taxable_amount: round2(gross), tax_amount: 0, line_total: round2(gross) };
  }
  if (taxInclusive) {
    const taxable = gross / (1 + taxRate / 100);
    const tax = gross - taxable;
    return { taxable_amount: round2(taxable), tax_amount: round2(tax), line_total: round2(gross) };
  }
  const tax = gross * (taxRate / 100);
  return { taxable_amount: round2(gross), tax_amount: round2(tax), line_total: round2(gross + tax) };
}

export function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

/** Export array of objects as formula-injection-safe CSV download */
export function downloadCsv(filename: string, rows: Record<string, string | number | boolean | null | undefined>[]): void {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    const s = String(v ?? '').replace(/"/g, '""');
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return `"${safe}"`;
  };
  const csv = [headers.map(esc).join(','), ...rows.map((r) => headers.map((h) => esc(r[h])).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// =========================================================================
// 8. ADMINISTRATOR PENDING DATABASE UPDATES & 8-STEP WEB INSTALLER API
// =========================================================================

export async function applyDatabaseUpdates(options?: {
  allow_destructive?: boolean;
  retry_failed?: boolean;
}): Promise<{
  ok: boolean;
  applied_now: { file: string; version: string; name: string; statements: number; execution_ms: number }[];
  already_applied: number;
  backup?: { ok: boolean; filename?: string; size_bytes?: number; error?: string } | null;
  blocked_destructive?: { file: string; operations: string[] }[];
  checksum_mismatches?: { filename: string; expected: string; actual: string }[];
  failed?: { file: string; version: string; error: string } | null;
  error?: string;
}> {
  const endpoint = apiEndpoint('migrate');
  if (!endpoint || !memoryToken) {
    throw new Error('Database updates require an authenticated Super Admin session against the live PHP API.');
  }
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${memoryToken}`,
    },
    body: JSON.stringify({
      allow_destructive: Boolean(options?.allow_destructive),
      retry_failed: Boolean(options?.retry_failed),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok && !('ok' in data)) {
    throw new Error(data.error || 'Unable to apply database updates.');
  }
  return data;
}

export interface InstallWizardStatus {
  isLive: boolean;
  /** Distinct status so HTTP 404/500 or network errors never display "One-Time Setup Token Required" */
  state?: 'preview' | 'installed_locked' | 'uninstalled' | 'api_error';
  ok: boolean;
  http_status?: number;
  endpoint?: string;
  is_installed: boolean;
  locked: boolean;
  requires_install_token: boolean;
  token_configured: boolean;
  env_file_found: boolean;
  env_db_ready?: boolean;
  expected_database_name?: string;
  error?: string;
}

export interface InstallPreflightReport {
  ok: boolean;
  ready_to_install: boolean;
  database_connected: boolean;
  select_1_ok: boolean;
  database_name: string | null;
  expected_database_name: string;
  database_match: boolean;
  connection_mode: 'tcp' | 'unix_socket' | null;
  connection_time_ms: number | null;
  mysql_version: string | null;
  charset: string | null;
  session_tz: string | null;
  php_version: string;
  extensions_ok: boolean;
  env_file_found: boolean;
  token_configured: boolean;
  schema_file_exists: boolean;
  total_tables: number;
  required_tables_count: number;
  missing_tables_count: number;
  is_empty: boolean;
  pending_migrations_count: number;
  pending_migrations: string[];
  privileges_checked: boolean;
  privileges_verified: boolean;
  missing_grants: string[];
  is_installed: boolean;
  readiness_state: string;
  error?: string;
}

export interface AuthorizedInstallResult {
  ok: boolean;
  message: string;
  schema_version: string;
  schema_statements?: number;
  migrations_applied: string[];
  admin_username: string;
  seed_counts?: Record<string, number>;
  env_preserved?: boolean;
  diagnostics?: {
    ok: boolean;
    database_connected: boolean;
    select_1_ok: boolean;
    database_name: string;
    mysql_version: string;
    charset: string;
    session_tz: string;
    connection_time_ms: number;
    total_tables: number;
    required_tables_count: number;
    missing_tables_count: number;
    applied_migrations_count: number;
    pending_migrations_count: number;
    schema_version: string;
    privileges_verified: boolean | null;
    is_installed: boolean;
    readiness_state: string;
    users_count: number;
    roles_count: number;
    permissions_count: number;
    system_settings_count: number;
    invoice_sequences_count: number;
    invoice_templates_count: number;
    notification_templates_count: number;
    navigation_items_count: number;
    pages_count: number;
    env_preserved: boolean;
    emails_sent: number;
  };
  redirect_to: string;
}

export interface InstallRequirementCheck {
  key: string;
  label: string;
  ok: boolean;
  detail: string;
}

export async function getInstallWizardStatus(): Promise<InstallWizardStatus> {
  const info = getApiResolutionInfo();
  if (info.isPreview) {
    return {
      isLive: false,
      state: 'preview',
      ok: false,
      is_installed: false,
      locked: false,
      requires_install_token: false,
      token_configured: false,
      env_file_found: false,
      error: `Preview host detected (${info.host || 'localhost'}). Deploy the production branch to Hostinger to run /install against /api/install.php.`,
    };
  }
  const endpoint = `${info.baseUrl}${API_CONFIG.endpoints.install}`;
  try {
    const res = await fetch(`${endpoint}?action=status`, { cache: 'no-store' });
    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await res.json().catch(() => null) : null;
    if (!res.ok || !isPlainObject(data)) {
      // Check if /api/auth.php?action=status confirms the app is already installed & locked
      let confirmedInstalled = false;
      try {
        const authCheck = await checkApiAuthStatus();
        if (authCheck.isInstalled || authCheck.locked) {
          confirmedInstalled = true;
        }
      } catch {
        // Ignore secondary probe error and fall back to honest api_error state
      }
      if (confirmedInstalled) {
        return {
          isLive: true,
          state: 'installed_locked',
          ok: true,
          http_status: res.status,
          endpoint,
          is_installed: true,
          locked: true,
          requires_install_token: false,
          token_configured: false,
          env_file_found: true,
        };
      }
      // API 404 / 500 / non-JSON response MUST NOT be reported as uninstalled or missing INSTALL_TOKEN
      return {
        isLive: true,
        state: 'api_error',
        ok: false,
        http_status: res.status,
        endpoint,
        is_installed: false,
        locked: false,
        requires_install_token: false,
        token_configured: false,
        env_file_found: false,
        error:
          (isPlainObject(data) && typeof data.error === 'string' && data.error) ||
          describeHttpFailure(endpoint, res.status),
      };
    }

    const isInstalled = Boolean(data.is_installed);
    const locked = Boolean(data.locked);
    if (isInstalled && locked) {
      return {
        isLive: true,
        state: 'installed_locked',
        ok: true,
        http_status: res.status,
        endpoint,
        is_installed: true,
        locked: true,
        requires_install_token: false,
        token_configured: false,
        env_file_found: true,
      };
    }
    if (isInstalled || locked) {
      return {
        isLive: true,
        state: 'installed_locked',
        ok: Boolean(data.ok ?? true),
        http_status: res.status,
        endpoint,
        is_installed: isInstalled,
        locked,
        requires_install_token: false,
        token_configured: Boolean(data.token_configured),
        env_file_found: Boolean(data.env_file_found),
      };
    }
    if (!data.ok) {
      return {
        isLive: true,
        state: 'api_error',
        ok: false,
        http_status: res.status,
        endpoint,
        is_installed: false,
        locked: false,
        requires_install_token: false,
        token_configured: false,
        env_file_found: Boolean(data.env_file_found),
        error: typeof data.error === 'string' ? data.error : 'Installer API returned an unexpected status.',
      };
    }
    return {
      isLive: true,
      state: 'uninstalled',
      ok: true,
      http_status: res.status,
      endpoint,
      is_installed: false,
      locked: false,
      requires_install_token: Boolean(data.requires_install_token ?? true),
      token_configured: Boolean(data.token_configured),
      env_file_found: Boolean(data.env_file_found),
      env_db_ready: Boolean(data.env_db_ready),
      expected_database_name: typeof data.expected_database_name === 'string' ? data.expected_database_name : undefined,
      error: typeof data.error === 'string' ? data.error : undefined,
    };
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Network error';
    // Network error MUST NOT be interpreted as uninstalled or missing INSTALL_TOKEN
    return {
      isLive: true,
      state: 'api_error',
      ok: false,
      http_status: 0,
      endpoint,
      is_installed: false,
      locked: false,
      requires_install_token: false,
      token_configured: false,
      env_file_found: false,
      error: `Network error reaching ${endpoint} (${detail}). Confirm the compiled production branch and /api/ PHP endpoints are deployed.`,
    };
  }
}

async function installerPost(action: string, installToken: string, body: Record<string, unknown>) {
  const endpoint = apiEndpoint('install');
  if (!endpoint) {
    throw new Error('Installer requires the live PHP API on Hostinger.');
  }
  const res = await fetch(`${endpoint}?action=${encodeURIComponent(action)}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Install-Token': installToken.trim(),
    },
    body: JSON.stringify({ ...body, install_token: installToken.trim() }),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

export async function verifyInstallToken(installToken: string): Promise<void> {
  const { ok, data } = await installerPost('verify_token', installToken, {});
  if (!ok) throw new Error(data.error || 'Invalid installation token.');
}

export async function checkInstallRequirements(installToken: string): Promise<{ ok: boolean; checks: InstallRequirementCheck[] }> {
  const { ok, data } = await installerPost('requirements', installToken, {});
  if (!Array.isArray(data.checks)) {
    throw new Error(data.error || 'Unable to inspect server requirements.');
  }
  return { ok: Boolean(ok && data.ok), checks: data.checks as InstallRequirementCheck[] };
}

export async function testWizardDatabase(
  installToken: string,
  db: { host: string; port: number; name: string; user: string; pass: string; charset: string }
): Promise<{
  ok: boolean;
  server_version?: string;
  charset?: string;
  session_tz?: string;
  privileges_ok?: boolean | null;
  missing_grants?: string[];
  db_state?: 'empty' | 'codicature' | 'other_non_empty';
  tables_count?: number;
  is_installed?: boolean;
  message?: string;
  error?: string;
}> {
  const { ok, data } = await installerPost('test_db', installToken, { db });
  if (!ok && !data.message) {
    return { ok: false, error: data.error || 'Database connection test failed.' };
  }
  return data;
}

export async function testWizardSmtp(
  installToken: string,
  smtp: {
    host: string;
    port: number;
    encryption: string;
    user: string;
    pass: string;
    from_name: string;
    from_email: string;
  },
  to: string
): Promise<{ ok: boolean; stage: string; transport?: string; error?: string }> {
  const { data } = await installerPost('test_smtp', installToken, { smtp, to });
  return {
    ok: Boolean(data.ok),
    stage: String(data.stage || 'unknown'),
    transport: String(data.transport || ''),
    error: String(data.error || ''),
  };
}

export async function runFullWebInstall(
  installToken: string,
  payload: {
    db: { host: string; port: number; name: string; user: string; pass: string; charset: string };
    admin: { username: string; full_name: string; email: string; password: string };
    business: {
      company_name: string;
      website_url: string;
      currency: string;
      timezone: string;
      email: string;
      logo_url: string;
      phone: string;
      address: string;
      gstin: string;
    };
    smtp: {
      skip: boolean;
      enabled: boolean;
      host: string;
      port: number;
      encryption: string;
      user: string;
      pass: string;
      from_name: string;
      from_email: string;
    };
  }
): Promise<{
  ok: boolean;
  message: string;
  schema_version: string;
  migrations_applied: string[];
  admin_username: string;
  redirect_to: string;
}> {
  const starter = createInitialEnterpriseState();
  const { ok, data } = await installerPost('install', installToken, {
    ...payload,
    initial_state: starter,
  });
  if (!ok) throw new Error(data.error || 'Installation failed.');
  return data;
}

export async function fetchInstallPreflight(installToken: string): Promise<InstallPreflightReport> {
  const { ok, data } = await installerPost('preflight', installToken, {});
  if (!ok && !data.error) {
    throw new Error('Unable to inspect configured database.');
  }
  return data as InstallPreflightReport;
}

export async function runAuthorizedEnvInstall(
  installToken: string,
  payload: {
    admin: { username: string; full_name: string; email: string; password: string };
    business: {
      company_name: string;
      website_url: string;
      currency: string;
      timezone: string;
      email: string;
      logo_url: string;
      phone: string;
      address: string;
      gstin: string;
    };
  }
): Promise<AuthorizedInstallResult> {
  const starter = createInitialEnterpriseState();
  const { ok, data } = await installerPost('install_from_env', installToken, {
    ...payload,
    initial_state: starter,
  });
  if (!ok) {
    throw new Error(data.error || 'Authorized database installation failed.');
  }
  return data as AuthorizedInstallResult;
}


