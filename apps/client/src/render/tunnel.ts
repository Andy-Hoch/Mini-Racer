import * as THREE from "three";
import { closestSample, type Track } from "@mini-racer/sim";
import type { CeilingPoint } from "./chaseCamera";

/**
 * Covered stretches of road (TrackDef.tunnels): a wall towards the hill,
 * pillars with openings towards the sea, a roof with lamps underneath. Seen
 * from above the roof turns see-through while somebody drives below it.
 */

const HEIGHT = 6.4;
const ROOF = 0.7;
/** The walls stand this far behind the barrier line. */
const BEHIND = 0.9;
/** See-through opacity from above. */
const UNDER = 0.2;

/** Main-road samples under each tunnel, in driving direction. */
export function tunnelSamples(t: Track): number[][] {
  return (t.def.tunnels ?? []).map(({ from, to }) => {
    const a = closestSample(t, ...from);
    const n = (closestSample(t, ...to) - a + t.count) % t.count;
    return Array.from({ length: n + 1 }, (_, k) => (a + k) % t.count);
  });
}

/** For the chase camera: how low the roof is. */
export function tunnelCeilings(t: Track): CeilingPoint[] {
  return tunnelSamples(t).flatMap((list) => list.map((i) => ({ x: t.xs[i], y: t.ys[i], height: HEIGHT })));
}

type P3 = [number, number, number];

/** Collects quads (counter-clockwise seen from their front) into one flat-shaded geometry with colours. */
class Quads {
  private pos: number[] = [];
  private col: number[] = [];
  add(a: P3, b: P3, c: P3, d: P3, color: THREE.Color): void {
    for (const p of [a, b, c, a, c, d]) {
      this.pos.push(...p);
      this.col.push(color.r, color.g, color.b);
    }
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    return g;
  }
}

export class Tunnels {
  readonly group = new THREE.Group();
  private readonly lists: number[][];
  private readonly roofs: THREE.MeshStandardMaterial[] = [];
  private opacity: number[] = [];

  constructor(private readonly t: Track) {
    this.lists = tunnelSamples(t);
    for (const list of this.lists) this.build(list);
  }

