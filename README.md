# Mini-Racer

Lustiges Rennspiel für den Browser, von oben oder aus der Verfolgeransicht. Die Autos driften stark, und nur die Pfeiltasten bestimmen, wohin dein Auto zeigt.

## Starten

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # Simulationstests (Physik, Runden, KI fährt jede Strecke)
npm run build    # Typprüfung + Produktions-Build
```

## CI und Server-Paket

GitHub Actions ([ci.yml](.github/workflows/ci.yml)) prüft jeden Pull Request und jeden Merge in `main`: `npm ci`, Tests, Typprüfung und Build.

Nach einem Merge in `main` baut die CI außerdem ein Docker-Image für ARM-Server (`linux/arm64` und `linux/arm/v7`) und veröffentlicht es als `ghcr.io/andy-hoch/mini-racer` mit den Tags `latest` und `sha-<commit>`. Im Image steckt ein kleiner nginx ohne Root-Rechte, der das Spiel auf Port 80 und 8080 ausliefert. Unter `/up` antwortet er immer mit `200 OK`; das ist der Healthcheck, den ONCE (und der Docker-Healthcheck) abfragt. Die fertigen Web-Dateien liegen zusätzlich 14 Tage lang als Artefakt `mini-racer-web` am CI-Lauf.

Auf dem Server (Docker mit Compose-Plugin):

```bash
echo <TOKEN> | docker login ghcr.io -u Andy-Hoch --password-stdin
```

Das Repo ist privat, deshalb ist auch das Image privat. Als Token reicht ein GitHub-Token (classic) mit dem Recht `read:packages`.

Danach [deploy/docker-compose.yml](deploy/docker-compose.yml) auf den Server kopieren (z. B. mit `scp`) und im selben Ordner starten:

```bash
docker compose up -d
```

Das Spiel läuft dann auf `http://<server>:8080`. Nach einem neuen Merge holt dieser Befehl die neue Version:

```bash
docker compose pull && docker compose up -d
```

## Steuerung

| Taste | Wirkung |
|---|---|
| ↑ | Gas in die Richtung, in die das Auto zeigt |
| ← → | Auto drehen (Zusammenstöße drehen nur leicht mit) |
| ↓ | Handbremse (mehr Drift), im Stand rückwärts |
| R | zurück auf die Strecke |
| C | Ansicht wechseln: Draufsicht oder Verfolger (auch über den Kamera-Knopf im Rennen und auf der Startseite) |
| Esc | Pause |
| Mausrad | Zoom im Rennen (wird gespeichert, auch über ⚙ auf der Startseite einstellbar) |
| G | Debug-Panel für Fahrphysik, Rennen und Reifenspuren |

### Auf dem Handy

Auf Geräten mit Touchscreen erscheinen im Rennen zwei Flächen, hochkant und quer. Der Daumen darf darauf rutschen, ohne abzuheben.

| Berührung | Wirkung |
|---|---|
| Fläche links | links oder rechts drehen |
| Fläche rechts | **Bremse** (Handbremse, im Stand rückwärts) oder **Gas** |
| Daumen zwischen Bremse und Gas | beides zugleich, für lange Drifts |
| Knöpfe oben rechts | Pause, zurück auf die Strecke, Ansicht wechseln |

An Geräten mit Touchscreen und Tastatur blendet eine Berührung die Flächen ein und eine Pfeiltaste sie wieder aus. Code: `apps/client/src/touch.ts`.

## Spielmodi und Rennfeeling

