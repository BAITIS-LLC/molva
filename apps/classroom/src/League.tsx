/**
 * The league's sections (server: league.ts).
 *
 *  - OpportunityBoard — practice projects and internships, or jobs: filters, a card
 *    for each, the full text and the application form in a panel, "my applications".
 *  - Showcase — members' projects; the author submits, a moderator publishes.
 *  - PartnerPortal — the partners' own entrance: sign-in or registration, the
 *    organisation's application, then the cabinet (postings and applications).
 *  - LeagueModeration — a moderator's queue (organisations, projects) and a teacher's
 *    (their learners' applications and projects).
 *
 * What the server refuses is said in words (leagueText "e.*"), and what a person
 * cannot do is said before they try: too young, already applied, own posting.
 */
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { get, post, setToken } from "./api";
import { IS_DEMO } from "./apiContext";
import { BRAND } from "./brand";
import { BuildRejected, league, type Application, type BuildFinding, type GameBuildInfo, type GameEngine, type JoinRequest, type LeagueMe, type Opportunity, type OpportunityDraft, type OpportunityKind, type Partner, type Project, type ProjectStage } from "./leagueApi";
import { DISCIPLINES, useLeagueText, type LeagueKey } from "./leagueText";
import { CommunityModeration, SocialButtons } from "./LeagueCommunity";
import { EventsModeration } from "./LeagueEvents";
import { LudogramsToReview } from "./Journal";
import { SiteContentHeader, SiteEditorial } from "./siteContent";

type Me = { user: { id: string; displayName: string } } | null;
type Texts = ReturnType<typeof useLeagueText>;
const FORMATS = ["remote", "onsite", "hybrid"] as const;

export function useLeagueMe(signedIn: boolean): [LeagueMe | null, () => void] {
  const [me, setMe] = useState<LeagueMe | null>(null);
  const load = useCallback(() => { if (signedIn) league.me().then(setMe).catch(() => setMe(null)); else setMe(null); }, [signedIn]);
  useEffect(load, [load]);
  return [me, load];
}

/** A dialog over the page: Escape and the veil close it; focus starts inside, stays inside, and returns. */
export function Panel({ title, onClose, children, testId }: { title: string; onClose: () => void; children: ReactNode; testId?: string }) {
  const { L } = useLeagueText();
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  // the caller's onClose is a new function on every render; the dialog must not take focus again each time
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { close.current(); return; }
      if (e.key !== "Tab" || !ref.current) return;
      const stops = [...ref.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])")];
      const first = stops[0], last = stops[stops.length - 1];
      if (!first || !last) return;
      const at = document.activeElement;
      if (e.shiftKey && (at === first || at === ref.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
    };
    addEventListener("keydown", onKey);
    return () => { removeEventListener("keydown", onKey); before?.focus?.(); };
  }, []);
  return <div className="lg-veil" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="lg-panel" role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} ref={ref} data-testid={testId}>
      <div className="lg-panel-head">
        <h2 id={id}>{title}</h2>
        <button type="button" className="ghost" onClick={onClose}>{L("c.close")}</button>
      </div>
      {children}
    </div>
  </div>;
}

const kindKey = (k: OpportunityKind) => `k.${k}` as LeagueKey;
const disciplineKey = (d: string) => (`d.${(DISCIPLINES as readonly string[]).includes(d) ? d : "other"}`) as LeagueKey;

/** The facts of an opportunity in one line: format, age, length, places, pay, deadline. */
function facts(o: Opportunity, { L, date }: Texts): string {
  return [
    L(`f.${o.format}` as LeagueKey) + (o.city ? `, ${o.city}` : ""),
    L("board.from", { n: o.minAge }),
    o.durationWeeks ? L("board.weeks", { n: o.durationWeeks }) : "",
    o.slots ? L("board.slots", { n: o.slots }) : "",
    o.paid ? (o.pay ? `${L("board.paid")}: ${o.pay}` : L("board.paid")) : o.kind === "job" ? "" : L("board.unpaid"),
    o.deadline ? L("board.until", { d: date(o.deadline) }) : "",
  ].filter(Boolean).join(" · ");
}

function ApplicationStatus({ a }: { a: Pick<Application, "status" | "adult"> }) {
  const { L } = useLeagueText();
  if (a.adult === "waiting") return <span className="badge amber">{L("st.waiting")}</span>;
  if (a.adult === "declined") return <span className="badge red">{L("st.teacherDeclined")}</span>;
  return <span className={`badge ${a.status === "accepted" ? "green" : a.status === "declined" ? "red" : a.status === "shortlisted" ? "amber" : ""}`}>{L(`st.${a.status}` as LeagueKey)}</span>;
}

