<?php
// webpush.php – Web-Push-Versand (VAPID, Subscriptions) ohne Zusatzbibliothek

declare(strict_types=1);

const WEBPUSH_STORAGE_FILE = 'webpush_subscriptions.json';
const WEBPUSH_MAX_SUBSCRIPTIONS = 200;
const WEBPUSH_TTL_SECONDS = 86400;
const WEBPUSH_JWT_TTL_SECONDS = 43200;

function webpushGetEnv(string $key, ?string $default = null): ?string
{
    $value = getenv($key);
    if (is_string($value) && trim($value) !== '') {
        return webpushTrimEnvValue($value);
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
            $trimmed = webpushTrimEnvValue($envValue);
            return $trimmed === '' ? $default : $trimmed;
        }
    }

    return $default;
}

function webpushTrimEnvValue(string $value): string
{
    return trim($value, " \t\"'\r\n");
}

function webpushIsEnabled(): bool
{
    $raw = strtolower((string) webpushGetEnv('WEB_PUSH_ENABLED', 'false'));

    return in_array($raw, ['1', 'true', 'yes', 'on'], true);
}

/**
 * Web Push ist nur sendebereit, wenn der Kanal eingeschaltet ist und gültige VAPID-Schlüssel vorliegen.
 */
function webpushIsReady(): bool
{
    if (!webpushIsEnabled()) {
        return false;
    }

    return webpushLoadVapidKeys() !== null;
}

function webpushBase64UrlEncode(string $binary): string
{
    return rtrim(strtr(base64_encode($binary), '+/', '-_'), '=');
}

function webpushBase64UrlDecode(string $value): ?string
{
    $value = trim($value);
    if ($value === '' || preg_match('/[^A-Za-z0-9\-_]/', $value)) {
        return null;
    }

    $remainder = strlen($value) % 4;
    if ($remainder > 0) {
        $value .= str_repeat('=', 4 - $remainder);
    }

    $decoded = base64_decode(strtr($value, '-_', '+/'), true);

    return is_string($decoded) ? $decoded : null;
}

function webpushPadCoordinate(string $bytes): string
{
    return str_pad($bytes, 32, "\0", STR_PAD_LEFT);
}

/**
 * @return array{publicKey: string, privateKey: string, publicPem: string, privatePem: \OpenSSLAsymmetricKey}|null
 */
function webpushLoadVapidKeys(): ?array
{
    $publicEncoded = webpushGetEnv('VAPID_PUBLIC_KEY');
    $privateEncoded = webpushGetEnv('VAPID_PRIVATE_KEY');
    if (!is_string($publicEncoded) || !is_string($privateEncoded)) {
        return null;
    }

    $publicRaw = webpushBase64UrlDecode($publicEncoded);
    $privateRaw = webpushBase64UrlDecode($privateEncoded);
    if (!is_string($publicRaw) || strlen($publicRaw) !== 65 || $publicRaw[0] !== "\x04") {
        return null;
    }
    if (!is_string($privateRaw) || strlen($privateRaw) !== 32) {
        return null;
    }

    $x = substr($publicRaw, 1, 32);
    $y = substr($publicRaw, 33, 32);
    $privateKey = webpushPrivateKeyFromComponents($privateRaw, $x, $y);
    if ($privateKey === null) {
        return null;
    }

    $details = openssl_pkey_get_details($privateKey);
    if (!is_array($details) || !isset($details['key']) || !is_string($details['key'])) {
        return null;
    }

    return [
        'publicKey' => $publicEncoded,
        'privateKey' => $privateEncoded,
        'publicPem' => $details['key'],
        'privatePem' => $privateKey,
    ];
}

/**
 * @return \OpenSSLAsymmetricKey|null
 */
