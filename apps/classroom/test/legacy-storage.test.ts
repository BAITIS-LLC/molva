import { describe, it, expect } from "vitest";
import { migrateLegacyStorage } from "../src/legacyStorage";

function fakeStorage(init: Record<string, string>): Storage {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    clear: () => m.clear(),
  };
}
const keys = (s: Storage) => Array.from({ length: s.length }, (_, i) => s.key(i)!);

describe("settings saved under the former key names", () => {
  it("move to the current names and the old keys go away", () => {
    const s = fakeStorage({
      "herojan-theme": "day", "herojan:sfxMuted": "1", "herojan-captions": "off", "herojan-intro-seen:cards": "1",
    });
    migrateLegacyStorage(s);
    expect(s.getItem("molva-theme")).toBe("day");
    expect(s.getItem("molva:sfxMuted")).toBe("1");
    expect(s.getItem("molva-captions")).toBe("off");
    expect(s.getItem("molva-intro-seen:cards")).toBe("1");
    expect(keys(s).filter((k) => k.startsWith("herojan"))).toEqual([]);
  });

  it("a choice already made under the new name wins", () => {
    const s = fakeStorage({ "herojan-theme": "day", "molva-theme": "night" });
    migrateLegacyStorage(s);
    expect(s.getItem("molva-theme")).toBe("night");
    expect(s.getItem("herojan-theme")).toBeNull();
  });
});
