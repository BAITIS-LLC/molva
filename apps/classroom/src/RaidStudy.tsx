/**
 * Study strike: an extra hit earned by reading. Tap to fill the bar and unlock a short
 * passage from the course, read it, answer one question about it. The taps are only game
 * feel; the server times the reading and checks the answer (server/classroom/src/raid-study.ts).
 * A wrong answer costs nothing but the bonus and shows the line that held the answer.
 */
import { useEffect, useRef, useState } from "react";
import { get, post } from "./api";
import { GameButton } from "./game";
import { Icon } from "./icons";

export type OpenStudy = { id: string; title: string; passage: string; prompt: string; options: string[]; taps: number; minReadMs: number; readLeftMs: number };
export type StudyState = { available: boolean; open: OpenStudy | null; ready: boolean; inActions: number };
type Outcome = { correct: boolean; rightIndex: number; explanation: string; quote: string; damage: number; victory?: boolean; rewards?: { xp: number } | null };
export type StudyOutcome = Outcome & { options: string[] };

export function StudyStrike<S extends { study?: StudyState }>({ raidId, study, onState, onAnswered }: {
  raidId: string; study: OpenStudy; onState: (s: S) => void;
  /** the result lives in the battle screen: a party update may refresh the battle before the learner reads it */
  onAnswered: (out: StudyOutcome, next: S) => void;
}) {
  const [taps, setTaps] = useState(0);
  const unlocked = taps >= study.taps;
  // the server's reading clock, carried over to this device's clock
  const readyAt = useRef(Date.now() + study.readLeftMs);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  useEffect(() => { readyAt.current = Date.now() + study.readLeftMs; setTaps(0); }, [study.id]);
  useEffect(() => {
    if (!unlocked) return;
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(t);
  }, [unlocked]);
  const readLeft = Math.max(0, Math.ceil((readyAt.current - now) / 1000));
  const answer = async (i: number) => {
    if (busy || readLeft > 0) return;
    setBusy(true); setErr("");
    try {
      const r = await post<S & Outcome>(`/me/raids/${raidId}/study/answer`, { studyId: study.id, answer: i });
      onAnswered({ correct: r.correct, rightIndex: r.rightIndex, explanation: r.explanation, quote: r.quote, damage: r.damage, victory: r.victory, rewards: r.rewards ?? null, options: study.options }, r);
    } catch (e) {
      const m = (e as Error).message;
      if (m === "EXPIRED" || m === "NO_OPEN_STUDY") {
        // the text timed out on the server: refresh the battle so the closed card goes away
        try { onState(await get<S>(`/me/raids/${raidId}`)); } catch { /* keep the card; the message below explains */ }
        setErr("Время чтения истекло. Новый текст можно открыть после трёх действий.");
      } else setErr(m === "TOO_FAST" ? "Сначала прочитайте текст ещё немного." : m);
    } finally { setBusy(false); }
  };
  const giveUp = async () => { try { onState(await post<S>(`/me/raids/${raidId}/study`, { cancel: true })); } catch (e) { setErr((e as Error).message); } };

  return <div className="moment raid-q raid-study" role="dialog" aria-label="Учебная атака">
    <p className="moment-kind"><Icon name="book" size={16} /> Учебная атака · {study.title}</p>
    {!unlocked ? <>
      <p className="raid-sub">Нажмите, чтобы открыть свиток, и прочитайте текст — вопрос будет по нему.</p>
      <button type="button" className="raid-study-tap" onClick={() => setTaps((n) => Math.min(study.taps, n + 1))} aria-label={`Нажмите, чтобы открыть: ${taps} из ${study.taps}`}>
        <Icon name="book" size={28} /><span>Открыть</span>
      </button>
      <div className="raid-study-bar" role="progressbar" aria-valuemin={0} aria-valuemax={study.taps} aria-valuenow={taps}><i style={{ width: `${(100 * taps) / study.taps}%` }} /></div>
    </> : <>
      <div className="raid-study-text" tabIndex={0}>{study.passage.split("\n").filter(Boolean).map((p, i) => <p key={i}>{p}</p>)}</div>
      <p className="moment-prompt"><b>{study.prompt}</b></p>
      {readLeft > 0 && <p className="raid-sub" role="status"><Icon name="eye" size={14} /> Читайте… ответы откроются через {readLeft} с</p>}
      <div className="moment-opts">{study.options.map((o, i) => <button key={i} type="button" className="opt" disabled={busy || readLeft > 0} onClick={() => void answer(i)}>{o}</button>)}</div>
    </>}
    {err && <p className="err" role="alert">{err}</p>}
    <button type="button" className="link" onClick={() => void giveUp()}>Пропустить текст (будет потрачена атака)</button>
  </div>;
}

/** The answer to a study strike, shown until the learner continues. */
export function StudyResult({ out, bossName, onContinue }: { out: StudyOutcome; bossName: string; onContinue: () => void }) {
  return <div className={`moment raid-q raid-study ${out.correct ? "" : "raid-miss"}`} role="status" data-testid="raid-study-result">
    {out.victory && <p className="reward"><Icon name="crown" />Босс повержен — чтение нанесло последний удар!{out.rewards ? ` +${out.rewards.xp} ед. опыта и карточка-трофей «${bossName}».` : ""}</p>}
    {out.correct
      ? <p className="reward"><Icon name="book" />Текст прочитан и понят — дополнительный удар!</p>
      : <><p className="raid-sub"><b>Не в этот раз.</b> Ничего страшного: дополнительного удара не будет.</p>
        <p className="raid-sub">Правильный ответ: «{out.options[out.rightIndex]}».</p>
        <blockquote className="raid-study-quote">{out.quote}</blockquote></>}
    <GameButton variant="primary" icon="arrow" onClick={onContinue}>Продолжить</GameButton>
  </div>;
}
