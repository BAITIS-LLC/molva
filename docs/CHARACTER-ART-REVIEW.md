# Character art and battle review

2026-11-04. codex. Upstream reviewed: `09fec72` (PRs 146–154).

## Changes

- Shared HeroPortrait / HeroFigure: layered hair, almond eyes, face shading, larger readable head, travel clothes, boots and kite clasp. Existing appearance and equipment inputs retained. Unique React IDs prevent SVG clip collisions when identical classmates appear together.
- BossFigure: Dust-Moth, Inkspinner and Gate Guardian drawings. Other roster IDs currently use the guardian silhouette; they do not yet have individual illustrations. Phase accents and a calm defeated expression share the same component.
- Boss art now appears in the embedded/standalone raid, home raid card, dungeon boss row, earned collection cards, trophy wall and generic creature moments. Generic moments use the guardian because their public payload does not identify the roster creature directly.
- Portrait changes propagate through home, hero screen, prologue, player inventory/timeline and component showcase. Presenter VRM assets are separate and unchanged.
- Fixed a reward-display defect in the new interactive mechanics: the client multiplied server XP by a local combo and substituted 5 for a zero reward. Watched/quiz endpoints now return the actual reward; the player no longer invents 10/25 XP on replay. Combo remains visual feedback.

## Design decisions

Preservation mode; ENERGY 2 / RHYTHM 1 / MOTION 1. Keep the Herojān ink/chalk/teal/marigold palette and its kite motif. Enlarged faces remain legible at party-card sizes. Clothing layers distinguish silhouettes while keeping existing equipment visible. SVG stays local and lightweight; no downloaded art, added runtime dependency, flashing or continuous character animation.

## Evidence and limits

- Frontend and server typechecks passed.
- Classroom: 111 tests passed, including three new art tests (unique IDs/references, creature states, equipped items).
- Seven targeted server suites: 28 tests passed (raid, co-op social, moments, demo battle, player, progress, gamify).
- Production classroom build passed. Existing chunk-size warnings remain.
- A static character sheet was rendered from the actual React SVG components and inspected; portrait clipping and neck alignment corrected.
- Browser access recovered after reconnecting. The new public homepage was inspected in day/night themes and a narrow viewport; course search, local draft checklist and the three-question practice round were exercised successfully. Shared hero and creature SVGs rendered on the homepage.
- This does not constitute a fresh end-to-end acceptance of every raid and collection screen.

## Public homepage (2026-11-05)

- Public `/` and `/discover` routes; brand link returns home, personal learning remains at `/dashboard`.
- Real course catalog with search and subject filtering, local text-only draft checklist, and three-question show practice.
- Achievement tables, prizes and partners explicitly have no published data. No fabricated rankings, sponsors or rewards. No AI grading or competition enrollment.
- Homepage copy is English; additional locale translations remain outstanding.
- Homepage design: existing Herojān palette, typography and characters; ENERGY 2 / RHYTHM 2 / MOTION 0. No new dependencies.


The new teacher game-master console exists on a separate unmerged branch. It was not merged into this work. Skill-tree roles and raid roles remain separate server state; this change does not silently combine their progression rules.
