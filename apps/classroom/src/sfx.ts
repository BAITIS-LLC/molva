/**
 * Procedural Web Audio API sound effects (SFX) for the Classroom Player & Game layer.
 * Zero external audio assets required; gracefully no-ops in SSR/headless environments
 * where `AudioContext` is absent, and persists mute preference in `localStorage`.
 */

export type SfxKind = "correct" | "wrong" | "combo" | "critical" | "loot" | "victory";

export const SFX_MUTE_KEY = "molva:sfxMuted";

let memoryMuted = false;
let sharedCtx: AudioContext | null = null;

export function isSfxMuted(): boolean {
  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem(SFX_MUTE_KEY);
      if (raw !== null) return raw === "1" || raw === "true";
    }
  } catch {
    // ignore storage access errors in restricted iframes / SSR
  }
  return memoryMuted;
}

export function setSfxMuted(muted: boolean): boolean {
  memoryMuted = Boolean(muted);
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(SFX_MUTE_KEY, memoryMuted ? "1" : "0");
    }
  } catch {
    // ignore storage access errors
  }
  return memoryMuted;
}

export function toggleSfxMute(): boolean {
  return setSfxMuted(!isSfxMuted());
}

/** Reset cached AudioContext (used by unit tests). */
export function resetSfxContextForTest(): void {
  sharedCtx = null;
}

function getAudioContext(): AudioContext | null {
  if (sharedCtx) return sharedCtx;
  const G = globalThis as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  const Ctor = G.AudioContext ?? G.webkitAudioContext;
  if (!Ctor) return null;
  try {
    sharedCtx = new Ctor();
    return sharedCtx;
  } catch {
    return null;
  }
}

interface ToneStep {
  freq: number;
  startSec: number;
  durationSec: number;
  type?: OscillatorType;
  gain?: number;
}

function scheduleTones(ctx: AudioContext, steps: ToneStep[]): void {
  const now = Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0;
  for (const s of steps) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = s.type ?? "triangle";
    const t0 = now + s.startSec;
    const t1 = t0 + s.durationSec;
    const peak = s.gain ?? 0.14;
    if (osc.frequency?.setValueAtTime) {
      osc.frequency.setValueAtTime(s.freq, t0);
    } else if (osc.frequency) {
      osc.frequency.value = s.freq;
    }
    if (gain.gain?.setValueAtTime) {
      gain.gain.setValueAtTime(0.001, t0);
    }
    if (gain.gain?.linearRampToValueAtTime) {
      gain.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.015, s.durationSec * 0.25));
    }
    if (gain.gain?.exponentialRampToValueAtTime) {
      gain.gain.exponentialRampToValueAtTime(0.0008, t1);
    }
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t1);
  }
}

export function playSfx(kind: SfxKind, opts?: { combo?: number }): boolean {
  if (isSfxMuted()) return false;
  const ctx = getAudioContext();
  if (!ctx) return false;
  try {
    if (typeof ctx.resume === "function" && ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    switch (kind) {
      case "correct":
        scheduleTones(ctx, [
          { freq: 523.25, startSec: 0, durationSec: 0.09, type: "triangle", gain: 0.14 },
          { freq: 659.25, startSec: 0.07, durationSec: 0.14, type: "triangle", gain: 0.16 },
        ]);
        break;
      case "wrong":
        scheduleTones(ctx, [
          { freq: 220, startSec: 0, durationSec: 0.11, type: "sawtooth", gain: 0.08 },
          { freq: 164.81, startSec: 0.09, durationSec: 0.16, type: "sawtooth", gain: 0.07 },
        ]);
        break;
      case "combo": {
        const c = Math.max(1, Math.min(opts?.combo ?? 2, 6));
        const scale = 1 + (c - 1) * 0.07;
        scheduleTones(ctx, [
          { freq: 523.25 * scale, startSec: 0, durationSec: 0.08, type: "triangle", gain: 0.14 },
          { freq: 659.25 * scale, startSec: 0.06, durationSec: 0.08, type: "triangle", gain: 0.15 },
          { freq: 783.99 * scale, startSec: 0.12, durationSec: 0.16, type: "sine", gain: 0.18 },
        ]);
        break;
      }
      case "critical":
        scheduleTones(ctx, [
          { freq: 261.63, startSec: 0, durationSec: 0.22, type: "sawtooth", gain: 0.11 },
          { freq: 392.0, startSec: 0.02, durationSec: 0.22, type: "triangle", gain: 0.13 },
          { freq: 783.99, startSec: 0.05, durationSec: 0.26, type: "sine", gain: 0.16 },
        ]);
        break;
      case "loot":
        scheduleTones(ctx, [
          { freq: 587.33, startSec: 0, durationSec: 0.08, type: "sine", gain: 0.13 },
          { freq: 783.99, startSec: 0.07, durationSec: 0.08, type: "sine", gain: 0.14 },
          { freq: 987.77, startSec: 0.14, durationSec: 0.1, type: "sine", gain: 0.15 },
          { freq: 1174.66, startSec: 0.22, durationSec: 0.22, type: "triangle", gain: 0.17 },
        ]);
        break;
      case "victory":
        scheduleTones(ctx, [
          { freq: 523.25, startSec: 0, durationSec: 0.11, type: "triangle", gain: 0.15 },
          { freq: 659.25, startSec: 0.1, durationSec: 0.11, type: "triangle", gain: 0.15 },
          { freq: 783.99, startSec: 0.2, durationSec: 0.14, type: "triangle", gain: 0.16 },
          { freq: 1046.5, startSec: 0.32, durationSec: 0.34, type: "sine", gain: 0.19 },
        ]);
        break;
    }
    return true;
  } catch {
    return false;
  }
}
