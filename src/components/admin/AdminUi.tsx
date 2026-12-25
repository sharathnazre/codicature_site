import React from 'react';
import { X, AlertCircle, CheckCircle2 } from 'lucide-react';

export const inputCls =
  'w-full rounded-xl border border-[#1D1D1F]/12 bg-white px-3.5 py-2.5 text-sm text-[#1D1D1F] placeholder:text-[#6E6E73]/70 focus:border-[#007AFF] focus:outline-none focus:ring-2 focus:ring-[#007AFF]/15 transition';

export const selectCls = inputCls;

export const textareaCls = `${inputCls} resize-y`;

export const labelCls =
  'block text-xs font-semibold text-[#1D1D1F]/75 mb-1.5 tracking-[0.01em]';

export const btnPrimaryCls =
  'inline-flex items-center justify-center gap-2 rounded-full bg-[#123B5D] hover:bg-[#0D2B45] px-4 py-2 text-sm font-semibold text-white transition whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';

export const btnAccentCls =
  'inline-flex items-center justify-center gap-2 rounded-full bg-[#007AFF] hover:bg-[#0063CC] px-4 py-2 text-sm font-semibold text-white transition whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';

export const btnSecondaryCls =
  'inline-flex items-center justify-center gap-2 rounded-full border border-[#1D1D1F]/15 bg-white hover:bg-[#F5F5F7] px-4 py-2 text-sm font-medium text-[#1D1D1F] transition whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';

export const btnDangerCls =
  'inline-flex items-center justify-center gap-2 rounded-full bg-[#DC2626] hover:bg-[#B91C1C] px-4 py-2 text-sm font-semibold text-white transition whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer';

export const btnIconCls =
  'inline-flex items-center justify-center rounded-lg p-1.5 text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-[#F5F5F7] transition cursor-pointer';

export const cardCls =
  'rounded-2xl border border-[#1D1D1F]/8 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]';

export function statusColor(status: string): string {
  const s = (status || '').toLowerCase();
  if (
    s.includes('paid') ||
    s === 'active' ||
    s === 'published' ||
    s === 'renewed' ||
    s === 'completed' ||
    s === 'resolved' ||
    s === 'accepted' ||
    s === 'converted' ||
    s === 'sent' && false
  ) {
    return 'text-[#15803D]';
  }
  if (
    s.includes('overdue') ||
    s.includes('expired') ||
    s.includes('rejected') ||
    s.includes('failed') ||
    s.includes('cancelled') ||
    s.includes('urgent')
  ) {
    return 'text-[#B91C1C]';
  }
  if (
    s.includes('partial') ||
    s.includes('pending') ||
    s.includes('expiring') ||
    s.includes('awaiting') ||
    s.includes('upcoming') ||
    s.includes('progress') ||
    s.includes('scheduled') ||
    s.includes('draft') ||
    s.includes('high')
  ) {
    return 'text-[#B45309]';
  }
  return 'text-[#123B5D]';
}

export function StatusText({ status }: { status: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${statusColor(status)}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {status}
    </span>
  );
}

export function SectionHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-[#1D1D1F]">{title}</h2>
        {description && <p className="text-sm text-[#6E6E73] mt-1">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function ModalShell({
  open,
  title,
  subtitle,
  onClose,
  size = 'lg',
  children,
  footer,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  size?: 'md' | 'lg' | 'xl' | 'full';
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  if (!open) return null;
  const maxW =
    size === 'md'
      ? 'max-w-lg'
      : size === 'lg'
        ? 'max-w-2xl'
        : size === 'xl'
          ? 'max-w-4xl'
          : 'max-w-6xl';
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1D1D1F]/45 backdrop-blur-sm p-3 sm:p-5 no-print"
      role="dialog"
      aria-modal="true"
    >
      <div className={`w-full ${maxW} max-h-[92vh] flex flex-col rounded-3xl bg-white border border-[#1D1D1F]/10 shadow-2xl overflow-hidden`}>
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-[#1D1D1F]/8 shrink-0">
          <div>
            <h3 className="text-lg font-bold text-[#1D1D1F]">{title}</h3>
            {subtitle && <p className="text-xs text-[#6E6E73] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-[#6E6E73] hover:text-[#1D1D1F] hover:bg-[#F5F5F7] transition cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && (
          <div className="px-6 py-4 bg-[#F5F5F7]/70 border-t border-[#1D1D1F]/8 flex flex-wrap items-center justify-end gap-2.5 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function AdminConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ModalShell
      open={open}
      title={title}
      onClose={onCancel}
      size="md"
      footer={
        <>
          <button type="button" onClick={onCancel} className={btnSecondaryCls}>
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={danger ? btnDangerCls : btnPrimaryCls}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="text-sm text-[#1D1D1F]/80 leading-relaxed">{message}</p>
    </ModalShell>
  );
}

export function InlineNotice({
  notice,
  onDismiss,
}: {
  notice: { type: 'success' | 'error'; text: string } | null;
  onDismiss?: () => void;
}) {
  if (!notice) return null;
  const isErr = notice.type === 'error';
  return (
    <div
      className={`mb-5 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
        isErr
          ? 'border-[#DC2626]/20 bg-[#FEF2F2] text-[#991B1B]'
          : 'border-[#16A34A]/20 bg-[#F0FDF4] text-[#166534]'
      }`}
    >
      <div className="flex items-center gap-2.5">
        {isErr ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
        <span>{notice.text}</span>
      </div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="opacity-70 hover:opacity-100 cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-[#1D1D1F]/15 bg-[#F5F5F7]/40 px-6 py-12 text-center">
      <h4 className="text-base font-semibold text-[#1D1D1F]">{title}</h4>
      <p className="text-sm text-[#6E6E73] mt-1 max-w-md mx-auto">{description}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

export function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}_${Date.now().toString(36)}`;
}
