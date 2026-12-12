import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type ReactNode } from 'react'
import { useBombs } from '../game/bombStore'
import { addTouchLook, isTouchDevice, isTouchPlaying, setTouchButtons, setTouchPlaying, type TouchButtons } from '../input/touch'
import { CONTROL_PX, placeControl, resetLayout, setEditingLayout, SIZE_RANGE, useTouchLayout, type ControlId } from '../input/touchLayout'
import { useHud } from './hudStore'
import { useBackpack } from '../game/backpack'
import { useChain } from '../chain/chainStore'
import { VitalsStrip } from './Hud'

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
/** names shown in the layout editor */
const LABELS: Record<ControlId, string> = {
  stick: 'Move stick', leftFire: 'Left fire', fire: 'Fire', aim: 'Aim', jump: 'Jump', crouch: 'Crouch', reload: 'Reload', use: 'Use',
  pause: 'Pause', hotbar: 'Weapons', prone: 'Prone', sprint: 'Sprint', leanL: 'Lean left', leanR: 'Lean right', bag: 'Backpack', drop: 'Drop gun',
}
const BAG_ITEMS: Array<['medkit' | 'bandage' | 'inhaler', string]> = [
  ['medkit', 'Medkit'],
  ['bandage', 'Bandage'],
  ['inhaler', 'Inhaler'],
]
/** extra classes for a toggle that is on: lit in the signal colour, like a switch */
const ON = ' !border-accent-hi !bg-accent/85 !text-on-accent'

const round = 'touch-btn select-none'
/** the main trigger: bigger, ringed in the signal colour */
const FIRE = ' !border-2 !border-accent/90 !text-accent-hi'
/** a control's size at scale 1, from the shared table the overlap test checks */
const px = (id: ControlId): CSSProperties => ({ width: CONTROL_PX[id].w, height: CONTROL_PX[id].h })

