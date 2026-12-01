import { HeroModelPicker } from "./HeroModelPicker";
/**
 * V-12 My hero — the hero's paper doll with gear earned only by learning.
 * Doll in the middle, the ten wear slots around it, the bag of found items,
 * «not found yet — how to get it», titles, the trophy wall (bosses from the
 * collection) and the private stats. No shop, no trading, no chance.
 * Teammates only ever see the look (server-side), never this page.
 */
import { useEffect, useState } from "react";
import { useI18n } from "@saitory/i18n/react";
import { get, post, put } from "./api";
import { CollectibleCard, GameButton, HeroStats, SERVER_RARITY_TIER } from "./game";
import { Icon, type IconName } from "./icons";
import { GearIcon, HeroFigure, HeroPortrait, type GearVisuals, type PortraitLook } from "./heroart";
import { CreatureArt } from "./creatureart";
import { KnowledgeMerchantPanel } from "./MerchantCampfire";
import { Hint } from "./Hint";

type Wear = "head" | "armor" | "cloak" | "main" | "off" | "ring1" | "ring2" | "amulet" | "bracelet" | "earrings";
type Slot = "head" | "armor" | "cloak" | "main" | "off" | "ring" | "amulet" | "bracelet" | "earrings";
type Rule = { kind: string; n?: number; role?: string; creatureId?: string };
type Owned = { id: string; slot: Slot; visual: string; reasonKey: string; source: string; grantedAt: number; perk?: string; titleKey?: string };
type GearView = { owned: Owned[]; locked: { id: string; slot: Slot; rule: Rule }[]; loadout: { slots: Record<Wear, string | null>; title: string | null }; titles: string[]; fresh: string[] };
type CoopRole = "healer" | "guardian" | "scout" | "sage";
type SkillNodeView = {
  id: string;
  roleId: CoopRole;
  tier: 1 | 2 | 3;
  prerequisite: string | null;
  titleKey: string;
  descKey: string;
  titleEn: string;
  descEn: string;
  icon: IconName;
  unlocked: boolean;
  canUnlock: boolean;
};
type SkillTreeView = {
  roleId: CoopRole;
  unlockedNodes: string[];
  totalXp: number;
  totalPoints: number;
  availablePoints: number;
  roles: CoopRole[];
  nodes: SkillNodeView[];
};
const ROLE_ICONS: Record<CoopRole, IconName> = {
  healer: "heart",
  guardian: "shield",
  scout: "compass",
  sage: "book",
};

const LEFT: Wear[] = ["head", "earrings", "amulet", "armor", "cloak"];
const RIGHT: Wear[] = ["main", "off", "ring1", "ring2", "bracelet"];
const slotOf = (w: Wear): Slot => (w === "ring1" || w === "ring2" ? "ring" : w);
const CHAR_ICON: Record<string, IconName> = { accuracy: "star", speed: "bolt", persistence: "flame", attentiveness: "eye", creativity: "compass" };

/** How to earn it — the same sentence for a rule or a grant source. */
export function useRuleText() {
  const { t } = useI18n();
  const boss = (id: string) => { const k = `classroom.gear.boss.${id}`; const s = t(k); return s.startsWith("⟦") ? "" : s; };
  return (r: Rule): string => {
    switch (r.kind) {
      case "role": return t(`classroom.gear.rule.role.${r.role}`, { n: r.n ?? 0 });
      case "boss": { const name = r.creatureId && r.creatureId !== "*" ? boss(r.creatureId) : ""; return name ? t("classroom.gear.rule.boss", { boss: name }) : t("classroom.gear.rule.bossAny"); }
      default: return t(`classroom.gear.rule.${r.kind}`, { n: r.n ?? 0 });
    }
  };
}
const ruleOfSource = (src: string): Rule => {
  const [kind = "", a, b] = src.split(":");
  if (kind === "role") return { kind, role: a, n: Number(b) };
  if (kind === "boss") return { kind, creatureId: a };
  return { kind, n: a ? Number(a) : undefined };
};

