// main.js – Komplette überarbeitete Version mit aggressivem No-Cache für proxy.php
// Version: 2026-04-04 – optimiert für Workbox + striktes No-Cache-Verhalten

"use strict";

import {
  WAZE_URL,
  rawCategories,
  loadAreasConfig
} from './data.js';

import { renderUI, assignToCategory, getJamMapColor, buildAlertContent, buildJamContent, buildIrregularityContent, shouldTriggerNotification, escapeHtml } from './ui.js';
import { parseWKT } from './geometry.js';
import { normalizePriority } from './editor-core.js';
import { alertTypesTrans } from './data.js';
import { debounce } from './utils.js'; 
import { formatDateTime } from './locale.js';
import { getWarningSettings } from './settings.js';
import { initWarningSettingsUI } from './settings-ui.js';
import { initWebPushSettingsUI } from './push-manager.js';
import { getCoverageSettings } from './coverage-settings.js';
import {
  getAdaptiveRefreshInterval,
  getConfiguredRefreshInterval,
  getRemainingMs,
  computeRefreshDeadline,
  normalizeRefreshInterval,
  saveConfiguredRefreshInterval,
  resolveRefreshHealth,
  refreshHealthLabel
} from './refresh.js';
import { fetchJson } from './fetch-helper.js';

const L = window.L;

let refreshInterval = getConfiguredRefreshInterval();

let appState = {
  map: null,
  alertClusterGroup: null,
  jamLayerGroup: null,
  irregularityLayerGroup: null,
  categories: [],
  bigPolygonCoords: [],
  countdownInterval: null,
  countdown: refreshInterval,
  refreshDeadline: computeRefreshDeadline(Date.now(), refreshInterval),
  isLoading: false,
  hasCompletedInitialLoad: false,
  hasAttemptedRefresh: false,
  lastRefreshOk: false,
  userHasInteracted: false,
  notifiedIds: new Set(),
  isAlarmPlaying: false,
  notificationPermission: 'default',
  isMapExpanded: false,
  lastZoom: null,
  zoomRefreshTimeout: null,
  warningSettings: null
};

// Web Audio Context für den Alarm
let audioContext;
// Separate layer for accident markers (no clustering)
let accidentLayerGroup;

function getAudioContext() {
  if (!audioContext) {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
  }
  return audioContext;
}

// Dauer eines einzelnen Tons (Sekunden)
const BEEP_TONE_SECONDS = 0.35;
// Pause zwischen zwei Tönen (Sekunden)
const BEEP_GAP_SECONDS = 0.1;
// Gesamtdauer einer Ton-Sequenz (Ton + Restpause), für isAlarmPlaying
function beepSequenceDuration(repeat) {
  const count = Number(repeat) > 0 ? Number(repeat) : 3;
  return count * BEEP_TONE_SECONDS + (count - 1) * BEEP_GAP_SECONDS;
}

// Ein einzelner Ton, der ab einem absoluten Web-Audio-Zeitstempel (audioTime) startet.
// Alle Töne werden auf der Web-Audio-Uhr vorgplant, damit die Sequenz auch läuft,
// wenn der Main-Thread-Timer im Hintergrund gedrosselt wird.
function scheduleSingleBeep(ctx, audioTime) {
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();

  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(880, audioTime);

  gain.gain.setValueAtTime(0.35, audioTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioTime + BEEP_TONE_SECONDS);

  oscillator.connect(gain);
  gain.connect(ctx.destination);

  oscillator.start(audioTime);
  oscillator.stop(audioTime + BEEP_TONE_SECONDS);
}

