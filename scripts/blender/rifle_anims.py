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
IDLE = '--idle' in ARGS  # author the looping idle + extras clips instead (-> bot_idle.glb)

UP = Vector((0, 0, 1))
FWD = Vector((0, -1, 0))  # the character faces -Y in Blender
RIGHT = Vector((-1, 0, 0))  # its right hand side
GUN_LEN = 0.888  # real length of the rifle in the game (0.74 x 1.2: the pack's guns read small on a 2 m soldier)
THICK = 1.25  # extra thickness the game gives every gun
# gun space (butt at origin, +X barrel, +Y up) -> where the hands go; mirrors LAYOUT.rifle in rifleHold.ts
GRIP = Vector((0.3885, 0.0533, 0))  # the rifle model's pt_grip (right palm), in the game's gun space
GUARD = Vector((0.46, -0.02, 0))
MAG = Vector((0.34, -0.16, 0))
UPPER_BONES = ['spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head', 'clavicle_l', 'clavicle_r', 'upperarm_l', 'upperarm_r',
               'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r']
FINGERS = ['index', 'middle', 'ring', 'pinky', 'thumb']
LOWER_BONES = ['pelvis', 'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r']
LEGS = False  # idle clips only: pose the legs too (shooting stance); the older bot_rifle.glb clips leave them to the locomotion clips
PELVIS_YAW = 0.0  # hips turned toward the soldier's right with the shoulders (rad)
HEAD_TURN = (0.22, 0.0)  # neck / head turn toward the gun (rad)
HEAD_TILT = 0.0  # head rolled toward the stock (rad)
STANCE_DROP = 0.07  # hips sink so the knees bend (m)
# shooting stance, world metres, the soldier faces -Y and its left is +X: left foot forward, right foot back, toes ~35-45 degrees to the right
FOOT = {'l': ((0.15, -0.17, 0.105), (-0.574, -0.819)), 'r': ((-0.17, 0.16, 0.105), (-0.707, -0.707))}
BLADE = 0.32  # torso yaw away from the gun (rad)
BUTT = (-0.05, 0.06, -0.03)  # stock in the shoulder: (towards the right side, forward, up) from the shoulder joint, m
TRIGGER_CURL = 0.9  # right index finger curl (rad): small = finger laid along the trigger
POLE_R = float(math.pi)  # right elbow pole angle
EXTRA = {}  # per-frame body motion on top of the base stance (breath, sway, look, down), set by make_clip
IDLE_PITCH = -0.55  # low ready: muzzle forward and about 31 degrees down
# name: (seconds, per-frame function (u in 0..1) -> (gun pitch, magazine hand drop or None, extra motion))
def _hann(u):
    return math.sin(math.pi * u) ** 2


CLIPS = {
    'rifleIdle': (4.0, lambda u: (IDLE_PITCH, None, {'breath': math.sin(2 * math.pi * u), 'sway': math.sin(2 * math.pi * u + 1.0)})),
    'rifleLook': (3.0, lambda u: (IDLE_PITCH, None, {'breath': math.sin(2 * math.pi * u), 'sway': 0.3, 'look': math.sin(2 * math.pi * u) * _hann(u)})),
    'rifleAdjust': (2.4, lambda u: (IDLE_PITCH + 0.3 * _hann(u), None, {'breath': math.sin(2 * math.pi * u), 'sway': 0.3, 'down': 0.3 * _hann(u)})),
    'rifleCheck': (3.0, lambda u: (IDLE_PITCH - 0.1 * _hann(u), _hann(u), {'breath': math.sin(2 * math.pi * u), 'sway': 0.3, 'down': _hann(u)})),
}
STEP = 2  # a key every 2 frames at 24 fps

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


