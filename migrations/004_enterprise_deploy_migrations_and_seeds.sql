-- =============================================================================
-- Migration 004: In-App Notifications, Documents, Email Templates & Proforma
-- Safe & idempotent: uses CREATE TABLE IF NOT EXISTS / INSERT IGNORE only.
-- Never drops, truncates, deletes, or overwrites existing production records.
-- =============================================================================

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
  private_storage_path VARCHAR(255) NOT NULL, -- Stored strictly outside public_html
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

-- Seed default baseline email templates safely (non-destructive)
INSERT IGNORE INTO email_templates (template_key, name, subject, body_text, category, is_active) VALUES
('renewal_reminder_email', 'Service Renewal Reminder (Email)', 'Upcoming Renewal: {service_name} due on {expiry_date}', 'Hello {client_name},\n\nThis is a reminder that your service "{service_name}" is scheduled for renewal on {expiry_date} (Amount: {amount}).\n\nRegards,\ncodiCature Team', 'service_renewal', 1),
('invoice_overdue_email', 'Overdue Invoice Reminder (Email)', 'Payment Reminder: Invoice {invoice_number} ({amount})', 'Hello {client_name},\n\nInvoice {invoice_number} for {amount} is currently overdue (Due Date: {due_date}).\n\nRegards,\ncodiCature Billing', 'invoice_overdue', 1),
('payment_receipt_email', 'Payment Receipt Confirmation (Email)', 'Receipt Confirmed: {receipt_no} — Thank you', 'Hello {client_name},\n\nWe have recorded your payment of {amount} under receipt {receipt_no}.\n\nRegards,\ncodiCature Billing', 'payment_received', 1);
