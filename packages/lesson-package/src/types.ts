/** Narrow package input — mirrors the render manifest's public surface. */
export interface ChapterMark {
  frame: number;
  title: string;
}

import type { MomentMechanic } from "./moments";

export interface QuizOption {
  id: string;
  text: string;
}

export interface QuizData {
  question: string;
  options: QuizOption[];
  correct: string;
  explanation: string;
  mechanic?: MomentMechanic;
}

export interface PackageInput {
  title: string;
  /** BCP-47 or a short code from the script (`Lang: ru`). Defaults to en-US. */
  lang?: string | undefined;
  objective?: string | undefined;
  fps: number;
  width: number;
  height: number;
  durationFrames: number;
  chapters: ChapterMark[];
  /** Quiz items referenced by screen directives, keyed by name. */
  quizzes: Record<string, QuizData>;
  /** Ordered quiz names as they appear in the lesson (presentation order). */
  quizOrder: string[];
}

export interface PackageFile {
  name: string;
  data: Uint8Array;
}
