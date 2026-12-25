import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Cpu,
  Globe,
  Menu,
  Network,
  Server,
  ShieldCheck,
  X,
} from 'lucide-react';
import { SERVICES_CATALOG } from '../../data/servicesContent';

interface PublicNavbarProps {
  currentPath: string;
  onNavigate: (path: string) => void;
}

const SLUG_ICON: Record<string, typeof Globe> = {
  'web-app-building': Globe,
  'network-infrastructure': Network,
  'security-solutions': ShieldCheck,
  'ai-automation': Cpu,
  'server-implementation': Server,
};

export function PublicNavbar({ currentPath, onNavigate }: PublicNavbarProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDropdownOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const handleLink = (path: string) => {
    setDropdownOpen(false);
    setMobileOpen(false);
    onNavigate(path);
  };

  const isServicesActive = currentPath.startsWith('/services');

  return (
    <header
      className={`sticky top-0 z-50 transition-all duration-300 glass-nav-light ${
        scrolled
          ? 'border-b border-black/[0.08] shadow-[0_6px_30px_rgba(0,0,0,0.04)]'
          : 'border-b border-black/[0.04]'
      }`}
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-8 h-14 sm:h-16 flex items-center justify-between gap-6">
        {/* Wordmark */}
        <button
          type="button"
          onClick={() => handleLink('/')}
          className="font-display text-lg sm:text-[19px] font-bold tracking-[-0.03em] text-[#1D1D1F] whitespace-nowrap shrink-0"
        >
          codi
          <span className="neo-gradient-text">Cature</span>
        </button>

        {/* Clean Desktop Navigation — NO Client Portal */}
        <nav className="hidden md:flex items-center gap-8">
          <button
            type="button"
            onClick={() => handleLink('/')}
            className={`text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              currentPath === '/'
                ? 'text-[#1D1D1F]'
                : 'text-[#6E6E73] hover:text-[#1D1D1F]'
            }`}
          >
            Home
          </button>

          {/* Services Dropdown */}
          <div ref={dropdownRef} className="relative">
            <button
              type="button"
              onClick={() => setDropdownOpen((v) => !v)}
              aria-expanded={dropdownOpen}
              className={`inline-flex items-center gap-1 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                isServicesActive || dropdownOpen
                  ? 'text-[#1D1D1F]'
                  : 'text-[#6E6E73] hover:text-[#1D1D1F]'
              }`}
            >
              Services
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  dropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {dropdownOpen && (
              <div className="absolute left-1/2 -translate-x-1/2 top-full pt-3 w-[440px]">
                <div className="rounded-3xl bg-white/95 backdrop-blur-2xl border border-black/[0.08] p-2.5 shadow-[0_24px_70px_rgba(0,0,0,0.12)]">
                  <div className="px-3.5 pt-2 pb-1.5 text-[11px] font-semibold tracking-wide text-[#86868B] uppercase">
                    Five Core Pillars
                  </div>
                  <div className="space-y-0.5">
                    {SERVICES_CATALOG.map((svc) => {
                      const Icon = SLUG_ICON[svc.slug] || Globe;
                      const active = currentPath === `/services/${svc.slug}`;
                      return (
                        <button
                          key={svc.slug}
                          type="button"
                          onClick={() => handleLink(`/services/${svc.slug}`)}
                          className={`w-full flex items-center gap-3.5 px-3 py-2.5 rounded-2xl text-left transition-colors ${
                            active
                              ? `${svc.accent.softBg}`
                              : 'hover:bg-[#F5F5F7]'
                          }`}
                        >
                          <div
                            className={`w-9 h-9 rounded-xl ${svc.accent.iconBg} ${svc.accent.iconText} flex items-center justify-center shrink-0`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-semibold text-[#1D1D1F] truncate">
                              {svc.shortTitle}
                            </p>
                            <p className="text-[12px] text-[#6E6E73] truncate">
                              {svc.navDescription}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleLink('/about')}
            className={`text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              currentPath === '/about'
                ? 'text-[#1D1D1F]'
                : 'text-[#6E6E73] hover:text-[#1D1D1F]'
            }`}
          >
            About Us
          </button>
        </nav>

        {/* Primary CTA */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => handleLink('/quote')}
            className="hidden sm:inline-flex items-center justify-center px-5 py-2 rounded-full text-[13px] font-semibold text-white bg-[#0071E3] hover:bg-[#0062C4] shadow-[0_6px_20px_rgba(0,113,227,0.28)] hover:shadow-[0_8px_26px_rgba(0,113,227,0.36)] transition-all whitespace-nowrap shrink-0"
          >
            Get a Quote
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="md:hidden p-2 rounded-full text-[#1D1D1F] hover:bg-black/[0.05] transition-colors"
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden bg-white/95 backdrop-blur-2xl border-t border-black/[0.06] px-5 pt-4 pb-6 space-y-4">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => handleLink('/')}
              className={`w-full text-left px-3 py-2.5 rounded-2xl text-sm font-medium ${
                currentPath === '/' ? 'bg-[#F5F5F7] text-[#1D1D1F]' : 'text-[#515154]'
              }`}
            >
              Home
            </button>

            <div className="pt-2 pb-1 px-3 text-[11px] font-semibold uppercase tracking-wide text-[#86868B]">
              Services
            </div>
            <div className="space-y-1">
              {SERVICES_CATALOG.map((svc) => {
                const Icon = SLUG_ICON[svc.slug] || Globe;
                return (
                  <button
                    key={svc.slug}
                    type="button"
                    onClick={() => handleLink(`/services/${svc.slug}`)}
                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-2xl text-left ${
                      currentPath === `/services/${svc.slug}`
                        ? svc.accent.softBg
                        : 'hover:bg-[#F5F5F7]'
                    }`}
                  >
                    <span
                      className={`w-8 h-8 rounded-xl ${svc.accent.iconBg} ${svc.accent.iconText} flex items-center justify-center shrink-0`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="text-sm font-medium text-[#1D1D1F]">{svc.shortTitle}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => handleLink('/about')}
              className={`w-full text-left px-3 py-2.5 rounded-2xl text-sm font-medium mt-2 ${
                currentPath === '/about' ? 'bg-[#F5F5F7] text-[#1D1D1F]' : 'text-[#515154]'
              }`}
            >
              About Us
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleLink('/quote')}
            className="w-full py-3 rounded-full text-sm font-semibold text-white bg-[#0071E3] hover:bg-[#0062C4] shadow-[0_6px_20px_rgba(0,113,227,0.28)] transition-colors"
          >
            Get a Quote
          </button>
        </div>
      )}
    </header>
  );
}
