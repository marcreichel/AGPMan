# AGPMan RPG: Entwurf

Stand: 30.12.2026. Ein 3D-Rollenspiel mit den Mechaniken des Browser-Spiels, gebaut mit
[Three.js](https://threejs.org) und im Browser spielbar. Zwei Kapitel sind von
Anfang bis Ende spielbar: das Büro bis zum Testat, danach Rechenzentrum und Quellcode.

## Entschieden

| Thema | Entscheidung |
|---|---|
| Umfang | Kapitel 1: Büro, 5 Gegnertypen, Major Incident. Kapitel 2: Rechenzentrum, Quellcode, Phishing-Mail, Zero-Day. Dazu 3 Nebenquests |
| Kamera | Third-Person, frei drehbar, hinter AGPMan |
| Welt | Lobby als sicherer Treffpunkt, Großraumbüro, Archiv, Arena, Rechenzentrum, Quellcode. Von Hand entworfen |
| Angriffe | Nur Draufspringen und Haken werfen, wie im Original |
| Zielen | Haken fliegt in Blickrichtung von AGPMan und biegt zum nächsten Gegner im Kegel davor ab |
| Niederlage | Zurück in die Lobby mit vollen Schilden. XP, Level und Quests bleiben, Gegner kommen zurück |
| Gruben | Kosten einen Schild, danach geht es auf sicherem Boden weiter |
| Technik | Three.js 0.188, liegt in `vendor/` im Repo. Kein Build-Schritt, keine weiteren Abhängigkeiten |
| Grafik | Modelle aus einfachen Körpern, im Code gebaut. Vorbild sind die Zeichnungen in `agpman.js` |
| Animation | Im Code: einzelne Körperteile schwingen, dazu Stauchen und Strecken. Keine Skelette |
| Ton | Synthesizer aus dem Original: Effekte, Büro- und Boss-Musik |
| Code | JavaScript. Regeln getrennt von der Grafik, damit Tests in Node laufen |
| Sprache | Deutsch |
| Steuerung | Tastatur und Maus, Gamepad, Touch |
| Ausgabe | Webseite, später neben dem Original auf GitHub Pages unter `/rpg/` |
| Repo | Branch `3d-rpg`, Ordner `rpg/` |

Noch nicht drin: der Prüfungsraum mit dem Boss "Der Prüfer", Inventar, Englisch.

## Ablauf

1. **Lobby.** Kim aus der Entwicklung, Toni aus der Internen Revision und Mika aus der IT-Sicherheit, keine Gegner. Kim vergibt
   Quest 1, Toni Quest 2. Wer etwas zu sagen hat, trägt ein Ausrufezeichen.
2. **Quest 1, "Bugfix-Freitag".** Im Großraumbüro 5 Software-Bugs beheben und 3 Schwachstellen
   patchen. Die Tür links öffnet sich beim Annehmen.
3. **Quest 2, "Offene Punkte".** Im Archiv 3 Checklisten abhaken und 2 Revisionsfeststellungen
   beheben. IT-Incidents laufen dort herum. Tür rechts, öffnet sich beim Annehmen.
4. **Boss: Major Incident.** Tür geradeaus, offen nach der Abgabe von Quest 2. Danach erscheint das
   Testat. Einsammeln beendet Kapitel 1.
5. **Quest 3, "Neustart".** Mika steht an der Kaffeebar. Im Rechenzentrum 4 Server neu starten (rote
   Knöpfe, einfach berühren) und 4 Phishing-Mails aussortieren. Die Tür hinter dem Startpunkt öffnet sich
   beim Annehmen, dahinter führt eine Glasbrücke hinüber. Laufen alle Server, wechselt das rote Notlicht
   zu kühlem Blau.
6. **Boss: Zero-Day.** Im Quellcode hinter dem Rechenzentrum, offen nach der Abgabe von Quest 3. Sein
   Testat beendet Kapitel 2, danach kann man weiterspielen und beide Bosse wiederholen.

Alte Spielstände laufen weiter. Wer das Testat schon hat, geht zu Mika.

### Nebenquests

Freiwillig, je 300 XP. Sie laufen neben der Handlung und stehen mit im Aufgabenfeld.

| Quest | Von | Ab | Aufgabe |
|---|---|---|---|
| Zwei auf einen Streich | Kim | Abgabe von Quest 1 | 3-mal zwei Gegner in einem Sprung treffen, ohne zu landen |
| Verlorene Akten | Toni | Annahme von Quest 2 | 6 rote Akten finden: 2 im Großraumbüro, 3 im Archiv, 1 in der Lobby |
| Annahme verweigert | Mika | Annahme von Quest 2 | 5 Geschosse mit dem Haken abfangen |

Wer die Lobby betritt, bekommt volle Schilde und volle Kapazität. Leer geräumte Bereiche füllen sich
dann wieder, der Boss beginnt von vorn. Gegner verlassen ihren Bereich nicht.

## Steuerung

| Aktion | Tastatur und Maus | Gamepad | Handy |
|---|---|---|---|
| Laufen | WASD, Pfeiltasten | linker Stick | Daumen links aufsetzen und ziehen |
| Kamera | Maus | rechter Stick | rechts wischen, schwenkt beim Laufen von selbst mit |
| Springen (halten = höher) | Leertaste | unterer Knopf | blauer Knopf |
| Haken werfen | linke Maustaste, X | linker Knopf | grüner Knopf |
| Reden | E | oberer Knopf | "Reden" antippen |
| Skills | Tab | Select | Level oben links antippen |
| Pause | Esc, P | Start | Pause-Knopf oben |
| Ton | M | im Menü | im Menü |

## Werte

Alle Startwerte kommen aus `agpman.js`. Umrechnung: 1 Pixel = 4 cm, damit ist AGPMan
(44 px) 1,76 m groß. Die Werte stehen oben in `sim.js` im Objekt `T`. Im laufenden Spiel
lassen sie sich in der Browser-Konsole ändern, zum Beispiel `agp.T.run = 9`.

### AGPMan

| Wert | Original | 3D |
|---|---|---|
| Lauftempo | 210 px/s | 8,4 m/s |
| Beschleunigung Boden / Luft | 1900 / 1300 px/s² | 76 / 52 m/s² |
| Abbremsen | 2100 px/s² | 84 m/s² |
| Schwerkraft | 1900 px/s² | 76 m/s² |
| Absprung | 640 px/s | 25,6 m/s, ergibt 4,3 m Höhe |
| Kurzer Tipp begrenzt auf | 230 px/s | 9,2 m/s |
| Springen nach der Kante / Eingabe vor der Landung | 0,10 s / 0,13 s | gleich |
| Abprall vom Gegner | 60 %, mit Sprungtaste 95 % | gleich |
| Unverwundbar nach Treffer / nach Grube | 1,6 s / 2 s | gleich |
| Schilde | 3 | 3 |
| Kapazität | 100, +2,5 pro Sekunde, 10 pro Wurf | gleich |
| Haken | 460 px/s, 0,9 s Flug, 0,18 s Pause | 18,4 m/s, sonst gleich |

Neu für 3D:

- Ein Ring auf dem Boden zeigt den Landepunkt.
- Im Fall zieht es AGPMan leicht zu einem Gegner unter ihm, außer man steuert von ihm weg.
- Der Zielkegel reicht 30° nach jeder Seite und 15 m weit. Ein grüner Ring markiert das Ziel.
  Gegner hinter Kisten zählen nicht.
- Wer auf zwei Gegnern gleichzeitig landet, trifft beide. Im Original verletzt einen der zweite.
- Die Kamera rückt vor Wänden, Türen und Möbeln näher heran und fährt nie hindurch. Ist sie näher als 1 m,
  blendet das Spiel AGPMan aus, damit man an ihm vorbeischauen kann.

### Gegner

| Gegner | Treffer | XP | Verhalten |
|---|---|---|---|
| Software-Bug | 1 | 100 | Krabbelt mit 1,8 m/s, dreht an Kanten und Wänden um |
| Schwachstelle | 1 | 120 | Schwebt in Wellen um einen Punkt, 2,4 m Ausschlag |
| IT-Incident | 1 | 150 | Verfolgt ab 12 m Abstand mit 3,5 m/s, hüpft alle 0,9 bis 1,5 s |
| Revisionsfeststellung | 2 | 250 | Geht mit 1,4 m/s, wirft ab 12 m alle 2,3 bis 3,5 s einen Mängelzettel |
| Phishing-Mail | 1 | 140 | Kreist in der Luft, zittert ab 10 m Abstand 0,45 s und stürzt sich mit 11 m/s dorthin, wo AGPMan gerade steht |
| Checkliste | 3 | 150, dazu 25 je abgehaktem Punkt | Steht im Weg, seitliche Berührung kostet einen Schild |

Wie im Original fängt ein Haken Mängelzettel ab (10 XP), Exploits des Zero-Day auch, Feuerbälle nicht. Mängelzettel zielen auf
die Stelle, an der AGPMan beim Wurf steht. Wer sich bewegt, wird selten getroffen. Mehrere Gegner
hintereinander ohne Bodenkontakt zu erwischen, vervielfacht die XP.

### Major Incident

- 30 Lebenspunkte statt 16. Mit "Dreifach-Haken" und "Schwerer Tritt" wäre der Kampf sonst
  nach wenigen Treffern vorbei. Haken macht 1 Schaden, Draufspringen 2.
- Läuft mit 2,4 m/s auf AGPMan zu, duckt sich kurz und springt alle 2,6 s mit 28,8 m/s ab.
  Ein roter Ring zeigt, wo er landet.
- Beim Aufprall fliegen 6 Feuerbälle im Ring nach außen, abwechselnd weit und kurz.
- Ab halber Energie 1,5-faches Tempo, Sprung alle 1,9 s, 8 Feuerbälle.
- Nach einem Tritt glüht er 0,6 s und springt sofort hoch. Wer über ihm bleibt, verbrennt sich.
  Im Original kann man auf seinem Kopf weiterhüpfen, mit der Landehilfe wäre das in 3D zu leicht.
- Fehlt Kaffee in der Arena, erscheint nach 7 s neuer auf einer der Plattformen.
- Der Sieg gibt 2000 XP.

Simulierte Kämpfe mit einfachen Bots, je 200, ohne Skills und mit 3 Schilden. Wer Abstand hält
und nur wirft, gewinnt 195-mal und braucht im Schnitt 93 s. Wer draufspringt und dann ausweicht,
braucht 36 s, gewinnt aber nur 51-mal. Wer nur auf ihm herumhüpft, verliert immer.
Mit allen fünf Skills, je 100 Kämpfe: Werfen gewinnt immer und braucht 43 s, Draufspringen gewinnt
72-mal und braucht 19 s.

### Zero-Day

- 26 Lebenspunkte. Er schwebt, bleibt 2,8 s an einem von mehreren Plätzen und schießt dabei dreimal einen
  Exploit mit 7,5 m/s auf AGPMan. Dann verschwindet er 0,9 s. Ein Ring am Boden zeigt, wo er wieder auftaucht.
- Ab halber Energie bleibt er nur 2,4 s, schießt je drei Exploits im Fächer und bringt zwei Kopien mit.
  Der echte hat eine rote Iris und "0-DAY" auf dem Bauch, die Kopien eine blaue. Kopien geben keine XP.
- Nach einem Tritt verschwindet er sofort.
- Der Sieg gibt 2500 XP.

Simulierte Kämpfe mit einfachen Bots, je 25: Werfen mit den fünf ersten Skills gewinnt 10-mal, zusätzlich mit
"Rücksendung" 24-mal. Draufspringen mit "Rücksendung" gewinnt 7-mal. Die meisten Niederlagen kommen von
Exploits, denen die Bots schlecht ausweichen.

### Gegenstände

Compliance-Punkt gibt 10 XP und lässt sich je Sitzung einmal einsammeln. Kaffee gibt 45 Kapazität.
Backup stellt einen Schild wieder her und bleibt liegen, solange alle Schilde voll sind. Beim Betreten
der Lobby kommen Backups zurück.

### Einrichtung

| Bereich | Aussehen | Musik aus dem Original |
|---|---|---|
| Lobby | Fliesen, Teppich mit AGP-Logo, Sofa, Kaffeebar, Uhr mit echter Zeit | Titelmusik |
| Großraumbüro | Teppichfliesen, Schreibtische, Aktenschränke, Kartons, Fenster zur Skyline | Büro |
| Archiv | Parkett, Regale voller Ordner, Archivkartons, warmes Licht | Archiv |
| Arena | Doppelboden, Server-Racks mit blinkenden LEDs, Feuerschein | Boss, danach Rechenzentrum |
| Rechenzentrum | Lochplatten, helle Paneele, Server-Reihen, Klimageräte, erst Notlicht, dann blau | Rechenzentrum |
| Quellcode | Dunkle Platten mit blass eingraviertem Programmtext, Zeichen laufen die Wände herunter, Codeblöcke | Quellcode, beim Zero-Day Boss |

Plattformen sind Wolken, schließlich ist das die Cloud. Nach dem Sieg hängt das Testat neben der
Kaffeebar, wie Kim es verspricht.

### Level und Skills

XP gesamt für Level 2 bis 9: 300, 700, 1200, 1800, 2500, 4500, 6500, 9000. Quest 1 und 2 geben je 300 XP, Quest 3 gibt 400, dazu 25 je
abgehaktem Punkt einer Checkliste. Die Quest-Gegner allein bringen 2780 XP, ohne Combos und ohne
IT-Incidents. Damit ist man vor dem Boss auf Level 6.
Jeder Aufstieg füllt Schilde und Kapazität auf und gibt einen Punkt, bei Level 9 sind damit alle acht Skills gelernt.

| Skill | Wirkung |
|---|---|
| Schutzschild | +1 Schild |
| Kapazität | +25 Kapazität |
| Espresso | Kapazität lädt doppelt so schnell |
| Dreifach-Haken | 3 Haken pro Wurf, 12° gefächert, gleiche Kosten. Jeder Wurf verletzt denselben Gegner nur einmal |
| Schwerer Tritt | Draufspringen macht doppelten Schaden |
| Doppelsprung | In der Luft noch einmal springen, mit 19,2 m/s |
| Rücksendung | Abgefangene Geschosse fliegen zurück und verletzen den Absender |
| Magnet | Punkte und Kaffee fliegen aus 4,5 m Entfernung herbei |

## Annahmen

Darüber haben wir nicht gesprochen, ich habe das Einfachste gewählt:

- Ein Speicherstand im Browser, automatisch bei jeder Änderung von XP, Skills oder Quests. Nach dem
  Laden beginnt man in der Lobby.
- Die sechs Bereiche liegen in einer einzigen Karte mit Türen, also ohne Ladezeiten.
- XP ersetzen die Punkte, es gibt keinen Rekord.
- Die Ostereier aus dem Browser-Spiel bleiben erst einmal weg.

## Reihenfolge

1. **Testraum** für Bewegung und Kampf mit Software-Bug und Schwachstelle. Fertig.
2. **Restliche Gegner und Boss.** Fertig, dazu Kaffee und das Testat.
   Compliance-Punkte und Backups kommen mit dem Büro.
3. **RPG-Teil**: XP und Level, Skills, NPCs, Quests, Speichern. Fertig zum Ausprobieren, von der ersten
   Quest bis zum Testat.
4. **Büro einrichten**: Möbel, Böden, Licht, Compliance-Punkte, Backups und die Musik. Fertig zum
   Ausprobieren.
5. **Touch-Steuerung** für Handys, quer und hochkant. Fertig zum Ausprobieren.
6. **Kapitel 2**: Rechenzentrum, Quellcode, Zero-Day, Nebenquests, drei Skills. Fertig zum Ausprobieren.
7. **Einmal komplett durchspielen** und veröffentlichen.

## Aussehen

Ein Büro bei Abendlicht, Figuren wie aus lackiertem Vinyl. Keine schwarzen Umrisse: Ein heller Saum und das Licht lösen die Figuren vom Hintergrund.

- Oberflächen heißen in `models.js` `satin`, `matt`, `silk`, `gloss`, `metal`, `gold`, `lit` und `glow`. Kanten sind rund, `box()` in `decor.js` macht das.
- Jeder Bereich hat eigenes Licht (`MOODS`), eigene Lampen (`LAMPS`) und eine eigene Wandverkleidung (`CLAD`). Wandstücke, vor denen kein Raum liegt, bekommen eine schlichte Fassade.
- Böden spiegeln überall außer im Großraumbüro. Auf Handys sind Spiegelung und Kontaktschatten aus.
- Wird das Spiel langsamer als 50 Bilder je Sekunde, senkt `pace()` in `main.js` erst die Auflösung und schaltet dann die Spiegelung ab. Läuft es wieder flüssig, geht es stufenweise zurück.
- Treffer: Die Zeit hält 0,04 bis 0,14 Sekunden an, der Gegner blitzt auf und wird weggestoßen, eine Stoßwelle läuft los, die Kamera ruckt, Gamepad und Android-Handy vibrieren. Alles in `impact()` und `FX` in `main.js`.
- Feststellungen holen 0,45 Sekunden sichtbar aus (`T.windUp`), mit rotem Ausrufezeichen und Ton, erst dann fliegt der Zettel. Incidents und Boss ducken sich vor dem Sprung.
- Feststellungen gehen mit demselben Schrittmodell wie AGPMan, lesen dabei auf dem Klemmbrett und schauen auf, wenn er näher kommt. Der erste Treffer schlägt ihnen den Hut vom Kopf.
- Kim, Toni und Mika verlagern ihr Gewicht, blinzeln, schauen erst mit dem Kopf und drehen dann den Körper. Sie winken zur Begrüßung, bewegen beim Reden Mund und Hände und machen ab und zu etwas Eigenes (Headset, Armbanduhr, Ordner, Kaffee). Alles in `makeNpc()`.
- Schritte klingen je nach Boden: Stein in der Lobby, Teppich im Büro, Holz im Archiv, Metall in Arena und Rechenzentrum, Glas im Quellcode (`STEPS` in `main.js`). Das Modell meldet jeden Fußaufsatz über `userData.onStep`, so passen Bild und Ton zusammen.
- Raumklang (`AIR` und `SPOTS` in `main.js`): Lüftung und Brummen je Bereich, dazu Geräusche von Geräten, die dort wirklich stehen, mit Richtung und Entfernung: Wanduhr, Kaffeemaschine, Kopierer, Wasserspender, Telefon, Regale, Server, das Feuer des Bosses. Alles liegt leiser als die Musik.
- Einstellungen im Menü: Musik, Geräusche, Kameratempo, Wackeln, Kamera umkehren, Vibration. Sie gelten sofort und liegen im Browser unter `agpman_rpg_options`, getrennt vom Spielstand, ein neues Spiel löscht sie also nicht. Wer im System weniger Bewegung einstellt, beginnt mit Wackeln auf 0.
- Schrift: Bricolage Grotesque, auch auf Schildern und Postern. Gold ist für Wichtiges reserviert: Hauptknopf, Fortschritt, Skillpunkte.
- Im Startbild und in Gesprächen führt das Spiel die Kamera.

## Dateien

- `sim.js`: Physik, Kampf, Gegner, Bosse. Kennt Three.js nicht.
- `rpg.js`: Level, Skills, Quests, alle Gespräche, Spielstand.
- `rooms.js`: Räume, Gegner, Türen, Möbel und Wandschmuck als Koordinaten.
- `decor.js`: Möbel, Böden, Wände, Lampen, Stadt und Lichtstimmung.
- `post.js`: Bild nach dem Zeichnen: Kontaktschatten, Bodenspiegelung, Überstrahlen, Farben.
- `sim.test.mjs`: Tests dazu.
- `models.js`: AGPMan, Gegner und Haken als 3D-Modelle.
- `main.js`: Darstellung, Kamera, Eingabe, Menüs, Ton und Musik.
- `serve.mjs`: kleiner Webserver zum Ausprobieren.
- `vendor/`: Three.js, unverändert aus dem npm-Paket.
- `fonts/`: Bricolage Grotesque, Lizenz OFL.

## Starten

Testraum und Boss-Arena ohne Quests öffnet `agp.start('test')` oder `agp.start('boss')` in der
Browser-Konsole. Dort wird nichts gespeichert, Neuladen führt zurück zum Spielstand.

Vom Hauptordner des Repos aus, danach <http://localhost:8000/rpg/> öffnen. Braucht Node ab Version 20.11,
sonst nichts. Ein Doppelklick auf die Datei reicht hier nicht, weil Browser JavaScript-Module nur von einem
Webserver laden. Ein anderer Port geht mit `pnpm start 8001`, ohne pnpm
geht `node rpg/serve.mjs`.

```sh
pnpm start
```

Zum Ausprobieren auf dem Handy müssen beide Geräte im selben WLAN sein. Die Adresse des Macs zeigt
`ipconfig getifaddr en0`, auf dem Handy dann `http://<Adresse>:8000/rpg/` öffnen.

Tests:

```sh
node rpg/sim.test.mjs
```
