const sharp = require("sharp");
const fs = require("fs");
const path = require("path");

const ROOT = process.cwd();
const LOGO = path.join(ROOT, "public", "logo.png");
const OUT = path.join(ROOT, "public", "icons");
/** Brand green matching app theme / logo */
const BG = { r: 22, g: 163, b: 74, alpha: 1 };

async function ensureLogo() {
  if (!fs.existsSync(LOGO)) {
    throw new Error(`Missing ${LOGO}`);
  }
}

/** Full-bleed square, transparent corners filled with brand green (Apple-safe). */
async function squareIcon(size, file) {
  await sharp(LOGO)
    .resize(size, size, {
      fit: "cover",
      position: "centre",
      background: BG,
    })
    .flatten({ background: BG })
    .png({ compressionLevel: 9 })
    .toFile(file);
  console.log("wrote", path.relative(ROOT, file));
}

/** Maskable: content inset ~14% so Android adaptive icons don't crop the wallet. */
async function maskableIcon(size, file) {
  const pad = Math.round(size * 0.14);
  const inner = size - pad * 2;
  const resized = await sharp(LOGO)
    .resize(inner, inner, {
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toBuffer();

  await sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: BG,
    },
  })
    .composite([{ input: resized, left: pad, top: pad }])
    .flatten({ background: BG })
    .png({ compressionLevel: 9 })
    .toFile(file);
  console.log("wrote", path.relative(ROOT, file));
}

async function faviconIco(file) {
  // Multi-resolution PNG stack as .ico substitute — browsers accept PNG favicons via <link>.
  // Also emit a real 32×32 PNG at public/favicon.ico path for legacy pickers.
  const png32 = await sharp(LOGO)
    .resize(32, 32, { fit: "cover", background: BG })
    .flatten({ background: BG })
    .png()
    .toBuffer();
  fs.writeFileSync(file, png32);
  console.log("wrote", path.relative(ROOT, file), "(png)");
}

async function main() {
  await ensureLogo();
  fs.mkdirSync(OUT, { recursive: true });

  await squareIcon(16, path.join(OUT, "favicon-16.png"));
  await squareIcon(32, path.join(OUT, "favicon-32.png"));
  await squareIcon(180, path.join(OUT, "apple-touch-icon.png"));
  await squareIcon(152, path.join(OUT, "apple-touch-icon-152.png"));
  await squareIcon(167, path.join(OUT, "apple-touch-icon-167.png"));
  await squareIcon(192, path.join(OUT, "icon-192.png"));
  await squareIcon(512, path.join(OUT, "icon-512.png"));
  await maskableIcon(512, path.join(OUT, "icon-512-maskable.png"));

  // Root favicon + apple-touch convenience copies
  await faviconIco(path.join(ROOT, "public", "favicon.ico"));
  await squareIcon(180, path.join(ROOT, "public", "apple-touch-icon.png"));

  console.log("done");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
