# ADR-MOLVA — the league build: brand profile and league sections

Status: implemented (server, Classroom UI, demo seed), November 2026.

МОЛВА is the youth league of video games and animation. This is the same platform
with a second face and a set of sections a league needs: partners, practice and
jobs, a showcase, a calendar, the league's people, help for projects, and sign-in
with the services its members already use.

## One build

МОЛВА is the only brand (`apps/classroom/src/brand.ts`). The earlier default build,
Herojān, was removed in November 2026: its build switch (`VITE_BRAND`), its art and its
name in code, storage keys and file formats.

- Theme: one dark theme (`brand-molva.css`, under `html[data-brand="molva"]`).
- Language: Russian first; the visitor's choice still wins.
- First page: the league's landing page. League sections are shown.
- Sign-in page: e-mail and the league's services.
- `npm run dev` — the demo (in-memory, synthetic, region `ru`, Russian names).
- `npm run build:web` / `npm run start:web` — the production build in `apps/classroom/dist`.
- `index.html` carries the page's language, title, icon, manifest and `data-brand`,
  so the first paint is already the league's.
- Former names still read: browser settings under `herojan-*` keys move to `molva-*` on
  first start; course files `herojan-course/1` and motion tracks `herojan-motion/1`
  are accepted as `molva-course/1` and `molva-motion/1`.
- The theme reuses the base token names (`--chalk`, `--mor`, …), so every existing
  screen follows it. A test checks that every rule touching a base element is scoped to
  the brand.

**The mark.** `BrandLogo.tsx` draws the mark as a vector traced from the league's logo
as a layout placeholder. Replace `MolvaMark` (and `public/molva-mark.svg`) with the
official file before launch. The landing illustration is drawn for this build in the
league's dusk palette; it copies no picture.

**Font.** Golos Text (SIL OFL 1.1), four weights, shipped in `public/fonts` — no CDN.

## Who is in the league

| Who | How they get in | What they may do |
|---|---|---|
| Member, adult | registers (18+) or signs in with a service | everything a member does |
| Member, under 18 | an account from their school's roster, with an age band | the same, with a teacher between them and outside adults (below) |
| Partner organisation | an adult applies at `#/partners`; a moderator approves | practice, internships, jobs, events; sees applications |
| Specialist, expert | an adult member applies; a moderator publishes the card | answers help requests |
| Ambassador, sponsor | appointed: a moderator writes the card | listed |
| League moderator | role `league_moderator`, granted by a platform admin (`POST /league/moderators`) | approves organisations, cards, showcase projects; writes help materials and league events |
| Teacher | as before | confirms what their learners send to outside adults |

`league_moderator` is a new role on purpose: league staff check organisations and
projects and need no platform-admin powers.

## The rule that runs through every section

A minor and an adult outside their school never write to each other directly.

- A minor's application to a studio, help request, and sign-up to an event each wait
  for a teacher of the learner's school. Until then the studio, the specialist or the
  organiser does not see them.
- Text that goes to a minor, and text a minor writes, carries no contacts. The server
  refuses phones ("+7 912 345-67-89", "8 (912) …"), e-mails, links, `@handles`,
  `t.me/…` and messenger names, in the forms people here actually write them
  (`league.ts`, `flagsOf`). The refusal says what to do: the next step goes through the
  teacher.
- An organiser, a studio and a specialist see a minor by first name.
- Between adults a contact is ordinary: a studio's answer to an adult applicant may
  carry one.
- Public text — an opportunity, an event, a person's card, a showcase project —
  carries no contacts for anyone; a site, an event page and an online room have their
  own fields (https only).
- The harm filter of messaging applies everywhere.
- The showcase has no likes and no ranking; a moderator may feature a project.

## Sections

### Partners, practice, jobs (`league.ts`, `League.tsx`)

- `#/partners` is the partners' own entrance: sign-in or registration, then the
  organisation's application. Nothing a partner writes is public until a moderator has
  approved the organisation; drafts may be prepared meanwhile.
- The cabinet: postings (practice, internship, job) with their state, applications to
  each, the organisation's profile.
- `#/league/practice` and `#/league/jobs`: filters, the full text in a panel, the
  application, "my applications" with the studio's answer.
- A job is for adults (18). A practice project or an internship states its age (14, 16, 18).
  A person who is too young, has applied already, or owns the posting is told so before
  any form is shown.

### Showcase (`league.ts`, `League.tsx`)

The author submits a project (a link, not an upload); a moderator — for a minor, a
teacher of their school — publishes it. The author may take it down at any time. A
card's cover is drawn from the project's id, so it is stable and stores nobody's image.

### Calendar and events (`league-events.ts`, `LeagueEvents.tsx`)

- An event has a description, details, a programme, a photo, a place or an online room,
  a number of places, an age, and a last day to sign up.
- It is written by a moderator or a partner organisation; a partner publishes after
  the league's approval.
