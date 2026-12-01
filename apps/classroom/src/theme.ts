/**
 * V-1 theme: Day/Night follow prefers-color-scheme, a manual toggle wins and
 * persists. Sets data-theme on <html>; CSS variables live in styles.css.
 */
export type Theme = "day" | "night";
const KEY = "molva-theme";

export function getTheme(): Theme | null { // explicit choice or null = follow system
  const v = localStorage.getItem(KEY);
  return v === "day" || v === "night" ? v : null;
}
export function systemTheme(): Theme {
  return matchMedia("(prefers-color-scheme: dark)").matches ? "night" : "day";
}
export function applyTheme(): Theme {
  const t = getTheme();
  if (t) document.documentElement.dataset.theme = t;
  else document.documentElement.removeAttribute("data-theme");
  return t ?? systemTheme();
}
export function setTheme(t: Theme | null): void {
  if (t) localStorage.setItem(KEY, t);
  else localStorage.removeItem(KEY);
  applyTheme();
}
/** Call once at app start; also re-applies when the OS flips while no manual choice. */
export function initTheme(): void {
  applyTheme();
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (!getTheme()) applyTheme(); });
}
