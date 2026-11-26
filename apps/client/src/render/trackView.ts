import * as THREE from "three";
import { barrierLayout, type BarrierItem } from "./barrierLayout";
import { buildGridMarks } from "./gridMarks";
import { buildThemeDecor } from "./themeDecor";
import { mulberry32, projectOnPath, type Path, type Track, type TrackTheme, type Vec2, type Zone } from "@mini-racer/sim";
import { groundTexture } from "./textures";
import { std } from "./util";

const H = {
  runoff: 0.005,
  patch: 0.01,
  road: 0.02,
  curb: 0.025,
  line: 0.03,
  zone: 0.045,
};

/** Builds a strip between two lateral offsets along a path (closed loop or open side road). */
function strip(
  t: Path,
  offA: (i: number) => number,
  offB: (i: number) => number,
  height: number,
  color: (i: number) => THREE.Color | null,
): THREE.BufferGeometry {
  // Always go from the right-hand offset to the left-hand one so every face winds the same way (up).
  const inner = (i: number) => Math.min(offA(i), offB(i));
  const outer = (i: number) => Math.max(offA(i), offB(i));
  const pos: number[] = [];
  const col: number[] = [];
  const segs = t.closed ? t.count : t.count - 1;
  for (let i = 0; i < segs; i++) {
    const j = (i + 1) % t.count;
    const c = color(i);
    if (!c) continue;
    const a0x = t.xs[i] + t.nx[i] * inner(i);
    const a0y = t.ys[i] + t.ny[i] * inner(i);
    const b0x = t.xs[i] + t.nx[i] * outer(i);
    const b0y = t.ys[i] + t.ny[i] * outer(i);
    const a1x = t.xs[j] + t.nx[j] * inner(j);
    const a1y = t.ys[j] + t.ny[j] * inner(j);
    const b1x = t.xs[j] + t.nx[j] * outer(j);
    const b1y = t.ys[j] + t.ny[j] * outer(j);
    const quad = [
      [a0x, a0y],
      [a1x, a1y],
      [b0x, b0y],
      [b0x, b0y],
      [a1x, a1y],
      [b1x, b1y],
    ];
    for (const [x, y] of quad) {
      pos.push(x, height, -y);
      col.push(c.r, c.g, c.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  const n = new Float32Array(pos.length);
  for (let k = 1; k < n.length; k += 3) n[k] = 1;
  g.setAttribute("normal", new THREE.BufferAttribute(n, 3));
  return g;
}

function checkerTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 16;
  const ctx = c.getContext("2d")!;
  for (let x = 0; x < 16; x++)
    for (let y = 0; y < 4; y++) {
      ctx.fillStyle = (x + y) % 2 ? "#111" : "#f5f5f5";
      ctx.fillRect(x * 4, y * 4, 4, 4);
    }
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpP = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const FWD = new THREE.Vector3(0, 0, 1);
const tmpQ2 = new THREE.Quaternion();

interface BarrierPiece {
  /** Centre on the barrier line (sim coords), direction, length. */
  x: number;
  y: number;
  angle: number;
  len: number;
  /** Unit vector pointing away from the road. */
  ox: number;
  oy: number;
}

function barrierPieces(line: Vec2[], outwardLeft: boolean, every = 1, closed = true): BarrierPiece[] {
  const out: BarrierPiece[] = [];
  const last = closed ? line.length : line.length - 1;
  for (let i = 0; i < last; i += every) {
    const a = line[i];
    const c = line[closed ? (i + every) % line.length : Math.min(line.length - 1, i + every)];
    if (a === c) continue;
    const dx = c.x - a.x;
    const dy = c.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const lx = -dy / len;
    const ly = dx / len;
    out.push({
      x: (a.x + c.x) / 2,
      y: (a.y + c.y) / 2,
      angle: Math.atan2(dy, dx),
      len,
      ox: outwardLeft ? lx : -lx,
      oy: outwardLeft ? ly : -ly,
    });
  }
  return out;
}

/** The visible barrier pieces (see barrierLayout), instanced, styled per theme. */
function buildBarriers(t: Track, th: TrackTheme, rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const style = th.barrierStyle ?? "kerb";
  const kerb = style === "kerb";
  const palette = (kerb ? [th.barrierB, th.barrierA] : (th.barrierColors ?? [th.barrierA, th.barrierB])).map((c) => new THREE.Color(c));
  const items = barrierLayout(t.wallRuns, style, palette.length, rng);
  const boxItems = items.filter((i) => i.shape === "box");
  const stoneItems = items.filter((i) => i.shape === "stone");

  const add = (geo: THREE.BufferGeometry, list: BarrierItem[], roughness: number) => {
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness, flatShading: true }), list.length);
    list.forEach((it, k) => {
      tmpQ.setFromAxisAngle(UP, it.angle);
      // Leaning books: tilt around the axis pointing away from the road, onto the neighbour.
      if (it.tilt) tmpQ.multiply(tmpQ2.setFromAxisAngle(FWD, it.tilt));
      tmpM.compose(tmpP.set(it.x, it.base + it.h / 2, -it.y), tmpQ, tmpS.set(it.len, it.h, it.depth));
      mesh.setMatrixAt(k, tmpM);
      mesh.setColorAt(k, palette[it.color % palette.length].clone().offsetHSL(0, 0, (rng() - 0.5) * (it.shape === "stone" ? 0.1 : 0.04)));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  };
  add(new THREE.BoxGeometry(1, 1, 1), boxItems, 0.7);
  // Low-poly stones: a squashed dodecahedron, each one scaled and turned differently.
  add(new THREE.DodecahedronGeometry(0.62, 0), stoneItems, 0.95);

  if (style === "presents") {
    const ribbons = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0.3 }),
      boxItems.length * 2,
    );
    const ribbonColors = [0xf2c94c, 0xe9edf2, 0xd8322a, 0x3f9b4b].map((c) => new THREE.Color(c));
    boxItems.forEach((it, k) => {
      tmpQ.setFromAxisAngle(UP, it.angle);
      const y = it.base + it.h / 2;
      tmpM.compose(tmpP.set(it.x, y, -it.y), tmpQ, tmpS.set(it.len + 0.06, it.h + 0.06, 0.6));
      ribbons.setMatrixAt(k * 2, tmpM);
      tmpM.compose(tmpP.set(it.x, y, -it.y), tmpQ, tmpS.set(0.6, it.h + 0.06, it.depth + 0.06));
      ribbons.setMatrixAt(k * 2 + 1, tmpM);
      const c = ribbonColors[it.accent % ribbonColors.length];
      ribbons.setColorAt(k * 2, c);
      ribbons.setColorAt(k * 2 + 1, c);
    });
    ribbons.castShadow = true;
    g.add(ribbons);
  }
  return g;
}

