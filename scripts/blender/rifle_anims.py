"""
Author the bots' rifle upper-body clips in Blender (the CC0 animation library only holds a pistol).

Run headless:
  blender --background --factory-startup --python scripts/blender/rifle_anims.py -- [--preview DIR] [--export]

For each pose the torso is bladed and leaned into the gun, the head drops onto the stock, the rifle is placed in the
right shoulder along the aim, and IK brings the right hand to the grip and the left to the handguard. The result is
baked to plain bone rotations (upper body only) and exported as public/models/bot_rifle.glb. The game layers these
over the legs and still fine-tunes the hands at runtime (src/bots/rifleHold.ts).
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

GAME = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
PREVIEW = ARGS[ARGS.index('--preview') + 1] if '--preview' in ARGS else None
EXPORT = '--export' in ARGS

UP = Vector((0, 0, 1))
FWD = Vector((0, -1, 0))  # the character faces -Y in Blender
RIGHT = Vector((-1, 0, 0))  # its right hand side
GUN_LEN = 0.74
# gun space (butt at origin, +X barrel, +Y up) -> where the hands go; mirrors LAYOUT.rifle in rifleHold.ts
GRIP = Vector((0.24, -0.06, 0))
GUARD = Vector((0.46, -0.02, 0))
MAG = Vector((0.34, -0.16, 0))
UPPER_BONES = ['spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head', 'clavicle_l', 'clavicle_r', 'upperarm_l', 'upperarm_r',
               'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r']
FINGERS = ['index', 'middle', 'ring', 'pinky']

# name: (gun pitch rad, torso lean rad, cheek on the stock)
POSES = {
    'rifleAim': (0.0, 0.10, True),
    'rifleAimUp': (0.6, 0.0, True),
    'rifleAimDown': (-0.6, 0.22, True),
    'rifleLow': (-0.55, 0.04, False),  # low ready on the move: head up, watching
}


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(GAME, 'public', 'models', 'cowboy.glb'))
    arm = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
    arm.animation_data_clear()
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    return arm


def add_empty(name):
    e = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(e)
    return e


def rot_world(arm, bone, axis, angle):
    """Rotate a pose bone about a world axis through its head, on top of its current pose."""
    pb = arm.pose.bones[bone]
    bpy.context.view_layer.update()
    m = arm.matrix_world @ pb.matrix
    head = m.translation.copy()
    new = Matrix.Translation(head) @ Matrix.Rotation(angle, 4, axis) @ Matrix.Translation(-head) @ m
    pb.matrix = arm.matrix_world.inverted() @ new
    bpy.context.view_layer.update()


def reset(arm):
    if arm.animation_data:
        arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
        for c in list(pb.constraints):
            pb.constraints.remove(c)
    bpy.context.view_layer.update()


def bone_head(arm, name):
    bpy.context.view_layer.update()
    return arm.matrix_world @ arm.pose.bones[name].head


def pose_body(arm, lean, pitch, weld):
    # blade the torso: right shoulder back behind the stock, a little forward lean into the recoil
    for b, share in (('spine_01', 0.3), ('spine_02', 0.35), ('spine_03', 0.35)):
        rot_world(arm, b, UP, -0.32 * share)
        rot_world(arm, b, RIGHT, -lean * share)  # + about RIGHT tips backward, so lean forward is negative
    # the chest follows part of the gun's pitch
    rot_world(arm, 'spine_03', RIGHT, pitch * 0.35)
    # head down and over onto the stock (cheek weld), eyes back along the barrel
    rot_world(arm, 'neck_01', UP, 0.22)
    if weld:
        rot_world(arm, 'Head', RIGHT, -0.2 + pitch * 0.4)
        rot_world(arm, 'Head', FWD, 0.15)
    # arms out of the T-pose before IK so they solve to a natural elbow
    rot_world(arm, 'upperarm_r', FWD, -1.1)
    rot_world(arm, 'upperarm_l', FWD, 1.1)


def place_gun(arm, gun, pitch):
    d = (FWD * math.cos(pitch) + UP * math.sin(pitch)).normalized()
    side = FWD.cross(UP).normalized()
    gun_up = side.cross(d).normalized()
    butt = bone_head(arm, 'upperarm_r') - side * 0.05 + FWD * 0.06 - UP * 0.03
    m = Matrix((d, gun_up, side)).transposed().to_4x4()
    m.translation = butt
    gun.matrix_world = m
    bpy.context.view_layer.update()
    return d, gun_up, side


def ik(arm, side_tag, target, pole, aim):
    c = arm.pose.bones[f'lowerarm_{side_tag}'].constraints.new('IK')
    c.target = target
    c.pole_target = pole
    c.pole_angle = 0 if side_tag == 'l' else math.pi
    c.chain_count = 2
    t = arm.pose.bones[f'hand_{side_tag}'].constraints.new('DAMPED_TRACK')
    t.target = aim


def curl_fingers(arm, side_tag, amount):
    for f in FINGERS:
        for k in (1, 2, 3):
            n = f'{f}_0{k}_{side_tag}'
            if n in arm.pose.bones:
                arm.pose.bones[n].rotation_quaternion = Matrix.Rotation(amount, 4, 'X').to_quaternion()


def build_pose(arm, gun, rig, pitch, lean, weld, mag_drop=None):
    reset(arm)
    pose_body(arm, lean, pitch, weld)
    d, gun_up, side = place_gun(arm, gun, pitch)
    to_world = gun.matrix_world
    # wrists: right just behind the pistol grip, left under the handguard on the near (left) side
    grip = to_world @ GRIP - d * 0.06 + gun_up * 0.02 + side * 0.03
    support = to_world @ GUARD - gun_up * 0.045 - side * 0.05
    if mag_drop is not None:
        support = to_world @ MAG - UP * (0.25 * mag_drop) - side * 0.05
    rig['tr'].location = grip
    rig['tl'].location = support
    rig['pr'].location = bone_head(arm, 'upperarm_r') - UP * 0.4 + side * 0.35
    rig['pl'].location = bone_head(arm, 'upperarm_l') - UP * 0.5 - side * 0.3
    # fingers: right wraps round the grip toward the left, left cups the handguard from below
    rig['fr'].location = grip + (d * 0.35 - side * 0.8 - gun_up * 0.35).normalized() * 0.1
    rig['fl'].location = support + (d * 0.45 + side * 0.6 + gun_up * 0.55).normalized() * 0.1
    ik(arm, 'r', rig['tr'], rig['pr'], rig['fr'])
    ik(arm, 'l', rig['tl'], rig['pl'], rig['fl'])
    curl_fingers(arm, 'r', 0.9)
    curl_fingers(arm, 'l', 0.6)
    bpy.context.view_layer.update()



def bake(arm, name, frames):
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode='POSE')
    bpy.ops.pose.select_all(action='DESELECT')
    for b in UPPER_BONES + [f'{f}_0{k}_{s}' for f in FINGERS for k in (1, 2, 3) for s in 'lr']:
        if b in arm.pose.bones:
            pb = arm.pose.bones[b]
            if hasattr(pb, 'select'):
                pb.select = True  # Blender 5: selection lives on the pose bone
            else:
                arm.data.bones[b].select = True
    bpy.ops.nla.bake(frame_start=frames[0], frame_end=frames[1], only_selected=True, visual_keying=True,
                     clear_constraints=False, use_current_action=False, bake_types={'POSE'})
    act = arm.animation_data.action
    act.name = name
    act.use_fake_user = True
    bpy.ops.object.mode_set(mode='OBJECT')
    return act


def render(path, cam_pos, target):
    scene = bpy.context.scene
    cam = scene.camera
    if not cam:
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
        scene.collection.objects.link(cam)
        scene.camera = cam
    cam.location = cam_pos
    cam.rotation_euler = (Vector(target) - Vector(cam_pos)).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = 40
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.display.shading.light = 'STUDIO'
    scene.display.shading.color_type = 'MATERIAL'
    scene.render.resolution_x = 560
    scene.render.resolution_y = 560
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def main():
    arm = setup()
    gun = add_empty('Gun')
    if PREVIEW:
        bpy.ops.import_scene.gltf(filepath=os.path.join(GAME, 'public', 'models', 'rifle.glb'))
        parts = [o for o in bpy.context.selected_objects if o.type == 'MESH']
        lo = min((o.matrix_world @ Vector(v)).x for o in parts for v in o.bound_box)
        hi = max((o.matrix_world @ Vector(v)).x for o in parts for v in o.bound_box)
        s = GUN_LEN / (hi - lo)
        holder = add_empty('GunModel')
        for o in bpy.context.selected_objects:
            if o.parent is None:
                o.parent = holder
        holder.scale = (s, s, s)
        zc = sum((o.matrix_world @ Vector(v)).z for o in parts for v in o.bound_box) / (8 * len(parts))
        holder.location = (-lo * s, 0, 0)
        for o in parts:
            o.location.z -= zc  # centre the height on the barrel axis, as makeBotGun does in the game
        holder.rotation_euler = (-math.pi / 2, 0, 0)  # the model's up is Blender +Z; gun space (like three.js) has +Y up
        holder.parent = gun
    rig = {k: add_empty(k) for k in ('tr', 'tl', 'pr', 'pl', 'fr', 'fl')}
    made = []
    for name, (pitch, lean, weld) in POSES.items():
        build_pose(arm, gun, rig, pitch, lean, weld)
        if PREVIEW:
            render(os.path.join(PREVIEW, f'{name}_side.png'), (2.6, -1.2, 1.4), (0, -0.3, 1.25))
            render(os.path.join(PREVIEW, f'{name}_front.png'), (-1.6, -2.4, 1.6), (0, -0.3, 1.3))
        made.append(bake(arm, name, (1, 2)))
    print('BAKED', [a.name for a in made])
    if EXPORT:
        export(arm, made)


def export(arm, actions):
    """Armature + the baked clips only (no mesh, skin or textures): the bones share names with cowboy.glb."""
    reset(arm)
    for o in list(bpy.context.scene.objects):
        if o != arm:
            bpy.data.objects.remove(o, do_unlink=True)
    for a in bpy.data.actions:
        if a not in actions:
            bpy.data.actions.remove(a)
    bpy.ops.object.select_all(action='DESELECT')
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    out = os.path.join(GAME, 'public', 'models', 'bot_rifle.glb')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_animations=True,
                              export_animation_mode='ACTIONS', export_force_sampling=False, export_skins=False,
                              export_morph=False, export_materials='NONE')
    print('EXPORTED', out, os.path.getsize(out))


main()
