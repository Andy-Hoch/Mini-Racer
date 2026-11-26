import * as THREE from "three";
import { slipSpeed, type Racer, type Track, type ZoneLook } from "@mini-racer/sim";

/**
 * Permanent tyre marks. Every tick each car stamps short strips under its rear
 * wheels into a texture that covers the whole track and is never faded: faint
 * rubber wherever cars drive (it builds up into a dark racing line over the
 * laps), strong black marks while drifting or braking, and coloured prints
 * after driving through milk, coffee, soap or flour.
 */

/** Tunables (debug panel). */
export const markTuning = {
  /** Opacity of one pass of everyday rubber. */
  rubberAlpha: 0.028,
  rubberWidth: 0.75,
  skidAlpha: 0.22,
  skidWidth: 0.34,
  coatAlpha: 0.42,
  coatWidth: 0.5,
};

const PX_PER_UNIT = 5;
const MAX_SIDE = 2048;
const Y = 0.035;
/** Stamps per draw call; longer queues are flushed in several passes. */
const CHUNK = 4096;
/** Vertices per stamp: soft left edge, solid core, soft right edge. */
const VPS = 8;

const COAT_COLOURS: Record<ZoneLook, [number, number]> = {
  milk: [0xf4f1ea, 1],
  flour: [0xfbfaf6, 1],
  coffee: [0x4a2a12, 0.9],
  soap: [0xd8ecff, 0.9],
  water: [0x1d3040, 0.55],
};

interface Stamp {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  width: number;
  r: number;
  g: number;
  b: number;
  a: number;
  /** Soft edges (rubber) or hard (skids, prints). */
  soft: boolean;
}

type Wheels = { lx: number; ly: number; rx: number; ry: number };

export class Skidmarks {
  /** Add this to the scene once; the per-track plane lives inside. */
  readonly group = new THREE.Group();

