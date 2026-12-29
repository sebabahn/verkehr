<?php
// geometry.php – Server-seitige Geometrie, spiegelt js/geometry.js und js/editor-core.js

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit;
}

const GEOMETRY_LINE_MATCH_TOLERANCE_METERS = 100;
const GEOMETRY_ZERO_LENGTH_EPSILON = 1e-6;
const GEOMETRY_EARTH_RADIUS_METERS = 6371000;
const GEOMETRY_EPSILON = 1e-9;

/**
 * Parst POLYGON- oder LINESTRING-WKT in ein Koordinaten-Array [[lng, lat], ...].
 *
 * @return list<array{0: float, 1: float}>
 */
function parseWKT(string $wktString): array
{
    if ($wktString === '' || str_contains($wktString, '...')) {
        return [];
    }

    try {
        $trimmed = trim($wktString);
        $cleaned = null;
        if (preg_match('/^POLYGON\s*\(\(\s*([\s\S]*?)\s*\)\)$/i', $trimmed, $polygonMatch)) {
            $cleaned = $polygonMatch[1];
        } elseif (preg_match('/^LINESTRING\s*\(\s*([\s\S]*?)\s*\)$/i', $trimmed, $lineMatch)) {
            $cleaned = $lineMatch[1];
        } else {
            $cleaned = trim(preg_replace('/^[A-Z]+/i', '', $trimmed), " \t\n\r\0\x0B()");
        }

        $coords = [];
        foreach (explode(',', (string) $cleaned) as $pair) {
            $pair = trim($pair);
            if ($pair === '') {
                continue;
            }
            $parts = preg_split('/\s+/', $pair) ?: [];
            if (count($parts) !== 2) {
                continue;
            }
            $lng = geometryParseFiniteToken($parts[0]);
            $lat = geometryParseFiniteToken($parts[1]);
            if ($lng !== null && $lat !== null && geometryIsValidCoordinate($lng, $lat)) {
                $coords[] = [$lng, $lat];
            }
        }

        return $coords;
    } catch (Throwable) {
        return [];
    }
}

/**
 * @param array{lat: float, lng: float} $a
 * @param array{lat: float, lng: float} $b
 */
function haversineDistance(array $a, array $b): float
{
    $lat1 = ($a['lat'] * M_PI) / 180;
    $lat2 = ($b['lat'] * M_PI) / 180;
    $dLat = $lat2 - $lat1;
    $dLng = (($b['lng'] - $a['lng']) * M_PI) / 180;
    $sinLat = sin($dLat / 2);
    $sinLng = sin($dLng / 2);
    $h = $sinLat * $sinLat + cos($lat1) * cos($lat2) * $sinLng * $sinLng;

    return 2 * GEOMETRY_EARTH_RADIUS_METERS * asin(min(1.0, sqrt($h)));
}

/**
 * @param array{lat: float, lng: float} $point
 * @param array{lat: float, lng: float} $a
 * @param array{lat: float, lng: float} $b
 * @return array{lat: float, lng: float, t: float, distance: float}
 */
function projectPointToSegment(array $point, array $a, array $b): array
{
    $refLat = ($point['lat'] * M_PI) / 180;
    $scaleX = cos($refLat) * 111320;
    $scaleY = 110540;
    $ax = $a['lng'] * $scaleX;
    $ay = $a['lat'] * $scaleY;
    $bx = $b['lng'] * $scaleX;
    $by = $b['lat'] * $scaleY;
    $px = $point['lng'] * $scaleX;
    $py = $point['lat'] * $scaleY;
    $dx = $bx - $ax;
    $dy = $by - $ay;
    $lengthSq = $dx * $dx + $dy * $dy;
    $t = $lengthSq < GEOMETRY_EPSILON ? 0.0 : (($px - $ax) * $dx + ($py - $ay) * $dy) / $lengthSq;
    $t = max(0.0, min(1.0, $t));
    $lng = $a['lng'] + ($b['lng'] - $a['lng']) * $t;
    $lat = $a['lat'] + ($b['lat'] - $a['lat']) * $t;
    $projected = ['lat' => $lat, 'lng' => $lng];

    return [
        ...$projected,
        't' => $t,
        'distance' => haversineDistance($point, $projected),
    ];
}

