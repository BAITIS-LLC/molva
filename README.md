# Saitory Lessons

**Presenter-led video lessons, from script to classroom — in one project.**

Saitory Lessons is part of the Saitory family. Teachers write a lesson as a two-column script (*what the presenter says* / *what is on screen*); the Studio turns it into a finished lesson video with infographics, demonstrations, captions, chapters and a quiz, and publishes it to the Classroom, where students learn, play and talk.

## Two apps, one product

| App | For | What it does |
|---|---|---|
| **Studio** | teachers, course authors | Lesson template, two-column script, learning objectives, pacing checks, animated infographics, live or VRM avatar presenter, automatic edit, captions, chapters, quiz, export (MP4, SCORM/xAPI) |
| **Classroom** | students, teachers, parents | Courses, lesson player with chapters, quizzes, progress, gamification, profiles, messages, VRM avatars. Parents linked to a roster child can see progress and set the limits below. |

## Highlights
- **One source of truth.** Edit the script — the lesson video, chapters and quiz update with it.
- **Learning objectives are checked**, not just stated: each objective is tracked through the lesson.
- **VRM avatar presenter.** An open-format (VRM 1.0) avatar speaks the script with lip-sync, blinking and scripted gestures — no camera, no cloud avatar service required.
- **Student avatars (VRM)**, earned cosmetics, XP, levels, streaks, badges, course quests and spaced repetition — without dark patterns.
- **Age modes.** Self-registration is 18+. A school roster can create learners from age 6. Under-13, 13–17 and 18+ each have a default: minors start with messaging and the AI tutor off, social avatars off, quiet hours and a screen-time cap. A linked parent can grant teacher messaging and the tutor, and can only make quiet hours and the cap stricter. Classmates message each other only when the school, the age mode and both parents allow it. No messages from strangers. See [docs/ADR-FAMILY.md](docs/ADR-FAMILY.md).
- **Creative disciplines.** A course tagged with a discipline — game design, game engines, 3D art, animation, visual design, sound, story — gets practice in that craft: Camp drills and a skill map of its 8 skills, an **Atelier** (daily warm-up brief and weekly jam → share work → critique through the discipline's lenses → second version; class only, no likes or ranking) and a **Workbench** of "match the target" instruments for the eye and ear. See [docs/ADR-STUDIO.md](docs/ADR-STUDIO.md).
- **Lessons from a script.** In Studio a lesson is written as rows — what the presenter says, what is on screen. The runtime, chapters, captions and slides come from those rows; the checks point at the row to fix. A lesson is published into a course with one sign-in, and learners can follow it with captions and slides before any video is attached. See [docs/ADR-LESSON-EDITOR.md](docs/ADR-LESSON-EDITOR.md).
- **МОЛВА.** The platform is the youth league of video games and animation (`npm run dev`): a dark theme in the league's colours, Russian first, and the league's sections — practice and internships from partner organisations (with the partners' own entrance and cabinet), jobs, a showcase of members' projects, a calendar of events with sign-up, the league's people (ambassadors, specialists, experts, sponsors), help for projects (tools, consultations, publishing, producing, grants), and sign-in with VK ID, Yandex ID, Mail.ru and OnlyGames. See [docs/ADR-MOLVA.md](docs/ADR-MOLVA.md).
- **Honest AI:** AI-generated demonstrations are always labelled as illustrations.
- **Course from a book:** upload a book, get a draft course — units, flashcards, lessons, tests — then add your comments and approve.
- **Web platform:** Studio and Classroom run in the browser — nothing to install.
- **International:** English at launch, localization tables from day one, regional data storage.

## Status
Early development. See [docs/ROADMAP.md](docs/ROADMAP.md).

## License
To be decided. All rights reserved until a license is published.

See also: [docs/DONORS.md](docs/DONORS.md) — open-source building blocks and license rules.
