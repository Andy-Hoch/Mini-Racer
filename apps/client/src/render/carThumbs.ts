import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { NO_TUNING, type CarShape, type CarTuning } from "@mini-racer/sim";
import { buildCarModel, disposeProfiles } from "./carModel";

/** Grey primer on cars you do not own yet (same as in the workshop). */
const PRIMER = 0xa3a9b1;
const W = 320;
const H = 200;

export interface ThumbRequest {
  shape: CarShape;
  color: number;
  tuning: CarTuning;
  owned: boolean;
}

const cache = new Map<string, string>();

function keyOf(r: ThumbRequest): string {
  const t = r.owned ? r.tuning : NO_TUNING;
  return JSON.stringify([r.shape, r.owned ? r.color : PRIMER, t.engine, t.gearbox, t.tires]);
}

/** A picture of the car if it was rendered before, else null. */
export function cachedThumb(r: ThumbRequest): string | null {
  return cache.get(keyOf(r)) ?? null;
}

/**
 * Renders the detailed workshop model of each car into a small picture, three
 * quarters from the front. One short-lived renderer does all of them and is
 * thrown away afterwards, so the race behind the menu is not slowed down.
 */
export async function renderThumbs(list: ThumbRequest[]): Promise<string[]> {
  const todo = list.filter((r) => !cache.has(keyOf(r)));
  if (todo.length) {
    // Let the menu appear first.
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    const canvas = document.createElement("canvas");
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(W, H, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.55;
    pmrem.dispose();
    scene.add(new THREE.HemisphereLight(0xfff6e6, 0x4a4036, 1.4));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(4, 9, 6);
    scene.add(key);
    const cam = new THREE.PerspectiveCamera(28, W / H, 0.1, 200);
    for (const r of todo) {
      const model = buildCarModel(r.shape, r.owned ? r.color : PRIMER, r.owned ? r.tuning : NO_TUNING, "showroom");
      // Turn the car so its nose points to the lower left, like on a showroom poster.
      model.group.rotation.y = -0.6;
      scene.add(model.group);
      const box = new THREE.Box3().setFromObject(model.group);
      const centre = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const fit = Math.max(size.x * 0.62, size.z, size.y * 1.6);
      const dist = (fit / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))) * 1.15;
      cam.position.set(centre.x + dist * 0.12, centre.y + dist * 0.55, centre.z + dist * 0.83);
      cam.lookAt(centre);
      renderer.render(scene, cam);
      cache.set(keyOf(r), canvas.toDataURL("image/png"));
      scene.remove(model.group);
      disposeProfiles(model);
      model.dispose();
    }
    scene.environment?.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
  return list.map((r) => cache.get(keyOf(r)) ?? "");
}
