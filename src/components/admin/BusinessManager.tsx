import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Edit3,
  Trash2,
  Upload,
  Download,
  RotateCcw,
  Eye,
  CheckCircle2,
  Calendar,
  List,
  Kanban,
  FileText,
  ArrowLeft,
  CheckSquare,
  Square,
  Wrench,
} from 'lucide-react';
import {
  AmcContract,
  BillingFrequency,
  ClientSubscription,
  CrmClient,
  EnterpriseStoreState,
  ProductItem,
  ProjectRecord,
  RenewalStatus,
  SupportTicket,
  Vendor,
} from '../../types/enterprise';
import {
  computeLineItem,
  downloadCsv,
  formatINR,
  mutateEnterpriseState,
  round2,
} from '../../services/platformStore';
import { addDaysISO, diffDaysFromToday, getStateNameByCode, INDIAN_STATES, todayISO } from '../../utils/formatters';
import {
  AdminConfirmModal,
  btnAccentCls,
  btnIconCls,
  btnPrimaryCls,
  btnSecondaryCls,
  cardCls,
  EmptyState,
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

const RENEWAL_STATUSES: RenewalStatus[] = [
  'Upcoming',
  'Payment Requested',
  'Invoice Generated',
  'Awaiting Client Payment',
  'Client Payment Received',
  'Vendor Payment Pending',
  'Ready for Renewal',
  'Renewed',
  'Overdue',
  'Expired',
  'Cancelled',
  'Not Renewing',
];

function parseCsvText(text: string): { headers: string[]; rows: string[][] } {
  const lines: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        cur += '"';
        i++;
      } else inQuotes = !inQuotes;
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (cur.trim()) lines.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) lines.push(cur);
  const splitRow = (line: string) => {
    const out: string[] = [];
    let cell = '';
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (q && line[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = !q;
      } else if (ch === ',' && !q) {
        out.push(cell.trim());
        cell = '';
      } else cell += ch;
    }
    out.push(cell.trim());
    return out;
  };
  if (lines.length === 0) return { headers: [], rows: [] };
  const headers = splitRow(lines[0]);
  const rows = lines.slice(1).map(splitRow);
  return { headers, rows };
}

