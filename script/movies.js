// Отображение фильмов
function getFilteredSortedMovies() {
  let result = allMovies.filter((movie) =>
    matchesSelectedOrderTypes(movie, "movies")
  );

  const normalizedQuery = normalizeSearchText(currentSearchQuery);

  if (normalizedQuery) {
    const queryDigits = normalizedQuery.replace(/\D+/g, "");
    const useYearSearch = shouldUseYearSearch(normalizedQuery, queryDigits);

    // Вес совпадения для каждого фильма
    const scored = result.map((movie) => {
      let score = 0;

      // Название
      score = Math.max(
        score,
        scoreMatch(normalizedQuery, movie.title),
        scoreMatch(
          normalizedQuery,
          movie.originalTitle || movie.original_title || ""
        )
      );

      // Жанры
      score = Math.max(
        score,
        scoreMatch(normalizedQuery, movie.genre || movie.genres || "") - 10
      );

      // Ник заказчика
      score = Math.max(
        score,
        scoreStrictIdentifierMatch(normalizedQuery, movie.orderBy || "") - 5
      );

      // Год
      const yearString = movie.year ? String(movie.year) : "";
      const normalizedYear = normalizeSearchText(yearString);
      if (
        (normalizedYear && normalizedYear.includes(normalizedQuery)) ||
        (useYearSearch && yearString.includes(queryDigits))
      ) {
        score += 5;
      }

      return { movie, searchScore: score };
    });

    result = scored
      .filter((item) => item.searchScore > 0)
      .sort((a, b) => b.searchScore - a.searchScore)
      .map((item) => item.movie);

    return result;
  }

  switch (currentSort) {
    case "title":
      result.sort((a, b) =>
        sortAscending
          ? a.title.localeCompare(b.title)
          : b.title.localeCompare(a.title)
      );
      break;
    case "year":
      result.sort((a, b) => (sortAscending ? a.year - b.year : b.year - a.year));
      break;
    case "rating":
      result.sort((a, b) =>
        sortAscending ? a.rating - b.rating : b.rating - a.rating
      );
      break;
    case "date":
    default:
      result.sort((a, b) => (sortAscending ? a.id - b.id : b.id - a.id));
      break;
  }

  return result;
}

const MOVIE_RENDER_KEY_DELIMITER = "\u001F";

const kpFallbackCache = new Map();
let kpFallbackRequestId = 0;
const KP_FALLBACK_POSTER_PLACEHOLDER =
  "images/placeholder-poster.webp";
const kpFallbackDetailsCache = new Map();
const kpFallbackStaffCache = new Map();
const kpFallbackOrderCache = new Map();

function buildKinopoiskSearchLink(query) {
  return `https://www.kinopoisk.ru/index.php?kp_query=${encodeURIComponent(
    query
  )}`;
}

function createKpFallbackCard(film) {
  const card = document.createElement("div");
  card.className = "kp-fallback-card";

  const poster = document.createElement("img");
  const title = film?.nameRu || film?.nameEn || "Без названия";
  poster.src =
    window.Pupsik.posterUrl(film?.posterUrlPreview || film?.posterUrl || KP_FALLBACK_POSTER_PLACEHOLDER);
  poster.alt = title;
  poster.loading = "lazy";
  poster.className = "kp-fallback-poster";
  poster.onerror = () => {
    poster.onerror = null;
    poster.src = KP_FALLBACK_POSTER_PLACEHOLDER;
  };

  const info = document.createElement("div");
  info.className = "kp-fallback-info";

  const nameEl = document.createElement("div");
  nameEl.className = "kp-fallback-title";
  nameEl.textContent = title;

  const meta = document.createElement("div");
  meta.className = "kp-fallback-meta";
  const year = film?.year ? String(film.year) : "";
  meta.textContent = year;

  const genres = document.createElement("div");
  genres.className = "kp-fallback-genres";
  genres.textContent = film?.genres?.map((g) => g.genre).join(", ") || "";

  const ratingRow = document.createElement("div");
  ratingRow.className = "kp-fallback-kp-rating";
  const kpImg = document.createElement("img");
  kpImg.src = "images/kinopoisk-icon-main.svg";
  kpImg.alt = "KP Rate";
  const ratingText = document.createElement("span");
  ratingText.textContent = film?.rating ? String(film.rating) : "-";
  ratingRow.append(kpImg, ratingText);

  info.append(nameEl, meta, genres, ratingRow);

  const link = document.createElement("a");
  link.className = "kp-fallback-open";
  link.textContent = "Открыть на КП";
  if (film?.filmId) {
    link.href = `https://www.kinopoisk.ru/film/${film.filmId}/`;
  } else {
    link.href = buildKinopoiskSearchLink(title);
  }
  link.target = "_blank";
  link.rel = "noopener noreferrer";

  const infoBtn = document.createElement("button");
  infoBtn.type = "button";
  infoBtn.className = "kp-fallback-info-btn";
  infoBtn.textContent = "Инфо";
  infoBtn.addEventListener("click", (event) => {
    event.preventDefault();
    openKpFallbackDetailsModal(film);
  });

  const actions = document.createElement("div");
  actions.className = "kp-fallback-actions";
  actions.append(infoBtn, link);

  card.append(poster, info, actions);
  return card;
}

function renderKpFallbackResults(listEl, results) {
  listEl.innerHTML = "";
  results
    .slice(0, 6)
    .forEach((film) => listEl.appendChild(createKpFallbackCard(film)));
}

async function loadKpFallbackResults(query, sectionEl) {
  if (!sectionEl) return;
  const listEl = sectionEl.querySelector(".kp-fallback-list");
  const statusEl = sectionEl.querySelector(".kp-fallback-status");
  const linkEl = sectionEl.querySelector(".kp-fallback-link");
  const normalizedQuery = query.trim();
  if (linkEl) linkEl.href = buildKinopoiskSearchLink(normalizedQuery);
  if (!listEl || !statusEl || !normalizedQuery) return;

  if (!KINOPOISK_API_KEY) {
    statusEl.textContent =
      "Чтобы показать результаты Кинопоиска, нужен API-ключ.";
    listEl.innerHTML = "";
    return;
  }

  const cached = kpFallbackCache.get(normalizedQuery);
  if (cached) {
    if (cached.length === 0) {
      statusEl.textContent = "На Кинопоиске тоже ничего не найдено.";
      listEl.innerHTML = "";
      return;
    }
    statusEl.textContent = `Найдено на Кинопоиске: ${cached.length}`;
    renderKpFallbackResults(listEl, cached);
    return;
  }

  const requestId = ++kpFallbackRequestId;
  statusEl.textContent = "Ищем на Кинопоиске...";
  listEl.innerHTML = "";

  try {
    const res = await fetch(
      `${KINOPOISK_SEARCH_URL}?keyword=${encodeURIComponent(
        normalizedQuery
      )}&page=1`,
      {
        headers: {
          "X-API-KEY": KINOPOISK_API_KEY,
          "Content-Type": "application/json",
        },
      }
    );
    if (!res.ok) {
      const handled = await handleKinopoiskErrorResponse(res);
      if (!handled) {
        statusEl.textContent = "Не удалось получить результаты Кинопоиска.";
      }
      return;
    }
    const data = await res.json();
    if (requestId !== kpFallbackRequestId) return;
    const results = data.films || [];
    kpFallbackCache.set(normalizedQuery, results);
    if (!results.length) {
      statusEl.textContent = "На Кинопоиске тоже ничего не найдено.";
      listEl.innerHTML = "";
      return;
    }
    const shown = Math.min(results.length, 6);
    statusEl.textContent = `Найдено на Кинопоиске: ${results.length}. Показано: ${shown}`;
    renderKpFallbackResults(listEl, results);
  } catch (err) {
    console.error("Kinopoisk fallback search error", err);
    if (requestId !== kpFallbackRequestId) return;
    statusEl.textContent = "Не удалось получить результаты Кинопоиска.";
  }
}

async function fetchKpFallbackDetails(filmId) {
  if (!filmId || !KINOPOISK_API_KEY) return null;
  if (kpFallbackDetailsCache.has(filmId)) {
    return kpFallbackDetailsCache.get(filmId);
  }
  try {
    const res = await fetch(`${KINOPOISK_FILM_URL}/${encodeURIComponent(filmId)}`, {
      headers: {
        "X-API-KEY": KINOPOISK_API_KEY,
        "Content-Type": "application/json",
      },
    });
    if (!res.ok) {
      await handleKinopoiskErrorResponse(res);
      return null;
    }
    const data = await res.json();
    kpFallbackDetailsCache.set(filmId, data || null);
    return data || null;
  } catch (err) {
    console.error("Kinopoisk details error", err);
    return null;
  }
}

async function fetchKpFallbackStaff(filmId) {
  if (!filmId || !KINOPOISK_API_KEY) return { actors: [], directors: [] };
  if (kpFallbackStaffCache.has(filmId)) {
    return kpFallbackStaffCache.get(filmId);
  }
  const staff = await fetchKPFilmStaff(filmId);
  kpFallbackStaffCache.set(filmId, staff);
  return staff;
}

function buildKpFallbackOrder(film, details, staff) {
  const title =
    details?.nameRu || film?.nameRu || details?.nameEn || film?.nameEn || "";
  const originalTitle =
    details?.nameOriginal || details?.nameEn || film?.nameEn || "";
  const poster =
    details?.posterUrlPreview ||
    details?.posterUrl ||
    film?.posterUrlPreview ||
    film?.posterUrl ||
    KP_FALLBACK_POSTER_PLACEHOLDER;
  const genres = details?.genres || film?.genres || [];
  const countries = details?.countries || [];
  const genreText = Array.isArray(genres)
    ? genres.map((g) => g.genre).filter(Boolean).join(", ")
    : "";
  const countryText = Array.isArray(countries)
    ? countries.map((c) => c.country).filter(Boolean).join(", ")
    : "";
  const kpRating =
    details?.ratingKinopoisk || details?.ratingImdb || film?.rating || "-";
  const length = details?.filmLength || "";
  const staffData = staff || { actors: [], directors: [] };
  const directorText = Array.isArray(staffData.directors)
    ? staffData.directors.join(", ")
    : "";

  return {
    id: film?.filmId ? `kp-${film.filmId}` : `kp-${Date.now()}`,
    __virtual: true,
    title: title || "Без названия",
    originalTitle: originalTitle || "",
    year: details?.year || film?.year || "",
    genres: genreText,
    length,
    kpRating,
    poster,
    description: details?.description || details?.shortDescription || "",
    country: countryText,
    director: directorText,
    actors: staffData.actors || [],
    kinopoiskId: film?.filmId || null,
    imdbId: details?.imdbId || null,
  };
}

async function openKpFallbackDetailsModal(film) {
  if (!film) return;
  const filmId = film?.filmId || null;
  if (filmId && kpFallbackOrderCache.has(filmId)) {
    const cachedOrder = kpFallbackOrderCache.get(filmId);
    if (typeof openOrderDetailsModalFromData === "function") {
      openOrderDetailsModalFromData(cachedOrder);
    }
    if (
      typeof fetchOrderParentGuideForOrder === "function" &&
      cachedOrder.kinopoiskId &&
      KINOPOISK_API_KEY &&
      !cachedOrder.parentGuideStatus
    ) {
      fetchOrderParentGuideForOrder(cachedOrder);
    }
    return;
  }
  let details = null;
  let staff = null;
  if (filmId && KINOPOISK_API_KEY) {
    [details, staff] = await Promise.all([
      fetchKpFallbackDetails(filmId),
      fetchKpFallbackStaff(filmId),
    ]);
  }

  const order = buildKpFallbackOrder(film, details, staff);
  if (filmId) {
    kpFallbackOrderCache.set(filmId, order);
  }

  if (typeof openOrderDetailsModalFromData === "function") {
    openOrderDetailsModalFromData(order);
  }

  if (
    typeof fetchOrderParentGuideForOrder === "function" &&
    order.kinopoiskId &&
    KINOPOISK_API_KEY
  ) {
    fetchOrderParentGuideForOrder(order);
  }
}

