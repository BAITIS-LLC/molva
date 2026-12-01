/**
 * Minimal deterministic ZIP writer (STORE method, no compression).
 * SCORM packages are mostly already-compressed media; STORED entries keep the
 * writer dependency-free and bit-for-bit reproducible (fixed DOS timestamps).
 */

// 2026-05-01. ((2026-1980)<<9)|(5<<5)|1. Day 0 (the old 0x2d00) is not a date.
const DOS_DATE = 0x5ca1;
const DOS_TIME = 0x0000;

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export interface ZipEntry {
  name: string; // forward-slash path inside the archive
  data: Uint8Array;
}

function u16(v: number): number[] {
  return [v & 0xff, (v >>> 8) & 0xff];
}
function u32(v: number): number[] {
  return [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
}

const enc = new TextEncoder();

/** DOS date stored in every entry of a package we write. */
export function dosDateOf(zip: Uint8Array): { year: number; month: number; day: number } {
  const date = zip[12]! | (zip[13]! << 8);
  return { year: ((date >> 9) & 0x7f) + 1980, month: (date >> 5) & 0x0f, day: date & 0x1f };
}

export function zipBytes(entries: ZipEntry[]): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const e of entries) {
    const name = enc.encode(e.name);
    const crc = crc32(e.data);
    const local = new Uint8Array([
      ...u32(0x04034b50), // local file header signature
      ...u16(20), // version needed
      ...u16(0x0800), // UTF-8 flag
      ...u16(0), // method: STORE
      ...u16(DOS_TIME),
      ...u16(DOS_DATE),
      ...u32(crc),
      ...u32(e.data.length),
      ...u32(e.data.length),
      ...u16(name.length),
      ...u16(0), // extra len
    ]);
    parts.push(local, name, e.data);

    central.push(
      new Uint8Array([
        ...u32(0x02014b50), // central dir signature
        ...u16(20), // version made by
        ...u16(20), // version needed
        ...u16(0x0800),
        ...u16(0),
        ...u16(DOS_TIME),
        ...u16(DOS_DATE),
        ...u32(crc),
        ...u32(e.data.length),
        ...u32(e.data.length),
        ...u16(name.length),
        ...u16(0), // extra
        ...u16(0), // comment
        ...u16(0), // disk
        ...u16(0), // internal attrs
        ...u32(0), // external attrs
        ...u32(offset),
      ]),
      name,
    );
    offset += local.length + name.length + e.data.length;
  }

  const centralBytes = central.reduce((n, b) => n + b.length, 0);
  const eocd = new Uint8Array([
    ...u32(0x06054b50),
    ...u16(0),
    ...u16(0),
    ...u16(entries.length),
    ...u16(entries.length),
    ...u32(centralBytes),
    ...u32(offset),
    ...u16(0),
  ]);

  const out = new Uint8Array(offset + centralBytes + eocd.length);
  let p = 0;
  for (const b of [...parts, ...central, eocd]) {
    out.set(b, p);
    p += b.length;
  }
  return out;
}
