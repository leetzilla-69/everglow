import { AnimatePresence, motion } from "motion/react";
import { Link } from "react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { GIFT_SETS, SHAPES } from "@/lib/design";
import { EVENTS, type EventId } from "@/lib/events";
import type { StageGift } from "@/lib/types";
import { TopBar } from "@/components/ui/Header";
import { Scene, SoundButton } from "@/components/ui/Scene";
import { usePanelInset, useWide } from "@/hooks";
import { useUser } from "@/hooks/useAuth";
import { useOccasions } from "@/hooks/useOccasions";

export const sample = (event: EventId): StageGift[] => Array.from({ length: 13 }, (_, i) => ({
  key: `${event}${i}`, slot: i, appearance: { ...GIFT_SETS[(i * 5 + 2) % 8][1], shape: i % 3 === 0 ? EVENTS[event].gifting.shape : SHAPES[(i * 3) % 6] },
}));

export default function Landing() {
  const signedIn = Boolean(useUser());
  const on = useOccasions(), [picked, setEvent] = useState<EventId>("christmas"), event = on.includes(picked) ? picked : on[0];
  const [panel, inset] = usePanelInset();
  const wide = useWide(), rail = useRef<HTMLDivElement>(null);
  const ev = EVENTS[event], gifts = useMemo(() => sample(event), [event]);
  useEffect(() => {
    const el = rail.current?.querySelector<HTMLElement>("[aria-checked=true]");
    if (el && rail.current) rail.current.scrollTo({ left: el.offsetLeft - 24, behavior: "smooth" });
  }, [event]);
  const move = (d: number) => {
    const next = on[(on.indexOf(event) + d + on.length) % on.length];
    setEvent(next); requestAnimationFrame(() => rail.current?.querySelector<HTMLElement>("[aria-checked=true]")?.focus({ preventScroll: true }));
  };
  return (
    <>
      <section className="relative h-[100svh] min-h-[36rem] overflow-hidden">
        <Scene event={event} design={ev.design} gifts={gifts} inset={wide ? { left: inset.right ? 520 : 0, top: 30, bottom: 80 } : { ...inset, top: 40 }} />
        <TopBar><SoundButton track={ev.design.music} /><Link to={signedIn ? "/my/" : "/login/"} className="quiet px-2">{signedIn ? "My spaces" : "Sign in"}</Link></TopBar>
        <div ref={panel} className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-night via-night/88 to-transparent pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-20 min-[900px]:inset-y-0 min-[900px]:left-0 min-[900px]:right-auto min-[900px]:flex min-[900px]:w-[36rem] min-[900px]:flex-col min-[900px]:justify-center min-[900px]:bg-gradient-to-r min-[900px]:pl-6">
          <h1 className="legible px-5 text-[clamp(2.35rem,10.5vw,4.4rem)] min-[900px]:text-[4.4rem]">Gifts that wait for the day.</h1>
          <div ref={rail} role="radiogroup" aria-label="Choose an occasion" className="no-bar mt-4 flex snap-x overflow-x-auto px-3 min-[900px]:max-w-[30rem] min-[900px]:flex-wrap"
            onKeyDown={(e) => { if (["ArrowRight", "ArrowDown"].includes(e.key)) { e.preventDefault(); move(1); } if (["ArrowLeft", "ArrowUp"].includes(e.key)) { e.preventDefault(); move(-1); } }}>
            {on.map((id) => (
              <button key={id} type="button" role="radio" aria-checked={id === event} tabIndex={id === event ? 0 : -1} onClick={() => setEvent(id)}
                className={`relative min-h-11 shrink-0 snap-start px-2.5 font-display text-[1.22rem] transition-colors ${id === event ? "text-candle" : "text-mist hover:text-frost"}`}>
                {EVENTS[id].name}
                {id === event && <motion.span layoutId="lit" className="absolute inset-x-2.5 bottom-1 h-[2px] bg-candle shadow-[0_0_14px_2px_rgb(255_194_122/0.7)]" />}
              </button>
            ))}
          </div>
          <div className="min-h-[4.6rem] px-5 pt-3 min-[900px]:max-w-[27rem]">
            <AnimatePresence mode="wait"><motion.p key={event} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} className="text-[1.0625rem] text-frost/90">{ev.line}</motion.p></AnimatePresence>
          </div>
          <div className="flex items-center gap-6 px-5 pt-2">
            <Link to={`/create/?event=${event}`} className="tag flex-1 min-[900px]:flex-none min-[900px]:px-12">{event === "christmas" ? "Make a tree" : "Make this one"}</Link>
            <a href="#how" className="quiet shrink-0">How it works</a>
          </div>
        </div>
      </section>
      <section id="how" className="paper relative z-10">
        <div className="mx-auto grid max-w-5xl gap-x-16 gap-y-10 px-6 py-20 min-[900px]:grid-cols-[1.1fr_1fr] min-[900px]:py-28">
          <h2 className="text-[clamp(2.1rem,8vw,3.6rem)]">A message is better when you have to wait for it.</h2>
          <ol className="space-y-7 text-[1.0625rem]">
            {[["Decorate a place", "Pick an occasion, dress it, choose the day it opens, or let it be opened any time. Make it for yourself or for someone else."],
              ["Send the link", "WhatsApp, a story card, or a QR code on paper. Visitors don’t need an account."],
              ["Let it fill up", "Each friend wraps a box, writes up to 2,000 characters, adds a photo if they like, and watches it land."],
              ["Open them on the day", "One ribbon at a time. Reply, keep favourites, and save them all as a printed book."]].map(([t, d], i) => (
              <li key={t} className="grid grid-cols-[2.2rem_1fr]"><span className="font-display text-2xl leading-7 text-[#a3182a]">{i + 1}</span><div><h3 className="text-[1.4rem]">{t}</h3><p className="mt-1.5 text-sepia/85">{d}</p></div></li>
            ))}
          </ol>
          <div className="border-t border-sepia/25 pt-8 min-[900px]:col-span-2">
            <h3 className="text-[1.6rem]">The lock is real</h3>
            <p className="mt-2 max-w-[60ch] text-sepia/85">If you choose a day, the database refuses to hand over a message before the opening time, and it goes by its own clock. Changing the date on a phone does nothing. Once a gift has been left, the opening day can’t be brought forward either.</p>
            <Link to="/create/" className="mt-7 inline-flex min-h-12 items-center bg-sepia px-7 font-semibold text-paper transition-colors hover:bg-[#4d3524]">Make one now</Link>
          </div>
        </div>
        <footer className="border-t border-sepia/20"><div className="mx-auto flex max-w-5xl flex-wrap justify-between gap-4 px-6 py-6 text-[0.95rem]"><span>Everglow</span><Link to="/privacy/" className="underline underline-offset-4">Privacy</Link></div></footer>
      </section>
    </>
  );
}