/**
 * @param list<array{0: float, 1: float}> $coords
 * @return list<array{0: float, 1: float}>
 */
function geometryCloseRing(array $coords): array
{
    if (count($coords) < 3) {
        return $coords;
    }
    $first = $coords[0];
    $last = $coords[count($coords) - 1];
    if (abs($first[0] - $last[0]) > 1e-8 || abs($first[1] - $last[1]) > 1e-8) {
        $coords[] = $first;
    }

    return $coords;
}

function geometryIsFiniteNumber(float|int|string|null $value): bool
{
    return is_numeric($value) && is_finite((float) $value);
}

function geometryParseFiniteToken(string $token): ?float
{
    if (!is_numeric($token)) {
        return null;
    }
    $value = (float) $token;

    return is_finite($value) ? $value : null;
}

/**
 * @param list<array{0: float, 1: float}> $coords
 */
function geometryRingIsExactlyClosed(array $coords): bool
{
    if (count($coords) < 2) {
        return false;
    }
    $first = $coords[0];
    $last = $coords[count($coords) - 1];

    return $first[0] === $last[0] && $first[1] === $last[1];
}

/**
 * Schließt den Ring wie js/geometry.js. Turf akzeptiert danach nur Ringe,
 * deren erster und letzter Punkt exakt gleich sind.
 *
 * @param list<array{0: float, 1: float}> $coords
 * @return list<array{0: float, 1: float}>|null
 */
function geometryClosedRingForChecks(array $coords): ?array
{
    $closed = geometryCloseRing($coords);
    if (!geometryRingIsExactlyClosed($closed)) {
        return null;
    }

    return $closed;
}

function geometryIsValidCoordinate(float $lng, float $lat): bool
{
    return $lng >= -180 && $lng <= 180 && $lat >= -90 && $lat <= 90;
}

/**
 * @param list<array{0: float, 1: float}> $a
 * @param list<array{0: float, 1: float}> $b
 */
function geometrySamePoint(array $a, array $b): bool
{
    return abs($a[0] - $b[0]) <= 1e-8 && abs($a[1] - $b[1]) <= 1e-8;
}

/**
 * @param list<array{0: float, 1: float}> $coords
 */
function geometryIsValidRing(array $coords): bool
{
    if (!geometryValidateCoordinates($coords) || count($coords) < 3) {
        return false;
    }
    $unique = [];
    foreach ($coords as $c) {
        $found = false;
        foreach ($unique as $u) {
            if (geometrySamePoint($u, $c)) {
                $found = true;
                break;
            }
        }
        if (!$found) {
            $unique[] = $c;
            if (count($unique) === 3) {
                return true;
            }
        }
    }

    return false;
}

/**
 * @param list<array{0: float, 1: float}> $coords
 */
function geometryValidateCoordinates(array $coords): bool
{
    foreach ($coords as $coord) {
        if (!is_array($coord) || count($coord) < 2) {
            return false;
        }
        if (!geometryIsValidCoordinate((float) $coord[0], (float) $coord[1])) {
            return false;
        }
    }

    return true;
}

/**
 * Punkt-in-Polygon (coords als [lat, lng], Ring als [lng, lat]).
 *
 * @param list<float> $coords [lat, lng]
 * @param list<array{0: float, 1: float}> $polygonCoords
 */
function isPointInPolygon(array $coords, array $polygonCoords): bool
{
    if (count($coords) < 2 || !geometryIsValidCoordinate($coords[1], $coords[0])) {
        return false;
    }
    if (!geometryIsValidRing($polygonCoords)) {
        return false;
    }

    $closed = geometryClosedRingForChecks($polygonCoords);
    if ($closed === null) {
        return false;
    }
    $lng = $coords[1];
    $lat = $coords[0];

    return geometryPointInRing($lng, $lat, $closed);
}

/**
 * @param list<array{x: float, y: float}> $line
 * @param list<array{0: float, 1: float}> $polygonCoords
 */
