/** A game's web demo runs isolated from the site: scripts yes, same-origin rights no. */
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { I18nProvider } from "@saitory/i18n/react";
import { DemoPlayer } from "../src/League";
import type { Project } from "../src/leagueApi";

const game = { id: "g1", title: "Lantern Keeper", summary: "", discipline: "game-design", link: null, team: "", year: 2026, featured: false,
  createdAt: 0, author: { name: "Аня", mine: false }, status: "published", stage: "done", roles: [], isGame: true,
  demoUrl: "https://example.org/lantern/index.html", members: [], wished: false } as Project;

describe("demo player", () => {
  it("frames the demo in a sandbox without same-origin, forms, popups or top navigation", () => {
    const html = renderToStaticMarkup(<I18nProvider locale="ru"><DemoPlayer project={game} onClose={() => {}} /></I18nProvider>);
    const sandbox = /sandbox="([^"]*)"/.exec(html)?.[1] ?? "";
    expect(html).toContain('src="https://example.org/lantern/index.html"');
    expect(sandbox.split(/\s+/).sort()).toEqual(["allow-pointer-lock", "allow-scripts"]);
    for (const risky of ["allow-same-origin", "allow-top-navigation", "allow-popups", "allow-forms"]) expect(sandbox).not.toContain(risky);
    expect(html).toMatch(/referrerpolicy="no-referrer"/i);
  });
});
