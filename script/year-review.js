// One edition per calendar year. Keep this edition available after New Year's Eve.
(() => {
  const YEAR = 2026;
  const MIN_VOTES = 5;
  const PAGE_SIZE = 500;
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit',
  });
  const months = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
    'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  const plural = new Intl.PluralRules('ru');
  const format = new Intl.NumberFormat('ru', { maximumFractionDigits: 2 });
  const number = (value) => format.format(value);
  const words = (n, one, few, many) => ({ one, few }[plural.select(n)] || many);
  const films = (n) => words(n, 'фильм', 'фильма', 'фильмов');
  const games = (n) => words(n, 'игра', 'игры', 'игр');
  const votes = (n) => words(n, 'голос', 'голоса', 'голосов');
  const clean = (text) => String(text ?? '').trim().replace(/\s+/g, ' ');
  const score = (value) => {
    if (!clean(value)) return null;
    const n = Number(value);
    return n >= 0 && n <= 11 ? n : null;
  };

  // Only public fields. No voter identifiers or individual profile lookups.
  async function readRows(table, fields, today, signal) {
    const rows = [];
    let total;
    do {
      const offset = rows.length;
      let query = supabaseClient.from(table).select(fields, offset ? undefined : { count: 'exact' });
      if (table === 'ratings') {
        query = query.in('category', ['Movie', 'Games'])
          .gte('created_at', `${YEAR}-01-01T00:00:00+03:00`)
          .lt('created_at', `${YEAR + 1}-01-01T00:00:00+03:00`);
      } else {
        query = query.gte('date', `${YEAR}-01-01`).lte('date', today);
      }
      const { data, error, count } = await query.order('id', { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1).abortSignal(signal);
      if (error) throw error;
      if (!offset) total = count;
      if (!data.length && rows.length < total) throw new Error('Incomplete archive');
      for (const row of data) {
        if (rows.length && row.id <= rows.at(-1).id) throw new Error('Archive changed');
        rows.push(row);
      }
      if (!data.length) break;
    } while (total == null || rows.length < total);
    return rows;
  }

  async function readTrailers(today, signal) {
    const response = await fetch(window.Pupsik.apiUrl('/api/trailer-watchlist'), { signal });
    if (!response.ok) throw new Error('Trailer archive unavailable');
    const data = await response.json();
    if (data.setupRequired || !Array.isArray(data.items)) throw new Error('Invalid trailer archive');
    return data.items.filter((item) => {
      const time = Date.parse(item.watched_at);
      if (item.status !== 'watched' || !Number.isFinite(time)) return false;
      const date = day.format(time);
      return date.startsWith(YEAR + '-') && date <= today;
    });
  }

  async function loadArchive(signal) {
    const today = [day.format(new Date()), `${YEAR}-12-31`].sort()[0];
    const fields = 'id,title,year,date,poster,genres,order_by,order_type,rating_numeric';
    const [movies, played, ratings, trailers] = await Promise.all([
      readRows('movies', fields + ',kp_id,imdb_id,actors', today, signal),
      readRows('games', fields, today, signal),
      readRows('ratings', 'id,category,movie_id,rating', today, signal).catch(() => null),
      readTrailers(today, signal).catch(() => null),
    ]);
    return { movies, played, ratings, trailers };
  }

  function leaders(items, field) {
    const groups = new Map();
    for (const item of items) {
      const values = field === 'order_by' ? [item[field]] : String(item[field] || '').split(/[,;|]/);
      const seen = new Set();
      for (const raw of values) {
        const name = clean(raw);
        const key = name.toLowerCase();
        if (!key || key === 'null' || key === 'undefined' || seen.has(key)) continue;
        seen.add(key);
        const group = groups.get(key) || { name, count: 0, item };
        group.count++;
        if (item.pupsik > group.item.pupsik) group.item = item;
        groups.set(key, group);
      }
    }
    return [...groups.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ru'));
  }

  function summarize({ movies, played, ratings, trailers }) {
    const totals = new Map();
    for (const row of ratings || []) {
      const value = score(row.rating);
      if (value === null) continue;
      const key = row.category + ':' + row.movie_id;
      const entry = totals.get(key) || { sum: 0, count: 0 };
      entry.sum += value;
      entry.count++;
      totals.set(key, entry);
    }
    function enrich(item, category) {
      const ballot = totals.get(category + ':' + item.id);
      const local = category === 'Movie' ? getRatedMovieValue(item) : ratedGames[item.id];
      return { ...item, pupsik: score(item.rating_numeric), personal: score(local),
        count: ballot?.count || 0, audience: ballot ? ballot.sum / ballot.count : null };
    }
    const cinema = movies.map((item) => enrich(item, 'Movie'));
    const library = played.map((item) => enrich(item, 'Games'));
    const all = cinema.concat(library);
    const audienceTop = (items) => items.filter((item) => item.count >= MIN_VOTES)
      .sort((a, b) => b.audience - a.audience || b.count - a.count);
    const filmTop = audienceTop(cinema);
    const gameTop = audienceTop(library);
    const gap = (item) => Math.abs(item.audience - item.pupsik);
    const split = [filmTop, gameTop].map((top) =>
      top.filter((item) => item.pupsik !== null && gap(item) > 0)
        .sort((a, b) => gap(b) - gap(a))[0]).filter(Boolean);
    const histogram = months.map(() => 0);
    const days = new Set();
    for (const item of all) {
      days.add(item.date);
      histogram[Number(item.date.slice(5, 7)) - 1]++;
    }
    const peak = histogram.indexOf(Math.max(...histogram));
    const matches = [];
    for (const trailer of trailers || []) {
      if (!trailer.kinopoisk_id || score(trailer.streamer_rating) === null) continue;
      const film = cinema.find((item) => item.pupsik !== null &&
        String(item.kp_id) === String(trailer.kinopoisk_id) &&
        item.date >= day.format(Date.parse(trailer.watched_at)));
      if (film) matches.push({ ...film, preview: score(trailer.streamer_rating) });
    }
    return {
      cinema, library, filmTop, gameTop, split, matches, trailers, histogram, peak,
      days: days.size,
      ballots: ratings && all.reduce((n, item) => n + item.count, 0),
      favourites: all.filter((item) => item.pupsik !== null).sort((a, b) => b.pupsik - a.pupsik),
      personal: all.filter((item) => item.personal !== null).sort((a, b) => b.personal - a.personal),
      actors: leaders(cinema, 'actors'),
      people: leaders(all, 'order_by'), roulette: all.filter((item) => item.order_type === 'Рулетка').length,
      filmGenres: leaders(cinema, 'genres'), gameGenres: leaders(library, 'genres'),
    };
  }

  const button = document.getElementById('yearReviewButton');
  const dialog = document.getElementById('yearReview');
  if (!button || !dialog) return;
  const stage = dialog.querySelector('.review-stage');
  const back = dialog.querySelector('.review-back');
  const next = dialog.querySelector('.review-next');
  const progress = dialog.querySelector('.review-progress');
  const counter = dialog.querySelector('.review-index');
  let slides = [];
  let position = 0;
  let controller;
  let waiting = false;
  let failed = false;

  function node(tag, style, text) {
    const el = document.createElement(tag);
    if (style) el.className = 'review-' + style;
    if (text != null) el.textContent = text;
    return el;
  }

  function picture(src, style) {
    const img = node('img', style);
    img.alt = '';
    img.src = src;
    return img;
  }

  function poster(item) {
    const img = picture(window.Pupsik.posterUrl(item.poster) || 'images/placeholder-poster.webp', 'poster');
    img.onerror = () => {
      img.onerror = null;
      img.src = 'images/placeholder-poster.webp';
    };
    return img;
  }

  function scene(title, description, style = '') {
    const part = node('section', 'slide');
    if (style) part.classList.add('review-' + style);
    part.append(node('h2', 'headline', title));
    if (description) part.append(node('p', 'caption', description));
    return part;
  }

  function bookend(end = false) {
    const part = scene(end ? 'Спасибо, что были с нами!' : 'Итоги года', '', end ? 'finale' : 'cover');
    if (!end) part.append(node('strong', 'year', YEAR));
    part.append(picture(end ? 'images/header_mouse.webp' : 'images/header_mouse_NY.webp', 'mouse'));
    return part;
  }

  function overview(data) {
    const { cinema, library, ballots, trailers } = data;
    const summary = ballots === null ? 'Зрительские оценки пока недоступны.' :
      `${number(ballots)} ${votes(ballots)} за фильмы и игры этого года`;
    const part = scene('Год в цифрах', summary, 'overview');
    const strip = node('div', 'numbers');
    const counts = [[cinema.length, films(cinema.length)], [library.length, games(library.length)]];
    if (trailers) counts.push([trailers.length, words(trailers.length, 'трейлер', 'трейлера', 'трейлеров')]);
    for (const [count, label] of counts) {
      const group = node('div', 'metric');
      group.setAttribute('role', 'img');
      group.setAttribute('aria-label', `${count} ${label}`);
      const value = node('strong', 'number', number(count));
      value.dataset.count = count;
      group.append(value, node('span', '', label));
      strip.append(group);
    }
    part.append(strip);
    if (!trailers) part.append(node('p', 'note', 'Трейлеры пока недоступны.'));
    return part;
  }

  function calendar({ histogram, peak, days, cinema }) {
    const max = histogram[peak];
    const filmCount = cinema.filter((item) => Number(item.date.slice(5, 7)) === peak + 1).length;
    const part = scene(months[peak] + ' на первом месте',
      `${filmCount} ${films(filmCount)} и ${max - filmCount} ${games(max - filmCount)} за месяц`);
    const chart = node('div', 'chart');
    histogram.forEach((value, i) => {
      const bar = node('div', 'month');
      bar.classList.toggle('is-peak', value === max);
      bar.style.setProperty('--height', (value / max * 78) + '%');
      bar.style.setProperty('--i', i);
      bar.append(node('b', '', value), node('i'), node('span', '', months[i].slice(0, 3)));
      chart.append(bar);
    });
    part.append(chart, node('p', 'note', `${days} ${words(days, 'день', 'дня', 'дней')} с фильмами и пройденными играми`));
    return part;
  }

  function gallery(title, caption, items, badge, detail) {
    const part = scene(title, caption);
    const row = node('div', 'gallery');
    for (const item of items.slice(0, 3)) {
      const card = node('figure', 'card');
      const art = node('div', 'art');
      art.append(poster(item), node('span', 'badge', badge(item)));
      card.append(art, node('figcaption', '', item.title));
      if (detail) card.append(node('p', 'detail', detail(item)));
      row.append(card);
    }
    part.append(row);
    return part;
  }

  function comparison(title, caption, items, scores) {
    const part = scene(title, caption);
    const list = node('div', 'comparisons');
    for (const item of items.slice(0, 2)) {
      const row = node('div', 'compare');
      row.append(poster(item), node('h3', '', item.title));
      for (const [field, label] of scores) {
        const value = node('div', 'score');
        value.append(node('span', '', label), node('b', '', number(item[field])));
        row.append(value);
      }
      list.append(row);
    }
    part.append(list);
    return part;
  }

  function ranking(title, items, labels) {
    const group = node('div', 'ranking');
    group.append(node('h3', '', title));
    const list = node('ol');
    for (const item of items.slice(0, 3)) {
      const li = node('li');
      li.style.setProperty('--length', item.count / items[0].count * 100 + '%');
      li.append(node('span', '', labels?.get(item.name) || item.name), node('b', '', item.count));
      list.append(li);
    }
    group.append(list);
    return group;
  }

  function genres({ filmGenres, gameGenres }) {
    const part = scene('Любимые жанры', 'Что смотрели и во что играли чаще всего');
    const columns = node('div', 'columns');
    const labels = new Map([['Adventure', 'Приключения'], ['Action', 'Экшен'], ['Shooter', 'Шутер']]);
    for (const [title, items] of [['Кино', filmGenres], ['Игры', gameGenres]]) {
      if (!items.length) continue;
      columns.append(ranking(title, items, labels));
    }
    part.append(columns);
    return part;
  }

  function community({ people, roulette }) {
    const part = scene('Кто выбирал кино и игры',
      `${people.length} ${words(people.length, 'ник заказчика', 'ника заказчиков', 'ников заказчиков')} в архиве этого года`);
    part.append(ranking('Выполненные заказы', people));
    if (roulette) part.append(node('p', 'note', `Из рулетки в архив попало ${roulette} ${words(roulette, 'заказ', 'заказа', 'заказов')}`));
    return part;
  }

  function personalTop({ personal }) {
    const comparable = personal.filter((item) => item.pupsik !== null);
    const same = comparable.filter((item) => Math.abs(item.personal - item.pupsik) <= 1);
    const part = gallery('Твой выбор', 'По оценкам, сохранённым в этом браузере',
      personal, (item) => '★ ' + number(item.personal));
    const n = personal.length;
    const text = [`${n} ${words(n, 'оценка', 'оценки', 'оценок')}`];
    if (comparable.length) text.push(`В пределах балла от Pupsik — ${same.length} из ${comparable.length}`);
    part.append(node('p', 'note', text.join(' · ')));
    return part;
  }

  function makeSlides(data) {
    const result = [bookend, () => overview(data), () => calendar(data)];
    const threshold = `Минимум ${MIN_VOTES} голосов`;
    if (data.favourites.length) result.push(() => gallery('Выбор Pupsik',
      'Самые высокие оценки по 11-балльной шкале', data.favourites,
      (item) => '★ ' + number(item.pupsik)));
    for (const [title, items] of [['Кино глазами зрителей', data.filmTop], ['Игры глазами зрителей', data.gameTop]]) {
      if (items.length) result.push(() => gallery(title, threshold, items,
        (item) => '★ ' + number(item.audience), (item) => `${item.count} ${votes(item.count)}`));
    }
    if (data.split.length) result.push(() => comparison('Мнения разошлись',
      `Самая большая разница в оценках · от ${MIN_VOTES} голосов`, data.split,
      [['pupsik', 'Pupsik'], ['audience', 'Зрители']]));
    if (data.filmGenres.length || data.gameGenres.length) result.push(() => genres(data));
    if (data.actors.length) result.push(() => gallery('Знакомые лица',
      'Кто чаще всех появлялся в просмотренных фильмах',
      data.actors.slice(0, 3).map(({ name, count, item }) => ({ title: name, count, poster: item.poster, film: item.title })),
      (item) => `${item.count} ${films(item.count)}`, (item) => item.film));
    if (data.matches.length) result.push(() => comparison('От трейлера до фильма',
      'Как менялась оценка Pupsik после просмотра', data.matches,
      [['preview', 'Трейлер'], ['pupsik', 'Фильм']]));
    if (data.people.length) result.push(() => community(data));
    if (data.personal.length) result.push(() => personalTop(data));
    result.push(() => bookend(true));
    // Prepare each scene once and start loading the next set of posters before the turn.
    return result.map((render) => {
      let slide;
      return () => slide ??= render();
    });
  }

  function animateCounts(slide) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const counters = slide.querySelectorAll('[data-count]');
    if (!counters.length) return;
    const start = performance.now();
    function tick(now) {
      if (!slide.isConnected || !dialog.open) return;
      const time = Math.min(1, Math.max(0, (now - start) / 920));
      for (const counter of counters)
        counter.textContent = number(Math.round(Number(counter.dataset.count) * (1 - (1 - time) ** 3)));
      if (time < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  function updateProgress() {
    const total = slides.length;
    counter.textContent = total ? `${position + 1} / ${total}` : String(YEAR);
    progress.replaceChildren(...slides.map((_, index) => {
      const segment = node('i');
      if (index <= position) segment.className = 'is-lit';
      return segment;
    }));
    const hideBack = position === 0 && !waiting;
    // Transfer focus before hiding or disabling the focused navigation button.
    if (waiting) {
      back.hidden = false;
      if (document.activeElement === next) back.focus();
    }
    next.disabled = waiting;
    if (hideBack && document.activeElement === back) next.focus();
    back.hidden = hideBack;
    next.querySelector('span').textContent = failed ? 'Повторить' : waiting ? 'Загрузка…' :
      !position ? 'Смотреть' : position === total - 1 ? 'Сначала' : 'Далее';
  }

  function display(index, content) {
    const slide = content || slides[index]();
    dialog.dataset.direction = index < position ? 'back' : 'next';
    dialog.dataset.scene = slide.classList.contains('review-cover') ||
      slide.classList.contains('review-finale') ? 'celebration' : 'story';
    position = index;
    stage.replaceChildren(slide);
    stage.scrollTop = 0;
    updateProgress();
    animateCounts(slide);
    slides[index + 1]?.();
  }

  async function load() {
    controller?.abort();
    const request = new AbortController();
    controller = request;
    const timer = setTimeout(() => request.abort(), 18000);
    slides = [];
    failed = false;
    waiting = false;
    display(0, bookend());
    try {
      const archive = await loadArchive(request.signal);
      if (controller !== request) return;
      if (!archive.movies.length && !archive.played.length) throw new Error('Empty archive');
      slides = makeSlides(summarize(archive));
      if (waiting) {
        waiting = false;
        display(1);
        next.focus();
      } else updateProgress();
    } catch {
      if (controller !== request) return;
      failed = true;
      waiting = false;
      display(0, scene('Не удалось собрать итоги', 'Проверьте подключение и попробуйте ещё раз.'));
      next.focus();
    } finally {
      clearTimeout(timer);
    }
  }

  function move(step) {
    if (failed) {
      if (step > 0) void load();
    } else if (!slides.length) {
      waiting = step > 0;
      display(0, waiting ? scene('Собираем итоги…', 'Считаем голоса и выбираем лучшие моменты') : bookend());
    } else if (position + step >= 0 && position + step < slides.length) {
      display(position + step);
    }
  }

  button.addEventListener('click', () => {
    if (dialog.open) return;
    closeTopLeftActionsMenu();
    dialog.showModal();
    void load();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    controller?.abort();
    controller = null;
    slides = [];
    stage.replaceChildren();
    button.focus({ preventScroll: true });
  });
  dialog.querySelector('.review-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  next.addEventListener('click', () => {
    if (position && position === slides.length - 1) display(0);
    else move(1);
  });
  back.addEventListener('click', () => move(-1));
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') event.stopPropagation();
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      move(event.key === 'ArrowRight' ? 1 : -1);
    }
  });
  let start;
  stage.addEventListener('touchstart', (event) => {
    start = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  stage.addEventListener('touchend', (event) => {
    if (!start) return;
    const dx = event.changedTouches[0].clientX - start.clientX;
    const dy = event.changedTouches[0].clientY - start.clientY;
    start = null;
    if (Math.abs(dx) > Math.max(44, Math.abs(dy) * 1.5)) move(dx < 0 ? 1 : -1);
  }, { passive: true });
})();