function geometryIsLineInPolygon(array $line, array $polygonCoords): bool
{
    if (count($line) < 2) {
        return false;
    }
    if (!geometryIsValidRing($polygonCoords)) {
        return false;
    }

    foreach ($line as $p) {
        if (!geometryIsValidLinePoint($p)) {
            return false;
        }
    }

    $lineCoords = array_map(static fn (array $p): array => [$p['x'], $p['y']], $line);
    if (count($lineCoords) < 2) {
        return false;
    }
    $hasDistinct = false;
    $first = $lineCoords[0];
    foreach ($lineCoords as $c) {
        if (!geometrySamePoint($c, $first)) {
            $hasDistinct = true;
            break;
        }
    }
    if (!$hasDistinct) {
        return false;
    }

    $closed = geometryClosedRingForChecks($polygonCoords);
    if ($closed === null) {
        return false;
    }

    foreach ($lineCoords as $c) {
        if (geometryPointInRing($c[0], $c[1], $closed)) {
            return true;
        }
    }

    for ($i = 0; $i < count($lineCoords) - 1; $i++) {
        $a = ['lat' => $lineCoords[$i][1], 'lng' => $lineCoords[$i][0]];
        $b = ['lat' => $lineCoords[$i + 1][1], 'lng' => $lineCoords[$i + 1][0]];
        if (geometrySegmentIntersectsPolygonEdges($a, $b, $closed)) {
            return true;
        }
    }

    return false;
}

/**
 * @param array{x?: float, y?: float} $p
 */
function geometryIsValidLinePoint(array $p): bool
{
    return isset($p['x'], $p['y']) &&
        geometryIsValidCoordinate((float) $p['x'], (float) $p['y']);
}

/**
 * Punkt im Ring inkl. Rand (entspricht turf.booleanPointInPolygon).
 *
 * @param list<array{0: float, 1: float}> $ring [lng, lat]
 */
function geometryPointInRing(float $lng, float $lat, array $ring): bool
{
    if (geometryPointOnRingBoundary($lng, $lat, $ring)) {
        return true;
    }

    return geometryRayCastPointInRing($lng, $lat, $ring);
}

/**
 * @param list<array{0: float, 1: float}> $ring [lng, lat]
 */
function geometryPointOnRingBoundary(float $lng, float $lat, array $ring): bool
{
    $point = ['lat' => $lat, 'lng' => $lng];
    $limit = count($ring) - 1;
    for ($i = 0; $i < $limit; $i++) {
        $a = ['lat' => $ring[$i][1], 'lng' => $ring[$i][0]];
        $b = ['lat' => $ring[$i + 1][1], 'lng' => $ring[$i + 1][0]];
        $proj = projectPointToSegment($point, $a, $b);
        if (
            $proj['distance'] <= GEOMETRY_ZERO_LENGTH_EPSILON &&
            $proj['t'] >= -GEOMETRY_EPSILON &&
            $proj['t'] <= 1 + GEOMETRY_EPSILON
        ) {
            return true;
        }
    }

    return false;
}

/**
 * @param list<array{0: float, 1: float}> $ring [lng, lat]
 */
function geometryRayCastPointInRing(float $lng, float $lat, array $ring): bool
{
    $inside = false;
    $n = count($ring);
    for ($i = 0, $j = $n - 1; $i < $n; $j = $i++) {
        $xi = $ring[$i][0];
        $yi = $ring[$i][1];
        $xj = $ring[$j][0];
        $yj = $ring[$j][1];
        $intersect = (($yi > $lat) !== ($yj > $lat)) &&
            ($lng < ($xj - $xi) * ($lat - $yi) / (($yj - $yi) ?: GEOMETRY_EPSILON) + $xi);
        if ($intersect) {
            $inside = !$inside;
        }
    }

    return $inside;
}

/**
 * @param array{lat: float, lng: float} $a
 * @param array{lat: float, lng: float} $b
 * @param list<array{0: float, 1: float}> $ring
 */
