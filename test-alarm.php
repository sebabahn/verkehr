<?php
// test-alarm.php – sendet den Testalarm per ntfy an das gemeinsame Topic
// und optional zusätzlich per Web Push an gespeicherte PWA-Subscriptions.
// Verkehrswarnungen nutzen dafür alert.php.

declare(strict_types=1);

require_once __DIR__ . '/rate-limit.php';
require_once __DIR__ . '/lib/ntfy.php';
require_once __DIR__ . '/lib/delivery.php';

const TEST_ALARM_RATE_LIMIT_MAX = 5;
const TEST_ALARM_GLOBAL_RATE_LIMIT_MAX = 10;
const TEST_ALARM_AUTH_RATE_LIMIT_MAX = 10;
const TEST_ALARM_RATE_LIMIT_WINDOW = 60;
const TEST_ALARM_SECRET_MIN_LENGTH = 16;
const TEST_ALARM_SECRET_HEADER = 'HTTP_X_TEST_ALARM_SECRET';

function testAlarmJson(int $status, array $payload): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, no-cache, must-revalidate');
    header('Pragma: no-cache');
    header('Expires: 0');
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function testAlarmHostFromUrl(string $url): ?string
{
    $parts = parse_url($url);
    if (!is_array($parts) || empty($parts['host']) || empty($parts['scheme'])) {
        return null;
    }

    $scheme = strtolower((string) $parts['scheme']);
    if ($scheme !== 'http' && $scheme !== 'https') {
        return null;
    }

    $host = strtolower((string) $parts['host']);
    if (isset($parts['port'])) {
        $host .= ':' . (int) $parts['port'];
    }

    return $host;
}

function testAlarmConfiguredSecret(): ?string
{
    $secret = ntfyGetEnv('TEST_ALARM_SECRET');
    if (!is_string($secret)) {
        return null;
    }

    $secret = trim($secret);
    if (strlen($secret) < TEST_ALARM_SECRET_MIN_LENGTH) {
        return null;
    }

    return $secret;
}

function testAlarmProvidedSecret(): string
{
    $header = $_SERVER[TEST_ALARM_SECRET_HEADER] ?? '';
    if (is_string($header) && trim($header) !== '') {
        return trim($header);
    }

    $authorization = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if (is_string($authorization) && preg_match('/^Bearer\s+(\S+)/i', trim($authorization), $matches)) {
        return $matches[1];
    }

    return '';
}

function testAlarmSecretMatches(string $provided, string $expected): bool
{
    return hash_equals(hash('sha256', $expected), hash('sha256', $provided));
}

function testAlarmSameOrigin(): bool
{
    $requestHost = strtolower(trim((string) ($_SERVER['HTTP_HOST'] ?? '')));
    if ($requestHost === '') {
        return false;
    }

    $origin = trim((string) ($_SERVER['HTTP_ORIGIN'] ?? ''));
    if ($origin !== '') {
        return testAlarmHostFromUrl($origin) === $requestHost;
    }

    $referer = trim((string) ($_SERVER['HTTP_REFERER'] ?? ''));
    if ($referer !== '') {
        return testAlarmHostFromUrl($referer) === $requestHost;
    }

    return false;
}

if (PHP_SAPI === 'cli') {
    fwrite(STDERR, "test-alarm.php ist nur per HTTP erreichbar\n");
    exit(1);
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    testAlarmJson(405, [
        'ok' => false,
        'error' => 'method_not_allowed',
    ]);
}

if (!testAlarmSameOrigin()) {
    testAlarmJson(403, [
        'ok' => false,
        'error' => 'forbidden',
    ]);
}

$configuredSecret = testAlarmConfiguredSecret();
if ($configuredSecret === null) {
    testAlarmJson(503, [
        'ok' => false,
        'error' => 'secret_not_configured',
        'webPush' => false,
    ]);
}

$authKey = rateLimitClientKey($_SERVER['REMOTE_ADDR'] ?? '', 'test-alarm-auth');
$authLimit = rateLimitCheck(
    'test-alarm-auth',
    TEST_ALARM_AUTH_RATE_LIMIT_MAX,
    TEST_ALARM_RATE_LIMIT_WINDOW,
    $authKey
);
if (!$authLimit['allowed']) {
    rateLimitRespond($authLimit, 'Zu viele Testalarme. Bitte kurz warten.');
}

if (!testAlarmSecretMatches(testAlarmProvidedSecret(), $configuredSecret)) {
    testAlarmJson(403, [
        'ok' => false,
        'error' => 'forbidden',
    ]);
}

$clientKey = rateLimitClientKey($_SERVER['REMOTE_ADDR'] ?? '', 'test-alarm');
$limitResult = rateLimitCheck(
    'test-alarm',
    TEST_ALARM_RATE_LIMIT_MAX,
    TEST_ALARM_RATE_LIMIT_WINDOW,
    $clientKey
);
if (!$limitResult['allowed']) {
    rateLimitRespond($limitResult, 'Zu viele Testalarme. Bitte kurz warten.');
}

// Origin ist keine Anmeldung. Das globale Limit begrenzt, wie oft der
// gemeinsame Topic in kurzer Zeit per Testalarm geweckt werden kann.
$globalKey = rateLimitClientKey('global', 'test-alarm');
$globalLimit = rateLimitCheck(
    'test-alarm-global',
    TEST_ALARM_GLOBAL_RATE_LIMIT_MAX,
    TEST_ALARM_RATE_LIMIT_WINDOW,
    $globalKey
);
if (!$globalLimit['allowed']) {
    rateLimitRespond($globalLimit, 'Zu viele Testalarme. Bitte kurz warten.');
}

$topic = ntfyConfiguredTopic();
$sent = ntfySend(
    $topic,
    'Verkehr: Testalarm',
    'TESTALARM - Feuerwehr Oberndorf',
    'high'
);

if (!$sent) {
    testAlarmJson(502, [
        'ok' => false,
        'error' => 'ntfy_failed',
        'webPush' => false,
    ]);
}

// Web Push läuft über die bestehende Zustellschicht. Ist der Kanal aus oder
// fehlen VAPID-Schlüssel, bleibt der ntfy-Testalarm erfolgreich.
$webPushSent = deliverySendWebPush(
    'Verkehr: Testalarm',
    'TESTALARM - Feuerwehr Oberndorf'
) > 0;

testAlarmJson(200, [
    'ok' => true,
    'ntfy' => true,
    'webPush' => $webPushSent,
]);
