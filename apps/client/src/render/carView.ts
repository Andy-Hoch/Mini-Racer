import * as THREE from "three";
import { lerp, lerpAngle, slipSpeed, type CarShape, type Racer } from "@mini-racer/sim";
import { std } from "./util";

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 10);
const CONE = new THREE.ConeGeometry(1, 1, 8);
const SPHERE = new THREE.IcosahedronGeometry(1, 1);

const DARK = std(0x1e1f24);
const GLASS = std(0x26334a, { roughness: 0.3, metalness: 0.2 });
const WHITE = std(0xf5f3ee);
const HEAD = std(0xfff2b0, { emissive: 0xfff2b0, emissiveIntensity: 0.4 });
const TAIL = std(0xd8322a, { emissive: 0xd8322a, emissiveIntensity: 0.3 });

function box(
  mat: THREE.Material,
  [x, y, z]: [number, number, number],
  [sx, sy, sz]: [number, number, number],
): THREE.Mesh {
  const m = new THREE.Mesh(BOX, mat);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  return m;
}

interface Dim {
  L: number;
  W: number;
  H: number;
  wheel: number;
}

const DIMS: Record<CarShape, Dim> = {
  hatch: { L: 3.9, W: 1.9, H: 0.75, wheel: 0.42 },
  soapbox: { L: 3.0, W: 1.4, H: 0.45, wheel: 0.38 },
  muscle: { L: 4.4, W: 2.0, H: 0.65, wheel: 0.45 },
  truck: { L: 4.8, W: 2.3, H: 1.0, wheel: 0.55 },
  icecream: { L: 4.2, W: 2.0, H: 1.5, wheel: 0.45 },
  rocket: { L: 4.4, W: 1.6, H: 0.55, wheel: 0.4 },
};

/** Low-poly toy car. The model's nose points along +x, its left side along -z. */
export class CarView {
  readonly group = new THREE.Group();
  private body = new THREE.Group();
  private frontWheels: THREE.Object3D[] = [];
  private bodyMat: THREE.MeshStandardMaterial;

