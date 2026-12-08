"""Build release rigs from the three shipped Sculta models, preserving their joinery."""

import json
import math
import subprocess
import sys
from collections import defaultdict
from pathlib import Path
from tempfile import TemporaryDirectory

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True
from fracture import (
    PAIR,
    bounds,
    center_piece,
    inner_material,
    mesh_object,
    snapped,
    triangles,
    world_mesh,
    write_scene,
)
from sand import deposits

PIECES = ROOT / "public/assets/pieces"
CORNERS = ("SW", "NW", "SE", "NE")


class Rig:
    def __init__(self, model, offset, temp, yaw=0):
        self.model, self.temp = model, temp
        bpy.ops.wm.read_factory_settings(use_empty=True)
        raw = temp / (model + ".glb")
        subprocess.run(
            [
                ROOT / "node_modules/.bin/gltf-transform",
                "dequantize",
                ROOT / f"public/assets/models/{model}.glb",
                raw,
            ],
            check=True,
        )
        bpy.ops.import_scene.gltf(filepath=str(raw))
        self.source = {obj.name: obj for obj in bpy.context.scene.objects}
        self.parts = defaultdict(list)
        self.groups = {}
        self.intact = []
        self.used = set()
        self.placement = Matrix.Translation(offset) @ Matrix.Rotation(math.radians(yaw), 4, "Z")
        self.materials = []
        self.anchored = set()

    def group(self, name, frame, kind, material):
        self.groups[name] = {
            "objectId": name,
            "breakFrame": frame,
            "material": material,
            "kind": kind,
            "pieces": [],
        }
        return name

    def members(self, group, names):
        parent = next((obj for obj in self.intact if obj.name == group), None)
        if parent is None:
            parent = bpy.data.objects.new(group + "-root", None)
            bpy.context.scene.collection.objects.link(parent)
            # Original members are only construction inputs. Free the exact
            # playback name for the new intact assembly in the export.
            if group in self.source:
                self.source[group].name = "source." + group
            parent.name = group
            self.intact.append(parent)
        for name in names:
            node = self.source[name]
            for obj in (node, *node.children_recursive):
                if obj.type != "MESH":
                    continue
                if obj in self.used:
                    raise ValueError("Duplicate member " + name)
                self.used.add(obj)
                mesh = world_mesh(obj)
                intact = mesh_object("intact." + obj.name, mesh.copy())
                intact.parent = parent
                self.intact.append(intact)
                yield mesh

    def attach(self, group, piece, *names):
        self.parts[group, piece].extend(self.members(group, names))

    def split(self, group, name, low, high, direction, fraction=0.5):
        (mesh,) = self.members(group, [name])
        self.split_mesh(group, mesh, low, high, direction, fraction)

    def split_mesh(self, group, mesh, low, high, direction, fraction):
        normal = Vector(direction).normalized()
        rotation = normal.to_track_quat("Z", "Y").to_matrix().to_4x4()
        mesh.transform(rotation.inverted())
        lo, hi = bounds([v.co for v in mesh.vertices])
        pivot = (lo + hi) * 0.5
        pivot.z = lo.z + fraction * (hi.z - lo.z)
        mesh.transform(Matrix.Translation(-pivot))
        material = self.groups[group]["material"]
        if self.groups[group]["kind"] == "cut":
            shards = self.plane_cut(mesh, material)
        else:
            # Centre the two matching Voronoi cells on the designed failure height.
            lo, hi = bounds([v.co for v in mesh.vertices])
            t = -lo.z / (hi.z - lo.z)
            # Deskew the long member about its own centreline. The cutter's
            # two tooth bands then span the actual cross section even on a
            # steep scarf or an inclined guy, instead of missing its edge.
            points = np.asarray([v.co[:] for v in mesh.vertices])
            _, _, axes = np.linalg.svd(points - points.mean(axis=0), full_matrices=False)
            axis = axes[0]
            shear = Matrix.Identity(4)
            shear[0][2], shear[1][2] = -axis[0] / axis[2], -axis[1] / axis[2]
            mesh.transform(shear)
            sites = [(x, y, t + (z - 0.5) * min(t, 1 - t)) for x, y, z in PAIR]
            shards = list(snapped(mesh, sites, material))
            for shard in shards:
                shard.data.transform(shear.inverted())
        shards.sort(key=lambda obj: sum(v.co.z for v in obj.data.vertices) / len(obj.data.vertices))
        for key, shard in zip((low, high), shards, strict=True):
            shard.data.transform(rotation @ Matrix.Translation(pivot))
            self.parts[group, key].append(shard.data)

    def plane_cut(self, mesh, material):
        path = self.temp / "member.obj"
        points, faces, _ = triangles(mesh)
        path.write_text(
            "".join(f"v {x} {y} {z}\n" for x, y, z in points)
            + "".join(f"f {a + 1} {b + 1} {c + 1}\n" for a, b, c in faces)
        )
        glb = self.temp / "cut.glb"
        subprocess.run(
            ["node", HERE / "cut.mjs", path, ROOT / "assets/fracture/member.sculta", glb], check=True
        )
        bpy.ops.import_scene.gltf(filepath=str(glb))
        pieces = []
        for name in ("jointLow", "jointHigh"):
            obj = bpy.data.objects[name]
            shard = world_mesh(obj)
            bpy.data.objects.remove(obj, do_unlink=True)
            shard.materials.clear()
            outer = mesh.materials[0]
            shard.materials.append(outer)
            shard.materials.append(inner_material(material, outer))
            for face in shard.polygons:
                face.material_index = int(all(abs(shard.vertices[i].co.z) < 1e-5 for i in face.vertices))
            if not any(f.material_index for f in shard.polygons):
                raise ValueError("Missing Sculta cap")
            pieces.append(mesh_object("cut", shard))
        return pieces

    def finish(self):
        missing = {o.name for o in self.source.values() if o.type == "MESH" and o not in self.used}
        if missing:
            raise ValueError(f"Unassigned members: {missing}")
        raw = {}

        # The foundation and heavy framing own their bearing surfaces. Rope
        # ends terminate against the frame instead of keying through its legs.
        def priority(key):
            group, piece = key
            if group not in self.groups:
                return 0
            if piece in ("stall-canopy", "stall-header") or group == "stall-lintel":
                return 1
            return 3 if group.startswith("guy") else 2

        for group, name in sorted(self.parts, key=priority):
            meshes = self.parts[group, name]
            raw[name] = []
            for mesh in meshes:
                mesh.transform(self.placement)
                points, faces, slots = triangles(mesh)
                for mat in mesh.materials:
                    if mat not in self.materials:
                        self.materials.append(mat)
                raw[name].append([points, faces, [self.materials.index(mesh.materials[s]) for s in slots]])
        src, dst = self.temp / "input.json", self.temp / "fitted.json"
        src.write_text(json.dumps(raw))
        subprocess.run(["uv", "run", "--script", HERE / "assemblies.py", src, dst], check=True)
        fitted = json.loads(dst.read_text())
        pieces, solids = [], []
        for group, name in self.parts:
            obj = mesh_object("body", bpy.data.meshes.new("body"))
            for mat in self.materials:
                obj.data.materials.append(mat)
            if group in self.groups:
                piece = center_piece(obj, name, 0, fitted[name])
                if name in self.anchored:
                    piece["anchored"] = True
                self.groups[group]["pieces"].append(piece)
                pieces.append(obj)
            else:
                solids.append(
                    {
                        "id": name,
                        "hulls": [[v for x, y, z in h for v in (x, z, -y)] for h in fitted[name]["hulls"]],
                    }
                )
        export(self.intact, self.temp / "pieces" / (self.model + "-rig.glb"))
        export(pieces, self.temp / "pieces" / (self.model + ".glb"))
        return list(self.groups.values()), solids


