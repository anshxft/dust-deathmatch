import { describe, expect, it } from 'vitest'
import { breakOpen, RELOAD_CUES, RELOAD_STYLE, reloadPose, type ReloadStyle } from './reloadPose'

const STYLES = Object.keys(RELOAD_CUES) as ReloadStyle[]
const away = (s: ReloadStyle, p: number) => Math.hypot(...reloadPose(s, p).hand)

describe('reloadPose', () => {
  it('every gun rests before and after its reload', () => {
    for (const s of STYLES) {
      for (const p of [0, 1, 0.999]) {
        const r = reloadPose(s, p)
        expect(Math.abs(r.rx) + Math.abs(r.rz) + away(s, p), `${s} at ${p}`).toBeLessThan(0.02)
      }
    }
  })

  it('every gun has its own style and its sounds play on its motion', () => {
    expect(new Set(Object.values(RELOAD_STYLE)).size).toBe(12)
    for (const s of STYLES) {
      for (const c of RELOAD_CUES[s]) {
        // the hand is off the grip doing it, or the gun jolts (a mag seated with a slap, a cylinder flicked shut)
        const r = reloadPose(s, c.at)
        expect(r.reach > 0.2 || r.ty > 0.004, `${s} ${c.sfx}`).toBe(true)
      }
    }
  })

  it('rifle: muzzle tips up, the hand pulls the mag down, brings a fresh one, then racks the charging handle on the right', () => {
    expect(reloadPose('rifle', 0.5).rx).toBeGreaterThan(0.3)
    expect(reloadPose('rifle', 0.5).ty).toBeGreaterThan(0.03)
    expect(reloadPose('rifle', 0.15).hand[2]).toBeGreaterThan(0.05) // back along the gun to the magazine
    expect(reloadPose('rifle', 0.38).hand[1]).toBeLessThan(-0.1) // old mag pulled down and away
    expect(reloadPose('rifle', 0.5).magInHand).toBe(true)
    expect(reloadPose('rifle', 0.81).hand[0]).toBeGreaterThan(0.08)
  })

  it('the pistol comes up high and canted for its mag change', () => {
    expect(reloadPose('pistol', 0.5).rx).toBeGreaterThan(0.4)
    expect(reloadPose('pistol', 0.5).ty).toBeGreaterThan(0.05)
  })

  it('smg lifts its muzzle for the mag change too', () => {
    expect(reloadPose('smg', 0.45).rx).toBeGreaterThan(0.25)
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
    expect(reloadPose('breakopen', 0.3).ty).toBeGreaterThan(0.2) // lifted with the pitch, or it leaves the screen
  })

  it('bolt action opens the bolt before the mag swap and closes it after', () => {
    expect(reloadPose('bolt', 0.12).hand[0]).toBeGreaterThan(0.05)
    expect(reloadPose('bolt', 0.45).magInHand).toBe(true)
    expect(reloadPose('bolt', 0.86).hand[0]).toBeGreaterThan(0.05)
  })
})
