"""
The mesa and its silver mine, built in Blender headless:
  blender --background --factory-startup --python scripts/blender/mesa.py -- [--preview DIR]

Layout comes from src/map/mesa.json (shared with the game). The butte is a closed solid made from a height function
in the shape of a real desert mesa: a flat caprock, a near-vertical sandstone cliff cut by erosion gullies and
strata ledges, and a 32-degree scree slope (talus) down to the desert floor, strewn with fallen boulders. Booleans
then cut the mine into it - rough-hewn adits and a domed cavern at ground level - and a trail up the cliff face.

Every vertex of the rock carries baked shading the game uses: a colour (the sandstone strata, desert varnish
streaking down the cliff, red scree, a pale cap) and `_occl`, how much rock overhangs it (tunnels and the cavern
read as underground: darker, and textured as hewn rock instead of weathered cliff).

Outputs public/models/kit/mesa.glb (meshes `mesa` and `mesa_boulders` to draw, lighter `mesa_col` for collision)
and src/map/mesa_nav.json (which 0.5 m ground cells are rock, for the bots' navigation).

Axes: game (x, y, z) is Blender (x, -z, y).
"""
import json
import math
import os
import random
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
BAND = L['cliffBand']
HT = L['talusTop']
SLOPE = math.tan(math.radians(L['talusSlope']))
RUN = HT / SLOPE  # horizontal run of the talus from cliff foot to desert floor
STEP = 0.5
SPAN = 2 * (L['radius'] + 4 + BAND + RUN + 3)
VISUAL_TRIS = 90000
# underground floors are rock left 4 cm above the desert plane, so they draw as hewn rock, not sand
FLOOR = 0.04
COLLISION_TRIS = 32000
rng = random.Random(5)


def g2b(x, z, y=0.0):
    return (x, -z, y)


def radius_at(theta):
    """Caprock edge radius in a direction: a lumpy outline notched by erosion gullies (mesa.ts mirrors this)."""
    lumps = 2.4 * math.sin(3 * theta + 1.0) + 1.4 * math.sin(7 * theta + 2.0) + 0.7 * math.sin(13 * theta + 0.3)
    gully = 1.2 * max(0.0, math.sin(23 * theta + 0.7)) ** 6
    return L['radius'] + lumps - gully


def noise2(x, z):
    """Cheap smooth noise in [-1, 1] from a few sines (enough for rock texture at this scale)."""
    return (math.sin(x * 0.71 + z * 0.37) * 0.5 + math.sin(x * 1.93 - z * 1.41 + 1.3) * 0.3 + math.sin(-x * 3.7 + z * 4.1 + 0.4) * 0.2)


def height_at(x, z):
    dx, dz = x - CX, z - CZ
    d = math.hypot(dx, dz)
    th = math.atan2(dz, dx)
    r = radius_at(th)
    top = H + 0.45 * noise2(x * 0.2, z * 0.2)
    if d <= r:
        # caprock: nearly flat, slightly domed, a few shallow pans
        return top - 0.25 * (d / r) ** 4
    if d <= r + BAND:
        t = (d - r) / BAND
        h = HT + (top - HT) * (1 - t ** 2.2)
        # strata: harder beds stand out as ledges, softer ones are undercut; strongest mid-cliff
        return h + 0.4 * math.sin(h * 1.7 + 0.8 * math.sin(th * 3)) * math.sin(math.pi * min(1.0, t * 1.05))
    s = d - r - BAND
    if s <= RUN:
        return HT - s * SLOPE + 0.35 * noise2(x, z) * min(1.0, s / 2) * min(1.0, (RUN - s) / 2)
    # past the foot the slope runs on under the desert floor, so the grid never steps (no sawtooth at the toe)
    return max(-0.4, HT - s * SLOPE)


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


def sweep(name, centre_line, profile, rough=0.0):
    """Closed tube: `profile` (u across, v up) placed at each point of `centre_line` [(x, z, y_floor)], u turned
    across the direction of travel. `rough` pushes every point above the floor out by up to that much, varying
    smoothly along the tube: hand-hewn rock walls."""
    bm = bmesh.new()
    rings = []
    vc = max(v for _, v in profile) / 2
    for k, (x, z, y) in enumerate(centre_line):
        a = centre_line[max(0, k - 1)]
        b = centre_line[min(len(centre_line) - 1, k + 1)]
        dx, dz = b[0] - a[0], b[1] - a[1]
        ln = math.hypot(dx, dz) or 1.0
        ux, uz = -dz / ln, dx / ln
        ring = []
        for i, (u, v) in enumerate(profile):
            if rough and v > 0.05:
                n = Vector((u, v - vc))
                n = n.normalized() if n.length else n
                push = rough * (0.5 + 0.5 * noise2(k * 0.9 + i * 2.3, i * 1.7 - k * 0.4))
                u, v = u + n.x * push, v + n.y * push
            ring.append(bm.verts.new(g2b(x + ux * u, z + uz * u, y + v)))
        rings.append(ring)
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


