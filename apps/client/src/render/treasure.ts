import * as THREE from "three";
import { deadEndAt, type Racer, type Track } from "@mini-racer/sim";

const RADIUS = 1.1;
/** Seconds the coin takes to grow into view, and to fly off once it is found. */
const APPEAR = 0.5;
const LEAVE = 0.7;

/**
 * The coin at the end of a blind alley: it turns, floats a little, and flies off
 * when it is found. It only shows to those who have turned in: from above it
 * would otherwise give itself away from the road.
 */
export class TreasureView {
  private group = new THREE.Group();
  private coins: THREE.Group[];
  private last = 0;
  /** 0..1: how much of it has come into view, and how far it has flown off. */
  private shown = 0;
  private gone = 0;

  constructor(
    private scene: THREE.Scene,
    private track: Track,
  ) {
    const gold = new THREE.MeshStandardMaterial({ color: 0xffc928, roughness: 0.3, metalness: 0.35, emissive: 0xc07800, emissiveIntensity: 0.6 });
    const dark = new THREE.MeshStandardMaterial({ color: 0xd9901a, roughness: 0.45, metalness: 0.3, emissive: 0x6a3a00, emissiveIntensity: 0.4 });
    const disc = new THREE.CylinderGeometry(RADIUS, RADIUS, 0.22, 36).rotateX(Math.PI / 2);
    const rim = new THREE.TorusGeometry(RADIUS, 0.13, 10, 36);
    const star = new THREE.ExtrudeGeometry(starShape(RADIUS * 0.62), { depth: 0.34, bevelEnabled: false }).translate(0, 0, -0.17);
    this.coins = track.deadEnds.map(({ def: { treasure: [x, y] } }) => {
      const coin = new THREE.Group();
      coin.add(new THREE.Mesh(disc, gold), new THREE.Mesh(rim, dark), new THREE.Mesh(star, dark));
      for (const m of coin.children) m.castShadow = true;
      coin.position.set(x, 0, -y);
      this.group.add(coin);
      return coin;
    });
    scene.add(this.group);
  }

  /** `me`: whoever is looking for it. `now` in seconds. */
  update(now: number, me: Racer): void {
    const dt = Math.min(0.1, now - this.last);
    this.last = now;
    if (me.treasure) {
      const near = deadEndAt(this.track, me.state.x, me.state.y) !== null;
      this.shown = Math.max(0, Math.min(1, this.shown + (near ? dt : -dt) / APPEAR));
      this.gone = 0;
    } else this.gone = Math.min(1, this.gone + dt / LEAVE);
    const { shown, gone } = this;
    this.group.visible = shown > 0 && gone < 1;
    if (!this.group.visible) return;
    for (const c of this.coins) {
      c.rotation.y = now * 2.4 + gone * 14;
      c.position.y = RADIUS + 0.45 + Math.sin(now * 2.2) * 0.14 + gone * 5;
      c.scale.setScalar(Math.max(0.001, shown * (1 - gone * gone)));
    }
  }

  remove(): void {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
  }
}

function starShape(r: number): THREE.Shape {
  const s = new THREE.Shape();
  for (let k = 0; k < 10; k++) {
    const a = Math.PI / 2 + (k * Math.PI) / 5;
    const d = k % 2 ? r * 0.45 : r;
    if (k === 0) s.moveTo(Math.cos(a) * d, Math.sin(a) * d);
    else s.lineTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  s.closePath();
  return s;
}
