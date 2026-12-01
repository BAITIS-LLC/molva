import { apiUrl } from "./apiContext";
/**
 * The league's calendar (server: league-events.ts).
 *
 *  - LeagueEvents — #/league/events: what is coming, as a list or a month; "my
 *    sign-ups"; the archive; and, for the league and partner organisations, their
 *    own events with a form to write one.
 *  - #/league/events/<id> — one event: its photo, when and where, the description,
 *    details and programme, places left, and the sign-up.
 *  - EventsModeration — a teacher's queue: learners' sign-ups to confirm.
 *
 * Dates are the organiser's own, in the event's time zone, and are shown that way
 * to everyone with the zone named: no reader's clock changes "12:00 in Kazan".
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { rememberAfterLogin } from "./afterLogin";
import { Panel, ProjectCover, useLeagueMe } from "./League";
import { COMPETITION_KINDS, EVENT_KINDS, leagueEvents, type EventDraft, type EventKind, type EventParticipant, type LeagueEvent, type LeagueMe, type ResultRow, type SignupToConfirm } from "./leagueApi";
import { DISCIPLINES, useLeagueText, type LeagueKey } from "./leagueText";
import { SiteContentHeader, SiteEditorial } from "./siteContent";
import { SKINS, isSkin, type SkinId } from "./skin";
import { I18nProvider, useI18n } from "@saitory/i18n/react";

type Me = { user: { id: string; displayName: string } } | null;
type Texts = ReturnType<typeof useLeagueText>;

/** Hours ahead of Moscow, and the city the zone is named for. */
const ZONES: Record<string, [number, string]> = {
  "Europe/Kaliningrad": [-1, "Калининград"], "Europe/Moscow": [0, "Москва"], "Europe/Samara": [1, "Самара"],
  "Asia/Yekaterinburg": [2, "Екатеринбург"], "Asia/Omsk": [3, "Омск"], "Asia/Novosibirsk": [4, "Новосибирск"],
  "Asia/Krasnoyarsk": [4, "Красноярск"], "Asia/Irkutsk": [5, "Иркутск"], "Asia/Yakutsk": [6, "Якутск"],
  "Asia/Vladivostok": [7, "Владивосток"], "Asia/Magadan": [8, "Магадан"], "Asia/Kamchatka": [9, "Камчатка"],
};
/** "МСК+2" — how a time in Russia is usually said. */
export function zoneShort(timeZone: string): string {
  const z = ZONES[timeZone];
  if (!z) return "UTC";
  return `МСК${z[0] === 0 ? "" : z[0] > 0 ? `+${z[0]}` : `−${-z[0]}`}`;
}
const zoneLong = (timeZone: string) => (ZONES[timeZone] ? `${ZONES[timeZone]![1]} (${zoneShort(timeZone)})` : "UTC");

/** A calendar day ("2026-12-05") in words, without letting the reader's own time zone move it. */
const dayDate = (day: string) => new Date(`${day}T12:00:00Z`);
const dayText = (day: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "long" }) =>
  dayDate(day).toLocaleDateString("ru-RU", { ...opts, timeZone: "UTC" });
/** "5–6 декабря, 12:00–18:00 МСК" */
export function whenText(e: Pick<LeagueEvent, "day" | "endDay" | "startTime" | "endTime" | "timeZone">, weekday = false): string {
  const zone = zoneShort(e.timeZone);
  const wd = weekday ? `${dayText(e.day, { weekday: "long" })}, ` : "";
  if (e.endDay === e.day) return `${wd}${dayText(e.day)}, ${e.startTime}${e.endTime ? `–${e.endTime}` : ""} ${zone}`;
  const sameMonth = e.day.slice(0, 7) === e.endDay.slice(0, 7);
  const days = sameMonth ? `${dayDate(e.day).getUTCDate()}–${dayText(e.endDay)}` : `${dayText(e.day)} – ${dayText(e.endDay)}`;
  return `${days}, ${e.startTime}${e.endTime ? `–${e.endTime}` : ""} ${zone}`;
}
const whereText = (e: LeagueEvent, L: Texts["L"]) => (e.format === "online" ? L("ef.online") : [e.city, e.format === "hybrid" ? L("ef.online").toLowerCase() : ""].filter(Boolean).join(" + "));
const seatsText = (e: LeagueEvent, L: Texts["L"]) => (e.capacity === null ? L("ev.going", { n: e.seats.going }) : e.seats.left === 0 ? L("ev.seatsFull") : L("ev.seatsLeft", { n: e.seats.left ?? 0, m: e.capacity }));
const photoUrl = (e: LeagueEvent) => (e.photo ? apiUrl(e.photo) : null);

/** An .ics file for one event, so it can go into the person's own calendar. */
export function icsOf(e: LeagueEvent, url: string): string {
  const stamp = (t: number) => new Date(t).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\r?\n/g, "\\n");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//League//Events//RU", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
    `UID:${e.id}@league-events`, `DTSTAMP:${stamp(Date.now())}`, `DTSTART:${stamp(e.startsAt)}`, `DTEND:${stamp(e.endsAt)}`,
    `SUMMARY:${esc(e.title)}`, `LOCATION:${esc([e.city, e.place].filter(Boolean).join(", "))}`, `DESCRIPTION:${esc(`${e.summary}\n${url}`)}`, `URL:${url}`,
    ...(e.status === "cancelled" ? ["STATUS:CANCELLED"] : []), "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
}

