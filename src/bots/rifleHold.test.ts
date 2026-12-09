import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { reach, type ArmRig } from './rifleHold'

/** shoulder at the origin, a 0.3 m upper arm and 0.28 m forearm hanging straight down */
function arm(): ArmRig {
  const root = new THREE.Group()
  const upper = new THREE.Object3D()
  const lower = new THREE.Object3D()
  const hand = new THREE.Object3D()
  root.add(upper)
  upper.add(lower)
  lower.add(hand)
  lower.position.set(0, -0.3, 0)
  hand.position.set(0, -0.28, 0)
  root.updateMatrixWorld(true)
  return { upper, lower, hand, finger: undefined, index: undefined, pinky: undefined, palmSign: 1 }
}

describe('two-bone arm IK', () => {
  it('puts the wrist on a reachable target, elbow toward the pole', () => {
    const rig = arm()
    const target = new THREE.Vector3(0.25, -0.1, 0.35)
    reach(rig, target, new THREE.Vector3(0.3, -0.5, 0))
    expect(rig.hand.getWorldPosition(new THREE.Vector3()).distanceTo(target)).toBeLessThan(1e-3)
    expect(rig.lower.getWorldPosition(new THREE.Vector3()).y).toBeLessThan(0) // elbow bent down, toward the pole
  })

  it('stretches straight toward a target out of reach', () => {
    const rig = arm()
    reach(rig, new THREE.Vector3(0, 0, 2), new THREE.Vector3(0, -1, 0))
    const wrist = rig.hand.getWorldPosition(new THREE.Vector3())
    expect(wrist.z).toBeGreaterThan(0.57)
    expect(Math.abs(wrist.y)).toBeLessThan(0.02)
  })
})
