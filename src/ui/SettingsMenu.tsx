import { updateSettings, useSettings, type QualitySetting } from './settings'

const row = 'flex items-center justify-between gap-4 border-b border-white/10 py-2'

function Slider({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  return (
    <label className={row}>
      <span>{label}</span>
      <span className="flex items-center gap-2">
        <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-36 accent-[#ff6a3d]" />
        <span className="w-10 text-right font-bold tabular-nums text-white">{value.toFixed(step < 1 ? 2 : 0)}</span>
      </span>
    </label>
  )
}

/** Pause-screen settings (Esc releases the mouse, which shows the menu). */
export function SettingsMenu({ onClose }: { onClose: () => void }) {
  const s = useSettings((x) => x)
  return (
    <div className="m-auto w-[26rem] max-w-[92vw] border border-white/10 bg-[#0d0f13]/95 p-5 text-left font-ui text-base font-semibold text-ink" onClick={(e) => e.stopPropagation()}>
      <div className="mb-2 text-3xl font-extrabold uppercase tracking-wide text-white">Settings</div>
      <Slider label="Mouse sensitivity" value={s.sensitivity} min={0.2} max={3} step={0.05} onChange={(v) => updateSettings({ sensitivity: v })} />
      <Slider label="Master volume" value={s.master} min={0} max={1} step={0.05} onChange={(v) => updateSettings({ master: v })} />
      <Slider label="SFX volume" value={s.sfx} min={0} max={1} step={0.05} onChange={(v) => updateSettings({ sfx: v })} />
      <label className={row}>
        <span>Quality (on reload)</span>
        <select value={s.quality} onChange={(e) => updateSettings({ quality: e.target.value as QualitySetting })} className="border border-white/15 bg-[#171a20] px-2 py-0.5 uppercase text-white">
          <option value="auto">auto</option>
          <option value="high">high</option>
          <option value="medium">medium</option>
          <option value="low">low</option>
        </select>
      </label>
      <label className={row}>
        <span>Crosshair colour</span>
        <input type="color" value={s.crosshairColor} onChange={(e) => updateSettings({ crosshairColor: e.target.value })} className="h-6 w-12 bg-transparent" />
      </label>
      <Slider label="Crosshair size" value={s.crosshairSize} min={4} max={20} step={1} onChange={(v) => updateSettings({ crosshairSize: v })} />
      <button type="button" onClick={onClose} className="mt-4 w-full bg-[#ff6a3d] py-2.5 text-lg font-extrabold uppercase tracking-[0.25em] text-[#14100e] hover:bg-[#ff8159]">
        Done
      </button>
    </div>
  )
}
