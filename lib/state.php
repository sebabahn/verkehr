<?php
// state.php – Zustandsverwaltung für bereits gemeldete Alarm-IDs (für alert.php)

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit;
}

const STATE_STORAGE_FILE = 'alert_seen_ids.json';

/**
 * @return list<string>
 */
function stateLoad(): array
{
    $lock = stateAcquireLock();
    if ($lock === false) {
        return [];
    }

    $seen = stateReadFile(stateStoragePath());
    stateReleaseLock($lock);

    return $seen;
}

/**
 * Ersetzt die gesamte ID-Liste unter derselben exklusiven Sperre wie stateTryClaim.
 *
 * @param list<string> $seen
 */
function stateSave(array $seen): bool
{
    $lock = stateAcquireLock();
    if ($lock === false) {
        return false;
    }

    $ok = stateWriteFile(stateStoragePath(), stateNormalizeIds($seen));
    stateReleaseLock($lock);

    return $ok;
}

function stateIsNew(string $id): bool
{
    $id = trim($id);
    if ($id === '') {
        return false;
    }

    $lock = stateAcquireLock();
    if ($lock === false) {
        return true;
    }

    $seen = stateReadFile(stateStoragePath());
    stateReleaseLock($lock);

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

    $lock = stateAcquireLock();
    if ($lock === false) {
        return false;
    }

    $seen = stateReadFile(stateStoragePath());
    if (in_array($id, $seen, true)) {
        stateReleaseLock($lock);

        return false;
    }

    $seen[] = $id;
    $ok = stateWriteFile(stateStoragePath(), $seen);
    stateReleaseLock($lock);

    return $ok;
}

function stateReleaseClaim(string $id): bool
{
    $id = trim($id);
    if ($id === '') {
        return false;
    }

    $lock = stateAcquireLock();
    if ($lock === false) {
        return false;
    }

    $seen = stateReadFile(stateStoragePath());
    $next = array_values(array_filter($seen, static fn (string $value): bool => $value !== $id));
    if (count($next) === count($seen)) {
        stateReleaseLock($lock);

        return true;
    }

    $ok = stateWriteFile(stateStoragePath(), $next);
    stateReleaseLock($lock);

    return $ok;
}

function stateMarkSeen(string $id): bool
{
    $id = trim($id);
    if ($id === '') {
        return false;
    }

    $lock = stateAcquireLock();
    if ($lock === false) {
        return false;
    }

    $seen = stateReadFile(stateStoragePath());
    if (in_array($id, $seen, true)) {
        stateReleaseLock($lock);

        return true;
    }

    $seen[] = $id;
    $ok = stateWriteFile(stateStoragePath(), $seen);
    stateReleaseLock($lock);

    return $ok;
}

function stateStoragePath(): string
{
    $override = getenv('VERKEHR_STATE_PATH');
    if (is_string($override) && $override !== '') {
        return $override;
    }

    return sys_get_temp_dir() . '/verkehr_' . STATE_STORAGE_FILE;
}

function stateLockPath(): string
{
    return stateStoragePath() . '.lock';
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
 * Hält eine prozessübergreifende exklusive Sperre auf einer eigenen Lock-Datei.
 * Die Statusdatei selbst wird per Temp-Datei + rename ersetzt und darf deshalb
 * nicht der flock-Anker sein.
 *
 * @return resource|false
 */
function stateAcquireLock()
{
    $file = stateLockPath();
    $dir = dirname($file);
    if (!is_dir($dir) && @mkdir($dir, 0770, true) === false) {
        return false;
    }

    if (is_link($file) || is_link(stateStoragePath())) {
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
 * Schreibt den neuen Inhalt zuerst vollständig in eine Temp-Datei und ersetzt die
 * Statusdatei erst danach per rename. Scheitert Schreiben oder Flush, bleibt der
 * vorherige Inhalt erhalten.
 *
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
    $handle = @fopen($temp, 'xb');
    if ($handle === false) {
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
function stateReleaseLock($handle): void
{
    flock($handle, LOCK_UN);
    fclose($handle);
}
