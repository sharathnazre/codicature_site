import {
  ArrowRight,
  Clock,
  HeartHandshake,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { SERVICES_CATALOG } from '../../data/servicesContent';
import { API_CONFIG } from '../../config/api.js';
import { RevealOnScroll } from './RevealOnScroll';

interface AboutPageProps {
  onNavigate: (path: string) => void;
}

const CORE_VALUES = [
  {
    icon: Zap,
    title: 'Clear, Fast Execution',
    detail: 'Clean architecture, readable documentation, and predictable rollout milestones without agency bloat.',
    bg: 'bg-[#F0F7FF]',
    border: 'border-[#CFE5FF]',
    iconBg: 'bg-[#E3F0FF]',
    iconText: 'text-[#0071E3]',
  },
  {
    icon: ShieldCheck,
    title: 'Security First',
    detail: 'Least-privilege access, encrypted backups, and proactive patching built into every project from day one.',
    bg: 'bg-[#FFF6EE]',
    border: 'border-[#FFD9BC]',
    iconBg: 'bg-[#FFE8D4]',
    iconText: 'text-[#EA580C]',
  },
  {
    icon: HeartHandshake,
    title: 'Long-Term Care',
    detail: 'We stick around after launch with structured annual AMCs, renewal reminders, and responsive support.',
    bg: 'bg-[#EFFCF4]',
    border: 'border-[#C1EED2]',
    iconBg: 'bg-[#D7F5E3]',
    iconText: 'text-[#16A34A]',
  },
  {
    icon: Sparkles,
    title: 'Own Your Stack',
    detail: 'Transparent pricing, GST-compliant invoicing, and clean codebases hosted on infrastructure you control.',
    bg: 'bg-[#F4F3FF]',
    border: 'border-[#DCD8FF]',
    iconBg: 'bg-[#E6E4FF]',
    iconText: 'text-[#5856D6]',
  },
];

export function AboutPage({ onNavigate }: AboutPageProps) {
  return (
    <div className="bg-white text-[#1D1D1F]">
      {/* Bright Editorial Hero */}
      <section className="relative overflow-hidden pt-16 sm:pt-24 pb-16 sm:pb-24 bg-[#F5F5F7] border-b border-black/[0.05]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-32 right-0 w-[680px] h-[420px] rounded-full opacity-45 blur-3xl"
          style={{
            background:
              'radial-gradient(circle at 40% 40%, #CBE4FF 0%, transparent 55%), radial-gradient(circle at 80% 60%, #D3F9E4 0%, transparent 55%)',
          }}
        />
        <div className="relative max-w-5xl mx-auto px-5 sm:px-8 text-center">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#0071E3] mb-3">
            About codiCature
          </p>
          <h1 className="headline-balance font-display text-4xl sm:text-6xl font-bold tracking-[-0.035em] leading-[1.06] text-[#1D1D1F]">
            One thoughtful IT partner for{' '}
            <span className="neo-gradient-text">modern businesses.</span>
          </h1>
          <p className="mt-6 text-base sm:text-xl text-[#515154] max-w-2xl mx-auto leading-relaxed">
            Based in Chennai and Coimbatore, Tamil Nadu, we design, secure, automate, and maintain
            the digital backbone behind ambitious teams across South India.
          </p>
        </div>
      </section>

      {/* Two-Column Story */}
      <section className="py-20 sm:py-24 bg-white">
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          <RevealOnScroll>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-start">
              <div className="lg:col-span-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#5856D6] mb-3">
                  Our Philosophy
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#1D1D1F] leading-tight">
                  Great technology should feel calm, reliable, and easy to own.
                </h2>
              </div>
              <div className="lg:col-span-7 space-y-5 text-base text-[#515154] leading-relaxed">
                <p>
                  Too many growing companies end up juggling five disconnected vendors — one for
                  the website, another for office Wi-Fi, someone else for firewalls, and spreadsheets
                  for every renewal date.
                </p>
                <p>
                  codiCature brings all five pillars under one accountable engineering team. From
                  building fast web applications and Hostinger MySQL portals to dressing server
                  racks, hardening firewalls, and automating WhatsApp billing alerts, everything is
                  documented cleanly and tracked on one renewal calendar.
                </p>
              </div>
            </div>
          </RevealOnScroll>
        </div>
      </section>

      {/* Core Values Vibrant Bento Grid */}
      <section className="py-20 sm:py-24 bg-[#F5F5F7] border-t border-black/[0.05]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          <RevealOnScroll>
            <div className="text-center max-w-xl mx-auto mb-12">
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#1D1D1F]">
                What guides every engagement.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {CORE_VALUES.map((val) => {
                const Icon = val.icon;
                return (
                  <div
                    key={val.title}
                    className={`rounded-[32px] p-8 ${val.bg} border ${val.border}`}
                  >
                    <div
                      className={`w-11 h-11 rounded-2xl ${val.iconBg} ${val.iconText} flex items-center justify-center mb-5`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="text-xl font-bold text-[#1D1D1F] mb-2">{val.title}</h3>
                    <p className="text-sm text-[#515154] leading-relaxed">{val.detail}</p>
                  </div>
                );
              })}
            </div>
          </RevealOnScroll>
        </div>
      </section>

      {/* Capabilities Summary */}
      <section className="py-20 sm:py-24 bg-white border-t border-black/[0.05]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#0071E3] mb-2">
                Five Core Pillars
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#1D1D1F]">
                Explore what we build &amp; manage.
              </h2>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {SERVICES_CATALOG.map((svc) => (
              <button
                key={svc.slug}
                type="button"
                onClick={() => onNavigate(`/services/${svc.slug}`)}
                className={`text-left rounded-3xl p-5 ${svc.accent.softBg} border ${svc.accent.borderSoft} hover:scale-[1.02] transition-transform flex flex-col justify-between min-h-[150px]`}
              >
                <span className={`text-xs font-mono font-bold ${svc.accent.badgeText}`}>
                  {svc.index}
                </span>
                <div>
                  <p className="text-sm font-bold text-[#1D1D1F]">{svc.shortTitle}</p>
                  <p className="text-xs text-[#6E6E73] mt-1">{svc.navDescription}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Contact Card */}
      <section className="pb-24 pt-6 bg-white">
        <div className="max-w-5xl mx-auto px-5 sm:px-8">
          <div className="rounded-[36px] bg-[#F5F5F7] border border-black/[0.06] p-8 sm:p-12 grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
            <div className="md:col-span-7 space-y-5">
              <h2 className="font-display text-3xl font-bold tracking-[-0.03em] text-[#1D1D1F]">
                Let&apos;s plan your next upgrade.
              </h2>
              <div className="space-y-3 text-sm text-[#515154]">
                <div className="flex items-center gap-2.5">
                  <Mail className="w-4 h-4 text-[#0071E3]" />
                  <span>{API_CONFIG.seller.email}</span>
                </div>
                <div className="flex items-center gap-2.5 font-mono text-[13px]">
                  <Phone className="w-4 h-4 text-[#0071E3]" />
                  <span>{API_CONFIG.seller.phone}</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Clock className="w-4 h-4 text-[#0071E3]" />
                  <span>Mon – Sat · 9:30 AM – 6:30 PM IST</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-[#0071E3] shrink-0 mt-0.5" />
                  <span>{API_CONFIG.seller.address}</span>
                </div>
              </div>
            </div>

            <div className="md:col-span-5 flex flex-col gap-3 md:items-end">
              <button
                type="button"
                onClick={() => onNavigate('/quote')}
                className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full text-sm font-semibold text-white bg-[#0071E3] hover:bg-[#0062C4] shadow-[0_10px_28px_rgba(0,113,227,0.28)] transition-all w-full md:w-auto"
              >
                Get a Quote
                <ArrowRight className="w-4 h-4" />
              </button>
              <a
                href={`https://wa.me/${API_CONFIG.seller.phone.replace(/\D/g, '')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full text-sm font-semibold text-[#1D1D1F] bg-white hover:bg-[#E8E8ED] border border-black/[0.08] transition-colors w-full md:w-auto"
              >
                WhatsApp Our Team
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