def export(objects, path):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(path), export_format="GLB", use_selection=True, export_extras=True
    )


def cart(temp):
    r = Rig("caravan-cart", (-2.7, 0, 0), temp, yaw=90)
    g = r.group("cart-bearing", 120, "cut", "metal")
    # Separate both axle journals where they enter the wheel hubs. Leaving
    # half the axle attached to each wheel would still support the empty bed.
    (axle,) = r.members(g, ["axle"])
    remainder = axle
    for x, bearing in [(-0.79, "cart-wheel-west"), (0.79, "cart-axle")]:
        rot = Vector((1, 0, 0)).to_track_quat("Z", "Y").to_matrix().to_4x4()
        shift = Matrix.Translation((-x, 0, 0))
        remainder.transform(rot.inverted() @ shift)
        left, right = sorted(
            r.plane_cut(remainder, "metal"), key=lambda o: min(v.co.z for v in o.data.vertices)
        )
        for obj in (left, right):
            obj.data.transform(shift.inverted() @ rot)
        if bearing == "cart-axle":
            # The second Sculta import carries geometry only. Restore the
            # first journal's cut material on the middle length of axle.
            for face in left.data.polygons:
                if all(abs(left.data.vertices[i].co.x + 0.79) < 1e-5 for i in face.vertices):
                    face.material_index = 1
        r.parts[g, bearing].append(left.data)
        remainder = right.data
    r.parts[g, "cart-wheel-east"].append(remainder)
    r.attach(g, "cart-wheel-west", "wheelR")
    r.attach(g, "cart-wheel-east", "wheelL")
    g = r.group("cart-frame", 121, "snap", "wood")
    r.split(g, "prop", "cart-prop", "cart-bed", (0.6, 0, 1), 0.84)
    r.attach(g, "cart-bed", "bed", "tailgate", "shaftL", "shaftR")
    groups, solids = r.finish()
    bearings = next(group for group in groups if group["objectId"] == "cart-bearing")
    for piece in bearings["pieces"]:
        piece["shape"] = "axle" if piece["id"] == "cart-axle" else "spoked-wheel"
    return groups, solids


