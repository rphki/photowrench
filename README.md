# PhotoWrench

Fotos vom Handy korrigieren. Desktop-App auf Basis von Tauri 2 (Rust-Backend, SvelteKit-Frontend).

## Stand

Schritt 1 (Grundgerüst): Ordner öffnen, Thumbnail-Raster mit Größen-Slider, Vorschau-Spalte mit
verschiebbarer Breite, Bild per Doppelklick öffnen, Blättern mit Warnung bei ungesicherten Änderungen.
Geplant: Volume-Deformation-Korrektur, Speichern (überschreiben oder Kopie mit `_corr`).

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
- Im Editor: **← / →** blättern, **Esc** zurück zur Übersicht
