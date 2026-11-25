import * as THREE from "three";
import { mulberry32, type GroundStyle } from "@mini-racer/sim";
import { hex } from "../ui/format";

/** Procedural floor textures (no image files). `period` = world units one texture tile covers. */
export interface GroundTexture {
  texture: THREE.CanvasTexture;
  period: number;
}

function shade(color: number, amount: number): string {
  const c = new THREE.Color(color);
  c.offsetHSL(0, 0, amount);
  return `#${c.getHexString()}`;
}

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  return [c, c.getContext("2d")!];
}

function finish(c: HTMLCanvasElement, period: number): GroundTexture {
  const texture = new THREE.CanvasTexture(c);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, period };
}

export function groundTexture(style: GroundStyle, [a, b]: [number, number]): GroundTexture | null {
  const rng = mulberry32(99);
  switch (style) {
    case "grass":
      return null;

    case "carpet": {
      const [c, ctx] = canvas(256);
      ctx.fillStyle = hex(a);
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 9000; i++) {
        ctx.fillStyle = rng() < 0.5 ? shade(a, (rng() - 0.5) * 0.08) : shade(b, (rng() - 0.5) * 0.06);
        ctx.fillRect(rng() * 256, rng() * 256, 1 + rng() * 2, 1 + rng() * 2);
      }
      return finish(c, 22);
    }

    case "checker": {
      const [c, ctx] = canvas(256);
      for (let x = 0; x < 2; x++)
        for (let y = 0; y < 2; y++) {
          ctx.fillStyle = hex((x + y) % 2 ? b : a);
          ctx.fillRect(x * 128, y * 128, 128, 128);
        }
      ctx.strokeStyle = "rgba(0,0,0,0.18)";
      ctx.lineWidth = 3;
      for (let i = 0; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 128, 0);
        ctx.lineTo(i * 128, 256);
        ctx.moveTo(0, i * 128);
        ctx.lineTo(256, i * 128);
        ctx.stroke();
      }
      return finish(c, 30);
    }

    case "smallTiles": {
      const [c, ctx] = canvas(256);
      const n = 4;
      const s = 256 / n;
      for (let x = 0; x < n; x++)
        for (let y = 0; y < n; y++) {
          ctx.fillStyle = (x + y * 3) % 7 === 2 ? hex(b) : shade(a, (rng() - 0.5) * 0.03);
          ctx.fillRect(x * s, y * s, s, s);
        }
      ctx.strokeStyle = "rgba(90,110,120,0.35)";
      ctx.lineWidth = 3;
      for (let i = 0; i <= n; i++) {
        ctx.beginPath();
        ctx.moveTo(i * s, 0);
        ctx.lineTo(i * s, 256);
        ctx.moveTo(0, i * s);
        ctx.lineTo(256, i * s);
        ctx.stroke();
      }
      return finish(c, 20);
    }

    case "wood": {
      const [c, ctx] = canvas(256);
      const planks = 4;
      const w = 256 / planks;
      for (let p = 0; p < planks; p++) {
        ctx.fillStyle = shade(p % 2 ? a : b, (rng() - 0.5) * 0.05);
        ctx.fillRect(p * w, 0, w, 256);
        for (let g = 0; g < 14; g++) {
          ctx.strokeStyle = `rgba(80,45,15,${0.06 + rng() * 0.08})`;
          ctx.lineWidth = 1 + rng() * 1.5;
          const x0 = p * w + rng() * w;
          ctx.beginPath();
          ctx.moveTo(x0, 0);
          ctx.bezierCurveTo(x0 + (rng() - 0.5) * 10, 90, x0 + (rng() - 0.5) * 10, 170, x0, 256);
          ctx.stroke();
        }
        ctx.fillStyle = "rgba(60,30,10,0.35)";
        ctx.fillRect(p * w, 0, 2, 256);
      }
      return finish(c, 60);
    }

    case "parquet": {
      const [c, ctx] = canvas(256);
      // Long floorboards with staggered joints and fine grain.
      const rows = 6;
      const h = 256 / rows;
      for (let r = 0; r < rows; r++) {
        const y = Math.round(r * h);
        const joint = Math.floor(rng() * 256);
        // Two boards per row, joined at `joint`; the row wraps so it tiles.
        for (const [x0, w] of [
          [joint - 256, 256],
          [joint, 256],
        ] as const) {
          ctx.fillStyle = shade(rng() < 0.5 ? a : b, (rng() - 0.5) * 0.05);
          ctx.fillRect(x0, y, w, Math.ceil(h));
        }
        for (let g = 0; g < 7; g++) {
          ctx.strokeStyle = `rgba(70,40,15,${0.05 + rng() * 0.07})`;
          ctx.lineWidth = 1;
          const gy = y + 3 + rng() * (h - 6);
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.bezierCurveTo(85, gy + (rng() - 0.5) * 4, 170, gy + (rng() - 0.5) * 4, 256, gy);
          ctx.stroke();
        }
        ctx.fillStyle = "rgba(50,28,10,0.28)";
        ctx.fillRect(0, y, 256, 1.5);
        ctx.fillRect(joint, y, 1.5, Math.ceil(h));
      }
      return finish(c, 40);
    }
  }
}
