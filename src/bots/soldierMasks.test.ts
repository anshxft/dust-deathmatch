import { describe, expect, test } from 'vitest'
import * as THREE from 'three'
import { maskShell } from './soldierMasks'

/** One flat triangle per entry, facing +z, skinned wholly to bone 0, centred on the given point. */
function triangles(...centres: [number, number, number][]): THREE.BufferGeometry {
  const pos = centres.flatMap(([x, y, z]) => [x - 0.01, y - 0.01, z, x + 0.01, y - 0.01, z, x, y + 0.02, z])
  const geo = new THREE.BufferGeometry()
  const n = pos.length / 3
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(Array(n).fill([0, 0, 1]).flat(), 3))
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4))
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array(n).fill([1, 0, 0, 0]).flat(), 4))
  return geo
}

describe('maskShell', () => {
  test('keeps the face, drops the helmet above it and lifts the cloth off the skin', () => {
    const shell = maskShell(triangles([0, 0.02, 0.1], [0, 0.16, 0.1]), new THREE.Matrix4(), [0])

    expect(shell.attributes.position.count).toBe(3)
    expect(shell.attributes.position.getZ(0)).toBeCloseTo(0.104, 5)
  })

  test('unwraps a triangle across the back of the head without smearing the whole texture over it', () => {
    const shell = maskShell(triangles([0, 0, -0.07]), new THREE.Matrix4(), [0])
    const us = [0, 1, 2].map((i) => shell.attributes.uv.getX(i))

    expect(Math.max(...us) - Math.min(...us)).toBeLessThan(0.1)
  })
})
