import { Component, Suspense, lazy, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { StageProps } from "@/components/scene/Stage";
import { useSound } from "@/hooks";
import type { EventId } from "@/lib/events";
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
      <img key={props.event} src={asset(`scenes/${props.event}.jpg`)} alt="" className={`pointer-events-none absolute inset-0 size-full object-cover transition-opacity duration-700 ${ready ? "opacity-0" : "opacity-100"}`} />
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
