<?php
// state.php – Zustandsverwaltung für bereits gemeldete Alarm-IDs (für alert.php)

declare(strict_types=1);

const STATE_STORAGE_FILE = 'alert_seen_ids.json';

/**
 * @return list<string>
 */
function stateLoad(): array
{
    $handle = stateOpenFile(stateStoragePath());
    if ($handle === false) {
        return [];
    }

    stateLock($handle);
    $seen = stateReadSeen($handle);
    stateUnlock($handle);

    return $seen;
}

/**
 * @param list<string> $seen
 */
function stateSave(array $seen): bool
{
    $normalized = [];
    foreach ($seen as $id) {
        $id = trim((string) $id);
        if ($id !== '') {
            $normalized[] = $id;
        }
    }
    $normalized = array_values(array_unique($normalized));

    $handle = stateOpenFile(stateStoragePath());
    if ($handle === false) {
        return false;
    }

    stateLock($handle);
    $ok = stateWriteSeen($handle, $normalized);
    stateUnlock($handle);

    return $ok;
}

function stateIsNew(string $id): bool
{
    $id = trim($id);
    if ($id === '') {
        return false;
    }

    $handle = stateOpenFile(stateStoragePath());
    if ($handle === false) {
        // Storage-Fehler: im Zweifel als neu behandeln (Durchlassen wie rate-limit.php)
        return true;
    }

    stateLock($handle);
    $seen = stateReadSeen($handle);
    stateUnlock($handle);

    return !in_array($id, $seen, true);
}

function stateMarkSeen(string $id): void
{
    $id = trim($id);
    if ($id === '') {
        return;
    }

    $handle = stateOpenFile(stateStoragePath());
    if ($handle === false) {
        return;
    }

    stateLock($handle);
    $seen = stateReadSeen($handle);
    if (!in_array($id, $seen, true)) {
        $seen[] = $id;
        stateWriteSeen($handle, $seen);
    }
    stateUnlock($handle);
}

function stateStoragePath(): string
{
    return sys_get_temp_dir() . '/verkehr_' . STATE_STORAGE_FILE;
}

/**
 * @return resource|false
 */
function stateOpenFile(string $file)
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
function stateLock($handle): void
{
    flock($handle, LOCK_EX);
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

    $seen = [];
    foreach ($decoded as $id) {
        if (is_string($id) && $id !== '') {
            $seen[] = $id;
        }
    }

    return $seen;
}

/**
 * @param resource $handle
 * @param list<string> $seen
 */
function stateWriteSeen($handle, array $seen): bool
{
    rewind($handle);
    if (ftruncate($handle, 0) === false) {
        return false;
    }
    $written = fwrite($handle, (string) json_encode(array_values($seen), JSON_UNESCAPED_SLASHES));
    fflush($handle);

    return $written !== false;
}

/**
 * @param resource $handle
 */
function stateUnlock($handle): void
{
    flock($handle, LOCK_UN);
    fclose($handle);
}