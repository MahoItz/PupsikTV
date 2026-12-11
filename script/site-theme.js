(() => {
  'use strict';

  const storageKey = 'pupsiktv.site-theme';
  // Add future themes here; each effect returns a cleanup function.
  const themes = new Map([
    ['default', { label: 'Обычная', headerMouse: 'images/header_mouse.webp' }],
    ['new-year', { label: 'Новогодняя', headerMouse: 'images/header_mouse_NY.webp', effect: createSnow }],
  ]);
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const select = document.getElementById('siteThemeSelect');
  const headerMouse = document.querySelector('#headerLogo .header-mouse');
  let activeTheme;
  let stopEffect;

  function readTheme() {
    try {
      return localStorage.getItem(storageKey);
    } catch {
      return 'default';
    }
  }

  function applyTheme(value) {
    activeTheme = themes.has(value) ? value : 'default';
    stopEffect?.();
    stopEffect = undefined;
    document.documentElement.dataset.siteTheme = activeTheme;
    if (headerMouse) headerMouse.src = themes.get(activeTheme).headerMouse;
    if (select) select.value = activeTheme;
    if (!motion.matches) stopEffect = themes.get(activeTheme).effect?.();
  }

  if (select) {
    for (const [value, theme] of themes) {
      select.add(new Option(theme.label, value));
    }
    select.addEventListener('change', () => {
      applyTheme(select.value);
      try {
        localStorage.setItem(storageKey, activeTheme);
      } catch {
        globalThis.showToastNotification?.('Тема применена, но браузер не разрешил сохранить её.', 'warning');
      }
    });
  }
  window.addEventListener('storage', (event) => {
    if (event.key === storageKey || event.key === null) applyTheme(readTheme());
  });
  motion.addEventListener('change', () => applyTheme(activeTheme));
  applyTheme(readTheme());

  function createSnow() {
    const canvas = document.createElement('canvas');
    canvas.className = 'site-snow';
    canvas.setAttribute('aria-hidden', 'true');
    const context = canvas.getContext('2d');
    if (!context) return;
    document.body.prepend(canvas);

    let width;
    let height;
    let flakes = [];
    let frame = 0;
    let previousTime = 0;
    let elapsed = 0;
    const random = (min, max) => min + Math.random() * (max - min);

    function resize() {
      width = window.innerWidth;
      height = window.innerHeight;
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      context.setTransform(scale, 0, 0, scale, 0, 0);
      // Density adapts to phones and is capped on large screens.
      const count = Math.min(145, Math.max(30, Math.round(width * height / 11000)));
      flakes = Array.from({ length: count }, () => {
        const depth = Math.random();
        return {
          x: random(-30, width + 30), y: random(-20, height),
          radius: 0.7 + depth * depth * 3,
          speed: 9 + depth * 17,
          opacity: random(0.22, 0.48) + depth * 0.24,
          phase: random(0, Math.PI * 2),
          sway: random(4, 15), frequency: random(0.18, 0.45),
          drift: random(-3, 3),
        };
      });
    }

    function draw(now) {
      const delta = previousTime ? Math.min((now - previousTime) / 1000, 0.05) : 0;
      previousTime = now;
      elapsed += delta;
      context.clearRect(0, 0, width, height);
      for (const flake of flakes) {
        flake.y += flake.speed * delta;
        flake.x += flake.drift * delta;
        if (flake.y > height + 12) {
          flake.y = -12;
          flake.x = random(0, width);
        }
        if (flake.x < -45) flake.x = width + 40;
        if (flake.x > width + 45) flake.x = -40;
        const x = flake.x + Math.sin(elapsed * flake.frequency + flake.phase) * flake.sway
          + Math.sin(elapsed * 0.11 + flake.phase) * 9;
        // A soft halo gives the nearest flakes a gentle out-of-focus edge.
        const glow = context.createRadialGradient(x, flake.y, 0, x, flake.y, flake.radius * 2.2);
        glow.addColorStop(0, `rgba(239, 247, 255, ${flake.opacity})`);
        glow.addColorStop(0.35, `rgba(225, 240, 255, ${flake.opacity * 0.75})`);
        glow.addColorStop(1, 'rgba(218, 235, 255, 0)');
        context.fillStyle = glow;
        context.beginPath();
        context.arc(x, flake.y, flake.radius * 2.2, 0, Math.PI * 2);
        context.fill();
      }
      frame = requestAnimationFrame(draw);
    }

    function visibility() {
      cancelAnimationFrame(frame);
      previousTime = 0;
      if (!document.hidden) frame = requestAnimationFrame(draw);
    }

    resize();
    visibility();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', visibility);
      canvas.remove();
    };
  }
})();
