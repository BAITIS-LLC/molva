import { describe, expect, it } from "vitest";
import { ageOf, styleForAge, TEEN_FROM_AGE } from "./artStyle";

describe("art style by age", () => {
  const now = new Date("2026-11-08T12:00:00Z");
  it("7–11 get the playful style, 12 and older the bold one", () => {
    expect(styleForAge(7)).toBe("kids");
    expect(styleForAge(10)).toBe("kids");
    expect(styleForAge(11)).toBe("kids");
    expect(styleForAge(TEEN_FROM_AGE)).toBe("teen");
    expect(styleForAge(16)).toBe("teen");
    expect(styleForAge(30)).toBe("teen");
    expect(styleForAge(null)).toBe("kids"); // guests
  });
  it("age from birth year and month; unknown month reads youngest", () => {
    expect(ageOf(2014, 3, now)).toBe(12);
    expect(ageOf(2014, 12, now)).toBe(11);
    expect(ageOf(2014, null, now)).toBe(11);
  });
  it("school-roster learners without a birth date use the class age band", () => {
    expect(ageOf(0, null, now, 9)).toBe(9);
    expect(ageOf(0, null, now, 13)).toBe(13);
    expect(ageOf(0, null, now, null)).toBeNull();
  });
});