  private target: THREE.WebGLRenderTarget | null = null;
  private plane: THREE.Mesh | null = null;
  private stampScene = new THREE.Scene();
  private stampCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 50);
  private stampMesh: THREE.Mesh;
  private positions = new Float32Array(CHUNK * VPS * 3);
  private colors = new Float32Array(CHUNK * VPS * 4);
  private queue: Stamp[] = [];
  private needsClear = true;
  private last = new Map<number, Wheels>();
  private tmp = new THREE.Color();

  constructor() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("color", new THREE.BufferAttribute(this.colors, 4).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    for (let s = 0; s < CHUNK; s++) {
      const o = s * VPS;
      // Vertices: 0..3 at the start (left edge, left core, right core, right edge), 4..7 at the end.
      for (let k = 0; k < 3; k++) idx.push(o + k, o + k + 4, o + k + 1, o + k + 1, o + k + 4, o + k + 5);
    }
    geo.setIndex(idx);
    // Premultiplied "over": colour = src·a + dst·(1−a), alpha = a + dstA·(1−a).
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      toneMapped: false,
    });
    this.stampMesh = new THREE.Mesh(geo, mat);
    this.stampMesh.frustumCulled = false;
    this.stampScene.add(this.stampMesh);
    this.stampCam.position.set(0, 20, 0);
    this.stampCam.up.set(0, 0, -1);
    this.stampCam.lookAt(0, 0, 0);
  }

  /** Builds the mark texture covering `track` (call when the track changes). */
  setTrack(track: Track): void {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const pad = Math.max(...track.hw) + track.def.runoff + 6;
    for (let i = 0; i < track.count; i++) {
      minX = Math.min(minX, track.xs[i]);
      maxX = Math.max(maxX, track.xs[i]);
      minY = Math.min(minY, track.ys[i]);
      maxY = Math.max(maxY, track.ys[i]);
    }
    minX -= pad;
    maxX += pad;
    minY -= pad;
    maxY += pad;
    const w = maxX - minX;
    const h = maxY - minY;
    const scale = Math.min(PX_PER_UNIT, MAX_SIDE / w, MAX_SIDE / h);

    this.target?.dispose();
    if (this.plane) {
      this.group.remove(this.plane);
      this.plane.geometry.dispose();
      (this.plane.material as THREE.Material).dispose();
    }
    this.target = new THREE.WebGLRenderTarget(Math.round(w * scale), Math.round(h * scale), {
      type: THREE.HalfFloatType,
      depthBuffer: false,
      generateMipmaps: false,
    });
    this.target.texture.minFilter = THREE.LinearFilter;
    this.target.texture.magFilter = THREE.LinearFilter;

    this.stampCam.left = minX;
    this.stampCam.right = maxX;
    this.stampCam.top = maxY;
    this.stampCam.bottom = minY;
    this.stampCam.updateProjectionMatrix();

    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        map: this.target.texture,
        transparent: true,
        premultipliedAlpha: true,
        depthWrite: false,
      }),
    );
    plane.position.set((minX + maxX) / 2, Y, -(minY + maxY) / 2);
    plane.renderOrder = 1;
    this.plane = plane;
    this.group.add(plane);
    this.clear();
  }

  /** Wipes all marks (new race). */
  clear(): void {
    this.needsClear = true;
    this.queue.length = 0;
    this.last.clear();
  }

  private wheels(r: Racer): Wheels {
    const st = r.state;
    const c = Math.cos(st.heading);
    const s = Math.sin(st.heading);
    const back = -1.25;
    const side = 0.8;
    return {
      lx: st.x + c * back - s * side,
      ly: st.y + s * back + c * side,
      rx: st.x + c * back + s * side,
      ry: st.y + s * back - c * side,
    };
  }

  /** Call once per sim tick: queues this tick's marks. */
  update(racers: Racer[]): void {
    const T = markTuning;
    for (const r of racers) {
      const st = r.state;
      const now = this.wheels(r);
      const prev = this.last.get(r.id);
      this.last.set(r.id, now);
      if (!prev) continue;
      const moved = Math.hypot(now.lx - prev.lx, now.ly - prev.ly);
      if (moved < 0.02 || moved > 4) continue; // standing still, or reset to the track

      const speed = Math.hypot(st.vx, st.vy);
      const sliding = speed > 5 && (Math.abs(slipSpeed(st)) > 5 || (r.input.brake && speed > 8));
      let width: number;
      let colour: number;
      let alpha: number;
      let soft = false;
      if (r.coat.look && r.coat.amount > 0.15) {
        const [c, a] = COAT_COLOURS[r.coat.look];
        colour = c;
        alpha = T.coatAlpha * a * Math.min(1, r.coat.amount * 1.3);
        width = T.coatWidth;
      } else if (sliding) {
        colour = 0x161616;
        alpha = T.skidAlpha;
        width = T.skidWidth;
      } else if (r.onRoad && speed > 6) {
        colour = 0x141414;
        alpha = T.rubberAlpha;
        width = T.rubberWidth;
        soft = true;
      } else {
        continue;
      }
      this.tmp.setHex(colour);
      const { r: cr, g: cg, b: cb } = this.tmp;
      this.queue.push(
        { ax: prev.lx, ay: prev.ly, bx: now.lx, by: now.ly, width, r: cr, g: cg, b: cb, a: alpha, soft },
        { ax: prev.rx, ay: prev.ry, bx: now.rx, by: now.ry, width, r: cr, g: cg, b: cb, a: alpha, soft },
      );
    }
  }

  private writeStamp(i: number, s: Stamp): void {
    const dx = s.bx - s.ax;
    const dy = s.by - s.ay;
    const len = Math.hypot(dx, dy) || 1;
    // Slight overlap along the direction so consecutive strips join without gaps.
    const ext = 0.03 / len;
    const ax = s.ax - dx * ext;
    const ay = s.ay - dy * ext;
    const bx = s.bx + dx * ext;
    const by = s.by + dy * ext;
    const nx = -dy / len;
    const ny = dx / len;
    const half = s.width / 2;
    const core = s.soft ? half * 0.35 : half;
    const offs = [half, core, -core, -half];
    const alphas = s.soft ? [0, s.a, s.a, 0] : [s.a, s.a, s.a, s.a];
    const p = this.positions;
    const c = this.colors;
    for (let end = 0; end < 2; end++) {
      const ox = end ? bx : ax;
      const oy = end ? by : ay;
      for (let k = 0; k < 4; k++) {
        const v = i * VPS + end * 4 + k;
        p[v * 3] = ox + nx * offs[k];
        p[v * 3 + 1] = 0;
        p[v * 3 + 2] = -(oy + ny * offs[k]);
        c[v * 4] = s.r;
        c[v * 4 + 1] = s.g;
        c[v * 4 + 2] = s.b;
        c[v * 4 + 3] = alphas[k];
      }
    }
  }

  /** Call once per frame before rendering the main scene. */
  flush(renderer: THREE.WebGLRenderer): void {
    if (!this.target || (!this.needsClear && this.queue.length === 0)) return;
    const prevTarget = renderer.getRenderTarget();
    const prevAuto = renderer.autoClear;
    const prevColor = renderer.getClearColor(new THREE.Color());
    const prevAlpha = renderer.getClearAlpha();
    renderer.setRenderTarget(this.target);
    if (this.needsClear) {
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, false, false);
      renderer.setClearColor(prevColor, prevAlpha);
      this.needsClear = false;
    }
    renderer.autoClear = false;
    const geo = this.stampMesh.geometry;
    for (let start = 0; start < this.queue.length; start += CHUNK) {
      const n = Math.min(CHUNK, this.queue.length - start);
      for (let i = 0; i < n; i++) this.writeStamp(i, this.queue[start + i]);
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
      geo.setDrawRange(0, n * 18);
      renderer.render(this.stampScene, this.stampCam);
    }
    this.queue.length = 0;
    renderer.autoClear = prevAuto;
    renderer.setRenderTarget(prevTarget);
  }
}
