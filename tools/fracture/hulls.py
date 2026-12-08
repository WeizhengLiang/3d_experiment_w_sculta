# /// script
# requires-python = ">=3.11"
# dependencies = ["manifold3d==3.5.5", "numpy==2.5.5"]
# ///
"""Partition the assembled solids at their joints, then split concavities on mesh face planes."""
import json
import sys
from pathlib import Path

import manifold3d as mf
import numpy as np


def solid(mesh):
    vertices, faces, _ = mesh
    obj = mf.Manifold(mf.Mesh64(np.array(vertices), np.array(faces, dtype=np.uint64),
                                face_id=np.arange(len(faces), dtype=np.uint64)))
    if obj.status() != mf.Error.NoError:
        raise ValueError(f'Invalid input solid: {obj.status()}')
    return obj


def convex_parts(solid):
    """BSP cells have disjoint interiors. Stop when the surface is convex to 0.25 mm."""
    for part in solid.decompose():
        if part.volume() < 1e-12:
            continue
        mesh = part.to_mesh64()
        v = mesh.vert_properties[:, :3]
        tri = v[mesh.tri_verts]
        normals = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
        areas = np.linalg.norm(normals, axis=1)
        normals /= np.maximum(areas[:, None], 1e-25)
        offsets = np.sum(tri[:, 0] * normals, axis=1)
        heights = v @ normals.T - offsets
        positive = heights.max(axis=0)
        # A face bounds a convex solid if all vertices are behind its plane.
        # Prefer large internal faces that divide the remaining volume evenly.
        tol = 0.00025
        split = (positive > tol) & (heights.min(axis=0) < -tol) & (areas > 1e-12)
        if not split.any():
            hull = part.hull()
            # Plane clipping occasionally leaves a connected film along two walls
            # of a socket. Its convex envelope would fill the socket again.
            if part.volume() < hull.volume() * 0.99 and part.volume() < part.surface_area() * tol:
                continue
            if hull.volume() > 1e-12:
                yield hull.to_mesh64().vert_properties[:, :3].tolist()
            continue
        sides = (heights > tol).sum(axis=0)
        score = areas * np.minimum(sides, len(v) - sides) * positive
        i = np.argmax(np.where(split, score, -1))
        for child in part.split_by_plane(normals[i], offsets[i]):
            yield from convex_parts(child)


def combine(solids):
    return mf.Manifold.batch_boolean(solids, mf.OpType.Add)


def fitted_hulls(name, body, simplify=True, subdivisions=0):
    hulls = list(convex_parts(body.simplify(0.00008) if simplify else body))
    cells = [mf.Manifold.hull_points(np.array(h)) for h in hulls]
    # Certify the whole solid, including thin lips between sampled vertices.
    # Half a millimetre on each coordinate bounds the mesh-to-collider
    # distance by sqrt(3) * 0.5 mm.
    pad = mf.Manifold.cube((0.001, 0.001, 0.001), True)
    cover = combine([cell.minkowski_sum(pad) for cell in cells])
    if (body - cover).volume() > 1e-12:
        if simplify:
            return fitted_hulls(name, body, simplify=False, subdivisions=subdivisions)
        if subdivisions < 6:
            # A long member can end in millimetre-scale splinters. Shorten the
            # working cell before fitting so BSP slivers retain those tips.
            box = np.asarray(body.bounding_box()).reshape(2, 3)
            axis = np.argmax(box[1] - box[0])
            children = body.split_by_plane(np.eye(3)[axis], box.mean(axis=0)[axis])
            return [h for child in children if child.volume() > 1e-12
                    for h in fitted_hulls(name, child, subdivisions=subdivisions + 1)]
        raise ValueError(f'{name} extends outside its fitted hulls by {(body - cover).volume():.3g} m³')
    if (body ^ combine(cells)).volume() < 0.90 * body.volume():
        raise ValueError(f'{name} lost more than ten percent of its volume')
    return hulls


def process(data):
    sources = {name: solid(mesh) for name, mesh in data['sources'].items()}
    solids = {name: fitted_hulls(name, sources[name]) for name in data['static']}
    # The original plinth, joinery and roof trim have intersecting volumes.
    # Give small fittings their complete profile and cut sockets in the larger
    # member. Each occupied region then belongs to exactly one moving body.
    occupied = combine([sources[name] for name in data['static']])
    out, joints = {}, {}
    # Keep the roof skin and tie beam continuous across their bearing surfaces.
    # Members below take the seating cuts at these joints.
    for name in ['keeperBolt', 'lowerPin', 'boltPlate', 'roof', 'mainBeam', 'postEast', 'postWest',
                 'kingPost', 'braceEast', 'braceWest', 'windowStile', 'windowSill', 'wallBack',
                 'wallWest', 'wallEast']:
        source = (combine([sources[n] for n in ('roofSkin', 'ridgeCap', 'eastSeams', 'westSeams')])
                  if name == 'roof' else sources[name])
        expected = source - occupied
        pieces = data['groups'][name]
        member = []
        for piece_id, mesh in pieces.items():
            original = solid(mesh)
            # Roof panels contain separate closed skins, folded seams and cap.
            body = combine(original.decompose()) - occupied
            if name == 'roof':
                for prev in member:
                    body -= prev
            member.append(body)
            clean = body.to_mesh64()
            materials = np.zeros(len(clean.tri_verts), dtype=int)
            own = original.to_mesh64().run_original_id
            for start, end, original_id in zip(clean.run_index, clean.run_index[1:], clean.run_original_id):
                if original_id in own:
                    materials[start//3:end//3] = np.array(mesh[2])[clean.face_id[start//3:end//3]]
            hulls = fitted_hulls(piece_id, body)
            print(piece_id, len(hulls), flush=True)
            out[piece_id] = dict(mesh=[clean.vert_properties[:, :3].tolist(), clean.tri_verts.tolist(),
                                       materials.tolist()], hulls=hulls)
        # Compare the independently notched intact source with the reassembled shards.
        # Allow the 90-micron weld used by the Blender fracture at quantized bevels.
        assembled = combine(member)
        difference = (expected - assembled).volume() + (assembled - expected).volume()
        if difference > max(2e-8, source.volume() * 0.0001):
            raise ValueError(f'{name} reassembly differs by {difference} cubic metres')
        raw_volume = (sum(sources[n].volume() for n in ('roofSkin', 'ridgeCap', 'eastSeams', 'westSeams'))
                      if name == 'roof' else source.volume())
        joints[name] = raw_volume - expected.volume()
        occupied += source
    scenery = []
    for model in data['scenery']:
        body = solid((model['vertices'], model['triangles'], []))
        # A prop can contain separate closed parts with open space between them.
        hulls = [np.asarray(h).ravel().tolist() for component in body.decompose()
                 for h in fitted_hulls(model['id'], component)]
        scenery.append(dict(id=model['id'], hulls=hulls))
    return dict(solids=solids, pieces=out, jointVolumes=joints, scenery=scenery)


if __name__ == '__main__':
    src, dst = map(Path, sys.argv[1:])
    dst.write_text(json.dumps(process(json.loads(src.read_text())), allow_nan=False))
