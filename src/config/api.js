/**
 * codiCature Central URL-Agnostic API Configuration
 *
 * Production behavior (codicature.com, www.codicature.com, any hosted domain):
 *   Always uses same-origin relative path `/api` (unless a non-empty override is configured).
 *   NEVER classifies a hosted domain as "local preview mode".
 *
 * Local / AI Studio preview behavior (localhost, 127.0.0.1, *.run.app, *.googleusercontent.com):
 *   Enables preview mode only when no explicit API URL is set.
 */

export const DEFAULT_API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

const STORAGE_URL_KEY = 'codicature_api_base_url';

export function isPreviewHost() {
  if (typeof window === 'undefined') return true;
  const host = (window.location.hostname || '').toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.endsWith('.run.app') ||
    host.endsWith('.googleusercontent.com')
  );
}

/**
 * Resolve the active PHP REST API base URL along with diagnostic source metadata.
 */
export function getApiResolutionInfo() {
  const host = typeof window !== 'undefined' ? window.location.hostname || '' : '';
  const previewHost = isPreviewHost();

  try {
    const saved = window.localStorage.getItem(STORAGE_URL_KEY);
    const cleaned = saved ? saved.trim().replace(/\/+$/, '') : '';
    if (cleaned) {
      return {
        baseUrl: cleaned,
        isPreview: false,
        isPreviewHost: previewHost,
        source: 'override',
        host,
      };
    }
  } catch {
    // Ignore storage access errors
  }

  // On any real hosted domain (e.g. codicature.com), always use same-origin /api (or configured build base URL)
  if (!previewHost) {
    const prodBase = DEFAULT_API_BASE_URL || '/api';
    return {
      baseUrl: prodBase,
      isPreview: false,
      isPreviewHost: false,
      source: DEFAULT_API_BASE_URL ? 'env' : 'same_origin',
      host,
    };
  }

  // On localhost / AI Studio preview, only leave preview mode if a non-/api external PHP API URL is explicitly configured
  if (DEFAULT_API_BASE_URL && DEFAULT_API_BASE_URL !== '/api') {
    return {
      baseUrl: DEFAULT_API_BASE_URL,
      isPreview: false,
      isPreviewHost: true,
      source: 'env',
      host,
    };
  }

  return {
    baseUrl: '',
    isPreview: true,
    isPreviewHost: true,
    source: 'preview',
    host,
  };
}

/**
 * Returns the active PHP REST API base URL without trailing slash, or '' strictly on
 * genuine local/cloud preview hosts with no PHP backend configured.
 */
export function getSavedApiBaseUrl() {
  return getApiResolutionInfo().baseUrl;
}

export function setSavedApiBaseUrl(url) {
  const normalized = (url || '').trim().replace(/\/+$/, '');
  try {
    if (normalized) {
      window.localStorage.setItem(STORAGE_URL_KEY, normalized);
    } else {
      window.localStorage.removeItem(STORAGE_URL_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
  return normalized;
}

export const API_CONFIG = {
  endpoints: {
    auth: '/auth.php',
    dbTest: '/db_test.php',
    install: '/install.php',
    diagnostics: '/diagnostics.php',
    platform: '/platform.php',
    upload: '/upload.php',
    redirects: '/redirects.php',
    users: '/users.php',
    backup: '/backup.php',
    migrate: '/migrate.php',
    sitemap: '/sitemap.php',
  },
};
