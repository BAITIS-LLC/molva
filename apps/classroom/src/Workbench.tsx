/**
 * Workbench (#/workbench): "match the target" instruments for the eye and the ear.
 *
 * The server sets the target and scores the attempt; this screen only shows the
 * target and lets the learner reproduce it. No timer, no table of other people:
 * the only comparison is with the learner's own earlier rounds.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  attemptBenchRound, getWorkbench, startBenchRound,
  type BenchControl, type BenchHome, type BenchInstrument, type BenchResult, type BenchRound, type InstrumentId,
} from "./api";
import { GameButton } from "./game";
import { Icon } from "./icons";
import "./studio.css";

type Values = Record<string, number>;

/** y of cubic-bezier(x1,y1,x2,y2) at time x — the same maths the server scores with. */
export function bezierY(x: number, x1: number, y1: number, x2: number, y2: number): number {
  const at = (t: number, p1: number, p2: number) => 3 * (1 - t) * (1 - t) * t * p1 + 3 * (1 - t) * t * t * p2 + t * t * t;
  let lo = 0, hi = 1;
  for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (at(mid, x1, x2) < x) lo = mid; else hi = mid; }
  return at((lo + hi) / 2, y1, y2);
}
/** A slider is linear; pitch is not. Map 0..1000 onto the control's range by octaves. */
export const fromSlider = (c: BenchControl, v: number) => (c.scale === "log" ? Math.round(c.min * Math.pow(c.max / c.min, v / 1000)) : v);
export const toSlider = (c: BenchControl, v: number) => (c.scale === "log" ? Math.round((1000 * Math.log(v / c.min)) / Math.log(c.max / c.min)) : v);

export function Workbench() {
  const [home, setHome] = useState<BenchHome | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<BenchInstrument | null>(null);
  const load = useCallback(() => getWorkbench().then(setHome).catch(() => setFailed(true)), []);
  useEffect(() => { void load(); }, [load]);

  if (failed) return <p className="err" role="alert">Не удалось открыть тренажёр. Попробуйте ещё раз.</p>;
  if (!home) return <p className="muted" role="status">Открываем тренажёр…</p>;
  if (open) return <Round instrument={open} home={home} onBack={() => { setOpen(null); void load(); }} />;

  const mine = home.instruments.filter((i) => i.forYourCourse), other = home.instruments.filter((i) => !i.forYourCourse);
  const card = (i: BenchInstrument) => <article key={i.id} className={`bench-card${i.forYourCourse ? "" : " other"}`} data-testid={`bench-${i.id}`}>
    <h2>{i.title}</h2>
    <p>{i.trains}.</p>
    <div className="bench-meta">
      {i.best === null ? <span className="muted">Ещё не пробовали</span>
        : <span className="bench-best">{i.best}<small>your best · {i.rounds} {i.rounds === 1 ? "round" : "rounds"}</small></span>}
      <Spark history={i.history} />
    </div>
    <GameButton variant={i.forYourCourse ? "primary" : "quiet"} icon="play" onClick={() => setOpen(i)}>{i.rounds ? "Ещё раунд" : "Попробовать"}</GameButton>
  </article>;

  return <div className="bench" data-testid="workbench">
    <header className="bench-head">
      <div>
        <p className="studio-eyebrow">Тренажёр</p>
        <h1>Тренируйте глаз и слух</h1>
        <p>Вам показывают образец: цвет, движение, освещённую форму, тон. Повторите его с помощью ползунков. Результат сравнивается только с вашими прошлыми раундами.</p>
      </div>
      <p className="muted">Раунд на {home.passScore} и выше даёт {home.xpPerRound} опыта · сегодня осталось раундов: {home.paidRoundsLeftToday}. Не спешите: таймера нет.</p>
    </header>
    {mine.length > 0 && <section aria-label="Тренажёры вашего курса"><div className="bench-grid">{mine.map(card)}</div></section>}
    {mine.length === 0 && <p className="muted">Ваш курс отрабатывается в Цехе и Лагере. Эти тренажёры открыты всем.</p>}
    {other.length > 0 && <section aria-label="Другие тренажёры">
      {mine.length > 0 && <h2>Из других ремёсел</h2>}
      <div className="bench-grid">{other.map(card)}</div>
    </section>}
  </div>;
}

function Spark({ history }: { history: number[] }) {
  if (history.length < 2) return null;
  const pts = history.map((v, i) => `${(i / (history.length - 1)) * 100},${32 - (v / 100) * 30}`).join(" ");
  return <svg className="bench-spark" viewBox="0 0 100 34" preserveAspectRatio="none" role="img" aria-label={`Последние результаты (${history.length}): ${history.join(", ")}`}>
    <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
  </svg>;
}

