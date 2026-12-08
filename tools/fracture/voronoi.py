"""Construct matching Voronoi cutters in a part's unit bounding box."""
from itertools import combinations
from math import atan2

from mathutils import Matrix, Vector


def cell(sites, index):
    # Intersect triples of supporting planes, then keep the vertices inside
    # all half spaces. The six outside planes clear the silhouette of the part.
    planes = []
    for axis in range(3):
        normal = Vector((0, 0, 0))
        normal[axis] = 1
        planes.extend([(normal, 1.04, None), (-normal, 0.04, None)])
    here = sites[index]
    for other, there in enumerate(sites):
        if other != index:
            normal = (there - here).normalized()
            planes.append((normal, normal.dot((here + there) * 0.5), other))

    corners = set()
    for triple in combinations(planes, 3):
        system = Matrix([p[0] for p in triple])
        if abs(system.determinant()) < 1e-7:
            continue
        v = system.inverted() @ Vector([p[1] for p in triple])
        if all(n.dot(v) <= d + 1e-6 for n, d, _ in planes):
            corners.add(tuple(round(x, 6) for x in v))
    vertices = [Vector(p) for p in sorted(corners)]
    faces = []
    for normal, offset, other in planes:
        ring = [i for i in range(len(corners)) if abs(normal.dot(vertices[i]) - offset) < 3e-6]
        if len(ring) < 3:
            continue
        center = sum((vertices[i] for i in ring), Vector()) / len(ring)
        u = normal.orthogonal().normalized()
        v = normal.cross(u)
        ring.sort(key=lambda i: atan2((vertices[i] - center).dot(v), (vertices[i] - center).dot(u)))
        if other is None:
            faces.append(ring)
        else:
            # The two cells use the same displaced facet centre. The resulting
            # ridges expose an irregular snap and still fit together at release.
            peak = len(vertices)
            vertices.append(center + normal * (0.055 if index < other else -0.055))
            faces.extend((a, b, peak) for a, b in zip(ring, ring[1:] + ring[:1]))
    return vertices, faces
