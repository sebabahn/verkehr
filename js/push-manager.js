// push-manager.js – Web-Push-Subscription nach expliziter Zustimmung

"use strict";

const SUBSCRIBE_URL = 'push-subscribe.php';
const SW_READY_TIMEOUT_MS = 4000;

let cachedServerStatus = null;
let cachedRegistration = null;
let prefetchPromise = null;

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

function withTimeout(promise, timeoutMs, message) {
  let timer = 0;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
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

async function resolveRegistration() {
  if (!('serviceWorker' in navigator)) {
    throw new Error('Service Worker nicht verfügbar');
  }
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing) return existing;
  return withTimeout(
    navigator.serviceWorker.ready,
    SW_READY_TIMEOUT_MS,
    'Service Worker ist nicht bereit.'
  );
}

export async function prefetchWebPushClient() {
  if (prefetchPromise) return prefetchPromise;
  prefetchPromise = (async () => {
    try {
      cachedServerStatus = await loadWebPushServerStatus();
    } catch {
      cachedServerStatus = { enabled: false, publicKey: null, reason: 'unavailable' };
    }
    try {
      cachedRegistration = isWebPushSupported() ? await resolveRegistration() : null;
    } catch {
      cachedRegistration = null;
    }
    return { status: cachedServerStatus, registration: cachedRegistration };
  })();
  try {
    return await prefetchPromise;
  } finally {
    prefetchPromise = null;
  }
}

export async function getExistingSubscription() {
  if (!isWebPushSupported()) return null;
  const registration = cachedRegistration || await resolveRegistration();
  cachedRegistration = registration;
  return registration.pushManager.getSubscription();
}

export function subscriptionMatchesServerKey(subscription, publicKey) {
  if (!subscription || typeof publicKey !== 'string' || publicKey === '') return false;
  const existing = subscription.options?.applicationServerKey;
  if (!existing) return false;
  const current = urlBase64ToUint8Array(publicKey);
  const bytes = existing instanceof ArrayBuffer
    ? new Uint8Array(existing)
    : new Uint8Array(existing.buffer || existing, existing.byteOffset || 0, existing.byteLength || existing.length);
  if (bytes.length !== current.length) return false;
  for (let i = 0; i < bytes.length; i += 1) {
    if (bytes[i] !== current[i]) return false;
  }
  return true;
}

function subscriptionKeyIsStale(subscription, publicKey) {
  if (!subscription || typeof publicKey !== 'string' || publicKey === '') return false;
  if (!subscription.options?.applicationServerKey) return false;
  return !subscriptionMatchesServerKey(subscription, publicKey);
}

export async function subscribeWebPush() {
  if (!isWebPushSupported()) {
    throw new Error('Web Push wird in diesem Browser nicht unterstützt.');
  }

  const permissionPromise = Notification.requestPermission();
  const permission = await permissionPromise;
  if (permission !== 'granted') {
    throw new Error('Ohne Benachrichtigungsberechtigung kann Web Push nicht aktiviert werden.');
  }

  if (!cachedServerStatus?.enabled || !cachedServerStatus.publicKey || !cachedRegistration) {
    await prefetchWebPushClient();
  }

  const status = cachedServerStatus;
  const registration = cachedRegistration;
  if (!status?.enabled || !status.publicKey) {
    throw new Error('Web Push ist auf dem Server nicht konfiguriert.');
  }
  if (!registration) {
    throw new Error('Service Worker ist nicht bereit.');
  }

  let existing = await registration.pushManager.getSubscription();
  if (subscriptionKeyIsStale(existing, status.publicKey)) {
    const previousEndpoint = typeof existing?.endpoint === 'string' ? existing.endpoint : '';
    if (previousEndpoint !== '') {
      await fetchJson(SUBSCRIBE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unsubscribe', endpoint: previousEndpoint })
      }).catch(() => {});
    }
    await existing.unsubscribe().catch(() => {});
    existing = null;
  }

  // Eine schon vorhandene Subscription bleibt erhalten, wenn die Server-Anmeldung
  // scheitert. Sonst würde ein vorübergehender Fehler den nächsten Abgleich verhindern.
  const createdNew = !existing;
  const subscription = existing || await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(status.publicKey)
  });

  try {
    await registerSubscriptionWithServer(subscription);
  } catch (error) {
    if (createdNew) {
      await subscription.unsubscribe().catch(() => {});
    }
    throw error;
  }

  return subscription;
}

