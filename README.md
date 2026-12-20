# PhotoWrench

Fotos vom Handy korrigieren. Desktop-App auf Basis von Tauri 2 (Rust-Backend, SvelteKit-Frontend).

## Stand

Schritt 1 (Grundgerüst): Ordner öffnen, Thumbnail-Raster mit Größen-Slider, Vorschau-Spalte mit
verschiebbarer Breite, Bild per Doppelklick öffnen, Blättern mit Warnung bei ungesicherten Änderungen.

Schritt 2 (Volume Deformation, nach dem Vorbild von DxO ViewPoint): Korrektur von Weitwinkel-Verzerrungen
am Bildrand mit den Modi *Horizontal/Vertikal* (Regler Horizontal 0–200, Standard 100, und Vertikal 0–100,
Standard 0) und *Diagonal* (Intensität 0–200, Standard 150), Brennweite aus den EXIF-Daten (Kleinbild-Äquivalent),
automatischer Zuschnitt, Vorher/Nachher-Vergleich. Die Vorschau rechnet die GPU (WebGL2-Shader in
`src/lib/volumeShader.ts`), die volle Auflösung rechnet Rust (`src-tauri/src/volume.rs`). Beide verwenden
dieselben Formeln; wer eine Seite ändert, muss die andere mitziehen.

Schritt 3 (Speichern): Die Korrektur wird in voller Auflösung in Rust gerechnet (`src-tauri/src/save.rs`) und
nach Rückfrage als Kopie `<name>_corr.<endung>` neben dem Original abgelegt oder über das Original geschrieben.
Das Format bleibt gleich (JPEG mit Qualität 95, PNG auch in 16 Bit, HEIC unter macOS über `sips`). EXIF-Daten
und Farbprofil (z. B. Display P3 vom iPhone) bleiben erhalten; die Orientierung wird auf „normal“ gesetzt, weil
die Pixel schon gedreht sind, die Pixelmaße werden angepasst und das eingebettete EXIF-Vorschaubild entfällt.
Geschrieben wird erst in eine temporäre Datei, die dann umbenannt wird.

## Download und Installation

Fertige Versionen gibt es unter [Releases](https://github.com/rphki/photowrench/releases):

| System | Datei |
| --- | --- |
| macOS (Apple Silicon und Intel) | `PhotoWrench_<version>_universal.dmg` |
| Windows | `PhotoWrench_<version>_x64-setup.exe` oder `PhotoWrench_<version>_x64_en-US.msi` |
| Linux | `PhotoWrench_<version>_amd64.AppImage` oder `.deb` |

Die App ist nicht bei Apple oder Microsoft signiert. Deshalb warnt das System beim ersten Start.
Das ist bei Open-Source-Programmen ohne Entwicklerzertifikat üblich und muss nur einmal bestätigt werden.

**macOS**

1. Die `.dmg` öffnen und PhotoWrench in den Ordner *Programme* ziehen.
2. PhotoWrench starten. macOS meldet, dass die App nicht geöffnet werden kann, weil der Entwickler nicht
   überprüft werden konnte. Mit *Fertig* bzw. *OK* schließen.
3. *Systemeinstellungen → Datenschutz & Sicherheit* öffnen, nach unten scrollen und bei PhotoWrench auf
   *Trotzdem öffnen* klicken, dann mit dem Passwort bestätigen.

Alternativ im Terminal die Quarantäne-Markierung entfernen (das hilft auch, wenn macOS meldet, die App sei
„beschädigt“):

```bash
xattr -dr com.apple.quarantine /Applications/PhotoWrench.app
```

**Windows**

Beim Start der Installationsdatei erscheint „Der Computer wurde durch Windows geschützt“ (SmartScreen).
Auf *Weitere Informationen* und dann *Trotzdem ausführen* klicken.

**Linux**

Das AppImage ausführbar machen und starten:

```bash
chmod +x PhotoWrench_*.AppImage
./PhotoWrench_*.AppImage
```

Oder das `.deb`-Paket installieren: `sudo apt install ./PhotoWrench_*_amd64.deb`.

**Hinweis:** HEIC/HEIF-Bilder (Standardformat beim iPhone) lassen sich derzeit nur unter macOS öffnen und
speichern. Unter Windows und Linux funktionieren JPEG, PNG, TIFF, WebP, GIF und BMP.

## Entwicklung

Voraussetzungen: Rust (stable), Node.js 20+.

```bash
npm install
npm run tauri dev      # App im Entwicklungsmodus
npm run check          # Typprüfung Frontend
cd src-tauri && cargo test
```

HEIC/HEIF wird derzeit nur unter macOS unterstützt (über das Systemwerkzeug `sips`).

### Neue Version veröffentlichen

1. Versionsnummer in `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` und `package.json` erhöhen.
2. Committen und einen passenden Tag pushen, z. B. `git tag v0.2.0 && git push origin v0.2.0`.
3. Der Workflow `.github/workflows/release.yml` baut für macOS, Windows und Linux (dauert etwa 15–20 Minuten)
   und legt einen Release-Entwurf mit allen Dateien an.
4. Unter *Releases* den Entwurf prüfen, Text ergänzen und auf *Publish release* klicken.

Der Workflow lässt sich auch ohne Tag unter *Actions → Release → Run workflow* starten; der Tag wird dann aus
der Version in `tauri.conf.json` gebildet.

## Bedienung

- **⌘O**: Ordner öffnen (der zuletzt geöffnete Ordner wird beim Start wiederhergestellt)
- Pfeiltasten: Auswahl im Raster bewegen, **Enter** oder Doppelklick öffnet das Bild
- Im Editor: **← / →** blättern, **Esc** zurück zur Übersicht, **C** zwischen Korrektur und Original wechseln
- **⌘S**: korrigiertes Bild speichern (Kopie mit `_corr` oder Original überschreiben). Nach dem Überschreiben
  zeigt der Editor die neue Datei ohne aktive Korrektur. Beim Blättern mit ungesicherten Änderungen lässt sich
  direkt speichern.
- Doppelklick auf einen Regler setzt ihn auf den Standardwert zurück
