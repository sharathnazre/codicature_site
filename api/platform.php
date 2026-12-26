<?php
declare(strict_types=1);

/**
 * codiCature Enterprise Unified MySQL API (/api/platform.php)
 *
 * Persists all CMS and business management modules in MySQL (utf8mb4, Asia/Kolkata, INR)
 * using PDO prepared statements and transactions. Never deletes or overwrites existing
 * records without explicit administrator action.
 *
 * Routes:
 *   GET  ?scope=public           -> Sanitized public CMS payload ONLY (no clients/invoices/secrets).
 *   POST ?action=enquiry         -> Public enquiry form with honeypot + validation -> MySQL enquiries.
 *   GET  ?scope=admin            -> Authenticated full workspace snapshot + version + live enquiries.
 *   PUT  ?scope=admin            -> Authenticated transactional save + normalized table mirroring.
 *   POST ?action=bootstrap_seed  -> Authenticated one-time seed into empty workspace_store.
 */

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$scope = $_GET['scope'] ?? '';
$action = $_GET['action'] ?? '';
$config = require __DIR__ . '/config.php';

try {
    $pdo = getDb();
} catch (Throwable $e) {
    error_log('codiCature platform DB connection error: ' . $e->getMessage());
    sendJson(['error' => 'MySQL database is unavailable. Verify server .env configuration.'], 503);
}

function safeDateOrNull($val): ?string
{
    $s = is_string($val) ? trim($val) : '';
    return ($s !== '' && isValidDateString($s)) ? $s : null;
}

function safeDateOrToday($val): string
{
    return safeDateOrNull($val) ?? date('Y-m-d');
}

/**
 * Non-destructive transactional mirroring of ALL modules into normalized MySQL tables.
 * Uses INSERT ... ON DUPLICATE KEY UPDATE / INSERT IGNORE — never issues DELETE or TRUNCATE.
 */
