import React, { useEffect, useState } from 'react';
import {
  Plus,
  Trash2,
  Edit3,
  Download,
  RotateCcw,
  ShieldCheck,
  Database,
  Save,
  Send,
  KeyRound,
  Mail,
  MessageSquare,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {
  BackupRecord,
  BankAccount,
  EnterpriseStoreState,
  EnterpriseUser,
  InvoiceTemplate,
} from '../../types/enterprise';
import {
  DbTestResult,
  deleteRedirect,
  deleteUserAccount,
  listRedirects,
  listUsers,
  mutateEnterpriseState,
  resetEnterpriseState,
  saveEnterpriseState,
  saveRedirect,
  saveUserAccount,
  SeoRedirect,
  testDatabaseConnection,
} from '../../services/platformStore';
import { getSavedApiBaseUrl, setSavedApiBaseUrl } from '../../config/api.js';
import {
  AdminConfirmModal,
  btnAccentCls,
  btnDangerCls,
  btnIconCls,
  btnPrimaryCls,
  btnSecondaryCls,
  cardCls,
  InlineNotice,
  inputCls,
  labelCls,
  ModalShell,
  SectionHeader,
  selectCls,
  StatusText,
  textareaCls,
  uid,
} from './AdminUi';

// =========================================================================
// 1. NOTIFICATIONS (RULES, TEMPLATES, LOGS)
// =========================================================================
export function NotificationsPanel({ state }: { state: EnterpriseStoreState }) {
  const [tab, setTab] = useState<'rules' | 'templates' | 'logs'>('rules');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const sendTestLog = (channel: 'email' | 'whatsapp', recipient: string, subject: string) => {
    mutateEnterpriseState(
      (d) => {
        const nextId = d.notificationLogs.reduce((m, x) => Math.max(m, x.id), 0) + 1;
        d.notificationLogs.unshift({
          id: nextId,
          channel,
          recipient,
          subject,
          message: 'Test reminder logged (configure live Hostinger SMTP / Meta WhatsApp API credentials for real delivery).',
          event_type: 'manual_test',
          status: 'Logged',
          sent_at: new Date().toISOString(),
        });
      },
      { action: 'Test Notification', module: 'Notifications', target: recipient, details: `Channel: ${channel}` }
    );
    setNotice({ type: 'success', text: `Test ${channel} notification logged in delivery history.` });
  };

  return (
    <div>
      <SectionHeader
        title="Notifications & Reminders"
        description="Automated renewal and billing reminder schedules in Asia/Kolkata (IST)."
        actions={
          <button
            type="button"
            onClick={() => sendTestLog('email', state.company.email, 'codiCature Renewal Check')}
            className={btnSecondaryCls}
          >
            <Send className="w-4 h-4" /> Log Test Alert
          </button>
        }
      />
      <InlineNotice notice={notice} onDismiss={() => setNotice(null)} />

      <div className="flex gap-2 mb-5">
        {(['rules', 'templates', 'logs'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-full text-xs font-semibold capitalize transition cursor-pointer ${
              tab === t ? 'bg-[#123B5D] text-white' : 'bg-white border border-[#1D1D1F]/12 text-[#1D1D1F]'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'rules' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {state.notificationRules.map((r) => (
            <div key={r.id} className={`${cardCls} p-5 space-y-2.5`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="font-bold text-[#1D1D1F]">{r.name}</h4>
                  <p className="text-xs text-[#6E6E73]">Audience: {r.audience} · Channels: {r.channels.join(', ')}</p>
                </div>
                <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={r.enabled}
                    onChange={(e) =>
                      mutateEnterpriseState((d) => {
                        const target = d.notificationRules.find((x) => x.id === r.id);
                        if (target) target.enabled = e.target.checked;
                      })
                    }
                  />
                  {r.enabled ? 'On' : 'Off'}
                </label>
              </div>
              <div className="text-xs font-mono text-[#123B5D]">
                Days before: {r.days_before.join(', ')}d · Overdue repeat: every {r.overdue_repeat_days}d
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'templates' && (
        <div className="space-y-4">
          {state.notificationTemplates.map((tpl) => (
            <div key={tpl.id} className={`${cardCls} p-5 space-y-3`}>
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-[#1D1D1F] flex items-center gap-2">
                  {tpl.channel === 'email' ? <Mail className="w-4 h-4 text-[#007AFF]" /> : <MessageSquare className="w-4 h-4 text-[#15803D]" />}
                  {tpl.name}
                </h4>
                <span className="text-xs font-mono uppercase text-[#6E6E73]">{tpl.channel}</span>
              </div>
              <div>
                <label className={labelCls}>Subject / Header</label>
                <input
                  className={inputCls}
                  value={tpl.subject}
                  onChange={(e) =>
                    mutateEnterpriseState((d) => {
                      const t = d.notificationTemplates.find((x) => x.id === tpl.id);
                      if (t) t.subject = e.target.value;
                    })
                  }
                />
              </div>
              <div>
                <label className={labelCls}>Body (supports {'{client_name}'}, {'{service_name}'}, {'{expiry_date}'}, {'{amount}'})</label>
                <textarea
                  rows={3}
                  className={textareaCls}
                  value={tpl.body}
                  onChange={(e) =>
                    mutateEnterpriseState((d) => {
                      const t = d.notificationTemplates.find((x) => x.id === tpl.id);
                      if (t) t.body = e.target.value;
                    })
                  }
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'logs' && (
        <div className={`${cardCls} overflow-x-auto`}>
          <table className="w-full text-sm">
            <thead className="bg-[#F5F5F7]/70 text-xs font-semibold text-[#6E6E73] uppercase">
              <tr>
                <th className="text-left px-5 py-3">Channel</th>
                <th className="text-left px-4 py-3">Recipient</th>
                <th className="text-left px-4 py-3">Subject</th>
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-left px-5 py-3">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1D1D1F]/6">
              {state.notificationLogs.map((l) => (
                <tr key={l.id}>
                  <td className="px-5 py-3 font-mono text-xs uppercase">{l.channel}</td>
                  <td className="px-4 py-3 text-xs">{l.recipient}</td>
                  <td className="px-4 py-3 text-xs text-[#6E6E73]">{l.subject}</td>
                  <td className="px-4 py-3"><StatusText status={l.status} /></td>
                  <td className="px-5 py-3 font-mono text-xs text-[#6E6E73]">{new Date(l.sent_at).toLocaleString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// =========================================================================
// 2. INTEGRATIONS (SMTP & WHATSAPP BUSINESS API — NO PLAINTEXT SECRETS)
// =========================================================================
export function IntegrationsPanel({ state }: { state: EnterpriseStoreState }) {
  const { smtp, whatsapp } = state.integrations;
  return (
    <div>
      <SectionHeader
        title="Email & WhatsApp Integrations"
        description="API tokens and SMTP passwords are stored strictly server-side in Hostinger environment config — never exposed in the browser."
      />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className={`${cardCls} p-5 space-y-4`}>
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-[#1D1D1F] flex items-center gap-2"><Mail className="w-4 h-4 text-[#007AFF]" /> SMTP Outbound Email</h3>
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input type="checkbox" checked={smtp.enabled} onChange={(e) => mutateEnterpriseState((d) => { d.integrations.smtp.enabled = e.target.checked; })} />
              Enabled
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2"><label className={labelCls}>SMTP Host</label><input className={`${inputCls} font-mono`} value={smtp.host} onChange={(e) => mutateEnterpriseState((d) => { d.integrations.smtp.host = e.target.value; })} placeholder="smtp.hostinger.com" /></div>
            <div><label className={labelCls}>Port</label><input type="number" className={inputCls} value={smtp.port} onChange={(e) => mutateEnterpriseState((d) => { d.integrations.smtp.port = Number(e.target.value); })} /></div>
            <div><label className={labelCls}>Encryption</label><select className={selectCls} value={smtp.encryption} onChange={(e) => mutateEnterpriseState((d) => { d.integrations.smtp.encryption = e.target.value as 'tls' | 'ssl' | 'none'; })}><option value="tls">TLS</option><option value="ssl">SSL</option><option value="none">None</option></select></div>
            <div><label className={labelCls}>Sender Name</label><input className={inputCls} value={smtp.senderName} onChange={(e) => mutateEnterpriseState((d) => { d.integrations.smtp.senderName = e.target.value; })} /></div>
            <div><label className={labelCls}>Sender Email</label><input className={inputCls} value={smtp.senderEmail} onChange={(e) => mutateEnterpriseState((d) => { d.integrations.smtp.senderEmail = e.target.value; })} /></div>
          </div>
          <div className="rounded-xl bg-[#F5F5F7]/70 p-3 text-xs text-[#6E6E73]">
            SMTP Password Status: <strong className="text-[#1D1D1F]">{smtp.hasPasswordConfigured ? 'Configured on Server' : 'Not configured (set SMTP_PASS in Hostinger /api/config.php)'}</strong>
          </div>
        </div>

        <div className={`${cardCls} p-5 space-y-4`}>
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-[#1D1D1F] flex items-center gap-2"><MessageSquare className="w-4 h-4 text-[#15803D]" /> Meta WhatsApp Business Cloud API</h3>
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input type="checkbox" checked={whatsapp.enabled} onChange={(e) => mutateEnterpriseState((d) => { d.integrations.whatsapp.enabled = e.target.checked; })} />
              Enabled
            </label>
          </div>
          <div className="space-y-3">
            <div><label className={labelCls}>Business Account ID</label><input className={`${inputCls} font-mono`} value={whatsapp.businessAccountId} onChange={(e) => mutateEnterpriseState((d) => { d.integrations.whatsapp.businessAccountId = e.target.value; })} /></div>
            <div><label className={labelCls}>Phone Number ID</label><input className={`${inputCls} font-mono`} value={whatsapp.phoneNumberId} onChange={(e) => mutateEnterpriseState((d) => { d.integrations.whatsapp.phoneNumberId = e.target.value; })} /></div>
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input type="checkbox" checked={whatsapp.fallbackClickToChat} onChange={(e) => mutateEnterpriseState((d) => { d.integrations.whatsapp.fallbackClickToChat = e.target.checked; })} />
              Enable WhatsApp click-to-chat fallback when live API credentials are absent
            </label>
          </div>
          <div className="rounded-xl bg-[#F5F5F7]/70 p-3 text-xs text-[#6E6E73]">
            Access Token Status: <strong className="text-[#1D1D1F]">{whatsapp.hasTokenConfigured ? 'Configured on Server' : 'Not configured (set WA_TOKEN in Hostinger /api/config.php)'}</strong>
          </div>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 3. USERS & 7 ROLES RBAC
// =========================================================================
export function UsersRolesPanel({ state }: { state: EnterpriseStoreState }) {
  const [users, setUsers] = useState<EnterpriseUser[]>([]);
  const [editing, setEditing] = useState<{
    id?: number;
    username: string;
    full_name: string;
    email: string;
    role: string;
    is_active: boolean;
    password: string;
    two_factor_enabled: boolean;
  } | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const reload = async () => {
    setUsers(await listUsers());
  };

  useEffect(() => {
    reload();
  }, []);

  const handleSave = async () => {
    if (!editing) return;
    try {
      await saveUserAccount({
        ...editing,
        custom_modules: [],
        password: editing.password || undefined,
      });
      await reload();
      setEditing(null);
      setNotice({ type: 'success', text: 'User account updated.' });
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Unable to save user.' });
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Users & Role-Based Access"
        description="Manage internal team accounts across 7 granular security roles."
        actions={
          <button
            type="button"
            onClick={() =>
              setEditing({ username: '', full_name: '', email: '', role: 'crm_manager', is_active: true, password: '', two_factor_enabled: false })
            }
            className={btnPrimaryCls}
          >
            <Plus className="w-4 h-4" /> Add User
          </button>
        }
      />
      <InlineNotice notice={notice} onDismiss={() => setNotice(null)} />

      <div className={`${cardCls} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead className="bg-[#F5F5F7]/70 text-xs font-semibold text-[#6E6E73] uppercase">
            <tr>
              <th className="text-left px-5 py-3">User</th>
              <th className="text-left px-4 py-3">Role</th>
              <th className="text-left px-4 py-3">2FA</th>
              <th className="text-left px-4 py-3">Status</th>
              <th className="text-right px-5 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1D1D1F]/6">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-5 py-3.5">
                  <div className="font-semibold text-[#1D1D1F]">{u.full_name}</div>
                  <div className="text-xs font-mono text-[#6E6E73]">@{u.username} · {u.email}</div>
                </td>
                <td className="px-4 py-3.5 text-xs font-mono text-[#123B5D]">{u.role}</td>
                <td className="px-4 py-3.5 text-xs text-[#6E6E73]">{u.two_factor_enabled ? 'Enabled' : 'Optional'}</td>
                <td className="px-4 py-3.5"><StatusText status={u.is_active ? 'Active' : 'Inactive'} /></td>
                <td className="px-5 py-3.5 text-right">
                  <button
                    type="button"
                    onClick={() =>
                      setEditing({
                        id: u.id,
                        username: u.username,
                        full_name: u.full_name,
                        email: u.email,
                        role: u.role,
                        is_active: u.is_active,
                        password: '',
                        two_factor_enabled: u.two_factor_enabled,
                      })
                    }
                    className={btnIconCls}
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await deleteUserAccount(u.id);
                        await reload();
                      } catch (err) {
                        setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Delete failed.' });
                      }
                    }}
                    className={btnIconCls}
                  >
                    <Trash2 className="w-4 h-4 text-[#DC2626]" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Role Permissions Summary */}
      <div className={`${cardCls} p-5`}>
        <h3 className="text-sm font-bold text-[#1D1D1F] mb-3 flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-[#007AFF]" /> Defined Roles ({state.roles.length})</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {state.roles.map((r) => (
            <div key={r.id} className="rounded-xl bg-[#F5F5F7]/60 p-3.5">
              <div className="text-sm font-bold text-[#1D1D1F]">{r.name}</div>
              <div className="text-xs text-[#6E6E73] mt-0.5">{r.description}</div>
              <div className="text-[11px] font-mono text-[#123B5D] mt-2">{r.modules.length} modules · {r.actions.join(', ')}</div>
            </div>
          ))}
        </div>
      </div>

      <ModalShell
        open={!!editing}
        title={editing?.id ? `Edit @${editing.username}` : 'Create Team Account'}
        size="md"
        onClose={() => setEditing(null)}
        footer={
          <>
            <button type="button" onClick={() => setEditing(null)} className={btnSecondaryCls}>Cancel</button>
            <button type="button" onClick={handleSave} className={btnPrimaryCls}>Save User</button>
          </>
        }
      >
        {editing && (
          <div className="space-y-4">
            <div><label className={labelCls}>Username</label><input className={`${inputCls} font-mono`} disabled={!!editing.id} value={editing.username} onChange={(e) => setEditing({ ...editing, username: e.target.value })} /></div>
            <div><label className={labelCls}>Full Name</label><input className={inputCls} value={editing.full_name} onChange={(e) => setEditing({ ...editing, full_name: e.target.value })} /></div>
            <div><label className={labelCls}>Email</label><input type="email" className={inputCls} value={editing.email} onChange={(e) => setEditing({ ...editing, email: e.target.value })} /></div>
            <div>
              <label className={labelCls}>Role</label>
              <select className={selectCls} value={editing.role} onChange={(e) => setEditing({ ...editing, role: e.target.value })}>
                {state.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
            <div><label className={labelCls}>{editing.id ? 'Reset Password (optional, min 8 chars)' : 'Password (min 8 chars)'}</label><input type="password" className={inputCls} value={editing.password} onChange={(e) => setEditing({ ...editing, password: e.target.value })} /></div>
            <div className="flex gap-5">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer"><input type="checkbox" checked={editing.is_active} onChange={(e) => setEditing({ ...editing, is_active: e.target.checked })} /> Active</label>
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer"><input type="checkbox" checked={editing.two_factor_enabled} onChange={(e) => setEditing({ ...editing, two_factor_enabled: e.target.checked })} /> Enforce 2FA Flag</label>
            </div>
          </div>
        )}
      </ModalShell>
    </div>
  );
}

// =========================================================================
// 4. COMPANY & INVOICE SETTINGS
// =========================================================================
export function SettingsPanel({ state }: { state: EnterpriseStoreState }) {
  const c = state.company;
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const upd = (fn: (draft: EnterpriseStoreState) => void) => mutateEnterpriseState(fn);

  const addBank = () => {
    const bank: BankAccount = {
      id: uid('bk'),
      label: 'New Bank Account',
      bankName: '',
      accountName: c.legalName,
      accountNumber: '',
      ifsc: '',
      branch: '',
      upiId: '',
      isDefault: c.bankAccounts.length === 0,
    };
    upd((d) => { d.company.bankAccounts.push(bank); });
  };

  const addTemplate = () => {
    const tpl: InvoiceTemplate = {
      id: uid('tpl'),
      name: 'New Template',
      heading: 'TAX INVOICE',
      accentColor: '#123B5D',
      watermarkText: '',
      showBankDetails: true,
      showUpi: true,
      showGstBreakdown: true,
      showSignatory: true,
      footerText: 'Thank you for your business.',
    };
    upd((d) => { d.company.invoiceTemplates.push(tpl); });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Company & Invoice Settings"
        description="Updates here reflect across the public website footer, contact pages, and printed GST invoices."
        actions={
          <button type="button" onClick={() => setNotice({ type: 'success', text: 'All changes auto-saved to workspace.' })} className={btnPrimaryCls}>
            <Save className="w-4 h-4" /> Saved
          </button>
        }
      />
      <InlineNotice notice={notice} onDismiss={() => setNotice(null)} />

      <div className={`${cardCls} p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4`}>
        <div><label className={labelCls}>Brand Name</label><input className={inputCls} value={c.brandName} onChange={(e) => upd((d) => { d.company.brandName = e.target.value; })} /></div>
        <div><label className={labelCls}>Legal Name</label><input className={inputCls} value={c.legalName} onChange={(e) => upd((d) => { d.company.legalName = e.target.value; })} /></div>
        <div><label className={labelCls}>Tagline</label><input className={inputCls} value={c.tagline} onChange={(e) => upd((d) => { d.company.tagline = e.target.value; })} /></div>
        <div><label className={labelCls}>Public Email</label><input className={inputCls} value={c.email} onChange={(e) => upd((d) => { d.company.email = e.target.value; })} /></div>
        <div><label className={labelCls}>Phone</label><input className={inputCls} value={c.phone} onChange={(e) => upd((d) => { d.company.phone = e.target.value; })} /></div>
        <div><label className={labelCls}>WhatsApp</label><input className={inputCls} value={c.whatsapp} onChange={(e) => upd((d) => { d.company.whatsapp = e.target.value; })} /></div>
        <div><label className={labelCls}>GSTIN</label><input className={`${inputCls} font-mono`} value={c.gstin} onChange={(e) => upd((d) => { d.company.gstin = e.target.value.toUpperCase(); })} /></div>
        <div><label className={labelCls}>PAN</label><input className={`${inputCls} font-mono`} value={c.pan} onChange={(e) => upd((d) => { d.company.pan = e.target.value.toUpperCase(); })} /></div>
        <div><label className={labelCls}>Invoice Prefix / FY</label><div className="flex gap-2"><input className={`${inputCls} font-mono`} value={c.invoicePrefix} onChange={(e) => upd((d) => { d.company.invoicePrefix = e.target.value; })} /><input className={`${inputCls} font-mono`} value={c.financialYear} onChange={(e) => upd((d) => { d.company.financialYear = e.target.value; })} /></div></div>
      </div>

      {/* Bank Accounts */}
      <div className={`${cardCls} p-5 space-y-4`}>
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[#1D1D1F]">Bank Accounts</h3>
          <button type="button" onClick={addBank} className={btnSecondaryCls}><Plus className="w-3.5 h-3.5" /> Add Bank Account</button>
        </div>
        {c.bankAccounts.map((bk) => (
          <div key={bk.id} className="grid grid-cols-1 md:grid-cols-6 gap-2.5 bg-[#F5F5F7]/60 rounded-xl p-3 items-center">
            <input className={inputCls} placeholder="Bank Name" value={bk.bankName} onChange={(e) => upd((d) => { const x = d.company.bankAccounts.find((b) => b.id === bk.id); if (x) x.bankName = e.target.value; })} />
            <input className={`${inputCls} font-mono`} placeholder="Account No" value={bk.accountNumber} onChange={(e) => upd((d) => { const x = d.company.bankAccounts.find((b) => b.id === bk.id); if (x) x.accountNumber = e.target.value; })} />
            <input className={`${inputCls} font-mono`} placeholder="IFSC" value={bk.ifsc} onChange={(e) => upd((d) => { const x = d.company.bankAccounts.find((b) => b.id === bk.id); if (x) x.ifsc = e.target.value; })} />
            <input className={inputCls} placeholder="UPI ID" value={bk.upiId} onChange={(e) => upd((d) => { const x = d.company.bankAccounts.find((b) => b.id === bk.id); if (x) x.upiId = e.target.value; })} />
            <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer"><input type="checkbox" checked={bk.isDefault} onChange={() => upd((d) => { d.company.bankAccounts.forEach((b) => { b.isDefault = b.id === bk.id; }); })} /> Default</label>
            <div className="flex justify-end"><button type="button" onClick={() => upd((d) => { d.company.bankAccounts = d.company.bankAccounts.filter((b) => b.id !== bk.id); })} className={btnIconCls}><Trash2 className="w-4 h-4 text-[#DC2626]" /></button></div>
          </div>
        ))}
      </div>

      {/* Invoice Templates */}
      <div className={`${cardCls} p-5 space-y-4`}>
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[#1D1D1F]">Invoice Templates</h3>
          <button type="button" onClick={addTemplate} className={btnSecondaryCls}><Plus className="w-3.5 h-3.5" /> Add Template</button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {c.invoiceTemplates.map((tpl) => (
            <div key={tpl.id} className="rounded-xl bg-[#F5F5F7]/60 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <input className={`${inputCls} font-semibold py-1.5`} value={tpl.name} onChange={(e) => upd((d) => { const x = d.company.invoiceTemplates.find((t) => t.id === tpl.id); if (x) x.name = e.target.value; })} />
                <button type="button" onClick={() => upd((d) => { d.company.activeTemplateId = tpl.id; })} className={`ml-2 text-xs font-semibold whitespace-nowrap cursor-pointer ${c.activeTemplateId === tpl.id ? 'text-[#15803D]' : 'text-[#007AFF]'}`}>
                  {c.activeTemplateId === tpl.id ? 'Active' : 'Use'}
                </button>
              </div>
              <input className={`${inputCls} py-1.5 text-xs`} value={tpl.footerText} onChange={(e) => upd((d) => { const x = d.company.invoiceTemplates.find((t) => t.id === tpl.id); if (x) x.footerText = e.target.value; })} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 5. AUDIT LOGS
// =========================================================================
export function AuditLogsPanel({ state }: { state: EnterpriseStoreState }) {
  return (
    <div>
      <SectionHeader title="Audit Logs" description="Chronological log of administrative changes, logins, imports, and invoice locks." />
      <div className={`${cardCls} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead className="bg-[#F5F5F7]/70 text-xs font-semibold text-[#6E6E73] uppercase">
            <tr>
              <th className="text-left px-5 py-3">Time</th>
              <th className="text-left px-4 py-3">Actor</th>
              <th className="text-left px-4 py-3">Module</th>
              <th className="text-left px-4 py-3">Action</th>
              <th className="text-left px-5 py-3">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1D1D1F]/6">
            {state.auditLogs.map((a) => (
              <tr key={a.id}>
                <td className="px-5 py-3 font-mono text-xs text-[#6E6E73]">{new Date(a.created_at).toLocaleString('en-IN')}</td>
                <td className="px-4 py-3 font-mono text-xs font-semibold text-[#123B5D]">{a.actor}</td>
                <td className="px-4 py-3 text-xs">{a.module}</td>
                <td className="px-4 py-3 text-xs font-semibold">{a.action}</td>
                <td className="px-5 py-3 text-xs text-[#6E6E73]">{a.target} — {a.details}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// =========================================================================
// 6. BACKUP & RESTORE
// =========================================================================
export function BackupsPanel({ state }: { state: EnterpriseStoreState }) {
  const [restoreTarget, setRestoreTarget] = useState<BackupRecord | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const createSnapshot = () => {
    const json = JSON.stringify(state);
    const sizeKb = Math.max(1, Math.round(json.length / 1024));
    mutateEnterpriseState(
      (d) => {
        d.backups.unshift({
          id: uid('bkp'),
          label: `Manual Snapshot — ${new Date().toLocaleDateString('en-IN')}`,
          type: 'Manual',
          createdAt: new Date().toISOString(),
          createdBy: 'admin',
          sizeKb,
          includesMedia: false,
          snapshotJson: json,
        });
        if (d.backups.length > 5) d.backups.length = 5;
      },
      { action: 'Create Backup', module: 'Backups', target: `${sizeKb} KB`, details: 'Saved manual JSON snapshot.' }
    );
    setNotice({ type: 'success', text: `Created manual backup (${sizeKb} KB).` });
  };

  const downloadBackup = (b: BackupRecord) => {
    const blob = new Blob([b.snapshotJson || JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `codicature_backup_${b.createdAt.slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <SectionHeader
        title="Backup & Restore"
        description="Download JSON workspace backups or restore a previous snapshot. On Hostinger, schedule nightly mysqldump cron backups."
        actions={
          <>
            <button type="button" onClick={() => setConfirmReset(true)} className={btnDangerCls}>
              <RotateCcw className="w-4 h-4" /> Reset Sample Data
            </button>
            <button type="button" onClick={createSnapshot} className={btnPrimaryCls}>
              <Database className="w-4 h-4" /> Create Snapshot
            </button>
          </>
        }
      />
      <InlineNotice notice={notice} onDismiss={() => setNotice(null)} />

      <div className="space-y-3">
        {state.backups.map((b) => (
          <div key={b.id} className={`${cardCls} p-4 flex flex-wrap items-center justify-between gap-3`}>
            <div>
              <div className="font-bold text-[#1D1D1F]">{b.label}</div>
              <div className="text-xs font-mono text-[#6E6E73]">
                {b.type} · {b.sizeKb} KB · {new Date(b.createdAt).toLocaleString('en-IN')}
              </div>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => downloadBackup(b)} className={btnSecondaryCls}>
                <Download className="w-3.5 h-3.5" /> Download JSON
              </button>
              {b.snapshotJson && (
                <button type="button" onClick={() => setRestoreTarget(b)} className={btnAccentCls}>
                  <RotateCcw className="w-3.5 h-3.5" /> Restore
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <AdminConfirmModal
        open={!!restoreTarget}
        title="Restore Snapshot"
        message="This will replace your current workspace state with the selected backup snapshot."
        confirmLabel="Restore Snapshot"
        danger
        onCancel={() => setRestoreTarget(null)}
        onConfirm={() => {
          if (restoreTarget?.snapshotJson) {
            try {
              const parsed = JSON.parse(restoreTarget.snapshotJson) as EnterpriseStoreState;
              saveEnterpriseState(parsed, true);
              setNotice({ type: 'success', text: 'Workspace restored from backup snapshot.' });
            } catch {
              setNotice({ type: 'error', text: 'Snapshot JSON could not be parsed.' });
            }
          }
          setRestoreTarget(null);
        }}
      />

      <AdminConfirmModal
        open={confirmReset}
        title="Reset Preview Workspace"
        message="Reset all CMS pages, services, CRM clients, and finance records back to clean initial defaults?"
        confirmLabel="Reset Workspace"
        danger
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          resetEnterpriseState();
          setConfirmReset(false);
          setNotice({ type: 'success', text: 'Workspace reset to initial defaults.' });
        }}
      />
    </div>
  );
}

// =========================================================================
// 7. HOSTINGER DEPLOYMENT & PHP/MYSQL SETUP
// =========================================================================
export function HostingerSetupPanel() {
  const [apiUrl, setApiUrl] = useState(getSavedApiBaseUrl());
  const [redirects, setRedirects] = useState<SeoRedirect[]>([]);
  const [redirForm, setRedirForm] = useState({ source_path: '', target_url: '', status_code: 301 as 301 | 302, notes: '' });
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [dbTest, setDbTest] = useState<DbTestResult | null>(null);
  const [testingDb, setTestingDb] = useState(false);

  const runDbTest = async () => {
    setTestingDb(true);
    try {
      setDbTest(await testDatabaseConnection());
    } catch {
      setDbTest({ ok: false, error: 'Database connectivity check failed.' });
    } finally {
      setTestingDb(false);
    }
  };

  const reloadRedirects = async () => {
    try {
      setRedirects(await listRedirects());
    } catch {
      // Ignore if backend not connected yet
    }
  };

  useEffect(() => {
    reloadRedirects();
  }, []);

  const handleAddRedirect = async () => {
    if (!redirForm.source_path.trim() || !redirForm.target_url.trim()) {
      setNotice({ type: 'error', text: 'Enter both old source path and new target path/URL.' });
      return;
    }
    try {
      await saveRedirect({ ...redirForm, is_enabled: true });
      setRedirForm({ source_path: '', target_url: '', status_code: 301, notes: '' });
      await reloadRedirects();
      setNotice({ type: 'success', text: 'SEO redirect saved to MySQL.' });
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Unable to save redirect.' });
    }
  };

  const artifacts = [
    { name: 'Complete MySQL Installer (codicature_schema.sql)', file: '/codicature_schema.sql' },
    { name: 'Migration 003 (Domains, Email, Cloud, Installments)', file: '/migrations/003_service_details_installments_and_system_settings.sql' },
    { name: 'Migration 002 (Workspace + 301 Redirects)', file: '/migrations/002_workspace_store_and_seo_redirects.sql' },
    { name: 'Initial Installer API (/api/install.php)', file: '/api/install.php' },
    { name: 'DB Connection Test API (/api/db_test.php)', file: '/api/db_test.php' },
    { name: 'Unified PHP REST API (/api/platform.php)', file: '/api/platform.php' },
  ];

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Hostinger Production Setup & SEO 301 Redirects"
        description="On codicature.com and staging.codicature.com, the app connects automatically to same-origin /api using server-side .env credentials (never exposed to the browser)."
      />
      <InlineNotice notice={notice} onDismiss={() => setNotice(null)} />

      {/* Live Database Connection Test (Zero Credentials Exposed) */}
      <div className={`${cardCls} p-5 space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#1D1D1F] flex items-center gap-2">
              <Database className="w-4 h-4 text-[#007AFF]" /> MySQL Database Connection Test
            </h3>
            <p className="text-xs text-[#6E6E73] mt-0.5">
              Validates server-side MySQL connectivity, PHP extensions, charset, timezone, and table readiness without revealing credentials.
            </p>
          </div>
          <button type="button" disabled={testingDb} onClick={runDbTest} className={btnPrimaryCls}>
            {testingDb ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            {testingDb ? 'Testing…' : 'Test Connection'}
          </button>
        </div>

        {dbTest && (
          <div className={`rounded-2xl border p-4 space-y-3 text-xs ${
            dbTest.ok && dbTest.database?.connected
              ? 'bg-[#ECFDF5] border-[#10B981]/25 text-[#065F46]'
              : 'bg-[#FEF2F2] border-[#DC2626]/20 text-[#991B1B]'
          }`}>
            <div className="flex items-center gap-2 font-bold text-sm">
              {dbTest.ok && dbTest.database?.connected ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>
                {dbTest.database?.message || dbTest.error || 'Connection not verified.'}
              </span>
            </div>

            {dbTest.database?.connected && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-current/15 font-mono text-[11px]">
                <div><span className="opacity-70 block">MySQL Version</span>{dbTest.database.server_version || '—'}</div>
                <div><span className="opacity-70 block">Charset / TZ</span>{dbTest.database.charset} · {dbTest.database.session_tz}</div>
                <div><span className="opacity-70 block">Currency</span>{dbTest.default_currency || 'INR'}</div>
                <div><span className="opacity-70 block">Tables Present</span>{dbTest.database.tables_count}</div>
              </div>
            )}

            {dbTest.requirements && (
              <div className="flex flex-wrap gap-2 pt-2 border-t border-current/15 text-[11px]">
                {[
                  ['PHP ' + dbTest.requirements.php_version, dbTest.requirements.php_version_ok],
                  ['PDO MySQL', dbTest.requirements.ext_pdo_mysql],
                  ['mbstring', dbTest.requirements.ext_mbstring],
                  ['openssl', dbTest.requirements.ext_openssl],
                  ['fileinfo', dbTest.requirements.ext_fileinfo],
                  ['uploads writable', dbTest.requirements.uploads_writable],
                  ['.env configured', dbTest.requirements.env_configured],
                ].map(([label, ok]) => (
                  <span
                    key={String(label)}
                    className={`rounded-full px-2.5 py-0.5 font-semibold border ${
                      ok ? 'bg-white/70 border-[#10B981]/30 text-[#065F46]' : 'bg-white/70 border-[#DC2626]/30 text-[#991B1B]'
                    }`}
                  >
                    {ok ? '✓' : '✕'} {label}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className={`${cardCls} p-5 space-y-3`}>
        <h3 className="text-base font-bold text-[#1D1D1F] flex items-center gap-2"><KeyRound className="w-4 h-4 text-[#007AFF]" /> API Endpoint Override</h3>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            className={`${inputCls} font-mono`}
            placeholder="/api (auto-detected on staging & production domains)"
            value={apiUrl}
            onChange={(e) => setApiUrl(e.target.value)}
          />
          <button
            type="button"
            onClick={() => {
              setSavedApiBaseUrl(apiUrl);
              setNotice({ type: 'success', text: apiUrl ? `API endpoint set to ${apiUrl}` : 'Using automatic same-origin /api detection (or local preview).' });
            }}
            className={btnPrimaryCls}
          >
            Save Endpoint
          </button>
        </div>
        <p className="text-xs text-[#6E6E73]">
          Current mode: <strong className="text-[#123B5D]">{getSavedApiBaseUrl() ? `Live MySQL API (${getSavedApiBaseUrl()})` : 'Local Preview Mode'}</strong> · Production `.sql` files are blocked from direct HTTP download by `.htaccess` for security; import `public/codicature_schema.sql` directly via phpMyAdmin or `/api/install.php`.
        </p>
      </div>

      {/* Configurable WordPress -> New App 301/302 Redirects */}
      <div className={`${cardCls} p-5 space-y-4`}>
        <div>
          <h3 className="text-base font-bold text-[#1D1D1F]">SEO 301 / 302 Redirects (WordPress URL Preservation)</h3>
          <p className="text-xs text-[#6E6E73] mt-0.5">Served at the HTTP header level by /api/redirect_handler.php before React loads.</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
          <div className="md:col-span-4">
            <label className={labelCls}>Old WordPress Path</label>
            <input className={`${inputCls} font-mono text-xs`} placeholder="/old-service-page" value={redirForm.source_path} onChange={(e) => setRedirForm({ ...redirForm, source_path: e.target.value })} />
          </div>
          <div className="md:col-span-4">
            <label className={labelCls}>New Target Path / URL</label>
            <input className={`${inputCls} font-mono text-xs`} placeholder="/services/web-design-development" value={redirForm.target_url} onChange={(e) => setRedirForm({ ...redirForm, target_url: e.target.value })} />
          </div>
          <div className="md:col-span-2">
            <label className={labelCls}>HTTP Code</label>
            <select className={`${selectCls} text-xs`} value={redirForm.status_code} onChange={(e) => setRedirForm({ ...redirForm, status_code: Number(e.target.value) as 301 | 302 })}>
              <option value={301}>301 Permanent</option>
              <option value={302}>302 Temporary</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <button type="button" onClick={handleAddRedirect} className={`${btnPrimaryCls} w-full`}>
              <Plus className="w-3.5 h-3.5" /> Add Rule
            </button>
          </div>
        </div>
        <div className="overflow-x-auto border-t border-[#1D1D1F]/8 pt-3">
          {redirects.length === 0 ? (
            <p className="text-xs text-[#6E6E73]">No custom redirects added yet. Add legacy WordPress URLs here to preserve search rankings.</p>
          ) : (
            <table className="w-full text-xs">
              <thead className="text-[#6E6E73] uppercase">
                <tr>
                  <th className="text-left py-2 pr-3">From</th>
                  <th className="text-left py-2 pr-3">To</th>
                  <th className="text-left py-2 pr-3">Code</th>
                  <th className="text-right py-2 pr-3">Hits</th>
                  <th className="text-right py-2">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D1D1F]/6">
                {redirects.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 pr-3 font-mono text-[#1D1D1F]">{r.source_path}</td>
                    <td className="py-2 pr-3 font-mono text-[#007AFF]">{r.target_url}</td>
                    <td className="py-2 pr-3 font-mono">{r.status_code}</td>
                    <td className="py-2 pr-3 text-right font-mono">{r.hit_count}</td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        className={btnIconCls}
                        onClick={async () => {
                          await deleteRedirect(r.id);
                          await reloadRedirects();
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {artifacts.map((a) => (
          <div key={a.file} className={`${cardCls} p-5 flex flex-col justify-between gap-3`}>
            <div>
              <h4 className="font-bold text-[#1D1D1F] text-sm">{a.name}</h4>
              <p className="text-xs font-mono text-[#6E6E73] mt-1">{a.file}</p>
            </div>
            <a href={a.file} download className={btnSecondaryCls}>
              <Download className="w-3.5 h-3.5" /> Download
            </a>
          </div>
        ))}
      </div>
    </div>
  );
}
