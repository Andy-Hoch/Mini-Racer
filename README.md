# Mini-Racer

Lustiges Rennspiel für den Browser, allein, zu zweit an einem Bildschirm oder online mit Freunden, von oben oder aus der Verfolgeransicht. Die Autos driften stark, und nur die Pfeiltasten bestimmen, wohin dein Auto zeigt.

## Starten

```bash
npm install
npm run dev      # Spiel auf http://localhost:5173, Server auf Port 3000
npm test         # Simulation, Server und Client
npm run build    # Typprüfung + Produktions-Build
npm start        # gebauter Server, der das Spiel mit ausliefert
```

Nötig ist Node 24. Beim Entwickeln liegt die Datenbank in `apps/server/data`. Ordner löschen heißt: alle Spielstände weg.

## Server betreiben

GitHub Actions ([ci.yml](.github/workflows/ci.yml)) prüft jeden Pull Request und jeden Merge in `main`: `npm ci`, Tests, Typprüfung und Build.

Nach einem Merge in `main` baut die CI außerdem ein Docker-Image für ARM-Server mit 64 Bit (`linux/arm64`) und veröffentlicht es als `ghcr.io/andy-hoch/mini-racer` mit den Tags `latest` und `sha-<commit>`. Im Image läuft ein Node-Server ohne Root-Rechte, der Spiel, Schnittstelle und Online-Rennen auf Port 80 und 8080 anbietet. Unter `/up` antwortet er mit `200 OK`, das fragen ONCE und der Docker-Healthcheck ab.

**Wichtig:** Alle Spielstände liegen in `/storage/mini-racer.db`. `/storage` muss ein Volume sein, sonst sind sie nach dem nächsten Update weg. [deploy/docker-compose.yml](deploy/docker-compose.yml) legt eins an.

Auf dem Server (Docker mit Compose-Plugin):

```bash
echo <TOKEN> | docker login ghcr.io -u Andy-Hoch --password-stdin
```

Das Repo ist privat, deshalb ist auch das Image privat. Als Token reicht ein GitHub-Token (classic) mit dem Recht `read:packages`.

Danach die Compose-Datei auf den Server kopieren (z. B. mit `scp`) und im selben Ordner starten:

```bash
docker compose up -d
```

Nach einem neuen Merge holt dieser Befehl die neue Version:

```bash
docker compose pull && docker compose up -d
```

Ein Neustart beendet laufende Online-Rennen und offene Lobbys. Wer die Seite noch offen hat, wird zum Neuladen aufgefordert.

- **HTTPS:** Öffentlich gehört das Spiel hinter einen Proxy mit HTTPS, zum Beispiel ONCE. Er muss WebSockets (`/api/ws`) durchlassen und den Host-Namen unverändert weitergeben.
- **Sicherung:** [pre-backup](deploy/hooks/pre-backup) legt eine saubere Kopie der laufenden Datenbank an, [post-restore](deploy/hooks/post-restore) spielt sie zurück. ONCE ruft beide selbst auf.
- **Zurück zu einer älteren Version:** Bringt ein Update neue Tabellen mit, legt der Server vorher eine Kopie neben die Datenbank, zum Beispiel `mini-racer.db.stand-4`. Klappt das nicht, startet er nicht und ändert nichts. Eine ältere Version kann die erweiterte Datenbank nicht öffnen. Für den Rückweg den Server anhalten, `mini-racer.db`, `mini-racer.db-wal` und `mini-racer.db-shm` beiseitelegen und die Kopie in `mini-racer.db` umbenennen. Was nach dem Update gefahren wurde, fehlt dann.

| Variable | Standard | Bedeutung |
|---|---|---|
| `PORT` | `80,8080` im Image | ein oder mehrere Ports |
| `DATA_DIR` | `/storage` im Image | Ordner der Datenbank |
| `TRUST_PROXY` | private Netze im Image | Adressen des Proxys, mit Komma getrennt. Passt der Wert nicht, zählen die Begrenzungen gegen Missbrauch alle Spieler hinter dem Proxy zusammen. |
| `MAX_RACES` | `6` | so viele Online-Rennen laufen höchstens gleichzeitig. Ein volles Rennen braucht auf einem Apple-Chip etwa 5 % eines Kerns, auf kleinen ARM-Servern ein Mehrfaches. Alle Rennen teilen sich einen Kern. |

## Steuerung

| Taste | Wirkung |
|---|---|
| ↑ | Gas in die Richtung, in die das Auto zeigt |
| ← → | Auto drehen, rückwärts gegenläufig wie bei einem echten Auto (Zusammenstöße drehen nur leicht mit) |
| ↓ | Bremse, im Stand rückwärts. Auf glattem Boden ist der Bremsweg länger. |
| ↑ ↓ zugleich | Handbremse: weniger Grip, für lange Drifts |
| R | zurück auf die Strecke |
| C | Ansicht wechseln: Draufsicht oder Verfolger (auch über den Kamera-Knopf im Rennen und ⚙ auf der Startseite) |
| Esc | Pause (online: Menü, das Rennen läuft weiter). Wechselst du Fenster oder Tab, pausiert das Spiel von selbst, außer online. |
| Mausrad | Zoom im Rennen (wird gespeichert, auch über ⚙ auf der Startseite einstellbar) |
| G | Debug-Panel für Fahrphysik, Rennen und Reifenspuren (nur mit `npm run dev`) |

### Auf dem Handy

Auf Geräten mit Touchscreen erscheinen im Rennen zwei Flächen, hochkant und quer. Der Daumen darf darauf rutschen, ohne abzuheben.

| Berührung | Wirkung |
|---|---|
| Fläche links | links oder rechts drehen |
| Fläche rechts | **Bremse** (im Stand rückwärts) oder **Gas** |
| Daumen zwischen Bremse und Gas | beides zugleich: Handbremse, für lange Drifts |
| Knöpfe oben rechts | Pause, zurück auf die Strecke, Ansicht wechseln |

