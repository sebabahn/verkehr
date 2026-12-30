<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/lib/geometry.php';
$cases = json_decode(stream_get_contents(STDIN) ?: '[]', true);
if (!is_array($cases)) {
    echo '[]';
    exit(1);
}
$out = [];
foreach ($cases as $case) {
    if (!is_array($case)) {
        continue;
    }
    $kind = $case['kind'] ?? '';
    if ($kind === 'parseWKT') {
        $out[] = parseWKT((string) ($case['wkt'] ?? ''));
    } elseif ($kind === 'matchPointToLine') {
        $match = matchPointToLine($case['point'], parseWKT((string) ($case['wkt'] ?? '')));
        $out[] = $match === null ? null : ['distance' => $match['distance'], 'direction' => $match['direction']];
    } elseif ($kind === 'isPointInPolygon') {
        $coords = isset($case['coords']) && is_array($case['coords'])
            ? $case['coords']
            : parseWKT((string) ($case['wkt'] ?? ''));
        $out[] = isPointInPolygon($case['point'], $coords);
    } elseif ($kind === 'isLineInPolygon') {
        $coords = isset($case['coords']) && is_array($case['coords'])
            ? $case['coords']
            : parseWKT((string) ($case['wkt'] ?? ''));
        $out[] = geometryIsLineInPolygon($case['line'], $coords);
    } elseif ($kind === 'lineCoverageInPolygon') {
        $coords = isset($case['coords']) && is_array($case['coords'])
            ? $case['coords']
            : parseWKT((string) ($case['wkt'] ?? ''));
        $out[] = lineCoverageInPolygon($case['line'], $coords);
    }
}
echo json_encode($out, JSON_UNESCAPED_SLASHES);
