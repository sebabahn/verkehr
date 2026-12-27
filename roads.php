<?php
// roads.php – liefert OpenStreetMap-Straßengeometrie (Overpass) für den Karten-Editor

@set_time_limit(30);
@ini_set('display_errors', '0');

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Cache-Control: public, max-age=3600');

function respondJson($status, $payload) {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function extractOsmMapWays($response) {
    if (!is_string($response) || $response === '') {
        return null;
    }
    $decoded = json_decode($response, true);
    if (!is_array($decoded) || !isset($decoded['elements']) || !is_array($decoded['elements'])) {
        return null;
    }

    $nodes = [];
    foreach ($decoded['elements'] as $element) {
        if (is_array($element) && ($element['type'] ?? '') === 'node' && isset($element['id'], $element['lat'], $element['lon'])) {
            $nodes[(string) $element['id']] = ['lat' => (float) $element['lat'], 'lon' => (float) $element['lon']];
        }
    }

    $allowedHighway = '/^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|living_street|road|track)(_link)?$/';
    $ways = [];
    foreach ($decoded['elements'] as $element) {
        if (!is_array($element) || ($element['type'] ?? '') !== 'way') {
            continue;
        }
        $highway = (string) ($element['tags']['highway'] ?? '');
        if ($highway === '' || !preg_match($allowedHighway, $highway)) {
            continue;
        }
        $nodeIds = [];
        $geometry = [];
        $flushRun = function () use (&$nodeIds, &$geometry, &$ways, $element) {
            if (count($geometry) >= 2) {
                $ways[] = [
                    'type' => 'way',
                    'id' => $element['id'] ?? null,
                    'nodes' => $nodeIds,
                    'geometry' => $geometry,
                ];
            }
            $nodeIds = [];
            $geometry = [];
        };
        foreach (($element['nodes'] ?? []) as $nodeId) {
            $key = (string) $nodeId;
            if (!isset($nodes[$key])) {
                // Lücke (Knoten außerhalb der Bounding-Box): Abschnitt nicht fälschlich verbinden.
                $flushRun();
                continue;
            }
            $nodeIds[] = $nodeId;
            $geometry[] = $nodes[$key];
        }
        $flushRun();
    }
    return count($ways) > 0 ? $ways : null;
}

function fetchUrlWithCurlOrStream($url) {
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        if ($ch !== false) {
            curl_setopt_array($ch, [
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => 12,
                CURLOPT_CONNECTTIMEOUT => 6,
                CURLOPT_FOLLOWLOCATION => true,
                CURLOPT_MAXREDIRS => 2,
                CURLOPT_USERAGENT => 'Feuerwehr-Oberndorf-Verkehrsdashboard/1.3 (Karten-Editor)',
                CURLOPT_HTTPHEADER => ['Accept: application/json'],
            ]);
            $response = curl_exec($ch);
            $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            if (is_string($response) && $httpCode >= 200 && $httpCode < 300) {
                return $response;
            }
            return false;
        }
    }

    $context = stream_context_create([
        'http' => [
            'method' => 'GET',
            'header' => "User-Agent: Feuerwehr-Oberndorf-Verkehrsdashboard/1.3 (Karten-Editor)\r\n" .
                        "Accept: application/json\r\n",
            'timeout' => 10,
            'follow_location' => true,
            'max_redirects' => 2,
            'ignore_errors' => true,
        ],
    ]);
    $response = @file_get_contents($url, false, $context);
    return $response === false ? false : $response;
}

