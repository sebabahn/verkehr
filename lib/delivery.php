<?php
// delivery.php – Kanal-Schicht für ntfy und Web Push

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit;
}

require_once __DIR__ . '/ntfy.php';
require_once __DIR__ . '/webpush.php';

/**
 * Versendet eine Alarmnachricht über ntfy (Standard) und optional zusätzlich per Web Push.
 * Fehlen VAPID-Schlüssel oder ist Web Push deaktiviert, bleibt der ntfy-Versand unberührt.
 * Der Claim bleibt bestehen, sobald mindestens ein Kanal zugestellt hat. Sonst würde ein
 * ntfy-Fehler nach erfolgreichem Web Push dieselbe Nachricht beim nächsten Lauf erneut senden.
 */
function deliverySend(
    string $topic,
    string $title,
    string $message,
    string $areaName = '',
    bool $sendWebPush = true
): bool {
    $ntfyOk = ntfySend($topic, $title, $message);
    $webPushSent = $sendWebPush ? deliverySendWebPush($title, $message, $areaName) : 0;

    return $ntfyOk || $webPushSent > 0;
}

function deliverySendWebPush(string $title, string $message, string $areaName = ''): int
{
    if (!webpushIsEnabled()) {
        return 0;
    }

    if (!webpushIsReady()) {
        error_log('Web Push übersprungen: VAPID-Schlüssel fehlen oder sind ungültig');

        return 0;
    }

    try {
        return webpushSendToAll($title, $message, $areaName);
    } catch (Throwable $error) {
        error_log('Web Push übersprungen: ' . $error->getMessage());

        return 0;
    }
}
