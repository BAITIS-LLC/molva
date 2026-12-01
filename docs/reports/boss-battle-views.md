# Boss battle views acceptance · 2026-11-10

Base: `b8e30d4` (approved vector character set). Scope: four teacher-selected
battle views, persisted crawler movement and boss-card response flow.

- 171 tests passed across classroom UI, raid HTTP/model tests, shared-hero tests
  and SQL adapter tests.
- Classroom and lesson-format typechecks passed; classroom production build passed.
- Full server typecheck retains five pre-existing errors in unchanged `media.ts`
  and `oidc.ts`. New battle code adds no further type errors.
- Role/class checks reject students and other classes' teachers; invalid view
  IDs are rejected; view changes lock after the first team enters.
- SQL adapter round-trip verifies view changes and crawler positions survive
  hydration; legacy raids default to Fighting. Migration 0084 adds the view column.
- Crawler tests cover walls, diagonal moves, teleports, invalid coordinate types,
  shared position, range enforcement and movement locks during questions.
- Card tests cover mandatory countering, correct/wrong responses, stamina loss
  and completion of reading already in progress when a teammate triggers a boss card.
- Fixed a fixture collision exposed by additional tests: `rt2` + `1` and
  `rt` + `21` previously produced the same synthetic registration address.

Browser acceptance used the real local memory demo, not mocked responses:

- Teacher form offers all four English choices; list changes save; entered
  battles show a disabled picker and an explanation.
- JRPG displays squad heroes on the field; Fighting displays the shared robot.
- Crawler displays no shared hero. Four moves reach the boss; reloading preserves
  the position. Portraits remain below the map, including the compact layout.
- Card battler shows the boss behind the card field, reveals a challenge,
  accepts its answer, confirms the counter and restores the player's real hand.
- Challenge cards remain content-sized on tall windows; the field overrides
  the legacy full-screen question positioning. Final compact recheck at 641 CSS
  pixels also showed no horizontal overflow.
- Desktop and compact checks measured 1476 and 500 CSS pixels, with no horizontal
  overflow. Requested 390-pixel override was clamped by the browser to 500;
  390 CSS pixels is unverified.

Design/antislop gate: preserve existing vector art and game tokens. The focal
point changes to the party, shared hero, map or cards according to the selected
view. ENERGY 2 / RHYTHM 2 / MOTION 1. Equal map cells express movement constraints;
card frames distinguish challenges from responses. Existing effects are reused.
Native controls retain focus, disabled states, readable labels and error feedback.
No fictional claims, new dependencies, credentials or private content were added.

## Follow-up · 2026-11-11

Card battler redesign removes the empty white field, centers a fully visible
boss above the cards, distinguishes challenge and response cards, and keeps the
hand/reserve on readable surfaces. Browser counter → Continue → hand verified.

Fifth teacher option: Roguelike tower. See
`docs/design/game/ROGUELIKE-TOWER.md` for rules, migration and acceptance.

## First-person crawler and level editor

51 focused tests passed (24 raid HTTP/model; 27 UI/SQL adapter), including custom
level creation, movement validation, reachability and SQL round-trip.
Classroom typecheck and production build pass. Server typecheck still reports
five existing errors in unchanged media.ts and oidc.ts.
Browser: turned and moved to the guardian, unlocked combat; painted a passage,
selected East and created a custom dungeon through the teacher form.