An Geräten mit Touchscreen und Tastatur blendet eine Berührung die Flächen ein und eine Pfeiltaste sie wieder aus. Code: `apps/client/src/touch.ts`.

### Mit Joy-Cons und anderen Controllern

Controller lenken zusätzlich zu Tastatur und Touch, am Computer in Chrome und Safari, am iPad ab iPadOS 16. Menüs bedient man weiter mit Maus, Tastatur oder Finger.

**Koppeln:** Den kleinen runden Knopf an der Schiene des Joy-Cons halten, bis die Lichter laufen, dann in den Bluetooth-Einstellungen auswählen. Der Browser sieht einen Controller erst, wenn man darauf eine Taste drückt.

| | Einzelner Joy-Con, quer (Schiene oben) | Joy-Con-Paar oder Pro Controller |
|---|---|---|
| Lenken | Stick | linker Stick oder Richtungstasten |
| Gas | untere oder rechte Taste | A, B oder ZR |
| Bremse (mit Gas: Handbremse) | linke Taste, SL oder SR | Y, L, R oder ZL |
| Zurück auf die Strecke | obere Taste | X |
| Pause | + oder − | + oder − |

- **Ein Paar reicht für zwei:** Browser und Apple-Geräte fassen den linken und den rechten Joy-Con zu einem Controller zusammen. Im Duell teilt das Spiel ihn wieder auf. In Safari bremsen dann L/ZL und R/ZR statt SL und SR.
- **Etwas reagiert nicht?** ⚙ auf der Startseite zeigt unter „Controller“ live, welche Tasten und Stickwerte ankommen. Die Belegung steht dort auch.
- Manche Browser geben Controller nur über HTTPS oder auf `localhost` frei.
- Getestet ist die Belegung bisher nur mit nachgestellten Eingaben, für Chrome nach dessen Quellcode. Wie Safari einen einzeln gekoppelten Joy-Con meldet, ist offen. Code: `apps/client/src/gamepad.ts`.

## Spielmodi und Rennfeeling

Die Startseite hat zwei große Knöpfe: **Online** und **Lokales Rennen**. Hinter „Lokales Rennen“ wählst du erst Rennen, Duell oder Zeitfahren, dann die Strecke, dann das Auto. Strecken und Autos, die du schon fahren kannst, stehen überall vorne. Die letzte Wahl ist jeweils vorausgewählt, Enter bestätigt, Esc geht einen Schritt zurück. Code: `apps/client/src/ui/menu.ts`.

**Erster Besuch:** Wer neu ist, fährt direkt nach der Namenseingabe ein Rennen im Kart auf dem Schumi-Ring (Normal, zählt wie jedes andere). Bis zum ersten beendeten Rennen fahren die Computergegner auf „Normal“ ohne Tuning (`stockRivals`). Danach kommt die Startseite, bei jedem weiteren Besuch sofort. Wer einem Einladungslink folgt, landet stattdessen gleich in der Lobby. Code: `FIRST_RACE` in `apps/client/src/main.ts`.

- **Rennen:** 4 Runden mit 6 Fahrern, also du gegen 5 Computergegner. Auf der Eifel-Schleife ist eine Runde schon ein ganzes Rennen, dort zeigt das HUD statt der Runden die restlichen Kilometer. Die Gegner überholen innen oder außen, verteidigen ihre Linie vor Kurven und verbremsen sich ab und zu.
- **Zeitfahren:** allein, beliebig viele Runden. Deine beste Runde fährt als durchsichtiger Geist mit. Beenden mit Esc.
- **Duell:** Zwei Spieler an einem geteilten Bildschirm, so viele Runden wie im Rennen, ohne Computergegner. Links fährt man mit WASD (zurück auf die Strecke: R), rechts mit den Pfeiltasten (Enter), oder beide mit Controllern. Auto, Tuning und Strecke sind für beide gleich. Bei jeder Revanche tauschen die Startplätze. Münzen, EP und Rekorde gibt es nicht, dafür braucht das Duell keinen Server. Die Auswahl erscheint ab 1000 × 560 Pixeln im Querformat. Ohne Controller und Tastatur, zum Beispiel am iPad, ist sie ausgegraut und sagt beim Darüberfahren oder Antippen, was fehlt. Browser melden beides erst nach dem ersten Tastendruck. Code: `apps/client/src/duel.ts`.
- **Rekorde** pro Strecke und Auto stehen auf den Streckenkarten und im HUD. Über **Bestenliste** siehst du die schnellsten Fahrer je Strecke, nach Auto gefiltert, und kannst gegen ihren Geist antreten.
- **Windschatten:** Dicht hinter einem anderen Auto wirst du schneller. Weiße Windlinien zeigen das an.
- **Schmierreifen:** Nach Milch, Kaffee oder Seife bleiben die Reifen noch kurz glatt. Mehl hinterlässt weiße Abdrücke.
- **Zusammenstöße:** Jedes Auto kollidiert als Kasten in seiner sichtbaren Größe, samt breiteren Reifen, Flügeln und Wheelie-Bar aus dem Tuning. Ein Treffer am Heck dreht ein Auto leicht mit. Verkeilen sich zwei Autos nebeneinander zwischen den Banden, werden sie gerade gedreht, bis sie passen (`unwedge` in `collision.ts`). Mit **G** → „Hitboxen zeigen“ sieht man die Kästen.
- **Lose Gegenstände:** Murmeln und Christbaumkugeln rollen weg, Bauklötze lassen sich schieben und fallen bei harten Treffern um, Becher, Shampoo und Nussknacker kippen, Seife rutscht fast ohne Reibung. Jedes Rennen beginnt mit allem an seinem Platz. Die Werte stehen in `packages/sim/src/dynamics.ts`.
- **Ränder:** Bauklötze, Bücherstapel, Geschenke und Steine stehen mit Lücken. Dahinter liegt eine unsichtbare Bande, durch eine Lücke kommt man nicht.
- **Falsche Richtung:** Fährst du eine knappe Sekunde gegen die Rennrichtung, erscheint eine Warnung.
- **Ansichten:** „Draufsicht“ (Standard) und „Verfolger“ zeigen dasselbe Rennen, Physik, Gegner und Zeiten sind gleich. Die Wahl und der Kamera-Abstand jeder Ansicht werden gespeichert.
- **Kamera Verfolger:** Sie folgt schräg von hinten, taucht unter Tischen und Tunneln ab und schneidet ein gerastertes Loch in alles, was dein Auto verdeckt. Dunst und ein gemalter Hintergrund verbergen den Rand der Welt. Code: `chaseCamera.ts`, `ceilings.ts`, `cutaway.ts` und `backdrop.ts` in `apps/client/src/render`.
- **Kamera Draufsicht:** Sie schaut senkrecht von oben aus (92 + Tempo) × Zoom Metern Höhe. Standard ist Zoom 0,75; das sind im Stand etwa 45 m Strecke von oben nach unten.
- **Wippen:** Beim Lenken neigt sich der Aufbau nach außen und federt nach, beim Kart nur der Fahrer. Das ist nur Optik: Räder, Hitbox und Fahrverhalten bleiben gleich. Mit „Bewegung reduzieren“ im Betriebssystem fällt es kleiner aus und schwingt nicht nach. Zum Ausprobieren: **G** → „Optik: Wippen“. Code: `apps/client/src/render/bodySway.ts`.
- **Ideallinie:** Reifenspuren bleiben das ganze Rennen liegen. Wo alle fahren, wird der Boden Runde für Runde dunkler. Das ist nur Optik und ändert den Grip nicht. Auf der Eifel-Schleife und dem Deutschlandring bleiben nur die Spuren in der Nähe der Autos liegen.

