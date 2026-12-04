// Builds public/ assets from local sources. Run with `npm run assets` when maps or photos change.
// - planet maps: raw 1024x512 files from the desktop live background -> WebP at 1024 and 512 wide
// - star catalogue + Saturn ring profile: copied as-is (binary)
// - photos: resized WebP at 800 and 2000 px wide; sharp drops all metadata (EXIF, GPS) unless asked to keep it
import { readFile, writeFile, mkdir, copyFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..');
const src = path.join(homedir(), '.local/share/sway-livebg');
const photoSrc = path.join(homedir(), 'Pictures/Photos/Export');
const out = path.join(root, 'public');

const maps = ['mercury', 'venus', 'earth_daymap', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto', 'ceres',
  'moon', 'io', 'europa', 'ganymede', 'callisto', 'charon', 'phobos', 'rhea', 'iapetus', 'triton'];
const grays = ['earth_clouds', 'earth_night'];

async function rawToWebp(file, channels, name) {
  const buf = await readFile(file);
  const w = Math.round(Math.sqrt((buf.length / channels) * 2)), h = w / 2;
  for (const width of [1024, 512]) {
    const img = sharp(buf, { raw: { width: w, height: h, channels } }).resize(width, width / 2);
    const dst = path.join(out, 'tex', `${name}-${width}.webp`);
    await (channels === 1 ? img.toColourspace('b-w') : img).webp({ quality: 86 }).toFile(dst);
  }
}

async function textures() {
  await mkdir(path.join(out, 'tex'), { recursive: true });
  for (const m of maps) await rawToWebp(path.join(src, 'tex', `${m}.rgb`), 3, m);
  for (const g of grays) await rawToWebp(path.join(src, 'tex', `${g}.gray`), 1, g);
  await mkdir(path.join(out, 'data'), { recursive: true });
  await copyFile(path.join(src, 'stars.dat'), path.join(out, 'data/stars.bin'));
  await copyFile(path.join(src, 'tex/saturn_ring.rgba'), path.join(out, 'data/saturn_ring.bin'));
}

async function photos() {
  const list = JSON.parse(await readFile(path.join(root, 'content/photos.json'), 'utf8'));
  await mkdir(path.join(out, 'photos'), { recursive: true });
  const meta = [];
  for (const [i, p] of list.entries()) {
    const id = String(i + 1).padStart(2, '0');
    const input = sharp(path.join(photoSrc, p.file)).rotate();   // apply EXIF orientation, then the metadata is dropped
    const { width, height } = await input.metadata().then(m => (m.orientation >= 5 ? { width: m.height, height: m.width } : m));
    const sizes = {};
    for (const w of [800, 2000]) {
      const dst = path.join(out, 'photos', `${id}-${w}.webp`);
      if (!existsSync(dst) || (await stat(dst)).mtimeMs < (await stat(path.join(photoSrc, p.file))).mtimeMs)
        await input.clone().resize({ width: Math.min(w, width) }).webp({ quality: w === 800 ? 78 : 84 }).toFile(dst);
      sizes[w] = `photos/${id}-${w}.webp`;
    }
    const { dominant } = await input.clone().resize(32).stats();
    meta.push({ id, alt: p.alt, w: width, h: height, small: sizes[800], large: sizes[2000],
      color: `rgb(${dominant.r},${dominant.g},${dominant.b})` });
  }
  await writeFile(path.join(root, 'content/photos.built.json'), JSON.stringify(meta, null, 1));
}

const what = process.argv[2];
if (!what || what === 'textures') await textures();
if (!what || what === 'photos') await photos();
console.log('assets done');
