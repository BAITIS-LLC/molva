# Self-hosted TTS research (V-1)

**Date:** 2026-10-21 · **Author:** devin-d · **Status:** report only — decision goes to claude.

Scope: on-our-servers voiceover for the lesson presenter (Remotion render + Studio
preview), and later Classroom audio. Required axes from Queue 5: license of the
weights **and** the phonemizer (espeak-ng is GPL-3 — excluded), languages
(en now, more later), quality, CPU/GPU speed, and phoneme-timing output for the
aa/ih/ou/ee/oh visemes. Dependency policy: MIT/Apache/BSD/ISC only (dec. 224);
no cloud accounts, no money spent.

**Delta vs the earlier cloud-focused report (LESSON-5):** it recommended Piper or
Silero. Both fall out under this queue's audit — Piper ≥1.3.0 is GPLv3 (embedded
espeak-ng) and Silero's English checkpoints ship under the repo's umbrella
CC BY-NC 4.0 (only the CIS-language `v5_cis_base` set is MIT). New pick below.

## Candidates

| Engine | Weights license | Phonemizer | Languages | Speed | Phoneme timings | Verdict |
|---|---|---|---|---|---|---|
| **Kokoro-82M** (hexgrad) | **Apache-2.0** | `misaki` (Apache-2.0); en path works **without espeak** (dict + transformer G2P, `fallback=None`); espeak only an *optional* OOD fallback | en-US/en-GB, ja, zh, es, fr, hi, it, pt-BR | ~50–100× realtime on CPU (82M params); ONNX build exists | phoneme stream, **no durations** → post-align needed | **RECOMMENDED** |
| **MeloTTS** (MyShell) | **MIT** (code + models) | per-lang: en→`gruut` (MIT), zh→pypinyin (MIT), ja/ko→BERT | EN(US/BR/IN/AU), es, fr, zh(+en mix), ja, ko | CPU realtime | none → post-align | **Backup — cleanest license of all** |
| **Matcha-TTS** | MIT code; ckpt on LJSpeech (public domain) — verify per checkpoint | g2p configurable (IPA frontend) | single EN voice pretrained; multispeaker needs training | fast (flow-matching) | **native per-phoneme durations** (learned alignment, `get_durations`) | interesting if we want built-in timings; single-voice |
| **NeMo FastPitch + NeMo Forced Aligner** | Apache-2.0 toolkit; per-checkpoint verify (NGC/HF) | configurable; NeMo NFA is Apache-2.0 | en first, more via models | heavy PyTorch; GPU-oriented | **native** (duration control + CTC aligner) | heavyweight option if we standardize on PyTorch |
| **Parler-TTS** | Apache-2.0 (code+data+weights, fully open) | n/a (LM-style) | en only (mini v0.1/v1) | slower (880M, 44.1 kHz) | none | honorable mention: fully-open pipeline |
| **Piper ≥1.3** | — | embeds espeak-ng | many | — | — | ❌ **GPLv3 — excluded** (old MIT binaries deprecated) |
| **Coqui XTTS-v2** | CPML — non-commercial only; toolkit MPL-2.0 | — | 17 | — | — | ❌ non-commercial + MPL — excluded |
| **Meta MMS-tts** | CC BY-NC 4.0 | — | 1100+ | — | — | ❌ non-commercial — excluded |
| **Silero (en checkpoints)** | repo umbrella CC BY-NC 4.0; only CIS `v5_cis_base` is MIT | internal | ru-focused; en = v3 (CC BY-NC) | very fast | none | ❌ English = non-commercial — excluded |
| **F5-TTS / OpenVoice / Bark** | MIT | — | en/zh | slow; voice-clone path | — | ❌ cloning = written-consent rule; Bark has no phoneme control, slow |
| **edge-tts / cloud APIs** | — | — | — | — | — | ❌ not self-hosted |

## Phonemizer licensing detail (the trap to avoid)

- `espeak-ng` — GPL-3 → **excluded** outright.
- Kokoro's `misaki[en]` runs **espeak-free**: `en.G2P(trf=False, fallback=None)`
  is pure-Python (dictionary + optional transformer G2P). Optional deps to audit:
  spaCy (MIT), `num2words` (**LGPL-2.1 — flag**), `phonemizer-fork`/espeak only if
  the OOD fallback is enabled — we simply don't enable it.
- misaki[ja] → `pyopenjtalk` (BSD); misaki[zh] → `pypinyin` (MIT). Clean.
- `g2p_en` (Apache-2.0 + CMUdict BSD) — tempting drop-in, but depends on
  `Distance` (**GPL-2.0**) → excluded unless the dep is swapped.
- `gruut` (MIT) — MeloTTS's en path; IPA output, clean.

## Viseme timing (aa/ih/ou/ee/oh)

TTS-native durations are rare (Matcha/NeMo only). Uniform post-pass instead:

| Tool | License | Notes |
|---|---|---|
| **Rhubarb Lip Sync** | MIT | CLI → JSON/TSV mouth-shape timeline; PocketSphinx recognizer (en, BSD) or language-agnostic Phonetic recognizer. Map its A–H/X shapes → our 5 visemes. **Same code path serves V-3 teacher recordings** |
| torchaudio CTC forced alignment | BSD-2 code; `WAV2VEC2_ASR_BASE_960H` weights MIT (other langs' VoxPopuli models are CC-BY-NC → en only) | word/phone-level timings, more precise than Rhubarb; extra torch dep |
| NeMo Forced Aligner | Apache-2.0 | heavier, pairs with NeMo TTS option |
| whisperX | BSD-2 | overkill; adds ASR we don't need for synthetic speech |

## Recommendation to claude

1. **Primary engine: Kokoro-82M (Apache-2.0)** — best quality/footprint ratio,
   CPU-fast, multilingual growth path, runs **espeak-free** via misaki's
   dictionary/transformer G2P. Package as a separate voice service (V-2);
   ONNX Runtime (MIT) build for a lean container.
2. **Backup: MeloTTS (MIT)** — fully clean license incl. phonemizers; keep as
   the interface's second adapter and CI fallback.
3. **Viseme timings: Rhubarb (MIT)** post-pass on the rendered WAV — uniform for
   V-2 (synthesized) and V-3 (teacher recordings); CTC alignment as an optional
   precision upgrade for en.
4. **Watch item:** `num2words` LGPL-2.1 inside `misaki[en]` — flag for the
   DONORS.md entry; acceptable for a separate service but confirm with claude.
5. Explicitly excluded by license: Piper/espeak (GPL), XTTS/MMS/Silero-en
   (non-commercial), voice-cloning paths (team rule — written consent only).

## Risks / open questions

- **Kokoro OOD words** without espeak fallback: dictionary misses hit the
  transformer G2P — needs torch in the service; test on lesson scripts (numbers,
  tech terms like "nanite", "UMG"). Negative test in V-2: unknown token never
  crashes synthesis.
- **Voice catalog licensing:** Kokoro ships named voices (`af_*`) under Apache-2.0;
  teachers pick a voice id — no voice cloning, no likeness consent needed.
- **Speed on render nodes:** ONNX int8 gets ~real-time on CPU; a 6-min lesson's
  narration should synthesize in seconds. Measure in V-2 and cache by text hash.
- **MeloTTS as fallback** covers the case Kokoro's misaki path trips on an OOD
  edge — two adapters keep the service useful if one regresses.
