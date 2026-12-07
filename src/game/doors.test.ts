import { describe, expect, it } from 'vitest'
import { DOOR_W } from '../map/building'
import { townDetail } from '../map/detail'
import { doorwayDistance, isDoorOpen, leafPose, nearestDoor, setDoors, toggleDoor } from './doors'

describe('doors', () => {
  const { doors } = townDetail()

  it('a shut leaf fills its doorway and swings a quarter turn or so', () => {
    for (const d of doors) {
      const shut = leafPose(d, 0).pos
      expect(Math.hypot(shut[0] - d.hinge[0], shut[2] - d.hinge[2])).toBeCloseTo((DOOR_W - 0.06) / 2)
      // shut means flat in the wall: along x or along z
      expect(Math.min(Math.abs(shut[0] - d.hinge[0]), Math.abs(shut[2] - d.hinge[2]))).toBeLessThan(1e-6)
      expect(Math.abs(d.swing)).toBeCloseTo((80 * Math.PI) / 180)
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
