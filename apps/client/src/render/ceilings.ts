import * as THREE from "three";
import { lerp, propExtent, PROP_ROOFS, type Path, type Track } from "@mini-racer/sim";
import type { CeilingPoint } from "./chaseCamera";
import { tunnelCeilings } from "./tunnel";

const LOWEST = 3;
const HIGHEST = 14;

/**
 * Finds everything a car drives under (tables, tunnels, the tub...) by looking
 * straight up from the road at the models themselves, so it keeps working when
 * a track or a prop changes. Runs once when a track loads.
 */
export function findCeilings(track: Track, props: THREE.Object3D): CeilingPoint[] {
  const roofed = track.props.filter((p) => PROP_ROOFS[p.kind]);
  const out: CeilingPoint[] = tunnelCeilings(track);
  if (!roofed.length) return out;
  props.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const up = new THREE.Vector3(0, 1, 0);
  const from = new THREE.Vector3();
  const box = new THREE.Box3();

  for (const p of roofed) {
    const reach = propExtent(p.kind, p.scale) + 12;
    // Scattered decoration is instanced and never spans the road.
    const meshes = props.children.filter((o) => {
      if (!(o as THREE.Mesh).isMesh || (o as THREE.InstancedMesh).isInstancedMesh) return false;
      box.setFromObject(o);
      return box.max.y > LOWEST && box.distanceToPoint(from.set(p.x, box.max.y, -p.y)) < reach;
    });
    const scan = (path: Path) => {
      const last = path.closed ? path.count : path.count - 1;
      for (let i = 0; i < last; i++) {
        if (Math.hypot(path.xs[i] - p.x, path.ys[i] - p.y) > reach) continue;
        const j = (i + 1) % path.count;
        let height = Infinity;
        // Quarter steps between samples, so thin lintels are not missed.
        for (let q = 0; q < 1; q += 0.25) {
          for (const side of [-0.6, -0.3, 0, 0.3, 0.6]) {
            const off = side * path.hw[i];
            const x = lerp(path.xs[i], path.xs[j], q) + path.nx[i] * off;
            const y = lerp(path.ys[i], path.ys[j], q) + path.ny[i] * off;
            ray.set(from.set(x, 0.3, -y), up);
            ray.far = HIGHEST;
            for (const hit of ray.intersectObjects(meshes, false)) {
              if (hit.point.y > LOWEST) height = Math.min(height, hit.point.y);
            }
          }
        }
        if (height < HIGHEST) out.push({ x: path.xs[i], y: path.ys[i], height });
      }
    };
    scan(track);
    track.shortcuts.forEach(scan);
  }
  return out;
}
