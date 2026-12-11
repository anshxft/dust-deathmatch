"""
Modern snow-town models, made in Blender headless:
  blender --background --factory-startup --python scripts/blender/modern.py -- [--preview DIR]

Exports public/models/modern/{house_a,house_b,house_c,tree_bare_a,tree_bare_b}.glb.
Houses: two-storey suburban homes with a snow-covered gable roof, garage wing, big windows, porch and chimney.
Origin is the centre of the footprint on the ground; the street side faces +z in the game (-y in Blender).
Trees are bare winter oaks: tapered trunk and recursively forking branches.
"""
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector

GAME = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(GAME, 'public', 'models', 'modern')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
PREVIEW = ARGS[ARGS.index('--preview') + 1] if '--preview' in ARGS else None
MATS = {}


def mat(name, rgb, rough=0.8, metal=0.0):
    if name not in MATS:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = (*rgb, 1)
        b.inputs['Roughness'].default_value = rough
        b.inputs['Metallic'].default_value = metal
        MATS[name] = m
    return MATS[name]


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()


def mesh(name, verts, faces, m):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = False
    return ob


def box(name, x0, x1, y0, y1, z0, z1, m):
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return mesh(name, v, f, m)


def gable(name, x0, x1, y0, y1, z0, rise, over, m):
    """Prism roof, ridge along x, with an eave overhang."""
    x0, x1, y0, y1 = x0 - over, x1 + over, y0 - over, y1 + over
    ym = (y0 + y1) / 2
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, ym, z0 + rise), (x1, ym, z0 + rise)]
    f = [(0, 1, 5, 4), (3, 4, 5, 2), (0, 4, 3), (1, 2, 5), (0, 3, 2, 1)]
    return mesh(name, v, f, m)


def window(parts, cx, y, zc, w, h, frame, glass):
    parts.append(box('frame', cx - w / 2 - 0.08, cx + w / 2 + 0.08, y - 0.1, y, zc - h / 2 - 0.08, zc + h / 2 + 0.08, frame))
    parts.append(box('glass', cx - w / 2, cx + w / 2, y - 0.13, y - 0.1, zc - h / 2, zc + h / 2, glass))
    parts.append(box('mullion', cx - 0.03, cx + 0.03, y - 0.16, y - 0.13, zc - h / 2, zc + h / 2, frame))


def house(wall_rgb, trim_rgb, garage_left):
    reset()
    wall = mat('wall', wall_rgb, 0.9)
    trim = mat('trim', trim_rgb, 0.7)
    glass = mat('glass', (0.07, 0.11, 0.16), 0.08, 0.3)
    snow = mat('snow', (0.93, 0.96, 1.0), 0.95)
    dark = mat('dark', (0.12, 0.13, 0.15), 0.6)
    brick = mat('brick', (0.42, 0.2, 0.16), 0.95)
    door = mat('door', (0.18, 0.2, 0.24), 0.5)
    W, D, H1, H2 = 9.0, 8.0, 3.0, 2.8  # main block
    parts = []
    gx = -1 if garage_left else 1
    parts.append(box('body', -W / 2, W / 2, -D / 2, D / 2, 0, H1 + H2, wall))
    parts.append(box('belt', -W / 2 - 0.05, W / 2 + 0.05, -D / 2 - 0.05, D / 2 + 0.05, H1 - 0.12, H1 + 0.12, trim))
    parts.append(box('plinth', -W / 2 - 0.04, W / 2 + 0.04, -D / 2 - 0.04, D / 2 + 0.04, 0, 0.45, dark))
    parts.append(gable('roof_edge', -W / 2, W / 2, -D / 2, D / 2, H1 + H2 - 0.18, 2.4, 0.72, dark))
    parts.append(gable('roof', -W / 2, W / 2, -D / 2, D / 2, H1 + H2, 2.4, 0.7, snow))
    # garage wing
    gw, gd, gh = 5.2, 6.4, 3.1
    x0 = gx * (W / 2 + gw / 2)
    gy0 = -D / 2 - 0.6
    parts.append(box('garage', x0 - gw / 2, x0 + gw / 2, gy0, gy0 + gd, 0, gh, wall))
    parts.append(gable('garage_roof', x0 - gw / 2, x0 + gw / 2, gy0, gy0 + gd, gh, 1.2, 0.6, snow))
    parts.append(box('garage_door', x0 - 2.2, x0 + 2.2, gy0 - 0.06, gy0, 0.05, 2.35, trim))
    for k in range(4):
        parts.append(box('garage_rib', x0 - 2.1, x0 + 2.1, gy0 - 0.1, gy0 - 0.06, 0.4 + k * 0.55, 0.5 + k * 0.55, dark))
    yf = -D / 2
    for cx in (-2.8, 2.8):
        window(parts, cx, yf, 1.6, 1.8, 1.6, trim, glass)
        window(parts, cx, yf, H1 + 1.5, 1.4, 1.4, trim, glass)
    window(parts, 0, yf, H1 + 1.5, 1.0, 1.4, trim, glass)
    for sx in (-W / 2, W / 2):
        s = 1 if sx > 0 else -1
        for cy in (-1.8, 1.8):
            parts.append(box('side_frame', min(sx, sx + s * 0.1), max(sx, sx + s * 0.1), cy - 0.8, cy + 0.8, 1.0, 2.6, trim))
            parts.append(box('side_glass', min(sx + s * 0.1, sx + s * 0.13), max(sx + s * 0.1, sx + s * 0.13), cy - 0.7, cy + 0.7, 1.1, 2.5, glass))
            parts.append(box('side_frame2', min(sx, sx + s * 0.1), max(sx, sx + s * 0.1), cy - 0.7, cy + 0.7, H1 + 0.7, H1 + 2.1, trim))
            parts.append(box('side_glass2', min(sx + s * 0.1, sx + s * 0.13), max(sx + s * 0.1, sx + s * 0.13), cy - 0.6, cy + 0.6, H1 + 0.8, H1 + 2.0, glass))
    parts.append(box('door', -0.55, 0.55, yf - 0.08, yf, 0.05, 2.25, door))
    parts.append(box('porch_slab', -1.6, 1.6, yf - 1.6, yf, 0, 0.18, dark))
    parts.append(box('porch_roof', -1.8, 1.8, yf - 1.8, yf, 2.75, 3.0, trim))
    parts.append(box('porch_snow', -1.8, 1.8, yf - 1.8, yf, 3.0, 3.18, snow))
    for cx in (-1.5, 1.5):
        parts.append(box('column', cx - 0.1, cx + 0.1, yf - 1.65, yf - 1.45, 0.18, 2.75, trim))
    cxm = -gx * 2.6
    parts.append(box('chimney', cxm - 0.45, cxm + 0.45, 0.4, 1.3, H1 + H2 - 1.0, H1 + H2 + 2.6, brick))
    parts.append(box('chimney_cap', cxm - 0.55, cxm + 0.55, 0.3, 1.4, H1 + H2 + 2.6, H1 + H2 + 2.75, snow))
    return parts


