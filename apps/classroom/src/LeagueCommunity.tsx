/**
 * The league's people, its help for projects, and sign-in with another service
 * (server: league-community.ts, social-auth.ts).
 *
 *  - LeaguePeople — ambassadors, specialists, experts, sponsors. Anyone may read it;
 *    an adult member may apply to be listed as a specialist or an expert.
 *  - LeagueHelp — development tools, consultations, publishing, producing, grants:
 *    the league's materials, the member's requests and their answers, and, for a
 *    moderator, a specialist or an expert, the queue of requests.
 *  - CommunityModeration — the queues these two sections add to league moderation.
 *  - SocialButtons / SocialReturn — "sign in with VK ID / Yandex ID / Mail.ru / OnlyGames".
 */
import { useCallback, useEffect, useState } from "react";
import { get, setToken } from "./api";
import { IS_DEMO } from "./apiContext";
import { rememberAfterLogin, takeAfterLogin } from "./afterLogin";
import { BRAND } from "./brand";
import { Panel, useLeagueMe } from "./League";
import {
  HELP_CATEGORIES, league, PERSON_KINDS, social,
  type HelpCategory, type HelpRequest, type HelpResource, type LeagueMe, type Person, type PersonKind, type SocialProvider,
} from "./leagueApi";
import { DISCIPLINES, useLeagueText, type LeagueKey } from "./leagueText";
import { SiteContentHeader, SiteEditorial, SiteLeadership } from "./siteContent";

type Me = { user: { id: string; displayName: string } } | null;
/** What follows "?" in the hash route; empty where there is no address bar (tests, server rendering). */
const hashQuery = () => new URLSearchParams(typeof location === "undefined" ? "" : location.hash.split("?")[1] ?? "");
const disciplineKey = (d: string) => (`d.${(DISCIPLINES as readonly string[]).includes(d) ? d : "other"}`) as LeagueKey;
const cardBadge = (s: Person["status"]) => (s === "published" ? "green" : s === "pending" ? "amber" : s === "rejected" ? "red" : "");
const cardStatus = (s: NonNullable<Person["status"]>) => (s === "hidden" ? "ps.hidden" : `ps.${s}`) as LeagueKey;

