// Shared seasonal collection, using the same admin session and player as the page.
window.PupsikHolidayMovies = {
  init({ openMovie }) {
    const byId = id => document.getElementById(`holidayMovies${id}`);
    const section = byId('');
    if (!section || section.dataset.initialized) return;
    section.dataset.initialized = 'true';
    const grid = byId('Grid');
    const status = byId('Status');
    const dialog = byId('Dialog');
    const input = byId('Search');
    const confirm = byId('Confirm');
    const dialogStatus = byId('DialogStatus');
    let items = [];
    let loaded = false;
    let loading = false;
    let expanded = false;
    let selected = null;
    let saving = false;
    let removed = null;
    let revision = 0;
    const deleting = new Set();

    const isSeason = () => document.documentElement.dataset.siteTheme === 'new-year';
    const contains = id => items.some(item => Number(item.kp_id) === Number(id));
    const titleOf = movie => movie.nameRu || movie.nameEn || movie.title || 'Без названия';
    const idOf = movie => Number(movie.filmId || movie.kinopoiskId || movie.kp_id);
    const posterOf = movie => movie.posterUrlPreview || movie.posterUrl || movie.poster || '';

    async function request(method = 'GET', movie) {
      const token = window.PupsikAdminSession.getToken();
      if (!token) throw new Error('Войдите как администратор на главной странице.');
      const suffix = method === 'DELETE' ? `?kp_id=${encodeURIComponent(movie.kp_id)}` : '';
      const response = await fetch(window.Pupsik.apiUrl(`/api/holiday-movies${suffix}`), {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}) },
        body: method === 'POST' ? JSON.stringify(movie) : undefined,
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      });
      const data = await response.json();
      if (!response.ok) {
        const error = new Error(response.status === 401 ? 'Сессия завершена. Войдите снова на главной странице.' : data.error || 'Не удалось обновить коллекцию. Попробуйте ещё раз.');
        error.status = response.status;
        throw error;
      }
      return data;
    }

    function imageFor(movie) {
      const image = document.createElement('img');
      image.alt = '';
      image.loading = 'lazy';
      image.src = window.Pupsik.posterUrl(posterOf(movie) || 'images/placeholder-poster.webp');
      image.addEventListener('error', () => { image.src = 'images/placeholder-poster.webp'; }, { once: true });
      return image;
    }

    function updateSelection() {
      byId('Selection').hidden = !selected;
      if (!selected) return;
      const exists = contains(idOf(selected));
      byId('SelectedTitle').textContent = titleOf(selected);
      byId('SelectedYear').textContent = selected.year || '';
      byId('SelectedPoster').src = window.Pupsik.posterUrl(posterOf(selected) || 'images/placeholder-poster.webp');
      confirm.disabled = saving || loading || !loaded || exists;
      confirm.textContent = saving ? 'Добавляем…' : exists ? 'В коллекции' : 'Добавить';
    }

    function render() {
      items.sort((a, b) => (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0) || Number(a.kp_id) - Number(b.kp_id));
      grid.replaceChildren();
      byId('Count').textContent = loaded ? String(items.length) : '';
      if (loaded) {
        status.textContent = items.length ? '' : 'Соберите фильмы для новогодних вечеров. Нажмите «+ Добавить фильм», чтобы начать.';
        status.hidden = items.length > 0;
      }
      for (const movie of expanded ? items : items.slice(0, 12)) {
        const card = document.createElement('article');
        card.className = 'holiday-movie';
        const play = document.createElement('button');
        play.type = 'button';
        play.className = 'holiday-movie__play';
        play.setAttribute('aria-label', `Смотреть: ${movie.title}`);
        const artwork = document.createElement('span');
        artwork.className = 'holiday-movie__artwork';
        const icon = document.createElement('span');
        icon.className = 'holiday-movie__play-icon';
        icon.textContent = '▶';
        icon.setAttribute('aria-hidden', 'true');
        artwork.append(imageFor(movie), icon);
        const title = document.createElement('strong');
        title.textContent = movie.title;
        const year = document.createElement('span');
        year.className = 'holiday-movie__year';
        year.textContent = movie.year || 'Год не указан';
        play.append(artwork, title, year);
        play.addEventListener('click', async () => {
          play.disabled = true;
          try {
            await openMovie({ filmId: movie.kp_id, nameRu: movie.title, year: movie.year, posterUrlPreview: movie.poster });
            document.querySelector('.admin-player-embed').scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
          } catch {
            status.hidden = false;
            status.textContent = 'Не удалось открыть фильм. Попробуйте ещё раз.';
          } finally { play.disabled = false; }
        });
        const menu = document.createElement('details');
        menu.className = 'holiday-movie__menu';
        const toggle = document.createElement('summary');
        toggle.textContent = '⋯';
        toggle.setAttribute('aria-label', `Действия: ${movie.title}`);
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = deleting.has(movie.kp_id) ? 'Удаляем…' : 'Убрать из коллекции';
        remove.disabled = deleting.has(movie.kp_id);
        remove.addEventListener('click', () => removeMovie(movie, remove));
        menu.append(toggle, remove);
        card.append(play, menu);
        grid.append(card);
      }
      const more = byId('More');
      more.hidden = items.length <= 12;
      more.textContent = expanded ? 'Свернуть коллекцию' : `Показать все (${items.length})`;
      updateSelection();
    }

    async function load() {
      if (loading) return;
      loading = true;
      const startedAt = revision;
      byId('Retry').hidden = true;
      status.hidden = false;
      status.textContent = 'Загружаем новогоднюю коллекцию…';
      section.setAttribute('aria-busy', 'true');
      updateSelection();
      try {
        const data = await request();
        // Do not overwrite a completed add/delete with an older list response.
        if (revision === startedAt) items = data.items;
        loaded = true;
        render();
      } catch (error) {
        status.hidden = false;
        status.textContent = error.message;
        byId('Retry').hidden = false;
        if (dialog.open) dialogStatus.textContent = error.message;
      } finally {
        loading = false;
        section.setAttribute('aria-busy', 'false');
        updateSelection();
      }
    }

    async function removeMovie(movie, button) {
      if (deleting.has(movie.kp_id)) return;
      deleting.add(movie.kp_id);
      button.disabled = true;
      button.textContent = 'Удаляем…';
      try {
        await request('DELETE', movie);
        revision++;
        items = items.filter(item => item.kp_id !== movie.kp_id);
        removed = movie;
        byId('UndoText').textContent = `«${movie.title}» убран из коллекции.`;
        byId('Undo').hidden = false;
        render();
        byId('UndoButton').focus({ preventScroll: true });
      } catch (error) {
        status.hidden = false;
        status.textContent = error.message;
        button.disabled = false;
        button.textContent = 'Убрать из коллекции';
      } finally { deleting.delete(movie.kp_id); }
    }

    const search = window.PupsikMediaSearch.create({
      input, button: byId('SearchButton'), container: byId('ResultsContainer'), list: byId('Results'),
      search: async query => {
        const response = await fetch(window.Pupsik.apiUrl(`/api/external?provider=kinopoisk&resource=search&keyword=${encodeURIComponent(query)}&page=1`), {
          headers: { Authorization: `Bearer ${window.PupsikAdminSession.getToken() || ''}` },
          signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) throw new Error('Не удалось найти фильмы. Повторите поиск.');
        const data = await response.json();
        return (data.films || []).filter(movie => idOf(movie) > 0).slice(0, 8);
      },
      onSelect(movie) { selected = movie; dialogStatus.textContent = ''; updateSelection(); },
      onReset() { selected = null; updateSelection(); dialogStatus.textContent = ''; },
    });

    byId('Add').addEventListener('click', () => {
      if (!isSeason()) return;
      selected = null;
      input.value = '';
      search.close();
      updateSelection();
      dialogStatus.textContent = '';
      dialog.showModal();
      input.focus();
      if (!loaded) void load();
    });
    byId('Close').addEventListener('click', () => dialog.close());
    // The shared autocomplete consumes Escape even when its results are closed.
    dialog.addEventListener('keydown', event => {
      if (event.key === 'Escape' && input.getAttribute('aria-expanded') !== 'true') {
        event.preventDefault();
        dialog.close();
      }
    }, true);
    dialog.addEventListener('close', () => search.close());
    dialog.addEventListener('click', event => { if (event.target === dialog) {
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
    } });
    byId('SelectedPoster').addEventListener('error', event => {
      if (!event.target.src.endsWith('/images/placeholder-poster.webp')) event.target.src = 'images/placeholder-poster.webp';
    });
    confirm.addEventListener('click', async () => {
      if (!selected || saving || loading || !loaded || contains(idOf(selected))) return;
      saving = true;
      const movie = { kp_id: idOf(selected), title: titleOf(selected), year: selected.year || null, poster: posterOf(selected) };
      updateSelection();
      dialogStatus.textContent = '';
      try {
        const data = await request('POST', movie);
        revision++;
        items = [data.item, ...items.filter(item => item.kp_id !== data.item.kp_id)];
        render();
        dialogStatus.textContent = `«${movie.title}» добавлен. Можно выбрать следующий фильм.`;
      } catch (error) {
        dialogStatus.textContent = error.message;
        if (error.status === 409) void load();
      } finally { saving = false; updateSelection(); }
    });
    byId('UndoButton').addEventListener('click', async event => {
      if (!removed) return;
      const movie = removed;
      const button = event.currentTarget;
      button.disabled = true;
      try {
        const data = await request('POST', { kp_id: movie.kp_id, title: movie.title, year: movie.year, poster: movie.poster });
        revision++;
        items = [data.item, ...items.filter(item => item.kp_id !== movie.kp_id)];
        if (removed === movie) { removed = null; byId('Undo').hidden = true; }
        render();
        byId('Add').focus({ preventScroll: true });
      } catch (error) {
        byId('UndoText').textContent = error.message;
        if (error.status === 409) { removed = null; byId('Undo').hidden = true; void load(); }
      } finally { button.disabled = false; }
    });
    byId('More').addEventListener('click', () => { expanded = !expanded; render(); });
    byId('Retry').addEventListener('click', () => void load());
    function syncTheme() {
      section.hidden = !isSeason();
      if (section.hidden && dialog.open) dialog.close();
      if (!section.hidden && !loaded) void load();
    }
    new MutationObserver(syncTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-site-theme'] });
    syncTheme();
  },
};
