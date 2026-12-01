/**
 * The league's geography map (used on the landing and on «О Лиге»).
 *
 * Dependency-free SVG instead of a map library: the GeoJSON outline is one path
 * under a Web-Mercator projection, markers are projected points, view changes
 * are CSS transitions, pan/zoom is a camera transform over the view content.
 * Works in node-rendered tests (no window: narrow layout is desktop there).
 *
 * Three views, each deeper:
 *  - "ru" — the country: cities with the current base and plan points;
 *  - "moscow" — opened by clicking Moscow: the base, the Moscow video game
 *    cluster, university and studio venues (ADR: real venue names land in site
 *    content once approved; demo names follow the platform's convention);
 *  - "cluster" — opened by clicking the cluster: the real spaces of the Moscow
 *    video game cluster (Атриум, Киберарена, Мокап-студия, звук, Лекторий,
 *    Кинозал — the same data the About page ships) and the demo studios.
 * Schematics (Moscow ring, cluster layout) are schematic — the coordinates of
 * the real places are the message.
 */
import { useEffect, useRef, useState } from "react";
import russiaGeo from "./russia-geo.json";
import { useLeagueText, type LeagueKey } from "./leagueText";

type Status = "base" | "plan";
type VenueKind = "base" | "cluster" | "university" | "studio";
/** One map point: a city on the country view or a venue on the Moscow view.
 *  coords are [lat, lng]; all GeoJSON data is [lng, lat] (converted below). */
interface MapPoint { id: string; name: string; status: Status; coords: [number, number]; note: string; moscow?: boolean; kind?: VenueKind; link?: string }
/** A room of the Moscow cluster: real space, schematic placement. */
interface ClusterRoom { id: string; name: string; note: string; link: string; x: number; y: number; w: number; h: number }
/** A demo studio on the cluster map. */
interface ClusterStudio { id: string; name: string; note: string; x: number; y: number }

const CITIES: MapPoint[] = [
  { id: "moscow", name: "Москва · Сколково", status: "base", coords: [55.6988, 37.347], note: "действующая база + кластер, вузы и студии", moscow: true },
  { id: "rostov", name: "Ростов-на-Дону", status: "plan", coords: [47.2357, 39.7015], note: "план регионального направления" },
  { id: "kazan", name: "Казань", status: "plan", coords: [55.7961, 49.1064], note: "план регионального направления" },
  { id: "novosibirsk", name: "Новосибирск", status: "plan", coords: [55.0084, 82.9357], note: "план регионального направления" },
  { id: "vladivostok", name: "Владивосток", status: "plan", coords: [43.1155, 131.8855], note: "план регионального направления" },
];

/** Moscow venues: Skolkovo is the live base and the Moscow video game cluster is
 *  real (the About page ships its spaces); universities and studios are plans
 *  with demo placeholder names until the league approves the partnerships. */
const MOSCOW_VENUES: MapPoint[] = [
  { id: "skolkovo", name: "Сколково", status: "base", coords: [55.6988, 37.347], note: "действующая база лиги", kind: "base" },
  { id: "cluster", name: "Кластер видеоигр и анимации", status: "base", coords: [55.807, 37.588], note: "действующие пространства кластера — откройте карту кластера", kind: "cluster" },
  { id: "v-north", name: "Технический вуз севера (демо)", status: "plan", coords: [55.883, 37.576], note: "план: лектории и playtest-зал", kind: "university" },
  { id: "v-west", name: "Академия цифровых искусств (демо)", status: "plan", coords: [55.73, 37.49], note: "план: мастерские анимации и звука", kind: "university" },
  { id: "v-east", name: "Институт игровых дисциплин (демо)", status: "plan", coords: [55.79, 37.82], note: "план: геймджемы и защитные стенды", kind: "university" },
  { id: "s-center", name: "Студия инди-игр (демо)", status: "plan", coords: [55.755, 37.61], note: "план: наставники студий и разборы прототипов", kind: "studio" },
];

/** The real spaces of the Moscow video game cluster (same data as the About
 *  page ships with gamehubmoscow.ru links); placement on the plan is schematic. */
