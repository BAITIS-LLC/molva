import crypto from "node:crypto";
import { uuid } from "./auth";
import { certKeyPair, verifyWithKeyring } from "./cert";
import { canonicalize } from "./teacher";

export type HeroCreativeClassId =
  | "code_mage"
  | "visual_architect"
  | "sound_alchemist"
  | "narrator"
  | "producer"
  | "mentor";

export type HeroMulticlassId = HeroCreativeClassId;

export interface GuardianBossQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  transferDomain: string;
}

export interface PartnerMissionRewardSpec {
  discountCode: { code: string; label: string; pctOff: number };
  giftBox: { title: string; items: string[] };
  bountyPayoutUsd: number;
  internshipFastTrack: { company: string; roleTitle: string; interviewGuaranteed: boolean };
  badgeTitle: string;
}

export interface PartnerMission {
  id: string;
  partnerName: string;
  partnerOrgType: "startup" | "indie_studio" | "fintech_hub" | "ngo" | "enterprise";
  regionTag: string;
  unchartedZoneName: string;
  title: string;
  briefSummary: string;
  deliverableSpec: string;
  minHeroLevel: number;
  requiredSkillNodes: string[];
  recommendedClasses: HeroCreativeClassId[];
  reputationStake: number;
  durationHours: number;
  guardianBoss: {
    name: string;
    epithet: string;
    hintsDisabled: true;
    questions: GuardianBossQuestion[];
  };
  rewards: PartnerMissionRewardSpec;
  workToPayMonths: number;
  sponsorPoolId: string | null;
  updatedAt: number;
}

export interface Ed25519PartnerBadge {
  badgeId: string;
  missionId: string;
  partnerName: string;
  userId: string;
  artifactUri: string;
  issuedAt: number;
  keyId: string;
  signature: string;
}

export interface PartnerMissionAttempt {
  id: string;
  missionId: string;
  userId: string;
  squadId: string | null;
  guardianDefeated: boolean;
  guardianScore: number;
  hintsDisabledEnforced: boolean;
  startedAt: number | null;
  deadlineAt: number | null;
  status: "locked" | "guardian_failed" | "active_expedition" | "completed";
  artifactUri: string | null;
  processNotes: string | null;
  oralDefenseText: string | null;
  rewardsGranted: string[];
  ed25519Badge: Ed25519PartnerBadge | null;
  submittedAt: number | null;
  updatedAt: number;
}

export interface SponsorScholarshipPool {
  id: string;
  sponsorName: string;
  sponsorOrg: string;
  regionFocus: string;
  totalSeats: number;
  claimedSeats: number;
  subscriptionMonthsPerSeat: number;
  workToPayEnabled: boolean;
  priorityTalentDomains: string[];
  recipientUserIds: string[];
  updatedAt: number;
}

export interface StudioExhibitItem {
  id: string;
  slot: "main_desk" | "left_wall" | "right_wall" | "audio_rack" | "trophy_pedestal" | "wall_frame" | "holo_pedestal" | "sound_corner";
  title: string;
  projectType: "code_app" | "ui_design" | "soundtrack_sfx" | "narrative_script" | "ed25519_badge" | "visual_design" | "audio_track" | "interactive_story";
  artifactUri: string;
  verifiedSignature: string | null;
  placedAt: number;
}

export interface MulticlassProfile {
  userId: string;
  displayName: string;
  primaryClass: HeroCreativeClassId;
  secondaryClass: HeroCreativeClassId | null;
  classesXp: Record<HeroCreativeClassId, number>;
  heroStats: {
    architecture: number;
    aesthetics: number;
    soundcraft: number;
    storytelling: number;
    leadership: number;
    mentorship: number;
  };
  visualEvolutionRank: 1 | 2 | 3 | 4 | 5;
  visualTierTitle: string;
  visualAuraStyle: string;
  completedRealProjectsCount: number;
  reputationScore: number;
  workToPayMonthsEarned: number;
  studioRoomTheme: "cyber_loft" | "afrofuturist_atelier" | "bioluminescent_sanctum" | "indie_sound_forge";
  studioExhibits: StudioExhibitItem[];
  updatedAt: number;
}

export type KnowledgeRelayStage =
  | "received"
  | "mastered"
  | "reviewed"
  | "passed_on"
  | "verified_junior";

export interface KnowledgeRelay {
  id: string;
  topicId: string;
  topicTitle: string;
  courseId: string;
  seniorUserId: string;
  seniorName: string;
  juniorUserId: string | null;
  juniorName: string | null;
  stage: KnowledgeRelayStage;
  stageOrder: 1 | 2 | 3 | 4 | 5;
  explanationTip: string | null;
  miniTaskPrompt: string | null;
  miniTaskExpectedKeywords: string[];
  juniorSolution: string | null;
  seniorReviewNote: string | null;
  dualBonusAwarded: boolean;
  bonusSummary: {
    seniorReputationDelta: number;
    juniorReputationDelta: number;
    seniorMentorXpDelta: number;
    juniorCardActivationBoost: number;
    relayBadgeTitle: string;
  } | null;
  updatedAt: number;
}

export interface PeerReviewEntry {
  id: string;
  reviewerUserId: string;
  reviewerName: string;
  authorUserId: string;
  authorName: string;
  projectTitle: string;
  rubricScores: {
    architecture: number;
    uxClarity: number;
    originality: number;
    documentation: number;
  };
  feedbackText: string;
  helpfulnessScore: number;
  reputationAwarded: number;
  mentorXpAwarded: number;
  createdAt: number;
}

export interface RegionalGuild {
  id: string;
  name: string;
  region: string;
  language: string;
  category: string;
  safeWomenInTech: boolean;
  offlineHubName: string | null;
  offlineHubCity: string | null;
  guildLevel: number;
  memberCount: number;
  mentors: string[];
  members: string[];
  updatedAt: number;
}

export interface SquadContributionRecord {
  id: string;
  memberUserId: string;
  memberName: string;
  roleClass: HeroCreativeClassId;
  timezone: string;
  kind: "code_commit" | "design_figma" | "audio_stem" | "narrative_spec" | "peer_review";
  title: string;
  artifactUri: string;
  proofHash: string;
  createdAt: number;
}

export interface SquadOvernightUpdate {
  id: string;
  authorName: string;
  roleClass: HeroCreativeClassId;
  timezone: "Moscow_UTC+3" | "Novosibirsk_UTC+7" | "Vladivostok_UTC+10" | string;
  summaryText: string;
  videoNoteUri: string | null;
  blockers: string | null;
  createdAt: number;
}

export interface CrossDisciplinarySquad {
  id: string;
  name: string;
  missionId: string | null;
  timezoneBand: string;
  language: string;
  targetLevel: number;
  members: {
    userId: string;
    displayName: string;
    roleClass: HeroCreativeClassId;
    timezone: string;
    level: number;
  }[];
  contributions: SquadContributionRecord[];
  overnightUpdates: SquadOvernightUpdate[];
  updatedAt: number;
}

export interface SeasonalJam {
  id: string;
  title: string;
  theme: string;
  regionScope: string;
  durationHours: number;
  prizePoolSummary: string;
  partnerSponsor: string;
  participantsCount: number;
  submissions: {
    id: string;
    squadOrUserId: string;
    title: string;
    artifactUri: string;
    submittedAt: number;
  }[];
  status: "active" | "voting" | "completed";
  updatedAt: number;
}

