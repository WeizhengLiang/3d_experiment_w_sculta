import {
  BufferAttribute, BufferGeometry, Group, InstancedBufferAttribute, Points, PointsNodeMaterial,
  Sprite, SpriteNodeMaterial, Vector3, type Node, type WebGPURenderer,
} from 'three/webgpu';
import {
  Fn, attribute, attributeArray, cameraViewMatrix, color, float, hash, instanceIndex, instancedBufferAttribute,
  storage, uniform, uv, varying, vec2, vec4,
} from 'three/tsl';
import type { Tier } from '../core/tier';
import type { StormWind } from '../world/wind';

export const particleCounts = { 'webgpu-high': 1_000_000, 'webgpu-low': 200_000, webgl2: 50_000 } satisfies Record<Tier, number>;
const streakCount = 2048;
const dustCloudCount = 96;
const span = 22;

function seedGrains(count: number, wind: StormWind) {
  const data = new Float32Array(count * 4);
  let seed = 17;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  }
  for (let i = 0; i < data.length; i += 4) {
    const x = (random() - 0.5) * span;
    const height = random();
    const z = (random() - 0.5) * span;
    data[i] = x;
    data[i + 1] = (i < dustCloudCount * 4 ? 0.65 : 0.03) + height * height * 5;
    data[i + 2] = z;
    data[i + 3] = wind.laneGain(x, z);
  }
  return data;
}

export function createParticles(tier: Tier, wind: StormWind) {
  const count = particleCounts[tier];
  const seeds = seedGrains(count, wind);
  const direction = uniform(new Vector3().fromArray(wind.direction));
  const travel = uniform(0);
  const density = uniform(0);
  const geometry = new BufferGeometry();
  geometry.setDrawRange(streakCount, count - streakCount);
  const fine = new PointsNodeMaterial({ transparent: true, depthWrite: false, sizeAttenuation: false, size: 1 });
  fine.colorNode = color(0xf9e8c6);
  fine.opacityNode = density.mul(0.44 * Math.sqrt(50_000 / count));
  const streak = new SpriteNodeMaterial({ transparent: true, depthWrite: false });
  const flakes = new Points(geometry, fine);
  const wisps = new Sprite(streak);
  wisps.count = streakCount;
  wisps.renderOrder = 1;
  wisps.frustumCulled = flakes.frustumCulled = false;
  const grains = new Group();
  grains.name = 'Windblown salt and dust';
  grains.add(flakes, wisps);

  // seed.w is sample()'s gust multiplier. It stays constant along the wind
  // direction, so integrating the shared speed once advects every grain exactly.
  function advect(seed: Node<'vec4'>) {
    const along = seed.xyz.dot(direction);
    const wrapped = along.add(travel.mul(seed.w)).add(span / 2).mod(span).sub(span / 2);
    return seed.xyz.add(direction.mul(wrapped.sub(along)));
  }

  function gpuField() {
    const origins = attributeArray(seeds, 'vec4').toReadOnly();
    const positions = attributeArray(count, 'vec4');
    const kernel = Fn(() => {
      positions.element(instanceIndex).assign(vec4(advect(origins.element(instanceIndex)), 1));
    })().compute(count);
    origins.value.name = 'Storm origins and gust lanes';
    positions.value.name = 'Storm positions';
    geometry.setAttribute('position', positions.value);
    fine.positionNode = attribute('position', 'vec4').xyz;
    streak.positionNode = storage(positions.value, 'vec4', count).toReadOnly().element(instanceIndex).xyz;
    return {
      step(renderer: WebGPURenderer) { renderer.compute(kernel); },
      dispose() { kernel.dispose(); origins.value.dispose(); positions.value.dispose(); },
    };
  }

  function webGLField() {
    geometry.setAttribute('position', new BufferAttribute(seeds, 4));
    fine.positionNode = advect(attribute('position', 'vec4'));
    const origins = new InstancedBufferAttribute(seeds.subarray(0, streakCount * 4), 4);
    streak.positionNode = advect(instancedBufferAttribute(origins, 'vec4'));
    return { step() {}, dispose() { origins.dispose(); } };
  }
  const field = tier === 'webgl2' ? webGLField() : gpuField();

  const variety = varying(hash(instanceIndex));
  const haze = varying(instanceIndex.toFloat()).lessThan(dustCloudCount);
  const width = float(0.05).add(variety.mul(0.12));
  streak.scaleNode = haze.select(vec2(3.5, 0.9), vec2(width, width.mul(0.14)));
  const viewWind = cameraViewMatrix.mul(vec4(direction, 0));
  streak.rotationNode = viewWind.y.atan(viewWind.x);
  streak.colorNode = haze.select(color(0xad7850), variety.greaterThan(0.45).select(color(0xffefd0), color(0x8d6041)));
  const falloff = uv().sub(0.5).length().mul(2).oneMinus().max(0);
  streak.opacityNode = density.mul(falloff.mul(falloff)).mul(haze.select(0.64, 1));

  let lastTravel = -1;
  return {
    grains,
    update(renderer: WebGPURenderer) {
      travel.value = wind.travel;
      density.value = Math.min(1, wind.intensity);
      if (lastTravel !== wind.travel) field.step(renderer);
      lastTravel = wind.travel;
    },
    dispose() {
      grains.removeFromParent();
      field.dispose();
      geometry.dispose();
      fine.dispose();
      streak.dispose();
    },
  };
}
