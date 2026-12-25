<?php
declare(strict_types=1);

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = $_GET['action'] ?? '';
$pdo = getDb();

try {
    // PUBLIC endpoint: Quote Request Form submission from codicature.com
    if ($method === 'POST' && $action !== 'convert') {
        $b = getJsonBody();

        // Simple honeypot check for basic bot mitigation
        if (!empty($b['website_url'])) {
            sendJson(['message' => 'Quote request received.'], 201);
        }

        $leadName = cleanString($b['lead_name'] ?? '', 140);
        $company = cleanString($b['company_name'] ?? '', 180);
        $email = cleanString($b['email'] ?? '', 190);
        $phone = cleanString($b['phone'] ?? '', 30);
        $stateCode = str_pad(substr(preg_replace('/\D/', '', (string)($b['state_code'] ?? '33')), 0, 2), 2, '0', STR_PAD_LEFT);
        $stateName = cleanString($b['state_name'] ?? 'Tamil Nadu', 80);
        $category = cleanString($b['service_category'] ?? '', 80);
        $scope = cleanString($b['project_scope'] ?? '', 3000);
        $budget = isset($b['estimated_budget']) && $b['estimated_budget'] !== '' ? max(0, (float)$b['estimated_budget']) : null;

        if ($leadName === '' || $company === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || $phone === '' || $scope === '') {
            sendJson(['error' => 'Please complete name, company, valid email, phone, and project scope.'], 400);
        }
        if (!in_array($category, getAllowedPillars(), true)) {
            sendJson(['error' => 'Please select a valid service category.'], 400);
        }

        $refNo = 'QT-' . date('Y') . '-' . strtoupper(substr(bin2hex(random_bytes(3)), 0, 5));

        $stmt = $pdo->prepare(
            'INSERT INTO quotations (reference_no, lead_name, company_name, email, phone, state_code, state_name, service_category, project_scope, estimated_budget, status)
             VALUES (:ref, :lead, :company, :email, :phone, :scode, :sname, :cat, :scope, :budget, :status)'
        );
        $stmt->execute([
            ':ref'     => $refNo,
            ':lead'    => $leadName,
            ':company' => $company,
            ':email'   => $email,
            ':phone'   => $phone,
            ':scode'   => $stateCode,
            ':sname'   => $stateName,
            ':cat'     => $category,
            ':scope'   => $scope,
            ':budget'  => $budget,
            ':status'  => 'New',
        ]);

        sendJson([
            'id' => (int)$pdo->lastInsertId(),
            'reference_no' => $refNo,
            'message' => 'Quote request submitted successfully.',
        ], 201);
    }

    // All remaining operations require admin authentication
    requireAuth();

    if ($method === 'GET') {
        $rows = $pdo->query('SELECT * FROM quotations ORDER BY created_at DESC')->fetchAll();
        foreach ($rows as &$r) {
            $r['id'] = (int)$r['id'];
            $r['estimated_budget'] = $r['estimated_budget'] !== null ? (float)$r['estimated_budget'] : null;
            $r['converted_client_id'] = $r['converted_client_id'] !== null ? (int)$r['converted_client_id'] : null;
        }
        sendJson(['quotations' => $rows]);
    }

    if ($method === 'POST' && $action === 'convert') {
        $b = getJsonBody();
        $id = (int)($b['id'] ?? 0);
        $stmt = $pdo->prepare('SELECT * FROM quotations WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $id]);
        $quote = $stmt->fetch();
        if (!$quote) {
            sendJson(['error' => 'Quotation not found.'], 404);
        }

        $pdo->beginTransaction();
        $insert = $pdo->prepare(
            "INSERT INTO clients (company_name, contact_person, email, phone, gstin, billing_address, city, state_code, state_name, status)
             VALUES (:company, :contact, :email, :phone, '', :address, '', :scode, :sname, 'Onboarding')"
        );
        $insert->execute([
            ':company' => $quote['company_name'],
            ':contact' => $quote['lead_name'],
            ':email'   => $quote['email'],
            ':phone'   => $quote['phone'],
            ':address' => $quote['state_name'],
            ':scode'   => $quote['state_code'],
            ':sname'   => $quote['state_name'],
        ]);
        $newClientId = (int)$pdo->lastInsertId();

        $upd = $pdo->prepare("UPDATE quotations SET status = 'Accepted', converted_client_id = :cid WHERE id = :id");
        $upd->execute([':cid' => $newClientId, ':id' => $id]);
        $pdo->commit();

        sendJson(['client_id' => $newClientId, 'message' => 'Lead converted to client registry.'], 201);
    }

    if ($method === 'PUT') {
        $b = getJsonBody();
        $id = (int)($b['id'] ?? $_GET['id'] ?? 0);
        if ($id <= 0) {
            sendJson(['error' => 'Valid quotation ID required.'], 400);
        }
        $allowedStatuses = ['New', 'Reviewed', 'Quoted', 'Accepted', 'Rejected'];
        $status = in_array($b['status'] ?? 'New', $allowedStatuses, true) ? $b['status'] : 'New';
        $notes = cleanString($b['internal_notes'] ?? '', 2000);
        $budget = isset($b['estimated_budget']) && $b['estimated_budget'] !== '' ? max(0, (float)$b['estimated_budget']) : null;

        $stmt = $pdo->prepare(
            'UPDATE quotations SET status = :status, internal_notes = :notes, estimated_budget = :budget WHERE id = :id'
        );
        $stmt->execute([
            ':status' => $status,
            ':notes'  => $notes,
            ':budget' => $budget,
            ':id'     => $id,
        ]);
        sendJson(['message' => 'Quotation updated.']);
    }

    if ($method === 'DELETE') {
        $id = (int)($_GET['id'] ?? (getJsonBody()['id'] ?? 0));
        if ($id <= 0) {
            sendJson(['error' => 'Valid quotation ID required.'], 400);
        }
        $stmt = $pdo->prepare('DELETE FROM quotations WHERE id = :id');
        $stmt->execute([':id' => $id]);
        sendJson(['message' => 'Quotation deleted.']);
    }

    sendJson(['error' => 'Method not allowed.'], 405);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('codiCature quotations error: ' . $e->getMessage());
    sendJson(['error' => 'Quotation operation failed.'], 500);
}