function webpushPrivateKeyFromComponents(string $d, string $x, string $y)
{
    $key = openssl_pkey_new([
        'private_key_type' => OPENSSL_KEYTYPE_EC,
        'curve_name' => 'prime256v1',
        'ec' => [
            'curve_name' => 'prime256v1',
            'd' => webpushPadCoordinate($d),
            'x' => webpushPadCoordinate($x),
            'y' => webpushPadCoordinate($y),
        ],
    ]);

    return $key instanceof OpenSSLAsymmetricKey ? $key : null;
}

/**
 * @return \OpenSSLAsymmetricKey|null
 */
function webpushPublicKeyFromUncompressed(string $uncompressed)
{
    if (strlen($uncompressed) !== 65 || $uncompressed[0] !== "\x04") {
        return null;
    }

    $key = openssl_pkey_new([
        'private_key_type' => OPENSSL_KEYTYPE_EC,
        'curve_name' => 'prime256v1',
        'ec' => [
            'curve_name' => 'prime256v1',
            'x' => substr($uncompressed, 1, 32),
            'y' => substr($uncompressed, 33, 32),
        ],
    ]);

    return $key instanceof OpenSSLAsymmetricKey ? $key : null;
}

/**
 * Erzeugt ein VAPID-Schlüsselpaar im URL-sicheren Base64-Format.
 *
 * @return array{publicKey: string, privateKey: string}|null
 */
function webpushGenerateVapidKeys(): ?array
{
    $key = openssl_pkey_new([
        'private_key_type' => OPENSSL_KEYTYPE_EC,
        'curve_name' => 'prime256v1',
    ]);
    if (!$key instanceof OpenSSLAsymmetricKey) {
        return null;
    }

    $details = openssl_pkey_get_details($key);
    if (!is_array($details) || !isset($details['ec']['x'], $details['ec']['y'], $details['ec']['d'])) {
        return null;
    }

    $publicRaw = "\x04" . webpushPadCoordinate($details['ec']['x']) . webpushPadCoordinate($details['ec']['y']);
    $privateRaw = webpushPadCoordinate($details['ec']['d']);

    return [
        'publicKey' => webpushBase64UrlEncode($publicRaw),
        'privateKey' => webpushBase64UrlEncode($privateRaw),
    ];
}

function webpushSubject(): string
{
    $subject = webpushGetEnv('VAPID_SUBJECT', 'mailto:verkehr@localhost');
    if (!is_string($subject) || $subject === '') {
        return 'mailto:verkehr@localhost';
    }

    return $subject;
}

function webpushStoragePath(): string
{
    $configured = webpushGetEnv('WEB_PUSH_SUBSCRIPTIONS_FILE');
    if (is_string($configured) && $configured !== '') {
        return $configured;
    }

    return sys_get_temp_dir() . '/verkehr_' . WEBPUSH_STORAGE_FILE;
}

/**
 * @return list<array{endpoint: string, keys: array{p256dh: string, auth: string}}>
 */
function webpushLoadSubscriptions(): array
{
    $path = webpushStoragePath();
    if (is_link($path) || !is_file($path)) {
        return [];
    }

    $raw = @file_get_contents($path);
    if (!is_string($raw) || $raw === '') {
        return [];
    }

    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        return [];
    }

    $subscriptions = [];
    foreach ($decoded as $entry) {
        $normalized = webpushNormalizeSubscription($entry);
        if ($normalized !== null) {
            $subscriptions[] = $normalized;
        }
    }

    return $subscriptions;
}

/**
 * @param mixed $entry
 * @return array{endpoint: string, keys: array{p256dh: string, auth: string}}|null
 */
