import * as THREE from "three";
import { CARS, carById, createWorld, mulberry32, NO_TUNING, resolvePlacement, type Placement, type Racer } from "@mini-racer/sim";
import type { Game } from "./game";
import { cutaway } from "./render/cutaway";
import { buildCarModel, disposeProfiles } from "./render/carModel";

/**
 * Development: stages the photos on the track cards (assets/tracks) with the
 * real tracks and cars. When a track or the look of the game changed, call
 * `trackShots()` in the browser console (npm run dev, on the start page) and
 * move the downloaded files there.
 */

/** A car in the picture, placed like props: on the lap (`t`, `off`), or anywhere (`x`, `y`) driving towards `yaw`. */
interface ShotCar extends Placement {
  car: string;
  yaw?: number;
  /** How far the nose points away from the driving direction (radians, positive = left). */
  drift?: number;
  color?: number;
  tuning?: number;
}

interface Shot {
  /** Where the camera stands and what it looks at: x, y, height in metres. */
  from: [number, number, number];
  at: [number, number, number];
  fov: number;
  /** Tilts the picture (radians). */
  roll?: number;
  /** More light than in the race (1 = the same). */
  light?: number;
  cars: ShotCar[];
}

const WIDTH = 880;
const HEIGHT = 560;
/** Drawn larger and scaled down: smooth edges. */
const SUPER = 2;

const SHOTS: Record<string, Shot> = {
  // Past the giant teddy.
  kinderzimmer: {
    from: [-74.5, -25.5, 1.7],
    at: [-59.5, -15, 3.4],
    fov: 54,
    roll: -0.05,
    cars: [
      { car: "flitzer", t: 0.811, off: -0.5, drift: 0.65 },
      { car: "seifenkiste", t: 0.79, off: 3.5, drift: 0.4 },
    ],
  },
  // Out from under the kitchen table.
  kueche: {
    from: [-51, 47.5, 2.2],
    at: [-34, 51.5, 3.2],
    fov: 52,
    roll: -0.04,
    cars: [
      { car: "eiswagen", t: 0.714, off: -1, drift: 0.7 },
      { car: "flitzer", t: 0.7, off: 4, drift: 0.3 },
    ],
  },
  // Out of the roll of tape.
  schreibtisch: {
    from: [7, 21.8, 2],
    at: [30, 21.8, 3.2],
    fov: 42,
    roll: 0.04,
    cars: [
      { car: "rakete", x: 16.5, y: 22.8, yaw: Math.PI, drift: 0.5 },
      { car: "seifenkiste", x: 24, y: 20.4, yaw: Math.PI },
    ],
  },
  // Around the duck in the soap.
  bad: {
    from: [91.5, -27.5, 2.1],
    at: [80.5, -44, 3.1],
    fov: 54,
    roll: 0.04,
    cars: [
      { car: "seifenkiste", t: 0.2, off: -3.4, drift: 0.8 },
      { car: "flitzer", t: 0.18, off: 6.5, drift: 0.5 },
    ],
  },
  // Past the bauble in front of the tree.
  weihnachten: {
    from: [62, -64, 2.2],
    at: [41, -49, 2.4],
    fov: 44,
    light: 1.7,
    roll: 0.03,
    cars: [
      { car: "flitzer", t: 0.143, off: 0.5, drift: 0.6 },
      { car: "brummi", t: 0.122, off: 4, drift: 0.3 },
    ],
  },
  // Out through the gateway of the sandcastle.
  sandkasten: {
    from: [30.2, 64.2, 1.9],
    at: [39.6, 49.6, 3.7],
    fov: 54,
    roll: 0.05,
    cars: [
      { car: "flitzer", x: 36.2, y: 57.4, yaw: 2, drift: 0.5 },
      { car: "seifenkiste", x: 40.6, y: 48, yaw: 1.85, drift: 0.1 },
    ],
  },
  // Off the wooden bridge.
  waldpark: {
    from: [-151.5, 11, 1.9],
    at: [-154.5, 33, 2.2],
    fov: 48,
    roll: 0.06,
    cars: [
      { car: "muscle", t: 0.7815, off: -1.2, drift: 0.6 },
      { car: "flitzer", t: 0.768, off: 1.6, drift: 0.1 },
    ],
  },
  // Between the legs of the cow.
  bauernhof: {
    from: [-79.5, -7.6, 2],
    at: [-110, -0.6, 7.6],
    fov: 42,
    roll: -0.03,
    light: 1.1,
    cars: [
      { car: "muscle", x: -90.4, y: -6.4, yaw: -0.2, drift: 0.55 },
      { car: "eiswagen", x: -101, y: -2.2, yaw: -0.36, drift: 0.2 },
    ],
  },
  // Through the harbour chicane, yachts and the open sea behind.
  monaco: {
    from: [-23.5, -6.4, 2.7],
    at: [6, -5.6, 2],
    fov: 36,
    roll: -0.04,
    cars: [
      { car: "rakete", x: -10, y: -8.6, yaw: 3.3, drift: 0.5 },
      { car: "eiswagen", x: 5, y: -2.5, yaw: 3.85, drift: 0.25 },
    ],
  },
  // Down the straight beside the beach, sails and the open sea behind.
  beachcity: {
    from: [-183.7, -12.1, 3.6],
    at: [-212.9, -36.8, 2.3],
    fov: 33,
    roll: -0.04,
    cars: [
      { car: "flitzer", t: 0.9655, off: 1.4, drift: 0.6 },
      { car: "eiswagen", t: 0.9589, off: -2.6, drift: 0.25 },
    ],
  },
  // Out of the last corner, the garages on one side, the grandstand on the other.
  eifelgp: {
    from: [214.5, 263, 2.3],
    at: [226, 279, 2.5],
    fov: 46,
    roll: -0.04,
    cars: [
      { car: "rakete", t: 0.9868, off: 1.2, drift: 0.55 },
      { car: "muscle", t: 0.9828, off: -2.6, drift: 0.2 },
    ],
  },
  // Through the Karussell, everybody watching.
  eifelschleife: {
    from: [497.5, 538.5, 3.1],
    at: [490, 560, 1.6],
    fov: 52,
    roll: 0.05,
    cars: [
      { car: "flitzer", t: 0.6613, off: 0.4, drift: -0.5 },
      { car: "brummi", t: 0.6588, off: -1.6, drift: -0.25 },
    ],
  },
  // Through the Motodrom, grandstands on both sides.
  deutschlandring: {
    from: [-206, -77.5, 1.9],
    at: [-190, -95, 2.7],
    fov: 50,
    roll: 0.05,
    cars: [
      { car: "muscle", t: 0.7995, off: -1.2, drift: 0.6 },
      { car: "rakete", t: 0.7925, off: 2.6, drift: 0.25 },
    ],
  },
  // Out of the long left, past the tepees.
  karlmayring: {
    from: [199.5, -103, 2],
    at: [189, -125, 2.7],
    fov: 54,
    roll: -0.05,
    cars: [
      { car: "eiswagen", t: 0.4238, off: -0.6, drift: 0.55 },
      { car: "flitzer", t: 0.4165, off: 2.4, drift: 0.25 },
    ],
  },
  // Karts wheel to wheel through the last corner.
  schumiring: {
    from: [44.6, 141.1, 0.85],
    at: [54.2, 141.9, 1.1],
    fov: 34,
    roll: 0.05,
    cars: [
      { car: "kart", t: 0.9265, off: 1.4, drift: 0.45, color: 0xd8322a, tuning: 0 },
      { car: "kart", t: 0.9235, off: -1.2, drift: 0.3, color: 0xf2b134, tuning: 0 },
      { car: "kart", t: 0.919, off: 0.8, drift: 0.2, tuning: 0 },
    ],
  },
};

