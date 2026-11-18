import { getSettings } from '../ui/settings'

/** Procedural placeholder sounds (WebAudio). Self-made, no asset files. Replace with recorded CC0 sounds in polish. */
export type SfxName = 'shot' | 'hit' | 'headshot' | 'kill' | 'reload' | 'step' | 'switch'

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

function burst(a: AudioContext, at: number, dur: number, freq: number, gain: number, type: BiquadFilterType = 'lowpass') {
  if (!noise) return
  const src = a.createBufferSource()
  src.buffer = noise
  const filter = a.createBiquadFilter()
  filter.type = type
  filter.frequency.value = freq
  const g = a.createGain()
  g.gain.setValueAtTime(Math.max(0.0011, gain * vol), at)
  g.gain.exponentialRampToValueAtTime(0.001, at + dur)
  src.connect(filter).connect(g).connect(a.destination)
  src.start(at)
  src.stop(at + dur)
}

function tone(a: AudioContext, at: number, dur: number, from: number, to: number, gain: number, type: OscillatorType = 'sine') {
  const o = a.createOscillator()
  o.type = type
  o.frequency.setValueAtTime(from, at)
  o.frequency.exponentialRampToValueAtTime(to, at + dur)
  const g = a.createGain()
  g.gain.setValueAtTime(Math.max(0.0011, gain * vol), at)
  g.gain.exponentialRampToValueAtTime(0.001, at + dur)
  o.connect(g).connect(a.destination)
  o.start(at)
  o.stop(at + dur)
}

export const sfx = {
  play(name: SfxName, volume = 1): void {
    if (outVol(volume) <= 0.01) return
    const a = audio()
    if (!a) return
    vol = outVol(volume)
    const t = a.currentTime
    switch (name) {
      case 'shot':
        burst(a, t, 0.12, 3500, 0.5)
        tone(a, t, 0.09, 140, 50, 0.6, 'triangle')
        break
      case 'hit':
        tone(a, t, 0.05, 900, 600, 0.15, 'square')
        break
      case 'headshot':
        tone(a, t, 0.18, 1900, 1700, 0.25)
        break
      case 'kill':
        tone(a, t, 0.1, 700, 700, 0.2)
        tone(a, t + 0.09, 0.15, 1050, 1050, 0.2)
        break
      case 'reload':
        burst(a, t, 0.04, 2500, 0.3, 'highpass')
        burst(a, t + 0.6, 0.05, 2000, 0.3, 'highpass')
        burst(a, t + 1.9, 0.06, 2200, 0.35, 'highpass')
        break
      case 'switch':
        burst(a, t, 0.03, 3000, 0.25, 'highpass')
        burst(a, t + 0.12, 0.04, 1800, 0.25, 'highpass')
        break
      case 'step':
        burst(a, t, 0.07, 400, 0.25)
        break
    }
  },
}
