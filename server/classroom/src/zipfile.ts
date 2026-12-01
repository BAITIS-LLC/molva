/**
 * The smallest ZIP reader and writer the ludogram lab needs, on node:zlib only.
 * Reading trusts nothing: the central directory is bounds-checked, only "stored" and
 * "deflate" are accepted, and every entry inflates under a byte cap, so a zip bomb
 * stops at the cap instead of filling memory.
 */
import fs from "node:fs";
import zlib from "node:zlib";

export interface ZipEntry { name: string; method: number; compressed: number; size: number; offset: number; dir: boolean }

const EOCD = 0x06054b50, CEN = 0x02014b50, LOC = 0x04034b50;

/** Where the archive's bytes are: in memory, or in a file read piece by piece (game builds are large). */
export interface ZipSource { size: number; read(pos: number, len: number): Buffer }
const sourceOf = (b: Buffer | ZipSource): ZipSource =>
  Buffer.isBuffer(b) ? { size: b.length, read: (p, l) => b.subarray(Math.max(0, p), Math.max(0, Math.min(b.length, p + l))) } : b;
/** A source over an open file; the caller closes the descriptor. */
export function fileSource(fd: number): ZipSource {
  const size = fs.fstatSync(fd).size;
  return { size, read(pos, len) {
    const n = Math.max(0, Math.min(len, size - pos));
    const out = Buffer.alloc(n);
    let got = 0;
    while (got < n) { const r = fs.readSync(fd, out, got, n - got, pos + got); if (r <= 0) break; got += r; }
    return out.subarray(0, got);
  } };
}

/** Entries from the central directory, or an error code if the archive is not readable. */
export function readZipEntries(input: Buffer | ZipSource): ZipEntry[] | { error: "NOT_A_ZIP" | "ZIP64" | "ENCRYPTED" } {
  const src = sourceOf(input);
  if (src.size < 22) return { error: "NOT_A_ZIP" };
  const tailStart = Math.max(0, src.size - 22 - 0xffff), tail = src.read(tailStart, src.size - tailStart);
  let at = -1;
  for (let i = tail.length - 22; i >= 0; i--) if (tail.readUInt32LE(i) === EOCD) { at = i; break; }
  if (at < 0) return { error: "NOT_A_ZIP" };
  const count = tail.readUInt16LE(at + 10), cdSize = tail.readUInt32LE(at + 12), cdOff = tail.readUInt32LE(at + 16);
  if (count === 0xffff || cdOff === 0xffffffff) return { error: "ZIP64" };
  if (cdOff + cdSize > src.size) return { error: "NOT_A_ZIP" };
  const buf = src.read(cdOff, cdSize);
  const out: ZipEntry[] = [];
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== CEN) return { error: "NOT_A_ZIP" };
    const flags = buf.readUInt16LE(p + 8), method = buf.readUInt16LE(p + 10);
    const compressed = buf.readUInt32LE(p + 20), size = buf.readUInt32LE(p + 24);
    const nLen = buf.readUInt16LE(p + 28), xLen = buf.readUInt16LE(p + 30), cLen = buf.readUInt16LE(p + 32);
    const offset = buf.readUInt32LE(p + 42);
    if (flags & 1) return { error: "ENCRYPTED" };
    if (p + 46 + nLen > buf.length) return { error: "NOT_A_ZIP" };
    // names are UTF-8 when bit 11 is set; otherwise treat them as latin1 (old archivers)
    const name = buf.toString(flags & 0x800 ? "utf8" : "latin1", p + 46, p + 46 + nLen).replace(/\\/g, "/");
    out.push({ name, method, compressed, size, offset, dir: name.endsWith("/") });
    p += 46 + nLen + xLen + cLen;
  }
  return out;
}

/** One entry's bytes, inflated under `cap`; null if the entry is damaged, too big or uses another method. */
export function readZipEntry(input: Buffer | ZipSource, e: ZipEntry, cap: number): Buffer | null {
  const src = sourceOf(input);
  if (e.size > cap || e.offset + 30 > src.size) return null;
  const head = src.read(e.offset, 30);
  if (head.length < 30 || head.readUInt32LE(0) !== LOC) return null;
  const start = e.offset + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
  if (start + e.compressed > src.size || e.compressed > cap * 2 + 1024) return null;
  const raw = src.read(start, e.compressed);
  try {
    if (e.method === 0) return raw.length <= cap ? Buffer.from(raw) : null;
    if (e.method === 8) return zlib.inflateRawSync(raw, { maxOutputLength: cap });
  } catch { return null; }
  return null;
}

/** A ZIP of stored (uncompressed) files: small packages, no dependency. */
export function writeZip(files: { name: string; data: Buffer }[], at = new Date()): Buffer {
  const dosTime = (at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1);
  const dosDate = ((at.getFullYear() - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate();
  const locals: Buffer[] = [], centrals: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, "utf8"), crc = zlib.crc32(f.data) >>> 0;
    const loc = Buffer.alloc(30);
    loc.writeUInt32LE(LOC, 0); loc.writeUInt16LE(20, 4); loc.writeUInt16LE(0x800, 6); loc.writeUInt16LE(0, 8);
    loc.writeUInt16LE(dosTime, 10); loc.writeUInt16LE(dosDate, 12); loc.writeUInt32LE(crc, 14);
    loc.writeUInt32LE(f.data.length, 18); loc.writeUInt32LE(f.data.length, 22); loc.writeUInt16LE(name.length, 26); loc.writeUInt16LE(0, 28);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(CEN, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x800, 8); cen.writeUInt16LE(0, 10);
    cen.writeUInt16LE(dosTime, 12); cen.writeUInt16LE(dosDate, 14); cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(f.data.length, 20); cen.writeUInt32LE(f.data.length, 24); cen.writeUInt16LE(name.length, 28);
    cen.writeUInt32LE(offset, 42);
    locals.push(loc, name, f.data); centrals.push(cen, name);
    offset += 30 + name.length + f.data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(EOCD, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}
