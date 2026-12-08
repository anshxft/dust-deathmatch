"""Bot soldier: the CC0 Grab3D "Soldier" mesh re-bound onto the game's Quaternius skeleton, so every clip keeps working.

  blender -b --python scripts/blender/soldier.py -- soldier-rigged.glb

Source (not committed, 13 MB): https://grab3d.com/dl/soldier-rigged/soldier-rigged.glb
Output: public/models/soldier.glb
"""
import os
import sys

import bpy
from mathutils import Matrix, Vector, kdtree

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SOURCE = os.path.abspath(sys.argv[sys.argv.index('--') + 1])
TRIS = 16000
TEX = {'basecolor': 1024, 'normal': 1024, 'roughness': 512}

NAMES = {
    'Hips': 'pelvis', 'Spine02': 'spine_01', 'Spine01': 'spine_02', 'Spine': 'spine_03', 'neck': 'neck_01',
    'Head': 'Head', 'head_end': 'Head', 'headfront': 'Head',
}
for side, s in (('Left', 'l'), ('Right', 'r')):
    for a, b in (('Shoulder', 'clavicle'), ('Arm', 'upperarm'), ('ForeArm', 'lowerarm'), ('Hand', 'hand'),
                 ('UpLeg', 'thigh'), ('Leg', 'calf'), ('Foot', 'foot'), ('ToeBase', 'ball')):
        NAMES[side + a] = f'{b}_{s}'

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'public', 'models', 'cowboy.glb'))
rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
body = bpy.data.objects['SuperHero_Male']
clips = set(bpy.data.actions)
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=SOURCE)
new = [o for o in bpy.data.objects if o not in before]
src_rig = next(o for o in new if o.type == 'ARMATURE')
mesh = next(o for o in new if o.type == 'MESH' and o.vertex_groups)

# bind-pose mesh in world space, without the source rig
bind = mesh.matrix_world.copy()
for m in list(mesh.modifiers):
    mesh.modifiers.remove(m)
src = {b.name: src_rig.matrix_world @ b.head_local for b in src_rig.data.bones}
mesh.parent = None
mesh.matrix_world = Matrix.Identity(4)
mesh.data.transform(bind)

# thin it out: nine of these on an integrated GPU
bpy.context.view_layer.objects.active = mesh
mesh.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.remove_doubles(threshold=0.0002)
bpy.ops.object.mode_set(mode='OBJECT')
dec = mesh.modifiers.new('dec', 'DECIMATE')
dec.ratio = TRIS / sum(len(p.vertices) - 2 for p in mesh.data.polygons)
bpy.ops.object.modifier_apply(modifier=dec.name)
print('bind size', tuple(round(max(v.co[i] for v in mesh.data.vertices) - min(v.co[i] for v in mesh.data.vertices), 2) for i in range(3)))

tgt = {b.name: rig.matrix_world @ b.head_local for b in rig.data.bones}


def move(sj, tj, sdir=None, tdir=None, stretch=1.0, along=1.0):
    """Source joint sj lands on target joint tj; optionally swing sdir onto tdir and stretch along it."""
    m = Matrix.Translation(tj)
    if sdir is not None:
        a, b = sdir.normalized(), tdir.normalized()
        m = m @ a.rotation_difference(b).to_matrix().to_4x4()
        m = m @ Matrix.Scale(along, 4, a)
    return m @ Matrix.Scale(stretch, 4) @ Matrix.Translation(-sj)


verts = mesh.data.vertices
groups = [g.name for g in mesh.vertex_groups]


def hand_length(side):
    wrist = src[f'{side}Hand']
    axis = (wrist - src[f'{side}ForeArm']).normalized()
    gi = groups.index(f'{side}Hand')
    return max((v.co - wrist).dot(axis) for v in verts if any(g.group == gi and g.weight > 0.5 for g in v.groups))


xf = {}
# torso and head only shift: the two skeletons curve their spines differently, turning them would bend the vest
for s in ('Hips', 'Spine02', 'Spine01', 'Spine', 'neck', 'Head'):
    xf[s] = move(src[s], tgt[NAMES[s]])
