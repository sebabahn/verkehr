// Tests für die HTML-Escaping-Logik, die alle user-provided Daten neutralisiert,
// bevor sie in den DOM eingefuegt werden (XSS-Schutz, siehe Issue #14).
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  escapeHtml,
  formatCategoryName,
  buildAlertContent,
  buildJamContent,
  buildIrregularityContent
} from '../../js/ui.js';

const XSS = '<img src=x onerror=alert(1)>';

// ================================================
// escapeHtml – Kern des Sanitizers
// ================================================
test('escapeHtml escappt die fünf HTML-spezifischen Zeichen', () => {
  assert.equal(escapeHtml('<'), '&lt;');
  assert.equal(escapeHtml('>'), '&gt;');
  assert.equal(escapeHtml('&'), '&amp;');
  assert.equal(escapeHtml('"'), '&quot;');
  assert.equal(escapeHtml("'"), '&#039;');
});

test('escapeHtml neutralisiert ein komplettes XSS-Payload', () => {
  const result = escapeHtml(XSS);
  // Kein rohes "<" oder ">" mehr, damit kein Tag durchrutscht
  assert.equal(result.includes('<'), false);
  assert.equal(result.includes('>'), false);
  assert.equal(result, '&lt;img src=x onerror=alert(1)&gt;');
});

test('escapeHtml kann nicht durch Anführungszeichen ausgebrochen werden', () => {
  // Ein Wert, der ein Attribut verlassen soll, wird unschaedlich gemacht
  const breakout = '" onmouseover="alert(1)';
  const result = escapeHtml(breakout);
  assert.equal(result.includes('"'), false);
  assert.equal(result, '&quot; onmouseover=&quot;alert(1)');
});

test('escapeHtml treats empty and falsy values as empty string', () => {
  assert.equal(escapeHtml(''), '');
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');
  assert.equal(escapeHtml(false), '');
  assert.equal(escapeHtml(0), '');
  assert.equal(escapeHtml(NaN), '');
});

test('escapeHtml konvertiert Zahlen und andere Werte in einen String', () => {
  assert.equal(escapeHtml(42), '42');
  assert.equal(escapeHtml(3.14), '3.14');
  assert.equal(escapeHtml(true), 'true');
});

test('escapeHtml escaped nicht mehrfach und verfaelscht keine existing entities', () => {
  // "&" wird zu "&amp;", damit ein spaeteres "&lt;" nicht als Entity zaehlt
  assert.equal(escapeHtml('&lt;'), '&amp;lt;');
  assert.equal(escapeHtml('&amp;'), '&amp;amp;');
});

// ================================================
// formatCategoryName – Used by header.innerHTML
// ================================================
test('formatCategoryName neutralisiert Sonderzeichen', () => {
  const result = formatCategoryName(XSS);
  assert.equal(result.includes('<img'), false);
  assert.equal(result, '&lt;img src=x onerror=alert(1)&gt;');
});

test('formatCategoryName handelelt leere und falsche Werte', () => {
  assert.equal(formatCategoryName(''), '');
  assert.equal(formatCategoryName(null), '');
  assert.equal(formatCategoryName(undefined), '');
});

test('formatCategoryName umschliesst den "Andere"-Namen mit statischem Markup', () => {
  const result = formatCategoryName('Andere');
  assert.equal(result.includes('<span'), true);
  assert.equal(result.includes('Andere'), true);
});

test('formatCategoryName ersetzt bekannte Straßennamen durch ein statisches Icon', () => {
  const result = formatCategoryName('A3 Union');
  // Das statische Icon-Markup wird eingefuegt, der Rest des Namens bleibt erhalten
  assert.equal(result.includes('<img src="./assets/AS.png"'), true);
  assert.equal(result.includes('A3 Union'), true);
});

// ================================================
// Content Builder – escapen user-provided Felder
// ================================================
test('buildAlertContent escappt Ort, Typ und Subtype', () => {
  const html = buildAlertContent({
    type: XSS,
    subtype: XSS,
    street: XSS,
    city: XSS,
    pubMillis: 0,
    confidence: XSS
  });
  // Kein rohes "<" mehr, damit kein injiziertes Element entsteht
  assert.equal(html.includes('<img src=x'), false);
  assert.equal(html.includes('&lt;img src=x onerror=alert(1)&gt;'), true);
});

test('buildJamContent escappt Ort', () => {
  const html = buildJamContent({
    level: 3,
    street: XSS,
    city: XSS,
    pubMillis: 0,
    length: 100,
    speedKMH: 50,
    delay: 60
  });
  assert.equal(html.includes('<img src=x'), false);
  assert.equal(html.includes(XSS), false);
});

test('buildIrregularityContent escappt Ort', () => {
  const html = buildIrregularityContent({
    type: XSS,
    street: XSS,
    city: XSS,
    updateDateMillis: 0,
    length: 100,
    speed: 50,
    delaySeconds: 60,
    driversCount: 2,
    alertsCount: 1
  });
  assert.equal(html.includes('<img src=x'), false);
  assert.equal(html.includes(XSS), false);
});
