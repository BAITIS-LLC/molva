import { describe, expect, it } from "vitest";
import { serviceLabels } from "../src/labels";

describe("render service labels", () => {
  it("follows the lesson language", () => {
    expect(serviceLabels("ru").quiz).toBe("Тест");
    expect(serviceLabels("ru-RU").onScreen).toBe("На экране");
    expect(serviceLabels("en").answer).toMatch(/Answer in your head/);
    expect(serviceLabels(undefined).demo).toBe("Demo");
  });
});
