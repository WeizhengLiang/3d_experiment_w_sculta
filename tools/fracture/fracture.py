"""blender -b --python-exit-code 1 -P tools/fracture/fracture.py"""
import json
import math
import re
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import bmesh
import bpy
from mathutils import Quaternion, Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True
from voronoi import cell

# Coordinates in the bounding box of each intact member, in Blender's Z-up
# asset space. The asymmetric sites avoid a regular, sawtooth-looking seam.
CROSS_BEAM = [(0.15, 0.50, 0.505), (0.51, 0.496, 0.499), (0.87, 0.505, 0.504)]
UPRIGHT = [(0.48, 0.46, 0.22), (0.51, 0.54, 0.81)]
WALL = [(0.50, y, z) for z in (0.26, 0.74) for y in (0.25, 0.75)]
PAIR = [(0.5, 0.5, 0.25), (0.5, 0.5, 0.75)]
BACK = [(y, x, z) for x, y, z in WALL]
# Part, release tick, surface material and fracture sites.
MEMBERS = [
    ('boltPlate', 820, 'metal', [(0.39, 0.49, 0.24), (0.63, 0.54, 0.78)]),
    ('keeperBolt', 820, 'metal', [(0.30, 0.40, 0.42), (0.70, 0.55, 0.49), (0.44, 0.63, 0.80)]),
    ('lowerPin', 844, 'metal', PAIR),
    ('mainBeam', 843, 'wood', CROSS_BEAM),
    ('postEast', 844, 'wood', UPRIGHT), ('postWest', 844, 'wood', UPRIGHT),
    ('braceEast', 846, 'wood', PAIR), ('braceWest', 846, 'wood', PAIR),
    ('kingPost', 846, 'wood', PAIR),
    ('wallWest', 850, 'clay', WALL), ('wallEast', 852, 'clay', WALL),
    ('windowStile', 852, 'wood', PAIR), ('windowSill', 852, 'wood', [(0.5, 0.25, 0.5), (0.5, 0.75, 0.5)]),
    ('wallBack', 854, 'clay', BACK),
    ('roof', 856, 'metal', []),
]


def bounds(points):
    return tuple(Vector([fn(p[i] for p in points) for i in range(3)]) for fn in (min, max))


def mesh_object(name, mesh):
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def world_mesh(obj):
    mesh = obj.data.copy()
    mesh.transform(obj.matrix_world)
    # GLB normal/material seams split positions. Boolean operands are solids.
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-6)
    bm.to_mesh(mesh)
    bm.free()
    return mesh


def inner_material(kind, exterior):
    name = kind + '.inner'
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    if kind == 'metal' and 'blackened iron' in bpy.data.materials:
        exterior = bpy.data.materials['blackened iron']  # Fresh iron under the rust and patina.
    color = exterior.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value
    material = bpy.data.materials.new(name)
    if bpy.app.version < (5, 0, 0):
        material.use_nodes = True
    shader = material.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = [c * 0.52 for c in color[:3]] + [1]
    shader.inputs['Roughness'].default_value = 0.96
    material['kind'] = kind
    material['inner'] = True
    return material


def snapped(mesh, sites, kind):
    lo, hi = bounds([v.co for v in mesh.vertices])
    inner = inner_material(kind, mesh.materials[0])
    mesh.materials.append(inner)
    points = list(map(Vector, sites))
    for index in range(len(points)):
        vertices, faces = cell(points, index, hi - lo)
        cutter_mesh = bpy.data.meshes.new('Voronoi cell')
        cutter_mesh.from_pydata([lo + v * (hi - lo) for v in vertices], [], faces)
        cutter_mesh.materials.append(inner)
        cutter = mesh_object('cutter', cutter_mesh)
        obj = mesh_object('shard', mesh.copy())
        mod = obj.modifiers.new('Intersect closed cell', 'BOOLEAN')
        mod.operation, mod.solver, mod.object = 'INTERSECT', 'EXACT', cutter
        mod.use_self = True  # Quantized bevels on the window opening touch each other.
        mod.material_mode = 'TRANSFER'
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.data.objects.remove(cutter, do_unlink=True)
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        # Collapse sub-quantization slivers where adjacent bevel triangles meet.
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=0.00009)
        if any(not e.is_manifold for e in bm.edges):
            raise ValueError(f'Open cell in {mesh.name}, cell {index}')
        bm.to_mesh(obj.data)
        bm.free()
        if not any(obj.data.materials[f.material_index] == inner for f in obj.data.polygons):
            raise ValueError(f'Empty fracture surface in {mesh.name}, cell {index}')
        yield obj


