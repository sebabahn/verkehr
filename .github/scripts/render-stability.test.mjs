// Issue #129: Refreshes sollen die Seite nicht flackern lassen.
// Die Liste behält Scrollposition und aufgeklappte Abschnitte, spätere
// Aktualisierungen zeigen das Ladebanner nicht erneut, und Cluster laden
// Marker synchron statt in Chunks.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';

const mainSource = await readFile(new URL('../../js/main.js', import.meta.url), 'utf8');

function installDom(html) {
  const dom = new JSDOM(html, { url: 'https://example.test/' });
  const { window } = dom;

  globalThis.window = window;
  globalThis.document = window.document;
  globalThis.HTMLElement = window.HTMLElement;
  globalThis.DocumentFragment = window.DocumentFragment;
  globalThis.Node = window.Node;
  globalThis.Event = window.Event;
  globalThis.CustomEvent = window.CustomEvent;
  globalThis.getComputedStyle = window.getComputedStyle.bind(window);
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: window.localStorage
  });
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: window.navigator
  });

  return dom;
}

function sampleCategories() {
  return [{
    name: 'Testbereich',
    items: {
      alerts: [
        { type: 'ACCIDENT', street: 'A3', city: 'Oberndorf' },
        { type: 'HAZARD', street: 'St 2312', city: 'Bischbrunn' }
      ],
      jams: [
        { level: 3, street: 'A3', city: 'Oberndorf', length: 400, delay: 120, speedKMH: 18 },
        { level: 5, street: 'A3', city: 'Oberndorf', length: 80, delay: 300, speedKMH: 0 }
      ],
      irregularities: [
        { type: 'CONSTRUCTION', street: 'Bischbrunn', city: 'Bischbrunn', length: 50, speed: 20, delaySeconds: 60 }
      ]
    }
  }];
}

function detailsBySection(container, section) {
  return container.querySelector(`details[data-category="Testbereich"][data-section="${section}"]`);
}