function Round({ instrument, home, onBack }: { instrument: BenchInstrument; home: BenchHome; onBack: () => void }) {
  const [round, setRound] = useState<BenchRound | null>(null);
  const [values, setValues] = useState<Values>({});
  const [result, setResult] = useState<BenchResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const start = useCallback(async () => {
    setError(""); setResult(null);
    try {
      const r = await startBenchRound(instrument.id);
      setRound(r);
      setValues(Object.fromEntries(r.controls.map((c) => [c.id, c.start])));
    } catch { setError("Не удалось начать раунд. Попробуйте ещё раз."); }
  }, [instrument.id]);
  useEffect(() => { void start(); }, [start]);

  const submit = async () => {
    if (!round) return;
    setBusy(true);
    try { setResult(await attemptBenchRound(round.roundId, values)); }
    catch { setError("Время раунда вышло. Начните новый."); }
    finally { setBusy(false); }
  };

  return <div className="bench" data-testid="bench-round">
    <p><button type="button" className="ghost" onClick={onBack}><Icon name="back" size={16} /> Все тренажёры</button></p>
    <section className="bench-round">
      <div>
        <p className="studio-eyebrow">Тренажёр</p>
        <h2>{instrument.title}</h2>
        <p>{instrument.how}</p>
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      {round && <>
        <Stage id={instrument.id} target={round.target} values={values} revealed={!!result} />
        <div className="bench-controls">
          {round.controls.map((c) => <label key={c.id}>{c.label}
            <input type="range" min={c.scale === "log" ? 0 : c.min} max={c.scale === "log" ? 1000 : c.max} step={c.scale === "log" ? 1 : c.step}
              value={toSlider(c, values[c.id] ?? c.start)} disabled={!!result} data-testid={`bench-control-${c.id}`}
              onChange={(e) => setValues((v) => ({ ...v, [c.id]: fromSlider(c, Number(e.target.value)) }))} />
            <output>{values[c.id]}{c.unit ?? ""}</output>
          </label>)}
        </div>
        {!result && <GameButton variant="primary" icon="tick" disabled={busy} onClick={() => void submit()}>Готово, сравнить</GameButton>}
        {result && <div className={`bench-result${result.passed ? "" : " miss"}`} role="status" data-testid="bench-result">
          <p className="bench-score">{result.score}<small> / 100</small></p>
          <p><b>{result.score >= 95 ? "Совпало." : result.passed ? "Близко." : "Пока нет — сравните образец со своим вариантом."}</b>
            {result.personalBest ? " Это ваш лучший результат." : result.best !== null ? ` Ваш лучший результат: ${result.best}.` : ""}
            {result.xp > 0 ? ` +${result.xp} опыта.` : ""}</p>
          <p className="bench-compare">{round.controls.map((c) => <span key={c.id}>{c.label}: образец <b>{result.target[c.id]}{c.unit ?? ""}</b>, ваш вариант {result.yours[c.id]}{c.unit ?? ""}</span>)}</p>
          <div className="studio-actions">
            <GameButton variant="reward" icon="play" onClick={() => void start()}>Следующий раунд</GameButton>
            <span className="muted">{home.xpPerRound} XP for a round at {home.passScore}+ · {result.paidRoundsLeftToday} left today</span>
          </div>
        </div>}
      </>}
    </section>
  </div>;
}

function Stage({ id, target, values, revealed }: { id: InstrumentId; target: Values; values: Values; revealed: boolean }) {
  if (id === "colour-match") {
    const css = (v: Values) => `hsl(${v.h ?? 0} ${v.s ?? 0}% ${v.l ?? 0}%)`;
    return <div className="bench-stage">
      <figure><div className="bench-swatch" style={{ background: css(target) }} /><figcaption>Образец</figcaption></figure>
      <figure><div className="bench-swatch" style={{ background: css(values) }} data-testid="bench-mine" /><figcaption>Ваш вариант</figcaption></figure>
    </div>;
  }
  if (id === "light-match") return <div className="bench-stage">
    <figure><Sphere az={target.az ?? 0} el={target.el ?? 0} /><figcaption>Образец</figcaption></figure>
    <figure><Sphere az={values.az ?? 0} el={values.el ?? 0} /><figcaption>Ваш вариант</figcaption></figure>
  </div>;
  if (id === "easing-match") return <Motion target={target} values={values} revealed={revealed} />;
  return <Tone target={target.hz ?? 440} mine={values.hz ?? 440} />;
}

