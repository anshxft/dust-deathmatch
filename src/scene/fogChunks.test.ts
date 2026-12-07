import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { heightFog, patchFogChunks } from './fogChunks'

describe('height fog', () => {
  it('looking flat from the ground it is the old exp2 fog', () => {
    expect(heightFog(0.0075, 120, 0, 0)).toBeCloseTo(1 - Math.exp(-((0.0075 * 120) ** 2)), 6)
  })

  it('thins with height: from a rooftop and when looking up at a hilltop', () => {
    const ground = heightFog(0.0075, 150, 1.6, 0)
    expect(heightFog(0.0075, 150, 12, 0)).toBeLessThan(ground)
    expect(heightFog(0.0075, 150, 1.6, 0.2)).toBeLessThan(ground)
    // looking down into the street is hazier than looking level
    expect(heightFog(0.0075, 150, 12, -0.08)).toBeGreaterThan(heightFog(0.0075, 150, 12, 0))
  })

  it('patches every fogged shader once', () => {
    patchFogChunks()
    patchFogChunks()
    expect(THREE.ShaderChunk.fog_vertex).toContain('vFogWorld')
    expect(THREE.ShaderChunk.fog_pars_fragment.match(/vFogWorld/g)?.length).toBe(1)
    expect(THREE.ShaderChunk.fog_fragment).toContain('fogThin')
    // the replace is silent if three ever renames its stub, which would drop the grade below high quality
    expect(THREE.ShaderChunk.tonemapping_pars_fragment).toContain('AgXToneMapping( color ), vec3')
  })
})
