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
| G | Debug-Panel für die Fahrphysik |

## Aufbau

- `packages/sim` – reine Simulation ohne DOM/Three.js: Physik, Kollisionen, Strecken, Rennen, KI. Läuft später unverändert auf dem Multiplayer-Server.
- `apps/client` – Vite + Three.js: Darstellung, Eingabe, Menüs, HUD.

Strecken: Kinderzimmer, Küchenboden, Schreibtisch-Chaos, Badezimmer, Unterm Weihnachtsbaum (Modellauto im Spielzimmer) und der Waldpark. Neue Strecken liegen als Daten in `packages/sim/src/data/tracks/`.

Stand: Phase 1–2 (Fahrprototyp, Rennen gegen Computergegner) plus 5 Spielzimmer-Strecken. Als Nächstes: Garage mit Münzen und Tuning, weitere Strecken, Items, Online-Multiplayer.
