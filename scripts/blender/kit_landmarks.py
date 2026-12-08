"""
Landmark buildings for the town kit, modelled from the same layout files the game reads for colliders:
  barn   (src/map/barn.json)  gambrel-roofed hay barn: painted lap walls with real openings, sliding X-braced doors,
                               hay door and hood with pulley, timber loft on joists and a beam, open stair, rafters
  bale                          straw bale with two twine bands
  vault  (src/map/vault.json) walk-in bank vault: riveted steel room, round stepped door swung open on its hinge,
                               locking bolts, brass wheel and dial, deposit boxes, gold bars, money sacks
Called from building_kit.py --openings (`pieces(K)`, K = that script's module for its helpers).
Blender axes: X = layout x, Y = -layout z (the kit's out-of-wall), Z up.
"""
import json
import math
import os
import random

import bmesh
import bpy
from mathutils import Quaternion, Vector

MAP = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'map'))
BARN = json.load(open(os.path.join(MAP, 'barn.json'), encoding='utf8'))
VAULT = json.load(open(os.path.join(MAP, 'vault.json'), encoding='utf8'))
WINDMILL = json.load(open(os.path.join(MAP, 'windmill.json'), encoding='utf8'))
rng = random.Random(11)


def lathe(name, profile, segs=16, cap=True):
    """Turned part round Z: profile [(z, radius), ...]; cap=False leaves the ends open (for closed rings)."""
    bm = bmesh.new()
    rings = [[bm.verts.new((r * math.cos(2 * math.pi * k / segs), r * math.sin(2 * math.pi * k / segs), z)) for k in range(segs)] for z, r in profile]
    for a, b in zip(rings, rings[1:]):
        for k in range(segs):
            bm.faces.new((a[k], a[(k + 1) % segs], b[(k + 1) % segs], b[k]))
    if cap:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def placed(K, ob, loc=(0, 0, 0), rot=(0, 0, 0)):
    ob.rotation_euler = rot
    ob.location = loc
    K.apply_tf(ob)
    return ob


def cut(K, target, cutters):
    """Boolean every cutter out of target (exact solver), then delete the cutters."""
    for c in cutters:
        m = target.modifiers.new('cut', 'BOOLEAN')
        m.operation = 'DIFFERENCE'
        m.solver = 'EXACT'
        m.object = c
    for o in bpy.data.objects:
        o.select_set(False)
    bpy.context.view_layer.objects.active = target
    for m in list(target.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)
    for c in cutters:
        bpy.data.objects.remove(c, do_unlink=True)
    return target


