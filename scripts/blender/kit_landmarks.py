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

MAP = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'map'))
BARN = json.load(open(os.path.join(MAP, 'barn.json'), encoding='utf8'))
VAULT = json.load(open(os.path.join(MAP, 'vault.json'), encoding='utf8'))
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


def pieces(K):
    return [*barn(K), *bale(K), *vault(K)]
