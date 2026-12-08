import { lensRadius, scopePose, scopeView } from '../weapons/scopeView'

/**
 * Looking through a scope: a rifle optic (a ray-traced picture of a 3D model, see scripts/blender/scope.py) around the
 * glass, and the crosshair on it. The magnified view and the blur are drawn by ScopePass underneath.
 */
const ART = '/scope.webp'
// fetched and decoded with the game, so the first aim does not wait for it
if (typeof Image !== 'undefined') {
  const art = new Image()
  art.src = ART
  void art.decode().catch(() => console.warn('scope art failed to load'))
}

const INK = '#050505'
const RED = '#e5231b'

/** Thin black crosshair with ticks; the middle is red with fine range marks. Its centre is the point of aim. */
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

const R = 'var(--scope-r, min(26vh, 27vw))'
/** A box in lens radii around the screen centre (the point of aim). */
const around = (left: number, top: number, width: number, height: number) => ({
  left: `calc(50% - ${R} * ${left})`,
  top: `calc(50% - ${R} * ${top})`,
  width: `calc(${R} * ${width})`,
  height: `calc(${R} * ${height})`,
  maxWidth: 'none',
})

export function ScopeOverlay() {
  return (
    <div
      data-scope
      // no clipping here: this box moves, and would cut the optic off with a straight edge
      className="pointer-events-none absolute inset-0 will-change-transform"
      ref={(el) => {
        scopeView.root = el
        // start where the lens renderer will put it, not centred for one frame
        if (el) el.style.transform = scopePose(scopeView.t, lensRadius(window.innerWidth, window.innerHeight)).css
      }}
    >
      {/* 100 units are the lens radius */}
      <svg className="absolute overflow-visible" style={around(2, 2, 4, 4)} viewBox="-200 -200 400 400">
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
        <Reticle />
      </svg>
      {/* the numbers are the picture's framing in scope.py: x -3..3, z -4.5..3.5 lens radii */}
      <img
        src={ART}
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