const CLUSTER_ROOMS: ClusterRoom[] = [
  { id: "atrium", name: "Атриум", note: "650 м² · до 1 500 человек: презентации, выставки и события на большом медиаэкране", link: "https://gamehubmoscow.ru/exhibition-zone", x: 80, y: 80, w: 400, h: 240 },
  { id: "cyber-arena", name: "Киберарена", note: "290 м² · 20 игровых ПК: турниры и трансляции", link: "https://gamehubmoscow.ru/cyberarena", x: 520, y: 80, w: 210, h: 160 },
  { id: "mocap", name: "Мокап-студия", note: "60 камер трекинга движения для захвата и цифрового контента", link: "https://gamehubmoscow.ru/mockup-studio", x: 520, y: 270, w: 210, h: 100 },
  { id: "recording", name: "Студия звукозаписи", note: "5 студий, включая подкастную: запись и сведение", link: "https://gamehubmoscow.ru/recording-studio", x: 520, y: 400, w: 210, h: 100 },
  { id: "lecture-hall", name: "Лекторий", note: "180 м² · до 110 человек: лекции и питч-сессии", link: "https://gamehubmoscow.ru/lecture-hall", x: 80, y: 350, w: 200, h: 150 },
  { id: "screening-room", name: "Кинозал", note: "Экран 8К · 25 мест: показы и цветокоррекция", link: "https://gamehubmoscow.ru/screening-hall", x: 300, y: 350, w: 190, h: 150 },
];

/** Demo studios inside the cluster: placeholders until the residency list is
 *  approved by the league. */
const CLUSTER_STUDIOS: ClusterStudio[] = [
  { id: "st-indie", name: "Студия инди-игр (демо)", note: "план: наставники студий и разборы прототипов", x: 770, y: 140 },
  { id: "st-anim", name: "Анимационная студия (демо)", note: "план: совместные короткометражки с классами", x: 790, y: 300 },
  { id: "st-sound", name: "Звуковая мастерская (демо)", note: "план: библиотеки звука и саунд-дизайн", x: 770, y: 450 },
];

/** A schematic Moscow ring — enough to frame the venues, not a real border.
 *  GeoJSON order, [lng, lat] like the Russia file. */
const MOSCOW_RING: [number, number][] = [
  [37.53, 55.915], [37.42, 55.905], [37.32, 55.86], [37.30, 55.82], [37.34, 55.78],
  [37.36, 55.73], [37.42, 55.68], [37.48, 55.62], [37.55, 55.58], [37.63, 55.56],
  [37.72, 55.58], [37.80, 55.62], [37.85, 55.68], [37.90, 55.74], [37.92, 55.80],
  [37.90, 55.85], [37.83, 55.90], [37.70, 55.925],
];

const W = 1000, H = 520, PAD = 14;
/** Web-Mercator y for a latitude, in «degree-like» units so x and y share a scale. */
const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * (180 / Math.PI);

type Projection = (lng: number, lat: number) => [number, number];
function fitProjection(points: [number, number][]): Projection {
  const xs = points.map(([lng]) => lng), ys = points.map(([, lat]) => mercY(lat));
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const scale = Math.min((W - 2 * PAD) / (maxX - minX), (H - 2 * PAD) / (maxY - minY));
  const offX = (W - scale * (maxX - minX)) / 2, offY = (H - scale * (maxY - minY)) / 2;
  return (lng, lat) => [offX + scale * (lng - minX), H - offY - scale * (mercY(lat) - minY)];
}

/** A projection whose window is the given bounds (the country path may exceed
 *  it — the svg clips; used so a narrow screen starts on the relevant part). */
function windowProjection(bounds: { minX: number; maxX: number; minY: number; maxY: number }): Projection {
  const scale = Math.min((W - 2 * PAD) / (bounds.maxX - bounds.minX), (H - 2 * PAD) / (bounds.maxY - bounds.minY));
  const offX = (W - scale * (bounds.maxX - bounds.minX)) / 2, offY = (H - scale * (bounds.maxY - bounds.minY)) / 2;
  return (lng, lat) => [offX + scale * (lng - bounds.minX), H - offY - scale * (mercY(lat) - bounds.minY)];
}

