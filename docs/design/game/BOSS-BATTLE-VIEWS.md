# Teacher-selected boss battle views

Teacher → My classes → select a class → Boss battles → New battle → Boss battle view.
The choice is stored per battle and applies to all its teams. It can be changed
in the class's battle list until the first team enters. Students cannot select
or override it. Existing battles without a setting retain Fighting; new battles
in the teacher form default to JRPG.

| View | Field | Interaction |
| --- | --- | --- |
| JRPG | Every squad hero, with individual appearance and equipment | Existing team questions, support, cards and items |
| Fighting | One shared, customizable team hero facing the boss | Existing team combat and effects |
| Dungeon crawler | First-person corridor, boss chamber, hero portraits along the bottom; no shared hero figure | Move one adjacent floor tile at a time; reach a tile next to the boss to fight |
| Card battler | Personal cards and team reserve on the field, boss behind it; no shared hero figure | Boss counterattacks become challenge cards; play an answer card to counter them |

All interface additions are in English and use the platform's existing SVG art,
tokens and controls. No new rendering dependency or asset download is required.

## Server rules

- `Raid.battleMode`: `jrpg`, `fighting`, `dungeon-crawler`, `card-battler`.
- Class staff access and teacher role are checked before saving the choice.
  Invalid values return `BAD_BATTLE_MODE`; joined battles return `BATTLE_MODE_LOCKED`.
- `PUT /schools/:school/classes/:class/raids/:raid/mode` changes an unentered battle.
- Student raid state includes `raid.battleMode` and, for crawler mode,
  `crawler.position` / `crawler.canFight`.
- `POST /me/raids/:raid/move` accepts integer `{x,y}`. Position belongs to the
  party and persists through its existing store. Moves synchronize through
  the existing party event stream. Walls, diagonals, teleports and movement
  during an open encounter are rejected.
- Crawler uses the teacher-created level, falling back to the starter map. Attacks, card activations and study
  strikes require proximity to the boss; movement itself awards nothing.
- Boss cards use the existing server counterattack rhythm, every four party
  actions. Correct answers repel the card; wrong answers use the existing
  shield/stamina rules. New offensive cards and study strikes are blocked
  until the boss card resolves. An already opened reading strike may finish.
- Questions, grading, damage, card ownership and rewards remain server-side.
  Correct answers and answer MACs are not included in public question state.
- Migration `0084_boss_battle_views.sql` adds `raids.battle_mode`, defaults old
  rows to Fighting and constrains values to the four supported views. The SQL
  adapter writes updates and restores this setting. Crawler positions use the
  existing party JSON state.

## Verification

See `docs/reports/boss-battle-views.md` for gates and browser acceptance.

## First-person dungeon creation

Choose Dungeon crawler in the new-battle form. Paint walls/passages and place
one start and one guardian. Sizes: 7×5, 9×7 or 11×9; resizing resets the layout.
Choose the initial compass direction. Creation requires a reachable guardian.
The server independently validates rectangular maps (5–15 cells per dimension),
closed boundaries, allowed tiles, unique markers and reachability.

The camera turns left/right and advances one cell. Party position is shared;
camera direction is local and resets to the configured direction on reload.
Portraits remain below the scene; the optional map is informational.

`crawlerLevel` is accepted on raid creation; invalid input returns
`BAD_CRAWLER_LEVEL`. Student state includes `crawler.level`. Migration
`0086_crawler_level.sql` persists the level in `raids.crawler_level`.
