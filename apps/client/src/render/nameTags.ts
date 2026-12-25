import * as THREE from "three";
import type { ViewMode } from "../prefs";

/** Names floating over the other drivers' cars. */
export class NameTags {
  readonly group = new THREE.Group();
  private tags: { sprite: THREE.Sprite; car: THREE.Object3D; aspect: number }[] = [];

  clear(): void {
    for (const { sprite } of this.tags) {
      sprite.material.map?.dispose();
      sprite.material.dispose();
    }
    this.tags = [];
    this.group.clear();
  }

  add(name: string, car: THREE.Object3D): void {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;
    const font = '700 40px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.font = font;
    canvas.width = Math.ceil(ctx.measureText(name).width) + 40;
    canvas.height = 60;
    ctx.font = font;
    ctx.fillStyle = "rgba(29, 34, 48, 0.72)";
    ctx.beginPath();
    ctx.roundRect(0, 0, canvas.width, canvas.height, 22);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.textBaseline = "middle";
    ctx.fillText(name, 20, 32);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, transparent: true, fog: false, toneMapped: false }));
    sprite.renderOrder = 10;
    this.group.add(sprite);
    this.tags.push({ sprite, car, aspect: canvas.width / canvas.height });
  }

  /** For a camera that comes close and goes far: names always look the same size. */
  updateFor(camera: THREE.PerspectiveCamera): void {
    const perMetre = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    for (const { sprite, car, aspect } of this.tags) {
      const h = camera.position.distanceTo(car.position) * perMetre * 0.034;
      sprite.scale.set(h * aspect, h, 1);
      sprite.position.set(car.position.x, 2.9 + h / 2, car.position.z);
    }
  }

  update(view: ViewMode): void {
    const top = view === "top";
    const h = top ? 1.7 : 0.75;
    for (const { sprite, car, aspect } of this.tags) {
      sprite.scale.set(h * aspect, h, 1);
      // Above the car on the screen: up in the air from behind, "north" of it from the top.
      sprite.position.set(car.position.x, top ? 4 : 3.4, car.position.z - (top ? 4 : 0));
    }
  }
}
