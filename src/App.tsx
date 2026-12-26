import { useCallback, useEffect, useMemo, useState } from 'react';
import { getEnterpriseState, hydratePublicFromApi, subscribeStore } from './services/platformStore';
import { SiteNavbar } from './components/public/SiteNavbar';
import { SiteFooter } from './components/public/SiteFooter';
import { SectionRenderer } from './components/public/SectionRenderer';
import {
  ArticleDetailPage,
  CaseStudyDetailPage,
  ContactPage,
  DynamicServicePage,
  InsightsPage,
  NotFoundPage,
  PortfolioPage,
  ServicesCatalogPage,
  SolutionsPage,
  TechnologiesPage,
} from './components/public/PublicPages';
import { EnterpriseAdmin } from './components/admin/EnterpriseAdmin';
import { InstallWizard } from './components/install/InstallWizard';

interface ParsedRoute {
  pathname: string;
  query: URLSearchParams;
}

function parseLocation(): ParsedRoute {
  const rawPath = window.location.pathname || '/';
  const pathname = rawPath.length > 1 ? rawPath.replace(/\/+$/, '') : '/';
  return {
    pathname,
    query: new URLSearchParams(window.location.search),
  };
}

function setRobotsMeta(content: string) {
  let meta = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'robots';
    document.head.appendChild(meta);
  }
  meta.content = content;
}

function setDescriptionMeta(content: string) {
  let meta = document.querySelector('meta[name="description"]') as HTMLMetaElement | null;
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'description';
    document.head.appendChild(meta);
  }
  meta.content = content;
}

