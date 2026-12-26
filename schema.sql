-- =============================================================================
-- codiCature (codicature.com) — Hostinger MySQL / MariaDB Schema
-- Compatible with MySQL 8.0+ and MariaDB 10.6+ (Hostinger phpMyAdmin import)
-- Engine: InnoDB | Charset: utf8mb4_unicode_ci
-- =============================================================================

SET NAMES utf8mb4;
SET time_zone = '+05:30';
SET FOREIGN_KEY_CHECKS = 0;

-- 1. Users & Role-Based Privileges (first admin created via POST /api/auth.php?action=setup)
CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(80) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(140) NOT NULL,
  role ENUM('super_admin', 'manager', 'billing', 'support', 'viewer') NOT NULL DEFAULT 'viewer',
  permissions JSON NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Server-Verified Bearer Auth Tokens (stores SHA-256 hash only)
CREATE TABLE IF NOT EXISTS auth_tokens (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_auth_tokens_user (user_id),
  INDEX idx_auth_tokens_expiry (expires_at),
  CONSTRAINT fk_auth_tokens_user FOREIGN KEY (user_id)
    REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Clients Registry
CREATE TABLE IF NOT EXISTS clients (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  company_name VARCHAR(180) NOT NULL,
  contact_person VARCHAR(140) NOT NULL,
  email VARCHAR(190) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  gstin VARCHAR(20) DEFAULT '',
  billing_address TEXT NOT NULL,
  city VARCHAR(100) NOT NULL DEFAULT '',
  state_code CHAR(2) NOT NULL DEFAULT '33',
  state_name VARCHAR(80) NOT NULL DEFAULT 'Tamil Nadu',
  status ENUM('Active', 'Inactive', 'Onboarding') NOT NULL DEFAULT 'Active',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_clients_state (state_code),
  INDEX idx_clients_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Client Recurring Services (mapped to the 5 codiCature pillars)
CREATE TABLE IF NOT EXISTS client_services (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  client_id INT UNSIGNED NOT NULL,
  pillar ENUM(
    'Website & App Building',
    'Network Infrastructure',
    'Security & Cybersecurity Solutions',
    'AI & Automation Solutions',
    'Server Implementation'
  ) NOT NULL,
  service_name VARCHAR(180) NOT NULL,
  description TEXT,
  start_date DATE NOT NULL,
  expiry_date DATE NOT NULL,
  billing_cycle ENUM('Annual', 'Quarterly', 'Monthly') NOT NULL DEFAULT 'Annual',
  charge_inr DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  sac_code VARCHAR(10) NOT NULL DEFAULT '998314',
  auto_renew TINYINT(1) NOT NULL DEFAULT 1,
  status ENUM('Active', 'Expiring Soon', 'Overdue', 'Renewed') NOT NULL DEFAULT 'Active',
  last_renewed_at DATE DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_services_client (client_id),
  INDEX idx_services_expiry (expiry_date),
  INDEX idx_services_pillar (pillar),
  CONSTRAINT fk_services_client FOREIGN KEY (client_id)
    REFERENCES clients(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Quotations Queue (captures leads from Public Website Quote Form)
CREATE TABLE IF NOT EXISTS quotations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reference_no VARCHAR(40) NOT NULL UNIQUE,
  lead_name VARCHAR(140) NOT NULL,
  company_name VARCHAR(180) NOT NULL,
  email VARCHAR(190) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  state_code CHAR(2) NOT NULL DEFAULT '33',
  state_name VARCHAR(80) NOT NULL DEFAULT 'Tamil Nadu',
  service_category ENUM(
    'Website & App Building',
    'Network Infrastructure',
    'Security & Cybersecurity Solutions',
    'AI & Automation Solutions',
    'Server Implementation'
  ) NOT NULL,
  project_scope TEXT NOT NULL,
  estimated_budget DECIMAL(12, 2) DEFAULT NULL,
  status ENUM('New', 'Reviewed', 'Quoted', 'Accepted', 'Rejected') NOT NULL DEFAULT 'New',
  internal_notes TEXT,
  converted_client_id INT UNSIGNED DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_quotations_status (status),
  CONSTRAINT fk_quotations_client FOREIGN KEY (converted_client_id)
    REFERENCES clients(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. GST Tax Invoices
CREATE TABLE IF NOT EXISTS invoices (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  invoice_number VARCHAR(40) NOT NULL UNIQUE,
  client_id INT UNSIGNED DEFAULT NULL,
  client_name VARCHAR(180) NOT NULL,
  client_gstin VARCHAR(20) DEFAULT '',
  client_state_code CHAR(2) NOT NULL DEFAULT '33',
  client_state_name VARCHAR(80) NOT NULL DEFAULT 'Tamil Nadu',
  client_address TEXT NOT NULL,
  issue_date DATE NOT NULL,
  due_date DATE NOT NULL,
  tax_type ENUM('INTRA_STATE', 'INTER_STATE') NOT NULL DEFAULT 'INTRA_STATE',
  subtotal DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  cgst_rate DECIMAL(5, 2) NOT NULL DEFAULT 9.00,
  cgst_amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  sgst_rate DECIMAL(5, 2) NOT NULL DEFAULT 9.00,
  sgst_amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  igst_rate DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
  igst_amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  total_amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  status ENUM('Draft', 'Sent', 'Paid', 'Overdue') NOT NULL DEFAULT 'Draft',
  payment_reference VARCHAR(120) DEFAULT '',
  notes TEXT,
  paid_at DATETIME DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_invoices_status (status),
  INDEX idx_invoices_client (client_id),
  CONSTRAINT fk_invoices_client FOREIGN KEY (client_id)
    REFERENCES clients(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. GST Invoice Line Items
CREATE TABLE IF NOT EXISTS invoice_items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  invoice_id INT UNSIGNED NOT NULL,
  description VARCHAR(255) NOT NULL,
  sac_code VARCHAR(10) NOT NULL DEFAULT '998314',
  quantity DECIMAL(10, 2) NOT NULL DEFAULT 1.00,
  unit_price DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  INDEX idx_invoice_items_invoice (invoice_id),
  CONSTRAINT fk_invoice_items_invoice FOREIGN KEY (invoice_id)
    REFERENCES invoices(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Renewals & Notifications Logs
CREATE TABLE IF NOT EXISTS notification_logs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  service_id INT UNSIGNED DEFAULT NULL,
  client_id INT UNSIGNED DEFAULT NULL,
  channel ENUM('Email', 'WhatsApp', 'SMS', 'System') NOT NULL DEFAULT 'Email',
  recipient VARCHAR(190) NOT NULL,
  subject VARCHAR(200) NOT NULL,
  message TEXT NOT NULL,
  trigger_window VARCHAR(40) NOT NULL DEFAULT 'Manual',
  status ENUM('Logged', 'Sent', 'Failed') NOT NULL DEFAULT 'Sent',
  sent_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notifications_service (service_id),
  INDEX idx_notifications_client (client_id),
  CONSTRAINT fk_notifications_service FOREIGN KEY (service_id)
    REFERENCES client_services(id) ON DELETE SET NULL,
  CONSTRAINT fk_notifications_client FOREIGN KEY (client_id)
    REFERENCES clients(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Business Settings (GST seller details, bank info, alert windows)
CREATE TABLE IF NOT EXISTS business_settings (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  legal_name VARCHAR(180) NOT NULL,
  brand_name VARCHAR(100) NOT NULL DEFAULT 'codiCature',
  domain VARCHAR(120) NOT NULL DEFAULT 'codicature.com',
  email VARCHAR(190) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  gstin VARCHAR(20) NOT NULL DEFAULT '',
  state_code CHAR(2) NOT NULL DEFAULT '33',
  state_name VARCHAR(80) NOT NULL DEFAULT 'Tamil Nadu',
  address TEXT NOT NULL,
  branch TEXT,
  bank_name VARCHAR(180) DEFAULT '',
  account_no VARCHAR(60) DEFAULT '',
  ifsc VARCHAR(20) DEFAULT '',
  upi_id VARCHAR(120) DEFAULT '',
  default_gst_rate DECIMAL(5, 2) NOT NULL DEFAULT 18.00,
  invoice_prefix VARCHAR(20) NOT NULL DEFAULT 'CC',
  alert_windows VARCHAR(40) NOT NULL DEFAULT '30,15,7,1',
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO business_settings (
  id, legal_name, brand_name, domain, email, phone, gstin, state_code, state_name,
  address, branch, bank_name, account_no, ifsc, upi_id, default_gst_rate, invoice_prefix, alert_windows
) VALUES (
  1, 'codiCature Technologies', 'codiCature', 'codicature.com', 'hello@codicature.com', '+91 44 4812 9400',
  '33AAFCC0000A1Z5', '33', 'Tamil Nadu',
  'No. 42, OMR IT Corridor, Perungudi, Chennai, Tamil Nadu 600096',
  'Peelamedu Tech Park, Avinashi Road, Coimbatore 641004',
  'HDFC Bank Ltd — Perungudi Branch', '50200084912340', 'HDFC0001842', 'codicature@hdfcbank',
  18.00, 'CC', '30,15,7,1'
) ON DUPLICATE KEY UPDATE brand_name = VALUES(brand_name);

-- =============================================================================
-- Sample Seed Data (4 Indian Business Clients & Realistic Recurring Services)
-- Dates use CURDATE() offsets so alert banners immediately reflect 1/7/15/30-day windows.
-- =============================================================================

INSERT INTO clients (id, company_name, contact_person, email, phone, gstin, billing_address, city, state_code, state_name, status) VALUES
(1, 'Kovai Precision Fabrics Pvt Ltd', 'Arunachalam Sundaram', 'it@kovaiprecision.in', '+91 98422 41108', '33AAACK4821M1Z5', '142 Avinashi Road, Peelamedu', 'Coimbatore', '33', 'Tamil Nadu', 'Active'),
(2, 'Coromandel Freight Systems LLP', 'Meenakshi Iyer', 'ops@coromandelfreight.com', '+91 98401 77234', '33AABCC9102R1Z2', '28 Old Mahabalipuram Road, Perungudi', 'Chennai', '33', 'Tamil Nadu', 'Active'),
(3, 'Vaigai Multi-Specialty Hospitals', 'Dr. Karthik Natarajan', 'admin@vaigaihospitals.in', '+91 94430 65912', '33AADCV3389P1Z9', '94 Bypass Road, Arappalayam', 'Madurai', '33', 'Tamil Nadu', 'Active'),
(4, 'Deccan AgroTech Exports Ltd', 'Pradeep Kulkarni', 'infra@deccanagrotech.co.in', '+91 98450 31876', '29AABCD7741K1Z3', '19 Outer Ring Road, Bellandur', 'Bengaluru', '29', 'Karnataka', 'Active')
ON DUPLICATE KEY UPDATE company_name = VALUES(company_name);

INSERT INTO client_services (id, client_id, pillar, service_name, description, start_date, expiry_date, billing_cycle, charge_inr, sac_code, auto_renew, status) VALUES
(1, 1, 'Security & Cybersecurity Solutions', 'Managed Firewall & Endpoint Protection', 'FortiGate HA policy management, ransomware defense, and quarterly VAPT scans.', DATE_SUB(CURDATE(), INTERVAL 358 DAY), DATE_ADD(CURDATE(), INTERVAL 7 DAY), 'Annual', 145000.00, '998313', 1, 'Expiring Soon'),
(2, 1, 'AI & Automation Solutions', 'Loom Telemetry & ERP Alert Pipeline', 'Automated production anomaly reporting synced to plant manager WhatsApp desk.', DATE_SUB(CURDATE(), INTERVAL 180 DAY), DATE_ADD(CURDATE(), INTERVAL 185 DAY), 'Annual', 92000.00, '998314', 1, 'Active'),
(3, 2, 'Network Infrastructure', 'Multi-Branch SD-WAN & Fiber Core AMC', 'Structured cabling maintenance, dual-ISP failover routing, and 3-warehouse VLANs.', DATE_SUB(CURDATE(), INTERVAL 364 DAY), DATE_ADD(CURDATE(), INTERVAL 1 DAY), 'Annual', 180000.00, '998316', 1, 'Expiring Soon'),
(4, 2, 'Website & App Building', 'Fleet Tracking Customer Portal Hosting', 'React/Node portal SLA, SSL lifecycle, automated backups, and API uptime monitoring.', DATE_SUB(CURDATE(), INTERVAL 350 DAY), DATE_ADD(CURDATE(), INTERVAL 15 DAY), 'Annual', 68000.00, '998315', 1, 'Expiring Soon'),
(5, 3, 'Server Implementation', 'PACS On-Prem Linux Cluster & DR Backup', 'Dual-node RAID-10 storage server management with encrypted off-site nightly snapshots.', DATE_SUB(CURDATE(), INTERVAL 370 DAY), DATE_SUB(CURDATE(), INTERVAL 5 DAY), 'Annual', 210000.00, '998315', 1, 'Overdue'),
(6, 3, 'Security & Cybersecurity Solutions', 'Hospital VLAN & Zero-Trust Wi-Fi Audit', 'Patient/staff SSID isolation, medical IoT firewalling, and compliance reporting.', DATE_SUB(CURDATE(), INTERVAL 338 DAY), DATE_ADD(CURDATE(), INTERVAL 27 DAY), 'Annual', 85000.00, '998313', 1, 'Expiring Soon'),
(7, 4, 'Website & App Building', 'B2B Export Catalogue & Buyer Portal', 'Multilingual product storefront, inquiry routing, and CDN edge security.', DATE_SUB(CURDATE(), INTERVAL 120 DAY), DATE_ADD(CURDATE(), INTERVAL 245 DAY), 'Annual', 115000.00, '998314', 1, 'Active'),
(8, 4, 'Server Implementation', 'Cloud ERP Database Hardening (Quarterly)', 'Automated PostgreSQL/MySQL tuning, backup drill verification, and patch cycles.', DATE_SUB(CURDATE(), INTERVAL 76 DAY), DATE_ADD(CURDATE(), INTERVAL 14 DAY), 'Quarterly', 36000.00, '998315', 1, 'Expiring Soon')
ON DUPLICATE KEY UPDATE service_name = VALUES(service_name);

INSERT INTO quotations (id, reference_no, lead_name, company_name, email, phone, state_code, state_name, service_category, project_scope, estimated_budget, status, internal_notes) VALUES
(1, 'QT-2026-101', 'Senthil Murugan', 'Tiruppur KnitWorks Exports', 'senthil@tiruppurknitworks.in', '+91 98431 20944', '33', 'Tamil Nadu', 'Network Infrastructure', 'Need structured Cat6A cabling, managed PoE switches, and enterprise Wi-Fi 6 across 3 stitching floors (approx. 180 endpoints).', 420000.00, 'Quoted', 'Site survey scheduled for Coimbatore/Tiruppur corridor.'),
(2, 'QT-2026-102', 'Nithya Ramaswamy', 'Cauvery Diagnostics Hub', 'nithya@cauverydiag.in', '+91 97909 54321', '33', 'Tamil Nadu', 'AI & Automation Solutions', 'Automate lab report PDF dispatch over WhatsApp Business API and build daily billing reconciliation summary.', 165000.00, 'New', 'Awaiting sample report format from client.'),
(3, 'QT-2026-103', 'Vikramaditya Rao', 'Vijaya Cold Chain Logistics', 'vikram@vijayacoldchain.com', '+91 98480 88211', '37', 'Andhra Pradesh', 'Security & Cybersecurity Solutions', 'External penetration testing, Microsoft 365 hardening, and branch firewall rollout for 4 depots.', 280000.00, 'Reviewed', 'Inter-state billing (IGST 18%) applies.')
ON DUPLICATE KEY UPDATE company_name = VALUES(company_name);

INSERT INTO invoices (id, invoice_number, client_id, client_name, client_gstin, client_state_code, client_state_name, client_address, issue_date, due_date, tax_type, subtotal, cgst_rate, cgst_amount, sgst_rate, sgst_amount, igst_rate, igst_amount, total_amount, status, payment_reference, notes, paid_at) VALUES
(1, 'CC/2026-27/001', 1, 'Kovai Precision Fabrics Pvt Ltd', '33AAACK4821M1Z5', '33', 'Tamil Nadu', '142 Avinashi Road, Peelamedu, Coimbatore', DATE_SUB(CURDATE(), INTERVAL 42 DAY), DATE_SUB(CURDATE(), INTERVAL 27 DAY), 'INTRA_STATE', 92000.00, 9.00, 8280.00, 9.00, 8280.00, 0.00, 0.00, 108560.00, 'Paid', 'NEFT-UTR-4120987654', 'Thank you for partnering with codiCature.', DATE_SUB(NOW(), INTERVAL 30 DAY)),
(2, 'CC/2026-27/002', 4, 'Deccan AgroTech Exports Ltd', '29AABCD7741K1Z3', '29', 'Karnataka', '19 Outer Ring Road, Bellandur, Bengaluru', DATE_SUB(CURDATE(), INTERVAL 20 DAY), DATE_SUB(CURDATE(), INTERVAL 5 DAY), 'INTER_STATE', 115000.00, 0.00, 0.00, 0.00, 0.00, 18.00, 20700.00, 135700.00, 'Paid', 'RTGS-UTR-8812034419', 'Inter-state supply taxable under IGST 18%.', DATE_SUB(NOW(), INTERVAL 8 DAY)),
(3, 'CC/2026-27/003', 3, 'Vaigai Multi-Specialty Hospitals', '33AADCV3389P1Z9', '33', 'Tamil Nadu', '94 Bypass Road, Arappalayam, Madurai', DATE_SUB(CURDATE(), INTERVAL 10 DAY), DATE_ADD(CURDATE(), INTERVAL 5 DAY), 'INTRA_STATE', 210000.00, 9.00, 18900.00, 9.00, 18900.00, 0.00, 0.00, 247800.00, 'Sent', '', 'PACS Cluster & DR Backup Annual Renewal', NULL)
ON DUPLICATE KEY UPDATE invoice_number = VALUES(invoice_number);

INSERT INTO invoice_items (invoice_id, description, sac_code, quantity, unit_price, amount) VALUES
(1, 'Loom Telemetry & ERP Alert Pipeline (Annual)', '998314', 1.00, 92000.00, 92000.00),
(2, 'B2B Export Catalogue & Buyer Portal (Annual SLA)', '998314', 1.00, 115000.00, 115000.00),
(3, 'PACS On-Prem Linux Cluster & DR Backup (Annual AMC)', '998315', 1.00, 210000.00, 210000.00);

INSERT INTO notification_logs (service_id, client_id, channel, recipient, subject, message, trigger_window, status) VALUES
(3, 2, 'WhatsApp', '+91 98401 77234', 'Renewal Due Tomorrow — SD-WAN & Fiber Core AMC', 'Hi Meenakshi, your codiCature Multi-Branch SD-WAN & Fiber Core AMC (₹1,80,000 + GST) expires in 1 day. Please confirm renewal PO to avoid SLA interruption.', '1 Day', 'Sent'),
(5, 3, 'Email', 'admin@vaigaihospitals.in', 'Overdue Renewal Notice — PACS Cluster & DR Backup', 'Dear Dr. Karthik, the annual maintenance contract for your PACS Linux Cluster expired 5 days ago. Kindly process invoice CC/2026-27/003 to keep off-site DR active.', 'Overdue', 'Sent'),
(1, 1, 'Email', 'it@kovaiprecision.in', '7-Day Renewal Reminder — Managed Firewall & Endpoint Protection', 'Hi Arunachalam, your Managed Firewall & Endpoint Protection license renews in 7 days. Reply to confirm renewal terms.', '7 Days', 'Sent');

SET FOREIGN_KEY_CHECKS = 1;