function EventPicture({ e, className = "" }: { e: LeagueEvent; className?: string }) {
  const { L } = useLeagueText();
  const src = photoUrl(e);
  return <div className={`ev-pic ${className}`}>
    {src ? <img src={src} alt={L("ev.photoAlt", { t: e.title })} loading="lazy" /> : <ProjectCover seed={e.id} discipline={e.discipline} />}
  </div>;
}
function DateBadge({ day }: { day: string }) {
  return <span className="ev-date" aria-hidden><b>{dayDate(day).getUTCDate()}</b>{dayText(day, { month: "short" }).replace(".", "")}</span>;
}
function MyState({ e }: { e: LeagueEvent }) {
  const { L } = useLeagueText();
  if (e.status === "cancelled") return <span className="badge red">{L("es.cancelled")}</span>;
  if (!e.my) return null;
  return <span className={`badge ${e.my.status === "going" && e.my.adult !== "waiting" ? "green" : "amber"}`}>{L(e.my.adult === "waiting" ? "st.waiting" : e.my.status === "going" ? "ev.youGo" : "ev.waitTag")}</span>;
}

function EventCard({ e }: { e: LeagueEvent }) {
  const T = useLeagueText(); const { L } = T;
  return <article className="lg-card ev-card" data-testid="league-event">
    <a className="ev-card-top" href={`#/league/events/${e.id}`} tabIndex={-1} aria-hidden>
      <EventPicture e={e} /><DateBadge day={e.day} />
    </a>
    <div className="lg-tags"><span className="badge">{L(`ek.${e.kind}` as LeagueKey)}</span><span className="badge">{L(`ef.${e.format}` as LeagueKey)}</span><MyState e={e} /></div>
    <h3><a href={`#/league/events/${e.id}`}>{e.title}</a></h3>
    <p className="lg-org">{whenText(e)} · {whereText(e, L)}</p>
    <p>{e.summary}</p>
    <p className="lg-meta">{e.over ? L("ev.overNote") : seatsText(e, L)}{e.minAge ? ` · ${L("ev.ageFrom", { n: e.minAge })}` : ""}</p>
  </article>;
}

// ------------------------------------------------------------------ the calendar
const iso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
/** The weeks of a month, Monday first; null where the week belongs to a neighbouring month. */
export function monthGrid(year: number, month: number): (string | null)[][] {
  const first = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7, days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array<null>(first).fill(null), ...Array.from({ length: days }, (_, i) => iso(year, month, i + 1))];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

function Month({ kind, format }: { kind: string; format: string }) {
  const T = useLeagueText(); const { L, E } = T;
  const today = useMemo(() => { const d = new Date(); return iso(d.getFullYear(), d.getMonth(), d.getDate()); }, []);
  const [ym, setYm] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  const [list, setList] = useState<LeagueEvent[] | null>(null);
  const [err, setErr] = useState("");
  const weeks = useMemo(() => monthGrid(ym.y, ym.m), [ym]);
  useEffect(() => {
    setList(null);
    const last = new Date(Date.UTC(ym.y, ym.m + 1, 0)).getUTCDate();
    leagueEvents.list({ from: iso(ym.y, ym.m, 1), to: iso(ym.y, ym.m, last), kind, format }).then((r) => { setList(r.events); setErr(""); }).catch((e) => setErr(E(e)));
  }, [ym, kind, format]); // eslint-disable-line react-hooks/exhaustive-deps
  const step = (n: number) => setYm(({ y, m }) => { const d = new Date(Date.UTC(y, m + n, 1)); return { y: d.getUTCFullYear(), m: d.getUTCMonth() }; });
  const on = (day: string) => (list ?? []).filter((e) => e.day <= day && e.endDay >= day);
  // "Ноябрь 2026": the month in the nominative, with a capital, and no "г."
  const monthName = new Date(Date.UTC(ym.y, ym.m, 15)).toLocaleDateString("ru-RU", { month: "long", timeZone: "UTC" });
  const title = `${monthName.charAt(0).toUpperCase()}${monthName.slice(1)} ${ym.y}`;
  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2024, 0, 1 + i)).toLocaleDateString("ru-RU", { weekday: "short", timeZone: "UTC" }));

  return <section className="lg" data-testid="events-month">
    <div className="ev-month-head">
      <button type="button" className="ghost" onClick={() => step(-1)} aria-label={L("ev.prev")}>←</button>
      <h2 aria-live="polite">{title}</h2>
      <button type="button" className="ghost" onClick={() => step(1)} aria-label={L("ev.next")} data-testid="month-next">→</button>
    </div>
    {err && <p className="err" role="alert">{err}</p>}
    <table className="ev-grid">
      <thead><tr>{weekdays.map((w) => <th key={w} scope="col">{w}</th>)}</tr></thead>
      <tbody>{weeks.map((week, i) => <tr key={i}>{week.map((day, j) => {
        if (!day) return <td key={j} className="off" />;
        const events = on(day);
        return <td key={j} className={`${day === today ? "today" : ""}${events.length ? " has" : ""}`}>
          <span className="ev-daynum">{Number(day.slice(8))}{day === today && <span className="ev-today-word"> · {L("ev.today")}</span>}</span>
          {events.slice(0, 2).map((e) => <a key={e.id} href={`#/league/events/${e.id}`} className={`ev-chip k-${e.kind}`} title={`${e.title} · ${e.startTime}`}><span>{e.day === day ? `${e.startTime} ` : ""}{e.title}</span></a>)}
          {events.length > 2 && <span className="ev-chip-more">{L("ev.more", { n: events.length - 2 })}</span>}
        </td>;
      })}</tr>)}</tbody>
    </table>
    {/* the same month as a list: what a phone shows instead of the cramped cells, and what a screen reader reads first */}
    {list === null ? <p className="muted" role="status">{L("c.loading")}</p> : list.length === 0 ? <p className="lg-none">{L("ev.emptyMonth")}</p> : <ul className="lg-list ev-month-list">
      {list.map((e) => <li key={e.id}><span><a href={`#/league/events/${e.id}`}><b>{e.title}</b></a><small>{whenText(e)} · {whereText(e, L)}</small></span><span className="lg-actions"><span className="badge">{L(`ek.${e.kind}` as LeagueKey)}</span><MyState e={e} /></span></li>)}
    </ul>}
  </section>;
}

