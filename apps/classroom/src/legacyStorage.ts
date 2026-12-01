/**
 * Browser settings saved under the platform's former key names (theme, sound,
 * captions, which intros were seen). Copied to the current names once, then the
 * old keys are removed, so nobody loses a choice they already made.
 */
const RENAMED: [from: string, to: string][] = [
  ["herojan-theme", "molva-theme"],
  ["herojan:sfxMuted", "molva:sfxMuted"],
  ["herojan-captions", "molva-captions"],
];
const INTRO_PREFIX_OLD = "herojan-intro-seen:";
const INTRO_PREFIX_NEW = "molva-intro-seen:";

export function migrateLegacyStorage(store: Storage = localStorage): void {
  try {
    const moves: [string, string][] = [...RENAMED];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k?.startsWith(INTRO_PREFIX_OLD)) moves.push([k, INTRO_PREFIX_NEW + k.slice(INTRO_PREFIX_OLD.length)]);
    }
    for (const [from, to] of moves) {
      const v = store.getItem(from);
      if (v === null) continue;
      if (store.getItem(to) === null) store.setItem(to, v);
      store.removeItem(from);
    }
  } catch { /* storage blocked: nothing to carry over */ }
}