// ---------------------------------------------------------------- opportunities
export function OpportunityBoard({ mode, me }: { mode: "practice" | "jobs"; me: Me }) {
  const T = useLeagueText(); const { L, E } = T;
  const [who] = useLeagueMe(!!me);
  const [tab, setTab] = useState<"open" | "mine">("open");
  const [kind, setKind] = useState(""); const [discipline, setDiscipline] = useState(""); const [format, setFormat] = useState(""); const [q, setQ] = useState("");
  const [list, setList] = useState<Opportunity[] | null>(null);
  const [mine, setMine] = useState<Application[] | null>(null);
  const [open, setOpen] = useState<Opportunity | null>(null);
  const [err, setErr] = useState("");

  const load = useCallback(() => {
    const kinds = mode === "jobs" ? "job" : kind || "practice,internship";
    league.opportunities({ kind: kinds, discipline, format, q }).then((r) => { setList(r.opportunities); setErr(""); }).catch((e) => setErr(E(e)));
  }, [mode, kind, discipline, format, q]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(load, q ? 220 : 0); return () => clearTimeout(t); }, [load, q]);
  useEffect(() => {
    if (tab !== "mine") return;
    league.myApplications().then((r) => setMine(r.applications.filter((a) => (a.opportunity?.kind === "job") === (mode === "jobs")))).catch((e) => setErr(E(e)));
  }, [tab, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div className="lg" data-testid={`league-${mode}`}>
    <div className="lg-head">
      <SiteContentHeader pageId={mode === "jobs" ? "jobs" : "practice"} title={L(mode === "jobs" ? "board.jobs.h" : "board.practice.h")} intro={L(mode === "jobs" ? "board.jobs.p" : "board.practice.p")} />
      <div className="tabs" style={{ margin: 0 }}>
        <button type="button" className={tab === "open" ? "on" : ""} onClick={() => setTab("open")}>{L("board.all")}</button>
        <button type="button" className={tab === "mine" ? "on" : ""} onClick={() => setTab("mine")} data-testid="league-mine">{L("board.mine")}</button>
      </div>
    </div>
    <SiteEditorial pageId={mode === "jobs" ? "jobs" : "practice"} />
    {err && <p className="err" role="alert">{err}</p>}

    {tab === "open" && <>
      <div className="lg-filters">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={L("board.search")} aria-label={L("board.search")} />
        {mode === "practice" && <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label={L("o.kind")}>
          <option value="">{L("k.practice")} + {L("k.internship")}</option><option value="practice">{L("k.practice")}</option><option value="internship">{L("k.internship")}</option>
        </select>}
        <select value={discipline} onChange={(e) => setDiscipline(e.target.value)} aria-label={L("o.discipline")}>
          <option value="">{L("d.any")}</option>{DISCIPLINES.map((d) => <option key={d} value={d}>{L(`d.${d}` as LeagueKey)}</option>)}
        </select>
        <select value={format} onChange={(e) => setFormat(e.target.value)} aria-label={L("o.format")}>
          <option value="">{L("f.any")}</option>{FORMATS.map((f) => <option key={f} value={f}>{L(`f.${f}` as LeagueKey)}</option>)}
        </select>
      </div>
      {list === null ? <p className="muted" role="status">{L("c.loading")}</p> : list.length === 0 ? <p className="lg-none">{L("board.empty")}</p> : <div className="lg-grid">
        {list.map((o) => <article key={o.id} className={`lg-card kind-${o.kind}`} data-testid="league-opportunity">
          <div className="lg-tags">
            <span className="badge">{L(kindKey(o.kind))}</span><span className="badge">{L(disciplineKey(o.discipline))}</span>
            {o.applied && <ApplicationStatus a={{ status: o.applied as Application["status"], adult: "not_needed" }} />}
          </div>
          <h3>{o.title}</h3>
          <p className="lg-org">{o.partner?.name}</p>
          <p>{o.summary}</p>
          <p className="lg-meta">{facts(o, T)}</p>
          <div className="lg-actions"><button type="button" className="ghost" onClick={() => setOpen(o)}>{L("board.open")}</button></div>
        </article>)}
      </div>}
    </>}

    {tab === "mine" && (mine === null ? <p className="muted" role="status">{L("c.loading")}</p> : mine.length === 0 ? <p className="lg-none">{L("mine.empty")}</p> : <ul className="lg-list" data-testid="league-my-applications">
      {mine.map((a) => <li key={a.id}>
        <span>
          <b>{a.opportunity?.title ?? "—"}</b>
          <small>{typeof a.opportunity?.partner === "string" ? a.opportunity.partner : ""} · {T.date(a.createdAt)}</small>
          {a.reply && <span className="lg-text" style={{ marginTop: 6 }}><small>{L("mine.reply")}:</small> {a.reply}</span>}
        </span>
        <ApplicationStatus a={a} />
      </li>)}
    </ul>)}

    {open && <OpportunityPanel o={open} who={who} onClose={() => setOpen(null)} onApplied={() => { load(); }} />}
  </div>;
}

function OpportunityPanel({ o, who, onClose, onApplied }: { o: Opportunity; who: LeagueMe | null; onClose: () => void; onApplied: () => void }) {
  const T = useLeagueText(); const { L, E } = T;
  const [note, setNote] = useState(""); const [portfolio, setPortfolio] = useState("");
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [sent, setSent] = useState<Application | null>(null);
  const send = async () => {
    setBusy(true); setErr("");
    try { const r = await league.apply(o.id, { note, ...(portfolio.trim() ? { portfolioUrl: portfolio.trim() } : {}) }); setSent(r.application); onApplied(); }
    catch (e) { setErr(E(e)); } finally { setBusy(false); }
  };
  return <Panel title={o.title} onClose={onClose} testId="league-opportunity-panel">
    <div className="lg-tags"><span className="badge">{L(kindKey(o.kind))}</span><span className="badge">{L(disciplineKey(o.discipline))}</span></div>
    <p className="lg-meta">{facts(o, T)}</p>
    <p className="lg-text">{o.summary}</p>
    <div className="lg-block"><b>{L("board.tasks")}</b><span className="lg-text">{o.tasks}</span></div>
    {o.requirements && <div className="lg-block"><b>{L("board.reqs")}</b><span className="lg-text">{o.requirements}</span></div>}
    {o.partner && <div className="lg-block"><b>{L("board.about")}</b>
      <span><strong>{o.partner.name}</strong>{o.partner.city ? ` · ${o.partner.city}` : ""}</span>
      <span className="lg-text">{o.partner.about}</span>
      {o.partner.site && <a href={o.partner.site} target="_blank" rel="noopener noreferrer">{L("board.site")} ↗</a>}
    </div>}

    {sent ? <p className="lg-note" role="status">{L("apply.sent")} — <ApplicationStatus a={sent} /></p>
      : o.applied ? <p className="lg-note">{L("apply.sent")} — <ApplicationStatus a={{ status: o.applied as Application["status"], adult: "not_needed" }} /></p>
      : o.tooYoung ? <p className="lg-note">{L("apply.tooYoung", { n: o.minAge })}</p>
      : !o.canApply ? <p className="lg-note">{L("apply.own")}</p>
      : <form className="lg-form" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <h3 style={{ gridColumn: "1 / -1", margin: 0 }}>{L("apply.h")}</h3>
        {who?.minor && <p className="lg-note">{L("apply.minor")}</p>}
        <label className="wide">{L("apply.note")}<textarea rows={4} maxLength={800} value={note} onChange={(e) => setNote(e.target.value)} data-testid="league-apply-note" /></label>
        <label className="wide">{L("apply.portfolio")}<input type="url" inputMode="url" value={portfolio} onChange={(e) => setPortfolio(e.target.value)} placeholder="https://" /></label>
        {err && <p className="err" role="alert">{err}</p>}
        <div className="lg-actions"><button type="submit" disabled={busy || !note.trim()} data-testid="league-apply-send">{L("apply.send")}</button></div>
      </form>}
  </Panel>;
}

// ---------------------------------------------------------------------- showcase
export { ProjectCover } from "./ProjectCover";
import { ProjectCover } from "./ProjectCover";

const projectBadge = (s: Project["status"]) => (s === "published" ? "green" : s === "pending" ? "amber" : s === "rejected" ? "red" : "");

type ShowTab = "all" | "mine" | "wishlist" | "joins";
const STAGES: readonly ProjectStage[] = ["looking", "in_progress", "done"];
const stageKey = (s: ProjectStage) => `show.stage.${s}` as LeagueKey;

export function Showcase({ me }: { me: Me }) {
  const { L, E } = useLeagueText();
  const [who] = useLeagueMe(!!me);
  const [tab, setTab] = useState<ShowTab>("all");
  const [f, setF] = useState({ discipline: "", stage: "", needs: "", games: "" });
  const [list, setList] = useState<Project[] | null>(null);
  const [joins, setJoins] = useState<JoinRequest[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [demo, setDemo] = useState<Project | null>(null);
  const [joining, setJoining] = useState<Project | null>(null);
  const [inbox, setInbox] = useState<Project | null>(null);
  const [err, setErr] = useState(""); const [note, setNote] = useState("");
  const load = useCallback(() => {
    if (tab === "joins") { league.myJoins().then((r) => { setJoins(r.joins); setErr(""); }).catch((e) => setErr(E(e))); return; }
    const req = tab === "mine" ? league.myProjects() : tab === "wishlist" ? league.wishlist()
      : league.showcase({ discipline: f.discipline || undefined, stage: f.stage || undefined, needs: f.needs || undefined, games: f.games || undefined });
    req.then((r) => { setList(r.projects); setErr(""); }).catch((e) => setErr(E(e)));
  }, [tab, f]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setList(null); setJoins(null); load(); }, [load]);
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); load(); } catch (e) { setErr(E(e)); } };
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const tabBtn = (t: ShowTab, label: string, testId?: string) =>
    <button type="button" className={tab === t ? "on" : ""} onClick={() => setTab(t)} data-testid={testId}>{label}</button>;

  return <div className="lg" data-testid="league-showcase">
    <div className="lg-head">
      <SiteContentHeader pageId="showcase" title={L("show.h")} intro={L("show.p")} />
      <div className="lg-actions">
        <div className="tabs" style={{ margin: 0 }}>
          {tabBtn("all", L("show.all"))}
          {me && tabBtn("mine", L("show.mine"), "showcase-mine")}
          {me && tabBtn("wishlist", L("show.wishlist"), "showcase-wishlist")}
          {me && tabBtn("joins", L("show.joinsMine"), "showcase-joins")}
        </div>
        {me && <button type="button" onClick={() => { setNote(""); setAdding(true); }} data-testid="showcase-add">{L("show.add")}</button>}
      </div>
    </div>
    <SiteEditorial pageId="showcase" />
    {note && <p className="lg-note" role="status">{note}</p>}
    {err && <p className="err" role="alert">{err}</p>}
    {tab === "all" && <div className="lg-filters" data-testid="showcase-filters">
      <select value={f.discipline} onChange={set("discipline")} aria-label={L("o.discipline")}>
        <option value="">{L("d.any")}</option>{DISCIPLINES.map((d) => <option key={d} value={d}>{L(`d.${d}` as LeagueKey)}</option>)}
      </select>
      <select value={f.stage} onChange={set("stage")} aria-label={L("show.stageLabel")}>
        <option value="">{L("show.stageAny")}</option>{STAGES.map((s) => <option key={s} value={s}>{L(stageKey(s))}</option>)}
      </select>
      <select value={f.needs} onChange={set("needs")} aria-label={L("show.needs")}>
        <option value="">{L("show.needsAny")}</option>{DISCIPLINES.map((d) => <option key={d} value={d}>{L(`d.${d}` as LeagueKey)}</option>)}
      </select>
      <label className="lg-check"><input type="checkbox" checked={f.games === "1"} onChange={(e) => setF({ ...f, games: e.target.checked ? "1" : "" })} /> {L("show.gamesOnly")}</label>
    </div>}

    {tab === "joins" ? (joins === null ? <p className="muted" role="status">{L("c.loading")}</p>
      : joins.length === 0 ? <p className="lg-none">{L("show.joinsEmpty")}</p>
      : <div className="lg-list">{joins.map((j) => <div key={j.id} className="lg-block" data-testid="my-join">
          <strong>{j.projectTitle}</strong>
          <small>{L(disciplineKey(j.discipline))} · <span className={`badge ${j.status === "accepted" ? "green" : j.status === "declined" ? "red" : "amber"}`}>{L(j.waitingForTeacher ? "show.js.waiting" : (`show.js.${j.status}` as LeagueKey))}</span></small>
          <span className="lg-text">{j.message}</span>
          {j.reply && <p className="lg-note">{j.reply}</p>}
        </div>)}</div>)
    : list === null ? <p className="muted" role="status">{L("c.loading")}</p>
    : list.length === 0 ? <p className="lg-none">{L(tab === "wishlist" ? "show.wishEmpty" : "show.empty")}</p>
    : <div className="lg-grid">
      {list.map((p) => <article key={p.id} className={`lg-card lg-project${p.featured ? " featured" : ""}`} data-testid="showcase-project">
        <ProjectCover seed={p.id} discipline={p.discipline} />
        <div className="lg-tags">
          <span className="badge">{L(disciplineKey(p.discipline))}</span>
          <span className={`badge ${p.stage === "looking" ? "green" : ""}`} data-testid="project-stage">{L(stageKey(p.stage))}</span>
          <span className="badge">{p.year}</span>
          {p.featured && <span className="badge amber">★ {L("show.featured")}</span>}
          {tab === "mine" && <span className={`badge ${projectBadge(p.status)}`}>{L(`ps.${p.status}` as LeagueKey)}</span>}
        </div>
        <h3>{p.title}</h3>
        <p className="lg-org">{p.author.name}{p.team ? ` · ${L("show.team")}: ${p.team}` : ""}</p>
        <p className="lg-text">{p.summary}</p>
        {p.stage === "looking" && p.roles.length > 0 && <p className="lg-roles" data-testid="project-roles"><b>{L("show.needs")}:</b> {p.roles.map((r) => L(disciplineKey(r))).join(", ")}</p>}
        {p.members.length > 0 && <p className="lg-org"><b>{L("show.members")}:</b> {p.members.join(", ")}</p>}
        {p.wishes !== undefined && p.isGame && <p className="muted" data-testid="project-wishes">{L("show.wishes", { n: p.wishes })}</p>}
        {tab === "mine" && p.note && <p className="lg-note">{p.note}</p>}
        {tab === "mine" && p.isGame && p.status === "pending" && <BuildBox project={p} onChanged={load} />}
        <div className="lg-actions">
          {(p.demoUrl || p.build) && (p.status === "published" || tab === "mine") && <button type="button" onClick={() => setDemo(p)} data-testid="project-play">▶ {L("show.play")}</button>}
          {me && p.isGame && p.status === "published" && !p.author.mine &&
            <button type="button" className={p.wished ? "" : "ghost"} aria-pressed={p.wished} onClick={() => void act(() => league.wish(p.id, !p.wished))} data-testid="project-wish">{p.wished ? `♥ ${L("show.wished")}` : `♡ ${L("show.wish")}`}</button>}
          {me && p.stage === "looking" && p.status === "published" && !p.author.mine &&
            <button type="button" className="ghost" onClick={() => { setNote(""); setJoining(p); }} data-testid="project-join">{L("show.join")}</button>}
          {p.link && <a href={p.link} target="_blank" rel="noopener noreferrer">{L("show.open")} ↗</a>}
          {who?.moderator && tab === "all" && !p.author.mine && <button type="button" className="ghost" onClick={() => void act(() => league.featureProject(p.id, !p.featured))}>{L(p.featured ? "m.unfeature" : "m.feature")}</button>}
          {tab === "mine" && p.status === "published" && <>
            <select value={p.stage} aria-label={L("show.stageLabel")} onChange={(e) => void act(() => league.updateProject(p.id, { stage: e.target.value as ProjectStage }))}>
              {STAGES.map((s) => <option key={s} value={s}>{L(stageKey(s))}</option>)}
            </select>
            {p.stage === "looking" && <button type="button" className="ghost" onClick={() => setInbox(p)} data-testid="project-inbox">{L("show.joinsH")}</button>}
          </>}
          {tab === "mine" && (p.status === "published" || p.status === "pending") && <button type="button" className="ghost" onClick={() => void act(() => league.withdrawProject(p.id))}>{L("show.withdraw")}</button>}
        </div>
      </article>)}
    </div>}
    {adding && <ProjectForm minor={!!who?.minor} onClose={() => setAdding(false)} onSent={(n) => { setAdding(false); setNote(n ?? L("show.sent")); setTab("mine"); load(); }} />}
    {demo && <DemoPlayer project={demo} onClose={() => setDemo(null)} />}
    {joining && <JoinForm project={joining} minor={!!who?.minor} onClose={() => setJoining(null)} onSent={() => { setNote(L(who?.minor ? "show.joinSentMinor" : "show.joinSent")); setJoining(null); }} />}
    {inbox && <JoinInbox project={inbox} onClose={() => { setInbox(null); load(); }} />}
  </div>;
}