## Online fahren

- **Lobby:** Mit **Online** eine Lobby öffnen und den Link (`/l/CODE`) oder den sechsstelligen Code weitergeben. Wer dem Link folgt, gibt nur einen Namen ein und ist dabei. Auf Wunsch steht die Lobby in der öffentlichen Liste.
- **Rennen:** 2 bis 6 Menschen, keine Computergegner, 4 Runden (Eifel-Schleife: eine), jeder mit seinem eigenen Tuning. Der Host wählt aus seinen freigeschalteten Strecken und kann Spieler entfernen. Geht er, übernimmt der Nächste.
- **Belohnung:** wie im Einzelrennen auf „Normal“, aber nur wer ankommt, bekommt etwas. Als geschlagen zählt nur, wer mindestens eine Runde gefahren ist, auf der Eifel-Schleife eine Viertelrunde. Das Rennen endet spätestens 60 Sekunden nach dem Sieger, auf der Eifel-Schleife und dem Deutschlandring nach 120.
- **Verbindung weg:** Das Auto rollt aus, und du hast 15 Sekunden, um zurückzukommen, auch durch Neuladen der Seite. Ist der Server gar nicht zu erreichen, sagt die Online-Seite das und versucht es weiter. „Zurück“ und „Verlassen“ gehen auch ohne Verbindung.

### Grand Prix

Statt eines einzelnen Rennens kann der Host in der Lobby einen **Grand Prix** wählen: 3 bis 5 Strecken in fester Reihenfolge, von Hand oder mit 🎲 ausgelost. Eine Strecke darf mehrmals vorkommen.

