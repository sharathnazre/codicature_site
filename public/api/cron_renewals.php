<?php
declare(strict_types=1);

/**
 * codiCature Automated Renewal Scanner (Hostinger Cron Job)
 *
 * Recommended Hostinger hPanel Cron Command (daily at 09:00 IST):
 *   /usr/bin/php /home/u123456789/domains/codicature.com/public_html/api/cron_renewals.php
 *
 * HTTP execution is disabled unless CODICATURE_CRON_SECRET is set and sent
 * via the X-Cron-Secret header (or called with a valid admin Bearer token).
 */

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth_helper.php';

$isCli = PHP_SAPI === 'cli';

if (!$isCli) {
    require_once __DIR__ . '/cors.php';
    $config = require __DIR__ . '/config.php';
    $expectedSecret = (string)($config['cron_secret'] ?? '');
    $providedSecret = (string)($_SERVER['HTTP_X_CRON_SECRET'] ?? '');

    if ($expectedSecret !== '' && hash_equals($expectedSecret, $providedSecret)) {
        // Authorized via secret header
    } else {
        requireAuth();
    }
}

$pdo = getDb();
$today = new DateTime('today');
$windows = [30, 15, 7, 1];
$loggedCount = 0;
$updatedCount = 0;

try {
    $services = $pdo->query(
        'SELECT s.id, s.client_id, s.service_name, s.expiry_date, s.charge_inr, s.auto_renew, s.status,
                c.company_name, c.contact_person, c.email, c.phone
         FROM client_services s
         INNER JOIN clients c ON c.id = s.client_id'
    )->fetchAll();

    $updateStatusStmt = $pdo->prepare('UPDATE client_services SET status = :status WHERE id = :id');
    $checkDupStmt = $pdo->prepare(
        'SELECT COUNT(*) FROM notification_logs
         WHERE service_id = :sid AND trigger_window = :win AND DATE(sent_at) = CURDATE()'
    );
    $insertLogStmt = $pdo->prepare(
        'INSERT INTO notification_logs (service_id, client_id, channel, recipient, subject, message, trigger_window, status)
         VALUES (:sid, :cid, :channel, :recipient, :subject, :message, :win, :status)'
    );

    foreach ($services as $svc) {
        if ($svc['status'] === 'Renewed') {
            continue;
        }
        $expiry = DateTime::createFromFormat('Y-m-d', $svc['expiry_date']);
        if (!$expiry) {
            continue;
        }
        $daysRemaining = (int)$today->diff($expiry)->format('%r%a');
        $newStatus = $daysRemaining < 0 ? 'Overdue' : ($daysRemaining <= 30 ? 'Expiring Soon' : 'Active');

        if ($newStatus !== $svc['status']) {
            $updateStatusStmt->execute([':status' => $newStatus, ':id' => (int)$svc['id']]);
            $updatedCount++;
        }

        if (!(int)$svc['auto_renew']) {
            continue;
        }

        $triggerLabel = null;
        if ($daysRemaining < 0 && ($daysRemaining === -1 || $daysRemaining % 7 === 0)) {
            $triggerLabel = 'Overdue';
        } elseif (in_array($daysRemaining, $windows, true)) {
            $triggerLabel = $daysRemaining === 1 ? '1 Day' : $daysRemaining . ' Days';
        }

        if ($triggerLabel === null) {
            continue;
        }

        $checkDupStmt->execute([':sid' => (int)$svc['id'], ':win' => $triggerLabel]);
        if ((int)$checkDupStmt->fetchColumn() > 0) {
            continue;
        }

        $chargeFormatted = number_format((float)$svc['charge_inr'], 0, '.', ',');
        $subject = "[$triggerLabel] Renewal Alert — {$svc['service_name']}";
        $message = sprintf(
            'Hi %s, your codiCature service "%s" for %s (Rs. %s + GST) has renewal status: %s (expiry: %s).',
            $svc['contact_person'],
            $svc['service_name'],
            $svc['company_name'],
            $chargeFormatted,
            $triggerLabel,
            $svc['expiry_date']
        );

        $insertLogStmt->execute([
            ':sid'       => (int)$svc['id'],
            ':cid'       => (int)$svc['client_id'],
            ':channel'   => 'System',
            ':recipient' => $svc['email'],
            ':subject'   => $subject,
            ':message'   => $message,
            ':win'       => $triggerLabel,
            ':status'    => 'Logged',
        ]);
        $loggedCount++;
    }

    $summary = [
        'ok' => true,
        'statuses_updated' => $updatedCount,
        'notifications_logged' => $loggedCount,
        'ran_at' => date('Y-m-d H:i:s'),
    ];

    if ($isCli) {
        echo json_encode($summary, JSON_PRETTY_PRINT) . PHP_EOL;
    } else {
        sendJson($summary);
    }
} catch (Throwable $e) {
    error_log('codiCature cron_renewals error: ' . $e->getMessage());
    if ($isCli) {
        fwrite(STDERR, "Renewal cron failed.\n");
        exit(1);
    }
    sendJson(['error' => 'Renewal scan failed.'], 500);
}
