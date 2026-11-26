import * as THREE from "three";

/**
 * Looks straight down and follows a position. It never rotates:
 * north is always up on screen, only the car turns.
 */
export class FollowCamera {
  readonly camera: THREE.PerspectiveCamera;
  private x = 0;
  private y = 0;
  private height = 70;
  private shake = 0;
  /**
   * Camera height multiplier. The camera looks straight down from
   * (92 + speed) · zoom metres; with the 36° field of view that shows about
   * 0.65 · height metres from top to bottom of a landscape screen.
   */
  zoom = 0.75;

  constructor() {
    this.camera = new THREE.PerspectiveCamera(36, 1, 5, 2000);
    this.camera.up.set(0, 0, -1);
  }

  snap(x: number, y: number): void {
    this.x = x;
    this.y = y;
  }

  bump(strength: number): void {
    this.shake = Math.min(1.2, this.shake + strength);
  }

  update(tx: number, ty: number, vx: number, vy: number, dt: number): void {
    const speed = Math.hypot(vx, vy);
    // Look ahead in the direction of travel so you see what's coming.
    const lead = Math.min(0.55, 18 / Math.max(speed, 1));
    const gx = tx + vx * lead;
    const gy = ty + vy * lead;
    const k = 1 - Math.exp(-4.5 * dt);
    this.x += (gx - this.x) * k;
    this.y += (gy - this.y) * k;
    const targetH = (92 + speed) * this.zoom;
    this.height += (targetH - this.height) * (1 - Math.exp(-1.5 * dt));

    let sx = 0;
    let sy = 0;
    if (this.shake > 0.001) {
      sx = (Math.random() - 0.5) * this.shake * 2.2;
      sy = (Math.random() - 0.5) * this.shake * 2.2;
      this.shake *= Math.exp(-7 * dt);
    }
    this.camera.position.set(this.x + sx, this.height, -(this.y + sy));
    this.camera.lookAt(this.x + sx, 0, -(this.y + sy));
  }

  get target(): { x: number; y: number } {
    return { x: this.x, y: this.y };
  }

  resize(w: number, h: number): void {
    this.camera.aspect = w / h;
    // Keep a similar amount of world visible on portrait screens.
    this.camera.fov = w < h ? 52 : 36;
    this.camera.updateProjectionMatrix();
  }
}
