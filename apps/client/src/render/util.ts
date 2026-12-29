import * as THREE from "three";
import { EXTREME_LENGTH, type Track } from "@mini-racer/sim";

/**
 * Sim space is 2D with y pointing north. Three.js is y-up, so sim (x, y)
 * maps to (x, height, -y). With that mapping a sim heading θ equals
 * `rotation.y = θ` on a model whose nose points along +x.
 */
export function toV3(x: number, y: number, h = 0, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(x, h, -y);
}

export function std(color: number, opts: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, flatShading: true, ...opts });
}

export function shadowed<T extends THREE.Object3D>(o: T, cast = true, receive = true): T {
  o.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.castShadow = cast;
      c.receiveShadow = receive;
    }
  });
  return o;
}

/** Side of a region (see regions). */
const REGION = 240;

/**
 * Splits things on a huge track by region, one list each. Every list becomes
 * its own mesh, so what is far away is not drawn at all. Ordinary tracks stay
 * in one piece: fewer meshes are worth more there.
 */
export function regions<T>(t: Track, items: T[], at: (item: T) => { x: number; y: number }): T[][] {
  if (t.length < EXTREME_LENGTH) return items.length ? [items] : [];
  const out = new Map<string, T[]>();
  for (const item of items) {
    const { x, y } = at(item);
    const key = `${Math.floor(x / REGION)}:${Math.floor(y / REGION)}`;
    const list = out.get(key);
    if (list) list.push(item);
    else out.set(key, [item]);
  }
  return [...out.values()];
}
