<?php
// push-subscribe.php – Subscriptions für Web Push (kein Breaking Change an proxy.php)

declare(strict_types=1);

require_once __DIR__ . '/rate-limit.php';
require_once __DIR__ . '/lib/webpush.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-cache, no-store, must-revalidate');
header('X-Content-Type-Options: nosniff');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

function pushSubscribeSourceHost(): ?string
{
    $origin = trim((string) ($_SERVER['HTTP_ORIGIN'] ?? ''));
    if ($origin !== '') {
        $originHost = parse_url($origin, PHP_URL_HOST);

        return is_string($originHost) && $originHost !== '' ? $originHost : null;
    }

    $referer = trim((string) ($_SERVER['HTTP_REFERER'] ?? ''));
    if ($referer === '') {
        return null;
    }
    $refererHost = parse_url($referer, PHP_URL_HOST);

    return is_string($refererHost) && $refererHost !== '' ? $refererHost : null;
}

$host = (string) ($_SERVER['HTTP_HOST'] ?? '');
$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
$sourceHost = pushSubscribeSourceHost();
$requestHost = $host !== '' ? explode(':', $host)[0] : '';

if ($method === 'POST') {
    if ($sourceHost === null || $requestHost === '' || strcasecmp($sourceHost, $requestHost) !== 0) {
        http_response_code(403);
        echo json_encode(['error' => 'origin_forbidden']);
        exit;
    }
} elseif ($sourceHost !== null && $requestHost !== '' && strcasecmp($sourceHost, $requestHost) !== 0) {
    http_response_code(403);
    echo json_encode(['error' => 'origin_forbidden']);
    exit;
}

if ($method === 'GET') {
    $ready = webpushIsReady();
    $keys = $ready ? webpushLoadVapidKeys() : null;
    echo json_encode([
        'enabled' => $ready,
        'publicKey' => is_array($keys) ? $keys['publicKey'] : null,
        'reason' => $ready ? null : (webpushIsEnabled() ? 'vapid_missing' : 'disabled'),
    ], JSON_UNESCAPED_SLASHES);
    exit;
}

if ($method !== 'POST') {
    http_response_code(405);
    echo json_encode(['error' => 'method_not_allowed']);
    exit;
}

$rateLimitMax = 30;
$rateLimitWindow = 300;
$clientKey = rateLimitClientKey($_SERVER['REMOTE_ADDR'] ?? '', 'webpush-subscribe');
$limitResult = rateLimitCheck('webpush-subscribe', $rateLimitMax, $rateLimitWindow, $clientKey);
if (!$limitResult['allowed']) {
    rateLimitRespond($limitResult, 'Rate-Limit überschritten. Bitte später erneut versuchen.');
}

$raw = file_get_contents('php://input');
if (!is_string($raw) || strlen($raw) > 8192) {
    http_response_code(400);
    echo json_encode(['error' => 'invalid_body']);
    exit;
}

$decoded = json_decode($raw, true);
if (!is_array($decoded)) {
    http_response_code(400);
    echo json_encode(['error' => 'invalid_json']);
    exit;
}

$action = isset($decoded['action']) && is_string($decoded['action']) ? $decoded['action'] : '';

if ($action === 'unsubscribe') {
    $endpoint = isset($decoded['endpoint']) && is_string($decoded['endpoint']) ? trim($decoded['endpoint']) : '';
    if ($endpoint === '' || !webpushRemoveSubscription($endpoint)) {
        http_response_code(400);
        echo json_encode(['error' => 'unsubscribe_failed']);
        exit;
    }
    echo json_encode(['ok' => true]);
    exit;
}

if ($action !== 'subscribe') {
    http_response_code(400);
    echo json_encode(['error' => 'unknown_action']);
    exit;
}

if (!webpushIsReady()) {
    http_response_code(503);
    echo json_encode([
        'error' => 'webpush_unavailable',
        'reason' => webpushIsEnabled() ? 'vapid_missing' : 'disabled',
    ]);
    exit;
}

$subscription = webpushNormalizeSubscription($decoded['subscription'] ?? null);
if ($subscription === null) {
    http_response_code(400);
    echo json_encode(['error' => 'invalid_subscription']);
    exit;
}

if (!webpushHasSubscription($subscription['endpoint']) && webpushSubscriptionCount() >= WEBPUSH_MAX_SUBSCRIPTIONS) {
    http_response_code(409);
    echo json_encode(['error' => 'subscription_limit']);
    exit;
}

if (!webpushSaveSubscription($subscription)) {
    http_response_code(400);
    echo json_encode(['error' => 'invalid_subscription']);
    exit;
}

echo json_encode(['ok' => true]);