// Spielt eine wiederholte Alarm-Sequenz vollständig auf der Web-Audio-Uhr ab,
// ohne auf gedrosselte setTimeout-Timer zurückzugreifen.
function playAttentionBeep(repeat = 3) {
  const count = Number(repeat) > 0 ? Number(repeat) : 3;
  try {
    const ctx = getAudioContext();

    // Autoplay-Richtlinie: bei Bedarf das Audio-Unlock-Handling starten
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      const resumed = ctx.resume();
      if (resumed && typeof resumed.then === 'function') {
        resumed.catch(() => {});
      }
    }

    // Alle Töne werden auf der Audio-Uhr vorgplant (Start in der Zukunft erlaubt),
    // damit keine setTimeout-Kette zum Trigger wird.
    let audioTime = ctx.currentTime + 0.02;
    for (let i = 0; i < count; i++) {
      scheduleSingleBeep(ctx, audioTime);
      audioTime += BEEP_TONE_SECONDS + BEEP_GAP_SECONDS;
    }
  } catch (e) {
    console.warn("Web Audio Piep konnte nicht abgespielt werden:", e);
    appState.isAlarmPlaying = false;
  }
}

// Visueller Alarm (roter Blitz + Popup-Puls)
function triggerVisualAlarm() {
  for (let i = 0; i < 3; i++) {
    setTimeout(() => {
      const flash = document.createElement('div');
      flash.style.cssText = `
        position: fixed; top: 0; left: 0; width: 100%; height: 100%;
        background: rgba(231, 76, 60, 0.65); z-index: 99999; pointer-events: none;
        animation: alarmFlash 280ms ease-in-out forwards;
      `;
      document.body.appendChild(flash);
      setTimeout(() => flash.remove(), 400);
    }, i * 420);
  }

  setTimeout(() => {
    const popup = document.getElementById('important-popup');
    if (popup) popup.style.animation = 'alarmPopupPulse 1.2s ease-in-out 3';
  }, 200);
}

// CSS-Animationen einmalig laden
function injectAlarmStyles() {
  if (document.getElementById('alarm-styles')) return;
  const style = document.createElement('style');
  style.id = 'alarm-styles';
  style.textContent = `
    @keyframes alarmFlash { 0% { opacity: 0.75; } 100% { opacity: 0; } }
    @keyframes alarmPopupPulse { 0%, 100% { box-shadow: 0 0 0 0 rgba(231,76,60,0.9); } 50% { box-shadow: 0 0 0 25px rgba(231,76,60,0); } }
  `;
  document.head.appendChild(style);
}

// Prüft, ob die Notification API im Browser verfügbar ist
function isNotificationSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

// Notification Permission
async function requestNotificationPermission() {
  if (!isNotificationSupported()) {
    console.warn('Dieser Browser unterstützt keine Desktop-Benachrichtigungen (Notification API nicht verfügbar).');
    return;
  }
  if (Notification.permission === 'granted') {
    appState.notificationPermission = 'granted';
    return;
  }
  if (!appState.userHasInteracted) return;

  try {
    const permission = await Notification.requestPermission();
    appState.notificationPermission = permission;
  } catch (err) {
    console.error("Notification-Permission Fehler:", err);
  }
}

// Wichtiges Popup
function showImportantPopup(item, itemType, categoryName) {
  const oldPopup = document.getElementById('important-popup');
  if (oldPopup) oldPopup.remove();

  const popup = document.createElement('div');
  popup.id = 'important-popup';
  popup.className = 'important-popup';

  const title = getNotificationTitle(item, itemType);
  const body = getNotificationBody(item, itemType);
  const icon = getNotificationIcon(item, itemType);

  popup.innerHTML = `
    <div class="popup-content">
      <div class="popup-header">
        <img src="${icon}" alt="" style="height:28px; margin-right:10px;">
        <strong>${escapeHtml(title)}</strong>
        <button class="popup-close">×</button>
      </div>
      <div class="popup-body">
        <strong>${escapeHtml(categoryName)}</strong><br>
        ${escapeHtml(body)}
      </div>
      <div class="popup-footer">
        <small>Automatisch schließen in <span id="popup-countdown">30</span> Sekunden</small>
      </div>
    </div>
  `;

  document.body.appendChild(popup);

  let timeLeft = 30;
  const countdownEl = popup.querySelector('#popup-countdown');

  const timer = setInterval(() => {
    timeLeft--;
    if (countdownEl) countdownEl.textContent = timeLeft;
    if (timeLeft <= 0) {
      clearInterval(timer);
      popup.remove();
    }
  }, 1000);

  popup.querySelector('.popup-close').addEventListener('click', () => {
    clearInterval(timer);
    popup.remove();
  });
}

