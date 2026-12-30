// Loaded on the first opening of roulette or its rules.
const fortuneWinnerModal = document.getElementById('fortuneWinnerModal');

const fortuneWinnerFilmNameEl = document.getElementById(
  'fortuneWinnerFilmName'
);

const fortuneWinnerPosterEl = document.getElementById('fortuneWinnerPoster');

const fortuneWinnerOriginalTitleEl = document.getElementById(
  'fortuneWinnerOriginalTitle'
);

const fortuneWinnerYearEl = document.getElementById('fortuneWinnerYear');

const fortuneWinnerOrderByInput = document.getElementById(
  'fortuneWinnerOrderBy'
);

const fortuneWinnerSaveBtn = document.getElementById('fortuneWinnerSave');

const fortuneWinnerSaveStatusEl = document.getElementById(
  'fortuneWinnerSaveStatus'
);

const fortuneWinnerWatchBtn = document.getElementById('fortuneWinnerWatch');

const fortuneWinnerCancelBtn = document.getElementById('fortuneWinnerCancel');
const fortuneWinnerNewBtn = document.getElementById('fortuneWinnerNew');

let fortuneWinnerMovie = null;

function parseFortuneLabel(label) {
  const originalLabel = (label || '').trim();
  if (!originalLabel) {
    return { originalLabel: '', title: '', originalTitle: '', year: '' };
  }

  const parenthesesValues = Array.from(
    originalLabel.matchAll(/\(([^)]+)\)/g)
  ).map((m) => m[1].trim());
  let year = '';
  let originalTitle = '';

  for (const value of parenthesesValues) {
    if (!year && /^(19|20)\d{2}$/.test(value)) {
      year = value;
    } else if (!originalTitle && value) {
      originalTitle = value;
    }
  }

  const quotedMatch = originalLabel.match(/«([^»]+)»/);
  if (!originalTitle && quotedMatch) {
    originalTitle = quotedMatch[1].trim();
  }

  let base = originalLabel;
  if (year) {
    const yearRegex = new RegExp(`\\b${year}\\b`, 'g');
    base = base.replace(yearRegex, ' ');
  }

  base = base.replace(/[()«»"]/g, ' ');

  if (!originalTitle) {
    const pipeParts = base
      .split('|')
      .map((part) => part.trim())
      .filter(Boolean);
    if (pipeParts.length > 1) {
      originalTitle = pipeParts.slice(1).join(' ');
      base = pipeParts[0];
    }
  } else {
    base = base.split('|')[0];
  }

  if (!originalTitle) {
    const slashParts = base
      .split('/')
      .map((part) => part.trim())
      .filter(Boolean);
    if (slashParts.length > 1) {
      originalTitle = slashParts.slice(1).join(' ');
      base = slashParts[0];
    }
  } else {
    base = base.split('/')[0];
  }

  const dashParts = base
    .split(/\s[-–—]\s/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (dashParts.length > 1) {
    if (!originalTitle) {
      originalTitle = dashParts.slice(1).join(' ');
    }
    base = dashParts[0];
  }

  base = base.replace(/\s+/g, ' ').trim();

  return {
    originalLabel,
    title: base || originalLabel,
    originalTitle,
    year,
  };
}

function findFortuneMovieMatch(parsed, candidateList = null) {
  const candidates = candidateList
    ? [...candidateList]
    : [...watchlist, ...allMovies];
  if (!candidates.length) {
    return null;
  }

  const normalizedTitle = normalizeFortuneText(parsed.title);
  const normalizedOriginal = normalizeFortuneText(parsed.originalTitle);
  const normalizedLabel = normalizeFortuneText(parsed.originalLabel);
  const targetYear = parsed.year;

  let best = null;
  let bestScore = -Infinity;

  candidates.forEach((movie) => {
    const movieTitle = normalizeFortuneText(movie.title);
    const movieOriginal = normalizeFortuneText(
      movie.originalTitle || movie.original_title || ''
    );
    const movieYear = extractYearValue(movie.year);
    let score = 0;

    if (normalizedTitle && movieTitle) {
      if (movieTitle === normalizedTitle) {
        score += 6;
      } else if (
        containsNormalizedPhrase(movieTitle, normalizedTitle) ||
        containsNormalizedPhrase(normalizedTitle, movieTitle)
      ) {
        score += 3;
      } else if (
        normalizedLabel &&
        containsNormalizedPhrase(normalizedLabel, movieTitle)
      ) {
        score += 2;
      }
    }

    if (normalizedOriginal && movieOriginal) {
      if (movieOriginal === normalizedOriginal) {
        score += 5;
      } else if (
        containsNormalizedPhrase(movieOriginal, normalizedOriginal) ||
        containsNormalizedPhrase(normalizedOriginal, movieOriginal)
      ) {
        score += 2;
      } else if (
        normalizedLabel &&
        containsNormalizedPhrase(normalizedLabel, movieOriginal)
      ) {
        score += 2;
      }
    } else if (
      !normalizedTitle &&
      normalizedLabel &&
      movieOriginal &&
      containsNormalizedPhrase(normalizedLabel, movieOriginal)
    ) {
      score += 2;
    }

    if (
      !normalizedTitle &&
      normalizedLabel &&
      movieTitle &&
      containsNormalizedPhrase(normalizedLabel, movieTitle)
    ) {
      score += 2;
    }

    if (targetYear) {
      if (movieYear && movieYear === targetYear) {
        score += 3;
      } else if (
        movieYear &&
        Math.abs(Number(movieYear) - Number(targetYear)) <= 1
      ) {
        score += 1;
      } else if (movieYear) {
        score -= 2;
      }
    } else if (movieYear && parsed.originalLabel.includes(movieYear)) {
      score += 1;
    }

    if (score > bestScore) {
      bestScore = score;
      best = movie;
    }
  });

  const MIN_SCORE = 5;
  return bestScore >= MIN_SCORE ? best : null;
}

function buildFortuneWinnerMovie(label) {
  const parsed = parseFortuneLabel(label);
  const match = findFortuneMovieMatch(parsed);
  const year = extractYearValue(match?.year) || parsed.year;
  const title = (match?.title || parsed.title || label || '').trim();
  const originalTitle = (
    match?.originalTitle ||
    match?.original_title ||
    parsed.originalTitle ||
    ''
  ).trim();

  const kinopoiskId =
    getStoredFortuneKinopoiskId(label) ||
    getKinopoiskIdFromMovie(match) ||
    extractKinopoiskIdFromValue(parsed.originalLabel) ||
    extractKinopoiskIdFromValue(label);

  return {
    label,
    title: title || label,
    originalTitle,
    year,
    kinopoiskId: kinopoiskId || null,
    match: match || null,
  };
}

function getFortuneWinnerMetadata(label) {
  const normalizedLabel = (label || '').trim();
  if (!normalizedLabel || typeof fortuneItemMetadata === 'undefined') {
    return {};
  }

  return fortuneItemMetadata.get(normalizedLabel) || {};
}

function getFortuneWinnerPosterSource(candidate) {
  if (!candidate) {
    return null;
  }

  return (
    candidate.poster ||
    candidate.posterUrlPreview ||
    candidate.posterUrl ||
    candidate.coverUrl ||
    candidate.cover ||
    candidate.img ||
    candidate.image ||
    candidate.preview ||
    null
  );
}

function resolveFortuneWinnerPoster(movie) {
  if (!movie) {
    return DEFAULT_POSTER_PLACEHOLDER;
  }

  const metadata = getFortuneWinnerMetadata(movie.label);
  const sources = [metadata.movie, movie.match, movie];

  const poster = sources
    .map((candidate) => getFortuneWinnerPosterSource(candidate))
    .find(Boolean);

  return poster || DEFAULT_POSTER_PLACEHOLDER;
}

function getStoredFortuneKinopoiskId(label) {
  const normalizedLabel = (label || '').trim();
  if (!normalizedLabel || typeof fortuneItemMetadata === 'undefined') {
    return null;
  }

  const metadata = fortuneItemMetadata.get(normalizedLabel);
  return metadata?.kinopoiskId || null;
}

async function resolveFortuneMovieKinopoiskId(movie) {
  if (!movie) {
    return null;
  }

  const directId = getKinopoiskIdFromMovie(movie);
  if (directId) {
    movie.kinopoiskId = directId;
    return directId;
  }

  if (movie.match) {
    const matchId = getKinopoiskIdFromMovie(movie.match);
    if (matchId) {
      movie.kinopoiskId = matchId;
      return matchId;
    }
  }

  if (!KINOPOISK_API_KEY) {
    return null;
  }

  try {
    const film = await fetchKinopoiskFilm(
      movie.title,
      movie.year,
      movie.originalTitle
    );
    const filmId = extractKinopoiskIdFromValue(film?.filmId);
    if (filmId) {
      movie.kinopoiskId = filmId;
      return filmId;
    }
  } catch (err) {
    console.error('Failed to resolve Kinopoisk ID for fortune winner', err);
  }

  return null;
}

function resolveFortuneWinnerValue(...values) {
  for (const value of values) {
    if (value === null || value === undefined) {
      continue;
    }

    if (Array.isArray(value)) {
      const normalizedArray = value
        .map((item) => String(item || '').trim())
        .filter(Boolean);
      if (normalizedArray.length) {
        return normalizedArray.join(', ');
      }
      continue;
    }

    const normalizedValue = String(value).trim();
    if (normalizedValue) {
      return normalizedValue;
    }
  }

  return '';
}

function buildFortuneWinnerOrderData(orderBy) {
  if (!fortuneWinnerMovie) {
    return null;
  }

  const metadata = getFortuneWinnerMetadata(fortuneWinnerMovie.label);
  const metadataMovie = metadata.movie || {};
  const matchedMovie = fortuneWinnerMovie.match || {};
  const metadataGenres = Array.isArray(metadataMovie.genres)
    ? metadataMovie.genres.map((item) => item?.genre).filter(Boolean)
    : [];
  const metadataCountries = Array.isArray(metadataMovie.countries)
    ? metadataMovie.countries.map((item) => item?.country).filter(Boolean)
    : [];

  const title = resolveFortuneWinnerValue(
    fortuneWinnerMovie.title,
    matchedMovie.title,
    metadataMovie.title,
    fortuneWinnerMovie.label
  );
  if (!title) {
    return null;
  }

  return {
    title,
    originalTitle: resolveFortuneWinnerValue(
      fortuneWinnerMovie.originalTitle,
      matchedMovie.originalTitle,
      matchedMovie.original_title,
      metadataMovie.originalTitle,
      metadataMovie.original_title,
      metadataMovie.nameEn,
      metadataMovie.nameOriginal
    ),
    year: resolveFortuneWinnerValue(
      fortuneWinnerMovie.year,
      matchedMovie.year,
      metadataMovie.year
    ),
    kinopoiskId:
      fortuneWinnerMovie.kinopoiskId ||
      metadata.kinopoiskId ||
      getKinopoiskIdFromMovie(metadataMovie) ||
      getKinopoiskIdFromMovie(matchedMovie) ||
      null,
    imdbId:
      resolveFortuneWinnerValue(
        metadata.imdbId,
        fortuneWinnerMovie.imdbId,
        matchedMovie.imdbId,
        matchedMovie.imdb_id,
        metadataMovie.imdbId,
        metadataMovie.imdb_id
      ) || null,
    kpRating:
      resolveFortuneWinnerValue(
        matchedMovie.kpRating,
        matchedMovie.rating_OMDB,
        matchedMovie.rating,
        metadataMovie.rating,
        metadataMovie.ratingKinopoisk
      ) || '-',
    poster: resolveFortuneWinnerPoster(fortuneWinnerMovie),
    genres: resolveFortuneWinnerValue(
      matchedMovie.genre,
      matchedMovie.genres,
      metadataMovie.genre,
      metadataGenres
    ),
    description: resolveFortuneWinnerValue(
      matchedMovie.description,
      metadataMovie.description,
      metadataMovie.shortDescription
    ),
    country: resolveFortuneWinnerValue(
      matchedMovie.country,
      metadataMovie.country,
      metadataCountries
    ),
    actors: Array.isArray(matchedMovie.actors)
      ? matchedMovie.actors
      : Array.isArray(metadataMovie.actors)
        ? metadataMovie.actors
        : [],
    director: resolveFortuneWinnerValue(
      matchedMovie.director,
      metadataMovie.director
    ),
    orderBy: String(orderBy || '').trim(),
    orderType: ROULETTE_ORDER_TYPE,
    length:
      resolveFortuneWinnerValue(
        matchedMovie.length,
        metadataMovie.length,
        metadataMovie.filmLength
      ) || null,
  };
}

function setRoulettePoster(img, movie) {
  const fallback = window.Pupsik.assetUrl('images/roulette-poster.svg');
  const poster = resolveFortuneWinnerPoster(movie);
  img.onerror = () => {
    img.onerror = null;
    img.src = fallback;
  };
  img.src =
    poster === DEFAULT_POSTER_PLACEHOLDER
      ? fallback
      : window.Pupsik.posterUrl(poster);
}

function celebrateRouletteWinner() {
  const container = fortuneWinnerModal.querySelector('.fortune-confetti');
  container.replaceChildren();
  if (
    !container.animate ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
    return;

  const colors = ['#ffda83', '#fff1be', '#fb749d', '#70ddff', '#be99ff'];
  // Two short bursts from the sides leave the title and controls legible.
  for (let i = 0; i < 80; i++) {
    const piece = document.createElement('i');
    const side = i % 2 ? 1 : -1;
    const distance = 6 + ((i * 13) % 46);
    const height = 50 + ((i * 17) % 50);
    piece.style.background = colors[i % colors.length];
    piece.style.left = side > 0 ? '0' : '100%';
    container.appendChild(piece);
    const flight = piece.animate(
      [
        { transform: 'translate(0,0)', easing: 'cubic-bezier(.15,.55,.4,1)' },
        {
          transform: `translate(${side * distance * 0.65}vw, -${height}vh) rotate(250deg) rotateY(230deg)`,
          offset: 0.38,
          easing: 'cubic-bezier(.4,0,.7,.5)',
        },
        {
          transform: `translate(${side * distance}vw, 32vh) rotate(820deg) rotateY(700deg)`,
        },
      ],
      { duration: 2000 + ((i * 137) % 1300), delay: (i * 43) % 360 }
    );
    flight.onfinish = () => piece.remove();
  }
}

function showFortuneWinnerModal(label) {
  if (!fortuneWinnerModal || !label) {
    return;
  }

  fortuneWinnerMovie = buildFortuneWinnerMovie(label);
  rouletteLastWinner = '';
  rouletteAutofillActive = false;
  toggleRouletteAutofillVisibility(false);
  persistRouletteLastWinner(null);

  const metadata = getFortuneWinnerMetadata(label).movie || {};
  fortuneWinnerMovie.originalTitle ||=
    metadata.nameEn || metadata.nameOriginal || '';
  fortuneWinnerFilmNameEl.textContent = fortuneWinnerMovie.title;
  setRoulettePoster(fortuneWinnerPosterEl, fortuneWinnerMovie);
  const ratingEl = document.getElementById('fortuneWinnerRating');
  const rating = Number(
    metadata.ratingKinopoisk ||
      metadata.rating ||
      fortuneWinnerMovie.match?.kpRating
  );
  ratingEl.hidden = !(rating > 0 && rating <= 10);
  ratingEl.textContent = ratingEl.hidden ? '' : '★ ' + rating.toFixed(1);
  ratingEl.setAttribute(
    'aria-label',
    'Рейтинг Кинопоиска ' + ratingEl.textContent
  );

  const normalizedTitle = normalizeFortuneText(fortuneWinnerMovie.title);
  const normalizedOriginal = normalizeFortuneText(
    fortuneWinnerMovie.originalTitle
  );

  const shouldShowOriginalTitle =
    fortuneWinnerMovie.originalTitle &&
    normalizedOriginal &&
    normalizedOriginal !== normalizedTitle;

  if (fortuneWinnerOriginalTitleEl) {
    if (shouldShowOriginalTitle) {
      fortuneWinnerOriginalTitleEl.textContent =
        fortuneWinnerMovie.originalTitle;
      fortuneWinnerOriginalTitleEl.style.display = 'block';
    } else {
      fortuneWinnerOriginalTitleEl.textContent = '';
      fortuneWinnerOriginalTitleEl.style.display = 'none';
    }
  }

  if (fortuneWinnerYearEl) {
    if (fortuneWinnerMovie.year) {
      fortuneWinnerYearEl.textContent = fortuneWinnerMovie.year;
      fortuneWinnerYearEl.style.display = 'inline-flex';
    } else {
      fortuneWinnerYearEl.textContent = '';
      fortuneWinnerYearEl.style.display = 'none';
    }
  }

  const modalAudioPlayer = document.getElementById('audioPlayer');
  if (modalAudioPlayer && !modalAudioPlayer.paused) {
    modalAudioPlayer.pause();
    modalAudioPlayer.currentTime = 0;
  }

  if (fortuneWinnerOrderByInput) {
    fortuneWinnerOrderByInput.value = '';
  }
  if (fortuneWinnerSaveStatusEl) {
    fortuneWinnerSaveStatusEl.textContent = '';
  }

  playVictoryTheme();
  fortuneWinnerModal.style.display = 'flex';
  fortuneWinnerModal.scrollTop = 0;
  celebrateRouletteWinner();
  const initialFocus = window.matchMedia('(pointer: coarse)').matches
    ? fortuneWinnerCancelBtn
    : fortuneWinnerOrderByInput;
  initialFocus?.focus({ preventScroll: true });
}

function closeFortuneWinnerModal() {
  stopVictoryTheme();
  fortuneWinnerModal.querySelector('.fortune-confetti').replaceChildren();
  fortuneWinnerMovie = null;
  if (fortuneWinnerFilmNameEl) {
    fortuneWinnerFilmNameEl.textContent = '';
  }
  if (fortuneWinnerOriginalTitleEl) {
    fortuneWinnerOriginalTitleEl.textContent = '';
    fortuneWinnerOriginalTitleEl.style.display = '';
  }
  if (fortuneWinnerYearEl) {
    fortuneWinnerYearEl.textContent = '';
    fortuneWinnerYearEl.style.display = '';
  }
  if (fortuneWinnerPosterEl) {
    fortuneWinnerPosterEl.onerror = null;
    fortuneWinnerPosterEl.removeAttribute('src');
  }
  if (fortuneWinnerOrderByInput) {
    fortuneWinnerOrderByInput.value = '';
  }
  if (fortuneWinnerSaveStatusEl) {
    fortuneWinnerSaveStatusEl.textContent = '';
  }
  closeModal('fortuneWinnerModal');
}

if (fortuneWinnerWatchBtn) {
  fortuneWinnerWatchBtn.addEventListener('click', async () => {
    stopVictoryTheme();

    if (!fortuneWinnerMovie) {
      return;
    }

    const watchOrder = buildFortuneWinnerOrderData(
      fortuneWinnerOrderByInput?.value || ''
    ) || {
      title: fortuneWinnerMovie.title || fortuneWinnerMovie.label || '',
      kinopoiskId: null,
      poster: resolveFortuneWinnerPoster(fortuneWinnerMovie),
    };

    const resolvedKinopoiskId =
      getStoredFortuneKinopoiskId(fortuneWinnerMovie.label) ||
      getKinopoiskIdFromMovie(fortuneWinnerMovie) ||
      getKinopoiskIdFromMovie(fortuneWinnerMovie.match) ||
      fortuneWinnerMovie.kinopoiskId ||
      (await resolveFortuneMovieKinopoiskId(fortuneWinnerMovie));

    if (resolvedKinopoiskId) {
      watchOrder.kinopoiskId = resolvedKinopoiskId;
    }

    closeFortuneWinnerModal();

    if (typeof openOrderOnReyohoho === 'function') {
      await openOrderOnReyohoho(watchOrder);
    }
  });
}

if (fortuneWinnerCancelBtn) {
  fortuneWinnerCancelBtn.addEventListener('click', () => {
    closeFortuneWinnerModal();
  });
}

fortuneWinnerNewBtn?.addEventListener('click', () => {
  closeFortuneWinnerModal();
  fortuneWheelApi?.clear();
  fortuneItemInput?.focus();
});

fortuneWinnerModal?.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !event.defaultPrevented)
    closeFortuneWinnerModal();
  if (event.key !== 'Tab') return;
  const last = fortuneWinnerNewBtn.disabled
    ? fortuneWinnerWatchBtn
    : fortuneWinnerNewBtn;
  if (event.shiftKey && document.activeElement === fortuneWinnerCancelBtn) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    fortuneWinnerCancelBtn.focus();
  }
});

