import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { addTouchLook, isTouchDevice, isTouchPlaying, setTouchButtons, setTouchPlaying, type TouchButtons } from '../input/touch'

const STICK_RADIUS = 56
/** finger pixels -> mouse pixels for look drags (phones need a stronger look) */
const LOOK_GAIN = 2.2
const TAP_MS = 120

type Stick = { id: number; ox: number; oy: number; x: number; y: number }

const clampStick = (v: number) => Math.max(-STICK_RADIUS, Math.min(STICK_RADIUS, v))

/** On-screen controls for phones: floating move stick (left), drag-to-look (right), action buttons. */
export function TouchControls() {
  const [playing, setPlaying] = useState(isTouchPlaying())
  const [stick, setStick] = useState<Stick | null>(null)
  const lookId = useRef<number | null>(null)
  const last = useRef<{ x: number; y: number } | null>(null)

  const [, setOrientation] = useState(0)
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

  if (!isTouchDevice() || !playing) return null
  const portrait = window.innerHeight > window.innerWidth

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

  /** Hold-to-act button; with `look` the same finger also steers the aim while held (the fire button). */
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
  const tapSlot = (slot: number) => {
    setTouchButtons({ slot })
    setTimeout(() => setTouchButtons({ slot: null }), TAP_MS)
  }

  const btn =
    'pointer-events-auto select-none rounded-full border border-white/25 bg-black/40 font-ui font-bold uppercase tracking-wider text-[#f4ead8] active:bg-[#d4913f]/70'
  return (
    <div className="absolute inset-0 z-20 touch-none select-none" style={{ touchAction: 'none' }}>
      {portrait && (
        <div className="pointer-events-none absolute inset-x-6 top-1/3 rounded-md bg-black/60 px-4 py-3 text-center font-ui text-base text-[#f1d6a6]">
          Turn your phone sideways for the best controls
        </div>
      )}
      {/* left side: a move stick appears wherever the thumb lands */}
      <div className="absolute bottom-0 left-0 top-1/4 w-[42%]" onPointerDown={onStickDown} onPointerMove={onStickMove} onPointerUp={onStickUp} onPointerCancel={onStickUp}>
        {stick ? (
          <>
            <div
              className="absolute rounded-full border-2 border-white/30 bg-black/20"
              style={{ left: stick.ox - STICK_RADIUS, top: stick.oy - STICK_RADIUS, width: STICK_RADIUS * 2, height: STICK_RADIUS * 2 }}
            />
            <div className="absolute h-14 w-14 rounded-full bg-[#d4913f]/70" style={{ left: stick.ox + clampStick(stick.x - stick.ox) - 28, top: stick.oy + clampStick(stick.y - stick.oy) - 28 }} />
          </>
        ) : (
          <div className="absolute bottom-10 left-10 h-28 w-28 rounded-full border-2 border-dashed border-white/20" />
        )}
      </div>
      {/* right side: drag anywhere to look */}
      <div className="absolute bottom-0 right-0 top-0 w-[58%]" onPointerDown={lookDown} onPointerMove={lookMove} onPointerUp={lookUp} onPointerCancel={lookUp} />

      <div className="pointer-events-none absolute bottom-20 right-6 flex items-end gap-3">
        <div className="flex flex-col gap-3">
          <button type="button" className={`${btn} h-14 w-14 text-xs`} {...hold('reload')}>
            R
          </button>
          <button type="button" className={`${btn} h-14 w-14 text-xs`} {...hold('crouch')}>
            Duck
          </button>
        </div>
        <div className="flex flex-col gap-3">
          <button type="button" className={`${btn} h-14 w-14 text-xs`} {...hold('aim')}>
            Aim
          </button>
          <button type="button" className={`${btn} h-14 w-14 text-xs`} {...hold('jump')}>
            Jump
          </button>
        </div>
        <button type="button" className={`${btn} h-24 w-24 bg-[#b5442c]/60 text-base`} {...hold('fire', true)}>
          Fire
        </button>
      </div>
      <div className="pointer-events-none absolute left-1/2 top-24 flex -translate-x-1/2 gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            className={`${btn} h-9 w-9 text-sm`}
            onPointerDown={(e) => {
              e.stopPropagation()
              tapSlot(n - 1)
            }}
          >
            {n}
          </button>
        ))}
        <button type="button" className={`${btn} h-9 px-3 text-xs`} {...hold('interact')}>
          Use
        </button>
        <button
          type="button"
          aria-label="Pause"
          className={`${btn} h-9 px-3 text-xs`}
          onPointerDown={(e) => {
            e.stopPropagation()
            setTouchPlaying(false)
          }}
        >
          ❚❚
        </button>
      </div>
    </div>
  )
}
