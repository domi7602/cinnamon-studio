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

## Starten

`./run.sh` startet die Rust-Version. Der Desktop-Starter verwendet denselben Einstiegspunkt. Vorhandene Studio-Themes, Wallpaper-Ordner, Snapshots und das Ursprungs-Backup werden weiterverwendet.

Für den ersten Build werden Rust ≥ 1.92 und die GTK-/WebKitGTK-Entwicklungspakete benötigt:

```bash
sudo apt install build-essential pkg-config libgtk-4-dev libwebkitgtk-6.0-dev
./run.sh
```

Nach Änderungen am Code: `./run.sh --build`. Tests: `cargo test --locked`. Die bisherige Electron-Version lässt sich bei Bedarf mit `npm run start:electron` starten.
