import { readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const [moonPath, marsPath] = process.argv.slice(2);
if (!moonPath || !marsPath) throw new Error('Usage: node scripts/generate-space-terrain.mjs <ldem_16_uint.tif> <megt90n000eb.img>');

const pixelsPerDegree = 16;
const columns = 360 * pixelsPerDegree;
const rows = 180 * pixelsPerDegree;

function lunarHeights(path) {
  const file = readFileSync(path);
  // NASA SVS ldem_16_uint.tif stores one little-endian, uncompressed strip per row.
  if (file.toString('ascii', 0, 2) !== 'II' || file.readUInt16LE(2) !== 42) {
    throw new Error('Expected the NASA SVS unsigned 16-bit TIFF');
  }
  const directory = file.readUInt32LE(4);
  const entries = new Map();
  for (let index = 0; index < file.readUInt16LE(directory); index++) {
    const offset = directory + 2 + index * 12;
    entries.set(file.readUInt16LE(offset), offset + 8);
  }
  const value = (tag) => file.readUInt16LE(entries.get(tag));
  if (value(256) !== columns || value(257) !== rows || value(258) !== 16 || value(259) !== 1 || value(278) !== 1) {
    throw new Error('Unexpected lunar map dimensions or encoding');
  }
  const stripOffsets = file.readUInt32LE(entries.get(273));
  return (x, y) => (file.readUInt16LE(file.readUInt32LE(stripOffsets + y * 4) + x * 2) - 20000) / 2;
}

function martianHeights(path) {
  const file = readFileSync(path);
  if (file.length !== columns * rows * 2) throw new Error('Expected the 16 pixels/degree MOLA topography image');
  return (x, y) => file.readInt16BE((y * columns + x) * 2);
}

function crop(readHeight, { name, prime, west, east, south, north }) {
  const width = Math.round((east - west) * pixelsPerDegree);
  const height = Math.round((north - south) * pixelsPerDegree);
  const left = Math.round((west - prime) * pixelsPerDegree);
  const top = Math.round((90 - north) * pixelsPerDegree);
  const target = Buffer.alloc(width * height * 2);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const meters = readHeight(left + x, top + y);
      if (meters < -12000 || meters > 25000) throw new Error(`${name}: unexpected elevation ${meters} m`);
      target.writeInt16LE(Math.round(meters), (y * width + x) * 2);
    }
  }
  writeFileSync(new URL(`../public/space/${name}-terrain-v1.bin`, import.meta.url), target);
}

function writeMarsRelief(readHeight) {
  const width = 1024, height = 512;
  const scanlines = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) {
    const offset = y * (width + 1);
    scanlines[offset] = 1; // PNG Sub filter for an 8-bit grayscale row.
    let previous = 0;
    for (let x = 0; x < width; x++) {
      let sum = 0, count = 0;
      for (let row = Math.floor(y * rows / height); row < Math.floor((y + 1) * rows / height); row++) {
        for (let column = Math.floor(x * columns / width); column < Math.floor((x + 1) * columns / width); column++) {
          sum += readHeight((column + columns / 2) % columns, row);
          count++;
        }
      }
      const intensity = Math.round(255 * Math.max(0, Math.min(1, (sum / count + 10000) / 32000)));
      scanlines[offset + x + 1] = (intensity - previous) & 255;
      previous = intensity;
    }
  }

  const chunk = (type, data) => {
    const payload = Buffer.concat([Buffer.from(type), data]);
    const length = Buffer.alloc(4), crc = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    crc.writeUInt32BE(crc32(payload));
    return Buffer.concat([length, payload, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header),
    chunk('IDAT', deflateSync(scanlines, { level: 9 })), chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync(new URL('../public/space/mars-height-v1.png', import.meta.url), png);
}

crop(lunarHeights(moonPath), { name: 'tycho', prime: -180, west: -14, east: -8.625, south: -45.5, north: -41.25 });
const mars = martianHeights(marsPath);
crop(mars, { name: 'olympus', prime: 0, west: 219.125, east: 233.375, south: 12.75, north: 24.75 });
writeMarsRelief(mars);
