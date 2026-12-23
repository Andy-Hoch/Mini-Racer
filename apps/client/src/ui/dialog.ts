import { el } from "./format";

/** Bits shared by the menu and the dialogs. */

export interface Dialog {
  screen: HTMLElement;
  panel: HTMLElement;
  close: () => void;
}

/** A small window over everything. Esc closes it if `onEscape` is given. */
export function dialog(root: HTMLElement, title: string, onEscape?: () => void): Dialog {
  const screen = el("div", "screen settings");
  const panel = el("div", "panel narrow");
  panel.append(el("h2", "", title));
  screen.append(panel);
  root.append(screen);
  const onKey = (e: KeyboardEvent) => {
    if (e.code !== "Escape" || !onEscape || screen !== [...root.querySelectorAll(".screen.settings")].at(-1)) return;
    e.stopImmediatePropagation();
    onEscape();
  };
  window.addEventListener("keydown", onKey, true);
  return {
    screen,
    panel,
    close: () => {
      window.removeEventListener("keydown", onKey, true);
      screen.remove();
    },
  };
}

export function button(label: string, cls: string, onClick: () => void): HTMLButtonElement {
  const b = el("button", `btn ${cls}`, label);
  b.type = "button";
  b.onclick = onClick;
  return b;
}

/** A row of options, one of them chosen. */
export function segmented<T extends string | number>(
  label: string,
  options: [T, string][],
  value: T,
  onChange: (v: T) => void,
): HTMLElement {
  const wrap = el("div", "field");
  wrap.append(el("div", "field-label", label));
  const row = el("div", "seg");
  for (const [v, text] of options) {
    const b = el("button", v === value ? "active" : "", text);
    b.type = "button";
    b.onclick = () => {
      row.querySelectorAll("button").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      onChange(v);
    };
    row.append(b);
  }
  wrap.append(row);
  return wrap;
}

export interface FieldOptions {
  label: string;
  name: string;
  type?: string;
  value?: string;
  autocomplete?: string;
  maxLength?: number;
  hint?: string;
}

/** A form with labelled fields, one main button and a place for the error message. */
export function form(fields: FieldOptions[], submit: string, onSubmit: (values: Record<string, string>) => Promise<void>): HTMLFormElement {
  const f = el("form", "account-form");
  f.noValidate = true;
  const inputs = fields.map((o) => {
    const input = el("input", "text-input");
    input.type = o.type ?? "text";
    input.name = o.name;
    input.id = `f-${o.name}`;
    input.value = o.value ?? "";
    input.setAttribute("autocomplete", o.autocomplete ?? "off");
    input.autocapitalize = "off";
    input.spellcheck = false;
    if (o.maxLength) input.maxLength = o.maxLength;
    const label = el("label", "field-label");
    label.htmlFor = input.id;
    label.textContent = o.label;
    const box = el("div", "field");
    box.append(label, input);
    if (o.hint) box.append(el("div", "hint", o.hint));
    f.append(box);
    return input;
  });
  const error = el("div", "form-error");
  error.setAttribute("role", "alert");
  const go = el("button", "btn primary", submit);
  go.type = "submit";
  f.append(error, go);
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (go.disabled) return;
    go.disabled = true;
    error.textContent = "";
    try {
      await onSubmit(Object.fromEntries(inputs.map((i) => [i.name, i.value])));
    } catch (err) {
      error.textContent = (err as Error).message;
    } finally {
      go.disabled = false;
    }
  };
  return f;
}

let noticeTimer = 0;
/** One line at the top of the screen that goes away by itself. */
export function notice(root: HTMLElement, text: string, ms = 5000): void {
  root.querySelector(".notice")?.remove();
  if (!text) return;
  const n = el("div", "notice");
  n.setAttribute("role", "status");
  n.textContent = text;
  root.append(n);
  clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => n.remove(), ms);
}
