/**
 * Which product this build is.
 *
 * A brand is a profile: its name and mark, its theme, its default language, and
 * which sections it has. The application is branded exclusively as МОЛВА — the youth league
 * of video games and animation: a dark theme, Russian first, and the league sections
 * (practice and internships, jobs, the showcase, the partner portal).
 *
 * Nothing here is a runtime switch a user can flip.
 */
export type BrandId = "molva";

export interface Brand {
  id: BrandId;
  name: string;
  /** the line under the name */
  tagline: string;
  /** used when the visitor has not chosen a language */
  defaultLocale: string;
  /** the region the sign-in form starts with */
  defaultRegion: string;
  /** league sections: partners, opportunities, jobs, showcase */
  league: boolean;
  /** a brand may have one theme only; null = day and night as the visitor prefers */
  theme: "night" | "day" | null;
  title: string;
}

const BRANDS: Record<BrandId, Brand> = {
  molva: { id: "molva", name: "МОЛВА", tagline: "Молодёжная лига видеоигр и анимации", defaultLocale: "ru", defaultRegion: "ru", league: true, theme: "night", title: "МОЛВА — молодёжная лига видеоигр и анимации" },
};

export const BRAND: Brand = BRANDS.molva;

/** Put the brand on <html>, so its stylesheet applies, and set what the tab says. */
export function applyBrand(doc: Document = document): void {
  doc.documentElement.dataset.brand = BRAND.id;
  if (BRAND.theme) doc.documentElement.dataset.theme = BRAND.theme;
  doc.title = BRAND.title;
}
