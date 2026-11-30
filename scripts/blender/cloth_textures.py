"""
Bake tileable uniform-fabric and glove-leather textures from procedural Blender shaders (Cycles bake, CPU).

Run headless:
  blender --background --factory-startup --python scripts/blender/cloth_textures.py

Writes public/textures/kit_{fabric,leather}_{diff,nor}.jpg: desert camo printed on ripstop (a square grid of
heavier threads over a fine plain weave, with fibre fuzz), and pebbled leather. Used by src/weapons/ViewArms.tsx.
"""
import os

import bpy

GAME = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(GAME, 'public', 'textures')
SIZE = 512


def plane():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.mesh.primitive_plane_add(size=2)
    p = bpy.context.active_object
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 8
    scene.render.bake.margin = 0
    return p


def node(nt, kind, **props):
    n = nt.nodes.new(kind)
    for k, v in props.items():
        if k.startswith('in_'):
            n.inputs[k[3:].replace('_', ' ')].default_value = v
        else:
            setattr(n, k, v)
    return n


def link(nt, a, out, b, inp):
    nt.links.new(a.outputs[out], b.inputs[inp])


def material(obj, name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    nt = mat.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    return mat, nt


def bake(obj, nt, kind, path):
    img = bpy.data.images.new(os.path.basename(path), SIZE, SIZE, alpha=False, float_buffer=False)
    if kind == 'NORMAL':
        img.colorspace_settings.name = 'Non-Color'
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    nt.nodes.active = tex
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    if kind == 'NORMAL':
        bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT')
    else:
        bpy.ops.object.bake(type='EMIT')
    img.filepath_raw = path
    img.file_format = 'JPEG'  # quality 90 by default
    img.save()
    nt.nodes.remove(tex)
    print('BAKED', path)


def torus(nt, uv_out, scale):
    """Seamless tiling for noise: wrap U and V onto two circles in 4D (x, y, z, w), radius scale / 2pi."""
    sep = node(nt, 'ShaderNodeSeparateXYZ')
    nt.links.new(uv_out, sep.inputs['Vector'])
    r = scale / 6.2832

    def trig(src, op):
        a = node(nt, 'ShaderNodeMath', operation='MULTIPLY')
        a.inputs[1].default_value = 6.2832
        link(nt, sep, src, a, 0)
        t = node(nt, 'ShaderNodeMath', operation=op)
        link(nt, a, 'Value', t, 0)
        m = node(nt, 'ShaderNodeMath', operation='MULTIPLY')
        m.inputs[1].default_value = r
        link(nt, t, 'Value', m, 0)
        return m

    xyz = node(nt, 'ShaderNodeCombineXYZ')
    link(nt, trig('X', 'COSINE'), 'Value', xyz, 'X')
    link(nt, trig('X', 'SINE'), 'Value', xyz, 'Y')
    link(nt, trig('Y', 'COSINE'), 'Value', xyz, 'Z')
    return xyz, trig('Y', 'SINE')


def noise4(nt, uv_out, scale, seed, detail=2.0, rough=0.55, kind='ShaderNodeTexNoise'):
    """Tileable 4D noise (or voronoi) at about `scale` features per tile."""
    xyz, w = torus(nt, uv_out, scale)
    n = node(nt, kind)
    if kind == 'ShaderNodeTexNoise':
        n.noise_dimensions = '4D'
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough
    else:
        n.voronoi_dimensions = '4D'
        n.feature = 'SMOOTH_F1'
    n.inputs['Scale'].default_value = 1.0
    link(nt, xyz, 'Vector', n, 'Vector')
    off = node(nt, 'ShaderNodeMath', operation='ADD')
    off.inputs[1].default_value = seed
    link(nt, w, 'Value', off, 0)
    link(nt, off, 'Value', n, 'W')
    return n


def grid_lines(nt, uv_out, count, width):
    """1 on thin lines every 1/count of the tile in U and V (tiles exactly), else 0."""
    sep = node(nt, 'ShaderNodeSeparateXYZ')
    nt.links.new(uv_out, sep.inputs['Vector'])
    outs = []
    for axis in ('X', 'Y'):
        m = node(nt, 'ShaderNodeMath', operation='MULTIPLY')
        m.inputs[1].default_value = count
        link(nt, sep, axis, m, 0)
        f = node(nt, 'ShaderNodeMath', operation='FRACT')
        link(nt, m, 'Value', f, 0)
        lt = node(nt, 'ShaderNodeMath', operation='LESS_THAN')
        lt.inputs[1].default_value = width
        link(nt, f, 'Value', lt, 0)
        outs.append(lt)
    mx = node(nt, 'ShaderNodeMath', operation='MAXIMUM')
    link(nt, outs[0], 'Value', mx, 0)
    link(nt, outs[1], 'Value', mx, 1)
    return mx


def ripstop_height(nt):
    """Height field: fine plain weave + a heavier ripstop grid + soft fibre noise (about 0..1.3)."""
    uv = node(nt, 'ShaderNodeTexCoord')
    mapping = node(nt, 'ShaderNodeMapping')
    link(nt, uv, 'UV', mapping, 'Vector')
    weave = node(nt, 'ShaderNodeTexBrick', in_Scale=60.0, in_Mortar_Size=0.0, offset=0.5)
    weave.inputs['Color1'].default_value = (1, 1, 1, 1)
    weave.inputs['Color2'].default_value = (0.55, 0.55, 0.55, 1)
    link(nt, mapping, 'Vector', weave, 'Vector')
    # ripstop: a heavier thread every 1/20 of the tile, both ways (tiles exactly)
    grid = grid_lines(nt, mapping.outputs['Vector'], 20, 0.12)
    ridge = node(nt, 'ShaderNodeMath', operation='MULTIPLY')
    ridge.inputs[1].default_value = 0.35
    link(nt, grid, 'Value', ridge, 0)
    fuzz = noise4(nt, mapping.outputs['Vector'], 140.0, 3.0, detail=4.0)
    h = node(nt, 'ShaderNodeMath', operation='MULTIPLY_ADD')
    h.inputs[1].default_value = 0.55
    link(nt, weave, 'Fac', h, 0)
    link(nt, ridge, 'Value', h, 2)
    h2 = node(nt, 'ShaderNodeMath', operation='MULTIPLY_ADD')
    h2.inputs[1].default_value = 0.25
    link(nt, fuzz, 'Fac', h2, 0)
    link(nt, h, 'Value', h2, 2)
    return h2, mapping


def fabric(obj):
    mat, nt = material(obj, 'fabric')
    height, mapping = ripstop_height(nt)

    # camo: blotch layers from noise thresholds (desert / olive / brown) printed on the cloth
    def blot(scale, seed_w, lo):
        n = noise4(nt, mapping.outputs['Vector'], scale, seed_w)
        r = node(nt, 'ShaderNodeMapRange', in_From_Min=lo, in_From_Max=lo + 0.03)
        link(nt, n, 'Fac', r, 'Value')
        return r

    def lin(r, g, b):
        return (r ** 2.2, g ** 2.2, b ** 2.2, 1)  # colours picked in sRGB; the bake works in linear

    base = lin(0.55, 0.52, 0.38)
    cols = [(lin(0.4, 0.4, 0.27), blot(3.0, 1.0, 0.52)), (lin(0.68, 0.62, 0.46), blot(3.5, 7.0, 0.55)), (lin(0.27, 0.25, 0.18), blot(4.0, 13.0, 0.6))]
    prev = None
    for col, fac in cols:
        mix = node(nt, 'ShaderNodeMix', data_type='RGBA')
        mix.inputs['B'].default_value = col
        if prev is None:
            mix.inputs['A'].default_value = base
        else:
            link(nt, prev, 'Result', mix, 'A')
        link(nt, fac, 'Result', mix, 'Factor')
        prev = mix
    # weave shading: threads catch light, gaps darker
    shade = node(nt, 'ShaderNodeMapRange', in_From_Min=0.0, in_From_Max=1.2, in_To_Min=0.86, in_To_Max=1.04)
    link(nt, height, 'Value', shade, 'Value')
    mul = node(nt, 'ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY')
    mul.inputs['Factor'].default_value = 1.0
    link(nt, prev, 'Result', mul, 'A')
    sh_rgb = node(nt, 'ShaderNodeCombineColor')
    for ch in ('Red', 'Green', 'Blue'):
        link(nt, shade, 'Result', sh_rgb, ch)
    link(nt, sh_rgb, 'Color', mul, 'B')
    emit = node(nt, 'ShaderNodeEmission')
    link(nt, mul, 'Result', emit, 'Color')
    out = node(nt, 'ShaderNodeOutputMaterial')
    link(nt, emit, 'Emission', out, 'Surface')
    bake(obj, nt, 'EMIT', os.path.join(OUT, 'kit_fabric_diff.jpg'))
    # normal: a diffuse surface bumped by the same height field
    nt.nodes.remove(emit)
    bump = node(nt, 'ShaderNodeBump', in_Strength=1.0, in_Distance=0.08)
    link(nt, height, 'Value', bump, 'Height')
    bsdf = node(nt, 'ShaderNodeBsdfDiffuse')
    link(nt, bump, 'Normal', bsdf, 'Normal')
    link(nt, bsdf, 'BSDF', out, 'Surface')
    bake(obj, nt, 'NORMAL', os.path.join(OUT, 'kit_fabric_nor.jpg'))


def leather(obj):
    mat, nt = material(obj, 'leather')
    uv = node(nt, 'ShaderNodeTexCoord')
    pebble = noise4(nt, uv.outputs['UV'], 70.0, 5.0, kind='ShaderNodeTexVoronoi')
    creases = noise4(nt, uv.outputs['UV'], 9.0, 11.0, detail=6.0, rough=0.7)
    h = node(nt, 'ShaderNodeMath', operation='MULTIPLY_ADD')
    h.inputs[1].default_value = 0.35
    link(nt, creases, 'Fac', h, 0)
    link(nt, pebble, 'Distance', h, 2)
    shade = node(nt, 'ShaderNodeMapRange', in_From_Min=0.2, in_From_Max=1.1, in_To_Min=0.012, in_To_Max=0.03)
    link(nt, h, 'Value', shade, 'Value')
    rgb = node(nt, 'ShaderNodeCombineColor')
    for ch in ('Red', 'Green', 'Blue'):
        link(nt, shade, 'Result', rgb, ch)
    emit = node(nt, 'ShaderNodeEmission')
    link(nt, rgb, 'Color', emit, 'Color')
    out = node(nt, 'ShaderNodeOutputMaterial')
    link(nt, emit, 'Emission', out, 'Surface')
    bake(obj, nt, 'EMIT', os.path.join(OUT, 'kit_leather_diff.jpg'))
    nt.nodes.remove(emit)
    bump = node(nt, 'ShaderNodeBump', in_Strength=0.5, in_Distance=0.02)
    link(nt, h, 'Value', bump, 'Height')
    bsdf = node(nt, 'ShaderNodeBsdfDiffuse')
    link(nt, bump, 'Normal', bsdf, 'Normal')
    link(nt, bsdf, 'BSDF', out, 'Surface')
    bake(obj, nt, 'NORMAL', os.path.join(OUT, 'kit_leather_nor.jpg'))


p = plane()
fabric(p)
leather(p)
