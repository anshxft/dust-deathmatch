"""
The seven first-person weapons, modelled in Blender headless at real size (metres):
  blender --background --factory-startup --python scripts/blender/guns.py -- [--only rifle,knife] [--preview DIR]

Each gun points along +X (Weapon.tsx turns it down -Z), Z up, Y across. Parts are side-profile extrusions, turned
parts and boolean cuts, bevelled so edges catch the light. Materials carry only a NAME - Weapon.tsx's dressGun
gives each its real finish (blued or worn steel, walnut, brass...) - so names must be keys of gunLook.ts LOOKS.

Writes public/models/{rifle,revolver,sniper,smg,shotgun,heavypistol,knife}.glb and prints each gun's size and
muzzle offset from its centre (for GUN_MODELS.muzzleZ).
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


def curved_mag(name, x_top, z_top, length, depth, width, curve, finish_name):
    """A curved box magazine: a rectangular section swept down an arc that bends forward, with a base plate."""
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
        rings.append([bm.verts.new((cx + dx * fx, dy, cz + dx * fz)) for dx, dy in
                      ((-depth / 2, -width / 2), (depth / 2, -width / 2), (depth / 2, width / 2), (-depth / 2, width / 2))])
        end = (cx, cz, ang)
    for ra, rb in zip(rings, rings[1:]):
        for k in range(4):
            bm.faces.new((ra[k], ra[(k + 1) % 4], rb[(k + 1) % 4], rb[k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = finish(link(name, bm), finish_name, 0.0018)
    cx, cz, ang = end
    plate = box(name + '_base', -depth / 2 - 0.004, depth / 2 + 0.004, -0.006, 0.0, width + 0.004, finish_name, bevel=0.0015)
    plate.rotation_euler = (0, -ang, 0)
    plate.location = (cx, 0, cz)
    return [ob, plate]


def gun(name, parts):
    """Join each finish's parts into one mesh (one draw call per finish)."""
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
    return joined


def bounds(objs):
    mn = Vector((1e9,) * 3)
    mx = Vector((-1e9,) * 3)
    for o in objs:
        for v in o.data.vertices:
            w = o.matrix_world @ v.co
            mn = Vector(map(min, mn, w))
            mx = Vector(map(max, mx, w))
    return mn, mx


def export(name, file, objs, muzzle_x):
    for o in bpy.data.objects:
        o.select_set(o in objs)
    path = os.path.join(OUT, file + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_materials='EXPORT',
                              export_normals=True, export_texcoords=False, export_yup=True)
    mn, mx = bounds(objs)
    size = mx - mn
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs)
    print(f'GUN {name} file={file}.glb tris={tris} size=({size.x:.3f},{size.y:.3f},{size.z:.3f}) '
          f'muzzle_from_centre={muzzle_x - (mn.x + mx.x) / 2:.4f} maxdim={max(size):.4f} bytes={os.path.getsize(path)}')


def clear():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)


# ---------------------------------------------------------------- guns

