import { ArtStyleProvider } from "./artStyle";
import { IS_DEMO, SITE_HREF } from "./apiContext";
import React, { useEffect } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { I18nProvider } from "@saitory/i18n/react";
import "./fonts.css";
import "./styles.css";
import "./brand-molva.css"; // applies only under <html data-brand="molva">
import { initTheme } from "./theme";
import { applyBrand, BRAND } from "./brand";
import { migrateLegacyStorage } from "./legacyStorage";
import { applySkin, useSkin } from "./skin";
import "./skins.css"; // the visitor's skin, under <html data-skin>

migrateLegacyStorage();

// V-1: Day/Night — prefers-color-scheme or the saved toggle wins. A brand with one theme keeps it.
if (!BRAND.theme) initTheme();
applyBrand();
applySkin();

// R-2 offline: register the lesson-cache service worker when supported.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}

function Root() {
  const skin = useSkin();
  useEffect(() => { try { localStorage.setItem("saitory-locale", "ru"); } catch { /* storage blocked */ } }, []);
  return (
      <I18nProvider locale="ru" overrides={skin.i18n} post={skin.terms}>
        <ArtStyleProvider>
          {IS_DEMO && BRAND.league && (
            <div className="molva-preview-banner" role="status">
              ДЕМО: только тестовые участники. Данные могут сброситься при перезапуске или смене сервера. Не вводите личные данные. Вход через соцсети — имитация.
              {" "}<a href={SITE_HREF}>Вернуться на основной сайт</a>
            </div>
          )}
          <App />
        </ArtStyleProvider>
      </I18nProvider>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(<React.StrictMode><Root /></React.StrictMode>);
