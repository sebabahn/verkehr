import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  REFRESH_HEALTH,
  REFRESH_INTERVAL_DEFAULT,
  REFRESH_STALE_GRACE_MS,
  computeRefreshDeadline,
  getRemainingMs,
  refreshHealthLabel,
  resolveRefreshHealth
} from '../../js/refresh.js';

test('computeRefreshDeadline legt einen absoluten Zeitstempel für das Intervall fest', () => {
  const now = 1_000_000;
  assert.equal(computeRefreshDeadline(now, 30), now + 30_000);
  assert.equal(computeRefreshDeadline(now, 15), now + 15_000);
  assert.equal(computeRefreshDeadline(now, 300), now + 300_000);
});

test('computeRefreshDeadline fällt bei ungültigen Intervallen auf den Standard zurück', () => {
  const now = 5_000_000;
  for (const invalid of [0, -30, null, undefined, NaN, 'abc', {}, []]) {
    assert.equal(
      computeRefreshDeadline(now, invalid),
      now + REFRESH_INTERVAL_DEFAULT * 1000,
      `unerwarteter Fehler für ${JSON.stringify(invalid)}`
    );
  }
});

test('getRemainingMs liefert die Restzeit bis zum Deadline', () => {
  const deadline = 10_000;
  assert.equal(getRemainingMs(0, deadline), 10_000);
  assert.equal(getRemainingMs(4_000, deadline), 6_000);
  assert.equal(getRemainingMs(9_999, deadline), 1);
});

test('getRemainingMs wird bei abgelaufenem Deadline nicht negativ', () => {
  const deadline = 10_000;
  assert.equal(getRemainingMs(10_000, deadline), 0);
  assert.equal(getRemainingMs(15_000, deadline), 0);
  assert.equal(getRemainingMs(99_000, deadline), 0);
});

test('getRemainingMs ist robust gegen ungültige Eingaben', () => {
  assert.equal(getRemainingMs(0, null), 0);
  assert.equal(getRemainingMs(0, undefined), 0);
  assert.equal(getRemainingMs('abc', 10_000), 0);
  assert.equal(getRemainingMs(NaN, 10_000), 0);
});

test('ein später aufwachender Timer leitet die Restzeit aus dem absoluten Deadline ab (kein Tick-Zähler)', () => {
  // Kern des Fixes: die Restzeit wird aus der Wand-Uhrzeit berechnet, nicht durch
  // Zählen von Timer-Ticks. Selbst wenn der Timer viel später als erwartet aufwacht,
  // bleibt das Ergebnis korrekt (hier: bereits abgelaufen → sofortiger Refresh).
  const start = 0;
  const interval = 30;
  const deadline = computeRefreshDeadline(start, interval);

  // Ein gedrosselter Timer wacht erst 45 s später auf → Deadline ist über, Refresh ist sofort fällig.
  assert.equal(getRemainingMs(start + 45_000, deadline), 0);

  // Ein Tick-Zähler hätte hier 30 Ticks bis zum Auslösen gebraucht; ein absolutes
  // Deadline löst beim ersten Aufwachen nach dem Deadline aus.
  assert.equal(getRemainingMs(start + 29_000, deadline), 1_000);
});

