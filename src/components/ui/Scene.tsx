import { Component, Suspense, lazy, useEffect, useState } from "react";
import { sound } from "@/lib/sound";
import type { StageProps } from "@/components/scene/Stage";
import { useSound } from "@/hooks";
import { asset } from "@/lib/supabase";
import { Icon } from "./icons";

const Stage = lazy(() => import("@/components/scene/Stage"));

function hasWebGL() {
  // A browser without graphics acceleration would draw this on the processor, a few frames a second. It gets the picture.
  const strict = !("__everglowStep" in globalThis);
  try { return Boolean(document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: strict })); } catch { return false; }
}
class Guard extends Component<{ children: React.ReactNode; onFail: () => void }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch() { this.props.onFail(); }
  render() { return this.state.bad ? null : this.props.children; }
}

/** The full-screen scene, with a still picture until 3D is ready or where it isn't available. */
export function Scene(props: StageProps & { on3d?: (ok: boolean) => void }) {
  const [gl, setGl] = useState<boolean | null>(null);
  const [ready, setReady] = useState(false);
  const { on3d } = props;
  useEffect(() => { const ok = hasWebGL(); setGl(ok); if (!ok) on3d?.(false); }, [on3d]);
  const fail = () => { setGl(false); on3d?.(false); };
  return (
    <div className="absolute inset-0 overflow-hidden bg-night" aria-hidden="true">
      <img key={props.event} src={asset(`scenes/${props.event}.jpg`)} alt="" className={`absolute inset-0 size-full object-cover transition-opacity duration-1000 ${ready ? "opacity-0" : "opacity-100"}`} />
      {gl && <Guard onFail={fail}><div className={`absolute inset-0 transition-opacity duration-1000 ${ready ? "opacity-100" : "opacity-0"}`}><Suspense fallback={null}><Stage {...props} onReady={() => { setReady(true); props.onReady?.(); }} /></Suspense></div></Guard>}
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
