/**
 * V-9d: MediaRecorder writes WebM without a Duration (live stream style), so
 * browsers show «∞» and seek poorly. This patches the Segment › Info element:
 * sets Duration if present, otherwise inserts it (float64, in TimecodeScale
 * units). Own minimal EBML walker — no dependency.
 */
const ID_EBML = 0x1a45dfa3, ID_SEGMENT = 0x18538067, ID_INFO = 0x1549a966, ID_DURATION = 0x4489, ID_TIMECODESCALE = 0x2ad7b1;

function readVint(b: Uint8Array, p: number, keepMarker: boolean): { value: number; len: number; unknown: boolean } {
  const first = b[p]!;
  let len = 1;
  while (len <= 8 && !(first & (0x80 >> (len - 1)))) len++;
  if (len > 8) throw new Error("EBML_BAD_VINT");
  let value = keepMarker ? first : first & (0xff >> len);
  let allOnes = (first & (0xff >> len)) === (0xff >> len);
  for (let i = 1; i < len; i++) { value = value * 256 + b[p + i]!; if (b[p + i] !== 0xff) allOnes = false; }
  return { value, len, unknown: !keepMarker && allOnes };
}
const vint8 = (n: number): Uint8Array => { // 8-byte size vint (0x01 marker)
  const o = new Uint8Array(8); o[0] = 0x01;
  for (let i = 7; i >= 1; i--) { o[i] = n % 256; n = Math.floor(n / 256); }
  return o;
};
function readUint(b: Uint8Array, p: number, n: number): number { let v = 0; for (let i = 0; i < n; i++) v = v * 256 + b[p + i]!; return v; }

/** Returns a new buffer with Segment›Info›Duration = durationMs (or the input unchanged if not WebM). */
/** VP9, then VP8. Chrome stores canvas alpha in these WebM codecs. */
export const ALPHA_WEBM_MIMES = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"] as const;

export function pickAlphaWebmMime(supported: (mime: string) => boolean): string {
  return ALPHA_WEBM_MIMES.find((mime) => supported(mime)) ?? "video/webm";
}

/** Frame times from 0 through durationSec, one step per frame. The last frame is the requested end. */
export function exportFrameTimes(durationSec: number, fps: number): number[] {
  const step = 1 / fps;
  const out: number[] = [];
  for (let t = 0; t <= durationSec + 1e-9; t += step) out.push(Math.min(durationSec, Number(t.toFixed(6))));
  if (out.length === 0 || (out[out.length - 1] ?? 0) < durationSec) out.push(durationSec);
  return out;
}

export function fixWebmDuration(buf: Uint8Array, durationMs: number): Uint8Array {
  try { return patch(buf, durationMs); } catch { return buf; } // malformed / not WebM → leave the file as recorded
}
function patch(buf: Uint8Array, durationMs: number): Uint8Array {
  if (buf.length < 16) return buf;
  let p = 0;
  const el = (at: number) => {
    const id = readVint(buf, at, true); const size = readVint(buf, at + id.len, false);
    return { id: id.value, head: id.len + size.len, size: size.value, unknown: size.unknown, sizeLen: size.len };
  };
  const ebml = el(p); if (ebml.id !== ID_EBML) return buf;
  p += ebml.head + ebml.size;
  const seg = el(p); if (seg.id !== ID_SEGMENT) return buf;
  const segStart = p, segData = p + seg.head;
  const segEnd = seg.unknown ? buf.length : segData + seg.size;
  for (let q = segData; q < segEnd;) {
    const e = el(q);
    if (e.id === ID_INFO) {
      const cStart = q + e.head, cEnd = cStart + e.size;
      let scale = 1_000_000;
      for (let r = cStart; r < cEnd;) { const c = el(r); if (c.id === ID_TIMECODESCALE) scale = readUint(buf, r + c.head, c.size); r += c.head + c.size; }
      const units = (durationMs * 1_000_000) / scale;
      for (let r = cStart; r < cEnd;) { // existing Duration: overwrite in place
        const c = el(r);
        if (c.id === ID_DURATION && (c.size === 8 || c.size === 4)) {
          const out = buf.slice(); const dv = new DataView(out.buffer, out.byteOffset + r + c.head, c.size);
          if (c.size === 8) dv.setFloat64(0, units); else dv.setFloat32(0, units);
          return out;
        }
        r += c.head + c.size;
      }
      const dur = new Uint8Array(11); dur[0] = 0x44; dur[1] = 0x89; dur[2] = 0x88;
      new DataView(dur.buffer).setFloat64(3, units);
      const newInfo = new Uint8Array(4 + 8 + e.size + dur.length);
      newInfo.set([0x15, 0x49, 0xa9, 0x66], 0); newInfo.set(vint8(e.size + dur.length), 4);
      newInfo.set(buf.subarray(cStart, cEnd), 12); newInfo.set(dur, 12 + e.size);
      const out = new Uint8Array(q + newInfo.length + (buf.length - cEnd));
      out.set(buf.subarray(0, q), 0); out.set(newInfo, q); out.set(buf.subarray(cEnd), q + newInfo.length);
      if (!seg.unknown) { // known Segment size grows by the delta — rewrite it as an 8-byte vint if needed
        const delta = newInfo.length - (cEnd - q);
        const idLen = 4, newSize = seg.size + delta;
        if (seg.sizeLen === 8) { out.set(vint8(newSize), segStart + idLen); return out; }
        const grown = new Uint8Array(out.length + (8 - seg.sizeLen));
        grown.set(out.subarray(0, segStart + idLen), 0); grown.set(vint8(newSize), segStart + idLen);
        grown.set(out.subarray(segStart + idLen + seg.sizeLen), segStart + idLen + 8);
        return grown;
      }
      return out;
    }
    if (e.unknown) break;
    q += e.head + e.size;
  }
  return buf;
}

/** Read Segment›Info›Duration in milliseconds (tests / diagnostics). */
export function webmDurationMs(buf: Uint8Array): number | null {
  try {
    let p = 0;
    const el = (at: number) => { const id = readVint(buf, at, true); const s = readVint(buf, at + id.len, false); return { id: id.value, head: id.len + s.len, size: s.value, unknown: s.unknown }; };
    const e0 = el(p); p += e0.head + e0.size;
    const seg = el(p); const end = seg.unknown ? buf.length : p + seg.head + seg.size;
    for (let q = p + seg.head; q < end;) {
      const e = el(q);
      if (e.id === ID_INFO) {
        let scale = 1_000_000, dur: number | null = null;
        for (let r = q + e.head; r < q + e.head + e.size;) {
          const c = el(r);
          if (c.id === ID_TIMECODESCALE) scale = readUint(buf, r + c.head, c.size);
          if (c.id === ID_DURATION) { const dv = new DataView(buf.buffer, buf.byteOffset + r + c.head, c.size); dur = c.size === 8 ? dv.getFloat64(0) : dv.getFloat32(0); }
          r += c.head + c.size;
        }
        return dur === null ? null : (dur * scale) / 1_000_000;
      }
      if (e.unknown) break;
      q += e.head + e.size;
    }
  } catch { /* not webm */ }
  return null;
}