def arch_profile(w, h, segs=10):
    """Adit cross-section: battered walls, a round crown; a rock floor just above the desert floor."""
    pts = [(-w / 2, FLOOR), (w / 2, FLOOR), (w / 2, h - w / 2)]
    for k in range(1, segs):
        a = math.pi * k / segs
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


def densify(points, step=0.5):
    out = []
    for (x0, z0), (x1, z1) in zip(points[:-1], points[1:]):
        n = max(1, int(math.hypot(x1 - x0, z1 - z0) / step))
        out += [(x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n) for k in range(n)]
    out.append(tuple(points[-1]))
    return out


def cavern():
    """Irregular domed cavern: a lumpy ellipsoid, its floor flattened just above ground (a rock floor)."""
    ch = L['chamber']
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4, radius=1, location=(0, 0, 0))
    ob = bpy.context.active_object
    for v in ob.data.vertices:
        d = v.co.normalized()
        bump = 1 + 0.12 * math.sin(d.x * 5.1 + d.y * 3.3) + 0.08 * math.sin(d.y * 7.7 - d.z * 6.1) + 0.05 * math.sin(d.z * 13 + d.x * 11)
        x, y, z = d.x * ch['radius'] * bump, d.y * ch['radius'] * bump, d.z * ch['height'] * bump
        v.co = (x, y, max(z, FLOOR))
    ob.location = g2b(*ch['center'], 0.0)
    bpy.ops.object.transform_apply(location=True)
    return ob


def trail_line():
    """Centre line of the cliff trail: up the talus to the cliff foot, then a shelf cut round the cliff face to the
    top. The cliff leans back, so the shelf moves in as it climbs: it is always cut where the rock stands at least
    2 m above its floor, never out in the air."""
    tr = L['trail']
    a0, a1 = math.radians(tr['fromDeg']), math.radians(tr['toDeg'])
    y0 = HT - 2.0
    pts = []
    n = 200
    for k in range(n + 1):
        t = k / n
        th = a0 + (a1 - a0) * t
        # a smooth line inside the deepest gully: following every notch of the outline would jink the shelf and fold
        # the cutter over itself, leaving steps on the floor
        r = L['radius'] + 2.4 * math.sin(3 * th + 1.0) + 1.4 * math.sin(7 * th + 2.0) - 1.9
        y = y0 + (H + 0.05 - y0) * min(1.0, t / 0.94)
        if y < HT:
            d = r + BAND + (HT - y - 0.3) / SLOPE  # on the talus, just let into it
        else:
            f = min(1.0, (y + 2.0 - HT) / (H - HT))
            d = r + BAND * (1.0 - f) ** (1 / 2.2) - 0.4
        d -= 5.0 * max(0.0, (t - 0.94) / 0.06)  # step up onto the caprock at the end
        pts.append((CX + d * math.cos(th), CZ + d * math.sin(th), y))
    return pts


def boulders(avoid):
    """Fallen blocks on the town side of the talus: lumpy, squarish (sandstone breaks along its beds), half sunk."""
    out = []
    tries = 0
    while len(out) < 70 and tries < 3000:
        tries += 1
        th = math.radians(rng.uniform(-118, 28))
        r = radius_at(th)
        d = rng.uniform(r + BAND + 1.0, r + BAND + RUN + 1.5)
        x, z = CX + d * math.cos(th), CZ + d * math.sin(th)
        if abs(x) > 99 or abs(z) > 99 or any(math.hypot(x - ax, z - az) < 4.5 for ax, az in avoid):
            continue
        s = rng.uniform(0.6, 2.4) * (1.0 if rng.random() < 0.8 else 1.5)
        bpy.ops.mesh.primitive_cube_add(size=2, location=(0, 0, 0))
        b = bpy.context.active_object
        bev = b.modifiers.new('b', 'BEVEL')
        bev.width = 0.35
        bev.segments = 2
        bpy.context.view_layer.objects.active = b
        bpy.ops.object.modifier_apply(modifier='b')
        bm = bmesh.new()
        bm.from_mesh(b.data)
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True)
        for v in bm.verts:
            v.co += v.co.normalized() * rng.uniform(-0.12, 0.12)
        bm.to_mesh(b.data)
        bm.free()
        b.scale = (s * rng.uniform(0.7, 1.3), s * rng.uniform(0.7, 1.3), s * rng.uniform(0.45, 0.8))
        b.rotation_euler = (rng.uniform(-0.25, 0.25), rng.uniform(-0.25, 0.25), rng.uniform(0, math.pi))
        b.location = g2b(x, z, height_at(x, z) + s * 0.15)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        out.append(b)
    for o in bpy.data.objects:
        o.select_set(o in out)
    bpy.context.view_layer.objects.active = out[0]
    bpy.ops.object.join()
    ob = bpy.context.active_object
    ob.name = ob.data.name = 'mesa_boulders'
    return ob


