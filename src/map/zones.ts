import { inBarnYard } from './barn'
import { inGraveyard } from './graveyard'
import { inMesaZone } from './mesa'

/** Ground kept for a landmark (the mesa, the barn yard, Boot Hill): no district buildings, barricades, cacti or scatter. */
export function inLandmarkZone(x: number, z: number, margin = 2): boolean {
  return inMesaZone(x, z, margin) || inBarnYard(x, z, margin) || inGraveyard(x, z, margin)
}