- **Time.** The date and time are the organiser's wall clock in the event's own time
  zone (Russia's zones and UTC) and are shown to every reader that way, with the zone
  named ("12:00 МСК+2"). The server turns them into an instant (`zonedEpoch`) for
  ordering, for "is it over", and for the `.ics` file.
- **Places.** Places are counted; when they run out a person joins a waiting list and
  moves up, in order, when a place is freed (a cancellation, a teacher's "no", or more
  places).
- **Minors.** The place is held from the moment a minor signs up; the teacher's
  confirmation lets the organiser see them.
- **Online room.** Its link is shown to people who are signed up, not on the public page.
- **Photo.** One picture, decided by its bytes (PNG, JPEG, WebP, GIF; no SVG), up to
  8 MB, stored content-addressed like lesson pictures, public once the event is.
- The calendar is public: a list, a month grid (on a phone the grid shows dots and the
  month's list sits under it), "my sign-ups", the archive. An event page offers an
  `.ics` file.

### People of the league (`league-community.ts`, `LeagueCommunity.tsx`)

Ambassadors, specialists, experts, sponsors — a public list of adults and
organisations who agreed to be named. No photos are stored: a card shows initials.
When the owner edits a published card it goes back to the moderator.

### Help for projects (`league-community.ts`, `LeagueCommunity.tsx`)

Five kinds: development tools, consultations, publishing, producing, grants. Each has
materials a moderator writes (a tool, a programme, a grant call with a deadline) and
requests members send. A request is answered by a moderator, or by a specialist or an
expert whose published card is tied to their account. The member reads the answer and,
when the helper has a public card, their name; otherwise the answer is the league's.

### Sign-in with VK ID, Yandex ID, Mail.ru, OnlyGames (`social-auth.ts`)

OAuth 2.0 authorization-code flow run by the server; the header of the file states the
protections (state bound to the browser by a cookie, PKCE, a one-time handoff in the
URL fragment, the return address taken from `PUBLIC_URL`).

- The account key is (provider, the provider's user id). A provider's e-mail never
  opens an existing e-mail account.
- A new person is asked for their year of birth, whatever the provider knows:
  self-registration is 18+. An under-18 answer is refused and cannot be retried without
  signing in at the provider again.
- A service is offered only when its keys are set:

| Service | Environment | Notes |
|---|---|---|
| VK ID | `SOCIAL_VK_CLIENT_ID`, `SOCIAL_VK_SERVICE_TOKEN` | `id.vk.ru` (moved from `id.vk.com`). A server-side app sends its service key and must list the server's IP in the app settings. Redirect URL must be registered. |
| Yandex ID | `SOCIAL_YANDEX_CLIENT_ID`, `_SECRET` | scopes `login:email login:info` |
| Mail.ru | `SOCIAL_MAILRU_CLIENT_ID`, `_SECRET` — or none | With its own keys: endpoints from Mail.ru's discovery document. Without: through VK ID (`provider=mail_ru`), which Mail.ru's documentation names for new integrations; the account is then a VK ID account. |
| OnlyGames | `SOCIAL_ONLYGAMES_CLIENT_ID`, `_SECRET`, `_AUTHORIZE_URL`, `_TOKEN_URL`, `_USERINFO_URL`, `_SCOPE` | Its account system (OnlyID) gives an SDK and documentation to partners; there is no public documentation, so nothing is built in. The league asks OnlyGames for the partner documentation and sets the addresses. Treated as a standard OAuth 2.0 / OpenID Connect provider. |

Also `PUBLIC_URL` (the app's origin; required in production) and, when the API is not
under `/api` on that origin, `SOCIAL_API_BASE`. `SOCIAL_STUB=1` (never in production;
the league demo sets it) offers all four against a stand-in page that says it is one.

## Storage

Migration `0087_studio.sql`: table `league_docs (kind, id, doc jsonb)` — one kind for
each entity (partner, opportunity, application, project, person, resource, request,
event, signup) — and the `league_moderator` role in the `roles` check constraint.
Sign-in flows in progress live in memory (ten minutes at most).

## Verified

- Server: unit and HTTP tests for each module (`league`, `league-community`,
  `league-events`, `social-auth`), including each refusal above.
- Classroom: tests for the strings (Russian and English for every key, a refusal in
  words for every code a form can cause), the calendar's month layout, date wording and
  `.ics`, and the first paint of each screen.
- In a browser against the demo, three journeys: organisation → approval → posting →
  a minor's application → teacher → studio's answer; people, help and sign-in with a
  service; an event written by a partner with a photo → sign-ups, waiting list,
  teacher, participants. Desktop and phone widths, no horizontal scroll, no console
  errors.

## Known limits

- **Sign-in was verified against the stand-in provider and against each provider's
  documented requests (tests with a fake HTTP client), not against the live services**:
  that needs an application registered with each of them. VK ID also needs the
  server's IP in the app settings and does not accept `localhost` with a port.
- The logo is a placeholder (see above).
- Older screens — Atelier, Workbench, the teacher cabinet, the game layer — and the
  course content are still mostly English. The header, the dashboard's own labels and
  every league section are Russian.
- The demo course is the English Unreal Engine course.
- Event pictures in the demo are illustrations drawn for the seed, not photographs.
- The migration has not been run against a real PostgreSQL in this work.
- Sign-in flows in memory: several API instances need sticky routing for
  `/auth/social/*`.
- A partner cannot write to the author of a showcase project; the way in is a posting
  the author answers.
- The older "Internships" feature (guided programmes with reports) and the league's
  practice postings are separate; in the МОЛВА menu the old one is "Программы стажировок".
- An event has one photo; no gallery. No reminders are sent before an event.
- Help requests are one question and one answer; there is no thread.

## Next, in order of value

1. The official logo and a review of the texts by the league.
2. Register the four sign-in applications and try each against the live service.
3. Reminders before an event, and a note to people on the waiting list when they move up.
4. A link from an internship posting to a guided internship programme.
5. Russian for Atelier, Workbench and the teacher cabinet.
6. Parents' consent for a minor's event sign-up, beside the teacher's (ADR-FAMILY).
