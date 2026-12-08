"""Fit shallow windrows to exposed faces in the recorded caravan wreck."""

import json
import math
import subprocess

import bpy
import numpy as np
from fracture import center_piece, mesh_object, triangles
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from proof import apply_pose


def support(obj, radii):
    points, faces, _ = triangles(obj.data)
    vertices = [obj.matrix_world @ Vector(p) for p in points]
    tree = BVHTree.FromPolygons(vertices, faces, all_triangles=True)
    lo, hi = np.min(vertices, axis=0), np.max(vertices, axis=0)
    ring = [
        (math.cos(a) * (1 + 0.075 * math.sin(3 * a)), math.sin(a) * (1 - 0.1 * math.cos(a)))
        for a in (i * math.tau / 20 for i in range(20))
    ]
    best = None
    # Find an exposed broad face. Holes between deck boards are allowed.
    for x in np.arange(lo[0] + radii[0], hi[0] - radii[0] + 0.06, 0.12):
        for y in np.arange(lo[1] + radii[1], hi[1] - radii[1] + 0.06, 0.12):
            hit, normal, _, _ = tree.ray_cast((x, y, hi[2] + 1), (0, 0, -1))
            if hit is None or normal.z < 0.76:
                continue
            samples = []
            for scale in (0.5, 1):
                for u, v in ring:
                    dx, dy = scale * u * radii[0], scale * v * radii[1]
                    z = hit.z - (dx * normal.x + dy * normal.y) / normal.z
                    land = tree.ray_cast((x + dx, y + dy, hi[2] + 1), (0, 0, -1))[0]
                    samples.append(land.z - z if land else -10)
            # A rim or post projecting through the crust disqualifies the site.
            if max(samples) > 0.025:
                continue
            contact = sum(abs(d) < 0.025 for d in samples)
            score = (contact, normal.z, -abs(x - obj.location.x))
            if contact >= 27 and (best is None or score > best[0]):
                best = (score, hit.copy(), normal.copy(), max(samples))
    if not best:
        raise ValueError(f"No exposed landing for sand on {obj.name}")
    _, origin, normal, lift = best
    points = []
    for scale, thickness in ((1, 0), (1, 0.007), (0.66, 0.045), (0.28, 0.063)):
        for u, v in ring:
            dx = radii[0] * (scale * u - (1 - scale) * 0.26)
            dy = radii[1] * scale * v
            z = origin.z - (normal.x * dx + normal.y * dy) / normal.z
            points.append((origin.x + dx, origin.y + dy, z + lift + thickness + 0.012))
    n = len(ring)
    faces = [list(reversed(range(n))), list(range(3 * n, 4 * n))]
    for k in range(3):
        faces.extend(
            [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for i in range(n)]
        )
    mesh = bpy.data.meshes.new("windrow")
    mesh.from_pydata(points, [], faces)
    return mesh, points


def deposits(root, scene, temp, export):
    folder = temp / "pieces"
    src, dst = temp / "wreck.json", temp / "settled.json"
    src.write_text(json.dumps(scene))
    subprocess.run(["node", root / "tools/fracture/record.mjs", src, dst], cwd=root, check=True)
    track = json.loads(dst.read_text())
    arrival = 1260
    poses = {
        p["id"]: p["frames"][arrival - group["breakFrame"]]
        for group in track["breaks"]
        for p in group["pieces"]
    }
    bpy.ops.wm.read_factory_settings(use_empty=True)
    grains = bpy.data.materials.new("windblown salt sand")
    shader = grains.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (0.83, 0.70, 0.44, 1)
    shader.inputs["Roughness"].default_value = 1
    group = {
        "objectId": "storm-sand",
        "breakFrame": arrival,
        "arrives": True,
        "kind": "snap",
        "material": "salt",
        "pieces": [],
    }
    objects = []
    for model, target, size in [
        ("caravan-cart", "cart-bed", (0.65, 0.35)),
        ("market-stall", "stall-canopy", (0.65, 0.36)),
    ]:
        bpy.ops.import_scene.gltf(filepath=str(folder / (model + ".glb")))
        obj = bpy.data.objects[target]
        apply_pose(obj, poses[target])
        bpy.context.view_layer.update()
        mesh, points = support(obj, size)
        mesh.materials.append(grains)
        obj = mesh_object("dune", mesh)
        group["pieces"].append(
            center_piece(obj, target + "-sand", 0, {"mesh": triangles(mesh), "hulls": [points]})
        )
        objects.append(obj)
    export(objects, folder / "storm-sand.glb")
    # A manifest model can bind the same way as any breakable. There is no
    # deposited material to draw before the settle phase.
    empty = bpy.data.objects.new("air", None)
    bpy.context.collection.objects.link(empty)
    export([empty], folder / "storm-sand-rig.glb")
    return group
