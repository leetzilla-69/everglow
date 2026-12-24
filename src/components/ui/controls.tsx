import { useId } from "react";
import { sound } from "@/lib/sound";

export function Group({ label, value, children }: { label: string; value?: string; children: React.ReactNode }) {
  return (
    <fieldset className="min-w-0 py-3.5">
      <legend className="float-left mb-2.5 w-full text-[0.95rem] font-semibold">{label}{value && <span className="ml-2 font-normal text-mist">{value}</span>}</legend>
      <div className="clear-both">{children}</div>
    </fieldset>
  );
}

/** A row of words; the chosen one is lit. */
export function Choices<T extends string>({ name, value, options, onChange }: { name: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  const id = useId();
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(([v, label]) => (
        <label key={v} className="relative cursor-pointer">
          <input type="radio" name={`${name}-${id}`} checked={v === value} onChange={() => { onChange(v); sound.fx("tick"); }} className="peer absolute inset-0 opacity-0" />
          <span className="flex min-h-11 items-center rounded-[4px] border border-line px-3.5 text-[0.95rem] text-mist transition-colors peer-checked:border-candle peer-checked:bg-candle/12 peer-checked:text-candle peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-candle">{label}</span>
        </label>
      ))}
    </div>
  );
}

export function Swatches({ name, value, options, onChange, custom = true }: { name: string; value: string; options: readonly (readonly [string, string])[]; onChange: (v: string) => void; custom?: boolean }) {
  const id = useId(), known = options.some(([, c]) => c === value);
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(([label, c]) => (
        <label key={c} title={label} className="relative grid size-11 cursor-pointer place-items-center">
          <input type="radio" name={`${name}-${id}`} aria-label={label} checked={c === value} onChange={() => { onChange(c); sound.fx("tick"); }} className="peer absolute inset-0 opacity-0" />
          <span className="size-8 rounded-full ring-1 ring-white/25 transition-transform peer-checked:scale-90 peer-checked:ring-2 peer-checked:ring-candle peer-checked:ring-offset-4 peer-checked:ring-offset-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-candle" style={{ background: `radial-gradient(circle at 32% 28%, color-mix(in srgb, ${c}, white 45%), ${c} 55%, color-mix(in srgb, ${c}, black 30%))` }} />
        </label>
      ))}
      {custom && (
        <label className="relative grid size-11 cursor-pointer place-items-center" title="Pick any colour">
          <input type="color" aria-label={`Any colour for ${name}`} value={value} onChange={(e) => onChange(e.target.value)} className="peer absolute inset-0 cursor-pointer opacity-0" />
          <span className={`size-8 rounded-full ring-1 ring-white/25 peer-focus-visible:outline-2 peer-focus-visible:outline-candle ${known ? "" : "ring-2 ring-candle ring-offset-4 ring-offset-ink"}`} style={{ background: known ? "conic-gradient(#c33,#d93,#393,#39c,#53c,#c39,#c33)" : value }} />
        </label>
      )}
    </div>
  );
}

export function Palettes({ name, value, options, onChange }: { name: string; value: string[]; options: [string, string[]][]; onChange: (v: string[]) => void }) {
  const id = useId();
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(([label, cols]) => (
        <label key={label} className="relative cursor-pointer">
          <input type="radio" name={`${name}-${id}`} checked={cols.join() === value.join()} onChange={() => { onChange(cols); sound.fx("tick"); }} className="peer absolute inset-0 opacity-0" />
          <span className="flex min-h-11 items-center gap-2.5 rounded-[4px] border border-line px-3 text-[0.95rem] text-mist transition-colors peer-checked:border-candle peer-checked:text-candle peer-focus-visible:outline-2 peer-focus-visible:outline-candle">
            <span className="flex -space-x-1.5">{cols.map((c) => <i key={c} className="size-4 rounded-full ring-1 ring-ink" style={{ background: c }} />)}</span>{label}
          </span>
        </label>
      ))}
    </div>
  );
}

export function Slider({ label, value, onChange, onCommit, low, high }: { label: string; value: number; onChange: (v: number) => void; onCommit?: () => void; low: string; high: string }) {
  return (
    <label className="block py-3">
      <span className="text-[0.95rem] font-semibold">{label}</span>
      <input type="range" min={0} max={100} step={5} value={Math.round(value * 100)} onChange={(e) => onChange(Number(e.target.value) / 100)} onPointerUp={onCommit} onKeyUp={onCommit} className="mt-1 block h-9 w-full cursor-pointer accent-candle" />
      <span className="flex justify-between text-sm text-mist"><span>{low}</span><span>{high}</span></span>
    </label>
  );
}

export function Toggle({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={`flex items-start justify-between gap-5 py-3 ${disabled ? "opacity-60" : "cursor-pointer"}`}>
      <span><span className="block font-semibold">{label}</span>{hint && <span className="mt-0.5 block text-[0.9rem] leading-snug text-mist">{hint}</span>}</span>
      <span className="relative mt-1 shrink-0">
        <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="peer absolute inset-0 z-10 cursor-pointer opacity-0" />
        <span className="block h-7 w-12 rounded-full bg-line transition-colors peer-checked:bg-candle peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-candle" />
        <span className="absolute left-1 top-1 size-5 rounded-full bg-frost transition-transform peer-checked:translate-x-5 peer-checked:bg-night" />
      </span>
    </label>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: React.ReactNode; error?: string; children: (id: string, describedBy?: string) => React.ReactNode }) {
  const id = useId();
  return (
    <div className="py-3">
      <label htmlFor={id} className="block text-[0.95rem] font-semibold">{label}</label>
      {children(id, hint || error ? `${id}-h` : undefined)}
      {(hint || error) && <p id={`${id}-h`} className={`mt-1.5 text-[0.9rem] leading-snug ${error ? "text-alarm" : "text-mist"}`}>{error || hint}</p>}
    </div>
  );
}
