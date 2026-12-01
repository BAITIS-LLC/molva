import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { I18nProvider } from "@saitory/i18n/react";
import "./fonts.css";
import "./styles.css";
import { initTheme } from "./theme";

initTheme();

function Root() {
  return (
    <I18nProvider locale="ru">
      <App />
    </I18nProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
);
