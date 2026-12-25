export type EnterpriseRole =
  | 'super_admin'
  | 'administrator'
  | 'finance_manager'
  | 'content_manager'
  | 'crm_manager'
  | 'tech_support'
  | 'auditor'
  | string;

export type ModuleKey =
  | 'dashboard'
  | 'cms_pages'
  | 'cms_services'
  | 'cms_content'
  | 'cms_media'
  | 'cms_navigation'
  | 'cms_theme'
  | 'enquiries'
  | 'clients'
  | 'vendors'
  | 'products'
  | 'subscriptions'
  | 'renewals'
  | 'amc'
  | 'projects'
  | 'tickets'
  | 'quotations'
  | 'invoices'
  | 'payments'
  | 'expenses'
  | 'reports'
  | 'notifications'
  | 'integrations'
  | 'users'
  | 'audit'
  | 'settings'
  | 'backups'
  | 'setup';

export type PermissionAction = 'view' | 'create' | 'edit' | 'delete' | 'publish' | 'export';

export interface RoleDefinition {
  id: string;
  name: string;
  description: string;
  isSystem: boolean;
  modules: ModuleKey[];
  actions: PermissionAction[];
}

export interface EnterpriseUser {
  id: number;
  username: string;
  full_name: string;
  email: string;
  role: EnterpriseRole;
  custom_modules: ModuleKey[];
  is_active: boolean;
  must_change_password: boolean;
  two_factor_enabled: boolean;
  last_login_at: string | null;
  failed_attempts: number;
  created_at: string;
}

export interface AuditLogEntry {
  id: number;
  actor: string;
  action: string;
  module: string;
  target: string;
  details: string;
  created_at: string;
}

// ---------------- Theme & Branding ----------------
export interface ThemeSettings {
  primaryBg: string;
  secondaryBg: string;
  primaryText: string;
  brandNavy: string;
  brandYellow: string;
  electricBlue: string;
  vibrantPurple: string;
  freshGreen: string;
  fontFamily: 'Manrope' | 'Plus Jakarta Sans' | 'DM Sans' | 'System';
  borderRadiusPx: number;
  animationIntensity: 'none' | 'subtle' | 'expressive';
  logoTextPrimary: string;
  logoTextAccent: string;
  logoImageUrl: string;
  faviconUrl: string;
  headerStyle: 'frosted' | 'solid';
}

export interface CompanyLocation {
  city: string;
  label: string;
  address: string;
  phone: string;
}

export interface CompanySettings {
  brandName: string;
  legalName: string;
  tagline: string;
  website: string;
  email: string;
  phone: string;
  whatsapp: string;
  locations: CompanyLocation[];
  gstin: string;
  pan: string;
  stateCode: string;
  stateName: string;
  timezone: string;
  currency: string;
  socialLinks: {
    linkedin: string;
    instagram: string;
    x: string;
    youtube: string;
  };
  invoicePrefix: string;
  financialYear: string;
  defaultGstRate: number;
  invoiceNotes: string;
  invoiceTerms: string;
  authorizedSignatory: string;
  bankAccounts: BankAccount[];
  invoiceTemplates: InvoiceTemplate[];
  activeTemplateId: string;
}

export interface BankAccount {
  id: string;
  label: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  ifsc: string;
  branch: string;
  upiId: string;
  isDefault: boolean;
}

export interface InvoiceTemplate {
  id: string;
  name: string;
  heading: string;
  accentColor: string;
  watermarkText: string;
  showBankDetails: boolean;
  showUpi: boolean;
  showGstBreakdown: boolean;
  showSignatory: boolean;
  footerText: string;
}

// ---------------- Navigation ----------------
export interface NavItem {
  id: string;
  label: string;
  path: string;
  order: number;
  visible: boolean;
  hasMegaMenu?: boolean;
  megaGroup?: 'services' | 'solutions' | 'custom';
  children?: { label: string; description: string; path: string }[];
}

export interface FooterColumn {
  id: string;
  heading: string;
  links: { label: string; path: string }[];
}

