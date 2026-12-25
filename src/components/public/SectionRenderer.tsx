import React, { useState } from 'react';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { EnterpriseStoreState, PageSection } from '../../types/enterprise';
import { isSafeUrl, submitWebsiteEnquiry } from '../../services/platformStore';
import { SafeImage } from '../SafeImage';
import { RevealOnScroll } from './RevealOnScroll';

interface SectionRendererProps {
  section: PageSection;
  state: EnterpriseStoreState;
  onNavigate: (path: string) => void;
}

const PAD_MAP = {
  sm: 'py-12 sm:py-16',
  md: 'py-16 sm:py-20',
  lg: 'py-20 sm:py-28',
  xl: 'py-24 sm:py-32',
};

function InlineEnquiryForm({ state }: { state: EnterpriseStoreState }) {
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState(state.company.locations[0]?.city || '');
  const [service, setService] = useState(state.services[0]?.title || '');
  const [message, setMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [refNo, setRefNo] = useState<string | null>(null);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim() || !email.includes('@') || message.trim().length < 10) {
      setError('Please enter your name, a valid email address, and a brief project note.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await submitWebsiteEnquiry({
        name: name.trim(),
        company: company.trim(),
        email: email.trim(),
        phone: phone.trim(),
        location,
        service_interest: service,
        message: message.trim(),
        website_url: honeypot,
      });
      setRefNo(res.reference_no);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send enquiry.');
    } finally {
      setSubmitting(false);
    }
  };

  if (refNo) {
    return (
      <div className="rounded-3xl bg-white border border-black/[0.08] p-8 text-center">
        <p className="text-xl font-bold text-[#1D1D1F]">Thank you for reaching out.</p>
        <p className="text-sm text-[#515154] mt-2">
          Reference: <span className="font-mono font-semibold">{refNo}</span>
        </p>
        <p className="text-xs text-[#6E6E73] mt-3">
          Our team will follow up via email ({state.company.email}) or phone.
        </p>
        <button
          type="button"
          onClick={() => {
            setRefNo(null);
            setName('');
            setCompany('');
            setEmail('');
            setPhone('');
            setMessage('');
          }}
          className="mt-6 px-5 py-2.5 rounded-full text-xs font-semibold text-[#1D1D1F] bg-[#F5F5F7] hover:bg-[#E8E8ED]"
        >
          Send another message
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="rounded-3xl bg-white border border-black/[0.07] p-6 sm:p-9 space-y-4">
      <input
        type="text"
        tabIndex={-1}
        autoComplete="off"
        className="hidden"
        value={honeypot}
        onChange={(e) => setHoneypot(e.target.value)}
        aria-hidden="true"
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your name *"
          className="px-4 py-3 text-sm bg-[#F5F5F7] rounded-xl text-[#1D1D1F] outline-none focus:ring-2 focus:ring-[#007AFF]/40"
        />
        <input
          value={company}
          onChange={(e) => setCompany(e.target.value)}
          placeholder="Organization"
          className="px-4 py-3 text-sm bg-[#F5F5F7] rounded-xl text-[#1D1D1F] outline-none focus:ring-2 focus:ring-[#007AFF]/40"
        />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email address *"
          className="px-4 py-3 text-sm bg-[#F5F5F7] rounded-xl text-[#1D1D1F] outline-none focus:ring-2 focus:ring-[#007AFF]/40"
        />
        <input
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="Phone / WhatsApp"
          className="px-4 py-3 text-sm bg-[#F5F5F7] rounded-xl text-[#1D1D1F] outline-none focus:ring-2 focus:ring-[#007AFF]/40"
        />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <select
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          className="px-4 py-3 text-sm bg-[#F5F5F7] rounded-xl text-[#1D1D1F] outline-none focus:ring-2 focus:ring-[#007AFF]/40"
        >
          {state.company.locations.map((loc) => (
            <option key={loc.city} value={loc.city}>
              {loc.city}
            </option>
          ))}
          <option value="Other">Other Location</option>
        </select>
        <select
          value={service}
          onChange={(e) => setService(e.target.value)}
          className="px-4 py-3 text-sm bg-[#F5F5F7] rounded-xl text-[#1D1D1F] outline-none focus:ring-2 focus:ring-[#007AFF]/40"
        >
          {state.services.filter((s) => s.published).map((s) => (
            <option key={s.id} value={s.title}>
              {s.title}
            </option>
          ))}
        </select>
      </div>
      <textarea
        rows={4}
        required
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        placeholder="Tell us about your goals, timeline, or support needs *"
        className="w-full px-4 py-3 text-sm bg-[#F5F5F7] rounded-xl text-[#1D1D1F] outline-none focus:ring-2 focus:ring-[#007AFF]/40 resize-y"
      />
      {error && <p className="text-xs text-red-700 bg-red-50 rounded-xl px-4 py-2.5">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <span className="text-xs text-[#6E6E73]">Direct email: {state.company.email}</span>
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2 px-7 py-3 rounded-full text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
          style={{ backgroundColor: 'var(--cc-navy)' }}
        >
          {submitting ? 'Sending...' : 'Send Enquiry'}
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </form>
  );
}

function FaqAccordion({ items }: { items: NonNullable<PageSection['items']> }) {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  return (
    <div className="divide-y divide-black/[0.08] border-y border-black/[0.08]">
      {items.map((it, idx) => (
        <div key={it.id}>
          <button
            type="button"
            onClick={() => setOpenIdx(openIdx === idx ? null : idx)}
            className="w-full py-5 flex items-center justify-between gap-4 text-left"
          >
            <span className="text-base font-semibold text-[#1D1D1F]">{it.title}</span>
            <ChevronDown
              className={`w-4 h-4 text-[#6E6E73] shrink-0 transition-transform ${openIdx === idx ? 'rotate-180' : ''}`}
            />
          </button>
          {openIdx === idx && (
            <p className="pb-5 text-sm text-[#515154] leading-relaxed max-w-3xl">
              {it.description}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

export function SectionRenderer({ section, state, onNavigate }: SectionRendererProps) {
  if (!section.visible) return null;
  const pad = PAD_MAP[section.paddingY || 'lg'];
  const visibilityClass = `${section.hideOnMobile ? 'hidden md:block' : ''} ${
    section.hideOnDesktop ? 'md:hidden' : ''
  }`;
  const bgStyle: React.CSSProperties = {
    background: section.backgroundGradient || section.backgroundColor || 'var(--cc-bg)',
    color: section.textColor || 'var(--cc-text)',
  };

  const go = (path?: string) => {
    if (path && isSafeUrl(path)) onNavigate(path);
  };

  const alignCenter = section.alignment !== 'left';

  if (section.type === 'divider') {
    return (
      <div className={`max-w-[1320px] mx-auto px-5 sm:px-8 ${visibilityClass}`}>
        <hr className="border-black/[0.08]" />
      </div>
    );
  }

  // ---------------- 1. HERO ----------------
  if (section.type === 'hero') {
    return (
      <section style={bgStyle} className={`relative overflow-hidden ${pad} ${visibilityClass}`}>
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
          <div className={`max-w-4xl ${alignCenter ? 'mx-auto text-center' : ''}`}>
            {section.eyebrow && (
              <p className="text-xs font-semibold tracking-wide text-[#515154] mb-4">
                {section.eyebrow}
              </p>
            )}
            <h1 className="headline-balance text-5xl sm:text-6xl lg:text-[78px] font-bold tracking-[-0.04em] leading-[1.03] text-[#1D1D1F]">
              {section.heading}
            </h1>
            {section.subheading && (
              <p className="mt-6 text-lg sm:text-xl text-[#515154] leading-relaxed max-w-2xl mx-auto">
                {section.subheading}
              </p>
            )}
            {(section.primaryCtaText || section.secondaryCtaText) && (
              <div className={`mt-9 flex flex-wrap gap-3.5 ${alignCenter ? 'justify-center' : ''}`}>
                {section.primaryCtaText && (
                  <button
                    type="button"
                    onClick={() => go(section.primaryCtaPath)}
                    className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full text-sm font-semibold text-white transition-transform hover:scale-[1.02]"
                    style={{ backgroundColor: 'var(--cc-navy)' }}
                  >
                    {section.primaryCtaText}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
                {section.secondaryCtaText && (
                  <button
                    type="button"
                    onClick={() => go(section.secondaryCtaPath)}
                    className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full text-sm font-semibold text-[#1D1D1F] bg-[#F5F5F7] hover:bg-[#E8E8ED] transition-colors"
                  >
                    {section.secondaryCtaText}
                  </button>
                )}
              </div>
            )}
          </div>

          {section.imageUrl && isSafeUrl(section.imageUrl) && (
            <div className={`mt-14 sm:mt-16 ${section.animation === 'float' ? 'cc-float' : ''}`}>
              <div
                className="overflow-hidden border border-black/[0.06] shadow-[0_32px_90px_rgba(18,59,93,0.10)]"
                style={{ borderRadius: 'var(--cc-radius)' }}
              >
                <SafeImage
                  src={section.imageUrl}
                  alt={section.imageAlt || section.heading || 'codiCature showcase'}
                  className="w-full aspect-[16/9] object-cover"
                />
              </div>
            </div>
          )}
        </div>
      </section>
    );
  }

  // ---------------- 2. COMPANY INTRO ----------------
  if (section.type === 'company_intro' || section.type === 'split_media') {
    const reversed = section.layout === 'reversed';
    return (
      <section style={bgStyle} className={`border-t border-black/[0.05] ${pad} ${visibilityClass}`}>
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
          <RevealOnScroll>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
              <div className={`lg:col-span-5 space-y-5 ${reversed ? 'lg:order-2' : ''}`}>
                {section.eyebrow && (
                  <p className="text-xs font-semibold text-[#515154] tracking-wide">
                    {section.eyebrow}
                  </p>
                )}
                <h2 className="headline-balance text-3xl sm:text-5xl font-bold tracking-[-0.035em] leading-[1.08] text-[#1D1D1F]">
                  {section.heading}
                </h2>
                {section.body && (
                  <p className="text-base sm:text-lg text-[#515154] leading-relaxed whitespace-pre-line">
                    {section.body}
                  </p>
                )}
                {section.primaryCtaText && (
                  <button
                    type="button"
                    onClick={() => go(section.primaryCtaPath)}
                    className="inline-flex items-center gap-2 text-sm font-semibold hover:underline pt-1"
                    style={{ color: 'var(--cc-blue)' }}
                  >
                    {section.primaryCtaText}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>
              {section.imageUrl && isSafeUrl(section.imageUrl) && (
                <div className={`lg:col-span-7 ${reversed ? 'lg:order-1' : ''}`}>
                  <div
                    className="overflow-hidden border border-black/[0.06] shadow-[0_24px_64px_rgba(18,59,93,0.08)]"
                    style={{ borderRadius: 'var(--cc-radius)' }}
                  >
                    <SafeImage
                      src={section.imageUrl}
                      alt={section.imageAlt || section.heading || ''}
                      className="w-full aspect-[16/10] object-cover"
                    />
                  </div>
                </div>
              )}
            </div>
          </RevealOnScroll>
        </div>
      </section>
    );
  }

  // ---------------- 3. PRODUCT-STYLE SERVICE SHOWCASE ----------------
  if (section.type === 'service_showcase') {
    const featured = state.services.filter((s) => s.published && s.featuredOnHome);
    return (
      <section style={bgStyle} className={`border-t border-black/[0.05] ${pad} ${visibilityClass}`}>
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-14">
            <div className="max-w-2xl">
              {section.eyebrow && (
                <p className="text-xs font-semibold text-[#515154] mb-2">{section.eyebrow}</p>
              )}
              <h2 className="headline-balance text-3xl sm:text-5xl font-bold tracking-[-0.035em] text-[#1D1D1F]">
                {section.heading}
              </h2>
              {section.subheading && (
                <p className="mt-3 text-base text-[#515154]">{section.subheading}</p>
              )}
            </div>
            {section.primaryCtaText && (
              <button
                type="button"
                onClick={() => go(section.primaryCtaPath)}
                className="inline-flex items-center gap-2 text-sm font-semibold whitespace-nowrap shrink-0 hover:underline"
                style={{ color: 'var(--cc-blue)' }}
              >
                {section.primaryCtaText}
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="space-y-8">
            {featured.map((svc, idx) => {
              const reversed = idx % 2 === 1;
              return (
                <RevealOnScroll key={svc.id}>
                  <div
                    className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center p-7 sm:p-10 lg:p-12 border border-black/[0.05]"
                    style={{
                      backgroundColor: svc.surfaceBg,
                      borderRadius: 'calc(var(--cc-radius) + 8px)',
                    }}
                  >
                    <div className={`lg:col-span-5 space-y-5 ${reversed ? 'lg:order-2' : ''}`}>
                      <p className="text-xs font-mono font-semibold text-[#515154]">
                        {svc.index} · {svc.category}
                      </p>
                      <h3 className="headline-balance text-2xl sm:text-4xl font-bold tracking-[-0.03em] text-[#1D1D1F] leading-tight">
                        {svc.title}
                      </h3>
                      <p className="text-sm sm:text-base text-[#515154] leading-relaxed">
                        {svc.summary}
                      </p>
                      <ul className="space-y-1.5 text-xs sm:text-sm text-[#1D1D1F]/80 pt-1">
                        {svc.benefits.slice(0, 3).map((b) => (
                          <li key={b}>— {b}</li>
                        ))}
                      </ul>
                      <button
                        type="button"
                        onClick={() => go(`/services/${svc.slug}`)}
                        className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full text-sm font-semibold text-white transition-transform hover:scale-[1.02]"
                        style={{ backgroundColor: svc.accentColor }}
                      >
                        Explore Service
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                    <div className={`lg:col-span-7 ${reversed ? 'lg:order-1' : ''}`}>
                      <div
                        className="overflow-hidden border border-black/[0.06] bg-white"
                        style={{ borderRadius: 'var(--cc-radius)' }}
                      >
                        <SafeImage
                          src={svc.heroImage}
                          alt={svc.title}
                          className="w-full aspect-[4/3] object-cover"
                        />
                      </div>
                    </div>
                  </div>
                </RevealOnScroll>
              );
            })}
          </div>
        </div>
      </section>
    );
  }

  // ---------------- 4. TECHNOLOGY ECOSYSTEM ----------------
  if (section.type === 'technology_ecosystem') {
    const sorted = [...state.technologies].sort((a, b) => a.order - b.order);
    return (
      <section style={bgStyle} className={`border-t border-black/[0.05] ${pad} ${visibilityClass}`}>
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
          <div className="max-w-2xl mb-12">
            {section.eyebrow && (
              <p className="text-xs font-semibold text-[#515154] mb-2">{section.eyebrow}</p>
            )}
            <h2 className="headline-balance text-3xl sm:text-5xl font-bold tracking-[-0.035em] text-[#1D1D1F]">
              {section.heading}
            </h2>
            {section.subheading && (
              <p className="mt-3 text-sm sm:text-base text-[#515154]">{section.subheading}</p>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {sorted.map((tech) => (
              <div
                key={tech.id}
                className="bg-white border border-black/[0.06] p-5 flex flex-col justify-between min-h-[120px] hover:border-black/[0.14] transition-colors"
                style={{ borderRadius: 'calc(var(--cc-radius) - 4px)' }}
              >
                <p className="text-[11px] font-medium text-[#6E6E73]">{tech.category}</p>
                <div className="pt-4">
                  <p className="text-sm font-bold text-[#1D1D1F]">{tech.name}</p>
                  {tech.officialPartnerVerified && (
                    <p className="text-[11px] text-[#007AFF] font-medium mt-0.5">
                      Verified partner
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>

          {section.primaryCtaText && (
            <div className="mt-8">
              <button
                type="button"
                onClick={() => go(section.primaryCtaPath)}
                className="inline-flex items-center gap-2 text-sm font-semibold hover:underline"
                style={{ color: 'var(--cc-blue)' }}
              >
                {section.primaryCtaText}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </section>
    );
  }

  // ---------------- 5. BUSINESS SOLUTIONS (Horizontal scroll strip + clean grid) ----------------
  if (section.type === 'business_solutions') {
    const list = state.solutions.filter((s) => s.published);
    return (
      <section style={bgStyle} className={`border-t border-black/[0.05] ${pad} ${visibilityClass}`}>
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-12">
            <div className="max-w-2xl">
              {section.eyebrow && (
                <p className="text-xs font-semibold text-[#515154] mb-2">{section.eyebrow}</p>
              )}
              <h2 className="headline-balance text-3xl sm:text-5xl font-bold tracking-[-0.035em] text-[#1D1D1F]">
                {section.heading}
              </h2>
              {section.subheading && (
                <p className="mt-3 text-base text-[#515154]">{section.subheading}</p>
              )}
            </div>
            {section.primaryCtaText && (
              <button
                type="button"
                onClick={() => go(section.primaryCtaPath)}
                className="inline-flex items-center gap-2 text-sm font-semibold whitespace-nowrap hover:underline"
                style={{ color: 'var(--cc-blue)' }}
              >
                {section.primaryCtaText}
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex gap-5 overflow-x-auto no-scrollbar pb-2 snap-x">
            {list.map((sol) => (
              <button
                key={sol.id}
                type="button"
                onClick={() => go('/solutions')}
                className="snap-start shrink-0 w-[290px] sm:w-[330px] text-left p-7 border border-black/[0.06] hover:border-black/[0.14] transition-colors flex flex-col justify-between min-h-[250px]"
                style={{ backgroundColor: sol.surfaceBg, borderRadius: 'var(--cc-radius)' }}
              >
                <div>
                  <p className="text-xs font-medium text-[#6E6E73] mb-3">{sol.audience}</p>
                  <h3 className="text-xl font-bold text-[#1D1D1F] mb-2">{sol.title}</h3>
                  <p className="text-sm text-[#515154] leading-relaxed">{sol.summary}</p>
                </div>
                <span
                  className="inline-flex items-center gap-1.5 text-xs font-semibold pt-6"
                  style={{ color: sol.accentColor }}
                >
                  Explore solution <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>
    );
  }

  // ---------------- 6. FEATURED PROJECTS ----------------
  if (section.type === 'featured_projects') {
    const projects = state.portfolio.filter((p) => p.published && p.approvedForPublic && p.featured);
    return (
      <section style={bgStyle} className={`border-t border-black/[0.05] ${pad} ${visibilityClass}`}>
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-12">
            <div className="max-w-2xl">
              {section.eyebrow && (
                <p className="text-xs font-semibold text-[#515154] mb-2">{section.eyebrow}</p>
              )}
              <h2 className="headline-balance text-3xl sm:text-5xl font-bold tracking-[-0.035em] text-[#1D1D1F]">
                {section.heading}
              </h2>
              {section.subheading && (
                <p className="mt-3 text-base text-[#515154]">{section.subheading}</p>
              )}
            </div>
            {section.primaryCtaText && (
              <button
                type="button"
                onClick={() => go(section.primaryCtaPath)}
                className="inline-flex items-center gap-2 text-sm font-semibold hover:underline"
                style={{ color: 'var(--cc-blue)' }}
              >
                {section.primaryCtaText}
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {projects.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => go(`/work/${p.slug}`)}
                className="group text-left bg-white border border-black/[0.06] overflow-hidden hover:shadow-[0_20px_50px_rgba(18,59,93,0.08)] transition-all"
                style={{ borderRadius: 'var(--cc-radius)' }}
              >
                <div className="overflow-hidden">
                  <SafeImage
                    src={p.imageUrl}
                    alt={p.title}
                    className="w-full aspect-[4/3] object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                </div>
                <div className="p-6 space-y-2">
                  <p className="text-xs text-[#6E6E73]">
                    {p.category} · {p.industry}
                  </p>
                  <h3 className="text-lg font-bold text-[#1D1D1F] leading-snug">{p.title}</h3>
                  <p className="text-sm text-[#515154] leading-relaxed">{p.summary}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>
    );
  }

  // ---------------- 7. WHY CODICATURE / BENTO / PROCESS / TEAM ----------------
  if (
    section.type === 'why_us' ||
    section.type === 'bento_grid' ||
    section.type === 'process_steps' ||
    section.type === 'team_members' ||
    section.type === 'stats' ||
    section.type === 'horizontal_features' ||
    section.type === 'timeline' ||
    section.type === 'testimonials'
  ) {
    const items = section.items || [];
    return (
      <section style={bgStyle} className={`border-t border-black/[0.05] ${pad} ${visibilityClass}`}>
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
          <div className="max-w-2xl mb-12">
            {section.eyebrow && (
              <p className="text-xs font-semibold text-[#515154] mb-2">{section.eyebrow}</p>
            )}
            <h2 className="headline-balance text-3xl sm:text-5xl font-bold tracking-[-0.035em] text-[#1D1D1F]">
              {section.heading}
            </h2>
            {section.subheading && (
              <p className="mt-3 text-base text-[#515154]">{section.subheading}</p>
            )}
          </div>

          <div
            className={
              section.type === 'bento_grid' && items.length === 2
                ? 'grid grid-cols-1 md:grid-cols-2 gap-6'
                : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6'
            }
          >
            {items.map((it) => (
              <div
                key={it.id}
                className="p-7 border border-black/[0.06] bg-[#F5F5F7]/65"
                style={{
                  borderRadius: 'var(--cc-radius)',
                  backgroundColor: section.backgroundColor === '#F5F5F7' ? '#FFFFFF' : undefined,
                }}
              >
                {it.subtitle && (
                  <p className="text-xs font-medium text-[#6E6E73] mb-2">{it.subtitle}</p>
                )}
                <h3
                  className="text-xl font-bold mb-2"
                  style={{ color: it.accentColor || '#1D1D1F' }}
                >
                  {it.title}
                </h3>
                {it.description && (
                  <p className="text-sm text-[#515154] leading-relaxed">{it.description}</p>
                )}
                {it.price && (
                  <p className="text-2xl font-mono font-bold text-[#1D1D1F] mt-4 tabular-nums">
                    {it.price}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  // ---------------- 8. INSIGHTS FEED ----------------
  if (section.type === 'insights_feed') {
    const posts = state.blogPosts.filter((b) => b.status === 'published').slice(0, 3);
    return (
      <section style={bgStyle} className={`border-t border-black/[0.05] ${pad} ${visibilityClass}`}>
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-12">
            <div className="max-w-2xl">
              {section.eyebrow && (
                <p className="text-xs font-semibold text-[#515154] mb-2">{section.eyebrow}</p>
              )}
              <h2 className="headline-balance text-3xl sm:text-5xl font-bold tracking-[-0.035em] text-[#1D1D1F]">
                {section.heading}
              </h2>
            </div>
            {section.primaryCtaText && (
              <button
                type="button"
                onClick={() => go(section.primaryCtaPath)}
                className="inline-flex items-center gap-2 text-sm font-semibold hover:underline"
                style={{ color: 'var(--cc-blue)' }}
              >
                {section.primaryCtaText}
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {posts.map((post) => (
              <button
                key={post.id}
                type="button"
                onClick={() => go(`/insights/${post.slug}`)}
                className="group text-left bg-white border border-black/[0.06] overflow-hidden hover:shadow-[0_18px_48px_rgba(18,59,93,0.07)] transition-all"
                style={{ borderRadius: 'var(--cc-radius)' }}
              >
                <div className="overflow-hidden">
                  <SafeImage
                    src={post.coverImage}
                    alt={post.title}
                    className="w-full aspect-[16/10] object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                </div>
                <div className="p-6 space-y-2">
                  <p className="text-xs text-[#6E6E73]">
                    {post.category} · {post.readTime}
                  </p>
                  <h3 className="text-lg font-bold text-[#1D1D1F] leading-snug">{post.title}</h3>
                  <p className="text-sm text-[#515154] leading-relaxed">{post.excerpt}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>
    );
  }

  // ---------------- 9. CONTACT CTA ----------------
  if (section.type === 'contact_cta') {
    return (
      <section className={`py-16 sm:py-24 bg-white ${visibilityClass}`}>
        <div className="max-w-[1260px] mx-auto px-5 sm:px-8">
          <div
            className="px-7 sm:px-14 py-14 sm:py-20 text-center border border-black/[0.06]"
            style={{
              background:
                section.backgroundGradient ||
                section.backgroundColor ||
                'linear-gradient(135deg, #EEF6FF 0%, #F5F2FF 55%, #FFF9E6 100%)',
              borderRadius: 'calc(var(--cc-radius) + 12px)',
            }}
          >
            {section.eyebrow && (
              <p className="text-xs font-semibold text-[#515154] mb-3">{section.eyebrow}</p>
            )}
            <h2 className="headline-balance text-3xl sm:text-5xl font-bold tracking-[-0.035em] text-[#1D1D1F] max-w-2xl mx-auto">
              {section.heading}
            </h2>
            {section.subheading && (
              <p className="mt-4 text-base sm:text-lg text-[#515154] max-w-xl mx-auto">
                {section.subheading}
              </p>
            )}
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
              {section.primaryCtaText && (
                <button
                  type="button"
                  onClick={() => go(section.primaryCtaPath || '/contact')}
                  className="inline-flex items-center gap-2 px-8 py-3.5 rounded-full text-sm font-semibold text-white transition-transform hover:scale-[1.02]"
                  style={{ backgroundColor: 'var(--cc-navy)' }}
                >
                  {section.primaryCtaText}
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
              {section.secondaryCtaText && (
                <button
                  type="button"
                  onClick={() => go(section.secondaryCtaPath || '/services')}
                  className="px-7 py-3.5 rounded-full text-sm font-semibold text-[#1D1D1F] bg-white hover:bg-[#F5F5F7] border border-black/[0.08] transition-colors"
                >
                  {section.secondaryCtaText}
                </button>
              )}
            </div>
          </div>
        </div>
      </section>
    );
  }

  // ---------------- 10. RICH TEXT / FAQ / CONTACT FORM ----------------
  if (section.type === 'faq_accordion') {
    return (
      <section style={bgStyle} className={`${pad} ${visibilityClass}`}>
        <div className="max-w-4xl mx-auto px-5 sm:px-8">
          <h2 className="text-3xl sm:text-4xl font-bold text-[#1D1D1F] mb-8">{section.heading}</h2>
          <FaqAccordion items={section.items || []} />
        </div>
      </section>
    );
  }

  if (section.type === 'contact_form') {
    return (
      <section style={bgStyle} className={`${pad} ${visibilityClass}`}>
        <div className="max-w-3xl mx-auto px-5 sm:px-8">
          <h2 className="text-3xl font-bold text-[#1D1D1F] mb-6 text-center">{section.heading}</h2>
          <InlineEnquiryForm state={state} />
        </div>
      </section>
    );
  }

  return (
    <section style={bgStyle} className={`border-t border-black/[0.05] ${pad} ${visibilityClass}`}>
      <div className="max-w-4xl mx-auto px-5 sm:px-8 space-y-5">
        {section.eyebrow && (
          <p className="text-xs font-semibold text-[#515154]">{section.eyebrow}</p>
        )}
        {section.heading && (
          <h2 className="headline-balance text-3xl sm:text-4xl font-bold text-[#1D1D1F]">
            {section.heading}
          </h2>
        )}
        {section.body && (
          <div className="text-base sm:text-lg text-[#515154] leading-relaxed whitespace-pre-line max-w-[70ch]">
            {section.body}
          </div>
        )}
        {section.primaryCtaText && (
          <div className="pt-2">
            <button
              type="button"
              onClick={() => go(section.primaryCtaPath)}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-full text-sm font-semibold text-white"
              style={{ backgroundColor: 'var(--cc-navy)' }}
            >
              {section.primaryCtaText}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