// Movie cards depend on the following fields plus admin/user rating flags:
// id, poster, title, originalTitle, genre, year, rating, kpRating, userRating,
// ratingCount, dateAdded, orderBy, orderType.
function normalizeRenderKeyValue(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    return Number.isFinite(value) ? value.toString(10) : "";
  }
  if (typeof value === "boolean") return value ? "1" : "0";
  return String(value);
}

function getMovieRenderKey(movie) {
  const ratedValue = getRatedMovieValue(movie) ?? "";
  const parts = [
    movie?.id,
    movie?.poster,
    movie?.title,
    movie?.originalTitle,
    movie?.genre,
    movie?.year,
    movie?.rating,
    movie?.kpRating,
    movie?.userRating,
    movie?.ratingCount,
    movie?.dateAdded,
    movie?.orderBy,
    movie?.orderType,
    ratedValue,
    hasRatedMovie(movie),
    isAdmin,
  ];
  return parts.map(normalizeRenderKeyValue).join(MOVIE_RENDER_KEY_DELIMITER);
}

function refreshMovieRateButtons(root = document) {
  const cards = root.querySelectorAll("#moviesGrid .movie-card[data-id]");
  cards.forEach((card) => {
    const button = card.querySelector(".movie-actions .btn-rate");
    if (!button) return;

    const movieId = Number(card.dataset.id);
    const movie = allMovies.find((item) => Number(item.id) === movieId) || movieId;
    const hasRating = hasRatedMovie(movie);

    button.disabled = false;
    button.textContent = hasRating ? "Изменить" : "Оценить";
    button.title = hasRating ? "Изменить свою оценку" : "Оценить";
    button.onclick = () => openUserRateModal(movieId);
  });
}

function renderMovies() {
  const grid = document.getElementById("moviesGrid");
  if (!grid) return;
  if (typeof moviesLoading !== "undefined" && moviesLoading) {
    return;
  }

  const normalizedQuery = normalizeSearchText(currentSearchQuery);
  const filtered = getFilteredSortedMovies();
  totalMovies = filtered.length;
  const countEl = document.getElementById("moviesCount");
  if (countEl) {
    countEl.textContent = totalMovies;
  }
  const start = (currentPage - 1) * moviesPerPage;
  movies = filtered.slice(start, start + moviesPerPage);

  if (movies.length === 0) {
    const emptyState = document.createElement("div");
    emptyState.className = "empty-state";
    emptyState.style.gridColumn = "1 / -1";

    const message = document.createElement("div");
    message.textContent = "Ничего не найдено";

    const image = document.createElement("img");
    image.src = "images/Sad_Winston.webp";
    image.alt = "Ничего не найдено";

    emptyState.append(message, image);

    if (normalizedQuery) {
      const kpSection = document.createElement("div");
      kpSection.className = "kp-fallback";
      kpSection.style.gridColumn = "1 / -1";

      const header = document.createElement("div");
      header.className = "kp-fallback-header";

      const title = document.createElement("div");
      title.className = "kp-fallback-heading";
      title.textContent = "Найдено на Кинопоиске";

      const status = document.createElement("div");
      status.className = "kp-fallback-status";

      header.append(title, status);

      const list = document.createElement("div");
      list.className = "kp-fallback-list";

      const link = document.createElement("a");
      link.className = "kp-fallback-link";
      link.textContent = "Открыть поиск Кинопоиска";
      link.target = "_blank";
      link.rel = "noopener noreferrer";

      kpSection.append(header, list, link);

      grid.replaceChildren(emptyState, kpSection);
      loadKpFallbackResults(normalizedQuery, kpSection);
    } else {
      grid.replaceChildren(emptyState);
    }
    movieCardElements = new Map();
    movieDataMap = new Map();
    hasRenderedMovies = false;
    renderPagination();
    return;
  }

  const newElements = new Map();
  const newData = new Map();
  const orderedCards = [];

  movies.forEach((movie) => {
    const dataKey = getMovieRenderKey(movie);
    let card = movieCardElements.get(movie.id);
    const prevData = movieDataMap.get(movie.id);
    if (!card || prevData !== dataKey) {
      if (card) card.remove();
      card = createMovieCard(movie, isAdmin, true, { clickable: true });
    }
    newElements.set(movie.id, card);
    newData.set(movie.id, dataKey);
    orderedCards.push(card);
  });

  if (!hasRenderedMovies) {
    grid.replaceChildren(...orderedCards);
    hasRenderedMovies = true;
  } else {
    orderedCards.forEach((card) => grid.appendChild(card));
    movieCardElements.forEach((card, id) => {
      if (!newElements.has(id)) card.remove();
    });
  }

  movieCardElements = newElements;
  movieDataMap = newData;
  refreshMovieRateButtons(grid);

  renderPagination();
}

function renderPagination() {
  const container = document.getElementById("pagination");
  if (!container) return;
  container.innerHTML = "";

  const totalPages = Math.ceil(totalMovies / moviesPerPage);
  if (totalPages <= 1) return;

  const addBtn = (label, page, opts = {}) => {
    const btn = document.createElement("button");
    btn.textContent = label;
    btn.className = opts.class || "page-btn";
    btn.disabled = opts.disabled || false;
    if (opts.active) btn.classList.add("active");
    if (page)
      btn.onclick = () => {
        currentPage = page;
        renderMovies();
      };
    container.appendChild(btn);
  };

  addBtn("«", currentPage - 1, { disabled: currentPage === 1 });

  addBtn("1", 1, { active: currentPage === 1 });

  let start = Math.max(2, currentPage - 1);
  let end = Math.min(totalPages - 1, currentPage + 1);

  if (start > 2) {
    const span = document.createElement("span");
    span.textContent = "...";
    span.className = "ellipsis";
    container.appendChild(span);
  }

  for (let i = start; i <= end; i++) {
    addBtn(String(i), i, { active: i === currentPage });
  }

  if (end < totalPages - 1) {
    const span = document.createElement("span");
    span.textContent = "...";
    span.className = "ellipsis";
    container.appendChild(span);
  }

  if (totalPages > 1) {
    addBtn(String(totalPages), totalPages, {
      active: currentPage === totalPages,
    });
  }

  addBtn("»", currentPage + 1, { disabled: currentPage === totalPages });
}

// Создание карточки фильма
function shouldIgnoreMovieCardClick(event) {
  if (!event) return false;
  return Boolean(
    event.target.closest(
      ".movie-actions, .rating-item, button, a, input, select, textarea, label"
    )
  );
}

function createMovieCard(
  movie,
  showActions = isAdmin,
  showRateButton = true,
  options = {}
) {
  const { showRatings = true, showDate = true, clickable = false } = options;
  const card = document.createElement("div");
  card.dataset.id = movie.id;
  let cardClass = "movie-card";
  // Avoid highlighting preview cards as "worst" before a movie is saved
  if (movie.rating === 0 && movie.id !== 0) cardClass += " rating-low";
  if (movie.rating === 11 && movie.id !== 0) cardClass += " rating-high";
  card.className = cardClass;
  if (clickable) {
    card.classList.add("movie-card--clickable");
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", `Открыть карточку фильма: ${movie.title}`);
    card.addEventListener("click", (event) => {
      if (shouldIgnoreMovieCardClick(event)) return;
      openMovieDetailsModal(movie.id);
    });
    card.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      if (shouldIgnoreMovieCardClick(event)) return;
      event.preventDefault();
      openMovieDetailsModal(movie.id);
    });
  }

  const poster = document.createElement("img");
  poster.src = window.Pupsik.posterUrl(movie.poster);
  poster.alt = movie.title;
  poster.className = "movie-poster";
  poster.loading = "lazy";
  const placeholder = document.createElement("div");
  placeholder.className = "movie-poster-placeholder";
  placeholder.style.display = "none";
  const placeholderText = document.createElement("span");
  placeholderText.textContent = "Нет постера";
  placeholder.appendChild(placeholderText);
  poster.onerror = () => {
    poster.onerror = null;
    poster.src = KP_FALLBACK_POSTER_PLACEHOLDER;
    poster.style.display = "";
    placeholder.style.display = "none";
  };

  const orderByText =
    movie.orderBy && movie.orderBy !== "null" ? movie.orderBy : "";
  const ribbonClass = ORDER_TYPE_CLASSES[movie.orderType];
  let ribbon;
  if (orderByText) {
    ribbon = document.createElement("div");
    ribbon.className = `order-badge ${ribbonClass}`;
    ribbon.textContent = orderByText;
  }

  const info = document.createElement("div");
  info.className = "movie-info";

  const header = document.createElement("div");
  header.className = "movie-header";
  const title = document.createElement("div");
  title.className = "movie-title";
  title.textContent = movie.title;
  header.appendChild(title);
  info.appendChild(header);

  const originalTitle = document.createElement("div");
  originalTitle.className = "movie-original-title";
  originalTitle.textContent = movie.originalTitle;
  info.appendChild(originalTitle);

  const genres = document.createElement("div");
  genres.className = "movie-genres";
  genres.textContent = movie.genre;
  info.appendChild(genres);

  const year = document.createElement("div");
  year.className = "movie-year";
  year.textContent = movie.year;
  info.appendChild(year);

  if (showRatings) {
    const rating = document.createElement("div");
    rating.className = "movie-rating";

    const ratingItem1 = document.createElement("div");
    ratingItem1.className = "rating-item";
    const icon1 = document.createElement("img");
    icon1.src = "images/Pupsik_TV_Icon.webp";
    icon1.alt = "Pupsik Rate";
    const span1 = document.createElement("span");
    span1.textContent = `${movie.rating}`;
    ratingItem1.appendChild(icon1);
    ratingItem1.appendChild(span1);
    ratingItem1.addEventListener("mouseenter", (e) => {
      if (!ratingTooltip) return;
      ratingTooltip.textContent = `Оценка Pupsik_ow`;
      ratingTooltip.style.display = "block";
      ratingTooltip.style.left = e.pageX + 10 + "px";
      ratingTooltip.style.top = e.pageY + 10 + "px";
    });
    ratingItem1.addEventListener("mousemove", (e) => {
      if (!ratingTooltip) return;
      ratingTooltip.style.left = e.pageX + 10 + "px";
      ratingTooltip.style.top = e.pageY + 10 + "px";
    });
    ratingItem1.addEventListener("mouseleave", () => {
      if (!ratingTooltip) return;
      ratingTooltip.style.display = "none";
    });
    rating.appendChild(ratingItem1);

    const ratingItem2 = document.createElement("div");
    ratingItem2.className = "rating-item kp-rating-item";
    const icon2 = document.createElement("img");
    icon2.src = "images/kinopoisk-icon-main.svg";
    icon2.alt = "KP Rate";
    const span2 = document.createElement("span");
    span2.textContent = movie.kpRating ?? "-";
    ratingItem2.appendChild(icon2);
    ratingItem2.appendChild(span2);
    ratingItem2.addEventListener("click", () =>
      openKinopoiskPageForRecord({ item: movie, table: "movies" })
    );
    ratingItem2.addEventListener("mouseenter", (e) => {
      if (!ratingTooltip) return;
      ratingTooltip.textContent = `Перейти на Кинопоиск`;
      ratingTooltip.style.display = "block";
      ratingTooltip.style.left = e.pageX + 10 + "px";
      ratingTooltip.style.top = e.pageY + 10 + "px";
    });
    ratingItem2.addEventListener("mousemove", (e) => {
      if (!ratingTooltip) return;
      ratingTooltip.style.left = e.pageX + 10 + "px";
      ratingTooltip.style.top = e.pageY + 10 + "px";
    });
    ratingItem2.addEventListener("mouseleave", () => {
      if (!ratingTooltip) return;
      ratingTooltip.style.display = "none";
    });
    rating.appendChild(ratingItem2);

    const ratingItem3 = document.createElement("div");
    ratingItem3.className = "rating-item rating-user";
    const icon3 = document.createElement("i");
    icon3.className = "fa-solid fa-star";
    const span3 = document.createElement("span");
    span3.textContent = movie.userRating ?? "-";
    ratingItem3.appendChild(icon3);
    ratingItem3.appendChild(span3);
    const votes = Math.round(movie.ratingCount ?? 0);
    ratingItem3.addEventListener("mouseenter", (e) => {
      if (!ratingTooltip) return;
      ratingTooltip.textContent = `Оценок: ${votes}`;
      ratingTooltip.style.display = "block";
      ratingTooltip.style.left = e.pageX + 10 + "px";
      ratingTooltip.style.top = e.pageY + 10 + "px";
    });
    ratingItem3.addEventListener("mousemove", (e) => {
      if (!ratingTooltip) return;
      ratingTooltip.style.left = e.pageX + 10 + "px";
      ratingTooltip.style.top = e.pageY + 10 + "px";
    });
    ratingItem3.addEventListener("mouseleave", () => {
      if (!ratingTooltip) return;
      ratingTooltip.style.display = "none";
    });
    rating.appendChild(ratingItem3);
    info.appendChild(rating);
  }

  const footer = document.createElement("div");
  footer.className = "movie-footer";
  if (showDate) {
    const dateDiv = document.createElement("div");
    dateDiv.className = "movie-date";
    dateDiv.textContent = `${formatDate(movie.dateAdded)}`;
    footer.appendChild(dateDiv);
  }

  const actions = document.createElement("div");
  actions.className = "movie-actions";

  if (showRateButton) {
    const rateBtn = document.createElement("button");
    rateBtn.className = "btn btn-rate btn-icon";
    rateBtn.textContent = "Оценить";
    if (hasRatedMovie(movie)) {
      rateBtn.disabled = true;
      rateBtn.title = "Вы уже оценили";
    } else {
      rateBtn.onclick = () => openUserRateModal(movie.id);
    }
    actions.appendChild(rateBtn);
  }

  if (showActions) {
    // Inline editing is handled inside the details modal now.
  }

  footer.appendChild(actions);

  info.appendChild(footer);

  card.appendChild(poster);
  if (ribbon) card.appendChild(ribbon);
  card.appendChild(placeholder);
  card.appendChild(info);

  return card;
}