def pose_legs(arm, rig):
    """Hips sink and turn with the shoulders; both feet are IK-planted on the ground in the stance, so a sway moves the weight, not the feet."""
    x = EXTRA or {}
    rot_world(arm, 'pelvis', UP, -PELVIS_YAW)
    pb = arm.pose.bones['pelvis']
    shift = Vector((x.get('sway', 0) * 0.025, -0.03 + x.get('breath', 0) * 0.004, -STANCE_DROP))  # weight on the front foot, rocking a little
    pb.matrix = arm.matrix_world.inverted() @ (Matrix.Translation(shift) @ (arm.matrix_world @ pb.matrix))
    bpy.context.view_layer.update()
    for t in 'lr':
        ankle, toe = FOOT[t]
        rig[t + 'a'].location = ankle
        rig[t + 't'].location = (ankle[0] + toe[0] * 0.14, ankle[1] + toe[1] * 0.14, 0.015)
        rig[t + 'k'].location = (ankle[0] + (0.05 if t == 'l' else -0.05), -0.9, 0.55)
        c = arm.pose.bones[f'calf_{t}'].constraints.new('IK')
        c.target, c.pole_target, c.pole_angle, c.chain_count = rig[t + 'a'], rig[t + 'k'], 0, 2
        tr = arm.pose.bones[f'foot_{t}'].constraints.new('DAMPED_TRACK')
        tr.target = rig[t + 't']


def pose_body(arm, lean, pitch, weld):
    # blade the torso: right shoulder back behind the stock, a little forward lean into the recoil
    for b, share in (('spine_01', 0.3), ('spine_02', 0.35), ('spine_03', 0.35)):
        rot_world(arm, b, UP, -BLADE * share)
        rot_world(arm, b, RIGHT, -lean * share)  # + about RIGHT tips backward, so lean forward is negative
    # the chest follows part of the gun's pitch
    rot_world(arm, 'spine_03', RIGHT, pitch * 0.35)
    # head down and over onto the stock (cheek weld), eyes back along the barrel
    rot_world(arm, 'neck_01', UP, HEAD_TURN[0])
    rot_world(arm, 'Head', UP, HEAD_TURN[1])
    rot_world(arm, 'Head', FWD, HEAD_TILT)
    if weld:
        rot_world(arm, 'Head', RIGHT, -0.2 + pitch * 0.4)
        rot_world(arm, 'Head', FWD, 0.15)
    # arms out of the T-pose before IK so they solve to a natural elbow
    rot_world(arm, 'upperarm_r', FWD, -1.1)
    rot_world(arm, 'upperarm_l', FWD, 1.1)
    x = EXTRA
    if x:
        b, sw, lk, dn = x.get('breath', 0), x.get('sway', 0), x.get('look', 0), x.get('down', 0)
        rot_world(arm, 'spine_02', RIGHT, b * 0.07)  # chest rises and falls
        rot_world(arm, 'spine_03', RIGHT, b * 0.09)
        rot_world(arm, 'clavicle_l', FWD, b * 0.09)
        rot_world(arm, 'clavicle_r', FWD, -b * 0.09)
        rot_world(arm, 'spine_02', FWD, sw * 0.2)  # weight shifts from side to side
        rot_world(arm, 'spine_03', UP, sw * 0.14)
        rot_world(arm, 'Head', FWD, -sw * 0.1)  # head stays level over the swaying chest
        rot_world(arm, 'neck_01', UP, lk * 0.5)  # looking around
        rot_world(arm, 'Head', UP, lk * 0.4)
        rot_world(arm, 'Head', RIGHT, -dn * 0.4)  # head down to the weapon


def place_gun(arm, gun, pitch):
    d = (FWD * math.cos(pitch) + UP * math.sin(pitch)).normalized()
    side = FWD.cross(UP).normalized()
    gun_up = side.cross(d).normalized()
    butt = bone_head(arm, 'upperarm_r') + side * BUTT[0] + FWD * BUTT[1] + UP * BUTT[2]
    m = Matrix((d, gun_up, side)).transposed().to_4x4()
    m.translation = butt
    gun.matrix_world = m
    bpy.context.view_layer.update()
    return d, gun_up, side


def ik(arm, side_tag, target, pole, aim):
    c = arm.pose.bones[f'lowerarm_{side_tag}'].constraints.new('IK')
    c.target = target
    c.pole_target = pole
    c.pole_angle = 0 if side_tag == 'l' else POLE_R
    c.chain_count = 2
    t = arm.pose.bones[f'hand_{side_tag}'].constraints.new('DAMPED_TRACK')
    t.target = aim


