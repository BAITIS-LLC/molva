import { describe, expect, it } from "vitest";
import { inQuietHours, pickTone, reminderAllowed, renderReminder, setReminder, memReminderStore, type ProgressCtx, type ReminderPrefs } from "../src/rpg";

const ctx = (o: Partial<ProgressCtx>): ProgressCtx => ({ lastActiveAt: 0, completedToday: 0, nextLessonTitle: "Fractions", now: 1_000_000_000_000, ...o });
const prefs = (o: Partial<ReminderPrefs> = {}): ReminderPrefs => ({ userId: "u", days: [1], timeLocal: "17:00", tzOffsetMin: 330, enabled: true, ...o });
// prefs schedule: Monday (weekday=1) at 17:00 local
const at = (min: number, weekday = 1) => ({ min, weekday });

describe("S-8 motivational reminders", () => {
  it("tone follows progress — first_greeting for a brand-new student, celebrate today, welcome_back after 3d idle", () => {
    expect(pickTone(ctx({}))).toBe("first_greeting"); // lastActiveAt=0: zero progress ≠ infinite idle (muse #87 🟡)
    expect(pickTone(ctx({ completedToday: 2 }))).toBe("celebrate");
    expect(pickTone(ctx({ lastActiveAt: 1_000_000_000_000 - 4 * 86400e3 }))).toBe("welcome_back");
    expect(pickTone(ctx({ lastActiveAt: 1_000_000_000_000 - 2 * 86400e3 }))).toBe("nudge");
    expect(pickTone(ctx({ lastActiveAt: 1_000_000_000_000 - 3600e3 }))).toBe("keep_going");
  });
  it("messages render in en/hi, filled with the lesson, no pressure wording", () => {
    const m = renderReminder(ctx({ lastActiveAt: 1_000_000_000_000 - 4 * 86400e3 }), "hi");
    expect(m!.text).toContain("Fractions");
    expect(m!.text).not.toMatch(/streak|lost|missed|failed|поздно|страк/i); // no pressure
    const g = renderReminder(ctx({}), "en");
    expect(g!.tone).toBe("first_greeting");
    expect(g!.text).toContain("Добро пожаловать");
  });
  it("schedule is real: off-day and before-time are refused (muse #87 🟠)", () => {
    expect(reminderAllowed(prefs(), null, at(18 * 60), 0).ok).toBe(true); // Mon 18:00 ≥ 17:00
    expect(reminderAllowed(prefs(), null, at(18 * 60, 2), 0).ok).toBe(false); // Tuesday not in days=[1]
    expect(reminderAllowed(prefs(), null, at(18 * 60, 2), 0).reason).toBe("not_today");
    expect(reminderAllowed(prefs(), null, at(9 * 60), 0).reason).toBe("before_time"); // Mon 09:00 < 17:00
  });
  it("quiet hours suppress delivery, incl. overnight wrap", () => {
    expect(inQuietHours(23 * 60, "22:00", "07:00")).toBe(true);
    expect(inQuietHours(8 * 60, "22:00", "07:00")).toBe(false);
    expect(reminderAllowed(prefs({ quietFrom: "22:00", quietTo: "07:00" }), null, at(23 * 60), 0).ok).toBe(false);
  });
  it("school policy overrides user prefs: block + cap", () => {
    expect(reminderAllowed(prefs(), { allowed: false, quietFrom: "22:00", quietTo: "07:00", maxPerDay: 5 }, at(18 * 60), 0)).toEqual({ ok: false, reason: "school_blocked" });
    expect(reminderAllowed(prefs(), { allowed: true, quietFrom: "22:00", quietTo: "07:00", maxPerDay: 1 }, at(18 * 60), 1)).toEqual({ ok: false, reason: "daily_cap" });
    expect(reminderAllowed(prefs({ enabled: false }), null, at(18 * 60), 0)).toEqual({ ok: false, reason: "disabled" });
  });
  it("negative: bad quiet window rejected", () => {
    expect(setReminder(memReminderStore().get("u"), { quietFrom: "9pm" })).toEqual({ error: "BAD_QUIET" });
    expect(setReminder(memReminderStore().get("u"), { quietFrom: "22:00", quietTo: "07:00" })).not.toHaveProperty("error");
  });
  it("delivery journal: deliveriesSince counts only inside the window", () => {
    const s = memReminderStore();
    s.logDelivery("u", 1_000);
    s.logDelivery("u", 2_000);
    s.logDelivery("u", 5_000);
    expect(s.deliveriesSince("u", 1_500)).toBe(2);
    expect(s.deliveriesSince("nobody", 0)).toBe(0);
  });
});
