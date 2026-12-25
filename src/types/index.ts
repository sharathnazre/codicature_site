export type ServicePillar =
  | 'Website & App Building'
  | 'Network Infrastructure'
  | 'Security & Cybersecurity Solutions'
  | 'AI & Automation Solutions'
  | 'Server Implementation';

export type BillingCycle = 'Annual' | 'Quarterly' | 'Monthly';
export type ServiceStatus = 'Active' | 'Expiring Soon' | 'Overdue' | 'Renewed';
export type ClientStatus = 'Active' | 'Inactive' | 'Onboarding';
export type QuotationStatus = 'New' | 'Reviewed' | 'Quoted' | 'Accepted' | 'Rejected';
export type InvoiceStatus = 'Draft' | 'Sent' | 'Paid' | 'Overdue';
export type NotificationChannel = 'Email' | 'WhatsApp' | 'SMS' | 'System';

export interface ClientService {
  id: number;
  client_id: number;
  company_name?: string;
  pillar: ServicePillar;
  service_name: string;
  description: string;
  start_date: string;
  expiry_date: string;
  billing_cycle: BillingCycle;
  charge_inr: number;
  sac_code: string;
  auto_renew: boolean;
  status: ServiceStatus;
  last_renewed_at?: string | null;
  days_remaining?: number;
}

export interface Client {
  id: number;
  company_name: string;
  contact_person: string;
  email: string;
  phone: string;
  gstin: string;
  billing_address: string;
  city: string;
  state_code: string;
  state_name: string;
  status: ClientStatus;
  created_at?: string;
  services: ClientService[];
}

export interface Quotation {
  id: number;
  reference_no: string;
  lead_name: string;
  company_name: string;
  email: string;
  phone: string;
  state_code: string;
  state_name: string;
  service_category: ServicePillar;
  project_scope: string;
  estimated_budget: number | null;
  status: QuotationStatus;
  internal_notes: string;
  converted_client_id: number | null;
  created_at: string;
}

export interface InvoiceItem {
  id?: number;
  invoice_id?: number;
  description: string;
  sac_code: string;
  quantity: number;
  unit_price: number;
  amount: number;
}

export interface Invoice {
  id: number;
  invoice_number: string;
  client_id: number | null;
  client_name: string;
  client_gstin: string;
  client_state_code: string;
  client_state_name: string;
  client_address: string;
  issue_date: string;
  due_date: string;
  tax_type: 'INTRA_STATE' | 'INTER_STATE';
  subtotal: number;
  cgst_rate: number;
  cgst_amount: number;
  sgst_rate: number;
  sgst_amount: number;
  igst_rate: number;
  igst_amount: number;
  total_amount: number;
  status: InvoiceStatus;
  payment_reference: string;
  notes: string;
  paid_at?: string | null;
  items: InvoiceItem[];
}

export interface NotificationLog {
  id: number;
  service_id: number | null;
  client_id: number | null;
  company_name?: string;
  service_name?: string;
  channel: NotificationChannel;
  recipient: string;
  subject: string;
  message: string;
  trigger_window: string;
  status: 'Logged' | 'Sent' | 'Failed';
  sent_at: string;
}

export interface DashboardSummary {
  kpis: {
    active_clients: number;
    active_annual_services: number;
    upcoming_renewals_30: number;
    total_arr_inr: number;
    pending_quotations: number;
    paid_gst_invoices: number;
    paid_revenue_inr: number;
  };
  expiry_buckets: {
    overdue: number;
    days_1: number;
    days_7: number;
    days_15: number;
    days_30: number;
  };
  pillar_arr: Record<ServicePillar, number>;
}

export type UserRole = 'super_admin' | 'manager' | 'billing' | 'support' | 'viewer';

export type PermissionKey =
  | 'dashboard'
  | 'clients'
  | 'renewals'
  | 'quotations'
  | 'invoices'
  | 'settings'
  | 'users'
  | 'setup';

export interface AuthUser {
  id: number;
  username: string;
  full_name: string;
  name?: string;
  email?: string;
  role: UserRole;
  permissions: PermissionKey[];
  is_active: boolean;
}

export interface PortalUserRecord extends AuthUser {
  created_at: string;
}

export interface BusinessSettings {
  legal_name: string;
  brand_name: string;
  domain: string;
  email: string;
  phone: string;
  gstin: string;
  state_code: string;
  state_name: string;
  address: string;
  branch: string;
  bank_name: string;
  account_no: string;
  ifsc: string;
  upi_id: string;
  default_gst_rate: number;
  invoice_prefix: string;
  alert_windows: string;
}
