<?php
declare(strict_types=1);

/**
 * Internal Non-Destructive Bootstrap & Seed Helper (/api/bootstrap_helper.php)
 * Direct HTTP access is blocked by /api/.htaccess.
 *
 * Initializes all required tables registry, roles, permissions, navigation menus,
 * GST & non-GST billing settings, invoice sequences, notification rules, email/WhatsApp
 * templates, and CMS defaults using INSERT IGNORE / ON DUPLICATE KEY safety.
 * NEVER overwrites existing administrator edits or client records.
 */

const CODICATURE_SCHEMA_VERSION = '2.2.0';

/**
 * Canonical list of required production tables across all application modules.
 *
 * @return string[]
 */
function getRequiredTablesList(): array
{
    return [
        'users', 'roles', 'permissions', 'user_roles', 'role_permissions',
        'user_sessions', 'audit_logs',
        'theme_settings', 'pages', 'page_sections', 'page_revisions',
        'navigation_menus', 'navigation_items', 'media_library',
        'services', 'solutions', 'technologies', 'portfolio_projects',
        'blog_categories', 'blog_posts', 'enquiries',
        'clients', 'client_contacts', 'client_documents', 'documents',
        'vendors', 'vendor_accounts', 'products', 'subscriptions',
        'renewal_records', 'amc_contracts', 'projects', 'support_tickets',
        'domain_hosting_records', 'email_workspace_accounts', 'cloud_service_accounts',
        'invoice_sequences', 'bank_accounts', 'invoice_templates',
        'quotations', 'quotation_items', 'invoices', 'invoice_items',
        'proforma_invoices', 'payments', 'payment_allocations',
        'payment_installments', 'expenses',
        'notification_rules', 'notification_templates', 'notification_logs',
        'notifications', 'email_templates', 'integration_settings',
        'company_settings', 'system_settings', 'system_install_state',
        'import_jobs', 'backup_records', 'workspace_store', 'seo_redirects',
        'schema_migrations',
    ];
}

/**
 * Seed baseline application data non-destructively (idempotent).
 *
 * @return array<string,int>
 */
