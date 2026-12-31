import { NAME_MAX, PASSWORD_MIN } from "@mini-racer/protocol";
import { ACCOUNTS } from "../features";
import { getProfile, joinAsGuest, login, logout, recoverAccount, rename, secureAccount } from "../profile";
import { button, dialog, form } from "./dialog";
import { el } from "./format";

const nameField = (value = "") => ({ label: "Dein Name", name: "name", value, maxLength: NAME_MAX, autocomplete: "nickname" });

/** First visit: a name is enough to start. `onDone`: whether a new driver was born, or somebody known signed in. */
export function showWelcome(root: HTMLElement, onDone: (isNew: boolean) => void, invited = false): void {
  const d = dialog(root, "Willkommen!");
  d.panel.append(el("p", "tagline", invited ? "Du bist zu einem Rennen eingeladen. Wie sollen dich die anderen nennen?" : "Wie heißt du auf der Strecke?"));
  const f = form([nameField()], invited ? "Mitfahren" : "Losfahren", async (v) => {
    await joinAsGuest(v.name);
    d.close();
    onDone(true);
  });
  if (ACCOUNTS)
    f.append(
      button("Ich habe schon ein Konto", "", () =>
        showLogin(root, () => {
          d.close();
          onDone(false);
        }),
      ),
    );
  d.panel.append(f);
  f.querySelector("input")!.focus();
}

function showLogin(root: HTMLElement, onDone: () => void, warning = ""): void {
  const d = dialog(root, "Anmelden", () => d.close());
  if (warning) d.panel.append(el("p", "hint", warning));
  const f = form(
    [
      { label: "Benutzername", name: "username", autocomplete: "username" },
      { label: "Passwort", name: "password", type: "password", autocomplete: "current-password" },
    ],
    "Anmelden",
    async (v) => {
      await login(v.username, v.password);
      d.close();
      onDone();
    },
  );
  const row = el("div", "btn-row");
  row.append(
    button("Zurück", "", () => d.close()),
    button("Passwort vergessen", "", () => {
      d.close();
      showRecover(root, onDone);
    }),
  );
  f.append(row);
  d.panel.append(f);
  f.querySelector("input")!.focus();
}

function showRecover(root: HTMLElement, onDone: () => void): void {
  const d = dialog(root, "Neues Passwort", () => d.close());
  const f = form(
    [
      { label: "Benutzername", name: "username", autocomplete: "username" },
      { label: "Wiederherstellungscode", name: "code", hint: "Du hast ihn beim Sichern deines Kontos bekommen." },
      { label: "Neues Passwort", name: "password", type: "password", autocomplete: "new-password" },
    ],
    "Passwort ändern",
    async (v) => {
      const code = await recoverAccount(v.username, v.code, v.password);
      d.close();
      showCode(root, code, onDone);
    },
  );
  f.append(button("Zurück", "", () => d.close()));
  d.panel.append(f);
  f.querySelector("input")!.focus();
}

/** The recovery code is shown once, so this window has no quick way out. */
function showCode(root: HTMLElement, code: string, onDone: () => void): void {
  const d = dialog(root, "Dein Wiederherstellungscode");
  const box = el("div", "recovery-code");
  box.textContent = code;
  const copy = button("Kopieren", "", () => {
    navigator.clipboard?.writeText(code).then(
      () => (copy.textContent = "Kopiert"),
      () => undefined,
    );
  });
  const row = el("div", "btn-row");
  row.append(
    copy,
    button("Ich habe ihn notiert", "primary", () => {
      d.close();
      onDone();
    }),
  );
  d.panel.append(
    box,
    el("p", "hint", "Schreib ihn auf. Mit ihm kannst du ein neues Passwort setzen, falls du deins vergisst. Er wird nur dieses eine Mal angezeigt."),
    row,
  );
}

/** Name and, with ACCOUNTS, securing the account, signing in and out. `onSwitch`: somebody else plays now. */
export function showAccount(root: HTMLElement, onSwitch: () => void): void {
  const profile = getProfile();
  const d = dialog(root, ACCOUNTS ? "Dein Konto" : "Dein Name", () => d.close());
  const nameForm = form([nameField(profile.name)], "Name ändern", async (v) => {
    await rename(v.name);
    d.close();
  });
  d.panel.append(nameForm);
  if (!ACCOUNTS) {
    nameForm.append(button("Zurück", "", () => d.close()));
    return;
  }

  const row = el("div", "btn-row");
  if (profile.username) {
    d.panel.append(el("p", "hint", `Gesichert als <b>${profile.username}</b>. Mit Benutzername und Passwort spielst du auch auf anderen Geräten weiter.`));
    row.append(
      button("Abmelden", "", async () => {
        try {
          await logout();
        } catch {
          return;
        }
        d.close();
        onSwitch();
      }),
    );
  } else {
    d.panel.append(
      el("div", "field-label spaced", "Spielstand sichern"),
      el("p", "hint", "Du spielst als Gast. Wenn du die Browserdaten löschst, ist dein Spielstand weg. Mit Benutzername und Passwort bleibt er erhalten, auch auf anderen Geräten."),
      form(
        [
          { label: "Benutzername", name: "username", autocomplete: "username" },
          { label: "Passwort", name: "password", type: "password", autocomplete: "new-password", hint: `Mindestens ${PASSWORD_MIN} Zeichen.` },
        ],
        "Sichern",
        async (v) => {
          const code = await secureAccount(v.username, v.password);
          d.close();
          showCode(root, code, () => undefined);
        },
      ),
    );
    row.append(
      button("Anderes Konto", "", () =>
        showLogin(
          root,
          () => {
            d.close();
            onSwitch();
          },
          "Der Spielstand dieses Gastes geht dabei verloren.",
        ),
      ),
    );
  }
  row.append(button("Fertig", "primary", () => d.close()));
  d.panel.append(row);
}
