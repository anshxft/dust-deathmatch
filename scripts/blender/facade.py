"""
Snow-map buildings from Poly Haven "Modular Urban Apartments Facade" (CC0).
  blender -b --factory-startup -P scripts/blender/facade.py -- <pack.gltf>
Writes public/models/kit/facade.glb (trim pieces F_* for the playable buildings, whole apartment blocks apt_* for
the decorative ring) and public/textures/facade_wall_{diff,nor,arm}.jpg.
Pieces keep the kit convention: origin on the wall face, front toward Blender -Y (three +z), bottom at 0.
"""
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

SRC = sys.argv[sys.argv.index('--') + 1]
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
TEX = os.path.join(os.path.dirname(SRC), 'textures', 'modular_urban_apartments_facade_%s_1k.jpg')

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
SOURCE = {o.name: o for o in bpy.data.objects if o.type == 'MESH'}


def image(name, size):
    img = bpy.data.images.load(TEX % name)
    img.scale(size, size)
    img.pack()
    return img


def material(name, tex=None, color=(1, 1, 1, 1), rough=0.85):
    m = bpy.data.materials.new('facade_' + name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Base Color'].default_value = color
    if tex:
        node = m.node_tree.nodes.new('ShaderNodeTexImage')
        node.image = tex
        m.node_tree.links.new(node.outputs['Color'], bsdf.inputs['Base Color'])
    return m


MATS = {
    'plaster': material('wall', image('plaster_diff', 512)),
    'trim_01': material('trim', image('trim_01_diff', 512)),
    'trim_02': material('crown', image('trim_02_diff', 512)),
    'objects': material('frames', image('objects_diff', 512)),
    'glass': material('glass', color=(0.025, 0.035, 0.05, 1), rough=0.15),
    'snow': material('snow', color=(0.86, 0.9, 0.95, 1), rough=0.9),
}


def key_of(mat):
    return next(k for k in MATS if mat.name.split('.')[0].endswith(k))


def piece(name, tris, glass=True):
    """A copy of a pack piece: re-origined, thinned to about `tris` triangles, with the small materials."""
    src = SOURCE[name]
    me = src.data.copy()
    me.transform(src.matrix_world)
    o = bpy.data.objects.new('tmp_' + name, me)
    bpy.context.collection.objects.link(o)
    keys = [key_of(m) for m in me.materials]
    if not glass and 'glass' in keys:
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if keys[f.material_index] == 'glass'], context='FACES')
        bm.to_mesh(me)
        bm.free()
    for i, k in enumerate(keys):
        me.materials[i] = MATS[k]
    count = sum(len(p.vertices) - 2 for p in me.polygons)
    if count > tris:
        mod = o.modifiers.new('d', 'DECIMATE')
        mod.ratio = tris / count
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier='d')
    xs = [v.co.x for v in o.data.vertices]
    zs = [v.co.z for v in o.data.vertices]
    # the pack lays pieces out on a grid whose wall planes sit at whole metres of y
    wall_y = round(src.matrix_world.translation.y)
    o.data.transform(Matrix.Translation((-(min(xs) + max(xs)) / 2, -wall_y, -min(zs))))
    o.data.update()
    ys = [v.co.y for v in o.data.vertices]
    print('PIECE %s y %.2f..%.2f w %.2f h %.2f' % (name, min(ys), max(ys), max(xs) - min(xs), max(zs) - min(zs)))
    return o


def place(template, x, y, z, yaw=0.0, sx=1.0, sz=1.0):
    o = template.copy()
    o.data = template.data.copy()
    bpy.context.collection.objects.link(o)
    o.data.transform(Matrix.Translation((x, y, z)) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Diagonal((sx, 1, sz, 1)))
    return o


def quad(corners, uvs, mat):
    me = bpy.data.meshes.new('q')
    me.from_pydata(corners, [], [list(range(len(corners)))])
    layer = me.uv_layers.new(name='UVMap')
    for loop, uv in zip(layer.data, uvs):
        loop.uv = uv
    me.materials.append(MATS[mat])
    o = bpy.data.objects.new('q', me)
    bpy.context.collection.objects.link(o)
    return o


