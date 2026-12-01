import { imageSrc, useSitePage } from "./siteContent";
const cluster = "https://gamehubmoscow.ru";
const clusterRoute =
  "https://yandex.ru/maps/?mode=routes&rtext=55.698718%2C37.345572%7E55.696388%2C37.347298%7E55.695730%2C37.345397&rtt=pd&lang=ru_RU&ruri=~~ymapsbm1%3A%2F%2Forg%3Foid%3D208281817536&indoorLevel=1&ll=37.347193,55.697483&z=17.11";

const spaces = [
  {
    title: "Атриум",
    image: `${cluster}/infra/exhibition-zone.webp`,
    alt: "Атриум Московского кластера видеоигр и анимации",
    facts: "650 м² · до 1 500 человек",
    description: "Пространство с большим интерьерным медиаэкраном для презентаций, выставок и событий.",
    href: `${cluster}/exhibition-zone`, linkLabel: "Подробнее",
  },
  {
    title: "Киберарена",
    image: `${cluster}/infra/cyber-arena.webp`,
    alt: "Киберарена с игровыми компьютерами",
    facts: "290 м² · 20 игровых ПК",
    description: "Игровые компьютеры, консоли и оборудование для трансляций, турниров и лекций.",
    href: `${cluster}/cyberarena`, linkLabel: "Подробнее",
  },
  {
    title: "Мокап-студия",
    image: `${cluster}/infra/mockup.webp`,
    alt: "Оборудование студии захвата движения",
    facts: "60 камер трекинга движения",
    description: "Профессиональная площадка для захвата движений и создания цифрового контента.",
    href: `${cluster}/mocap-studio`, linkLabel: "Подробнее",
  },
  {
    title: "Студия звукозаписи",
    image: `${cluster}/infra/recording-studio.webp`,
    alt: "Студия звукозаписи в кластере",
    facts: "5 студий, включая подкастную",
    description: "Запись, саунд-дизайн, сведение и мастеринг для аудиовизуальных проектов.",
    href: `${cluster}/recording-studio`, linkLabel: "Подробнее",
  },
  {
    title: "Лекторий",
    image: `${cluster}/infra/lecture-hall.webp`,
    alt: "Лекторий Московского кластера",
    facts: "180 м² · до 110 человек",
    description: "Площадка для лекций, презентаций, питч-сессий и образовательных программ.",
    href: `${cluster}/lecture-hall`, linkLabel: "Подробнее",
  },
  {
    title: "Кинозал",
    image: `${cluster}/infra/screening-room.webp`,
    alt: "Кинозал с большим экраном",
    facts: "Экран 8К · 25 мест",
    description: "Показы и презентации в кинозале с оборудованием для цветокоррекции.",
    href: `${cluster}/screening-hall`, linkLabel: "Подробнее",
  },
];

