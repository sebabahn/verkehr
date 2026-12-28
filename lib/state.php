<?php
// state.php – Zustandsverwaltung für bereits gemeldete Alarm-IDs (für alert.php)

declare(strict_types=1);

const STATE_STORAGE_FILE = 'alert_seen_ids.json';

/**
 * @return list<string>
 */
function stateLoad(): array
{
    return stateReadFile(stateStoragePath());
}

/**
 * @param list<string> $seen
 */
function stateSave(array $seen): bool
{
    return stateWriteFile(stateStoragePath(), stateNormalizeIds($seen));
}

function stateIsNew(string $id): bool
{
    $id = trim($id);
    if ($id === '') {
        return false;
    }

    $handle = stateOpenLockedFile(stateStoragePath());
    if ($handle === false) {
        return true;
    }

    $seen = stateReadSeen($handle);
    stateUnlock($handle);

    return !in_array($id, $seen, true);
}

/**
 * Reserviert eine ID atomar (Deduplizierung paralleler Poller). Bei fehlgeschlagenem ntfy
 * mit stateReleaseClaim wieder freigeben.
 */
function stateTryClaim(string $id): bool
{
    $id = trim($id);
    if ($id === '') {
        return false;
    }

    $handle = stateOpenLockedFile(stateStoragePath());
    if ($handle === false) {
        return false;
    }

    $seen = stateReadSeen($handle);
    if (in_array($id, $seen, true)) {
        stateUnlock($handle);

        return false;
    }

    $seen[] = $id;
    $ok = stateWriteSeen($handle, $seen);
    stateUnlock($handle);

    return $ok;
}

function stateReleaseClaim(string $id): bool
{
    $id = trim($id);
    if ($id === '') {
        return false;
    }

    $handle = stateOpenLockedFile(stateStoragePath());
    if ($handle === false) {
        return false;
    }

    $seen = stateReadSeen($handle);
    $next = array_values(array_filter($seen, static fn (string $value): bool => $value !== $id));
    if (count($next) === count($seen)) {
        stateUnlock($handle);

        return true;
    }

    $ok = stateWriteSeen($handle, $next);
    stateUnlock($handle);

    return $ok;
}

function stateMarkSeen(string $id): bool
{
    $id = trim($id);
    if ($id === '') {
        return false;
    }

    $path = stateStoragePath();
    $handle = stateOpenLockedFile($path);
    if ($handle === false) {
        return false;
    }

    $seen = stateReadSeen($handle);
    if (in_array($id, $seen, true)) {
        stateUnlock($handle);

        return true;
    }

    $seen[] = $id;
    $ok = stateWriteSeen($handle, $seen);
    stateUnlock($handle);

    return $ok;
}

function stateStoragePath(): string
{
    return sys_get_temp_dir() . '/verkehr_' . STATE_STORAGE_FILE;
}

/**
 * @param list<string> $ids
 * @return list<string>
 */
function stateNormalizeIds(array $ids): array
{
    $normalized = [];
    foreach ($ids as $id) {
        $id = trim((string) $id);
        if ($id !== '') {
            $normalized[] = $id;
        }
    }

    return array_values(array_unique($normalized));
}

/**
 * @return list<string>
 */
function stateReadFile(string $file): array
{
    if (is_link($file) || !is_file($file)) {
        return [];
    }

    $raw = @file_get_contents($file);
    if (!is_string($raw) || $raw === '') {
        return [];
    }

    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        return [];
    }

    return stateNormalizeIds($decoded);
}

/**
 * @return resource|false
 */
function stateOpenLockedFile(string $file)
{
    $dir = dirname($file);
    if (!is_dir($dir) && @mkdir($dir, 0770, true) === false) {
        return false;
    }

    if (is_link($file)) {
        return false;
    }

    $handle = @fopen($file, 'c+');
    if ($handle === false) {
        return false;
    }

    if (!flock($handle, LOCK_EX)) {
        fclose($handle);

        return false;
    }

    return $handle;
}

/**
 * @param resource $handle
 * @return list<string>
 */
function stateReadSeen($handle): array
{
    rewind($handle);
    $raw = stream_get_contents($handle);
    if (!is_string($raw) || $raw === '') {
        return [];
    }

    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        return [];
    }

    return stateNormalizeIds($decoded);
}

/**
 * @param resource $handle
 * @param list<string> $seen
 */
function stateWriteSeen($handle, array $seen): bool
{
    $payload = json_encode(array_values($seen), JSON_UNESCAPED_SLASHES);
    if (!is_string($payload)) {
        return false;
    }

    rewind($handle);
    if (ftruncate($handle, 0) === false) {
        return false;
    }

    $written = fwrite($handle, $payload);
    if ($written === false || $written !== strlen($payload)) {
        return false;
    }

    return fflush($handle);
}

/**
 * @param list<string> $seen
 */
function stateWriteFile(string $file, array $seen): bool
{
    $dir = dirname($file);
    if (!is_dir($dir) && @mkdir($dir, 0770, true) === false) {
        return false;
    }
    if (is_link($file)) {
        return false;
    }

    $payload = json_encode(array_values($seen), JSON_UNESCAPED_SLASHES);
    if (!is_string($payload)) {
        return false;
    }

    $temp = $file . '.tmp.' . bin2hex(random_bytes(4));
    $written = @file_put_contents($temp, $payload, LOCK_EX);
    if ($written === false || $written !== strlen($payload)) {
        @unlink($temp);

        return false;
    }

    if (!@rename($temp, $file)) {
        @unlink($temp);

        return false;
    }

    @chmod($file, 0660);

    return true;
}

/**
 * @param resource $handle
 */
function stateUnlock($handle): void
{
    flock($handle, LOCK_UN);
    fclose($handle);
}