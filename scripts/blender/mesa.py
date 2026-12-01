"""
The mesa and its silver mine, built in Blender headless:
  blender --background --factory-startup --python scripts/blender/mesa.py -- [--preview DIR]

Layout comes from src/map/mesa.json (shared with the game). The rock is a closed solid made from a height function:
a flat top with uneven strata, near-vertical cliffs, a talus apron at the foot. Booleans then cut the mine into it
(arched adits and a domed chamber at ground level) and a trail into the cliff face that winds up to the top.
Outputs public/models/kit/mesa.glb (mesh `mesa` to draw, lighter `mesa_col` for collision) and
src/map/mesa_nav.json (which 0.5 m ground cells are rock, for the bots' navigation).

Axes: game (x, y, z) is Blender (x, -z, y).
"""
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

GAME = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
PREVIEW = ARGS[ARGS.index('--preview') + 1] if '--preview' in ARGS else None
L = json.load(open(os.path.join(GAME, 'src', 'map', 'mesa.json'), encoding='utf8'))
CX, CZ = L['center']
H = L['height']
SPAN = 46.0  # metres of ground the height field covers, centred on the mesa
STEP = 0.4
TALUS = 1.9  # height of the scree apron where it meets the cliff foot


def g2b(x, z, y=0.0):
    return (x, -z, y)


def radius_at(theta):
    """Cliff-top edge radius in a direction: lumpy, so the mesa isn't a cylinder."""
    return L['radius'] + 1.6 * math.sin(3 * theta + 1.0) + 0.9 * math.sin(7 * theta + 2.0) + 0.5 * math.sin(13 * theta + 0.3)


def height_at(x, z):
    dx, dz = x - CX, z - CZ
    d = math.hypot(dx, dz)
    th = math.atan2(dz, dx)
    r = radius_at(th)
    top = H + 0.35 * math.sin(dx * 0.31 + dz * 0.17) + 0.25 * math.sin(dx * 0.11 - dz * 0.27)
    if d <= r - 4:
        return top
    toe = TALUS + 0.15 * math.sin(th * 9)
    if d <= r:
        t = (d - (r - 4)) / 4
        h = toe + (top - toe) * (1 - t ** 1.6)
        # strata: harder bands stand out as small ledges on the cliff (fading out at the toe, so it meets the talus)
        return h + 0.22 * math.sin(h * 2.3 + th * 2) * min(1.0, (h - toe) / 1.5)
    if d <= r + 3.5:
        u = 1 - (d - r) / 3.5
        return toe * u * u
    return -0.4