function seedApplicationDefaults(PDO $pdo, array $config, string $actor = 'installer'): array
{
    $counts = [];

    // 1. Roles (7 enterprise RBAC roles)
    $roles = [
        ['super_admin', 'Super Administrator', 'Full access to website, CRM, finance, RBAC, and system tools.', 1],
        ['administrator', 'Administrator', 'Full operational management across CMS, CRM, and finance.', 1],
        ['finance_manager', 'Finance Manager', 'Quotations, invoices, payments, expenses, renewals, and reports.', 1],
        ['content_manager', 'Website Content Manager', 'Pages, Page Builder, services, blog, portfolio, media, nav, and theme.', 1],
        ['crm_manager', 'Sales & CRM Manager', 'Clients, enquiries, quotations, subscriptions, renewals, and projects.', 1],
        ['tech_support', 'Technical Support', 'Projects, tickets, AMCs, subscriptions, and renewals.', 1],
        ['auditor', 'Read-Only Auditor', 'Read-only access to reports, finance records, and audit logs.', 1],
    ];
    $rStmt = $pdo->prepare(
        'INSERT IGNORE INTO roles (id, name, description, is_system) VALUES (:id, :name, :desc, :sys)'
    );
    foreach ($roles as [$id, $name, $desc, $sys]) {
        $rStmt->execute([':id' => $id, ':name' => $name, ':desc' => $desc, ':sys' => $sys]);
    }
    $counts['roles'] = count($roles);

    // 2. Permissions & Role-Permission mappings
    $modules = [
        'dashboard', 'cms', 'pages', 'media', 'services', 'portfolio', 'blog',
        'enquiries', 'clients', 'vendors', 'subscriptions', 'renewals', 'amc',
        'projects', 'tickets', 'quotations', 'invoices', 'payments', 'expenses',
        'reports', 'notifications', 'integrations', 'users', 'settings', 'audit', 'backups', 'diagnostics',
    ];
    $pStmt = $pdo->prepare(
        'INSERT IGNORE INTO permissions (id, module_key, action_key, description) VALUES (:id, :mod, :act, :desc)'
    );
    $allPermIds = [];
    foreach ($modules as $mod) {
        foreach (['read', 'write', 'delete'] as $act) {
            $pid = "{$mod}.{$act}";
            $allPermIds[] = $pid;
            $pStmt->execute([
                ':id'   => $pid,
                ':mod'  => $mod,
                ':act'  => $act,
                ':desc' => ucfirst($act) . ' access to ' . $mod,
            ]);
        }
    }
    $rolePermMap = [
        'super_admin'     => $allPermIds,
        'administrator'   => array_values(array_filter($allPermIds, fn($p) => !str_starts_with($p, 'users.delete'))),
        'finance_manager' => array_values(array_filter($allPermIds, fn($p) => preg_match('/^(dashboard|clients|quotations|invoices|payments|expenses|renewals|reports|notifications)\./', $p) === 1)),
        'content_manager' => array_values(array_filter($allPermIds, fn($p) => preg_match('/^(dashboard|cms|pages|media|services|portfolio|blog|enquiries)\./', $p) === 1)),
        'crm_manager'     => array_values(array_filter($allPermIds, fn($p) => preg_match('/^(dashboard|clients|enquiries|quotations|subscriptions|renewals|projects|vendors)\./', $p) === 1)),
        'tech_support'    => array_values(array_filter($allPermIds, fn($p) => preg_match('/^(dashboard|projects|tickets|amc|subscriptions|renewals)\./', $p) === 1)),
        'auditor'         => array_values(array_filter($allPermIds, fn($p) => str_ends_with($p, '.read'))),
    ];
    $rpStmt = $pdo->prepare('INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (:r, :p)');
    foreach ($rolePermMap as $roleId => $perms) {
        foreach ($perms as $pid) {
            $rpStmt->execute([':r' => $roleId, ':p' => $pid]);
        }
    }
    $counts['permissions'] = count($allPermIds);

    // 3. System Settings (timezone, currency, GST / non-GST, numbering, email & WhatsApp defaults)
    $tz = (string)($config['timezone'] ?? 'Asia/Kolkata');
    $curr = (string)($config['default_currency'] ?? 'INR');
    $fyMonth = (int)date('n');
    $fyStart = $fyMonth >= 4 ? (int)date('Y') : ((int)date('Y') - 1);
    $fyLabel = $fyStart . '-' . substr((string)($fyStart + 1), -2);
    $smtpReady = !empty($config['smtp']['enabled']) && !empty($config['smtp']['host']) && !empty($config['smtp']['user']) && !empty($config['smtp']['pass']);
    $waReady = !empty($config['whatsapp']['enabled']) && !empty($config['whatsapp']['has_valid_creds']);

    $settings = [
        ['app_name', 'codiCature', 'string', 'Public brand name'],
        ['app_tagline', 'Inspire Now', 'string', 'Brand tagline'],
        ['timezone', $tz, 'string', 'Default operational timezone'],
        ['default_currency', $curr, 'string', 'Default billing and reporting currency'],
        ['gst_enabled', 'true', 'boolean', 'Enable Indian GST invoicing'],
        ['gst_default_rate', '18', 'number', 'Default Indian GST percentage'],
        ['non_gst_enabled', 'true', 'boolean', 'Allow Non-GST bills of supply when applicable'],
        ['cgst_sgst_split', 'true', 'boolean', 'Split intra-state GST equally into CGST and SGST'],
        ['place_of_supply_state_code', '33', 'string', 'Default GST state code (Tamil Nadu = 33)'],
        ['place_of_supply_state_name', 'Tamil Nadu', 'string', 'Default GST state name'],
        ['financial_year', $fyLabel, 'string', 'Active Indian financial year'],
        ['invoice_prefix', 'CC', 'string', 'Sequential GST invoice number prefix'],
        ['proforma_prefix', 'PI', 'string', 'Sequential proforma invoice prefix'],
        ['quotation_prefix', 'QT', 'string', 'Sequential quotation prefix'],
        ['receipt_prefix', 'RCP', 'string', 'Sequential payment receipt prefix'],
        ['renewal_reminder_days', '[60,30,15,7,3,1,0]', 'json', 'Days before expiry to generate renewal alerts'],
        ['vendor_auto_renew', 'false', 'boolean', 'Client payment must never auto-renew vendor services'],
        ['email_notifications_enabled', $smtpReady ? 'true' : 'false', 'boolean', 'Allow outbound email notifications via SMTP'],
        ['email_sender_name', (string)($config['smtp']['from_name'] ?? 'codiCature'), 'string', 'Default outbound email sender name'],
        ['email_sender_email', (string)($config['smtp']['from_email'] ?? ''), 'string', 'Default outbound email sender address'],
        ['whatsapp_api_enabled', $waReady ? 'true' : 'false', 'boolean', 'Disabled until valid Meta WhatsApp Cloud API credentials are set'],
        ['install_locked', 'true', 'boolean', 'Blocks repeated installation runs'],
        ['schema_version', CODICATURE_SCHEMA_VERSION, 'string', 'Current installed database schema version'],
    ];
    $sStmt = $pdo->prepare(
        'INSERT IGNORE INTO system_settings (setting_key, setting_value, value_type, description, updated_by)
         VALUES (:k, :v, :t, :d, :by)'
    );
    foreach ($settings as [$k, $v, $t, $d]) {
        $sStmt->execute([':k' => $k, ':v' => $v, ':t' => $t, ':d' => $d, ':by' => $actor]);
    }
    $counts['system_settings'] = count($settings);

    // 4. Invoice & document numbering sequences (never overwrites existing counters)
    $seqKeys = ["CC/{$fyLabel}", "PI/{$fyLabel}", "QT/{$fyLabel}", "RCP/{$fyLabel}", 'CC/2026-27'];
    $seqStmt = $pdo->prepare('INSERT IGNORE INTO invoice_sequences (sequence_key, last_number) VALUES (:k, 0)');
    foreach ($seqKeys as $sk) {
        $seqStmt->execute([':k' => $sk]);
    }
    $counts['invoice_sequences'] = count($seqKeys);

    // 5. Navigation menus
    $menus = [
        ['header', 'Primary Header Navigation'],
        ['footer_services', 'Footer Services Column'],
        ['footer_company', 'Footer Company Column'],
        ['footer_resources', 'Footer Resources Column'],
        ['footer_legal', 'Footer Legal Links'],
    ];
    $mStmt = $pdo->prepare('INSERT IGNORE INTO navigation_menus (location, label) VALUES (:loc, :lbl)');
    foreach ($menus as [$loc, $lbl]) {
        $mStmt->execute([':loc' => $loc, ':lbl' => $lbl]);
    }
    $counts['navigation_menus'] = count($menus);

    // 6. Notification rules
    $rules = [
        ['renewal_internal', 'Internal Renewal Alert', 'service_renewal', 'internal', '["in_app","email"]', '[60,30,15,7,3,1,0]', 2, 1],
        ['renewal_client', 'Client Renewal Reminder', 'service_renewal', 'client', '["email"]', '[30,15,7,1]', 5, 0],
        ['invoice_overdue', 'Overdue Invoice Alert', 'invoice_overdue', 'internal', '["in_app","email"]', '[0]', 3, 1],
        ['vendor_due', 'Vendor Payment Due Alert', 'vendor_renewal', 'internal', '["in_app","email"]', '[15,7,3,1,0]', 2, 1],
    ];
    $nrStmt = $pdo->prepare(
        'INSERT IGNORE INTO notification_rules (id, name, event_type, audience, channels_json, days_before_json, overdue_repeat_days, is_enabled)
         VALUES (:id, :name, :ev, :aud, :ch, :db, :ov, :en)'
    );
    foreach ($rules as [$id, $name, $ev, $aud, $ch, $db, $ov, $en]) {
        $nrStmt->execute([':id' => $id, ':name' => $name, ':ev' => $ev, ':aud' => $aud, ':ch' => $ch, ':db' => $db, ':ov' => $ov, ':en' => $en]);
    }
    $counts['notification_rules'] = count($rules);

    // 7. Notification & Email Templates (non-destructive)
    $templates = [
        [
            'renewal_reminder_email',
            'Service Renewal Reminder (Email)',
            'email',
            'service_renewal',
            'Upcoming Renewal: {service_name} due on {expiry_date}',
            "Hello {client_name},\n\nThis is a reminder that your service \"{service_name}\" is scheduled for renewal on {expiry_date} (Amount: {amount}).\n\nPlease contact codiCature to confirm renewal.\n\nRegards,\ncodiCature Team",
            '',
        ],
        [
            'invoice_overdue_email',
            'Overdue Invoice Reminder (Email)',
            'email',
            'invoice_overdue',
            'Payment Reminder: Invoice {invoice_number} ({amount})',
            "Hello {client_name},\n\nInvoice {invoice_number} for {amount} is currently overdue (Due Date: {due_date}). Kindly share your payment confirmation once processed.\n\nRegards,\ncodiCature Billing",
            '',
        ],
        [
            'payment_receipt_email',
            'Payment Receipt Confirmation (Email)',
            'email',
            'payment_received',
            'Receipt Confirmed: {receipt_no} — Thank you',
            "Hello {client_name},\n\nWe have recorded your payment of {amount} under receipt {receipt_no}. Thank you for partnering with codiCature.\n\nRegards,\ncodiCature Billing",
            '',
        ],
        [
            'renewal_reminder_wa',
            'Service Renewal Reminder (WhatsApp)',
            'whatsapp',
            'service_renewal',
            '',
            'Hello {client_name}, reminder from codiCature: {service_name} is due for renewal on {expiry_date} ({amount}). Reply to confirm.',
            'codicature_renewal_reminder',
        ],
    ];
    $ntStmt = $pdo->prepare(
        'INSERT IGNORE INTO notification_templates (id, name, channel, event_type, subject, body, approved_template_name)
         VALUES (:id, :name, :ch, :ev, :subj, :body, :tpl)'
    );
    $etAvailable = dbTableExists($pdo, 'email_templates');
    $etStmt = $etAvailable
        ? $pdo->prepare(
            'INSERT IGNORE INTO email_templates (template_key, name, subject, body_text, category, is_active)
             VALUES (:k, :name, :subj, :body, :cat, 1)'
        )
        : null;

    foreach ($templates as [$id, $name, $ch, $ev, $subj, $body, $waTpl]) {
        $ntStmt->execute([':id' => $id, ':name' => $name, ':ch' => $ch, ':ev' => $ev, ':subj' => $subj, ':body' => $body, ':tpl' => $waTpl]);
        if ($ch === 'email' && $etStmt !== null) {
            $etStmt->execute([':k' => $id, ':name' => $name, ':subj' => $subj, ':body' => $body, ':cat' => $ev]);
        }
    }
    $counts['notification_templates'] = count($templates);

    // 8. Default blog categories (only if missing)
    $catStmt = $pdo->prepare('INSERT IGNORE INTO blog_categories (name, slug) VALUES (:n, :s)');
    foreach ([['Cybersecurity', 'cybersecurity'], ['Cloud & Servers', 'cloud-servers'], ['Software Engineering', 'software-engineering'], ['AI & Automation', 'ai-automation']] as [$cn, $cs]) {
        $catStmt->execute([':n' => $cn, ':s' => $cs]);
    }
    $counts['blog_categories'] = 4;

    // 9. Default navigation items (only when empty so admin edits are never overwritten)
    $navCount = dbTableExists($pdo, 'navigation_items')
        ? (int)$pdo->query('SELECT COUNT(*) FROM navigation_items')->fetchColumn()
        : 0;
    if (dbTableExists($pdo, 'navigation_items') && $navCount === 0) {
        $menuIds = [];
        $rows = $pdo->query('SELECT id, location FROM navigation_menus')->fetchAll();
        foreach ($rows as $row) {
            $menuIds[(string)$row['location']] = (int)$row['id'];
        }
        $niStmt = $pdo->prepare(
            'INSERT INTO navigation_items (menu_id, parent_id, label, path, description, sort_order, is_visible)
             VALUES (:mid, NULL, :lbl, :path, :desc, :sort, 1)'
        );
        $headerItems = [
            ['Home', '/', 'Overview & capabilities', 1],
            ['Services', '/services', 'Software, Cloud & Security', 2],
            ['Solutions', '/solutions', 'Enterprise IT solutions', 3],
            ['Portfolio', '/portfolio', 'Selected client work', 4],
            ['Insights', '/blog', 'Engineering & security notes', 5],
            ['About', '/about', 'About codiCature', 6],
            ['Contact', '/contact', 'Start a conversation', 7],
        ];
        if (!empty($menuIds['header'])) {
            foreach ($headerItems as [$lbl, $path, $desc, $sort]) {
                $niStmt->execute([':mid' => $menuIds['header'], ':lbl' => $lbl, ':path' => $path, ':desc' => $desc, ':sort' => $sort]);
            }
        }
        if (!empty($menuIds['footer_services'])) {
            foreach ([
                ['Custom Software', '/services', 'Web & enterprise apps', 1],
                ['Cloud & Hosting', '/services', 'Managed infrastructure', 2],
                ['Cybersecurity', '/services', 'Hardening & monitoring', 3],
            ] as [$lbl, $path, $desc, $sort]) {
                $niStmt->execute([':mid' => $menuIds['footer_services'], ':lbl' => $lbl, ':path' => $path, ':desc' => $desc, ':sort' => $sort]);
            }
        }
        if (!empty($menuIds['footer_company'])) {
            foreach ([
                ['About Us', '/about', '', 1],
                ['Portfolio', '/portfolio', '', 2],
                ['Contact', '/contact', '', 3],
            ] as [$lbl, $path, $desc, $sort]) {
                $niStmt->execute([':mid' => $menuIds['footer_company'], ':lbl' => $lbl, ':path' => $path, ':desc' => $desc, ':sort' => $sort]);
            }
        }
        if (!empty($menuIds['footer_resources'])) {
            foreach ([
                ['Solutions', '/solutions', '', 1],
                ['Blog & Insights', '/blog', '', 2],
            ] as [$lbl, $path, $desc, $sort]) {
                $niStmt->execute([':mid' => $menuIds['footer_resources'], ':lbl' => $lbl, ':path' => $path, ':desc' => $desc, ':sort' => $sort]);
            }
        }
        $navCount = (int)$pdo->query('SELECT COUNT(*) FROM navigation_items')->fetchColumn();
    }
    $counts['navigation_items'] = $navCount;

    // 10. Default CMS pages (only when empty)
    $pagesCount = dbTableExists($pdo, 'pages')
        ? (int)$pdo->query('SELECT COUNT(*) FROM pages')->fetchColumn()
        : 0;
    if (dbTableExists($pdo, 'pages') && $pagesCount === 0) {
        $pgStmt = $pdo->prepare(
            'INSERT IGNORE INTO pages (slug, title, template, status, seo_json)
             VALUES (:slug, :title, :tpl, "published", :seo)'
        );
        $defaultPages = [
            ['home', 'Home', 'home', 'codiCature — Inspire Now'],
            ['about', 'About codiCature', 'editorial', 'About — codiCature'],
            ['services', 'Services', 'catalog', 'Services — codiCature'],
            ['solutions', 'Solutions', 'catalog', 'Solutions — codiCature'],
            ['portfolio', 'Portfolio', 'portfolio', 'Portfolio — codiCature'],
            ['blog', 'Insights & Blog', 'blog', 'Blog — codiCature'],
            ['contact', 'Contact', 'contact', 'Contact — codiCature'],
        ];
        foreach ($defaultPages as [$slug, $title, $tpl, $seoTitle]) {
            $pgStmt->execute([
                ':slug'  => $slug,
                ':title' => $title,
                ':tpl'   => $tpl,
                ':seo'   => json_encode(['title' => $seoTitle, 'description' => 'codiCature enterprise software, cloud, and cybersecurity services.'], JSON_UNESCAPED_UNICODE),
            ]);
        }
        $pagesCount = (int)$pdo->query('SELECT COUNT(*) FROM pages')->fetchColumn();
    }
    $counts['pages'] = $pagesCount;

    // 11. Default invoice templates (only when empty)
    $invTplCount = dbTableExists($pdo, 'invoice_templates')
        ? (int)$pdo->query('SELECT COUNT(*) FROM invoice_templates')->fetchColumn()
        : 0;
    if (dbTableExists($pdo, 'invoice_templates') && $invTplCount === 0) {
        $itStmt = $pdo->prepare(
            'INSERT INTO invoice_templates (name, heading, accent_color, config_json)
             VALUES (:name, :heading, :color, :cfg)'
        );
        $itStmt->execute([
            ':name'    => 'Default GST Tax Invoice',
            ':heading' => 'TAX INVOICE',
            ':color'   => '#123B5D',
            ':cfg'     => json_encode([
                'isGst'            => true,
                'showHsnSac'       => true,
                'showBankDetails'  => true,
                'showTerms'        => true,
                'defaultRate'      => 18,
                'cgstSgstSplit'    => true,
                'stateCode'        => '33',
                'stateName'        => 'Tamil Nadu',
                'currency'         => $curr,
            ], JSON_UNESCAPED_UNICODE),
        ]);
        $itStmt->execute([
            ':name'    => 'Non-GST Bill of Supply',
            ':heading' => 'BILL OF SUPPLY',
            ':color'   => '#007AFF',
            ':cfg'     => json_encode([
                'isGst'            => false,
                'showHsnSac'       => false,
                'showBankDetails'  => true,
                'showTerms'        => true,
                'defaultRate'      => 0,
                'cgstSgstSplit'    => false,
                'currency'         => $curr,
            ], JSON_UNESCAPED_UNICODE),
        ]);
        $invTplCount = (int)$pdo->query('SELECT COUNT(*) FROM invoice_templates')->fetchColumn();
    }
    $counts['invoice_templates'] = $invTplCount;

    // 12. Fallback company_settings & theme_settings (only when id=1 is absent)
    if (dbTableExists($pdo, 'company_settings')) {
        $csExists = (int)$pdo->query('SELECT COUNT(*) FROM company_settings WHERE id = 1')->fetchColumn() > 0;
        if (!$csExists) {
            $companyCfg = [
                'brandName' => (string)($config['app_name'] ?? 'codiCature'),
                'tagline'   => 'Inspire Now',
                'website'   => (string)($config['app_url'] ?? 'https://codicature.com'),
                'email'     => (string)($config['smtp']['from_email'] ?? 'info@codicature.com'),
                'currency'  => $curr,
                'timezone'  => $tz,
                'stateCode' => '33',
                'stateName' => 'Tamil Nadu',
            ];
            $pdo->prepare('INSERT IGNORE INTO company_settings (id, config_json) VALUES (1, :j)')
                ->execute([':j' => json_encode($companyCfg, JSON_UNESCAPED_UNICODE)]);
        }
    }
    if (dbTableExists($pdo, 'theme_settings')) {
        $tsExists = (int)$pdo->query('SELECT COUNT(*) FROM theme_settings WHERE id = 1')->fetchColumn() > 0;
        if (!$tsExists) {
            $themeCfg = [
                'primaryBg'          => '#FFFFFF',
                'secondaryBg'        => '#F5F5F7',
                'primaryText'        => '#1D1D1F',
                'brandNavy'          => '#123B5D',
                'brandYellow'        => '#F5C451',
                'electricBlue'       => '#007AFF',
                'vibrantPurple'      => '#6E56CF',
                'freshGreen'         => '#10B981',
                'borderRadiusPx'     => 16,
                'fontFamily'         => 'Manrope',
                'animationIntensity' => 'subtle',
            ];
            $pdo->prepare('INSERT IGNORE INTO theme_settings (id, tokens_json) VALUES (1, :j)')
                ->execute([':j' => json_encode($themeCfg, JSON_UNESCAPED_UNICODE)]);
        }
    }

    return $counts;
}
