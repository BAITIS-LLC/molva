/**
 * Voice service types — V-2.
 *
 * Boundary: providers emit RAW mouth-shape names (Rhubarb's Preston-Blair
 * alphabet X/A..H). Mapping to the render manifest's reduced viseme set
 * (A/I/U/E/O/M/X) happens in @saitory/render — voice stays renderer-agnostic.
 */

/** One timed mouth shape, seconds relative to clip start. */
export interface TimedShape {
  t: number;
  dur: number;
  /** Rhubarb shape: X (idle) or A..H. Providers may also emit a literal
   *  extended name for other alphabets — render maps unknown → X. */
  shape: string;
}

export interface SpeechRequest {
  text: string;
  /** Engine-specific voice id (e.g. Kokoro `af_heart`). */
  voice?: string;
  /** BCP-47-ish language tag the engine understands (default en). */
  lang?: string;
  /** Provider override; default = service default. */
  engine?: string;
}

export interface SpeechResult {
  /** Stable cache key (sha256 of engine|voice|lang|text). */
  key: string;
  wavPath: string;
  durationSec: number;
  shapes: TimedShape[];
  engine: string;
}

/** A TTS backend. Implementations must be deterministic per (text,voice,lang). */
export interface VoiceProvider {
  readonly name: string;
  /**
   * Write a WAV file to `opts.outWav` and report its duration + a timing
   * track when the engine supplies one (cli providers may shell out to
   * Rhubarb; the synthetic provider derives it from the text).
   */
  synthesize(
    text: string,
    opts: { voice?: string; lang?: string; outWav: string },
  ): Promise<{ durationSec: number; shapes: TimedShape[] }>;
}
