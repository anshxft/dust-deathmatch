/**
 * Dev-only page (/hud-preview.html): the match HUD and phone controls over a still of the map, with no 3D,
 * so the layout can be checked and screenshotted on any machine. Query: ?dead, ?map=sand, ?notch, ?desktop.
 */
import { createRoot } from 'react-dom/client'
import '../index.css'
import { setHud } from '../ui/hudStore'
import { endDeploy, markStarted, matchKill, startMatch } from '../game/matchStore'
import { setTouchPlaying } from '../input/touch'
import { Hud } from '../ui/Hud'
import { KillFeed, LiveBoard, TopBar } from '../ui/MatchHud'
import { Radar } from '../ui/Radar'
import { TouchControls } from '../ui/TouchControls'

const q = new URLSearchParams(location.search)
const desktop = q.has('desktop')
if (!desktop) document.documentElement.classList.add('touch')
// fake an iPhone's Dynamic Island insets (headless browsers report none)
if (q.has('notch')) document.documentElement.style.cssText = '--sal: 59px; --sar: 59px; --sab: 21px; --sat: 0px'

startMatch([
  { id: 'player', name: 'You' },
  { id: 'cole', name: 'Cole' },
  { id: 'doc', name: 'Doc' },
  { id: 'hank', name: 'Hank' },
  { id: 'wyatt', name: 'Wyatt' },
  { id: 'jesse', name: 'Jesse' },
])
const kills: Array<[string, string, boolean]> = [
  ['player', 'doc', false], ['player', 'hank', true], ['cole', 'wyatt', false], ['player', 'jesse', false], ['doc', 'player', false],
  ['player', 'wyatt', false], ['hank', 'cole', true], ['player', 'cole', false], ['cole', 'doc', false], ['player', 'hank', false],
  ['wyatt', 'jesse', false], ['cole', 'hank', true], ['doc', 'wyatt', false], ['cole', 'jesse', false], ['hank', 'player', false],
  ['cole', 'doc', false], ['cole', 'player', true],
]
for (const [k, v, h] of kills) matchKill(k, v, h)
markStarted()
endDeploy()
setTouchPlaying(true)

const dead = q.has('dead')
setHud({
  ammo: 27, mag: 45, hp: dead ? 0 : 72, helmet: true, slot: 0, gunName: 'AR-15',
  dead, respawnIn: 4,
  killedBy: dead ? { id: 'cole', headshot: true } : null,
  killcam: dead ? { killerId: 'cole', weapon: 'Rifle', distance: 7, dealt: 102, taken: 120, headshot: true, killerHp: 48 } : null,
})

const map = q.get('map') === 'sand' ? 'sand' : 'snow'
createRoot(document.getElementById('root')!).render(
  <div className="relative h-full w-full">
    <img src={`/maps/${map}.jpg`} alt="" className="absolute inset-0 h-full w-full object-cover" />
    <Hud />
    <Radar />
    <TopBar />
    <LiveBoard />
    <KillFeed />
    <TouchControls />
    {q.has('notch') && <div className="pointer-events-none absolute z-[99] rounded-full bg-black" style={{ left: 16, top: '50%', width: 34, height: 120, transform: 'translateY(-50%)' }} />}
  </div>,
)
