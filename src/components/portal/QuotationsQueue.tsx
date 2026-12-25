import React, { useMemo, useState } from 'react';
import { FilePlus2, Trash2, UserPlus, X } from 'lucide-react';
import { Quotation, QuotationStatus } from '../../types';
import { formatDate, formatINR } from '../../utils/formatters';
import { apiClient } from '../../services/apiClient';
import { ConfirmModal } from '../ConfirmModal';

interface QuotationsQueueProps {
  quotations: Quotation[];
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
  onConvertedToClient: () => void;
  onConvertToInvoice: (q: Quotation) => void;
}

const STATUS_FILTERS: ('All' | QuotationStatus)[] = [
  'All',
  'New',
  'Reviewed',
  'Quoted',
  'Accepted',
  'Rejected',
];

export function QuotationsQueue({
  quotations,
  onRefresh,
  onToast,
  onConvertedToClient,
  onConvertToInvoice,
}: QuotationsQueueProps) {
  const [statusFilter, setStatusFilter] = useState<'All' | QuotationStatus>('All');
  const [selected, setSelected] = useState<Quotation | null>(null);
  const [editStatus, setEditStatus] = useState<QuotationStatus>('New');
  const [editBudget, setEditBudget] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Quotation | null>(null);

  const filtered = useMemo(() => {
    if (statusFilter === 'All') return quotations;
    return quotations.filter((q) => q.status === statusFilter);
  }, [quotations, statusFilter]);

  const openEditor = (q: Quotation) => {
    setSelected(q);
    setEditStatus(q.status);
    setEditBudget(q.estimated_budget !== null ? String(q.estimated_budget) : '');
    setEditNotes(q.internal_notes || '');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    try {
      await apiClient.updateQuotation(
        selected.id,
        editStatus,
        editNotes.trim(),
        editBudget ? Number(editBudget) : null
      );
      await onRefresh();
      setSelected(null);
      onToast(`Quotation ${selected.reference_no} updated.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update quotation.');
    } finally {
      setSaving(false);
    }
  };

  const handleConvert = async (q: Quotation) => {
    try {
      await apiClient.convertQuotationToClient(q.id);
      await onRefresh();
      onToast(`Converted "${q.company_name}" into the Client Registry.`);
      onConvertedToClient();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Conversion failed.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiClient.deleteQuotation(deleteTarget.id);
      await onRefresh();
      onToast(`Removed quotation ${deleteTarget.reference_no}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setDeleteTarget(null);
    }
  };

  const statusTone = (status: QuotationStatus) => {
    if (status === 'New') return 'text-blue-400';
    if (status === 'Accepted') return 'text-emerald-400';
    if (status === 'Rejected') return 'text-red-400';
    return 'text-amber-300';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-1.5">
        {STATUS_FILTERS.map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              statusFilter === st
                ? 'bg-blue-600/20 border-blue-500/70 text-blue-300'
                : 'bg-[#0D1629] border-[#1E2D4A] text-slate-400 hover:text-white'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="rounded-xl bg-[#0D1629] border border-[#1E2D4A] p-12 text-center text-sm text-slate-400">
            No quotation requests in this status. New submissions from the public website Quote
            Form appear here automatically.
          </div>
        ) : (
          filtered.map((q) => (
            <div
              key={q.id}
              className="rounded-xl bg-[#0D1629] border border-[#1E2D4A] p-5 hover:border-[#2C426B] transition-colors"
            >
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs mb-1.5">
                    <span className="font-mono text-blue-400 tabular-nums">{q.reference_no}</span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className={`font-semibold ${statusTone(q.status)}`}>{q.status}</span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="text-slate-400">{formatDate(q.created_at)}</span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="text-slate-400">
                      {q.state_code} - {q.state_name}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-white">{q.company_name}</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {q.lead_name} · {q.email} · <span className="font-mono">{q.phone}</span>
                  </p>
                  <p className="text-xs font-medium text-blue-300 mt-2">{q.service_category}</p>
                  <p className="text-sm text-slate-300 leading-relaxed mt-1.5">{q.project_scope}</p>
                  {q.internal_notes && (
                    <p className="text-xs text-slate-400 mt-2 pt-2 border-t border-[#182642]">
                      Notes: {q.internal_notes}
                    </p>
                  )}
                </div>

                <div className="flex lg:flex-col items-center lg:items-end justify-between gap-3 shrink-0">
                  <div className="text-left lg:text-right">
                    <p className="text-xs text-slate-400">Estimated Budget</p>
                    <p className="font-mono text-base font-semibold text-white tabular-nums">
                      {q.estimated_budget ? formatINR(q.estimated_budget) : 'TBD'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditor(q)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#16233D] hover:bg-[#1E2F52] rounded-lg transition-colors whitespace-nowrap"
                    >
                      Manage
                    </button>
                    <button
                      type="button"
                      onClick={() => onConvertToInvoice(q)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-emerald-300 bg-emerald-950/50 hover:bg-emerald-900/50 rounded-lg transition-colors whitespace-nowrap"
                      title="Convert quote directly into GST Tax Invoice"
                    >
                      <FilePlus2 className="w-3.5 h-3.5" />
                      Invoice
                    </button>
                    {!q.converted_client_id && q.status !== 'Rejected' && (
                      <button
                        type="button"
                        onClick={() => handleConvert(q)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        Client
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(q)}
                      className="p-1.5 text-slate-400 hover:text-red-400 rounded-lg hover:bg-red-950/30 transition-colors"
                      title="Delete lead"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Manage Quotation Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl bg-[#0D1629] border border-[#1E2D4A] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-lg font-bold text-white">Manage Quotation</h3>
                <p className="text-xs text-slate-400 font-mono">
                  {selected.reference_no} · {selected.company_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="p-1 text-slate-400 hover:text-white rounded-md"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as QuotationStatus)}
                  className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                >
                  {(['New', 'Reviewed', 'Quoted', 'Accepted', 'Rejected'] as QuotationStatus[]).map(
                    (st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Estimated Budget (₹ INR)
                </label>
                <input
                  type="number"
                  min="0"
                  step="1000"
                  value={editBudget}
                  onChange={(e) => setEditBudget(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Internal Notes
                </label>
                <textarea
                  rows={3}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Call notes, site visit date, or pricing revisions..."
                  className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="px-4 py-2 text-sm text-slate-300 bg-[#16233D] hover:bg-[#1E2F52] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg"
                >
                  {saving ? 'Saving...' : 'Save Update'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Quotation Lead?"
        message={`Remove quotation ${deleteTarget?.reference_no} (${deleteTarget?.company_name}) from the queue?`}
        confirmLabel="Delete"
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