async function registerSubscriptionWithServer(subscription) {
  const { response, data } = await fetchJson(SUBSCRIBE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'subscribe', subscription: subscription.toJSON() })
  });
  if (!response.ok || data.ok !== true) {
    throw new Error('Anmeldung beim Server fehlgeschlagen.');
  }
}

/**
 * Meldet eine bereits erteilte Browser-Subscription erneut am Server an.
 * Ohne diesen Abgleich bleibt ein Gerät lokal „aktiv“, obwohl der Server
 * die Subscription nicht mehr kennt und der Testalarm es nicht erreicht.
 * Es wird keine neue Berechtigung angefragt und keine neue Subscription erzeugt.
 */
export async function syncExistingWebPushSubscription() {
  if (!isWebPushSupported()) {
    return { synced: false, subscription: null };
  }

  if (!cachedServerStatus?.enabled || !cachedServerStatus.publicKey || !cachedRegistration) {
    await prefetchWebPushClient();
  }

  const status = cachedServerStatus;
  if (!status?.enabled || !status.publicKey) {
    return { synced: false, subscription: null };
  }

  const subscription = await getExistingSubscription();
  if (!subscription || subscriptionKeyIsStale(subscription, status.publicKey)) {
    return { synced: false, subscription };
  }

  await registerSubscriptionWithServer(subscription);
  return { synced: true, subscription };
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

  statusEl.textContent = 'Status wird geladen …';
  subscribeBtn.disabled = true;
  unsubscribeBtn.disabled = true;
  const prepared = await prefetchWebPushClient();
  const server = prepared.status || { enabled: false, reason: 'unavailable' };

  let subscription = null;
  try {
    subscription = await getExistingSubscription();
  } catch (error) {
    statusEl.textContent = error?.message || 'Service Worker ist nicht bereit.';
    subscribeBtn.disabled = true;
    unsubscribeBtn.disabled = true;
    return;
  }

  const stale = subscriptionKeyIsStale(subscription, server.publicKey);
  const subscribed = Boolean(subscription) && !stale;

  if (!server.enabled) {
    statusEl.textContent = server.reason === 'vapid_missing'
      ? 'Web Push ist serverseitig nicht eingerichtet (VAPID-Schlüssel fehlen). ntfy bleibt aktiv.'
      : 'Web Push ist serverseitig deaktiviert. ntfy bleibt der Standardkanal.';
    subscribeBtn.disabled = true;
    unsubscribeBtn.disabled = !subscription;
    return;
  }

  if (stale) {
    statusEl.textContent = 'Web Push muss neu aktiviert werden, weil sich der Serverschlüssel geändert hat.';
    subscribeBtn.disabled = !support.canSubscribe || !prepared.registration;
    unsubscribeBtn.disabled = false;
    return;
  }

  if (subscribed) {
    try {
      await syncExistingWebPushSubscription();
    } catch (error) {
      statusEl.textContent = error?.message
        || 'Web Push ist im Browser vorhanden, aber nicht auf dem Server angemeldet.';
      subscribeBtn.disabled = !support.canSubscribe || !prepared.registration;
      unsubscribeBtn.disabled = false;
      return;
    }
  }

  statusEl.textContent = subscribed
    ? 'Web Push ist auf diesem Gerät aktiv.'
    : 'Web Push ist auf diesem Gerät nicht aktiv.';
  subscribeBtn.disabled = subscribed || !support.canSubscribe || !prepared.registration;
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

  prefetchWebPushClient();
  refreshWebPushSettingsUI();
  return { refresh: refreshWebPushSettingsUI };
}
