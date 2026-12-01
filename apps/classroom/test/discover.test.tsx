import { describe, expect, it } from "vitest";
import { reviewDraft } from "../src/Discover";

describe("local draft review", () => {
  it("handles empty and whitespace-only drafts without phantom words or paragraphs", () => {
    expect(reviewDraft(" \n\t ", "\n ")).toEqual({ words: 0, paragraphs: 0, checklist: [] });
  });
  it("counts separated paragraphs and preserves teacher criteria", () => {
    expect(reviewDraft("A clear claim.\n\nAn example supports it.", " Explain reasoning \n\nInclude an example")).toEqual({
      words: 7, paragraphs: 2, checklist: ["Explain reasoning", "Include an example"],
    });
  });
  it("does not treat a line break inside a paragraph as a new paragraph", () => {
    expect(reviewDraft("First line\nsecond line", "").paragraphs).toBe(1);
  });
});
