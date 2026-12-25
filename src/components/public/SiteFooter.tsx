import { EnterpriseStoreState } from '../../types/enterprise';
import { isSafeUrl } from '../../services/platformStore';

interface SiteFooterProps {
  state: EnterpriseStoreState;
  onNavigate: (path: string) => void;
}

export function SiteFooter({ state, onNavigate }: SiteFooterProps) {
  const { company, footerColumns, theme } = state;

  return (
    <footer className="border-t border-black/[0.06]" style={{ backgroundColor: 'var(--cc-bg-secondary)' }}>
      <div className="max-w-[1380px] mx-auto px-5 sm:px-8 py-14 sm:py-16">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-black/[0.07]">
          {/* Brand Summary */}
          <div className="md:col-span-4 space-y-4">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="font-bold text-xl tracking-[-0.03em] text-left"
            >
              <span style={{ color: 'var(--cc-navy)' }}>{theme.logoTextPrimary}</span>
              <span style={{ color: 'var(--cc-blue)' }}>{theme.logoTextAccent}</span>
            </button>
            <p className="text-xs font-semibold tracking-wide text-[#515154]">
              {company.tagline}
            </p>
            <p className="text-[13px] leading-relaxed text-[#6E6E73] max-w-xs">
              Design, engineering, cloud infrastructure, cybersecurity, and lifecycle management for modern businesses.
            </p>
            <div className="space-y-1.5 text-[13px] text-[#515154] pt-1">
              <p>
                <a href={`mailto:${company.email}`} className="hover:text-[#1D1D1F] transition-colors">
                  {company.email}
                </a>
              </p>
              <p className="text-[#6E6E73]">
                {company.locations.map((l) => l.city).join(' · ')}
              </p>
            </div>
            <div className="flex flex-wrap gap-4 pt-1 text-xs font-medium text-[#515154]">
              {Object.entries(company.socialLinks).map(([key, url]) =>
                url && isSafeUrl(url) ? (
                  <a
                    key={key}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="capitalize hover:text-[#1D1D1F]"
                  >
                    {key}
                  </a>
                ) : null
              )}
            </div>
          </div>

          {/* Dynamic Footer Columns */}
          <div className="md:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-8">
            {footerColumns.map((col) => (
              <div key={col.id} className="space-y-3">
                <h3 className="text-xs font-semibold text-[#1D1D1F]">{col.heading}</h3>
                <ul className="space-y-2 text-[13px] text-[#6E6E73]">
                  {col.links.map((link, idx) => (
                    <li key={`${col.id}-${idx}`}>
                      <button
                        type="button"
                        onClick={() => isSafeUrl(link.path) && onNavigate(link.path)}
                        className="hover:text-[#1D1D1F] transition-colors text-left"
                      >
                        {link.label}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        {/* Quiet Copyright Bar — NO admin link in public chrome */}
        <div className="pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[12px] text-[#6E6E73]">
          <p>© {new Date().getFullYear()} {company.brandName}. All rights reserved.</p>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => onNavigate('/privacy-policy')}
              className="hover:text-[#1D1D1F] transition-colors"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/terms')}
              className="hover:text-[#1D1D1F] transition-colors"
            >
              Terms &amp; Conditions
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
