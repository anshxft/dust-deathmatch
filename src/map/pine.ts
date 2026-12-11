import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { windUniforms } from '../scene/weather'

/**
 * A snow-laden fir, about 7.5 m tall, built from a photo-scanned tree (Poly Haven, CC0). The atlas holds the whole
 * tree seen from the side (left half) and two boughs seen from above (right half), rendered by
 * scripts/blender/fir_render.py and fir_atlas.py. Three upright cards carry the silhouette; boughs round the trunk
 * give it depth.
 */

export const FIR_TEXTURES = ['/textures/fir_atlas.webp', '/textures/fir_bark.jpg']
/** Size of the side view in game metres (it was rendered 9 m x 4.5 m). */
const TREE_H = 7.6
const TREE_W = TREE_H / 2
const WHORLS = 10
const PER_WHORL = 4

function rng(seed: number) {
  let s = seed
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

/** Moves a card's 0..1 texture coordinates into one rectangle of the atlas. */
function atlasRect(g: THREE.BufferGeometry, u0: number, v0: number, w: number, h: number) {
  const uv = g.attributes.uv
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, u0 + uv.getX(i) * w, v0 + uv.getY(i) * h)
  return g
}

/** A branch card: base at the trunk, bending down in the middle and lifting a little at the tip. */
function branchCard(length: number, width: number, y: number, yaw: number, droop: number, roll: number) {
  const g = new THREE.PlaneGeometry(width, 1, 1, 2)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i += 1) {
    const t = p.getY(i) + 0.5 // 0 at the trunk, 1 at the tip
    const x = p.getX(i)
    p.setXYZ(i, x * Math.cos(roll), x * Math.sin(roll) - length * droop * Math.sin(t * 2.2), t * length)
  }
  return g.rotateY(yaw).translate(0, y, 0)
}

function foliageGeometry() {
  const r = rng(11)
  const cards: THREE.BufferGeometry[] = []
  for (let i = 0; i < WHORLS; i += 1) {
    const t = i / (WHORLS - 1)
    const y = 1.4 + t * (TREE_H - 2.6)
    const reach = 1.75 * (1 - t) + 0.45
    for (let k = 0; k < PER_WHORL; k += 1) {
      const len = reach * (0.85 + r() * 0.3)
      const bough = branchCard(len, len, y + (r() - 0.5) * 0.35, (k / PER_WHORL) * Math.PI * 2 + i * 0.9 + r() * 0.6, 0.15 + r() * 0.2, (r() - 0.5) * 0.8)
      cards.push(atlasRect(bough, 0.5, r() < 0.5 ? 0 : 0.5, 0.5, 0.5))
    }
  }
  for (let k = 0; k < 3; k += 1) {
    const side = new THREE.PlaneGeometry(TREE_W, TREE_H, 1, 2).translate(0, TREE_H / 2 - 0.08, 0).rotateY((k / 3) * Math.PI)
    cards.push(atlasRect(side, 0, 0, 0.5, 1))
  }
  const g = mergeGeometries(cards)
  // light the crown as one rounded shape (normals out from the trunk and up), not as flat cards
  const p = g.attributes.position
  const n = g.attributes.normal
  const v = new THREE.Vector3()
  for (let i = 0; i < p.count; i += 1) {
    v.set(p.getX(i), 0, p.getZ(i)).normalize()
    v.y = 0.9
    v.normalize()
    n.setXYZ(i, v.x, v.y, v.z)
  }
  return g
}

/** Needles move with the wind, and are lit the same from both sides. */
function foliageMaterial(atlas: THREE.Texture) {
  const m = new THREE.MeshLambertMaterial({ map: atlas, color: '#abbca9', alphaTest: 0.3, side: THREE.DoubleSide })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = windUniforms.uTime
    sh.uniforms.uGust = windUniforms.uGust
    sh.vertexShader = `uniform float uTime;
uniform float uGust;
` + sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float sway_h = max(transformed.y - 1.5, 0.0);
      float sway_p = instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.17;
      float sway = sin(uTime * 1.6 + sway_p) * 0.015 + uGust * 0.05 * sin(uTime * 5.0 + sway_p);
      transformed.x += sway * sway_h;
      transformed.z += sway * 0.5 * sway_h;`,
    )
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n      normal = normalize(vNormal);')
  }
  return m
}

export function makePine(atlas: THREE.Texture, bark: THREE.Texture) {
  atlas.colorSpace = bark.colorSpace = THREE.SRGBColorSpace
  atlas.anisotropy = 4
  bark.wrapS = bark.wrapT = THREE.RepeatWrapping
  bark.repeat.set(1, 4)
  bark.needsUpdate = atlas.needsUpdate = true
  return {
    leaves: foliageGeometry(),
    leafMat: foliageMaterial(atlas),
    trunk: new THREE.CylinderGeometry(0.03, 0.16, TREE_H - 1, 7, 1, true).translate(0, (TREE_H - 1) / 2, 0),
    trunkMat: new THREE.MeshLambertMaterial({ map: bark }),
  }
}
