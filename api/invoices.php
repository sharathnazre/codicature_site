<?php
declare(strict_types=1);

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/auth_helper.php';

requireAuth();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = getDb();
$config = require __DIR__ . '/config.php';
$sellerStateCode = $config['seller']['state_code'] ?? '33';

function generateInvoiceNumber(PDO $pdo): string
{
    $year = (int)date('Y');
    $month = (int)date('n');
    $fyStart = $month >= 4 ? $year : $year - 1;
    $fyShort = substr((string)($fyStart + 1), -2);
    $prefix = sprintf('CC/%d-%s/', $fyStart, $fyShort);

    $stmt = $pdo->prepare('SELECT COUNT(*) FROM invoices WHERE invoice_number LIKE :prefix');
    $stmt->execute([':prefix' => $prefix . '%']);
    $next = ((int)$stmt->fetchColumn()) + 1;
    return $prefix . str_pad((string)$next, 3, '0', STR_PAD_LEFT);
}

try {
    if ($method === 'GET') {
        $invoices = $pdo->query('SELECT * FROM invoices ORDER BY issue_date DESC, id DESC')->fetchAll();
        $items = $pdo->query('SELECT * FROM invoice_items ORDER BY id ASC')->fetchAll();
        $byInvoice = [];
        foreach ($items as $item) {
            $item['id'] = (int)$item['id'];
            $item['invoice_id'] = (int)$item['invoice_id'];
            $item['quantity'] = (float)$item['quantity'];
            $item['unit_price'] = (float)$item['unit_price'];
            $item['amount'] = (float)$item['amount'];
            $byInvoice[$item['invoice_id']][] = $item;
        }
        foreach ($invoices as &$inv) {
            $inv['id'] = (int)$inv['id'];
            $inv['client_id'] = $inv['client_id'] !== null ? (int)$inv['client_id'] : null;
            $inv['subtotal'] = (float)$inv['subtotal'];
            $inv['cgst_rate'] = (float)$inv['cgst_rate'];
            $inv['cgst_amount'] = (float)$inv['cgst_amount'];
            $inv['sgst_rate'] = (float)$inv['sgst_rate'];
            $inv['sgst_amount'] = (float)$inv['sgst_amount'];
            $inv['igst_rate'] = (float)$inv['igst_rate'];
            $inv['igst_amount'] = (float)$inv['igst_amount'];
            $inv['total_amount'] = (float)$inv['total_amount'];
            $inv['items'] = $byInvoice[$inv['id']] ?? [];
        }
        sendJson(['invoices' => $invoices]);
    }

    if ($method === 'POST') {
        $b = getJsonBody();
        $clientId = isset($b['client_id']) && (int)$b['client_id'] > 0 ? (int)$b['client_id'] : null;
        $clientName = cleanString($b['client_name'] ?? '', 180);
        $clientGstin = strtoupper(cleanString($b['client_gstin'] ?? '', 20));
        $clientStateCode = str_pad(substr(preg_replace('/\D/', '', (string)($b['client_state_code'] ?? '33')), 0, 2), 2, '0', STR_PAD_LEFT);
        $clientStateName = cleanString($b['client_state_name'] ?? 'Tamil Nadu', 80);
        $clientAddress = cleanString($b['client_address'] ?? '', 1000);
        $issueDate = cleanString($b['issue_date'] ?? date('Y-m-d'), 10);
        $dueDate = cleanString($b['due_date'] ?? date('Y-m-d', strtotime('+15 days')), 10);
        $status = in_array($b['status'] ?? 'Draft', ['Draft', 'Sent', 'Paid', 'Overdue'], true) ? $b['status'] : 'Draft';
        $notes = cleanString($b['notes'] ?? '', 1000);
        $items = is_array($b['items'] ?? null) ? $b['items'] : [];

        if ($clientName === '' || count($items) === 0 || !isValidDateString($issueDate) || !isValidDateString($dueDate)) {
            sendJson(['error' => 'Client name, valid dates, and at least one line item are required.'], 400);
        }

        $subtotal = 0.0;
        $cleanItems = [];
        foreach ($items as $item) {
            $desc = cleanString($item['description'] ?? '', 255);
            $sac = cleanString($item['sac_code'] ?? '998314', 10);
            $qty = max(0.01, (float)($item['quantity'] ?? 1));
            $unit = max(0, (float)($item['unit_price'] ?? 0));
            $amount = round($qty * $unit, 2);
            if ($desc === '') {
                continue;
            }
            $subtotal += $amount;
            $cleanItems[] = ['desc' => $desc, 'sac' => $sac, 'qty' => $qty, 'unit' => $unit, 'amount' => $amount];
        }

        if (count($cleanItems) === 0) {
            sendJson(['error' => 'Provide at least one valid line item.'], 400);
        }

        $isIntraState = $clientStateCode === $sellerStateCode;
        $taxType = $isIntraState ? 'INTRA_STATE' : 'INTER_STATE';
        $cgstRate = $isIntraState ? 9.0 : 0.0;
        $sgstRate = $isIntraState ? 9.0 : 0.0;
        $igstRate = $isIntraState ? 0.0 : 18.0;
        $cgstAmt = $isIntraState ? round($subtotal * 0.09, 2) : 0.0;
        $sgstAmt = $isIntraState ? round($subtotal * 0.09, 2) : 0.0;
        $igstAmt = $isIntraState ? 0.0 : round($subtotal * 0.18, 2);
        $total = round($subtotal + $cgstAmt + $sgstAmt + $igstAmt, 2);

        $invoiceNo = generateInvoiceNumber($pdo);

        $pdo->beginTransaction();
        $stmt = $pdo->prepare(
            'INSERT INTO invoices (
                invoice_number, client_id, client_name, client_gstin, client_state_code, client_state_name,
                client_address, issue_date, due_date, tax_type, subtotal,
                cgst_rate, cgst_amount, sgst_rate, sgst_amount, igst_rate, igst_amount,
                total_amount, status, notes, paid_at
             ) VALUES (
                :invno, :cid, :cname, :gstin, :scode, :sname,
                :addr, :issue, :due, :ttype, :sub,
                :cr, :ca, :sr, :sa, :ir, :ia,
                :total, :status, :notes, :paid_at
             )'
        );
        $stmt->execute([
            ':invno'   => $invoiceNo,
            ':cid'     => $clientId,
            ':cname'   => $clientName,
            ':gstin'   => $clientGstin,
            ':scode'   => $clientStateCode,
            ':sname'   => $clientStateName,
            ':addr'    => $clientAddress,
            ':issue'   => $issueDate,
            ':due'     => $dueDate,
            ':ttype'   => $taxType,
            ':sub'     => $subtotal,
            ':cr'      => $cgstRate,
            ':ca'      => $cgstAmt,
            ':sr'      => $sgstRate,
            ':sa'      => $sgstAmt,
            ':ir'      => $igstRate,
            ':ia'      => $igstAmt,
            ':total'   => $total,
            ':status'  => $status,
            ':notes'   => $notes,
            ':paid_at' => $status === 'Paid' ? date('Y-m-d H:i:s') : null,
        ]);
        $invoiceId = (int)$pdo->lastInsertId();

        $itemStmt = $pdo->prepare(
            'INSERT INTO invoice_items (invoice_id, description, sac_code, quantity, unit_price, amount)
             VALUES (:iid, :desc, :sac, :qty, :unit, :amt)'
        );
        foreach ($cleanItems as $ci) {
            $itemStmt->execute([
                ':iid'  => $invoiceId,
                ':desc' => $ci['desc'],
                ':sac'  => $ci['sac'],
                ':qty'  => $ci['qty'],
                ':unit' => $ci['unit'],
                ':amt'  => $ci['amount'],
            ]);
        }
        $pdo->commit();

        sendJson(['id' => $invoiceId, 'invoice_number' => $invoiceNo, 'total_amount' => $total], 201);
    }

    if ($method === 'PUT') {
        $b = getJsonBody();
        $id = (int)($b['id'] ?? $_GET['id'] ?? 0);
        if ($id <= 0) {
            sendJson(['error' => 'Valid invoice ID required.'], 400);
        }
        $status = in_array($b['status'] ?? 'Draft', ['Draft', 'Sent', 'Paid', 'Overdue'], true) ? $b['status'] : 'Draft';
        $payRef = cleanString($b['payment_reference'] ?? '', 120);
        $notes = cleanString($b['notes'] ?? '', 1000);
        $paidAt = $status === 'Paid' ? date('Y-m-d H:i:s') : null;

        $stmt = $pdo->prepare(
            'UPDATE invoices SET status = :status, payment_reference = :ref, notes = :notes, paid_at = COALESCE(paid_at, :paid_at) WHERE id = :id'
        );
        $stmt->execute([
            ':status'  => $status,
            ':ref'     => $payRef,
            ':notes'   => $notes,
            ':paid_at' => $paidAt,
            ':id'      => $id,
        ]);
        sendJson(['message' => 'Invoice updated.']);
    }

    if ($method === 'DELETE') {
        $id = (int)($_GET['id'] ?? (getJsonBody()['id'] ?? 0));
        if ($id <= 0) {
            sendJson(['error' => 'Valid invoice ID required.'], 400);
        }
        $stmt = $pdo->prepare('DELETE FROM invoices WHERE id = :id');
        $stmt->execute([':id' => $id]);
        sendJson(['message' => 'Invoice deleted.']);
    }

    sendJson(['error' => 'Method not allowed.'], 405);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('codiCature invoices error: ' . $e->getMessage());
    sendJson(['error' => 'Invoice operation failed.'], 500);
}