// Отображение списка к просмотру
function deriveKinopoiskIdFromOrder(order) {
  if (!order) return null;

  if (typeof getKinopoiskIdFromMovie === "function") {
    const resolved = getKinopoiskIdFromMovie(order);
    if (resolved) return resolved;
  }
  if (typeof extractKinopoiskIdFromValue === "function") {
    const extracted = extractKinopoiskIdFromValue(order.kinopoiskId);
    if (extracted) return extracted;
  }
  return order.kinopoiskId || null;
}

const ORDER_PLAYER_DEFAULT_TYPE = "Alloha";
const ORDER_PLAYER_EXTERNAL_BASE_URL = "https://fbfree.site/film/";

function normalizeOrderPlayerProviders(payload) {
  if (!payload) return [];
  const data = payload.data ?? payload;
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.players)) return data.players;
  if (data && Array.isArray(data.items)) return data.items;
  return [];
}

function normalizeOrderPlayerTranslations(provider) {
  if (!provider) return [];
  const translations = provider.translations ?? [];
  if (Array.isArray(translations)) return translations;
  if (translations && Array.isArray(translations.items)) return translations.items;
  return [];
}

function pickDefaultOrderTranslation(translations) {
  if (!translations.length) return null;
  const preferred = translations.find((item) =>
    /рус|дуб|дублирован|russian/i.test(item?.name || "")
  );
  return preferred || translations[0];
}

function buildOrderExternalPlayerUrl(kpId) {
  return kpId ? `${ORDER_PLAYER_EXTERNAL_BASE_URL}${kpId}` : "#";
}

function setupOrderPlayerFullscreenHandling() {
  if (setupOrderPlayerFullscreenHandling.initialized) return;
  setupOrderPlayerFullscreenHandling.initialized = true;

  const applyFullscreenState = () => {
    const fsElement = document.fullscreenElement;
    const isOrderPlayer =
      fsElement &&
      (fsElement.id === "orderPlayerFrame" ||
        (typeof fsElement.closest === "function" &&
          fsElement.closest("#orderPlayerModal")));
    document.body.classList.toggle(
      "order-player-fullscreen",
      Boolean(isOrderPlayer)
    );
  };

  document.addEventListener("fullscreenchange", applyFullscreenState);
  applyFullscreenState();
}

function setOrderPlayerLoading(isLoading, message) {
  const loader = document.getElementById("orderPlayerLoader");
  if (!loader) return;
  if (typeof message === "string") {
    const textEl = loader.querySelector(".order-player-loader-text");
    if (textEl) textEl.textContent = message;
  }
  loader.classList.toggle("is-visible", Boolean(isLoading));
}

let orderPlayerSession = 0;

function resetOrderPlayerSplash() {
  orderPlayerSession += 1;
  const frame = document.getElementById("orderPlayerFrame");
  if (frame) { frame.onload = null; frame.src = "about:blank"; }
  setOrderPlayerLoading(false);
}

function showOrderPlayerSplash(order) {
  const splash = document.getElementById("orderPlayerSplash");
  const backdrop = document.getElementById("orderPlayerSplashBackdrop");
  const poster = document.getElementById("orderPlayerSplashPoster");
  const status = document.getElementById("orderPlayerSplashStatus");
  if (!splash || !backdrop || !poster || !status) return;
  const fallback = order.poster || KP_FALLBACK_POSTER_PLACEHOLDER;
  splash.hidden = false;
  splash.classList.add("is-poster");
  poster.hidden = false;
  poster.onerror = () => { poster.hidden = true; };
  backdrop.onerror = () => { backdrop.removeAttribute("src"); };
  backdrop.src = window.Pupsik.posterUrl(fallback);
  poster.src = window.Pupsik.posterUrl(fallback);
  status.textContent = "Подготовка плеера…";
}

function applyOrderPlayerUrl(url) {
  const frame = document.getElementById("orderPlayerFrame");
  const splash = document.getElementById("orderPlayerSplash");
  const status = document.getElementById("orderPlayerSplashStatus");
  if (splash) splash.hidden = false;
  if (status) status.textContent = url ? "Загрузка плеера…" : "Плеер пока недоступен";
  setOrderPlayerLoading(false);
  if (!frame) return;
  frame.hidden = false;
  const session = orderPlayerSession;
  frame.onload = () => {
    if (session !== orderPlayerSession || !url) return;
    if (splash) splash.hidden = true;
    setOrderPlayerLoading(false);
  };
  frame.src = url || "about:blank";
}

function populateOrderPlayerSelect(select, items, getLabel) {
  if (!select) return;
  select.innerHTML = "";
  items.forEach((item, index) => {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = getLabel(item, index);
    select.appendChild(option);
  });
}

async function openOrderOnReyohoho(order) {
  const kpId = deriveKinopoiskIdFromOrder(order);
  if (!kpId) {
    if (typeof showToastNotification === "function") {
      showToastNotification("У фильма нет ID для запуска плеера.", "warning");
    } else {
      alert("У фильма нет ID для запуска плеера.");
    }
    return;
  }

  resetOrderPlayerSplash();
  const session = orderPlayerSession;
  showOrderPlayerSplash(order);
  const splashFrame = document.getElementById("orderPlayerFrame");
  if (splashFrame) splashFrame.hidden = false;
  const modal = document.getElementById("orderPlayerModal");
  const titleEl = document.getElementById("orderPlayerTitle");
  const sourceSelect = document.getElementById("orderPlayerSourceSelect");
  const translationSelect = document.getElementById(
    "orderPlayerTranslationSelect"
  );
  const externalLink = document.getElementById("orderPlayerOpenExternal");
  for (const select of [sourceSelect, translationSelect]) {
    if (!select) continue;
    select.innerHTML = "";
    select.disabled = true;
    select.onchange = null;
  }
  const sourceControl = sourceSelect
    ? sourceSelect.closest(".order-player-control")
    : null;
  const translationControl = translationSelect
    ? translationSelect.closest(".order-player-control")
    : null;

  if (titleEl) {
    const title = order?.title || "Фильм";
    titleEl.textContent = title;
  }
  if (modal) {
    modal.style.display = "block";
  }
  if (typeof syncOrderPlayerTimings === "function") {
    syncOrderPlayerTimings(order);
  }
  if (externalLink) {
    externalLink.href = buildOrderExternalPlayerUrl(kpId);
  }

  try {
    const response = await fetch(
      window.Pupsik.apiUrl(`/api/external?provider=players&kinopoisk=${encodeURIComponent(kpId)}`),
      { signal: AbortSignal.timeout(15000) }
    );
    if (!response.ok) {
      throw new Error(`Player request failed: ${response.status}`);
    }
    const payload = await response.json();
    if (session !== orderPlayerSession) return;
    const providers = normalizeOrderPlayerProviders(payload);

    if (!providers.length) {
      throw new Error("No providers in response");
    }

    populateOrderPlayerSelect(
      sourceSelect,
      providers,
      (item, index) => item?.type || `Источник ${index + 1}`
    );
    if (sourceSelect) sourceSelect.disabled = providers.length <= 1;

    if (sourceControl) {
      sourceControl.style.display = providers.length > 1 ? "" : "none";
    }

    const defaultProviderIndex = providers.findIndex(
      (item) =>
        (item?.type || "").toLowerCase() ===
        ORDER_PLAYER_DEFAULT_TYPE.toLowerCase()
    );
    const initialProviderIndex =
      defaultProviderIndex >= 0 ? defaultProviderIndex : 0;

    function setProvider(index) {
      const provider = providers[index] || providers[0];
      const translations = normalizeOrderPlayerTranslations(provider);

      populateOrderPlayerSelect(
        translationSelect,
        translations,
        (item, tIndex) =>
          item?.name
            ? `${item.name}${item.quality ? ` (${item.quality})` : ""}`
            : `Перевод ${tIndex + 1}`
      );

      if (translationSelect) {
        translationSelect.disabled = translations.length <= 1;
      }
      if (translationControl) {
        translationControl.style.display = translations.length ? "" : "none";
      }

      const defaultTranslation = pickDefaultOrderTranslation(translations);
      if (translationSelect && translations.length) {
        const idx = Math.max(
          0,
          translations.indexOf(defaultTranslation || translations[0])
        );
        translationSelect.selectedIndex = idx;
      }

      const targetUrl =
        defaultTranslation?.iframeUrl || provider?.iframeUrl || "";
      applyOrderPlayerUrl(targetUrl);
    }

    if (sourceSelect) {
      sourceSelect.selectedIndex = initialProviderIndex;
      sourceSelect.onchange = () => {
        const idx = Number(sourceSelect.value || sourceSelect.selectedIndex);
        setProvider(Number.isNaN(idx) ? 0 : idx);
      };
    }

    if (translationSelect) {
      translationSelect.onchange = () => {
        const providerIndex = sourceSelect
          ? Number(sourceSelect.value || sourceSelect.selectedIndex)
          : 0;
        const provider = providers[Number.isNaN(providerIndex) ? 0 : providerIndex];
        const translations = normalizeOrderPlayerTranslations(provider);
        const tIndex = Number(
          translationSelect.value || translationSelect.selectedIndex
        );
        const translation = translations[Number.isNaN(tIndex) ? 0 : tIndex];
      const targetUrl =
        translation?.iframeUrl || provider?.iframeUrl || "";
      applyOrderPlayerUrl(targetUrl);
    };
  }

    setProvider(initialProviderIndex);
  } catch (error) {
    if (session !== orderPlayerSession) return;
    const status = document.getElementById("orderPlayerSplashStatus");
    if (status) status.textContent = "Не удалось загрузить плеер. Попробуйте открыть во вкладке.";
    console.error("Failed to load order player:", error);
    setOrderPlayerLoading(false);
    if (typeof showToastNotification === "function") {
      showToastNotification("Не удалось загрузить плеер.", "error");
    } else {
      alert("Не удалось загрузить плеер.");
    }
  }
}

