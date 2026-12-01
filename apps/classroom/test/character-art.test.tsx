import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BossFigure } from "../src/BossFigure";
import { CreatureArt } from "../src/creatureart";
import { HeroFigure, HeroPortrait, type PortraitLook } from "../src/heroart";
import { CREATURE_ROSTER } from "../../../server/classroom/src/creatures";

const look: PortraitLook = {
  body: "slim", hair: "braid", color: "amber", outfit: "tunic", expression: "happy",
  params: { irisScale: 1, lipScale: 1, browTilt: 0, skinTone: 0.5 },
};

const expectFlatVector = (svg: string) => {
  expect(svg).not.toMatch(/<(?:image|img|foreignObject)\b|linearGradient|radialGradient/i);
  expect(svg).not.toMatch(/(?:href|src)=["']https?:/i);
};

describe("shared minimal character art", () => {
  it("uses the same flat vector language for every hero size and hair silhouette", () => {
    for (const hair of ["braid", "short", "curly", "shaved", "turban"]) {
      const portrait = renderToStaticMarkup(<HeroPortrait look={{ ...look, hair }} />);
      const figure = renderToStaticMarkup(<HeroFigure look={{ ...look, hair }} />);
      expect(portrait).toContain('data-style="minimal-4-1"');
      expect(figure).toContain('data-style="minimal-4-2"');
      expectFlatVector(portrait);
      expectFlatVector(figure);
    }
  });

  it("renders every roster creature as a labelled flat SVG with a known family", () => {
    for (const creature of CREATURE_ROSTER) {
      for (const phase of [1, 2, 3] as const) {
        const svg = renderToStaticMarkup(<CreatureArt creatureId={creature.id} name={creature.name} label={creature.name} phase={phase} />);
        expect(svg).toContain(`data-creature="${creature.id}"`);
        expect(svg).toMatch(/data-family="(?:moth|spinner|tortoise|lion|bird|deer|mouse|ant|tree|ghost)"/);
        expect(svg).toContain('data-style="minimal-4-2"');
        expect(svg).toContain(`aria-label="${creature.name}"`);
        expectFlatVector(svg);
      }
    }
  });

  it("keeps SVG paint and clip references unique across repeated characters", () => {
    const repeatedLook = { body: "slim", hair: "braid", color: "teal", outfit: "tunic" };
    const html = renderToStaticMarkup(<><BossFigure creatureId="dustmoth" /><BossFigure creatureId="dustmoth" />
      <HeroPortrait look={repeatedLook} /><HeroPortrait look={repeatedLook} /></>);
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const [, ref] of html.matchAll(/url\(#([^)]*)\)/g)) expect(ids).toContain(ref);
    expectFlatVector(html);
  });

  it("renders distinct original creatures and a calm defeated state", () => {
    const moth = renderToStaticMarkup(<BossFigure creatureId="dustmoth" label="Dust-Moth" />);
    const spider = renderToStaticMarkup(<BossFigure creatureId="inkspinner" />);
    expect(moth).not.toEqual(spider);
    expect(moth).toContain('role="img"');
    expect(moth).toContain('aria-label="Dust-Moth"');
    const won = renderToStaticMarkup(<BossFigure creatureId="dustmoth" defeated phase={3} />);
    expect(won).toContain('data-defeated="true"');
    expect(won).toContain('data-phase="3"');
    expect(won).not.toMatch(/<animate|<image|<script|onload=/);
    expectFlatVector(won);
  });

  it("preserves equipped items and custom appearance in full figures", () => {
    const equippedLook = { body: "sturdy", hair: "curly", color: "indigo", outfit: "armor", params: { skinTone: .9 } };
    const equipped = renderToStaticMarkup(<HeroFigure look={equippedLook} gear={{ main: "staff:teal", off: "shield:gold", head: "hood:indigo" }} />);
    expect(equipped).toContain('data-gear="staff:teal shield:gold hood:indigo"');
    expect(equipped).not.toEqual(renderToStaticMarkup(<HeroFigure look={equippedLook} />));
    expect(equipped).not.toMatch(/NaN|undefined|<image|<script/);
    expectFlatVector(equipped);
  });
});
