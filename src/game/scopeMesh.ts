import { useGLTF } from '@react-three/drei'
import type * as THREE from 'three'
import type { GunId } from '../weapons/loadout'
import { SCOPE_MOUNT, type ScopeKind } from './scopes'

export const SCOPE_URL: Record<ScopeKind, string> = { red: '/models/scopeRed.glb', '2x': '/models/scope2x.glb', '4x': '/models/scope4x.glb' }

export function useScopeModels(): Record<ScopeKind, THREE.Object3D> {
  const red = useGLTF(SCOPE_URL.red).scene
  const two = useGLTF(SCOPE_URL['2x']).scene
  const four = useGLTF(SCOPE_URL['4x']).scene
  return { red, '2x': two, '4x': four }
}

/** Clamps a copy of the scope model onto a gun model (still in its own space); named so it can be shown or hidden. */
export function mountScope(gun: THREE.Object3D, id: GunId, kind: ScopeKind, scope: THREE.Object3D): THREE.Object3D | null {
  const at = SCOPE_MOUNT[id]
  if (!at) return null
  const s = scope.clone()
  s.name = `att_${kind}`
  s.position.set(at[0], at[1], 0)
  gun.add(s)
  return s
}