xf['head_end'] = xf['headfront'] = xf['Head']
for side, s in (('Left', 'l'), ('Right', 'r')):
    xf[f'{side}Shoulder'] = move(src[f'{side}Arm'], tgt[f'upperarm_{s}'])
    for a, b, ta, tb in (('Arm', 'ForeArm', 'upperarm', 'lowerarm'), ('ForeArm', 'Hand', 'lowerarm', 'hand'),
                         ('UpLeg', 'Leg', 'thigh', 'calf'), ('Leg', 'Foot', 'calf', 'foot')):
        sd = src[side + b] - src[side + a]
        td = tgt[f'{tb}_{s}'] - tgt[f'{ta}_{s}']
        xf[side + a] = move(src[side + a], tgt[f'{ta}_{s}'], sd, td, along=td.length / sd.length)
    # the hand swings with the forearm, sized to the skeleton's fingers
    reach = (tgt[f'middle_04_leaf_{s}'] - tgt[f'hand_{s}']).length
    xf[f'{side}Hand'] = move(src[f'{side}Hand'], tgt[f'hand_{s}'], src[f'{side}Hand'] - src[f'{side}ForeArm'],
                             tgt[f'hand_{s}'] - tgt[f'lowerarm_{s}'], stretch=reach / hand_length(side))
    xf[f'{side}Foot'] = move(src[f'{side}Foot'], tgt[f'foot_{s}'])
    xf[f'{side}ToeBase'] = xf[f'{side}Foot']

weights = []
for v in verts:
    w = {groups[g.group]: g.weight for g in v.groups if g.weight > 0 and groups[g.group] in xf}
    total = sum(w.values()) or 1.0
    w = {k: x / total for k, x in w.items()} or {'Hips': 1.0}
    co = Vector((0, 0, 0))
    for k, x in w.items():
        co += (xf[k] @ v.co) * x
    v.co = co
    out = {}
    for k, x in w.items():
        out[NAMES[k]] = out.get(NAMES[k], 0) + x
    weights.append(out)

# fingers: the source rig has none, so hand weight is split the way the old body splits it at the nearest spot
body_groups = [g.name for g in body.vertex_groups]
for s in 'lr':
    fingers = {f'hand_{s}'} | {n for n in body_groups if n.endswith(f'_{s}') and n.split('_')[0] in ('thumb', 'index', 'middle', 'ring', 'pinky')}
    donors = []
    for v in body.data.vertices:
        d = {body_groups[g.group]: g.weight for g in v.groups if body_groups[g.group] in fingers and g.weight > 0.01}
        if d:
            donors.append((body.matrix_world @ v.co, d))
    tree = kdtree.KDTree(len(donors))
    for i, (co, _) in enumerate(donors):
        tree.insert(co, i)
    tree.balance()
    for v, w in zip(verts, weights):
        held = w.pop(f'hand_{s}', 0)
        if not held:
            continue
        d = donors[tree.find(v.co)[1]][1]
        total = sum(d.values())
        for k, x in d.items():
            w[k] = w.get(k, 0) + held * x / total

mesh.vertex_groups.clear()
made = {}
for i, w in enumerate(weights):
    for name, x in sorted(w.items(), key=lambda kv: -kv[1])[:4]:
        if name not in made:
            made[name] = mesh.vertex_groups.new(name=name)
        made[name].add([i], x, 'REPLACE')

mesh.name = 'Soldier'
mesh.data.materials[0].name = 'Soldier'
for img in bpy.data.images:
    for key, size in TEX.items():
        if key in img.name and img.size[0] > size:
            img.scale(size, size)
            img.pack()
if mesh.data.has_custom_normals:
    bpy.ops.mesh.customdata_custom_splitnormals_clear()
bpy.ops.object.shade_smooth()

for o in list(bpy.data.objects):
    if o not in (rig, mesh):
        bpy.data.objects.remove(o, do_unlink=True)
for a in list(bpy.data.actions):
    if a not in clips:
        bpy.data.actions.remove(a)
mesh.parent = rig
mesh.modifiers.new('rig', 'ARMATURE').object = rig

out = os.path.join(ROOT, 'public', 'models', 'soldier.glb')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=85)
print('wrote', out, os.path.getsize(out), 'tris', sum(len(p.vertices) - 2 for p in mesh.data.polygons))
