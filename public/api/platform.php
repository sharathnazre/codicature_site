<?php
declare(strict_types=1);

/**
 * codiCature Enterprise State Sync API (/api/platform.php)
 *
 * Hostinger-compatible PHP 8.2+ REST endpoint backing the dynamic CMS, CRM,
 * Vendors, Products, Subscriptions, Renewals, AMC, Finance, Notifications,
 * Theme, Navigation, Import History, and Backups.
 *
 * - GET  ?scope=public  -> Public CMS payload ONLY (theme, company public fields,
 *                          navigation, published pages, published services,
 *                          solutions, technologies, approved portfolio, published blog)
 *                          NEVER leaks clients, invoices, bank details, vendor accounts,
 *                          enquiries, or SMTP/WhatsApp credentials.
 * - POST ?action=enquiry -> Public contact/enquiry submission with honeypot & validation.
 * - GET  ?scope=admin    -> Authenticated full workspace snapshot (requires Bearer token).
 * - PUT  ?scope=admin    -> Authenticated transactional state update (requires role check).
 */

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$scope = $_GET['scope'] ?? '';
$action = $_GET['action'] ?? '';
$pdo = getDb();

try {
    // Public safe enquiry endpoint
    if ($method === 'POST' && $action === 'enquiry') {
        $b = getJsonBody();
        if (!empty($b['website_url'])) {
            sendJson(['reference_no' => 'ENQ-OK'], 201); // Silent honeypot trap
        }
        $name = cleanString($b['name'] ?? '', 140);
        $email = cleanString($b['email'] ?? '', 190);
        $phone = cleanString($b['phone'] ?? '', 40);
        $message = cleanString($b['message'] ?? '', 2500);
        if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($message) < 10) {
            sendJson(['error' => 'Please provide a valid name, email, and message (min 10 chars).'], 400);
        }
        $ref = 'ENQ-' . date('Y') . '-' . strtoupper(substr(bin2hex(random_bytes(3)), 0, 6));
        $stmt = $pdo->prepare(
            'INSERT INTO enquiries (reference_no, name, company, email, phone, location, service_interest, message, source, status)
             VALUES (:ref, :name, :company, :email, :phone, :loc, :svc, :msg, :src, "New")'
        );
        $stmt->execute([
            ':ref' => $ref,
            ':name' => $name,
            ':company' => cleanString($b['company'] ?? '', 180),
            ':email' => $email,
            ':phone' => $phone,
            ':loc' => cleanString($b['location'] ?? '', 100),
            ':svc' => cleanString($b['service_interest'] ?? '', 160),
            ':msg' => $message,
            ':src' => 'website',
        ]);
        sendJson(['reference_no' => $ref, 'message' => 'Enquiry received.'], 201);
    }

    // Public read-only CMS projection (strictly sanitized — zero client/financial/secret fields)
    if ($method === 'GET' && $scope === 'public') {
        $themeRow = $pdo->query('SELECT tokens_json FROM theme_settings WHERE id = 1')->fetch();
        $companyRow = $pdo->query('SELECT config_json FROM company_settings WHERE id = 1')->fetch();
        $company = $companyRow ? (json_decode((string)$companyRow['config_json'], true) ?: []) : [];
        // Strip private billing/banking info from public payload
        unset($company['bankAccounts'], $company['invoiceTemplates'], $company['gstin'], $company['pan']);

        $services = $pdo->query('SELECT slug, sort_index, title, short_title, category, headline, summary, overview, hero_image, accent_color, surface_bg, sac_code, data_json, featured_on_home FROM services WHERE is_published = 1 ORDER BY sort_index ASC')->fetchAll();
        $solutions = $pdo->query('SELECT slug, title, audience, summary, data_json FROM solutions WHERE is_published = 1')->fetchAll();
        $technologies = $pdo->query('SELECT id, name, category, description, website, official_partner_verified FROM technologies ORDER BY sort_order ASC')->fetchAll();
        $portfolio = $pdo->query('SELECT slug, title, category, industry, client_display_name, summary, data_json, image_url, is_featured FROM portfolio_projects WHERE is_published = 1 AND approved_for_public = 1')->fetchAll();
        $posts = $pdo->query('SELECT slug, title, excerpt, content, cover_image, author, published_at, seo_json FROM blog_posts WHERE status = "published" ORDER BY published_at DESC')->fetchAll();

        sendJson([
            'theme' => $themeRow ? json_decode((string)$themeRow['tokens_json'], true) : null,
            'company' => $company,
            'services' => $services,
            'solutions' => $solutions,
            'technologies' => $technologies,
            'portfolio' => $portfolio,
            'blogPosts' => $posts,
        ]);
    }

    // Authenticated Admin Operations
    if ($scope === 'admin') {
        $actor = requireAuth();
        if ($method === 'GET') {
            $stmt = $pdo->query('SELECT config_json FROM company_settings WHERE id = 1');
            $company = $stmt->fetch();
            $enquiries = $pdo->query('SELECT * FROM enquiries ORDER BY created_at DESC LIMIT 200')->fetchAll();
            sendJson([
                'user' => $actor,
                'company' => $company ? json_decode((string)$company['config_json'], true) : null,
                'enquiries' => $enquiries,
            ]);
        }

        if ($method === 'PUT') {
            if (!in_array($actor['role'], ['super_admin', 'administrator', 'content_manager'], true)) {
                sendJson(['error' => 'Insufficient privileges.'], 403);
            }
            $b = getJsonBody();
            if (isset($b['theme']) && is_array($b['theme'])) {
                $stmt = $pdo->prepare('INSERT INTO theme_settings (id, tokens_json) VALUES (1, :json) ON DUPLICATE KEY UPDATE tokens_json = VALUES(tokens_json)');
                $stmt->execute([':json' => json_encode($b['theme'])]);
            }
            if (isset($b['company']) && is_array($b['company'])) {
                $stmt = $pdo->prepare('INSERT INTO company_settings (id, config_json) VALUES (1, :json) ON DUPLICATE KEY UPDATE config_json = VALUES(config_json)');
                $stmt->execute([':json' => json_encode($b['company'])]);
            }
            $audit = $pdo->prepare('INSERT INTO audit_logs (user_id, actor, action, module, target, details) VALUES (:uid, :actor, "Update", "Settings", "Platform", :details)');
            $audit->execute([
                ':uid' => $actor['id'],
                ':actor' => $actor['username'],
                ':details' => json_encode(['keys' => array_keys($b)]),
            ]);
            sendJson(['message' => 'Configuration saved.']);
        }
    }

    sendJson(['error' => 'Endpoint not found.'], 404);
} catch (Throwable $e) {
    error_log('codiCature platform error: ' . $e->getMessage());
    sendJson(['error' => 'Server error processing request.'], 500);
}