def rifle():
    """AK-pattern rifle: stamped receiver, wood furniture, curved magazine, gas tube, slant brake."""
    P = []
    rec = side('rec', [(-0.2, 0.0), (0.165, 0.0), (0.165, 0.052), (0.15, 0.06), (-0.17, 0.062), (-0.2, 0.056)], 0.034, 'Blued', bevel=0.0018)
    cut(rec, box('port', -0.04, 0.07, 0.03, 0.05, 0.02, 'Blued', y=-0.017, bevel=0))
    P.append(rec)
    P.append(box('cover_rib', -0.17, 0.14, 0.06, 0.066, 0.01, 'Blued', bevel=0.002))
    P.append(box('rear_sight_block', 0.12, 0.17, 0.06, 0.078, 0.026, 'Blued', bevel=0.002))
    P.append(box('rear_sight_leaf', 0.125, 0.165, 0.078, 0.083, 0.012, 'DarkMetal', bevel=0.0006))
    P.append(box('charging_handle', 0.02, 0.04, 0.036, 0.046, 0.022, 'DarkMetal', y=-0.026, bevel=0.002))
    P.append(box('selector', -0.12, 0.03, 0.035, 0.043, 0.003, 'DarkMetal', y=-0.0185, bevel=0.0008))
    for x, z in ((-0.17, 0.012), (-0.17, 0.045), (0.14, 0.012), (0.15, 0.045), (-0.02, 0.008), (0.06, 0.008)):
        P.append(pin(f'rivet{x}{z}', 0.0028, x, z, 0.0365, 'DarkMetal'))
    P.append(tube('barrel', 0.0085, 0.165, 0.63, 'Blued', z=0.03))
    P.append(box('gas_block', 0.36, 0.39, 0.02, 0.075, 0.024, 'Blued', bevel=0.003))
    P.append(tube('gas_tube', 0.0095, 0.17, 0.365, 'DarkMetal', z=0.064))
    P.append(side('front_sight', [(0.545, 0.022), (0.585, 0.022), (0.585, 0.045), (0.578, 0.072), (0.552, 0.072), (0.545, 0.045)], 0.022, 'Blued', bevel=0.002,
                  holes=[[(0.552, 0.05), (0.578, 0.05), (0.578, 0.068), (0.552, 0.068)]]))
    P.append(box('front_post', 0.563, 0.567, 0.045, 0.072, 0.003, 'DarkMetal', bevel=0))
    brake = turned('brake', [(0, 0.0105), (0.04, 0.0105), (0.04, 0.0)], 'Blued', 'X', (0.63, 0, 0.03), 20)
    cut(brake, box('brake_slant', 0.655, 0.69, 0.035, 0.05, 0.03, 'Blued', bevel=0))
    P.append(brake)
    P.append(tube('cleaning_rod', 0.0028, 0.17, 0.6, 'LightMetal', z=0.013, segs=8))
    lower = side('handguard_low', [(0.17, 0.004), (0.36, 0.006), (0.36, 0.05), (0.17, 0.052)], 0.038, 'Wood', bevel=0.004)
    for gx in (0.21, 0.25, 0.29):
        for s in (-1, 1):
            cut(lower, box(f'groove{gx}{s}', gx, gx + 0.02, 0.016, 0.022, 0.006, 'Wood', y=s * 0.0195, bevel=0))
    P.append(lower)
    P.append(turned('handguard_up', [(0, 0.012), (0.01, 0.015), (0.17, 0.0145), (0.185, 0.011)], 'Wood', 'X', (0.175, 0, 0.066), 20))
    P.append(side('stock', [(-0.2, 0.054), (-0.2, 0.004), (-0.33, -0.03), (-0.6, -0.065), (-0.6, 0.035), (-0.42, 0.045), (-0.25, 0.056)], 0.04, 'Wood', bevel=0.005))
    P.append(side('buttplate', [(-0.612, -0.067), (-0.6, -0.067), (-0.6, 0.037), (-0.612, 0.037)], 0.042, 'Blued', bevel=0.002))
    P.append(side('grip', [(-0.075, 0.0), (-0.035, 0.0), (-0.055, -0.1), (-0.098, -0.11), (-0.1, -0.098)], 0.03, 'Black', bevel=0.005))
    P.append(side('guard', [(-0.04, 0.001), (0.03, 0.001), (0.03, -0.006), (0.01, -0.038), (-0.04, -0.04)], 0.012, 'Blued', bevel=0.0012,
                  holes=[[(-0.034, -0.004), (0.022, -0.004), (0.006, -0.032), (-0.034, -0.034)]]))
    P.append(side('trigger', [(-0.012, 0.0), (-0.004, 0.0), (-0.006, -0.012), (-0.014, -0.026), (-0.018, -0.024)], 0.006, 'DarkMetal', bevel=0.0008))
    P += curved_mag('mag', 0.06, 0.0, 0.25, 0.064, 0.026, 0.55, 'DarkMetal')
    return gun('rifle', P), 0.67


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
    return gun('revolver', P), 0.202


