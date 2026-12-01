# ADR — Company internships ("практика")

A company (or the platform on its behalf) runs a gamified internship: stages with
common and private tasks, prizes, messages, an AI curator, reviews, uploaded
results, and a final acceptance fight with a boss.

## Roles and who sees what

| Role | Can |
|---|---|
| Company (`sponsor`) or platform admin | create, edit (while draft), publish, close an internship; add curators |
| Curator (listed on the internship, or its owner / an admin) | see their interns by name, review submissions, add **private** tasks for one intern, accept the final result |
| Learner | see open internships they are eligible for (adults: 18 by year **and** month); join; see **common tasks + their own private tasks** of stages that have opened; submit; fight the defense boss |

A learner never receives the defense questions' keys (the boss runs on the server-graded
quiz sessions, `quiz.ts`, kind `internship_defense`) and never sees another learner's work.

## Flow

1. **Template.** Stages → tasks (common) with criteria and allowed submission kinds, a prize per stage,
   deadlines in days from the learner's start, defense questions and a pass mark, a reward card.
2. **Join.** Only eligible learners: adults (18+ by birth year), or — for a school internship — roster
   learners of that school at or above its minimum age. A roster learner has no birth date, so an
   "adults" internship is closed to them.
3. **Stages open one by one.** Stage N+1 opens when every *required* task the learner can see in
   stage N is accepted. Locked stages show title and prize, not tasks. A private task blocks only its owner.
4. **Submit.** Link (http/https only) or text, with a note. Every send is a new version. One version
   waits for review at a time; an accepted task is closed.
5. **Review.** The curator accepts, or asks for changes (a comment is required). Only the newest version
   can be reviewed. Criteria are ticked per submission.
6. **Defense boss.** Opens when every stage is done (and not during a 5-minute wait after a failed
   run). Score, speed and the pass mark are computed on the server. Passing moves the
   enrolment to `defense_passed`.
   - It is an exam on the company's own fixed questions, so nothing about right or wrong is shown until
     the end (otherwise one try teaches the key for the next).
   - One attempt at a time: starting a new fight closes an earlier one. That earlier fight counts as **lost**
     if anything was answered, so "peek, abandon, start clean" does not skip the wait. The same rule applies
     to the constellation test-out and the guardian, and these attempts are never pushed out of the session
     store by other activity.
   - A fight finished after the internship moved on (already passed or accepted, or a new required task
     appeared) does not count, so a late finish can neither undo "completed" nor award the result twice.
7. **Acceptance.** The curator accepts the result: the enrolment is `completed`, the learner gets a signed
   card (the existing card-trust signing), XP, and sees the company's prizes. The boss alone never
   completes an internship.

## Data

`internships`, `internship_enrollments`, `internship_submissions` (migration 0081) — JSON documents,
the same write-through pattern as mini-games. Quiz sessions stay in memory (see ADR-CARDS D14).

## Built since the first version

- **Screens**: catalogue, learner path (stages, tasks, send form, boss fight), curator page (review queue,
  personal tasks, accept), company builder. Checked end to end in a browser, including the boss win and acceptance.
- **Chat** (migration 0082): one thread per enrolment, intern ↔ the internship's curators. Adult internships only:
  a school internship (minors can join) has no chat until a minors policy exists. Not built on the school
  messaging store, which is tied to schools and parental consent. Rules: 1 000 characters, 40 messages per hour per
  person, closed once the internship is completed. Held until a platform admin decides: sexual or violent words
  (the author sees them marked "held", the other side does not). Links, phone numbers and contact words are normal
  between adults at work and are not filtered. Self-harm words are **delivered** and flagged for the admin, who
  should reach out — hiding them from the curator would help nobody. Either side can report a message. Admins see
  held, reported and self-harm-flagged messages and release or reject held ones. The chat refreshes by polling every
  15 s, only while the panel is open and the tab is visible.

- **Practice report** (migration 0083, `internship-reports.ts`): the intern picks a form (practice report, internship
  diary, short summary), fills the text sections, and sends it to the curator, who signs or returns it with a comment.
  - **Facts are not the intern's words.** Period, the task list with status, dates and links, and the defense result
    are copied from the real records at the moment of sending. Only the text sections and the hours (marked
    "self-reported") are written by the intern.
  - **When it can be sent:** every stage done (the same moment the boss opens) or later. It can be drafted earlier.
    Required text sections need 20+ characters. After sending the intern cannot edit; a returned report can be.
  - **Signature:** the curator's click makes the platform sign, with its Ed25519 key, a statement that contains
    the curator's id, the time and a SHA-256 fingerprint of the form, the text, the facts and the version. A change
    of one character afterwards fails the check (tested). The version rises on every resubmission.
  - **Public check** `/verify/internship-report/:id` (rate-limited with the other `/verify` routes): valid only if the
    signature verifies **and** the stored content still matches the fingerprint. It states company, internship,
    intern name, curator and date, and not the text of the report. The intern controls who gets the link.
  - **Print:** a print view of the signed document (browser print or "save as PDF") with the fingerprint, key id and
    the check link. Checked: the PDF holds the document only.
  - **Limits:** a signature proves the platform recorded this curator's confirmation of this content; it is not a
    qualified electronic signature and does not replace a university's or company's own forms if they require one.
    Forms are fixed in code; a company-specific form (or a stamp from the school) is a later step.

