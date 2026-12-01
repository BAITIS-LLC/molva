import { useEffect, useState } from "react";
import { useI18n } from "@saitory/i18n/react";
import { get, post } from "./api";
import { XPBar } from "./game";
import { Icon, type IconName } from "./icons";
import { HeroPortrait, type PortraitLook } from "./heroart";
import { TutorBox } from "./App";

type Gamify = { xp: number; level: number; into: number; toNext: number; due: number };
type RoomRef = { type: "boss" | "zone"; id: string };
type Room = {
  team: { name: string } | null;
  mates: { name: string; inLesson: boolean }[];
  companions: { id: string; name: string; tag: string }[];
  phrases: string[]; reactions: string[];
  messages: { id: string; mine: boolean; who: string | null; companionId?: string; tag?: string; phraseId: string; ref?: RoomRef; at: number }[];
};
/** Live targets for «@» references (ADR-SKINS §5): the boss's proper name and the
 *  party's unbroken weak points. Every member resolves them in their own skin. */
export type ChatTargets = { bossName: string; zones: { id: string; title: string }[] };
const REACTION_ICON: Record<string, IconName> = { clap: "heart", star: "star", strong: "bolt" };

export function RaidPanels({ courseId, raidId, tick, targets }: { courseId: string; raidId: string; tick: number; targets?: ChatTargets }) {
  const { t } = useI18n();
  const [tab, setTab] = useState<"inv" | "squad" | "chat">("inv");
  const [g, setG] = useState<Gamify | null>(null);
  const [pets, setPets] = useState<any[]>([]);
  const [look, setLook] = useState<PortraitLook | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [note, setNote] = useState("");
  const [reported, setReported] = useState<Set<string>>(new Set());
  const [ref, setRef] = useState<RoomRef | null>(null); // the «@» target, cleared after sending
  const loadRoom = () => get<Room>(`/me/room?courseId=${encodeURIComponent(courseId)}&lessonId=${encodeURIComponent(raidId)}`).then(setRoom).catch((e) => setNote((e as Error).message));
  useEffect(() => {
    get<Gamify>("/gamify").then(setG).catch(() => {});
    get<{ hero: { look: PortraitLook } | null }>("/me/hero").then((r) => setLook(r.hero?.look ?? null)).catch(() => {});
    get<{ pets: any[] }>("/me/pets").then((r) => setPets(r.pets.filter((p) => p.courseId === courseId))).catch(() => {});
    loadRoom(); post("/me/room/beat", { courseId, lessonId: raidId }).catch(() => {});
    const id = setInterval(() => { loadRoom(); get<Gamify>("/gamify").then(setG).catch(() => {}); post("/me/room/beat", { courseId, lessonId: raidId }).catch(() => {}); }, 60_000);
    return () => clearInterval(id);
  }, [courseId, raidId]);
  useEffect(() => { if (tick) { get<Gamify>("/gamify").then(setG).catch(() => {}); loadRoom(); } }, [tick]);
  const say = async (phraseId: string) => {
    try {
      await post("/me/room/chat", { courseId, lessonId: raidId, phraseId, ...(ref ? { ref } : {}) });
      setNote(""); setRef(null); loadRoom();
    }
    catch (e) { const c = (e as Error).message; setNote(c === "QUIET_HOURS" ? t("classroom.chat.quiet") : c === "RATE_LIMITED" ? t("classroom.chat.rate") : c); }
  };
  const report = async (id: string) => {
    try { await post(`/me/room/chat/${id}/report`, { courseId, lessonId: raidId }); setReported((old) => new Set([...old, id])); } catch { /* best effort */ }
  };
  const compName = (id?: string) => room?.companions.find((c) => c.id === id)?.name ?? "";
  const line = (pid: string) => REACTION_ICON[pid] ? <Icon name={REACTION_ICON[pid]!} size={18} label={pid} /> : t(`classroom.chat.p.${pid}`);
  // A ref renders in the reader's own skin: the boss through the lexicon term, a
  // weak point by its (neutral) lesson topic. The hover title is the neutral name.
  const refChip = (r: RoomRef) => {
    if (r.type === "boss") return <span className="tag" title={targets?.bossName}>{t("classroom.chat.ref.boss")}</span>;
    const z = targets?.zones.find((x) => x.id === r.id);
    return z ? <span className="tag" title={z.title}>{z.title}</span> : null;
  };
  const refTargets: { key: string; ref: RoomRef; label: string }[] = [
    ...(targets ? [{ key: "boss", ref: { type: "boss" as const, id: "boss" }, label: t("classroom.chat.ref.boss") }] : []),
    ...(targets?.zones ?? []).map((z) => ({ key: z.id, ref: { type: "zone" as const, id: z.id }, label: z.title })),
  ];

  return <div className="raid-support">
    <div className="panels">
      <div className="panel-tabs" role="tablist">{(["inv", "squad", "chat"] as const).map((k) => <button key={k} role="tab" aria-selected={tab === k} className={`ghost ${tab === k ? "sel" : ""}`} onClick={() => setTab(k)}>{t(k === "inv" ? "classroom.panel.hero" : k === "squad" ? "classroom.panel.squad" : "classroom.panel.chat")}</button>)}</div>
      <section className={`panel ${tab === "inv" ? "on" : ""}`}>
        <h3><Icon name="gem" />{t("classroom.panel.hero")}</h3>
        {look && <div className="inv-hero"><HeroPortrait look={look} size={56} label={t("classroom.squad.you")} /></div>}
        {g && <><XPBar level={g.level} xp={g.into} target={g.toNext} /><p className="inv-row"><Icon name="book" size={18} />{t("classroom.inv.cards", { n: g.due })}</p></>}
        {pets.length ? pets.slice(0, 4).map((p) => <p key={p.id} className="inv-row"><Icon name="paw" size={18} />{p.name}<span className="muted">· {t(`classroom.pets.stage.${p.stage}`)}{p.resting ? ` · ${t("classroom.pets.resting")}` : ""}</span></p>) : <p className="muted">{t("classroom.inv.noPet")}</p>}
      </section>
      <section className={`panel ${tab === "squad" ? "on" : ""}`}>
        <h3><Icon name="compass" />{t("classroom.panel.squad")}</h3>
        {room?.team ? <p className="sq-team"><Icon name="flag" size={16} />{room.team.name}</p> : <p className="muted">{t("classroom.squad.noTeam")}</p>}
        {room?.mates.map((x, i) => <div key={i} className={`sq-mate ${x.inLesson ? "on" : ""}`}><span className="sq-ava">{x.name.slice(0, 1)}</span><span className="sq-name">{x.name}</span><span className="sq-state">{x.inLesson ? t("classroom.squad.inLesson") : t("classroom.squad.notIn")}</span></div>)}
        {room?.companions.map((c) => <div key={c.id} className="sq-mate ai"><span className="sq-ava"><Icon name="star" size={16} /></span><span className="sq-name">{c.name}</span><span className="tag">{t("classroom.chat.tag.ai")}</span></div>)}
      </section>
      <section className={`panel ${tab === "chat" ? "on" : ""}`}>
        <h3><Icon name="chat" />{t("classroom.panel.chat")}</h3>
        {!room?.team ? <p className="muted">{t("classroom.squad.noTeam")}</p> : <>
          <div className="chat-log">{room.messages.length === 0 && <p className="muted">{t("classroom.chat.empty")}</p>}{room.messages.map((x) => <p key={x.id} className={`bubble ${x.mine ? "mine" : ""} ${x.companionId ? "ai" : ""}`}><b>{x.companionId ? compName(x.companionId) : x.mine ? t("classroom.squad.you") : x.who}</b>{x.tag && <span className="tag">{t("classroom.chat.tag.ai")}</span>}{line(x.phraseId)}{x.ref && refChip(x.ref)}{!x.mine && !x.companionId && (reported.has(x.id) ? <span className="muted"> · {t("classroom.chat.reported")}</span> : <button className="link" onClick={() => report(x.id)}>{t("classroom.chat.report")}</button>)}</p>)}</div>
          {ref && <p className="muted" role="status">{t("classroom.chat.refAttached")}: {refChip(ref)} <button className="link" onClick={() => setRef(null)}>{t("classroom.chat.refClear")}</button></p>}
          <div className="chips">{refTargets.length > 0 && <span className="chips-refs" role="group" aria-label={t("classroom.chat.pickRef")}>{refTargets.map((x) => <button key={x.key} className={`chip icon ${ref?.id === x.ref.id && ref?.type === x.ref.type ? "sel" : ""}`} aria-label={`${t("classroom.chat.pickRef")}: ${x.label}`} title={x.label} onClick={() => setRef((old) => old?.id === x.ref.id && old?.type === x.ref.type ? null : x.ref)}><Icon name="at" size={16} /></button>)}</span>}{room.phrases.map((p) => <button key={p} className="chip" onClick={() => say(p)}>{t(`classroom.chat.p.${p}`)}</button>)}{room.reactions.map((p) => <button key={p} className="chip icon" aria-label={p} onClick={() => say(p)}><Icon name={REACTION_ICON[p] ?? "star"} size={18} /></button>)}</div>
        </>}
        {note && <p className="muted" role="alert">{note}</p>}
      </section>
    </div>
    <details className="card pl-tutor raid-tutor"><summary><Icon name="bolt" size={18} />{t("classroom.player.askTutor")}</summary><TutorBox courseId={courseId} a11y={false} /></details>
  </div>;
}