function copyOrderEditCommand(order) {
  if (!order) return;
  const title = order.title || "";
  const yearPart = order.year ? ` (${order.year})` : "";
  const orderByText =
    order.orderBy && order.orderBy !== "null" ? order.orderBy : "";
  const commandText = `!editcom !фильм ${title}${yearPart}, заказ ${orderByText}`;

  navigator.clipboard
    .writeText(commandText)
    .then(() => {
      if (typeof showToastNotification === "function") {
        showToastNotification("Команда !editcom скопирована", "success");
      }
    })
    .catch((err) => {
      console.error("Failed to copy edit command:", err);
      if (typeof showToastNotification === "function") {
        showToastNotification("Не удалось скопировать команду", "error");
      }
    });
}

let activeOrderMenu = null;
let activeOrderMenuButton = null;

function closeOrderActionsMenu() {
  if (!activeOrderMenu) return;
  activeOrderMenu.classList.remove("open", "centered");
  if (activeOrderMenuButton) {
    activeOrderMenuButton.setAttribute("aria-expanded", "false");
  }
  activeOrderMenu = null;
  activeOrderMenuButton = null;
  document.removeEventListener("click", handleOrderMenuOutsideClick);
}

function handleOrderMenuOutsideClick(event) {
  if (!activeOrderMenu) return;
  const clickedInsideMenu = activeOrderMenu.contains(event.target);
  const clickedButton =
    activeOrderMenuButton && activeOrderMenuButton.contains(event.target);
  if (clickedInsideMenu || clickedButton) return;
  closeOrderActionsMenu();
}

function toggleOrderActionsMenu(menu, button) {
  if (!menu || !button) return;
  const isOpen = menu.classList.contains("open");
  if (isOpen) {
    closeOrderActionsMenu();
    return;
  }

  if (activeOrderMenu && activeOrderMenu !== menu) {
    closeOrderActionsMenu();
  }

  const isMobile = window.matchMedia("(max-width: 680px)").matches;
  if (isMobile) {
    menu.classList.add("centered");
  } else {
    menu.classList.remove("centered");
  }

  menu.classList.add("open");
  button.setAttribute("aria-expanded", "true");
  activeOrderMenu = menu;
  activeOrderMenuButton = button;
  document.addEventListener("click", handleOrderMenuOutsideClick);
}

const GAME_ORDER_STREAM_TARGET = 3;
const GAME_ORDER_STREAM_MAX = 10;
const gameOrderStreamsPending = new Set();

function normalizeGameOrderStreams(value) {
  return Math.min(
    GAME_ORDER_STREAM_MAX,
    Math.max(0, Number.parseInt(value, 10) || 0)
  );
}

function createGameOrderStreamControls(game, showAdminControls) {
  const streamsCompleted = normalizeGameOrderStreams(game.streamsCompleted);
  const segmentCount = Math.max(GAME_ORDER_STREAM_TARGET, streamsCompleted);
  const isSaving = gameOrderStreamsPending.has(game.id);
  const progressRow = document.createElement("div");
  progressRow.className = "game-order-streams";

  if (showAdminControls) {
    const minusBtn = document.createElement("button");
    minusBtn.type = "button";
    minusBtn.className =
      "btn btn-icon game-order-streams__step game-order-streams__step--minus";
    minusBtn.textContent = "−";
    minusBtn.title = "Уменьшить число проведённых стримов";
    minusBtn.setAttribute("aria-label", "Уменьшить число проведённых стримов");
    minusBtn.disabled = isSaving || streamsCompleted <= 0;
    minusBtn.addEventListener("click", () =>
      updateGameOrderStreams(game.id, streamsCompleted - 1)
    );
    progressRow.appendChild(minusBtn);
  }

  const progress = document.createElement("div");
  progress.className = "game-order-streams__bar";
  progress.style.setProperty("--stream-segments", String(segmentCount));
  progress.setAttribute("role", "progressbar");
  progress.setAttribute("aria-label", "Количество проведённых стримов по игре");
  progress.setAttribute("aria-valuemin", "0");
  progress.setAttribute("aria-valuemax", String(GAME_ORDER_STREAM_MAX));
  progress.setAttribute("aria-valuenow", String(streamsCompleted));
  const showStreamsTooltip = (event) => {
    if (!ratingTooltip) return;
    const streamNumber = event.target.dataset?.streamNumber;
    ratingTooltip.textContent = streamNumber
      ? `Количество проведённых стримов: ${streamNumber}-й стрим`
      : "Количество проведённых стримов";
    ratingTooltip.style.display = "block";
    ratingTooltip.style.left = event.pageX + 10 + "px";
    ratingTooltip.style.top = event.pageY + 10 + "px";
  };
  progress.addEventListener("mouseenter", showStreamsTooltip);
  progress.addEventListener("mousemove", showStreamsTooltip);
  progress.addEventListener("mouseleave", () => {
    if (!ratingTooltip) return;
    ratingTooltip.style.display = "none";
  });

  for (let index = 0; index < segmentCount; index += 1) {
    const segment = document.createElement("span");
    segment.className = "game-order-streams__segment";
    if (index >= GAME_ORDER_STREAM_TARGET) {
      segment.classList.add("game-order-streams__segment--extra");
      segment.dataset.streamNumber = String(index + 1);
    }
    if (index < streamsCompleted) {
      segment.classList.add("is-filled");
    }
    progress.appendChild(segment);
  }

  progressRow.appendChild(progress);

  if (showAdminControls) {
    const plusBtn = document.createElement("button");
    plusBtn.type = "button";
    plusBtn.className =
      "btn btn-icon game-order-streams__step game-order-streams__step--plus";
    plusBtn.textContent = "+";
    plusBtn.title = "Увеличить число проведённых стримов";
    plusBtn.setAttribute("aria-label", "Увеличить число проведённых стримов");
    plusBtn.disabled = isSaving || streamsCompleted >= GAME_ORDER_STREAM_MAX;
    plusBtn.addEventListener("click", () =>
      updateGameOrderStreams(game.id, streamsCompleted + 1)
    );
    progressRow.appendChild(plusBtn);
  }

  return progressRow;
}

function createMovieOrderMenu(order, { overview = false } = {}) {
  const menuBtn = document.createElement("button");
  menuBtn.type = "button";
  menuBtn.className = "btn btn-icon order-menu-button";
  menuBtn.title = "Действия";
  if (!overview) menuBtn.setAttribute("aria-haspopup", "true");
  menuBtn.setAttribute("aria-expanded", "false");

  const menuIcon = document.createElement("span");
  menuIcon.className = "order-menu-icon";
  for (let i = 0; i < 3; i += 1) {
    const line = document.createElement("span");
    line.className = "order-menu-line";
    menuIcon.appendChild(line);
  }
  menuBtn.appendChild(menuIcon);

  const menu = document.createElement("div");
  menu.className = "order-actions-menu";
  menu.setAttribute("role", overview ? "group" : "menu");
  if (overview) {
    const label = `Действия с фильмом «${order.title || "Без названия"}»`;
    menuBtn.setAttribute("aria-label", label);
    menu.setAttribute("aria-label", label);
  }

  const planItem = document.createElement("button");
  planItem.type = "button";
  planItem.className = "order-actions-item";
  planItem.innerHTML = "<span>Запланировать</span><span aria-hidden=\"true\">⏰</span>";
  planItem.onclick = () => {
    closeOrderActionsMenu();
    openPlanDateModal(order.id);
  };

  const copyItem = document.createElement("button");
  copyItem.type = "button";
  copyItem.className = "order-actions-item";
  copyItem.innerHTML = "<span>Скопировать</span><span aria-hidden=\"true\">📋</span>";
  copyItem.onclick = () => {
    closeOrderActionsMenu();
    copyOrderEditCommand(order);
  };

  const deleteItem = document.createElement("button");
  deleteItem.type = "button";
  deleteItem.className = "order-actions-item order-actions-item--danger";
  deleteItem.innerHTML = "<span>Удалить</span><span aria-hidden=\"true\">🗑️</span>";
  deleteItem.onclick = () => {
    closeOrderActionsMenu();
    openConfirmDeleteOrderModal(order.id, overview ? order.title : "");
  };

  menu.append(planItem, copyItem, deleteItem);
  menuBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    toggleOrderActionsMenu(menu, menuBtn);
    if (overview && activeOrderMenu === menu) {
      menu.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  });
  return { menuBtn, menu };
}

