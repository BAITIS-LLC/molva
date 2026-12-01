/**
 * Test helper: play a server-graded quiz session through the HTTP API.
 * The test peeks into the server's session store to know the right option
 * (as shuffled for this session) — exactly what a real client can NOT do.
 */
import { vi } from "vitest";
import type { QuizStore } from "../src/quiz";

export type Call = (method: string, path: string, body?: unknown) => Promise<{ status: number; body: any }>;

/** rightCount: how many questions (from the start) to answer correctly; default all. */
export async function playQuiz(call: Call, quizzes: QuizStore, start: { kind: string; ref: string; courseId?: string; squadId?: string }, rightCount = Infinity) {
  const s = await call("POST", "/quiz/start", start);
  if (s.status !== 201) return { start: s, finish: null as null | { status: number; body: any }, answers: [] as any[] };
  const id = s.body.sessionId as string;
  const sess = quizzes.get(id)!;
  const answers: any[] = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.now());
  try {
    let i = 0;
    for (const q of s.body.questions as { id: string; options: string[] }[]) {
      vi.setSystemTime(Date.now() + 1500); // a human reading the question
      const item = (sess.items as any[]).find((x) => x.id === q.id);
      const right = item.perm.indexOf(item.correctIndex);
      const index = i++ < rightCount ? right : (right + 1) % q.options.length;
      answers.push((await call("POST", `/quiz/${id}/answer`, { questionId: q.id, index })).body);
    }
    vi.setSystemTime(Date.now() + 500);
    const finish = await call("POST", `/quiz/${id}/finish`, start.squadId ? { squadId: start.squadId } : {});
    return { start: s, finish, answers };
  } finally {
    vi.useRealTimers();
  }
}