// Wichtiger Alarm (Methoden aus den Warnparametern)
function triggerImportantAlert(item, itemType, categoryName) {
  const uniqueId = `${itemType}-${item.id || item.pubMillis || Date.now()}`;

  if (appState.notifiedIds.has(uniqueId)) return;
  appState.notifiedIds.add(uniqueId);

  const { methods } = appState.warningSettings;

  if (appState.userHasInteracted && !appState.isAlarmPlaying && (methods.sound || methods.visual)) {
    appState.isAlarmPlaying = true;
    if (methods.sound) playAttentionBeep(3);
    if (methods.visual) triggerVisualAlarm();
    // Der Alarm-Block wird auf der Web-Audio-Uhr vorplanen; das Flag wird erst
    // nach Ablauf der Ton-Sequenz zurückgesetzt (Puffer für den Nachhall).
    setTimeout(() => appState.isAlarmPlaying = false, beepSequenceDuration(3) * 1000 + 200);
  }

  if (methods.popup) showImportantPopup(item, itemType, categoryName);

  if (methods.desktop && isNotificationSupported() && appState.notificationPermission === 'granted') {
    try {
      new Notification(getNotificationTitle(item, itemType), {
        body: `${categoryName}\n${getNotificationBody(item, itemType)}`,
        icon: getNotificationIcon(item, itemType)
      });
    } catch (e) {
      console.warn("Desktop-Benachrichtigung fehlgeschlagen", e);
    }
  }
}

// Hilfsfunktionen
function getNotificationTitle(item, itemType) {
  if (itemType === 'alerts') return `${alertTypesTrans?.[item.type] || item.type} – ${item.street || ''}`;
  if (itemType === 'jams') return `Stau Level ${item.level} – ${item.street || ''}`;
  return "Wichtige Verkehrsstörung";
}

function getNotificationBody(item, itemType) {
  if (itemType === 'alerts') return item.city || '';
  if (itemType === 'jams') return `${item.length} m | ${item.speedKMH || '?'} km/h`;
  return '';
}

function getNotificationIcon(item, itemType) {
  if (itemType === 'alerts') {
    if (item.type === 'ACCIDENT') return '../assets/accident.png';
    if (item.type === 'ROAD_CLOSED') return '../assets/sperrung.png';
    return '../assets/hazard.png';
  }
  return '../assets/stau.png';
}

const TEST_ALARM_SECRET_STORAGE_KEY = 'verkehrTestAlarmSecret';

function isSendableTestAlarmSecret(secret) {
  if (!secret) return false;
  for (let index = 0; index < secret.length; index += 1) {
    const code = secret.charCodeAt(index);
    // fetch() accepts header values only as ISO-8859-1 and rejects CR, LF and NUL.
    if (code > 255 || code === 0 || code === 10 || code === 13) return false;
  }
  return true;
}

function readStoredTestAlarmSecret() {
  try {
    const stored = globalThis.localStorage?.getItem(TEST_ALARM_SECRET_STORAGE_KEY);
    const secret = typeof stored === 'string' ? stored.trim() : '';
    if (!secret) return '';
    if (!isSendableTestAlarmSecret(secret)) {
      clearStoredTestAlarmSecret();
      return '';
    }
    return secret;
  } catch {
    return '';
  }
}

function storeTestAlarmSecret(secret) {
  try {
    globalThis.localStorage?.setItem(TEST_ALARM_SECRET_STORAGE_KEY, secret);
  } catch {
    // Ohne localStorage bleibt der Schlüssel nur für diesen Aufruf erhalten.
  }
}

