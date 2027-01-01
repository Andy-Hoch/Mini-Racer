import * as THREE from "three";
import { barrierLayout, type BarrierItem } from "./barrierLayout";
import { buildGridMarks } from "./gridMarks";
import { buildGround, type Ground } from "./groundShader";
import { buildBanks } from "./banking";
import { buildBeach } from "./beach";
import { buildCircuit } from "./circuit";
import { buildFarm } from "./farm";
import { buildMonaco } from "./monaco";
import { buildSandpit } from "./sandpit";
import { buildThemeDecor, decorPlan, type ThemeDecor } from "./themeDecor";
import { corridorClearance, mulberry32, projectOnPath, type Path, type Shortcut, type Track, type TrackTheme, type Vec2, type Zone } from "@mini-racer/sim";
import { Tunnels } from "./tunnel";
import { buildOldFences } from "./oldFence";
import { buildPylons } from "./pylons";
import { regions, std } from "./util";

const H = {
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
  const items = barrierLayout(t.wallRuns, style, palette.length, rng, (x, y) => corridorClearance(t, x, y));
  const boxItems = items.filter((i) => i.shape === "box");
  const stoneItems = items.filter((i) => i.shape === "stone");

  const add = (geo: THREE.BufferGeometry, all: BarrierItem[], roughness: number) => regions(t, all, (it) => it).forEach((list) => {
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
  });
  add(new THREE.BoxGeometry(1, 1, 1), boxItems, 0.7);
  // Low-poly stones: a squashed dodecahedron, each one scaled and turned differently.
  add(new THREE.DodecahedronGeometry(0.62, 0), stoneItems, 0.95);

  if (style === "armco") for (const items of regions(t, boxItems, (it) => it)) g.add(...buildRails(t, items));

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

/** The grooves of the guard rails, their posts, and the catch fence behind them. */
function buildRails(t: Track, items: BarrierItem[]): THREE.Object3D[] {
  const rails = items.filter((it) => it.color < 2);
  const groove = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x7d848c, roughness: 0.5, metalness: 0.4 }), rails.length * 2);
  rails.forEach((it, k) => {
    tmpQ.setFromAxisAngle(UP, it.angle);
    for (const row of [0, 1]) {
      tmpM.compose(tmpP.set(it.x, 0.32 + row * 0.3, -it.y), tmpQ, tmpS.set(it.len, 0.07, it.depth + 0.04));
      groove.setMatrixAt(k * 2 + row, tmpM);
    }
  });

  // A fence only where there is room behind the rail: not on the narrow wall beside the pit lane.
  const FENCE = 3;
  const wire: number[] = [];
  const uv: number[] = [];
  const posts: [number, number, number][] = [];
  items.forEach((it, k) => {
    const c = Math.cos(it.angle);
    const s = Math.sin(it.angle);
    const out = corridorClearance(t, it.x - s * 0.9, it.y + c * 0.9) > corridorClearance(t, it.x + s * 0.9, it.y - c * 0.9) ? 1 : -1;
    const at = (d: number) => ({ x: it.x - s * d * out, y: it.y + c * d * out });
    const far = at(3);
    if (corridorClearance(t, far.x, far.y) < 2.4) return;
    const p = at(0.45);
    const h = it.len / 2;
    const a = [p.x - c * h, -(p.y - s * h)];
    const b = [p.x + c * h, -(p.y + s * h)];
    wire.push(a[0], 0.9, a[1], b[0], 0.9, b[1], b[0], FENCE, b[1], a[0], 0.9, a[1], b[0], FENCE, b[1], a[0], FENCE, a[1]);
    const u = it.len / 0.8;
    const v = (FENCE - 0.9) / 0.8;
    uv.push(0, 0, u, 0, u, v, 0, 0, u, v, 0, v);
    if (k % 2 === 0) posts.push([p.x, p.y, it.angle]);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(wire, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  const fence = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: wireTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.55 }));
  fence.renderOrder = 3;
  const poles = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, FENCE, 0.1), new THREE.MeshStandardMaterial({ color: 0x8b929a, roughness: 0.5, metalness: 0.4 }), posts.length);
  posts.forEach(([x, y], k) => poles.setMatrixAt(k, tmpM.makeTranslation(x, FENCE / 2, -y)));
  poles.castShadow = true;
  return [groove, fence, poles];
}

let wireTex: THREE.CanvasTexture | null = null;

/** Diagonal wire mesh. */
function wireTexture(): THREE.CanvasTexture {
  if (wireTex) return wireTex;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  ctx.strokeStyle = "rgba(70,78,88,1)";
  ctx.lineWidth = 3;
  for (const d of [-64, 0, 64]) {
    ctx.moveTo(d, 0);
    ctx.lineTo(d + 64, 64);
    ctx.moveTo(d + 64, 0);
    ctx.lineTo(d, 64);
  }
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return (wireTex = tex);
}

