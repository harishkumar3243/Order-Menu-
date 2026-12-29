(() => {
  const preferenceKey = "order-menu-theme";
  const validThemes = ["light", "dark"];
  let savedTheme = null;
  let storageAvailable = true;

  try {
    savedTheme = localStorage.getItem(preferenceKey);
  } catch {
    storageAvailable = false;
  }

  const systemTheme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  const initialTheme = validThemes.includes(savedTheme) ? savedTheme : systemTheme;
  document.documentElement.dataset.theme = initialTheme;

  document.addEventListener("DOMContentLoaded", () => {
    const toggle = document.querySelector(".theme-toggle");
    const status = document.querySelector("#theme-status");

    function applyTheme(theme) {
      document.documentElement.dataset.theme = theme;
      const targetTheme = theme === "dark" ? "light" : "dark";
      const iconName = theme === "dark" ? "sun" : "moon";
      toggle.setAttribute("aria-label", `Switch to ${targetTheme} mode`);
      toggle.title = `Switch to ${targetTheme} mode`;
      toggle.setAttribute("aria-pressed", String(theme === "dark"));
      for (const icon of toggle.querySelectorAll("[data-theme-icon]")) {
        icon.hidden = icon.dataset.themeIcon !== iconName;
      }
    }

    applyTheme(initialTheme);
    if (!storageAvailable) {
      status.textContent = "Theme preference could not be loaded or saved.";
    }

    toggle.addEventListener("click", () => {
      const nextTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      applyTheme(nextTheme);
      status.textContent = "";
      try {
        localStorage.setItem(preferenceKey, nextTheme);
      } catch {
        status.textContent = "Theme changed, but the preference could not be saved.";
      }
    });
  });
})();
