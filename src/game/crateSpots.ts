import type { Vec3 } from '../map/building'

/** Where mystery crates sit (feet position). Spread so every part of town is worth visiting. */
export const CRATE_SPOTS: Vec3[] = [
  [4, 0, -36], // main street, north end
  [-11, 0, -27], // inside the saloon
  [21, 0, 10], // east back alley
  [38, 1, -15], // train platform
  [-49, 0, -15], // windmill yard
  [5, 0, 48], // south square by the well
]

export const CRATE_SIZE = 0.9