// ---------------- CMS & Visual Page Builder ----------------
export type SectionBlockType =
  | 'hero'
  | 'company_intro'
  | 'service_showcase'
  | 'technology_ecosystem'
  | 'business_solutions'
  | 'featured_projects'
  | 'why_us'
  | 'insights_feed'
  | 'contact_cta'
  | 'split_media'
  | 'rich_text'
  | 'bento_grid'
  | 'stats'
  | 'process_steps'
  | 'timeline'
  | 'faq_accordion'
  | 'pricing_table'
  | 'image_gallery'
  | 'testimonials'
  | 'team_members'
  | 'sticky_story'
  | 'horizontal_features'
  | 'contact_form'
  | 'video_embed'
  | 'divider';

export interface SectionBlockItem {
  id: string;
  title: string;
  subtitle?: string;
  description?: string;
  meta?: string;
  imageUrl?: string;
  linkText?: string;
  linkPath?: string;
  price?: string;
  accentColor?: string;
}

export interface PageSection {
  id: string;
  type: SectionBlockType;
  label: string;
  visible: boolean;
  eyebrow?: string;
  heading?: string;
  subheading?: string;
  body?: string;
  primaryCtaText?: string;
  primaryCtaPath?: string;
  secondaryCtaText?: string;
  secondaryCtaPath?: string;
  imageUrl?: string;
  imageAlt?: string;
  videoUrl?: string;
  backgroundColor?: string;
  backgroundGradient?: string;
  textColor?: string;
  accentColor?: string;
  alignment?: 'left' | 'center' | 'right';
  layout?: 'default' | 'reversed' | 'split' | 'full' | 'bento';
  paddingY?: 'sm' | 'md' | 'lg' | 'xl';
  animation?: 'none' | 'fade' | 'slide' | 'float';
  hideOnMobile?: boolean;
  hideOnDesktop?: boolean;
  items?: SectionBlockItem[];
}

export interface SeoMetadata {
  metaTitle: string;
  metaDescription: string;
  ogImage?: string;
  canonicalUrl?: string;
  noindex?: boolean;
}

export interface PageRevision {
  id: string;
  savedAt: string;
  savedBy: string;
  note: string;
  sections: PageSection[];
}

export interface CmsPage {
  id: string;
  slug: string;
  title: string;
  parentSlug?: string;
  template: 'home' | 'landing' | 'editorial' | 'legal' | 'contact';
  status: 'published' | 'draft' | 'scheduled' | 'archived';
  publishAt?: string | null;
  sections: PageSection[];
  seo: SeoMetadata;
  revisions: PageRevision[];
  updatedAt: string;
}

export interface CmsService {
  id: string;
  slug: string;
  index: string;
  title: string;
  shortTitle: string;
  category: 'Digital' | 'Cloud & Hosting' | 'Infrastructure & Security' | 'Managed IT & AI';
  headline: string;
  summary: string;
  overview: string;
  heroImage: string;
  accentColor: string;
  surfaceBg: string;
  benefits: string[];
  subServices: { title: string; detail: string }[];
  useCases: string[];
  technologies: string[];
  processSteps: { step: string; title: string; detail: string }[];
  faqs: { q: string; a: string }[];
  pricingNote?: string;
  sacCode: string;
  featuredOnHome: boolean;
  published: boolean;
  seo: SeoMetadata;
}

export interface SolutionItem {
  id: string;
  slug: string;
  title: string;
  audience: string;
  summary: string;
  outcomes: string[];
  relatedServiceSlugs: string[];
  accentColor: string;
  surfaceBg: string;
  published: boolean;
}

export interface TechnologyItem {
  id: string;
  name: string;
  category: 'Cloud' | 'Productivity' | 'Hosting' | 'Networking' | 'Infrastructure' | 'Web & Containers';
  description: string;
  website: string;
  officialPartnerVerified: boolean;
  order: number;
}

export interface PortfolioProject {
  id: string;
  slug: string;
  title: string;
  category: string;
  industry: string;
  summary: string;
  challenge: string;
  solution: string;
  deliverables: string[];
  technologies: string[];
  imageUrl: string;
  approvedForPublic: boolean;
  clientDisplayName: string;
  published: boolean;
  featured: boolean;
}

