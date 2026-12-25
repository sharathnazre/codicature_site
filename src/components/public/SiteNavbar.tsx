import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Menu, X } from 'lucide-react';
import { EnterpriseStoreState } from '../../types/enterprise';
import { isSafeUrl } from '../../services/platformStore';

interface SiteNavbarProps {
  state: EnterpriseStoreState;
  currentPath: string;
  onNavigate: (path: string) => void;
}

export function SiteNavbar({ state, currentPath, onNavigate }: SiteNavbarProps) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const navRef = useRef<HTMLDivElement>(null);

  const visibleNav = [...state.navigation]
    .filter((n) => n.visible)
    .sort((a, b) => a.order - b.order);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenuId(null);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, []);

  const go = (path: string) => {
    setOpenMenuId(null);
    setMobileOpen(false);
    if (isSafeUrl(path)) onNavigate(path);
  };

  const publishedServices = state.services.filter((s) => s.published);
  const serviceCategories = Array.from(new Set(publishedServices.map((s) => s.category)));
  const publishedSolutions = state.solutions.filter((s) => s.published);

  return (
    <header
      ref={navRef}
      className={`sticky top-0 z-50 transition-all duration-200 ${
        state.theme.headerStyle === 'solid' ? 'bg-white' : 'cc-glass-nav'
      } ${
        scrolled
          ? 'border-b border-black/[0.08] shadow-[0_6px_28px_rgba(18,59,93,0.05)]'
          : 'border-b border-black/[0.04]'
      }`}
    >
      <div className="max-w-[1380px] mx-auto px-5 sm:px-8 h-14 sm:h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Brand Wordmark only */}
        <button
          type="button"
          onClick={() => go('/')}
          className="inline-flex items-center gap-2 font-bold text-lg sm:text-[19px] tracking-[-0.03em] whitespace-nowrap shrink-0"
          style={{ color: 'var(--cc-text)' }}
        >
          {state.theme.logoImageUrl && isSafeUrl(state.theme.logoImageUrl) ? (
            <img
              src={state.theme.logoImageUrl}
              alt={state.company.brandName}
              referrerPolicy="no-referrer"
              className="h-7 w-auto object-contain"
            />
          ) : (
            <span>
              <span style={{ color: 'var(--cc-navy)' }}>{state.theme.logoTextPrimary}</span>
              <span style={{ color: 'var(--cc-blue)' }}>{state.theme.logoTextAccent}</span>
            </span>
          )}
        </button>

        {/* Zone 2: Configurable single-line navigation links */}
        <nav className="hidden lg:flex items-center gap-6 xl:gap-7">
          {visibleNav.map((item) => {
            const active =
              item.path === '/'
                ? currentPath === '/'
                : currentPath === item.path || currentPath.startsWith(`${item.path}/`);
            const isOpen = openMenuId === item.id;

            if (item.hasMegaMenu) {
              return (
                <div key={item.id} className="relative">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenMenuId(isOpen ? null : item.id)}
                    className={`inline-flex items-center gap-1 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 py-2 ${
                      active || isOpen ? 'text-[#1D1D1F]' : 'text-[#515154] hover:text-[#1D1D1F]'
                    }`}
                  >
                    <span>{item.label}</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`}
                    />
                  </button>

                  {isOpen && item.megaGroup === 'services' && (
                    <div className="fixed left-0 right-0 top-14 sm:top-16 pt-1 z-50 px-5">
                      <div className="max-w-[1260px] mx-auto rounded-3xl bg-white/98 backdrop-blur-2xl border border-black/[0.08] shadow-[0_28px_80px_rgba(18,59,93,0.14)] p-7">
                        <div className="flex items-center justify-between pb-5 mb-5 border-b border-black/[0.06]">
                          <div>
                            <p className="text-sm font-bold text-[#1D1D1F]">Services</p>
                            <p className="text-xs text-[#6E6E73]">
                              End-to-end digital, cloud, infrastructure, security, and automation capabilities.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => go('/services')}
                            className="text-xs font-semibold hover:underline whitespace-nowrap"
                            style={{ color: 'var(--cc-blue)' }}
                          >
                            View all {publishedServices.length} services
                          </button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                          {serviceCategories.map((cat) => (
                            <div key={cat} className="space-y-2.5">
                              <p className="text-[11px] font-semibold text-[#86868B] tracking-wide">
                                {cat}
                              </p>
                              <ul className="space-y-1.5">
                                {publishedServices
                                  .filter((s) => s.category === cat)
                                  .map((svc) => (
                                    <li key={svc.id}>
                                      <button
                                        type="button"
                                        onClick={() => go(`/services/${svc.slug}`)}
                                        className="w-full text-left text-[13px] font-medium text-[#1D1D1F] hover:text-[#007AFF] transition-colors py-0.5 truncate"
                                      >
                                        {svc.title}
                                      </button>
                                    </li>
                                  ))}
                              </ul>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {isOpen && item.megaGroup === 'solutions' && (
                    <div className="absolute left-1/2 -translate-x-1/2 top-full pt-3 w-[560px] z-50">
                      <div className="rounded-3xl bg-white/98 backdrop-blur-2xl border border-black/[0.08] shadow-[0_24px_70px_rgba(18,59,93,0.14)] p-6">
                        <div className="flex items-center justify-between pb-3 mb-4 border-b border-black/[0.06]">
                          <p className="text-sm font-bold text-[#1D1D1F]">Solutions by Sector</p>
                          <button
                            type="button"
                            onClick={() => go('/solutions')}
                            className="text-xs font-semibold hover:underline"
                            style={{ color: 'var(--cc-blue)' }}
                          >
                            All Solutions
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          {publishedSolutions.map((sol) => (
                            <button
                              key={sol.id}
                              type="button"
                              onClick={() => go('/solutions')}
                              className="text-left p-3 rounded-2xl hover:bg-[#F5F5F7] transition-colors"
                            >
                              <p className="text-[13px] font-semibold text-[#1D1D1F]">{sol.title}</p>
                              <p className="text-[11px] text-[#6E6E73] mt-0.5">{sol.audience}</p>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            }

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => go(item.path)}
                className={`text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 py-1 ${
                  active
                    ? 'text-[#1D1D1F] underline underline-offset-8 decoration-2'
                    : 'text-[#515154] hover:text-[#1D1D1F]'
                }`}
                style={active ? { textDecorationColor: 'var(--cc-blue)' } : undefined}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action (NO admin link anywhere in public header) */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => go('/contact')}
            className="hidden sm:inline-flex items-center justify-center px-5 py-2 rounded-full text-[13px] font-semibold text-white transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
            style={{ backgroundColor: 'var(--cc-navy)' }}
          >
            Let&apos;s Talk
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="lg:hidden p-2 rounded-xl text-[#1D1D1F] hover:bg-black/[0.05] transition-colors"
            aria-label="Toggle navigation"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden bg-white border-t border-black/[0.06] px-5 pt-4 pb-6 space-y-3 max-h-[80vh] overflow-y-auto">
          {visibleNav.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => go(item.path)}
              className="block w-full text-left px-3 py-2.5 rounded-xl text-sm font-medium text-[#1D1D1F] hover:bg-[#F5F5F7]"
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => go('/contact')}
            className="w-full py-3 rounded-full text-sm font-semibold text-white mt-2"
            style={{ backgroundColor: 'var(--cc-navy)' }}
          >
            Let&apos;s Talk
          </button>
        </div>
      )}
    </header>
  );
}