export function LeagueEvents({ me, route }: { me: Me; route: string }) {
  const id = route.split("?")[0]!.split("/")[3] ?? "";
  return id ? <EventPage key={id} id={id} me={me} /> : <EventsHome me={me} />;
}

function EventsHome({ me }: { me: Me }) {
  const { L, E } = useLeagueText();
  const [tab, setTab] = useState<"upcoming" | "mine" | "past" | "own">("upcoming");
  const [view, setView] = useState<"list" | "month">("list");
  const [kind, setKind] = useState(""); const [format, setFormat] = useState("");
  const [list, setList] = useState<LeagueEvent[] | null>(null);
  const [mayCreate, setMayCreate] = useState(false);
  const [form, setForm] = useState(false);
  const [err, setErr] = useState("");
  const load = useCallback(() => {
    setList(null);
    const ask = tab === "own" ? leagueEvents.mine().then((r) => ({ events: r.events, mayCreate: true })) : leagueEvents.list({ kind, format, ...(tab === "mine" ? { mine: "1" } : tab === "past" ? { past: "1" } : {}) });
    ask.then((r) => { setList(r.events); setMayCreate(r.mayCreate); setErr(""); }).catch((e) => setErr(E(e)));
  }, [tab, kind, format]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  const month = view === "month" && tab === "upcoming";

  return <div className="lg" data-testid="league-events">
    <div className="lg-head">
      <SiteContentHeader pageId="events" title={L("ev.h")} intro={L("ev.p")} />
      {mayCreate && <button type="button" onClick={() => setForm(true)} data-testid="event-new">{L("ev.new")}</button>}
    </div>
    <SiteEditorial pageId="events" />
    <div className="lg-filters">
      <div className="tabs" style={{ margin: 0 }}>
        <button type="button" className={tab === "upcoming" ? "on" : ""} onClick={() => setTab("upcoming")}>{L("ev.upcoming")}</button>
        {me && <button type="button" className={tab === "mine" ? "on" : ""} onClick={() => setTab("mine")} data-testid="events-mine">{L("ev.mine")}</button>}
        <button type="button" className={tab === "past" ? "on" : ""} onClick={() => setTab("past")}>{L("ev.past")}</button>
        {mayCreate && <button type="button" className={tab === "own" ? "on" : ""} onClick={() => setTab("own")} data-testid="events-own">{L("ev.own")}</button>}
      </div>
      {tab === "upcoming" && <div className="tabs ev-view" style={{ margin: 0 }} role="group" aria-label={L("ev.month")}>
        <button type="button" className={view === "list" ? "on" : ""} aria-pressed={view === "list"} onClick={() => setView("list")}>{L("ev.list")}</button>
        <button type="button" className={view === "month" ? "on" : ""} aria-pressed={view === "month"} onClick={() => setView("month")} data-testid="events-month-btn">{L("ev.month")}</button>
      </div>}
      {tab !== "own" && <>
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label={L("ev.f.kind")}><option value="">{L("ev.kindAny")}</option>{EVENT_KINDS.map((k) => <option key={k} value={k}>{L(`ek.${k}` as LeagueKey)}</option>)}</select>
        <select value={format} onChange={(e) => setFormat(e.target.value)} aria-label={L("ev.f.format")}><option value="">{L("ev.formatAny")}</option>{(["online", "onsite", "hybrid"] as const).map((f) => <option key={f} value={f}>{L(`ef.${f}` as LeagueKey)}</option>)}</select>
      </>}
    </div>
    {err && <p className="err" role="alert">{err}</p>}
    {month ? <Month kind={kind} format={format} />
      : list === null ? <p className="muted" role="status">{L("c.loading")}</p>
      : list.length === 0 ? <p className="lg-none">{L(tab === "mine" ? "ev.emptyMine" : "ev.empty")}</p>
      : tab === "own" ? <ul className="lg-list">{list.map((e) => <li key={e.id} data-testid="own-event">
        <span><a href={`#/league/events/${e.id}`}><b>{e.title}</b></a><small>{whenText(e)} · {L("ev.going", { n: e.seats.going })}{e.seats.waitlist ? `, ${L("ev.waiting", { n: e.seats.waitlist })}` : ""}</small></span>
        <span className={`badge ${e.status === "published" ? "green" : e.status === "draft" ? "amber" : "red"}`}>{L(`es.${e.status}` as LeagueKey)}</span>
      </li>)}</ul>
      : <div className="lg-grid ev-cards">{list.map((e) => <EventCard key={e.id} e={e} />)}</div>}
    {form && <EventForm prev={null} onClose={() => setForm(false)} onSaved={(e) => { setForm(false); location.hash = `#/league/events/${e.id}`; }} />}
  </div>;
}
// ------------------------------------------------------------------- one event
/** While an event with a fixed skin is open, the palette switches to it and the
 *  words come from that skin; on unmount the reader's own skin is restored
 *  (ADR-SKINS §6). The stored choice in localStorage is never touched. */
function EventSkinOverride({ skin, children }: { skin: SkinId; children: React.ReactNode }) {
  useEffect(() => {
    const html = document.documentElement;
    const prev = html.dataset.skin ?? null;
    html.dataset.skin = skin;
    return () => { if (prev === null) delete html.dataset.skin; else html.dataset.skin = prev; };
  }, [skin]);
  const s = SKINS[skin];
  return <I18nProvider locale="ru" overrides={s.i18n} post={s.terms}>{children}</I18nProvider>;
}

function EventPage({ id, me }: { id: string; me: Me }) {
  const T = useLeagueText(); const { L, E, date } = T;
  const [who] = useLeagueMe(!!me);
  const [e, setE] = useState<LeagueEvent | null>(null);
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const [edit, setEdit] = useState(false); const [people, setPeople] = useState(false); const [results, setResults] = useState(false);
  const load = useCallback(() => { leagueEvents.get(id).then((r) => { setE(r.event); setGone(false); }).catch(() => setGone(true)); }, [id]);
  useEffect(load, [load]);
  const act = async (f: () => Promise<{ event: LeagueEvent }>) => { setBusy(true); setErr(""); try { setE((await f()).event); } catch (x) { setErr(E(x)); } finally { setBusy(false); } };
  const back = <p style={{ margin: 0 }}><a href="#/league/events">← {L("ev.back")}</a></p>;
  if (gone) return <div className="lg">{back}<p className="lg-none">{L("ev.empty")}</p></div>;
  if (!e) return <p className="muted" role="status">{L("c.loading")}</p>;
  const evSkin: SkinId | null = e.skin && isSkin(e.skin) ? e.skin : null;
  const page = pageBody(e);
  return evSkin ? <EventSkinOverride skin={evSkin}>{page}</EventSkinOverride> : page;

  function pageBody(e: LeagueEvent) {
  const ics = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([icsOf(e, location.href)], { type: "text/calendar" }));
    a.download = "event.ics"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const full = e.capacity !== null && e.seats.left === 0;

  return <div className="lg ev-page" data-testid="event-page">
    {back}
    <EventPicture e={e} className="ev-hero" />
    <div className="ev-cols">
      <div className="lg">
        <div className="lg-tags"><span className="badge">{L(`ek.${e.kind}` as LeagueKey)}</span><span className="badge">{L(`d.${(DISCIPLINES as readonly string[]).includes(e.discipline) ? e.discipline : "other"}` as LeagueKey)}</span>
          {e.status !== "published" && <span className={`badge ${e.status === "draft" ? "amber" : "red"}`}>{L(`es.${e.status}` as LeagueKey)}</span>}</div>
        <h1 style={{ margin: 0 }}>{e.title}</h1>
        <p className="ev-lead">{e.summary}</p>
        <div className="lg-block"><b>{L("ev.about")}</b><span className="lg-text">{e.description}</span></div>
        {e.details && <div className="lg-block"><b>{L("ev.details")}</b><span className="lg-text">{e.details}</span></div>}
        {e.programme && <div className="lg-block"><b>{L("ev.programme")}</b><span className="lg-text ev-programme">{e.programme}</span></div>}
        {e.link && <p style={{ margin: 0 }}><a href={e.link} target="_blank" rel="noopener noreferrer">{L("ev.page")} ↗</a></p>}
        {e.competition && <CompetitionBlock e={e} />}
      </div>

      <aside className="lg-panel ev-side" aria-label={L("ev.signup")}>
        <dl className="ev-facts">
          <dt>{L("ev.when")}</dt><dd>{whenText(e, true)}<small>{L("ev.zone", { z: zoneLong(e.timeZone) })}</small></dd>
          <dt>{L("ev.where")}</dt><dd>{e.format === "online" ? L("ef.online") : <>{e.city}{e.place ? <small>{e.place}</small> : null}{e.format === "hybrid" ? <small>{L("ef.hybrid")}</small> : null}</>}</dd>
          <dt>{L("ev.who")}</dt><dd>{e.organizer}</dd>
          <dt>{L("ev.age")}</dt><dd>{e.minAge ? L("ev.ageFrom", { n: e.minAge }) : L("ev.ageAny")}</dd>
          <dt>{L("ev.seats")}</dt><dd data-testid="event-seats">{e.capacity === null ? L("ev.seatsOpen") : L("ev.seatsLeft", { n: e.seats.left ?? 0, m: e.capacity })}
            <small>{L("ev.going", { n: e.seats.going })}{e.seats.waitlist ? `, ${L("ev.waiting", { n: e.seats.waitlist })}` : ""}</small>
            {e.registrationUntil && !e.over ? <small>{L("ev.regUntil", { d: date(e.registrationUntil - 3600_000) })}</small> : null}</dd>
        </dl>

        {e.status === "cancelled" ? <p className="lg-note" role="status">{L("ev.cancelled")}</p>
          : e.mine ? <p className="lg-note">{L("ev.yours")}</p>
          : e.my ? <>
            <p className="lg-note" role="status" data-testid="event-my">{L(e.my.status === "going" ? "ev.youGo" : "ev.youWait")}{e.my.adult === "waiting" ? <><br />{L("ev.teacher")}</> : null}</p>
            {e.onlineLink ? <p style={{ margin: 0 }}><a href={e.onlineLink} target="_blank" rel="noopener noreferrer" data-testid="event-room">{L("ev.room")} ↗</a></p> : e.hasOnlineLink ? <p className="lg-meta" style={{ margin: 0 }}>{L("ev.roomLater")}</p> : null}
            {!e.over && <button type="button" className="ghost" disabled={busy} onClick={() => void act(() => leagueEvents.cancelSignup(e.id))} data-testid="event-cancel">{L("ev.cancelSignup")}</button>}
          </>
          : e.over ? <p className="lg-note">{L("ev.overNote")}</p>
          : e.closed ? <p className="lg-note">{L("ev.closedNote")}</p>
          : !me ? <>
            {e.hasOnlineLink && <p className="lg-meta" style={{ margin: 0 }}>{L("ev.roomLater")}</p>}
            <p className="lg-note"><a href="#/login" onClick={() => rememberAfterLogin(`#/league/events/${e.id}`)} data-testid="event-signin">{L("ev.signin")} →</a></p>
          </>
          : e.tooYoung ? <p className="lg-note">{L("ev.tooYoung", { n: e.minAge })}</p>
          : <>
            {who?.minor && <p className="lg-note">{L("ev.minor")}</p>}
            {full && <p className="lg-meta" style={{ margin: 0 }}>{L("ev.seatsFull")}</p>}
            {e.hasOnlineLink && <p className="lg-meta" style={{ margin: 0 }}>{L("ev.roomLater")}</p>}
            <button type="button" disabled={busy} onClick={() => void act(() => leagueEvents.signup(e.id))} data-testid="event-signup">{L(full ? "ev.joinWait" : "ev.signup")}</button>
          </>}
        {err && <p className="err" role="alert">{err}</p>}
        {e.status !== "cancelled" && !e.over && <button type="button" className="ghost" onClick={ics} data-testid="event-ics">{L("ev.ics")}</button>}

        {e.mine && <div className="lg-actions ev-tools">
          <button type="button" className="ghost" onClick={() => setPeople(true)} data-testid="event-people">{L("ev.people")} · {e.seats.going + e.seats.waitlist}</button>
          <button type="button" className="ghost" onClick={() => setEdit(true)} data-testid="event-edit">{L("ev.edit")}</button>
          {e.competition && <button type="button" className="ghost" onClick={() => setResults(true)} data-testid="event-results">{L("cmp.edit")}</button>}
          {e.status === "draft" && <button type="button" disabled={busy} onClick={() => void act(() => leagueEvents.setStatus(e.id, "published"))} data-testid="event-publish">{L("ev.publish")}</button>}
          {e.status === "published" && !e.over && <button type="button" className="ghost" disabled={busy} onClick={() => void act(() => leagueEvents.setStatus(e.id, "cancelled"))}>{L("ev.cancelEvent")}</button>}
        </div>}
      </aside>
    </div>
    {edit && <EventForm prev={e} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); load(); }} />}
    {people && <Participants e={e} onClose={() => setPeople(false)} />}
    {results && <ResultsEditor e={e} onClose={() => { setResults(false); load(); }} />}
  </div>;
  }
}

