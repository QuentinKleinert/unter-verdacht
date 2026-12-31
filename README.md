# Unter Verdacht!

Ein Impostor-Spiel für den Familientisch. Alle spielen an **einem** Gerät, das verdeckt weitergereicht
wird. Die Crew kennt das geheime Wort, die Impostoren nicht. Kein Konto, kein Server, keine Werbung.

**Jetzt spielen: <https://unter-verdacht.vercel.app>**

- 3 oder mehr Personen, bis zu knapp der Hälfte davon Impostoren
- 1.328 Wörter in 44 Kategorien, jeweils mit 20 bis 26 Tippwörtern und einer Starthilfe
- „Einfach zocken“ ohne Abstimmung und Punkte, oder mit Hinweisrunden, Timer, Abstimmung und Rangliste
- fünf Tippstufen, vom ganzen Satz bis gar nichts
- läuft auf Smartphone, Tablet und Laptop, hoch und quer, per Finger, Maus oder Tastatur

## Schnellstart

Voraussetzung ist Node.js 24 (siehe `.nvmrc`).

```bash
npm ci
```

```bash
npm run dev
```

Danach <http://localhost:5173> öffnen. Zum Ausprobieren auf dem eigenen Handy im selben WLAN
`npm run dev -- --host` verwenden und die angezeigte Netzwerkadresse aufrufen.

## So läuft eine Runde

1. **Lobby.** Namen in Sitzreihenfolge eintragen, Vorlage wählen oder Regeln einzeln einstellen.
2. **Karten.** Auf der Karte steht, wer dran ist. Diese Person zieht sie direkt hoch und hält sie fest.
   Beim Loslassen ist sie sofort wieder zu. Ohne Ziehen geht es über „Mit Tippen aufdecken“, dann fragt
   die App einmal nach, damit ein versehentlicher Tap beim Weiterreichen nichts verrät.
3. **Reden.** Reihum ein Wort pro Person, dann Diskussion.
4. **Stimmzettel.** Alle wählen geheim ihre Verdächtigen und tippen ein Wort: die Impostoren ihre Lösung,
   die Crew ein Tarnwort. So merkt niemand am Tippen, wer gerade rät. Tarnwörter geben keine Punkte.
5. **Auflösung.** Erst die Stimmen, dann die Rollen, dann das Wort. Lösungsversuche lassen sich von
   Hand anders werten, bevor das Ergebnis bestätigt wird.

### Tipps für mehrere Impostoren

Bei „Ein Wort“ zieht jede Person ein eigenes Tippwort. Bei „Wort + Starthilfe“ erhält ein
Impostor, der anfängt, stattdessen den Hilfssatz. Erst wenn alle Tippwörter vergeben sind,
beginnt ein neuer Durchgang. Kommt derselbe Begriff wieder, werden die zuletzt gezeigten
Tippwörter nach Möglichkeit zurückgestellt.

Bei „Kurzer Satz“ sieht ein einzelner Impostor den Hilfssatz. Spielen mehrere mit, erhält
jeder eine Frage mit zwei Tippwörtern. Die Paare überschneiden sich erst, wenn alle Wörter
einmal verteilt sind. Zwei Wörter verraten mehr als eins, diese Stufe ist also die leichtere.

Bei „Nur Starthilfe“ sieht ausschließlich ein startender Impostor den Satz. „Aus“ lässt alle
Impostoren ohne Tipp spielen.

In der Auflösung steht bei mehreren Impostoren neben jedem Namen der Tipp dieser Person.

### Einfach zocken

Die Vorlage „Einfach zocken“ (Spielart „Nur Karten“) verteilt nur die Rollen. Nach der letzten Karte liegt
das Gerät in der Mitte, geredet und entschieden wird am Tisch. „Nächste Runde“ teilt sofort neu aus. Wer
möchte, lässt sich vorher erst den Impostor und dann das Wort zeigen. Es gibt keine Abstimmung, keinen
Timer, keine Punkte und kein festes Ende.

### Mit Abstimmung

Die Crew gewinnt, wenn alle Impostoren eindeutig enttarnt sind **und** keiner das Wort errät.

| Rolle | Wofür | Punkte |
|---|---|---|
| Crew | alle Impostoren verdächtigt | +2 |
| Crew | mindestens einen, aber nicht alle verdächtigt | +1 |
| Crew | Crew gewinnt, zusätzlich für jedes Crewmitglied | +1 |
| Impostor | unentdeckt geblieben | +2 |
| Impostor | Wort erraten | +3 |