function clearStoredTestAlarmSecret() {
  try {
    globalThis.localStorage?.removeItem(TEST_ALARM_SECRET_STORAGE_KEY);
  } catch {
    // Ignorieren: der nächste Versuch fragt erneut.
  }
}

function resolveTestAlarmSecret() {
  const stored = readStoredTestAlarmSecret();
  if (stored) return stored;

  if (typeof globalThis.prompt !== 'function') return '';
  const entered = globalThis.prompt('Testalarm-Schlüssel aus der Server-Konfiguration:');
  const secret = typeof entered === 'string' ? entered.trim() : '';
  if (!secret) return '';
  if (!isSendableTestAlarmSecret(secret)) {
    console.warn('ntfy-Testalarm übersprungen: Schlüssel lässt sich nicht als Header senden');
    return '';
  }
  return secret;
}

// Testalarm
async function sendTestAlarmPush() {
  const secret = resolveTestAlarmSecret();
  if (!secret) {
    console.warn('ntfy-Testalarm übersprungen: kein Testalarm-Schlüssel');
    return;
  }

  try {
    const response = await fetch('test-alarm.php', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'X-Test-Alarm-Secret': secret,
      },
      cache: 'no-store',
    });
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (response.status === 403) {
      // Ein späterer Fehlversuch darf einen inzwischen gespeicherten anderen Schlüssel nicht löschen.
      if (readStoredTestAlarmSecret() === secret) {
        clearStoredTestAlarmSecret();
      }
    } else if (response.ok && data?.ok) {
      storeTestAlarmSecret(secret);
    }
    if (!response.ok || !data?.ok) {
      console.warn('ntfy-Testalarm fehlgeschlagen', response.status, data);
      return;
    }
    console.log('✅ ntfy-Testalarm gesendet');
  } catch (error) {
    console.warn('ntfy-Testalarm konnte nicht gesendet werden', error);
  }
}

let testAlarmInFlight = false;

async function triggerTestAlarm() {
  if (testAlarmInFlight) return;
  testAlarmInFlight = true;
  const testBtn = document.getElementById('test-alarm');
  if (testBtn) testBtn.disabled = true;

  try {
    console.log("🧪 Testalarm ausgelöst (3x Piep + visueller Alarm + ntfy)");

    const testItem = {
      type: "ACCIDENT",
      street: "Teststrecke A3",
      city: "Oberndorf",
      pubMillis: Date.now(),
      id: "test-" + Date.now()
    };

    appState.userHasInteracted = true;
    triggerImportantAlert(testItem, 'alerts', "🧪 TESTALARM – Feuerwehr Oberndorf");
    await sendTestAlarmPush();
  } finally {
    testAlarmInFlight = false;
    if (testBtn) testBtn.disabled = false;
  }
}

// View Toggle + fixer Zurück-Button
function toggleView() {
  appState.isMapExpanded = !appState.isMapExpanded;
  const body = document.body;
  const mapContainer = document.getElementById('map-container');

  if (appState.isMapExpanded) {
    mapContainer.classList.add('expanded');
    body.classList.add('map-expanded');
    showBackButton();
  } else {
    mapContainer.classList.remove('expanded');
    body.classList.remove('map-expanded');
    hideBackButton();
  }

  if (appState.map) {
    setTimeout(() => appState.map.invalidateSize(), 120);
  }
}

function showBackButton() {
  let backBtn = document.getElementById('back-to-list-btn');
  if (!backBtn) {
    backBtn = document.createElement('button');
    backBtn.id = 'back-to-list-btn';
    backBtn.innerHTML = '📋 Liste wiederherstellen';
    backBtn.addEventListener('click', toggleView);
    document.body.appendChild(backBtn);
  }
  backBtn.style.display = 'block';
}

function hideBackButton() {
  const backBtn = document.getElementById('back-to-list-btn');
  if (backBtn) backBtn.style.display = 'none';
}

