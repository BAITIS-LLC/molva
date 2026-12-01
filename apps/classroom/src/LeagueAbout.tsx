import { useEffect, useState } from "react";
import { useSitePage } from "./siteContent";
import { LeagueGeoMap } from "./LeagueLandingMap";
import "./league-about.css";

const defaultTracks = [
  { id: "track-education", name: "Образовательный", note: "Лекции, воркшопы и интенсивы от практиков игровой индустрии." },
  { id: "track-competition", name: "Соревновательный", note: "Геймджемы, хакатоны и баттлы в отдельных компетенциях." },
  { id: "track-career", name: "Карьерный", note: "Сквозной маршрут от оценки компетенций до подготовки к стажировке." },
  { id: "track-analytics", name: "Аналитический", note: "Разбор игр, кейс-клубы и обсуждение решений игровой разработки." },
  { id: "track-research", name: "Научно-исследовательский", note: "Исследования индустрии, публикации и отраслевые конференции." },
  { id: "track-project", name: "Проектный", note: "Инкубаторы и работа над проектами от прототипа до демо." },
  { id: "track-testing", name: "Тестовый", note: "Playtest-сессии и фестивали прототипов с обратной связью аудитории." },
  { id: "track-community", name: "Нетворкинговый", note: "Митапы, клубы по интересам и игровые встречи сообщества." },
];

const defaultCareerSteps = [
  { id: "career-profile", title: "Профилирование компетенций", text: "Понять текущий уровень по направлениям: геймдизайн, код, арт, звук, продюсирование, QA и нарратив." },
  { id: "career-assessment", title: "Практическая оценка", text: "Проверить профессиональные и гибкие навыки на игровых задачах и командных кейсах." },
  { id: "career-events", title: "Карьерные встречи", text: "Познакомиться с индустрией, требованиями студий и актуальными возможностями." },
  { id: "career-mentoring", title: "Наставничество", text: "Получать обратную связь от практиков своего направления и уровня." },
  { id: "career-support", title: "Индивидуальная поддержка", text: "Подготовить портфолио, пройти разбор и получить рекомендации перед собеседованием." },
  { id: "career-internships", title: "Стажировки", text: "Пробовать себя в студиях в рамках подходящих программ и с корректным оформлением." },
];

const defaultPrinciples = [
  { id: "principle-access", title: "Доступность", text: "Открытый вход для молодых авторов и волонтёрская база экспертов." },
  { id: "principle-industry", title: "Связь с индустрией", text: "Содержание программ опирается на реальные запросы студий и рынка." },
  { id: "principle-peer", title: "Равный — равному", text: "Участники делятся опытом и помогают друг другу расти." },
  { id: "principle-project", title: "Проектный подход", text: "Обучение завершается практическим результатом: прототипом, арт-паком или документом." },
  { id: "principle-inclusion", title: "Инклюзивность", text: "Лига объединяет технологические, творческие и управленческие специальности." },
];

const defaultOutcomes = [
  { id: "outcome-skills", title: "Компетенции", text: "Профессиональные и гибкие навыки, связанные с запросами студий." },
  { id: "outcome-portfolio", title: "Портфолио", text: "Прототипы, арт-паки и документы для демонстрации своей работы." },
  { id: "outcome-network", title: "Профессиональные связи", text: "Знакомство с разработчиками, наставниками и сообществом Лиги." },
  { id: "outcome-passport", title: "HR-паспорт", text: "Профиль компетенций и рекомендации для дальнейшего развития." },
  { id: "outcome-support", title: "Поддержка", text: "Обратная связь и психологическое сопровождение в интенсивной работе." },
  { id: "outcome-career", title: "Карьерные возможности", text: "Информация о стажировках и предложениях партнёров, когда они доступны." },
  { id: "outcome-publications", title: "Публикации", text: "Возможность подготовить материал для отраслевого журнала ГИКИ." },
];

const defaultLocations: { id: string; name: string; status: "base" | "plan"; coords: [number, number]; description: string }[] = [
  { id: "region-moscow", name: "Москва · Сколково", status: "base", coords: [55.6988, 37.347], description: "Текущая база лиги" },
  { id: "region-rostov", name: "Ростовская область · Ростов-на-Дону", status: "plan", coords: [47.2357, 39.7015], description: "План развития регионального направления" },
  { id: "region-kazan", name: "Казань", status: "plan", coords: [55.7961, 49.1064], description: "Планируемое направление развития" },
  { id: "region-novosibirsk", name: "Новосибирск", status: "plan", coords: [55.0084, 82.9357], description: "Планируемое направление развития" },
  { id: "region-vladivostok", name: "Владивосток", status: "plan", coords: [43.1155, 131.8855], description: "Планируемое направление развития" },
];
const regionBounds: [[number, number], [number, number]] = [[41, 25], [82, 180]];