/**
 * A game's web demo. The frame is sandboxed without same-origin rights: the game runs,
 * but cannot read this site's storage, cookies or session, nor navigate the page.
 */
export function DemoPlayer({ project, onClose }: { project: Project; onClose: () => void }) {
  const { L, E } = useLeagueText();
  // a build uploaded to the league plays from its signed address; otherwise the author's own link
  const [src, setSrc] = useState<string | null>(project.build ? null : project.demoUrl);
  const [err, setErr] = useState("");
  useEffect(() => { if (project.build) league.buildUrl(project.id).then(setSrc).catch((e) => setErr(E(e))); }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Panel title={L("show.demoH", { title: project.title })} onClose={onClose} testId="demo-player">
    {err ? <p className="err" role="alert">{err}</p> : <div className="lg-demo">
      {src ? <iframe src={src} title={L("show.demoH", { title: project.title })} data-testid="demo-frame"
        sandbox="allow-scripts allow-pointer-lock" allow="fullscreen; gamepad; autoplay" allowFullScreen referrerPolicy="no-referrer" loading="lazy" />
        : <p className="muted" role="status" style={{ color: "#fff", padding: 16 }}>{L("c.loading")}</p>}
    </div>}
    <p className="muted">{L("show.demoNote")}{project.build ? " Прогресс в игре не сохраняется между запусками." : ""}{project.link ? <> <a href={project.link} target="_blank" rel="noopener noreferrer">{L("show.open")} ↗</a></> : null}</p>
  </Panel>;
}

const ENGINES: Record<GameEngine, string> = { unity: "Unity WebGL", godot: "Godot", construct: "Construct", defold: "Defold", html5: "HTML5" };
const megabytes = (n: number) => n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} КБ` : `${(n / 1048576).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} МБ`;
/** An upload error in words: the check's own findings, or a size the server refused. */
function buildError(e: unknown, E: (e: unknown) => string): { text: string; findings: BuildFinding[] } {
  if (e instanceof BuildRejected) return { text: "Сборку не приняли:", findings: e.errors };
  if ((e as { code?: string })?.code === "TOO_LARGE") return { text: "Файл слишком большой: ZIP до 80 МБ, HTML до 16 МБ.", findings: [] };
  return { text: E(e), findings: [] };
}
const Findings = ({ list, kind }: { list: BuildFinding[]; kind: "err" | "warn" }) => list.length === 0 ? null
  : <ul className={kind === "err" ? "err lg-findings" : "lg-findings"} data-testid={kind === "err" ? "build-errors" : "build-warnings"}>
    {list.map((f, i) => <li key={i}>{f.text}{f.file ? <> <code>{f.file}</code></> : null}</li>)}</ul>;

/** Upload, replace or remove the web build of a game while it waits for moderation. */
function BuildBox({ project, onChanged }: { project: Project; onChanged: () => void }) {
  const { E } = useLeagueText();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState<{ text: string; findings: BuildFinding[] } | null>(null);
  const b: GameBuildInfo | null = project.build;
  const upload = async (file: File) => {
    setBusy(true); setFail(null);
    try { await league.uploadBuild(project.id, file); onChanged(); } catch (e) { setFail(buildError(e, E)); } finally { setBusy(false); if (input.current) input.current.value = ""; }
  };
  return <div className="lg-build" data-testid="build-box">
    <strong>Сборка игры</strong>
    {b ? <span className="lg-org">{b.name} · {ENGINES[b.engine]} · {b.bytes ? megabytes(b.bytes) : ""}</span>
      : <span className="muted">Загрузите веб-сборку (ZIP с index.html или один HTML-файл), чтобы в игру можно было сыграть прямо в витрине.</span>}
    {b?.warnings && <Findings list={b.warnings} kind="warn" />}
    {fail && <><p className="err" role="alert" style={{ margin: 0 }}>{b && fail.findings.length ? "Новую сборку не приняли, в витрине остаётся прежняя:" : fail.text}</p><Findings list={fail.findings} kind="err" /></>}
    <input ref={input} type="file" accept=".zip,.html,.htm" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} data-testid="build-file" />
    <div className="lg-actions">
      <button type="button" className={b ? "ghost" : ""} disabled={busy} onClick={() => input.current?.click()}>{busy ? "Загружаем и проверяем…" : b ? "Заменить сборку" : "Загрузить сборку"}</button>
      {b && !busy && <button type="button" className="ghost" onClick={() => void league.removeBuild(project.id).then(onChanged, (e) => setFail(buildError(e, E)))}>Убрать</button>}
    </div>
  </div>;
}

function JoinForm({ project, minor, onClose, onSent }: { project: Project; minor: boolean; onClose: () => void; onSent: () => void }) {
  const { L, E } = useLeagueText();
  const [discipline, setDiscipline] = useState(project.roles[0] ?? "");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const send = async () => {
    setBusy(true); setErr("");
    try { await league.joinProject(project.id, { discipline, message }); onSent(); } catch (e) { setErr(E(e)); } finally { setBusy(false); }
  };
  return <Panel title={L("show.joinH", { title: project.title })} onClose={onClose} testId="join-form">
    {minor && <p className="lg-note">{L("show.joinMinor")}</p>}
    <form className="lg-form" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <label>{L("show.joinRole")}<select value={discipline} onChange={(e) => setDiscipline(e.target.value)}>
        {project.roles.map((r) => <option key={r} value={r}>{L(disciplineKey(r))}</option>)}</select></label>
      <label className="wide">{L("show.joinMsg")}<textarea rows={4} maxLength={600} value={message} onChange={(e) => setMessage(e.target.value)} data-testid="join-message" /></label>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="lg-actions"><button type="submit" disabled={busy || !message.trim() || !discipline} data-testid="join-send">{L("show.joinSend")}</button><button type="button" className="ghost" onClick={onClose}>{L("c.cancel")}</button></div>
    </form>
  </Panel>;
}

function JoinInbox({ project, onClose }: { project: Project; onClose: () => void }) {
  const { L, E } = useLeagueText();
  const [joins, setJoins] = useState<JoinRequest[] | null>(null);
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [err, setErr] = useState("");
  const load = useCallback(() => { league.projectJoins(project.id).then((r) => setJoins(r.joins)).catch((e) => setErr(E(e))); }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  const decide = async (j: JoinRequest, accept: boolean) => { setErr(""); try { await league.decideJoin(j.id, accept, replies[j.id] ?? ""); load(); } catch (e) { setErr(E(e)); } };
  return <Panel title={`${L("show.joinsH")}: ${project.title}`} onClose={onClose} testId="join-inbox">
    {err && <p className="err" role="alert">{err}</p>}
    {joins === null ? <p className="muted" role="status">{L("c.loading")}</p> : joins.length === 0 ? <p className="lg-none">{L("show.joinsNone")}</p>
      : joins.map((j) => <div key={j.id} className="lg-block" data-testid="join-request">
        <strong>{j.name} · {L(disciplineKey(j.discipline))}</strong>
        <span className="lg-text">{j.message}</span>
        {j.status === "sent" ? <div className="lg-actions">
          <input value={replies[j.id] ?? ""} onChange={(e) => setReplies({ ...replies, [j.id]: e.target.value })} placeholder={L("show.replyPh")} aria-label={L("show.replyPh")} style={{ margin: 0, flex: "1 1 200px" }} />
          <button type="button" onClick={() => void decide(j, true)} data-testid="join-accept">{L("show.accept")}</button>
          <button type="button" className="ghost" onClick={() => void decide(j, false)}>{L("show.decline")}</button>
        </div> : <small className={`badge ${j.status === "accepted" ? "green" : "red"}`}>{L(`show.js.${j.status}` as LeagueKey)}</small>}
      </div>)}
  </Panel>;
}

function ProjectForm({ minor, onClose, onSent }: { minor: boolean; onClose: () => void; onSent: (note?: string) => void }) {
  const { L, E } = useLeagueText();
  const [f, setF] = useState({ title: "", summary: "", discipline: "game-design", link: "", team: "", stage: "done" as ProjectStage, demoUrl: "" });
  const [roles, setRoles] = useState<string[]>([]);
  const [isGame, setIsGame] = useState(false);
  const [build, setBuild] = useState<File | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const send = async () => {
    setBusy(true); setErr("");
    try {
      const { project } = await league.submitProject({ title: f.title, summary: f.summary, discipline: f.discipline, stage: f.stage, isGame,
        ...(f.stage !== "done" ? { roles } : {}),
        ...(f.link.trim() ? { link: f.link.trim() } : {}), ...(f.team.trim() ? { team: f.team.trim() } : {}),
        ...(isGame && f.demoUrl.trim() ? { demoUrl: f.demoUrl.trim() } : {}) });
      // the project is sent either way; a build that fails its check can be uploaded again from «Мои»
      if (isGame && build) { try { await league.uploadBuild(project.id, build); } catch (e) { onSent(`Проект отправлен, но сборку не приняли. ${buildError(e, E).text} ${e instanceof BuildRejected ? e.errors.map((x) => x.text).join(" ") : ""} Загрузите её заново в разделе «Мои».`); return; } }
      onSent();
    } catch (e) { setErr(E(e)); } finally { setBusy(false); }
  };
  return <Panel title={L("show.add")} onClose={onClose} testId="showcase-form">
    {minor && <p className="lg-note">{L("show.minor")}</p>}
    <form className="lg-form" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <label>{L("show.title")}<input value={f.title} maxLength={100} onChange={set("title")} data-testid="showcase-title" /></label>
      <label>{L("o.discipline")}<select value={f.discipline} onChange={set("discipline")}>{DISCIPLINES.map((d) => <option key={d} value={d}>{L(`d.${d}` as LeagueKey)}</option>)}</select></label>
      <label className="wide">{L("show.summary")}<textarea rows={4} maxLength={800} value={f.summary} onChange={set("summary")} data-testid="showcase-summary" /></label>
      <label>{L("show.stageLabel")}<select value={f.stage} onChange={set("stage")} data-testid="showcase-stage">{STAGES.map((s) => <option key={s} value={s}>{L(stageKey(s))}</option>)}</select></label>
      {f.stage !== "done" && <fieldset className="wide lg-roles-pick"><legend>{L("show.rolesLabel")}</legend>
        {DISCIPLINES.map((d) => <label key={d} className="lg-check"><input type="checkbox" checked={roles.includes(d)}
          onChange={(e) => setRoles(e.target.checked ? [...roles, d] : roles.filter((x) => x !== d))} /> {L(`d.${d}` as LeagueKey)}</label>)}
      </fieldset>}
      <label className="lg-check wide"><input type="checkbox" checked={isGame} onChange={(e) => setIsGame(e.target.checked)} data-testid="showcase-isgame" /> {L("show.isGame")}</label>
      {isGame && <label>Сборка игры: ZIP или HTML, необязательно<input type="file" accept=".zip,.html,.htm" onChange={(e) => setBuild(e.target.files?.[0] ?? null)} data-testid="showcase-build" />
        <small className="muted">Веб-сборка с index.html: HTML5, Unity WebGL, Godot без потоков, Construct, Defold. ZIP до 80 МБ.</small></label>}
      {isGame && !build && <label>{L("show.demo")}<input type="url" inputMode="url" value={f.demoUrl} onChange={set("demoUrl")} placeholder={L("show.demoPh")} data-testid="showcase-demo" /></label>}
      <label>{L("show.link")}<input type="url" inputMode="url" value={f.link} onChange={set("link")} placeholder="https://" /></label>
      <label>{L("show.team")}<input value={f.team} maxLength={200} onChange={set("team")} placeholder={L("show.teamPh")} /></label>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="lg-actions"><button type="submit" disabled={busy || !f.title.trim() || !f.summary.trim() || (f.stage === "looking" && roles.length === 0)} data-testid="showcase-send">{L("show.send")}</button><button type="button" className="ghost" onClick={onClose}>{L("c.cancel")}</button></div>
    </form>
  </Panel>;
}

// ---------------------------------------------------------------- partner portal
export function PartnerPortal({ me, onLogin }: { me: Me; onLogin: (m: any) => void }) {
  const { L } = useLeagueText();
  const [who, reload] = useLeagueMe(!!me);
  const hero = <div className="lg-partner-hero">
    <SiteContentHeader pageId="partners" title={L("p.h")} intro={L("p.lead")} />
    <ul><li>{L("p.b1")}</li><li>{L("p.b2")}</li><li>{L("p.b3")}</li></ul>
  </div>;
  if (!me) return <div className="lg lg-two" data-testid="partner-portal">{hero}<SiteEditorial pageId="partners" /><PartnerSignIn onLogin={onLogin} /></div>;
  if (!who) return <p className="muted" role="status">{L("c.loading")}</p>;
  if (who.minor) return <div className="lg" data-testid="partner-portal">{hero}<SiteEditorial pageId="partners" /><p className="lg-note">{L("p.minor")}</p></div>;
  if (!who.partner || who.partner.status === "rejected") return <div className="lg lg-two" data-testid="partner-portal">{hero}<SiteEditorial pageId="partners" /><OrgForm prev={who.partner} onSent={reload} /></div>;
  return <PartnerCabinet partner={who.partner} onChanged={reload} />;
}

/** The partners' own entrance: an adult account, made here or signed into here. */
function PartnerSignIn({ onLogin }: { onLogin: (m: any) => void }) {
  const { L } = useLeagueText();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [f, setF] = useState({ email: "", password: "", displayName: "", birthYear: "" });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const submit = async () => {
    setBusy(true); setErr("");
    const region = BRAND.defaultRegion;
    try {
      if (mode === "register") {
        try { await post("/auth/register", { region, email: f.email, password: f.password, displayName: f.displayName, birthYear: f.birthYear ? Number(f.birthYear) : null, roles: [] }); }
        catch (e) { setErr(L("p.regFail", { code: (e as Error).message })); return; }
      }
      const r = await post<{ token: string }>("/auth/login", { region, email: f.email, password: f.password });
      setToken(r.token);
      onLogin(await get("/me"));
    } catch { setErr(L("p.bad")); } finally { setBusy(false); }
  };
  if (IS_DEMO) return <div className="lg-panel"><p>{L("demo.p")}</p><a href="#/login">{L("demo.h")} →</a></div>;
  return <form className="lg-panel" onSubmit={(e) => { e.preventDefault(); void submit(); }} data-testid="partner-signin">
    <h2>{L(mode === "login" ? "p.login" : "p.register")}</h2>
    <div className="tabs" style={{ margin: 0 }}>
      <button type="button" className={mode === "login" ? "on" : ""} onClick={() => setMode("login")}>{L("p.have")}</button>
      <button type="button" className={mode === "register" ? "on" : ""} onClick={() => setMode("register")} data-testid="partner-register-tab">{L("p.new")}</button>
    </div>
    <div className="lg-form">
      <label className="wide">{L("p.email")}<input type="email" autoComplete="username" value={f.email} onChange={set("email")} data-testid="partner-email" /></label>
      {mode === "register" && <>
        <label>{L("p.contact")}<input autoComplete="name" value={f.displayName} onChange={set("displayName")} data-testid="partner-name" /></label>
        <label>{L("p.birthYear")}<input inputMode="numeric" value={f.birthYear} onChange={set("birthYear")} data-testid="partner-birth" /></label>
      </>}
      <label className="wide">{L("p.password")}<input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} value={f.password} onChange={set("password")} data-testid="partner-password" /></label>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="lg-actions"><button type="submit" disabled={busy || !f.email || !f.password} data-testid="partner-submit">{L(mode === "login" ? "p.signin" : "p.create")}</button></div>
    </div>
    <SocialButtons after="#/partners" />
  </form>;
}

function OrgForm({ prev, onSent }: { prev: Partner | null; onSent: () => void }) {
  const { L, E } = useLeagueText();
  const [f, setF] = useState({ name: prev?.name ?? "", about: prev?.about ?? "", site: prev?.site ?? "", city: prev?.city ?? "" });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const send = async () => {
    setBusy(true); setErr("");
    try { await league.applyPartner({ name: f.name, about: f.about, ...(f.site.trim() ? { site: f.site.trim() } : {}), city: f.city }); onSent(); }
    catch (e) { setErr(E(e)); } finally { setBusy(false); }
  };
  return <form className="lg-panel" onSubmit={(e) => { e.preventDefault(); void send(); }} data-testid="partner-org-form">
    <h2>{L("p.orgH")}</h2>
    {prev?.status === "rejected" && <p className="lg-note">{L("p.rejected", { note: prev.note || "—" })}</p>}
    <div className="lg-form">
      <label className="wide">{L("p.orgName")}<input value={f.name} maxLength={80} onChange={set("name")} data-testid="org-name" /></label>
      <label className="wide">{L("p.orgAbout")}<textarea rows={4} maxLength={600} value={f.about} onChange={set("about")} data-testid="org-about" /></label>
      <label>{L("p.orgSite")}<input type="url" inputMode="url" value={f.site} onChange={set("site")} placeholder="https://" /></label>
      <label>{L("p.orgCity")}<input value={f.city} maxLength={60} onChange={set("city")} /></label>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="lg-actions"><button type="submit" disabled={busy || !f.name.trim() || !f.about.trim()} data-testid="org-send">{L("p.orgSend")}</button></div>
    </div>
  </form>;
}

function PartnerCabinet({ partner, onChanged }: { partner: Partner; onChanged: () => void }) {
  const T = useLeagueText(); const { L, E } = T;
  const [list, setList] = useState<Opportunity[] | null>(null);
  const [editing, setEditing] = useState<Opportunity | "new" | null>(null);
  const [inbox, setInbox] = useState<Opportunity | null>(null);
  const [profile, setProfile] = useState(false);
  const [err, setErr] = useState("");
  const load = useCallback(() => { league.myOpportunities().then((r) => { setList(r.opportunities); }).catch((e) => setErr(E(e))); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  const status = async (o: Opportunity, s: "open" | "closed") => { setErr(""); try { await league.setStatus(o.id, s); load(); } catch (e) { setErr(E(e)); } };
  const approved = partner.status === "approved";
  return <div className="lg" data-testid="partner-cabinet">
    <div className="lg-head">
      <div><h1>{L("p.cab")}</h1><p>{partner.name}{partner.city ? ` · ${partner.city}` : ""} <span className={`badge ${approved ? "green" : "amber"}`}>{L(approved ? "p.approved" : "p.inReview")}</span></p></div>
      <div className="lg-actions">
        <button type="button" className="ghost" onClick={() => setProfile(true)} data-testid="partner-profile">{L("p.profileEdit")}</button>
        <button type="button" onClick={() => setEditing("new")} data-testid="partner-new">{L("p.newOpp")}</button>
      </div>
    </div>
    {!approved && <p className="lg-note" data-testid="partner-pending">{L("p.pending")}</p>}
    {err && <p className="err" role="alert">{err}</p>}
    <h2 style={{ margin: 0 }}>{L("p.mine")}</h2>
    {list === null ? <p className="muted" role="status">{L("c.loading")}</p> : list.length === 0 ? <p className="lg-none">{L("p.none")}</p> : <ul className="lg-list">
      {list.map((o) => <li key={o.id} data-testid="partner-opportunity">
        <span>
          <b>{o.title}</b>
          <small>{L(kindKey(o.kind))} · {facts(o, T)}</small>
        </span>
        <span className="lg-actions">
          <span className={`badge ${o.status === "open" ? "green" : o.status === "draft" ? "amber" : ""}`}>{L(`os.${o.status}` as LeagueKey)}</span>
          <button type="button" className="ghost" onClick={() => setInbox(o)} data-testid="partner-inbox">{L("p.apps", { n: o.applications ?? 0 })}{o.fresh ? ` · ${L("p.fresh", { n: o.fresh })}` : ""}</button>
          <button type="button" className="ghost" onClick={() => setEditing(o)}>{L("p.edit")}</button>
          {o.status === "open"
            ? <button type="button" className="ghost" onClick={() => void status(o, "closed")}>{L("p.close")}</button>
            : <button type="button" disabled={!approved} title={approved ? undefined : L("e.PARTNER_NOT_APPROVED")} onClick={() => void status(o, "open")} data-testid="partner-publish">{L("p.publish")}</button>}
        </span>
      </li>)}
    </ul>}
    {editing && <OpportunityEditor o={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); onChanged(); }} />}
    {inbox && <Inbox o={inbox} onClose={() => { setInbox(null); load(); }} />}
    {profile && <ProfileEditor partner={partner} onClose={() => setProfile(false)} onSaved={() => { setProfile(false); onChanged(); }} />}
  </div>;
}

/** What members read under "About the studio". The name is what the league checked, so it stays. */
function ProfileEditor({ partner, onClose, onSaved }: { partner: Partner; onClose: () => void; onSaved: () => void }) {
  const { L, E } = useLeagueText();
  const [f, setF] = useState({ about: partner.about, site: partner.site ?? "", city: partner.city });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    setBusy(true); setErr("");
    try { await league.updatePartner({ about: f.about, site: f.site.trim(), city: f.city }); onSaved(); }
    catch (e) { setErr(E(e)); } finally { setBusy(false); }
  };
  return <Panel title={L("p.profile")} onClose={onClose} testId="partner-profile-panel">
    <p><strong>{partner.name}</strong> — <span className="muted">{L("p.nameFixed")}</span></p>
    <form className="lg-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <label className="wide">{L("p.orgAbout")}<textarea rows={4} maxLength={600} value={f.about} onChange={set("about")} /></label>
      <label>{L("p.orgSite")}<input type="url" inputMode="url" value={f.site} onChange={set("site")} placeholder="https://" /></label>
      <label>{L("p.orgCity")}<input value={f.city} maxLength={60} onChange={set("city")} /></label>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="lg-actions"><button type="submit" disabled={busy || !f.about.trim()}>{L("p.profileSave")}</button><button type="button" className="ghost" onClick={onClose}>{L("c.cancel")}</button></div>
    </form>
  </Panel>;
}

function OpportunityEditor({ o, onClose, onSaved }: { o: Opportunity | null; onClose: () => void; onSaved: () => void }) {
  const { L, E } = useLeagueText();
  const [f, setF] = useState({
    kind: o?.kind ?? "practice", title: o?.title ?? "", summary: o?.summary ?? "", tasks: o?.tasks ?? "", requirements: o?.requirements ?? "",
    discipline: o?.discipline ?? "game-design", format: o?.format ?? "remote", city: o?.city ?? "", minAge: String(o?.minAge ?? 14),
    durationWeeks: o?.durationWeeks ? String(o.durationWeeks) : "", slots: o?.slots ? String(o.slots) : "",
    deadline: o?.deadline ? new Date(o.deadline).toISOString().slice(0, 10) : "", paid: o?.paid ?? false, pay: o?.pay ?? "",
  });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const job = f.kind === "job";
  const save = async () => {
    setBusy(true); setErr("");
    const body: OpportunityDraft = {
      kind: f.kind as OpportunityKind, title: f.title, summary: f.summary, tasks: f.tasks, requirements: f.requirements,
      discipline: f.discipline, format: f.format as Opportunity["format"], city: f.city, minAge: (job ? 18 : Number(f.minAge)) as 14 | 16 | 18,
      durationWeeks: f.durationWeeks ? Number(f.durationWeeks) : null, slots: f.slots ? Number(f.slots) : null,
      deadline: f.deadline || null, paid: f.paid, pay: f.paid ? f.pay : "",
    };
    try { if (o) await league.updateOpportunity(o.id, body); else await league.createOpportunity(body); onSaved(); }
    catch (e) { setErr(E(e)); } finally { setBusy(false); }
  };
  return <Panel title={o ? o.title : L("p.newOpp")} onClose={onClose} testId="opportunity-editor">
    <p className="lg-note">{L("o.noContacts")}</p>
    <form className="lg-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <label className="third">{L("o.kind")}<select value={f.kind} onChange={set("kind")} data-testid="opp-kind">
        <option value="practice">{L("k.practice")}</option><option value="internship">{L("k.internship")}</option><option value="job">{L("k.job")}</option></select></label>
      <label className="third">{L("o.discipline")}<select value={f.discipline} onChange={set("discipline")}>{DISCIPLINES.map((d) => <option key={d} value={d}>{L(`d.${d}` as LeagueKey)}</option>)}</select></label>
      <label className="third">{L("o.minAge")}<select value={job ? "18" : f.minAge} disabled={job} onChange={set("minAge")}><option value="14">14+</option><option value="16">16+</option><option value="18">18+</option></select>{job && <small>{L("o.jobAge")}</small>}</label>
      <label className="wide">{L("o.title")}<input value={f.title} maxLength={100} onChange={set("title")} data-testid="opp-title" /></label>
      <label className="wide">{L("o.summary")}<textarea rows={2} maxLength={400} value={f.summary} onChange={set("summary")} data-testid="opp-summary" /></label>
      <label className="wide">{L("o.tasks")}<textarea rows={4} maxLength={1200} value={f.tasks} onChange={set("tasks")} data-testid="opp-tasks" /></label>
      <label className="wide">{L("o.reqs")}<textarea rows={3} maxLength={800} value={f.requirements} onChange={set("requirements")} /></label>
      <label className="third">{L("o.format")}<select value={f.format} onChange={set("format")}>{FORMATS.map((x) => <option key={x} value={x}>{L(`f.${x}` as LeagueKey)}</option>)}</select></label>
      <label className="third">{L("o.city")}<input value={f.city} maxLength={60} onChange={set("city")} /></label>
      <label className="third">{L("o.deadline")}<input type="date" value={f.deadline} onChange={set("deadline")} /></label>
      <label className="third">{L("o.weeks")}<input inputMode="numeric" value={f.durationWeeks} onChange={set("durationWeeks")} /></label>
      <label className="third">{L("o.slots")}<input inputMode="numeric" value={f.slots} onChange={set("slots")} /></label>
      <div className="third lg-pay">
        <label className="lg-check"><input type="checkbox" checked={f.paid} onChange={(e) => setF({ ...f, paid: e.target.checked })} /> {L("o.paid")}</label>
        <input value={f.pay} maxLength={80} disabled={!f.paid} onChange={set("pay")} placeholder={L("o.pay")} aria-label={L("o.pay")} />
      </div>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="lg-actions"><button type="submit" disabled={busy} data-testid="opp-save">{L("o.save")}</button><button type="button" className="ghost" onClick={onClose}>{L("c.cancel")}</button></div>
    </form>
  </Panel>;
}

function Inbox({ o, onClose }: { o: Opportunity; onClose: () => void }) {
  const T = useLeagueText(); const { L, E } = T;
  const [list, setList] = useState<Application[] | null>(null);
  const [reply, setReply] = useState<Record<string, string>>({});
  const [err, setErr] = useState<Record<string, string>>({});
  const load = useCallback(() => { league.inbox(o.id).then((r) => setList(r.applications)).catch(() => setList([])); }, [o.id]);
  useEffect(load, [load]);
  const decide = async (a: Application, status: "shortlisted" | "accepted" | "declined") => {
    setErr({ ...err, [a.id]: "" });
    try { await league.decide(a.id, status, reply[a.id] ?? a.reply ?? ""); load(); } catch (e) { setErr({ ...err, [a.id]: E(e) }); }
  };
  return <Panel title={`${L("p.inbox")}: ${o.title}`} onClose={onClose} testId="partner-inbox-panel">
    {list === null ? <p className="muted" role="status">{L("c.loading")}</p> : list.length === 0 ? <p className="lg-none">{L("in.empty")}</p> : list.map((a) => <div key={a.id} className="lg-block" data-testid="inbox-application">
      <div className="lg-actions" style={{ justifyContent: "space-between" }}>
        <strong>{a.applicant?.name}{a.applicant?.age ? `, ${a.applicant.age}` : ""}</strong>
        <ApplicationStatus a={a} />
      </div>
      {a.applicant?.minor && <small className="lg-minor">{L("in.minor")}</small>}
      <span className="lg-text">{a.note}</span>
      {a.portfolioUrl && <a href={a.portfolioUrl} target="_blank" rel="noopener noreferrer">{L("in.portfolio")} ↗</a>}
      <label style={{ display: "grid", gap: 2, marginTop: 6 }}><b>{L("in.reply")}</b>
        <textarea rows={2} maxLength={600} value={reply[a.id] ?? a.reply ?? ""} onChange={(e) => setReply({ ...reply, [a.id]: e.target.value })} /></label>
      {err[a.id] && <p className="err" role="alert">{err[a.id]}</p>}
      <div className="lg-actions">
        <button type="button" className="ghost" onClick={() => void decide(a, "shortlisted")}>{L("in.short")}</button>
        <button type="button" onClick={() => void decide(a, "accepted")} data-testid="inbox-accept">{L("in.accept")}</button>
        <button type="button" className="ghost" onClick={() => void decide(a, "declined")}>{L("in.decline")}</button>
      </div>
    </div>)}
  </Panel>;
}

// -------------------------------------------------------------------- moderation
export function LeagueModeration({ me }: { me: Me }) {
  const T = useLeagueText(); const { L, E } = T;
  const [who] = useLeagueMe(!!me);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [apps, setApps] = useState<Application[]>([]);
  const [joinsToConfirm, setJoinsToConfirm] = useState<JoinRequest[]>([]);
  const [demo, setDemo] = useState<Project | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [err, setErr] = useState("");
  const load = useCallback(() => {
    if (!who) return;
    if (who.moderator) league.pendingPartners().then((r) => setPartners(r.partners)).catch((e) => setErr(E(e)));
    if (who.moderator || who.teacher) league.pendingProjects().then((r) => setProjects(r.projects)).catch((e) => setErr(E(e)));
    if (who.teacher) league.toConfirm().then((r) => setApps(r.applications)).catch((e) => setErr(E(e)));
    if (who.teacher) league.joinsToConfirm().then((r) => setJoinsToConfirm(r.joins)).catch((e) => setErr(E(e)));
  }, [who]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  const act = async (f: () => Promise<unknown>) => { setErr(""); try { await f(); load(); } catch (e) { setErr(E(e)); } };
  const noteField = (id: string) => <input value={notes[id] ?? ""} onChange={(e) => setNotes({ ...notes, [id]: e.target.value })} placeholder={L("m.note")} aria-label={L("m.note")} style={{ margin: 0, flex: "1 1 220px" }} />;

  if (!who) return <p className="muted" role="status">{L("c.loading")}</p>;
  if (!who.moderator && !who.teacher) return <p className="err">403</p>;
  return <div className="lg" data-testid="league-moderation">
    <div className="lg-head"><div><h1>{L("m.h")}</h1></div></div>
    {err && <p className="err" role="alert">{err}</p>}

    {who.teacher && <section className="lg">
      <h2 style={{ margin: 0 }}>{L("m.confirm")}</h2>
      <p className="muted" style={{ margin: 0 }}>{L("m.confirmLead")}</p>
      {apps.length === 0 ? <p className="lg-none">{L("m.none")}</p> : apps.map((a) => <div key={a.id} className="lg-block" data-testid="confirm-application">
        <strong>{a.learner} → {a.opportunity?.title}</strong>
        <small>{typeof a.opportunity?.partner === "object" ? a.opportunity.partner.name : ""}{a.opportunity ? ` · ${L(kindKey(a.opportunity.kind))}` : ""}</small>
        <span className="lg-text">{a.note}</span>
        <div className="lg-actions">
          <button type="button" onClick={() => void act(() => league.confirm(a.id, true))} data-testid="confirm-yes">{L("m.confirmYes")}</button>
          <button type="button" className="ghost" onClick={() => void act(() => league.confirm(a.id, false))}>{L("m.confirmNo")}</button>
        </div>
      </div>)}
    </section>}

    <LudogramsToReview />

    {who.teacher && joinsToConfirm.length > 0 && <section className="lg">
      <h2 style={{ margin: 0 }}>{L("show.toConfirmH")}</h2>
      {joinsToConfirm.map((j) => <div key={j.id} className="lg-block" data-testid="confirm-join">
        <strong>{j.name} → {j.projectTitle}</strong>
        <small>{L(disciplineKey(j.discipline))}</small>
        <span className="lg-text">{j.message}</span>
        <div className="lg-actions">
          <button type="button" onClick={() => void act(() => league.confirmJoin(j.id, true))}>{L("show.confirm")}</button>
          <button type="button" className="ghost" onClick={() => void act(() => league.confirmJoin(j.id, false))}>{L("show.reject")}</button>
        </div>
      </div>)}
    </section>}

    {who.moderator && <section className="lg">
      <h2 style={{ margin: 0 }}>{L("m.partners")}</h2>
      {partners.length === 0 ? <p className="lg-none">{L("m.none")}</p> : partners.map((p) => <div key={p.id} className="lg-block" data-testid="pending-partner">
        <strong>{p.name}{p.city ? ` · ${p.city}` : ""}</strong>
        <small>{p.owner}</small>
        <span className="lg-text">{p.about}</span>
        {p.site && <a href={p.site} target="_blank" rel="noopener noreferrer">{p.site} ↗</a>}
        <div className="lg-actions">
          <button type="button" onClick={() => void act(() => league.decidePartner(p.id, true))} data-testid="partner-approve">{L("m.approve")}</button>
          {noteField(p.id)}
          <button type="button" className="ghost" onClick={() => void act(() => league.decidePartner(p.id, false, notes[p.id] ?? ""))}>{L("m.reject")}</button>
        </div>
      </div>)}
    </section>}

    <section className="lg">
      <h2 style={{ margin: 0 }}>{L("m.projects")}</h2>
      {projects.length === 0 ? <p className="lg-none">{L("m.none")}</p> : projects.map((p) => <div key={p.id} className="lg-block" data-testid="pending-project">
        <strong>{p.title}</strong>
        <small>{p.author.name} · {L(disciplineKey(p.discipline))}{p.team ? ` · ${p.team}` : ""}</small>
        <span className="lg-text">{p.summary}</span>
        {p.link && <a href={p.link} target="_blank" rel="noopener noreferrer">{p.link} ↗</a>}
        {p.build && <span className="lg-org">Сборка: {p.build.name} · {ENGINES[p.build.engine]}{p.build.bytes ? ` · ${megabytes(p.build.bytes)}` : ""}</span>}
        {p.build?.warnings && <Findings list={p.build.warnings} kind="warn" />}
        {!p.build && p.demoUrl && <span className="lg-org">Демо по ссылке: {p.demoUrl}</span>}
        <div className="lg-actions">
          {(p.build || p.demoUrl) && <button type="button" className="ghost" onClick={() => setDemo(p)} data-testid="pending-play">▶ Проверить игру</button>}
          <button type="button" onClick={() => void act(() => league.decideProject(p.id, true))} data-testid="project-approve">{L("m.approve")}</button>
          {noteField(p.id)}
          <button type="button" className="ghost" onClick={() => void act(() => league.decideProject(p.id, false, notes[p.id] ?? ""))}>{L("m.reject")}</button>
        </div>
      </div>)}
    </section>
    {demo && <DemoPlayer project={demo} onClose={() => setDemo(null)} />}
    <EventsModeration who={who} />
    <CommunityModeration who={who} />
  </div>;
}
