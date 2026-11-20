import { useEffect, useRef } from 'react'
import { listenerPose } from '../audio/spatial'
import { shotsSince } from '../bots/actors'
import { getChain } from '../chain/chainStore'
import { LOOT } from '../chain/rules'
import { CRATE_SPOTS } from '../game/crateSpots'
import { toRadar } from './radarMath'

const SIZE = 150
const R = SIZE / 2 - 4
const RANGE = 45
const SHOT_SHOW_SEC = 1.5

/** Top-left minimap under the chain badge: you (arrow), recent enemy gunfire (red), crates. */
export function Radar() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let id = 0
    const draw = () => {
      id = requestAnimationFrame(draw)
      const g = ref.current?.getContext('2d')
      if (!g) return
      const p = listenerPose
      g.clearRect(0, 0, SIZE, SIZE)
      g.save()
      g.translate(SIZE / 2, SIZE / 2)
      g.fillStyle = 'rgba(29,20,12,0.6)'
      g.strokeStyle = 'rgba(244,234,216,0.35)'
      g.beginPath()
      g.arc(0, 0, R, 0, Math.PI * 2)
      g.fill()
      g.stroke()
      g.beginPath()
      g.arc(0, 0, R / 2, 0, Math.PI * 2)
      g.stroke()

      const crates = getChain().crates
      CRATE_SPOTS.forEach(([x, , z], i) => {
        const c = crates[i]
        const pt = toRadar(x - p.x, z - p.z, p.fx, p.fz, RANGE, R, true)
        if (!pt) return
        g.fillStyle = c?.status === 'open' ? (c.tier ? LOOT[c.tier].color : '#888') + '88' : '#ffd27a'
        g.fillRect(pt[0] - 3.5, pt[1] - 3.5, 7, 7)
      })

      const now = performance.now() / 1000
      for (const s of shotsSince(now - SHOT_SHOW_SEC)) {
        if (s.shooter === 'player') continue
        const pt = toRadar(s.pos[0] - p.x, s.pos[2] - p.z, p.fx, p.fz, RANGE, R, true)
        if (!pt) continue
        g.globalAlpha = 1 - (now - s.at) / SHOT_SHOW_SEC
        g.fillStyle = '#ff3a2a'
        g.beginPath()
        g.arc(pt[0], pt[1], 4, 0, Math.PI * 2)
        g.fill()
        g.globalAlpha = 1
      }

      g.fillStyle = '#f4ead8'
      g.beginPath()
      g.moveTo(0, -8)
      g.lineTo(6, 6)
      g.lineTo(0, 3)
      g.lineTo(-6, 6)
      g.closePath()
      g.fill()
      g.restore()
    }
    id = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(id)
  }, [])
  return <canvas data-hud="radar" ref={ref} width={SIZE} height={SIZE} className="pointer-events-none absolute left-3 top-11" />
}
