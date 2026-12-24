import { Link, useNavigate, useSearchParams } from "react-router";
import { useCallback, useDeferredValue, useEffect, useMemo, useReducer, useState } from "react";
import {
  ENVIRONMENTS, FALLING, FLOORS, LABELS, LIGHT_PALETTES, LIGHT_PATTERNS, MUSIC, OBJECTS, ORNAMENTS, ORNAMENT_PALETTES, TINTS, TOPPERS, TREE_COLORS, TREE_SHAPES,
  designSchema, randomDesign, type Design,
} from "@/lib/design";
import { EVENTS, spaceTitle, type EventId } from "@/lib/events";
import { defaultLocal } from "@/lib/time";
import type { OwnerSpace } from "@/lib/types";
import { ApiError, api, messageOf } from "@/lib/api";
import { AuthForm } from "@/components/ui/AuthForm";
import { OpeningFields } from "@/components/ui/DateFields";
import { Choices, Field, Group, Palettes, Slider, Swatches } from "@/components/ui/controls";
import { TopBar } from "@/components/ui/Header";
import { Icon } from "@/components/ui/icons";
import { Scene, SoundButton } from "@/components/ui/Scene";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { usePanelInset } from "@/hooks";
import { useUser } from "@/hooks/useAuth";
import { useLimits } from "@/hooks/useLimits";
import { useOccasions } from "@/hooks/useOccasions";

