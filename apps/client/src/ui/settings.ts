import { DEFAULT_PREFS, getPrefs, ZOOM_MAX, ZOOM_MIN } from "../prefs";
import { el } from "./format";

/**
 * Small settings page over the menu. The camera of the race running behind
 * the menu follows the slider live, so you see the effect right away.
 */
export function showSettings(root: HTMLElement, setZoom: (zoom: number) => void, onClose: () => void): void {
  const screen = el("div", "screen settings");
  const panel = el("div", "panel narrow");
  panel.append(el("h2", "", "Einstellungen"));

  const field = el("div", "field");
  const label = el("label", "field-label", "Kamera-Abstand");
  label.htmlFor = "set-zoom";
  const slider = el("input", "range");
  slider.type = "range";
  slider.id = "set-zoom";
  slider.min = String(ZOOM_MIN);
  slider.max = String(ZOOM_MAX);
  slider.step = "0.01";
  slider.value = String(getPrefs().cameraZoom);
  const ends = el("div", "range-ends", "<span>Nah</span><span>Weit</span>");
  const value = el("div", "hint");
  const show = () => {
    const z = Number(slider.value);
    // Visible strip from top to bottom of a landscape screen with the car standing still.
    value.textContent = `Im Stand siehst du etwa ${Math.round(92 * z * 0.65)} m der Strecke von oben nach unten. Im Rennen geht das auch mit dem Mausrad.`;
  };
  slider.oninput = () => {
    setZoom(Number(slider.value));
    show();
  };
  show();
  field.append(label, slider, ends, value);

  const row = el("div", "btn-row");
  const reset = el("button", "btn", "Standard");
  const done = el("button", "btn primary", "Fertig");
  reset.type = done.type = "button";
  reset.onclick = () => {
    slider.value = String(DEFAULT_PREFS.cameraZoom);
    setZoom(DEFAULT_PREFS.cameraZoom);
    show();
  };
  const close = () => {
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
  panel.append(field, row);
  screen.append(panel);
  root.append(screen);
  slider.focus();
}
