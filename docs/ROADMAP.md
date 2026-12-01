# Roadmap

## Architecture
- **Web only.** Studio and Classroom are both web apps (browser, desktop and mobile layouts); nothing to install.
- **Studio** builds on the Saitory story core (Rust), used as a dependency — never copied: compiled to WebAssembly for the in-browser editor, and run on the server for checks and publishing. Preview in the browser (Remotion Player, three-vrm); final MP4 rendered on our servers in the user's region. Presenter: recorded video or a VRM avatar.
- **Classroom**: web + mobile front end (React/TypeScript), server (Rust or Node — decided in L0), PostgreSQL, object storage for video. Lessons are published from Studio as signed packages; Classroom does not edit them.
- **VRM**: VRM 1.0, three.js + `@pixiv/three-vrm` (MIT), import from VRoid Studio.
- **Data and compliance**: regional storage (EU / US / Asia; separate regions where local law requires). Compliance targets: GDPR, COPPA, FERPA, UK Age Appropriate Design Code; others per market. Development uses synthetic data only.

## Lesson structure (default template)
| Time | Presenter says | On screen |
|---|---|---|
| 0:00 | Hook question | Full-screen text + image |
| 0:20 | Why it matters | Presenter full frame |
| 0:50 | Concept | Animated infographic |
| 2:00 | Experiment / demo | Filmed or simulated (AI clips labelled) |
| 4:00 | Worked example | Step-by-step slides |
| 6:00 | Recap + quiz | Bullets, quiz card |
Checks: one objective per lesson; no more than ~10 s without a visual change; the lesson must work with sound off; target length 6–10 min.

## Milestones
| # | Milestone | Scope |
|---|---|---|
| L0 | Foundations | Repo skeleton, architecture decision record, licenses, VRM pipeline design |
| L1 | Studio MVP | Lesson template, on-screen column, checks, Remotion build, captions, chapters, quiz → **one 6-minute lesson end to end** |
| L2 | VRM presenter | TTS → visemes → lip-sync, blinking, gestures from script tags, rendered into the lesson |
| L3 | Classroom MVP | Sign-in, roles (student / teacher / parent / admin), profiles, courses, player with chapters, quizzes, progress, publishing from Studio |
| L4 | Gamification | XP, levels, streaks with freezes, badges (incl. humorous), course quests, spaced repetition of mistakes, opt-in class leaderboards |
| L5 | Messages & safety | Teacher↔student, class chat, questions at a timestamp, announcements; filtering, reporting, teacher moderation, age modes, parental access |
| L6 | Student VRM avatars | Import / builder, cosmetic rewards, display in profile and class |
| L7 | Schools | SCORM/xAPI export, teacher dashboard and class analytics |
| L8 | Expansion | More languages and regions, 3D classroom (VR later) |

## Principles
- No in-app purchases for children; rewards are cosmetic.
- Leaderboards are opt-in; default is progress against yourself.
- Face/voice cloning only with written consent.
- Every change is reviewed by a model from a different family than its author; child-safety work by two.

## Book → Course module

Author uploads a book; the platform drafts units, flashcards, lessons and tests; the author comments, adds examples and approves. See [BOOK-TO-COURSE.md](BOOK-TO-COURSE.md) (milestones BC-0…BC-7).

## Classroom — a full learning platform (priority now)

Sign-in and roles (student, teacher, parent, school admin), catalog and course pages, enrollment, student and teacher dashboards, lesson player with tests and progress, gamification (XP, levels, streaks with freezes, badges, quests, spaced repetition), course projects (assignment, submission, rubric, teacher and peer review, portfolio), then messages with child safety. Payments are a separate decision.

## Learning spaces

Students work inside the lesson, with an AI tutor that gives hints and asks questions rather than doing the work:
- **Writing** — screenwriting, dramaturgy, creative writing (Saitory story core, script checks, craft library);
- **Code** — editor, run, graded exercises;
- **3D** — scenes, posing and animating glTF/VRM, simple modeling, drawing;
- **AI and generation** — prompting, image/video/audio generation, model comparison, labels and ethics;
- **Game engines** — Godot in the browser; Unity and Unreal through an engine bridge.

## Course freshness module (monthly)

Every course gets a monthly update check: what changed in the tools, technologies and standards it teaches, which lessons and test answers are now outdated, what new tools are worth adding. The teacher gets a report with proposed edits (unit text, quiz answers, new lesson drafts), approves them, and only changed chapters are re-rendered. The course page shows "up to date as of <month>" and a changelog. Details: internal plan.
