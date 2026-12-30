import type { Track, World } from "@mini-racer/sim";
import { el, hex } from "./format";

/** The little map of the track with all cars on it. North is always up. */
export class TrackMap {
  readonly canvas: HTMLCanvasElement;
  private track: Track | null = null;
  private path: Path2D | null = null;
  private shortcuts: Path2D | null = null;
  private pit: Path2D | null = null;
  private scale = 1;
  private offX = 0;
  private offY = 0;

  constructor(className: string) {
    this.canvas = el("canvas", className);
    this.canvas.width = 360;
    this.canvas.height = 360;
  }

  private build(t: Track): void {
    const b = t.bounds;
    const size = this.canvas.width;
    const pad = 22;
    this.scale = (size - pad * 2) / Math.max(b.maxX - b.minX, b.maxY - b.minY);
    this.offX = pad + ((size - pad * 2) - (b.maxX - b.minX) * this.scale) / 2 - b.minX * this.scale;
    this.offY = pad + ((size - pad * 2) - (b.maxY - b.minY) * this.scale) / 2 + b.maxY * this.scale;
    const p = new Path2D();
    for (let i = 0; i <= t.count; i++) {
      const k = i % t.count;
      const [x, y] = this.toMap(t.xs[k], t.ys[k]);
      if (i === 0) p.moveTo(x, y);
      else p.lineTo(x, y);
    }
    this.path = p;
    const side = new Path2D();
    const pit = new Path2D();
    for (const s of t.shortcuts) {
      const sc = s.def.pit ? pit : side;
      for (let i = 0; i < s.count; i++) {
        const [x, y] = this.toMap(s.xs[i], s.ys[i]);
        if (i === 0) sc.moveTo(x, y);
        else sc.lineTo(x, y);
      }
    }
    this.shortcuts = side;
    this.pit = pit;
    this.track = t;
  }

  private toMap(x: number, y: number): [number, number] {
    return [this.offX + x * this.scale, this.offY - y * this.scale];
  }

  /** `marked`: the cars it is about, drawn on top; as arrows showing where they point if `arrows`. */
  draw(world: World, marked: readonly number[], arrows: boolean): void {
    const t = world.track;
    if (this.track !== t) this.build(t);
    const ctx = this.canvas.getContext("2d")!;
    const size = this.canvas.width;
    ctx.clearRect(0, 0, size, size);
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(20,24,30,0.55)";
    ctx.lineWidth = 26;
    ctx.stroke(this.path!);
    ctx.strokeStyle = "#f4f1ea";
    ctx.lineWidth = 12;
    ctx.stroke(this.path!);
    if (t.shortcuts.length) {
      ctx.strokeStyle = "rgba(244,241,234,0.85)";
      ctx.lineWidth = 5;
      ctx.setLineDash([9, 7]);
      ctx.stroke(this.shortcuts!);
      ctx.setLineDash([]);
      // Only when it is open, and then easy to find.
      if (world.fuelStop) {
        ctx.strokeStyle = "#ffc93c";
        ctx.lineWidth = 7;
        ctx.stroke(this.pit!);
      }
    }
    // Start line, just across the drawn road (the gate itself may reach across a pit lane, too).
    const i0 = t.gates[0].sample;
    const [sx, sy] = this.toMap(t.xs[i0], t.ys[i0]);
    ctx.strokeStyle = "#222";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(sx + t.nx[i0] * 9, sy - t.ny[i0] * 9);
    ctx.lineTo(sx - t.nx[i0] * 9, sy + t.ny[i0] * 9);
    ctx.stroke();
    const order = [...world.racers].sort((a, b) => Number(marked.includes(a.id)) - Number(marked.includes(b.id)));
    for (const r of order) {
      const [x, y] = this.toMap(r.state.x, r.state.y);
      const me = marked.includes(r.id);
      ctx.beginPath();
      if (me && arrows) {
        // The map stays north-up while the world turns: an arrow shows which way you are facing.
        const c = Math.cos(r.state.heading);
        const s = -Math.sin(r.state.heading);
        for (const [f, l] of [[20, 0], [-14, 14], [-7, 0], [-14, -14]]) ctx.lineTo(x + c * f - s * l, y + s * f + c * l);
        ctx.closePath();
      } else ctx.arc(x, y, me ? 13 : 9, 0, Math.PI * 2);
      ctx.fillStyle = hex(r.color);
      ctx.fill();
      ctx.lineWidth = me ? 5 : 3;
      ctx.strokeStyle = me ? "#fff" : "rgba(0,0,0,0.6)";
      ctx.stroke();
    }
  }
}
