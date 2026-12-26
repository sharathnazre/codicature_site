<?php
declare(strict_types=1);

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = getDb();

try {
    // Public safe contact subset for the public website footer/about/quote pages
    if ($method === 'GET' && isset($_GET['public'])) {
        $row = $pdo->query(
            'SELECT brand_name, domain, email, phone, address, branch, state_code, state_name
             FROM business_settings WHERE id = 1 LIMIT 1'
        )->fetch();
        sendJson(['settings' => $row ?: []]);
    }

    // All full reads/writes require admin authentication
    requireAuth();

    if ($method === 'GET') {
        $row = $pdo->query('SELECT * FROM business_settings WHERE id = 1 LIMIT 1')->fetch();
        if (!$row) {
            sendJson(['error' => 'Business settings not initialized.'], 404);
        }
        $row['id'] = (int)$row['id'];
        $row['default_gst_rate'] = (float)$row['default_gst_rate'];
        sendJson(['settings' => $row]);
    }

    if ($method === 'PUT') {
        $b = getJsonBody();
        $legalName = cleanString($b['legal_name'] ?? '', 180);
        $brandName = cleanString($b['brand_name'] ?? 'codiCature', 100);
        $domain = cleanString($b['domain'] ?? 'codicature.com', 120);
        $email = cleanString($b['email'] ?? '', 190);
        $phone = cleanString($b['phone'] ?? '', 30);
        $gstin = strtoupper(cleanString($b['gstin'] ?? '', 20));
        $stateCode = str_pad(substr(preg_replace('/\D/', '', (string)($b['state_code'] ?? '33')), 0, 2), 2, '0', STR_PAD_LEFT);
        $stateName = cleanString($b['state_name'] ?? 'Tamil Nadu', 80);
        $address = cleanString($b['address'] ?? '', 500);
        $branch = cleanString($b['branch'] ?? '', 500);
        $bankName = cleanString($b['bank_name'] ?? '', 180);
        $accountNo = cleanString($b['account_no'] ?? '', 60);
        $ifsc = strtoupper(cleanString($b['ifsc'] ?? '', 20));
        $upiId = cleanString($b['upi_id'] ?? '', 120);
        $gstRate = max(0, min(28, (float)($b['default_gst_rate'] ?? 18)));
        $invoicePrefix = cleanString($b['invoice_prefix'] ?? 'CC', 20);
        $alertWindows = cleanString($b['alert_windows'] ?? '30,15,7,1', 40);

        if ($legalName === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            sendJson(['error' => 'Legal name and valid email are required.'], 400);
        }

        $stmt = $pdo->prepare(
            'INSERT INTO business_settings (
                id, legal_name, brand_name, domain, email, phone, gstin, state_code, state_name,
                address, branch, bank_name, account_no, ifsc, upi_id, default_gst_rate, invoice_prefix, alert_windows
             ) VALUES (
                1, :legal, :brand, :domain, :email, :phone, :gstin, :scode, :sname,
                :addr, :branch, :bank, :acct, :ifsc, :upi, :rate, :prefix, :windows
             )
             ON DUPLICATE KEY UPDATE
                legal_name = VALUES(legal_name),
                brand_name = VALUES(brand_name),
                domain = VALUES(domain),
                email = VALUES(email),
                phone = VALUES(phone),
                gstin = VALUES(gstin),
                state_code = VALUES(state_code),
                state_name = VALUES(state_name),
                address = VALUES(address),
                branch = VALUES(branch),
                bank_name = VALUES(bank_name),
                account_no = VALUES(account_no),
                ifsc = VALUES(ifsc),
                upi_id = VALUES(upi_id),
                default_gst_rate = VALUES(default_gst_rate),
                invoice_prefix = VALUES(invoice_prefix),
                alert_windows = VALUES(alert_windows)'
        );
        $stmt->execute([
            ':legal'   => $legalName,
            ':brand'   => $brandName,
            ':domain'  => $domain,
            ':email'   => $email,
            ':phone'   => $phone,
            ':gstin'   => $gstin,
            ':scode'   => $stateCode,
            ':sname'   => $stateName,
            ':addr'    => $address,
            ':branch'  => $branch,
            ':bank'    => $bankName,
            ':acct'    => $accountNo,
            ':ifsc'    => $ifsc,
            ':upi'     => $upiId,
            ':rate'    => $gstRate,
            ':prefix'  => $invoicePrefix,
            ':windows' => $alertWindows,
        ]);

        sendJson(['message' => 'Business settings saved.']);
    }

    sendJson(['error' => 'Method not allowed.'], 405);
} catch (Throwable $e) {
    error_log('codiCature settings error: ' . $e->getMessage());
    sendJson(['error' => 'Failed to process business settings.'], 500);
}
