/**
 * Demo seed of the league (BRAND=molva): partner organisations, opportunities,
 * applications in every state, and a showcase. Synthetic: no real studios, schools
 * or people; links point at example.org.
 *
 * Everything goes through the API, so the seed obeys the same rules as a person:
 * an organisation is approved by a moderator, a minor's application by a teacher.
 */
import { readFileSync } from "node:fs";

type Call = (method: string, path: string, body?: object, token?: string) => Promise<any>;
/** The demo events' pictures: illustrations drawn for this seed, standing in for photos. */
const picture = (name: string) => readFileSync(new URL(`../demo-assets/events/${name}.jpg`, import.meta.url));
interface Who { token: string; userId: string; email?: string }

export async function seedLeagueDemo(a: {
  call: Call; register: (email: string, name: string, birthYear?: number) => Promise<Who & { email: string }>;
  admin: Who; teacher: Who; students: Who[]; domain: string; now?: number;
  /** send a file as the request body (an event's photo) */
  upload: (path: string, bytes: Buffer, token: string) => Promise<void>;
}): Promise<{ moderator: Who; partner: Who; member: Who; expert: Who; specialist: Who }> {
  const { call, register, admin, teacher, students, domain } = a;
  const now = a.now ?? Date.now(), DAY = 86_400_000;
  const [anya, timur, zoya, kirill] = students as [Who, Who, Who, Who];

  const moderator = await register(`league@${domain}`, "Модератор лиги (демо)");
  await call("POST", "/league/moderators", { userId: moderator.userId }, admin.token);
  const partner = await register(`partner@${domain}`, "Ольга Белова (демо)");
  const school = await register(`kadr@${domain}`, "Игорь Соколов (демо)");
  const festival = await register(`festival@${domain}`, "Нина Ким (демо)");
  const member = await register(`member@${domain}`, "Даша Орлова (демо)", 2005);
  const ilya = await register(`ilya@${domain}`, "Илья Нечаев (демо)", 2003);

  const org = async (who: Who, body: object, approve: boolean) => {
    const p = (await call("POST", "/league/partners", body, who.token)).partner;
    if (approve) await call("POST", `/league/partners/${p.id}/decide`, { approve: true }, moderator.token);
    return p;
  };
  await org(partner, { name: "Студия «Северный ветер» (демо)", about: "Инди-студия из Казани. Делаем сюжетные игры с ручной 2D-анимацией и берём на практику тех, кто доводит задачу до конца.", site: "https://example.org/severny-veter", city: "Казань" }, true);
  await org(school, { name: "Анимационная школа «Кадр» (демо)", about: "Школа и небольшая студия анимации. Каждый семестр собираем команды под короткий фильм: сценарий, аниматик, фоны, звук.", site: "https://example.org/kadr", city: "Екатеринбург" }, true);
  // one organisation still in the moderator's queue
  await org(festival, { name: "Фестиваль «Первый кадр» (демо)", about: "Ежегодный смотр студенческих игр и анимации. Ищем волонтёров в команду показа и авторов для конкурсной программы.", site: "https://example.org/pervy-kadr", city: "Новосибирск" }, false);

  const post = async (who: Who, body: Record<string, unknown>, open = true) => {
    const o = (await call("POST", "/league/opportunities", body, who.token)).opportunity;
    if (open) await call("POST", `/league/opportunities/${o.id}/status`, { status: "open" }, who.token);
    return o as { id: string };
  };
  const inDays = (n: number) => new Date(now + n * DAY).toISOString();

  const props = await post(partner, {
    kind: "practice", title: "Пропсы для зимней деревни", discipline: "3d-art", format: "remote", minAge: 14, durationWeeks: 4, slots: 6, deadline: inDays(21),
    summary: "Смоделировать десять низкополигональных предметов по нашим концептам: сани, фонарь, колодец, поленница.",
    tasks: "Получаете лист концептов и техзадание по полигонажу.\nМоделируете, делаете развёртку и текстуру в одной палитре.\nРаз в неделю — разбор от нашего 3D-художника; лучшие предметы попадут в игру с указанием автора.",
    requirements: "Любой 3D-пакет (Blender подойдёт). Умение довести модель до развёртки. Портфолио не обязательно — покажите одну любую модель.",
  });
  await post(partner, {
    kind: "internship", title: "Стажёр-аниматор 2D", discipline: "animation", format: "hybrid", city: "Казань", minAge: 16, durationWeeks: 12, slots: 2, paid: true, pay: "стипендия", deadline: inDays(30),
    summary: "Три месяца в команде анимации: персонажные циклы и реакции для сюжетной игры.",
    tasks: "Чистовая анимация по ключам ведущего аниматора.\nЦиклы ходьбы и ожидания для второстепенных персонажей.\nЕженедельный показ в команде и правки по замечаниям.",
    requirements: "Понимание тайминга и спейсинга, аккуратная линия. Нужны 2–3 коротких анимации в портфолио.",
  });
  const junior = await post(partner, {
    kind: "job", title: "Junior-геймдизайнер", discipline: "game-design", format: "hybrid", city: "Казань", paid: true, pay: "по итогам собеседования",
    summary: "Настраивать головоломки и темп уровней в сюжетной игре, которая выходит в следующем году.",
    tasks: "Собирать и балансировать головоломки в редакторе.\nВести таблицы параметров и писать короткие дизайн-документы.\nСмотреть плейтесты и превращать наблюдения в правки.",
    requirements: "Один законченный прототип или уровень. Умение объяснить, почему решение работает. Опыт в любом движке.",
  });
  await post(partner, {
    kind: "practice", title: "Плейтест демо-уровня", discipline: "game-design", format: "remote", minAge: 14, durationWeeks: 1, slots: 20,
    summary: "Пройти демо-уровень и описать три места, где было непонятно, куда идти.",
    tasks: "Пройти уровень дважды.\nЗаполнить форму наблюдений по нашему шаблону.",
    requirements: "Компьютер, на котором идёт сборка. Внимательность.",
  }, false); // a draft, to show the cabinet
  const animatic = await post(school, {
    kind: "practice", title: "Аниматик по короткому сценарию", discipline: "storytelling", format: "remote", minAge: 14, durationWeeks: 3, slots: 10, deadline: inDays(14),
    summary: "Раскадровать и собрать аниматик на 40 секунд по готовому сценарию из одной страницы.",
    tasks: "Разбить сцену на планы и нарисовать раскадровку.\nСобрать аниматик с черновым звуком.\nПолучить разбор режиссёра и собрать вторую версию.",
    requirements: "Умение рисовать читаемые наброски. Любой монтажный редактор.",
  });
  await post(school, {
    kind: "internship", title: "Ассистент художника по фонам", discipline: "visual-design", format: "remote", minAge: 16, durationWeeks: 8, slots: 3, deadline: inDays(25),
    summary: "Помогать с фонами для короткометражки: заливки, светотень, подготовка слоёв под композитинг.",
    tasks: "Заливать и доводить фоны по лайну главного художника.\nГотовить слои для композа.\nДва созвона с командой в неделю.",
    requirements: "Уверенная работа с цветом и тоном. Три фона или пейзажных этюда в портфолио.",
  });
  const sound = await post(school, {
    kind: "job", title: "Звукорежиссёр анимационного сериала", discipline: "sound-design", format: "remote", paid: true, pay: "проектная оплата за серию",
    summary: "Сводить и оформлять звук для сериала из шестиминутных серий: шумы, атмосферы, сведение с музыкой.",
    tasks: "Запись и подбор шумов.\nСведение реплик, шумов и музыки.\nПодготовка мастеров под площадки.",
    requirements: "Два законченных проекта со звуком. Свой рабочий набор инструментов.",
  });

  // applications: an adult's goes straight to the studio; a minor's waits for the teacher
  const apply = async (who: Who, o: { id: string }, note: string, portfolioUrl?: string) =>
    (await call("POST", `/league/opportunities/${o.id}/apply`, { note, ...(portfolioUrl ? { portfolioUrl } : {}) }, who.token)).application as { id: string };
  await apply(member, junior, "Собрала три прототипа головоломок и веду дневник плейтестов. Хочу научиться доводить уровень до релиза.", "https://example.org/dasha/portfolio");
  const heard = await apply(member, sound, "Свела звук для двух студенческих короткометражек, шумы записывала сама.", "https://example.org/dasha/sound");
  await call("POST", `/league/applications/${heard.id}/decide`, { status: "shortlisted", reply: "Послушали работы — давайте поговорим на этой неделе. Напишите нам через форму на сайте школы, договоримся о времени." }, school.token);
  const timurApp = await apply(timur, props, "Моделирую в Blender полгода, сделал набор мебели для своего уровня. Хочу получить разбор от настоящего художника.");
  await call("POST", `/league/applications/${timurApp.id}/confirm`, { ok: true }, teacher.token);
  const zoyaApp = await apply(zoya, props, "Люблю текстуры в ограниченной палитре. Готова сделать фонарь и колодец.");
  await call("POST", `/league/applications/${zoyaApp.id}/confirm`, { ok: true }, teacher.token);
  await call("POST", `/league/applications/${zoyaApp.id}/decide`, { status: "accepted", reply: "Берём! Концепты и техзадание передадим через вашего учителя." }, partner.token);
  await apply(anya, animatic, "Рисую раскадровки к своим историям и хочу собрать первый настоящий аниматик."); // waits for the teacher

  // showcase
  const show = async (who: Who, body: Record<string, unknown>) => (await call("POST", "/league/showcase", body, who.token)).project as { id: string };
  const publish = (p: { id: string }, by: Who) => call("POST", `/league/showcase/${p.id}/decide`, { approve: true }, by.token);
  const lighthouse = await show(member, { title: "Маяк", discipline: "game-design", link: "https://example.org/projects/mayak", team: "Соло", summary: "Короткий 2D-платформер про смотрителя маяка: одна механика — луч, который делает платформы твёрдыми. Я придумала головоломки, собрала уровни и провела шесть плейтестов." });
  await publish(lighthouse, moderator);
  await call("POST", `/league/showcase/${lighthouse.id}/feature`, { on: true }, moderator.token);
  await publish(await show(member, { title: "Шум дождя", discipline: "sound-design", link: "https://example.org/projects/shum-dozhdya", team: "Соло", summary: "Набор из сорока записанных атмосфер и шумов для игр: дождь по разным поверхностям, шаги, двери. Записано на рекордер во дворе и подъезде." }), moderator);
  await publish(await show(ilya, { title: "Почтальон Печёнкин", discipline: "animation", link: "https://example.org/projects/pochtalion", team: "Илья — анимация, Даша — звук", summary: "Минутный мультфильм в перекладке про почтальона, который боится собак. Моё — раскадровка, анимация и монтаж." }), moderator);
  await publish(await show(ilya, { title: "Остров без карты", discipline: "3d-art", link: "https://example.org/projects/ostrov", team: "Соло", summary: "Низкополигональная диорама острова с маяком и рыбацкой деревней: сорок моделей в одной палитре, запечённый свет." }), moderator);
  await publish(await show(timur, { title: "Лифт с одной кнопкой", discipline: "game-engines", link: "https://example.org/projects/lift", team: "Соло", summary: "Платформа, которая поднимается, когда на неё встаёшь, и возвращается, когда сходишь. Сделал плавный разгон и звук прибытия." }), teacher);
  await publish(await show(kirill, { title: "Лис на крыше", discipline: "animation", link: "https://example.org/projects/lis", team: "Кирилл и Зоя", summary: "Цикл из двенадцати кадров: лис крадётся по черепице и поскальзывается. Моя часть — ключевые позы и тайминг." }), teacher);
  await publish(await show(anya, { title: "Письмо, которое опоздало", discipline: "storytelling", link: "https://example.org/projects/pismo", team: "Соло", summary: "Сценарий короткой игры на одну страницу и раскадровка первой сцены: героиня находит письмо, отправленное десять лет назад." }), teacher);
  // one project still waiting for the teacher
  await show(zoya, { title: "Дверь, которая ждёт", discipline: "game-engines", link: "https://example.org/projects/dver", team: "Соло", summary: "Дверь открывается при приближении и закрывается, только когда игрок вышел из проёма, — и никогда его не толкает." });

  // ---- people of the league ----
  const vera = await register(`specialist@${domain}`, "Вера Лис (демо)");
  const mark = await register(`expert@${domain}`, "Марк Ильин (демо)");
  const card = (who: Who, body: Record<string, unknown>) => call("POST", "/league/people", body, who.token).then((r) => r.person as { id: string });
  const approve = (c: { id: string }) => call("POST", `/league/people/${c.id}/decide`, { approve: true }, moderator.token);
  await card(moderator, { kind: "ambassador", name: "Ника Орлова (демо)", role: "Геймдизайнер, ведёт школьные джемы", city: "Казань", disciplines: ["game-design"], about: "Приезжает в школы и колледжи с однодневным джемом: за шесть уроков класс собирает первую игру и показывает её друг другу." });
  await card(moderator, { kind: "ambassador", name: "Тимофей Градов (демо)", role: "Аниматор, куратор студенческих показов", city: "Екатеринбург", disciplines: ["animation", "storytelling"], about: "Собирает программы студенческой анимации для фестивалей и рассказывает, как довести короткий фильм до показа." });
  await approve(await card(vera, { kind: "specialist", role: "Технический аниматор, студия «Северный ветер»", city: "Казань", disciplines: ["animation", "game-engines"], site: "https://example.org/vera-lis", about: "Помогаю с ригом, циклами и переносом анимации в движок. Отвечаю на вопрос с разбором вашего файла, если он открывается." }));
  await card(moderator, { kind: "specialist", name: "Глеб Синицын (демо)", role: "Звукорежиссёр", city: "Новосибирск", disciplines: ["sound-design"], about: "Запись шумов в полевых условиях, сведение для игр и короткого метра. Ведёт разборы звука на джемах лиги." });
  await approve(await card(mark, { kind: "expert", role: "Продюсер анимационных короткометражек", city: "Москва", disciplines: ["storytelling", "animation"], site: "https://example.org/mark-ilin", about: "Смотрю проект целиком: есть ли история, хватит ли команды и времени, что показать фонду. Десять лет веду дебютные фильмы от заявки до фестиваля." }));
  await card(moderator, { kind: "expert", name: "Алина Вольская (демо)", role: "Арт-директор игровой студии", city: "Санкт-Петербург", disciplines: ["visual-design", "3d-art"], about: "Помогает найти визуальный язык проекта и собрать портфолио под конкретную роль в студии." });
  await card(moderator, { kind: "sponsor", name: "Фонд «Первый проект» (демо)", role: "Гранты на прототип для студенческих команд", city: "Москва", site: "https://example.org/pervy-proekt", about: "Дважды в год поддерживает команды лиги небольшими грантами: на прототип игры или пилот анимационного фильма." });
  await card(moderator, { kind: "sponsor", name: "Издательство «Малая форма» (демо)", role: "Издаёт небольшие игры молодых команд", city: "Казань", site: "https://example.org/malaya-forma", about: "Берёт на себя страницу игры, локализацию и выпуск. Каждый сезон отбирает два проекта с витрины лиги." });
  // one card still waiting for the moderator
  await card(ilya, { kind: "specialist", role: "3D-художник окружения", city: "Самара", disciplines: ["3d-art"], about: "Собираю низкополигональные диорамы и запекаю свет. Могу посмотреть сетку и развёртку." });

  // ---- help for projects ----
  const material = (body: Record<string, unknown>) => call("POST", "/league/help/resources", body, moderator.token);
  // real, free and open tools, with their own sites; nothing here is an endorsement by their makers
  await material({ category: "tools", title: "Godot Engine", summary: "Свободный игровой движок для 2D и 3D с открытым исходным кодом.", details: "Лёгкий, запускается без установки. Подходит для первого прототипа и для джема.", link: "https://godotengine.org/" });
  await material({ category: "tools", title: "Blender", summary: "Свободный пакет для 3D: моделирование, анимация, рендер, монтаж.", details: "Один инструмент на весь путь от модели до ролика.", link: "https://www.blender.org/" });
  await material({ category: "tools", title: "Krita", summary: "Свободный редактор для рисования, концептов и покадровой анимации.", link: "https://krita.org/" });
  await material({ category: "tools", title: "Audacity", summary: "Свободный редактор звука: запись, чистка и монтаж шумов и реплик.", link: "https://www.audacityteam.org/" });
  await material({ category: "consulting", title: "Разбор задачи специалистом (демо)", provider: "Специалисты и эксперты лиги", summary: "Один вопрос — один ответ по делу: что проверить, что попробовать, куда посмотреть.", details: "Опишите, что вы делаете и где застряли, приложите ссылку на файл или сборку. Обычно отвечаем за три рабочих дня." });
  await material({ category: "publishing", title: "Страница игры: что должно быть (демо)", provider: "Издательство «Малая форма» (демо)", summary: "Чек-лист страницы проекта: название, один абзац, три кадра, трейлер на 30 секунд, возрастная отметка.", link: "https://example.org/help/stranitsa-igry" });
  await material({ category: "publishing", title: "Заявка на фестивальный показ (демо)", provider: "Амбассадоры лиги", summary: "Как подать короткий фильм или игру на студенческий смотр: формат файла, синопсис, права на музыку.", link: "https://example.org/help/festival" });
  await material({ category: "producing", title: "План производства на одну страницу (демо)", provider: "Эксперты лиги", summary: "Шаблон: что делаем, кто делает, к какому числу, что режем первым, если не успеваем.", link: "https://example.org/help/plan" });
  await material({ category: "grants", title: "Грант на прототип — весенний набор (демо)", provider: "Фонд «Первый проект» (демо)", until: inDays(40), summary: "До шести команд лиги получают поддержку на три месяца работы над прототипом.", details: "Нужны: описание проекта на страницу, состав команды, план на три месяца, смета. Участникам младше 18 заявку подаёт школа.", link: "https://example.org/grants/prototype" });
  await material({ category: "grants", title: "Поездка на фестиваль (демо)", provider: "Фонд «Первый проект» (демо)", until: inDays(18), summary: "Оплата дороги для авторов, чьи работы прошли в конкурсную программу.", link: "https://example.org/grants/travel" });

  const askHelp = (who: Who, body: Record<string, unknown>) => call("POST", "/league/help/requests", body, who.token).then((r) => r.request as { id: string });
  const walk = await askHelp(member, { category: "consulting", topic: "Персонаж «плывёт» при ходьбе", text: "Сделала цикл ходьбы на 24 кадра, в движке ноги скользят по земле. Скорость перемещения подбирала на глаз. С чего начать проверку?", projectLink: "https://example.org/dasha/walk" });
  await call("POST", `/league/help/requests/${walk.id}/reply`, { reply: "Начните с контактных кадров: стопа, которая стоит на земле, не должна двигаться относительно пола. Измерьте длину шага в единицах сцены и поделите на длительность шага — это и есть скорость перемещения. Если цикл на месте, проверьте, что корневая кость не едет вместе с тазом." }, vera.token);
  await askHelp(member, { category: "grants", topic: "Смета для заявки на прототип", text: "Собираем заявку на грант: нас трое, работаем три месяца. Не понимаю, как посчитать смету, если программы у нас бесплатные." });
  const timurAsk = await askHelp(timur, { category: "consulting", topic: "Развёртка для фонаря", text: "Сделал модель фонаря для практики, на развёртке швы видны спереди. Как выбрать, где резать?" });
  await call("POST", `/league/help/requests/${timurAsk.id}/confirm`, { ok: true }, teacher.token);
  await askHelp(anya, { category: "publishing", topic: "Куда показать раскадровку", text: "Есть раскадровка первой сцены. Можно ли подать её на студенческий смотр без готового фильма?" }); // waits for the teacher

  // ---- calendar ----
  const dayIn = (n: number) => new Date(now + n * DAY).toISOString().slice(0, 10);
  const event = async (who: Who, photo: string | null, body: Record<string, unknown>, publish = true) => {
    const e = (await call("POST", "/league/events", body, who.token)).event as { id: string };
    if (photo) await a.upload(`/league/events/${e.id}/photo`, picture(photo), who.token);
    if (publish) await call("POST", `/league/events/${e.id}/status`, { status: "published" }, who.token);
    return e;
  };
  const join = (who: Who, e: { id: string }) => call("POST", `/league/events/${e.id}/signup`, {}, who.token);
  const confirmSignup = async (learner: string) => {
    const waiting = (await call("GET", "/league/events/signups/to-confirm", undefined, teacher.token)).signups as { id: string; learner: string }[];
    const s = waiting.find((x) => x.learner === learner);
    if (s) await call("POST", `/league/events/signups/${s.id}/confirm`, { ok: true }, teacher.token);
  };
  const soundClass = await event(moderator, "workshop", {
    kind: "workshop", discipline: "sound-design", organizer: "МОЛВА", title: "Мастер-класс: звук для игры за вечер (демо)", format: "online", onlineLink: "https://example.org/rooms/zvuk",
    day: dayIn(5), startTime: "18:30", endTime: "20:00", timeZone: "Europe/Moscow", capacity: 3, minAge: 16,
    summary: "За полтора часа записываем шумы на телефон и собираем из них звук для небольшой сцены.",
    description: "Глеб Синицын покажет, как из того, что есть дома, собрать шаги, дверь и атмосферу комнаты.\nКаждый участник уходит с готовым набором из десяти звуков и понимает, как подключить их в движке.",
    details: "Нужны: телефон с диктофоном, наушники, компьютер с любым редактором звука.\nСсылка на комнату появится на этой странице у тех, кто записался.",
    programme: "18:30 — что такое шум в игре и зачем он нужен\n18:50 — записываем три звука у себя дома\n19:20 — чистим и режем\n19:45 — слушаем друг друга",
  });
  for (const who of [member, ilya, vera, mark]) await join(who, soundClass); // three places: the fourth waits
  const screening = await event(school, "screening", {
    kind: "screening", discipline: "animation", title: "Показ студенческой анимации (демо)", format: "onsite", city: "Екатеринбург", place: "Двор школы «Кадр», вход с улицы",
    day: dayIn(9), startTime: "19:00", endTime: "21:00", timeZone: "Asia/Yekaterinburg", capacity: 60, minAge: 0, link: "https://example.org/kadr/pokaz",
    summary: "Двенадцать коротких фильмов участников лиги на большом экране под открытым небом.",
    description: "Показываем работы этого семестра: перекладку, 2D и первую кукольную анимацию школы. После показа авторы отвечают на вопросы зала.\nФильм можно подать в программу до конца недели — через раздел «Помощь», «Издание».",
    details: "Вход свободный по записи. Возьмите тёплую одежду: показ на улице.\nДетям до 14 лет — со взрослыми.",
    programme: "19:00 — сбор гостей\n19:20 — первая часть, шесть фильмов\n20:10 — вторая часть\n20:45 — разговор с авторами",
  });
  await join(ilya, screening);
  const jam = await event(partner, "jam", {
    kind: "jam", discipline: "game-design", title: "Зимний джем МОЛВЫ (демо)", format: "onsite", city: "Казань", place: "Студия «Северный ветер», зал на втором этаже",
    day: dayIn(14), startTime: "12:00", endDay: dayIn(15), endTime: "18:00", timeZone: "Europe/Moscow", capacity: 24, minAge: 14, registrationUntil: dayIn(11),
    summary: "Два дня, одна тема, команды по четыре человека. В конце — показ игр на большом экране.",
    description: "Тему объявляем в полдень субботы. Команды собираем на месте: в каждой — тот, кто программирует, рисует, делает звук и следит за временем.\nВ воскресенье вечером каждая команда показывает игру залу и получает разбор от геймдизайнеров студии. Лучшие проекты попадут на витрину лиги.",
    details: "Возьмите ноутбук, зарядку и наушники. Движок — любой.\nЕда и чай — на месте. Ночевать в студии нельзя: расходимся в 21:00.\nУчастникам младше 18 запись подтверждает учитель.",
    programme: "Суббота\n12:00 — тема и команды\n13:00 — работа\n20:30 — первые сборки\n\nВоскресенье\n10:00 — работа\n16:00 — стоп, собираем сборки\n16:30 — показ и разбор",
  });
  await join(member, jam);
  await join(timur, jam); await confirmSignup("Тимур");
  await join(zoya, jam); // waits for the teacher
  await event(moderator, "talk", {
    kind: "lecture", discipline: "game-design", organizer: "МОЛВА", title: "Лекция: как уровень учит игрока (демо)", format: "hybrid", city: "Москва", place: "Лекторий лиги", onlineLink: "https://example.org/rooms/lecture",
    day: dayIn(20), startTime: "19:00", endTime: "20:30", timeZone: "Europe/Moscow", minAge: 0,
    summary: "Ника Орлова разбирает три первых уровня известных игр: что игрок узнаёт без единого слова.",
    description: "Как показать правило, не написав подсказку. Почему первая яма всегда безопасная. Как проверить уровень на друге за пять минут.\nПосле лекции — разбор двух уровней из зала.",
    details: "Можно прийти или смотреть трансляцию: ссылка появится у записавшихся.\nХотите разбор своего уровня — принесите сборку на ноутбуке.",
  });
  await event(moderator, "review", {
    kind: "meetup", discipline: "visual-design", organizer: "МОЛВА", title: "Разбор портфолио с арт-директором (демо)", format: "onsite", city: "Санкт-Петербург", place: "Пространство лиги, большой стол",
    day: dayIn(27), startTime: "15:00", endTime: "18:00", timeZone: "Europe/Moscow", capacity: 12, minAge: 16, registrationUntil: dayIn(24),
    summary: "Двенадцать портфолио, по пятнадцать минут на каждое: что оставить, что убрать, чего не хватает.",
    description: "Алина Вольская смотрит портфолио так, как его смотрят в студии: первые десять секунд, первая работа, последняя работа.\nПриходите слушать разборы других — это половина пользы.",
    details: "Принесите портфолио на своём устройстве или распечатанным, не больше десяти работ.",
  });
  // one that has passed, for the archive, and a draft in the partner's cabinet
  await event(school, "screening", {
    kind: "contest", discipline: "animation", title: "Осенний конкурс раскадровок (демо)", format: "online", onlineLink: "https://example.org/rooms/storyboard",
    day: dayIn(-12), startTime: "17:00", endTime: "19:00", timeZone: "Asia/Yekaterinburg", minAge: 14,
    summary: "Раскадровка одной сцены за неделю; разбор лучших работ в прямом эфире.",
    description: "Двадцать шесть участников прислали раскадровки по общему сценарию. На эфире разобрали восемь работ, три вошли в программу зимнего показа.",
  });
  await event(partner, null, {
    kind: "workshop", discipline: "3d-art", title: "Развёртка без боли (демо)", format: "onsite", city: "Казань", place: "Студия «Северный ветер»",
    day: dayIn(33), startTime: "16:00", endTime: "18:00", timeZone: "Europe/Moscow", capacity: 10, minAge: 14,
    summary: "Два часа практики: где резать модель и как уложить развёртку.", description: "Разбираем три модели участников и вместе делаем развёртку фонаря из практики «Пропсы для зимней деревни».",
  }, false);

  return { moderator, partner, member, expert: mark, specialist: vera };
}