function webpushNormalizeSubscription($entry): ?array
{
    if (!is_array($entry)) {
        return null;
    }

    $endpoint = isset($entry['endpoint']) && is_string($entry['endpoint']) ? trim($entry['endpoint']) : '';
    $keys = is_array($entry['keys'] ?? null) ? $entry['keys'] : [];
    $p256dh = isset($keys['p256dh']) && is_string($keys['p256dh']) ? trim($keys['p256dh']) : '';
    $auth = isset($keys['auth']) && is_string($keys['auth']) ? trim($keys['auth']) : '';

    if ($endpoint === '' || $p256dh === '' || $auth === '') {
        return null;
    }
    if (!webpushEndpointLooksValid($endpoint)) {
        return null;
    }

    $p256dhRaw = webpushBase64UrlDecode($p256dh);
    $authRaw = webpushBase64UrlDecode($auth);
    if (!is_string($p256dhRaw) || strlen($p256dhRaw) !== 65 || $p256dhRaw[0] !== "\x04") {
        return null;
    }
    if (!is_string($authRaw) || strlen($authRaw) !== 16) {
        return null;
    }

    return [
        'endpoint' => $endpoint,
        'keys' => [
            'p256dh' => $p256dh,
            'auth' => $auth,
        ],
    ];
}

function webpushEndpointLooksValid(string $endpoint): bool
{
    if (strlen($endpoint) > 2048) {
        return false;
    }

    $parts = parse_url($endpoint);
    if (!is_array($parts) || ($parts['scheme'] ?? '') !== 'https' || !isset($parts['host'])) {
        return false;
    }

    $host = strtolower((string) $parts['host']);

    return $host !== '' && $host !== 'localhost' && !str_ends_with($host, '.localhost');
}

function webpushEndpointIsAllowed(string $endpoint): bool
{
    if (!webpushEndpointLooksValid($endpoint)) {
        return false;
    }

    $parts = parse_url($endpoint);
    if (!is_array($parts) || ($parts['scheme'] ?? '') !== 'https' || !isset($parts['host'])) {
        return false;
    }

    $host = strtolower((string) $parts['host']);
    if ($host === '' || $host === 'localhost' || str_ends_with($host, '.localhost')) {
        return false;
    }

    $ips = webpushResolveHost($host);
    if ($ips === []) {
        return false;
    }

    foreach ($ips as $ip) {
        if (!webpushIpIsPublic($ip)) {
            return false;
        }
    }

    return true;
}

/**
 * @return list<string>
 */
function webpushResolveHost(string $host): array
{
    if (filter_var($host, FILTER_VALIDATE_IP)) {
        return [$host];
    }

    $records = @dns_get_record($host, DNS_A + DNS_AAAA);
    $ips = [];
    if (is_array($records)) {
        foreach ($records as $record) {
            if (isset($record['ip']) && is_string($record['ip'])) {
                $ips[] = $record['ip'];
            }
            if (isset($record['ipv6']) && is_string($record['ipv6'])) {
                $ips[] = $record['ipv6'];
            }
        }
    }

    if ($ips === []) {
        $fallback = gethostbyname($host);
        if (is_string($fallback) && $fallback !== $host && filter_var($fallback, FILTER_VALIDATE_IP)) {
            $ips[] = $fallback;
        }
    }

    return array_values(array_unique($ips));
}

function webpushIpIsPublic(string $ip): bool
{
    return filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) !== false;
}

/**
 * @param array{endpoint: string, keys: array{p256dh: string, auth: string}} $subscription
 */
function webpushSaveSubscription(array $subscription): bool
{
    $normalized = webpushNormalizeSubscription($subscription);
    if ($normalized === null || !webpushEndpointIsAllowed($normalized['endpoint'])) {
        return false;
    }

    return webpushMutateSubscriptions(static function (array $subscriptions) use ($normalized): array {
        $next = [];
        foreach ($subscriptions as $existing) {
            if ($existing['endpoint'] !== $normalized['endpoint']) {
                $next[] = $existing;
            }
        }
        $next[] = $normalized;
        if (count($next) > WEBPUSH_MAX_SUBSCRIPTIONS) {
            $next = array_slice($next, -WEBPUSH_MAX_SUBSCRIPTIONS);
        }

        return $next;
    });
}

