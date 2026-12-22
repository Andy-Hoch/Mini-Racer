import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { std } from "./util";

/** Small helpers for building low-poly decoration and merging it into few draw calls. */
export type Rng = () => number;
const PI = Math.PI;

export const TOY = [0xe8452c, 0xf2b134, 0x2d6cdf, 0x3f9b4b, 0xf28c28, 0x9b59d0];
export const pickOf = <T,>(rng: Rng, list: T[]) => list[Math.floor(rng() * list.length)];

const mats = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: number, opts: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const key = `${color}|${JSON.stringify(opts)}`;
  let m = mats.get(key);
  if (!m) mats.set(key, (m = std(color, opts)));
  return m;
}

/** Tiny builder: parts in the scene's own frame (x forward, y up, z sideways). */
export class Kit {
  readonly g = new THREE.Group();
  add(geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, ry = 0, opts: THREE.MeshStandardMaterialParameters = {}, rx = 0, rz = 0): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat(color, opts));
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    this.g.add(m);
    return m;
  }
  box(w: number, h: number, d: number, color: number, x: number, z: number, y = 0, ry = 0) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y + h / 2, z, ry);
  }
  cyl(r: number, h: number, color: number, x: number, z: number, y = 0, opts: THREE.MeshStandardMaterialParameters = {}, seg = 10) {
    return this.add(new THREE.CylinderGeometry(r, r, h, seg), color, x, y + h / 2, z, 0, opts);
  }
  /** A cylinder lying on its side along `ry`. */
  log(r: number, len: number, color: number, x: number, z: number, ry: number, seg = 8) {
    return this.add(new THREE.CylinderGeometry(r, r, len, seg), color, x, r, z, ry, {}, 0, PI / 2);
  }
  ball(r: number, color: number, x: number, y: number, z: number, opts: THREE.MeshStandardMaterialParameters = {}) {
    return this.add(new THREE.IcosahedronGeometry(r, 1), color, x, y, z, 0, opts);
  }
  cone(r: number, h: number, color: number, x: number, z: number, y = 0, seg = 8) {
    return this.add(new THREE.ConeGeometry(r, h, seg), color, x, y + h / 2, z);
  }
  /** Ring lying flat. */
  ring(r: number, tube: number, color: number, x: number, z: number, y = 0, seg = 28) {
    return this.add(new THREE.TorusGeometry(r, tube, 6, seg), color, x, y, z, 0, {}, PI / 2);
  }
  /** A painted sheet lying on the floor. */
  sheet(w: number, d: number, px: number, paint: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, x = 0, z = 0, ry = 0, y = 0.02) {
    const c = document.createElement("canvas");
    c.width = px;
    c.height = Math.round((px * d) / w);
    paint(c.getContext("2d")!, c.width, c.height);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-PI / 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
    m.position.set(x, y, z);
    m.rotation.y = ry;
    this.g.add(m);
    return m;
  }
}

/** A mesh's geometry in the root's frame, reduced to position + normal + colour. */
function flattened(mesh: THREE.Mesh, color: THREE.Color): THREE.BufferGeometry {
  const src = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  src.applyMatrix4(mesh.matrixWorld);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", src.getAttribute("position"));
  g.setAttribute("normal", src.getAttribute("normal"));
  const n = src.getAttribute("position").count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) color.toArray(col, i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return g;
}

/** Everything opaque in a model as a single geometry with vertex colours. */
export function bakeGeometry(model: THREE.Object3D): THREE.BufferGeometry {
  model.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) parts.push(flattened(m, (m.material as THREE.MeshStandardMaterial).color));
  });
  return mergeGeometries(parts);
}

/**
 * Merges many still models into a handful of meshes: solid parts by finish
 * (matte or metal) with vertex colours; see-through parts by opacity; painted
 * sheets stay separate.
 */
export function bakeStill(models: THREE.Object3D[]): THREE.Group {
  const out = new THREE.Group();
  const buckets = new Map<string, { parts: THREE.BufferGeometry[]; opts: THREE.MeshStandardMaterialParameters }>();
  for (const model of models) {
    model.updateMatrixWorld(true);
    const keep: THREE.Mesh[] = [];
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mt = m.material as THREE.MeshStandardMaterial;
      if (mt.map) {
        keep.push(m);
        return;
      }
      const metal = mt.metalness > 0.25;
      const opacity = mt.transparent ? Math.round(mt.opacity * 4) / 4 : 1;
      const key = `${metal}|${opacity}`;
      let b = buckets.get(key);
      if (!b) {
        const see = opacity < 1 ? { transparent: true, opacity, depthWrite: false } : {};
        buckets.set(key, (b = { parts: [], opts: { roughness: metal ? 0.3 : 0.75, metalness: metal ? 0.5 : 0, ...see } }));
      }
      b.parts.push(flattened(m, mt.color));
    });
    for (const m of keep) {
      const flat = new THREE.Mesh(m.geometry, m.material);
      m.matrixWorld.decompose(flat.position, flat.quaternion, flat.scale);
      flat.receiveShadow = true;
      out.add(flat);
    }
  }
  for (const { parts, opts } of buckets.values()) {
    const mesh = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, ...opts }));
    mesh.castShadow = !opts.transparent;
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  return out;
}
