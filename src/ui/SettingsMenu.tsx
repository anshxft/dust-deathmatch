import { updateSettings, useSettings, type QualitySetting } from './settings'

const row = 'flex items-center justify-between gap-4 py-1'

function Slider({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  return (
    <label className={row}>
      <span>{label}</span>
      <span className="flex items-center gap-2">
        <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-36 accent-[#c98a3e]" />
        <span className="w-10 text-right tabular-nums">{value.toFixed(step < 1 ? 2 : 0)}</span>
      </span>
    </label>
  )
}

/** Pause-screen settings (Esc releases the mouse, which shows the menu). */
export function SettingsMenu({ onClose }: { onClose: () => void }) {
  const s = useSettings((x) => x)
  return (
    <div className="m-auto w-96 max-w-[92vw] rounded-lg bg-[#1d140c]/90 p-4 text-left font-mono text-sm text-[#eef0f2]" onClick={(e) => e.stopPropagation()}>
      <div className="mb-2 text-center text-lg font-bold uppercase tracking-widest">Settings</div>
      <Slider label="Mouse sensitivity" value={s.sensitivity} min={0.2} max={3} step={0.05} onChange={(v) => updateSettings({ sensitivity: v })} />
      <Slider label="Master volume" value={s.master} min={0} max={1} step={0.05} onChange={(v) => updateSettings({ master: v })} />
      <Slider label="SFX volume" value={s.sfx} min={0} max={1} step={0.05} onChange={(v) => updateSettings({ sfx: v })} />
      <label className={row}>
        <span>Quality (on reload)</span>
        <select value={s.quality} onChange={(e) => updateSettings({ quality: e.target.value as QualitySetting })} className="rounded bg-black/50 px-2 py-0.5">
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
      <button type="button" onClick={onClose} className="mt-3 w-full rounded bg-[#c98a3e] py-1.5 font-bold uppercase tracking-wider text-black hover:bg-[#e0a052]">
        Done
      </button>
    </div>
  )
}