type H = { past: Design[]; now: Design; next: Design[]; tag: string };
type A = { type: "set"; design: Design; tag?: string } | { type: "undo" | "redo" | "settle" } | { type: "load"; design: Design };
/** Slider drags share a tag, so one drag is one undo step. */
function history(h: H, a: A): H {
  switch (a.type) {
    case "set": return a.tag && a.tag === h.tag ? { ...h, now: a.design } : { past: [...h.past.slice(-79), h.now], now: a.design, next: [], tag: a.tag ?? "" };
    case "undo": return h.past.length ? { past: h.past.slice(0, -1), now: h.past.at(-1)!, next: [h.now, ...h.next], tag: "" } : h;
    case "redo": return h.next.length ? { past: [...h.past, h.now], now: h.next[0], next: h.next.slice(1), tag: "" } : h;
    case "settle": return { ...h, tag: "" };
    case "load": return { past: [], now: a.design, next: [], tag: "" };
  }
}
export const opts = <T extends string>(list: readonly T[]) => list.map((v) => [v, LABELS[v]] as const);
const EMPTY: never[] = [];
const DRAFT = "everglow-draft";
type Tab = "about" | "tree" | "trim" | "place" | "music";
export function Studio({ initialEvent, existing }: { initialEvent: EventId; existing?: OwnerSpace }) {
  const go = useNavigate(), say = useToast(), authed = Boolean(useUser());
  const [event, setEvent] = useState<EventId>(existing?.event ?? initialEvent);
  const ev = EVENTS[event], isTree = event === "christmas";
  const [h, dispatch] = useReducer(history, { past: [], now: existing?.design ?? ev.design, next: [], tag: "" });
  const d = h.now, shown = useDeferredValue(d); // Sliders stay smooth while the tree rebuilds.
  const [tab, setTab] = useState<Tab>(existing ? (isTree ? "tree" : "trim") : "about");
  const [name, setName] = useState(existing?.recipientName ?? ""), [greeting, setGreeting] = useState(existing?.greeting ?? ev.greeting);
  const [forOther, setForOther] = useState(false), [anytime, setAnytime] = useState(false), [zone, setZone] = useState(existing?.timezone ?? ""), [local, setLocal] = useState("");
  const [nameError, setNameError] = useState(""), [busy, setBusy] = useState(false), [auth, setAuth] = useState(false);
  const [panel, inset] = usePanelInset(), offered = useOccasions(), longest = Math.max(useLimits().greeting, existing?.greeting.length ?? 0);

  useEffect(() => {
    if (existing) return;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    // Only survives the round trip to Google's sign-in page.
    try {
      const raw = sessionStorage.getItem(DRAFT); sessionStorage.removeItem(DRAFT);
      const s = raw && JSON.parse(raw), design = s && designSchema.safeParse(s.design);
      if (s && design?.success) { setEvent(s.event); setName(s.name); setGreeting(s.greeting); setForOther(s.forOther); setAnytime(Boolean(s.anytime)); setZone(s.zone); setLocal(s.local); dispatch({ type: "load", design: design.data }); return; }
    } catch {}
    setZone(tz); setLocal(defaultLocal(EVENTS[initialEvent].date, tz));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const set = useCallback((patch: Partial<Design>, tag?: string) => dispatch({ type: "set", design: { ...d, ...patch }, tag }), [d]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z" || (e.target as HTMLElement).matches?.("input:not([type=range]):not([type=radio]),textarea")) return;
      e.preventDefault(); dispatch({ type: e.shiftKey ? "redo" : "undo" });
    };
    addEventListener("keydown", key); return () => removeEventListener("keydown", key);
  }, []);

  function changeEvent(id: EventId) {
    if (greeting === ev.greeting) setGreeting(EVENTS[id].greeting);
    setEvent(id); setLocal(defaultLocal(EVENTS[id].date, zone)); dispatch({ type: "load", design: EVENTS[id].design });
  }
  const missing = !existing && !offered.includes(event);
  useEffect(() => { if (missing) changeEvent(offered[0]); }, [missing]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save() {
    if (!name.trim()) { setNameError(forOther ? "Add their name." : "Add your name."); setTab("about"); return; }
    setBusy(true);
    try {
      if (existing) {
        await api.updateSpace(existing.id, { design: d, recipientName: name.trim(), greeting });
        go(`/my/space/?id=${existing.id}`);
      } else {
        const id = await api.createSpace({ event, forOther, recipientName: name.trim(), greeting, design: d, openAnytime: anytime, unlockLocal: local, timezone: zone });
        go(`/my/space/?id=${id}&new=1`, { replace: true });
      }
    } catch (e) {
      setBusy(false);
      if (e instanceof ApiError && e.code === "signed_out") setAuth(true); else { say(messageOf(e), "error"); }
    }
  }
  const tabs: [Tab, string][] = [["about", "Details"], ...(isTree ? [["tree", "Tree"] as [Tab, string]] : []), ["trim", isTree ? "Trimmings" : "Lights"], ["place", "Setting"], ["music", "Music"]];
  const title = name.trim() ? spaceTitle(event, name.trim()) : ev.name;

  return (
    <main className="fixed inset-0 overflow-hidden">
      <Scene event={event} design={shown} gifts={EMPTY} inset={{ ...inset, top: 78 }} />
      <TopBar className="min-[900px]:right-[26.5rem]" left={<Link to={existing ? `/my/space/?id=${existing.id}` : "/"} className="icon-btn" aria-label="Back"><Icon name="back" /></Link>}>
        <button className="icon-btn" aria-label="Undo" disabled={!h.past.length} onClick={() => dispatch({ type: "undo" })}><Icon name="undo" /></button>
        <button className="icon-btn" aria-label="Redo" disabled={!h.next.length} onClick={() => dispatch({ type: "redo" })}><Icon name="redo" /></button>
        <button className="icon-btn" aria-label="Surprise me" title="Surprise me" onClick={() => set(randomDesign(isTree, d))}><Icon name="dice" /></button>
        <button className="icon-btn" aria-label="Reset the decorations" title="Reset" onClick={() => set(existing?.design ?? ev.design)}><Icon name="reset" /></button>
        <SoundButton track={d.music} />
      </TopBar>
      <div className="pointer-events-none absolute inset-x-0 top-[calc(max(0.6rem,env(safe-area-inset-top))+3rem)] z-10 px-6 min-[900px]:right-[26.5rem]">
        <h1 className="legible text-center text-[1.9rem]">{title}</h1>
      </div>
      <section ref={panel} aria-label="Customise" className="sheet absolute inset-x-0 bottom-0 z-20 flex h-[min(50dvh,30rem)] flex-col rounded-t-2xl border-t border-line/70 min-[900px]:inset-y-0 min-[900px]:left-auto min-[900px]:h-auto min-[900px]:w-[26.5rem] min-[900px]:rounded-none min-[900px]:border-l min-[900px]:border-t-0">
        <div role="tablist" className="no-bar flex shrink-0 gap-1 overflow-x-auto border-b border-line/50 px-4">
          {tabs.map(([id, label]) => <button key={id} role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls="tabpanel" onClick={() => setTab(id)} className={`relative min-h-13 shrink-0 px-2.5 font-semibold transition-colors ${tab === id ? "text-candle after:absolute after:inset-x-2.5 after:bottom-0 after:h-[2px] after:bg-candle" : "text-mist hover:text-frost"}`}>{label}</button>)}
        </div>
        <div role="tabpanel" id="tabpanel" aria-labelledby={`tab-${tab}`} key={tab} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-4 pt-1">
          {tab === "about" && <>
            {!existing && <>
              <Group label="Occasion"><Choices name="event" value={event} options={offered.map((id) => [id, EVENTS[id].name] as const)} onChange={changeEvent} /></Group>
              <Group label="Who opens it?"><Choices name="for" value={forOther ? "other" : "me"} options={[["me", "I do"], ["other", "Someone else"]] as const} onChange={(v) => setForOther(v === "other")} />
                {forOther && <p className="mt-2.5 text-[0.9rem] text-mist">You’ll get a private link to hand it over. Only they can read what’s inside.</p>}</Group>
            </>}
            <Field label={forOther ? "Their name" : existing ? "Name on it" : "Your name"} error={nameError}>{(id, by) => <input id={id} aria-describedby={by} aria-invalid={Boolean(nameError)} className="field" value={name} maxLength={40} autoComplete="off" onChange={(e) => { setName(e.target.value); setNameError(""); }} />}</Field>
            <Field label="Greeting for visitors" hint={`${(longest - greeting.length).toLocaleString("en")} characters left`}>{(id, by) => <textarea id={id} aria-describedby={by} className="field resize-y" rows={3} maxLength={longest} value={greeting} onChange={(e) => setGreeting(e.target.value)} />}</Field>
            {!existing && <OpeningFields anytime={anytime} onAnytime={setAnytime} name={forOther ? "They" : "You"} local={local} zone={zone} onLocal={setLocal} onZone={setZone} />}
          </>}
          {tab === "tree" && <>
            <Group label="Shape"><Choices name="shape" value={d.tree.shape} options={opts(TREE_SHAPES)} onChange={(shape) => set({ tree: { ...d.tree, shape } })} /></Group>
            <Group label="Colour"><Swatches name="tree" value={d.tree.color} options={TREE_COLORS} onChange={(color) => set({ tree: { ...d.tree, color } }, "treecolor")} /></Group>
            <Slider label="Height" low="Tabletop" high="Tall" value={d.tree.height} onChange={(height) => set({ tree: { ...d.tree, height } }, "height")} onCommit={() => dispatch({ type: "settle" })} />
            <Slider label="Branches" low="Airy" high="Dense" value={d.tree.density} onChange={(density) => set({ tree: { ...d.tree, density } }, "density")} onCommit={() => dispatch({ type: "settle" })} />
            <Slider label="Snow on the branches" low="Bare" high="Buried" value={d.branchSnow} onChange={(branchSnow) => set({ branchSnow }, "bs")} onCommit={() => dispatch({ type: "settle" })} />
          </>}
          {tab === "trim" && <>
            {isTree && <>
              <Group label="Topper"><Choices name="topper" value={d.topper} options={opts(TOPPERS)} onChange={(topper) => set({ topper })} /></Group>
              <Group label="Ornaments"><Choices name="orn" value={d.ornaments.kind} options={opts(ORNAMENTS)} onChange={(kind) => set({ ornaments: { ...d.ornaments, kind } })} /></Group>
            </>}
            {!isTree && <Group label="Main colour"><Swatches name="tint" value={d.tint} options={TINTS} onChange={(tint) => set({ tint }, "tint")} /></Group>}
            <Group label={isTree ? "Ornament colours" : "Accent colours"}><Palettes name="palette" value={d.ornaments.colors} options={ORNAMENT_PALETTES} onChange={(colors) => set({ ornaments: { ...d.ornaments, colors } })} /></Group>
            {isTree && d.ornaments.kind !== "none" && <Slider label="How many" low="A few" high="Loaded" value={d.ornaments.amount} onChange={(amount) => set({ ornaments: { ...d.ornaments, amount } }, "oa")} onCommit={() => dispatch({ type: "settle" })} />}
            <Group label="Light colour"><Palettes name="lights" value={d.lights.colors} options={LIGHT_PALETTES} onChange={(colors) => set({ lights: { ...d.lights, colors } })} /></Group>
            <Group label="Light pattern"><Choices name="pattern" value={d.lights.pattern} options={opts(LIGHT_PATTERNS)} onChange={(pattern) => set({ lights: { ...d.lights, pattern } })} /></Group>
            {d.lights.pattern !== "off" && <Slider label="Bulbs" low="A few" high="Lots" value={d.lights.amount} onChange={(amount) => set({ lights: { ...d.lights, amount } }, "la")} onCommit={() => dispatch({ type: "settle" })} />}
          </>}
          {tab === "place" && <>
            <Group label="Where"><Choices name="env" value={d.environment} options={opts(ENVIRONMENTS)} onChange={(environment) => set({ environment })} /></Group>
            {d.environment !== "hearth" && <Group label="Sky colour">
              <Choices name="sky" value={d.skyTint ? "own" : "auto"} options={[["auto", "As it comes"], ["own", "My own"]] as const} onChange={(v) => set({ skyTint: v === "own" ? "#4a3f8f" : null })} />
              {d.skyTint && <div className="mt-3"><Swatches name="sky" value={d.skyTint} options={[["Plum", "#4a3f8f"], ["Wine", "#8a3350"], ["Teal", "#1f6f78"], ["Copper", "#9a5b32"], ["Slate", "#4d5f7d"]]} onChange={(skyTint) => set({ skyTint }, "sky")} /></div>}
            </Group>}
            <Group label="Floor"><Choices name="floor" value={d.floor} options={opts(FLOORS)} onChange={(floor) => set({ floor })} /></Group>
            <Group label="In the air"><Choices name="fall" value={d.falling.kind} options={opts(FALLING)} onChange={(kind) => set({ falling: { ...d.falling, kind } })} /></Group>
            {d.falling.kind !== "none" && <Slider label="How much" low="A drift" high="A storm" value={d.falling.amount} onChange={(amount) => set({ falling: { ...d.falling, amount } }, "fa")} onCommit={() => dispatch({ type: "settle" })} />}
            <Group label="Around it">
              <div className="flex flex-wrap gap-2">{OBJECTS.map((o) => (
                <label key={o} className="relative cursor-pointer"><input type="checkbox" checked={d.objects.includes(o)} onChange={(e) => set({ objects: OBJECTS.filter((x) => (x === o ? e.target.checked : d.objects.includes(x))) })} className="peer absolute inset-0 opacity-0" />
                  <span className="flex min-h-11 items-center rounded-[4px] border border-line px-3.5 text-[0.95rem] text-mist transition-colors peer-checked:border-candle peer-checked:bg-candle/12 peer-checked:text-candle peer-focus-visible:outline-2 peer-focus-visible:outline-candle">{LABELS[o]}</span></label>
              ))}</div>
            </Group>
          </>}
          {tab === "music" && <Group label="Plays when a visitor turns sound on">
            <Choices name="music" value={d.music} options={opts(MUSIC)} onChange={(music) => set({ music })} />
            <p className="mt-3 text-[0.9rem] text-mist">Four original pieces written for Everglow. Tap the speaker at the top to hear yours.</p>
          </Group>}
        </div>
        <div className="shrink-0 border-t border-line/50 px-6 pb-[max(0.9rem,env(safe-area-inset-bottom))] pt-3">
          <button className="tag w-full" disabled={busy} onClick={() => (authed || existing ? save() : name.trim() ? setAuth(true) : save())}>{busy ? "Saving…" : existing ? "Save changes" : "Save and get the link"}</button>
        </div>
      </section>
      <Sheet open={auth} onClose={() => setAuth(false)} title="Keep it safe" tall>
        <p className="pb-2 text-mist">An account is how you, and only you, get back in to open the {ev.gifts}.</p>
        <AuthForm next={`/create/?event=${event}`} onDone={() => { setAuth(false); void save(); }}
          beforeRedirect={() => { try { sessionStorage.setItem(DRAFT, JSON.stringify({ event, name, greeting, forOther, anytime, zone, local, design: d })); } catch {} }} />
      </Sheet>
    </main>
  );
}

export default function CreatePage() {
  const [q] = useSearchParams(), e = q.get("event") as EventId;
  const on = useOccasions();
  return <Studio initialEvent={on.includes(e) ? e : on[0]} />;
}
