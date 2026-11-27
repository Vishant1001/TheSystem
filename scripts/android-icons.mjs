/**
 * Android launcher icons from public/logo.svg, the same source as the PWA
 * icons (ADR-11: the app keeps its existing icon set). Writes the legacy,
 * round and adaptive-foreground PNGs for every density into
 * android/app/src/main/res; the adaptive background is the abyss colour
 * (values/ic_launcher_background.xml). The output is committed, so this runs
 * only when the logo changes:
 *
 *   npm run android:icons
 *
 * sharp comes with @vite-pwa/assets-generator (npm run icons); no new dependency.
 */
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

const ROOT = resolve(import.meta.dirname, '..');
const LOGO = resolve(ROOT, 'public/logo.svg');
const RES = resolve(ROOT, 'android/app/src/main/res');
const ABYSS = '#05070D';

/** Density buckets: the launcher icon is 48 dp, the adaptive layer 108 dp. */
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const LAUNCHER_DP = 48;
const ADAPTIVE_DP = 108;
/** The launcher may crop the adaptive layer to a 66 dp circle: keep the logo inside it. */
const ADAPTIVE_SAFE_DP = 66;

async function logo(size) {
  return sharp(LOGO, { density: 384 }).resize(size, size).png().toBuffer();
}

/** The logo centred on a transparent or abyss canvas. */
async function centred(canvas, logoSize, background) {
  const inset = Math.round((canvas - logoSize) / 2);
  return sharp({ create: { width: canvas, height: canvas, channels: 4, background } })
    .composite([{ input: await logo(logoSize), top: inset, left: inset }])
    .png();
}

async function round(size) {
  const mask = Buffer.from(
    `<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}"/></svg>`,
  );
  const square = await (await centred(size, Math.round(size * 0.78), ABYSS)).toBuffer();
  return sharp(square)
    .composite([{ input: mask, blend: 'dest-in' }])
    .png();
}

for (const [bucket, scale] of Object.entries(DENSITIES)) {
  const dir = resolve(RES, `mipmap-${bucket}`);
  await mkdir(dir, { recursive: true });
  const launcher = Math.round(LAUNCHER_DP * scale);
  const adaptive = Math.round(ADAPTIVE_DP * scale);
  await (await centred(launcher, launcher, ABYSS)).toFile(resolve(dir, 'ic_launcher.png'));
  await (await round(launcher)).toFile(resolve(dir, 'ic_launcher_round.png'));
  await (
    await centred(adaptive, Math.round(ADAPTIVE_SAFE_DP * scale), { r: 0, g: 0, b: 0, alpha: 0 })
  ).toFile(resolve(dir, 'ic_launcher_foreground.png'));
  console.log(`mipmap-${bucket}: ${String(launcher)} px launcher, ${String(adaptive)} px adaptive`);
}
