import { ApprovedItem, approvedItemFor } from "./ApprovedArt";
import { useArtStyle } from "./artStyle";
import { useEffect, useState } from "react";
import { useI18n } from "@saitory/i18n/react";
import { get, post } from "./api";
import { GameButton } from "./game";
import { Icon, type IconName } from "./icons";
import { Hint } from "./Hint";

export interface PublicMerchantItem {
  id: string;
  category: "protection" | "buff" | "tactical" | "mystery";
  icon: IconName;
  basePrice: number;
  discountedPrice: number;
  effectivePrice: number;
  haggled: boolean;
  purchased: boolean;
  titleKey: string;
  descKey: string;
  titleEn: string;
  descEn: string;
  riddle: {
    prompt: string;
    options: string[];
    promptKey: string;
    optionKeys: string[];
  };
}

export interface MerchantData {
  userId: string;
  dayKey: string;
  coins: number;
  streakFreezes: number;
  xpBoostCharges: number;
  inventory: Record<"potion" | "shield" | "insight", number>;
  items: PublicMerchantItem[];
}

export interface CampfireData {
  userId: string;
  dayKey: string;
  coins: number;
  lastRestDay: string | null;
  restedToday: boolean;
  wellRestedCharges: number;
  wellRestedBuffPct: number;
  mindfulBreaksCount: number;
  sparkStreak: number;
  lastMood: string | null;
  moods: string[];
  sparkQuestion: {
    id: string;
    prompt: string;
    options: string[];
    promptKey: string;
    optionKeys: string[];
  };
  stew: {
    squadId: string;
    potCoins: number;
    targetCoins: number;
    contributors: string[];
    buffActive: boolean;
    buffKind: string;
    progressPct: number;
  };
}

const trOrFallback = (t: (k: string, vars?: Record<string, string | number>) => string, key: string, fallback: string) => {
  const val = t(key);
  return !val || val.startsWith("⟦") || val === key ? fallback : val;
};

