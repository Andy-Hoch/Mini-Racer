import * as THREE from "three";
import type { Racer } from "@mini-racer/sim";

const STREAKS = 5;
const MAX_RACERS = 12;
const Y = 1.1;
/** Two quads per streak (dark halo + white core), 4 vertices each. */
const VPS = 8;

/**
 * Air streaks sliding past a car that is in someone's slipstream.
 * White core with a faint dark halo so they read on light and dark floors.
 */
export class WindLines {
  readonly mesh: THREE.Mesh;
  private pos = new Float32Array(MAX_RACERS * STREAKS * VPS * 3);
  private col = new Float32Array(MAX_RACERS * STREAKS * VPS * 4);
  private seeds: Array<{ side: number; phase: number; len: number }> = [];
  private time = 0;

  constructor() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("color", new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    for (let q = 0; q < MAX_RACERS * STREAKS * 2; q++) {
      const o = q * 4;
      idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3);
    }
    geo.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    for (let i = 0; i < MAX_RACERS * STREAKS; i++) {
      const k = i % STREAKS;
      this.seeds.push({
        side: (k % 2 ? 1 : -1) * (1.4 + ((k * 0.37) % 0.8)),
        phase: (k * 0.618 + Math.floor(i / STREAKS) * 0.29) % 1,
        len: 2.2 + ((k * 0.53) % 1.4),
      });
    }
  }

  private quad(
    q: number,
    hx: number,
    hy: number,
    tx: number,
    ty: number,
    nx: number,
    ny: number,
    w: number,
    rgb: number,
    a: number,
  ): void {
    const p = this.pos;
    const c = this.col;
    const corners: [number, number, number][] = [
      [hx + nx * w, hy + ny * w, a],
      [hx - nx * w, hy - ny * w, a],
      [tx + nx * w * 0.4, ty + ny * w * 0.4, 0],
      [tx - nx * w * 0.4, ty - ny * w * 0.4, 0],
    ];
    corners.forEach(([x, y, alpha], k) => {
      const v = q * 4 + k;
      p[v * 3] = x;
      p[v * 3 + 1] = Y;
      p[v * 3 + 2] = -y;
      c[v * 4] = c[v * 4 + 1] = c[v * 4 + 2] = rgb;
      c[v * 4 + 3] = alpha;
    });
  }

  update(racers: Racer[], alpha: number, dt: number): void {
    this.time += dt;
    let q = 0;
    for (const r of racers.slice(0, MAX_RACERS)) {
      const st = r.state;
      const x = r.prev.x + (st.x - r.prev.x) * alpha;
      const y = r.prev.y + (st.y - r.prev.y) * alpha;
      const speed = Math.hypot(st.vx, st.vy);
      const strength = r.draft > 0.25 && speed > 8 ? Math.min(1, (r.draft - 0.25) / 0.5) : 0;
      const dx = speed > 0 ? st.vx / speed : 1;
      const dy = speed > 0 ? st.vy / speed : 0;
      for (let k = 0; k < STREAKS; k++) {
        const s = this.seeds[r.id * STREAKS + k];
        // Each streak runs from the nose to behind the tail, then starts again.
        const f = (this.time * 2.2 + s.phase) % 1;
        const along = 2.8 - f * 7.5;
        const fade = strength * Math.sin(f * Math.PI);
        const hx = x + dx * along - dy * s.side;
        const hy = y + dy * along + dx * s.side;
        const tx = hx - dx * s.len;
        const ty = hy - dy * s.len;
        this.quad(q++, hx, hy, tx, ty, -dy, dx, 0.2, 0.08, fade * 0.25);
        this.quad(q++, hx, hy, tx, ty, -dy, dx, 0.09, 1, fade * 0.95);
      }
    }
    const geo = this.mesh.geometry;
    geo.setDrawRange(0, q * 6);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  }
}
