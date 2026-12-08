/**
 * The player's muzzle fire: a ragged white-hot burst facing the camera, two crossed flame jets along the barrel, and
 * a warm light that licks the gun and the ground. The light stays mounted and only its intensity changes: adding or
 * hiding a light recompiles every material, which stalls the first shot.
 */
import * as THREE from 'three'
import { detectQuality } from '../scene/atmosphereConfig'

/** Seconds one shot's fire stays on screen. */
export const FLASH_SEC = 0.06
const LIGHT_PEAK = 4.5
const JET_LEN = 0.46
const JET_W = 0.24

function canvasTexture(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  if (g) {
    g.globalCompositeOperation = 'lighter'
    paint(g)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** One soft tongue of flame from (x, y) towards `angle`. */
function tongue(g: CanvasRenderingContext2D, x: number, y: number, angle: number, len: number, wide: number, color: string) {
  g.save()
  g.translate(x, y)
  g.rotate(angle)
  g.scale(len / 2, wide / 2)
  const grad = g.createRadialGradient(1, 0, 0, 1, 0, 1)
  grad.addColorStop(0, color)
  grad.addColorStop(1, 'rgba(255,80,10,0)')
  g.fillStyle = grad
  g.beginPath()
  g.arc(1, 0, 1, 0, Math.PI * 2)
  g.fill()
  g.restore()
}

/** Deterministic wobble so the textures look torn without differing between runs. */
const wob = (i: number) => (Math.sin(i * 12.9898) * 43758.5453) % 1

export function burstTexture(): THREE.CanvasTexture {
  return canvasTexture(128, 128, (g) => {
    for (let i = 0; i < 13; i += 1) {
      const a = (i / 13) * Math.PI * 2 + wob(i) * 0.4
      tongue(g, 64, 64, a, 34 + Math.abs(wob(i + 20)) * 30, 12 + Math.abs(wob(i + 40)) * 12, 'rgba(255,150,40,0.85)')
    }
    for (let i = 0; i < 6; i += 1) tongue(g, 64, 64, (i / 6) * Math.PI * 2 + 0.5, 30, 20, 'rgba(255,215,120,0.9)')
    tongue(g, 40, 64, 0, 48, 40, 'rgba(255,252,230,1)')
  })
}

/** Side view of the jet: the muzzle is at the left edge. */
function jetTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 128, (g) => {
    for (let i = 0; i < 9; i += 1) tongue(g, 8, 64, wob(i + 3) * 0.55, 130 + Math.abs(wob(i + 9)) * 115, 22 + Math.abs(wob(i + 5)) * 28, 'rgba(255,135,30,0.7)')
    for (let i = 0; i < 4; i += 1) tongue(g, 6, 64, wob(i + 31) * 0.25, 110, 26, 'rgba(255,205,100,0.85)')
    tongue(g, 0, 64, 0, 80, 30, 'rgba(255,250,225,1)')
  })
}

const flame = (map: THREE.Texture) => ({ map, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false })

export function makeMuzzleFlash() {
  /** place this at the muzzle; it is never hidden */
  const root = new THREE.Group()
  const light = new THREE.PointLight('#ffa040', 0, 9, 2)
  light.position.set(-0.08, 0.06, -0.12)
  const fire = new THREE.Group()
  fire.visible = false
  const core = new THREE.Sprite(new THREE.SpriteMaterial(flame(burstTexture())))
  const jetGeo = new THREE.PlaneGeometry(JET_LEN, JET_W).translate(JET_LEN / 2, 0, 0).rotateY(Math.PI / 2)
  const jetMat = new THREE.MeshBasicMaterial({ ...flame(jetTexture()), side: THREE.DoubleSide })
  const jets = new THREE.Group()
  jets.add(new THREE.Mesh(jetGeo, jetMat), new THREE.Mesh(jetGeo, jetMat).rotateZ(Math.PI / 2))
  fire.add(core, jets)
  // a light costs every pixel a little even while dark: the weakest GPUs go without
  if (detectQuality() !== 'low') root.add(light)
  root.add(fire)
  let wasOn = false
  return {
    root,
    /** call every frame with the seconds of fire left; `size` grows it for the big guns */
    update(left: number, size: number) {
      const on = left > 0
      light.intensity = on ? LIGHT_PEAK * size * (left / FLASH_SEC) : 0
      fire.visible = on
      // a new shape for every shot, held while it fades
      if (on && !wasOn) {
        core.material.rotation = Math.random() * Math.PI * 2
        core.scale.setScalar(size * (0.23 + Math.random() * 0.11))
        jets.rotation.z = Math.random() * Math.PI
        jets.scale.setScalar(size * (0.8 + Math.random() * 0.5))
      }
      wasOn = on
    },
  }
}