/** The line where the pit lane's speed limit starts, the one where it ends, and the limit painted behind the first. */
function buildPitMarks(t: Track, pit: Shortcut, speedLimit: number): THREE.Group {
  const g = new THREE.Group();
  const outside = (k: number) => {
    const q = projectOnPath(t, pit.xs[k], pit.ys[k]);
    return q.d > t.hw[q.i] + t.ro[q.i] + 0.5;
  };
  let first = 0;
  while (first < pit.count - 1 && !outside(first)) first++;
  let last = pit.count - 1;
  while (last > first && !outside(last)) last--;
  const white = new THREE.MeshStandardMaterial({ color: 0xf7f6f0, roughness: 0.9 });
  const lay = (k: number, mesh: THREE.Mesh, turn = 0) => {
    mesh.position.set(pit.xs[k], H.line + 0.01, -pit.ys[k]);
    mesh.rotation.y = Math.atan2(pit.ty[k], pit.tx[k]) + turn;
    mesh.receiveShadow = true;
    g.add(mesh);
  };
  for (const k of [first, last]) lay(k, new THREE.Mesh(new THREE.PlaneGeometry(0.5, pit.hw[k] * 2).rotateX(-Math.PI / 2), white));

  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.beginPath();
  ctx.arc(128, 128, 122, 0, Math.PI * 2);
  ctx.fillStyle = "#d8322a";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(128, 128, 94, 0, Math.PI * 2);
  ctx.fillStyle = "#f7f6f0";
  ctx.fill();
  ctx.fillStyle = "#1d2230";
  ctx.font = "900 112px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(Math.round(speedLimit * 3.6)), 128, 136);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const sign = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1 });
  for (const k of [first + 4, Math.round((first + last) / 2)]) lay(k, new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4).rotateX(-Math.PI / 2), sign), -Math.PI / 2);
  return g;
}

/** Irregular flat blob for puddles, with a smooth outline. */
function blobGeometry(seed: number): THREE.ShapeGeometry {
  const rng = mulberry32(seed);
  const waves = [2, 3, 5, 7].map((f) => ({ f, a: (0.09 * (0.5 + rng())) / Math.sqrt(f), p: rng() * 6.28 }));
  const shape = new THREE.Shape();
  const n = 64;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = Math.min(1, 0.9 + waves.reduce((s, w) => s + Math.sin(a * w.f + w.p) * w.a, 0));
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
}

const ZONE_LOOK: Record<Zone["look"], THREE.MeshStandardMaterialParameters> = {
  milk: { color: 0xfbf8f0, roughness: 0.15, transparent: true, opacity: 0.95 },
  coffee: { color: 0x5a3a22, roughness: 0.1, transparent: true, opacity: 0.9 },
  water: { color: 0x9fd6f0, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.55 },
  soap: { color: 0xf4fbff, roughness: 0.3, transparent: true, opacity: 0.8 },
  flour: { color: 0xf6f1e4, roughness: 1 },
  mud: { color: 0x5b3d22, roughness: 0.22, transparent: true, opacity: 0.94 },
  sand: { color: 0xeed7a2, roughness: 1 },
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
    if (z.look === "mud") {
      // Shiny puddles in it, and clods that were thrown out.
      const puddle = new THREE.Mesh(blobGeometry(idx * 13 + 3), new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.04, metalness: 0.15, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
      puddle.position.set(z.x, H.zone + 0.006, -z.y);
      puddle.scale.set(z.rx * 0.5, 1, z.ry * 0.45);
      puddle.rotation.y = z.rot;
      puddle.renderOrder = 2;
      g.add(puddle);
      const clods = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.3, 0), std(0x4d321a, { roughness: 1 }), 26);
      for (let i = 0; i < 26; i++) {
        const a = rng() * Math.PI * 2;
        const r = 0.92 + rng() * 0.28;
        const [lx, ly] = [Math.cos(a) * r * z.rx, Math.sin(a) * r * z.ry];
        const [c, s] = [Math.cos(z.rot), Math.sin(z.rot)];
        const s1 = 0.5 + rng() * 0.7;
        clods.setMatrixAt(i, tmpM.compose(tmpP.set(z.x + lx * c - ly * s, 0.05, -(z.y + lx * s + ly * c)), tmpQ.setFromAxisAngle(UP, a), tmpS.set(s1, s1 * 0.5, s1)));
      }
      clods.receiveShadow = true;
      g.add(clods);
    }
    if (z.look === "flour" || z.look === "sand") {
      const mound = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), std(z.look === "sand" ? 0xe3c183 : 0xf8f4ea, { flatShading: false, roughness: 1 }));
      mound.position.set(z.x, 0, -z.y);
      mound.scale.set(z.rx * 0.55, 0.9, z.ry * 0.55);
      mound.receiveShadow = true;
      mound.castShadow = true;
      g.add(mound);
    }
  });
  return g;
}

