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


def wood_material():
    """Weathered softwood: grain along the board, per-board tint (Object Info random)."""
    mat = bpy.data.materials.new('siding')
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
    ramp.color_ramp.elements[0].color = (0.13, 0.085, 0.055, 1)  # linear: weathered brown, dark grain
    ramp.color_ramp.elements[1].color = (0.36, 0.26, 0.17, 1)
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


def bake_set(scene, high, low, out, name):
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
    for kind, tag, linear in (('DIFFUSE', 'diff', False), ('NORMAL', 'nor', True), ('AO', 'ao', True)):
        img = bpy.data.images.new(f'{name}_{tag}', SIZE, SIZE)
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
    # ARM pack like Poly Haven's: R ambient occlusion, G roughness, B metalness (0)
    ao = list(results['ao'].pixels)
    dif = list(results['diff'].pixels)
    arm = bpy.data.images.new(f'{name}_arm', SIZE, SIZE)
    arm.colorspace_settings.name = 'Non-Color'
    px = [0.0] * len(ao)
    for i in range(0, len(ao), 4):
        lum = 0.3 * dif[i] + 0.59 * dif[i + 1] + 0.11 * dif[i + 2]
        px[i] = ao[i]
        px[i + 1] = min(1.0, 0.95 - lum * 0.25)  # darker, more weathered wood is rougher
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


def openings():
    reset()
    pieces = [window_casing(), window_sash(), door_casing(), *shutter(), cornice(), cornice_bracket()]
    for o in bpy.data.objects:
        o.select_set(o in pieces)
    path = os.path.join(GAME, 'public', 'models', 'kit', 'openings.glb')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_materials='NONE', export_yup=True)
    print('EXPORTED', path, os.path.getsize(path), [p.name for p in pieces])
    if PREVIEW:
        # lay them out on a wall for a look
        scene = bpy.context.scene
        wall = box('wall', -3, 3.5, 0, 0.3, -1.2, 3.2, 0)
        offs = {'win_casing': (-2, 0, 0), 'win_sash': (-2, 0, 0), 'door_casing': (0.6, 0, -1.0), 'shutter': (-3.0, 0, 0.5),
                'shutter_iron': (-3.0, 0, 0.5), 'cornice': (1.5, 0, 2.6), 'cornice_bracket': (1.3, 0, 2.6)}
        for p in pieces:
            p.location = offs[p.name]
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


if '--siding' in ARGS:
    siding()
if '--post' in ARGS:
    post()
if '--openings' in ARGS:
    openings()
