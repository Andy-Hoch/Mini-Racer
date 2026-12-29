import * as THREE from "three";
import type { Track } from "@mini-racer/sim";

/**
 * What the fans painted on the tarmac of the Eifel-Schleife the night before.
 * Drawn out along the road, so it can be read at speed. Only the look.
 */

const WORDS: [text: string, color: string][] = [
  ["GAS!", "#f7f5ee"],
  ["♥ EIFEL ♥", "#ff9a8a"],
  ["HALLO MAMA", "#f7f5ee"],
  ["LOS! LOS!", "#ffd94a"],
  ["OMA IST SCHNELLER", "#f7f5ee"],
  ["NICHT BREMSEN", "#8fd3ff"],
  ["GRÜNE HÖLLE", "#9be08a"],
  ["WALDMEISTER", "#f7f5ee"],
  ["NOCH 6 KM", "#ffd94a"],
  ["MUTIG!", "#ff9a8a"],
];

/** Where on the lap (0..1), and which of them. In corners nobody could read it. */
const SPOTS: [t: number, word: number][] = [
  [0.02, 3], [0.09, 0], [0.142, 8], [0.205, 6], [0.262, 1], [0.305, 5], [0.352, 2], [0.43, 7], [0.505, 9],
  [0.55, 4], [0.592, 0], [0.672, 1], [0.725, 6], [0.79, 2], [0.84, 3], [0.905, 5], [0.955, 4],
];

const textures = new Map<number, THREE.CanvasTexture>();

function painted(word: number): THREE.CanvasTexture {
  let tex = textures.get(word);
  if (tex) return tex;
  const [text, color] = WORDS[word];
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = color;
  g.textAlign = "center";
  g.textBaseline = "middle";
  // Long lines in two rows.
  const cut = text.length > 10 ? text.lastIndexOf(" ") : -1;
  const rows = cut > 0 ? [text.slice(0, cut), text.slice(cut + 1)] : [text];
  rows.forEach((row, i) => {
    let size = rows.length > 1 ? 118 : 190;
    do g.font = `900 ${size}px "Arial Black", Arial, sans-serif`;
    while (g.measureText(row).width > 490 && (size -= 4) > 20);
    g.fillText(row, 256, rows.length > 1 ? 66 + i * 126 : 132);
  });
  // Worn by thousands of tyres.
  g.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 1500; i++) {
    const [a, b] = [Math.sin(i * 12.9898) * 43758.5453, Math.sin(i * 78.233) * 12543.123];
    g.globalAlpha = 0.25 + 0.5 * (i % 3) * 0.5;
    g.fillRect((a - Math.floor(a)) * 512, (b - Math.floor(b)) * 256, 1.5 + (i % 4), 4 + (i % 9));
  }
  tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  textures.set(word, tex);
  return tex;
}

/** `y`: height of the painted road surface. */
export function buildGraffiti(t: Track, y: number): THREE.Group {
  const g = new THREE.Group();
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  for (const [at, word] of SPOTS) {
    const i = Math.floor(at * t.count);
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: painted(word), transparent: true, opacity: 0.8, roughness: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
    mesh.scale.set(t.hw[i] * 1.7, 1, 15);
    mesh.position.set(t.xs[i], y, -t.ys[i]);
    mesh.rotation.y = Math.atan2(t.ty[i], t.tx[i]) - Math.PI / 2;
    mesh.receiveShadow = true;
    g.add(mesh);
  }
  return g;
}
