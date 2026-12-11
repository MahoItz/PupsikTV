// Apply the last confirmed server theme before styles and page content render.
(() => {
  try {
    const theme = localStorage.getItem('pupsiktv.server-site-theme');
    if (theme === 'default' || theme === 'new-year') {
      document.documentElement.dataset.siteTheme = theme;
    }
  } catch {
    // Storage may be unavailable; the normal server request still runs.
  }
})();
