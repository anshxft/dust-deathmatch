import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * Winter kit for the bot soldier (called by BotModel.tsx): snow camouflage on the uniform, white helmet cover,
 * frosted boots, ski goggles, a thick parka collar and a red armband that marks the enemy.
 * Everything is generated here (canvas texture and primitive meshes), so there is nothing to credit.
 */

let camo: THREE.CanvasTexture | null = null

/** White / ice-grey / slate blotches, drawn once and shared. */
export function camoTexture(): THREE.CanvasTexture {
  if (camo) return camo
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')
  if (g) {
    g.fillStyle = '#d4dbe0'
    g.fillRect(0, 0, 256, 256)
    let s = 12345
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
    const palette = ['#7d8a97', '#f4f7f9', '#56626e', '#a4afb9', '#f4f7f9']
    for (let i = 0; i < 70; i += 1) {
      g.fillStyle = palette[i % palette.length]
      const x = rnd() * 256
      const y = rnd() * 256
      const r = 8 + rnd() * 26
      const squash = 0.45 + rnd() * 0.5
      const rot = rnd() * Math.PI
      // drawn again one tile over on each side, so the texture repeats without seams
      for (const [dx, dy] of [[0, 0], [256, 0], [-256, 0], [0, 256], [0, -256]]) {
        g.beginPath()
        g.ellipse(x + dx, y + dy, r, r * squash, rot, 0, Math.PI * 2)
        g.fill()
      }
    }
  }
  camo = new THREE.CanvasTexture(c)
  camo.wrapS = camo.wrapT = THREE.RepeatWrapping
  camo.colorSpace = THREE.SRGBColorSpace
  return camo
}

/** Recolour one of the soldier's cloned materials for the snow. */
export function winterMaterial(m: THREE.MeshStandardMaterial): void {
  switch (m.name) {
    case 'uniform':
      m.map = camoTexture()
      m.color.set('#ffffff')
      m.roughness = 0.95
      break
    case 'vest':
      m.map = null // the olive texture would show through the tint
      m.color.set('#9aa6b0')
      break
    case 'helmet':
      m.map = null
      m.color.set('#e4eaee') // white helmet cover
      break
    case 'boots':
      m.color.lerp(new THREE.Color('#c9d3da'), 0.45) // packed snow on the leather
      break
  }
}

const mat = (color: string, roughness = 0.7) => new THREE.MeshStandardMaterial({ color, roughness })

/** Goggles, strap and parka collar in the Head bone's frame (eyes at y 0.077, face front at z 0.12). */
function headGear(): THREE.Mesh[] {
  const frame = new THREE.BoxGeometry(0.15, 0.052, 0.03).translate(0, 0.077, 0.118)
  const strap = new THREE.TorusGeometry(0.1, 0.009, 6, 24).rotateX(Math.PI / 2).scale(1, 1, 1.1).translate(0, 0.077, 0.015)
  const lens = new THREE.BoxGeometry(0.135, 0.04, 0.01).translate(0, 0.077, 0.135)
  const collar = new THREE.TorusGeometry(0.1, 0.034, 8, 24).rotateX(Math.PI / 2).translate(0, -0.075, 0.01)
  return [
    new THREE.Mesh(mergeGeometries([frame, strap]), mat('#15181a')),
    new THREE.Mesh(lens, new THREE.MeshStandardMaterial({ color: '#e08a2e', roughness: 0.08, metalness: 0.7 })),
    new THREE.Mesh(collar, mat('#9aa5ae', 0.95)),
  ]
}

/** A band round the upper arm, sized from the bone's own length so it fits whatever scale the rig has. */
function armband(bone: THREE.Object3D, color: string): THREE.Mesh | null {
  const child = bone.children.find((c) => /^lowerarm/i.test(c.name))
  if (!child) return null
  const len = child.position.length()
  const geo = new THREE.CylinderGeometry(len * 0.34, len * 0.34, len * 0.26, 16, 1, true)
  const band = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.8, side: THREE.DoubleSide }))
  band.position.copy(child.position).multiplyScalar(0.45)
  band.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), child.position.clone().normalize())
  return band
}

/** Add the goggles, collar and (when `enemy`) the red armband to a cloned soldier. */
export function wearWinter(root: THREE.Object3D, enemy: boolean): void {
  const head = root.getObjectByName('Head')
  const arm = root.getObjectByName('upperarm_l')
  const gear: THREE.Mesh[] = []
  for (const part of headGear()) {
    head?.add(part)
    gear.push(part)
  }
  const band = enemy && arm ? armband(arm, '#c4301f') : null
  if (band && arm) {
    arm.add(band)
    gear.push(band)
  }
  for (const m of gear) m.userData.mask = true // no shadow of its own, and skipped by the low-quality texture strip
}
