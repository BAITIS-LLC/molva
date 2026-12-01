import { apiUrl } from "./apiContext";
/**
 * V-10 Course boss battle — JRPG-style, turn-based, self-paced.
 * Boss on top (roster creature, HP with phase notches 66/33), the party below
 * (portraits / initials, stamina hearts, role icons, shields), and a JRPG
 * command window: Attack · Support → whom · Item · Role. Every action is a
 * question card like the player's moments; the server does all the maths and
 * never sends the right option before the answer. The battle log is team-only
 * and never shows damage per person — no rankings, no losers.
 */
import { useEffect, useRef, useState } from "react";
import { Moment } from "./Moment";
import { useI18n } from "@saitory/i18n/react";
import { get, getToken, post, put } from "./api";
import { GameButton } from "./game";
import { Icon, type IconName } from "./icons";
import { Hint } from "./Hint";
import type { GearVisuals, PortraitLook } from "./heroart";
import { RaidArena, type ArenaEffect } from "./RaidArena";
import { RaidPanels } from "./RaidPanels";
import { CardHand, OwnerRescuePanel } from "./CardHand";
import { TeamHeroEditor } from "./TeamHeroEditor";
import { BossFigure } from "./BossFigure";
import { StudyResult, StudyStrike, type StudyOutcome, type StudyState } from "./RaidStudy";
import type { ActivationWaitState, CoreBattleAction, HandCard, OwnerRescueState, TeamBattleState, TeamHeroAppearance } from "./teamBattle";
import { BOSS_BATTLE_MODES, type BossBattleMode, type CrawlerPosition, type TowerView } from '@saitory/lesson-format';

type Role = "healer" | "guardian" | "scout" | "sage";
type RaidAction = "attack" | "support" | "role" | "boss";
type Mate = { handle: string; name: string; me: boolean; role: Role | null; stamina: number; shield: boolean; joined: boolean; look?: PortraitLook; gear?: GearVisuals };
type State = {
  serverNow: number;
  raid: { id: string; title: string; bossName: string; creatureId: string; courseId: string; opensAt: number; closesAt: number; open: boolean; challenge: boolean; battleMode?:BossBattleMode };
  tower?:TowerView|null;
  crawler?:{level?:import("@saitory/lesson-format").CrawlerLevel;position:CrawlerPosition;canFight:boolean}|null;
  boss: {
    hp: number; hpMax: number; phase: 1 | 2 | 3; won: boolean; actions?: number;
    zones?: { id: string; title: string; hits: number; hp: number; broken: boolean }[];
  };
  party: { solo: boolean; mates: Mate[]; companions: { id: string; name: string; tag: string }[] };
  me: {
    role: Role; basicAction: CoreBattleAction; stamina: number; maxStamina: number; shield: boolean;
    scoutNext: boolean; sageNext: boolean; canChangeRole: boolean; acted: boolean;
    bossDue?: boolean; ultimateCharge?: number; ultimateReady?: boolean;
  };
  team: TeamBattleState;
  rescue: OwnerRescueState | null;
  activationWait: ActivationWaitState | null;
  question: { id: string; prompt: string; options: string[]; hard: boolean; challenge: boolean; action: RaidAction; target: string | null; hidden: number | null; hintLessonId: string | null; zoneId?: string | null } | null;
  items: { potion: number; shield: number; insight: number };
  study?: StudyState;
  hand: HandCard[];
  summons: string[];
  log: { at: number; kind: string; actor: string | null; target: string | null; detail?: string }[];
};
type Result = {
  correct: boolean; rightIndex: number; lessonId: string | null; shieldUsed: boolean; staminaLost: boolean;
  victory: boolean; rewards: { xp: number; card: string } | null; prompt: string; options: string[];
  damage?: number; zoneId?: string | null; zoneBroken?: boolean;
  bossAttack?: boolean; bossRepelled?: boolean; bossNext?: boolean;
};

export const ROLE_ICON: Record<Role, IconName> = { healer: "heart", guardian: "shield", scout: "eye", sage: "insight" };
const ITEM_ICON: Record<"potion" | "shield" | "insight", IconName> = { potion: "potion", shield: "shield", insight: "insight" };
const ACTION_ICON: Record<CoreBattleAction, IconName> = { attack: "swords", defense: "shield", support: "heart", move: "compass" };
type Menu = "root" | "attack" | "support" | "item" | "role" | "cards" | "hero";

