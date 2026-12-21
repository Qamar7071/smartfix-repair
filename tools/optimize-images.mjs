// Converts source photos to responsive WebP + JPEG fallbacks in public/img.
// Usage: node tools/optimize-images.mjs <srcDir> <map.json>
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
const [src, mapFile] = process.argv.slice(2);
const map = JSON.parse(fs.readFileSync(mapFile, 'utf8'));
const out = path.resolve('public/img');
fs.mkdirSync(out, { recursive: true });
const credits = [];
for (const [name, { md5, url }] of Object.entries(map)) {
  const input = path.join(src, `${md5}.jpg`);
  for (const w of [800, 1600, 2400]) {
    const img = sharp(input).rotate().resize({ width: w, withoutEnlargement: true });
    await img.clone().webp({ quality: w > 1600 ? 70 : 76 }).toFile(path.join(out, `${name}-${w}.webp`));
    if (w === 1600) await img.clone().jpeg({ quality: 78, mozjpeg: true }).toFile(path.join(out, `${name}.jpg`));
  }
  const meta = await sharp(input).rotate().metadata();
  credits.push({ name, ratio: +(meta.width / meta.height).toFixed(4), source: url.replace(/images\.pexels\.com\/photos\/(\d+)\/.*/, 'www.pexels.com/photo/$1/') });
}
fs.writeFileSync(path.join(out, 'credits.json'), JSON.stringify(credits, null, 1));
console.log('done', credits.length);
