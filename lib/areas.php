<?php
// areas.php – lädt config/areas.json (einzige Source of Truth)

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit;
}

/**
 * @return array{bigPolygonWKT: string, areas: list<array<string, mixed>>}
 */
function areasLoadConfig(): array
{
    $path = dirname(__DIR__) . '/config/areas.json';
    if (!is_file($path)) {
        return ['bigPolygonWKT' => '', 'areas' => []];
    }

    $raw = file_get_contents($path);
    if (!is_string($raw) || $raw === '') {
        return ['bigPolygonWKT' => '', 'areas' => []];
    }

    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        return ['bigPolygonWKT' => '', 'areas' => []];
    }

    $areas = isset($decoded['areas']) && is_array($decoded['areas']) ? $decoded['areas'] : [];

    return [
        'bigPolygonWKT' => is_string($decoded['bigPolygonWKT'] ?? null) ? $decoded['bigPolygonWKT'] : '',
        'areas' => $areas,
    ];
}

/**
 * @param list<array<string, mixed>> $areas
 * @return list<array{name: string, coords: list<array{0: float, 1: float}>, geometryType: string, priority: int, notifications: array<string, mixed>}>
 */
function areasBuildCategories(array $areas): array
{
    $categories = [];
    foreach ($areas as $index => $area) {
        if (!is_array($area)) {
            continue;
        }
        $name = is_string($area['name'] ?? null) ? $area['name'] : ('Bereich ' . $index);
        $wkt = is_string($area['wkt'] ?? null) ? trim($area['wkt']) : '';
        $coords = $wkt !== '' ? parseWKT($wkt) : [];
        $geometryType = preg_match('/^LINESTRING/i', $wkt) === 1 ? 'line' : 'polygon';
        $priority = is_numeric($area['priority'] ?? null) ? (int) $area['priority'] : 3;
        $notifications = is_array($area['notifications'] ?? null) ? $area['notifications'] : [];

        $categories[] = [
            'name' => $name,
            'coords' => $coords,
            'geometryType' => $geometryType,
            'priority' => $priority,
            'notifications' => $notifications,
        ];
    }

    return $categories;
}