def stall(temp):
    r = Rig("market-stall", (2.0, 0, 0), temp)
    g = r.group("stall-frame", 135, "snap", "wood")
    for corner in CORNERS:
        foot = "stall-foot-" + corner
        r.anchored.add(foot)
        r.split(g, "post" + corner, foot, "stall-tip-" + corner, (-1, 0, 1), 0.27)
    r.split(g, "backBeam", "stall-header", "stall-canopy", (1, 0, 0), 0.22)
    r.attach(g, "stall-canopy", "awning", "rafterW", "rafterE")
    g = r.group("stall-lintel", 135, "cut", "wood")
    r.split(g, "frontBeam", "stall-lintel-west", "stall-lintel-east", (1, 0, 0))
    r.attach("trestle", "stall-counter", "counter")
    return r.finish()


def southwest_cut(r, g, normal):
    # The source has two lengths with factory caps at the authored 18% joint.
    # Reconstruct the continuous ten-sided rope from its two outer rings,
    # then let Sculta make both fresh mating faces at the original joint.
    meshes = list(r.members(g, ["guySW"]))
    points = [v.co.copy() for mesh in meshes for v in mesh.vertices]
    axis = Vector(normal).normalized()
    values = [p.dot(axis) for p in points]
    rings = [
        [p for p, v in zip(points, values) if abs(v - end) < 0.002] for end in (min(values), max(values))
    ]
    u = axis.orthogonal().normalized()
    v = axis.cross(u)
    for ring in rings:
        centre = sum(ring, Vector()) / len(ring)
        ring.sort(key=lambda p: math.atan2((p - centre).dot(v), (p - centre).dot(u)))
    n = len(rings[0])
    assert n == len(rings[1]) == 10
    mesh = bpy.data.meshes.new("guy stock")
    mesh.from_pydata(
        rings[0] + rings[1],
        [],
        [list(reversed(range(n))), list(range(n, 2 * n))]
        + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)],
    )
    mesh.materials.append(meshes[0].materials[0])
    rot = axis.to_track_quat("Z", "Y").to_matrix().to_4x4()
    pivot = sum(rings[0], Vector()) / n * 0.82 + sum(rings[1], Vector()) / n * 0.18
    mesh.transform(rot.inverted() @ Matrix.Translation(-pivot))
    parts = sorted(r.plane_cut(mesh, "cloth"), key=lambda o: min(p.co.z for p in o.data.vertices))
    for key, obj in zip(["tail", "length"], parts):
        obj.data.transform(Matrix.Translation(pivot) @ rot)
        r.parts[g, g + "-" + key].append(obj.data)


def ladder(rig, group):
    # The two rails share a source mesh, as do all fourteen rungs. Split each
    # rail along the grain; the intact rungs stay with the section they span.
    low, high = "ladder-foot", "ladder-head"
    for member in ("ladderRails", "rungs"):
        rails = member == "ladderRails"
        for mesh in rig.members(group, [member]):
            for sign in (-1, 1):
                part = mesh.copy()
                bm = bmesh.new()
                bm.from_mesh(part)
                remove = [v for v in bm.verts if sign * (v.co.x if rails else v.co.z - 2.3) < 0]
                bmesh.ops.delete(bm, geom=remove, context="VERTS")
                bm.to_mesh(part)
                bm.free()
                if rails:
                    rig.split_mesh(group, part, low, high, (0.4, 0, 1), 0.48)
                else:
                    rig.parts[group, low if sign < 0 else high].append(part)