def heightfield_solid():
    """Closed mesh: the height field on top, walls down its border, a floor at -1."""
    n = int(SPAN / STEP)
    bm = bmesh.new()
    grid = []
    for j in range(n + 1):
        row = []
        for i in range(n + 1):
            x = CX - SPAN / 2 + i * STEP
            z = CZ - SPAN / 2 + j * STEP
            row.append(bm.verts.new(g2b(x, z, height_at(x, z))))
        grid.append(row)
    for j in range(n):
        for i in range(n):
            bm.faces.new([grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]])
    # border loop and a floor, so the shape is watertight for the booleans
    loop = [grid[0][i] for i in range(n + 1)] + [grid[j][n] for j in range(1, n + 1)] + \
           [grid[n][i] for i in range(n - 1, -1, -1)] + [grid[j][0] for j in range(n - 1, 0, -1)]
    low = [bm.verts.new((v.co.x, v.co.y, -1.0)) for v in loop]
    for k in range(len(loop)):
        a, b = loop[k], loop[(k + 1) % len(loop)]
        c, e = low[(k + 1) % len(low)], low[k]
        bm.faces.new([b, a, e, c])
    bm.faces.new(low)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('mesa')
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new('mesa', me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def sweep(name, centre_line, profile):
    """Closed tube: `profile` (u across, v up) placed at each point of `centre_line` [(x, z, y_floor)], u turned
    across the direction of travel."""
    bm = bmesh.new()
    rings = []
    for k, (x, z, y) in enumerate(centre_line):
        a = centre_line[max(0, k - 1)]
        b = centre_line[min(len(centre_line) - 1, k + 1)]
        dx, dz = b[0] - a[0], b[1] - a[1]
        ln = math.hypot(dx, dz) or 1.0
        ux, uz = -dz / ln, dx / ln
        rings.append([bm.verts.new(g2b(x + ux * u, z + uz * u, y + v)) for u, v in profile])
    n = len(profile)
    for k in range(len(rings) - 1):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new([rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]])
    bm.faces.new(rings[0])
    bm.faces.new(list(reversed(rings[-1])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def arch_profile(w, h):
    """Adit cross-section: straight walls, a round top; the floor a little below ground."""
    pts = [(-w / 2, -0.05), (w / 2, -0.05), (w / 2, h - w / 2)]
    for k in range(1, 8):
        a = math.pi * k / 8
        pts.append((w / 2 * math.cos(a), h - w / 2 + w / 2 * math.sin(a)))
    pts.append((-w / 2, h - w / 2))
    return pts


def subtract(target, cutter):
    m = target.modifiers.new('cut', 'BOOLEAN')
    m.operation = 'DIFFERENCE'
    m.solver = 'EXACT'
    # earlier cuts leave tiny slivers on the rock; tolerate them rather than give up on the whole mesh
    m.use_hole_tolerant = True
    m.object = cutter
    bpy.context.view_layer.objects.active = target
    bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.data.objects.remove(cutter, do_unlink=True)


def densify(points, step=0.6):
    out = []
    for (x0, z0), (x1, z1) in zip(points[:-1], points[1:]):
        n = max(1, int(math.hypot(x1 - x0, z1 - z0) / step))
        out += [(x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n) for k in range(n)]
    out.append(tuple(points[-1]))
    return out


def trail_line():
    """Centre line of the cliff trail: in from the foot, winding round the cliff face to the top."""
    tr = L['trail']
    a0, a1 = math.radians(tr['fromDeg']), math.radians(tr['toDeg'])
    pts = []
    n = 120
    for k in range(n + 1):
        t = k / n
        th = a0 + (a1 - a0) * t
        y = H * min(1.0, max(0.0, (t - 0.05) / 0.89))
        # the cliff leans back (height_at: a 4 m band, h = toe + (top - toe)(1 - s^1.6)), so the trail moves in as it
        # climbs: always cut where the rock stands at least 2 m above the trail floor, never out in the air
        f = min(1.0, max(0.0, (y + 2.0 - TALUS) / (H - TALUS)))
        r = radius_at(th) - max(2.2, 4.0 - 4.0 * (1.0 - f) ** (1 / 1.6))
        r += 5.5 * max(0.0, 1 - t / 0.08)  # start out on the flat, walk in to the cliff
        r -= 4.5 * max(0.0, (t - 0.94) / 0.06)  # and step up onto the top at the end
        pts.append((CX + r * math.cos(th), CZ + r * math.sin(th), y))
    return pts


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mesa = heightfield_solid()
    w, h = L['tunnelWidth'], L['tunnelHeight']
    for t in L['tunnels']:
        line = [(x, z, 0.0) for x, z in densify(t['points'])]
        subtract(mesa, sweep(t['name'], line, arch_profile(w, h)))
    ch = L['chamber']
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=ch['radius'], depth=h + 0.1, location=g2b(*ch['center'], h / 2 - 0.05))
    subtract(mesa, bpy.context.active_object)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=12, radius=1, location=g2b(*ch['center'], h - 0.2))
    dome = bpy.context.active_object
    dome.scale = (ch['radius'], ch['radius'], ch['height'] - h + 0.4)
    bpy.ops.object.transform_apply(scale=True)
    subtract(mesa, dome)
    tw = L['trail']['width']
    # open to the sky: everything above the trail floor in its band goes, leaving a shelf cut into the cliff
    subtract(mesa, sweep('trail', trail_line(), [(-tw / 2, 0.0), (tw / 2, 0.0), (tw / 2, H + 8.0), (-tw / 2, H + 8.0)]))
    # visual mesh: drop flat-area detail and smooth the rock; collision: a lighter copy
    bpy.context.view_layer.objects.active = mesa
    mesa.select_set(True)
    dec = mesa.modifiers.new('dec', 'DECIMATE')
    dec.decimate_type = 'DISSOLVE'
    dec.angle_limit = math.radians(2.5)
    bpy.ops.object.modifier_apply(modifier=dec.name)
    bpy.ops.object.shade_auto_smooth(angle=math.radians(38))
    col = mesa.copy()
    col.data = mesa.data.copy()
    col.name = 'mesa_col'
    col.data.name = 'mesa_col'
    bpy.context.scene.collection.objects.link(col)
    bpy.context.view_layer.objects.active = col
    dc = col.modifiers.new('dc', 'DECIMATE')
    dc.ratio = 0.45
    bpy.ops.object.modifier_apply(modifier=dc.name)
    print('TRIS', len(mesa.data.polygons), len(col.data.polygons))
    nav(mesa)
    out = os.path.join(GAME, 'public', 'models', 'kit', 'mesa.glb')
    for o in bpy.data.objects:
        o.select_set(o in (mesa, col))
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_materials='NONE', export_normals=True)
    print('EXPORTED', out, os.path.getsize(out))
    if PREVIEW:
        preview(col)


def nav(mesa):
    """Ground cells (0.5 m) whose centre at 1 m up is inside the rock: the bots treat them as walls."""
    dg = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(mesa, dg)
    cell = 0.5
    x0, z0 = CX - SPAN / 2, CZ - SPAN / 2
    n = int(SPAN / cell)
    runs = []
    for j in range(n):
        z = z0 + (j + 0.5) * cell
        start = None
        for i in range(n + 1):
            inside = False
            if i < n:
                x = x0 + (i + 0.5) * cell
                o = Vector(g2b(x, z, 1.0))
                hits = 0
                for _ in range(40):
                    loc, _nrm, _idx, _d = bvh.ray_cast(o, Vector((0, 0, 1)))
                    if loc is None:
                        break
                    hits += 1
                    o = loc + Vector((0, 0, 1e-3))
                inside = hits % 2 == 1
            if inside and start is None:
                start = i
            if not inside and start is not None:
                runs.append([j, start, i - 1])
                start = None
    data = {'cell': cell, 'x0': x0, 'z0': z0, 'runs': runs}
    path = os.path.join(GAME, 'src', 'map', 'mesa_nav.json')
    json.dump(data, open(path, 'w', encoding='utf8'), separators=(',', ':'))
    print('NAV', len(runs), 'runs')


def preview(col):
    scene = bpy.context.scene
    col.hide_render = True
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    target = Vector(g2b(CX, CZ, 5))
    for name, (ox, oz, oy) in (('mesa_se.png', (34, -30, 20)), ('mesa_sw.png', (-14, 40, 16)), ('mesa_top.png', (0.1, 0.1, 75))):
        cam.location = Vector(g2b(CX + ox, CZ + oz, oy))
        cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = 30
        scene.render.engine = 'BLENDER_WORKBENCH'
        scene.display.shading.light = 'STUDIO'
        scene.render.resolution_x = 800
        scene.render.resolution_y = 600
        scene.render.filepath = os.path.join(PREVIEW, name)
        bpy.ops.render.render(write_still=True)


main()
