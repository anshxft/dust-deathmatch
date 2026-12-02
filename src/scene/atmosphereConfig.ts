export type Quality = 'high' | 'medium' | 'low'

/** GPUs built into the CPU (laptops, office PCs): they run this game's high setting at ~20 fps. */
const INTEGRATED_GPU = /Intel|UHD|Iris|Radeon\(TM\) Graphics|Radeon Graphics|Vega \d|Microsoft Basic|SwiftShader|llvmpipe|Mali|Adreno|PowerVR/i

export function isIntegratedGpu(renderer: string): boolean {
  return INTEGRATED_GPU.test(renderer)
}

export function pickQuality(env: { isMobile: boolean; cores: number; gpu?: string; override?: Quality | null }): Quality {
  if (env.override) return env.override
  if (env.isMobile || env.cores <= 4) return 'low'
  return env.gpu && isIntegratedGpu(env.gpu) ? 'medium' : 'high'
}

/** The graphics card's name as the browser reports it ('' if it won't say). */
export function gpuName(): string {
  if (typeof document === 'undefined') return ''
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (!gl) return ''
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER))
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return name
  } catch {
    return ''
  }
}

/** Short form for the HUD: "ANGLE (Intel, Intel(R) UHD Graphics 620 (0x...) Direct3D11 ...)" -> "Intel(R) UHD Graphics 620". */
export function shortGpuName(renderer: string): string {
  const m = renderer.match(/ANGLE \([^,]*, ([^(,]+(?:\([^)]*\)[^(,]*)*?)\s*(?:\(0x|Direct3D|OpenGL|Vulkan|,|\))/)
  return (m ? m[1] : renderer).trim().slice(0, 40)
}

/** Wrap v into [center - half, center + half) so particles follow the camera without popping. */
export function wrapAround(v: number, center: number, half: number): number {
  const size = half * 2
  const rel = v - (center - half)
  return center - half + (((rel % size) + size) % size)
}

export function detectQuality(): Quality {
  if (typeof window === 'undefined') return 'high'
  const param = new URLSearchParams(window.location.search).get('quality')
  const override = param === 'high' || param === 'medium' || param === 'low' ? param : null
  const isMobile =
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || window.matchMedia('(pointer: coarse)').matches
  return pickQuality({ isMobile, cores: navigator.hardwareConcurrency ?? 8, gpu: gpuName(), override })
}

/**
 * postFx: 'full' = heat haze, ambient occlusion (N8AO), bloom, grading, SMAA; 'lite' keeps only the cheap single pass
 * that sets the look (bloom, tone mapping, grading) and drops the expensive full-screen passes; 'grade' is that pass
 * without bloom (its blur chain is the costly part): one cheap full-screen pass, so even low keeps the film look.
 */
export const QUALITY = {
  // dpr is a fixed render scale: a [min, max] range would just clamp the screen's own ratio, which is 1 on most PCs,
  // so medium and low would never render fewer pixels
  high: { dust: 1400, tumbleweeds: 8, shadowMap: 2048, postFx: 'full', dpr: 1 },
  medium: { dust: 900, tumbleweeds: 5, shadowMap: 2048, postFx: 'lite', dpr: 0.85 },
  low: { dust: 400, tumbleweeds: 3, shadowMap: 2048, postFx: 'grade', dpr: 0.75 },
} as const

/** Where auto quality steps down to when the frame rate sags (one step at a time), or null at the bottom. */
export const STEP_DOWN: Record<Quality, Quality | null> = { high: 'medium', medium: 'low', low: null }

/** Step down from this level when it holds less than this (fps): low is a last resort, only for a really slow PC. */
export const STEP_DOWN_BELOW: Record<Quality, number> = { high: 55, medium: 30, low: 0 }

/** Fog density for a camera `edgeDist` metres inside the map edge: base far away, much thicker in the storm's reach. */
export function stormFogDensity(edgeDist: number, base = 0.0075, extra = 0.045, reach = 30): number {
  const k = Math.min(1, Math.max(0, 1 - edgeDist / reach))
  return base + extra * k * k
}

/** Metres from an edge at which that side's dust storm starts to appear. */
export const STORM_REACH = 25

/** 0 = storm invisible, 1 = full; only shows when you walk up to that edge of the map. */
export function stormVisibility(edgeDist: number, reach = STORM_REACH): number {
  const t = Math.max(0, Math.min(1, 1 - edgeDist / reach))
  return t * t * (3 - 2 * t)
}
