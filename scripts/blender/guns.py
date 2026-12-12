"""
The seven first-person weapons, modelled in Blender headless at real size (metres):
  blender --background --factory-startup --python scripts/blender/guns.py -- [--only rifle,knife] [--preview DIR]

Each gun points along +X (Weapon.tsx turns it down -Z), Z up, Y across. Parts are side-profile extrusions, turned
parts and boolean cuts, bevelled so edges catch the light. Materials carry only a NAME - Weapon.tsx's dressGun
gives each its real finish (blued steel, anodised black, walnut, OD green polymer...) - so names must be keys of
gunLook.ts LOOKS.

Every gun also carries named points the game reads instead of hand-tuned numbers:
  pt_grip     where the firing hand's palm closes (pistol grip / wrist)
  pt_support  where the other hand holds it (handguard, pump, under the grip for pistols)
  pt_muzzle   the bore's exit, for the muzzle flash
  pt_sight    the sight line (iron sights, the red dot, the scope's axis), for aiming down sights

Writes public/models/{rifle,revolver,sniper,smg,shotgun,heavypistol,knife}.glb.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

GAME = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ONLY = ARGS[ARGS.index('--only') + 1].split(',') if '--only' in ARGS else None
PREVIEW = ARGS[ARGS.index('--preview') + 1] if '--preview' in ARGS else None
OUT = os.path.join(GAME, 'public', 'models')


# ---------------------------------------------------------------- helpers

def mat(name):
    """Material by finish name (shared across guns so the names stay exact: no .001 suffixes)."""
    m = bpy.data.materials.get(name)
    if m is None:
        m = bpy.data.materials.new(name)
    return m


def finish(ob, name, bevel=0.0, seg=2, smooth=None):
    ob.data.materials.clear()
    ob.data.materials.append(mat(name))
    if bevel > 0:
        b = ob.modifiers.new('bev', 'BEVEL')
        b.width = bevel
        b.segments = seg
        b.limit_method = 'ANGLE'
        b.angle_limit = math.radians(35)
    if smooth is not None:
        for p in ob.data.polygons:
            p.use_smooth = smooth
    return ob


def apply_all(ob):
    for o in bpy.data.objects:
        o.select_set(False)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    for m in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def link(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def cut(target, cutter):
    m = target.modifiers.new('cut', 'BOOLEAN')
    m.operation = 'DIFFERENCE'
    m.solver = 'EXACT'
    m.object = cutter
    for o in bpy.data.objects:
        o.select_set(False)
    bpy.context.view_layer.objects.active = target
    # the cut goes before the bevel, so the cut's own edges are softened too
    if target.modifiers[0].name != 'cut':
        bpy.ops.object.modifier_move_to_index(modifier='cut', index=0)
    bpy.ops.object.modifier_apply(modifier='cut')
    bpy.data.objects.remove(cutter, do_unlink=True)
    return target


def side(name, pts, w, finish_name, y=0.0, bevel=0.0015, holes=()):
    """Side profile [(x, z), ...] extruded across Y to width w, centred on y; `holes` are profiles cut right through."""
    bm = bmesh.new()
    a = [bm.verts.new((x, y - w / 2, z)) for x, z in pts]
    b = [bm.verts.new((x, y + w / 2, z)) for x, z in pts]
    bm.faces.new(a)
    bm.faces.new(list(reversed(b)))
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([a[i], a[j], b[j], b[i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = finish(link(name, bm), finish_name, bevel)
    for h in holes:
        cut(ob, side(name + '_hole', h, w + 0.02, finish_name, y, 0))
    return ob


def box(name, x0, x1, z0, z1, w, finish_name, y=0.0, bevel=0.0012):
    return side(name, [(x0, z0), (x1, z0), (x1, z1), (x0, z1)], w, finish_name, y, bevel)


def turned(name, profile, finish_name, axis='X', at=(0, 0, 0), segs=24, bevel=0.0, smooth=True):
    """Lathe part: profile [(t, r), ...] along the axis from `at`, spun round it."""
    bm = bmesh.new()
    rings = []
    for t, r in profile:
        ring = []
        for k in range(segs):
            a = 2 * math.pi * k / segs
            c, s = r * math.cos(a), r * math.sin(a)
            co = {'X': (at[0] + t, at[1] + c, at[2] + s), 'Y': (at[0] + c, at[1] + t, at[2] + s), 'Z': (at[0] + c, at[1] + s, at[2] + t)}[axis]
            ring.append(bm.verts.new(co))
        rings.append(ring)
    for ra, rb in zip(rings, rings[1:]):
        for k in range(segs):
            bm.faces.new((ra[k], ra[(k + 1) % segs], rb[(k + 1) % segs], rb[k]))
    if profile[0][1] > 1e-5:
        bm.faces.new(list(reversed(rings[0])))
    if profile[-1][1] > 1e-5:
        bm.faces.new(rings[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return finish(link(name, bm), finish_name, bevel, smooth=smooth)


def tube(name, r, x0, x1, finish_name, y=0.0, z=0.0, segs=24):
    """A plain rod along X from x0 to x1."""
    return turned(name, [(0, r), (x1 - x0, r)], finish_name, 'X', (x0, y, z), segs)


def pin(name, r, x, z, w, finish_name, segs=10):
    """A pin or screw head across the gun (along Y), centred."""
    return turned(name, [(-w / 2, r), (w / 2, r)], finish_name, 'Y', (x, 0, z), segs)


def lensed_tube(name, outer, x0, z, r_eye, r_obj, depth=0.012):
    """A scope tube that reads as glass, not as a plugged rod: both mouths are hollow with a lip, and a domed lens
    sits back inside each one. `outer` is the outside profile [(t, r), ...] from the eye end (t 0) to the far end."""
    length = outer[-1][0]
    in_eye, in_obj = r_eye * 0.84, r_obj * 0.88
    profile = [(depth, 0.0), (depth, in_eye * 0.96), (0.0, in_eye), *outer, (length, in_obj), (length - depth, in_obj * 0.96), (length - depth, 0.0)]
    P = [turned(name, profile, 'Black', 'X', (x0, 0, z), 32)]
    # (distance behind the mouth, share of the radius) from the middle of the dome out to its rim
    dome = ((0.0035, 0.0), (0.0042, 0.4), (0.0058, 0.72), (0.0085, 0.99))
    P.append(turned(f'{name}_glass_eye', [(t, k * in_eye) for t, k in dome], 'Glass', 'X', (x0, 0, z), 32))
    P.append(turned(f'{name}_glass_obj', [(length - t, k * in_obj) for t, k in reversed(dome)], 'Glass', 'X', (x0, 0, z), 32))
    return P


def bands(name, x0, z, r, count, finish_name, pitch=0.0042):
    """Raised grip ridges round a scope tube (focus and zoom rings)."""
    return [turned(f'{name}{k}', [(0, r), (pitch * 0.55, r)], finish_name, 'X', (x0 + k * pitch, 0, z), 32) for k in range(count)]


def teeth(name, x0, x1, z, w, finish_name, pitch=0.01):
    """Picatinny rail cross-teeth on top of a rail whose top is at z."""
    out = []
    x = x0
    k = 0
    while x + pitch * 0.5 <= x1:
        out.append(box(f'{name}{k}', x, x + pitch * 0.5, z, z + 0.004, w, finish_name, bevel=0.0004))
        x += pitch
        k += 1
    return out


def curved_mag(name, x_top, z_top, length, depth, width, curve, finish_name, dx0=0.0, plate=True):
    """A curved box magazine: a rectangular section swept down an arc that bends forward, with a base plate.
    dx0 shifts the section fore/aft of the sweep line, so thin offset copies make raised ribs."""
    bm = bmesh.new()
    n = 14
    rings = []
    end = None
    for k in range(n + 1):
        t = k / n
        ang = curve * t
        cx = x_top + math.sin(ang * 0.5) * length * t * 0.9
        cz = z_top - length * t * math.cos(ang * 0.3)
        fx, fz = math.cos(ang), math.sin(ang)
        rings.append([bm.verts.new((cx + (dx0 + dx) * fx, dy, cz + (dx0 + dx) * fz)) for dx, dy in
                      ((-depth / 2, -width / 2), (depth / 2, -width / 2), (depth / 2, width / 2), (-depth / 2, width / 2))])
        end = (cx, cz, ang)
    for ra, rb in zip(rings, rings[1:]):
        for k in range(4):
            bm.faces.new((ra[k], ra[(k + 1) % 4], rb[(k + 1) % 4], rb[k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = finish(link(name, bm), finish_name, 0.0018)
    if not plate:
        return [ob]
    cx, cz, ang = end
    base = box(name + '_base', -depth / 2 - 0.004, depth / 2 + 0.004, -0.006, 0.0, width + 0.004, finish_name, bevel=0.0015)
    base.rotation_euler = (0, -ang, 0)
    base.location = (cx, 0, cz)
    return [ob, base]


def point(name, x, y, z):
    """A named empty the game reads (grip, support, muzzle, sight)."""
    e = bpy.data.objects.new('pt_' + name, None)
    e.location = (x, y, z)
    bpy.context.scene.collection.objects.link(e)
    return e


MAG_FIXED = ('mag_catch', 'mag_release', 'mag_tube', 'mag_cap')


def is_mag(o):
    """Box-magazine parts (named mag*) that come out of the gun on reload; catches and tube mags stay."""
    return o.name.startswith('mag') and not o.name.startswith(MAG_FIXED)


def merge(parts, name):
    """Join parts into one object that the game can find by name."""
    for p in parts:
        apply_all(p)
    for o in bpy.data.objects:
        o.select_set(o in parts)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    ob = bpy.context.active_object
    ob.name = name
    return ob


def gun(name, parts):
    """Join each finish's parts into one mesh (one draw call per finish). A detachable box magazine ('mag', pulled out
    on reload) is joined separately so the game can move it."""
    mags = [p for p in parts if is_mag(p)]
    parts = [p for p in parts if not is_mag(p)]
    named = [merge(mags, 'mag')] if mags else []
    by = {}
    for p in parts:
        apply_all(p)
        by.setdefault(p.data.materials[0].name, []).append(p)
    joined = []
    for fin, obs in by.items():
        for o in bpy.data.objects:
            o.select_set(False)
        for o in obs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = obs[0]
        if len(obs) > 1:
            bpy.ops.object.join()
        ob = bpy.context.active_object
        ob.name = f'{name}_{fin}'
        joined.append(ob)
    return joined + named


def bounds(objs):
    mn = Vector((1e9,) * 3)
    mx = Vector((-1e9,) * 3)
    for o in objs:
        if o.type != 'MESH':
            continue
        for v in o.data.vertices:
            w = o.matrix_world @ v.co
            mn = Vector(map(min, mn, w))
            mx = Vector(map(max, mx, w))
    return mn, mx


def export(name, file, objs, points):
    for o in bpy.data.objects:
        o.select_set(o in objs or o in points)
    path = os.path.join(OUT, file + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_materials='EXPORT',
                              export_normals=True, export_texcoords=False, export_yup=True)
    mn, mx = bounds(objs)
    size = mx - mn
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs)
    print(f'GUN {name} file={file}.glb tris={tris} size=({size.x:.3f},{size.y:.3f},{size.z:.3f}) '
          f'points={sorted(p.name for p in points)} bytes={os.path.getsize(path)}')


def clear():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)


# ---------------------------------------------------------------- guns

def rifle():
    """AK-pattern rifle (milled receiver): blued steel, walnut stock / handguards / pistol grip, ribbed curved
    magazine, hooded front sight, tangent rear sight, cleaning rod, bayonet lug, muzzle nut."""
    P = []
    rec = side('rec', [(-0.2, 0.0), (0.165, 0.0), (0.165, 0.052), (0.15, 0.06), (-0.17, 0.062), (-0.2, 0.056)], 0.034, 'Metal', bevel=0.0018)
    cut(rec, box('port', -0.04, 0.07, 0.03, 0.05, 0.02, 'Metal', y=-0.017, bevel=0))
    for s in (-1, 1):  # milled lightening cuts above the magazine, both sides
        cut(rec, box(f'mill{s}', 0.015, 0.11, 0.008, 0.024, 0.006, 'Metal', y=s * 0.017, bevel=0))
    P.append(rec)
    # stamped dust cover: a rounded steel hump over the receiver with pressed ribs along it and a rear latch tab
    P.append(turned('dust_cover', [(0, 0.0), (0.0, 0.0165), (0.29, 0.0165), (0.3, 0.012), (0.3, 0.0)], 'Metal', 'X', (-0.17, 0, 0.052), 28))
    for y in (-0.008, 0.0, 0.008):
        P.append(tube(f'cover_rib{y}', 0.0022, -0.155, 0.11, 'Metal', y=y, z=0.052 + (0.0165 ** 2 - y * y) ** 0.5, segs=10))
    P.append(box('cover_tab', -0.19, -0.165, 0.052, 0.068, 0.012, 'Metal', bevel=0.002))
    P.append(box('rear_sight_block', 0.12, 0.17, 0.06, 0.078, 0.026, 'Blued', bevel=0.002))
    P.append(side('rear_sight_leaf', [(0.122, 0.078), (0.168, 0.078), (0.168, 0.081), (0.122, 0.085)], 0.014, 'DarkMetal', bevel=0.0005))
    P.append(box('charging_handle', 0.02, 0.04, 0.036, 0.046, 0.022, 'DarkMetal', y=-0.026, bevel=0.002))
    P.append(box('selector', -0.12, 0.03, 0.035, 0.043, 0.003, 'DarkMetal', y=-0.0185, bevel=0.0008))
    P.append(box('mag_catch', -0.004, 0.01, -0.012, 0.004, 0.012, 'DarkMetal', bevel=0.001))
    # front trunnion: a thicker milled block under the rear sight, its top sloping up into the sight base
    P.append(side('trunnion', [(0.1, 0.0), (0.168, 0.0), (0.168, 0.06), (0.12, 0.06), (0.1, 0.052)], 0.038, 'Metal', bevel=0.0022))
    P.append(side('rear_sight_base', [(0.09, 0.06), (0.172, 0.06), (0.172, 0.074), (0.12, 0.074)], 0.03, 'Metal', bevel=0.002))
    # rear trunnion where the stock tangs meet the receiver
    P.append(side('rear_trunnion', [(-0.2, 0.002), (-0.15, 0.002), (-0.15, 0.05), (-0.2, 0.054)], 0.037, 'Metal', bevel=0.002))
    # stiffening ribs pressed along the bottom edge of both sides, and the left side rail plate
    for s in (-1, 1):
        P.append(box(f'stiff{s}', -0.15, 0.1, 0.002, 0.008, 0.003, 'Metal', y=s * 0.0175, bevel=0.0008))
    P.append(box('side_rail', -0.13, -0.02, 0.016, 0.034, 0.004, 'DarkMetal', y=0.0185, bevel=0.0012))
    for x in (-0.12, -0.03):
        P.append(pin(f'rail_screw{x}', 0.0022, x, 0.025, 0.046, 'LightMetal', segs=8))
    # rivet heads, proud of the steel: three on the front trunnion, a pair over the magazine, a pair at the rear
    for x, z in ((0.115, 0.012), (0.15, 0.012), (0.15, 0.045), (0.13, 0.03), (-0.02, 0.006), (0.06, 0.006), (-0.175, 0.012), (-0.175, 0.042)):
        P.append(pin(f'rivet{x}{z}', 0.0032, x, z, 0.0405, 'LightMetal', segs=12))
    P.append(tube('barrel', 0.0085, 0.165, 0.6, 'Blued', z=0.03))
    P.append(turned('muzzle_nut', [(0, 0.0095), (0.024, 0.0095), (0.027, 0.0078), (0.027, 0.0)], 'Blued', 'X', (0.6, 0, 0.03), 20))
    P.append(box('gas_block', 0.36, 0.39, 0.02, 0.075, 0.024, 'Blued', bevel=0.003))
    P.append(tube('gas_tube', 0.0095, 0.17, 0.365, 'DarkMetal', z=0.064))
    P.append(side('front_sight', [(0.53, 0.022), (0.57, 0.022), (0.57, 0.045), (0.563, 0.074), (0.537, 0.074), (0.53, 0.045)], 0.022, 'Blued', bevel=0.002,
                  holes=[[(0.537, 0.05), (0.563, 0.05), (0.563, 0.07), (0.537, 0.07)]]))
    P.append(box('front_post', 0.548, 0.552, 0.045, 0.073, 0.003, 'DarkMetal', bevel=0))
    P.append(box('bayonet_lug', 0.5, 0.526, 0.01, 0.022, 0.012, 'Blued', bevel=0.001))
    P.append(tube('cleaning_rod', 0.0028, 0.17, 0.585, 'LightMetal', z=0.013, segs=8))
    lower = side('handguard_low', [(0.17, 0.004), (0.36, 0.006), (0.36, 0.05), (0.17, 0.052)], 0.038, 'Wood', bevel=0.004)
    for gx in (0.21, 0.25, 0.29):
        for s in (-1, 1):
            cut(lower, box(f'groove{gx}{s}', gx, gx + 0.02, 0.016, 0.022, 0.006, 'Wood', y=s * 0.0195, bevel=0))
    P.append(lower)
    P.append(turned('handguard_up', [(0, 0.012), (0.01, 0.015), (0.17, 0.0145), (0.185, 0.011)], 'Wood', 'X', (0.175, 0, 0.066), 20))
    P.append(side('stock', [(-0.2, 0.054), (-0.2, 0.004), (-0.33, -0.028), (-0.6, -0.07), (-0.6, 0.034), (-0.42, 0.044), (-0.25, 0.056)], 0.04, 'Wood', bevel=0.005))
    P.append(side('stock_plate', [(-0.612, -0.072), (-0.6, -0.072), (-0.6, 0.036), (-0.612, 0.036)], 0.042, 'Blued', bevel=0.002))
    P.append(turned('stock_loop', [(-0.006, 0.006), (0.006, 0.006)], 'Blued', 'Y', (-0.4, 0, -0.04), 12))
    P.append(side('grip', [(-0.075, 0.0), (-0.035, 0.0), (-0.055, -0.1), (-0.098, -0.11), (-0.1, -0.098)], 0.03, 'Wood', bevel=0.005))
    P.append(side('guard', [(-0.04, 0.001), (0.03, 0.001), (0.03, -0.006), (0.01, -0.038), (-0.04, -0.04)], 0.012, 'Blued', bevel=0.0012,
                  holes=[[(-0.034, -0.004), (0.022, -0.004), (0.006, -0.032), (-0.034, -0.034)]]))
    P.append(side('trigger', [(-0.012, 0.0), (-0.004, 0.0), (-0.006, -0.012), (-0.014, -0.026), (-0.018, -0.024)], 0.006, 'DarkMetal', bevel=0.0008))
    P += curved_mag('mag', 0.058, 0.01, 0.3, 0.06, 0.026, 1.2, 'DarkMetal')  # 45-round banana magazine, tucked into the receiver
    for k, d in enumerate((-0.017, 0.0, 0.017)):  # the pressed ribs down each side
        P += curved_mag(f'mag_rib{k}', 0.058, -0.004, 0.275, 0.007, 0.029, 1.2, 'DarkMetal', dx0=d, plate=False)
    # upper handguard retainer, lower handguard retainer and the gas tube lever
    P.append(box('hg_retainer', 0.352, 0.366, 0.004, 0.075, 0.04, 'Blued', bevel=0.0015))
    P.append(box('gt_lever', 0.155, 0.17, 0.062, 0.084, 0.03, 'Blued', bevel=0.0015))
    P.append(pin('gt_lever_pin', 0.0026, 0.162, 0.07, 0.034, 'LightMetal', segs=10))
    for x, z in ((0.35, -0.004), (-0.52, -0.052)):
        P.append(turned(f'swivel{x}', [(-0.006, 0.009), (0.006, 0.009), (0.006, 0.006), (-0.006, 0.006)], 'DarkMetal', 'Y', (x, 0, z - 0.006), 14))
    for k in range(4):
        P.append(box(f'stamp{k}', -0.105 + k * 0.012, -0.097 + k * 0.012, 0.02, 0.028, 0.001, 'DarkMetal', y=-0.0172, bevel=0))
    pts = [point('grip', -0.07, 0, -0.05), point('support', 0.265, 0, -0.016), point('muzzle', 0.627, 0, 0.03), point('sight', 0.0, 0, 0.073)]
    return gun('rifle', P), pts


def revolver():
    """Single-action army revolver: case-hardened frame, blued cylinder and barrel, brass guard, walnut grip."""
    P = []
    frame = side('frame', [(-0.03, -0.02), (0.06, -0.02), (0.06, 0.04), (-0.022, 0.043), (-0.04, 0.03)], 0.03, 'CaseHardened', bevel=0.0015)
    cut(frame, box('win', -0.016, 0.052, -0.012, 0.034, 0.04, 'CaseHardened', bevel=0))  # the window the cylinder turns in
    P.append(frame)
    cyl = turned('cylinder', [(0, 0.0), (0, 0.0175), (0.003, 0.0205), (0.064, 0.0205), (0.066, 0.018), (0.066, 0.0)], 'Blued', 'X', (-0.015, 0, 0.011), 30)
    for k in range(6):  # six chambers bored into its face
        a = 2 * math.pi * k / 6 + math.pi / 6
        cut(cyl, tube(f'ch{k}', 0.0053, 0.035, 0.07, 'Blued', y=math.cos(a) * 0.012, z=0.011 + math.sin(a) * 0.012, segs=12))
    P.append(cyl)
    P.append(tube('base_pin', 0.0035, 0.05, 0.075, 'LightMetal', z=0.011, segs=10))
    P.append(tube('barrel', 0.0078, 0.06, 0.2, 'Blued', z=0.026, segs=24))
    P.append(turned('muzzle_crown', [(0, 0.0078), (0.002, 0.0072), (0.002, 0.004)], 'Blued', 'X', (0.2, 0, 0.026), 24))
    P.append(side('front_sight', [(0.188, 0.033), (0.197, 0.033), (0.196, 0.04), (0.19, 0.04)], 0.003, 'Blued', bevel=0))
    P.append(tube('ejector_housing', 0.0055, 0.06, 0.165, 'Blued', y=-0.007, z=0.012, segs=14))
    P.append(turned('ejector_head', [(0, 0.0045), (0.006, 0.0045), (0.006, 0.0)], 'Blued', 'X', (0.165, -0.007, 0.012), 12))
    P.append(box('gate', -0.026, -0.016, -0.004, 0.026, 0.004, 'CaseHardened', y=-0.0155, bevel=0.001))
    P.append(side('hammer', [(-0.028, 0.03), (-0.018, 0.03), (-0.02, 0.046), (-0.03, 0.06), (-0.046, 0.062), (-0.044, 0.054), (-0.033, 0.047)], 0.008, 'CaseHardened', bevel=0.001))
    P.append(side('trigger', [(-0.006, -0.02), (0.0, -0.02), (-0.006, -0.034), (-0.012, -0.038)], 0.005, 'Blued', bevel=0.0006))
    P.append(side('guard', [(-0.02, -0.018), (0.022, -0.018), (0.01, -0.046), (-0.03, -0.05), (-0.034, -0.04)], 0.012, 'Brass', bevel=0.0012,
                  holes=[[(-0.016, -0.022), (0.014, -0.022), (0.004, -0.041), (-0.026, -0.044), (-0.029, -0.038)]]))
    P.append(side('backstrap', [(-0.04, 0.03), (-0.046, 0.024), (-0.068, -0.03), (-0.078, -0.075), (-0.072, -0.078), (-0.06, -0.034), (-0.036, 0.024)], 0.012, 'Brass', bevel=0.001))
    P.append(side('grip', [(-0.036, 0.0), (-0.03, -0.018), (-0.04, -0.06), (-0.05, -0.08), (-0.076, -0.08), (-0.073, -0.05), (-0.058, -0.012), (-0.044, 0.012)], 0.034, 'Wood', bevel=0.006))
    P.append(pin('grip_screw', 0.0028, -0.055, -0.04, 0.0355, 'LightMetal'))
    for x, z in ((0.0, 0.03), (-0.024, 0.008), (0.045, -0.012)):
        P.append(pin(f'screw{x}{z}', 0.0022, x, z, 0.0315, 'LightMetal'))
    # flutes milled along the cylinder between the chambers, and the frame's side-plate screws
    for k in range(6):
        a = 2 * math.pi * k / 6
        P.append(box(f'flute{k}', -0.008, 0.044, 0.011 + math.sin(a) * 0.0205 - 0.002, 0.011 + math.sin(a) * 0.0205 + 0.002, 0.004, 'DarkMetal', y=math.cos(a) * 0.0205, bevel=0.0008))
    P.append(box('topstrap_groove', -0.03, 0.06, 0.042, 0.0445, 0.006, 'DarkMetal', bevel=0))
    pts = [point('grip', -0.055, 0, -0.028), point('support', -0.06, 0.03, -0.046), point('muzzle', 0.202, 0, 0.026), point('sight', 0.0, 0, 0.042)]
    return gun('revolver', P), pts


def sniper():
    """Precision bolt rifle in an OD-green thumbhole chassis: adjustable cheek riser, butt spike, box magazine,
    heavy barrel with a two-port muzzle brake, big-objective scope on a rail."""
    P = []
    P.append(side('chassis', [(0.42, 0.032), (0.42, 0.0), (0.36, -0.012), (0.06, -0.02), (-0.07, -0.02), (-0.09, -0.025), (-0.105, -0.125),
                            (-0.15, -0.13), (-0.175, -0.115), (-0.2, -0.095), (-0.5, -0.095), (-0.6, -0.11), (-0.64, -0.115), (-0.64, 0.045),
                            (-0.52, 0.045), (-0.34, 0.03), (-0.15, 0.032), (0.0, 0.032)], 0.05, 'Green', bevel=0.004,
                  holes=[[(-0.152, -0.012), (-0.33, -0.006), (-0.33, -0.07), (-0.178, -0.078)]]))  # the thumbhole
    P.append(box('cheek_riser', -0.5, -0.3, 0.03, 0.058, 0.044, 'Green', bevel=0.004))
    for cx in (-0.47, -0.33):
        P.append(turned(f'riser_post{cx}', [(0, 0.004), (0.012, 0.004)], 'DarkMetal', 'Z', (cx, 0, 0.026), 10))
    P.append(box('buttpad', -0.66, -0.64, -0.118, 0.048, 0.052, 'Black', bevel=0.004))
    P.append(turned('spike', [(0, 0.006), (0.05, 0.006), (0.05, 0.0)], 'Black', 'Z', (-0.56, 0, -0.16), 12))
    P.append(turned('spike_foot', [(0, 0.0), (0, 0.012), (0.006, 0.012), (0.006, 0.0)], 'Black', 'Z', (-0.56, 0, -0.166), 14))
    P.append(tube('receiver', 0.018, -0.17, 0.08, 'DarkMetal', z=0.045, segs=28))
    P.append(box('rail', -0.17, 0.08, 0.062, 0.069, 0.016, 'DarkMetal', bevel=0.001))
    P += teeth('rail_t', -0.165, 0.075, 0.069, 0.016, 'DarkMetal')
    P.append(turned('barrel', [(0, 0.014), (0.06, 0.013), (0.54, 0.0095)], 'Blued', 'X', (0.08, 0, 0.045), 24))
    brake = turned('brake', [(0, 0.015), (0.07, 0.015), (0.072, 0.012), (0.072, 0.0)], 'DarkMetal', 'X', (0.62, 0, 0.045), 20)
    for k, bx in enumerate((0.632, 0.652)):
        cut(brake, box(f'port{k}', bx, bx + 0.011, 0.036, 0.054, 0.05, 'DarkMetal', bevel=0))
    P.append(brake)
    P.append(tube('bolt', 0.0095, -0.2, -0.05, 'LightMetal', z=0.05, segs=16))
    P.append(turned('bolt_handle', [(0, 0.004), (0.046, 0.004)], 'LightMetal', 'Y', (-0.12, -0.065, 0.05), 12))
    P.append(turned('bolt_knob', [(0, 0.0), (0.004, 0.009), (0.014, 0.011), (0.022, 0.0)], 'Black', 'Y', (-0.12, -0.089, 0.05), 16))
    P.append(side('guard', [(-0.09, -0.02), (-0.02, -0.02), (-0.025, -0.05), (-0.085, -0.055)], 0.012, 'Black', bevel=0.0015,
                  holes=[[(-0.084, -0.024), (-0.027, -0.024), (-0.031, -0.046), (-0.08, -0.05)]]))
    P.append(side('trigger', [(-0.056, -0.02), (-0.05, -0.02), (-0.054, -0.036), (-0.062, -0.04)], 0.005, 'LightMetal', bevel=0.0006))
    # 5-round box: raked front, two pressed ribs each side, floor plate with a toe, the top round showing
    P.append(side('mag', [(-0.012, -0.012), (0.056, -0.012), (0.05, -0.092), (-0.012, -0.086)], 0.028, 'DarkMetal', bevel=0.002))
    for s in (-1, 1):
        for k, mx in enumerate((0.004, 0.03)):
            P.append(box(f'mag_rib{s}{k}', mx, mx + 0.008, -0.084, -0.046, 0.002, 'DarkMetal', y=s * 0.0148, bevel=0.0006))
    P.append(side('mag_base', [(-0.016, -0.085), (0.054, -0.092), (0.056, -0.101), (-0.016, -0.093)], 0.033, 'Black', bevel=0.0015))
    P.append(tube('mag_round', 0.006, -0.006, 0.04, 'Brass', z=-0.01, segs=14))
    # scope: big objective bell, long tube, eyepiece; elevation, windage and parallax turrets; two rings on the rail
    P += lensed_tube('scope', [(0, 0.022), (0.05, 0.0215), (0.064, 0.015), (0.27, 0.015), (0.32, 0.029), (0.39, 0.03)],
                     -0.2, 0.106, 0.022, 0.03)
    P += bands('focus_ring', -0.184, 0.106, 0.0232, 6, 'DarkMetal')
    P += bands('zoom_ring', -0.128, 0.106, 0.0168, 4, 'DarkMetal')
    P.append(turned('bell_band', [(0, 0.0308), (0.004, 0.0308)], 'LightMetal', 'X', (0.158, 0, 0.106), 32))
    P.append(turned('turret_top', [(0, 0.012), (0.022, 0.012), (0.024, 0.0)], 'Black', 'Z', (0.0, 0, 0.12), 20))
    P.append(turned('turret_side', [(0, 0.012), (0.022, 0.012), (0.024, 0.0)], 'Black', 'Y', (0.0, -0.014, 0.106), 20))
    P.append(turned('turret_parallax', [(0, 0.011), (0.02, 0.011), (0.022, 0.0)], 'Black', 'Y', (0.0, 0.014, 0.106), 20))
    for rx in (-0.09, 0.05):
        P.append(turned(f'ring{rx}', [(0, 0.018), (0.018, 0.018)], 'DarkMetal', 'X', (rx, 0, 0.106), 24))
        P.append(box(f'ring_foot{rx}', rx + 0.002, rx + 0.016, 0.069, 0.09, 0.016, 'DarkMetal', bevel=0.0015))
    for sx, sz in ((-0.45, -0.1), (0.38, -0.014)):
        P.append(turned(f'stud{sx}', [(-0.004, 0.007), (0.004, 0.007)], 'LightMetal', 'Y', (sx, 0, sz - 0.008), 14))
    # fluted heavy barrel, bolt shroud, rail and action screws, QD sling cups
    for k in range(6):
        a = 2 * math.pi * k / 6
        P.append(tube(f'barrel_flute{k}', 0.0022, 0.16, 0.5, 'DarkMetal', y=math.cos(a) * 0.0118, z=0.045 + math.sin(a) * 0.0118, segs=8))
    P.append(turned('bolt_shroud', [(0, 0.0), (0, 0.013), (0.03, 0.014), (0.035, 0.0)], 'DarkMetal', 'X', (-0.235, 0, 0.05), 20))
    for x in (-0.14, -0.06, 0.04):
        P.append(pin(f'rail_screw{x}', 0.0025, x, 0.066, 0.02, 'LightMetal', segs=10))
    for x in (-0.1, 0.03):
        P.append(pin(f'action_screw{x}', 0.003, x, 0.0, 0.054, 'LightMetal', segs=10))
    P.append(pin('qd_cup', 0.006, -0.52, -0.06, 0.054, 'DarkMetal', segs=14))
    # folded bipod on its stud, and slots milled along the fore-end
    P.append(box('bipod_yoke', 0.36, 0.39, -0.028, -0.008, 0.044, 'DarkMetal', bevel=0.003))
    for s in (-1, 1):
        P.append(tube(f'bipod_leg{s}', 0.0055, 0.18, 0.372, 'DarkMetal', y=s * 0.017, z=-0.028, segs=12))
        P.append(tube(f'bipod_sleeve{s}', 0.0072, 0.27, 0.345, 'Black', y=s * 0.017, z=-0.028, segs=12))
        P.append(turned(f'bipod_foot{s}', [(0, 0.0), (0, 0.009), (0.014, 0.0075), (0.014, 0.0)], 'Black', 'X', (0.168, s * 0.017, -0.028), 12))
        for k in range(4):
            P.append(box(f'slot{s}{k}', 0.12 + k * 0.055, 0.155 + k * 0.055, 0.008, 0.018, 0.002, 'Black', y=s * 0.0253, bevel=0.0008))
    pts = [point('grip', -0.13, 0, -0.065), point('support', 0.25, 0, -0.036), point('muzzle', 0.692, 0, 0.045), point('sight', 0.0, 0, 0.106)]
    return gun('sniper', P), pts


def smg():
    """Modern 9 mm carbine: black anodised upper and lower, slotted free-float handguard, full-length top rail,
    tube red-dot sight, flash hider, skeleton collapsible stock on a buffer tube, polymer grip, near-straight mag."""
    P = []
    upper = side('upper', [(-0.13, 0.02), (0.1, 0.02), (0.1, 0.065), (-0.13, 0.065)], 0.034, 'Black2', bevel=0.002)
    cut(upper, box('port', -0.05, 0.02, 0.03, 0.05, 0.02, 'Black2', y=-0.017, bevel=0))
    P.append(upper)
    P.append(side('lower', [(-0.11, 0.02), (0.078, 0.02), (0.078, -0.025), (0.028, -0.025), (0.028, 0.0), (-0.11, 0.0)], 0.032, 'Black2', bevel=0.002))
    hg = side('handguard', [(0.1, 0.006), (0.32, 0.006), (0.32, 0.065), (0.1, 0.065)], 0.042, 'Black2', bevel=0.004)
    for i in range(6):  # slots through both sides, two rows
        x = 0.118 + i * 0.033
        for zc in (0.02, 0.043):
            cut(hg, box(f'slot{i}{zc}', x, x + 0.022, zc - 0.0035, zc + 0.0035, 0.06, 'Black2', bevel=0))
    P.append(hg)
    P.append(box('rail', -0.13, 0.32, 0.065, 0.071, 0.022, 'Black2', bevel=0.0008))
    P += teeth('rail_t', -0.125, 0.315, 0.071, 0.022, 'Black2')
    P.append(tube('barrel', 0.0075, 0.32, 0.345, 'DarkMetal', z=0.042, segs=18))
    hider = turned('hider', [(0, 0.0105), (0.03, 0.0105), (0.031, 0.0085), (0.031, 0.0)], 'DarkMetal', 'X', (0.345, 0, 0.042), 18)
    cut(hider, box('hider_slot', 0.358, 0.378, 0.036, 0.048, 0.03, 'DarkMetal', bevel=0))
    P.append(hider)
    P.append(box('charging_handle', -0.15, -0.13, 0.05, 0.063, 0.04, 'Black2', bevel=0.0015))
    P.append(box('mag_release', 0.04, 0.052, 0.004, 0.014, 0.036, 'Black2', bevel=0.001))
    P.append(side('grip', [(-0.065, 0.0), (-0.03, 0.0), (-0.045, -0.1), (-0.088, -0.108), (-0.09, -0.095)], 0.03, 'Black', bevel=0.005))
    P.append(side('guard', [(-0.04, 0.001), (0.028, 0.001), (0.028, -0.006), (0.012, -0.034), (-0.04, -0.036)], 0.012, 'Black2', bevel=0.0012,
                  holes=[[(-0.034, -0.004), (0.02, -0.004), (0.006, -0.029), (-0.034, -0.031)]]))
    P.append(side('trigger', [(-0.012, 0.0), (-0.005, 0.0), (-0.008, -0.014), (-0.016, -0.02)], 0.005, 'DarkMetal', bevel=0.0006))
    P += curved_mag('mag', 0.0525, -0.02, 0.2, 0.04, 0.022, 0.42, 'DarkMetal')  # 30-round 9 mm stick
    for k, d in enumerate((-0.01, 0.006)):  # pressed ribs, as on the rifle magazine
        P += curved_mag(f'mag_rib{k}', 0.0525, -0.04, 0.165, 0.005, 0.025, 0.42, 'DarkMetal', dx0=d, plate=False)
    P.append(tube('mag_round', 0.005, 0.037, 0.066, 'Brass', z=-0.018, segs=12))
    P.append(tube('stock_buffer', 0.014, -0.33, -0.13, 'Black2', z=0.045, segs=20))
    P.append(side('stock', [(-0.25, 0.064), (-0.37, 0.064), (-0.385, 0.04), (-0.385, -0.055), (-0.36, -0.06), (-0.33, -0.05), (-0.24, 0.025), (-0.24, 0.064)],
                  0.035, 'Black', bevel=0.003, holes=[[(-0.275, 0.027), (-0.357, 0.027), (-0.357, -0.04)]]))
    P.append(box('stock_pad', -0.395, -0.385, -0.062, 0.066, 0.038, 'Black', bevel=0.003))
    # tube red dot on its riser: an open tube (an opaque lens would black out the sight picture) with the dot inside
    P.append(box('rd_mount', -0.03, 0.026, 0.075, 0.09, 0.028, 'Black2', bevel=0.002))
    rd = turned('rd_tube', [(0, 0.016), (0.056, 0.016)], 'Black2', 'X', (-0.03, 0, 0.104), 24)
    cut(rd, tube('rd_bore', 0.0132, -0.04, 0.04, 'Black2', z=0.104, segs=24))
    P.append(rd)
    P.append(turned('rd_knob', [(0, 0.006), (0.008, 0.006), (0.009, 0.0)], 'Black2', 'Y', (0.0, -0.016, 0.104), 14))
    P.append(turned('rd_dot', [(0, 0.0), (0.0006, 0.0012), (0.0012, 0.0)], 'Dot', 'X', (0.023, 0, 0.104), 8))
    # forward assist, port cover with its rib, takedown pins, shell deflector, handguard and rail screws
    P.append(turned('forward_assist', [(0, 0.007), (0.02, 0.007), (0.022, 0.0)], 'Black2', 'Y', (-0.09, 0.017, 0.05), 14))
    P.append(box('port_cover', -0.052, 0.022, 0.028, 0.052, 0.002, 'Black', y=-0.0185, bevel=0.0005))
    P.append(box('cover_rib', -0.052, 0.022, 0.039, 0.042, 0.002, 'Black2', y=-0.0195, bevel=0.0003))
    P.append(box('deflector', -0.07, -0.052, 0.03, 0.055, 0.006, 'Black2', y=-0.018, bevel=0.001))
    for x, z in ((-0.1, 0.01), (0.068, 0.01), (-0.02, 0.012)):
        P.append(pin(f'tdpin{x}', 0.0035, x, z, 0.036, 'DarkMetal', segs=12))
    for x in (0.13, 0.2, 0.27):
        P.append(pin(f'hg_screw{x}', 0.0025, x, 0.058, 0.046, 'DarkMetal', segs=10))
    pts = [point('grip', -0.062, 0, -0.05), point('support', 0.18, 0, -0.014), point('muzzle', 0.376, 0, 0.042), point('sight', 0.0, 0, 0.104)]
    return gun('smg', P), pts


def shotgun():
    """Tactical pump shotgun: black receiver with a short rail, extended magazine tube and barrel clamp, ribbed
    polymer pump, pistol grip, skeleton stock carrying five red shells, bead front sight."""
    P = []
    rec = side('rec', [(-0.1, -0.03), (0.12, -0.03), (0.12, 0.03), (0.09, 0.036), (-0.07, 0.036), (-0.1, 0.026)], 0.036, 'Black2', bevel=0.0025)
    cut(rec, box('port', -0.01, 0.08, 0.0, 0.024, 0.02, 'Black2', y=-0.018, bevel=0))
    cut(rec, box('load', -0.02, 0.07, -0.036, -0.024, 0.024, 'Black2', bevel=0))
    P.append(rec)
    P.append(box('rail', -0.06, 0.08, 0.036, 0.042, 0.02, 'Black2', bevel=0.0008))
    P += teeth('rail_t', -0.056, 0.076, 0.042, 0.02, 'Black2')
    P.append(tube('barrel', 0.0115, 0.12, 0.6, 'Black2', z=0.016, segs=26))
    P.append(turned('muzzle', [(0, 0.0115), (0.003, 0.0105), (0.003, 0.0078)], 'Black2', 'X', (0.6, 0, 0.016), 26))
    P.append(turned('bead', [(0, 0.0), (0.0015, 0.0025), (0.004, 0.0)], 'Brass', 'Z', (0.59, 0, 0.0275), 12))
    P.append(tube('mag_tube', 0.0105, 0.12, 0.5, 'Black2', z=-0.014, segs=20))
    P.append(turned('mag_cap', [(0, 0.0105), (0.012, 0.0105), (0.014, 0.0)], 'Black2', 'X', (0.5, 0, -0.014), 20))
    P.append(box('clamp', 0.47, 0.49, -0.027, 0.03, 0.03, 'Black2', bevel=0.003))
    pump = turned('pump', [(0, 0.0), (0, 0.017), (0.008, 0.021), (0.15, 0.021), (0.158, 0.017), (0.158, 0.0)], 'Black', 'X', (0.2, 0, -0.01), 26)
    for k in range(8):
        cut(pump, turned(f'groove{k}', [(0, 0.024), (0.005, 0.024), (0.005, 0.0195), (0.0, 0.0195)], 'Black', 'X', (0.22 + k * 0.016, 0, -0.01), 26))
    P.append(pump)
    for s in (-1, 1):  # action bars from the pump back into the receiver
        P.append(box(f'bar{s}', 0.12, 0.2, -0.008, -0.003, 0.002, 'LightMetal', y=s * 0.0125, bevel=0))
    P.append(side('guard', [(-0.06, -0.03), (0.0, -0.03), (-0.01, -0.064), (-0.06, -0.068)], 0.012, 'Black2', bevel=0.0012,
                  holes=[[(-0.054, -0.034), (-0.006, -0.034), (-0.014, -0.06), (-0.054, -0.063)]]))
    P.append(side('trigger', [(-0.03, -0.031), (-0.024, -0.031), (-0.028, -0.048), (-0.036, -0.053)], 0.005, 'LightMetal', bevel=0.0006))
    P.append(pin('safety', 0.003, -0.062, -0.034, 0.04, 'Black2'))
    P.append(side('grip', [(-0.1, -0.03), (-0.065, -0.03), (-0.085, -0.125), (-0.125, -0.13), (-0.13, -0.115)], 0.03, 'Black', bevel=0.005))
    P.append(box('stock_hinge', -0.135, -0.1, -0.01, 0.03, 0.03, 'Black2', bevel=0.002))
    P.append(side('stock', [(-0.135, 0.03), (-0.135, -0.01), (-0.2, -0.02), (-0.46, -0.04), (-0.48, -0.09), (-0.5, -0.1), (-0.5, 0.04), (-0.46, 0.045), (-0.3, 0.035)],
                  0.03, 'Black', bevel=0.003, holes=[[(-0.22, 0.01), (-0.42, 0.003), (-0.42, -0.024), (-0.22, -0.006)]]))
    P.append(box('stock_pad', -0.515, -0.5, -0.105, 0.05, 0.04, 'Black', bevel=0.003))
    P.append(box('stock_carrier', -0.47, -0.33, 0.035, 0.05, 0.034, 'Black', bevel=0.002))
    for i in range(5):  # shells across the carrier, brass heads to the left
        x = -0.455 + i * 0.027
        P.append(turned(f'stock_shell{i}', [(-0.026, 0.0095), (0.02, 0.0095), (0.022, 0.008), (0.022, 0.0)], 'Shell', 'Y', (x, 0, 0.06), 16))
        P.append(turned(f'stock_head{i}', [(0, 0.0), (0, 0.0103), (0.012, 0.0103), (0.012, 0.0)], 'Brass', 'Y', (x, -0.038, 0.06), 16))
    P.append(box('stock_band', -0.47, -0.33, 0.052, 0.068, 0.012, 'Black', bevel=0.002))  # elastic band over the shells
    # vented heat shield over the barrel, receiver pins, slide release, front sling mount
    shield = side('heat_shield', [(0.13, 0.024), (0.34, 0.024), (0.34, 0.032), (0.13, 0.032)], 0.026, 'Black2', bevel=0.003)
    for k in range(6):
        cut(shield, box(f'vent{k}', 0.15 + k * 0.03, 0.165 + k * 0.03, 0.02, 0.036, 0.008, 'Black2', bevel=0))
    P.append(shield)
    for x, z in ((-0.06, -0.02), (0.08, -0.02), (0.1, 0.02)):
        P.append(pin(f'rec_pin{x}', 0.0032, x, z, 0.038, 'LightMetal', segs=12))
    P.append(box('slide_release', -0.075, -0.06, -0.034, -0.026, 0.004, 'LightMetal', y=-0.0185, bevel=0.0008))
    P.append(turned('sling_mount', [(-0.004, 0.006), (0.004, 0.006)], 'Black2', 'Y', (0.48, 0, -0.033), 12))
    pts = [point('grip', -0.094, 0, -0.075), point('support', 0.28, 0, -0.046), point('muzzle', 0.603, 0, 0.016), point('sight', 0.0, 0, 0.076)]
    return gun('shotgun', P), pts


def heavy():
    """1911-pattern pistol: serrated slide, checkered dark walnut grips on screws, safeties, barrel bushing."""
    P = []
    slide = side('slide', [(-0.075, 0.022), (0.13, 0.022), (0.13, 0.05), (0.124, 0.056), (-0.07, 0.056), (-0.075, 0.05)], 0.024, 'Blued', bevel=0.002)
    cut(slide, box('port', 0.0, 0.045, 0.036, 0.06, 0.016, 'Blued', y=-0.012, bevel=0))
    for k in range(9):  # rear cocking serrations, both sides
        sx = -0.068 + k * 0.0045
        for s in (-1, 1):
            cut(slide, box(f'ser{k}{s}', sx, sx + 0.0018, 0.026, 0.052, 0.004, 'Blued', y=s * 0.012, bevel=0))
    P.append(slide)
    P.append(tube('barrel_vis', 0.0072, 0.0, 0.046, 'LightMetal', z=0.041, segs=16))
    P.append(turned('bushing', [(0, 0.0105), (0.006, 0.0105), (0.006, 0.0052)], 'DarkMetal', 'X', (0.13, 0, 0.038), 22))
    P.append(side('front_sight', [(0.118, 0.056), (0.125, 0.056), (0.124, 0.062), (0.12, 0.062)], 0.0035, 'Blued', bevel=0))
    P.append(side('rear_sight', [(-0.068, 0.056), (-0.05, 0.056), (-0.052, 0.063), (-0.066, 0.063)], 0.012, 'Blued', bevel=0.0006))
    P.append(side('frame', [(-0.07, 0.022), (0.128, 0.022), (0.128, 0.008), (0.03, 0.006), (0.015, -0.03), (-0.035, -0.03), (-0.045, -0.12),
                            (-0.085, -0.12), (-0.09, -0.11), (-0.08, -0.004), (-0.076, 0.016)], 0.022, 'Blued', bevel=0.0018,
                  holes=[[(-0.022, -0.002), (0.025, -0.002), (0.008, -0.026), (-0.022, -0.026)]]))
    P.append(side('beavertail', [(-0.076, 0.016), (-0.08, -0.004), (-0.096, 0.008), (-0.094, 0.016)], 0.02, 'Blued', bevel=0.0015))
    P.append(side('hammer', [(-0.074, 0.03), (-0.082, 0.036), (-0.09, 0.05), (-0.084, 0.054), (-0.074, 0.044)], 0.007, 'DarkMetal', bevel=0.0008))
    P.append(side('trigger', [(-0.004, 0.0), (0.004, 0.0), (0.004, -0.008), (-0.004, -0.01)], 0.008, 'LightMetal', bevel=0.0008))
    P.append(box('thumb_safety', -0.064, -0.04, 0.013, 0.02, 0.003, 'DarkMetal', y=0.0125, bevel=0.0006))
    P.append(box('slide_stop', -0.006, 0.03, 0.013, 0.019, 0.003, 'DarkMetal', y=0.0125, bevel=0.0006))
    P.append(pin('mag_release', 0.0045, -0.031, -0.014, 0.025, 'DarkMetal', 12))
    for s in (-1, 1):  # dark walnut grip panels, checkered, each on two screws
        panel = side(f'panel{s}', [(-0.04, -0.006), (-0.048, -0.112), (-0.084, -0.112), (-0.078, -0.006)], 0.004, 'DarkWood', y=s * 0.0125, bevel=0.0012)
        for k in range(7):
            gz = -0.016 - k * 0.013
            cut(panel, box(f'chk{s}{k}', -0.09, -0.035, gz, gz + 0.0012, 0.0016, 'DarkWood', y=s * 0.0145, bevel=0))
        P.append(panel)
        for gz in (-0.024, -0.096):
            P.append(turned(f'gs{s}{gz}', [(0, 0.0028), (0.0012, 0.0028), (0.0012, 0.0)], 'LightMetal', 'Y', (-0.06, s * 0.0145 - (0.0012 if s < 0 else 0), gz), 10))
    # the whole 7-round magazine sits inside the grip frame, so a reload pulls out a magazine and not just its plate
    P.append(side('mag', [(-0.04, -0.004), (-0.072, -0.004), (-0.082, -0.118), (-0.05, -0.118)], 0.016, 'LightMetal', bevel=0.0015))
    P.append(tube('mag_round', 0.0055, -0.07, -0.046, 'Brass', z=-0.002, segs=12))
    P.append(side('mag_base', [(-0.09, -0.12), (-0.04, -0.12), (-0.036, -0.131), (-0.09, -0.131)], 0.025, 'Black', bevel=0.0018))
    # front cocking serrations, plunger tube, extractor and the slide-stop pin through the frame
    for k in range(6):
        P.append(box(f'fser{k}', 0.09 + k * 0.0045, 0.0918 + k * 0.0045, 0.028, 0.05, 0.0008, 'DarkMetal', y=0.0124, bevel=0))
        P.append(box(f'fserl{k}', 0.09 + k * 0.0045, 0.0918 + k * 0.0045, 0.028, 0.05, 0.0008, 'DarkMetal', y=-0.0124, bevel=0))
    P.append(tube('plunger_tube', 0.0025, -0.05, -0.02, 'DarkMetal', y=-0.0125, z=0.025, segs=10))
    P.append(box('extractor', -0.045, 0.0, 0.045, 0.048, 0.001, 'DarkMetal', y=0.0122, bevel=0))
    P.append(pin('stop_pin', 0.0028, 0.03, 0.016, 0.026, 'LightMetal', segs=10))
    pts = [point('grip', -0.062, 0, -0.042), point('support', -0.064, 0.03, -0.06), point('muzzle', 0.136, 0, 0.038), point('sight', 0.0, 0, 0.0625)]
    return gun('heavy', P), pts


def knife():
    """Bowie knife: clip-point blade ground to an edge with a fuller, brass guard and pommel, pinned walnut handle."""
    P = []
    spine = [(0.0, 0.016), (0.17, 0.016), (0.2, 0.012), (0.255, 0.0)]  # top edge, to the clipped point
    belly = [(0.22, -0.016), (0.12, -0.024), (0.0, -0.022)]  # cutting edge back to the ricasso
    outline = spine + belly
    bm = bmesh.new()
    # cross-section: full thickness along the spine, ground almost to nothing along the edge
    half = lambda z: 0.0028 if z > 0.004 else 0.0004  # noqa: E731
    a = [bm.verts.new((x, -half(z), z)) for x, z in outline]
    b = [bm.verts.new((x, half(z), z)) for x, z in outline]
    bm.faces.new(a)
    bm.faces.new(list(reversed(b)))
    for i in range(len(outline)):
        j = (i + 1) % len(outline)
        bm.faces.new([a[i], a[j], b[j], b[i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    blade = finish(link('blade', bm), 'LightMetal', 0.0004)
    for s in (-1, 1):
        cut(blade, box(f'fuller{s}', 0.03, 0.15, 0.006, 0.011, 0.002, 'LightMetal', y=s * 0.0029, bevel=0))
    P.append(blade)
    P.append(side('guard', [(-0.008, -0.036), (0.0, -0.036), (0.0, 0.03), (-0.008, 0.03)], 0.016, 'Brass', bevel=0.003))
    P.append(side('handle', [(-0.008, -0.018), (-0.13, -0.022), (-0.135, 0.008), (-0.008, 0.014)], 0.024, 'DarkWood', bevel=0.006))
    for hx in (-0.04, -0.09):
        P.append(pin(f'rivet{hx}', 0.003, hx, -0.002, 0.0255, 'Brass'))
    pommel = turned('pommel', [(0, 0.0), (0, 0.016), (0.008, 0.017), (0.016, 0.012), (0.018, 0.0)], 'Brass', 'X', (-0.15, 0, -0.005), 20)
    pommel.scale = (1, 0.75, 1)
    P.append(pommel)
    return gun('knife', P), [point('grip', -0.07, 0, -0.004)]


def double():
    """Side-by-side coach gun: case-hardened boxlock action with a top lever and twin triggers, blued barrels on a
    hinge (exported as their own node 'break', origin on the hinge pin, so the game can swing them open), walnut
    splinter fore-end and straight-grip stock, brass bead."""
    P = []
    B = []  # the hinged barrel group
    HX, HZ = 0.06, -0.022
    for s in (-1, 1):
        B.append(tube(f'barrel{s}', 0.0105, HX, 0.56, 'Blued', y=s * 0.0105, z=0.0, segs=24))
        B.append(turned(f'bore{s}', [(0, 0.0105), (0.002, 0.0098), (0.002, 0.0078)], 'Black', 'X', (0.56, s * 0.0105, 0.0), 20))
    B.append(box('rib', 0.07, 0.555, 0.008, 0.013, 0.008, 'Blued', bevel=0.0008))
    B.append(box('lowrib', 0.07, 0.5, -0.013, -0.008, 0.012, 'Blued', bevel=0.0008))
    B.append(turned('bead', [(0, 0.0), (0.0015, 0.0022), (0.0035, 0.0)], 'Brass', 'Z', (0.545, 0, 0.013), 12))
    B.append(box('lump', HX - 0.004, 0.12, -0.03, -0.01, 0.03, 'Blued', bevel=0.002))
    B.append(side('forend', [(0.085, -0.012), (0.29, -0.012), (0.3, -0.02), (0.28, -0.034), (0.1, -0.036), (0.085, -0.028)], 0.034, 'Wood', bevel=0.004))
    B.append(box('forend_iron', 0.075, 0.1, -0.034, -0.014, 0.03, 'CaseHardened', bevel=0.002))
    # action: boxlock frame with rounded fences, hinge pin, top lever and safety on the tang
    act = side('action', [(-0.075, -0.034), (HX, -0.034), (HX + 0.004, -0.024), (HX, 0.012), (0.02, 0.016), (-0.05, 0.016), (-0.075, 0.006)], 0.046, 'CaseHardened', bevel=0.004)
    P.append(act)
    for s in (-1, 1):
        P.append(turned(f'fence{s}', [(0, 0.0), (0, 0.014), (0.006, 0.0125), (0.01, 0.0)], 'CaseHardened', 'X', (HX - 0.012, s * 0.0105, 0.0), 18))
    P.append(pin('hinge_pin', 0.006, HX, HZ, 0.05, 'CaseHardened', 16))
    P.append(side('lever', [(-0.05, 0.016), (-0.02, 0.016), (-0.03, 0.022), (-0.075, 0.024), (-0.08, 0.02)], 0.012, 'Blued', bevel=0.0015))
    P.append(box('safety', -0.09, -0.08, 0.016, 0.02, 0.008, 'Blued', bevel=0.0008))
    P.append(side('guard', [(-0.07, -0.034), (0.0, -0.034), (-0.012, -0.066), (-0.07, -0.07), (-0.1, -0.06)], 0.01, 'Blued', bevel=0.0012,
                  holes=[[(-0.064, -0.038), (-0.006, -0.038), (-0.016, -0.062), (-0.064, -0.064)]]))
    for i, x in enumerate((-0.022, -0.042)):
        P.append(side(f'trigger{i}', [(x, -0.034), (x + 0.006, -0.034), (x + 0.002, -0.05), (x - 0.006, -0.056)], 0.005, 'Blued', bevel=0.0006))
    # walnut straight-grip stock
    P.append(side('stock', [(-0.075, 0.014), (-0.075, -0.034), (-0.1, -0.044), (-0.2, -0.05), (-0.42, -0.1), (-0.43, -0.095), (-0.43, 0.03), (-0.2, 0.012), (-0.1, 0.016)],
                  0.036, 'Wood', bevel=0.006))
    P.append(box('stock_plate', -0.44, -0.43, -0.1, 0.032, 0.04, 'Blued', bevel=0.002))
    for s in (-1, 1):
        P.append(side(f'engrave{s}', [(-0.062, -0.026), (0.034, -0.026), (0.048, -0.008), (0.03, 0.006), (-0.05, 0.006)], 0.001, 'Brass', y=s * 0.0232, bevel=0))
        P.append(side(f'engrave_in{s}', [(-0.054, -0.021), (0.03, -0.021), (0.04, -0.008), (0.027, 0.001), (-0.045, 0.001)], 0.001, 'CaseHardened', y=s * 0.0237, bevel=0))
        for k, (x, z) in enumerate(((-0.03, -0.012), (-0.008, -0.006), (0.014, -0.012))):
            P.append(turned(f'scroll{s}{k}', [(0, 0.007), (0.001, 0.007), (0.001, 0.0045), (0, 0.0045)], 'Brass', 'Y', (x, s * 0.0238, z), 16))
        for k in range(7):
            P.append(side(f'checker_grip{s}{k}', [(-0.17 + k * 0.011, -0.034), (-0.168 + k * 0.011, -0.034), (-0.148 + k * 0.011, -0.012), (-0.15 + k * 0.011, -0.012)],
                          0.001, 'DarkWood', y=s * 0.0182, bevel=0))
    objs = gun('double', P)
    for s in (-1, 1):
        for k in range(9):
            B.append(side(f'checker_fore{s}{k}', [(0.13 + k * 0.012, -0.03), (0.132 + k * 0.012, -0.03), (0.148 + k * 0.012, -0.016), (0.146 + k * 0.012, -0.016)],
                          0.001, 'DarkWood', y=s * 0.0172, bevel=0))
    # barrels join into one object (both finishes kept as primitives) whose origin is the hinge pin
    for o in B:
        apply_all(o)
    for o in bpy.data.objects:
        o.select_set(o in B)
    bpy.context.view_layer.objects.active = B[0]
    bpy.ops.object.join()
    brk = bpy.context.active_object
    brk.name = 'break'
    bpy.context.scene.cursor.location = (HX, 0, HZ)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    # side-plate screws on the action, a top rib between the barrels and a sling swivel under the stock
    for x, z in ((-0.06, 0.0), (-0.035, -0.02), (-0.06, -0.025)):
        P.append(pin(f'plate_screw{x}{z}', 0.0028, x, z, 0.03, 'LightMetal', segs=10))
    P.append(turned('swivel', [(-0.003, 0.007), (0.003, 0.007)], 'Blued', 'Y', (-0.33, 0, -0.082), 12))
    pts = [point('grip', -0.1, 0, -0.045), point('support', 0.2, 0, -0.034), point('muzzle', 0.56, 0, 0.0), point('sight', 0.0, 0, 0.034)]
    return objs + [brk], pts


def optic(name, length, r_eye, r_tube, r_obj, axis):
    """A clamp-on scope: origin on the rail under its middle, pointing +X. Eyepiece, tube, objective bell, glass at
    both ends, elevation and windage turrets, two clamp feet."""
    P = []
    h = length / 2
    P += lensed_tube('body', [(0, r_eye), (length * 0.18, r_eye), (length * 0.26, r_tube), (length * 0.66, r_tube),
                              (length * 0.8, r_obj), (length, r_obj)], -h, axis, r_eye, r_obj, 0.01)
    P += bands('eye_ring', -h + 0.012, axis, r_eye + 0.001, 2, 'DarkMetal')
    P.append(turned('turret_top', [(0, 0.009), (0.013, 0.009), (0.015, 0.0)], 'DarkMetal', 'Z', (-0.004, 0, axis + r_tube - 0.002), 18))
    P.append(turned('turret_side', [(0, 0.008), (0.012, 0.008), (0.014, 0.0)], 'DarkMetal', 'Y', (-0.004, -r_tube + 0.002, axis), 18))
    P.append(box('clamp', -length * 0.24, length * 0.18, 0.0, 0.008, 0.026, 'DarkMetal', bevel=0.0015))
    for k, x in enumerate((-length * 0.2, length * 0.1)):
        P.append(box(f'foot{k}', x, x + 0.012, 0.006, axis - r_tube + 0.003, 0.014, 'DarkMetal', bevel=0.0012))
    P.append(pin('clamp_screw', 0.004, 0.0, 0.004, 0.032, 'LightMetal'))
    return gun(name, P), [point('sight', 0.0, 0, axis)]


def scope2x():
    return optic('scope2x', 0.1, 0.019, 0.015, 0.021, 0.032)


def scope4x():
    return optic('scope4x', 0.17, 0.019, 0.015, 0.027, 0.038)


def scopered():
    """Open red dot: a base on the rail, a window frame with nothing in it (so the sight line is clear) and the dot."""
    P = [box('base', -0.032, 0.03, 0.0, 0.012, 0.028, 'DarkMetal', bevel=0.0015), box('deck', -0.028, 0.022, 0.01, 0.018, 0.03, 'Black', bevel=0.002)]
    for k, y in enumerate((-0.014, 0.014)):
        P.append(box(f'post{k}', 0.008, 0.024, 0.016, 0.048, 0.004, 'Black', y=y, bevel=0.0012))
    P.append(box('brow', 0.008, 0.024, 0.046, 0.052, 0.032, 'Black', bevel=0.002))
    P.append(turned('dot', [(0, 0.0), (0.0006, 0.0014), (0.0012, 0.0)], 'Dot', 'X', (0.016, 0, 0.032), 8))
    P.append(pin('clamp_screw', 0.004, 0.0, 0.006, 0.034, 'LightMetal'))
    return gun('scopered', P), [point('sight', 0.0, 0, 0.032)]


GUNS = {
    'scope2x': (scope2x, 'scope2x'),
    'scope4x': (scope4x, 'scope4x'),
    'scopered': (scopered, 'scopeRed'),
    'rifle': (rifle, 'rifle'),
    'pistol': (revolver, 'revolver'),
    'sniper': (sniper, 'sniper'),
    'smg': (smg, 'smg'),
    'shotgun': (shotgun, 'shotgun'),
    'heavy': (heavy, 'heavypistol'),
    'double': (double, 'double'),
    'knife': (knife, 'knife'),
}
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import guns_new  # noqa: E402

THIS = sys.modules[__name__]
GUNS.update({key: ((lambda b=build: b(THIS)), file) for key, (build, file) in guns_new.GUNS.items()})

PREVIEW_COLOURS = {'Blued': (0.13, 0.15, 0.18), 'DarkMetal': (0.18, 0.19, 0.2), 'Metal': (0.35, 0.36, 0.38), 'LightMetal': (0.62, 0.64, 0.66),
                   'CaseHardened': (0.4, 0.38, 0.36), 'Brass': (0.75, 0.56, 0.22), 'Wood': (0.45, 0.2, 0.1), 'DarkWood': (0.25, 0.14, 0.08),
                   'Black': (0.06, 0.06, 0.06), 'Black2': (0.1, 0.1, 0.11), 'Glass': (0.1, 0.25, 0.28), 'Green': (0.2, 0.25, 0.17),
                   'Shell': (0.55, 0.08, 0.08), 'Dot': (1, 0.1, 0.05)}


def preview(path, objs):
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.display.shading.light = 'STUDIO'
    scene.display.shading.color_type = 'MATERIAL'
    scene.display.shading.show_cavity = True
    scene.render.resolution_x, scene.render.resolution_y = 1400, 700
    for m in bpy.data.materials:
        m.diffuse_color = (*PREVIEW_COLOURS.get(m.name, (0.5, 0.5, 0.5)), 1)
    mn, mx = bounds(objs)
    c = (mn + mx) / 2
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = max(mx.x - mn.x, 2 * (mx.z - mn.z)) * 1.1  # the frame is 2:1
    cam.location = c + Vector((0.0, -2.0, 0.0))
    cam.rotation_euler = (math.pi / 2, 0, 0)
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for key, (build, file) in GUNS.items():
        if ONLY and key not in ONLY:
            continue
        clear()
        objs, pts = build()
        export(key, file, objs, pts)
        if PREVIEW:
            preview(os.path.join(PREVIEW, f'gun_{key}.png'), objs)


main()
