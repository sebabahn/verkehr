<?php
// rate-limit.php – IP-basiertes Rate Limiting mit Zeitfenster-Zählung im Dateisystem.
//
// Hintergrund: proxy.php leitet Anfragen an die Waze-API weiter. Ohne Limit kann ein
// einzelner Client die Upstream-API mit Requests fluten (Abuse/DoS). Die Limitierung
// zählt pro IP und Zeitfenster; nach Überschreitung wird HTTP 429 mit Retry-After
// zurückgegeben, damit Clients gezielt zurückwarten können.
//
// Die Zählung lebt in einer Cache-Datei pro Client-Key unter sys_get_temp_dir(),
// die mit flock() gegen parallele Zugriffe abgesichert ist.

declare(strict_types=1);

/**
 * Liest eine Ganzzahl aus den Umgebungsvariablen mit Fallback.
 */
function rateLimitEnvInt(string $key, int $default): int
{
    $raw = getenv($key);
    if (!is_string($raw) || $raw === '') {
        return $default;
    }

    return is_numeric($raw) ? (int) $raw : $default;
}

/**
 * Prüft (und bei Bedarf bucht) eine Anfrage für den gegebenen Client-Key.
 *
 * @param string $bucketName    Name des Zählers, z.B. 'waze-proxy'
 * @param int    $maxRequests  Maximale Requests pro Zeitfenster
 * @param int    $windowSeconds Länge des Zeitfensters in Sekunden
 * @param string $clientKey    Identifier des Clients (gehashte IP)
 * @return array{allowed: bool, remaining: int, retryAfter: int}
 *              retryAfter = Sekunden bis zum nächsten erlaubten Request (0 wenn allowed)
 */
function rateLimitCheck(string $bucketName, int $maxRequests, int $windowSeconds, string $clientKey): array
{
    if ($maxRequests < 1 || $windowSeconds < 1) {
        return ['allowed' => true, 'remaining' => 0, 'retryAfter' => 0];
    }

    $now = time();
    $windowStart = intdiv($now, $windowSeconds) * $windowSeconds;

    $handle = rateLimitOpenFile(rateLimitStoragePath($bucketName, $clientKey));
    if ($handle === false) {
        // Storage nicht verfügbar: im Zweifel durchlassen statt Dashboard lahmlegen.
        return ['allowed' => true, 'remaining' => $maxRequests, 'retryAfter' => 0];
    }

    rateLimitLock($handle);
    $count = rateLimitReadCount($handle, $windowStart);

    if ($count >= $maxRequests) {
        rateLimitUnlock($handle);
        return ['allowed' => false, 'remaining' => 0, 'retryAfter' => max(1, $windowSeconds - (($now - $windowStart) % $windowSeconds))];
    }

    rateLimitWriteCount($handle, $windowStart, $count + 1);
    rateLimitUnlock($handle);

    return [
        'allowed' => true,
        'remaining' => max(0, $maxRequests - $count - 1),
        'retryAfter' => 0,
    ];
}

/**
 * Sendet eine 429-Antwort mit Retry-After und JSON-Body. Beendet das Skript.
 */
function rateLimitRespond(array $limitResult, string $message = 'Rate-Limit überschritten. Bitte später erneut versuchen.'): void
{
    http_response_code(429);
    header('Retry-After: ' . max(1, (int) $limitResult['retryAfter']));
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, no-store, must-revalidate');
    header('Pragma: no-cache');
    header('Expires: 0');
    echo json_encode([
        'error' => 'rate_limit_exceeded',
        'message' => $message,
        'time' => date('c'),
        'retryAfter' => max(1, (int) $limitResult['retryAfter']),
    ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
    exit;
}

/**
 * Erzeugt einen Pseudonym-Schlüssel für die Zählung, ohne die rohe IP-Adresse
 * zu speichern. Der serverseitige Secret verhindert, dass Clients ihre
 * Zähl-Schlüssel selbst erraten.
 */
function rateLimitClientKey(string $remoteAddress, string $endpoint = ''): string
{
    $secret = getenv('RATE_LIMIT_SECRET_KEY');
    if (!is_string($secret) || $secret === '') {
        $secret = 'verkehr-rate-limit-default-development-secret';
    }
    return substr(hash_hmac('sha256', $endpoint . '|' . $remoteAddress, $secret), 0, 32);
}

function rateLimitStoragePath(string $bucketName, string $clientKey): string
{
    $safeBucket = preg_replace('/[^a-z0-9_-]/i', '', $bucketName) ?: 'default';
    $safeKey = preg_replace('/[^a-f0-9]/i', '', $clientKey) ?: 'default';

    return sys_get_temp_dir() . '/verkehr_rate_limit_' . $safeBucket . '_' . $safeKey . '.json';
}

/**
 * @return resource|false
 */
function rateLimitOpenFile(string $file)
{
    $dir = dirname($file);
    if (!is_dir($dir) && @mkdir($dir, 0770, true) === false) {
        return false;
    }

    return @fopen($file, 'c+');
}

/**
 * @param resource $handle
 */
function rateLimitLock($handle): void
{
    flock($handle, LOCK_EX);
}

/**
 * @param resource $handle
 */
function rateLimitReadCount($handle, int $windowStart): int
{
    $raw = stream_get_contents($handle);
    if (!is_string($raw) || $raw === '') {
        return 0;
    }

    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        return 0;
    }

    $value = $decoded[$windowStart] ?? 0;

    return is_numeric($value) ? (int) $value : 0;
}

/**
 * @param resource $handle
 */
function rateLimitWriteCount($handle, int $windowStart, int $count): void
{
    rewind($handle);
    ftruncate($handle, 0);
    fwrite($handle, (string) json_encode([$windowStart => $count]));
    fflush($handle);
}

/**
 * @param resource $handle
 */
function rateLimitUnlock($handle): void
{
    flock($handle, LOCK_UN);
    fclose($handle);
}
