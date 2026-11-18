import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { applySpread, castShot } from './hitscan'

function box(pos: [number, number, number], size: [number, number, number], userData: Record<string, unknown> = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial())
  m.position.set(...pos)
  m.userData = userData
  m.updateMatrixWorld()
  return m
}

const origin = new THREE.Vector3(0, 1.5, 0)
const forward = new THREE.Vector3(0, 0, -1)

function targetAt(z: number) {
  return [
    box([0, 1.0, z], [0.6, 1.2, 0.4], { targetId: 'd1', part: 'body' }),
    box([0, 1.85, z], [0.3, 0.3, 0.3], { targetId: 'd1', part: 'head' }),
  ]
}

describe('castShot', () => {
  it('hits the body hitbox', () => {
    const hit = castShot(origin.clone().setY(1.0), forward, targetAt(-10))
    expect(hit?.targetId).toBe('d1')
    expect(hit?.isHead).toBe(false)
    expect(hit?.distance).toBeCloseTo(9.8, 1)
  })
  it('detects headshots', () => {
    const hit = castShot(origin.clone().setY(1.85), forward, targetAt(-10))
    expect(hit?.isHead).toBe(true)
  })
  it('walls block shots', () => {
    const wall = box([0, 1, -5], [4, 4, 0.3])
    const hit = castShot(origin.clone().setY(1.0), forward, [wall, ...targetAt(-10)])
    expect(hit?.targetId).toBeNull()
  })
  it('returns null when nothing is hit', () => {
    expect(castShot(origin, new THREE.Vector3(0, 1, 0), targetAt(-10))).toBeNull()
  })
})

describe('applySpread', () => {
  it('returns the same direction when spread is 0', () => {
    const d = applySpread(forward, 0, Math.random)
    expect(d.distanceTo(forward)).toBeLessThan(1e-9)
  })
  it('stays within the spread cone', () => {
    for (let i = 0; i < 50; i += 1) {
      const d = applySpread(forward, 0.05, Math.random)
      expect(d.angleTo(forward)).toBeLessThanOrEqual(0.05 + 1e-9)
      expect(d.length()).toBeCloseTo(1, 6)
    }
  })
})

describe('layers', () => {
  it('camera renders dead dummies but shots ignore them', async () => {
    const { RENDER_LAYERS, DEAD_LAYER } = await import('./hitscan')
    expect(RENDER_LAYERS).toContain(DEAD_LAYER)
    const dead = box([0, 1.0, -10], [0.6, 1.2, 0.4], { targetId: 'd1', part: 'body' })
    dead.layers.set(DEAD_LAYER)
    expect(castShot(origin.clone().setY(1.0), forward, [dead])).toBeNull()
  })
})

describe('castShot ignore', () => {
  it('skips the shooter own hitboxes and hits what is behind them', () => {
    const self = box([0, 1.0, -2], [0.6, 1.2, 0.4], { targetId: 'me', part: 'body' })
    const hit = castShot(origin.clone().setY(1.0), forward, [self, ...targetAt(-10)], 300, 'me')
    expect(hit?.targetId).toBe('d1')
  })
})

describe('castShot wallbang', () => {
  function wall(z: number, thin: boolean) {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 1)
    m.setMatrixAt(0, new THREE.Matrix4().compose(new THREE.Vector3(0, 1, z), new THREE.Quaternion(), new THREE.Vector3(4, 3, 0.3)))
    m.userData.penetrable = [thin]
    m.computeBoundingSphere()
    m.updateMatrixWorld()
    return m
  }
  const from = origin.clone().setY(1.0)
  it('passes through one thin wood wall and counts it', () => {
    const hit = castShot(from, forward, [wall(-5, true), ...targetAt(-10)], 300, undefined, 1)
    expect(hit?.targetId).toBe('d1')
    expect(hit?.wallbangs).toBe(1)
  })
  it('stops at adobe/rock, and without pierce enabled', () => {
    expect(castShot(from, forward, [wall(-5, false), ...targetAt(-10)], 300, undefined, 1)?.targetId).toBeNull()
    expect(castShot(from, forward, [wall(-5, true), ...targetAt(-10)])?.targetId).toBeNull()
  })
  it('never pierces two walls', () => {
    expect(castShot(from, forward, [wall(-4, true), wall(-6, true), ...targetAt(-10)], 300, undefined, 1)?.targetId).toBeNull()
  })
})
