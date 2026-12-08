"""Construct matching Voronoi cutters in a part's unit bounding box."""
from itertools import combinations
from math import atan2, sin

from mathutils import Matrix, Vector


def cell(sites, index, size):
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
            faces.extend(jagged_face(vertices, ring, center, normal, index > other, size))
    return vertices, faces


def jagged_face(vertices, ring, center, normal, reverse, size):
    # Pick one winding and first corner for both halves of the interface.
    # Both neighbours must use the same diagonals and tooth heights.
    if reverse:
        ring.reverse()
    first = min(range(len(ring)), key=lambda j: tuple(vertices[ring[j]]))
    ring = ring[first:] + ring[:first]
    outward = -normal if reverse else normal
    inverse_size = Vector(1 / length for length in size)
    world_normal = (outward * inverse_size).normalized()
    # Limit the relief in metres by both the face and the cell depth.
    shortest = min(((vertices[a] - vertices[b]) * size).length
                   for a, b in zip(ring, ring[1:] + ring[:1]))
    height = min(shortest * 0.19, 0.085 / (world_normal * inverse_size).length)
    relief = world_normal * height * inverse_size

    def point(co):
        vertices.append(co)
        return len(vertices) - 1

    faces = []

    def triangle(a, b, c):
        faces.append((c, b, a) if reverse else (a, b, c))

    # Two staggered bands of peaks and valleys. The closed rim is
    # untouched, including edges shared by three different cells.
    bands = []
    for band, radius in enumerate((0.72, 0.34)):
        inner = []
        for j, a in enumerate(ring):
            b = ring[(j + 1) % len(ring)]
            for side, target in enumerate((vertices[a], vertices[a].lerp(vertices[b], 0.46))):
                k = 2 * j + side
                tooth = (-1) ** (band + k) * (0.55 + 0.35 * sin(1.7 * k + band))
                inner.append(point(center.lerp(target, radius) + relief * tooth))
        bands.append(inner)
    outer, inner = bands
    peak = point(center + relief * 0.43)
    for j, a in enumerate(ring):
        b = ring[(j + 1) % len(ring)]
        i = 2 * j
        next_i = (i + 2) % len(outer)
        triangle(a, b, outer[i + 1])
        triangle(a, outer[i + 1], outer[i])
        triangle(b, outer[next_i], outer[i + 1])
    for i, a in enumerate(outer):
        j = (i + 1) % len(outer)
        triangle(a, outer[j], inner[j])
        triangle(a, inner[j], inner[i])
        triangle(inner[i], inner[j], peak)
    return faces
