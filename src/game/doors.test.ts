import { describe, expect, it } from 'vitest'
import { DOOR_W } from '../map/building'
import { townDetail } from '../map/detail'
import { doorDir, doorwayDistance, isDoorOpen, leafPose, nearestDoor, pushDoor, setDoors, toggleDoor } from './doors'

describe('doors', () => {
  const { doors } = townDetail()

  it('a shut leaf fills its doorway and swings a quarter turn or so', () => {
    for (const d of doors) {
      const shut = leafPose(d, 0).pos
      expect(Math.hypot(shut[0] - d.hinge[0], shut[2] - d.hinge[2])).toBeCloseTo((DOOR_W - 0.06) / 2)
      // shut means flat in the wall: along x or along z
      expect(Math.min(Math.abs(shut[0] - d.hinge[0]), Math.abs(shut[2] - d.hinge[2]))).toBeLessThan(1e-6)
      expect(Math.abs(d.swing)).toBeCloseTo((92 * Math.PI) / 180)
    }
  })

  it('walking into a shut door pushes it open, away from you; standing or walking past does not', () => {
    const d = doors[0]
    const mid = leafPose(d, 0).pos
    const normal = [Math.sin(d.shut), Math.cos(d.shut)]
    for (const side of [1, -1]) {
      setDoors(doors)
      const feet = { x: mid[0] + normal[0] * side * 0.5, y: 0, z: mid[2] + normal[1] * side * 0.5 }
      pushDoor(feet, 0, 0)
      pushDoor(feet, normal[1], -normal[0]) // sliding along it
      pushDoor(feet, normal[0] * side, normal[1] * side) // walking away
      expect(isDoorOpen(0)).toBe(false)
      pushDoor(feet, -normal[0] * side, -normal[1] * side)
      expect(isDoorOpen(0)).toBe(true)
      const swung = leafPose(d, 1, doorDir(0)).pos
      expect(((swung[0] - mid[0]) * normal[0] + (swung[2] - mid[2]) * normal[1]) * side).toBeLessThan(0)
    }
  })

  it('F opens the door in front of you and will not shut it on someone standing in it', () => {
    setDoors(doors)
    const at = leafPose(doors[0], 0).pos
    const inIt = { x: at[0], y: 0, z: at[2] }
    expect(nearestDoor(inIt)).toBe(0)
    expect(nearestDoor({ ...inIt, y: 5 })).toBeNull()
    expect(toggleDoor(0, [inIt])).toBe(true)
    expect(isDoorOpen(0)).toBe(true)
    expect(toggleDoor(0, [inIt])).toBe(false)
    expect(isDoorOpen(0)).toBe(true)
    expect(toggleDoor(0, [{ ...inIt, x: inIt.x + 3 }])).toBe(true)
    expect(isDoorOpen(0)).toBe(false)
    expect(doorwayDistance(doors[0], inIt)).toBe(0)
  })
})
