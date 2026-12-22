import * as THREE from "three";
import { mulberry32, type Lighting, type TrackTheme } from "@mini-racer/sim";

/**
 * What the chase camera sees beyond the track: haze that swallows the floor
 * long before it ends, and a painted panorama behind it (hills and sky
 * outdoors, the walls of the room indoors). Looking straight down, none of it
 * is visible and the haze is pushed out of reach.
 */

const HAZE_NEAR = 65;
/** The floor reaches 300 m past the track, so its edge is always hidden, also in the corners of wide screens. */
const HAZE_FAR = 190;
const RADIUS = 400;
const BELOW = 40;
const ABOVE = 300;
const W = 2048;
const H = 680;
/** Canvas row of the horizon. */
const HORIZON = (H * ABOVE) / (ABOVE + BELOW);

interface Look {
  haze: string;
  top: string;
  paint(ctx: CanvasRenderingContext2D, rng: () => number): void;
}

/** A closed silhouette that joins up at both ends of the panorama. */
function ridge(ctx: CanvasRenderingContext2D, colour: string, base: number, waves: [number, number, number][]): void {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(0, HORIZON + 2);
  for (let x = 0; x <= W; x += 4) {
    let y = base;
    for (const [n, amp, phase] of waves) y += Math.sin((x / W) * Math.PI * 2 * n + phase) * amp;
    ctx.lineTo(x, HORIZON - y);
  }
  ctx.lineTo(W, HORIZON + 2);
  ctx.fill();
}

/** Draws something twice so it wraps around the seam. */
function wrapped(x: number, width: number, draw: (x: number) => void): void {
  draw(x);
  if (x + width > W) draw(x - W);
}

const wall = (haze: string, top: string, stripe: string, skirting: string, pane: string, frame: string): Look => ({
  haze,
  top,
  paint(ctx) {
    ctx.fillStyle = stripe;
    for (let x = 0; x < W; x += 64) ctx.fillRect(x, 0, 32, HORIZON);
    // Windows with a soft glow, well above the skirting board.
    for (let k = 0; k < 4; k++) {
      const x = 170 + k * (W / 4);
      ctx.fillStyle = frame;
      ctx.fillRect(x - 10, HORIZON - 330, 200, 210);
      ctx.fillStyle = pane;
      ctx.fillRect(x, HORIZON - 320, 85, 190);
      ctx.fillRect(x + 95, HORIZON - 320, 85, 190);
    }
    ctx.fillStyle = skirting;
    ctx.fillRect(0, HORIZON - 34, W, 34);
    ctx.fillStyle = "rgba(0,0,0,0.12)";
    ctx.fillRect(0, HORIZON - 34, W, 3);
  },
});

const LOOKS: Record<Lighting, Look> = {
  outdoor: {
    haze: "#cfe3c4",
    top: "#6fb7ea",
    paint(ctx, rng) {
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      for (let i = 0; i < 14; i++) {
        const x = rng() * W;
        const y = HORIZON - 150 - rng() * 260;
        const s = 16 + rng() * 18;
        wrapped(x, s * 6, (x0) => {
          ctx.beginPath();
          for (const [dx, dy, r] of [[0, 0, 1], [1.2, -0.5, 1.25], [2.5, -0.2, 1.1], [3.6, 0.1, 0.8]]) {
            ctx.moveTo(x0 + dx * s + r * s, y + dy * s);
            ctx.arc(x0 + dx * s, y + dy * s, r * s, 0, Math.PI * 2);
          }
          ctx.fill();
        });
      }
      ridge(ctx, "#a9cbb0", 62, [[3, 22, 0.4], [7, 9, 2]]);
      ridge(ctx, "#8fbb86", 34, [[4, 13, 1.7], [9, 6, 0.3]]);
      // Tree line in front of the hills.
      for (let i = 0; i < 150; i++) {
        const x = rng() * W;
        const h = 18 + rng() * 20;
        ctx.fillStyle = rng() < 0.5 ? "#7bab70" : "#86b57a";
        wrapped(x, h, (x0) => {
          ctx.beginPath();
          ctx.moveTo(x0, HORIZON + 2);
          ctx.lineTo(x0 + h * 0.35, HORIZON - h);
          ctx.lineTo(x0 + h * 0.7, HORIZON + 2);
          ctx.fill();
        });
      }
    },
  },
  indoor: wall("#e3ddd2", "#c9d8de", "rgba(255,255,255,0.22)", "#f8f5ee", "#eaf6fb", "#f8f5ee"),
  cozy: wall("#8c5f4b", "#5f3a35", "rgba(255,214,160,0.07)", "#b98560", "#2b3558", "#c79a6e"),
};

export class Backdrop {
  readonly mesh: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  /** Always part of the scene, so switching views never recompiles shaders. */
  readonly fog = new THREE.Fog(0xffffff, 1e6, 2e6);
  private lighting: Lighting | null = null;

  constructor() {
    const geo = new THREE.CylinderGeometry(RADIUS, RADIUS, ABOVE + BELOW, 48, 1, true);
    geo.translate(0, (ABOVE - BELOW) / 2, 0);
    const mat = new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, toneMapped: false, depthWrite: false, depthTest: false });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.renderOrder = -10;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  setTheme(theme: TrackTheme): void {
    const lighting = theme.lighting ?? "outdoor";
    if (lighting === this.lighting) return;
    this.lighting = lighting;
    const look = LOOKS[lighting];
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d")!;
    const g = ctx.createLinearGradient(0, 0, 0, HORIZON);
    g.addColorStop(0, look.top);
    g.addColorStop(1, look.haze);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    look.paint(ctx, mulberry32(7));
    // The lower edge sinks into the haze, so the floor meets it without a line.
    const mist = ctx.createLinearGradient(0, HORIZON - 26, 0, HORIZON);
    mist.addColorStop(0, "rgba(0,0,0,0)");
    mist.addColorStop(1, "#000");
    const cover = document.createElement("canvas");
    cover.width = W;
    cover.height = H;
    const cc = cover.getContext("2d")!;
    cc.fillStyle = mist;
    cc.fillRect(0, HORIZON - 26, W, H);
    cc.globalCompositeOperation = "source-in";
    cc.fillStyle = look.haze;
    cc.fillRect(0, 0, W, H);
    ctx.drawImage(cover, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    this.mesh.material.map?.dispose();
    this.mesh.material.map = tex;
    this.mesh.material.needsUpdate = true;
    this.fog.color.set(look.haze);
  }

  show(on: boolean): void {
    this.mesh.visible = on;
    this.fog.near = on ? HAZE_NEAR : 1e6;
    this.fog.far = on ? HAZE_FAR : 2e6;
  }

  /** Keeps the panorama at the horizon, infinitely far away. */
  follow(p: THREE.Vector3): void {
    this.mesh.position.copy(p);
  }
}
