import { useEffect, useRef } from 'react'
import { getBombs } from '../game/bombStore'
import { BOMB_SPOTS } from '../game/bombSpots'
import { listenerPose } from '../audio/spatial'
import { shotsSince } from '../bots/actors'
import { getChain } from '../chain/chainStore'
import { LOOT } from '../chain/rules'
import { CRATE_SPOTS } from '../game/crateSpots'
import { toRadar } from './radarMath'
import { SNOW } from '../map/theme'
import { CALLOUTS, calloutAt } from '../map/lanes'
import { DEPOT } from '../map/compound'
import { DISTRICT_BUILDINGS, LANDMARKS, TOWN_BUILDINGS } from '../map/town'

/** Building footprints drawn on the minimap: centre and half extents. */
const FOOTPRINTS = [...TOWN_BUILDINGS.map((b) => b.def), ...DISTRICT_BUILDINGS, ...LANDMARKS.buildings, { x: DEPOT.x, z: DEPOT.z, w: DEPOT.w, d: DEPOT.d }].map((d) => ({ x: d.x, z: d.z, hw: d.w / 2, hd: d.d / 2 }))

const SIZE = 184
const R = SIZE / 2 - 5
const GRID_M = 20
const COMPASS_W = 380
const COMPASS_H = 30
/** Degrees of heading the compass strip shows from edge to edge. */
const COMPASS_SPAN = 150
const CARDINALS: Record<number, string> = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }
const GROUND = SNOW ? '#5d6b75' : '#7a6240'
const ROOF = SNOW ? '#d9e0e6' : '#d8bd8a'

/** The heading strip across the top of the screen: north is -z. */
function drawCompass(g: CanvasRenderingContext2D, fx: number, fz: number) {
  const heading = (Math.atan2(fx, -fz) * 180) / Math.PI
  g.clearRect(0, 0, COMPASS_W, COMPASS_H)
  g.textAlign = 'center'
  for (let deg = 0; deg < 360; deg += 15) {
    const off = ((deg - heading + 540) % 360) - 180
    if (Math.abs(off) > COMPASS_SPAN / 2) continue
    const x = COMPASS_W / 2 + (off / COMPASS_SPAN) * COMPASS_W
    g.globalAlpha = 1 - (Math.abs(off) / (COMPASS_SPAN / 2)) ** 2
    const label = CARDINALS[deg] ?? String(deg)
    g.fillStyle = '#fff'
    g.fillRect(x - 0.5, 0, 1, CARDINALS[deg] ? 7 : 4)
    g.font = `${CARDINALS[deg] ? '800 16px' : '600 11px'} 'Barlow Condensed', sans-serif`
    g.fillText(label, x, 21)
  }
  g.globalAlpha = 1
  g.fillStyle = '#d9b25f'
  g.beginPath()
  g.moveTo(COMPASS_W / 2 - 5, COMPASS_H)
  g.lineTo(COMPASS_W / 2 + 5, COMPASS_H)
  g.lineTo(COMPASS_W / 2, COMPASS_H - 7)
  g.fill()
}
/** `?callouts` shows the whole neighbourhood on the dial, with every callout name (the debug view). */
const CALLOUT_DEBUG = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('callouts')
const RANGE = CALLOUT_DEBUG ? 110 : 45
const SHOT_SHOW_SEC = 1.5

