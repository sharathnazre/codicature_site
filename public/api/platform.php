<?php
declare(strict_types=1);

/**
 * codiCature Enterprise Unified MySQL API (/api/platform.php)
 *
 * Completely replaces browser localStorage and WordPress with MySQL persistence
 * on Hostinger Business Hosting (PHP 8.2+ + PDO prepared statements).
 *
 * Routes:
 *   GET  ?scope=public           -> Sanitized public CMS payload ONLY (no clients/invoices/secrets).
 *   POST ?action=enquiry         -> Public enquiry form with honeypot + validation -> MySQL enquiries.
 *   GET  ?scope=admin            -> Authenticated full workspace snapshot + version + redirects.
 *   PUT  ?scope=admin            -> Authenticated transactional save + normalized table mirroring.
 *   POST ?action=bootstrap_seed  -> Authenticated one-time seed into empty workspace_store.
 */

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$scope = $_GET['scope'] ?? '';
$action = $_GET['action'] ?? '';
$pdo = getDb();
$config = require __DIR__ . '/config.php';

/**
 * Mirror public CMS + CRM entities into normalized SQL tables so direct SQL reports,
 * cron_renewals.php, and sitemap.php stay in sync with workspace_store.
 */
function syncNormalizedEntities(PDO $pdo, array $state): void
{
    if (isset($state['theme']) && is_array($state['theme'])) {
        $pdo->prepare('INSERT INTO theme_settings (id, tokens_json) VALUES (1, :j) ON DUPLICATE KEY UPDATE tokens_json = VALUES(tokens_json)')
            ->execute([':j' => json_encode($state['theme'], JSON_UNESCAPED_UNICODE)]);
    }

    if (isset($state['company']) && is_array($state['company'])) {
        $pdo->prepare('INSERT INTO company_settings (id, config_json) VALUES (1, :j) ON DUPLICATE KEY UPDATE config_json = VALUES(config_json)')
            ->execute([':j' => json_encode($state['company'], JSON_UNESCAPED_UNICODE)]);
    }

    if (isset($state['pages']) && is_array($state['pages'])) {
        $upsertPage = $pdo->prepare(
            'INSERT INTO pages (slug, title, template, status, seo_json)
             VALUES (:slug, :title, :tpl, :status, :seo)
             ON DUPLICATE KEY UPDATE title = VALUES(title), template = VALUES(template),
               status = VALUES(status), seo_json = VALUES(seo_json), deleted_at = NULL'
        );
        foreach ($state['pages'] as $p) {
            if (empty($p['slug'])) continue;
            $status = in_array($p['status'] ?? 'draft', ['published', 'draft', 'scheduled', 'archived'], true) ? $p['status'] : 'draft';
            $upsertPage->execute([
                ':slug' => cleanString($p['slug'], 140),
                ':title' => cleanString($p['title'] ?? '', 180),
                ':tpl' => cleanString($p['template'] ?? 'editorial', 48),
                ':status' => $status,
                ':seo' => json_encode($p['seo'] ?? [], JSON_UNESCAPED_UNICODE),
            ]);
        }
    }

    if (isset($state['services']) && is_array($state['services'])) {
        $upsertSvc = $pdo->prepare(
            'INSERT INTO services (slug, sort_index, title, short_title, category, headline, summary, overview, hero_image, accent_color, surface_bg, sac_code, data_json, featured_on_home, is_published)
             VALUES (:slug, :idx, :title, :short, :cat, :hl, :sum, :ov, :img, :acc, :bg, :sac, :data, :feat, :pub)
             ON DUPLICATE KEY UPDATE sort_index = VALUES(sort_index), title = VALUES(title), short_title = VALUES(short_title),
               category = VALUES(category), headline = VALUES(headline), summary = VALUES(summary), overview = VALUES(overview),
               hero_image = VALUES(hero_image), accent_color = VALUES(accent_color), surface_bg = VALUES(surface_bg),
               sac_code = VALUES(sac_code), data_json = VALUES(data_json), featured_on_home = VALUES(featured_on_home),
               is_published = VALUES(is_published)'
        );
        foreach ($state['services'] as $s) {
            if (empty($s['slug'])) continue;
            $upsertSvc->execute([
                ':slug' => cleanString($s['slug'], 140),
                ':idx' => cleanString($s['index'] ?? '01', 10),
                ':title' => cleanString($s['title'] ?? '', 180),
                ':short' => cleanString($s['shortTitle'] ?? '', 80),
                ':cat' => cleanString($s['category'] ?? 'Digital', 80),
                ':hl' => cleanString($s['headline'] ?? '', 220),
                ':sum' => (string)($s['summary'] ?? ''),
                ':ov' => (string)($s['overview'] ?? ''),
                ':img' => cleanString($s['heroImage'] ?? '', 255),
                ':acc' => cleanString($s['accentColor'] ?? '#007AFF', 7),
                ':bg' => cleanString($s['surfaceBg'] ?? '#F5F5F7', 7),
                ':sac' => cleanString($s['sacCode'] ?? '998314', 16),
                ':data' => json_encode([
                    'benefits' => $s['benefits'] ?? [],
                    'subServices' => $s['subServices'] ?? [],
                    'useCases' => $s['useCases'] ?? [],
                    'technologies' => $s['technologies'] ?? [],
                    'processSteps' => $s['processSteps'] ?? [],
                    'faqs' => $s['faqs'] ?? [],
                    'seo' => $s['seo'] ?? [],
                ], JSON_UNESCAPED_UNICODE),
                ':feat' => !empty($s['featuredOnHome']) ? 1 : 0,
                ':pub' => !empty($s['published']) ? 1 : 0,
            ]);
        }
    }

    if (isset($state['blogPosts']) && is_array($state['blogPosts'])) {
        $upsertPost = $pdo->prepare(
            'INSERT INTO blog_posts (slug, title, excerpt, content, cover_image, author, status, seo_json, published_at)
             VALUES (:slug, :title, :exc, :content, :img, :author, :status, :seo, :pub_at)
             ON DUPLICATE KEY UPDATE title = VALUES(title), excerpt = VALUES(excerpt), content = VALUES(content),
               cover_image = VALUES(cover_image), author = VALUES(author), status = VALUES(status),
               seo_json = VALUES(seo_json), published_at = VALUES(published_at)'
        );
        foreach ($state['blogPosts'] as $bp) {
            if (empty($bp['slug'])) continue;
            $status = in_array($bp['status'] ?? 'draft', ['draft', 'published', 'archived'], true) ? $bp['status'] : 'draft';
            $pubAt = !empty($bp['publishedAt']) && isValidDateString((string)$bp['publishedAt']) ? $bp['publishedAt'] . ' 09:00:00' : date('Y-m-d H:i:s');
            $upsertPost->execute([
                ':slug' => cleanString($bp['slug'], 160),
                ':title' => cleanString($bp['title'] ?? '', 220),
                ':exc' => (string)($bp['excerpt'] ?? ''),
                ':content' => (string)($bp['content'] ?? ''),
                ':img' => cleanString($bp['coverImage'] ?? '', 255),
                ':author' => cleanString($bp['author'] ?? 'codiCature Team', 120),
                ':status' => $status,
                ':seo' => json_encode($bp['seo'] ?? [], JSON_UNESCAPED_UNICODE),
                ':pub_at' => $pubAt,
            ]);
        }
    }
}