## Geheimhaltung

- Wort und Rolle stehen nur im Dokument, solange die Karte offen ist, auch für Screenreader.
- Loslassen, Fensterwechsel, Drehen oder Escape schließen die Karte sofort. Per Tippen geöffnet schließt
  sie sich nach 15 Sekunden ohne Berührung von selbst. Weitere Finger werden ignoriert.
- Nach Tabwechsel, Neuladen oder Zurück-Taste erscheint immer die geschlossene Karte oder der
  geschlossene Umschlag der Person, die gerade dran ist. Die Zuteilung bleibt gleich.
- Schaltflächen sind nach jedem Schritt kurz gesperrt, damit ein Doppeltap niemanden überspringt.

## Daten

Alles bleibt im Browser. Die App stellt nach dem Laden keine Anfragen mehr, die
Content-Security-Policy verbietet sie sogar (`connect-src 'none'`).

| Speicher | Inhalt | Lebensdauer |
|---|---|---|
| `sessionStorage` | laufende Partie | bis der Tab geschlossen wird |
| `localStorage` | Geräteeinstellungen, Namen nur auf Wunsch | bis „Gespeicherte Daten löschen“ in der Lobby |

Die laufende Partie enthält die Rollen im Klartext. Wer die Entwicklerwerkzeuge öffnet, kann schummeln.
Für ein Spiel am selben Tisch ist das so gewollt.

## Skripte

| Befehl | Zweck |
|---|---|
| `npm run dev` | Entwicklungsserver |
| `npm run check:words` | Wortschatz auf Struktur, Dubletten und Verräter in Tipps prüfen |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript für App, Tests und Werkzeuge |
| `npm run test:run` | Regeln, Speicher und Bildschirme mit Vitest |
| `npm run build` | Wortprüfung, Typprüfung und Produktionsbuild nach `dist` |
| `npm run preview` | gebauten Stand mit denselben Sicherheits-Headern wie auf Vercel ansehen |
| `npm run test:e2e` | baut und spielt ganze Partien in Chromium und WebKit |

Vor dem ersten `test:e2e` einmalig die Testbrowser laden:

```bash
npx playwright install chromium webkit
```

## Wörter pflegen

Der Wortschatz liegt in `src/data/Impostor-Wortschatz.json`. Ein Eintrag sieht so aus:

```json
{
  "id": "wohnen-01",
  "word": "Sofa",
  "aliases": ["Couch"],
  "hints": ["Polster", "Lehne", "Fernsehen", "Wohnzimmer", "Faulenzen", "Kissen",
            "Nickerchen", "Sitzplatz", "Ausziehen", "Kuscheln", "Gäste", "Stoff",
            "Leder", "Bequem", "Ecke", "Sitzmöbel", "Liegen", "Decke", "Armlehne", "Durchsitzen"],
  "starter": "Hier verschwinden Fernbedienungen gerne zwischen den Polstern."
}
```

- `id` muss eindeutig sein und mit der ID der Kategorie beginnen. An ihr erkennt eine laufende Partie
  gespielte Wörter, also nachträglich nicht ändern.
- `hints` enthält mindestens 20 einzelne, unterschiedliche Begriffe, die Prüfung weist weniger ab. Gut ist
  ein Tipp, wenn schon der erste Gedanke dazu zum Thema passt, aber noch mehrere Lösungen denkbar sind.
- `starter` ist ein vollständiger Satz mit höchstens zwölf Wörtern. Weder Tipp noch Starthilfe darf die
  Lösung enthalten.
- Tipps dürfen sich jederzeit ändern. Eine schon ausgeteilte Runde behält nach dem Laden ihre alten Karten.
- `aliases` gelten beim Lösungsversuch ebenfalls als richtig.
- `defaultOn` an der Kategorie bestimmt, ob sie zum Familienmix gehört.

Danach `npm run check:words`. Der Build bricht bei Fehlern ab, eine kaputte Wortliste geht also nicht online.

## Veröffentlichung auf Vercel

Die Seite läuft unter <https://unter-verdacht.vercel.app>. Das Vercel-Projekt ist mit diesem Repository
verbunden: **Jeder Push auf `main` geht automatisch online**, andere Zweige bekommen eine Vorschau.
Schlägt der Build fehl, bleibt der bisherige Stand online.