def join(parts):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    return parts[0]


def roof_panels(source, temp):
    # Feed the shipped, quantized skin to Sculta. Keep the folded seams and
    # the wooden ridge cap from the same GLB attached to their parent panel.
    skin = world_mesh(source['roofSkin'])
    obj_text = ['v ' + ' '.join(map(str, v.co)) for v in skin.vertices]
    obj_text += ['f ' + ' '.join(str(i + 1) for i in f.vertices) for f in skin.polygons]
    obj_file = temp / 'roofSkin.obj'
    obj_file.write_text('\n'.join(obj_text) + '\n')
    cut_file = temp / 'sheets.glb'
    subprocess.run(['node', HERE / 'cut.mjs', obj_file, ROOT / 'assets/fracture/roof.sculta', cut_file], check=True)
    bpy.ops.import_scene.gltf(filepath=str(cut_file))
    panels = [bpy.data.objects[name] for name in ('westSheet', 'eastSheet')]
    outer = skin.materials[0]
    for i, panel in enumerate(panels):
        mesh = world_mesh(panel)
        mesh.materials.clear()
        mesh.materials.append(outer)
        mesh.materials.append(inner_material('metal', outer))
        for f in mesh.polygons:
            f.material_index = int(all(abs(mesh.vertices[j].co.x) < 0.00002 for j in f.vertices))
        if not any(f.material_index for f in mesh.polygons):
            raise ValueError('Sculta cap missing from ' + panel.name)
        obj = mesh_object('sheet', mesh)
        details = ['westSeams', 'ridgeCap'] if i == 0 else ['eastSeams']
        yield join([obj] + [mesh_object(name + '-trim', world_mesh(source[name])) for name in details])


def triangles(mesh):
    mesh.calc_loop_triangles()
    return [[list(v.co) for v in mesh.vertices], [list(t.vertices) for t in mesh.loop_triangles],
            [t.material_index for t in mesh.loop_triangles]]


def center_piece(obj, piece_id, tilt, geometry):
    mesh = bpy.data.meshes.new(piece_id)
    for mat in obj.data.materials:
        mesh.materials.append(mat)
    points, faces, materials = geometry['mesh']
    mesh.from_pydata(points, [], faces)
    for face, index in zip(mesh.polygons, materials):
        face.material_index = index
    obj.data = mesh
    rot = Quaternion((0, 1, 0), math.radians(tilt))
    coords = [rot.inverted() @ v.co for v in mesh.vertices]
    lo, hi = bounds(coords)
    mid, half = (lo + hi) * 0.5, (hi - lo) * 0.5

    def local_hull(points):
        values = []
        for point in points:
            x, y, z = rot.inverted() @ Vector(point) - mid
            values.extend((x, z, -y))
        return values

    for vertex, co in zip(obj.data.vertices, coords):
        vertex.co = co - mid
    obj.name = obj.data.name = piece_id
    obj.location = rot @ mid
    obj.rotation_mode, obj.rotation_quaternion = 'QUATERNION', rot
    obj.data.update()
    inner_faces = set()
    for f in obj.data.polygons:
        if obj.data.materials[f.material_index].get('inner'):
            x, y, z = f.normal
            normal = (x, z, -y)
            axis = max(range(3), key=lambda a: abs(normal[a]))
            inner_faces.add(2 * axis + int(normal[axis] < 0))
    x, y, z = obj.location
    dx, dy, dz = half
    return dict(id=piece_id, halfExtents=[dx, dz, dy], innerFaces=sorted(inner_faces),
                hulls=[local_hull(h) for h in geometry['hulls']],
                pose=[x, z, -y, rot.x, rot.z, -rot.y, rot.w])


def write_scene(path, scene):
    # Keep each point cloud on one line so individual hull changes can be reviewed.
    encoded = json.dumps(scene, indent=2, allow_nan=False)
    encoded = re.sub(r'\[\s+(-?[0-9][0-9eE+.,\s-]*)\]', lambda m: '[' + ' '.join(m[1].split()) + ']', encoded)
    path.write_text(encoded + '\n')