function geometrySegmentIntersectsPolygonEdges(array $a, array $b, array $ring): bool
{
    for ($i = 0; $i < count($ring) - 1; $i++) {
        $c = ['lat' => $ring[$i][1], 'lng' => $ring[$i][0]];
        $d = ['lat' => $ring[$i + 1][1], 'lng' => $ring[$i + 1][0]];
        if (segmentsIntersect($a, $b, $c, $d)) {
            return true;
        }
    }

    return false;
}

/**
 * @param array{lat: float, lng: float}|null $a
 * @param array{lat: float, lng: float}|null $b
 */
function bearingBetween(?array $a, ?array $b): ?float
{
    if ($a === null || $b === null || !geometryValidLatLng($a) || !geometryValidLatLng($b)) {
        return null;
    }
    $lat1 = ($a['lat'] * M_PI) / 180;
    $lat2 = ($b['lat'] * M_PI) / 180;
    $deltaLng = (($b['lng'] - $a['lng']) * M_PI) / 180;
    $y = sin($deltaLng) * cos($lat2);
    $x = cos($lat1) * sin($lat2) - sin($lat1) * cos($lat2) * cos($deltaLng);
    if (abs($x) < 1e-12 && abs($y) < 1e-12) {
        return null;
    }

    return fmod(atan2($y, $x) * 180 / M_PI + 360, 360);
}

function directionAlignment(?float $headingDegrees, ?float $lineDegrees): ?float
{
    if ($headingDegrees === null || $lineDegrees === null) {
        return null;
    }

    return cos((($headingDegrees - $lineDegrees) * M_PI) / 180);
}

/**
 * @param list<array{lat: float, lng: float}> $points
 * @return array{minLat: float, maxLat: float, minLng: float, maxLng: float}
 */
function latitudeLongitudeBounds(array $points): array
{
    $minLat = INF;
    $maxLat = -INF;
    $minLng = INF;
    $maxLng = -INF;
    foreach ($points as $pointLatLng) {
        $minLat = min($minLat, $pointLatLng['lat']);
        $maxLat = max($maxLat, $pointLatLng['lat']);
        $minLng = min($minLng, $pointLatLng['lng']);
        $maxLng = max($maxLng, $pointLatLng['lng']);
    }

    return compact('minLat', 'maxLat', 'minLng', 'maxLng');
}

/**
 * @param array{minLat: float, maxLat: float, minLng: float, maxLng: float} $a
 * @param array{minLat: float, maxLat: float, minLng: float, maxLng: float} $b
 */
function boundsOverlap(array $a, array $b, float $paddingMeters = 0): bool
{
    $midLat = ((($a['minLat'] + $a['maxLat'] + $b['minLat'] + $b['maxLat']) / 4) * M_PI) / 180;
    $latPadding = $paddingMeters / 110540;
    $lngPadding = $paddingMeters / (111320 * max(cos($midLat), 1e-6));

    return $a['maxLat'] + $latPadding >= $b['minLat'] &&
        $a['minLat'] - $latPadding <= $b['maxLat'] &&
        $a['maxLng'] + $lngPadding >= $b['minLng'] &&
        $a['minLng'] - $lngPadding <= $b['maxLng'];
}

/**
 * @param array{lat: float, lng: float} $pointLatLng
 * @param array{lat: float, lng: float} $origin
 * @return array{x: float, y: float}
 */
function geometryToLocalMeters(array $pointLatLng, array $origin): array
{
    $scaleX = cos(($origin['lat'] * M_PI) / 180) * 111320;
    $scaleY = 110540;

    return [
        'x' => ($pointLatLng['lng'] - $origin['lng']) * $scaleX,
        'y' => ($pointLatLng['lat'] - $origin['lat']) * $scaleY,
    ];
}

/**
 * @param array{x: float, y: float} $a
 * @param array{x: float, y: float} $b
 * @param array{x: float, y: float} $c
 */
function geometryPlanarOrientation(array $a, array $b, array $c): float
{
    return ($b['x'] - $a['x']) * ($c['y'] - $a['y']) - ($b['y'] - $a['y']) * ($c['x'] - $a['x']);
}

