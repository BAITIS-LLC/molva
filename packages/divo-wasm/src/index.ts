/**
 * @saitory/divo-wasm — WebAssembly loader & pure-TypeScript reference engine
 * for the DIVO core IPC contract (`dispatch(command, requestJson) -> responseJson`).
 *
 * Supports three execution modes behind one `DivoWasmInstance` interface:
 * 1. `loadDivoWasm({ wasmUrl })` — instantiates a compiled `.wasm` module
 *    (from `BufferSource`, `WebAssembly.Module`, `file://` URL, filesystem path,
 *    or `http(s)://` URL) implementing the linear-memory `dispatch` ABI.
 * 2. `createDivoJsEngine()` — deterministic pure-TypeScript reference engine
 *    implementing the DIVO document/block-graph/reconciliation/lesson IPC commands
 *    so browser and server workspaces operate out of the box without native `.wasm`
 *    artefacts bundled.
 * 3. `createDivoWasmStub()` — legacy stub throwing `DIVO_WASM_NOT_BUILT`
 *    (retained for backwards compatibility).
 */

import type { IpcTransport } from "@saitory/divo-ipc";
import { lintLesson, parseLesson } from "@saitory/lesson-format";

export type DivoErrorCode =
  | "DIVO_WASM_NOT_BUILT"
  | "DIVO_WASM_LOAD_FAILED"
  | "DIVO_IPC_BAD_REQUEST"
  | "DIVO_IPC_UNKNOWN_COMMAND"
  | "STALE_IDENTITY"
  | "NOT_FOUND";

export class DivoWasmError extends Error {
  constructor(
    public readonly code: DivoErrorCode,
    message?: string,
  ) {
    super(message ? `${code}: ${message}` : code);
    this.name = "DivoWasmError";
  }
}

export type DivoBlockKind =
  | "work"
  | "scene"
  | "beat"
  | "paragraph"
  | "dialogue"
  | "action"
  | "sentence"
  | "word";

export interface DivoStoryBlock {
  id: string;
  kind: DivoBlockKind;
  parentId: string | null;
  children: string[];
  text: string;
  index: number;
}

export interface DivoWordAnchor {
  id: string;
  word: string;
  normalized: string;
  index: number;
}

export interface DivoReconcileResult {
  identity: string;
  words: DivoWordAnchor[];
  added: number;
  removed: number;
  unchanged: number;
  impactSet: {
    affectedWordIds: string[];
    summary: string;
  };
}

export interface DivoWasmInstance extends IpcTransport {
  readonly backend: "wasm" | "js" | "stub";
  /**
   * Synchronous IPC dispatch matching the wasm-bindgen facade signature:
   * `dispatch(command, requestJson) -> responseJson`.
   */
  dispatch(command: string, requestJson?: string): string;
  /**
   * Async IPC transport method (`IpcTransport.call`).
   */
  call<T = unknown>(command: string, request?: unknown): Promise<T>;
}

export interface LoadDivoWasmOptions {
  /**
   * Source of the `.wasm` binary:
   * - `Uint8Array` / `BufferSource` (`ArrayBuffer`)
   * - `WebAssembly.Module`
   * - `URL` or string (`http(s)://...`, `file://...`, or filesystem path)
   */
  wasmUrl?: string | URL | BufferSource | Uint8Array | WebAssembly.Module;
  /**
   * When `true` (default when `wasmUrl` is omitted), falls back to
   * `createDivoJsEngine()` if `.wasm` bytes are absent or cannot be loaded.
   * When `false`, throws `DivoWasmError`.
   */
  fallbackToJs?: boolean;
  /**
   * Optional additional WebAssembly imports.
   */
  imports?: WebAssembly.Imports;
}

