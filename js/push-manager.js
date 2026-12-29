// push-manager.js – Web-Push-Subscription nach expliziter Zustimmung

"use strict";

const SUBSCRIBE_URL = 'push-subscribe.php';

export function isWebPushSupported() {
  return typeof window !== 'undefined'
    && 'Notification' in window
    && 'serviceWorker' in navigator
    && 'PushManager' in window;
}

export function isIosDevice(userAgent = '', platform = '', maxTouchPoints = 0) {
  const ua = String(userAgent || '');
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  return platform === 'MacIntel' && Number(maxTouchPoints) > 1;
}

export function isStandaloneDisplay(matchMediaFn, navigatorStandalone) {
  if (navigatorStandalone === true) return true;
  if (typeof matchMediaFn === 'function') {
    try {
      return matchMediaFn('(display-mode: standalone)').matches === true;
    } catch {
      return false;
    }
  }
  return false;
}

export function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = globalThis.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

export function describeWebPushSupport({
  supported,
  ios,
  standalone,
  permission
} = {}) {
  if (!supported) {
    return {
      canSubscribe: false,
      message: 'Dieser Browser unterstützt kein Web Push.'
    };
  }
  if (ios && !standalone) {
    return {
      canSubscribe: false,
      message: 'Auf iOS ab 16.4 funktioniert Web Push nur in der installierten Home-Screen-PWA. Bitte die Seite zum Home-Bildschirm hinzufügen und von dort öffnen.'
    };
  }
  if (permission === 'denied') {
    return {
      canSubscribe: false,
      message: 'Benachrichtigungen sind im Browser blockiert. Bitte in den System- bzw. Browser-Einstellungen erlauben.'
    };
  }
  return {
    canSubscribe: true,
    message: ios
      ? 'iOS: Web Push gilt nur für diese installierte Home-Screen-PWA.'
      : 'Android: Web Push funktioniert auch ohne Installation der PWA, sofern System-Benachrichtigungen erlaubt sind.'
  };
}

async function fetchJson(url, options) {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

export async function loadWebPushServerStatus() {
  const { response, data } = await fetchJson(SUBSCRIBE_URL, { method: 'GET', cache: 'no-store' });
  if (!response.ok) {
    return { enabled: false, publicKey: null, reason: 'unavailable' };
  }
  return {
    enabled: data.enabled === true,
    publicKey: typeof data.publicKey === 'string' ? data.publicKey : null,
    reason: data.reason || null
  };
}

async function getReadyRegistration() {
  if (!('serviceWorker' in navigator)) {
    throw new Error('Service Worker nicht verfügbar');
  }
  return navigator.serviceWorker.ready;
}

export async function getExistingSubscription() {
  if (!isWebPushSupported()) return null;
  const registration = await getReadyRegistration();
  return registration.pushManager.getSubscription();
}

export async function subscribeWebPush() {
  if (!isWebPushSupported()) {
    throw new Error('Web Push wird in diesem Browser nicht unterstützt.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Ohne Benachrichtigungsberechtigung kann Web Push nicht aktiviert werden.');
  }

  const status = await loadWebPushServerStatus();
  if (!status.enabled || !status.publicKey) {
    throw new Error('Web Push ist auf dem Server nicht konfiguriert.');
  }

  const registration = await getReadyRegistration();
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(status.publicKey)
  });

  const { response, data } = await fetchJson(SUBSCRIBE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'subscribe', subscription: subscription.toJSON() })
  });
  if (!response.ok || data.ok !== true) {
    await subscription.unsubscribe().catch(() => {});
    throw new Error('Anmeldung beim Server fehlgeschlagen.');
  }

  return subscription;
}

export async function unsubscribeWebPush() {
  const subscription = await getExistingSubscription();
  const endpoint = subscription?.endpoint || '';
  if (subscription) {
    await subscription.unsubscribe();
  }
  if (endpoint) {
    await fetchJson(SUBSCRIBE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'unsubscribe', endpoint })
    });
  }
}

function currentSupportState() {
  const supported = isWebPushSupported();
  const ios = isIosDevice(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);
  const standalone = isStandaloneDisplay(
    typeof window.matchMedia === 'function' ? window.matchMedia.bind(window) : null,
    window.navigator.standalone
  );
  const permission = supported ? Notification.permission : 'default';
  return { supported, ios, standalone, permission };
}

export async function refreshWebPushSettingsUI() {
  const statusEl = document.getElementById('webpush-status');
  const hintEl = document.getElementById('webpush-hint');
  const subscribeBtn = document.getElementById('webpush-subscribe');
  const unsubscribeBtn = document.getElementById('webpush-unsubscribe');
  if (!statusEl || !subscribeBtn || !unsubscribeBtn) return;

  const support = describeWebPushSupport(currentSupportState());
  if (hintEl) hintEl.textContent = support.message;

  let server = { enabled: false, reason: 'unavailable' };
  try {
    server = await loadWebPushServerStatus();
  } catch {
    server = { enabled: false, reason: 'unavailable' };
  }

  let subscribed = false;
  try {
    subscribed = Boolean(await getExistingSubscription());
  } catch {
    subscribed = false;
  }

  if (!server.enabled) {
    statusEl.textContent = server.reason === 'vapid_missing'
      ? 'Web Push ist serverseitig nicht eingerichtet (VAPID-Schlüssel fehlen). ntfy bleibt aktiv.'
      : 'Web Push ist serverseitig deaktiviert. ntfy bleibt der Standardkanal.';
    subscribeBtn.disabled = true;
    unsubscribeBtn.disabled = !subscribed;
    return;
  }

  statusEl.textContent = subscribed
    ? 'Web Push ist auf diesem Gerät aktiv.'
    : 'Web Push ist auf diesem Gerät nicht aktiv.';
  subscribeBtn.disabled = subscribed || !support.canSubscribe;
  unsubscribeBtn.disabled = !subscribed;
}

export function initWebPushSettingsUI() {
  const subscribeBtn = document.getElementById('webpush-subscribe');
  const unsubscribeBtn = document.getElementById('webpush-unsubscribe');
  const statusEl = document.getElementById('webpush-status');
  if (!subscribeBtn || !unsubscribeBtn || !statusEl) return null;

  const setBusy = busy => {
    subscribeBtn.disabled = busy || subscribeBtn.disabled;
    unsubscribeBtn.disabled = busy || unsubscribeBtn.disabled;
  };

  subscribeBtn.addEventListener('click', async () => {
    statusEl.textContent = 'Berechtigung wird angefragt …';
    setBusy(true);
    try {
      await subscribeWebPush();
      statusEl.textContent = 'Web Push ist auf diesem Gerät aktiv.';
    } catch (error) {
      statusEl.textContent = error?.message || 'Web Push konnte nicht aktiviert werden.';
    } finally {
      await refreshWebPushSettingsUI();
    }
  });

  unsubscribeBtn.addEventListener('click', async () => {
    statusEl.textContent = 'Web Push wird beendet …';
    setBusy(true);
    try {
      await unsubscribeWebPush();
      statusEl.textContent = 'Web Push ist auf diesem Gerät nicht aktiv.';
    } catch (error) {
      statusEl.textContent = error?.message || 'Abmelden fehlgeschlagen.';
    } finally {
      await refreshWebPushSettingsUI();
    }
  });

  const openBtn = document.getElementById('warning-settings');
  if (openBtn) {
    openBtn.addEventListener('click', () => {
      refreshWebPushSettingsUI();
    });
  }

  refreshWebPushSettingsUI();
  return { refresh: refreshWebPushSettingsUI };
}
