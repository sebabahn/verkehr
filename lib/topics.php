<?php
// topics.php – ntfy-Topic-Slugs aus Bereichsnamen (Vorbild: js/settings.js canonicalAreaName)

declare(strict_types=1);

const TOPIC_MAX_LENGTH = 64;

/**
 * Erzeugt einen deterministischen, URL-sicheren Topic-Slug aus dem Bereichsnamen.
 */
function topicSlugFromAreaName(string $areaName): string
{
    $normalized = canonicalAreaName($areaName);
    $transliterated = topicTransliterate($normalized);
    $slug = preg_replace('/[^a-z0-9]+/', '-', $transliterated) ?? '';
    $slug = trim((string) $slug, '-');
    if ($slug === '') {
        $slug = 'unbenannt';
    }

    $topic = 'verkehr-' . $slug;
    if (strlen($topic) > TOPIC_MAX_LENGTH) {
        $topic = substr($topic, 0, TOPIC_MAX_LENGTH);
        $topic = rtrim($topic, '-');
    }

    return $topic;
}

function canonicalAreaName(string $name): string
{
    $value = trim($name);
    $value = strtolower($value);
    $value = preg_replace('/\s*(?:->|→|–|—|-)\s*/u', ' ', $value) ?? $value;
    $value = preg_replace('/\s+/u', ' ', $value) ?? $value;

    return trim($value);
}

function topicTransliterate(string $value): string
{
    $map = [
        'ä' => 'ae', 'ö' => 'oe', 'ü' => 'ue', 'ß' => 'ss',
        'Ä' => 'ae', 'Ö' => 'oe', 'Ü' => 'ue',
    ];
    $value = strtr($value, $map);
    $ascii = @iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $value);
    if (is_string($ascii) && $ascii !== '') {
        $value = $ascii;
    }

    return strtolower($value);
}