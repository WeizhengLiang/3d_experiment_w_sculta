# /// script
# requires-python = ">=3.11"
# dependencies = ["manifold3d==3.5.5", "numpy==2.5.5"]
# ///
"""Partition the constituent closed solids of a rig and fit the case 1 compound hulls."""

import json
import sys
from pathlib import Path

import numpy as np
from hulls import combine, fitted_hulls, solid


def cookable(points):
    # A socket can leave a long foil whose two sides coincide at Rapier's
    # float precision. Give thin axes a 40-micron support width. This is
    # below the 0.5 mm hull coverage tolerance in the case 1 fitter.
    points = np.asarray(points)
    _, widths, axes = np.linalg.svd(points - points.mean(axis=0), full_matrices=False)
    for width, axis in zip(widths, axes):
        if width < max(0.00002, widths[0] * 0.0001):
            points = np.concatenate((points + axis * 0.00002, points - axis * 0.00002))
    return points.tolist()


def partition(parts):
    # Keep original face ids through boolean joints, including material changes.
    occupied = []
    pieces = {}
    for name, meshes in parts.items():
        hulls, vertices, faces, materials = [], [], [], []
        originals = []
        for points, indices, slots in meshes:
            for component in solid((points, indices, slots)).decompose():
                if component.volume() <= 1e-12:
                    continue
                originals.append(component)
                lo, hi = np.asarray(component.bounding_box()).reshape(2, 3)
                cutters = [
                    other
                    for a, b, other in occupied
                    if np.all(hi > a) and np.all(b > lo) and (component ^ other).volume() > 1e-11
                ]
                body = component - combine(cutters) if cutters else component
                if body.volume() < 1e-12:
                    continue
                hulls.extend(cookable(h) for h in fitted_hulls(name, body))
                mesh = body.to_mesh64()
                base = len(vertices)
                vertices.extend(mesh.vert_properties[:, :3].tolist())
                faces.extend((mesh.tri_verts + base).tolist())
                # Socket faces inherit this member's outside material. Only the
                # authored saw/snap interface receives the dark inner material.
                material = np.full(len(mesh.tri_verts), slots[0])
                own = component.to_mesh64().run_original_id
                for start, end, origin in zip(mesh.run_index, mesh.run_index[1:], mesh.run_original_id):
                    if origin in own:
                        material[start // 3 : end // 3] = np.asarray(slots)[
                            mesh.face_id[start // 3 : end // 3]
                        ]
                materials.extend(material.tolist())
        if not vertices:
            raise ValueError("Empty piece " + name)
        occupied.extend((*np.asarray(body.bounding_box()).reshape(2, 3), body) for body in originals)
        pieces[name] = {"mesh": [vertices, faces, materials], "hulls": hulls}
        print(name, len(hulls), flush=True)
    return pieces


if __name__ == "__main__":
    src, dst = map(Path, sys.argv[1:])
    dst.write_text(json.dumps(partition(json.loads(src.read_text())), allow_nan=False))