/** A pale outline of what goes in an empty slot (instead of a dot that looked like a spinner). */
const SLOT_GHOST: Record<Wear, string> = {
  head: "headband:sand", earrings: "studs:sand", amulet: "pendant:sand", armor: "tunic:sand", cloak: "cloak:sand",
  main: "staff:sand", off: "shield:sand", ring1: "ring:sand", ring2: "ring:sand", bracelet: "bracer:sand",
};

export function Hero() {
  // one section at a time: the page used to stack bag, skills, shop, titles, 27 locked items and trophies
  const [tab, setTab] = useState<"bag" | "skills" | "shop" | "trophies">(() => { try { return (localStorage.getItem("hero_tab") as any) || "bag"; } catch { return "bag"; } });
  const pickTab = (k: typeof tab) => { setTab(k); try { localStorage.setItem("hero_tab", k); } catch { /* private mode */ } };
  const { t } = useI18n();
  const ruleText = useRuleText();
  const [v, setV] = useState<GearView | null>(null);
  const [hero, setHero] = useState<{ look: PortraitLook; chars: Record<string, number> } | null>(null);
  const [level, setLevel] = useState(0);
  const [trophies, setTrophies] = useState<{ id: string; title: string; artSvg?: string; unitId: string; rarity?: string }[]>([]);
  const [skills, setSkills] = useState<SkillTreeView | null>(null);
  const [wear, setWear] = useState<Wear | null>(null);     // selected slot (filters the bag)
  const [sel, setSel] = useState<string | null>(null);     // selected item (the card)
  const [err, setErr] = useState("");
  const [fresh, setFresh] = useState<string[]>([]);

  useEffect(() => {
    get<GearView>("/me/hero/gear").then((r) => { setV(r); setFresh(r.fresh.filter((id) => !["tunic_plain", "staff_wooden", "headband_cloth"].includes(id))); }).catch(() => setErr(t("classroom.gear.loadErr")));
    get<{ hero: { look: PortraitLook; chars: Record<string, number> } }>("/me/hero").then((r) => setHero(r.hero)).catch(() => {});
    get<{ level: number }>("/gamify").then((g) => setLevel(g.level)).catch(() => {});
    get<{ cards: { id: string; title: string; artSvg?: string; unitId: string; rarity?: string }[] }>("/me/collection").then((r) => setTrophies(r.cards.filter((c) => c.unitId?.startsWith("boss:")))).catch(() => {});
    get<SkillTreeView>("/hero/skills").then(setSkills).catch(() => {});
  }, []);

  const switchRole = (roleId: CoopRole) => {
    post<SkillTreeView>("/hero/skills/role", { roleId }).then((r) => { setSkills(r); setErr(""); }).catch(() => setErr(t("classroom.gear.err")));
  };
  const unlockNode = (nodeId: string) => {
    post<SkillTreeView>("/hero/skills/unlock", { nodeId }).then((r) => { setSkills(r); setErr(""); }).catch(() => setErr(t("classroom.gear.err")));
  };

  const send = (body: unknown) => put<GearView>("/me/hero/gear", body).then((r) => { setV(r); setErr(""); }).catch(() => setErr(t("classroom.gear.err")));
  if (!v) return <div className="hero-page"><p className="muted">{err || t("common.loading")}</p></div>;

  const byId = new Map(v.owned.map((o) => [o.id, o]));
  const worn: GearVisuals = Object.fromEntries(Object.entries(v.loadout.slots).flatMap(([w, id]) => (id && byId.get(id) ? [[w, byId.get(id)!.visual]] : [])));
  const name = (id: string) => t(`classroom.gear.item.${id}`);
  const wornIn = (id: string) => (Object.keys(v.loadout.slots) as Wear[]).find((w) => v.loadout.slots[w] === id) ?? null;
  const bag = v.owned.filter((o) => !wear || o.slot === slotOf(wear));
  const item = sel ? byId.get(sel) ?? null : null;

  const equip = (o: Owned) => {
    let target: Wear | null = wear && slotOf(wear) === o.slot ? wear : null;
    if (!target) target = o.slot === "ring" ? (!v.loadout.slots.ring1 ? "ring1" : !v.loadout.slots.ring2 ? "ring2" : "ring1") : o.slot;
    void send({ slot: target, itemId: o.id });
  };

  const slotBtn = (w: Wear) => {
    const id = v.loadout.slots[w]; const o = id ? byId.get(id) : undefined;
    return <button key={w} className={`hero-slot ${wear === w ? "sel" : ""} ${o ? "" : "empty"}`} aria-pressed={wear === w}
      title={`${t(`classroom.gear.slot.${w}`)}: ${o ? name(o.id) : t("classroom.gear.empty")}`}
      onClick={() => { setWear(wear === w ? null : w); if (o) setSel(o.id); pickTab("bag"); }}>
      <span className="hero-slot-ic">{o ? <GearIcon visual={o.visual} size={40} /> : <span className="hero-slot-ghost"><GearIcon visual={SLOT_GHOST[w]} size={36} /></span>}</span>
      <span className="hero-slot-txt"><span className="hero-slot-name">{t(`classroom.gear.slot.${w}`)}</span>
        <span className="hero-slot-item">{o ? name(o.id) : t("classroom.gear.empty")}</span></span>
    </button>;
  };

  return <div className="hero-page">
    <header className="hero-head">
      <div>
        <h1>{t("classroom.gear.h")}</h1>
        <p className="muted" style={{ margin: 0 }}>{t("classroom.gear.eyebrow")}</p>
        {v.loadout.title && <p className="hero-title-badge"><Icon name="crown" size={16} />{t(`classroom.gear.title.${v.loadout.title}`)}</p>}
      </div>
      <a className="home-link" href="#/dashboard"><Icon name="arrow" size={16} />{t("classroom.gear.back")}</a>
    </header>
    {fresh.length > 0 && <p className="hero-fresh" role="status"><Icon name="gem" size={18} />{t("classroom.gear.fresh", { items: fresh.map(name).join(", ") })}</p>}
    {err && <p className="err" role="alert">{err}</p>}

    {hero && <HeroModelPicker look={hero.look} onSaved={look => setHero({ ...hero, look })} />}
    {/* ---- the doll ---- */}
    <section className="hero-stage" aria-label={t("classroom.gear.dollH")}>
      <div className="hero-slots left">{LEFT.map(slotBtn)}</div>
      <div className="hero-doll">{hero && <HeroFigure look={hero.look} gear={worn} size={300} label={t("classroom.gear.dollH")} />}</div>
      <div className="hero-slots right">{RIGHT.map(slotBtn)}</div>
    </section>
    <p className="muted">{t("classroom.gear.looksOnly")}</p>

    <div className="hero-tabs" role="tablist" aria-label="Мой герой">
      {([["bag", "gem", "Предметы"], ["skills", "star", "Навыки"], ["shop", "sparkle", "Магазин"], ["trophies", "crown", "Трофеи"]] as const).map(([k, ic, label]) =>
        <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => pickTab(k)}><Icon name={ic} size={17} />{label}</button>)}
    </div>

    {/* ---- Proposal #5: JRPG Role Skill Tree ---- */}
    {tab === "skills" && !skills && <p className="muted">Выберите роль в бою, чтобы открыть дерево навыков.</p>}
    {tab === "skills" && skills && <section className="card hero-skill-tree" data-testid="hero-skill-tree" aria-label={t("classroom.skills.h")}>
      <div className="hero-bag-head">
        <div>
          <h2><Icon name={ROLE_ICONS[skills.roleId] ?? "star"} />{t("classroom.skills.h")} <Hint text={`Дерево навыков роли. ${t("classroom.skills.eyebrow")}. ${t("classroom.skills.sub")}`} /></h2>
        </div>
        <span className="pill" data-testid="skill-points-pill">
          <Icon name="star" size={16} />{t("classroom.skills.points", { avail: skills.availablePoints, total: skills.totalPoints })}
        </span>
      </div>
      <div className="chips" role="radiogroup" aria-label={t("classroom.skills.switchRole")} style={{ marginTop: 10, marginBottom: 14 }}>
        {skills.roles.map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            data-testid={`skill-role-${r}`}
            aria-checked={skills.roleId === r}
            className={`chip ${skills.roleId === r ? "sel" : ""}`}
            onClick={() => switchRole(r)}
          >
            <Icon name={ROLE_ICONS[r]} size={15} /> {t(`classroom.raid.role.${r}`)}
          </button>
        ))}
      </div>
      <div className="home-cards" role="list">
        {skills.nodes
          .filter((n) => n.roleId === skills.roleId)
          .sort((a, b) => a.tier - b.tier)
          .map((n) => {
            const titleText = t(n.titleKey).startsWith("⟦") ? n.titleEn : t(n.titleKey);
            const descText = t(n.descKey).startsWith("⟦") ? n.descEn : t(n.descKey);
            const prereqDone = n.prerequisite === null || skills.unlockedNodes.includes(n.prerequisite);
            return (
              <div
                key={n.id}
                role="listitem"
                data-testid={`skill-node-${n.id}`}
                className={`card ${n.unlocked ? "worn" : ""}`}
                style={{
                  border: n.unlocked ? "2px solid var(--accent, #d97706)" : "1px solid rgba(128,128,128,0.28)",
                  padding: 14,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <span className="pill"><Icon name={n.icon} size={15} /> {t("classroom.skills.tier", { tier: n.tier })}</span>
                    {n.unlocked && <span className="pill"><Icon name="tick" size={14} /> {t("classroom.skills.unlocked")}</span>}
                  </div>
                  <h3 style={{ margin: "8px 0 4px" }}>{titleText} <Hint text={descText} /></h3>
                </div>
                <div style={{ marginTop: 8 }}>
                  {n.unlocked ? (
                    <span className="muted"><Icon name="tick" size={14} /> {t("classroom.skills.unlocked")}</span>
                  ) : n.canUnlock ? (
                    <GameButton
                      variant="primary"
                      icon="star"
                      data-testid={`unlock-skill-${n.id}`}
                      onClick={() => unlockNode(n.id)}
                    >
                      {t("classroom.skills.unlock")}
                    </GameButton>
                  ) : !prereqDone ? (
                    <span className="muted"><Icon name="lock" size={14} /> {t("classroom.skills.needPrereq", { tier: n.tier - 1 })}</span>
                  ) : (
                    <span className="muted"><Icon name="lock" size={14} /> {t("classroom.skills.noPoints")}</span>
                  )}
                </div>
              </div>
            );
          })}
      </div>
    </section>}

    {tab === "shop" && <KnowledgeMerchantPanel />}

    {tab === "bag" && <div className="hero-grid">
      {/* ---- the bag ---- */}
      <section className="card hero-bag">
        <div className="hero-bag-head">
          <h2><Icon name="gem" />{t("classroom.gear.bag", { n: v.owned.length })}</h2>
          {wear && <button className="chip sel" onClick={() => setWear(null)}>{t(`classroom.gear.slot.${wear}`)} <Icon name="cross" size={14} /></button>}
        </div>
        <div className="hero-bag-grid" role="list">
          {bag.map((o) => <button key={o.id} role="listitem" className={`hero-cell ${sel === o.id ? "sel" : ""} ${wornIn(o.id) ? "worn" : ""}`} onClick={() => setSel(o.id)} title={name(o.id)}>
            <GearIcon visual={o.visual} size={48} label={name(o.id)} />
            {wornIn(o.id) && <span className="hero-cell-worn"><Icon name="tick" size={12} /></span>}
          </button>)}
          {bag.length === 0 && <p className="muted">{t("classroom.gear.bagEmpty")}</p>}
        </div>

        {item && <div className="hero-card" aria-live="polite">
          <span className="hero-card-ic"><GearIcon visual={item.visual} size={72} /></span>
          <div>
            <h3>{name(item.id)}</h3>
            <p className="muted">{t(`classroom.gear.slot.${item.slot === "ring" ? "ring1" : item.slot}`)}{wornIn(item.id) ? ` · ${t("classroom.gear.worn")}` : ""}</p>
            <p className="hero-card-why"><Icon name="flag" size={16} />{t("classroom.gear.earnedFor", { what: ruleText(ruleOfSource(item.source)) })}</p>
            {item.perk && <p className="hero-card-perk"><Icon name={item.perk === "potion_weekly" ? "potion" : "insight"} size={16} />{t(`classroom.gear.perk.${item.perk}`)}</p>}
            {item.titleKey && <p className="hero-card-perk"><Icon name="crown" size={16} />{t("classroom.gear.givesTitle", { title: t(`classroom.gear.title.${item.titleKey}`) })}</p>}
            <div className="hero-card-act">
              {wornIn(item.id)
                ? <GameButton variant="quiet" icon="cross" onClick={() => void send({ slot: wornIn(item.id), itemId: null })}>{t("classroom.gear.unequip")}</GameButton>
                : <GameButton variant="primary" icon="tick" onClick={() => equip(item)}>{t("classroom.gear.equip")}</GameButton>}
            </div>
          </div>
        </div>}
      </section>

      {/* ---- titles + private stats ---- */}
      <div className="hero-side">
        <section className="card hero-titles">
          <h2><Icon name="crown" />{t("classroom.gear.titles")}</h2>
          {v.titles.length === 0 ? <p className="muted">{t("classroom.gear.titlesNone")}</p>
            : <div className="chips" role="radiogroup" aria-label={t("classroom.gear.titles")}>
              <button role="radio" aria-checked={!v.loadout.title} className={`chip ${!v.loadout.title ? "sel" : ""}`} onClick={() => void send({ title: null })}>{t("classroom.gear.noTitle")}</button>
              {v.titles.map((k) => <button key={k} role="radio" aria-checked={v.loadout.title === k} className={`chip ${v.loadout.title === k ? "sel" : ""}`} onClick={() => void send({ title: k })}>{t(`classroom.gear.title.${k}`)}</button>)}
            </div>}
        </section>
        {hero && <HeroStats alias={t("classroom.squad.you")} level={level} avatar={<HeroPortrait look={hero.look} size={40} />}
          stats={Object.entries(hero.chars).map(([k, n]) => ({ name: t(`classroom.home.char.${k}`), icon: CHAR_ICON[k] ?? "star", value: n }))} />}
        <a className="card hero-pets" href="#/review"><Icon name="paw" />{t("classroom.gear.pets")}<Icon name="arrow" size={16} /></a>
      </div>
    </div>}

    {/* ---- not found yet ---- */}
    {tab === "trophies" && v.locked.length > 0 && <details className="card hero-locked">
      <summary><h2><Icon name="lock" />{t("classroom.gear.notFound", { n: v.locked.length })}</h2></summary>
      <ul className="hero-locked-list">
        {v.locked.map((l) => <li key={l.id}>
          <span className="hero-locked-ic"><Icon name="lock" size={18} /></span>
          <span><b>{name(l.id)}</b> <span className="muted">· {t(`classroom.gear.slot.${l.slot === "ring" ? "ring1" : l.slot}`)}</span><br />{ruleText(l.rule)}</span>
        </li>)}
      </ul>
    </details>}

    {/* ---- trophy wall ---- */}
    {tab === "trophies" && <section className="hero-trophies">
      <h2><Icon name="swords" />{t("classroom.gear.trophies")}</h2>
      {trophies.length === 0 ? <p className="muted">{t("classroom.gear.trophiesNone")}</p>
        : <div className="home-cards">{trophies.map((c) => <CollectibleCard key={c.id} title={c.title} idea={t("classroom.gear.trophyIdea")}
          // the server's rarity (boss trophies are «epic»), not a hard-coded «legendary»
          rarity={SERVER_RARITY_TIER[c.rarity ?? ""] ?? "common"} label={t(`classroom.rarity.${SERVER_RARITY_TIER[c.rarity ?? ""] ? c.rarity : "common"}`)}
          picture={<CreatureArt creatureId={c.unitId.slice(5)} name={c.title} size={160} won />} />)}</div>}
    </section>}
  </div>;
}
