export {
  createI18n, negotiateLocale, fromAcceptLanguage, isRtl, baseLang, pluralCategory, RTL_LANGS,
  type I18n, type StringTable, type PluralForms,
} from "./i18n";
export { en } from "./locales/en";
export { arXA, pseudoize } from "./locales/ar-x";
export { hi } from "./locales/hi";
export { ta } from "./locales/ta";
export { bn } from "./locales/bn";
export { mr } from "./locales/mr";
export { ru } from "./locales/ru";

import { en } from "./locales/en";
import { arXA } from "./locales/ar-x";
import { hi } from "./locales/hi";
import { ta } from "./locales/ta";
import { bn } from "./locales/bn";
import { mr } from "./locales/mr";
import { ru } from "./locales/ru";
// hi/ta/bn/mr = machine drafts — need native review (IN-9);
// keys they don't cover fall back to `en` inside t().
export const TABLES = { en, "ar-XA": arXA, hi, ta, bn, mr, ru } as const;
export const LOCALES = Object.keys(TABLES);