if (fortuneWinnerSaveBtn) {
  fortuneWinnerSaveBtn.addEventListener('click', async () => {
    if (!fortuneWinnerMovie || !fortuneWinnerOrderByInput) {
      return;
    }

    const orderBy = fortuneWinnerOrderByInput.value.trim();
    if (!orderBy) {
      fortuneWinnerOrderByInput.reportValidity();
      fortuneWinnerOrderByInput.focus();
      return;
    }

    if (fortuneWinnerSaveStatusEl) {
      fortuneWinnerSaveStatusEl.textContent = '';
    }

    const originalButtonText = fortuneWinnerSaveBtn.textContent;
    fortuneWinnerSaveBtn.disabled = true;
    fortuneWinnerNewBtn.disabled = true;
    fortuneWinnerSaveBtn.textContent = 'Сохраняем...';

    try {
      const resolvedKinopoiskId =
        (await resolveFortuneMovieKinopoiskId(fortuneWinnerMovie)) ||
        fortuneWinnerMovie.kinopoiskId ||
        null;

      if (fortuneWinnerMovie.match?.id) {
        fortuneWinnerMovie.match = await ensureCatalogItemDetails('movies', fortuneWinnerMovie.match.id);
      }
      const orderData = buildFortuneWinnerOrderData(orderBy);
      if (!orderData) {
        throw new Error('Fortune winner order data is incomplete');
      }

      if (resolvedKinopoiskId) {
        orderData.kinopoiskId = resolvedKinopoiskId;
      }

      await loadFeature('admin');
      if (typeof saveMovieOrder !== 'function') {
        throw new Error('saveMovieOrder is not available');
      }

      const result = await saveMovieOrder(orderData);
      if (result?.ok) {
        fortuneWinnerSaveBtn.blur();
        if (fortuneWinnerSaveStatusEl) {
          fortuneWinnerSaveStatusEl.textContent =
            'Фильм сохранён в список заказанных.';
        }
      }
    } catch (err) {
      console.error('Failed to save roulette winner to watchlist', err);
      alert(
        'Не удалось сохранить победивший фильм в заказанные. Попробуйте ещё раз.'
      );
    } finally {
      fortuneWinnerSaveBtn.disabled = false;
      fortuneWinnerNewBtn.disabled = false;
      fortuneWinnerSaveBtn.textContent = originalButtonText;
    }
  });
}

const musicMenu = document.getElementById('musicMenu');

const musicMenuButton = document.getElementById('musicMenuButton');

const closeMusicMenu = document.getElementById('closeMusicMenu');

const collapseMusicMenuButton = document.getElementById('collapseMusicMenu');

const musicMenuCollapseInertTargets = musicMenu
  ? Array.from(musicMenu.querySelectorAll('[data-menu-collapse-inert]'))
  : [];

const rulesPanel = document.getElementById('rulesPanel');

const rulesPanelToggleButton = document.getElementById(
  'rulesPanelToggleButton'
);

const collapseRulesPanel = document.getElementById('collapseRulesPanel');

const musicList = document.getElementById('musicList');

const audioPlayer = document.getElementById('audioPlayer');

const playPauseBtn = document.getElementById('playPauseBtn');

const loopBtn = document.getElementById('loopBtn');

const volumeSlider = document.getElementById('volumeSlider');

const volumeValue = document.getElementById('volumeValue');

const fortuneTipButton = document.getElementById('fortuneTipButton');

const fortuneTipAudio = document.getElementById('fortuneTipAudio');

const fortuneSuggestionsContainer = document.getElementById(
  'fortuneSuggestionsContainer'
);

const fortuneSuggestionsButton = document.getElementById(
  'fortuneSuggestionsButton'
);

const fortuneSuggestionsBadge = document.getElementById(
  'fortuneSuggestionsCount'
);

const fortuneSuggestionsDropdown = document.getElementById(
  'fortuneSuggestionsDropdown'
);

const fortuneSuggestionsList = document.getElementById(
  'fortuneSuggestionsList'
);

const fortuneSuggestionsEmpty = document.getElementById(
  'fortuneSuggestionsEmpty'
);

const fortuneSuggestionsClose = document.getElementById(
  'fortuneSuggestionsClose'
);

const FORTUNE_SUGGESTIONS_POLL_INTERVAL = 3000;

const FORTUNE_SUGGESTIONS_ENABLED = false;

const MUSIC_MENU_COLLAPSED_LIMIT_SELECTORS = [
  '.movies-list-wrap',
  '.movies-page',
  '.movies-content',
  '.left-panel',
  '.main-content',
];

const MUSIC_MENU_COLLAPSED_LIMIT_OFFSET = 10;

const fortuneSuggestionsState = {
  pollTimerId: null,
  isFetching: false,
  items: [],
  lastFetch: 0,
  dropdownOpen: false,
  signature: null,
  initialized: false,
  pendingIds: new Set(),
  highlightIds: null,
  notifyNewItems: false,
};

let fortuneSuggestionsSupabaseErrorLogged = false;

let fortuneWheelApi = null;

let rulesPanelManuallyCollapsed = false;

let rulesPanelStandaloneOpen = false;

const fortuneAutoResultsContainer = document.getElementById(
  'fortuneAutoResultsContainer'
);

const fortuneAutoResults = document.getElementById('fortuneAutoResults');

const fortuneMovieModal = document.getElementById('fortuneMovieModal');

const fortuneMovieContent = fortuneMovieModal?.querySelector(
  '.fortune-movie-modal'
);

const fortuneMovieClose = document.getElementById('fortuneMovieClose');

const fortuneMoviePreview = document.getElementById('fortuneMoviePreview');

const fortuneMovieCancel = document.getElementById('fortuneMovieCancel');

const fortuneMovieDelete = document.getElementById('fortuneMovieDelete');

const fortuneParentGuideStatus = document.getElementById(
  'fortuneParentGuideStatus'
);

const fortuneParentGuideImdbLink = document.getElementById(
  'fortuneParentGuideImdbLink'
);

const fortuneParentGuideContent = document.getElementById(
  'fortuneParentGuideContent'
);

const fortuneParentGuideSections = {
  sexAndNudity: document.getElementById('fortuneParentGuideSexSection'),
};

const fortuneParentGuideLists = {
  sexAndNudity: document.getElementById('fortuneParentGuideSex'),
};

const fortuneStudioSection = document.getElementById('fortuneStudio');

const fortuneStudioList = document.getElementById('fortuneStudioList');

const fortuneStudioLink = document.getElementById('fortuneStudioLink');

const fortuneStudioStatus = document.getElementById('fortuneStudioStatus');

let fortuneParentGuideRequestId = 0;

let fortuneCurrentParentGuideData = null;

const fortuneItemInput = document.getElementById('fortuneItemInput');

let fortuneKpResults = [];

let selectedFortuneKPMovie = null;

let selectedFortuneLabel = null;

const fortuneItemMetadata = new Map();

const fortuneParentGuideLoads = new Map();

const fortuneTimings = document.getElementById('fortuneTimings');

const fortuneTimingsStatus = document.getElementById('fortuneTimingsStatus');

const fortuneTimingsList = document.getElementById('fortuneTimingsList');

const fortuneTimingsAuthor = document.getElementById('fortuneTimingsAuthor');

const orderTimings = document.getElementById('orderTimings');

const fortuneTimingsLoads = new Map();

const fortuneStudioLoads = new Map();

let preloadFortuneStudioInfo;

let fortuneBanwords = [];

function updateMusicMenuCollapsedLimit() {
  if (!musicMenu) {
    return;
  }

  const boundaryElement = MUSIC_MENU_COLLAPSED_LIMIT_SELECTORS.map((selector) =>
    document.querySelector(selector)
  ).find(Boolean);

  if (!boundaryElement) {
    document.documentElement.style.removeProperty(
      '--music-menu-collapsed-limit'
    );
    musicMenu.style.removeProperty('--music-menu-collapsed-limit');
    return;
  }

  const boundaryLeft = boundaryElement.getBoundingClientRect().left;
  const limit = Math.max(0, boundaryLeft - MUSIC_MENU_COLLAPSED_LIMIT_OFFSET);
  const limitValue = `${limit}px`;
  document.documentElement.style.setProperty(
    '--music-menu-collapsed-limit',
    limitValue
  );
  musicMenu.style.setProperty('--music-menu-collapsed-limit', limitValue);
}

