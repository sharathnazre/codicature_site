<?php
declare(strict_types=1);

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/auth_helper.php';

requireAuth();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = $_GET['action'] ?? '';
$pdo = getDb();

try {
    if ($method === 'GET') {
        $clientId = isset($_GET['client_id']) ? (int)$_GET['client_id'] : 0;
        if ($clientId > 0) {
            $stmt = $pdo->prepare('SELECT * FROM client_services WHERE client_id = :cid ORDER BY expiry_date ASC');
            $stmt->execute([':cid' => $clientId]);
            $rows = $stmt->fetchAll();
        } else {
            $rows = $pdo->query(
                'SELECT s.*, c.company_name
                 FROM client_services s
                 INNER JOIN clients c ON c.id = s.client_id
                 ORDER BY s.expiry_date ASC'
            )->fetchAll();
        }
        foreach ($rows as &$r) {
            $r['id'] = (int)$r['id'];
            $r['client_id'] = (int)$r['client_id'];
            $r['charge_inr'] = (float)$r['charge_inr'];
            $r['auto_renew'] = (bool)$r['auto_renew'];
            $r['status'] = computeRenewalStatus($r['expiry_date'], $r['status']);
        }
        sendJson(['services' => $rows]);
    }

    if ($method === 'POST' && $action === 'renew') {
        $b = getJsonBody();
        $id = (int)($b['id'] ?? 0);
        if ($id <= 0) {
            sendJson(['error' => 'Valid service ID is required.'], 400);
        }
        $stmt = $pdo->prepare('SELECT id, expiry_date, billing_cycle FROM client_services WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $id]);
        $svc = $stmt->fetch();
        if (!$svc) {
            sendJson(['error' => 'Service not found.'], 404);
        }

        $baseDate = DateTime::createFromFormat('Y-m-d', $svc['expiry_date']) ?: new DateTime('today');
        $today = new DateTime('today');
        if ($baseDate < $today) {
            $baseDate = clone $today;
        }

        match ($svc['billing_cycle']) {
            'Monthly'   => $baseDate->modify('+1 month'),
            'Quarterly' => $baseDate->modify('+3 months'),
            default     => $baseDate->modify('+1 year'),
        };

        $newExpiry = $baseDate->format('Y-m-d');
        $update = $pdo->prepare(
            "UPDATE client_services
             SET expiry_date = :exp, status = 'Renewed', last_renewed_at = CURDATE()
             WHERE id = :id"
        );
        $update->execute([':exp' => $newExpiry, ':id' => $id]);
        sendJson(['message' => 'Service renewed.', 'expiry_date' => $newExpiry]);
    }

    if ($method === 'POST') {
        $b = getJsonBody();
        $clientId = (int)($b['client_id'] ?? 0);
        $pillar = cleanString($b['pillar'] ?? '', 80);
        $name = cleanString($b['service_name'] ?? '', 180);
        $desc = cleanString($b['description'] ?? '', 1000);
        $start = cleanString($b['start_date'] ?? '', 10);
        $expiry = cleanString($b['expiry_date'] ?? '', 10);
        $cycle = in_array($b['billing_cycle'] ?? 'Annual', ['Annual', 'Quarterly', 'Monthly'], true) ? $b['billing_cycle'] : 'Annual';
        $charge = max(0, (float)($b['charge_inr'] ?? 0));
        $sac = cleanString($b['sac_code'] ?? '998314', 10);
        $autoRenew = !empty($b['auto_renew']) ? 1 : 0;

        if ($clientId <= 0 || $name === '' || !in_array($pillar, getAllowedPillars(), true)) {
            sendJson(['error' => 'Valid client, pillar, and service name are required.'], 400);
        }
        if (!isValidDateString($start) || !isValidDateString($expiry)) {
            sendJson(['error' => 'Start and expiry dates must use YYYY-MM-DD format.'], 400);
        }

        $status = computeRenewalStatus($expiry, 'Active');
        $stmt = $pdo->prepare(
            'INSERT INTO client_services (client_id, pillar, service_name, description, start_date, expiry_date, billing_cycle, charge_inr, sac_code, auto_renew, status)
             VALUES (:cid, :pillar, :name, :desc, :start, :exp, :cycle, :charge, :sac, :auto, :status)'
        );
        $stmt->execute([
            ':cid'    => $clientId,
            ':pillar' => $pillar,
            ':name'   => $name,
            ':desc'   => $desc,
            ':start'  => $start,
            ':exp'    => $expiry,
            ':cycle'  => $cycle,
            ':charge' => $charge,
            ':sac'    => $sac,
            ':auto'   => $autoRenew,
            ':status' => $status,
        ]);

        sendJson(['id' => (int)$pdo->lastInsertId(), 'message' => 'Service mapped to client.'], 201);
    }

    if ($method === 'PUT') {
        $b = getJsonBody();
        $id = (int)($b['id'] ?? $_GET['id'] ?? 0);
        $pillar = cleanString($b['pillar'] ?? '', 80);
        $name = cleanString($b['service_name'] ?? '', 180);
        $desc = cleanString($b['description'] ?? '', 1000);
        $start = cleanString($b['start_date'] ?? '', 10);
        $expiry = cleanString($b['expiry_date'] ?? '', 10);
        $cycle = in_array($b['billing_cycle'] ?? 'Annual', ['Annual', 'Quarterly', 'Monthly'], true) ? $b['billing_cycle'] : 'Annual';
        $charge = max(0, (float)($b['charge_inr'] ?? 0));
        $sac = cleanString($b['sac_code'] ?? '998314', 10);
        $autoRenew = !empty($b['auto_renew']) ? 1 : 0;

        if ($id <= 0 || $name === '' || !in_array($pillar, getAllowedPillars(), true)) {
            sendJson(['error' => 'Valid service ID, pillar, and name are required.'], 400);
        }
        if (!isValidDateString($start) || !isValidDateString($expiry)) {
            sendJson(['error' => 'Start and expiry dates must use YYYY-MM-DD format.'], 400);
        }

        $status = computeRenewalStatus($expiry, cleanString($b['status'] ?? 'Active', 20));
        $stmt = $pdo->prepare(
            'UPDATE client_services
             SET pillar = :pillar, service_name = :name, description = :desc, start_date = :start,
                 expiry_date = :exp, billing_cycle = :cycle, charge_inr = :charge, sac_code = :sac,
                 auto_renew = :auto, status = :status
             WHERE id = :id'
        );
        $stmt->execute([
            ':pillar' => $pillar,
            ':name'   => $name,
            ':desc'   => $desc,
            ':start'  => $start,
            ':exp'    => $expiry,
            ':cycle'  => $cycle,
            ':charge' => $charge,
            ':sac'    => $sac,
            ':auto'   => $autoRenew,
            ':status' => $status,
            ':id'     => $id,
        ]);

        sendJson(['message' => 'Service updated.']);
    }

    if ($method === 'DELETE') {
        $id = (int)($_GET['id'] ?? (getJsonBody()['id'] ?? 0));
        if ($id <= 0) {
            sendJson(['error' => 'Valid service ID is required.'], 400);
        }
        $stmt = $pdo->prepare('DELETE FROM client_services WHERE id = :id');
        $stmt->execute([':id' => $id]);
        sendJson(['message' => 'Service deleted.']);
    }

    sendJson(['error' => 'Method not allowed.'], 405);
} catch (Throwable $e) {
    error_log('codiCature services error: ' . $e->getMessage());
    sendJson(['error' => 'Service operation failed.'], 500);
}
