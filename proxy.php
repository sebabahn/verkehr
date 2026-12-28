<?php
// proxy.php - Erweiterter Waze JSON-Proxy für Feuerwehr-Dashboard

require_once __DIR__ . '/rate-limit.php';

// Rate Limiting pro IP, damit ein einzelner Client die Upstream-Waze-API nicht
// fluten kann. Über Umgebungsvariablen anpassbar (siehe .env.example).
$rateLimitMax = (int) rateLimitEnvInt('RATE_LIMIT_MAX_REQUESTS', 120);
$rateLimitWindow = (int) rateLimitEnvInt('RATE_LIMIT_WINDOW_SECONDS', 300);
$clientKey = rateLimitClientKey($_SERVER['REMOTE_ADDR'] ?? '', 'waze-proxy');
$limitResult = rateLimitCheck('waze-proxy', $rateLimitMax, $rateLimitWindow, $clientKey);
if (!$limitResult['allowed']) {
    rateLimitRespond($limitResult, 'Rate-Limit überschritten. Bitte später erneut versuchen.');
}

header('Content-Type: application/json; charset=utf-8');

// CORS Whitelist - nur spezifische vertraute Domains erlauben
$allowedOrigins = [
    'https://sebabahn.at',
    'https://www.sebabahn.at',
    'https://sebabahn.github.io',
    'http://localhost:8080',
    'http://localhost:3000',
];

if (isset($_SERVER['HTTP_ORIGIN']) && in_array($_SERVER['HTTP_ORIGIN'], $allowedOrigins)) {
    header('Access-Control-Allow-Origin: ' . $_SERVER['HTTP_ORIGIN']);
}

header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-CSRF-Token');
header('Access-Control-Max-Age: 3600');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit;
}

//header('Cache-Control: public, max-age=5');   // 90 Sekunden Cache

header("Cache-Control: no-cache, no-store, must-revalidate");
header("Pragma: no-cache");
header("Expires: 0");

/**
 * Load .env file from script directory (simple KEY=VALUE parser, no external deps)
 */
function loadEnvFile($dir) {
    $envFile = $dir . '/.env';
    if (!file_exists($envFile)) {
        return [];
    }
    
    $env = [];
    $lines = file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    
    foreach ($lines as $line) {
        // Skip comments
        if (strpos(trim($line), '#') === 0) {
            continue;
        }
        
        // Parse KEY=VALUE
        if (strpos($line, '=') !== false) {
            [$key, $value] = explode('=', $line, 2);
            $key = trim($key);
            $value = trim($value);
            
            // Remove quotes from value
            if ((strpos($value, '"') === 0 && strrpos($value, '"') === strlen($value) - 1) ||
                (strpos($value, "'") === 0 && strrpos($value, "'") === strlen($value) - 1)) {
                $value = substr($value, 1, -1);
            }
            
            if ($key !== '') {
                $env[$key] = $value;
            }
        }
    }
    
    return $env;
}

/**
 * Get environment variable with .env fallback
 */
function getEnvVar($key, $default = null) {
    $value = getenv($key);
    if ($value !== false && $value !== '') {
        return $value;
    }
    
    // Try .env file from script directory
    $scriptDir = __DIR__;
    $env = loadEnvFile($scriptDir);
    
    if (isset($env[$key])) {
        return $env[$key];
    }
    
    return $default;
}

// === Waze API Configuration ===
// Load from environment variables (.env file or server config)
$waze_api_url = getEnvVar('WAZE_API_URL', null);

if ($waze_api_url === null || $waze_api_url === '') {
    http_response_code(503);
    echo json_encode([
        'error'   => 'config_missing',
        'message' => 'Konfigurationsfehler: WAZE_API_URL nicht gesetzt',
        'time'    => date('c')
    ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
    exit;
}

// Erweiterte Parameter (hier kannst du filtern)
$query_params = [
    'format' => '1',
    // 'types' => 'alerts,jams,irregularities',     // alle Typen (Standard)
    // 'alerts' => 'accident,road_closed,hazard',   // nur bestimmte Alerts
    'thumbsup' => 'true'                           // Thumbs-Up Anzahl mitliefern
];

$full_url = $waze_api_url . '?' . http_build_query($query_params);

// Optional: ETag für besseres Caching
$if_none_match = $_SERVER['HTTP_IF_NONE_MATCH'] ?? '';
$our_etag = '"' . md5($full_url . date('Y-m-d\TH')) . '"';

if ($if_none_match === $our_etag) {
    http_response_code(304);
    exit;
}
header('ETag: ' . $our_etag);

// User-Agent (wichtig, damit Waze nicht blockt)
$context = stream_context_create([
    'http' => [
        'method'        => 'GET',
        'header'        => "User-Agent: Waze-JSON-Proxy/1.3 (Feuerwehr Oberndorf Dashboard)\r\n" .
                           "Accept: application/json\r\n",
        'timeout'       => 12,
        'follow_location'=> true,
        'max_redirects' => 5,
        'ignore_errors' => true,
    ]
]);

$content = @file_get_contents($full_url, false, $context);

if ($content === false) {
    $error = error_get_last();
    http_response_code(502);
    echo json_encode([
        'error'   => 'could_not_fetch',
        'message' => 'Fehler beim Abruf des Waze-Feeds',
        'time'    => date('c')
    ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
    exit;
}

// Original-Statuscode weiterleiten
$http_response_header_lines = $http_response_header ?? [];
foreach ($http_response_header_lines as $line) {
    if (preg_match('#^HTTP/\d\.\d\s+(\d{3})#', $line, $m)) {
        http_response_code((int)$m[1]);
        break;
    }
}

// JSON direkt ausgeben
echo $content;
exit;