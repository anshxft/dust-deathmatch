import { risen, scopeView } from '../weapons/scopeView'

/**
 * Looking through a scope: a rifle optic (matte tube, flip-up cap, ribbed turret, red lever, mount down to the gun)
 * around the glass, and the crosshair on it. The magnified picture and the blur are drawn by ScopePass underneath.
 * Drawn in units where the lens radius is 100; the housing reaches 148, which hides the corners of the lens render.
 */

const INK = '#050505'
const RED = '#e5231b'

const steps = (from: number, to: number, by: number) => Array.from({ length: Math.floor((to - from) / by) + 1 }, (_, i) => from + i * by)

/** Grip ribs across a drum lying along x. */
function Ribs({ from, to, y, h, by = 7 }: { from: number; to: number; y: number; h: number; by?: number }) {
  return (
    <g>
      {steps(from, to, by).map((x) => (
        <g key={x}>
          <rect x={x} y={y} width={by * 0.45} height={h} fill="#0b0c0e" />
          <rect x={x + by * 0.45} y={y} width={by * 0.14} height={h} fill="#6a6d74" opacity="0.7" />
        </g>
      ))}
    </g>
  )
}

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

function Housing() {
  return (
    <g>
      {/* mount: post and rail running down to the gun */}
      <path d="M-46 128H46L56 205H-56Z" fill="url(#sc-drum-x)" stroke="#000" strokeWidth="1.5" />
      <rect x="-70" y="200" width="140" height="520" fill="url(#sc-drum-x)" stroke="#000" strokeWidth="1.5" />
      <Ribs from={-62} to={56} y={262} h={430} by={22} />
      <rect x="-92" y="186" width="184" height="34" rx="7" fill="url(#sc-drum-y)" stroke="#000" strokeWidth="1.5" />
      {/* side wheel and the knurled clamp knob */}
      <rect x="66" y="150" width="62" height="92" rx="12" fill="url(#sc-drum-y)" stroke="#000" strokeWidth="2" />
      <g transform="rotate(90 97 196)">
        <Ribs from={54} to={134} y={166} h={60} />
      </g>
      <circle cy="214" r="42" fill="url(#sc-drum-y)" stroke="#000" strokeWidth="2" />
      <circle cy="214" r="36" fill="none" stroke="#0b0c0e" strokeWidth="11" strokeDasharray="3.5 3" />
      <circle cy="214" r="27" fill="url(#sc-face)" stroke="#000" strokeWidth="1.5" />
      <path d="M-13 214H13" stroke="#000" strokeWidth="4" strokeLinecap="round" />

      {/* open flip-up cap standing behind the tube */}
      <circle cx="16" cy="-218" r="86" fill="url(#sc-face)" stroke="#000" strokeWidth="3" />
      <circle cx="16" cy="-218" r="72" fill="#141518" stroke="#4d5057" strokeWidth="2.5" />
      <circle cx="16" cy="-218" r="62" fill="none" stroke="#000" strokeWidth="2" />

      {/* ribbed elevation turret, up and to the left */}
      <g transform="rotate(-42)">
        <rect x="-48" y="-182" width="96" height="44" fill="url(#sc-drum-x)" stroke="#000" strokeWidth="2" />
        <rect x="-56" y="-224" width="112" height="46" rx="7" fill="url(#sc-drum-x)" stroke="#000" strokeWidth="2" />
        <Ribs from={-50} to={44} y={-220} h={38} />
        <rect x="-44" y="-235" width="88" height="12" rx="4" fill="#25272b" stroke="#000" strokeWidth="1.5" />
        <path d="M0 -172V-158" stroke="#e6e0cd" strokeWidth="2" />
      </g>

      {/* the tube: shell, light catching its upper edge, then the black eyepiece lip round the glass */}
      <circle r="122.5" fill="none" stroke="url(#sc-tube)" strokeWidth="51" />
      <circle r="148" fill="none" stroke="#000" strokeWidth="2" />
      <path d="M-139 -34A143 143 0 0 1 92 -110" fill="none" stroke="#8b8f98" strokeWidth="2.5" strokeLinecap="round" opacity="0.75" />
      <path d="M128 66A144 144 0 0 1 50 135" fill="none" stroke="#70747c" strokeWidth="2" strokeLinecap="round" opacity="0.55" />
      <circle r="131" fill="none" stroke="#000" strokeWidth="2.5" />
      <circle r="128.5" fill="none" stroke="#454850" strokeWidth="1.2" />
      <circle r="106" fill="none" stroke="#08090a" strokeWidth="18" />
      <circle r="115" fill="none" stroke="#3b3e45" strokeWidth="1.5" />
      <path d="M-71 -71A100 100 0 0 1 71 -71" fill="none" stroke="#2e3136" strokeWidth="2" />

      {/* cap hinge on top of the tube */}
      <g fill="url(#sc-drum-x)" stroke="#000" strokeWidth="2">
        <rect x="-22" y="-162" width="76" height="22" rx="4" />
        <rect x="-8" y="-176" width="18" height="34" rx="4" />
        <rect x="30" y="-176" width="18" height="34" rx="4" />
      </g>

      {/* red throw lever on its bracket, left */}
      <path d="M-134 -52H-176Q-190 -52 -190 -38L-176 74Q-172 96 -150 96L-112 90Z" fill="url(#sc-face)" stroke="#000" strokeWidth="2.5" />
      <g transform="rotate(-12 -156 24)">
        <rect x="-167" y="-40" width="22" height="46" rx="9" fill="url(#sc-lever)" stroke="#3d0503" strokeWidth="2" />
        <rect x="-175" y="-2" width="38" height="76" rx="13" fill="url(#sc-lever)" stroke="#3d0503" strokeWidth="2" />
        <path d="M-169 22H-143M-169 34H-143M-169 46H-143M-169 58H-143" stroke="#7c0f09" strokeWidth="4" strokeLinecap="round" />
        <circle cx="-156" cy="-27" r="5.5" fill="#4a0806" />
      </g>

      {[35, 145, 325].map((a) => (
        <g key={a} transform={`rotate(${a}) translate(139 0)`}>
          <circle r="5" fill="#3a3c42" stroke="#000" strokeWidth="1.5" />
          <path d="M-3 0H3" stroke="#000" strokeWidth="1.5" />
        </g>
      ))}
    </g>
  )
}