export interface BlogPost {
  id: string;
  slug: string;
  title: string;
  category: string;
  excerpt: string;
  content: string;
  coverImage: string;
  author: string;
  publishedAt: string;
  status: 'published' | 'draft';
  readTime: string;
  seo: SeoMetadata;
}

export interface MediaItem {
  id: string;
  title: string;
  category: 'Hero' | 'Services' | 'Portfolio' | 'Studio' | 'Documents';
  mimeType: string;
  url: string;
  altText: string;
  caption: string;
  sizeLabel: string;
  uploadedAt: string;
  usedIn: string[];
}

export interface EnquiryRecord {
  id: number;
  reference_no: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  location: string;
  service_interest: string;
  message: string;
  source: string;
  status: 'New' | 'Contacted' | 'Qualified' | 'Converted' | 'Archived';
  created_at: string;
}

// ---------------- CRM & Business Management ----------------
export interface ClientContact {
  id: string;
  name: string;
  designation: string;
  email: string;
  phone: string;
  whatsapp: string;
  isPrimary: boolean;
}

export interface ClientDocument {
  id: string;
  title: string;
  category: 'Agreement' | 'Invoice' | 'Receipt' | 'Proposal' | 'Technical' | 'Other';
  url: string;
  uploadedAt: string;
}

export interface CrmClient {
  id: number;
  client_code: string;
  organization_name: string;
  organization_type: string;
  website: string;
  billing_address: string;
  service_address: string;
  city: string;
  state_code: string;
  state_name: string;
  country: string;
  pin_code: string;
  gstin: string;
  pan: string;
  onboarding_date: string;
  account_manager: string;
  status: 'Active' | 'Onboarding' | 'Inactive';
  tags: string[];
  notes: string;
  website_ref?: string;
  contacts: ClientContact[];
  documents: ClientDocument[];
  created_at: string;
}

export interface Vendor {
  id: number;
  name: string;
  category: string;
  website: string;
  support_contact: string;
  account_reference: string;
  currency: 'INR' | 'USD' | 'EUR';
  payment_terms: string;
  tax_info: string;
  notes: string;
  status: 'Active' | 'Inactive';
}

export interface ProductItem {
  id: number;
  sku: string;
  name: string;
  vendor_id: number | null;
  category: string;
  description: string;
  vendor_cost: number;
  selling_price: number;
  default_amc_fee: number;
  billing_frequency: BillingFrequency;
  currency: 'INR' | 'USD';
  tax_rate: number;
  sac_hsn: string;
  is_active: boolean;
}

export type BillingFrequency =
  | 'One-time'
  | 'Monthly'
  | 'Quarterly'
  | 'Half-yearly'
  | 'Annually'
  | 'Biennially'
  | 'Custom';

export type RenewalStatus =
  | 'Upcoming'
  | 'Payment Requested'
  | 'Invoice Generated'
  | 'Awaiting Client Payment'
  | 'Client Payment Received'
  | 'Vendor Payment Pending'
  | 'Ready for Renewal'
  | 'Renewed'
  | 'Overdue'
  | 'Expired'
  | 'Cancelled'
  | 'Not Renewing';

export interface SubscriptionHistoryEntry {
  id: string;
  cycleDate: string;
  vendorCost: number;
  clientAmount: number;
  amcFee: number;
  vendorPaidAt?: string;
  vendorReceiptRef?: string;
  confirmedBy: string;
  notes: string;
}

export interface ClientSubscription {
  id: number;
  reference: string;
  client_id: number;
  vendor_id: number | null;
  product_id: number | null;
  service_name: string;
  resource_identifier: string;
  purchase_date: string;
  activation_date: string;
  expiry_date: string;
  vendor_renewal_date: string;
  client_billing_date: string;
  client_due_date: string;
  amc_billing_date: string;
  vendor_cost: number;
  vendor_currency: 'INR' | 'USD';
  exchange_rate: number;
  selling_price: number;
  amc_fee: number;
  discount: number;
  tax_rate: number;
  quantity: number;
  licenses: number;
  billing_frequency: BillingFrequency;
  usage_based: boolean;
  auto_renew: boolean;
  staff_owner: string;
  last_renewal_date: string | null;
  next_renewal_date: string;
  client_payment_status: 'Pending' | 'Partial' | 'Paid';
  vendor_payment_status: 'Pending' | 'Paid';
  renewal_status: RenewalStatus;
  notes: string;
  history: SubscriptionHistoryEntry[];
}

