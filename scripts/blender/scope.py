"""
The first-person optics as ray-traced pictures drawn over the game while aiming: public/scope-<name>.webp for
name in 4x, sniper, 2x, red.

Units: the lens radius is 1. The camera looks along +Y (down the tube) from exactly on its axis, so a round eyepiece
stays a circle; every picture covers x -3..3 and z -4.5..3.5 at the eyepiece plane. ScopeOverlay.tsx places them with
those same numbers. Round optics get the lens cut out afterwards; the red dot's window is a real hole in the model.

Run: blender -b --python scripts/blender/scope.py -- <name> <out.png> [samples] [width]   (shipped: 96 samples, 1500 px)
then: python scripts/blender/scope.py --cut <name> <out.png> public/scope-<name>.webp
"""
import math
import sys

X0, X1, Z0, Z1, DIST = -3.0, 3.0, -4.5, 3.5, 9.0


def cut(name, src, dst):
    """Cuts the lens out of a round optic (soft 1 px edge) and saves as WebP."""
    from PIL import Image, ImageChops, ImageDraw

    img = Image.open(src).convert('RGBA')
    w, h = img.size
    unit = w / (X1 - X0)
    cx, cy, r, ss = -X0 * unit, Z1 * unit, 0.995 * unit, 4
    hole = Image.new('L', (w * ss, h * ss), 255)
    ImageDraw.Draw(hole).ellipse([(cx - r) * ss, (cy - r) * ss, (cx + r) * ss, (cy + r) * ss], fill=0)
    if name != 'red':
        img.putalpha(ImageChops.multiply(img.getchannel('A'), hole.resize((w, h), Image.LANCZOS)))
    img.save(dst, 'WEBP', quality=90, method=6)


