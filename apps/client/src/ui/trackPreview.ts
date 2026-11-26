import { mulberry32, type Track, type Vec2, type WallRun } from "@mini-racer/sim";
import { barrierLayout } from "../render/barrierLayout";
import { groundTexture } from "../render/textures";
import { hex } from "./format";

/** Barrier pieces are tiny at this scale: draw them a bit bigger so they read. */
const PIECE_SCALE = 1.7;

/**
 * A little map of a track in its own style: the floor pattern, the runoff,
 * the road (with its kerbs, painted lines or tape) and the barrier pieces.
 * Only the main loop, no shortcuts.
 */
export function drawTrackPreview(cv: HTMLCanvasElement, t: Track): void {
  const ctx = cv.getContext("2d")!;
  const th = t.def.theme;
  const n = t.count;
  const side = (s: number, extra: (i: number) => number): Vec2[] =>
    Array.from({ length: n }, (_, i) => ({ x: t.xs[i] + t.nx[i] * s * extra(i), y: t.ys[i] + t.ny[i] * s * extra(i) }));
  const wallL = side(1, (i) => t.hw[i] + t.ro[i]);
  const wallR = side(-1, (i) => t.hw[i] + t.ro[i]);

  // Fit the main loop (with its barriers) into the canvas.
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of [...wallL, ...wallR]) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const pad = 8 * (cv.width / 220);
  const scale = Math.min((cv.width - pad * 2) / (maxX - minX), (cv.height - pad * 2) / (maxY - minY));
  const ox = (cv.width - (maxX - minX) * scale) / 2 - minX * scale;
  const oy = (cv.height - (maxY - minY) * scale) / 2 + maxY * scale;
  const X = (x: number) => ox + x * scale;
  const Y = (y: number) => oy - y * scale;

  // Floor.
  const floor = th.ground?.[0] ?? th.grass;
  let floorFill: string | CanvasPattern = hex(floor);
  ctx.fillStyle = floorFill;
  ctx.fillRect(0, 0, cv.width, cv.height);
  const tex = th.groundStyle && th.ground ? groundTexture(th.groundStyle, th.ground) : null;
  if (tex) {
    const img = tex.texture.image as HTMLCanvasElement;
    const pattern = ctx.createPattern(img, "repeat");
    if (pattern) {
      // One texture tile covers `period` metres; at this scale that is k pixels.
      const k = (tex.period * scale) / img.width;
      pattern.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]));
      floorFill = pattern;
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, cv.width, cv.height);
    }
  }

  const loop = (pts: Vec2[], path = new Path2D()) => {
    pts.forEach((p, i) => (i ? path.lineTo(X(p.x), Y(p.y)) : path.moveTo(X(p.x), Y(p.y))));
    path.closePath();
    return path;
  };
  /** The strip between two offsets from the centreline (filled with even-odd). */
  const band = (a: (i: number) => number, b: (i: number) => number) => {
    const path = loop(side(1, a));
    loop(side(1, b), path);
    return path;
  };

  // Runoff between road and barrier.
  const runoff = th.runoff ?? th.grassPatch;
  ctx.fillStyle = hex(runoff);
  ctx.fill(band((i) => t.hw[i] + t.ro[i], (i) => -(t.hw[i] + t.ro[i])), "evenodd");

  // Road.
  const road = band((i) => t.hw[i], (i) => -t.hw[i]);
  const tape = th.roadStyle === "tape";
  // A taped track has no road surface: the floor shows between the tape.
  ctx.fillStyle = tape ? floorFill : hex(th.road);
  ctx.fill(road, "evenodd");

  const lineAt = (off: (i: number) => number) => loop(side(1, off));
  ctx.lineJoin = "round";
  const px = Math.max(1, scale * 0.9);
  if (th.roadStyle === "painted") {
    ctx.strokeStyle = hex(th.edgeColor ?? 0xf4f1ea);
    ctx.lineWidth = px;
    ctx.stroke(lineAt((i) => t.hw[i] - 0.6));
    ctx.stroke(lineAt((i) => -(t.hw[i] - 0.6)));
    ctx.strokeStyle = hex(th.lineColor ?? 0xffffff);
    ctx.setLineDash([px * 3, px * 3]);
    ctx.stroke(lineAt(() => 0));
    ctx.setLineDash([]);
  } else if (tape) {
    ctx.strokeStyle = hex(th.edgeColor ?? 0xe9d9a6);
    ctx.lineWidth = px * 1.6;
    ctx.stroke(lineAt((i) => t.hw[i]));
    ctx.stroke(lineAt((i) => -t.hw[i]));
  } else {
    // Asphalt: red and white kerbs, white dashes down the middle.
    for (const s of [1, -1]) {
      const kerb = lineAt((i) => s * (t.hw[i] + 0.3));
      ctx.lineWidth = px * 1.5;
      ctx.strokeStyle = hex(th.curbB);
      ctx.stroke(kerb);
      ctx.strokeStyle = hex(th.curbA);
      ctx.setLineDash([px * 2.5, px * 2.5]);
      ctx.stroke(kerb);
      ctx.setLineDash([]);
    }
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = Math.max(1, px * 0.6);
    ctx.setLineDash([px * 3, px * 3]);
    ctx.stroke(lineAt(() => 0));
    ctx.setLineDash([]);
  }

  tex?.texture.dispose();

  // Barrier pieces in their own style.
  const style = th.barrierStyle ?? "kerb";
  const kerb = style === "kerb";
  const palette = kerb ? [th.barrierB, th.barrierA] : (th.barrierColors ?? [th.barrierA, th.barrierB]);
  const runs: WallRun[] = [
    { points: wallL, closed: true, outwardLeft: true, outer: false },
    { points: wallR, closed: true, outwardLeft: false, outer: false },
  ];
  const big = kerb || style === "planks" || style === "tileEdge" ? 1 : PIECE_SCALE;
  for (const it of barrierLayout(runs, style, palette.length, mulberry32(5))) {
    if (it.base > 0) continue;
    ctx.save();
    ctx.translate(X(it.x), Y(it.y));
    ctx.rotate(-it.angle);
    ctx.fillStyle = hex(palette[it.color % palette.length]);
    const w = Math.max(1.2, it.len * scale * big);
    const d = Math.max(1.2, it.depth * scale * (big > 1 ? big : 1.4));
    if (it.shape === "stone") {
      ctx.beginPath();
      ctx.ellipse(0, 0, w / 2, d / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillRect(-w / 2, -d / 2, w, d);
      if (style === "presents") {
        ctx.fillStyle = "#f2c94c";
        ctx.fillRect(-w / 2, -Math.max(0.6, d * 0.08), w, Math.max(1, d * 0.16));
        ctx.fillRect(-Math.max(0.6, w * 0.08), -d / 2, Math.max(1, w * 0.16), d);
      }
    }
    ctx.restore();
  }

  // Start/finish line, chequered.
  const i0 = t.gates[0].sample;
  const hw = t.hw[i0];
  const cells = 6;
  const cw = (hw * 2) / cells;
  ctx.save();
  ctx.translate(X(t.xs[i0]), Y(t.ys[i0]));
  ctx.rotate(-Math.atan2(t.ty[i0], t.tx[i0]));
  for (let r = 0; r < 2; r++)
    for (let c = 0; c < cells; c++) {
      ctx.fillStyle = (r + c) % 2 ? "#1d2230" : "#ffffff";
      ctx.fillRect((r - 1) * cw * scale, (-hw + c * cw) * scale, cw * scale + 0.5, cw * scale + 0.5);
    }
  ctx.restore();
}