// Warte auf Map
function waitForMap(callback, maxAttempts = 150) {
  let attempts = 0;
  const check = setInterval(() => {
    attempts++;
    if (window.leafletMap) {
      clearInterval(check);
      console.log("✅ Leaflet Map erkannt – starte Anwendung");
      appState.map = window.leafletMap;
      callback();
    } else if (attempts >= maxAttempts) {
      clearInterval(check);
      console.error("❌ Leaflet Map konnte nicht gefunden werden.");
      if (window.__areasConfigLoadError) {
        showAreasConfigError(
          window.__areasConfigLoadError?.message || 'areas-Konfiguration konnte nicht geladen werden'
        );
      }
    }
  }, 80);
}

// Neue Layer zuerst auf die Karte, danach die vorherigen entfernen.
// So bleibt die Karte zwischen Refreshes gefüllt; MarkerClusterGroup.addLayers
// läuft mit chunkedLoading:false vollständig synchron.
function swapLayerGroupContents(group, nextLayers) {
  // Remove old layers first to avoid momentary duplication that can cause visual flicker.
  const previousLayers = group.getLayers();

  if (previousLayers.length) {
    if (typeof group.removeLayers === 'function') {
      group.removeLayers(previousLayers);
    } else {
      previousLayers.forEach(layer => group.removeLayer(layer));
    }
  }

  if (!nextLayers.length) return;

  if (typeof group.addLayers === 'function') {
    group.addLayers(nextLayers);
  } else {
    nextLayers.forEach(layer => group.addLayer(layer));
  }
}

// ================================================
// Haupt-Fetch-Funktion mit aggressivem No-Cache
// ================================================
export async function refreshData() {
  if (appState.isLoading) {
    console.log("⏳ refreshData() bereits aktiv – übersprungen");
    return;
  }

  appState.isLoading = true;
  appState.hasAttemptedRefresh = true;
  updateRefreshStatus();

  const statusEl = document.getElementById('status');
  // Ladebanner nur bis zum ersten erfolgreichen Laden. Spätere Auto-, Manuell-,
  // Zoom- und Sichtbarkeits-Refreshes lassen Liste und Karte stehen;
  // der Statuspunkt neben dem Titel bleibt der dauerhaft sichtbare Refresh-Indikator.
  if (statusEl && !appState.hasCompletedInitialLoad) {
    statusEl.style.display = 'block';
    statusEl.className = 'loading';
    statusEl.textContent = 'Daten werden frisch vom Proxy geladen...';
  }

  try {
    console.log("🔄 Starte Fetch von proxy.php mit no-store...");

    // Use robust fetch helper with validation
    const data = await fetchJson(WAZE_URL, { 
      cache: 'no-store',                    // Browser-Cache komplett umgehen
      headers: { 
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0'
      }
    });

    if (statusEl) statusEl.style.display = 'none';
    document.getElementById('last-updated').textContent = 
      `Aktueller Stand: ${formatDateTime(Date.now())} Uhr`;

    // Kategorien zurücksetzen
    appState.categories.forEach(cat => {
      cat.items.alerts = [];
      cat.items.jams = [];
      cat.items.irregularities = [];
    });

    const alerts = Array.isArray(data?.alerts) ? data.alerts : [];
    const jams = Array.isArray(data?.jams) ? data.jams : [];

    console.log(`✅ Geladen → Alerts: ${alerts.length}, Jams: ${jams.length}`);

    const accidentMarkers = [];
    const otherAlertMarkers = [];

    alerts.forEach(alert => {
      if (!alert?.location?.x || !alert?.location?.y) return;

      if (assignToCategory(alert, 'alerts', appState.categories, appState.bigPolygonCoords)) {
        const icon = window.alertIcons?.[alert.type] ?? window.defaultAlertIcon;
        const marker = L.marker([alert.location.y, alert.location.x], { icon })
          .bindPopup(buildAlertContent(alert));

        alert._leafletLayer = marker;
        if (alert.type === 'ACCIDENT') {
          accidentMarkers.push(marker);
        } else {
          otherAlertMarkers.push(marker);
        }

        const category = appState.categories.find(c => c.items.alerts.includes(alert));
        if (category && shouldTriggerNotification(alert, 'alerts', category.name, appState.warningSettings)) {
          triggerImportantAlert(alert, 'alerts', category.name);
        }
      }
    });

    const jamPolylines = [];
    jams.forEach(jam => {
      if (!Array.isArray(jam?.line) || jam.line.length < 2) return;

      if (assignToCategory(jam, 'jams', appState.categories, appState.bigPolygonCoords)) {
        const latlngs = jam.line
          .filter(p => typeof p?.y === 'number' && typeof p?.x === 'number')
          .map(p => [p.y, p.x]);

        if (latlngs.length < 2) return;

        const polyline = L.polyline(latlngs, {
          color: getJamMapColor(jam.level),
          weight: 5,
          opacity: 0.85
        }).bindPopup(buildJamContent(jam));

        jam._leafletLayer = polyline;
        jamPolylines.push(polyline);

        const category = appState.categories.find(c => c.items.jams.includes(jam));
        if (category && shouldTriggerNotification(jam, 'jams', category.name, appState.warningSettings)) {
          triggerImportantAlert(jam, 'jams', category.name);
        }
      }
    });

    // Alle neuen Layer sind gebaut; Austausch in einem synchronen Durchlauf.
    swapLayerGroupContents(appState.accidentLayerGroup, accidentMarkers);
    if (accidentMarkers.length) {
      // Ensure accidents are on top (Marker nutzt setZIndexOffset, nicht bringToFront)
      accidentMarkers.forEach(m => {
        if (typeof m.setZIndexOffset === 'function') m.setZIndexOffset(1000);
      });
    }
    swapLayerGroupContents(appState.alertClusterGroup, otherAlertMarkers);
    swapLayerGroupContents(appState.jamLayerGroup, jamPolylines);

    renderUI(appState.categories);
    appState.hasCompletedInitialLoad = true;
    appState.lastRefreshOk = true;

  } catch (err) {
    console.error("❌ Daten-Ladefehler:", err);
    appState.lastRefreshOk = false;
    const statusEl = document.getElementById('status');
    if (statusEl) {
      statusEl.style.display = 'block';
      statusEl.className = 'error';
      statusEl.textContent = `Fehler beim Laden: ${err.message}`;
    }
  } finally {
    appState.isLoading = false;
    startCountdown();
    updateRefreshStatus();
  }
}

