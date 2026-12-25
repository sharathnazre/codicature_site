import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Plus,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import { Client, Invoice, InvoiceItem, InvoiceStatus } from '../../types';
import { API_CONFIG } from '../../config/api.js';
import {
  INDIAN_STATES,
  SAC_CODES,
  addDaysISO,
  formatDate,
  formatINR,
  getStateNameByCode,
  numberToIndianWords,
  todayISO,
} from '../../utils/formatters';
import { apiClient } from '../../services/apiClient';
import { ConfirmModal } from '../ConfirmModal';

export interface InvoicePrefill {
  client_id: number | null;
  client_name: string;
  client_gstin: string;
  client_state_code: string;
  client_state_name: string;
  client_address: string;
  description: string;
  sac_code: string;
  unit_price: number;
}

interface GstBillingProps {
  clients: Client[];
  invoices: Invoice[];
  prefill: InvoicePrefill | null;
  onClearPrefill: () => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function GstBilling({
  clients,
  invoices,
  prefill,
  onClearPrefill,
  onRefresh,
  onToast,
}: GstBillingProps) {
  const [statusFilter, setStatusFilter] = useState<'All' | InvoiceStatus>('All');
  const [createOpen, setCreateOpen] = useState(false);
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);
  const [markPaidTarget, setMarkPaidTarget] = useState<Invoice | null>(null);
  const [paymentRef, setPaymentRef] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Invoice | null>(null);

