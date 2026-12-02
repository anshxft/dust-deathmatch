"""
Western building kit, made in Blender headless:
  blender --background --factory-startup --python scripts/blender/building_kit.py -- [--siding] [--post] [--preview DIR]

--siding  Models real lap siding (overlapping bevelled boards, butt joints, slight warp, nail heads, per-board weathering)
          over a 2 m x 2 m tile and bakes it onto a flat plane: public/textures/kit_siding_{diff,nor,arm}.jpg. The
          tile repeats seamlessly; walls use it through map/materials.ts ('planks').
--post    Porch post in three parts so any height works without stretching the brackets: post_foot (plinth),
          post_shaft (1 m, chamfered, scaled to height), post_head (capital + two knee braces along the beam).
          Exported to public/models/kit/porch_post.glb.
"""
import math
import os
import random
import sys

import bmesh
import bpy

GAME = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
PREVIEW = ARGS[ARGS.index('--preview') + 1] if '--preview' in ARGS else None

TILE = 2.0  # metres per texture tile
ROWS = 12  # boards per tile height (16.7 cm exposure)
LAP = 0.03  # each board tucks this far up behind the one above
BUTT = 0.024  # how far a board's bottom edge stands off the wall
SIZE = 1024
random.seed(7)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 16
    return scene


