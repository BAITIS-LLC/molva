/**
 * S-3: append-only progress journal on the PC (ADR-S D3).
 * Events merge by union — dedupe by id; offline PC clocks never decide.
 * muse #81 🟠: the journal must survive app restarts — `load`/`save` are
 * wired to localStorage in main.ts; every loaded event starts as PENDING
 * (the server dedupes by id, so re-pushing is harmless).
 */
export interface JournalEvent { id: string; studentId: string; courseId: string; lessonId: string; kind: string; at: number }

export function makeJournal(load?: () => JournalEvent[], save?: (all: JournalEvent[], pendingIds: string[]) => void) {
  const byId = new Map<string, JournalEvent>((load?.() ?? []).map((e) => [e.id, e]));
  const unsent = new Set<string>(byId.keys()); // everything loaded is pending — an ephemeral journal loses offline work
  const persist = () => save?.([...byId.values()], [...unsent]);
  return {
    record(e: JournalEvent) {
      if (byId.has(e.id)) return false; // union merge — same id = same event
      byId.set(e.id, e); unsent.add(e.id); persist();
      return true;
    },
    pending(): JournalEvent[] { return [...unsent].map((id) => byId.get(id)!).filter(Boolean); },
    markSent(ids: string[]) { ids.forEach((id) => unsent.delete(id)); persist(); },
    size() { return byId.size; },
  };
}

/** localStorage-backed persistence for the packaged app (muse #81 🟠). */
export const localJournal = () => {
  const KEY = "saitory.journal.v1";
  const load = (): JournalEvent[] => {
    try { return JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "[]") as JournalEvent[]; } catch { return []; }
  };
  const save = (all: JournalEvent[]) => { try { globalThis.localStorage?.setItem(KEY, JSON.stringify(all)); } catch { /* full/readonly — keep in memory */ } };
  return { load, save };
};
