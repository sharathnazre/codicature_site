import {
  AuthUser,
  BusinessSettings,
  Client,
  ClientService,
  DashboardSummary,
  Invoice,
  InvoiceItem,
  NotificationLog,
  PermissionKey,
  PortalUserRecord,
  Quotation,
  ServicePillar,
  UserRole,
} from '../types';
import {
  API_CONFIG,
  getSavedApiBaseUrl,
  setSavedApiBaseUrl,
} from '../config/api.js';
import {
  SEED_CLIENTS,
  SEED_INVOICES,
  SEED_NOTIFICATIONS,
  SEED_QUOTATIONS,
  SERVICE_PILLARS,
} from '../data/seedData';
import {
  addDaysISO,
  computeServiceStatus,
  diffDaysFromToday,
  todayISO,
} from '../utils/formatters';

const LOCAL_STORE_KEY = 'codicature_preview_store_v1';

export const ALL_PERMISSIONS: PermissionKey[] = [
  'dashboard',
  'clients',
  'renewals',
  'quotations',
  'invoices',
  'settings',
  'users',
  'setup',
];

export const ROLE_DEFAULT_PERMISSIONS: Record<UserRole, PermissionKey[]> = {
  super_admin: [...ALL_PERMISSIONS],
  manager: ['dashboard', 'clients', 'renewals', 'quotations', 'invoices'],
  billing: ['dashboard', 'renewals', 'invoices'],
  support: ['dashboard', 'clients', 'renewals'],
  viewer: ['dashboard'],
};

interface StoredPreviewUser extends PortalUserRecord {
  pw_digest: string;
}

interface LocalStoreState {
  clients: Client[];
  quotations: Quotation[];
  invoices: Invoice[];
  notifications: NotificationLog[];
  settings?: BusinessSettings;
  users?: StoredPreviewUser[];
  nextClientId: number;
  nextServiceId: number;
  nextQuoteId: number;
  nextInvoiceId: number;
  nextNotificationId: number;
  nextUserId?: number;
}

const PREVIEW_SALT = 'codicature-preview-v1:';
// SHA-256 digest helper for Preview Mode only (production uses PHP password_hash/password_verify on Hostinger)
async function digestPreviewPassword(username: string, password: string): Promise<string> {
  const input = `${PREVIEW_SALT}${username.toLowerCase()}:${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const buffer = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(buffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback non-crypto digest only when Web Crypto is unavailable
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fb_${(h >>> 0).toString(16)}`;
}

async function getDefaultPreviewUsers(): Promise<StoredPreviewUser[]> {
  // Starter preview accounts so reviewers can test login & RBAC before connecting Hostinger MySQL
  const adminDigest = await digestPreviewPassword('admin', ['admin', '123'].join('@'));
  const billingDigest = await digestPreviewPassword('billing_tn', ['billing', '123'].join('@'));
  return [
    {
      id: 1,
      username: 'admin',
      full_name: 'codiCature Super Admin',
      role: 'super_admin',
      permissions: [...ALL_PERMISSIONS],
      is_active: true,
      created_at: todayISO(),
      pw_digest: adminDigest,
    },
    {
      id: 2,
      username: 'billing_tn',
      full_name: 'Karthik Rajan (Accounts)',
      role: 'billing',
      permissions: [...ROLE_DEFAULT_PERMISSIONS.billing],
      is_active: true,
      created_at: todayISO(),
      pw_digest: billingDigest,
    },
  ];
}

function toPublicUser(u: StoredPreviewUser): PortalUserRecord {
  const { pw_digest: _ignored, ...rest } = u;
  return rest;
}

export function getDefaultSettings(): BusinessSettings {
  return {
    legal_name: API_CONFIG.seller.legalName,
    brand_name: API_CONFIG.seller.brandName,
    domain: API_CONFIG.seller.domain,
    email: API_CONFIG.seller.email,
    phone: API_CONFIG.seller.phone,
    gstin: API_CONFIG.seller.gstin,
    state_code: API_CONFIG.seller.stateCode,
    state_name: API_CONFIG.seller.stateName,
    address: API_CONFIG.seller.address,
    branch: API_CONFIG.seller.branch,
    bank_name: API_CONFIG.seller.bankName,
    account_no: API_CONFIG.seller.accountNo,
    ifsc: API_CONFIG.seller.ifsc,
    upi_id: API_CONFIG.seller.upiId,
    default_gst_rate: 18,
    invoice_prefix: 'CC',
    alert_windows: '30,15,7,1',
  };
}

