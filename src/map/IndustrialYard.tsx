import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { FLARE_RED, LATTICE, PIPE_GREY, TANK_WHITE, type Pipe } from './landmarks'
import { LANDMARKS } from './town'

/** Painted steel for the oil works' round members: white tanks, grey pipe, galvanised lattice, rust-red flare stack. */
const PAINT: Record<string, { metalness: number; roughness: number }> = {
  [TANK_WHITE]: { metalness: 0.25, roughness: 0.45 },
  [PIPE_GREY]: { metalness: 0.6, roughness: 0.42 },
  [LATTICE]: { metalness: 0.75, roughness: 0.4 },
  [FLARE_RED]: { metalness: 0.4, roughness: 0.6 },
}
const UP = new THREE.Vector3(0, 1, 0)

/** One instanced cylinder per paint; each instance runs from a to b with radius r. */
function PipeBatch({ color, pipes, segments }: { color: string; pipes: Pipe[]; segments: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const geo = useMemo(() => new THREE.CylinderGeometry(1, 1, 1, segments, 1).translate(0, 0.5, 0), [segments])
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color, ...(PAINT[color] ?? PAINT[PIPE_GREY]) }), [color])
  useLayoutEffect(() => {
    const m = mesh.current
    if (!m) return
    const a = new THREE.Vector3()
    const d = new THREE.Vector3()
    const q = new THREE.Quaternion()
    const mx = new THREE.Matrix4()
    pipes.forEach((p, i) => {
      a.set(...p.a)
      d.set(...p.b).sub(a)
      q.setFromUnitVectors(UP, d.clone().normalize())
      mx.compose(a, q, new THREE.Vector3(p.r, d.length(), p.r))
      m.setMatrixAt(i, mx)
    })
    m.instanceMatrix.needsUpdate = true
    m.computeBoundingSphere()
    m.raycast = () => {} // colliders are the hidden boxes in landmarks.ts
  }, [pipes])
  return <instancedMesh ref={mesh} args={[geo, mat, pipes.length]} castShadow receiveShadow />
}

/** Tanks, pipe runs, the lattice tower and the flare stack of the oil works (landmarks.ts). */
export function IndustrialYard() {
  const groups = useMemo(() => {
    const by = new Map<string, Pipe[]>()
    for (const p of LANDMARKS.pipes) by.set(p.color, [...(by.get(p.color) ?? []), p])
    return [...by.entries()]
  }, [])
  // big tanks need a smooth outline; thin lattice members read fine with a few sides
  return (
    <group>
      {groups.map(([color, pipes]) => (
        <PipeBatch key={color} color={color} pipes={pipes} segments={color === LATTICE ? 6 : 28} />
      ))}
    </group>
  )
}
