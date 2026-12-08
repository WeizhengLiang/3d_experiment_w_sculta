import { Box3, Line3, Matrix4, Mesh, Plane, Quaternion, Triangle, Vector2, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { CollapseTrack, Pose } from '../../src/physics/track';
import { localVertices } from './mesh';

export function verticesAt(vertices: Vector3[], pose: Pose) {
  const q = new Quaternion().fromArray(pose, 3).normalize();
  const p = new Vector3().fromArray(pose);
  return vertices.map(v => v.clone().applyQuaternion(q).add(p));
}

// Each roof sheet has a rectangular skin, folded seams and a ridge. Measure
// the outer edge in plan, including these details, against the plate centre.
function outline(vertices: Vector3[]) {
  const points = vertices.map(p => new Vector2(p.x, p.z)).sort((a, b) => a.x - b.x || a.y - b.y);
  function chain(sorted: Vector2[]) {
    const edge: Vector2[] = [];
    for (const p of sorted) {
      while (edge.length >= 2) {
        const a = edge.at(-2)!, b = edge.at(-1)!;
        if ((b.x - a.x) * (p.y - a.y) > (b.y - a.y) * (p.x - a.x)) break;
        edge.pop();
      }
      edge.push(p);
    }
    edge.pop();
    return edge;
  }
  return [...chain(points), ...chain(points.reverse())];
}

function localTriangles(root: Object3D) {
  const inverse = root.matrixWorld.clone().invert();
  const triangles: Triangle[] = [];
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const { attributes: { position }, index } = node.geometry;
    const vertex = (i: number) => new Vector3().fromBufferAttribute(position, index ? index.getX(i) : i)
      .applyMatrix4(node.matrixWorld).applyMatrix4(inverse);
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      triangles.push(new Triangle(vertex(i), vertex(i + 1), vertex(i + 2)));
    }
  });
  return triangles;
}

// Recover the lip of the folded sheet in its own broad-face plane. An actual
// triangle edge on the perimeter has metal on just one side in this projection.
function sheetEdges(triangles: Triangle[]) {
  const flat = (p: Vector3) => new Vector3(p.x, 0, p.z);
  const footprint = triangles.map(t => new Triangle(flat(t.a), flat(t.b), flat(t.c))).filter(t => t.getArea() > 1e-12);
  const inside = (p: Vector3) => footprint.some(t => t.containsPoint(p));
  const edges: Line3[] = [];
  for (const { a, b, c } of triangles) {
    for (const [start, end] of [[a, b], [b, c], [c, a]]) {
      const offset = new Vector3(end.z - start.z, 0, start.x - end.x);
      if (offset.length() < 1e-6) continue;
      offset.setLength(0.00005);
      const mid = flat(start).lerp(flat(end), 0.5);
      if (inside(mid.clone().add(offset)) !== inside(mid.sub(offset))) edges.push(new Line3(start, end));
    }
  }
  return edges;
}

function trianglesAt(triangles: Triangle[], pose: Pose) {
  const transform = new Matrix4().compose(new Vector3().fromArray(pose),
    new Quaternion().fromArray(pose, 3).normalize(), new Vector3(1, 1, 1));
  const place = (v: Vector3) => v.clone().applyMatrix4(transform);
  return triangles.map(t => new Triangle(place(t.a), place(t.b), place(t.c)));
}

// Clip the plate triangle to the roof triangle in plan. The height difference
// is linear on the clipped polygon, so its vertices determine any overhang.
function covers(roof: Triangle, plate: Triangle) {
  const plane = roof.getPlane(new Plane());
  if (Math.abs(plane.normal.y) < 1e-10) return false;
  const orientation = -Math.sign(plane.normal.y);
  let polygon = [plate.a, plate.b, plate.c];
  for (const [a, b] of [[roof.a, roof.b], [roof.b, roof.c], [roof.c, roof.a]]) {
    const side = (p: Vector3) => orientation * ((b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x));
    const output: Vector3[] = [];
    for (const [i, p] of polygon.entries()) {
      const q = polygon[(i + 1) % polygon.length];
      const dp = side(p), dq = side(q);
      if (dp >= 0) output.push(p);
      if ((dp >= 0) !== (dq >= 0)) output.push(p.clone().lerp(q, dp / (dp - dq)));
    }
    if (!output.length) return false;
    polygon = output;
  }
  return polygon.some(p => plane.distanceToPoint(p) * plane.normal.y < 0);
}

export function story(track: CollapseTrack, mesh: Object3D, intact: Object3D) {
  const groups = track.breaks;
  const pieces = groups.flatMap(g => g.pieces);
  const piece = (id: string) => pieces.find(p => p.id === id)!;
  const plate = piece('boltPlate-01').frames.at(-1)!;
  const point = new Vector2(plate[0], plate[2]);
  const post = new Box3().setFromObject(intact.getObjectByName('postEast')!, true);
  const plates = groups.find(g => g.objectId === 'boltPlate')!.pieces;
  const plateMeshes = plates.map(p => ({
    id: p.id, triangles: trianglesAt(localTriangles(mesh.getObjectByName(p.id)!), p.frames.at(-1)!),
  }));
  const roofs = groups.find(g => g.objectId === 'roof')!.pieces;
  const covered = new Set<string>();
  let edgeDistance = Infinity, planDistance = Infinity;
  for (const roof of roofs) {
    const source = mesh.getObjectByName(roof.id)!;
    const triangles = localTriangles(source);
    const local = localVertices(source);
    const last = roof.frames.at(-1)!;
    const target = new Vector3().fromArray(plate).sub(new Vector3().fromArray(last))
      .applyQuaternion(new Quaternion().fromArray(last, 3).normalize().invert());
    for (const edge of sheetEdges(triangles)) {
      edgeDistance = Math.min(edgeDistance, edge.closestPointToPoint(target, true, new Vector3()).distanceTo(target));
    }
    const polygon = outline(verticesAt(local, last));
    for (const [i, a] of polygon.entries()) {
      const segment = polygon[(i + 1) % polygon.length].clone().sub(a);
      const t = point.clone().sub(a).dot(segment) / segment.lengthSq();
      planDistance = Math.min(planDistance, segment.multiplyScalar(Math.max(0, Math.min(1, t))).add(a).distanceTo(point));
    }
    const roofMesh = trianglesAt(triangles, last);
    for (const p of plateMeshes) {
      if (roofMesh.some(r => p.triangles.some(t => covers(r, t)))) covered.add(p.id);
    }
  }
  const groundFrame = (id: string) => {
    const p = piece(id), local = localVertices(mesh.getObjectByName(id)!);
    const i = p.frames.findIndex(pose => verticesAt(local, pose).some(v => v.y <= 0.002));
    return i < 0 ? null : groups.find(g => g.pieces.includes(p))!.breakFrame + i;
  };
  return { edgeDistance, planDistance, covered: [...covered], boltX: piece('keeperBolt-03').frames.at(-1)![0], boltZ: piece('keeperBolt-03').frames.at(-1)![2],
    postWest: post.min.x,
    plateZ: plate[2], postEast: post.max.x, postFront: post.max.z, plateGround: groundFrame('boltPlate-01'),
    roofGround: roofs.map(p => groundFrame(p.id)) };
}