def tower(temp):
    r = Rig("beacon-tower", (0, 0, 0), temp)
    for corner in CORNERS:
        r.attach("foundations", "footing-" + corner, "pad" + corner, "stake" + corner)
    for corner in CORNERS:
        g = r.group(
            "guy" + corner, 760 if corner == "SW" else 821, "cut" if corner == "SW" else "snap", "cloth"
        )
        normal = (0.39 if "W" in corner else -0.39, 0.39 if "S" in corner else -0.39, 0.836)
        if corner == "SW":
            southwest_cut(r, g, normal)
        else:
            r.split(g, g, g + "-tail", g + "-length", normal, 0.23)
    g = r.group("tower-frame", 795, "snap", "wood")
    for corner in CORNERS:
        r.split(g, "leg" + corner, "tower-bent-" + corner, "tower-lantern", (0.65, 0, 1), 0.73)
    # The crossbar and both upper diagonals stay lashed at the X joint.
    # Each lower diagonal leaves with the post it meets at the footing.
    for side, a, b in [("South", "SW", "SE"), ("West", "NW", "SW"),
                       ("East", "SE", "NE"), ("North", "NE", "NW")]:
        panel = "tower-tie-" + side
        for diagonal, corner in [("A", a), ("B", b)]:
            r.split(g, "brace" + side + diagonal, "tower-bent-" + corner, panel, (0, 0, 1), 0.40)
        r.attach(g, panel, "tie" + side)
    ladder(r, g)
    r.attach(g, "tower-lantern", "platform", "lampHousing")
    groups, solids = r.finish()
    for group in groups:
        for piece in group["pieces"]:
            piece["shape"] = "rope" if group["material"] == "cloth" else "open-frame"
    return groups, solids


def build(number, temp):
    if number not in (2, 3):
        raise ValueError("Expected case number 2 or 3")
    staged = temp / "pieces"
    staged.mkdir()
    groups, solids = [], []
    for create in [cart, stall] if number == 2 else [tower]:
        breaks, fixed = create(temp)
        groups.extend(breaks)
        solids.extend(fixed)
    scene = {
        "frameCount": 1800,
        "wind": {
            "seed": "caravan-stop" if number == 2 else "beacon-tower",
            "direction": [-0.97437, 0, 0.22495] if number == 2 else [1, 0, 0],
            "intensity": 1 if number == 2 else 1.8,
            "startFrame": 810 if number == 2 else 805,
            "endFrame": 1060 if number == 2 else 1040,
        },
        "solids": solids,
        "breaks": groups,
    }
    if number == 2:
        # A pre-storm takedown pulls the trestles and then the awning west.
        # Keep the planted stumps fixed. Gravity and contacts place the wreck.
        scene["contactFrequencyHz"] = 150
        scene["pulls"] = []
        for group in groups:
            for piece in group["pieces"]:
                canopy = piece["id"] == "stall-canopy"
                if not canopy and not piece["id"].startswith("stall-tip-"):
                    continue
                x, y, z = piece["pose"][:3]
                # Draw the posts above their centres and the awning towards the aisle.
                at = [x, y if canopy else y + 0.4, z]
                start = group["breakFrame"] + (6 if canopy else 0)
                scene["pulls"].append(
                    {
                        "piece": piece["id"],
                        "at": at,
                        "anchor": [x - 4, 0.08, 2] if canopy else [x - 4, 1.6, z + 0.1],
                        "startFrame": start,
                        "endFrame": start + 70,
                        "newtons": 900 if canopy else 650,
                    }
                )
        scene["models"] = [
            {"id": "caravan-cart", "at": [-2.7, 0, 0], "yaw": 90},
            {"id": "market-stall", "at": [2, 0, 0], "yaw": 0},
        ]
        scene["breaks"].append(deposits(ROOT, scene, temp, export))
        scene["models"].append({"id": "storm-sand", "at": [0, 0, 0], "yaw": 0})
    else:
        scene["pulls"] = [
            {
                "piece": "tower-lantern",
                "at": [0.85, 4.15, -0.85],
                "anchor": [2.58, 0.36, -2.58],
                "startFrame": 795,
                "endFrame": 821,
                "newtons": 4500,
            }
        ]
        scene["models"] = [{"id": "beacon-tower", "at": [0, 0, 0], "yaw": 0}]
    bake = temp / f"case{number}.json"
    write_scene(bake, scene)
    for glb in staged.glob("*.glb"):
        glb.replace(PIECES / glb.name)
    bake.replace(ROOT / "assets/bake" / bake.name)


if __name__ == "__main__":
    for number in map(int, sys.argv[sys.argv.index("--") + 1 :]):
        with TemporaryDirectory(prefix=".fracture-", dir=PIECES) as tmp:
            build(number, Path(tmp))
