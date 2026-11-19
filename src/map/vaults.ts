import { WIN_SILL, type BuildingDef, type Side } from './building'
import { DISTRICT_BUILDINGS, TOWN_BUILDINGS } from './town'

/** A ground-floor window you can climb through: centre on the wall line and the wall's outward normal. */
export type Vault = { x: number; z: number; nx: number; nz: number; sill: number }

const NORMAL: Record<Side, [number, number]> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }

function windowsOf(def: BuildingDef): Vault[] {
  return (def.windows ?? [])
    .filter((w) => w.floor === 0)
    .map((w) => {
      const [nx, nz] = NORMAL[w.side]
      const alongX = w.side === 'n' || w.side === 's'
      const x = alongX ? def.x + w.at : def.x + nx * (def.w / 2)
      const z = alongX ? def.z + nz * (def.d / 2) : def.z + w.at
      return { x, z, nx, nz, sill: WIN_SILL }
    })
}

export const VAULTS: Vault[] = [...TOWN_BUILDINGS.map((b) => b.def), ...DISTRICT_BUILDINGS].flatMap(windowsOf)

const REACH = 1.3
const LAND = 1.0 // metres past the wall line where you come down
const FACING = 0.55

/**
 * The window the player can vault through from (x, z) looking along (fx, fz), and where they land, or null.
 * Works from either side: you must be close to the window and looking roughly through it.
 */
export function findVault(x: number, z: number, fx: number, fz: number, vaults: Vault[] = VAULTS): { to: [number, number] } | null {
  let best: { to: [number, number]; d: number } | null = null
  for (const v of vaults) {
    const dx = x - v.x
    const dz = z - v.z
    const across = dx * v.nx + dz * v.nz // signed distance from the wall line
    const along = Math.abs(dx * -v.nz + dz * v.nx)
    if (Math.abs(across) > REACH || along > 0.45) continue
    const side = Math.sign(across) || 1
    // must be looking toward the wall, i.e. against our side's normal
    if (-(fx * v.nx + fz * v.nz) * side < FACING) continue
    const d = Math.hypot(dx, dz)
    if (best && d > best.d) continue
    best = { to: [v.x - v.nx * side * LAND, v.z - v.nz * side * LAND], d }
  }
  return best ? { to: best.to } : null
}

export const VAULT_SEC = 0.45