export function LeagueAbout() {
  const { field, page, blocks } = useSitePage("about");
  const [activeTrack, setActiveTrack] = useState<number | null>(null);
  const [activeStep, setActiveStep] = useState(0);
  const [copied, setCopied] = useState(false);
  const regionBlocks = page ? blocks.filter((block) => block.id.startsWith("region-") && !block.hidden) : [];
  const locations = page ? regionBlocks.flatMap((block) => {
    const coordinates = block.link.replace(/^geo:/, "").trim();
    if (!coordinates) return [];
    const [latitude, longitude] = coordinates.split(",").map((value) => Number(value.trim()));
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return [];
    return [{
      id: block.id,
      name: block.title,
      status: /текущая/i.test(block.subtitle) ? "base" as const : "plan" as const,
      coords: [latitude, longitude] as [number, number],
      description: block.text,
    }];
  }) : defaultLocations;
  const tracks = page ? blocks.filter((block) => block.id.startsWith("track-") && !block.hidden).map((block) => ({ id: block.id, name: block.title, note: block.text })) : defaultTracks;
  const careerSteps = page ? blocks.filter((block) => block.id.startsWith("career-") && !block.hidden).map((block) => ({ id: block.id, title: block.title, text: block.text })) : defaultCareerSteps;
  const principles = page ? blocks.filter((block) => block.id.startsWith("principle-") && !block.hidden).map((block) => ({ id: block.id, title: block.title, text: block.text })) : defaultPrinciples;
  const outcomes = page ? blocks.filter((block) => block.id.startsWith("outcome-") && !block.hidden).map((block) => ({ id: block.id, title: block.title, text: block.text })) : defaultOutcomes;
  const currentStep = careerSteps[Math.min(activeStep, Math.max(careerSteps.length - 1, 0))];

  const sharePage = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="ma-page">
      <section className="ma-hero" aria-labelledby="ma-title">
        <div className="ma-hero-grid" aria-hidden="true" />
        <div className="ma-hero-mark" aria-hidden="true"><span /><span /><span /></div>
        <div className="ma-hero-copy">
          <p className="ma-eyebrow"><span className="ma-eyebrow-dot" />МОЛВА / О ЛИГЕ</p>
          <h1 id="ma-title">{field("title", "От учёбы — к работе в игровой индустрии")}</h1>
          <p className="ma-hero-intro">{field("intro", "МОЛВА соединяет студентов и молодых специалистов со студиями разработки игр и анимации. Здесь можно развивать навыки, пробовать их на практике и выстраивать путь к работе в индустрии.")}</p>
          <div className="ma-hero-actions">
            <a className="ma-action" href="#ma-path">Исследовать путь <span aria-hidden="true">↓</span></a>
            <button type="button" className="ma-share" onClick={() => void sharePage()} aria-label="Скопировать ссылку на страницу">
              {copied ? "Ссылка скопирована" : "Поделиться страницей"} <span aria-hidden="true">↗</span>
            </button>
          </div>
        </div>
        <div className="ma-hero-aside">
          <span className="ma-aside-index">01 — 08</span>
          <span className="ma-aside-rule" />
          <span>Талант.<br />Практика.<br />Индустрия.</span>
        </div>
        <div className="ma-hero-bottom">
          <span>ЛИГА ВИДЕОИГР И АНИМАЦИИ</span>
          <span>МОСКВА · СКОЛКОВО <i /></span>
        </div>
      </section>

      <section className="ma-purpose ma-section" aria-labelledby="ma-purpose-title">
        <div className="ma-section-kicker"><span>01</span> ЗАЧЕМ МЫ</div>
        <div className="ma-purpose-copy">
          <h2 id="ma-purpose-title">{field("missionTitle", "Индустрии нужны новые авторы. Им нужен понятный вход.")}</h2>
          <p>{field("missionText", "Лига развивает кадровый потенциал игровой индустрии и помогает пройти путь от образования к работе. Через практику, поддержку и знакомство со студиями участники постепенно собирают свой профессиональный маршрут.")}</p>
        </div>
        <div className="ma-purpose-stamp" aria-hidden="true"><span>М</span><b>МОЛВА</b><i>ИГРАЙ · СОЗДАВАЙ</i></div>
      </section>

      <section className="ma-audience" aria-labelledby="ma-audience-title">
        <div className="ma-audience-label"><span>ДЛЯ КОГО</span><span className="ma-big-number">02</span></div>
        <div className="ma-audience-main">
          <h2 id="ma-audience-title">Первый шаг —<br /><em>не обязательно</em> первый опыт.</h2>
          <p>{field("audienceText", "МОЛВА для студентов профильных вузов и молодых специалистов с опытом работы до трёх лет. Для тех, кто учится создавать игры и анимацию, и тех, кто уже начинает свой профессиональный путь.")}</p>
          <div className="ma-audience-tags"><span>Студенты профильных вузов</span><span>Молодые специалисты</span><span>До 3 лет опыта</span></div>
        </div>
        <div className="ma-audience-graphic" aria-hidden="true">
          <div className="ma-orbit ma-orbit-a" /><div className="ma-orbit ma-orbit-b" />
          <div className="ma-orbit-core"><span>ВХОД<br />В ИНДУСТРИЮ</span></div>
          <i className="ma-orbit-point" />
        </div>
      </section>

      <section className="ma-tracks ma-section" aria-labelledby="ma-tracks-title">
        <div className="ma-tracks-heading">
          <div><div className="ma-section-kicker"><span>03</span> КАК УСТРОЕНА ЛИГА</div><h2 id="ma-tracks-title">Восемь направлений.<br /><em>Одна большая индустрия.</em></h2></div>
          <p>Выбирайте точку входа, соединяйте интересы, развивайтесь в своём темпе.</p>
        </div>
        <div className="ma-track-board">
          {tracks.map((track, index) => (
            <button type="button" key={track.id} className={`ma-track${activeTrack === index ? " is-active" : ""}`} onClick={() => setActiveTrack(activeTrack === index ? null : index)} aria-expanded={activeTrack === index} data-testid={`track-${index + 1}`}>
              <span className="ma-track-number">0{index + 1}</span>
              <span className="ma-track-name">{track.name}</span>
              <span className="ma-track-arrow" aria-hidden="true">{activeTrack === index ? "−" : "+"}</span>
              <span className="ma-track-note">{track.note}</span>
            </button>
          ))}
          <div className="ma-track-center" aria-hidden="true"><span>М</span><small>МОЛВА</small></div>
        </div>
      </section>

      {!!principles.length && <section className="ma-principles ma-section" aria-label="Принципы Лиги">
        <div className="ma-section-kicker">ПРИНЦИПЫ ЛИГИ</div>
        <div className="ma-principles-grid">
          {principles.map((principle, index) => <article key={principle.id} className="ma-principle">
            <span>0{index + 1}</span><h3>{principle.title}</h3><p>{principle.text}</p>
          </article>)}
        </div>
      </section>}

      <section id="ma-path" className="ma-path ma-section" aria-labelledby="ma-path-title">
        <div className="ma-path-top">
          <div><div className="ma-section-kicker"><span>04</span> ОТ НАВЫКА К ПРАКТИКЕ</div><h2 id="ma-path-title">Не обещание работы.<br /><em>Маршрут к ней.</em></h2></div>
          <p>Шесть последовательных шагов помогают понять свои сильные стороны, встретиться с индустрией и подготовиться к профессиональному опыту.</p>
        </div>
        <div className="ma-path-layout">
          <ol className="ma-path-list">
            {careerSteps.map(({ id, title, text }, index) => (
              <li key={id}>
                <button type="button" className={`ma-path-step${activeStep === index ? " is-active" : ""}`} onClick={() => setActiveStep(index)} aria-expanded={activeStep === index}>
                  <span className="ma-path-num">0{index + 1}</span><span className="ma-path-title">{title}</span><span className="ma-path-sign" aria-hidden="true">{activeStep === index ? "−" : "+"}</span>
                </button>
                {activeStep === index && <p className="ma-path-detail">{text}</p>}
              </li>
            ))}
          </ol>
          {currentStep && <div className="ma-path-visual" aria-label={`Шаг ${Math.min(activeStep + 1, careerSteps.length)}: ${currentStep.title}`}>
            <div className="ma-path-orbit" aria-hidden="true"><span /><span /><span /></div>
            <span className="ma-path-visual-number">0{Math.min(activeStep + 1, careerSteps.length)}</span>
            <span className="ma-path-visual-caption">СЛЕДУЮЩИЙ ШАГ</span>
            <strong>{currentStep.title}</strong>
            <div className="ma-path-progress" aria-hidden="true"><i style={{ transform: `scaleX(${Math.min(activeStep + 1, careerSteps.length) / careerSteps.length})` }} /></div>
            <span className="ma-path-count">0{Math.min(activeStep + 1, careerSteps.length)} <b>/</b> {String(careerSteps.length).padStart(2, "0")}</span>
          </div>}
        </div>
        <p className="ma-legal-note"><span aria-hidden="true">+</span> Стажировки оформляются с соблюдением законодательства.</p>
      </section>

      {!!outcomes.length && <section className="ma-outcomes ma-section" aria-labelledby="ma-outcomes-title">
        <div className="ma-section-kicker">РЕЗУЛЬТАТЫ УЧАСТИЯ</div>
        <h2 id="ma-outcomes-title">Что остаётся с участником</h2>
        <div className="ma-outcomes-grid">
          {outcomes.map((outcome, index) => <article key={outcome.id} className="ma-outcome">
            <span>0{index + 1}</span><h3>{outcome.title}</h3><p>{outcome.text}</p>
          </article>)}
        </div>
      </section>}

      <section className="ma-platform ma-section" aria-labelledby="ma-platform-title">
        <div className="ma-platform-visual" aria-hidden="true">
          <div className="ma-platform-window">
            <div className="ma-window-bar"><span /><span /><span /><b>МАРШРУТ УЧАСТНИКА</b></div>
            <div className="ma-window-body">
              <div className="ma-window-side"><i /><i /><i /><i /></div>
              <div className="ma-window-content"><small>ТВОЙ СЛЕДУЮЩИЙ УРОВЕНЬ</small><span className="ma-window-line" /><span className="ma-window-line short" /><div className="ma-window-cards"><i /><i /><i /></div></div>
            </div>
            <div className="ma-platform-chip">ПРОТОТИП · ALPHA</div>
          </div>
          <div className="ma-platform-orb" />
          <span className="ma-visual-label">СОЗДАЁМ СРЕДУ ДЛЯ РОСТА</span>
        </div>
        <div className="ma-platform-copy">
          <div className="ma-section-kicker"><span>05</span> ЦИФРОВАЯ СРЕДА</div>
          <p className="ma-platform-status">{field("platformStatus", "В РАЗРАБОТКЕ · ИССЛЕДУЕМ ФОРМАТ")}</p>
          <h2 id="ma-platform-title">{field("platformTitle", "Обучение, устроенное как хорошая игра.")}</h2>
          <p>{field("platformText", "Мы разрабатываем концепцию учебной платформы, которая адаптирует идеи корпоративных LMS для разработки игр. В основе — RPG-механики: расы и классы, визуальные статусы и достижения, а также персональные маршруты по возрасту, роли и уровню навыков.")}</p>
          <div className="ma-platform-gamification">
            <b>ГЕЙМИФИКАЦИЯ СООБЩЕСТВА</b>
            <p>{field("gamificationText", "В концепции — коллекционные знаки за участие и вклад, рейтинг и доска почёта, а также дополнительные возможности для активных участников. Это планируемые механики, а не уже запущенная функция.")}</p>
          </div>
          <div className="ma-platform-foot">
            <span className="ma-platform-index">СБОРКА / 001</span>
            <span>Альфа-версию собственной платформы прототипирует Станислав Лаук-Дубицкий. Команда сравнивает её развитие с готовыми LMS, включая iSpring, по стоимости и масштабируемости.</span>
          </div>
        </div>
      </section>

      <section className="ma-regions ma-section" aria-labelledby="ma-regions-title">
        <div className="ma-regions-heading">
          <div><div className="ma-section-kicker"><span>06</span> ГЕОГРАФИЯ</div><h2 id="ma-regions-title">{field("regionsTitle", "Одна база. Несколько направлений роста.")}</h2></div>
          <p>{field("regionsText", "Сейчас база лиги находится в Москве, в Сколково. Региональные точки на карте — планы развития, а не действующие филиалы.")}</p>
        </div>
        <LeagueGeoMap cities={locations.map((l) => ({ ...l, note: l.description }))} />
      </section>

      <footer className="ma-footer">
        <div className="ma-footer-mark" aria-hidden="true">М</div>
        <div><span>МОЛВА</span><p>Лига видеоигр и анимации</p></div>
        <a href="#ma-title">Вернуться к началу <span aria-hidden="true">↑</span></a>
      </footer>
    </div>
  );
}

export default LeagueAbout;
