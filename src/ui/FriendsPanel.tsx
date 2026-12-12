import { useEffect, useRef, useState } from 'react'
import { MODES } from '../game/lobbyConfig'
import { renameProfile, useProfile } from '../game/profile'
import { MAP, MAPS, usePickedMap } from '../map/theme'
import { joinRoom, leaveRoom, useNet } from '../net/netStore'
import { inviteLink } from '../net/relayUrl'

const CODE_LENGTH = 4
/** room for the Start button, which stays stuck to the bottom of the panel */
const START_BAR_PX = 90
const field = 'min-w-0 rounded-[3px] border border-white/20 bg-black/40 px-2.5 py-1.5 text-lg font-semibold text-ink outline-none focus:border-accent short:py-1 short:text-base'

/** With Friends: open a room or enter a friend's code, then press Start. */
export function FriendsPanel() {
  const net = useNet((n) => n)
  const name = useProfile().name
  const picked = usePickedMap()
  const [code, setCode] = useState(() => new URLSearchParams(window.location.search).get('room')?.toUpperCase().slice(0, CODE_LENGTH) ?? '')
  const [copied, setCopied] = useState(false)
  const join = (room: string) => void joinRoom(room, name, MAP, MODES.friends.sec)
  const box = useRef<HTMLDivElement>(null)
  // the panel sits under the mode buttons: bring it into view, clear of the Start button
  // only the Play panel's own scroll moves: scrollIntoView would also shove the whole page up on phones
  useEffect(() => {
    const el = box.current
    const scroller = el?.closest('.overflow-y-auto')
    if (!el || !scroller) return
    const hidden = el.getBoundingClientRect().bottom + START_BAR_PX - scroller.getBoundingClientRect().bottom
    // braces matter: newer browsers return a promise here, which React would try to call as a clean-up
    if (hidden > 0) {
      void scroller.scrollBy({ top: hidden, behavior: 'smooth' })
    }
  }, [net.status])

  if (picked !== MAP) return <p className="text-base text-accent">Load {MAPS[picked].name} first, then open or join a room.</p>

  if (net.status === 'joined')
    return (
      <div ref={box} className="rounded-[3px] border border-accent/50 bg-black/40 px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold uppercase tracking-widest text-ink/70">Room code</span>
          <span className="text-3xl font-extrabold tracking-[0.3em] text-accent-hi short:text-2xl">{net.room}</span>
        </div>
        <p className="text-sm text-ink/80">
          {net.peers.length ? `With you: ${net.peers.map((p) => p.name).join(', ')}` : 'Send the code or link to a friend. Up to 4 players.'}
        </p>
        <div className="mt-1.5 flex gap-2">
          <button
            type="button"
            className="btn-quiet flex-1 px-2 py-1.5 text-base"
            onClick={() => void navigator.clipboard?.writeText(inviteLink(window.location.href, net.room, MAP)).then(() => setCopied(true))}
          >
            {copied ? 'Link copied' : 'Copy invite link'}
          </button>
          <button type="button" className="btn-quiet px-3 py-1.5 text-base" onClick={leaveRoom}>
            Leave
          </button>
        </div>
      </div>
    )

  const busy = net.status === 'connecting'
  return (
    <div ref={box} className="grid gap-1.5">
      <input
        aria-label="Your name"
        placeholder="Your name"
        defaultValue={name}
        maxLength={16}
        onBlur={(e) => renameProfile(e.target.value)}
        className={field}
      />
      <button type="button" className="btn-quiet px-3 py-1.5 text-lg" disabled={busy} onClick={() => join('')}>
        Create a room
      </button>
      <form
        className="flex gap-1.5"
        onSubmit={(e) => {
          e.preventDefault()
          if (code.length === CODE_LENGTH) join(code)
        }}
      >
        <input aria-label="Room code" placeholder="Friend's code" value={code} maxLength={CODE_LENGTH} onChange={(e) => setCode(e.target.value.toUpperCase())} className={`${field} flex-1 tracking-[0.3em]`} />
        <button type="submit" className="btn-quiet px-4 py-1.5 text-lg" disabled={busy || code.length !== CODE_LENGTH}>
          Join
        </button>
      </form>
      {net.message && <p className={`text-sm ${net.status === 'error' ? 'text-danger-hi' : 'text-warn'}`}>{net.message}</p>}
      <p className="text-sm text-ink/60">Friends matches are for fun: nothing is recorded on-chain.</p>
    </div>
  )
}
