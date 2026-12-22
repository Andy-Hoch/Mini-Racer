import { dcos, dsin } from "./dmath";
import type { CarShape, CarTuning } from "./car";
import { carLook, type Part } from "./carLook";
import { boxShape, type BoxBody } from "./collision";

/**
 * A car's collision box seen from above, in its own frame (x forward, y left).
 * The box is centred `offX` ahead of the car's position and covers the body,
 * the wheels and every solid tuning part of the race model, so nothing you can
 * see sticks out of it.
 */
export interface Hitbox {
  halfL: number;
  halfW: number;
  offX: number;
}

/** Corners of a part's local bounding box, rotated (Three.js Euler order XYZ) and projected to x/z. */
function partFootprint(p: Part): { minX: number; maxX: number; minZ: number; maxZ: number } {
  const [sx, sy, sz] = p.size;
  const h =
    p.shape === "box" ? [sx / 2, sy / 2, sz / 2] : p.shape === "sphere" ? [sx, sy, sz] : [sx, sy / 2, sz];
  const [rx, ry, rz] = p.rot ?? [0, 0, 0];
  const cx = dcos(rx), sxr = dsin(rx);
  const cy = dcos(ry), syr = dsin(ry);
  const cz = dcos(rz), szr = dsin(rz);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const ax of [-1, 1])
    for (const ay of [-1, 1])
      for (const az of [-1, 1]) {
        let x = ax * h[0], y = ay * h[1], z = az * h[2];
        // Rz, then Ry, then Rx (matrix Rx·Ry·Rz).
        [x, y] = [x * cz - y * szr, x * szr + y * cz];
        [x, z] = [x * cy + z * syr, -x * syr + z * cy];
        [y, z] = [y * cx - z * sxr, y * sxr + z * cx];
        const px = p.pos[0] + x;
        const pz = p.pos[2] + z;
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (pz < minZ) minZ = pz;
        if (pz > maxZ) maxZ = pz;
      }
  return { minX, maxX, minZ, maxZ };
}

const cache = new Map<string, Hitbox>();

/** Footprint of the race model (body, wheels, solid tuning parts) as a box. */
export function carHitbox(shape: CarShape, tuning: CarTuning): Hitbox {
  const key = `${shape}:${tuning.engine}:${tuning.gearbox}:${tuning.tires}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const look = carLook(shape, tuning);
  const A = look.layout;
  let minX = A.rear;
  let maxX = A.front;
  let side = A.W / 2;
  for (const w of look.wheels) {
    minX = Math.min(minX, w.x - w.r);
    maxX = Math.max(maxX, w.x + w.r);
    side = Math.max(side, Math.abs(w.z) + w.w / 2);
  }
  for (const p of look.parts) {
    // Fire is not solid, and showroom-only parts never drive a race.
    if (p.flame || p.showroom) continue;
    const f = partFootprint(p);
    minX = Math.min(minX, f.minX);
    maxX = Math.max(maxX, f.maxX);
    side = Math.max(side, Math.abs(f.minZ), Math.abs(f.maxZ));
  }
  const box: Hitbox = { halfL: (maxX - minX) / 2, halfW: side, offX: (maxX + minX) / 2 };
  cache.set(key, box);
  return box;
}

/** A resting car body at (x, y) facing `heading`, colliding as `box`. */
export function carBody(x: number, y: number, heading: number, box: Hitbox, mass: number): BoxBody {
  return { x, y, vx: 0, vy: 0, heading, spin: 0, mass, ...box, ...boxShape(box.halfL, box.halfW, box.offX, mass) };
}
