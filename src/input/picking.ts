import { Box3, BoxHelper, Color, Frustum, Matrix4, Mesh, Raycaster, Vector2, Vector3, type Material, type Object3D, type PerspectiveCamera, type Scene } from 'three/webgpu';
import type { GameContext, PickingService } from '../core/system';
import { objectNames } from '../scene/manifest';
import { rigFor } from '../scene/camera-rig';
import { nextClickable, objectCenter, screenOrder } from './keyboard-order';

function highlight(root: Object3D) {
  const copies = new Map<Material, Material>();
  function brighten(material: Material) {
    const existing = copies.get(material);
    if (existing) return existing;
    const copy = material.clone();
    if ('emissive' in copy && copy.emissive instanceof Color) copy.emissive.add(new Color(0xb88041));
    else if ('color' in copy && copy.color instanceof Color) copy.color.lerp(new Color(0xffda86), 0.45);
    copies.set(material, copy);
    return copy;
  }
  const originals = new Map<Mesh, Material | Material[]>();
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    originals.set(node, node.material);
    node.material = Array.isArray(node.material) ? node.material.map(brighten) : brighten(node.material);
  });
  return () => {
    for (const [mesh, material] of originals) mesh.material = material;
    for (const copy of copies.values()) copy.dispose();
  };
}

function visibleInScene(object: Object3D | null, scene: Scene) {
  while (object?.visible) {
    if (object === scene) return true;
    object = object.parent;
  }
  return false;
}

const primitiveBounds = new Box3();
function drawnBounds(root: Object3D, scene: Scene, camera: PerspectiveCamera, frustum: Frustum, out: Box3) {
  out.makeEmpty();
  if (!visibleInScene(root, scene)) return;
  root.updateWorldMatrix(true, true);
  root.traverseVisible(node => {
    if (!(node instanceof Mesh) || !node.layers.test(camera.layers)) return;
    const material = node.material;
    if (!(Array.isArray(material) ? material.some(m => m.visible) : material.visible)) return;
    const geometry = node.geometry;
    if (geometry.drawRange.count === 0) return;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    primitiveBounds.copy(geometry.boundingBox).applyMatrix4(node.matrixWorld);
    if (frustum.intersectsBox(primitiveBounds)) out.union(primitiveBounds);
  });
}

// At the pump house the plate and bolt centres are only 4 CSS pixels apart.
// A 36px radius leaves room around the direct hits to reach either fragment.
const TARGET_RADIUS_PX = 36;
interface Target {
  kind: 'model' | 'piece';
  id: string;
  name: string;
  object: Object3D;
  bounds: Box3;
}

export class Picking implements PickingService {
  private readonly ray = new Raycaster();
  private readonly targets = new Map<string, Target>();
  private readonly byObject = new Map<Object3D, Target>();
  private roots: Object3D[] = [];
  private hovered: Target | null = null;
  private announced: Target | null = null;
  private tabEnabled?: boolean;
  private restore?: () => void;
  private outline?: BoxHelper;
  private needsPick = true;
  private readonly frustum = new Frustum();
  private readonly projectionView = new Matrix4();
  private readonly bounds = new Box3();
  private readonly center = new Vector3();
  private readonly lastPoint = new Vector2();
  private readonly lastView = new Matrix4();
  private readonly lastProjection = new Matrix4();

  constructor(
    private readonly ctx: GameContext,
    private readonly announce?: (name: string) => void,
    private readonly setTabStop?: (enabled: boolean) => void,
  ) {}

  setClickable(ids?: string[]) {
    this.hover(null);
    this.speak(null);
    this.needsPick = true;
    this.targets.clear();
    this.byObject.clear();
    this.roots = [];
    if (ids?.length !== 0) {
      const diorama = this.ctx.services.get('diorama');
      const enabled = ids && new Set(ids);
      const register = (id: string, nameId: string, kind: Target['kind']) => {
        const object = diorama.object(id);
        if (!object || (enabled && !enabled.has(id))) return;
        const target = { id, kind, name: objectNames[nameId], object, bounds: new Box3() };
        this.targets.set(id, target);
        this.byObject.set(object, target);
      };
      for (const model of diorama.current()?.models ?? []) {
        const root = diorama.object(model.id);
        if (root) this.roots.push(root);
        if ((enabled || model.clickable) && model.nameId) register(model.id, model.nameId, 'model');
        for (const [id, nameId] of Object.entries(model.breakable?.clickablePieces ?? {})) register(id, nameId, 'piece');
      }
    }
    this.refresh();
  }

  private speak(target: Target | null) {
    this.announced = target;
    this.announce?.(target?.name ?? '');
  }