- **Rennen:** immer 4 Runden mit 6 Fahrern, also du gegen 5 Computergegner. Die Gegner überholen innen oder außen, verteidigen ihre Linie vor Kurven und verbremsen sich ab und zu.
- **Zeitfahren:** allein, beliebig viele Runden. Deine beste Runde fährt als durchsichtiger Geist mit. Beenden mit Esc.
- **Rekorde** pro Strecke und Auto stehen auf den Streckenkarten und im HUD. Geister und Rekorde liegen nur im Browser (localStorage).
- **Windschatten:** Dicht hinter einem anderen Auto wirst du schneller. Weiße Windlinien zeigen das an.
- **Schmierreifen:** Nach Milch, Kaffee oder Seife bleiben die Reifen noch kurz glatt. Mehl hinterlässt weiße Abdrücke.
- **Zusammenstöße:** Jedes Auto kollidiert als Kasten in seiner sichtbaren Größe, samt breiteren Reifen, Flügeln und Wheelie-Bar aus dem Tuning. Ein Treffer am Heck dreht ein Auto leicht mit. Mit **G** → „Hitboxen zeigen“ sieht man die Kästen.
- **Lose Gegenstände:** Murmeln und Christbaumkugeln rollen weg, Bauklötze lassen sich schieben und fallen bei harten Treffern um, Becher, Shampoo und Nussknacker kippen, Seife rutscht fast ohne Reibung. Jedes Rennen beginnt mit allem an seinem Platz. Die Werte stehen in `packages/sim/src/dynamics.ts`.
- **Ränder:** Bauklötze, Bücherstapel, Geschenke und Steine stehen mit Lücken. Dahinter liegt eine unsichtbare Bande, durch eine Lücke kommt man nicht.
- **Falsche Richtung:** Fährst du eine knappe Sekunde gegen die Rennrichtung, erscheint eine Warnung.
- **Ansichten:** „Draufsicht“ (Standard) und „Verfolger“ zeigen dasselbe Rennen, Physik, Gegner und Zeiten sind gleich. Die Wahl und der Kamera-Abstand jeder Ansicht werden gespeichert.
- **Kamera Verfolger:** Sie folgt schräg von hinten, taucht unter Tischen und Tunneln ab und schneidet ein gerastertes Loch in alles, was dein Auto verdeckt. Dunst und ein gemalter Hintergrund verbergen den Rand der Welt. Code: `chaseCamera.ts`, `ceilings.ts`, `cutaway.ts` und `backdrop.ts` in `apps/client/src/render`.
- **Kamera Draufsicht:** Sie schaut senkrecht von oben aus (92 + Tempo) × Zoom Metern Höhe. Standard ist Zoom 0,75; das sind im Stand etwa 45 m Strecke von oben nach unten.
- **Ideallinie:** Reifenspuren bleiben das ganze Rennen liegen. Wo alle fahren, wird der Boden Runde für Runde dunkler. Das ist nur Optik und ändert den Grip nicht.

## Aufbau

- `packages/sim` – reine Simulation ohne DOM/Three.js: Physik, Kollisionen, Strecken, Rennen, KI. Läuft später unverändert auf dem Multiplayer-Server.
- `apps/client` – Vite + Three.js: Darstellung, Eingabe, Menüs, HUD.

## Werkstatt, Münzen und Tuning

Die **Werkstatt** zeigt dein Auto in 3D auf einer Drehscheibe (ziehen zum Drehen, Mausrad zum Zoomen). Daneben kaufst du Autos, rüstest Teile auf und lackierst um. Neue Teile und Farben siehst du sofort als Vorschau am Auto. Bezahlt und übernommen werden sie erst mit dem großen Button in der Leiste unten („Übernehmen“), vorher fährst du weiter mit dem alten Stand. Im Rennen fährt eine vereinfachte Variante desselben Autos.