/**
 * @param array{lat: float, lng: float} $a
 * @param array{lat: float, lng: float} $b
 * @param array{lat: float, lng: float} $c
 * @param array{lat: float, lng: float} $d
 */
function segmentsIntersect(array $a, array $b, array $c, array $d): bool
{
    $origin = $a;
    $pa = geometryToLocalMeters($a, $origin);
    $pb = geometryToLocalMeters($b, $origin);
    $pc = geometryToLocalMeters($c, $origin);
    $pd = geometryToLocalMeters($d, $origin);
    $eps = 1e-9;
    $o1 = geometryPlanarOrientation($pa, $pb, $pc);
    $o2 = geometryPlanarOrientation($pa, $pb, $pd);
    $o3 = geometryPlanarOrientation($pc, $pd, $pa);
    $o4 = geometryPlanarOrientation($pc, $pd, $pb);
    $opposite = static fn (float $x, float $y): bool => ($x > $eps && $y < -$eps) || ($x < -$eps && $y > $eps);
    if ($opposite($o1, $o2) && $opposite($o3, $o4)) {
        return true;
    }

    $onSegment = static function (array $p, array $q, array $r) use ($eps): bool {
        return $r['x'] >= min($p['x'], $q['x']) - $eps && $r['x'] <= max($p['x'], $q['x']) + $eps &&
            $r['y'] >= min($p['y'], $q['y']) - $eps && $r['y'] <= max($p['y'], $q['y']) + $eps;
    };

    if (abs($o1) <= $eps && $onSegment($pa, $pb, $pc)) {
        return true;
    }
    if (abs($o2) <= $eps && $onSegment($pa, $pb, $pd)) {
        return true;
    }
    if (abs($o3) <= $eps && $onSegment($pc, $pd, $pa)) {
        return true;
    }
    if (abs($o4) <= $eps && $onSegment($pc, $pd, $pb)) {
        return true;
    }

    return false;
}

/**
 * @param array{lat: float, lng: float} $a
 * @param array{lat: float, lng: float} $b
 * @param array{lat: float, lng: float} $c
 * @param array{lat: float, lng: float} $d
 */
function segmentDistanceMeters(array $a, array $b, array $c, array $d): float
{
    if (segmentsIntersect($a, $b, $c, $d)) {
        return 0.0;
    }

    return min(
        projectPointToSegment($a, $c, $d)['distance'],
        projectPointToSegment($b, $c, $d)['distance'],
        projectPointToSegment($c, $a, $b)['distance'],
        projectPointToSegment($d, $a, $b)['distance']
    );
}

/**
 * @param list<float> $coords [lat, lng]
 * @param list<array{0: float, 1: float}> $lineCoords
 * @return array{distance: float, direction: ?float}|null
 */
function matchPointToLine(array $coords, array $lineCoords, float $maxDistanceMeters = GEOMETRY_LINE_MATCH_TOLERANCE_METERS): ?array
{
    if (count($coords) < 2 || !geometryIsValidCoordinate($coords[1], $coords[0])) {
        return null;
    }
    $linePoints = geometryLinePolylinePoints($lineCoords);
    if (count($linePoints) === 0) {
        return null;
    }

    $target = ['lat' => $coords[0], 'lng' => $coords[1]];
    $pointBounds = ['minLat' => $target['lat'], 'maxLat' => $target['lat'], 'minLng' => $target['lng'], 'maxLng' => $target['lng']];
    if (!boundsOverlap(latitudeLongitudeBounds($linePoints), $pointBounds, $maxDistanceMeters)) {
        return null;
    }

    if (count($linePoints) === 1) {
        $distance = haversineDistance($target, $linePoints[0]);

        return $distance <= $maxDistanceMeters ? ['distance' => $distance, 'direction' => null] : null;
    }

    $bestDistance = INF;
    $bestDirection = null;
    for ($i = 0; $i < count($linePoints) - 1; $i++) {
        $projection = projectPointToSegment($target, $linePoints[$i], $linePoints[$i + 1]);
        if ($projection['distance'] < $bestDistance) {
            $bestDistance = $projection['distance'];
            $bestDirection = bearingBetween($linePoints[$i], $linePoints[$i + 1]);
        }
    }
    if ($bestDistance > $maxDistanceMeters) {
        return null;
    }

    return ['distance' => $bestDistance, 'direction' => $bestDirection];
}