# finger curl per phalanx (rad), about each bone's own X axis
GRIP_R = {'index': (0.15, 0.1, 0.05), 'middle': (1.0, 1.3, 0.9), 'ring': (1.1, 1.3, 0.9), 'pinky': (1.2, 1.3, 0.9), 'thumb': (0.45, 0.5, 0.35)}  # trigger finger laid along the guard
WRAP_L = {'index': (0.9, 1.2, 0.8), 'middle': (1.0, 1.3, 0.9), 'ring': (1.1, 1.3, 0.9), 'pinky': (1.2, 1.3, 0.8), 'thumb': (0.4, 0.5, 0.4)}  # wrapped round the handguard


def curl_fingers(arm, side_tag, preset):
    for f, angles in preset.items():
        for k, a in enumerate(angles, 1):
            n = f'{f}_0{k}_{side_tag}'
            if n in arm.pose.bones:
                arm.pose.bones[n].rotation_quaternion = Matrix.Rotation(a, 4, 'X').to_quaternion()


def build_pose(arm, gun, rig, pitch, lean, weld, mag_drop=None):
    reset(arm)
    if LEGS:
        pose_legs(arm, rig)
    pose_body(arm, lean, pitch, weld)
    d, gun_up, side = place_gun(arm, gun, pitch)
    to_world = gun.matrix_world
    # wrists: right just behind the pistol grip, left under the handguard on the near (left) side
    grip = to_world @ GRIP - d * 0.075 + side * 0.03  # wrist: just behind the pistol grip, in line with the forearm; fingers run forward and curl round it
    support = to_world @ GUARD - gun_up * 0.045 - side * 0.05
    if mag_drop is not None:
        support = to_world @ MAG - UP * (0.25 * mag_drop) - side * 0.05
    rig['tr'].location = grip
    rig['tl'].location = support
    rig['pr'].location = bone_head(arm, 'upperarm_r') - UP * 0.4 + side * 0.35
    rig['pl'].location = bone_head(arm, 'upperarm_l') - UP * 0.5 - side * 0.3
    # fingers: right wraps round the grip toward the left, left cups the handguard from below
    rig['fr'].location = grip + (d * 0.9 - side * 0.2 - gun_up * 0.2).normalized() * 0.1
    rig['fl'].location = support + (d * 0.45 + side * 0.6 + gun_up * 0.55).normalized() * 0.1
    ik(arm, 'r', rig['tr'], rig['pr'], rig['fr'])
    ik(arm, 'l', rig['tl'], rig['pl'], rig['fl'])
    curl_fingers(arm, 'r', GRIP_R)
    curl_fingers(arm, 'l', WRAP_L)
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


def load_preview_gun(gun):
        bpy.ops.import_scene.gltf(filepath=os.path.join(GAME, 'public', 'models', 'rifle.glb'))
        parts = [o for o in bpy.context.selected_objects if o.type == 'MESH']
        lo = min((o.matrix_world @ Vector(v)).x for o in parts for v in o.bound_box)
        hi = max((o.matrix_world @ Vector(v)).x for o in parts for v in o.bound_box)
        s = GUN_LEN / (hi - lo)
        holder = add_empty('GunModel')
        for o in bpy.context.selected_objects:
            if o.parent is None:
                o.parent = holder
        holder.scale = (s, s * THICK, s * THICK)
        zc = sum((o.matrix_world @ Vector(v)).z for o in parts for v in o.bound_box) / (8 * len(parts))
        holder.location = (-lo * s, 0, 0)
        for o in parts:
            o.location.z -= zc  # centre the height on the barrel axis, as makeBotGun does in the game
        holder.rotation_euler = (-math.pi / 2, 0, 0)  # the model's up is Blender +Z; gun space (like three.js) has +Y up
        holder.parent = gun