def decimate_to(ob, tris):
    have = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if have <= tris:
        return
    bpy.context.view_layer.objects.active = ob
    m = ob.modifiers.new('dc', 'DECIMATE')
    m.ratio = tris / have
    bpy.ops.object.modifier_apply(modifier=m.name)


STRATA = [(0.86, 0.70, 0.52), (0.82, 0.52, 0.33), (0.66, 0.33, 0.21), (0.78, 0.47, 0.30), (0.90, 0.76, 0.58), (0.72, 0.40, 0.26)]


def strata_colour(x, y, z, steep):
    """Sandstone colour at a point: beds by height (wavy, a few metres thick), varnish streaks down steep faces,
    red scree below the cliff, a pale weathered cap on top."""
    th = math.atan2(-z - CZ, x - CX)  # Blender y is -game z
    bed = (y + 0.9 * math.sin(th * 2.0 + 1.1) + 0.4 * noise2(x * 0.3, z * 0.3)) / 2.6
    i = int(math.floor(bed)) % len(STRATA)
    f = bed - math.floor(bed)
    a, b = STRATA[i], STRATA[(i + 1) % len(STRATA)]
    k = max(0.0, (f - 0.85) / 0.15)  # sharp bed boundaries
    c = [a[j] + (b[j] - a[j]) * k for j in range(3)]
    if y < HT - 0.5 and steep < 0.75:
        scree = (0.64, 0.38, 0.26)
        m = min(1.0, (HT - 0.5 - y) / 2)
        c = [c[j] + (scree[j] - c[j]) * m for j in range(3)]
    if y > H - 0.6 and steep < 0.4:
        c = [0.88, 0.78, 0.63]
    # desert varnish: dark streaks running down from the cap, strongest high on the cliff
    streak = max(0.0, math.sin(th * 61 + 2.0 * math.sin(th * 7)) * 0.5 + math.sin(th * 133) * 0.5)
    v = steep * streak ** 3 * min(1.0, max(0.0, (y - HT) / (H - HT))) * 0.55
    c = [c[j] * (1 - v) for j in range(3)]
    shade = 1 + 0.08 * noise2(x * 1.3, z * 1.3)
    return [min(1.0, c[j] * shade) for j in range(3)]