// ================================================
// Refresh-Scheduler (auf Basis absoluter Deadlines)
// ================================================
// Ein absoluter Deadline-Zeitstempel (Wand-Uhrzeit) wird gegenüber einem reinen
// Tick-Zähler bevorzugt: Ein Tick-Zähler verliert bei gedrosselten Timern in
// Hintergrund-Tabs Zeit (weniger als 1 Tick pro Sekunde), ein absoluter
// Deadline-Zeitstempel nicht. So wird das konfigurierte Intervall auch dann
// eingehalten, wenn der Browser Timer in Hintergrund-Tabs drosselt.

function getRemainingSeconds() {
  return Math.ceil(getRemainingMs(Date.now(), appState.refreshDeadline) / 1000);
}

function updateCountdownText(countdownEl) {
  if (countdownEl) {
    countdownEl.textContent = `Nächste Aktualisierung in ${getRemainingSeconds()} Sekunden`;
  }
}

function isBrowserOnline() {
  try {
    return globalThis.navigator?.onLine !== false;
  } catch {
    return true;
  }
}

function updateRefreshStatus() {
  const statusDot = document.getElementById('refresh-status');
  if (!statusDot) return;

  const state = resolveRefreshHealth({
    isLoading: appState.isLoading,
    hasAttemptedRefresh: appState.hasAttemptedRefresh,
    lastRefreshOk: appState.lastRefreshOk,
    now: Date.now(),
    refreshDeadline: appState.refreshDeadline,
    online: isBrowserOnline()
  });
  const label = refreshHealthLabel(state);

  statusDot.dataset.state = state;
  statusDot.title = label;
  const hiddenLabel = statusDot.querySelector('.visually-hidden');
  if (hiddenLabel) hiddenLabel.textContent = label;
}

