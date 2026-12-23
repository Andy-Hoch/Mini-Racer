import { connectedPads } from "../gamepad";
import { DEFAULT_PREFS, getPrefs, VIEW_LABELS, ZOOM_RANGE, zoomOf } from "../prefs";
import { el } from "./format";

/** One line per controller: its name, pressed buttons and stick positions. */
function padLines(): string {
  const lines = connectedPads().map((p) => {
    const pressed = p.buttons.flatMap((b, i) => (b.pressed ? [i] : []));
    return `${p.id}\nTasten: ${pressed.join(", ") || "–"} · Stick: ${p.axes.map((a) => a.toFixed(1)).join(" / ") || "–"}`;
  });
  return lines.join("\n") || "Keiner erkannt. Verbinde ihn per Bluetooth und drücke dann eine Taste.";
}

/**
 * Small settings page over the menu. The camera of the race running behind
 * the menu follows the slider live, so you see the effect right away.
 */
export function showSettings(root: HTMLElement, setZoom: (zoom: number) => void, onClose: () => void): void {
  const screen = el("div", "screen settings");
  const panel = el("div", "panel narrow");
  panel.append(el("h2", "", "Einstellungen"));

  // Each view has its own distance; the one you see is the one you change.
  const { view } = getPrefs();
  const field = el("div", "field");
  const label = el("label", "field-label", `Kamera-Abstand (${VIEW_LABELS[view]})`);
  label.htmlFor = "set-zoom";
  const slider = el("input", "range");
  slider.type = "range";
  slider.id = "set-zoom";
  slider.min = String(ZOOM_RANGE[view].min);
  slider.max = String(ZOOM_RANGE[view].max);
  slider.step = "0.01";
  slider.value = String(zoomOf(view));
  const ends = el("div", "range-ends", "<span>Nah</span><span>Weit</span>");
  const value = el("span");
  const hint = el("div", "hint");
  hint.append(value, el("span", "keys-only", " Im Rennen geht das auch mit dem Mausrad."));
  const show = () => {
    if (view === "chase") {
      value.textContent = "Wie weit die Kamera hinter deinem Auto fährt.";
      return;
    }
    const z = Number(slider.value);
    // Visible strip from top to bottom of a landscape screen with the car standing still.
    value.textContent = `Im Stand siehst du etwa ${Math.round(92 * z * 0.65)} m der Strecke von oben nach unten.`;
  };
  slider.oninput = () => {
    setZoom(Number(slider.value));
    show();
  };
  show();
  field.append(label, slider, ends, hint);

  const row = el("div", "btn-row");
  const reset = el("button", "btn", "Standard");
  const done = el("button", "btn primary", "Fertig");
  reset.type = done.type = "button";
  reset.onclick = () => {
    const standard = zoomOf(view, DEFAULT_PREFS);
    slider.value = String(standard);
    setZoom(standard);
    show();
  };
  const close = () => {
    cancelAnimationFrame(watching);
    window.removeEventListener("keydown", onKey);
    screen.remove();
    onClose();
  };
  done.onclick = close;
  const onKey = (e: KeyboardEvent) => {
    if (e.code === "Escape") {
      e.stopImmediatePropagation();
      close();
    }
  };
  window.addEventListener("keydown", onKey);
  row.append(reset, done);

  // Shows live what arrives, so a controller can be tried out before the race.
  const pads = el("div", "field");
  const padList = el("div", "hint pad-list");
  pads.append(el("div", "field-label", "Controller"), padList);
  let watching = 0;
  const watch = () => {
    const text = padLines();
    if (padList.textContent !== text) padList.textContent = text;
    watching = requestAnimationFrame(watch);
  };
  watch();
  panel.append(field, pads, row);
  screen.append(panel);
  root.append(screen);
  slider.focus();
}
