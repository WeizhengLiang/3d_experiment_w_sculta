import { BoxHelper, Color, Matrix4, Mesh, Raycaster, Vector2, Vector3, type Material, type Object3D } from 'three/webgpu';
import type { GameContext, PickingService } from '../core/system';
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

function visible(object: Object3D | null): boolean {
  while (object) {
    if (!object.visible) return false;
    object = object.parent;
  }
  return true;
}

export class Picking implements PickingService {
  private readonly ray = new Raycaster();
  private readonly clickables = new Map<string, Object3D>();
  private roots: Object3D[] = [];
  private readonly ids = new Map<Object3D, string>();
  private hovered: string | null = null;
  private restore?: () => void;
  private outline?: BoxHelper;
  private needsPick = true;
  private readonly lastPoint = new Vector2();
  private readonly lastView = new Matrix4();
  private readonly lastProjection = new Matrix4();

  constructor(
    private readonly ctx: GameContext,
    private readonly announce?: (id: string | null) => void,
    private readonly setTabStop?: (enabled: boolean) => void,
  ) {}

  setClickable(ids: string[]) {
    this.hover(null);
    this.announce?.(null);
    this.needsPick = true;
    this.clickables.clear();
    this.ids.clear();
    this.roots = [];
    if (!ids.length) {
      this.setTabStop?.(false);
      return;
    }
    const diorama = this.ctx.services.get('diorama');
    const enabled = new Set(ids);
    for (const model of diorama.current()?.models ?? []) {
      const root = diorama.object(model.id);
      if (!root) continue;
      this.roots.push(root);
      if (enabled.has(model.id)) {
        this.ids.set(root, model.id);
        this.clickables.set(model.id, root);
      }
    }
    this.setTabStop?.(this.clickables.size > 0);
  }

  focus(id: string | null) {
    const rig = rigFor(this.ctx.camera);
    if (id === null) rig.focus(null);
    else {
      const object = this.ctx.services.get('diorama').object(id);
      if (!object) return;
      rig.focus(objectCenter(object, new Vector3()));
    }
    this.announce?.(id ?? this.hovered);
  }

  pointAt(ndc: Vector2) {
    if (!this.clickables.size) return;
    const { camera } = this.ctx;
    camera.updateWorldMatrix(true, false);
    if (!this.needsPick && this.lastPoint.equals(ndc) && this.lastView.equals(camera.matrixWorld)
      && this.lastProjection.equals(camera.projectionMatrix)) return;
    this.ray.setFromCamera(ndc, camera);
    for (const root of this.roots) root.updateWorldMatrix(true, true);
    // A non-clickable model in front still occludes the clickable one behind it.
    const hit = this.ray.intersectObjects(this.roots, true).find(hit => visible(hit.object));
    let node: Object3D | null = hit?.object ?? null;
    while (node && !this.ids.has(node)) node = node.parent;
    this.hover(node ? this.ids.get(node) ?? null : null);
    this.needsPick = false;
    this.lastPoint.copy(ndc);
    this.lastView.copy(camera.matrixWorld);
    this.lastProjection.copy(camera.projectionMatrix);
  }

  cycle(reverse: boolean) {
    const objects = new Map([...this.clickables].filter(([, object]) => visible(object)));
    const next = nextClickable(screenOrder(objects, this.ctx.camera), this.hovered, reverse);
    this.hover(next);
    return next !== null;
  }

  hover(id: string | null) {
    if (this.hovered === id) return;
    this.needsPick = true;
    this.restore?.();
    this.outline?.removeFromParent();
    this.outline?.dispose();
    const object = id === null ? undefined : this.clickables.get(id);
    this.restore = object && highlight(object);
    this.outline = object && new BoxHelper(object, 0x453325);
    if (this.outline) this.ctx.scene.add(this.outline);
    this.hovered = id;
    this.announce?.(id);
    this.ctx.events.emit({ type: 'pick:hover', payload: { objectId: id } });
  }

  updateOutline() { this.outline?.update(); }

  select() {
    if (this.hovered === null) return false;
    this.ctx.events.emit({ type: 'pick:select', payload: { objectId: this.hovered } });
    return true;
  }
}