/** Takes all photos (or one) and hands them to `save`; without it they land in the downloads folder. */
export async function trackShots(game: Game, only?: string, save = download): Promise<void> {
  game.setSuspended(true);
  for (const [id, shot] of Object.entries(SHOTS)) if (!only || only === id) await save(`${id}.webp`, await shoot(game, id, shot));
  game.setSuspended(false);
  game.startAttract();
}

function download(name: string, picture: Blob): void | Promise<unknown> {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(picture);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** A soft white blob. */
const PUFF = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.55, "rgba(255,255,255,0.7)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();

async function shoot(game: Game, trackId: string, shot: Shot): Promise<Blob> {
  const track = game["loadTrack"](trackId);
  const world = createWorld({ track, racers: [{ name: "", isPlayer: false, car: CARS[0], color: 0, tuning: NO_TUNING }], totalLaps: 1, seed: 1, skipCountdown: true });
  game["setWorld"](world);
  const scene = game["scene"];
  const renderer = game["renderer"];
  const skid = game["skid"];
  const sun = game["sun"];
  game["views"].forEach((v) => (v.group.visible = false));
  game["wind"].update([], 1, 0);
  game["props"]!.sync(world.props, 1, 0);

  const smoke: THREE.Sprite[] = [];
  const rng = mulberry32(5);
  const models = shot.cars.map((c, id) => {
    const def = carById(c.car);
    const level = c.tuning ?? 3;
    const model = buildCarModel(def.shape, c.color ?? def.defaultColor, { ...NO_TUNING, engine: level, gearbox: level, tires: level }, "showroom");
    const drift = c.drift ?? 0;
    /** The way here: `back` metres before the spot in the picture. */
    const pose = (back: number) => {
      if (c.t === undefined) {
        const dir = c.yaw ?? 0;
        return { x: c.x! - Math.cos(dir) * back, y: c.y! - Math.sin(dir) * back, dir };
      }
      const p = resolvePlacement(track, { t: (c.t - back / track.length + 1) % 1, off: c.off });
      return { x: p.x, y: p.y, dir: p.baseYaw };
    };
    const at = pose(0);
    const heading = at.dir + drift;
    model.group.position.set(at.x, 0, -at.y);
    model.group.rotation.y = heading;
    for (const w of model.frontWheels) w.rotation.y = THREE.MathUtils.clamp(-drift, -0.5, 0.5);
    model.body.rotation.x = THREE.MathUtils.clamp(drift * 0.3, -0.12, 0.12);
    scene.add(model.group);

    // Tyre marks: the car slid here along the road.
    const ghost = { ...world.racers[0], id: 100 + id, onRoad: true } as Racer;
    for (let back = 35; back >= 0; back -= 0.5) {
      const p = pose(back);
      ghost.state = { ...ghost.state, x: p.x, y: p.y, heading: p.dir + drift * (1 - back / 45), vx: Math.cos(p.dir) * 30, vy: Math.sin(p.dir) * 30 };
      skid.update([ghost]);
    }
    // Smoke from the rear wheels, growing and fading behind the car.
    for (let k = 0; k < Math.abs(drift) * 60; k++) {
      const back = 1 + rng() * 6;
      const p = pose(back);
      const side = rng() < 0.5 ? 0.9 : -0.9;
      const size = 0.8 + back * 0.32 + rng() * 0.5;
      const puff = new THREE.Sprite(new THREE.SpriteMaterial({ map: PUFF, transparent: true, depthWrite: false, opacity: 0.5 * (1 - back / 8) }));
      puff.position.set(p.x - Math.sin(heading) * side + (rng() - 0.5) * 0.8, size * 0.35, -(p.y + Math.cos(heading) * side + (rng() - 0.5) * 0.8));
      puff.scale.setScalar(size);
      smoke.push(puff);
      scene.add(puff);
    }
    return model;
  });

  const cam = new THREE.PerspectiveCamera(shot.fov, WIDTH / HEIGHT, 0.3, 900);
  cam.position.set(shot.from[0], shot.from[2], -shot.from[1]);
  cam.lookAt(shot.at[0], shot.at[2], -shot.at[1]);
  cam.rotateZ(shot.roll ?? 0);

  const view = game["view"];
  game.setView("chase");
  game["backdrop"].follow(cam.position);
  cutaway.on.value = 0;
  const half = 60;
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -half;
  sc.right = sc.top = half;
  sc.updateProjectionMatrix();
  setShadowSize(sun, 4096);
  // The sun over the photographer's left shoulder, so the fronts of the cars are bright.
  const [fx, fy] = shot.from;
  const [ax, ay] = shot.at;
  const far = Math.hypot(ax - fx, ay - fy);
  const [dx, dy] = [(ax - fx) / far, (ay - fy) / far];
  sun.target.position.set(ax, 0, -ay);
  sun.position.set(ax - dx * 60 - dy * 55, 95, -(ay - dy * 60 + dx * 55));
  const exposure = renderer.toneMappingExposure;
  renderer.toneMappingExposure = exposure * (shot.light ?? 1);

  const size = renderer.getSize(new THREE.Vector2());
  const ratio = renderer.getPixelRatio();
  renderer.setPixelRatio(1);
  renderer.setSize(WIDTH * SUPER, HEIGHT * SUPER, false);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, WIDTH * SUPER, HEIGHT * SUPER);
  game["trackView"]!.animate(3);
  skid.flush(renderer);
  renderer.render(scene, cam);

  const out = document.createElement("canvas");
  out.width = WIDTH;
  out.height = HEIGHT;
  const ctx = out.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  // A little stronger than in the race: the cards are small.
  ctx.filter = "saturate(1.18) contrast(1.05)";
  ctx.drawImage(renderer.domElement, 0, 0, WIDTH, HEIGHT);

  for (const m of models) {
    scene.remove(m.group);
    disposeProfiles(m);
    m.dispose();
  }
  smoke.forEach((p) => {
    scene.remove(p);
    p.material.dispose();
  });
  renderer.toneMappingExposure = exposure;
  setShadowSize(sun, 2048);
  renderer.setPixelRatio(ratio);
  renderer.setSize(size.x, size.y, false);
  game.setView(view);
  return new Promise((done, fail) => out.toBlob((b) => (b ? done(b) : fail(new Error("no picture"))), "image/webp", 0.86));
}

function setShadowSize(sun: THREE.DirectionalLight, side: number): void {
  sun.shadow.mapSize.set(side, side);
  sun.shadow.map?.dispose();
  sun.shadow.map = null;
}