test('zweites renderUI behält Details-Zustand und Listen-Scroll', async () => {
  installDom(`<!DOCTYPE html><html><body>
    <div id="list-container">
      <div id="categories-container"></div>
    </div>
  </body></html>`);

  const { renderUI } = await import('../../js/ui.js');
  const categories = sampleCategories();
  const listContainer = document.getElementById('list-container');
  const container = document.getElementById('categories-container');

  renderUI(categories);

  const accidents = detailsBySection(container, 'Unfälle');
  const reports = detailsBySection(container, 'Meldungen');
  const jams = detailsBySection(container, 'Staus');
  const closures = detailsBySection(container, 'Sperrungen');
  const disturbances = detailsBySection(container, 'Verkehrsstörungen');
  const reportCards = container.querySelector('.category-reports');

  assert.equal(container.querySelectorAll('summary').length > 0, true);
  assert.doesNotMatch(container.textContent, /Meldungen \(/, 'die Zwischenüberschrift Meldungen entfällt');
  assert.match(reports?.querySelector('summary')?.textContent ?? '', /Testbereich/);
  assert.ok(reportCards?.textContent.includes('Bischbrunn'), 'die bisherigen Meldungsinhalte bleiben sichtbar');
  assert.ok(accidents?.open, 'Unfälle sind beim ersten Rendern geöffnet');
  assert.ok(reports?.open, 'der Bereich ist beim ersten Rendern für Meldungen geöffnet');
  assert.ok(jams?.open, 'Staus sind beim ersten Rendern geöffnet');
  assert.equal(closures?.open, false, 'Sperrungen sind beim ersten Rendern geschlossen');
  assert.equal(disturbances?.open, false, 'Verkehrsstörungen sind beim ersten Rendern geschlossen');

  reports.open = false;
  closures.open = true;
  listContainer.scrollTop = 180;

  renderUI(categories);

  const accidentsAfter = detailsBySection(container, 'Unfälle');
  const reportsAfter = detailsBySection(container, 'Meldungen');
  const jamsAfter = detailsBySection(container, 'Staus');
  const closuresAfter = detailsBySection(container, 'Sperrungen');
  const disturbancesAfter = detailsBySection(container, 'Verkehrsstörungen');

  assert.ok(accidentsAfter?.open, 'Unfälle bleiben nach dem zweiten Rendern geöffnet');
  assert.equal(reportsAfter?.open, false, 'zugeklappte Bereichsmeldungen bleiben geschlossen');
  assert.ok(jamsAfter?.open, 'Staus bleiben nach dem zweiten Rendern geöffnet');
  assert.equal(closuresAfter?.open, true, 'aufgeklappte Sperrungen bleiben offen');
  assert.equal(disturbancesAfter?.open, false, 'Verkehrsstörungen bleiben geschlossen');
  assert.equal(listContainer.scrollTop, 180, 'die Listen-Scrollposition bleibt erhalten');
});

test('Unfälle werden vor anderen Meldungen gerendert', async () => {
  installDom(`<!DOCTYPE html><html><body>
    <div id="categories-container"></div>
  </body></html>`);

  const { renderUI } = await import('../../js/ui.js');
  const category = {
    name: 'Testbereich',
    items: {
      alerts: [
        { type: 'ACCIDENT', street: 'A', city: 'C' },
        { type: 'JAM', street: 'B', city: 'D' }
      ],
      jams: [],
      irregularities: []
    }
  };

  renderUI([category]);

  const container = document.getElementById('categories-container');
  assert.ok(container, 'Container existiert');

  const accidentDetail = container.querySelector('details[data-section="Unfälle"]');
  const otherReport = container.querySelector('.category-reports .report-item');
  assert.ok(accidentDetail, 'Unfälle-Abschnitt gefunden');
  assert.ok(otherReport, 'weitere Meldung gefunden');

  const summary = accidentDetail.querySelector('summary');
  assert.ok(summary && summary.textContent.includes('Unfälle'), 'Unfälle-Abschnitt existiert');
  assert.ok(
    accidentDetail.compareDocumentPosition(otherReport) & window.Node.DOCUMENT_POSITION_FOLLOWING,
    'Unfälle werden vor anderen Meldungen gerendert'
  );
  assert.doesNotMatch(container.textContent, /Meldungen \(/, 'keine Zwischenüberschrift Meldungen');
});

// Issue #215: "Andere" soll standardmäßig eingeklappt sein
test('Andere-Bereich ist beim ersten Rendern eingeklappt', async () => {
  installDom(`<!DOCTYPE html><html><body>
    <div id="list-container">
      <div id="categories-container"></div>
    </div>
  </body></html>`);

  const { renderUI } = await import('../../js/ui.js');
  const categories = [
    {
      name: 'Andere',
      items: {
        alerts: [
          { type: 'HAZARD', street: 'L', city: 'M' }
        ],
        jams: [],
        irregularities: []
      }
    }
  ];

  renderUI(categories);

  const container = document.getElementById('categories-container');
  const andereDetails = container.querySelector('details[data-category="Andere"][data-section="Meldungen"]');

  assert.ok(andereDetails, 'Andere-Bereich gefunden');
  assert.equal(andereDetails.open, false, 'Andere-Bereich ist standardmäßig eingeklappt');
});

function createLayerGroup() {
  const layers = [];
  return {
    addTo() { return this; },
    addLayer(layer) { layers.push(layer); return this; },
    addLayers(nextLayers) { nextLayers.forEach(layer => layers.push(layer)); return this; },
    removeLayer(layer) {
      const index = layers.indexOf(layer);
      if (index >= 0) layers.splice(index, 1);
      return this;
    },
    removeLayers(nextLayers) { nextLayers.forEach(layer => this.removeLayer(layer)); return this; },
    clearLayers() { layers.length = 0; return this; },
    getLayers() { return [...layers]; }
  };
}

function createLeafletMock() {
  let clusterOptions = null;
  const L = {
    layerGroup: createLayerGroup,
    markerClusterGroup(options) {
      clusterOptions = options;
      return createLayerGroup();
    },
    marker() {
      const marker = {
        bindPopup() { return marker; },
        setZIndexOffset() { return marker; },
        getLatLng() { return { lat: 49.83, lng: 9.5 }; },
        openPopup() {}
      };
      return marker;
    },
    polyline() {
      const line = {
        bindPopup() { return line; },
        getBounds() { return {}; },
        openPopup() {}
      };
      return line;
    }
  };
  return {
    L,
    getClusterOptions: () => clusterOptions
  };
}

async function waitFor(predicate, timeoutMs = 3000) {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Zeitüberschreitung beim Warten auf den Refresh');
    }
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}

test('main.js zeigt #status beim ersten Laden, nicht bei späteren Refreshes', async () => {
  installDom(`<!DOCTYPE html><html><body>
    <div id="list-container">
      <span id="refresh-status" data-state="updating"><span class="visually-hidden">Aktualisierung läuft</span></span>
      <div id="last-updated">Lade Daten...</div>
      <div id="countdown-timer"></div>
      <div id="status" class="loading">Daten werden vom Proxy geladen...</div>
      <div id="categories-container"></div>
      <button id="manual-refresh">↻ Aktualisieren</button>
      <button id="test-alarm">Testalarm</button>
      <button id="toggle-view">Ansicht</button>
      <select id="refresh-interval"><option value="30" selected>30</option></select>
    </div>
    <div id="map-container"></div>
  </body></html>`);

  const { L, getClusterOptions } = createLeafletMock();
  window.L = L;
  window.leafletMap = {
    addLayer() { return this; },
    on() { return this; },
    getZoom() { return 12; }
  };

  const intervalIds = [];
  const originalSetInterval = globalThis.setInterval;
  globalThis.setInterval = (...args) => {
    const id = originalSetInterval(...args);
    intervalIds.push(id);
    return id;
  };

  let releaseFetch;
  let fetchGate = new Promise(resolve => { releaseFetch = resolve; });
  globalThis.fetch = async () => {
    await fetchGate;
    return {
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => ({ alerts: [], jams: [] })
    };
  };

  try {
    const { refreshTrafficData } = await import('../../js/main.js');

    const statusEl = document.getElementById('status');
    const lastUpdated = document.getElementById('last-updated');
    const refreshStatus = document.getElementById('refresh-status');

    await waitFor(() => statusEl.textContent.includes('Daten werden frisch vom Proxy geladen'));
    assert.equal(statusEl.style.display, 'block', 'erstes Laden zeigt das Statusbanner');
    assert.equal(statusEl.className, 'loading');
    assert.equal(refreshStatus.dataset.state, 'updating', 'während des ersten Ladens ist der Statuspunkt gelb');

    releaseFetch();
    await waitFor(() => String(lastUpdated.textContent).includes('Aktueller Stand'));
    assert.equal(statusEl.style.display, 'none', 'nach dem ersten erfolgreichen Laden ist das Banner ausgeblendet');
    assert.equal(refreshStatus.dataset.state, 'ok', 'nach erfolgreichem Laden ist der Statuspunkt grün');
    assert.equal(getClusterOptions()?.chunkedLoading, false, 'Cluster laden Marker synchron');

    fetchGate = new Promise(resolve => { releaseFetch = resolve; });
    const secondRefresh = refreshTrafficData();
    await new Promise(resolve => setTimeout(resolve, 40));
    assert.equal(statusEl.style.display, 'none', 'spätere Refreshes zeigen #status nicht erneut');
    assert.equal(refreshStatus.dataset.state, 'updating', 'während eines späteren Refreshs ist der Statuspunkt gelb');

    releaseFetch();
    await secondRefresh;
    assert.equal(statusEl.style.display, 'none', 'nach dem zweiten Refresh bleibt #status ausgeblendet');
    assert.equal(refreshStatus.dataset.state, 'ok', 'nach erfolgreichem späteren Refresh ist der Statuspunkt wieder grün');
    assert.match(String(lastUpdated.textContent), /Aktueller Stand/);
  } finally {
    intervalIds.forEach(id => clearInterval(id));
    globalThis.setInterval = originalSetInterval;
  }
});

test('Cluster-Setup verwendet kein chunkedLoading: true mehr', () => {
  assert.match(mainSource, /markerClusterGroup\(\{[\s\S]*chunkedLoading:\s*false/);
  assert.doesNotMatch(mainSource, /chunkedLoading:\s*true/);
});