def lump(ob, amount, cuts=3):
    """Subdivide and jitter along the radius: straw, sacking, loose hay."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    for v in bm.verts:
        if v.co.length > 1e-6:
            v.co += v.co.normalized() * rng.uniform(-amount, amount)
    bm.to_mesh(ob.data)
    bm.free()
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


# ---------------------------------------------------------------- barn

HALF_L, HALF_W = BARN['length'] / 2, BARN['width'] / 2
T = BARN['wall']
EAVE, (BREAK_W, BREAK_Y), RIDGE = BARN['eave'], BARN['break'], BARN['ridge']


def roof_y(z):
    """Underside of the gambrel roof over layout z (steep lower slope to the break, shallow upper to the ridge)."""
    a = abs(z)
    if a >= BREAK_W:
        return EAVE + (HALF_W - a) / (HALF_W - BREAK_W) * (BREAK_Y - EAVE)
    return BREAK_Y + (BREAK_W - a) / BREAK_W * (RIDGE - BREAK_Y)


def opening_cutter(K, o):
    a0, a1 = o['at'] - o['w'] / 2, o['at'] + o['w'] / 2
    w = o['wall']
    if w == 'n':
        return K.box('cut', a0, a1, HALF_W - T - 0.2, HALF_W + 0.2, o['y0'] - 0.01, o['y1'], 0)
    if w == 's':
        return K.box('cut', a0, a1, -HALF_W - 0.2, -HALF_W + T + 0.2, o['y0'] - 0.01, o['y1'], 0)
    x0, x1 = (HALF_L - T - 0.2, HALF_L + 0.2) if w == 'e' else (-HALF_L - 0.2, -HALF_L + T + 0.2)
    return K.box('cut', x0, x1, -a1, -a0, o['y0'] - 0.01, o['y1'], 0)


def frame_opening(K, o, trim):
    """Cream casing round an opening on its outer face (jambs, head; sill and a cross bar in windows)."""
    a0, a1, y0, y1 = o['at'] - o['w'] / 2, o['at'] + o['w'] / 2, o['y0'], o['y1']
    w = o['wall']
    t = 0.12

    def plank(u0, u1, v0, v1):
        # u along the wall (layout coords), v up; a board standing 4 cm proud of the outer face
        if w in ('n', 's'):
            y = HALF_W if w == 'n' else -HALF_W
            y2 = y + (0.04 if w == 'n' else -0.04)
            return K.box('fr', u0, u1, min(y, y2), max(y, y2), v0, v1, 0.004)
        x = HALF_L if w == 'e' else -HALF_L
        x2 = x + (0.04 if w == 'e' else -0.04)
        return K.box('fr', min(x, x2), max(x, x2), -u1, -u0, v0, v1, 0.004)

    trim += [plank(a0 - t, a0, y0, y1 + t), plank(a1, a1 + t, y0, y1 + t), plank(a0 - t, a1 + t, y1, y1 + t)]
    if o['kind'] == 'window':
        m = (a0 + a1) / 2
        trim += [plank(a0 - t, a1 + t, y0 - 0.08, y0), plank(m - 0.03, m + 0.03, y0, y1), plank(a0, a1, (y0 + y1) / 2 - 0.03, (y0 + y1) / 2 + 0.03)]


def door_leaf(K, x, ya, yb, z0, z1, walls, trim):
    """A planked leaf on the east gable (in the Y-Z plane at x), with a cream frame and an X brace."""
    walls.append(K.box('leaf', x, x + 0.06, ya, yb, z0, z1, 0.006))
    f = 0.12
    xo = x + 0.06
    trim += [K.box('lf', xo, xo + 0.04, ya, yb, z1 - f, z1, 0.004), K.box('lf', xo, xo + 0.04, ya, yb, z0, z0 + f, 0.004),
             K.box('lf', xo, xo + 0.04, ya, ya + f, z0, z1, 0.004), K.box('lf', xo, xo + 0.04, yb - f, yb, z0, z1, 0.004)]
    w, h = yb - ya - 2 * f, z1 - z0 - 2 * f
    ang = math.atan2(h, w)
    for s in (1, -1):
        d = K.box('lx', -0.02, 0.02, -math.hypot(w, h) / 2, math.hypot(w, h) / 2, -0.05, 0.05, 0.004)
        trim.append(placed(K, d, (xo + 0.02, (ya + yb) / 2, (z0 + z1) / 2), (s * ang, 0, 0)))


def plinth(K, ops, stone):
    """Stone plinth round the foot of the walls, broken at the doorways."""
    for side in 'nsew':
        length = BARN['length'] if side in 'ns' else BARN['width']
        gaps = sorted((o['at'] - o['w'] / 2, o['at'] + o['w'] / 2) for o in ops if o['wall'] == side and o['y0'] == 0)
        cur = -length / 2 - 0.08
        for g0, g1 in gaps + [(length / 2 + 0.08, None)]:
            if g0 > cur:
                if side in 'ns':
                    y = HALF_W if side == 'n' else -HALF_W
                    y2 = y + (0.08 if side == 'n' else -0.08)
                    stone.append(K.box('pl', cur, g0, min(y, y2), max(y, y2), 0, 0.35, 0.02))
                else:
                    x = HALF_L if side == 'e' else -HALF_L
                    x2 = x + (0.08 if side == 'e' else -0.08)
                    stone.append(K.box('pl', min(x, x2), max(x, x2), -g0, -cur, 0, 0.35, 0.02))
            if g1 is not None:
                cur = g1


def barn_roof(K, roof, trim, frame, iron):
    """One 18 cm skin over the gambrel line overhanging eaves and gables; cream rakes and eave boards; rafters, ties."""
    ys = [HALF_W + 0.4, HALF_W, BREAK_W, 0, -BREAK_W, -HALF_W, -HALF_W - 0.4]
    roof.append(K.prism('roof', [(y, roof_y(y) + 0.18) for y in ys] + [(y, roof_y(y)) for y in reversed(ys)], -HALF_L - 0.5, HALF_L + 0.5, 0))
    for x0 in (HALF_L + 0.42, -HALF_L - 0.5):
        trim.append(K.prism('rake', [(y, roof_y(y) + 0.3) for y in ys] + [(y, roof_y(y) - 0.08) for y in reversed(ys)], x0, x0 + 0.08, 0))
    for s in (1, -1):
        y = s * (HALF_W + 0.4)
        trim.append(K.box('eave', -HALF_L - 0.5, HALF_L + 0.5, min(y, y + s * 0.05), max(y, y + s * 0.05), roof_y(y) - 0.12, roof_y(y) + 0.2, 0.004))
    iron.append(K.prism('ridge', [(-0.28, RIDGE + 0.12), (0, RIDGE + 0.3), (0.28, RIDGE + 0.12)], -HALF_L - 0.5, HALF_L + 0.5, 0))
    inner = [HALF_W - T, BREAK_W, 0, -BREAK_W, -HALF_W + T]
    x = -HALF_L + 0.7
    while x < HALF_L - 0.5:
        frame.append(K.prism('raf', [(y, roof_y(y) - 0.01) for y in inner] + [(y, roof_y(y) - 0.2) for y in reversed(inner)], x - 0.04, x + 0.04, 0))
        frame.append(K.box('tie', x - 0.04, x + 0.04, -BREAK_W, BREAK_W, BREAK_Y - 0.42, BREAK_Y - 0.27, 0.004))
        x += 1.2


def loft_and_stair(K, frame):
    lf = BARN['loft']
    top, lx = lf['top'], lf['x0']
    frame.append(K.box('deck', lx, HALF_L - T, -HALF_W + T, HALF_W - T, top - 0.2, top, 0.004))
    j = lx + 0.3
    while j < HALF_L - T:
        frame.append(K.box('joist', j - 0.04, j + 0.04, -HALF_W + T, HALF_W - T, top - 0.42, top - 0.2, 0.004))
        j += 0.6
    frame.append(K.box('beam', lx - 0.1, lx + 0.18, -HALF_W + T, HALF_W - T, top - 0.5, top - 0.2, 0.006))
    for pz in lf['posts']:
        frame.append(K.box('post', lx - 0.075, lx + 0.175, -pz - 0.125, -pz + 0.125, 0, top - 0.5, 0.01))
    # open stair up the south wall to the loft edge: treads on two stringers
    st = BARN['stairs']
    sy0, sy1 = -(st['z'] + st['width'] / 2), -(st['z'] - st['width'] / 2)
    n = round(top / 0.2)
    for i in range(n):
        x0 = st['x0'] + i * 0.3
        frame.append(K.box('tread', x0, x0 + 0.32, sy0 + 0.05, sy1 - 0.05, (i + 1) * 0.2 - 0.05, (i + 1) * 0.2, 0.004))
    run = n * 0.3
    for y in (sy0 + 0.03, sy1 - 0.03):
        s = K.box('stringer', -math.hypot(run, top) / 2, math.hypot(run, top) / 2, -0.025, 0.025, -0.13, 0.13, 0.004)
        frame.append(placed(K, s, (st['x0'] + run / 2, y, top / 2 - 0.12), (0, -math.atan2(top, run), 0)))
    # rail along the loft's open edge, stopping at the stair head
    ya, yb = sy1 + 0.1, HALF_W - T
    p = ya
    while p <= yb:
        frame.append(K.box('rp', lx - 0.04, lx + 0.04, p - 0.04, p + 0.04, top, top + 1.0, 0.004))
        p += 1.4
    for h in (top + 0.5, top + 0.95):
        frame.append(K.box('rr', lx - 0.03, lx + 0.03, ya, yb, h - 0.04, h + 0.04, 0.004))


def barn(K):
    walls, trim, roof, frame, stone, iron, hay = [], [], [], [], [], [], []
    ops = BARN['openings']
    gable = [(-HALF_W, 0), (HALF_W, 0), (HALF_W, EAVE), (BREAK_W, BREAK_Y), (0, RIDGE), (-BREAK_W, BREAK_Y), (-HALF_W, EAVE)]
    parts = {
        'n': K.box('bw_n', -HALF_L + T, HALF_L - T, HALF_W - T, HALF_W, 0, EAVE, 0),
        's': K.box('bw_s', -HALF_L + T, HALF_L - T, -HALF_W, -HALF_W + T, 0, EAVE, 0),
        'e': K.prism('bw_e', gable, HALF_L - T, HALF_L, 0),
        'w': K.prism('bw_w', gable, -HALF_L, -HALF_L + T, 0),
    }
    for side, ob in parts.items():
        cutters = [opening_cutter(K, o) for o in ops if o['wall'] == side]
        walls.append(cut(K, ob, cutters) if cutters else ob)
    for o in ops:
        frame_opening(K, o, trim)
    plinth(K, ops, stone)
    for sx in (-1, 1):
        for sy in (-1, 1):
            trim.append(K.box('cb', sx * HALF_L - 0.11, sx * HALF_L + 0.11, sy * HALF_W - 0.11, sy * HALF_W + 0.11, 0.35, EAVE, 0.006))
    barn_roof(K, roof, trim, frame, iron)
    loft_and_stair(K, frame)
    # sliding barn doors pushed open along their track; the hay door's two leaves folded back against the gable
    big = next(o for o in ops if o['kind'] == 'barn')
    bw = big['w'] / 2
    for s in (1, -1):
        door_leaf(K, HALF_L + 0.04, min(s * bw, s * (2 * bw + 0.1)), max(s * bw, s * (2 * bw + 0.1)), 0.05, big['y1'] + 0.12, walls, trim)
    iron.append(K.box('track', HALF_L + 0.02, HALF_L + 0.1, -2 * bw - 0.4, 2 * bw + 0.4, big['y1'] + 0.16, big['y1'] + 0.24, 0.004))
    for yy in (bw + 0.3, 2 * bw - 0.2, -bw - 0.3, -2 * bw + 0.2):
        iron.append(placed(K, K.cyl('roller', 0.06, -0.03, 0.03, verts=10), (HALF_L + 0.12, yy, big['y1'] + 0.2), (0, math.pi / 2, 0)))
    hd = next(o for o in ops if o['kind'] == 'hay')
    hw = hd['w'] / 2
    for s in (1, -1):
        door_leaf(K, HALF_L + 0.04, min(s * hw, s * (2 * hw + 0.05)), max(s * hw, s * (2 * hw + 0.05)), hd['y0'], hd['y1'], walls, trim)
    # hay hood over the hay door: a little gable roof on a beam, pulley, rope and hook
    hood = [(-1.0, RIDGE - 0.85), (0, RIDGE - 0.05), (1.0, RIDGE - 0.85), (1.0, RIDGE - 0.98), (0, RIDGE - 0.2), (-1.0, RIDGE - 0.98)]
    roof.append(K.prism('hood', hood, HALF_L - 0.1, HALF_L + 1.4, 0))
    frame.append(K.box('haybeam', HALF_L - 0.3, HALF_L + 1.5, -0.09, 0.09, RIDGE - 1.35, RIDGE - 1.15, 0.006))
    iron.append(placed(K, K.cyl('pulley', 0.14, -0.04, 0.04, verts=14), (HALF_L + 1.3, 0, RIDGE - 1.5), (math.pi / 2, 0, 0)))
    iron.append(K.cyl('rope', 0.015, hd['y1'] - 0.4, RIDGE - 1.5, x=HALF_L + 1.44, verts=6))
    iron.append(K.cyl('hook', 0.03, hd['y1'] - 0.62, hd['y1'] - 0.38, x=HALF_L + 1.44, verts=8))
    # weathervane on the ridge
    iron += [K.cyl('vane_rod', 0.02, RIDGE + 0.25, RIDGE + 1.4, verts=8),
             K.box('vane_arrow', -0.5, 0.5, -0.01, 0.01, RIDGE + 1.18, RIDGE + 1.24, 0.002),
             K.box('vane_tail', -0.55, -0.35, -0.01, 0.01, RIDGE + 1.08, RIDGE + 1.34, 0.002),
             K.box('vane_ns', -0.02, 0.02, -0.3, 0.3, RIDGE + 0.9, RIDGE + 0.93, 0.002),
             K.box('vane_ew', -0.3, 0.3, -0.02, 0.02, RIDGE + 0.9, RIDGE + 0.93, 0.002)]
    # loose hay: drifts on the loft and a heap by the west wall
    top = BARN['loft']['top']
    for hx, hy, hz, sx, sy, sz in ((4.5, 1.0, top, 1.6, 1.4, 0.45), (6.8, -4.6, top, 1.2, 0.9, 0.35), (-6.4, 3.2, 0.0, 1.4, 1.2, 0.5), (1.2, -1.5, top, 0.9, 0.7, 0.25)):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1, location=(0, 0, 0))
        h = bpy.context.active_object
        lump(h, 0.12, cuts=1)
        h.scale = (sx, sy, sz)
        h.location = (hx, hy, hz)
        K.apply_tf(h)
        hay.append(h)
    return [K.join(walls, 'barn_walls'), K.join(trim, 'barn_trim'), K.join(roof, 'barn_roof'), K.join(frame, 'barn_frame'),
            K.join(stone, 'barn_stone'), K.join(iron, 'barn_iron'), K.join(hay, 'barn_hay')]


def bale(K):
    """1.0 x 0.5 x 0.45 m straw bale (feet at 0, long along x): lumpy sides, two twine bands."""
    b = K.box('bale', -0.5, 0.5, -0.25, 0.25, 0.0, 0.45, 0.04)
    K.apply_tf(b)
    lump(b, 0.012, cuts=4)
    twine = [K.box(f'tw{s}', s * 0.27 - 0.012, s * 0.27 + 0.012, -0.258, 0.258, -0.004, 0.456, 0.003) for s in (-1, 1)]
    return [K.join([b], 'haybale'), K.join(twine, 'haybale_twine')]


# ---------------------------------------------------------------- vault

def vault_door(K, dx, r, cy, thick, yf):
    """Round stepped door with locking bolts, built about its axis (lathe z = depth into the wall, front face at 0),
    then hung in the hole and swung 90 degrees out on its hinge. Returns (steel, brass) objects."""
    door = [lathe('vdoor', [(-0.04, 0.0001), (-0.04, r - 0.03), (0.06, r - 0.03), (0.06, r - 0.08), (0.34, r - 0.08), (0.34, r - 0.16), (thick, r - 0.16), (thick, 0.0001)], segs=40)]
    for k in range(14):
        a = 2 * math.pi * k / 14
        door.append(placed(K, K.cyl('bolt', 0.045, -0.12, 0.12, verts=10), ((r - 0.02) * math.cos(a), (r - 0.02) * math.sin(a), 0.2), (0, math.pi / 2, a)))
    hinge_x = dx + r + 0.12
    door += [K.box('arm', r - 0.1, hinge_x - dx + 0.05, z - 0.07, z + 0.07, -0.08, 0.02, 0.006) for z in (-0.6, 0.6)]
    hub = [K.cyl('hub', 0.13, -0.16, -0.04, verts=16)]
    for k in range(3):
        a = math.pi * k / 3
        hub.append(placed(K, K.cyl('spoke', 0.022, -0.5, 0.5, verts=8), (0, 0, -0.13), (0, math.pi / 2, a)))
        for s in (1, -1):
            bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=6, radius=0.045, location=(s * 0.5 * math.cos(a), s * 0.5 * math.sin(a), -0.13))
            hub.append(bpy.context.active_object)
    hub += [K.cyl('dial', 0.16, -0.08, -0.04, y=-0.58, verts=24), K.cyl('knob', 0.05, -0.14, -0.08, y=-0.58, verts=12)]
    obs = (K.join(door, 'vault_door_tmp'), K.join(hub, 'vault_wheel_tmp'))
    for ob in obs:
        K.apply_tf(ob)
        for v in ob.data.vertices:
            x, y, z = v.co
            X, Y, Z = x + dx, z + yf, -y + cy  # closed, in the wall
            v.co = (hinge_x - (Y - yf), yf + (X - hinge_x), Z)  # swung out about the hinge
        ob.data.update()
    return obs, hinge_x


def vault(K):
    U, V = VAULT['room']
    H, t = VAULT['height'], VAULT['wall']
    d = VAULT['door']
    dx, r, cy = d['x'], d['r'], d['cy']
    yf = -V / 2  # front face (door side) in Blender y
    steel, brass, gold, sacks = [], [], [], []
    room = K.box('vroom', -U / 2, U / 2, -V / 2, V / 2, 0, H, 0.01)
    inner = K.box('vin', -U / 2 + t, U / 2 - t, -V / 2 + t, V / 2 - t, -0.1, H - 0.15, 0)
    hole = placed(K, K.cyl('vhole', r, -1, 1, verts=40), (dx, yf, cy), (math.pi / 2, 0, 0))
    steel.append(cut(K, room, [inner, hole]))
    steel.append(K.box('vfloor', -U / 2 + t, U / 2 - t, -V / 2 + t, V / 2 - t, 0, 0.02, 0))
    # polished frame ring round the hole, riveted plate seams round the front face
    steel.append(placed(K, lathe('vring', [(0, r), (0, r + 0.16), (0.07, r + 0.16), (0.07, r + 0.03), (0, r)], segs=40, cap=False), (dx, yf, cy), (math.pi / 2, 0, 0)))
    rivets = []
    for z in (0.12, H - 0.12):
        steel.append(K.box('seam', -U / 2, U / 2, yf - 0.02, yf, z - 0.05, z + 0.05, 0.004))
        rivets += [(-U / 2 + 0.2 + 0.16 * i, z) for i in range(int((U - 0.35) / 0.16))]
    for x in (-U / 2 + 0.12, U / 2 - 0.12):
        steel.append(K.box('seam', x - 0.05, x + 0.05, yf - 0.02, yf, 0, H, 0.004))
        rivets += [(x, 0.3 + 0.16 * i) for i in range(int((H - 0.5) / 0.16))]
    for x, z in rivets:
        steel.append(placed(K, K.cyl('rv', 0.018, 0, 0.014, verts=6), (x, yf - 0.02, z), (math.pi / 2, 0, 0)))
    (door_ob, wheel_ob), hinge_x = vault_door(K, dx, r, cy, d['thick'], yf)
    steel += [door_ob, K.cyl('hinge_pin', 0.07, cy - 0.9, cy + 0.9, x=hinge_x, y=yf - 0.05, verts=12)]
    brass.append(wheel_ob)
    # inside: steel shelves of gold bars on the back wall, a wall of deposit boxes, money sacks on the floor
    yb = V / 2 - t
    for z in (0.55, 1.15, 1.75):
        steel.append(K.box('shelf', -U / 2 + t + 0.1, U / 2 - t - 0.6, yb - 0.42, yb, z - 0.03, z, 0.004))
        for x0 in (-1.2, -0.55, 0.1):
            for row, n in ((0, 3), (1, 2), (2, 1)):
                for i in range(n):
                    bx = x0 + (i - (n - 1) / 2) * 0.12
                    gold.append(K.box('bar', bx - 0.05, bx + 0.05, yb - 0.32, yb - 0.08, z + row * 0.055, z + row * 0.055 + 0.05, 0.008))
    for x in (-U / 2 + t + 0.12, U / 2 - t - 0.7):
        steel.append(K.box('upright', x - 0.03, x + 0.03, yb - 0.42, yb, 0, 2.0, 0.004))
    xw = U / 2 - t
    steel.append(K.box('boxes', xw - 0.18, xw, -V / 2 + t + 0.9, yb - 0.5, 0.3, 2.25, 0.006))
    yy = -V / 2 + t + 0.95
    while yy < yb - 0.6:
        zz = 0.35
        while zz < 2.2:
            steel.append(K.box('drawer', xw - 0.2, xw - 0.18, yy, yy + 0.27, zz, zz + 0.18, 0.003))
            brass.append(placed(K, K.cyl('dk', 0.012, -0.015, 0.015, verts=6), (xw - 0.215, yy + 0.135, zz + 0.09), (0, math.pi / 2, 0)))
            zz += 0.2
        yy += 0.3
    for sx, sy in ((-1.25, 0.9), (-0.95, 1.05), (-1.3, 0.45)):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.25, location=(0, 0, 0))
        s = bpy.context.active_object
        lump(s, 0.03, cuts=1)
        s.scale = (1, 0.9, 1.15)
        s.location = (sx, sy, 0.27)
        K.apply_tf(s)
        sacks += [s, K.cyl('neck', 0.06, 0.5, 0.62, x=sx, y=sy, verts=8)]
    return [K.join(steel, 'vault_steel'), K.join(brass, 'vault_brass'), K.join(gold, 'vault_gold'), K.join(sacks, 'vault_sacks')]


def beam(K, name, p, q, w, t):
    """A timber or iron bar from p to q (w wide, t thick), its long axis along the line."""
    p, q = Vector(p), Vector(q)
    d = q - p
    b = K.box(name, -w / 2, w / 2, -t / 2, t / 2, -d.length / 2, d.length / 2, 0.004)
    return placed(K, b, (p + q) / 2, d.to_track_quat('Z', 'Y').to_euler())


# ---------------------------------------------------------------- fences, graves

def fence(K):
    """2 m of post-and-rail fence along x (post at its -x end, three rough rails), and a lone end post."""
    def post(name):
        return K.box(name, -0.07, 0.07, -0.07, 0.07, 0, 1.3, 0.012)
    rails = []
    for z in (0.38, 0.76, 1.12):
        r = K.box('rail', -1.0, 1.0, -0.17, -0.07, z - 0.06, z + 0.06, 0.015)
        r.location.z += rng.uniform(-0.015, 0.015)  # box() keeps its centre in the location: nudge, don't replace
        r.rotation_euler = (0, rng.uniform(-0.012, 0.012), 0)
        K.apply_tf(r)
        rails.append(r)
    sec = post('fpost')
    sec.location.x -= 1.0
    K.apply_tf(sec)
    return [K.join([sec, *rails], 'fence'), K.join([post('fend')], 'fence_post')]


def ironfence(K):
    """2 m of wrought-iron graveyard fence: two rails, spear-topped bars, a square post with a ball finial; end post."""
    def post(name):
        p = K.box(name, -0.04, 0.04, -0.04, 0.04, 0, 1.15, 0.006)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=6, radius=0.05, location=(0, 0, 1.2))
        return [p, bpy.context.active_object]
    parts = [K.box('ir', -1, 1, -0.015, 0.015, z, z + 0.04, 0.004) for z in (0.12, 0.9)]
    x = -0.87
    while x < 0.95:
        parts.append(K.cyl('bar', 0.011, 0.05, 1.05, x=x, verts=6))
        bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.026, depth=0.09, location=(x, 0, 1.09))
        parts.append(bpy.context.active_object)
        x += 0.13
    for o in post('ip'):
        o.location.x -= 1.0
        K.apply_tf(o)
        parts.append(o)
    return [K.join(parts, 'ironfence'), K.join(post('ie'), 'ironfence_post')]


def graves(K):
    """Headstone (rounded slab on a plinth), wooden cross, grave mound with a few stones on it."""
    slab = [K.box('hs', -0.27, 0.27, -0.06, 0.06, 0.1, 0.68, 0.012),
            placed(K, K.cyl('ht', 0.27, -0.06, 0.06, verts=20), (0, 0, 0.68), (math.pi / 2, 0, 0)),
            K.box('hb', -0.36, 0.36, -0.14, 0.14, 0, 0.12, 0.012)]
    cross = [K.box('cv', -0.04, 0.04, -0.025, 0.025, 0, 1.05, 0.006), K.box('ch', -0.27, 0.27, -0.025, 0.025, 0.68, 0.76, 0.006)]
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1, location=(0, 0, 0))
    mound = bpy.context.active_object
    lump(mound, 0.08, cuts=1)
    mound.scale = (1.0, 0.45, 0.22)
    K.apply_tf(mound)
    stones = []
    for k in range(6):
        a = 2 * math.pi * k / 6 + rng.uniform(-0.3, 0.3)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=rng.uniform(0.06, 0.11), location=(0.95 * math.cos(a), 0.45 * math.sin(a), 0.03))
        stones.append(bpy.context.active_object)
    return [K.join(slab, 'headstone'), K.join(cross, 'cross'), K.join([mound], 'gravemound'), K.join(stones, 'gravemound_stones')]


def deadtree(K):
    """Bare, twisted tree: a leaning trunk forking three times into tapering limbs."""
    limbs = []

    def limb(p, d, length, r, depth):
        seg = lathe('limb', [(0, r), (length * 0.5, r * 0.85), (length, r * 0.65)], segs=8)
        placed(K, seg, p, d.to_track_quat('Z', 'Y').to_euler())
        limbs.append(seg)
        end = p + d * length
        if depth == 0:
            return
        for s in (1, -1):
            axis = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), 0)).normalized()
            q = d.copy()
            q.rotate(Quaternion(axis, s * math.radians(rng.uniform(22, 42))))
            limb(end, q.normalized(), length * rng.uniform(0.55, 0.7), r * 0.62, depth - 1)

    limb(Vector((0, 0, -0.1)), Vector((0.12, 0.05, 1)).normalized(), 2.4, 0.24, 3)
    return [K.join(limbs, 'deadtree')]


# ---------------------------------------------------------------- windmill

def windmill(K):
    """American water-pumping windmill: tapered timber lattice tower with girts, X braces and a ladder, a deck, the
    iron head with a tail vane, pump rod and pump. The wheel is its own mesh (`windwheel`, hub at the origin, axis
    out of the front) so the game can turn it."""
    h, base, top = WINDMILL['height'], WINDMILL['base'], WINDMILL['top']
    hub = WINDMILL['hub']
    hz, hy = hub[1], -hub[2]
    half = lambda z: base / 2 + (top / 2 - base / 2) * z / h  # noqa: E731
    wood, iron = [], []
    for sx in (-1, 1):
        for sy in (-1, 1):
            wood.append(beam(K, 'leg', (sx * base / 2, sy * base / 2, 0), (sx * top / 2, sy * top / 2, h), 0.16, 0.16))
    levels = [0.4, 2.6, 4.8, 7.0, h - 0.1]
    for z in levels:
        w = half(z)
        for s in (1, -1):
            wood.append(K.box('girt', -w, w, s * w - 0.04, s * w + 0.04, z - 0.06, z + 0.06, 0.004))
            wood.append(K.box('girt', s * w - 0.04, s * w + 0.04, -w, w, z - 0.06, z + 0.06, 0.004))
    for a, b in zip(levels, levels[1:]):
        wa, wb = half(a), half(b)
        for s in (1, -1):
            wood += [beam(K, 'xb', (-wa, s * wa, a), (wb, s * wb, b), 0.06, 0.03), beam(K, 'xb', (wa, s * wa, a), (-wb, s * wb, b), 0.06, 0.03),
                     beam(K, 'xb', (s * wa, -wa, a), (s * wb, wb, b), 0.06, 0.03), beam(K, 'xb', (s * wa, wa, a), (s * wb, -wb, b), 0.06, 0.03)]
    # ladder up the back face, deck at the top
    for x in (-0.22, 0.22):
        wood.append(beam(K, 'lrail', (x, half(0) + 0.08, 0), (x, half(h) + 0.08, h + 0.3), 0.06, 0.04))
    z = 0.35
    while z < h:
        wood.append(K.box('rung', -0.22, 0.22, half(z) + 0.06, half(z) + 0.1, z - 0.02, z + 0.02, 0.003))
        z += 0.35
    wood.append(K.box('deck', -0.85, 0.85, -0.85, 0.85, h, h + 0.08, 0.006))
    # head: mast, gearbox behind the hub, tail boom and vane behind; pump rod down the middle to the pump
    iron += [K.cyl('mast', 0.07, h + 0.08, hz + 0.15, verts=12),
             K.box('gear', -0.22, 0.22, hy + 0.12, 0.15, hz - 0.3, hz + 0.25, 0.02),
             placed(K, K.cyl('shaft', 0.05, 0, 0.3, verts=10), (0, hy + 0.12, hz), (math.pi / 2, 0, 0)),
             K.box('boom', -0.04, 0.04, 0.15, 0.15 + WINDMILL['tail'], hz - 0.04, hz + 0.04, 0.004),
             K.box('vane', -0.012, 0.012, 0.15 + WINDMILL['tail'] - 1.1, 0.15 + WINDMILL['tail'], hz - 0.55, hz + 0.45, 0.004),
             K.cyl('rod', 0.022, 0.9, h, verts=8), K.cyl('pump', 0.09, 0, 0.95, verts=12),
             K.box('spout', 0, 0.45, -0.04, 0.04, 0.7, 0.78, 0.004)]
    # the wheel: 18 twisted sheet blades between two rims, six arms to the hub
    R = WINDMILL['wheelR']
    wheel = [placed(K, K.cyl('hub', 0.16, -0.12, 0.12, verts=14), (0, 0, 0), (math.pi / 2, 0, 0))]
    for k in range(18):
        a = 2 * math.pi * k / 18
        bl = K.box('blade', R * 0.29, R, -0.005, 0.005, -0.08 * R, 0.08 * R, 0.002)
        wheel.append(placed(K, bl, (0, 0, 0), (math.radians(28), a, 0)))
    for rr in (R * 0.6, R - 0.02):
        ring = lathe('rim', [(-0.02, rr - 0.03), (-0.02, rr + 0.03), (0.02, rr + 0.03), (0.02, rr - 0.03), (-0.02, rr - 0.03)], segs=36, cap=False)
        wheel.append(placed(K, ring, (0, 0, 0), (math.pi / 2, 0, 0)))
    for k in range(6):
        a = 2 * math.pi * k / 6
        wheel.append(beam(K, 'arm', (0, 0, 0), (R * math.cos(a), 0, R * math.sin(a)), 0.04, 0.04))
    # the game draws a kit mesh from its geometry alone, so the joined parts must sit at the origin: without this the
    # whole iron head (mast, gearbox, tail) is drawn 9 m low and the wheel seems to hang in the air
    out = [K.join(wood, 'windmill_wood'), K.join(iron, 'windmill_iron'), K.join(wheel, 'windwheel')]
    for ob in out:
        K.apply_tf(ob)
    return out


# ---------------------------------------------------------------- boxcar

def boxcar(K):
    """12 m wooden boxcar along x on two trucks (wheels on rails 2 m apart): planked body, steel posts and braces,
    sliding doors, curved roof with a running board, end ladders, brake wheel, couplers."""
    L, W = 12.0, 3.0
    zb, zt = 1.05, 3.55
    body, iron, roof, walk = [], [], [], []
    body.append(K.box('body', -L / 2, L / 2, -W / 2, W / 2, zb, zt, 0.02))
    for s in (1, -1):
        y0, y1 = sorted((s * W / 2, s * (W / 2 + 0.05)))
        body.append(K.box('door', -1.0, 1.0, y0 + s * 0.03, y1 + s * 0.03, zb + 0.1, zt - 0.15, 0.01))
        for z in (zb + 0.06, zt - 0.08):
            iron.append(K.box('dtrack', -2.2, 2.2, *sorted((s * (W / 2 + 0.02), s * (W / 2 + 0.12))), z - 0.04, z + 0.04, 0.004))
        iron.append(K.box('handle', 0.8, 0.86, *sorted((s * (W / 2 + 0.08), s * (W / 2 + 0.13))), 1.9, 2.6, 0.004))
        posts = [-L / 2 + 0.05, -4.4, -2.8, -1.25, 1.25, 2.8, 4.4, L / 2 - 0.05]
        for x in posts:
            iron.append(K.box('post', x - 0.05, x + 0.05, y0, y1, zb, zt, 0.004))
        for a, b in ((-4.4, -2.8), (2.8, 4.4)):
            iron.append(beam(K, 'brace', (a, s * (W / 2 + 0.025), zb + 0.1), (b, s * (W / 2 + 0.025), zt - 0.1), 0.08, 0.04))
        iron += [K.box('chord', -L / 2, L / 2, y0, y1, zt - 0.1, zt, 0.004), K.box('sill', -L / 2, L / 2, y0, y1, zb - 0.1, zb + 0.08, 0.004)]
    roof.append(K.prism('roof', [(-W / 2 - 0.12, zt), (0, zt + 0.28), (W / 2 + 0.12, zt), (W / 2 + 0.12, zt - 0.05), (0, zt + 0.23), (-W / 2 - 0.12, zt - 0.05)], -L / 2 - 0.1, L / 2 + 0.1, 0))
    walk.append(K.box('walk', -L / 2, L / 2, -0.25, 0.25, zt + 0.27, zt + 0.33, 0.006))
    # underframe, trucks and wheels
    iron += [K.box('csill', -L / 2, L / 2, -0.25, 0.25, 0.8, zb, 0.006)]
    for e in (1, -1):
        iron += [K.box('coupler', *sorted((e * L / 2, e * (L / 2 + 0.55))), -0.12, 0.12, 0.75, 0.95, 0.01),
                 K.box('knuckle', *sorted((e * (L / 2 + 0.45), e * (L / 2 + 0.62))), -0.18, 0.18, 0.7, 1.0, 0.01)]
        for k in range(8):  # end ladder
            iron.append(K.box('rung', *sorted((e * (L / 2 + 0.02), e * (L / 2 + 0.06))), W / 2 - 0.5, W / 2 - 0.1, zb + 0.3 + k * 0.32, zb + 0.33 + k * 0.32, 0.003))
        tx = e * 4.2
        iron.append(K.box('bolster', tx - 0.2, tx + 0.2, -1.3, 1.3, 0.72, 0.82, 0.006))
        for s in (1, -1):
            iron.append(K.box('sframe', tx - 1.2, tx + 1.2, *sorted((s * 1.14, s * 1.24)), 0.38, 0.72, 0.01))
            for ax in (tx - 0.8, tx + 0.8):
                iron.append(placed(K, K.cyl('wheel', 0.45, -0.06, 0.06, verts=20), (ax, s * 1.0, 0.53), (math.pi / 2, 0, 0)))
                iron.append(placed(K, K.cyl('flange', 0.5, -0.015, 0.015, verts=20), (ax, s * 0.93, 0.53), (math.pi / 2, 0, 0)))
        for ax in (tx - 0.8, tx + 0.8):
            iron.append(placed(K, K.cyl('axle', 0.06, -1.1, 1.1, verts=8), (ax, 0, 0.53), (math.pi / 2, 0, 0)))
    # brake staff and wheel on the +x end
    iron.append(K.cyl('staff', 0.025, 1.2, 3.6, x=L / 2 + 0.12, y=-0.9, verts=8))
    bw = lathe('bwheel', [(-0.015, 0.2), (-0.015, 0.26), (0.015, 0.26), (0.015, 0.2), (-0.015, 0.2)], segs=20, cap=False)
    iron.append(placed(K, bw, (L / 2 + 0.12, -0.9, 3.6), (0, 0, 0)))
    return [K.join(body, 'boxcar_body'), K.join(iron, 'boxcar_iron'), K.join(roof, 'boxcar_roof'), K.join(walk, 'boxcar_walk')]


def pieces(K):
    return [*barn(K), *bale(K), *vault(K), *fence(K), *ironfence(K), *graves(K), *deadtree(K), *windmill(K), *boxcar(K)]
