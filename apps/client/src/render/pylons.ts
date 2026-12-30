import * as THREE from "three";
import { projectOnPath, type Track } from "@mini-racer/sim";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** Metres between two pylons: no gap a car would fit through. */
const EVERY = 2;
/** They stand this far behind the line the cars bounce off. */
export const PYLON_BEHIND = 0.55;

export interface Pylon {
  x: number;
  y: number;
  yaw: number;
}

/** Where pylons close the way into the pit lane and the way out of it. */
export function pylonSpots(t: Track): Pylon[] {
  const out: Pylon[] = [];
  for (const line of t.pitGates) {
    const cum = [0];
    for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y));
    const length = cum[cum.length - 1];
    const n = Math.max(1, Math.round(length / EVERY));
    let i = 1;
    for (let k = 0; k < n; k++) {
      const s = ((k + 0.5) * length) / n;
      while (i < line.length - 1 && cum[i] < s) i++;
      const u = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
      const x = line[i - 1].x + (line[i].x - line[i - 1].x) * u;
      const y = line[i - 1].y + (line[i].y - line[i - 1].y) * u;
      const q = projectOnPath(t, x, y);
      const side = Math.sign(q.lat) * PYLON_BEHIND;
      out.push({ x: x + t.nx[q.i] * side, y: y + t.ny[q.i] * side, yaw: Math.atan2(t.ty[q.i], t.tx[q.i]) });
    }
  }
  return out;
}

function pylonGeometry(): THREE.BufferGeometry {
  const part = (geo: THREE.BufferGeometry, color: number, y: number) => {
    const g = geo.toNonIndexed().translate(0, y, 0);
    const c = new THREE.Color(color);
    const n = g.getAttribute("position").count;
    g.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
    return g;
  };
  /** A slice of the cone between two heights. */
  const slice = (from: number, to: number, color: number) => {
    const r = (h: number) => 0.4 - 0.32 * (h / 1.3);
    return part(new THREE.CylinderGeometry(r(to), r(from), to - from, 14), color, (from + to) / 2);
  };
  const ORANGE = 0xf2560f;
  const WHITE = 0xfaf7ef;
  return mergeGeometries([
    part(new THREE.BoxGeometry(1, 0.12, 1), 0x2a2d33, 0.06),
    slice(0.1, 0.45, ORANGE),
    slice(0.45, 0.72, WHITE),
    slice(0.72, 0.92, ORANGE),
    slice(0.92, 1.08, WHITE),
    slice(1.08, 1.35, ORANGE),
  ]);
}

/** The pylons in front of a closed pit lane. Null on tracks without one. */
export function buildPylons(t: Track): THREE.InstancedMesh | null {
  const spots = pylonSpots(t);
  if (!spots.length) return null;
  const mesh = new THREE.InstancedMesh(pylonGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }), spots.length);
  const m = new THREE.Matrix4();
  spots.forEach((p, k) => mesh.setMatrixAt(k, m.makeRotationY(p.yaw).setPosition(p.x, 0.02, -p.y)));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