def pump_house_case():
    # The checked-in case fixture supplies preview weather until content lands.
    for path in sorted((ROOT / 'content/cases').glob('*.json')):
        case = json.loads(path.read_text())
        if case['id'] == 'pump-house' or case['dioramaId'] == 'pump-house':
            return case
    return json.loads((ROOT / 'tests/fixtures/pump-house.json').read_text())


def build(temp, pieces_path, scene_path):
    case = pump_house_case()
    storm = case['storm']
    bpy.ops.wm.read_factory_settings(use_empty=True)
    # Blender 4.2 cannot read EXT_meshopt_compression. Decode a temporary
    # copy with the same pinned tool that produced the shipped GLB.
    model = ROOT / 'public/assets/models/pump-house.glb'
    subprocess.run([ROOT / 'node_modules/.bin/gltf-transform', 'dequantize', model, temp / 'intact.glb'], check=True)
    bpy.ops.import_scene.gltf(filepath=str(temp / 'intact.glb'))
    source = {obj.name: obj for obj in bpy.context.scene.objects}
    sources = {name: triangles(world_mesh(obj)) for name, obj in source.items() if obj.type == 'MESH'}
    broken = {obj.name for name, *_ in MEMBERS for obj in [source[name], *source[name].children_recursive]}
    static = sorted(sources.keys() - broken)
    raw, pending, pieces, groups = {}, {}, [], []
    for name, frame, kind, sites in MEMBERS:
        tilt = {'braceEast': -48, 'braceWest': 48}.get(name, 0)
        if name == 'roof':
            shards = roof_panels(source, temp)
        else:
            mesh = world_mesh(source[name])
            # Cut a diagonal timber across the grain in its own box frame.
            rotation = Quaternion((0, 1, 0), math.radians(tilt)).to_matrix().to_4x4()
            mesh.transform(rotation.inverted())
            shards = snapped(mesh, sites, kind)
        raw[name], pending[name] = {}, []
        for i, shard in enumerate(shards):
            if name == 'roof':
                tilt = -24.85 if i == 0 else 24.85
            else:
                shard.data.transform(rotation)
            piece_id = f'{name}-{i+1:02}'
            raw[name][piece_id] = triangles(shard.data)
            pending[name].append((shard, piece_id, tilt))
            pieces.append(shard)
    src, dst = temp / 'meshes.json', temp / 'partition.json'
    scenery = temp / 'scenery.json'
    subprocess.run(['node', HERE / 'scenery.mjs', scenery], check=True)
    src.write_text(json.dumps(dict(sources=sources, static=static, groups=raw,
                                   scenery=json.loads(scenery.read_text()))))
    subprocess.run(['uv', 'run', '--script', HERE / 'hulls.py', src, dst], check=True)
    geometry = json.loads(dst.read_text())
    for name, frame, kind, *_ in MEMBERS:
        shards = [center_piece(obj, piece_id, tilt, geometry['pieces'][piece_id])
                 for obj, piece_id, tilt in pending[name]]
        groups.append(dict(objectId=name, breakFrame=frame, material=kind,
                           kind='cut' if name == 'roof' else 'snap', pieces=shards, jointVolume=geometry['jointVolumes'][name]))
    bpy.ops.object.select_all(action='DESELECT')
    for piece in pieces:
        piece.select_set(True)
    wind = dict(seed=case['id'], direction=storm['windDir'], intensity=storm['strength'],
                startFrame=835, endFrame=1000)
    solids = [dict(id=name, hulls=[[value for x, y, z in hull for value in (x, z, -y)] for hull in hulls])
              for name, hulls in geometry['solids'].items()]
    scene = dict(solids=solids + geometry['scenery'], frameCount=round(storm['durationS'] * 60), wind=wind, breaks=groups)
    bake = temp / 'case1.json'
    write_scene(bake, scene)
    glb = temp / 'pump-house.glb'
    bpy.ops.export_scene.gltf(filepath=str(glb), export_format='GLB', use_selection=True, export_extras=True)
    glb.replace(pieces_path)
    bake.replace(scene_path)


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    output_dir = Path(args[0]) if args else ROOT / 'public/assets/pieces'
    scene_dir = output_dir if args else ROOT / 'assets/bake'
    output_dir.mkdir(parents=True, exist_ok=True)
    scene_dir.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix='.fracture-', dir=output_dir) as directory:
        build(Path(directory), output_dir / 'pump-house.glb', scene_dir / 'case1.json')