export interface AmcContract {
  id: number;
  contract_number: string;
  client_id: number;
  title: string;
  contract_type: 'Website AMC' | 'Network AMC' | 'Server AMC' | 'Cloud AMC' | 'General IT AMC';
  start_date: string;
  end_date: string;
  renewal_date: string;
  amount: number;
  billing_frequency: BillingFrequency;
  billing_mode: 'Independent' | 'Bundled' | 'Fixed Fee' | 'Percentage';
  covered_items: string;
  scope: string;
  sla: string;
  exclusions: string;
  assigned_staff: string;
  status: 'Active' | 'Expiring Soon' | 'Expired' | 'Renewed' | 'Draft';
  visits: { id: string; date: string; summary: string; engineer: string }[];
}

export interface ProjectRecord {
  id: number;
  reference_no: string;
  client_id: number;
  name: string;
  project_type: string;
  assigned_staff: string;
  start_date: string;
  expected_completion_date: string;
  actual_completion_date: string | null;
  value: number;
  status: 'New' | 'Planning' | 'In Progress' | 'Testing' | 'Awaiting Client Approval' | 'Completed' | 'On Hold' | 'Cancelled';
  notes: string;
  tasks: { id: string; title: string; done: boolean; dueDate: string }[];
}

export interface SupportTicket {
  id: number;
  ticket_no: string;
  client_id: number;
  subject: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  assigned_staff: string;
  status: 'Open' | 'In Progress' | 'Waiting' | 'Resolved' | 'Closed';
  resolution_notes: string;
  created_at: string;
}

// ---------------- Finance ----------------
export interface LineItem {
  id: string;
  description: string;
  sac_hsn: string;
  quantity: number;
  unit_rate: number;
  discount: number;
  tax_rate: number;
  taxable_amount: number;
  tax_amount: number;
  line_total: number;
}

export interface QuotationRecord {
  id: number;
  quotation_number: string;
  client_id: number | null;
  client_name: string;
  client_email: string;
  client_state_code: string;
  client_state_name: string;
  date: string;
  valid_until: string;
  scope_of_work: string;
  timeline: string;
  terms: string;
  revision: number;
  status: 'Draft' | 'Sent' | 'Under Discussion' | 'Accepted' | 'Rejected' | 'Expired' | 'Converted to Invoice';
  tax_inclusive: boolean;
  is_gst: boolean;
  items: LineItem[];
  subtotal: number;
  tax_total: number;
  grand_total: number;
  converted_invoice_id: number | null;
  converted_project_id: number | null;
}

export interface EnterpriseInvoice {
  id: number;
  invoice_number: string;
  document_type: 'GST Tax Invoice' | 'Non-GST Invoice' | 'Proforma Invoice' | 'Renewal Invoice' | 'AMC Invoice' | 'Credit Note';
  client_id: number | null;
  client_name: string;
  client_gstin: string;
  client_address: string;
  client_state_code: string;
  client_state_name: string;
  issue_date: string;
  due_date: string;
  is_gst: boolean;
  tax_inclusive: boolean;
  tax_type: 'INTRA_STATE' | 'INTER_STATE' | 'NON_GST';
  management_fee: number;
  amc_fee: number;
  items: LineItem[];
  subtotal: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  tax_total: number;
  rounding: number;
  grand_total: number;
  amount_paid: number;
  balance_due: number;
  status: 'Draft' | 'Finalized' | 'Sent' | 'Partial' | 'Paid' | 'Overdue' | 'Cancelled';
  template_id: string;
  bank_account_id: string;
  notes: string;
  terms: string;
  reference_invoice_id?: number | null;
  subscription_id?: number | null;
  locked: boolean;
  created_at: string;
}