def sniper():
    """Bolt-action hunting rifle: walnut stock with cheek piece, round receiver and bolt, scope in rings."""
    P = []
    P.append(side('stock', [(0.42, 0.02), (0.42, 0.0), (0.05, -0.012), (-0.06, -0.03), (-0.1, -0.1), (-0.14, -0.105), (-0.16, -0.05),
                            (-0.62, -0.085), (-0.62, 0.04), (-0.34, 0.05), (-0.2, 0.03), (-0.13, 0.03)], 0.046, 'Wood', bevel=0.006))
    P.append(side('cheek', [(-0.5, 0.03), (-0.27, 0.042), (-0.25, 0.058), (-0.48, 0.052)], 0.05, 'Wood', y=0.003, bevel=0.006))
    P.append(side('buttpad', [(-0.64, -0.088), (-0.62, -0.088), (-0.62, 0.043), (-0.64, 0.043)], 0.048, 'Black', bevel=0.004))
    P.append(side('forend_tip', [(0.42, 0.0), (0.445, 0.002), (0.445, 0.02), (0.42, 0.021)], 0.042, 'DarkWood', bevel=0.004))
    P.append(tube('receiver', 0.017, -0.14, 0.08, 'Blued', z=0.038, segs=28))
    P.append(turned('barrel', [(0, 0.012), (0.08, 0.011), (0.6, 0.0085), (0.605, 0.0075)], 'Blued', 'X', (0.08, 0, 0.038), 24))
    P.append(tube('bolt', 0.0095, -0.16, -0.02, 'LightMetal', z=0.05, segs=16))
    P.append(turned('bolt_handle', [(0, 0.004), (0.048, 0.004)], 'LightMetal', 'Y', (-0.1, -0.06, 0.045), 12))
    P.append(turned('bolt_knob', [(0, 0.0), (0.004, 0.008), (0.012, 0.009), (0.02, 0.0)], 'Black', 'Y', (-0.1, -0.078, 0.045), 16))
    P.append(turned('shroud', [(0, 0.012), (0.02, 0.012), (0.03, 0.007)], 'Blued', 'X', (-0.19, 0, 0.042), 18))
    P.append(side('guard', [(-0.1, -0.012), (-0.02, -0.012), (-0.03, -0.042), (-0.09, -0.046)], 0.012, 'Blued', bevel=0.0012,
                  holes=[[(-0.094, -0.016), (-0.026, -0.016), (-0.034, -0.038), (-0.086, -0.041)]]))
    P.append(side('trigger', [(-0.06, -0.012), (-0.054, -0.012), (-0.058, -0.03), (-0.066, -0.034)], 0.005, 'LightMetal', bevel=0.0006))
    P.append(box('floorplate', -0.02, 0.08, -0.016, -0.011, 0.034, 'Blued', bevel=0.0015))
    P.append(turned('scope', [(0, 0.0), (0, 0.018), (0.012, 0.019), (0.05, 0.0135), (0.3, 0.0135), (0.34, 0.022), (0.37, 0.022), (0.37, 0.0)],
                    'Black', 'X', (-0.175, 0, 0.1), 28))
    P.append(turned('turret_top', [(0, 0.0105), (0.02, 0.0105), (0.022, 0.0)], 'Black', 'Z', (0.03, 0, 0.1105), 18))
    P.append(turned('turret_side', [(0, 0.0105), (0.02, 0.0105), (0.022, 0.0)], 'Black', 'Y', (0.03, 0.0115, 0.1), 18))
    for rx in (-0.08, 0.1):
        P.append(turned(f'ring{rx}', [(0, 0.0165), (0.016, 0.0165)], 'DarkMetal', 'X', (rx, 0, 0.1), 24))
        P.append(box(f'ring_foot{rx}', rx + 0.002, rx + 0.014, 0.05, 0.086, 0.012, 'DarkMetal', bevel=0.0015))
    for gx, gr in ((-0.177, 0.0165), (0.196, 0.02)):
        P.append(turned(f'glass{gx}', [(0, 0.0), (0, gr), (0.002, gr), (0.002, 0.0)], 'Glass', 'X', (gx, 0, 0.1), 28))
    for sx, sz in ((-0.45, -0.075), (0.3, -0.012)):
        P.append(turned(f'swivel{sx}', [(-0.004, 0.008), (0.004, 0.008)], 'LightMetal', 'Y', (sx, 0, sz - 0.008), 14))
    return gun('sniper', P), 0.687


