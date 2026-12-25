import {
  ArrowRight,
  BellRing,
  Cpu,
  Database,
  FileCheck2,
  Globe,
  Network,
  Server,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { SERVICES_CATALOG } from '../../data/servicesContent';
import { SafeImage } from '../SafeImage';
import { RevealOnScroll } from './RevealOnScroll';

interface HomePageProps {
  onNavigate: (path: string) => void;
}

const SLUG_ICON: Record<string, typeof Globe> = {
  'web-app-building': Globe,
  'network-infrastructure': Network,
  'security-solutions': ShieldCheck,
  'ai-automation': Cpu,
  'server-implementation': Server,
};

export function HomePage({ onNavigate }: HomePageProps) {
  const scrollToShowcase = () => {
    const el = document.getElementById('services-showcase');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="bg-white text-[#1D1D1F]">
      {/* Bright Vibrant Apple MacBook Neo Hero */}
      <section className="relative overflow-hidden bg-white pt-14 sm:pt-20 pb-20 sm:pb-28">
        {/* Soft joyful ambient gradients */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[1100px] h-[520px] rounded-full opacity-45 blur-3xl"
          style={{
            background:
              'radial-gradient(circle at 25% 40%, #CBE4FF 0%, transparent 50%), radial-gradient(circle at 70% 35%, #E4DBFF 0%, transparent 48%), radial-gradient(circle at 50% 80%, #D3F9E4 0%, transparent 48%)',
          }}
        />

        <div className="relative max-w-7xl mx-auto px-5 sm:px-8 text-center">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#F5F5F7] border border-black/[0.06] text-xs font-semibold text-[#1D1D1F] mb-6">
            <Sparkles className="w-3.5 h-3.5 text-[#0071E3]" />
            IT, Cybersecurity &amp; Automation · Tamil Nadu
          </div>

          <h1 className="headline-balance font-display text-5xl sm:text-6xl lg:text-[78px] font-bold tracking-[-0.04em] leading-[1.03] text-[#1D1D1F] max-w-5xl mx-auto">
            Smart IT built to feel{' '}
            <span className="neo-gradient-text">effortlessly bright.</span>
          </h1>

          <p className="mt-6 text-lg sm:text-xl text-[#515154] max-w-2xl mx-auto leading-relaxed font-normal">
            Websites, networks, cybersecurity, automation, and servers — designed as one seamless
            stack so your business runs faster every day.
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-3.5">
            <button
              type="button"
              onClick={() => onNavigate('/quote')}
              className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full text-sm font-semibold text-white bg-[#0071E3] hover:bg-[#0062C4] shadow-[0_10px_28px_rgba(0,113,227,0.28)] hover:scale-[1.02] transition-all"
            >
              Get a Quote
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={scrollToShowcase}
              className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full text-sm font-semibold text-[#1D1D1F] bg-[#F5F5F7] hover:bg-[#E8E8ED] transition-all"
            >
              Explore Services
            </button>
          </div>

          {/* Floating Hero Studio Visual */}
          <div className="mt-14 sm:mt-16 max-w-6xl mx-auto">
            <div className="neo-float rounded-[32px] p-2 sm:p-3 bg-white/80 backdrop-blur-xl border border-black/[0.06] shadow-[0_32px_90px_rgba(15,23,42,0.10)]">
              <SafeImage
                src="/src/assets/images/neo_hero_connectivity_1798226156213.jpg"
                alt="Bright translucent floating 3D glass modules representing modern connectivity and cloud engineering"
                className="w-full aspect-[16/9] object-cover rounded-[24px]"
              />
            </div>
          </div>

          {/* Subtle Pillar Quick Jump Strip */}
          <div className="mt-10 flex flex-wrap items-center justify-center gap-2.5">
            {SERVICES_CATALOG.map((svc) => {
              const Icon = SLUG_ICON[svc.slug] || Globe;
              return (
                <button
                  key={svc.slug}
                  type="button"
                  onClick={() => onNavigate(`/services/${svc.slug}`)}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold ${svc.accent.softBg} ${svc.accent.badgeText} border ${svc.accent.borderSoft} hover:scale-[1.03] transition-transform`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {svc.shortTitle}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5 Full-Width Alternating Bright & Pastel Service Showcase Bands */}
      <div id="services-showcase">
        {SERVICES_CATALOG.map((svc, idx) => {
          const isPastel = idx % 2 === 0;
          const imageLeft = idx % 2 === 1;
          const Icon = SLUG_ICON[svc.slug] || Globe;

          return (
            <section
              key={svc.slug}
              className={`py-20 sm:py-28 border-t border-black/[0.05] ${
                isPastel ? svc.accent.softBg : 'bg-white'
              }`}
            >
              <div className="max-w-7xl mx-auto px-5 sm:px-8">
                <RevealOnScroll>
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
                    {/* Text Column */}
                    <div
                      className={`lg:col-span-5 space-y-6 ${
                        imageLeft ? 'lg:order-2' : 'lg:order-1'
                      }`}
                    >
                      <div
                        className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold ${svc.accent.badgeBg} ${svc.accent.badgeText}`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>
                          {svc.index} · {svc.shortTitle}
                        </span>
                      </div>

                      <h2 className="headline-balance font-display text-4xl sm:text-5xl font-bold tracking-[-0.035em] leading-[1.06] text-[#1D1D1F]">
                        {svc.headline}
                      </h2>

                      <p className="text-base sm:text-lg text-[#515154] leading-relaxed">
                        {svc.punchline}
                      </p>

                      {/* Clean single highlight metric */}
                      <div className="inline-flex items-baseline gap-3 px-5 py-3.5 rounded-2xl bg-white border border-black/[0.06] shadow-[0_8px_24px_rgba(0,0,0,0.03)]">
                        <span
                          className={`text-2xl sm:text-3xl font-bold tracking-tight bg-gradient-to-r ${svc.accent.gradientText} bg-clip-text text-transparent font-mono tabular-nums`}
                        >
                          {svc.highlightMetric.value}
                        </span>
                        <span className="text-xs font-medium text-[#6E6E73]">
                          {svc.highlightMetric.label}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/services/${svc.slug}`)}
                          className={`inline-flex items-center gap-2 px-6 py-3 rounded-full text-sm font-semibold text-white ${svc.accent.buttonBg} shadow-[0_8px_24px_rgba(0,0,0,0.12)] hover:scale-[1.02] transition-all`}
                        >
                          Learn more
                          <ArrowRight className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigate(`/quote?service=${svc.slug}`)}
                          className="inline-flex items-center gap-1.5 px-5 py-3 rounded-full text-sm font-semibold text-[#1D1D1F] bg-white/90 hover:bg-white border border-black/[0.08] transition-colors"
                        >
                          Get quote
                        </button>
                      </div>
                    </div>

                    {/* Studio Render Column */}
                    <div
                      className={`lg:col-span-7 ${
                        imageLeft ? 'lg:order-1' : 'lg:order-2'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onNavigate(`/services/${svc.slug}`)}
                        className="group block w-full text-left rounded-[32px] p-2.5 bg-white border border-black/[0.06] shadow-[0_24px_70px_rgba(15,23,42,0.08)] hover:shadow-[0_32px_85px_rgba(15,23,42,0.12)] transition-all duration-300"
                      >
                        <div className="overflow-hidden rounded-[24px]">
                          <SafeImage
                            src={svc.image}
                            alt={svc.imageAlt}
                            className="w-full aspect-[4/3] object-cover group-hover:scale-[1.03] transition-transform duration-500"
                          />
                        </div>
                      </button>
                    </div>
                  </div>
                </RevealOnScroll>
              </div>
            </section>
          );
        })}
      </div>

      {/* Bright Apple-Style Bento Grid Highlights */}
      <section className="py-24 sm:py-32 bg-[#F5F5F7] border-t border-black/[0.05]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          <RevealOnScroll>
            <div className="text-center max-w-2xl mx-auto mb-14">
              <p className="text-xs font-semibold tracking-wide text-[#0071E3] uppercase mb-3">
                Built for Clarity
              </p>
              <h2 className="headline-balance font-display text-4xl sm:text-5xl font-bold tracking-[-0.035em] text-[#1D1D1F]">
                Everything runs smoother together.
              </h2>
              <p className="mt-4 text-base text-[#515154]">
                Practical engineering paired with proactive renewal tracking and Indian GST-ready
                billing — zero guesswork.
              </p>
            </div>
          </RevealOnScroll>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
            {/* Wide Card 1 */}
            <div className="md:col-span-7 rounded-[32px] bg-gradient-to-br from-[#0071E3] via-[#2563EB] to-[#5856D6] p-8 sm:p-10 text-white shadow-[0_20px_50px_rgba(0,113,227,0.22)]">
              <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur flex items-center justify-center mb-6">
                <BellRing className="w-6 h-6 text-white" />
              </div>
              <h3 className="text-2xl sm:text-3xl font-bold tracking-tight mb-3">
                Zero missed renewals.
              </h3>
              <p className="text-blue-100 text-sm sm:text-base leading-relaxed max-w-md mb-8">
                Automated 30, 15, 7, and 1-day alert windows keep SSL certificates, firewalls,
                servers, domains, and AMC contracts healthy year-round.
              </p>
              <div className="flex flex-wrap gap-2">
                {['30 Days', '15 Days', '7 Days', '1 Day'].map((w) => (
                  <span
                    key={w}
                    className="px-3.5 py-1.5 rounded-full bg-white/20 text-xs font-semibold font-mono tabular-nums"
                  >
                    {w}
                  </span>
                ))}
              </div>
            </div>

            {/* Card 2 */}
            <div className="md:col-span-5 rounded-[32px] bg-white border border-black/[0.06] p-8 sm:p-10 flex flex-col justify-between shadow-[0_12px_36px_rgba(0,0,0,0.04)]">
              <div>
                <div className="w-12 h-12 rounded-2xl bg-[#DCF7E7] text-[#16A34A] flex items-center justify-center mb-6">
                  <FileCheck2 className="w-6 h-6" />
                </div>
                <h3 className="text-2xl font-bold tracking-tight text-[#1D1D1F] mb-2">
                  Indian GST ready.
                </h3>
                <p className="text-sm text-[#515154] leading-relaxed">
                  Automatic 9% CGST + 9% SGST for Tamil Nadu (33) and 18% IGST inter-state billing
                  with SAC codes and printable Tax Invoices.
                </p>
              </div>
              <div className="mt-8 pt-6 border-t border-black/[0.06] flex items-center justify-between text-xs font-mono text-[#6E6E73]">
                <span>SAC 998313–998319</span>
                <span className="font-semibold text-[#16A34A]">18% GST</span>
              </div>
            </div>

            {/* Card 3 */}
            <div className="md:col-span-4 rounded-[32px] bg-[#FFF6EE] border border-[#FFD9BC] p-8 shadow-[0_12px_30px_rgba(234,88,12,0.06)]">
              <div className="w-11 h-11 rounded-2xl bg-[#FFE8D4] text-[#EA580C] flex items-center justify-center mb-5">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h3 className="text-xl font-bold tracking-tight text-[#1D1D1F] mb-2">
                Security by default.
              </h3>
              <p className="text-sm text-[#515154] leading-relaxed">
                MFA, least-privilege rules, encrypted backups, and practical quarterly audits keep
                your business resilient.
              </p>
            </div>

            {/* Card 4 */}
            <div className="md:col-span-4 rounded-[32px] bg-[#ECFDFB] border border-[#BCEFE8] p-8 shadow-[0_12px_30px_rgba(8,145,178,0.06)]">
              <div className="w-11 h-11 rounded-2xl bg-[#D5F7F3] text-[#0891B2] flex items-center justify-center mb-5">
                <Zap className="w-5 h-5" />
              </div>
              <h3 className="text-xl font-bold tracking-tight text-[#1D1D1F] mb-2">
                Fast local response.
              </h3>
              <p className="text-sm text-[#515154] leading-relaxed">
                Chennai and Coimbatore engineering support for remote triage and scheduled on-site
                infrastructure visits across Tamil Nadu.
              </p>
            </div>

            {/* Card 5 */}
            <div className="md:col-span-4 rounded-[32px] bg-[#F4F3FF] border border-[#DCD8FF] p-8 shadow-[0_12px_30px_rgba(88,86,214,0.06)]">
              <div className="w-11 h-11 rounded-2xl bg-[#E6E4FF] text-[#5856D6] flex items-center justify-center mb-5">
                <Database className="w-5 h-5" />
              </div>
              <h3 className="text-xl font-bold tracking-tight text-[#1D1D1F] mb-2">
                Full data ownership.
              </h3>
              <p className="text-sm text-[#515154] leading-relaxed">
                Powered by clean MySQL + PHP REST API you host directly on your own Hostinger
                Business account alongside WordPress.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Vibrant Soft-Gradient Final CTA Band */}
      <section className="py-24 sm:py-28 bg-white">
        <div className="max-w-5xl mx-auto px-5 sm:px-8">
          <div
            className="rounded-[36px] px-7 sm:px-14 py-14 sm:py-20 text-center border border-black/[0.05] shadow-[0_24px_70px_rgba(0,113,227,0.08)]"
            style={{
              background:
                'linear-gradient(135deg, #EEF6FF 0%, #F4F0FF 48%, #ECFCF3 100%)',
            }}
          >
            <h2 className="headline-balance font-display text-3xl sm:text-5xl font-bold tracking-[-0.035em] text-[#1D1D1F] max-w-2xl mx-auto">
              Ready to upgrade how your business runs?
            </h2>
            <p className="mt-4 text-base sm:text-lg text-[#515154] max-w-xl mx-auto">
              Tell us about your project, network, or annual AMC goals. We&apos;ll send a clear,
              GST-ready proposal within one business day.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
              <button
                type="button"
                onClick={() => onNavigate('/quote')}
                className="inline-flex items-center gap-2 px-8 py-3.5 rounded-full text-sm font-semibold text-white bg-[#0071E3] hover:bg-[#0062C4] shadow-[0_10px_28px_rgba(0,113,227,0.28)] hover:scale-[1.02] transition-all"
              >
                Get a Quote
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/about')}
                className="px-7 py-3.5 rounded-full text-sm font-semibold text-[#1D1D1F] bg-white hover:bg-[#F5F5F7] border border-black/[0.08] transition-colors"
              >
                About Us
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
