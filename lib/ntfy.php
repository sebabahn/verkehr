<?php
// ntfy.php – Push-Versand über ntfy (fail-safe für alert.php)

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit;
}

/**
 * Liefert das gemeinsame ntfy-Topic für alle Verkehrswarnungen.
 * NTFY_TOPIC gewinnt; sonst gilt der bisherige Name NTFY_FALLBACK_TOPIC.
 * Sind beide leer, bleibt der bisherige Default erhalten.
 */
function ntfyConfiguredTopic(): string
{
    $topic = ntfyGetEnv('NTFY_TOPIC');
    if ($topic === null || $topic === '') {
        $topic = ntfyGetEnv('NTFY_FALLBACK_TOPIC');
    }
    if ($topic === null || $topic === '') {
        return 'feuerwehr-oberndorf-verkehr';
    }

    return $topic;
}

/**
 * Sendet eine ntfy-Nachricht. Fehler werden geloggt, liefern aber keinen Abbruch.
 */
function ntfySend(string $topic, string $title, string $message, string $priority = 'urgent'): bool
{
    $topic = trim($topic);
    if ($topic === '') {
        return false;
    }

    $server = ntfyGetEnv('NTFY_SERVER', 'https://ntfy.sh');
    if ($server === null || $server === '') {
        error_log('ntfy-Versand: NTFY_SERVER nicht gesetzt');

        return false;
    }
    if (!preg_match('#^https?://#i', $server)) {
        error_log('ntfy-Versand: NTFY_SERVER muss eine HTTP(S)-URL sein');

        return false;
    }

    $server = rtrim($server, '/');
    $url = $server . '/' . rawurlencode($topic);

    $headers = [
        'Title: ' . ntfySanitizeHeader($title),
        'Message: ' . ntfySanitizeHeader($message),
        'Priority: ' . ntfySanitizeHeader($priority),
        'User-Agent: Waze-JSON-Proxy/1.3 (Feuerwehr Oberndorf Dashboard)',
    ];

    $context = stream_context_create([
        'http' => [
            'method' => 'POST',
            'header' => implode("\r\n", $headers) . "\r\n",
            'content' => '',
            'timeout' => 10,
            'ignore_errors' => true,
            'follow_location' => 0,
        ],
    ]);

    $result = @file_get_contents($url, false, $context);
    if ($result === false) {
        error_log('ntfy-Versand fehlgeschlagen für Topic ' . $topic);

        return false;
    }

    $status = ntfyLastHttpStatus($http_response_header ?? []);

    return $status >= 200 && $status < 300;
}

function ntfySanitizeHeader(string $value): string
{
    return str_replace(["\r", "\n"], ' ', trim($value));
}

function ntfyGetEnv(string $key, ?string $default = null): ?string
{
    $value = getenv($key);
    if (is_string($value) && trim($value) !== '') {
        return ntfyTrimEnvValue($value);
    }

    $envFile = dirname(__DIR__) . '/.env';
    if (!is_file($envFile)) {
        return $default;
    }

    foreach (file($envFile, FILE_IGNORE_NEW_LINES) ?: [] as $line) {
        $line = rtrim($line, "\r");
        if (str_starts_with(trim($line), '#') || !str_contains($line, '=')) {
            continue;
        }
        [$envKey, $envValue] = explode('=', $line, 2);
        if (trim($envKey) === $key) {
            $trimmed = ntfyTrimEnvValue($envValue);
            return $trimmed === '' ? $default : $trimmed;
        }
    }

    return $default;
}

function ntfyTrimEnvValue(string $value): string
{
    return trim($value, " \t\"'\r\n");
}

/**
 * @param list<string> $headerLines
 */
function ntfyLastHttpStatus(array $headerLines): int
{
    $status = 0;
    foreach ($headerLines as $line) {
        if (preg_match('#^HTTP/\d\.\d\s+(\d{3})#', $line, $matches)) {
            $status = (int) $matches[1];
        }
    }

    return $status;
}