function escapeRegExp(str = '') {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

let fortuneBanwordsLoadPromise = null;

function normalizeFortuneBanwords(words = []) {
  return Array.isArray(words)
    ? Array.from(
        new Set(
          words
            .map((word) => (word || '').toString().toLowerCase().trim())
            .filter(Boolean)
        )
      )
    : [];
}

function updateFortuneBanwordMatchers(words = []) {
  fortuneBanwords = normalizeFortuneBanwords(words);

  const pattern = fortuneBanwords.map(escapeRegExp).join('|');

  fortuneBanwordRegex =
    pattern.length > 0 ? new RegExp(`(${pattern})`, 'i') : null;

  fortuneBanwordHighlightRegex =
    pattern.length > 0 ? new RegExp(`(${pattern})`, 'gi') : null;
}

updateFortuneBanwordMatchers();

function setFortuneItemMetadata(label, metadata = {}) {
  const normalizedLabel = (label || '').trim();
  if (!normalizedLabel) {
    return;
  }

  const previous = fortuneItemMetadata.get(normalizedLabel) || {};
  const normalizedMetadata = { ...previous };

  [
    'imdbId',
    'kinopoiskId',
    'movie',
    'parentGuide',
    'parentGuideStatus',
    'parentGuideError',
    'timingsText',
    'timingsGroups',
    'timingsStatus',
    'timingsError',
    'timingsAuthor',
    'studioInfo',
    'studioInfoStatus',
    'studioInfoError',
  ].forEach((key) => {
    if (Object.prototype.hasOwnProperty.call(metadata, key)) {
      normalizedMetadata[key] = metadata[key];
    }
  });

  delete normalizedMetadata.contentWarning;

  const hasData = Object.values(normalizedMetadata).some(
    (value) => value !== undefined && value !== null && value !== ''
  );

  if (hasData) {
    fortuneItemMetadata.set(normalizedLabel, normalizedMetadata);
  } else {
    fortuneItemMetadata.delete(normalizedLabel);
  }

  if (selectedFortuneLabel === normalizedLabel) {
    updateFortuneParentGuideImdbLink(normalizedMetadata.imdbId || null);
  }
}

function updateFortuneParentGuideImdbLink(imdbId) {
  setParentGuideImdbLinkState(fortuneParentGuideImdbLink, imdbId);
}

function hasFortuneBanwordInText(text = '') {
  if (!fortuneBanwordRegex) {
    return false;
  }

  const normalizedText = (text || '').toString();
  if (!normalizedText) {
    return false;
  }

  return fortuneBanwordRegex.test(normalizedText);
}

function computeFortuneContentWarning(metadata = {}) {
  const parentGuideSections = metadata?.parentGuide?.original || {};
  const parentGuideText = Object.values(parentGuideSections)
    .filter((items) => Array.isArray(items))
    .flat()
    .map((item) => (item || '').toString())
    .join(' ');

  if (hasFortuneBanwordInText(parentGuideText)) {
    return true;
  }

  const timingsText = (
    Array.isArray(metadata.timingsGroups) ? metadata.timingsGroups : []
  )
    .map((group) => (group?.text || '').toString())
    .join(' ');

  return hasFortuneBanwordInText(timingsText);
}

function refreshFortuneBanwordHighlights() {
  if (fortuneParentGuideContent) {
    fortuneParentGuideContent
      .querySelectorAll('.fortune-parent-guide__list li')
      .forEach((item) => {
        const text = (item?.textContent || '').trim();
        if (text) {
          item.innerHTML = highlightFortuneBanwords(text);
        }
      });
  }

  if (fortuneTimingsList) {
    fortuneTimingsList
      .querySelectorAll('.fortune-timings__raw')
      .forEach((node) => {
        const text = normalizeFortuneTimingsText(node?.textContent || '');
        node.innerHTML = highlightFortuneBanwords(text);
      });
  }
}

function parseFortuneBanwordsString(raw = '') {
  return (raw || '')
    .split(/\s+/)
    .map((word) => word.toLowerCase().trim())
    .filter(Boolean);
}

async function loadFortuneBanwordsFromSettings() {
  if (fortuneBanwordsLoadPromise) {
    return fortuneBanwordsLoadPromise;
  }

  fortuneBanwordsLoadPromise = (async () => {
    let client = null;

    try {
      client = await waitForSupabaseClient();
    } catch (err) {
      console.error('Supabase client is not available for banwords', err);
    }

    if (!client) {
      updateFortuneBanwordMatchers([]);
      return fortuneBanwords;
    }

    try {
      const { data, error } = await client
        .from('settings')
        .select('banwords')
        .order('id', { ascending: true });

      if (error) throw error;

      const rows = Array.isArray(data) ? data : [];
      const rowWithBanwords =
        rows.find((row) => (row?.banwords || '').trim()) || rows[0] || null;
      const banwordsText = rowWithBanwords?.banwords || '';

      updateFortuneBanwordMatchers(parseFortuneBanwordsString(banwordsText));
      refreshFortuneBanwordHighlights();

      return fortuneBanwords;
    } catch (err) {
      console.error('Failed to load fortune banwords', err);
      globalThis.PupsikProblems?.report(
        'roulette-rules',
        'Не удалось загрузить ограничения рулетки. Список ограничений может быть неполным.',
        err,
        { type: 'warning' }
      );
      updateFortuneBanwordMatchers([]);
      return fortuneBanwords;
    }
  })();

  return fortuneBanwordsLoadPromise.finally(() => {
    fortuneBanwordsLoadPromise = null;
  });
}

loadFortuneBanwordsFromSettings().catch((err) => {
  console.error('Unexpected error initializing fortune banwords', err);
});

function setFortuneAutocompleteVisible(isOpen) {
  if (!fortuneAutoResultsContainer) return;

  fortuneAutoResultsContainer.style.display = isOpen ? 'block' : 'none';
  fortuneAutoResultsContainer.classList.toggle(
    'fortune-autocomplete--open',
    Boolean(isOpen)
  );
  fortuneAutoResultsContainer.setAttribute(
    'aria-expanded',
    isOpen ? 'true' : 'false'
  );
}

if (audioPlayer) {
  audioPlayer.loop = true;
}

if (playPauseBtn && audioPlayer) {
  playPauseBtn.addEventListener('click', () => {
    if (audioPlayer.paused) {
      audioPlayer.play().catch(() => {});
    } else {
      audioPlayer.pause();
    }
  });

  audioPlayer.addEventListener('play', () => {
    playPauseBtn.innerHTML = '<i class="fa-solid fa-pause"></i>';
  });

  audioPlayer.addEventListener('pause', () => {
    playPauseBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
  });
}

if (loopBtn && audioPlayer) {
  loopBtn.classList.add('active');
  loopBtn.addEventListener('click', () => {
    audioPlayer.loop = !audioPlayer.loop;
    loopBtn.classList.toggle('active', audioPlayer.loop);
  });
}

if (volumeSlider && audioPlayer) {
  const updateVolumeText = () => {
    if (volumeValue) {
      volumeValue.textContent = Math.round(audioPlayer.volume * 100) + '%';
    }
  };

  const updateFromSlider = () => {
    audioPlayer.volume = parseFloat(volumeSlider.value);
    updateVolumeText();
  };

  const sliderValue = parseFloat(volumeSlider.value);
  if (!Number.isNaN(sliderValue)) {
    audioPlayer.volume = sliderValue;
  } else {
    audioPlayer.volume = 0.3;
    volumeSlider.value = '0.3';
  }

  volumeSlider.addEventListener('input', updateFromSlider);

  audioPlayer.addEventListener('volumechange', () => {
    volumeSlider.value = String(audioPlayer.volume);
    updateVolumeText();
  });

  volumeSlider.value = String(audioPlayer.volume);
  updateVolumeText();
}

const syncRulesPanelToggleButton = () => {
  if (!rulesPanelToggleButton) return;
  const isActive =
    rulesPanelStandaloneOpen &&
    rulesPanel &&
    rulesPanel.classList.contains('open');
  const panelIsOpen = !!(rulesPanel && rulesPanel.classList.contains('open'));
  const label = isActive ? 'Скрыть правила' : 'Показать правила';

  rulesPanelToggleButton.classList.toggle('is-active', isActive);
  rulesPanelToggleButton.classList.toggle('is-hidden', panelIsOpen);
  rulesPanelToggleButton.setAttribute(
    'aria-pressed',
    isActive ? 'true' : 'false'
  );
  rulesPanelToggleButton.setAttribute('aria-label', label);
  rulesPanelToggleButton.setAttribute('title', label);
};

const updateRulesPanelState = () => {
  if (!rulesPanel) {
    syncRulesPanelToggleButton();
    return;
  }

  const menuIsOpen = musicMenu ? musicMenu.classList.contains('open') : false;
  const menuIsCollapsed = musicMenu
    ? musicMenu.classList.contains('collapsed')
    : false;
  const shouldOpenFromMenu =
    menuIsOpen && !menuIsCollapsed && !rulesPanelManuallyCollapsed;
  const shouldOpen = shouldOpenFromMenu || rulesPanelStandaloneOpen;

  rulesPanel.classList.toggle('open', shouldOpen);
  rulesPanel.classList.toggle(
    'rules-panel--standalone',
    shouldOpen && rulesPanelStandaloneOpen
  );
  rulesPanel.setAttribute('aria-hidden', shouldOpen ? 'false' : 'true');

  if (!shouldOpen) {
    rulesPanelStandaloneOpen = false;
    rulesPanel.classList.remove('rules-panel--standalone');
  }

  syncRulesPanelToggleButton();
};

if (rulesPanelToggleButton) {
  rulesPanelToggleButton.addEventListener('click', () => {
    const isActive =
      rulesPanelStandaloneOpen &&
      rulesPanel &&
      rulesPanel.classList.contains('open');

    rulesPanelStandaloneOpen = !isActive;

    if (rulesPanelStandaloneOpen) {
      rulesPanelManuallyCollapsed = false;
    }

    updateRulesPanelState();
  });
}

if (collapseRulesPanel) {
  collapseRulesPanel.addEventListener('click', () => {
    rulesPanelManuallyCollapsed = true;
    rulesPanelStandaloneOpen = false;
    updateRulesPanelState();
  });
}

function updateFortuneSuggestionsBadge(count) {
  if (fortuneSuggestionsBadge) {
    if (count > 0) {
      fortuneSuggestionsBadge.textContent = count > 99 ? '99+' : String(count);
      fortuneSuggestionsBadge.classList.remove(
        'fortune-suggestions-badge--hidden'
      );
    } else {
      fortuneSuggestionsBadge.textContent = '0';
      fortuneSuggestionsBadge.classList.add(
        'fortune-suggestions-badge--hidden'
      );
    }
  }

  if (fortuneSuggestionsButton) {
    const baseLabel = 'Предложенные фильмы';
    const suffixParts = [];
    suffixParts.push(count > 0 ? `: ${count}` : ': нет новых');
    if (
      fortuneSuggestionsState.notifyNewItems &&
      !fortuneSuggestionsState.dropdownOpen
    ) {
      suffixParts.push('(есть новые предложения)');
    }
    fortuneSuggestionsButton.setAttribute(
      'aria-label',
      `${baseLabel}${suffixParts.join(' ')}`
    );
  }
}

function updateFortuneSuggestionsButtonNotifyState() {
  if (!fortuneSuggestionsButton) {
    return;
  }
  const shouldNotify =
    fortuneSuggestionsState.notifyNewItems &&
    !fortuneSuggestionsState.dropdownOpen;
  fortuneSuggestionsButton.classList.toggle(
    'fortune-suggestions-button--notify',
    Boolean(shouldNotify)
  );
}

function getFortuneSuggestionsCount() {
  return Array.isArray(fortuneSuggestionsState.items)
    ? fortuneSuggestionsState.items.length
    : 0;
}

function computeFortuneSuggestionsSignature(list) {
  return (Array.isArray(list) ? list : [])
    .map((item) => {
      const idPart = String(item?.id ?? '').trim();
      const createdAtPart = String(item?.created_at ?? '').trim();
      const channelPart =
        typeof item?.twitch_channel === 'string'
          ? item.twitch_channel.trim()
          : '';
      const userPart =
        typeof item?.twitch_user === 'string' ? item.twitch_user.trim() : '';
      const textPart =
        typeof item?.raw_text === 'string' ? item.raw_text.trim() : '';
      return `${idPart}:${createdAtPart}:${channelPart}:${userPart}:${textPart}`;
    })
    .join('|');
}

function createFortuneSuggestionSearchLink(
  href,
  ariaLabel,
  extraClass,
  iconSrc = 'images/kinopoisk-icon-main.svg'
) {
  const link = document.createElement('a');
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.className = ['fortune-items-link', extraClass].filter(Boolean).join(' ');
  link.setAttribute('aria-label', ariaLabel);
  link.title = ariaLabel;
  const icon = document.createElement('img');
  icon.src = iconSrc;
  icon.alt = '';
  icon.className = 'fortune-items-link-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.draggable = false;
  link.appendChild(icon);
  return link;
}

function renderFortuneSuggestionsList() {
  if (!fortuneSuggestionsList) return;

  fortuneSuggestionsList.replaceChildren();

  const items = Array.isArray(fortuneSuggestionsState.items)
    ? fortuneSuggestionsState.items
    : [];
  const highlightIds = fortuneSuggestionsState.highlightIds;

  if (!items.length) {
    if (fortuneSuggestionsEmpty) {
      fortuneSuggestionsEmpty.hidden = false;
    }
    return;
  }

  if (fortuneSuggestionsEmpty) {
    fortuneSuggestionsEmpty.hidden = true;
  }

  items.forEach((item) => {
    const itemId = item?.id;
    const highlightKey =
      itemId === null || itemId === undefined ? null : String(itemId);
    const listItem = document.createElement('li');
    listItem.className = 'fortune-suggestions-item';

    const userEl = document.createElement('span');
    userEl.className = 'fortune-suggestions-user';
    const userName =
      typeof item?.twitch_user === 'string' ? item.twitch_user.trim() : '';
    userEl.textContent = userName ? `${userName}` : 'Неизвестно';

    const textEl = document.createElement('span');
    textEl.className = 'fortune-suggestions-text';
    const filmText =
      typeof item?.raw_text === 'string' ? item.raw_text.trim() : '';
    if (filmText) {
      textEl.textContent = filmText;
      textEl.title = filmText;
    } else {
      textEl.textContent = '—';
    }

    const card = document.createElement('div');
    card.className = 'fortune-suggestions-card';

    const contentColumn = document.createElement('div');
    contentColumn.className = 'fortune-suggestions-content';
    contentColumn.appendChild(userEl);
    contentColumn.appendChild(textEl);

    const controlsColumn = document.createElement('div');
    controlsColumn.className = 'fortune-suggestions-controls';

    const actionsEl = document.createElement('div');
    actionsEl.className = 'fortune-suggestions-actions';

    const isPending =
      !!itemId && fortuneSuggestionsState.pendingIds.has(itemId);

    const approveBtn = document.createElement('button');
    approveBtn.type = 'button';
    approveBtn.className =
      'fortune-suggestions-action fortune-suggestions-action--approve';
    const approveLabel = filmText
      ? `Добавить «${filmText}» в рулетку`
      : 'Добавить фильм в рулетку';
    approveBtn.setAttribute('aria-label', approveLabel);
    approveBtn.title = 'Добавить в рулетку';
    approveBtn.innerHTML = '<span aria-hidden="true">✔</span>';
    approveBtn.disabled = isPending;
    approveBtn.addEventListener('click', () =>
      handleFortuneSuggestionAccept(item)
    );

    const rejectBtn = document.createElement('button');
    rejectBtn.type = 'button';
    rejectBtn.className =
      'fortune-suggestions-action fortune-suggestions-action--reject';
    const rejectLabel = filmText
      ? `Удалить «${filmText}» из предложений`
      : 'Удалить предложение';
    rejectBtn.setAttribute('aria-label', rejectLabel);
    rejectBtn.title = 'Удалить предложение';
    rejectBtn.innerHTML = '<span aria-hidden="true">✕</span>';
    rejectBtn.disabled = isPending;
    rejectBtn.addEventListener('click', () =>
      handleFortuneSuggestionReject(item)
    );

    actionsEl.appendChild(approveBtn);
    actionsEl.appendChild(rejectBtn);

    const searchLabel = filmText || userName;
    if (searchLabel) {
      controlsColumn.appendChild(actionsEl);
      const linksRow = document.createElement('div');
      linksRow.className = 'fortune-suggestions-links';
      const encodedLabel = encodeURIComponent(searchLabel);
      const kpAriaLabel = `Открыть поиск Кинопоиска для «${searchLabel}»`;
      const imdbAriaLabel = `Открыть поиск IMDb для «${searchLabel}»`;
      const kinopoiskLink = createFortuneSuggestionSearchLink(
        `https://www.kinopoisk.ru/index.php?kp_query=${encodedLabel}`,
        kpAriaLabel,
        'fortune-items-link-kinopoisk'
      );
      const imdbLink = createFortuneSuggestionSearchLink(
        `https://www.imdb.com/find/?q=${encodedLabel}&s=tt`,
        imdbAriaLabel,
        'fortune-items-link-imdb',
        'images/imdb_icon.webp'
      );
      linksRow.appendChild(kinopoiskLink);
      linksRow.appendChild(imdbLink);
      controlsColumn.appendChild(linksRow);
    } else {
      controlsColumn.appendChild(actionsEl);
    }

    card.appendChild(contentColumn);
    card.appendChild(controlsColumn);
    listItem.appendChild(card);

    if (isPending) {
      listItem.classList.add('fortune-suggestions-item--pending');
    }

    if (highlightIds && highlightKey && highlightIds.has(highlightKey)) {
      listItem.classList.add('fortune-suggestions-item--highlight');
      let highlightRemovalTimer = window.setTimeout(() => {
        listItem.classList.remove('fortune-suggestions-item--highlight');
        highlightRemovalTimer = null;
      }, 2600);
      const handleHighlightAnimationEnd = (event) => {
        if (event.animationName !== 'fortuneSuggestionGlow') {
          return;
        }
        listItem.classList.remove('fortune-suggestions-item--highlight');
        if (highlightRemovalTimer) {
          clearTimeout(highlightRemovalTimer);
          highlightRemovalTimer = null;
        }
        listItem.removeEventListener(
          'animationend',
          handleHighlightAnimationEnd
        );
      };
      listItem.addEventListener('animationend', handleHighlightAnimationEnd);
    }

    fortuneSuggestionsList.appendChild(listItem);
  });

  if (fortuneSuggestionsState.highlightIds === highlightIds) {
    fortuneSuggestionsState.highlightIds = null;
  }
}

async function fetchFortuneSuggestions(force = false) {
  if (!FORTUNE_SUGGESTIONS_ENABLED) {
    return;
  }

  if (!fortuneSuggestionsContainer) {
    return;
  }

  if (!force && fortuneSuggestionsState.isFetching) {
    return;
  }

  if (
    !force &&
    fortuneSuggestionsState.lastFetch &&
    Date.now() - fortuneSuggestionsState.lastFetch < 500
  ) {
    return;
  }

  let client;
  try {
    client = await waitForSupabaseClient({
      timeoutMs: 10000,
      reuseKey: 'fortune-suggestions',
    });
  } catch (err) {
    if (!fortuneSuggestionsSupabaseErrorLogged) {
      console.error(
        'Supabase недоступен для загрузки предложенных фильмов',
        err
      );
      fortuneSuggestionsSupabaseErrorLogged = true;
    }
    return;
  }

  if (!client) {
    return;
  }

  fortuneSuggestionsState.isFetching = true;

  try {
    const { data, error } = await client
      .from('movie_suggestions')
      .select('id, created_at, twitch_channel, twitch_user, raw_text')
      .order('created_at', { ascending: false });

    if (error) {
      throw error;
    }

    const suggestions = Array.isArray(data) ? data : [];
    const signature = computeFortuneSuggestionsSignature(suggestions);
    const signatureChanged = fortuneSuggestionsState.signature !== signature;
    const hasRenderedBefore = fortuneSuggestionsState.signature !== null;
    let highlightIds = null;

    if (signatureChanged && hasRenderedBefore) {
      const previousItems = Array.isArray(fortuneSuggestionsState.items)
        ? fortuneSuggestionsState.items
        : [];
      const previouslyKnownIds = new Set(
        previousItems
          .map((item) =>
            item?.id === null || item?.id === undefined ? null : String(item.id)
          )
          .filter(Boolean)
      );
      const freshIds = suggestions
        .map((item) =>
          item?.id === null || item?.id === undefined ? null : String(item.id)
        )
        .filter((id) => id && !previouslyKnownIds.has(id));

      if (freshIds.length) {
        highlightIds = new Set(freshIds);
      }
    }

    fortuneSuggestionsState.items = suggestions;
    fortuneSuggestionsState.signature = signature;
    fortuneSuggestionsState.lastFetch = Date.now();
    if (highlightIds) {
      fortuneSuggestionsState.highlightIds = highlightIds;
      if (!fortuneSuggestionsState.dropdownOpen) {
        fortuneSuggestionsState.notifyNewItems = true;
      }
    } else if (signatureChanged && fortuneSuggestionsState.highlightIds) {
      fortuneSuggestionsState.highlightIds = null;
    }
    if (fortuneSuggestionsState.dropdownOpen) {
      fortuneSuggestionsState.notifyNewItems = false;
    }
    updateFortuneSuggestionsButtonNotifyState();
    updateFortuneSuggestionsBadge(suggestions.length);

    if (signatureChanged) {
      renderFortuneSuggestionsList();
    }
  } catch (err) {
    console.error('Не удалось загрузить предложенные фильмы', err);
    globalThis.PupsikProblems?.report(
      'roulette-suggestions',
      'Не удалось загрузить предложенные фильмы. Откройте список повторно.',
      err,
      { type: 'warning' }
    );
  } finally {
    fortuneSuggestionsState.isFetching = false;
  }
}

function startFortuneSuggestionsPolling() {
  if (!FORTUNE_SUGGESTIONS_ENABLED) {
    return;
  }

  if (fortuneSuggestionsState.pollTimerId) {
    return;
  }

  fetchFortuneSuggestions();

  fortuneSuggestionsState.pollTimerId = window.setInterval(() => {
    if (!musicMenu || !musicMenu.classList.contains('open')) {
      stopFortuneSuggestionsPolling();
      return;
    }
    fetchFortuneSuggestions();
  }, FORTUNE_SUGGESTIONS_POLL_INTERVAL);
}

function stopFortuneSuggestionsPolling() {
  if (fortuneSuggestionsState.pollTimerId) {
    clearInterval(fortuneSuggestionsState.pollTimerId);
    fortuneSuggestionsState.pollTimerId = null;
  }
}

function openFortuneSuggestionsDropdown() {
  if (
    !fortuneSuggestionsDropdown ||
    fortuneSuggestionsState.dropdownOpen === true
  ) {
    return;
  }

  fortuneSuggestionsDropdown.removeAttribute('hidden');
  fortuneSuggestionsState.dropdownOpen = true;
  fortuneSuggestionsState.notifyNewItems = false;
  updateFortuneSuggestionsButtonNotifyState();
  updateFortuneSuggestionsBadge(getFortuneSuggestionsCount());
  if (fortuneSuggestionsButton) {
    fortuneSuggestionsButton.setAttribute('aria-expanded', 'true');
  }

  if (
    Date.now() - fortuneSuggestionsState.lastFetch >=
    FORTUNE_SUGGESTIONS_POLL_INTERVAL
  ) {
    fetchFortuneSuggestions(true);
  }
}

function closeFortuneSuggestionsDropdown() {
  if (
    !fortuneSuggestionsDropdown ||
    fortuneSuggestionsState.dropdownOpen === false
  ) {
    return;
  }

  fortuneSuggestionsDropdown.setAttribute('hidden', '');
  fortuneSuggestionsState.dropdownOpen = false;
  updateFortuneSuggestionsButtonNotifyState();
  updateFortuneSuggestionsBadge(getFortuneSuggestionsCount());
  if (fortuneSuggestionsButton) {
    fortuneSuggestionsButton.setAttribute('aria-expanded', 'false');
  }
}

function toggleFortuneSuggestionsDropdown() {
  if (fortuneSuggestionsState.dropdownOpen) {
    closeFortuneSuggestionsDropdown();
  } else {
    openFortuneSuggestionsDropdown();
  }
}

function handleFortuneSuggestionsOutsideClick(event) {
  if (!fortuneSuggestionsState.dropdownOpen) return;
  if (!fortuneSuggestionsContainer) return;
  const composedPath =
    typeof event.composedPath === 'function' ? event.composedPath() : null;
  const clickInside = composedPath
    ? composedPath.includes(fortuneSuggestionsContainer)
    : fortuneSuggestionsContainer.contains(event.target);
  if (clickInside) return;
  closeFortuneSuggestionsDropdown();
}

function handleFortuneSuggestionsKeydown(event) {
  if (!fortuneSuggestionsState.dropdownOpen) return;
  if (event.key !== 'Escape' && event.key !== 'Esc') return;
  closeFortuneSuggestionsDropdown();
  if (fortuneSuggestionsButton) {
    fortuneSuggestionsButton.focus();
  }
}

async function mutateFortuneSuggestion(item, afterDelete) {
  const id = item?.id;
  if (!id || fortuneSuggestionsState.pendingIds.has(id)) {
    return;
  }

  fortuneSuggestionsState.pendingIds.add(id);
  renderFortuneSuggestionsList();

  let client;
  try {
    client = await waitForSupabaseClient({
      timeoutMs: 10000,
      reuseKey: 'fortune-suggestions',
    });
  } catch (err) {
    console.error('Supabase недоступен для удаления предложенного фильма', err);
    fortuneSuggestionsState.pendingIds.delete(id);
    renderFortuneSuggestionsList();
    return;
  }

  try {
    const token = localStorage.getItem('adminToken') || '';
    const response = await fetch(
      window.Pupsik.apiUrl('/api/admin?action=media-admin'),
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'delete_item',
          table: 'movie_suggestions',
          id,
        }),
      }
    );
    const payload = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(
        payload?.error || `Failed to delete suggestion: ${response.status}`
      );
    }

    fortuneSuggestionsState.items = fortuneSuggestionsState.items.filter(
      (existing) => existing?.id !== id
    );
    fortuneSuggestionsState.signature = computeFortuneSuggestionsSignature(
      fortuneSuggestionsState.items
    );
    fortuneSuggestionsState.lastFetch = Date.now();
    updateFortuneSuggestionsBadge(fortuneSuggestionsState.items.length);
    if (typeof afterDelete === 'function') {
      try {
        afterDelete();
      } catch (callbackError) {
        console.error(
          'Ошибка при обработке предложенного фильма после удаления',
          callbackError
        );
      }
    }
  } catch (err) {
    console.error(
      'Не удалось обновить список предложенных фильмов в Supabase',
      err
    );
  } finally {
    fortuneSuggestionsState.pendingIds.delete(id);
    renderFortuneSuggestionsList();
  }
}

