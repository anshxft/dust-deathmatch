import { SNOW } from '../map/theme'
import { getSettings } from '../ui/settings'

/** Procedural placeholder sounds (WebAudio). Self-made, no asset files. Replace with recorded CC0 sounds in polish. */
export type SfxName = 'shot' | 'shot_pistol' | 'shot_heavy' | 'shot_sniper' | 'shot_smg' | 'shot_shotgun' | 'tail' | 'hit' | 'headshot' | 'kill' | 'reload' | 'step' | 'switch' | 'boom' | 'pop' | 'wind' | 'mag_out' | 'mag_in' | 'bolt' | 'clip' | 'pump' | 'animal' | 'ui_hover' | 'ui_click'

let ctx: AudioContext | null = null
let noise: AudioBuffer | null = null
let vol = 1
const outVol = (v: number) => { const s = getSettings(); return v * s.master * s.sfx }

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (!ctx) {
    ctx = new AudioContext()
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

function burst(a: AudioContext, out: AudioNode, at: number, dur: number, freq: number, gain: number, type: BiquadFilterType = 'lowpass') {
  if (!noise) return
  const src = a.createBufferSource()
  src.buffer = noise
  const filter = a.createBiquadFilter()
  filter.type = type
  filter.frequency.value = freq
  const g = a.createGain()
  g.gain.setValueAtTime(Math.max(0.0011, gain * vol), at)
  g.gain.exponentialRampToValueAtTime(0.001, at + dur)
  src.connect(filter).connect(g).connect(out)
  src.start(at)
  src.stop(at + dur)
}

function tone(a: AudioContext, out: AudioNode, at: number, dur: number, from: number, to: number, gain: number, type: OscillatorType = 'sine') {
  const o = a.createOscillator()
  o.type = type
  o.frequency.setValueAtTime(from, at)
  o.frequency.exponentialRampToValueAtTime(to, at + dur)
  const g = a.createGain()
  g.gain.setValueAtTime(Math.max(0.0011, gain * vol), at)
  g.gain.exponentialRampToValueAtTime(0.001, at + dur)
  o.connect(g).connect(out)
  o.start(at)
  o.stop(at + dur)
}

/** Recorded shots (public/sounds, credits in ASSET_CREDITS.md). Synth fallback until decoded or if decoding fails. */
const STEPS = ['step_1', 'step_2', 'step_3', 'step_4', 'step_5', 'step_6', 'step_7', 'step_8']
/** A sound is one file, or several takes of which one is picked at random each time (footsteps). */
const SAMPLE: Partial<Record<SfxName, [file: string | string[], rate: number]>> = {
  step: [STEPS, 1],
  hit: [['hit_1', 'hit_2', 'hit_3'], 1],
  headshot: [['head_1', 'head_2'], 1],
  animal: [['animal_1', 'animal_2', 'animal_3', 'animal_4', 'animal_5', 'animal_6'], 1],
  kill: ['kill', 1],
  switch: ['switch', 1],
  boom: ['boom', 1],
  pop: ['pop', 1],
  wind: ['wind', 1],
  shot: ['rifle', 1],
  shot_smg: ['rifle', 1.3],
  shot_pistol: ['pistol', 1],
  shot_heavy: ['heavy', 1],
  shot_sniper: ['sniper', 1],
  shot_shotgun: ['shotgun', 1],
  mag_out: ['reload_magout', 1],
  mag_in: ['reload_magin', 1],
  bolt: ['reload_bolt', 1],
  clip: ['reload_clip', 1],
  pump: ['reload_pump', 1],
}
const buffers = new Map<string, AudioBuffer>()
let loading = false

function loadSamples(a: AudioContext): void {
  if (loading) return
  loading = true
  for (const file of new Set(Object.values(SAMPLE).flatMap((v) => v[0]))) {
    fetch(`/sounds/${file}.ogg`)
      .then((r) => r.arrayBuffer())
      .then((b) => a.decodeAudioData(b))
      .then((buf) => buffers.set(file, buf))
      .catch(() => undefined) // keep the synth version
  }
}

function playSample(a: AudioContext, out: AudioNode, name: SfxName): boolean {
  const spec = SAMPLE[name]
  if (!spec) return false
  const takes = (Array.isArray(spec[0]) ? spec[0] : [spec[0]]).flatMap((f) => buffers.get(f) ?? [])
  const buf = takes[Math.floor(Math.random() * takes.length)]
  if (!buf) return false
  const src = a.createBufferSource()
  src.buffer = buf
  src.playbackRate.value = spec[1] * (0.96 + Math.random() * 0.08)
  const g = a.createGain()
  g.gain.value = vol
  src.connect(g).connect(out)
  // a gunshot in the cold, open town: two soft, dulled repeats off the far buildings, through the same panner as the shot
  if (name.startsWith('shot')) {
    for (const [delay, level, cutoff] of ECHOES) {
      const d = a.createDelay(1)
      d.delayTime.value = delay
      const lp = a.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = cutoff
      const eg = a.createGain()
      eg.gain.value = level * vol
      src.connect(d).connect(lp).connect(eg).connect(out)
    }
  }
  src.start()
  return true
}

/** [delay s, level, low-pass Hz] of each repeat of a shot. */
const ECHOES: [number, number, number][] = [[0.21, 0.28, 2400], [0.47, 0.14, 1400]]

function render(a: AudioContext, out: AudioNode, name: SfxName): void {
    loadSamples(a)
    const t = a.currentTime
    if (playSample(a, out, name)) {
      // snow underfoot: the recorded step plus a squeak-and-crunch of packed snow
      if (SNOW && name === 'step') {
        burst(a, out, t + 0.01, 0.07, 3800 + Math.random() * 1500, 0.22, 'highpass')
        burst(a, out, t + 0.045, 0.05, 5200 + Math.random() * 1500, 0.14, 'highpass')
        burst(a, out, t + 0.09, 0.04, 4200 + Math.random() * 1200, 0.09, 'highpass')
      }
      return
    }
    switch (name) {
      case 'shot':
        burst(a, out, t, 0.12, 3500, 0.5)
        tone(a, out, t, 0.09, 140, 50, 0.6, 'triangle')
        break
      case 'shot_pistol':
        burst(a, out, t, 0.08, 5000, 0.4)
        tone(a, out, t, 0.06, 260, 90, 0.4, 'triangle')
        break
      case 'shot_heavy':
        burst(a, out, t, 0.18, 2600, 0.6)
        tone(a, out, t, 0.14, 120, 40, 0.7, 'triangle')
        break
      case 'shot_smg':
        burst(a, out, t, 0.07, 4500, 0.38)
        tone(a, out, t, 0.05, 200, 80, 0.4, 'triangle')
        break
      case 'shot_shotgun':
        burst(a, out, t, 0.3, 1800, 0.8)
        tone(a, out, t, 0.2, 90, 35, 0.8, 'triangle')
        break
      case 'shot_sniper':
        burst(a, out, t, 0.35, 3000, 0.9)
        tone(a, out, t, 0.25, 110, 30, 0.9, 'sawtooth')
        burst(a, out, t + 0.12, 1.2, 700, 0.15)
        break
      case 'tail':
        // distant echo off the town walls
        burst(a, out, t + 0.08, 0.6, 600, 0.12)
        break
      case 'hit':
        tone(a, out, t, 0.05, 900, 600, 0.15, 'square')
        break
      case 'headshot':
        tone(a, out, t, 0.18, 1900, 1700, 0.25)
        break
      case 'kill':
        tone(a, out, t, 0.1, 700, 700, 0.2)
        tone(a, out, t + 0.09, 0.15, 1050, 1050, 0.2)
        break
      case 'ui_hover':
        tone(a, out, t, 0.05, 1900, 1600, 0.05, 'sine')
        break
      case 'ui_click':
        tone(a, out, t, 0.07, 700, 420, 0.16, 'triangle')
        burst(a, out, t, 0.03, 3200, 0.1, 'highpass')
        break
      case 'reload':
        burst(a, out, t, 0.04, 2500, 0.3, 'highpass')
        burst(a, out, t + 0.6, 0.05, 2000, 0.3, 'highpass')
        burst(a, out, t + 1.9, 0.06, 2200, 0.35, 'highpass')
        break
      case 'switch':
        burst(a, out, t, 0.03, 3000, 0.25, 'highpass')
        burst(a, out, t + 0.12, 0.04, 1800, 0.25, 'highpass')
        break
      case 'step':
        // heel thud + gravel crunch, slightly randomised so steps don't machine-gun
        burst(a, out, t, 0.06, 500 + Math.random() * 200, 0.4)
        burst(a, out, t + 0.025, 0.05, 2600 + Math.random() * 1200, 0.16, 'highpass')
        break
      case 'boom':
        burst(a, out, t, 0.9, 500, 0.9)
        tone(a, out, t, 0.6, 90, 30, 0.8, 'triangle')
        break
      case 'wind':
        // a rising-then-falling hiss: two long filtered noise swells
        burst(a, out, t, 2.6, 500, 0.18)
        burst(a, out, t + 0.6, 3.2, 1400, 0.1, 'bandpass')
        break
      case 'pop':
        burst(a, out, t, 0.08, 1500, 0.4)
        burst(a, out, t + 0.05, 1.4, 5000, 0.12, 'highpass')
        break
    }
}

/** Spatial falloff: full volume within REF_DIST, inverse beyond, silent past MAX_DIST. */
const REF_DIST = 4
const MAX_DIST = 90

/** The wind bed: a looping, filtered noise whose loudness and pitch follow the gusts (see scene/weather.ts). */
let windGain: GainNode | null = null
let windFilter: BiquadFilterNode | null = null
let whistleGain: GainNode | null = null

function startWind(a: AudioContext) {
  const len = a.sampleRate * 4
  const buf = a.createBuffer(1, len, a.sampleRate)
  const d = buf.getChannelData(0)
  let last = 0
  for (let i = 0; i < len; i += 1) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02 // brown noise: the low howl
    d[i] = last * 3.5
  }
  const src = a.createBufferSource()
  src.buffer = buf
  src.loop = true
  windFilter = a.createBiquadFilter()
  windFilter.type = 'lowpass'
  windGain = a.createGain()
  windGain.gain.value = 0
  src.connect(windFilter).connect(windGain).connect(a.destination)
  src.start()
  // thin whistle past corners: a narrow band of the same noise
  const whistle = a.createBufferSource()
  whistle.buffer = noise
  whistle.loop = true
  const band = a.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = 1700
  band.Q.value = 14
  whistleGain = a.createGain()
  whistleGain.gain.value = 0
  whistle.connect(band).connect(whistleGain).connect(a.destination)
  whistle.start()
}

