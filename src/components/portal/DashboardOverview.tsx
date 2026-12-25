import { AlertTriangle, ArrowRight, IndianRupee } from 'lucide-react';
import { DashboardSummary, Invoice, Quotation } from '../../types';
import { SERVICE_PILLARS } from '../../data/seedData';
import { formatDate, formatINR } from '../../utils/formatters';

interface DashboardOverviewProps {
  summary: DashboardSummary;
  quotations: Quotation[];
  invoices: Invoice[];
  onNavigate: (tab: string, filter?: string) => void;
}

export function DashboardOverview({
  summary,
  quotations,
  invoices,
  onNavigate,
}: DashboardOverviewProps) {
  const { kpis, expiry_buckets, pillar_arr } = summary;

  const kpiCards = [
    {
      label: 'Active Clients',
      value: String(kpis.active_clients),
      hint: 'Registered enterprises',
      tab: 'clients',
    },
    {
      label: 'Active Annual Services',
      value: String(kpis.active_annual_services),
      hint: 'Annual AMC contracts',
      tab: 'clients',
    },
    {
      label: 'Upcoming Renewals',
      value: String(kpis.upcoming_renewals_30),
      hint: 'Expiring next 30 days',
      tab: 'renewals',
      filter: '30d',
      warn: kpis.upcoming_renewals_30 > 0,
    },
    {
      label: 'Annual Recurring Revenue',
      value: formatINR(kpis.total_arr_inr),
      hint: 'Annualized INR run rate',
      tab: 'renewals',
      filter: 'all',
    },
    {
      label: 'Pending Quotations',
      value: String(kpis.pending_quotations),
      hint: 'New, reviewed & quoted',
      tab: 'quotations',
    },
    {
      label: 'Paid GST Invoices',
      value: String(kpis.paid_gst_invoices),
      hint: `${formatINR(kpis.paid_revenue_inr)} collected`,
      tab: 'invoices',
    },
  ];

  const totalAlerts =
    expiry_buckets.overdue +
    expiry_buckets.days_1 +
    expiry_buckets.days_7 +
    expiry_buckets.days_15 +
    expiry_buckets.days_30;

  const maxPillarArr = Math.max(
    1,
    ...SERVICE_PILLARS.map((p) => pillar_arr[p.id] || 0)
  );

  const alertBuckets = [
    { label: 'Overdue', count: expiry_buckets.overdue, filter: 'overdue', tone: 'text-red-400 border-red-800/70 bg-red-950/35' },
    { label: 'Next 1 Day', count: expiry_buckets.days_1, filter: '1d', tone: 'text-red-300 border-red-900/60 bg-red-950/25' },
    { label: 'Next 7 Days', count: expiry_buckets.days_7, filter: '7d', tone: 'text-amber-300 border-amber-800/60 bg-amber-950/25' },
    { label: 'Next 15 Days', count: expiry_buckets.days_15, filter: '15d', tone: 'text-amber-200 border-amber-900/50 bg-amber-950/20' },
    { label: 'Next 30 Days', count: expiry_buckets.days_30, filter: '30d', tone: 'text-blue-300 border-blue-900/60 bg-blue-950/25' },
  ];

  return (
    <div className="space-y-6">
      {/* Expiry Alert Banner */}
      {totalAlerts > 0 && (
        <div className="rounded-xl bg-[#10182B] border border-amber-700/45 p-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Renewal attention required ({totalAlerts} contract{totalAlerts === 1 ? '' : 's'})
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Review services expiring within 30, 15, 7, and 1 day or past due to send reminders.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {alertBuckets.map((b) => (
                <button
                  key={b.filter}
                  type="button"
                  onClick={() => onNavigate('renewals', b.filter)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-opacity hover:opacity-90 whitespace-nowrap shrink-0 tabular-nums ${b.tone}`}
                >
                  {b.label}: <span className="font-mono font-semibold">{b.count}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {kpiCards.map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => onNavigate(card.tab, card.filter)}
            className="text-left rounded-xl bg-[#0D1629] border border-[#1E2D4A] hover:border-blue-500/50 p-5 transition-colors group"
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-xs font-medium text-slate-400">{card.label}</span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-blue-400 transition-colors" />
            </div>
            <p
              className={`font-mono text-2xl sm:text-3xl font-semibold tabular-nums tracking-tight ${
                card.warn ? 'text-amber-300' : 'text-white'
              }`}
            >
              {card.value}
            </p>
            <p className="text-xs text-slate-400 mt-1.5">{card.hint}</p>
          </button>
        ))}
      </div>

      {/* Pillar ARR Distribution & Recent Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 rounded-xl bg-[#0D1629] border border-[#1E2D4A] p-6">
          <div className="flex items-center justify-between gap-4 mb-6">
            <div>
              <h3 className="text-base font-semibold text-white">
                Annual Recurring Revenue by Service Pillar
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Annualized across monthly, quarterly, and annual retainers (INR)
              </p>
            </div>
            <IndianRupee className="w-4 h-4 text-blue-400 shrink-0" />
          </div>

          <div className="space-y-4">
            {SERVICE_PILLARS.map((pillar) => {
              const value = pillar_arr[pillar.id] || 0;
              const pct = Math.round((value / maxPillarArr) * 100);
              return (
                <div key={pillar.id}>
                  <div className="flex items-center justify-between text-xs mb-1.5 gap-4">
                    <span className="text-slate-200 font-medium truncate">
                      {pillar.index}. {pillar.id}
                    </span>
                    <span className="font-mono font-semibold text-white tabular-nums shrink-0">
                      {formatINR(value)}
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-[#080F1E] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-500 rounded-full transition-all duration-300"
                      style={{ width: `${Math.max(value > 0 ? 4 : 0, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="xl:col-span-5 rounded-xl bg-[#0D1629] border border-[#1E2D4A] p-6 flex flex-col justify-between gap-6">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-white">Recent Quotations</h3>
              <button
                type="button"
                onClick={() => onNavigate('quotations')}
                className="text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap"
              >
                View all
              </button>
            </div>
            <div className="divide-y divide-[#1A2845]">
              {quotations.slice(0, 3).map((q) => (
                <div key={q.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">{q.company_name}</p>
                    <p className="text-xs text-slate-400 truncate">
                      {q.service_category} · {q.status}
                    </p>
                  </div>
                  <span className="font-mono text-xs text-slate-300 tabular-nums shrink-0">
                    {q.estimated_budget ? formatINR(q.estimated_budget) : 'TBD'}
                  </span>
                </div>
              ))}
              {quotations.length === 0 && (
                <p className="text-xs text-slate-400 py-4">No quotation leads yet.</p>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-[#1A2845]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold text-white">Recent GST Invoices</h3>
              <button
                type="button"
                onClick={() => onNavigate('invoices')}
                className="text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap"
              >
                Open billing
              </button>
            </div>
            <div className="divide-y divide-[#1A2845]">
              {invoices.slice(0, 2).map((inv) => (
                <div key={inv.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-mono text-blue-400 tabular-nums">
                      {inv.invoice_number}
                    </p>
                    <p className="text-xs text-slate-300 truncate">
                      {inv.client_name} · {formatDate(inv.issue_date)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-xs font-semibold text-white tabular-nums">
                      {formatINR(inv.total_amount)}
                    </p>
                    <p
                      className={`text-[11px] font-medium ${
                        inv.status === 'Paid' ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {inv.status}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
