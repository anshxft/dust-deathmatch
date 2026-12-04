"""
Bake tileable uniform-fabric and glove-leather textures from procedural Blender shaders (Cycles bake, CPU).

Run headless:
  blender --background --factory-startup --python scripts/blender/cloth_textures.py

Writes public/textures/kit_{fabric,leather}_{diff,nor}.jpg: faded indigo denim (diagonal twill, slubby yarn,
sun-bleached patches) for the work-shirt sleeve, and tan pebbled cowhide for roper gloves. Used by
src/weapons/ViewArms.tsx.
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


def twill_height(nt):
    """Height field for denim: diagonal twill ribs (tile exactly: whole cycles along u + v), slubby yarn, fibre fuzz."""
    uv = node(nt, 'ShaderNodeTexCoord')
    mapping = node(nt, 'ShaderNodeMapping')
    link(nt, uv, 'UV', mapping, 'Vector')
    sep = node(nt, 'ShaderNodeSeparateXYZ')
    link(nt, mapping, 'Vector', sep, 'Vector')
    diag = node(nt, 'ShaderNodeMath', operation='ADD')
    link(nt, sep, 'X', diag, 0)
    link(nt, sep, 'Y', diag, 1)
    ang = node(nt, 'ShaderNodeMath', operation='MULTIPLY')
    ang.inputs[1].default_value = 6.2832 * 90  # 90 ribs per tile
    link(nt, diag, 'Value', ang, 0)
    rib = node(nt, 'ShaderNodeMath', operation='SINE')
    link(nt, ang, 'Value', rib, 0)
    rib01 = node(nt, 'ShaderNodeMapRange', in_From_Min=-1.0, in_From_Max=1.0)
    link(nt, rib, 'Value', rib01, 'Value')
    slub = noise4(nt, mapping.outputs['Vector'], 40.0, 5.0, detail=3.0)
    fuzz = noise4(nt, mapping.outputs['Vector'], 160.0, 9.0, detail=4.0)
    h = node(nt, 'ShaderNodeMath', operation='MULTIPLY_ADD')
    h.inputs[1].default_value = 0.4
    link(nt, slub, 'Fac', h, 0)
    link(nt, rib01, 'Result', h, 2)
    h2 = node(nt, 'ShaderNodeMath', operation='MULTIPLY_ADD')
    h2.inputs[1].default_value = 0.25
    link(nt, fuzz, 'Fac', h2, 0)
    link(nt, h, 'Value', h2, 2)
    return h2, mapping


def fabric(obj):
    """Faded indigo denim work shirt: dark dyed warp, pale weft on the ribs, sun-bleached patches."""
    mat, nt = material(obj, 'fabric')
    height, mapping = twill_height(nt)

    def lin(r, g, b):
        return (r ** 2.2, g ** 2.2, b ** 2.2, 1)  # colours picked in sRGB; the bake works in linear

    # the ribs show the pale weft, the grooves the indigo warp
    ribs = node(nt, 'ShaderNodeMapRange', in_From_Min=0.3, in_From_Max=1.4)
    link(nt, height, 'Value', ribs, 'Value')
    weave = node(nt, 'ShaderNodeMix', data_type='RGBA')
    weave.inputs['A'].default_value = lin(0.2, 0.27, 0.4)
    weave.inputs['B'].default_value = lin(0.46, 0.53, 0.63)
    link(nt, ribs, 'Result', weave, 'Factor')
    # sun and wash fade: big soft patches where the indigo has gone pale and dusty
    fade_n = noise4(nt, mapping.outputs['Vector'], 3.0, 21.0, detail=2.0)
    fade = node(nt, 'ShaderNodeMapRange', in_From_Min=0.45, in_From_Max=0.7, in_To_Min=0.0, in_To_Max=0.45)
    link(nt, fade_n, 'Fac', fade, 'Value')
    prev = node(nt, 'ShaderNodeMix', data_type='RGBA')
    link(nt, weave, 'Result', prev, 'A')
    prev.inputs['B'].default_value = lin(0.62, 0.62, 0.6)
    link(nt, fade, 'Result', prev, 'Factor')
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
    # roper-glove cowhide: tan on the pebble tops, darker worn brown down in the creases
    shade = node(nt, 'ShaderNodeMapRange', in_From_Min=0.2, in_From_Max=1.1)
    link(nt, h, 'Value', shade, 'Value')
    rgb = node(nt, 'ShaderNodeMix', data_type='RGBA')
    rgb.inputs['A'].default_value = (0.3 ** 2.2, 0.17 ** 2.2, 0.09 ** 2.2, 1)
    rgb.inputs['B'].default_value = (0.62 ** 2.2, 0.42 ** 2.2, 0.25 ** 2.2, 1)
    link(nt, shade, 'Result', rgb, 'Factor')
    emit = node(nt, 'ShaderNodeEmission')
    link(nt, rgb, 'Result', emit, 'Color')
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
