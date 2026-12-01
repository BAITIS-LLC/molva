/**
 * Lines a skin may never change (docs/ADR-SKINS.md §7): certificates and their
 * check, consents, family and age rules, administration, and sign-in. These stay
 * neutral for every visitor; tests hold the skins to it.
 */
export const LOCKED_PREFIXES = [
  "classroom.cert.",
  "classroom.auth.",
  "classroom.family.",
  "classroom.admin.",
  "classroom.portal.",
  "classroom.books.consent",
  "studio.avatar.consent",
  "studio.avatar.privacy",
] as const;

export const isLocked = (key: string): boolean => LOCKED_PREFIXES.some((p) => key.startsWith(p));
