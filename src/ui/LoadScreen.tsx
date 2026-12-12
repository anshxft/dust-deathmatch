import { MAP, MAPS } from '../map/theme'

/**
 * The one full-screen wait, used by the first load and by deploying into a match: the town, the map name,
 * and one bar.
 * No transition on the bar: with the main thread busy it starts late and the bar lags far behind the number.
 */
export function LoadScreen({ mode, stage, pct, tip }: { mode?: string; stage: string; pct: number; tip?: string }) {
  return (
    <div className="absolute inset-0 overflow-hidden bg-on-accent">
      <img src={MAPS[MAP].image} alt="" className="absolute inset-0 h-full w-full animate-[load-zoom_14s_ease-out_both] object-cover" />
      <div className="absolute inset-0 bg-[linear-gradient(0deg,rgba(6,7,9,0.95),rgba(6,7,9,0.2)_48%,rgba(6,7,9,0.55))]" />
      <div className="absolute inset-y-0 left-0 w-2/3 bg-gradient-to-r from-black/70 to-transparent" />
      <header className="absolute inset-x-0 top-0 flex items-center justify-between gap-4 pl-[max(1.5rem,var(--sal))] pr-[max(1.5rem,var(--sar))] pt-[max(1.25rem,var(--sat))] sm:pl-[max(3rem,var(--sal))] sm:pr-[max(3rem,var(--sar))] sm:pt-9">
        <div className="flex items-center gap-3 whitespace-nowrap font-display text-xl font-extrabold uppercase tracking-[0.12em] text-white sm:text-3xl">
          <img src="/logo.svg" alt="" className="h-[1.5em] w-[1.5em]" />
          <span>
            Cipher <span className="text-accent">Gulch</span>
          </span>
        </div>
        <span className="text-right text-xs font-semibold uppercase tracking-[0.2em] text-fhe sm:text-sm">Built with Zama FHEVM</span>
      </header>
      <div className="absolute inset-x-0 bottom-0 pb-[max(1.75rem,var(--sab))] pl-[max(1.5rem,var(--sal))] pr-[max(1.5rem,var(--sar))] sm:pl-[max(3rem,var(--sal))] sm:pr-[max(3rem,var(--sar))] sm:pb-10">
        <h1 className="text-6xl font-extrabold uppercase leading-[0.9] tracking-wide text-white sm:text-8xl short:text-5xl">{MAPS[MAP].name}</h1>
        <p className="mt-2 text-xl font-semibold uppercase tracking-[0.16em] text-ink/80 short:mt-1 short:text-base">
          {mode && <span className="mr-3 text-accent">{mode}</span>}
          <span className="short:hidden">{MAPS[MAP].blurb}</span>
        </p>
        {/* room for two lines, so a longer tip does not push the title up */}
        {tip && (
          <p key={tip} className="mt-5 min-h-[3.5rem] max-w-xl animate-[log-in_0.4s_var(--ease-out)] text-lg leading-snug text-ink/85 sm:text-xl short:mt-2 short:min-h-0 short:text-base">
            {tip}
          </p>
        )}
        <div className="mt-4 flex items-baseline justify-between text-base font-semibold uppercase tracking-[0.2em] short:mt-2">
          <span className="text-ink/75">{stage}</span>
          <span className="text-3xl font-extrabold tabular-nums text-white short:text-2xl">{pct}%</span>
        </div>
        <div className="mt-1.5 h-1 overflow-hidden bg-white/15">
          <div className="h-full origin-left bg-accent" style={{ transform: `scaleX(${pct / 100})` }} />
        </div>
      </div>
    </div>
  )
}
