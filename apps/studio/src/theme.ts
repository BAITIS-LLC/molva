/**
 * V-8 Studio: same theme module as Classroom (apps/classroom/src/theme.ts) — one
 * "molva-theme" choice for both apps (Classroom moves the former "herojan-theme" over on start). V-1 theme: Day/Night follow prefers-color-scheme, a manual toggle wins and
 * persists. Sets data-theme on <html>; CSS variables live in styles.css.
 */
export type Theme = "day" | "night";
const KEY = "molva-theme";
const LEGACY_KEY = "herojan-theme";
let mem: Theme | null = null;

export function getTheme(): Theme | null { // explicit choice or null = follow system
  try {
    const v = localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY_KEY);
    return v === "day" || v === "night" ? v : null;
  } catch {
    return mem;
  }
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
  mem = t;
  try {
    if (t) localStorage.setItem(KEY, t);
    else localStorage.removeItem(KEY);
  } catch { /* storage blocked — keep choice in memory for this session */ }
  applyTheme();
}
/** Call once at app start; also re-applies when the OS flips while no manual choice. */
export function initTheme(): void {
  applyTheme();
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (!getTheme()) applyTheme(); });
}
