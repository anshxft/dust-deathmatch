import { useEffect, useMemo } from 'react'
import { TOWN_BARRIERS, TOWN_BOUNDS, TOWN_SOLIDS, TOWN_SPAWNS } from '../map/town'
import { DECOR_SOLIDS } from '../map/decorSolids'
import { Bot } from './Bot'
import { DIFFICULTY, type DifficultyName } from './brain'
import { buildNavGrid } from './navGrid'
import { buildNavMesh } from './navMesh'
import { BOT_MASKS } from './soldierMasks'

export const BOT_NAMES = ['Jesse', 'Cole', 'Hank', 'Wyatt', 'Doc', 'Billy', 'Clay', 'Ruby', 'Belle', 'Silas', 'Mae', 'Rusty', 'Ike']

const COLORS = ['#7a4b3a', '#4f5d6b', '#6b6b3a', '#5a3f5f', '#3f5f4f', '#7a6a3a', '#4a4a4a', '#6e3f3f', '#3f4f6e']

function difficultyFromUrl(): DifficultyName {
  const v = new URLSearchParams(window.location.search).get('bots')
  return v === 'easy' || v === 'pro' ? v : 'normal'
}

/** All AI opponents. `count` bots start on spawns other than the player's (index `playerSpawn`). */
export function Bots({ count = 9, playerSpawn = 1 }: { count?: number; playerSpawn?: number }) {
  // barriers too: the map edge and the invisible stair ramps block a walker like any wall
  const grid = useMemo(() => buildNavGrid([...TOWN_SOLIDS, ...DECOR_SOLIDS, ...TOWN_BARRIERS], TOWN_BOUNDS), [])
  useEffect(() => {
    // bots path on the grid until the navmesh WASM is ready (well under a second)
    buildNavMesh([...TOWN_SOLIDS, ...DECOR_SOLIDS, ...TOWN_BARRIERS], TOWN_BOUNDS)
      .then((ok) => ok || console.warn('navmesh build failed; bots keep using the grid'))
      .catch((e: unknown) => console.warn('navmesh unavailable; bots keep using the grid', e))
  }, [])
  const difficulty = DIFFICULTY[difficultyFromUrl()]
  const urlCount = Number(new URLSearchParams(window.location.search).get('botcount'))
  const n = Number.isFinite(urlCount) && new URLSearchParams(window.location.search).has('botcount') ? Math.max(0, Math.min(13, urlCount)) : count
  const starts = TOWN_SPAWNS.filter((_, i) => i !== playerSpawn).slice(0, n)
  return (
    <>
      {starts.map((s, i) => (
        <Bot key={i} id={`bot-${i}`} grid={grid} difficulty={difficulty} spawns={TOWN_SPAWNS} start={s.pos} color={COLORS[i % COLORS.length]} mask={BOT_MASKS[i % BOT_MASKS.length]} />
      ))}
    </>
  )
}