/** A matte sphere under one directional light (Lambert). Shading is all there is to read. */
function Sphere({ az, el }: { az: number; el: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current, ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const N = cv.width, R = N / 2 - 6, img = ctx.createImageData(N, N);
    const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
    const L = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
    for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
      const x = (px - N / 2) / R, y = (N / 2 - py) / R, d = x * x + y * y, i = (py * N + px) * 4;
      if (d > 1) continue; // transparent: the canvas background shows
      const z = Math.sqrt(1 - d);
      const lit = Math.max(0, x * L[0]! + y * L[1]! + z * L[2]!) * 0.92 + 0.06;
      img.data[i] = 232 * lit; img.data[i + 1] = 206 * lit; img.data[i + 2] = 176 * lit;
      img.data[i + 3] = d > 0.97 ? 255 * (1 - d) / 0.03 : 255;
    }
    ctx.clearRect(0, 0, N, N);
    ctx.putImageData(img, 0, 0);
  }, [az, el]);
  return <canvas ref={ref} width={200} height={200} role="img" aria-label="Шар, освещённый с одной стороны" />;
}

/** Two dots travel the same distance in the same time; only the easing differs. */
function Motion({ target, values, revealed }: { target: Values; values: Values; revealed: boolean }) {
  const a = useRef<HTMLElement>(null), b = useRef<HTMLElement>(null);
  const cur = useRef({ target, values });
  cur.current = { target, values };
  useEffect(() => {
    let raf = 0;
    const T = 1500, PAUSE = 600, t0 = performance.now();
    const tick = (now: number) => {
      const x = Math.min(1, ((now - t0) % (T + PAUSE)) / T);
      const place = (el: HTMLElement | null, v: Values) => {
        if (el) el.style.left = `calc(4px + ${bezierY(x, v.x1 ?? 0, v.y1 ?? 0, v.x2 ?? 1, v.y2 ?? 1)} * (100% - 32px))`;
      };
      place(a.current, cur.current.target); place(b.current, cur.current.values);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  const path = (v: Values) => `M0,100 C${(v.x1 ?? 0) * 100},${100 - (v.y1 ?? 0) * 100} ${(v.x2 ?? 1) * 100},${100 - (v.y2 ?? 1) * 100} 100,0`;
  return <>
    <div className="bench-tracks">
      <div className="bench-track"><span>Образец</span><i ref={a} /></div>
      <div className="bench-track mine"><span>Ваш вариант</span><i ref={b} /></div>
    </div>
    <svg className="bench-curves" viewBox="-4 -4 108 108" role="img" aria-label={revealed ? "Ваша кривая сглаживания и кривая образца" : "Ваша кривая сглаживания"}>
      <rect x="0" y="0" width="100" height="100" fill="none" stroke="currentColor" strokeWidth="0.6" opacity="0.5" />
      {revealed && <path d={path(target)} fill="none" stroke="var(--rani)" strokeWidth="2.4" />}
      <path d={path(values)} fill="none" stroke="var(--mor)" strokeWidth="2.4" />
    </svg>
  </>;
}

/** Sine tones, short and quiet. The context is created on the first press: browsers require a gesture. */
function Tone({ target, mine }: { target: number; mine: number }) {
  const ctxRef = useRef<AudioContext | null>(null);
  const [unsupported, setUnsupported] = useState(false);
  useEffect(() => () => { void ctxRef.current?.close(); }, []);
  const play = (hz: number) => {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) { setUnsupported(true); return; }
    const ctx = ctxRef.current ?? (ctxRef.current = new AC());
    void ctx.resume();
    const osc = ctx.createOscillator(), gain = ctx.createGain(), t = ctx.currentTime;
    osc.type = "sine"; osc.frequency.value = hz;
    // equal-ish loudness: high tones are perceived louder, so they get less gain
    const peak = 0.16 * Math.min(1, Math.sqrt(600 / hz) + 0.25);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(peak, t + 0.03);
    gain.gain.setValueAtTime(peak, t + 0.75);
    gain.gain.linearRampToValueAtTime(0, t + 0.9);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t); osc.stop(t + 0.95);
  };
  return <div className="studio-actions">
    <GameButton variant="hero" icon="volume" onClick={() => play(target)}>Послушать образец</GameButton>
    <GameButton variant="quiet" icon="volume" onClick={() => play(mine)}>Послушать свой</GameButton>
    {unsupported && <span className="err">Этот браузер не может здесь воспроизвести звук.</span>}
  </div>;
}