def branch(parts, bark, p, d, length, r, depth, rng):
    q = p + d * length
    r2 = r * (0.62 if depth > 0 else 0.3)
    bpy.ops.mesh.primitive_cone_add(vertices=7, radius1=r, radius2=r2, depth=length, end_fill_type='NOTHING')
    ob = bpy.context.active_object
    rot = Vector((0, 0, 1)).rotation_difference(d).to_matrix().to_4x4()
    ob.matrix_world = Matrix.Translation((p + q) / 2) @ rot
    ob.data.materials.append(bark)
    parts.append(ob)
    if depth == 0:
        return
    for _ in range(3 if depth > 1 else 4):
        axis = d.cross(Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-0.2, 0.6)))).normalized()
        nd = (d @ Matrix.Rotation(rng.uniform(0.5, 0.95), 3, axis) + Vector((0, 0, 0.12))).normalized()
        branch(parts, bark, q - d * length * rng.uniform(0.0, 0.5), nd, length * rng.uniform(0.7, 0.9), r2, depth - 1, rng)


def tree(seed, height):
    reset()
    bark = mat('bark', (0.2, 0.16, 0.13), 1.0)
    rng = random.Random(seed)
    parts = []
    branch(parts, bark, Vector((0, 0, 0)), Vector((rng.uniform(-0.05, 0.05), 0, 1)).normalized(), height * 0.32, 0.34 * height / 9, 4, rng)
    return parts


def merge_by_material(parts):
    """One mesh per material, so a house is a handful of draw calls and instances cleanly."""
    groups = {}
    for ob in parts:
        groups.setdefault(ob.data.materials[0].name, []).append(ob)
    out = []
    for key, obs in groups.items():
        bpy.ops.object.select_all(action='DESELECT')
        for ob in obs:
            ob.select_set(True)
        bpy.context.view_layer.objects.active = obs[0]
        bpy.ops.object.join()
        obs[0].name = key
        out.append(obs[0])
    return out


def export(name, parts):
    parts = merge_by_material(parts)
    bpy.ops.object.select_all(action='DESELECT')
    for ob in parts:
        ob.select_set(True)
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, name + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_materials='EXPORT', export_yup=True)
    print('EXPORTED', path, os.path.getsize(path))
    if PREVIEW:
        scene = bpy.context.scene
        scene.render.engine = 'BLENDER_EEVEE'
        scene.render.resolution_x, scene.render.resolution_y = 900, 600
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
        scene.collection.objects.link(cam)
        scene.camera = cam
        big = 'tree' not in name
        cam.location = (16, -20, 9) if big else (22, -22, 8)
        d = Vector((0, 0, 4 if big else 5.5)) - cam.location
        cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
        sun.data.energy = 4
        sun.rotation_euler = (math.radians(50), 0, math.radians(35))
        scene.collection.objects.link(sun)
        scene.world = bpy.data.worlds.new('w')
        scene.world.color = (0.7, 0.8, 0.95)
        scene.render.filepath = os.path.join(PREVIEW, name + '.png')
        bpy.ops.render.render(write_still=True)


export('house_a', house((0.9, 0.92, 0.94), (0.96, 0.96, 0.97), True))
export('house_b', house((0.42, 0.47, 0.53), (0.9, 0.92, 0.94), False))
export('house_c', house((0.82, 0.76, 0.65), (0.3, 0.32, 0.36), True))
export('tree_bare_a', tree(3, 10.0))
export('tree_bare_b', tree(11, 8.0))
