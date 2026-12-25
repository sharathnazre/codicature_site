import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import { AlertTriangle, ArrowRight } from 'lucide-react';
import { EnterpriseStoreState, ModuleKey } from '../../types/enterprise';
import { formatINR } from '../../services/platformStore';
import { diffDaysFromToday } from '../../utils/formatters';
import { btnSecondaryCls, cardCls, SectionHeader, selectCls } from './AdminUi';

const CHART_COLORS = ['#123B5D', '#007AFF', '#8B5CF6', '#34C759', '#FFC72C'];

export function DashboardPanel({
  state,
  onJump,
}: {
  state: EnterpriseStoreState;
  onJump: (mod: ModuleKey) => void;
}) {
  const [clientFilter, setClientFilter] = useState<string>('All');

  const filteredInvoices = useMemo(
    () =>
      clientFilter === 'All'
        ? state.invoices
        : state.invoices.filter((i) => String(i.client_id) === clientFilter),
    [state.invoices, clientFilter]
  );

  const filteredSubs = useMemo(
    () =>
      clientFilter === 'All'
        ? state.subscriptions
        : state.subscriptions.filter((s) => String(s.client_id) === clientFilter),
    [state.subscriptions, clientFilter]
  );

  const revenueExclTax = useMemo(
    () =>
      filteredInvoices
        .filter((i) => i.status !== 'Cancelled' && i.document_type !== 'Credit Note' && i.document_type !== 'Proforma Invoice')
        .reduce((s, i) => s + i.subtotal, 0),
    [filteredInvoices]
  );

  const totalCollected = useMemo(
    () =>
      state.payments
        .filter((p) => clientFilter === 'All' || String(p.client_id) === clientFilter)
        .reduce((s, p) => s + p.amount, 0),
    [state.payments, clientFilter]
  );

  const totalOutstanding = useMemo(
    () =>
      filteredInvoices
        .filter((i) => i.status !== 'Cancelled' && i.status !== 'Paid' && i.document_type !== 'Proforma Invoice')
        .reduce((s, i) => s + i.balance_due, 0),
    [filteredInvoices]
  );

  const totalExpenses = useMemo(
    () =>
      state.expenses
        .filter((e) => clientFilter === 'All' || String(e.client_id) === clientFilter)
        .reduce((s, e) => s + e.amount_inr, 0),
    [state.expenses, clientFilter]
  );

  const grossProfit = revenueExclTax - totalExpenses;

  const arr = useMemo(
    () =>
      filteredSubs.reduce((sum, s) => {
        const mult = s.billing_frequency === 'Monthly' ? 12 : s.billing_frequency === 'Quarterly' ? 4 : s.billing_frequency === 'Half-yearly' ? 2 : s.billing_frequency === 'Biennially' ? 0.5 : 1;
        return sum + (s.selling_price + s.amc_fee - s.discount) * mult;
      }, 0),
    [filteredSubs]
  );

  const upcoming30 = filteredSubs.filter((s) => {
    const d = diffDaysFromToday(s.expiry_date);
    return d >= 0 && d <= 30 && s.renewal_status !== 'Renewed';
  });
  const overdueSubs = filteredSubs.filter(
    (s) => diffDaysFromToday(s.expiry_date) < 0 && s.renewal_status !== 'Renewed'
  );

  // Chart 1: Revenue vs Expenses vs Collected
  const financeBarData = [
    { name: 'Billed (Excl. Tax)', value: Math.round(revenueExclTax) },
    { name: 'Collected', value: Math.round(totalCollected) },
    { name: 'Outstanding', value: Math.round(totalOutstanding) },
    { name: 'Expenses', value: Math.round(totalExpenses) },
    { name: 'Gross Profit', value: Math.round(Math.max(0, grossProfit)) },
  ];

  // Chart 2: Upcoming renewals by month
  const renewalMonthData = useMemo(() => {
    const buckets: Record<string, number> = {};
    filteredSubs.forEach((s) => {
      const m = (s.expiry_date || '').slice(0, 7) || 'TBD';
      buckets[m] = (buckets[m] || 0) + s.selling_price + s.amc_fee;
    });
    return Object.entries(buckets)
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(0, 6)
      .map(([month, value]) => ({ month, value: Math.round(value) }));
  }, [filteredSubs]);

  // Chart 3: Invoice status breakdown
  const statusPieData = useMemo(() => {
    const map: Record<string, number> = {};
    filteredInvoices.forEach((i) => {
      map[i.status] = (map[i.status] || 0) + 1;
    });
    return Object.entries(map).map(([name, value]) => ({ name, value }));
  }, [filteredInvoices]);

  const kpis = [
    { label: 'Active Clients', value: String(state.clients.filter((c) => c.status === 'Active').length), sub: `${state.clients.length} total`, mod: 'clients' as ModuleKey },
    { label: 'Active Subscriptions', value: String(filteredSubs.length), sub: `ARR ${formatINR(arr)}`, mod: 'subscriptions' as ModuleKey },
    { label: 'Upcoming Renewals (30d)', value: String(upcoming30.length), sub: `${overdueSubs.length} overdue`, mod: 'renewals' as ModuleKey },
    { label: 'MRR (Estimate)', value: formatINR(arr / 12), sub: 'Recurring services + AMC', mod: 'subscriptions' as ModuleKey },
    { label: 'Revenue (Excl. Tax)', value: formatINR(revenueExclTax), sub: `Collected ${formatINR(totalCollected)}`, mod: 'invoices' as ModuleKey },
    { label: 'Outstanding Balance', value: formatINR(totalOutstanding), sub: `${state.quotations.filter((q) => q.status === 'Sent' || q.status === 'Draft').length} open quotes`, mod: 'invoices' as ModuleKey },
    { label: 'Direct Expenses', value: formatINR(totalExpenses), sub: `${state.expenses.length} entries`, mod: 'expenses' as ModuleKey },
    { label: 'Gross Profit', value: formatINR(grossProfit), sub: 'Excl. tax minus expenses', mod: 'reports' as ModuleKey },
  ];

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Executive Overview"
        description="Live business metrics across CRM, renewals, AMC contracts, and GST billing."
        actions={
          <select
            className={`${selectCls} w-auto`}
            value={clientFilter}
            onChange={(e) => setClientFilter(e.target.value)}
          >
            <option value="All">All Clients</option>
            {state.clients.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.organization_name}
              </option>
            ))}
          </select>
        }
      />

      {/* Alert Banner if overdue or upcoming renewals */}
      {(overdueSubs.length > 0 || upcoming30.length > 0) && (
        <div className="rounded-2xl border border-[#FFC72C]/50 bg-[#FFFBEB] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
            <div className="text-sm text-[#78350F]">
              <strong>Renewal attention needed:</strong> {overdueSubs.length} overdue and {upcoming30.length} expiring within the next 30 days. Remember to confirm vendor renewals separately after client payment.
            </div>
          </div>
          <button type="button" onClick={() => onJump('renewals')} className={btnSecondaryCls}>
            Review Renewals <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((k) => (
          <button
            key={k.label}
            type="button"
            onClick={() => onJump(k.mod)}
            className={`${cardCls} p-5 text-left hover:border-[#007AFF]/40 transition cursor-pointer`}
          >
            <div className="text-xs font-semibold text-[#6E6E73]">{k.label}</div>
            <div className="text-2xl font-bold font-mono tracking-tight text-[#1D1D1F] mt-2">
              {k.value}
            </div>
            <div className="text-xs text-[#007AFF] font-medium mt-1">{k.sub}</div>
          </button>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className={`${cardCls} p-5 lg:col-span-7`}>
          <h3 className="text-sm font-bold text-[#1D1D1F] mb-4">Revenue, Collections & Gross Profit (INR)</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={financeBarData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#6E6E73' }} />
                <YAxis tick={{ fontSize: 11, fill: '#6E6E73' }} />
                <Tooltip formatter={(val: unknown) => formatINR(Number(val))} />
                <Bar dataKey="value" fill="#123B5D" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className={`${cardCls} p-5 lg:col-span-5`}>
          <h3 className="text-sm font-bold text-[#1D1D1F] mb-4">Invoice Status Breakdown</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={statusPieData} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={3}>
                  {statusPieData.map((_, i) => (
                    <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className={`${cardCls} p-5 lg:col-span-12`}>
          <h3 className="text-sm font-bold text-[#1D1D1F] mb-4">Upcoming Renewal Value by Month (INR)</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={renewalMonthData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#6E6E73' }} />
                <YAxis tick={{ fontSize: 11, fill: '#6E6E73' }} />
                <Tooltip formatter={(val: unknown) => formatINR(Number(val))} />
                <Bar dataKey="value" fill="#007AFF" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Quick Operational Pulse */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className={`${cardCls} p-5`}>
          <div className="text-xs font-semibold text-[#6E6E73]">Active Projects</div>
          <div className="text-xl font-bold font-mono text-[#1D1D1F] mt-1">
            {state.projects.filter((p) => p.status !== 'Completed' && p.status !== 'Cancelled').length}
          </div>
          <p className="text-xs text-[#6E6E73] mt-1">{state.amcContracts.filter((a) => a.status === 'Active').length} active AMC contracts</p>
        </div>
        <div className={`${cardCls} p-5`}>
          <div className="text-xs font-semibold text-[#6E6E73]">Open Website Enquiries</div>
          <div className="text-xl font-bold font-mono text-[#1D1D1F] mt-1">
            {state.enquiries.filter((e) => e.status === 'New' || e.status === 'Contacted').length}
          </div>
          <p className="text-xs text-[#6E6E73] mt-1">{state.enquiries.length} total enquiries</p>
        </div>
        <div className={`${cardCls} p-5`}>
          <div className="text-xs font-semibold text-[#6E6E73]">Open Support Tickets</div>
          <div className="text-xl font-bold font-mono text-[#1D1D1F] mt-1">
            {state.tickets.filter((t) => t.status !== 'Resolved' && t.status !== 'Closed').length}
          </div>
          <p className="text-xs text-[#6E6E73] mt-1">Internal operations queue</p>
        </div>
      </div>
    </div>
  );
}
