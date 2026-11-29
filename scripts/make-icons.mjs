// Renders public/favicon.svg into the PNG icons iOS and the PWA manifest need.
import sharp from 'sharp';
import { readFile } from 'node:fs/promises';

const svg = await readFile(new URL('../public/favicon.svg', import.meta.url));
const out = (name) => new URL(`../public/${name}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

const targets = [
  ['apple-touch-icon.png', 180],
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['icon-512-maskable.png', 512],
];

for (const [name, size] of targets) {
  await sharp(svg, { density: 300 }).resize(size, size).png().toFile(out(name));
  console.log('wrote', name);
}
