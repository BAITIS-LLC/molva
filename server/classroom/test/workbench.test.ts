import { describe, expect, it } from "vitest";
import {
  bezierY, handleWorkbench, hslToOklab, INSTRUMENTS, instrumentsFor, memWorkbenchStore, newTarget, PAID_ROUNDS_PER_DAY, PASS_SCORE, scoreAttempt,
  type InstrumentId, type WorkbenchCtx,
} from "../src/workbench";
import { listDisciplines } from "../src/disciplines";

describe("workbench: scoring", () => {
  it("an exact match is 100 on every instrument, and a target stays inside its controls", () => {
    for (const inst of INSTRUMENTS) {
      for (let i = 0; i < 40; i++) {
        const t = newTarget(inst.id);
        expect(scoreAttempt(inst.id, t, t), inst.id).toBe(100);
        for (const c of inst.controls) { expect(t[c.id]).toBeGreaterThanOrEqual(c.min); expect(t[c.id]).toBeLessThanOrEqual(c.max); }
      }
    }
  });

  it("colour: distance follows the eye, not the slider", () => {
    const t = { h: 200, s: 70, l: 50 };
    expect(scoreAttempt("colour-match", t, { h: 201, s: 70, l: 50 })).toBe(100);
    const near = scoreAttempt("colour-match", t, { h: 210, s: 65, l: 52 });
    const far = scoreAttempt("colour-match", t, { h: 20, s: 70, l: 50 });
    expect(near).toBeGreaterThanOrEqual(PASS_SCORE);
    expect(far).toBeLessThan(40);
    // hue hardly matters in a near-grey, and the score knows it
    expect(scoreAttempt("colour-match", { h: 200, s: 3, l: 50 }, { h: 20, s: 3, l: 50 })).toBeGreaterThan(90);
    // white is white at any hue
    expect(hslToOklab(0, 0, 100)[0]).toBeCloseTo(1, 3);
    expect(hslToOklab(123, 0, 0)).toEqual([0, 0, 0]);
  });

  it("motion: the same curve from different handles scores the same; ease-in is not ease-out", () => {
    expect(bezierY(0.5, 0, 0, 1, 1)).toBeCloseTo(0.5, 3);
    expect(bezierY(0.5, 0.42, 0, 1, 1)).toBeLessThan(0.4); // ease-in is behind at half time
    expect(bezierY(0.5, 0, 0, 0.58, 1)).toBeGreaterThan(0.6); // ease-out is ahead
    const easeIn = { x1: 0.42, y1: 0, x2: 1, y2: 1 }, easeOut = { x1: 0, y1: 0, x2: 0.58, y2: 1 };
    expect(scoreAttempt("easing-match", easeIn, easeOut)).toBeLessThan(PASS_SCORE);
    expect(scoreAttempt("easing-match", easeIn, { x1: 0.45, y1: 0.02, x2: 0.97, y2: 0.98 })).toBeGreaterThan(85);
    // linear is linear whatever handles lie on the diagonal
    expect(scoreAttempt("easing-match", { x1: 0.2, y1: 0.2, x2: 0.8, y2: 0.8 }, { x1: 0.4, y1: 0.4, x2: 0.6, y2: 0.6 })).toBe(100);
  });

  it("light: a few degrees off still passes, the opposite side does not", () => {
    const t = { az: 40, el: 20 };
    expect(scoreAttempt("light-match", t, { az: 44, el: 18 })).toBeGreaterThan(90);
    expect(scoreAttempt("light-match", t, { az: -40, el: 20 })).toBeLessThan(PASS_SCORE);
  });

  it("tone: scored in octaves, so 100→110 Hz and 4000→4400 Hz are the same miss", () => {
    const low = scoreAttempt("pitch-ear", { hz: 100 }, { hz: 110 }), high = scoreAttempt("pitch-ear", { hz: 4000 }, { hz: 4400 });
    expect(low).toBe(high);
    expect(scoreAttempt("pitch-ear", { hz: 440 }, { hz: 445 })).toBe(100);
    expect(scoreAttempt("pitch-ear", { hz: 440 }, { hz: 880 })).toBeLessThan(40);
  });

  it("every discipline with a perceptual craft has an instrument", () => {
    const without = listDisciplines().filter((d) => instrumentsFor(d.id).length === 0).map((d) => d.id);
    expect(without).toEqual(["storytelling"]); // writing is practised in the Studio, not on a slider
    expect(instrumentsFor("sound-design").map((i) => i.id)).toEqual(["pitch-ear"]);
    expect(instrumentsFor(null)).toHaveLength(INSTRUMENTS.length);
  });
});