def join(objects, name):
    # one UV layer name everywhere, or joining splits them and half the faces lose their UVs
    for o in objects:
        if o.data.uv_layers:
            o.data.uv_layers[0].name = 'UVMap'
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    objects[0].name = name
    objects[0].data.name = name
    return objects[0]


window = piece('window_centered_large_02', 240, glass=False)
glazed = piece('window_centered_large_02', 130)
door = piece('door_centered_small_01', 420)
crown = piece('crown_standard_standard_01', 72)
cornice = piece('cornice_standard_standard_01', 40)
base = piece('base_standard_01', 20)

FLOOR_H = 3.0


def apartment(name, wide, deep, floors):
    """A decorative block: flat textured walls, pack windows, a door, bands between floors, crown and snow roof."""
    parts = []
    top = floors * FLOOR_H
    # (yaw, half the distance to the face, face width): front, right, back, left
    sides = [(0.0, deep / 2, wide), (1.5707963, wide / 2, deep), (3.1415927, deep / 2, wide), (-1.5707963, wide / 2, deep)]
    for index, (yaw, out, width) in enumerate(sides):
        turn = Matrix.Rotation(yaw, 4, 'Z')

        def at(x, y, z):
            return turn @ Vector((x, y - out, z))

        corners = [at(-width / 2, 0, 0), at(width / 2, 0, 0), at(width / 2, 0, top), at(-width / 2, 0, top)]
        parts.append(quad(corners, [(0, 0), (width / 3, 0), (width / 3, top / 3), (0, top / 3)], 'plaster'))
        bays = int(round(width / 3))
        for bay in range(bays):
            x = -width / 2 + 1.5 + bay * 3
            doorway = index == 0 and bay == bays // 2
            for floor in range(floors):
                if index == 2:
                    break  # the back faces away from town
                if doorway and floor == 0:
                    p = at(x, -0.2, 0)
                    parts.append(place(door, p.x, p.y, p.z, yaw))
                    continue
                p = at(x, -0.19, floor * FLOOR_H + 0.7)
                parts.append(place(glazed, p.x, p.y, p.z, yaw, 0.78, 0.92))
            p = at(x, 0, top - 0.25)
            parts.append(place(crown, p.x, p.y, p.z, yaw, 1.08 if bay in (0, bays - 1) else 1.0))
            for floor in range(1, floors):
                p = at(x, 0, floor * FLOOR_H - 0.1)
                parts.append(place(cornice, p.x, p.y, p.z, yaw))
            if not doorway:
                p = at(x, 0, 0)
                parts.append(place(base, p.x, p.y, p.z, yaw))
    w, d, z = wide / 2 + 0.15, deep / 2 + 0.15, top + 0.4
    roof = [(-w, -d, z), (w, -d, z), (w, d, z), (-w, d, z)]
    parts.append(quad(roof, [(0, 0), (1, 0), (1, 1), (0, 1)], 'snow'))
    return join(parts, name)


blocks = [apartment('apt_a', 9, 9, 2), apartment('apt_b', 12, 9, 3), apartment('apt_c', 9, 6, 3)]

keep = []
for obj, name in [(window, 'F_Window'), (crown, 'F_Crown'), (cornice, 'F_Cornice'), (base, 'F_Base')]:
    obj.name = name
    obj.data.name = name
    keep.append(obj)
keep += blocks
for o in list(bpy.data.objects):
    if o not in keep:
        bpy.data.objects.remove(o, do_unlink=True)

for o in keep:
    print('OUT %s tris %d' % (o.name, sum(len(p.vertices) - 2 for p in o.data.polygons)))

bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT, 'public', 'models', 'kit', 'facade.glb'), export_format='GLB',
                          export_image_format='JPEG', export_jpeg_quality=82, export_yup=True)

for src_name, out_name in [('plaster_diff', 'diff'), ('plaster_nor_gl', 'nor'), ('plaster_arm', 'arm')]:
    img = bpy.data.images.load(TEX % src_name, check_existing=False)
    img.scale(512, 512)
    img.filepath_raw = os.path.join(ROOT, 'public', 'textures', 'facade_wall_%s.jpg' % out_name)
    img.file_format = 'JPEG'
    img.save()
