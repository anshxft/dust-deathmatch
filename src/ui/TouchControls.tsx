import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type ReactNode } from 'react'
import { addTouchLook, isTouchDevice, isTouchPlaying, setTouchButtons, setTouchPlaying, type TouchButtons } from '../input/touch'
import { placeControl, resetLayout, setEditingLayout, SIZE_RANGE, useTouchLayout, type ControlId } from '../input/touchLayout'
import { useHud } from './hudStore'
import { useBackpack } from '../game/backpack'
import { useChain } from '../chain/chainStore'

const STICK_RADIUS = 50
/** finger pixels -> mouse pixels for look drags (phones need a stronger look) */
const LOOK_GAIN = 2.2
const TAP_MS = 120
const SIZE_STEP = 0.1

type Stick = { id: number; ox: number; oy: number; x: number; y: number }

const clampStick = (v: number) => Math.max(-STICK_RADIUS, Math.min(STICK_RADIUS, v))

/* small line icons so the buttons read at a glance, like a mobile shooter */
const icon = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" className="h-1/2 w-1/2" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    {d}
  </svg>
)
const ICONS = {
  fire: icon(
    <>
      <circle cx="12" cy="12" r="7" />
      <path d="M12 2v5M12 17v5M2 12h5M17 12h5" />
    </>,
  ),
  aim: icon(
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="2" />
    </>,
  ),
  jump: icon(<path d="M12 19V5M5 12l7-7 7 7" />),
  crouch: icon(<path d="M12 5v14M5 12l7 7 7-7" />),
  reload: icon(
    <>
      <path d="M20 11a8 8 0 1 0-2.3 5.7" />
      <path d="M20 4v7h-7" />
    </>,
  ),
  use: icon(<path d="M7 12V6a1.5 1.5 0 0 1 3 0v5M10 11V4.5a1.5 1.5 0 0 1 3 0V11M13 11V5.5a1.5 1.5 0 0 1 3 0V12M16 9.5a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.7L4 13" />),
  pause: icon(<path d="M9 5v14M15 5v14" />),
  prone: icon(<path d="M3 17h18M6 13h9l3 4M9 9a2 2 0 1 0 0-.1" />),
  sprint: icon(<path d="M13 4a1.5 1.5 0 1 0 0 .1M9 20l3-6 3 2v5M7 11l4-3 4 1 2 3M12 14l-2-4" />),
  leanL: icon(<path d="M15 5l-7 7 7 7" />),
  leanR: icon(<path d="M9 5l7 7-7 7" />),
  drop: icon(<path d="M12 4v11M7 11l5 5 5-5M5 20h14" />),
  bag: icon(<path d="M6 8h12l-1 12H7L6 8zM9 8V6a3 3 0 0 1 6 0v2M10 13h4" />),
}

const SLOT_SHORT = ['Rifle', 'Pistol', 'Sniper', 'Nade', 'Knife']
const BAG_ITEMS: Array<['medkit' | 'bandage' | 'inhaler', string]> = [
  ['medkit', 'Medkit'],
  ['bandage', 'Bandage'],
  ['inhaler', 'Inhaler'],
]
/** extra classes for a toggle that is on */
const ON = ' !border-[#ffd27a] !bg-[#d4913f]/55'

const round =
  'flex select-none items-center justify-center rounded-full border border-white/35 bg-white/10 text-white/90 shadow-[0_2px_10px_rgba(0,0,0,0.35)] backdrop-blur-[2px] active:scale-95 active:bg-white/30'