def bake_shading(ob, bvh):
    """Vertex colour (strata) and `_occl` (share of five sky rays the rock blocks) for every vertex."""
    me = ob.data
    col = me.color_attributes.new('Col', 'BYTE_COLOR', 'POINT')
    occl = me.attributes.new('_occl', 'FLOAT', 'POINT')
    rays = [Vector((0, 0, 1))] + [Vector((math.cos(a) * 0.7, math.sin(a) * 0.7, 0.7)).normalized() for a in (0.4, 2.0, 3.6, 5.2)]
    for v in me.vertices:
        p = v.co
        n = v.normal
        o = p + n * 0.06 + Vector((0, 0, 0.04))
        blocked = sum(1 for d in rays if bvh.ray_cast(o, d, 60.0)[0] is not None)
        occl.data[v.index].value = blocked / len(rays)
        steep = 1 - abs(n.z)
        r, g, b = strata_colour(p.x, p.z, p.y, steep)
        col.data[v.index].color = (r, g, b, 1.0)
    me.color_attributes.active_color = col


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mesa = heightfield_solid()
    w, h = L['tunnelWidth'], L['tunnelHeight']
    for t in L['tunnels']:
        line = [(x, z, 0.0) for x, z in densify(t['points'])]
        subtract(mesa, sweep(t['name'], line, arch_profile(w, h), rough=0.35))
    subtract(mesa, cavern())
    tw = L['trail']['width']
    trail = trail_line()
    subtract(mesa, sweep('trail', trail, [(-tw / 2, 0.0), (tw / 2, 0.0), (tw / 2, H + 10.0), (-tw / 2, H + 10.0)]))
    # a second, slightly narrower pass 2 cm lower clears slivers the first cut left standing on the floor
    subtract(mesa, sweep('trail2', trail, [(-tw / 2 + 0.2, -0.02), (tw / 2 - 0.2, -0.02), (tw / 2 - 0.2, 2.6), (-tw / 2 + 0.2, 2.6)]))
    # visual mesh: drop flat-area detail, cap the triangle count
    bpy.context.view_layer.objects.active = mesa
    dec = mesa.modifiers.new('dis', 'DECIMATE')
    dec.decimate_type = 'DISSOLVE'
    dec.angle_limit = math.radians(1.5)
    bpy.ops.object.modifier_apply(modifier=dec.name)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.quads_convert_to_tris()
    bpy.ops.object.mode_set(mode='OBJECT')
    decimate_to(mesa, VISUAL_TRIS)
    avoid = [p for t in L['tunnels'] for p in densify(t['points'], 2.0)] + [(x, z) for x, z, _ in trail[::4]]
    rocks = boulders(avoid)
    # collision: a lighter copy of the rock with the boulders in it
    col = mesa.copy()
    col.data = mesa.data.copy()
    col.name = col.data.name = 'mesa_col'
    bpy.context.scene.collection.objects.link(col)
    decimate_to(col, COLLISION_TRIS)
    rc = rocks.copy()
    rc.data = rocks.data.copy()
    bpy.context.scene.collection.objects.link(rc)
    decimate_to(rc, 2500)
    for o in bpy.data.objects:
        o.select_set(o in (col, rc))
    bpy.context.view_layer.objects.active = col
    bpy.ops.object.join()
    col.name = col.data.name = 'mesa_col'
    dg = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(col, dg)
    for p in col.data.polygons:
        p.use_smooth = True  # shared vertices: the collider only needs positions
    for ob in (mesa, rocks):
        bake_shading(ob, bvh)
        # fully smooth, through the data (the operator only touches selected objects): flat faces or sharp edges
        # would export every triangle with its own corners, 6x the vertices
        for p in ob.data.polygons:
            p.use_smooth = True
        for name in ('sharp_edge', 'sharp_face'):
            if name in ob.data.attributes:
                ob.data.attributes.remove(ob.data.attributes[name])
    print('TRIS', len(mesa.data.polygons), len(rocks.data.polygons), len(col.data.polygons))
    nav(col)
    out = os.path.join(GAME, 'public', 'models', 'kit', 'mesa.glb')
    for o in bpy.data.objects:
        o.select_set(o in (mesa, rocks, col))
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_materials='NONE', export_normals=True,
                              export_vertex_color='ACTIVE', export_attributes=True, export_texcoords=False)
    print('EXPORTED', out, os.path.getsize(out))
    if PREVIEW:
        preview(col)


def nav(rock):
    """Ground cells (0.5 m) whose centre at 1 m up is inside the rock: the bots treat them as walls."""
    dg = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(rock, dg)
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
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.display.shading.light = 'STUDIO'
    scene.display.shading.color_type = 'VERTEX'
    scene.display.shading.show_shadows = True
    scene.display.shading.show_cavity = True
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 800
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    ch = L['chamber']['center']
    shots = (
        ('mesa_town.png', (-20, 20, 6), (CX, CZ, 14), 26),
        ('mesa_talus.png', (-52, 58, 3), (-74, 74, 9), 22),
        ('mesa_adit.png', (-40, 71, 2.2), (-60, 74, 2.2), 30),
        ('mesa_cavern.png', (ch[0] + 7, ch[1] - 4, 1.8), (ch[0] - 4, ch[1] + 3, 3.5), 14),
        ('mesa_top.png', (-74, 60, 34), (-90, 90, 20), 22),
    )
    for name, (x, z, y), (tx, tz, ty), lens in shots:
        cam.location = Vector(g2b(x, z, y))
        cam.rotation_euler = (Vector(g2b(tx, tz, ty)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = lens
        scene.render.filepath = os.path.join(PREVIEW, name)
        bpy.ops.render.render(write_still=True)


main()
