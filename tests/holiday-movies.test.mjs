import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const auth = require('../lib/admin-session.js');
const previousSecret = process.env.ADMIN_SESSION_SECRET;
process.env.ADMIN_SESSION_SECRET = 'holiday-tests-only';
const token = auth.issueAdminToken().token;
const root = new URL('../', import.meta.url);
execFileSync(process.execPath, ['scripts/build-edge.mjs'], { cwd: root });
test.after(() => {
  if (previousSecret === undefined) delete process.env.ADMIN_SESSION_SECRET;
  else process.env.ADMIN_SESSION_SECRET = previousSecret;
});

function server(edge) {
  const rows = new Map();
  let reads = 0;
  const database = {
    from(table) {
      assert.equal(table, 'player_holiday_movies');
      reads++;
      let action = 'list';
      let movie;
      const result = () => {
        if (action === 'insert') {
          if (rows.has(movie.kp_id)) return { error: { code: '23505' } };
          const item = { ...movie, created_at: '2026-12-11T12:00:00Z' };
          rows.set(movie.kp_id, item);
          return { data: item };
        }
        return { data: [...rows.values()] };
      };
      const chain = {
        select() {
          return chain;
        },
        order() {
          return chain;
        },
        insert(value) {
          movie = value;
          action = 'insert';
          return chain;
        },
        delete() {
          action = 'delete';
          return chain;
        },
        eq(field, id) {
          assert.equal(field, 'kp_id');
          rows.delete(id);
          return chain;
        },
        single() {
          return Promise.resolve(result());
        },
        then(resolve) {
          return Promise.resolve(action === 'delete' ? {} : result()).then(
            resolve
          );
        },
      };
      return chain;
    },
  };
  let source = readFileSync(
    new URL(
      edge
        ? 'supabase/functions/pupsik-api/generated/api/holiday-movies.js'
        : 'api/holiday-movies.js',
      root
    ),
    'utf8'
  );
  const context = {
    module: { exports: {} },
    URL,
    console,
    require(path) {
      return path.includes('admin-session')
        ? auth
        : { createSupabaseServerClient: () => database };
    },
    ...auth,
    createSupabaseServerClient: () => database,
  };
  if (edge) {
    source = source
      .replace(/import\s+[\s\S]*?from\s+'[^']+';/g, '')
      .replace('export default handler;', 'module.exports = handler;');
    context.verifyAdminToken = async (value) => auth.verifyAdminToken(value);
  }
  vm.runInNewContext(source, context);
  return {
    rows,
    reads: () => reads,
    async call(method, body, authorization = `Bearer ${token}`, query = {}) {
      const res = {
        code: 200,
        headers: {},
        status(value) {
          this.code = value;
          return this;
        },
        setHeader(key, value) {
          this.headers[key] = value;
        },
        json(value) {
          this.body = JSON.parse(JSON.stringify(value));
          return this;
        },
      };
      await context.module.exports(
        { method, body, headers: { authorization }, query },
        res
      );
      return res;
    },
  };
}

for (const edge of [false, true]) {
  const runtime = edge ? 'generated asynchronous Edge runtime' : 'Node runtime';
  test(`${runtime}: all collection methods require a verified admin token`, async () => {
    const api = server(edge);
    for (const method of ['GET', 'POST', 'DELETE']) {
      for (const authorization of [
        '',
        'Bearer fake',
        `Bearer ${token}corrupt`,
      ]) {
        assert.equal((await api.call(method, {}, authorization)).code, 401);
      }
    }
    assert.equal(api.reads(), 0);
    const unsupported = await api.call('PATCH');
    assert.equal(unsupported.code, 405);
    assert.equal(unsupported.headers.Allow, 'GET, POST, DELETE');
  });

  test(`${runtime}: shared collection persists, prevents duplicates, deletes and restores`, async () => {
    const api = server(edge);
    const movie = {
      kp_id: 8124,
      title: 'Один дома',
      year: '1990',
      poster: 'https://example.com/poster.webp',
    };
    const created = await api.call('POST', JSON.stringify(movie));
    assert.equal(created.code, 201);
    assert.equal(created.body.item.year, 1990);
    assert.equal((await api.call('POST', movie)).code, 409);
    const list = await api.call('GET');
    assert.equal(list.body.items.length, 1);
    assert.equal(list.headers['Cache-Control'], 'no-store');
    assert.equal(
      (await api.call('DELETE', null, `Bearer ${token}`, { kp_id: '8124' }))
        .code,
      200
    );
    assert.equal((await api.call('GET')).body.items.length, 0);
    assert.equal((await api.call('POST', movie)).code, 201);
  });

  test(`${runtime}: malformed movie data and unsafe posters never reach the database`, async () => {
    const api = server(edge);
    const movie = { kp_id: 8124, title: 'Один дома', year: 1990 };
    for (const payload of [
      '{',
      null,
      [],
      { ...movie, kp_id: '8124oops' },
      { ...movie, kp_id: true },
      { ...movie, kp_id: 1.5 },
      { ...movie, title: ' ' },
      { ...movie, title: 'a'.repeat(301) },
      { ...movie, year: 'unknown' },
      { ...movie, year: 1000 },
      { ...movie, year: true },
      { ...movie, poster: 'javascript:alert(1)' },
      { ...movie, poster: 'data:image/svg+xml,test' },
      { ...movie, poster: 'https://user:password@example.com/poster' },
    ])
      assert.equal(
        (await api.call('POST', payload)).code,
        400,
        JSON.stringify(payload)
      );
    assert.equal(
      (await api.call('DELETE', null, `Bearer ${token}`, { kp_id: '1wrong' }))
        .code,
      400
    );
    assert.equal(api.reads(), 0);
  });
}