def smg():
    """Prohibition-era submachine gun: finned barrel with a compensator, wood grips front and back, stick magazine."""
    P = []
    rec = side('rec', [(-0.13, 0.0), (0.13, 0.0), (0.13, 0.05), (0.11, 0.058), (-0.11, 0.058), (-0.13, 0.05)], 0.036, 'Blued', bevel=0.0025)
    cut(rec, box('port', -0.03, 0.05, 0.03, 0.05, 0.02, 'Blued', y=-0.018, bevel=0))
    P.append(rec)
    P.append(turned('cock_knob', [(0, 0.006), (0.01, 0.006), (0.012, 0.0)], 'LightMetal', 'Z', (0.03, 0, 0.058), 14))
    P.append(side('rear_sight', [(-0.1, 0.058), (-0.06, 0.058), (-0.065, 0.072), (-0.095, 0.072)], 0.014, 'Blued', bevel=0.001))
    P.append(tube('barrel', 0.0095, 0.13, 0.36, 'Blued', z=0.028))
    for k in range(16):  # cooling fins
        P.append(turned(f'fin{k}', [(0, 0.0095), (0, 0.0165), (0.003, 0.0165), (0.003, 0.0095)], 'Blued', 'X', (0.14 + k * 0.009, 0, 0.028), 20, smooth=False))
    comp = turned('comp', [(0, 0.012), (0.05, 0.012), (0.05, 0.0)], 'Blued', 'X', (0.36, 0, 0.028), 20)
    for k in range(3):
        cut(comp, box(f'slot{k}', 0.372 + k * 0.011, 0.378 + k * 0.011, 0.033, 0.05, 0.016, 'Blued', bevel=0))
    P.append(comp)
    P.append(side('front_sight', [(0.395, 0.04), (0.405, 0.04), (0.404, 0.05), (0.397, 0.05)], 0.003, 'Blued', bevel=0))
    P.append(side('foregrip', [(0.1, 0.0), (0.15, 0.0), (0.155, -0.02), (0.15, -0.095), (0.115, -0.1), (0.1, -0.08), (0.105, -0.02)], 0.032, 'Wood', bevel=0.006))
    for gz in (-0.03, -0.05, -0.07):
        P.append(box(f'finger{gz}', 0.098, 0.103, gz - 0.003, gz + 0.003, 0.03, 'Wood', bevel=0.002))
    P.append(side('grip', [(-0.07, 0.0), (-0.035, 0.0), (-0.045, -0.095), (-0.085, -0.1), (-0.09, -0.085)], 0.032, 'Wood', bevel=0.006))
    P.append(side('guard', [(-0.04, 0.001), (0.02, 0.001), (0.01, -0.034), (-0.04, -0.036)], 0.012, 'Blued', bevel=0.0012,
                  holes=[[(-0.034, -0.004), (0.014, -0.004), (0.006, -0.029), (-0.034, -0.031)]]))
    P.append(side('trigger', [(-0.014, 0.0), (-0.006, 0.0), (-0.01, -0.016), (-0.018, -0.022)], 0.005, 'DarkMetal', bevel=0.0006))
    P.append(side('stock', [(-0.13, 0.05), (-0.13, 0.005), (-0.2, -0.015), (-0.46, -0.06), (-0.46, 0.04), (-0.3, 0.048)], 0.04, 'Wood', bevel=0.006))
    P.append(side('buttplate', [(-0.47, -0.062), (-0.46, -0.062), (-0.46, 0.042), (-0.47, 0.042)], 0.042, 'Blued', bevel=0.0015))
    P.append(box('mag', 0.03, 0.07, -0.17, 0.002, 0.026, 'DarkMetal', bevel=0.002))
    P.append(box('mag_base', 0.027, 0.073, -0.176, -0.168, 0.03, 'DarkMetal', bevel=0.0015))
    for k in range(4):
        P.append(box(f'mag_rib{k}', 0.033, 0.067, -0.15 + k * 0.035, -0.146 + k * 0.035, 0.0275, 'DarkMetal', bevel=0.0005))
    return gun('smg', P), 0.41


