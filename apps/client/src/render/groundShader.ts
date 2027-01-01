import * as THREE from "three";
import { mulberry32, type Track } from "@mini-racer/sim";
import { buildGroundField } from "./groundField";
import { coastOf } from "./coast";
import { FRAME } from "./sandpitLayout";
import { groundTexture } from "./textures";
import { STREAM_GLSL, type GroundWater } from "./water";

/**
 * The floor of a track in one draw call: road, edge lines, the strip up to
 * the barrier and everything beyond. Instead of flat strips with ruler-sharp
 * borders, a shader blends them by distance to the road (see groundField),
 * roughened with noise. Every theme has its own transition.
 */

/** sRGB hex as a GLSL colour (linear, like all colours in the shader). */
function rgb(hex: number): string {
  const c = new THREE.Color(hex);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
}

/** Road of the race circuits: tarmac with white edge lines, and the pit lane. `other`: GLSL, 1 where a side road is none. */
const raceRoad = (other?: string) => `// Tarmac: long streaks and patches where the street was mended.
    vec3 tar = ${rgb(0x54575d)} * (0.9 + 0.13 * nB.a + 0.1 * nC.a);
    tar = mix(tar, ${rgb(0x464950)}, 0.6 * smoothstep(0.6, 0.63, nA.b + (nC.g - 0.5) * 0.04));
    tar = mix(tar, ${rgb(0xf0efe9)}, 0.92 * stripe(dm, -0.45, 0.12) * step(0.4, ds));
    // Pit lane: lighter concrete with a line on both sides.
    vec3 pit = ${rgb(0x85888c)} * (0.94 + 0.1 * nC.b);
    pit = mix(pit, ${rgb(0xf7f6f0)}, stripe(ds, -0.4, 0.11));
    tar = mix(tar, pit, smoothstep(0.1, -0.1, ds) * smoothstep(-0.2, 0.6, dm)${other ? ` * (1.0 - ${other})` : ""});
    col = mix(col, tar, smoothstep(0.08, -0.08, d));
`;
const RACE_ROAD = raceRoad();

/** Meadows and forest floor of the Eifel; `gravel` GLSL paints the strip between road and barrier over `col`. */
const eifel = (forest: string, gravel: string) => `
    float blade = texture2D(uNoise, w / 1.7).a;
    float fuzz = (nB.b - 0.5) * 0.25 + (blade - 0.5) * 0.18;
    vec3 lawn = mix(${rgb(0x4f8038)}, ${rgb(0x78a94c)}, clamp(nB.r * 0.8 + (blade - 0.5) * 0.45 + 0.1, 0.0, 1.0));
    vec3 meadow = mix(${rgb(0x86a24a)}, ${rgb(0xb0b364)}, clamp(nC.g * 0.6 + blade * 0.5 - 0.05, 0.0, 1.0));
    vec3 moss = mix(${rgb(0x39693a)}, ${rgb(0x558a45)}, blade);
    vec3 needles = mix(${rgb(0x5a4a30)}, ${rgb(0x7f6a41)}, clamp(blade * 0.8 + nC.r * 0.3, 0.0, 1.0));
    needles = mix(needles, moss, smoothstep(0.48, 0.62, nB.g + fuzz));
    vec3 land0 = mix(lawn, meadow, smoothstep(0.54, 0.66, nA.r + fuzz) * 0.9);
    // Broom in bloom: yellow drifts.
    vec2 fid = floor(w * 0.9);
    vec2 fo = vec2(hash(fid + 2.3), hash(fid + 8.1)) * 0.5 + 0.25;
    float bloom = smoothstep(0.26, 0.18, length(fract(w * 0.9) - fo)) * step(1.0 - 0.02 - 0.5 * smoothstep(0.58, 0.78, nB.a), hash(fid));
    land0 = mix(land0, hash(fid + 4.4) < 0.7 ? ${rgb(0xf2cf3e)} : ${rgb(0xf4f1ea)}, bloom * smoothstep(1.5, 3.0, wl));
    col = mix(land0, needles, ${forest});
    ${gravel}
`;

/** The raked gravel of a run-off area, with a mown verge behind the barrier. `keep`: GLSL, 1 where the ground stays as it is. */
const gravelTraps = (keep?: string) => `
    float mown = smoothstep(9.0, 7.0, wl) * smoothstep(0.0, 0.5, wl)${keep ? ` * (1.0 - ${keep})` : ""};
    col = mix(col, lawn * (0.94 + 0.12 * step(0.5, fract(d / 6.0))), mown);
    vec3 gravel = mix(${rgb(0xa89a7c)}, ${rgb(0xd0c4a4)}, smoothstep(0.15, 0.7, cells(w * 2.1)));
    gravel *= 0.94 + 0.09 * smoothstep(0.3, 0.7, 0.5 + 0.5 * sin(d * 5.2 + nC.b * 1.5));
    gravel = mix(gravel, lawn, smoothstep(1.3, 0.5, d + (nB.g - 0.5) * 0.8) * 0.9);
    col = mix(gravel, col, ${keep ? `max(${keep}, smoothstep(0.2, 0.7, wl))` : "smoothstep(0.2, 0.7, wl)"});`;

/** Pond and stream with a sandy bank. Needs `blade`. */
const WATER = `// Water: the pond and the stream share one distance.
    float bank = pondStream(w) + (nB.r - 0.5) * 2.6 + (nC.g - 0.5) * 0.8;
    vec3 sand = mix(${rgb(0xb79a63)}, ${rgb(0xdcc593)}, blade);
    col = mix(col, sand, smoothstep(2.0, 0.8, bank + (blade - 0.5)));
    vec2 rip = vec2(uTime * 0.05, uTime * 0.008);
    float r1 = texture2D(uNoise, w / 9.0 + rip).r;
    float r2 = texture2D(uNoise, w / 7.0 + rip * 0.6 + 0.4).b;
    float glint = pow(1.0 - min(abs(r1 - r2) * 4.0, 1.0), 6.0);
    vec3 water = mix(${rgb(0x6fbcd6)}, ${rgb(0x2f789f)}, smoothstep(-0.2, -7.0, bank));
    water += ${rgb(0xe6fbff)} * glint * 0.3;
    water = mix(water, ${rgb(0xf2fbff)}, 0.6 * (1.0 - smoothstep(0.0, 0.3, abs(bank + 0.12 + 0.12 * sin(uTime * 1.1 + nB.b * 9.0)))));
    col = mix(col, water, smoothstep(0.12, -0.12, bank));`;

/**
 * Theme snippets. They get: `w` position in metres, `dm`/`ds`/`d` distance to
 * the edge of the main road / side road / nearest road (negative = on it),
 * `wl` distance beyond the barrier line (negative = inside), `land` distance
 * from the sea (negative = on it, 99 where there is none), noise `nA`
 * (broad, ~40 m), `nB` (~10 m), `nC` (~2.5 m), all 0..1, `base` (floor
 * texture) and `uTime`. They write `col`.
 */
