# ADR-STUDIO — creative disciplines, Atelier and Workbench

Status: implemented (server + Classroom UI), November 2026.

> **Naming.** Learners and teachers see this feature as the **Atelier**. In the code it is
> `studio` (`studio.ts`, `Studio.tsx`, `/studio`), a name chosen before the clash with the
> lesson-authoring app "Studio" was noticed. The UI was renamed; the code was not.

## Why

The Classroom had a deep game layer — raids, cards, pets, camp, skill map — and one
demo course about Unreal Engine. But what the game layer *practised* was school maths:
the Camp drills, the duels, the rehearsal boss and the Skill map were hardcoded to
`course-math-5` (fractions, proportions), whatever the learner studied. And all practice
was question-answering. A creative skill is three other things: seeing and hearing
precisely, making work, and getting and using critique.

So this change does three things:

1. the practice content follows the creative discipline of the learner's course;
2. the **Atelier** adds the make → critique → revise loop;
3. the **Workbench** adds production practice: reproduce a target, get a closeness score.

## Disciplines (`server/classroom/src/disciplines.ts`)

Seven disciplines: game design, game engines, 3D art, animation, visual design,
sound and music, story and screenwriting. Each has 8 skills with 3 questions each,
workflow-order questions, a 3-phase rehearsal boss, 4 critique lenses and the parts
of a practice brief. Camp dummies, the sprint, duels and the Skill map are derived
from that one pool.

A course selects its discipline with the curriculum tag `discipline` or `subject`
(`unreal-engine` → game engines, `blender` → 3D art, …). A course with no match keeps
the legacy content, so nothing changes for existing courses.

When a request names no course, the server picks the learner's latest course that has
a discipline (`campCourse` in `api.ts`). The old client default `course-math-5` is
treated the same way.

### Skill map: honest and durable

- A discipline star starts at 0%. The legacy map showed invented mastery (96%, 91%)
  to a learner who had answered nothing.
- A star is mastered by a server-graded 3-question review at 80% or more.
- A mastered star dims on the FSRS forgetting curve. Past its stability it turns amber
  ("review due") and its mastery falls; what it unlocked stays unlocked.
- Star progress is persisted (`camp_star_boosts`). It used to live in memory and was
  lost on every restart.

## Atelier (`studio.ts`, `#/studio`)

Brief → work → critique → new version.

- **Briefs.** A daily warm-up (subject + constraint + twist, the same for the whole
  class, different every day) and a weekly jam. Only the current brief can be answered.
- **Work.** A link (https only) or text, plus a required process note. The author may
  name the lens they want eyes on and rate their own work through the lenses.
- **Critique.** A level for each of the discipline's four lenses, the strongest lens and
  the lens to work on next; optionally "I like / I wish / What if".
- **Revision.** Opens after the first critique and needs a note on what changed.
- **Sketchbook.** Free play: no brief, no XP, a few pages a day.

### Decisions

| Decision | Reason |
|---|---|
| Class only: co-enrolled learners and the course teacher | Same rule as the C-7 portfolio; minors' work is never public |
| No likes, no vote counts, no ranking | Public voting rewards polish and following; see "Not copied" below |
| XP for sharing, critiquing, revising — never for the level a work received | Rewards the habits of a studio, not the grade |
| Critique XP capped at 3 a day; XP for the first two revisions only | No farming |
| A revision needs a critique of the previous version | The second draft answers feedback |
| Peer free text follows `messagingAllows(…, "peer")`; otherwise lenses only | ADR-FAMILY: classmates write to each other only where school, age mode and parents allow |
| Free text is pre-filtered; a flagged critique is refused, a flagged work is held for the teacher | Same filter as messaging |
| The author's own rating is hidden from critics | It would anchor the critique |
| The queue shows the least-critiqued work first; authors who critique move up | Everyone gets feedback; reciprocity without blocking anyone |
| Sketchbook earns nothing | A counterweight to reward-driven making |

After critique the author sees the critics' average per lens next to their own rating,
and the lens with the largest gap is named.

## Workbench (`workbench.ts`, `#/workbench`)

Four instruments. The server sets the target and scores the attempt:

| Instrument | Trains | Score |
|---|---|---|
| Match the colour | hue, saturation, lightness as separate things | distance in OKLab |
| Match the motion | timing and spacing | mean gap between two easing curves |
| Match the light | key-light direction from shading | angle between light directions |
| Match the tone | where a sound sits in the frequency range | distance in octaves |

No timer and no speed bonus. The score is compared only with the learner's own history.
The target has to be shown to be matched, so a round is practice, not an exam: a round
at 70 or more earns 5 XP, six rounds a day. Writing has no instrument on purpose.

