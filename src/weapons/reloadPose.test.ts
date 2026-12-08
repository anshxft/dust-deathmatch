import { describe, expect, it } from 'vitest'
import { breakOpen, RELOAD_CUES, RELOAD_STYLE, reloadPose, type ReloadStyle } from './reloadPose'

const STYLES = Object.keys(RELOAD_CUES) as ReloadStyle[]
const away = (s: ReloadStyle, p: number) => Math.hypot(...reloadPose(s, p).hand)

describe('reloadPose', () => {
  it('every gun rests before and after its reload', () => {
    for (const s of STYLES) {
      for (const p of [0, 1, 0.999]) {
        const r = reloadPose(s, p)
        const off = Math.abs(r.rx) + Math.abs(r.rz) + Math.abs(r.ry) + Math.hypot(...r.at) + away(s, p) + Math.hypot(...r.rhand)
        expect(off, `${s} at ${p}`).toBeLessThan(0.02)
      }
    }
  })

  it('every gun is brought up toward the middle of the screen to be worked on', () => {
    for (const s of STYLES) {
      const { at } = reloadPose(s, 0.5)
      expect(at[0], s).toBeLessThan(-0.08)
      expect(at[1], s).toBeGreaterThan(0.06)
    }
  })

  it('every gun has its own style and its sounds play on its motion', () => {
    expect(new Set(Object.values(RELOAD_STYLE)).size).toBe(12)
    for (const s of STYLES) {
      for (const c of RELOAD_CUES[s]) {
        // a hand is off the gun's grip doing it, or the gun jolts (a mag seated with a slap, a cylinder flicked shut)
        const r = reloadPose(s, c.at)
        expect(r.reach > 0.2 || r.rreach > 0.2 || r.ty > 0.004, `${s} ${c.sfx}`).toBe(true)
      }
    }
  })

  it('hands go to the gun’s real magazine', () => {
    const g: Parameters<typeof reloadPose>[2] = { mag: [0, -0.2, 0.3], grip: [0, 0, 0.5] }
    expect(reloadPose('rifle', 0.185, g).hand).toEqual([0, -0.2, 0.3])
    expect(reloadPose('carbine', 0.15, g).hand).toEqual([0, -0.2, 0.3])
  })

  it('rifle: the left hand pulls the mag out to the side, brings a fresh one, then racks the handle on the right', () => {
    expect(reloadPose('rifle', 0.28).hand[0]).toBeLessThan(-0.1)
    expect(reloadPose('rifle', 0.37).hand[1]).toBeLessThan(-0.3) // old mag carried down and away
    expect(reloadPose('rifle', 0.5).magInHand).toBe(true)
    expect(reloadPose('rifle', 0.76).hand[0]).toBeGreaterThan(0.08)
    expect(reloadPose('rifle', 0.5).rx).toBeGreaterThan(0.3)
  })

  it('revolver tips the muzzle up to dump the empties', () => {
    expect(reloadPose('revolver', 0.27).rx).toBeGreaterThan(0.5)
  })

  it('shotgun rolls belly-up and loads shell by shell before one pump', () => {
    expect(reloadPose('shotgun', 0.5).rz).toBeGreaterThan(0.8)
    expect(RELOAD_CUES.shotgun.filter((c) => c.sfx === 'clip').length).toBe(4)
    expect(reloadPose('shotgun', 0.87).hand[2]).toBeGreaterThan(0.08)
  })

  it('coach gun breaks open, takes two shells with the barrels down, and snaps shut', () => {
    expect(breakOpen(0)).toBe(0)
    expect(breakOpen(0.5)).toBe(1)
    expect(breakOpen(0.95)).toBe(0)
    expect(RELOAD_CUES.breakopen.filter((c) => c.sfx === 'clip').every((c) => breakOpen(c.at) === 1)).toBe(true)
    expect(reloadPose('breakopen', 0.3).rx).toBeGreaterThan(0.5) // muzzle up to drop the empties
  })

  it('bolt action: the right hand works the bolt before and after the left swaps the mag', () => {
    expect(reloadPose('bolt', 0.12).rhand[0]).toBeGreaterThan(0.05)
    expect(reloadPose('bolt', 0.45).magInHand).toBe(true)
    expect(reloadPose('bolt', 0.86).rhand[0]).toBeGreaterThan(0.05)
  })
})
