import GUI from "lil-gui";
import { collisionTuning, physicsTuning } from "@mini-racer/sim";

/** Live physics knobs for tuning the driving feel. Toggle with G. */
export function setupDebug(): void {
  const gui = new GUI({ title: "Fahrphysik (G)" });
  gui.hide();
  const p = gui.addFolder("Auto");
  p.add(physicsTuning, "speedScale", 0.5, 2, 0.01).name("Tempo ×");
  p.add(physicsTuning, "accelScale", 0.5, 2, 0.01).name("Beschleunigung ×");
  p.add(physicsTuning, "turnScale", 0.5, 2, 0.01).name("Lenkung ×");
  p.add(physicsTuning, "gripScale", 0.2, 3, 0.01).name("Grip × (weniger = mehr Drift)");
  p.add(physicsTuning, "driftConserve", 0, 1, 0.01).name("Drift-Schwung behalten");
  p.add(physicsTuning, "handbrakeGrip", 0, 1, 0.01).name("Grip mit Handbremse");
  p.add(physicsTuning, "rolling", 0, 8, 0.1).name("Rollwiderstand");
  p.add(physicsTuning, "standstillTurn", 0, 1, 0.01).name("Drehen im Stand");
  const c = gui.addFolder("Zusammenstöße");
  c.add(collisionTuning, "bounce", 0, 1.2, 0.01).name("Abprallen (Bande/Baum)");
  c.add(collisionTuning, "carBounce", 0, 1.2, 0.01).name("Abprallen (Autos)");
  c.add(collisionTuning, "scrape", 0, 0.5, 0.01).name("Reibung beim Schrammen");
  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyG" && !e.repeat) gui.show(gui._hidden);
  });
}
