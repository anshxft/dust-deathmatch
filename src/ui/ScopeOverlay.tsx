/**
 * Looking through a scope: a machined tube with turrets, knurled zoom ring and lever around the glass, a reticle in
 * the middle, and the town still visible (dimmed) around it. All static SVG, so it costs nothing per frame.
 */

/** Lens radius (vmin) and how dark the world around the tube is. */
const OPTICS = {
  sniper: { r: 35, dim: 0.5, label: 'SC-L SNIPER' },
  '4x': { r: 31, dim: 0.38, label: '4×32 OPTIC' },
  '2x': { r: 27, dim: 0.18, label: '2× COMPACT' },
} as const

export type ScopeKind = keyof typeof OPTICS

const RED = '#ff3b2f'
const INK = '#0a0a0a'
const around = (n: number, from = 0, to = 360) => Array.from({ length: n }, (_, i) => from + ((to - from) * i) / n)

function MilDot() {
  return (
    <g fill="none" stroke={INK}>
      <path d="M-50 0H-20M20 0H50M0 20V50M0 -50V-20" strokeWidth="1.3" />
      <path d="M-20 0H20M0 -20V20" strokeWidth="0.2" />
      {[-16, -12, -8, -4, 4, 8, 12, 16].map((t) => (
        <g key={t}>
          <circle cx={t} r="0.55" fill={INK} stroke="none" />
          <circle cy={t} r="0.55" fill={INK} stroke="none" />
        </g>
      ))}
      <g fill={INK} stroke="none" fontSize="2.2" fontFamily="monospace">
        {[1, 2, 3, 4].map((n) => (
          <text key={n} x="1.8" y={n * 4 + 0.8}>{n}</text>
        ))}
      </g>
      <circle r="0.45" fill={RED} stroke="none" />
    </g>
  )
}

/** Lit chevron with a bullet-drop ladder, for the 4x. */
function Chevron() {
  const drops = [[8, 5, 4], [13, 4, 5], [18, 3.2, 6], [23, 2.6, 8]]
  return (
    <g fill="none">
      <path d="M-50 0H-22M22 0H50M0 28V50" stroke={INK} strokeWidth="1.4" />
      <path d="M-22 0H-8M8 0H22M0 4V28" stroke={INK} strokeWidth="0.25" />
      {drops.map(([y, w, n]) => (
        <g key={n}>
          <path d={`M${-w} ${y}H${w}`} stroke={INK} strokeWidth="0.3" />
          <text x={w + 1} y={y + 0.8} fontSize="2.2" fontFamily="monospace" fill={INK}>{n}</text>
        </g>
      ))}
      <path d="M-3.4 4L0 0L3.4 4" stroke={RED} strokeWidth="0.9" />
    </g>
  )
}

function RingDot() {
  return (
    <g fill="none" stroke={RED} strokeWidth="0.7">
      <circle r="11" strokeDasharray="13 4.28" strokeDashoffset="6.5" />
      <path d="M0 -15V-11M0 11V15M-15 0H-11M11 0H15" />
      <circle r="1.1" fill={RED} stroke="none" />
    </g>
  )
}

const RETICLES = { sniper: MilDot, '4x': Chevron, '2x': RingDot } as const

/** An adjustment turret: knurled drum with a cap, drawn pointing up and turned into place. */
function Turret({ angle, wide }: { angle: number; wide: number }) {
  return (
    <g transform={`rotate(${angle})`}>
      <rect x={-wide / 2 - 1.5} y="-64" width={wide + 3} height="6" fill="url(#scope-metal-x)" />
      <rect x={-wide / 2} y="-71" width={wide} height="8" rx="1" fill="url(#scope-metal-x)" stroke="#000" strokeWidth="0.3" />
      {around(Math.round(wide / 1.4), 0, wide).map((x) => (
        <path key={x} d={`M${x - wide / 2 + 0.7} -70V-65`} stroke="#000" strokeWidth="0.45" />
      ))}
      <rect x={-wide / 2 + 1.5} y="-73" width={wide - 3} height="2" rx="0.6" fill="#2c2d31" />
      <path d="M0 -63V-60" stroke="#e8e2d0" strokeWidth="0.5" />
    </g>
  )
}

const ZOOMS = { sniper: ['3', '5', '7', '9', '12'], '4x': ['1', '2', '3', '4'], '2x': ['1', '2'] } as const

