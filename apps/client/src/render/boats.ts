import * as THREE from "three";
import { Kit } from "./kit";

/** Boats for the harbour and the sea, 8 m long (x towards the bow). */
const PI = Math.PI;

/** A hull 8 m long with a pointed bow (x forward). */
function hull(k: Kit, color: number, h: number): void {
  const s = new THREE.Shape();
  s.moveTo(-4, -1.15);
  s.lineTo(1, -1.25);
  s.quadraticCurveTo(3.2, -0.9, 4.1, 0);
  s.quadraticCurveTo(3.2, 0.9, 1, 1.25);
  s.lineTo(-4, 1.15);
  k.add(new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 4 }).rotateX(-PI / 2), color, 0, 0, 0);
}

export const BOATS: (() => THREE.Group)[] = [
  // Motor yacht with two decks.
  () => {
    const k = new Kit();
    hull(k, 0xffffff, 1);
    k.box(6.6, 0.1, 1.9, 0xc9a06a, -0.4, 0, 1);
    k.box(4.2, 0.8, 1.7, 0xf7f9fb, -0.6, 0, 1.05);
    k.box(4.3, 0.35, 1.74, 0x2f4555, -0.6, 0, 1.3);
    k.box(2.6, 0.6, 1.4, 0xf7f9fb, -0.9, 0, 1.85);
    k.box(2.65, 0.25, 1.44, 0x2f4555, -0.9, 0, 2.05);
    k.box(0.12, 0.9, 0.8, 0xf7f9fb, -1.6, 0, 2.45);
    return k.g;
  },
  // Sailing boat, sails down.
  () => {
    const k = new Kit();
    hull(k, 0xf4f1ea, 0.8);
    k.box(6.2, 0.08, 1.7, 0xb98a55, -0.3, 0, 0.8);
    k.box(2.2, 0.45, 1.1, 0xffffff, 0.2, 0, 0.85);
    k.cyl(0.07, 8, 0xe6e8ea, 0.6, 0, 0.8, {}, 6);
    k.box(3.2, 0.28, 0.28, 0x2456a6, -1, 0, 1.9);
    return k.g;
  },
  // Wooden runabout.
  () => {
    const k = new Kit();
    hull(k, 0x8c4a26, 0.7);
    k.box(5.4, 0.08, 1.6, 0xb5703c, -0.2, 0, 0.7);
    k.box(1.5, 0.3, 1.3, 0xf4f1ea, -1.4, 0, 0.75);
    k.box(0.2, 0.55, 1.3, 0xbfe0ea, 0.4, 0, 0.78);
    return k.g;
  },
];

/** A sailing boat under sail. */
const sailing = (hullColor: number, sail: number, jib: number) => () => {
  const k = new Kit();
  hull(k, hullColor, 0.8);
  k.box(5.6, 0.08, 1.6, 0xc9a06a, -0.4, 0, 0.8);
  k.box(1.8, 0.4, 1, 0xf7f9fb, 0.2, 0, 0.85);
  k.cyl(0.07, 9, 0xe6e8ea, 0.7, 0, 0.8, {}, 6);
  const cloth = (points: [number, number][], color: number, turn: number) => {
    const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    k.add(new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false }), color, 0.65, 0, 0, turn);
  };
  cloth([[0, 1.9], [-3.7, 1.9], [0, 9.5]], sail, 0.28);
  cloth([[0.2, 1.5], [3.1, 1.2], [0.2, 8]], jib, -0.2);
  return k.g;
};

/** Boats under sail, for the open sea. */
export const SAILS = [sailing(0xffffff, 0xffffff, 0xf47a1c), sailing(0x2456a6, 0xfdf6e8, 0xfdf6e8), sailing(0xf4f1ea, 0xf47a1c, 0xffffff)];
