/**
 * One card frame for everything a learner owns, three families with a clear
 * badge — so it is obvious what a card MEANS:
 *   Knowledge — a signed card: what you know. Never spent.
 *   Item      — a battle consumable: spent when used.
 *   Companion — a pet: grows when you review on time.
 */
import { useEffect, useState, type ReactNode } from "react";
import { get } from "./api";
import { Icon, type IconName } from "./icons";

export type CardFamily = "knowledge" | "item" | "companion";
const FAMILY: Record<CardFamily, { label: string; icon: IconName; note: string }> = {
  knowledge: { label: "Знание", icon: "book", note: "Подписано · не расходуется" },
  item: { label: "Предмет", icon: "potion", note: "Расходуется в бою" },
  companion: { label: "Питомец", icon: "paw", note: "Растёт благодаря повторению" },
};

export function GameCard({ family, title, art, meta, children, rarity, dim }: {
  family: CardFamily; title: string; art: ReactNode; meta?: ReactNode; children?: ReactNode; rarity?: string; dim?: boolean;
}) {
  const f = FAMILY[family];
  return <article className={`gcard fam-${family}${rarity ? ` rarity-${rarity}` : ""}${dim ? " dim" : ""}`}>
    <span className="gcard-badge" title={f.note}><Icon name={f.icon} size={13} />{f.label}</span>
    <div className="gcard-art">{art}</div>
    <b className="gcard-title">{title}</b>
    {meta && <small className="gcard-meta">{meta}</small>}
    {children}
  </article>;
}

type ItemCard = { id: string; kind: "potion" | "shield" | "insight"; courseId: string; courseTitle: string; title: string; effect: string; howToGet: string; count: number };
type CompanionCard = { id: string; name: string; stage: "egg" | "baby" | "adult" | "legendary"; resting: boolean; courseId: string; lessonTitle: string; hue: number; note: string };
const ITEM_ICON: Record<ItemCard["kind"], IconName> = { potion: "potion", shield: "shield", insight: "insight" };
const STAGE_SIZE: Record<CompanionCard["stage"], number> = { egg: 34, baby: 44, adult: 54, legendary: 62 };

export function Deck() {
  const [d, setD] = useState<{ items: ItemCard[]; companions: CompanionCard[] } | null>(null);
  const [tab, setTab] = useState<"items" | "companions">("items");
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { get<{ items: ItemCard[]; companions: CompanionCard[] }>("/me/deck").then(setD).catch(() => setD({ items: [], companions: [] })); }, []);
  if (!d) return null;
  const byCourse = [...new Set(d.items.map((i) => i.courseId))];
  return <section className="deck" data-testid="deck">
    <div className="deck-tabs" role="tablist">
      <button type="button" role="tab" aria-selected={tab === "items"} className={tab === "items" ? "on" : ""} onClick={() => setTab("items")}><Icon name="potion" size={16} />Предметы</button>
      <button type="button" role="tab" aria-selected={tab === "companions"} className={tab === "companions" ? "on" : ""} onClick={() => setTab("companions")}><Icon name="paw" size={16} />Питомцы <span className="muted">{d.companions.length}</span></button>
    </div>
    {tab === "items" && (byCourse.length ? byCourse.map((cid) => {
      const list = d.items.filter((i) => i.courseId === cid);
      return <div key={cid} className="album-section">
        {byCourse.length > 1 && <h3>{list[0]!.courseTitle}</h3>}
        <div className="album-grid">{list.map((i) => <button type="button" key={i.id} className="gcard-btn" onClick={() => setOpen(open === i.id ? null : i.id)} aria-expanded={open === i.id}>
          <GameCard family="item" title={i.title} dim={i.count === 0} art={<Icon name={ITEM_ICON[i.kind]} size={44} />}
            meta={i.count > 0 ? `× ${i.count}` : "пока нет"}>
            <small className="gcard-text">{open === i.id ? (i.count > 0 ? i.effect : i.howToGet) : i.effect}</small>
          </GameCard>
        </button>)}</div>
      </div>;
    }) : <p className="muted">Запишитесь на курс, чтобы получать предметы для боёв.</p>)}
    {tab === "companions" && (d.companions.length
      ? <div className="album-grid">{d.companions.map((p) => <GameCard key={p.id} family="companion" title={p.name}
          art={<span className="gcard-pet" style={{ background: `hsl(${p.hue} 70% 88%)`, color: `hsl(${p.hue} 55% 35%)` }}><Icon name="paw" size={STAGE_SIZE[p.stage]} /></span>}
          meta={`${({egg:"яйцо",baby:"детёныш",adult:"взрослый",legendary:"легендарный"} as Record<string,string>)[p.stage]}${p.resting ? " · отдыхает" : ""}`}>
          <small className="gcard-text">{p.lessonTitle ? `${p.lessonTitle}. ` : ""}{p.note}</small>
        </GameCard>)}</div>
      : <p className="muted">Завершите урок и повторите карточки — тогда появится ваш первый питомец.</p>)}
  </section>;
}
