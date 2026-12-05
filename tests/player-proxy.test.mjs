import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

async function request(query, fetchImpl, method = 'GET') {
  const context = {
    require: () => ({}),
    module: { exports: {} },
    AbortSignal,
    console: { error() {} },
    fetch: fetchImpl,
  };
  vm.runInNewContext(read('../api/external.js'), context);
  const res = {
    headers: {},
    setHeader(key, value) {
      this.headers[key] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  await context.module.exports(
    { query: { provider: 'players', ...query }, method },
    res
  );
  return res;
}

test('player lookup uses a fixed upstream with a deadline and no forwarded credentials', async () => {
  const payload = {
    data: [
      {
        type: 'Alloha',
        translations: [
          { name: 'Дубляж', iframeUrl: 'https://player.test/film' },
        ],
      },
    ],
  };
  const res = await request(
    { kinopoisk: '435', url: 'http://127.0.0.1/private' },
    async (url, options) => {
      assert.equal(url, 'https://fbphdplay.top/api/players?kinopoisk=435');
      assert.equal(options.redirect, 'error');
      assert.ok(options.signal instanceof AbortSignal);
      assert.equal(options.headers, undefined);
      return Response.json(payload);
    }
  );
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, payload);
  assert.match(res.headers['Cache-Control'], /no-store/);
});

test('player proxy rejects invalid IDs and methods without upstream requests', async () => {
  for (const kinopoisk of [
    '',
    '0',
    '-1',
    '1&url=http://localhost',
    'https://host.test',
    ['435', '1'],
  ]) {
    const res = await request({ kinopoisk }, () =>
      assert.fail('Unexpected fetch')
    );
    assert.equal(res.statusCode, 400);
  }
  const res = await request(
    { kinopoisk: '435' },
    () => assert.fail('Unexpected fetch'),
    'POST'
  );
  assert.equal(res.statusCode, 405);
  assert.equal(res.headers.Allow, 'GET');
});

test('upstream failures, invalid JSON and deadlines produce controlled errors', async () => {
  for (const fetchImpl of [
    async () => new Response('Unavailable', { status: 503 }),
    async () => new Response('<html>Blocked</html>'),
    async () => {
      throw new TypeError('fetch failed');
    },
  ]) {
    const res = await request({ kinopoisk: '435' }, fetchImpl);
    assert.equal(res.statusCode, 502);
    assert.match(res.headers['Cache-Control'], /no-store/);
  }
  const res = await request({ kinopoisk: '435' }, async () => {
    throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
  });
  assert.equal(res.statusCode, 504);
});

for (const [file, start, end, expression] of [
  [
    'movies.js',
    'async function openOrderOnReyohoho(',
    'function copyOrderEditCommand(',
    'openOrderOnReyohoho({title: "Film"})',
  ],
  [
    'admin-player.js',
    'async function loadPlayerForMovie(',
    'function setupSearchEvents(',
    'loadPlayerForMovie({filmId: 435})',
  ],
]) {
  test(`${file} requests sources through the site API and ends loading on network failure`, async () => {
    const ids = {};
    const element = () => ({
      style: {},
      classList: { remove() {} },
      closest() {
        return null;
      },
      innerHTML: 'old options',
      onchange() {},
    });
    const calls = [];
    const context = vm.createContext({
      window: { Pupsik: { apiUrl: (path) => `https://site-api.test${path}` } },
      document: {
        getElementById: (id) => (ids[id] ||= element()),
        querySelector: () => null,
      },
      AbortSignal,
      console: { error() {} },
      alert() {},
      deriveKinopoiskIdFromOrder: () => 435,
      orderPlayerSession: 1,
      resetOrderPlayerSplash() {},
      showOrderPlayerSplash() {},
      buildOrderExternalPlayerUrl: () => 'https://external.test',
      getMovieTitle: () => 'Film',
      applyPlayerUrl() {},
      setPlayerLoading() {},
      setOrderPlayerLoading() {},
      fetch: async (url, options) => {
        calls.push(url);
        assert.ok(options.signal instanceof AbortSignal);
        throw new TypeError('Blocked');
      },
    });
    const source = read(`../script/${file}`);
    vm.runInContext(
      source.slice(source.indexOf(start), source.indexOf(end)),
      context
    );
    await vm.runInContext(expression, context);
    assert.deepEqual(calls, [
      'https://site-api.test/api/external?provider=players&kinopoisk=435',
    ]);
    const prefix = file === 'movies.js' ? 'order' : 'admin';
    for (const name of ['Source', 'Translation']) {
      assert.equal(ids[`${prefix}Player${name}Select`].innerHTML, '');
      assert.equal(ids[`${prefix}Player${name}Select`].disabled, true);
      assert.equal(ids[`${prefix}Player${name}Select`].onchange, null);
    }
    if (file === 'movies.js')
      assert.match(ids.orderPlayerSplashStatus.textContent, /Не удалось/);
  });
}
