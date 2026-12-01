# Roguelike tower

Teacher option: **5. Roguelike tower**, selected in Boss battle view before a team enters.
English interface, approved vector characters and comic palette. Inspiration:
[Krumit's Tale](https://www.krumits-tale.com/) for the 3×3 dungeon grid and
[Card Hog](https://store.steampowered.com/app/1163740/Card_Hog/) for card encounters.
No artwork or code copied from either game.

## Play

- Three shuffled floors, each with three guardians, treasure, a potion, a blade,
  a ward, stairs and an empty slot. All cards are visible; choosing a card is a turn.
- Shared run starts at five health. A guardian opens a real course question.
  Correct answers deal one damage plus blade upgrades; mistakes cost one health.
  A ward absorbs one mistake. Guardians have health equal to the floor number.
- Treasure gives two coins; each defeated guardian gives one. Blades and wards
  cost two coins. Potions restore up to two health; max health is five.
- Stairs unlock after all three guardians are cleared. Climbing restores up to
  one health and preserves gear and coins. A new shuffled layout appears.
- After floor three, normal raid commands unlock for the summit boss. Existing
  victory and achievement rules apply there. Tower gear affects floor guardians,
  not the summit battle. Tower loot never modifies owned achievement cards.
- At zero run health the team can restart the climb. Course achievements remain.
  Leaving and reloading resumes the current board and open question.

## Server contract

`POST /me/raids/:id/tower` accepts `revision` and an action:
`select` with a tile index; `answer` with question ID and answer index; or `restart`.
The server owns health, loot, layouts, questions and stairs. Stale revisions,
invalid indices, repeated loot, locked stairs and premature boss actions fail.
Any teammate can answer the shared encounter; successful actions broadcast the
existing party event. Public state omits answer hashes and correct indices.

Party JSON stores `tower`; migration **0085_roguelike_tower.sql** extends the
allowed mode values. Apply after 0084. No new dependency or external service.

## Validation

53 focused tests passed: raid HTTP/model, tower rules, UI markup and SQL adapter.
Coverage includes shared state, another class, stale/replayed actions, loot,
health, wards, restart, all three floors and PostgreSQL hydration of tower state.
UI and shared-package typechecks and production build pass. Server typecheck
still has the five pre-existing errors in media.ts and oidc.ts.

Browser: treasure → blade purchase → question → guardian defeat → stairs →
floor two → reload retained gear, coins and floor. Desktop and measured 500 CSS px
compact layout checked; no horizontal overflow or card/portrait overlap.
Requested 390 px was clamped to 500 by the browser, so 390 px is unverified.

Design gate: ENERGY 2 / RHYTHM 2 / MOTION 1. Nine equal cards encode the board;
pink marks enemies, gold marks the exit, and the resource strip exposes the cost
of a move. Native buttons, focus outlines and automatic question focus support
keyboard play. Reduced motion disables hover displacement.