  // Create form state
  const [clientId, setClientId] = useState<string>('');
  const [clientName, setClientName] = useState('');
  const [clientGstin, setClientGstin] = useState('');
  const [clientStateCode, setClientStateCode] = useState('33');
  const [clientAddress, setClientAddress] = useState('');
  const [issueDate, setIssueDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState(addDaysISO(15));
  const [notes, setNotes] = useState('Thank you for partnering with codiCature.');
  const [items, setItems] = useState<Omit<InvoiceItem, 'id' | 'invoice_id' | 'amount'>[]>([
    { description: '', sac_code: '998314', quantity: 1, unit_price: 0 },
  ]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!prefill) return;
    setClientId(prefill.client_id ? String(prefill.client_id) : '');
    setClientName(prefill.client_name);
    setClientGstin(prefill.client_gstin);
    setClientStateCode(prefill.client_state_code || '33');
    setClientAddress(prefill.client_address);
    setItems([
      {
        description: prefill.description,
        sac_code: prefill.sac_code || '998314',
        quantity: 1,
        unit_price: prefill.unit_price,
      },
    ]);
    setCreateOpen(true);
    onClearPrefill();
  }, [prefill, onClearPrefill]);

  const handleSelectClient = (idVal: string) => {
    setClientId(idVal);
    const found = clients.find((c) => String(c.id) === idVal);
    if (found) {
      setClientName(found.company_name);
      setClientGstin(found.gstin);
      setClientStateCode(found.state_code);
      setClientAddress(`${found.billing_address}${found.city ? `, ${found.city}` : ''}`);
    }
  };

  const isIntraState = clientStateCode === API_CONFIG.seller.stateCode;
  const subtotal = items.reduce((s, it) => s + Number(it.quantity || 0) * Number(it.unit_price || 0), 0);
  const cgst = isIntraState ? subtotal * 0.09 : 0;
  const sgst = isIntraState ? subtotal * 0.09 : 0;
  const igst = isIntraState ? 0 : subtotal * 0.18;
  const grandTotal = subtotal + cgst + sgst + igst;

  const filteredInvoices =
    statusFilter === 'All' ? invoices : invoices.filter((i) => i.status === statusFilter);

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!clientName.trim()) {
      setFormError('Client / buyer name is required.');
      return;
    }
    const validItems = items.filter((it) => it.description.trim() && it.unit_price >= 0);
    if (validItems.length === 0) {
      setFormError('Add at least one line item with a description.');
      return;
    }
    setSaving(true);
    try {
      const created = await apiClient.createInvoice({
        client_id: clientId ? Number(clientId) : null,
        client_name: clientName.trim(),
        client_gstin: clientGstin.trim().toUpperCase(),
        client_state_code: clientStateCode,
        client_state_name: getStateNameByCode(clientStateCode),
        client_address: clientAddress.trim(),
        issue_date: issueDate,
        due_date: dueDate,
        status: 'Sent',
        notes: notes.trim(),
        items: validItems.map((it) => ({
          ...it,
          quantity: Number(it.quantity || 1),
          unit_price: Number(it.unit_price || 0),
          amount: Number(it.quantity || 1) * Number(it.unit_price || 0),
        })),
      });
      await onRefresh();
      setCreateOpen(false);
      setPreviewInvoice(created);
      onToast(`GST Tax Invoice ${created.invoice_number} generated.`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to generate invoice.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!markPaidTarget) return;
    try {
      await apiClient.updateInvoiceStatus(
        markPaidTarget.id,
        'Paid',
        paymentRef.trim() || 'NEFT/UPI Settled',
        markPaidTarget.notes
      );
      await onRefresh();
      setMarkPaidTarget(null);
      setPaymentRef('');
      onToast(`Invoice ${markPaidTarget.invoice_number} marked as Paid.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update invoice.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiClient.deleteInvoice(deleteTarget.id);
      await onRefresh();
      onToast(`Deleted invoice ${deleteTarget.invoice_number}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setDeleteTarget(null);
    }
  };

  const totalCollected = invoices
    .filter((i) => i.status === 'Paid')
    .reduce((sum, i) => sum + i.total_amount, 0);
  const totalOutstanding = invoices
    .filter((i) => i.status !== 'Paid')
    .reduce((sum, i) => sum + i.total_amount, 0);

  return (
    <div className="space-y-5">
      {/* Header summary bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl bg-[#0D1629] border border-[#1E2D4A] p-4">
          <p className="text-xs text-slate-400">Collected (Paid GST)</p>
          <p className="font-mono text-2xl font-semibold text-emerald-400 tabular-nums mt-1">
            {formatINR(totalCollected)}
          </p>
        </div>
        <div className="rounded-xl bg-[#0D1629] border border-[#1E2D4A] p-4">
          <p className="text-xs text-slate-400">Outstanding Receivables</p>
          <p className="font-mono text-2xl font-semibold text-amber-300 tabular-nums mt-1">
            {formatINR(totalOutstanding)}
          </p>
        </div>
        <div className="rounded-xl bg-[#0D1629] border border-[#1E2D4A] p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-slate-400">Seller GST State</p>
            <p className="text-sm font-semibold text-white mt-1">33 - Tamil Nadu</p>
            <p className="font-mono text-[11px] text-slate-400 mt-0.5">
              {API_CONFIG.seller.gstin}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setClientId('');
              setClientName('');
              setClientGstin('');
              setClientStateCode('33');
              setClientAddress('');
              setItems([{ description: '', sac_code: '998314', quantity: 1, unit_price: 0 }]);
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            New Invoice
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(['All', 'Paid', 'Sent', 'Draft', 'Overdue'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              statusFilter === st
                ? 'bg-blue-600/20 border-blue-500/70 text-blue-300'
                : 'bg-[#0D1629] border-[#1E2D4A] text-slate-400 hover:text-white'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {/* Invoices Table */}
      <div className="rounded-xl bg-[#0D1629] border border-[#1E2D4A] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-slate-400 border-b border-[#1A2845] bg-[#0A1224]">
                <th className="py-3 px-4 font-medium">Invoice #</th>
                <th className="py-3 px-3 font-medium">Buyer &amp; Place of Supply</th>
                <th className="py-3 px-3 font-medium">Tax Split</th>
                <th className="py-3 px-3 font-medium">Status</th>
                <th className="py-3 px-3 font-medium text-right">Total (₹)</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#15223B]">
              {filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    No GST invoices in this filter.
                  </td>
                </tr>
              ) : (
                filteredInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-[#111D36] transition-colors">
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <p className="font-mono text-blue-400 font-medium tabular-nums">
                        {inv.invoice_number}
                      </p>
                      <p className="text-slate-400">{formatDate(inv.issue_date)}</p>
                    </td>
                    <td className="py-3.5 px-3">
                      <p className="text-sm font-medium text-white">{inv.client_name}</p>
                      <p className="text-slate-400">
                        {inv.client_state_code} - {inv.client_state_name}
                        {inv.client_gstin ? ` · ${inv.client_gstin}` : ''}
                      </p>
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap font-mono tabular-nums text-slate-300">
                      {inv.tax_type === 'INTRA_STATE'
                        ? `CGST 9% + SGST 9%`
                        : `IGST 18%`}
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <span
                        className={`font-medium ${
                          inv.status === 'Paid'
                            ? 'text-emerald-400'
                            : inv.status === 'Overdue'
                              ? 'text-red-400'
                              : 'text-amber-300'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-sm font-semibold text-white tabular-nums whitespace-nowrap">
                      {formatINR(inv.total_amount, true)}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewInvoice(inv)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-[#16233D] hover:bg-[#1E2F52] rounded-md"
                          title="View / Print Tax Invoice"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View
                        </button>
                        {inv.status !== 'Paid' && (
                          <button
                            type="button"
                            onClick={() => {
                              setMarkPaidTarget(inv);
                              setPaymentRef('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-300 bg-emerald-950/50 hover:bg-emerald-900/50 rounded-md"
                            title="Mark Paid"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Pay
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(inv)}
                          className="p-1.5 text-slate-400 hover:text-red-400 rounded-md hover:bg-red-950/30"
                          title="Delete invoice"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create GST Invoice Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-xl bg-[#0D1629] border border-[#1E2D4A] p-6 my-8 shadow-2xl">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-white">Create GST Tax Invoice</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1 text-slate-400 hover:text-white rounded-md"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateInvoice} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Select Existing Client (Optional)
                  </label>
                  <select
                    value={clientId}
                    onChange={(e) => handleSelectClient(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                  >
                    <option value="">Manual entry...</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.company_name} ({c.state_code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Place of Supply (State Code) *
                  </label>
                  <select
                    value={clientStateCode}
                    onChange={(e) => setClientStateCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                  >
                    {INDIAN_STATES.map((st) => (
                      <option key={st.code} value={st.code}>
                        {st.code} - {st.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Buyer Company Name *
                  </label>
                  <input
                    required
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Buyer GSTIN
                  </label>
                  <input
                    value={clientGstin}
                    onChange={(e) => setClientGstin(e.target.value.toUpperCase())}
                    maxLength={15}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-1">
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Issue Date
                  </label>
                  <input
                    type="date"
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#080F1E] border border-[#223455] rounded-lg text-white"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-xs font-medium text-slate-300 mb-1">Due Date</label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#080F1E] border border-[#223455] rounded-lg text-white"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-xs font-medium text-slate-300 mb-1">Tax Mode</label>
                  <div className="px-3 py-2 text-xs font-medium bg-[#080F1E] border border-[#1E2D4A] rounded-lg text-blue-300">
                    {isIntraState ? 'CGST 9% + SGST 9%' : 'IGST 18%'}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Buyer Billing Address
                </label>
                <input
                  value={clientAddress}
                  onChange={(e) => setClientAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white"
                />
              </div>

              {/* Line Items */}
              <div className="pt-2">
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-semibold text-slate-200">Invoice Line Items</label>
                  <button
                    type="button"
                    onClick={() =>
                      setItems([
                        ...items,
                        { description: '', sac_code: '998314', quantity: 1, unit_price: 0 },
                      ])
                    }
                    className="text-xs font-medium text-blue-400 hover:text-blue-300"
                  >
                    + Add Line Item
                  </button>
                </div>

                <div className="space-y-2">
                  {items.map((it, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                      <input
                        placeholder="Service description"
                        value={it.description}
                        onChange={(e) => {
                          const next = [...items];
                          next[idx] = { ...next[idx], description: e.target.value };
                          setItems(next);
                        }}
                        className="col-span-5 px-2.5 py-2 text-xs bg-[#080F1E] border border-[#223455] rounded-lg text-white"
                      />
                      <select
                        value={it.sac_code}
                        onChange={(e) => {
                          const next = [...items];
                          next[idx] = { ...next[idx], sac_code: e.target.value };
                          setItems(next);
                        }}
                        className="col-span-2 px-2 py-2 text-xs font-mono bg-[#080F1E] border border-[#223455] rounded-lg text-white"
                      >
                        {SAC_CODES.map((s) => (
                          <option key={s.code} value={s.code}>
                            {s.code}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={it.quantity}
                        onChange={(e) => {
                          const next = [...items];
                          next[idx] = { ...next[idx], quantity: Number(e.target.value) };
                          setItems(next);
                        }}
                        className="col-span-1 px-2 py-2 text-xs font-mono text-right bg-[#080F1E] border border-[#223455] rounded-lg text-white"
                      />
                      <input
                        type="number"
                        min="0"
                        step="100"
                        placeholder="Rate ₹"
                        value={it.unit_price}
                        onChange={(e) => {
                          const next = [...items];
                          next[idx] = { ...next[idx], unit_price: Number(e.target.value) };
                          setItems(next);
                        }}
                        className="col-span-3 px-2.5 py-2 text-xs font-mono text-right tabular-nums bg-[#080F1E] border border-[#223455] rounded-lg text-white"
                      />
                      <button
                        type="button"
                        onClick={() => items.length > 1 && setItems(items.filter((_, i) => i !== idx))}
                        className="col-span-1 p-1.5 text-slate-400 hover:text-red-400 flex justify-center"
                        title="Remove row"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Tax Summary */}
              <div className="rounded-lg bg-[#080F1E] border border-[#1E2D4A] p-4 space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-300">
                  <span>Taxable Subtotal</span>
                  <span className="font-mono tabular-nums">{formatINR(subtotal, true)}</span>
                </div>
                {isIntraState ? (
                  <>
                    <div className="flex justify-between text-slate-400">
                      <span>CGST (9%)</span>
                      <span className="font-mono tabular-nums">{formatINR(cgst, true)}</span>
                    </div>
                    <div className="flex justify-between text-slate-400">
                      <span>SGST (9%)</span>
                      <span className="font-mono tabular-nums">{formatINR(sgst, true)}</span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between text-slate-400">
                    <span>IGST (18%)</span>
                    <span className="font-mono tabular-nums">{formatINR(igst, true)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-bold text-white pt-2 border-t border-[#1A2845]">
                  <span>Total Invoice Value</span>
                  <span className="font-mono tabular-nums">{formatINR(grandTotal, true)}</span>
                </div>
              </div>

              {formError && (
                <p className="text-xs text-red-300 bg-red-950/40 border border-red-900/60 rounded-lg px-3 py-2">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 text-sm text-slate-300 bg-[#16233D] hover:bg-[#1E2F52] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg"
                >
                  {saving ? 'Generating...' : 'Generate Tax Invoice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable GST Tax Invoice Modal */}
      {previewInvoice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl my-8">
            <div className="no-print flex items-center justify-between mb-3">
              <span className="text-sm font-medium text-slate-200">
                GST Tax Invoice Preview — {previewInvoice.invoice_number}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg"
                >
                  <Printer className="w-4 h-4" />
                  Print / Save PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewInvoice(null)}
                  className="p-2 text-slate-300 hover:text-white bg-[#131F36] rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="print-invoice-surface bg-white text-slate-900 rounded-xl p-8 shadow-2xl border border-slate-200">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6 pb-6 border-b border-slate-200">
                <div>
                  <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">
                    codi<span className="text-blue-700">Cature</span>
                  </h2>
                  <p className="text-xs font-medium text-slate-600 mt-1">
                    {API_CONFIG.seller.legalName}
                  </p>
                  <p className="text-xs text-slate-500 max-w-xs mt-1">
                    {API_CONFIG.seller.address}
                  </p>
                  <p className="text-xs font-mono text-slate-700 mt-2">
                    GSTIN: {API_CONFIG.seller.gstin} · State: 33 - Tamil Nadu
                  </p>
                </div>

                <div className="sm:text-right">
                  <p className="text-xs font-semibold tracking-wider text-blue-700">
                    TAX INVOICE
                  </p>
                  <p className="font-mono text-lg font-bold text-slate-900 mt-1 tabular-nums">
                    {previewInvoice.invoice_number}
                  </p>
                  <p className="text-xs text-slate-600 mt-1 tabular-nums">
                    Issue Date: {formatDate(previewInvoice.issue_date)}
                  </p>
                  <p className="text-xs text-slate-600 tabular-nums">
                    Due Date: {formatDate(previewInvoice.due_date)}
                  </p>
                  <p className="text-xs font-semibold mt-2 text-slate-800">
                    Status: {previewInvoice.status}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 py-6 border-b border-slate-200 text-xs">
                <div>
                  <p className="font-semibold text-slate-500 mb-1">Billed To</p>
                  <p className="text-sm font-bold text-slate-900">{previewInvoice.client_name}</p>
                  <p className="text-slate-600 mt-1">{previewInvoice.client_address}</p>
                  <p className="text-slate-600 mt-1">
                    Place of Supply: {previewInvoice.client_state_code} -{' '}
                    {previewInvoice.client_state_name}
                  </p>
                  {previewInvoice.client_gstin && (
                    <p className="font-mono text-slate-800 mt-1">
                      GSTIN: {previewInvoice.client_gstin}
                    </p>
                  )}
                </div>
                <div className="sm:text-right">
                  <p className="font-semibold text-slate-500 mb-1">Bank Details (NEFT / RTGS / UPI)</p>
                  <p className="text-slate-800 font-medium">{API_CONFIG.seller.bankName}</p>
                  <p className="font-mono text-slate-700 mt-0.5">
                    A/C: {API_CONFIG.seller.accountNo}
                  </p>
                  <p className="font-mono text-slate-700">IFSC: {API_CONFIG.seller.ifsc}</p>
                  <p className="font-mono text-slate-700">UPI: {API_CONFIG.seller.upiId}</p>
                </div>
              </div>

              <table className="w-full text-left text-xs my-6">
                <thead>
                  <tr className="border-b border-slate-300 text-slate-600">
                    <th className="py-2 font-semibold">#</th>
                    <th className="py-2 font-semibold">Description</th>
                    <th className="py-2 font-semibold">SAC</th>
                    <th className="py-2 font-semibold text-right">Qty</th>
                    <th className="py-2 font-semibold text-right">Rate</th>
                    <th className="py-2 font-semibold text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {previewInvoice.items.map((item, idx) => (
                    <tr key={idx}>
                      <td className="py-3 font-mono tabular-nums">{idx + 1}</td>
                      <td className="py-3 text-slate-900 font-medium">{item.description}</td>
                      <td className="py-3 font-mono text-slate-600">{item.sac_code}</td>
                      <td className="py-3 text-right font-mono tabular-nums">{item.quantity}</td>
                      <td className="py-3 text-right font-mono tabular-nums">
                        {formatINR(item.unit_price, true)}
                      </td>
                      <td className="py-3 text-right font-mono font-semibold tabular-nums">
                        {formatINR(item.amount, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex flex-col sm:flex-row justify-between gap-6 pt-4 border-t border-slate-200">
                <div className="text-xs text-slate-600 max-w-sm">
                  <p className="font-semibold text-slate-800 mb-1">Amount in Words</p>
                  <p>{numberToIndianWords(previewInvoice.total_amount)}</p>
                  {previewInvoice.payment_reference && (
                    <p className="font-mono text-emerald-700 mt-3">
                      Payment Ref: {previewInvoice.payment_reference}
                    </p>
                  )}
                  {previewInvoice.notes && (
                    <p className="mt-3 text-slate-500">{previewInvoice.notes}</p>
                  )}
                </div>

                <div className="w-full sm:w-64 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Taxable Value</span>
                    <span className="font-mono tabular-nums">
                      {formatINR(previewInvoice.subtotal, true)}
                    </span>
                  </div>
                  {previewInvoice.tax_type === 'INTRA_STATE' ? (
                    <>
                      <div className="flex justify-between">
                        <span className="text-slate-600">CGST ({previewInvoice.cgst_rate}%)</span>
                        <span className="font-mono tabular-nums">
                          {formatINR(previewInvoice.cgst_amount, true)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600">SGST ({previewInvoice.sgst_rate}%)</span>
                        <span className="font-mono tabular-nums">
                          {formatINR(previewInvoice.sgst_amount, true)}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="flex justify-between">
                      <span className="text-slate-600">IGST ({previewInvoice.igst_rate}%)</span>
                      <span className="font-mono tabular-nums">
                        {formatINR(previewInvoice.igst_amount, true)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-base font-bold text-slate-900 pt-2 border-t border-slate-300">
                    <span>Grand Total</span>
                    <span className="font-mono tabular-nums">
                      {formatINR(previewInvoice.total_amount, true)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-10 pt-4 border-t border-slate-200 flex items-end justify-between text-[11px] text-slate-500">
                <span>Computer-generated GST Tax Invoice · {API_CONFIG.seller.email}</span>
                <span className="font-semibold text-slate-800">
                  For {API_CONFIG.seller.legalName}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mark Paid Modal */}
      {markPaidTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl bg-[#0D1629] border border-[#1E2D4A] p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-white mb-1">Mark Invoice as Paid</h3>
            <p className="text-xs text-slate-400 mb-4 font-mono">
              {markPaidTarget.invoice_number} · {formatINR(markPaidTarget.total_amount, true)}
            </p>
            <form onSubmit={handleConfirmPaid} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  NEFT / RTGS / UPI Reference (Optional)
                </label>
                <input
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  placeholder="e.g., NEFT-UTR-4120987654"
                  className="w-full px-3 py-2 text-sm font-mono bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMarkPaidTarget(null)}
                  className="px-4 py-2 text-sm text-slate-300 bg-[#16233D] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg"
                >
                  Confirm Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete GST Invoice?"
        message={`Permanently delete invoice ${deleteTarget?.invoice_number} (${deleteTarget?.client_name})?`}
        confirmLabel="Delete"
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
