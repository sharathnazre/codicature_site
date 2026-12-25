import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown } from 'lucide-react';
import { CmsService, EnterpriseStoreState, PortfolioProject, BlogPost } from '../../types/enterprise';
import { submitWebsiteEnquiry } from '../../services/platformStore';
import { SafeImage } from '../SafeImage';

interface PublicNavProps {
  state: EnterpriseStoreState;
  onNavigate: (path: string) => void;
}

// ---------------- Services Catalog (/services) ----------------
export function ServicesCatalogPage({ state, onNavigate }: PublicNavProps) {
  const [selectedCat, setSelectedCat] = useState<string>('All');
  const published = state.services.filter((s) => s.published);
  const categories = ['All', ...Array.from(new Set(published.map((s) => s.category)))];
  const filtered = selectedCat === 'All' ? published : published.filter((s) => s.category === selectedCat);

  return (
    <div className="bg-white">
      <section className="py-16 sm:py-24 bg-[#F5F5F7] border-b border-black/[0.05]">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
          <p className="text-xs font-semibold text-[#515154] mb-3">All Services</p>
          <h1 className="headline-balance text-4xl sm:text-6xl font-bold tracking-[-0.035em] text-[#1D1D1F] max-w-3xl">
            Every layer of your digital foundation.
          </h1>
          <p className="mt-4 text-base sm:text-lg text-[#515154] max-w-2xl">
            {published.length} focused services managed directly in the CMS — from web design and cloud infrastructure to cybersecurity and annual maintenance.
          </p>

          <div className="mt-8 flex flex-wrap gap-2">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCat(cat)}
                className={`px-4 py-2 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
                  selectedCat === cat
                    ? 'text-white'
                    : 'bg-white text-[#515154] hover:text-[#1D1D1F] border border-black/[0.08]'
                }`}
                style={selectedCat === cat ? { backgroundColor: 'var(--cc-navy)' } : undefined}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="py-16 sm:py-20">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((svc) => (
            <button
              key={svc.id}
              type="button"
              onClick={() => onNavigate(`/services/${svc.slug}`)}
              className="group text-left p-7 border border-black/[0.06] hover:shadow-[0_18px_48px_rgba(18,59,93,0.08)] transition-all flex flex-col justify-between min-h-[260px]"
              style={{ backgroundColor: svc.surfaceBg, borderRadius: 'var(--cc-radius)' }}
            >
              <div>
                <p className="text-xs font-mono text-[#6E6E73] mb-3">
                  {svc.index} · {svc.category}
                </p>
                <h2 className="text-xl font-bold text-[#1D1D1F] mb-2">{svc.title}</h2>
                <p className="text-sm text-[#515154] leading-relaxed">{svc.summary}</p>
              </div>
              <span
                className="inline-flex items-center gap-1.5 text-xs font-semibold pt-6"
                style={{ color: svc.accentColor }}
              >
                Explore Service <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

// ---------------- Dynamic Service Detail Page (/services/:slug) ----------------
export function DynamicServicePage({
  service,
  state,
  onNavigate,
}: PublicNavProps & { service: CmsService }) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const related = state.services
    .filter((s) => s.published && s.slug !== service.slug && s.category === service.category)
    .slice(0, 3);

  return (
    <div className="bg-white">
      <section className="pt-10 pb-20 sm:pb-24 border-b border-black/[0.05]" style={{ backgroundColor: service.surfaceBg }}>
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
          <button
            type="button"
            onClick={() => onNavigate('/services')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#515154] hover:text-[#1D1D1F] mb-8"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All Services
          </button>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
            <div className="lg:col-span-6 space-y-5">
              <p className="text-xs font-mono font-semibold text-[#515154]">
                {service.index} · {service.category}
              </p>
              <h1 className="headline-balance text-4xl sm:text-5xl lg:text-6xl font-bold tracking-[-0.035em] leading-[1.06] text-[#1D1D1F]">
                {service.headline}
              </h1>
              <p className="text-base sm:text-lg text-[#515154] leading-relaxed">{service.overview}</p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate(`/contact?service=${service.slug}`)}
                  className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full text-sm font-semibold text-white"
                  style={{ backgroundColor: service.accentColor }}
                >
                  Enquire About {service.shortTitle}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="lg:col-span-6">
              <div className="overflow-hidden border border-black/[0.06] bg-white shadow-[0_24px_64px_rgba(18,59,93,0.08)]" style={{ borderRadius: 'var(--cc-radius)' }}>
                <SafeImage src={service.heroImage} alt={service.title} className="w-full aspect-[4/3] object-cover" />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="py-16 sm:py-24">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-5 space-y-4">
            <p className="text-xs font-semibold text-[#6E6E73]">Key Capabilities</p>
            <h2 className="text-3xl font-bold text-[#1D1D1F]">What is included.</h2>
            <ul className="space-y-3 pt-2 text-sm text-[#515154]">
              {service.benefits.map((b) => (
                <li key={b} className="pb-3 border-b border-black/[0.06]">
                  {b}
                </li>
              ))}
            </ul>
          </div>
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-5">
            {service.subServices.map((sub) => (
              <div
                key={sub.title}
                className="p-6 bg-[#F5F5F7] border border-black/[0.04]"
                style={{ borderRadius: 'var(--cc-radius)' }}
              >
                <h3 className="text-base font-bold text-[#1D1D1F] mb-2">{sub.title}</h3>
                <p className="text-sm text-[#515154] leading-relaxed">{sub.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-16 sm:py-20 bg-[#F5F5F7] border-t border-black/[0.05]">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
          <h2 className="text-3xl font-bold text-[#1D1D1F] mb-10">Implementation Process</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {service.processSteps.map((st) => (
              <div key={st.step} className="bg-white border border-black/[0.06] p-6" style={{ borderRadius: 'var(--cc-radius)' }}>
                <p className="text-xs font-mono font-bold mb-3" style={{ color: service.accentColor }}>
                  {st.step}
                </p>
                <h3 className="text-lg font-bold text-[#1D1D1F] mb-1.5">{st.title}</h3>
                <p className="text-sm text-[#515154]">{st.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-16 sm:py-20 bg-white border-t border-black/[0.05]">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-5">
            <h3 className="text-xl font-bold text-[#1D1D1F] mb-4">Technologies &amp; Standards</h3>
            <p className="text-sm text-[#515154] leading-relaxed">
              {service.technologies.join(' · ')}
            </p>
            <h3 className="text-xl font-bold text-[#1D1D1F] mt-8 mb-4">Common Use Cases</h3>
            <p className="text-sm text-[#515154] leading-relaxed">
              {service.useCases.join(' · ')}
            </p>
          </div>
          <div className="lg:col-span-7">
            <h3 className="text-xl font-bold text-[#1D1D1F] mb-4">Frequently Asked Questions</h3>
            <div className="divide-y divide-black/[0.08] border-y border-black/[0.08]">
              {service.faqs.map((f, idx) => (
                <div key={f.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                    className="w-full py-4 flex items-center justify-between gap-4 text-left"
                  >
                    <span className="text-sm font-semibold text-[#1D1D1F]">{f.q}</span>
                    <ChevronDown className={`w-4 h-4 text-[#6E6E73] transition-transform ${openFaq === idx ? 'rotate-180' : ''}`} />
                  </button>
                  {openFaq === idx && <p className="pb-4 text-sm text-[#515154]">{f.a}</p>}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {related.length > 0 && (
        <section className="py-14 bg-[#F5F5F7] border-t border-black/[0.05]">
          <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
            <h3 className="text-lg font-bold text-[#1D1D1F] mb-6">Related Services</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {related.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onNavigate(`/services/${r.slug}`)}
                  className="text-left bg-white border border-black/[0.06] p-6 hover:border-black/[0.15] transition-colors"
                  style={{ borderRadius: 'var(--cc-radius)' }}
                >
                  <p className="text-xs font-mono text-[#6E6E73]">{r.index}</p>
                  <p className="text-base font-bold text-[#1D1D1F] mt-1">{r.title}</p>
                  <p className="text-xs text-[#515154] mt-1">{r.summary}</p>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

// ---------------- Solutions & Industries (/solutions, /industries) ----------------
export function SolutionsPage({ state, onNavigate }: PublicNavProps) {
  return (
    <div className="bg-white">
      <section className="py-16 sm:py-24 bg-[#F5F5F7] border-b border-black/[0.05]">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
          <p className="text-xs font-semibold text-[#515154] mb-3">Solutions &amp; Industries</p>
          <h1 className="headline-balance text-4xl sm:text-6xl font-bold tracking-[-0.035em] text-[#1D1D1F] max-w-3xl">
            Technology aligned to your industry.
          </h1>
        </div>
      </section>
      <section className="py-16 sm:py-20">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8 grid grid-cols-1 md:grid-cols-2 gap-6">
          {state.solutions.filter((s) => s.published).map((sol) => (
            <div
              key={sol.id}
              className="p-8 border border-black/[0.06] space-y-4"
              style={{ backgroundColor: sol.surfaceBg, borderRadius: 'var(--cc-radius)' }}
            >
              <p className="text-xs font-medium text-[#6E6E73]">{sol.audience}</p>
              <h2 className="text-2xl font-bold text-[#1D1D1F]">{sol.title}</h2>
              <p className="text-sm text-[#515154] leading-relaxed">{sol.summary}</p>
              <ul className="space-y-1.5 text-sm text-[#1D1D1F]/80">
                {sol.outcomes.map((o) => (
                  <li key={o}>— {o}</li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => onNavigate('/contact')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold pt-2"
                style={{ color: sol.accentColor }}
              >
                Discuss this solution <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

// ---------------- Technologies (/technologies) ----------------
export function TechnologiesPage({ state }: PublicNavProps) {
  const categories = Array.from(new Set(state.technologies.map((t) => t.category)));
  return (
    <div className="bg-white">
      <section className="py-16 sm:py-24 bg-[#F5F5F7] border-b border-black/[0.05]">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
          <p className="text-xs font-semibold text-[#515154] mb-3">Technology Ecosystem</p>
          <h1 className="headline-balance text-4xl sm:text-6xl font-bold tracking-[-0.035em] text-[#1D1D1F] max-w-3xl">
            Platforms we deploy and manage.
          </h1>
          <p className="mt-4 text-sm sm:text-base text-[#515154] max-w-2xl">
            All third-party product names belong to their respective owners and are listed strictly to indicate technical experience.
          </p>
        </div>
      </section>
      <section className="py-16 sm:py-20">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8 space-y-12">
          {categories.map((cat) => (
            <div key={cat}>
              <h2 className="text-xl font-bold text-[#1D1D1F] mb-5">{cat}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {state.technologies
                  .filter((t) => t.category === cat)
                  .sort((a, b) => a.order - b.order)
                  .map((tech) => (
                    <div
                      key={tech.id}
                      className="p-6 bg-[#F5F5F7] border border-black/[0.05]"
                      style={{ borderRadius: 'var(--cc-radius)' }}
                    >
                      <h3 className="text-lg font-bold text-[#1D1D1F]">{tech.name}</h3>
                      <p className="text-sm text-[#515154] mt-1.5 leading-relaxed">{tech.description}</p>
                      {tech.officialPartnerVerified && (
                        <p className="text-xs font-semibold text-[#007AFF] mt-3">
                          Verified official partner
                        </p>
                      )}
                    </div>
                  ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

// ---------------- Portfolio & Case Study (/work, /work/:slug) ----------------
export function PortfolioPage({ state, onNavigate }: PublicNavProps) {
  const list = state.portfolio.filter((p) => p.published && p.approvedForPublic);
  return (
    <div className="bg-white">
      <section className="py-16 sm:py-24 bg-[#F5F5F7] border-b border-black/[0.05]">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
          <p className="text-xs font-semibold text-[#515154] mb-3">Our Work</p>
          <h1 className="headline-balance text-4xl sm:text-6xl font-bold tracking-[-0.035em] text-[#1D1D1F] max-w-3xl">
            Selected architectures &amp; projects.
          </h1>
        </div>
      </section>
      <section className="py-16 sm:py-20">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {list.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onNavigate(`/work/${p.slug}`)}
              className="group text-left bg-white border border-black/[0.06] overflow-hidden hover:shadow-[0_20px_50px_rgba(18,59,93,0.08)] transition-all"
              style={{ borderRadius: 'var(--cc-radius)' }}
            >
              <SafeImage src={p.imageUrl} alt={p.title} className="w-full aspect-[4/3] object-cover" />
              <div className="p-6 space-y-2">
                <p className="text-xs text-[#6E6E73]">
                  {p.category} · {p.clientDisplayName}
                </p>
                <h2 className="text-lg font-bold text-[#1D1D1F]">{p.title}</h2>
                <p className="text-sm text-[#515154]">{p.summary}</p>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

export function CaseStudyDetailPage({ project, onNavigate }: { project: PortfolioProject; onNavigate: (p: string) => void }) {
  return (
    <div className="bg-white py-14 sm:py-20">
      <div className="max-w-5xl mx-auto px-5 sm:px-8 space-y-10">
        <button
          type="button"
          onClick={() => onNavigate('/work')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#515154] hover:text-[#1D1D1F]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Our Work
        </button>
        <div>
          <p className="text-xs text-[#6E6E73] mb-3">
            {project.category} · {project.industry} · {project.clientDisplayName}
          </p>
          <h1 className="headline-balance text-4xl sm:text-5xl font-bold text-[#1D1D1F]">{project.title}</h1>
          <p className="mt-4 text-lg text-[#515154]">{project.summary}</p>
        </div>
        <div className="overflow-hidden border border-black/[0.06]" style={{ borderRadius: 'var(--cc-radius)' }}>
          <SafeImage src={project.imageUrl} alt={project.title} className="w-full aspect-[16/9] object-cover" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div>
            <h2 className="text-xl font-bold text-[#1D1D1F] mb-2">Challenge</h2>
            <p className="text-sm text-[#515154] leading-relaxed">{project.challenge}</p>
          </div>
          <div>
            <h2 className="text-xl font-bold text-[#1D1D1F] mb-2">Approach</h2>
            <p className="text-sm text-[#515154] leading-relaxed">{project.solution}</p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-6 border-t border-black/[0.06]">
          <div>
            <h3 className="text-base font-bold text-[#1D1D1F] mb-2">Deliverables</h3>
            <ul className="space-y-1 text-sm text-[#515154]">
              {project.deliverables.map((d) => <li key={d}>— {d}</li>)}
            </ul>
          </div>
          <div>
            <h3 className="text-base font-bold text-[#1D1D1F] mb-2">Technologies</h3>
            <p className="text-sm text-[#515154]">{project.technologies.join(' · ')}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------- Insights & Article Detail (/insights, /insights/:slug) ----------------
export function InsightsPage({ state, onNavigate }: PublicNavProps) {
  const posts = state.blogPosts.filter((p) => p.status === 'published');
  return (
    <div className="bg-white">
      <section className="py-16 sm:py-24 bg-[#F5F5F7] border-b border-black/[0.05]">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
          <p className="text-xs font-semibold text-[#515154] mb-3">Insights &amp; Articles</p>
          <h1 className="headline-balance text-4xl sm:text-6xl font-bold tracking-[-0.035em] text-[#1D1D1F] max-w-3xl">
            Notes from engineering &amp; operations.
          </h1>
        </div>
      </section>
      <section className="py-16 sm:py-20">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8 grid grid-cols-1 md:grid-cols-3 gap-6">
          {posts.map((post) => (
            <button
              key={post.id}
              type="button"
              onClick={() => onNavigate(`/insights/${post.slug}`)}
              className="group text-left bg-white border border-black/[0.06] overflow-hidden hover:shadow-[0_18px_48px_rgba(18,59,93,0.07)] transition-all"
              style={{ borderRadius: 'var(--cc-radius)' }}
            >
              <SafeImage src={post.coverImage} alt={post.title} className="w-full aspect-[16/10] object-cover" />
              <div className="p-6 space-y-2">
                <p className="text-xs text-[#6E6E73]">
                  {post.category} · {post.publishedAt} · {post.readTime}
                </p>
                <h2 className="text-lg font-bold text-[#1D1D1F]">{post.title}</h2>
                <p className="text-sm text-[#515154]">{post.excerpt}</p>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

export function ArticleDetailPage({ post, onNavigate }: { post: BlogPost; onNavigate: (p: string) => void }) {
  return (
    <article className="bg-white py-14 sm:py-20">
      <div className="max-w-3xl mx-auto px-5 sm:px-8 space-y-6">
        <button
          type="button"
          onClick={() => onNavigate('/insights')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#515154] hover:text-[#1D1D1F]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          All Insights
        </button>
        <p className="text-xs text-[#6E6E73]">
          {post.category} · {post.publishedAt} · {post.readTime} · {post.author}
        </p>
        <h1 className="headline-balance text-3xl sm:text-5xl font-bold text-[#1D1D1F] leading-tight">{post.title}</h1>
        <div className="overflow-hidden border border-black/[0.06]" style={{ borderRadius: 'var(--cc-radius)' }}>
          <SafeImage src={post.coverImage} alt={post.title} className="w-full aspect-[16/9] object-cover" />
        </div>
        <div className="text-base sm:text-lg text-[#515154] leading-relaxed whitespace-pre-line pt-2">
          {post.content}
        </div>
      </div>
    </article>
  );
}

// ---------------- Contact Page (/contact) ----------------
export function ContactPage({ state, preselectedService }: PublicNavProps & { preselectedService?: string | null }) {
  const matched = preselectedService ? state.services.find((s) => s.slug === preselectedService) : null;
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState(state.company.locations[0]?.city || 'Coimbatore');
  const [service, setService] = useState(matched?.title || state.services[0]?.title || '');
  const [message, setMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [refNo, setRefNo] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim() || !email.includes('@') || message.trim().length < 10) {
      setError('Please complete your name, valid email, and message (at least 10 characters).');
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

  return (
    <div className="bg-[#F5F5F7] py-16 sm:py-24">
      <div className="max-w-[1260px] mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        <div className="lg:col-span-5 space-y-6">
          <p className="text-xs font-semibold text-[#515154]">Contact Us</p>
          <h1 className="headline-balance text-4xl sm:text-5xl font-bold tracking-[-0.035em] text-[#1D1D1F]">
            Let&apos;s build something together.
          </h1>
          <p className="text-base text-[#515154] leading-relaxed">
            Share your website, cloud, infrastructure, or maintenance requirements. Every enquiry routes directly into our internal team queue.
          </p>
          <div className="space-y-4 pt-4 border-t border-black/[0.08] text-sm">
            <div>
              <p className="text-xs font-semibold text-[#6E6E73]">Email</p>
              <a href={`mailto:${state.company.email}`} className="font-semibold text-[#1D1D1F]">
                {state.company.email}
              </a>
            </div>
            <div>
              <p className="text-xs font-semibold text-[#6E6E73]">Locations</p>
              <p className="font-medium text-[#1D1D1F]">
                {state.company.locations.map((l) => l.city).join(' · ')}
              </p>
            </div>
            {state.company.whatsapp && (
              <a
                href={`https://wa.me/${state.company.whatsapp.replace(/\D/g, '')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-semibold text-white bg-[#123B5D]"
              >
                Message on WhatsApp
              </a>
            )}
          </div>
        </div>

        <div className="lg:col-span-7">
          {refNo ? (
            <div className="bg-white border border-black/[0.06] p-10 text-center space-y-3" style={{ borderRadius: 'var(--cc-radius)' }}>
              <h2 className="text-2xl font-bold text-[#1D1D1F]">Enquiry received.</h2>
              <p className="text-sm text-[#515154]">
                Reference ID: <span className="font-mono font-semibold text-[#007AFF]">{refNo}</span>
              </p>
              <p className="text-xs text-[#6E6E73]">We will respond to {email} shortly.</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="bg-white border border-black/[0.06] p-7 sm:p-10 space-y-4" style={{ borderRadius: 'var(--cc-radius)' }}>
              <input type="text" tabIndex={-1} autoComplete="off" className="hidden" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} aria-hidden="true" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name *" className="px-4 py-3 text-sm bg-[#F5F5F7] rounded-xl outline-none focus:ring-2 focus:ring-[#007AFF]/40" />
                <input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Organization" className="px-4 py-3 text-sm bg-[#F5F5F7] rounded-xl outline-none focus:ring-2 focus:ring-[#007AFF]/40" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email *" className="px-4 py-3 text-sm bg-[#F5F5F7] rounded-xl outline-none focus:ring-2 focus:ring-[#007AFF]/40" />
                <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone / WhatsApp" className="px-4 py-3 text-sm bg-[#F5F5F7] rounded-xl outline-none focus:ring-2 focus:ring-[#007AFF]/40" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <select value={location} onChange={(e) => setLocation(e.target.value)} className="px-4 py-3 text-sm bg-[#F5F5F7] rounded-xl outline-none">
                  {state.company.locations.map((loc) => <option key={loc.city} value={loc.city}>{loc.city}</option>)}
                  <option value="Other">Other</option>
                </select>
                <select value={service} onChange={(e) => setService(e.target.value)} className="px-4 py-3 text-sm bg-[#F5F5F7] rounded-xl outline-none">
                  {state.services.filter((s) => s.published).map((s) => <option key={s.id} value={s.title}>{s.title}</option>)}
                </select>
              </div>
              <textarea rows={5} required value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Tell us about your requirements *" className="w-full px-4 py-3 text-sm bg-[#F5F5F7] rounded-xl outline-none focus:ring-2 focus:ring-[#007AFF]/40" />
              {error && <p className="text-xs text-red-700 bg-red-50 rounded-xl px-4 py-2.5">{error}</p>}
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-8 py-3.5 rounded-full text-sm font-semibold text-white"
                style={{ backgroundColor: 'var(--cc-navy)' }}
              >
                {submitting ? 'Sending...' : 'Submit Enquiry'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------- Custom 404 Page ----------------
export function NotFoundPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  return (
    <div className="bg-white py-28 sm:py-36 text-center px-5">
      <p className="text-xs font-mono text-[#6E6E73] mb-3">404</p>
      <h1 className="text-4xl sm:text-5xl font-bold text-[#1D1D1F]">Page not found.</h1>
      <p className="text-base text-[#515154] mt-3 max-w-md mx-auto">
        The page you requested may have been moved, unpublished, or removed.
      </p>
      <button
        type="button"
        onClick={() => onNavigate('/')}
        className="mt-8 px-7 py-3 rounded-full text-sm font-semibold text-white"
        style={{ backgroundColor: 'var(--cc-navy)' }}
      >
        Return Home
      </button>
    </div>
  );
}
