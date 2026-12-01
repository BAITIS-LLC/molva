// Story-arc templates for Studio-authored courses. The worlds are fictional
// or broadly themed and avoid tying stories to a single country or culture.

export interface StoryWorld {
  id: string;
  /** Display name (EN). */
  name: string;
  /** One-line premise shown in the Studio picker. */
  blurb: string;
  /** Setting the arc plays out in. */
  setting: string;
  /** Recurring cast (original / public-domain / factual figures only). */
  cast: string[];
  /** Ordered arc beats a Studio lesson-arc can scaffold on. */
  beats: string[];
  /** Design-system constraints the world's visuals must obey (surfaced in
   *  /storyworlds for the Studio picker). */
  rules?: string[];
}

export const STORYWORLDS: StoryWorld[] = [
  {
    id: "panchatantra",
    name: "Лесные басни",
    blurb: "Мудрые истории о зверях: смекалка, дружба, причины и следствия.",
    setting: "Лес и берег реки, где говорящие звери решают житейские задачи.",
    cast: ["хитрый ворон", "верный шакал", "осторожная черепаха", "гордый лев"],
    beats: ["У водопоя возникает трудный выбор", "Друг предлагает хитрый план", "План проходит проверку: ум сильнее силы", "Урок, который стоит пересказать"],
  },
  {
    id: "akbar-birbal",
    name: "Двор загадок",
    blurb: "Остроумные истории, где разум и юмор распутывают хитрые задачи.",
    setting: "Вымышленный двор, где дружеские споры решают хитрыми загадками.",
    cast: ["вдумчивый правитель", "находчивый советник", "хвастливый гость"],
    beats: ["Появляется каверзный вопрос", "Хитрый поворот меняет взгляд на задачу", "Находится честное решение", "Двор празднует удачное рассуждение"],
  },
  {
    id: "tenali-rama",
    name: "Странствующий шут",
    blurb: "Находчивый рассказчик решает задачи юмором и наблюдательностью.",
    setting: "Шумный город, где каждый гость приносит новую загадку.",
    cast: ["странствующий шут", "глава города", "хвастливый соперник"],
    beats: ["Звучит хвастовство или ставится ловушка", "Шут отвечает остроумием", "Всё оборачивается против хитреца", "Смех уносит с собой урок"],
  },
  {
    id: "science-bharat",
    name: "История науки",
    blurb: "Открытия в математике, астрономии и освоении космоса.",
    setting: "Обсерватории, лаборатории и стартовые площадки по всему миру.",
    cast: ["любознательный ученик", "команда исследователей", "специалист миссии"],
    beats: ["Вопрос о небе", "Наблюдать, считать, ошибаться, пробовать снова", "Прорыв, который всё изменил", "Сегодняшняя миссия продолжает дело"],
  },
  {
    id: "bharat-geo",
    name: "Настоящая география",
    blurb: "Путешествия по рекам, пустыням, побережьям и горам.",
    setting: "Воображаемый атлас рек, гор, пустынь и побережий.",
    cast: ["юный картограф", "лодочник", "горный проводник"],
    beats: ["На карте выбирается место", "Путь раскрывает местность", "Люди и место встречаются", "Карту обновляют и показывают другим"],
    rules: ["На картах природные объекты чётко отличаются от дорог и населённых пунктов."],
  },
];

export const isStoryWorld = (id: unknown): id is string =>
  typeof id === "string" && STORYWORLDS.some((w) => w.id === id);

export const storyWorldById = (id: string) => STORYWORLDS.find((w) => w.id === id);

/**
 * Denylist for any user-supplied story text (custom blurbs, arc titles). The
 * whitelist above already bans religious content structurally; this guard
 * covers the free-text path. Terms: deities, epic characters and sacred
 * vocabulary of ANY tradition — keep it broad and name-by-name for the
 * Indian epics called out in the queue-9 spec.
 */