const THEMES: Record<string, string> = {
  // Printed road; the play lawn is a shaggy rug that frays out into the carpet,
  // which is laid with foam puzzle mats further away.
  kinderzimmer: `
    vec3 carpet = base * (0.9 + 0.2 * nB.b);
    // Foam puzzle mats: tabs of a tile reach into its neighbour.
    vec2 p = mat2(0.966, 0.259, -0.259, 0.966) * w / 9.0;
    vec2 id = floor(p);
    vec2 e = floor(p + 0.5);
    float sx = mod(e.x + id.y, 2.0) * 2.0 - 1.0;
    float sy = mod(e.y + id.x, 2.0) * 2.0 - 1.0;
    float tx = length(p - vec2(e.x + sx * 0.08, id.y + 0.5));
    float ty = length(p - vec2(id.x + 0.5, e.y + sy * 0.08));
    vec2 tile = id;
    if (tx < 0.13) tile.x = sx > 0.0 ? e.x - 1.0 : e.x;
    else if (ty < 0.13) tile.y = sy > 0.0 ? e.y - 1.0 : e.y;
    vec2 q = abs(fract(p) - 0.5);
    float seam = max(max(q.x, q.y) - 0.485, 0.0) * 60.0 * step(0.13, min(tx, ty));
    seam = max(seam, 1.0 - smoothstep(0.0, 0.012, abs(min(tx, ty) - 0.13)));
    vec2 centre = mat2(0.966, -0.259, 0.259, 0.966) * (tile + 0.5) * 9.0;
    float room = field(centre).z;
    float laid = step(8.5, room) * step(0.41, texture2D(uNoise, centre / 71.0).g);
    float hue = hash(tile);
    vec3 foam = hue < 0.25 ? ${rgb(0xf0a48c)} : hue < 0.5 ? ${rgb(0x8fc7dc)} : hue < 0.75 ? ${rgb(0xf0d283)} : ${rgb(0xa9d39a)};
    foam *= (0.94 + 0.1 * nC.r) * (1.0 - 0.22 * min(seam, 1.0));
    carpet = mix(carpet, foam, laid);
    // Shaggy lawn: tufts of different length, thinning out over a few metres.
    float tuft = texture2D(uNoise, w / 1.3).a;
    float reach = wl + (nB.r - 0.5) * 9.0 + (tuft - 0.5) * 4.0;
    vec3 lawn = mix(${rgb(0x6fae4c)}, ${rgb(0x9ad06f)}, clamp(nB.g * 0.8 + (tuft - 0.5) * 0.7 + 0.1, 0.0, 1.0));
    lawn *= 0.86 + 0.14 * smoothstep(-0.2, 1.4, d);
    float shade = smoothstep(4.2, 1.8, reach) * (1.0 - smoothstep(1.8, 1.0, reach));
    col = mix(carpet * (1.0 - 0.16 * shade), lawn, smoothstep(2.0, 1.4, reach));
    // Road print, a little worn; tufts lean over its rim.
    float rim = d + (tuft - 0.5) * 0.7;
    vec3 road = ${rgb(0x5d6470)} * (0.93 + 0.14 * nC.g);
    road = mix(road, ${rgb(0xf4f1ea)}, stripe(d, -0.55, 0.2) * smoothstep(0.12, 0.3, nC.b));
    col = mix(col, road, smoothstep(0.12, -0.12, rim));
  `,

  // Wiped lane on kitchen tiles; flour was spilled along the masking tape and
  // drifts out over patterned tiles with sauce splashes and herbs.
  kueche: `
    vec2 tp = w / 15.0;
    vec2 tid = floor(tp);
    vec2 tq = fract(tp);
    float dark = mod(tid.x + tid.y, 2.0);
    vec2 edge = min(tq, 1.0 - tq);
    float grout = 1.0 - smoothstep(0.006, 0.012, min(edge.x, edge.y));
    // Out there every tile carries an old-fashioned ornament.
    vec2 c = abs(tq - 0.5);
    float corner = length(vec2(0.5) - c);
    float orn = 1.0 - smoothstep(0.012, 0.02, abs(corner - 0.3));
    orn = max(orn, 1.0 - smoothstep(0.012, 0.02, abs(corner - 0.24)));
    float diamond = c.x + c.y;
    orn = max(orn, 1.0 - smoothstep(0.012, 0.02, abs(diamond - 0.17)));
    orn = max(orn, 1.0 - smoothstep(0.05, 0.06, diamond));
    orn = max(orn, 1.0 - smoothstep(0.1, 0.11, corner));
    vec3 tileA = mix(${rgb(0xf2e6d2)}, ${rgb(0x6f9aa8)}, orn * 0.75);
    vec3 tileB = mix(${rgb(0xcf8f6d)}, ${rgb(0xf3dcc0)}, orn * 0.8);
    vec3 outside = mix(tileA, tileB, dark) * (0.93 + 0.12 * nB.b);
    outside = mix(outside, ${rgb(0xb9a893)}, grout);
    // Splashes: tomato sauce, herbs, a wet spot.
    vec3 s = splat(w, 21.0, 2.6);
    vec3 juice = s.y < 0.4 ? ${rgb(0xc8402c)} : s.y < 0.7 ? ${rgb(0x6f9a3d)} : ${rgb(0xd9a441)};
    outside = mix(outside, juice, s.x * 0.8 * smoothstep(4.0, 6.0, wl));
    // Flour: thick beside the tape, then clouds and single dabs.
    float grain = texture2D(uNoise, w / 1.6).a;
    float flour = 1.0 - smoothstep(0.0, 8.5, d + (nB.r - 0.5) * 9.0 + (nC.r - 0.5) * 3.5 + (grain - 0.5) * 1.5);
    float dust = smoothstep(0.62, 0.8, nA.g) * 0.35 * (0.6 + 0.8 * grain);
    col = mix(outside, ${rgb(0xfbf7ee)} * (0.95 + 0.07 * nC.b), clamp(max(flour, dust), 0.0, 0.94));
    // The lane: wiped, cool slate tiles, so it stands out from the warm floor.
    vec3 lane = mix(${rgb(0xb7c4cd)}, ${rgb(0x8c9dab)}, dark) * (0.97 + 0.06 * nB.g);
    lane = mix(lane, ${rgb(0x75848f)}, grout);
    col = mix(col, lane, smoothstep(0.1, -0.1, d));
    // Masking tape with torn, wavy edges and a flour print on it.
    float tw = 0.42 + (texture2D(uNoise, w / 5.0).b - 0.5) * 0.3 + (grain - 0.5) * 0.18;
    vec3 tape = ${rgb(0xe3bf6a)} * (0.9 + 0.16 * nC.a);
    tape = mix(tape, ${rgb(0xfbf7ee)}, smoothstep(0.62, 0.8, nC.r) * 0.6);
    col = mix(col, tape, stripe(d, 0.0, tw));
  `,

  // Torn sheet of graph paper; watercolour bleeds from its edge into the wood,
  // pencil hatching around it, coffee rings and ink further out.
  schreibtisch: `
    vec3 wood = base * (0.9 + 0.18 * nA.b);
    // Coffee rings.
    vec2 cid = floor(w / 31.0);
    float r1 = hash(cid);
    vec2 cc = (cid + 0.25 + 0.5 * vec2(hash(cid + 7.1), hash(cid + 3.7))) * 31.0;
    float cr = length(w - cc) + (nC.r - 0.5) * 0.5;
    float ring = (1.0 - smoothstep(0.12, 0.42, abs(cr - 3.1))) * smoothstep(0.25, 0.5, nB.g) + 0.25 * smoothstep(3.1, 2.6, cr);
    wood = mix(wood, ${rgb(0x5a3417)}, ring * 0.55 * step(0.45, r1));
    // Doodled hatching in soft pencil, only in some places.
    float hatch = smoothstep(0.55, 0.95, sin((w.x * 0.8 + w.y) * 5.2 + nC.g * 2.5));
    wood = mix(wood, ${rgb(0x4a4038)}, hatch * 0.32 * smoothstep(0.56, 0.7, nA.r));
    // Watercolour: pale wash with a dark rim where it dried.
    float wash = d + (nB.r - 0.5) * 11.0 + (nC.g - 0.5) * 2.4 - 2.4;
    float wash2 = d + (nB.g - 0.5) * 13.0 + (nC.b - 0.5) * 2.0 - 5.0;
    vec3 tintA = mix(${rgb(0x4f8fd0)}, ${rgb(0x3fb0a0)}, smoothstep(0.35, 0.65, nA.g));
    tintA = mix(tintA, ${rgb(0xd8708f)}, smoothstep(0.58, 0.72, nA.a));
    vec3 tintB = mix(${rgb(0x76b8dc)}, ${rgb(0xf0c060)}, smoothstep(0.4, 0.6, nA.r));
    col = mix(wood, tintB, 0.42 * smoothstep(1.4, -0.6, wash2));
    col = mix(col, tintB * 0.8, 0.4 * (1.0 - smoothstep(0.0, 0.6, abs(wash2 - 1.0))));
    col = mix(col, tintA, 0.55 * smoothstep(1.2, -1.0, wash) * (0.75 + 0.5 * nC.a));
    col = mix(col, tintA * 0.7, 0.55 * (1.0 - smoothstep(0.0, 0.5, abs(wash - 0.9))));
    // Paper: faint squares, torn fibres at the edge, a thin shadow under it.
    float fibre = texture2D(uNoise, w / 1.1).a;
    float torn = d - 0.35 + (nC.r - 0.5) * 0.9 + (fibre - 0.5) * 0.5;
    col *= 1.0 - 0.3 * smoothstep(0.55, 0.0, torn);
    vec3 paper = ${rgb(0xf7f3e8)} * (0.96 + 0.05 * nB.b);
    vec2 g = abs(fract(w / 2.5) - 0.5) * 2.5;
    float sq = 1.0 - smoothstep(0.03, 0.03 + fwidth(w.x) * 1.5, 1.25 - max(g.x, g.y));
    paper = mix(paper, ${rgb(0xa9c6ec)}, sq * 0.45 * smoothstep(-0.7, -1.0, d));
    // Blue felt-tip line, not quite even.
    paper = mix(paper, ${rgb(0x2f62c9)}, stripe(d + (nC.g - 0.5) * 0.22, -0.55, 0.17 + 0.1 * nC.b));
    col = mix(col, mix(${rgb(0xfffdf6)}, paper, smoothstep(0.0, -0.25, torn)), smoothstep(0.06, -0.06, torn));
  `,

  // Somebody let the tub run over: fluffy bath mat along the lane, then foam
  // that laps like surf, then shallow water with moving light on the tiles.
  bad: `
    vec3 tiles = base;
    float swell = sin(uTime * 0.7 + nA.r * 12.0) * 0.7;
    vec2 flow = vec2(uTime * 0.022, uTime * 0.015);
    vec2 bend = (nB.rg - 0.5) * 0.12;
    float l1 = texture2D(uNoise, w / 17.0 + flow + bend).r;
    float l2 = texture2D(uNoise, w / 14.0 - flow.yx - bend).g;
    float caustic = pow(1.0 - min(abs(l1 - l2) * 3.6, 1.0), 5.0);
    float deep = smoothstep(2.0, 16.0, wl + (nB.b - 0.5) * 8.0);
    vec3 water = mix(tiles * ${rgb(0xa8e2ea)}, ${rgb(0x49b3c6)}, 0.35 + 0.3 * deep);
    water += ${rgb(0xdffcff)} * caustic * (0.32 + 0.12 * deep);
    // Foam edge with bubbles; patches of it float further out.
    float bub = cells(w * 0.85 + nB.rg * 2.0);
    float shore = wl + (nB.r - 0.5) * 5.5 + (nC.r - 0.5) * 2.2 - 2.2 + swell;
    float drift = texture2D(uNoise, mat2(0.8, 0.6, -0.6, 0.8) * w / 71.0 + flow * 0.2 + bend * 0.5).b;
    float foam = max(smoothstep(1.6, -0.6, shore), smoothstep(0.66, 0.74, drift + (nC.r - 0.5) * 0.1) * 0.8);
    vec3 foamCol = mix(${rgb(0xdcebf2)}, ${rgb(0xffffff)}, smoothstep(0.1, 0.45, bub));
    foamCol = mix(foamCol, ${rgb(0xf6d3e4)}, 0.4 * smoothstep(0.6, 0.8, nC.g));
    col = mix(water, foamCol, foam);
    col = mix(col, water * 0.82, (1.0 - smoothstep(0.0, 0.7, abs(shore - 1.9))) * 0.4 * (1.0 - foam));
    // Bath mat: pink plush, its fringe mixing with the foam.
    float plush = texture2D(uNoise, w / 1.4).a;
    vec3 mat_ = mix(${rgb(0xe88fae)}, ${rgb(0xf9c6d6)}, clamp(plush * 0.9 + (nB.g - 0.5) * 0.5 + 0.1, 0.0, 1.0));
    float fringe = wl + 0.5 + (plush - 0.5) * 1.6 + (nC.b - 0.5) * 1.2;
    col = mix(col, mat_, smoothstep(0.3, -0.3, fringe) * step(0.0, d));
    // The lane stays dry and bright, edged with a hand-laid mosaic line.
    vec3 lane = mix(tiles, vec3(dot(tiles, vec3(0.333))), 0.25) * 1.02;
    col = mix(col, lane, smoothstep(0.1, -0.1, d));
    vec2 mid = floor(w / 0.62);
    vec2 mf = abs(fract(w / 0.62) - 0.5);
    vec3 mosaic = mix(${rgb(0x1f98a8)}, ${rgb(0x46c4cc)}, hash(mid)) * (1.0 - 0.3 * smoothstep(0.4, 0.46, max(mf.x, mf.y)));
    col = mix(col, mosaic, stripe(d, 0.05, 0.46 + (plush - 0.5) * 0.25));
  `,

  // Green runner on a red rug; cotton-wool snow drifts against the presents
  // and thins out over the parquet, with glitter that catches the light.
  weihnachten: `
    vec3 floor_ = base * (0.86 + 0.24 * nA.b);
    vec2 np = w * 1.4;
    float needles = smoothstep(0.93, 0.98, sin(np.x * 2.0 + nC.r * 14.0) * sin(np.y * 2.3 + nC.g * 14.0));
    floor_ = mix(floor_, ${rgb(0x2f5d3a)}, needles * smoothstep(0.45, 0.65, nA.r) * 0.8);
    // Fluffy lumps, lit from one side.
    float fluff = texture2D(uNoise, w / 1.9).a;
    float lump = (nB.r - texture2D(uNoise, w / 10.0 + vec2(0.03, 0.03)).r) * 2.2 + (nC.b - 0.5) * 0.35 + (fluff - 0.5) * 0.2;
    vec3 snow = mix(${rgb(0xb9cbe6)}, ${rgb(0xffffff)}, clamp(0.72 + lump, 0.0, 1.0));
    // Rug with a woven zigzag.
    float zig = abs(fract((w.x + w.y) / 3.2) - 0.5) + abs(fract((w.x - w.y) / 3.2) - 0.5);
    vec3 rug = mix(${rgb(0x8f2024)}, ${rgb(0xb5373a)}, smoothstep(0.46, 0.54, zig)) * (0.88 + 0.24 * fluff);
    float rugEnd = wl + (fluff - 0.5) * 1.6;
    col = mix(floor_, rug, smoothstep(0.3, -0.3, rugEnd));
    // The drift: starts loosely on the rug, thick at the barrier, frays outwards.
    float inner = smoothstep(-2.0, 0.2, wl + (nB.g - 0.5) * 2.6 + (fluff - 0.5) * 1.6);
    float outer = 1.0 - smoothstep(4.5, 6.0, wl + (nB.r - 0.5) * 11.0 + (fluff - 0.5) * 3.0);
    float patch_ = smoothstep(0.62, 0.72, nA.g + (fluff - 0.5) * 0.07 + (nC.r - 0.5) * 0.05) * smoothstep(4.0, 9.0, wl);
    float cover = max(inner * outer, patch_) * smoothstep(0.7, 1.4, d);
    col *= 1.0 - 0.22 * cover * (1.0 - cover) * 4.0;
    col = mix(col, snow, cover);
    // Runner with a glitter border.
    vec3 runner = ${rgb(0x2f5d3a)} * (0.9 + 0.2 * fluff);
    col = mix(col, runner, smoothstep(0.1, -0.1, d + (fluff - 0.5) * 0.3));
    vec2 gid = floor(w * 2.6);
    float spark = step(0.55, hash(gid)) * (0.55 + 0.45 * sin(uTime * 2.2 + hash(gid + 5.0) * 40.0));
    col = mix(col, mix(${rgb(0xc9962e)}, ${rgb(0xffe08a)}, spark), stripe(d, -0.55, 0.22 + 0.12 * nC.a));
    vec2 sid = floor(w * 1.1);
    float twinkle = step(0.965, hash(sid)) * smoothstep(0.35, 0.1, length(fract(w * 1.1) - 0.5)) * max(0.0, sin(uTime * 1.7 + hash(sid + 9.0) * 60.0));
    col += ${rgb(0xfff2c0)} * twinkle * (0.35 + 0.65 * cover) * step(0.6, d);
  `,

  // Fine sand, raked beside the barriers, damp here and there. The track is patted
  // firm, with ruts in it and a loose ridge at the edge. Lawn beyond the wooden frame.
  sandkasten: `
    float grain = texture2D(uNoise, w / 1.3).a;
    vec3 sand = mix(${rgb(0xddbb7c)}, ${rgb(0xf3deaf)}, clamp(nB.r * 0.6 + (grain - 0.5) * 0.45 + 0.2, 0.0, 1.0));
    float damp = smoothstep(0.58, 0.7, nA.g + (nC.r - 0.5) * 0.08);
    sand = mix(sand, ${rgb(0xc49c60)}, 0.5 * damp);
    // Ripples, and the lines of a rake that follow the track.
    float ripple = 0.5 + 0.5 * sin(dot(w, vec2(0.5, 0.86)) * 2.3 + nB.g * 9.0);
    sand *= 0.96 + 0.06 * smoothstep(0.3, 0.8, ripple) * (1.0 - damp);
    float rake = 0.5 + 0.5 * sin(wl * 5.2 + (nC.b - 0.5) * 1.4);
    sand *= 1.0 - 0.13 * smoothstep(0.45, 0.85, rake) * smoothstep(1.4, 2.2, wl) * smoothstep(7.5, 5.5, wl + (nB.b - 0.5) * 3.0);
    // Glittering grains.
    vec2 gid = floor(w * 2.2);
    sand += 0.16 * step(0.965, hash(gid)) * smoothstep(0.3, 0.1, length(fract(w * 2.2) - 0.5));
    // The lawn around the sandpit: daisies and clover.
    vec3 lawn = mix(${rgb(0x5f9f42)}, ${rgb(0x8cc75c)}, clamp(nB.r * 0.8 + (grain - 0.5) * 0.5 + 0.1, 0.0, 1.0));
    lawn = mix(lawn, ${rgb(0x4d8a3a)}, 0.5 * smoothstep(0.55, 0.7, nA.b));
    vec2 fid = floor(w * 0.9);
    vec2 fo = vec2(hash(fid + 2.3), hash(fid + 8.1)) * 0.5 + 0.25;
    float fl = length(fract(w * 0.9) - fo);
    float blooms = step(1.0 - 0.05 - 0.4 * smoothstep(0.55, 0.75, nB.a), hash(fid));
    lawn = mix(lawn, ${rgb(0xffffff)}, smoothstep(0.26, 0.18, fl) * blooms);
    lawn = mix(lawn, ${rgb(0xf6c93a)}, smoothstep(0.12, 0.08, fl) * blooms);
    float beyond = max(max(${FRAME.x0.toFixed(1)} - w.x, w.x - ${FRAME.x1.toFixed(1)}), max(${FRAME.y0.toFixed(1)} - w.y, w.y - ${FRAME.y1.toFixed(1)}));
    // Sand gets over the edge, whatever you tell them.
    col = mix(sand, lawn, smoothstep(0.0, 0.6, beyond - 5.5 * smoothstep(0.5, 0.75, nB.b + (nC.g - 0.5) * 0.3)));
    // The track.
    float edge = d + (nC.r - 0.5) * 0.9 + (grain - 0.5) * 0.4;
    vec3 firm = mix(${rgb(0xb78c52)}, ${rgb(0xcba268)}, clamp(nB.a * 0.7 + grain * 0.4 - 0.05, 0.0, 1.0));
    firm = mix(firm, ${rgb(0xa57a44)}, 0.45 * (stripe(d, -2.1 + (nB.g - 0.5) * 0.5, 0.32) + stripe(d, -3.9 + (nB.g - 0.5) * 0.5, 0.32)));
    // Chevrons of the tyres.
    firm *= 1.0 - 0.06 * step(0.5, fract(dot(w, vec2(1.3, 0.7)))) * smoothstep(-1.4, -2.0, d);
    vec3 dry = mix(firm, sand, 0.35);
    firm = mix(firm, dry, step(ds, dm));
    col = mix(col, firm, smoothstep(0.3, -0.3, edge));
    col = mix(col, ${rgb(0xf8e8c2)}, 0.75 * stripe(edge, 0.25, 0.28));
    col = mix(col, ${rgb(0x94703f)}, 0.3 * stripe(edge, -0.25, 0.16));
  `,

  // A farm track with two ruts, pasture on both sides, fields beyond, cobbles
  // in the yard and a concrete lane past the diesel pump.
  bauernhof: `
    float blade = texture2D(uNoise, w / 1.7).a;
    float fuzz = (nB.b - 0.5) * 0.25 + (blade - 0.5) * 0.18;
    vec3 lawn = mix(${rgb(0x68a444)}, ${rgb(0x93c95a)}, clamp(nB.r * 0.8 + (blade - 0.5) * 0.45 + 0.1, 0.0, 1.0));
    vec3 clover = mix(${rgb(0x4b8f3c)}, ${rgb(0x64a548)}, blade);
    col = mix(lawn, clover, smoothstep(0.5, 0.66, nA.b + fuzz) * 0.8);
    // Buttercups, daisies and poppies in drifts.
    vec2 fid = floor(w * 0.9);
    vec2 fo = vec2(hash(fid + 2.3), hash(fid + 8.1)) * 0.5 + 0.25;
    float bloom = smoothstep(0.24, 0.17, length(fract(w * 0.9) - fo)) * step(1.0 - 0.03 - 0.42 * smoothstep(0.58, 0.78, nB.a), hash(fid));
    float fk = hash(fid + 4.4);
    col = mix(col, fk < 0.45 ? ${rgb(0xf6d23c)} : fk < 0.8 ? ${rgb(0xffffff)} : ${rgb(0xe2402e)}, bloom * smoothstep(1.5, 3.0, wl));
    // Fields: stubble and ploughed earth, each with its rows, well away from the track.
    vec2 plot = floor(mat2(0.94, 0.34, -0.34, 0.94) * w / 62.0 + 0.3);
    float crop = hash(plot + 3.7);
    float turn = hash(plot + 9.2) * 3.14;
    float row = 0.5 + 0.5 * sin(dot(w, vec2(cos(turn), sin(turn))) * 2.9);
    vec3 stubble = mix(${rgb(0xcfae58)}, ${rgb(0xe9cf85)}, clamp(blade * 0.7 + row * 0.35, 0.0, 1.0));
    vec3 earth = mix(${rgb(0x6f4f33)}, ${rgb(0x94704a)}, clamp(row * 0.7 + blade * 0.3, 0.0, 1.0));
    vec3 sprout = mix(earth, ${rgb(0x7fb648)}, smoothstep(0.62, 0.85, row + (blade - 0.5) * 0.4));
    float far = smoothstep(26.0, 30.0, wl + (nB.g - 0.5) * 3.0);
    col = mix(col, crop < 0.34 ? stubble : crop < 0.55 ? earth : crop < 0.75 ? sprout : col, far);
    // The maize stands in bare earth.
    float maize = smoothstep(2.0, -1.0, max(abs(w.x + 112.0) - 45.0, max(118.0 - w.y, w.y - 181.0)) + (nB.r - 0.5) * 3.0) * smoothstep(0.6, 1.6, wl);
    col = mix(col, mix(earth, ${rgb(0x7a9440)}, 0.25 * blade), maize);
    // The yard: rounded cobbles, moss in the joints.
    float yard = smoothstep(1.5, -1.5, max(abs(w.x + 46.0) - 104.0, max(w.y + 148.0, -176.0 - w.y)) + (nB.r - 0.5) * 5.0 + (nC.g - 0.5) * 2.0);
    vec3 cobble = mix(${rgb(0x8d8678)}, ${rgb(0xb8b0a0)}, hash(floor(w * 1.15)) * 0.6 + 0.4 * nC.r);
    float joint = smoothstep(0.34, 0.5, cells(w * 1.15));
    col = mix(col, mix(cobble, ${rgb(0x6c7a48)}, joint * 0.8), yard);
    ${WATER}
    // Dusty shoulder, then the track: gravelly earth, two ruts on each side, grass where nobody drives.
    float shoulder = d + (nB.g - 0.5) * 2.4 + (nC.b - 0.5) * 1.2 + (blade - 0.5) * 0.8;
    vec3 dust = mix(${rgb(0xa88c5e)}, ${rgb(0xcbb48a)}, smoothstep(0.2, 0.7, cells(w * 1.9)));
    col = mix(col, dust, smoothstep(1.6, 0.3, shoulder) * 0.8);
    float rim = d + (nC.r - 0.5) * 0.9 + (blade - 0.5) * 0.5;
    vec3 track = mix(${rgb(0xa58560)}, ${rgb(0xc4a67e)}, clamp(nB.a * 0.6 + nC.a * 0.4, 0.0, 1.0));
    track = mix(track, ${rgb(0xd6c09c)}, 0.5 * smoothstep(0.42, 0.25, cells(w * 1.5)));
    float ruts = stripe(d, -2.0 + (nB.g - 0.5) * 0.6, 0.45) + stripe(d, -4.0 + (nB.g - 0.5) * 0.6, 0.45);
    track = mix(track, ${rgb(0x86684a)}, 0.5 * ruts);
    vec3 path = mix(${rgb(0x7f6140)}, ${rgb(0x9f7f58)}, clamp(nC.b * 0.6 + blade * 0.5, 0.0, 1.0));
    // Side roads: the earth between the maize, and the concrete of the pit lane.
    float lane = smoothstep(-90.0, -110.0, w.y);
    vec3 pit = ${rgb(0x9a9c9a)} * (0.94 + 0.1 * nC.b);
    pit = mix(pit, ${rgb(0xf7f6f0)}, stripe(ds, -0.4, 0.11));
    track = mix(track, mix(path, pit, lane), smoothstep(0.1, -0.1, ds) * smoothstep(-0.2, 0.6, dm));
    col = mix(col, track, smoothstep(0.3, -0.3, mix(rim, d, lane * step(ds, dm))));
  `,

  // Tarmac crumbling into a gravel shoulder, then lawn, meadow and leaf litter.
  // A stream winds from the pond under the wooden bridge out of the picture.
  waldpark: `
    float blade = texture2D(uNoise, w / 1.7).a;
    vec3 lawn = mix(${rgb(0x5f9f42)}, ${rgb(0x86c25a)}, clamp(nB.r * 0.8 + (blade - 0.5) * 0.45 + 0.1, 0.0, 1.0));
    vec3 meadow = mix(${rgb(0x8db455)}, ${rgb(0xb3bd66)}, clamp(nC.g * 0.6 + blade * 0.5 - 0.05, 0.0, 1.0));
    vec3 litter = mix(${rgb(0x6d5a35)}, ${rgb(0x93783f)}, clamp(blade * 0.8 + nC.r * 0.3, 0.0, 1.0));
    vec3 moss = mix(${rgb(0x3f7f3a)}, ${rgb(0x5c9a45)}, blade);
    float fuzz = (nB.b - 0.5) * 0.25 + (blade - 0.5) * 0.18;
    col = mix(lawn, moss, smoothstep(0.5, 0.66, nA.b + fuzz) * 0.85);
    col = mix(col, meadow, smoothstep(0.56, 0.68, nA.r + fuzz) * smoothstep(-2.0, 3.0, wl));
    col = mix(col, litter, smoothstep(0.62, 0.8, nA.g + fuzz) * 0.7 * smoothstep(1.0, 7.0, wl));
    // Flowers: little dots, in drifts.
    vec2 fid = floor(w * 0.9);
    float fh = hash(fid);
    vec2 fo = vec2(hash(fid + 2.3), hash(fid + 8.1)) * 0.5 + 0.25;
    float bloom = smoothstep(0.24, 0.17, length(fract(w * 0.9) - fo)) * step(1.0 - 0.04 - 0.4 * smoothstep(0.58, 0.8, nB.a), fh);
    float fk = hash(fid + 4.4);
    vec3 petal = fk < 0.4 ? ${rgb(0xffffff)} : fk < 0.65 ? ${rgb(0xf6d04a)} : fk < 0.85 ? ${rgb(0xe88fb4)} : ${rgb(0x9d8be0)};
    col = mix(col, petal, bloom * smoothstep(1.5, 3.0, d));
    // Gravel shoulder, swallowed by grass here and there.
    float shoulder = d + (nB.g - 0.5) * 3.4 + (nC.b - 0.5) * 1.5 + (blade - 0.5) * 0.9;
    vec3 gravel = mix(${rgb(0x9a8660)}, ${rgb(0xc4b48e)}, smoothstep(0.2, 0.7, cells(w * 1.9)));
    col = mix(col, gravel, smoothstep(2.3, 0.7, shoulder) * 0.92);
    ${WATER}
    // Roads: tarmac with a nibbled rim; the forest path merges into it.
    float rimM = dm + (nC.r - 0.5) * 0.9 + (blade - 0.5) * 0.4;
    float rimS = ds + (nC.r - 0.5) * 1.4 + (blade - 0.5) * 0.7 + (nB.b - 0.5) * 0.8;
    vec3 dirt = mix(${rgb(0x7d5f3c)}, ${rgb(0xa3835a)}, clamp(nC.b * 0.6 + blade * 0.5 - 0.05, 0.0, 1.0));
    dirt = mix(dirt, ${rgb(0x74903f)}, 0.45 * (1.0 - smoothstep(0.2, 0.9, abs(ds + 2.8) + (blade - 0.5))));
    col = mix(col, dirt, smoothstep(0.35, -0.35, rimS));
    vec3 tar = ${rgb(0x5a5d63)} * (0.9 + 0.12 * nB.a + 0.1 * blade);
    tar = mix(tar, dirt, 0.55 * smoothstep(0.5, -2.0, rimS) * smoothstep(-3.5, 0.5, rimM));
    tar = mix(tar, ${rgb(0xeceae2)}, 0.85 * stripe(dm, -0.6, 0.13) * smoothstep(0.22, 0.4, nC.b) * step(0.3, ds));
    col = mix(col, tar, smoothstep(0.1, -0.1, rimM));
  `,

  // City streets: smooth tarmac, granite kerb, paved squares with gardens, and
  // the harbour: deep water with moving light, brighter along the quay wall.
  monaco: `
    vec2 pv = mat2(0.94, 0.34, -0.34, 0.94) * w / 1.6;
    pv.x += 0.5 * mod(floor(pv.y), 2.0);
    vec2 pq = abs(fract(pv) - 0.5);
    float joint = smoothstep(0.455, 0.49, max(pq.x, pq.y));
    vec3 paving = mix(${rgb(0xd9ccb4)}, ${rgb(0xc7b697)}, hash(floor(pv)) * 0.7 + nB.r * 0.3);
    paving = mix(paving, ${rgb(0xa39478)}, joint * 0.55);
    paving *= 0.93 + 0.12 * nB.g;
    // Lawns and flower beds between the houses.
    float blade = texture2D(uNoise, w / 1.7).a;
    vec3 lawn = mix(${rgb(0x5f8f45)}, ${rgb(0x86b05a)}, clamp(nC.r * 0.7 + (blade - 0.5) * 0.5 + 0.15, 0.0, 1.0));
    vec2 fid = floor(w * 1.1);
    float bloom = smoothstep(0.3, 0.2, length(fract(w * 1.1) - 0.5)) * step(0.8, hash(fid)) * smoothstep(0.5, 0.62, nB.a);
    lawn = mix(lawn, hash(fid + 3.0) < 0.5 ? ${rgb(0xd9486e)} : ${rgb(0xf4e9d0)}, bloom);
    float green = smoothstep(0.53, 0.56, nA.g + (nB.b - 0.5) * 0.16) * smoothstep(4.0, 5.0, wl) * smoothstep(7.0, 8.0, land);
    vec3 town = mix(paving, lawn, green);
    town = mix(town, ${rgb(0xe9dfca)}, (1.0 - smoothstep(0.25, 0.35, abs(green - 0.5))) * 0.8);
    // Strip up to the barrier: darker tarmac, dusty next to the wall.
    vec3 apron = ${rgb(0x6b6d70)} * (0.92 + 0.14 * nC.a);
    col = mix(apron, town, smoothstep(0.3, 0.9, wl));
    // Quay wall and water.
    vec2 flow = vec2(uTime * 0.016, uTime * 0.011);
    float r1 = texture2D(uNoise, w / 19.0 + flow).r;
    float r2 = texture2D(uNoise, w / 15.0 - flow.yx + 0.4).g;
    float glint = pow(1.0 - min(abs(r1 - r2) * 4.2, 1.0), 7.0);
    vec3 water = mix(${rgb(0x2fa3b8)}, ${rgb(0x14608f)}, smoothstep(-1.0, -26.0, land + (nB.r - 0.5) * 9.0));
    water *= 0.92 + 0.16 * nB.a;
    water += ${rgb(0xdff6ff)} * glint * 0.2;
    water = mix(water, ${rgb(0x0d4561)}, 0.5 * smoothstep(-1.4, -0.2, land));
    water = mix(water, ${rgb(0xe8fbff)}, 0.45 * (1.0 - smoothstep(0.0, 0.22, abs(land + 1.5 + 0.25 * sin(uTime * 0.9 + nB.b * 12.0)))));
    vec3 lip = ${rgb(0xefe7d6)} * (0.93 + 0.1 * nC.g);
    col = mix(col, lip, smoothstep(1.3, 1.15, land));
    col = mix(col, water, smoothstep(0.1, -0.1, land));
    ${RACE_ROAD}
  `,

  // By the sea: dunes with marram grass, gravel beside the road, a
  // brick promenade, the beach, and waves rolling in.
  beachcity: `
    float grain = texture2D(uNoise, w / 1.9).a;
    vec3 sand = mix(${rgb(0xd9c28c)}, ${rgb(0xead8ab)}, clamp(nB.g * 0.7 + (grain - 0.5) * 0.5 + 0.15, 0.0, 1.0));
    // Dunes: grass in drifts, moss in the hollows.
    vec3 marram = mix(${rgb(0x8b9a55)}, ${rgb(0xb5b878)}, clamp(grain * 0.9 + (nC.r - 0.5) * 0.6, 0.0, 1.0));
    float fuzz = (nB.b - 0.5) * 0.3 + (grain - 0.5) * 0.3;
    vec3 dune = mix(sand, marram, smoothstep(0.46, 0.6, nA.g + fuzz) * 0.85);
    dune = mix(dune, mix(${rgb(0x71824a)}, ${rgb(0x8d9a5c)}, grain), smoothstep(0.6, 0.72, nA.r + fuzz) * 0.8);
    // Beach: ripples from the wind, footprints, a line of shells where the tide turned.
    vec3 beach = mix(${rgb(0xe9d6a6)}, ${rgb(0xf3e5bf)}, clamp(nB.r * 0.6 + (grain - 0.5) * 0.4 + 0.2, 0.0, 1.0));
    beach *= 0.97 + 0.05 * smoothstep(0.2, 0.8, 0.5 + 0.5 * sin(land * 3.1 + nB.g * 14.0 + nC.r * 5.0)) * smoothstep(8.0, 14.0, land);
    vec2 step1 = floor(w * 1.4);
    beach *= 1.0 - 0.09 * smoothstep(0.34, 0.24, length(fract(w * 1.4) - 0.5)) * step(0.62, hash(step1)) * smoothstep(0.42, 0.6, nB.a);
    float tide = land + (nB.b - 0.5) * 3.0 + (nC.g - 0.5) * 1.2;
    beach = mix(beach, ${rgb(0xb79f73)}, 0.4 * (1.0 - smoothstep(0.0, 0.35, abs(tide - 6.6))) * step(0.35, grain));
    beach = mix(${rgb(0xb79a68)}, beach, smoothstep(1.6, 5.2, tide));
    vec3 town = mix(beach, dune, smoothstep(29.0, 33.0, land + (nB.g - 0.5) * 2.0));
    // Promenade: clinker in a herringbone, a pale kerb on both sides.
    vec2 pv = mat2(0.3846, 0.9231, -0.9231, 0.3846) * w;
    vec2 pb = vec2(pv.x / 0.9 + 0.5 * mod(floor(pv.y / 0.45), 2.0), pv.y / 0.45);
    vec2 pq = abs(fract(pb) - 0.5);
    vec3 brick = mix(${rgb(0xb9765a)}, ${rgb(0xcf9070)}, hash(floor(pb)));
    brick = mix(brick, ${rgb(0x9c6a54)}, 0.6 * smoothstep(0.42, 0.48, max(pq.x, pq.y)) * (1.0 - smoothstep(0.25, 0.6, fwidth(pb.y))));
    float walk = smoothstep(27.4, 27.6, land) * smoothstep(31.1, 30.9, land);
    brick = mix(brick, ${rgb(0xf1eadb)}, stripe(land, 27.75, 0.2) + stripe(land, 30.75, 0.2));
    town = mix(town, brick, walk);
    // Between road and barrier: raked gravel, sand blown across it.
    vec3 gravel = mix(${rgb(0xb9ab8c)}, ${rgb(0xd8ccae)}, smoothstep(0.15, 0.7, cells(w * 2.1)));
    gravel *= 0.94 + 0.09 * smoothstep(0.3, 0.7, 0.5 + 0.5 * sin(d * 5.2 + nC.b * 1.5));
    gravel = mix(gravel, sand, smoothstep(0.5, 0.75, nB.a + fuzz) * 0.8);
    gravel = mix(gravel, marram, smoothstep(1.4, 0.2, d + (nB.g - 0.5) * 2.0) * 0.55);
    col = mix(gravel, town, smoothstep(0.2, 0.9, wl));
    // The sea: shallow and green at the beach, then blue; two rows of breakers and a hem of foam.
    float swell = 0.5 * sin(uTime * 0.55 + nA.r * 9.0);
    float edge = land + 0.6 + swell + (nB.r - 0.5) * 1.6 + (nC.r - 0.5) * 0.5;
    vec2 flow = vec2(uTime * 0.02, uTime * 0.012);
    float r1 = texture2D(uNoise, w / 17.0 + flow).r;
    float r2 = texture2D(uNoise, w / 13.0 - flow.yx + 0.4).g;
    float glint = pow(1.0 - min(abs(r1 - r2) * 4.2, 1.0), 7.0);
    vec3 water = mix(${rgb(0x8fcdc4)}, ${rgb(0x3a9ab5)}, smoothstep(-0.5, -13.0, edge));
    water = mix(water, ${rgb(0x1f6f9c)}, smoothstep(-12.0, -42.0, edge));
    water *= 0.93 + 0.14 * nB.a;
    water += ${rgb(0xe6fbff)} * glint * 0.18;
    float roll = fract((land + (nB.g - 0.5) * 5.0) / 9.0 - uTime * 0.09);
    float crest = smoothstep(0.0, 0.05, roll) * smoothstep(0.3, 0.06, roll) * smoothstep(0.36, 0.56, r1 + (nC.a - 0.5) * 0.3) * smoothstep(-25.0, -7.0, land) * smoothstep(-0.5, -4.0, land);
    water = mix(water, ${rgb(0xf6fdff)}, crest * 0.85);
    water = mix(water, ${rgb(0xfbffff)}, 0.85 * (1.0 - smoothstep(0.15, 0.7, abs(edge + 0.5))));
    col = mix(col, ${rgb(0x9f8760)}, 0.55 * smoothstep(2.4, 0.0, edge));
    col = mix(col, water, smoothstep(0.1, -0.1, edge));
    ${RACE_ROAD}
  `,

  // Raked gravel in the run-off areas, a mown verge behind the barrier, then meadows and copses.
  eifelgp: `
    ${eifel("smoothstep(0.55, 0.68, nA.g + fuzz) * smoothstep(6.0, 14.0, wl)", gravelTraps())}
    ${RACE_ROAD}
  `,

  // Gravel around today's course. The old one lies in the pine forest beyond
  // (everything east of the pits that is nearer to a side road): nobody has
  // mended it for years, grass grows in the cracks, needles drift across.
  deutschlandring: `
    float old = smoothstep(-236.0, -228.0, w.x) * smoothstep(1.0, -1.0, ds - dm);
    ${eifel("max(old * (0.35 + 0.5 * smoothstep(0.35, 0.6, nB.r)), smoothstep(5.0, 12.0, wl + (nB.r - 0.5) * 5.0) * (0.35 + 0.65 * smoothstep(0.42, 0.58, nA.g + fuzz)))", gravelTraps("old"))}
    ${raceRoad("old")}
    vec3 worn = ${rgb(0x6d6c68)} * (0.86 + 0.16 * nB.a + 0.14 * nC.a);
    worn = mix(worn, ${rgb(0x57575a)}, 0.7 * smoothstep(0.58, 0.61, nA.b + (nC.g - 0.5) * 0.04));
    float crack = smoothstep(0.03, 0.008, abs(nC.b - 0.5)) * smoothstep(0.4, 0.56, nB.g);
    crack = max(crack, smoothstep(0.022, 0.006, abs(nB.b - 0.5)));
    worn = mix(worn, mix(${rgb(0x35353a)}, ${rgb(0x5c7a3c)}, smoothstep(0.42, 0.6, nA.a)), crack * 0.85);
    // What is left of the white lines, and the drift of needles along the edge.
    worn = mix(worn, ${rgb(0xe4e2d8)}, 0.6 * stripe(ds, -0.5, 0.12) * smoothstep(0.42, 0.58, nC.r));
    worn = mix(worn, needles, 0.75 * smoothstep(-1.9, 0.1, ds + (nB.r - 0.5) * 2.6 + (blade - 0.5) * 0.8));
    vec2 lf = floor(w * 1.6);
    float litter = smoothstep(0.2, 0.12, length(fract(w * 1.6) - 0.3 - 0.4 * vec2(hash(lf + 1.7), hash(lf + 5.2)))) * step(0.86, hash(lf));
    worn = mix(worn, hash(lf + 9.1) < 0.5 ? ${rgb(0xa8642c)} : ${rgb(0x7d5a30)}, litter);
    col = mix(col, worn, old * smoothstep(0.25, -0.25, ds + (nC.r - 0.5) * 0.8) * smoothstep(-0.3, 0.7, dm));
  `,

  // Gravel, mown verges, then rolling meadows with a few copses and ripe fields.
  karlmayring: `
    ${eifel("smoothstep(0.62, 0.72, nA.g + fuzz) * smoothstep(8.0, 16.0, wl)", gravelTraps())}
    float field1 = smoothstep(0.6, 0.63, nA.a + (nB.g - 0.5) * 0.08) * smoothstep(12.0, 15.0, wl);
    vec3 corn = mix(${rgb(0xc9ab55)}, ${rgb(0xe0c878)}, clamp(blade * 0.7 + nC.g * 0.4, 0.0, 1.0));
    corn *= 0.93 + 0.09 * smoothstep(0.35, 0.65, 0.5 + 0.5 * sin(dot(w, vec2(0.8, 0.6)) * 2.6));
    col = mix(col, corn, field1);
    ${RACE_ROAD}
  `,

  // An old gravel pit: gravel beside the road, sandy patches, and the wood in the west where the track winds through it.
  schumiring: `
    ${eifel("smoothstep(3.0, 8.0, wl + (nB.r - 0.5) * 4.0) * max(smoothstep(-40.0, -62.0, w.x + (nA.r - 0.5) * 30.0), smoothstep(0.58, 0.7, nA.g + fuzz))", gravelTraps())}
    vec3 sand = mix(${rgb(0xb9a87e)}, ${rgb(0xd6c89f)}, smoothstep(0.2, 0.7, cells(w * 1.7)));
    col = mix(col, sand, 0.85 * smoothstep(0.62, 0.68, nA.a + (nB.g - 0.5) * 0.12) * smoothstep(8.0, 12.0, wl));
    ${RACE_ROAD}
  `,

  // Grass right up to the tarmac, needles and moss under the trees, a dusty short cut.
  eifelschleife: `
    ${eifel("smoothstep(1.5, 5.0, wl + (nB.r - 0.5) * 5.0) * (0.55 + 0.45 * smoothstep(0.4, 0.6, nA.g + fuzz))", `
    vec3 dust = mix(${rgb(0x8d7a55)}, ${rgb(0xb5a37c)}, smoothstep(0.2, 0.7, cells(w * 1.9)));
    col = mix(col, dust, smoothstep(1.1, 0.2, d + (nB.g - 0.5) * 1.6 + (blade - 0.5) * 0.6) * 0.85);`)}
    vec3 tar = ${rgb(0x56595e)} * (0.9 + 0.13 * nB.a + 0.1 * nC.a);
    // Mended a hundred times.
    tar = mix(tar, ${rgb(0x44474d)}, 0.7 * smoothstep(0.57, 0.6, nA.b + (nC.g - 0.5) * 0.04));
    tar = mix(tar, ${rgb(0x6b6e72)}, 0.6 * smoothstep(0.61, 0.64, nB.r));
    float rimS = ds + (nC.r - 0.5) * 1.2 + (blade - 0.5) * 0.7;
    vec3 dirt = mix(${rgb(0x7d5f3c)}, ${rgb(0xa3835a)}, clamp(nC.b * 0.6 + blade * 0.5 - 0.05, 0.0, 1.0));
    dirt = mix(dirt, ${rgb(0x6d8a3f)}, 0.45 * (1.0 - smoothstep(0.2, 0.9, abs(ds + 2.9) + (blade - 0.5))));
    col = mix(col, dirt, smoothstep(0.35, -0.35, rimS));
    tar = mix(tar, dirt, 0.5 * smoothstep(0.5, -2.0, rimS) * smoothstep(-3.0, 0.5, dm));
    tar = mix(tar, ${rgb(0xf0efe9)}, 0.92 * stripe(dm, -0.45, 0.12) * step(0.4, ds));
    col = mix(col, tar, smoothstep(0.08, -0.08, dm));
  `,
};

