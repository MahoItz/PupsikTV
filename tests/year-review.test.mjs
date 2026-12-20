import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(
  new URL('../script/year-review.js', import.meta.url),
  'utf8'
);

function setup(options = {}) {
  const context = vm.createContext({
    document: { getElementById: () => null },
    window: { Pupsik: { apiUrl: (url) => url } },
    ratedGames: {},
    getRatedMovieValue: () => undefined,
    ...options,
  });
  vm.runInContext(
    source.replace(
      '  const button =',
      '  globalThis.review = { summarize, readRows, readTrailers }; const button ='
    ),
    context
  );
  return context.review;
}

test('review separates film and game IDs and counts only valid archive votes', () => {
  const { summarize } = setup({
    getRatedMovieValue: (item) => (item.id === 1 ? 0 : undefined),
    ratedGames: { 1: 9 },
  });
  const film = {
    id: 1,
    date: '2026-01-01',
    order_by: ' Alex  T ',
    rating_numeric: 11,
    genres: 'драма, Драма',
    rating_count: 100,
  };
  const votes = (category, scores) =>
    scores.map((rating) => ({ movie_id: 1, category, rating }));
  const result = summarize({
    movies: [film, { id: 2, date: '2026-02-02', rating_numeric: null }],
    played: [{ ...film, order_by: 'alex t', rating_numeric: 0 }],
    ratings: [
      ...votes('Movie', [0, 10, 10, 10, 10, -1, 12, '', null]),
      ...votes('Games', [11, 11, 11, 11]),
      { movie_id: 99, category: 'Movie', rating: 8 },
    ],
    trailers: [],
  });
  assert.equal(result.ballots, 9);
  assert.equal(result.filmTop[0].audience, 8);
  assert.equal(result.gameTop.length, 0);
  assert.equal(result.split.length, 1);
  assert.equal(result.personal.length, 2);
  assert.equal(result.personal[0].personal, 9);
  assert.equal(result.personal[1].personal, 0);
  assert.equal(result.people.length, 1);
  assert.equal(result.people[0].count, 2);
  assert.equal(result.filmGenres[0].count, 1);
  assert.equal(result.peak, 0);
  assert.equal(result.days, 2);
  assert.equal(result.favourites.length, 2);
});

test('missing optional sources do not invent votes, trailers, or personal ratings', () => {
  const data = setup().summarize({
    movies: [{ id: 1, date: '2026-04-04' }],
    played: [],
    ratings: null,
    trailers: null,
  });
  assert.equal(data.ballots, null);
  assert.equal(data.personal.length, 0);
  assert.equal(data.matches.length, 0);
  assert.equal(data.days, 1);
});

test('trailers use Moscow dates and only match later archive entries by film ID', async () => {
  const trailer = {
    status: 'watched',
    kinopoisk_id: 9,
    streamer_rating: 0,
    watched_at: '2025-12-31T21:00:00Z',
  };
  const { readTrailers, summarize } = setup({
    fetch: async () => ({
      ok: true,
      json: async () => ({
        items: [
          trailer,
          { ...trailer, watched_at: '2025-12-31T20:59:59Z' },
          { ...trailer, watched_at: '2026-12-31T21:00:00Z' },
          { ...trailer, status: 'planned' },
          { ...trailer, watched_at: '2026-01-04T01:00:00Z' },
          { ...trailer, kinopoisk_id: 10 },
        ],
      }),
    }),
  });
  const trailers = await readTrailers('2026-12-31');
  assert.equal(trailers.length, 3);
  const data = summarize({
    movies: [{ id: 1, kp_id: '9', date: '2026-01-02', rating_numeric: 8 }],
    played: [],
    ratings: [],
    trailers,
  });
  assert.equal(data.matches.length, 1);
  assert.equal(data.matches[0].preview, 0);
});

test('year queries paginate through small responses and reject incomplete data', async () => {
  const filters = [];
  const rows = [{ id: 1 }, { id: 2 }];
  let offset;
  const query = {
    select() {
      return this;
    },
    order() {
      return this;
    },
    gte(...args) {
      filters.push(args);
      return this;
    },
    lte(...args) {
      filters.push(args);
      return this;
    },
    range(start) {
      offset = start;
      return this;
    },
    abortSignal() {
      return { data: rows.slice(offset, offset + 1), count: 2 };
    },
  };
  const { readRows } = setup({ supabaseClient: { from: () => query } });
  const load = () => readRows('movies', 'id', '2026-12-20');
  assert.equal((await load()).length, 2);
  assert.deepEqual(filters.slice(0, 2), [
    ['date', '2026-01-01'],
    ['date', '2026-12-20'],
  ]);
  rows[1].id = 1;
  await assert.rejects(load(), /Archive changed/);
  rows.pop();
  await assert.rejects(load(), /Incomplete archive/);
});