export function Raid({ id, embedded = false, openCards = false, immersive = false }: { id: string; embedded?: boolean; openCards?: boolean; immersive?: boolean }) {
  const { t } = useI18n();
  const [s, setS] = useState<State | null>(null);
  // on a wide screen the panel has room: show the battle log right away
  const wideScreen = typeof window !== "undefined" && window.matchMedia?.("(min-width: 1024px)").matches;
  const [menu, setMenu] = useState<Menu>(openCards ? "cards" : "root");
  const [res, setRes] = useState<(Result & { action: RaidAction }) | null>(null);
  const [studyRes, setStudyRes] = useState<StudyOutcome | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  // battle layout: the command deck below the arena (default) or as a right-hand column
  const [deckSide, setDeckSide] = useState<"bottom" | "right">(() => (typeof window !== "undefined" && localStorage.getItem("raid_deck") === "right" ? "right" : "bottom"));
  useEffect(() => { try { localStorage.setItem("raid_deck", deckSide); } catch { /* private mode */ } }, [deckSide]);
  const pending = useRef(false);
  const revision = useRef(0);
  const lastLoad = useRef(0);
  const load = async () => {
    if (pending.current) return;
    lastLoad.current = Date.now();
    const version = ++revision.current;
    try {
      const state = await get<State>(`/me/raids/${id}`);
      if (version === revision.current) { setS(state); setErr(""); }
    } catch (e) { if (version === revision.current) setErr((e as Error).message); }
  };
  const [fx, setFx] = useState<ArenaEffect | null>(null);
  const fxId = useRef(0);
  const fxTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { if (openCards) setMenu("cards"); }, [openCards, id]);
  useEffect(() => { load(); return () => { if (fxTimer.current) clearTimeout(fxTimer.current); }; }, [id]);
  // ---- instant updates: the server signals "changed" for our party; we re-read the state ----
  const streamOk = useRef(false);
  const dirty = useRef(false);
  const busyQuestion = useRef(false);
  busyQuestion.current = !!s?.question || !!s?.rescue;
  useEffect(() => {
    let stopped = false; let ctrl: AbortController | null = null; let backoff = 2000;
    let retry: ReturnType<typeof setTimeout> | undefined; let soon: ReturnType<typeof setTimeout> | undefined;
    const changed = () => {
      // never reshuffle the screen under a learner who is answering: apply after the answer
      if (busyQuestion.current) { dirty.current = true; return; }
      clearTimeout(soon); soon = setTimeout(load, 120);
    };
    const connect = async () => {
      ctrl = new AbortController();
      try {
        const r = await fetch(apiUrl(`/me/raids/${encodeURIComponent(id)}/events`), { headers: { authorization: `Bearer ${getToken()}` }, signal: ctrl.signal });
        if (!r.ok || !r.body) throw new Error(String(r.status));
        streamOk.current = true; backoff = 2000;
        const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          for (let i = buf.indexOf("\n\n"); i >= 0; i = buf.indexOf("\n\n")) {
            const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
            if (chunk.includes("event: changed")) changed();
          }
        }
      } catch { /* offline, closed, or not in a class — fall back to polling */ }
      streamOk.current = false;
      if (!stopped) { retry = setTimeout(connect, backoff); backoff = Math.min(30_000, backoff * 2); }
    };
    connect();
    return () => { stopped = true; ctrl?.abort(); clearTimeout(retry); clearTimeout(soon); streamOk.current = false; };
  }, [id]);
  useEffect(() => { if (!s?.question && !s?.rescue && dirty.current) { dirty.current = false; load(); } }, [!!s?.question, !!s?.rescue]);
  // safety net: every 30 s without a stream, every 2 min with one
  useEffect(() => { const h = setInterval(() => {
    if (s?.question || s?.rescue) return;
    if (streamOk.current && Date.now() - lastLoad.current < 120_000) return;
    load();
  }, 30_000); return () => clearInterval(h); }, [id, !!s?.question, !!s?.rescue]);
  useEffect(() => {
    if (!s?.rescue && !s?.activationWait) return;
    // waiting for a teammate's rescue: the stream wakes us; poll fast only without it
    const h = setInterval(() => { if (!streamOk.current || Date.now() - lastLoad.current > 3000) load(); }, 400);
    return () => clearInterval(h);
  }, [id, s?.rescue?.id, s?.activationWait?.id]);

  const showFx = (kind: ArenaEffect["kind"], targetId?: string | null) => {
    if (fxTimer.current) clearTimeout(fxTimer.current);
    setFx({ id: ++fxId.current, kind, targetId });
    fxTimer.current = setTimeout(() => setFx(null), 520);
  };
  const showCardFx = (action: CoreBattleAction, correct: boolean) => {
    showFx(!correct ? "miss" : action === "attack" ? "attack" : action === "defense" ? "shield" : action === "support" ? "heal" : "scout", "me");
  };
  const errText = (code: string) => {
    const study: Record<string, string> = { TOWER_STALE:'Участник команды сделал ход. Поле обновлено.', TOWER_CLIMB_FIRST:'Сначала пройдите все этажи башни.', TOWER_ANSWER_FIRST:'Сначала ответьте на испытание стража.', TOWER_STAIRS_LOCKED:'Победите врагов, прежде чем подниматься.', TOWER_NEED_COINS:'Для этого предмета нужны 2 монеты.', TOWER_HEALTH_FULL:'Здоровье уже восстановлено полностью.', NOTHING_TO_READ: "В этом курсе пока нет текста для учебного удара.", STUDY_NOT_READY: "Учебный удар пока недоступен.", OPEN_STUDY: "Сначала завершите чтение.", BOSS_OUT_OF_REACH:'Подойдите к боссу, чтобы начать бой.', INVALID_MOVE:'Выберите соседнюю клетку этажа.', FINISH_ENCOUNTER:'Завершите текущее столкновение, прежде чем двигаться дальше.', BOSS_CARD_PENDING:'Ответьте на карточку босса, прежде чем разыгрывать другую карточку.' };
    if (study[code]) return study[code]!;
    const k = `classroom.raid.err.${code}`; const v = t(k);
    return v.startsWith("⟦") ? code : v;
  };
  const act = async (path: string, body: object) => {
    if (pending.current) return;
    pending.current = true; setBusy(true); revision.current++;
    setErr("");
    try {
      const r = await post<State>(`/me/raids/${id}/${path}`, body); setS(r); setMenu("root");
      if (path === "item") {
        const kind = String((body as { kind?: string }).kind ?? "insight");
        showFx(kind === "potion" ? "heal" : kind === "shield" ? "shield" : "sage", "me");
      }
    } catch (e) { if((e as Error).message==='TOWER_STALE')await load(); setErr(errText((e as Error).message)); }
    finally { pending.current = false; setBusy(false); }
  };
  const saveTeamHero = async (hero: TeamHeroAppearance) => {
    if (pending.current) throw new Error("Дождитесь, пока закончится текущее действие");
    pending.current = true; setBusy(true); revision.current++; setErr("");
    try { const next = await put<State>(`/me/raids/${id}/team-hero`, hero); setS(next); }
    catch (e) { setErr((e as Error).message); throw e; }
    finally { pending.current = false; setBusy(false); }
  };
  const ask = (action: RaidAction, target?: string, zoneId?: string) => {
    setRes(null);
    void act("question", { action, ...(target ? { target } : {}), ...(zoneId ? { zoneId } : {}) });
  };
  const answer = async (i: number) => {
    if (!s?.question || pending.current) return;
    pending.current = true; setBusy(true); revision.current++;
    setErr("");
    const q = s.question;
    try {
      const r = await post<State & Omit<Result, "prompt" | "options">>(`/me/raids/${id}/answer`, { qid: q.id, answer: i });
      const roleAttack = q.action === "role" && s.me.basicAction === "attack";
      const kind: ArenaEffect["kind"] = !r.correct ? "miss" : q.action === "attack" || roleAttack ? (q.hard ? "heavy" : "attack") : s.me.role === "healer" ? "heal" : s.me.role === "guardian" ? "shield" : s.me.role;
      setRes({ ...r, prompt: q.prompt, options: q.options, action: q.action }); setS(r); showFx(kind, q.target);
    } catch (e) { setErr(errText((e as Error).message)); }
    finally { pending.current = false; setBusy(false); }
  };

  if (!s) {
    const body = err ? <div><p className="err" role="alert">{errText(err)}</p><GameButton onClick={load}>{t("classroom.battle.retry")}</GameButton></div> : <p className="muted" role="status">{t("common.loading")}</p>;
    // full screen has no site navigation: keep a way back while loading or after an error
      return immersive ? <div className="raid immersive"><header className="raid-topbar"><a className="raid-back" href="#/dashboard" aria-label="Назад к обучению"><Icon name="back" size={22} /></a></header><div className="raid-wait">{body}</div></div> : body;
  }
  const pct = Math.round((s.boss.hp / Math.max(1, s.boss.hpMax)) * 100);
  const ended = s.boss.won || !s.raid.open;
  const battleMode=s.raid.battleMode??'fighting';
  const canFight=battleMode==='roguelike'?!!s.tower?.complete:s.crawler?.canFight??true;
  const mates = s.party.mates.filter((m) => !m.me);
  const teacherSignal = [...s.log].reverse().find((e) => e.detail === "teacher_hint" || e.detail === "teacher_ward" || e.detail === "teacher_challenge");
  const teacherNote = teacherSignal
    ? t(teacherSignal.detail === "teacher_hint" ? "classroom.raid.teacher.hint" : teacherSignal.detail === "teacher_ward" ? "classroom.raid.teacher.ward" : "classroom.raid.teacher.challenge")
    : t("classroom.raid.teacher.none");
  const until = new Date(s.raid.closesAt).toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
  // The server sends kind + detail codes; the wording comes from i18n/skin (ADR-SKINS §3).
  const lineOf = (e: State["log"][number]) => {
    const who = e.actor ?? "";
    const d = e.detail ?? "";
    if (d === "teacher_hint") return t("classroom.raid.teacher.hint");
    if (d === "teacher_ward") return t("classroom.raid.teacher.ward");
    if (d === "teacher_challenge") return t("classroom.raid.teacher.challenge");
    if (d.startsWith("combo:")) {
      const [, chain = "2", bonus = "0"] = d.split(":");
      return t("classroom.raid.log.combo", { who, chain, bonus });
    }
    switch (e.kind) {
      case "hit": return d === "boss_landed" ? t("classroom.raid.log.bossLand", { to: e.target ?? "" }) : d === "zone" ? t("classroom.raid.log.zoneHit", { who }) : t("classroom.raid.log.hit", { who });
      case "miss": return t("classroom.raid.log.miss", { who });
      case "heal": return t("classroom.raid.log.heal", { who, to: e.target ?? "" });
      case "shield": return d === "boss_repelled" ? t("classroom.raid.log.bossRepelled") : t("classroom.raid.log.shield", { who, to: e.target ?? "" });
      case "scout": return t("classroom.raid.log.scout", { who, to: e.target ?? "" });
      case "sage": return t("classroom.raid.log.sage", { who, to: e.target ?? "" });
      case "item": return t("classroom.raid.log.item", { who, item: t(`classroom.raid.item.${d || "potion"}`) });
      case "phase": return d === "zone_broken" ? t("classroom.raid.zoneBrokenLog") : t("classroom.raid.log.phase", { n: d });
      case "victory": return t("classroom.raid.log.victory");
      case "companion": return t("classroom.raid.log.companion", { who });
      case "study": return t("classroom.raid.log.study", { who });
      case "summon": return t("classroom.raid.log.summon", { who });
      default: return e.kind;
    }
  };

  const extras = <>
    {/* ---- team-only battle log ---- */}
    <section className="panel raid-log">
      <h3><Icon name="flag" />{t("classroom.raid.logH")}</h3>
      {s.log.length ? <ul>{s.log.slice().reverse().map((e, i) => <li key={i} className={`raid-log-${e.kind}`}>{lineOf(e)}{e.detail === "ai_companion" && <span className="tag">{t("classroom.raid.tag.ai")}</span>}</li>)}</ul>
        : <p className="muted">{t("classroom.raid.logEmpty")}</p>}
    </section>
    <RaidPanels courseId={s.raid.courseId} raidId={s.raid.id} tick={s.log.length}
      targets={{ bossName: s.raid.bossName, zones: (s.boss.zones ?? []).filter((z) => !z.broken).map((z) => ({ id: z.id, title: z.title })) }} />
  </>;
  const questionPanel=!s.rescue&&s.question&&<div className={`moment raid-q ${s.question.hard?'moment-creature':''}`} role="dialog" aria-label={battleMode==='card-battler'?'Ответ на разыгранную карту':'Вопрос боя'} aria-live="polite">
    <p className="moment-kind">{battleMode==='card-battler'?(s.question.action==='boss'?'Босс разыграл карту. Выберите ответ.':'Сыграйте карту с правильным ответом.'):(s.question.action==='boss'?t('classroom.raid.bossQ'):s.question.action==='support'?t('classroom.raid.supportQ',{to:s.question.target??''}):t('classroom.raid.attackQ'))}{s.question.challenge&&<span className="raid-hard">Испытание</span>}</p>
    <p className="moment-prompt"><small>{s.question.action==='boss'?'Испытание босса':'Карта испытания'}</small><b>{s.question.prompt}</b></p>
    <div className="moment-opts">{s.question.options.map((option,index)=>index===s.question!.hidden?<button key={index} className="opt raid-hidden" disabled>{t('classroom.raid.scouted')}</button>:<button type="button" key={index} className="opt" onClick={()=>void answer(index)}><small>Ответ {index+1}</small><b>{option}</b><small>{s.question!.action==='boss'?'Сыграть для контратаки':'Выбрать ответ'}</small></button>)}</div>
    {s.question.hintLessonId&&<p className="raid-hint"><a href={`#/play/${s.raid.courseId}/${s.question.hintLessonId}`}>{t('classroom.raid.hintCard')}</a></p>}
    {s.items.insight>0&&!s.question.hintLessonId&&<button type="button" className="link" onClick={()=>void act('item',{kind:'insight'})}>{t('classroom.raid.useInsight')}</button>}
  </div>;
  const cardField=ended?<p role="status">{s.boss.won?'Босс побеждён.':'Бой завершён.'}</p>:questionPanel|| (res?<p role="status">Посмотрите результат ниже и продолжайте.</p>:s.study?.open||studyRes?<p role="status">Выполните учебную атаку ниже, чтобы вернуться к картам.</p>:s.me.bossDue?<article className="boss-card-incoming"><h3>Карта босса</h3><p>Босс начал испытание. Найдите ответ для контратаки.</p><button type="button" onClick={()=>ask('attack')}>Показать карту босса</button></article>:<CardHand battlefield raidId={id} courseId={s.raid.courseId} hand={s.hand} team={s.team} basicAction={s.me.basicAction} activationWait={s.activationWait} onBasicAction={()=>ask('role')} onResolved={load} onEffect={showCardFx} disabled={s.me.stamina<=0||!!s.rescue}/>);
  return <fieldset disabled={busy} aria-busy={busy} data-deck={deckSide} data-battle-mode={battleMode} className={`raid raid-controls ${embedded ? "raid-embedded" : ""} ${immersive ? "immersive" : ""}`}>
    {immersive
      ? <header className="raid-topbar">
        <a className="raid-back" href="#/dashboard" aria-label="Назад к обучению"><Icon name="back" size={22} /></a>
        <div className="raid-topbar-title"><h1>{s.raid.title}</h1><span>{BOSS_BATTLE_MODES.find(mode=>mode.id===battleMode)?.label} · {s.raid.open ? t("classroom.raid.until", { d: until }) : t("classroom.raid.closed")}</span></div>
      </header>
      : <header className="pl-head">
        <div><p className="pl-eyebrow">{t("classroom.raid.eyebrow")}</p>{embedded ? <h2 className="pl-title">{s.raid.title}</h2> : <h1 className="pl-title">{s.raid.title}</h1>}</div>
        <p className="muted">{s.raid.open ? t("classroom.raid.until", { d: until }) : t("classroom.raid.closed")}</p>
      </header>}

    <section className="raid-shell">
      <section className={`raid-boss phase-${s.boss.phase} ${s.boss.won ? "won" : ""}`}>
        <div className="raid-stars" aria-hidden />
        <div className="raid-hud">
          <div><p className="raid-boss-name">{s.raid.bossName}</p><p className="raid-phase">{s.boss.won ? t("classroom.raid.defeated") : s.raid.challenge ? `Challenge · ${t(`classroom.raid.phase${s.boss.phase}`)}` : t(`classroom.raid.phase${s.boss.phase}`)}</p></div>
          <div className="raid-hud-meter"><div className="raid-hp" role="meter" aria-label={t("classroom.raid.hp")} aria-valuemin={0} aria-valuemax={s.boss.hpMax} aria-valuenow={s.boss.hp}>
            <div className="raid-hp-fill" style={{ width: `${pct}%` }} /><span className="raid-notch" style={{ left: "66.6%" }} /><span className="raid-notch" style={{ left: "33.3%" }} />
          </div><p className="raid-hp-txt">{t("classroom.raid.hpLeft", { hp: s.boss.hp, max: s.boss.hpMax })}</p></div>
        </div>
        {(s.boss.zones ?? []).length > 0 && <ul className="raid-zones" aria-label={t("classroom.raid.zonesH")}>
          {s.boss.zones!.map((z) => <li key={z.id} className={z.broken ? "broken" : ""}>
            <Icon name={z.broken ? "check" : "cross"} size={13} />
            <span>{z.title}</span>
            <span className="raid-zone-pips" aria-hidden>{Array.from({ length: z.hp }, (_, i) => <i key={i} className={i < z.hits ? "hit" : ""} />)}</span>
          </li>)}
        </ul>}
        {(res?.victory || studyRes?.victory) && <div className="moment-overlay"><Moment kind="victory" /></div>}
        <RaidArena creatureId={s.raid.creatureId} phase={s.boss.phase} won={s.boss.won} party={s.party.mates} companions={s.party.companions} effect={fx} teacherNote={teacherNote} watching={fx?.kind === "attack" || fx?.kind === "heavy" ? "boss" : "party"} teamHero={s.team.hero} onEditTeamHero={() => setMenu("hero")} mode={battleMode} tower={s.tower} onTowerAction={body=>void act('tower',body)} crawler={s.crawler} onMove={position=>void act('move',position)} movementDisabled={ended||!!s.question||!!s.rescue||!!res||!!s.study?.open||!!studyRes||!!s.me.bossDue} cardField={cardField}/>
      </section>

      <section className="raid-command-deck">
        <div className="raid-active"><span className="raid-active-role"><Icon name={ROLE_ICON[s.me.role]} size={22} /></span><strong>{t(`classroom.raid.role.${s.me.role}`)}</strong><span className="raid-hearts" aria-label={t("classroom.raid.staminaN", { n: s.me.stamina })}>{Array.from({ length: 3 }, (_, i) => <span key={i} className={`raid-heart ${i < s.me.stamina ? "full" : ""}`}><Icon name="heart" size={16} /></span>)}</span>{s.me.shield && <span className="raid-shield"><Icon name="shield" size={16} /></span>}<span className={`raid-ultimate ${(s.me.ultimateCharge ?? 0) >= 100 ? "ready" : ""}`} aria-label={t("classroom.raid.ultimate", { n: s.me.ultimateCharge ?? 0 })}>
            <Icon name="spark" size={15} />
            {(s.me.ultimateCharge ?? 0) >= 100 ? t("classroom.raid.ultimateReady") : t("classroom.raid.ultimate", { n: s.me.ultimateCharge ?? 0 })}
          </span><span className="raid-active-items"><span><Icon name="potion" size={15} />{s.items.potion}</span><span><Icon name="shield" size={15} />{s.items.shield}</span><span><Icon name="insight" size={15} />{s.items.insight}</span></span>{s.summons.length > 0 && <span className="raid-summons" title={t("classroom.cards.summons")}><Icon name="paw" size={15} />{s.summons.join(", ")}</span>}
          <button type="button" className="raid-deck-toggle" data-testid="raid-deck-toggle" aria-pressed={deckSide === "right"}
            title={deckSide === "bottom" ? t("classroom.raid.deckRight") : t("classroom.raid.deckBottom")}
            onClick={() => setDeckSide((v) => (v === "bottom" ? "right" : "bottom"))}>
            <Icon name="arrow" size={16} />
          </button></div>
        {s.rescue && <OwnerRescuePanel raidId={id} rescue={s.rescue} onResolved={load} onEffect={showCardFx} />}
        {battleMode!=='card-battler' && !s.rescue && s.question && <div className={`moment raid-q ${s.question.hard ? "moment-creature" : ""}`} role="dialog" aria-live="polite">
          <p className="moment-kind"><Icon name={s.question.action === "boss" ? "flame" : s.question.action === "attack" ? "swords" : s.question.action === "role" ? ACTION_ICON[s.me.basicAction] : ROLE_ICON[s.me.role]} size={16} />
            {s.question.action === "boss"
              ? t("classroom.raid.bossQ")
              : s.question.action === "attack"
                ? (s.question.zoneId && s.boss.zones?.find((z) => z.id === s.question!.zoneId)
                    ? t("classroom.raid.zoneQ", { topic: s.boss.zones.find((z) => z.id === s.question!.zoneId)!.title })
                    : t("classroom.raid.attackQ"))
            : s.question.action === "role" ? `Действие роли: ${t(`classroom.raid.role.${s.me.role}`)}` : t("classroom.raid.supportQ", { to: s.question.target ?? "" })}
            {s.question.challenge ? <span className="raid-hard">Испытание</span> : s.question.hard && s.question.action === "attack" && <span className="raid-hard">{t("classroom.raid.hard")}</span>}</p>
          <p className="moment-prompt"><b>{s.question.prompt}</b></p>
          <div className="moment-opts">{s.question.options.map((o, i) => i === s.question!.hidden
            ? <button key={i} className="opt raid-hidden" disabled aria-label={t("classroom.raid.scouted")}><Icon name="eye" size={14} /> {t("classroom.raid.scouted")}</button>
            : <button key={i} className="opt" onClick={() => answer(i)}>{o}</button>)}</div>
          {s.question.hintLessonId && <p className="raid-hint"><Icon name="book" size={16} /><a href={`#/play/${s.raid.courseId}/${s.question.hintLessonId}`}>{t("classroom.raid.hintCard")}</a></p>}
          {s.items.insight > 0 && !s.question.hintLessonId && <button className="link" onClick={() => act("item", { kind: "insight" })}>{t("classroom.raid.useInsight")}</button>}
        </div>}
        {!s.rescue && !s.question && !res && studyRes && <StudyResult out={studyRes} bossName={s.raid.bossName} onContinue={() => setStudyRes(null)} />}
        {!s.rescue && !s.question && !res && !studyRes && s.study?.open && <StudyStrike<State> raidId={id} study={s.study.open} onState={(n) => { setS(n); setMenu("root"); }}
          onAnswered={(out, next) => { setStudyRes(out); setS(next); setMenu("root"); if (out.correct) showFx("attack", null); }} />}
        {!s.rescue && res && !s.question && <div className={`moment raid-q ${res.correct ? "" : "raid-miss"}`} role="status">
          {res.victory ? <><p className="reward"><Icon name="crown" />{t("classroom.raid.victory")}</p>{res.rewards && <p className="raid-sub">{t("classroom.raid.rewards", { xp: res.rewards.xp, card: s.raid.bossName })}</p>}</> : res.action === "boss"
            ? <p className={res.correct ? "reward" : "raid-sub"}><Icon name={res.correct ? "shield" : "flame"} />{t(res.correct ? "classroom.raid.bossRepelled" : "classroom.raid.bossHit")}</p>
            : res.correct
            ? <><p className="reward"><Icon name="gem" />{t(res.action === "support" ? "classroom.battle.supported" : "classroom.raid.right")}</p>{res.zoneBroken && <p className="raid-sub"><Icon name="spark" size={14} />{t("classroom.raid.zoneBrokenLog")}</p>}</>
            : <><p className="raid-sub"><b>{t("classroom.raid.wrong")}</b> {res.shieldUsed ? t("classroom.raid.shieldSaved") : res.staminaLost ? t("classroom.raid.staminaLost") : ""}</p><p className="raid-sub">{t("classroom.raid.answerWas", { a: res.options[res.rightIndex] ?? "" })}</p>{res.lessonId && <p className="raid-hint"><Icon name="book" size={16} /><a href={`#/play/${s.raid.courseId}/${res.lessonId}`}>{t("classroom.raid.revisit")}</a></p>}</>}
          <GameButton variant="primary" icon="arrow" onClick={() => setRes(null)}>{t("classroom.player.moment.continue")}</GameButton>
        </div>}
        {battleMode!=='card-battler' && !s.rescue && !ended && !s.question && !res && s.me.bossDue && <div className="raid-boss-turn" role="status" data-testid="raid-boss-turn">
          <p><Icon name="flame" size={20} />{t("classroom.raid.bossQ")}</p>
          <GameButton variant="primary" icon="swords" onClick={() => ask("attack")}>{t("classroom.raid.faceBoss")}</GameButton>
        </div>}
        {!canFight&&!ended&&<p role="status">{battleMode==='roguelike'?'Пройдите все три этажа, чтобы встретиться с боссом башни.':'Исследуйте карту и подойдите к боссу, чтобы начать бой.'}</p>}
        {!s.rescue && !ended && !s.question && !res && !s.me.bossDue && !s.study?.open && !studyRes && canFight && <section className="raid-menu" aria-label={t("classroom.raid.commands")}>
          {menu === "root" && <div className="raid-cmds raid-cmds-v2">
            <button className="raid-cmd raid-cmd-main" disabled={s.me.stamina <= 0 || s.me.bossDue} onClick={() => (s.boss.zones ?? []).some((z) => !z.broken) ? setMenu("attack") : ask("attack")}>
              <span className="raid-cmd-ic"><Icon name="swords" /></span><span><b>{t("classroom.raid.cmd.attack")}</b><small>Ответьте на вопрос, чтобы атаковать босса</small></span></button>
            <button className="raid-cmd tone-support" disabled={s.me.stamina <= 0 || s.party.solo || !mates.length} onClick={() => setMenu("support")}>
              <span className="raid-cmd-ic"><Icon name={ROLE_ICON[s.me.role]} /></span><span><b>{t("classroom.raid.cmd.support")}</b><small>Помогите товарищу по команде</small></span></button>
            {battleMode!=='card-battler'&&<button className="raid-cmd tone-cards" onClick={() => setMenu("cards")}>
              <span className="raid-cmd-ic"><Icon name="cards" /></span><span><b>{t("classroom.raid.cmd.cards")} <span className="raid-count">×{s.hand.length}</span></b><small>Сыграйте карту</small></span></button>}
            <button className="raid-cmd tone-item" onClick={() => setMenu("item")}>
              <span className="raid-cmd-ic"><Icon name="gem" /></span><span><b>{t("classroom.raid.cmd.item")}</b><small>Зелье или щит</small></span></button>
            {s.study?.available && <button className="raid-cmd tone-study" disabled={!s.study.ready} onClick={() => { setRes(null); void act("study", {}); }} data-testid="raid-study">
              <span className="raid-cmd-ic"><Icon name="book" /></span><span><b>Учебная атака</b><small>{s.study.ready ? "Откройте, прочитайте и ответьте — нанесите дополнительный удар" : `Будет готова через ${s.study.inActions} действий`}</small></span></button>}
            <button className="raid-cmd tone-role" onClick={() => setMenu("role")}>
              <span className="raid-cmd-ic"><Icon name="star" /></span><span><b>{t("classroom.raid.cmd.role")}</b><small>{t(`classroom.raid.role.${s.me.role}`)}</small></span></button>
          </div>}
          {menu === "attack" && <div className="raid-cmds raid-zone-menu">
            <Hint text={t("classroom.raid.zonesHint")} />
            {(s.boss.zones ?? []).map((z) => <button
              key={z.id}
              className={`raid-cmd raid-zone ${z.broken ? "back" : ""}`}
              disabled={z.broken || s.me.stamina <= 0}
              onClick={() => ask("attack", undefined, z.id)}
              data-testid={`raid-zone-${z.id}`}
            >
              <Icon name={z.broken ? "check" : "cross"} />
              <span className="raid-zone-title">{z.title}</span>
              <span className="raid-zone-hits">{z.broken ? t("classroom.raid.zoneBroken") : t("classroom.raid.zoneHits", { hits: z.hits, hp: z.hp })}</span>
            </button>)}
            <button className="raid-cmd" disabled={s.me.stamina <= 0} onClick={() => ask("attack")}><Icon name="swords" />{t("classroom.raid.cmd.attack")} · {t("classroom.raid.plainHit")}</button>
            <button className="raid-cmd back" onClick={() => setMenu("root")}><Icon name="arrow" />{t("classroom.raid.back")}</button>
          </div>}
          {menu === "support" && <div className="raid-cmds"><Hint text={t(`classroom.raid.supportH.${s.me.role}`)} />{mates.map((m) => <button key={m.handle} className="raid-cmd" onClick={() => ask("support", m.handle)}><Icon name={ROLE_ICON[s.me.role]} />{m.name}</button>)}<button className="raid-cmd back" onClick={() => setMenu("root")}><Icon name="arrow" />{t("classroom.raid.back")}</button></div>}
          {menu === "item" && <div className="raid-cmds">{(["potion", "shield"] as const).map((k) => <button key={k} className="raid-cmd" disabled={!s.items[k]} onClick={() => act("item", { kind: k })}><Icon name={ITEM_ICON[k]} />{t(`classroom.raid.item.${k}`)} <span className="raid-count">×{s.items[k]}</span></button>)}<Hint text={t("classroom.raid.itemsHint", { n: s.items.insight })} /><button className="raid-cmd back" onClick={() => setMenu("root")}><Icon name="arrow" />{t("classroom.raid.back")}</button></div>}
          {menu === "role" && <div className="raid-cmds">
            {(["healer", "guardian", "scout", "sage"] as const).map((r) => <button key={r} className={`raid-cmd ${s.me.role === r ? "on" : ""}`} disabled={!s.me.canChangeRole && s.me.role !== r} onClick={() => act("role", { role: r })}><Icon name={ROLE_ICON[r]} />{t(`classroom.raid.role.${r}`)}</button>)}
            {/* role explanations as a plain visible block instead of a "?" per button */}
            <div className="raid-role-descs">
              {(["healer", "guardian", "scout", "sage"] as const).map((r) => <p key={r} aria-current={s.me.role === r || undefined}><b>{t(`classroom.raid.role.${r}`)}</b> {t(`classroom.raid.roleDesc.${r}`)}</p>)}
            </div>
            {!s.me.canChangeRole && <p className="muted" style={{ gridColumn: "1 / -1", margin: 0 }}>{t("classroom.raid.roleTomorrow")}</p>}
            <button className="raid-cmd back" onClick={() => setMenu("root")}><Icon name="arrow" />{t("classroom.raid.back")}</button>
          </div>}
          {menu === "cards" && <div className="raid-cmds raid-cards-menu">
            <CardHand raidId={id} courseId={s.raid.courseId} hand={s.hand} team={s.team} basicAction={s.me.basicAction} activationWait={s.activationWait} onBasicAction={() => ask("role")} onResolved={load} onEffect={showCardFx} disabled={s.me.stamina <= 0} />
            <button className="raid-cmd back" onClick={() => setMenu("root")}><Icon name="arrow" />{t("classroom.raid.back")}</button>
          </div>}
          {menu === "hero" && <TeamHeroEditor hero={s.team.hero} gearOptions={s.team.gearOptions} onSave={saveTeamHero} onClose={() => setMenu("root")} />}
          {s.me.stamina <= 0 && <p className="raid-cmd-h muted">{t("classroom.raid.restHint")}</p>}
        </section>}
        {immersive && err && <p className="err" role="alert">{err}</p>}
        {immersive && <details className="raid-extras" open={wideScreen&&battleMode!=='card-battler'&&battleMode!=='roguelike'&&battleMode!=='dungeon-crawler'}><summary><Icon name="flag" size={16} />Журнал, команда и чат</summary>{extras}</details>}
      </section>
    </section>
    {!immersive && err && <p className="err" role="alert">{err}</p>}
    {!immersive && extras}
  </fieldset>;
}