/** One 400-unit square SVG centred on the screen, so that 100 units are exactly the lens radius. */
const box = {
  width: 'calc(var(--scope-r, min(26vh, 31vw)) * 4)',
  height: 'calc(var(--scope-r, min(26vh, 31vw)) * 4)',
  left: 'calc(50% - var(--scope-r, min(26vh, 31vw)) * 2)',
  top: 'calc(50% - var(--scope-r, min(26vh, 31vw)) * 2)',
  maxWidth: 'none',
} as const

export function ScopeOverlay() {
  return (
    <div
      data-scope
      // no clipping here: this box slides, and would cut the cap off with a straight edge on the way up
      className="pointer-events-none absolute inset-0"
      ref={(el) => {
        scopeView.root = el
        // start where the lens renderer will put it, not centred for one frame
        if (el) el.style.transform = `translateY(${(1 - risen(scopeView.t)) * window.innerHeight * 0.6}px)`
      }}
    >
      <svg className="absolute overflow-visible" style={box} viewBox="-200 -200 400 400">
        <defs>
          <radialGradient id="sc-glass">
            <stop offset="0.66" stopColor="#000" stopOpacity="0" />
            <stop offset="0.82" stopColor="#000" stopOpacity="0.45" />
            <stop offset="0.92" stopColor="#000" stopOpacity="0.93" />
            <stop offset="1" stopColor="#000" />
          </radialGradient>
        </defs>
        <circle r="100" fill="url(#sc-glass)" />
        <path d="M-58 -32A66 66 0 0 1 -22 -62" fill="none" stroke="#a8d8ff" strokeWidth="6" strokeLinecap="round" opacity="0.1" />
        <Reticle />
      </svg>
      <svg className="absolute overflow-visible" style={box} viewBox="-200 -200 400 400" ref={(el) => void (scopeView.body = el as unknown as HTMLElement | null)}>
        <defs>
          <linearGradient id="sc-tube" gradientUnits="userSpaceOnUse" x1="-90" y1="-140" x2="90" y2="140">
            <stop offset="0" stopColor="#565961" />
            <stop offset="0.3" stopColor="#2a2c31" />
            <stop offset="0.7" stopColor="#17181b" />
            <stop offset="1" stopColor="#33363c" />
          </linearGradient>
          <linearGradient id="sc-drum-x">
            <stop offset="0" stopColor="#121316" />
            <stop offset="0.32" stopColor="#4c4f56" />
            <stop offset="0.6" stopColor="#292b30" />
            <stop offset="1" stopColor="#0e0f11" />
          </linearGradient>
          <linearGradient id="sc-drum-y" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#494c53" />
            <stop offset="0.45" stopColor="#25272b" />
            <stop offset="1" stopColor="#0e0f11" />
          </linearGradient>
          <linearGradient id="sc-face" x1="0" y1="0" x2="0.6" y2="1">
            <stop offset="0" stopColor="#3a3d43" />
            <stop offset="1" stopColor="#141518" />
          </linearGradient>
          <linearGradient id="sc-lever" x1="0" y1="0" x2="1" y2="0.3">
            <stop offset="0" stopColor="#f2584a" />
            <stop offset="0.5" stopColor="#cf231a" />
            <stop offset="1" stopColor="#7d0f0a" />
          </linearGradient>
        </defs>
        <Housing />
      </svg>
    </div>
  )
}
