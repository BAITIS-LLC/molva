/** Where a person was going when a sign-in page stopped them: kept for the tab, used once. */
const KEY = "saitory-after-login";
export function rememberAfterLogin(hash: string): void {
  try { sessionStorage.setItem(KEY, hash); } catch { /* private mode */ }
}
export function takeAfterLogin(fallback: string): string {
  try { const v = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY); return v && v.startsWith("#/") ? v : fallback; } catch { return fallback; }
}