def make_clip(arm, gun, rig, name, seconds, fn):
    """Solve the stance (spine, gun, IK) at every key, then replay the solved bone matrices as plain keyframes."""
    global EXTRA
    frames = list(range(0, int(seconds * 24) + 1, STEP))
    bones = [b for b in UPPER_BONES + (LOWER_BONES if LEGS else []) + [f'{f}_0{k}_{t}' for f in FINGERS for k in (1, 2, 3) for t in 'lr'] if b in arm.pose.bones]
    solved = []
    for fr in frames:
        pitch, mag, extra = fn(fr / frames[-1])
        EXTRA = extra
        build_pose(arm, gun, rig, pitch, 0.04, False, mag)
        solved.append({b: arm.pose.bones[b].matrix.copy() for b in bones})
    EXTRA = {}
    reset(arm)
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data_create()
    arm.animation_data.action = act
    for fr, mats in zip(frames, solved):
        for b in bones:
            arm.pose.bones[b].matrix = mats[b]
            bpy.context.view_layer.update()
        for b in bones:
            arm.pose.bones[b].keyframe_insert('rotation_quaternion', frame=fr + 1)
        if LEGS:
            arm.pose.bones['pelvis'].keyframe_insert('location', frame=fr + 1)
    arm.animation_data.action = None
    reset(arm)
    return act


def main_idle():
    global POLE_R, BLADE, BUTT, GUARD, LEGS, PELVIS_YAW, HEAD_TURN, HEAD_TILT
    LEGS = True
    PELVIS_YAW = 0.25  # hips and shoulders together turn about 40 degrees from the gun line
    BLADE = 0.45
    HEAD_TURN, HEAD_TILT = (0.4, 0.2), 0.12  # looks along the gun, cheek toward the stock
    BUTT = (-0.085, 0.15, -0.04)  # pocket of the shoulder, in front of the joint, clear of the vest
    GUARD = Vector((0.6286, 0.0838, 0))  # the rifle model's pt_support: middle of the handguard
    POLE_R = -math.pi / 2  # idle stance: right elbow down and out, not winged up
    arm = setup()
    gun = add_empty('Gun')
    if PREVIEW:
        load_preview_gun(gun)
    rig = {k: add_empty(k) for k in ('tr', 'tl', 'pr', 'pl', 'fr', 'fl', 'la', 'ra', 'lt', 'rt', 'lk', 'rk')}
    made = [make_clip(arm, gun, rig, name, secs, fn) for name, (secs, fn) in CLIPS.items()]
    # where the rifle sits in the right hand (hand bone space, row-major): pasted into HAND_OFFSET in src/bots/rifleHold.ts
    reset(arm)
    build_pose(arm, gun, rig, IDLE_PITCH, 0.04, False, None)
    local = arm.pose.bones['hand_r'].matrix.inverted() @ (arm.matrix_world.inverted() @ gun.matrix_world)
    print('HAND_OFFSET', [round(local[r][c], 4) for r in range(4) for c in range(4)])
    reset(arm)
    if PREVIEW:
        for fr in (1, 25):
            arm.animation_data_create()
            arm.animation_data.action = made[0]
            bpy.context.scene.frame_set(fr)
            render(os.path.join(PREVIEW, f'idle{fr}_side.png'), (2.6, -1.2, 1.4), (0, -0.3, 1.25))
            render(os.path.join(PREVIEW, f'idle{fr}_front.png'), (-1.6, -2.4, 1.6), (0, -0.3, 1.3))
            mid = (bone_head(arm, 'hand_r') + bone_head(arm, 'hand_l')) / 2
            for tag, off in (('front', (0.0, -1.1, 0.15)), ('side', (1.1, 0.0, 0.15)), ('q34', (-0.8, -0.8, 0.3)), ('top', (0.0, -0.4, 1.0))):
                render(os.path.join(PREVIEW, f'idle{fr}_hands_{tag}.png'), tuple(mid + Vector(off)), tuple(mid))
    print('IDLE CLIPS', [a.name for a in made])
    export(arm, made, 'bot_idle.glb')


def main():
    if IDLE:
        return main_idle()
    arm = setup()
    gun = add_empty('Gun')
    if PREVIEW:
        load_preview_gun(gun)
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


def export(arm, actions, filename='bot_rifle.glb'):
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
    out = os.path.join(GAME, 'public', 'models', filename)
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_animations=True,
                              export_animation_mode='ACTIONS', export_force_sampling=False, export_skins=False,
                              export_morph=False, export_materials='NONE')
    print('EXPORTED', out, os.path.getsize(out))


main()