if '--cut' in sys.argv:
    cut(sys.argv[-3], sys.argv[-2], sys.argv[-1])
    sys.exit(0)

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def material(name, color, metallic, rough, grain=0.0, coat=0.0):
    """Principled surface; `grain` breaks up the roughness and bumps it, so the highlights look like real metal."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Coat Weight'].default_value = coat
    if grain:
        coords = nt.nodes.new('ShaderNodeTexCoord')
        fine = nt.nodes.new('ShaderNodeTexNoise')
        fine.inputs['Scale'].default_value = 38
        fine.inputs['Detail'].default_value = 6
        wide = nt.nodes.new('ShaderNodeTexNoise')
        wide.inputs['Scale'].default_value = 2.3
        wide.inputs['Detail'].default_value = 5
        for n in (fine, wide):
            nt.links.new(coords.outputs['Object'], n.inputs['Vector'])
        rng = nt.nodes.new('ShaderNodeMapRange')
        rng.inputs['From Min'].default_value = 0.3
        rng.inputs['From Max'].default_value = 0.7
        rng.inputs['To Min'].default_value = max(0.05, rough - 0.16)
        rng.inputs['To Max'].default_value = rough + 0.16
        nt.links.new(wide.outputs['Fac'], rng.inputs['Value'])
        nt.links.new(rng.outputs['Result'], bsdf.inputs['Roughness'])
        bump = nt.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = grain
        bump.inputs['Distance'].default_value = 0.012
        nt.links.new(fine.outputs['Fac'], bump.inputs['Height'])
        nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return m


BODY = material('anodised', (0.062, 0.066, 0.074), 0.85, 0.36, grain=0.5)
BODY2 = material('parkerised', (0.032, 0.034, 0.037), 0.7, 0.5, grain=0.8)
RUBBER = material('rubber', (0.010, 0.010, 0.011), 0.0, 0.62, grain=0.9)
STEEL = material('steel', (0.22, 0.21, 0.20), 1.0, 0.32, grain=0.25)
RED = material('red', (0.42, 0.012, 0.008), 0.15, 0.36, grain=0.35, coat=0.3)
PAINT = material('paint', (0.75, 0.72, 0.62), 0.0, 0.6)


def finish(obj, mat, bevel=0.0, segments=3):
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    obj.data.set_sharp_from_angle(angle=math.radians(40))
    if bevel:
        mod = obj.modifiers.new('bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = segments
        mod.limit_method = 'ANGLE'
        mod.angle_limit = math.radians(35)
    return obj


def mesh(name, bm):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    scene.collection.objects.link(obj)
    return obj


def lathe(name, profile, mat, at=(0, 0, 0), axis=(0, 1, 0), segs=128, bevel=0.012):
    """A turned part: `profile` is a closed list of (distance along the axis, radius)."""
    bm = bmesh.new()
    rings = [[bm.verts.new((r * math.cos(a), r * math.sin(a), d)) for a in (2 * math.pi * i / segs for i in range(segs))] for d, r in profile]
    for k, ring in enumerate(rings):
        nxt = rings[(k + 1) % len(rings)]
        for i in range(segs):
            j = (i + 1) % segs
            bm.faces.new((ring[i], ring[j], nxt[j], nxt[i]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    obj = mesh(name, bm)
    obj.matrix_world = Matrix.Translation(at) @ Vector((0, 0, 1)).rotation_difference(Vector(axis).normalized()).to_matrix().to_4x4()
    return finish(obj, mat, bevel)


def box(name, size, at, mat, bevel=0.04):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    obj = mesh(name, bm)
    obj.location = at
    return finish(obj, mat, bevel)


def prism(name, points, y0, y1, mat, bevel=0.05):
    """An outline in the X-Z plane (facing the camera) pushed from y0 back to y1."""
    bm = bmesh.new()
    front = [bm.verts.new((x, y0, z)) for x, z in points]
    back = [bm.verts.new((x, y1, z)) for x, z in points]
    bm.faces.new(front)
    bm.faces.new(back[::-1])
    for i in range(len(points)):
        j = (i + 1) % len(points)
        bm.faces.new((front[i], back[i], back[j], front[j]))
    return finish(mesh(name, bm), mat, bevel)


def turned_to(axis):
    return Vector((0, 0, 1)).rotation_difference(Vector(axis).normalized()).to_matrix().to_4x4()


def knurl(name, radius, d0, d1, count, mat, at=(0, 0, 0), axis=(0, 1, 0), depth=0.055):
    """Grip ridges round a drum."""
    width = 2 * math.pi * radius / count * 0.58
    for i in range(count):
        ridge = box(f'{name}{i}', (depth, width, d1 - d0), (0, 0, 0), mat, bevel=min(width, depth) * 0.3)
        ridge.matrix_world = Matrix.Translation(at) @ turned_to(axis) @ Matrix.Rotation(2 * math.pi * i / count, 4, 'Z') @ Matrix.Translation((radius, 0, (d0 + d1) / 2))


def screw(at, axis=(0, -1, 0), r=0.085, spin=0.6):
    lathe('screw', [(-0.04, 0.0), (-0.04, r), (0.035, r), (0.05, r * 0.8), (0.05, 0.0)], STEEL, at, axis, 32, 0.008)
    slot = box('slot', (r * 1.4, r * 0.28, 0.03), (0, 0, 0), RUBBER, bevel=0.004)
    slot.matrix_world = Matrix.Translation(Vector(at) + Vector(axis).normalized() * 0.05) @ turned_to(axis) @ Matrix.Rotation(spin, 4, 'Z')


def rounded(hw, z0, z1, r, n=12):
    """Outline of a rounded rectangle, x -hw..hw, z z0..z1, counter-clockwise."""
    corners = ((hw - r, z1 - r, 0), (-hw + r, z1 - r, 90), (-hw + r, z0 + r, 180), (hw - r, z0 + r, 270))
    return [(cx + r * math.cos(math.radians(a + 90 * i / n)), cz + r * math.sin(math.radians(a + 90 * i / n))) for cx, cz, a in corners for i in range(n + 1)]


def circle(r, count):
    """Points on a circle starting where rounded() starts, so the two can be joined into a frame."""
    return [(r * math.cos(2 * math.pi * i / count), r * math.sin(2 * math.pi * i / count)) for i in range(count)]


def frame(name, outer, inner, y0, y1, mat, bevel=0.06):
    """A slab with a hole: two outlines with the same number of points, pushed from y0 back to y1."""
    bm = bmesh.new()
    n = len(outer)
    loops = [[bm.verts.new((x, y, z)) for x, z in pts] for pts, y in ((outer, y0), (inner, y0), (inner, y1), (outer, y1))]
    for k in range(4):
        a, b = loops[k], loops[(k + 1) % 4]
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    return finish(mesh(name, bm), mat, bevel)


def glow(name, color, strength):
    m = material(name, color, 0.0, 0.3)
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Emission Color'].default_value = (*color, 1)
    bsdf.inputs['Emission Strength'].default_value = strength
    return m


def tilted(x, z, deg=-11, pivot=(-1.62, -0.2)):
    a = math.radians(deg)
    dx, dz = x - pivot[0], z - pivot[1]
    return (pivot[0] + dx * math.cos(a) - dz * math.sin(a), pivot[1] + dx * math.sin(a) + dz * math.cos(a))


def plate(name, x0, x1, z0, z1, y0, y1, mat, bevel):
    return prism(name, [tilted(x0, z0), tilted(x1, z0), tilted(x1, z1), tilted(x0, z1)], y0, y1, mat, bevel)



def mount(dz):
    """Clamp, rail and the top of the gun under an optic; `dz` lowers it."""
    before = set(scene.collection.objects)
    # --- mount, rail and the top of the gun running back toward the eye ------------------------------------------------
    prism('ring_foot', [(-0.62, -1.75), (0.62, -1.75), (0.78, -2.15), (-0.78, -2.15)], 0.55, 1.35, BODY, bevel=0.09)
    prism('clamp', [(-1.22, -2.1), (1.22, -2.1), (1.32, -2.5), (1.02, -2.74), (-1.02, -2.74), (-1.32, -2.5)], 0.3, 1.5, BODY, bevel=0.08)
    for x in (-0.98, 0.98):
        screw((x, 0.29, -2.33), r=0.13, spin=0.4 if x < 0 else 1.9)
    box('rail_neck', (0.9, 9.0, 0.34), (0, 2.6, -2.86), BODY2, bevel=0.05)
    for i in range(22):
        prism(f'tooth{i}', [(-0.74, -3.1), (-0.52, -2.94), (0.52, -2.94), (0.74, -3.1), (0.52, -3.2), (-0.52, -3.2)], -1.9 + i * 0.42, -1.64 + i * 0.42, BODY, bevel=0.025)
    prism('receiver', [(-0.8, -3.14), (0.8, -3.14), (1.28, -3.6), (1.36, -6.4), (-1.36, -6.4), (-1.28, -3.6)], -1.5, 7.0, BODY2, bevel=0.14)
    for s in (-1, 1):
        box(f'rib{s}', (0.12, 7.0, 0.16), (s * 1.31, 2.0, -3.85), BODY, bevel=0.04)
        for k in range(3):
            screw((s * 0.82, -1.52, -3.75 - k * 0.55), r=0.11, spin=k + s)
    # the big clamp knob facing the eye, and the side wheel
    lathe('knob', [(0, 0), (0, 0.6), (0.06, 0.66), (0.46, 0.66), (0.46, 0)], BODY, (0, -0.16, -2.55), (0, 1, 0), 96, 0.025)
    knurl('knob_rib', 0.665, 0.08, 0.42, 44, BODY2, (0, -0.16, -2.55), (0, 1, 0))
    lathe('knob_face', [(-0.1, 0), (-0.1, 0.36), (-0.06, 0.43), (0.02, 0.43), (0.02, 0)], BODY2, (0, -0.16, -2.55), (0, 1, 0), 64, 0.02)
    screw((0, -0.28, -2.55), r=0.2, spin=0.15)
    lathe('wheel', [(0, 0), (0, 0.7), (0.07, 0.76), (0.52, 0.76), (0.6, 0.68), (0.6, 0)], BODY2, (1.25, 0.75, -2.5), (1, 0, 0), 96, 0.03)
    knurl('wheel_rib', 0.775, 0.09, 0.5, 46, BODY, (1.25, 0.75, -2.5), (1, 0, 0))
    screw((1.87, 0.75, -2.5), (1, 0, 0), r=0.2)

    for o in set(scene.collection.objects) - before:
        o.location.z += 0.5 + dz


def optic_4x():
    # --- eyepiece: rubber lip, ocular bell, knurled focus ring, then the tube running away to the front ---------------
    lathe('lip', [(-0.12, 1.06), (-0.17, 1.12), (-0.17, 1.2), (-0.11, 1.27), (0.1, 1.27), (0.1, 1.02), (-0.04, 1.01)], RUBBER)
    lathe('ocular', [(0.02, 1.0), (0.02, 1.28), (-0.03, 1.31), (-0.03, 1.41), (0.04, 1.47), (0.5, 1.47), (0.54, 1.43), (0.6, 1.43), (0.66, 1.5), (0.95, 1.5), (0.95, 1.0)], BODY, bevel=0.018)
    lathe('retainer', [(-0.045, 1.315), (-0.045, 1.39), (0.0, 1.39), (0.0, 1.315)], STEEL, bevel=0.01)
    lathe('focus', [(0.95, 1.1), (0.95, 1.54), (1.45, 1.54), (1.45, 1.1)], BODY2)
    knurl('focus_rib', 1.555, 0.98, 1.42, 64, BODY)
    lathe('collar', [(1.45, 1.05), (1.45, 1.42), (1.7, 1.38), (1.85, 1.16), (6.5, 1.16), (7.4, 1.65), (9.2, 1.7), (9.2, 1.05)], BODY)
    for k, a in enumerate((28, 152, 208, 332)):
        ra = math.radians(a)
        screw((1.385 * math.cos(ra), -0.045, 1.385 * math.sin(ra)), r=0.07, spin=0.5 + k)

    # --- turrets on the saddle: elevation up and to the left, windage to the right -------------------------------------
    lathe('saddle', [(1.9, 1.1), (1.9, 1.33), (3.0, 1.33), (3.0, 1.1)], BODY)
    for name, deg, y in (('elev', 130, 1.75), ('wind', 4, 2.3)):
        d = (math.cos(math.radians(deg)), 0, math.sin(math.radians(deg)))
        at = (0, y, 0)
        lathe(f'{name}_base', [(0.8, 0), (0.8, 0.62), (1.65, 0.62), (1.7, 0.56), (1.7, 0)], BODY, at, d, 64, 0.03)
        lathe(f'{name}_drum', [(1.7, 0), (1.7, 0.66), (1.76, 0.7), (2.32, 0.7), (2.38, 0.66), (2.38, 0)], BODY2, at, d, 96, 0.025)
        knurl(f'{name}_rib', 0.71, 1.79, 2.29, 40, BODY, at, d)
        lathe(f'{name}_cap', [(2.38, 0), (2.38, 0.55), (2.52, 0.55), (2.58, 0.46), (2.58, 0)], BODY, at, d, 64, 0.025)
        screw(tuple(Vector(at) + Vector(d) * 2.59), d, r=0.14)
        across = Vector((d[2], 0, -d[0]))
        for k in range(-3, 4):
            mark = box(f'{name}_mark{k}', (0.028, 0.03, 0.17 if k % 2 == 0 else 0.1), (0, 0, 0), PAINT, bevel=0.005)
            mark.matrix_world = Matrix.Translation(Vector(at) + Vector(d) * 1.57 + across * (k * 0.12) + Vector((0, -0.62 + 0.012 * k * k, 0))) @ turned_to(d)

    # --- flip-up cap, open, on its hinge above the eyepiece -----------------------------------------------------------
    tilt = (0, -0.93, 0.37)
    lathe('cap', [(-0.07, 0), (-0.07, 1.02), (0.02, 1.12), (0.12, 1.12), (0.12, 0.98), (0.05, 0.9), (0.05, 0)], BODY2, (0.14, 0.62, 2.48), tilt, 96, 0.025)
    lathe('cap_ring', [(0.05, 0.62), (0.09, 0.66), (0.09, 0.72), (0.05, 0.76)], BODY, (0.14, 0.62, 2.48), tilt, 96, 0.008)
    for x in (-0.22, 0.52):
        box(f'ear{x}', (0.2, 0.34, 0.5), (x, 0.4, 1.6), BODY, bevel=0.07)
    lathe('hinge_pin', [(0, 0), (0, 0.085), (1.06, 0.085), (1.06, 0)], STEEL, (-0.38, 0.36, 1.72), (1, 0, 0), 32, 0.015)
    box('hinge_bridge', (0.54, 0.26, 0.2), (0.15, 0.42, 1.56), BODY2, bevel=0.05)

    before = set(scene.collection.objects)
    # --- red throw lever on its bracket, left -------------------------------------------------------------------------
    prism('bracket', [(-1.28, 0.55), (-1.8, 0.58), (-1.98, 0.38), (-1.8, -0.86), (-1.55, -1.04), (-1.1, -0.92)], 0.14, 0.5, BODY, bevel=0.07)


    plate('lever_pad', -1.82, -1.42, -0.78, 0.0, -0.17, 0.14, RED, 0.11)
    plate('lever_neck', -1.73, -1.51, -0.05, 0.4, -0.1, 0.14, RED, 0.08)
    for k in range(5):
        plate(f'lever_rib{k}', -1.77, -1.47, -0.68 + k * 0.13, -0.62 + k * 0.13, -0.215, -0.15, RED, 0.022)
    pin_x, pin_z = tilted(-1.62, 0.27)
    screw((pin_x, -0.11, pin_z), r=0.075, spin=1.1)
    screw((-1.62, 0.1, -0.9), r=0.08, spin=0.2)

    for o in set(scene.collection.objects) - before:
        o.location.x += 0.18
    mount(0.0)


def optic_sniper():
    """Long marksman scope: deep ribbed rubber eyecup, knurled focus and zoom rings, three tall turrets."""
    lathe('eyecup', [(-0.5, 1.08), (-0.55, 1.15), (-0.55, 1.22), (-0.47, 1.33), (-0.34, 1.27), (-0.25, 1.35), (-0.16, 1.28), (-0.07, 1.37), (0.12, 1.37), (0.12, 1.0), (-0.32, 1.01)], RUBBER)
    lathe('focus', [(0.12, 1.02), (0.12, 1.42), (0.55, 1.42), (0.55, 1.02)], BODY2)
    knurl('focus_rib', 1.43, 0.15, 0.52, 80, BODY)
    lathe('focus_band', [(0.02, 1.37), (0.02, 1.45), (0.1, 1.45), (0.1, 1.37)], STEEL, bevel=0.01)
    lathe('bell', [(0.55, 1.02), (0.55, 1.47), (1.25, 1.47), (1.35, 1.38), (1.35, 1.02)], BODY, bevel=0.025)
    lathe('zoom', [(1.35, 1.02), (1.35, 1.44), (1.95, 1.44), (1.95, 1.02)], BODY2)
    knurl('zoom_rib', 1.455, 1.4, 1.9, 36, BODY, depth=0.11)
    # throw lever standing out of the zoom ring, lower left
    d = (math.cos(math.radians(212)), 0, math.sin(math.radians(212)))
    lathe('throw', [(1.4, 0), (1.4, 0.2), (1.98, 0.17), (2.1, 0.12), (2.1, 0)], BODY, (0, 1.6, 0), d, 48, 0.04)
    lathe('tube', [(1.95, 1.0), (1.95, 1.2), (2.1, 1.05), (7.0, 1.05), (8.0, 1.75), (9.8, 1.8), (9.8, 1.0)], BODY)
    lathe('saddle', [(2.3, 1.0), (2.3, 1.22), (3.4, 1.22), (3.4, 1.0)], BODY, bevel=0.05)
    for name, deg, radius in (('top', 90, 0.62), ('side', 180, 0.7), ('right', 0, 0.6)):
        d = (math.cos(math.radians(deg)), 0, math.sin(math.radians(deg)))
        at = (0, 2.5, 0)
        lathe(f'{name}_base', [(0.9, 0), (0.9, radius * 0.9), (1.5, radius * 0.9), (1.56, radius * 0.8), (1.56, 0)], BODY, at, d, 64, 0.03)
        lathe(f'{name}_drum', [(1.56, 0), (1.56, radius), (1.62, radius * 1.05), (2.28, radius * 1.05), (2.34, radius), (2.34, 0)], BODY2, at, d, 96, 0.025)
        knurl(f'{name}_rib', radius * 1.06, 1.88, 2.26, 44, BODY, at, d)
        lathe(f'{name}_cap', [(2.34, 0), (2.34, radius * 0.7), (2.46, radius * 0.7), (2.52, radius * 0.55), (2.52, 0)], BODY, at, d, 64, 0.025)
        screw(tuple(Vector(at) + Vector(d) * 2.53), d, r=0.14)
        across = Vector((d[2], 0, -d[0]))
        for k in range(-3, 4):
            mark = box(f'{name}_mark{k}', (0.028, 0.03, 0.2 if k % 2 == 0 else 0.11), (0, 0, 0), PAINT, bevel=0.005)
            mark.matrix_world = Matrix.Translation(Vector(at) + Vector(d) * 1.72 + across * (k * 0.13) + Vector((0, -radius * 1.05 + 0.014 * k * k, 0))) @ turned_to(d)
    for x in (-1.0, 1.0):
        prism(f'ring_ear{x}', [(x - 0.26, -0.95), (x + 0.26, -0.95), (x + 0.3, -1.5), (x - 0.3, -1.5)], 0.7, 1.2, BODY, bevel=0.07)
        screw((x * 1.04, 0.69, -1.24), r=0.13, spin=x + 0.4)
    mount(0.0)


def optic_2x():
    """Compact prism sight in desert tan: boxy forged body, light-gathering fibre across the brow, side thumb screws."""
    tan = material('tan', (0.19, 0.135, 0.075), 0.55, 0.5, grain=0.8)
    tan2 = material('tan_dark', (0.12, 0.085, 0.048), 0.5, 0.55, grain=0.9)
    fibre = glow('fibre', (1.0, 0.22, 0.02), 2.2)
    outer = rounded(1.5, -1.46, 1.46, 0.62)
    frame('body', outer, circle(1.14, len(outer)), 0.05, 1.5, tan, bevel=0.09)
    inner = rounded(1.34, -1.3, 1.3, 0.52)
    frame('face', inner, circle(1.18, len(inner)), -0.04, 0.08, tan2, bevel=0.035)
    lathe('eyepiece', [(-0.2, 1.03), (-0.24, 1.08), (-0.24, 1.14), (-0.18, 1.2), (0.2, 1.2), (0.2, 1.0), (-0.1, 1.01)], RUBBER)
    lathe('lock', [(-0.1, 1.2), (-0.1, 1.27), (0.0, 1.27), (0.0, 1.2)], STEEL, bevel=0.008)
    lathe('tube', [(1.4, 1.0), (1.4, 1.3), (5.0, 1.45), (6.4, 1.8), (6.4, 1.0)], tan)
    for k, (x, z) in enumerate(((-1.03, 1.0), (1.03, 1.0), (-1.03, -1.0), (1.03, -1.0))):
        screw((x, -0.05, z), r=0.11, spin=k * 0.7)
    # the fibre in its channel on the brow
    box('channel', (1.7, 0.34, 0.34), (0, 0.4, 1.58), tan2, bevel=0.08)
    lathe('fibre', [(-0.68, 0), (-0.68, 0.075), (0.68, 0.075), (0.68, 0)], fibre, (0, 0.2, 1.6), (1, 0, 0), 24, 0.02)
    for x in (-0.74, 0.0, 0.74):
        box(f'clip{x}', (0.14, 0.4, 0.38), (x, 0.38, 1.58), tan, bevel=0.05)
    for name, at, d in (('cap_r', (1.38, 0.8, 0.05), (1, 0, 0)), ('cap_l', (-0.7, 0.9, 1.3), (-0.55, 0, 0.84))):
        lathe(name, [(0, 0), (0, 0.46), (0.5, 0.46), (0.58, 0.38), (0.58, 0)], tan2, at, d, 64, 0.04)
        knurl(f'{name}_rib', 0.47, 0.12, 0.46, 30, tan, at, d)
    prism('foot', [(-1.1, -1.4), (1.1, -1.4), (1.3, -2.15), (-1.3, -2.15)], 0.15, 1.4, tan2, bevel=0.1)
    for k, z in enumerate((-1.2, -1.9)):
        at = (-1.45 - 0.1 * k, 0.1, z)
        lathe(f'thumb{k}', [(0, 0), (0, 0.3), (0.05, 0.34), (0.34, 0.34), (0.34, 0)], BODY, at, (0, 1, 0), 64, 0.025)
        knurl(f'thumb{k}_rib', 0.345, 0.07, 0.31, 28, BODY2, at, (0, 1, 0))
        screw((at[0], 0.08, z), r=0.12, spin=0.3 + k)
    mount(-0.45)


def optic_red():
    """Open reflex sight: a thin window frame you look through with both eyes, buttons and battery on the base."""
    amber = glow('led', (1.0, 0.45, 0.05), 3.0)
    frame('hood', rounded(1.62, -1.12, 1.42, 0.6), rounded(1.36, -0.9, 1.17, 0.4), 0.0, 0.62, BODY, bevel=0.07)
    frame('seal', rounded(1.38, -0.92, 1.19, 0.42), rounded(1.31, -0.85, 1.12, 0.36), 0.14, 0.34, RUBBER, bevel=0.02)
    for k, (x, z) in enumerate(((-1.34, 1.14), (1.34, 1.14))):
        screw((x, -0.01, z), r=0.085, spin=0.4 + k)
    prism('deck', [(-1.55, -0.98), (1.55, -0.98), (1.78, -1.62), (1.5, -1.9), (-1.5, -1.9), (-1.78, -1.62)], -0.3, 1.1, BODY2, bevel=0.1)
    box('emitter', (0.46, 0.5, 0.2), (0, 0.3, -0.94), BODY, bevel=0.07)
    box('led', (0.09, 0.05, 0.05), (0, 0.03, -0.9), amber, bevel=0.01)
    for k, x in enumerate((-1.05, -0.55)):
        box(f'button{k}', (0.36, 0.12, 0.3), (x, -0.34, -1.38), RUBBER, bevel=0.07)
        up = 1 if k else -1
        prism(f'arrow{k}', [(x - 0.08, -1.38 - 0.06 * up), (x + 0.08, -1.38 - 0.06 * up), (x, -1.38 + 0.08 * up)], -0.42, -0.39, PAINT, bevel=0.004)
    at = (0.95, -0.32, -1.38)
    lathe('battery', [(0, 0), (0, 0.38), (-0.1, 0.38), (-0.16, 0.32), (-0.16, 0)], BODY, at, (0, 1, 0), 64, 0.025)
    knurl('battery_rib', 0.39, -0.1, 0.0, 36, BODY2, at, (0, 1, 0))
    screw((0.95, -0.49, -1.38), r=0.17, spin=0.2)
    mount(-0.45)


# --- camera on the tube's axis, desert-day lighting ---------------------------------------------------------------
cam_data = bpy.data.cameras.new('cam')
cam_data.sensor_fit = 'HORIZONTAL'
cam_data.angle = 2 * math.atan((X1 - X0) / 2 / DIST)
cam_data.shift_y = (Z0 + Z1) / 2 / (X1 - X0)
cam_data.dof.use_dof = True
cam_data.dof.focus_distance = DIST + 0.2
cam_data.dof.aperture_fstop = 0.16
cam = bpy.data.objects.new('cam', cam_data)
cam.location = (0, -DIST, 0)
cam.rotation_euler = (math.radians(90), 0, 0)
scene.collection.objects.link(cam)
scene.camera = cam

world = bpy.data.worlds.new('sky')
scene.world = world
world.use_nodes = True
nt = world.node_tree
coords = nt.nodes.new('ShaderNodeTexCoord')
sep = nt.nodes.new('ShaderNodeSeparateXYZ')
height = nt.nodes.new('ShaderNodeMapRange')
height.inputs['From Min'].default_value = -1
ramp = nt.nodes.new('ShaderNodeValToRGB')
ramp.color_ramp.elements[0].color = (0.09, 0.055, 0.03, 1)
ramp.color_ramp.elements[1].color = (0.55, 0.72, 1.0, 1)
for pos, col in ((0.46, (0.35, 0.22, 0.12, 1)), (0.54, (1.0, 0.86, 0.66, 1))):
    ramp.color_ramp.elements.new(pos).color = col
nt.links.new(coords.outputs['Generated'], sep.inputs[0])
nt.links.new(sep.outputs['Z'], height.inputs['Value'])
nt.links.new(height.outputs['Result'], ramp.inputs['Fac'])
nt.links.new(ramp.outputs['Color'], nt.nodes['Background'].inputs['Color'])
nt.nodes['Background'].inputs['Strength'].default_value = 0.9


def light(name, at, energy, size, color):
    data = bpy.data.lights.new(name, 'AREA')
    data.energy, data.size, data.color = energy, size, color
    obj = bpy.data.objects.new(name, data)
    obj.location = at
    obj.rotation_euler = (Vector((0, 0.5, -0.6)) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(obj)


light('sun', (-6.5, -3.5, 6.0), 1200, 1.6, (1.0, 0.88, 0.68))
light('sky_fill', (7.0, -4.0, 0.5), 220, 5.0, (0.66, 0.78, 1.0))
light('rim_right', (5.5, 4.0, 3.5), 1000, 1.2, (1.0, 0.93, 0.82))
light('rim_left', (-5.5, 4.5, -0.5), 620, 1.5, (0.75, 0.85, 1.0))
light('ground', (0.5, -4.0, -7.0), 90, 6.0, (1.0, 0.7, 0.42))

args = sys.argv[sys.argv.index('--') + 1:]
name, out = args[0], args[1]
samples, width = int(args[2]) if len(args) > 2 else 96, int(args[3]) if len(args) > 3 else 1500
{'4x': optic_4x, 'sniper': optic_sniper, '2x': optic_2x, 'red': optic_red}[name]()
scene.render.engine = 'CYCLES'
scene.cycles.samples = samples
scene.cycles.use_denoising = True
scene.render.film_transparent = True
scene.render.resolution_x = width
scene.render.resolution_y = round(width * (Z1 - Z0) / (X1 - X0))
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.render.filepath = out
bpy.ops.render.render(write_still=True)