/** Tracks without their own snippet: soft edges in the theme's colours. */
function fallback(t: Track): string {
  const th = t.def.theme;
  return `
    float rough = (nB.r - 0.5) * 6.0 + (nC.r - 0.5) * 2.0;
    col = mix(base, ${rgb(th.runoff ?? th.grassPatch)}, smoothstep(2.0, -1.0, wl + rough));
    vec3 road = mix(${rgb(th.road)}, ${rgb(th.edgeColor ?? 0xf4f1ea)}, stripe(d, -0.55, 0.2));
    col = mix(col, road, smoothstep(0.2, -0.2, d + (nC.g - 0.5) * 0.5));
  `;
}

const COMMON = `
  uniform sampler2D uField;
  uniform vec4 uFieldRect;
  uniform sampler2D uNoise;
  uniform float uTime;
  uniform vec4 uPond;
  uniform vec2 uBridge;
  uniform vec2 uSlope;
  varying vec2 vSim;

  vec3 field(vec2 p) { return texture2D(uField, (p - uFieldRect.xy) * uFieldRect.zw).xyz; }
  /** Metres from the sea, negative on it. */
  float shore(vec2 p) {
    vec2 u = (p - uFieldRect.xy) * uFieldRect.zw;
    return texture2D(uField, u).w + dot((u - clamp(u, 0.0, 1.0)) / uFieldRect.zw, uSlope);
  }
  /** Random number per cell. */
  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  /** A line of half-width w around distance c from the road edge. */
  float stripe(float d, float c, float w) {
    float a = max(fwidth(d), 0.04);
    return 1.0 - smoothstep(w - a * 0.5, w + a, abs(d - c));
  }
  /** Distance to the nearest of a jittered set of points (bubbles, pebbles). */
  float cells(vec2 p) {
    vec2 i = floor(p);
    vec2 f = p - i;
    float m = 1.0;
    for (int y = -1; y <= 1; y++)
      for (int x = -1; x <= 1; x++) {
        vec2 g = vec2(float(x), float(y));
        vec2 o = g + 0.15 + 0.7 * vec2(hash(i + g), hash(i + g + 19.7)) - f;
        m = min(m, dot(o, o));
      }
    return sqrt(m);
  }
  /** Splashes on a grid of cells: x = coverage, y = random kind. */
  vec3 splat(vec2 p, float size, float r) {
    vec2 i = floor(p / size);
    float k = hash(i + 0.5);
    vec2 c = (i + 0.3 + 0.4 * vec2(hash(i + 3.1), hash(i + 6.2))) * size;
    vec2 v = p - c;
    float wob = texture2D(uNoise, p / 7.0).g;
    float a = smoothstep(0.25, -0.25, length(v) - r * (0.45 + 1.1 * wob));
    vec2 dq = floor(p / 1.5);
    float drops = smoothstep(0.32, 0.25, length(fract(p / 1.5) - 0.5)) * step(0.8, hash(dq)) * smoothstep(r * 2.6, r, length(v));
    return vec3(max(a, drops) * step(0.4, k), hash(i + 8.8), k);
  }
${STREAM_GLSL}
`;

