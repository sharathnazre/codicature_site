-- =============================================================================
-- Migration 003: Domain/Hosting, Email/Workspace, Cloud, Installments & System State
-- Safe & idempotent: uses CREATE TABLE IF NOT EXISTS / INSERT IGNORE only.
-- Never overwrites or deletes existing records.
-- =============================================================================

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
  schema_version VARCHAR(40) NOT NULL DEFAULT '2.1.0',
  installed_at DATETIME DEFAULT NULL,
  installed_by VARCHAR(120) DEFAULT '',
  php_version VARCHAR(40) DEFAULT '',
  mysql_version VARCHAR(80) DEFAULT '',
  default_currency CHAR(3) NOT NULL DEFAULT 'INR',
  timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Safe non-destructive default system settings (never overwrites administrator edits)
INSERT IGNORE INTO system_settings (setting_key, setting_value, value_type, description) VALUES
('app_name', 'codiCature', 'string', 'Public brand name'),
('app_tagline', 'Inspire Now', 'string', 'Brand tagline'),
('timezone', 'Asia/Kolkata', 'string', 'Default operational timezone'),
('default_currency', 'INR', 'string', 'Default billing and reporting currency'),
('gst_default_rate', '18', 'number', 'Default Indian GST percentage'),
('financial_year', '2026-27', 'string', 'Active Indian financial year'),
('invoice_prefix', 'CC', 'string', 'Sequential invoice number prefix'),
('renewal_reminder_days', '[60,30,15,7,3,1,0]', 'json', 'Days before expiry to generate renewal alerts'),
('vendor_auto_renew', 'false', 'boolean', 'Client payment must never auto-renew vendor services');

-- Safe non-destructive invoice sequence bootstrap
INSERT IGNORE INTO invoice_sequences (sequence_key, last_number) VALUES ('CC/2026-27', 0);

-- Track migration record
INSERT IGNORE INTO schema_migrations (filename) VALUES ('003_service_details_installments_and_system_settings.sql');
