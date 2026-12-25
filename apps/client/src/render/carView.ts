import * as THREE from "three";
import { lerp, lerpAngle, NO_TUNING, type CarShape, type CarTuning, type Racer } from "@mini-racer/sim";
import { BodySway } from "./bodySway";
import { makeCutaway } from "./cutaway";
import { buildCarModel, type CarModel } from "./carModel";

/** Debug switches (lil-gui, key G). */
export const debugView = { hitboxes: false };

/** Race model of a car (the simple variant), with its visible tuning. Nose along +x. */
export class CarView {
  readonly group: THREE.Group;
  private model: CarModel;
  private flameT = Math.random() * 10;
  private hitbox: THREE.LineLoop | null = null;
  private sway = new BodySway();

  constructor(shape: CarShape, color: number, tuning: CarTuning = NO_TUNING) {
    this.model = buildCarModel(shape, color, tuning, "race");
    this.group = this.model.group;
  }

  /** Interpolated pose between the last two sim ticks; `dt` (seconds, 0 while paused) moves the springs. */
  update(r: Racer, alpha: number, dt: number): void {
    const x = lerp(r.prev.x, r.state.x, alpha);
    const y = lerp(r.prev.y, r.state.y, alpha);
    const h = lerpAngle(r.prev.heading, r.state.heading, alpha);
    this.group.position.set(x, 0, -y);
    this.group.rotation.y = h;
    this.showHitbox(r);
    const steer = r.input.steer * 0.35;
    for (const w of this.model.frontWheels) w.rotation.y += (steer - w.rotation.y) * 0.3;
    // Tips out of the corner and bounces back: pure decoration, the wheels and the hitbox stay put.
    this.sway.update(r.state, r.input.steer, dt);
    this.model.body.rotation.x = this.sway.angle;
    // Tempo level 5: flames flicker while on the throttle.
    if (this.model.flames.length) {
      this.flameT += 0.35;
      const on = r.input.throttle;
      for (const f of this.model.flames) {
        f.visible = on;
        if (on) f.scale.y = (f.userData.baseY ??= f.scale.y) * (0.75 + 0.45 * Math.abs(Math.sin(this.flameT * 1.7 + f.id)));
      }
    }
  }

  /** Outline of the collision box, when switched on in the debug panel. */
  private showHitbox(r: Racer): void {
    if (!debugView.hitboxes) {
      if (this.hitbox) this.hitbox.visible = false;
      return;
    }
    if (!this.hitbox) {
      const { halfL: l, halfW: w, offX: o } = r.state;
      const pts = [
        [o + l, w],
        [o + l, -w],
        [o - l, -w],
        [o - l, w],
      ].map(([x, z]) => new THREE.Vector3(x, 0.12, z));
      this.hitbox = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xff2bd6, depthTest: false }));
      this.hitbox.renderOrder = 5;
      this.group.add(this.hitbox);
    }
    this.hitbox.visible = true;
  }

  /** Lets this car open up where it hides the player's car (chase view). */
  makeCutaway(): void {
    // Own copies: all cars share glass and rubber, and the player's car has to stay whole.
    const copies = new Map<THREE.Material, THREE.Material>();
    this.swaps = [];
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const src = m.material as THREE.Material;
      let c = copies.get(src);
      if (!c) copies.set(src, (c = src.clone()));
      m.material = c;
      this.swaps.push({ mesh: m, whole: src, open: c });
    });
    this.ownMats.push(...copies.values());
    makeCutaway(this.group);
  }

  /** Split screen: after `makeCutaway`, whether the car may open up in the picture drawn next. */
  setCutaway(on: boolean): void {
    for (const s of this.swaps) s.mesh.material = on ? s.open : s.whole;
  }
  private swaps: { mesh: THREE.Mesh; whole: THREE.Material; open: THREE.Material }[] = [];

  /** Materials made for this car alone, freed with it. */
  private ownMats: THREE.Material[] = [];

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
        this.ownMats.push(g);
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
    if (this.hitbox) {
      this.hitbox.geometry.dispose();
      (this.hitbox.material as THREE.Material).dispose();
    }
    for (const m of this.ownMats) m.dispose();
    this.model.dispose();
  }
}