let noiseTex: THREE.DataTexture | null = null;

/** Tileable cloud noise, four independent layers in one texture (shared by all tracks). */
function noiseTexture(): THREE.DataTexture {
  if (noiseTex) return noiseTex;
  const n = 256;
  const data = new Uint8Array(n * n * 4);
  for (let ch = 0; ch < 4; ch++) {
    const sum = new Float32Array(n * n);
    // Layer 4 is finer: it draws fibres, blades and grains.
    const start = ch === 3 ? 16 : 4;
    let amp = 1;
    for (let oct = 0, f = start; oct < 4; oct++, f *= 2, amp *= 0.55) {
      const rng = mulberry32(ch * 71 + oct * 13 + 5);
      const lat = Float32Array.from({ length: f * f }, () => rng());
      const s = f / n;
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const fx = x * s;
          const fy = y * s;
          const ix = Math.floor(fx);
          const iy = Math.floor(fy);
          let u = fx - ix;
          let v = fy - iy;
          u = u * u * (3 - 2 * u);
          v = v * v * (3 - 2 * v);
          const x1 = (ix + 1) % f;
          const y1 = ((iy + 1) % f) * f;
          const a = lat[iy * f + ix] * (1 - u) + lat[iy * f + x1] * u;
          const b = lat[y1 + ix] * (1 - u) + lat[y1 + x1] * u;
          sum[y * n + x] += (a * (1 - v) + b * v) * amp;
        }
    }
    // Stretch to a predictable spread around 0.5.
    let mean = 0;
    for (const v of sum) mean += v;
    mean /= sum.length;
    let dev = 0;
    for (const v of sum) dev += (v - mean) ** 2;
    dev = Math.sqrt(dev / sum.length);
    for (let i = 0; i < sum.length; i++) data[i * 4 + ch] = Math.max(0, Math.min(255, Math.round(127.5 + ((sum[i] - mean) / dev) * 46)));
  }
  noiseTex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.magFilter = THREE.LinearFilter;
  noiseTex.minFilter = THREE.LinearMipmapLinearFilter;
  noiseTex.generateMipmaps = true;
  noiseTex.needsUpdate = true;
  return noiseTex;
}

