# Avatar & TTS provider research (LESSON-5)

**Date:** 2026-10-20 · **Author:** devin-d · **Status:** report only — no integration performed.

Scope: providers for the lesson presenter's voice (TTS) and face (avatar).
Evaluation axes from the lane queue: **access from RF**, **routability via KIE**
(the team's model gateway), **price**, **commercial rights**, **consent requirements**.
Baseline per PLAN.md: our primary path is a synthetic **VRM presenter** rendered on
our own servers — cloud avatar APIs are an option, not the foundation.

## TL;DR recommendation

| Role | Primary pick | Why |
|---|---|---|
| TTS (baseline) | **Silero v5 `cis_base` (MIT)** or **Piper** — self-hosted | $0 marginal cost, runs on our servers (any region incl. RF), MIT/commercial-safe checkpoints exist, no consent needed for built-in voices, phoneme timing can drive visemes |
| TTS (premium cloud) | **OpenAI `gpt-4o-mini-tts`** via KIE | OpenAI-compatible endpoint → trivially routable through KIE; ~$0.6/1M text tokens + $12/1M audio tokens |
| Cloud avatar (option) | **D-ID API** (~$0.69–0.78/min) or **HeyGen API** ($0.0167–0.0667/s) | Best API maturity; per-minute pricing suitable for on-demand generation |
| Presenter (default) | **VRM + own lipsync** (Rhubarb/phoneme→viseme map) | No per-minute cost, no likeness consent (synthetic character), full control in Remotion |

Hard constraints discovered:

- **ElevenLabs explicitly blocks Russia** (sanctions list) — cannot serve RF users; account risk if proxied. Same class of restriction applies to OpenAI (RF not in supported countries) and, by policy, most US/UK avatar platforms (HeyGen, Synthesia). Relaying RF traffic through KIE technically masks the client IP but the service ToS still forbids providing the service into RF — flagged as a legal grey zone, **not recommended**.
- RF-resident services (**Yandex SpeechKit**, **Sber SaluteSpeech**) are the only cloud options with clean RF access and RUB billing — viable for the RF deployment region.
- Open-weight caution: code license ≠ weights license. Silero's CIS **base** models are MIT, the rest are CC-BY-NC. Always check the specific checkpoint.

## TTS providers

| Provider | RF access | Via KIE | Price (public) | Commercial rights | Consent needed |
|---|---|---|---|---|---|
| **Silero v5 `cis_base`** (self-hosted) | ✅ local | n/a | $0 | ✅ MIT (base CIS models only; others CC-BY-NC) | Built-in voices — none; custom voice → written voice-actor consent |
| **Piper** (self-hosted) | ✅ local | n/a | $0 | ⚠️ code GPL-3.0; per-voice model licenses vary — audit each checkpoint | Same as above |
| **Coqui XTTS** (self-hosted) | ✅ local | n/a | $0 | ⚠️ MPL-2.0 code; XTTS weights under Coqui Public Model License — non-commercial, needs commercial license | Voice cloning → documented consent |
| **OpenAI `gpt-4o-mini-tts`** | ❌ RF not in supported countries (account suspension risk) | ✅ OpenAI-compatible API — easiest KIE route | $0.6/1M text tok in + $12/1M audio tok out (~$0.5–1 per lesson min) | ✅ Output usable commercially; must disclose AI voice to end users | Built-in voices only — no cloning offered |
| **ElevenLabs** | ❌ **explicit RF block** (sanctions) | ⚠️ proprietary API, proxying violates geo terms | $6–990/mo; ~1 char = 1 credit (≈$0.10–0.30/1k chars) | ✅ from Starter tier | Attested consent for any voice/image likeness (Creative Terms §2) |
| **Azure AI Speech** | ❌ RU billing/access restricted | ⚠️ Azure REST — proxyable but same ToS issue | ~$16/1M chars neural | ✅ | Custom Neural Voice: recorded consent statement required |
| **Yandex SpeechKit** | ✅ RU provider | ⚠️ proprietary API (could get a KIE route) | per 1M chars (API v1) / per request (v3), billed RUB | ✅ | Brand Voice (custom) → consent of the speaker |
| **Sber SaluteSpeech** | ✅ RU provider | ⚠️ proprietary API | sync ≤4k chars, async ≤1M chars; WAV16/PCM16/OPUS; RUB tariffs | ✅ | Same — speaker consent for custom voices |

## Avatar providers (talking-head video APIs)

| Provider | RF access | API / per-minute price | Commercial rights | Consent |
|---|---|---|---|---|
| **D-ID** | ⚠️ US company — sanctions policy applies, treat as blocked for RF | API-first; ~$0.69–0.78/min (Launch/Scale); WebRTC streaming <200 ms | ✅ Pro+ plans | Rights to source photo/footage required |
| **HeyGen** | ⚠️ same — US sanctions compliance | API per-second: $0.0167/s Avatar III twin, $0.05/s Avatar IV, $0.0667/s Avatar V → **$1.0–4.0/min** | ✅ paid plans | Video consent recording for custom/personal avatars |
| **Synthesia** | ⚠️ UK sanctions regime | ~$0.80–2.90/min effective (Starter $18–29 incl. 10 min) | ✅ paid plans | Verified consent (recorded statement) for personal avatars |
| **Colossyan / Hour One / Tavus / Argil / Captions / Vidnoz** | ⚠️ same class | $1.3–2.5/min typical entry | ✅ paid plans | Same consent pattern |
| **VRM presenter (own pipeline)** | ✅ anywhere | $0 marginal — GPU render minutes only | ✅ fully ours | Synthetic character → none; real-person likeness scan → written consent (152-FZ treats face/voice biometrics as a special category) |

## Consent & compliance notes

- **Synthetic presenters (our VRM models) carry zero likeness-consent burden** — the strongest legal position. Human-face avatars cloned from real teachers trigger written-consent requirements everywhere (and in RF, voice/face are biometric personal data under 152-FZ — written consent + Roskomnadzor notification).
- Every cloud provider demands the customer warrants they hold consent/releases for any real person's voice or likeness submitted as input (ElevenLabs Creative Terms §2; Azure CVV recorded statement; HeyGen/Synthesia verified consent flow).
- OpenAI requires disclosing to end users that the voice is AI-generated.
- Open-weight trap: ship only checkpoints whose **model** license (not just repo license) is commercial-safe — Silero `cis_base` MIT is clean; CC-BY-NC siblings and XTTS are not without a license.

## KIE integration notes

KIE currently routes chat/LLM traffic (OpenAI-compatible). To route audio/avatar
generation it needs endpoint-type extensions per provider. Feasibility ranking:

1. **OpenAI audio/speech** — already OpenAI-compatible; a passthrough route is enough (but RF-blocked upstream).
2. **D-ID / HeyGen REST** — proxyable; needs per-provider auth + async job polling in the gateway.
3. **Yandex/Sber** — gRPC+REST mix; only worth a KIE route if we centralize credentials there.
4. **Self-hosted TTS (Silero/Piper)** — does not need KIE at all; deploy beside the renderer.

## Proposed decision input

- **L2 (VRM presenter)** stays the default: Silero/Piper TTS → phoneme timings →
  viseme timeline → three-vrm lipsync. Cheap, RF-safe, no consent debt.
- Offer **Yandex SpeechKit** as the RF-region premium voice (better RU prosody),
  **OpenAI TTS via KIE** for non-RF regions.
- Cloud talking-head avatars (D-ID/HeyGen) = optional "live presenter" tier for
  non-RF customers only; the consent flow for real-person avatars must be built
  into Studio before enabling them.

## Sources

- ElevenLabs pricing & geo-restrictions: elevenlabs.io/pricing, help.elevenlabs.io (country restrictions)
- ElevenLabs consent: ElevenCreative Terms §2 "Consents and Records" (09.10.2026)
- OpenAI TTS: developers.openai.com gpt-4o-mini-tts model card + supported-countries help page
- Avatar pricing normalization: kompozy.io 2026 comparison, videomake.ai Synthesia-vs-D-ID (10.2026), heygen.com API pricing blog (10.2026)
- Yandex SpeechKit tariffs: github.com/yandex-cloud/docs `_pricing/speechkit/rub-tts.md`
- SaluteSpeech: developers.sber.ru/docs/ru/salutespeech (tariff + synthesis guides)
- Piper: github.com/OHF-Voice/piper1-gpl (GPL-3.0); Silero: github.com/snakers4/silero-models (MIT base / CC-BY-NC); Coqui: github.com/coqui-ai/TTS (MPL-2.0)
- RF biometric consent: 152-FZ §11 (special-category personal data)
