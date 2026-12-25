<?php
declare(strict_types=1);

/**
 * codiCature Pure-PHP Authenticated SMTP Client (/api/smtp_mailer.php)
 *
 * Zero Composer/external dependencies — works natively on Hostinger Business shared hosting.
 * Supports:
 *   - Port 465 with implicit SSL/TLS (`ssl://host:465`)
 *   - Port 587 with STARTTLS upgrade (`tcp://host:587` -> `STARTTLS` -> TLS 1.2/1.3)
 *   - SMTP `AUTH LOGIN` authentication using server-side .env credentials only
 *
 * SECURITY:
 *   - Never logs, echoes, or returns SMTP passwords or base64 auth payloads.
 *   - Returns sanitized status + stage (`config`, `connect`, `ehlo`, `starttls`, `auth`, `send`).
 */

function smtpReadResponse($fp): array
{
    $lines = [];
    $code = 0;
    while (!feof($fp)) {
        $line = @fgets($fp, 1024);
        if ($line === false) {
            break;
        }
        $lines[] = rtrim($line, "\r\n");
        if (preg_match('/^(\d{3})([ -])/', $line, $m)) {
            $code = (int)$m[1];
            if ($m[2] === ' ') {
                break;
            }
        } else {
            break;
        }
    }
    return ['code' => $code, 'last' => end($lines) ?: ''];
}

function smtpSendCommand($fp, string $cmd): array
{
    @fwrite($fp, $cmd . "\r\n");
    return smtpReadResponse($fp);
}

/**
 * Send an authenticated email via configured SMTP settings.
 *
 * @return array{ok:bool, stage:string, error:string, transport:string}
 */