  private refresh() {
    const { camera, scene } = this.ctx;
    let enabled = false;
    if (this.targets.size) {
      camera.updateWorldMatrix(true, false);
      this.projectionView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.frustum.setFromProjectionMatrix(this.projectionView, camera.coordinateSystem, camera.reversedDepth);
    }
    for (const target of this.targets.values()) {
      drawnBounds(target.object, scene, camera, this.frustum, this.bounds);
      if (!target.bounds.equals(this.bounds)) {
        this.needsPick = true;
        target.bounds.copy(this.bounds);
      }
      if (!this.bounds.isEmpty()) enabled = true;
    }
    if (this.hovered?.bounds.isEmpty()) this.hover(null);
    if (this.announced?.bounds.isEmpty()) this.speak(this.hovered);
    if (enabled !== this.tabEnabled) {
      this.tabEnabled = enabled;
      this.setTabStop?.(enabled);
    }
  }

  focus(id: string | null) {
    this.refresh();
    const rig = rigFor(this.ctx.camera);
    const target = id === null ? null : this.targets.get(id);
    if (id === null) rig.focus(null);
    else {
      const object = this.ctx.services.get('diorama').object(id);
      if (!object || !visibleInScene(object, this.ctx.scene) || target?.bounds.isEmpty()) return;
      rig.focus(objectCenter(object, this.center));
    }
    this.speak(target ?? this.hovered);
  }

  private nearby(ndc: Vector2, hitDistance: number) {
    const { camera, renderer } = this.ctx;
    const { clientWidth, clientHeight } = renderer.domElement;
    let nearest: Target | null = null;
    let distance = TARGET_RADIUS_PX ** 2;
    for (const target of this.targets.values()) {
      if (target.bounds.isEmpty()) continue;
      const projected = target.bounds.getCenter(this.center).project(camera);
      const dx = (ndc.x - projected.x) * clientWidth / 2;
      const dy = (ndc.y - projected.y) * clientHeight / 2;
      const squared = dx * dx + dy * dy;
      if (squared >= distance) continue;
      // Fragments can be nestled in rubble. Whole models still respect foreground scenery.
      if (target.kind === 'model' && target.bounds.distanceToPoint(this.ray.ray.origin) > hitDistance) continue;
      nearest = target;
      distance = squared;
    }
    return nearest;
  }

  pointAt(ndc: Vector2) {
    this.refresh();
    if (!this.tabEnabled) return;
    const { camera, scene } = this.ctx;
    if (!this.needsPick && this.lastPoint.equals(ndc) && this.lastView.equals(camera.matrixWorld)
      && this.lastProjection.equals(camera.projectionMatrix)) return;
    this.ray.layers.mask = camera.layers.mask;
    this.ray.setFromCamera(ndc, camera);
    for (const root of this.roots) root.updateWorldMatrix(true, true);
    const hit = this.ray.intersectObjects(this.roots, true).find(({ object, point, face }) => {
      if (!(object instanceof Mesh) || !visibleInScene(object, scene) || !this.frustum.containsPoint(point)) return false;
      const material = Array.isArray(object.material) ? object.material[face?.materialIndex ?? 0] : object.material;
      return material?.visible;
    });
    let node: Object3D | null = hit?.object ?? null;
    while (node && !this.byObject.has(node)) node = node.parent;
    // Real geometry always wins, even inside another clue's assisted target.
    this.hover(node ? this.byObject.get(node)! : this.nearby(ndc, hit?.distance ?? Infinity));
    this.needsPick = false;
    this.lastPoint.copy(ndc);
    this.lastView.copy(camera.matrixWorld);
    this.lastProjection.copy(camera.projectionMatrix);
  }

  cycle(reverse: boolean) {
    this.refresh();
    const drawn = new Map<string, Object3D>();
    for (const target of this.targets.values()) {
      if (!target.bounds.isEmpty()) drawn.set(target.id, target.object);
    }
    const next = nextClickable(screenOrder(drawn, this.ctx.camera), this.hovered?.id ?? null, reverse);
    this.hover(next === null ? null : this.targets.get(next)!);
    return next !== null;
  }

  hover(target: Target | null) {
    if (this.hovered === target) return;
    this.needsPick = true;
    this.restore?.();
    this.outline?.removeFromParent();
    this.outline?.dispose();
    this.restore = target?.kind === 'model' ? highlight(target.object) : undefined;
    this.outline = target ? new BoxHelper(target.object, 0x453325) : undefined;
    if (this.outline) this.ctx.scene.add(this.outline);
    this.hovered = target;
    this.speak(target);
    this.ctx.events.emit({ type: 'pick:hover', payload: { objectId: target?.id ?? null } });
  }

  frame(pointer: Vector2 | null) {
    if (pointer) this.pointAt(pointer);
    else this.refresh();
    this.outline?.update();
  }

  select() {
    this.refresh();
    if (!this.hovered) return false;
    this.ctx.events.emit({ type: 'pick:select', payload: { objectId: this.hovered.id } });
    return true;
  }
}
