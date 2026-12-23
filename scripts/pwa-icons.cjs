// Renders the web app icons in static/pwa/ from src-tauri/icons/icon.svg (with transparent
// corners) and icon-maskable.svg (full-bleed, artwork inside the maskable safe zone).
// Needs Playwright with Chromium: `node scripts/pwa-icons.cjs` (e.g. after `npx playwright install chromium`).
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const icons = path.join(root, "src-tauri/icons");
const out = path.join(root, "static/pwa");
const jobs = [
  ["icon.svg", 192, "icon-192.png", true],
  ["icon.svg", 512, "icon-512.png", true],
  ["icon-maskable.svg", 192, "icon-maskable-192.png", false],
  ["icon-maskable.svg", 512, "icon-maskable-512.png", false],
  ["icon-maskable.svg", 180, "apple-touch-icon.png", false],
  // Header of the app: only the white tile, without the margin and shadow around it.
  ["icon.svg", 132, "header-icon.png", true, "100 100 824 824"],
];

(async () => {
  const browser = await chromium.launch();
  for (const [source, size, file, transparent, viewBox] of jobs) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    let artwork = fs.readFileSync(path.join(icons, source), "utf8");
    if (viewBox) artwork = artwork.replace(/viewBox="[^"]*"/, `viewBox="${viewBox}"`).replace('filter="url(#shadow)"', "");
    const svg = Buffer.from(artwork).toString("base64");
    await page.setContent(
      `<body style="margin:0;background:transparent"><img style="display:block;width:${size}px;height:${size}px" src="data:image/svg+xml;base64,${svg}"></body>`,
    );
    await page.waitForLoadState("networkidle");
    await page.screenshot({ path: path.join(out, file), omitBackground: transparent });
    await page.close();
  }
  await browser.close();
})();
