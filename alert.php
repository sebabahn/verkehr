<?php
// alert.php – server-seitiger Waze-Poller mit ntfy- und optionalem Web-Push-Versand

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit;
}

require_once __DIR__ . '/lib/geometry.php';
require_once __DIR__ . '/lib/areas.php';
require_once __DIR__ . '/lib/state.php';
require_once __DIR__ . '/lib/delivery.php';
require_once __DIR__ . '/lib/topics.php';
require_once __DIR__ . '/lib/alert-assign.php';

/**
 * @return array<string, string>
 */
function alertLoadEnv(string $dir): array
{
    $envFile = $dir . '/.env';
    if (!is_file($envFile)) {
        return [];
    }

    $env = [];
    foreach (file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [] as $line) {
        $line = trim($line);
        if ($line === '' || str_starts_with($line, '#') || !str_contains($line, '=')) {
            continue;
        }
        [$key, $value] = explode('=', $line, 2);
        $env[trim($key)] = trim($value, " \t\"'");
    }

    return $env;
}

function alertEnv(string $key, ?string $default = null): ?string
{
    $value = getenv($key);
    if (is_string($value) && $value !== '') {
        return $value;
    }
    static $fileEnv = null;
    if ($fileEnv === null) {
        $fileEnv = alertLoadEnv(__DIR__);
    }

    return $fileEnv[$key] ?? $default;
}

/**
 * @return array<string, mixed>|null
 */
function alertFetchWazeFeed(string $url): ?array
{
    $context = stream_context_create([
        'http' => [
            'method' => 'GET',
            'header' => "User-Agent: Waze-JSON-Proxy/1.3 (Feuerwehr Oberndorf Dashboard)\r\nAccept: application/json\r\n",
            'timeout' => 12,
            'ignore_errors' => true,
        ],
    ]);

    $content = @file_get_contents($url . '?format=1&thumbsup=true', false, $context);
    $status = alertLastHttpStatus($http_response_header ?? []);
    if ($status !== 0 && ($status < 200 || $status >= 300)) {
        error_log('alert.php: Waze-Feed HTTP ' . $status);

        return null;
    }

    if (!is_string($content) || $content === '') {
        error_log('alert.php: Waze-Feed konnte nicht geladen werden');

        return null;
    }

    $decoded = json_decode($content, true);

    return is_array($decoded) ? $decoded : null;
}

/**
 * @param list<string> $headerLines
 */
function alertLastHttpStatus(array $headerLines): int
{
    $status = 0;
    foreach ($headerLines as $line) {
        if (preg_match('#^HTTP/\d\.\d\s+(\d{3})#', $line, $matches)) {
            $status = (int) $matches[1];
        }
    }

    return $status;
}

function alertItemId(array $item, string $type, string $areaName): string
{
    $id = (string) ($item['id'] ?? $item['uuid'] ?? $item['pubMillis'] ?? '');
    if ($id === '') {
        $id = hash('sha256', json_encode($item, JSON_UNESCAPED_SLASHES));
    }

    return $type . ':' . $areaName . ':' . $id;
}

function alertBuildMessage(array $item, string $type): string
{
    if ($type === 'alerts') {
        $street = trim((string) ($item['street'] ?? $item['city'] ?? ''));
        $subtype = trim((string) ($item['subtype'] ?? ''));
        $parts = array_filter([(string) ($item['type'] ?? 'Alert'), $subtype, $street]);

        return implode(' – ', $parts);
    }
    if ($type === 'jams') {
        return 'Stau Level ' . (string) ($item['level'] ?? '?');
    }

    return 'Verkehrsstörung ' . (string) ($item['type'] ?? '');
}

function alertProcessFeed(?array $feed, array $categories, array $bigPolygonCoords): int
{
    if ($feed === null) {
        return 1;
    }

    $sent = 0;
    $maps = [
        'alerts' => is_array($feed['alerts'] ?? null) ? $feed['alerts'] : [],
        'jams' => is_array($feed['jams'] ?? null) ? $feed['jams'] : [],
        'irregularities' => is_array($feed['irregularities'] ?? null) ? $feed['irregularities'] : [],
    ];

    $categoryByName = [];
    foreach ($categories as $category) {
        $categoryByName[$category['name']] = $category;
    }

    foreach ($maps as $type => $items) {
        foreach ($items as $item) {
            if (!is_array($item)) {
                continue;
            }
            $areaName = alertAssignArea($item, $type, $categories, $bigPolygonCoords);
            if ($areaName === null) {
                continue;
            }
            $category = $categoryByName[$areaName] ?? null;
            $notifications = is_array($category['notifications'] ?? null) ? $category['notifications'] : [];
            if (!alertShouldNotify($item, $type, $notifications)) {
                continue;
            }

            $stateId = alertItemId($item, $type, $areaName);
            if (!stateTryClaim($stateId)) {
                continue;
            }

            $topic = topicSlugFromAreaName($areaName);
            $fallback = alertEnv('NTFY_FALLBACK_TOPIC', 'feuerwehr-oberndorf-verkehr');
            if ($topic === 'verkehr-andere' && is_string($fallback) && $fallback !== '') {
                $topic = $fallback;
            }

            $title = 'Verkehr: ' . $areaName;
            $message = alertBuildMessage($item, $type);
            if (deliverySend($topic, $title, $message, $areaName)) {
                $sent++;
            } else {
                stateReleaseClaim($stateId);
            }
        }
    }

    return $sent > 0 ? 0 : 0;
}

$configPath = __DIR__ . '/config/areas.json';
if (!is_file($configPath)) {
    fwrite(STDERR, "config/areas.json fehlt\n");
    exit(1);
}

$configRaw = file_get_contents($configPath);
$configDecoded = is_string($configRaw) ? json_decode($configRaw, true) : null;
if (
    !is_array($configDecoded)
    || !isset($configDecoded['areas'])
    || !is_array($configDecoded['areas'])
    || $configDecoded['areas'] === []
) {
    fwrite(STDERR, "config/areas.json ungültig oder ohne Bereiche\n");
    exit(1);
}

$config = areasLoadConfig();
$categories = areasBuildCategories($config['areas']);
if ($categories === []) {
    fwrite(STDERR, "Keine gültigen Bereiche in config/areas.json\n");
    exit(1);
}

$bigPolygonCoords = $config['bigPolygonWKT'] !== '' ? parseWKT($config['bigPolygonWKT']) : [];

$wazeUrl = alertEnv('WAZE_API_URL');
if (!is_string($wazeUrl) || $wazeUrl === '') {
    fwrite(STDERR, "WAZE_API_URL nicht gesetzt\n");
    exit(1);
}

$feed = alertFetchWazeFeed($wazeUrl);
exit(alertProcessFeed($feed, $categories, $bigPolygonCoords));