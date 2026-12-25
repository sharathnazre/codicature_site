import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Edit3,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { BillingCycle, Client, ClientService, ClientStatus, ServicePillar } from '../../types';
import { SERVICE_PILLARS } from '../../data/seedData';
import {
  INDIAN_STATES,
  SAC_CODES,
  addDaysISO,
  formatDate,
  formatINR,
  getStateNameByCode,
  isValidEmail,
  isValidGSTIN,
  todayISO,
} from '../../utils/formatters';
import { apiClient } from '../../services/apiClient';
import { ConfirmModal } from '../ConfirmModal';

interface ClientsRegistryProps {
  clients: Client[];
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

const emptyClientForm = {
  id: undefined as number | undefined,
  company_name: '',
  contact_person: '',
  email: '',
  phone: '',
  gstin: '',
  billing_address: '',
  city: '',
  state_code: '33',
  status: 'Active' as ClientStatus,
};

const emptyServiceForm = {
  id: undefined as number | undefined,
  client_id: 0,
  pillar: 'Website & App Building' as ServicePillar,
  service_name: '',
  description: '',
  start_date: todayISO(),
  expiry_date: addDaysISO(365),
  billing_cycle: 'Annual' as BillingCycle,
  charge_inr: '',
  sac_code: '998314',
  auto_renew: true,
};

export function ClientsRegistry({ clients, onRefresh, onToast }: ClientsRegistryProps) {
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState('all');
  const [expandedId, setExpandedId] = useState<number | null>(clients[0]?.id ?? null);

  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [clientForm, setClientForm] = useState(emptyClientForm);
  const [clientError, setClientError] = useState('');
  const [saving, setSaving] = useState(false);

  const [serviceModalOpen, setServiceModalOpen] = useState(false);
  const [serviceForm, setServiceForm] = useState(emptyServiceForm);
  const [serviceError, setServiceError] = useState('');

  const [confirmState, setConfirmState] = useState<{
    type: 'client' | 'service';
    id: number;
    label: string;
  } | null>(null);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((c) => {
      if (stateFilter !== 'all' && c.state_code !== stateFilter) return false;
      if (!q) return true;
      return (
        c.company_name.toLowerCase().includes(q) ||
        c.contact_person.toLowerCase().includes(q) ||
        c.gstin.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q)
      );
    });
  }, [clients, search, stateFilter]);

  const openAddClient = () => {
    setClientForm(emptyClientForm);
    setClientError('');
    setClientModalOpen(true);
  };

  const openEditClient = (c: Client) => {
    setClientForm({
      id: c.id,
      company_name: c.company_name,
      contact_person: c.contact_person,
      email: c.email,
      phone: c.phone,
      gstin: c.gstin,
      billing_address: c.billing_address,
      city: c.city,
      state_code: c.state_code,
      status: c.status,
    });
    setClientError('');
    setClientModalOpen(true);
  };

  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setClientError('');
    if (!clientForm.company_name.trim() || !clientForm.contact_person.trim()) {
      setClientError('Company name and contact person are required.');
      return;
    }
    if (!isValidEmail(clientForm.email)) {
      setClientError('Please enter a valid email address.');
      return;
    }
    if (!isValidGSTIN(clientForm.gstin)) {
      setClientError('GSTIN must follow the 15-character Indian format (e.g., 33AAACK4821M1Z5).');
      return;
    }
    setSaving(true);
    try {
      const savedId = await apiClient.saveClient({
        ...clientForm,
        company_name: clientForm.company_name.trim(),
        contact_person: clientForm.contact_person.trim(),
        email: clientForm.email.trim(),
        phone: clientForm.phone.trim(),
        gstin: clientForm.gstin.trim().toUpperCase(),
        billing_address: clientForm.billing_address.trim(),
        city: clientForm.city.trim(),
        state_name: getStateNameByCode(clientForm.state_code),
      });
      await onRefresh();
      setExpandedId(savedId);
      setClientModalOpen(false);
      onToast(clientForm.id ? 'Client updated.' : 'New client added to registry.');
    } catch (err) {
      setClientError(err instanceof Error ? err.message : 'Unable to save client.');
    } finally {
      setSaving(false);
    }
  };

  const openAddService = (clientId: number) => {
    setServiceForm({ ...emptyServiceForm, client_id: clientId });
    setServiceError('');
    setServiceModalOpen(true);
  };

  const openEditService = (svc: ClientService) => {
    setServiceForm({
      id: svc.id,
      client_id: svc.client_id,
      pillar: svc.pillar,
      service_name: svc.service_name,
      description: svc.description,
      start_date: svc.start_date,
      expiry_date: svc.expiry_date,
      billing_cycle: svc.billing_cycle,
      charge_inr: String(svc.charge_inr),
      sac_code: svc.sac_code,
      auto_renew: svc.auto_renew,
    });
    setServiceError('');
    setServiceModalOpen(true);
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    setServiceError('');
    if (!serviceForm.service_name.trim()) {
      setServiceError('Service name is required.');
      return;
    }
    const charge = Number(serviceForm.charge_inr);
    if (!Number.isFinite(charge) || charge < 0) {
      setServiceError('Enter a valid INR charge.');
      return;
    }
    setSaving(true);
    try {
      await apiClient.saveService({
        id: serviceForm.id,
        client_id: serviceForm.client_id,
        pillar: serviceForm.pillar,
        service_name: serviceForm.service_name.trim(),
        description: serviceForm.description.trim(),
        start_date: serviceForm.start_date,
        expiry_date: serviceForm.expiry_date,
        billing_cycle: serviceForm.billing_cycle,
        charge_inr: charge,
        sac_code: serviceForm.sac_code,
        auto_renew: serviceForm.auto_renew,
      });
      await onRefresh();
      setServiceModalOpen(false);
      onToast(serviceForm.id ? 'Service updated.' : 'Service mapped to client.');
    } catch (err) {
      setServiceError(err instanceof Error ? err.message : 'Unable to save service.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmState) return;
    try {
      if (confirmState.type === 'client') {
        await apiClient.deleteClient(confirmState.id);
        onToast('Client deleted.');
      } else {
        await apiClient.deleteService(confirmState.id);
        onToast('Service removed.');
      }
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setConfirmState(null);
    }
  };

  const handleQuickRenew = async (svcId: number) => {
    try {
      const nextExp = await apiClient.renewService(svcId);
      await onRefresh();
      onToast(`Service renewed through ${formatDate(nextExp)}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Renewal failed.');
    }
  };

  const statusTone = (status: string) => {
    if (status === 'Overdue') return 'text-red-400';
    if (status === 'Expiring Soon') return 'text-amber-300';
    if (status === 'Renewed') return 'text-blue-400';
    return 'text-emerald-400';
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search company, GSTIN, contact, or city..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-[#0D1629] border border-[#1E2D4A] rounded-lg text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>
          <select
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
            className="px-3 py-2 text-sm bg-[#0D1629] border border-[#1E2D4A] rounded-lg text-slate-200 focus:border-blue-500 focus:outline-none"
          >
            <option value="all">All States</option>
            {INDIAN_STATES.map((st) => (
              <option key={st.code} value={st.code}>
                {st.code} - {st.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={openAddClient}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Client
        </button>
      </div>

      {/* Clients List */}
      <div className="space-y-3">
        {filteredClients.length === 0 ? (
          <div className="rounded-xl bg-[#0D1629] border border-[#1E2D4A] p-12 text-center">
            <p className="text-sm font-medium text-white mb-1">No matching clients found</p>
            <p className="text-xs text-slate-400 mb-4">
              Adjust your search filter or register a new client with GSTIN details.
            </p>
            <button
              type="button"
              onClick={openAddClient}
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg"
            >
              Add First Client
            </button>
          </div>
        ) : (
          filteredClients.map((client) => {
            const isExpanded = expandedId === client.id;
            const totalCharge = client.services.reduce((sum, s) => sum + s.charge_inr, 0);

            return (
              <div
                key={client.id}
                className="rounded-xl bg-[#0D1629] border border-[#1E2D4A] overflow-hidden"
              >
                {/* Client Summary Row */}
                <div className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : client.id)}
                    className="flex items-start gap-3 text-left flex-1 min-w-0"
                  >
                    <span className="mt-1 text-slate-400 shrink-0">
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <h3 className="text-base font-semibold text-white truncate">
                          {client.company_name}
                        </h3>
                        <span className="text-xs text-slate-400">·</span>
                        <span
                          className={`text-xs font-medium ${
                            client.status === 'Active' ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          {client.status}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400 mt-1">
                        <span>{client.contact_person}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{client.phone}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {client.state_code} - {client.state_name}
                        </span>
                        {client.gstin && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-slate-300">GSTIN {client.gstin}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center gap-4 shrink-0 pl-7 lg:pl-0">
                    <div className="text-left lg:text-right">
                      <p className="font-mono text-sm font-semibold text-white tabular-nums">
                        {formatINR(totalCharge)}
                      </p>
                      <p className="text-xs text-slate-400 tabular-nums">
                        {client.services.length} mapped service{client.services.length === 1 ? '' : 's'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openAddService(client.id)}
                        className="px-3 py-1.5 text-xs font-medium text-blue-300 bg-[#142340] hover:bg-[#1B3058] rounded-lg transition-colors whitespace-nowrap"
                      >
                        + Service
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditClient(client)}
                        className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-[#16233D] transition-colors"
                        title="Edit client"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            type: 'client',
                            id: client.id,
                            label: client.company_name,
                          })
                        }
                        className="p-2 text-slate-400 hover:text-red-400 rounded-lg hover:bg-red-950/30 transition-colors"
                        title="Delete client"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Expanded Mapped Services Table */}
                {isExpanded && (
                  <div className="border-t border-[#1A2845] bg-[#080F1E]">
                    <div className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 border-b border-[#142038]">
                      <span>
                        Billing Address: {client.billing_address}
                        {client.city ? `, ${client.city}` : ''} · {client.email}
                      </span>
                      <span>
                        GST Mode:{' '}
                        <span className="text-slate-200 font-medium">
                          {client.state_code === '33'
                            ? 'Intra-State (CGST 9% + SGST 9%)'
                            : 'Inter-State (IGST 18%)'}
                        </span>
                      </span>
                    </div>

                    {client.services.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-400">
                        No recurring services mapped yet.{' '}
                        <button
                          type="button"
                          onClick={() => openAddService(client.id)}
                          className="text-blue-400 hover:underline font-medium"
                        >
                          Map a service
                        </button>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="text-slate-400 border-b border-[#16233B]">
                              <th className="py-2.5 px-5 font-medium">Service &amp; Pillar</th>
                              <th className="py-2.5 px-3 font-medium">Cycle</th>
                              <th className="py-2.5 px-3 font-medium">Start / Expiry</th>
                              <th className="py-2.5 px-3 font-medium">Status</th>
                              <th className="py-2.5 px-3 font-medium text-right">Charge (₹)</th>
                              <th className="py-2.5 px-5 font-medium text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#131F36]">
                            {client.services.map((svc) => (
                              <tr key={svc.id} className="hover:bg-[#0C162A] transition-colors">
                                <td className="py-3 px-5">
                                  <p className="text-sm font-medium text-white">
                                    {svc.service_name}
                                  </p>
                                  <p className="text-xs text-slate-400 mt-0.5">
                                    {svc.pillar} · SAC {svc.sac_code}
                                  </p>
                                </td>
                                <td className="py-3 px-3 text-slate-300 whitespace-nowrap">
                                  {svc.billing_cycle}
                                </td>
                                <td className="py-3 px-3 font-mono text-slate-300 tabular-nums whitespace-nowrap">
                                  {formatDate(svc.start_date)} → {formatDate(svc.expiry_date)}
                                </td>
                                <td className="py-3 px-3 whitespace-nowrap">
                                  <span className={`font-medium ${statusTone(svc.status)}`}>
                                    {svc.status}
                                  </span>
                                </td>
                                <td className="py-3 px-3 font-mono text-white font-medium text-right tabular-nums whitespace-nowrap">
                                  {formatINR(svc.charge_inr)}
                                </td>
                                <td className="py-3 px-5 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleQuickRenew(svc.id)}
                                      className="p-1.5 text-slate-400 hover:text-emerald-400 rounded-md hover:bg-emerald-950/30"
                                      title="Renew service"
                                    >
                                      <RefreshCw className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openEditService(svc)}
                                      className="p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-[#16233D]"
                                      title="Edit service"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setConfirmState({
                                          type: 'service',
                                          id: svc.id,
                                          label: svc.service_name,
                                        })
                                      }
                                      className="p-1.5 text-slate-400 hover:text-red-400 rounded-md hover:bg-red-950/30"
                                      title="Remove service"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Add/Edit Client Modal */}
      {clientModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl rounded-xl bg-[#0D1629] border border-[#1E2D4A] p-6 my-8 shadow-2xl">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-white">
                {clientForm.id ? 'Edit Client Details' : 'Register New Client'}
              </h3>
              <button
                type="button"
                onClick={() => setClientModalOpen(false)}
                className="p-1 text-slate-400 hover:text-white rounded-md"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveClient} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Company Name *
                  </label>
                  <input
                    required
                    value={clientForm.company_name}
                    onChange={(e) => setClientForm({ ...clientForm, company_name: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Contact Person *
                  </label>
                  <input
                    required
                    value={clientForm.contact_person}
                    onChange={(e) => setClientForm({ ...clientForm, contact_person: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Email *</label>
                  <input
                    type="email"
                    required
                    value={clientForm.email}
                    onChange={(e) => setClientForm({ ...clientForm, email: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Phone / WhatsApp *
                  </label>
                  <input
                    required
                    value={clientForm.phone}
                    onChange={(e) => setClientForm({ ...clientForm, phone: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    GSTIN (15 characters)
                  </label>
                  <input
                    value={clientForm.gstin}
                    onChange={(e) =>
                      setClientForm({ ...clientForm, gstin: e.target.value.toUpperCase() })
                    }
                    placeholder="33AAACK4821M1Z5"
                    maxLength={15}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    State &amp; GST Code *
                  </label>
                  <select
                    value={clientForm.state_code}
                    onChange={(e) => setClientForm({ ...clientForm, state_code: e.target.value })}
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Billing Address
                  </label>
                  <input
                    value={clientForm.billing_address}
                    onChange={(e) =>
                      setClientForm({ ...clientForm, billing_address: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">City</label>
                  <input
                    value={clientForm.city}
                    onChange={(e) => setClientForm({ ...clientForm, city: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Account Status
                </label>
                <select
                  value={clientForm.status}
                  onChange={(e) =>
                    setClientForm({ ...clientForm, status: e.target.value as ClientStatus })
                  }
                  className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                >
                  <option value="Active">Active</option>
                  <option value="Onboarding">Onboarding</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>

              {clientError && (
                <p className="text-xs text-red-300 bg-red-950/40 border border-red-900/60 rounded-lg px-3 py-2">
                  {clientError}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setClientModalOpen(false)}
                  className="px-4 py-2 text-sm text-slate-300 bg-[#16233D] hover:bg-[#1E2F52] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg"
                >
                  {saving ? 'Saving...' : clientForm.id ? 'Update Client' : 'Save Client'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add/Edit Service Modal */}
      {serviceModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl rounded-xl bg-[#0D1629] border border-[#1E2D4A] p-6 my-8 shadow-2xl">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-white">
                {serviceForm.id ? 'Edit Recurring Service' : 'Map Service to Client'}
              </h3>
              <button
                type="button"
                onClick={() => setServiceModalOpen(false)}
                className="p-1 text-slate-400 hover:text-white rounded-md"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveService} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Service Pillar *
                </label>
                <select
                  value={serviceForm.pillar}
                  onChange={(e) => {
                    const p = e.target.value as ServicePillar;
                    const found = SERVICE_PILLARS.find((sp) => sp.id === p);
                    setServiceForm({
                      ...serviceForm,
                      pillar: p,
                      sac_code: found?.sacCode || serviceForm.sac_code,
                    });
                  }}
                  className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                >
                  {SERVICE_PILLARS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.index}. {p.id}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Service Name *
                </label>
                <input
                  required
                  value={serviceForm.service_name}
                  onChange={(e) =>
                    setServiceForm({ ...serviceForm, service_name: e.target.value })
                  }
                  placeholder="e.g., Managed FortiGate Firewall AMC"
                  className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Description / Scope
                </label>
                <textarea
                  rows={2}
                  value={serviceForm.description}
                  onChange={(e) =>
                    setServiceForm({ ...serviceForm, description: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Start Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={serviceForm.start_date}
                    onChange={(e) => setServiceForm({ ...serviceForm, start_date: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Expiry Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={serviceForm.expiry_date}
                    onChange={(e) =>
                      setServiceForm({ ...serviceForm, expiry_date: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm font-mono bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Billing Cycle
                  </label>
                  <select
                    value={serviceForm.billing_cycle}
                    onChange={(e) =>
                      setServiceForm({
                        ...serviceForm,
                        billing_cycle: e.target.value as BillingCycle,
                      })
                    }
                    className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                  >
                    <option value="Annual">Annual</option>
                    <option value="Quarterly">Quarterly</option>
                    <option value="Monthly">Monthly</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Charge (₹ INR) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    required
                    value={serviceForm.charge_inr}
                    onChange={(e) =>
                      setServiceForm({ ...serviceForm, charge_inr: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">SAC Code</label>
                  <select
                    value={serviceForm.sac_code}
                    onChange={(e) => setServiceForm({ ...serviceForm, sac_code: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
                  >
                    {SAC_CODES.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.code}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={serviceForm.auto_renew}
                  onChange={(e) => setServiceForm({ ...serviceForm, auto_renew: e.target.checked })}
                  className="rounded border-[#223455] bg-[#080F1E] text-blue-600 focus:ring-blue-500"
                />
                Enable automatic renewal reminders (30 / 15 / 7 / 1 day)
              </label>

              {serviceError && (
                <p className="text-xs text-red-300 bg-red-950/40 border border-red-900/60 rounded-lg px-3 py-2">
                  {serviceError}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setServiceModalOpen(false)}
                  className="px-4 py-2 text-sm text-slate-300 bg-[#16233D] hover:bg-[#1E2F52] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg"
                >
                  {saving ? 'Saving...' : serviceForm.id ? 'Update Service' : 'Save Service'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmState)}
        title={
          confirmState?.type === 'client' ? 'Delete Client Record?' : 'Remove Mapped Service?'
        }
        message={
          confirmState?.type === 'client'
            ? `Deleting "${confirmState?.label}" will also remove all recurring services mapped under this client. This action cannot be undone.`
            : `Remove "${confirmState?.label}" from this client's active service registry?`
        }
        confirmLabel="Delete"
        danger
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