def box_mesh(name, verts):
    """8 corners (back face 4 then front face 4, same winding) -> closed box object."""
    me = bpy.data.meshes.new(name)
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    me.from_pydata(verts, [], faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def bevel(ob, width, segments=2):
    m = ob.modifiers.new('bevel', 'BEVEL')
    m.width = width
    m.segments = segments
    m.limit_method = 'ANGLE'


def wood_material(dark=(0.13, 0.085, 0.055), light=(0.36, 0.26, 0.17), name='siding'):
    """Softwood: grain along the board, per-board tint (Object Info random). Defaults: weathered siding."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    info = nt.nodes.new('ShaderNodeObjectInfo')
    coord = nt.nodes.new('ShaderNodeTexCoord')
    mapping = nt.nodes.new('ShaderNodeMapping')
    mapping.inputs['Scale'].default_value = (1.0, 22.0, 1.0)  # grain streaks run along the boards (x)
    nt.links.new(coord.outputs['Object'], mapping.inputs['Vector'])
    grain = nt.nodes.new('ShaderNodeTexNoise')
    grain.inputs['Scale'].default_value = 6.0
    grain.inputs['Detail'].default_value = 8.0
    grain.inputs['Distortion'].default_value = 1.5
    nt.links.new(mapping.outputs['Vector'], grain.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (*dark, 1)  # linear
    ramp.color_ramp.elements[1].color = (*light, 1)
    nt.links.new(grain.outputs['Fac'], ramp.inputs['Fac'])
    shade = nt.nodes.new('ShaderNodeMapRange')
    shade.inputs['To Min'].default_value = 0.72
    shade.inputs['To Max'].default_value = 1.12
    nt.links.new(info.outputs['Random'], shade.inputs['Value'])
    comb = nt.nodes.new('ShaderNodeCombineColor')
    for ch in ('Red', 'Green', 'Blue'):
        nt.links.new(shade.outputs['Result'], comb.inputs[ch])
    tint = nt.nodes.new('ShaderNodeMix')
    tint.data_type = 'RGBA'
    tint.blend_type = 'MULTIPLY'
    tint.inputs['Factor'].default_value = 1.0
    nt.links.new(ramp.outputs['Color'], tint.inputs['A'])
    nt.links.new(comb.outputs['Color'], tint.inputs['B'])
    nt.links.new(tint.outputs['Result'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.85
    return mat


def board(name, x0, x1, y0, mat):
    """One lap board from x0..x1 with its bottom edge at y0, leaning out at the bottom like real lap siding."""
    h = TILE / ROWS + LAP
    warp = random.uniform(-0.003, 0.003)
    zb = BUTT + random.uniform(-0.002, 0.002)
    zt = 0.004
    v = [(x0, y0, 0.0), (x1, y0, 0.0), (x1, y0 + h, 0.0), (x0, y0 + h, 0.0),
         (x0, y0, zb + warp), (x1, y0, zb - warp), (x1, y0 + h, zt), (x0, y0 + h, zt)]
    ob = box_mesh(name, v)
    bevel(ob, 0.002)
    ob.data.materials.append(mat)
    return ob


def nail(name, x, y, z, mat):
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.004, depth=0.004, location=(x, y, z))
    ob = bpy.context.active_object
    ob.name = name
    ob.data.materials.append(mat)
    return ob


def siding():
    scene = reset()
    mat = wood_material()
    iron = bpy.data.materials.new('nail')
    iron.use_nodes = True
    iron.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.08, 0.07, 0.06, 1)
    high = []
    rh = TILE / ROWS
    rows = {r: sorted(random.uniform(0, TILE) for _ in range(random.choice((1, 2)))) for r in range(ROWS)}
    # one extra row above and below so laps continue across the tile's top and bottom seam
    for r in range(-1, ROWS + 1):
        joints = rows[r % ROWS]
        y0 = r * rh
        # pieces between butt joints, wrapping across x = 0 / TILE (copies shifted by a tile cover both edges)
        cuts = joints + [joints[0] + TILE]
        for k in range(len(joints)):
            a, b = cuts[k] + 0.002, cuts[k + 1] - 0.002
            for shift in (-TILE, 0.0):
                if b + shift < -0.1 or a + shift > TILE + 0.1:
                    continue
                high.append(board(f'b{r}_{k}_{shift}', a + shift, b + shift, y0, mat))
                # a nail into each stud (every 40 cm), just above the butt edge
                for sx in [i * 0.4 + 0.2 for i in range(-1, 6)]:
                    if a + shift + 0.03 < sx < b + shift - 0.03:
                        high.append(nail(f'n{r}_{k}_{sx}', sx, y0 + 0.025, BUTT * 0.85 + 0.002, iron))
    # sheathing behind the boards, so butt-joint gaps read as dark wood, not a hole
    bpy.ops.mesh.primitive_plane_add(size=TILE * 2, location=(TILE / 2, TILE / 2, -0.003))
    back = bpy.context.active_object
    bm_mat = bpy.data.materials.new('sheathing')
    bm_mat.use_nodes = True
    bm_mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.05, 0.04, 0.03, 1)
    back.data.materials.append(bm_mat)
    high.append(back)
    # ambient occlusion over a few centimetres: dark creases under every lap, not whole-wall dimming
    world = bpy.data.worlds.new('w')
    scene.world = world
    world.light_settings.distance = 0.05
    # the flat bake target
    bpy.ops.mesh.primitive_plane_add(size=TILE, location=(TILE / 2, TILE / 2, 0.0))
    low = bpy.context.active_object
    low.name = 'target'
    tm = bpy.data.materials.new('target')
    tm.use_nodes = True
    low.data.materials.append(tm)
    bake_set(scene, high, low, os.path.join(GAME, 'public', 'textures'), 'kit_siding')
    if PREVIEW:
        preview(scene, low, os.path.join(PREVIEW, 'siding.png'))


def wood_rm(r, g, b):
    """Roughness / metalness for weathered wood: darker, more weathered wood is rougher; never metal."""
    return min(1.0, 0.95 - (0.3 * r + 0.59 * g + 0.11 * b) * 0.25), 0.0


def bake_set(scene, high, low, out, name, rm=wood_rm, size=None, tile=TILE):
    nt = low.data.materials[0].node_tree
    for o in bpy.data.objects:
        o.select_set(False)
    for o in high:
        o.select_set(True)
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    bk = scene.render.bake
    bk.use_selected_to_active = True
    bk.cage_extrusion = 0.06
    bk.max_ray_distance = 0.1
    bk.margin = 0
    results = {}
    px_size = size or SIZE
    for kind, tag, linear in (('DIFFUSE', 'diff', False), ('NORMAL', 'nor', True), ('AO', 'ao', True)):
        img = bpy.data.images.new(f'{name}_{tag}', px_size, px_size)
        if linear:
            img.colorspace_settings.name = 'Non-Color'
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = img
        nt.nodes.active = tex
        if kind == 'DIFFUSE':
            bk.use_pass_direct = False
            bk.use_pass_indirect = False
            bk.use_pass_color = True
            bpy.ops.object.bake(type='DIFFUSE')
        elif kind == 'NORMAL':
            bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT')
        else:
            bpy.ops.object.bake(type='AO')
        results[tag] = img
        nt.nodes.remove(tex)
        print('BAKED', name, tag)
    # the lap shadows go into the colour too (in game AO only darkens ambient light)
    ao_px = list(results['ao'].pixels)
    dif_img = results['diff']
    d = list(dif_img.pixels)
    for i in range(0, len(d), 4):
        k = 0.45 + 0.55 * ao_px[i]
        d[i] *= k
        d[i + 1] *= k
        d[i + 2] *= k
    dif_img.pixels = d
    for tag in ('diff', 'nor'):
        img = results[tag]
        img.filepath_raw = os.path.join(out, f'{name}_{tag}.jpg')
        img.file_format = 'JPEG'
        img.save()
    # ARM pack like Poly Haven's: R ambient occlusion, G roughness, B metalness
    ao = list(results['ao'].pixels)
    dif = list(results['diff'].pixels)
    arm = bpy.data.images.new(f'{name}_arm', px_size, px_size)
    arm.colorspace_settings.name = 'Non-Color'
    px = [0.0] * len(ao)
    for i in range(0, len(ao), 4):
        rough, metal = rm(dif[i], dif[i + 1], dif[i + 2])
        px[i] = ao[i]
        px[i + 1] = rough
        px[i + 2] = metal
        px[i + 3] = 1.0
    arm.pixels = px
    arm.filepath_raw = os.path.join(out, f'{name}_arm.jpg')
    arm.file_format = 'JPEG'
    arm.save()
    print('WROTE', name)


def preview(scene, low, path):
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.location = (TILE * 1.25, -0.6, 1.0)
    cam.rotation_euler = (math.radians(62), 0, math.radians(35))
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 4
    sun.rotation_euler = (math.radians(55), 0, math.radians(40))
    scene.collection.objects.link(sun)
    low.hide_render = True
    scene.cycles.samples = 24
    scene.render.resolution_x = 640
    scene.render.resolution_y = 480
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def chamfered_box(name, w, d, h, ch, z0=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, z0 + h / 2))
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = (w, d, h)
    bpy.ops.object.transform_apply(scale=True)
    if ch > 0:
        bevel(ob, ch, 1)
    return ob


def knee_brace(name, side):
    """Diagonal bracket under the beam in the X-Z plane, 7 cm thick, reaching 0.36 m along the beam."""
    prof = [(0.0, 0.0), (0.36, 0.0), (0.36, -0.06), (0.06, -0.36), (0.0, -0.36)]
    t = 0.035
    bm = bmesh.new()
    a = [bm.verts.new((side * x, -t, z)) for x, z in prof]
    b = [bm.verts.new((side * x, t, z)) for x, z in prof]
    bm.faces.new(a)
    bm.faces.new(list(reversed(b)))
    for i in range(len(prof)):
        j = (i + 1) % len(prof)
        bm.faces.new([a[j], a[i], b[i], b[j]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    bevel(ob, 0.006, 1)
    return ob


def join(objs, name):
    for o in bpy.data.objects:
        o.select_set(False)
    for o in objs:
        bpy.context.view_layer.objects.active = o
        for m in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=m.name)
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    ob = bpy.context.active_object
    ob.name = name
    ob.data.name = name
    bpy.ops.object.shade_auto_smooth(angle=math.radians(35))
    return ob


def post():
    reset()
    # foot: a capped plinth, origin at the boardwalk (z = 0)
    foot = join([chamfered_box('plinth', 0.24, 0.24, 0.12, 0.012), chamfered_box('plinthcap', 0.2, 0.2, 0.03, 0.008, 0.12)], 'post_foot')
    # shaft: 1 m chamfered post, origin at its foot; the game scales it to the height between foot and head
    shaft = join([chamfered_box('shaft', 0.15, 0.15, 1.0, 0.018)], 'post_shaft')
    # head: capital block, a neck and two knee braces along the beam (local +/-X); origin at the top of the post
    head = join([chamfered_box('capital', 0.21, 0.21, 0.06, 0.01, -0.06), chamfered_box('neck', 0.18, 0.18, 0.03, 0.006, -0.09),
                 knee_brace('braceR', 1), knee_brace('braceL', -1)], 'post_head')
    for o in bpy.data.objects:
        o.select_set(o in (foot, shaft, head))
    path = os.path.join(GAME, 'public', 'models', 'kit', 'porch_post.glb')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_materials='NONE', export_yup=True)
    print('EXPORTED', path, os.path.getsize(path))
    if PREVIEW:
        scene = bpy.context.scene
        head.location.z = 2.6
        shaft.location.z = 0.15
        shaft.scale.z = 2.39
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
        scene.collection.objects.link(cam)
        scene.camera = cam
        cam.location = (3.2, -3.8, 2.2)
        cam.rotation_euler = (math.radians(86), 0, math.radians(40))
        cam.data.lens = 35
        scene.render.engine = 'BLENDER_WORKBENCH'
        scene.render.resolution_x = 480
        scene.render.resolution_y = 640
        scene.render.filepath = os.path.join(PREVIEW, 'post.png')
        bpy.ops.render.render(write_still=True)


def box(name, x0, x1, y0, y1, z0, z1, bev=0.004):
    """Axis box by its extents. Blender axes here: X along the wall, -Y out of the wall, Z up."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = (x1 - x0, y1 - y0, z1 - z0)
    bpy.ops.object.transform_apply(scale=True)
    if bev > 0:
        bevel(ob, bev, 1)
    return ob


def prism(name, prof, x0, x1, bev=0.004):
    """Moulding: a Y-Z profile (y out of the wall is negative) extruded along X from x0 to x1."""
    bm = bmesh.new()
    a = [bm.verts.new((x0, y, z)) for y, z in prof]
    b = [bm.verts.new((x1, y, z)) for y, z in prof]
    bm.faces.new(a)
    bm.faces.new(list(reversed(b)))
    for i in range(len(prof)):
        j = (i + 1) % len(prof)
        bm.faces.new([a[i], a[j], b[j], b[i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if bev > 0:
        bevel(ob, bev, 1)
    return ob


# opening sizes, mirrored from src/map/building.ts
WIN_W, WIN_H = 1.2, 1.0
DOOR_W, DOOR_H = 1.4, 2.3
SASH_Y = 0.15  # the sash sits this far into the wall from its outer face (glass plane)


def window_casing():
    """Outer trim round a window opening; origin at the opening's bottom centre on the wall face."""
    hw = WIN_W / 2
    t = 0.035
    parts = [
        box('wc_l', -hw - 0.1, -hw, -t, 0, -0.02, WIN_H + 0.02),
        box('wc_r', hw, hw + 0.1, -t, 0, -0.02, WIN_H + 0.02),
        box('wc_head', -hw - 0.12, hw + 0.12, -t, 0, WIN_H + 0.02, WIN_H + 0.16),
        # drip cap: a sloped moulding that throws rain off the head
        prism('wc_drip', [(0, WIN_H + 0.16), (-0.075, WIN_H + 0.16), (-0.075, WIN_H + 0.18), (0, WIN_H + 0.22)], -hw - 0.16, hw + 0.16),
        # sill: a sloped nose standing proud, an apron under it and two small brackets
        prism('wc_sill', [(0.0, 0.0), (0.0, -0.045), (-0.09, -0.045), (-0.09, -0.015)], -hw - 0.16, hw + 0.16),
        box('wc_apron', -hw - 0.06, hw + 0.06, -0.03, 0, -0.17, -0.045),
        box('wc_brk_l', -hw - 0.02, -hw + 0.03, -0.075, -0.03, -0.14, -0.045, 0.006),
        box('wc_brk_r', hw - 0.03, hw + 0.02, -0.075, -0.03, -0.14, -0.045, 0.006),
    ]
    return join(parts, 'win_casing')


def window_sash():
    """Six-over-six sash in the opening: frame, meeting rail and muntins round the glass."""
    hw = WIN_W / 2
    y0, y1 = SASH_Y - 0.03, SASH_Y + 0.02
    f = 0.05
    m = 0.022
    parts = [
        box('ws_l', -hw, -hw + f, y0, y1, 0, WIN_H, 0.003),
        box('ws_r', hw - f, hw, y0, y1, 0, WIN_H, 0.003),
        box('ws_b', -hw, hw, y0, y1, 0, 0.07, 0.003),
        box('ws_t', -hw, hw, y0, y1, WIN_H - f, WIN_H, 0.003),
        box('ws_meet', -hw, hw, y0 - 0.01, y1, WIN_H / 2 - 0.025, WIN_H / 2 + 0.025, 0.003),
    ]
    for x in (-WIN_W / 6, WIN_W / 6):
        parts.append(box(f'ws_v{x}', x - m / 2, x + m / 2, y0 + 0.01, y1 - 0.01, 0, WIN_H, 0.002))
    for z in (WIN_H * 0.25, WIN_H * 0.75):
        parts.append(box(f'ws_h{z}', -hw, hw, y0 + 0.01, y1 - 0.01, z - m / 2, z + m / 2, 0.002))
    return join(parts, 'win_sash')


def door_casing():
    """Door trim: side casings on plinth blocks, a head board and a drip cap. Origin at the threshold centre."""
    hw = DOOR_W / 2
    t = 0.04
    parts = [
        box('dc_l', -hw - 0.13, -hw, -t, 0, 0.2, DOOR_H + 0.02),
        box('dc_r', hw, hw + 0.13, -t, 0, 0.2, DOOR_H + 0.02),
        box('dc_pl', -hw - 0.15, -hw + 0.01, -t - 0.012, 0, 0, 0.2),
        box('dc_pr', hw - 0.01, hw + 0.15, -t - 0.012, 0, 0, 0.2),
        box('dc_head', -hw - 0.16, hw + 0.16, -t, 0, DOOR_H + 0.02, DOOR_H + 0.2),
        prism('dc_drip', [(0, DOOR_H + 0.2), (-0.085, DOOR_H + 0.2), (-0.085, DOOR_H + 0.225), (0, DOOR_H + 0.27)], -hw - 0.2, hw + 0.2),
    ]
    return join(parts, 'door_casing')


def shutter():
    """Board-and-batten shutter, 1 x 1 m centred (the game scales it to 0.55 x the window height): four boards,
    two battens and a diagonal brace; the iron strap hinges are a separate mesh."""
    boards = []
    for i in range(4):
        x0 = -0.5 + i * 0.25 + 0.006
        boards.append(box(f'sh_b{i}', x0, x0 + 0.238, -0.025, 0, -0.5, 0.5, 0.004))
    battens = [box('sh_t', -0.46, 0.46, -0.045, -0.025, 0.28, 0.4, 0.004), box('sh_bt', -0.46, 0.46, -0.045, -0.025, -0.4, -0.28, 0.004)]
    brace = box('sh_z', -0.06, 0.06, -0.043, -0.025, -0.36, 0.36, 0.004)
    brace.rotation_euler = (0, math.atan2(0.8, 0.56), 0)
    bpy.context.view_layer.objects.active = brace
    wood = join(boards + battens + [brace], 'shutter')
    iron = join([box('sh_h1', -0.5, 0.15, -0.052, -0.044, 0.31, 0.37, 0.002), box('sh_h2', -0.5, 0.15, -0.052, -0.044, -0.37, -0.31, 0.002)], 'shutter_iron')
    return wood, iron


def cornice():
    """1 m of crown cornice (scaled along X to the parapet's width): a frieze board, a cove and an overhanging cap."""
    prof = [(0.0, 0.0), (-0.05, 0.0), (-0.05, 0.08), (-0.16, 0.16), (-0.16, 0.19), (-0.26, 0.19), (-0.26, 0.25), (0.0, 0.25)]
    return join([prism('cornice', prof, -0.5, 0.5, 0.006)], 'cornice')


def cornice_bracket():
    """Scroll bracket under the cornice cap, 6 cm thick, its back on the wall."""
    prof = [(0.0, 0.0), (-0.04, 0.0), (-0.06, 0.05), (-0.1, 0.1), (-0.15, 0.13), (-0.16, 0.19), (0.0, 0.19)]
    bm = bmesh.new()
    a = [bm.verts.new((-0.03, y, z - 0.19)) for y, z in prof]
    b = [bm.verts.new((0.03, y, z - 0.19)) for y, z in prof]
    bm.faces.new(a)
    bm.faces.new(list(reversed(b)))
    for i in range(len(prof)):
        j = (i + 1) % len(prof)
        bm.faces.new([a[i], a[j], b[j], b[i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('cornice_bracket')
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new('cornice_bracket', me)
    bpy.context.scene.collection.objects.link(ob)
    bevel(ob, 0.005, 1)
    return join([ob], 'cornice_bracket')


def landmark_pieces():
    """Barn, hay bale and bank vault (kit_landmarks.py), modelled from the game's own layout files."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import kit_landmarks
    return kit_landmarks.pieces(sys.modules[__name__])


def openings():
    reset()
    pieces = [window_casing(), window_sash(), door_casing(), *shutter(), cornice(), cornice_bracket(), *chimney_crown(), *props(), *site_pieces(), *mine_pieces(), balustrade(), *landmark_pieces()]
    for o in bpy.data.objects:
        o.select_set(o in pieces)
    path = os.path.join(GAME, 'public', 'models', 'kit', 'town.glb')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_materials='NONE', export_yup=True)
    print('EXPORTED', path, os.path.getsize(path), [p.name for p in pieces])
    if PREVIEW:
        # lay them out on a wall for a look
        scene = bpy.context.scene
        wall = box('wall', -3, 3.5, 0, 0.3, -1.2, 3.2, 0)
        offs = {'win_casing': (-2, 0, 0), 'win_sash': (-2, 0, 0), 'door_casing': (0.6, 0, -1.0), 'shutter': (-3.0, 0, 0.5),
                'shutter_iron': (-3.0, 0, 0.5), 'cornice': (1.5, 0, 2.6), 'cornice_bracket': (1.3, 0, 2.6),
                'chimney_crown': (3.0, -0.8, 1.6), 'chimney_cap': (3.0, -0.8, 1.6)}
        for k, p in enumerate(pieces):
            p.location = offs.get(p.name, (-6 + (k % 6) * 2.4, -2.5, -1.2))
        pieces[pieces.index(next(x for x in pieces if x.name == 'shutter'))].scale = (0.55, 1, 1)
        pieces[pieces.index(next(x for x in pieces if x.name == 'shutter_iron'))].scale = (0.55, 1, 1)
        pieces[pieces.index(next(x for x in pieces if x.name == 'cornice'))].scale = (2.0, 1, 1)
        wall.hide_render = False
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
        scene.collection.objects.link(cam)
        scene.camera = cam
        cam.location = (1.8, -5.5, 2.2)
        cam.rotation_euler = (math.radians(84), 0, math.radians(14))
        cam.data.lens = 30
        scene.render.engine = 'BLENDER_WORKBENCH'
        scene.display.shading.light = 'STUDIO'
        scene.render.resolution_x = 900
        scene.render.resolution_y = 560
        scene.render.filepath = os.path.join(PREVIEW, 'openings.png')
        bpy.ops.render.render(write_still=True)


def target_plane(size, center):
    bpy.ops.mesh.primitive_plane_add(size=size, location=(center, center, 0.0))
    low = bpy.context.active_object
    low.name = 'target'
    tm = bpy.data.materials.new('target')
    tm.use_nodes = True
    low.data.materials.append(tm)
    return low


def node(nt, kind, **inputs):
    n = nt.nodes.new(kind)
    for k, v in inputs.items():
        n.inputs[k.replace('_', ' ')].default_value = v
    return n


TIN_PITCH = TILE / 26  # 7.7 cm corrugations, a whole number per tile
TIN_AMP = 0.009
SHEETS = 3  # sheets across a tile; each laps the next by one corrugation


def tin_material():
    """Galvanised steel going to rust: mottled zinc grey, rust patches, and rust streaks running down the slope (+y)."""
    mat = bpy.data.materials.new('tin')
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    coord = nt.nodes.new('ShaderNodeTexCoord')
    mottle = node(nt, 'ShaderNodeTexNoise', Scale=6.0, Detail=6.0)
    nt.links.new(coord.outputs['Object'], mottle.inputs['Vector'])
    zinc = nt.nodes.new('ShaderNodeValToRGB')
    zinc.color_ramp.elements[0].color = (0.16, 0.16, 0.15, 1)
    zinc.color_ramp.elements[1].color = (0.38, 0.38, 0.36, 1)
    nt.links.new(mottle.outputs['Fac'], zinc.inputs['Fac'])
    # streaks: noise squashed along the slope so it runs in long drips
    sq = nt.nodes.new('ShaderNodeMapping')
    sq.inputs['Scale'].default_value = (14.0, 1.2, 1.0)
    nt.links.new(coord.outputs['Object'], sq.inputs['Vector'])
    streak = node(nt, 'ShaderNodeTexNoise', Scale=3.0, Detail=4.0)
    nt.links.new(sq.outputs['Vector'], streak.inputs['Vector'])
    patch = node(nt, 'ShaderNodeTexNoise', Scale=2.5, Detail=3.0)
    nt.links.new(coord.outputs['Object'], patch.inputs['Vector'])
    mx = node(nt, 'ShaderNodeMath')
    mx.operation = 'MAXIMUM'
    nt.links.new(streak.outputs['Fac'], mx.inputs[0])
    nt.links.new(patch.outputs['Fac'], mx.inputs[1])
    rust_k = node(nt, 'ShaderNodeMapRange', From_Min=0.56, From_Max=0.68)
    nt.links.new(mx.outputs['Value'], rust_k.inputs['Value'])
    rust = nt.nodes.new('ShaderNodeValToRGB')
    rust.color_ramp.elements[0].color = (0.16, 0.05, 0.015, 1)
    rust.color_ramp.elements[1].color = (0.34, 0.12, 0.03, 1)
    nt.links.new(mottle.outputs['Fac'], rust.inputs['Fac'])
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    nt.links.new(zinc.outputs['Color'], mix.inputs['A'])
    nt.links.new(rust.outputs['Color'], mix.inputs['B'])
    nt.links.new(rust_k.outputs['Result'], mix.inputs['Factor'])
    nt.links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])
    return mat


def tin_sheet(name, x0, width, y0, length, lift, mat):
    """A corrugated sheet: grid mesh with a sine profile across x (crests every TIN_PITCH)."""
    bm = bmesh.new()
    nx = int(width / (TIN_PITCH / 8)) + 1
    ny = 4
    rows = []
    for j in range(ny + 1):
        y = y0 + length * j / ny
        row = []
        for i in range(nx + 1):
            x = x0 + width * i / nx
            row.append(bm.verts.new((x, y, lift + TIN_AMP * math.cos(2 * math.pi * x / TIN_PITCH))))
        rows.append(row)
    for j in range(ny):
        for i in range(nx):
            bm.faces.new([rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    sol = ob.modifiers.new('solid', 'SOLIDIFY')
    sol.thickness = 0.0015
    ob.data.materials.append(mat)
    return ob


def tin():
    """Corrugated roofing over a 2 m tile: three sheets across (each lapping the next), an end lap halfway down the
    slope, rows of screws on the crests at the purlins, rust where water runs. Ridges run along +y (down-slope)."""
    scene = reset()
    mat = tin_material()
    screw = bpy.data.materials.new('screw')
    screw.use_nodes = True
    screw.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.1, 0.08, 0.06, 1)
    high = []
    sheet_w = TILE / SHEETS
    for s in range(-1, SHEETS + 1):
        x0 = s * sheet_w
        for half in (0, 1):
            # upper sheet laps over the lower one at mid-slope; side laps overlap by one corrugation
            lift = 0.0015 * (s % 2) + 0.002 * (1 - half)
            high.append(tin_sheet(f't{s}_{half}', x0, sheet_w + TIN_PITCH, half * TILE / 2 - 0.05, TILE / 2 + 0.1, lift, mat))
    for py in (0.25, 0.75, 1.25, 1.75):
        for k in range(26):
            if k % 2:
                continue
            bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.008, depth=0.006, location=(k * TIN_PITCH, py, TIN_AMP + 0.004))
            ob = bpy.context.active_object
            ob.data.materials.append(screw)
            high.append(ob)
    world = bpy.data.worlds.new('w')
    scene.world = world
    world.light_settings.distance = 0.04
    low = target_plane(TILE, TILE / 2)

    def tin_rm(r, g, b):
        rusty = r > g * 1.6  # rust is orange-brown, zinc is grey
        return (0.9, 0.05) if rusty else (0.45, 0.55)

    bake_set(scene, high, low, os.path.join(GAME, 'public', 'textures'), 'kit_tin', rm=tin_rm)


BRICK_ROWS = 13
BRICKS_PER_ROW = 4
MORTAR = 0.011


def brick_material():
    mat = bpy.data.materials.new('brick')
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    info = nt.nodes.new('ShaderNodeObjectInfo')
    tone = nt.nodes.new('ShaderNodeValToRGB')
    tone.color_ramp.elements[0].color = (0.2, 0.065, 0.035, 1)
    tone.color_ramp.elements[1].color = (0.38, 0.17, 0.09, 1)
    nt.links.new(info.outputs['Random'], tone.inputs['Fac'])
    coord = nt.nodes.new('ShaderNodeTexCoord')
    grit = node(nt, 'ShaderNodeTexNoise', Scale=60.0, Detail=6.0)
    nt.links.new(coord.outputs['Object'], grit.inputs['Vector'])
    shade = node(nt, 'ShaderNodeMapRange', To_Min=0.75, To_Max=1.1)
    nt.links.new(grit.outputs['Fac'], shade.inputs['Value'])
    rgb = nt.nodes.new('ShaderNodeCombineColor')
    for ch in ('Red', 'Green', 'Blue'):
        nt.links.new(shade.outputs['Result'], rgb.inputs[ch])
    mul = nt.nodes.new('ShaderNodeMix')
    mul.data_type = 'RGBA'
    mul.blend_type = 'MULTIPLY'
    mul.inputs['Factor'].default_value = 1.0
    nt.links.new(tone.outputs['Color'], mul.inputs['A'])
    nt.links.new(rgb.outputs['Color'], mul.inputs['B'])
    nt.links.new(mul.outputs['Result'], bsdf.inputs['Base Color'])
    return mat


def brick():
    """Running-bond brick over a 1 m tile: slightly irregular bricks proud of a recessed, sandy mortar bed."""
    scene = reset()
    tile = 1.0
    mat = brick_material()
    mortar = bpy.data.materials.new('mortar')
    mortar.use_nodes = True
    mortar.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.32, 0.29, 0.24, 1)
    high = []
    rh = tile / BRICK_ROWS
    bw = tile / BRICKS_PER_ROW
    for r in range(-1, BRICK_ROWS + 1):
        off = (bw / 2) if r % 2 else 0.0
        for k in range(-1, BRICKS_PER_ROW + 1):
            x0 = k * bw + off + MORTAR / 2 + random.uniform(-0.002, 0.002)
            y0 = r * rh + MORTAR / 2
            ob = box(f'br{r}_{k}', x0, x0 + bw - MORTAR, y0, y0 + rh - MORTAR, 0.0, 0.012 + random.uniform(-0.002, 0.002), 0.003)
            ob.rotation_euler = (random.uniform(-0.01, 0.01), random.uniform(-0.01, 0.01), random.uniform(-0.004, 0.004))
            ob.data.materials.append(mat)
            high.append(ob)
    bpy.ops.mesh.primitive_plane_add(size=tile * 2, location=(tile / 2, tile / 2, 0.002))
    bed = bpy.context.active_object
    bed.data.materials.append(mortar)
    high.append(bed)
    world = bpy.data.worlds.new('w')
    scene.world = world
    world.light_settings.distance = 0.03
    # the bricks were built lying in x/y with depth along z, so the bake target sits in the same plane
    low = target_plane(tile, tile / 2)
    bake_set(scene, high, low, os.path.join(GAME, 'public', 'textures'), 'kit_brick', rm=lambda r, g, b: (0.85, 0.0), size=512, tile=tile)


def chimney_crown():
    """Top of a 0.8 m brick stack: two corbelled courses (brick), a concrete cap and two clay flue pots. Origin at the
    top of the plain stack; Blender axes as the other kit pieces (Z up)."""
    def sq(name, half, z0, z1, bev):
        return box(name, -half, half, -half, half, z0, z1, bev)

    brickwork = join([sq('cb1', 0.44, -0.16, -0.08, 0.006), sq('cb2', 0.48, -0.08, 0.0, 0.006)], 'chimney_crown')
    cap = sq('cap', 0.52, 0.0, 0.07, 0.01)
    pots = []
    for x in (-0.18, 0.18):
        bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.085, depth=0.26, location=(x, 0, 0.07 + 0.13))
        p = bpy.context.active_object
        bevel(p, 0.006, 1)
        pots.append(p)
        bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.1, depth=0.04, location=(x, 0, 0.07 + 0.26))
        pots.append(bpy.context.active_object)
    return brickwork, join([cap, *pots], 'chimney_cap')


def cyl(name, r, z0, z1, x=0.0, y=0.0, verts=12, bev=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=z1 - z0, location=(x, y, (z0 + z1) / 2))
    ob = bpy.context.active_object
    ob.name = name
    if bev > 0:
        bevel(ob, bev, 1)
    return ob


def apply_tf(ob):
    for o in bpy.data.objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def ring(name, r_out, r_in, z0, z1, segs=20):
    """Thick ring (a well wall): one block per segment, each a little uneven so it reads as laid stone."""
    parts = []
    for k in range(segs):
        w = 2 * math.pi * r_out / segs * 0.96
        b = box(f'{name}{k}', -w / 2, w / 2, r_in, r_out, z0, z1 + random.uniform(-0.02, 0.02), 0.015)
        b.rotation_euler = (0, 0, 2 * math.pi * k / segs)
        apply_tf(b)
        parts.append(b)
    return parts


def crate():
    """1.2 m shipping crate (feet at 0): plank body, framed edges, a diagonal brace on each side, iron corners."""
    s = 1.2
    h = s / 2
    fw = 0.11
    wood = [box('cr_body', -h + 0.03, h - 0.03, -h + 0.03, h - 0.03, 0.03, s - 0.03, 0.006)]
    # upright corner posts
    for x in (-1, 1):
        for y in (-1, 1):
            x0, x1 = sorted((x * h, x * (h - fw)))
            y0, y1 = sorted((y * h, y * (h - fw)))
            wood.append(box('cr_v', x0, x1, y0, y1, 0, s, 0.008))
    # top and bottom frame rails on all four sides
    for z in (0.0, s - fw):
        wood += [box('cr_hx0', -h, h, -h, -h + 0.03, z, z + fw, 0.008), box('cr_hx1', -h, h, h - 0.03, h, z, z + fw, 0.008),
                 box('cr_hy0', -h, -h + 0.03, -h, h, z, z + fw, 0.008), box('cr_hy1', h - 0.03, h, -h, h, z, z + fw, 0.008)]
    # a diagonal brace across each side
    diag = math.hypot(s - 2 * fw, s - 2 * fw)
    for k in range(4):
        b = box(f'cr_d{k}', -diag / 2, diag / 2, -h - 0.015, -h + 0.02, -0.045, 0.045, 0.006)
        b.rotation_euler = (0, math.radians(45 if k % 2 else -45), 0)
        b.location = (0, 0, h)
        apply_tf(b)
        b.rotation_euler = (0, 0, k * math.pi / 2)
        apply_tf(b)
        wood.append(b)
    iron = []
    for x in (-1, 1):
        for y in (-1, 1):
            for z in (-0.004, s - 0.13):
                x0, x1 = sorted((x * (h + 0.006), x * (h - 0.13)))
                y0, y1 = sorted((y * (h + 0.006), y * (h - 0.13)))
                iron.append(box('cr_c', x0, x1, y0, y1, z, z + 0.134, 0.004))
    return join(wood, 'crate_wood'), join(iron, 'crate_iron')


def trough():
    """Water trough, 1 x 1 x 1 m (length along x; the game scales it to each trough): thick plank walls with a rim,
    two iron bands, and the water a hand below the rim."""
    t = 0.09
    wood = [
        box('tr_bot', -0.5, 0.5, -0.5, 0.5, 0.0, 0.1, 0.01),
        box('tr_n', -0.5, 0.5, -0.5, -0.5 + t, 0.0, 0.92, 0.01),
        box('tr_s', -0.5, 0.5, 0.5 - t, 0.5, 0.0, 0.92, 0.01),
        box('tr_w', -0.5, -0.5 + t, -0.5, 0.5, 0.0, 0.92, 0.01),
        box('tr_e', 0.5 - t, 0.5, -0.5, 0.5, 0.0, 0.92, 0.01),
        box('tr_rim1', -0.52, 0.52, -0.53, -0.5 + t, 0.92, 1.0, 0.01),
        box('tr_rim2', -0.52, 0.52, 0.5 - t, 0.53, 0.92, 1.0, 0.01),
        box('tr_rim3', -0.53, -0.5 + t, -0.52, 0.52, 0.92, 1.0, 0.01),
        box('tr_rim4', 0.5 - t, 0.53, -0.52, 0.52, 0.92, 1.0, 0.01),
    ]
    iron = []
    for x in (-0.3, 0.3):
        iron.append(box('tr_b', x - 0.03, x + 0.03, -0.515, 0.515, 0.12, 0.2, 0.003))
        iron.append(box('tr_c', x - 0.03, x + 0.03, -0.515, 0.515, 0.7, 0.78, 0.003))
    water = box('tr_water', -0.5 + t, 0.5 - t, -0.5 + t, 0.5 - t, 0.1, 0.82, 0)
    return join(wood, 'trough_wood'), join(iron, 'trough_iron'), join([water], 'trough_water')


LAMP_H = 3.4  # src/map/street.ts


def lamppost():
    """Street lamp post (feet at 0): plinth, chamfered post, an arm out along +x with a knee brace, iron hook at its end."""
    wood = [chamfered_box('lp_plinth', 0.24, 0.24, 0.2, 0.015), chamfered_box('lp_post', 0.14, 0.14, LAMP_H, 0.015)]
    wood.append(box('lp_arm', 0.0, 0.68, -0.045, 0.045, LAMP_H - 0.12, LAMP_H - 0.03, 0.008))
    brace = box('lp_brace', -0.03, 0.03, -0.035, 0.035, -0.22, 0.22, 0.006)
    brace.rotation_euler = (0, math.radians(45), 0)
    brace.location = (0.2, 0, LAMP_H - 0.3)
    apply_tf(brace)
    wood += [brace, chamfered_box('lp_cap', 0.18, 0.18, 0.05, 0.01, LAMP_H)]
    hook = [cyl('lp_hook', 0.012, LAMP_H - 0.3, LAMP_H - 0.12, x=0.55, verts=8), box('lp_eye', 0.52, 0.58, -0.012, 0.012, LAMP_H - 0.34, LAMP_H - 0.3, 0.004)]
    return join(wood, 'lamppost_wood'), join(hook, 'lamppost_iron')


def lantern():
    """Oil lantern centred on its glass (0.3 m tall): iron frame of four rods, base and top plates, a cone cap and a
    carrying ring; the glass is its own mesh so the game can make it glow."""
    frame = [cyl('ln_base', 0.12, -0.17, -0.13, verts=12, bev=0.005), cyl('ln_top', 0.11, 0.13, 0.16, verts=12, bev=0.005)]
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        frame.append(cyl(f'ln_rod{k}', 0.009, -0.13, 0.13, x=0.1 * math.cos(a), y=0.1 * math.sin(a), verts=6))
    bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=0.12, radius2=0.03, depth=0.1, location=(0, 0, 0.21))
    frame.append(bpy.context.active_object)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.05, minor_radius=0.008, location=(0, 0, 0.3), rotation=(math.pi / 2, 0, 0))
    frame.append(bpy.context.active_object)
    glass = cyl('ln_glass', 0.085, -0.13, 0.13, verts=14)
    return join(frame, 'lantern_frame'), join([glass], 'lantern_glass')


def well():
    """Town well on a 2 x 2 m footing (its collider is 1 m tall): a stone wall with a cap course, two posts carrying a
    little gable roof, a crank axle with a rope and a bucket."""
    stone = ring('wl_s', 0.95, 0.72, 0.0, 0.86, 18) + ring('wl_cap', 1.0, 0.7, 0.86, 1.0, 14)
    wood = [box(f'wl_post{x}', x - 0.06, x + 0.06, -0.06, 0.06, 0.6, 2.25, 0.008) for x in (-0.86, 0.86)]
    wood.append(box('wl_beam', -1.0, 1.0, -0.06, 0.06, 2.15, 2.27, 0.008))
    wood.append(box('wl_ridge', -1.2, 1.2, -0.04, 0.04, 2.27, 2.64, 0.006))
    roof = []
    for side in (-1, 1):
        sl = box(f'wl_roof{side}', -1.2, 1.2, 0.0, 0.85, -0.025, 0.025, 0.006)
        # each slope hangs from the ridge, tipped 32 degrees down to its side
        sl.rotation_euler = (math.radians(-32), 0, 0 if side > 0 else math.pi)
        sl.location = (0, 0, 2.62)
        apply_tf(sl)
        roof.append(sl)
    axle = cyl('wl_axle', 0.035, -0.95, 0.95, verts=10)
    axle.rotation_euler = (0, math.pi / 2, 0)
    axle.location = (0, 0, 1.75)
    apply_tf(axle)
    iron = [axle, box('wl_crank', 0.95, 1.0, -0.02, 0.02, 1.55, 1.78, 0.004), box('wl_handle', 0.95, 1.15, -0.02, 0.02, 1.53, 1.57, 0.004),
            cyl('wl_rope', 0.012, 1.15, 1.75, verts=6)]
    bpy.ops.mesh.primitive_torus_add(major_radius=0.14, minor_radius=0.008, location=(0, 0, 1.18))
    iron.append(bpy.context.active_object)
    wood.append(cyl('wl_bucket', 0.14, 0.95, 1.18, verts=14, bev=0.01))
    return join(stone, 'well_stone'), join(wood, 'well_wood'), join(roof, 'well_roof'), join(iron, 'well_iron')


def props():
    return [*crate(), *trough(), *lamppost(), *lantern(), *well()]


def lumber():
    """Fresh-sawn pine for the construction site: clean grain, no laps (1 m tile)."""
    scene = reset()
    mat = wood_material(dark=(0.3, 0.17, 0.07), light=(0.62, 0.42, 0.22), name='lumber')
    plank = box('plank', -0.5, 1.5, -0.5, 1.5, -0.01, 0.0, 0)
    plank.data.materials.append(mat)
    world = bpy.data.worlds.new('w')
    scene.world = world
    world.light_settings.distance = 0.02
    low = target_plane(1.0, 0.5)
    bake_set(scene, [plank], low, os.path.join(GAME, 'public', 'textures'), 'kit_lumber', rm=lambda r, g, b: (0.75, 0.0), size=512, tile=1.0)


def site_pieces():
    """Construction-site timber that boxes can't do: a cross-brace panel (1 x 1 m, scaled to each bay) and a timber
    derrick crane with its rope and hook."""
    brace = []
    for k, ang in enumerate((45, -45)):
        b = box(f'xb{k}', -0.72, 0.72, -0.03 - k * 0.04, 0.01 - k * 0.04, -0.05, 0.05, 0.006)
        b.rotation_euler = (0, math.radians(ang), 0)
        b.location = (0, 0, 0.5)
        apply_tf(b)
        brace.append(b)
    xbrace = join(brace, 'xbrace')
    # derrick: a mast with a foot cross, a boom leaning out to +x, a stay to its tip, a pulley block
    wood = [chamfered_box('dk_mast', 0.22, 0.22, 5.0, 0.012)]
    wood += [box('dk_foot1', -0.9, 0.9, -0.1, 0.1, 0.0, 0.18, 0.01), box('dk_foot2', -0.1, 0.1, -0.9, 0.9, 0.0, 0.18, 0.01)]
    boom = box('dk_boom', -0.08, 0.08, -0.08, 0.08, 0.0, math.hypot(3.4, 3.6), 0.008)
    boom.rotation_euler = (0, math.atan2(3.4, 3.6), 0)
    boom.location = (0.12, 0, 1.2)
    apply_tf(boom)
    wood.append(boom)
    stay = box('dk_stay', -0.05, 0.05, -0.05, 0.05, 0.0, math.hypot(3.4, 0.2))
    stay.rotation_euler = (0, math.radians(90) - math.atan2(0.2, 3.4), 0)
    stay.location = (0.1, 0, 4.85)
    apply_tf(stay)
    wood.append(stay)
    wood.append(box('dk_block', 3.4, 3.75, -0.1, 0.1, 4.55, 4.9, 0.01))
    rope = [cyl('dk_rope', 0.012, 1.6, 4.6, x=3.6, verts=6)]
    bpy.ops.mesh.primitive_torus_add(major_radius=0.09, minor_radius=0.02, location=(3.6, 0, 1.5), rotation=(math.pi / 2, 0, 0))
    rope.append(bpy.context.active_object)
    # a bundle of beams hanging from the hook
    wood += [box(f'dk_load{i}', 2.4, 4.8, -0.25 + i * 0.17, -0.1 + i * 0.17, 1.05, 1.2, 0.006) for i in range(3)]
    rope.append(cyl('dk_sling', 0.01, 1.2, 1.45, x=3.6, verts=6))
    return xbrace, join(wood, 'derrick'), join(rope, 'derrick_rope')


def lathe(name, profile, x=0.0, y=0.0, segs=10):
    """A turned part: `profile` is [(z, radius), ...] from bottom to top, spun round the z axis (capped both ends)."""
    import bmesh
    bm = bmesh.new()
    rings = [[bm.verts.new((x + r * math.cos(2 * math.pi * k / segs), y + r * math.sin(2 * math.pi * k / segs), z)) for k in range(segs)]
             for z, r in profile]
    for a, b in zip(rings, rings[1:]):
        for k in range(segs):
            bm.faces.new((a[k], a[(k + 1) % segs], b[(k + 1) % segs], b[k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def balustrade():
    """One metre of balcony railing (feet at 0, 1 m tall, along +x): a moulded handrail, a bottom rail lifted off the deck,
    and six lathe-turned spindles - a vase and a bead between plain ends. Kept light: the town has ~160 m of it, all
    instanced (6 sides x 10 rings reads as turned at game distance; 8 x 14 cost 3x the triangles)."""
    spindle = [(0.11, 0.022), (0.2, 0.022), (0.25, 0.014), (0.32, 0.026), (0.44, 0.03), (0.57, 0.019), (0.66, 0.013),
               (0.73, 0.02), (0.8, 0.022), (0.89, 0.022)]
    parts = [box('bal_bottom', -0.5, 0.5, -0.045, 0.045, 0.03, 0.11, 0.006)]
    parts.append(box('bal_rail', -0.5, 0.5, -0.05, 0.05, 0.89, 0.95, 0.008))
    parts.append(box('bal_cap', -0.5, 0.5, -0.065, 0.065, 0.95, 1.0, 0.012))
    for k in range(6):
        parts.append(lathe(f'bal_sp{k}', spindle, x=-0.5 + 1 / 12 + k / 6, segs=6))
    return join(parts, 'balustrade')


def mine_pieces():
    """Silver-mine timber for the adits in the mesa (tunnel 3.2 m wide, 3.4 m high; axis along +x):
    a set of ground sills, two battered posts, a cap with lagging boards over it; a 2 m length of narrow-gauge track
    on sleepers; and an ore cart on its wheels, half full."""
    w, h = 3.2, 3.4
    post_h = h - 0.9
    sets = [box('ms_sill', -0.12, 0.12, -w / 2 + 0.15, w / 2 - 0.15, 0.0, 0.14, 0.01)]
    for side in (-1, 1):
        p = box(f'ms_post{side}', -0.11, 0.11, -0.11, 0.11, 0.0, post_h, 0.012)
        p.rotation_euler = (side * math.radians(-6), 0, 0)  # battered: leaning in a little at the top
        p.location = (0, side * (w / 2 - 0.35), 0.05)
        apply_tf(p)
        sets.append(p)
    sets.append(box('ms_cap', -0.13, 0.13, -w / 2 + 0.15, w / 2 - 0.15, post_h, post_h + 0.24, 0.012))
    for k in range(-3, 4):
        sets.append(box(f'ms_lag{k}', -0.6, 0.6, k * 0.4 - 0.17, k * 0.4 + 0.17, post_h + 0.24, post_h + 0.29, 0.006))
    mineset = join(sets, 'mine_set')
    ties = [box(f'rt{k}', k * 0.5 - 0.06 - 0.75, k * 0.5 + 0.06 - 0.75, -0.42, 0.42, 0.0, 0.06, 0.006) for k in range(4)]
    rails = [box(f'rr{s}', -1.0, 1.0, s * 0.3 - 0.022, s * 0.3 + 0.022, 0.06, 0.12, 0.003) for s in (-1, 1)]
    rail_wood = join(ties, 'rail_ties')
    rail_iron = join(rails, 'rail_iron')
    tub = []
    tub.append(box('mc_floor', -0.6, 0.6, -0.38, 0.38, 0.28, 0.33, 0.006))
    for x0, x1, y0, y1 in ((-0.62, 0.62, -0.4, -0.36), (-0.62, 0.62, 0.36, 0.4), (-0.62, -0.58, -0.4, 0.4), (0.58, 0.62, -0.4, 0.4)):
        tub.append(box('mc_side', x0, x1, y0, y1, 0.28, 0.9, 0.006))
    iron = [box(f'mc_band{x}', x - 0.03, x + 0.03, -0.41, 0.41, 0.84, 0.9, 0.003) for x in (-0.62, 0.62)]
    for x in (-0.4, 0.4):
        for s in (-1, 1):
            wh = cyl(f'mc_wheel{x}{s}', 0.16, -0.025, 0.025, verts=14)
            wh.rotation_euler = (math.pi / 2, 0, 0)
            wh.location = (x, s * 0.3, 0.16)
            apply_tf(wh)
            iron.append(wh)
    # silver ore heaped in the tub: a squashed lumpy dome
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.5, location=(0, 0, 0.82))
    ore = bpy.context.active_object
    ore.scale = (1.1, 0.7, 0.32)
    apply_tf(ore)
    for v in ore.data.vertices:
        v.co.z += 0.03 * math.sin(v.co.x * 23 + v.co.y * 17)
    return mineset, rail_wood, rail_iron, join(tub, 'minecart_wood'), join(iron, 'minecart_iron'), join([ore], 'minecart_ore')


if '--siding' in ARGS:
    siding()
if '--tin' in ARGS:
    tin()
if '--brick' in ARGS:
    brick()
if '--post' in ARGS:
    post()
if '--openings' in ARGS:
    openings()
if '--lumber' in ARGS:
    lumber()