// =========================================================================
// 1. CLIENTS CRM + TABBED DETAIL VIEW + EXCEL/CSV IMPORT WIZARD
// =========================================================================
export function ClientsPanel({ state }: { state: EnterpriseStoreState }) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [selectedClientId, setSelectedClientId] = useState<number | null>(null);
  const [detailTab, setDetailTab] = useState<'overview' | 'contacts' | 'projects' | 'subscriptions' | 'amc' | 'invoices' | 'payments' | 'documents'>('overview');
  const [editing, setEditing] = useState<CrmClient | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [importData, setImportData] = useState<{ filename: string; headers: string[]; rows: string[][] } | null>(null);
  const [colMap, setColMap] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const selectedClient = state.clients.find((c) => c.id === selectedClientId) || null;

  const filtered = useMemo(
    () =>
      state.clients.filter(
        (c) =>
          (statusFilter === 'All' || c.status === statusFilter) &&
          `${c.organization_name} ${c.client_code} ${c.city} ${c.gstin} ${c.contacts.map((ct) => ct.name).join(' ')}`
            .toLowerCase()
            .includes(search.toLowerCase())
      ),
    [state.clients, search, statusFilter]
  );

  const openNewClient = () => {
    const nextNum = state.clients.length + 101;
    setEditing({
      id: 0,
      client_code: `CC-${nextNum}`,
      organization_name: '',
      organization_type: 'Business',
      website: '',
      billing_address: '',
      service_address: '',
      city: 'Ooty',
      state_code: '33',
      state_name: 'Tamil Nadu',
      country: 'India',
      pin_code: '',
      gstin: '',
      pan: '',
      onboarding_date: todayISO(),
      account_manager: 'Unassigned',
      status: 'Active',
      tags: [],
      notes: '',
      contacts: [{ id: uid('ct'), name: '', designation: 'Director', email: '', phone: '', whatsapp: '', isPrimary: true }],
      documents: [],
      created_at: todayISO(),
    });
  };

  const saveClient = () => {
    if (!editing || !editing.organization_name.trim()) {
      setNotice({ type: 'error', text: 'Organization name is required.' });
      return;
    }
    mutateEnterpriseState(
      (d) => {
        const clean = {
          ...editing,
          state_name: getStateNameByCode(editing.state_code),
          contacts: editing.contacts.filter((ct) => ct.name.trim() || ct.email.trim()),
        };
        if (clean.id === 0) {
          clean.id = d.clients.reduce((m, c) => Math.max(m, c.id), 0) + 1;
          d.clients.unshift(clean);
        } else {
          const idx = d.clients.findIndex((c) => c.id === clean.id);
          if (idx >= 0) d.clients[idx] = clean;
        }
      },
      {
        action: editing.id === 0 ? 'Create Client' : 'Update Client',
        module: 'CRM',
        target: editing.organization_name,
        details: `${editing.city}, ${getStateNameByCode(editing.state_code)}`,
      }
    );
    setEditing(null);
    setNotice({ type: 'success', text: 'Client record saved.' });
  };

  const handleCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseCsvText(String(reader.result || ''));
      setImportData({ filename: file.name, ...parsed });
      const autoMap: Record<string, string> = {};
      const guess = (key: string, hints: string[]) => {
        const hit = parsed.headers.find((h) => hints.some((hint) => h.toLowerCase().includes(hint)));
        if (hit) autoMap[key] = hit;
      };
      guess('organization_name', ['org', 'company', 'client', 'name']);
      guess('website_ref', ['website', 'ref', 'domain']);
      guess('city', ['city', 'location']);
      guess('contact_name', ['contact person', 'contact']);
      guess('phone', ['phone', 'mobile', 'whatsapp']);
      guess('project_cost', ['cost', 'value', 'amount']);
      guess('renewal_date', ['renewal date', 'renewal']);
      guess('status', ['status']);
      setColMap(autoMap);
    };
    reader.readAsText(file);
  };

  const commitImport = () => {
    if (!importData || !colMap.organization_name) {
      setNotice({ type: 'error', text: 'Please map at least the Organization Name column.' });
      return;
    }
    const idxOf = (colName?: string) => (colName ? importData.headers.indexOf(colName) : -1);
    const createdIds: number[] = [];
    mutateEnterpriseState(
      (d) => {
        let nextId = d.clients.reduce((m, c) => Math.max(m, c.id), 0) + 1;
        for (const row of importData.rows) {
          const orgName = row[idxOf(colMap.organization_name)]?.trim();
          if (!orgName) continue;
          const dup = d.clients.some((c) => c.organization_name.toLowerCase() === orgName.toLowerCase());
          if (dup) continue;
          const cId = nextId++;
          createdIds.push(cId);
          d.clients.unshift({
            id: cId,
            client_code: `CC-IMP-${cId}`,
            organization_name: orgName,
            organization_type: 'Imported Record',
            website: colMap.website_ref ? row[idxOf(colMap.website_ref)] || '' : '',
            billing_address: '',
            service_address: '',
            city: colMap.city ? row[idxOf(colMap.city)] || 'Ooty' : 'Ooty',
            state_code: '33',
            state_name: 'Tamil Nadu',
            country: 'India',
            pin_code: '',
            gstin: '',
            pan: '',
            onboarding_date: todayISO(),
            account_manager: 'Imported',
            status: 'Active',
            tags: ['Imported'],
            notes: `Imported from ${importData.filename}. Cost: ${colMap.project_cost ? row[idxOf(colMap.project_cost)] || '—' : '—'}`,
            website_ref: colMap.website_ref ? row[idxOf(colMap.website_ref)] || '' : '',
            contacts: [
              {
                id: uid('ct'),
                name: colMap.contact_name ? row[idxOf(colMap.contact_name)] || orgName : orgName,
                designation: 'Primary Contact',
                email: '',
                phone: colMap.phone ? row[idxOf(colMap.phone)] || '' : '',
                whatsapp: colMap.phone ? row[idxOf(colMap.phone)] || '' : '',
                isPrimary: true,
              },
            ],
            documents: [],
            created_at: todayISO(),
          });
        }
        d.importJobs.unshift({
          id: uid('imp'),
          filename: importData.filename,
          importedAt: new Date().toISOString(),
          importedBy: 'admin',
          rowsTotal: importData.rows.length,
          rowsCommitted: createdIds.length,
          clientIds: createdIds,
          rolledBack: false,
        });
      },
      {
        action: 'CSV Import',
        module: 'CRM',
        target: importData.filename,
        details: `Committed ${createdIds.length} new clients (duplicates skipped).`,
      }
    );
    setShowImport(false);
    setImportData(null);
    setNotice({ type: 'success', text: `Imported ${createdIds.length} new clients. Duplicates skipped automatically.` });
  };

  if (selectedClient) {
    const cSubs = state.subscriptions.filter((s) => s.client_id === selectedClient.id);
    const cAmc = state.amcContracts.filter((a) => a.client_id === selectedClient.id);
    const cProj = state.projects.filter((p) => p.client_id === selectedClient.id);
    const cInv = state.invoices.filter((i) => i.client_id === selectedClient.id);
    const cPay = state.payments.filter((p) => p.client_id === selectedClient.id);
    const totalBilled = cInv.reduce((s, i) => s + i.grand_total, 0);
    const totalPaid = cPay.reduce((s, p) => s + p.amount, 0);

    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={() => setSelectedClientId(null)}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#123B5D] hover:underline cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Clients
        </button>

        <div className={`${cardCls} p-6 flex flex-col md:flex-row md:items-center justify-between gap-4`}>
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-xs text-[#6E6E73]">{selectedClient.client_code}</span>
              <h2 className="text-2xl font-bold text-[#1D1D1F]">{selectedClient.organization_name}</h2>
              <StatusText status={selectedClient.status} />
            </div>
            <p className="text-sm text-[#6E6E73] mt-1">
              {selectedClient.city}, {selectedClient.state_name} · GSTIN: <span className="font-mono">{selectedClient.gstin || 'Unregistered'}</span> · Account Manager: {selectedClient.account_manager}
            </p>
          </div>
          <div className="flex gap-3">
            <div className="text-right">
              <div className="text-xs text-[#6E6E73]">Total Billed</div>
              <div className="text-lg font-bold font-mono text-[#1D1D1F]">{formatINR(totalBilled)}</div>
            </div>
            <div className="text-right pl-4 border-l border-[#1D1D1F]/10">
              <div className="text-xs text-[#6E6E73]">Received</div>
              <div className="text-lg font-bold font-mono text-[#15803D]">{formatINR(totalPaid)}</div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {(['overview', 'contacts', 'projects', 'subscriptions', 'amc', 'invoices', 'payments', 'documents'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setDetailTab(t)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold capitalize transition cursor-pointer ${
                detailTab === t ? 'bg-[#123B5D] text-white' : 'bg-white border border-[#1D1D1F]/12 text-[#1D1D1F]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className={`${cardCls} p-5`}>
          {detailTab === 'overview' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <div><span className="text-[#6E6E73]">Website:</span> <span className="font-mono">{selectedClient.website || '—'}</span></div>
              <div><span className="text-[#6E6E73]">PAN:</span> <span className="font-mono">{selectedClient.pan || '—'}</span></div>
              <div><span className="text-[#6E6E73]">Billing Address:</span> {selectedClient.billing_address || '—'}</div>
              <div><span className="text-[#6E6E73]">Onboarding Date:</span> <span className="font-mono">{selectedClient.onboarding_date}</span></div>
              <div className="md:col-span-2"><span className="text-[#6E6E73]">Notes:</span> {selectedClient.notes || '—'}</div>
            </div>
          )}
          {detailTab === 'contacts' && (
            <div className="space-y-2.5">
              {selectedClient.contacts.map((ct) => (
                <div key={ct.id} className="rounded-xl bg-[#F5F5F7]/60 p-3.5 flex flex-wrap justify-between gap-2 text-sm">
                  <div><strong>{ct.name}</strong> <span className="text-[#6E6E73]">· {ct.designation}</span></div>
                  <div className="font-mono text-xs text-[#6E6E73]">{ct.email} · {ct.phone}</div>
                </div>
              ))}
            </div>
          )}
          {detailTab === 'projects' && (
            <div className="space-y-2">{cProj.map((p) => <div key={p.id} className="flex justify-between p-3 rounded-xl bg-[#F5F5F7]/50 text-sm"><span><strong>{p.name}</strong> ({p.reference_no})</span><StatusText status={p.status} /></div>)}{cProj.length === 0 && <p className="text-sm text-[#6E6E73]">No projects linked yet.</p>}</div>
          )}
          {detailTab === 'subscriptions' && (
            <div className="space-y-2">{cSubs.map((s) => <div key={s.id} className="flex flex-wrap justify-between p-3 rounded-xl bg-[#F5F5F7]/50 text-sm"><span><strong>{s.service_name}</strong> · <span className="font-mono text-xs">{s.resource_identifier}</span></span><span className="font-mono text-xs">Expiry: {s.expiry_date} · {formatINR(s.selling_price)}</span></div>)}{cSubs.length === 0 && <p className="text-sm text-[#6E6E73]">No subscriptions linked.</p>}</div>
          )}
          {detailTab === 'amc' && (
            <div className="space-y-2">{cAmc.map((a) => <div key={a.id} className="flex justify-between p-3 rounded-xl bg-[#F5F5F7]/50 text-sm"><span><strong>{a.title}</strong> ({a.contract_number})</span><span className="font-mono text-xs">{formatINR(a.amount)} · {a.status}</span></div>)}{cAmc.length === 0 && <p className="text-sm text-[#6E6E73]">No AMC contracts.</p>}</div>
          )}
          {detailTab === 'invoices' && (
            <div className="space-y-2">{cInv.map((i) => <div key={i.id} className="flex justify-between p-3 rounded-xl bg-[#F5F5F7]/50 text-sm"><span className="font-mono">{i.invoice_number}</span><span>{formatINR(i.grand_total)} · Due: {formatINR(i.balance_due)}</span><StatusText status={i.status} /></div>)}{cInv.length === 0 && <p className="text-sm text-[#6E6E73]">No invoices issued.</p>}</div>
          )}
          {detailTab === 'payments' && (
            <div className="space-y-2">{cPay.map((p) => <div key={p.id} className="flex justify-between p-3 rounded-xl bg-[#F5F5F7]/50 text-sm"><span className="font-mono">{p.receipt_no} · {p.payment_date}</span><span className="font-bold text-[#15803D]">{formatINR(p.amount)} ({p.method})</span></div>)}{cPay.length === 0 && <p className="text-sm text-[#6E6E73]">No payments recorded.</p>}</div>
          )}
          {detailTab === 'documents' && (
            <div className="space-y-2">
              {selectedClient.documents.map((doc) => (
                <div key={doc.id} className="flex justify-between p-3 rounded-xl bg-[#F5F5F7]/50 text-sm">
                  <span>{doc.title} ({doc.category})</span>
                  <span className="font-mono text-xs text-[#6E6E73]">{doc.uploadedAt}</span>
                </div>
              ))}
              {selectedClient.documents.length === 0 && <p className="text-sm text-[#6E6E73]">No client documents attached.</p>}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div>
      <SectionHeader
        title="Clients CRM"
        description="Manage client organizations, contacts, GSTIN details, bulk Excel/CSV imports, and full account history."
        actions={
          <>
            <button
              type="button"
              onClick={() =>
                downloadCsv('codicature_client_import_template.csv', [
                  {
                    'Website Ref': 'example.com',
                    'Organization Name': 'Example Enterprises',
                    'Website Type': 'Corporate Website',
                    'Start Date': todayISO(),
                    'Completion Date': addDaysISO(30),
                    'Project Cost': 65000,
                    'Installment 1': 25000,
                    'Installment 2': 25000,
                    'Installment 3': 15000,
                    'Total Paid': 65000,
                    Balance: 0,
                    Status: 'Active',
                    'Contact Person': 'Anitha Kumar',
                    Phone: '+91 98400 00000',
                    'SEO/Digital Marketing': 'Yes',
                    'Renewal Date': addDaysISO(365),
                    'Renewal Amount': 12000,
                    'Domain/Additional Charges': 1500,
                  },
                ])
              }
              className={btnSecondaryCls}
            >
              <Download className="w-4 h-4" /> Template
            </button>
            <button type="button" onClick={() => setShowImport(true)} className={btnSecondaryCls}>
              <Upload className="w-4 h-4" /> Import CSV
            </button>
            <button type="button" onClick={openNewClient} className={btnPrimaryCls}>
              <Plus className="w-4 h-4" /> Add Client
            </button>
          </>
        }
      />
      <InlineNotice notice={notice} onDismiss={() => setNotice(null)} />

      <div className={`${cardCls} p-4 mb-5 flex flex-wrap gap-3 items-center`}>
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#6E6E73] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input className={`${inputCls} pl-10`} placeholder="Search clients, GSTIN, city..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className={`${selectCls} w-auto`} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="All">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Onboarding">Onboarding</option>
          <option value="Inactive">Inactive</option>
        </select>
      </div>

      <div className={`${cardCls} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead className="bg-[#F5F5F7]/70 text-xs font-semibold text-[#6E6E73] uppercase">
            <tr>
              <th className="text-left px-5 py-3">Client</th>
              <th className="text-left px-4 py-3">Location</th>
              <th className="text-left px-4 py-3">Primary Contact</th>
              <th className="text-left px-4 py-3">GSTIN</th>
              <th className="text-left px-4 py-3">Status</th>
              <th className="text-right px-5 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1D1D1F]/6">
            {filtered.map((c) => {
              const primary = c.contacts[0];
              return (
                <tr key={c.id} className="hover:bg-[#F5F5F7]/40">
                  <td className="px-5 py-3.5">
                    <button
                      type="button"
                      onClick={() => setSelectedClientId(c.id)}
                      className="text-left font-semibold text-[#123B5D] hover:underline cursor-pointer"
                    >
                      {c.organization_name}
                    </button>
                    <div className="text-xs font-mono text-[#6E6E73]">{c.client_code}</div>
                  </td>
                  <td className="px-4 py-3.5 text-[#6E6E73]">{c.city}, {c.state_name}</td>
                  <td className="px-4 py-3.5">
                    <div className="text-[#1D1D1F]">{primary?.name || '—'}</div>
                    <div className="text-xs text-[#6E6E73] font-mono">{primary?.phone || primary?.email || ''}</div>
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs text-[#6E6E73]">{c.gstin || 'Unregistered'}</td>
                  <td className="px-4 py-3.5"><StatusText status={c.status} /></td>
                  <td className="px-5 py-3.5 text-right whitespace-nowrap">
                    <button type="button" onClick={() => setSelectedClientId(c.id)} className={btnIconCls} title="View details">
                      <Eye className="w-4 h-4" />
                    </button>
                    <button type="button" onClick={() => setEditing(structuredClone(c))} className={btnIconCls}>
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button type="button" onClick={() => setDeleteId(c.id)} className={btnIconCls}>
                      <Trash2 className="w-4 h-4 text-[#DC2626]" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Recent Import Jobs with Rollback */}
      {state.importJobs.length > 0 && (
        <div className={`${cardCls} p-5 mt-5`}>
          <h3 className="text-sm font-bold text-[#1D1D1F] mb-3">Recent Import Jobs</h3>
          <div className="space-y-2">
            {state.importJobs.map((job) => (
              <div key={job.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F5F5F7]/60 px-4 py-2.5 text-xs">
                <div>
                  <strong className="text-[#1D1D1F]">{job.filename}</strong> · {job.rowsCommitted} / {job.rowsTotal} committed · {new Date(job.importedAt).toLocaleString('en-IN')}
                  {job.rolledBack && <span className="ml-2 text-[#B91C1C] font-semibold">Rolled Back</span>}
                </div>
                {!job.rolledBack && (
                  <button
                    type="button"
                    onClick={() =>
                      mutateEnterpriseState(
                        (d) => {
                          d.clients = d.clients.filter((c) => !job.clientIds.includes(c.id));
                          const j = d.importJobs.find((x) => x.id === job.id);
                          if (j) j.rolledBack = true;
                        },
                        { action: 'Rollback Import', module: 'CRM', target: job.filename, details: `Reverted ${job.clientIds.length} records.` }
                      )
                    }
                    className="inline-flex items-center gap-1 font-semibold text-[#DC2626] hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Rollback
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Client Edit Modal */}
      <ModalShell
        open={!!editing}
        title={editing?.id ? `Edit Client: ${editing.organization_name}` : 'Add New Client'}
        size="xl"
        onClose={() => setEditing(null)}
        footer={
          <>
            <button type="button" onClick={() => setEditing(null)} className={btnSecondaryCls}>Cancel</button>
            <button type="button" onClick={saveClient} className={btnPrimaryCls}>Save Client</button>
          </>
        }
      >
        {editing && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div><label className={labelCls}>Organization Name *</label><input className={inputCls} value={editing.organization_name} onChange={(e) => setEditing({ ...editing, organization_name: e.target.value })} /></div>
            <div><label className={labelCls}>Client Code</label><input className={`${inputCls} font-mono`} value={editing.client_code} onChange={(e) => setEditing({ ...editing, client_code: e.target.value })} /></div>
            <div><label className={labelCls}>City</label><input className={inputCls} value={editing.city} onChange={(e) => setEditing({ ...editing, city: e.target.value })} /></div>
            <div>
              <label className={labelCls}>State (for GST Place of Supply)</label>
              <select className={selectCls} value={editing.state_code} onChange={(e) => setEditing({ ...editing, state_code: e.target.value })}>
                {INDIAN_STATES.map((s) => <option key={s.code} value={s.code}>{s.code} — {s.name}</option>)}
              </select>
            </div>
            <div><label className={labelCls}>GSTIN</label><input className={`${inputCls} font-mono`} value={editing.gstin} onChange={(e) => setEditing({ ...editing, gstin: e.target.value.toUpperCase() })} /></div>
            <div><label className={labelCls}>PAN</label><input className={`${inputCls} font-mono`} value={editing.pan} onChange={(e) => setEditing({ ...editing, pan: e.target.value.toUpperCase() })} /></div>
            <div><label className={labelCls}>Primary Contact Name</label><input className={inputCls} value={editing.contacts[0]?.name || ''} onChange={(e) => setEditing({ ...editing, contacts: [{ ...(editing.contacts[0] || { id: uid('ct'), designation: 'Primary', email: '', phone: '', whatsapp: '', isPrimary: true }), name: e.target.value }] })} /></div>
            <div><label className={labelCls}>Primary Phone / WhatsApp</label><input className={inputCls} value={editing.contacts[0]?.phone || ''} onChange={(e) => setEditing({ ...editing, contacts: [{ ...(editing.contacts[0] || { id: uid('ct'), name: '', designation: 'Primary', email: '', whatsapp: '', isPrimary: true }), phone: e.target.value, whatsapp: e.target.value }] })} /></div>
            <div><label className={labelCls}>Primary Email</label><input type="email" className={inputCls} value={editing.contacts[0]?.email || ''} onChange={(e) => setEditing({ ...editing, contacts: [{ ...(editing.contacts[0] || { id: uid('ct'), name: '', designation: 'Primary', phone: '', whatsapp: '', isPrimary: true }), email: e.target.value }] })} /></div>
            <div>
              <label className={labelCls}>Status</label>
              <select className={selectCls} value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value as CrmClient['status'] })}>
                <option value="Active">Active</option>
                <option value="Onboarding">Onboarding</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
            <div className="md:col-span-2"><label className={labelCls}>Billing Address</label><input className={inputCls} value={editing.billing_address} onChange={(e) => setEditing({ ...editing, billing_address: e.target.value })} /></div>
            <div className="md:col-span-2"><label className={labelCls}>Notes</label><textarea rows={2} className={textareaCls} value={editing.notes} onChange={(e) => setEditing({ ...editing, notes: e.target.value })} /></div>
          </div>
        )}
      </ModalShell>

      {/* CSV Import Wizard Modal */}
      <ModalShell
        open={showImport}
        title="Excel / CSV Client Import Wizard"
        subtitle="Export Excel sheets as CSV, map columns, preview rows, and confirm before committing."
        size="xl"
        onClose={() => {
          setShowImport(false);
          setImportData(null);
        }}
        footer={
          importData ? (
            <>
              <button type="button" onClick={() => setImportData(null)} className={btnSecondaryCls}>Choose Another File</button>
              <button type="button" onClick={commitImport} className={btnPrimaryCls}>Confirm & Import {importData.rows.length} Rows</button>
            </>
          ) : undefined
        }
      >
        {!importData ? (
          <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#1D1D1F]/20 bg-[#F5F5F7]/50 p-10 cursor-pointer hover:border-[#007AFF] transition">
            <Upload className="w-8 h-8 text-[#007AFF] mb-3" />
            <span className="text-sm font-semibold text-[#1D1D1F]">Click to select CSV file</span>
            <span className="text-xs text-[#6E6E73] mt-1">Duplicates by Organization Name are automatically skipped</span>
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={handleCsvUpload} />
          </label>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { key: 'organization_name', label: 'Organization Name *' },
                { key: 'website_ref', label: 'Website Reference' },
                { key: 'contact_name', label: 'Contact Person' },
                { key: 'phone', label: 'Phone / WhatsApp' },
                { key: 'city', label: 'City / Location' },
                { key: 'project_cost', label: 'Project Cost' },
              ].map((f) => (
                <div key={f.key}>
                  <label className={labelCls}>{f.label}</label>
                  <select className={selectCls} value={colMap[f.key] || ''} onChange={(e) => setColMap({ ...colMap, [f.key]: e.target.value })}>
                    <option value="">— Skip —</option>
                    {importData.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                  </select>
                </div>
              ))}
            </div>
            <div className="rounded-xl border border-[#1D1D1F]/10 overflow-x-auto max-h-56">
              <table className="w-full text-xs">
                <thead className="bg-[#F5F5F7]">
                  <tr>{importData.headers.slice(0, 6).map((h) => <th key={h} className="text-left px-3 py-2">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-[#1D1D1F]/6">
                  {importData.rows.slice(0, 5).map((r, ri) => (
                    <tr key={ri}>{r.slice(0, 6).map((c, ci) => <td key={ci} className="px-3 py-2">{c}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </ModalShell>

      <AdminConfirmModal
        open={deleteId !== null}
        title="Delete Client"
        message="Remove this client from the CRM directory?"
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleteId(null)}
        onConfirm={() => {
          mutateEnterpriseState((d) => {
            d.clients = d.clients.filter((c) => c.id !== deleteId);
          });
          setDeleteId(null);
        }}
      />
    </div>
  );
}

// =========================================================================
// 2. VENDORS
// =========================================================================
export function VendorsPanel({ state }: { state: EnterpriseStoreState }) {
  const [editing, setEditing] = useState<Vendor | null>(null);
  return (
    <div>
      <SectionHeader
        title="Vendors & Providers"
        description="Track cloud, licensing, hosting, domain, and hardware suppliers."
        actions={
          <button
            type="button"
            onClick={() =>
              setEditing({
                id: 0,
                name: '',
                category: 'Cloud',
                website: '',
                support_contact: '',
                account_reference: '',
                currency: 'INR',
                payment_terms: 'Prepaid',
                tax_info: '',
                notes: '',
                status: 'Active',
              })
            }
            className={btnPrimaryCls}
          >
            <Plus className="w-4 h-4" /> Add Vendor
          </button>
        }
      />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {state.vendors.map((v) => (
          <div key={v.id} className={`${cardCls} p-5 flex flex-col justify-between gap-3`}>
            <div>
              <div className="flex items-start justify-between">
                <div>
                  <h4 className="font-bold text-[#1D1D1F]">{v.name}</h4>
                  <p className="text-xs text-[#6E6E73]">{v.category} · {v.currency} · {v.payment_terms}</p>
                </div>
                <StatusText status={v.status} />
              </div>
              <p className="text-xs font-mono text-[#6E6E73] mt-3">{v.support_contact || v.website}</p>
              <p className="text-xs text-[#1D1D1F]/75 mt-1">{v.notes}</p>
            </div>
            <div className="flex justify-end gap-1 pt-2 border-t border-[#1D1D1F]/6">
              <button type="button" onClick={() => setEditing(structuredClone(v))} className={btnIconCls}><Edit3 className="w-4 h-4" /></button>
              <button type="button" onClick={() => mutateEnterpriseState((d) => { d.vendors = d.vendors.filter((x) => x.id !== v.id); })} className={btnIconCls}><Trash2 className="w-4 h-4 text-[#DC2626]" /></button>
            </div>
          </div>
        ))}
      </div>
      <ModalShell
        open={!!editing}
        title={editing?.id ? 'Edit Vendor' : 'Add Vendor'}
        onClose={() => setEditing(null)}
        footer={
          <>
            <button type="button" onClick={() => setEditing(null)} className={btnSecondaryCls}>Cancel</button>
            <button
              type="button"
              onClick={() => {
                if (!editing || !editing.name.trim()) return;
                mutateEnterpriseState((d) => {
                  if (editing.id === 0) {
                    const nextId = d.vendors.reduce((m, x) => Math.max(m, x.id), 0) + 1;
                    d.vendors.push({ ...editing, id: nextId });
                  } else {
                    const idx = d.vendors.findIndex((x) => x.id === editing.id);
                    if (idx >= 0) d.vendors[idx] = editing;
                  }
                });
                setEditing(null);
              }}
              className={btnPrimaryCls}
            >
              Save Vendor
            </button>
          </>
        }
      >
        {editing && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div><label className={labelCls}>Vendor Name</label><input className={inputCls} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></div>
            <div><label className={labelCls}>Category</label><input className={inputCls} value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value })} /></div>
            <div><label className={labelCls}>Currency</label><select className={selectCls} value={editing.currency} onChange={(e) => setEditing({ ...editing, currency: e.target.value as Vendor['currency'] })}><option value="INR">INR</option><option value="USD">USD</option><option value="EUR">EUR</option></select></div>
            <div><label className={labelCls}>Payment Terms</label><input className={inputCls} value={editing.payment_terms} onChange={(e) => setEditing({ ...editing, payment_terms: e.target.value })} /></div>
            <div><label className={labelCls}>Support Contact</label><input className={inputCls} value={editing.support_contact} onChange={(e) => setEditing({ ...editing, support_contact: e.target.value })} /></div>
            <div><label className={labelCls}>Account Reference</label><input className={inputCls} value={editing.account_reference} onChange={(e) => setEditing({ ...editing, account_reference: e.target.value })} /></div>
            <div className="md:col-span-2"><label className={labelCls}>Notes</label><textarea rows={2} className={textareaCls} value={editing.notes} onChange={(e) => setEditing({ ...editing, notes: e.target.value })} /></div>
          </div>
        )}
      </ModalShell>
    </div>
  );
}

// =========================================================================
// 3. PRODUCT & SERVICE CATALOG
// =========================================================================
export function ProductsPanel({ state }: { state: EnterpriseStoreState }) {
  const [editing, setEditing] = useState<ProductItem | null>(null);
  return (
    <div>
      <SectionHeader
        title="Products & Pricing Catalog"
        description="Changing default catalog prices never mutates historical issued invoices."
        actions={
          <button
            type="button"
            onClick={() =>
              setEditing({
                id: 0,
                sku: `CC-SKU-${state.products.length + 1}`,
                name: '',
                vendor_id: state.vendors[0]?.id || null,
                category: 'Cloud',
                description: '',
                vendor_cost: 0,
                selling_price: 0,
                default_amc_fee: 0,
                billing_frequency: 'Annually',
                currency: 'INR',
                tax_rate: 18,
                sac_hsn: '998315',
                is_active: true,
              })
            }
            className={btnPrimaryCls}
          >
            <Plus className="w-4 h-4" /> Add Product
          </button>
        }
      />
      <div className={`${cardCls} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead className="bg-[#F5F5F7]/70 text-xs font-semibold text-[#6E6E73] uppercase">
            <tr>
              <th className="text-left px-5 py-3">SKU / Product</th>
              <th className="text-left px-4 py-3">Category</th>
              <th className="text-right px-4 py-3">Vendor Cost</th>
              <th className="text-right px-4 py-3">Selling Price</th>
              <th className="text-right px-4 py-3">Default AMC</th>
              <th className="text-left px-4 py-3">Cycle</th>
              <th className="text-right px-5 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1D1D1F]/6">
            {state.products.map((p) => (
              <tr key={p.id}>
                <td className="px-5 py-3">
                  <div className="font-semibold text-[#1D1D1F]">{p.name}</div>
                  <div className="text-xs font-mono text-[#6E6E73]">{p.sku} · SAC {p.sac_hsn}</div>
                </td>
                <td className="px-4 py-3 text-[#6E6E73]">{p.category}</td>
                <td className="px-4 py-3 text-right font-mono">{p.currency === 'USD' ? `$${p.vendor_cost}` : formatINR(p.vendor_cost)}</td>
                <td className="px-4 py-3 text-right font-mono font-semibold text-[#123B5D]">{formatINR(p.selling_price)}</td>
                <td className="px-4 py-3 text-right font-mono">{formatINR(p.default_amc_fee)}</td>
                <td className="px-4 py-3 text-xs text-[#6E6E73]">{p.billing_frequency}</td>
                <td className="px-5 py-3 text-right">
                  <button type="button" onClick={() => setEditing(structuredClone(p))} className={btnIconCls}><Edit3 className="w-4 h-4" /></button>
                  <button type="button" onClick={() => mutateEnterpriseState((d) => { d.products = d.products.filter((x) => x.id !== p.id); })} className={btnIconCls}><Trash2 className="w-4 h-4 text-[#DC2626]" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ModalShell
        open={!!editing}
        title={editing?.id ? 'Edit Product' : 'Add Product'}
        onClose={() => setEditing(null)}
        footer={
          <>
            <button type="button" onClick={() => setEditing(null)} className={btnSecondaryCls}>Cancel</button>
            <button
              type="button"
              onClick={() => {
                if (!editing || !editing.name.trim()) return;
                mutateEnterpriseState((d) => {
                  if (editing.id === 0) {
                    const nextId = d.products.reduce((m, x) => Math.max(m, x.id), 0) + 1;
                    d.products.push({ ...editing, id: nextId });
                  } else {
                    const idx = d.products.findIndex((x) => x.id === editing.id);
                    if (idx >= 0) d.products[idx] = editing;
                  }
                });
                setEditing(null);
              }}
              className={btnPrimaryCls}
            >
              Save Product
            </button>
          </>
        }
      >
        {editing && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div><label className={labelCls}>Name</label><input className={inputCls} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></div>
            <div><label className={labelCls}>SKU</label><input className={`${inputCls} font-mono`} value={editing.sku} onChange={(e) => setEditing({ ...editing, sku: e.target.value })} /></div>
            <div><label className={labelCls}>Vendor Cost</label><input type="number" className={inputCls} value={editing.vendor_cost} onChange={(e) => setEditing({ ...editing, vendor_cost: Number(e.target.value) })} /></div>
            <div><label className={labelCls}>Selling Price (INR)</label><input type="number" className={inputCls} value={editing.selling_price} onChange={(e) => setEditing({ ...editing, selling_price: Number(e.target.value) })} /></div>
            <div><label className={labelCls}>Default AMC Fee</label><input type="number" className={inputCls} value={editing.default_amc_fee} onChange={(e) => setEditing({ ...editing, default_amc_fee: Number(e.target.value) })} /></div>
            <div>
              <label className={labelCls}>Billing Frequency</label>
              <select className={selectCls} value={editing.billing_frequency} onChange={(e) => setEditing({ ...editing, billing_frequency: e.target.value as BillingFrequency })}>
                <option value="One-time">One-time</option><option value="Monthly">Monthly</option><option value="Quarterly">Quarterly</option><option value="Half-yearly">Half-yearly</option><option value="Annually">Annually</option><option value="Biennially">Biennially</option>
              </select>
            </div>
            <div><label className={labelCls}>GST Rate (%)</label><input type="number" className={inputCls} value={editing.tax_rate} onChange={(e) => setEditing({ ...editing, tax_rate: Number(e.target.value) })} /></div>
            <div><label className={labelCls}>SAC / HSN</label><input className={`${inputCls} font-mono`} value={editing.sac_hsn} onChange={(e) => setEditing({ ...editing, sac_hsn: e.target.value })} /></div>
          </div>
        )}
      </ModalShell>
    </div>
  );
}

// =========================================================================
// 4. CLIENT SUBSCRIPTIONS (5 INDEPENDENT DATES + USD/FX + AWS USAGE-BASED)
// =========================================================================
export function SubscriptionsPanel({ state }: { state: EnterpriseStoreState }) {
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<ClientSubscription | null>(null);
  const clientName = (id: number) => state.clients.find((c) => c.id === id)?.organization_name || 'Unknown';

  const filtered = state.subscriptions.filter((s) =>
    `${s.service_name} ${s.resource_identifier} ${clientName(s.client_id)}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div>
      <SectionHeader
        title="Client Services & Subscriptions"
        description="Independent tracking for vendor renewal, service expiry, client billing, payment due, and AMC dates."
        actions={
          <button
            type="button"
            onClick={() =>
              setEditing({
                id: 0,
                reference: `SUB-${new Date().getFullYear()}-${state.subscriptions.length + 101}`,
                client_id: state.clients[0]?.id || 1,
                vendor_id: state.vendors[0]?.id || null,
                product_id: null,
                service_name: '',
                resource_identifier: '',
                purchase_date: todayISO(),
                activation_date: todayISO(),
                expiry_date: addDaysISO(365),
                vendor_renewal_date: addDaysISO(358),
                client_billing_date: addDaysISO(335),
                client_due_date: addDaysISO(350),
                amc_billing_date: addDaysISO(335),
                vendor_cost: 0,
                vendor_currency: 'INR',
                exchange_rate: 1,
                selling_price: 0,
                amc_fee: 0,
                discount: 0,
                tax_rate: 18,
                quantity: 1,
                licenses: 1,
                billing_frequency: 'Annually',
                usage_based: false,
                auto_renew: false,
                staff_owner: 'Ops Lead',
                last_renewal_date: null,
                next_renewal_date: addDaysISO(365),
                client_payment_status: 'Pending',
                vendor_payment_status: 'Pending',
                renewal_status: 'Upcoming',
                notes: '',
                history: [],
              })
            }
            className={btnPrimaryCls}
          >
            <Plus className="w-4 h-4" /> Add Subscription
          </button>
        }
      />

      <div className={`${cardCls} p-4 mb-5`}>
        <div className="relative max-w-sm">
          <Search className="w-4 h-4 text-[#6E6E73] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input className={`${inputCls} pl-10`} placeholder="Search client, service, domain..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <div className={`${cardCls} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead className="bg-[#F5F5F7]/70 text-xs font-semibold text-[#6E6E73] uppercase">
            <tr>
              <th className="text-left px-5 py-3">Client & Service</th>
              <th className="text-left px-4 py-3">Vendor / Expiry</th>
              <th className="text-left px-4 py-3">Client Billing / Due</th>
              <th className="text-right px-4 py-3">Margin (INR)</th>
              <th className="text-left px-4 py-3">Renewal Status</th>
              <th className="text-right px-5 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1D1D1F]/6">
            {filtered.map((s) => {
              const vendorInr = s.vendor_cost * (s.vendor_currency === 'USD' ? s.exchange_rate : 1);
              const margin = s.selling_price + s.amc_fee - s.discount - vendorInr;
              return (
                <tr key={s.id} className="hover:bg-[#F5F5F7]/40">
                  <td className="px-5 py-3.5">
                    <div className="font-semibold text-[#1D1D1F]">{s.service_name}</div>
                    <div className="text-xs text-[#6E6E73]">{clientName(s.client_id)} · <span className="font-mono">{s.resource_identifier}</span></div>
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs text-[#6E6E73]">
                    <div>V: {s.vendor_renewal_date}</div>
                    <div>E: {s.expiry_date}</div>
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs text-[#6E6E73]">
                    <div>Bill: {s.client_billing_date}</div>
                    <div>Due: {s.client_due_date}</div>
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono">
                    <div className="font-semibold text-[#123B5D]">{formatINR(s.selling_price + s.amc_fee)}</div>
                    <div className={`text-[11px] ${margin >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>Profit: {formatINR(margin)}</div>
                  </td>
                  <td className="px-4 py-3.5"><StatusText status={s.renewal_status} /></td>
                  <td className="px-5 py-3.5 text-right whitespace-nowrap">
                    <button type="button" onClick={() => setEditing(structuredClone(s))} className={btnIconCls}><Edit3 className="w-4 h-4" /></button>
                    <button type="button" onClick={() => mutateEnterpriseState((d) => { d.subscriptions = d.subscriptions.filter((x) => x.id !== s.id); })} className={btnIconCls}><Trash2 className="w-4 h-4 text-[#DC2626]" /></button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ModalShell
        open={!!editing}
        title={editing?.id ? 'Edit Subscription' : 'New Client Subscription'}
        size="xl"
        onClose={() => setEditing(null)}
        footer={
          <>
            <button type="button" onClick={() => setEditing(null)} className={btnSecondaryCls}>Cancel</button>
            <button
              type="button"
              onClick={() => {
                if (!editing || !editing.service_name.trim()) return;
                mutateEnterpriseState((d) => {
                  if (editing.id === 0) {
                    const nextId = d.subscriptions.reduce((m, x) => Math.max(m, x.id), 0) + 1;
                    d.subscriptions.unshift({ ...editing, id: nextId });
                  } else {
                    const idx = d.subscriptions.findIndex((x) => x.id === editing.id);
                    if (idx >= 0) d.subscriptions[idx] = editing;
                  }
                });
                setEditing(null);
              }}
              className={btnPrimaryCls}
            >
              Save Subscription
            </button>
          </>
        }
      >
        {editing && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2"><label className={labelCls}>Service Name</label><input className={inputCls} value={editing.service_name} onChange={(e) => setEditing({ ...editing, service_name: e.target.value })} /></div>
            <div><label className={labelCls}>Client</label><select className={selectCls} value={editing.client_id} onChange={(e) => setEditing({ ...editing, client_id: Number(e.target.value) })}>{state.clients.map((c) => <option key={c.id} value={c.id}>{c.organization_name}</option>)}</select></div>
            <div><label className={labelCls}>Resource / Domain / Tenant</label><input className={`${inputCls} font-mono`} value={editing.resource_identifier} onChange={(e) => setEditing({ ...editing, resource_identifier: e.target.value })} /></div>
            <div><label className={labelCls}>Vendor</label><select className={selectCls} value={editing.vendor_id || ''} onChange={(e) => setEditing({ ...editing, vendor_id: Number(e.target.value) || null })}><option value="">Internal</option>{state.vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></div>
            <div><label className={labelCls}>Frequency</label><select className={selectCls} value={editing.billing_frequency} onChange={(e) => setEditing({ ...editing, billing_frequency: e.target.value as BillingFrequency })}><option value="Monthly">Monthly</option><option value="Quarterly">Quarterly</option><option value="Annually">Annually</option><option value="Biennially">Biennially</option></select></div>
            <div><label className={labelCls}>Vendor Renewal Date</label><input type="date" className={inputCls} value={editing.vendor_renewal_date} onChange={(e) => setEditing({ ...editing, vendor_renewal_date: e.target.value })} /></div>
            <div><label className={labelCls}>Service Expiry Date</label><input type="date" className={inputCls} value={editing.expiry_date} onChange={(e) => setEditing({ ...editing, expiry_date: e.target.value, next_renewal_date: e.target.value })} /></div>
            <div><label className={labelCls}>Client Billing Date</label><input type="date" className={inputCls} value={editing.client_billing_date} onChange={(e) => setEditing({ ...editing, client_billing_date: e.target.value })} /></div>
            <div><label className={labelCls}>Client Due Date</label><input type="date" className={inputCls} value={editing.client_due_date} onChange={(e) => setEditing({ ...editing, client_due_date: e.target.value })} /></div>
            <div><label className={labelCls}>AMC Billing Date</label><input type="date" className={inputCls} value={editing.amc_billing_date} onChange={(e) => setEditing({ ...editing, amc_billing_date: e.target.value })} /></div>
            <div><label className={labelCls}>Renewal Status</label><select className={selectCls} value={editing.renewal_status} onChange={(e) => setEditing({ ...editing, renewal_status: e.target.value as RenewalStatus })}>{RENEWAL_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}</select></div>
            <div><label className={labelCls}>Vendor Cost</label><input type="number" className={inputCls} value={editing.vendor_cost} onChange={(e) => setEditing({ ...editing, vendor_cost: Number(e.target.value) })} /></div>
            <div><label className={labelCls}>Vendor Currency</label><select className={selectCls} value={editing.vendor_currency} onChange={(e) => setEditing({ ...editing, vendor_currency: e.target.value as 'INR' | 'USD' })}><option value="INR">INR</option><option value="USD">USD</option></select></div>
            <div><label className={labelCls}>FX Rate (→ INR)</label><input type="number" step="0.01" className={inputCls} value={editing.exchange_rate} onChange={(e) => setEditing({ ...editing, exchange_rate: Number(e.target.value) })} /></div>
            <div><label className={labelCls}>Selling Price (INR)</label><input type="number" className={inputCls} value={editing.selling_price} onChange={(e) => setEditing({ ...editing, selling_price: Number(e.target.value) })} /></div>
            <div><label className={labelCls}>AMC / Mgmt Fee (INR)</label><input type="number" className={inputCls} value={editing.amc_fee} onChange={(e) => setEditing({ ...editing, amc_fee: Number(e.target.value) })} /></div>
            <div><label className={labelCls}>Licenses / Qty</label><input type="number" className={inputCls} value={editing.licenses} onChange={(e) => setEditing({ ...editing, licenses: Number(e.target.value) })} /></div>
            <div className="md:col-span-3 flex flex-wrap gap-6 pt-1">
              <label className="flex items-center gap-2 text-sm cursor-pointer"><input type="checkbox" checked={editing.usage_based} onChange={(e) => setEditing({ ...editing, usage_based: e.target.checked })} /> Usage-based monthly billing (e.g., AWS)</label>
              <label className="flex items-center gap-2 text-sm cursor-pointer"><input type="checkbox" checked={editing.auto_renew} onChange={(e) => setEditing({ ...editing, auto_renew: e.target.checked })} /> Auto-renew flag (reminder only)</label>
            </div>
          </div>
        )}
      </ModalShell>
    </div>
  );
}

// =========================================================================
// 5. RENEWALS CENTER (LIST / CALENDAR / KANBAN + SEPARATE VENDOR CONFIRMATION)
// =========================================================================
export function RenewalsPanel({ state }: { state: EnterpriseStoreState }) {
  const [view, setView] = useState<'list' | 'calendar' | 'kanban'>('list');
  const [confirmRenewSub, setConfirmRenewSub] = useState<ClientSubscription | null>(null);
  const [vendorReceipt, setVendorReceipt] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const clientName = (id: number) => state.clients.find((c) => c.id === id)?.organization_name || 'Unknown';

  const generateRenewalInvoice = (sub: ClientSubscription) => {
    const client = state.clients.find((c) => c.id === sub.client_id);
    if (!client) return;
    const isIntra = client.state_code === state.company.stateCode;
    const baseAmt = Math.max(0, sub.selling_price - sub.discount);
    const items = [
      computeLineItem(1, baseAmt, 0, sub.tax_rate, true, false),
      ...(sub.amc_fee > 0 ? [computeLineItem(1, sub.amc_fee, 0, sub.tax_rate, true, false)] : []),
    ];
    const subtotal = round2(items.reduce((s, x) => s + x.taxable_amount, 0));
    const taxTotal = round2(items.reduce((s, x) => s + x.tax_amount, 0));
    const grand = round2(subtotal + taxTotal);
    mutateEnterpriseState(
      (d) => {
        const nextId = d.invoices.reduce((m, i) => Math.max(m, i.id), 0) + 1;
        const invNo = `${d.company.invoicePrefix}/RNW/${String(nextId + 100)}`;
        d.invoices.unshift({
          id: nextId,
          invoice_number: invNo,
          document_type: 'Renewal Invoice',
          client_id: client.id,
          client_name: client.organization_name,
          client_gstin: client.gstin,
          client_address: client.billing_address,
          client_state_code: client.state_code,
          client_state_name: client.state_name,
          issue_date: todayISO(),
          due_date: sub.client_due_date || addDaysISO(15),
          is_gst: true,
          tax_inclusive: false,
          tax_type: isIntra ? 'INTRA_STATE' : 'INTER_STATE',
          management_fee: 0,
          amc_fee: sub.amc_fee,
          items: [
            {
              id: uid('li'),
              description: `${sub.service_name} Renewal (${sub.resource_identifier})`,
              sac_hsn: '998315',
              quantity: 1,
              unit_rate: baseAmt,
              discount: 0,
              tax_rate: sub.tax_rate,
              ...items[0],
            },
            ...(sub.amc_fee > 0
              ? [
                  {
                    id: uid('li'),
                    description: `Annual Management / AMC Support`,
                    sac_hsn: '998316',
                    quantity: 1,
                    unit_rate: sub.amc_fee,
                    discount: 0,
                    tax_rate: sub.tax_rate,
                    ...items[1],
                  },
                ]
              : []),
          ],
          subtotal,
          cgst_amount: isIntra ? round2(taxTotal / 2) : 0,
          sgst_amount: isIntra ? round2(taxTotal / 2) : 0,
          igst_amount: isIntra ? 0 : taxTotal,
          tax_total: taxTotal,
          rounding: 0,
          grand_total: grand,
          amount_paid: 0,
          balance_due: grand,
          status: 'Draft',
          template_id: d.company.activeTemplateId,
          bank_account_id: d.company.bankAccounts.find((b) => b.isDefault)?.id || d.company.bankAccounts[0]?.id || '',
          notes: `Generated from renewal ${sub.reference}. Note: invoice payment does not auto-renew vendor service.`,
          terms: d.company.invoiceTerms,
          subscription_id: sub.id,
          locked: false,
          created_at: todayISO(),
        });
        const target = d.subscriptions.find((x) => x.id === sub.id);
        if (target) target.renewal_status = 'Invoice Generated';
      },
      { action: 'Generate Renewal Invoice', module: 'Renewals', target: sub.reference, details: `${formatINR(grand)}` }
    );
    setNotice({ type: 'success', text: `Renewal invoice generated for ${sub.service_name}. Confirm vendor renewal separately after paying the vendor.` });
  };

  const completeVendorRenewal = () => {
    if (!confirmRenewSub) return;
    const days =
      confirmRenewSub.billing_frequency === 'Monthly'
        ? 30
        : confirmRenewSub.billing_frequency === 'Quarterly'
          ? 90
          : confirmRenewSub.billing_frequency === 'Biennially'
            ? 730
            : 365;
    mutateEnterpriseState(
      (d) => {
        const target = d.subscriptions.find((s) => s.id === confirmRenewSub.id);
        if (!target) return;
        target.history.unshift({
          id: uid('rh'),
          cycleDate: target.expiry_date,
          vendorCost: target.vendor_cost,
          clientAmount: target.selling_price,
          amcFee: target.amc_fee,
          vendorPaidAt: todayISO(),
          vendorReceiptRef: vendorReceipt || 'Manual confirmation',
          confirmedBy: 'admin',
          notes: 'Completed vendor renewal cycle verified separately.',
        });
        target.last_renewal_date = todayISO();
        target.expiry_date = addDaysISO(days, target.expiry_date);
        target.vendor_renewal_date = addDaysISO(days - 7, target.expiry_date);
        target.next_renewal_date = target.expiry_date;
        target.vendor_payment_status = 'Paid';
        target.renewal_status = 'Renewed';
      },
      { action: 'Confirm Vendor Renewal', module: 'Renewals', target: confirmRenewSub.reference, details: `Extended by ${days} days.` }
    );
    setConfirmRenewSub(null);
    setVendorReceipt('');
    setNotice({ type: 'success', text: 'Vendor renewal confirmed and previous cycle archived in history.' });
  };

  const byMonth = useMemo(() => {
    const groups: Record<string, ClientSubscription[]> = {};
    state.subscriptions.forEach((s) => {
      const m = (s.expiry_date || '').slice(0, 7) || 'Unscheduled';
      if (!groups[m]) groups[m] = [];
      groups[m].push(s);
    });
    return Object.entries(groups).sort(([a], [b]) => a.localeCompare(b));
  }, [state.subscriptions]);

  const kanbanCols: RenewalStatus[] = [
    'Upcoming',
    'Invoice Generated',
    'Client Payment Received',
    'Ready for Renewal',
    'Renewed',
    'Overdue',
  ];

  return (
    <div>
      <SectionHeader
        title="Renewals Center"
        description="Client payment receipt never automatically marks a vendor renewal complete. Confirm vendor renewals explicitly."
        actions={
          <div className="flex items-center rounded-full border border-[#1D1D1F]/12 bg-white p-1">
            {([['list', List], ['calendar', Calendar], ['kanban', Kanban]] as const).map(([v, Icon]) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold capitalize transition cursor-pointer ${
                  view === v ? 'bg-[#123B5D] text-white' : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {v}
              </button>
            ))}
          </div>
        }
      />
      <InlineNotice notice={notice} onDismiss={() => setNotice(null)} />

      {view === 'list' && (
        <div className={`${cardCls} overflow-x-auto`}>
          <table className="w-full text-sm">
            <thead className="bg-[#F5F5F7]/70 text-xs font-semibold text-[#6E6E73] uppercase">
              <tr>
                <th className="text-left px-5 py-3">Service / Client</th>
                <th className="text-left px-4 py-3">Expiry</th>
                <th className="text-left px-4 py-3">Client Pay</th>
                <th className="text-left px-4 py-3">Vendor Pay</th>
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-right px-5 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1D1D1F]/6">
              {state.subscriptions.map((s) => {
                const daysLeft = diffDaysFromToday(s.expiry_date);
                return (
                  <tr key={s.id} className="hover:bg-[#F5F5F7]/40">
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-[#1D1D1F]">{s.service_name}</div>
                      <div className="text-xs text-[#6E6E73]">{clientName(s.client_id)} · {s.resource_identifier}</div>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs">
                      <div>{s.expiry_date}</div>
                      <div className={daysLeft < 0 ? 'text-[#B91C1C]' : daysLeft <= 15 ? 'text-[#B45309]' : 'text-[#6E6E73]'}>
                        {daysLeft < 0 ? `${Math.abs(daysLeft)}d overdue` : `${daysLeft}d left`}
                      </div>
                    </td>
                    <td className="px-4 py-3.5"><StatusText status={s.client_payment_status} /></td>
                    <td className="px-4 py-3.5"><StatusText status={s.vendor_payment_status} /></td>
                    <td className="px-4 py-3.5">
                      <select
                        className={`${selectCls} w-auto py-1 text-xs`}
                        value={s.renewal_status}
                        onChange={(e) =>
                          mutateEnterpriseState((d) => {
                            const t = d.subscriptions.find((x) => x.id === s.id);
                            if (t) t.renewal_status = e.target.value as RenewalStatus;
                          })
                        }
                      >
                        {RENEWAL_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                      </select>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex gap-1.5">
                        <button type="button" onClick={() => generateRenewalInvoice(s)} className={btnSecondaryCls}>
                          <FileText className="w-3.5 h-3.5" /> Invoice
                        </button>
                        <button type="button" onClick={() => setConfirmRenewSub(s)} className={btnAccentCls}>
                          <CheckCircle2 className="w-3.5 h-3.5" /> Confirm Vendor Renewal
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {view === 'calendar' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {byMonth.map(([month, subs]) => (
            <div key={month} className={`${cardCls} p-5`}>
              <h4 className="font-mono text-sm font-bold text-[#123B5D] mb-3">{month} ({subs.length})</h4>
              <div className="space-y-2">
                {subs.map((s) => (
                  <div key={s.id} className="rounded-xl bg-[#F5F5F7]/70 p-3 text-xs">
                    <div className="font-semibold text-[#1D1D1F]">{s.service_name}</div>
                    <div className="text-[#6E6E73]">{clientName(s.client_id)} · {s.expiry_date}</div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {view === 'kanban' && (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {kanbanCols.map((col) => {
            const colSubs = state.subscriptions.filter((s) => s.renewal_status === col);
            return (
              <div key={col} className="w-72 shrink-0 rounded-2xl bg-[#F5F5F7]/80 border border-[#1D1D1F]/8 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <h4 className="text-xs font-bold text-[#1D1D1F]">{col}</h4>
                  <span className="text-xs font-mono text-[#6E6E73]">{colSubs.length}</span>
                </div>
                {colSubs.map((s) => (
                  <div key={s.id} className="rounded-xl bg-white border border-[#1D1D1F]/8 p-3 space-y-1.5">
                    <div className="text-sm font-semibold text-[#1D1D1F]">{s.service_name}</div>
                    <div className="text-xs text-[#6E6E73]">{clientName(s.client_id)}</div>
                    <div className="flex items-center justify-between text-xs font-mono text-[#123B5D] pt-1">
                      <span>{s.expiry_date}</span>
                      <span>{formatINR(s.selling_price + s.amc_fee)}</span>
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}

      <ModalShell
        open={!!confirmRenewSub}
        title="Confirm Completed Vendor Renewal"
        subtitle={confirmRenewSub ? `${confirmRenewSub.service_name} · ${clientName(confirmRenewSub.client_id)}` : ''}
        size="md"
        onClose={() => setConfirmRenewSub(null)}
        footer={
          <>
            <button type="button" onClick={() => setConfirmRenewSub(null)} className={btnSecondaryCls}>Cancel</button>
            <button type="button" onClick={completeVendorRenewal} className={btnPrimaryCls}>Confirm Renewal Complete</button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-[#1D1D1F]/80">
            This archives the current cycle into renewal history, marks vendor payment as paid, and extends expiry & vendor renewal dates for the next billing cycle.
          </p>
          <div>
            <label className={labelCls}>Vendor Receipt / Transaction Reference</label>
            <input className={`${inputCls} font-mono`} value={vendorReceipt} onChange={(e) => setVendorReceipt(e.target.value)} placeholder="e.g., AWS-INV-2025-8821" />
          </div>
        </div>
      </ModalShell>
    </div>
  );
}

// =========================================================================
// 6. AMC CONTRACTS
// =========================================================================
export function AmcPanel({ state }: { state: EnterpriseStoreState }) {
  const [editing, setEditing] = useState<AmcContract | null>(null);
  const [visitDraft, setVisitDraft] = useState<Record<number, string>>({});
  const clientName = (id: number) => state.clients.find((c) => c.id === id)?.organization_name || 'Unknown';

  return (
    <div>
      <SectionHeader
        title="AMC Contracts"
        description="Track Website, Network, Server, Cloud, and General IT annual maintenance contracts and visit logs."
        actions={
          <button
            type="button"
            onClick={() =>
              setEditing({
                id: 0,
                contract_number: `AMC-${new Date().getFullYear()}-${state.amcContracts.length + 11}`,
                client_id: state.clients[0]?.id || 1,
                title: '',
                contract_type: 'General IT AMC',
                start_date: todayISO(),
                end_date: addDaysISO(365),
                renewal_date: addDaysISO(365),
                amount: 0,
                billing_frequency: 'Annually',
                billing_mode: 'Independent',
                covered_items: '',
                scope: '',
                sla: 'Next business day',
                exclusions: 'Third-party hardware replacement parts',
                assigned_staff: 'Field Ops',
                status: 'Active',
                visits: [],
              })
            }
            className={btnPrimaryCls}
          >
            <Plus className="w-4 h-4" /> New AMC Contract
          </button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {state.amcContracts.map((a) => (
          <div key={a.id} className={`${cardCls} p-5 space-y-3`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-mono text-xs text-[#6E6E73]">{a.contract_number} · {a.contract_type}</div>
                <h4 className="font-bold text-[#1D1D1F] mt-0.5">{a.title}</h4>
                <p className="text-xs text-[#6E6E73]">{clientName(a.client_id)} · {a.billing_mode}</p>
              </div>
              <StatusText status={a.status} />
            </div>
            <div className="text-xs text-[#1D1D1F]/80 grid grid-cols-2 gap-2 rounded-xl bg-[#F5F5F7]/60 p-3">
              <div>Value: <strong className="font-mono">{formatINR(a.amount)}</strong></div>
              <div>Renewal: <span className="font-mono">{a.renewal_date}</span></div>
              <div className="col-span-2">SLA: {a.sla}</div>
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#6E6E73]">Maintenance Visits ({a.visits.length})</p>
              {a.visits.map((v) => (
                <div key={v.id} className="text-xs text-[#1D1D1F]/80 flex gap-2">
                  <Wrench className="w-3.5 h-3.5 text-[#007AFF] shrink-0 mt-0.5" />
                  <span><span className="font-mono">{v.date}</span> — {v.summary}</span>
                </div>
              ))}
              <div className="flex gap-2 pt-1">
                <input
                  className={`${inputCls} py-1.5 text-xs`}
                  placeholder="Log visit summary..."
                  value={visitDraft[a.id] || ''}
                  onChange={(e) => setVisitDraft({ ...visitDraft, [a.id]: e.target.value })}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!visitDraft[a.id]?.trim()) return;
                    mutateEnterpriseState((d) => {
                      const t = d.amcContracts.find((x) => x.id === a.id);
                      if (t) t.visits.unshift({ id: uid('vis'), date: todayISO(), summary: visitDraft[a.id].trim(), engineer: 'admin' });
                    });
                    setVisitDraft({ ...visitDraft, [a.id]: '' });
                  }}
                  className={btnSecondaryCls}
                >
                  Log
                </button>
              </div>
            </div>
            <div className="flex justify-end gap-1 pt-2 border-t border-[#1D1D1F]/6">
              <button type="button" onClick={() => setEditing(structuredClone(a))} className={btnIconCls}><Edit3 className="w-4 h-4" /></button>
              <button type="button" onClick={() => mutateEnterpriseState((d) => { d.amcContracts = d.amcContracts.filter((x) => x.id !== a.id); })} className={btnIconCls}><Trash2 className="w-4 h-4 text-[#DC2626]" /></button>
            </div>
          </div>
        ))}
      </div>

      <ModalShell
        open={!!editing}
        title={editing?.id ? 'Edit AMC Contract' : 'New AMC Contract'}
        onClose={() => setEditing(null)}
        footer={
          <>
            <button type="button" onClick={() => setEditing(null)} className={btnSecondaryCls}>Cancel</button>
            <button
              type="button"
              onClick={() => {
                if (!editing || !editing.title.trim()) return;
                mutateEnterpriseState((d) => {
                  if (editing.id === 0) {
                    const nextId = d.amcContracts.reduce((m, x) => Math.max(m, x.id), 0) + 1;
                    d.amcContracts.unshift({ ...editing, id: nextId });
                  } else {
                    const idx = d.amcContracts.findIndex((x) => x.id === editing.id);
                    if (idx >= 0) d.amcContracts[idx] = editing;
                  }
                });
                setEditing(null);
              }}
              className={btnPrimaryCls}
            >
              Save Contract
            </button>
          </>
        }
      >
        {editing && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2"><label className={labelCls}>Contract Title</label><input className={inputCls} value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></div>
            <div><label className={labelCls}>Client</label><select className={selectCls} value={editing.client_id} onChange={(e) => setEditing({ ...editing, client_id: Number(e.target.value) })}>{state.clients.map((c) => <option key={c.id} value={c.id}>{c.organization_name}</option>)}</select></div>
            <div><label className={labelCls}>Contract Type</label><select className={selectCls} value={editing.contract_type} onChange={(e) => setEditing({ ...editing, contract_type: e.target.value as AmcContract['contract_type'] })}><option value="Website AMC">Website AMC</option><option value="Network AMC">Network AMC</option><option value="Server AMC">Server AMC</option><option value="Cloud AMC">Cloud AMC</option><option value="General IT AMC">General IT AMC</option></select></div>
            <div><label className={labelCls}>Amount (INR)</label><input type="number" className={inputCls} value={editing.amount} onChange={(e) => setEditing({ ...editing, amount: Number(e.target.value) })} /></div>
            <div><label className={labelCls}>Renewal Date</label><input type="date" className={inputCls} value={editing.renewal_date} onChange={(e) => setEditing({ ...editing, renewal_date: e.target.value, end_date: e.target.value })} /></div>
            <div><label className={labelCls}>SLA</label><input className={inputCls} value={editing.sla} onChange={(e) => setEditing({ ...editing, sla: e.target.value })} /></div>
            <div><label className={labelCls}>Status</label><select className={selectCls} value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value as AmcContract['status'] })}><option value="Active">Active</option><option value="Expiring Soon">Expiring Soon</option><option value="Expired">Expired</option><option value="Renewed">Renewed</option></select></div>
            <div className="md:col-span-2"><label className={labelCls}>Covered Items</label><input className={inputCls} value={editing.covered_items} onChange={(e) => setEditing({ ...editing, covered_items: e.target.value })} /></div>
          </div>
        )}
      </ModalShell>
    </div>
  );
}

// =========================================================================
// 7. PROJECTS & SUPPORT TICKETS
// =========================================================================
export function ProjectsPanel({ state }: { state: EnterpriseStoreState }) {
  const [editing, setEditing] = useState<ProjectRecord | null>(null);
  const [newTask, setNewTask] = useState<Record<number, string>>({});
  const clientName = (id: number) => state.clients.find((c) => c.id === id)?.organization_name || 'Unknown';

  return (
    <div>
      <SectionHeader
        title="Projects & Delivery"
        description="Track client implementation projects, checklists, milestones, and target completion dates."
        actions={
          <button
            type="button"
            onClick={() =>
              setEditing({
                id: 0,
                reference_no: `PRJ-${new Date().getFullYear()}-${state.projects.length + 101}`,
                client_id: state.clients[0]?.id || 1,
                name: '',
                project_type: 'Website Development',
                assigned_staff: 'Engineering',
                start_date: todayISO(),
                expected_completion_date: addDaysISO(45),
                actual_completion_date: null,
                value: 0,
                status: 'Planning',
                notes: '',
                tasks: [],
              })
            }
            className={btnPrimaryCls}
          >
            <Plus className="w-4 h-4" /> New Project
          </button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {state.projects.map((p) => {
          const done = p.tasks.filter((t) => t.done).length;
          return (
            <div key={p.id} className={`${cardCls} p-5 space-y-3`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-mono text-xs text-[#6E6E73]">{p.reference_no}</span>
                  <h4 className="font-bold text-[#1D1D1F]">{p.name}</h4>
                  <p className="text-xs text-[#6E6E73]">{clientName(p.client_id)} · Due {p.expected_completion_date} · {formatINR(p.value)}</p>
                </div>
                <StatusText status={p.status} />
              </div>
              <div className="space-y-1.5 pt-1">
                <div className="text-xs font-semibold text-[#6E6E73]">Tasks ({done}/{p.tasks.length})</div>
                {p.tasks.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      mutateEnterpriseState((d) => {
                        const pr = d.projects.find((x) => x.id === p.id);
                        const tk = pr?.tasks.find((x) => x.id === t.id);
                        if (tk) tk.done = !tk.done;
                      })
                    }
                    className="flex items-center gap-2 text-xs text-left text-[#1D1D1F] hover:text-[#007AFF] cursor-pointer"
                  >
                    {t.done ? <CheckSquare className="w-4 h-4 text-[#15803D]" /> : <Square className="w-4 h-4 text-[#6E6E73]" />}
                    <span className={t.done ? 'line-through text-[#6E6E73]' : ''}>{t.title}</span>
                  </button>
                ))}
                <div className="flex gap-2 pt-2">
                  <input
                    className={`${inputCls} py-1.5 text-xs`}
                    placeholder="Add task..."
                    value={newTask[p.id] || ''}
                    onChange={(e) => setNewTask({ ...newTask, [p.id]: e.target.value })}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newTask[p.id]?.trim()) return;
                      mutateEnterpriseState((d) => {
                        const pr = d.projects.find((x) => x.id === p.id);
                        if (pr) pr.tasks.push({ id: uid('tk'), title: newTask[p.id].trim(), done: false, dueDate: p.expected_completion_date });
                      });
                      setNewTask({ ...newTask, [p.id]: '' });
                    }}
                    className={btnSecondaryCls}
                  >
                    Add
                  </button>
                </div>
              </div>
              <div className="flex justify-end gap-1 pt-2 border-t border-[#1D1D1F]/6">
                <button type="button" onClick={() => setEditing(structuredClone(p))} className={btnIconCls}><Edit3 className="w-4 h-4" /></button>
                <button type="button" onClick={() => mutateEnterpriseState((d) => { d.projects = d.projects.filter((x) => x.id !== p.id); })} className={btnIconCls}><Trash2 className="w-4 h-4 text-[#DC2626]" /></button>
              </div>
            </div>
          );
        })}
      </div>

      <ModalShell
        open={!!editing}
        title={editing?.id ? 'Edit Project' : 'New Project'}
        onClose={() => setEditing(null)}
        footer={
          <>
            <button type="button" onClick={() => setEditing(null)} className={btnSecondaryCls}>Cancel</button>
            <button
              type="button"
              onClick={() => {
                if (!editing || !editing.name.trim()) return;
                mutateEnterpriseState((d) => {
                  if (editing.id === 0) {
                    const nextId = d.projects.reduce((m, x) => Math.max(m, x.id), 0) + 1;
                    d.projects.unshift({ ...editing, id: nextId });
                  } else {
                    const idx = d.projects.findIndex((x) => x.id === editing.id);
                    if (idx >= 0) d.projects[idx] = editing;
                  }
                });
                setEditing(null);
              }}
              className={btnPrimaryCls}
            >
              Save Project
            </button>
          </>
        }
      >
        {editing && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2"><label className={labelCls}>Project Name</label><input className={inputCls} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></div>
            <div><label className={labelCls}>Client</label><select className={selectCls} value={editing.client_id} onChange={(e) => setEditing({ ...editing, client_id: Number(e.target.value) })}>{state.clients.map((c) => <option key={c.id} value={c.id}>{c.organization_name}</option>)}</select></div>
            <div><label className={labelCls}>Value (INR)</label><input type="number" className={inputCls} value={editing.value} onChange={(e) => setEditing({ ...editing, value: Number(e.target.value) })} /></div>
            <div><label className={labelCls}>Expected Completion</label><input type="date" className={inputCls} value={editing.expected_completion_date} onChange={(e) => setEditing({ ...editing, expected_completion_date: e.target.value })} /></div>
            <div>
              <label className={labelCls}>Status</label>
              <select className={selectCls} value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value as ProjectRecord['status'] })}>
                <option value="New">New</option><option value="Planning">Planning</option><option value="In Progress">In Progress</option><option value="Testing">Testing</option><option value="Awaiting Client Approval">Awaiting Client Approval</option><option value="Completed">Completed</option><option value="On Hold">On Hold</option>
              </select>
            </div>
          </div>
        )}
      </ModalShell>
    </div>
  );
}

export function TicketsPanel({ state }: { state: EnterpriseStoreState }) {
  const [editing, setEditing] = useState<SupportTicket | null>(null);
  const clientName = (id: number) => state.clients.find((c) => c.id === id)?.organization_name || 'Unknown';

  return (
    <div>
      <SectionHeader
        title="Internal Support Tickets"
        description="Operational issue tracking logged by your team (no public client portal)."
        actions={
          <button
            type="button"
            onClick={() =>
              setEditing({
                id: 0,
                ticket_no: `TKT-${state.tickets.length + 101}`,
                client_id: state.clients[0]?.id || 1,
                subject: '',
                priority: 'Medium',
                assigned_staff: 'Tech Support',
                status: 'Open',
                resolution_notes: '',
                created_at: todayISO(),
              })
            }
            className={btnPrimaryCls}
          >
            <Plus className="w-4 h-4" /> Log Ticket
          </button>
        }
      />
      <div className={`${cardCls} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead className="bg-[#F5F5F7]/70 text-xs font-semibold text-[#6E6E73] uppercase">
            <tr>
              <th className="text-left px-5 py-3">Ticket</th>
              <th className="text-left px-4 py-3">Client</th>
              <th className="text-left px-4 py-3">Priority</th>
              <th className="text-left px-4 py-3">Owner</th>
              <th className="text-left px-4 py-3">Status</th>
              <th className="text-right px-5 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1D1D1F]/6">
            {state.tickets.map((t) => (
              <tr key={t.id}>
                <td className="px-5 py-3.5"><div className="font-semibold text-[#1D1D1F]">{t.subject}</div><div className="text-xs font-mono text-[#6E6E73]">{t.ticket_no} · {t.created_at}</div></td>
                <td className="px-4 py-3.5 text-[#6E6E73]">{clientName(t.client_id)}</td>
                <td className="px-4 py-3.5"><StatusText status={t.priority} /></td>
                <td className="px-4 py-3.5 text-[#6E6E73]">{t.assigned_staff}</td>
                <td className="px-4 py-3.5"><StatusText status={t.status} /></td>
                <td className="px-5 py-3.5 text-right">
                  <button type="button" onClick={() => setEditing(structuredClone(t))} className={btnIconCls}><Edit3 className="w-4 h-4" /></button>
                  <button type="button" onClick={() => mutateEnterpriseState((d) => { d.tickets = d.tickets.filter((x) => x.id !== t.id); })} className={btnIconCls}><Trash2 className="w-4 h-4 text-[#DC2626]" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {state.tickets.length === 0 && (
        <div className="mt-4"><EmptyState title="No tickets logged" description="Create internal support tickets to track incidents and resolutions." /></div>
      )}
      <ModalShell
        open={!!editing}
        title={editing?.id ? 'Edit Ticket' : 'Log Support Ticket'}
        onClose={() => setEditing(null)}
        footer={
          <>
            <button type="button" onClick={() => setEditing(null)} className={btnSecondaryCls}>Cancel</button>
            <button
              type="button"
              onClick={() => {
                if (!editing || !editing.subject.trim()) return;
                mutateEnterpriseState((d) => {
                  if (editing.id === 0) {
                    const nextId = d.tickets.reduce((m, x) => Math.max(m, x.id), 0) + 1;
                    d.tickets.unshift({ ...editing, id: nextId });
                  } else {
                    const idx = d.tickets.findIndex((x) => x.id === editing.id);
                    if (idx >= 0) d.tickets[idx] = editing;
                  }
                });
                setEditing(null);
              }}
              className={btnPrimaryCls}
            >
              Save Ticket
            </button>
          </>
        }
      >
        {editing && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2"><label className={labelCls}>Subject</label><input className={inputCls} value={editing.subject} onChange={(e) => setEditing({ ...editing, subject: e.target.value })} /></div>
            <div><label className={labelCls}>Client</label><select className={selectCls} value={editing.client_id} onChange={(e) => setEditing({ ...editing, client_id: Number(e.target.value) })}>{state.clients.map((c) => <option key={c.id} value={c.id}>{c.organization_name}</option>)}</select></div>
            <div><label className={labelCls}>Priority</label><select className={selectCls} value={editing.priority} onChange={(e) => setEditing({ ...editing, priority: e.target.value as SupportTicket['priority'] })}><option value="Low">Low</option><option value="Medium">Medium</option><option value="High">High</option><option value="Urgent">Urgent</option></select></div>
            <div><label className={labelCls}>Status</label><select className={selectCls} value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value as SupportTicket['status'] })}><option value="Open">Open</option><option value="In Progress">In Progress</option><option value="Waiting">Waiting</option><option value="Resolved">Resolved</option><option value="Closed">Closed</option></select></div>
            <div><label className={labelCls}>Assigned Staff</label><input className={inputCls} value={editing.assigned_staff} onChange={(e) => setEditing({ ...editing, assigned_staff: e.target.value })} /></div>
            <div className="md:col-span-2"><label className={labelCls}>Resolution Notes</label><textarea rows={3} className={textareaCls} value={editing.resolution_notes} onChange={(e) => setEditing({ ...editing, resolution_notes: e.target.value })} /></div>
          </div>
        )}
      </ModalShell>
    </div>
  );
}