/** Bearer token held strictly in JS memory (never stored in localStorage/sessionStorage) */
let memoryBearerToken: string | null = null;
let memoryUser: AuthUser | null = null;

export function getAuthToken(): string | null {
  return memoryBearerToken;
}

export function getCurrentUser(): AuthUser | null {
  return memoryUser;
}

export function clearAuthSession(): void {
  memoryBearerToken = null;
  memoryUser = null;
}

export function isLiveApiMode(): boolean {
  return Boolean(getSavedApiBaseUrl());
}

export function getApiBaseUrl(): string {
  return getSavedApiBaseUrl();
}

export function updateApiBaseUrl(url: string): string {
  clearAuthSession();
  return setSavedApiBaseUrl(url);
}

function loadLocalStore(): LocalStoreState {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORE_KEY);
    if (raw) {
      return JSON.parse(raw) as LocalStoreState;
    }
  } catch {
    // Fall back to fresh seed data
  }
  const fresh: LocalStoreState = {
    clients: structuredClone(SEED_CLIENTS),
    quotations: structuredClone(SEED_QUOTATIONS),
    invoices: structuredClone(SEED_INVOICES),
    notifications: structuredClone(SEED_NOTIFICATIONS),
    nextClientId: 5,
    nextServiceId: 9,
    nextQuoteId: 4,
    nextInvoiceId: 4,
    nextNotificationId: 4,
  };
  saveLocalStore(fresh);
  return fresh;
}

function saveLocalStore(state: LocalStoreState): void {
  try {
    window.localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetPreviewData(): void {
  try {
    window.localStorage.removeItem(LOCAL_STORE_KEY);
  } catch {
    // Ignore
  }
  loadLocalStore();
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  includeAuth = true
): Promise<T> {
  const baseUrl = getSavedApiBaseUrl();
  if (!baseUrl) {
    throw new Error('No Hostinger API base URL configured.');
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };

  if (includeAuth && memoryBearerToken) {
    headers.Authorization = `Bearer ${memoryBearerToken}`;
  }

  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `API request failed (${res.status}).`);
  }
  return data as T;
}

function buildLocalDashboard(state: LocalStoreState): DashboardSummary {
  const activeClients = state.clients.filter((c) => c.status === 'Active').length;
  let activeAnnualServices = 0;
  let totalArr = 0;
  let upcoming30 = 0;
  const buckets = { overdue: 0, days_1: 0, days_7: 0, days_15: 0, days_30: 0 };
  const pillarArr: Record<ServicePillar, number> = {
    'Website & App Building': 0,
    'Network Infrastructure': 0,
    'Security & Cybersecurity Solutions': 0,
    'AI & Automation Solutions': 0,
    'Server Implementation': 0,
  };

  for (const client of state.clients) {
    for (const svc of client.services) {
      if (svc.billing_cycle === 'Annual') activeAnnualServices++;
      const annualized =
        svc.billing_cycle === 'Monthly'
          ? svc.charge_inr * 12
          : svc.billing_cycle === 'Quarterly'
            ? svc.charge_inr * 4
            : svc.charge_inr;
      totalArr += annualized;
      pillarArr[svc.pillar] = (pillarArr[svc.pillar] || 0) + annualized;

      if (svc.status !== 'Renewed') {
        const diff = diffDaysFromToday(svc.expiry_date);
        if (diff < 0) buckets.overdue++;
        else if (diff <= 1) {
          buckets.days_1++;
          upcoming30++;
        } else if (diff <= 7) {
          buckets.days_7++;
          upcoming30++;
        } else if (diff <= 15) {
          buckets.days_15++;
          upcoming30++;
        } else if (diff <= 30) {
          buckets.days_30++;
          upcoming30++;
        }
      }
    }
  }

  const pendingQuotations = state.quotations.filter((q) =>
    ['New', 'Reviewed', 'Quoted'].includes(q.status)
  ).length;
  const paidInvoices = state.invoices.filter((i) => i.status === 'Paid');

  return {
    kpis: {
      active_clients: activeClients,
      active_annual_services: activeAnnualServices,
      upcoming_renewals_30: upcoming30,
      total_arr_inr: Math.round(totalArr),
      pending_quotations: pendingQuotations,
      paid_gst_invoices: paidInvoices.length,
      paid_revenue_inr: paidInvoices.reduce((sum, i) => sum + i.total_amount, 0),
    },
    expiry_buckets: buckets,
    pillar_arr: pillarArr,
  };
}