/** On-screen controls for phones: move stick, drag-to-look, edge buttons and a weapon hotbar — all movable in edit mode. */
export function TouchControls() {
  const [playing, setPlaying] = useState(isTouchPlaying())
  // the open-crate hand only shows when a crate is in reach
  const nearCrate = useChain((s) => s.nearCrate) !== null
  const canUse = useHud((s) => s.useText) !== null
  const nearBomb = useBombs((s) => s.near)
  const holdingGun = useHud((s) => s.slot < 3)
  // while dead the death screen owns the middle of the screen; only pause stays
  const dead = useHud((s) => s.dead)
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

  useEffect(() => {
    if (!dead) return
    // fingers held when the controls vanish never send pointerup: let go of everything they were holding
    setStick(null)
    lookId.current = null
    last.current = null
    setTouchButtons({ forward: 0, right: 0, fire: false, jump: false, reload: false, interact: false, drop: false })
  }, [dead])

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
        className={`pointer-events-auto rounded-full outline-dashed outline-2 outline-offset-4 ${selected === id ? 'outline-[#ffb199]' : 'outline-white/30'}`}
      >
        <div className="pointer-events-none">{body}</div>
      </div>
    )
    const tool = 'plate-sm px-3.5 py-2 font-ui text-sm font-bold uppercase tracking-wider text-ink active:bg-accent/70 disabled:opacity-40'
    return (
      <div className="absolute inset-0 z-[60] touch-none select-none bg-black/35" style={{ touchAction: 'none' }}>
        {editable('stick', <div className="rounded-full border-2 border-white/30 bg-black/25" style={px('stick')} />)}
        {editable('leftFire', <div className={round} style={px('leftFire')}>{ICONS.fire}</div>)}
        {editable('fire', <div className={round + FIRE} style={px('fire')}>{ICONS.fire}</div>)}
        {editable('aim', <div className={round} style={px('aim')}>{ICONS.aim}</div>)}
        {editable('jump', <div className={round} style={px('jump')}>{ICONS.jump}</div>)}
        {editable('crouch', <div className={round} style={px('crouch')}>{ICONS.crouch}</div>)}
        {editable('reload', <div className={round} style={px('reload')}>{ICONS.reload}</div>)}
        {editable('use', <div className={round} style={px('use')}>{ICONS.use}</div>)}
        {editable('pause', <div className={round} style={px('pause')}>{ICONS.pause}</div>)}
        {editable('prone', <div className={round} style={px('prone')}>{ICONS.prone}</div>)}
        {editable('sprint', <div className={round} style={px('sprint')}>{ICONS.sprint}</div>)}
        {editable('leanL', <div className={round} style={px('leanL')}>{ICONS.leanL}</div>)}
        {editable('leanR', <div className={round} style={px('leanR')}>{ICONS.leanR}</div>)}
        {editable('bag', <div className={round} style={px('bag')}>{ICONS.bag}</div>)}
        {editable('drop', <div className={round} style={px('drop')}>{ICONS.drop}</div>)}
        {editable(
          'hotbar',
          <div className="flex flex-col gap-1" style={px('hotbar')}>
            <VitalsStrip />
            <div className="flex gap-1">
              {SLOT_SHORT.map((n) => (
                <div key={n} className="plate-sm h-[46px] flex-1" />
              ))}
            </div>
          </div>,
        )}
        <div className="absolute left-1/2 top-[38%] flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2">
          <div className="plate-sm px-3 py-1 text-center font-ui text-sm font-semibold text-ink">Drag a control to move it. Selected: {LABELS[selected]}</div>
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
            <button type="button" className={`${tool} !bg-accent !text-on-accent`} onClick={() => setEditingLayout(false)}>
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
  const btn = (id: ControlId, extra: string, label: string, body: ReactNode, handlers: object) => (
    <button key={id} type="button" aria-label={label} style={{ ...at(id), ...px(id) }} className={`pointer-events-auto ${round}${extra}`} {...handlers}>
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
      style={{ touchAction: 'none', top: 'var(--sat)', right: 'var(--sar)', bottom: 'var(--sab)', left: 'var(--sal)' }}
    >
      {portrait && (
        <div data-hud="rotate" className="plate pointer-events-none absolute inset-x-6 top-1/3 px-4 py-3 text-center font-ui text-base font-semibold text-ink">
          Turn your phone sideways for the best controls
        </div>
      )}

      {!dead && (
        <>
      {/* right side: drag anywhere to look */}
      <div className="absolute bottom-0 right-0 top-0 w-[60%]" onPointerDown={lookDown} onPointerMove={lookMove} onPointerUp={lookUp} onPointerCancel={lookUp} />

      {/* left side: the move stick follows the thumb */}
      <div className="absolute bottom-0 left-0 top-[30%] w-[40%]" onPointerDown={onStickDown} onPointerMove={onStickMove} onPointerUp={onStickUp} onPointerCancel={onStickUp} />
      <div className={`pointer-events-none rounded-full border-2 bg-black/25 ${stick ? 'border-white/45' : 'border-white/25'}`} style={{ ...stickStyle, width: STICK_RADIUS * 2, height: STICK_RADIUS * 2 }}>
        <div
          className="absolute h-12 w-12 rounded-full border border-white/70 bg-white/55 shadow-[0_2px_10px_rgba(0,0,0,0.45)]"
          style={{
            left: STICK_RADIUS - 24 + (stick ? clampStick(stick.x - stick.ox) : 0),
            top: STICK_RADIUS - 24 + (stick ? clampStick(stick.y - stick.oy) : 0),
          }}
        />
      </div>

      {btn('leftFire', '', 'Fire', ICONS.fire, hold('fire', true))}
      {btn('fire', FIRE, 'Fire', ICONS.fire, hold('fire', true))}
      {btn('aim', (aimOn ? ON : ''), 'Aim', ICONS.aim, tap(() => {
        setAimOn(!aimOn)
        setTouchButtons({ aim: !aimOn })
      }))}
      {btn('jump', '', 'Jump', ICONS.jump, hold('jump'))}
      {btn('crouch', (crouchOn ? ON : ''), 'Crouch', ICONS.crouch, tap(() => {
        setCrouchOn(!crouchOn)
        setProneOn(false)
        pulse('crouchToggle')
      }))}
      {btn('prone', (proneOn ? ON : ''), 'Prone', ICONS.prone, tap(() => {
        setProneOn(!proneOn)
        setCrouchOn(false)
        pulse('prone')
      }))}
      {btn('sprint', (sprintOn ? ON : ''), 'Sprint', ICONS.sprint, tap(() => {
        setSprintOn(!sprintOn)
        setTouchButtons({ sprint: !sprintOn })
      }))}
      {btn('leanL', (leanDir < 0 ? ON : ''), 'Lean left', ICONS.leanL, tap(() => {
        const next = leanDir < 0 ? 0 : -1
        setLeanDir(next)
        setTouchButtons({ lean: next })
      }))}
      {btn('leanR', (leanDir > 0 ? ON : ''), 'Lean right', ICONS.leanR, tap(() => {
        const next = leanDir > 0 ? 0 : 1
        setLeanDir(next)
        setTouchButtons({ lean: next })
      }))}
      {btn('bag', (bagOpen ? ON : ''), 'Backpack', ICONS.bag, tap(() => setBagOpen(!bagOpen)))}
      {bagOpen && (
        <div className="plate pointer-events-auto absolute flex flex-col gap-1 p-1.5" style={{ left: layout.bag.x + 4 + '%', top: layout.bag.y + '%' }}>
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
              className="flex min-w-32 items-baseline justify-between gap-4 border-l-2 border-accent bg-white/5 px-3 py-1.5 text-left font-ui text-[15px] font-bold uppercase tracking-wide text-white active:bg-accent/40 disabled:border-white/20 disabled:opacity-40"
            >
              {name}
              <span className="tabular-nums text-ink/70">{pack[item]}</span>
            </button>
          ))}
        </div>
      )}
      {btn('reload', '', 'Reload', ICONS.reload, hold('reload'))}
      {(nearCrate || canUse || nearBomb) && btn('use', ' animate-pulse !border-accent-hi !bg-accent/60 !text-white', nearBomb ? 'Defuse' : nearCrate ? 'Open crate' : 'Use', ICONS.use, hold('interact'))}
      {holdingGun && btn('drop', '', 'Drop gun', ICONS.drop, hold('drop'))}
      {/* vitals strip and weapon hotbar, between the thumbs */}
      <div className="pointer-events-none flex flex-col gap-1" style={{ ...at('hotbar'), ...px('hotbar') }}>
        <VitalsStrip />
        <div className="flex gap-1">
          {SLOT_SHORT.map((name, i) => (
            <button
              key={name}
              type="button"
              aria-label={name}
              onPointerDown={(e) => {
                e.stopPropagation()
                tapSlot(i)
              }}
              className={`plate-sm pointer-events-auto relative flex h-[46px] flex-1 select-none flex-col items-center justify-center font-ui uppercase leading-none ${
                slot === i ? '!bg-[linear-gradient(180deg,rgba(217,178,95,0.55),rgba(128,96,36,0.6))] text-white' : 'text-white/70 active:bg-white/20'
              }`}
            >
              <span className={`absolute left-1.5 top-1 text-[10px] font-bold tabular-nums ${slot === i ? 'text-white/85' : 'text-white/45'}`}>{i + 1}</span>
              <span className="mt-1.5 text-[13px] font-bold tracking-wider">{name}</span>
              {slot === i && <span className="absolute inset-x-0 bottom-0 h-[3px] bg-accent-hi" />}
            </button>
          ))}
        </div>
      </div>
        </>
      )}
      {btn('pause', '', 'Pause', ICONS.pause, {
        onPointerDown: (e: RPointerEvent<HTMLButtonElement>) => {
          e.stopPropagation()
          setTouchPlaying(false)
        },
      })}

    </div>
  )
}
