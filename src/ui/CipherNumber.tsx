import { useEffect, useState } from 'react'

const HEX = '0123456789abcdef'
const SCRAMBLE_MS = 700
const TICK_MS = 45

const scramble = (length: number) => Array.from({ length }, () => HEX[Math.floor(Math.random() * HEX.length)]).join('')

/** A freshly decrypted number: a moment of ciphertext, then the value settles with a glow. */
export function CipherNumber({ value, prefix = '' }: { value: number; prefix?: string }) {
  const [noise, setNoise] = useState<string | null>(null)
  /** the value whose landing has played: shown again from a hidden tab, it stays still */
  const [landed, setLanded] = useState<number | null>(null)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const started = performance.now()
    const id = setInterval(() => {
      if (performance.now() - started >= SCRAMBLE_MS) {
        clearInterval(id)
        setNoise(null)
        return
      }
      setNoise(scramble(Math.max(3, String(value).length + 1)))
    }, TICK_MS)
    return () => clearInterval(id)
  }, [value])

  return (
    <span
      onAnimationEnd={() => setLanded(value)}
      className={noise !== null ? 'inline-block font-mono text-fhe/70' : `inline-block text-fhe ${landed === value ? '' : 'animate-[cipher-land_0.45s_ease-out]'}`}
    >
      {noise ?? `${prefix}${value}`}
    </span>
  )
}
