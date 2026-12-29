<?php
// test-alarm.php – sendet den Testalarm per ntfy an das gemeinsame Topic.
// Web Push ist auf diesem Stand nicht vorhanden und wird hier nicht nachgebaut.

declare(strict_types=1);

require_once __DIR__ . '/rate-limit.php';
require_once __DIR__ . '/lib/ntfy.php';

const TEST_ALARM_RATE_LIMIT_MAX = 5;
const TEST_ALARM_GLOBAL_RATE_LIMIT_MAX = 10;
const TEST_ALARM_RATE_LIMIT_WINDOW = 60;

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

testAlarmJson(200, [
    'ok' => true,
    'ntfy' => true,
    'webPush' => false,
]);
