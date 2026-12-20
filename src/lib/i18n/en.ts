/**
 * English UI strings: the base language. Every other dictionary must have exactly these keys.
 * `{name}` is a placeholder filled by `t()`. Keys ending in `.one` / `.other` are plural forms.
 */
export const en = {
  // Browser
  "browser.openFolder": "Open Folder…",
  "browser.imageCount.one": "{count} image",
  "browser.imageCount.other": "{count} images",
  "browser.thumbSize": "Thumbnail size",
  "browser.start": "Open a folder with photos to get started.",
  "browser.loading": "Loading…",
  "browser.noImages": "There are no images in this folder.",
  "browser.images": "Images",
  "browser.resizePreview": "Drag to resize the preview",
  "browser.noSelection": "No selection",

  // Preview info
  "info.file": "File",
  "info.size": "Size",
  "info.dimensions": "Dimensions",
  "info.taken": "Taken",
  "info.camera": "Camera",
  "info.lens": "Lens",
  "info.focalLength": "Focal length",
  "info.equiv35": "{mm} mm equiv.",
  "info.exposure": "Exposure",

  "image.cannotDisplay": "This image cannot be displayed.",

  // Editor
  "editor.back": "‹ Overview",
  "editor.backTitle": "Back to the overview (Esc)",
  "editor.previous": "Previous image (←)",
  "editor.next": "Next image (→)",
  "editor.unsaved": "Unsaved changes",
  "editor.compareTitle": "Switch between correction and original (C)",
  "editor.original": "Original",
  "editor.corrected": "Corrected",
  "editor.saveTitle": "Save the corrected image at full resolution ({shortcut})",
  "editor.save": "Save…",
  "editor.saving": "Saving…",
  "editor.computing": "Computing…",
  "editor.savingFull": "Saving at full resolution…",
  "editor.noWebgl": "WebGL2 is not available, so the preview is computed on the CPU.",

  // Edge Stretch Correction panel
  "edgeStretch.title": "Edge Stretch Correction",
  "edgeStretch.modeGroup": "Correction type",
  "edgeStretch.mode.off": "Off",
  "edgeStretch.mode.offTitle": "No correction",
  "edgeStretch.mode.hv": "Horizontal/Vertical",
  "edgeStretch.mode.hvTitle": "For people and round objects at the left and right edges, e.g. group photos",
  "edgeStretch.mode.diagonal": "Diagonal",
  "edgeStretch.mode.diagonalTitle": "For subjects that are stretched towards the corners",
  "edgeStretch.horizontal": "Horizontal",
  "edgeStretch.horizontalTitle":
    "100 keeps the proportions. Less stretches towards the edge, more squeezes towards the center. Double-click: reset",
  "edgeStretch.vertical": "Vertical",
  "edgeStretch.verticalTitle": "Squeezes the content at the edges vertically. Double-click: reset",
  "edgeStretch.intensity": "Intensity",
  "edgeStretch.intensityTitle": "Strength of the correction towards the corners. Double-click: reset",
  "edgeStretch.autoCrop": "Crop automatically",
  "edgeStretch.focalLength": "Focal length (35 mm equivalent)",
  "edgeStretch.focalMissing": "Not in the EXIF data, value estimated. Please check.",
  "edgeStretch.focalFromExif": "from the EXIF data",
  "edgeStretch.hint":
    "Corrects wide-angle distortion: faces and round objects at the edges of the image no longer look stretched. Double-click a slider to reset it.",

  // Dialogs
  "dialog.cancel": "Cancel",
  "unsaved.title": "Unsaved Changes",
  "unsaved.message": "The current image has unsaved changes.",
  "unsaved.save": "Save…",
  "unsaved.discard": "Discard",
  "save.title": "Save Image",
  "save.question": "How do you want to save “{name}”?",
  "save.copyLine": "Copy: “{copyName}”",
  "save.copyExists": "(already exists and will be replaced)",
  "save.overwriteLine": "Overwrite: the original is replaced and cannot be restored.",
  "save.copy": "Save Copy",
  "save.overwrite": "Overwrite Original",
  "save.done": "Saved: {name}",
  "save.failed": "Saving Failed",
};

export type MessageKey = keyof typeof en;
export type Messages = Record<MessageKey, string>;