function buildPublicProjection(array $fullState): array
{
    $company = is_array($fullState['company'] ?? null) ? $fullState['company'] : [];
    // Never expose bank details, invoice templates, GSTIN, or PAN on public endpoints
    unset($company['bankAccounts'], $company['invoiceTemplates'], $company['gstin'], $company['pan']);

    $pages = array_values(array_filter(
        $fullState['pages'] ?? [],
        static fn ($p) => ($p['status'] ?? '') === 'published'
    ));
    $services = array_values(array_filter(
        $fullState['services'] ?? [],
        static fn ($s) => !empty($s['published'])
    ));
    $solutions = array_values(array_filter(
        $fullState['solutions'] ?? [],
        static fn ($s) => !empty($s['published'])
    ));
    $portfolio = array_values(array_filter(
        $fullState['portfolio'] ?? [],
        static fn ($p) => !empty($p['published']) && !empty($p['approvedForPublic'])
    ));
    $blogPosts = array_values(array_filter(
        $fullState['blogPosts'] ?? [],
        static fn ($b) => ($b['status'] ?? '') === 'published'
    ));

    return [
        'theme'         => $fullState['theme'] ?? null,
        'company'       => $company,
        'navigation'    => $fullState['navigation'] ?? [],
        'footerColumns' => $fullState['footerColumns'] ?? [],
        'pages'         => $pages,
        'services'      => $services,
        'solutions'     => $solutions,
        'technologies'  => $fullState['technologies'] ?? [],
        'portfolio'     => $portfolio,
        'blogPosts'     => $blogPosts,
        'media'         => $fullState['media'] ?? [],
    ];
}

