import * as THREE from 'three'
import { SNOW } from '../map/theme'

/**
 * Aerial perspective for every fogged material in the game (three's fog chunks, patched once at start-up):
 * - height fog: the dust is thickest at the ground and thins with height, so far hilltops and the church tower stand
 *   out of the haze while the street floor fades into it;
 * - sun-tinted: looking toward the sun the haze brightens to a warm white, looking away it is a cool blue-grey, so the
 *   light has a direction. SkyDome blends its horizon with the same colours, so land and sky meet without a seam.
 */

/** Low winter sun in the north-west, ahead of you down the main street (long shadows, sunlight through the trees); late-morning sun direction was (shared with Atmosphere's light and sky). */
export const SUN_DIR = (SNOW ? new THREE.Vector3(-0.62, 0.4, -0.5) : new THREE.Vector3(-0.55, 0.62, 0.42)).normalize()
/** How quickly the dust thins with height (per metre). */
export const FOG_FALLOFF = 0.028
/** Haze tint away from the sun (times the fog colour) and the warm glow toward it. */
const AWAY_TINT = [0.96, 0.98, 1.02]
const SUN_GLOW = SNOW ? [1.0, 0.93, 0.8] : [1.0, 0.96, 0.88]
const SUN_GLOW_MIX = SNOW ? 0.55 : 0.35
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

/** The film grade, shared by the post chain (high) and the tone mapper (below high). */
export const GRADE = SNOW
  ? { saturation: -0.14, brightness: 0.005, contrast: 0.15 } // winter: drained browns, deeper shadows, snow short of white
  : { saturation: 0.08, brightness: 0.04, contrast: 0.12 }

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
	vec3 fogBase = fogColor;
	#ifdef TONE_MAPPING
		fogBase = pow( fogColor, vec3( 2.2 ) ); // drawing straight to the screen, three hands this over display-encoded
	#endif
	vec3 fogTint = mix( fogBase * ${v3(AWAY_TINT)}, ${v3(SUN_GLOW)}, fogSun * ${SUN_GLOW_MIX.toFixed(2)} );
	#ifdef TONE_MAPPING
		fogTint = linearToOutputTexel( vec4( toneMapping( fogTint ), 1.0 ) ).rgb; // same grade as what it covers
	#endif
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogTint, fogFactor );
#endif`
  // below high quality there is no post pass, so its grade lives in the tone mapper (THREE.CustomToneMapping)
  C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace(
    'vec3 CustomToneMapping( vec3 color ) { return color; }',
    `vec3 CustomToneMapping( vec3 color ) {
	vec3 c = pow( AgXToneMapping( color ), vec3( 1.0 / 2.2 ) ); // grade in display space, like the post pass
	c += ( dot( c, vec3( 1.0 / 3.0 ) ) - c ) * ${(GRADE.saturation > 0 ? 1 - 1 / (1.001 - GRADE.saturation) : -GRADE.saturation).toFixed(4)};
	c = ( c + ${(GRADE.brightness - 0.5).toFixed(3)} ) / ${(1 - GRADE.contrast).toFixed(3)} + 0.5;
	return pow( clamp( c, 0.0, 1.0 ), vec3( 2.2 ) );
}`,
  )
}

/** GLSL for SkyDome: the fog's horizon colour in a direction, so the sky meets the land in the same haze. */
export const SKY_HAZE_GLSL = `
vec3 hazeColor(vec3 dir, vec3 fogColor) {
  float s = pow(max(dot(normalize(dir), ${v3(SUN_DIR.toArray())}), 0.0), ${SUN_POWER.toFixed(1)});
  return mix(fogColor * ${v3(AWAY_TINT)}, ${v3(SUN_GLOW)}, s * ${SUN_GLOW_MIX.toFixed(2)});
}`
