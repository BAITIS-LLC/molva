/**
 * Course card albums: what you found, what is still waiting, and where to look.
 * Found slots show the card; empty slots are silhouettes with a hint; secrets
 * stay "???" until found.
 */
import { useEffect, useState } from "react";
import { get } from "./api";
import { useI18n } from "@saitory/i18n/react";
import { Icon, type IconName } from "./icons";
import { GameCard } from "./Deck";

type Card = { cardId: string; title: string; rarity: string; activationLevel: number; mastery: number; artSvg: string };
type Slot = {
  unitId: string; kind: "lesson" | "battle" | "trophy" | "secret"; title: string; hint: string; found: boolean; card?: Card;
  titleKey?: string; hintKey?: string; vars?: Record<string, string>;
};
type Album = { courseId: string; title: string; sections: { id: Slot["kind"]; title: string; slots: Slot[] }[]; found: number; total: number; secretsFound: number; secretsTotal: number; extras: Card[] };
type AlbumSummary = { courseId: string; title: string; found: number; total: number; secretsFound: number; secretsTotal: number };

const KIND_ICON: Record<Slot["kind"], IconName> = { lesson: "book", battle: "swords", trophy: "crown", secret: "sparkle" };
const svgUri = (art: string) => art.startsWith("data:image/") ? art : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(art)}`;

/** Slot label: when the server sent an i18n key (trophy wording, ADR-SKINS §3) the
 *  client renders it; the raw title is the fallback (a boss's proper noun). */
function slotLabel(x: Slot, t: (k: string, p?: Record<string, string | number>) => string): string {
  return x.titleKey ? t(x.titleKey, x.vars) : x.title;
}

function AlbumCard({ c, label }: { c: Card; label?: string }) {
  const { t } = useI18n();
  return <GameCard family="knowledge" title={label ?? c.title} rarity={c.rarity}
    art={c.artSvg ? <img src={svgUri(c.artSvg)} alt="" loading="lazy" /> : <Icon name="gem" size={28} />}
    meta={`${t(`classroom.rarity.${c.rarity}`)} · ур. ${c.activationLevel}`} />;
}

function AlbumView({ courseId, onBack }: { courseId: string; onBack: () => void }) {
  const { t } = useI18n();
  const [a, setA] = useState<Album | null>(null);
  const [tip, setTip] = useState<string | null>(null);
  useEffect(() => { get<{ album: Album }>(`/me/albums/${encodeURIComponent(courseId)}`).then((r) => setA(r.album)).catch(() => setA(null)); }, [courseId]);
  if (!a) return <p className="muted" role="status">Загрузка…</p>;
  return <section className="album" data-testid="album">
    <div className="album-head">
      <button type="button" className="album-back" onClick={onBack} aria-label="Все альбомы"><Icon name="back" size={20} /></button>
      <div><h2>{a.title}</h2><p className="muted">Карточек: {a.found} из {a.total} · секретов: {a.secretsFound} из {a.secretsTotal}</p></div>
    </div>
    <div className="track" role="progressbar" aria-valuemin={0} aria-valuemax={a.total} aria-valuenow={a.found}><div className="track-fill" style={{ width: `${Math.round(100 * a.found / Math.max(1, a.total))}%` }} /></div>
    {a.sections.map((s) => <div key={s.id} className="album-section">
      <h3><Icon name={KIND_ICON[s.id]} size={18} />{t(`classroom.album.section.${s.id}`)} <span className="muted">{s.slots.filter((x) => x.found).length}/{s.slots.length}</span></h3>
      <div className="album-grid">
        {s.slots.map((x) => x.found && x.card
          ? <AlbumCard key={x.unitId} c={x.card} label={slotLabel(x, t)} />
          : <button type="button" key={x.unitId} className={`album-slot kind-${x.kind}`} onClick={() => setTip(tip === x.unitId ? null : x.unitId)} aria-expanded={tip === x.unitId}>
            <span className="album-slot-ic"><Icon name={x.kind === "secret" ? "help" : KIND_ICON[x.kind]} size={24} /></span>
            <b>{slotLabel(x, t)}</b>
             <small>{tip === x.unitId ? (x.hintKey ? t(x.hintKey, x.vars) : x.hint) : t("classroom.album.notFound")}</small>
          </button>)}
      </div>
    </div>)}
    {a.extras.length > 0 && <div className="album-section">
       <h3><Icon name="gem" size={18} />Дополнительные находки <span className="muted">{a.extras.length}</span></h3>
      <div className="album-grid">{a.extras.map((c) => <AlbumCard key={c.cardId} c={c} />)}</div>
    </div>}
  </section>;
}

export function Albums() {
  const [list, setList] = useState<AlbumSummary[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { get<{ albums: AlbumSummary[] }>("/me/albums").then((r) => { setList(r.albums); if (r.albums.length === 1) setOpen(r.albums[0]!.courseId); }).catch(() => setList([])); }, []);
  if (!list) return null;
  if (!list.length) return <p className="muted">Запишитесь на курс, чтобы открыть альбом карточек.</p>;
  if (open) return <AlbumView courseId={open} onBack={() => setOpen(list.length > 1 ? null : open)} />;
  return <section className="album-list" data-testid="album-list">
    {list.map((a) => <button type="button" key={a.courseId} className="album-tile" onClick={() => setOpen(a.courseId)}>
      <span className="album-tile-ic"><Icon name="cards" size={26} /></span>
       <span className="album-tile-txt"><b>{a.title}</b><small>Карточек: {a.found} из {a.total} · секретов: {a.secretsFound}/{a.secretsTotal}</small>
        <span className="track"><span className="track-fill" style={{ width: `${Math.round(100 * a.found / Math.max(1, a.total))}%` }} /></span></span>
    </button>)}
  </section>;
}
