<?php
// ntfy.php – Push-Versand über ntfy (fail-safe für alert.php)

declare(strict_types=1);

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
    if (is_string($value) && $value !== '') {
        return $value;
    }

    $envFile = dirname(__DIR__) . '/.env';
    if (!is_file($envFile)) {
        return $default;
    }

    foreach (file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [] as $line) {
        if (str_starts_with(trim($line), '#') || !str_contains($line, '=')) {
            continue;
        }
        [$envKey, $envValue] = explode('=', $line, 2);
        if (trim($envKey) === $key) {
            return trim($envValue, " \t\"'");
        }
    }

    return $default;
}

/**
 * @param list<string> $headerLines
 */
function ntfyLastHttpStatus(array $headerLines): int
{
    foreach ($headerLines as $line) {
        if (preg_match('#^HTTP/\d\.\d\s+(\d{3})#', $line, $matches)) {
            return (int) $matches[1];
        }
    }

    return 0;
}