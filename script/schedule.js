// Public schedule uses the same complete orders list as the catalog.
(() => {
  const button = document.getElementById('scheduleToggle');
  if (!button) return;

  const timezone = 'Europe/Moscow';
  const dayFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const dateFormatter = new Intl.DateTimeFormat('ru-RU', {
    timeZone: timezone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const timeFormatter = new Intl.DateTimeFormat('ru-RU', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const mobile = window.matchMedia('(max-width: 768px)');
  const panel = document.createElement('dialog');
  panel.id = 'movieSchedule';
  panel.className = 'movie-schedule';
  panel.setAttribute('aria-labelledby', 'movieScheduleTitle');
  panel.innerHTML = `<div class="movie-schedule__header">
    <h2 id="movieScheduleTitle" class="movie-schedule__title">Расписание фильмов</h2>
    <button type="button" class="movie-schedule__close" aria-label="Закрыть расписание">×</button>
    </div><div class="movie-schedule__body" tabindex="0" aria-label="Список фильмов" aria-live="polite"></div>`;
  document.body.appendChild(panel);
  const body = panel.querySelector('.movie-schedule__body');
  const closeButton = panel.querySelector('.movie-schedule__close');
  let status = 'idle';
  let pending = null;
  let previousOverflow;

  function getDay(date) {
    const parts = Object.fromEntries(
      dayFormatter.formatToParts(date).map(({ type, value }) => [type, value])
    );
    return `${parts.year}-${parts.month}-${parts.day}`;
  }

  function parsePlan(value) {
    if (typeof value !== 'string' || !value.trim()) return null;
    // The existing editor stores a date without a time as local midnight.
    const dateOnly = /^\d{4}-\d{2}-\d{2}(?:T00:00(?::00)?)?$/.test(value);
    const date = new Date(
      dateOnly ? `${value.slice(0, 10)}T00:00:00+03:00` : value
    );
    if (!Number.isFinite(date.getTime())) return null;
    if (dateOnly && getDay(date) !== value.slice(0, 10)) return null;
    return {
      date,
      day: dateOnly ? value.slice(0, 10) : getDay(date),
      dateOnly,
    };
  }

  function message(text, retry = false) {
    const hadFocus = body.contains(document.activeElement);
    const paragraph = document.createElement('p');
    paragraph.className = 'movie-schedule__message';
    paragraph.textContent = text;
    body.replaceChildren(paragraph);
    if (retry) {
      const retryButton = document.createElement('button');
      retryButton.type = 'button';
      retryButton.className = 'movie-schedule__retry';
      retryButton.textContent = 'Попробовать снова';
      retryButton.addEventListener('click', () => void load());
      body.appendChild(retryButton);
    }
    if (hadFocus) body.focus({ preventScroll: true });
  }

  function render() {
    if (!panel.open || status !== 'ready') return;
    const today = getDay(new Date());
    const tomorrow = getDay(new Date(Date.now() + 86400000));
    const groups = new Map();
    const items = watchlist
      .map((movie) => ({ movie, plan: parsePlan(movie.planDate) }))
      .filter(({ plan }) => plan !== null);
    items.sort((a, b) => a.plan.date.getTime() - b.plan.date.getTime());
    for (const item of items) {
      const key = item.plan.day;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }
    if (!items.length) {
      message('Пока что запланированных фильмов нет');
      return;
    }
    const fragment = document.createDocumentFragment();
    let index = 0;
    for (const [day, entries] of groups) {
      const section = document.createElement('section');
      const heading = document.createElement('h3');
      heading.id = `movieScheduleDay${index++}`;
      heading.className = 'movie-schedule__date';
      section.setAttribute('aria-labelledby', heading.id);
      const label = dateFormatter.format(entries[0].plan.date);
      heading.textContent =
        day === today
          ? `Сегодня · ${label}`
          : day === tomorrow
            ? `Завтра · ${label}`
            : label.charAt(0).toUpperCase() + label.slice(1);
      heading.classList.toggle('movie-schedule__date--today', day === today);
      const list = document.createElement('ul');
      list.className = 'movie-schedule__list';
      for (const { movie, plan } of entries) {
        const item = document.createElement('li');
        const row = document.createElement('button');
        row.type = 'button';
        row.dataset.orderId = movie.id;
        row.setAttribute('aria-haspopup', 'dialog');
        row.addEventListener('click', () => showDetails(movie.id));
        row.className = 'movie-schedule__film';
        const poster = document.createElement('img');
        const placeholder = window.Pupsik.assetUrl(
          'images/placeholder-poster.webp'
        );
        poster.className = 'movie-schedule__poster';
        poster.alt = '';
        poster.width = 52;
        poster.height = 78;
        poster.loading = 'lazy';
        poster.decoding = 'async';
        poster.onerror = () => {
          poster.onerror = null;
          poster.src = placeholder;
        };
        poster.src = window.Pupsik.posterUrl(movie.poster || placeholder);
        const content = document.createElement('span');
        content.className = 'movie-schedule__info';
        const time = document.createElement(!plan.dateOnly ? 'time' : 'span');
        time.className = 'movie-schedule__time';
        if (!plan.dateOnly) {
          time.dateTime = plan.date.toISOString();
          time.classList.add('movie-schedule__time--known');
          time.textContent = timeFormatter.format(plan.date);
        } else {
          time.textContent = 'Время уточняется';
        }
        const title = document.createElement('span');
        title.className = 'movie-schedule__name';
        title.textContent = movie.title || 'Без названия';
        content.append(title);
        const customer = movie.orderBy?.trim();
        if (customer && customer !== 'null') {
          const order = document.createElement('span');
          order.className = 'movie-schedule__order';
          order.textContent = `Заказал: ${customer}`;
          content.append(order);
        }
        content.append(time);
        row.append(poster, content);
        if (movie.watchSource) {
          const source = document.createElement('span');
          source.className = 'movie-schedule__source';
          const platform =
            movie.watchSource === 'stream' ? 'twitch' : movie.watchSource;
          if (platform === 'discord' || platform === 'twitch') {
            const icon = document.createElement('i');
            icon.className = `fab fa-${platform}`;
            icon.setAttribute('aria-hidden', 'true');
            source.append(icon, platform === 'discord' ? 'Discord' : 'Twitch');
            source.dataset.platform = platform;
          } else {
            source.textContent = platform;
          }
          row.append(source);
        }
        item.appendChild(row);
        list.appendChild(item);
      }
      section.append(heading, list);
      fragment.appendChild(section);
    }
    const scrollTop = body.scrollTop;
    body.replaceChildren(fragment);
    body.scrollTop = scrollTop;
  }

  function showDetails(id) {
    const details = document.getElementById('orderDetailsModal');
    const scrollTop = body.scrollTop;
    openOrderDetailsModal(id);
    if (details.style.display !== 'block') return;
    close();
    document.getElementById('orderDetailsTitle').focus({ preventScroll: true });
    details.addEventListener(
      'order-details-closed',
      () => {
        open();
        body.scrollTop = scrollTop;
        const row = body.querySelector(
          `[data-order-id="${CSS.escape(String(id))}"]`
        );
        row?.focus({ preventScroll: true });
      },
      { once: true }
    );
  }

  async function load() {
    if (pending) return pending;
    status = 'loading';
    body.setAttribute('aria-busy', 'true');
    message('Загружаем расписание…');
    pending = (async () => {
      try {
        if (!(await ensureCatalogLoaded('watchlist')))
          throw new Error('Schedule unavailable');
        status = 'ready';
        render();
      } catch {
        status = 'error';
        message('Не удалось загрузить расписание. Попробуйте ещё раз.', true);
      } finally {
        body.removeAttribute('aria-busy');
        pending = null;
      }
    })();
    return pending;
  }

  function position() {
    if (mobile.matches) {
      panel.style.removeProperty('top');
      panel.style.removeProperty('left');
      return;
    }
    const rect = button.getBoundingClientRect();
    panel.style.left = `${Math.max(16, Math.min(rect.left, window.innerWidth - panel.offsetWidth - 16))}px`;
    panel.style.top = `${Math.max(12, document.querySelector('.top-left-actions').getBoundingClientRect().bottom + 8)}px`;
  }

  function open() {
    button.setAttribute('aria-expanded', 'true');
    if (mobile.matches) {
      panel.showModal();
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    } else panel.show();
    position();
    closeButton.focus({ preventScroll: true });
    if (status === 'ready') render();
    else void load();
  }

  function close() {
    if (!panel.open) return;
    panel.close();
    button.setAttribute('aria-expanded', 'false');
    if (previousOverflow !== undefined) {
      document.body.style.overflow = previousOverflow;
      previousOverflow = undefined;
    }
    const menuHidden = button.closest('[hidden]');
    (menuHidden
      ? document.getElementById('topLeftActionsToggle')
      : button
    )?.focus({ preventScroll: true });
  }

  button.addEventListener('click', () => (panel.open ? close() : open()));
  closeButton.addEventListener('click', close);
  panel.addEventListener('cancel', (event) => {
    event.preventDefault();
    close();
  });
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab' || !mobile.matches) return;
    const focusable = [
      ...panel.querySelectorAll("button:not(:disabled), [tabindex='0']"),
    ];
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
  // Check before a click on the details close button restores the schedule.
  document.addEventListener(
    'click',
    (event) => {
      const path = event.composedPath();
      if (panel.open && !path.includes(panel) && !path.includes(button))
        close();
    },
    true
  );
  panel.addEventListener('click', (event) => {
    if (event.target !== panel) return;
    const rect = panel.getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      close();
  });
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape' && panel.open) {
        event.preventDefault();
        event.stopImmediatePropagation();
        close();
      }
    },
    true
  );
  window.addEventListener('resize', () => {
    if (panel.open) position();
  });
  window.addEventListener(
    'scroll',
    () => {
      if (panel.open && !mobile.matches) position();
    },
    { passive: true }
  );
  mobile.addEventListener('change', () => {
    if (panel.open) close();
  });
  window.addEventListener('movie-orders-change', render);
  if (new URLSearchParams(window.location.search).get('schedule') === '1') {
    document.addEventListener('DOMContentLoaded', open, { once: true });
  }
})();
