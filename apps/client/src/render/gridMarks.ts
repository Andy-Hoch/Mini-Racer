import * as THREE from "three";
import { gridSlots, type Track, type TrackTheme } from "@mini-racer/sim";

/** Painted just above the road and its lines. */
const Y = 0.034;
const SLOTS = 6;

function textTexture(text: string, color: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = color;
  ctx.font = `900 italic ${text.length > 2 ? 78 : 104}px "Trebuchet MS", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 128, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Formula-1 style grid markings: a box per slot (a bar in front of the car,
 * short bars down both sides), the slot number in front of it and "POLE" for
 * the first one. Colour follows the road style; taped tracks use tape.
 */
export function buildGridMarks(t: Track, th: TrackTheme): THREE.Group {
  const g = new THREE.Group();
  const tape = th.roadStyle === "tape";
  // Asphalt: white paint. Painted mats: their line colour. Taped floors: blue painter's tape, so it shows.
  const color = tape ? 0x4a8fd9 : th.roadStyle === "painted" ? (th.edgeColor ?? 0xf4f1ea) : 0xf2f2ee;
  const css = `#${color.toString(16).padStart(6, "0")}`;
  const mat = new THREE.MeshStandardMaterial({ color, roughness: tape ? 0.8 : 0.6, polygonOffset: true, polygonOffsetFactor: -2 });
  const bar = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const thick = tape ? 0.55 : 0.4;
  const front = 2.9;
  const sideLen = 2.4;

  const put = (x: number, y: number, heading: number, len: number, width: number) => {
    const m = new THREE.Mesh(bar, mat);
    m.position.set(x, Y, -y);
    m.rotation.y = heading;
    m.scale.set(len, 1, width);
    m.receiveShadow = true;
    g.add(m);
  };

  gridSlots(t, SLOTS).forEach((s, k) => {
    const fx = s.x + s.tx * front;
    const fy = s.y + s.ty * front;
    // Front bar across the slot.
    put(fx, fy, s.heading, thick, s.halfLane * 2 + thick);
    // Short side bars running back from its ends.
    for (const side of [1, -1]) {
      const cx = fx - s.tx * (sideLen / 2) + s.nx * side * s.halfLane;
      const cy = fy - s.ty * (sideLen / 2) + s.ny * side * s.halfLane;
      put(cx, cy, s.heading, sideLen, thick);
    }
    // Slot number (or POLE) painted in front of the box, readable in driving direction.
    const label = k === 0 ? "POLE" : String(k + 1);
    const tex = textTexture(label, css);
    const decal = new THREE.Mesh(
      new THREE.PlaneGeometry(s.halfLane * 2, s.halfLane).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    const dx = fx + s.tx * (s.halfLane * 0.5 + 0.6);
    const dy = fy + s.ty * (s.halfLane * 0.5 + 0.6);
    decal.position.set(dx, Y, -dy);
    decal.rotation.y = s.heading - Math.PI / 2;
    decal.receiveShadow = true;
    g.add(decal);
  });
  return g;
}
