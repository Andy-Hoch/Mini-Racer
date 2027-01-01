import GUI from "lil-gui";
import { aiTuning, collisionTuning, physicsTuning, raceTuning } from "@mini-racer/sim";
import { swayTuning } from "./render/bodySway";
import { debugView } from "./render/carView";
import { markTuning } from "./render/skidmarks";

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
  p.add(physicsTuning, "brakeDecel", 0, 40, 0.5).name("Fußbremse m/s²");
  p.add(physicsTuning, "handbrakeDecel", 0, 40, 0.5).name("Handbremse m/s²");
  p.add(physicsTuning, "rolling", 0, 8, 0.1).name("Motorbremse m/s²");
  p.add(physicsTuning, "airDrag", 0, 0.03, 0.001).name("Luftwiderstand");
  p.add(physicsTuning, "fullTurnSpeed", 0.5, 15, 0.1).name("Volle Lenkung ab m/s");
  p.add(physicsTuning, "reverseFullTurnSpeed", 5, 30, 0.5).name("Volle Lenkung rückwärts ab m/s");
  p.add(physicsTuning, "reverseGrip", 0, 20, 0.5).name("Grip rückwärts");
  const c = gui.addFolder("Zusammenstöße");
  c.add(collisionTuning, "bounce", 0, 1.2, 0.01).name("Abprallen (Bande/Baum)");
  c.add(collisionTuning, "carBounce", 0, 1.2, 0.01).name("Abprallen (Autos)");
  c.add(collisionTuning, "scrape", 0, 0.5, 0.01).name("Reibung beim Schrammen");
  c.add(collisionTuning, "spinGain", 0, 1, 0.01).name("Mitdrehen bei Treffern");
  c.add(physicsTuning, "spinDamp", 1, 12, 0.1).name("Drehen klingt ab");
  c.add(debugView, "hitboxes").name("Hitboxen zeigen");
  const r = gui.addFolder("Rennen");
  r.add(raceTuning, "draftBoost", 0, 0.3, 0.01).name("Windschatten-Tempo +");
  r.add(raceTuning, "draftRange", 6, 40, 1).name("Windschatten-Reichweite");
  r.add(raceTuning, "coatSlickGrip", 0, 0.9, 0.01).name("Schmierreifen: Grip −");
  r.add(raceTuning, "coatSlickTime", 0, 5, 0.1).name("Schmierreifen: Dauer s");
  r.add(aiTuning, "mistakeChance", 0, 1, 0.01).name("KI-Fehler pro Kurve");
  r.add(aiTuning, "passGap", 2, 8, 0.1).name("KI-Überholabstand");
  const b = gui.addFolder("Optik: Wippen");
  b.add(swayTuning, "lean", 0, 25, 0.5).name("Neigung in Kurven °");
  b.add(swayTuning, "limit", 0, 30, 0.5).name("Neigung höchstens °");
  b.add(swayTuning, "frequency", 0.5, 4, 0.1).name("Wipp-Tempo (pro s)");
  b.add(swayTuning, "damping", 0.05, 1, 0.05).name("Dämpfung (weniger = wippt länger)");
  const m = gui.addFolder("Reifenspuren");
  m.add(markTuning, "rubberAlpha", 0, 0.1, 0.001).name("Abrieb pro Überfahrt");
  m.add(markTuning, "rubberWidth", 0.2, 2, 0.05).name("Abrieb-Breite");
  m.add(markTuning, "skidAlpha", 0, 1, 0.01).name("Driftspur-Deckkraft");
  r.close();
  b.close();
  m.close();
  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyG" && !e.repeat) gui.show(gui._hidden);
  });
}
