import type { Vec3 } from '../map/building'

/** Where mystery crates sit (feet position). Spread so every part of town is worth visiting. */
export const CRATE_SPOTS: Vec3[] = [
  [2.6, 0, -36], // main street, north end
  [-11, 0, -30.4], // inside the saloon, between the tables
  [21, 0, 10], // east back alley
  [-49, 0, -15], // windmill yard
  [5, 0, 48], // south square by the well
  [86, 1, 10], // train platform
  [-77, 0, -79], // north-west districts
  [-79, 0, 33], // west districts
  [33, 0, 79], // south-east districts
  [55, 0, -79], // north-east districts
  [2, 0, -90], // far north of main street
  [-2, 0, 90], // far south of main street
]

export const CRATE_SIZE = 0.9