  private build(list: number[]): void {
    const t = this.t;
    const stone = new THREE.Color(0xd9cfbd);
    const dark = new THREE.Color(0xa79d8c);
    const inside = new THREE.Color(0xe9e6df);
    const garden = [new THREE.Color(0x7f9c5a), new THREE.Color(0x8aa764)];
    // The sea lies outside the loop.
    const sea = t.outerWall === "left" ? 1 : -1;
    const at = (i: number, side: number, extra: number, h: number): P3 => {
      const off = (t.hw[i] + t.ro[i] + BEHIND + extra) * side;
      return [t.xs[i] + t.nx[i] * off, h, -(t.ys[i] + t.ny[i] * off)];
    };
    const wall = new Quads();
    const roof = new Quads();
    const quad = (q: Quads, a: P3, b: P3, c: P3, d: P3, color: THREE.Color, flip: boolean) => (flip ? q.add(a, d, c, b, color) : q.add(a, b, c, d, color));
    const T = 0.9;
    const top = HEIGHT + ROOF;
    for (let k = 0; k < list.length - 1; k++) {
      const i = list[k];
      const j = list[k + 1];
      // Hill side: a closed wall with a darker base.
      quad(wall, at(i, -sea, 0, 1.4), at(j, -sea, 0, 1.4), at(j, -sea, 0, HEIGHT), at(i, -sea, 0, HEIGHT), inside, sea < 0);
      quad(wall, at(i, -sea, 0, 0), at(j, -sea, 0, 0), at(j, -sea, 0, 1.4), at(i, -sea, 0, 1.4), dark, sea < 0);
      quad(wall, at(i, -sea, T, 0), at(j, -sea, T, 0), at(j, -sea, T, top), at(i, -sea, T, top), stone, sea > 0);
      // Sea side: pillars every 8 m, open in between, a parapet at the bottom.
      const pillar = k % 4 === 0;
      const h0 = pillar ? 0 : HEIGHT - 1.1;
      quad(wall, at(i, sea, 0, h0), at(j, sea, 0, h0), at(j, sea, 0, HEIGHT), at(i, sea, 0, HEIGHT), inside, sea > 0);
      quad(wall, at(i, sea, T, h0), at(j, sea, T, h0), at(j, sea, T, top), at(i, sea, T, top), stone, sea < 0);
      if (!pillar) quad(wall, at(i, sea, 0, h0), at(j, sea, 0, h0), at(j, sea, T, h0), at(i, sea, T, h0), dark, sea < 0);
      if (pillar)
        for (const [m, flip] of [[i, sea > 0], [j, sea < 0]] as const) quad(wall, at(m, sea, 0, 0), at(m, sea, T, 0), at(m, sea, T, HEIGHT), at(m, sea, 0, HEIGHT), stone, flip);
      // Roof: a promenade with planted beds; its underside is what you see while driving.
      const bed = Math.floor(k / 3) % 2 === 0;
      const edge = 2.6;
      const strip = (from: number, to: number, color: THREE.Color, h: number) => {
        const q = (m: number, u: number): P3 => {
          const [ax, , az] = at(m, -1, T, 0);
          const [bx, , bz] = at(m, 1, T, 0);
          const len = Math.hypot(bx - ax, bz - az);
          const f = u < 0 ? 1 + u / len : u / len;
          return [ax + (bx - ax) * f, h, az + (bz - az) * f];
        };
        roof.add(q(i, from), q(j, from), q(j, to), q(i, to), color);
      };
      strip(0, edge, stone, top);
      strip(edge, -edge, bed ? garden[k % 2] : stone, top + 0.01);
      strip(-edge, -1e-6, stone, top);
      roof.add(at(i, 1, T, HEIGHT), at(j, 1, T, HEIGHT), at(j, -1, T, HEIGHT), at(i, -1, T, HEIGHT), inside);
    }
    // Portals: a lintel across both ends.
    const first = list[0];
    const last = list[list.length - 1];
    roof.add(at(first, 1, T, HEIGHT), at(first, -1, T, HEIGHT), at(first, -1, T, top + 0.8), at(first, 1, T, top + 0.8), stone);
    roof.add(at(first, -1, T, HEIGHT), at(first, 1, T, HEIGHT), at(first, 1, T, top + 0.8), at(first, -1, T, top + 0.8), stone);
    roof.add(at(last, -1, T, HEIGHT), at(last, 1, T, HEIGHT), at(last, 1, T, top + 0.8), at(last, -1, T, top + 0.8), stone);
    roof.add(at(last, 1, T, HEIGHT), at(last, -1, T, HEIGHT), at(last, -1, T, top + 0.8), at(last, 1, T, top + 0.8), stone);

    const walls = new THREE.Mesh(wall.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
    walls.castShadow = walls.receiveShadow = true;
    const roofMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    const cover = new THREE.Mesh(roof.geometry(), roofMat);
    cover.castShadow = cover.receiveShadow = true;
    // After the cars, so they shimmer through.
    cover.renderOrder = 4;
    this.roofs.push(roofMat);
    this.opacity.push(1);

    // Two rows of lamps; they glow by themselves, the sun does not get in here.
    const spots = list.filter((_, k) => k % 3 === 1);
    const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 0.12, 0.32), new THREE.MeshBasicMaterial({ color: 0xfff0c4 }), spots.length * 2);
    const m = new THREE.Matrix4();
    spots.forEach((i, k) => {
      for (const s of [0, 1]) {
        const off = (s ? 1 : -1) * t.hw[i] * 0.55;
        m.makeRotationY(Math.atan2(t.ty[i], t.tx[i]));
        m.setPosition(t.xs[i] + t.nx[i] * off, HEIGHT - 0.1, -(t.ys[i] + t.ny[i] * off));
        lamps.setMatrixAt(k * 2 + s, m);
      }
    });
    this.group.add(walls, cover, lamps);
  }

  /** `fromAbove`: the top view is on. `cars`: everybody who must stay visible there. */
  update(cars: readonly { x: number; y: number }[], fromAbove: boolean, dt: number): void {
    const t = this.t;
    this.lists.forEach((list, k) => {
      const near = fromAbove && cars.some((c) => list.some((i, n) => n % 4 === 0 && Math.abs(t.xs[i] - c.x) + Math.abs(t.ys[i] - c.y) < 26));
      const goal = near ? UNDER : 1;
      const o = fromAbove ? this.opacity[k] + (goal - this.opacity[k]) * (1 - Math.exp(-7 * dt)) : 1;
      this.opacity[k] = o;
      const mat = this.roofs[k];
      const clear = o < 0.99;
      if (mat.transparent !== clear) {
        mat.transparent = clear;
        mat.depthWrite = !clear;
        mat.needsUpdate = true;
      }
      mat.opacity = clear ? o : 1;
    });
  }
}