function handleFortuneSuggestionAccept(item) {
  const label = typeof item?.raw_text === 'string' ? item.raw_text.trim() : '';

  mutateFortuneSuggestion(item, () => {
    if (!label) {
      console.warn(
        'Получено пустое название фильма из предложенного списка, пропускаем добавление в рулетку.'
      );
      return;
    }
    if (fortuneWheelApi && typeof fortuneWheelApi.addItem === 'function') {
      fortuneWheelApi.addItem(label);
    } else {
      console.error(
        'API рулетки недоступно, не удалось добавить фильм из предложений.'
      );
    }
  });
}

function handleFortuneSuggestionReject(item) {
  mutateFortuneSuggestion(item);
}

function initializeFortuneSuggestions() {
  if (!FORTUNE_SUGGESTIONS_ENABLED) {
    return;
  }

  if (fortuneSuggestionsState.initialized) {
    return;
  }

  if (!fortuneSuggestionsContainer || !fortuneSuggestionsButton) {
    return;
  }

  fortuneSuggestionsState.initialized = true;

  updateFortuneSuggestionsBadge(0);
  updateFortuneSuggestionsButtonNotifyState();
  if (fortuneSuggestionsEmpty) {
    fortuneSuggestionsEmpty.hidden = true;
  }

  fortuneSuggestionsButton.addEventListener('click', (event) => {
    event.preventDefault();
    toggleFortuneSuggestionsDropdown();
  });

  if (fortuneSuggestionsClose) {
    fortuneSuggestionsClose.addEventListener('click', () => {
      closeFortuneSuggestionsDropdown();
      if (fortuneSuggestionsButton) {
        fortuneSuggestionsButton.focus();
      }
    });
  }

  document.addEventListener('click', handleFortuneSuggestionsOutsideClick);
  document.addEventListener('keydown', handleFortuneSuggestionsKeydown);

  fetchFortuneSuggestions(true);

  if (musicMenu && musicMenu.classList.contains('open')) {
    startFortuneSuggestionsPolling();
  }
}

initializeFortuneSuggestions();

updateMusicMenuCollapsedLimit();

window.addEventListener('resize', updateMusicMenuCollapsedLimit);

if (musicMenu && musicMenuButton && closeMusicMenu) {
  const setMenuCollapsed = (shouldCollapse) => {
    if (shouldCollapse) fortuneWheelApi?.pauseSpin();
    musicMenu.classList.toggle('collapsed', shouldCollapse);
    document.body.classList.toggle('music-menu-is-collapsed', shouldCollapse);
    musicMenu.setAttribute('aria-expanded', shouldCollapse ? 'false' : 'true');
    if (musicMenuCollapseInertTargets.length > 0) {
      musicMenuCollapseInertTargets.forEach((element) => {
        if (!element) {
          return;
        }

        const containsExpandButton =
          collapseMusicMenuButton && element.contains(collapseMusicMenuButton);

        if (containsExpandButton) {
          element.removeAttribute('inert');
          element.removeAttribute('aria-hidden');
          return;
        }

        if (shouldCollapse) {
          element.setAttribute('inert', '');
          element.setAttribute('aria-hidden', 'true');
        } else {
          element.removeAttribute('inert');
          element.removeAttribute('aria-hidden');
        }
      });
    }
    if (collapseMusicMenuButton) {
      collapseMusicMenuButton.setAttribute(
        'aria-label',
        shouldCollapse ? 'Развернуть панель' : 'Свернуть панель'
      );
      const collapseLabel = collapseMusicMenuButton.querySelector(
        '.collapse-music-menu-label'
      );
      if (collapseLabel) {
        collapseLabel.textContent = shouldCollapse ? 'Развернуть' : 'Свернуть';
      }
    }
    if (shouldCollapse) {
      rulesPanelStandaloneOpen = false;
    }
    updateRulesPanelState();
    updateMusicMenuCollapsedLimit();
  };

  const closeMenu = () => {
    fortuneWheelApi?.pauseSpin();
    resetFortuneAutocomplete();
    musicMenu.classList.remove('open');
    setMenuCollapsed(false);
    rulesPanelManuallyCollapsed = false;
    rulesPanelStandaloneOpen = false;
    updateRulesPanelState();
    if (
      fortuneWheelApi &&
      typeof fortuneWheelApi.stopIdleAnimation === 'function'
    ) {
      fortuneWheelApi.stopIdleAnimation();
    }
    stopFortuneSuggestionsPolling();
    closeFortuneSuggestionsDropdown();
    if (audioPlayer) audioPlayer.pause();
    if (musicList) {
      musicList
        .querySelectorAll('button')
        .forEach((b) => b.classList.remove('active'));
    }
  };

  setMenuCollapsed(false);
  updateRulesPanelState();

  musicMenuButton.addEventListener('click', () => {
    musicMenu.classList.add('open');
    setMenuCollapsed(false);
    rulesPanelManuallyCollapsed = false;
    updateRulesPanelState();
    if (
      fortuneWheelApi &&
      typeof fortuneWheelApi.handleMenuOpen === 'function'
    ) {
      fortuneWheelApi.handleMenuOpen();
    }
    if (
      fortuneWheelApi &&
      typeof fortuneWheelApi.updateIdleAnimation === 'function'
    ) {
      fortuneWheelApi.updateIdleAnimation();
    }
    startFortuneSuggestionsPolling();
  });

  closeMusicMenu.addEventListener('click', () => {
    closeMenu();
  });

  if (collapseMusicMenuButton) {
    collapseMusicMenuButton.addEventListener('click', () => {
      const shouldCollapse = !musicMenu.classList.contains('collapsed');
      setMenuCollapsed(shouldCollapse);
      if (shouldCollapse) {
        if (
          fortuneWheelApi &&
          typeof fortuneWheelApi.stopIdleAnimation === 'function'
        ) {
          fortuneWheelApi.stopIdleAnimation();
        }
      }
      if (!shouldCollapse) {
        rulesPanelManuallyCollapsed = false;
      }
      if (
        !shouldCollapse &&
        fortuneWheelApi &&
        typeof fortuneWheelApi.handleMenuOpen === 'function'
      ) {
        fortuneWheelApi.handleMenuOpen();
      }
      if (
        !shouldCollapse &&
        fortuneWheelApi &&
        typeof fortuneWheelApi.updateIdleAnimation === 'function'
      ) {
        fortuneWheelApi.updateIdleAnimation();
      }
    });
  }

  if (musicList) {
    musicList.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-src]');
      if (!btn || !audioPlayer) return;

      const src = btn.getAttribute('data-src');
      if (!src) return;

      audioPlayer.src = src;
      audioPlayer.play().catch(() => {});
      musicList
        .querySelectorAll('button')
        .forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
    });
  }
}

if (fortuneTipButton && fortuneTipAudio) {
  fortuneTipAudio.loop = false;
  fortuneTipAudio.volume = 0.25;

  const ensureTipAudioSource = () => {
    const configuredSrc = fortuneTipButton.getAttribute('data-audio-src');
    if (configuredSrc && !fortuneTipAudio.getAttribute('src')) {
      fortuneTipAudio.src = configuredSrc;
    }
    return fortuneTipAudio.getAttribute('src');
  };

  const resetTipButtonState = () => {
    fortuneTipButton.disabled = false;
    fortuneTipButton.classList.remove('is-playing');
  };

  fortuneTipButton.addEventListener('click', () => {
    const src = ensureTipAudioSource();
    if (!src) {
      console.warn('No audio source configured for the fortune tip button.');
      return;
    }

    fortuneTipButton.disabled = true;
    fortuneTipButton.classList.add('is-playing');

    try {
      fortuneTipAudio.pause();
      fortuneTipAudio.currentTime = 0;
    } catch (err) {
      console.warn('Unable to reset fortune tip audio state.', err);
    }

    fortuneTipAudio.play().catch((err) => {
      console.warn('Failed to play fortune tip audio.', err);
      resetTipButtonState();
    });
  });

  fortuneTipAudio.addEventListener('ended', resetTipButtonState);
  fortuneTipAudio.addEventListener('error', resetTipButtonState);
}

let fortuneSearchVersion = 0;

function resetFortuneAutocomplete() {
  fortuneSearchVersion += 1;
  fortuneKpResults = [];
  selectedFortuneKPMovie = null;
  if (fortuneAutoResults) {
    fortuneAutoResults.innerHTML = '';
  }

  setFortuneAutocompleteVisible(false);
}

function getFortuneMovieLabel(movie) {
  const baseTitle = (
    movie?.nameRu ||
    movie?.nameEn ||
    movie?.nameOriginal ||
    ''
  ).trim();
  if (!baseTitle) {
    return '';
  }
  const yearValue = (movie?.year || '').toString().trim();
  return yearValue ? `${baseTitle} (${yearValue})` : baseTitle;
}

function mapFortuneFilmResult(movie) {
  const imdbId = movie?.imdbId || movie?.imdbID || null;
  const kinopoiskId = movie?.kinopoiskId || movie?.filmId || movie?.id || null;
  return {
    ...movie,
    imdbId,
    kinopoiskId,
    fortuneLabel: getFortuneMovieLabel(movie),
  };
}

function mapFortuneFilmToMovieCard(movie) {
  return {
    id: 0,
    title: movie?.nameRu || movie?.nameEn || movie?.nameOriginal || '',
    originalTitle: movie?.nameEn || movie?.nameOriginal || '',
    year: movie?.year || '',
    rating: 0,
    kpRating: movie?.rating ?? '-',
    poster:
      movie?.posterUrlPreview ||
      movie?.posterUrl ||
      'https://via.placeholder.com/300x400?text=Нет+постера',
    dateAdded: new Date().toISOString().split('T')[0],
    genre: movie?.genres?.map((g) => g.genre).join(', ') || '',
    orderBy: '',
    orderType: '',
  };
}

const FORTUNE_SPECIAL_STUDIOS = [
  { keyword: 'netflix', className: 'netflix', label: 'Netflix' },
  {
    keyword: 'warner bros. pictures',
    className: 'warner',
    label: 'Warner Bros. Pictures',
  },
  { keyword: 'warner', className: 'warner', label: 'Warner Bros' },
  { keyword: 'disney company', className: 'disney', label: 'Disney Company' },
  { keyword: 'disney', className: 'disney', label: 'Disney' },
];

function normalizeStudioName(name = '') {
  return name.toString().trim();
}

function getSpecialStudioClass(studioName = '') {
  const normalized = studioName.toLowerCase();
  const match = FORTUNE_SPECIAL_STUDIOS.find(({ keyword }) =>
    normalized.includes(keyword)
  );
  return match ? match.className : null;
}

function createFortuneStudioBadge(studioName) {
  const badge = document.createElement('span');
  badge.className = 'fortune-studio-badge';
  badge.textContent = normalizeStudioName(studioName) || '-';

  const specialClass = getSpecialStudioClass(studioName);
  if (specialClass) {
    badge.classList.add(`fortune-studio-badge--${specialClass}`);
  }

  return badge;
}

function buildFortuneStudioInfo(details = {}) {
  const studios = new Set();
  const homepage = normalizeStudioName(details?.homepage);

  const addStudio = (name) => {
    const normalizedName = normalizeStudioName(name);
    if (normalizedName) {
      studios.add(normalizedName);
    }
  };

  if (Array.isArray(details?.production_companies)) {
    details.production_companies.forEach((company) => {
      addStudio(company?.name || '');
    });
  }

  const homepageLower = homepage.toLowerCase();
  const hideHomepageLink = homepageLower.includes('netflix');
  FORTUNE_SPECIAL_STUDIOS.forEach(({ keyword, label }) => {
    if (homepageLower.includes(keyword)) {
      addStudio(label);
    }
  });

  Array.from(studios).forEach((studioName) => {
    FORTUNE_SPECIAL_STUDIOS.forEach(({ keyword, label }) => {
      if (studioName.toLowerCase().includes(keyword)) {
        addStudio(label);
      }
    });
  });

  return {
    studios: Array.from(studios),
    homepage: hideHomepageLink ? '' : homepage,
  };
}

function setFortuneParentGuideStatus(message, options = {}) {
  if (!fortuneParentGuideStatus) {
    return;
  }

  const { spinner = false } = options;
  fortuneParentGuideStatus.textContent = message;
  fortuneParentGuideStatus.classList.toggle(
    'fortune-parent-guide__status--loading',
    spinner
  );
}

function setFortuneStudioStatus(message) {
  if (fortuneStudioStatus) {
    fortuneStudioStatus.textContent = message;
  }
}

function resetFortuneStudioInfo(
  message = 'Выберите фильм, чтобы увидеть студию'
) {
  if (!fortuneStudioSection) {
    return;
  }

  if (fortuneStudioList) {
    fortuneStudioList.innerHTML = '';
  }
  if (fortuneStudioLink) {
    fortuneStudioLink.style.display = 'none';
    fortuneStudioLink.textContent = '';
    fortuneStudioLink.removeAttribute('href');
  }
  setFortuneStudioStatus(message);
}

function moveFortuneStudioIntoPreviewCard(card) {
  if (!fortuneStudioSection || !card) {
    return;
  }

  const infoBlock = card.querySelector('.movie-info');
  if (!infoBlock) {
    return;
  }

  const genreBlock = infoBlock.querySelector('.movie-genres');
  const yearBlock = infoBlock.querySelector('.movie-year');

  fortuneStudioSection.classList.add('fortune-studio--inline');

  if (yearBlock) {
    infoBlock.insertBefore(fortuneStudioSection, yearBlock);
  } else if (genreBlock?.nextSibling) {
    infoBlock.insertBefore(fortuneStudioSection, genreBlock.nextSibling);
  } else {
    infoBlock.appendChild(fortuneStudioSection);
  }
}

function renderFortuneStudioInfo(studioInfo) {
  if (!fortuneStudioSection) {
    return;
  }

  if (!studioInfo || !Array.isArray(studioInfo.studios)) {
    resetFortuneStudioInfo('Студия не указана.');
    return;
  }

  setFortuneStudioStatus('');

  if (fortuneStudioList) {
    fortuneStudioList.innerHTML = '';
    studioInfo.studios.forEach((studio) => {
      fortuneStudioList.appendChild(createFortuneStudioBadge(studio));
    });
  }

  if (fortuneStudioLink) {
    if (studioInfo.homepage) {
      fortuneStudioLink.href = studioInfo.homepage;
      fortuneStudioLink.textContent = studioInfo.homepage;
      fortuneStudioLink.style.display = 'inline-flex';
    } else {
      fortuneStudioLink.removeAttribute('href');
      fortuneStudioLink.style.display = 'none';
      fortuneStudioLink.textContent = '';
    }
  }
}

function showFortuneStudioFromMetadata(label) {
  const normalizedLabel = (label || '').trim();
  if (!normalizedLabel) {
    resetFortuneStudioInfo();
    return false;
  }

  const metadata = fortuneItemMetadata.get(normalizedLabel) || {};

  if (!TMDB_ENABLED) {
    resetFortuneStudioInfo('TMDB API недоступен.');
    return false;
  }

  if (metadata.studioInfoStatus === 'loading') {
    setFortuneStudioStatus('Загружаем данные о студии...');
    return true;
  }

  if (metadata.studioInfoStatus === 'error') {
    setFortuneStudioStatus(
      metadata.studioInfoError || 'Не удалось загрузить данные о студии.'
    );
    return true;
  }

  if (metadata.studioInfoStatus === 'empty') {
    setFortuneStudioStatus('Студия не указана.');
    return true;
  }

  if (metadata.studioInfoStatus === 'ready' && metadata.studioInfo) {
    renderFortuneStudioInfo(metadata.studioInfo);
    return true;
  }

  resetFortuneStudioInfo('Студия не загружена.');
  return false;
}

function setCurrentFortuneParentGuideData(data) {
  fortuneCurrentParentGuideData = data || null;
}

function setFortuneTimingsStatus(message) {
  if (fortuneTimingsStatus) {
    fortuneTimingsStatus.textContent = message;
  }
}

function setFortuneTimingsAuthor(author = null) {
  if (!fortuneTimingsAuthor) {
    return;
  }

  if (author) {
    fortuneTimingsAuthor.textContent = author;
    fortuneTimingsAuthor.style.display = 'inline';
  } else {
    fortuneTimingsAuthor.textContent = '';
    fortuneTimingsAuthor.style.display = 'none';
  }
}

function resetFortuneTimings(
  message = 'Выберите фильм, чтобы увидеть тайминги'
) {
  setFortuneTimingsStatus(message);
  setFortuneTimingsAuthor(null);
  if (fortuneTimingsList) {
    fortuneTimingsList.innerHTML = '';
  }
}

function renderFortuneTimingsList(groups = []) {
  if (!fortuneTimingsList) {
    return;
  }

  fortuneTimingsList.innerHTML = '';

  const normalizedGroups = Array.isArray(groups)
    ? groups.filter((group) => normalizeFortuneTimingsText(group?.text).trim())
    : [];

  if (normalizedGroups.length === 0) {
    const emptyItem = document.createElement('li');
    emptyItem.className = 'fortune-timings__empty';
    emptyItem.textContent = 'Тайминги отсутствуют.';
    fortuneTimingsList.appendChild(emptyItem);
    return;
  }

  normalizedGroups.forEach((group) => {
    const listItem = document.createElement('li');
    listItem.className = 'fortune-timings__item';

    const author = (group?.author || '').trim() || 'Автор не указан';
    const authorEl = document.createElement('span');
    authorEl.className = 'fortune-timings__item-author';
    authorEl.textContent = author;

    const textEl = document.createElement('p');
    textEl.className = 'fortune-timings__raw';
    textEl.innerHTML = highlightFortuneBanwords(
      normalizeFortuneTimingsText(group?.text || '')
    );

    listItem.appendChild(authorEl);
    listItem.appendChild(textEl);
    fortuneTimingsList.appendChild(listItem);
  });
}

