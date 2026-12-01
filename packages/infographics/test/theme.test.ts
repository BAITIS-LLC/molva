import { describe, expect, it } from "vitest";
import { THEME } from "../src/theme";

describe("infographic theme", () => {
  it("paints without the classroom stylesheet", () => {
    expect(THEME.bg).toContain("#0B0A1F");
    expect(THEME.text).toContain("#F3F1FF");
    expect(THEME.muted).toContain("#");
  });
});