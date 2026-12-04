import * as THREE from 'three'

/**
 * Aerial perspective for every fogged material in the game (three's fog chunks, patched once at start-up):
 * - height fog: the dust is thickest at the ground and thins with height, so far hilltops and the church tower stand
 *   out of the haze while the street floor fades into it;
 * - sun-tinted: looking toward the sun the haze brightens to a warm white, looking away it is a cool blue-grey, so the
 *   light has a direction. SkyDome blends its horizon with the same colours, so land and sky meet without a seam.
 */

/** Late-morning sun direction (shared with Atmosphere's light and sky). */
export const SUN_DIR = new THREE.Vector3(-0.55, 0.62, 0.42).normalize()
/** How quickly the dust thins with height (per metre). */
export const FOG_FALLOFF = 0.028
/** Haze tint away from the sun (times the fog colour) and the warm glow toward it. */
const AWAY_TINT = [0.96, 0.98, 1.02]
const SUN_GLOW = [1.0, 0.96, 0.88]
const SUN_GLOW_MIX = 0.35
const SUN_POWER = 5

/**
 * Fog factor (0..1) along a ray, the JS twin of the GLSL below: exp2 fog whose density decays as exp(-b * height),
 * integrated along the ray from a camera at height `camY` with direction y-component `dirY` over `dist` metres.
 */
export function heightFog(density: number, dist: number, camY: number, dirY: number, b = FOG_FALLOFF): number {
  const k = b * dirY * dist
  const along = Math.abs(k) > 1e-4 ? (1 - Math.exp(-k)) / k : 1
  const thin = Math.exp(-b * Math.max(camY, 0)) * along
  return 1 - Math.exp(-density * density * dist * dist * thin)
}

const v3 = (a: number[]) => `vec3(${a.map((x) => x.toFixed(3)).join(', ')})`

let patched = false
export function patchFogChunks(): void {
  if (patched) return
  patched = true
  const C = THREE.ShaderChunk
  C.fog_pars_vertex = '#ifdef USE_FOG\n\tvarying float vFogDepth;\n\tvarying vec3 vFogWorld;\n#endif'
  // world position from the view-space one: the view rotation is orthonormal, so its inverse is its transpose
  C.fog_vertex = '#ifdef USE_FOG\n\tvFogDepth = - mvPosition.z;\n\tvFogWorld = cameraPosition + transpose( mat3( viewMatrix ) ) * mvPosition.xyz;\n#endif'
  C.fog_pars_fragment = C.fog_pars_fragment.replace('varying float vFogDepth;', 'varying float vFogDepth;\n\tvarying vec3 vFogWorld;')
  C.fog_fragment = `#ifdef USE_FOG
	vec3 fogRay = vFogWorld - cameraPosition;
	float fogDist = length( fogRay );
	vec3 fogDir = fogRay / max( fogDist, 1e-4 );
	#ifdef FOG_EXP2
		float fogK = ${FOG_FALLOFF.toFixed(4)} * fogDir.y * fogDist;
		float fogAlong = abs( fogK ) > 1e-4 ? ( 1.0 - exp( - fogK ) ) / fogK : 1.0;
		float fogThin = exp( - ${FOG_FALLOFF.toFixed(4)} * max( cameraPosition.y, 0.0 ) ) * fogAlong;
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * fogDist * fogDist * fogThin );
	#else
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
	#endif
	float fogSun = pow( max( dot( fogDir, ${v3(SUN_DIR.toArray())} ), 0.0 ), ${SUN_POWER.toFixed(1)} );
	vec3 fogTint = mix( fogColor * ${v3(AWAY_TINT)}, ${v3(SUN_GLOW)}, fogSun * ${SUN_GLOW_MIX.toFixed(2)} );
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogTint, fogFactor );
#endif`
}

/** GLSL for SkyDome: the fog's horizon colour in a direction, so the sky meets the land in the same haze. */
export const SKY_HAZE_GLSL = `
vec3 hazeColor(vec3 dir, vec3 fogColor) {
  float s = pow(max(dot(normalize(dir), ${v3(SUN_DIR.toArray())}), 0.0), ${SUN_POWER.toFixed(1)});
  return mix(fogColor * ${v3(AWAY_TINT)}, ${v3(SUN_GLOW)}, s * ${SUN_GLOW_MIX.toFixed(2)});
}`