function renderFortuneTimings(metadata = {}) {
  const groups = getFortuneTimingsGroups(metadata);
  const hasTimings = groups.length > 0;
  const uniqueAuthors = Array.from(
    new Set(
      groups
        .map((group) => (group?.author || '').trim())
        .filter((name) => Boolean(name))
    )
  );

  renderFortuneTimingsList(groups);
  setFortuneTimingsAuthor(
    uniqueAuthors.length === 1
      ? `Автор: ${uniqueAuthors[0]}`
      : uniqueAuthors.length > 1
        ? `Авторы: ${uniqueAuthors.join(', ')}`
        : null
  );
  setFortuneTimingsStatus(
    hasTimings ? 'Тайминги загружены' : 'Тайминги не найдены'
  );

  refreshFortuneBanwordHighlights();
}

function setFortuneTimingsError(message) {
  renderFortuneTimingsList([]);
  setFortuneTimingsAuthor(null);
  setFortuneTimingsStatus(message);
}

const FORTUNE_TIMINGS_PARSER_SELF_TEST = false;

function showFortuneTimingsFromMetadata(label) {
  const normalizedLabel = (label || '').trim();
  if (!normalizedLabel) {
    return false;
  }

  const metadata = fortuneItemMetadata.get(normalizedLabel) || {};
  const { timingsStatus } = metadata;

  if (timingsStatus === 'ready') {
    renderFortuneTimings(metadata);
    return true;
  }

  if (timingsStatus === 'empty') {
    const groups = getFortuneTimingsGroups(metadata);
    const authors = Array.from(
      new Set(
        groups.map((group) => (group?.author || '').trim()).filter(Boolean)
      )
    );
    setFortuneTimingsAuthor(
      authors.length === 1
        ? `Автор: ${authors[0]}`
        : authors.length > 1
          ? `Авторы: ${authors.join(', ')}`
          : null
    );
    renderFortuneTimingsList([]);
    setFortuneTimingsStatus('Тайминги не найдены');
    return true;
  }

  if (timingsStatus === 'loading') {
    setFortuneTimingsStatus('Загружаем тайминги...');
    setFortuneTimingsAuthor(null);
    renderFortuneTimingsList([]);
    return true;
  }

  if (timingsStatus === 'error') {
    setFortuneTimingsError(
      metadata.timingsError || 'Не удалось загрузить тайминги.'
    );
    return true;
  }

  return false;
}

function resetFortuneParentGuideSections() {
  Object.entries(fortuneParentGuideSections).forEach(([key, section]) => {
    if (!section) return;

    section.open = key === 'sexAndNudity';
  });
}

function setCurrentFortuneParentGuideData(data) {
  fortuneCurrentParentGuideData = data || null;
}

function resetFortuneParentGuide(
  message = 'Выберите фильм, чтобы увидеть содержание руководства'
) {
  setFortuneParentGuideStatus(message);
  if (fortuneParentGuideContent) {
    fortuneParentGuideContent.style.display = 'none';
  }
  resetFortuneParentGuideSections();
  Object.values(fortuneParentGuideLists).forEach((list) => {
    if (list) {
      list.innerHTML = '';
    }
  });
  setCurrentFortuneParentGuideData(null);
}

function renderFortuneParentGuideList(listEl, items) {
  if (!listEl) {
    return;
  }

  listEl.innerHTML = '';
  if (!items || items.length === 0) {
    const emptyItem = document.createElement('li');
    emptyItem.textContent = 'Нет данных';
    emptyItem.className = 'fortune-parent-guide__empty';
    listEl.appendChild(emptyItem);
    return;
  }

  items.forEach((item) => {
    const li = document.createElement('li');
    li.innerHTML = highlightFortuneBanwords(item || '');
    listEl.appendChild(li);
  });
}

function renderFortuneParentGuide(data) {
  const normalized = normalizeParentGuideData(data);
  const translationStatus = normalized?.translationStatus || null;
  const original = normalized?.original || {};
  const translated = normalized?.translated || null;

  setCurrentFortuneParentGuideData(normalized);

  const useTranslated = translated && hasParentGuideContent(translated);

  const sections = useTranslated ? translated : original;

  const hasAny = hasParentGuideContent(sections);

  if (!hasAny) {
    if (fortuneParentGuideContent) {
      fortuneParentGuideContent.style.display = 'none';
    }
    setFortuneParentGuideStatus('');
    return;
  }

  Object.entries(sections).forEach(([key, items]) => {
    renderFortuneParentGuideList(fortuneParentGuideLists[key], items);
  });

  refreshFortuneBanwordHighlights();

  if (fortuneParentGuideContent) {
    fortuneParentGuideContent.style.display = 'grid';
  }
  if (translationStatus === 'pending') {
    setFortuneParentGuideStatus('Переводим информацию...', { spinner: true });
  } else if (translationStatus === 'ready') {
    setFortuneParentGuideStatus('Перевод готов');
  } else if (translationStatus === 'error') {
    setFortuneParentGuideStatus('Ошибка перевода');
  } else {
    setFortuneParentGuideStatus('Информация загружена');
  }
}

function setFortuneParentGuideError(message) {
  if (fortuneParentGuideContent) {
    fortuneParentGuideContent.style.display = 'none';
  }
  resetFortuneParentGuideSections();
  Object.values(fortuneParentGuideLists).forEach((list) => {
    if (list) {
      list.innerHTML = '';
    }
  });
  setCurrentFortuneParentGuideData(null);
  setFortuneParentGuideStatus(message);
}

function getParentGuideStatusFromTranslation(translationStatus) {
  if (translationStatus === 'pending') {
    return 'переводим на русский';
  }
  if (translationStatus === 'ready') {
    return 'переведено';
  }
  if (translationStatus === 'error') {
    return 'ошибка перевода';
  }

  return 'Данные загружены';
}

function applyParentGuideTranslationState(
  label,
  data,
  translationStatus,
  options = {}
) {
  const { translated, requestId = null } = options;
  const updatedGuide = normalizeParentGuideData({
    ...data,
    translated:
      translated !== undefined ? translated : (data?.translated ?? null),
    translationStatus: translationStatus || null,
  });

  if (label) {
    setFortuneItemMetadata(label, { parentGuide: updatedGuide });
  }

  const shouldRender =
    label &&
    label === selectedFortuneLabel &&
    fortuneMovieModal?.style.display === 'block' &&
    (requestId === null || requestId === fortuneParentGuideRequestId);

  if (shouldRender) {
    renderFortuneParentGuide(updatedGuide);
  }

  return updatedGuide;
}

async function startFortuneParentGuideTranslation(label, data, options = {}) {
  const { requestId = null, force = false } = options;
  const translationStatus = data?.translationStatus || null;

  if (
    !force &&
    (translationStatus === 'pending' || translationStatus === 'ready')
  ) {
    return;
  }

  const normalizedData = normalizeParentGuideData(data);
  const originalSections = normalizedData?.original || {};

  if (!hasParentGuideContent(originalSections)) {
    return;
  }

  const { model: selectedTranslationModel } =
    (await loadFortuneTranslationModel()) || {};

  if (!selectedTranslationModel) {
    applyParentGuideTranslationState(label, normalizedData, 'error', {
      requestId,
    });
    return;
  }

  const pendingGuide = applyParentGuideTranslationState(
    label,
    normalizedData,
    'pending',
    { requestId }
  );

  try {
    const translatedSections = await translateParentGuideSectionsWithFallback(
      originalSections,
      selectedTranslationModel
    );
    applyParentGuideTranslationState(label, pendingGuide, 'ready', {
      translated: translatedSections,
      requestId,
    });
  } catch (err) {
    console.error('Failed to translate parent guide', err);
    applyParentGuideTranslationState(label, pendingGuide, 'error', {
      requestId,
    });
  }
}

async function fetchFortuneTmdbStudioInfo(imdbId) {
  if (!imdbId || !TMDB_ENABLED) {
    return null;
  }

  try {
    const params = new URLSearchParams({ imdbId });
    params.set('provider', 'tmdb');
    const tmdbUrl = `${buildApiPath('/external')}?${params.toString()}`;
    const response = await fetch(tmdbUrl);

    if (!response.ok) {
      throw new Error(`TMDB request failed: ${response.status}`);
    }

    const payload = await response.json();

    if (payload?.details) {
      return buildFortuneStudioInfo(payload.details);
    }

    if (payload && (payload.studios || payload.homepage)) {
      return payload;
    }

    return null;
  } catch (err) {
    console.error('Failed to fetch TMDB studio info', err);
    throw err;
  }
}

async function fetchFortuneParentGuide(imdbId) {
  if (!imdbId) {
    setFortuneParentGuideError('Для выбранного фильма нет IMDb ID.');
    return;
  }

  const requestId = ++fortuneParentGuideRequestId;
  setFortuneParentGuideStatus('Загружаем информацию...', { spinner: true });
  if (fortuneParentGuideContent) {
    fortuneParentGuideContent.style.display = 'none';
  }
  Object.values(fortuneParentGuideLists).forEach((list) => {
    if (list) {
      list.innerHTML = '';
    }
  });

  try {
    const guideData = await loadFortuneParentGuideDataWithRetry(imdbId);
    const normalizedGuideData = normalizeParentGuideData(guideData);
    const hasOriginalContent = hasParentGuideContent(
      normalizedGuideData?.original || {}
    );

    if (!hasOriginalContent && !isExpectedEmptyParentGuide(guideData)) {
      throw createParentGuideLoadError('Parent guide content is empty', {
        code: 'PARENT_GUIDE_PARSE_EMPTY',
      });
    }

    if (selectedFortuneLabel) {
      setFortuneItemMetadata(selectedFortuneLabel, {
        parentGuide: normalizedGuideData,
        parentGuideStatus: 'ready',
        parentGuideError: null,
      });
      renderFortuneItemsList();
    }

    if (requestId !== fortuneParentGuideRequestId) {
      return;
    }

    renderFortuneParentGuide(normalizedGuideData);
    startFortuneParentGuideTranslation(
      selectedFortuneLabel,
      normalizedGuideData,
      {
        requestId,
      }
    );
  } catch (err) {
    if (requestId !== fortuneParentGuideRequestId) {
      return;
    }
    console.error('Failed to load parental guide', err);
    setFortuneParentGuideError(getParentGuideErrorMessage(err));
  }
}

function showFortuneParentGuideFromMetadata(label) {
  const metadata = fortuneItemMetadata.get(label) || {};

  // Handle ready state - show the data
  if (metadata.parentGuide && metadata.parentGuideStatus === 'ready') {
    renderFortuneParentGuide(metadata.parentGuide);
    startFortuneParentGuideTranslation(label, metadata.parentGuide, {
      requestId: fortuneParentGuideRequestId,
    });
    return true;
  }

  // Handle loading state - show loading message
  if (metadata.parentGuideStatus === 'loading') {
    if (metadata.parentGuide) {
      renderFortuneParentGuide(metadata.parentGuide);
      setFortuneParentGuideStatus('Загружаем информацию...', { spinner: true });
    } else {
      setFortuneParentGuideStatus('Загружаем информацию...', { spinner: true });
    }
    return true;
  }

  // Handle error state - show error message
  if (metadata.parentGuideStatus === 'error') {
    setFortuneParentGuideError(
      metadata.parentGuideError ||
        'Не удалось загрузить родительский гайд. Попробуйте позже.'
    );
    return true;
  }

  return false;
}

async function openFortuneMovieModal(movie, options = {}) {
  if (!fortuneMovieModal || !fortuneMoviePreview) {
    return;
  }

  const {
    label = null,
    useCachedParentGuide = false,
    updateInputField = true,
  } = options;
  const displayLabel =
    label || movie?.fortuneLabel || getFortuneMovieLabel(movie);
  if (fortuneItemInput && displayLabel && updateInputField) {
    fortuneItemInput.value = displayLabel;
  }

  selectedFortuneKPMovie = movie || null;
  selectedFortuneLabel = displayLabel || null;
  updateFortuneParentGuideImdbLink(movie?.imdbId || null);

  const canRemoveFromWheel = Boolean(
    fortuneWheelApi?.hasItem &&
    selectedFortuneLabel &&
    fortuneWheelApi.canEdit() &&
    fortuneWheelApi.hasItem(selectedFortuneLabel)
  );
  if (fortuneMovieDelete) {
    fortuneMovieDelete.disabled = !canRemoveFromWheel;
  }

  fortuneMoviePreview.innerHTML = '';
  resetFortuneParentGuide();
  resetFortuneTimings();
  resetFortuneStudioInfo();
  if (typeof createMovieCard === 'function') {
    const card = createMovieCard(
      mapFortuneFilmToMovieCard(movie),
      false,
      false,
      {
        showRatings: false,
        showDate: false,
      }
    );
    fortuneMoviePreview.appendChild(card);
    moveFortuneStudioIntoPreviewCard(card);
  }

  let imdbId = movie?.imdbId || null;
  const kinopoiskId = movie?.kinopoiskId || movie?.filmId || movie?.id || null;
  const handledFromCache =
    useCachedParentGuide && displayLabel
      ? showFortuneParentGuideFromMetadata(displayLabel)
      : false;

  if (!handledFromCache) {
    if (imdbId) {
      fetchFortuneParentGuide(imdbId);
    } else {
      setFortuneParentGuideError('Для выбранного фильма нет IMDb ID.');
    }
  } else if (displayLabel && fortuneParentGuideLoads.has(displayLabel)) {
    // If metadata shows "loading" and there's an active load promise, wait for it
    const loadPromise = fortuneParentGuideLoads.get(displayLabel);
    if (loadPromise) {
      loadPromise
        .then(() => {
          // Only update if this modal is still showing the same movie
          if (
            selectedFortuneLabel === displayLabel &&
            fortuneMovieModal.style.display === 'block'
          ) {
            showFortuneParentGuideFromMetadata(displayLabel);
          }
        })
        .catch((err) => {
          console.error('Parent guide load failed', err);
          // Error is already handled by preloadFortuneParentGuide
          // Just refresh the UI to show the error state
          if (
            selectedFortuneLabel === displayLabel &&
            fortuneMovieModal.style.display === 'block'
          ) {
            showFortuneParentGuideFromMetadata(displayLabel);
          }
        });
    }
  }

  const handledTimingsFromCache = displayLabel
    ? showFortuneTimingsFromMetadata(displayLabel)
    : false;

  const handledStudioFromCache = displayLabel
    ? showFortuneStudioFromMetadata(displayLabel)
    : false;

  if (!handledTimingsFromCache) {
    if (kinopoiskId) {
      setFortuneTimingsStatus('Загружаем тайминги...');
    } else {
      setFortuneTimingsError('Для выбранного фильма нет ID Кинопоиска.');
    }
  } else if (displayLabel && fortuneTimingsLoads.has(displayLabel)) {
    const timingsPromise = fortuneTimingsLoads.get(displayLabel);
    if (timingsPromise) {
      timingsPromise
        .then(() => {
          if (
            selectedFortuneLabel === displayLabel &&
            fortuneMovieModal.style.display === 'block'
          ) {
            showFortuneTimingsFromMetadata(displayLabel);
          }
        })
        .catch((err) => {
          console.error('Timings load failed', err);
          if (
            selectedFortuneLabel === displayLabel &&
            fortuneMovieModal.style.display === 'block'
          ) {
            showFortuneTimingsFromMetadata(displayLabel);
          }
        });
    }
  }

  if (!handledStudioFromCache && imdbId && TMDB_ENABLED) {
    preloadFortuneStudioInfo(displayLabel, imdbId);
  } else if (displayLabel && fortuneStudioLoads.has(displayLabel)) {
    const studioPromise = fortuneStudioLoads.get(displayLabel);
    if (studioPromise) {
      studioPromise.finally(() => {
        if (
          selectedFortuneLabel === displayLabel &&
          fortuneMovieModal?.style.display === 'block'
        ) {
          showFortuneStudioFromMetadata(displayLabel);
        }
      });
    }
  }

  fortuneMovieModal.style.display = 'block';
  fortuneMovieModal.scrollTop = 0;
  fortuneMovieModal.scrollTo({ top: 0 });
  if (fortuneMovieContent) {
    fortuneMovieContent.scrollTop = 0;
    fortuneMovieContent.scrollTo({ top: 0 });
  }
  requestAnimationFrame(() => {
    fortuneMovieModal.scrollTop = 0;
    fortuneMovieModal.scrollTo({ top: 0 });
    if (fortuneMovieContent) {
      fortuneMovieContent.scrollTop = 0;
      fortuneMovieContent.scrollTo({ top: 0 });
    }
  });
  if (fortuneMovieClose) {
    setTimeout(() => fortuneMovieClose.focus({ preventScroll: true }), 0);
  }
}

function openFortuneMovieModalForLabel(label) {
  const normalizedLabel = (label || '').trim();
  if (!normalizedLabel) {
    return;
  }

  const metadata = fortuneItemMetadata.get(normalizedLabel) || {};
  const movie = {
    ...(metadata.movie || {}),
    fortuneLabel: normalizedLabel,
    imdbId: metadata.imdbId || (metadata.movie?.imdbId ?? null),
    kinopoiskId: metadata.kinopoiskId || (metadata.movie?.kinopoiskId ?? null),
  };

  openFortuneMovieModal(movie, {
    label: normalizedLabel,
    useCachedParentGuide: true,
    updateInputField: false,
  });
}

function closeFortuneMovieModal() {
  if (fortuneMovieModal) {
    fortuneMovieModal.style.display = 'none';
  }
  selectedFortuneKPMovie = null;
  selectedFortuneLabel = null;
  updateFortuneParentGuideImdbLink(null);
  if (fortuneItemInput) {
    fortuneItemInput.focus();
  }
}

const debouncedFortuneKPSearch = debounce(async (query, version) => {
  if (version !== fortuneSearchVersion) return;
  if (!fortuneAutoResults || !fortuneAutoResultsContainer) {
    return;
  }

  const trimmed = (query || '').trim();
  if (!trimmed || !KINOPOISK_API_KEY) {
    resetFortuneAutocomplete();
    return;
  }

  setFortuneAutocompleteVisible(true);
  showSearchLoading('fortuneAutoResultsContainer', 'fortuneAutoResults');

  try {
    const url = `${KINOPOISK_SEARCH_URL}?keyword=${encodeURIComponent(
      trimmed
    )}&page=1`;
    const res = await fetch(url, {
      headers: {
        'X-API-KEY': KINOPOISK_API_KEY,
        'Content-Type': 'application/json',
      },
    });

    if (version !== fortuneSearchVersion) return;
    if (!res.ok) {
      await handleKinopoiskErrorResponse(res);
      if (version === fortuneSearchVersion) resetFortuneAutocomplete();
      return;
    }

    const data = await res.json();
    if (version !== fortuneSearchVersion) return;
    fortuneKpResults = (data.films || []).map(mapFortuneFilmResult);

    fortuneAutoResults.innerHTML = '';
    fortuneKpResults.forEach((film, idx) => {
      const option = document.createElement('div');
      option.className = 'autocomplete-option';
      option.dataset.index = idx;
      const label = film?.fortuneLabel || getFortuneMovieLabel(film);
      option.textContent = label || 'Без названия';
      fortuneAutoResults.appendChild(option);
    });

    setFortuneAutocompleteVisible(Boolean(fortuneKpResults.length));
  } catch (err) {
    if (version !== fortuneSearchVersion) return;
    console.error('Kinopoisk autocomplete error for fortune', err);
    globalThis.PupsikProblems?.report(
      'roulette-search',
      'Не удалось выполнить поиск фильма для рулетки.',
      err,
      { type: 'error' }
    );
    resetFortuneAutocomplete();
  }
}, 120);

