import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Check,
  Code2,
  Cpu,
  Database,
  FileCheck2,
  Gauge,
  GitBranch,
  HardDrive,
  Layers,
  Lock,
  MessageSquare,
  Network,
  RefreshCw,
  ScanSearch,
  Server,
  Shield,
  Smartphone,
  Sparkles,
  Wifi,
  Workflow,
} from 'lucide-react';
import {
  DeliverableIconKey,
  SERVICES_CATALOG,
  ServiceCatalogItem,
} from '../../data/servicesContent';
import { SafeImage } from '../SafeImage';
import { RevealOnScroll } from './RevealOnScroll';

interface ServiceDetailPageProps {
  service: ServiceCatalogItem;
  onNavigate: (path: string) => void;
}

const DELIVERABLE_ICONS: Record<DeliverableIconKey, typeof Code2> = {
  code: Code2,
  smartphone: Smartphone,
  layers: Layers,
  gauge: Gauge,
  network: Network,
  wifi: Wifi,
  gitbranch: GitBranch,
  activity: Activity,
  shield: Shield,
  lock: Lock,
  scan: ScanSearch,
  filecheck: FileCheck2,
  cpu: Cpu,
  workflow: Workflow,
  message: MessageSquare,
  sparkles: Sparkles,
  server: Server,
  harddrive: HardDrive,
  database: Database,
  refresh: RefreshCw,
};

