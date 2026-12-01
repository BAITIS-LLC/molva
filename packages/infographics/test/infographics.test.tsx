import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  ChartCard,
  InfographicCard,
  InfographicFallback,
  SchemeCard,
  StepsCard,
  parseInfographicRef,
  resolveInfographic,
  type InfographicMap,
} from "../src/index";

const MAP: InfographicMap = {
  scatter: {
    type: "scheme",
    title: "Sunlight scattering",
    nodes: [
      { id: "sun", label: "Sunlight" },
      { id: "air", label: "Air molecules" },
      { id: "eye", label: "Your eye" },
    ],
    edges: [
      ["sun", "air"],
      ["air", "eye"],
    ],
  },
  wavelengths: {
    type: "chart",
    title: "Scattering by color",
    unit: "%",
    series: [
      { label: "Blue", value: 100 },
      { label: "Green", value: 60 },
      { label: "Red", value: 20 },
    ],
  },
  "how-to": {
    type: "steps",
    title: "See it yourself",
    steps: [
      { label: "Glass of water", desc: "fill it" },
      { label: "Drop of milk", desc: "stir" },
      { label: "Shine a torch", desc: "from the side" },
    ],
  },
};

describe("parseInfographicRef", () => {
  it("splits variant and name", () => {
    expect(parseInfographicRef("scheme sunlight_scatter")).toEqual({
      variant: "scheme",
      name: "sunlight_scatter",
    });
    expect(parseInfographicRef("chart waves")).toEqual({ variant: "chart", name: "waves" });
  });
  it("rejects missing name", () => {
    expect(parseInfographicRef("scheme")).toBeNull();
    expect(parseInfographicRef("")).toBeNull();
  });
});

describe("resolveInfographic", () => {
  it("returns the entry when variant matches", () => {
    expect(resolveInfographic("scheme scatter", MAP)?.type).toBe("scheme");
    expect(resolveInfographic("chart wavelengths", MAP)?.type).toBe("chart");
  });
  it("rejects unknown names and variant mismatches", () => {
    expect(resolveInfographic("scheme missing", MAP)).toBeUndefined();
    expect(resolveInfographic("chart scatter", MAP)).toBeUndefined(); // scatter is a scheme
  });
});

describe("components", () => {
  it("ChartCard renders bars, values and labels", () => {
    const d = MAP["wavelengths"]!;
    if (d.type !== "chart") throw new Error("wrong fixture type");
    const html = renderToStaticMarkup(<ChartCard data={d} />);
    expect(html).toContain("Blue");
    expect(html).toContain("100%");
    expect(html).toContain("SCATTERING BY COLOR");
    expect(html).toContain("<svg");
  });

  it("SchemeCard renders every node label and connector arrows", () => {
    const d = MAP["scatter"]!;
    if (d.type !== "scheme") throw new Error("wrong fixture type");
    const html = renderToStaticMarkup(<SchemeCard data={d} />);
    for (const label of ["Sunlight", "Air molecules", "Your eye"]) {
      expect(html).toContain(label);
    }
    expect(html).toContain("marker-end");
  });

  it("StepsCard numbers the steps in order", () => {
    const d = MAP["how-to"]!;
    if (d.type !== "steps") throw new Error("wrong fixture type");
    const html = renderToStaticMarkup(<StepsCard data={d} />);
    expect(html).toContain("Glass of water");
    expect(html).toContain(">3<");
    expect(html).toContain("Shine a torch");
  });

  it("InfographicCard dispatches on data.type", () => {
    for (const key of ["scatter", "wavelengths", "how-to"]) {
      const html = renderToStaticMarkup(<InfographicCard data={MAP[key]!} />);
      expect(html).toContain("<svg");
    }
  });

  it("InfographicFallback shows the raw args", () => {
    const html = renderToStaticMarkup(<InfographicFallback args="scheme missing_thing" />);
    expect(html).toContain("missing_thing");
  });
});