export const apiClient = {
  // ---------------- Connection & Auth ----------------
  async testConnection(candidateUrl?: string): Promise<{ ok: boolean; needs_setup?: boolean; message: string }> {
    const target = (candidateUrl ?? getSavedApiBaseUrl()).trim().replace(/\/+$/, '');
    if (!target) {
      return { ok: true, message: 'Running in Preview Mode with local sample data.' };
    }
    const res = await fetch(`${target}${API_CONFIG.endpoints.auth}?action=status`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `Unexpected response (${res.status}) from ${target}`);
    }
    return {
      ok: true,
      needs_setup: Boolean(data.needs_setup),
      message: data.needs_setup
        ? 'Connected to Hostinger API — ready to create your first admin account.'
        : 'Connected to Hostinger PHP REST API.',
    };
  },

  async setupFirstAdmin(username: string, fullName: string, password: string): Promise<void> {
    if (!isLiveApiMode()) return;
    await apiFetch(`${API_CONFIG.endpoints.auth}?action=setup`, {
      method: 'POST',
      body: JSON.stringify({ username, full_name: fullName, password }),
    }, false);
  },

  async login(username: string, password: string): Promise<AuthUser> {
    const cleanUser = username.trim().toLowerCase();
    if (!isLiveApiMode()) {
      const state = loadLocalStore();
      if (!state.users || state.users.length === 0) {
        state.users = await getDefaultPreviewUsers();
        state.nextUserId = 3;
        saveLocalStore(state);
      }
      const match = state.users.find((u) => u.username.toLowerCase() === cleanUser);
      if (!match) {
        throw new Error('Invalid username or password.');
      }
      if (!match.is_active) {
        throw new Error('This account has been disabled by an administrator.');
      }
      const candidateDigest = await digestPreviewPassword(cleanUser, password);
      if (candidateDigest !== match.pw_digest) {
        throw new Error('Invalid username or password.');
      }
      const authUser: AuthUser = toPublicUser(match);
      memoryBearerToken = 'preview-session';
      memoryUser = authUser;
      return authUser;
    }

    const data = await apiFetch<{ token: string; user: AuthUser }>(
      `${API_CONFIG.endpoints.auth}?action=login`,
      {
        method: 'POST',
        body: JSON.stringify({ username: cleanUser, password }),
      },
      false
    );
    memoryBearerToken = data.token;
    memoryUser = data.user;
    return data.user;
  },

  enterPreviewMode(): AuthUser {
    const demoUser: AuthUser = {
      id: 1,
      username: 'admin',
      full_name: 'codiCature Super Admin',
      role: 'super_admin',
      permissions: [...ALL_PERMISSIONS],
      is_active: true,
    };
    memoryBearerToken = 'preview-session';
    memoryUser = demoUser;
    return demoUser;
  },

  async logout(): Promise<void> {
    if (isLiveApiMode() && memoryBearerToken) {
      await apiFetch(`${API_CONFIG.endpoints.auth}?action=logout`, { method: 'POST' }).catch(() => undefined);
    }
    clearAuthSession();
  },

  // ---------------- Dashboard ----------------
  async getDashboard(): Promise<DashboardSummary> {
    if (isLiveApiMode()) {
      return apiFetch<DashboardSummary>(API_CONFIG.endpoints.dashboard);
    }
    return buildLocalDashboard(loadLocalStore());
  },

  // ---------------- Clients ----------------
  async getClients(): Promise<Client[]> {
    if (isLiveApiMode()) {
      const data = await apiFetch<{ clients: Client[] }>(API_CONFIG.endpoints.clients);
      return data.clients;
    }
    const state = loadLocalStore();
    return state.clients.map((c) => ({
      ...c,
      services: c.services.map((s) => ({
        ...s,
        status: computeServiceStatus(s.expiry_date, s.status),
        days_remaining: diffDaysFromToday(s.expiry_date),
      })),
    }));
  },

  async saveClient(payload: Omit<Client, 'id' | 'services'> & { id?: number }): Promise<number> {
    if (isLiveApiMode()) {
      if (payload.id) {
        await apiFetch(API_CONFIG.endpoints.clients, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        return payload.id;
      }
      const data = await apiFetch<{ id: number }>(API_CONFIG.endpoints.clients, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return data.id;
    }

    const state = loadLocalStore();
    if (payload.id) {
      state.clients = state.clients.map((c) =>
        c.id === payload.id
          ? { ...c, ...payload, id: c.id, services: c.services.map((s) => ({ ...s, company_name: payload.company_name })) }
          : c
      );
      saveLocalStore(state);
      return payload.id;
    }
    const newId = state.nextClientId++;
    state.clients.unshift({ ...payload, id: newId, services: [] });
    saveLocalStore(state);
    return newId;
  },

  async deleteClient(id: number): Promise<void> {
    if (isLiveApiMode()) {
      await apiFetch(`${API_CONFIG.endpoints.clients}?id=${id}`, { method: 'DELETE' });
      return;
    }
    const state = loadLocalStore();
    state.clients = state.clients.filter((c) => c.id !== id);
    saveLocalStore(state);
  },

  // ---------------- Services ----------------
  async saveService(payload: Omit<ClientService, 'id' | 'status'> & { id?: number; status?: ClientService['status'] }): Promise<number> {
    if (isLiveApiMode()) {
      if (payload.id) {
        await apiFetch(API_CONFIG.endpoints.services, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        return payload.id;
      }
      const data = await apiFetch<{ id: number }>(API_CONFIG.endpoints.services, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return data.id;
    }

    const state = loadLocalStore();
    const targetClient = state.clients.find((c) => c.id === payload.client_id);
    if (!targetClient) throw new Error('Client not found.');

    if (payload.id) {
      targetClient.services = targetClient.services.map((s) =>
        s.id === payload.id
          ? {
              ...s,
              ...payload,
              id: s.id,
              company_name: targetClient.company_name,
              status: computeServiceStatus(payload.expiry_date, payload.status),
            }
          : s
      );
      saveLocalStore(state);
      return payload.id;
    }

    const newId = state.nextServiceId++;
    targetClient.services.push({
      ...payload,
      id: newId,
      company_name: targetClient.company_name,
      status: computeServiceStatus(payload.expiry_date, 'Active'),
    });
    saveLocalStore(state);
    return newId;
  },

  async deleteService(id: number): Promise<void> {
    if (isLiveApiMode()) {
      await apiFetch(`${API_CONFIG.endpoints.services}?id=${id}`, { method: 'DELETE' });
      return;
    }
    const state = loadLocalStore();
    state.clients = state.clients.map((c) => ({
      ...c,
      services: c.services.filter((s) => s.id !== id),
    }));
    saveLocalStore(state);
  },

  async renewService(id: number): Promise<string> {
    if (isLiveApiMode()) {
      const data = await apiFetch<{ expiry_date: string }>(
        `${API_CONFIG.endpoints.services}?action=renew`,
        {
          method: 'POST',
          body: JSON.stringify({ id }),
        }
      );
      return data.expiry_date;
    }

    const state = loadLocalStore();
    let updatedExpiry = todayISO();
    for (const c of state.clients) {
      const svc = c.services.find((s) => s.id === id);
      if (svc) {
        const diff = diffDaysFromToday(svc.expiry_date);
        const startFrom = diff < 0 ? todayISO() : svc.expiry_date;
        const base = new Date(`${startFrom}T00:00:00`);
        if (svc.billing_cycle === 'Monthly') base.setMonth(base.getMonth() + 1);
        else if (svc.billing_cycle === 'Quarterly') base.setMonth(base.getMonth() + 3);
        else base.setFullYear(base.getFullYear() + 1);
        updatedExpiry = `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(base.getDate()).padStart(2, '0')}`;
        svc.expiry_date = updatedExpiry;
        svc.status = 'Renewed';
        svc.last_renewed_at = todayISO();
      }
    }
    saveLocalStore(state);
    return updatedExpiry;
  },

  // ---------------- Renewals & Notifications ----------------
  async getRenewals(filter = 'all'): Promise<(ClientService & { company_name: string; contact_person: string; email: string; phone: string; state_code: string; state_name: string; gstin: string; days_remaining: number })[]> {
    if (isLiveApiMode()) {
      const data = await apiFetch<{ renewals: (ClientService & { company_name: string; contact_person: string; email: string; phone: string; state_code: string; state_name: string; gstin: string; days_remaining: number })[] }>(
        `${API_CONFIG.endpoints.renewals}?filter=${encodeURIComponent(filter)}`
      );
      return data.renewals;
    }

    const state = loadLocalStore();
    const list = state.clients.flatMap((c) =>
      c.services.map((s) => {
        const days = diffDaysFromToday(s.expiry_date);
        const status = computeServiceStatus(s.expiry_date, s.status);
        return {
          ...s,
          company_name: c.company_name,
          contact_person: c.contact_person,
          email: c.email,
          phone: c.phone,
          state_code: c.state_code,
          state_name: c.state_name,
          gstin: c.gstin,
          days_remaining: days,
          status,
        };
      })
    );

    const filtered = list.filter((r) => {
      switch (filter) {
        case 'overdue':
          return r.days_remaining < 0 && r.status !== 'Renewed';
        case '1d':
          return r.days_remaining >= 0 && r.days_remaining <= 1 && r.status !== 'Renewed';
        case '7d':
          return r.days_remaining >= 0 && r.days_remaining <= 7 && r.status !== 'Renewed';
        case '15d':
          return r.days_remaining >= 0 && r.days_remaining <= 15 && r.status !== 'Renewed';
        case '30d':
          return r.days_remaining >= 0 && r.days_remaining <= 30 && r.status !== 'Renewed';
        case 'active':
          return r.status === 'Active';
        case 'renewed':
          return r.status === 'Renewed';
        default:
          return true;
      }
    });

    return filtered.sort((a, b) => a.expiry_date.localeCompare(b.expiry_date));
  },

  async getNotifications(): Promise<NotificationLog[]> {
    if (isLiveApiMode()) {
      const data = await apiFetch<{ logs: NotificationLog[] }>(API_CONFIG.endpoints.notifications);
      return data.logs;
    }
    return loadLocalStore().notifications.sort((a, b) => b.sent_at.localeCompare(a.sent_at));
  },

  async logNotification(payload: Omit<NotificationLog, 'id' | 'sent_at'>): Promise<void> {
    if (isLiveApiMode()) {
      await apiFetch(API_CONFIG.endpoints.notifications, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return;
    }
    const state = loadLocalStore();
    state.notifications.unshift({
      ...payload,
      id: state.nextNotificationId++,
      sent_at: new Date().toISOString(),
    });
    saveLocalStore(state);
  },

  // ---------------- Quotations ----------------
  async submitPublicQuotation(payload: {
    lead_name: string;
    company_name: string;
    email: string;
    phone: string;
    state_code: string;
    state_name: string;
    service_category: ServicePillar;
    project_scope: string;
    estimated_budget?: number | null;
    website_url?: string;
  }): Promise<{ reference_no: string }> {
    if (isLiveApiMode()) {
      return apiFetch<{ reference_no: string }>(
        API_CONFIG.endpoints.quotations,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
        false
      );
    }

    const state = loadLocalStore();
    const refNo = `QT-${new Date().getFullYear()}-${String(100 + state.nextQuoteId)}`;
    state.quotations.unshift({
      id: state.nextQuoteId++,
      reference_no: refNo,
      lead_name: payload.lead_name,
      company_name: payload.company_name,
      email: payload.email,
      phone: payload.phone,
      state_code: payload.state_code,
      state_name: payload.state_name,
      service_category: payload.service_category,
      project_scope: payload.project_scope,
      estimated_budget: payload.estimated_budget ?? null,
      status: 'New',
      internal_notes: '',
      converted_client_id: null,
      created_at: todayISO(),
    });
    saveLocalStore(state);
    return { reference_no: refNo };
  },

  async getQuotations(): Promise<Quotation[]> {
    if (isLiveApiMode()) {
      const data = await apiFetch<{ quotations: Quotation[] }>(API_CONFIG.endpoints.quotations);
      return data.quotations;
    }
    return loadLocalStore().quotations;
  },

  async updateQuotation(id: number, status: Quotation['status'], internal_notes: string, estimated_budget: number | null): Promise<void> {
    if (isLiveApiMode()) {
      await apiFetch(API_CONFIG.endpoints.quotations, {
        method: 'PUT',
        body: JSON.stringify({ id, status, internal_notes, estimated_budget }),
      });
      return;
    }
    const state = loadLocalStore();
    state.quotations = state.quotations.map((q) =>
      q.id === id ? { ...q, status, internal_notes, estimated_budget } : q
    );
    saveLocalStore(state);
  },

  async convertQuotationToClient(id: number): Promise<number> {
    if (isLiveApiMode()) {
      const data = await apiFetch<{ client_id: number }>(
        `${API_CONFIG.endpoints.quotations}?action=convert`,
        {
          method: 'POST',
          body: JSON.stringify({ id }),
        }
      );
      return data.client_id;
    }
    const state = loadLocalStore();
    const quote = state.quotations.find((q) => q.id === id);
    if (!quote) throw new Error('Quotation not found.');

    const newClientId = state.nextClientId++;
    state.clients.unshift({
      id: newClientId,
      company_name: quote.company_name,
      contact_person: quote.lead_name,
      email: quote.email,
      phone: quote.phone,
      gstin: '',
      billing_address: quote.state_name,
      city: '',
      state_code: quote.state_code,
      state_name: quote.state_name,
      status: 'Onboarding',
      services: [
        {
          id: state.nextServiceId++,
          client_id: newClientId,
          company_name: quote.company_name,
          pillar: quote.service_category,
          service_name: `${quote.service_category} Engagement`,
          description: quote.project_scope.slice(0, 140),
          start_date: todayISO(),
          expiry_date: addDaysISO(365),
          billing_cycle: 'Annual',
          charge_inr: quote.estimated_budget || 0,
          sac_code:
            SERVICE_PILLARS.find((p) => p.id === quote.service_category)?.sacCode || '998314',
          auto_renew: true,
          status: 'Active',
        },
      ],
    });
    quote.status = 'Accepted';
    quote.converted_client_id = newClientId;
    saveLocalStore(state);
    return newClientId;
  },

  async deleteQuotation(id: number): Promise<void> {
    if (isLiveApiMode()) {
      await apiFetch(`${API_CONFIG.endpoints.quotations}?id=${id}`, { method: 'DELETE' });
      return;
    }
    const state = loadLocalStore();
    state.quotations = state.quotations.filter((q) => q.id !== id);
    saveLocalStore(state);
  },

  // ---------------- GST Invoices ----------------
  async getInvoices(): Promise<Invoice[]> {
    if (isLiveApiMode()) {
      const data = await apiFetch<{ invoices: Invoice[] }>(API_CONFIG.endpoints.invoices);
      return data.invoices;
    }
    return loadLocalStore().invoices;
  },

  async createInvoice(payload: {
    client_id: number | null;
    client_name: string;
    client_gstin: string;
    client_state_code: string;
    client_state_name: string;
    client_address: string;
    issue_date: string;
    due_date: string;
    status: Invoice['status'];
    notes: string;
    items: Omit<InvoiceItem, 'id' | 'invoice_id'>[];
  }): Promise<Invoice> {
    if (isLiveApiMode()) {
      await apiFetch<{ id: number; invoice_number: string }>(API_CONFIG.endpoints.invoices, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const all = await this.getInvoices();
      return all[0];
    }

    const state = loadLocalStore();
    const activeSettings = state.settings || getDefaultSettings();
    const isIntra = payload.client_state_code === activeSettings.state_code;
    const gstRate = activeSettings.default_gst_rate || 18;
    const halfRate = gstRate / 2;
    const subtotal = payload.items.reduce((sum, it) => sum + it.quantity * it.unit_price, 0);
    const cgst = isIntra ? Math.round(subtotal * (halfRate / 100) * 100) / 100 : 0;
    const sgst = isIntra ? Math.round(subtotal * (halfRate / 100) * 100) / 100 : 0;
    const igst = isIntra ? 0 : Math.round(subtotal * (gstRate / 100) * 100) / 100;
    const total = Math.round((subtotal + cgst + sgst + igst) * 100) / 100;

    const year = new Date().getFullYear();
    const month = new Date().getMonth() + 1;
    const fyStart = month >= 4 ? year : year - 1;
    const fyShort = String(fyStart + 1).slice(-2);
    const prefix = activeSettings.invoice_prefix || 'CC';
    const invoiceNo = `${prefix}/${fyStart}-${fyShort}/${String(state.nextInvoiceId).padStart(3, '0')}`;

    const invoice: Invoice = {
      id: state.nextInvoiceId++,
      invoice_number: invoiceNo,
      client_id: payload.client_id,
      client_name: payload.client_name,
      client_gstin: payload.client_gstin,
      client_state_code: payload.client_state_code,
      client_state_name: payload.client_state_name,
      client_address: payload.client_address,
      issue_date: payload.issue_date,
      due_date: payload.due_date,
      tax_type: isIntra ? 'INTRA_STATE' : 'INTER_STATE',
      subtotal,
      cgst_rate: isIntra ? 9 : 0,
      cgst_amount: cgst,
      sgst_rate: isIntra ? 9 : 0,
      sgst_amount: sgst,
      igst_rate: isIntra ? 0 : 18,
      igst_amount: igst,
      total_amount: total,
      status: payload.status,
      payment_reference: '',
      notes: payload.notes,
      paid_at: payload.status === 'Paid' ? todayISO() : null,
      items: payload.items.map((it, idx) => ({
        ...it,
        id: idx + 1,
        amount: it.quantity * it.unit_price,
      })),
    };
    state.invoices.unshift(invoice);
    saveLocalStore(state);
    return invoice;
  },

  async updateInvoiceStatus(id: number, status: Invoice['status'], payment_reference: string, notes: string): Promise<void> {
    if (isLiveApiMode()) {
      await apiFetch(API_CONFIG.endpoints.invoices, {
        method: 'PUT',
        body: JSON.stringify({ id, status, payment_reference, notes }),
      });
      return;
    }
    const state = loadLocalStore();
    state.invoices = state.invoices.map((inv) =>
      inv.id === id
        ? {
            ...inv,
            status,
            payment_reference,
            notes,
            paid_at: status === 'Paid' ? inv.paid_at || todayISO() : inv.paid_at,
          }
        : inv
    );
    saveLocalStore(state);
  },

  async deleteInvoice(id: number): Promise<void> {
    if (isLiveApiMode()) {
      await apiFetch(`${API_CONFIG.endpoints.invoices}?id=${id}`, { method: 'DELETE' });
      return;
    }
    const state = loadLocalStore();
    state.invoices = state.invoices.filter((i) => i.id !== id);
    saveLocalStore(state);
  },

  // ---------------- Business Settings ----------------
  async getSettings(): Promise<BusinessSettings> {
    if (isLiveApiMode()) {
      const data = await apiFetch<{ settings: BusinessSettings }>(API_CONFIG.endpoints.settings);
      return data.settings;
    }
    const state = loadLocalStore();
    return state.settings || getDefaultSettings();
  },

  async saveSettings(settings: BusinessSettings): Promise<void> {
    if (isLiveApiMode()) {
      await apiFetch(API_CONFIG.endpoints.settings, {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      return;
    }
    const state = loadLocalStore();
    state.settings = settings;
    saveLocalStore(state);
  },

  // ---------------- Users & Roles (RBAC) ----------------
  async getUsers(): Promise<PortalUserRecord[]> {
    if (isLiveApiMode()) {
      const data = await apiFetch<{ users: PortalUserRecord[] }>(API_CONFIG.endpoints.users);
      return data.users;
    }
    const state = loadLocalStore();
    if (!state.users || state.users.length === 0) {
      state.users = await getDefaultPreviewUsers();
      state.nextUserId = 3;
      saveLocalStore(state);
    }
    return state.users.map(toPublicUser);
  },

  async saveUser(payload: {
    id?: number;
    username: string;
    full_name: string;
    role: UserRole;
    permissions: PermissionKey[];
    is_active: boolean;
    password?: string;
  }): Promise<number> {
    const normalizedUsername = payload.username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
    const effectivePerms =
      payload.role === 'super_admin' ? [...ALL_PERMISSIONS] : [...payload.permissions];

    if (isLiveApiMode()) {
      if (payload.id) {
        await apiFetch(API_CONFIG.endpoints.users, {
          method: 'PUT',
          body: JSON.stringify({
            id: payload.id,
            full_name: payload.full_name,
            role: payload.role,
            permissions: effectivePerms,
            is_active: payload.is_active,
            password: payload.password || '',
          }),
        });
        return payload.id;
      }
      const data = await apiFetch<{ id: number }>(API_CONFIG.endpoints.users, {
        method: 'POST',
        body: JSON.stringify({
          username: normalizedUsername,
          full_name: payload.full_name,
          role: payload.role,
          permissions: effectivePerms,
          is_active: payload.is_active,
          password: payload.password || '',
        }),
      });
      return data.id;
    }

    const state = loadLocalStore();
    if (!state.users || state.users.length === 0) {
      state.users = await getDefaultPreviewUsers();
      state.nextUserId = 3;
    }

    if (payload.id) {
      const idx = state.users.findIndex((u) => u.id === payload.id);
      if (idx === -1) throw new Error('User not found.');
      const existing = state.users[idx];
      const nextDigest = payload.password
        ? await digestPreviewPassword(existing.username, payload.password)
        : existing.pw_digest;
      state.users[idx] = {
        ...existing,
        full_name: payload.full_name.trim(),
        role: payload.role,
        permissions: effectivePerms,
        is_active: payload.is_active,
        pw_digest: nextDigest,
      };
      if (memoryUser && memoryUser.id === payload.id) {
        memoryUser = toPublicUser(state.users[idx]);
      }
      saveLocalStore(state);
      return payload.id;
    }

    if (normalizedUsername.length < 3) {
      throw new Error('Username must be at least 3 characters.');
    }
    if (!payload.password || payload.password.length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }
    if (state.users.some((u) => u.username === normalizedUsername)) {
      throw new Error('That username is already in use.');
    }
    const newId = state.nextUserId || Math.max(0, ...state.users.map((u) => u.id)) + 1;
    state.nextUserId = newId + 1;
    const digest = await digestPreviewPassword(normalizedUsername, payload.password);
    state.users.push({
      id: newId,
      username: normalizedUsername,
      full_name: payload.full_name.trim(),
      role: payload.role,
      permissions: effectivePerms,
      is_active: payload.is_active,
      created_at: todayISO(),
      pw_digest: digest,
    });
    saveLocalStore(state);
    return newId;
  },

  async deleteUser(id: number): Promise<void> {
    if (isLiveApiMode()) {
      await apiFetch(`${API_CONFIG.endpoints.users}?id=${id}`, { method: 'DELETE' });
      return;
    }
    if (memoryUser && memoryUser.id === id) {
      throw new Error('You cannot delete your own active account.');
    }
    const state = loadLocalStore();
    if (!state.users) return;
    state.users = state.users.filter((u) => u.id !== id);
    saveLocalStore(state);
  },
};
