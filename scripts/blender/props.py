"""
Street props the player walks right up to:
  crate.glb            mystery strongbox: plank walls, iron corners and rivets, domed lid on its own hinge (node "lid"),
                       brass lock and a gilt "?"
  props/wagon_*.glb    covered wagon (canvas over hoops, puckered ends), a barrel wagon and a freight wagon
Wood and cloth use the town's own textures, tinted per part with vertex colours. At most three materials a model.

  blender --background --factory-startup --python scripts/blender/props.py [-- --preview ABSOLUTE_DIR]
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

GAME = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
PREVIEW = ARGS[ARGS.index('--preview') + 1] if '--preview' in ARGS else None
rng = random.Random(5)
MATS = {}


def texture(name, grey=False, mean=None):
    """A town texture, optionally drained of colour and brought to a given mean brightness (the cloth is blue-grey)."""
    img = bpy.data.images.load(os.path.join(GAME, 'public', 'textures', name))
    if grey:
        px = list(img.pixels)
        lum = [0.3 * px[i] + 0.55 * px[i + 1] + 0.15 * px[i + 2] for i in range(0, len(px), 4)]
        gain = mean / (sum(lum) / len(lum))
        for k, v in enumerate(lum):
            px[4 * k] = px[4 * k + 1] = px[4 * k + 2] = min(1.0, v * gain)
        out = bpy.data.images.new('grey_' + name, img.size[0], img.size[1], alpha=False)
        out.pixels = px
        out.pack()
        return out
    return img


def material(name, image=None, rough=0.85, metal=0.0, two_sided=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = not two_sided
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    tint = nt.nodes.new('ShaderNodeVertexColor')
    tint.layer_name = 'Color'
    if image:
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = image
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        mix.inputs[0].default_value = 1.0
        nt.links.new(tex.outputs['Color'], mix.inputs[6])
        nt.links.new(tint.outputs['Color'], mix.inputs[7])
        nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])
    else:
        nt.links.new(tint.outputs['Color'], bsdf.inputs['Base Color'])
    MATS[name] = m


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()
    material('wood', texture('kit_lumber_diff.jpg'), rough=0.82)
    material('metal', rough=0.45, metal=0.75)
    material('canvas', texture('kit_fabric_diff.jpg', grey=True, mean=0.86), rough=0.95, two_sided=True)


# tints (sRGB), multiplied over the textures
WOOD = (0.62, 0.47, 0.34)
WOOD_DARK = (0.42, 0.30, 0.21)
WOOD_GREY = (0.58, 0.50, 0.42)
IRON = (0.16, 0.14, 0.13)
RUST = (0.30, 0.19, 0.13)
BRASS = (0.86, 0.66, 0.28)
CANVAS = (0.93, 0.87, 0.73)
SACK = (0.66, 0.54, 0.36)
ROPE = (0.70, 0.58, 0.38)


def finish(name, bm, mat, tint, jitter=0.08, tile=1.0, along=0):
    """bmesh -> object: box-projected UVs (grain along `along`), one slightly varied tint over the whole part."""
    uv = bm.loops.layers.uv.new('UVMap')
    col = bm.loops.layers.color.new('Color')
    shade = 1 + rng.uniform(-jitter, jitter)
    off = Vector((rng.random(), rng.random()))
    bm.normal_update()
    for f in bm.faces:
        n = [abs(c) for c in f.normal]
        drop = n.index(max(n))
        a, b = [i for i in range(3) if i != drop]
        if b == along:
            a, b = b, a
        for l in f.loops:
            l[uv].uv = (l.vert.co[a] / tile + off.x, l.vert.co[b] / tile + off.y)
            l[col] = (min(1, tint[0] * shade), min(1, tint[1] * shade), min(1, tint[2] * shade), 1)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(MATS[mat])
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def move(ob, loc=(0, 0, 0), rot=(0, 0, 0)):
    ob.data.transform(Matrix.Translation(loc) @ Matrix.Rotation(rot[2], 4, 'Z') @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X'))
    return ob


def box(dims, loc, tint=WOOD, mat='wood', rot=(0, 0, 0), bev=0.008):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=dims, verts=bm.verts)
    if bev:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bev, min(dims) * 0.4), segments=1, affect='EDGES')
    return move(finish('box', bm, mat, tint, along=dims.index(max(dims))), loc, rot)


def tube(points, r, tint=WOOD, mat='wood', segs=5):
    """A round bar through `points`."""
    pts = [Vector(p) for p in points]
    bm = bmesh.new()
    rings = []
    u = None
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        u = d.orthogonal().normalized() if u is None else (u - d * u.dot(d)).normalized()
        v = d.cross(u)
        rings.append([bm.verts.new(p + (u * math.cos(2 * math.pi * k / segs) + v * math.sin(2 * math.pi * k / segs)) * r) for k in range(segs)])
    for a, b in zip(rings, rings[1:]):
        for k in range(segs):
            bm.faces.new((a[k], a[(k + 1) % segs], b[(k + 1) % segs], b[k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return finish('tube', bm, mat, tint, along=2)


def lathe(profile, tint=WOOD, mat='wood', segs=14, cap=True):
    """Turned part round Z from [(z, radius), ...]."""
    bm = bmesh.new()
    rings = [[bm.verts.new((r * math.cos(2 * math.pi * k / segs), r * math.sin(2 * math.pi * k / segs), z)) for k in range(segs)] for z, r in profile]
    for a, b in zip(rings, rings[1:]):
        for k in range(segs):
            bm.faces.new((a[k], a[(k + 1) % segs], b[(k + 1) % segs], b[k]))
    if cap:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return finish('lathe', bm, mat, tint, along=2)


def rivet(loc, r=0.016, tint=IRON):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=r * 1.5)  # a square-headed nail
    bm.transform(Matrix.Rotation(0.7, 4, 'X') @ Matrix.Rotation(0.6, 4, 'Z'))
    return move(finish('rivet', bm, 'metal', tint), loc)


def join(objs, name, origin=(0, 0, 0)):
    for o in bpy.data.objects:
        o.select_set(o in objs)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = objs[0]
    ob.name = ob.data.name = name
    ob.data.transform(Matrix.Translation(-Vector(origin)))
    ob.location = origin
    return ob


def export(path, preview_name, cam):
    out = os.path.join(GAME, 'public', 'models', path)
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='JPEG', export_yup=True)
    print('wrote', out, os.path.getsize(out) // 1024, 'KB')
    if not PREVIEW:
        return
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 24
    scene.render.resolution_x, scene.render.resolution_y = 640, 480
    scene.world = bpy.data.worlds.new('w')
    scene.world.use_nodes = True
    scene.world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.65, 0.8, 1)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(45), 0, math.radians(35))
    scene.collection.objects.link(sun)
    c = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    c.data.lens = 55
    eye, look = Vector(cam[0]), Vector(cam[1])
    c.location = eye
    c.rotation_euler = (look - eye).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(c)
    scene.camera = c
    scene.render.filepath = os.path.join(PREVIEW, preview_name + '.png')
    bpy.ops.render.render(write_still=True)


# ---------------------------------------------------------------- crate

S = 0.9          # src/game/crateSpots.ts CRATE_SIZE
BODY = 0.62      # top of the box; the domed lid sits on it
DOME = 0.28


def question_mark(loc, rot, size):
    cu = bpy.data.curves.new('q', 'FONT')
    cu.body = '?'
    cu.size = size
    cu.extrude = 0.008
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    cu.offset = size * 0.018  # fatter strokes
    ob = bpy.data.objects.new('q', cu)
    bpy.context.scene.collection.objects.link(ob)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(ob)
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    bm = bmesh.new()
    bm.from_mesh(me)
    return move(finish('q', bm, 'metal', BRASS, jitter=0), loc, rot)


def crate():
    reset()
    h = S / 2 - 0.02  # outer face of the planks
    body = [box((S - 0.12, S - 0.12, 0.36), (0, 0, 0.22), (0.16, 0.11, 0.08))]  # dark bottom, seen through the gaps
    # a hoard to find inside: heaped coins under the lid
    for k in range(90):
        x, y = rng.uniform(-0.33, 0.33), rng.uniform(-0.33, 0.33)
        z = 0.41 + 0.13 * max(0.0, 1 - (x * x + y * y) / 0.14) + rng.uniform(-0.012, 0.012)
        body.append(move(lathe([(-0.007, 0.062), (0.007, 0.062)], BRASS, 'metal', segs=8), (x, y, z), (rng.uniform(-0.4, 0.4), rng.uniform(-0.4, 0.4), 0)))
    row = (BODY - 0.07) / 4
    for i in range(4):
        z = 0.06 + row * (i + 0.5)
        for s in (-1, 1):
            body.append(box((S - 0.05, 0.05, row - 0.008), (0, s * (h - 0.025), z), WOOD, bev=0.01))
            body.append(box((0.05, S - 0.11, row - 0.008), (s * (h - 0.025), 0, z), WOOD, bev=0.01))
    for sx in (-1, 1):
        for sy in (-1, 1):
            # corner posts bound in iron, and feet
            body.append(box((0.11, 0.015, BODY - 0.02), (sx * (h - 0.045), sy * (h + 0.006), BODY / 2 + 0.015), IRON, 'metal', bev=0.003))
            body.append(box((0.015, 0.11, BODY - 0.02), (sx * (h + 0.006), sy * (h - 0.045), BODY / 2 + 0.015), IRON, 'metal', bev=0.003))
            body.append(box((0.13, 0.13, 0.06), (sx * (h - 0.06), sy * (h - 0.06), 0.03), WOOD_DARK))
            for z in (0.1, 0.24, 0.4, 0.55):
                body.append(rivet((sx * (h - 0.06), sy * (h + 0.016), z), tint=RUST))
                body.append(rivet((sx * (h + 0.016), sy * (h - 0.06), z), tint=RUST))
    for z in (0.085, BODY - 0.02):
        for s in (-1, 1):
            body.append(box((S - 0.03, 0.018, 0.05), (0, s * (h + 0.004), z), IRON, 'metal', bev=0.003))
            body.append(box((0.018, S - 0.03, 0.05), (s * (h + 0.004), 0, z), IRON, 'metal', bev=0.003))
    # lock plate and hasp staple on the front (-Y)
    body.append(box((0.17, 0.025, 0.17), (0, -h - 0.016, BODY - 0.12), BRASS, 'metal', bev=0.012))
    body.append(box((0.025, 0.012, 0.06), (0, -h - 0.032, BODY - 0.14), (0.05, 0.04, 0.03), 'metal', bev=0))
    body.append(rivet((0, -h - 0.032, BODY - 0.11), 0.022, (0.05, 0.04, 0.03)))
    for sx in (-1, 1):
        body.append(question_mark((sx * 0.24, -h - 0.012, 0.28), (math.pi / 2, 0, 0), 0.34))
        body.append(question_mark((sx * (h + 0.012), 0, 0.32), (math.pi / 2, 0, sx * math.pi / 2), 0.34))
        # rope handles
        arc = [(sx * (h + 0.012 + 0.055 * math.sin(math.pi * t)), -0.14 + 0.28 * t, BODY - 0.09 - 0.09 * math.sin(math.pi * t)) for t in [k / 10 for k in range(11)]]
        body.append(tube(arc, 0.018, ROPE))
    join(body, 'body')

    lid = []

    def arch(a, grow=0.0):
        """(y, z) over the dome, a from 0 (front) to pi (back)."""
        return (-(h + grow) * math.cos(a), BODY + 0.025 + (DOME + grow) * math.sin(a))

    def over(i, n, grow, x, width, thick, tint, mat, bev, gap):
        (y0, z0), (y1, z1) = arch(math.pi * i / n, grow), arch(math.pi * (i + 1) / n, grow)
        lid.append(box((width, math.hypot(y1 - y0, z1 - z0) + gap, thick), (x, (y0 + y1) / 2, (z0 + z1) / 2), tint, mat, (math.atan2(z1 - z0, y1 - y0), 0, 0), bev))

    for i in range(9):
        over(i, 9, 0.0, 0, S - 0.05, 0.045, WOOD, 'wood', 0.008, -0.006)
    for sx in (-1, 1):
        # end boards: half discs
        bm = bmesh.new()
        ring = [arch(math.pi * k / 14, -0.015) for k in range(15)]
        faces = [[bm.verts.new((x, y, z)) for y, z in ring] for x in (sx * (h - 0.07), sx * (h - 0.02))]
        bm.faces.new(faces[0])
        bm.faces.new(faces[1])
        for k in range(15):
            bm.faces.new((faces[0][k], faces[0][(k + 1) % 15], faces[1][(k + 1) % 15], faces[1][k]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        lid.append(finish('end', bm, 'wood', WOOD_DARK, along=1))
    for x in (-h + 0.03, -0.2, 0.2, h - 0.03):
        # iron straps over the dome, riveted
        for i in range(14):
            over(i, 14, 0.03, x, 0.065, 0.014, IRON, 'metal', 0, 0.006)
        for k in (1, 3, 5, 7, 9):
            y, z = arch(math.pi * k / 10, 0.04)
            lid.append(rivet((x, y, z), tint=RUST))
    for s in (-1, 1):
        lid.append(box((S - 0.03, 0.02, 0.055), (0, s * (h + 0.004), BODY + 0.028), IRON, 'metal', bev=0.003))
    lid.append(box((0.07, 0.02, 0.13), (0, -h - 0.022, BODY), BRASS, 'metal', bev=0.008))  # hasp
    join(lid, 'lid', origin=(0, h, BODY))
    export('crate.glb', 'crate', ((1.5, -2.1, 1.5), (0, 0, 0.42)))


# ---------------------------------------------------------------- wagons

AXLE_Y = 1.25
BED_Z = 0.8


def wheel(x, y, r, out):
    rim_in = r - 0.075
    n = 20
    for k in range(n):
        am = 2 * math.pi * (k + 0.5) / n
        # felloe segment and the iron tyre outside it
        out.append(box((0.075, 2 * (r - 0.04) * math.sin(math.pi / n) + 0.012, 0.075), (x, y + (r - 0.045) * math.cos(am), r + (r - 0.045) * math.sin(am)), WOOD_GREY, rot=(am + math.pi / 2, 0, 0), bev=0))
        out.append(box((0.085, 2 * r * math.sin(math.pi / n) + 0.004, 0.018), (x, y + (r - 0.006) * math.cos(am), r + (r - 0.006) * math.sin(am)), RUST, 'metal', rot=(am + math.pi / 2, 0, 0), bev=0))
    for k in range(12):
        a = 2 * math.pi * (k + 0.5) / 12
        out.append(tube([(x, y + 0.08 * math.cos(a), r + 0.08 * math.sin(a)), (x, y + rim_in * math.cos(a), r + rim_in * math.sin(a))], 0.022, WOOD_GREY))
    out.append(move(lathe([(-0.12, 0.06), (-0.08, 0.1), (0.08, 0.1), (0.12, 0.06)], WOOD_DARK), (x, y, r), (0, math.pi / 2, 0)))
    for dx in (-0.1, 0.1):
        out.append(move(lathe([(-0.012, 0.085), (0.012, 0.085)], IRON, 'metal'), (x + dx, y, r), (0, math.pi / 2, 0)))


def chassis():
    out = []
    for y, r in ((-AXLE_Y, 0.48), (AXLE_Y, 0.6)):
        for x in (-0.9, 0.9):
            wheel(x, y, r, out)
        out.append(box((1.86, 0.1, 0.1), (0, y, r), WOOD_DARK))
        out.append(box((1.2, 0.18, BED_Z - r - 0.02), (0, y, (BED_Z + r) / 2), WOOD_DARK))  # bolster
    out.append(box((0.12, 2.6, 0.1), (0, 0, 0.58), WOOD_DARK, rot=(0.045, 0, 0)))  # reach
    # tongue resting on the ground ahead, with its crossbar
    out.append(tube([(0, -AXLE_Y, 0.46), (0, -1.65, 0.3), (0, -2.25, 0.05)], 0.045, WOOD))
    out.append(tube([(-0.4, -2.08, 0.12), (0.4, -2.08, 0.12)], 0.028, WOOD))
    # bed: floor boards along the wagon, three flared side boards, end gates, iron-shod stakes
    out.append(box((1.28, 3.4, 0.02), (0, 0.02, BED_Z - 0.03), (0.2, 0.14, 0.1), bev=0))  # shadow board under the gaps
    for k in range(7):
        out.append(box((0.182, 3.4, 0.05), (-0.56 + k * 0.187, 0.02, BED_Z), WOOD_GREY))
    for s in (-1, 1):
        for i in range(3):
            out.append(box((0.045, 3.46, 0.15), (s * (0.65 + i * 0.03), 0.02, BED_Z + 0.1 + i * 0.165), WOOD, rot=(0, s * 0.17, 0)))
        for y in (-1.55, -0.55, 0.55, 1.58):
            out.append(box((0.05, 0.07, 0.62), (s * 0.72, y, BED_Z + 0.24), WOOD_DARK, rot=(0, s * 0.17, 0)))
            out.append(box((0.012, 0.085, 0.1), (s * 0.795, y, BED_Z + 0.48), IRON, 'metal', rot=(0, s * 0.17, 0), bev=0))
            for z in (0.1, 0.43):
                out.append(rivet((s * (0.7 + z * 0.19), y, BED_Z + z), tint=RUST))
    for y in (-1.7, 1.74):
        for i in range(3):
            out.append(box((1.32 + i * 0.06, 0.045, 0.15), (0, y, BED_Z + 0.1 + i * 0.165), WOOD))
        for x in (-0.45, 0.45):
            out.append(box((0.06, 0.06, 0.56), (x, y, BED_Z + 0.27), WOOD_DARK))
    return out


def seat():
    out = [box((1.46, 0.34, 0.06), (0, -1.55, BED_Z + 0.66), WOOD), box((1.46, 0.05, 0.28), (0, -1.38, BED_Z + 0.9), WOOD, rot=(-0.12, 0, 0))]
    out.append(box((1.1, 0.3, 0.05), (0, -1.88, BED_Z + 0.14), WOOD_DARK, rot=(-0.35, 0, 0)))  # footboard
    for x in (-0.62, 0.62):
        out.append(box((0.07, 0.07, 0.6), (x, -1.55, BED_Z + 0.36), WOOD_DARK))
        out.append(box((0.04, 0.05, 0.42), (x, -1.39, BED_Z + 0.86), IRON, 'metal', rot=(-0.12, 0, 0)))
    return out


HOOP_Y = (-1.12, -0.42, 0.28, 0.98, 1.68)
HOOP_Z = BED_Z + 0.5


def hoop(a, grow=0.0):
    """(x, z) round a bow, a from 0 (right side) to pi (left side): straight-sided with a round top."""
    c, s = math.cos(a), math.sin(a)
    return (math.copysign(abs(c) ** 0.55, c) * (0.8 + grow), HOOP_Z + abs(s) ** 0.75 * (1.22 + grow))


def sheet(nu, nv, f, tint):
    bm = bmesh.new()
    grid = [[bm.verts.new(f(i / nu, j / nv)) for j in range(nv + 1)] for i in range(nu + 1)]
    for i in range(nu):
        for j in range(nv):
            bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))
    for face in bm.faces:
        face.smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return finish('cloth', bm, 'canvas', tint, jitter=0, tile=0.9, along=1)


def cover():
    out = []
    for y in HOOP_Y:
        out.append(tube([(hoop(math.pi * k / 16, -0.05)[0], y, hoop(math.pi * k / 16, -0.05)[1]) for k in range(17)], 0.025, WOOD_GREY))
    y0, y1 = HOOP_Y[0] - 0.1, HOOP_Y[-1] + 0.1

    def skin(u, v):
        a = math.pi * u
        y = y0 + (y1 - y0) * v
        # how far between two bows: the cloth sags there, most over the crown
        near = min(abs(y - h) for h in HOOP_Y)
        sag = min(1.0, near / 0.35) ** 0.8 * 0.065 * (0.35 + math.sin(a))
        wrinkle = 0.011 * math.sin(23 * v + 7 * a) * math.sin(11 * a) + 0.006 * math.sin(61 * v - 17 * a)
        x, z = hoop(a, 0.012 - sag + wrinkle)
        flare = max(0.0, abs(v - 0.5) * 2 - 0.8) * 5  # the ends lean out over the gates: a bonnet
        y += math.copysign(0.16 * flare * math.sin(a), v - 0.5)
        return (x, y, z)

    out.append(sheet(32, 56, skin, CANVAS))
    for end, v, hole in ((-1, 0.0, 0.52), (1, 1.0, 0.26)):
        def curtain(u, t, v=v, hole=hole, end=end):
            a = math.pi * u
            ox, oy, oz = skin(u, v)
            # inner edge: the drawstring opening
            ix, iz = math.cos(a) * 0.8 * hole, HOOP_Z + 0.34 + math.sin(a) * 0.72 * hole * 1.3
            fold = end * 0.035 * math.sin(a * 22) * math.sin(math.pi * t)
            return (ox + (ix - ox) * t, oy - end * 0.14 * t * math.sin(a) + fold, oz + (iz - oz) * t)

        out.append(sheet(44, 6, curtain, (0.86, 0.79, 0.64)))
        out.append(tube([curtain(k / 24, 1.0) for k in range(25)], 0.012, ROPE, 'canvas'))
    for s in (-1, 1):
        # lashing rope along each side, tied down at every bow
        out.append(tube([(s * 0.83, y0 + (y1 - y0) * k / 28, HOOP_Z + 0.06 - 0.035 * abs(math.sin(k * math.pi / 4))) for k in range(29)], 0.01, ROPE, 'canvas'))
        for y in HOOP_Y:
            out.append(tube([(s * 0.835, y, HOOP_Z + 0.08), (s * 0.79, y, HOOP_Z - 0.14)], 0.009, ROPE, 'canvas'))
    return out


def barrel(x, y, z, tip=(0, 0, 0)):
    parts = [lathe([(0, 0.2), (0.14, 0.245), (0.34, 0.262), (0.54, 0.245), (0.68, 0.2)], WOOD, segs=16)]
    for hz, r in ((0.05, 0.222), (0.18, 0.256), (0.5, 0.256), (0.63, 0.222)):
        parts.append(lathe([(hz - 0.022, r - 0.006), (hz - 0.016, r), (hz + 0.016, r), (hz + 0.022, r - 0.006)], IRON, 'metal', segs=16, cap=False))
    return [move(move(p, (0, 0, -0.34)), (x, y, z + 0.34), tip) for p in parts]


def sack(x, y, z, size=1.0, turn=0.0):
    ob = lathe([(0, 0.1), (0.05, 0.2), (0.2, 0.22), (0.36, 0.16), (0.44, 0.05), (0.5, 0.08)], SACK, 'canvas', segs=10)
    for v in ob.data.vertices:
        v.co.x *= 1 + rng.uniform(-0.12, 0.12)
        v.co.y *= 0.72 + rng.uniform(-0.08, 0.08)
    ob.data.transform(Matrix.Scale(size, 4))
    return move(ob, (x, y, z), (0, 0, turn))


def freight_box(x, y, z, w, tint=WOOD_GREY):
    out = [box((w, w, w * 0.8), (x, y, z + w * 0.4), tint, bev=0.012)]
    for s in (-1, 1):
        for dz in (0.05, w * 0.8 - 0.05):
            out.append(box((w + 0.03, 0.025, 0.07), (x, y + s * w / 2, z + dz), WOOD_DARK))
            out.append(box((0.025, w + 0.03, 0.07), (x + s * w / 2, y, z + dz), WOOD_DARK))
    return out


def thin(ratio):
    """Cut the joined wagon's triangles: several stand on screen at once."""
    o = bpy.data.objects['wagon']
    mod = o.modifiers.new('thin', 'DECIMATE')
    mod.ratio = ratio
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier='thin')


