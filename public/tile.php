<?php
header('Access-Control-Allow-Origin: *');

$z = filter_input(INPUT_GET, 'z', FILTER_VALIDATE_INT);
$x = filter_input(INPUT_GET, 'x', FILTER_VALIDATE_INT);
$y = filter_input(INPUT_GET, 'y', FILTER_VALIDATE_INT);

if ($z === false || $x === false || $y === false ||
    $z < 0 || $z > 19 || $x < 0 || $y < 0) {
    http_response_code(400);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'invalid_tile_coordinates']);
    exit;
}

$maxIndex = (1 << $z) - 1;
if ($x > $maxIndex || $y > $maxIndex) {
    http_response_code(404);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'tile_out_of_range']);
    exit;
}

$tileUrls = [
    'https://tile.openstreetmap.org/' . $z . '/' . $x . '/' . $y . '.png',
    'https://tile.openstreetmap.de/' . $z . '/' . $x . '/' . $y . '.png',
];

$context = stream_context_create([
    'http' => [
        'method' => 'GET',
        'header' => "User-Agent: Feuerwehr-Oberndorf-Verkehrsdashboard/1.3\r\n",
        'timeout' => 12,
        'follow_location' => true,
        'max_redirects' => 5,
        'ignore_errors' => true,
    ],
]);

foreach ($tileUrls as $tileUrl) {
    $tile = @file_get_contents($tileUrl, false, $context);
    if ($tile === false || strncmp($tile, "\x89PNG", 4) !== 0) {
        continue;
    }

    header('Content-Type: image/png');
    header('Cache-Control: public, max-age=3600');
    header('X-Content-Type-Options: nosniff');
    echo $tile;
    exit;
}

http_response_code(502);
header('Content-Type: application/json; charset=utf-8');
echo json_encode([
    'error' => 'tile_fetch_failed',
    'message' => 'Keine OpenStreetMap-Kachel konnte geladen werden',
]);
