/** The demo uses the same UI but never the real API or real account token. */
export const IS_DEMO = typeof location !== "undefined" && /^\/demo(?:\/|$)/.test(location.pathname);
export const API_BASE = `${import.meta.env.BASE_URL}api${IS_DEMO ? "/demo" : ""}`;
export const apiUrl = (path: string) => `${API_BASE}${path}`;
export const DEMO_HREF = `${import.meta.env.BASE_URL}demo/#/login`;
export const SITE_HREF = import.meta.env.BASE_URL;