/** Square top-left minimap (you, recent enemy gunfire in red, crates) and the compass strip. */
export function Radar() {
  const ref = useRef<HTMLCanvasElement>(null)
  const compass = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let id = 0
    const draw = () => {
      id = requestAnimationFrame(draw)
      const g = ref.current?.getContext('2d')
      if (!g) return
      const p = listenerPose
      const cg = compass.current?.getContext('2d')
      if (cg) drawCompass(cg, p.fx, p.fz)
      g.clearRect(0, 0, SIZE, SIZE)
      g.fillStyle = GROUND
      g.fillRect(0, 0, SIZE, SIZE)
      g.save()
      g.translate(SIZE / 2, SIZE / 2)

      // the world turns under you: a 20 m grid, then buildings as roofs seen from above
      const k = R / RANGE
      const toPx = (dx: number, dz: number): [number, number] => [(dx * -p.fz + dz * p.fx) * k, -(dx * p.fx + dz * p.fz) * k]
      const line = (a: [number, number], b: [number, number]) => {
        g.moveTo(...a)
        g.lineTo(...b)
      }
      g.strokeStyle = 'rgba(0,0,0,0.18)'
      g.lineWidth = 1
      g.beginPath()
      const reach = RANGE * 1.5
      for (let n = -reach; n <= reach; n += GRID_M) {
        const gx = n - (p.x % GRID_M)
        const gz = n - (p.z % GRID_M)
        line(toPx(gx, -reach), toPx(gx, reach))
        line(toPx(-reach, gz), toPx(reach, gz))
      }
      g.stroke()

      // the view cone
      g.fillStyle = 'rgba(255,255,255,0.16)'
      g.beginPath()
      g.moveTo(0, 0)
      g.arc(0, 0, R * 0.7, -Math.PI / 2 - 0.65, -Math.PI / 2 + 0.65)
      g.fill()

      g.fillStyle = ROOF
      g.strokeStyle = 'rgba(0,0,0,0.55)'
      for (const b of FOOTPRINTS) {
        const dx = b.x - p.x
        const dz = b.z - p.z
        if (Math.abs(dx) > reach + 12 || Math.abs(dz) > reach + 12) continue
        g.beginPath()
        const corners: Array<[number, number]> = [[-b.hw, -b.hd], [b.hw, -b.hd], [b.hw, b.hd], [-b.hw, b.hd]]
        corners.forEach(([cx, cz], i) => {
          const [px, py] = toPx(dx + cx, dz + cz)
          if (i === 0) g.moveTo(px, py)
          else g.lineTo(px, py)
        })
        g.closePath()
        g.fill()
        g.stroke()
      }
      // callout names; the one you are standing in is shown along the bottom edge
      g.font = "700 11px 'Barlow Condensed', sans-serif"
      g.textAlign = 'center'
      g.lineWidth = 3
      g.strokeStyle = 'rgba(0,0,0,0.75)'
      const here = calloutAt(p.x, p.z)?.name
      for (const c of CALLOUTS) {
        const [px, py] = toPx(c.x - p.x, c.z - p.z)
        if (c.name === here || (!CALLOUT_DEBUG && Math.hypot(px, py) > R * 0.85)) continue
        g.strokeText(c.name, px, py)
        g.fillStyle = '#fff'
        g.fillText(c.name, px, py)
      }
      if (here) {
        g.fillStyle = 'rgba(0,0,0,0.65)'
        g.fillRect(-SIZE / 2, SIZE / 2 - 18, SIZE, 18)
        g.fillStyle = '#ffd34d'
        g.font = "700 13px 'Barlow Condensed', sans-serif"
        g.fillText(here.toUpperCase(), 0, SIZE / 2 - 5)
      }

      const crates = getChain().crates
      CRATE_SPOTS.forEach(([x, , z], i) => {
        const c = crates[i]
        const pt = toRadar(x - p.x, z - p.z, p.fx, p.fz, RANGE, R, true)
        if (!pt) return
        g.fillStyle = c?.status === 'open' ? (c.tier ? LOOT[c.tier].color : '#888') + '88' : '#ffb199'
        g.fillRect(pt[0] - 3.5, pt[1] - 3.5, 7, 7)
      })

      const bomb = getBombs().live
      if (bomb) {
        const [bx, , bz] = BOMB_SPOTS[bomb.spot]
        // clamped to the edge like the crates, so a far bomb still shows which way to run
        const pt = toRadar(bx - p.x, bz - p.z, p.fx, p.fz, RANGE, R, true)
        if (pt) {
          g.fillStyle = Math.floor(performance.now() / 300) % 2 ? '#ff5747' : '#ffffff'
          g.beginPath()
          g.arc(pt[0], pt[1], 6, 0, Math.PI * 2)
          g.fill()
        }
      }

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

      g.fillStyle = '#ffd34d'
      g.strokeStyle = '#000'
      g.lineWidth = 1.5
      g.beginPath()
      g.moveTo(0, -8)
      g.lineTo(6, 6)
      g.lineTo(0, 3)
      g.lineTo(-6, 6)
      g.closePath()
      g.fill()
      g.stroke()
      g.restore()
    }
    id = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(id)
  }, [])
  return (
    <>
      <canvas data-hud="radar" ref={ref} width={SIZE} height={SIZE} className="pointer-events-none absolute left-3 top-6 border-2 border-black/60 shadow-[0_4px_18px_rgba(0,0,0,0.45)] outline outline-1 outline-white/25" />
      <canvas data-hud="compass" ref={compass} width={COMPASS_W} height={COMPASS_H} className="pointer-events-none absolute left-1/2 top-1.5 -translate-x-1/2 drop-shadow-[0_1px_2px_#000]" />
    </>
  )
}