/**
 * @param list<array{x: float, y: float}> $line
 * @param list<array{0: float, 1: float}> $lineCoords
 * @return array{distance: float, nearLength: float, totalLength: float, coverage: float, directionScore: ?float}|null
 */
function matchLineToLine(array $line, array $lineCoords, float $maxDistanceMeters = GEOMETRY_LINE_MATCH_TOLERANCE_METERS): ?array
{
    if (count($line) === 0) {
        return null;
    }
    foreach ($line as $p) {
        if (!geometryIsValidLinePoint($p)) {
            return null;
        }
    }

    $linePoints = geometryLinePolylinePoints($lineCoords);
    if (count($linePoints) === 0) {
        return null;
    }

    $wazePoints = array_map(static fn (array $p): array => ['lat' => $p['y'], 'lng' => $p['x']], $line);
    $wazeBounds = latitudeLongitudeBounds($wazePoints);
    $lineBounds = latitudeLongitudeBounds($linePoints);
    if (!boundsOverlap($wazeBounds, $lineBounds, $maxDistanceMeters)) {
        return null;
    }

    if (count($linePoints) === 1) {
        $minDistance = INF;
        foreach ($wazePoints as $pointLatLng) {
            $minDistance = min($minDistance, haversineDistance($pointLatLng, $linePoints[0]));
        }
        if ($minDistance > $maxDistanceMeters) {
            return null;
        }

        return ['distance' => $minDistance, 'nearLength' => 0.0, 'totalLength' => 0.0, 'coverage' => 1.0, 'directionScore' => null];
    }

    if (count($wazePoints) === 1) {
        return matchPointToLine([$wazePoints[0]['lat'], $wazePoints[0]['lng']], $lineCoords, $maxDistanceMeters) !== null
            ? ['distance' => matchPointToLine([$wazePoints[0]['lat'], $wazePoints[0]['lng']], $lineCoords, $maxDistanceMeters)['distance'], 'nearLength' => 0.0, 'totalLength' => 0.0, 'coverage' => 1.0, 'directionScore' => null]
            : null;
    }

    $totalLength = 0.0;
    $nearLength = 0.0;
    $alignedSum = 0.0;
    $directionalLength = 0.0;
    $minDistance = INF;

    for ($i = 0; $i < count($wazePoints) - 1; $i++) {
        $a = $wazePoints[$i];
        $b = $wazePoints[$i + 1];
        $segmentLength = haversineDistance($a, $b);
        if ($segmentLength <= GEOMETRY_ZERO_LENGTH_EPSILON) {
            continue;
        }
        $totalLength += $segmentLength;

        $wazeDirection = bearingBetween($a, $b);
        $bestDistance = INF;
        $bestDirection = null;
        for ($j = 0; $j < count($linePoints) - 1; $j++) {
            $c = $linePoints[$j];
            $d = $linePoints[$j + 1];
            $distance = segmentDistanceMeters($a, $b, $c, $d);
            if ($distance < $bestDistance) {
                $bestDistance = $distance;
                $bestDirection = bearingBetween($c, $d);
            }
        }

        if ($bestDistance <= $maxDistanceMeters) {
            $nearLength += $segmentLength;
            if ($bestDistance < $minDistance) {
                $minDistance = $bestDistance;
            }
            if ($wazeDirection !== null && $bestDirection !== null) {
                $alignment = directionAlignment($wazeDirection, $bestDirection);
                if ($alignment !== null) {
                    $alignedSum += $segmentLength * $alignment;
                    $directionalLength += $segmentLength;
                }
            }
        }
    }

    if ($nearLength <= GEOMETRY_ZERO_LENGTH_EPSILON) {
        $first = $wazePoints[0];
        $hasNonZero = false;
        foreach ($wazePoints as $pointLatLng) {
            if (haversineDistance($first, $pointLatLng) > GEOMETRY_ZERO_LENGTH_EPSILON) {
                $hasNonZero = true;
                break;
            }
        }
        if ($hasNonZero) {
            return null;
        }
        $match = matchPointToLine([$first['lat'], $first['lng']], $lineCoords, $maxDistanceMeters);
        if ($match === null) {
            return null;
        }

        return ['distance' => $match['distance'], 'nearLength' => 0.0, 'totalLength' => 0.0, 'coverage' => 1.0, 'directionScore' => null];
    }

    return [
        'distance' => $minDistance,
        'nearLength' => $nearLength,
        'totalLength' => $totalLength,
        'coverage' => $totalLength > 0 ? $nearLength / $totalLength : 0.0,
        'directionScore' => $directionalLength > 0 ? $alignedSum / $directionalLength : null,
    ];
}