Vor jedem Push auf `main`:

```bash
npm run lint && npm run test:run && npm run test:e2e
```

Für ein eigenes Vercel-Projekt das Repository auf <https://vercel.com/new> importieren. Die Einstellungen
kommen aus `vercel.json` und `package.json`:

| Feld | Wert |
|---|---|
| Framework Preset | Vite |
| Root Directory | Projektwurzel (leer lassen) |
| Install Command | `npm ci` |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Node.js Version | 24.x |
| Environment Variables | keine |
| Functions, Datenbank, Rewrites | keine |

Nach größeren Änderungen auf der echten Adresse eine ganze Runde mit dem Handy spielen, mittendrin neu
laden und einmal den Flugmodus einschalten.

Bleibt die Seite weiß, zuerst Root Directory, Output Directory und die Browserkonsole prüfen.

## Aufbau

| Ordner | Inhalt |
|---|---|
| `src/game` | Spielregeln als reine Funktionen: Ziehung, Wertung, Wortvergleich, Uhr, Reducer |
| `src/screens` | Bildschirme von der Lobby bis zum Finale |
| `src/components` | Geheimkarte, Sitzkreis, Dialog, Schaltflächen |
| `src/storage` | Speichern und geprüftes Laden |
| `src/data` | Wortschatz und seine Prüfung |
| `tests` | Vitest, feste Prüffälle in `tests/fixtures` |
| `e2e` | ganze Partien und alle Ansichten im Browser |

## Prüfstand

Automatische Prüfungen vom 31. Dezember 2026. Die Handprüfung und der Lauf gegen die veröffentlichte
Seite stammen vom 29. Dezember 2026, also aus der Fassung vor den persönlichen Tipps.

**Automatisch geprüft**

- 197 Vitest-Prüfungen, darunter die mitgelieferten Prüffälle und mindestens 1.000 reproduzierbare
  Ziehungen über verschiedene Gruppengrößen.
- 105 Browserprüfungen in Chromium und WebKit mit simulierter Berührung: Standardpartie mit zehn Wertungen
  und Revanche, zwei und drei Impostoren, „Einfach zocken“, ein Spielstand der früheren Fassung, Spiel
  ohne Tipps, Unterbrechung und Neuladen, Timer und freie Runde, Abbruch, Spiel ohne Netz, gesperrter
  Speicher, beschädigte Spielstände. Der Test mit zwei Fingern läuft nur in Chromium.
- Alle Ansichten bei 320×568, 390×844, 844×390, 750×292, 768×1024, 1024×768 und 1366×1024, dazu mit
  150 % Schriftgröße, langen Namen, den längsten Satzfragen und 50 Personen mit 24 Impostoren. Kontraste
  und Rollen prüft axe.
- Die ganzen Partien zusätzlich gegen <https://unter-verdacht.vercel.app>, ebenfalls in beiden Browsern,
  einschließlich einer Runde ohne Netz.

**Von Hand im iOS-Simulator (iPhone 18 Pro, Safari)**

- Namen eintragen, Karten per Wischgeste, Stimmzettel mit Bildschirmtastatur, „Einfach zocken“, Hoch- und
  Querformat, Verlassen und Wiederkehr.

**Noch nicht systematisch auf echten Geräten geprüft**

- iPhone, iPad und Android-Handy. Eine erste echte Runde am Tisch ist gespielt, „Einfach zocken“ noch nicht.
- iPad mit angeschlossener Tastatur
- VoiceOver und TalkBack von Anfang bis Ende

## Bekannte Grenzen

- **App-Umschalter auf dem iPhone.** Safari meldet der Seite nicht, dass der Umschalter offen ist. Eine per
  Tippen geöffnete Karte oder ein offener Stimmzettel bleibt in der Vorschau sichtbar. Mit der Wischgeste
  passiert das bei der Karte nicht, weil sie beim Loslassen zugeht.
- **Bildschirmfotos** kann eine Webseite nicht verhindern.
- **Kein Offline-Neustart.** Eine geladene Partie läuft ohne Netz weiter, die Seite neu öffnen geht nur online.
- **Ein Gerät pro Partie.** Wer den Link auf einem anderen Handy öffnet, startet ein eigenes Spiel.
- **Tab geschlossen, Partie weg.** Das ist Absicht, damit keine Rollen auf dem Gerät liegen bleiben.
