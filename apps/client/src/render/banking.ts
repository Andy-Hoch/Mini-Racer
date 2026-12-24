import * as THREE from "three";
import type { Track } from "@mini-racer/sim";
import { bankProfile, BEHIND } from "./bankLayout";

/**
 * Banked corners (TrackDef.banks), only the look: the road gets darker towards
 * the outside with seams along the slope, and behind the barrier the bank goes
 * on uphill. The cars drive on the flat.
 */

/** How high the bank behind the barrier is at most. */
const RISE = 3;

/** `y`: height of the painted road surface. */
export function buildBanks(t: Track, y: number): THREE.Group {
  const g = new THREE.Group();
  for (const { list, outside, reach } of bankProfile(t)) {
    // 0 at both ends, 1 in the corner: the slope grows and flattens out again.
    const ease = (k: number) => Math.min(1, Math.min(k, list.length - 1 - k) / 9);
    const at = (i: number, off: number) => [t.xs[i] + t.nx[i] * off * outside, -(t.ys[i] + t.ny[i] * off * outside)] as const;

    // Shade across the road: transparent at the inside edge, dark at the outside.
    const pos: number[] = [];
    const col: number[] = [];
    const quad = (p: number[][], c: number[][]) => {
      const order = outside > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
      for (const n of order) {
        pos.push(...p[n]);
        col.push(...c[n]);
      }
    };
    const BANDS = 6;
    for (let k = 0; k < list.length - 1; k++) {
      const [i, j] = [list[k], list[k + 1]];
      const across = (m: number, u: number) => -t.hw[m] + 2 * t.hw[m] * u;
      for (let b = 0; b < BANDS; b++) {
        const [u0, u1] = [b / BANDS, (b + 1) / BANDS];
        const p = ([[i, u0], [j, u0], [j, u1], [i, u1]] as const).map(([m, u]) => [at(m, across(m, u))[0], y, at(m, across(m, u))[1]]);
        const dark = (n: number, u: number) => [0.05, 0.06, 0.1, 0.6 * u * u * ease(n)];
        quad(p, [dark(k, u0), dark(k + 1, u0), dark(k + 1, u1), dark(k, u1)]);
        // Light seams along the slope, closer together towards the top.
        if (b === 0) continue;
        const s0 = Math.sqrt(u0);
        const w = 0.07;
        const seam = ([[i, -w], [j, -w], [j, w], [i, w]] as const).map(([m, d]) => {
          const [x, z] = at(m, across(m, s0) + d);
          return [x, y + 0.004, z];
        });
        const light = (n: number) => [0.92, 0.92, 0.88, 0.42 * ease(n)];
        quad(seam, [light(k), light(k + 1), light(k + 1), light(k)]);
      }
    }
    const shade = new THREE.BufferGeometry();
    shade.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    shade.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
    shade.computeVertexNormals();
    const paint = new THREE.Mesh(shade, new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1 }));
    paint.receiveShadow = true;
    paint.renderOrder = 1;

    // The bank behind the barrier: up in three steps of colour, then a steep back.
    const wall: number[] = [];
    const tint: number[] = [];
    const tones = [0x8d9197, 0x9da1a6, 0xf07a1c].map((c) => new THREE.Color(c));
    const top = (k: number) => 0.3 + (RISE - 0.3) * ease(k) * Math.min(1, reach[k] / 3);
    const spot = (k: number, u: number): number[] => {
      const i = list[k];
      const [x, z] = at(i, t.hw[i] + t.ro[i] + BEHIND + reach[k] * 0.8 * Math.min(1, u) + (u > 1 ? reach[k] * 0.2 : 0));
      return [x, u > 1 ? -0.05 : 0.2 + (top(k) - 0.2) * u, z];
    };
    const steps: [number, number, THREE.Color][] = [[0, 0.5, tones[0]], [0.5, 0.88, tones[1]], [0.88, 1, tones[2]], [1, 1.2, tones[0]]];
    for (let k = 0; k < list.length - 1; k++) {
      if (reach[k] < 1 || reach[k + 1] < 1) continue;
      for (const [u0, u1, c] of steps) {
        const p = [spot(k, u0), spot(k + 1, u0), spot(k + 1, u1), spot(k, u1)];
        for (const n of outside > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
          wall.push(...p[n]);
          tint.push(c.r, c.g, c.b);
        }
      }
    }
    const bank = new THREE.BufferGeometry();
    bank.setAttribute("position", new THREE.Float32BufferAttribute(wall, 3));
    bank.setAttribute("color", new THREE.Float32BufferAttribute(tint, 3));
    bank.computeVertexNormals();
    const slope = new THREE.Mesh(bank, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
    slope.castShadow = slope.receiveShadow = true;
    g.add(paint, slope);
  }
  return g;
}
