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
  /** Where the haze starts and where it swallows everything (metres). */
  reach?: [number, number];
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

/** Flat little fair-weather clouds. */
function clouds(ctx: CanvasRenderingContext2D, rng: () => number, count: number): void {
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  for (let i = 0; i < count; i++) {
    const x = rng() * W;
    const y = HORIZON - 230 - rng() * 180;
    const s = 10 + rng() * 14;
    wrapped(x, s * 7, (x0) => {
      ctx.beginPath();
      ctx.ellipse(x0 + s * 3, y, s * 3.4, s * 0.8, 0, 0, Math.PI * 2);
      ctx.ellipse(x0 + s * 3.6, y - s * 0.6, s * 1.8, s * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
    });
  }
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
  // The open sea on one side, on the other the town climbing up the mountains.
  riviera: {
    haze: "#c9dfea",
    reach: [95, 290],
    top: "#4fa3e0",
    paint(ctx, rng) {
      clouds(ctx, rng, 9);
      // How high the land is around the horizon: nothing towards the sea (0..0.32), highest in the north-west.
      const land = (x: number) => {
        const u = (((x / W) % 1) + 1) % 1;
        return u < 0.33 || u > 0.99 ? 0 : Math.sin(((u - 0.33) / 0.66) * Math.PI) ** 0.7;
      };
      const range = (colour: string, height: number, rough: number, phase: number) => {
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.moveTo(0, HORIZON + 2);
        for (let x = 0; x <= W; x += 4) {
          const a = (x / W) * Math.PI * 2;
          ctx.lineTo(x, HORIZON - land(x) * (height + Math.sin(a * 9 + phase) * rough + Math.sin(a * 23 + phase * 2) * rough * 0.4));
        }
        ctx.lineTo(W, HORIZON + 2);
        ctx.fill();
      };
      range("#a9bccb", 190, 26, 0.6);
      range("#94ad9f", 128, 17, 2.1);
      range("#86a583", 84, 10, 4.0);
      // Houses on the slope, smaller and paler further up.
      const walls = ["#f2e2c4", "#efcfa8", "#f0d2c2", "#e8bfa4", "#f8f1e2"];
      for (let i = 0; i < 900; i++) {
        const x = rng() * W;
        const up = rng() ** 1.6;
        const y = HORIZON - land(x) * up * 105;
        if (land(x) < 0.12) continue;
        const s = 13 - up * 7;
        const h = s * (0.8 + rng() * 1.5);
        ctx.fillStyle = walls[Math.floor(rng() * walls.length)];
        ctx.fillRect(x, y - h, s, h);
        ctx.fillStyle = "#c07a55";
        ctx.fillRect(x - 0.5, y - h - 2, s + 1, 2.4);
        ctx.fillStyle = "rgba(70,95,115,0.55)";
        for (let wy = y - h + 2; wy < y - 3; wy += 4) for (let wx = x + 1.5; wx < x + s - 2; wx += 3.6) ctx.fillRect(wx, wy, 1.4, 2);
      }
      // The sea as a deep blue band with a few sails.
      const from = -0.01 * W;
      const to = 0.335 * W;
      const sea = ctx.createLinearGradient(0, HORIZON - 34, 0, HORIZON);
      sea.addColorStop(0, "#5b9fc4");
      sea.addColorStop(1, "#8cc3d8");
      ctx.fillStyle = sea;
      ctx.fillRect(from, HORIZON - 34, to - from, 36);
      ctx.fillRect(W + from, HORIZON - 34, -from, 36);
      ctx.fillStyle = "#ffffff";
      for (let i = 0; i < 12; i++) {
        const x = 20 + rng() * (to - 60);
        const y = HORIZON - 12 - rng() * 18;
        const s = 2.5 + rng() * 3;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y - s * 1.8);
        ctx.lineTo(x + s, y);
        ctx.fill();
      }
    },
  },
  // The sea in the west, dunes all around, the resort in the north.
  beach: {
    haze: "#d6e8f0",
    reach: [100, 300],
    top: "#58ace8",
    paint(ctx, rng) {
      clouds(ctx, rng, 14);
      // From the south-south-west to the north-north-east (see onCoast): the panorama starts in the south and turns east.
      const from = 0.565 * W;
      const to = 1.065 * W;
      const both = (draw: (dx: number) => void) => [0, -W].forEach(draw);
      const land = (x: number) => {
        const u = (((x / W - 0.065) % 1) + 1) % 1;
        return u > 0.5 ? 0 : Math.min(1, Math.min(u, 0.5 - u) * 14);
      };
      const range = (colour: string, height: number, rough: number, phase: number) => {
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.moveTo(0, HORIZON + 2);
        for (let x = 0; x <= W; x += 4) {
          const a = (x / W) * Math.PI * 2;
          ctx.lineTo(x, HORIZON - land(x) * (height + Math.sin(a * 13 + phase) * rough + Math.sin(a * 31 + phase * 2) * rough * 0.5));
        }
        ctx.lineTo(W, HORIZON + 2);
        ctx.fill();
      };
      const sea = ctx.createLinearGradient(0, HORIZON - 32, 0, HORIZON);
      sea.addColorStop(0, "#5fa6c9");
      sea.addColorStop(1, "#9fd0dc");
      both((dx) => {
        ctx.fillStyle = sea;
        // It runs on behind the first dunes.
        ctx.fillRect(from - 110 + dx, HORIZON - 32, to - from + 220, 34);
      });
      range("#b9c7a4", 52, 10, 0.4);
      range("#d3c899", 36, 9, 2.6);
      range("#b3b67c", 22, 7, 4.4);
      // Sails and a freighter on the horizon.
      for (let i = 0; i < 16; i++) {
        const x = from + 30 + rng() * (to - from - 60);
        const y = HORIZON - 10 - rng() * 17;
        const s = 3 + rng() * 3;
        ctx.fillStyle = i % 4 ? "#ffffff" : "#f47a1c";
        both((dx) => {
          ctx.beginPath();
          ctx.moveTo(x + dx, y);
          ctx.lineTo(x + dx, y - s * 2);
          ctx.lineTo(x + dx + s, y);
          ctx.fill();
        });
      }
      both((dx) => {
        ctx.fillStyle = "#6a4f4a";
        ctx.fillRect(from + 610 + dx, HORIZON - 35, 62, 6);
        ctx.fillStyle = "#f4f1ea";
        ctx.fillRect(from + 612 + dx, HORIZON - 45, 9, 10);
        ctx.fillStyle = "#c9603a";
        for (let k = 0; k < 6; k++) ctx.fillRect(from + 625 + k * 7.5 + dx, HORIZON - 40 - (k % 3) * 2, 6.5, 6);
      });
    },
  },
  // Wooded hills one behind the other, mist in the valleys, the castle on its cone of basalt.
  eifel: {
    haze: "#cfdcd8",
    reach: [80, 250],
    top: "#7fb4dc",
    paint(ctx, rng) {
      clouds(ctx, rng, 16);
      ridge(ctx, "#a9bfc6", 96, [[2, 20, 0.7], [5, 12, 2.4], [11, 4, 1]]);
      // The castle: a keep and a round tower on the highest hill.
      const x = W * 0.36;
      ctx.fillStyle = "#93adb0";
      ctx.beginPath();
      ctx.moveTo(x - 190, HORIZON);
      ctx.quadraticCurveTo(x - 60, HORIZON - 80, x - 26, HORIZON - 176);
      ctx.lineTo(x + 30, HORIZON - 176);
      ctx.quadraticCurveTo(x + 70, HORIZON - 80, x + 210, HORIZON);
      ctx.fill();
      ctx.fillStyle = "#74888f";
      ctx.fillRect(x - 24, HORIZON - 190, 50, 16);
      ctx.fillRect(x - 8, HORIZON - 226, 17, 40);
      for (let k = 0; k < 3; k++) ctx.fillRect(x - 9 + k * 7, HORIZON - 231, 4, 6);
      ctx.fillRect(x + 17, HORIZON - 204, 9, 24);
      ridge(ctx, "#8fae9f", 66, [[3, 18, 1.9], [7, 8, 0.2]]);
      ridge(ctx, "#789c82", 40, [[4, 12, 0.5], [9, 6, 2.8]]);
      // The forest in front, spruce beside spruce.
      for (let i = 0; i < 420; i++) {
        const px = rng() * W;
        const h = 20 + rng() * 26;
        ctx.fillStyle = ["#5f8a66", "#6a9670", "#557f5e", "#76a06f"][Math.floor(rng() * 4)];
        wrapped(px, h * 0.6, (x0) => {
          ctx.beginPath();
          ctx.moveTo(x0, HORIZON + 2);
          ctx.lineTo(x0 + h * 0.26, HORIZON - h);
          ctx.lineTo(x0 + h * 0.52, HORIZON + 2);
          ctx.fill();
        });
      }
    },
  },
  // The Rhine plain: flat as a board, pines and more pines, far behind them the long back of the Odenwald.
  kurpfalz: {
    haze: "#d3dfd2",
    reach: [80, 250],
    top: "#6fb2e2",
    paint(ctx, rng) {
      clouds(ctx, rng, 13);
      // Hills in the east only; everywhere else the forest is the horizon.
      ctx.fillStyle = "#a9c0cc";
      ctx.beginPath();
      ctx.moveTo(W * 0.08, HORIZON + 2);
      for (let i = 0; i <= 60; i++) {
        const u = i / 60;
        ctx.lineTo(W * (0.08 + u * 0.46), HORIZON - 26 - Math.sin(u * Math.PI) * 52 - Math.sin(u * 17) * 5 - Math.sin(u * 31 + 1) * 3);
      }
      ctx.lineTo(W * 0.54, HORIZON + 2);
      ctx.fill();
      // The mast on the Königstuhl.
      ctx.fillStyle = "#8fa8b5";
      ctx.fillRect(W * 0.33, HORIZON - 118, 4, 44);
      ctx.fillRect(W * 0.33 - 3, HORIZON - 92, 10, 5);
      ridge(ctx, "#94b39a", 32, [[5, 4, 0.9], [13, 3, 2]]);
      // Pines: bare trunks, flat crowns.
      for (let i = 0; i < 520; i++) {
        const h = 30 + rng() * 22;
        const crown = ["#638f64", "#6f9a6b", "#587f5a", "#7ba673"][Math.floor(rng() * 4)];
        wrapped(rng() * W, h, (x0) => {
          ctx.fillStyle = "#7d7160";
          ctx.fillRect(x0 + h * 0.24, HORIZON - h * 0.6, 2, h * 0.6 + 2);
          ctx.fillStyle = crown;
          ctx.beginPath();
          ctx.ellipse(x0 + h * 0.25, HORIZON - h * 0.78, h * 0.27, h * 0.24, 0, 0, Math.PI * 2);
          ctx.ellipse(x0 + h * 0.32, HORIZON - h * 0.52, h * 0.2, h * 0.14, 0, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      ctx.fillStyle = "#5f8a5c";
      ctx.fillRect(0, HORIZON - 9, W, 11);
    },
  },
  // Foothills of the Ore Mountains: soft hills with fields, a small town with its church.
  sachsen: {
    haze: "#d6e2cf",
    reach: [80, 250],
    top: "#79b8e6",
    paint(ctx, rng) {
      clouds(ctx, rng, 17);
      ridge(ctx, "#b0c6cd", 84, [[2, 18, 2.6], [5, 9, 0.6]]);
      ridge(ctx, "#a3c1a4", 62, [[3, 14, 0.3], [7, 6, 1.4]]);
      // Fields on the slopes.
      for (let i = 0; i < 26; i++) {
        const y = HORIZON - 12 - rng() * 36;
        const w = 60 + rng() * 90;
        ctx.fillStyle = ["#d9cd8c", "#b9cf8c", "#a7c582", "#cfc27c"][Math.floor(rng() * 4)];
        wrapped(rng() * W, w, (x0) => {
          ctx.beginPath();
          ctx.moveTo(x0, y);
          ctx.lineTo(x0 + w, y - 5);
          ctx.lineTo(x0 + w * 0.92, y + 9);
          ctx.lineTo(x0 - w * 0.06, y + 12);
          ctx.fill();
        });
      }
      ridge(ctx, "#92b584", 26, [[4, 9, 1.8], [9, 4, 0.2]]);
      // The town: red roofs, the church tower with its pointed hat.
      const x = W * 0.62;
      for (let i = 0; i < 34; i++) {
        const [hx, hy, w] = [x - 120 + rng() * 250, HORIZON - 22 - rng() * 16, 9 + rng() * 9];
        ctx.fillStyle = ["#f1ebdd", "#e6dcc6", "#efe2cf"][Math.floor(rng() * 3)];
        ctx.fillRect(hx, hy - 7, w, 9);
        ctx.fillStyle = ["#b7654c", "#a85a45", "#8d6a5e"][Math.floor(rng() * 3)];
        ctx.beginPath();
        ctx.moveTo(hx - 2, hy - 7);
        ctx.lineTo(hx + w / 2, hy - 14);
        ctx.lineTo(hx + w + 2, hy - 7);
        ctx.fill();
      }
      ctx.fillStyle = "#e9e0cd";
      ctx.fillRect(x, HORIZON - 72, 14, 48);
      ctx.fillStyle = "#6e8b88";
      ctx.beginPath();
      ctx.moveTo(x - 3, HORIZON - 72);
      ctx.lineTo(x + 7, HORIZON - 112);
      ctx.lineTo(x + 17, HORIZON - 72);
      ctx.fill();
      // Round trees along the lanes.
      for (let i = 0; i < 210; i++) {
        const r = 6 + rng() * 9;
        ctx.fillStyle = ["#7ba768", "#86b173", "#6f9a60"][Math.floor(rng() * 3)];
        wrapped(rng() * W, r * 2, (x0) => {
          ctx.beginPath();
          ctx.arc(x0 + r, HORIZON - r * 0.8, r, 0, Math.PI * 2);
          ctx.fill();
        });
      }
    },
  },
  // West of Cologne: flat fields, a strip of wood, and the power station blowing its steam into the sky.
  erft: {
    haze: "#d3e0cc",
    reach: [75, 235],
    top: "#74b5e4",
    paint(ctx, rng) {
      clouds(ctx, rng, 14);
      // The long, level heap beside the open-cast mine.
      ctx.fillStyle = "#adc4bd";
      ctx.beginPath();
      ctx.moveTo(W * 0.5, HORIZON + 2);
      ctx.lineTo(W * 0.56, HORIZON - 50);
      ctx.lineTo(W * 0.78, HORIZON - 56);
      ctx.lineTo(W * 0.86, HORIZON + 2);
      ctx.fill();
      // Cooling towers, each with its plume drifting east.
      const x = W * 0.24;
      for (let i = 0; i < 5; i++) {
        const [tx, h] = [x + i * 34, 82 + (i % 2) * 14];
        for (let p = 0; p < 9; p++) {
          ctx.fillStyle = `rgba(255,255,255,${0.62 - p * 0.055})`;
          ctx.beginPath();
          ctx.ellipse(tx + 12 + p * p * 1.9, HORIZON - h - 8 - p * 15, 12 + p * 5, 9 + p * 3.2, -0.3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = i % 2 ? "#c3ced2" : "#b5c2c8";
        ctx.beginPath();
        ctx.moveTo(tx - 3, HORIZON + 2);
        ctx.quadraticCurveTo(tx + 8, HORIZON - h * 0.6, tx + 2, HORIZON - h);
        ctx.lineTo(tx + 24, HORIZON - h);
        ctx.quadraticCurveTo(tx + 18, HORIZON - h * 0.6, tx + 29, HORIZON + 2);
        ctx.fill();
      }
      ctx.fillStyle = "#a3b3bb";
      ctx.fillRect(x - 46, HORIZON - 62, 36, 64);
      ctx.fillRect(x - 28, HORIZON - 128, 7, 70);
      ridge(ctx, "#9dbd98", 24, [[4, 5, 1.1], [11, 3, 0.4]]);
      // The wood around the track.
      for (let i = 0; i < 300; i++) {
        const r = 8 + rng() * 12;
        ctx.fillStyle = ["#74a163", "#7fac6c", "#68945a", "#89b276"][Math.floor(rng() * 4)];
        wrapped(rng() * W, r * 2, (x0) => {
          ctx.beginPath();
          ctx.arc(x0 + r, HORIZON - r * 0.9, r, 0, Math.PI * 2);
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
  private on = false;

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
    this.show(this.on);
  }

  show(on: boolean): void {
    this.mesh.visible = on;
    this.on = on;
    const [near, far] = LOOKS[this.lighting ?? "outdoor"].reach ?? [HAZE_NEAR, HAZE_FAR];
    this.fog.near = on ? near : 1e6;
    this.fog.far = on ? far : 2e6;
  }

  /** Keeps the panorama at the horizon, infinitely far away. */
  follow(p: THREE.Vector3): void {
    this.mesh.position.copy(p);
  }
}