/** On-screen controls for phones: move stick, drag-to-look, edge buttons and a weapon hotbar — all movable in edit mode. */
export function TouchControls() {
  const [playing, setPlaying] = useState(isTouchPlaying())
  // the open-crate hand only shows when a crate is in reach
  const nearCrate = useChain((s) => s.nearCrate) !== null
  const canUse = useHud((s) => s.useText) !== null
  const holdingGun = useHud((s) => s.slot < 3)
  const [stick, setStick] = useState<Stick | null>(null)
  const [, setOrientation] = useState(0)
  const [selected, setSelected] = useState<ControlId>('fire')
  // tap-to-toggle states, like other mobile shooters
  const [aimOn, setAimOn] = useState(false)
  const [crouchOn, setCrouchOn] = useState(false)
  const [proneOn, setProneOn] = useState(false)
  const [sprintOn, setSprintOn] = useState(false)
  const [leanDir, setLeanDir] = useState(0)
  const [bagOpen, setBagOpen] = useState(false)
  const pack = useBackpack()
  const { layout, editing } = useTouchLayout()
  const slot = useHud((s) => s.slot)
  const lookId = useRef<number | null>(null)
  const last = useRef<{ x: number; y: number } | null>(null)
  const dragging = useRef<{ id: ControlId; pointer: number } | null>(null)

  useEffect(() => {
    const on = () => setPlaying(isTouchPlaying())
    const turn = () => setOrientation((n) => n + 1)
    document.addEventListener('pointerlockchange', on)
    window.addEventListener('resize', turn)
    return () => {
      document.removeEventListener('pointerlockchange', on)
      window.removeEventListener('resize', turn)
    }
  }, [])

  if (!isTouchDevice() || (!playing && !editing)) return null
  const portrait = window.innerHeight > window.innerWidth

  /** absolute placement of a control from the saved layout (centre point + scale) */
  const at = (id: ControlId): CSSProperties => ({
    position: 'absolute',
    left: `${layout[id].x}%`,
    top: `${layout[id].y}%`,
    transform: `translate(-50%, -50%) scale(${layout[id].s})`,
  })

  // ---- edit mode: drag controls around, resize the selected one ----
  if (editing) {
    const startDrag = (id: ControlId) => (e: RPointerEvent<HTMLDivElement>) => {
      e.stopPropagation()
      e.currentTarget.setPointerCapture(e.pointerId)
      dragging.current = { id, pointer: e.pointerId }
      setSelected(id)
    }
    const drag = (e: RPointerEvent<HTMLDivElement>) => {
      const d = dragging.current
      if (!d || d.pointer !== e.pointerId) return
      placeControl(d.id, { x: (e.clientX / window.innerWidth) * 100, y: (e.clientY / window.innerHeight) * 100 })
    }
    const endDrag = () => {
      dragging.current = null
    }
    const resize = (step: number) => placeControl(selected, { s: layout[selected].s + step })
    const editable = (id: ControlId, body: ReactNode) => (
      <div
        key={id}
        style={at(id)}
        onPointerDown={startDrag(id)}
        onPointerMove={drag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className={`pointer-events-auto rounded-full outline-dashed outline-2 outline-offset-4 ${selected === id ? 'outline-[#ffd27a]' : 'outline-white/30'}`}
      >
        <div className="pointer-events-none">{body}</div>
      </div>
    )
    const tool = 'rounded bg-black/70 px-3 py-1.5 font-ui text-sm font-bold uppercase tracking-wider text-[#f4ead8] active:bg-[#d4913f]/70'
    return (
      <div className="absolute inset-0 z-[60] touch-none select-none bg-black/35" style={{ touchAction: 'none' }}>
        {editable('stick', <div className="h-[100px] w-[100px] rounded-full border-2 border-white/40 bg-white/10" />)}
        {editable('leftFire', <div className={`${round} h-14 w-14`}>{ICONS.fire}</div>)}
        {editable('fire', <div className={`${round} h-[76px] w-[76px]`}>{ICONS.fire}</div>)}
        {editable('aim', <div className={`${round} h-12 w-12`}>{ICONS.aim}</div>)}
        {editable('jump', <div className={`${round} h-12 w-12`}>{ICONS.jump}</div>)}
        {editable('crouch', <div className={`${round} h-12 w-12`}>{ICONS.crouch}</div>)}
        {editable('reload', <div className={`${round} h-11 w-11`}>{ICONS.reload}</div>)}
        {editable('use', <div className={`${round} h-10 w-10`}>{ICONS.use}</div>)}
        {editable('pause', <div className={`${round} h-10 w-10`}>{ICONS.pause}</div>)}
        {editable('prone', <div className={`${round} h-12 w-12`}>{ICONS.prone}</div>)}
        {editable('sprint', <div className={`${round} h-12 w-12`}>{ICONS.sprint}</div>)}
        {editable('leanL', <div className={`${round} h-11 w-11`}>{ICONS.leanL}</div>)}
        {editable('leanR', <div className={`${round} h-11 w-11`}>{ICONS.leanR}</div>)}
        {editable('bag', <div className={`${round} h-11 w-11`}>{ICONS.bag}</div>)}
        {editable('drop', <div className={`${round} h-10 w-10`}>{ICONS.drop}</div>)}
        {editable(
          'hotbar',
          <div className="flex gap-1">
            {SLOT_SHORT.map((n) => (
              <div key={n} className="h-11 w-12 rounded-md border border-white/30 bg-black/40" />
            ))}
          </div>,
        )}
        <div className="absolute left-1/2 top-[38%] flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2">
          <div className="rounded bg-black/60 px-3 py-1 text-center font-ui text-sm text-[#f1d6a6]">Drag any control · selected: {selected}</div>
          <div className="flex gap-2">
            <button type="button" className={tool} disabled={layout[selected].s <= SIZE_RANGE[0]} onClick={() => resize(-SIZE_STEP)}>
              − Size
            </button>
            <button type="button" className={tool} disabled={layout[selected].s >= SIZE_RANGE[1]} onClick={() => resize(SIZE_STEP)}>
              + Size
            </button>
            <button type="button" className={tool} onClick={resetLayout}>
              Reset
            </button>
            <button type="button" className={`${tool} bg-[#d4913f] text-[#1b120a]`} onClick={() => setEditingLayout(false)}>
              Done
            </button>
          </div>
        </div>
      </div>
    )
  }

  // ---- play mode ----
  const moveStick = (s: Stick) => {
    const dx = s.x - s.ox
    const dy = s.y - s.oy
    const len = Math.hypot(dx, dy)
    const k = len > STICK_RADIUS ? STICK_RADIUS / len : 1
    setStick(s)
    setTouchButtons({ right: (dx * k) / STICK_RADIUS, forward: (-dy * k) / STICK_RADIUS })
  }
  const onStickDown = (e: RPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    moveStick({ id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY })
  }
  const onStickMove = (e: RPointerEvent<HTMLDivElement>) => {
    if (stick && e.pointerId === stick.id) moveStick({ ...stick, x: e.clientX, y: e.clientY })
  }
  const onStickUp = (e: RPointerEvent<HTMLDivElement>) => {
    if (stick && e.pointerId !== stick.id) return
    setStick(null)
    setTouchButtons({ forward: 0, right: 0 })
  }

  const lookDown = (e: RPointerEvent<HTMLElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    lookId.current = e.pointerId
    last.current = { x: e.clientX, y: e.clientY }
  }
  const lookMove = (e: RPointerEvent<HTMLElement>) => {
    if (e.pointerId !== lookId.current || !last.current) return
    addTouchLook((e.clientX - last.current.x) * LOOK_GAIN, (e.clientY - last.current.y) * LOOK_GAIN)
    last.current = { x: e.clientX, y: e.clientY }
  }
  const lookUp = (e: RPointerEvent<HTMLElement>) => {
    if (e.pointerId !== lookId.current) return
    lookId.current = null
    last.current = null
  }

  /** Hold-to-act button; with `look` the same finger also steers the aim while held (fire buttons). */
  const hold = (key: keyof TouchButtons, look = false) => ({
    onPointerDown: (e: RPointerEvent<HTMLButtonElement>) => {
      e.stopPropagation()
      setTouchButtons({ [key]: true } as Partial<TouchButtons>)
      if (look) lookDown(e)
    },
    onPointerMove: look ? lookMove : undefined,
    onPointerUp: (e: RPointerEvent<HTMLButtonElement>) => {
      setTouchButtons({ [key]: false } as Partial<TouchButtons>)
      if (look) lookUp(e)
    },
    onPointerCancel: () => setTouchButtons({ [key]: false } as Partial<TouchButtons>),
  })
  /** one-shot tap (toggles live in component state, see above) */
  const tap = (fn: () => void) => ({
    onPointerDown: (e: RPointerEvent<HTMLButtonElement>) => {
      e.stopPropagation()
      fn()
    },
  })
  /** a key-press style pulse the player reads once */
  const pulse = (key: 'crouchToggle' | 'prone') => {
    setTouchButtons({ [key]: true } as Partial<TouchButtons>)
    setTimeout(() => setTouchButtons({ [key]: false } as Partial<TouchButtons>), TAP_MS)
  }
  const tapSlot = (n: number) => {
    setTouchButtons({ slot: n })
    setTimeout(() => setTouchButtons({ slot: null }), TAP_MS)
  }
  const btn = (id: ControlId, size: string, label: string, body: ReactNode, handlers: object) => (
    <button key={id} type="button" aria-label={label} style={at(id)} className={`pointer-events-auto ${round} ${size}`} {...handlers}>
      {body}
    </button>
  )

  const home = layout.stick
  const stickStyle: CSSProperties = stick
    ? { position: 'fixed', left: stick.ox - STICK_RADIUS, top: stick.oy - STICK_RADIUS }
    : { ...at('stick'), transform: `translate(-50%, -50%) scale(${home.s})` }
  return (
    // controls stay clear of the notch and the home indicator; the 3D view behind still fills the screen
    <div
      className="absolute z-20 touch-none select-none"
      style={{ touchAction: 'none', top: 'env(safe-area-inset-top)', right: 'env(safe-area-inset-right)', bottom: 'env(safe-area-inset-bottom)', left: 'env(safe-area-inset-left)' }}
    >
      {portrait && (
        <div data-hud="rotate" className="pointer-events-none absolute inset-x-6 top-1/3 rounded-md bg-black/60 px-4 py-3 text-center font-ui text-base text-[#f1d6a6]">
          Turn your phone sideways for the best controls
        </div>
      )}

      {/* right side: drag anywhere to look */}
      <div className="absolute bottom-0 right-0 top-0 w-[60%]" onPointerDown={lookDown} onPointerMove={lookMove} onPointerUp={lookUp} onPointerCancel={lookUp} />

      {/* left side: the move stick follows the thumb */}
      <div className="absolute bottom-0 left-0 top-[30%] w-[40%]" onPointerDown={onStickDown} onPointerMove={onStickMove} onPointerUp={onStickUp} onPointerCancel={onStickUp} />
      <div className="pointer-events-none rounded-full border-2 border-white/30 bg-white/10" style={{ ...stickStyle, width: STICK_RADIUS * 2, height: STICK_RADIUS * 2 }}>
        <div
          className="absolute h-12 w-12 rounded-full bg-white/45 shadow-[0_2px_8px_rgba(0,0,0,0.4)]"
          style={{
            left: STICK_RADIUS - 24 + (stick ? clampStick(stick.x - stick.ox) : 0),
            top: STICK_RADIUS - 24 + (stick ? clampStick(stick.y - stick.oy) : 0),
          }}
        />
      </div>

      {btn('leftFire', 'h-14 w-14', 'Fire', ICONS.fire, hold('fire', true))}
      {btn('fire', 'h-[76px] w-[76px] border-white/50 bg-white/15', 'Fire', ICONS.fire, hold('fire', true))}
      {btn('aim', 'h-12 w-12' + (aimOn ? ON : ''), 'Aim', ICONS.aim, tap(() => {
        setAimOn(!aimOn)
        setTouchButtons({ aim: !aimOn })
      }))}
      {btn('jump', 'h-12 w-12', 'Jump', ICONS.jump, hold('jump'))}
      {btn('crouch', 'h-12 w-12' + (crouchOn ? ON : ''), 'Crouch', ICONS.crouch, tap(() => {
        setCrouchOn(!crouchOn)
        setProneOn(false)
        pulse('crouchToggle')
      }))}
      {btn('prone', 'h-12 w-12' + (proneOn ? ON : ''), 'Prone', ICONS.prone, tap(() => {
        setProneOn(!proneOn)
        setCrouchOn(false)
        pulse('prone')
      }))}
      {btn('sprint', 'h-12 w-12' + (sprintOn ? ON : ''), 'Sprint', ICONS.sprint, tap(() => {
        setSprintOn(!sprintOn)
        setTouchButtons({ sprint: !sprintOn })
      }))}
      {btn('leanL', 'h-11 w-11' + (leanDir < 0 ? ON : ''), 'Lean left', ICONS.leanL, tap(() => {
        const next = leanDir < 0 ? 0 : -1
        setLeanDir(next)
        setTouchButtons({ lean: next })
      }))}
      {btn('leanR', 'h-11 w-11' + (leanDir > 0 ? ON : ''), 'Lean right', ICONS.leanR, tap(() => {
        const next = leanDir > 0 ? 0 : 1
        setLeanDir(next)
        setTouchButtons({ lean: next })
      }))}
      {btn('bag', 'h-11 w-11' + (bagOpen ? ON : ''), 'Backpack', ICONS.bag, tap(() => setBagOpen(!bagOpen)))}
      {bagOpen && (
        <div className="pointer-events-auto absolute flex flex-col gap-1.5 rounded-md bg-black/60 p-2" style={{ left: layout.bag.x + 4 + '%', top: layout.bag.y + '%' }}>
          {BAG_ITEMS.map(([item, name]) => (
            <button
              key={item}
              type="button"
              disabled={!pack[item]}
              onPointerDown={(e) => {
                e.stopPropagation()
                setTouchButtons({ useItem: item })
                setTimeout(() => setTouchButtons({ useItem: null }), TAP_MS)
                setBagOpen(false)
              }}
              className="rounded border border-white/25 bg-white/10 px-3 py-1.5 text-left font-ui text-sm font-semibold uppercase tracking-wide text-white disabled:opacity-35"
            >
              {name} ×{pack[item]}
            </button>
          ))}
        </div>
      )}
      {btn('reload', 'h-11 w-11', 'Reload', ICONS.reload, hold('reload'))}
      {(nearCrate || canUse) && btn('use', 'h-14 w-14 animate-pulse border-[#ffd27a] bg-[#d4913f]/45', nearCrate ? 'Open crate' : 'Use', ICONS.use, hold('interact'))}
      {holdingGun && btn('drop', 'h-10 w-10', 'Drop gun', ICONS.drop, hold('drop'))}
      {btn('pause', 'h-10 w-10', 'Pause', ICONS.pause, {
        onPointerDown: (e: RPointerEvent<HTMLButtonElement>) => {
          e.stopPropagation()
          setTouchPlaying(false)
        },
      })}

      {/* weapon hotbar */}
      <div className="pointer-events-none flex gap-1" style={at('hotbar')}>
        {SLOT_SHORT.map((name, i) => (
          <button
            key={name}
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation()
              tapSlot(i)
            }}
            className={`pointer-events-auto flex h-11 w-12 select-none flex-col items-center justify-center rounded-md border font-ui text-[10px] font-semibold uppercase tracking-wide ${
              slot === i ? 'border-[#ffd27a] bg-[#d4913f]/45 text-white' : 'border-white/25 bg-black/35 text-white/75'
            }`}
          >
            <span className="text-sm leading-none">{i + 1}</span>
            {name}
          </button>
        ))}
      </div>
    </div>
  )
}
