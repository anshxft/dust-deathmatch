// One-off: cut the clips the bots use out of the CC0 Quaternius "Universal Animation Library" into a small
// animation-only GLB (no mesh, skin or textures). Its 65-bone skeleton has the same bone names as the bot model,
// so the clips drive public/models/cowboy.glb directly. Run: node scripts/extract-bot-anims.mjs
import { NodeIO } from '@gltf-transform/core'
import { prune, dedup, resample, meshopt } from '@gltf-transform/functions'
import { EXTMeshoptCompression } from '@gltf-transform/extensions'
import { MeshoptEncoder } from 'meshoptimizer'

const SRC = 'assets-raw/quaternius/Universal_Animation_Library_Standard/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb'
const OUT = 'public/models/bot_anims.glb'
/** clip in the library -> name the game uses */
const KEEP = {
  Hit_Chest: 'hitChest',
  Hit_Head: 'hitHead',
  Crouch_Fwd_Loop: 'crouchWalk',
  Crouch_Idle_Loop: 'crouchIdle',
  Sprint_Loop: 'sprint',
}

const io = new NodeIO().registerExtensions([EXTMeshoptCompression]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
const doc = await io.read(SRC)
const root = doc.getRoot()
for (const anim of root.listAnimations()) {
  const name = KEEP[anim.getName()]
  if (name) anim.setName(name)
  else {
    // samplers outlive their animation and keep its keyframe accessors alive (prune can't drop those): dispose them too
    for (const smp of anim.listSamplers()) smp.dispose()
    anim.dispose()
    continue
  }
  // rotations carry the motion; scale is always 1, and moving bones other than the hips would stretch the bot's
  // own proportions, so only the hips keep their translation (that is the body's bob and crouch)
  for (const ch of anim.listChannels()) {
    const path = ch.getTargetPath()
    const bone = ch.getTargetNode()?.getName() ?? ''
    if (path === 'scale' || (path === 'translation' && bone !== 'pelvis' && bone !== 'root')) {
      ch.getSampler()?.dispose()
      ch.dispose()
    }
  }
}
// keep only the skeleton: drop every mesh (prune then removes the skin, materials and textures it used)
for (const node of root.listNodes()) {
  if (node.getMesh()) node.setMesh(null)
  if (node.getSkin()) node.setSkin(null)
}
await MeshoptEncoder.ready
doc.createExtension(EXTMeshoptCompression).setRequired(true)
await doc.transform(resample(), prune({ keepLeaves: true }), dedup(), meshopt({ encoder: MeshoptEncoder, level: 'high' }))
await io.write(OUT, doc)
console.log(`wrote ${OUT} with ${root.listAnimations().length} clips: ${root.listAnimations().map((a) => a.getName()).join(', ')}`)

// rifle upper-body clips authored in Blender (scripts/blender/rifle_anims.py --export): keep rotations only, compress
const RIFLE = 'public/models/bot_rifle.glb'
const rifle = await io.read(RIFLE)
for (const anim of rifle.getRoot().listAnimations()) {
  for (const ch of anim.listChannels()) {
    if (ch.getTargetPath() === 'rotation') continue
    ch.getSampler()?.dispose()
    ch.dispose()
  }
}
rifle.createExtension(EXTMeshoptCompression).setRequired(true)
await rifle.transform(prune({ keepLeaves: true }), dedup(), meshopt({ encoder: MeshoptEncoder, level: 'high' }))
await io.write(RIFLE, rifle)
console.log(`wrote ${RIFLE} with ${rifle.getRoot().listAnimations().map((a) => a.getName()).join(', ')}`)
