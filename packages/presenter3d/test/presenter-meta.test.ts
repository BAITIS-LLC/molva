import { describe, expect, it } from "vitest";
import { applyPresenterOwnership } from "../src/presenter-meta";

describe("presenter ownership", () => {
  it("replaces a stale prohibited meta", () => {
    const meta = {
      metaVersion: "1" as const,
      authors: ["ACE"],
      modification: "prohibited" as const,
      commercialUsage: "personalNonProfit" as const,
    };
    applyPresenterOwnership(meta);
    expect(meta.authors).toEqual(["Stan Lauck"]);
    expect(meta.modification).toBe("allowModification");
    expect(meta.commercialUsage).toBe("corporation");
  });

  it("leaves a VRM 0 meta alone", () => {
    const meta = { metaVersion: "0", authors: ["ACE"] };
    applyPresenterOwnership(meta);
    expect(meta.authors).toEqual(["ACE"]);
  });
});