- **Münzen** gibt es nach jedem Rennen. Entscheidend ist, wie viele Gegner hinter dir ins Ziel kommen (0–5 hinter dir: 25 · 25 · 45 · 70 · 105 · 150). Platz 1 gegen 2 Gegner bringt also genauso viel wie Platz 3 gegen 4 Gegner, und Letzter und Vorletzter bekommen gleich viel. Dazu zählt die Schwierigkeit (Normal ×1, Schwer ×1,4) sowie Boni für die schnellste Runde und einen neuen Rekord. Im Zeitfahren zählt jede Runde (bis zu 10) plus ein Rekord-Bonus.
- **Autos kaufen:** Der Flitzer gehört dir von Anfang an. Die anderen Autos werden exponentiell teurer: Seifenkiste 800 · Eiswagen 1.250 · Brummi 1.950 · Muscle-Car 3.000 · Rakete 4.600 Münzen.
- **Tuning:** Motor, Getriebe, Reifen, Lenkung und Panzerung lassen sich je 5 Stufen aufrüsten. Jede Stufe kostet etwa das 1,9-Fache der vorigen (Stufe 1 ab 80 Münzen), teure Autos haben teurere Teile.
- **Kompromisse:** Jedes Teil hebt einen Wert um 0,6 pro Stufe und senkt einen anderen um 0,25: Motor kostet Grip, Getriebe Tempo, Reifen Beschleunigung, Lenkung Grip, Panzerung Beschleunigung. Die Werkstatt zeigt den Nachteil im Text und als `−` an den Balken. Die Regeln stehen in `packages/sim/src/tuning.ts`.
- **Sichtbares Tuning:** Tempo (Motor), Beschleunigung (Getriebe) und Grip (Reifen) sieht man am Auto, mit jeder Stufe krasser:
  - **Tempo:** Endrohr, Doppelauspuff, Lufthutze, Kompressor mit Ansaugtrichtern; auf Stufe 5 Sidepipes und Flammen beim Gasgeben.
  - **Beschleunigung:** farbige Felgen, breitere Reifen, größere Hinterräder (das Heck hebt sich), Slicks mit rotem Streifen, Wheelie-Bar.
  - **Grip:** Frontlippe, Entenbürzel, Flügel auf Stützen, Seitenschweller; auf Stufe 5 ein GT-Flügel mit Endplatten, Canards und Diffusor.
  - Jedes Auto hat eine eigene Note: Die Seifenkiste bekommt Aufziehschlüssel, Rasenmäher-Motor und Düsentriebwerk, der Brummi Chrom-Kamine, Zwillingsreifen und Schmutzfänger, der Eiswagen einen Waffel-Spoiler, die Rakete Seitenbooster und wachsende Leitwerke.
  - Die Teile stehen als Daten in `apps/client/src/render/carParts.ts`, Rennen und Werkstatt bauen daraus ihr Modell (`carModel.ts`).
- **Lack:** Jedes Auto kommt in einer zufälligen Farbe. Umlackieren kostet 100 Münzen (12 Farben).
- **Gegner:** Auf „Normal“ fahren die Computergegner mit Tuningstufe 3. Auf „Schwer“ sind sie bei jedem Teil eine Stufe weiter als dein Auto (mindestens wie auf Normal), fahren besser und holen stärker auf. Man sieht es an ihren Autos.
- **Spielstand:** Liegt im Browser (localStorage). Zum Testen in der Konsole: `profile.cheat(1000)` oder `profile.resetProfile()`.

## Erfahrung und Strecken

Zu Beginn ist nur das **Kinderzimmer** frei. Die übrigen Strecken schaltest du mit Erfahrungspunkten (EP) frei. EP werden nicht ausgegeben wie Münzen, sie sammeln sich nur an.

- **Rennen:** 20 EP fürs Ankommen plus 10 pro Gegner hinter dir, verrechnet mit der Schwierigkeit wie bei den Münzen. Beispiele (Normal): Letzter von 6 → 20, Platz 3 von 6 → 50, Sieg gegen 5 → 70.
- **Zeitfahren:** 5 EP pro Runde, höchstens 10 Runden pro Sitzung.
- **Freischalten:** Küchenboden 200 · Schreibtisch-Chaos 500 · Badezimmer 1.100 · Unterm Weihnachtsbaum 2.100 · Waldpark 4.000 EP, also etwa 80 durchschnittliche Rennen bis zur letzten Strecke. Strecken, die ein älterer Spielstand schon frei hatte, bleiben frei. Jede neue Strecke bringt einen neuen Fahrertitel: Bauklotz-Neuling, Krümel-Flitzer, Radiergummi-Rowdy, Quietscheenten-Kapitän, Lametta-Legende, Waldpark-Champion.
- **Anzeige:** Die Startseite zeigt deinen Titel mit einem schmalen Balken bis zum nächsten, gesperrte Strecken tragen ein Schloss. Nach dem Rennen siehst du die EP, und eine neu freie Strecke lässt sich direkt anwählen.
- **Zum Testen** in der Konsole: `profile.cheatXp(500)`. Die Schwellen stehen in `packages/sim/src/progression.ts`.