  constructor(shape: CarShape, color: number) {
    this.bodyMat = std(color, { roughness: 0.55 });
    const d = DIMS[shape];
    const y0 = d.wheel;

    // Wheels.
    for (const sx of [1, -1]) {
      for (const sz of [1, -1]) {
        const pivot = new THREE.Group();
        pivot.position.set(sx * d.L * 0.32, d.wheel, sz * (d.W / 2 - 0.05));
        const w = new THREE.Mesh(CYL, DARK);
        w.rotation.x = Math.PI / 2;
        w.scale.set(d.wheel, 0.38, d.wheel);
        pivot.add(w);
        this.group.add(pivot);
        if (sx === 1) this.frontWheels.push(pivot);
      }
    }

    const b = this.body;
    const mat = this.bodyMat;
    switch (shape) {
      case "hatch":
        b.add(box(mat, [0, y0 + d.H / 2, 0], [d.L, d.H, d.W]));
        b.add(box(GLASS, [-0.35, y0 + d.H + 0.3, 0], [2.0, 0.6, d.W - 0.2]));
        b.add(box(mat, [-0.35, y0 + d.H + 0.62, 0], [1.8, 0.08, d.W - 0.3]));
        break;
      case "soapbox": {
        b.add(box(std(0xb07a45), [0, y0 + d.H / 2, 0], [d.L, d.H, d.W]));
        b.add(box(mat, [d.L / 2 - 0.3, y0 + d.H / 2 + 0.05, 0], [0.6, d.H + 0.1, d.W + 0.05]));
        const helmet = new THREE.Mesh(SPHERE, mat);
        helmet.position.set(-0.3, y0 + d.H + 0.35, 0);
        helmet.scale.setScalar(0.38);
        b.add(helmet);
        const num = new THREE.Mesh(CYL, WHITE);
        num.position.set(0.4, y0 + d.H + 0.01, 0);
        num.scale.set(0.35, 0.02, 0.35);
        b.add(num);
        break;
      }
      case "muscle":
        b.add(box(mat, [0, y0 + d.H / 2, 0], [d.L, d.H, d.W]));
        b.add(box(GLASS, [-0.55, y0 + d.H + 0.25, 0], [1.7, 0.5, d.W - 0.25]));
        b.add(box(WHITE, [0.9, y0 + d.H + 0.005, 0.28], [2.2, 0.02, 0.22]));
        b.add(box(WHITE, [0.9, y0 + d.H + 0.005, -0.28], [2.2, 0.02, 0.22]));
        b.add(box(DARK, [-d.L / 2 + 0.2, y0 + d.H + 0.45, 0], [0.35, 0.08, d.W]));
        b.add(box(DARK, [-d.L / 2 + 0.25, y0 + d.H + 0.2, 0.7], [0.1, 0.45, 0.1]));
        b.add(box(DARK, [-d.L / 2 + 0.25, y0 + d.H + 0.2, -0.7], [0.1, 0.45, 0.1]));
        break;
      case "truck":
        b.add(box(DARK, [0, y0 + 0.2, 0], [d.L, 0.4, d.W - 0.2]));
        b.add(box(mat, [d.L / 2 - 0.8, y0 + 0.4 + 0.6, 0], [1.6, 1.2, d.W]));
        b.add(box(GLASS, [d.L / 2 - 0.05, y0 + 1.25, 0], [0.12, 0.5, d.W - 0.3]));
        b.add(box(WHITE, [-0.75, y0 + 0.4 + 0.75, 0], [3.0, 1.5, d.W]));
        b.add(box(mat, [-0.75, y0 + 1.15, d.W / 2 + 0.01], [2.6, 0.3, 0.02]));
        b.add(box(mat, [-0.75, y0 + 1.15, -d.W / 2 - 0.01], [2.6, 0.3, 0.02]));
        break;
      case "icecream": {
        b.add(box(WHITE, [0, y0 + d.H / 2, 0], [d.L, d.H, d.W]));
        b.add(box(mat, [0, y0 + 0.3, 0], [d.L + 0.02, 0.35, d.W + 0.02]));
        b.add(box(GLASS, [d.L / 2 - 0.02, y0 + d.H * 0.7, 0], [0.06, 0.5, d.W - 0.3]));
        const cone = new THREE.Mesh(CONE, std(0xd9a35b));
        cone.position.set(-0.4, y0 + d.H + 0.55, 0);
        cone.rotation.z = Math.PI;
        cone.scale.set(0.45, 1.1, 0.45);
        b.add(cone);
        const scoop = new THREE.Mesh(SPHERE, mat);
        scoop.position.set(-0.4, y0 + d.H + 1.25, 0);
        scoop.scale.setScalar(0.6);
        b.add(scoop);
        break;
      }
      case "rocket": {
        b.add(box(mat, [-0.3, y0 + d.H / 2, 0], [d.L - 1.2, d.H, d.W]));
        const nose = new THREE.Mesh(CONE, mat);
        nose.rotation.z = -Math.PI / 2;
        nose.position.set(d.L / 2 - 0.6, y0 + d.H / 2, 0);
        nose.scale.set(d.W / 2, 1.4, d.H * 0.9);
        b.add(nose);
        b.add(box(GLASS, [0.2, y0 + d.H + 0.15, 0], [1.0, 0.3, 0.8]));
        b.add(box(DARK, [-d.L / 2 + 0.6, y0 + d.H + 0.45, 0], [0.7, 0.9, 0.08]));
        b.add(box(DARK, [-d.L / 2 + 0.6, y0 + d.H / 2, d.W / 2 + 0.25], [0.7, 0.08, 0.5]));
        b.add(box(DARK, [-d.L / 2 + 0.6, y0 + d.H / 2, -d.W / 2 - 0.25], [0.7, 0.08, 0.5]));
        const flame = new THREE.Mesh(CONE, std(0xff8a1f, { emissive: 0xff6a00, emissiveIntensity: 1 }));
        flame.rotation.z = Math.PI / 2;
        flame.position.set(-d.L / 2 - 0.25, y0 + d.H / 2, 0);
        flame.scale.set(0.3, 0.7, 0.3);
        b.add(flame);
        break;
      }
    }

    // Lights.
    const front = shape === "rocket" ? null : d.L / 2;
    if (front !== null) {
      for (const sz of [1, -1]) {
        b.add(box(HEAD, [front + 0.01, y0 + 0.35, sz * (d.W / 2 - 0.3)], [0.05, 0.18, 0.32]));
        b.add(box(TAIL, [-d.L / 2 - 0.01, y0 + 0.35, sz * (d.W / 2 - 0.3)], [0.05, 0.16, 0.32]));
      }
    }

    this.group.add(b);
    this.group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
  }

  /** Interpolated pose between the last two sim ticks. */
  update(r: Racer, alpha: number): void {
    const x = lerp(r.prev.x, r.state.x, alpha);
    const y = lerp(r.prev.y, r.state.y, alpha);
    const h = lerpAngle(r.prev.heading, r.state.heading, alpha);
    this.group.position.set(x, 0, -y);
    this.group.rotation.y = h;
    const steer = r.input.steer * 0.35;
    for (const w of this.frontWheels) w.rotation.y += (steer - w.rotation.y) * 0.3;
    // Lean out of the slide a little: pure decoration.
    const roll = Math.max(-0.12, Math.min(0.12, slipSpeed(r.state) * 0.006));
    this.body.rotation.x += (roll - this.body.rotation.x) * 0.2;
  }

  private ghostMats: THREE.Material[] = [];

  /** Turns this car into a see-through ghost (best-lap replay). */
  makeGhost(opacity = 0.38): void {
    const cache = new Map<THREE.Material, THREE.Material>();
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = false;
      m.receiveShadow = false;
      const src = m.material as THREE.Material;
      let g = cache.get(src);
      if (!g) {
        g = src.clone();
        g.transparent = true;
        g.opacity = opacity;
        g.depthWrite = false;
        cache.set(src, g);
        this.ghostMats.push(g);
      }
      m.material = g;
    });
    this.group.renderOrder = 2;
  }

  /** Places the car directly (no sim racer behind it). */
  setPose(x: number, y: number, heading: number): void {
    this.group.position.set(x, 0, -y);
    this.group.rotation.y = heading;
  }

  dispose(): void {
    for (const m of this.ghostMats) m.dispose();
    this.bodyMat.dispose();
  }
}
