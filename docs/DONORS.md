# Donor map — open-source building blocks

Status: draft for ADR-L1 (milestone L0). Checked 2026-10-19. Every dependency still needs a license check at the pinned version before it lands.

## Clean-room rules (binding)

- **Use as dependency or copy with attribution:** MIT, BSD, Apache-2.0 only.
- **Do not read the code** of GPL, LGPL, AGPL or MPL projects. Their public specs and docs may be read; their source may not.
- Third-party commercial products: no code, no decompiling; file formats only.
- No children's data is sent to third-party cloud APIs. Moderation, speech and rendering run in the browser or on our servers in the user's region.

## Green — use

| Area | Donor | License | Use for |
|---|---|---|---|
| Avatar | pixiv/three-vrm | MIT | VRM 1.0 loading, expressions, blendshapes |
| Mocap (V-9) | google-ai-edge/mediapipe — @mediapipe/tasks-vision (FaceLandmarker, PoseLandmarker) + .task models | Apache-2.0 | Teacher → avatar: local in-browser face blendshapes + pose landmarks; models bundled with Studio for offline, no external calls. Solver is own code (packages/presenter3d/src/mocap.ts), no kalidokit code used |
| Lip-sync | DanielSWolf/rhubarb-lip-sync | MIT (deps BSD/Boost) | Audio → mouth shapes, for teacher-recorded voice. Map its A–H shapes to VRM `aa/ih/ou/ee/oh` (own ~100-line mapper) |
| Speech-to-text | ggml-org/whisper.cpp | MIT | Captions, transcript, chapter hints; on our servers (or in-browser WASM build) |
| Spaced repetition | open-spaced-repetition/ts-fsrs (+ @open-spaced-repetition/srs-kit, BSD-3-Clause) | MIT | Scheduler for repeating mistakes. Pinned 6.0.0 (needs Node 24). Upgrade check 5.4.2 → 6.0.0: same default parameters (21 weights, retention 0.9); 20,000 simulated learners / 155,836 reviews with early, on-time and late reviews gave identical due dates except at the 100-year interval cap, where 5.4.2 scheduled 36,501 days (above its own 36,500 maximum) and 6.0.0 clamps correctly; stability identical; cards stored in the 5.x JSON shape (with `elapsed_days`) continue unchanged (test/fsrs-upgrade.test.ts). |
| Explainer animation | motion-canvas/motion-canvas, ManimCommunity/manim | MIT | Ideas and scene patterns for animated infographics |
| Interactive video model | h5p/h5p-interactive-video, tunapanda/h5p-standalone | MIT | Architecture idea: video + interactions + chapters + quizzes |
| Learning content model | oppia/oppia | Apache-2.0 | Answer classification, skill mastery, learner/teacher roles |
| xAPI | RusticiSoftware/TinCanJS, adlnet/xAPIWrapper | Apache-2.0 | xAPI statements (lesson completed, quiz answered) |
| LRS | yetanalytics/lrsql, adlnet/ADL_LRS | Apache-2.0 | Learning Record Store on SQL (fits PostgreSQL) |
| Script syntax | nyousefi/Fountain | MIT | Grammar ideas for the two-column script |
| Whiteboard | excalidraw/excalidraw | MIT | Teacher sketches and whiteboard inserts |
| Badges | 1EdTech Open Badges spec | spec | Portable badge format |
| Code editor | microsoft/monaco-editor | MIT | SP-2 code space editor (pinned 0.55.1) |
| 3D scenes | mrdoob/three.js | MIT | SP-3 3D space (pinned 0.186.1) |
| Whiteboard editor | excalidraw/excalidraw npm pkg | MIT | SP-3 space whiteboard (pinned 0.18.1) |

### Fonts shipped in the bundle

| Font | Source | License | Use for |
|---|---|---|---|
| Baloo 2, Mukta | Google Fonts | SIL OFL 1.1 | Herojān display and text (Latin, Devanagari) |
| Golos Text | Paratype, via `@fontsource/golos-text` 5.3.0 | SIL OFL 1.1 | МОЛВА build: display and text (Cyrillic, Latin); weights 400, 600, 800, 900 |

### Voice (V-1 research — engine decision pending, see docs/research/2026-10-21-tts-self-hosted.md)

