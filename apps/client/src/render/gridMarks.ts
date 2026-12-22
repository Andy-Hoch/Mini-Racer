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
  ctx.font = `900 italic 104px "Trebuchet MS", system-ui, sans-serif`;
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
 * bars down both sides) with the slot number inside, behind the car, so it can
 * be read before the start, too. Colour follows the road style; taped tracks use tape.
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
/** The sides reach back past the car, just short of the next box in the column. */
  const longest = 6.9;
  /** From the open end of the box to the middle of the number. */
  const numberIn = 0.9;

  const put = (x: number, y: number, heading: number, len: number, width: number) => {
    const m = new THREE.Mesh(bar, mat);
    m.position.set(x, Y, -y);
    m.rotation.y = heading;
    m.scale.set(len, 1, width);
    m.receiveShadow = true;
    g.add(m);
  };

  const slots = gridSlots(t, SLOTS);
  slots.forEach((s, k) => {
    // In a bend the inner column stands closer together: shorter boxes there.
    const next = slots[k + 2];
    let sideLen = longest;
    if (next) {
      // How far back the next box's front corners reach into this one.
      for (const side of [1, -1]) {
        const x = next.x + next.tx * front + next.nx * side * next.halfLane - s.x;
        const y = next.y + next.ty * front + next.ny * side * next.halfLane - s.y;
        sideLen = Math.min(sideLen, front - (x * s.tx + y * s.ty) - 0.5);
      }
    }
    const numberAt = front - sideLen + numberIn;
    const fx = s.x + s.tx * front;
    const fy = s.y + s.ty * front;
    // Front bar across the slot.
    put(fx, fy, s.heading, thick, s.halfLane * 2 + thick);
    // Side bars running back from its ends.
    for (const side of [1, -1]) {
      const cx = fx - s.tx * (sideLen / 2) + s.nx * side * s.halfLane;
      const cy = fy - s.ty * (sideLen / 2) + s.ny * side * s.halfLane;
      put(cx, cy, s.heading, sideLen, thick);
    }
    // Slot number, readable in driving direction.
    const tex = textTexture(String(k + 1), css);
    const decal = new THREE.Mesh(
      new THREE.PlaneGeometry(s.halfLane * 2, s.halfLane).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    decal.position.set(s.x + s.tx * numberAt, Y, -(s.y + s.ty * numberAt));
    decal.rotation.y = s.heading - Math.PI / 2;
    decal.receiveShadow = true;
    g.add(decal);
  });
  return g;
}
