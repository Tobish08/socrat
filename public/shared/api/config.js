(() => {
  const isNativeApp = window.Capacitor?.isNativePlatform?.() === true;
  const apiOrigin = isNativeApp
    ? "https://digital-socrates.onrender.com"
    : window.location.origin;

  window.socratesApiUrl = (path) => new URL(path, apiOrigin).toString();
})();
