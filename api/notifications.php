<?php
declare(strict_types=1);

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/auth_helper.php';

requireAuth();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = getDb();

try {
    if ($method === 'GET') {
        $rows = $pdo->query(
            'SELECT n.*, c.company_name, s.service_name
             FROM notification_logs n
             LEFT JOIN clients c ON c.id = n.client_id
             LEFT JOIN client_services s ON s.id = n.service_id
             ORDER BY n.sent_at DESC
             LIMIT 100'
        )->fetchAll();

        foreach ($rows as &$r) {
            $r['id'] = (int)$r['id'];
            $r['service_id'] = $r['service_id'] !== null ? (int)$r['service_id'] : null;
            $r['client_id'] = $r['client_id'] !== null ? (int)$r['client_id'] : null;
        }
        sendJson(['logs' => $rows]);
    }

    if ($method === 'POST') {
        $b = getJsonBody();
        $serviceId = isset($b['service_id']) && (int)$b['service_id'] > 0 ? (int)$b['service_id'] : null;
        $clientId = isset($b['client_id']) && (int)$b['client_id'] > 0 ? (int)$b['client_id'] : null;
        $channel = in_array($b['channel'] ?? 'Email', ['Email', 'WhatsApp', 'SMS', 'System'], true) ? $b['channel'] : 'Email';
        $recipient = cleanString($b['recipient'] ?? '', 190);
        $subject = cleanString($b['subject'] ?? 'Renewal Reminder', 200);
        $message = cleanString($b['message'] ?? '', 2000);
        $window = cleanString($b['trigger_window'] ?? 'Manual', 40);
        $status = in_array($b['status'] ?? 'Sent', ['Logged', 'Sent', 'Failed'], true) ? $b['status'] : 'Sent';

        if ($recipient === '' || $message === '') {
            sendJson(['error' => 'Recipient and message body are required.'], 400);
        }

        $stmt = $pdo->prepare(
            'INSERT INTO notification_logs (service_id, client_id, channel, recipient, subject, message, trigger_window, status)
             VALUES (:sid, :cid, :channel, :recipient, :subject, :message, :window, :status)'
        );
        $stmt->execute([
            ':sid'       => $serviceId,
            ':cid'       => $clientId,
            ':channel'   => $channel,
            ':recipient' => $recipient,
            ':subject'   => $subject,
            ':message'   => $message,
            ':window'    => $window,
            ':status'    => $status,
        ]);

        sendJson(['id' => (int)$pdo->lastInsertId(), 'message' => 'Notification logged.'], 201);
    }

    sendJson(['error' => 'Method not allowed.'], 405);
} catch (Throwable $e) {
    error_log('codiCature notifications error: ' . $e->getMessage());
    sendJson(['error' => 'Notification log operation failed.'], 500);
}
