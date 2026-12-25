import React, { useMemo, useState } from 'react';
import {
  Bell,
  ExternalLink,
  FilePlus2,
  Mail,
  MessageSquare,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { ClientService, NotificationChannel, NotificationLog } from '../../types';
import {
  buildWhatsAppUrl,
  formatDate,
  formatINR,
} from '../../utils/formatters';
import { apiClient } from '../../services/apiClient';

export interface RenewalRow extends ClientService {
  company_name: string;
  contact_person: string;
  email: string;
  phone: string;
  state_code: string;
  state_name: string;
  gstin: string;
  days_remaining: number;
}

interface RenewalsCenterProps {
  renewals: RenewalRow[];
  notifications: NotificationLog[];
  activeFilter: string;
  onFilterChange: (filter: string) => void;
  onRefresh: () => Promise<void>;
  onCreateInvoiceFromService: (row: RenewalRow) => void;
  onToast: (msg: string) => void;
}

const FILTER_TABS = [
  { id: 'all', label: 'All' },
  { id: 'overdue', label: 'Overdue' },
  { id: '1d', label: 'Next 1d' },
  { id: '7d', label: 'Next 7d' },
  { id: '15d', label: 'Next 15d' },
  { id: '30d', label: 'Next 30d' },
  { id: 'active', label: 'Active' },
  { id: 'renewed', label: 'Renewed' },
];

export function RenewalsCenter({
  renewals,
  notifications,
  activeFilter,
  onFilterChange,
  onRefresh,
  onCreateInvoiceFromService,
  onToast,
}: RenewalsCenterProps) {
  const [subTab, setSubTab] = useState<'queue' | 'logs'>('queue');
  const [search, setSearch] = useState('');
  const [reminderTarget, setReminderTarget] = useState<RenewalRow | null>(null);
  const [channel, setChannel] = useState<NotificationChannel>('WhatsApp');
  const [recipient, setRecipient] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const visibleRenewals = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return renewals;
    return renewals.filter(
      (r) =>
        r.company_name.toLowerCase().includes(q) ||
        r.service_name.toLowerCase().includes(q) ||
        r.pillar.toLowerCase().includes(q) ||
        r.contact_person.toLowerCase().includes(q)
    );
  }, [renewals, search]);

  const openReminder = (row: RenewalRow, defaultChannel: NotificationChannel = 'WhatsApp') => {
    const windowLabel =
      row.days_remaining < 0
        ? `overdue by ${Math.abs(row.days_remaining)} day(s)`
        : row.days_remaining === 0
          ? 'expiring today'
          : `expiring in ${row.days_remaining} day(s)`;

    setReminderTarget(row);
    setChannel(defaultChannel);
    setRecipient(defaultChannel === 'Email' ? row.email : row.phone);
    setSubject(`Renewal Reminder — ${row.service_name}`);
    setMessage(
      `Hello ${row.contact_person}, your codiCature service "${row.service_name}" (${formatINR(
        row.charge_inr
      )} + GST) for ${row.company_name} is ${windowLabel} on ${formatDate(
        row.expiry_date
      )}. Please confirm renewal PO so we can issue the GST Tax Invoice and keep your SLA uninterrupted.`
    );
  };

  const switchChannel = (next: NotificationChannel) => {
    setChannel(next);
    if (!reminderTarget) return;
    setRecipient(next === 'Email' ? reminderTarget.email : reminderTarget.phone);
  };

  const handleLogReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reminderTarget) return;
    setSending(true);
    try {
      const triggerWindow =
        reminderTarget.days_remaining < 0
          ? 'Overdue'
          : reminderTarget.days_remaining <= 1
            ? '1 Day'
            : reminderTarget.days_remaining <= 7
              ? '7 Days'
              : reminderTarget.days_remaining <= 15
                ? '15 Days'
                : reminderTarget.days_remaining <= 30
                  ? '30 Days'
                  : 'Manual';

      await apiClient.logNotification({
        service_id: reminderTarget.id,
        client_id: reminderTarget.client_id,
        company_name: reminderTarget.company_name,
        service_name: reminderTarget.service_name,
        channel,
        recipient: recipient.trim(),
        subject: subject.trim(),
        message: message.trim(),
        trigger_window: triggerWindow,
        status: 'Sent',
      });
      await onRefresh();
      setReminderTarget(null);
      onToast(`${channel} renewal reminder logged to notification_logs.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to log notification.');
    } finally {
      setSending(false);
    }
  };

  const handleRenew = async (row: RenewalRow) => {
    try {
      const newDate = await apiClient.renewService(row.id);
      await onRefresh();
      onToast(`Renewed "${row.service_name}" until ${formatDate(newDate)}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Renewal failed.');
    }
  };

  const statusClasses = (status: string) => {
    if (status === 'Overdue') return 'text-red-400';
    if (status === 'Expiring Soon') return 'text-amber-300';
    if (status === 'Renewed') return 'text-blue-400';
    return 'text-emerald-400';
  };

  return (
    <div className="space-y-5">
      {/* Sub-view switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 bg-[#0D1629] border border-[#1E2D4A] rounded-lg self-start">
          <button
            type="button"
            onClick={() => setSubTab('queue')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'queue' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Renewals Schedule ({renewals.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('logs')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'logs' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Notification Logs ({notifications.length})
          </button>
        </div>

        {subTab === 'queue' && (
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter client or service..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-[#0D1629] border border-[#1E2D4A] rounded-lg text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>
        )}
      </div>

      {subTab === 'queue' ? (
        <>
          {/* Filterable Window Segmented Bar */}
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTER_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onFilterChange(t.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  activeFilter === t.id
                    ? 'bg-blue-600/20 border-blue-500/70 text-blue-300'
                    : 'bg-[#0D1629] border-[#1E2D4A] text-slate-400 hover:text-white hover:border-[#2C426B]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Renewals Table */}
          <div className="rounded-xl bg-[#0D1629] border border-[#1E2D4A] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-slate-400 border-b border-[#1A2845] bg-[#0A1224]">
                    <th className="py-3 px-4 font-medium">Client &amp; Service</th>
                    <th className="py-3 px-3 font-medium">Expiry Date</th>
                    <th className="py-3 px-3 font-medium text-right">Days</th>
                    <th className="py-3 px-3 font-medium">Status</th>
                    <th className="py-3 px-3 font-medium text-right">Renewal Fee (₹)</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#15223B]">
                  {visibleRenewals.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-400">
                        No services match this renewal window filter.
                      </td>
                    </tr>
                  ) : (
                    visibleRenewals.map((row) => (
                      <tr key={row.id} className="hover:bg-[#111D36] transition-colors">
                        <td className="py-3.5 px-4">
                          <p className="text-sm font-medium text-white">{row.service_name}</p>
                          <p className="text-xs text-slate-400 mt-0.5">
                            {row.company_name} · {row.contact_person}
                          </p>
                        </td>
                        <td className="py-3.5 px-3 font-mono text-slate-200 tabular-nums whitespace-nowrap">
                          {formatDate(row.expiry_date)}
                        </td>
                        <td
                          className={`py-3.5 px-3 font-mono font-semibold text-right tabular-nums whitespace-nowrap ${
                            row.days_remaining < 0
                              ? 'text-red-400'
                              : row.days_remaining <= 7
                                ? 'text-amber-300'
                                : 'text-slate-300'
                          }`}
                        >
                          {row.days_remaining < 0
                            ? `${Math.abs(row.days_remaining)}d ago`
                            : `${row.days_remaining}d`}
                        </td>
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <span className={`font-medium ${statusClasses(row.status)}`}>
                            {row.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 font-mono text-white font-medium text-right tabular-nums whitespace-nowrap">
                          {formatINR(row.charge_inr)}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openReminder(row, 'WhatsApp')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-300 bg-[#142340] hover:bg-[#1B3058] rounded-md transition-colors"
                              title="Send Email / WhatsApp reminder"
                            >
                              <Bell className="w-3.5 h-3.5" />
                              Remind
                            </button>
                            <button
                              type="button"
                              onClick={() => onCreateInvoiceFromService(row)}
                              className="p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-[#16233D]"
                              title="Create Draft GST Invoice"
                            >
                              <FilePlus2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRenew(row)}
                              className="p-1.5 text-slate-400 hover:text-emerald-400 rounded-md hover:bg-emerald-950/30"
                              title="Mark Renewed & Extend Date"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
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
        </>
      ) : (
        /* Notification Logs History Table */
        <div className="rounded-xl bg-[#0D1629] border border-[#1E2D4A] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-[#1A2845] bg-[#0A1224]">
                  <th className="py-3 px-4 font-medium">Logged At</th>
                  <th className="py-3 px-3 font-medium">Channel &amp; Window</th>
                  <th className="py-3 px-3 font-medium">Client / Recipient</th>
                  <th className="py-3 px-4 font-medium">Subject &amp; Message</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#15223B]">
                {notifications.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      No reminder notifications logged yet.
                    </td>
                  </tr>
                ) : (
                  notifications.map((log) => (
                    <tr key={log.id} className="hover:bg-[#111D36] transition-colors align-top">
                      <td className="py-3.5 px-4 font-mono text-slate-300 tabular-nums whitespace-nowrap">
                        {formatDate(log.sent_at)}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <p className="text-white font-medium">{log.channel}</p>
                        <p className="text-slate-400">{log.trigger_window}</p>
                      </td>
                      <td className="py-3.5 px-3">
                        <p className="text-white font-medium">{log.company_name || '—'}</p>
                        <p className="font-mono text-slate-400">{log.recipient}</p>
                      </td>
                      <td className="py-3.5 px-4 max-w-md">
                        <p className="text-slate-100 font-medium">{log.subject}</p>
                        <p className="text-slate-400 mt-0.5 line-clamp-2">{log.message}</p>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-emerald-400 font-medium">
                        {log.status}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Reminder Composer Modal */}
      {reminderTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl bg-[#0D1629] border border-[#1E2D4A] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-lg font-bold text-white">Send Renewal Reminder</h3>
                <p className="text-xs text-slate-400">{reminderTarget.company_name}</p>
              </div>
              <button
                type="button"
                onClick={() => setReminderTarget(null)}
                className="p-1 text-slate-400 hover:text-white rounded-md"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleLogReminder} className="space-y-4">
              <div className="flex items-center gap-1 p-1 bg-[#080F1E] border border-[#1E2D4A] rounded-lg">
                <button
                  type="button"
                  onClick={() => switchChannel('WhatsApp')}
                  className={`flex-1 inline-flex items-center justify-center gap-2 py-2 text-xs font-medium rounded-md transition-colors ${
                    channel === 'WhatsApp'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  WhatsApp
                </button>
                <button
                  type="button"
                  onClick={() => switchChannel('Email')}
                  className={`flex-1 inline-flex items-center justify-center gap-2 py-2 text-xs font-medium rounded-md transition-colors ${
                    channel === 'Email'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Mail className="w-3.5 h-3.5" />
                  Email
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Recipient</label>
                <input
                  required
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Subject</label>
                <input
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Message</label>
                <textarea
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <a
                  href={
                    channel === 'Email'
                      ? `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent(
                          subject
                        )}&body=${encodeURIComponent(message)}`
                      : buildWhatsAppUrl(recipient, message)
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300"
                >
                  Open in {channel}
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setReminderTarget(null)}
                    className="px-4 py-2 text-sm text-slate-300 bg-[#16233D] hover:bg-[#1E2F52] rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={sending}
                    className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg"
                  >
                    {sending ? 'Logging...' : 'Log Reminder'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