export interface PaymentRecord {
  id: number;
  receipt_no: string;
  client_id: number;
  invoice_id: number | null;
  payment_date: string;
  amount: number;
  method: 'Cash' | 'Bank transfer' | 'UPI' | 'Cheque' | 'Card' | 'Payment gateway' | 'Other';
  transaction_id: string;
  notes: string;
  recorded_by: string;
  is_advance: boolean;
  created_at: string;
}

export interface ExpenseRecord {
  id: number;
  expense_date: string;
  category: 'Vendor Purchase' | 'Hosting' | 'Domain' | 'Cloud' | 'Software' | 'Hardware' | 'Project' | 'Operational';
  vendor_id: number | null;
  client_id: number | null;
  subscription_id: number | null;
  description: string;
  amount: number;
  currency: 'INR' | 'USD' | 'EUR';
  exchange_rate: number;
  amount_inr: number;
  reference: string;
  status: 'Paid' | 'Pending';
}

// ---------------- Notifications & Integrations ----------------
export interface NotificationRule {
  id: string;
  name: string;
  event_type: string;
  audience: 'internal' | 'client';
  channels: ('in_app' | 'email' | 'whatsapp')[];
  days_before: number[];
  overdue_repeat_days: number;
  enabled: boolean;
}

export interface NotificationTemplate {
  id: string;
  name: string;
  channel: 'email' | 'whatsapp';
  event_type: string;
  subject: string;
  body: string;
  approved_template_name?: string;
}

export interface NotificationLogEntry {
  id: number;
  channel: 'in_app' | 'email' | 'whatsapp';
  recipient: string;
  subject: string;
  message: string;
  event_type: string;
  status: 'Queued' | 'Sent' | 'Logged' | 'Failed';
  error_reason?: string;
  sent_at: string;
}

export interface IntegrationSettings {
  smtp: {
    enabled: boolean;
    host: string;
    port: number;
    encryption: 'tls' | 'ssl' | 'none';
    username: string;
    senderName: string;
    senderEmail: string;
    replyTo: string;
    hasPasswordConfigured: boolean;
  };
  whatsapp: {
    enabled: boolean;
    businessAccountId: string;
    phoneNumberId: string;
    hasTokenConfigured: boolean;
    webhookVerifyConfigured: boolean;
    fallbackClickToChat: boolean;
  };
}

export interface ImportJobRecord {
  id: string;
  filename: string;
  importedAt: string;
  importedBy: string;
  rowsTotal: number;
  rowsCommitted: number;
  clientIds: number[];
  rolledBack: boolean;
}

export interface BackupRecord {
  id: string;
  label: string;
  type: 'Manual' | 'Scheduled';
  createdAt: string;
  createdBy: string;
  sizeKb: number;
  includesMedia: boolean;
  snapshotJson?: string;
}

export interface EnterpriseStoreState {
  version: number;
  theme: ThemeSettings;
  company: CompanySettings;
  navigation: NavItem[];
  footerColumns: FooterColumn[];
  pages: CmsPage[];
  services: CmsService[];
  solutions: SolutionItem[];
  technologies: TechnologyItem[];
  portfolio: PortfolioProject[];
  blogPosts: BlogPost[];
  media: MediaItem[];
  enquiries: EnquiryRecord[];
  clients: CrmClient[];
  vendors: Vendor[];
  products: ProductItem[];
  subscriptions: ClientSubscription[];
  amcContracts: AmcContract[];
  projects: ProjectRecord[];
  tickets: SupportTicket[];
  quotations: QuotationRecord[];
  invoices: EnterpriseInvoice[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  notificationRules: NotificationRule[];
  notificationTemplates: NotificationTemplate[];
  notificationLogs: NotificationLogEntry[];
  integrations: IntegrationSettings;
  roles: RoleDefinition[];
  auditLogs: AuditLogEntry[];
  importJobs: ImportJobRecord[];
  backups: BackupRecord[];
}