/** Irregular flat blob for puddles. */
function blobGeometry(seed: number): THREE.ShapeGeometry {
  const rng = mulberry32(seed);
  const shape = new THREE.Shape();
  const n = 18;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = 0.82 + rng() * 0.18 + Math.sin(a * 3 + seed) * 0.06;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  return new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
}

const ZONE_LOOK: Record<Zone["look"], THREE.MeshStandardMaterialParameters> = {
  milk: { color: 0xfbf8f0, roughness: 0.15, transparent: true, opacity: 0.95 },
  coffee: { color: 0x5a3a22, roughness: 0.1, transparent: true, opacity: 0.9 },
  water: { color: 0x9fd6f0, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.55 },
  soap: { color: 0xf4fbff, roughness: 0.3, transparent: true, opacity: 0.8 },
  flour: { color: 0xf6f1e4, roughness: 1 },
};

function buildZones(t: Track): THREE.Group {
  const g = new THREE.Group();
  t.zones.forEach((z, idx) => {
    const mat = new THREE.MeshStandardMaterial({ ...ZONE_LOOK[z.look], depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const blob = new THREE.Mesh(blobGeometry(idx * 31 + 7), mat);
    blob.position.set(z.x, H.zone, -z.y);
    blob.scale.set(z.rx, 1, z.ry);
    blob.rotation.y = z.rot;
    blob.receiveShadow = true;
    blob.renderOrder = 2;
    g.add(blob);

    const rng = mulberry32(idx * 17 + 3);
    if (z.look === "soap") {
      const count = 40;
      const bubbles = new THREE.InstancedMesh(
        new THREE.IcosahedronGeometry(1, 1),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, transparent: true, opacity: 0.75 }),
        count,
      );
      for (let i = 0; i < count; i++) {
        const a = rng() * Math.PI * 2;
        const r = Math.sqrt(rng()) * 0.85;
        const lx = Math.cos(a) * r * z.rx;
        const ly = Math.sin(a) * r * z.ry;
        const c = Math.cos(z.rot);
        const s = Math.sin(z.rot);
        const s1 = 0.25 + rng() * 0.6;
        tmpM.compose(
          tmpP.set(z.x + lx * c - ly * s, s1 * 0.5, -(z.y + lx * s + ly * c)),
          tmpQ.identity(),
          tmpS.set(s1, s1 * 0.7, s1),
        );
        bubbles.setMatrixAt(i, tmpM);
      }
      g.add(bubbles);
    }
    if (z.look === "flour") {
      const mound = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), std(0xf8f4ea, { flatShading: false, roughness: 1 }));
      mound.position.set(z.x, 0, -z.y);
      mound.scale.set(z.rx * 0.55, 0.9, z.ry * 0.55);
      mound.receiveShadow = true;
      mound.castShadow = true;
      g.add(mound);
    }
  });
  return g;
}