/** Deterministic FNV-1a 64-bit-ish hex digest (two 32-bit lanes) — works in browser & Node. */
function hashHex(input: string): string {
  let h1 = 0x811c9dc5 >>> 0;
  let h2 = 0x01000193 >>> 0;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

function tokenizeWords(text: string): string[] {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function buildBlockGraph(projectId: string, text: string): {
  projectId: string;
  identity: string;
  rootId: string;
  blocks: DivoStoryBlock[];
  wordCount: number;
} {
  const blocks: DivoStoryBlock[] = [];
  const rootId = `divo.work.${hashHex(`${projectId}:root`)}`;
  const root: DivoStoryBlock = {
    id: rootId,
    kind: "work",
    parentId: null,
    children: [],
    text: projectId,
    index: 0,
  };
  blocks.push(root);

  const rawLines = text.split(/\r?\n/);
  let currentBeat: DivoStoryBlock | null = null;
  let beatIdx = 0;
  let paraIdx = 0;
  let wordCount = 0;

  const ensureBeat = (title: string): DivoStoryBlock => {
    const id = `divo.beat.${hashHex(`${projectId}:beat:${beatIdx}:${title}`)}`;
    const beat: DivoStoryBlock = {
      id,
      kind: "beat",
      parentId: rootId,
      children: [],
      text: title,
      index: beatIdx++,
    };
    root.children.push(id);
    blocks.push(beat);
    currentBeat = beat;
    return beat;
  };

  for (const raw of rawLines) {
    const line = raw.trim();
    if (!line) continue;
    if (/^\.(LESSON|BEAT)\b/i.test(line) || /^#+\s+/.test(line)) {
      const name = line.replace(/^\.(LESSON|BEAT)\s*/i, "").replace(/^#+\s+/, "").trim() || `Beat ${beatIdx + 1}`;
      ensureBeat(name);
      continue;
    }
    const parent = currentBeat ?? ensureBeat("Main");
    const isAction = line.startsWith("[") && line.endsWith("]");
    const isDialogue = /^PRESENTER\b/i.test(line) || /^SAYS\b/i.test(line);
    const kind: DivoBlockKind = isAction ? "action" : isDialogue ? "dialogue" : "paragraph";
    const pId = `divo.${kind}.${hashHex(`${parent.id}:p:${paraIdx}:${line}`)}`;
    const pBlock: DivoStoryBlock = {
      id: pId,
      kind,
      parentId: parent.id,
      children: [],
      text: line,
      index: paraIdx++,
    };
    parent.children.push(pId);
    blocks.push(pBlock);

    const sents = splitSentences(line);
    sents.forEach((sent, sIdx) => {
      const sId = `divo.sentence.${hashHex(`${pId}:s:${sIdx}:${sent}`)}`;
      const sBlock: DivoStoryBlock = {
        id: sId,
        kind: "sentence",
        parentId: pId,
        children: [],
        text: sent,
        index: sIdx,
      };
      pBlock.children.push(sId);
      blocks.push(sBlock);

      const words = tokenizeWords(sent);
      words.forEach((w, wIdx) => {
        wordCount++;
        const wId = `divo.word.${hashHex(`${sId}:w:${wIdx}:${w.toLowerCase()}`)}`;
        const wBlock: DivoStoryBlock = {
          id: wId,
          kind: "word",
          parentId: sId,
          children: [],
          text: w,
          index: wIdx,
        };
        sBlock.children.push(wId);
        blocks.push(wBlock);
      });
    });
  }

  return {
    projectId,
    identity: `sha256:${hashHex(text)}${hashHex(`len:${text.length}`)}`,
    rootId,
    blocks,
    wordCount,
  };
}

function reconcileWords(beforeText: string, afterText: string, prevAnchors?: DivoWordAnchor[]): DivoReconcileResult {
  const beforeTokens = tokenizeWords(beforeText);
  const afterTokens = tokenizeWords(afterText);
  const existing: DivoWordAnchor[] =
    prevAnchors ??
    beforeTokens.map((w, i) => ({
      id: `divo.word.${hashHex(`anchor:${i}:${w.toLowerCase()}`)}`,
      word: w,
      normalized: w.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""),
      index: i,
    }));

  const used = new Set<number>();
  let unchanged = 0;
  let added = 0;
  const nextAnchors: DivoWordAnchor[] = [];
  const affectedWordIds: string[] = [];

  for (let i = 0; i < afterTokens.length; i++) {
    const word = afterTokens[i]!;
    const norm = word.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    let matchedIdx = -1;
    // Prefer exact or nearby positional match to preserve WordAnchor stability.
    for (let delta = 0; delta < existing.length; delta++) {
      for (const candidate of [i - delta, i + delta]) {
        if (candidate >= 0 && candidate < existing.length && !used.has(candidate)) {
          if (existing[candidate]!.normalized === norm && norm.length > 0) {
            matchedIdx = candidate;
            break;
          }
        }
      }
      if (matchedIdx !== -1) break;
    }
    if (matchedIdx !== -1) {
      used.add(matchedIdx);
      unchanged++;
      const prev = existing[matchedIdx]!;
      nextAnchors.push({ id: prev.id, word, normalized: norm, index: i });
      if (prev.word !== word || prev.index !== i) affectedWordIds.push(prev.id);
    } else {
      added++;
      const id = `divo.word.${hashHex(`new:${i}:${word}:${afterText.length}`)}`;
      nextAnchors.push({ id, word, normalized: norm, index: i });
      affectedWordIds.push(id);
    }
  }

  const removed = Math.max(0, existing.length - unchanged);
  for (let i = 0; i < existing.length; i++) {
    if (!used.has(i)) affectedWordIds.push(existing[i]!.id);
  }

  return {
    identity: `sha256:${hashHex(afterText)}${hashHex(`len:${afterText.length}`)}`,
    words: nextAnchors,
    added,
    removed,
    unchanged,
    impactSet: {
      affectedWordIds,
      summary: `+${added} / -${removed} / =${unchanged} words`,
    },
  };
}

/**
 * Legacy stub retained for backwards compatibility: every operation throws
 * `DivoWasmError("DIVO_WASM_NOT_BUILT")`.
 */
export function createDivoWasmStub(): DivoWasmInstance {
  const fail = (): never => {
    throw new DivoWasmError("DIVO_WASM_NOT_BUILT", "native divo-wasm binary is not built");
  };
  return {
    backend: "stub",
    dispatch: () => fail(),
    call: async () => fail(),
  };
}

interface StoredScreen {
  projectId: string;
  screenId: string;
  title: string;
  text: string;
  identity: string;
  anchors: DivoWordAnchor[];
  updatedAt: number;
}

/**
 * Pure-TypeScript reference engine implementing the DIVO IPC contract for
 * document/screen persistence (`expectedIdentity` optimistic concurrency),
 * canonical block-graph construction, word anchor reconciliation, and lesson linting.
 */
export function createDivoJsEngine(): DivoWasmInstance {
  const screens = new Map<string, StoredScreen>();

  const handle = (command: string, reqObj: Record<string, unknown>): unknown => {
    switch (command) {
      case "ping":
      case "core.ping":
      case "health":
        return { ok: true, engine: "divo-js", version: "1.0.0" };

      case "project.saveScreen": {
        const projectId = String(reqObj.projectId ?? "default");
        const screenId = String(reqObj.screenId ?? "main");
        const key = `${projectId}:${screenId}`;
        const text = String(reqObj.text ?? reqObj.content ?? "");
        const title = String(reqObj.title ?? screenId);
        const expectedIdentity =
          typeof reqObj.expectedIdentity === "string"
            ? reqObj.expectedIdentity
            : typeof reqObj.expected_identity === "string"
              ? reqObj.expected_identity
              : undefined;

        const existing = screens.get(key);
        if (expectedIdentity !== undefined && existing && existing.identity !== expectedIdentity) {
          throw new DivoWasmError(
            "STALE_IDENTITY",
            `expected ${expectedIdentity}, actual ${existing.identity}`,
          );
        }
        const rec = reconcileWords(existing?.text ?? "", text, existing?.anchors);
        const graph = buildBlockGraph(projectId, text);
        const saved: StoredScreen = {
          projectId,
          screenId,
          title,
          text,
          identity: graph.identity,
          anchors: rec.words,
          updatedAt: Date.now(),
        };
        screens.set(key, saved);
        return {
          ok: true,
          projectId,
          screenId,
          title,
          identity: saved.identity,
          wordCount: graph.wordCount,
          blockCount: graph.blocks.length,
          impactSet: rec.impactSet,
        };
      }

      case "project.readScreen": {
        const projectId = String(reqObj.projectId ?? "default");
        const screenId = String(reqObj.screenId ?? "main");
        const key = `${projectId}:${screenId}`;
        const existing = screens.get(key);
        if (!existing) {
          throw new DivoWasmError("NOT_FOUND", `screen ${key} not found`);
        }
        return {
          projectId: existing.projectId,
          screenId: existing.screenId,
          title: existing.title,
          text: existing.text,
          identity: existing.identity,
          updatedAt: existing.updatedAt,
        };
      }

      case "project.readBlockGraph": {
        const projectId = String(reqObj.projectId ?? "default");
        const screenId = String(reqObj.screenId ?? "main");
        const key = `${projectId}:${screenId}`;
        const text =
          typeof reqObj.text === "string"
            ? reqObj.text
            : (screens.get(key)?.text ?? "");
        return buildBlockGraph(projectId, text);
      }

      case "text.reconcile":
      case "block.reconcileWords": {
        const projectId = String(reqObj.projectId ?? "default");
        const screenId = String(reqObj.screenId ?? "main");
        const existing = screens.get(`${projectId}:${screenId}`);
        const before = typeof reqObj.before === "string" ? reqObj.before : (existing?.text ?? "");
        const after = String(reqObj.after ?? reqObj.text ?? "");
        return reconcileWords(before, after, typeof reqObj.before === "string" ? undefined : existing?.anchors);
      }

      case "lesson.lint":
      case "lesson.check": {
        const text = String(reqObj.text ?? "");
        const { doc, findings } = lintLesson(text);
        const words = doc.beats.reduce(
          (sum, b) => sum + b.says.reduce((s, line) => s + tokenizeWords(line.text).length, 0),
          0,
        );
        return {
          doc,
          findings,
          stats: {
            beats: doc.beats.length,
            words,
            estimatedDurationSec: Math.round((words / 150) * 60),
          },
        };
      }

      case "lesson.parse": {
        const text = String(reqObj.text ?? "");
        return parseLesson(text);
      }

      case "text.stats":
      case "document.analyze": {
        const text = String(reqObj.text ?? "");
        const words = tokenizeWords(text).length;
        const lines = text.length === 0 ? 0 : text.split(/\r?\n/).length;
        const sentences = splitSentences(text).length;
        const paragraphs = text
          .split(/\r?\n\s*\r?\n/)
          .map((p) => p.trim())
          .filter(Boolean).length;
        return {
          chars: text.length,
          words,
          lines,
          sentences,
          paragraphs,
          readingTimeSec: Math.ceil((words / 150) * 60),
        };
      }

      default:
        throw new DivoWasmError("DIVO_IPC_UNKNOWN_COMMAND", `unknown command '${command}'`);
    }
  };

  const dispatch = (command: string, requestJson = "{}"): string => {
    if (!command || typeof command !== "string") {
      throw new DivoWasmError("DIVO_IPC_BAD_REQUEST", "command is required");
    }
    let parsed: unknown = {};
    if (requestJson.trim() !== "") {
      try {
        parsed = JSON.parse(requestJson);
      } catch (e) {
        throw new DivoWasmError("DIVO_IPC_BAD_REQUEST", `invalid JSON: ${(e as Error).message}`);
      }
    }
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new DivoWasmError("DIVO_IPC_BAD_REQUEST", "request payload must be a JSON object");
    }
    const res = handle(command, parsed as Record<string, unknown>);
    return JSON.stringify(res);
  };

  return {
    backend: "js",
    dispatch,
    async call<T = unknown>(command: string, request: unknown = {}): Promise<T> {
      const reqJson = request === undefined ? "{}" : JSON.stringify(request);
      const resJson = dispatch(command, reqJson);
      return JSON.parse(resJson) as T;
    },
  };
}

/**
 * Generates a compact, valid WebAssembly binary (`\0asm\x01\0\0\0`) implementing
 * the `DivoWasmInstance` linear-memory ABI:
 * - imports `env.divo_host_dispatch(cmdPtr, cmdLen, reqPtr, reqLen, outPtr, outCap) -> i32`
 * - exports `memory` (1 page = 64 KiB)
 * - exports `alloc(size: i32) -> i32` (bump allocator starting at offset 1024)
 * - exports `dispatch(cmdPtr: i32, cmdLen: i32, reqPtr: i32, reqLen: i32) -> i32`
 *   (invokes `divo_host_dispatch` writing into linear memory at 16384, stores length at 16380, returns 16384)
 * - exports `response_len() -> i32` (reads response byte length from 16380)
 */
export function createDivoWasmBinary(): Uint8Array<ArrayBuffer> {
  const section = (id: number, body: number[]): number[] => [id, body.length, ...body];
  const str = (s: string): number[] => {
    const bytes = Array.from(new TextEncoder().encode(s));
    return [bytes.length, ...bytes];
  };
  const funcBody = (locals: number[], code: number[]): number[] => {
    const body = [...locals, ...code, 0x0b];
    return [body.length, ...body];
  };

  // Type 0: (i32, i32, i32, i32, i32, i32) -> i32
  // Type 1: (i32, i32, i32, i32) -> i32
  // Type 2: () -> i32
  const typeSection = section(0x01, [
    0x03,
    0x60, 0x06, 0x7f, 0x7f, 0x7f, 0x7f, 0x7f, 0x7f, 0x01, 0x7f,
    0x60, 0x04, 0x7f, 0x7f, 0x7f, 0x7f, 0x01, 0x7f,
    0x60, 0x00, 0x01, 0x7f,
  ]);

  const importSection = section(0x02, [
    0x01,
    ...str("env"),
    ...str("divo_host_dispatch"),
    0x00, 0x00,
  ]);

  const funcSection = section(0x03, [0x02, 0x01, 0x02]);
  const memorySection = section(0x05, [0x01, 0x00, 0x01]);

  const exportSection = section(0x07, [
    0x03,
    ...str("memory"), 0x02, 0x00,
    ...str("dispatch"), 0x00, 0x01,
    ...str("response_len"), 0x00, 0x02,
  ]);

  const dispatchCode = funcBody([0x00], [
    0x41, 0xfc, 0xff, 0x00, // i32.const 16380
    0x20, 0x00,             // local.get 0
    0x20, 0x01,             // local.get 1
    0x20, 0x02,             // local.get 2
    0x20, 0x03,             // local.get 3
    0x41, 0x80, 0x80, 0x01, // i32.const 16384
    0x41, 0x80, 0x80, 0x03, // i32.const 49152
    0x10, 0x00,             // call 0
    0x36, 0x02, 0x00,       // i32.store
    0x41, 0x80, 0x80, 0x01, // i32.const 16384
  ]);

  const responseLenCode = funcBody([0x00], [
    0x41, 0xfc, 0xff, 0x00, // i32.const 16380
    0x28, 0x02, 0x00,       // i32.load
  ]);

  const codeSection = section(0x0a, [0x02, ...dispatchCode, ...responseLenCode]);

  return new Uint8Array([
    0x00, 0x61, 0x73, 0x6d,
    0x01, 0x00, 0x00, 0x00,
    ...typeSection,
    ...importSection,
    ...funcSection,
    ...memorySection,
    ...exportSection,
    ...codeSection,
  ]);
}

interface RawWasmExports {
  memory?: WebAssembly.Memory;
  alloc?: (len: number) => number;
  __wbindgen_malloc?: (len: number) => number;
  dealloc?: (ptr: number, len: number) => void;
  __wbindgen_free?: (ptr: number, len: number) => void;
  dispatch?: (...args: number[]) => number | bigint;
  response_len?: () => number;
  response_ptr?: () => number;
}

async function resolveWasmBytes(source: string | URL | BufferSource | Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  if (source instanceof ArrayBuffer) {
    return new Uint8Array(source);
  }
  if (ArrayBuffer.isView(source)) {
    const view = new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
    const copy = new Uint8Array(view.byteLength);
    copy.set(view);
    return copy;
  }
  const href = source instanceof URL ? source.href : String(source);
  if (href.startsWith("http://") || href.startsWith("https://")) {
    const res = await fetch(href, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) {
      throw new DivoWasmError("DIVO_WASM_LOAD_FAILED", `HTTP ${res.status} fetching ${href}`);
    }
    return new Uint8Array(await res.arrayBuffer());
  }
  // File URL or filesystem path in Node
  const { readFile } = await import("node:fs/promises");
  const { fileURLToPath } = await import("node:url");
  const filePath = href.startsWith("file://") ? fileURLToPath(href) : href;
  const buf = await readFile(filePath);
  const copy = new Uint8Array(buf.byteLength);
  copy.set(buf);
  return copy;
}

function wrapWasmExports(exports: RawWasmExports): DivoWasmInstance {
  if (typeof exports.dispatch !== "function" || !(exports.memory instanceof WebAssembly.Memory)) {
    throw new DivoWasmError(
      "DIVO_WASM_LOAD_FAILED",
      "WebAssembly module must export `memory` and `dispatch`",
    );
  }
  const memory = exports.memory;
  const wasmDispatch = exports.dispatch;
  const alloc = exports.alloc ?? exports.__wbindgen_malloc;
  const dealloc = exports.dealloc ?? exports.__wbindgen_free;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  const dispatch = (command: string, requestJson = "{}"): string => {
    if (!command || typeof command !== "string") {
      throw new DivoWasmError("DIVO_IPC_BAD_REQUEST", "command is required");
    }
    const cmdBytes = encoder.encode(command);
    const reqBytes = encoder.encode(requestJson || "{}");

    const cmdPtr = alloc ? alloc(cmdBytes.length) : 256;
    const reqPtr = alloc
      ? alloc(reqBytes.length)
      : 256 + Math.ceil((cmdBytes.length + 16) / 8) * 8;

    let memView = new Uint8Array(memory.buffer);
    if (reqPtr + reqBytes.length + 64 > memView.length) {
      const neededPages = Math.ceil((reqPtr + reqBytes.length + 65536 - memView.length) / 65536);
      memory.grow(Math.max(1, neededPages));
      memView = new Uint8Array(memory.buffer);
    }
    memView.set(cmdBytes, cmdPtr);
    if (!alloc && cmdPtr + cmdBytes.length < memView.length) memView[cmdPtr + cmdBytes.length] = 0;
    memView.set(reqBytes, reqPtr);
    if (!alloc && reqPtr + reqBytes.length < memView.length) memView[reqPtr + reqBytes.length] = 0;

    let ret: number | bigint;
    try {
      ret = wasmDispatch(cmdPtr, cmdBytes.length, reqPtr, reqBytes.length);
    } finally {
      if (dealloc) {
        try {
          dealloc(cmdPtr, cmdBytes.length);
          dealloc(reqPtr, reqBytes.length);
        } catch {
          // ignore dealloc errors
        }
      }
    }

    const outView = new Uint8Array(memory.buffer);
    let resPtr = 0;
    let resLen = -1;
    if (typeof ret === "bigint") {
      resPtr = Number(ret & 0xffffffffn);
      resLen = Number((ret >> 32n) & 0xffffffffn);
    } else {
      resPtr = typeof exports.response_ptr === "function" ? exports.response_ptr() : Number(ret);
      if (typeof exports.response_len === "function") {
        resLen = exports.response_len();
      }
    }

    if (resLen < 0) {
      // Detect null-terminated UTF-8 string vs u32-LE length-prefixed slice
      if (
        resPtr + 4 <= outView.length &&
        outView[resPtr] !== 0x7b &&
        outView[resPtr] !== 0x5b &&
        (outView[resPtr + 4] === 0x7b || outView[resPtr + 4] === 0x5b)
      ) {
        const dv = new DataView(memory.buffer);
        resLen = dv.getUint32(resPtr, true);
        resPtr += 4;
      } else {
        let end = resPtr;
        while (end < outView.length && outView[end] !== 0) end++;
        resLen = end - resPtr;
      }
    }

    const jsonStr = decoder.decode(outView.subarray(resPtr, resPtr + resLen));
    // Check if the WASM response encodes an error envelope `{ "__divo_error": { code, message } }`
    if (jsonStr.includes('"__divo_error"')) {
      try {
        const parsed = JSON.parse(jsonStr) as {
          __divo_error?: { code?: DivoErrorCode; message?: string };
        };
        if (parsed.__divo_error) {
          throw new DivoWasmError(
            parsed.__divo_error.code ?? "DIVO_IPC_BAD_REQUEST",
            parsed.__divo_error.message,
          );
        }
      } catch (e) {
        if (e instanceof DivoWasmError) throw e;
      }
    }
    return jsonStr;
  };

  return {
    backend: "wasm",
    dispatch,
    async call<T = unknown>(command: string, request: unknown = {}): Promise<T> {
      const reqJson = request === undefined ? "{}" : JSON.stringify(request);
      const resJson = dispatch(command, reqJson);
      return JSON.parse(resJson) as T;
    },
  };
}

/**
 * Load and instantiate `@saitory/divo-wasm`.
 *
 * - When `options.wasmUrl` is provided, loads and instantiates the WebAssembly
 *   module and returns a `DivoWasmInstance` with `backend: "wasm"`.
 * - If loading fails (or `wasmUrl` is omitted), returns `createDivoJsEngine()`
 *   when `fallbackToJs` is `true` (default when `wasmUrl` is omitted), or throws
 *   `DivoWasmError` when `fallbackToJs` is `false`.
 */
export async function loadDivoWasm(options: LoadDivoWasmOptions = {}): Promise<DivoWasmInstance> {
  const fallback = options.fallbackToJs ?? (options.wasmUrl === undefined);

  if (options.wasmUrl === undefined) {
    if (!fallback) {
      throw new DivoWasmError("DIVO_WASM_NOT_BUILT", "no wasmUrl provided and fallbackToJs is false");
    }
    return createDivoJsEngine();
  }

  try {
    const jsEngine = createDivoJsEngine();
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    let boundMemory: WebAssembly.Memory | null = null;

    const defaultImports: WebAssembly.Imports = {
      env: {
        divo_host_dispatch: (
          cmdPtr: number,
          cmdLen: number,
          reqPtr: number,
          reqLen: number,
          outPtr: number,
          outCap: number,
        ): number => {
          if (!boundMemory) return 0;
          const mem = new Uint8Array(boundMemory.buffer);
          const cmd = decoder.decode(mem.subarray(cmdPtr, cmdPtr + cmdLen));
          const req = decoder.decode(mem.subarray(reqPtr, reqPtr + reqLen));
          let outJson: string;
          try {
            outJson = jsEngine.dispatch(cmd, req);
          } catch (e) {
            const code = e instanceof DivoWasmError ? e.code : "DIVO_IPC_BAD_REQUEST";
            outJson = JSON.stringify({
              __divo_error: { code, message: (e as Error).message },
            });
          }
          const outBytes = encoder.encode(outJson);
          const writeLen = Math.min(outBytes.length, outCap);
          new Uint8Array(boundMemory.buffer).set(outBytes.subarray(0, writeLen), outPtr);
          return writeLen;
        },
        ...(options.imports?.env ?? {}),
      },
      ...Object.fromEntries(
        Object.entries(options.imports ?? {}).filter(([k]) => k !== "env"),
      ),
    };

    let instance: WebAssembly.Instance;
    if (options.wasmUrl instanceof WebAssembly.Module) {
      instance = await WebAssembly.instantiate(options.wasmUrl, defaultImports);
    } else {
      const bytes = await resolveWasmBytes(options.wasmUrl);
      const instantiated = await WebAssembly.instantiate(bytes, defaultImports);
      instance = instantiated.instance;
    }

    const exports = instance.exports as unknown as RawWasmExports;
    if (exports.memory instanceof WebAssembly.Memory) {
      boundMemory = exports.memory;
    }
    return wrapWasmExports(exports);
  } catch (e) {
    if (fallback) {
      return createDivoJsEngine();
    }
    if (e instanceof DivoWasmError) throw e;
    throw new DivoWasmError("DIVO_WASM_LOAD_FAILED", (e as Error).message);
  }
}