function sendSmtpEmail(array $smtp, string $to, string $subject, string $body): array
{
    $host = trim((string)($smtp['host'] ?? ''));
    $port = (int)($smtp['port'] ?? 587);
    $enc = strtolower((string)($smtp['encryption'] ?? ($port === 465 ? 'ssl' : 'tls')));
    $user = trim((string)($smtp['user'] ?? ''));
    $pass = (string)($smtp['pass'] ?? '');
    $fromEmail = trim((string)($smtp['from_email'] ?? $user));
    $fromName = trim((string)($smtp['from_name'] ?? 'codiCature'));
    $transportLabel = $enc === 'ssl' ? "SSL/TLS ({$port})" : ($enc === 'tls' ? "STARTTLS ({$port})" : "PLAIN ({$port})");

    if ($host === '' || $user === '' || $pass === '') {
        return [
            'ok'        => false,
            'stage'     => 'config',
            'error'     => 'SMTP credentials (SMTP_HOST, SMTP_USER, SMTP_PASS) are incomplete in server environment.',
            'transport' => $transportLabel,
        ];
    }
    if (!filter_var($to, FILTER_VALIDATE_EMAIL) || !filter_var($fromEmail, FILTER_VALIDATE_EMAIL)) {
        return [
            'ok'        => false,
            'stage'     => 'config',
            'error'     => 'Invalid sender or recipient email address.',
            'transport' => $transportLabel,
        ];
    }
    if (!in_array($enc, ['ssl', 'tls', 'none'], true)) {
        $enc = ($port === 465) ? 'ssl' : 'tls';
    }

    // Prevent CRLF header injection
    $cleanFromName = preg_replace('/[\r\n<>"]/', '', $fromName) ?: 'codiCature';
    $cleanSubject = preg_replace('/[\r\n]+/', ' ', $subject) ?: 'Notification';
    $cleanHost = preg_replace('/[^a-zA-Z0-9.\-]/', '', $host);

    $remote = ($enc === 'ssl' ? 'ssl://' : 'tcp://') . $cleanHost . ':' . $port;
    $context = stream_context_create([
        'ssl' => [
            'verify_peer'       => true,
            'verify_peer_name'  => true,
            'allow_self_signed' => false,
            'SNI_enabled'       => true,
            'peer_name'         => $cleanHost,
        ],
    ]);

    $errno = 0;
    $errstr = '';
    $fp = @stream_socket_client($remote, $errno, $errstr, 10, STREAM_CLIENT_CONNECT, $context);
    if (!$fp) {
        error_log("codiCature SMTP connect error ({$cleanHost}:{$port}, {$enc}): errno={$errno}");
        return [
            'ok'        => false,
            'stage'     => 'connect',
            'error'     => "Unable to connect to SMTP server on port {$port} ({$enc}). Check firewall, port, and encryption mode.",
            'transport' => $transportLabel,
        ];
    }
    stream_set_timeout($fp, 10);

    $ehloHost = preg_replace('/[^a-zA-Z0-9.\-]/', '', (string)($_SERVER['HTTP_HOST'] ?? 'codicature.com')) ?: 'codicature.com';
    $ehloHost = explode(':', $ehloHost)[0] ?: 'codicature.com';

    $greet = smtpReadResponse($fp);
    if ($greet['code'] !== 220) {
        fclose($fp);
        return ['ok' => false, 'stage' => 'connect', 'error' => 'SMTP server did not return a valid greeting.', 'transport' => $transportLabel];
    }

    $ehlo = smtpSendCommand($fp, "EHLO {$ehloHost}");
    if ($ehlo['code'] !== 250) {
        fclose($fp);
        return ['ok' => false, 'stage' => 'ehlo', 'error' => 'SMTP EHLO handshake failed.', 'transport' => $transportLabel];
    }

    // Upgrade port 587 / STARTTLS connection to TLS 1.2/1.3
    if ($enc === 'tls') {
        $starttls = smtpSendCommand($fp, 'STARTTLS');
        if ($starttls['code'] !== 220) {
            fclose($fp);
            return ['ok' => false, 'stage' => 'starttls', 'error' => 'SMTP server declined STARTTLS upgrade.', 'transport' => $transportLabel];
        }
        $cryptoMethod = STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT;
        if (defined('STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT')) {
            $cryptoMethod |= STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT;
        }
        if (!@stream_socket_enable_crypto($fp, true, $cryptoMethod)) {
            fclose($fp);
            return ['ok' => false, 'stage' => 'starttls', 'error' => 'TLS encryption handshake failed with SMTP server.', 'transport' => $transportLabel];
        }
        $ehlo2 = smtpSendCommand($fp, "EHLO {$ehloHost}");
        if ($ehlo2['code'] !== 250) {
            fclose($fp);
            return ['ok' => false, 'stage' => 'ehlo', 'error' => 'Post-TLS EHLO handshake failed.', 'transport' => $transportLabel];
        }
    }

    // Authenticate via AUTH LOGIN (never log encoded credentials)
    $authInit = smtpSendCommand($fp, 'AUTH LOGIN');
    if ($authInit['code'] !== 334) {
        fclose($fp);
        return ['ok' => false, 'stage' => 'auth', 'error' => 'SMTP server rejected AUTH LOGIN negotiation.', 'transport' => $transportLabel];
    }
    $authUser = smtpSendCommand($fp, base64_encode($user));
    if ($authUser['code'] !== 334) {
        fclose($fp);
        return ['ok' => false, 'stage' => 'auth', 'error' => 'SMTP username was not accepted.', 'transport' => $transportLabel];
    }
    $authPass = smtpSendCommand($fp, base64_encode($pass));
    if ($authPass['code'] !== 235) {
        fclose($fp);
        return ['ok' => false, 'stage' => 'auth', 'error' => 'SMTP authentication failed. Verify SMTP username and password in server .env.', 'transport' => $transportLabel];
    }

    $mailFrom = smtpSendCommand($fp, "MAIL FROM:<{$fromEmail}>");
    if ($mailFrom['code'] !== 250) {
        fclose($fp);
        return ['ok' => false, 'stage' => 'send', 'error' => 'SMTP server rejected sender address (MAIL FROM).', 'transport' => $transportLabel];
    }

    $rcptTo = smtpSendCommand($fp, "RCPT TO:<{$to}>");
    if (!in_array($rcptTo['code'], [250, 251], true)) {
        fclose($fp);
        return ['ok' => false, 'stage' => 'send', 'error' => 'SMTP server rejected recipient address (RCPT TO).', 'transport' => $transportLabel];
    }

    $dataCmd = smtpSendCommand($fp, 'DATA');
    if ($dataCmd['code'] !== 354) {
        fclose($fp);
        return ['ok' => false, 'stage' => 'send', 'error' => 'SMTP server declined message body transmission.', 'transport' => $transportLabel];
    }

    $encodedSubject = '=?UTF-8?B?' . base64_encode($cleanSubject) . '?=';
    $msgId = '<' . bin2hex(random_bytes(12)) . '@' . $ehloHost . '>';
    $headers = [
        'Date: ' . date('r'),
        'Message-ID: ' . $msgId,
        'From: ' . $cleanFromName . ' <' . $fromEmail . '>',
        'Reply-To: ' . $fromEmail,
        'To: <' . $to . '>',
        'Subject: ' . $encodedSubject,
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
        'Content-Transfer-Encoding: 8bit',
        'X-Mailer: codiCature-Enterprise',
    ];

    $normalizedBody = preg_replace('/(?<!\r)\n/', "\r\n", $body);
    // RFC 5321 dot-stuffing
    $normalizedBody = preg_replace('/^\./m', '..', (string)$normalizedBody);
    $payload = implode("\r\n", $headers) . "\r\n\r\n" . $normalizedBody . "\r\n.";

    $sent = smtpSendCommand($fp, $payload);
    @fwrite($fp, "QUIT\r\n");
    fclose($fp);

    if ($sent['code'] !== 250) {
        return ['ok' => false, 'stage' => 'send', 'error' => 'SMTP server did not accept the message payload.', 'transport' => $transportLabel];
    }

    return ['ok' => true, 'stage' => 'complete', 'error' => '', 'transport' => $transportLabel];
}
