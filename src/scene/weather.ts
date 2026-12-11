import { DISTRICT_BUILDINGS, TOWN_BUILDINGS } from '../map/town'
import { FLOOR_H } from '../map/building'

/**
 * One weather config for the whole scene: how hard it snows, how strong the wind blows, how thick the fog is.
 * `?weather=heavy` (or `light`) picks a preset; anything can be changed live with setWeather().
 */
export type Weather = { snowfall: number; wind: number; fog: number }

export const WEATHER_PRESETS: Record<'light' | 'heavy', Weather> = {
  light: { snowfall: 0.55, wind: 0.7, fog: 0.9 },
  heavy: { snowfall: 1, wind: 1.5, fog: 1.7 },
}

const fromUrl = (): Weather => {
  const q = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('weather')
  return { ...(q === 'heavy' ? WEATHER_PRESETS.heavy : WEATHER_PRESETS.light) }
}

export const weather: Weather = fromUrl()
export const setWeather = (w: Partial<Weather>) => Object.assign(weather, w)

/** A gust every GUST_EVERY seconds: 0 in the lull, up to 1 at the peak (a smooth pulse, so it swells and fades). */
const GUST_EVERY = 7.3
export function gustLevel(t: number): number {
  const p = (((t % GUST_EVERY) + GUST_EVERY) % GUST_EVERY) / GUST_EVERY
  return Math.pow(Math.sin(Math.PI * p), 4)
}

/** Shared by every swaying thing (pine boughs, cloth): clock and gust, written once a frame by Atmosphere. */
export const windUniforms = { uTime: { value: 0 }, uGust: { value: 0 } }

const ALL_FOOTPRINTS = [...TOWN_BUILDINGS.map((b) => b.def), ...DISTRICT_BUILDINGS]
/** True when the point is inside a building's footprint and under its roof (wind is muffled there). */
export function isIndoors(x: number, y: number, z: number): boolean {
  return ALL_FOOTPRINTS.some((d) => Math.abs(x - d.x) < d.w / 2 - 0.15 && Math.abs(z - d.z) < d.d / 2 - 0.15 && y < d.floors * FLOOR_H)
}
