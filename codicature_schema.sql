-- =============================================================================
-- codiCature (codicature.com) — Complete Production MySQL Schema
-- File: codicature_schema.sql  (for manual phpMyAdmin import or /api/install.php)
-- Target DB: u732498060_codisite (Hostinger Business — MySQL 8.0+ / MariaDB 10.6+)
-- Engine: InnoDB | Charset: utf8mb4_unicode_ci | Timezone: Asia/Kolkata (+05:30)
-- Default Currency: INR | Non-destructive: CREATE TABLE IF NOT EXISTS only
-- =============================================================================

SET NAMES utf8mb4;
SET time_zone = '+05:30';
SET FOREIGN_KEY_CHECKS = 0;

-- -----------------------------------------------------------------------------
-- 1. AUTHENTICATION, RBAC & AUDIT
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(80) NOT NULL UNIQUE,
  email VARCHAR(190) DEFAULT '',
  password_hash VARCHAR(255) NOT NULL, -- Argon2id or bcrypt via password_hash()
  full_name VARCHAR(140) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  must_change_password TINYINT(1) NOT NULL DEFAULT 1,
  two_factor_enabled TINYINT(1) NOT NULL DEFAULT 0,
  failed_attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  locked_until DATETIME DEFAULT NULL,
  last_login_at DATETIME DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS roles (
  id VARCHAR(48) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  description VARCHAR(255) DEFAULT '',
  is_system TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS permissions (
  id VARCHAR(80) PRIMARY KEY,
  module_key VARCHAR(48) NOT NULL,
  action_key VARCHAR(32) NOT NULL,
  description VARCHAR(255) DEFAULT ''
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_roles (
  user_id INT UNSIGNED NOT NULL,
  role_id VARCHAR(48) NOT NULL,
  PRIMARY KEY (user_id, role_id),
  CONSTRAINT fk_ur_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_ur_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id VARCHAR(48) NOT NULL,
  permission_id VARCHAR(80) NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  CONSTRAINT fk_rp_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
  CONSTRAINT fk_rp_perm FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_sessions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  ip_address VARCHAR(45) DEFAULT '',
  user_agent VARCHAR(255) DEFAULT '',
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_sessions_user (user_id),
  INDEX idx_sessions_expiry (expires_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED DEFAULT NULL,
  actor VARCHAR(120) NOT NULL,
  action VARCHAR(80) NOT NULL,
  module VARCHAR(80) NOT NULL,
  target VARCHAR(180) DEFAULT '',
  details JSON DEFAULT NULL,
  ip_address VARCHAR(45) DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_module (module),
  INDEX idx_audit_created (created_at),
  CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 2. WEBSITE CMS & VISUAL PAGE BUILDER
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS theme_settings (
  id TINYINT UNSIGNED PRIMARY KEY,
  tokens_json JSON NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pages (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(140) NOT NULL UNIQUE,
  title VARCHAR(180) NOT NULL,
  parent_slug VARCHAR(140) DEFAULT NULL,
  template VARCHAR(48) NOT NULL DEFAULT 'editorial',
  status ENUM('published', 'draft', 'scheduled', 'archived') NOT NULL DEFAULT 'draft',
  publish_at DATETIME DEFAULT NULL,
  seo_json JSON DEFAULT NULL,
  deleted_at DATETIME DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_pages_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS page_sections (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  page_id INT UNSIGNED NOT NULL,
  section_uid VARCHAR(64) NOT NULL,
  block_type VARCHAR(48) NOT NULL,
  label VARCHAR(160) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  is_visible TINYINT(1) NOT NULL DEFAULT 1,
  content_json JSON NOT NULL,
  CONSTRAINT fk_ps_page FOREIGN KEY (page_id) REFERENCES pages(id) ON DELETE CASCADE,
  INDEX idx_ps_page_order (page_id, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS page_revisions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  page_id INT UNSIGNED NOT NULL,
  saved_by VARCHAR(120) NOT NULL,
  note VARCHAR(255) DEFAULT '',
  snapshot_json JSON NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_pr_page FOREIGN KEY (page_id) REFERENCES pages(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS navigation_menus (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  location VARCHAR(48) NOT NULL UNIQUE, -- header, footer_col_1..4
  label VARCHAR(100) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS navigation_items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  menu_id INT UNSIGNED NOT NULL,
  parent_id INT UNSIGNED DEFAULT NULL,
  label VARCHAR(100) NOT NULL,
  path VARCHAR(255) NOT NULL,
  description VARCHAR(200) DEFAULT '',
  sort_order INT NOT NULL DEFAULT 0,
  is_visible TINYINT(1) NOT NULL DEFAULT 1,
  CONSTRAINT fk_ni_menu FOREIGN KEY (menu_id) REFERENCES navigation_menus(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS media_library (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(160) NOT NULL,
  category VARCHAR(60) NOT NULL DEFAULT 'General',
  mime_type VARCHAR(100) NOT NULL,
  storage_path VARCHAR(255) NOT NULL,
  alt_text VARCHAR(255) DEFAULT '',
  caption VARCHAR(255) DEFAULT '',
  file_size_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0,
  uploaded_by INT UNSIGNED DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_media_user FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS services (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(140) NOT NULL UNIQUE,
  sort_index VARCHAR(10) NOT NULL DEFAULT '01',
  title VARCHAR(180) NOT NULL,
  short_title VARCHAR(80) NOT NULL,
  category VARCHAR(80) NOT NULL,
  headline VARCHAR(220) NOT NULL,
  summary TEXT,
  overview TEXT,
  hero_image VARCHAR(255) DEFAULT '',
  accent_color CHAR(7) DEFAULT '#007AFF',
  surface_bg CHAR(7) DEFAULT '#F2F7FF',
  sac_code VARCHAR(16) DEFAULT '998314',
  data_json JSON DEFAULT NULL,
  featured_on_home TINYINT(1) NOT NULL DEFAULT 0,
  is_published TINYINT(1) NOT NULL DEFAULT 1,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS solutions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(140) NOT NULL UNIQUE,
  title VARCHAR(160) NOT NULL,
  audience VARCHAR(120) DEFAULT '',
  summary TEXT,
  data_json JSON DEFAULT NULL,
  is_published TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS technologies (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  category VARCHAR(80) NOT NULL,
  description VARCHAR(255) DEFAULT '',
  website VARCHAR(255) DEFAULT '',
  official_partner_verified TINYINT(1) NOT NULL DEFAULT 0,
  sort_order INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS portfolio_projects (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(140) NOT NULL UNIQUE,
  title VARCHAR(180) NOT NULL,
  category VARCHAR(80) NOT NULL,
  industry VARCHAR(100) DEFAULT '',
  client_display_name VARCHAR(160) DEFAULT '',
  approved_for_public TINYINT(1) NOT NULL DEFAULT 0,
  summary TEXT,
  data_json JSON DEFAULT NULL,
  image_url VARCHAR(255) DEFAULT '',
  is_featured TINYINT(1) NOT NULL DEFAULT 0,
  is_published TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS blog_categories (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  slug VARCHAR(100) NOT NULL UNIQUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS blog_posts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(160) NOT NULL UNIQUE,
  category_id INT UNSIGNED DEFAULT NULL,
  title VARCHAR(220) NOT NULL,
  excerpt TEXT,
  content LONGTEXT,
  cover_image VARCHAR(255) DEFAULT '',
  author VARCHAR(120) DEFAULT 'codiCature Team',
  status ENUM('draft', 'published', 'archived') NOT NULL DEFAULT 'draft',
  seo_json JSON DEFAULT NULL,
  published_at DATETIME DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_bp_cat FOREIGN KEY (category_id) REFERENCES blog_categories(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS enquiries (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reference_no VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(140) NOT NULL,
  company VARCHAR(180) DEFAULT '',
  email VARCHAR(190) NOT NULL,
  phone VARCHAR(40) NOT NULL,
  location VARCHAR(100) DEFAULT '',
  service_interest VARCHAR(160) DEFAULT '',
  message TEXT NOT NULL,
  source VARCHAR(60) DEFAULT 'website',
  status ENUM('New', 'Contacted', 'Qualified', 'Converted', 'Archived') NOT NULL DEFAULT 'New',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_enq_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 3. CRM, VENDORS, PRODUCTS, SUBSCRIPTIONS, RENEWALS & AMC
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS clients (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  client_code VARCHAR(30) NOT NULL UNIQUE,
  organization_name VARCHAR(200) NOT NULL,
  organization_type VARCHAR(80) DEFAULT '',
  website VARCHAR(190) DEFAULT '',
  website_ref VARCHAR(60) DEFAULT '',
  billing_address TEXT,
  service_address TEXT,
  city VARCHAR(100) DEFAULT '',
  state_code CHAR(2) NOT NULL DEFAULT '33',
  state_name VARCHAR(80) NOT NULL DEFAULT 'Tamil Nadu',
  country VARCHAR(80) NOT NULL DEFAULT 'India',
  pin_code VARCHAR(12) DEFAULT '',
  gstin VARCHAR(20) DEFAULT '',
  pan VARCHAR(20) DEFAULT '',
  onboarding_date DATE DEFAULT NULL,
  account_manager VARCHAR(120) DEFAULT '',
  status ENUM('Active', 'Onboarding', 'Inactive') NOT NULL DEFAULT 'Active',
  tags_json JSON DEFAULT NULL,
  notes TEXT,
  deleted_at DATETIME DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_clients_status (status),
  INDEX idx_clients_state (state_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS client_contacts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  client_id INT UNSIGNED NOT NULL,
  name VARCHAR(140) NOT NULL,
  designation VARCHAR(120) DEFAULT '',
  email VARCHAR(190) DEFAULT '',
  phone VARCHAR(40) DEFAULT '',
  whatsapp VARCHAR(40) DEFAULT '',
  is_primary TINYINT(1) NOT NULL DEFAULT 0,
  CONSTRAINT fk_cc_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS client_documents (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  client_id INT UNSIGNED NOT NULL,
  title VARCHAR(180) NOT NULL,
  category VARCHAR(60) NOT NULL DEFAULT 'Other',
  private_storage_path VARCHAR(255) NOT NULL, -- Stored OUTSIDE public_html
  uploaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_cd_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vendors (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  category VARCHAR(80) NOT NULL,
  website VARCHAR(255) DEFAULT '',
  support_contact VARCHAR(160) DEFAULT '',
  account_reference VARCHAR(120) DEFAULT '',
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  payment_terms VARCHAR(100) DEFAULT '',
  tax_info VARCHAR(100) DEFAULT '',
  notes TEXT,
  status ENUM('Active', 'Inactive') NOT NULL DEFAULT 'Active',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vendor_accounts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  vendor_id INT UNSIGNED NOT NULL,
  account_label VARCHAR(160) NOT NULL,
  account_identifier VARCHAR(180) NOT NULL,
  secret_encrypted TEXT DEFAULT NULL, -- AES-256-GCM encrypted using server env key (never plaintext)
  CONSTRAINT fk_va_vendor FOREIGN KEY (vendor_id) REFERENCES vendors(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS products (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  sku VARCHAR(60) NOT NULL UNIQUE,
  vendor_id INT UNSIGNED DEFAULT NULL,
  category VARCHAR(80) NOT NULL,
  name VARCHAR(180) NOT NULL,
  description TEXT,
  vendor_cost DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  selling_price DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  default_amc_fee DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  billing_frequency VARCHAR(30) NOT NULL DEFAULT 'Annually',
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  tax_rate DECIMAL(5, 2) NOT NULL DEFAULT 18.00,
  sac_hsn VARCHAR(16) DEFAULT '998315',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  CONSTRAINT fk_prod_vendor FOREIGN KEY (vendor_id) REFERENCES vendors(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS subscriptions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reference VARCHAR(40) NOT NULL UNIQUE,
  client_id INT UNSIGNED NOT NULL,
  vendor_id INT UNSIGNED DEFAULT NULL,
  product_id INT UNSIGNED DEFAULT NULL,
  service_name VARCHAR(200) NOT NULL,
  resource_identifier VARCHAR(190) DEFAULT '',
  purchase_date DATE DEFAULT NULL,
  activation_date DATE DEFAULT NULL,
  expiry_date DATE NOT NULL,
  vendor_renewal_date DATE NOT NULL,
  client_billing_date DATE NOT NULL,
  client_due_date DATE NOT NULL,
  amc_billing_date DATE DEFAULT NULL,
  vendor_cost DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  vendor_currency CHAR(3) NOT NULL DEFAULT 'INR',
  exchange_rate DECIMAL(10, 4) NOT NULL DEFAULT 1.0000,
  selling_price DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  amc_fee DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  discount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  tax_rate DECIMAL(5, 2) NOT NULL DEFAULT 18.00,
  quantity DECIMAL(10, 2) NOT NULL DEFAULT 1.00,
  licenses INT UNSIGNED NOT NULL DEFAULT 1,
  billing_frequency VARCHAR(30) NOT NULL DEFAULT 'Annually',
  usage_based TINYINT(1) NOT NULL DEFAULT 0,
  auto_renew TINYINT(1) NOT NULL DEFAULT 0,
  staff_owner VARCHAR(120) DEFAULT '',
  last_renewal_date DATE DEFAULT NULL,
  next_renewal_date DATE NOT NULL,
  client_payment_status ENUM('Pending', 'Partial', 'Paid') NOT NULL DEFAULT 'Pending',
  vendor_payment_status ENUM('Pending', 'Paid') NOT NULL DEFAULT 'Pending',
  renewal_status VARCHAR(40) NOT NULL DEFAULT 'Upcoming',
  notes TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_sub_vendor_ren (vendor_renewal_date),
  INDEX idx_sub_expiry (expiry_date),
  INDEX idx_sub_client (client_id),
  CONSTRAINT fk_sub_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
  CONSTRAINT fk_sub_vendor FOREIGN KEY (vendor_id) REFERENCES vendors(id) ON DELETE SET NULL,
  CONSTRAINT fk_sub_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS renewal_records (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  subscription_id INT UNSIGNED NOT NULL,
  cycle_date DATE NOT NULL,
  vendor_cost DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  client_amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  amc_fee DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  vendor_paid_at DATETIME DEFAULT NULL,
  vendor_receipt_ref VARCHAR(120) DEFAULT '',
  confirmed_by VARCHAR(120) NOT NULL,
  notes TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_rr_sub FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS amc_contracts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  contract_number VARCHAR(50) NOT NULL UNIQUE,
  client_id INT UNSIGNED NOT NULL,
  title VARCHAR(200) NOT NULL,
  contract_type VARCHAR(60) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  renewal_date DATE NOT NULL,
  amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  billing_frequency VARCHAR(30) NOT NULL DEFAULT 'Annually',
  billing_mode VARCHAR(30) NOT NULL DEFAULT 'Independent',
  covered_items TEXT,
  scope TEXT,
  sla TEXT,
  exclusions TEXT,
  assigned_staff VARCHAR(120) DEFAULT '',
  status VARCHAR(30) NOT NULL DEFAULT 'Active',
  visits_json JSON DEFAULT NULL,
  CONSTRAINT fk_amc_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS projects (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reference_no VARCHAR(40) NOT NULL UNIQUE,
  client_id INT UNSIGNED NOT NULL,
  name VARCHAR(200) NOT NULL,
  project_type VARCHAR(100) NOT NULL,
  assigned_staff VARCHAR(120) DEFAULT '',
  start_date DATE DEFAULT NULL,
  expected_completion_date DATE DEFAULT NULL,
  actual_completion_date DATE DEFAULT NULL,
  project_value DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  status VARCHAR(40) NOT NULL DEFAULT 'New',
  tasks_json JSON DEFAULT NULL,
  notes TEXT,
  CONSTRAINT fk_proj_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS support_tickets (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ticket_no VARCHAR(40) NOT NULL UNIQUE,
  client_id INT UNSIGNED NOT NULL,
  subject VARCHAR(200) NOT NULL,
  priority ENUM('Low', 'Medium', 'High', 'Urgent') NOT NULL DEFAULT 'Medium',
  assigned_staff VARCHAR(120) DEFAULT '',
  status VARCHAR(30) NOT NULL DEFAULT 'Open',
  resolution_notes TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tkt_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 4. FINANCE — QUOTATIONS, INVOICES, SEQUENCES, PAYMENTS, EXPENSES
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS invoice_sequences (
  sequence_key VARCHAR(40) PRIMARY KEY, -- e.g. CC/2026-27
  last_number INT UNSIGNED NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS bank_accounts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  label VARCHAR(120) NOT NULL,
  bank_name VARCHAR(160) NOT NULL,
  account_name VARCHAR(160) NOT NULL,
  account_number VARCHAR(60) NOT NULL,
  ifsc VARCHAR(20) NOT NULL,
  branch VARCHAR(120) DEFAULT '',
  upi_id VARCHAR(120) DEFAULT '',
  is_default TINYINT(1) NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS invoice_templates (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  heading VARCHAR(80) NOT NULL DEFAULT 'TAX INVOICE',
  accent_color CHAR(7) DEFAULT '#123B5D',
  config_json JSON NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS quotations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  quotation_number VARCHAR(50) NOT NULL UNIQUE,
  client_id INT UNSIGNED DEFAULT NULL,
  client_name VARCHAR(200) NOT NULL,
  client_email VARCHAR(190) DEFAULT '',
  client_state_code CHAR(2) NOT NULL DEFAULT '33',
  client_state_name VARCHAR(80) NOT NULL DEFAULT 'Tamil Nadu',
  quote_date DATE NOT NULL,
  valid_until DATE NOT NULL,
  revision INT UNSIGNED NOT NULL DEFAULT 1,
  is_gst TINYINT(1) NOT NULL DEFAULT 1,
  tax_inclusive TINYINT(1) NOT NULL DEFAULT 0,
  subtotal DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  tax_total DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  grand_total DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  status VARCHAR(35) NOT NULL DEFAULT 'Draft',
  scope_of_work TEXT,
  timeline VARCHAR(120) DEFAULT '',
  terms TEXT,
  converted_invoice_id INT UNSIGNED DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_qt_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS quotation_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  quotation_id INT UNSIGNED NOT NULL,
  description TEXT NOT NULL,
  sac_hsn VARCHAR(16) DEFAULT '998314',
  quantity DECIMAL(10, 2) NOT NULL DEFAULT 1.00,
  unit_rate DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  discount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  tax_rate DECIMAL(5, 2) NOT NULL DEFAULT 18.00,
  taxable_amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  tax_amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  line_total DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  CONSTRAINT fk_qi_qt FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS invoices (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  invoice_number VARCHAR(50) NOT NULL UNIQUE,
  document_type VARCHAR(40) NOT NULL DEFAULT 'GST Tax Invoice',
  client_id INT UNSIGNED DEFAULT NULL,
  subscription_id INT UNSIGNED DEFAULT NULL,
  reference_invoice_id INT UNSIGNED DEFAULT NULL,
  -- Immutable historical snapshot saved when finalized
  client_name VARCHAR(200) NOT NULL,
  client_gstin VARCHAR(20) DEFAULT '',
  client_address TEXT,
  client_state_code CHAR(2) NOT NULL DEFAULT '33',
  client_state_name VARCHAR(80) NOT NULL DEFAULT 'Tamil Nadu',
  issue_date DATE NOT NULL,
  due_date DATE NOT NULL,
  is_gst TINYINT(1) NOT NULL DEFAULT 1,
  tax_inclusive TINYINT(1) NOT NULL DEFAULT 0,
  tax_type ENUM('INTRA_STATE', 'INTER_STATE', 'NON_GST') NOT NULL DEFAULT 'INTRA_STATE',
  management_fee DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  amc_fee DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  subtotal DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  cgst_amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  sgst_amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  igst_amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  tax_total DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  rounding DECIMAL(8, 2) NOT NULL DEFAULT 0.00,
  grand_total DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  amount_paid DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  balance_due DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  status VARCHAR(30) NOT NULL DEFAULT 'Draft',
  locked TINYINT(1) NOT NULL DEFAULT 0,
  notes TEXT,
  terms TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_inv_status (status),
  INDEX idx_inv_client (client_id),
  CONSTRAINT fk_inv_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL,
  CONSTRAINT fk_inv_sub FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS invoice_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  invoice_id INT UNSIGNED NOT NULL,
  description TEXT NOT NULL,
  sac_hsn VARCHAR(16) DEFAULT '998314',
  quantity DECIMAL(10, 2) NOT NULL DEFAULT 1.00,
  unit_rate DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  discount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  tax_rate DECIMAL(5, 2) NOT NULL DEFAULT 18.00,
  taxable_amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  tax_amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  line_total DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  CONSTRAINT fk_ii_inv FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  receipt_no VARCHAR(50) NOT NULL UNIQUE,
  client_id INT UNSIGNED NOT NULL,
  invoice_id INT UNSIGNED DEFAULT NULL,
  payment_date DATE NOT NULL,
  amount DECIMAL(14, 2) NOT NULL,
  method VARCHAR(40) NOT NULL,
  transaction_id VARCHAR(120) DEFAULT '',
  is_advance TINYINT(1) NOT NULL DEFAULT 0,
  notes TEXT,
  recorded_by VARCHAR(120) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_pay_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE RESTRICT,
  CONSTRAINT fk_pay_inv FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payment_allocations (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  payment_id BIGINT UNSIGNED NOT NULL,
  invoice_id INT UNSIGNED NOT NULL,
  allocated_amount DECIMAL(14, 2) NOT NULL,
  CONSTRAINT fk_pa_pay FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE CASCADE,
  CONSTRAINT fk_pa_inv FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS expenses (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  expense_date DATE NOT NULL,
  category VARCHAR(60) NOT NULL,
  vendor_id INT UNSIGNED DEFAULT NULL,
  client_id INT UNSIGNED DEFAULT NULL,
  subscription_id INT UNSIGNED DEFAULT NULL,
  description VARCHAR(255) NOT NULL,
  amount DECIMAL(14, 2) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  exchange_rate DECIMAL(10, 4) NOT NULL DEFAULT 1.0000,
  amount_inr DECIMAL(14, 2) NOT NULL,
  reference VARCHAR(120) DEFAULT '',
  status ENUM('Paid', 'Pending') NOT NULL DEFAULT 'Paid',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_exp_vendor FOREIGN KEY (vendor_id) REFERENCES vendors(id) ON DELETE SET NULL,
  CONSTRAINT fk_exp_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL,
  CONSTRAINT fk_exp_sub FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 5. NOTIFICATIONS, INTEGRATIONS, IMPORTS & BACKUPS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notification_rules (
  id VARCHAR(48) PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  event_type VARCHAR(60) NOT NULL,
  audience ENUM('internal', 'client') NOT NULL DEFAULT 'internal',
  channels_json JSON NOT NULL,
  days_before_json JSON NOT NULL,
  overdue_repeat_days INT UNSIGNED NOT NULL DEFAULT 3,
  is_enabled TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notification_templates (
  id VARCHAR(48) PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  channel ENUM('email', 'whatsapp') NOT NULL,
  event_type VARCHAR(60) NOT NULL,
  subject VARCHAR(220) DEFAULT '',
  body TEXT NOT NULL,
  approved_template_name VARCHAR(120) DEFAULT ''
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notification_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  channel ENUM('in_app', 'email', 'whatsapp') NOT NULL,
  recipient VARCHAR(190) NOT NULL,
  subject VARCHAR(220) DEFAULT '',
  message TEXT NOT NULL,
  event_type VARCHAR(60) DEFAULT '',
  status ENUM('Queued', 'Sent', 'Logged', 'Failed') NOT NULL DEFAULT 'Queued',
  error_reason TEXT,
  sent_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_nl_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS integration_settings (
  id TINYINT UNSIGNED PRIMARY KEY,
  provider VARCHAR(40) NOT NULL UNIQUE, -- smtp, whatsapp
  public_config_json JSON NOT NULL,
  encrypted_secret TEXT DEFAULT NULL, -- Never returned in API responses
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS company_settings (
  id TINYINT UNSIGNED PRIMARY KEY,
  config_json JSON NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS import_jobs (
  id VARCHAR(48) PRIMARY KEY,
  filename VARCHAR(255) NOT NULL,
  imported_by VARCHAR(120) NOT NULL,
  rows_total INT UNSIGNED NOT NULL DEFAULT 0,
  rows_committed INT UNSIGNED NOT NULL DEFAULT 0,
  client_ids_json JSON DEFAULT NULL,
  rolled_back TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS backup_records (
  id VARCHAR(48) PRIMARY KEY,
  label VARCHAR(180) NOT NULL,
  backup_type ENUM('Manual', 'Scheduled') NOT NULL DEFAULT 'Manual',
  created_by VARCHAR(120) NOT NULL,
  size_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0,
  private_path VARCHAR(255) NOT NULL, -- Stored OUTSIDE public_html
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed 7 Enterprise Roles (NO plaintext passwords in SQL!)
INSERT INTO roles (id, name, description, is_system) VALUES
('super_admin', 'Super Administrator', 'Full access to website, CRM, finance, RBAC, and system tools.', 1),
('administrator', 'Administrator', 'Full operational management across CMS, CRM, and finance.', 1),
('finance_manager', 'Finance Manager', 'Quotations, invoices, payments, expenses, renewals, and reports.', 1),
('content_manager', 'Website Content Manager', 'Pages, Page Builder, services, blog, portfolio, media, nav, and theme.', 1),
('crm_manager', 'Sales & CRM Manager', 'Clients, enquiries, quotations, subscriptions, renewals, and projects.', 1),
('tech_support', 'Technical Support', 'Projects, tickets, AMCs, subscriptions, and renewals.', 1),
('auditor', 'Read-Only Auditor', 'Read-only access to reports, finance records, and audit logs.', 1)
ON DUPLICATE KEY UPDATE name = VALUES(name);

-- -----------------------------------------------------------------------------
-- 6. PRODUCTION WORKSPACE SYNC, SEO 301 REDIRECTS & MIGRATIONS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS workspace_store (
  id TINYINT UNSIGNED PRIMARY KEY,
  version INT UNSIGNED NOT NULL DEFAULT 1,
  payload_json LONGTEXT NOT NULL,
  updated_by VARCHAR(120) DEFAULT 'system',
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS seo_redirects (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  source_path VARCHAR(255) NOT NULL UNIQUE,
  target_url VARCHAR(500) NOT NULL,
  status_code SMALLINT UNSIGNED NOT NULL DEFAULT 301,
  is_enabled TINYINT(1) NOT NULL DEFAULT 1,
  hit_count INT UNSIGNED NOT NULL DEFAULT 0,
  notes VARCHAR(255) DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_redir_enabled (is_enabled)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS schema_migrations (
  filename VARCHAR(160) PRIMARY KEY,
  version VARCHAR(32) NOT NULL DEFAULT '',
  migration_name VARCHAR(180) NOT NULL DEFAULT '',
  checksum CHAR(64) NOT NULL DEFAULT '',
  status ENUM('running', 'applied', 'failed') NOT NULL DEFAULT 'applied',
  error_message TEXT DEFAULT NULL,
  applied_by VARCHAR(120) NOT NULL DEFAULT 'system',
  execution_ms INT UNSIGNED NOT NULL DEFAULT 0,
  applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO schema_migrations (filename, version, migration_name, status, applied_by) VALUES
('001_initial_enterprise_schema.sql', '001', 'initial enterprise schema', 'applied', 'schema'),
('002_workspace_store_and_seo_redirects.sql', '002', 'workspace store and seo redirects', 'applied', 'schema'),
('003_service_details_installments_and_system_settings.sql', '003', 'service details installments and system settings', 'applied', 'schema'),
('004_enterprise_deploy_migrations_and_seeds.sql', '004', 'enterprise deploy migrations and seeds', 'applied', 'schema')
ON DUPLICATE KEY UPDATE status = 'applied';

-- -----------------------------------------------------------------------------
-- 7. DOMAINS/HOSTING, EMAIL/WORKSPACE, CLOUD, INSTALLMENTS & INSTALL LOCK
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS domain_hosting_records (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  subscription_id INT UNSIGNED DEFAULT NULL,
  client_id INT UNSIGNED NOT NULL,
  domain_name VARCHAR(190) NOT NULL,
  registrar VARCHAR(120) DEFAULT '',
  hosting_provider VARCHAR(120) DEFAULT '',
  server_identifier VARCHAR(120) DEFAULT '',
  nameservers VARCHAR(255) DEFAULT '',
  ssl_provider VARCHAR(80) DEFAULT '',
  ssl_expiry_date DATE DEFAULT NULL,
  domain_expiry_date DATE DEFAULT NULL,
  hosting_expiry_date DATE DEFAULT NULL,
  dns_notes TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_dh_domain_client (client_id, domain_name),
  INDEX idx_dh_domain_exp (domain_expiry_date),
  INDEX idx_dh_hosting_exp (hosting_expiry_date),
  CONSTRAINT fk_dh_sub FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE SET NULL,
  CONSTRAINT fk_dh_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS email_workspace_accounts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  subscription_id INT UNSIGNED DEFAULT NULL,
  client_id INT UNSIGNED NOT NULL,
  provider VARCHAR(80) NOT NULL DEFAULT 'Google Workspace',
  primary_domain VARCHAR(190) NOT NULL,
  plan_tier VARCHAR(120) DEFAULT '',
  mailbox_count INT UNSIGNED NOT NULL DEFAULT 1,
  admin_email VARCHAR(190) DEFAULT '',
  renewal_date DATE DEFAULT NULL,
  notes TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_ew_domain_provider (client_id, primary_domain, provider),
  INDEX idx_ew_renewal (renewal_date),
  CONSTRAINT fk_ew_sub FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE SET NULL,
  CONSTRAINT fk_ew_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cloud_service_accounts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  subscription_id INT UNSIGNED DEFAULT NULL,
  client_id INT UNSIGNED NOT NULL,
  provider VARCHAR(80) NOT NULL DEFAULT 'AWS',
  account_identifier VARCHAR(140) NOT NULL,
  primary_region VARCHAR(60) DEFAULT 'ap-south-1',
  service_tier VARCHAR(120) DEFAULT '',
  billing_mode ENUM('Fixed', 'Usage-Based', 'Hybrid') NOT NULL DEFAULT 'Usage-Based',
  monthly_budget_inr DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  renewal_date DATE DEFAULT NULL,
  notes TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_cs_acct_client (client_id, provider, account_identifier),
  INDEX idx_cs_provider (provider),
  CONSTRAINT fk_cs_sub FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE SET NULL,
  CONSTRAINT fk_cs_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payment_installments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  invoice_id INT UNSIGNED NOT NULL,
  installment_number TINYINT UNSIGNED NOT NULL,
  total_installments TINYINT UNSIGNED NOT NULL DEFAULT 1,
  due_date DATE NOT NULL,
  expected_amount DECIMAL(14, 2) NOT NULL,
  paid_amount DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  payment_id BIGINT UNSIGNED DEFAULT NULL,
  status ENUM('Pending', 'Partial', 'Paid', 'Overdue') NOT NULL DEFAULT 'Pending',
  notes VARCHAR(255) DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_inst_inv_num (invoice_id, installment_number),
  INDEX idx_inst_due_status (due_date, status),
  CONSTRAINT fk_inst_inv FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
  CONSTRAINT fk_inst_pay FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS system_settings (
  setting_key VARCHAR(100) PRIMARY KEY,
  setting_value TEXT NOT NULL,
  value_type ENUM('string', 'number', 'boolean', 'json') NOT NULL DEFAULT 'string',
  description VARCHAR(255) DEFAULT '',
  updated_by VARCHAR(120) DEFAULT 'system',
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS system_install_state (
  id TINYINT UNSIGNED PRIMARY KEY,
  is_installed TINYINT(1) NOT NULL DEFAULT 0,
  schema_version VARCHAR(40) NOT NULL DEFAULT '2.2.0',
  installed_at DATETIME DEFAULT NULL,
  installed_by VARCHAR(120) DEFAULT '',
  php_version VARCHAR(40) DEFAULT '',
  mysql_version VARCHAR(80) DEFAULT '',
  default_currency CHAR(3) NOT NULL DEFAULT 'INR',
  timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED DEFAULT NULL,
  role_target VARCHAR(48) DEFAULT 'all',
  title VARCHAR(180) NOT NULL,
  message TEXT NOT NULL,
  category VARCHAR(48) NOT NULL DEFAULT 'system',
  severity ENUM('info', 'warning', 'critical', 'success') NOT NULL DEFAULT 'info',
  link_path VARCHAR(255) DEFAULT '',
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notif_user_read (user_id, is_read),
  INDEX idx_notif_created (created_at),
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS documents (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  document_uid VARCHAR(64) NOT NULL UNIQUE,
  module_key VARCHAR(48) NOT NULL DEFAULT 'general',
  entity_id VARCHAR(64) DEFAULT '',
  client_id INT UNSIGNED DEFAULT NULL,
  title VARCHAR(180) NOT NULL,
  category VARCHAR(60) NOT NULL DEFAULT 'General',
  mime_type VARCHAR(100) NOT NULL DEFAULT 'application/octet-stream',
  size_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0,
  private_storage_path VARCHAR(255) NOT NULL,
  uploaded_by VARCHAR(120) NOT NULL DEFAULT 'system',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_docs_module_entity (module_key, entity_id),
  INDEX idx_docs_client (client_id),
  CONSTRAINT fk_docs_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS email_templates (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  template_key VARCHAR(80) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  subject VARCHAR(220) NOT NULL,
  body_text TEXT NOT NULL,
  body_html TEXT DEFAULT NULL,
  category VARCHAR(60) NOT NULL DEFAULT 'general',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS proforma_invoices (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  proforma_number VARCHAR(50) NOT NULL UNIQUE,
  client_id INT UNSIGNED DEFAULT NULL,
  quotation_id INT UNSIGNED DEFAULT NULL,
  converted_invoice_id INT UNSIGNED DEFAULT NULL,
  client_name VARCHAR(200) NOT NULL,
  client_gstin VARCHAR(20) DEFAULT '',
  client_state_code CHAR(2) NOT NULL DEFAULT '33',
  client_state_name VARCHAR(80) NOT NULL DEFAULT 'Tamil Nadu',
  issue_date DATE NOT NULL,
  valid_until DATE NOT NULL,
  is_gst TINYINT(1) NOT NULL DEFAULT 1,
  subtotal DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  tax_total DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  grand_total DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
  status ENUM('Draft', 'Sent', 'Accepted', 'Converted', 'Cancelled') NOT NULL DEFAULT 'Draft',
  notes TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_pi_status (status),
  INDEX idx_pi_client (client_id),
  CONSTRAINT fk_pi_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL,
  CONSTRAINT fk_pi_quote FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE SET NULL,
  CONSTRAINT fk_pi_inv FOREIGN KEY (converted_invoice_id) REFERENCES invoices(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Default system settings (non-destructive: never overwrites administrator edits)
INSERT IGNORE INTO system_settings (setting_key, setting_value, value_type, description) VALUES
('app_name', 'codiCature', 'string', 'Public brand name'),
('app_tagline', 'Inspire Now', 'string', 'Brand tagline'),
('timezone', 'Asia/Kolkata', 'string', 'Default operational timezone'),
('default_currency', 'INR', 'string', 'Default billing and reporting currency'),
('gst_enabled', 'true', 'boolean', 'Enable Indian GST invoicing'),
('gst_default_rate', '18', 'number', 'Default Indian GST percentage'),
('non_gst_enabled', 'true', 'boolean', 'Allow Non-GST bills of supply when applicable'),
('cgst_sgst_split', 'true', 'boolean', 'Split intra-state GST equally into CGST and SGST'),
('place_of_supply_state_code', '33', 'string', 'Default GST state code (Tamil Nadu = 33)'),
('place_of_supply_state_name', 'Tamil Nadu', 'string', 'Default GST state name'),
('financial_year', '2026-27', 'string', 'Active Indian financial year'),
('invoice_prefix', 'CC', 'string', 'Sequential invoice number prefix'),
('proforma_prefix', 'PI', 'string', 'Sequential proforma invoice prefix'),
('quotation_prefix', 'QT', 'string', 'Sequential quotation prefix'),
('receipt_prefix', 'RCP', 'string', 'Sequential payment receipt prefix'),
('renewal_reminder_days', '[60,30,15,7,3,1,0]', 'json', 'Days before expiry to generate renewal alerts'),
('vendor_auto_renew', 'false', 'boolean', 'Client payment must never auto-renew vendor services'),
('schema_version', '2.2.0', 'string', 'Current installed database schema version');

INSERT IGNORE INTO invoice_sequences (sequence_key, last_number) VALUES
('CC/2026-27', 0),
('PI/2026-27', 0),
('QT/2026-27', 0),
('RCP/2026-27', 0);

SET FOREIGN_KEY_CHECKS = 1;