## Balancing-Rechner

```bash
npm run balance
```

Der Rechner druckt, wie viele Rennen typische Spieler (Normal Platz 3, Normal Platz 1, Schwer Platz 3) bis zu jedem Schritt eines Kaufpfads und bis zu jeder Strecke brauchen. Dazu kommen die Tuningpreise pro Auto und die getunten Werte einiger Builds. Die Stellschrauben stehen in `economyTuning` (`packages/sim/src/economy.ts`), `TRACK_UNLOCK_XP` (`progression.ts`), den Autopreisen (`data/cars.ts`) und `tuningRules` (`tuning.ts`). Die Zielspannen sind in `packages/sim/test/balance.test.ts` festgehalten.

## Strecken

Jede Strecke hat ihre eigene Signatur, wechselnde Breiten und Hindernisse, die zum Thema passen:

| Strecke | Charakter | Besonderheiten |
|---|---|---|
| Kinderzimmer | verspieltes Chaos | enge Bauklotz-Gasse, Bauklotzturm mitten auf der Straße, Abkürzung quer durchs Puppenhaus (unter dem Dach unsichtbar), Haarnadel um den Teddy |
| Küchenboden | eckig und eng | Kühlschrank-Gasse, Haarnadel um die Spülmaschinenecke, Slalom zwischen Tisch- und Stuhlbeinen im Halbdunkel unter dem Küchentisch, Milch und Mehl |
| Schreibtisch-Chaos | schnell und präzise | schmale Lineal-Gerade zwischen Büchern, Stiftebecher im Weg, Abkürzung durch die Tesafilm-Rolle, Kaffeefleck |
| Badezimmer | Rutschpartie | Entenfamilie in der Seifenpfütze, unter der Badewanne durch (mit versteckter Pfütze), enge Stelle an der Wand, Haarnadel ums Klo |
| Unterm Weihnachtsbaum | weit und glitzernd | lange Kurve unter halbtransparenten Tannenzweigen, enge Geschenke-Lücke, Geschenke-Gasse als Abkürzung |
| Waldpark | weit und schnell | breite Kurven, Eiche mitten im Weg, Waldweg als Abkürzung, schmale Holzbrücke über den Bach |

Strecken liegen als Daten in `packages/sim/src/data/tracks/`. Jeder Kontrollpunkt kann eigene Breite und eigenen Bandenabstand haben (`[x, y, halbeBreite, runoff]`). Dazu kommen Inseln (`island: true`), Dächer (Requisiten in `PROP_ROOFS`) und Abkürzungen (`shortcuts`). Wird eine Strecke umgebaut, setzt eine höhere `version` die Rekorde zurück.

Der Boden mit den weichen Übergängen neben der Fahrbahn entsteht je Thema in `apps/client/src/render/groundShader.ts`. Was sich neben der Strecke bewegt, steht in `ambientView.ts`, stehende Szenen in `scenes.ts`. Beides ist reine Deko ohne Kollision. Wie groß Hindernisse sind, regelt `PROP_SIZE` in `packages/sim/src/props.ts`, für Aussehen und Kollision gemeinsam.

Stand: Phase 1–3 (Fahrprototyp, Rennen gegen Computergegner, Garage mit Münzen und Tuning, Strecken per Erfahrung freischalten), 5 Spielzimmer-Strecken und Ideen aus „Corner Cutters“ (Windschatten, KI-Zweikampf, Zeitfahren mit Geist, Ideallinie). Als Nächstes: Items, Sounds und Partikel (Phase 4), Online-Multiplayer (Phase 5).
