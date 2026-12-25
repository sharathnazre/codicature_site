<?php
declare(strict_types=1);

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/auth_helper.php';

requireAuth();
$pdo = getDb();

try {
    $filter = cleanString($_GET['filter'] ?? 'all', 30);
    $rows = $pdo->query(
        'SELECT s.*, c.company_name, c.contact_person, c.email, c.phone, c.state_code, c.state_name, c.gstin
         FROM client_services s
         INNER JOIN clients c ON c.id = s.client_id
         ORDER BY s.expiry_date ASC'
    )->fetchAll();

    $today = new DateTime('today');
    $result = [];

    foreach ($rows as $row) {
        $expiry = DateTime::createFromFormat('Y-m-d', $row['expiry_date']);
        $daysRemaining = $expiry ? (int)$today->diff($expiry)->format('%r%a') : 0;
        $computedStatus = computeRenewalStatus($row['expiry_date'], $row['status']);

        $include = match ($filter) {
            'overdue' => $daysRemaining < 0 && $computedStatus !== 'Renewed',
            '1d'      => $daysRemaining >= 0 && $daysRemaining <= 1 && $computedStatus !== 'Renewed',
            '7d'      => $daysRemaining >= 0 && $daysRemaining <= 7 && $computedStatus !== 'Renewed',
            '15d'     => $daysRemaining >= 0 && $daysRemaining <= 15 && $computedStatus !== 'Renewed',
            '30d'     => $daysRemaining >= 0 && $daysRemaining <= 30 && $computedStatus !== 'Renewed',
            'active'  => $computedStatus === 'Active',
            'renewed' => $computedStatus === 'Renewed',
            default   => true,
        };

        if ($include) {
            $row['id'] = (int)$row['id'];
            $row['client_id'] = (int)$row['client_id'];
            $row['charge_inr'] = (float)$row['charge_inr'];
            $row['auto_renew'] = (bool)$row['auto_renew'];
            $row['days_remaining'] = $daysRemaining;
            $row['status'] = $computedStatus;
            $result[] = $row;
        }
    }

    sendJson(['renewals' => $result]);
} catch (Throwable $e) {
    error_log('codiCature renewals error: ' . $e->getMessage());
    sendJson(['error' => 'Failed to load renewals.'], 500);
}
