import { useEffect, useRef } from 'react'
import { addAfterEffect, addEffect, useFrame, useThree } from '@react-three/fiber'
import { isMatchLive } from '../game/matchStore'

/**
 * `?bench`: a self-test for "why is it slow on my PC". During a match it switches one cost off at a time and prints
 * the fps and the CPU time (our JavaScript, per frame) for each, so a screenshot says where the frame goes.
 * Whichever step makes fps jump is the bottleneck; if even "nothing drawn" stays slow, it is not the rendering.
 */
const STEPS = ['normal', 'half resolution', 'effects off', 'town hidden', 'props hidden', 'far houses gone', 'trees hidden', 'bots hidden', 'nothing drawn'] as const
/** Which part of the scene each step hides (object names). */
const HIDES: Partial<Record<(typeof STEPS)[number], string>> = {
  'town hidden': 'world',
  'props hidden': 'decor',
  'far houses gone': 'modern',
  'trees hidden': 'forest',
  'bots hidden': 'targets',
}
const SETTLE_SEC = 4 // switching effects recompiles shaders; don't count that
const MEASURE_SEC = 3

export function Bench({ setFx }: { setFx: (on: boolean) => void }) {
  const scene = useThree((s) => s.scene)
  const setDpr = useThree((s) => s.setDpr)
  const dpr = useThree((s) => s.viewport.dpr)
  const st = useRef({ step: 0, t: 0, frames: 0, time: 0, cpu: 0, frameCpu: 0, baseDpr: 0, rows: [] as string[] })
  const box = useRef<HTMLPreElement | null>(null)

  useEffect(() => {
    const el = document.createElement('pre')
    el.style.cssText = 'position:fixed;left:50%;top:80px;transform:translateX(-50%);z-index:9999;margin:0;padding:12px 16px;background:#000d;color:#fff;font:15px monospace;pointer-events:none'
    el.textContent = 'BENCH: start the match, then stand still'
    document.body.appendChild(el)
    box.current = el
    let began = 0
    const offBefore = addEffect(() => {
      began = performance.now()
    })
    const offAfter = addAfterEffect(() => {
      st.current.frameCpu = performance.now() - began
    })
    return () => {
      el.remove()
      offBefore()
      offAfter()
    }
  }, [])

  const apply = (name: (typeof STEPS)[number] | null) => {
    setDpr(name === 'half resolution' ? st.current.baseDpr / 2 : st.current.baseDpr)
    setFx(name !== 'effects off' && name !== 'nothing drawn')
    for (const [step, part] of Object.entries(HIDES)) {
      const object = scene.getObjectByName(part)
      if (object) object.visible = name !== step
    }
    scene.visible = name !== 'nothing drawn'
  }

  useFrame((_, dt) => {
    const s = st.current
    const name = STEPS[s.step]
    if (!name || !box.current || !isMatchLive() || dt > 0.5) return
    if (s.t === 0) {
      s.baseDpr ||= dpr
      apply(name)
    }
    s.t += dt
    if (s.t > SETTLE_SEC) {
      s.frames += 1
      s.time += dt
      s.cpu += s.frameCpu
    }
    box.current.textContent = [...s.rows, `testing: ${name}...`].join('\n')
    if (s.time < MEASURE_SEC) return
    s.rows.push(`${name.padEnd(16)} ${(s.frames / s.time).toFixed(0).padStart(3)} fps   cpu ${(s.cpu / s.frames).toFixed(1)} ms`)
    Object.assign(s, { step: s.step + 1, t: 0, frames: 0, time: 0, cpu: 0 })
    if (s.step < STEPS.length) return
    apply(null)
    box.current.textContent = [...s.rows, 'DONE - take a screenshot'].join('\n')
  })
  return null
}
