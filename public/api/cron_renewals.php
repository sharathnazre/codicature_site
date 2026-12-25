<?php
declare(strict_types=1);

/**
 * codiCature Enterprise Renewal & Notification Cron Job (/api/cron_renewals.php)
 *
 * Hostinger Business hPanel -> Advanced -> Cron Jobs (daily at 09:00 IST / 03:30 UTC):
 *   /usr/bin/php /home/uXXXXXXXXX/domains/codicature.com/public_html/api/cron_renewals.php
 *
 * Staging cron (disable outbound email via SMTP_ENABLED=false in staging .env):
 *   /usr/bin/php /home/uXXXXXXXXX/domains/staging.codicature.com/public_html/api/cron_renewals.php
 *
 * HTTP execution is locked unless CRON_SECRET is set and supplied via X-Cron-Secret
 * OR called with a valid admin Bearer token.
 * NOTE: This job NEVER automatically marks a vendor renewal complete!
 */

require_once __DIR__ . '/env.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth_helper.php';

$isCli = PHP_SAPI === 'cli';
$config = require __DIR__ . '/config.php';
@date_default_timezone_set($config['timezone'] ?? 'Asia/Kolkata');

if (!$isCli) {
    require_once __DIR__ . '/cors.php';
    $expectedSecret = (string)($config['cron_secret'] ?? '');
    $providedSecret = (string)($_SERVER['HTTP_X_CRON_SECRET'] ?? '');
    if ($expectedSecret !== '' && hash_equals($expectedSecret, $providedSecret)) {
        // Authorized via CRON_SECRET
    } else {
        requireAuth();
    }
}

$pdo = getDb();
$today = new DateTime('today');
$windows = [60, 30, 15, 7, 3, 1, 0];
$loggedCount = 0;
$emailedCount = 0;
$skippedDup = 0;

function sendConfiguredEmail(array $smtp, string $to, string $subject, string $body): bool
{
    if (empty($smtp['enabled']) || !filter_var($to, FILTER_VALIDATE_EMAIL)) {
        return false;
    }
    $fromEmail = (string)($smtp['from_email'] ?? 'info@codicature.com');
    $fromName = (string)($smtp['from_name'] ?? 'codiCature');
    $headers = [
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
        'From: ' . $fromName . ' <' . $fromEmail . '>',
        'Reply-To: ' . $fromEmail,
        'X-Mailer: codiCature-Enterprise',
    ];
    return @mail($to, $subject, $body, implode("\r\n", $headers));
}

try {
    $wsRow = $pdo->query('SELECT payload_json FROM workspace_store WHERE id = 1')->fetch();
    $subscriptions = [];
    $clientsById = [];
    $internalRecipient = (string)($config['smtp']['from_email'] ?? 'info@codicature.com');

    if ($wsRow) {
        $ws = json_decode((string)$wsRow['payload_json'], true);
        if (is_array($ws)) {
            $subscriptions = is_array($ws['subscriptions'] ?? null) ? $ws['subscriptions'] : [];
            foreach (($ws['clients'] ?? []) as $c) {
                $clientsById[(int)($c['id'] ?? 0)] = $c;
            }
            if (!empty($ws['company']['email'])) {
                $internalRecipient = (string)$ws['company']['email'];
            }
        }
    }

    $dupCheck = $pdo->prepare(
        'SELECT COUNT(*) FROM notification_logs
         WHERE event_type = :evt AND recipient = :rec AND subject = :subj AND DATE(sent_at) = CURDATE()'
    );
    $insertLog = $pdo->prepare(
        'INSERT INTO notification_logs (channel, recipient, subject, message, event_type, status, error_reason)
         VALUES (:ch, :rec, :subj, :msg, :evt, :st, :err)'
    );

    foreach ($subscriptions as $sub) {
        $status = (string)($sub['renewal_status'] ?? 'Upcoming');
        if (in_array($status, ['Renewed', 'Cancelled', 'Not Renewing'], true)) {
            continue;
        }
        $expiryStr = (string)($sub['expiry_date'] ?? '');
        if (!isValidDateString($expiryStr)) {
            continue;
        }
        $expiry = DateTime::createFromFormat('Y-m-d', $expiryStr);
        $daysLeft = (int)$today->diff($expiry)->format('%r%a');

        $windowLabel = null;
        if ($daysLeft < 0 && ($daysLeft === -1 || $daysLeft % 3 === 0)) {
            $windowLabel = 'Overdue (' . abs($daysLeft) . 'd)';
        } elseif (in_array($daysLeft, $windows, true)) {
            $windowLabel = $daysLeft === 0 ? 'Due Today' : ($daysLeft . ' Days');
        }
        if ($windowLabel === null) {
            continue;
        }

        $clientId = (int)($sub['client_id'] ?? 0);
        $client = $clientsById[$clientId] ?? null;
        $clientName = (string)($client['organization_name'] ?? 'Client');
        $serviceName = (string)($sub['service_name'] ?? 'Subscription');
        $resource = (string)($sub['resource_identifier'] ?? '');
        $amount = number_format((float)($sub['selling_price'] ?? 0) + (float)($sub['amc_fee'] ?? 0), 0, '.', ',');

        $subject = "[{$windowLabel}] Renewal Alert: {$serviceName} ({$clientName})";
        $message = "Renewal reminder for {$clientName} — {$serviceName} ({$resource}). Expiry: {$expiryStr}. Client amount: INR {$amount}. Vendor renewal must be confirmed separately after vendor payment.";

        $dupCheck->execute([':evt' => 'renewal_' . $windowLabel, ':rec' => $internalRecipient, ':subj' => $subject]);
        if ((int)$dupCheck->fetchColumn() > 0) {
            $skippedDup++;
            continue;
        }

        $sent = sendConfiguredEmail($config['smtp'] ?? [], $internalRecipient, $subject, $message);
        $insertLog->execute([
            ':ch' => $sent ? 'email' : 'in_app',
            ':rec' => $internalRecipient,
            ':subj' => $subject,
            ':msg' => $message,
            ':evt' => 'renewal_' . $windowLabel,
            ':st' => $sent ? 'Sent' : 'Logged',
            ':err' => '',
        ]);
        $loggedCount++;
        if ($sent) {
            $emailedCount++;
        }
    }

    $summary = [
        'ok' => true,
        'env' => $config['app_env'],
        'subscriptions_scanned' => count($subscriptions),
        'notifications_logged' => $loggedCount,
        'emails_sent' => $emailedCount,
        'duplicates_skipped' => $skippedDup,
        'ran_at' => date('Y-m-d H:i:s T'),
    ];

    if ($isCli) {
        echo json_encode($summary, JSON_PRETTY_PRINT) . PHP_EOL;
    } else {
        sendJson($summary);
    }
} catch (Throwable $e) {
    error_log('codiCature cron_renewals error: ' . $e->getMessage());
    if ($isCli) {
        fwrite(STDERR, "Renewal cron failed: " . $e->getMessage() . "\n");
        exit(1);
    }
    sendJson(['error' => 'Renewal scan failed.'], 500);
}
