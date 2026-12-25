<?php
declare(strict_types=1);

/**
 * codiCature Real Media Upload Endpoint (/api/upload.php)
 * Saves uploaded images/documents directly to /public_html/uploads/YYYY/MM/
 * with server-side MIME validation, random filenames, and MySQL media_library tracking.
 */

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method !== 'POST') {
    sendJson(['error' => 'Method not allowed.'], 405);
}

$config = require __DIR__ . '/config.php';
$pdo = getDb();

try {
    $actor = requireAuth();
    requireRoles($actor, ['super_admin', 'administrator', 'content_manager']);

    if (empty($_FILES['file']) || !is_array($_FILES['file'])) {
        sendJson(['error' => 'No file uploaded.'], 400);
    }

    $file = $_FILES['file'];
    if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        sendJson(['error' => 'Upload failed with code ' . (int)$file['error']], 400);
    }

    $maxBytes = (int)($config['upload']['max_bytes'] ?? 10 * 1024 * 1024);
    if ((int)$file['size'] > $maxBytes || (int)$file['size'] <= 0) {
        sendJson(['error' => 'File size exceeds maximum limit (' . round($maxBytes / 1048576, 1) . ' MB).'], 400);
    }

    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = (string)$finfo->file($file['tmp_name']);
    $allowedMimes = [
        'image/jpeg'      => 'jpg',
        'image/png'       => 'png',
        'image/webp'      => 'webp',
        'image/gif'       => 'gif',
        'application/pdf' => 'pdf',
    ];
    if (!isset($allowedMimes[$mime])) {
        sendJson(['error' => 'Unsupported file type. Allowed: JPG, PNG, WebP, GIF, PDF.'], 400);
    }

    $ext = $allowedMimes[$mime];
    $subDir = date('Y/m');
    $baseUploadDir = rtrim((string)$config['upload']['dir'], '/');
    $targetDir = $baseUploadDir . '/' . $subDir;
    if (!is_dir($targetDir) && !mkdir($targetDir, 0755, true) && !is_dir($targetDir)) {
        sendJson(['error' => 'Unable to create uploads directory. Check folder permissions.'], 500);
    }

    $safeName = date('Ymd_His') . '_' . bin2hex(random_bytes(8)) . '.' . $ext;
    $destPath = $targetDir . '/' . $safeName;
    if (!move_uploaded_file($file['tmp_name'], $destPath)) {
        sendJson(['error' => 'Unable to move uploaded file.'], 500);
    }
    @chmod($destPath, 0644);

    // Root-relative URL so staging.codicature.com and codicature.com both work identically!
    $publicPath = '/uploads/' . $subDir . '/' . $safeName;
    $origName = cleanString(pathinfo((string)$file['name'], PATHINFO_FILENAME), 120);
    $title = cleanString($_POST['title'] ?? $origName, 160) ?: 'Uploaded Media';
    $category = cleanString($_POST['category'] ?? ($mime === 'application/pdf' ? 'Documents' : 'Services'), 60);
    $alt = cleanString($_POST['alt_text'] ?? $title, 255);
    $caption = cleanString($_POST['caption'] ?? '', 255);

    $stmt = $pdo->prepare(
        'INSERT INTO media_library (title, category, mime_type, storage_path, alt_text, caption, file_size_bytes, uploaded_by)
         VALUES (:t, :c, :m, :p, :a, :cap, :sz, :uid)'
    );
    $stmt->execute([
        ':t' => $title,
        ':c' => $category,
        ':m' => $mime,
        ':p' => $publicPath,
        ':a' => $alt,
        ':cap' => $caption,
        ':sz' => (int)$file['size'],
        ':uid' => $actor['id'],
    ]);
    $id = (int)$pdo->lastInsertId();

    writeAuditLog($pdo, $actor, 'Upload Media', 'Media', $publicPath, ['mime' => $mime, 'bytes' => (int)$file['size']]);

    sendJson([
        'id' => 'db_' . $id,
        'title' => $title,
        'category' => $category,
        'mimeType' => $mime,
        'url' => $publicPath,
        'altText' => $alt,
        'caption' => $caption,
        'sizeLabel' => round((int)$file['size'] / 1024) . ' KB',
        'uploadedAt' => date('Y-m-d'),
        'usedIn' => [],
    ], 201);
} catch (Throwable $e) {
    error_log('codiCature upload error: ' . $e->getMessage());
    sendJson(['error' => 'Upload service error.'], 500);
}