function createOrderCard(order, showActions = isAdmin, showOrderBy = true) {
  const wrapper = document.createElement("div");
  wrapper.className = "order-wrapper";

  if (order.planDate) {
    const planBanner = document.createElement("div");
    planBanner.className = "order-plan-banner";

    const planText = document.createElement("span");
    planText.className = "order-plan-text";
    planText.textContent = `Запланировано: ${formatDateTime(order.planDate)}`;

    planBanner.append(planText);

    if (isAdmin) {
      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "order-plan-remove btn-icon";
      clearBtn.title = "Удалить запланированное время";
      clearBtn.textContent = "✕";
      clearBtn.addEventListener("mouseenter", () => {
        planBanner.classList.add("is-plan-remove-hover");
      });
      clearBtn.addEventListener("mouseleave", () => {
        planBanner.classList.remove("is-plan-remove-hover");
      });
      clearBtn.addEventListener("focus", () => {
        planBanner.classList.add("is-plan-remove-hover");
      });
      clearBtn.addEventListener("blur", () => {
        planBanner.classList.remove("is-plan-remove-hover");
      });
      clearBtn.onclick = () => clearPlanDate(order.id);
      planBanner.appendChild(clearBtn);
    }

    wrapper.appendChild(planBanner);
  }

  const card = document.createElement("div");
  card.className = "order-card";

  const infoBtn = document.createElement("button");
  infoBtn.type = "button";
  infoBtn.className = "order-info-button";
  infoBtn.textContent = "i";
  infoBtn.title = "Информация о фильме";
  infoBtn.setAttribute("aria-label", "Информация о заказанном фильме");
  infoBtn.onclick = async () => {
    if (!order?.__virtual && order?.id !== undefined && order?.id !== null && order?.id !== "") {
      openOrderDetailsModal(order.id);
      return;
    }
    if (
      order?.__virtual &&
      order?.kinopoiskId &&
      KINOPOISK_API_KEY
    ) {
      const needsDetails =
        !order.description || !order.country || !order.imdbId || !order.kpRating;
      const needsActors =
        !Array.isArray(order.actors) || order.actors.length === 0;
      if (needsDetails || needsActors) {
        try {
          const [details, staff] = await Promise.all([
            needsDetails ? fetchKpFallbackDetails(order.kinopoiskId) : null,
            needsActors ? fetchKpFallbackStaff(order.kinopoiskId) : null,
          ]);
          if (details) {
            const countryText = Array.isArray(details.countries)
              ? details.countries
                  .map((c) => c.country)
                  .filter(Boolean)
                  .join(", ")
              : "";
            order.description =
              details.description || details.shortDescription || order.description || "";
            order.country = countryText || order.country || "";
            order.imdbId = details.imdbId || order.imdbId || null;
            order.kpRating =
              details.ratingKinopoisk || details.ratingImdb || order.kpRating || "-";
            if (details.filmLength && !order.length) {
              order.length = details.filmLength;
            }
            if (details.year && !order.year) {
              order.year = details.year;
            }
          }
          if (staff) {
            if (Array.isArray(staff.actors) && staff.actors.length) {
              order.actors = staff.actors;
            }
            if (Array.isArray(staff.directors) && staff.directors.length) {
              order.director = staff.directors.join(", ");
            }
          }
        } catch (err) {
          console.error("Failed to load preview details", err);
        }
      }
    }
    if (typeof openOrderDetailsModalFromData === "function") {
      openOrderDetailsModalFromData(order);
    }
    if (
      typeof fetchOrderParentGuideForOrder === "function" &&
      order?.kinopoiskId &&
      KINOPOISK_API_KEY &&
      !order?.parentGuideStatus
    ) {
      fetchOrderParentGuideForOrder(order);
    }
  };
  card.appendChild(infoBtn);

  const poster = document.createElement("img");
  poster.src = window.Pupsik.posterUrl(order.poster);
  poster.alt = order.title;
  poster.className = "order-poster";
  poster.loading = "lazy";
  poster.onerror = () => {
    poster.onerror = null;
    poster.src = KP_FALLBACK_POSTER_PLACEHOLDER;
    poster.style.display = "";
  };
  if (isAdmin) {
    poster.classList.add("order-poster--clickable");
    poster.addEventListener("mouseenter", (e) => {
      if (!ratingTooltip) return;
      ratingTooltip.textContent = "Смотреть";
      ratingTooltip.style.display = "block";
      ratingTooltip.style.left = e.pageX + 10 + "px";
      ratingTooltip.style.top = e.pageY + 10 + "px";
    });
    poster.addEventListener("mousemove", (e) => {
      if (!ratingTooltip) return;
      ratingTooltip.style.left = e.pageX + 10 + "px";
      ratingTooltip.style.top = e.pageY + 10 + "px";
    });
    poster.addEventListener("mouseleave", () => {
      if (!ratingTooltip) return;
      ratingTooltip.style.display = "none";
    });
    poster.addEventListener("click", () => openOrderOnReyohoho(order));
  }
  card.appendChild(poster);

  const info = document.createElement("div");
  info.className = "order-info";

  const title = document.createElement("div");
  title.className = "order-title";
  title.textContent = order.title;
  info.appendChild(title);

  const orig = document.createElement("div");
  orig.className = "order-original-title";
  orig.textContent = order.originalTitle || "";
  info.appendChild(orig);

  const genres = document.createElement("div");
  genres.className = "order-genres";
  genres.textContent = order.genres || "";
  info.appendChild(genres);

  const meta = document.createElement("div");
  meta.className = "order-meta";
  const year = document.createElement("span");
  year.className = "order-year";
  year.textContent = order.year || "";
  meta.appendChild(year);
  if (order.length) {
    const lengthSpan = document.createElement("span");
    lengthSpan.className = "order-length";
    lengthSpan.textContent = `${order.length} мин`;
    meta.appendChild(lengthSpan);
  }
  const kpRating = document.createElement("span");
  kpRating.className = "order-kp-rating";
  const kpImg = document.createElement("img");
  kpImg.src = "images/kinopoisk-icon-main.svg";
  kpImg.alt = "KP Rate";
  kpRating.appendChild(kpImg);
  kpRating.appendChild(document.createTextNode(` ${order.kpRating ?? "-"}`));
  kpRating.addEventListener("click", () =>
    openKinopoiskPageForRecord({ item: order, table: "Movie_Orders" })
  );
  kpRating.addEventListener("mouseenter", (e) => {
    if (!ratingTooltip) return;
    ratingTooltip.textContent = `Перейти на Кинопоиск`;
    ratingTooltip.style.display = "block";
    ratingTooltip.style.left = e.pageX + 10 + "px";
    ratingTooltip.style.top = e.pageY + 10 + "px";
  });
  kpRating.addEventListener("mousemove", (e) => {
    if (!ratingTooltip) return;
    ratingTooltip.style.left = e.pageX + 10 + "px";
    ratingTooltip.style.top = e.pageY + 10 + "px";
  });
  kpRating.addEventListener("mouseleave", () => {
    if (!ratingTooltip) return;
    ratingTooltip.style.display = "none";
  });
  meta.appendChild(kpRating);

  const footer = document.createElement("div");
  footer.className = "order-footer";

  const ribbonClass = ORDER_TYPE_CLASSES[order.orderType];
  const orderByText =
    order.orderBy && order.orderBy !== "null" ? order.orderBy : "";
  if (orderByText && showOrderBy) {
    const ribbon = document.createElement("div");
    ribbon.className = `order-badge ${ribbonClass}`;
    ribbon.textContent = orderByText;
    footer.appendChild(ribbon);
  }

  let actions = null;
  if (showActions) {
    actions = document.createElement("div");
    actions.className = "order-actions";
    const { menuBtn, menu } = createMovieOrderMenu(order);

    const doneBtn = document.createElement("button");
    doneBtn.className = "watch-complete-btn";
    doneBtn.textContent = "Просмотрено ✓";
    doneBtn.title = "Просмотрено";
    doneBtn.onclick = () => openRateModal(order.id);

    actions.appendChild(doneBtn);
    actions.appendChild(menuBtn);
    actions.appendChild(menu);
  }

  footer.appendChild(meta);
  info.appendChild(footer);
  card.appendChild(info);
  wrapper.appendChild(card);

  if (actions && actions.childElementCount > 0) {
    const actionsRow = document.createElement("div");
    actionsRow.className = "order-actions-below";
    actionsRow.appendChild(actions);
    wrapper.appendChild(actionsRow);
  }

  return wrapper;
}

function renderWatchlist() {
  window.dispatchEvent(new Event("movie-orders-change"));
  const container = document.getElementById("watchlistContainer");
  if (!container) return;
  if (typeof watchlistLoading !== "undefined" && watchlistLoading) {
    return;
  }
  container.innerHTML = "";
  const paginationEl = document.getElementById("watchlistPagination");
  const paginationTopEl = document.getElementById("watchlistPaginationTop");
  const countEl = document.getElementById("watchlistCount");
  const sortedWatchlist = getSortedWatchlist();
  const totalWatchlist = sortedWatchlist.length;
  if (countEl) {
    countEl.textContent = String(totalWatchlist);
  }
  if (totalWatchlist === 0) {
    renderEmptyState(container, "Заказанных фильмов пока нет");
    if (paginationEl) paginationEl.innerHTML = "";
    if (paginationTopEl) paginationTopEl.innerHTML = "";
    renderWatchlistOverviewIfOpen();
    return;
  }

  const totalPages = Math.ceil(totalWatchlist / watchlistPerPage);
  if (watchlistPage > totalPages) watchlistPage = totalPages;
  if (watchlistPage < 1) watchlistPage = 1;

  const start = (watchlistPage - 1) * watchlistPerPage;
  const pageItems = sortedWatchlist.slice(start, start + watchlistPerPage);

  pageItems.forEach((item) => {
    container.appendChild(createOrderCard(item));
  });

  renderWatchlistPagination(totalPages);
  renderWatchlistOverviewIfOpen();
}

let watchlistOverviewReturnState = null;

function getWatchlistOverviewPlanTime(order) {
  if (!order.planDate) return null;
  const time = new Date(order.planDate).getTime();
  return Number.isFinite(time) ? time : null;
}

function formatWatchlistOverviewPlanDate(value) {
  const date = new Date(value);
  const day = date.toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
  const timePart = /[T ](\d{2}:\d{2})/.exec(value)?.[1];
  if (!timePart || timePart === "00:00") return day;
  const time = date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  return `${day} ${time}`;
}

function getWatchlistOverviewFilters() {
  return {
    query: (document.getElementById("watchlistOverviewSearch")?.value || "")
      .trim()
      .toLocaleLowerCase(),
    orderType: document.getElementById("watchlistOverviewTypeFilter")?.value || "",
    schedule: document.getElementById("watchlistOverviewScheduleFilter")?.value || "",
  };
}