/** What the competition is judged on, its prizes and, once published, its results. */
function CompetitionBlock({ e }: { e: LeagueEvent }) {
  const { L } = useLeagueText();
  const c = e.competition!;
  return <section className="lg-block ev-competition" data-testid="event-competition">
    <b>{L("cmp.h")} · {L(c.ranking ? "cmp.ranked" : "cmp.awardsOnly")}</b>
    {c.criteria.length > 0 && <><small>{L("cmp.criteria")}</small><ul>{c.criteria.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
    {c.prizes.length > 0 && <><small>{L("cmp.prizes")}</small><ul>{c.prizes.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
    <small>{L("cmp.results")}</small>
    {e.results ? <table className="ev-results" data-testid="event-results-table"><thead><tr>
        {c.ranking && <th>{L("cmp.place")}</th>}<th>{L("cmp.name")}</th><th>{L("cmp.work")}</th><th>{L("cmp.award")}</th>{c.ranking && <th>{L("cmp.score")}</th>}
      </tr></thead><tbody>{e.results.map((r, i) => <tr key={i}>
        {c.ranking && <td>{r.place ?? "—"}</td>}<td>{r.name}</td><td>{r.work || "—"}</td><td>{r.award || "—"}</td>{c.ranking && <td>{r.score ?? "—"}</td>}
      </tr>)}</tbody></table>
      : <p className="muted" style={{ margin: 0 }}>{L("cmp.noResults")}</p>}
  </section>;
}

/** The organiser's sheet: one row per confirmed participant. */
function ResultsEditor({ e, onClose }: { e: LeagueEvent; onClose: () => void }) {
  const { L, E } = useLeagueText();
  const [rows, setRows] = useState<ResultRow[] | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [note, setNote] = useState("");
  useEffect(() => { leagueEvents.results(e.id).then((r) => setRows(r.results)).catch((x) => setErr(E(x))); }, [e.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const ranking = !!e.competition?.ranking;
  const setRow = (i: number, k: keyof ResultRow, v: string) => setRows((rs) => rs!.map((r, j) => j !== i ? r
    : { ...r, [k]: k === "place" || k === "score" ? (v === "" ? null : Number(v)) : v }));
  const save = async (publish?: boolean) => {
    setBusy(true); setErr(""); setNote("");
    try {
      await leagueEvents.saveResults(e.id, rows!.map(({ name: _n, ...r }) => r), publish);
      setNote(publish ? L("cmp.published") : "");
      if (publish !== undefined) onClose();
    } catch (x) { setErr(E(x)); } finally { setBusy(false); }
  };
  return <Panel title={L("cmp.editH", { title: e.title })} onClose={onClose} testId="results-editor">
    <p className="lg-note">{L("cmp.note")}</p>
    {rows === null ? <p className="muted" role="status">{L("c.loading")}</p> : rows.length === 0 ? <p className="lg-none">{L("cmp.none")}</p>
      : <table className="ev-results"><thead><tr>
          <th>{L("cmp.name")}</th>{ranking && <th>{L("cmp.place")}</th>}{ranking && <th>{L("cmp.score")}</th>}<th>{L("cmp.work")}</th><th>{L("cmp.award")}</th>
        </tr></thead><tbody>{rows.map((r, i) => <tr key={r.signupId}>
          <td>{r.name}</td>
          {ranking && <td><input inputMode="numeric" value={r.place ?? ""} onChange={(x) => setRow(i, "place", x.target.value)} aria-label={`${L("cmp.place")}: ${r.name}`} style={{ width: 64 }} /></td>}
          {ranking && <td><input inputMode="decimal" value={r.score ?? ""} onChange={(x) => setRow(i, "score", x.target.value)} aria-label={`${L("cmp.score")}: ${r.name}`} style={{ width: 72 }} /></td>}
          <td><input value={r.work} maxLength={160} onChange={(x) => setRow(i, "work", x.target.value)} aria-label={`${L("cmp.work")}: ${r.name}`} /></td>
          <td><input value={r.award} maxLength={120} onChange={(x) => setRow(i, "award", x.target.value)} aria-label={`${L("cmp.award")}: ${r.name}`} /></td>
        </tr>)}</tbody></table>}
    {err && <p className="err" role="alert">{err}</p>}
    {note && <p className="lg-note" role="status">{note}</p>}
    {rows && rows.length > 0 && <div className="lg-actions">
      <button type="button" className="ghost" disabled={busy} onClick={() => void save()}>{L("cmp.save")}</button>
      {e.over && !e.competition?.resultsPublished && <button type="button" disabled={busy} onClick={() => void save(true)} data-testid="results-publish">{L("cmp.publish")}</button>}
      {e.competition?.resultsPublished && <button type="button" className="ghost" disabled={busy} onClick={() => void save(false)}>{L("cmp.unpublish")}</button>}
    </div>}
  </Panel>;
}

function Participants({ e, onClose }: { e: LeagueEvent; onClose: () => void }) {
  const { L } = useLeagueText();
  const [d, setD] = useState<{ participants: EventParticipant[]; awaitingTeacher: number } | null>(null);
  useEffect(() => { leagueEvents.participants(e.id).then(setD).catch(() => setD({ participants: [], awaitingTeacher: 0 })); }, [e.id]);
  return <Panel title={`${L("ev.people")}: ${e.title}`} onClose={onClose} testId="event-participants">
    {!d ? <p className="muted" role="status">{L("c.loading")}</p> : <>
      {d.awaitingTeacher > 0 && <p className="lg-note">{L("ev.awaiting", { n: d.awaitingTeacher })}</p>}
      {d.participants.length === 0 ? <p className="lg-none">{L("ev.peopleNone")}</p> : <ol className="ev-people">
        {d.participants.map((p, i) => <li key={i}>{p.name}{p.minor && <span className="badge">{L("ev.minorTag")}</span>}{p.status === "waitlist" && <span className="badge amber">{L("ev.waitTag")}</span>}</li>)}
      </ol>}
    </>}
  </Panel>;
}

function EventForm({ prev, onClose, onSaved }: { prev: LeagueEvent | null; onClose: () => void; onSaved: (e: LeagueEvent) => void }) {
  const { L, E } = useLeagueText();
  const [who] = useLeagueMe(true);
  const [f, setF] = useState({
    kind: prev?.kind ?? ("workshop" as EventKind), discipline: prev?.discipline ?? "game-design", title: prev?.title ?? "", summary: prev?.summary ?? "",
    description: prev?.description ?? "", details: prev?.details ?? "", programme: prev?.programme ?? "", format: prev?.format ?? ("onsite" as LeagueEvent["format"]),
    city: prev?.city ?? "", place: prev?.place ?? "", onlineLink: prev?.onlineLink ?? "", link: prev?.link ?? "",
    day: prev?.day ?? "", startTime: prev?.startTime ?? "", endDay: prev && prev.endDay !== prev.day ? prev.endDay : "", endTime: prev?.endTime ?? "", timeZone: prev?.timeZone ?? "Europe/Moscow",
    capacity: prev?.capacity ? String(prev.capacity) : "", minAge: String(prev?.minAge ?? 0), registrationUntil: "", organizer: prev?.organizer ?? "",
    skin: prev?.skin ?? "",
    criteria: prev?.competition?.criteria.join("\n") ?? "", prizes: prev?.competition?.prizes.join("\n") ?? "",
  });
  const [competitionOn, setCompetitionOn] = useState(!!prev?.competition);
  const [ranking, setRanking] = useState(prev?.competition?.ranking ?? false);
  const canCompete = COMPETITION_KINDS.includes(f.kind as EventKind);
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const set = (k: keyof typeof f) => (ev: { target: { value: string } }) => setF({ ...f, [k]: ev.target.value });
  const save = async () => {
    setBusy(true); setErr("");
    const body: EventDraft = {
      kind: f.kind, discipline: f.discipline, title: f.title, summary: f.summary, description: f.description, details: f.details, programme: f.programme,
      format: f.format, city: f.city, place: f.place, onlineLink: f.onlineLink.trim(), link: f.link.trim(), day: f.day, startTime: f.startTime, endDay: f.endDay || f.day, endTime: f.endTime,
      timeZone: f.timeZone, capacity: f.capacity ? Number(f.capacity) : null, minAge: Number(f.minAge), ...(f.registrationUntil ? { registrationUntil: f.registrationUntil } : {}),
      ...(who?.moderator && f.organizer.trim() ? { organizer: f.organizer.trim() } : {}),
      competition: canCompete && competitionOn ? { ranking, criteria: f.criteria.split("\n").map((x) => x.trim()).filter(Boolean), prizes: f.prizes.split("\n").map((x) => x.trim()).filter(Boolean) } : null,
      skin: f.skin && isSkin(f.skin) ? f.skin : null,
    };
    try {
      const e = (prev ? await leagueEvents.update(prev.id, body) : await leagueEvents.create(body)).event;
      if (photo) await leagueEvents.uploadPhoto(e.id, photo);
      onSaved(e);
    } catch (x) { setErr(E(x)); } finally { setBusy(false); }
  };
  return <Panel title={prev ? prev.title : L("ev.new")} onClose={onClose} testId="event-form">
    <p className="lg-note">{L("ev.f.note")}</p>
    <form className="lg-form" onSubmit={(ev) => { ev.preventDefault(); void save(); }}>
      <label className="third">{L("ev.f.kind")}<select value={f.kind} onChange={set("kind")}>{EVENT_KINDS.map((k) => <option key={k} value={k}>{L(`ek.${k}` as LeagueKey)}</option>)}</select></label>
      <label className="third">{L("o.discipline")}<select value={f.discipline} onChange={set("discipline")}>{DISCIPLINES.map((d) => <option key={d} value={d}>{L(`d.${d}` as LeagueKey)}</option>)}</select></label>
      <label className="third">{L("ev.f.format")}<select value={f.format} onChange={set("format")} data-testid="ev-format">{(["onsite", "online", "hybrid"] as const).map((x) => <option key={x} value={x}>{L(`ef.${x}` as LeagueKey)}</option>)}</select></label>
      <label className="wide">{L("ev.f.title")}<input value={f.title} maxLength={100} onChange={set("title")} data-testid="ev-title" /></label>
      <label className="wide">{L("ev.f.summary")}<textarea rows={2} maxLength={300} value={f.summary} onChange={set("summary")} data-testid="ev-summary" /></label>
      <label className="wide">{L("ev.f.description")}<textarea rows={5} maxLength={3000} value={f.description} onChange={set("description")} data-testid="ev-description" /></label>
      <label className="wide">{L("ev.f.details")}<textarea rows={3} maxLength={1200} value={f.details} onChange={set("details")} /></label>
      <label className="wide">{L("ev.f.programme")}<textarea rows={4} maxLength={1500} value={f.programme} onChange={set("programme")} /></label>
      <label className="third">{L("ev.f.day")}<input type="date" value={f.day} onChange={set("day")} data-testid="ev-day" /></label>
      <label className="third">{L("ev.f.start")}<input type="time" value={f.startTime} onChange={set("startTime")} data-testid="ev-start" /></label>
      <label className="third">{L("ev.f.zone")}<select value={f.timeZone} onChange={set("timeZone")}>{[...Object.keys(ZONES), "UTC"].map((z) => <option key={z} value={z}>{zoneLong(z)}</option>)}</select></label>
      <label className="third">{L("ev.f.endDay")}<input type="date" value={f.endDay} min={f.day} onChange={set("endDay")} /></label>
      <label className="third">{L("ev.f.end")}<input type="time" value={f.endTime} onChange={set("endTime")} data-testid="ev-end" /></label>
      <label className="third">{L("ev.f.until")}<input type="date" value={f.registrationUntil} max={f.day} onChange={set("registrationUntil")} /></label>
      {f.format !== "online" && <><label>{L("o.city")}<input value={f.city} maxLength={60} onChange={set("city")} data-testid="ev-city" /></label>
        <label>{L("ev.f.place")}<input value={f.place} maxLength={160} onChange={set("place")} /></label></>}
      {f.format !== "onsite" && <label className="wide">{L("ev.f.online")}<input type="url" value={f.onlineLink} placeholder="https://" onChange={set("onlineLink")} /></label>}
      <label className="third">{L("ev.f.capacity")}<input inputMode="numeric" value={f.capacity} onChange={set("capacity")} data-testid="ev-capacity" /></label>
      <label className="third">{L("o.minAge")}<select value={f.minAge} onChange={set("minAge")}><option value="0">{L("ev.ageAny")}</option><option value="14">14+</option><option value="16">16+</option><option value="18">18+</option></select></label>
      <label className="third">{L("ev.f.link")}<input type="url" value={f.link} placeholder="https://" onChange={set("link")} /></label>
      {who?.moderator && <label className="wide">{L("ev.f.organizer")}<input value={f.organizer} maxLength={80} onChange={set("organizer")} data-testid="ev-organizer" /></label>}
      <label className="third" data-testid="ev-skin">{L("ev.f.skin")}<select value={f.skin} onChange={set("skin")}>
        <option value="">{L("ev.skinPersonal")}</option>
        {(Object.keys(SKINS) as SkinId[]).map((s) => <option key={s} value={s}>{SKINS[s]!.name}</option>)}
      </select></label>
      {canCompete && <fieldset className="wide lg-roles-pick" data-testid="ev-competition">
        <legend>{L("cmp.h")}</legend>
        <label className="lg-check"><input type="checkbox" checked={competitionOn} onChange={(x) => setCompetitionOn(x.target.checked)} data-testid="ev-competition-on" /> {L("cmp.on")}</label>
        {competitionOn && <>
          <label className="lg-check"><input type="checkbox" checked={ranking} onChange={(x) => setRanking(x.target.checked)} /> {L("cmp.rankingOn")}</label>
          <label className="wide">{L("cmp.criteria")}<textarea rows={3} value={f.criteria} onChange={set("criteria")} placeholder={L("cmp.criteriaPh")} /></label>
          <label className="wide">{L("cmp.prizes")}<textarea rows={3} value={f.prizes} onChange={set("prizes")} placeholder={L("cmp.prizesPh")} /></label>
        </>}
      </fieldset>}
      <label className="wide">{L("ev.f.photo")}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(ev) => setPhoto(ev.target.files?.[0] ?? null)} data-testid="ev-photo" /></label>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="lg-actions"><button type="submit" disabled={busy || !f.title.trim() || !f.day || !f.startTime} data-testid="ev-save">{L("ev.f.save")}</button><button type="button" className="ghost" onClick={onClose}>{L("c.cancel")}</button></div>
    </form>
  </Panel>;
}

// ------------------------------------------------------------- around the app
/** A teacher's queue: learners' sign-ups. The place is already held; this lets the organiser see them. */
export function EventsModeration({ who }: { who: LeagueMe }) {
  const { L, E } = useLeagueText();
  const [list, setList] = useState<SignupToConfirm[]>([]);
  const [err, setErr] = useState("");
  const load = useCallback(() => { if (who.teacher) leagueEvents.toConfirm().then((r) => setList(r.signups)).catch((e) => setErr(E(e))); }, [who.teacher]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  if (!who.teacher) return null;
  const decide = (id: string, ok: boolean) => { setErr(""); leagueEvents.confirm(id, ok).then(load).catch((e) => setErr(E(e))); };
  return <section className="lg">
    <h2 style={{ margin: 0 }}>{L("m.signups")}</h2>
    <p className="muted" style={{ margin: 0 }}>{L("m.signupsLead")}</p>
    {err && <p className="err" role="alert">{err}</p>}
    {list.length === 0 ? <p className="lg-none">{L("m.none")}</p> : list.map((s) => <div key={s.id} className="lg-block" data-testid="confirm-signup">
      <strong>{s.learner} → <a href={`#/league/events/${s.event.id}`}>{s.event.title}</a></strong>
      <small>{whenText(s.event)} · {whereText(s.event, L)} · {s.event.organizer}</small>
      <div className="lg-actions">
        <button type="button" onClick={() => decide(s.id, true)} data-testid="confirm-signup-yes">{L("m.confirmYes")}</button>
        <button type="button" className="ghost" onClick={() => decide(s.id, false)}>{L("m.confirmNo")}</button>
      </div>
    </div>)}
  </section>;
}

/** The next few events, for the first page. */
export function UpcomingEvents({ limit = 3 }: { limit?: number }) {
  const { L } = useLeagueText();
  const [list, setList] = useState<LeagueEvent[]>([]);
  useEffect(() => { leagueEvents.list().then((r) => setList(r.events.slice(0, limit))).catch(() => setList([])); }, [limit]);
  if (!list.length) return null;
  return <section>
    <div className="mv-sec-head"><h2>{L("l.eventsH")}</h2><a href="#/league/events">{L("ev.h")} →</a></div>
    <div className="lg-grid ev-cards">{list.map((e) => <EventCard key={e.id} e={e} />)}</div>
  </section>;
}
