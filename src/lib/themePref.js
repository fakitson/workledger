import { THEME_CSS } from "../theme";

// Day / night / follow-the-device, remembered per device (a phone at night and a
// laptop by day can differ), so it lives in localStorage rather than in settings.
const KEY = "wl:theme";

export function readTheme() {
  try {
    const t = localStorage.getItem(KEY);
    return t === "light" || t === "dark" ? t : "auto";
  } catch {
    return "auto";
  }
}

export function applyTheme(t) {
  const root = document.documentElement;
  if (t === "light" || t === "dark") root.dataset.theme = t;
  else delete root.dataset.theme;
  try {
    if (t === "auto") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, t);
  } catch {
    /* ignore */
  }
  const dark = t === "dark" || (t !== "light" && window.matchMedia?.("(prefers-color-scheme: dark)").matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#141B18" : "#E6ECE2");
}

/** Before React renders: inject the colour variables and apply the saved choice, so there's no flash. */
export function installTheme() {
  const style = document.createElement("style");
  style.id = "wl-theme";
  style.textContent = THEME_CSS;
  document.head.prepend(style);
  applyTheme(readTheme());
}