def wagons():
    floor = BED_Z + 0.025
    reset()
    join(chassis() + seat() + cover(), 'wagon')
    thin(0.75)  # the cloth cover goes lumpy if cut further
    export('props/wagon_covered.glb', 'wagon_covered', ((4.6, -5.2, 2.6), (0, -0.1, 1.15)))

    reset()
    parts = chassis() + seat()
    for x, y in ((-0.3, -0.75), (0.3, -0.7), (-0.28, -0.2), (0.32, -0.12)):
        parts += barrel(x, y, floor)
    parts += barrel(0.0, 0.62, floor - 0.08, (0, math.pi / 2, 0.25))
    parts += [sack(-0.32, 1.25, floor, 1.1, 0.4), sack(0.28, 1.38, floor, 1.0, -0.5), sack(0.05, 1.15, floor + 0.3, 0.9, 1.4)]
    join(parts, 'wagon')
    thin(0.5)
    export('props/wagon_a.glb', 'wagon_a', ((4.4, -5.0, 3.2), (0, -0.1, 1.0)))

    reset()
    parts = chassis() + seat()
    parts += freight_box(-0.22, -0.7, floor, 0.62) + freight_box(0.25, 0.0, floor, 0.55, WOOD) + freight_box(-0.2, -0.66, floor + 0.5, 0.42, WOOD)
    for x, y, t in ((-0.3, 0.75, 0.2), (0.3, 0.9, -0.3), (-0.05, 1.35, 1.5)):
        parts.append(sack(x, y, floor, 1.15, t))
    # a coil of rope
    parts.append(tube([(0.3 + (0.2 - k * 0.0012) * math.cos(k / 3), -0.9 + (0.2 - k * 0.0012) * math.sin(k / 3), floor + 0.03 + k * 0.0016) for k in range(90)], 0.022, ROPE, 'canvas'))
    join(parts, 'wagon')
    thin(0.5)
    export('props/wagon_b.glb', 'wagon_b', ((-4.4, -5.0, 3.2), (0, -0.1, 1.0)))


crate()
wagons()