export function KnowledgeMerchantPanel({ onUpdate }: { onUpdate?: () => void }) {
  const { t } = useI18n();
  const [data, setData] = useState<MerchantData | null>(null);
  const [openRiddleId, setOpenRiddleId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState("");

  const load = () => {
    get<MerchantData>("/merchant")
      .then((res) => setData(res))
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const answerRiddle = async (itemId: string, answerIndex: number) => {
    if (busy) return;
    setBusy(true);
    setFlash("");
    try {
      const res = await post<{
        ok: boolean;
        correct: boolean;
        effectivePrice: number;
        xpAwarded: number;
        merchant: MerchantData;
      }>("/merchant/haggle", { itemId, answerIndex });
      setData(res.merchant);
      if (res.correct) {
        setOpenRiddleId(null);
        setFlash(t("classroom.merchant.haggleSuccess", { price: res.effectivePrice, xp: res.xpAwarded }));
        onUpdate?.();
      } else {
        setFlash(t("classroom.merchant.haggleWrong"));
      }
    } catch (e) {
      setFlash((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const buyItem = async (itemId: string) => {
    if (busy) return;
    setBusy(true);
    setFlash("");
    try {
      const res = await post<{
        ok: boolean;
        pricePaid: number;
        xpAwarded: number;
        merchant: MerchantData;
      }>("/merchant/buy", { itemId });
      setData(res.merchant);
      setFlash(t("classroom.merchant.buySuccess", { n: res.pricePaid }));
      onUpdate?.();
    } catch (e) {
      setFlash((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!data) return null;

  return (
    <section className="card mc-merchant-panel" data-testid="knowledge-merchant-panel">
      <div className="mc-header">
        <div>
          <h2 className="mc-title">
            <Icon name="gem" size={20} /> {t("classroom.merchant.h")} <Hint text={`Караван торговца знаниями. ${t("classroom.merchant.sub")}`} />
          </h2>
        </div>
        <div className="mc-badges">
          <span className="mc-pill mc-coins" data-testid="merchant-coins">
            <Icon name="gem" size={15} /> {t("classroom.merchant.coins", { n: data.coins })}
          </span>
          <span className="mc-pill" data-testid="merchant-freezes">
            <Icon name="flame" size={15} /> {t("classroom.merchant.freezes", { n: data.streakFreezes })}
          </span>
          <span className="mc-pill" data-testid="merchant-boosts">
            <Icon name="bolt" size={15} /> {t("classroom.merchant.boosts", { n: data.xpBoostCharges })}
          </span>
        </div>
      </div>

      {flash && (
        <p className="mc-flash" role="status">
          <Icon name="star" size={15} /> {flash}
        </p>
      )}

      <div className="mc-catalog-grid">
        {data.items.map((item) => {
          const title = trOrFallback(t, item.titleKey, item.titleEn);
          const desc = trOrFallback(t, item.descKey, item.descEn);
          const riddlePrompt = trOrFallback(t, item.riddle.promptKey, item.riddle.prompt);
          const isRiddleOpen = openRiddleId === item.id;
          return (
            <article
              key={item.id}
              className={`mc-item-card ${item.purchased ? "is-purchased" : ""} ${item.haggled ? "is-haggled" : ""}`}
              data-testid={`merchant-item-${item.id}`}
            >
              <div className="mc-item-top">
                <span className="mc-item-icon">
                  <MerchantItemArt icon={item.icon} />
                </span>
                <span className="mc-cat-pill">{t(`classroom.merchant.cat.${item.category}`)}</span>
                {item.haggled && (
                  <span className="mc-discount-pill">
                    <Icon name="star" size={13} /> {t("classroom.merchant.discountUnlocked")}
                  </span>
                )}
              </div>

              <h3 className="mc-item-title">{title} <Hint text={desc} /></h3>

              <div className="mc-price-row">
                {item.haggled ? (
                  <>
                    <span className="mc-price-old">{item.basePrice}</span>
                    <span className="mc-price-now">
                      <Icon name="gem" size={14} /> {t("classroom.merchant.priceCoins", { n: item.effectivePrice })}
                    </span>
                  </>
                ) : (
                  <span className="mc-price-now">
                    <Icon name="gem" size={14} /> {t("classroom.merchant.priceCoins", { n: item.effectivePrice })}
                  </span>
                )}
              </div>

              {isRiddleOpen && !item.purchased && !item.haggled && (
                <div className="mc-riddle-box" data-testid={`riddle-box-${item.id}`}>
                  <p className="mc-riddle-q">
                    <Icon name="insight" size={15} /> {riddlePrompt}
                  </p>
                  <div className="mc-riddle-opts">
                    {item.riddle.options.map((opt, idx) => {
                      const optKey = item.riddle.optionKeys[idx] ?? "";
                      const optLabel = optKey ? trOrFallback(t, optKey, opt) : opt;
                      return (
                        <button
                          key={idx}
                          type="button"
                          className="chip mc-riddle-opt"
                          disabled={busy}
                          data-testid={`riddle-opt-${item.id}-${idx}`}
                          onClick={() => void answerRiddle(item.id, idx)}
                        >
                          {optLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="mc-item-actions">
                {!item.purchased && !item.haggled && (
                  <button
                    type="button"
                    className="chip mc-haggle-btn"
                    data-testid={`haggle-open-${item.id}`}
                    onClick={() => setOpenRiddleId(isRiddleOpen ? null : item.id)}
                  >
                    <Icon name="insight" size={14} /> {t("classroom.merchant.haggleBtn")}
                  </button>
                )}
                {item.purchased ? (
                  <span className="mc-owned-pill" data-testid={`purchased-badge-${item.id}`}>
                    <Icon name="tick" size={14} /> {t("classroom.merchant.purchased")}
                  </span>
                ) : (
                  <GameButton
                    variant="primary"
                    icon="gem"
                    disabled={busy || data.coins < item.effectivePrice}
                    data-testid={`buy-item-${item.id}`}
                    onClick={() => void buyItem(item.id)}
                  >
                    {t("classroom.merchant.buyBtn", { n: item.effectivePrice })}
                  </GameButton>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function CampfireRestWidget({ onUpdate }: { onUpdate?: () => void }) {
  const { t } = useI18n();
  const [data, setData] = useState<CampfireData | null>(null);
  const [selectedMood, setSelectedMood] = useState<string>("focused");
  const [selectedAnswer, setSelectedAnswer] = useState<number>(1);
  const [breathPhase, setBreathPhase] = useState<"idle" | "inhale" | "hold" | "exhale">("idle");
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState("");

  const load = () => {
    get<CampfireData>("/campfire")
      .then((res) => {
        setData(res);
        if (res.lastMood) setSelectedMood(res.lastMood);
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const igniteSpark = async () => {
    if (busy || !data) return;
    setBusy(true);
    setFlash("");
    try {
      const res = await post<{
        ok: boolean;
        correct: boolean;
        xpAwarded: number;
        coinsAwarded: number;
        campfire: CampfireData;
      }>("/campfire/spark", {
        answerIndex: selectedAnswer,
        mood: selectedMood,
      });
      setData(res.campfire);
      setFlash(t("classroom.campfire.sparkSuccess", { xp: res.xpAwarded, coins: res.coinsAwarded }));
      onUpdate?.();
    } catch (e) {
      setFlash((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const contributeStew = async () => {
    if (busy || !data) return;
    setBusy(true);
    setFlash("");
    try {
      const res = await post<{
        ok: boolean;
        amount: number;
        justActivated: boolean;
        campfire: CampfireData;
      }>("/campfire/stew", { amount: 15 });
      setData(res.campfire);
      setFlash(
        res.justActivated
          ? t("classroom.campfire.stewActivated")
          : t("classroom.campfire.stewContributed", { n: res.amount }),
      );
      onUpdate?.();
    } catch (e) {
      setFlash((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const runMindfulBreak = async () => {
    if (busy) return;
    setBusy(true);
    setFlash("");
    setBreathPhase("inhale");
    try {
      const res = await post<{
        ok: boolean;
        coinsAwarded: number;
        xpAwarded: number;
        campfire: CampfireData;
      }>("/campfire/mindful-break", {});
      setBreathPhase("exhale");
      setData(res.campfire);
      setFlash(t("classroom.campfire.mindfulSuccess", { coins: res.coinsAwarded, xp: res.xpAwarded }));
      onUpdate?.();
    } catch (e) {
      setFlash((e as Error).message);
    } finally {
      setBusy(false);
      setTimeout(() => setBreathPhase("idle"), 600);
    }
  };

  if (!data) return null;

  const sparkPrompt = trOrFallback(t, data.sparkQuestion.promptKey, data.sparkQuestion.prompt);

  return (
    <section className="card mc-campfire-widget" data-testid="campfire-rest-widget">
      <div className="mc-header">
        <div>
          <h2 className="mc-title">
            <Icon name="flame" size={20} /> {t("classroom.campfire.h")} <Hint text={t("classroom.campfire.sub")} />
          </h2>
        </div>
        <div className="mc-badges">
          <span className="mc-pill mc-warm" data-testid="campfire-well-rested">
            <Icon name="flame" size={15} /> {t("classroom.campfire.wellRested", { n: data.wellRestedCharges })}
          </span>
          <span className="mc-pill" data-testid="campfire-spark-streak">
            <Icon name="star" size={15} /> {t("classroom.campfire.sparkStreak", { n: data.sparkStreak })}
          </span>
          <span className="mc-pill mc-coins">
            <Icon name="gem" size={15} /> {t("classroom.merchant.coins", { n: data.coins })}
          </span>
        </div>
      </div>

      {flash && (
        <p className="mc-flash" role="status">
          <Icon name="flame" size={15} /> {flash}
        </p>
      )}

      <div className="mc-campfire-grid">
        {/* 1. Memory Spark */}
        <article className="mc-camp-card" data-testid="campfire-spark-card">
          <div className="mc-camp-head">
            <span className="mc-item-icon mc-warm-icon">
              <Icon name="flame" size={20} />
            </span>
            <div>
              <h3>{t("classroom.campfire.sparkH")}</h3>
              <p className="muted">{t("classroom.campfire.sparkSub")}</p>
            </div>
          </div>

          <div className="mc-mood-row" role="group" aria-label={t("classroom.campfire.moodLabel")}>
            {data.moods.map((m) => (
              <button
                key={m}
                type="button"
                className={`chip ${selectedMood === m ? "sel" : ""}`}
                onClick={() => setSelectedMood(m)}
              >
                {t(`classroom.campfire.mood.${m}`)}
              </button>
            ))}
          </div>

          <p className="mc-riddle-q">{sparkPrompt}</p>
          <div className="mc-riddle-opts">
            {data.sparkQuestion.options.map((opt, idx) => {
              const optKey = data.sparkQuestion.optionKeys[idx] ?? "";
              const label = optKey ? trOrFallback(t, optKey, opt) : opt;
              return (
                <button
                  key={idx}
                  type="button"
                  className={`chip mc-riddle-opt ${selectedAnswer === idx ? "sel" : ""}`}
                  onClick={() => setSelectedAnswer(idx)}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="mc-item-actions">
            {data.restedToday ? (
              <span className="mc-owned-pill" data-testid="campfire-rested-badge">
                <Icon name="tick" size={14} /> {t("classroom.campfire.restedToday")}
              </span>
            ) : (
              <GameButton
                variant="primary"
                icon="flame"
                disabled={busy}
                data-testid="campfire-ignite-btn"
                onClick={() => void igniteSpark()}
              >
                {t("classroom.campfire.igniteBtn")}
              </GameButton>
            )}
          </div>
        </article>

        {/* 2. Squad Campfire Stew */}
        <article className="mc-camp-card" data-testid="campfire-stew-card">
          <div className="mc-camp-head">
            <span className="mc-item-icon">
              <Icon name="potion" size={20} />
            </span>
            <div>
              <h3>{t("classroom.campfire.stewH")}</h3>
              <p className="muted">{t("classroom.campfire.stewSub")}</p>
            </div>
          </div>

          <div className="mc-stew-progress">
            <div className="mc-stew-labels">
              <span>
                <Icon name="gem" size={14} /> {data.stew.potCoins} / {data.stew.targetCoins}
              </span>
              <span>{data.stew.progressPct}%</span>
            </div>
            <div className="mc-progress-track" role="progressbar" aria-valuenow={data.stew.progressPct} aria-valuemin={0} aria-valuemax={100}>
              <div className="mc-progress-fill" style={{ width: `${data.stew.progressPct}%` }} />
            </div>
          </div>

          <p className="muted mc-stew-status">
            {data.stew.buffActive ? (
              <span className="mc-buff-active" data-testid="campfire-stew-active">
                <Icon name="shield" size={15} /> {t("classroom.campfire.stewBuffActive")}
              </span>
            ) : (
              t("classroom.campfire.stewHint")
            )}
          </p>

          <div className="mc-item-actions">
            <GameButton
              variant="primary"
              icon="potion"
              disabled={busy || data.coins < 15}
              data-testid="campfire-stew-btn"
              onClick={() => void contributeStew()}
            >
              {t("classroom.campfire.stewContributeBtn", { n: 15 })}
            </GameButton>
          </div>
        </article>

        {/* 3. Mindful Fire Break */}
        <article className="mc-camp-card" data-testid="campfire-mindful-card">
          <div className="mc-camp-head">
            <span className="mc-item-icon">
              <Icon name="heart" size={20} />
            </span>
            <div>
              <h3>{t("classroom.campfire.mindfulH")}</h3>
              <p className="muted">{t("classroom.campfire.mindfulSub")}</p>
            </div>
          </div>

          <div className={`mc-breath-orb phase-${breathPhase}`}>
            <Icon name="flame" size={28} />
            <span>{t("classroom.campfire.mindfulCadence")}</span>
          </div>

          <p className="muted">
            {t("classroom.campfire.mindfulCount", { n: data.mindfulBreaksCount })}
          </p>

          <div className="mc-item-actions">
            <GameButton
              variant="quiet"
              icon="heart"
              disabled={busy}
              data-testid="campfire-mindful-btn"
              onClick={() => void runMindfulBreak()}
            >
              {t("classroom.campfire.mindfulBtn")}
            </GameButton>
          </div>
        </article>
      </div>
    </section>
  );
}

function MerchantItemArt({ icon }: { icon: import("./icons").IconName }) {
 const style = useArtStyle(); const item = approvedItemFor(icon);
 return style === "teen" && item ? <ApprovedItem item={item} size={44} /> : <Icon name={icon} size={20} />;
}
