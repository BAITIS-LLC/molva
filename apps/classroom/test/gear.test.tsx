/** V-12 gear art contract — every catalog visual draws a shape; the figure carries the gear. */
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { GearIcon, HeroFigure, HeroPortrait, type PortraitLook } from "../src/heroart";
import { GEAR } from "../../../server/classroom/src/gear";
import { en } from "../../../packages/i18n/src/locales/en";

const look: PortraitLook = { preset: "p1", color: "teal", expression: "smile", hair: "short", body: "default" } as unknown as PortraitLook;

describe("V-12 gear art", () => {
  it("every catalog visual renders a real shape with data-gear-icon (no fallback dot, no emoji)", () => {
    for (const g of GEAR) {
      const h = renderToString(<GearIcon visual={g.visual} />);
      expect(h).toContain(`data-gear-icon="${g.visual}"`);
      expect(h).toMatch(/<(path|rect|circle)/);
      expect(h).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(h, g.visual).not.toContain('r="6"'); // the unknown-shape fallback dot
    }
  });

  it("HeroFigure draws the worn gear and stays decorative without a label", () => {
    const gear = { head: "crest:crimson", armor: "scale:teal", cloak: "cloak:indigo", main: "bow:wood", off: "shield:teal", ring1: "ring:teal", amulet: "pendant:leaf", bracelet: "band:gold", earrings: "hoops:silver" };
    const h = renderToString(<HeroFigure look={look} gear={gear} />);
    expect(h).toContain("data-hero-figure");
    for (const v of Object.values(gear)) expect(h).toContain(v);
    expect(h).toContain('aria-hidden="true"');
    expect(renderToString(<HeroFigure look={look} label="You" />)).toContain('aria-label="You"');
  });

  it("HeroPortrait still renders unchanged API", () => {
    expect(renderToString(<HeroPortrait look={look} size={64} />)).toContain("<svg");
  });

  it("every item, title and slot has an en string", () => {
    for (const g of GEAR) {
      expect(en[`classroom.gear.item.${g.id}`]).toBeTruthy();
      if (g.titleKey) expect(en[`classroom.gear.title.${g.titleKey}`]).toBeTruthy();
      if (g.perk) expect(en[`classroom.gear.perk.${g.perk}`]).toBeTruthy();
      if (g.rule.kind === "boss" && g.rule.creatureId !== "*") expect(en[`classroom.gear.boss.${g.rule.creatureId}`]).toBeTruthy();
    }
    for (const w of ["head", "armor", "cloak", "main", "off", "ring1", "ring2", "amulet", "bracelet", "earrings"]) expect(en[`classroom.gear.slot.${w}`]).toBeTruthy();
  });
});
