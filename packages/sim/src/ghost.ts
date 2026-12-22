/**
 * Compact recording of one lap: x, y, heading every `step` ticks, quantised to
 * Int16 and Base64-encoded so a whole lap fits in a few kilobytes of storage.
 */
export interface GhostLap {
  lapTime: number;
  /** Ticks between two samples. */
  step: number;
  /** Interleaved x, y, heading. */
  samples: Float32Array;
}

const POS_SCALE = 10;
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Plain Base64 (the sim has no DOM, so no btoa/atob). */
export function toBase64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    out += i + 1 < bytes.length ? B64[(n >> 6) & 63] : "=";
    out += i + 2 < bytes.length ? B64[n & 63] : "=";
  }
  return out;
}

export function fromBase64(text: string): Uint8Array {
  const clean = text.replace(/=+$/, "");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    let n = 0;
    for (let k = 0; k < 4; k++) {
      const c = i + k < clean.length ? B64.indexOf(clean[i + k]) : 0;
      if (c < 0) throw new Error("bad base64");
      n = (n << 6) | c;
    }
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length) out[o++] = (n >> 8) & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}
const ANGLE_SCALE = 1000;

export function encodeGhost(g: GhostLap): string {
  const n = g.samples.length;
  const ints = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const scale = i % 3 === 2 ? ANGLE_SCALE : POS_SCALE;
    ints[i] = Math.max(-32768, Math.min(32767, Math.round(g.samples[i] * scale)));
  }
  return JSON.stringify({ v: 1, lapTime: g.lapTime, step: g.step, data: toBase64(new Uint8Array(ints.buffer)) });
}

export function decodeGhost(text: string): GhostLap | null {
  try {
    const o = JSON.parse(text) as { v: number; lapTime: number; step: number; data: string };
    if (o.v !== 1 || !(o.lapTime > 0) || !(o.step > 0)) return null;
    const bytes = fromBase64(o.data);
    const ints = new Int16Array(bytes.buffer, 0, Math.floor(bytes.length / 2));
    const samples = new Float32Array(ints.length - (ints.length % 3));
    for (let i = 0; i < samples.length; i++) samples[i] = ints[i] / (i % 3 === 2 ? ANGLE_SCALE : POS_SCALE);
    return { lapTime: o.lapTime, step: o.step, samples };
  } catch {
    return null;
  }
}

/** Pose of the ghost `ticks` after the lap started, interpolated; null when the lap is over. */
export function ghostPose(g: GhostLap, ticks: number): { x: number; y: number; heading: number } | null {
  const n = g.samples.length / 3;
  const f = ticks / g.step;
  if (f < 0 || f > n - 1) return null;
  const i = Math.floor(f);
  const j = Math.min(n - 1, i + 1);
  const t = f - i;
  const s = g.samples;
  let dh = s[j * 3 + 2] - s[i * 3 + 2];
  if (dh > Math.PI) dh -= Math.PI * 2;
  if (dh < -Math.PI) dh += Math.PI * 2;
  return {
    x: s[i * 3] + (s[j * 3] - s[i * 3]) * t,
    y: s[i * 3 + 1] + (s[j * 3 + 1] - s[i * 3 + 1]) * t,
    heading: s[i * 3 + 2] + dh * t,
  };
}
