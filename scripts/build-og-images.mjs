/**
 * Generate 1200x630 social preview cards for product pages.
 *
 * LinkedIn, Facebook, X and Bluesky read Open Graph / Twitter card tags;
 * a static site needs a real image at a stable URL for each slug.
 * Cards are written to public/og/<slug>.png and served from /og/<slug>.png.
 */
import { mkdir, readFile } from 'node:fs/promises';
import sharp from 'sharp';

const WIDTH = 1200;
const HEIGHT = 630;
const OUT_DIR = 'public/og';

const apps = JSON.parse(await readFile('src/data/apps.json', 'utf8'));
const products = JSON.parse(await readFile('src/data/products.json', 'utf8'));

const escapeXml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
}[char]));

function wrap(text, maxChars, maxLines) {
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';

  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length <= maxChars) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      line = word;
      if (lines.length === maxLines) break;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);

  let result = lines.slice(0, maxLines).join('\n');
  const consumed = lines.slice(0, maxLines).join(' ').split(/\s+/).length;
  if (consumed < words.length) {
    result = result.replace(/[.,;:!?]+$/, '') + '…';
  }
  return result;
}

function cardSvg({ eyebrow, name, tagline, meta, urlPath }) {
  const titleLines = wrap(name, 22, 2).split('\n');
  const taglineLines = wrap(tagline, 46, 3).split('\n');

  const title = titleLines.map((line, index) => `
    <text x="72" y="${230 + index * 72}" fill="#ffffff"
      font-family="Helvetica, Arial, sans-serif" font-size="64" font-weight="700"
      letter-spacing="-1.5">${escapeXml(line)}</text>`).join('');

  const body = taglineLines.map((line, index) => `
    <text x="72" y="${230 + titleLines.length * 72 + 44 + index * 40}" fill="#b9cfe5"
      font-family="Helvetica, Arial, sans-serif" font-size="27"
      font-weight="400">${escapeXml(line)}</text>`).join('');

  return `<svg width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}"
    xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#050d1a"/>
        <stop offset="0.55" stop-color="#0a1c33"/>
        <stop offset="1" stop-color="#0c2340"/>
      </linearGradient>
      <radialGradient id="glowBlue" cx="0.85" cy="0.12" r="0.6">
        <stop offset="0" stop-color="#0071bc" stop-opacity="0.45"/>
        <stop offset="1" stop-color="#0071bc" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="glowGreen" cx="0.08" cy="0.9" r="0.5">
        <stop offset="0" stop-color="#22c55e" stop-opacity="0.18"/>
        <stop offset="1" stop-color="#22c55e" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#60cdff"/>
        <stop offset="0.5" stop-color="#38bdf8"/>
        <stop offset="1" stop-color="#4ade80"/>
      </linearGradient>
      <linearGradient id="iconStage" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#eef7ff"/>
        <stop offset="1" stop-color="#f5fbf9"/>
      </linearGradient>
      <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse">
        <path d="M48 0H0V48" fill="none" stroke="#94cdff" stroke-opacity="0.07" stroke-width="1"/>
      </pattern>
    </defs>

    <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#bg)"/>
    <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#grid)"/>
    <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#glowBlue)"/>
    <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#glowGreen)"/>
    <rect x="0" y="0" width="${WIDTH}" height="6" fill="url(#accent)"/>

    <rect x="72" y="72" width="252" height="40" rx="20"
      fill="#38bdf8" fill-opacity="0.12" stroke="#7dd3fc" stroke-opacity="0.28"/>
    <circle cx="98" cy="92" r="5" fill="#34d399"/>
    <text x="116" y="98" fill="#bfe3ff" font-family="Helvetica, Arial, sans-serif"
      font-size="15" font-weight="700" letter-spacing="2">${escapeXml(eyebrow)}</text>

    ${title}
    ${body}

    <rect x="850" y="165" width="278" height="300" rx="36"
      fill="url(#iconStage)" stroke="#0d2340" stroke-opacity="0.08"/>

    <line x1="72" y1="545" x2="1128" y2="545" stroke="#7dd3fc" stroke-opacity="0.16"/>
    <text x="72" y="582" fill="#7dd3fc" font-family="Helvetica, Arial, sans-serif"
      font-size="18" font-weight="700">${escapeXml(meta)}</text>
    <text x="1128" y="582" text-anchor="end" fill="#b9cfe5"
      font-family="Helvetica, Arial, sans-serif" font-size="18">${escapeXml(urlPath)}</text>
  </svg>`;
}

async function prepareIcon(iconPath, size = 218) {
  return sharp(iconPath)
    .resize(size, size, { fit: 'inside', withoutEnlargement: true })
    .png()
    .toBuffer();
}

async function renderCard({ svg, icon, output }) {
  const base = sharp(Buffer.from(svg));
  const layers = [];
  if (icon) {
    const buffer = Buffer.isBuffer(icon) ? icon : await prepareIcon(icon);
    const meta = await sharp(buffer).metadata();
    layers.push({
      input: buffer,
      left: Math.round(850 + (278 - meta.width) / 2),
      top: Math.round(165 + (300 - meta.height) / 2),
    });
  }
  await base.composite(layers).png({ compressionLevel: 9 }).toFile(output);
}

await mkdir(OUT_DIR, { recursive: true });

for (const app of apps) {
  const meta = [app.platform, app.version ? `v${app.version}` : null, app.price].filter(Boolean).join('  ·  ');
  const svg = cardSvg({
    eyebrow: 'FEK.IO  |  MAC APP',
    name: app.name,
    tagline: app.tagline || app.description,
    meta,
    urlPath: `fek.io/apps/${app.slug}`,
  });
  const icon = app.icon.startsWith('/') ? `public${app.icon}` : app.icon;
  await renderCard({ svg, icon, output: `${OUT_DIR}/${app.slug}.png` });
}

for (const product of products) {
  const slug = product.name.toLocaleLowerCase();
  const svg = cardSvg({
    eyebrow: 'FEK.IO  |  iOS APP',
    name: product.name,
    tagline: product.description,
    meta: 'Free  ·  iOS App Store',
    urlPath: `fek.io/products/${slug}`,
  });
  const icon = product.icon.startsWith('/') ? `public${product.icon}` : product.icon;
  await renderCard({ svg, icon, output: `${OUT_DIR}/${slug}.png` });
}

await renderCard({
  svg: cardSvg({
    eyebrow: 'FEK.IO  |  APP CATALOG',
    name: 'Products',
    tagline: 'Mac apps and iOS apps built by David Fekke.',
    meta: 'Mac apps  ·  iOS apps',
    urlPath: 'fek.io/products',
  }),
  icon: 'public/fekio.logo.svg',
  output: `${OUT_DIR}/products.png`,
});

console.log(`Generated ${apps.length + products.length + 1} social cards in ${OUT_DIR}/`);