describe("workbench: rounds", () => {
  const T0 = Date.UTC(2026, 10, 18, 9);
  const world = () => {
    const store = memWorkbenchStore();
    const xp: string[] = [];
    let now = T0;
    const call = (userId: string | null, method: string, path: string, body: Record<string, unknown> = {}, target?: Record<string, number>) => {
      const ctx: WorkbenchCtx = {
        method, path, body, user: userId ? { id: userId } : undefined, store,
        discipline: () => "3d-art", earn: (u) => { xp.push(u); }, xpPerRound: 5, now,
        ...(target ? { target: () => target } : {}),
      };
      const r = handleWorkbench(ctx)!;
      return { status: r.status, body: r.body as any };
    };
    const play = (who: string, instrument: InstrumentId, target: Record<string, number>, values: Record<string, number>) => {
      const round = call(who, "POST", "/workbench/rounds", { instrument }, target).body;
      return call(who, "POST", `/workbench/rounds/${round.roundId}/attempt`, { values });
    };
    return { store, xp, call, play, tick: (ms: number) => { now += ms; } };
  };

  it("lists the instruments of the learner's discipline first", () => {
    const w = world();
    expect(handleWorkbench({ path: "/workbenches" } as WorkbenchCtx)).toBeNull();
    expect(w.call(null, "GET", "/workbench").status).toBe(401);
    const home = w.call("ann", "GET", "/workbench").body;
    expect(home.instruments.map((i: any) => [i.id, i.forYourCourse])).toEqual([["colour-match", true], ["light-match", true], ["easing-match", false], ["pitch-ear", false]]);
    expect(home.instruments[0]).toMatchObject({ best: null, rounds: 0, history: [] });
    expect(home.paidRoundsLeftToday).toBe(PAID_ROUNDS_PER_DAY);
  });

  it("a round is scored by the server, once, and only for the learner who started it", () => {
    const w = world();
    const t = { az: 30, el: 10 };
    const round = w.call("ann", "POST", "/workbench/rounds", { instrument: "light-match" }, t).body;
    expect(round.target).toEqual(t);
    expect(w.call("bob", "POST", `/workbench/rounds/${round.roundId}/attempt`, { values: t }).status).toBe(404);
    expect(w.call("ann", "POST", `/workbench/rounds/${round.roundId}/attempt`, { values: { az: 300, el: 0 } }).body).toMatchObject({ error: "BAD_VALUE", control: "az" });
    expect(w.call("ann", "POST", `/workbench/rounds/${round.roundId}/attempt`, { values: { az: 30 } }).body.error).toBe("BAD_VALUE");
    const out = w.call("ann", "POST", `/workbench/rounds/${round.roundId}/attempt`, { values: { az: 33, el: 10 } }).body;
    expect(out).toMatchObject({ passed: true, xp: 5, rounds: 1, passes: 1, personalBest: false, target: t });
    expect(out.score).toBeGreaterThan(95);
    expect(w.call("ann", "POST", `/workbench/rounds/${round.roundId}/attempt`, { values: t }).status).toBe(404);
    expect(w.call("ann", "POST", "/workbench/rounds", { instrument: "kerning" }).status).toBe(404);
  });

  it("starting a new round drops the old one; a stale round expires", () => {
    const w = world();
    const a = w.call("ann", "POST", "/workbench/rounds", { instrument: "pitch-ear" }).body;
    const b = w.call("ann", "POST", "/workbench/rounds", { instrument: "pitch-ear" }).body;
    expect(w.call("ann", "POST", `/workbench/rounds/${a.roundId}/attempt`, { values: { hz: 440 } }).status).toBe(404);
    w.tick(31 * 60_000);
    expect(w.call("ann", "POST", `/workbench/rounds/${b.roundId}/attempt`, { values: { hz: 440 } }).status).toBe(404);
  });

  it("keeps a personal best and a short history; a miss earns nothing", () => {
    const w = world();
    const t = { h: 200, s: 70, l: 50 };
    const miss = w.play("ann", "colour-match", t, { h: 20, s: 70, l: 50 }).body;
    expect(miss).toMatchObject({ passed: false, xp: 0 });
    const better = w.play("ann", "colour-match", t, { h: 205, s: 68, l: 50 }).body;
    expect(better).toMatchObject({ passed: true, personalBest: true, rounds: 2, passes: 1 });
    expect(better.history).toEqual([miss.score, better.score]);
    const worse = w.play("ann", "colour-match", t, { h: 215, s: 60, l: 55 }).body;
    expect(worse.best).toBe(better.score);
    expect(worse.personalBest).toBe(false);
    for (let i = 0; i < 25; i++) w.play("ann", "colour-match", t, t);
    expect(w.call("ann", "GET", "/workbench").body.instruments[0].history).toHaveLength(20);
    // records are per learner
    expect(w.call("bob", "GET", "/workbench").body.instruments[0].rounds).toBe(0);
  });

  it("XP is small and capped per day across all instruments", () => {
    const w = world();
    const xs = [];
    for (let i = 0; i < 4; i++) xs.push(w.play("ann", "light-match", { az: 30, el: 10 }, { az: 30, el: 10 }).body.xp);
    for (let i = 0; i < 4; i++) xs.push(w.play("ann", "colour-match", { h: 1, s: 50, l: 50 }, { h: 1, s: 50, l: 50 }).body.xp);
    expect(xs).toEqual([5, 5, 5, 5, 5, 5, 0, 0]);
    expect(w.xp).toHaveLength(PAID_ROUNDS_PER_DAY);
    expect(w.call("ann", "GET", "/workbench").body.paidRoundsLeftToday).toBe(0);
    w.tick(86_400_000);
    expect(w.play("ann", "light-match", { az: 30, el: 10 }, { az: 30, el: 10 }).body.xp).toBe(5);
  });
});
