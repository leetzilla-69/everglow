import { Component, Suspense, lazy, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { StageProps } from "@/components/scene/Stage";
import { useSound } from "@/hooks";
import type { Design } from "@/lib/design";
import { EVENTS, type EventId } from "@/lib/events";
import { STILL, frame, type Inset } from "@/lib/framing";
import { sound } from "@/lib/sound";
import { asset } from "@/lib/supabase";
import { Icon } from "./icons";

const Stage = lazy(() => import("@/components/scene/Stage"));

let supported: boolean | undefined;
function hasWebGL() {
  if (supported !== undefined) return supported;
  // A browser without graphics acceleration would draw this on the processor, a few frames a second. It gets the picture.
  const strict = !("__everglowStep" in globalThis);
  try {
    const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: strict });
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return (supported = Boolean(gl));
  } catch { return (supported = false); }
}

/**
 * One 3D engine for the whole visit. It lives in a DOM node that each page borrows, so moving between
 * pages keeps the compiled scene instead of building it again.
 */
type State = { props: StageProps | null; active: boolean; ready: EventId | null; broken: boolean };
let state: State = { props: null, active: false, ready: null, broken: false };
const listeners = new Set<() => void>();
const set = (p: Partial<State>) => { state = { ...state, ...p }; listeners.forEach((f) => f()); };
const useScene = () => useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => state);
const node = document.createElement("div");
node.style.cssText = "position:absolute;inset:0";

class Guard extends Component<{ children: React.ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch() { set({ broken: true }); }
  render() { return this.state.bad ? null : this.props.children; }
}

export function SceneHost() {
  const s = useScene();
  if (!s.props || s.broken || !hasWebGL()) return null;
  return createPortal(<Guard><Suspense fallback={null}><Stage {...s.props} active={s.active} onReady={(ready) => set({ ready })} /></Suspense></Guard>, node);
}

const DRIFT: Record<Design["falling"]["kind"], string | null> = { snow: "#ffffff", petals: "#f3b4c0", confetti: "#ffd58a", sparks: "#ffb765", none: null };
const FLAKES = Array.from({ length: 34 }, (_, i) => { const r = (n: number) => { const x = Math.sin(i * 127.1 + n * 311.7) * 43758.5; return x - Math.floor(x); }; return { left: `${r(1) * 100}%`, size: 2 + r(2) * 4, time: 7 + r(3) * 8, wait: -r(4) * 15, sway: (r(5) - 0.5) * 90, fade: 0.45 + r(6) * 0.5 }; });

/**
 * What's on screen until the 3D scene is ready: a picture taken by the same camera, placed exactly where the
 * scene will appear. Its snow and glow are CSS animations, which keep moving while the scene is being prepared.
 */
function Still({ event, design, inset, hide }: { event: EventId; design: Design; inset?: Inset; hide: boolean }) {
  const box = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: 0, h: 0 }), [gone, setGone] = useState(false);
  useLayoutEffect(() => {
    const el = box.current!, f = () => setSize({ w: el.offsetWidth, h: el.offsetHeight }); f();
    const ro = new ResizeObserver(f); ro.observe(el); return () => ro.disconnect();
  }, []);
  useEffect(() => { if (!hide) { setGone(false); return; } const t = setTimeout(() => setGone(true), 900); return () => clearTimeout(t); }, [hide]);
  const f = frame(event, design, size.w || 1, size.h || 1, { top: inset?.top ?? 0, bottom: inset?.bottom ?? 0, left: inset?.left ?? 0, right: inset?.right ?? 0 });
  const w = STILL.width * f.perUnit, h = STILL.height * f.perUnit, colour = DRIFT[design.falling.kind];
  // Someone's own decorations won't match the picture, so it only sets the mood.
  const own = JSON.stringify(design) !== JSON.stringify(EVENTS[event].design);
  return (
    <div ref={box} className={`pointer-events-none absolute inset-0 overflow-hidden transition-opacity duration-700 ${hide ? "opacity-0" : ""}`} style={gone ? { visibility: "hidden" } : undefined}>
      {size.w > 0 && !gone && <>
        <img src={asset(`scenes/wide/${event}.webp`)} alt="" fetchPriority="high" className="absolute max-w-none" style={{ width: Math.max(w, 1), height: h, left: size.w / 2 - f.offX - w / 2, top: size.h / 2 - f.offY - h / 2, filter: own ? "blur(12px) brightness(.75)" : undefined }} />
        <span className="still-glow absolute rounded-full" style={{ width: f.perUnit * 5, height: f.perUnit * 5, left: size.w / 2 - f.offX - f.perUnit * 2.5, top: size.h / 2 - f.offY - f.perUnit * 2.5, background: `radial-gradient(circle, ${design.lights.colors[0]}2b, transparent 65%)` }} />
        {colour && FLAKES.map((k, i) => <i key={i} className={design.falling.kind === "sparks" ? "flake rise" : "flake"} style={{ left: k.left, width: k.size, height: k.size, background: colour, opacity: k.fade, animationDuration: `${k.time}s`, animationDelay: `${k.wait}s`, "--sway": `${k.sway}px` } as React.CSSProperties} />)}
      </>}
    </div>
  );
}

/** The full-screen scene, with a still picture until 3D is ready or where it isn't available. */
export function Scene({ on3d, ...props }: StageProps & { on3d?: (ok: boolean) => void }) {
  const slot = useRef<HTMLDivElement>(null), s = useScene();
  const flat = s.broken || !hasWebGL(), ready = !flat && s.ready === props.event;
  useLayoutEffect(() => { slot.current!.append(node); return () => { node.remove(); set({ active: false }); }; }, []);
  useLayoutEffect(() => { set({ props, active: true }); }, Object.values(props)); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (flat) on3d?.(false); }, [flat, on3d]);
  return (
    <div className="absolute inset-0 overflow-hidden bg-night" aria-hidden="true">
      <div ref={slot} className="absolute inset-0" />
      <Still key={props.event} event={props.event} design={props.design} inset={props.inset} hide={ready} />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-night/80 to-transparent" />
    </div>
  );
}

export function SoundButton({ track }: { track: string }) {
  const on = useSound();
  useEffect(() => { sound.setTrack(track); }, [track]);
  return (
    <button type="button" className="icon-btn" aria-pressed={on} aria-label={on ? "Turn sound off" : "Turn sound on"} onClick={() => sound.toggle(track)}>
      <Icon name={on ? "soundOn" : "soundOff"} />
    </button>
  );
}
