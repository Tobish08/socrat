export const THEME_KEY = "socrates_theme";

export function applyTheme(preference = "system") {
  const systemDark = window.matchMedia?.(
    "(prefers-color-scheme: dark)",
  ).matches;
  const selected =
    preference === "system" ? (systemDark ? "dark" : "light") : preference;
  document.documentElement.dataset.theme = selected;
  document.documentElement.dataset.themePreference = preference;
  for (const button of document.querySelectorAll("[data-theme-choice]")) {
    const active = button.dataset.themeChoice === preference;
    button.classList.toggle("selected", active);
    button.setAttribute("aria-pressed", String(active));
  }
}

export function setTheme(preference) {
  if (!["system", "light", "dark"].includes(preference)) return;
  localStorage.setItem(THEME_KEY, preference);
  applyTheme(preference);
}