/** Home card: the class's open battle (if any) with the team's boss HP. */
export function RaidCard() {
  const { t } = useI18n();
  const [raids, setRaids] = useState<{ id: string; title: string; bossName: string; creatureId: string; open: boolean; won: boolean; hpLeft: number | null; hpMax: number | null; closesAt: number }[]>([]);
  useEffect(() => { get<{ raids: any[] }>("/me/raids").then((r) => setRaids(r.raids)).catch(() => {}); }, []);
  const live = raids.filter((r) => r.open || r.won);
  if (!live.length) return null;
  return <>{live.map((r) => <section key={r.id} className="panel home-card raid-card">
    <h3><Icon name="swords" />{t("classroom.raid.cardH")}</h3>
    <BossFigure creatureId={r.creatureId} size={112} defeated={r.won} />
    <p className="raid-card-title"><b>{r.title}</b></p>
    <p className="muted">{r.won ? t("classroom.raid.defeated") : t("classroom.raid.until", { d: new Date(r.closesAt).toLocaleDateString(undefined, { day: "numeric", month: "short" }) })}</p>
    {r.hpMax !== null && <div className="raid-hp small"><div className="raid-hp-fill" style={{ width: `${Math.round(((r.hpLeft ?? 0) / Math.max(1, r.hpMax)) * 100)}%` }} /></div>}
    <a href={`#/raid/${r.id}`}><GameButton variant="hero" icon="swords">{r.won ? t("classroom.raid.see") : t("classroom.raid.toBattle")}</GameButton></a>
    <a href={`#/raid/${r.id}/cards`} data-testid="raid-cards"><GameButton variant="hero" icon="cards">{t("classroom.raid.cmd.cards")}</GameButton></a>
  </section>)}</>;
}

/** Short entry to the course card hand. Hidden until the student has a raid. */
export function CardsLink({ menu = false }: { menu?: boolean }) {
  const { t } = useI18n();
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    get<{ raids: { id: string; open: boolean; won: boolean }[] }>("/me/raids")
      .then((r) => setId(r.raids.find((x) => x.open || x.won)?.id ?? null))
      .catch(() => setId(null));
  }, []);
  if (!id) return null;
  const href = `#/raid/${id}/cards`;
  if (menu) return <a role="menuitem" href={href} data-testid="nav-cards">{t("classroom.raid.cmd.cards")}</a>;
  return <a href={href} data-testid="open-card-game"><GameButton variant="hero" icon="cards">{t("classroom.raid.cmd.cards")}</GameButton></a>;
}