| Area | Donor | License | Use for |
|---|---|---|---|
| TTS (primary candidate) | hexgrad/kokoro (Kokoro-82M) | Apache-2.0 (code + weights) | Presenter voice; phoneme timing via durations |
| TTS (backup candidate) | MycroftAI/mimic-3 → MeloTTS | MIT | Fallback engine; clean dep chain (gruut MIT) |
| Viseme timings | DanielSWolf/rhubarb-lip-sync | MIT (PocketSphinx BSD) | Audio → mouth shapes for V-2/V-3; own mapper A–H → aa/ih/ou/ee/oh |
| ⚠ num2words (inside misaki[en]) | savoirfairelinux/num2words | LGPL-2.1 | Transitive dep of Kokoro's phonemizer — flag for decision; avoid or isolate |

Excluded by license: Piper ≥1.3 (GPLv3, embedded espeak), eSpeak-NG (GPL), XTTS (CPML), Silero-en (CC-BY-NC), g2p_en (dep `Distance` GPL-2), MMS voices (CC-BY-NC).

## Yellow — check terms first (decision by the owner)

| Donor | Issue |
|---|---|
| remotion-dev/remotion | Source-available, not OSI. Free for individuals, non-profits and for-profit companies with up to 3 employees; otherwise a paid Company License. Re-check before launch. |
| tldraw/tldraw | Custom license; production use needs a license key. Excalidraw (MIT) covers the same need. |
| Llama Guard (Meta) | Llama Community License, not OSI. Acceptable to self-host on our servers; check terms. |

## Red — do not use (do not read the code)

| Donor | Why |
|---|---|
| rhasspy/piper | Relicensed to GPL-3.0 in 2025 (now Open Home Foundation). Need another self-hosted TTS: candidates to check — Kokoro (Apache-2.0) and others; verify their phonemizer is not GPL (espeak-ng is GPL). |
| coqui-ai/TTS | MPL-2.0; XTTS model weights under a non-commercial license. |
| Canvas LMS, Open edX | AGPL |
| Moodle, H5P PHP/Node libraries, Learning Locker | GPL-3.0 |
| BigBlueButton | LGPL |
| Ready Player Me animation library | Ready Player Me (acquired by Netflix) shut down public services on 2026-01-31. |
| Perspective API (Google Jigsaw) | Being sunset; no new requests after Feb 2026, service ends 2026-12-31. Also a cloud API — not for children's messages. |
| OpenAI Moderation and other cloud moderation APIs | Children's messages must not leave our region. Local classifier instead. |

## Build ourselves (no donor)

1. Two-column script editor with pacing checks — the core of Studio.
2. Rhubarb/TTS phonemes → VRM visemes mapper.
3. Signed lesson package: Studio publishes, Classroom only reads.
4. Learning objectives tracked through the lesson.
5. Child safety: parental controls, age modes, teacher moderation, report flow.
6. Gamification rules without dark patterns: streak freezes, opt-in leaderboards, earned cosmetics only.
7. SCORM packager (later, L7); xAPI first.

## First spikes

1. L1: Remotion render of one 6-minute lesson + whisper.cpp captions.
2. L2: three-vrm + self-hosted TTS + viseme mapper on a VRoid sample model.
3. L4: ts-fsrs scheduler for mistakes.
| PC app (S-3) | Tauri 2, ed25519-dalek, sha2, rand, base64, hex (Cargo deps) | Apache-2.0/MIT, BSD-3 (ed25519-dalek), MIT/Apache (others) | Student PC shell, device keypair, manifest signature verify, local store |
| Tutor embeddings (S-4b pilot candidate) | intfloat/multilingual-e5-small | Apache-2.0 | Optional local embedding model via TUTOR_MODEL_PATH sidecar — ngram embedder is the shipped default |
| Card art (S-7 pilot candidate) | ai-forever/Kandinsky-2.2 | Apache-2.0 | Optional local card-art model via CARD_ART_MODEL_PATH sidecar — procedural SVG ships as default |
| QR encode/decode (IN-3) | qrcode (node) | MIT | Teacher-side QR image rendering for printed quest cards |

- **Noto Sans Devanagari / Tamil / Bengali** (Google Fonts, SIL OFL 1.1) — Indic-script interface fonts for hi/ta/bn/mr locales (IN-9). System-installed or self-hosted; no CDN at runtime (offline classrooms).
- **Vosk** (Apache-2.0) — candidate on-device / class-server speech recognizer for IN-11 «Голосовой ввод»: installed via `VOICE_MODEL_PATH` model slot; audio never leaves the box (IN-11).
