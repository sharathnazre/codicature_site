/**
 * codiCature Central URL-Agnostic API Configuration
 *
 * Production / Staging behavior (staging.codicature.com, codicature.com, any custom domain):
 *   Automatically uses same-origin relative path `/api` — ZERO hardcoded domains!
 *   Promote from staging.codicature.com -> codicature.com without rebuilding or changing code.
 *
 * Optional override:
 *   Set VITE_API_BASE_URL at build time, or configure inside Admin -> Hostinger Setup.
 *
 * Local preview behavior (localhost / AI Studio preview without PHP):
 *   Detects non-PHP preview host and enables safe preview mode only if no API URL is set.
 */

export const DEFAULT_API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

const STORAGE_URL_KEY = 'codicature_api_base_url';

export function isPreviewHost() {
  if (typeof window === 'undefined') return true;
  const host = window.location.hostname || '';
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.run.app') ||
    host.endsWith('.googleusercontent.com')
  );
}

/**
 * Returns the active PHP REST API base URL without trailing slash, or '' if running
 * in pure client preview mode (localhost / AI Studio without a configured API URL).
 */
export function getSavedApiBaseUrl() {
  try {
    const saved = window.localStorage.getItem(STORAGE_URL_KEY);
    if (saved !== null) {
      return saved.trim().replace(/\/+$/, '');
    }
  } catch {
    // Ignore storage access errors
  }
  if (DEFAULT_API_BASE_URL) {
    if (DEFAULT_API_BASE_URL === '/api' && isPreviewHost()) {
      return '';
    }
    return DEFAULT_API_BASE_URL;
  }
  // On any real hosted domain (staging.codicature.com, codicature.com, etc.), default to same-origin /api
  if (!isPreviewHost()) {
    return '/api';
  }
  return '';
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
