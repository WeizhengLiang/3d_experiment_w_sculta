import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping, Vector2 } from 'three/webgpu';

export const clayTileM = 0.84;
export const saltTileM = 2.65;
export const reliefResolution = 512;

function randomSource(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

interface Impression {
  kind: 'thumb' | 'tool';
  x: number;
  y: number;
  rx: number;
  ry: number;
  angle: number;
  pressure: number;
  curl: number;
}

export function clayImpressions() {
  const random = randomSource(391);
  const marks: Impression[] = [];
  // Jitter centres within a stratum. Leave occasional gaps in the worked clay.
  for (let row = 0; row < 14; row++) {
    for (let col = 0; col < 14; col++) {
      if (random() < 0.22) continue;
      const tool = random() < 0.28;
      const rx = 0.012 + 0.0125 * random();
      marks.push({
        kind: tool ? 'tool' : 'thumb',
        x: (col + random()) * clayTileM / 14, y: (row + random()) * clayTileM / 14,
        rx, ry: rx * (tool ? 0.16 : 0.62 + random() * 0.24),
        angle: random() * 2 * Math.PI, pressure: 0.35 + random() * 0.65,
        curl: random() * 1.1 - 0.55,
      });
    }
  }
  return marks;
}

function wrapPixel(x: number) {
  return (x + reliefResolution) % reliefResolution;
}

function clayHeight() {
  const pixels = new Uint8Array(reliefResolution * reliefResolution).fill(128);
  const texels = reliefResolution / clayTileM;
  for (const mark of clayImpressions()) {
    const cx = mark.x * texels, cy = mark.y * texels, radius = mark.rx * texels;
    const cos = Math.cos(mark.angle), sin = Math.sin(mark.angle);
    for (let y = Math.floor(cy - radius); y <= cy + radius; y++) {
      for (let x = Math.floor(cx - radius); x <= cx + radius; x++) {
        const dx = (x + 0.5 - cx) / texels, dy = (y + 0.5 - cy) / texels;
        const u = (dx * cos + dy * sin) / mark.rx, v = (dy * cos - dx * sin) / mark.ry;
        const pressure = 1 - u * u - v * v;
        if (pressure <= 0) continue;
        // Incomplete curved ridges under the pad, or a shallow scrape with a rolled lip.
        const arc = Math.hypot(u * (1.1 + mark.curl), v + 0.75 + mark.curl)
          + 0.07 * Math.sin(3 * u + mark.curl * 4);
        const profile = mark.kind === 'thumb' ? 0.69 * Math.cos(arc * (16 + mark.curl * 7)) - 0.31
          : 1.8 * Math.abs(v) - 0.95;
        const i = wrapPixel(y) * reliefResolution + wrapPixel(x);
        pixels[i] = Math.max(0, Math.min(255, pixels[i] + 125 * mark.pressure * pressure * profile));
      }
    }
  }
  return pixels;
}

// Clip a convex polygon at the perpendicular bisector between the origin and neighbour.
function closerToOrigin(polygon: Vector2[], neighbour: Vector2) {
  const half = neighbour.lengthSq() / 2;
  const clipped: Vector2[] = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length];
    const da = a.dot(neighbour) - half, db = b.dot(neighbour) - half;
    if (da <= 0) clipped.push(a);
    if ((da < 0) !== (db < 0)) clipped.push(a.clone().lerp(b, da / (da - db)));
  }
  return clipped;
}

export function saltPlates() {
  const random = randomSource(2425);
  const sites = Array.from({ length: 36 }, (_, i) => {
    const row = Math.floor(i / 6);
    return new Vector2((i % 6 + (row % 2) / 2 + (random() - 0.5) * 0.95) / 6,
      (row + (random() - 0.5) * 0.95) / 6);
  });
  return sites.map(site => {
    let polygon = [new Vector2(-0.5, -0.5), new Vector2(0.5, -0.5), new Vector2(0.5, 0.5), new Vector2(-0.5, 0.5)];
    for (const other of sites) {
      if (other === site) continue;
      const d = other.clone().sub(site);
      d.set(d.x - Math.round(d.x), d.y - Math.round(d.y));
      polygon = closerToOrigin(polygon, d);
    }
    return polygon.map(vertex => vertex.add(site));
  });
}

function saltHeight() {
  const pixels = new Uint8Array(reliefResolution * reliefResolution);
  const radius = 0.027 * reliefResolution / saltTileM;
  for (const plate of saltPlates()) {
    for (let i = 0; i < plate.length; i++) {
      const a = plate[i].clone().multiplyScalar(reliefResolution);
      const b = plate[(i + 1) % plate.length].clone().multiplyScalar(reliefResolution);
      const dx = b.x - a.x, dy = b.y - a.y, lengthSq = dx * dx + dy * dy;
      for (let y = Math.floor(Math.min(a.y, b.y) - radius); y <= Math.max(a.y, b.y) + radius; y++) {
        for (let x = Math.floor(Math.min(a.x, b.x) - radius); x <= Math.max(a.x, b.x) + radius; x++) {
          const ox = x + 0.5 - a.x, oy = y + 0.5 - a.y;
          const t = Math.min(1, Math.max(0, (ox * dx + oy * dy) / lengthSq));
          const ridge = Math.max(0, 1 - Math.hypot(ox - t * dx, oy - t * dy) / radius);
          const index = wrapPixel(y) * reliefResolution + wrapPixel(x);
          pixels[index] = Math.max(pixels[index], Math.round(255 * ridge * ridge * (3 - 2 * ridge)));
        }
      }
    }
  }
  return pixels;
}

// Store central differences alongside height so mip filtering also averages the
// slopes. Screen-space differences alone make narrow ridges shade in 2×2 blocks.
function reliefTexture(height: Uint8Array) {
  const rgba = new Uint8ClampedArray(height.length * 4);
  for (let y = 0; y < reliefResolution; y++) {
    for (let x = 0; x < reliefResolution; x++) {
      const i = y * reliefResolution + x;
      rgba[4 * i] = height[i];
      const left = height[y * reliefResolution + wrapPixel(x - 1)];
      const right = height[y * reliefResolution + wrapPixel(x + 1)];
      const down = height[wrapPixel(y - 1) * reliefResolution + x];
      const up = height[wrapPixel(y + 1) * reliefResolution + x];
      rgba[4 * i + 1] = 128 + (right - left) / 2;
      rgba[4 * i + 2] = 128 + (up - down) / 2;
      rgba[4 * i + 3] = 255;
    }
  }
  const map = new DataTexture(new Uint8Array(rgba.buffer), reliefResolution, reliefResolution, RGBAFormat);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

// Share the generated, mip-filtered fields across every material and tint.
let clay: DataTexture | undefined;
let salt: DataTexture | undefined;
export const clayRelief = () => clay ??= reliefTexture(clayHeight());
export const saltRelief = () => salt ??= reliefTexture(saltHeight());
