import { BOMB_GOAL, DEFUSE_SEC, MAX_BLASTS } from '../game/bombSquad'
import { useBombs } from '../game/bombStore'
import { useLobby } from '../game/boot'
import { isTouchDevice } from '../input/touch'

const MESSAGE_MS = 2600

/** Bomb Squad's line under the clock: how many are safe, how long the live one has, and the defuse bar. */
export function BombHud() {
  const on = useLobby().mode === 'bomb'
  const s = useBombs((b) => b)
  if (!on) return null
  const fuse = s.live ? Math.ceil(s.live.fuse) : null
  const fresh = s.message && performance.now() - s.message.at < MESSAGE_MS
  return (
    <>
      <div data-hud="bombs" className="pointer-events-none absolute left-1/2 top-[7.4rem] -translate-x-1/2 touch:top-[6.6rem] whitespace-nowrap text-center font-ui font-bold uppercase tracking-widest text-ink [text-shadow:0_1px_3px_#000]">
        <div className="text-sm">
          <span className="text-success">Defused {s.defused}/{BOMB_GOAL}</span>
          <span className="mx-2 text-danger-hi">Blasts {s.blasts}/{MAX_BLASTS}</span>
          {fuse !== null && <span className={fuse <= 15 ? 'animate-pulse text-danger' : 'text-warn'}>Fuse {fuse}s</span>}
        </div>
        {fresh && <div key={s.message!.at} className="animate-[log-in_0.3s_ease-out] text-base text-warn">{s.message!.text}</div>}
      </div>
      {s.near && (
        <div className="pointer-events-none absolute left-1/2 top-[71%] touch:top-[59%] w-64 -translate-x-1/2 text-center font-ui font-bold uppercase tracking-wider text-ink [text-shadow:0_1px_3px_#000]">
          <div>{s.progress > 0 ? 'Defusing' : isTouchDevice() ? 'Hold the hand button to defuse' : 'Hold F to defuse'}</div>
          <div className="mt-1 h-2 overflow-hidden rounded bg-black/60">
            <div className="h-full bg-success" style={{ width: `${(s.progress / DEFUSE_SEC) * 100}%` }} />
          </div>
        </div>
      )}
    </>
  )
}
