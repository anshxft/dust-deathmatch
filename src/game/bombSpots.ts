import { TOWN_SPAWNS } from '../map/town'
import type { Vec3 } from '../map/building'

/** Bombs go where players can certainly stand: the respawn points, moved down to the street. */
export const BOMB_SPOTS: Vec3[] = TOWN_SPAWNS.map((s) => [s.pos[0], 0, s.pos[2]])