try {
    // 1. Public Enquiry Submission (strictly validated + honeypot)
    if ($method === 'POST' && $action === 'enquiry') {
        $b = getJsonBody();
        if (!empty($b['website_url'])) {
            sendJson(['reference_no' => 'ENQ-OK'], 201);
        }
        $name = cleanString($b['name'] ?? '', 140);
        $email = cleanString($b['email'] ?? '', 190);
        $phone = cleanString($b['phone'] ?? '', 40);
        $company = cleanString($b['company'] ?? '', 180);
        $location = cleanString($b['location'] ?? '', 100);
        $svc = cleanString($b['service_interest'] ?? '', 160);
        $message = cleanString($b['message'] ?? '', 2500);

        if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($message) < 10) {
            sendJson(['error' => 'Please provide a valid name, email address, and message (at least 10 characters).'], 400);
        }

        $ref = 'ENQ-' . date('Y') . '-' . strtoupper(substr(bin2hex(random_bytes(3)), 0, 6));
        $stmt = $pdo->prepare(
            'INSERT INTO enquiries (reference_no, name, company, email, phone, location, service_interest, message, source, status)
             VALUES (:ref, :name, :company, :email, :phone, :loc, :svc, :msg, "website", "New")'
        );
        $stmt->execute([
            ':ref' => $ref, ':name' => $name, ':company' => $company, ':email' => $email,
            ':phone' => $phone, ':loc' => $location, ':svc' => $svc, ':msg' => $message,
        ]);

        sendJson(['reference_no' => $ref, 'message' => 'Enquiry received.'], 201);
    }

    // 2. Public Sanitized CMS Endpoint
    if ($method === 'GET' && $scope === 'public') {
        $row = $pdo->query('SELECT payload_json, version, updated_at FROM workspace_store WHERE id = 1')->fetch();
        if (!$row) {
            sendJson(['initialized' => false, 'data' => null]);
        }
        $state = json_decode((string)$row['payload_json'], true);
        if (!is_array($state)) {
            sendJson(['initialized' => false, 'data' => null]);
        }
        sendJson([
            'initialized' => true,
            'version' => (int)$row['version'],
            'updated_at' => $row['updated_at'],
            'data' => buildPublicProjection($state),
        ]);
    }

    // 3. Authenticated Admin Full Workspace Read
    if ($method === 'GET' && $scope === 'admin') {
        $actor = requireAuth();
        $row = $pdo->query('SELECT payload_json, version, updated_at FROM workspace_store WHERE id = 1')->fetch();
        $enquiries = $pdo->query(
            'SELECT id, reference_no, name, company, email, phone, location, service_interest, message, source, status, created_at
             FROM enquiries ORDER BY created_at DESC LIMIT 300'
        )->fetchAll();

        $state = $row ? (json_decode((string)$row['payload_json'], true) ?: null) : null;
        if (is_array($state)) {
            // Merge live MySQL enquiries table so public submissions appear immediately
            $state['enquiries'] = $enquiries;
            // Reflect real server env secret configuration flags without ever exposing values
            $state['integrations'] = [
                'smtp' => [
                    'enabled' => !empty($config['smtp']['enabled']),
                    'host' => (string)($config['smtp']['host'] ?? ''),
                    'port' => (int)($config['smtp']['port'] ?? 587),
                    'encryption' => (string)($config['smtp']['encryption'] ?? 'tls'),
                    'username' => (string)($config['smtp']['user'] ?? ''),
                    'senderName' => (string)($config['smtp']['from_name'] ?? 'codiCature'),
                    'senderEmail' => (string)($config['smtp']['from_email'] ?? 'info@codicature.com'),
                    'replyTo' => (string)($config['smtp']['from_email'] ?? 'info@codicature.com'),
                    'hasPasswordConfigured' => !empty($config['smtp']['pass']),
                ],
                'whatsapp' => [
                    'enabled' => !empty($config['whatsapp']['enabled']),
                    'businessAccountId' => (string)($config['whatsapp']['business_account_id'] ?? ''),
                    'phoneNumberId' => (string)($config['whatsapp']['phone_number_id'] ?? ''),
                    'hasTokenConfigured' => !empty($config['whatsapp']['token']),
                    'webhookVerifyConfigured' => !empty($config['whatsapp']['webhook_verify']),
                    'fallbackClickToChat' => true,
                ],
            ];
        }

        sendJson([
            'initialized' => $state !== null,
            'version' => $row ? (int)$row['version'] : 0,
            'updated_at' => $row ? $row['updated_at'] : null,
            'user' => $actor,
            'data' => $state,
        ]);
    }

    // 4. Authenticated One-Time Bootstrap Seed (never overwrites existing data)
    if ($method === 'POST' && $action === 'bootstrap_seed') {
        $actor = requireAuth();
        requireRoles($actor, ['super_admin', 'administrator']);
        $exists = (int)$pdo->query('SELECT COUNT(*) FROM workspace_store WHERE id = 1')->fetchColumn();
        if ($exists > 0) {
            sendJson(['error' => 'Database workspace is already initialized.'], 409);
        }
        $body = getJsonBody();
        $state = $body['state'] ?? null;
        if (!is_array($state)) {
            sendJson(['error' => 'Invalid initial state payload.'], 400);
        }
        $pdo->beginTransaction();
        $pdo->prepare(
            'INSERT INTO workspace_store (id, version, payload_json, updated_by) VALUES (1, 1, :json, :by)'
        )->execute([
            ':json' => json_encode($state, JSON_UNESCAPED_UNICODE),
            ':by' => $actor['username'],
        ]);
        syncNormalizedEntities($pdo, $state);
        $pdo->commit();
        writeAuditLog($pdo, $actor, 'Bootstrap Seed', 'System', 'workspace_store', ['version' => 1]);
        sendJson(['ok' => true, 'version' => 1], 201);
    }

    // 5. Authenticated Transactional State Save (optimistic concurrency)
    if ($method === 'PUT' && $scope === 'admin') {
        $actor = requireAuth();
        if ($actor['role'] === 'auditor') {
            sendJson(['error' => 'Read-only auditor cannot modify data.'], 403);
        }
        $body = getJsonBody();
        $state = $body['state'] ?? null;
        if (!is_array($state)) {
            sendJson(['error' => 'Invalid state payload.'], 400);
        }

        // Never store plaintext secrets inside workspace_store
        unset($state['integrations']['smtp']['password'], $state['integrations']['whatsapp']['token']);

        $pdo->beginTransaction();
        $currentRow = $pdo->query('SELECT version FROM workspace_store WHERE id = 1 FOR UPDATE')->fetch();
        $currentVer = $currentRow ? (int)$currentRow['version'] : 0;
        $clientVer = isset($body['version']) ? (int)$body['version'] : null;

        if ($clientVer !== null && $currentVer > 0 && $clientVer !== $currentVer && empty($body['force'])) {
            $pdo->rollBack();
            sendJson([
                'error' => 'Workspace was updated by another session. Please refresh before saving.',
                'current_version' => $currentVer,
            ], 409);
        }

        $nextVer = $currentVer + 1;
        $pdo->prepare(
            'INSERT INTO workspace_store (id, version, payload_json, updated_by)
             VALUES (1, :ver, :json, :by)
             ON DUPLICATE KEY UPDATE version = VALUES(version), payload_json = VALUES(payload_json), updated_by = VALUES(updated_by)'
        )->execute([
            ':ver' => $nextVer,
            ':json' => json_encode($state, JSON_UNESCAPED_UNICODE),
            ':by' => $actor['username'],
        ]);

        syncNormalizedEntities($pdo, $state);

        // Keep enquiry statuses synced back to enquiries table
        if (isset($state['enquiries']) && is_array($state['enquiries'])) {
            $updEnq = $pdo->prepare('UPDATE enquiries SET status = :st WHERE id = :id');
            foreach ($state['enquiries'] as $enq) {
                if (!empty($enq['id']) && !empty($enq['status'])) {
                    $st = in_array($enq['status'], ['New', 'Contacted', 'Qualified', 'Converted', 'Archived'], true) ? $enq['status'] : 'New';
                    $updEnq->execute([':st' => $st, ':id' => (int)$enq['id']]);
                }
            }
        }

        $pdo->commit();
        if (!empty($body['audit']['action'])) {
            writeAuditLog(
                $pdo,
                $actor,
                (string)$body['audit']['action'],
                (string)($body['audit']['module'] ?? 'Workspace'),
                (string)($body['audit']['target'] ?? ''),
                ['details' => (string)($body['audit']['details'] ?? ''), 'version' => $nextVer]
            );
        }

        sendJson(['ok' => true, 'version' => $nextVer]);
    }

    sendJson(['error' => 'Endpoint not found.'], 404);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('codiCature platform error: ' . $e->getMessage());
    sendJson(['error' => 'Database server error. Check MySQL connection and migrations.'], 500);
}
