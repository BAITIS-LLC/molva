export type { SpeechRequest, SpeechResult, TimedShape, VoiceProvider } from "./types";
export { SAMPLE_RATE, wavBytes, readWavDuration, mixdown, inspectWav, BadWavError, type WavInfo } from "./wav";
export { RHUBARB_SHAPES, type RhubarbShape, parseRhubarbJson, parseRhubarbTsv, rhubarbAnalyze, RhubarbError } from "./rhubarb";
export {
  syntheticProvider,
  cliProvider,
  httpTtsProvider,
  computeVisemeCues,
  providerFromEnv,
  type HttpTtsOptions,
} from "./provider";
export { speechKey, cachedSynthesize } from "./cache";
export { createVoiceServer } from "./service";
export { voiceHealth, synthesizeViaService } from "./client";
export { speakBeats, ingestRecordings, type BeatSpeech, type SpeakOptions, type RecordOptions } from "./speech";
