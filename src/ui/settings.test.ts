import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, loadSettings, sanitize, STORAGE_KEY, updateSettings } from './settings'

const memStore = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}

describe('settings', () => {
  it('falls back to defaults for garbage', () => {
    expect(sanitize(null)).toEqual(DEFAULT_SETTINGS)
    expect(sanitize({ master: 'loud', quality: 'ultra', crosshairColor: 'red' })).toEqual(DEFAULT_SETTINGS)
  })

  it('clamps numbers into range', () => {
    const s = sanitize({ sensitivity: 99, master: -1, crosshairSize: 1 })
    expect(s.sensitivity).toBe(3)
    expect(s.master).toBe(0)
    expect(s.crosshairSize).toBe(4)
  })

  it('round-trips through storage', () => {
    const store = memStore()
    updateSettings({ sensitivity: 1.7, quality: 'low', crosshairColor: '#00ff00' }, store)
    const loaded = loadSettings(store)
    expect(loaded.sensitivity).toBe(1.7)
    expect(loaded.quality).toBe('low')
    expect(loaded.crosshairColor).toBe('#00ff00')
  })

  it('survives broken JSON and throwing storage', () => {
    const store = memStore()
    store.setItem(STORAGE_KEY, '{nope')
    expect(loadSettings(store)).toEqual(DEFAULT_SETTINGS)
    const throwing = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    }
    expect(loadSettings(throwing)).toEqual(DEFAULT_SETTINGS)
    expect(() => updateSettings({ master: 0.5 }, throwing)).not.toThrow()
  })
})
