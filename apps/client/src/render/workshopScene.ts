import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { NO_TUNING, type CarShape, type CarTuning } from "@mini-racer/sim";
import { buildCarModel, disposeProfiles, type CarModel } from "./carModel";
import { std } from "./util";

/** Primer grey for cars you do not own yet. */
const PRIMER = 0xa3a9b1;

interface Pop {
  obj: THREE.Object3D;
  target: THREE.Vector3;
  t: number;
}

interface Spark {
  mesh: THREE.Mesh;
  v: THREE.Vector3;
  life: number;
}

/**
 * The 3D workshop: a car on a slowly turning turntable in a low-poly garage.
 * Drag to turn the car, scroll to zoom. New tuning parts pop in with sparks.
 */
export class WorkshopScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
  private turntable = new THREE.Group();
  private car: CarModel | null = null;
  private carKey = "";
  private yaw = -0.6;
  private targetYaw: number | null = null;
  private autoSpinPause = 0;
  private dist = 11.5;
  private pops: Pop[] = [];
  private sparks: Spark[] = [];
  private paintAnim: { from: THREE.Color; to: THREE.Color; t: number } | null = null;
  private raf = 0;
  private last = performance.now();
  private drag: { x: number; yaw: number } | null = null;
  private resizeObs: ResizeObserver;
  private sparkGeo = new THREE.BoxGeometry(0.06, 0.06, 0.06);
  private sparkMats = new Map<number, THREE.MeshBasicMaterial>();

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.45;
    pmrem.dispose();
    this.scene.background = new THREE.Color(0x2b2f3a);
    this.scene.fog = new THREE.Fog(0x2b2f3a, 22, 42);
    this.buildRoom();
    this.scene.add(this.turntable);

    canvas.addEventListener("pointerdown", this.onDown);
    window.addEventListener("pointermove", this.onMove);
    window.addEventListener("pointerup", this.onUp);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(canvas);
    this.resize();
    this.raf = requestAnimationFrame(this.frame);
  }

  /** Shows a car. Rebuilds only when shape, tuning or ownership changed; returns the ids of new parts. */
  setCar(shape: CarShape, color: number, tuning: CarTuning, owned: boolean): string[] {
    const key = JSON.stringify([shape, owned ? tuning : NO_TUNING, owned]);
    const sameCar = this.car && this.carKey.startsWith(`["${shape}"`) && key !== this.carKey;
    const before = new Set(sameCar ? this.car!.parts.keys() : []);
    const justBought = !!sameCar && owned && this.carKey.endsWith("false]");
    if (key === this.carKey && this.car) {
      if (!this.paintAnim) this.car.setColor(owned ? color : PRIMER);
      return [];
    }
    if (this.car) {
      this.turntable.remove(this.car.group);
      disposeProfiles(this.car);
      this.car.dispose();
    }
    this.carKey = key;
    this.paintAnim = null;
    this.pops = [];
    this.car = buildCarModel(shape, owned ? color : PRIMER, owned ? tuning : NO_TUNING, "showroom");
    this.turntable.add(this.car.group);
    const fresh = sameCar ? [...this.car.parts.keys()].filter((id) => !before.has(id)) : [];
    // Parts that only changed size count as new too (e.g. bigger stacks).
    if (sameCar) {
      const prev = JSON.parse(this.prevPartsJson || "{}") as Record<string, string>;
      for (const p of this.car.look.parts) {
        const sig = JSON.stringify([p.pos, p.size]);
        if (prev[p.id] && prev[p.id] !== sig && !fresh.includes(p.id)) fresh.push(p.id);
      }
      for (const w of this.car.look.wheels) {
        const sig = JSON.stringify(w);
        if (prev[`wheel:${w.id}`] && prev[`wheel:${w.id}`] !== sig && !fresh.includes(`wheel:${w.id}`)) fresh.push(`wheel:${w.id}`);
      }
    }
    this.prevPartsJson = JSON.stringify(
      Object.fromEntries([
        ...this.car.look.parts.map((p) => [p.id, JSON.stringify([p.pos, p.size])]),
        ...this.car.look.wheels.map((w) => [`wheel:${w.id}`, JSON.stringify(w)]),
      ]),
    );
    for (const f of this.car.flames) f.userData.baseY = f.scale.y;
    if (fresh.length) this.celebrate(fresh);
    if (justBought) {
      // Fresh from the shop: primer grey, then the factory paint is sprayed on.
      this.car.setColor(PRIMER);
      this.paint(color);
    }
    return fresh;
  }
  private prevPartsJson = "";

  /** Paints the car (preview or after buying), with a spray sweep from nose to tail. */
  paint(color: number, animate = true): void {
    if (!this.car) return;
    if (!animate) {
      this.paintAnim = null;
      this.car.setColor(color);
      return;
    }
    const cur = new THREE.Color(this.car.getColor());
    this.paintAnim = { from: cur, to: new THREE.Color(color), t: 0 };
    const A = this.car.look.layout;
    for (let i = 0; i < 40; i++) {
      const x = A.front - (i / 40) * A.L;
      const local = new THREE.Vector3(x, A.top + 0.3 + Math.random() * 0.4, (Math.random() - 0.5) * A.W * 1.2);
      this.spawnSpark(this.car.group.localToWorld(local), color, new THREE.Vector3((Math.random() - 0.5) * 1.5, -1 - Math.random(), (Math.random() - 0.5) * 1.5), 0.4 + (i / 40) * 0.5);
    }
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    this.canvas.removeEventListener("pointerdown", this.onDown);
    window.removeEventListener("pointermove", this.onMove);
    window.removeEventListener("pointerup", this.onUp);
    if (this.car) {
      disposeProfiles(this.car);
      this.car.dispose();
    }
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.userData.room) m.geometry.dispose();
    });
    this.scene.environment?.dispose();
    this.renderer.dispose();
  }

  // ---------- Animation ----------

  /** Turns the new parts towards the camera, pops them in and throws sparks. */
  private celebrate(ids: string[]): void {
    if (!this.car) return;
    const centre = new THREE.Vector3();
    let n = 0;
    for (const id of ids) {
      const obj = this.car.parts.get(id);
      if (!obj) continue;
      centre.add(obj.getWorldPosition(new THREE.Vector3()).sub(this.turntable.position));
      n++;
      const target = obj.scale.clone();
      obj.scale.multiplyScalar(0.01);
      this.pops.push({ obj, target, t: 0 });
    }
    if (!n) return;
    // Local position of the parts (the turntable is at the origin).
    centre.divideScalar(n).applyAxisAngle(new THREE.Vector3(0, 1, 0), -this.yaw);
    const alpha = Math.atan2(-centre.z, centre.x);
    const camAz = Math.atan2(-this.camera.position.z, this.camera.position.x);
    this.targetYaw = camAz - alpha + 0.45;
    this.autoSpinPause = 3;
    window.setTimeout(() => {
      for (const id of ids) {
        const obj = this.car?.parts.get(id);
        if (!obj) continue;
        const p = obj.getWorldPosition(new THREE.Vector3());
        for (let i = 0; i < 14; i++) {
          const v = new THREE.Vector3((Math.random() - 0.5) * 4, 2 + Math.random() * 3, (Math.random() - 0.5) * 4);
          this.spawnSpark(p, i % 3 ? 0xffd23f : 0xff8a1f, v, 0.5 + Math.random() * 0.4);
        }
      }
    }, 260);
  }

  private spawnSpark(at: THREE.Vector3, color: number, v: THREE.Vector3, life: number): void {
    let mat = this.sparkMats.get(color);
    if (!mat) this.sparkMats.set(color, (mat = new THREE.MeshBasicMaterial({ color, transparent: true })));
    const mesh = new THREE.Mesh(this.sparkGeo, mat);
    mesh.position.copy(at);
    this.scene.add(mesh);
    this.sparks.push({ mesh, v, life });
  }

  private frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.step(dt, now / 1000);
    this.renderer.render(this.scene, this.camera);
  };

  /** Advances the animation (also called directly by tests when rAF is throttled). */
  step(dt: number, time = performance.now() / 1000): void {
    // Turntable: ease towards a target, else spin slowly unless the user is dragging.
    if (this.targetYaw !== null) {
      let d = this.targetYaw - this.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * Math.min(1, dt * 4);
      if (Math.abs(d) < 0.01) this.targetYaw = null;
    } else if (!this.drag) {
      this.autoSpinPause -= dt;
      if (this.autoSpinPause <= 0) this.yaw += dt * 0.25;
    }
    this.turntable.rotation.y = this.yaw;

    // Pop-in with a little overshoot.
    for (const p of this.pops) {
      p.t = Math.min(1, p.t + dt / 0.55);
      const t = p.t;
      const s = t >= 1 ? 1 : 1 - Math.cos(t * Math.PI * 2.5) * Math.exp(-t * 5);
      p.obj.scale.copy(p.target).multiplyScalar(Math.max(0.01, s));
    }
    this.pops = this.pops.filter((p) => p.t < 1);

    // Sparks and spray.
    for (const s of this.sparks) {
      s.life -= dt;
      s.v.y -= 9 * dt;
      s.mesh.position.addScaledVector(s.v, dt);
      if (s.mesh.position.y < 0.05) {
        s.mesh.position.y = 0.05;
        s.v.multiplyScalar(0.4);
        s.v.y = Math.abs(s.v.y);
      }
      s.mesh.rotation.x += dt * 8;
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = 1;
      s.mesh.scale.setScalar(Math.max(0.05, Math.min(1, s.life * 3)));
    }
    for (const s of this.sparks) if (s.life <= 0) this.scene.remove(s.mesh);
    this.sparks = this.sparks.filter((s) => s.life > 0);

    // Paint sweep: the colour changes after the spray has passed.
    if (this.paintAnim && this.car) {
      this.paintAnim.t = Math.min(1, this.paintAnim.t + dt / 0.7);
      const c = this.paintAnim.from.clone().lerp(this.paintAnim.to, this.paintAnim.t * this.paintAnim.t);
      this.car.setColor(c.getHex());
      if (this.paintAnim.t >= 1) this.paintAnim = null;
    }

    // Flames on tempo level 5 flicker gently in the showroom.
    if (this.car)
      for (const f of this.car.flames) f.scale.y = (f.userData.baseY as number) * (0.8 + 0.3 * Math.abs(Math.sin(time * 9 + f.id)));

    // Camera on a fixed orbit, looking slightly down at the car.
    const az = 0.95;
    this.camera.position.set(Math.cos(az) * this.dist, this.dist * 0.42, Math.sin(az) * this.dist);
    this.camera.lookAt(0, 0.9, 0);
  }

  // ---------- Input ----------

  private onDown = (e: PointerEvent) => {
    this.drag = { x: e.clientX, yaw: this.yaw };
    this.targetYaw = null;
    this.canvas.setPointerCapture?.(e.pointerId);
  };

  private onMove = (e: PointerEvent) => {
    if (!this.drag) return;
    this.yaw = this.drag.yaw + (e.clientX - this.drag.x) * 0.01;
  };

  private onUp = () => {
    if (!this.drag) return;
    this.drag = null;
    this.autoSpinPause = 2.5;
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.dist = Math.min(18, Math.max(8, this.dist * (e.deltaY > 0 ? 1.08 : 0.92)));
  };

  private resize(): void {
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Keep the whole car in view on narrow screens.
    this.camera.fov = w / h < 1 ? 44 : 32;
    this.camera.updateProjectionMatrix();
  }

  // ---------- Room ----------

  private buildRoom(): void {
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, pos: [number, number, number], rot?: [number, number, number], shadow = true) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(...pos);
      if (rot) m.rotation.set(...rot);
      m.castShadow = shadow;
      m.receiveShadow = true;
      m.userData.room = true;
      this.scene.add(m);
      return m;
    };
    const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

    // Floor and walls.
    add(box(60, 0.2, 60), std(0x4b5060, { roughness: 0.9 }), [0, -0.1, 0], undefined, false);
    const wallMat = new THREE.MeshStandardMaterial({ map: pegboard(), roughness: 0.9 });
    add(box(30, 12, 0.3), wallMat, [-7, 6, 0], [0, Math.PI / 2, 0], false);
    add(box(30, 12, 0.3), std(0x5c6172), [0, 6, -9], undefined, false);

    // Turntable with a hazard ring.
    add(new THREE.CylinderGeometry(4.2, 4.4, 0.25, 24), std(0x2a2d36, { roughness: 0.6, metalness: 0.3 }), [0, 0.12, 0]);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      add(box(0.32, 0.04, 1.0), std(i % 2 ? 0xf2c94c : 0x1e1f24), [Math.cos(a) * 3.95, 0.25, Math.sin(a) * 3.95], [0, -a, 0], false);
    }
    this.turntable.position.y = 0.25;

    // Tyre stack.
    const tyre = new THREE.CylinderGeometry(0.75, 0.75, 0.45, 12);
    const tyreMat = std(0x1e1f24);
    for (let i = 0; i < 4; i++) add(tyre, tyreMat, [-5.4 + (i % 2) * 0.1, 0.23 + i * 0.46, -6.5], [0, i, 0]);
    add(new THREE.CylinderGeometry(0.4, 0.4, 0.47, 10), std(0xb9c0c9, { metalness: 0.5 }), [-5.35, 1.85, -6.5]);

    // Workbench with a red toolbox and tools.
    add(box(4, 0.15, 1.4), std(0xb07a45), [1.5, 1.6, -8]);
    for (const x of [-0.3, 3.3]) for (const z of [-8.5, -7.5]) add(box(0.12, 1.6, 0.12), std(0x3a3f4c), [x, 0.8, z]);
    add(box(1.4, 0.8, 0.7), std(0xd8322a), [0.6, 2.08, -8.1]);
    add(box(1.45, 0.08, 0.75), std(0x8a1f1a), [0.6, 2.5, -8.1]);
    add(box(0.9, 0.08, 0.2), std(0xb9c0c9, { metalness: 0.6, roughness: 0.3 }), [2.4, 1.72, -7.7], [0, 0.3, 0]);
    add(new THREE.CylinderGeometry(0.22, 0.22, 0.5, 10), std(0x3f9b4b), [3.0, 1.93, -8.2]);

    // Wrenches on the wall.
    for (let i = 0; i < 5; i++) {
      add(box(0.12, 0.9 + i * 0.15, 0.06), std(0xb9c0c9, { metalness: 0.6, roughness: 0.3 }), [-6.8, 4 - i * 0.07, -3 + i * 0.5]);
    }
    add(box(0.15, 1.6, 2.6), std(0xf2b134), [-6.8, 6.2, 2.5]);

    // Hanging lamp and lights.
    add(new THREE.CylinderGeometry(0.03, 0.03, 3, 6), std(0x1e1f24), [0, 9.5, 0], undefined, false);
    add(new THREE.ConeGeometry(1.1, 0.8, 12, 1, true), std(0x2d6cdf, { side: THREE.DoubleSide }), [0, 7.8, 0], undefined, false);
    add(new THREE.IcosahedronGeometry(0.28, 1), new THREE.MeshBasicMaterial({ color: 0xfff1c8 }), [0, 7.5, 0], undefined, false);
    const spot = new THREE.SpotLight(0xffe7c2, 70, 22, 0.75, 0.55, 1.2);
    spot.position.set(0, 7.6, 0);
    spot.target.position.set(0, 0, 0);
    spot.castShadow = true;
    spot.shadow.mapSize.set(1024, 1024);
    spot.shadow.bias = -0.0005;
    this.scene.add(spot, spot.target);
    this.scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x3a3226, 0.9));
    const rim = new THREE.DirectionalLight(0x8fb8ff, 0.9);
    rim.position.set(-6, 5, 8);
    this.scene.add(rim);
  }
}

/** Pegboard wall: holes on a grid. */
function pegboard(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#c7a77a";
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = "#7d6446";
  for (let y = 8; y < 256; y += 16)
    for (let x = 8; x < 256; x += 16) {
      ctx.beginPath();
      ctx.arc(x, y, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 2.4);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