export function ServiceDetailPage({ service, onNavigate }: ServiceDetailPageProps) {
  const otherServices = SERVICES_CATALOG.filter((s) => s.slug !== service.slug);

  return (
    <div className="bg-white text-[#1D1D1F]">
      {/* Bright Color-Accented Hero */}
      <section className={`pt-10 sm:pt-14 pb-20 sm:pb-24 border-b border-black/[0.05] ${service.accent.softBg}`}>
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#515154] hover:text-[#1D1D1F] mb-8 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Home
          </button>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
            <div className="lg:col-span-6 space-y-6">
              <div
                className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold ${service.accent.badgeBg} ${service.accent.badgeText}`}
              >
                <span>
                  {service.index} · {service.id}
                </span>
              </div>

              <h1 className="headline-balance font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-[-0.035em] leading-[1.05] text-[#1D1D1F]">
                {service.headline}
              </h1>

              <p className="text-base sm:text-lg text-[#515154] leading-relaxed">
                {service.heroSummary}
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate(`/quote?service=${service.slug}`)}
                  className={`inline-flex items-center gap-2 px-7 py-3.5 rounded-full text-sm font-semibold text-white ${service.accent.buttonBg} shadow-[0_10px_28px_rgba(0,0,0,0.14)] hover:scale-[1.02] transition-all`}
                >
                  Request a Quote for {service.shortTitle}
                  <ArrowRight className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono text-[#6E6E73]">
                  SAC Code {service.sacCode}
                </span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-[32px] p-2.5 bg-white border border-black/[0.06] shadow-[0_28px_75px_rgba(15,23,42,0.10)]">
                <SafeImage
                  src={service.image}
                  alt={service.imageAlt}
                  className="w-full aspect-[4/3] object-cover rounded-[24px]"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* What We Deliver */}
      <section className="py-20 sm:py-24 bg-white">
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          <RevealOnScroll>
            <div className="max-w-2xl mb-12">
              <p className={`text-xs font-semibold uppercase tracking-wide mb-2 ${service.accent.badgeText}`}>
                What We Deliver
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#1D1D1F]">
                Engineered end-to-end with zero clutter.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {service.deliverables.map((item) => {
                const Icon = DELIVERABLE_ICONS[item.icon] || Sparkles;
                return (
                  <div
                    key={item.title}
                    className="rounded-3xl bg-[#F5F5F7]/70 hover:bg-[#F5F5F7] border border-black/[0.05] p-7 transition-colors"
                  >
                    <div
                      className={`w-11 h-11 rounded-2xl ${service.accent.iconBg} ${service.accent.iconText} flex items-center justify-center mb-5`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="text-lg font-bold text-[#1D1D1F] mb-2">{item.title}</h3>
                    <p className="text-sm text-[#515154] leading-relaxed">{item.detail}</p>
                  </div>
                );
              })}
            </div>
          </RevealOnScroll>
        </div>
      </section>

      {/* 4-Step Process Timeline */}
      <section className="py-20 sm:py-24 bg-[#F5F5F7] border-t border-black/[0.05]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          <RevealOnScroll>
            <div className="text-center max-w-xl mx-auto mb-14">
              <p className={`text-xs font-semibold uppercase tracking-wide mb-2 ${service.accent.badgeText}`}>
                How We Work
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#1D1D1F]">
                Four clear steps from idea to ongoing care.
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {service.workflow.map((wf) => (
                <div
                  key={wf.step}
                  className="rounded-3xl bg-white border border-black/[0.06] p-7 shadow-[0_8px_24px_rgba(0,0,0,0.03)]"
                >
                  <span
                    className={`inline-block font-mono text-xs font-bold px-2.5 py-1 rounded-full ${service.accent.badgeBg} ${service.accent.badgeText} mb-5`}
                  >
                    Step {wf.step}
                  </span>
                  <h3 className="text-lg font-bold text-[#1D1D1F] mb-2">{wf.title}</h3>
                  <p className="text-sm text-[#515154] leading-relaxed">{wf.summary}</p>
                </div>
              ))}
            </div>
          </RevealOnScroll>
        </div>
      </section>

      {/* Tech Stack & Standards */}
      <section className="py-16 sm:py-20 bg-white border-t border-black/[0.05]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 text-center">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#86868B] mb-5">
            Tech Stack &amp; Standards
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 max-w-4xl mx-auto">
            {service.techStack.map((tech) => (
              <span
                key={tech}
                className="px-4 py-2 rounded-full bg-[#F5F5F7] border border-black/[0.05] text-xs font-semibold text-[#1D1D1F]"
              >
                {tech}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Annual Maintenance & Support Tiers */}
      <section className={`py-20 sm:py-24 border-t border-black/[0.05] ${service.accent.softBg}`}>
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          <RevealOnScroll>
            <div className="text-center max-w-2xl mx-auto mb-14">
              <p className={`text-xs font-semibold uppercase tracking-wide mb-2 ${service.accent.badgeText}`}>
                Annual Maintenance &amp; Support
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#1D1D1F]">
                Predictable AMC plans billed with GST.
              </h2>
              <p className="mt-3 text-sm text-[#515154]">
                Indicative annual retainers in INR (plus 18% GST). Final scope tailored to your
                team size and SLA target.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {service.amcTiers.map((tier) => (
                <div
                  key={tier.name}
                  className={`rounded-[32px] p-8 flex flex-col justify-between bg-white border transition-all ${
                    tier.featured
                      ? `${service.accent.borderSoft} ring-2 ring-offset-2 ring-black/5 shadow-[0_24px_60px_rgba(0,0,0,0.08)]`
                      : 'border-black/[0.06] shadow-[0_8px_28px_rgba(0,0,0,0.04)]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <h3 className="text-xl font-bold text-[#1D1D1F]">{tier.name}</h3>
                      {tier.featured && (
                        <span
                          className={`px-3 py-1 rounded-full text-[11px] font-semibold ${service.accent.badgeBg} ${service.accent.badgeText}`}
                        >
                          Recommended
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#6E6E73] mb-5">{tier.audience}</p>
                    <p className="text-3xl font-bold font-mono tabular-nums text-[#1D1D1F] tracking-tight">
                      {tier.annualPrice}
                    </p>
                    <p className={`text-xs font-semibold mt-1.5 mb-6 ${service.accent.badgeText}`}>
                      {tier.slaResponse}
                    </p>

                    <ul className="space-y-3 border-t border-black/[0.06] pt-6">
                      {tier.includes.map((inc) => (
                        <li key={inc} className="flex items-start gap-2.5 text-sm text-[#515154]">
                          <Check className={`w-4 h-4 shrink-0 mt-0.5 ${service.accent.iconText}`} />
                          <span>{inc}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => onNavigate(`/quote?service=${service.slug}`)}
                    className={`mt-8 w-full py-3 rounded-full text-sm font-semibold transition-all ${
                      tier.featured
                        ? `text-white ${service.accent.buttonBg}`
                        : 'text-[#1D1D1F] bg-[#F5F5F7] hover:bg-[#E8E8ED]'
                    }`}
                  >
                    Request {tier.name} Quote
                  </button>
                </div>
              ))}
            </div>
          </RevealOnScroll>
        </div>
      </section>

      {/* Explore Other Pillars */}
      <section className="py-16 sm:py-20 bg-white border-t border-black/[0.05]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
            <h3 className="text-xl font-bold text-[#1D1D1F]">Explore other pillars</h3>
            <button
              type="button"
              onClick={() => onNavigate(`/quote?service=${service.slug}`)}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0071E3] hover:text-[#005BB5]"
            >
              Start a conversation
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {otherServices.map((other) => (
              <button
                key={other.slug}
                type="button"
                onClick={() => onNavigate(`/services/${other.slug}`)}
                className={`text-left rounded-3xl p-5 ${other.accent.softBg} border ${other.accent.borderSoft} hover:scale-[1.02] transition-transform`}
              >
                <span className={`text-[11px] font-mono font-semibold ${other.accent.badgeText}`}>
                  {other.index}
                </span>
                <p className="text-sm font-bold text-[#1D1D1F] mt-1">{other.shortTitle}</p>
                <p className="text-xs text-[#6E6E73] mt-1">{other.navDescription}</p>
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
