# Cinnamon Studio

Eine Rust-Anwendung für **Linux Mint Cinnamon** mit interaktiver Live-Desktop-Vorschau, eigenem Cinnamon-CSS-Generator, Wallpaper-Galerie und 1-Klick-Snapshots. Das Fenster nutzt GTK 4 und die vorhandene HTML/CSS/JavaScript-Oberfläche läuft im systemeigenen WebKitGTK.

## Funktionen

- **Interaktive Live-Desktop-Vorschau:** Zeigt dein aktuelles Wallpaper, Panel-Position & -Höhe, Floating-Dock, Transparenz, aktive Fenster-Indikatoren, Startmenü-Popup, Fenster-Buttons und Desktop-Symbole live an.
- **Live Theme-Studio (CSS-Generator):** Erstellt vollständige Cinnamon-Shell-Themes unter `~/.themes/<Name>/cinnamon/cinnamon.css` inkl. Symlinks für Mint-Y-Assets, Akzentfarben-Austausch, Floating-Dock-Modus, Glas-Konturen, Indikator-Stilen (`Unterstrich`, `Glass Pill`, `Neon Glow`), 6 Vorlagen und eigenem Zusatz-CSS – direkt live anwendbar ohne Cinnamon-Neustart.
- **Themes, Icons & Schriften:** Durchsuchbare Übersicht aller installierten Cinnamon-Shell-, GTK-, Icon- und Cursor-Themes, Cursor-Größe, Farbschema (`prefer-dark` / `prefer-light`) sowie UI-, Titelleisten- und Desktop-Schriften inkl. Textskalierung.
- **Panel & Fenster:** Panel-Position (`unten`/`oben`/`links`/`rechts`), Höhe, Auto-Hide (`false`/`intel`/`true`), Delays, Bearbeitungsmodus, Fenster-Buttons (Windows / macOS / Minimal), Titelleisten-Aktionen, Fokus-Modus, Arbeitsflächen und Muffin-Tweaks (Edge-Tiling, Zentrieren, Vollbild-Unredirect).
- **Effekte, Hot Corners & Desktop:** Animations-Toggles & Tempo, Alt+Tab-Stil, interaktive 4-Ecken Hot-Corner-Konfiguration, Nemo-Desktopsymbole und Systemuhr.
- **Wallpaper-Galerie:** Durchsucht `/usr/share/backgrounds`, `~/Pictures` und eigene Ordner mit Filter, Suchfeld, Darstellungsmodus, gecachten Vorschaubildern für schnelle Seitenwechsel und 1-Klick-Übernahme.
- **Profile, Snapshots & Auto-Backup:** Sichert beim ersten Start automatisch deinen Ursprungszustand (`~/.config/cinnamon-studio/initial-backup.json`) und bietet 1-Klick-Stile, eigene Snapshots sowie JSON-Import/Export.

## Für wen ist Cinnamon Studio gedacht?

Für Nutzer von Linux Mint mit Cinnamon, die ihren Desktop anpassen möchten, ohne jede Einstellung einzeln in den Systemeinstellungen oder in CSS-Dateien ändern zu müssen. Die Vorschau hilft bei der Gestaltung; die Übernahme verändert reale Cinnamon-Einstellungen des aktuellen Benutzers. Für andere Desktop-Umgebungen ist die Anwendung nicht ausgelegt.

## Starten

`./run.sh` startet die Rust-Version. Der Desktop-Starter verwendet denselben Einstiegspunkt. Vorhandene Studio-Themes, Wallpaper-Ordner, Snapshots und das Ursprungs-Backup werden weiterverwendet.

Für den ersten Build werden Rust ≥ 1.92 und die GTK-/WebKitGTK-Entwicklungspakete benötigt:

```bash
git clone https://github.com/domi7602/cinnamon-studio.git
cd cinnamon-studio
sudo apt install build-essential pkg-config libgtk-4-dev libwebkitgtk-6.0-dev
./run.sh
```

Nach Änderungen am Code: `./run.sh --build`. Tests: `cargo test --locked`. Die bisherige Electron-Version lässt sich bei Bedarf mit `npm run start:electron` starten.


## Projektstruktur und Wartung

| Pfad | Aufgabe |
| --- | --- |
| [src/native/](src/native/) | Rust-Anwendung und native Desktop-Integration |
| [src/renderer/](src/renderer/) | HTML-, CSS- und JavaScript-Oberfläche |
| [src/main/](src/main/) und [src/preload/](src/preload/) | Vorhandene Electron-Implementierung |
| [src/shared/](src/shared/) | Gemeinsame Komponenten |
| [tests/](tests/) | JavaScript-Tests |

Für die ältere Electron-Variante zuerst `npm ci` ausführen; `npm test` startet die JavaScript-Tests. Der native Start benötigt GTK 4.10 oder neuer und WebKitGTK 6.0; die verfügbare Paketversion hängt von der Linux-Mint-Version ab.

## Wiederherstellung und Fehlerbehebung

- Vor umfangreichen Theme- oder Panel-Änderungen einen Snapshot erstellen und das initiale Backup aufbewahren.
- Wenn Änderungen am Quellcode nicht sichtbar sind, mit `./run.sh --build` neu bauen.
- Bei Build-Fehlern Rust-Version, GTK-Version und WebKitGTK-Entwicklungspakete prüfen.
- Die Vorschau ist kein Ersatz für einen Test auf dem tatsächlichen Cinnamon-Desktop.

## Lizenz

Die Projektmetadaten in [Cargo.toml](Cargo.toml) und [package.json](package.json) nennen MIT; eine separate Lizenzdatei ist derzeit nicht vorhanden.