/** The GeoJSON MultiPolygon as one SVG path in the given projection. */
function ringsToPath(polygons: [number, number][][][], project: Projection): string {
  return polygons.map((polygon) => polygon.map((ring) => ring.map(([lng, lat], i) => {
    const [x, y] = project(lng, lat);
    return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ") + " Z")).flat().join(" ");
}

const RU_GEO = russiaGeo.features[0]!.geometry.coordinates as [number, number][][][];

interface RussiaShape { path: string; project: Projection }
let russiaCache: RussiaShape | null = null;
function russiaShape(): RussiaShape {
  if (russiaCache) return russiaCache;
  const all: [number, number][] = [];
  for (const polygon of RU_GEO)
    for (const ring of polygon) for (const [lng, lat] of ring) all.push([lng, lat]);
  const project = fitProjection(all);
  const path = ringsToPath(RU_GEO, project);
  russiaCache = { path, project };
  return russiaCache;
}

const MOSCOW_SHAPE: { path: string; project: Projection } = (() => {
  // venues keep the MapPoint order [lat, lng]; the fit needs [lng, lat]
  const venuePoints = MOSCOW_VENUES.map((v) => [v.coords[1], v.coords[0]] as [number, number]);
  const project = fitProjection([...MOSCOW_RING, ...venuePoints]);
  return { path: ringsToPath([[MOSCOW_RING]], project), project };
})();

/** Marker glyph by kind: the base a round orange pin, the cluster a diamond,
 *  a university a square, a studio a triangle; plan points stay grey. */
function PinGlyph({ kind }: { kind: VenueKind | undefined }) {
  if (kind === "cluster") return <rect className="mv-svg-pin-shape" x={-8} y={-8} width={16} height={16} rx={3} transform="rotate(45)" />;
  if (kind === "university") return <rect className="mv-svg-pin-shape" x={-6} y={-6} width={12} height={12} rx={2} />;
  if (kind === "studio") return <polygon className="mv-svg-pin-shape" points="0,-8 7,5 -7,5" />;
  return <circle className="mv-svg-pin-shape" r={7} />;
}

type View = "ru" | "moscow" | "cluster";
const LEADS: Record<View, LeagueKey> = {
  ru: "l.geoLead", moscow: "l.geoMoscowLead", cluster: "l.geoClusterLead",
};
const NOTES: Record<View, LeagueKey> = {
  ru: "l.geoPlanNote", moscow: "l.geoSchematic", cluster: "l.geoRoomsNote",
};

/** Camera: pan/zoom over the view content, reset on every view change. */
interface Cam { s: number; x: number; y: number }
const clampCam = (c: Cam): Cam => {
  const s = Math.min(6, Math.max(1, c.s));
  const minX = W * (1 - s), minY = H * (1 - s);
  return { s, x: Math.min(0, Math.max(minX, c.x)), y: Math.min(0, Math.max(minY, c.y)) };
};
const HOME: Cam = { s: 1, x: 0, y: 0 };

export function LeagueGeoMap({ cities = CITIES }: { cities?: MapPoint[] }) {
  const { L } = useLeagueText();
  const [view, setView] = useState<View>("ru");
  const [picked, setPicked] = useState<string | null>(null);
  const [cam, setCam] = useState<Cam>(HOME);
  // narrow screens start zoomed on the region where the league actually is
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 760px)").matches);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 760px)");
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  useEffect(() => { setCam(HOME); setPicked(null); }, [view]);

  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if ((e.target as Element).closest(".mv-svg-pin, .mv-svg-room")) return; // markers stay clickable
    drag.current = { px: e.clientX, py: e.clientY, x: cam.x, y: cam.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drag.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const factor = W / rect.width / cam.s;
    setCam(clampCam({
      s: cam.s,
      x: drag.current.x + (e.clientX - drag.current.px) * factor,
      y: drag.current.y + (e.clientY - drag.current.py) * factor,
    }));
  };
  const endDrag = () => { drag.current = null; };
  const zoom = (k: number) => setCam((c) => {
    const s2 = Math.min(6, Math.max(1, c.s * k));
    const r = s2 / c.s;
    return clampCam({ s: s2, x: W / 2 - (W / 2 - c.x) * r, y: H / 2 - (H / 2 - c.y) * r });
  });

  const shape = view === "ru" ? russiaShape() : MOSCOW_SHAPE;
  // on narrow screens the country view starts on the league's region, not the
  // whole country with its far islands
  const narrowWindow = windowProjection(citiesFitBounds());
  const project = view === "ru" && narrow ? narrowWindow : shape.project;
  const landPath = view === "ru" && narrow
    ? ringsToPath(RU_GEO, narrowWindow)
    : shape.path;

  const moscowItems = MOSCOW_VENUES;
  const clusterItems: { id: string; name: string; note: string; kind?: VenueKind; link?: string }[] = [
    ...CLUSTER_ROOMS.map((r) => ({ id: r.id, name: r.name, note: r.note, kind: "cluster" as const, link: r.link })),
    ...CLUSTER_STUDIOS.map((st) => ({ id: st.id, name: st.name, note: st.note, kind: "studio" as const })),
  ];
  const isMoscowPoint = (x: MapPoint) => x.moscow ?? /моск/i.test(`${x.id} ${x.name}`);
  const pin = (x: MapPoint) => {
    const [cx, cy] = project(x.coords[1], x.coords[0]);
    const active = x.id === picked;
    const moscow = isMoscowPoint(x);
    const right = cx > W * 0.55; // near the right edge the label goes left
    return <g key={x.id} className={`mv-svg-pin mv-svg-pin--${x.status}${active ? " is-active" : ""}${moscow || x.kind === "cluster" ? " is-moscow" : ""}`}
      role="button" aria-label={x.name} data-testid={`mv-map-pin-${x.id}`}
      onClick={() => (moscow ? setView("moscow") : x.kind === "cluster" ? setView("cluster") : setPicked(picked === x.id ? null : x.id))}>
      <title>{x.name}</title>
      <g transform={`translate(${cx} ${cy})`}><PinGlyph kind={x.kind} /></g>
      {view !== "ru" && <text className="mv-svg-pin-label" x={right ? cx - 13 : cx + 13} y={cy + 4} textAnchor={right ? "end" : undefined}>{x.name}</text>}
    </g>;
  };

  const listItems: { id: string; name: string; note: string; status?: Status; kind?: VenueKind; link?: string; opens?: "moscow" | "cluster" }[] =
    view === "cluster" ? clusterItems
      : view === "moscow" ? moscowItems.map((x) => ({ ...x, opens: x.kind === "cluster" ? "cluster" as const : undefined }))
        : CITIES.map((x) => ({ ...x, opens: isMoscowPoint(x) ? "moscow" as const : undefined }));
  const pickedItem =
    view === "cluster" ? clusterItems.find((x) => x.id === picked) ?? null
      : view === "moscow" ? moscowItems.find((x) => x.id === picked) ?? null
        : CITIES.find((x) => x.id === picked) ?? null;
  const notes: Record<View, LeagueKey> = { ru: "l.geoPlanNote", moscow: "l.geoSchematic", cluster: "l.geoRoomsNote" };

  return <>
    <p className="mv-map-lead">{L(LEADS[view])}</p>
    <div className="mv-map-layout">
      <div className="mv-map-shell">
        <svg className={`mv-svg-map mv-svg-map--${view}`} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={L("l.geoAria")} data-testid={`mv-svg-${view}`} key={view}
          preserveAspectRatio={narrow ? "xMidYMid slice" : "xMidYMid meet"}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerLeave={endDrag}>
          <g transform={`translate(${cam.x} ${cam.y}) scale(${cam.s})`}>
            {view === "ru" && <>
              <defs>
                <radialGradient id="mv-hole-ru">
                  <stop offset="0" stopColor="#000" />
                  <stop offset="0.62" stopColor="#000" />
                  <stop offset="1" stopColor="#fff" />
                </radialGradient>
                <mask id="mv-fog-ru">
                  <rect width={W} height={H} fill="#fff" />
                  {CITIES.map((x) => {
                    const [cx, cy] = project(x.coords[1], x.coords[0]);
                    return <circle key={x.id} cx={cx} cy={cy} r={x.status === "base" ? 150 : 100} fill="url(#mv-hole-ru)" />;
                  })}
                </mask>
              </defs>
              <path className="mv-svg-land" d={landPath} />
              <rect className="mv-fog" width={W} height={H} mask="url(#mv-fog-ru)" data-testid="mv-fog" />
              {CITIES.map((x) => pin(x))}
            </>}
            {view === "moscow" && <>
              <defs>
                <radialGradient id="mv-hole-moscow">
                  <stop offset="0" stopColor="#000" />
                  <stop offset="0.62" stopColor="#000" />
                  <stop offset="1" stopColor="#fff" />
                </radialGradient>
                <mask id="mv-fog-moscow">
                  <rect width={W} height={H} fill="#fff" />
                  {MOSCOW_VENUES.map((x) => {
                    const [cx, cy] = shape.project(x.coords[1], x.coords[0]);
                    return <circle key={x.id} cx={cx} cy={cy} r={x.status === "base" ? 125 : 80} fill="url(#mv-hole-moscow)" />;
                  })}
                </mask>
              </defs>
              <path className="mv-svg-land" d={shape.path} />
              <rect className="mv-fog mv-fog--soft" width={W} height={H} mask="url(#mv-fog-moscow)" />
              {moscowItems.map((x) => pin(x))}
            </>}
            {view === "cluster" && <>
              <rect className="mv-svg-room mv-svg-room--ground" x={40} y={40} width={920} height={440} rx={14} />
              {CLUSTER_ROOMS.map((r) => <g key={r.id} className={`mv-svg-room${picked === r.id ? " is-active" : ""}`} role="button" aria-label={r.name}
                data-testid={`mv-room-${r.id}`} onClick={() => setPicked(picked === r.id ? null : r.id)}>
                <rect x={r.x} y={r.y} width={r.w} height={r.h} rx={8} />
                <text className="mv-svg-room-label" x={r.x + 14} y={r.y + 26}>{r.name}</text>
              </g>)}
              {CLUSTER_STUDIOS.map((st) => {
                const active = picked === st.id;
                const [cx, cy] = [st.x, st.y];
                const right = cx > W * 0.55;
                return <g key={st.id} className={`mv-svg-pin mv-svg-pin--plan${active ? " is-active" : ""}`} role="button" aria-label={st.name}
                  data-testid={`mv-map-pin-${st.id}`} onClick={() => setPicked(picked === st.id ? null : st.id)}>
                  <title>{st.name}</title>
                  <g transform={`translate(${cx} ${cy})`}><PinGlyph kind="studio" /></g>
                  <text className="mv-svg-pin-label" x={right ? cx - 13 : cx + 13} y={cy + 4} textAnchor={right ? "end" : undefined}>{st.name}</text>
                </g>;
              })}
            </>}
          </g>
        </svg>
        <div className="mv-zoom" role="group" aria-label={L("l.geoZoomAria")}>
          <button type="button" onClick={() => zoom(1.3)} aria-label={L("l.geoZoomIn")} data-testid="mv-zoom-in">+</button>
          <button type="button" onClick={() => zoom(1 / 1.3)} aria-label={L("l.geoZoomOut")} data-testid="mv-zoom-out">−</button>
          <button type="button" onClick={() => setCam(HOME)} aria-label={L("l.geoZoomReset")} data-testid="mv-zoom-reset">⟲</button>
        </div>
        {pickedItem && <div className="mv-map-status" role="status">
          <strong>{pickedItem.name}</strong><span>{pickedItem.note}</span>
          {pickedItem.link && <a href={pickedItem.link} target="_blank" rel="noreferrer">{L("l.geoClusterPage")} ↗</a>}
        </div>}
        <div className="mv-map-note"><i /> {L(NOTES[view])}</div>
        <div className="mv-map-note mv-map-note--fog"><i /> {L("l.geoFog")}</div>
        <div className="mv-map-legend">
          <span><i className="mv-pin-dot mv-pin-dot--base" /> {L("l.geoBase")}</span>
          {view === "ru" && <span><svg className="mv-legend-glyph" viewBox="-8 -8 16 16" aria-hidden="true"><rect x={-6} y={-6} width={12} height={12} rx={2} /></svg> {L("l.geoUni")}</span>}
          <span><svg className="mv-legend-glyph" viewBox="-8 -8 16 16" aria-hidden="true"><polygon points="0,-8 7,5 -7,5" /></svg> {L("l.geoStudio")}</span>
        </div>
        <div className="mv-map-source">Контур границ: <a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">Natural Earth</a></div>
      </div>
      <div className="mv-map-list" role="list">
        {listItems.map((x) => (
          <button type="button" role="listitem" key={x.id} className={`mv-map-item${x.id === picked ? " is-active" : ""}`}
            aria-pressed={x.id === picked} data-testid={`mv-map-${x.id}`}
            onClick={() => (x.opens ? setView(x.opens) : setPicked(picked === x.id ? null : x.id))}>
            <span className={`mv-pin-dot mv-pin-dot--${x.kind === "studio" ? "plan" : x.status ?? "base"}`} />
            <span className="mv-map-item-copy"><strong>{x.name}</strong><small>{x.note}</small></span>
            {x.opens && <span className="mv-map-item-open" aria-hidden="true">{L("l.geoOpenCity")} →</span>}
          </button>
        ))}
      </div>
    </div>
  </>;
}

/** Bounds window for the narrow country view: the points' region with a margin. */
function citiesFitBounds(): { minX: number; maxX: number; minY: number; maxY: number } {
  const pts = CITIES.map((c) => [c.coords[1], mercY(c.coords[0])] as [number, number]);
  const m = 4;
  const xs = pts.map(([x]) => x), ys = pts.map(([, y]) => y);
  return { minX: Math.min(...xs) - m, maxX: Math.max(...xs) + m, minY: Math.min(...ys) - m, maxY: Math.max(...ys) + m };
}
