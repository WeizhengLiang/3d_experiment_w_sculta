import {
  MeshLambertNodeMaterial, MeshStandardNodeMaterial, PhongLightingModel, type Node,
} from 'three/webgpu';
import {
  diffuseColor, float, materialColor, mx_noise_float, normalView, normalViewGeometry,
  normalWorldGeometry, positionView, positionWorld, texture, vec2, vec3,
} from 'three/tsl';
import type { LookService, MaterialKind } from '../core/system';
import { clayRelief, clayTileM, reliefResolution, saltRelief, saltTileM } from './surface-patterns';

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
function relief(height: Node<'float'>, gradient: Node<'vec3'> = vec3(0)) {
  const dx = positionView.dFdx();
  const dy = positionView.dFdy();
  const n = normalViewGeometry;
  const across = dy.cross(n);
  const along = n.cross(dx);
  const determinant = dx.dot(across);
  const du = height.dFdx().add(gradient.dot(positionWorld.dFdx()));
  const dv = height.dFdy().add(gradient.dot(positionWorld.dFdy()));
  const slope = across.mul(du).add(along.mul(dv));
  return n.mul(determinant.abs().max(1e-10)).sub(slope.mul(determinant.sign())).normalize();
}

function claySurface() {
  const p = positionWorld.add(vec3(0.317, 0.521, 0.178));
  const n = normalWorldGeometry.abs().pow(4);
  const weights = n.div(n.x.add(n.y).add(n.z));
  const uv = p.div(clayTileM);
  const marks = texture(clayRelief());
  const x = marks.sample(uv.yz).rgb.sub(128 / 255).mul(weights.x);
  const y = marks.sample(uv.zx).rgb.sub(128 / 255).mul(weights.y);
  const z = marks.sample(uv.xy).rgb.sub(128 / 255).mul(weights.z);
  const prints = x.r.add(y.r).add(z.r).mul(2);
  const gradient = vec3(y.b.add(z.g), x.g.add(z.b), x.b.add(y.g))
    .mul(0.0038 * reliefResolution / clayTileM);
  const kneading = mx_noise_float(p.mul(3.6));
  return {
    tint: float(1).add(kneading.mul(0.10)).add(prints.mul(0.35)),
    normal: relief(kneading.mul(0.009), gradient),
  };
}

function saltSurface() {
  const p = positionWorld.xz;
  const silt = mx_noise_float(p.mul(3.5));
  const crystal = mx_noise_float(positionWorld.mul(65));
  const uv = p.add(vec2(silt, mx_noise_float(p.mul(6).add(19))).mul(0.027)).div(saltTileM);
  const crust = texture(saltRelief(), uv);
  const top = normalWorldGeometry.y.saturate();
  const rim = crust.r.mul(top);
  const slope = crust.gb.sub(128 / 255).mul(top).mul(crystal.mul(0.005).add(0.016))
    .mul(reliefResolution / saltTileM);
  return {
    tint: float(0.93).add(silt.mul(0.12)).add(crystal.mul(0.05)).add(rim.mul(0.36)),
    normal: relief(crystal.mul(0.0007), vec3(slope.x, 0, slope.y)),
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
    normal: relief(fibers.mul(0.0015).sub(grain.mul(0.0018))),
  };
}

export function makeMaterial(kind: MaterialKind, opts: Parameters<LookService['material']>[1] = {}) {
  const color = opts.color ?? palette[kind];
  if (kind === 'clay') {
    const material = new ClayMaterial({ color });
    if (opts.inner === true) material.color.multiplyScalar(0.52);
    const surface = claySurface();
    material.colorNode = materialColor.mul(surface.tint);
    material.normalNode = surface.normal;
    return material;
  }

  const material = new MeshStandardNodeMaterial({ color, roughness: 0.94 });
  if (kind === 'salt' || kind === 'wood') {
    const surface = kind === 'salt' ? saltSurface() : woodSurface();
    material.colorNode = materialColor.mul(surface.tint);
    material.normalNode = surface.normal;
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
