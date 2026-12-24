import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { sound } from "@/lib/sound";

/** Current time by the server's clock, ticking once a second. Display only: the server decides what is unlocked. */
export function useServerNow(serverNow: string) {
  const offset = useRef(0);
  const [now, set] = useState(() => new Date(serverNow).getTime());
  useEffect(() => {
    offset.current = new Date(serverNow).getTime() - Date.now();
    const tick = () => set(Date.now() + offset.current);
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [serverNow]);
  return now;
}

export function useMedia(q: string) {
  return useSyncExternalStore((f) => { const m = matchMedia(q); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, () => matchMedia(q).matches, () => false);
}
export const useWide = () => useMedia("(min-width: 900px)");

/** Measures a panel so the 3D scene can centre itself in the space that is left. */
export function usePanelInset(active = true) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [size, set] = useState({ w: 0, h: 0 });
  const wide = useWide();
  useLayoutEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(() => set({ w: el.offsetWidth, h: el.offsetHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  const inset = useMemo(() => (!active || !el ? {} : wide ? { right: size.w } : { bottom: size.h }), [active, el, wide, size]);
  return [setEl, inset] as const;
}

export const useSound = () => useSyncExternalStore(sound.subscribe, sound.isOn, () => false);
