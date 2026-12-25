# codiCature Enterprise Database ER Diagram

```mermaid
erDiagram
    users ||--o{ user_roles : has
    roles ||--o{ user_roles : assigned
    roles ||--o{ role_permissions : grants
    permissions ||--o{ role_permissions : mapped
    users ||--o{ user_sessions : authenticates
    users ||--o{ audit_logs : records

    pages ||--o{ page_sections : contains
    pages ||--o{ page_revisions : snapshots
    navigation_menus ||--o{ navigation_items : lists
    blog_categories ||--o{ blog_posts : groups

    clients ||--o{ client_contacts : has
    clients ||--o{ client_documents : stores
    clients ||--o{ subscriptions : holds
    clients ||--o{ amc_contracts : signs
    clients ||--o{ projects : commissions
    clients ||--o{ support_tickets : raises
    clients ||--o{ quotations : receives
    clients ||--o{ invoices : billed
    clients ||--o{ payments : pays

    vendors ||--o{ vendor_accounts : owns
    vendors ||--o{ products : supplies
    vendors ||--o{ subscriptions : fulfills
    vendors ||--o{ expenses : charges

    products ||--o{ subscriptions : instantiated
    subscriptions ||--o{ renewal_records : logs_cycles
    subscriptions ||--o{ invoices : billed_via
    subscriptions ||--o{ expenses : costs

    quotations ||--o{ quotation_items : lines
    invoices ||--o{ invoice_items : lines
    payments ||--o{ payment_allocations : splits
    invoices ||--o{ payment_allocations : settled_by
```

## Key Design Decisions

1. **Zero Hardcoded Credentials:** First Super Admin account is initialized atomically via `POST /api/auth.php?action=setup` using `password_hash()` (Argon2id/bcrypt) and locked permanently afterward.
2. **Independent Renewal Dates:** `subscriptions` tracks `vendor_renewal_date`, `expiry_date`, `client_billing_date`, `client_due_date`, and `amc_billing_date` separately so client payment collection happens cleanly before vendor renewal.
3. **Immutable Finalized Invoices:** Once `invoices.locked = 1`, historical client details, line items, and tax amounts remain frozen. Corrections use controlled Credit Notes or cancellations.
4. **Unlimited Installments:** `payments` + `payment_allocations` replace fixed installment columns and support partial, advance, and multi-invoice settlements transactionally.
5. **Private File Storage:** `client_documents.private_storage_path` and `backup_records.private_path` must resolve outside `public_html/` so sensitive PDFs and backups are never web-accessible without authentication.
6. **Secret Separation:** SMTP passwords and WhatsApp Cloud API tokens reside encrypted in `integration_settings.encrypted_secret` and are never returned to the frontend.