function getWatchlistOverviewItems() {
  const { query, orderType, schedule } = getWatchlistOverviewFilters();

  return watchlist
    .filter((item) => {
      if (orderType && item.orderType !== orderType) return false;
      const hasPlan = getWatchlistOverviewPlanTime(item) !== null;
      if (schedule === "scheduled" && !hasPlan) return false;
      if (schedule === "unscheduled" && hasPlan) return false;
      if (!query) return true;

      const searchableText = [
        item.title,
        item.originalTitle,
        item.genres,
        item.orderBy,
        item.year,
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase();
      return searchableText.includes(query);
    })
    .map((item, index) => ({ item, index, planTime: getWatchlistOverviewPlanTime(item) }))
    .sort((a, b) => {
      const aHasPlan = a.planTime !== null;
      const bHasPlan = b.planTime !== null;
      if (aHasPlan !== bHasPlan) return aHasPlan ? -1 : 1;
      if (aHasPlan && bHasPlan && a.planTime !== b.planTime) return a.planTime - b.planTime;
      return a.index - b.index;
    })
    .map(({ item }) => item);
}

function renderWatchlistOverview() {
  const grid = document.getElementById("watchlistOverviewGrid");
  if (!grid) return;

  if (grid.contains(activeOrderMenu)) closeOrderActionsMenu();
  const items = getWatchlistOverviewItems();
  grid.innerHTML = "";

  if (items.length === 0) {
    renderEmptyState(grid, "Фильмы по заданным фильтрам не найдены");
    return;
  }

  const groups = [
    { key: "scheduled", title: "Запланированные фильмы", items: [] },
    { key: "unscheduled", title: "Без даты", items: [] },
  ];
  items.forEach((item) => {
    groups[getWatchlistOverviewPlanTime(item) === null ? 1 : 0].items.push(item);
  });

  groups.forEach((group) => {
    if (!group.items.length) return;

    const section = document.createElement("section");
    section.className = "watchlist-overview-group";
    const title = document.createElement("h3");
    title.id = `watchlistOverview-${group.key}-title`;
    title.className = "watchlist-overview-group__title";
    title.textContent = group.title;
    section.setAttribute("aria-labelledby", title.id);

    const total = document.createElement("span");
    total.className = "watchlist-overview-group__count";
    total.textContent = String(group.items.length);
    title.appendChild(total);

    const cards = document.createElement("div");
    cards.className = "watchlist-overview-grid";
    group.items.forEach((item) => cards.appendChild(createWatchlistOverviewCard(item)));
    section.append(title, cards);
    grid.appendChild(section);
  });
}

function openWatchlistOverviewDetails(order) {
  const modal = document.getElementById("watchlistOverviewModal");
  const details = document.getElementById("orderDetailsModal");
  if (!order || !modal || !details || modal.style.display !== "block") return;

  const returnState = {
    query: document.getElementById("watchlistOverviewSearch")?.value || "",
    orderType: document.getElementById("watchlistOverviewTypeFilter")?.value || "",
    schedule: document.getElementById("watchlistOverviewScheduleFilter")?.value || "",
    scrollTop: modal.querySelector(".watchlist-overview-modal")?.scrollTop || 0,
    modalScrollTop: modal.scrollTop,
    order,
    focusCard: document.activeElement?.classList.contains("watchlist-overview-card"),
  };

  if (!order?.__virtual && order?.id !== undefined && order?.id !== null) {
    if (!watchlist.some((item) => item.id === order.id)) return;
    openOrderDetailsModal(order.id);
  } else if (typeof openOrderDetailsModalFromData === "function") {
    openOrderDetailsModalFromData(order);
  }

  if (details.style.display === "block") {
    watchlistOverviewReturnState = returnState;
    closeModal("watchlistOverviewModal");
  }
}

function restoreWatchlistOverviewAfterDetails() {
  if (watchlistOverviewReturnState) {
    openWatchlistOverviewModal({ restoreState: true });
  }
}

function createWatchlistOverviewCard(order) {
  const card = document.createElement("button");
  card.type = "button";
  card.className = "watchlist-overview-card";
  card.setAttribute("aria-label", `Открыть информацию о фильме ${order.title || ""}`);
  card.addEventListener("click", () => openWatchlistOverviewDetails(order));

  const poster = document.createElement("img");
  poster.className = "watchlist-overview-card__poster";
  poster.src = window.Pupsik.posterUrl(order.poster || KP_FALLBACK_POSTER_PLACEHOLDER);
  poster.alt = "";
  poster.loading = "lazy";
  poster.onerror = () => {
    poster.onerror = null;
    poster.src = KP_FALLBACK_POSTER_PLACEHOLDER;
  };

  const content = document.createElement("span");
  content.className = "watchlist-overview-card__content";

  const title = document.createElement("span");
  title.className = "watchlist-overview-card__title";
  title.textContent = order.title || "Без названия";

  const duration = document.createElement("span");
  duration.className = "watchlist-overview-card__meta";
  duration.textContent = order.length
    ? `Продолжительность: ${order.length} мин`
    : "Продолжительность не указана";

  const orderedBy = document.createElement("span");
  orderedBy.className = "watchlist-overview-card__meta";
  const orderBy = order.orderBy && order.orderBy !== "null" ? order.orderBy : "не указан";
  orderedBy.textContent = `Заказал: ${orderBy}`;

  const planTime = getWatchlistOverviewPlanTime(order);
  const schedule = document.createElement(planTime !== null ? "time" : "span");
  schedule.className = "watchlist-overview-card__schedule";
  if (planTime !== null) {
    schedule.classList.add("watchlist-overview-card__schedule--scheduled");
    schedule.dateTime = new Date(planTime).toISOString();
    schedule.textContent = formatWatchlistOverviewPlanDate(order.planDate);
  } else {
    schedule.textContent = "Без даты";
  }

  content.append(title, duration, orderedBy, schedule);
  card.append(poster, content);
  if (!isAdmin || order.__virtual || order.id == null || order.id === "") return card;

  // Keep the details button and the action controls separate keyboard targets.
  const wrapper = document.createElement("div");
  wrapper.className = "watchlist-overview-item";
  const { menuBtn, menu } = createMovieOrderMenu(order, { overview: true });
  wrapper.append(card, menuBtn, menu);
  wrapper.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || activeOrderMenu !== menu) return;
    event.preventDefault();
    closeOrderActionsMenu();
    menuBtn.focus({ preventScroll: true });
  });
  wrapper.addEventListener("focusout", (event) => {
    if (activeOrderMenu === menu && event.relatedTarget && !wrapper.contains(event.relatedTarget)) {
      closeOrderActionsMenu();
    }
  });
  return wrapper;
}

function renderWatchlistOverviewIfOpen() {
  const modal = document.getElementById("watchlistOverviewModal");
  if (modal?.style.display === "block") {
    renderWatchlistOverview();
  }
}

function openWatchlistOverviewModal({ restoreState = false } = {}) {
  const modal = document.getElementById("watchlistOverviewModal");
  const search = document.getElementById("watchlistOverviewSearch");
  const typeFilter = document.getElementById("watchlistOverviewTypeFilter");
  const scheduleFilter = document.getElementById(
    "watchlistOverviewScheduleFilter"
  );
  if (!modal || !search || !typeFilter || !scheduleFilter) return;

  const returnState = restoreState ? watchlistOverviewReturnState : null;
  watchlistOverviewReturnState = null;

  if (!modal.dataset.initialized) {
    search.addEventListener("input", renderWatchlistOverview);
    typeFilter.addEventListener("change", renderWatchlistOverview);
    scheduleFilter.addEventListener("change", renderWatchlistOverview);
    modal.dataset.initialized = "true";
  }

  search.value = returnState?.query || "";
  typeFilter.value = returnState?.orderType || "";
  scheduleFilter.value = returnState?.schedule || "";
  modal.style.display = "block";
  renderWatchlistOverview();

  if (returnState?.focusCard) {
    const index = getWatchlistOverviewItems().findIndex((item) =>
      item === returnState.order || (
        item.id != null &&
        item.id === returnState.order.id &&
        Boolean(item.__virtual) === Boolean(returnState.order.__virtual)
      )
    );
    document.getElementById("watchlistOverviewGrid")
      ?.querySelectorAll(".watchlist-overview-card")[index]?.focus({ preventScroll: true });
  }

  modal.querySelector(".watchlist-overview-modal")?.scrollTo({
    top: returnState?.scrollTop || 0,
    behavior: "instant",
  });
  modal.scrollTop = returnState?.modalScrollTop || 0;
}

function renderWatchlistPagination(totalPages) {
  const container = document.getElementById("watchlistPagination");
  const containerTop = document.getElementById("watchlistPaginationTop");
  if (!container && !containerTop) return;
  if (container) container.innerHTML = "";
  if (containerTop) containerTop.innerHTML = "";
  if (totalPages <= 1) return;

  const addBtn = (label, page, opts = {}) => {
    const btn = document.createElement("button");
    btn.textContent = label;
    btn.className = opts.class || "page-btn";
    btn.disabled = opts.disabled || false;
    if (opts.active) btn.classList.add("active");
    if (page) {
      btn.onclick = () => {
        const targetPage = page;
        const shouldScroll = targetPage !== watchlistPage;
        watchlistPage = targetPage;
        renderWatchlist();
        if (shouldScroll) {
          const watchlistSection = document.getElementById("watchlistSection");
          if (watchlistSection && typeof watchlistSection.scrollIntoView === "function") {
            watchlistSection.scrollIntoView({ behavior: "smooth", block: "start" });
          } else {
            window.scrollTo({ top: 0, behavior: "smooth" });
          }
        }
      };
    }
    container.appendChild(btn);
    if (containerTop) {
      const clone = btn.cloneNode(true);
      if (page) {
        clone.onclick = () => {
          watchlistPage = page;
          renderWatchlist();
        };
      }
      containerTop.appendChild(clone);
    }
  };

  addBtn("«", watchlistPage - 1, { disabled: watchlistPage === 1 });
  addBtn("1", 1, { active: watchlistPage === 1 });

  let start = Math.max(2, watchlistPage - 1);
  let end = Math.min(totalPages - 1, watchlistPage + 1);

  if (start > 2) {
    const span = document.createElement("span");
    span.textContent = "...";
    span.className = "ellipsis";
    container.appendChild(span);
  }

  for (let i = start; i <= end; i++) {
    addBtn(String(i), i, { active: i === watchlistPage });
  }

  if (end < totalPages - 1) {
    const span = document.createElement("span");
    span.textContent = "...";
    span.className = "ellipsis";
    container.appendChild(span);
  }

  if (totalPages > 1) {
    addBtn(String(totalPages), totalPages, {
      active: watchlistPage === totalPages,
    });
  }

  addBtn("»", watchlistPage + 1, { disabled: watchlistPage === totalPages });
}

function getSortedWatchlist() {
  return watchlist
    .filter((item) => matchesSelectedOrderTypes(item, "watchlist"))
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const aHasPlan = Boolean(a.item.planDate);
      const bHasPlan = Boolean(b.item.planDate);

      if (aHasPlan && !bHasPlan) return -1;
      if (!aHasPlan && bHasPlan) return 1;

      if (aHasPlan && bHasPlan) {
        const aDate = new Date(a.item.planDate).getTime();
        const bDate = new Date(b.item.planDate).getTime();

        if (aDate !== bDate) return aDate - bDate;
      }

      return a.index - b.index;
    })
    .map(({ item }) => item);
}

function appendGameTitleWithMode(container, titleText, gameMode, titleClass) {
  if (!container) return;

  const title = document.createElement("span");
  title.className = titleClass;
  title.textContent = titleText || "Без названия";
  container.appendChild(title);

  const normalizedMode = normalizeGameMode(gameMode);
  if (!normalizedMode) return;

  const mode = document.createElement("span");
  mode.className = "game-mode-label";
  mode.textContent = `(${normalizedMode})`;
  container.appendChild(mode);
}

