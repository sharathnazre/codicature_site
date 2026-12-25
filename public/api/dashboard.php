<?php
declare(strict_types=1);

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/auth_helper.php';

requireAuth();
$pdo = getDb();

try {
    $activeClients = (int)$pdo->query("SELECT COUNT(*) FROM clients WHERE status = 'Active'")->fetchColumn();
    $servicesRows = $pdo->query('SELECT id, pillar, billing_cycle, charge_inr, expiry_date, status FROM client_services')->fetchAll();

    $activeAnnualServices = 0;
    $totalArr = 0.0;
    $upcoming30 = 0;
    $buckets = [
        'overdue' => 0,
        'days_1'  => 0,
        'days_7'  => 0,
        'days_15' => 0,
        'days_30' => 0,
    ];
    $pillarArr = [];
    foreach (getAllowedPillars() as $pillar) {
        $pillarArr[$pillar] = 0.0;
    }

    $today = new DateTime('today');
    foreach ($servicesRows as $row) {
        if ($row['billing_cycle'] === 'Annual') {
            $activeAnnualServices++;
        }
        $charge = (float)$row['charge_inr'];
        $annualized = match ($row['billing_cycle']) {
            'Monthly'   => $charge * 12,
            'Quarterly' => $charge * 4,
            default     => $charge,
        };
        $totalArr += $annualized;
        $pillarArr[$row['pillar']] = ($pillarArr[$row['pillar']] ?? 0.0) + $annualized;

        $expiry = DateTime::createFromFormat('Y-m-d', $row['expiry_date']);
        if ($expiry && $row['status'] !== 'Renewed') {
            $diff = (int)$today->diff($expiry)->format('%r%a');
            if ($diff < 0) {
                $buckets['overdue']++;
            } elseif ($diff <= 1) {
                $buckets['days_1']++;
                $upcoming30++;
            } elseif ($diff <= 7) {
                $buckets['days_7']++;
                $upcoming30++;
            } elseif ($diff <= 15) {
                $buckets['days_15']++;
                $upcoming30++;
            } elseif ($diff <= 30) {
                $buckets['days_30']++;
                $upcoming30++;
            }
        }
    }

    $pendingQuotes = (int)$pdo->query("SELECT COUNT(*) FROM quotations WHERE status IN ('New', 'Reviewed', 'Quoted')")->fetchColumn();
    $paidInvoices = (int)$pdo->query("SELECT COUNT(*) FROM invoices WHERE status = 'Paid'")->fetchColumn();
    $paidRevenue = (float)$pdo->query("SELECT COALESCE(SUM(total_amount), 0) FROM invoices WHERE status = 'Paid'")->fetchColumn();

    sendJson([
        'kpis' => [
            'active_clients'         => $activeClients,
            'active_annual_services' => $activeAnnualServices,
            'upcoming_renewals_30'   => $upcoming30,
            'total_arr_inr'          => round($totalArr, 2),
            'pending_quotations'     => $pendingQuotes,
            'paid_gst_invoices'      => $paidInvoices,
            'paid_revenue_inr'       => round($paidRevenue, 2),
        ],
        'expiry_buckets' => $buckets,
        'pillar_arr'     => $pillarArr,
    ]);
} catch (Throwable $e) {
    error_log('codiCature dashboard error: ' . $e->getMessage());
    sendJson(['error' => 'Failed to load dashboard summary.'], 500);
}
