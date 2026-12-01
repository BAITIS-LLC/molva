# @saitory/lesson-package

Signed lesson package — the only thing Studio publishes to Classroom:
video, chapters, quiz, metadata, provenance (incl. "AI illustration" labels).

Classroom verifies the signature and never edits the package.

## LESSON-6 scope (current)

- `buildScormZip(input, mp4)` — SCORM 1.2 zip: `imsmanifest.xml` (single SCO),
  `index.html` player (video + chapter nav + quiz UI, LMS API discovery with
  preview fallback; reports `lesson_status`/`score.raw`/`session_time`),
  `video.mp4`, `package.json` data dump.
- xAPI builders — `lessonStatements(actor, input, answers)` emits
  `attempted → answered(per quiz) → completed → passed` Tin Can statements;
  pass threshold 70%.
- `npm run package` — packages the latest render (`out/lesson-manifest.json`
  + `out/smoke.mp4`) into `out/lesson-scorm.zip` + `out/lesson-xapi.json`.
- Deterministic output: the bundled zip writer uses STORE entries with fixed
  timestamps, so the same lesson bytes → identical archive.
