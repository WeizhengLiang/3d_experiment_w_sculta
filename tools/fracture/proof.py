"""Render the shipped meshes, their fracture surfaces and their actual last sample."""
import json
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
from mathutils import Quaternion, Vector

ROOT = Path(__file__).resolve().parents[2]
FRONT = Vector((3, -8, 4)).normalized()


def corners(objects):
    return [obj.matrix_world @ v.co for obj in objects for v in obj.data.vertices]


def frame(points):
    rotation = (-FRONT).to_track_quat('-Z', 'Y')
    center = Vector()
    spans = []
    for axis in (rotation @ Vector((1, 0, 0)), rotation @ Vector((0, 1, 0)), FRONT):
        values = [p.dot(axis) for p in points]
        center += (min(values) + max(values)) * 0.5 * axis
        spans.append(max(values) - min(values))
    return center, max(spans[0], spans[1] * 1.65) * 1.1


def apply_pose(obj, pose):
    x, y, z, qx, qy, qz, qw = pose
    obj.location = (x, -z, y)
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = Quaternion((qw, qx, -qz, qy))


def studio(key=(-3, -5, 7)):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 12
    scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.render.resolution_percentage = 100
    scene.world = bpy.data.worlds.new('Sky')
    scene.world.color = (0.32, 0.32, 0.32)
    scene.camera = camera = bpy.data.objects.new('Camera', bpy.data.cameras.new('Proof'))
    scene.collection.objects.link(camera)
    camera.data.type = 'ORTHO'
    camera.rotation_euler = (-FRONT).to_track_quat('-Z', 'Y').to_euler()
    for direction, energy, angle in [(key, 3.2, 18), ((4, 1, 5), 1.5, 32)]:
        bpy.ops.object.light_add(type='SUN')
        sun = bpy.context.object
        sun.rotation_euler = (-Vector(direction)).to_track_quat('-Z', 'Y').to_euler()
        sun.data.energy = energy
        sun.data.angle = angle * 0.0174533

    camera.data.clip_start = 0.001
    return scene, camera


def face_comparison(before, after, temp):
    # The same world-space crop, lights and lens on both revisions.
    for revision, glb in [('before', before), ('after', after)]:
        scene, camera = studio(key=(2.5, -4, 5))
        # Fill the opposite-facing ridge with grazing light to show its flat cap.
        bpy.ops.object.light_add(type='SUN')
        fill = bpy.context.object
        fill.rotation_euler = Vector((4, 2, -3)).to_track_quat('-Z', 'Y').to_euler()
        fill.data.energy = 1.8
        bpy.ops.import_scene.gltf(filepath=str(glb))
        for label, name, target, direction, width in [
                ('snap', 'mainBeam-01', (-0.83, -1.48, 2.55), (1, -0.58, 0.42), 0.86),
                ('cut', 'roof-02', (0, -1.52, 3.69), (-1, -0.68, 0.48), 0.86)]:
            for obj in scene.objects:
                if obj.type == 'MESH':
                    obj.hide_render = obj.name != name
            view = Vector(direction).normalized()
            camera.location = Vector(target) + view * 3
            camera.rotation_euler = (-view).to_track_quat('-Z', 'Y').to_euler()
            camera.data.ortho_scale = width
            scene.render.resolution_x, scene.render.resolution_y = 560, 360
            scene.render.filepath = str(temp / f'{revision}-{label}.png')
            bpy.ops.render.render(write_still=True)
    subprocess.run(['node', ROOT / 'tools/fracture/sheets.mjs', temp, 'faces'], check=True)


def render_proof(temp):
    scene, camera = studio()
    intact = temp / 'intact.glb'
    subprocess.run([ROOT / 'node_modules/.bin/gltf-transform', 'dequantize',
                    ROOT / 'public/assets/models/pump-house.glb', intact], check=True)
    bpy.ops.import_scene.gltf(filepath=str(intact))
    original = {o.name: o for o in scene.objects}
    bpy.ops.import_scene.gltf(filepath=str(ROOT / 'public/assets/pieces/pump-house.glb'))
    objects = [o for o in scene.objects if o.type == 'MESH']
    track = json.loads((ROOT / 'public/assets/tracks/case1.json').read_text())
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -0.002))
    ground = bpy.context.object
    ground.is_shadow_catcher = True

    def shot(name, visible, framing=None, wide=False):
        ground.hide_render = not wide
        bpy.context.view_layer.update()
        for obj in objects:
            obj.hide_render = obj not in visible
        target, width = framing or frame(corners(visible))
        camera.data.ortho_scale = width
        camera.data.clip_start = 0.001
        camera.location = target + FRONT * max(3, width * 2)
        scene.render.resolution_x, scene.render.resolution_y = (990, 600) if wide else (330, 200)
        scene.render.filepath = str(temp / (name + '.png'))
        bpy.ops.render.render(write_still=True)

    before = {o for o in original.values() if o.type == 'MESH'}
    static = before.copy()
    pieces = []
    for group in track['breaks']:
        source = original[group['objectId']]
        static.difference_update([source, *source.children_recursive])
        for piece in group['pieces']:
            obj = scene.objects[piece['id']]
            apply_pose(obj, piece['frames'][-1])
            pieces.append(obj)
    bpy.context.view_layer.update()
    framing = frame(corners(before.union(pieces)))
    shot('intact', before, framing, True)
    shot('settled', static.union(pieces), framing, True)
    for group in track['breaks']:
        name = group['objectId']
        source = original[name]
        intact = {o for o in [source, *source.children_recursive] if o.type == 'MESH'}
        shards = [scene.objects[p['id']] for p in group['pieces']]
        shot(name + '-intact', intact)
        shot(name + '-settled', shards)
        if len(shards) > 1:
            for obj, piece in zip(shards, group['pieces']):
                apply_pose(obj, piece['frames'][0])
            center = sum((obj.location for obj in shards), Vector()) / len(shards)
            for obj in shards:
                obj.location = center + (obj.location - center) * 1.85
            shot(name + '-faces', shards)
    subprocess.run(['node', ROOT / 'tools/fracture/sheets.mjs', temp], check=True)


if __name__ == '__main__':
    with TemporaryDirectory() as directory:
        args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
        if args:
            before, after = map(Path, args)
            face_comparison(before.resolve(), after.resolve(), Path(directory))
        else:
            render_proof(Path(directory))