const BANNED_STORY_RE = new RegExp(
  [
    // Hindu deities & epic characters (explicitly banned by queue-9: Kali,
    // Ravana, Hanuman, Arjuna — the rest banned by the same rule)
    "\\bkali\\b", "\\bravana\\b", "\\bhanuman\\b", "\\barjuna\\b", "\\bkrishna\\b",
    // NOTE: bare "Rama" stays legal — Tenali Rama is a folk-tale court poet,
    // explicitly allowed by the spec; only epic forms (Ramayana/Ramachandra) ban.
    "\\bramachandra\\b", "\\bsita\\b", "\\bshiva\\b", "\\bvishnu\\b", "\\bdurga\\b",
    "\\blakshmi\\b", "\\bganesha\\b", "\\bbrahma\\b", "\\bparvati\\b", "\\bindra\\b",
    "\\bmahabharat\\w*\\b", "\\bramayan\\w*\\b", "\\bbhagavad\\w*\\b", "\\bvedas?\\b",
    "\\bpurana\\w*\\b", "\\bupanishad\\w*\\b",
    // transliteration variants (muse #108/#117 🟡): romanized spellings a
    // Hindi author would naturally type — Shiv, Krishn, Ganesh, Devi, Bhagwan,
    // mandir, masjid… (bare "nag" stays legal — English word; "puja"/"pooja"
    // skipped — it is a common girl's name, the deity-name false-positive bar)
    "\\bshiv\\b", "\\bkrishn\\b", "\\bganesh\\b", "\\bsaraswati\\b", "\\bdevi\\b",
    "\\bdevta\\b", "\\bbhagwan\\b", "\\bmandir\\b", "\\bmasjid\\b",
    // generic sacred vocabulary (any tradition)
    "\\bgods?\\b", "\\bgoddess(es)?\\b", "\\bdeit(?:y|ies)\\b", "\\bdivine\\b",
    "\\btemple\\b", "\\bmosque\\b", "\\bchurch\\b", "\\bgurdwara\\b", "\\bshrine\\b",
    "\\bprophet\\b", "\\bsacred\\b", "\\bholy\\b", "\\bworship\\b", "\\bprayer\\b",
  ].join("|"),
  "i",
);

/**
 * Unicode-aware tokenization: JS `\b` sees only Latin word edges, so Indic
 * (Devanagari) text needs a letter-class splitter. Trailing virama is folded
 * ("नाग्" → "नाग") so conjunct-final spellings match the plain form.
 */
export const textTokens = (s: string): string[] =>
  s.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).map((t) => t.replace(/्$/u, "")).filter(Boolean);

/** Windowed whole-token match: every token of `needle` appears in order. */
export function tokensContain(haystack: string[], needle: string[]): boolean {
  if (!needle.length || needle.length > haystack.length) return false;
  for (let i = 0; i + needle.length <= haystack.length; i++)
    if (needle.every((t, j) => haystack[i + j] === t)) return true;
  return false;
}

/** Devanagari spellings of the banned names + sacred vocabulary (muse
 *  #108/#117 🟡): देवनागरी-письмом обходил латинский фильтр. Whole-token
 *  match — "नाग" must not catch "नागरिक" (citizen) or "नागपुर" (Nagpur).
 *  Shared with the bestiary stop-list (same one-shot lift). */
export const INDIC_BANNED = [
  // deities & epic characters
  "काली", "रावण", "हनुमान", "अर्जुन", "कृष्ण", "कृष्णा", "रामचंद्र", "रामचन्द्र",
  "सीता", "शिव", "विष्णु", "दुर्गा", "लक्ष्मी", "गणेश", "ब्रह्मा", "पार्वती",
  "इंद्र", "इन्द्र", "महाभारत", "रामायण", "भगवद्", "भगवद्गीता", "वेद", "पुराण", "उपनिषद",
  // generic sacred vocabulary
  "देवी", "देवता", "भगवान", "ईश्वर", "असुर", "मंदिर", "मस्जिद", "गुरुद्वारा",
  "पूजा", "प्रार्थना", "पवित्र", "चर्च", "मोक्ष",
  // «दर्शन» пропущено — распространённое мужское имя (та же планка ложных
  // срабатываний, что у «devi≠device»).
];

/** Returns the first banned term in `text`, or null when clean. */
export function bannedStoryText(text: string): string | null {
  const m = text.match(BANNED_STORY_RE);
  if (m) return m[0];
  const toks = textTokens(text);
  for (const ban of INDIC_BANNED) {
    if (tokensContain(toks, textTokens(ban))) return ban;
  }
  return null;
}