function webpushRemoveSubscription(string $endpoint): bool
{
    $endpoint = trim($endpoint);
    if ($endpoint === '') {
        return false;
    }

    return webpushMutateSubscriptions(static function (array $subscriptions) use ($endpoint): array {
        return array_values(array_filter(
            $subscriptions,
            static fn (array $existing): bool => $existing['endpoint'] !== $endpoint
        ));
    });
}

/**
 * @param callable(list<array{endpoint: string, keys: array{p256dh: string, auth: string}}>): list<array{endpoint: string, keys: array{p256dh: string, auth: string}}> $mutator
 */
function webpushMutateSubscriptions(callable $mutator): bool
{
    $path = webpushStoragePath();
    $dir = dirname($path);
    if (!is_dir($dir) && @mkdir($dir, 0770, true) === false) {
        return false;
    }
    if (is_link($path)) {
        return false;
    }

    $handle = @fopen($path, 'c+');
    if ($handle === false) {
        return false;
    }
    if (!flock($handle, LOCK_EX)) {
        fclose($handle);

        return false;
    }

    rewind($handle);
    $raw = stream_get_contents($handle);
    $decoded = is_string($raw) && $raw !== '' ? json_decode($raw, true) : [];
    $current = [];
    if (is_array($decoded)) {
        foreach ($decoded as $entry) {
            $normalized = webpushNormalizeSubscription($entry);
            if ($normalized !== null) {
                $current[] = $normalized;
            }
        }
    }

    $next = $mutator($current);
    $payload = json_encode(array_values($next), JSON_UNESCAPED_SLASHES);
    $ok = false;
    if (is_string($payload)) {
        rewind($handle);
        if (ftruncate($handle, 0) !== false) {
            $written = fwrite($handle, $payload);
            $ok = $written !== false && $written === strlen($payload) && fflush($handle);
        }
    }

    flock($handle, LOCK_UN);
    fclose($handle);
    @chmod($path, 0660);

    return $ok;
}

function webpushEcdsaDerToRaw(string $der): ?string
{
    $offset = 0;
    $length = strlen($der);
    if ($length < 8 || $der[$offset] !== "\x30") {
        return null;
    }
    $offset++;
    $seqLen = ord($der[$offset]);
    $offset++;
    if ($seqLen & 0x80) {
        $lenBytes = $seqLen & 0x7f;
        if ($lenBytes < 1 || $offset + $lenBytes > $length) {
            return null;
        }
        $offset += $lenBytes;
    }

    $readInt = static function () use ($der, $length, &$offset): ?string {
        if ($offset >= $length || $der[$offset] !== "\x02") {
            return null;
        }
        $offset++;
        if ($offset >= $length) {
            return null;
        }
        $intLen = ord($der[$offset]);
        $offset++;
        if ($intLen < 1 || $offset + $intLen > $length) {
            return null;
        }
        $int = substr($der, $offset, $intLen);
        $offset += $intLen;
        $int = ltrim($int, "\x00");
        if (strlen($int) > 32) {
            return null;
        }

        return str_pad($int, 32, "\x00", STR_PAD_LEFT);
    };

    $r = $readInt();
    $s = $readInt();
    if ($r === null || $s === null) {
        return null;
    }

    return $r . $s;
}

/**
 * @param array{publicKey: string, privatePem: \OpenSSLAsymmetricKey} $keys
 */
function webpushCreateVapidJwt(string $audience, array $keys): ?string
{
    $header = webpushBase64UrlEncode(json_encode(['typ' => 'JWT', 'alg' => 'ES256'], JSON_UNESCAPED_SLASHES) ?: '');
    $payload = webpushBase64UrlEncode(json_encode([
        'aud' => $audience,
        'exp' => time() + WEBPUSH_JWT_TTL_SECONDS,
        'sub' => webpushSubject(),
    ], JSON_UNESCAPED_SLASHES) ?: '');
    if ($header === '' || $payload === '') {
        return null;
    }

    $signingInput = $header . '.' . $payload;
    $der = '';
    if (!openssl_sign($signingInput, $der, $keys['privatePem'], OPENSSL_ALGO_SHA256)) {
        return null;
    }
    $raw = webpushEcdsaDerToRaw($der);
    if ($raw === null) {
        return null;
    }

    return $signingInput . '.' . webpushBase64UrlEncode($raw);
}

