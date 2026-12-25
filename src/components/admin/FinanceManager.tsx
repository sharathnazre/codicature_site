import React, { useMemo, useState } from 'react';
import {
  Plus,
  Edit3,
  Trash2,
  Printer,
  Lock,
  FilePlus2,
  Download,
  ArrowRightCircle,
  Receipt,
} from 'lucide-react';
import {
  EnterpriseInvoice,
  EnterpriseStoreState,
  ExpenseRecord,
  LineItem,
  PaymentRecord,
  QuotationRecord,
} from '../../types/enterprise';
import {
  computeLineItem,
  downloadCsv,
  formatINR,
  mutateEnterpriseState,
  round2,
} from '../../services/platformStore';
import { addDaysISO, getStateNameByCode, INDIAN_STATES, numberToIndianWords, todayISO } from '../../utils/formatters';
import {
  btnAccentCls,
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

function recalcDoc(items: LineItem[], isGst: boolean, taxInclusive: boolean, isIntra: boolean) {
  const recalculated = items.map((it) => {
    const calc = computeLineItem(it.quantity, it.unit_rate, it.discount, it.tax_rate, isGst, taxInclusive);
    return { ...it, ...calc };
  });
  const subtotal = round2(recalculated.reduce((s, x) => s + x.taxable_amount, 0));
  const taxTotal = round2(recalculated.reduce((s, x) => s + x.tax_amount, 0));
  const cgst = isGst && isIntra ? round2(taxTotal / 2) : 0;
  const sgst = isGst && isIntra ? round2(taxTotal / 2) : 0;
  const igst = isGst && !isIntra ? taxTotal : 0;
  const exactGrand = subtotal + taxTotal;
  const rounded = Math.round(exactGrand);
  return {
    items: recalculated,
    subtotal,
    tax_total: taxTotal,
    cgst_amount: cgst,
    sgst_amount: sgst,
    igst_amount: igst,
    rounding: round2(rounded - exactGrand),
    grand_total: rounded,
  };
}

// =========================================================================
// 1. QUOTATIONS & PROFORMA
// =========================================================================
export function QuotationsPanel({ state }: { state: EnterpriseStoreState }) {
  const [editing, setEditing] = useState<QuotationRecord | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const openNew = () => {
    const c = state.clients[0];
    setEditing({
      id: 0,
      quotation_number: `${state.company.invoicePrefix}/QT/${state.quotations.length + 101}`,
      client_id: c?.id || null,
      client_name: c?.organization_name || '',
      client_email: c?.contacts[0]?.email || '',
      client_state_code: c?.state_code || '33',
      client_state_name: c?.state_name || 'Tamil Nadu',
      date: todayISO(),
      valid_until: addDaysISO(15),
      scope_of_work: '',
      timeline: '4 weeks',
      terms: state.company.invoiceTerms,
      revision: 1,
      status: 'Draft',
      tax_inclusive: false,
      is_gst: true,
      items: [
        {
          id: uid('li'),
          description: 'Professional IT Service',
          sac_hsn: '998314',
          quantity: 1,
          unit_rate: 25000,
          discount: 0,
          tax_rate: 18,
          taxable_amount: 25000,
          tax_amount: 4500,
          line_total: 29500,
        },
      ],
      subtotal: 25000,
      tax_total: 4500,
      grand_total: 29500,
      converted_invoice_id: null,
      converted_project_id: null,
    });
  };

  const convertToInvoice = (q: QuotationRecord) => {
    const isIntra = q.client_state_code === state.company.stateCode;
    const calc = recalcDoc(q.items, q.is_gst, q.tax_inclusive, isIntra);
    mutateEnterpriseState(
      (d) => {
        const nextId = d.invoices.reduce((m, i) => Math.max(m, i.id), 0) + 1;
        const client = d.clients.find((c) => c.id === q.client_id);
        d.invoices.unshift({
          id: nextId,
          invoice_number: `${d.company.invoicePrefix}/${String(nextId + 100)}`,
          document_type: q.is_gst ? 'GST Tax Invoice' : 'Non-GST Invoice',
          client_id: q.client_id,
          client_name: q.client_name,
          client_gstin: client?.gstin || '',
          client_address: client?.billing_address || '',
          client_state_code: q.client_state_code,
          client_state_name: q.client_state_name,
          issue_date: todayISO(),
          due_date: addDaysISO(15),
          is_gst: q.is_gst,
          tax_inclusive: q.tax_inclusive,
          tax_type: !q.is_gst ? 'NON_GST' : isIntra ? 'INTRA_STATE' : 'INTER_STATE',
          management_fee: 0,
          amc_fee: 0,
          ...calc,
          amount_paid: 0,
          balance_due: calc.grand_total,
          status: 'Draft',
          template_id: d.company.activeTemplateId,
          bank_account_id: d.company.bankAccounts.find((b) => b.isDefault)?.id || '',
          notes: `Converted from quotation ${q.quotation_number} (Rev ${q.revision}).`,
          terms: q.terms,
          locked: false,
          created_at: todayISO(),
        });
        const target = d.quotations.find((x) => x.id === q.id);
        if (target) {
          target.status = 'Converted to Invoice';
          target.converted_invoice_id = nextId;
        }
      },
      { action: 'Convert Quote', module: 'Quotations', target: q.quotation_number, details: 'Created invoice draft.' }
    );
    setNotice({ type: 'success', text: `Converted ${q.quotation_number} into a draft invoice.` });
  };

  return (
    <div>
      <SectionHeader
        title="Quotations & Proposals"
        description="Build GST or Non-GST quotes, track revisions, and convert accepted quotes directly into invoices."
        actions={
          <button type="button" onClick={openNew} className={btnPrimaryCls}>
            <Plus className="w-4 h-4" /> New Quotation
          </button>
        }
      />
      <InlineNotice notice={notice} onDismiss={() => setNotice(null)} />

      <div className={`${cardCls} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead className="bg-[#F5F5F7]/70 text-xs font-semibold text-[#6E6E73] uppercase">
            <tr>
              <th className="text-left px-5 py-3">Quote #</th>
              <th className="text-left px-4 py-3">Client</th>
              <th className="text-left px-4 py-3">Valid Until</th>
              <th className="text-right px-4 py-3">Total</th>
              <th className="text-left px-4 py-3">Status</th>
              <th className="text-right px-5 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1D1D1F]/6">
            {state.quotations.map((q) => (
              <tr key={q.id}>
                <td className="px-5 py-3.5 font-mono text-xs font-semibold text-[#123B5D]">{q.quotation_number} (Rev {q.revision})</td>
                <td className="px-4 py-3.5 font-medium text-[#1D1D1F]">{q.client_name}</td>
                <td className="px-4 py-3.5 font-mono text-xs text-[#6E6E73]">{q.valid_until}</td>
                <td className="px-4 py-3.5 text-right font-mono font-semibold">{formatINR(q.grand_total)}</td>
                <td className="px-4 py-3.5"><StatusText status={q.status} /></td>
                <td className="px-5 py-3.5 text-right whitespace-nowrap">
                  {q.status !== 'Converted to Invoice' && (
                    <button type="button" onClick={() => convertToInvoice(q)} className="mr-2 inline-flex items-center gap-1 rounded-full bg-[#007AFF]/10 text-[#007AFF] hover:bg-[#007AFF] hover:text-white px-3 py-1 text-xs font-semibold transition cursor-pointer">
                      <ArrowRightCircle className="w-3.5 h-3.5" /> Convert
                    </button>
                  )}
                  <button type="button" onClick={() => setEditing(structuredClone(q))} className={btnIconCls}><Edit3 className="w-4 h-4" /></button>
                  <button type="button" onClick={() => mutateEnterpriseState((d) => { d.quotations = d.quotations.filter((x) => x.id !== q.id); })} className={btnIconCls}><Trash2 className="w-4 h-4 text-[#DC2626]" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ModalShell
        open={!!editing}
        title={editing?.id ? `Edit Quote ${editing.quotation_number}` : 'New Quotation'}
        size="xl"
        onClose={() => setEditing(null)}
        footer={
          <>
            <button type="button" onClick={() => setEditing(null)} className={btnSecondaryCls}>Cancel</button>
            <button
              type="button"
              onClick={() => {
                if (!editing || !editing.client_name.trim()) return;
                const isIntra = editing.client_state_code === state.company.stateCode;
                const calc = recalcDoc(editing.items, editing.is_gst, editing.tax_inclusive, isIntra);
                mutateEnterpriseState((d) => {
                  const rec: QuotationRecord = {
                    ...editing,
                    client_state_name: getStateNameByCode(editing.client_state_code),
                    items: calc.items,
                    subtotal: calc.subtotal,
                    tax_total: calc.tax_total,
                    grand_total: calc.grand_total,
                  };
                  if (rec.id === 0) {
                    rec.id = d.quotations.reduce((m, x) => Math.max(m, x.id), 0) + 1;
                    d.quotations.unshift(rec);
                  } else {
                    const idx = d.quotations.findIndex((x) => x.id === rec.id);
                    if (idx >= 0) d.quotations[idx] = rec;
                  }
                });
                setEditing(null);
                setNotice({ type: 'success', text: 'Quotation saved.' });
              }}
              className={btnPrimaryCls}
            >
              Save Quotation
            </button>
          </>
        }
      >
        {editing && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div><label className={labelCls}>Client Name</label><input className={inputCls} value={editing.client_name} onChange={(e) => setEditing({ ...editing, client_name: e.target.value })} /></div>
              <div>
                <label className={labelCls}>Client State</label>
                <select className={selectCls} value={editing.client_state_code} onChange={(e) => setEditing({ ...editing, client_state_code: e.target.value })}>
                  {INDIAN_STATES.map((s) => <option key={s.code} value={s.code}>{s.code} — {s.name}</option>)}
                </select>
              </div>
              <div><label className={labelCls}>Valid Until</label><input type="date" className={inputCls} value={editing.valid_until} onChange={(e) => setEditing({ ...editing, valid_until: e.target.value })} /></div>
              <div>
                <label className={labelCls}>Status</label>
                <select className={selectCls} value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value as QuotationRecord['status'] })}>
                  <option value="Draft">Draft</option><option value="Sent">Sent</option><option value="Under Discussion">Under Discussion</option><option value="Accepted">Accepted</option><option value="Rejected">Rejected</option>
                </select>
              </div>
              <label className="flex items-center gap-2 text-sm pt-5 cursor-pointer"><input type="checkbox" checked={editing.is_gst} onChange={(e) => setEditing({ ...editing, is_gst: e.target.checked })} /> Apply GST</label>
              <label className="flex items-center gap-2 text-sm pt-5 cursor-pointer"><input type="checkbox" checked={editing.tax_inclusive} onChange={(e) => setEditing({ ...editing, tax_inclusive: e.target.checked })} /> Tax Inclusive Rates</label>
            </div>
            <LineItemsEditor
              items={editing.items}
              isGst={editing.is_gst}
              onChange={(items) => setEditing({ ...editing, items })}
            />
          </div>
        )}
      </ModalShell>
    </div>
  );
}

function LineItemsEditor({
  items,
  isGst,
  onChange,
}: {
  items: LineItem[];
  isGst: boolean;
  onChange: (next: LineItem[]) => void;
}) {
  const upd = (id: string, patch: Partial<LineItem>) =>
    onChange(items.map((it) => (it.id === id ? { ...it, ...patch } : it)));

  return (
    <div className="space-y-2.5 border-t border-[#1D1D1F]/8 pt-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-[#1D1D1F] uppercase tracking-[0.06em]">Line Items</span>
        <button
          type="button"
          onClick={() =>
            onChange([
              ...items,
              { id: uid('li'), description: '', sac_hsn: '998314', quantity: 1, unit_rate: 0, discount: 0, tax_rate: isGst ? 18 : 0, taxable_amount: 0, tax_amount: 0, line_total: 0 },
            ])
          }
          className={btnSecondaryCls}
        >
          <Plus className="w-3.5 h-3.5" /> Add Item
        </button>
      </div>
      {items.map((it) => (
        <div key={it.id} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center bg-[#F5F5F7]/60 rounded-xl p-2.5">
          <input className={`${inputCls} md:col-span-4 py-1.5 text-xs`} placeholder="Description" value={it.description} onChange={(e) => upd(it.id, { description: e.target.value })} />
          <input className={`${inputCls} md:col-span-2 py-1.5 text-xs font-mono`} placeholder="SAC" value={it.sac_hsn} onChange={(e) => upd(it.id, { sac_hsn: e.target.value })} />
          <input type="number" className={`${inputCls} md:col-span-1 py-1.5 text-xs`} placeholder="Qty" value={it.quantity} onChange={(e) => upd(it.id, { quantity: Number(e.target.value) })} />
          <input type="number" className={`${inputCls} md:col-span-2 py-1.5 text-xs font-mono`} placeholder="Rate" value={it.unit_rate} onChange={(e) => upd(it.id, { unit_rate: Number(e.target.value) })} />
          <input type="number" className={`${inputCls} md:col-span-2 py-1.5 text-xs font-mono`} disabled={!isGst} placeholder="GST%" value={isGst ? it.tax_rate : 0} onChange={(e) => upd(it.id, { tax_rate: Number(e.target.value) })} />
          <div className="md:col-span-1 flex justify-end">
            <button type="button" onClick={() => onChange(items.filter((x) => x.id !== it.id))} className={btnIconCls}><Trash2 className="w-3.5 h-3.5 text-[#DC2626]" /></button>
          </div>
        </div>
      ))}
    </div>
  );
}

// =========================================================================
// 2. GST & NON-GST INVOICES + PRINT PREVIEW + LOCK + CREDIT NOTE
// =========================================================================
export function InvoicesPanel({ state }: { state: EnterpriseStoreState }) {
  const [editing, setEditing] = useState<EnterpriseInvoice | null>(null);
  const [previewInv, setPreviewInv] = useState<EnterpriseInvoice | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const openNew = () => {
    const c = state.clients[0];
    setEditing({
      id: 0,
      invoice_number: `${state.company.invoicePrefix}/${state.company.financialYear}/${String(state.invoices.length + 101)}`,
      document_type: 'GST Tax Invoice',
      client_id: c?.id || null,
      client_name: c?.organization_name || '',
      client_gstin: c?.gstin || '',
      client_address: c?.billing_address || '',
      client_state_code: c?.state_code || '33',
      client_state_name: c?.state_name || 'Tamil Nadu',
      issue_date: todayISO(),
      due_date: addDaysISO(15),
      is_gst: true,
      tax_inclusive: false,
      tax_type: c?.state_code === state.company.stateCode ? 'INTRA_STATE' : 'INTER_STATE',
      management_fee: 0,
      amc_fee: 0,
      items: [
        { id: uid('li'), description: 'Cloud Infrastructure & Support', sac_hsn: '998315', quantity: 1, unit_rate: 15000, discount: 0, tax_rate: 18, taxable_amount: 15000, tax_amount: 2700, line_total: 17700 },
      ],
      subtotal: 15000,
      cgst_amount: 1350,
      sgst_amount: 1350,
      igst_amount: 0,
      tax_total: 2700,
      rounding: 0,
      grand_total: 17700,
      amount_paid: 0,
      balance_due: 17700,
      status: 'Draft',
      template_id: state.company.activeTemplateId,
      bank_account_id: state.company.bankAccounts.find((b) => b.isDefault)?.id || '',
      notes: state.company.invoiceNotes,
      terms: state.company.invoiceTerms,
      locked: false,
      created_at: todayISO(),
    });
  };

  const lockInvoice = (inv: EnterpriseInvoice) => {
    mutateEnterpriseState(
      (d) => {
        const t = d.invoices.find((x) => x.id === inv.id);
        if (t) {
          t.locked = true;
          if (t.status === 'Draft') t.status = 'Finalized';
        }
      },
      { action: 'Finalize & Lock', module: 'Invoices', target: inv.invoice_number, details: 'Locked for audit integrity.' }
    );
    setNotice({ type: 'success', text: `Invoice ${inv.invoice_number} finalized and locked.` });
  };

  const issueCreditNote = (inv: EnterpriseInvoice) => {
    mutateEnterpriseState(
      (d) => {
        const nextId = d.invoices.reduce((m, i) => Math.max(m, i.id), 0) + 1;
        d.invoices.unshift({
          ...structuredClone(inv),
          id: nextId,
          invoice_number: `${d.company.invoicePrefix}/CN/${String(nextId + 100)}`,
          document_type: 'Credit Note',
          issue_date: todayISO(),
          due_date: todayISO(),
          status: 'Finalized',
          locked: true,
          reference_invoice_id: inv.id,
          notes: `Credit note against ${inv.invoice_number}`,
          amount_paid: 0,
          balance_due: 0,
          created_at: todayISO(),
        });
      },
      { action: 'Issue Credit Note', module: 'Invoices', target: inv.invoice_number, details: 'Created reversing credit note.' }
    );
    setNotice({ type: 'success', text: `Credit note issued referencing ${inv.invoice_number}.` });
  };

  return (
    <div>
      <SectionHeader
        title="Invoices & GST Billing"
        description="GST Tax Invoices (CGST+SGST / IGST), Non-GST Bills, Proforma, Renewal & AMC Invoices with A4 print preview and immutability locking."
        actions={
          <button type="button" onClick={openNew} className={btnPrimaryCls}>
            <Plus className="w-4 h-4" /> New Invoice
          </button>
        }
      />
      <InlineNotice notice={notice} onDismiss={() => setNotice(null)} />

      <div className={`${cardCls} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead className="bg-[#F5F5F7]/70 text-xs font-semibold text-[#6E6E73] uppercase">
            <tr>
              <th className="text-left px-5 py-3">Invoice</th>
              <th className="text-left px-4 py-3">Client</th>
              <th className="text-left px-4 py-3">Tax Mode</th>
              <th className="text-right px-4 py-3">Grand Total</th>
              <th className="text-right px-4 py-3">Balance</th>
              <th className="text-left px-4 py-3">Status</th>
              <th className="text-right px-5 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1D1D1F]/6">
            {state.invoices.map((inv) => (
              <tr key={inv.id} className="hover:bg-[#F5F5F7]/40">
                <td className="px-5 py-3.5">
                  <div className="font-mono text-xs font-semibold text-[#123B5D] flex items-center gap-1.5">
                    {inv.invoice_number} {inv.locked && <Lock className="w-3 h-3 text-[#6E6E73]" />}
                  </div>
                  <div className="text-[11px] text-[#6E6E73]">{inv.document_type} · {inv.issue_date}</div>
                </td>
                <td className="px-4 py-3.5 text-[#1D1D1F]">{inv.client_name}</td>
                <td className="px-4 py-3.5 text-xs text-[#6E6E73] font-mono">
                  {inv.tax_type === 'NON_GST' ? 'Non-GST' : inv.tax_type === 'INTRA_STATE' ? 'CGST+SGST' : 'IGST'}
                </td>
                <td className="px-4 py-3.5 text-right font-mono font-semibold">{formatINR(inv.grand_total)}</td>
                <td className="px-4 py-3.5 text-right font-mono text-[#B45309]">{formatINR(inv.balance_due)}</td>
                <td className="px-4 py-3.5"><StatusText status={inv.status} /></td>
                <td className="px-5 py-3.5 text-right whitespace-nowrap">
                  <button type="button" onClick={() => setPreviewInv(inv)} className={btnIconCls} title="Print / PDF Preview">
                    <Printer className="w-4 h-4 text-[#007AFF]" />
                  </button>
                  {!inv.locked && (
                    <>
                      <button type="button" onClick={() => setEditing(structuredClone(inv))} className={btnIconCls} title="Edit">
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button type="button" onClick={() => lockInvoice(inv)} className={btnIconCls} title="Finalize & Lock">
                        <Lock className="w-4 h-4 text-[#15803D]" />
                      </button>
                    </>
                  )}
                  {inv.locked && inv.document_type !== 'Credit Note' && (
                    <button type="button" onClick={() => issueCreditNote(inv)} className={btnIconCls} title="Issue Credit Note">
                      <FilePlus2 className="w-4 h-4 text-[#8B5CF6]" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Invoice Editor Modal */}
      <ModalShell
        open={!!editing}
        title={editing?.id ? `Edit ${editing.invoice_number}` : 'New Invoice'}
        size="xl"
        onClose={() => setEditing(null)}
        footer={
          <>
            <button type="button" onClick={() => setEditing(null)} className={btnSecondaryCls}>Cancel</button>
            <button
              type="button"
              onClick={() => {
                if (!editing || !editing.client_name.trim()) return;
                const isIntra = editing.client_state_code === state.company.stateCode;
                const calc = recalcDoc(editing.items, editing.is_gst, editing.tax_inclusive, isIntra);
                mutateEnterpriseState((d) => {
                  const rec: EnterpriseInvoice = {
                    ...editing,
                    client_state_name: getStateNameByCode(editing.client_state_code),
                    tax_type: !editing.is_gst ? 'NON_GST' : isIntra ? 'INTRA_STATE' : 'INTER_STATE',
                    ...calc,
                    balance_due: Math.max(0, calc.grand_total - editing.amount_paid),
                  };
                  if (rec.id === 0) {
                    rec.id = d.invoices.reduce((m, x) => Math.max(m, x.id), 0) + 1;
                    d.invoices.unshift(rec);
                  } else {
                    const idx = d.invoices.findIndex((x) => x.id === rec.id);
                    if (idx >= 0) d.invoices[idx] = rec;
                  }
                });
                setEditing(null);
              }}
              className={btnPrimaryCls}
            >
              Save Invoice
            </button>
          </>
        }
      >
        {editing && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div><label className={labelCls}>Invoice #</label><input className={`${inputCls} font-mono`} value={editing.invoice_number} onChange={(e) => setEditing({ ...editing, invoice_number: e.target.value })} /></div>
              <div>
                <label className={labelCls}>Document Type</label>
                <select className={selectCls} value={editing.document_type} onChange={(e) => setEditing({ ...editing, document_type: e.target.value as EnterpriseInvoice['document_type'], is_gst: e.target.value !== 'Non-GST Invoice' })}>
                  <option value="GST Tax Invoice">GST Tax Invoice</option><option value="Non-GST Invoice">Non-GST Invoice</option><option value="Proforma Invoice">Proforma Invoice</option><option value="Renewal Invoice">Renewal Invoice</option><option value="AMC Invoice">AMC Invoice</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Client</label>
                <select
                  className={selectCls}
                  value={editing.client_id || ''}
                  onChange={(e) => {
                    const c = state.clients.find((x) => x.id === Number(e.target.value));
                    if (c) setEditing({ ...editing, client_id: c.id, client_name: c.organization_name, client_gstin: c.gstin, client_address: c.billing_address, client_state_code: c.state_code, client_state_name: c.state_name });
                  }}
                >
                  <option value="">Custom Client</option>
                  {state.clients.map((c) => <option key={c.id} value={c.id}>{c.organization_name}</option>)}
                </select>
              </div>
              <div><label className={labelCls}>Issue Date</label><input type="date" className={inputCls} value={editing.issue_date} onChange={(e) => setEditing({ ...editing, issue_date: e.target.value })} /></div>
              <div><label className={labelCls}>Due Date</label><input type="date" className={inputCls} value={editing.due_date} onChange={(e) => setEditing({ ...editing, due_date: e.target.value })} /></div>
              <label className="flex items-center gap-2 text-sm pt-5 cursor-pointer"><input type="checkbox" checked={editing.tax_inclusive} onChange={(e) => setEditing({ ...editing, tax_inclusive: e.target.checked })} /> Tax Inclusive Pricing</label>
            </div>
            <LineItemsEditor items={editing.items} isGst={editing.is_gst} onChange={(items) => setEditing({ ...editing, items })} />
          </div>
        )}
      </ModalShell>

      {/* A4 Print / PDF Preview Modal */}
      {previewInv && (
        <div className="fixed inset-0 z-50 bg-[#1D1D1F]/55 backdrop-blur-sm overflow-y-auto p-4 sm:p-8 flex justify-center items-start">
          <div className="w-full max-w-3xl bg-white rounded-3xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 bg-[#F5F5F7] border-b border-[#1D1D1F]/10 no-print">
              <span className="text-sm font-bold text-[#1D1D1F]">A4 Invoice Preview — {previewInv.invoice_number}</span>
              <div className="flex gap-2">
                <button type="button" onClick={() => window.print()} className={btnAccentCls}>
                  <Printer className="w-4 h-4" /> Print / Save PDF
                </button>
                <button type="button" onClick={() => setPreviewInv(null)} className={btnSecondaryCls}>
                  Close
                </button>
              </div>
            </div>
            <div className="p-8 sm:p-12 print-surface text-[#1D1D1F]">
              <div className="flex justify-between items-start border-b border-[#1D1D1F]/15 pb-6">
                <div>
                  <div className="text-2xl font-extrabold tracking-tight text-[#123B5D]">{state.company.brandName}</div>
                  <div className="text-xs text-[#6E6E73] mt-1">{state.company.legalName} · {state.company.tagline}</div>
                  <div className="text-xs text-[#6E6E73] mt-1">{state.company.email} · {state.company.website}</div>
                  {state.company.gstin && <div className="text-xs font-mono mt-1">GSTIN: {state.company.gstin}</div>}
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold uppercase tracking-[0.08em] text-[#123B5D]">{previewInv.document_type}</div>
                  <div className="text-lg font-mono font-bold mt-1">{previewInv.invoice_number}</div>
                  <div className="text-xs text-[#6E6E73] mt-1">Date: {previewInv.issue_date} · Due: {previewInv.due_date}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-6 py-6 text-xs">
                <div>
                  <div className="font-semibold uppercase text-[#6E6E73] mb-1">Bill To</div>
                  <div className="text-sm font-bold">{previewInv.client_name}</div>
                  <div className="text-[#6E6E73] mt-0.5">{previewInv.client_address}</div>
                  <div className="mt-0.5">Place of Supply: {previewInv.client_state_name} ({previewInv.client_state_code})</div>
                  {previewInv.client_gstin && <div className="font-mono mt-0.5">GSTIN: {previewInv.client_gstin}</div>}
                </div>
                <div className="text-right">
                  <div className="font-semibold uppercase text-[#6E6E73] mb-1">Bank Details</div>
                  {(() => {
                    const bank = state.company.bankAccounts.find((b) => b.id === previewInv.bank_account_id) || state.company.bankAccounts[0];
                    if (!bank) return <div className="text-[#6E6E73]">Configure bank details in Settings</div>;
                    return (
                      <>
                        <div className="font-semibold">{bank.bankName}</div>
                        <div className="font-mono">A/C: {bank.accountNumber}</div>
                        <div className="font-mono">IFSC: {bank.ifsc}</div>
                        {bank.upiId && <div className="font-mono">UPI: {bank.upiId}</div>}
                      </>
                    );
                  })()}
                </div>
              </div>

              <table className="w-full text-xs border-t border-b border-[#1D1D1F]/15">
                <thead className="bg-[#F5F5F7]">
                  <tr>
                    <th className="text-left py-2.5 px-3">Description</th>
                    <th className="text-left py-2.5 px-2">SAC</th>
                    <th className="text-right py-2.5 px-2">Qty</th>
                    <th className="text-right py-2.5 px-2">Rate</th>
                    {previewInv.is_gst && <th className="text-right py-2.5 px-2">GST</th>}
                    <th className="text-right py-2.5 px-3">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1D1D1F]/8">
                  {previewInv.items.map((it) => (
                    <tr key={it.id}>
                      <td className="py-2.5 px-3 font-medium">{it.description}</td>
                      <td className="py-2.5 px-2 font-mono">{it.sac_hsn}</td>
                      <td className="py-2.5 px-2 text-right font-mono">{it.quantity}</td>
                      <td className="py-2.5 px-2 text-right font-mono">{formatINR(it.unit_rate)}</td>
                      {previewInv.is_gst && <td className="py-2.5 px-2 text-right font-mono">{it.tax_rate}%</td>}
                      <td className="py-2.5 px-3 text-right font-mono font-semibold">{formatINR(it.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex justify-between items-end pt-6 text-xs">
                <div className="max-w-sm">
                  <div className="font-semibold text-[#6E6E73]">Amount in Words</div>
                  <div className="font-medium mt-0.5">{numberToIndianWords(previewInv.grand_total)}</div>
                  <div className="text-[#6E6E73] mt-3">{previewInv.notes}</div>
                </div>
                <div className="w-60 space-y-1.5 font-mono">
                  <div className="flex justify-between"><span>Taxable Value</span><span>{formatINR(previewInv.subtotal)}</span></div>
                  {previewInv.cgst_amount > 0 && <div className="flex justify-between"><span>CGST</span><span>{formatINR(previewInv.cgst_amount)}</span></div>}
                  {previewInv.sgst_amount > 0 && <div className="flex justify-between"><span>SGST</span><span>{formatINR(previewInv.sgst_amount)}</span></div>}
                  {previewInv.igst_amount > 0 && <div className="flex justify-between"><span>IGST</span><span>{formatINR(previewInv.igst_amount)}</span></div>}
                  <div className="flex justify-between text-base font-bold text-[#123B5D] border-t border-[#1D1D1F]/15 pt-2">
                    <span>Total</span><span>{formatINR(previewInv.grand_total)}</span>
                  </div>
                  <div className="flex justify-between text-[#15803D]"><span>Paid</span><span>{formatINR(previewInv.amount_paid)}</span></div>
                  <div className="flex justify-between text-[#B45309] font-bold"><span>Balance Due</span><span>{formatINR(previewInv.balance_due)}</span></div>
                </div>
              </div>
              <div className="mt-10 pt-4 border-t border-[#1D1D1F]/10 flex justify-between text-[11px] text-[#6E6E73]">
                <span>{previewInv.terms}</span>
                <span className="font-semibold text-[#1D1D1F]">For {state.company.legalName}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// =========================================================================
// 3. PAYMENTS & INSTALLMENTS
// =========================================================================
export function PaymentsPanel({ state }: { state: EnterpriseStoreState }) {
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState<Omit<PaymentRecord, 'id' | 'receipt_no' | 'created_at'>>({
    client_id: state.clients[0]?.id || 1,
    invoice_id: state.invoices[0]?.id || null,
    payment_date: todayISO(),
    amount: 0,
    method: 'Bank transfer',
    transaction_id: '',
    notes: '',
    recorded_by: 'admin',
    is_advance: false,
  });
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const clientName = (id: number) => state.clients.find((c) => c.id === id)?.organization_name || 'Unknown';

  const savePayment = () => {
    if (form.amount <= 0) {
      setNotice({ type: 'error', text: 'Amount must be greater than zero.' });
      return;
    }
    mutateEnterpriseState(
      (d) => {
        const nextId = d.payments.reduce((m, p) => Math.max(m, p.id), 0) + 1;
        const receiptNo = `RCPT-${new Date().getFullYear()}-${String(nextId + 100)}`;
        d.payments.unshift({ ...form, id: nextId, receipt_no: receiptNo, created_at: todayISO() });
        if (form.invoice_id) {
          const inv = d.invoices.find((i) => i.id === form.invoice_id);
          if (inv) {
            inv.amount_paid = round2(inv.amount_paid + form.amount);
            inv.balance_due = round2(Math.max(0, inv.grand_total - inv.amount_paid));
            inv.status = inv.balance_due <= 0 ? 'Paid' : 'Partial';
            // Mark linked subscription client_payment_status only — never auto-renew vendor!
            if (inv.subscription_id && inv.balance_due <= 0) {
              const sub = d.subscriptions.find((s) => s.id === inv.subscription_id);
              if (sub) {
                sub.client_payment_status = 'Paid';
                sub.renewal_status = 'Client Payment Received';
              }
            }
          }
        }
      },
      { action: 'Record Payment', module: 'Payments', target: formatINR(form.amount), details: `Method: ${form.method}` }
    );
    setShowAdd(false);
    setForm({ ...form, amount: 0, transaction_id: '', notes: '' });
    setNotice({ type: 'success', text: 'Payment recorded and invoice balance updated.' });
  };

  return (
    <div>
      <SectionHeader
        title="Payments & Installments"
        description="Record unlimited partial, advance, or full payments. Full client payment updates status without auto-renewing vendor services."
        actions={
          <button type="button" onClick={() => setShowAdd(true)} className={btnPrimaryCls}>
            <Receipt className="w-4 h-4" /> Record Payment
          </button>
        }
      />
      <InlineNotice notice={notice} onDismiss={() => setNotice(null)} />

      <div className={`${cardCls} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead className="bg-[#F5F5F7]/70 text-xs font-semibold text-[#6E6E73] uppercase">
            <tr>
              <th className="text-left px-5 py-3">Receipt</th>
              <th className="text-left px-4 py-3">Client</th>
              <th className="text-left px-4 py-3">Date</th>
              <th className="text-left px-4 py-3">Method / Ref</th>
              <th className="text-right px-5 py-3">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1D1D1F]/6">
            {state.payments.map((p) => (
              <tr key={p.id}>
                <td className="px-5 py-3.5 font-mono text-xs font-semibold text-[#123B5D]">{p.receipt_no}</td>
                <td className="px-4 py-3.5">{clientName(p.client_id)}</td>
                <td className="px-4 py-3.5 font-mono text-xs text-[#6E6E73]">{p.payment_date}</td>
                <td className="px-4 py-3.5 text-xs text-[#6E6E73]">{p.method} · <span className="font-mono">{p.transaction_id || '—'}</span></td>
                <td className="px-5 py-3.5 text-right font-mono font-bold text-[#15803D]">{formatINR(p.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ModalShell
        open={showAdd}
        title="Record Client Payment"
        size="md"
        onClose={() => setShowAdd(false)}
        footer={
          <>
            <button type="button" onClick={() => setShowAdd(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="button" onClick={savePayment} className={btnPrimaryCls}>Save Payment</button>
          </>
        }
      >
        <div className="space-y-4">
          <div><label className={labelCls}>Client</label><select className={selectCls} value={form.client_id} onChange={(e) => setForm({ ...form, client_id: Number(e.target.value) })}>{state.clients.map((c) => <option key={c.id} value={c.id}>{c.organization_name}</option>)}</select></div>
          <div>
            <label className={labelCls}>Linked Invoice (optional)</label>
            <select className={selectCls} value={form.invoice_id || ''} onChange={(e) => setForm({ ...form, invoice_id: Number(e.target.value) || null })}>
              <option value="">Advance / Unlinked</option>
              {state.invoices.map((i) => <option key={i.id} value={i.id}>{i.invoice_number} — Bal {formatINR(i.balance_due)}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Amount (INR)</label><input type="number" className={inputCls} value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} /></div>
            <div><label className={labelCls}>Payment Date</label><input type="date" className={inputCls} value={form.payment_date} onChange={(e) => setForm({ ...form, payment_date: e.target.value })} /></div>
          </div>
          <div><label className={labelCls}>Method</label><select className={selectCls} value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value as PaymentRecord['method'] })}><option value="Bank transfer">Bank transfer</option><option value="UPI">UPI</option><option value="Cheque">Cheque</option><option value="Card">Card</option><option value="Cash">Cash</option><option value="Payment gateway">Payment gateway</option></select></div>
          <div><label className={labelCls}>Transaction Reference</label><input className={`${inputCls} font-mono`} value={form.transaction_id} onChange={(e) => setForm({ ...form, transaction_id: e.target.value })} /></div>
        </div>
      </ModalShell>
    </div>
  );
}

// =========================================================================
// 4. EXPENSES & GROSS PROFIT
// =========================================================================
export function ExpensesPanel({ state }: { state: EnterpriseStoreState }) {
  const [editing, setEditing] = useState<ExpenseRecord | null>(null);
  const totalInr = useMemo(() => state.expenses.reduce((s, e) => s + e.amount_inr, 0), [state.expenses]);

  return (
    <div>
      <SectionHeader
        title="Expenses & Direct Costs"
        description={`Total recorded expenses: ${formatINR(totalInr)}. Multi-currency USD purchases convert to INR via exchange rate.`}
        actions={
          <button
            type="button"
            onClick={() =>
              setEditing({
                id: 0,
                expense_date: todayISO(),
                category: 'Cloud',
                vendor_id: state.vendors[0]?.id || null,
                client_id: null,
                subscription_id: null,
                description: '',
                amount: 0,
                currency: 'INR',
                exchange_rate: 1,
                amount_inr: 0,
                reference: '',
                status: 'Paid',
              })
            }
            className={btnPrimaryCls}
          >
            <Plus className="w-4 h-4" /> Log Expense
          </button>
        }
      />

      <div className={`${cardCls} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead className="bg-[#F5F5F7]/70 text-xs font-semibold text-[#6E6E73] uppercase">
            <tr>
              <th className="text-left px-5 py-3">Date / Description</th>
              <th className="text-left px-4 py-3">Category</th>
              <th className="text-right px-4 py-3">Original</th>
              <th className="text-right px-4 py-3">INR Equivalent</th>
              <th className="text-right px-5 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1D1D1F]/6">
            {state.expenses.map((e) => (
              <tr key={e.id}>
                <td className="px-5 py-3.5"><div className="font-semibold text-[#1D1D1F]">{e.description}</div><div className="text-xs font-mono text-[#6E6E73]">{e.expense_date} · {e.reference}</div></td>
                <td className="px-4 py-3.5 text-[#6E6E73]">{e.category}</td>
                <td className="px-4 py-3.5 text-right font-mono text-xs">{e.currency} {e.amount}</td>
                <td className="px-4 py-3.5 text-right font-mono font-semibold text-[#B91C1C]">{formatINR(e.amount_inr)}</td>
                <td className="px-5 py-3.5 text-right">
                  <button type="button" onClick={() => setEditing(structuredClone(e))} className={btnIconCls}><Edit3 className="w-4 h-4" /></button>
                  <button type="button" onClick={() => mutateEnterpriseState((d) => { d.expenses = d.expenses.filter((x) => x.id !== e.id); })} className={btnIconCls}><Trash2 className="w-4 h-4 text-[#DC2626]" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ModalShell
        open={!!editing}
        title={editing?.id ? 'Edit Expense' : 'Log Expense'}
        size="md"
        onClose={() => setEditing(null)}
        footer={
          <>
            <button type="button" onClick={() => setEditing(null)} className={btnSecondaryCls}>Cancel</button>
            <button
              type="button"
              onClick={() => {
                if (!editing || !editing.description.trim()) return;
                const amount_inr = round2(editing.amount * (editing.currency === 'INR' ? 1 : editing.exchange_rate));
                mutateEnterpriseState((d) => {
                  const rec = { ...editing, amount_inr };
                  if (rec.id === 0) {
                    rec.id = d.expenses.reduce((m, x) => Math.max(m, x.id), 0) + 1;
                    d.expenses.unshift(rec);
                  } else {
                    const idx = d.expenses.findIndex((x) => x.id === rec.id);
                    if (idx >= 0) d.expenses[idx] = rec;
                  }
                });
                setEditing(null);
              }}
              className={btnPrimaryCls}
            >
              Save Expense
            </button>
          </>
        }
      >
        {editing && (
          <div className="space-y-4">
            <div><label className={labelCls}>Description</label><input className={inputCls} value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className={labelCls}>Category</label><select className={selectCls} value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value as ExpenseRecord['category'] })}><option value="Vendor Purchase">Vendor Purchase</option><option value="Hosting">Hosting</option><option value="Domain">Domain</option><option value="Cloud">Cloud</option><option value="Software">Software</option><option value="Hardware">Hardware</option><option value="Project">Project</option><option value="Operational">Operational</option></select></div>
              <div><label className={labelCls}>Date</label><input type="date" className={inputCls} value={editing.expense_date} onChange={(e) => setEditing({ ...editing, expense_date: e.target.value })} /></div>
              <div><label className={labelCls}>Amount</label><input type="number" className={inputCls} value={editing.amount} onChange={(e) => setEditing({ ...editing, amount: Number(e.target.value) })} /></div>
              <div><label className={labelCls}>Currency</label><select className={selectCls} value={editing.currency} onChange={(e) => setEditing({ ...editing, currency: e.target.value as 'INR' | 'USD' })}><option value="INR">INR</option><option value="USD">USD</option></select></div>
              <div><label className={labelCls}>Exchange Rate</label><input type="number" step="0.01" className={inputCls} value={editing.exchange_rate} onChange={(e) => setEditing({ ...editing, exchange_rate: Number(e.target.value) })} /></div>
              <div><label className={labelCls}>Reference</label><input className={`${inputCls} font-mono`} value={editing.reference} onChange={(e) => setEditing({ ...editing, reference: e.target.value })} /></div>
            </div>
          </div>
        )}
      </ModalShell>
    </div>
  );
}

// =========================================================================
// 5. REPORTS & ANALYTICS (SAFE CSV EXPORT)
// =========================================================================
export function ReportsPanel({ state }: { state: EnterpriseStoreState }) {
  const reports = [
    {
      title: 'Client Master Report',
      desc: `${state.clients.length} CRM client records with GSTIN, city, state, and primary contact.`,
      onExport: () =>
        downloadCsv(
          'codicature_clients_report.csv',
          state.clients.map((c) => ({
            Code: c.client_code,
            Organization: c.organization_name,
            City: c.city,
            State: c.state_name,
            GSTIN: c.gstin,
            Status: c.status,
            Contact: c.contacts[0]?.name || '',
            Phone: c.contacts[0]?.phone || '',
          }))
        ),
    },
    {
      title: 'Active Services & Renewals',
      desc: `${state.subscriptions.length} subscriptions with vendor renewal, expiry, billing, and due dates.`,
      onExport: () =>
        downloadCsv(
          'codicature_renewals_report.csv',
          state.subscriptions.map((s) => ({
            Ref: s.reference,
            Service: s.service_name,
            Resource: s.resource_identifier,
            VendorRenewal: s.vendor_renewal_date,
            Expiry: s.expiry_date,
            ClientBilling: s.client_billing_date,
            ClientDue: s.client_due_date,
            SellingINR: s.selling_price,
            AmcINR: s.amc_fee,
            Status: s.renewal_status,
          }))
        ),
    },
    {
      title: 'GST Tax Summary',
      desc: 'Taxable subtotal, CGST, SGST, IGST, grand total, and balance due across all invoices.',
      onExport: () =>
        downloadCsv(
          'codicature_gst_summary.csv',
          state.invoices.map((i) => ({
            Invoice: i.invoice_number,
            Type: i.document_type,
            Client: i.client_name,
            Date: i.issue_date,
            TaxType: i.tax_type,
            TaxableValue: i.subtotal,
            CGST: i.cgst_amount,
            SGST: i.sgst_amount,
            IGST: i.igst_amount,
            GrandTotal: i.grand_total,
            Paid: i.amount_paid,
            Balance: i.balance_due,
            Status: i.status,
          }))
        ),
    },
    {
      title: 'Outstanding Receivables',
      desc: 'All unpaid and partially paid invoices sorted for follow-up.',
      onExport: () =>
        downloadCsv(
          'codicature_outstanding_receivables.csv',
          state.invoices
            .filter((i) => i.balance_due > 0 && i.status !== 'Cancelled')
            .map((i) => ({
              Invoice: i.invoice_number,
              Client: i.client_name,
              DueDate: i.due_date,
              Total: i.grand_total,
              Paid: i.amount_paid,
              BalanceDue: i.balance_due,
            }))
        ),
    },
    {
      title: 'Gross Profit & Expenses',
      desc: 'All direct vendor/cloud/operational expenses converted to INR.',
      onExport: () =>
        downloadCsv(
          'codicature_expenses_report.csv',
          state.expenses.map((e) => ({
            Date: e.expense_date,
            Category: e.category,
            Description: e.description,
            Currency: e.currency,
            OriginalAmount: e.amount,
            INR: e.amount_inr,
            Status: e.status,
          }))
        ),
    },
  ];

  return (
    <div>
      <SectionHeader
        title="Reports & CSV Exports"
        description="Formula-safe CSV exports and printable summaries for accounting, GST filing, and operations."
        actions={
          <button type="button" onClick={() => window.print()} className={btnSecondaryCls}>
            <Printer className="w-4 h-4" /> Print View
          </button>
        }
      />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {reports.map((r) => (
          <div key={r.title} className={`${cardCls} p-5 flex flex-col justify-between gap-4`}>
            <div>
              <h4 className="font-bold text-[#1D1D1F]">{r.title}</h4>
              <p className="text-sm text-[#6E6E73] mt-1">{r.desc}</p>
            </div>
            <button type="button" onClick={r.onExport} className={btnAccentCls}>
              <Download className="w-4 h-4" /> Export CSV
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