def shotgun():
    """1897-pattern pump gun: exposed hammer, long barrel over a magazine tube, grooved walnut slide, brass bead."""
    P = []
    rec = side('rec', [(-0.09, -0.035), (0.1, -0.03), (0.1, 0.034), (0.07, 0.04), (-0.06, 0.04), (-0.09, 0.025)], 0.038, 'Blued', bevel=0.0025)
    cut(rec, box('port', -0.02, 0.07, 0.006, 0.03, 0.02, 'Blued', y=-0.019, bevel=0))
    P.append(rec)
    P.append(side('hammer', [(-0.07, 0.035), (-0.058, 0.035), (-0.062, 0.05), (-0.076, 0.062), (-0.088, 0.06), (-0.078, 0.048)], 0.008, 'CaseHardened', bevel=0.001))
    P.append(tube('barrel', 0.0115, 0.1, 0.72, 'Blued', z=0.02, segs=26))
    P.append(turned('muzzle', [(0, 0.0115), (0.003, 0.0105), (0.003, 0.0075)], 'Blued', 'X', (0.72, 0, 0.02), 26))
    P.append(turned('bead', [(0, 0.0), (0.0015, 0.0025), (0.004, 0.0)], 'Brass', 'Z', (0.71, 0, 0.0315), 12))
    P.append(tube('mag_tube', 0.0095, 0.1, 0.62, 'Blued', z=-0.008, segs=20))
    P.append(turned('mag_cap', [(0, 0.0095), (0.012, 0.0095), (0.014, 0.0)], 'Blued', 'X', (0.62, 0, -0.008), 20))
    P.append(box('barrel_band', 0.6, 0.615, -0.018, 0.033, 0.026, 'Blued', bevel=0.003))
    pump = turned('pump', [(0, 0.0), (0, 0.016), (0.008, 0.0195), (0.15, 0.0195), (0.158, 0.016), (0.158, 0.0)], 'Wood', 'X', (0.2, 0, -0.006), 26)
    for k in range(9):
        cut(pump, turned(f'groove{k}', [(0, 0.022), (0.004, 0.022), (0.004, 0.0185), (0.0, 0.0185)], 'Wood', 'X', (0.218 + k * 0.014, 0, -0.006), 26))
    P.append(pump)
    P.append(side('stock', [(-0.09, 0.03), (-0.09, -0.03), (-0.16, -0.045), (-0.52, -0.105), (-0.52, 0.035), (-0.3, 0.035)], 0.042, 'Wood', bevel=0.006))
    P.append(side('buttplate', [(-0.532, -0.107), (-0.52, -0.107), (-0.52, 0.037), (-0.532, 0.037)], 0.044, 'Blued', bevel=0.0015))
    P.append(side('guard', [(-0.06, -0.033), (0.0, -0.032), (-0.01, -0.066), (-0.06, -0.07)], 0.012, 'Blued', bevel=0.0012,
                  holes=[[(-0.054, -0.037), (-0.006, -0.036), (-0.014, -0.062), (-0.054, -0.065)]]))
    P.append(side('trigger', [(-0.03, -0.034), (-0.024, -0.034), (-0.028, -0.05), (-0.036, -0.055)], 0.005, 'LightMetal', bevel=0.0006))
    for x, z in ((-0.07, 0.0), (0.08, 0.0), (0.04, -0.02)):
        P.append(pin(f'screw{x}{z}', 0.0026, x, z, 0.0395, 'LightMetal'))
    return gun('shotgun', P), 0.723


