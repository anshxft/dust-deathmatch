import { useEffect, useState } from 'react'
import { holdClock, isMatchLive, useMatch } from '../game/matchStore'

const STEPS = ['3', '2', '1', 'Go']
const STEP_MS = 900

/** 3-2-1-Go over the first view of the match. The match clock waits for it (spawn protection already covers the player). */
export function Countdown() {
  const started = useMatch(() => isMatchLive()) // after the deploy screen lifts
  const [step, setStep] = useState(-1)
  useEffect(() => {
    if (!started) return
    holdClock(true)
    setStep(0)
    const ids = STEPS.map((_, i) => setTimeout(() => setStep(i), i * STEP_MS))
    const end = setTimeout(() => {
      holdClock(false)
      setStep(-1)
    }, STEPS.length * STEP_MS)
    return () => {
      ids.forEach(clearTimeout)
      clearTimeout(end)
      holdClock(false)
    }
  }, [started])
  if (step < 0) return null
  return (
    <div className="pointer-events-none absolute inset-0 z-40 grid place-items-center font-ui" aria-live="assertive">
      <div key={step} className="animate-[count-pop_0.9s_ease-out_both] text-[9rem] font-bold uppercase leading-none text-ink [text-shadow:0_4px_30px_rgba(0,0,0,0.6)]">
        {STEPS[step]}
      </div>
    </div>
  )
}
