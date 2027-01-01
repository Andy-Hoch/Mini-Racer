/**
 * The park's pond and the stream that winds from it under the wooden bridge
 * and out of the picture, and the duck pond on the farm, which has no stream. The same curve exists twice: as GLSL for the ground
 * shader and in TypeScript to keep trees and scenes out of the water.
 */
export interface GroundWater {
  pond: { x: number; y: number; r: number };
  /** The stream runs under it; without one there is only the pond. */
  bridge: { x: number; y: number } | null;
}

const smooth = (a: number, b: number, x: number) => {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/** Middle of the stream at a given x (only west of the pond). Without a stream: the middle of the pond. */
export function streamY(w: GroundWater, x: number): number {
  if (!w.bridge) return w.pond.y;
  const toPond = smooth(0, 1, (x - w.bridge.x - 12) / (w.pond.x - w.bridge.x - 12));
  const swing = smooth(12, 30, Math.abs(w.bridge.x - x)) * (1 - toPond);
  return w.bridge.y + (w.pond.y - w.bridge.y) * toPond + swing * (4.5 * Math.sin(x * 0.085) + 1.8 * Math.sin(x * 0.21));
}

export const STREAM_GLSL = `
  /** Signed distance to pond and stream (uPond.z = 0: no water, uPond.w = 0: no stream). */
  float pondStream(vec2 p) {
    if (uPond.z <= 0.0) return 99.0;
    float pond = length((p - uPond.xy) * vec2(0.86, 1.1)) - uPond.z;
    if (uPond.w <= 0.0) return pond;
    float toPond = smoothstep(0.0, 1.0, (p.x - uBridge.x - 12.0) / (uPond.x - uBridge.x - 12.0));
    float swing = smoothstep(12.0, 30.0, abs(uBridge.x - p.x)) * (1.0 - toPond);
    float cy = mix(uBridge.y, uPond.y, toPond) + swing * (4.5 * sin(p.x * 0.085) + 1.8 * sin(p.x * 0.21));
    float stream = abs(p.y - cy) / (1.0 + 0.35 * swing) - 2.9;
    return min(pond, p.x < uPond.x ? stream : 99.0);
  }
`;

/** Circles covering the water, for keeping things out of it. */
export function waterCircles(w: GroundWater, minX: number): { x: number; y: number; r: number }[] {
  const out = [{ x: w.pond.x, y: w.pond.y, r: w.pond.r * 1.18 + 2.5 }];
  if (w.bridge) for (let x = minX; x < w.pond.x; x += 4) out.push({ x, y: streamY(w, x), r: 6.5 });
  return out;
}