def heavy():
    """1911-pattern pistol: serrated slide, walnut grip panels on screws, safeties, barrel bushing."""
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
    P.append(side('rear_sight', [(-0.068, 0.056), (-0.05, 0.056), (-0.052, 0.063), (-0.066, 0.063)], 0.012, 'Blued', bevel=0.0006,
                  holes=[[(-0.062, 0.059), (-0.056, 0.059), (-0.056, 0.065), (-0.062, 0.065)]]))
    P.append(side('frame', [(-0.07, 0.022), (0.128, 0.022), (0.128, 0.008), (0.03, 0.006), (0.015, -0.03), (-0.035, -0.03), (-0.045, -0.12),
                            (-0.085, -0.12), (-0.09, -0.11), (-0.08, -0.004), (-0.076, 0.016)], 0.022, 'DarkMetal', bevel=0.0018,
                  holes=[[(-0.022, -0.002), (0.025, -0.002), (0.008, -0.026), (-0.022, -0.026)]]))
    P.append(side('beavertail', [(-0.076, 0.016), (-0.08, -0.004), (-0.096, 0.008), (-0.094, 0.016)], 0.02, 'DarkMetal', bevel=0.0015))
    P.append(side('hammer', [(-0.074, 0.03), (-0.082, 0.036), (-0.09, 0.05), (-0.084, 0.054), (-0.074, 0.044)], 0.007, 'DarkMetal', bevel=0.0008))
    P.append(side('trigger', [(-0.004, 0.0), (0.004, 0.0), (0.004, -0.008), (-0.004, -0.01)], 0.008, 'LightMetal', bevel=0.0008))
    P.append(box('thumb_safety', -0.064, -0.04, 0.013, 0.02, 0.003, 'DarkMetal', y=0.0125, bevel=0.0006))
    P.append(box('slide_stop', -0.006, 0.03, 0.013, 0.019, 0.003, 'DarkMetal', y=0.0125, bevel=0.0006))
    P.append(pin('mag_release', 0.0045, 0.0, -0.012, 0.025, 'DarkMetal', 12))
    for s in (-1, 1):  # walnut grip panels, each on two screws
        P.append(side(f'panel{s}', [(-0.04, -0.006), (-0.048, -0.112), (-0.084, -0.112), (-0.078, -0.006)], 0.004, 'Wood', y=s * 0.0125, bevel=0.0012))
        for gz in (-0.024, -0.096):
            P.append(turned(f'gs{s}{gz}', [(0, 0.0028), (0.0012, 0.0028), (0.0012, 0.0)], 'LightMetal', 'Y', (-0.06, s * 0.0145 - (0.0012 if s < 0 else 0), gz), 10))
    P.append(box('mag_base', -0.088, -0.04, -0.126, -0.12, 0.022, 'DarkMetal', bevel=0.0012))
    return gun('heavy', P), 0.136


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
    return gun('knife', P), 0.255


GUNS = {
    'rifle': (rifle, 'rifle'),
    'pistol': (revolver, 'revolver'),
    'sniper': (sniper, 'sniper'),
    'smg': (smg, 'smg'),
    'shotgun': (shotgun, 'shotgun'),
    'heavy': (heavy, 'heavypistol'),
    'knife': (knife, 'knife'),
}

PREVIEW_COLOURS = {'Blued': (0.13, 0.15, 0.18), 'DarkMetal': (0.18, 0.19, 0.2), 'Metal': (0.35, 0.36, 0.38), 'LightMetal': (0.62, 0.64, 0.66),
                   'CaseHardened': (0.4, 0.38, 0.36), 'Brass': (0.75, 0.56, 0.22), 'Wood': (0.45, 0.27, 0.14), 'DarkWood': (0.3, 0.18, 0.1),
                   'Black': (0.06, 0.06, 0.06), 'Glass': (0.1, 0.25, 0.28)}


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
    cam.data.lens = 50
    d = max(mx - mn) * 1.25
    cam.location = c + Vector((d * 0.25, -d * 1.3, d * 0.35))
    cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for key, (build, file) in GUNS.items():
        if ONLY and key not in ONLY:
            continue
        clear()
        objs, muzzle_x = build()
        export(key, file, objs, muzzle_x)
        if PREVIEW:
            preview(os.path.join(PREVIEW, f'gun_{key}.png'), objs)


main()
