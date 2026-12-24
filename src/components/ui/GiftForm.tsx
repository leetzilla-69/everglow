import { useEffect, useRef, useState } from "react";
import { GIFT_COLORS, GIFT_SETS, LABELS, RIBBONS, RIBBON_COLORS, SHAPES, WRAPS, type Appearance } from "@/lib/design";
import { messageOf, preparePhoto } from "@/lib/api";
import { EVENTS } from "@/lib/events";
import type { PublicSpace } from "@/lib/types";
import { useLimits } from "@/hooks/useLimits";
import { Choices, Field, Group, Swatches, Toggle } from "./controls";
import { Icon } from "./icons";
import { Sheet } from "./Sheet";
import { useToast } from "./Toast";

export type Draft = { from: string; message: string; anonymous: boolean; image: Blob | null; website: string };
const shapeName = (s: string) => (s === "round" ? "Hatbox" : LABELS[s]);

export function GiftForm({ space, step, look, onLook, onStep, onClose, onSend, busy, problem, panelRef }: {
  space: PublicSpace; step: "wrap" | "write" | null; look: Appearance; onLook: (a: Appearance) => void; onStep: (s: "wrap" | "write") => void; onClose: () => void;
  onSend: (d: Draft) => void; busy: boolean; problem: string; panelRef: (el: HTMLElement | null) => void;
}) {
  const ev = EVENTS[space.event], say = useToast(), longest = useLimits().message, file = useRef<HTMLInputElement>(null);
  const [d, set] = useState<Draft>({ from: "", message: "", anonymous: false, image: null, website: "" });
  const [preview, setPreview] = useState(""), [missing, setMissing] = useState<"from" | "message" | "">("");
  useEffect(() => { if (!d.image) { setPreview(""); return; } const u = URL.createObjectURL(d.image); setPreview(u); return () => URL.revokeObjectURL(u); }, [d.image]);
  const pick = async (f?: File) => { if (!f) return; try { const image = await preparePhoto(f); set((o) => ({ ...o, image })); } catch (e) { say(messageOf(e), "error"); } };
  const send = () => {
    if (!d.message.trim()) { setMissing("message"); return; }
    if (!d.anonymous && !d.from.trim()) { setMissing("from"); return; }
    onSend(d);
  };
  const up = (p: Partial<Appearance>) => onLook({ ...look, ...p });
  return (
    <Sheet open={step !== null} onClose={onClose} modal={false} panelRef={panelRef} title={step === "write" ? `For ${space.recipientName}` : `Wrap your ${ev.gift}`}
      footer={step === "wrap"
        ? <button className="tag w-full" onClick={() => onStep("write")}>Write the message</button>
        : <div className="flex items-center gap-4"><button className="icon-btn shrink-0" onClick={() => onStep("wrap")} disabled={busy} aria-label="Back to the wrapping"><Icon name="back" /></button><button className="tag flex-1" onClick={send} disabled={busy}>{busy ? "Sending…" : "Seal and leave it"}</button></div>}>
      {step === "wrap" ? <>
        <Group label="Ready-made">
          <div className="no-bar -mx-6 flex gap-2 overflow-x-auto px-6">
            {GIFT_SETS.map(([name, v]) => <button key={name} type="button" onClick={() => up(v)} className="flex min-h-12 shrink-0 items-center gap-2.5 rounded-[4px] border border-line px-3 text-[0.95rem] text-mist transition-colors hover:text-frost">
              <span className="relative size-6 overflow-hidden rounded-[3px]" style={{ background: v.color }}><i className="absolute inset-y-0 left-1/2 w-1 -translate-x-1/2" style={{ background: v.ribbonColor }} /><i className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2" style={{ background: v.ribbonColor }} /></span>{name}</button>)}
          </div>
        </Group>
        <Group label="Shape"><Choices name="shape" value={look.shape} options={SHAPES.map((s) => [s, shapeName(s)] as const)} onChange={(shape) => up({ shape })} /></Group>
        <Group label="Paper"><Choices name="wrap" value={look.wrap} options={WRAPS.map((s) => [s, LABELS[s]] as const)} onChange={(wrap) => up({ wrap })} /></Group>
        <Group label="Colour"><Swatches name="paper" value={look.color} options={GIFT_COLORS} onChange={(color) => up({ color })} /></Group>
        <Group label="Ribbon"><Choices name="ribbon" value={look.ribbon} options={RIBBONS.map((s) => [s, LABELS[s]] as const)} onChange={(ribbon) => up({ ribbon })} /></Group>
        <Group label="Ribbon colour"><Swatches name="ribbon" value={look.ribbonColor} options={RIBBON_COLORS} onChange={(ribbonColor) => up({ ribbonColor })} /></Group>
      </> : <>
        <Field label="Your message" error={missing === "message" ? "Write a message first." : undefined} hint={`${(longest - d.message.length).toLocaleString("en")} characters left. ${space.anytime ? `${space.recipientName} can open it straight away.` : "Sealed until the day."}`}>
          {(id, by) => <textarea id={id} aria-describedby={by} rows={5} maxLength={longest} dir="auto" placeholder={ev.prompt} value={d.message} onChange={(e) => { set({ ...d, message: e.target.value }); setMissing(""); }} className="field resize-none font-display text-[1.15rem] leading-relaxed" />}
        </Field>
        {!d.anonymous && <Field label="From" error={missing === "from" ? "Add your name, or send it anonymously." : undefined} hint={space.namesOnTags ? "Your name will show on the tag, where every visitor can read it." : "Only shown once it’s opened."}>
          {(id, by) => <input id={id} aria-describedby={by} className="field" maxLength={40} autoComplete="given-name" value={d.from} onChange={(e) => { set({ ...d, from: e.target.value }); setMissing(""); }} />}
        </Field>}
        <Toggle label="Send anonymously" hint={`${space.recipientName} won’t see who it’s from.`} checked={d.anonymous} onChange={(anonymous) => set({ ...d, anonymous })} />
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label="Choose a photo" tabIndex={-1} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
        {preview ? <div className="flex items-center gap-4 py-3"><img src={preview} alt="Your photo" className="size-20 border-4 border-white object-cover" /><button type="button" className="quiet" onClick={() => set({ ...d, image: null })}>Remove photo</button></div>
          : <button type="button" className="outline-btn my-3 w-full" onClick={() => file.current?.click()}><Icon name="photo" />Add a photo</button>}
        <div aria-hidden="true" className="absolute -left-[9999px] size-px overflow-hidden"><label>Website<input tabIndex={-1} autoComplete="off" value={d.website} onChange={(e) => set({ ...d, website: e.target.value })} /></label></div>
        <p role="alert" className="text-[0.95rem] text-alarm">{problem}</p>
      </>}
    </Sheet>
  );
}
