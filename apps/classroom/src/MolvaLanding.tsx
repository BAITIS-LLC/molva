/**
 * МОЛВА — the first page of the league build.
 *
 * What a visitor has to learn here: what the league is, the three things it adds to
 * the courses (practice from studios, jobs, the showcase), and where a member and a
 * partner each sign in. The numbers are live (GET /league/summary, public); the
 * showcase shows the members' newest published work, the partners section names
 * the organisations that are already with the league.
 *
 * The hero illustration is drawn here as SVG in the league's dusk palette; the
 * small switcher in its corner lets a visitor see the whole world in another
 * skin before signing in (ADR-SKINS: the choice stays in this browser).
 */
import { useEffect, useState } from "react";
import { get } from "./api";
import { HELP_CATEGORIES, league, PERSON_KINDS, type LeagueSummary, type Person, type Project } from "./leagueApi";
import { DISCIPLINES, useLeagueText, type LeagueKey } from "./leagueText";
import { UpcomingEvents } from "./LeagueEvents";
import { DEMO_HREF, IS_DEMO } from "./apiContext";
import { SiteEditorial, useSitePage } from "./siteContent";
import { SKINS, SKIN_IDS, setSkin, useSkin } from "./skin";
import { ProjectCover } from "./ProjectCover";
import { LeagueGeoMap as LandingMap } from "./LeagueLandingMap";

const pine = (x: number, y: number, h: number) =>
  `M${x} ${y - h}L${x + h * 0.2} ${y - h * 0.58}H${x + h * 0.1}L${x + h * 0.28} ${y - h * 0.24}H${x + h * 0.045}V${y}H${x - h * 0.045}V${y - h * 0.24}H${x - h * 0.28}L${x - h * 0.1} ${y - h * 0.58}H${x - h * 0.2}Z`;

/** Dusk over a valley: a low sun, four ridges, a river that keeps the light. */
function DuskValley({ label }: { label: string }) {
  const c = useSkin().valley;
  return <svg className="mv-hero-art" viewBox="0 0 1440 720" preserveAspectRatio="xMidYMid slice" role="img" aria-label={label}>
    <defs>
      <linearGradient id="mv-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={c.sky[0]} /><stop offset=".42" stopColor={c.sky[1]} /><stop offset=".74" stopColor={c.sky[2]} /><stop offset="1" stopColor={c.sky[3]} />
      </linearGradient>
      <radialGradient id="mv-glow" cx="0.56" cy="0.38" r="0.5">
        <stop offset="0" stopColor={c.glow[0]} stopOpacity=".9" /><stop offset=".45" stopColor={c.glow[1]} stopOpacity=".35" /><stop offset="1" stopColor={c.glow[1]} stopOpacity="0" />
      </radialGradient>
      <linearGradient id="mv-river" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={c.river[0]} /><stop offset="1" stopColor={c.river[1]} />
      </linearGradient>
    </defs>
    <rect width="1440" height="720" fill="url(#mv-sky)" />
    <rect width="1440" height="720" fill="url(#mv-glow)" />
    {/* long evening clouds */}
    <g fill={c.cloud} opacity=".42">
      <rect x="150" y="150" width="420" height="16" rx="8" /><rect x="260" y="182" width="250" height="12" rx="6" />
      <rect x="960" y="108" width="360" height="14" rx="7" /><rect x="1090" y="232" width="300" height="12" rx="6" /><rect x="60" y="262" width="210" height="10" rx="5" />
    </g>
    <circle cx="806" cy="262" r="118" fill={c.sun} />
    {/* birds */}
    <g fill="none" stroke={c.birds} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" opacity=".7">
      <path d="M512 248l14 9 14-9" /><path d="M562 224l11 7 11-7" /><path d="M460 276l10 6 10-6" />
    </g>
    <path fill={c.ridges[0]} d="M0 420C120 372 220 396 330 364S520 300 640 348s180 58 300 12 220-58 340-12 120 30 160 12V720H0Z" />
    <path fill={c.ridges[1]} d="M0 492C140 444 260 468 380 428S600 380 720 438s180 60 320 12 240-48 400 10V720H0Z" />
    {/* the river: widest where it is nearest */}
    <path fill="url(#mv-river)" d="M826 452c38 30-92 46-58 88s150 58 86 120-196 60-196 60h258s120-64 96-128-150-64-128-100 20-36-58-40Z" opacity=".95" />
    <path fill={c.ridges[2]} d="M0 584c160-50 300-30 460-58s240 62 400 42 380-78 580-10V720H0Z" />
    <g fill={c.ridges[2]}>
      <path d={pine(206, 548, 70)} /><path d={pine(252, 540, 52)} /><path d={pine(1196, 528, 78)} /><path d={pine(1250, 536, 56)} /><path d={pine(1304, 546, 44)} />
    </g>
    <path fill={c.ridges[3]} d="M0 652c200-40 380-10 560-20s420 50 880-10V720H0Z" />
    <g fill={c.ridges[3]}>
      <path d={pine(88, 660, 190)} /><path d={pine(168, 656, 128)} /><path d={pine(26, 664, 120)} />
      <path d={pine(1366, 650, 210)} /><path d={pine(1290, 654, 136)} /><path d={pine(1420, 660, 120)} />
    </g>
    {/* light breaking into pixels: the league's craft */}
    <g fill={c.pixels}>
      <rect x="946" y="196" width="14" height="14" opacity=".9" /><rect x="980" y="168" width="10" height="10" opacity=".75" />
      <rect x="1016" y="212" width="8" height="8" opacity=".6" /><rect x="972" y="236" width="8" height="8" opacity=".7" /><rect x="1046" y="176" width="6" height="6" opacity=".5" />
    </g>
  </svg>;
}