export class TrackView {
  readonly group = new THREE.Group();
  private bulbs: THREE.InstancedMesh | null = null;
  private bulbColors: THREE.Color[] = [];
  private nextTwinkle = 0;

  constructor(t: Track) {
    const th = t.def.theme;
    const group = this.group;
    const rng = mulberry32(t.def.id.length * 97 + 3);
    const vmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    const groundStyle = th.groundStyle ?? "grass";
    const groundColors = th.ground ?? [th.grass, th.grassPatch];

    // Ground.
    const b = t.bounds;
    const w = b.maxX - b.minX + 600;
    const h = b.maxY - b.minY + 600;
    const tex = groundTexture(groundStyle, groundColors);
    const groundMat = tex
      ? new THREE.MeshStandardMaterial({ map: tex.texture, roughness: 0.9 })
      : std(th.grass, { flatShading: false });
    if (tex) tex.texture.repeat.set(w / tex.period, h / tex.period);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(w, h), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set((b.minX + b.maxX) / 2, 0, -(b.minY + b.maxY) / 2);
    ground.receiveShadow = true;
    group.add(ground);

    // Flat darker grass patches outdoors (pure decoration, lying flat = not an obstacle).
    if (groundStyle === "grass") {
      const patchCount = 260;
      const patches = new THREE.InstancedMesh(
        new THREE.CircleGeometry(1, 7).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }),
        patchCount,
      );
      const base = new THREE.Color(th.grassPatch);
      for (let i = 0; i < patchCount; i++) {
        const s = 2 + rng() * 7;
        tmpQ.setFromAxisAngle(UP, rng() * 6.28);
        tmpM.compose(
          tmpP.set(b.minX - 150 + rng() * (w - 300), H.patch, -(b.minY - 150 + rng() * (h - 300))),
          tmpQ,
          tmpS.set(s, 1, s * (0.5 + rng() * 0.7)),
        );
        patches.setMatrixAt(i, tmpM);
        patches.setColorAt(i, base.clone().offsetHSL(0, 0, (rng() - 0.5) * 0.06));
      }
      patches.receiveShadow = true;
      group.add(patches);
    }

    // Runoff strip (play-mat grass, bath mat, rug...). Outdoors: slightly lighter grass.
    const runoffColor =
      th.runoff !== undefined
        ? new THREE.Color(th.runoff)
        : groundStyle === "grass"
          ? new THREE.Color(th.grass).offsetHSL(0, -0.05, 0.05)
          : null;
    // Side roads: only the parts outside the main road get their own markings.
    const paths: { p: Path; side: boolean }[] = [{ p: t, side: false }, ...t.shortcuts.map((p) => ({ p, side: true }))];
    const outsideMain = (p: Path, i: number) => {
      const q = projectOnPath(t, p.xs[i], p.ys[i]);
      return q.d > t.hw[q.i] + 0.5;
    };
    const visible = (p: Path, side: boolean) => {
      if (!side) return () => true;
      const flags = Array.from({ length: p.count }, (_, i) => outsideMain(p, i));
      return (i: number) => flags[i];
    };

    if (runoffColor) {
      for (const { p } of paths) {
        for (const side of [1, -1]) {
          const mesh = new THREE.Mesh(
            strip(p, (i) => side * p.hw[i], (i) => side * (p.hw[i] + p.ro[i]), H.runoff, () => runoffColor),
            vmat,
          );
          mesh.receiveShadow = true;
          group.add(mesh);
        }
      }
    }

    const roadStyle = th.roadStyle ?? "asphalt";
    const add = (geo: THREE.BufferGeometry) => {
      const m = new THREE.Mesh(geo, vmat);
      m.receiveShadow = true;
      group.add(m);
    };

    const SIDE_SURFACE: Partial<Record<string, number>> = { dirt: 0x8a6a45, carpet: th.ground?.[0] ?? th.grass };
    for (const { p, side } of paths) {
      const vis = visible(p, side);
      const only = (c: THREE.Color | null) => (i: number) => (vis(i) ? c : null);
      const surface = side ? (p as Track["shortcuts"][number]).surface : "road";
      const special = SIDE_SURFACE[surface];

      // Road surface.
      if (roadStyle !== "tape" || special !== undefined) {
        const roadColor = new THREE.Color(special ?? th.road);
        add(strip(p, (i) => -p.hw[i], (i) => p.hw[i], H.road, () => roadColor));
      }
      if (special !== undefined) continue;

      if (roadStyle === "asphalt") {
        // Red/white curbs and a white dashed centre line.
        const ca = new THREE.Color(th.curbA);
        const cb = new THREE.Color(th.curbB);
        for (const s of [1, -1]) {
          add(strip(p, (i) => s * (p.hw[i] - 0.2), (i) => s * (p.hw[i] + 0.9), H.curb, (i) => (vis(i) ? (Math.floor(i / 2) % 2 ? ca : cb) : null)));
        }
        const white = new THREE.Color(0xf2f2ee);
        if (!side) add(strip(p, () => -0.18, () => 0.18, H.line, (i) => (Math.floor(i / 3) % 2 ? white : null)));
      } else if (roadStyle === "painted") {
        const edge = new THREE.Color(th.edgeColor ?? 0xf4f1ea);
        for (const s of [1, -1]) {
          add(strip(p, (i) => s * (p.hw[i] - 0.75), (i) => s * (p.hw[i] - 0.35), H.curb, only(edge)));
        }
        const line = new THREE.Color(th.lineColor ?? 0xffffff);
        if (!side) add(strip(p, () => -0.22, () => 0.22, H.line, (i) => (Math.floor(i / 2) % 2 ? line : null)));
      } else {
        // Masking tape along both edges, in slightly uneven pieces.
        const tape = new THREE.Color(th.edgeColor ?? 0xe9d9a6);
        const tapeB = tape.clone().offsetHSL(0, 0, -0.04);
        for (const s of [1, -1]) {
          add(strip(p, (i) => s * (p.hw[i] - 0.4), (i) => s * (p.hw[i] + 0.9), H.curb, (i) => (vis(i) ? (Math.floor(i / 5) % 2 ? tape : tapeB) : null)));
        }
      }
    }

    // Start/finish line.
    const i0 = t.gates[0].sample;
    const start = new THREE.Mesh(
      new THREE.PlaneGeometry(t.hw[i0] * 2, 2.4).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: checkerTexture(), roughness: 0.9 }),
    );
    start.position.set(t.xs[i0], H.line + 0.004, -t.ys[i0]);
    start.rotation.y = Math.atan2(t.ty[i0], t.tx[i0]) + Math.PI / 2;
    start.receiveShadow = true;
    group.add(start);
    group.add(buildGridMarks(t, th));
    group.add(buildThemeDecor(t));

    group.add(buildBarriers(t, th, rng));
    group.add(buildZones(t));
    if (th.fairyLights) this.addFairyLights(t, th, rng);
  }

  /** Little glowing bulbs along the outer barrier. */
  private addFairyLights(t: Track, th: TrackTheme, rng: () => number): void {
    const pieces = t.wallRuns.filter((r) => r.outer).flatMap((r) => barrierPieces(r.points, r.outwardLeft, 1, r.closed));
    const step = 2;
    const count = Math.floor(pieces.length / step);
    const bulbs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.45, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), count);
    const colors = [0xff5a4f, 0xffd23f, 0x5cff7a, 0x5ab4ff, 0xfff4d6].map((c) => new THREE.Color(c));
    // The light string lies on the floor just behind the barrier, wiggling a little.
    const behind = th.barrierStyle === "presents" ? 4.6 : 2;
    for (let k = 0; k < count; k++) {
      const p = pieces[k * step];
      const wiggle = behind + Math.sin(k * 1.3) * 0.5;
      tmpM.compose(tmpP.set(p.x + p.ox * wiggle, 0.45, -(p.y + p.oy * wiggle)), tmpQ.identity(), tmpS.set(1, 1, 1));
      bulbs.setMatrixAt(k, tmpM);
      const c = colors[k % colors.length];
      this.bulbColors.push(c);
      bulbs.setColorAt(k, c);
    }
    void rng;
    this.bulbs = bulbs;
    this.group.add(bulbs);
  }

  /** Twinkle the fairy lights. */
  animate(time: number): void {
    if (!this.bulbs || time < this.nextTwinkle) return;
    this.nextTwinkle = time + 0.35;
    const tmp = new THREE.Color();
    for (let k = 0; k < this.bulbColors.length; k++) {
      const on = Math.sin(time * 2.1 + k * 2.4) > -0.4;
      tmp.copy(this.bulbColors[k]).multiplyScalar(on ? 1 : 0.35);
      this.bulbs.setColorAt(k, tmp);
    }
    this.bulbs.instanceColor!.needsUpdate = true;
  }
}