function webpushAudienceFromEndpoint(string $endpoint): ?string
{
    $parts = parse_url($endpoint);
    if (!is_array($parts) || !isset($parts['scheme'], $parts['host'])) {
        return null;
    }

    $audience = $parts['scheme'] . '://' . $parts['host'];
    if (isset($parts['port'])) {
        $audience .= ':' . $parts['port'];
    }

    return $audience;
}

/**
 * Verschlüsselt den Payload nach RFC 8291 / RFC 8188 (aes128gcm).
 *
 * @param array{endpoint: string, keys: array{p256dh: string, auth: string}} $subscription
 */
function webpushEncryptPayload(array $subscription, string $payload): ?string
{
    $uaPublic = webpushBase64UrlDecode($subscription['keys']['p256dh']);
    $authSecret = webpushBase64UrlDecode($subscription['keys']['auth']);
    if (!is_string($uaPublic) || !is_string($authSecret)) {
        return null;
    }

    $uaKey = webpushPublicKeyFromUncompressed($uaPublic);
    if ($uaKey === null) {
        return null;
    }

    $localKey = openssl_pkey_new([
        'private_key_type' => OPENSSL_KEYTYPE_EC,
        'curve_name' => 'prime256v1',
    ]);
    if (!$localKey instanceof OpenSSLAsymmetricKey) {
        return null;
    }

    $localDetails = openssl_pkey_get_details($localKey);
    if (!is_array($localDetails) || !isset($localDetails['ec']['x'], $localDetails['ec']['y'])) {
        return null;
    }
    $asPublic = "\x04" . webpushPadCoordinate($localDetails['ec']['x']) . webpushPadCoordinate($localDetails['ec']['y']);

    $shared = openssl_pkey_derive($uaKey, $localKey);
    if (!is_string($shared) || $shared === '') {
        return null;
    }

    $ikm = hash_hkdf('sha256', $shared, 32, "WebPush: info\0" . $uaPublic . $asPublic, $authSecret);
    $salt = random_bytes(16);
    $cek = hash_hkdf('sha256', $ikm, 16, "Content-Encoding: aes128gcm\0", $salt);
    $nonce = hash_hkdf('sha256', $ikm, 12, "Content-Encoding: nonce\0", $salt);

    $plaintext = $payload . "\x02";
    $tag = '';
    $ciphertext = openssl_encrypt($plaintext, 'aes-128-gcm', $cek, OPENSSL_RAW_DATA, $nonce, $tag);
    if (!is_string($ciphertext) || strlen($tag) !== 16) {
        return null;
    }

    $recordSize = pack('N', 4096);

    return $salt . $recordSize . chr(65) . $asPublic . $ciphertext . $tag;
}

/**
 * Entschlüsselt einen aes128gcm-Body (für Tests).
 *
 * @param \OpenSSLAsymmetricKey $uaPrivate
 */