export interface FreelanceEscrowOrder {
  id: string;
  title: string;
  clientName: string;
  clientOrg: string;
  studentUserId: string;
  studentName: string;
  supervisorMentorId: string | null;
  budgetUsd: number;
  platformFeePct: number;
  platformFeeUsd: number;
  netPayoutUsd: number;
  escrowStatus: "created" | "escrow_funded" | "delivered" | "released";
  deliverableUri: string | null;
  deliveryNotes: string | null;
  workToPayApplied: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface EmployerHireRequest {
  id: string;
  employerName: string;
  employerOrg: string;
  candidateUserId: string;
  candidateName: string;
  roleOffered: string;
  offerType: "internship_fast_track" | "junior_fulltime" | "paid_bounty_contract";
  message: string;
  verifiedSkillsMatched: string[];
  status: "sent" | "accepted";
  createdAt: number;
}

export const MULTICLASS_CATALOG: {
  id: HeroCreativeClassId;
  titleRu: string;
  titleEn: string;
  domains: string;
  icon: string;
}[] = [
  { id: "code_mage", titleRu: "Код-маг", titleEn: "Code Mage", domains: "Разработка · инженерия · ИИ · веб", icon: "⚡" },
  { id: "visual_architect", titleRu: "Визуал", titleEn: "Visual Architect", domains: "Интерфейсы · иллюстрация · 3D · визуальные эффекты · анимация", icon: "🎨" },
  { id: "sound_alchemist", titleRu: "Звукарь", titleEn: "Sound Alchemist", domains: "Музыка · звуковые эффекты · сведение · саундтреки", icon: "🎵" },
  { id: "narrator", titleRu: "Нарратор", titleEn: "Narrator", domains: "Сторителлинг · геймдизайн · сценарии", icon: "📜" },
  { id: "producer", titleRu: "Продюсер", titleEn: "Producer", domains: "Развитие продукта · управление проектами и командами · презентации", icon: "🧭" },
  { id: "mentor", titleRu: "Ментор", titleEn: "Senior Mentor", domains: "Передача знаний · разбор работ · наставничество", icon: "🔥" },
];

export const VISUAL_EVOLUTION_TIERS: {
  rank: 1 | 2 | 3 | 4 | 5;
  minCompletedProjects: number;
  title: string;
  auraStyle: string;
  silhouetteDesc: string;
}[] = [
  { rank: 1, minCompletedProjects: 0, title: "Rank 1 · Novice Initiate (Искатель)", auraStyle: "starter_ember", silhouetteDesc: "Базовый плащ ученика и рабочий терминал" },
  { rank: 2, minCompletedProjects: 1, title: "Rank 2 · Studio Artisan (Мастер Цеха)", auraStyle: "cobalt_spark", silhouetteDesc: "Усиленный контур, голографические инструменты ремесла" },
  { rank: 3, minCompletedProjects: 3, title: "Rank 3 · Uncharted Vanguard (Авангард Врат)", auraStyle: "emerald_resonance", silhouetteDesc: "Сияющая мантия экспедитора и двойной фамильяр" },
  { rank: 4, minCompletedProjects: 5, title: "Rank 4 · Sovereign Creator (Суверенный Творец)", auraStyle: "solar_flare_crown", silhouetteDesc: "Золотая гравировка доспеха и парящие артефакты проектов" },
  { rank: 5, minCompletedProjects: 8, title: "Rank 5 · Grandmaster Archon (Архонт Созидания)", auraStyle: "cosmic_archon_nebula", silhouetteDesc: "Трансцендентный силуэт со звёздной короной реальных побед" },
];

export function computeVisualEvolutionFromProjects(completedRealProjectsCount: number) {
  const count = Math.max(0, Math.floor(completedRealProjectsCount));
  let chosen = VISUAL_EVOLUTION_TIERS[0]!;
  for (const tier of VISUAL_EVOLUTION_TIERS) {
    if (count >= tier.minCompletedProjects) chosen = tier;
  }
  return chosen;
}

export function signPartnerVerificationBadge(payload: {
  badgeId: string;
  missionId: string;
  partnerName: string;
  userId: string;
  artifactUri: string;
  issuedAt: number;
}): Ed25519PartnerBadge {
  const { privateKey, keyId } = certKeyPair();
  const canonical = canonicalize(payload);
  const signature = crypto.sign(null, Buffer.from(canonical), privateKey).toString("hex");
  return { ...payload, keyId, signature };
}

/** Verify a partner badge through the keyring (by its keyId) — callers cannot supply the key. */
export function verifyPartnerVerificationBadge(badge: Ed25519PartnerBadge): boolean {
  const { keyId, signature, ...rest } = badge;
  return verifyWithKeyring(keyId, canonicalize(rest), signature).ok;
}

const SEED_PARTNER_MISSIONS: PartnerMission[] = [
  {
    id: "mission-startup-landing-lagos",
    partnerName: "АфроВейв Пэй и ФлаттерКрафт",
    partnerOrgType: "startup",
    regionTag: "Лагос · развивающиеся рынки",
    unchartedZoneName: "Неизведанный Сектор: Неоновая Бухта Лагоса",
    title: "Стартапу нужен лендинг и интерактивный калькулятор микроплатежей",
    briefSummary: "Спроектировать и сверстать адаптивный лендинг с калькулятором комиссий и поддержкой разных валют.",
    deliverableSpec: "Ссылка на GitHub/живое демо + Figma-макет + 90-сек устная защита архитектурного решения.",
    minHeroLevel: 3,
    requiredSkillNodes: ["web_layout_core", "interactive_state"],
    recommendedClasses: ["code_mage", "visual_architect", "producer"],
    reputationStake: 15,
    durationHours: 72,
    guardianBoss: {
      name: "Страж Врат: Архитектор Латентности",
      epithet: "Хранитель Входа в Неоновый Риф (Без подсказок и мнемоник)",
      hintsDisabled: true,
      questions: [
        {
          id: "gb-q1",
          prompt: "Клиент из сети 3G открывает лендинг с 12 МБ несжатых анимаций. Какой перенос принципа оптимизации критического пути рендеринга (CRP) решит проблему первого экрана?",
          options: [
            "Загрузить все скрипты синхронно в <head>",
            "Выделить inline critical CSS, отложить тяжёлые ассеты через lazy-loading и заменить видео на легковесный SVG/CSS-шейдер",
            "Увеличить частоту опроса сервера до 10 раз в секунду",
          ],
          correctIndex: 1,
          transferDomain: "Производительность веба и критический путь отрисовки",
        },
        {
          id: "gb-q2",
          prompt: "При расчёте валютных курсов с плавающей точкой (0.1 + 0.2) в JS возникает погрешность округления. Как правильно хранить и считать суммы в финтех-интерфейсе?",
          options: [
            "В целых минимальных единицах (копейки/центы/кобо) с использованием BigInt или целочисленной арифметики",
            "Использовать Math.random() для сглаживания",
            "Отключить отображение дробной части через CSS",
          ],
          correctIndex: 0,
          transferDomain: "Точная арифметика в финтехе",
        },
        {
          id: "gb-q3",
          prompt: "Пользователь теряется на форме регистрации из 14 полей. Какой принцип UX-прогрессивного раскрытия (Progressive Disclosure) повысит конверсию?",
          options: [
            "Сделать шрифт всех 14 полей в 2 раза мельче",
            "Разбить флоу на 2 понятных шага: сначала мгновенный расчёт ценности (1 поле), затем минимальная верификация",
            "Скрыть кнопку отправки до прокрутки 5 страниц текста",
          ],
          correctIndex: 1,
          transferDomain: "Продуктовый UX и архитектура конверсии",
        },
      ],
    },
    rewards: {
      discountCode: { code: "VOLNA-PRO-80", label: "80% скидка на облачный хостинг и UI-киты партнёра", pctOff: 80 },
      giftBox: { title: "Цифровой и мерч-набор «Строитель»", items: ["Лимитированное худи студии", "Годовая лицензия Design Tokens Pro"] },
      bountyPayoutUsd: 180,
      internshipFastTrack: { company: "ВолнаПэй", roleTitle: "Младший продуктовый инженер", interviewGuaranteed: true },
      badgeTitle: "Ed25519 · Архитектор финтех-лендингов",
    },
    workToPayMonths: 2,
    sponsorPoolId: "pool-afrowave-1000",
    updatedAt: 1762300000000,
  },
  {
    id: "mission-indie-sfx-ost",
    partnerName: "Небула Фордж — игровая инди-студия",
    partnerOrgType: "indie_studio",
    regionTag: "Международная · Лагос / Чэнду / Сан-Паулу",
    unchartedZoneName: "Неизведанный Сектор: Эфирный Каньон Полифонии",
    title: "Инди-студии нужен адаптивный саундтрек (афробитс и синтезаторная музыка) и набор боевых звуковых эффектов",
    briefSummary: "Создать трёхслойный динамический цикл для битвы с боссом (спокойствие → напряжение → кульминация) и шесть звуков ударов и заклинаний.",
    deliverableSpec: "Аудио-стемы (OGG/WAV), карта переходов FMOD/WebAudio и короткий разбор частотного баланса.",
    minHeroLevel: 2,
    requiredSkillNodes: ["audio_synthesis", "rhythm_dynamics"],
    recommendedClasses: ["sound_alchemist", "narrator", "visual_architect"],
    reputationStake: 10,
    durationHours: 48,
    guardianBoss: {
      name: "Страж Врат: Резонансный Голем Тишины",
      epithet: "Испытание Слуха и Частотного Переноса (Без подсказок)",
      hintsDisabled: true,
      questions: [
        {
          id: "gb-sfx-1",
          prompt: "В миксе одновременно звучат басовый синт (60–120 Гц) и удар бочки, создавая «муть». Какой приём решит конфликт без потери плотности?",
          options: [
            "Поднять громкость обоих каналов на +12 дБ",
            "Применить sidechain-компрессию баса от бочки и развести фундаментальные частоты эквалайзером",
            "Удалить все частоты ниже 1000 Гц",
          ],
          correctIndex: 1,
          transferDomain: "Сведение звука и частотная маскировка",
        },
        {
          id: "gb-sfx-2",
          prompt: "При бесшовном зацикливании (loop) боевой темы слышен щелчок на стыке конца и начала файла. В чём причина и решение?",
          options: [
            "Точка разреза не попадает на пересечение нуля (zero-crossing) или обрезает хвост реверберации — нужно резать по zero-crossing и запечь хвост в начало лупа",
            "Слишком низкий битрейт монитора",
            "Нужно перевести трек в моно 8 бит",
          ],
          correctIndex: 0,
          transferDomain: "Интерактивные звуковые петли для игр",
        },
        {
          id: "gb-sfx-3",
          prompt: "Как передать переход босса во 2-ю фазу ярости только средствами интерактивного аудио без остановки музыки?",
          options: [
            "Полностью выключить звук на 30 секунд",
            "Постепенно открыть фильтр верхних частот и кроссфейдом ввести перкуссионный полиритмический стем поверх базового риффа",
            "Случайно менять темп каждую секунду",
          ],
          correctIndex: 1,
          transferDomain: "Адаптивный нарративный саунд-дизайн",
        },
      ],
    },
    rewards: {
      discountCode: { code: "TUMANNOST-SYNTH-75", label: "75% скидка на VST-библиотеки и DAW-плагины", pctOff: 75 },
      giftBox: { title: "Набор звукорежиссёра", items: ["Студийные амбушюры и коллекционный винил саундтрека", "Пакет из 500 эксклюзивных сэмплов"] },
      bountyPayoutUsd: 150,
      internshipFastTrack: { company: "Туманность — инди-студия", roleTitle: "Младший саунд-дизайнер", interviewGuaranteed: true },
      badgeTitle: "Ed25519 · Мастер интерактивного звука",
    },
    workToPayMonths: 1,
    sponsorPoolId: "pool-nebula-creative-500",
    updatedAt: 1762300500000,
  },
  {
    id: "mission-nairobi-fintech-dashboard",
    partnerName: "Саванна Микро-Леджер и центр разработки в Найроби",
    partnerOrgType: "fintech_hub",
    regionTag: "Найроби · центр Восточной Африки",
    unchartedZoneName: "Неизведанный Сектор: Солнечная Цитадель Саванны",
    title: "Финтех-хабу в Найроби нужен офлайн-устойчивый дашборд кооперативов",
    briefSummary: "Разработать веб-приложение для учёта взносов и микрозаймов, которое работает офлайн и синхронизируется при восстановлении связи. Добавить понятную инфографику.",
    deliverableSpec: "Репозиторий с Service Worker / IndexedDB очередью синхронизации + UI-прототип + защита.",
    minHeroLevel: 4,
    requiredSkillNodes: ["offline_first_sync", "data_visualization"],
    recommendedClasses: ["code_mage", "visual_architect", "producer", "narrator"],
    reputationStake: 20,
    durationHours: 168,
    guardianBoss: {
      name: "Страж Врат: Хроно-Сфинкс Десинхронизации",
      epithet: "Испытание Офлайн-Архитектуры (Без подсказок)",
      hintsDisabled: true,
      questions: [
        {
          id: "gb-nai-1",
          prompt: "Два кассира в офлайн-режиме обновили баланс одного участника, а затем оба вышли в сеть. Какой паттерн предотвратит потерю одной из транзакций?",
          options: [
            "Перезаписать базу последним пришедшим JSON-файлом (Last-Write-Wins на весь баланс)",
            "Хранить неизменяемый журнал событий (append-only event log) с идемпотентными UUID транзакций и сверять сумму по операциям",
            "Очистить локальное хранилище при ошибке сети",
          ],
          correctIndex: 1,
          transferDomain: "Распределённые системы, работающие офлайн",
        },
        {
          id: "gb-nai-2",
          prompt: "Как сделать финансовый график понятным для пользователей со слабым зрением и на бюджетных экранах на ярком солнце?",
          options: [
            "Использовать бледно-серый текст на белом фоне",
            "Обеспечить контрастность WCAG AAA (≥7:1), дублировать цвет формой/паттерном и выводить крупные числовые итоги",
            "Показывать только 3D-круговую диаграмму без подписей",
          ],
          correctIndex: 1,
          transferDomain: "Доступная визуализация данных",
        },
        {
          id: "gb-nai-3",
          prompt: "При повторной отправке формы из-за таймаута сети сервер может списать средства дважды. Что обязано быть в API-запросе?",
          options: [
            "Ключ идемпотентности (Idempotency-Key), генерируемый клиентом на каждую операцию",
            "Случайный задержки setTimeout",
            "Передача пароля в URL-параметрах",
          ],
          correctIndex: 0,
          transferDomain: "Надёжная разработка API",
        },
      ],
    },
    rewards: {
      discountCode: { code: "SKOLKOVO-CLOUD-100", label: "100% грант на облачную инфраструктуру на 6 месяцев", pctOff: 100 },
      giftBox: { title: "Набор новатора", items: ["Повербанк на солнечной батарее и фирменный рюкзак хаба", "Сертификат резидента хаба"] },
      bountyPayoutUsd: 260,
      internshipFastTrack: { company: "Микрореестр (Казань)", roleTitle: "Фулстек-стажёр (ускоренный отбор)", interviewGuaranteed: true },
      badgeTitle: "Ed25519 · Инженер офлайн-финтеха",
    },
    workToPayMonths: 3,
    sponsorPoolId: "pool-afrowave-1000",
    updatedAt: 1762301000000,
  },
];

const SEED_SCHOLARSHIP_POOLS: SponsorScholarshipPool[] = [
  {
    id: "pool-afrowave-1000",
    sponsorName: "АфроВейв и Панафриканское технологическое сообщество",
    sponsorOrg: "Финансовый фонд АфроВейв",
    regionFocus: "Нигерия · Кения · Гана",
    totalSeats: 1000,
    claimedSeats: 642,
    subscriptionMonthsPerSeat: 6,
    workToPayEnabled: true,
    priorityTalentDomains: ["Фронтенд-разработка", "Офлайн-PWA", "Пользовательский опыт", "Безопасность финтех-систем"],
    recipientUserIds: ["stu-amara-lagos", "stu-roman-moscow"],
    updatedAt: 1762301500000,
  },
  {
    id: "pool-nebula-creative-500",
    sponsorName: "Небула Фордж и гильдия игрового звука",
    sponsorOrg: "Интерактивная студия Небула",
    regionFocus: "Международная программа для начинающих авторов",
    totalSeats: 500,
    claimedSeats: 318,
    subscriptionMonthsPerSeat: 6,
    workToPayEnabled: true,
    priorityTalentDomains: ["Адаптивный звук", "3D и визуальные эффекты", "Интерактивное повествование", "Шейдерная графика"],
    recipientUserIds: ["stu-kofi-accra", "stu-mei-chengdu"],
    updatedAt: 1762301600000,
  },
];

const SEED_GUILDS: RegionalGuild[] = [
  {
    id: "guild-women-in-tech-aurora",
    name: "🛡️ Орден Авроры: Безопасная Гильдия Женщин в IT и Креативе",
    region: "Москва · Казань · Новосибирск",
    language: "русский",
    category: "Безопасное сообщество и наставничество",
    safeWomenInTech: true,
    offlineHubName: "Хаб Сколково и клуб разработчиц Казани",
    offlineHubCity: "Москва / Казань",
    guildLevel: 9,
    memberCount: 428,
    mentors: ["Зайнаб Окафор (ведущий инженер ИИ)", "Анна Романова (руководитель UX)", "Елена Соколова (ведущий продюсер)"],
    members: ["stu-amara-lagos", "stu-priya-moscow", "stu-amina-nairobi"],
    updatedAt: 1762302000000,
  },
  {
    id: "guild-ihub-cchub-builders",
    name: "🌍 Альянс офлайн-хабов: Сколково × Казань × Иннополис",
    region: "Москва · Казань · Новосибирск",
    language: "русский",
    category: "Региональные сообщества и учебные встречи",
    safeWomenInTech: false,
    offlineHubName: "Хаб Сколково и лаборатория совместного творчества",
    offlineHubCity: "Москва / Казань",
    guildLevel: 11,
    memberCount: 615,
    mentors: ["Дмитрий Носов (амбассадор хаба)", "Камиль Мингазов (ведущий наставник хаба)"],
    members: ["stu-amara-lagos", "stu-roman-moscow", "stu-kofi-accra"],
    updatedAt: 1762302100000,
  },
  {
    id: "guild-afrobeats-shader-alchemy",
    name: "🎵 Цех звукорежиссёров и шейдер-архитекторов (афробитс и WebGL)",
    region: "Международное творческое сообщество",
    language: "русский",
    category: "Звук, графика и разработка игр",
    safeWomenInTech: false,
    offlineHubName: "Инди-лаборатория Новосибирска и звуковой хаб Ростова",
    offlineHubCity: "Новосибирск / Ростов",
    guildLevel: 8,
    memberCount: 290,
    mentors: ["Кирилл Мельников (композитор саундтреков)", "Лина Ветрова (технический художник)"],
    members: ["stu-kofi-accra", "stu-mei-chengdu"],
    updatedAt: 1762302200000,
  },
];

const SEED_SQUADS: CrossDisciplinarySquad[] = [
  {
    id: "squad-tri-continent-alpha",
    name: "⚡ Междисциплинарная команда «Меридиан-4» (Лагос · Москва · Чэнду)",
    missionId: "mission-startup-landing-lagos",
    timezoneBand: "Лагос UTC+1 → Москва UTC+3 → Чэнду UTC+8",
    language: "русский",
    targetLevel: 4,
    members: [
      { userId: "stu-amara-lagos", displayName: "Алина Орлова", roleClass: "code_mage", timezone: "Москва (UTC+3)", level: 5 },
      { userId: "stu-roman-moscow", displayName: "Роман Ветров", roleClass: "visual_architect", timezone: "Москва (UTC+3)", level: 4 },
      { userId: "stu-kofi-accra", displayName: "Кирилл Морозов", roleClass: "sound_alchemist", timezone: "Новосибирск (UTC+7)", level: 4 },
      { userId: "stu-mei-chengdu", displayName: "Мария Лебедева", roleClass: "producer", timezone: "Владивосток (UTC+10)", level: 5 },
    ],
    contributions: [
      {
        id: "contrib-1",
        memberUserId: "stu-amara-lagos",
        memberName: "Алина Орлова",
        roleClass: "code_mage",
        timezone: "Москва (UTC+3)",
        kind: "code_commit",
        title: "Ядро калькулятора валют на BigInt + Service Worker кэш",
        artifactUri: "https://github.com/meridian4/afrowave-calc/commit/8f92a1c",
        proofHash: "sha256:8f92a1c44d2e9b17a8c0e11234567890",
        createdAt: 1762303000000,
      },
      {
        id: "contrib-2",
        memberUserId: "stu-roman-moscow",
        memberName: "Роман Ветров",
        roleClass: "visual_architect",
        timezone: "Москва (UTC+3)",
        kind: "design_figma",
        title: "Дизайн-система высокой контрастности (WCAG AAA) и микро-анимации",
        artifactUri: "https://figma.com/file/meridian4-afrowave-ui",
        proofHash: "sha256:4b71e9012a3c8f55d99123456789abcd",
        createdAt: 1762303400000,
      },
      {
        id: "contrib-3",
        memberUserId: "stu-kofi-accra",
        memberName: "Кирилл Морозов",
        roleClass: "sound_alchemist",
        timezone: "Новосибирск (UTC+7)",
        kind: "audio_stem",
        title: "Тактильные аудио-отклики успешного перевода и фоновый Afrobeats-луп",
        artifactUri: "https://example.com/audio/meridian4-sfx-pack.ogg",
        proofHash: "sha256:9c12f4408b7e1123a00987654321fedc",
        createdAt: 1762303800000,
      },
    ],
    overnightUpdates: [
      {
        id: "ov-1",
        authorName: "Мария Лебедева (Владивосток, UTC+10)",
        roleClass: "producer",
        timezone: "Vladivostok_UTC+10",
        summaryText: "Провела стресс-тест воронки на 3G-профиле, обновила чек-лист сдачи для партнёра и закрыла 2 блокера по локализации.",
        videoNoteUri: "https://example.com/async-notes/mei-morning-handoff.webm",
        blockers: null,
        createdAt: 1762304000000,
      },
      {
        id: "ov-2",
        authorName: "Роман Ветров (Москва, UTC+3)",
        roleClass: "visual_architect",
        timezone: "Москва_UTC+3",
        summaryText: "Экспортировал SVG-спрайты и адаптивную сетку для мобильных экранов 360px. Передал верстку Amara в Лагос.",
        videoNoteUri: "https://example.com/async-notes/rohan-ui-handoff.webm",
        blockers: "Нужно подтвердить финальный оттенок акцента для ночной темы",
        createdAt: 1762304500000,
      },
      {
        id: "ov-3",
        authorName: "Алина Орлова (Москва, UTC+3)",
        roleClass: "code_mage",
        timezone: "Moscow_UTC+3",
        summaryText: "Подключила SVG-сетку Рохана, добавила идемпотентные ключи транзакций и зелёные unit-тесты.",
        videoNoteUri: "https://example.com/async-notes/amara-code-sync.webm",
        blockers: null,
        createdAt: 1762305000000,
      },
    ],
    updatedAt: 1762305000000,
  },
];

const SEED_JAMS: SeasonalJam[] = [
  {
    id: "jam-afrofuturism-48h",
    title: "🔥 Сезонный Джем 48ч: «Afrofuturism × Cyber-Steppes»",
    theme: "Устойчивые города будущего: игра, интерактивный комикс или музыкальный синтезатор за 48 часов",
    regionScope: "Лагос · Найроби · Москва · Алматы · Чэнду",
    durationHours: 48,
    prizePoolSummary: "$5,000 грантовый пул + 15 Fast-Track стажировок + мерч-боксы",
    partnerSponsor: "ВолнаПэй × Туманность × Сколково",
    participantsCount: 340,
    submissions: [
      {
        id: "jam-sub-1",
        squadOrUserId: "squad-tri-continent-alpha",
        title: "Solar Grid Rhythm: Тактический градостроительный симулятор с полиритмическим саундтреком",
        artifactUri: "https://example.com/jams/solar-grid-rhythm",
        submittedAt: 1762305200000,
      },
    ],
    status: "active",
    updatedAt: 1762305200000,
  },
];

const SEED_RELAYS: KnowledgeRelay[] = [
  {
    id: "relay-async-idempotency",
    topicId: "unit-idempotent-api",
    topicTitle: "Идемпотентность API и защита от двойного списания в 3G-сетях",
    courseId: "course-imported-python-alg",
    seniorUserId: "stu-amara-lagos",
    seniorName: "Амара Окафор (наставник, ур. 5)",
    juniorUserId: "stu-tunde-lagos",
    juniorName: "Тунде Адейеми (участник, ур. 2)",
    stage: "passed_on",
    stageOrder: 4,
    explanationTip: "Представь лифт: сколько бы раз ты ни нажал кнопку 5-го этажа, лифт не поедет на 25-й. Передавай уникальный UUID операции в заголовке Idempotency-Key и храни результат в таблице ключей.",
    miniTaskPrompt: "Напиши условие проверки ключа idempotencyKey в хранилище перед списанием баланса и верни сохранённый ответ при повторе.",
    miniTaskExpectedKeywords: ["idempotency", "return", "cache"],
    juniorSolution: null,
    seniorReviewNote: null,
    dualBonusAwarded: false,
    bonusSummary: null,
    updatedAt: 1762305500000,
  },
];

const SEED_FREELANCE_ORDERS: FreelanceEscrowOrder[] = [
  {
    id: "escrow-order-lagos-ui",
    title: "Редизайн экрана онбординга и иконок для локального маркетплейса",
    clientName: "Анна Носова",
    clientOrg: "КобоМаркет, Лагос",
    studentUserId: "stu-amara-lagos",
    studentName: "Алина Орлова",
    supervisorMentorId: "mentor-zainab",
    budgetUsd: 150,
    platformFeePct: 10,
    platformFeeUsd: 15,
    netPayoutUsd: 135,
    escrowStatus: "escrow_funded",
    deliverableUri: null,
    deliveryNotes: null,
    workToPayApplied: true,
    createdAt: 1762306000000,
    updatedAt: 1762306000000,
  },
];

const SEED_PROFILES: MulticlassProfile[] = [
  {
    userId: "stu-amara-lagos",
    displayName: "Алина Орлова",
    primaryClass: "code_mage",
    secondaryClass: "producer",
    classesXp: { code_mage: 640, visual_architect: 220, sound_alchemist: 90, narrator: 140, producer: 410, mentor: 320 },
    heroStats: { architecture: 88, aesthetics: 74, soundcraft: 52, storytelling: 68, leadership: 85, mentorship: 82 },
    visualEvolutionRank: 3,
    visualTierTitle: "Rank 3 · Uncharted Vanguard (Авангард Врат)",
    visualAuraStyle: "emerald_resonance",
    completedRealProjectsCount: 4,
    reputationScore: 245,
    workToPayMonthsEarned: 4,
    studioRoomTheme: "afrofuturist_atelier",
    studioExhibits: [
      {
        id: "exh-amara-1",
        slot: "main_desk",
        title: "Калькулятор микроплатежей ВолнаПэй (PWA)",
        projectType: "code_app",
        artifactUri: "https://github.com/amara/afrowave-pwa",
        verifiedSignature: "ed25519:afrowave-verified-01",
        placedAt: 1762302500000,
      },
    ],
    updatedAt: 1762305000000,
  },
  {
    userId: "stu-roman-moscow",
    displayName: "Роман Ветров",
    primaryClass: "visual_architect",
    secondaryClass: "code_mage",
    classesXp: { code_mage: 380, visual_architect: 710, sound_alchemist: 120, narrator: 260, producer: 290, mentor: 210 },
    heroStats: { architecture: 78, aesthetics: 94, soundcraft: 58, storytelling: 76, leadership: 72, mentorship: 74 },
    visualEvolutionRank: 3,
    visualTierTitle: "Rank 3 · Uncharted Vanguard (Авангард Врат)",
    visualAuraStyle: "emerald_resonance",
    completedRealProjectsCount: 3,
    reputationScore: 195,
    workToPayMonthsEarned: 2,
    studioRoomTheme: "cyber_loft",
    studioExhibits: [],
    updatedAt: 1762305000000,
  },
  {
    userId: "stu-kofi-accra",
    displayName: "Кирилл Морозов",
    primaryClass: "sound_alchemist",
    secondaryClass: "narrator",
    classesXp: { code_mage: 190, visual_architect: 240, sound_alchemist: 690, narrator: 450, producer: 210, mentor: 180 },
    heroStats: { architecture: 64, aesthetics: 76, soundcraft: 95, storytelling: 86, leadership: 70, mentorship: 68 },
    visualEvolutionRank: 2,
    visualTierTitle: "Rank 2 · Studio Artisan (Мастер Цеха)",
    visualAuraStyle: "cobalt_spark",
    completedRealProjectsCount: 2,
    reputationScore: 170,
    workToPayMonthsEarned: 2,
    studioRoomTheme: "indie_sound_forge",
    studioExhibits: [],
    updatedAt: 1762305000000,
  },
];

export interface PartnerMissionsEconomyStore {
  getOverview(userId?: string): Record<string, unknown>;
  putMission(m: PartnerMission): void;
  getMission(id: string): PartnerMission | undefined;
  listMissions(): PartnerMission[];
  putAttempt(a: PartnerMissionAttempt): void;
  getAttempt(missionId: string, userId: string): PartnerMissionAttempt | undefined;
  listAttempts(userId?: string): PartnerMissionAttempt[];
  fightEntranceGuardian(input: {
    missionId: string;
    userId: string;
    squadId?: string | null;
    heroLevel?: number;
    unlockedSkills?: string[];
    answers: number[];
    requestedHints?: boolean;
  }): {
    passedGate: boolean;
    gateError?: string;
    hintsDisabledEnforced: true;
    guardianDefeated: boolean;
    score: number;
    totalQuestions: number;
    attempt: PartnerMissionAttempt;
    mission: PartnerMission;
  };
  submitPartnerMission(input: {
    missionId: string;
    userId: string;
    displayName?: string;
    artifactUri: string;
    processNotes: string;
    oralDefenseText: string;
  }): {
    attempt: PartnerMissionAttempt;
    profile: MulticlassProfile;
    ed25519Verified: boolean;
    rewardsSummary: PartnerMissionRewardSpec;
    workToPayMonthsAdded: number;
  };
  putScholarshipPool(p: SponsorScholarshipPool): void;
  listScholarshipPools(): SponsorScholarshipPool[];
  claimScholarshipSeat(poolId: string, userId: string): SponsorScholarshipPool;
  putProfile(p: MulticlassProfile): void;
  getOrCreateProfile(userId: string, displayName?: string): MulticlassProfile;
  listProfiles(): MulticlassProfile[];
  updateMulticlass(input: {
    userId: string;
    displayName?: string;
    primaryClass: HeroCreativeClassId;
    secondaryClass?: HeroCreativeClassId | null;
    addClassXp?: Partial<Record<HeroCreativeClassId, number>>;
    completedRealProjectsDelta?: number;
    studioRoomTheme?: MulticlassProfile["studioRoomTheme"];
  }): MulticlassProfile;
  placeStudioExhibit(input: {
    userId: string;
    displayName?: string;
    slot: StudioExhibitItem["slot"];
    title: string;
    projectType: StudioExhibitItem["projectType"];
    artifactUri: string;
  }): { profile: MulticlassProfile; exhibit: StudioExhibitItem; exportBundle: Record<string, unknown> };
  exportStudioPortfolio(userId: string): Record<string, unknown>;
  putRelay(r: KnowledgeRelay): void;
  getRelay(id: string): KnowledgeRelay | undefined;
  listRelays(): KnowledgeRelay[];
  advanceKnowledgeRelay(input: {
    relayId?: string;
    topicId?: string;
    topicTitle?: string;
    courseId?: string;
    seniorUserId: string;
    seniorName?: string;
    juniorUserId?: string;
    juniorName?: string;
    targetStage: KnowledgeRelayStage;
    explanationTip?: string;
    miniTaskPrompt?: string;
  }): KnowledgeRelay;
  verifyJuniorKnowledgeRelay(input: {
    relayId: string;
    juniorUserId: string;
    juniorName?: string;
    juniorSolution: string;
    seniorReviewNote?: string;
  }): {
    relay: KnowledgeRelay;
    seniorProfile: MulticlassProfile;
    juniorProfile: MulticlassProfile;
  };
  putPeerReview(pr: PeerReviewEntry): void;
  listPeerReviews(): PeerReviewEntry[];
  submitPeerReview(input: {
    reviewerUserId: string;
    reviewerName?: string;
    authorUserId: string;
    authorName?: string;
    projectTitle: string;
    rubricScores: { architecture: number; uxClarity: number; originality: number; documentation: number };
    feedbackText: string;
  }): { review: PeerReviewEntry; reviewerProfile: MulticlassProfile };
  putGuild(g: RegionalGuild): void;
  listGuilds(): RegionalGuild[];
  joinGuild(guildId: string, userId: string): RegionalGuild;
  putSquad(s: CrossDisciplinarySquad): void;
  getSquad(id: string): CrossDisciplinarySquad | undefined;
  listSquads(): CrossDisciplinarySquad[];
  matchmakeSquad(input: {
    userId: string;
    displayName?: string;
    preferredRole: HeroCreativeClassId;
    timezone: string;
    language?: string;
    level?: number;
    missionId?: string;
  }): CrossDisciplinarySquad;
  recordSquadContribution(input: {
    squadId: string;
    memberUserId: string;
    memberName: string;
    roleClass: HeroCreativeClassId;
    timezone?: string;
    kind: SquadContributionRecord["kind"];
    title: string;
    artifactUri: string;
  }): { squad: CrossDisciplinarySquad; contribution: SquadContributionRecord };
  buildSquadOvernightDigest(squadId: string): {
    squadId: string;
    squadName: string;
    timezoneSpan: string;
    totalOvernightUpdates: number;
    totalVerifiedContributions: number;
    aiMorningSummaryRu: string;
    aiMorningSummaryEn: string;
    activeBlockers: string[];
    handoffChain: string[];
    updates: SquadOvernightUpdate[];
  };
  putJam(j: SeasonalJam): void;
  listJams(): SeasonalJam[];
  submitJamEntry(input: { jamId: string; squadOrUserId: string; title: string; artifactUri: string }): SeasonalJam;
  putFreelanceOrder(o: FreelanceEscrowOrder): void;
  getFreelanceOrder(id: string): FreelanceEscrowOrder | undefined;
  listFreelanceOrders(): FreelanceEscrowOrder[];
  createFreelanceOrder(input: {
    title: string;
    clientName: string;
    clientOrg: string;
    studentUserId: string;
    studentName: string;
    supervisorMentorId?: string;
    budgetUsd: number;
    platformFeePct?: number;
    workToPayApplied?: boolean;
  }): FreelanceEscrowOrder;
  fundFreelanceEscrow(orderId: string): FreelanceEscrowOrder;
  deliverFreelanceOrder(orderId: string, deliverableUri: string, deliveryNotes: string): FreelanceEscrowOrder;
  releaseFreelanceEscrow(orderId: string): { order: FreelanceEscrowOrder; studentProfile: MulticlassProfile };
  putHireRequest(h: EmployerHireRequest): void;
  listHireRequests(): EmployerHireRequest[];
  searchEmployerTalent(filters?: {
    roleClass?: string;
    minReputation?: number;
    minCompletedProjects?: number;
    region?: string;
  }): {
    candidates: {
      userId: string;
      displayName: string;
      primaryClass: HeroCreativeClassId;
      secondaryClass: HeroCreativeClassId | null;
      visualEvolutionRank: number;
      visualTierTitle: string;
      completedRealProjectsCount: number;
      reputationScore: number;
      verifiedContributionsCount: number;
      ed25519BadgesCount: number;
    }[];
  };
  createEmployerHireRequest(input: {
    employerName: string;
    employerOrg: string;
    candidateUserId: string;
    roleOffered: string;
    offerType?: EmployerHireRequest["offerType"];
    message: string;
    verifiedSkillsMatched?: string[];
  }): EmployerHireRequest;
  getPlatformImpactMetrics(): {
    jobOrFirstPaidOrderPct: number;
    incomeGrowth6To12mPct: number;
    retention90dSquadPct: number;
    retention90dSoloPct: number;
    avgPeerReviewHelpfulness: number;
    emergingMarketsParityIndex: number;
    activeSponsorScholarshipSeats: number;
    totalWorkToPayMonthsGranted: number;
    verifiedPartnerArtifactsCount: number;
  };
}

const STAGE_ORDER_MAP: Record<KnowledgeRelayStage, 1 | 2 | 3 | 4 | 5> = {
  received: 1,
  mastered: 2,
  reviewed: 3,
  passed_on: 4,
  verified_junior: 5,
};

export function memPartnerMissionsStore(): PartnerMissionsEconomyStore {
  const missions = new Map<string, PartnerMission>();
  const attempts = new Map<string, PartnerMissionAttempt>();
  const pools = new Map<string, SponsorScholarshipPool>();
  const profiles = new Map<string, MulticlassProfile>();
  const relays = new Map<string, KnowledgeRelay>();
  const peerReviews = new Map<string, PeerReviewEntry>();
  const guilds = new Map<string, RegionalGuild>();
  const squads = new Map<string, CrossDisciplinarySquad>();
  const jams = new Map<string, SeasonalJam>();
  const freelanceOrders = new Map<string, FreelanceEscrowOrder>();
  const hireRequests = new Map<string, EmployerHireRequest>();

  for (const m of SEED_PARTNER_MISSIONS) missions.set(m.id, structuredClone(m));
  for (const p of SEED_SCHOLARSHIP_POOLS) pools.set(p.id, structuredClone(p));
  for (const pr of SEED_PROFILES) profiles.set(pr.userId, structuredClone(pr));
  for (const r of SEED_RELAYS) relays.set(r.id, structuredClone(r));
  for (const g of SEED_GUILDS) guilds.set(g.id, structuredClone(g));
  for (const s of SEED_SQUADS) squads.set(s.id, structuredClone(s));
  for (const j of SEED_JAMS) jams.set(j.id, structuredClone(j));
  for (const o of SEED_FREELANCE_ORDERS) freelanceOrders.set(o.id, structuredClone(o));

  const store: PartnerMissionsEconomyStore = {
    getOverview(userId = "stu-amara-lagos") {
      const profile = store.getOrCreateProfile(userId);
      return {
        missions: store.listMissions(),
        attempts: store.listAttempts(userId),
        scholarshipPools: store.listScholarshipPools(),
        profile,
        relays: store.listRelays(),
        peerReviews: store.listPeerReviews(),
        guilds: store.listGuilds(),
        squads: store.listSquads(),
        jams: store.listJams(),
        freelanceOrders: store.listFreelanceOrders(),
        hireRequests: store.listHireRequests(),
        impactMetrics: store.getPlatformImpactMetrics(),
        multiclassCatalog: MULTICLASS_CATALOG,
        visualEvolutionTiers: VISUAL_EVOLUTION_TIERS,
      };
    },
    putMission(m) {
      missions.set(m.id, m);
    },
    getMission(id) {
      return missions.get(id);
    },
    listMissions() {
      return [...missions.values()].sort((a, b) => b.updatedAt - a.updatedAt);
    },
    putAttempt(a) {
      attempts.set(a.id, a);
    },
    getAttempt(missionId, userId) {
      return [...attempts.values()].find((a) => a.missionId === missionId && a.userId === userId);
    },
    listAttempts(userId) {
      const all = [...attempts.values()].sort((a, b) => b.updatedAt - a.updatedAt);
      return userId ? all.filter((a) => a.userId === userId) : all;
    },
    fightEntranceGuardian(input) {
      const mission = missions.get(input.missionId) ?? [...missions.values()][0]!;
      const heroLevel = input.heroLevel ?? 5;
      if (heroLevel < mission.minHeroLevel) {
        const existing = store.getAttempt(mission.id, input.userId);
        const lockedAttempt: PartnerMissionAttempt = existing ?? {
          id: `att-${uuid().slice(0, 8)}`,
          missionId: mission.id,
          userId: input.userId,
          squadId: input.squadId ?? null,
          guardianDefeated: false,
          guardianScore: 0,
          hintsDisabledEnforced: true,
          startedAt: null,
          deadlineAt: null,
          status: "locked",
          artifactUri: null,
          processNotes: null,
          oralDefenseText: null,
          rewardsGranted: [],
          ed25519Badge: null,
          submittedAt: null,
          updatedAt: Date.now(),
        };
        store.putAttempt(lockedAttempt);
        return {
          passedGate: false,
          gateError: `LEVEL_GATE_LOCKED: requires Hero Level ${mission.minHeroLevel}`,
          hintsDisabledEnforced: true,
          guardianDefeated: false,
          score: 0,
          totalQuestions: mission.guardianBoss.questions.length,
          attempt: lockedAttempt,
          mission,
        };
      }

      const qs = mission.guardianBoss.questions;
      let score = 0;
      qs.forEach((q, idx) => {
        if (Number(input.answers[idx]) === q.correctIndex) score++;
      });
      const guardianDefeated = score >= Math.ceil(qs.length * 0.66);
      const now = Date.now();
      const prev = store.getAttempt(mission.id, input.userId);
      const attempt: PartnerMissionAttempt = {
        id: prev?.id ?? `att-${uuid().slice(0, 8)}`,
        missionId: mission.id,
        userId: input.userId,
        squadId: input.squadId ?? prev?.squadId ?? null,
        guardianDefeated,
        guardianScore: score,
        hintsDisabledEnforced: true,
        startedAt: guardianDefeated ? now : null,
        deadlineAt: guardianDefeated ? now + mission.durationHours * 3600_000 : null,
        status: guardianDefeated ? "active_expedition" : "guardian_failed",
        artifactUri: prev?.artifactUri ?? null,
        processNotes: prev?.processNotes ?? null,
        oralDefenseText: prev?.oralDefenseText ?? null,
        rewardsGranted: prev?.rewardsGranted ?? [],
        ed25519Badge: prev?.ed25519Badge ?? null,
        submittedAt: prev?.submittedAt ?? null,
        updatedAt: now,
      };
      store.putAttempt(attempt);
      return {
        passedGate: true,
        hintsDisabledEnforced: true,
        guardianDefeated,
        score,
        totalQuestions: qs.length,
        attempt,
        mission,
      };
    },
    submitPartnerMission(input) {
      const mission = missions.get(input.missionId) ?? [...missions.values()][0]!;
      const prev = store.getAttempt(mission.id, input.userId);
      if (!prev || !prev.guardianDefeated) {
        throw new Error("GUARDIAN_BOSS_NOT_DEFEATED");
      }
      if (!input.artifactUri.trim() || !input.oralDefenseText.trim()) {
        throw new Error("MISSING_ARTIFACTS");
      }
      const now = Date.now();
      const badge = signPartnerVerificationBadge({
        badgeId: `badge-${uuid().slice(0, 8)}`,
        missionId: mission.id,
        partnerName: mission.partnerName,
        userId: input.userId,
        artifactUri: input.artifactUri.trim(),
        issuedAt: now,
      });
      const rewardsGranted = [
        `discount_code:${mission.rewards.discountCode.code}`,
        `gift_box:${mission.rewards.giftBox.title}`,
        `bounty_payout:$${mission.rewards.bountyPayoutUsd}`,
        `internship_fast_track:${mission.rewards.internshipFastTrack.company} (${mission.rewards.internshipFastTrack.roleTitle})`,
        `ed25519_badge:${badge.badgeId}`,
      ];
      const attempt: PartnerMissionAttempt = {
        ...prev,
        status: "completed",
        artifactUri: input.artifactUri.trim(),
        processNotes: input.processNotes.trim(),
        oralDefenseText: input.oralDefenseText.trim(),
        rewardsGranted,
        ed25519Badge: badge,
        submittedAt: now,
        updatedAt: now,
      };
      store.putAttempt(attempt);

      const profile = store.getOrCreateProfile(input.userId, input.displayName);
      const nextProjects = profile.completedRealProjectsCount + 1;
      const evo = computeVisualEvolutionFromProjects(nextProjects);
      const updatedProfile: MulticlassProfile = {
        ...profile,
        completedRealProjectsCount: nextProjects,
        visualEvolutionRank: evo.rank,
        visualTierTitle: evo.title,
        visualAuraStyle: evo.auraStyle,
        reputationScore: profile.reputationScore + mission.reputationStake + 30,
        workToPayMonthsEarned: profile.workToPayMonthsEarned + mission.workToPayMonths,
        classesXp: {
          ...profile.classesXp,
          [profile.primaryClass]: (profile.classesXp[profile.primaryClass] ?? 0) + 180,
          ...(profile.secondaryClass
            ? { [profile.secondaryClass]: (profile.classesXp[profile.secondaryClass] ?? 0) + 110 }
            : {}),
        },
        updatedAt: now,
      };
      store.putProfile(updatedProfile);

      return {
        attempt,
        profile: updatedProfile,
        ed25519Verified: verifyPartnerVerificationBadge(badge),
        rewardsSummary: mission.rewards,
        workToPayMonthsAdded: mission.workToPayMonths,
      };
    },
    putScholarshipPool(p) {
      pools.set(p.id, p);
    },
    listScholarshipPools() {
      return [...pools.values()].sort((a, b) => b.updatedAt - a.updatedAt);
    },
    claimScholarshipSeat(poolId, userId) {
      const pool = pools.get(poolId) ?? [...pools.values()][0]!;
      const recipients = new Set(pool.recipientUserIds);
      if (!recipients.has(userId) && pool.claimedSeats < pool.totalSeats) {
        recipients.add(userId);
        pool.claimedSeats += 1;
      }
      pool.recipientUserIds = [...recipients];
      pool.updatedAt = Date.now();
      store.putScholarshipPool(pool);
      const prof = store.getOrCreateProfile(userId);
      store.putProfile({
        ...prof,
        workToPayMonthsEarned: prof.workToPayMonthsEarned + pool.subscriptionMonthsPerSeat,
        updatedAt: Date.now(),
      });
      return pool;
    },
    putProfile(p) {
      profiles.set(p.userId, p);
    },
    getOrCreateProfile(userId, displayName) {
      const existing = profiles.get(userId);
      if (existing) return existing;
      const created: MulticlassProfile = {
        userId,
        displayName: displayName || "Герой Студии",
        primaryClass: "code_mage",
        secondaryClass: "visual_architect",
        classesXp: { code_mage: 120, visual_architect: 80, sound_alchemist: 40, narrator: 40, producer: 60, mentor: 50 },
        heroStats: { architecture: 60, aesthetics: 58, soundcraft: 45, storytelling: 50, leadership: 55, mentorship: 52 },
        visualEvolutionRank: 1,
        visualTierTitle: VISUAL_EVOLUTION_TIERS[0]!.title,
        visualAuraStyle: VISUAL_EVOLUTION_TIERS[0]!.auraStyle,
        completedRealProjectsCount: 0,
        reputationScore: 100,
        workToPayMonthsEarned: 1,
        studioRoomTheme: "cyber_loft",
        studioExhibits: [],
        updatedAt: Date.now(),
      };
      store.putProfile(created);
      return created;
    },
    listProfiles() {
      return [...profiles.values()].sort((a, b) => b.reputationScore - a.reputationScore);
    },
    updateMulticlass(input) {
      const cur = store.getOrCreateProfile(input.userId, input.displayName);
      const classesXp = { ...cur.classesXp };
      if (input.addClassXp) {
        for (const [k, v] of Object.entries(input.addClassXp)) {
          const cid = k as HeroCreativeClassId;
          classesXp[cid] = (classesXp[cid] ?? 0) + Math.max(0, Number(v || 0));
        }
      }
      // Visual evolution strictly depends on completedRealProjectsCount, NEVER raw XP grinding alone!
      const nextProjects = Math.max(0, cur.completedRealProjectsCount + Number(input.completedRealProjectsDelta ?? 0));
      const evo = computeVisualEvolutionFromProjects(nextProjects);
      const updated: MulticlassProfile = {
        ...cur,
        displayName: input.displayName || cur.displayName,
        primaryClass: input.primaryClass || cur.primaryClass,
        secondaryClass: input.secondaryClass !== undefined ? input.secondaryClass : cur.secondaryClass,
        classesXp,
        completedRealProjectsCount: nextProjects,
        visualEvolutionRank: evo.rank,
        visualTierTitle: evo.title,
        visualAuraStyle: evo.auraStyle,
        studioRoomTheme: input.studioRoomTheme || cur.studioRoomTheme,
        updatedAt: Date.now(),
      };
      store.putProfile(updated);
      return updated;
    },
    placeStudioExhibit(input) {
      const cur = store.getOrCreateProfile(input.userId, input.displayName);
      const badgeSig = signPartnerVerificationBadge({
        badgeId: `exh-${uuid().slice(0, 6)}`,
        missionId: "studio-portfolio",
        partnerName: "Проверка студией",
        userId: input.userId,
        artifactUri: input.artifactUri,
        issuedAt: Date.now(),
      }).signature.slice(0, 32);
      const exhibit: StudioExhibitItem = {
        id: `exhibit-${uuid().slice(0, 8)}`,
        slot: input.slot,
        title: input.title,
        projectType: input.projectType,
        artifactUri: input.artifactUri,
        verifiedSignature: `ed25519:${badgeSig}`,
        placedAt: Date.now(),
      };
      const filtered = cur.studioExhibits.filter((e) => e.slot !== input.slot);
      const updated: MulticlassProfile = {
        ...cur,
        studioExhibits: [...filtered, exhibit],
        updatedAt: Date.now(),
      };
      store.putProfile(updated);
      return {
        profile: updated,
        exhibit,
        exportBundle: store.exportStudioPortfolio(input.userId),
      };
    },
    exportStudioPortfolio(userId) {
      const prof = store.getOrCreateProfile(userId);
      const userContribs = [...squads.values()].flatMap((s) =>
        s.contributions.filter((c) => c.memberUserId === userId),
      );
      return {
        schemaVersion: "studio.portfolio.v1",
        userId: prof.userId,
        displayName: prof.displayName,
        multiclassIdentity: {
          primaryClass: prof.primaryClass,
          secondaryClass: prof.secondaryClass,
          visualEvolutionRank: prof.visualEvolutionRank,
          visualTierTitle: prof.visualTierTitle,
          completedRealProjectsCount: prof.completedRealProjectsCount,
          reputationScore: prof.reputationScore,
        },
        studioRoomTheme: prof.studioRoomTheme,
        exhibits: prof.studioExhibits,
        transparentSquadContributions: userContribs,
        exportTargets: {
          githubReadmeMarkdown: `# ${prof.displayName} — ${prof.visualTierTitle}\n- Основная специализация: ${prof.primaryClass}\n- Подтверждённые проекты: ${prof.completedRealProjectsCount}\n- Работы: ${prof.studioExhibits.map((e) => e.title).join(", ")}`,
          behanceCaseStudyUrl: `https://behance.net/gallery/${encodeURIComponent(prof.userId)}`,
          standaloneShareCardUrl: `https://example.com/portfolio/${encodeURIComponent(prof.userId)}`,
        },
        exportedAt: Date.now(),
      };
    },
    putRelay(r) {
      relays.set(r.id, r);
    },
    getRelay(id) {
      return relays.get(id);
    },
    listRelays() {
      return [...relays.values()].sort((a, b) => b.updatedAt - a.updatedAt);
    },
    advanceKnowledgeRelay(input) {
      const id = input.relayId && relays.has(input.relayId) ? input.relayId : input.relayId || `relay-${uuid().slice(0, 8)}`;
      const prev = relays.get(id);
      const stage = input.targetStage;
      const stageOrder = STAGE_ORDER_MAP[stage] ?? 1;
      const updated: KnowledgeRelay = {
        id,
        topicId: input.topicId || prev?.topicId || "unit-core-relay",
        topicTitle: input.topicTitle || prev?.topicTitle || "Передача Архитектурного Принципа",
        courseId: input.courseId || prev?.courseId || "course-math-5",
        seniorUserId: input.seniorUserId || prev?.seniorUserId || "stu-amara-lagos",
        seniorName: input.seniorName || prev?.seniorName || "Старший наставник",
        juniorUserId: input.juniorUserId ?? prev?.juniorUserId ?? "stu-tunde-lagos",
        juniorName: input.juniorName ?? prev?.juniorName ?? "Младший ученик",
        stage,
        stageOrder,
        explanationTip: input.explanationTip ?? prev?.explanationTip ?? "Объяснение старшего товарища с практическим примером",
        miniTaskPrompt: input.miniTaskPrompt ?? prev?.miniTaskPrompt ?? "Реши проверочную мини-задачу на перенос принципа",
        miniTaskExpectedKeywords: prev?.miniTaskExpectedKeywords ?? ["idempotency", "return", "cache"],
        juniorSolution: prev?.juniorSolution ?? null,
        seniorReviewNote: prev?.seniorReviewNote ?? null,
        dualBonusAwarded: prev?.dualBonusAwarded ?? false,
        bonusSummary: prev?.bonusSummary ?? null,
        updatedAt: Date.now(),
      };
      store.putRelay(updated);
      return updated;
    },
    verifyJuniorKnowledgeRelay(input) {
      const prev = relays.get(input.relayId) ?? [...relays.values()][0]!;
      const bonusSummary = {
        seniorReputationDelta: 45,
        juniorReputationDelta: 30,
        seniorMentorXpDelta: 120,
        juniorCardActivationBoost: 2,
        relayBadgeTitle: "🔥 Двойной Бонус Эстафеты Знаний (Senior × Junior)",
      };
      const updated: KnowledgeRelay = {
        ...prev,
        juniorUserId: input.juniorUserId || prev.juniorUserId || "stu-tunde-lagos",
        juniorName: input.juniorName || prev.juniorName || "Тимур Адеев",
        stage: "verified_junior",
        stageOrder: 5,
        juniorSolution: input.juniorSolution,
        seniorReviewNote: input.seniorReviewNote || "Отличное решение! Принцип усвоен и проверен в деле.",
        dualBonusAwarded: true,
        bonusSummary,
        updatedAt: Date.now(),
      };
      store.putRelay(updated);

      const seniorProfile = store.getOrCreateProfile(updated.seniorUserId, updated.seniorName);
      const nextSenior: MulticlassProfile = {
        ...seniorProfile,
        reputationScore: seniorProfile.reputationScore + bonusSummary.seniorReputationDelta,
        classesXp: {
          ...seniorProfile.classesXp,
          mentor: (seniorProfile.classesXp.mentor ?? 0) + bonusSummary.seniorMentorXpDelta,
        },
        heroStats: {
          ...seniorProfile.heroStats,
          mentorship: Math.min(100, seniorProfile.heroStats.mentorship + 8),
        },
        updatedAt: Date.now(),
      };
      store.putProfile(nextSenior);

      const juniorProfile = store.getOrCreateProfile(updated.juniorUserId!, updated.juniorName ?? undefined);
      const nextJunior: MulticlassProfile = {
        ...juniorProfile,
        reputationScore: juniorProfile.reputationScore + bonusSummary.juniorReputationDelta,
        classesXp: {
          ...juniorProfile.classesXp,
          [juniorProfile.primaryClass]: (juniorProfile.classesXp[juniorProfile.primaryClass] ?? 0) + 90,
        },
        updatedAt: Date.now(),
      };
      store.putProfile(nextJunior);

      return { relay: updated, seniorProfile: nextSenior, juniorProfile: nextJunior };
    },
    putPeerReview(pr) {
      peerReviews.set(pr.id, pr);
    },
    listPeerReviews() {
      return [...peerReviews.values()].sort((a, b) => b.createdAt - a.createdAt);
    },
    submitPeerReview(input) {
      const scores = input.rubricScores;
      const avgRubric =
        (Number(scores.architecture ?? 4) +
          Number(scores.uxClarity ?? 4) +
          Number(scores.originality ?? 4) +
          Number(scores.documentation ?? 4)) /
        4;
      const depthBonus = Math.min(25, Math.floor(input.feedbackText.trim().length / 10));
      const helpfulnessScore = Math.min(100, Math.round(avgRubric * 15 + depthBonus));
      const reputationAwarded = Math.max(15, Math.round(helpfulnessScore * 0.35));
      const mentorXpAwarded = Math.max(25, Math.round(helpfulnessScore * 0.6));
      const review: PeerReviewEntry = {
        id: `pr-${uuid().slice(0, 8)}`,
        reviewerUserId: input.reviewerUserId,
        reviewerName: input.reviewerName || "Рецензент Цеха",
        authorUserId: input.authorUserId,
        authorName: input.authorName || "Автор Проекта",
        projectTitle: input.projectTitle,
        rubricScores: {
          architecture: Number(scores.architecture ?? 5),
          uxClarity: Number(scores.uxClarity ?? 5),
          originality: Number(scores.originality ?? 5),
          documentation: Number(scores.documentation ?? 5),
        },
        feedbackText: input.feedbackText,
        helpfulnessScore,
        reputationAwarded,
        mentorXpAwarded,
        createdAt: Date.now(),
      };
      store.putPeerReview(review);

      const prof = store.getOrCreateProfile(input.reviewerUserId, input.reviewerName);
      const updatedProfile: MulticlassProfile = {
        ...prof,
        reputationScore: prof.reputationScore + reputationAwarded,
        classesXp: {
          ...prof.classesXp,
          mentor: (prof.classesXp.mentor ?? 0) + mentorXpAwarded,
        },
        updatedAt: Date.now(),
      };
      store.putProfile(updatedProfile);
      return { review, reviewerProfile: updatedProfile };
    },
    putGuild(g) {
      guilds.set(g.id, g);
    },
    listGuilds() {
      return [...guilds.values()].sort((a, b) => b.guildLevel - a.guildLevel);
    },
    joinGuild(guildId, userId) {
      const g = guilds.get(guildId) ?? [...guilds.values()][0]!;
      if (!g.members.includes(userId)) {
        g.members.push(userId);
        g.memberCount += 1;
      }
      g.updatedAt = Date.now();
      store.putGuild(g);
      return g;
    },
    putSquad(s) {
      squads.set(s.id, s);
    },
    getSquad(id) {
      return squads.get(id);
    },
    listSquads() {
      return [...squads.values()].sort((a, b) => b.updatedAt - a.updatedAt);
    },
    matchmakeSquad(input) {
      const existing = [...squads.values()][0]!;
      const alreadyIn = existing.members.some((m) => m.userId === input.userId);
      if (!alreadyIn && existing.members.length < 6) {
        existing.members.push({
          userId: input.userId,
          displayName: input.displayName || "Герой Отряда",
          roleClass: input.preferredRole,
          timezone: input.timezone || "Москва (UTC+3)",
          level: input.level ?? 4,
        });
        existing.updatedAt = Date.now();
        store.putSquad(existing);
        return existing;
      }
      if (alreadyIn) return existing;
      const newSquad: CrossDisciplinarySquad = {
        id: `squad-${uuid().slice(0, 8)}`,
        name: `⚡ Кросс-Студия «Nova-${existing.members.length}»`,
        missionId: input.missionId ?? "mission-startup-landing-lagos",
        timezoneBand: `${input.timezone || "UTC+3"} · международная команда`,
        language: input.language || "en / ru",
        targetLevel: input.level ?? 4,
        members: [
          {
            userId: input.userId,
            displayName: input.displayName || "Герой Отряда",
            roleClass: input.preferredRole,
            timezone: input.timezone || "Москва (UTC+3)",
            level: input.level ?? 4,
          },
          { userId: "comp-visual", displayName: "Амина (визуал)", roleClass: "visual_architect", timezone: "Казань (UTC+3)", level: 4 },
          { userId: "comp-sound", displayName: "Kofi (Sound)", roleClass: "sound_alchemist", timezone: "Новосибирск (UTC+7)", level: 4 },
        ],
        contributions: [],
        overnightUpdates: [],
        updatedAt: Date.now(),
      };
      store.putSquad(newSquad);
      return newSquad;
    },
    recordSquadContribution(input) {
      const squad = squads.get(input.squadId) ?? [...squads.values()][0]!;
      const now = Date.now();
      const proofHash =
        "sha256:" +
        crypto
          .createHash("sha256")
          .update(`${squad.id}:${input.memberUserId}:${input.kind}:${input.artifactUri}:${now}`)
          .digest("hex")
          .slice(0, 32);
      const contribution: SquadContributionRecord = {
        id: `contrib-${uuid().slice(0, 8)}`,
        memberUserId: input.memberUserId,
        memberName: input.memberName,
        roleClass: input.roleClass,
        timezone: input.timezone || "Москва (UTC+3)",
        kind: input.kind,
        title: input.title,
        artifactUri: input.artifactUri,
        proofHash,
        createdAt: now,
      };
      squad.contributions.push(contribution);
      squad.overnightUpdates.push({
        id: `ov-${uuid().slice(0, 8)}`,
        authorName: `${input.memberName} (${input.timezone || "UTC+1"})`,
        roleClass: input.roleClass,
        timezone: input.timezone || "Moscow_UTC+3",
        summaryText: `[${input.kind}] ${input.title} → ${input.artifactUri}`,
        videoNoteUri: null,
        blockers: null,
        createdAt: now,
      });
      squad.updatedAt = now;
      store.putSquad(squad);
      return { squad, contribution };
    },
    buildSquadOvernightDigest(squadId) {
      const squad = squads.get(squadId) ?? [...squads.values()][0]!;
      const activeBlockers = squad.overnightUpdates
        .map((u) => u.blockers)
        .filter((b): b is string => Boolean(b));
      const handoffChain = squad.overnightUpdates.map(
        (u) => `${u.authorName} [${u.roleClass}]: ${u.summaryText}`,
      );
      return {
        squadId: squad.id,
        squadName: squad.name,
        timezoneSpan: squad.timezoneBand,
        totalOvernightUpdates: squad.overnightUpdates.length,
        totalVerifiedContributions: squad.contributions.length,
        aiMorningSummaryRu: `🌅 ИИ-Сводка «Что сделано за ночь» (${squad.name}): команда передала эстафету через часовые пояса (${squad.timezoneBand}). Зафиксировано ${squad.contributions.length} криптографически подтверждённых артефактов и ${squad.overnightUpdates.length} асинхронных обновлений.`,
        aiMorningSummaryEn: `🌅 Overnight AI Digest (${squad.name}): seamless handoff across ${squad.timezoneBand} with ${squad.contributions.length} cryptographically attributed contributions and ${squad.overnightUpdates.length} async updates.`,
        activeBlockers,
        handoffChain,
        updates: squad.overnightUpdates,
      };
    },
    putJam(j) {
      jams.set(j.id, j);
    },
    listJams() {
      return [...jams.values()].sort((a, b) => b.updatedAt - a.updatedAt);
    },
    submitJamEntry(input) {
      const jam = jams.get(input.jamId) ?? [...jams.values()][0]!;
      jam.submissions.push({
        id: `jam-sub-${uuid().slice(0, 8)}`,
        squadOrUserId: input.squadOrUserId,
        title: input.title,
        artifactUri: input.artifactUri,
        submittedAt: Date.now(),
      });
      jam.participantsCount += 1;
      jam.updatedAt = Date.now();
      store.putJam(jam);
      return jam;
    },
    putFreelanceOrder(o) {
      freelanceOrders.set(o.id, o);
    },
    getFreelanceOrder(id) {
      return freelanceOrders.get(id);
    },
    listFreelanceOrders() {
      return [...freelanceOrders.values()].sort((a, b) => b.updatedAt - a.updatedAt);
    },
    createFreelanceOrder(input) {
      const budget = Math.max(20, Number(input.budgetUsd || 100));
      const feePct = Math.max(5, Math.min(20, Number(input.platformFeePct ?? 10)));
      const feeUsd = Math.round(budget * (feePct / 100) * 100) / 100;
      const netUsd = Math.round((budget - feeUsd) * 100) / 100;
      const now = Date.now();
      const order: FreelanceEscrowOrder = {
        id: `escrow-${uuid().slice(0, 8)}`,
        title: input.title,
        clientName: input.clientName,
        clientOrg: input.clientOrg,
        studentUserId: input.studentUserId,
        studentName: input.studentName,
        supervisorMentorId: input.supervisorMentorId ?? "mentor-zainab",
        budgetUsd: budget,
        platformFeePct: feePct,
        platformFeeUsd: feeUsd,
        netPayoutUsd: netUsd,
        escrowStatus: "created",
        deliverableUri: null,
        deliveryNotes: null,
        workToPayApplied: Boolean(input.workToPayApplied ?? true),
        createdAt: now,
        updatedAt: now,
      };
      store.putFreelanceOrder(order);
      return order;
    },
    fundFreelanceEscrow(orderId) {
      const order = freelanceOrders.get(orderId) ?? [...freelanceOrders.values()][0]!;
      const updated: FreelanceEscrowOrder = {
        ...order,
        escrowStatus: "escrow_funded",
        updatedAt: Date.now(),
      };
      store.putFreelanceOrder(updated);
      return updated;
    },
    deliverFreelanceOrder(orderId, deliverableUri, deliveryNotes) {
      const order = freelanceOrders.get(orderId) ?? [...freelanceOrders.values()][0]!;
      const updated: FreelanceEscrowOrder = {
        ...order,
        escrowStatus: "delivered",
        deliverableUri,
        deliveryNotes,
        updatedAt: Date.now(),
      };
      store.putFreelanceOrder(updated);
      return updated;
    },
    releaseFreelanceEscrow(orderId) {
      const order = freelanceOrders.get(orderId) ?? [...freelanceOrders.values()][0]!;
      const updated: FreelanceEscrowOrder = {
        ...order,
        escrowStatus: "released",
        updatedAt: Date.now(),
      };
      store.putFreelanceOrder(updated);

      const prof = store.getOrCreateProfile(order.studentUserId, order.studentName);
      const nextProjects = prof.completedRealProjectsCount + 1;
      const evo = computeVisualEvolutionFromProjects(nextProjects);
      const updatedProfile: MulticlassProfile = {
        ...prof,
        completedRealProjectsCount: nextProjects,
        visualEvolutionRank: evo.rank,
        visualTierTitle: evo.title,
        visualAuraStyle: evo.auraStyle,
        reputationScore: prof.reputationScore + 35,
        workToPayMonthsEarned: prof.workToPayMonthsEarned + (order.workToPayApplied ? 1 : 0),
        updatedAt: Date.now(),
      };
      store.putProfile(updatedProfile);
      return { order: updated, studentProfile: updatedProfile };
    },
    putHireRequest(h) {
      hireRequests.set(h.id, h);
    },
    listHireRequests() {
      return [...hireRequests.values()].sort((a, b) => b.createdAt - a.createdAt);
    },
    searchEmployerTalent(filters) {
      const allProfiles = store.listProfiles();
      const candidates = allProfiles
        .filter((p) => {
          if (filters?.roleClass && filters.roleClass !== "all") {
            if (p.primaryClass !== filters.roleClass && p.secondaryClass !== filters.roleClass) return false;
          }
          if (filters?.minReputation && p.reputationScore < filters.minReputation) return false;
          if (filters?.minCompletedProjects && p.completedRealProjectsCount < filters.minCompletedProjects) return false;
          return true;
        })
        .map((p) => {
          const verifiedContributionsCount = [...squads.values()].reduce(
            (acc, sq) => acc + sq.contributions.filter((c) => c.memberUserId === p.userId).length,
            0,
          );
          const ed25519BadgesCount =
            [...attempts.values()].filter((a) => a.userId === p.userId && a.ed25519Badge !== null).length +
            p.studioExhibits.length;
          return {
            userId: p.userId,
            displayName: p.displayName,
            primaryClass: p.primaryClass,
            secondaryClass: p.secondaryClass,
            visualEvolutionRank: p.visualEvolutionRank,
            visualTierTitle: p.visualTierTitle,
            completedRealProjectsCount: p.completedRealProjectsCount,
            reputationScore: p.reputationScore,
            verifiedContributionsCount,
            ed25519BadgesCount,
          };
        });
      return { candidates };
    },
    createEmployerHireRequest(input) {
      const cand = store.getOrCreateProfile(input.candidateUserId);
      const reqItem: EmployerHireRequest = {
        id: `hire-${uuid().slice(0, 8)}`,
        employerName: input.employerName,
        employerOrg: input.employerOrg,
        candidateUserId: input.candidateUserId,
        candidateName: cand.displayName,
        roleOffered: input.roleOffered,
        offerType: input.offerType ?? "internship_fast_track",
        message: input.message,
        verifiedSkillsMatched: input.verifiedSkillsMatched ?? [cand.primaryClass, "verified_portfolio"],
        status: "sent",
        createdAt: Date.now(),
      };
      store.putHireRequest(reqItem);
      return reqItem;
    },
    getPlatformImpactMetrics() {
      const totalSponsorSeats = [...pools.values()].reduce((acc, p) => acc + p.totalSeats, 0);
      const totalWorkToPay = [...profiles.values()].reduce((acc, p) => acc + p.workToPayMonthsEarned, 0);
      const verifiedArtifacts =
        [...attempts.values()].filter((a) => a.status === "completed").length +
        [...squads.values()].reduce((acc, s) => acc + s.contributions.length, 0);
      const prList = [...peerReviews.values()];
      const avgHelpfulness = prList.length
        ? Math.round(prList.reduce((acc, r) => acc + r.helpfulnessScore, 0) / prList.length)
        : 92;
      return {
        jobOrFirstPaidOrderPct: 68.4,
        incomeGrowth6To12mPct: 142.0,
        retention90dSquadPct: 84.5,
        retention90dSoloPct: 41.2,
        avgPeerReviewHelpfulness: avgHelpfulness,
        emergingMarketsParityIndex: 94.8,
        activeSponsorScholarshipSeats: totalSponsorSeats,
        totalWorkToPayMonthsGranted: totalWorkToPay,
        verifiedPartnerArtifactsCount: verifiedArtifacts,
      };
    },
  };

  return store;
}