/** The skin switcher for visitors: the world's words and colours change at once,
 *  and the choice stays in this browser until an account carries it. */
function SkinTry({ label }: { label: string }) {
  const skin = useSkin();
  return <div className="mv-skin-try" role="group" aria-label={label}>
    {SKIN_IDS.map((id) => <button key={id} type="button" className={skin.id === id ? "on" : ""}
      aria-pressed={skin.id === id} data-testid={`mv-skin-${id}`} onClick={() => setSkin(id)}>{SKINS[id]!.name}</button>)}
  </div>;
}

export function MolvaLanding({ signedIn, onLogin }: { signedIn: boolean; onLogin: (me: any) => void }) {
  const { L } = useLeagueText();
  const { field } = useSitePage("home");
  const [sum, setSum] = useState<LeagueSummary | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [show, setShow] = useState<Project[]>([]);
  const [next, setNext] = useState("");
  useEffect(() => {
    league.summary().then(setSum).catch(() => setSum(null));
    league.people().then((r) => setPeople(r.people)).catch(() => setPeople([]));
    // members' work is for signed-in members (league.ts keeps /league/showcase behind
    // the session); guests see the number in the door above
    if (!signedIn) return;
    league.showcase().then((r) => setShow(r.projects.filter((p) => p.status === "published").slice(0, 3))).catch(() => setShow([]));
  }, [signedIn]);
  // for a signed-in visitor the door names the next step on the hero's route
  useEffect(() => {
    if (!signedIn) return;
    get<{ map: { arcs: { nodes: { title: string; state: string }[] }[] } | null }>("/me/map")
      .then((r) => { const cur = r.map?.arcs.flatMap((a) => a.nodes).find((n) => n.state === "current"); setNext(cur?.title ?? ""); })
      .catch(() => {});
  }, [signedIn]);
  const n = (v: number | undefined) => (v === undefined ? "—" : String(v));
  const doors = [
    { href: "#/league/practice", title: L("board.practice.h"), text: L("l.practiceP"), num: sum ? sum.open.practice + sum.open.internship : undefined, unit: L("l.open") },
    { href: "#/league/jobs", title: L("board.jobs.h"), text: L("l.jobsP"), num: sum?.open.job, unit: L("l.open") },
    { href: "#/league/showcase", title: L("show.h"), text: L("l.showP"), num: sum?.projects, unit: L("l.projects") },
  ];
  return <div className="mv-land" data-testid="molva-landing">
    <section className="mv-hero">
      <DuskValley label={L("l.art")} />
      <SkinTry label={L("l.skinTry")} />
      <div className="mv-hero-in">
        <h1>{field("heroTitle", L("l.h"))}</h1>
        <p>{field("heroText", L("l.p"))}</p>
        <div className="mv-cta">
          {signedIn
            ? <><a className="main" href="#/dashboard" title={next || undefined} data-testid="mv-continue">{next ? L("l.continueTo", { title: next.slice(0, 64) }) : L("l.continue")}</a><a className="alt" href="#/league/showcase">{L("show.h")}</a></>
            : <><a className="main" href="#/login" data-testid="mv-member-signin">{L("l.member")}</a><a className="alt" href="#/partners" data-testid="mv-partner-signin">{L("l.partner")}</a></>}
          {!IS_DEMO && <a className="alt" href={DEMO_HREF} data-testid="mv-demo-entry">{L("l.demo")}</a>}
          {!IS_DEMO && <a className="alt" href="#/league/about" data-testid="mv-about-entry">{L("l.aboutLink")}</a>}
        </div>
      </div>
    </section>

    <section className="mv-three" aria-label={L("nav.practice")}>
      {doors.map((d) => <a key={d.href} className="mv-door" href={d.href}>
        <span className="mv-num">{n(d.num)}</span>
        <em>{d.unit}</em>
        <b>{d.title}</b>
        <span>{d.text}</span>
      </a>)}
    </section>

    {show.length > 0 && <section aria-labelledby="mv-show-title">
      <div className="mv-sec-head"><h2 id="mv-show-title">{L("l.showH")}</h2><a href="#/league/showcase">{L("l.all")} →</a></div>
      <div className="lg-grid mv-showcase">
        {show.map((p) => <a key={p.id} className="lg-card lg-project mv-show-card" href="#/league/showcase" data-testid="landing-project">
          <ProjectCover seed={p.id} discipline={p.discipline} />
          <div className="lg-tags">
            <span className="badge">{L(`d.${(DISCIPLINES as readonly string[]).includes(p.discipline) ? p.discipline : "other"}` as LeagueKey)}</span>
            <span className="badge">{p.year}</span>
          </div>
          <h3>{p.title}</h3>
          <p className="lg-org">{p.author.name}{p.team ? ` · ${p.team}` : ""}</p>
        </a>)}
      </div>
    </section>}

    <section>
      <h2>{field("howTitle", L("l.howH"))}</h2>
      <ol className="mv-how">
        <li><b>{field("stepOneTitle", L("l.how1"))}</b><span>{field("stepOneText", L("l.how1p"))}</span></li>
        <li><b>{field("stepTwoTitle", L("l.how2"))}</b><span>{field("stepTwoText", L("l.how2p"))}</span></li>
        <li><b>{field("stepThreeTitle", L("l.how3"))}</b><span>{field("stepThreeText", L("l.how3p"))}</span></li>
      </ol>
      <div className="mv-about-link">
        <p>{L("l.aboutLead")}</p>
        <a href="#/league/about">{L("l.aboutLink")} <span aria-hidden="true">→</span></a>
      </div>
    </section>

    <section className="mv-map-section" aria-labelledby="mv-map-title">
      <div className="mv-sec-head"><h2 id="mv-map-title">{L("l.geoH")}</h2><a href="#/league/about">{L("l.all")} →</a></div>
      <LandingMap />
    </section>

    <UpcomingEvents />

    <section>
      <div className="mv-sec-head"><h2>{field("helpTitle", L("h.h"))}</h2><a href="#/league/help">{L("l.all")} →</a></div>
      <div className="mv-help">
        {HELP_CATEGORIES.map((c, i) => <a key={c} href={`#/league/help?c=${c}`} className="mv-help-tile">
          <span className="mv-help-n">{String(i + 1).padStart(2, "0")}</span>
          <b>{L(`hc.${c}` as LeagueKey)}</b>
        </a>)}
      </div>
    </section>

    {people.length > 0 && <section>
      <div className="mv-sec-head"><h2>{field("peopleTitle", L("pp.h"))}</h2><a href="#/league/people">{L("l.all")} →</a></div>
      <div className="mv-people">
        {PERSON_KINDS.map((k) => {
          const of = people.filter((p) => p.kind === k);
          return of.length === 0 ? null : <a key={k} href={`#/league/people?k=${k}`} className="mv-people-col">
            <em>{L(`pk.${k}` as LeagueKey)}</em>
            {of.slice(0, 3).map((p) => <span key={p.id}><b>{p.name}</b><small>{p.role}</small></span>)}
          </a>;
        })}
      </div>
    </section>}

    <section className="mv-partners" aria-labelledby="mv-partners-title">
      <h2 id="mv-partners-title">{L("l.partnersH")}</h2>
      {sum && sum.partners.length > 0 && <p className="mv-partner-names" data-testid="landing-partners">
        {sum.partners.map((p) => <span key={p.name}><b>{p.name}</b><small>{p.city}</small></span>)}
      </p>}
      <a className="mv-partner-button" href="#/partners">{L("l.become")}</a>
    </section>

    <SiteEditorial pageId="home" />
  </div>;
}
