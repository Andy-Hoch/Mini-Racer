import * as THREE from "three";
import { slipSpeed, type Racer } from "@mini-racer/sim";

const MAX = 6000;
const Y = new THREE.Vector3(0, 1, 0);

/** Ring buffer of dark quads left behind the rear wheels while sliding. */
export class Skidmarks {
  readonly mesh: THREE.InstancedMesh;
  private next = 0;
  private last = new Map<number, { l: THREE.Vector2; r: THREE.Vector2 } | null>();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor() {
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x1b1b1b,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.frustumCulled = false;
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < MAX; i++) this.mesh.setMatrixAt(i, this.m);
    this.mesh.renderOrder = 1;
  }

  clear(): void {
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < MAX; i++) this.mesh.setMatrixAt(i, this.m);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.last.clear();
  }

  private segment(a: THREE.Vector2, b: THREE.Vector2): void {
    const len = a.distanceTo(b);
    if (len < 0.05 || len > 4) return;
    this.q.setFromAxisAngle(Y, Math.atan2(b.y - a.y, b.x - a.x));
    this.p.set((a.x + b.x) / 2, 0.035, -(a.y + b.y) / 2);
    this.s.set(len + 0.05, 1, 0.32);
    this.m.compose(this.p, this.q, this.s);
    this.mesh.setMatrixAt(this.next, this.m);
    this.next = (this.next + 1) % MAX;
  }

  /** Call once per sim tick. */
  update(racers: Racer[]): void {
    let changed = false;
    for (const r of racers) {
      const st = r.state;
      const speed = Math.hypot(st.vx, st.vy);
      const sliding = speed > 5 && (Math.abs(slipSpeed(st)) > 5 || (r.input.brake && speed > 8));
      if (!sliding) {
        this.last.set(r.id, null);
        continue;
      }
      const c = Math.cos(st.heading);
      const s = Math.sin(st.heading);
      const back = -1.25;
      const side = 0.8;
      const l = new THREE.Vector2(st.x + c * back - s * side, st.y + s * back + c * side);
      const rr = new THREE.Vector2(st.x + c * back + s * side, st.y + s * back - c * side);
      const prev = this.last.get(r.id);
      if (prev) {
        this.segment(prev.l, l);
        this.segment(prev.r, rr);
        changed = true;
      }
      this.last.set(r.id, { l, r: rr });
    }
    if (changed) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
