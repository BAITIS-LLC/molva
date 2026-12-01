import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import {
  PlatformTutorialHub,
  PlatformTourOverlay,
  TUTORIAL_FEATURES,
  TUTORIAL_PILLARS,
  TUTORIAL_TRACKS,
  UNIFIED_LOOP_STAGES,
} from "../src/PlatformTutorial";

const clean = (h: string) => h.replace(/<!--.*?-->/g, "").replace(/&amp;/g, "&");

describe("PlatformTutorialHub & PlatformTourOverlay", () => {
  it("documents all 17 platform features with whatItIs, whyItExists, howToUse, capabilities, and routes", () => {
    expect(TUTORIAL_FEATURES).toHaveLength(17);
    expect(TUTORIAL_PILLARS).toHaveLength(7); // "all" + 6 pillars
    expect(TUTORIAL_TRACKS).toHaveLength(4);
    expect(UNIFIED_LOOP_STAGES).toHaveLength(6);

    for (const feat of TUTORIAL_FEATURES) {
      expect(feat.id).toBeTruthy();
      // «Цех» — короткое, но полноценное имя: порог против пустых заглушек
      expect(feat.title.length).toBeGreaterThan(2);
      expect(feat.route).toMatch(/^#\//);
      expect(feat.whatItIs.length).toBeGreaterThan(20);
      expect(feat.whyItExists.length).toBeGreaterThan(20);
      expect(feat.howToUse.length).toBeGreaterThanOrEqual(3);
      expect(feat.capabilities.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("renders PlatformTutorialHub with track launchers, unified loop, and all 17 feature cards", () => {
    const html = clean(renderToString(<PlatformTutorialHub onStartTour={() => {}} />));
    expect(html).toContain("Как устроена платформа МОЛВА");
    expect(html).toContain("Шесть этапов обучения");
    for (const feat of TUTORIAL_FEATURES) {
      expect(html).toContain(feat.title);
    }
  });

  it("renders PlatformTourOverlay for an active guided tour step", () => {
    const html = clean(
      renderToString(
        <PlatformTourOverlay
          active={true}
          track="all"
          currentStepId="alchemy-pets"
          autoNavigate={true}
          onChangeStep={() => {}}
          onChangeTrack={() => {}}
          onToggleAutoNavigate={() => {}}
          onClose={() => {}}
        />,
      ),
    );
    expect(html).toContain("Экскурсия 7 / 17");
    expect(html).toContain("Алхимия и питомцы ошибок");
    expect(html).toContain("Зачем он нужен:");
  });
});