function webpushDecryptPayload(string $body, $uaPrivate, string $authSecret): ?string
{
    if (strlen($body) < 16 + 4 + 1 + 65 + 16) {
        return null;
    }

    $salt = substr($body, 0, 16);
    $idLen = ord($body[20]);
    $asPublic = substr($body, 21, $idLen);
    $cipherAndTag = substr($body, 21 + $idLen);
    if ($idLen !== 65 || strlen($cipherAndTag) < 16) {
        return null;
    }

    $uaDetails = openssl_pkey_get_details($uaPrivate);
    if (!is_array($uaDetails) || !isset($uaDetails['ec']['x'], $uaDetails['ec']['y'])) {
        return null;
    }
    $uaPublic = "\x04" . webpushPadCoordinate($uaDetails['ec']['x']) . webpushPadCoordinate($uaDetails['ec']['y']);

    $asKey = webpushPublicKeyFromUncompressed($asPublic);
    if ($asKey === null) {
        return null;
    }

    $shared = openssl_pkey_derive($asKey, $uaPrivate);
    if (!is_string($shared) || $shared === '') {
        return null;
    }

    $ikm = hash_hkdf('sha256', $shared, 32, "WebPush: info\0" . $uaPublic . $asPublic, $authSecret);
    $cek = hash_hkdf('sha256', $ikm, 16, "Content-Encoding: aes128gcm\0", $salt);
    $nonce = hash_hkdf('sha256', $ikm, 12, "Content-Encoding: nonce\0", $salt);

    $tag = substr($cipherAndTag, -16);
    $ciphertext = substr($cipherAndTag, 0, -16);
    $plain = openssl_decrypt($ciphertext, 'aes-128-gcm', $cek, OPENSSL_RAW_DATA, $nonce, $tag);
    if (!is_string($plain) || $plain === '') {
        return null;
    }

    $delimiter = substr($plain, -1);
    if ($delimiter !== "\x02") {
        return null;
    }

    return substr($plain, 0, -1);
}

/**
 * @param list<string> $headerLines
 */
function webpushLastHttpStatus(array $headerLines): int
{
    $status = 0;
    foreach ($headerLines as $line) {
        if (preg_match('#^HTTP/\d\.\d\s+(\d{3})#', $line, $matches)) {
            $status = (int) $matches[1];
        }
    }

    return $status;
}

/**
 * @param array{endpoint: string, keys: array{p256dh: string, auth: string}} $subscription
 */
function webpushSendToSubscription(array $subscription, string $payload): bool
{
    $keys = webpushLoadVapidKeys();
    if ($keys === null) {
        return false;
    }

    $audience = webpushAudienceFromEndpoint($subscription['endpoint']);
    if ($audience === null || !webpushEndpointIsAllowed($subscription['endpoint'])) {
        return false;
    }

    $jwt = webpushCreateVapidJwt($audience, $keys);
    $body = webpushEncryptPayload($subscription, $payload);
    if ($jwt === null || $body === null) {
        return false;
    }

    $headers = [
        'TTL: ' . WEBPUSH_TTL_SECONDS,
        'Urgency: high',
        'Content-Encoding: aes128gcm',
        'Content-Type: application/octet-stream',
        'Authorization: vapid t=' . $jwt . ', k=' . $keys['publicKey'],
        'Content-Length: ' . strlen($body),
        'User-Agent: Waze-JSON-Proxy/1.3 (Feuerwehr Oberndorf Dashboard)',
    ];

    $context = stream_context_create([
        'http' => [
            'method' => 'POST',
            'header' => implode("\r\n", $headers) . "\r\n",
            'content' => $body,
            'timeout' => 10,
            'ignore_errors' => true,
            'follow_location' => 0,
        ],
    ]);

    $result = @file_get_contents($subscription['endpoint'], false, $context);
    $status = webpushLastHttpStatus($http_response_header ?? []);
    if ($status === 404 || $status === 410) {
        webpushRemoveSubscription($subscription['endpoint']);

        return false;
    }
    if ($result === false || $status < 200 || $status >= 300) {
        error_log('Web-Push-Versand fehlgeschlagen (HTTP ' . $status . ')');

        return false;
    }

    return true;
}

/**
 * Sendet an alle gespeicherten Subscriptions. Liefert die Anzahl erfolgreicher Zustellungen.
 */
function webpushSendToAll(string $title, string $message, string $areaName = ''): int
{
    if (!webpushIsReady()) {
        return 0;
    }

    $payload = json_encode([
        'title' => $title,
        'body' => $message,
        'area' => $areaName,
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if (!is_string($payload)) {
        return 0;
    }

    $sent = 0;
    foreach (webpushLoadSubscriptions() as $subscription) {
        if (webpushSendToSubscription($subscription, $payload)) {
            $sent++;
        }
    }

    return $sent;
}