export function LeagueBase() {
  const { page, blocks, field } = useSitePage("base");
  const managedSpaces = page ? blocks.map((b) => ({ title: b.title, image: b.image, alt: b.imageAlt, facts: b.subtitle, description: b.text, href: b.link, linkLabel: b.linkLabel })) : spaces;
  return (
    <div className="mv-base-page">
      <section className="mv-base-hero" aria-labelledby="base-title">
        <img
          className="mv-base-hero-image"
          src={imageSrc(field("heroImage", `${cluster}/infra/exhibition-zone.webp`))}
          alt={field("heroImageAlt", "Атриум Московского кластера видеоигр и анимации")}
        />
        <div className="mv-base-hero-copy">
          <p className="mv-base-eyebrow">МОЛВА · СКОЛКОВО</p>
          <h1 id="base-title">{field("title", "База лиги — в кластере видеоигр и анимации")}</h1>
          <p>
            {field("intro", "Профессиональная среда, где встречаются команды, технологии и идеи для видеоигр и анимации. Здесь находится база МОЛВА.")}
          </p>
          <a className="mv-base-button" href="#base-spaces">Посмотреть пространства</a>
        </div>
      </section>

      <section className="mv-base-intro" aria-labelledby="base-about-title">
        <div>
          <p className="mv-base-eyebrow">ПЛОЩАДКА</p>
          <h2 id="base-about-title">{field("aboutTitle", "Всё для индустрии — в одном месте")}</h2>
          <p>{field("aboutText", "Московский кластер видеоигр и анимации объединяет студии и инфраструктуру для создания цифровых проектов. В кластере есть пространства для разработки, записи, захвата движения, показов и встреч.")}</p>
        </div>
        <a className="mv-base-plan" href={field("planLink", `${cluster}/rent`)} target="_blank" rel="noreferrer">
          <img
            src={imageSrc(field("planImage", `${cluster}/images/demo/deckstop_demo/infra/3D-%D0%BF%D0%BB%D0%B0%D0%BD%20%D0%BA%D0%BB%D0%B0%D1%81%D1%82%D0%B5%D1%80%D0%B0.webp`))}
            alt={field("planImageAlt", "3D-план пространств Московского кластера видеоигр и анимации")}
            loading="lazy"
          />
          <span>{field("planLabel", "Смотреть план и всю инфраструктуру")} <span aria-hidden="true">↗</span></span>
        </a>
      </section>

      <section id="base-spaces" className="mv-base-spaces" aria-labelledby="base-spaces-title">
        <div className="mv-sec-head">
          <div>
            <p className="mv-base-eyebrow">ИНФРАСТРУКТУРА</p>
            <h2 id="base-spaces-title">{field("spacesTitle", "Пространства кластера")}</h2>
          </div>
          <a href={`${cluster}/rent`} target="_blank" rel="noreferrer">
            Официальный сайт кластера <span aria-hidden="true">↗</span>
          </a>
        </div>
        <div className="mv-base-grid">
          {managedSpaces.map((space) => (
            <a
              className="mv-base-card"
              href={space.href}
              target={space.href.startsWith("https:") ? "_blank" : undefined}
              rel={space.href.startsWith("https:") ? "noreferrer" : undefined}
              key={space.title}
            >
              {space.image && <img src={imageSrc(space.image)} alt={space.alt} loading="lazy" />}
              <div className="mv-base-card-copy">
                <span className="mv-base-facts">{space.facts}</span>
                <h3>{space.title}</h3>
                <p>{space.description}</p>
                <span className="mv-base-card-link">{space.linkLabel || "Подробнее"} <span aria-hidden="true">↗</span></span>
              </div>
            </a>
          ))}
        </div>
      </section>

      <section className="mv-base-location" aria-labelledby="base-location-title">
        <div>
          <p className="mv-base-eyebrow">КАК НАЙТИ</p>
          <h2 id="base-location-title">{field("locationTitle", "Москва, Сколково")}</h2>
          <p>{field("locationText", "Инновационный центр Сколково, улица Николы Теслы, 1, стр. 1. Вход через бизнес-центр «Амальтея». От станции МЦД «Сколково» можно дойти пешком.")}</p>
          <a
            className="mv-base-button"
            href={field("routeUrl", clusterRoute)}
            target="_blank"
            rel="noreferrer"
          >
            {field("routeLabel", "Построить маршрут")}
          </a>
        </div>
        <a
          className="mv-base-route-image"
          href={field("routeUrl", clusterRoute)}
          target="_blank"
          rel="noreferrer"
          aria-label="Открыть маршрут до кластера в Яндекс Картах"
        >
          <img
            src={imageSrc(field("routeImage", `${cluster}/images/demo/footer-routes/walk.jpg`))}
            alt={field("routeImageAlt", "Пешеходная схема маршрута от станции МЦД «Сколково» до кластера")}
          />
        </a>
      </section>

      <p className="mv-base-source">
        Сведения об инфраструктуре и фотографии:{" "}
        <a href={cluster} target="_blank" rel="noreferrer">gamehubmoscow.ru</a>.
        Формат доступа к отдельным пространствам зависит от программы и правил кластера.
      </p>
    </div>
  );
}
