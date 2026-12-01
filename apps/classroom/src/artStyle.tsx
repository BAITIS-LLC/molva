/**
 * Two drawing styles for heroes and creatures, chosen by the learner's age:
 *   kids — the rounded, friendly base style (about 7–11 years);
 *   teen — bold vector style for 12+: heavy ink, hard cel shadows, longer
 *          proportions, saturated pop palette, comic impact effects.
 * Learners can override the choice in the account menu ("auto" follows age).
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type ArtStyle = "kids" | "teen";
export type ArtChoice = "auto" | ArtStyle;
const KEY = "art_style";
/** 12 and older get the teen style; 11 and younger the kids style. */
export const TEEN_FROM_AGE = 12;

export function ageOf(birthYear?: number | null, birthMonth?: number | null, now = new Date(), ageBand?: number | null): number | null {
  // school-roster learners have no birth date (0), only their class age band
  if (!birthYear || birthYear < 1900) return typeof ageBand === "number" && ageBand > 0 ? ageBand : null;
  let age = now.getFullYear() - birthYear;
  // unknown month → the youngest reading, as the server's age gate does
  if ((birthMonth ?? 12) > now.getMonth() + 1) age -= 1;
  return age;
}
export function styleForAge(age: number | null): ArtStyle {
  return age === null || age < TEEN_FROM_AGE ? "kids" : "teen";
}

const Ctx = createContext<ArtStyle>("kids");
export const useArtStyle = () => useContext(Ctx);
/** Render a subtree in a given style (previews, albums of another style). */
export const ArtStyleScope = ({ style, children }: { style: ArtStyle; children: ReactNode }) => <Ctx.Provider value={style}>{children}</Ctx.Provider>;

export function readArtChoice(): ArtChoice {
  try { const v = localStorage.getItem(KEY); return v === "kids" || v === "teen" ? v : "auto"; } catch { return "auto"; }
}
export function writeArtChoice(v: ArtChoice) {
  try { if (v === "auto") localStorage.removeItem(KEY); else localStorage.setItem(KEY, v); } catch { /* private mode */ }
  window.dispatchEvent(new CustomEvent("saitory:art-style", { detail: v }));
}

/** The app tells the provider whose birth date counts once /me has loaded. */
export function setLearnerBirth(birthYear?: number | null, birthMonth?: number | null, ageBand?: number | null) {
  window.dispatchEvent(new CustomEvent("saitory:learner-birth", { detail: { birthYear: birthYear ?? null, birthMonth: birthMonth ?? null, ageBand: ageBand ?? null } }));
}

/** App-level provider: the learner's age decides unless they picked a style. Also tags <html data-art>. */
export function ArtStyleProvider({ children }: { children: ReactNode }) {
  const [choice, setChoice] = useState<ArtChoice>(readArtChoice);
  const [birth, setBirth] = useState<{ birthYear: number | null; birthMonth: number | null; ageBand?: number | null }>({ birthYear: null, birthMonth: null });
  useEffect(() => {
    const onChoice = (e: Event) => setChoice((e as CustomEvent<ArtChoice>).detail);
    const onBirth = (e: Event) => setBirth((e as CustomEvent<{ birthYear: number | null; birthMonth: number | null; ageBand: number | null }>).detail);
    window.addEventListener("saitory:art-style", onChoice);
    window.addEventListener("saitory:learner-birth", onBirth);
    return () => { window.removeEventListener("saitory:art-style", onChoice); window.removeEventListener("saitory:learner-birth", onBirth); };
  }, []);
  const style: ArtStyle = choice === "auto" ? styleForAge(ageOf(birth.birthYear, birth.birthMonth, new Date(), birth.ageBand)) : choice;
  useEffect(() => { document.documentElement.dataset.art = style; }, [style]);
  return <Ctx.Provider value={style}>{children}</Ctx.Provider>;
}