### File results (built)

A task opts in to `file` next to `link` / `text` (default stays link + text).

- Allowed by **content and extension together**: PDF, PNG, JPEG, WebP, zip (also docx/xlsx/pptx/odt/ods)
  and plain text (txt, md, csv, json). The first bytes must match the extension; HTML, SVG, scripts and
  executables are refused even when renamed. What the browser says the type is is ignored.
- One upload at a time per intern (`UPLOAD_IN_PROGRESS`), so parallel uploads cannot pass the checks together;
  a file stored for an upload that is then refused is deleted again (unless the same content was already stored).
- One file per submission (zip several), 10 MB (`INTERNSHIP_FILE_MAX_MB`), 100 MB per intern in total.
  Cheap checks (owner, stage open, task takes files, nothing waiting for review) run **before** the
  body is read, so a closed door never costs an upload. The body is streamed to disk under the cap.
- Stored by content hash in the same media store as lesson videos (local dir or S3 / Replit object
  storage). A new upload is a new submission version; old versions stay for the history.
- Download only through a short-lived signed link (2 h) that the intern or a curator/admin asks for
  (`GET /internship-files/:id/link`); the link is re-checked against the viewer's role when used. Served
  as an attachment with a fixed content type, `nosniff` and `Content-Security-Policy: sandbox`.
- **Not scanned for malware.** The review screen says so. A scanner (ClamAV or a vendor API) is the next step.

### AI curator (built)

A helper, not a judge. It never accepts or rejects; replies that sound like a verdict are discarded.

- **Without a model** it still works: rule answers from the task data (criteria, formats, dates, the
  curator's last comment) and in-app reminders (overdue, due within 2 days, changes requested, waiting
  for review, boss ready, report ready).
- **School learners** (roster accounts, possibly minors): the model is used only when the school's `ai_usage`
  consent exists — the same gate as the tutor and companions; their own tick alone is refused (`AI_CONSENT_REQUIRED`).
- **With a model** (`INTERN_AI_URL`, `INTERN_AI_MODEL`, `INTERN_AI_KEY`; `INTERN_AI_DISABLED=1` switches it
  off) — only when the intern ticked the consent box (`Enrollment.ai.consent`, can be withdrawn). The model gets the task
  text, criteria, stage, deadline, status, the curator's last comment and the question. Never names,
  e-mails, other interns, locked stages or file contents. Any failure falls back to the rules.
- Limits: question 500 chars, answer 1200, 20 questions per day per enrollment, 60 drafts per day per curator.
- The curator reads the intern's conversation with the assistant (stated next to the consent box) and
  can ask for a **draft review** (criteria hints + a suggested comment). Drafting with a model also needs the intern's consent;
  for a file only its name and type are sent. Nothing is saved or sent to the intern until the curator uses it.
- Prompt-injection stance: intern text is data in the prompt; the reply must be JSON, is length-limited,
  checked for verdict words and rendered as plain text.

## Not built yet (planned, in this order)

3. **Reminders by e-mail/push and overdue handling** (deadlines are shown, flagged and surfaced as in-app reminders; not enforced, nothing is sent outside the app).
4. **Malware scanning of uploaded files** (see "File results": curators open them as downloads).
5. **Company-specific report forms.**
6. **Minors**: school internships with guardian/school consent, no direct company chat.

## Risks

- A company talking to minors. Mitigation: adults-only default; school internships need the school as a
  named party and the curator list is controlled by it; chat only after the policy exists.
  Enforced: only a platform admin or that school's `school_admin` can create or edit an internship whose
  audience names a school (`SCHOOL_CONSENT_REQUIRED` otherwise), because its curators see the learners' names and work.
- File records come only from the upload route; the JSON submit refuses `kind: "file"`, and a download
  reads only a content-hash file name, never a path from the record.
- Personal tasks can be added only while the intern is still working (`active`), so a fixed result cannot be reopened.
- Private data of interns: a curator sees only their own internship's interns.
- Spam and abuse of free text: size limits, links restricted to http(s), review by a human before anything counts.