function getEffectiveRefreshInterval() {
  let connection;
  try {
    connection = globalThis.navigator?.connection;
  } catch {
    connection = undefined;
  }
  return getAdaptiveRefreshInterval(refreshInterval, connection);
}

function startCountdown() {
  if (appState.countdownInterval) clearInterval(appState.countdownInterval);

  // Nächsten Refresh als absoluten Zeitstempel festlegen (nicht als Tick-Zähler).
  appState.refreshDeadline = computeRefreshDeadline(Date.now(), getEffectiveRefreshInterval());
  appState.countdown = getEffectiveRefreshInterval();
  const countdownEl = document.getElementById('countdown-timer');
  updateCountdownText(countdownEl);
  updateRefreshStatus();

  // Der 1-Sekunden-Timer dient nur der Anzeige; die Entscheidung, wann aktualisiert
  // wird, stammt aus dem absoluten Deadline. So bleibt der Trigger auch bei
  // drosselten Timern in Hintergrund-Tabs auf der richtigen Wand-Uhrzeit.
  appState.countdownInterval = setInterval(() => {
    if (getRemainingMs(Date.now(), appState.refreshDeadline) <= 0) {
      clearInterval(appState.countdownInterval);
      appState.countdownInterval = null;
      refreshData();
    } else {
      appState.countdown = getRemainingSeconds();
      updateCountdownText(countdownEl);
      updateRefreshStatus();
    }
  }, 1000);
}

// Wenn der Tab wieder sichtbar wird, sofort aktualisieren und den Scheduler neu
// synchronisieren, damit zurückkehrende Nutzer nie veraltete Daten sehen.
function setupVisibilityAwareRefresh() {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (appState.countdownInterval) {
      clearInterval(appState.countdownInterval);
      appState.countdownInterval = null;
    }
    refreshData();
  });
}

// Button-Setup
function setupToolsToggle() {
  const toggleBtn = document.getElementById('tools-toggle');
  const toolsPanel = document.getElementById('header-tools');
  if (!toggleBtn || !toolsPanel) return;

  toggleBtn.addEventListener('click', () => {
    const isOpen = !toolsPanel.hidden;
    toolsPanel.hidden = isOpen;
    toggleBtn.setAttribute('aria-expanded', String(!isOpen));
  });
}

function setupManualRefresh() {
  const btn = document.getElementById('manual-refresh');
  if (!btn) return;

  btn.addEventListener('click', async () => {
    if (appState.isLoading) return;
    btn.disabled = true;
    btn.classList.add('loading');
    btn.textContent = 'Lädt...';

    try {
      await refreshData();
    } finally {
      setTimeout(() => {
        btn.disabled = false;
        btn.classList.remove('loading');
        btn.textContent = '↻ Aktualisieren';
      }, 600);
    }
  });
}

function setupTestAlarmButton() {
  const testBtn = document.getElementById('test-alarm');
  if (testBtn) {
    testBtn.addEventListener('click', triggerTestAlarm);
    console.log("✅ Testalarm-Button erfolgreich registriert");
  }
}

function setupRefreshIntervalControl() {
  const select = document.getElementById('refresh-interval');
  if (!select) return;

  select.value = String(refreshInterval);
  select.addEventListener('change', () => {
    const selectedInterval = normalizeRefreshInterval(select.value);
    if (selectedInterval === null) return;

    refreshInterval = selectedInterval;
    saveConfiguredRefreshInterval(selectedInterval);
    startCountdown();
  });
}

function setupNetworkStatusRefresh() {
  window.addEventListener('offline', () => {
    appState.lastRefreshOk = false;
    updateRefreshStatus();
  });
  window.addEventListener('online', () => {
    updateRefreshStatus();
    refreshData();
  });
}