/** Two letters for a face: there are no photos here, so nobody's picture is stored. */
const initials = (name: string) => name.replace(/[«»"()]/g, " ").split(/\s+/).filter((w) => /^[\p{L}\p{N}]/u.test(w)).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "•";

// ------------------------------------------------------------------------ people
export function LeaguePeople({ me }: { me: Me }) {
  const { L, E } = useLeagueText();
  const [kind, setKind] = useState<PersonKind>(() => {
    const k = hashQuery().get("k");
    return (PERSON_KINDS as readonly string[]).includes(k ?? "") ? (k as PersonKind) : "ambassador";
  });
  const [list, setList] = useState<Person[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [mine, setMine] = useState<{ people: Person[]; mayApply: boolean } | null>(null);
  const [form, setForm] = useState<Person | "new" | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => {
    league.people().then((r) => { setList(r.people); setCounts(r.counts); }).catch((e) => setErr(E(e)));
    if (me) league.myCards().then(setMine).catch(() => setMine(null));
  }, [me]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  const shown = (list ?? []).filter((p) => p.kind === kind);

  return <div className="lg" data-testid="league-people">
    <div className="lg-head">
      <SiteContentHeader pageId="people" title={L("pp.h")} intro={L("pp.p")} />
      {mine?.mayApply && <button type="button" onClick={() => setForm("new")} data-testid="people-apply">{L("pp.apply")}</button>}
    </div>
    <SiteLeadership />
    <SiteEditorial pageId="people" />
    {err && <p className="err" role="alert">{err}</p>}
    <div className="tabs" role="tablist" style={{ margin: 0 }}>
      {PERSON_KINDS.map((k) => <button key={k} type="button" role="tab" aria-selected={kind === k} className={kind === k ? "on" : ""} onClick={() => setKind(k)} data-testid={`people-tab-${k}`}>
        {L(`pk.${k}` as LeagueKey)}{counts[k] ? ` · ${counts[k]}` : ""}
      </button>)}
    </div>
    <p className="lg-meta" style={{ margin: 0 }}>{L(`pd.${kind}` as LeagueKey)}</p>
    {list === null ? <p className="muted" role="status">{L("c.loading")}</p> : shown.length === 0 ? <p className="lg-none">{L("pp.empty")}</p> : <div className="lg-grid">
      {shown.map((p) => <article key={p.id} className={`lg-card lg-person kind-${p.kind}`} data-testid="league-person">
        <div className="lg-face">
          <span className="lg-mono" aria-hidden>{initials(p.name)}</span>
          <span><h3>{p.name}</h3><span className="lg-org">{p.role}{p.city ? ` · ${p.city}` : ""}</span></span>
        </div>
        {(p.disciplines.length > 0 || p.answers) && <div className="lg-tags">
          {p.disciplines.map((d) => <span key={d} className="badge">{L(disciplineKey(d))}</span>)}
          {p.answers && <span className="badge green">{L("pp.answers")}</span>}
        </div>}
        <p className="lg-text">{p.about}</p>
        <div className="lg-actions">
          {p.site && <a href={p.site} target="_blank" rel="noopener noreferrer">{L("pp.site")} ↗</a>}
          {p.answers && <a href="#/league/help?c=consulting">{L("pp.ask")} →</a>}
        </div>
      </article>)}
    </div>}

    {mine && mine.people.length > 0 && <section className="lg">
      <h2 style={{ margin: 0 }}>{L("pp.mine")}</h2>
      <ul className="lg-list">{mine.people.map((p) => <li key={p.id} data-testid="my-card">
        <span><b>{L(`pk1.${p.kind}` as LeagueKey)}: {p.role}</b>{p.note && <small>{p.note}</small>}</span>
        <span className="lg-actions">
          <span className={`badge ${cardBadge(p.status)}`}>{L(cardStatus(p.status ?? "pending"))}</span>
          <button type="button" className="ghost" onClick={() => setForm(p)}>{L("pp.edit")}</button>
          {p.status !== "hidden" && <button type="button" className="ghost" onClick={() => { league.hideCard(p.id).then(load).catch((e) => setErr(E(e))); }}>{L("pp.hide")}</button>}
        </span>
      </li>)}</ul>
    </section>}
    {form && <CardForm prev={form === "new" ? null : form} onClose={() => setForm(null)} onSaved={() => { setForm(null); load(); }} />}
  </div>;
}

function CardForm({ prev, onClose, onSaved }: { prev: Person | null; onClose: () => void; onSaved: () => void }) {
  const { L, E } = useLeagueText();
  const [f, setF] = useState({ kind: prev?.kind ?? ("specialist" as PersonKind), role: prev?.role ?? "", about: prev?.about ?? "", city: prev?.city ?? "", site: prev?.site ?? "", disciplines: prev?.disciplines ?? [] as string[] });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const toggle = (d: string) => setF({ ...f, disciplines: f.disciplines.includes(d) ? f.disciplines.filter((x) => x !== d) : f.disciplines.length < 4 ? [...f.disciplines, d] : f.disciplines });
  const save = async () => {
    setBusy(true); setErr("");
    const body = { role: f.role, about: f.about, city: f.city, site: f.site.trim(), disciplines: f.disciplines };
    try { if (prev) await league.editCard(prev.id, body); else await league.addCard({ ...body, kind: f.kind }); onSaved(); }
    catch (e) { setErr(E(e)); } finally { setBusy(false); }
  };
  return <Panel title={L(prev ? "pp.edit" : "pp.apply")} onClose={onClose} testId="card-form">
    <p className="lg-note">{L(prev ? "pp.editNote" : "pp.applyP")}</p>
    <form className="lg-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      {!prev && <label className="wide">{L("pp.kind")}<select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as PersonKind })} data-testid="card-kind">
        <option value="specialist">{L("pk1.specialist")} — {L("pd.specialist")}</option><option value="expert">{L("pk1.expert")} — {L("pd.expert")}</option></select></label>}
      <label className="wide">{L("pp.role")}<input value={f.role} maxLength={120} placeholder={L("pp.rolePh")} onChange={(e) => setF({ ...f, role: e.target.value })} data-testid="card-role" /></label>
      <label className="wide">{L("pp.about")}<textarea rows={4} maxLength={600} value={f.about} onChange={(e) => setF({ ...f, about: e.target.value })} data-testid="card-about" /></label>
      <fieldset className="lg-checks"><legend>{L("pp.disciplines")}</legend>
        {DISCIPLINES.filter((d) => d !== "other").map((d) => <label key={d}><input type="checkbox" checked={f.disciplines.includes(d)} onChange={() => toggle(d)} /> {L(`d.${d}` as LeagueKey)}</label>)}
      </fieldset>
      <label>{L("p.orgCity")}<input value={f.city} maxLength={60} onChange={(e) => setF({ ...f, city: e.target.value })} /></label>
      <label>{L("p.orgSite")}<input type="url" inputMode="url" value={f.site} placeholder="https://" onChange={(e) => setF({ ...f, site: e.target.value })} /></label>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="lg-actions"><button type="submit" disabled={busy || !f.role.trim() || !f.about.trim()} data-testid="card-send">{L("pp.send")}</button><button type="button" className="ghost" onClick={onClose}>{L("c.cancel")}</button></div>
    </form>
  </Panel>;
}

// -------------------------------------------------------------------------- help
const requestBadge = (s: HelpRequest["status"]) => (s === "answered" ? "green" : s === "in_work" ? "amber" : "");

export function LeagueHelp({ me }: { me: Me }) {
  const T = useLeagueText(); const { L, E } = T;
  const [who] = useLeagueMe(!!me);
  const [tab, setTab] = useState<"all" | "mine" | "queue">("all");
  const [cat, setCat] = useState<HelpCategory>(() => {
    const c = hashQuery().get("c");
    return (HELP_CATEGORIES as readonly string[]).includes(c ?? "") ? (c as HelpCategory) : "tools";
  });
  const [resources, setResources] = useState<HelpResource[] | null>(null);
  const [mine, setMine] = useState<HelpRequest[] | null>(null);
  const [queue, setQueue] = useState<HelpRequest[] | null>(null);
  const [err, setErr] = useState(""); const [note, setNote] = useState("");
  const load = useCallback(() => {
    league.help().then((r) => setResources(r.resources)).catch((e) => setErr(E(e)));
    if (me) league.myRequests().then((r) => setMine(r.requests)).catch(() => setMine([]));
    if (who?.helper) league.helpQueue().then((r) => setQueue(r.requests)).catch(() => setQueue([]));
  }, [me, who?.helper]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  const act = async (f: () => Promise<unknown>) => { setErr(""); try { await f(); load(); } catch (e) { setErr(E(e)); } };
  const shown = (resources ?? []).filter((r) => r.category === cat);

  return <div className="lg" data-testid="league-help">
    <div className="lg-head">
      <SiteContentHeader pageId="help" title={L("h.h")} intro={L("h.p")} />
      {me && <div className="tabs" style={{ margin: 0 }}>
        <button type="button" className={tab === "all" ? "on" : ""} onClick={() => setTab("all")}>{L("h.tabAll")}</button>
        <button type="button" className={tab === "mine" ? "on" : ""} onClick={() => setTab("mine")} data-testid="help-mine">{L("h.tabMine")}{mine?.length ? ` · ${mine.length}` : ""}</button>
        {who?.helper && <button type="button" className={tab === "queue" ? "on" : ""} onClick={() => setTab("queue")} data-testid="help-queue">{L("h.tabQueue")}{queue?.length ? ` · ${queue.length}` : ""}</button>}
      </div>}
    </div>
    <SiteEditorial pageId="help" />
    {note && <p className="lg-note" role="status">{note}</p>}
    {err && <p className="err" role="alert">{err}</p>}

    {tab === "all" && <div className="lg-help">
      <div className="lg-cats" role="navigation" aria-label={L("h.tabAll")}>
        {HELP_CATEGORIES.map((c, i) => <button key={c} type="button" className={cat === c ? "on" : ""} aria-current={cat === c ? "true" : undefined} onClick={() => { setCat(c); setNote(""); }} data-testid={`help-cat-${c}`}>
          <span className="lg-cat-n">{String(i + 1).padStart(2, "0")}</span>{L(`hc.${c}` as LeagueKey)}
        </button>)}
      </div>
      <div className="lg">
        <div><h2 style={{ margin: 0 }}>{L(`hc.${cat}` as LeagueKey)}</h2><p className="lg-meta" style={{ margin: "4px 0 0", fontSize: 15.5 }}>{L(`hd.${cat}` as LeagueKey)}</p></div>
        <h3 style={{ margin: 0 }}>{L("h.materials")}</h3>
        {resources === null ? <p className="muted" role="status">{L("c.loading")}</p> : shown.length === 0 ? <p className="lg-none">{L("h.none")}</p> : <div className="lg-grid">
          {shown.map((r) => <article key={r.id} className="lg-card" data-testid="help-resource">
            <h3>{r.title}</h3>
            {(r.provider || r.until) && <p className="lg-org">{[r.provider ? L("h.from", { n: r.provider }) : "", r.until ? L("h.until", { d: T.date(r.until) }) : ""].filter(Boolean).join(" · ")}</p>}
            <p>{r.summary}</p>
            {r.details && <p className="lg-meta lg-text">{r.details}</p>}
            <div className="lg-actions">
              {r.link && <a href={r.link} target="_blank" rel="noopener noreferrer">{L("h.open")} ↗</a>}
              {who?.moderator && <button type="button" className="ghost" onClick={() => void act(() => league.hideResource(r.id))}>{L("h.hide")}</button>}
            </div>
          </article>)}
        </div>}
        {me
          ? <AskForm category={cat} minor={!!who?.minor} onSent={() => { setNote(L("h.sent")); load(); }} />
          : <p className="lg-note">{L("h.signin")} <a href="#/login" onClick={() => rememberAfterLogin(`#/league/help?c=${cat}`)}>{L("p.signin")} →</a></p>}
      </div>
    </div>}

    {tab === "mine" && (mine === null ? <p className="muted" role="status">{L("c.loading")}</p> : mine.length === 0 ? <p className="lg-none">{L("h.mineEmpty")}</p> : <div className="lg" data-testid="help-my-requests">
      {mine.map((r) => <div key={r.id} className="lg-block">
        <div className="lg-actions" style={{ justifyContent: "space-between" }}>
          <strong>{r.topic}</strong>
          {r.adult === "waiting" ? <span className="badge amber">{L("st.waiting")}</span> : r.adult === "declined" ? <span className="badge red">{L("st.teacherDeclined")}</span> : <span className={`badge ${requestBadge(r.status)}`}>{L(`hs.${r.status}` as LeagueKey)}</span>}
        </div>
        <small>{L(`hc.${r.category}` as LeagueKey)} · {T.date(r.createdAt)}</small>
        <span className="lg-text">{r.text}</span>
        {r.reply && <div className="lg-note"><b>{L("h.answer")}</b> <small>— {L("h.answeredBy", { n: r.repliedBy ?? L("h.league") })}</small><div className="lg-text">{r.reply}</div></div>}
        {r.status !== "closed" && <div className="lg-actions"><button type="button" className="ghost" onClick={() => void act(() => league.closeRequest(r.id))}>{L("h.close")}</button></div>}
      </div>)}
    </div>)}

    {tab === "queue" && (queue === null ? <p className="muted" role="status">{L("c.loading")}</p> : queue.length === 0 ? <p className="lg-none">{L("h.queueEmpty")}</p> : <div className="lg" data-testid="help-queue-list">
      {queue.map((r) => <QueueItem key={r.id} r={r} onDone={load} />)}
    </div>)}
  </div>;
}

function AskForm({ category, minor, onSent }: { category: HelpCategory; minor: boolean; onSent: () => void }) {
  const { L, E } = useLeagueText();
  const [f, setF] = useState({ topic: "", text: "", link: "" });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const send = async () => {
    setBusy(true); setErr("");
    try { await league.askHelp({ category, topic: f.topic, text: f.text, ...(f.link.trim() ? { projectLink: f.link.trim() } : {}) }); setF({ topic: "", text: "", link: "" }); onSent(); }
    catch (e) { setErr(E(e)); } finally { setBusy(false); }
  };
  return <form className="lg-panel lg-form" style={{ width: "100%" }} onSubmit={(e) => { e.preventDefault(); void send(); }} data-testid="help-ask">
    <h3 style={{ gridColumn: "1 / -1", margin: 0 }}>{L("h.ask")}</h3>
    {minor && <p className="lg-note">{L("h.minor")}</p>}
    <label className="wide">{L("h.topic")}<input value={f.topic} maxLength={100} onChange={(e) => setF({ ...f, topic: e.target.value })} data-testid="help-topic" /></label>
    <label className="wide">{L("h.text")}<textarea rows={4} maxLength={1200} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} data-testid="help-text" /></label>
    <label className="wide">{L("h.link")}<input type="url" inputMode="url" value={f.link} placeholder="https://" onChange={(e) => setF({ ...f, link: e.target.value })} /></label>
    {err && <p className="err" role="alert">{err}</p>}
    <div className="lg-actions"><button type="submit" disabled={busy || !f.topic.trim() || !f.text.trim()} data-testid="help-send">{L("h.send")}</button></div>
  </form>;
}

function QueueItem({ r, onDone }: { r: HelpRequest; onDone: () => void }) {
  const T = useLeagueText(); const { L, E } = T;
  const [reply, setReply] = useState(""); const [err, setErr] = useState("");
  const run = async (f: () => Promise<unknown>) => { setErr(""); try { await f(); onDone(); } catch (e) { setErr(E(e)); } };
  const others = !!r.taken && !r.takenByMe;
  return <div className="lg-block" data-testid="queue-request">
    <div className="lg-actions" style={{ justifyContent: "space-between" }}>
      <strong>{r.topic}</strong>
      <span className={`badge ${r.takenByMe ? "green" : others ? "" : "amber"}`}>{L(r.takenByMe ? "h.taken" : others ? "h.takenOther" : "hs.new")}</span>
    </div>
    <small>{r.from?.name} · {L(`hc.${r.category}` as LeagueKey)} · {T.date(r.createdAt)}</small>
    {r.from?.minor && <small className="lg-minor">{L("in.minor")}</small>}
    <span className="lg-text">{r.text}</span>
    {r.projectLink && <a href={r.projectLink} target="_blank" rel="noopener noreferrer">{r.projectLink} ↗</a>}
    {!others && <>
      <label style={{ display: "grid", gap: 2, marginTop: 6 }}><b>{L("h.answer")}</b>
        <textarea rows={3} maxLength={1500} value={reply} placeholder={L("h.replyPh")} onChange={(e) => setReply(e.target.value)} data-testid="queue-reply" /></label>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="lg-actions">
        <button type="button" disabled={!reply.trim()} onClick={() => void run(() => league.replyRequest(r.id, reply))} data-testid="queue-send">{L("h.reply")}</button>
        {!r.takenByMe && <button type="button" className="ghost" onClick={() => void run(() => league.takeRequest(r.id))}>{L("h.take")}</button>}
      </div>
    </>}
  </div>;
}

// -------------------------------------------------------------------- moderation
/** What people and help add to the moderation page: a teacher's and a moderator's queues, and the moderator's two forms. */
export function CommunityModeration({ who }: { who: LeagueMe }) {
  const T = useLeagueText(); const { L, E } = T;
  const [cards, setCards] = useState<Person[]>([]);
  const [asks, setAsks] = useState<HelpRequest[]>([]);
  const [err, setErr] = useState(""); const [ok, setOk] = useState("");
  const [card, setCard] = useState({ kind: "ambassador" as PersonKind, name: "", role: "", about: "", city: "", site: "", userId: "" });
  const [res, setRes] = useState({ category: "tools" as HelpCategory, title: "", summary: "", details: "", provider: "", link: "", until: "" });
  const load = useCallback(() => {
    if (who.moderator) league.pendingCards().then((r) => setCards(r.people)).catch((e) => setErr(E(e)));
    if (who.teacher) league.requestsToConfirm().then((r) => setAsks(r.requests)).catch((e) => setErr(E(e)));
  }, [who.moderator, who.teacher]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  const act = async (f: () => Promise<unknown>, done = "") => { setErr(""); setOk(""); try { await f(); setOk(done); load(); return true; } catch (e) { setErr(E(e)); return false; } };

  return <>
    {err && <p className="err" role="alert">{err}</p>}
    {ok && <p className="lg-note" role="status">{ok}</p>}
    {who.teacher && <section className="lg">
      <h2 style={{ margin: 0 }}>{L("m.helpConfirm")}</h2>
      <p className="muted" style={{ margin: 0 }}>{L("m.helpLead")}</p>
      {asks.length === 0 ? <p className="lg-none">{L("m.none")}</p> : asks.map((r) => <div key={r.id} className="lg-block" data-testid="confirm-request">
        <strong>{r.learner} → {L(`hc.${r.category}` as LeagueKey)}: {r.topic}</strong>
        <span className="lg-text">{r.text}</span>
        <div className="lg-actions">
          <button type="button" onClick={() => void act(() => league.confirmRequest(r.id, true))} data-testid="confirm-request-yes">{L("m.confirmYes")}</button>
          <button type="button" className="ghost" onClick={() => void act(() => league.confirmRequest(r.id, false))}>{L("m.confirmNo")}</button>
        </div>
      </div>)}
    </section>}

    {who.moderator && <>
      <section className="lg">
        <h2 style={{ margin: 0 }}>{L("pp.cards")}</h2>
        {cards.length === 0 ? <p className="lg-none">{L("m.none")}</p> : cards.map((p) => <div key={p.id} className="lg-block" data-testid="pending-card">
          <strong>{L(`pk1.${p.kind}` as LeagueKey)}: {p.name}</strong>
          <small>{p.role}{p.city ? ` · ${p.city}` : ""}</small>
          <span className="lg-text">{p.about}</span>
          {p.site && <a href={p.site} target="_blank" rel="noopener noreferrer">{p.site} ↗</a>}
          <div className="lg-actions">
            <button type="button" onClick={() => void act(() => league.decideCard(p.id, true))} data-testid="card-approve">{L("m.approve")}</button>
            <button type="button" className="ghost" onClick={() => void act(() => league.decideCard(p.id, false))}>{L("m.reject")}</button>
          </div>
        </div>)}
      </section>

      <details className="lg-more" data-testid="add-card">
        <summary>{L("pp.add")}</summary>
        <form className="lg-form" onSubmit={(e) => { e.preventDefault(); void act(() => league.addCard({ kind: card.kind, name: card.name, role: card.role, about: card.about, city: card.city, ...(card.site.trim() ? { site: card.site.trim() } : {}), ...(card.userId.trim() ? { userId: card.userId.trim() } : {}) }), "✓").then((done) => { if (done) setCard({ ...card, name: "", role: "", about: "", city: "", site: "", userId: "" }); }); }}>
          <label className="third">{L("pp.kind")}<select value={card.kind} onChange={(e) => setCard({ ...card, kind: e.target.value as PersonKind })}>{PERSON_KINDS.map((k) => <option key={k} value={k}>{L(`pk1.${k}` as LeagueKey)}</option>)}</select></label>
          <label className="third">{L("pp.name")}<input value={card.name} maxLength={80} onChange={(e) => setCard({ ...card, name: e.target.value })} data-testid="add-card-name" /></label>
          <label className="third">{L("p.orgCity")}<input value={card.city} maxLength={60} onChange={(e) => setCard({ ...card, city: e.target.value })} /></label>
          <label className="wide">{L("pp.role")}<input value={card.role} maxLength={120} onChange={(e) => setCard({ ...card, role: e.target.value })} data-testid="add-card-role" /></label>
          <label className="wide">{L("pp.about")}<textarea rows={3} maxLength={600} value={card.about} onChange={(e) => setCard({ ...card, about: e.target.value })} data-testid="add-card-about" /></label>
          <label>{L("p.orgSite")}<input type="url" value={card.site} placeholder="https://" onChange={(e) => setCard({ ...card, site: e.target.value })} /></label>
          <label>{L("pp.account")}<input value={card.userId} onChange={(e) => setCard({ ...card, userId: e.target.value })} /></label>
          <div className="lg-actions"><button type="submit" disabled={!card.name.trim() || !card.role.trim() || !card.about.trim()} data-testid="add-card-save">{L("h.save")}</button></div>
        </form>
      </details>

      <details className="lg-more" data-testid="add-resource">
        <summary>{L("h.addRes")}</summary>
        <form className="lg-form" onSubmit={(e) => { e.preventDefault(); void act(() => league.addResource({ category: res.category, title: res.title, summary: res.summary, details: res.details, provider: res.provider, ...(res.link.trim() ? { link: res.link.trim() } : {}), until: res.until || null }), "✓").then((done) => { if (done) setRes({ ...res, title: "", summary: "", details: "", provider: "", link: "", until: "" }); }); }}>
          <label className="third">{L("h.category")}<select value={res.category} onChange={(e) => setRes({ ...res, category: e.target.value as HelpCategory })}>{HELP_CATEGORIES.map((c) => <option key={c} value={c}>{L(`hc.${c}` as LeagueKey)}</option>)}</select></label>
          <label className="third">{L("h.resProvider")}<input value={res.provider} maxLength={80} onChange={(e) => setRes({ ...res, provider: e.target.value })} /></label>
          <label className="third">{L("h.resUntil")}<input type="date" value={res.until} onChange={(e) => setRes({ ...res, until: e.target.value })} /></label>
          <label className="wide">{L("h.resTitle")}<input value={res.title} maxLength={100} onChange={(e) => setRes({ ...res, title: e.target.value })} data-testid="add-res-title" /></label>
          <label className="wide">{L("h.resSummary")}<textarea rows={2} maxLength={300} value={res.summary} onChange={(e) => setRes({ ...res, summary: e.target.value })} data-testid="add-res-summary" /></label>
          <label className="wide">{L("h.resDetails")}<textarea rows={3} maxLength={1200} value={res.details} onChange={(e) => setRes({ ...res, details: e.target.value })} /></label>
          <label className="wide">{L("h.resLink")}<input type="url" value={res.link} placeholder="https://" onChange={(e) => setRes({ ...res, link: e.target.value })} /></label>
          <div className="lg-actions"><button type="submit" disabled={!res.title.trim() || !res.summary.trim()} data-testid="add-res-save">{L("h.save")}</button></div>
        </form>
      </details>
    </>}
  </>;
}

// ------------------------------------------------- sign-in with another service
/** "Sign in with …": only the services this deployment has keys for. The server runs the exchange. */
const SOCIAL_PROVIDER_LABELS: Record<string, string> = {
  vk: "ВКонтакте",
  yandex: "Яндекс",
  mailru: "Почта",
  onlygames: "Игровой аккаунт",
};

export function SocialButtons({ region = BRAND.defaultRegion, after }: { region?: string; after?: string }) {
  const { L } = useLeagueText();
  const [providers, setProviders] = useState<SocialProvider[]>([]);
  const [err, setErr] = useState("");
  useEffect(() => { social.providers().then((r) => setProviders(r.providers)).catch(() => setProviders([])); }, []);
  if (!providers.length) return null;
  const go = async (id: string) => {
    setErr("");
    try {
      if (after) rememberAfterLogin(after);
      location.href = (await social.start(id, region)).authorizeUrl;
    } catch { setErr(L("s.e.start")); }
  };
  return <div className="lg-social" data-testid="social-signin">
    <p className="lg-social-h"><span>{L(IS_DEMO ? "demo.social" : "s.with")}</span></p>
    {IS_DEMO && <p className="muted">{L("demo.socialP")}</p>}
    <div className="lg-social-row">
      {providers.map((p) => <button key={p.id} type="button" className="ghost" onClick={() => void go(p.id)} data-testid={`social-${p.id}`}>{SOCIAL_PROVIDER_LABELS[p.id] ?? p.label}</button>)}
    </div>
    {err && <p className="err" role="alert">{err}</p>}
  </div>;
}

/** #/social — the service sent the browser back: finish the sign-in, asking a new person for the year of birth. */
export function SocialReturn({ onLogin }: { onLogin: (me: any) => void }) {
  const { L } = useLeagueText();
  const [q] = useState(() => hashQuery());
  const handoff = q.get("handoff") ?? "";
  const [state, setState] = useState<"wait" | "birth" | "error">(q.get("error") || !handoff ? "error" : "wait");
  const [code, setCode] = useState(q.get("error") ?? (handoff ? "" : "HANDOFF_INVALID"));
  const [name, setName] = useState(""); const [year, setYear] = useState(""); const [busy, setBusy] = useState(false);
  const words = (c: string) => { const k = `s.e.${c}` as LeagueKey; return ["s.e.AGE_RESTRICTED", "s.e.DENIED", "s.e.STATE_MISMATCH", "s.e.PROVIDER_FAILED", "s.e.HANDOFF_INVALID", "s.e.BAD_BIRTH_YEAR"].includes(k) ? L(k) : L("s.e.other"); };
  const finish = useCallback(async (birthYear?: number) => {
    setBusy(true);
    try {
      const r = await social.finish(handoff, birthYear);
      if (r.needs === "birthYear") { setName(r.name ?? ""); setState("birth"); return; }
      if (!r.token) throw Object.assign(new Error("x"), { code: "HANDOFF_INVALID" });
      setToken(r.token);
      onLogin(await get("/me"));
      location.hash = takeAfterLogin("#/dashboard");
    } catch (e) {
      const c = (e as { code?: string }).code ?? "";
      setCode(c);
      // a wrong year can be corrected; anything else ends this attempt
      setState(c === "BAD_BIRTH_YEAR" ? "birth" : "error");
    } finally { setBusy(false); }
  }, [handoff, onLogin]);
  useEffect(() => {
    // the handoff must not stay in the address bar or the history
    try { history.replaceState(null, "", `${location.pathname}${location.search}#/social`); } catch { /* not allowed here */ }
    if (state === "wait") void finish();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return <div className="lg" style={{ maxWidth: 560 }} data-testid="social-return">
    <h1>{L(state === "birth" ? "s.birthH" : "s.h")}</h1>
    {state === "wait" && <p className="muted" role="status">{L("s.wait")}</p>}
    {state === "birth" && <form className="lg-panel lg-form" onSubmit={(e) => { e.preventDefault(); void finish(Number(year)); }}>
      <p>{L("s.birthP", { name })}</p>
      <label className="wide">{L("s.birthYear")}<input inputMode="numeric" autoFocus value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, "").slice(0, 4))} data-testid="social-birth" /></label>
      {code === "BAD_BIRTH_YEAR" && <p className="err" role="alert">{words(code)}</p>}
      <div className="lg-actions"><button type="submit" disabled={busy || year.length !== 4} data-testid="social-continue">{L("s.go")}</button></div>
    </form>}
    {state === "error" && <><p className="lg-note" role="alert" data-testid="social-error">{words(code)}</p><p><a href="#/login">{L("s.back")} →</a></p></>}
  </div>;
}