export const sfx = {
  /** `level` 0..1 is how strong the wind is right now; `muffle` 0..1 is how much a wall is in the way (indoors). */
  setWind(level: number, muffle = 0): void {
    const v = outVol(1)
    if (v <= 0.01) return
    const a = audio()
    if (!a) return
    if (!windGain) startWind(a)
    const t = a.currentTime
    const open = 1 - 0.8 * muffle
    windFilter?.frequency.setTargetAtTime(220 + 700 * level * open, t, 0.3)
    windGain?.gain.setTargetAtTime(v * (0.05 + 0.3 * level) * open, t, 0.3)
    whistleGain?.gain.setTargetAtTime(v * 0.035 * Math.max(0, level - 0.4) * open, t, 0.4)
  },
  play(name: SfxName, volume = 1): void {
    if (outVol(volume) <= 0.01) return
    const a = audio()
    if (!a) return
    vol = outVol(volume)
    render(a, a.destination, name)
  },
  /** Plays a sound from a world position (panned + distance-attenuated relative to the listener). */
  playAt(name: SfxName, pos: [number, number, number], volume = 1): void {
    if (outVol(volume) <= 0.01) return
    const a = audio()
    if (!a) return
    vol = outVol(volume)
    const p = a.createPanner()
    p.panningModel = 'HRTF'
    p.distanceModel = 'inverse'
    p.refDistance = REF_DIST
    p.maxDistance = MAX_DIST
    p.rolloffFactor = 1.2
    p.positionX.value = pos[0]
    p.positionY.value = pos[1]
    p.positionZ.value = pos[2]
    p.connect(a.destination)
    render(a, p, name)
    setTimeout(() => p.disconnect(), 3000)
  },
  /** Moves the WebAudio listener to the camera. `fwd` is the unit look direction. */
  setListener(pos: [number, number, number], fwd: [number, number, number]): void {
    if (!ctx) return
    const l = ctx.listener
    if (l.positionX) {
      l.positionX.value = pos[0]
      l.positionY.value = pos[1]
      l.positionZ.value = pos[2]
      l.forwardX.value = fwd[0]
      l.forwardY.value = fwd[1]
      l.forwardZ.value = fwd[2]
      l.upX.value = 0
      l.upY.value = 1
      l.upZ.value = 0
    } else {
      // Firefox < 133 fallback
      l.setPosition(...pos)
      l.setOrientation(...fwd, 0, 1, 0)
    }
  },
}