function syncNormalizedEntities(PDO $pdo, array $state, string $actorName = 'system'): void
{
    // 1. Theme, Company & System Settings
    if (isset($state['theme']) && is_array($state['theme'])) {
        $pdo->prepare('INSERT INTO theme_settings (id, tokens_json) VALUES (1, :j) ON DUPLICATE KEY UPDATE tokens_json = VALUES(tokens_json)')
            ->execute([':j' => json_encode($state['theme'], JSON_UNESCAPED_UNICODE)]);
    }

    if (isset($state['company']) && is_array($state['company'])) {
        $pdo->prepare('INSERT INTO company_settings (id, config_json) VALUES (1, :j) ON DUPLICATE KEY UPDATE config_json = VALUES(config_json)')
            ->execute([':j' => json_encode($state['company'], JSON_UNESCAPED_UNICODE)]);

        if (dbTableExists($pdo, 'system_settings')) {
            $sysPairs = [
                ['app_name', cleanString($state['company']['brandName'] ?? 'codiCature', 120), 'string'],
                ['app_tagline', cleanString($state['company']['tagline'] ?? 'Inspire Now', 160), 'string'],
                ['timezone', cleanString($state['company']['timezone'] ?? 'Asia/Kolkata', 64), 'string'],
                ['default_currency', strtoupper(cleanString($state['company']['currency'] ?? 'INR', 8)), 'string'],
                ['financial_year', cleanString($state['company']['financialYear'] ?? '2026-27', 20), 'string'],
                ['invoice_prefix', cleanString($state['company']['invoicePrefix'] ?? 'CC', 20), 'string'],
                ['gst_default_rate', (string)((float)($state['company']['defaultGstRate'] ?? 18)), 'number'],
            ];
            $sysStmt = $pdo->prepare(
                'INSERT INTO system_settings (setting_key, setting_value, value_type, updated_by)
                 VALUES (:k, :v, :t, :by)
                 ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by)'
            );
            foreach ($sysPairs as [$k, $v, $t]) {
                $sysStmt->execute([':k' => $k, ':v' => $v, ':t' => $t, ':by' => $actorName]);
            }
        }
    }

    // 2. Navigation Menus & Footer Columns
    if (isset($state['navigation']) && is_array($state['navigation'])) {
        $pdo->prepare('INSERT INTO navigation_menus (location, label) VALUES ("header", "Primary Header Navigation") ON DUPLICATE KEY UPDATE label = VALUES(label)')->execute();
        $headerMenuId = (int)$pdo->query('SELECT id FROM navigation_menus WHERE location = "header"')->fetchColumn();
        if ($headerMenuId > 0) {
            $chkItem = $pdo->prepare('SELECT id FROM navigation_items WHERE menu_id = :mid AND path = :path LIMIT 1');
            $insItem = $pdo->prepare('INSERT INTO navigation_items (menu_id, label, path, description, sort_order, is_visible) VALUES (:mid, :lbl, :path, "", :ord, :vis)');
            $updItem = $pdo->prepare('UPDATE navigation_items SET label = :lbl, sort_order = :ord, is_visible = :vis WHERE id = :id');
            foreach ($state['navigation'] as $idx => $nav) {
                $path = cleanString($nav['path'] ?? '/', 255);
                $lbl = cleanString($nav['label'] ?? '', 100);
                if ($lbl === '') continue;
                $ord = isset($nav['order']) ? (int)$nav['order'] : $idx;
                $vis = !isset($nav['visible']) || !empty($nav['visible']) ? 1 : 0;
                $chkItem->execute([':mid' => $headerMenuId, ':path' => $path]);
                $existingId = $chkItem->fetchColumn();
                if ($existingId) {
                    $updItem->execute([':lbl' => $lbl, ':ord' => $ord, ':vis' => $vis, ':id' => (int)$existingId]);
                } else {
                    $insItem->execute([':mid' => $headerMenuId, ':lbl' => $lbl, ':path' => $path, ':ord' => $ord, ':vis' => $vis]);
                }
            }
        }
    }

    // 3. Website Pages & Dynamic Page Builder Sections
    if (isset($state['pages']) && is_array($state['pages'])) {
        $upsertPage = $pdo->prepare(
            'INSERT INTO pages (slug, title, template, status, seo_json)
             VALUES (:slug, :title, :tpl, :status, :seo)
             ON DUPLICATE KEY UPDATE title = VALUES(title), template = VALUES(template),
               status = VALUES(status), seo_json = VALUES(seo_json), deleted_at = NULL'
        );
        $findPage = $pdo->prepare('SELECT id FROM pages WHERE slug = :slug LIMIT 1');
        $findSec = $pdo->prepare('SELECT id FROM page_sections WHERE page_id = :pid AND section_uid = :uid LIMIT 1');
        $insSec = $pdo->prepare(
            'INSERT INTO page_sections (page_id, section_uid, block_type, label, sort_order, is_visible, content_json)
             VALUES (:pid, :uid, :bt, :lbl, :ord, :vis, :content)'
        );
        $updSec = $pdo->prepare(
            'UPDATE page_sections SET block_type = :bt, label = :lbl, sort_order = :ord, is_visible = :vis, content_json = :content WHERE id = :id'
        );

        foreach ($state['pages'] as $p) {
            if (empty($p['slug'])) continue;
            $slug = cleanString($p['slug'], 140);
            $status = in_array($p['status'] ?? 'draft', ['published', 'draft', 'scheduled', 'archived'], true) ? $p['status'] : 'draft';
            $upsertPage->execute([
                ':slug'   => $slug,
                ':title'  => cleanString($p['title'] ?? '', 180),
                ':tpl'    => cleanString($p['template'] ?? 'editorial', 48),
                ':status' => $status,
                ':seo'    => json_encode($p['seo'] ?? [], JSON_UNESCAPED_UNICODE),
            ]);
            $findPage->execute([':slug' => $slug]);
            $pageId = (int)$findPage->fetchColumn();
            if ($pageId > 0 && isset($p['sections']) && is_array($p['sections'])) {
                foreach ($p['sections'] as $ord => $sec) {
                    $uid = cleanString($sec['id'] ?? ('sec_' . $ord), 64);
                    $bt = cleanString($sec['type'] ?? 'rich_text', 48);
                    $lbl = cleanString($sec['label'] ?? $bt, 160);
                    $vis = !isset($sec['visible']) || !empty($sec['visible']) ? 1 : 0;
                    $content = json_encode($sec, JSON_UNESCAPED_UNICODE);
                    $findSec->execute([':pid' => $pageId, ':uid' => $uid]);
                    $secId = $findSec->fetchColumn();
                    if ($secId) {
                        $updSec->execute([':bt' => $bt, ':lbl' => $lbl, ':ord' => $ord, ':vis' => $vis, ':content' => $content, ':id' => (int)$secId]);
                    } else {
                        $insSec->execute([':pid' => $pageId, ':uid' => $uid, ':bt' => $bt, ':lbl' => $lbl, ':ord' => $ord, ':vis' => $vis, ':content' => $content]);
                    }
                }
            }
        }
    }

    // 4. Services, Solutions, Technologies, Portfolio & Blog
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
                ':slug'  => cleanString($s['slug'], 140),
                ':idx'   => cleanString($s['index'] ?? '01', 10),
                ':title' => cleanString($s['title'] ?? '', 180),
                ':short' => cleanString($s['shortTitle'] ?? '', 80),
                ':cat'   => cleanString($s['category'] ?? 'Digital', 80),
                ':hl'    => cleanString($s['headline'] ?? '', 220),
                ':sum'   => (string)($s['summary'] ?? ''),
                ':ov'    => (string)($s['overview'] ?? ''),
                ':img'   => cleanString($s['heroImage'] ?? '', 255),
                ':acc'   => cleanString($s['accentColor'] ?? '#007AFF', 7),
                ':bg'    => cleanString($s['surfaceBg'] ?? '#F5F5F7', 7),
                ':sac'   => cleanString($s['sacCode'] ?? '998314', 16),
                ':data'  => json_encode([
                    'benefits' => $s['benefits'] ?? [],
                    'subServices' => $s['subServices'] ?? [],
                    'useCases' => $s['useCases'] ?? [],
                    'technologies' => $s['technologies'] ?? [],
                    'processSteps' => $s['processSteps'] ?? [],
                    'faqs' => $s['faqs'] ?? [],
                    'seo' => $s['seo'] ?? [],
                ], JSON_UNESCAPED_UNICODE),
                ':feat'  => !empty($s['featuredOnHome']) ? 1 : 0,
                ':pub'   => !empty($s['published']) ? 1 : 0,
            ]);
        }
    }

    if (isset($state['solutions']) && is_array($state['solutions'])) {
        $stmt = $pdo->prepare(
            'INSERT INTO solutions (slug, title, audience, summary, data_json, is_published)
             VALUES (:slug, :title, :aud, :sum, :data, :pub)
             ON DUPLICATE KEY UPDATE title = VALUES(title), audience = VALUES(audience), summary = VALUES(summary),
               data_json = VALUES(data_json), is_published = VALUES(is_published)'
        );
        foreach ($state['solutions'] as $sol) {
            if (empty($sol['slug'])) continue;
            $stmt->execute([
                ':slug'  => cleanString($sol['slug'], 140),
                ':title' => cleanString($sol['title'] ?? '', 160),
                ':aud'   => cleanString($sol['audience'] ?? '', 120),
                ':sum'   => (string)($sol['summary'] ?? ''),
                ':data'  => json_encode($sol, JSON_UNESCAPED_UNICODE),
                ':pub'   => !empty($sol['published']) ? 1 : 0,
            ]);
        }
    }

    if (isset($state['portfolio']) && is_array($state['portfolio'])) {
        $stmt = $pdo->prepare(
            'INSERT INTO portfolio_projects (slug, title, category, industry, client_display_name, approved_for_public, summary, data_json, image_url, is_featured, is_published)
             VALUES (:slug, :title, :cat, :ind, :cdn, :appr, :sum, :data, :img, :feat, :pub)
             ON DUPLICATE KEY UPDATE title = VALUES(title), category = VALUES(category), industry = VALUES(industry),
               client_display_name = VALUES(client_display_name), approved_for_public = VALUES(approved_for_public),
               summary = VALUES(summary), data_json = VALUES(data_json), image_url = VALUES(image_url),
               is_featured = VALUES(is_featured), is_published = VALUES(is_published)'
        );
        foreach ($state['portfolio'] as $pf) {
            if (empty($pf['slug'])) continue;
            $stmt->execute([
                ':slug'  => cleanString($pf['slug'], 140),
                ':title' => cleanString($pf['title'] ?? '', 180),
                ':cat'   => cleanString($pf['category'] ?? 'Digital', 80),
                ':ind'   => cleanString($pf['industry'] ?? '', 100),
                ':cdn'   => cleanString($pf['clientDisplayName'] ?? '', 160),
                ':appr'  => !empty($pf['approvedForPublic']) ? 1 : 0,
                ':sum'   => (string)($pf['summary'] ?? ''),
                ':data'  => json_encode($pf, JSON_UNESCAPED_UNICODE),
                ':img'   => cleanString($pf['imageUrl'] ?? '', 255),
                ':feat'  => !empty($pf['featured']) ? 1 : 0,
                ':pub'   => !empty($pf['published']) ? 1 : 0,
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
            $pubAt = safeDateOrNull($bp['publishedAt'] ?? null) ? $bp['publishedAt'] . ' 09:00:00' : date('Y-m-d H:i:s');
            $upsertPost->execute([
                ':slug'    => cleanString($bp['slug'], 160),
                ':title'   => cleanString($bp['title'] ?? '', 220),
                ':exc'     => (string)($bp['excerpt'] ?? ''),
                ':content' => (string)($bp['content'] ?? ''),
                ':img'     => cleanString($bp['coverImage'] ?? '', 255),
                ':author'  => cleanString($bp['author'] ?? 'codiCature Team', 120),
                ':status'  => $status,
                ':seo'     => json_encode($bp['seo'] ?? [], JSON_UNESCAPED_UNICODE),
                ':pub_at'  => $pubAt,
            ]);
        }
    }

    // 5. Clients & Contacts
    $clientMap = [];
    if (isset($state['clients']) && is_array($state['clients'])) {
        $upClient = $pdo->prepare(
            'INSERT INTO clients (client_code, organization_name, organization_type, website, website_ref, billing_address, service_address, city, state_code, state_name, country, pin_code, gstin, pan, onboarding_date, account_manager, status, tags_json, notes)
             VALUES (:code, :name, :type, :web, :wref, :baddr, :saddr, :city, :sc, :sn, :ctry, :pin, :gst, :pan, :obd, :am, :st, :tags, :notes)
             ON DUPLICATE KEY UPDATE organization_name = VALUES(organization_name), organization_type = VALUES(organization_type),
               website = VALUES(website), billing_address = VALUES(billing_address), service_address = VALUES(service_address),
               city = VALUES(city), state_code = VALUES(state_code), state_name = VALUES(state_name), pin_code = VALUES(pin_code),
               gstin = VALUES(gstin), pan = VALUES(pan), account_manager = VALUES(account_manager), status = VALUES(status),
               tags_json = VALUES(tags_json), notes = VALUES(notes)'
        );
        $findClient = $pdo->prepare('SELECT id FROM clients WHERE client_code = :code LIMIT 1');
        $findContact = $pdo->prepare('SELECT id FROM client_contacts WHERE client_id = :cid AND name = :name LIMIT 1');
        $insContact = $pdo->prepare('INSERT INTO client_contacts (client_id, name, designation, email, phone, whatsapp, is_primary) VALUES (:cid, :name, :desig, :email, :phone, :wa, :prim)');
        $updContact = $pdo->prepare('UPDATE client_contacts SET designation = :desig, email = :email, phone = :phone, whatsapp = :wa, is_primary = :prim WHERE id = :id');

        foreach ($state['clients'] as $cl) {
            $code = cleanString($cl['client_code'] ?? ('CL-' . ($cl['id'] ?? '0')), 30);
            if ($code === '' || empty($cl['organization_name'])) continue;
            $status = in_array($cl['status'] ?? 'Active', ['Active', 'Onboarding', 'Inactive'], true) ? $cl['status'] : 'Active';
            $upClient->execute([
                ':code'  => $code,
                ':name'  => cleanString($cl['organization_name'], 200),
                ':type'  => cleanString($cl['organization_type'] ?? '', 80),
                ':web'   => cleanString($cl['website'] ?? '', 190),
                ':wref'  => cleanString($cl['website_ref'] ?? '', 60),
                ':baddr' => (string)($cl['billing_address'] ?? ''),
                ':saddr' => (string)($cl['service_address'] ?? ''),
                ':city'  => cleanString($cl['city'] ?? '', 100),
                ':sc'    => cleanString($cl['state_code'] ?? '33', 2),
                ':sn'    => cleanString($cl['state_name'] ?? 'Tamil Nadu', 80),
                ':ctry'  => cleanString($cl['country'] ?? 'India', 80),
                ':pin'   => cleanString($cl['pin_code'] ?? '', 12),
                ':gst'   => cleanString($cl['gstin'] ?? '', 20),
                ':pan'   => cleanString($cl['pan'] ?? '', 20),
                ':obd'   => safeDateOrNull($cl['onboarding_date'] ?? null),
                ':am'    => cleanString($cl['account_manager'] ?? '', 120),
                ':st'    => $status,
                ':tags'  => json_encode($cl['tags'] ?? [], JSON_UNESCAPED_UNICODE),
                ':notes' => (string)($cl['notes'] ?? ''),
            ]);
            $findClient->execute([':code' => $code]);
            $realClientId = (int)$findClient->fetchColumn();
            if ($realClientId > 0) {
                $clientMap[(int)($cl['id'] ?? 0)] = $realClientId;
                foreach (($cl['contacts'] ?? []) as $ct) {
                    $cname = cleanString($ct['name'] ?? '', 140);
                    if ($cname === '') continue;
                    $findContact->execute([':cid' => $realClientId, ':name' => $cname]);
                    $ctId = $findContact->fetchColumn();
                    $vals = [
                        ':desig' => cleanString($ct['designation'] ?? '', 120),
                        ':email' => cleanString($ct['email'] ?? '', 190),
                        ':phone' => cleanString($ct['phone'] ?? '', 40),
                        ':wa'    => cleanString($ct['whatsapp'] ?? '', 40),
                        ':prim'  => !empty($ct['isPrimary']) ? 1 : 0,
                    ];
                    if ($ctId) {
                        $updContact->execute($vals + [':id' => (int)$ctId]);
                    } else {
                        $insContact->execute($vals + [':cid' => $realClientId, ':name' => $cname]);
                    }
                }
            }
        }
    }

    // 6. Vendors & Products
    $vendorMap = [];
    if (isset($state['vendors']) && is_array($state['vendors'])) {
        $findV = $pdo->prepare('SELECT id FROM vendors WHERE name = :name LIMIT 1');
        $insV = $pdo->prepare('INSERT INTO vendors (name, category, website, support_contact, account_reference, currency, payment_terms, tax_info, notes, status) VALUES (:name, :cat, :web, :sup, :ref, :curr, :terms, :tax, :notes, :st)');
        $updV = $pdo->prepare('UPDATE vendors SET category = :cat, website = :web, support_contact = :sup, account_reference = :ref, currency = :curr, payment_terms = :terms, tax_info = :tax, notes = :notes, status = :st WHERE id = :id');
        foreach ($state['vendors'] as $v) {
            $vname = cleanString($v['name'] ?? '', 160);
            if ($vname === '') continue;
            $status = in_array($v['status'] ?? 'Active', ['Active', 'Inactive'], true) ? $v['status'] : 'Active';
            $findV->execute([':name' => $vname]);
            $vid = $findV->fetchColumn();
            $vals = [
                ':cat'   => cleanString($v['category'] ?? 'Vendor', 80),
                ':web'   => cleanString($v['website'] ?? '', 255),
                ':sup'   => cleanString($v['support_contact'] ?? '', 160),
                ':ref'   => cleanString($v['account_reference'] ?? '', 120),
                ':curr'  => strtoupper(cleanString($v['currency'] ?? 'INR', 3)),
                ':terms' => cleanString($v['payment_terms'] ?? '', 100),
                ':tax'   => cleanString($v['tax_info'] ?? '', 100),
                ':notes' => (string)($v['notes'] ?? ''),
                ':st'    => $status,
            ];
            if ($vid) {
                $updV->execute($vals + [':id' => (int)$vid]);
                $vendorMap[(int)($v['id'] ?? 0)] = (int)$vid;
            } else {
                $insV->execute($vals + [':name' => $vname]);
                $vendorMap[(int)($v['id'] ?? 0)] = (int)$pdo->lastInsertId();
            }
        }
    }

    $productMap = [];
    if (isset($state['products']) && is_array($state['products'])) {
        $upProd = $pdo->prepare(
            'INSERT INTO products (sku, vendor_id, category, name, description, vendor_cost, selling_price, default_amc_fee, billing_frequency, currency, tax_rate, sac_hsn, is_active)
             VALUES (:sku, :vid, :cat, :name, :desc, :vc, :sp, :amc, :freq, :curr, :tax, :sac, :act)
             ON DUPLICATE KEY UPDATE vendor_id = VALUES(vendor_id), category = VALUES(category), name = VALUES(name),
               description = VALUES(description), vendor_cost = VALUES(vendor_cost), selling_price = VALUES(selling_price),
               default_amc_fee = VALUES(default_amc_fee), billing_frequency = VALUES(billing_frequency),
               tax_rate = VALUES(tax_rate), is_active = VALUES(is_active)'
        );
        $findProd = $pdo->prepare('SELECT id FROM products WHERE sku = :sku LIMIT 1');
        foreach ($state['products'] as $pr) {
            $sku = cleanString($pr['sku'] ?? '', 60);
            if ($sku === '') continue;
            $upProd->execute([
                ':sku'   => $sku,
                ':vid'   => $vendorMap[(int)($pr['vendor_id'] ?? 0)] ?? null,
                ':cat'   => cleanString($pr['category'] ?? 'Service', 80),
                ':name'  => cleanString($pr['name'] ?? '', 180),
                ':desc'  => (string)($pr['description'] ?? ''),
                ':vc'    => (float)($pr['vendor_cost'] ?? 0),
                ':sp'    => (float)($pr['selling_price'] ?? 0),
                ':amc'   => (float)($pr['default_amc_fee'] ?? 0),
                ':freq'  => cleanString($pr['billing_frequency'] ?? 'Annually', 30),
                ':curr'  => strtoupper(cleanString($pr['currency'] ?? 'INR', 3)),
                ':tax'   => (float)($pr['tax_rate'] ?? 18),
                ':sac'   => cleanString($pr['sac_hsn'] ?? '998315', 16),
                ':act'   => !empty($pr['is_active']) ? 1 : 0,
            ]);
            $findProd->execute([':sku' => $sku]);
            $productMap[(int)($pr['id'] ?? 0)] = (int)$findProd->fetchColumn();
        }
    }

    // 7. Subscriptions + Domain/Hosting, Google Workspace/Email, AWS/Cloud Specialization Tables
    $hasDH = dbTableExists($pdo, 'domain_hosting_records');
    $hasEW = dbTableExists($pdo, 'email_workspace_accounts');
    $hasCS = dbTableExists($pdo, 'cloud_service_accounts');
    $subMap = [];

    if (isset($state['subscriptions']) && is_array($state['subscriptions'])) {
        $upSub = $pdo->prepare(
            'INSERT INTO subscriptions (reference, client_id, vendor_id, product_id, service_name, resource_identifier, purchase_date, activation_date, expiry_date, vendor_renewal_date, client_billing_date, client_due_date, amc_billing_date, vendor_cost, vendor_currency, exchange_rate, selling_price, amc_fee, discount, tax_rate, quantity, licenses, billing_frequency, usage_based, auto_renew, staff_owner, last_renewal_date, next_renewal_date, client_payment_status, vendor_payment_status, renewal_status, notes)
             VALUES (:ref, :cid, :vid, :pid, :sn, :res, :pd, :ad, :exp, :vrd, :cbd, :cdd, :abd, :vc, :vcurr, :xr, :sp, :amc, :disc, :tax, :qty, :lic, :freq, :ub, :ar, :owner, :lrd, :nrd, :cps, :vps, :rs, :notes)
             ON DUPLICATE KEY UPDATE service_name = VALUES(service_name), resource_identifier = VALUES(resource_identifier),
               expiry_date = VALUES(expiry_date), vendor_renewal_date = VALUES(vendor_renewal_date),
               client_billing_date = VALUES(client_billing_date), client_due_date = VALUES(client_due_date),
               vendor_cost = VALUES(vendor_cost), selling_price = VALUES(selling_price), amc_fee = VALUES(amc_fee),
               client_payment_status = VALUES(client_payment_status), vendor_payment_status = VALUES(vendor_payment_status),
               renewal_status = VALUES(renewal_status), notes = VALUES(notes)'
        );
        $findSub = $pdo->prepare('SELECT id FROM subscriptions WHERE reference = :ref LIMIT 1');

        foreach ($state['subscriptions'] as $sb) {
            $ref = cleanString($sb['reference'] ?? '', 40);
            $realCid = $clientMap[(int)($sb['client_id'] ?? 0)] ?? null;
            if ($ref === '' || !$realCid) continue;
            $cps = in_array($sb['client_payment_status'] ?? 'Pending', ['Pending', 'Partial', 'Paid'], true) ? $sb['client_payment_status'] : 'Pending';
            $vps = in_array($sb['vendor_payment_status'] ?? 'Pending', ['Pending', 'Paid'], true) ? $sb['vendor_payment_status'] : 'Pending';
            $expDate = safeDateOrToday($sb['expiry_date'] ?? null);

            $upSub->execute([
                ':ref'   => $ref,
                ':cid'   => $realCid,
                ':vid'   => $vendorMap[(int)($sb['vendor_id'] ?? 0)] ?? null,
                ':pid'   => $productMap[(int)($sb['product_id'] ?? 0)] ?? null,
                ':sn'    => cleanString($sb['service_name'] ?? 'Subscription', 200),
                ':res'   => cleanString($sb['resource_identifier'] ?? '', 190),
                ':pd'    => safeDateOrNull($sb['purchase_date'] ?? null),
                ':ad'    => safeDateOrNull($sb['activation_date'] ?? null),
                ':exp'   => $expDate,
                ':vrd'   => safeDateOrToday($sb['vendor_renewal_date'] ?? $expDate),
                ':cbd'   => safeDateOrToday($sb['client_billing_date'] ?? $expDate),
                ':cdd'   => safeDateOrToday($sb['client_due_date'] ?? $expDate),
                ':abd'   => safeDateOrNull($sb['amc_billing_date'] ?? null),
                ':vc'    => (float)($sb['vendor_cost'] ?? 0),
                ':vcurr' => strtoupper(cleanString($sb['vendor_currency'] ?? 'INR', 3)),
                ':xr'    => (float)($sb['exchange_rate'] ?? 1),
                ':sp'    => (float)($sb['selling_price'] ?? 0),
                ':amc'   => (float)($sb['amc_fee'] ?? 0),
                ':disc'  => (float)($sb['discount'] ?? 0),
                ':tax'   => (float)($sb['tax_rate'] ?? 18),
                ':qty'   => (float)($sb['quantity'] ?? 1),
                ':lic'   => max(1, (int)($sb['licenses'] ?? 1)),
                ':freq'  => cleanString($sb['billing_frequency'] ?? 'Annually', 30),
                ':ub'    => !empty($sb['usage_based']) ? 1 : 0,
                ':ar'    => !empty($sb['auto_renew']) ? 1 : 0,
                ':owner' => cleanString($sb['staff_owner'] ?? '', 120),
                ':lrd'   => safeDateOrNull($sb['last_renewal_date'] ?? null),
                ':nrd'   => safeDateOrToday($sb['next_renewal_date'] ?? $expDate),
                ':cps'   => $cps,
                ':vps'   => $vps,
                ':rs'    => cleanString($sb['renewal_status'] ?? 'Upcoming', 40),
                ':notes' => (string)($sb['notes'] ?? ''),
            ]);
            $findSub->execute([':ref' => $ref]);
            $realSubId = (int)$findSub->fetchColumn();
            if ($realSubId > 0) {
                $subMap[(int)($sb['id'] ?? 0)] = $realSubId;
                $sNameLow = strtolower((string)($sb['service_name'] ?? ''));
                $resId = cleanString($sb['resource_identifier'] ?? $ref, 190);

                if ($hasDH && (str_contains($sNameLow, 'domain') || str_contains($sNameLow, 'hosting') || str_contains($sNameLow, 'ssl'))) {
                    $pdo->prepare(
                        'INSERT INTO domain_hosting_records (subscription_id, client_id, domain_name, domain_expiry_date, hosting_expiry_date, dns_notes)
                         VALUES (:sid, :cid, :dom, :dexp, :hexp, :notes)
                         ON DUPLICATE KEY UPDATE subscription_id = VALUES(subscription_id), domain_expiry_date = VALUES(domain_expiry_date), dns_notes = VALUES(dns_notes)'
                    )->execute([
                        ':sid' => $realSubId, ':cid' => $realCid, ':dom' => $resId,
                        ':dexp' => $expDate, ':hexp' => $expDate, ':notes' => (string)($sb['notes'] ?? ''),
                    ]);
                } elseif ($hasEW && (str_contains($sNameLow, 'workspace') || str_contains($sNameLow, 'email') || str_contains($sNameLow, 'microsoft 365') || str_contains($sNameLow, 'zoho'))) {
                    $provider = str_contains($sNameLow, 'microsoft') ? 'Microsoft 365' : (str_contains($sNameLow, 'zoho') ? 'Zoho Mail' : 'Google Workspace');
                    $pdo->prepare(
                        'INSERT INTO email_workspace_accounts (subscription_id, client_id, provider, primary_domain, mailbox_count, renewal_date, notes)
                         VALUES (:sid, :cid, :prov, :dom, :lic, :rdate, :notes)
                         ON DUPLICATE KEY UPDATE subscription_id = VALUES(subscription_id), mailbox_count = VALUES(mailbox_count), renewal_date = VALUES(renewal_date)'
                    )->execute([
                        ':sid' => $realSubId, ':cid' => $realCid, ':prov' => $provider, ':dom' => $resId,
                        ':lic' => max(1, (int)($sb['licenses'] ?? 1)), ':rdate' => $expDate, ':notes' => (string)($sb['notes'] ?? ''),
                    ]);
                } elseif ($hasCS && (str_contains($sNameLow, 'aws') || str_contains($sNameLow, 'cloud') || str_contains($sNameLow, 'azure') || str_contains($sNameLow, 'gcp') || str_contains($sNameLow, 'vps') || str_contains($sNameLow, 'ec2'))) {
                    $provider = str_contains($sNameLow, 'azure') ? 'Azure' : (str_contains($sNameLow, 'gcp') ? 'Google Cloud' : 'AWS');
                    $mode = !empty($sb['usage_based']) ? 'Usage-Based' : 'Fixed';
                    $pdo->prepare(
                        'INSERT INTO cloud_service_accounts (subscription_id, client_id, provider, account_identifier, billing_mode, monthly_budget_inr, renewal_date, notes)
                         VALUES (:sid, :cid, :prov, :acct, :mode, :bud, :rdate, :notes)
                         ON DUPLICATE KEY UPDATE subscription_id = VALUES(subscription_id), billing_mode = VALUES(billing_mode), renewal_date = VALUES(renewal_date)'
                    )->execute([
                        ':sid' => $realSubId, ':cid' => $realCid, ':prov' => $provider, ':acct' => $resId,
                        ':mode' => $mode, ':bud' => (float)($sb['selling_price'] ?? 0), ':rdate' => $expDate, ':notes' => (string)($sb['notes'] ?? ''),
                    ]);
                }
            }
        }
    }

    // 8. AMC Contracts, Projects & Support Tickets
    if (isset($state['amcContracts']) && is_array($state['amcContracts'])) {
        $upAmc = $pdo->prepare(
            'INSERT INTO amc_contracts (contract_number, client_id, title, contract_type, start_date, end_date, renewal_date, amount, billing_frequency, billing_mode, covered_items, scope, sla, exclusions, assigned_staff, status, visits_json)
             VALUES (:no, :cid, :title, :type, :sd, :ed, :rd, :amt, :freq, :mode, :cov, :scope, :sla, :exc, :staff, :st, :visits)
             ON DUPLICATE KEY UPDATE title = VALUES(title), end_date = VALUES(end_date), renewal_date = VALUES(renewal_date),
               amount = VALUES(amount), status = VALUES(status), visits_json = VALUES(visits_json)'
        );
        foreach ($state['amcContracts'] as $amc) {
            $no = cleanString($amc['contract_number'] ?? '', 50);
            $realCid = $clientMap[(int)($amc['client_id'] ?? 0)] ?? null;
            if ($no === '' || !$realCid) continue;
            $upAmc->execute([
                ':no'     => $no, ':cid' => $realCid,
                ':title'  => cleanString($amc['title'] ?? '', 200),
                ':type'   => cleanString($amc['contract_type'] ?? 'General IT AMC', 60),
                ':sd'     => safeDateOrToday($amc['start_date'] ?? null),
                ':ed'     => safeDateOrToday($amc['end_date'] ?? null),
                ':rd'     => safeDateOrToday($amc['renewal_date'] ?? null),
                ':amt'    => (float)($amc['amount'] ?? 0),
                ':freq'   => cleanString($amc['billing_frequency'] ?? 'Annually', 30),
                ':mode'   => cleanString($amc['billing_mode'] ?? 'Independent', 30),
                ':cov'    => (string)($amc['covered_items'] ?? ''),
                ':scope'  => (string)($amc['scope'] ?? ''),
                ':sla'    => (string)($amc['sla'] ?? ''),
                ':exc'    => (string)($amc['exclusions'] ?? ''),
                ':staff'  => cleanString($amc['assigned_staff'] ?? '', 120),
                ':st'     => cleanString($amc['status'] ?? 'Active', 30),
                ':visits' => json_encode($amc['visits'] ?? [], JSON_UNESCAPED_UNICODE),
            ]);
        }
    }

    if (isset($state['projects']) && is_array($state['projects'])) {
        $upProj = $pdo->prepare(
            'INSERT INTO projects (reference_no, client_id, name, project_type, assigned_staff, start_date, expected_completion_date, actual_completion_date, project_value, status, tasks_json, notes)
             VALUES (:ref, :cid, :name, :type, :staff, :sd, :ecd, :acd, :val, :st, :tasks, :notes)
             ON DUPLICATE KEY UPDATE name = VALUES(name), status = VALUES(status), project_value = VALUES(project_value),
               tasks_json = VALUES(tasks_json), notes = VALUES(notes)'
        );
        foreach ($state['projects'] as $p) {
            $ref = cleanString($p['reference_no'] ?? '', 40);
            $realCid = $clientMap[(int)($p['client_id'] ?? 0)] ?? null;
            if ($ref === '' || !$realCid) continue;
            $upProj->execute([
                ':ref'   => $ref, ':cid' => $realCid,
                ':name'  => cleanString($p['name'] ?? '', 200),
                ':type'  => cleanString($p['project_type'] ?? 'IT Project', 100),
                ':staff' => cleanString($p['assigned_staff'] ?? '', 120),
                ':sd'    => safeDateOrNull($p['start_date'] ?? null),
                ':ecd'   => safeDateOrNull($p['expected_completion_date'] ?? null),
                ':acd'   => safeDateOrNull($p['actual_completion_date'] ?? null),
                ':val'   => (float)($p['value'] ?? 0),
                ':st'    => cleanString($p['status'] ?? 'New', 40),
                ':tasks' => json_encode($p['tasks'] ?? [], JSON_UNESCAPED_UNICODE),
                ':notes' => (string)($p['notes'] ?? ''),
            ]);
        }
    }

    if (isset($state['tickets']) && is_array($state['tickets'])) {
        $upTkt = $pdo->prepare(
            'INSERT INTO support_tickets (ticket_no, client_id, subject, priority, assigned_staff, status, resolution_notes)
             VALUES (:no, :cid, :subj, :prio, :staff, :st, :notes)
             ON DUPLICATE KEY UPDATE status = VALUES(status), priority = VALUES(priority), resolution_notes = VALUES(resolution_notes)'
        );
        foreach ($state['tickets'] as $t) {
            $no = cleanString($t['ticket_no'] ?? '', 40);
            $realCid = $clientMap[(int)($t['client_id'] ?? 0)] ?? null;
            if ($no === '' || !$realCid) continue;
            $prio = in_array($t['priority'] ?? 'Medium', ['Low', 'Medium', 'High', 'Urgent'], true) ? $t['priority'] : 'Medium';
            $upTkt->execute([
                ':no'    => $no, ':cid' => $realCid,
                ':subj'  => cleanString($t['subject'] ?? '', 200),
                ':prio'  => $prio,
                ':staff' => cleanString($t['assigned_staff'] ?? '', 120),
                ':st'    => cleanString($t['status'] ?? 'Open', 30),
                ':notes' => (string)($t['resolution_notes'] ?? ''),
            ]);
        }
    }

    // 9. Quotations, Invoices & Payments
    if (isset($state['quotations']) && is_array($state['quotations'])) {
        $upQt = $pdo->prepare(
            'INSERT INTO quotations (quotation_number, client_id, client_name, client_email, client_state_code, client_state_name, quote_date, valid_until, revision, is_gst, tax_inclusive, subtotal, tax_total, grand_total, status, scope_of_work, timeline, terms)
             VALUES (:no, :cid, :cn, :ce, :sc, :sn, :qd, :vu, :rev, :gst, :ti, :sub, :tax, :gt, :st, :scope, :tl, :terms)
             ON DUPLICATE KEY UPDATE status = VALUES(status), revision = VALUES(revision), subtotal = VALUES(subtotal),
               tax_total = VALUES(tax_total), grand_total = VALUES(grand_total)'
        );
        foreach ($state['quotations'] as $q) {
            $no = cleanString($q['quotation_number'] ?? '', 50);
            if ($no === '') continue;
            $upQt->execute([
                ':no'    => $no,
                ':cid'   => $clientMap[(int)($q['client_id'] ?? 0)] ?? null,
                ':cn'    => cleanString($q['client_name'] ?? 'Client', 200),
                ':ce'    => cleanString($q['client_email'] ?? '', 190),
                ':sc'    => cleanString($q['client_state_code'] ?? '33', 2),
                ':sn'    => cleanString($q['client_state_name'] ?? 'Tamil Nadu', 80),
                ':qd'    => safeDateOrToday($q['date'] ?? null),
                ':vu'    => safeDateOrToday($q['valid_until'] ?? null),
                ':rev'   => max(1, (int)($q['revision'] ?? 1)),
                ':gst'   => !empty($q['is_gst']) ? 1 : 0,
                ':ti'    => !empty($q['tax_inclusive']) ? 1 : 0,
                ':sub'   => (float)($q['subtotal'] ?? 0),
                ':tax'   => (float)($q['tax_total'] ?? 0),
                ':gt'    => (float)($q['grand_total'] ?? 0),
                ':st'    => cleanString($q['status'] ?? 'Draft', 35),
                ':scope' => (string)($q['scope_of_work'] ?? ''),
                ':tl'    => cleanString($q['timeline'] ?? '', 120),
                ':terms' => (string)($q['terms'] ?? ''),
            ]);
        }
    }

    $invMap = [];
    if (isset($state['invoices']) && is_array($state['invoices'])) {
        $upInv = $pdo->prepare(
            'INSERT INTO invoices (invoice_number, document_type, client_id, subscription_id, client_name, client_gstin, client_address, client_state_code, client_state_name, issue_date, due_date, is_gst, tax_inclusive, tax_type, management_fee, amc_fee, subtotal, cgst_amount, sgst_amount, igst_amount, tax_total, rounding, grand_total, amount_paid, balance_due, status, locked, notes, terms)
             VALUES (:no, :dt, :cid, :sid, :cn, :gstin, :addr, :sc, :sn, :id, :dd, :gst, :ti, :tt, :mf, :af, :sub, :cgst, :sgst, :igst, :tax, :rnd, :gt, :paid, :bal, :st, :lock, :notes, :terms)
             ON DUPLICATE KEY UPDATE amount_paid = VALUES(amount_paid), balance_due = VALUES(balance_due), status = VALUES(status), locked = VALUES(locked)'
        );
        $findInv = $pdo->prepare('SELECT id FROM invoices WHERE invoice_number = :no LIMIT 1');
        foreach ($state['invoices'] as $inv) {
            $no = cleanString($inv['invoice_number'] ?? '', 50);
            if ($no === '') continue;
            $tt = in_array($inv['tax_type'] ?? 'INTRA_STATE', ['INTRA_STATE', 'INTER_STATE', 'NON_GST'], true) ? $inv['tax_type'] : 'INTRA_STATE';
            $upInv->execute([
                ':no'    => $no,
                ':dt'    => cleanString($inv['document_type'] ?? 'GST Tax Invoice', 40),
                ':cid'   => $clientMap[(int)($inv['client_id'] ?? 0)] ?? null,
                ':sid'   => $subMap[(int)($inv['subscription_id'] ?? 0)] ?? null,
                ':cn'    => cleanString($inv['client_name'] ?? 'Client', 200),
                ':gstin' => cleanString($inv['client_gstin'] ?? '', 20),
                ':addr'  => (string)($inv['client_address'] ?? ''),
                ':sc'    => cleanString($inv['client_state_code'] ?? '33', 2),
                ':sn'    => cleanString($inv['client_state_name'] ?? 'Tamil Nadu', 80),
                ':id'    => safeDateOrToday($inv['issue_date'] ?? null),
                ':dd'    => safeDateOrToday($inv['due_date'] ?? null),
                ':gst'   => !empty($inv['is_gst']) ? 1 : 0,
                ':ti'    => !empty($inv['tax_inclusive']) ? 1 : 0,
                ':tt'    => $tt,
                ':mf'    => (float)($inv['management_fee'] ?? 0),
                ':af'    => (float)($inv['amc_fee'] ?? 0),
                ':sub'   => (float)($inv['subtotal'] ?? 0),
                ':cgst'  => (float)($inv['cgst_amount'] ?? 0),
                ':sgst'  => (float)($inv['sgst_amount'] ?? 0),
                ':igst'  => (float)($inv['igst_amount'] ?? 0),
                ':tax'   => (float)($inv['tax_total'] ?? 0),
                ':rnd'   => (float)($inv['rounding'] ?? 0),
                ':gt'    => (float)($inv['grand_total'] ?? 0),
                ':paid'  => (float)($inv['amount_paid'] ?? 0),
                ':bal'   => (float)($inv['balance_due'] ?? 0),
                ':st'    => cleanString($inv['status'] ?? 'Draft', 30),
                ':lock'  => !empty($inv['locked']) ? 1 : 0,
                ':notes' => (string)($inv['notes'] ?? ''),
                ':terms' => (string)($inv['terms'] ?? ''),
            ]);
            $findInv->execute([':no' => $no]);
            $invMap[(int)($inv['id'] ?? 0)] = (int)$findInv->fetchColumn();
        }
    }

    if (isset($state['payments']) && is_array($state['payments'])) {
        $insPay = $pdo->prepare(
            'INSERT IGNORE INTO payments (receipt_no, client_id, invoice_id, payment_date, amount, method, transaction_id, is_advance, notes, recorded_by)
             VALUES (:rno, :cid, :iid, :pd, :amt, :method, :txn, :adv, :notes, :by)'
        );
        foreach ($state['payments'] as $pay) {
            $rno = cleanString($pay['receipt_no'] ?? '', 50);
            $realCid = $clientMap[(int)($pay['client_id'] ?? 0)] ?? null;
            if ($rno === '' || !$realCid) continue;
            $insPay->execute([
                ':rno'    => $rno,
                ':cid'    => $realCid,
                ':iid'    => $invMap[(int)($pay['invoice_id'] ?? 0)] ?? null,
                ':pd'     => safeDateOrToday($pay['payment_date'] ?? null),
                ':amt'    => (float)($pay['amount'] ?? 0),
                ':method' => cleanString($pay['method'] ?? 'Bank transfer', 40),
                ':txn'    => cleanString($pay['transaction_id'] ?? '', 120),
                ':adv'    => !empty($pay['is_advance']) ? 1 : 0,
                ':notes'  => (string)($pay['notes'] ?? ''),
                ':by'     => cleanString($pay['recorded_by'] ?? $actorName, 120),
            ]);
        }
    }

    // 10. Notification Rules & Templates
    if (isset($state['notificationRules']) && is_array($state['notificationRules'])) {
        $upRule = $pdo->prepare(
            'INSERT INTO notification_rules (id, name, event_type, audience, channels_json, days_before_json, overdue_repeat_days, is_enabled)
             VALUES (:id, :name, :evt, :aud, :ch, :days, :rep, :en)
             ON DUPLICATE KEY UPDATE name = VALUES(name), channels_json = VALUES(channels_json), days_before_json = VALUES(days_before_json), is_enabled = VALUES(is_enabled)'
        );
        foreach ($state['notificationRules'] as $r) {
            $id = cleanString($r['id'] ?? '', 48);
            if ($id === '') continue;
            $aud = ($r['audience'] ?? 'internal') === 'client' ? 'client' : 'internal';
            $upRule->execute([
                ':id'   => $id, ':name' => cleanString($r['name'] ?? '', 160),
                ':evt'  => cleanString($r['event_type'] ?? 'renewal', 60),
                ':aud'  => $aud,
                ':ch'   => json_encode($r['channels'] ?? ['in_app'], JSON_UNESCAPED_UNICODE),
                ':days' => json_encode($r['days_before'] ?? [30, 7, 1], JSON_UNESCAPED_UNICODE),
                ':rep'  => max(1, (int)($r['overdue_repeat_days'] ?? 3)),
                ':en'   => !empty($r['enabled']) ? 1 : 0,
            ]);
        }
    }

    if (isset($state['notificationTemplates']) && is_array($state['notificationTemplates'])) {
        $upTpl = $pdo->prepare(
            'INSERT INTO notification_templates (id, name, channel, event_type, subject, body, approved_template_name)
             VALUES (:id, :name, :ch, :evt, :subj, :body, :atn)
             ON DUPLICATE KEY UPDATE name = VALUES(name), subject = VALUES(subject), body = VALUES(body), approved_template_name = VALUES(approved_template_name)'
        );
        foreach ($state['notificationTemplates'] as $t) {
            $id = cleanString($t['id'] ?? '', 48);
            if ($id === '') continue;
            $ch = ($t['channel'] ?? 'email') === 'whatsapp' ? 'whatsapp' : 'email';
            $upTpl->execute([
                ':id'   => $id, ':name' => cleanString($t['name'] ?? '', 160),
                ':ch'   => $ch, ':evt' => cleanString($t['event_type'] ?? 'renewal', 60),
                ':subj' => cleanString($t['subject'] ?? '', 220),
                ':body' => (string)($t['body'] ?? ''),
                ':atn'  => cleanString($t['approved_template_name'] ?? '', 120),
            ]);
        }
    }
}

function buildPublicProjection(array $fullState): array
{
    $company = is_array($fullState['company'] ?? null) ? $fullState['company'] : [];
    // Never expose bank details, invoice templates, GSTIN, or PAN on public endpoints
    unset($company['bankAccounts'], $company['invoiceTemplates'], $company['gstin'], $company['pan']);

    return [
        'theme'         => $fullState['theme'] ?? null,
        'company'       => $company,
        'navigation'    => $fullState['navigation'] ?? [],
        'footerColumns' => $fullState['footerColumns'] ?? [],
        'pages'         => array_values(array_filter($fullState['pages'] ?? [], static fn ($p) => ($p['status'] ?? '') === 'published')),
        'services'      => array_values(array_filter($fullState['services'] ?? [], static fn ($s) => !empty($s['published']))),
        'solutions'     => array_values(array_filter($fullState['solutions'] ?? [], static fn ($s) => !empty($s['published']))),
        'technologies'  => $fullState['technologies'] ?? [],
        'portfolio'     => array_values(array_filter($fullState['portfolio'] ?? [], static fn ($p) => !empty($p['published']) && !empty($p['approvedForPublic']))),
        'blogPosts'     => array_values(array_filter($fullState['blogPosts'] ?? [], static fn ($b) => ($b['status'] ?? '') === 'published')),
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
        if (!dbTableExists($pdo, 'workspace_store')) {
            sendJson(['initialized' => false, 'data' => null]);
        }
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
            'version'     => (int)$row['version'],
            'updated_at'  => $row['updated_at'],
            'data'        => buildPublicProjection($state),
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
            $state['enquiries'] = $enquiries;
            $state['integrations'] = [
                'smtp' => [
                    'enabled'               => !empty($config['smtp']['enabled']),
                    'host'                  => (string)($config['smtp']['host'] ?? ''),
                    'port'                  => (int)($config['smtp']['port'] ?? 587),
                    'encryption'            => (string)($config['smtp']['encryption'] ?? 'tls'),
                    'username'              => (string)($config['smtp']['user'] ?? ''),
                    'senderName'            => (string)($config['smtp']['from_name'] ?? 'codiCature'),
                    'senderEmail'           => (string)($config['smtp']['from_email'] ?? 'info@codicature.com'),
                    'replyTo'               => (string)($config['smtp']['from_email'] ?? 'info@codicature.com'),
                    'hasPasswordConfigured' => !empty($config['smtp']['pass']),
                ],
                'whatsapp' => [
                    'enabled'                 => !empty($config['whatsapp']['enabled']),
                    'businessAccountId'       => (string)($config['whatsapp']['business_account_id'] ?? ''),
                    'phoneNumberId'           => (string)($config['whatsapp']['phone_number_id'] ?? ''),
                    'hasTokenConfigured'      => !empty($config['whatsapp']['token']),
                    'webhookVerifyConfigured' => !empty($config['whatsapp']['webhook_verify']),
                    'fallbackClickToChat'     => true,
                ],
            ];
        }

        sendJson([
            'initialized'      => $state !== null,
            'version'          => $row ? (int)$row['version'] : 0,
            'updated_at'       => $row ? $row['updated_at'] : null,
            'timezone'         => $config['timezone'],
            'default_currency' => $config['default_currency'],
            'user'             => $actor,
            'data'             => $state,
        ]);
    }

    // 4. Authenticated One-Time Bootstrap Seed (never overwrites existing data)
    if ($method === 'POST' && $action === 'bootstrap_seed') {
        $actor = requireAuth();
        if (!empty($actor['must_change_password'])) {
            sendJson(['error' => 'Please change your temporary password before initializing data.'], 403);
        }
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
            ':by'   => $actor['username'],
        ]);
        syncNormalizedEntities($pdo, $state, $actor['username']);
        $pdo->commit();
        writeAuditLog($pdo, $actor, 'Bootstrap Seed', 'System', 'workspace_store', ['version' => 1]);
        sendJson(['ok' => true, 'version' => 1], 201);
    }

    // 5. Authenticated Transactional State Save (optimistic concurrency, non-destructive)
    if ($method === 'PUT' && $scope === 'admin') {
        $actor = requireAuth();
        if (!empty($actor['must_change_password'])) {
            sendJson(['error' => 'Please change your temporary password before making changes.'], 403);
        }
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
                'error'           => 'Workspace was updated by another session. Please refresh before saving.',
                'current_version' => $currentVer,
            ], 409);
        }

        $nextVer = $currentVer + 1;
        $pdo->prepare(
            'INSERT INTO workspace_store (id, version, payload_json, updated_by)
             VALUES (1, :ver, :json, :by)
             ON DUPLICATE KEY UPDATE version = VALUES(version), payload_json = VALUES(payload_json), updated_by = VALUES(updated_by)'
        )->execute([
            ':ver'  => $nextVer,
            ':json' => json_encode($state, JSON_UNESCAPED_UNICODE),
            ':by'   => $actor['username'],
        ]);

        syncNormalizedEntities($pdo, $state, $actor['username']);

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
