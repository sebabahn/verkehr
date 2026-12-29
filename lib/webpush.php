<?php
// webpush.php – Web-Push-Versand (VAPID, Subscriptions) ohne Zusatzbibliothek

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit;
}

const WEBPUSH_STORAGE_FILE = 'webpush_subscriptions.json';
const WEBPUSH_MAX_SUBSCRIPTIONS = 200;
const WEBPUSH_TTL_SECONDS = 86400;
const WEBPUSH_JWT_TTL_SECONDS = 43200;
const WEBPUSH_HTTP_TIMEOUT_SECONDS = 5;
const WEBPUSH_SEND_BUDGET_SECONDS = 20;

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

    $privateKey = webpushPrivateKeyFromComponents($privateRaw, $publicRaw);
    if ($privateKey === null) {
        return null;
    }

    $details = openssl_pkey_get_details($privateKey);
    if (!is_array($details) || !isset($details['key'], $details['ec']['x'], $details['ec']['y']) || !is_string($details['key'])) {
        return null;
    }

    $configuredPublic = webpushPublicKeyFromUncompressed($publicRaw);
    $signature = '';
    if ($configuredPublic === null
        || !openssl_sign('verkehr-vapid-check', $signature, $privateKey, OPENSSL_ALGO_SHA256)
        || openssl_verify('verkehr-vapid-check', $signature, $configuredPublic, OPENSSL_ALGO_SHA256) !== 1
    ) {
        return null;
    }

    return [
        'publicKey' => $publicEncoded,
        'privateKey' => $privateEncoded,
        'publicPem' => $details['key'],
        'privatePem' => $privateKey,
    ];
}

function webpushDerLength(int $length): string
{
    if ($length < 128) {
        return chr($length);
    }

    $encoded = ltrim(pack('N', $length), "\0");

    return chr(0x80 | strlen($encoded)) . $encoded;
}

function webpushDerSequence(string $body): string
{
    return "\x30" . webpushDerLength(strlen($body)) . $body;
}

function webpushPemEncode(string $der, string $label): string
{
    return '-----BEGIN ' . $label . "-----\n"
        . chunk_split(base64_encode($der), 64, "\n")
        . '-----END ' . $label . "-----\n";
}

function webpushPublicKeyPemFromUncompressed(string $uncompressed): ?string
{
    if (strlen($uncompressed) !== 65 || $uncompressed[0] !== "\x04") {
        return null;
    }

    $prefix = hex2bin('3059301306072a8648ce3d020106082a8648ce3d030107034200');
    if (!is_string($prefix)) {
        return null;
    }

    return webpushPemEncode($prefix . $uncompressed, 'PUBLIC KEY');
}

function webpushPrivateKeyPemFromRaw(string $d, string $uncompressed): ?string
{
    if (strlen($uncompressed) !== 65 || $uncompressed[0] !== "\x04") {
        return null;
    }

    $d = webpushPadCoordinate($d);
    if (strlen($d) !== 32) {
        return null;
    }

    $curve = hex2bin('a00a06082a8648ce3d030107');
    $algorithm = hex2bin('301306072a8648ce3d020106082a8648ce3d030107');
    if (!is_string($curve) || !is_string($algorithm)) {
        return null;
    }

    $ecPrivate = webpushDerSequence(
        "\x02\x01\x01" . "\x04\x20" . $d . $curve . "\xa1\x44\x03\x42\x00" . $uncompressed
    );
    $pkcs8 = webpushDerSequence(
        "\x02\x01\x00" . $algorithm . "\x04" . webpushDerLength(strlen($ecPrivate)) . $ecPrivate
    );

    return webpushPemEncode($pkcs8, 'PRIVATE KEY');
}

/**
 * @return \OpenSSLAsymmetricKey|null
 */
function webpushPrivateKeyFromComponents(string $d, string $uncompressedPublic)
{
    $pem = webpushPrivateKeyPemFromRaw($d, $uncompressedPublic);
    if ($pem === null) {
        return null;
    }

    $key = openssl_pkey_get_private($pem);

    return $key instanceof OpenSSLAsymmetricKey ? $key : null;
}

