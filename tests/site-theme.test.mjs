import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';

const read = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

function api({ theme = 'new-year', databaseError = null } = {}) {
  const writes = [];
  const queries = [];
  const require = createRequire(new URL('../api/admin.js', import.meta.url));
  const client = {
    from(table) {
      assert.equal(table, 'settings');
      return {
        select(fields) {
          queries.push(fields);
          return this;
        },
        order(field, options) {
          assert.equal(field, 'id');
          assert.equal(options.ascending, true);
          return this;
        },
        limit() {
          return this;
        },
        maybeSingle: async () => ({
          data: { site_theme: theme, secret: 'private' },
          error: databaseError,
        }),
        then: (resolve, reject) =>
          Promise.resolve({ data: [{ id: 10 }], error: null }).then(
            resolve,
            reject
          ),
        update(changes) {
          writes.push(JSON.parse(JSON.stringify(changes)));
          return { eq: async () => ({ error: null }) };
        },
      };
    },
  };
  const context = vm.createContext({
    module: { exports: {} },
    console: { error() {} },
    process,
    require(path) {
      if (path === '../lib/supabase-config.js')
        return { createSupabaseServerClient: () => client };
      if (path === '../lib/admin-session.js')
        return {
          extractBearerToken: require(path).extractBearerToken,
          verifyAdminToken: (token) => ({ valid: token === 'valid-admin' }),
        };
      return require(path);
    },
  });
  vm.runInContext(read('api/admin.js'), context);
  return {
    writes,
    queries,
    async request(action, method = 'GET', body, token) {
      const response = {
        headers: {},
        code: 200,
        setHeader(key, value) {
          this.headers[key] = value;
        },
        status(code) {
          this.code = code;
          return this;
        },
        json(value) {
          this.body = JSON.parse(JSON.stringify(value));
          return this;
        },
      };
      await context.module.exports(
        {
          method,
          query: { action },
          body,
          headers: token ? { authorization: `Bearer ${token}` } : {},
        },
        response
      );
      return response;
    },
  };
}

test('public theme reads only the canonical theme and never permits writes', async () => {
  const server = api();
  const response = await server.request('site-theme');
  assert.equal(response.code, 200);
  assert.deepEqual(response.body, { site_theme: 'new-year' });
  assert.equal(response.headers['Cache-Control'], 'no-store');
  assert.deepEqual(server.queries, ['site_theme']);
  for (const method of ['POST', 'PATCH', 'DELETE']) {
    assert.equal(
      (await server.request('site-theme', method, { site_theme: 'default' }))
        .code,
      405
    );
  }
  assert.deepEqual(server.writes, []);
});

test('theme writes require admin authentication and reject unknown values', async () => {
  const server = api();
  for (const token of [undefined, 'forged-token']) {
    assert.equal(
      (
        await server.request(
          'settings',
          'PATCH',
          { site_theme: 'new-year' },
          token
        )
      ).code,
      401
    );
  }
  for (const theme of ['unknown', null, 1, {}, ['new-year']]) {
    assert.equal(
      (
        await server.request(
          'settings',
          'PATCH',
          { site_theme: theme },
          'valid-admin'
        )
      ).code,
      400
    );
  }
  assert.deepEqual(server.writes, []);
  for (const site_theme of ['default', 'new-year']) {
    const response = await server.request(
      'settings',
      'PATCH',
      { site_theme, secret: 'ignored' },
      'valid-admin'
    );
    assert.equal(response.code, 200);
    assert.deepEqual(response.body.changes, { site_theme });
  }
  assert.deepEqual(server.writes, [
    { site_theme: 'default' },
    { site_theme: 'new-year' },
  ]);
});

test('public theme read failures remain errors instead of changing every visitor to default', async () => {
  const server = api({ databaseError: new Error('Unavailable') });
  assert.equal((await server.request('site-theme')).code, 500);
  assert.equal(
    (await api({ theme: 'future-theme' }).request('site-theme')).body
      .site_theme,
    'default'
  );
});

async function browser({
  theme = 'new-year',
  failSave = false,
  failLoad = false,
} = {}) {
  let requests = 0;
  const writes = [];
  const timers = [];
  const select = {
    value: '',
    disabled: false,
    add() {},
    addEventListener(name, fn) {
      this[name] = fn;
    },
  };
  const hint = { textContent: '' };
  const header = { src: '' };
  const document = {
    documentElement: { dataset: {} },
    getElementById: (id) => (id === 'siteThemeSelect' ? select : hint),
    querySelector: () => header,
    addEventListener() {},
  };
  const window = {
    Pupsik: { apiUrl: (path) => path },
    matchMedia: () => ({ matches: true, addEventListener() {} }),
    addEventListener() {},
  };
  vm.runInNewContext(read('script/site-theme.js'), {
    window,
    document,
    AbortSignal,
    Option: class {},
    console: { warn() {} },
    // Any attempt to use the old browser preference or add polling fails a test.
    localStorage: {
      getItem() {
        throw new Error('Must use server theme');
      },
    },
    setTimeout: (...args) => timers.push(args),
    setInterval: (...args) => timers.push(args),
    fetch: async () => {
      requests++;
      if (failLoad) throw new Error('Offline');
      return { ok: true, json: async () => ({ site_theme: theme }) };
    },
    persistSettingsPayload: async (value) => {
      if (failSave) throw new Error('Save failed');
      writes.push(JSON.parse(JSON.stringify(value)));
    },
  });
  await new Promise(setImmediate);
  return {
    window,
    document,
    select,
    hint,
    header,
    writes,
    timers,
    requests: () => requests,
  };
}

test('visitors load the shared theme once without polling or using a local preference', async () => {
  const visitor = await browser();
  assert.equal(visitor.document.documentElement.dataset.siteTheme, 'new-year');
  assert.equal(visitor.header.src, 'images/header_mouse_NY.webp');
  assert.equal(visitor.select.disabled, true);
  visitor.select.value = 'default';
  await visitor.select.change();
  assert.equal(visitor.select.value, 'new-year');
  assert.deepEqual(visitor.writes, []);
  assert.equal(visitor.requests(), 1);
  assert.deepEqual(visitor.timers, []);
});

test('only a confirmed admin save changes the theme; failed saves preserve the shared value', async () => {
  for (const failSave of [false, true]) {
    const admin = await browser({ failSave });
    admin.window.PupsikSiteTheme.setAdmin(true);
    assert.equal(admin.select.disabled, false);
    admin.select.value = 'default';
    const pending = admin.select.change();
    assert.equal(admin.select.disabled, true);
    await pending;
    assert.equal(
      admin.document.documentElement.dataset.siteTheme,
      failSave ? 'new-year' : 'default'
    );
    assert.equal(admin.select.value, failSave ? 'new-year' : 'default');
    assert.equal(admin.requests(), 1);
    admin.window.PupsikSiteTheme.setAdmin(false);
    assert.equal(admin.select.disabled, true);
  }
});

test('a load failure disables saving until the page is refreshed', async () => {
  const admin = await browser({ failLoad: true });
  admin.window.PupsikSiteTheme.setAdmin(true);
  assert.equal(admin.select.disabled, true);
  assert.equal(admin.document.documentElement.dataset.siteTheme, 'default');
  assert.equal(admin.requests(), 1);
  assert.deepEqual(admin.timers, []);
});