- **Punkte:** 10 · 7 · 5 · 3 · 2 · 1, im letzten Rennen doppelt. Wer nicht ins Ziel kommt, bekommt keine. Bei Gleichstand zählen die besseren Einzelplätze, danach das letzte Rennen.
- **Pause:** Das nächste Rennen startet nach 30 Sekunden von selbst, mit allen, die verbunden sind. Sind alle früher bereit, geht es sofort los. Schaut ein Fernseher zu, dauert die Pause mindestens 20 Sekunden, damit er Zeitlupe und Zwischenstand zeigen kann. In der Pause darf jeder das Auto wechseln. Der Host kann die Uhr anhalten oder den Grand Prix beenden.
- **Tankstopp:** Auf Strecken mit Boxengasse (⛽) reicht der Tank für gut 3 der 4 Runden. Eine Durchfahrt durch die Boxengasse füllt ihn, ohne anzuhalten, egal ob nach Runde 1, 2 oder 3. Das kostet je nach Auto und Strecke 2 bis 9 Sekunden. Mit leerem Tank fährt das Auto nur noch halb so schnell. Anzeige und Hinweis stehen im HUD, auf dem Fernseher steht ⛽ bei allen, die noch tanken müssen. Verbraucht wird nach gefahrenen Metern. Die Werte stehen in `fuelTuning` (`packages/sim/src/world.ts`).
- **Kommen und gehen:** Wer später dazukommt, beginnt mit 0 Punkten. Wer die Lobby verlässt, fällt aus der Wertung, hat seine Punkte aber wieder, wenn er zurückkommt. Mit weniger als zwei Fahrern wartet die Uhr.
- **Belohnung:** Jedes Rennen zahlt wie sonst. Dazu bekommen die ersten drei einen Pokal und Münzen: 10 pro Rennen und Gegner für Platz 1, davon 60 % für Platz 2 und 30 % für Platz 3. Das gilt nur, wenn alle Rennen gefahren sind, und nur für jemanden, der mindestens einen Gegner hinter sich hat. Pokale stehen auf der Startseite neben dem Titel, gewonnene Grand Prix auch in der Lobby. Mehr dazu unter [Pokale und Abzeichen](#pokale-und-abzeichen).
- Die Regeln stehen in `packages/sim/src/grandPrix.ts`, der Bonus in `economyTuning`, der Ablauf in `apps/server/src/cup.ts`. Ein Neustart des Servers beendet einen laufenden Grand Prix, die gefahrenen Rennen bleiben gewertet.

### Pokale und Abzeichen

Der Knopf **Pokale** auf der Startseite öffnet drei Bereiche: Abzeichen, Pokale aus dem Grand Prix und die eigenen Rekorde. Dort steht je Strecke die schnellste Runde mit Platz, darunter alle weiteren aus der Datenbank. 👑 steht bei Strecken, auf denen du vor mindestens einem anderen Fahrer die Bestenliste anführst.

| Abzeichen | Wofür |
|---|---|
| Weltenbummler | auf allen Strecken eine Bestzeit |
| Streckenkönig | auf 1, 3 oder 6 Strecken schneller als alle anderen |
| Seriensieger | 1, 10 oder 50 Siege in Online-Rennen |
| Sammler | alle Autos in der Garage |
| Schrauber | ein Auto mit allen Tuningteilen auf der höchsten Stufe |
| Bauernhof-Champion | 4.000 EP und damit der höchste Fahrertitel |
| Maschinenstürmer | Rennen auf „Schwer“ gewonnen: auf 1, 6 oder allen Strecken |
| Durchmarsch | jedes Rennen eines Grand Prix gewonnen |

- Drei Stufen heißen Bronze, Silber und Gold. Was noch fehlt, ist als Prägung im Filz zu sehen. Angetippt lässt sich jede Medaille in 3D drehen, hinten stehen Datum und Name.
- Ein gewonnenes Abzeichen bleibt, auch wenn später jemand schneller ist oder neue Strecken dazukommen.
- Frühere Erfolge zählen mit. Nur Siege gegen den Computer merkt sich der Server erst seit dieser Version, übernommen werden die aus den letzten sieben Tagen.
- **Neues Abzeichen:** Regel in `packages/sim/src/badges.ts`, Zählung in `apps/server/src/badges.ts`, Medaille in `apps/client/src/render/medals.ts`. Die Formen sind gezeichnete Umrisse, aus denen Three.js Metall und Emaille macht, ohne Bilddateien.

### Auf dem Fernseher zuschauen

Ein weiteres Gerät kann das Rennen auf dem großen Bildschirm zeigen, zum Beispiel ein Laptop per HDMI oder ein Tablet per AirPlay. Es braucht weder Namen noch Konto und belegt keinen Fahrerplatz.

- **Dazukommen:** Auf dem Gerät `/tv` öffnen und den Lobby-Code eingeben, oder direkt `/tv/CODE`. Bis zu 4 Fernseher schauen einer Lobby zu, alle in der Lobby sehen das.
- **Lobby am Fernseher öffnen:** Er zeigt den Code und einen QR-Code, die Fahrer kommen mit dem Handy dazu. Der erste leitet die Lobby. Sie bleibt offen, solange der Fernseher verbunden ist, auch wenn zwischendurch niemand da ist.
- **Streaming-Modus:** Für Twitch und Co. Der Fernseher zeigt den Lobby-Code dann nirgends an, auch nicht als QR-Code oder in der Adresszeile, und verdeckt ihn beim Eintippen. Einschalten lässt er sich auf der Startseite von `/tv`, in einer offenen Lobby mit „Code verbergen“ unten rechts oder über die Adresse: `/tv?stream`, in OBS als Browserquelle `/tv/CODE?stream`. Freunde kommen über „Einladungslink kopieren“ unten rechts dazu (braucht HTTPS) oder über das Gerät, das die Lobby leitet. Ausschalten: `/tv` neu öffnen. Eine Lobby, die auf „Öffentlich“ steht, findet trotzdem jeder.
- **Regie:** Der Fernseher schneidet selbst zu dem, was gerade spannend ist: enge Duelle, Überholmanöver, Unfälle, die letzten Meter und der Sieger, danach der Zieleinlauf in Zeitlupe. Eine Einstellung dauert mindestens 4 Sekunden, nur der Zieleinlauf darf früher dazwischen. Wer länger als 30 Sekunden nicht im Bild war, bekommt Vorrang, allein oder im Duell. Die Regeln stehen in `apps/client/src/tv/director.ts`, die Kameras in `apps/client/src/render/tvCamera.ts`.
- **Grand Prix:** Nach jedem Rennen zeigt er das Podest, den Zwischenstand und die Uhr bis zum nächsten Rennen, am Ende die Siegerehrung.
- **Live:** Das Bild liegt etwa eine Zehntelsekunde hinter dem Server und gleitet von Schnappschuss zu Schnappschuss (`watchRace.ts`). Bei schlechter Verbindung wird der Abstand von selbst größer.
- **Bildschirm:** „Vollbild“ und die anderen Knöpfe stehen unten rechts, sobald sich die Maus bewegt. Über HTTPS schaltet sich der Bildschirm nicht ab. Nach einem Update lädt sich die Seite selbst neu.

## Konto und Spielstand

- Zum Spielen reicht ein Name, er lässt sich im Menü jederzeit ändern. Der Server erkennt den Spieler an einem Token im Local Storage des Browsers (`mini-racer.token`): Sind die Browserdaten gelöscht, ist der Spielstand weg. Wer noch das frühere Cookie hat, bekommt seinen Token beim nächsten Besuch automatisch.
- **Spielstände von vor dem Server:** Bis zum 22.12.2026 lag der Fortschritt nur im Browser. Findet das Spiel dort noch so einen Stand (`mini-racer.profile`), übernimmt der Server Autos, Tuning und Lack, einmal pro Konto. Münzen, EP und Rekorde von damals zählen nicht. Prüfen lässt sich so ein Stand nicht: Wer ihn fälscht, bekommt die Autos und Teile auch.
- **Zurzeit ausgeblendet:** Konten mit Passwort. Server und Dialoge sind fertig, `ACCOUNTS` in `apps/client/src/features.ts` schaltet sie ein. Mit Benutzername und Passwort lässt sich das Konto sichern und auf anderen Geräten nutzen. Dabei erscheint einmal ein Wiederherstellungscode für ein vergessenes Passwort. E-Mails gibt es nicht.
- Ohne Verbindung zum Server kann man trainieren, aber nichts verdienen. Reißt sie mitten im Rennen ab, reicht das Spiel das Ergebnis nach (höchstens 24 Stunden lang).

## Schutz vor Cheats

Münzen, Erfahrung, Käufe, Zeiten und Geister entscheidet allein der Server.

- **Allein:** Der Server legt Gegner, Tuning und Zufall fest. Gefahren wird im Browser, der danach nur die gedrückten Tasten schickt. Der Server fährt das Rennen damit nach und rechnet Platz, Zeiten und Belohnung selbst aus. Jeder Lauf zählt einmal und darf nicht mehr Fahrzeit enthalten, als vergangen ist.
- **Online:** Das Rennen läuft auf dem Server. Browser schicken nur Tasten und rechnen bis zur nächsten Antwort voraus, damit das Auto sofort reagiert.
- **Grenzen:** Ein Programm, das gültige Tasten drückt, erkennt der Server nicht, und im Einzelspieler auch keine Zeitlupe, die wie eine Pause aussieht.

Damit das Nachfahren aufgeht, muss die Simulation überall bis aufs letzte Bit gleich rechnen. In `packages/sim/src` sind deshalb `Math.sin`, `Math.exp`, `**` und Ähnliches verboten, Ersatz steht in `dmath.ts`. Ändert sich das Fahrverhalten mit Absicht, `npm test -w @mini-racer/sim -- -u` ausführen, das erneuert die Prüfsummen.

## Aufbau

- `packages/sim` – reine Simulation ohne DOM/Three.js: Physik, Kollisionen, Strecken, Rennen, KI. Läuft unverändert im Browser und auf dem Server.
- `packages/protocol` – was Browser und Server einander schicken, samt Prüfung.
- `apps/server` – Fastify und SQLite: Konten, Werkstatt, Nachrechnen, Bestenlisten, Lobbys, Online-Rennen.
- `apps/client` – Vite + Three.js: Darstellung, Eingabe, Menüs, HUD, Vorhersage für Online-Rennen.

Die Fotos auf den Streckenkarten liegen in `apps/client/src/assets/tracks`. Sieht eine Strecke anders aus oder kommt eine dazu: mit `npm run dev` auf der Startseite `trackShots()` in die Browser-Konsole eingeben und die heruntergeladenen Bilder dorthin verschieben. Die Motive stehen in `apps/client/src/trackShots.ts`.

## Werkstatt, Münzen und Tuning

Die **Werkstatt** zeigt dein Auto in 3D auf einer Drehscheibe (ziehen zum Drehen, Mausrad zum Zoomen). Daneben kaufst du Autos, rüstest Teile auf und lackierst um. Neue Teile und Farben siehst du sofort als Vorschau am Auto. Bezahlt und übernommen werden sie erst mit dem großen Button in der Leiste unten („Übernehmen“), vorher fährst du weiter mit dem alten Stand. Schon gekaufte Stufen baust du mit − und + sofort ein. Im Rennen fährt eine vereinfachte Variante desselben Autos.


- **Münzen** gibt es nach jedem Rennen. Entscheidend ist, wie viele Gegner hinter dir ins Ziel kommen (0–5 hinter dir: 25 · 25 · 45 · 70 · 105 · 150). Platz 1 gegen 2 Gegner bringt also genauso viel wie Platz 3 gegen 4 Gegner, und Letzter und Vorletzter bekommen gleich viel. Dazu zählt die Schwierigkeit (Normal ×1, Schwer ×1,4) sowie Boni für die schnellste Runde und einen neuen Rekord. Im Zeitfahren zählt jede Runde (bis zu 10) plus ein Rekord-Bonus.
- **Autos kaufen:** Flitzer und Kart gehören dir von Anfang an. Das Kart ist das kleinste und langsamste Auto. Auf den Schumi-Ring darf nur das Kart. Die anderen Autos werden exponentiell teurer: Seifenkiste 800 · Eiswagen 1.250 · Brummi 1.950 · Muscle-Car 3.000 · Rakete 4.600 Münzen.
- **Tuning:** Motor, Getriebe, Reifen, Lenkung und Panzerung lassen sich je 5 Stufen aufrüsten. Jede Stufe kostet etwa das 1,9-Fache der vorigen (Stufe 1 ab 80 Münzen), teure Autos haben teurere Teile.
- **Schwächere Teile:** Der Server merkt sich für jedes Auto und Teil die höchste gekaufte Stufe. Darunter kannst du jederzeit kostenlos wechseln, auch zurück auf Stufe 0. Es zählt immer die eingebaute Stufe, auch für die Gegner auf „Schwer“.
- **Kompromisse:** Jedes Teil hebt einen Wert um 0,6 pro Stufe und senkt einen anderen um 0,25: Motor kostet Grip, Getriebe Tempo, Reifen Beschleunigung, Lenkung Grip, Panzerung Beschleunigung. Die Werkstatt zeigt den Nachteil im Text und als `−` an den Balken. Die Regeln stehen in `packages/sim/src/tuning.ts`.
- **Sichtbares Tuning:** Tempo (Motor), Beschleunigung (Getriebe) und Grip (Reifen) sieht man am Auto, mit jeder Stufe krasser:
  - **Tempo:** Endrohr, Doppelauspuff, Lufthutze, Kompressor mit Ansaugtrichtern; auf Stufe 5 Sidepipes und Flammen beim Gasgeben.
  - **Beschleunigung:** farbige Felgen, breitere Reifen, größere Hinterräder (das Heck hebt sich), Slicks mit rotem Streifen, Wheelie-Bar.
  - **Grip:** Frontlippe, Entenbürzel, Flügel auf Stützen, Seitenschweller; auf Stufe 5 ein GT-Flügel mit Endplatten, Canards und Diffusor.
  - Jedes Auto hat eine eigene Note: Beim Kart sitzt der Motor neben dem Fahrer, ab Stufe 4 auf beiden Seiten. Die Seifenkiste bekommt Aufziehschlüssel, Rasenmäher-Motor und Düsentriebwerk, der Brummi Chrom-Kamine, Zwillingsreifen und Schmutzfänger, der Eiswagen einen Waffel-Spoiler, die Rakete Seitenbooster und wachsende Leitwerke.
  - Die Teile stehen als Daten in `apps/client/src/render/carParts.ts`, Rennen und Werkstatt bauen daraus ihr Modell (`carModel.ts`).
- **Lack:** Jedes Auto kommt in einer zufälligen Farbe. Umlackieren kostet 100 Münzen (12 Farben).
- **Gegner:** Auf „Normal“ fahren die Computergegner mit Tuningstufe 3, nur im ersten Rennen eines neuen Spielers ohne Tuning. Auf „Schwer“ sind sie bei jedem Teil eine Stufe weiter als dein Auto (mindestens wie auf Normal), fahren besser und holen stärker auf. Man sieht es an ihren Autos.

## Erfahrung und Strecken

Zu Beginn sind das **Kinderzimmer** und der **Schumi-Ring** frei. Der Schumi-Ring ist eine Zugabe und zählt nicht für Titel und Balken (`BONUS_TRACKS`). Die übrigen Strecken schaltest du mit Erfahrungspunkten (EP) frei. EP werden nicht ausgegeben wie Münzen, sie sammeln sich nur an.

- **Rennen:** 20 EP fürs Ankommen plus 10 pro Gegner hinter dir, verrechnet mit der Schwierigkeit wie bei den Münzen. Beispiele (Normal): Letzter von 6 → 20, Platz 3 von 6 → 50, Sieg gegen 5 → 70.
- **Zeitfahren:** 5 EP pro Runde, höchstens 10 Runden pro Sitzung. Eine Runde auf der Eifel-Schleife zählt wie vier.
- **Freischalten:** Küchenboden 120 · Schreibtisch-Chaos 300 · Badezimmer 570 · Unterm Weihnachtsbaum 980 · Sandkasten 1.600 · Waldpark 2.540 · Bauernhof 4.000 EP, also etwa 80 durchschnittliche Rennen bis zur letzten Strecke. Jede neue Strecke bringt einen neuen Fahrertitel: Bauklotz-Neuling, Krümel-Flitzer, Radiergummi-Rowdy, Quietscheenten-Kapitän, Lametta-Legende, Sandburg-Baumeister, Waldpark-Ranger, Bauernhof-Champion.
- **Premium-Strecken Monaco, Beach-City, Eifel Grand Prix, Eifel-Schleife, Deutschlandring und Karl-May-Ring:** Mit 4.000 EP kannst du sie für je 6.000 Münzen kaufen, danach gehören sie dir. Für Titel und Balken zählen sie nicht. Online braucht nur der Host die Strecke. Preise stehen in `TRACK_PRICE`.
- **Anzeige:** Die Startseite zeigt deinen Titel mit einem schmalen Balken bis zum nächsten, gesperrte Strecken tragen ein Schloss. Nach dem Rennen siehst du die EP, und eine neu freie Strecke lässt sich direkt anwählen.
- Die Schwellen stehen in `packages/sim/src/progression.ts`.

**Weihnachtsgeschenk:** Jedes Jahr am 24., 25. und 26. Dezember (deutsche Zeit) sind alle Strecken frei, auch die Premium-Strecken, und jedes Auto ist fahrbar, allein, im Duell und online. Autos, die du nicht gekauft hast, fahren dabei ohne Tuning und im Werkslack. Tunen und umlackieren geht erst nach dem Kauf. Münzen, EP und Rekorde aus diesen Tagen bleiben. Ein Rennen, das vor Mitternacht begonnen hat, zählt noch. Die Tage stehen in `packages/sim/src/christmas.ts`.

**Freischalt-Links:** Mit einem geheimen Link bekommt ein Spieler Strecken oder Autos dauerhaft geschenkt, ohne EP und Münzen, zum Beispiel `/?schluessel=monaco-K7QF9M2XPDRT`. Es gibt je einen Link für alle Strecken, für alle Autos, für jede Strecke und für jedes Auto. Dieser Befehl zeigt sie auf dem Server an:

```bash
docker compose exec mini-racer node dist/links.mjs https://deine-adresse
```

Beim Entwickeln geht das mit `npm run links -- http://localhost:5173`, sobald der Server einmal lief. Wer einen Link öffnet, bekommt das Geschenk in sein Konto. Danach verschwindet der Schlüssel aus der Adresszeile. Ein Link gilt beliebig oft, also auch für alle, an die er weitergegeben wird.

**Einmal-Links** sind zum Verschenken da. Nur der erste Spieler, der so einen Link einlöst, bekommt etwas. Dieser Befehl erzeugt drei neue für Monaco. Statt `monaco` geht jeder Name, der in den Links vorne steht, auch `alle-strecken` und `alle-autos`:

```bash
docker compose exec mini-racer node dist/links.mjs https://deine-adresse einmal monaco 3
```

Vor dem Einlösen fragt das Spiel nach, damit der Link nicht beim falschen Spieler landet. Wer schon alles hat, verbraucht ihn nicht. Verbraucht ist er, solange es das Konto gibt, das ihn eingelöst hat.

Läuft das Spiel über ONCE, heißen die Befehle `once exec deine-adresse node dist/links.mjs https://deine-adresse` und so weiter. `once list` zeigt die Adresse, wie ONCE sie kennt.

Die zwölf Zeichen am Ende berechnet der Server aus einem Geheimnis. Es liegt in `/storage/unlock-secret` und entsteht beim ersten Start. Im Spiel selbst steht davon nichts, und ein Link verrät keinen anderen. Neue Links bekommst du, wenn du die Datei löschst und den Server neu startest. Die alten gelten dann nicht mehr, schon Geschenktes bleibt.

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
| Sandkasten | 15 Kurven, keine wie die andere | 690 m im Holzrahmen: weite Links um den Rieseneimer, Haarnadel um die Förmchen, zerbröselter Sandturm mitten auf der Strecke, S-Kurven, Engstelle zwischen zwei Schaufeln, Matsch von der Gießkanne, Abkürzung durchs Tor der Sandburg |
| Waldpark | weit und schnell | breite Kurven, Eiche mitten im Weg, Waldweg als Abkürzung, schmale Holzbrücke über den Bach |
| Bauernhof | lang und voller Tiere | 1,7 km mit 23 Kurven: unter der Riesenkuh durch, mitten durch die Scheune, zwei Haarnadeln am Maisfeld, Schleife um den Ententeich, Hühner, die über die Straße laufen, lose Kürbisse und Strohballen, das Maislabyrinth als Abkürzung, dazu eine Boxengasse mit Tempo 80 an der Hof-Tankstelle |
| Monaco (Premium) | eng und berühmt | der echte Verlauf in halber Größe: Casino, Haarnadel, Tunnel, Hafenschikane, Schwimmbad, Rascasse, dazu eine Boxengasse mit Tempo 60 |
| Beach-City (Premium) | schnell und sonnig | der Verlauf von Zandvoort in halber Größe, 2,1 km: Zielgerade am Strand, zwei Steilkurven, Dünen, dazu eine Boxengasse mit Tempo 80 |
| Eifel Grand Prix (Premium) | modern und breit | der heutige Grand-Prix-Kurs des Nürburgrings in halber Größe, 2,5 km: Arena, Haarnadel im Tal, schnelles S, Schikane, viel Kies, dazu eine Boxengasse mit Tempo 80 |
| Eifel-Schleife (Premium) | extrem lang, schmal, mitten im Wald | die Nordschleife auf ein Drittel verkleinert, 6,9 km am Stück: Hatzenbach, Fuchsröhre, Bergwerk, Karussell als Steilkurve, Brünnchen, Döttinger Höhe, dazu die staubige alte Steilstrecke als Abkürzung |
| Deutschlandring (Premium) | schnell, mit Stadion und Wald | der heutige Hockenheimring in halber Größe, 2,2 km: Parabolika, Spitzkehre, Motodrom mit Tribünen auf beiden Seiten, Boxengasse mit Tempo 80. Geradeaus in den Wald geht es auf den alten Kurs bis zur Ostkurve, 1,2 km länger und je nach Auto 26 bis 41 Sekunden langsamer |
| Karl-May-Ring (Premium) | schmal, kurvig, fast immer links herum | der Sachsenring in drei Fünfteln seiner Größe, 2,2 km: enge erste Kurve, Omega, blinde Kuppen, Bergab-Gerade, die Boxengasse mit Tempo 80 liegt links |
| Schumi-Ring | Kartbahn, mit Abstand die schmalste | nur für Karts, auch die Gegner. Der Erftlandring in Kerpen in Originalgröße, 1,1 km gegen den Uhrzeigersinn: Haarnadel, Waldgeschlängel, Schikane, Reifenstapel an den Kurven. Ohne Boxengasse, also ohne Tankstopp |

Strecken liegen als Daten in `packages/sim/src/data/tracks/`. Jeder Kontrollpunkt kann eigene Breite und eigenen Bandenabstand haben (`[x, y, halbeBreite, runoff]`). Dazu kommen Inseln (`island: true`), Dächer (Requisiten in `PROP_ROOFS`) und Abkürzungen (`shortcuts`). Wo jede Ecke ihren eigenen Radius haben soll, wie in Sandkasten und Bauernhof, macht `roundEachCorner` aus einer Liste `[x, y, halbeBreite, runoff, radius]` die Kontrollpunkte. `cutCorners` schrägt dort die Bande an den Gabelungen ab, damit sie nicht über die Klötze hinausragt. Wird eine Strecke umgebaut, bekommt sie eine höhere `version`. Rekorde von früheren Fassungen zählen überall weiter: im HUD, in der Bestenliste, für Platz und Abzeichen. Auch ihre Geister fahren mit.

Das Menü teilt die Strecken nach Länge ein: kurz, mittel (ab 520 m), lang (ab 700 m), extrem lang (ab 4.000 m, `EXTREME_LENGTH`). In jeder Auswahl stehen die fahrbaren Strecken vorn, die übrigen dahinter. In beiden Gruppen geht es nach den Kosten zum Freischalten (erst EP, dann Münzen), bei gleichen Kosten nach der Länge (`sortedTracks` in `profile.ts`). Mit `car` ist auf einer Strecke nur ein Auto erlaubt, wie das Kart auf dem Schumi-Ring: Jeder fährt dort sein eigenes, mit seinem Tuning und Lack, auch im Duell und online, und danach steht wieder das zuletzt gewählte Auto bereit. Mit `laps` bekommt eine Strecke eine eigene Rundenzahl. Ein Rennen bringt trotzdem überall gleich viele Münzen und EP (`lapWorth` in `raceSetup.ts`). Damit extrem lange Strecken schnell laden und flüssig laufen, stehen Bäume nur nahe der Bande (`scatter.band`), und Banden, Zäune und Bäume werden in Abschnitten gezeichnet (`regions` in `util.ts`).

Eine **Boxengasse** ist ein Nebenweg mit `pit: { speedLimit }` neben der Startlinie. Wer hineinfährt, wird auf das Limit gebremst (`limitDecel` in `physics.ts`), Runden zählen auch dort, und Computergegner wählen sie nie. Offen ist sie nur in Rennen mit Tankstopp (`fuelStop`), also im Grand Prix. Sonst sperren Pylonen Ein- und Ausfahrt (`pitGates` in `track.ts`, `pylons.ts`). Sie stehen auf der Linie der Bande und sind so fest wie sie. „Zurück auf die Strecke“ setzt das Auto in der Boxengasse wieder in die Boxengasse.

Ein **Umweg** ist ein Nebenweg mit `detour: true`, der viel länger ist als das, was er überspringt, wie der alte Waldkurs am Deutschlandring. Computergegner wählen ihn nie. Weil auf dem übersprungenen Stück kein Kontrollpunkt liegt, richtet sich die Platzierung dort nach den gefahrenen Metern (`driven` in `world.ts`), und „zurück auf die Strecke“ setzt das Auto auf den Umweg statt auf die Hauptstrecke. Seine Länge zählt mit, wenn es ums Zeichnen in Abschnitten und die Wartezeit nach dem Sieger geht (`isVast` in `track.ts`).

Mit `oldFence: true` steht an einem Nebenweg statt der Bande ein verfallener Holzzaun, wie am alten Waldkurs. Das ist nur Optik (`oldFenceLayout.ts`, `oldFence.ts`): Die Wand dahinter hält überall, deshalb behält jedes Feld mindestens eine Latte.

Eine **Sackgasse** (`deadEnds`) ist eine Lücke in der Bande eines Nebenwegs, ohne Fahrbahn und ohne Ziel. Ihre eigenen Wände halten die Autos, werden aber nicht gezeichnet (`hidden` in `wallRuns`). Wer hineinfährt, gilt weiter als dort, wo sie abzweigt: Platzierung und Runden bleiben unberührt, „zurück auf die Strecke“ führt an den Abzweig, und auf der kleinen Karte fehlt sie. Computergegner kennen sie nicht. An ihrem Ende liegt im Grand Prix ein Schatz (`treasure`), für jedes Konto genau einmal. Der Server schreibt ihn sofort gut (`takeTreasure` in `garage.ts`), der Eintrag im Kontobuch merkt sich, wer ihn schon hat. Die Bäume davor (`screen`) kommen zuletzt dazu, damit der übrige Wald bleibt, wie er ist.

Tunnel (`tunnels`) sind nur Optik (`apps/client/src/render/tunnel.ts`), genauso die Steilkurven (`banks`, `banking.ts`): Autos fahren dort wie in jeder anderen Kurve. Die Stadt um Monaco steht in `monacoLayout.ts` und `monaco.ts`, Strand und Dünen um Beach-City in `beachLayout.ts` und `beach.ts`, Tribünen und Zuschauer in der Eifel, am Deutschlandring, am Karl-May-Ring und am Schumi-Ring in `circuitLayout.ts` und `circuit.ts`, die Schriftzüge der Fans auf der Fahrbahn in `graffiti.ts`, gemeinsame Bausteine in `plots.ts` und `townKit.ts`. Wo das Meer liegt, sagt `coast.ts`. Holzrahmen und Sandburg im Sandkasten stehen in `sandpitLayout.ts` und `sandpit.ts`, Gebäude, Mais und Apfelbäume auf dem Bauernhof in `farmLayout.ts` und `farm.ts`.

**Quellen der Streckenverläufe:** Die Mittellinien von Monaco, Beach-City, Eifel Grand Prix und Deutschlandring beruhen auf [f1-circuits](https://github.com/bacinger/f1-circuits) von Tomislav Bacinger (MIT-Lizenz). Die der Eifel-Schleife, des Karl-May-Rings, des Schumi-Rings und des alten Waldkurses am Deutschlandring sind aus Daten von [OpenStreetMap](https://www.openstreetmap.org/copyright) abgeleitet, © OpenStreetMap-Mitwirkende. Die Punktelisten in `eifelschleife.ts`, `karlmayring.ts` und `schumiring.ts` und die des Nebenwegs `waldkurs` in `deutschlandring.ts` stehen deshalb unter der [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

Der Boden mit den weichen Übergängen neben der Fahrbahn entsteht je Thema in `apps/client/src/render/groundShader.ts`. Was sich neben der Strecke bewegt, steht in `ambientView.ts`, stehende Szenen in `scenes.ts`. Beides ist reine Deko ohne Kollision. Wie groß Hindernisse sind, regelt `PROP_SIZE` in `packages/sim/src/props.ts`, für Aussehen und Kollision gemeinsam.

Stand: Phase 1–3 (Fahrprototyp, Rennen gegen Computergegner, Garage mit Münzen und Tuning, Strecken per Erfahrung freischalten), 5 Spielzimmer-Strecken und Ideen aus „Corner Cutters“ (Windschatten, KI-Zweikampf, Zeitfahren mit Geist, Ideallinie). Dazu Online-Rennen mit Konten, Lobbys und Bestenlisten (Phase 5). Dazu der Grand Prix mit Tankstopp. Als Nächstes: Sounds und Partikel, danach Items (Phase 4).
