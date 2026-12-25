import { Download, Mail, MapPin, Phone } from 'lucide-react';
import { SERVICES_CATALOG } from '../../data/servicesContent';
import { API_CONFIG } from '../../config/api.js';

interface PublicFooterProps {
  onNavigate: (path: string) => void;
}

export function PublicFooter({ onNavigate }: PublicFooterProps) {
  return (
    <footer className="bg-[#F5F5F7] border-t border-black/[0.06] text-[#515154]">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14 sm:py-16">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-black/[0.06]">
          {/* Brand */}
          <div className="md:col-span-4 space-y-4">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="font-display text-xl font-bold tracking-[-0.03em] text-[#1D1D1F]"
            >
              codi<span className="neo-gradient-text">Cature</span>
            </button>
            <p className="text-[13px] leading-relaxed text-[#6E6E73] max-w-xs">
              Modern IT infrastructure, cybersecurity, custom software, and automation built for
              growing businesses across Tamil Nadu and India.
            </p>
            <div className="space-y-2 text-[13px] text-[#515154] pt-1">
              <div className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-[#0071E3] shrink-0" />
                <span>{API_CONFIG.seller.email}</span>
              </div>
              <div className="flex items-center gap-2 font-mono text-xs">
                <Phone className="w-3.5 h-3.5 text-[#0071E3] shrink-0" />
                <span>{API_CONFIG.seller.phone}</span>
              </div>
              <div className="flex items-start gap-2">
                <MapPin className="w-3.5 h-3.5 text-[#0071E3] shrink-0 mt-0.5" />
                <span>Chennai &amp; Coimbatore, Tamil Nadu</span>
              </div>
            </div>
          </div>

          {/* Services */}
          <div className="md:col-span-3 space-y-3">
            <h3 className="text-xs font-semibold text-[#1D1D1F] tracking-wide">Services</h3>
            <ul className="space-y-2.5 text-[13px]">
              {SERVICES_CATALOG.map((svc) => (
                <li key={svc.slug}>
                  <button
                    type="button"
                    onClick={() => onNavigate(`/services/${svc.slug}`)}
                    className="text-[#6E6E73] hover:text-[#1D1D1F] transition-colors text-left"
                  >
                    {svc.shortTitle}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Company */}
          <div className="md:col-span-2 space-y-3">
            <h3 className="text-xs font-semibold text-[#1D1D1F] tracking-wide">Company</h3>
            <ul className="space-y-2.5 text-[13px]">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/')}
                  className="text-[#6E6E73] hover:text-[#1D1D1F] transition-colors"
                >
                  Home
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/about')}
                  className="text-[#6E6E73] hover:text-[#1D1D1F] transition-colors"
                >
                  About Us
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('/quote')}
                  className="text-[#6E6E73] hover:text-[#1D1D1F] transition-colors"
                >
                  Get a Quote
                </button>
              </li>
            </ul>
          </div>

          {/* Deployment Pack */}
          <div className="md:col-span-3 space-y-3">
            <h3 className="text-xs font-semibold text-[#1D1D1F] tracking-wide">Get Started</h3>
            <p className="text-[13px] text-[#6E6E73] leading-relaxed">
              Need a tailored IT roadmap or GST-ready annual maintenance quote?
            </p>
            <div className="flex flex-col items-start gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('/quote')}
                className="px-5 py-2 rounded-full text-xs font-semibold text-white bg-[#1D1D1F] hover:bg-black transition-colors"
              >
                Request Proposal
              </button>
              <a
                href="/schema.sql"
                download="codicature_schema.sql"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0071E3] hover:text-[#005BB5] transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Download schema.sql
              </a>
            </div>
          </div>
        </div>

        {/* Bottom Legal Line with discreet Admin route link */}
        <div className="pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[12px] text-[#86868B]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>© {new Date().getFullYear()} codiCature Technologies. All rights reserved.</span>
            <span className="font-mono text-[11px]">{API_CONFIG.seller.domain}</span>
          </div>
          <div className="flex items-center gap-4">
            <span>State Code: 33 (Tamil Nadu)</span>
            <button
              type="button"
              onClick={() => onNavigate('/admin')}
              className="text-[#86868B] hover:text-[#1D1D1F] transition-colors text-[12px]"
            >
              Admin
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