export function App() {
  const [route, setRoute] = useState<ParsedRoute>(() => parseLocation());
  const [storeState, setStoreState] = useState(() => getEnterpriseState());

  useEffect(() => {
    if (window.location.pathname === '/install' || window.location.pathname.startsWith('/install/')) {
      return;
    }
    hydratePublicFromApi().catch(() => undefined);
    return subscribeStore(() => {
      setStoreState(getEnterpriseState());
    });
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(parseLocation());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((target: string) => {
    const url = new URL(target, window.location.origin);
    const full = `${url.pathname}${url.search}`;
    if (`${window.location.pathname}${window.location.search}` !== full) {
      window.history.pushState({}, '', full);
    }
    setRoute(parseLocation());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const isAdmin = route.pathname === '/admin' || route.pathname.startsWith('/admin/');
  const isInstall = route.pathname === '/install' || route.pathname.startsWith('/install/');
  const adminModule = isAdmin ? route.pathname.split('/')[2] || 'dashboard' : undefined;

  const matchedPage = useMemo(() => {
    if (isAdmin || isInstall) return null;
    const slug = route.pathname === '/' ? 'home' : route.pathname.slice(1);
    return storeState.pages.find((p) => p.slug === slug && p.status === 'published') || null;
  }, [isAdmin, isInstall, route.pathname, storeState.pages]);

  const matchedService = useMemo(() => {
    if (!route.pathname.startsWith('/services/')) return null;
    const slug = route.pathname.replace('/services/', '').trim();
    return storeState.services.find((s) => s.slug === slug && s.published) || null;
  }, [route.pathname, storeState.services]);

  const matchedProject = useMemo(() => {
    if (!route.pathname.startsWith('/work/')) return null;
    const slug = route.pathname.replace('/work/', '').trim();
    return (
      storeState.portfolio.find((p) => p.slug === slug && p.published && p.approvedForPublic) || null
    );
  }, [route.pathname, storeState.portfolio]);

  const matchedPost = useMemo(() => {
    if (!route.pathname.startsWith('/insights/')) return null;
    const slug = route.pathname.replace('/insights/', '').trim();
    return storeState.blogPosts.find((b) => b.slug === slug && b.status === 'published') || null;
  }, [route.pathname, storeState.blogPosts]);

  // Dynamic SEO title, description, and noindex enforcement on /admin and /install
  useEffect(() => {
    if (isInstall) {
      document.title = `Setup Wizard — ${storeState.company.brandName}`;
      setRobotsMeta('noindex, nofollow');
      return;
    }
    if (isAdmin) {
      document.title = `Administration Console — ${storeState.company.brandName}`;
      setRobotsMeta('noindex, nofollow');
      return;
    }
    setRobotsMeta('index, follow');
    if (matchedService) {
      document.title = matchedService.seo.metaTitle || `${matchedService.title} — ${storeState.company.brandName}`;
      setDescriptionMeta(matchedService.seo.metaDescription || matchedService.summary);
    } else if (matchedProject) {
      document.title = `${matchedProject.title} — ${storeState.company.brandName}`;
      setDescriptionMeta(matchedProject.summary);
    } else if (matchedPost) {
      document.title = matchedPost.seo.metaTitle || `${matchedPost.title} — ${storeState.company.brandName}`;
      setDescriptionMeta(matchedPost.seo.metaDescription || matchedPost.excerpt);
    } else if (matchedPage) {
      document.title = matchedPage.seo.metaTitle || `${matchedPage.title} — ${storeState.company.brandName}`;
      setDescriptionMeta(matchedPage.seo.metaDescription || `${storeState.company.brandName} — ${storeState.company.tagline}`);
    } else if (route.pathname === '/services') {
      document.title = `Services — ${storeState.company.brandName}`;
    } else if (route.pathname === '/solutions' || route.pathname === '/industries') {
      document.title = `Solutions — ${storeState.company.brandName}`;
    } else if (route.pathname === '/technologies') {
      document.title = `Technologies — ${storeState.company.brandName}`;
    } else if (route.pathname === '/work' || route.pathname === '/portfolio') {
      document.title = `Our Work — ${storeState.company.brandName}`;
    } else if (route.pathname === '/insights' || route.pathname === '/blog') {
      document.title = `Insights — ${storeState.company.brandName}`;
    } else if (route.pathname === '/contact') {
      document.title = `Contact — ${storeState.company.brandName}`;
    } else {
      document.title = `${storeState.company.brandName} — ${storeState.company.tagline}`;
    }
  }, [isAdmin, isInstall, matchedPage, matchedService, matchedProject, matchedPost, route.pathname, storeState.company]);

  if (isInstall) {
    return <InstallWizard onNavigate={navigate} />;
  }

  if (isAdmin) {
    return (
      <EnterpriseAdmin
        state={storeState}
        initialModule={adminModule}
        onNavigate={navigate}
      />
    );
  }

  const renderPublicView = () => {
    const p = route.pathname;

    if (p === '/services') {
      return <ServicesCatalogPage state={storeState} onNavigate={navigate} />;
    }
    if (p.startsWith('/services/')) {
      return matchedService ? (
        <DynamicServicePage service={matchedService} state={storeState} onNavigate={navigate} />
      ) : (
        <NotFoundPage onNavigate={navigate} />
      );
    }
    if (p === '/solutions' || p === '/industries') {
      return <SolutionsPage state={storeState} onNavigate={navigate} />;
    }
    if (p === '/technologies') {
      return <TechnologiesPage state={storeState} onNavigate={navigate} />;
    }
    if (p === '/work' || p === '/portfolio') {
      return <PortfolioPage state={storeState} onNavigate={navigate} />;
    }
    if (p.startsWith('/work/')) {
      return matchedProject ? (
        <CaseStudyDetailPage project={matchedProject} onNavigate={navigate} />
      ) : (
        <NotFoundPage onNavigate={navigate} />
      );
    }
    if (p === '/insights' || p === '/blog') {
      return <InsightsPage state={storeState} onNavigate={navigate} />;
    }
    if (p.startsWith('/insights/')) {
      return matchedPost ? (
        <ArticleDetailPage post={matchedPost} onNavigate={navigate} />
      ) : (
        <NotFoundPage onNavigate={navigate} />
      );
    }
    if (p === '/contact') {
      return (
        <ContactPage
          state={storeState}
          onNavigate={navigate}
          preselectedService={route.query.get('service')}
        />
      );
    }

    // Home (/) and all dynamic CMS pages (e.g., /about, /our-story, /careers, custom slugs)
    if (matchedPage) {
      return (
        <div>
          {matchedPage.sections
            .filter((sec) => sec.visible)
            .map((sec) => (
              <SectionRenderer
                key={sec.id}
                section={sec}
                state={storeState}
                onNavigate={navigate}
              />
            ))}
        </div>
      );
    }

    return <NotFoundPage onNavigate={navigate} />;
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#1D1D1F]">
      <SiteNavbar state={storeState} currentPath={route.pathname} onNavigate={navigate} />
      <main className="flex-1">{renderPublicView()}</main>
      <SiteFooter state={storeState} onNavigate={navigate} />
    </div>
  );
}

export default App;
