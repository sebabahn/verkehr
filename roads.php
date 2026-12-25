<?php
// roads.php – liefert OpenStreetMap-Straßengeometrie (Overpass) für den Karten-Editor

@set_time_limit(45);

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Cache-Control: public, max-age=3600');

function respondJson($status, $payload) {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

$south = filter_input(INPUT_GET, 'south', FILTER_VALIDATE_FLOAT);
$west = filter_input(INPUT_GET, 'west', FILTER_VALIDATE_FLOAT);
$north = filter_input(INPUT_GET, 'north', FILTER_VALIDATE_FLOAT);
$east = filter_input(INPUT_GET, 'east', FILTER_VALIDATE_FLOAT);

if (!is_float($south) || !is_float($west) || !is_float($north) || !is_float($east) ||
    $south < -90 || $north > 90 || $west < -180 || $east > 180 ||
    $south >= $north || $west >= $east ||
    ($north - $south) > 1.0 || ($east - $west) > 1.0) {
    respondJson(400, ['error' => 'invalid_bbox']);
}

$cacheDir = sys_get_temp_dir() . '/verkehr-roads';
$cacheKey = sha1(sprintf('%.4f,%.4f,%.4f,%.4f', $south, $west, $north, $east));
$cacheFile = $cacheDir . '/' . $cacheKey . '.json';
$cacheTtl = 7 * 24 * 60 * 60;

if (is_file($cacheFile) && (time() - filemtime($cacheFile)) < $cacheTtl) {
    $cached = @file_get_contents($cacheFile);
    if ($cached !== false) {
        echo $cached;
        exit;
    }
}

$bbox = sprintf('%.6f,%.6f,%.6f,%.6f', $south, $west, $north, $east);
$query = '[out:json][timeout:25];'
    . 'way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|living_street|road|track)(_link)?$"]'
    . '(' . $bbox . ');out geom;';

$endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
];

$context = stream_context_create([
    'http' => [
        'method' => 'POST',
        'header' => "Content-Type: application/x-www-form-urlencoded\r\n" .
                    "User-Agent: Feuerwehr-Oberndorf-Verkehrsdashboard/1.3 (Karten-Editor)\r\n" .
                    "Accept: application/json\r\n",
        'content' => 'data=' . rawurlencode($query),
        'timeout' => 12,
        'follow_location' => true,
        'max_redirects' => 3,
        'ignore_errors' => true,
    ],
]);

foreach ($endpoints as $endpoint) {
    $response = @file_get_contents($endpoint, false, $context);
    if ($response === false) {
        continue;
    }
    $decoded = json_decode($response, true);
    if (!is_array($decoded) || !isset($decoded['elements']) || !is_array($decoded['elements'])) {
        continue;
    }

    $ways = [];
    foreach ($decoded['elements'] as $element) {
        if (!is_array($element) || ($element['type'] ?? '') !== 'way' || !isset($element['geometry'])) {
            continue;
        }
        $ways[] = [
            'type' => 'way',
            'id' => $element['id'] ?? null,
            'nodes' => $element['nodes'] ?? [],
            'geometry' => $element['geometry'],
        ];
    }

    $payload = json_encode(['elements' => $ways], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if ($payload === false) {
        continue;
    }

    if (!is_dir($cacheDir)) {
        @mkdir($cacheDir, 0777, true);
    }
    if (is_dir($cacheDir) && is_writable($cacheDir)) {
        $tmpFile = $cacheFile . '.' . getmypid() . '.tmp';
        if (@file_put_contents($tmpFile, $payload) !== false) {
            @rename($tmpFile, $cacheFile);
        }
    }

    echo $payload;
    exit;
}

respondJson(502, [
    'error' => 'roads_fetch_failed',
    'message' => 'Straßendaten konnten nicht geladen werden',
]);