function createGameCard(game, showActions = isAdmin) {
  const wrapper = document.createElement("div");
  wrapper.className = "order-wrapper";

  if (game.planDate) {
    const planBanner = document.createElement("div");
    planBanner.className = "order-plan-banner";

    const planText = document.createElement("span");
    planText.className = "order-plan-text";
    planText.textContent = `Запланировано: ${formatDateTime(game.planDate)}`;

    planBanner.append(planText);

    if (isAdmin) {
      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "order-plan-remove btn-icon";
      clearBtn.title = "Удалить запланированное время";
      clearBtn.textContent = "✕";
      clearBtn.addEventListener("mouseenter", () => {
        planBanner.classList.add("is-plan-remove-hover");
      });
      clearBtn.addEventListener("mouseleave", () => {
        planBanner.classList.remove("is-plan-remove-hover");
      });
      clearBtn.addEventListener("focus", () => {
        planBanner.classList.add("is-plan-remove-hover");
      });
      clearBtn.addEventListener("blur", () => {
        planBanner.classList.remove("is-plan-remove-hover");
      });
      clearBtn.onclick = () => clearGamePlanDate(game.id);
      planBanner.appendChild(clearBtn);
    }

    wrapper.appendChild(planBanner);
  }

  const card = document.createElement("div");
  card.className = "order-card";

  const infoBtn = document.createElement("button");
  infoBtn.type = "button";
  infoBtn.className = "order-info-button";
  infoBtn.textContent = "i";
  infoBtn.title = "Информация об игре";
  infoBtn.setAttribute("aria-label", "Информация о заказанной игре");
  infoBtn.onclick = () => openGameOrderDetailsModal(game.id);
  card.appendChild(infoBtn);

  const poster = document.createElement("img");
  poster.src = window.Pupsik.posterUrl(game.poster);
  poster.alt = game.title;
  poster.className = "order-poster";
  poster.loading = "lazy";
  setupPosterLoading(poster, { hideOnFail: true });
  card.appendChild(poster);

  const info = document.createElement("div");
  info.className = "order-info";

  const title = document.createElement("div");
  title.className = "order-title";
  appendGameTitleWithMode(title, game.title, game.gameMode, "order-title-text");
  info.appendChild(title);

  const genres = document.createElement("div");
  genres.className = "order-genres";
  genres.textContent = game.genres || "";
  info.appendChild(genres);

  const extraInfo = document.createElement("div");
  extraInfo.className = "order-game-extra";

  const releaseDate = document.createElement("span");
  releaseDate.className = "order-game-release";
  releaseDate.textContent = `Релиз: ${game.released ? formatDate(game.released) : "—"}`;
  extraInfo.appendChild(releaseDate);

  const playtime = document.createElement("span");
  playtime.className = "order-game-playtime";
  playtime.textContent = `Обычное прохождение: ${game.playtime ? `${game.playtime} ч` : "—"}`;
  extraInfo.appendChild(playtime);

  info.appendChild(extraInfo);

  const meta = document.createElement("div");
  meta.className = "order-meta";
  const year = document.createElement("span");
  year.className = "order-year";
  year.textContent = game.year || "";
  meta.appendChild(year);

  const ratings = document.createElement("div");
  ratings.className = "order-game-ratings";

  const metacriticRating = document.createElement("span");
  metacriticRating.className = "order-game-rating order-game-rating--metacritic";
  const metacriticIcon = document.createElement("img");
  metacriticIcon.className = "order-game-rating-icon order-game-rating-icon--metacritic";
  metacriticIcon.src = "images/Metacritic.svg";
  metacriticIcon.alt = "Metacritic";
  metacriticRating.appendChild(metacriticIcon);
  metacriticRating.appendChild(
    document.createTextNode(` ${game.metacritic ?? "-"}`)
  );
  metacriticRating.addEventListener("mouseenter", (e) => {
    if (!ratingTooltip) return;
    ratingTooltip.textContent = "Оценка Metacritic";
    ratingTooltip.style.display = "block";
    ratingTooltip.style.left = e.pageX + 10 + "px";
    ratingTooltip.style.top = e.pageY + 10 + "px";
  });
  metacriticRating.addEventListener("mousemove", (e) => {
    if (!ratingTooltip) return;
    ratingTooltip.style.left = e.pageX + 10 + "px";
    ratingTooltip.style.top = e.pageY + 10 + "px";
  });
  metacriticRating.addEventListener("mouseleave", () => {
    if (!ratingTooltip) return;
    ratingTooltip.style.display = "none";
  });
  ratings.appendChild(metacriticRating);

  const rawgRating = document.createElement("span");
  rawgRating.className = "order-game-rating order-game-rating--rawg";
  const rawgIcon = document.createElement("span");
  rawgIcon.className = "order-game-rating-icon order-game-rating-icon--rawg";
  rawgIcon.setAttribute("aria-hidden", "true");
  rawgIcon.textContent = "RAWG";
  rawgRating.appendChild(rawgIcon);
  rawgRating.appendChild(
    document.createTextNode(` ${game.rating ?? "-"}`)
  );
  rawgRating.addEventListener("mouseenter", (e) => {
    if (!ratingTooltip) return;
    ratingTooltip.textContent = "Оценка RAWG";
    ratingTooltip.style.display = "block";
    ratingTooltip.style.left = e.pageX + 10 + "px";
    ratingTooltip.style.top = e.pageY + 10 + "px";
  });
  rawgRating.addEventListener("mousemove", (e) => {
    if (!ratingTooltip) return;
    ratingTooltip.style.left = e.pageX + 10 + "px";
    ratingTooltip.style.top = e.pageY + 10 + "px";
  });
  rawgRating.addEventListener("mouseleave", () => {
    if (!ratingTooltip) return;
    ratingTooltip.style.display = "none";
  });
  ratings.appendChild(rawgRating);

  meta.appendChild(ratings);

  const footer = document.createElement("div");
  footer.className = "order-footer";

  const ribbonClass = ORDER_TYPE_CLASSES[game.orderType];
  const orderByText =
    game.orderBy && game.orderBy !== "null" ? game.orderBy : "";
  if (orderByText) {
    const ribbon = document.createElement("div");
    ribbon.className = `order-badge ${ribbonClass}`;
    ribbon.textContent = orderByText;
    footer.appendChild(ribbon);
  }

  footer.appendChild(meta);
  info.appendChild(footer);
  card.appendChild(info);
  wrapper.appendChild(card);

  const streamsRow = createGameOrderStreamControls(game, showActions);
  wrapper.appendChild(streamsRow);

  if (showActions) {
    const actions = document.createElement("div");
    actions.className = "order-actions";

    const doneBtn = document.createElement("button");
    doneBtn.className = "watch-complete-btn";
    doneBtn.textContent = "Пройдено ✓";
    doneBtn.title = "Пройдено";
    doneBtn.onclick = () => markGameDone(game.id);

    const menuBtn = document.createElement("button");
    menuBtn.type = "button";
    menuBtn.className = "btn btn-icon order-menu-button";
    menuBtn.title = "Действия";
    menuBtn.setAttribute("aria-haspopup", "true");
    menuBtn.setAttribute("aria-expanded", "false");

    const menuIcon = document.createElement("span");
    menuIcon.className = "order-menu-icon";
    for (let i = 0; i < 3; i += 1) {
      const line = document.createElement("span");
      line.className = "order-menu-line";
      menuIcon.appendChild(line);
    }
    menuBtn.appendChild(menuIcon);

    const menu = document.createElement("div");
    menu.className = "order-actions-menu";
    menu.setAttribute("role", "menu");

    const planItem = document.createElement("button");
    planItem.type = "button";
    planItem.className = "order-actions-item";
    planItem.innerHTML = "<span>Запланировать</span><span aria-hidden=\"true\">⏰</span>";
    planItem.onclick = () => {
      closeOrderActionsMenu();
      openPlanDateModal(game.id, "game");
    };

    const deleteItem = document.createElement("button");
    deleteItem.type = "button";
    deleteItem.className = "order-actions-item order-actions-item--danger";
    deleteItem.innerHTML = "<span>Удалить</span><span aria-hidden=\"true\">🗑️</span>";
    deleteItem.onclick = () => {
      closeOrderActionsMenu();
      openConfirmDeleteGameOrderModal(game.id);
    };

    menu.append(planItem, deleteItem);
    menuBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      toggleOrderActionsMenu(menu, menuBtn);
    });

    actions.appendChild(doneBtn);
    actions.appendChild(menuBtn);
    actions.appendChild(menu);

    const actionsRow = document.createElement("div");
    actionsRow.className = "order-actions-below";
    actionsRow.appendChild(actions);
    wrapper.appendChild(actionsRow);
  }

  return wrapper;
}

function renderGames() {
  const container = document.getElementById("gamesContainer");
  if (!container) return;
  if (typeof gameOrdersLoading !== "undefined" && gameOrdersLoading) {
    return;
  }
  container.innerHTML = "";
  const paginationEl = document.getElementById("gameOrdersPagination");
  const paginationTopEl = document.getElementById("gameOrdersPaginationTop");
  const countEl = document.getElementById("gameOrdersCount");
  const sortedGameOrders = getSortedGameOrders();
  const totalGameOrders = sortedGameOrders.length;
  if (countEl) {
    countEl.textContent = String(totalGameOrders);
  }
  if (totalGameOrders === 0) {
    if (paginationTopEl) paginationTopEl.innerHTML = "";
    if (paginationEl) paginationEl.innerHTML = "";
    renderEmptyState(container, "Заказанных игр пока нет");
    return;
  }
  const totalPages = Math.ceil(totalGameOrders / gameOrdersPerPage);
  if (gameOrdersPage > totalPages) gameOrdersPage = totalPages;
  if (gameOrdersPage < 1) gameOrdersPage = 1;

  const start = (gameOrdersPage - 1) * gameOrdersPerPage;
  const pageItems = sortedGameOrders.slice(start, start + gameOrdersPerPage);

  pageItems.forEach((g) => container.appendChild(createGameCard(g)));
  renderGameOrdersPagination(totalPages);
}

function renderGameOrdersPagination(totalPages) {
  const container = document.getElementById("gameOrdersPagination");
  const containerTop = document.getElementById("gameOrdersPaginationTop");
  if (!container && !containerTop) return;
  if (container) container.innerHTML = "";
  if (containerTop) containerTop.innerHTML = "";
  if (totalPages <= 1) return;

  const handlePageChange = (page) => {
    const targetPage = page;
    const shouldScroll = targetPage !== gameOrdersPage;
    gameOrdersPage = targetPage;
    renderGames();
    if (shouldScroll) {
      const gamesSection = document.getElementById("gamesSection");
      if (gamesSection && typeof gamesSection.scrollIntoView === "function") {
        gamesSection.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  };

  const appendButton = (target, label, page, opts = {}) => {
    if (!target) return;
    const btn = document.createElement("button");
    btn.textContent = label;
    btn.className = opts.class || "page-btn";
    btn.disabled = opts.disabled || false;
    if (opts.active) btn.classList.add("active");
    if (page) {
      btn.onclick = () => handlePageChange(page);
    }
    target.appendChild(btn);
  };

  const addBtn = (label, page, opts = {}) => {
    appendButton(container, label, page, opts);
    appendButton(containerTop, label, page, opts);
  };

  const addEllipsis = () => {
    if (container) {
      const span = document.createElement("span");
      span.textContent = "...";
      span.className = "ellipsis";
      container.appendChild(span);
    }
    if (containerTop) {
      const span = document.createElement("span");
      span.textContent = "...";
      span.className = "ellipsis";
      containerTop.appendChild(span);
    }
  };

  addBtn("«", gameOrdersPage - 1, { disabled: gameOrdersPage === 1 });
  addBtn("1", 1, { active: gameOrdersPage === 1 });

  let start = Math.max(2, gameOrdersPage - 1);
  let end = Math.min(totalPages - 1, gameOrdersPage + 1);

  if (start > 2) {
    addEllipsis();
  }

  for (let i = start; i <= end; i += 1) {
    addBtn(String(i), i, { active: i === gameOrdersPage });
  }

  if (end < totalPages - 1) {
    addEllipsis();
  }

  if (totalPages > 1) {
    addBtn(String(totalPages), totalPages, {
      active: gameOrdersPage === totalPages,
    });
  }

  addBtn("»", gameOrdersPage + 1, {
    disabled: gameOrdersPage === totalPages,
  });
}

function getSortedGameOrders() {
  return gameOrders
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const aHasPlan = Boolean(a.item.planDate);
      const bHasPlan = Boolean(b.item.planDate);

      if (aHasPlan && !bHasPlan) return -1;
      if (!aHasPlan && bHasPlan) return 1;

      if (aHasPlan && bHasPlan) {
        const aDate = new Date(a.item.planDate).getTime();
        const bDate = new Date(b.item.planDate).getTime();

        if (aDate !== bDate) return aDate - bDate;
      }

      return a.index - b.index;
    })
    .map(({ item }) => item);
}

