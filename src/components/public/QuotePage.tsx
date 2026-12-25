import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Mail, MapPin, Phone } from 'lucide-react';
import { SERVICES_CATALOG, getServiceBySlug } from '../../data/servicesContent';
import { ServicePillar } from '../../types';
import {
  INDIAN_STATES,
  getStateNameByCode,
  isValidEmail,
} from '../../utils/formatters';
import { apiClient, isLiveApiMode } from '../../services/apiClient';
import { API_CONFIG } from '../../config/api.js';

interface QuotePageProps {
  preselectedSlug?: string | null;
  onNavigate: (path: string) => void;
  onQuotationSubmitted: () => void;
}

export function QuotePage({
  preselectedSlug,
  onNavigate,
  onQuotationSubmitted,
}: QuotePageProps) {
  const matched = preselectedSlug ? getServiceBySlug(preselectedSlug) : undefined;

  const [leadName, setLeadName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [stateCode, setStateCode] = useState('33');
  const [serviceCategory, setServiceCategory] = useState<ServicePillar>(
    matched?.id || SERVICES_CATALOG[0].id
  );
  const [budget, setBudget] = useState('');
  const [projectScope, setProjectScope] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  useEffect(() => {
    if (matched) {
      setServiceCategory(matched.id);
    }
  }, [matched]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!leadName.trim() || !companyName.trim()) {
      setError('Please enter your name and company name.');
      return;
    }
    if (!isValidEmail(email)) {
      setError('Please provide a valid business email address.');
      return;
    }
    if (phone.replace(/\D/g, '').length < 10) {
      setError('Please enter a valid 10-digit phone or WhatsApp number.');
      return;
    }
    if (projectScope.trim().length < 15) {
      setError('Please describe your project scope (minimum 15 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient.submitPublicQuotation({
        lead_name: leadName.trim(),
        company_name: companyName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        state_code: stateCode,
        state_name: getStateNameByCode(stateCode),
        service_category: serviceCategory,
        project_scope: projectScope.trim(),
        estimated_budget: budget ? Number(budget) : null,
        website_url: honeypot,
      });
      setSubmittedRef(res.reference_no);
      onQuotationSubmitted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit quote request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-[#F5F5F7] text-[#1D1D1F] min-h-[calc(100vh-3.5rem)] py-16 sm:py-24">
      <div className="max-w-3xl mx-auto px-5 sm:px-8">
        <div className="text-center mb-12">
          <p className="text-xs font-semibold tracking-wide text-[#0066CC] mb-3">
            Request a Proposal
          </p>
          <h1 className="headline-balance text-4xl sm:text-5xl font-bold tracking-[-0.03em] text-[#1D1D1F]">
            Tell us what you&apos;re building.
          </h1>
          <p className="mt-4 text-base text-[#515154] max-w-xl mx-auto">
            {isLiveApiMode()
              ? 'Share your project scope and we will send a GST-ready proposal within one business day.'
              : 'Preview Mode active — inquiries are saved directly to the internal quotations queue.'}
          </p>
        </div>

        <div className="rounded-[28px] bg-white border border-black/[0.08] p-7 sm:p-11 shadow-[0_20px_60px_rgba(0,0,0,0.06)]">
          {submittedRef ? (
            <div className="py-10 text-center">
              <CheckCircle2 className="w-14 h-14 text-emerald-600 mx-auto mb-5" strokeWidth={1.6} />
              <h2 className="text-2xl sm:text-3xl font-bold text-[#1D1D1F] mb-2">
                Quote request confirmed.
              </h2>
              <p className="text-sm text-[#515154] mb-2">
                Reference ID:{' '}
                <span className="font-mono font-semibold text-[#0066CC] tabular-nums">
                  {submittedRef}
                </span>
              </p>
              <p className="text-xs text-[#6E6E73] max-w-md mx-auto mb-8">
                Our engineering team will respond within one business day with a GST-ready
                scope and quotation.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('/')}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-full text-sm font-semibold text-white bg-[#0071E3] hover:bg-[#0062C4] transition-colors"
                >
                  Back to Home
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSubmittedRef(null);
                    setLeadName('');
                    setCompanyName('');
                    setEmail('');
                    setPhone('');
                    setBudget('');
                    setProjectScope('');
                  }}
                  className="px-6 py-3 rounded-full text-sm font-semibold text-[#1D1D1F] bg-[#F5F5F7] hover:bg-[#E8E8ED] transition-colors"
                >
                  Submit Another
                </button>
              </div>
              <div className="mt-6">
                <button
                  type="button"
                  onClick={() => onNavigate('/admin/quotations')}
                  className="text-xs text-[#86868B] hover:text-[#1D1D1F] transition-colors"
                >
                  Staff: Review in Admin Queue
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              <input
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
                className="hidden"
                aria-hidden="true"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                    Full Name *
                  </label>
                  <input
                    required
                    value={leadName}
                    onChange={(e) => setLeadName(e.target.value)}
                    placeholder="Ramesh Kumar"
                    className="w-full px-4 py-3 text-sm bg-[#F5F5F7] border border-transparent focus:border-[#0071E3] focus:bg-white rounded-xl text-[#1D1D1F] placeholder-[#86868B] outline-none transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                    Company Name *
                  </label>
                  <input
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Sri Murugan Textiles"
                    className="w-full px-4 py-3 text-sm bg-[#F5F5F7] border border-transparent focus:border-[#0071E3] focus:bg-white rounded-xl text-[#1D1D1F] placeholder-[#86868B] outline-none transition-colors"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                    Business Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.in"
                    className="w-full px-4 py-3 text-sm bg-[#F5F5F7] border border-transparent focus:border-[#0071E3] focus:bg-white rounded-xl text-[#1D1D1F] placeholder-[#86868B] outline-none transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                    Phone / WhatsApp *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98400 00000"
                    className="w-full px-4 py-3 text-sm font-mono bg-[#F5F5F7] border border-transparent focus:border-[#0071E3] focus:bg-white rounded-xl text-[#1D1D1F] placeholder-[#86868B] outline-none transition-colors"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                    State &amp; GST Code *
                  </label>
                  <select
                    value={stateCode}
                    onChange={(e) => setStateCode(e.target.value)}
                    className="w-full px-4 py-3 text-sm bg-[#F5F5F7] border border-transparent focus:border-[#0071E3] focus:bg-white rounded-xl text-[#1D1D1F] outline-none transition-colors"
                  >
                    {INDIAN_STATES.map((st) => (
                      <option key={st.code} value={st.code}>
                        {st.code} - {st.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                    Service Category *
                  </label>
                  <select
                    value={serviceCategory}
                    onChange={(e) => setServiceCategory(e.target.value as ServicePillar)}
                    className="w-full px-4 py-3 text-sm bg-[#F5F5F7] border border-transparent focus:border-[#0071E3] focus:bg-white rounded-xl text-[#1D1D1F] outline-none transition-colors"
                  >
                    {SERVICES_CATALOG.map((svc) => (
                      <option key={svc.id} value={svc.id}>
                        {svc.id}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                  Indicative Budget (₹ INR — Optional)
                </label>
                <input
                  type="number"
                  min="0"
                  step="1000"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  placeholder="150000"
                  className="w-full px-4 py-3 text-sm font-mono tabular-nums bg-[#F5F5F7] border border-transparent focus:border-[#0071E3] focus:bg-white rounded-xl text-[#1D1D1F] placeholder-[#86868B] outline-none transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1D1D1F] mb-1.5">
                  Project Scope *
                </label>
                <textarea
                  rows={5}
                  required
                  value={projectScope}
                  onChange={(e) => setProjectScope(e.target.value)}
                  placeholder="Share your branch locations, users/endpoints, software goals, desired timeline, or compliance targets..."
                  className="w-full px-4 py-3 text-sm bg-[#F5F5F7] border border-transparent focus:border-[#0071E3] focus:bg-white rounded-xl text-[#1D1D1F] placeholder-[#86868B] outline-none transition-colors resize-y"
                />
              </div>

              {error && (
                <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
                  {error}
                </p>
              )}

              <div className="pt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <p className="text-xs text-[#6E6E73]">
                  Response within 1 business day · GST tax applies per state code ({stateCode})
                </p>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-2 px-8 py-3 rounded-full text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  {submitting ? 'Sending...' : 'Submit Quote Request'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Minimal Contact Strip below form */}
        <div className="mt-10 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-xs text-[#515154]">
          <span className="inline-flex items-center gap-1.5">
            <Mail className="w-3.5 h-3.5 text-[#0071E3]" />
            {API_CONFIG.seller.email}
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
            <Phone className="w-3.5 h-3.5 text-[#0071E3]" />
            {API_CONFIG.seller.phone}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#0071E3]" />
            Chennai &amp; Coimbatore, TN
          </span>
        </div>
      </div>
    </div>
  );
}
