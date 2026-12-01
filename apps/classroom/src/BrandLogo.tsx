/**
 * The brand's mark and name in the header and on the landing page.
 *
 * The МОЛВА mark here is drawn from the league's logo as a placeholder for
 * layout: replace `MolvaMark` with the official vector before launch.
 */
import { useI18n } from "@saitory/i18n/react";
import { BRAND } from "./brand";

export function MolvaMark({ size = 28 }: { size?: number }) {
  return <svg width={size * (277 / 235)} height={size} viewBox="0 0 277 235" aria-hidden focusable="false">
    <polygon fill="var(--mor, #FF8347)" points="0,0 70,0 133,65 196,0 240,0 277,45 277,190 205,232 180,215 180,150 133,176 88,150 88,215 32,235 0,215" />
  </svg>;
}

export function BrandLogo({ big = false }: { big?: boolean }) {
  const { t } = useI18n();
  if (BRAND.id !== "molva") return <>{t("classroom.brand")}</>;
  return <span className={`mv-logo${big ? " big" : ""}`}>
    <MolvaMark size={big ? 120 : 26} />
    <span>{BRAND.name}</span>
    {!big && <span className="mv-logo-tagline"><span>Молодежная Лига</span><span>Видеоигр и Анимации</span></span>}
  </span>;
}