/**
 * @return \OpenSSLAsymmetricKey|null
 */
function webpushPublicKeyFromUncompressed(string $uncompressed)
{
    $pem = webpushPublicKeyPemFromUncompressed($uncompressed);
    if ($pem === null) {
        return null;
    }

    $key = openssl_pkey_get_public($pem);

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

function webpushLockPath(): string
{
    return webpushStoragePath() . '.lock';
}

/**
 * Öffnet die Lock-Datei. Lesen braucht nur eine vorhandene, lesbare Lock-Datei.
 * Anlegen und Schreiben brauchen ein beschreibbares Verzeichnis.
 *
 * @return resource|false
 */
function webpushAcquireLock(int $operation)
{
    $file = webpushLockPath();
    $dir = dirname($file);
    $shared = $operation === LOCK_SH;

    if (!is_dir($dir)) {
        if ($shared || @mkdir($dir, 0770, true) === false) {
            return false;
        }
    }
    if (is_link($file) || is_link(webpushStoragePath())) {
        return false;
    }

    $handle = false;
    if ($shared && is_file($file)) {
        $handle = @fopen($file, 'rb');
    }
    if ($handle === false && (!$shared || is_writable($dir))) {
        $handle = @fopen($file, 'c+');
        if ($handle !== false) {
            @chmod($file, 0660);
        }
    }
    if ($handle === false) {
        return false;
    }
    if (!flock($handle, $operation)) {
        fclose($handle);

        return false;
    }

    return $handle;
}

/**
 * @param resource $handle
 */
function webpushReleaseLock($handle): void
{
    flock($handle, LOCK_UN);
    fclose($handle);
}

/**
 * Liest die Subscription-Datei ohne eigene Sperre. Aufrufer halten die Lock-Datei.
 *
 * @return list<array{endpoint: string, keys: array{p256dh: string, auth: string}}>
 */
function webpushReadSubscriptionsUnlocked(): array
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
 * @return list<array{endpoint: string, keys: array{p256dh: string, auth: string}}>
 */
function webpushLoadSubscriptions(): array
{
    $lock = webpushAcquireLock(LOCK_SH);
    $subscriptions = webpushReadSubscriptionsUnlocked();
    if ($lock !== false) {
        webpushReleaseLock($lock);
    }

    return $subscriptions;
}

/**
 * Schreibt zuerst vollständig in eine Temp-Datei und ersetzt die Subscription-Datei
 * erst danach per rename. Scheitert Schreiben oder Flush, bleibt der vorherige Inhalt.
 *
 * @param list<array{endpoint: string, keys: array{p256dh: string, auth: string}}> $subscriptions
 */
function webpushWriteSubscriptionsUnlocked(array $subscriptions): bool
{
    $path = webpushStoragePath();
    $dir = dirname($path);
    if (!is_dir($dir) && @mkdir($dir, 0770, true) === false) {
        return false;
    }
    if (is_link($path)) {
        return false;
    }

    $payload = json_encode(array_values($subscriptions), JSON_UNESCAPED_SLASHES);
    if (!is_string($payload)) {
        return false;
    }

    $temp = $path . '.tmp.' . bin2hex(random_bytes(4));
    $handle = @fopen($temp, 'xb');
    if ($handle === false) {
        return false;
    }
    if (!@chmod($temp, 0660)) {
        fclose($handle);
        @unlink($temp);

        return false;
    }

    $written = fwrite($handle, $payload);
    $flushed = $written === strlen($payload) && fflush($handle);
    if ($flushed && function_exists('fsync')) {
        $flushed = fsync($handle);
    }
    fclose($handle);

    if (!$flushed) {
        @unlink($temp);

        return false;
    }

    if (!@rename($temp, $path)) {
        @unlink($temp);

        return false;
    }

    @chmod($path, 0660);

    return true;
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

    return webpushEndpointHostAllowed($host);
}

function webpushEndpointHostAllowed(string $host): bool
{
    $host = strtolower(trim($host));
    if ($host === '' || $host === 'localhost' || str_ends_with($host, '.localhost')) {
        return false;
    }

    $exact = [
        'fcm.googleapis.com',
        'android.googleapis.com',
        'updates.push.services.mozilla.com',
        'web.push.apple.com',
    ];
    if (in_array($host, $exact, true)) {
        return true;
    }

    return str_ends_with($host, '.notify.windows.com')
        || str_ends_with($host, '.push.apple.com')
        || str_ends_with($host, '.push.services.mozilla.com');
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

function webpushPublicIpForEndpoint(string $endpoint): ?string
{
    if (!webpushEndpointIsAllowed($endpoint)) {
        return null;
    }

    $parts = parse_url($endpoint);
    if (!is_array($parts) || !isset($parts['host'])) {
        return null;
    }

    $ips = webpushResolveHost(strtolower((string) $parts['host']));
    foreach ($ips as $ip) {
        if (webpushIpIsPublic($ip) && filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4)) {
            return $ip;
        }
    }
    foreach ($ips as $ip) {
        if (webpushIpIsPublic($ip)) {
            return $ip;
        }
    }

    return null;
}

function webpushPinnedUrl(string $endpoint, string $ip): ?string
{
    $parts = parse_url($endpoint);
    if (!is_array($parts)) {
        return null;
    }

    $path = ($parts['path'] ?? '/');
    if (isset($parts['query'])) {
        $path .= '?' . $parts['query'];
    }
    $hostIp = str_contains($ip, ':') ? '[' . $ip . ']' : $ip;

    return 'https://' . $hostIp . $path;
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

    $stored = false;
    $written = webpushMutateSubscriptions(static function (array $subscriptions) use ($normalized, &$stored): array {
        $next = [];
        foreach ($subscriptions as $existing) {
            if ($existing['endpoint'] !== $normalized['endpoint']) {
                $next[] = $existing;
            }
        }
        if (count($next) >= WEBPUSH_MAX_SUBSCRIPTIONS) {
            return $subscriptions;
        }
        $next[] = $normalized;
        $stored = true;

        return $next;
    });

    return $written && $stored;
}

function webpushSubscriptionCount(): int
{
    return count(webpushLoadSubscriptions());
}

function webpushHasSubscription(string $endpoint): bool
{
    foreach (webpushLoadSubscriptions() as $existing) {
        if ($existing['endpoint'] === $endpoint) {
            return true;
        }
    }

    return false;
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
    $lock = webpushAcquireLock(LOCK_EX);
    if ($lock === false) {
        return false;
    }

    $next = $mutator(webpushReadSubscriptionsUnlocked());
    $ok = webpushWriteSubscriptionsUnlocked($next);
    webpushReleaseLock($lock);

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
    $parts = parse_url($subscription['endpoint']);
    $host = is_array($parts) ? strtolower((string) ($parts['host'] ?? '')) : '';
    $pinnedIp = webpushPublicIpForEndpoint($subscription['endpoint']);
    $pinnedUrl = is_string($pinnedIp) ? webpushPinnedUrl($subscription['endpoint'], $pinnedIp) : null;
    if ($audience === null || $host === '' || $pinnedUrl === null) {
        return false;
    }

    $jwt = webpushCreateVapidJwt($audience, $keys);
    $body = webpushEncryptPayload($subscription, $payload);
    if ($jwt === null || $body === null) {
        return false;
    }

    $headers = [
        'Host: ' . $host,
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
            'timeout' => WEBPUSH_HTTP_TIMEOUT_SECONDS,
            'ignore_errors' => true,
            'follow_location' => 0,
        ],
        'ssl' => [
            'peer_name' => $host,
            'verify_peer' => true,
            'verify_peer_name' => true,
            'SNI_enabled' => true,
        ],
    ]);

    $result = @file_get_contents($pinnedUrl, false, $context);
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
    $deadline = microtime(true) + WEBPUSH_SEND_BUDGET_SECONDS;
    foreach (webpushLoadSubscriptions() as $subscription) {
        if (microtime(true) >= $deadline) {
            error_log('Web Push abgebrochen: Zeitbudget für diesen Versand erreicht');
            break;
        }
        if (webpushSendToSubscription($subscription, $payload)) {
            $sent++;
        }
    }

    return $sent;
}
