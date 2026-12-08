// Assemble the Cycles proof renders outside the shipped asset bundle.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const tiles = process.argv[2];
const output = fileURLToPath(new URL('../../assets/fracture/', import.meta.url));
const track = JSON.parse(await readFile(new URL('../../public/assets/tracks/case1.json', import.meta.url)));
const paper = '#f5efe3', ink = '#382d25';
function sheet(width, height) {
  const images = [], labels = [];
  return {
    label(x, y, title, size, bold = false) {
      labels.push(`<text x="${x}" y="${y}" font-size="${size}" font-weight="${bold ? 700 : 400}">${title}</text>`);
    },
    tile(name, left, top) { images.push({ input: join(tiles, name + '.png'), left, top }); },
    async save(name) {
      const svg = `<svg width="${width}" height="${height}"><g font-family="sans-serif" fill="${ink}">${labels.join('')}</g></svg>`;
      await sharp({ create: { width, height, channels: 3, background: paper } })
        .composite([...images, { input: Buffer.from(svg), top: 0, left: 0 }]).webp({ quality: 90 }).toFile(join(output, name));
    },
  };
}

if (process.argv[3] === 'faces') {
  const faces = sheet(1180, 932);
  faces.label(20, 46, 'Case 1   /   Break faces at release', 31, true);
  faces.label(20, 98, 'Before', 23);
  faces.label(610, 98, 'After', 23);
  for (const [index, [kind, title]] of [['snap', 'Snapped timber   ·   mainBeam-01'], ['cut', 'Cut ridge   ·   roof-02']].entries()) {
    const top = 144 + index * 400;
    faces.label(20, top - 6, title, 18, true);
    faces.tile('before-' + kind, 20, top);
    faces.tile('after-' + kind, 610, top);
  }
  await faces.save('break-faces.webp');
  process.exit(0);
}

const house = sheet(2028, 750);
house.label(26, 52, 'Case 1   /   Pump house', 34, true);
house.label(26, 106, 'Before the east bolt plate gives way', 23);
house.label(1026, 106, 'After the recorded collapse', 23);
house.tile('intact', 18, 121);
house.tile('settled', 1018, 121);
await house.save('pump-house.webp');

const groups = track.breaks;
const members = sheet(2070, 106 + Math.ceil(groups.length / 2) * 243);
members.label(22, 40, 'Case 1   /   Fractured members and released fittings', 29, true);
for (const column of [0, 1]) {
  const x = 20 + column * 1030;
  for (const [i, label] of ['Intact', 'Fracture surfaces', 'Recorded landing'].entries()) members.label(x + i * 330, 86, label, 19);
}
for (const [i, group] of groups.entries()) {
  const x = 20 + Math.floor(i / Math.ceil(groups.length / 2)) * 1030;
  const y = 118 + i % Math.ceil(groups.length / 2) * 243;
  const n = group.pieces.length;
  members.label(x, y + 8, `${group.objectId}   ·   ${n} ${n === 1 ? 'piece' : 'pieces'}`, 16, true);
  members.tile(group.objectId + '-intact', x, y + 19);
  if (n > 1) members.tile(group.objectId + '-faces', x + 330, y + 19);
  else members.label(x + 405, y + 124, 'Released whole', 16);
  members.tile(group.objectId + '-settled', x + 660, y + 19);
}
await members.save('members.webp');

const spins = JSON.parse(await readFile(join(tiles, 'spin.json')));
const height = spin => 56 + Math.ceil(spin.frames.length / 5) * 226;
const strip = sheet(5 * 330, spins.reduce((total, spin) => total + height(spin), 0));
let y = 0;
for (const [index, spin] of spins.entries()) {
  strip.label(18, y + 34, `${spin.label}   ·   ${spin.id}   ·   Peak at frame ${spin.peak}`, 22, true);
  for (const [i, frame] of spin.frames.entries()) {
    const left = i % 5 * 330, top = y + 56 + Math.floor(i / 5) * 226;
    strip.tile(`spin-${index}-${frame}`, left, top);
    strip.label(left + 12, top + 218, String(frame), 16, frame === spin.peak);
  }
  y += height(spin);
}
await strip.save('case1-spin.webp');