## The teacher's side (`studio-overview.ts`, Teacher cabinet → Atelier)

`GET /courses/:id/studio-overview` (course teacher only) is a working list, not a ranking:

- **Needs you:** works held by the filter, works with no critique yet (oldest first),
  works hidden from the class (so they can be found and restored), learners with no
  activity for a week.
- **Skills of the class:** for each of the eight skills, how many learners hold it, are
  due for review, have started, have not started. "Teach next" is the earliest skill
  that under half of the class holds.
- **Workbench:** per instrument, how many tried it and the median best.
- **Learners:** in name order.

- **Your brief for the class:** the teacher writes a brief of their own (title, task,
  optional limit and twist, what to hand in, open for 1–30 days; at most three open per
  course). It sits above the generated warm-up and jam in the Atelier. The overview shows
  how many learners answered it and who has not yet. Closing a brief leaves the shared
  work on the wall.

`PUT /courses/:id/discipline {discipline}` sets the course's discipline as one field,
merged on the server. The general `PUT /courses/:id/tags` replaces the whole tag map, so
a client that only wanted to set the discipline would wipe `board` and `grade`.

The overview links to `#/studio?course=<id>&work=<id>`, which opens that work for
review, approval, spotlight or restore.

## Storage

Migration `0087_studio.sql`: `studio_works`, `studio_critiques`, `camp_star_boosts`,
`workbench_records` — one jsonb document per row, like internships and presenters.
Open Workbench rounds are short-lived and stay in memory.

## What competitors do, and what was taken from it

Research date: 21 November 2026. Sources are linked where a page could be found.

Taken:

- **Match-the-target craft drills** — [Syntorial](https://syntorial.com/), SoundGym,
  Uxcel Arcade. → Workbench.
- **Author-led critique** — [Critical Response Process](https://lizlerman.com/critical-response-process).
  → "Where do you want eyes?" and the self-rating.
- **Coverage and reciprocity in critique** — [Scribophile karma](https://www.scribophile.com/help/karma).
  → queue order. The hard version (critique to unlock a share) was not taken: it blocks
  a learner whose class has nothing to critique yet.
- **Protected free play** — [Drawabox's 50% rule](https://www.drawabox.com/lesson/0/3). → Sketchbook.

Not copied, deliberately:

- energy or hearts that ration practice;
- weekly leagues (a leaderboard-and-badges course ended with lower motivation and exam
  scores — [Hanus & Fox 2015](https://dblp.org/rec/journals/ce/HanusF15));
- likes and vote-to-win on work ([itch.io's own jam docs](https://itch.io/docs/creators/game-jams)
  call public voting "generally a bad idea");
- speed scoring for judgement tasks.

## Next, in order of value

1. **Learning by evaluating.** Before a jam, learners judge five anonymised pairs of
   exemplars: "which meets the brief better, and why?"
   ([Bartholomew et al. 2020](https://link.springer.com/10.1007/s10798-020-09639-1)).
   Needs a pool of exemplar works with consent.
2. **Critic calibration.** Three teacher-rated samples per discipline before a learner's
   first critique ([Calibrated Peer Review](https://serc.carleton.edu/sp/library/cpr/what_calibrated_peer_review.html)).
3. **Critique on the medium itself.** Region comments on an image, timestamped comments
   on audio and video. Candidates, all permissive: Annotorious (BSD-3), wavesurfer.js
   (BSD-3), Konva + perfect-freehand (MIT). This needs media upload in the Studio; the
   server's `artifacts.ts` exists and is not used by the UI.
4. **Cross-discipline team jams** with roles, on the existing squads.
5. **Process portfolio.** First version, critique, second version — as one page,
   teacher-verified, shareable only with parental consent; an Open Badges 3.0 credential.
6. **More instruments.** Kerning, value study, ADSR envelope, EQ matching, composition.
7. **Fountain mode** for the writing space (fountain-js, MIT) and inkjs (MIT) for
   branching story.

## Known limits

- The Camp scores speed (response time, "DPS"). The discipline's what-if questions are
  judgement questions and are asked in that speed-scored frame. Not changed here.
- A new duel still starts with an invented score for the challenger
  (`challengerScore: 4` in `training-camp.ts`). Not changed here.
- Studio and Workbench strings are English in the components, like the other large
  screens; they are not in the `packages/i18n` tables yet.
- The Atelier accepts links and text. It does not upload media.
- A teacher's brief is plain text: it cannot carry an image or a reference file.
- The question pool was written for this change and has not been reviewed by a subject
  teacher of each discipline.
- Licence note found during the research: Remotion (used by `packages/render`) is not a
  permissive licence; a for-profit company with more than three employees needs a company
  licence. Worth checking against DONORS.md.