if (fortuneAutoResults) {
  fortuneAutoResults.addEventListener('click', async (event) => {
    const option = event.target.closest('.autocomplete-option');
    if (!option) {
      return;
    }

    const idx = Number(option.dataset.index);
    const chosenMovie = fortuneKpResults[idx] || null;
    if (!chosenMovie) {
      return;
    }

    resetFortuneAutocomplete();
    const version = fortuneSearchVersion;

    const kinopoiskId =
      chosenMovie?.kinopoiskId ||
      chosenMovie?.filmId ||
      chosenMovie?.id ||
      null;
    let imdbId = chosenMovie?.imdbId || null;

    if (!imdbId && kinopoiskId) {
      setFortuneParentGuideStatus('Ищем IMDb ID на Кинопоиске...', {
        spinner: true,
      });
      imdbId = await fetchFortuneImdbId(kinopoiskId);
      if (version !== fortuneSearchVersion) return;
    }

    selectedFortuneKPMovie = { ...chosenMovie, imdbId, kinopoiskId };
    const label =
      selectedFortuneKPMovie?.fortuneLabel ||
      getFortuneMovieLabel(selectedFortuneKPMovie);

    if (fortuneWheelApi && label) {
      fortuneWheelApi.addItem(label, {
        imdbId,
        kinopoiskId,
        movie: selectedFortuneKPMovie,
        parentGuideStatus: imdbId ? 'loading' : null,
        studioInfoStatus: imdbId && TMDB_ENABLED ? 'loading' : null,
      });
    }
  });
}

if (fortuneMovieClose) {
  fortuneMovieClose.addEventListener('click', closeFortuneMovieModal);
}

if (fortuneMovieCancel) {
  fortuneMovieCancel.addEventListener('click', closeFortuneMovieModal);
}

if (fortuneMovieModal) {
  fortuneMovieModal.addEventListener('click', (event) => {
    if (event.target === fortuneMovieModal) {
      closeFortuneMovieModal();
    }
  });
}

if (fortuneMovieDelete) {
  fortuneMovieDelete.addEventListener('click', () => {
    if (!fortuneWheelApi || !selectedFortuneLabel) {
      return;
    }

    const removed = fortuneWheelApi.removeItem(selectedFortuneLabel);
    if (removed) {
      closeFortuneMovieModal();
    }
  });
}

if (fortuneItemInput) {
  fortuneItemInput.addEventListener('input', (event) => {
    resetFortuneAutocomplete();
    debouncedFortuneKPSearch(event.target.value || '', fortuneSearchVersion);
  });
}

if (fortuneAutoResultsContainer && fortuneItemInput) {
  document.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Node)) {
      return;
    }

    const clickedInsideAutocomplete =
      fortuneAutoResultsContainer.contains(target) ||
      fortuneItemInput.contains(target);

  if (
    !clickedInsideAutocomplete &&
    fortuneAutoResultsContainer.style.display === 'block'
  ) {
    resetFortuneAutocomplete();
  }
  });
}

fortuneWheelApi = initFortuneWheel();

