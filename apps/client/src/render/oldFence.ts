import * as THREE from "three";
import { mulberry32, type Track } from "@mini-racer/sim";
import { OLD_WOOD, oldFenceLayout } from "./oldFenceLayout";
import { regions } from "./util";

/** The rotting wooden fences along old side roads (see oldFenceLayout). */
export function buildOldFences(t: Track): THREE.Group {
  const g = new THREE.Group();
  const rng = mulberry32(2002);
  const wood = OLD_WOOD.map((c) => new THREE.Color(c));
  const box = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const place = new THREE.Vector3();
  const size = new THREE.Vector3();
  for (const pieces of regions(t, oldFenceLayout(t.wallRuns, rng), (p) => p)) {
    const mesh = new THREE.InstancedMesh(box, material, pieces.length);
    pieces.forEach((p, k) => {
      turn.setFromEuler(euler.set(-p.lean, p.angle, p.slope, "YZX"));
      matrix.compose(place.set(p.x, p.z, -p.y), turn, size.set(p.len, p.h, p.depth));
      mesh.setMatrixAt(k, matrix);
      mesh.setColorAt(k, wood[p.color].clone().offsetHSL(0, 0, (rng() - 0.5) * 0.08));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  }
  return g;
}
