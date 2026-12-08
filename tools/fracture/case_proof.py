"""Render the intact rig and the player's held poses from a common camera."""

import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE))
from proof import apply_pose, corners, studio

ROOT = HERE.parents[1]


def load(path):
    previous = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    return sorted(set(bpy.context.scene.objects) - previous, key=lambda obj: obj.name)


def render(number):
    case = f"case{number}"
    scene, camera = studio()
    scene.render.film_transparent = False
    scene.render.resolution_x, scene.render.resolution_y = 1056, 660
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.quality = 93
    track = json.loads((ROOT / f"public/assets/tracks/{case}.json").read_text())
    bake = json.loads((ROOT / f"assets/bake/{case}.json").read_text())
    folder = ROOT / "public/assets/pieces"
    poses = {p["id"]: p["frames"][-1] for g in track["breaks"] for p in g["pieces"]}
    breaks = {g["objectId"] for g in track["breaks"]}
    before, after = [], []
    for placement in bake["models"]:
        model = placement["id"]
        rig = load(folder / (model + "-rig.glb"))
        x, y, z = placement["at"]
        transform = Matrix.Translation((x, -z, y)) @ Matrix.Rotation(math.radians(placement["yaw"]), 4, "Z")
        for obj in rig:
            if obj.parent is None:
                obj.matrix_world = transform @ obj.matrix_world
        before.extend(o for o in rig if o.type == "MESH")
        # Unbroken parts, such as the stone footings, remain in both views.
        after.extend(o for o in rig if o.type == "MESH" and not any(p.name in breaks for p in parents(o)))
        for obj in load(folder / (model + ".glb")):
            if obj.type == "MESH":
                apply_pose(obj, poses[obj.name])
                after.append(obj)
    bpy.context.view_layer.update()
    points = corners(before + after)
    view = Vector((-1, 8, 3.3)).normalized() if number == 3 else Vector((1, -6, 9)).normalized()
    camera.rotation_euler = (-view).to_track_quat("-Z", "Y").to_euler()
    rotation = camera.rotation_euler.to_quaternion()
    center, widths = Vector(), []
    for axis in (rotation @ Vector((1, 0, 0)), rotation @ Vector((0, 1, 0)), view):
        projected = [v.dot(axis) for v in points]
        center += axis * ((min(projected) + max(projected)) / 2)
        widths.append(max(projected) - min(projected))
    camera.location = center + view * 35
    camera.data.ortho_scale = 1.13 * max(widths[0], widths[1] * 1.6)
    bpy.ops.mesh.primitive_plane_add(size=160, location=(0, 0, -0.002))
    clay = bpy.data.materials.new("salt flat")
    clay.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = (0.67, 0.62, 0.52, 1)
    bpy.context.object.data.materials.append(clay)
    for title, group in [("before", before), ("after", after)]:
        for obj in set(before + after):
            obj.hide_render = obj not in group
        scene.render.filepath = str(ROOT / f"assets/fracture/{case}-{title}.webp")
        bpy.ops.render.render(write_still=True)


def rope_faces():
    # Show the actual two tail meshes head-on under identical raking light.
    scene, camera = studio(key=(2, -4, 3))
    scene.render.film_transparent = False
    scene.render.resolution_x, scene.render.resolution_y = 900, 380
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.quality = 95
    nodes = load(ROOT / "public/assets/pieces/beacon-tower.glb")
    direction = Vector((0.25, -0.85, 0.48)).normalized()
    for obj in nodes:
        if obj.type != "MESH":
            continue
        if obj.name not in ("guySW-tail", "guySE-tail"):
            obj.hide_render = True
            continue
        faces = [p for p in obj.data.polygons if obj.data.materials[p.material_index].get("inner")]
        area = sum(p.area for p in faces)
        center = sum((p.center * p.area for p in faces), Vector()) / area
        normal = sum((p.normal * p.area for p in faces), Vector()).normalized()
        obj.rotation_mode = "QUATERNION"
        obj.rotation_quaternion = normal.rotation_difference(direction)
        # Each fore-end points towards the lens. The viewer sees the rim and the side together.
        x = -0.065 if obj.name == "guySW-tail" else 0.065
        obj.location = Vector((x, 0, 0)) - obj.rotation_quaternion @ center
    camera.location = (0, -2.0, 0.12)
    camera.rotation_euler = (-camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.ortho_scale = 0.26
    scene.render.filepath = str(ROOT / "assets/fracture/case3-rope-faces.webp")
    bpy.ops.render.render(write_still=True)


def parents(obj):
    while obj.parent:
        obj = obj.parent
        yield obj


if __name__ == "__main__":
    for number in map(int, sys.argv[sys.argv.index("--") + 1 :]):
        render(number)
        if number == 3:
            rope_faces()
