<?php
declare(strict_types=1);

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/auth_helper.php';

requireAuth();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = getDb();

try {
    if ($method === 'GET') {
        $id = isset($_GET['id']) ? (int)$_GET['id'] : 0;
        if ($id > 0) {
            $stmt = $pdo->prepare('SELECT * FROM clients WHERE id = :id LIMIT 1');
            $stmt->execute([':id' => $id]);
            $client = $stmt->fetch();
            if (!$client) {
                sendJson(['error' => 'Client not found.'], 404);
            }
            $sStmt = $pdo->prepare('SELECT * FROM client_services WHERE client_id = :cid ORDER BY expiry_date ASC');
            $sStmt->execute([':cid' => $id]);
            $client['services'] = $sStmt->fetchAll();
            sendJson(['client' => $client]);
        }

        $clients = $pdo->query('SELECT * FROM clients ORDER BY company_name ASC')->fetchAll();
        $services = $pdo->query('SELECT * FROM client_services ORDER BY expiry_date ASC')->fetchAll();
        $grouped = [];
        foreach ($services as $svc) {
            $svc['status'] = computeRenewalStatus($svc['expiry_date'], $svc['status']);
            $grouped[(int)$svc['client_id']][] = $svc;
        }
        foreach ($clients as &$client) {
            $client['id'] = (int)$client['id'];
            $client['services'] = $grouped[$client['id']] ?? [];
        }
        sendJson(['clients' => $clients]);
    }

    if ($method === 'POST') {
        $b = getJsonBody();
        $company = cleanString($b['company_name'] ?? '', 180);
        $contact = cleanString($b['contact_person'] ?? '', 140);
        $email = cleanString($b['email'] ?? '', 190);
        $phone = cleanString($b['phone'] ?? '', 30);
        $gstin = strtoupper(cleanString($b['gstin'] ?? '', 20));
        $address = cleanString($b['billing_address'] ?? '', 1000);
        $city = cleanString($b['city'] ?? '', 100);
        $stateCode = preg_replace('/\D/', '', (string)($b['state_code'] ?? '33'));
        $stateCode = str_pad(substr($stateCode, 0, 2), 2, '0', STR_PAD_LEFT);
        $stateName = cleanString($b['state_name'] ?? 'Tamil Nadu', 80);
        $status = in_array($b['status'] ?? 'Active', ['Active', 'Inactive', 'Onboarding'], true) ? $b['status'] : 'Active';

        if ($company === '' || $contact === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            sendJson(['error' => 'Company name, contact person, and valid email are required.'], 400);
        }

        $stmt = $pdo->prepare(
            'INSERT INTO clients (company_name, contact_person, email, phone, gstin, billing_address, city, state_code, state_name, status)
             VALUES (:company, :contact, :email, :phone, :gstin, :address, :city, :scode, :sname, :status)'
        );
        $stmt->execute([
            ':company' => $company,
            ':contact' => $contact,
            ':email'   => $email,
            ':phone'   => $phone,
            ':gstin'   => $gstin,
            ':address' => $address,
            ':city'    => $city,
            ':scode'   => $stateCode,
            ':sname'   => $stateName,
            ':status'  => $status,
        ]);

        sendJson(['id' => (int)$pdo->lastInsertId(), 'message' => 'Client added.'], 201);
    }

    if ($method === 'PUT') {
        $b = getJsonBody();
        $id = (int)($b['id'] ?? $_GET['id'] ?? 0);
        if ($id <= 0) {
            sendJson(['error' => 'Valid client ID is required.'], 400);
        }

        $company = cleanString($b['company_name'] ?? '', 180);
        $contact = cleanString($b['contact_person'] ?? '', 140);
        $email = cleanString($b['email'] ?? '', 190);
        $phone = cleanString($b['phone'] ?? '', 30);
        $gstin = strtoupper(cleanString($b['gstin'] ?? '', 20));
        $address = cleanString($b['billing_address'] ?? '', 1000);
        $city = cleanString($b['city'] ?? '', 100);
        $stateCode = str_pad(substr(preg_replace('/\D/', '', (string)($b['state_code'] ?? '33')), 0, 2), 2, '0', STR_PAD_LEFT);
        $stateName = cleanString($b['state_name'] ?? 'Tamil Nadu', 80);
        $status = in_array($b['status'] ?? 'Active', ['Active', 'Inactive', 'Onboarding'], true) ? $b['status'] : 'Active';

        if ($company === '' || $contact === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            sendJson(['error' => 'Company name, contact person, and valid email are required.'], 400);
        }

        $stmt = $pdo->prepare(
            'UPDATE clients
             SET company_name = :company, contact_person = :contact, email = :email, phone = :phone,
                 gstin = :gstin, billing_address = :address, city = :city, state_code = :scode,
                 state_name = :sname, status = :status
             WHERE id = :id'
        );
        $stmt->execute([
            ':company' => $company,
            ':contact' => $contact,
            ':email'   => $email,
            ':phone'   => $phone,
            ':gstin'   => $gstin,
            ':address' => $address,
            ':city'    => $city,
            ':scode'   => $stateCode,
            ':sname'   => $stateName,
            ':status'  => $status,
            ':id'      => $id,
        ]);

        sendJson(['message' => 'Client updated.']);
    }

    if ($method === 'DELETE') {
        $id = (int)($_GET['id'] ?? (getJsonBody()['id'] ?? 0));
        if ($id <= 0) {
            sendJson(['error' => 'Valid client ID is required.'], 400);
        }
        $stmt = $pdo->prepare('DELETE FROM clients WHERE id = :id');
        $stmt->execute([':id' => $id]);
        sendJson(['message' => 'Client deleted.']);
    }

    sendJson(['error' => 'Method not allowed.'], 405);
} catch (Throwable $e) {
    error_log('codiCature clients error: ' . $e->getMessage());
    sendJson(['error' => 'Client registry operation failed.'], 500);
}