function extractRoadWays($response) {
    if (!is_string($response) || $response === '') {
        return null;
    }
    $decoded = json_decode($response, true);
    if (!is_array($decoded) || !isset($decoded['elements']) || !is_array($decoded['elements'])) {
        return null;
    }
    $remark = strtolower((string) ($decoded['remark'] ?? ''));
    if ($remark !== '' && (strpos($remark, 'error') !== false || strpos($remark, 'timed out') !== false || strpos($remark, 'timeout') !== false)) {
        return null;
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
    return count($ways) > 0 ? $ways : null;
}

$south = filter_input(INPUT_GET, 'south', FILTER_VALIDATE_FLOAT);
$west = filter_input(INPUT_GET, 'west', FILTER_VALIDATE_FLOAT);
$north = filter_input(INPUT_GET, 'north', FILTER_VALIDATE_FLOAT);
$east = filter_input(INPUT_GET, 'east', FILTER_VALIDATE_FLOAT);

if (!is_float($south) || !is_float($west) || !is_float($north) || !is_float($east) ||
    $south < -90 || $north > 90 || $west < -180 || $east > 180 ||
    $south >= $north || $west >= $east ||
    ($north - $south) > 2.0 || ($east - $west) > 2.0) {
    respondJson(400, ['error' => 'invalid_bbox']);
}

// Bounding-Box auf ein 0,01°-Raster ausweiten, damit kleine Kartenverschiebungen denselben Cache nutzen.
$grid = 0.01;
$south = floor($south / $grid) * $grid;
$west = floor($west / $grid) * $grid;
$north = ceil($north / $grid) * $grid;
$east = ceil($east / $grid) * $grid;

$cacheDir = sys_get_temp_dir() . '/verkehr-roads-' . substr(md5(__DIR__), 0, 8);
$cacheKey = sha1('v3|' . sprintf('%.4f,%.4f,%.4f,%.4f', $south, $west, $north, $east));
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
$query = '[out:json][timeout:20];'
    . 'way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|living_street|road|track)(_link)?$"]'
    . '(' . $bbox . ');out geom;';

$endpoints = [
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass-api.de/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
];

$ways = null;

// Primärquelle: offizielle OSM-API (zuverlässig, liefert Knoten und Ways als JSON).
$latSpan = $north - $south;
$lngSpan = $east - $west;
$scale = 1.0;
if ($latSpan > 0.8) {
    $scale = min($scale, 0.8 / $latSpan);
}
if ($lngSpan > 0.8) {
    $scale = min($scale, 0.8 / $lngSpan);
}
$area = $latSpan * $lngSpan;
if ($area > 0.24) {
    $scale = min($scale, sqrt(0.24 / $area));
}
$apiSouth = $south;
$apiNorth = $north;
$apiWest = $west;
$apiEast = $east;
if ($scale < 1.0) {
    $centerLat = ($south + $north) / 2;
    $centerLng = ($west + $east) / 2;
    $halfLat = ($latSpan * $scale) / 2;
    $halfLng = ($lngSpan * $scale) / 2;
    $apiSouth = $centerLat - $halfLat;
    $apiNorth = $centerLat + $halfLat;
    $apiWest = $centerLng - $halfLng;
    $apiEast = $centerLng + $halfLng;
}
$osmApiUrl = 'https://api.openstreetmap.org/api/0.6/map.json?bbox=' . rawurlencode(sprintf('%.6f,%.6f,%.6f,%.6f', $apiWest, $apiSouth, $apiEast, $apiNorth));
$osmApiResponse = fetchUrlWithCurlOrStream($osmApiUrl);
if (is_string($osmApiResponse)) {
    $ways = extractOsmMapWays($osmApiResponse);
}

if ($ways === null && function_exists('curl_multi_init')) {
    $multi = curl_multi_init();
    $handles = [];
    foreach ($endpoints as $endpoint) {
        $ch = curl_init($endpoint);
        if ($ch === false) {
            continue;
        }
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => 'data=' . rawurlencode($query),
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 12,
            CURLOPT_CONNECTTIMEOUT => 6,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_MAXREDIRS => 2,
            CURLOPT_USERAGENT => 'Feuerwehr-Oberndorf-Verkehrsdashboard/1.3 (Karten-Editor)',
            CURLOPT_HTTPHEADER => ['Accept: application/json'],
        ]);
        curl_multi_add_handle($multi, $ch);
        $handles[] = $ch;
    }

    do {
        $multiStatus = curl_multi_exec($multi, $active);
        if ($active) {
            $selected = curl_multi_select($multi, 1.0);
            if ($selected === -1) {
                usleep(10000);
            }
        }
    } while ($active && $multiStatus === CURLM_OK);

    foreach ($handles as $ch) {
        $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $response = curl_multi_getcontent($ch);
        if ($ways === null && $httpCode >= 200 && $httpCode < 300) {
            $candidate = extractRoadWays($response);
            if ($candidate !== null) {
                $ways = $candidate;
            }
        }
        curl_multi_remove_handle($multi, $ch);
    }
    curl_multi_close($multi);
} elseif ($ways === null) {
    $context = stream_context_create([
        'http' => [
            'method' => 'POST',
            'header' => "Content-Type: application/x-www-form-urlencoded\r\n" .
                        "User-Agent: Feuerwehr-Oberndorf-Verkehrsdashboard/1.3 (Karten-Editor)\r\n" .
                        "Accept: application/json\r\n",
            'content' => 'data=' . rawurlencode($query),
            'timeout' => 10,
            'follow_location' => true,
            'max_redirects' => 2,
            'ignore_errors' => true,
        ],
    ]);

    foreach ($endpoints as $endpoint) {
        $response = @file_get_contents($endpoint, false, $context);
        if ($response === false) {
            continue;
        }
        $candidate = extractRoadWays($response);
        if ($candidate !== null) {
            $ways = $candidate;
            break;
        }
    }
}

if ($ways === null) {
    respondJson(502, [
        'error' => 'roads_fetch_failed',
        'message' => 'Straßendaten konnten nicht geladen werden',
    ]);
}

$payload = json_encode(['elements' => $ways], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
if ($payload === false) {
    respondJson(500, ['error' => 'roads_encode_failed']);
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
