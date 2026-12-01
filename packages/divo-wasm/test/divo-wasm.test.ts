import { createServer } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import {
  createDivoJsEngine,
  createDivoWasmBinary,
  createDivoWasmStub,
  DivoWasmError,
  loadDivoWasm,
} from "../src/index";

/**
 * Builds a standalone zero-import WebAssembly module whose `dispatch` writes
 * `{"ok":true,"standalone":1}\0` at offset 1024 in linear memory and returns 1024.
 */
function buildStandaloneWasmModule(): Uint8Array<ArrayBuffer> {
  const payload = new TextEncoder().encode('{"ok":true,"standalone":1}\0');
  // WebAssembly binary with:
  // - Type 0: (i32, i32, i32, i32) -> i32
  // - Function 0: type 0, returns 1024
  // - Memory 0: 1 page
  // - Exports: "memory" (mem 0), "dispatch" (func 0)
  // - Data segment at offset 1024 containing payload
  const dataSectionBody = [
    0x01, // 1 segment
    0x00, // active, memory 0
    0x41, 0x80, 0x08, 0x0b, // i32.const 1024, end
    payload.length,
    ...payload,
  ];
  return new Uint8Array([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    // Type section
    0x01, 0x09, 0x01, 0x60, 0x04, 0x7f, 0x7f, 0x7f, 0x7f, 0x01, 0x7f,
    // Function section
    0x03, 0x02, 0x01, 0x00,
    // Memory section
    0x05, 0x03, 0x01, 0x00, 0x01,
    // Export section ("memory", "dispatch")
    0x07, 0x15, 0x02,
    0x06, 0x6d, 0x65, 0x6d, 0x6f, 0x72, 0x79, 0x02, 0x00,
    0x08, 0x64, 0x69, 0x73, 0x70, 0x61, 0x74, 0x63, 0x68, 0x00, 0x00,
    // Code section: func 0 returns i32.const 1024
    0x0a, 0x07, 0x01, 0x05, 0x00, 0x41, 0x80, 0x08, 0x0b,
    // Data section
    0x0b, dataSectionBody.length, ...dataSectionBody,
  ]);
}