/** Where the road bends enough for kerbs on one side (with a short lead-in and run-out). */
function kerbSamples(t: Track, side: number): boolean[] {
  const n = t.count;
  const turn = (i: number) => {
    const a = (i - 4 + n) % n;
    const b = (i + 4) % n;
    return Math.abs(Math.atan2(t.tx[a] * t.ty[b] - t.ty[a] * t.tx[b], t.tx[a] * t.tx[b] + t.ty[a] * t.ty[b]));
  };
  const bend = Array.from({ length: n }, (_, i) => turn(i) > 0.34);
  // Not across the mouth of a side road, however long it runs alongside.
  const mouth = (i: number) => {
    const x = t.xs[i] + t.nx[i] * side * t.hw[i];
    const y = t.ys[i] + t.ny[i] * side * t.hw[i];
    return t.shortcuts.some((sc) => {
      const q = projectOnPath(sc, x, y);
      return q.d < sc.hw[q.i] + sc.ro[q.i] + 2;
    });
  };
  return bend.map((_, i) => !mouth(i) && [-3, -2, -1, 0, 1, 2, 3].some((k) => bend[(i + k + n) % n]));
}

/** Tracks with a whole place built around them. */
const SURROUNDINGS: Record<string, (t: Track) => THREE.Group> = {
  sandkasten: buildSandpit,
  bauernhof: buildFarm,
  monaco: buildMonaco,
  beachcity: buildBeach,
  eifelgp: buildCircuit,
  eifelschleife: buildCircuit,
  deutschlandring: buildCircuit,
  karlmayring: buildCircuit,
  schumiring: buildCircuit,
};

export class TrackView {
  readonly group = new THREE.Group();
  private readonly ground: Ground;
  private readonly decor: ThemeDecor;
  private readonly tunnels: Tunnels | null;
  private readonly pylons: THREE.InstancedMesh | null;
  private bulbs: THREE.InstancedMesh | null = null;
  private bulbColors: THREE.Color[] = [];
  private nextTwinkle = 0;

  constructor(t: Track) {
    const th = t.def.theme;
    const group = this.group;
    const rng = mulberry32(t.def.id.length * 97 + 3);
    const vmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });

    // Floor, road surface, edge lines and all the soft borders in between.
    this.ground = buildGround(t, decorPlan(t).water);
    group.add(this.ground.mesh);

    const roadStyle = th.roadStyle ?? "asphalt";
    const add = (geo: THREE.BufferGeometry) => {
      const m = new THREE.Mesh(geo, vmat);
      m.receiveShadow = true;
      group.add(m);
    };
    if (roadStyle === "asphalt") {
      // Red/white kerbs only where the road bends, like on a real circuit.
      const ca = new THREE.Color(th.curbA);
      const cb = new THREE.Color(th.curbB);
      for (const s of [1, -1]) {
        const bend = kerbSamples(t, s);
        add(strip(t, (i) => s * (t.hw[i] - 0.15), (i) => s * (t.hw[i] + 0.8), H.curb, (i) => (bend[i] ? (Math.floor(i / 2) % 2 ? ca : cb) : null)));
      }
    }
    if (roadStyle !== "tape" && th.lineColor !== null) {
      // Dashed centre line.
      const line = new THREE.Color(roadStyle === "asphalt" ? 0xf2f2ee : (th.lineColor ?? 0xffffff));
      const [half, every] = roadStyle === "asphalt" ? [0.18, 3] : [0.22, 2];
      add(strip(t, () => -half, () => half, H.line, (i) => (Math.floor(i / every) % 2 ? line : null)));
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
    this.decor = buildThemeDecor(t);
    group.add(this.decor.group);
    for (const sc of t.shortcuts) if (sc.def.pit) group.add(buildPitMarks(t, sc, sc.def.pit.speedLimit));
    this.pylons = buildPylons(t);
    if (this.pylons) group.add(this.pylons);
    this.tunnels = t.def.tunnels ? new Tunnels(t) : null;
    if (this.tunnels) group.add(this.tunnels.group);
    if (t.def.banks) group.add(buildBanks(t, H.line - 0.012));
    const surroundings = SURROUNDINGS[t.def.id];
    if (surroundings) group.add(surroundings(t));

    group.add(buildBarriers(t, th, rng), buildOldFences(t));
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

  /** Frees the per-track textures (the next track builds its own). */
  dispose(): void {
    this.ground.dispose();
  }

  /** Pylons stand in front of the pit lane unless the race has a fuel stop. */
  openPitLane(open: boolean): void {
    if (this.pylons) this.pylons.visible = !open;
  }

  /** Tunnel roofs give way to the top view while one of `cars` is underneath. */
  roofs(cars: readonly { x: number; y: number }[], fromAbove: boolean, dt: number): void {
    this.tunnels?.update(cars, fromAbove, dt);
  }

  /** Moving water, glitter, little creatures and twinkling fairy lights. */
  animate(time: number): void {
    this.ground.animate(time);
    this.decor.animate(time);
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