function setupConnectionAwareRefresh() {
  let connection;
  try {
    connection = globalThis.navigator?.connection;
  } catch {
    return;
  }

  if (!connection || typeof connection.addEventListener !== 'function') return;

  connection.addEventListener('change', () => {
    startCountdown();
  });
}

function showAreasConfigError(message) {
  const banner = document.getElementById('areas-config-error');
  if (banner) {
    banner.textContent = message;
    banner.hidden = false;
    return;
  }
  const list = document.getElementById('list-container');
  if (!list) return;
  const notice = document.createElement('p');
  notice.className = 'areas-config-error';
  notice.textContent = message;
  list.prepend(notice);
}

// Initialisierung
async function initApp() {
  if (window.__areasConfigLoadError) {
    const message = window.__areasConfigLoadError?.message || 'areas-Konfiguration konnte nicht geladen werden';
    showAreasConfigError(message);
    return;
  }

  try {
    await loadAreasConfig();
  } catch (error) {
    const message = error?.message || 'areas-Konfiguration konnte nicht geladen werden';
    console.error(message, error);
    showAreasConfigError(message);
    return;
  }

  appState.warningSettings = getWarningSettings();
  injectAlarmStyles();

  // Separate layer for accident markers (no clustering)
  appState.accidentLayerGroup = L.layerGroup();
  appState.alertClusterGroup = L.markerClusterGroup({
    chunkedLoading: false,
    showCoverageOnHover: false,
    maxClusterRadius: 45,
    spiderfyOnMaxZoom: true
  });

  appState.jamLayerGroup = L.layerGroup();
  appState.irregularityLayerGroup = L.layerGroup();

  // Add accident layer first so it appears on top
  appState.accidentLayerGroup.addTo(appState.map);
  appState.alertClusterGroup.addTo(appState.map);
  appState.jamLayerGroup.addTo(appState.map);
  appState.irregularityLayerGroup.addTo(appState.map);

  appState.bigPolygonCoords = parseWKT(getCoverageSettings().polygon);

  appState.categories = rawCategories.map(cat => {
    const wkt = String(cat?.wkt || '').trim();
    return {
      name: cat.name,
      coords: parseWKT(cat.wkt),
      geometryType: /^LINESTRING/i.test(wkt) ? 'line' : 'polygon',
      priority: normalizePriority(cat.priority),
      notifications: cat.notifications,
      items: { alerts: [], jams: [], irregularities: [] }
    };
  });

  console.log(`✅ App initialisiert mit ${appState.categories.length} Kategorien`);

  // User-Interaktion für Audio & Notifications
  document.addEventListener('click', () => {
    appState.userHasInteracted = true;
    requestNotificationPermission();
  }, { once: true });

  // Zoom-basierte Aktualisierung mit 2s Debounce (Grace-Periode)
  const onZoomEnd = () => {
    const currentZoom = appState.map.getZoom();
    if (appState.lastZoom !== null && currentZoom !== appState.lastZoom) {
      console.log(`🗺️ Zoom geändert (${appState.lastZoom} → ${currentZoom}) – lade Daten neu`);
      appState.lastZoom = currentZoom;
      refreshData();
    } else {
      appState.lastZoom = currentZoom;
    }
  };

  appState.map.on('zoomend', debounce(onZoomEnd, 2000));

  // Buttons registrieren
  document.getElementById('toggle-view')?.addEventListener('click', toggleView);

  updateRefreshStatus();
  refreshData();
  startCountdown();
  setupToolsToggle();
  setupManualRefresh();
  setupTestAlarmButton();
  setupRefreshIntervalControl();
  setupConnectionAwareRefresh();
  setupNetworkStatusRefresh();
  setupVisibilityAwareRefresh();
  initWarningSettingsUI({
    onChange: settings => {
      appState.warningSettings = settings;
    }
  });
  initWebPushSettingsUI();
}

// Start
export { refreshData as refreshTrafficData };
waitForMap(initApp);