/**
 * @param list<array{x: float, y: float}> $line
 * @param list<array{0: float, 1: float}> $polygonCoords
 */
function lineCoverageInPolygon(array $line, array $polygonCoords): float
{
    if (!geometryIsValidRing($polygonCoords) || count($line) < 2) {
        return 0.0;
    }
    foreach ($line as $p) {
        if (!geometryIsValidLinePoint($p)) {
            return 0.0;
        }
    }

    $linePoints = array_map(static fn (array $p): array => ['lat' => $p['y'], 'lng' => $p['x']], $line);
    $polygonPoints = array_map(static fn (array $c): array => ['lat' => $c[1], 'lng' => $c[0]], $polygonCoords);
    if (count($linePoints) < 2 || count($polygonPoints) < 3) {
        return 0.0;
    }
    if (!boundsOverlap(latitudeLongitudeBounds($linePoints), latitudeLongitudeBounds($polygonPoints))) {
        return 0.0;
    }

    $closed = geometryClosedRingForChecks($polygonCoords);
    if ($closed === null) {
        return 0.0;
    }
    $samples = [0.25, 0.5, 0.75];
    $totalLength = 0.0;
    $insideLength = 0.0;

    for ($i = 0; $i < count($linePoints) - 1; $i++) {
        $a = $linePoints[$i];
        $b = $linePoints[$i + 1];
        $segmentLength = haversineDistance($a, $b);
        if ($segmentLength <= GEOMETRY_ZERO_LENGTH_EPSILON) {
            continue;
        }
        $totalLength += $segmentLength;

        $insideSamples = 0;
        foreach ($samples as $t) {
            $lat = $a['lat'] + ($b['lat'] - $a['lat']) * $t;
            $lng = $a['lng'] + ($b['lng'] - $a['lng']) * $t;
            if (geometryPointInRing($lng, $lat, $closed)) {
                $insideSamples++;
            }
        }
        $insideLength += $segmentLength * ($insideSamples / count($samples));
    }

    return $totalLength > 0 ? $insideLength / $totalLength : 0.0;
}

/**
 * @param list<array{0: float, 1: float}> $lineCoords
 * @return list<array{lat: float, lng: float}>
 */
function geometryLinePolylinePoints(array $lineCoords): array
{
    $points = [];
    foreach ($lineCoords as $coord) {
        if (!is_array($coord) || count($coord) < 2) {
            continue;
        }
        $lng = (float) $coord[0];
        $lat = (float) $coord[1];
        if (geometryIsValidCoordinate($lng, $lat)) {
            $points[] = ['lat' => $lat, 'lng' => $lng];
        }
    }

    return $points;
}

/**
 * @param array{lat?: float, lng?: float} $pointLatLng
 */
function geometryValidLatLng(array $pointLatLng): bool
{
    return isset($pointLatLng['lat'], $pointLatLng['lng']) &&
        geometryIsFiniteNumber($pointLatLng['lat']) &&
        geometryIsFiniteNumber($pointLatLng['lng']) &&
        $pointLatLng['lat'] >= -90 && $pointLatLng['lat'] <= 90 &&
        $pointLatLng['lng'] >= -180 && $pointLatLng['lng'] <= 180;
}