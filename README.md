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

## Entwicklung

Voraussetzungen: Rust (stable), Node.js 20+.

```bash
npm install
npm run tauri dev      # App im Entwicklungsmodus
npm run check          # Typprüfung Frontend
cd src-tauri && cargo test
```

HEIC/HEIF wird derzeit nur unter macOS unterstützt (über das Systemwerkzeug `sips`).

## Bedienung

- **⌘O**: Ordner öffnen (der zuletzt geöffnete Ordner wird beim Start wiederhergestellt)
- Pfeiltasten: Auswahl im Raster bewegen, **Enter** oder Doppelklick öffnet das Bild
- Im Editor: **← / →** blättern, **Esc** zurück zur Übersicht, **C** zwischen Korrektur und Original wechseln
- **⌘S**: korrigiertes Bild speichern (Kopie mit `_corr` oder Original überschreiben). Nach dem Überschreiben
  zeigt der Editor die neue Datei ohne aktive Korrektur. Beim Blättern mit ungesicherten Änderungen lässt sich
  direkt speichern.
- Doppelklick auf einen Regler setzt ihn auf den Standardwert zurück
