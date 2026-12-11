import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const core = readFileSync(
  new URL('../script/core.js', import.meta.url),
  'utf8'
);
const source = core.slice(
  core.indexOf('const POSTER_LOAD_TIMEOUT_MS'),
  core.indexOf('\nfunction renderEmptyState')
);

function setup() {
  const listeners = {};
  const timers = new Map();
  let id = 0;
  const requests = [];
  const img = {
    complete: false,
    naturalWidth: 0,
    isConnected: true,
    offsetParent: {},
    style: {},
    dataset: {},
    getClientRects: () => [{}],
    addEventListener: (event, handler) => {
      listeners[event] = handler;
    },
    getAttribute: () => img.src,
    get src() {
      return requests.at(-1);
    },
    set src(value) {
      requests.push(value);
    },
  };
  img.src = 'https://images.example/poster.webp';
  const context = vm.createContext({
    window: {},
    Date,
    console,
    setTimeout(callback) {
      timers.set(++id, callback);
      return id;
    },
    clearTimeout: (key) => timers.delete(key),
    requestAnimationFrame() {},
  });
  vm.runInContext(source, context);
  const placeholder = { style: { display: 'none' } };
  context.setupPosterLoading(img, { placeholder });
  return {
    img,
    placeholder,
    requests,
    listeners,
    timers,
    tick() {
      for (const [key, callback] of [...timers]) {
        timers.delete(key);
        callback();
      }
    },
  };
}

test('slow in-flight posters are not cancelled and restarted by the watchdog', () => {
  const ui = setup();
  ui.tick();
  ui.tick();
  ui.tick();
  assert.equal(ui.requests.length, 1);
  assert.equal(ui.placeholder.style.display, 'none');
  ui.img.complete = true;
  ui.img.naturalWidth = 440;
  ui.listeners.load();
  assert.equal(ui.img.style.display, '');
  assert.equal(ui.timers.size, 0);
});

test('removed posters do not start background retries', () => {
  const ui = setup();
  ui.img.isConnected = false;
  ui.listeners.error();
  ui.tick();
  assert.equal(ui.requests.length, 1);
  assert.equal(ui.timers.size, 0);
});

test('real failures retry twice, then show fallback; late success restores the poster', () => {
  const ui = setup();
  ui.img.complete = true;
  for (let attempt = 0; attempt < 3; attempt++) {
    ui.listeners.error();
    ui.tick();
  }
  assert.equal(ui.requests.length, 3);
  assert.equal(ui.placeholder.style.display, 'flex');
  ui.img.naturalWidth = 440;
  ui.listeners.load();
  assert.equal(ui.placeholder.style.display, 'none');
  assert.equal(ui.img.style.display, '');
  assert.equal(ui.timers.size, 0);
});