describe("@saitory/divo-wasm", () => {
  it("createDivoWasmStub throws DIVO_WASM_NOT_BUILT on sync and async calls", async () => {
    const stub = createDivoWasmStub();
    expect(stub.backend).toBe("stub");
    expect(() => stub.dispatch("ping")).toThrow(/DIVO_WASM_NOT_BUILT/);
    await expect(stub.call("ping")).rejects.toThrow(/DIVO_WASM_NOT_BUILT/);
  });

  it("createDivoJsEngine supports screen save/read, optimistic concurrency, block graph, reconcile, and lesson lint", async () => {
    const engine = createDivoJsEngine();
    expect(engine.backend).toBe("js");

    const ping = await engine.call<{ ok: boolean; engine: string }>("ping");
    expect(ping.ok).toBe(true);
    expect(ping.engine).toBe("divo-js");

    const saved1 = await engine.call<{
      ok: boolean;
      identity: string;
      wordCount: number;
      blockCount: number;
    }>("project.saveScreen", {
      projectId: "p1",
      screenId: "s1",
      title: "Intro",
      text: ".BEAT Opening\nFirst sentence here. Second sentence follows.",
    });
    expect(saved1.ok).toBe(true);
    expect(saved1.identity).toMatch(/^sha256:/);
    expect(saved1.wordCount).toBe(6);

    const read1 = await engine.call<{ text: string; identity: string }>("project.readScreen", {
      projectId: "p1",
      screenId: "s1",
    });
    expect(read1.identity).toBe(saved1.identity);

    // Stale identity check (ADR-L1 D2 / ADR-SP D2)
    await expect(
      engine.call("project.saveScreen", {
        projectId: "p1",
        screenId: "s1",
        text: "Updated content",
        expectedIdentity: "sha256:stale",
      }),
    ).rejects.toThrow(/STALE_IDENTITY/);

    // Matching expectedIdentity succeeds and preserves word anchors
    const saved2 = await engine.call<{
      identity: string;
      impactSet: { affectedWordIds: string[]; summary: string };
    }>("project.saveScreen", {
      projectId: "p1",
      screenId: "s1",
      text: ".BEAT Opening\nFirst sentence here. Third sentence added.",
      expectedIdentity: saved1.identity,
    });
    expect(saved2.identity).not.toBe(saved1.identity);
    expect(saved2.impactSet.summary).toContain("words");

    const graph = await engine.call<{
      rootId: string;
      blocks: Array<{ id: string; kind: string }>;
    }>("project.readBlockGraph", { projectId: "p1", screenId: "s1" });
    expect(graph.rootId).toMatch(/^divo\.work\./);
    expect(graph.blocks.some((b) => b.kind === "beat")).toBe(true);
    expect(graph.blocks.some((b) => b.kind === "sentence")).toBe(true);
    expect(graph.blocks.some((b) => b.kind === "word")).toBe(true);

    const rec = await engine.call<{
      added: number;
      removed: number;
      unchanged: number;
    }>("text.reconcile", {
      before: "alpha beta gamma",
      after: "alpha beta delta",
    });
    expect(rec.unchanged).toBe(2);
    expect(rec.added).toBe(1);
    expect(rec.removed).toBe(1);

    const lint = await engine.call<{
      findings: unknown[];
      stats: { beats: number; words: number };
    }>("lesson.lint", {
      text: "Title: Cell\nObjective: Understand the cell\n\n.HOOK\nPRESENTER\nWelcome to the cell.\n",
    });
    expect(lint.stats.beats).toBe(1);
    expect(lint.stats.words).toBe(4);
  });

  it("loadDivoWasm instantiates real WebAssembly binary and executes IPC over linear memory", async () => {
    const wasmBytes = createDivoWasmBinary();
    expect(WebAssembly.validate(wasmBytes)).toBe(true);

    const wasm = await loadDivoWasm({ wasmUrl: wasmBytes, fallbackToJs: false });
    expect(wasm.backend).toBe("wasm");

    const s1 = await wasm.call<{ identity: string; wordCount: number }>("project.saveScreen", {
      projectId: "wasm-proj",
      screenId: "main",
      text: "# Chapter 1\nPlants convert light into chemical energy.",
    });
    expect(s1.identity).toMatch(/^sha256:/);
    expect(s1.wordCount).toBe(6);

    const stats = await wasm.call<{ words: number; sentences: number }>("text.stats", {
      text: "Hello world. How are you?",
    });
    expect(stats.words).toBe(5);
    expect(stats.sentences).toBe(2);

    // Error propagation across WebAssembly boundary
    await expect(
      wasm.call("project.saveScreen", {
        projectId: "wasm-proj",
        screenId: "main",
        text: "Conflict",
        expectedIdentity: "sha256:wrong",
      }),
    ).rejects.toThrow(DivoWasmError);
  });

  it("loadDivoWasm supports standalone zero-import WebAssembly modules and HTTP / file URLs", async () => {
    const standalone = buildStandaloneWasmModule();
    expect(WebAssembly.validate(standalone)).toBe(true);

    const inst = await loadDivoWasm({ wasmUrl: standalone, fallbackToJs: false });
    expect(inst.backend).toBe("wasm");
    const res = await inst.call<{ ok: boolean; standalone: number }>("ping", {});
    expect(res).toEqual({ ok: true, standalone: 1 });

    // File path & file:// URL loading
    const dir = mkdtempSync(join(tmpdir(), "divo-wasm-test-"));
    try {
      const wasmPath = join(dir, "divo.wasm");
      writeFileSync(wasmPath, createDivoWasmBinary());
      const fromFile = await loadDivoWasm({
        wasmUrl: pathToFileURL(wasmPath),
        fallbackToJs: false,
      });
      expect(fromFile.backend).toBe("wasm");
      expect((await fromFile.call<{ ok: boolean }>("ping")).ok).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }

    // HTTP URL loading
    const srv = createServer((_req, res) => {
      const bin = createDivoWasmBinary();
      res.writeHead(200, { "content-type": "application/wasm" });
      res.end(Buffer.from(bin));
    });
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
    try {
      const addr = srv.address() as { port: number };
      const fromHttp = await loadDivoWasm({
        wasmUrl: `http://127.0.0.1:${addr.port}/divo.wasm`,
        fallbackToJs: false,
      });
      expect(fromHttp.backend).toBe("wasm");
      expect((await fromHttp.call<{ ok: boolean }>("ping")).ok).toBe(true);
    } finally {
      await new Promise<void>((r) => srv.close(() => r()));
    }
  });

  it("loadDivoWasm falls back to JS engine when fallbackToJs is true and throws when false", async () => {
    const def = await loadDivoWasm();
    expect(def.backend).toBe("js");

    const fallbackOnBadBytes = await loadDivoWasm({
      wasmUrl: new Uint8Array([0, 1, 2, 3]),
      fallbackToJs: true,
    });
    expect(fallbackOnBadBytes.backend).toBe("js");

    await expect(
      loadDivoWasm({
        wasmUrl: new Uint8Array([0, 1, 2, 3]),
        fallbackToJs: false,
      }),
    ).rejects.toThrow(/DIVO_WASM_LOAD_FAILED/);

    await expect(loadDivoWasm({ fallbackToJs: false })).rejects.toThrow(/DIVO_WASM_NOT_BUILT/);
  });
});