test('main.js nutzt einen absoluten Deadline-Zeitstempel statt eines Tick-Zählers', async () => {
  const mainSource = await readFile(new URL('../../js/main.js', import.meta.url), 'utf8');

  // Der Scheduler muss den absoluten Deadline-Zeitstempel verwenden ...
  assert.match(mainSource, /refreshDeadline/);
  assert.match(mainSource, /computeRefreshDeadline\(/);
  assert.match(mainSource, /getRemainingMs\(/);

  // ... und nicht mehr per Tick decrementieren (der alte Tick-Zähler).
  assert.doesNotMatch(mainSource, /appState\.countdown--/);
  assert.doesNotMatch(mainSource, /appState\.countdown\s*-= /);
});

test('resolveRefreshHealth ist gelb während eines laufenden Abrufs', () => {
  assert.equal(resolveRefreshHealth({ isLoading: true, hasAttemptedRefresh: true, lastRefreshOk: true }), REFRESH_HEALTH.UPDATING);
  assert.equal(resolveRefreshHealth({ hasAttemptedRefresh: false }), REFRESH_HEALTH.UPDATING);
  assert.equal(refreshHealthLabel(REFRESH_HEALTH.UPDATING), 'Aktualisierung läuft');
});

test('resolveRefreshHealth ist grün nach erfolgreichem Refresh innerhalb des Zeitplans', () => {
  const now = 20_000;
  assert.equal(
    resolveRefreshHealth({
      isLoading: false,
      hasAttemptedRefresh: true,
      lastRefreshOk: true,
      now,
      refreshDeadline: now + 15_000,
      online: true
    }),
    REFRESH_HEALTH.OK
  );
  assert.equal(refreshHealthLabel(REFRESH_HEALTH.OK), 'Aktualisierung läuft plangerecht');
});

test('resolveRefreshHealth ist rot bei Fehler, Offline oder überfälligem Refresh', () => {
  const now = 50_000;
  assert.equal(
    resolveRefreshHealth({
      isLoading: false,
      hasAttemptedRefresh: true,
      lastRefreshOk: false,
      now,
      refreshDeadline: now + 10_000,
      online: true
    }),
    REFRESH_HEALTH.ERROR
  );
  assert.equal(
    resolveRefreshHealth({
      isLoading: false,
      hasAttemptedRefresh: true,
      lastRefreshOk: true,
      now,
      refreshDeadline: now + 10_000,
      online: false
    }),
    REFRESH_HEALTH.ERROR
  );
  assert.equal(
    resolveRefreshHealth({
      isLoading: false,
      hasAttemptedRefresh: true,
      lastRefreshOk: true,
      now,
      refreshDeadline: now - REFRESH_STALE_GRACE_MS - 1,
      online: true
    }),
    REFRESH_HEALTH.ERROR
  );
  assert.equal(refreshHealthLabel(REFRESH_HEALTH.ERROR), 'Automatische Aktualisierung funktioniert nicht');
});

test('main.js aktualisiert den sichtbaren Statuspunkt', async () => {
  const mainSource = await readFile(new URL('../../js/main.js', import.meta.url), 'utf8');
  assert.match(mainSource, /resolveRefreshHealth\(/);
  assert.match(mainSource, /updateRefreshStatus\(/);
  assert.match(mainSource, /id=\"refresh-status\"|getElementById\('refresh-status'\)/);
});

test('main.js reagiert auf visibilitychange mit sofortigem Refresh und Re-Sync', async () => {
  const mainSource = await readFile(new URL('../../js/main.js', import.meta.url), 'utf8');

  assert.match(mainSource, /visibilitychange/);
  assert.match(mainSource, /document\.visibilityState\s*!==\s*'visible'/);
  // Beim Zurückkehren in den Vordergrund muss sofort aktualisiert werden.
  assert.match(mainSource, /setupVisibilityAwareRefresh/);
});

test('main.js plant den Alarm auf der Web-Audio-Uhr statt auf einer setTimeout-Kette', async () => {
  const mainSource = await readFile(new URL('../../js/main.js', import.meta.url), 'utf8');

  // Der akustische Alarm wird auf der Audio-Uhr vorgplant, damit er auch in
  // Hintergrund-Tabs mit gedrosselten Main-Thread-Timern pünktlich läuft.
  assert.match(mainSource, /scheduleSingleBeep/);
  assert.match(mainSource, /audioContext\.currentTime|ctx\.currentTime/);
  assert.match(mainSource, /oscillator\.start\(audioTime\)/);
  assert.match(mainSource, /\.stop\(audioTime/);

  // Keine setTimeout-Kette mehr zwischen den einzelnen Tönen.
  assert.doesNotMatch(mainSource, /setTimeout\(playSingleBeep/);
});