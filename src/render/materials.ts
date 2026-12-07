import {
  MeshLambertNodeMaterial, MeshStandardNodeMaterial, PhongLightingModel, type Node,
} from 'three/webgpu';
import {
  diffuseColor, float, materialColor, mx_cell_noise_float, mx_noise_float, normalView, normalViewGeometry,
  normalWorldGeometry, positionView, positionWorld, vec2, vec3,
} from 'three/tsl';
import type { LookService, MaterialKind } from '../core/system';

const palette = {
  clay: '#b97a5b', wood: '#79543c', metal: '#85918f', salt: '#e5dfcf', cloth: '#818c79',
} satisfies Record<MaterialKind, string>;

// Three supplies view-space vec3s here, including shadow attenuation in lightColor.
class WrappedDiffuse extends PhongLightingModel {
  override direct({ lightDirection, lightColor, reflectedLight }: Parameters<PhongLightingModel['direct']>[0] & {
    lightDirection: Node<'vec3'>;
    lightColor: Node<'vec3'>;
    reflectedLight: { directDiffuse: Node<'vec3'> };
  }) {
    const wrapped = normalView.dot(lightDirection).add(0.32).div(1.32).saturate();
    reflectedLight.directDiffuse.addAssign(lightColor.mul(wrapped).mul(diffuseColor.rgb).div(Math.PI));
  }
}

class ClayMaterial extends MeshLambertNodeMaterial {
  override setupLightingModel() { return new WrappedDiffuse(false); }
}

// Surface gradient of a height in metres, in the same view space as the lighting.
function relief(height: Node<'float'>) {
  const dx = positionView.dFdx();
  const dy = positionView.dFdy();
  const n = normalViewGeometry;
  const across = dy.cross(n);
  const along = n.cross(dx);
  const determinant = dx.dot(across);
  const slope = across.mul(height.dFdx()).add(along.mul(height.dFdy()));
  return n.mul(determinant.abs().max(1e-10)).sub(slope.mul(determinant.sign())).normalize();
}

function thumbprint(p: Node<'vec2'>) {
  const patch = p.mul(1.05).add(p.yx.mul(2).sin().mul(0.105));
  const seed = mx_cell_noise_float(patch.floor());
  const center = patch.fract().sub(0.5);
  const angle = seed.mul(2.8).sub(1.4);
  const x = center.x.mul(angle.cos()).sub(center.y.mul(angle.sin())).add(seed.sub(0.5).mul(0.16));
  const y = center.y.mul(angle.cos()).add(center.x.mul(angle.sin()));
  const oval = vec2(x.mul(1.38), y.add(x.mul(x).mul(0.85)).add(0.24)).length();
  const phase = oval.mul(65).add(mx_noise_float(p.mul(4), 1.3));
  const pressure = vec2(x, y.mul(1.45)).length().smoothstep(0.1, 0.42).oneMinus();
  return phase.sin().mul(pressure).mul(seed.mul(0.65).add(0.35));
}

function claySurface() {
  const p = positionWorld.add(vec3(0.317, 0.521, 0.178));
  const n = normalWorldGeometry.abs().pow(4);
  const weights = n.div(n.x.add(n.y).add(n.z));
  const prints = vec3(thumbprint(p.yz), thumbprint(p.zx), thumbprint(p.xy)).dot(weights);
  const drag = mx_noise_float(p.mul(vec3(1.6, 7, 3.7))).abs().smoothstep(0.025, 0.15).oneMinus();
  const kneading = mx_noise_float(p.mul(2.7));
  return {
    tint: float(1).add(kneading.mul(0.14)).add(prints.mul(0.091)).sub(drag.mul(0.045)),
    height: kneading.mul(0.019).add(prints.mul(0.0038)).sub(drag.mul(0.0024)),
  };
}

function saltSurface() {
  const p = positionWorld.xz.mul(2.25);
  const warped = p.add(vec2(mx_noise_float(p.mul(0.9)), mx_noise_float(p.mul(0.9).add(19))).mul(0.13));
  // Two staggered rectangular lattices contain every hexagon centre.
  const pitch = vec2(1, Math.sqrt(3));
  const grid = warped.div(pitch);
  const a = grid.add(0.5).fract().sub(0.5).mul(pitch);
  const b = grid.fract().sub(0.5).mul(pitch);
  const cell = a.dot(a).lessThan(b.dot(b)).select(a, b).abs();
  const edge = cell.x.max(cell.dot(vec2(0.5, Math.sqrt(3) / 2)));
  const top = normalWorldGeometry.y.saturate();
  const crack = edge.smoothstep(0.483, 0.504).mul(top);
  const rim = edge.smoothstep(0.39, 0.485).mul(top);
  const crystal = mx_noise_float(positionWorld.mul(72));
  const silt = mx_noise_float(positionWorld.mul(3.5));
  return {
    tint: float(0.95).add(silt.mul(0.12)).add(crystal.mul(0.065)).add(rim.mul(0.16)).sub(crack.mul(0.42)),
    height: rim.mul(0.009).sub(crack.mul(0.012)).add(crystal.mul(0.0009)),
  };
}

function woodSurface() {
  const p = positionWorld;
  const warp = mx_noise_float(p.mul(vec3(0.6, 3, 1.8)));
  const rings = vec2(p.z.add(warp.mul(0.085)), p.y.add(0.55).mul(1.8)).length().mul(96);
  const grain = rings.sin().mul(0.5).add(0.5).pow(3);
  const fibers = mx_noise_float(p.mul(vec3(2, 66, 52)));
  const wear = mx_noise_float(p.mul(vec3(2, 8, 7))).smoothstep(0.08, 0.55);
  return {
    tint: float(1.04).sub(grain.mul(0.28)).add(fibers.mul(0.14)).add(wear.mul(0.31)),
    height: fibers.mul(0.0015).sub(grain.mul(0.0018)),
  };
}

export function makeMaterial(kind: MaterialKind, opts: Parameters<LookService['material']>[1] = {}) {
  const color = opts.color ?? palette[kind];
  if (kind === 'clay') {
    const material = new ClayMaterial({ color });
    if (opts.inner) material.color.multiplyScalar(0.52);
    const surface = claySurface();
    material.colorNode = materialColor.mul(surface.tint);
    material.normalNode = relief(surface.height);
    return material;
  }

  const material = new MeshStandardNodeMaterial({ color, roughness: 0.94 });
  if (kind === 'salt' || kind === 'wood') {
    const surface = kind === 'salt' ? saltSurface() : woodSurface();
    material.colorNode = materialColor.mul(surface.tint);
    material.normalNode = relief(surface.height);
  } else if (kind === 'metal') {
    const patina = mx_noise_float(positionWorld.mul(7));
    material.metalness = 0.62;
    material.roughnessNode = patina.mul(0.18).add(0.57);
    material.colorNode = materialColor.mul(patina.mul(0.16).add(0.97));
  } else {
    const yarn = positionWorld.mul(110).sin();
    const weave = yarn.dot(normalWorldGeometry.abs().oneMinus()).mul(0.5);
    material.colorNode = materialColor.mul(weave.mul(0.09).add(0.96));
    material.normalNode = relief(weave.mul(0.0012));
  }
  return material;
}