function fieldTexture(t: Track): { tex: THREE.DataTexture; rect: THREE.Vector4 } {
  const f = buildGroundField(t);
  const half = new Uint16Array(f.w * f.h * 4);
  const coast = coastOf(t);
  for (let i = 0; i < f.w * f.h; i++) {
    for (let c = 0; c < 3; c++) half[i * 4 + c] = THREE.DataUtils.toHalfFloat(f.data[i * 3 + c]);
    half[i * 4 + 3] = THREE.DataUtils.toHalfFloat(coast ? coast.land(f.x0 + (i % f.w) * f.cell, f.y0 + Math.floor(i / f.w) * f.cell) : 99);
  }
  const tex = new THREE.DataTexture(half, f.w, f.h, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  // Cell centres sit on texel centres.
  return { tex, rect: new THREE.Vector4(f.x0 - f.cell / 2, f.y0 - f.cell / 2, 1 / (f.w * f.cell), 1 / (f.h * f.cell)) };
}

export interface Ground {
  mesh: THREE.Mesh;
  animate(time: number): void;
  dispose(): void;
}

export function buildGround(t: Track, water: GroundWater | null): Ground {
  const th = t.def.theme;
  const b = t.bounds;
  const w = b.maxX - b.minX + 600;
  const h = b.maxY - b.minY + 600;
  const { tex: field, rect } = fieldTexture(t);
  const uniforms = {
    uField: { value: field },
    uFieldRect: { value: rect },
    uNoise: { value: noiseTexture() },
    uTime: { value: 0 },
    uPond: { value: water ? new THREE.Vector4(water.pond.x, water.pond.y, water.pond.r, water.bridge ? 1 : 0) : new THREE.Vector4() },
    uSlope: { value: new THREE.Vector2(...(coastOf(t)?.slope ?? [0, 0])) },
    uBridge: { value: water?.bridge ? new THREE.Vector2(water.bridge.x, water.bridge.y) : new THREE.Vector2() },
  };
  const floor = groundTexture(th.groundStyle ?? "grass", th.ground ?? [th.grass, th.grassPatch]);
  if (floor) floor.texture.repeat.set(w / floor.period, h / floor.period);
  const mat = new THREE.MeshStandardMaterial({ map: floor?.texture ?? null, roughness: 0.9 });
  const snippet = THEMES[t.def.id] ?? fallback(t);
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vSim;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvec4 simPos = modelMatrix * vec4(position, 1.0);\nvSim = vec2(simPos.x, -simPos.z);");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\n${COMMON}`).replace(
      "#include <map_fragment>",
      `#include <map_fragment>
      {
        vec2 w = vSim;
        vec3 fd = field(w);
        float dm = fd.x;
        float ds = fd.y;
        float d = min(dm, ds);
        float wl = fd.z;
        float land = shore(w);
        // Layers turned against each other and bent, so no grid shows.
        vec4 nC = texture2D(uNoise, mat2(0.8, 0.6, -0.6, 0.8) * w / 9.0 + 0.71);
        vec4 nB = texture2D(uNoise, mat2(0.92, -0.39, 0.39, 0.92) * w / 31.0 + (nC.rg - 0.5) * 0.05 + 0.37);
        vec4 nA = texture2D(uNoise, mat2(0.77, 0.64, -0.64, 0.77) * w / 83.0 + (nB.ga - 0.5) * 0.09);
        vec3 base = diffuseColor.rgb;
        vec3 col = base;
        ${snippet}
        diffuseColor.rgb = clamp(col, 0.0, 1.0);
      }`,
    );
  };
  // Each theme compiles to its own program.
  mat.customProgramCacheKey = () => `ground-${t.def.id}`;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set((b.minX + b.maxX) / 2, 0, -(b.minY + b.maxY) / 2);
  mesh.receiveShadow = true;
  return {
    mesh,
    animate: (time) => {
      uniforms.uTime.value = time % 3600;
    },
    dispose: () => {
      field.dispose();
      floor?.texture.dispose();
      mat.dispose();
      mesh.geometry.dispose();
    },
  };
}
