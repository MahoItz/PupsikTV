import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(
  new URL('../script/roulette.js', import.meta.url),
  'utf8'
);
const wheelSource = source.slice(source.indexOf('function initFortuneWheel()'));
const storageKey = 'pupsiktv.roulette.v1';

// Exercise the real wheel controller. Rendering and sound are inert browser adapters.
function setup(
  storage = new Map(),
  { unavailableStorage = false, random = 0.1 } = {}
) {
  const frames = new Map();
  const winners = [];
  let frameId = 0;
  let now = 0;
  let randomCalls = 0;
  const element = () => ({
    value: '',
    textContent: '',
    innerHTML: '',
    disabled: false,
    style: { setProperty() {} },
    classList: { contains: () => false, toggle() {}, add() {}, remove() {} },
    listeners: new Map(),
    addEventListener(name, callback) {
      this.listeners.set(name, callback);
    },
    setAttribute() {},
    getAttribute() {
      return null;
    },
    focus() {},
    querySelector() {
      return null;
    },
    getBoundingClientRect: () => ({ width: 400, height: 400 }),
  });
  const nodes = Object.fromEntries(
    [
      'wheelCanvas',
      'status',
      'fortuneItemInput',
      'clearBtn',
      'resetBtn',
      'shuffleBtn',
      'spinDurationInput',
      'fortuneItemsCount',
    ].map((id) => [id, element()])
  );
  nodes.spinDurationInput.value = '1';
  const drawing = new Proxy(
    {
      measureText: (text) => ({ width: text.length * 5 }),
      createRadialGradient: () => ({ addColorStop() {} }),
    },
    {
      get: (target, key) => target[key] || (() => {}),
    }
  );
  nodes.wheelCanvas.getContext = () => drawing;
  const metadata = new Map();
  const sessionStorage = {
    getItem(key) {
      if (unavailableStorage) throw new Error('Storage disabled');
      return storage.get(key) ?? null;
    },
    setItem(key, value) {
      if (unavailableStorage) throw new Error('Storage disabled');
      storage.set(key, value);
    },
    removeItem(key) {
      if (unavailableStorage) throw new Error('Storage disabled');
      storage.delete(key);
    },
  };
  const context = vm.createContext({
    console,
    Math: Object.assign(Object.create(Math), {
      random: () => {
        randomCalls++;
        return random;
      },
    }),
    sessionStorage,
    document: {
      getElementById: (id) => nodes[id] || null,
      querySelector: () => null,
      addEventListener() {},
    },
    musicMenu: null,
    fortuneItemMetadata: metadata,
    fortuneParentGuideLoads: new Map(),
    fortuneTimingsLoads: new Map(),
    fortuneStudioLoads: new Map(),
    preloadFortuneStudioInfo: null,
    allMovies: [],
    parseFortuneLabel: (label) => ({ title: label }),
    findFortuneMovieMatch: () => null,
    normalizeFortuneText: (text) => String(text).trim().toLowerCase(),
    extractKinopoiskIdFromValue: () => null,
    setFortuneItemMetadata: (label, data) => metadata.set(label, data),
    showFortuneWinnerModal: (label) => winners.push(label),
    resetFortuneAutocomplete() {},
    escapeHtml: (text) => text,
    performance: { now: () => now },
    requestAnimationFrame: (callback) => {
      frames.set(++frameId, callback);
      return frameId;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
    setTimeout: () => 1,
    clearTimeout() {},
    addEventListener() {},
    Audio: class {
      load() {}
      cloneNode() {
        return this;
      }
      play() {
        return Promise.resolve();
      }
    },
  });
  context.window = context;
  vm.runInContext(wheelSource, context);
  const api = context.initFortuneWheel();
  assert.ok(api, 'wheel initializes');
  const click = (id) =>
    nodes[id].listeners.get('click')?.({ target: nodes[id] });
  return {
    api,
    nodes,
    winners,
    storage,
    randomCalls: () => randomCalls,
    click,
    count: () => Number(nodes.fortuneItemsCount.textContent),
    add: (...labels) => labels.forEach((label) => api.addItem(label)),
    finishSpin(elapsed = 20000) {
      now += elapsed;
      const callbacks = [...frames.values()];
      frames.clear();
      callbacks.forEach((callback) => callback(now));
    },
  };
}

test('duplicate labels do not gain extra slots and eliminated films cannot rejoin mid-game', () => {
  const game = setup();
  game.add('Alpha', 'Alpha', ' alpha ', 'Beta', 'Gamma');
  assert.equal(game.count(), 3);
  game.click('wheelCanvas');
  game.finishSpin();
  assert.equal(game.count(), 2);
  const eliminated = ['Alpha', 'Beta', 'Gamma'].find(
    (label) => !game.api.hasItem(label)
  );
  game.add(eliminated);
  assert.equal(game.count(), 2);
});

test('all edits and repeated spins are ignored during an active round', () => {
  const game = setup();
  game.add('Alpha', 'Beta', 'Gamma');
  game.click('wheelCanvas');
  for (const id of [
    'fortuneItemInput',
    'spinDurationInput',
    'resetBtn',
    'shuffleBtn',
    'clearBtn',
  ]) {
    assert.equal(game.nodes[id].disabled, true, id);
  }
  game.add('Delta');
  game.api.removeItem('Alpha');
  game.click('clearBtn');
  game.click('resetBtn');
  game.click('shuffleBtn');
  game.click('wheelCanvas');
  assert.equal(game.count(), 3);
  assert.equal(game.api.hasItem('Delta'), false);
  game.finishSpin();
  assert.equal(game.count(), 2);
  assert.equal(game.nodes.fortuneItemInput.disabled, false);
});

test('duplicate detection includes movie IDs and respects remake years after reload', () => {
  const game = setup();
  game.api.addItem('Дюна (2021)', { imdbId: 'tt1160419' });
  const restored = setup(game.storage);
  restored.api.addItem('Dune', { imdbId: 'tt1160419' });
  restored.add(
    'ДЮНА',
    'Дюна (1984)',
    'Бегущий по лезвию',
    'Бегущий по лезвию 2049'
  );
  assert.equal(restored.count(), 4);
  assert.equal(restored.api.hasItem('Dune'), false);
  assert.equal(restored.api.hasItem('ДЮНА'), false);
  assert.equal(restored.api.hasItem('Дюна (1984)'), true);
});

test('removal, shuffle and duration survive a refresh and only the draft is cleared', () => {
  const storage = new Map([['other', 'keep']]);
  const game = setup(storage);
  game.add('Alpha', 'Beta', 'Gamma', 'Delta');
  game.api.removeItem('Beta');
  game.click('shuffleBtn');
  game.nodes.spinDurationInput.listeners.get('input')({
    target: { value: '7' },
  });
  const saved = storage.get(storageKey);
  const restored = setup(storage);
  assert.equal(restored.nodes.spinDurationInput.value, '7');
  assert.equal(restored.api.hasItem('Beta'), false);
  assert.equal(restored.count(), 3);
  restored.click('wheelCanvas');
  assert.deepEqual(
    JSON.parse(storage.get(storageKey)).entries,
    JSON.parse(saved).entries
  );
  restored.finishSpin();
  restored.click('wheelCanvas');
  restored.finishSpin();
  assert.deepEqual([...storage], [['other', 'keep']]);
  assert.equal(setup(storage).count(), 0);
});

test('last remaining film wins once and reset starts a fresh draw', () => {
  const game = setup();
  game.add('Alpha', 'Beta');
  game.click('wheelCanvas');
  game.finishSpin();
  assert.equal(game.count(), 1);
  assert.equal(game.winners.length, 1);
  assert.equal(game.api.hasItem(game.winners[0]), true);
  assert.equal(game.storage.has(storageKey), false);
  game.click('wheelCanvas');
  game.finishSpin();
  assert.equal(game.winners.length, 1);
  assert.equal(game.count(), 1);
  game.click('resetBtn');
  assert.equal(game.count(), 2);
  game.click('wheelCanvas');
  game.finishSpin();
  assert.equal(game.winners.length, 2);
});

test('unfinished game survives refresh and manual clear removes its snapshot', () => {
  const storage = new Map();
  const first = setup(storage);
  first.add('Alpha', 'Beta', 'Gamma');
  first.click('wheelCanvas');
  first.finishSpin();
  assert.equal(storage.has(storageKey), true);
  const restored = setup(storage);
  assert.equal(restored.count(), 2);
  for (const label of ['Alpha', 'Beta', 'Gamma']) {
    assert.equal(restored.api.hasItem(label), first.api.hasItem(label));
  }
  restored.click('resetBtn');
  assert.equal(restored.count(), 3);
  restored.click('clearBtn');
  assert.equal(restored.count(), 0);
  assert.equal(storage.has(storageKey), false);
  assert.equal(setup(storage).count(), 0);
});

test('refresh during spin resumes the same elimination instead of drawing again', () => {
  const first = setup();
  first.add('Alpha', 'Beta', 'Gamma');
  first.click('wheelCanvas');
  const saved = new Map(first.storage);
  assert.equal(saved.has(storageKey), true);
  first.finishSpin();
  // A new draw would select index 2 instead of the original index 0.
  const restored = setup(saved, { random: 0.9 });
  restored.api.handleMenuOpen();
  restored.finishSpin();
  assert.equal(restored.count(), 2);
  assert.equal(
    restored.randomCalls(),
    0,
    'resuming must not draw another outcome'
  );
  for (const label of ['Alpha', 'Beta', 'Gamma']) {
    assert.equal(restored.api.hasItem(label), first.api.hasItem(label));
  }
});

test('elimination stays locked through the reveal and resumes after reload', () => {
  const first = setup();
  first.add('Alpha', 'Beta', 'Gamma');
  first.click('wheelCanvas');
  first.finishSpin(1800);
  assert.match(first.nodes.status.textContent, /Выбывает Alpha/);
  first.click('clearBtn');
  first.click('wheelCanvas');
  assert.equal(first.count(), 3);
  first.api.pauseSpin();
  const resumed = setup(first.storage, { random: 0.9 });
  resumed.api.handleMenuOpen();
  resumed.finishSpin(1100);
  assert.equal(resumed.count(), 3);
  assert.equal(resumed.nodes.clearBtn.disabled, true);
  resumed.finishSpin(650);
  assert.equal(resumed.count(), 2);
  assert.equal(resumed.api.hasItem('Alpha'), false);
  assert.equal(resumed.randomCalls(), 0);
  resumed.click('wheelCanvas');
  resumed.finishSpin(2450);
  assert.equal(resumed.winners.length, 0);
  assert.equal(resumed.storage.has(storageKey), true);
  resumed.finishSpin(1100);
  assert.deepEqual(resumed.winners, ['Beta']);
  assert.equal(resumed.storage.has(storageKey), false);
});

test('invalid snapshots and unavailable browser storage do not prevent playing', () => {
  for (const value of ['not json', '{}', '{"version":999,"items":["Alpha"]}']) {
    const game = setup(new Map([[storageKey, value]]));
    assert.equal(game.count(), 0);
    game.add('Alpha', 'Beta');
    assert.equal(game.count(), 2);
  }
  const game = setup(new Map(), { unavailableStorage: true });
  game.add('Alpha', 'Beta');
  game.click('wheelCanvas');
  game.finishSpin();
  assert.equal(game.winners.length, 1);
});

test('a sole participant cannot start an elimination game', () => {
  const game = setup();
  game.add('Alpha');
  game.click('wheelCanvas');
  game.finishSpin();
  assert.deepEqual(game.winners, []);
  assert.equal(game.count(), 1);
  game.click('clearBtn');
  assert.equal(game.count(), 0);
  assert.equal(game.storage.has(storageKey), false);
});

test('closing the panel pauses the round until the panel opens again', () => {
  const game = setup();
  game.add('Alpha', 'Beta', 'Gamma');
  game.click('wheelCanvas');
  game.finishSpin(400);
  game.api.pauseSpin();
  game.finishSpin();
  assert.equal(game.count(), 3);
  game.api.handleMenuOpen();
  game.finishSpin();
  assert.equal(game.count(), 2);
});
