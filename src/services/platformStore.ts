import {
  AuditLogEntry,
  EnterpriseStoreState,
  EnterpriseUser,
  ModuleKey,
  RoleDefinition,
  ThemeSettings,
} from '../types/enterprise';
import { createInitialEnterpriseState } from '../data/cmsDefaults';
import { todayISO } from '../utils/formatters';
import { getSavedApiBaseUrl } from '../config/api.js';

const STORE_KEY = 'codicature_enterprise_v2';
const PREVIEW_USERS_KEY = 'codicature_enterprise_users_v2';
const PREVIEW_SALT = 'codicature-ent-salt-v2:';

interface StoredAuthUser extends EnterpriseUser {
  pw_hash: string;
}

/** Bearer session token held strictly in JS memory (never persisted in localStorage) */
let memoryToken: string | null = null;
let memoryUser: EnterpriseUser | null = null;

type Listener = () => void;
const listeners = new Set<Listener>();

function emitChange() {
  listeners.forEach((fn) => fn());
}

export function subscribeStore(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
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

export function loadEnterpriseState(): EnterpriseStoreState {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as EnterpriseStoreState;
      if (parsed && parsed.version === 2 && parsed.theme && parsed.services) {
        return parsed;
      }
    }
  } catch {
    // Fallback to clean initial enterprise workspace
  }
  const fresh = createInitialEnterpriseState();
  saveEnterpriseState(fresh, false);
  return fresh;
}

let cachedState: EnterpriseStoreState | null = null;

export function getEnterpriseState(): EnterpriseStoreState {
  if (!cachedState) {
    cachedState = loadEnterpriseState();
    applyThemeTokens(cachedState.theme);
  }
  return cachedState;
}

export function saveEnterpriseState(next: EnterpriseStoreState, notify = true): void {
  cachedState = next;
  applyThemeTokens(next.theme);
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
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
  }
  saveEnterpriseState(next, true);
  return next;
}

export function resetEnterpriseState(): void {
  const fresh = createInitialEnterpriseState();
  saveEnterpriseState(fresh, true);
}

// ---------------- Auth Helpers (Memory Token + Salted SHA-256 Preview Verification) ----------------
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
  // Controlled initial setup account for local preview only (change password before production)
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

export async function loginAdmin(username: string, password: string): Promise<EnterpriseUser> {
  const cleanUser = username.trim().toLowerCase();
  const baseUrl = getSavedApiBaseUrl();

  if (baseUrl) {
    const res = await fetch(`${baseUrl}/auth.php?action=login`, {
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
      must_change_password: false,
      two_factor_enabled: false,
      last_login_at: new Date().toISOString(),
      failed_attempts: 0,
      created_at: todayISO(),
    };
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

export function logoutAdmin(): void {
  const baseUrl = getSavedApiBaseUrl();
  if (baseUrl && memoryToken) {
    fetch(`${baseUrl}/auth.php?action=logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${memoryToken}` },
    }).catch(() => undefined);
  }
  memoryToken = null;
  memoryUser = null;
  emitChange();
}

export async function listUsers(): Promise<EnterpriseUser[]> {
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
      details: `Updated role (${payload.role}) and active state (${payload.is_active ? 'active' : 'disabled'}).`,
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
  mutateEnterpriseState(() => {}, {
    action: 'Create User',
    module: 'Users',
    target: cleanUser,
    details: `Created account with role ${payload.role}.`,
  });
}

export async function deleteUserAccount(id: number): Promise<void> {
  if (memoryUser && memoryUser.id === id) {
    throw new Error('You cannot delete your own active session.');
  }
  const users = await ensurePreviewUsers();
  const next = users.filter((u) => u.id !== id);
  window.localStorage.setItem(PREVIEW_USERS_KEY, JSON.stringify(next));
  mutateEnterpriseState(() => {}, {
    action: 'Delete User',
    module: 'Users',
    target: `#${id}`,
    details: 'Removed administrator account.',
  });
}

/** Submit public website enquiry into CRM enquiries queue (and live PHP API when configured) */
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
    const res = await fetch(`${baseUrl}/platform.php?action=enquiry`, {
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

/** Format Indian Rupees */
export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

/** Export array of objects as CSV download */
export function downloadCsv(filename: string, rows: Record<string, string | number | boolean | null | undefined>[]): void {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    const s = String(v ?? '').replace(/"/g, '""');
    // Prevent CSV formula injection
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