function Housing({ kind }: { kind: ScopeKind }) {
  const big = kind !== '2x'
  const zooms = ZOOMS[kind]
  return (
    <g>
      <Turret angle={0} wide={big ? 17 : 9} />
      {big && <Turret angle={90} wide={13} />}
      {kind === 'sniper' && <Turret angle={-90} wide={13} />}
      {/* tube: outer shell, bevel, then the black eyepiece lip around the glass */}
      <circle r="55.5" fill="none" stroke="url(#scope-metal)" strokeWidth="9" />
      <circle r="60" fill="none" stroke="#000" strokeWidth="0.6" />
      <circle r="57.6" fill="none" stroke="#5b5d63" strokeWidth="0.25" />
      <circle r="52" fill="none" stroke="#08080a" strokeWidth="4" />
      <circle r="54.2" fill="none" stroke="#6c6e75" strokeWidth="0.3" />
      <circle r="50.1" fill="none" stroke="#000" strokeWidth="0.8" />
      {/* knurled zoom ring along the bottom, with its scale */}
      {around(46, 38, 142).map((a) => (
        <path key={a} d="M57.2 0H59.8" transform={`rotate(${a})`} stroke="#000" strokeWidth="0.9" />
      ))}
      <g fill="#e8e2d0" fontSize="2.4" fontFamily="monospace" textAnchor="middle">
        {zooms.map((n, i) => (
          <text key={n} transform={`rotate(${((zooms.length - 1) / 2 - i) * 11})`} y="56.2">{n}</text>
        ))}
        <path id="scope-label" d="M-54 -8A54.6 54.6 0 0 1 -8 -54" fill="none" />
        <text fontSize="2.2" letterSpacing="0.4">
          <textPath href="#scope-label" startOffset="50%">{OPTICS[kind].label}</textPath>
        </text>
      </g>
      {/* the red throw lever */}
      {big && (
        <g transform="rotate(36)">
          <rect x="57" y="-2.6" width="15" height="5.2" rx="2.2" fill="url(#scope-lever)" stroke="#3a0503" strokeWidth="0.4" />
          <circle cx="69.4" r="1.4" fill="#5a0b07" />
        </g>
      )}
      {around(4, 45, 405).map((a) => (
        <g key={a} transform={`rotate(${a}) translate(55.8 0)`}>
          <circle r="1.3" fill="#3a3b40" stroke="#000" strokeWidth="0.35" />
          <path d="M-0.8 0H0.8" stroke="#000" strokeWidth="0.35" />
        </g>
      ))}
    </g>
  )
}

export function ScopeOverlay({ kind }: { kind: ScopeKind }) {
  const { r, dim } = OPTICS[kind]
  const Reticle = RETICLES[kind]
  const size = `${(r * 160) / 50}vmin`
  return (
    <div className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(circle at center, transparent ${r * 1.05}vmin, rgba(0,0,0,${dim}) ${r * 1.35}vmin)` }}>
      <svg className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ width: size, height: size, maxWidth: 'none' }} viewBox="-80 -80 160 160">
        <defs>
          <linearGradient id="scope-metal" x1="0" y1="0" x2="0.6" y2="1">
            <stop offset="0" stopColor="#4a4c52" />
            <stop offset="0.35" stopColor="#1d1e22" />
            <stop offset="0.75" stopColor="#101114" />
            <stop offset="1" stopColor="#34363b" />
          </linearGradient>
          <linearGradient id="scope-metal-x">
            <stop offset="0" stopColor="#0e0f11" />
            <stop offset="0.4" stopColor="#45474d" />
            <stop offset="1" stopColor="#111215" />
          </linearGradient>
          <linearGradient id="scope-lever" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ff5a48" />
            <stop offset="1" stopColor="#8e130c" />
          </linearGradient>
          <radialGradient id="scope-glass">
            <stop offset="0.72" stopColor="#000" stopOpacity="0" />
            <stop offset="0.9" stopColor="#000" stopOpacity="0.25" />
            <stop offset="1" stopColor="#000" stopOpacity="0.85" />
          </radialGradient>
        </defs>
        <circle r="50" fill="url(#scope-glass)" />
        {/* two faint reflections on the glass */}
        <path d="M-40 -18A44 44 0 0 1 -14 -42" fill="none" stroke="#9fd4ff" strokeWidth="3.5" strokeLinecap="round" opacity="0.12" />
        <path d="M40 22A45 45 0 0 1 22 39" fill="none" stroke="#ffc27a" strokeWidth="2" strokeLinecap="round" opacity="0.14" />
        <Reticle />
        <Housing kind={kind} />
      </svg>
    </div>
  )
}
