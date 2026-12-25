/**
 * codiCature Central API Configuration
 *
 * Set API_BASE_URL to your live Hostinger PHP REST API folder
 * (for example: 'https://codicature.com/api').
 *
 * Leave empty ('') or set USE_MOCK_FALLBACK = true to preview and test
 * the full portal with local sample data inside AI Studio before deploying.
 */

export const DEFAULT_API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || '';

export const API_CONFIG = {
  /** Base URL for Hostinger PHP REST API, without trailing slash */
  baseUrl: DEFAULT_API_BASE_URL.replace(/\/+$/, ''),

  /** Automatically fall back to sample preview data when no API URL is configured */
  useMockFallback: true,

  /** Endpoints relative to baseUrl */
  endpoints: {
    auth: '/auth.php',
    dashboard: '/dashboard.php',
    clients: '/clients.php',
    services: '/services.php',
    renewals: '/renewals.php',
    notifications: '/notifications.php',
    quotations: '/quotations.php',
    invoices: '/invoices.php',
    settings: '/settings.php',
    users: '/users.php',
  },

  /** Seller entity details for Indian GST Tax Invoice calculation (33 = Tamil Nadu) */
  seller: {
    legalName: 'codiCature Technologies',
    brandName: 'codiCature',
    domain: 'codicature.com',
    email: 'hello@codicature.com',
    phone: '+91 44 4812 9400',
    gstin: '33AAFCC0000A1Z5',
    stateCode: '33',
    stateName: 'Tamil Nadu',
    address: 'No. 42, OMR IT Corridor, Perungudi, Chennai, Tamil Nadu 600096',
    branch: 'Peelamedu Tech Park, Avinashi Road, Coimbatore 641004',
    bankName: 'HDFC Bank Ltd — Perungudi Branch',
    accountNo: '50200084912340',
    ifsc: 'HDFC0001842',
    upiId: 'codicature@hdfcbank',
  },
};

const STORAGE_URL_KEY = 'codicature_api_base_url';

export function getSavedApiBaseUrl() {
  try {
    const saved = window.localStorage.getItem(STORAGE_URL_KEY);
    if (saved !== null) {
      return saved.trim().replace(/\/+$/, '');
    }
  } catch {
    // Ignore storage access errors
  }
  return API_CONFIG.baseUrl;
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
