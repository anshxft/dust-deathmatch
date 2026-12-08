import type { Optic } from '../game/scopes'
import { lensRadius, scopePose, scopeView } from '../weapons/scopeView'

/**
 * Looking through an optic: a ray-traced picture of its 3D model (scripts/blender/scope.py) and the aiming mark on top.
 * For magnifying scopes the lens view and the blur are drawn by ScopePass underneath; the red dot is a plain window.
 */
const art = (optic: Optic) => `/scope-${optic}.webp`
// fetched and decoded with the game, so the first aim does not wait for it
if (typeof Image !== 'undefined') {
  for (const optic of ['sniper', '4x', '2x', 'red'] as const) {
    const img = new Image()
    img.src = art(optic)
    void img.decode().catch(() => console.warn(`scope art failed to load: ${img.src}`))
  }
}

const INK = '#050505'
const RED = '#e5231b'

// every mark below is centred on 0,0: the point of aim. 100 units are the lens radius.

/** 4x: thin black crosshair with ticks; the middle is red with fine range marks. */
function Reticle() {
  const ticks = [40, 56, 72]
  return (
    <g fill="none">
      <path d="M-100 0H-30M30 0H100M0 -100V-30M0 30V100" stroke={INK} strokeWidth="1.1" />
      <path d="M-100 0H-74M74 0H100M0 74V100" stroke={INK} strokeWidth="2.6" />
      {ticks.map((t) => (
        <path key={t} d={`M${-t} -4V4M${t} -4V4M-4 ${-t}H4M-4 ${t}H4`} stroke={INK} strokeWidth="1.1" />
      ))}
      <path d="M-30 0H30M0 -30V30" stroke={RED} strokeWidth="0.9" />
      {[6, 12, 18, 24].map((t) => (
        <path key={t} d={`M${-t} -1.8V1.8M${t} -1.8V1.8M-1.8 ${-t}H1.8M${-(7 - t / 6)} ${t}H${7 - t / 6}`} stroke={RED} strokeWidth="0.7" />
      ))}
      <g fill={RED} fontSize="4.5" fontFamily="monospace">
        {[2, 4, 6].map((n, i) => (
          <text key={n} x="8" y={13.5 + i * 6}>{n}</text>
        ))}
      </g>
    </g>
  )
}

/** Sniper: hair-fine cross with mil dots, thick posts at the edges, a pin of red in the middle. */
function MilDot() {
  const dots = [12, 22, 32, 42, 52]
  return (
    <g>
      <path d="M-100 0H100M0 -100V100" stroke={INK} strokeWidth="0.55" fill="none" />
      <path d="M-100 0H-62M62 0H100M0 62V100" stroke={INK} strokeWidth="3.4" fill="none" />
      {dots.flatMap((d) => [[d, 0], [-d, 0], [0, d], [0, -d]]).map(([x, y]) => (
        <circle key={`${x},${y}`} cx={x} cy={y} r="1.5" fill={INK} />
      ))}
      <circle r="0.9" fill={RED} />
    </g>
  )
}

/** 2x: a red chevron whose tip is the point of aim, with a short drop ladder under it. */
function Chevron() {
  return (
    <g fill="none">
      <path d="M-100 0H-34M34 0H100" stroke={INK} strokeWidth="2.2" />
      <path d="M0 34V100" stroke={INK} strokeWidth="2.2" />
      <path d="M-11 13L0 0L11 13" stroke={RED} strokeWidth="3" strokeLinejoin="miter" />
      <path d="M0 15V34M-6 20H6M-4.5 26H4.5M-3 32H3" stroke={INK} strokeWidth="1" />
    </g>
  )
}

/** Red dot: the window's faint coating and the glowing dot. */
function Dot() {
  return (
    <g>
      {/* the window of the rendered frame: x -1.36..1.36, z -0.9..1.17 */}
      <rect x="-136" y="-117" width="272" height="207" rx="40" fill="#8fd0ff" opacity="0.06" />
      <path d="M-120 -40L-58 -110" stroke="#fff" strokeWidth="9" strokeLinecap="round" opacity="0.07" />
      <circle r="7" fill="#ff2a1a" opacity="0.28" />
      <circle r="2.6" fill="#ff3b26" />
    </g>
  )
}

const R = 'var(--scope-r, min(26vh, 27vw))'
/** A box in lens radii around the screen centre (the point of aim). */
const around = (left: number, top: number, width: number, height: number) => ({
  left: `calc(50% - ${R} * ${left})`,
  top: `calc(50% - ${R} * ${top})`,
  width: `calc(${R} * ${width})`,
  height: `calc(${R} * ${height})`,
  maxWidth: 'none',
})

export function ScopeOverlay({ optic }: { optic: Optic }) {
  return (
    <div
      data-scope
      // no clipping here: this box moves, and would cut the optic off with a straight edge
      className="pointer-events-none absolute inset-0 will-change-transform"
      ref={(el) => {
        scopeView.root = el
        // start where the lens renderer will put it, not centred for one frame
        if (!el) return
        const r = lensRadius(window.innerWidth, window.innerHeight, optic)
        document.documentElement.style.setProperty('--scope-r', `${r}px`)
        el.style.transform = scopePose(scopeView.t, r).css
      }}
    >
      {/* 100 units are the lens radius */}
      <svg className="absolute overflow-visible" style={around(2, 2, 4, 4)} viewBox="-200 -200 400 400">
        {optic === 'red' ? (
          <Dot />
        ) : (
          <>
            <defs>
              <radialGradient id="sc-glass">
                <stop offset="0.66" stopColor="#000" stopOpacity="0" />
                <stop offset="0.82" stopColor="#000" stopOpacity="0.45" />
                <stop offset="0.92" stopColor="#000" stopOpacity="0.93" />
                <stop offset="1" stopColor="#000" />
              </radialGradient>
            </defs>
            {/* hides the corners of the square lens render while the housing above it sways or kicks */}
            <circle r="121" fill="none" stroke="#050505" strokeWidth="44" />
            <circle r="100" fill="url(#sc-glass)" />
            <path d="M-58 -32A66 66 0 0 1 -22 -62" fill="none" stroke="#a8d8ff" strokeWidth="6" strokeLinecap="round" opacity="0.1" />
            {optic === '4x' ? <Reticle /> : optic === 'sniper' ? <MilDot /> : <Chevron />}
          </>
        )}
      </svg>
      {/* the numbers are the picture's framing in scope.py: x -3..3, z -4.5..3.5 lens radii */}
      <img
        // a new element per optic, never the last one's picture for a frame
        key={optic}
        src={art(optic)}
        alt=""
        // paint it in the same frame, or the first frames show the glass with no optic round it
        decoding="sync"
        draggable={false}
        className="absolute will-change-transform"
        style={{ ...around(3, 3.5, 6, 8), transformOrigin: '50% 43.75%' }}
        ref={(el) => void (scopeView.body = el)}
      />
    </div>
  )
}
