const {
  extractBearerToken,
  verifyAdminToken,
} = require('../lib/admin-session.js');
const { createSupabaseServerClient } = require('../lib/supabase-config.js');

const TABLE = 'player_holiday_movies';
const FIELDS = 'kp_id, title, year, poster, created_at';

function positiveId(value) {
  if (
    !['number', 'string'].includes(typeof value) ||
    !/^\d+$/.test(String(value))
  )
    return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const method = (req.method || '').toUpperCase();
  if (!['GET', 'POST', 'DELETE'].includes(method)) {
    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  const token = extractBearerToken(req.headers.authorization);
  const verification = token ? verifyAdminToken(token) : { valid: false };
  if (!verification.valid) {
    return res.status(401).json({ error: 'Требуется вход администратора.' });
  }

  let payload = {};
  if (method === 'POST') {
    try {
      payload = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    } catch {
      return res.status(400).json({ error: 'Некорректные данные фильма.' });
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return res.status(400).json({ error: 'Некорректные данные фильма.' });
    }
  }

  const kpId = positiveId(
    method === 'DELETE' ? req.query?.kp_id : payload.kp_id
  );
  if (method !== 'GET' && !kpId) {
    return res.status(400).json({ error: 'Некорректный ID фильма.' });
  }

  let movie;
  if (method === 'POST') {
    const title = typeof payload.title === 'string' ? payload.title.trim() : '';
    const year =
      payload.year == null || payload.year === ''
        ? null
        : positiveId(payload.year);
    const poster =
      typeof payload.poster === 'string' ? payload.poster.trim() : '';
    let validPoster = !poster;
    try {
      const url = new URL(poster);
      validPoster = url.protocol === 'https:' && !url.username && !url.password;
    } catch {
      /* Empty posters use a local placeholder. */
    }
    if (
      !title ||
      title.length > 300 ||
      !validPoster ||
      poster.length > 2000 ||
      (year !== null && (year < 1888 || year > 2200)) ||
      (payload.year != null && payload.year !== '' && year === null)
    ) {
      return res
        .status(400)
        .json({ error: 'Проверьте название, год и постер фильма.' });
    }
    movie = { kp_id: kpId, title, year, poster: poster || null };
  }

  try {
    const supabase = createSupabaseServerClient();
    let result;
    if (method === 'GET') {
      result = await supabase
        .from(TABLE)
        .select(FIELDS)
        .order('created_at', { ascending: false })
        .order('kp_id', { ascending: false });
    } else if (method === 'POST') {
      result = await supabase.from(TABLE).insert(movie).select(FIELDS).single();
    } else {
      result = await supabase.from(TABLE).delete().eq('kp_id', kpId);
    }
    if (result.error) {
      if (result.error.code === '23505') {
        return res.status(409).json({ error: 'Этот фильм уже в коллекции.' });
      }
      console.error('Holiday collection request failed', result.error.code);
      return res.status(503).json({
        error:
          'Не удалось сохранить или загрузить коллекцию. Попробуйте ещё раз.',
      });
    }
    return res
      .status(method === 'POST' ? 201 : 200)
      .json(
        method === 'GET'
          ? { items: result.data || [] }
          : method === 'POST'
            ? { item: result.data }
            : { ok: true }
      );
  } catch (error) {
    console.error('Holiday collection unavailable', error.message);
    return res
      .status(503)
      .json({ error: 'Коллекция временно недоступна. Попробуйте ещё раз.' });
  }
}

module.exports = handler;