function initFortuneWheel() {
  const canvas = document.getElementById('wheelCanvas');
  const statusEl = document.getElementById('status');
  const fortuneItemInput = document.getElementById('fortuneItemInput');
  const itemsListEl = document.getElementById('fortuneItemsList');
  const clearBtn = document.getElementById('clearBtn');
  const resetBtn = document.getElementById('resetBtn');
  const shuffleBtn = document.getElementById('shuffleBtn');
  const durationInput = document.getElementById('spinDurationInput');
  const fortuneItemsCountValue = document.getElementById('fortuneItemsCount');
  const resultOverlay = document.getElementById('fortuneResultOverlay');
  const resultNameEl = document.getElementById('fortuneResultName');
  const fortuneDuplicateModal = document.getElementById(
    'fortuneDuplicateModal'
  );
  const fortuneDuplicateMessage = document.getElementById(
    'fortuneDuplicateMessage'
  );
  const fortuneDuplicateDetails = document.getElementById(
    'fortuneDuplicateDetails'
  );
  const fortuneDuplicateCancel = document.getElementById(
    'fortuneDuplicateCancel'
  );
  const fortuneDuplicateConfirm = document.getElementById(
    'fortuneDuplicateConfirm'
  );
  const fortuneDuplicateClose = document.getElementById(
    'fortuneDuplicateClose'
  );

  const fortuneWheelWrap = canvas ? canvas.parentElement : null;
  const fortunePointerEl =
    fortuneWheelWrap?.querySelector('.fortune-pointer') ?? null;
  let fortunePointerWidth = null;
  let lastPointerGap = null;
  let lastPointerRightValue = null;
  let lastCanvasSize = { width: 0, height: 0, dpr: 1 };
  let needsCanvasResize = true;

  const measurePointerWidth = () => {
    if (!fortunePointerEl) {
      return 0;
    }
    const rect = fortunePointerEl.getBoundingClientRect();
    if (rect.width > 0) {
      return rect.width;
    }
    const styles = window.getComputedStyle(fortunePointerEl);
    const borderRight = parseFloat(styles.borderRightWidth || '0');
    if (borderRight > 0) {
      return borderRight;
    }
    const borderLeft = parseFloat(styles.borderLeftWidth || '0');
    if (borderLeft > 0) {
      return borderLeft;
    }
    const fallbackWidth = parseFloat(styles.width || '0');
    if (fallbackWidth > 0) {
      return fallbackWidth;
    }
    return 0;
  };

  const POINTER_SHIFT = 20;

  const updatePointerPosition = (canvasWidth, canvasHeight) => {
    if (!fortunePointerEl) {
      return;
    }
    const pointerGap = Math.max(
      0,
      (canvasWidth - Math.min(canvasWidth, canvasHeight)) / 2 + 4
    );

    if (pointerGap !== lastPointerGap || fortunePointerWidth === null) {
      const measuredWidth = measurePointerWidth();
      if (measuredWidth > 0) {
        fortunePointerWidth = measuredWidth;
      } else if (fortunePointerWidth === null) {
        fortunePointerWidth = 28;
      }
      lastPointerGap = pointerGap;
    }

    const effectiveWidth = fortunePointerWidth ?? 0;
    const pointerRight = pointerGap - effectiveWidth + POINTER_SHIFT; // ← тут сдвиг
    const pointerRightValue = `${pointerRight}px`;

    if (pointerRightValue !== lastPointerRightValue) {
      fortunePointerEl.style.right = pointerRightValue;
      lastPointerRightValue = pointerRightValue;
    }
  };

  if (!canvas || !statusEl) {
    return null;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }

  const maxItems = 128;
  let items = [];
  const eliminatedItems = new Set();
  let finished = false;
  let lastEliminatedLabel = null;
  let pendingFortuneItemLabel = null;
  let pendingFortuneItemOptions = null;
  async function preloadFortuneParentGuide(label) {
    const normalizedLabel = (label || '').trim();
    if (!normalizedLabel || fortuneParentGuideLoads.has(normalizedLabel)) {
      return;
    }

    const metadata = fortuneItemMetadata.get(normalizedLabel) || {};
    if (!metadata.imdbId || metadata.parentGuideStatus === 'ready') {
      return;
    }

    setFortuneItemMetadata(normalizedLabel, {
      parentGuideStatus: 'loading',
      parentGuideError: null,
    });
    renderFortuneItemsList();

    const loadPromise = (async () => {
      try {
        const guideData = await loadFortuneParentGuideDataWithRetry(
          metadata.imdbId
        );
        const normalizedGuideData = normalizeParentGuideData(guideData);
        const hasOriginalContent = hasParentGuideContent(
          normalizedGuideData?.original || {}
        );
        if (!hasOriginalContent && !isExpectedEmptyParentGuide(guideData)) {
          throw createParentGuideLoadError('Parent guide content is empty', {
            code: 'PARENT_GUIDE_PARSE_EMPTY',
          });
        }
        setFortuneItemMetadata(normalizedLabel, {
          parentGuideStatus: 'ready',
          parentGuide: normalizedGuideData,
          parentGuideError: null,
        });
        renderFortuneItemsList();
        fortuneParentGuideLoads.delete(normalizedLabel);
        startFortuneParentGuideTranslation(
          normalizedLabel,
          normalizedGuideData
        );
      } catch (err) {
        console.error('Failed to preload parent guide', err);
        setFortuneItemMetadata(normalizedLabel, {
          parentGuideStatus: 'error',
          parentGuideError: getParentGuideErrorMessage(err),
        });
        renderFortuneItemsList();
        fortuneParentGuideLoads.delete(normalizedLabel);
      }
    })();

    fortuneParentGuideLoads.set(normalizedLabel, loadPromise);
    return loadPromise;
  }

  preloadFortuneStudioInfo = async function preloadFortuneStudioInfo(
    label,
    imdbIdOverride = null
  ) {
    const normalizedLabel = (label || '').trim();
    if (!normalizedLabel || fortuneStudioLoads.has(normalizedLabel)) {
      return;
    }

    const metadata = fortuneItemMetadata.get(normalizedLabel) || {};
    const imdbId =
      imdbIdOverride || metadata.imdbId || metadata.movie?.imdbId || null;

    if (!imdbId || !TMDB_ENABLED || metadata.studioInfoStatus === 'ready') {
      return;
    }

    setFortuneItemMetadata(normalizedLabel, {
      studioInfoStatus: 'loading',
      studioInfoError: null,
    });
    renderFortuneItemsList();

    const loadPromise = (async () => {
      try {
        const studioInfo = await fetchFortuneTmdbStudioInfo(imdbId);
        const status = studioInfo?.studios?.length ? 'ready' : 'empty';
        setFortuneItemMetadata(normalizedLabel, {
          studioInfoStatus: status,
          studioInfo: studioInfo || null,
          studioInfoError: null,
        });
      } catch (err) {
        setFortuneItemMetadata(normalizedLabel, {
          studioInfoStatus: 'error',
          studioInfoError: 'Не удалось загрузить данные о студии.',
        });
      } finally {
        renderFortuneItemsList();
        if (
          selectedFortuneLabel === normalizedLabel &&
          fortuneMovieModal?.style.display === 'block'
        ) {
          showFortuneStudioFromMetadata(normalizedLabel);
        }
        fortuneStudioLoads.delete(normalizedLabel);
      }
    })();

    fortuneStudioLoads.set(normalizedLabel, loadPromise);
    return loadPromise;
  };

  async function preloadFortuneTimings(label) {
    const normalizedLabel = (label || '').trim();
    if (!normalizedLabel || fortuneTimingsLoads.has(normalizedLabel)) {
      return;
    }

    const metadata = fortuneItemMetadata.get(normalizedLabel) || {};
    const kinopoiskId =
      metadata.kinopoiskId ||
      metadata.movie?.kinopoiskId ||
      metadata.movie?.filmId ||
      metadata.movie?.id ||
      null;

    if (!kinopoiskId || metadata.timingsStatus === 'ready') {
      return;
    }

    setFortuneItemMetadata(normalizedLabel, {
      timingsStatus: 'loading',
      timingsError: null,
    });

    const loadPromise = (async () => {
      try {
        const timingsData = await loadFortuneTimingsData(kinopoiskId);
        if (
          Array.isArray(timingsData?.timingsGroups) &&
          timingsData.timingsGroups.length > 0
        ) {
          setFortuneItemMetadata(normalizedLabel, {
            timingsStatus: 'ready',
            timingsGroups: timingsData.timingsGroups,
            timingsText: '',
            timingsAuthor: null,
            timingsError: null,
          });
        } else {
          setFortuneItemMetadata(normalizedLabel, {
            timingsStatus: 'empty',
            timingsGroups: [],
            timingsText: '',
            timingsAuthor: null,
            timingsError: null,
          });
        }

        renderFortuneItemsList();

        if (
          selectedFortuneLabel === normalizedLabel &&
          fortuneMovieModal?.style.display === 'block'
        ) {
          showFortuneTimingsFromMetadata(normalizedLabel);
        }
      } catch (err) {
        console.error('Failed to preload timings', err);
        setFortuneItemMetadata(normalizedLabel, {
          timingsStatus: 'error',
          timingsError: 'Не удалось загрузить тайминги. Попробуйте позже.',
        });

        renderFortuneItemsList();

        if (
          selectedFortuneLabel === normalizedLabel &&
          fortuneMovieModal?.style.display === 'block'
        ) {
          showFortuneTimingsFromMetadata(normalizedLabel);
        }
      } finally {
        fortuneTimingsLoads.delete(normalizedLabel);
      }
    })();

    fortuneTimingsLoads.set(normalizedLabel, loadPromise);
    return loadPromise;
  }

  function getActiveItems() {
    return items.filter((item) => !eliminatedItems.has(item));
  }

  const updateFortuneItemsCount = (count) => {
    if (fortuneItemsCountValue) {
      fortuneItemsCountValue.textContent = String(count);
    }
  };

  function resetFortuneDuplicateState() {
    pendingFortuneItemLabel = null;
    pendingFortuneItemOptions = null;
    if (fortuneDuplicateDetails) {
      fortuneDuplicateDetails.textContent = '';
    }
  }

  function showFortuneDuplicateNotice(match, label, options = {}) {
    if (!fortuneDuplicateModal || !fortuneDuplicateMessage) {
      commitFortuneItem(label, options);
      resetFortuneDuplicateState();
      return;
    }

    const displayTitle = (match?.title || label || '').trim();
    const displayYear = extractYearValue(match?.year);
    const originalTitle = (
      match?.originalTitle ||
      match?.original_title ||
      ''
    ).trim();

    const baseMessageParts = [];
    if (displayTitle) {
      baseMessageParts.push(`«${displayTitle}»`);
    }
    if (displayYear) {
      baseMessageParts.push(`(${displayYear})`);
    }

    const baseMessage =
      baseMessageParts.length > 0
        ? `Фильм ${baseMessageParts.join(' ')} уже есть в списке просмотренных.`
        : 'Этот фильм уже есть в списке просмотренных.';

    fortuneDuplicateMessage.textContent = baseMessage;
    if (fortuneDuplicateDetails) {
      if (
        originalTitle &&
        normalizeFortuneText(originalTitle) !==
          normalizeFortuneText(displayTitle)
      ) {
        fortuneDuplicateDetails.textContent = `Оригинальное название: ${originalTitle}`;
      } else {
        fortuneDuplicateDetails.textContent = '';
      }
    }

    fortuneDuplicateModal.style.display = 'block';
    if (statusEl) {
      statusEl.textContent = 'Фильм уже есть в списке просмотренных.';
    }
    if (fortuneDuplicateConfirm) {
      setTimeout(() => fortuneDuplicateConfirm.focus(), 0);
    }
  }

  function commitFortuneItem(value, options = {}) {
    const previousMetadata = fortuneItemMetadata.get(value) || {};
    const resolvedKinopoiskId =
      options.kinopoiskId ??
      previousMetadata.kinopoiskId ??
      (typeof extractKinopoiskIdFromValue === 'function'
        ? extractKinopoiskIdFromValue(value)
        : null);

    items.push(value);
    setFortuneItemMetadata(value, {
      imdbId: options.imdbId ?? previousMetadata.imdbId ?? null,
      kinopoiskId: resolvedKinopoiskId ?? null,
      movie: options.movie ?? previousMetadata.movie ?? null,
      parentGuideStatus:
        options.parentGuideStatus ?? previousMetadata.parentGuideStatus ?? null,
      studioInfo: options.studioInfo ?? previousMetadata.studioInfo ?? null,
      studioInfoStatus:
        options.studioInfoStatus ?? previousMetadata.studioInfoStatus ?? null,
      studioInfoError:
        options.studioInfoError ?? previousMetadata.studioInfoError ?? null,
    });
    if (fortuneItemInput) fortuneItemInput.value = '';
    refreshGame();
    if (options.studioInfoStatus === 'loading' && options.imdbId) {
      preloadFortuneStudioInfo(value, options.imdbId);
    }
    if (
      options.parentGuideStatus === 'loading' ||
      previousMetadata.parentGuideStatus === 'loading'
    ) {
      preloadFortuneParentGuide(value);
    }
    if (resolvedKinopoiskId) {
      preloadFortuneTimings(value);
    }
  }

  function alreadyEntered(value, options) {
    // A manually typed title may omit the release year shown by search.
    // Keep remakes separate when both years are known.
    const normalize = (label) =>
      label
        .toLowerCase()
        .replace(/ё/g, 'е')
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim() || label;
    const identity = (label) => {
      const year = label.match(/\s+\(((?:19|20)\d{2})\)$/);
      const full = normalize(label);
      return {
        full,
        title: year ? normalize(label.slice(0, year.index)) : full,
      };
    };
    const candidate = identity(value);
    const kpId =
      options.kinopoiskId ||
      options.movie?.filmId ||
      extractKinopoiskIdFromValue(value);
    return items.some((label) => {
      const metadata = fortuneItemMetadata.get(label);
      if (kpId && String(metadata?.kinopoiskId) === String(kpId)) return true;
      if (options.imdbId && options.imdbId === metadata?.imdbId) return true;
      const existing = identity(label);
      return (
        existing.full === candidate.full ||
        existing.full === candidate.title ||
        existing.title === candidate.full
      );
    });
  }

  function addFortuneItem(label, options = {}) {
    if (pendingSpin || finished) return;
    const value = (label || '').trim();
    if (!value) return;
    resetFortuneAutocomplete();
    if (alreadyEntered(value, options)) {
      statusEl.textContent = 'Этот фильм уже есть в списке рулетки.';
      return;
    }
    if (items.length >= maxItems) {
      statusEl.textContent = 'Нельзя добавить больше 128 фильмов для рулетки.';
      return;
    }
    if (!options.skipDuplicateCheck) {
      const match = findFortuneMovieMatch(parseFortuneLabel(value), allMovies);
      if (match) {
        pendingFortuneItemLabel = value;
        pendingFortuneItemOptions = options;
        showFortuneDuplicateNotice(match, value, options);
        return;
      }
    }
    commitFortuneItem(value, options);
    resetFortuneDuplicateState();
  }

  function hasFortuneItem(label) {
    const normalizedLabel = (label || '').trim();
    if (!normalizedLabel) {
      return false;
    }

    return getActiveItems().includes(normalizedLabel);
  }

  function removeFortuneItem(label) {
    const normalizedLabel = (label || '').trim();
    if (!normalizedLabel || pendingSpin || finished) {
      return false;
    }

    if (!hasFortuneItem(normalizedLabel)) return false;
    items.splice(items.indexOf(normalizedLabel), 1);
    fortuneParentGuideLoads.delete(normalizedLabel);
    fortuneTimingsLoads.delete(normalizedLabel);
    fortuneItemMetadata.delete(normalizedLabel);
    refreshGame();
    return true;
  }

  if (fortuneDuplicateCancel) {
    fortuneDuplicateCancel.addEventListener('click', () => {
      closeModal('fortuneDuplicateModal');
      resetFortuneDuplicateState();
      if (fortuneItemInput) {
        fortuneItemInput.focus();
      }
    });
  }

  if (fortuneDuplicateClose) {
    fortuneDuplicateClose.addEventListener('click', () => {
      closeModal('fortuneDuplicateModal');
      resetFortuneDuplicateState();
      if (fortuneItemInput) {
        fortuneItemInput.focus();
      }
    });
  }

  if (fortuneDuplicateConfirm) {
    fortuneDuplicateConfirm.addEventListener('click', () => {
      const pendingLabel = pendingFortuneItemLabel;
      const pendingOptions = pendingFortuneItemOptions;
      closeModal('fortuneDuplicateModal');
      resetFortuneDuplicateState();
      if (pendingLabel) {
        addFortuneItem(pendingLabel, {
          ...pendingOptions,
          skipDuplicateCheck: true,
        });
      }
    });
  }

  if (fortuneDuplicateModal) {
    fortuneDuplicateModal.addEventListener('click', (event) => {
      if (event.target === fortuneDuplicateModal) {
        resetFortuneDuplicateState();
        if (fortuneItemInput) {
          setTimeout(() => fortuneItemInput.focus(), 0);
        }
      }
    });
  }

  function renderFortuneItemsList() {
    const activeItems = getActiveItems();
    updateFortuneItemsCount(activeItems.length);

    if (!itemsListEl) {
      return;
    }

    itemsListEl.innerHTML = '';

    const activeItemColors = new Map();
    if (activeItems.length > 0) {
      activeItems.forEach((label, index) => {
        activeItemColors.set(label, colorForIndex(index, activeItems.length));
      });
    }

    const createFortuneSearchLink = (
      href,
      ariaLabel,
      extraClass,
      iconSrc = 'images/kinopoisk-icon-main.svg'
    ) => {
      const link = document.createElement('a');
      link.href = href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.className = ['fortune-items-link', extraClass]
        .filter(Boolean)
        .join(' ');
      link.setAttribute('aria-label', ariaLabel);
      link.title = ariaLabel;
      const icon = document.createElement('img');
      icon.src = iconSrc;
      icon.alt = '';
      icon.className = 'fortune-items-link-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.draggable = false;
      link.appendChild(icon);
      return link;
    };

    if (items.length === 0) {
      const emptyEl = document.createElement('li');
      emptyEl.className = 'fortune-items-empty';
      emptyEl.textContent = 'Список пуст. Добавьте фильм выше.';
      itemsListEl.appendChild(emptyEl);
      return;
    }

    const appendItem = (label, options = {}) => {
      const { isEliminated = false, color } = options;
      const metadata = fortuneItemMetadata.get(label) || {};
      const listItem = document.createElement('li');
      listItem.className = 'fortune-items-list-item';
      if (isEliminated) {
        listItem.setAttribute('data-fortune-item-state', 'eliminated');
      }
      const colorStrip = document.createElement('span');
      colorStrip.className = 'fortune-items-color-strip';
      colorStrip.setAttribute('aria-hidden', 'true');
      if (color) {
        colorStrip.style.setProperty('--fortune-item-color', color);
      }
      listItem.appendChild(colorStrip);

      const titleEl = document.createElement('span');
      titleEl.className = 'fortune-items-list-title';
      titleEl.textContent = label;
      listItem.appendChild(titleEl);

      const actionsEl = document.createElement('div');
      actionsEl.className = 'fortune-items-list-actions';

      const searchLabel = label.trim();
      const encodedLabel = encodeURIComponent(searchLabel || label);
      const kpAriaLabel = `Открыть поиск Кинопоиска для «${label}»`;
      const imdbAriaLabel = `Открыть поиск IMDb для «${label}»`;
      const kinopoiskLink = createFortuneSearchLink(
        `https://www.kinopoisk.ru/index.php?kp_query=${encodedLabel}`,
        kpAriaLabel,
        'fortune-items-link-kinopoisk'
      );
      const imdbLink = createFortuneSearchLink(
        `https://www.imdb.com/find/?q=${encodedLabel}&s=tt`,
        imdbAriaLabel,
        'fortune-items-link-imdb',
        'images/imdb_icon.webp'
      );
      actionsEl.appendChild(kinopoiskLink);
      actionsEl.appendChild(imdbLink);

      const parentGuideStatus = metadata.parentGuideStatus;
      const parentGuideAction = document.createElement('div');
      parentGuideAction.className = 'fortune-items-parent-guide';

      if (parentGuideStatus === 'loading') {
        const loader = document.createElement('button');
        loader.type = 'button';
        loader.className =
          'fortune-parent-guide-indicator fortune-parent-guide-indicator--loading';
        loader.title = 'Открыть модальное окно (загрузка...)';
        loader.innerHTML = '<span class="fortune-parent-guide-spinner"></span>';
        loader.addEventListener('click', () => {
          openFortuneMovieModalForLabel(label);
        });
        parentGuideAction.appendChild(loader);
      } else {
        const parentGuideBtn = document.createElement('button');
        parentGuideBtn.type = 'button';
        parentGuideBtn.className = 'fortune-parent-guide-indicator';
        parentGuideBtn.textContent = 'PG';

        if (parentGuideStatus === 'ready') {
          parentGuideBtn.classList.add('fortune-parent-guide-indicator--ready');
          parentGuideBtn.title = 'Открыть родительский гайд';
        } else if (parentGuideStatus === 'error') {
          parentGuideBtn.classList.add('fortune-parent-guide-indicator--error');
          parentGuideBtn.title =
            metadata.parentGuideError ||
            'Не удалось загрузить родительский гайд';
        } else if (metadata.imdbId) {
          parentGuideBtn.title = 'Открыть модальное окно и загрузить гайд';
        } else {
          parentGuideBtn.title = 'Открыть модальное окно (IMDb ID не найден)';
        }

        parentGuideBtn.addEventListener('click', () => {
          const latestMetadata = fortuneItemMetadata.get(label) || metadata;

          if (
            latestMetadata.imdbId &&
            latestMetadata.parentGuideStatus !== 'ready'
          ) {
            preloadFortuneParentGuide(label);
          }

          openFortuneMovieModalForLabel(label);
        });

        parentGuideAction.appendChild(parentGuideBtn);
      }

      actionsEl.appendChild(parentGuideAction);

      if (!isEliminated) {
        const removeBtn = document.createElement('button');
        removeBtn.disabled = Boolean(pendingSpin || finished);
        removeBtn.type = 'button';
        removeBtn.className = 'fortune-items-remove';
        removeBtn.setAttribute('aria-label', `Удалить «${label}» из списка`);
        removeBtn.title = 'Удалить';
        removeBtn.innerHTML = '<span aria-hidden="true">✕</span>';
        removeBtn.addEventListener('click', () => {
          removeFortuneItem(label);
        });

        actionsEl.appendChild(removeBtn);
      }

      listItem.appendChild(actionsEl);
      itemsListEl.appendChild(listItem);
      return listItem;
    };

    items.forEach((label) => {
      const isEliminated = eliminatedItems.has(label);
      const itemColor = isEliminated ? null : activeItemColors.get(label);
      const listItem = appendItem(label, { isEliminated, color: itemColor });

      if (!isEliminated) {
        return;
      }

      if (label === lastEliminatedLabel) {
        requestAnimationFrame(() => {
          listItem.classList.add(
            'fortune-items-list-item--eliminated',
            'fortune-items-list-item--animate'
          );
        });
      } else {
        listItem.classList.add('fortune-items-list-item--eliminated');
      }
    });

    lastEliminatedLabel = null;
  }

  // ============= TICK SOUND: Sound loading =============
  let tickBase = null;
  const tickAudioPath = 'Music/ding.mp3';
  const kazinoWinnerLabel = 'Не бей копытом (2004)';
  let kazinoWinnerBase = null;

  function normalizeRouletteSpinVolume(volume) {
    const parsed = Number(volume);
    if (!Number.isFinite(parsed)) {
      return 0.5;
    }
    return Math.min(1, Math.max(0, parsed));
  }

  function resolveRouletteSpinVolume() {
    if (typeof getRouletteSpinVolume === 'function') {
      return getRouletteSpinVolume();
    }
    if (typeof DEFAULT_ROULETTE_SPIN_VOLUME !== 'undefined') {
      return DEFAULT_ROULETTE_SPIN_VOLUME;
    }
    return 0.5;
  }

  function updateTickBaseVolume(volume) {
    const resolved = normalizeRouletteSpinVolume(
      volume ?? resolveRouletteSpinVolume()
    );
    if (tickBase) {
      tickBase.volume = resolved;
    }
  }

  // Load tick sound once
  (function loadTickSound() {
    const audio = new Audio();
    audio.src = tickAudioPath;
    audio.preload = 'auto';
    audio.volume = normalizeRouletteSpinVolume(resolveRouletteSpinVolume());
    // Load it silently
    audio.load();
    tickBase = audio;
  })();

  (function loadKazinoWinnerSound() {
    const audio = new Audio();
    audio.src = 'Music/Kazino.mp3';
    audio.preload = 'auto';
    audio.volume = 0.2;
    audio.load();
    kazinoWinnerBase = audio;
  })();

  if (typeof window !== 'undefined') {
    window.addEventListener('roulette:spin-volume-change', (event) => {
      updateTickBaseVolume(event?.detail?.volume);
    });
  }

  // Function to play tick sound by cloning
  function playTick() {
    if (!tickBase) return;
    try {
      const clone = tickBase.cloneNode();
      const resolvedVolume = normalizeRouletteSpinVolume(
        resolveRouletteSpinVolume()
      );
      tickBase.volume = resolvedVolume;
      clone.volume = resolvedVolume;
      clone.play().catch(() => {
        /* ignore */
      });
    } catch (err) {
      /* ignore cloning errors */
    }
  }

  function playKazinoWinnerSound() {
    if (!kazinoWinnerBase) return;
    try {
      const clone = kazinoWinnerBase.cloneNode();
      clone.volume = 0.25;
      clone.play().catch(() => {
        /* ignore */
      });
    } catch (err) {
      /* ignore cloning errors */
    }
  }
  // ======================================================

  let rotation = 0;
  let pendingSpin = null;
  let spinFrame = null;
  let spinStartTime = 0;
  let spinDurationMs = 15000;
  const pointerAngle = 0;
  const reducedMotion = window.matchMedia?.(
    '(prefers-reduced-motion: reduce)'
  ).matches;
  // Use the spin clock for the entire reveal, including pause and reload.
  const revealDuration = 2500;
  const collapseStart = 1740;
  const finalists = fortuneWheelWrap?.querySelector('.fortune-finalists');
  const finalistCards = finalists ? [...finalists.children] : [];
  const resultPoster = document.getElementById('fortuneResultPoster');
  let reveal = null;

  // ============= TICK SOUND: State for ticks =============
  let segmentsCount = 0; // Number of segments for current spin
  let lastTickSegmentIndex = null; // Last segment index under the pointer
  const pointerOffsetDeg = 0; // Pointer offset in degrees (0 = right side)
  // =======================================================
  const placeholderColors = [
    'hsl(0deg 84% 55%)',
    'hsl(24deg 86% 57%)',
    'hsl(44deg 88% 58%)',
    'hsl(126deg 45% 50%)',
    'hsl(173deg 55% 46%)',
    'hsl(196deg 68% 52%)',
    'hsl(230deg 60% 55%)',
    'hsl(286deg 55% 58%)',
  ];
  const placeholderSegmentsCount = placeholderColors.length;
  const idleAngularVelocity = (Math.PI * 2) / 24000;
  let idleRotation = 0;
  let idleAnimationId = null;
  let idleLastTimestamp = null;
  let idleActive = false;

  function hideResultOverlay() {
    reveal = null;
    fortuneWheelWrap?.classList.remove('is-eliminating');
    resultOverlay?.classList.remove('visible');
    resultOverlay?.setAttribute('aria-hidden', 'true');
  }

  function startReveal() {
    const active = getActiveItems();
    const angle = (Math.PI * 2) / active.length;
    const index =
      Math.floor(normalizeAngle(pointerAngle - rotation) / angle) %
      active.length;
    const label = active[index];
    reveal = { index, label, focus: 0, collapse: 0 };
    statusEl.textContent = 'Выбывает ' + label;
    fortuneWheelWrap?.classList.add('is-eliminating');
    if (resultNameEl) resultNameEl.textContent = label;
    if (resultPoster)
      setRoulettePoster(resultPoster, buildFortuneWinnerMovie(label));

    if (label === kazinoWinnerLabel) playKazinoWinnerSound();
    else if (active.length > 2 && typeof playLoseSound === 'function')
      playLoseSound();
  }

  function animateReveal(elapsed) {
    if (!reveal) startReveal();
    const show = elapsed >= (reducedMotion ? 0 : 550) && elapsed < 1940;
    if (resultOverlay && resultOverlay.classList.contains('visible') !== show) {
      resultOverlay.classList.toggle('visible', show);
      resultOverlay.setAttribute('aria-hidden', String(!show));
    }
    const progress = Math.max(
      0,
      Math.min(1, (elapsed - collapseStart) / (revealDuration - collapseStart))
    );
    reveal.focus = reducedMotion ? 1 : Math.min(1, elapsed / 220);
    reveal.collapse = reducedMotion
      ? 0
      : progress * progress * (3 - 2 * progress);
  }

  function updateFinalists(active) {
    const duel = active.length === 2;
    if (duel && !pendingSpin) rotation = Math.PI / 2;
    if (!finalists) return;
    finalists.hidden = !duel && !finished;
    fortuneWheelWrap.classList.toggle('has-finalists', duel);
    fortuneWheelWrap.classList.toggle('has-winner', finished);
    if (finalists.hidden) {
      finalistCards.forEach((card) => delete card.dataset.label);
      return;
    }
    finalistCards.forEach((card, index) => {
      const label = active[index];
      card.hidden = !label;
      if (!label || card.dataset.label === label) return;
      card.dataset.label = label;
      card.querySelector('strong').textContent = label;
      setRoulettePoster(
        card.querySelector('img'),
        buildFortuneWinnerMovie(label)
      );
    });
  }

  const parseDurationSeconds = (value) => {
    if (value === null || value === undefined) {
      return null;
    }

    const normalized = String(value).trim().replace(',', '.');
    if (!normalized) {
      return null;
    }

    const parsed = Number(normalized);
    if (!Number.isSafeInteger(Math.round(parsed) * 1000)) {
      return null;
    }

    return Math.max(1, Math.round(parsed));
  };

  // One draft per tab. Keep the chosen angle across reloads, never the winner
  // or the potentially large guides, translations and timing caches.
  const draftKey = 'pupsiktv.roulette.v1';
  function discardDraft() {
    try {
      window.sessionStorage.removeItem(draftKey);
    } catch {
      // Storage may be disabled by the browser.
    }
  }

  function saveDraft() {
    if (finished || !items.length) {
      discardDraft();
      return;
    }
    try {
      const entries = items.map((label) => {
        const { kinopoiskId, imdbId, movie } =
          fortuneItemMetadata.get(label) || {};
        return { label, kinopoiskId, imdbId, movie };
      });
      window.sessionStorage.setItem(
        draftKey,
        JSON.stringify({
          entries,
          eliminated: [...eliminatedItems],
          spinDurationMs,
          rotation,
          pendingSpin,
        })
      );
    } catch {
      // A stale snapshot would silently undo the latest change on reload.
      discardDraft();
    }
  }

  function restoreDraft() {
    try {
      const raw = window.sessionStorage.getItem(draftKey);
      if (raw === null) return;
      const {
        entries,
        eliminated,
        spinDurationMs: duration,
        rotation: angle,
        pendingSpin: spin,
      } = JSON.parse(raw);
      const validId = (id) =>
        id == null || typeof id === 'string' || Number.isSafeInteger(id);
      if (
        !Array.isArray(entries) ||
        !entries.length ||
        entries.length > maxItems ||
        !Array.isArray(eliminated) ||
        eliminated.length > entries.length ||
        !Number.isSafeInteger(duration) ||
        duration < 1000 ||
        duration % 1000 ||
        !Number.isFinite(angle)
      )
        return discardDraft();

      const labels = new Set();
      for (const { label, kinopoiskId, imdbId, movie } of entries) {
        if (
          typeof label !== 'string' ||
          !label ||
          label.trim() !== label ||
          labels.has(label) ||
          !validId(kinopoiskId) ||
          !validId(imdbId) ||
          (movie != null && (typeof movie !== 'object' || Array.isArray(movie)))
        ) {
          return discardDraft();
        }
        labels.add(label);
      }
      if (
        new Set(eliminated).size !== eliminated.length ||
        eliminated.some((label) => !labels.has(label))
      )
        return discardDraft();
      if (
        spin !== null &&
        (entries.length - eliminated.length < 2 ||
          !Number.isFinite(spin.start) ||
          !Number.isFinite(spin.target) ||
          spin.start < 0 ||
          spin.start >= Math.PI * 2 ||
          spin.target <= spin.start ||
          !Number.isFinite(spin.elapsed) ||
          spin.elapsed < 0 ||
          spin.elapsed > duration + revealDuration)
      ) {
        return discardDraft();
      }

      for (const { label, kinopoiskId, imdbId, movie } of entries) {
        setFortuneItemMetadata(label, { kinopoiskId, imdbId, movie });
      }
      items = [...labels];
      eliminated.forEach((label) => eliminatedItems.add(label));
      spinDurationMs = duration;
      rotation = angle;
      pendingSpin = spin;
      if (durationInput) durationInput.value = String(duration / 1000);
    } catch {
      discardDraft();
    }
  }

  restoreDraft();
  if (durationInput) {
    const fallbackSeconds = Math.round(spinDurationMs / 1000);
    const initial = parseDurationSeconds(durationInput.value);
    let lastValidDurationSeconds = initial ?? fallbackSeconds;

    lastValidDurationSeconds = Math.max(1, lastValidDurationSeconds);
    durationInput.value = String(lastValidDurationSeconds);
    spinDurationMs = lastValidDurationSeconds * 1000;

    const commitDuration = (rawValue) => {
      if (pendingSpin) return;
      const seconds =
        parseDurationSeconds(rawValue) ?? lastValidDurationSeconds;
      if (seconds !== lastValidDurationSeconds) {
        lastValidDurationSeconds = seconds;
        spinDurationMs = seconds * 1000;
        saveDraft();
      }
    };

    durationInput.addEventListener('input', (event) =>
      commitDuration(event.target.value)
    );
    const formatDuration = () => {
      commitDuration(durationInput.value);
      durationInput.value = String(lastValidDurationSeconds);
    };
    durationInput.addEventListener('change', formatDuration);
    durationInput.addEventListener('blur', formatDuration);
  }

  function normalizeAngle(angle) {
    const tau = Math.PI * 2;
    return ((angle % tau) + tau) % tau;
  }

  function stepIdleAnimation(timestamp) {
    if (!idleActive) {
      idleAnimationId = null;
      idleLastTimestamp = null;
      return;
    }

    if (typeof timestamp === 'number') {
      if (idleLastTimestamp !== null) {
        const delta = timestamp - idleLastTimestamp;
        idleRotation = normalizeAngle(
          idleRotation + delta * idleAngularVelocity
        );
      }
      idleLastTimestamp = timestamp;
    }

    drawWheel();

    if (idleActive) {
      idleAnimationId = requestAnimationFrame(stepIdleAnimation);
    }
  }

  function startIdleAnimation() {
    if (idleActive) {
      return;
    }
    idleActive = true;
    idleLastTimestamp = null;
    idleAnimationId = requestAnimationFrame(stepIdleAnimation);
  }

  function stopIdleAnimation() {
    if (!idleActive) {
      return;
    }
    idleActive = false;
    if (idleAnimationId !== null) {
      cancelAnimationFrame(idleAnimationId);
      idleAnimationId = null;
    }
    idleLastTimestamp = null;
  }

  let isCanvasInView = true;
  const isMenuVisible = () =>
    !musicMenu ||
    (musicMenu.classList.contains('open') &&
      !musicMenu.classList.contains('collapsed'));

  function syncIdleAnimation() {
    if (
      !reducedMotion &&
      isCanvasInView &&
      isMenuVisible() &&
      items.length === 0
    ) {
      startIdleAnimation();
    } else {
      stopIdleAnimation();
    }
  }

  function easeOutCubic(t) {
    const clamped = Math.min(1, Math.max(0, t));
    return 1 - Math.pow(1 - clamped, 3);
  }

  // ============= TICK SOUND: handleWheelTick function =============
  function handleWheelTick(currentRotationDeg) {
    // Normalize angle to [0, 360)
    let angle = currentRotationDeg % 360;
    if (angle < 0) angle += 360;

    // If no segments, exit
    if (segmentsCount <= 0) return;

    // Calculate angle per segment
    const segmentAngle = 360 / segmentsCount;

    // Calculate angle under the pointer
    const angleUnderPointer = (angle + pointerOffsetDeg) % 360;

    // Determine current segment index
    const currentSegmentIndex = Math.floor(angleUnderPointer / segmentAngle);

    // If segment changed, play tick
    if (currentSegmentIndex !== lastTickSegmentIndex) {
      lastTickSegmentIndex = currentSegmentIndex;
      playTick();
    }
  }
  // ================================================================

  function dprScaleCanvas(cnv) {
    const rect = cnv.getBoundingClientRect();
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const width = Math.max(1, Math.round(rect.width || cnv.width || 1));
    const height = Math.max(1, Math.round(rect.height || cnv.height || 1));
    const sizeChanged =
      width !== lastCanvasSize.width ||
      height !== lastCanvasSize.height ||
      dpr !== lastCanvasSize.dpr;

    if (sizeChanged) {
      cnv.width = width * dpr;
      cnv.height = height * dpr;
      const context = cnv.getContext('2d');
      if (context) {
        context.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      lastCanvasSize = { width, height, dpr };
    }

    return lastCanvasSize;
  }

  function ensureCanvasSize() {
    if (
      !needsCanvasResize &&
      lastCanvasSize.width > 0 &&
      lastCanvasSize.height > 0
    ) {
      return lastCanvasSize;
    }
    const size = dprScaleCanvas(canvas);
    needsCanvasResize = false;
    return size;
  }

  function shuffleArray(array) {
    const cloned = [...array];
    for (let i = cloned.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [cloned[i], cloned[j]] = [cloned[j], cloned[i]];
    }
    return cloned;
  }

  function colorForIndex(i, n) {
    if (n === 2) return i ? '#ff5480' : '#3ddcff';
    if (n === 1 && finished) return '#9b6829';
    return `hsl(${Math.round((360 * i) / Math.max(1, n))}deg 75% 55%)`;
  }

  function sectorFill(index, count, radius) {
    if (count !== 2 && !(count === 1 && (finished || reveal)))
      return colorForIndex(index, count);
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    const colors =
      count === 1
        ? ['#6b4122', '#37203c', '#cb8f40']
        : index
          ? ['#6c153f', '#b62a59', '#ff6a7a']
          : ['#15235e', '#125597', '#28d7fc'];
    gradient.addColorStop(0, colors[0]);
    gradient.addColorStop(0.82, colors[1]);
    gradient.addColorStop(1, colors[2]);
    return gradient;
  }

  function drawWheel() {
    const { width: w, height: h } = ensureCanvasSize();
    const size = Math.min(w, h);
    const cx = w / 2;
    const cy = h / 2;
    const radius = Math.max(40, size / 2 - 12);

    ctx.clearRect(0, 0, w, h);

    const activeItems = getActiveItems();
    const usePlaceholder = items.length === 0;
    const segmentCount = usePlaceholder
      ? placeholderSegmentsCount
      : Math.max(1, activeItems.length);
    const collapse = reveal?.collapse || 0;
    const focus = reveal?.focus || 0;
    if (segmentCount === 2 && fortuneWheelWrap && (reveal || !pendingSpin)) {
      fortuneWheelWrap.style.setProperty(
        '--fortune-center-opacity',
        String(1 - collapse)
      );
    }
    const segAngle = (Math.PI * 2) / (segmentCount - collapse);
    // Keep the remaining arcs contiguous as the eliminated sector shrinks.
    // The last pair settles on a vertical split, aligned with its two posters.
    const realign =
      segmentCount === 3
        ? normalizeAngle(Math.PI / 2 - rotation + Math.PI) - Math.PI
        : 0;
    const wheelAngle = usePlaceholder
      ? idleRotation
      : rotation + realign * collapse;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(wheelAngle);

    let end = 0;
    for (let i = 0; i < segmentCount; i += 1) {
      const selected = reveal?.index === i;
      const start = end;
      end += segAngle * (selected ? 1 - collapse : 1);
      const mid = (start + end) / 2;
      const dim = !selected && focus * (1 - collapse);
      ctx.save();
      ctx.globalAlpha = selected ? 1 - collapse : 1 - dim * 0.66;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, radius, start, end);
      ctx.closePath();
      ctx.fillStyle = usePlaceholder
        ? placeholderColors[i % placeholderColors.length]
        : sectorFill(i, segmentCount, radius);
      ctx.fill();
      if (collapse && !selected) {
        const nextIndex = i > reveal.index ? i - 1 : i;
        ctx.save();
        ctx.globalAlpha = collapse;
        ctx.fillStyle = sectorFill(nextIndex, segmentCount - 1, radius);
        ctx.fill();
        ctx.restore();
      }

      if (segmentCount > 1) {
        ctx.strokeStyle = usePlaceholder
          ? 'rgba(255,255,255,0.28)'
          : 'rgba(0,0,0,0.35)';
        ctx.lineWidth = usePlaceholder ? 2 : 1.5;
        ctx.stroke();
      }

      if (selected) {
        ctx.strokeStyle = '#fff5c3';
        ctx.lineWidth = 4;
        ctx.shadowBlur = 18 * focus;
        ctx.shadowColor = '#ffbd58';
        ctx.stroke();
      }

      if ((segmentCount === 2 || finished) && finalistCards[i]) {
        const card = finalistCards[i];
        const distance = finished
          ? 0
          : radius * 0.575 * (selected ? 1 : 1 - collapse);
        const x = Math.cos(wheelAngle + mid) * distance;
        const y = Math.sin(wheelAngle + mid) * distance;
        const scale = finished
          ? 1.28
          : selected
            ? 1 - collapse
            : 1 + collapse * 0.28;
        card.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px) scale(${scale})`;
        card.style.opacity = String(selected ? 1 - collapse : 1 - dim * 0.72);
      } else if (!usePlaceholder) {
        if (segmentCount === 3) ctx.globalAlpha *= 1 - collapse;
        ctx.save();
        ctx.rotate(mid);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';

        const fontSize = Math.max(
          10,
          Math.min(
            18,
            Math.floor(radius * 0.095 * (8 / Math.sqrt(segmentCount)))
          )
        );
        ctx.font = `600 ${fontSize}px system-ui, -apple-system, Segoe UI, Roboto, Inter, Arial`;
        ctx.fillStyle = '#fff';
        ctx.shadowColor = 'rgba(0,0,0,0.55)';
        ctx.shadowBlur = 6;
        ctx.shadowOffsetY = 2;

        const label = String(activeItems[i] ?? '');
        const maxTextWidth = radius * 0.8;
        let display = label;
        while (
          ctx.measureText(display).width > maxTextWidth &&
          display.length > 3
        ) {
          display = display.slice(0, -2);
        }
        if (display !== label) {
          display = `${display.slice(0, -1)}…`;
        }

        ctx.fillText(display, radius * 0.25, 0, Math.max(1, radius * 0.7));
        ctx.restore();
      }
      ctx.restore();
    }

    ctx.beginPath();
    ctx.arc(0, 0, Math.max(18, radius * 0.09), 0, Math.PI * 2);
    ctx.fillStyle = '#10132c';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.stroke();

    ctx.restore();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.arc(0, 0, radius + 4, 0, Math.PI * 2);
    ctx.strokeStyle =
      segmentCount === 2 || finished ? '#ffdb91' : 'rgba(255,255,255,0.1)';
    ctx.lineWidth = segmentCount === 2 || finished ? 3 : 8;
    ctx.stroke();
    ctx.restore();

    updatePointerPosition(w, h);
  }

  function finishRound() {
    const active = getActiveItems();
    const eliminated = reveal.label;
    eliminatedItems.add(eliminated);
    lastEliminatedLabel = eliminated;
    finished = active.length === 2;
    pendingSpin = null;
    spinFrame = null;
    refreshGame();

    if (finished) {
      const [winner] = getActiveItems();
      statusEl.textContent =
        'Победитель — ' +
        winner +
        '. Для новой игры нажмите «Сбросить» или «Очистить».';
      showFortuneWinnerModal(winner);
      return;
    }

    statusEl.textContent =
      'Выбывает ' +
      eliminated +
      '. Осталось фильмов — ' +
      (active.length - 1) +
      '.';
  }

  function animate(now) {
    if (!pendingSpin || spinFrame === null) return;
    const { start, target } = pendingSpin;
    const elapsed = Math.max(0, now - spinStartTime);
    const progress = Math.min(1, elapsed / spinDurationMs);
    if (progress >= 1) {
      rotation = normalizeAngle(target);
      const afterStop = elapsed - spinDurationMs;
      animateReveal(afterStop);
      if (afterStop >= revealDuration) {
        finishRound();
        return;
      }
    } else {
      const eased =
        segmentsCount === 2
          ? 1 - Math.pow(1 - progress, 3.65)
          : easeOutCubic(progress);
      rotation = reducedMotion ? start : start + (target - start) * eased;
      if (reducedMotion) {
        const countdown =
          'До остановки — ' +
          Math.ceil((spinDurationMs - elapsed) / 1000) +
          ' сек.';
        if (statusEl.textContent !== countdown)
          statusEl.textContent = countdown;
      } else {
        handleWheelTick((rotation * 180) / Math.PI);
      }
    }
    drawWheel();
    spinFrame = requestAnimationFrame(animate);
  }

  function pauseSpin() {
    if (!pendingSpin || spinFrame === null) return;
    cancelAnimationFrame(spinFrame);
    spinFrame = null;
    pendingSpin.elapsed = Math.min(
      spinDurationMs + revealDuration,
      performance.now() - spinStartTime
    );
    saveDraft();
  }

  function resumeSpin() {
    if (!pendingSpin || spinFrame !== null || !isMenuVisible()) return;
    segmentsCount = getActiveItems().length;
    lastTickSegmentIndex = null;
    spinStartTime = performance.now() - pendingSpin.elapsed;
    spinFrame = requestAnimationFrame(animate);
  }

  function spin() {
    const activeItems = getActiveItems();
    if (pendingSpin || finished || activeItems.length < 2) return;

    stopIdleAnimation();
    hideResultOverlay();
    resetFortuneAutocomplete();
    const segmentAngle = (Math.PI * 2) / activeItems.length;
    const eliminationIndex = Math.floor(Math.random() * activeItems.length);
    const randomOffset = activeItems.length === 2
      ? 0.4 + Math.random() * 0.2
      : 0.15 + Math.random() * 0.7;
    const finalRotation = normalizeAngle(
      pointerAngle - (eliminationIndex + randomOffset) * segmentAngle
    );

    const currentRotation = normalizeAngle(rotation);
    let delta = finalRotation - currentRotation;
    if (delta <= 0) {
      delta += Math.PI * 2;
    }

    const extraTurns =
      Math.max(3, Math.round(spinDurationMs / 1000) + 2) +
      Math.floor(Math.random() * 2);
    delta += extraTurns * Math.PI * 2;

    pendingSpin = {
      start: currentRotation,
      target: currentRotation + delta,
      elapsed: 0,
    };
    saveDraft();
    updateControls();
    resumeSpin();
  }

  function updateControls() {
    const active = getActiveItems();
    updateFinalists(active);
    const locked = Boolean(pendingSpin || finished);
    if (durationInput) durationInput.disabled = Boolean(pendingSpin);
    if (fortuneItemInput) fortuneItemInput.disabled = locked;
    if (clearBtn) clearBtn.disabled = Boolean(pendingSpin) || !items.length;
    if (resetBtn)
      resetBtn.disabled = Boolean(pendingSpin) || !eliminatedItems.size;
    if (shuffleBtn) shuffleBtn.disabled = locked || active.length < 2;
    itemsListEl?.querySelectorAll('.fortune-items-remove').forEach((button) => {
      button.disabled = locked;
    });
    if (finished) return;
    if (pendingSpin) {
      statusEl.textContent = 'Вращение… Удачи!';
    } else if (active.length < 2) {
      statusEl.textContent = active.length
        ? 'Добавьте ещё один фильм для начала игры.'
        : 'Добавьте минимум два фильма для начала игры.';
    } else {
      statusEl.textContent = 'Нажмите на колесо, чтобы запустить вращение.';
    }
  }

  function refreshGame() {
    hideResultOverlay();
    renderFortuneItemsList();
    updateControls();
    saveDraft();
    syncIdleAnimation();
    drawWheel();
  }

  function clearInput() {
    if (pendingSpin) return;
    items = [];
    finished = false;
    eliminatedItems.clear();
    fortuneItemMetadata.clear();
    resetFortuneDuplicateState();
    resetFortuneAutocomplete();
    if (fortuneItemInput) fortuneItemInput.value = '';
    refreshGame();
  }

  function reshuffle() {
    if (pendingSpin || finished || getActiveItems().length < 2) return;
    items = shuffleArray(items);
    refreshGame();
    statusEl.textContent = 'Порядок фильмов перемешан.';
  }

  function resetEliminated() {
    if (pendingSpin || !eliminatedItems.size) return;
    finished = false;
    eliminatedItems.clear();
    refreshGame();
  }

  if (fortuneItemInput) {
    fortuneItemInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing) {
        return;
      }

      event.preventDefault();

      const rawValue = fortuneItemInput.value;
      if (!rawValue.trim()) {
        fortuneItemInput.value = '';
        return;
      }

      addFortuneItem(rawValue);
    });
  }

  if (typeof ResizeObserver === 'function') {
    const resizeObserver = new ResizeObserver(() => {
      needsCanvasResize = true;
      drawWheel();
    });
    resizeObserver.observe(canvas);
  } else {
    window.addEventListener('resize', () => {
      needsCanvasResize = true;
      drawWheel();
    });
  }

  if (typeof IntersectionObserver === 'function') {
    const visibilityObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.target !== canvas) {
          return;
        }
        const nextInView = entry.isIntersecting;
        if (nextInView !== isCanvasInView) {
          isCanvasInView = nextInView;
          syncIdleAnimation();
        }
      });
    });
    visibilityObserver.observe(canvas);
  }

  canvas.addEventListener('click', spin);
  if (clearBtn) {
    clearBtn.addEventListener('click', clearInput);
  }
  if (resetBtn) {
    resetBtn.addEventListener('click', resetEliminated);
  }
  if (shuffleBtn) {
    shuffleBtn.addEventListener('click', reshuffle);
  }

  window.addEventListener('pagehide', pauseSpin);
  window.addEventListener('pageshow', resumeSpin);
  renderFortuneItemsList();
  updateControls();
  drawWheel();
  syncIdleAnimation();

  return {
    pauseSpin,
    clear: clearInput,
    canEdit() {
      return !pendingSpin && !finished;
    },
    handleMenuOpen() {
      resumeSpin();
      drawWheel();
      setTimeout(drawWheel, 320);
      syncIdleAnimation();
    },
    updateIdleAnimation() {
      syncIdleAnimation();
    },
    stopIdleAnimation() {
      stopIdleAnimation();
    },
    addItem(label, options) {
      addFortuneItem(label, options);
    },
    removeItem(label) {
      return removeFortuneItem(label);
    },
    hasItem(label) {
      return hasFortuneItem(label);
    },
  };
}
