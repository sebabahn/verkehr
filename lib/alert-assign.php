<?php
// alert-assign.php – Bereichszuordnung für alert.php (spiegelt js/ui.js assignToCategory)

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit;
}

require_once __DIR__ . '/geometry.php';

function alertIsDirectionalLineName(string $name): bool
{
    return preg_match('/\((?:wü|wue|wu|w|f)\)/i', $name) === 1;
}

function alertNormalizeHeading(mixed $value): ?float
{
    if ($value === null || $value === '') {
        return null;
    }
    $numeric = is_numeric($value) ? (float) $value : NAN;
    if (!is_finite($numeric)) {
        return null;
    }

    return fmod($numeric + 360.0, 360.0);
}

/**
 * @param array<string, mixed> $item
 * @param list<array<string, mixed>> $categories
 * @param list<array{0: float, 1: float}> $bigPolygonCoords
 */
function alertAssignArea(array $item, string $itemType, array $categories, array $bigPolygonCoords): ?string
{
    $isAlert = $itemType === 'alerts';
    $inBig = false;
    if ($isAlert) {
        $point = [
            (float) ($item['location']['y'] ?? 0),
            (float) ($item['location']['x'] ?? 0),
        ];
        $inBig = isPointInPolygon($point, $bigPolygonCoords);
    } else {
        $line = is_array($item['line'] ?? null) ? $item['line'] : [];
        $inBig = geometryIsLineInPolygon($line, $bigPolygonCoords);
    }

    if (!$inBig && count($bigPolygonCoords) > 0) {
        return null;
    }

    $alertHeading = $isAlert ? alertNormalizeHeading($item['magvar'] ?? null) : null;
    $candidates = [];
    $lastIndex = count($categories) - 1;

    for ($i = 0; $i < $lastIndex; $i++) {
        $cat = $categories[$i];
        $coords = is_array($cat['coords'] ?? null) ? $cat['coords'] : [];
        $isLine = ($cat['geometryType'] ?? '') === 'line';
        $directional = $isLine && alertIsDirectionalLineName((string) ($cat['name'] ?? ''));

        if ($isAlert) {
            $point = [
                (float) ($item['location']['y'] ?? 0),
                (float) ($item['location']['x'] ?? 0),
            ];
            if ($isLine) {
                $match = matchPointToLine($point, $coords);
                if ($match === null) {
                    continue;
                }
                $directionScore = $directional && $alertHeading !== null && $match['direction'] !== null
                    ? directionAlignment($alertHeading, $match['direction'])
                    : null;
                $candidates[] = [
                    'name' => (string) $cat['name'],
                    'order' => $i,
                    'distance' => $match['distance'],
                    'coverage' => 1.0,
                    'directionScore' => $directionScore,
                ];
            } elseif (isPointInPolygon($point, $coords)) {
                $candidates[] = [
                    'name' => (string) $cat['name'],
                    'order' => $i,
                    'distance' => 0.0,
                    'coverage' => 1.0,
                    'directionScore' => null,
                ];
            }
            continue;
        }

        $line = is_array($item['line'] ?? null) ? $item['line'] : [];
        if ($isLine) {
            $match = matchLineToLine($line, $coords);
            if ($match === null) {
                continue;
            }
            $candidates[] = [
                'name' => (string) $cat['name'],
                'order' => $i,
                'distance' => $match['distance'],
                'coverage' => $match['coverage'],
                'directionScore' => $directional ? $match['directionScore'] : null,
            ];
        } else {
            $coverage = lineCoverageInPolygon($line, $coords);
            if ($coverage > 0) {
                $candidates[] = [
                    'name' => (string) $cat['name'],
                    'order' => $i,
                    'distance' => 0.0,
                    'coverage' => $coverage,
                    'directionScore' => null,
                ];
            }
        }
    }

    if ($candidates === [] && $lastIndex >= 0) {
        return (string) ($categories[$lastIndex]['name'] ?? 'Andere');
    }

    $hasAligned = false;
    foreach ($candidates as $candidate) {
        if ($candidate['directionScore'] !== null && $candidate['directionScore'] > 0) {
            $hasAligned = true;
            break;
        }
    }

    $pool = [];
    foreach ($candidates as $candidate) {
        if (!$hasAligned || $candidate['directionScore'] === null || $candidate['directionScore'] > 0) {
            $pool[] = $candidate;
        }
    }

    usort($pool, static function (array $a, array $b) use ($isAlert): int {
        if ($isAlert) {
            return $a['distance'] <=> $b['distance'] ?: $a['order'] <=> $b['order'];
        }

        return $b['coverage'] <=> $a['coverage']
            ?: $a['distance'] <=> $b['distance']
            ?: $a['order'] <=> $b['order'];
    });

    return $pool === [] ? null : $pool[0]['name'];
}

/**
 * @param array<string, mixed> $notifications
 */
function alertShouldNotify(array $item, string $itemType, array $notifications): bool
{
    if ($itemType === 'alerts') {
        $type = (string) ($item['type'] ?? '');
        if ($type === 'HAZARD') {
            $subtype = strtoupper(trim((string) ($item['subtype'] ?? '')));
            if (str_starts_with($subtype, 'HAZARD_WEATHER') || $subtype === 'HAZARD_ON_ROAD_ICE') {
                return false;
            }
        }
        $alerts = is_array($notifications['alerts'] ?? null) ? $notifications['alerts'] : [];

        return in_array($type, $alerts, true);
    }
    if ($itemType === 'jams') {
        $levels = is_array($notifications['jams'] ?? null) ? $notifications['jams'] : [];
        $level = (int) ($item['level'] ?? 0);

        return in_array($level, array_map('intval', $levels), true);
    }
    if ($itemType === 'irregularities') {
        $types = is_array($notifications['irregularities'] ?? null) ? $notifications['irregularities'] : [];
        $type = (string) ($item['type'] ?? '');

        return in_array($type, $types, true);
    }

    return false;
}

/**
 * Ordnet ein bereits freigegebenes Ereignis einer Web-Push-Gruppe zu.
 *
 * @param array<string, mixed> $item
 */
function alertWebPushGroup(array $item, string $itemType): ?string
{
    if ($itemType === 'alerts') {
        $type = (string) ($item['type'] ?? '');
        if ($type === 'ACCIDENT') {
            return 'accidents';
        }
        if ($type === 'HAZARD') {
            return 'hazards';
        }
        if (in_array($type, ['JAM', 'CONSTRUCTION', 'ROAD_CLOSED'], true)) {
            return 'reports';
        }

        return null;
    }
    if ($itemType === 'jams') {
        return 'jams';
    }
    if ($itemType === 'irregularities') {
        return 'reports';
    }

    return null;
}

/**
 * Fehlende Schalter gelten als an. Nur explizites Boolean false schaltet aus.
 *
 * @param array<string, mixed> $notifications
 */
function alertWebPushEnabled(array $notifications, string $group): bool
{
    $webPush = $notifications['webPush'] ?? null;
    if (!is_array($webPush) || !array_key_exists($group, $webPush)) {
        return true;
    }

    return $webPush[$group] !== false;
}

/**
 * Web Push nur zusätzlich zu einer bereits erfüllten Bereichsregel.
 *
 * @param array<string, mixed> $item
 * @param array<string, mixed> $notifications
 */
function alertShouldSendWebPush(array $item, string $itemType, array $notifications): bool
{
    $group = alertWebPushGroup($item, $itemType);
    if ($group === null) {
        return true;
    }

    return alertWebPushEnabled($notifications, $group);
}