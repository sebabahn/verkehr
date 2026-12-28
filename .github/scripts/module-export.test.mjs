// Test that refreshTrafficData is exported from js/main.js with DOM shims
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

// Setup minimal browser globals for the module import
const dom = new JSDOM(`<!DOCTYPE html><html><body></body></html>`, { url: 'https://example.test/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Node = dom.window.Node;
globalThis.Event = dom.window.Event;
globalThis.CustomEvent = dom.window.CustomEvent;
globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: dom.window.localStorage });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator });

// Resolve the module path relative to this test file
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const mainModulePath = path.resolve(__dirname, '../../js/main.js');

(async () => {
  const mod = await import(mainModulePath);
  assert.ok(typeof mod.refreshTrafficData === 'function', 'refreshTrafficData should be exported as a function');
})();
