# Mini-Racer

Lustiges Top-Down-Rennspiel für den Browser. Die Autos driften stark, die Karte dreht sich nie, und nur die Pfeiltasten bestimmen, wohin dein Auto zeigt.

## Starten

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # Simulationstests (Physik, Runden, KI fährt jede Strecke)
npm run build    # Typprüfung + Produktions-Build
```

## Steuerung

| Taste | Wirkung |
|---|---|
| ↑ | Gas in die Richtung, in die das Auto zeigt |
| ← → | Auto drehen (nur das ändert die Ausrichtung, Zusammenstöße nie) |
| ↓ | Handbremse (mehr Drift), im Stand rückwärts |
| R | zurück auf die Strecke |
| Esc | Pause |
| Mausrad | Zoom |
| G | Debug-Panel für Fahrphysik, Rennen und Reifenspuren |

## Spielmodi und Rennfeeling

- **Rennen** gegen bis zu 5 Computergegner. Die Gegner überholen innen oder außen, verteidigen ihre Linie vor Kurven und verbremsen sich ab und zu.
- **Zeitfahren:** allein, beliebig viele Runden. Deine beste Runde fährt als durchsichtiger Geist mit. Beenden mit Esc.
- **Rekorde** pro Strecke und Auto stehen auf den Streckenkarten und im HUD. Geister und Rekorde liegen nur im Browser (localStorage).
- **Windschatten:** Dicht hinter einem anderen Auto wirst du schneller. Weiße Windlinien zeigen das an.
- **Schmierreifen:** Nach Milch, Kaffee oder Seife bleiben die Reifen noch kurz glatt. Mehl hinterlässt weiße Abdrücke.
- **Ideallinie:** Reifenspuren bleiben das ganze Rennen liegen. Wo alle fahren, wird der Boden Runde für Runde dunkler. Das ist nur Optik und ändert den Grip nicht.

## Aufbau

- `packages/sim` – reine Simulation ohne DOM/Three.js: Physik, Kollisionen, Strecken, Rennen, KI. Läuft später unverändert auf dem Multiplayer-Server.
- `apps/client` – Vite + Three.js: Darstellung, Eingabe, Menüs, HUD.

Strecken: Kinderzimmer, Küchenboden, Schreibtisch-Chaos, Badezimmer, Unterm Weihnachtsbaum (Modellauto im Spielzimmer) und der Waldpark. Neue Strecken liegen als Daten in `packages/sim/src/data/tracks/`.

Stand: Phase 1–2 (Fahrprototyp, Rennen gegen Computergegner), 5 Spielzimmer-Strecken und Ideen aus „Corner Cutters“ (Windschatten, KI-Zweikampf, Zeitfahren mit Geist, Ideallinie). Als Nächstes: Pokal-Modus, Gamepad, Garage mit Münzen und Tuning, Items, Online-Multiplayer.