function getFilteredSortedPlayedGames() {
  let result = allPlayedGames.filter((game) =>
    matchesSelectedOrderTypes(game, "games")
  );
  const normalizedQuery = normalizeSearchText(currentGameSearch);

  if (normalizedQuery) {
    const queryDigits = normalizedQuery.replace(/\D+/g, "");
    const useYearSearch = shouldUseYearSearch(normalizedQuery, queryDigits);

    const scored = result.map((game) => {
      let score = 0;

      // Название
      score = Math.max(score, scoreMatch(normalizedQuery, game.title));

      // Жанры
      score = Math.max(
        score,
        scoreMatch(normalizedQuery, game.genres || "") - 10
      );

      // Ник заказчика
      score = Math.max(
        score,
        scoreStrictIdentifierMatch(normalizedQuery, game.orderBy || "") - 5
      );

      // Год
      const yearString = game.year ? String(game.year) : "";
      const normalizedYear = normalizeSearchText(yearString);
      if (
        (normalizedYear && normalizedYear.includes(normalizedQuery)) ||
        (useYearSearch && yearString.includes(queryDigits))
      ) {
        score += 5;
      }

      return { game, searchScore: score };
    });

    result = scored
      .filter((item) => item.searchScore > 0)
      .sort((a, b) => b.searchScore - a.searchScore)
      .map((item) => item.game);
  }
  switch (currentGameSort) {
    case "title":
      result.sort((a, b) =>
        gameSortAscending
          ? a.title.localeCompare(b.title)
          : b.title.localeCompare(a.title)
      );
      break;
    case "year":
      result.sort((a, b) =>
        gameSortAscending ? a.year - b.year : b.year - a.year
      );
      break;
    case "rating":
      result.sort((a, b) =>
        gameSortAscending ? a.rating - b.rating : b.rating - a.rating
      );
      break;
    case "date":
    default:
      result.sort((a, b) => (gameSortAscending ? a.id - b.id : b.id - a.id));
      break;
  }
  return result;
}

function createPlayedGameCard(
  game,
  showActions = isAdmin,
  showRateButton = true,
  options = {}
) {
  const { clickable = false } = options;
  const card = document.createElement("div");
  card.dataset.id = game.id;
  let cardClass = "movie-card";
  const hasPersistentId = typeof game.id === "number" && game.id !== 0;
  if (hasPersistentId && game.rating === 0) cardClass += " rating-low";
  if (hasPersistentId && game.rating === 11) cardClass += " rating-high";
  card.className = cardClass;
  if (clickable) {
    card.classList.add("movie-card--clickable");
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", `Открыть карточку игры: ${game.title}`);
    card.addEventListener("click", (event) => {
      if (shouldIgnoreMovieCardClick(event)) return;
      openGameDetailsModal(game.id);
    });
    card.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      if (shouldIgnoreMovieCardClick(event)) return;
      event.preventDefault();
      openGameDetailsModal(game.id);
    });
  }

  const poster = document.createElement("img");
  poster.src = window.Pupsik.posterUrl(game.poster);
  poster.alt = game.title;
  poster.className = "movie-poster";
  poster.loading = "lazy";
  const placeholder = document.createElement("div");
  placeholder.className = "movie-poster-placeholder";
  placeholder.style.display = "none";
  const placeholderText = document.createElement("span");
  placeholderText.textContent = "Нет постера";
  placeholder.appendChild(placeholderText);
  setupPosterLoading(poster, { placeholder });

  const orderByText =
    game.orderBy && game.orderBy !== "null" ? game.orderBy : "";
  const ribbonClass = ORDER_TYPE_CLASSES[game.orderType];
  let ribbon;
  if (orderByText) {
    ribbon = document.createElement("div");
    ribbon.className = `order-badge ${ribbonClass}`;
    ribbon.textContent = orderByText;
  }

  const info = document.createElement("div");
  info.className = "movie-info";
  const header = document.createElement("div");
  header.className = "movie-header";
  const title = document.createElement("div");
  title.className = "movie-title";
  appendGameTitleWithMode(title, game.title, game.gameMode, "movie-title-text");
  header.appendChild(title);
  info.appendChild(header);

  const genres = document.createElement("div");
  genres.className = "movie-genres";
  genres.textContent = game.genres || "";
  info.appendChild(genres);

  const year = document.createElement("div");
  year.className = "movie-year";
  year.textContent = game.year || "";
  info.appendChild(year);

  const ratingDiv = document.createElement("div");
  ratingDiv.className = "movie-rating";
  const item1 = document.createElement("div");
  item1.className = "rating-item";
  const icon1 = document.createElement("img");
  icon1.src = "images/Pupsik_TV_Icon.webp";
  icon1.alt = "Pupsik Rate";
  const span1 = document.createElement("span");
  span1.textContent = `${game.rating}`;
  item1.appendChild(icon1);
  item1.appendChild(span1);
  item1.addEventListener("mouseenter", (e) => {
    if (!ratingTooltip) return;
    ratingTooltip.textContent = `Оценка Pupsik_ow`;
    ratingTooltip.style.display = "block";
    ratingTooltip.style.left = e.pageX + 10 + "px";
    ratingTooltip.style.top = e.pageY + 10 + "px";
  });
  item1.addEventListener("mousemove", (e) => {
    if (!ratingTooltip) return;
    ratingTooltip.style.left = e.pageX + 10 + "px";
    ratingTooltip.style.top = e.pageY + 10 + "px";
  });
  item1.addEventListener("mouseleave", () => {
    if (!ratingTooltip) return;
    ratingTooltip.style.display = "none";
  });
  ratingDiv.appendChild(item1);

  const userRatingItem = document.createElement("div");
  userRatingItem.className = "rating-item rating-user";
  const userIcon = document.createElement("i");
  userIcon.className = "fa-solid fa-star";
  const userSpan = document.createElement("span");
  userSpan.textContent = game.userRating ?? "-";
  userRatingItem.appendChild(userIcon);
  userRatingItem.appendChild(userSpan);
  const votes = Math.round(game.ratingCount ?? 0);
  userRatingItem.addEventListener("mouseenter", (e) => {
    if (!ratingTooltip) return;
    ratingTooltip.textContent = `Оценок: ${votes}`;
    ratingTooltip.style.display = "block";
    ratingTooltip.style.left = e.pageX + 10 + "px";
    ratingTooltip.style.top = e.pageY + 10 + "px";
  });
  userRatingItem.addEventListener("mousemove", (e) => {
    if (!ratingTooltip) return;
    ratingTooltip.style.left = e.pageX + 10 + "px";
    ratingTooltip.style.top = e.pageY + 10 + "px";
  });
  userRatingItem.addEventListener("mouseleave", () => {
    if (!ratingTooltip) return;
    ratingTooltip.style.display = "none";
  });
  ratingDiv.appendChild(userRatingItem);
  info.appendChild(ratingDiv);

  const footer = document.createElement("div");
  footer.className = "movie-footer";
  const dateDiv = document.createElement("div");
  dateDiv.className = "movie-date";
  dateDiv.textContent = `${formatDate(game.dateAdded)}`;
  footer.appendChild(dateDiv);
  const actions = document.createElement("div");
  actions.className = "movie-actions";
  if (showRateButton) {
    const rateBtn = document.createElement("button");
    rateBtn.className = "btn btn-rate btn-icon";
    rateBtn.textContent = "Оценить";
    if (hasRatedGame(game.id)) {
      rateBtn.disabled = true;
      rateBtn.title = "Вы уже оценили";
    } else {
      rateBtn.onclick = () => openUserRateGameModal(game.id);
    }
    actions.appendChild(rateBtn);
  }
  if (showActions) {
    // Inline editing is handled inside the details modal now.
  }
  if (actions.childElementCount > 0) footer.appendChild(actions);
  info.appendChild(footer);

  card.appendChild(poster);
  if (ribbon) card.appendChild(ribbon);
  card.appendChild(placeholder);
  card.appendChild(info);
  return card;
}

function refreshPlayedGameRateButtons(root = document) {
  const cards = root.querySelectorAll("#gamesGridPlayed .movie-card[data-id]");
  cards.forEach((card) => {
    const button = card.querySelector(".movie-actions .btn-rate");
    if (!button) return;

    const gameId = Number(card.dataset.id);
    const hasRating = hasRatedGame(gameId);

    button.disabled = false;
    button.textContent = hasRating ? "Изменить" : "Оценить";
    button.title = hasRating ? "Изменить свою оценку" : "Оценить";
    button.onclick = () => openUserRateGameModal(gameId);
  });
}

function renderPlayedGames() {
  const grid = document.getElementById("gamesGridPlayed");
  if (!grid) return;
  if (typeof playedGamesLoading !== "undefined" && playedGamesLoading) {
    return;
  }

  const filtered = getFilteredSortedPlayedGames();
  totalGamesPlayed = filtered.length;
  const countEl = document.getElementById("gamesCount");
  if (countEl) countEl.textContent = totalGamesPlayed;
  const start = (gamePage - 1) * gamesPerPage;
  playedGames = filtered.slice(start, start + gamesPerPage);
  recalculateGameUserRatings(playedGames);

  const fragment = document.createDocumentFragment();
  const newElements = new Map();
  const newData = new Map();

  playedGames.forEach((game) => {
    const dataKey = JSON.stringify(game) + isAdmin + hasRatedGame(game.id);
    let card = playedGameCardElements.get(game.id);
    const prevData = playedGameDataMap.get(game.id);
    if (!card || prevData !== dataKey) {
      if (card) card.remove();
      card = createPlayedGameCard(game, isAdmin, true, { clickable: true });
    }
    fragment.appendChild(card);
    newElements.set(game.id, card);
    newData.set(game.id, dataKey);
  });

  grid.replaceChildren(fragment);
  playedGameCardElements = newElements;
  playedGameDataMap = newData;
  refreshPlayedGameRateButtons(grid);

  renderGamesPagination();
}

function renderGamesPagination() {
  const container = document.getElementById("gamesPagination");
  if (!container) return;
  container.innerHTML = "";
  const totalPages = Math.ceil(totalGamesPlayed / gamesPerPage);
  if (totalPages <= 1) return;
  const addBtn = (label, page, opts = {}) => {
    const btn = document.createElement("button");
    btn.textContent = label;
    btn.className = opts.class || "page-btn";
    btn.disabled = opts.disabled || false;
    if (opts.active) btn.classList.add("active");
    if (page)
      btn.onclick = () => {
        gamePage = page;
        renderPlayedGames();
      };
    container.appendChild(btn);
  };
  addBtn("«", gamePage - 1, { disabled: gamePage === 1 });
  addBtn("1", 1, { active: gamePage === 1 });
  let start = Math.max(2, gamePage - 1);
  let end = Math.min(totalPages - 1, gamePage + 1);
  if (start > 2) {
    const span = document.createElement("span");
    span.textContent = "...";
    span.className = "ellipsis";
    container.appendChild(span);
  }
  for (let i = start; i <= end; i++) {
    addBtn(String(i), i, { active: i === gamePage });
  }
  if (end < totalPages - 1) {
    const span = document.createElement("span");
    span.textContent = "...";
    span.className = "ellipsis";
    container.appendChild(span);
  }
  if (totalPages > 1) {
    addBtn(String(totalPages), totalPages, { active: gamePage === totalPages });
  }
  addBtn("»", gamePage + 1, { disabled: gamePage === totalPages });
}

function searchPlayedGames(q) {
  currentGameSearch = q;
  gamePage = 1;
  renderPlayedGames();
}

const debouncedSearchPlayedGames = debounce(searchPlayedGames, 300);

function sortPlayedGames(sort) {
  currentGameSort = sort;
  renderPlayedGames();
}

function toggleGameSortOrder() {
  gameSortAscending = !gameSortAscending;
  const btn = document.getElementById("gameSortOrderBtn");
  if (btn) {
    const img = document.createElement("img");
    img.src = "images/sort_arrow.webp";
    img.alt = "";
    img.className = "sort-arrow";
    if (gameSortAscending) {
      img.classList.add("is-desc");
    }
    btn.replaceChildren(img);
  }
  renderPlayedGames();
}
