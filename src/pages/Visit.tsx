import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import type { Held } from "@/components/scene/Gift";
import { Notice } from "@/components/ui/Notice";
import { Countdown } from "@/components/ui/Countdown";
import { GiftForm, type Draft } from "@/components/ui/GiftForm";
import { TopBar } from "@/components/ui/Header";
import { Scene, SoundButton } from "@/components/ui/Scene";
import { copy } from "@/components/ui/ShareSheet";
import { useToast } from "@/components/ui/Toast";
import { usePanelInset, useServerNow, useWide } from "@/hooks";
import { ApiError, api, messageOf } from "@/lib/api";
import type { Appearance } from "@/lib/design";
import { EVENTS, countOf, spaceTitle } from "@/lib/events";
import { sound } from "@/lib/sound";
import { siteUrl } from "@/lib/supabase";
import { formatInZone } from "@/lib/time";
import type { PublicSpace, Visit } from "@/lib/types";

export default function VisitPage() {
  const slug = (useSearchParams()[0].get("s") ?? "").toLowerCase();
  const [v, set] = useState<Visit | null>(null), [error, setError] = useState("");
  const load = useCallback(async () => { try { set(await api.visit(slug)); setError(""); } catch (e) { setError(messageOf(e)); } }, [slug]);
  useEffect(() => { void load(); }, [load]);
  if (error && !v) return <Notice title="This didn’t load"><p>{error}</p><button className="tag mt-6" onClick={load}>Try again</button></Notice>;
  if (!v) return <div className="min-h-dvh" aria-busy="true" />;
  if (v.state === "missing") return <Notice title="Nothing lives here"><p>The link may be missing a few characters, or the space was removed. Ask whoever sent it for a fresh one.</p><Link to="/" className="tag mt-7">Make your own</Link></Notice>;
  if (v.state === "closed") return <Notice title="This space is closed"><p>Its owner isn’t letting visitors in at the moment.</p><Link to="/" className="tag mt-7">Make your own</Link></Notice>;
  if (v.state !== "ok") return <Passcode slug={slug} onOk={load} />;
  return <Space key={slug} first={v} reload={load} />;
}

function Passcode({ slug, onOk }: { slug: string; onOk: () => void }) {
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  return (
    <Notice title="There’s a passcode">
      <form onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(""); try { await api.passcode(slug, String(new FormData(e.currentTarget).get("code"))); onOk(); } catch (err) { setError(messageOf(err)); } setBusy(false); }}>
        <label htmlFor="code">Whoever sent you the link can tell you what it is.</label>
        <input id="code" name="code" className="field mt-3 text-xl" autoComplete="off" autoCapitalize="none" required maxLength={40} />
        <p role="alert" className="min-h-6 pt-1 text-alarm">{error}</p>
        <button className="tag mt-3 w-full" disabled={busy}>{busy ? "Checking…" : "Go in"}</button>
      </form>
    </Notice>
  );
}

/** Short greetings show in full. Long ones open on request, so they never cover the scene. */
function Greeting({ text }: { text: string }) {
  const [open, setOpen] = useState(false), long = text.length > 180 || text.split("\n").length > 4;
  if (!text) return null;
  return <div className="mt-2.5 max-w-md">
    <p dir="auto" tabIndex={open ? 0 : undefined} className={`legible whitespace-pre-wrap break-words text-[1.0625rem] text-frost/90 ${long ? (open ? "max-h-[38dvh] overflow-y-auto overscroll-contain" : "line-clamp-3") : ""}`}>{text}</p>
    {long && <button type="button" className="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Show less" : "Read it all"}</button>}
  </div>;
}

type Mode = "idle" | "wrap" | "write" | "placing" | "done";
function Space({ first, reload }: { first: PublicSpace; reload: () => void }) {
  const [space, setSpace] = useState(first);
  const ev = EVENTS[space.event], now = useServerNow(space.serverNow), wide = useWide(), say = useToast();
  const [mode, setMode] = useState<Mode>("idle"), [look, setLook] = useState<Appearance>(ev.gifting), [slot, setSlot] = useState(0);
  const [ticket, setTicket] = useState(""), [busy, setBusy] = useState(false), [problem, setProblem] = useState(""), [keepsake, setKeepsake] = useState("");
  const [has3d, set3d] = useState(true), [round, setRound] = useState(0);
  const [sheet, sheetInset] = usePanelInset(mode === "wrap" || mode === "write"), [foot, footInset] = usePanelInset();
  const settled = useRef(false);

  const refresh = useCallback(async () => { try { const v = await api.visit(space.slug); if (v.state === "ok") setSpace(v); else reload(); } catch {} }, [space.slug, reload]);
  useEffect(() => { if (mode !== "idle") return; const t = setInterval(() => { if (!document.hidden) void refresh(); }, 30_000); return () => clearInterval(t); }, [mode, refresh]);
  const due = !space.unlocked && now >= new Date(space.unlockAt).getTime();
  useEffect(() => { if (due) { const t = setTimeout(refresh, 1200); return () => clearTimeout(t); } }, [due, refresh]);
  useEffect(() => { document.title = `${spaceTitle(space.event, space.recipientName)} · Everglow`; }, [space.event, space.recipientName]);

  async function begin() {
    setProblem(""); setBusy(true);
    try { setTicket(await api.startGift(space.slug)); setMode("wrap"); } catch (e) { say(messageOf(e), "error"); }
    setBusy(false);
  }
  async function send(d: Draft) {
    setBusy(true); setProblem("");
    try {
      const r = await api.leaveGift({ slug: space.slug, ticket, appearance: look, ...d });
      settled.current = false; setSlot(r.slot); setKeepsake(siteUrl(`k/#${r.keepsake}`)); setMode("placing");
      setTimeout(() => land(r.slot), has3d ? 9000 : 50); // Fallback if the animation can't run.
    } catch (e) {
      setProblem(messageOf(e));
      if (e instanceof ApiError && e.code === "ticket") setTicket(await api.startGift(space.slug).catch(() => ""));
    }
    setBusy(false);
  }
  const land = (at = slot) => {
    if (settled.current) return; settled.current = true; sound.fx("land");
    setSpace((s) => ({ ...s, gifts: s.gifts.some((g) => g.slot === at) ? s.gifts : [...s.gifts, { key: String(at), slot: at, appearance: look }] }));
    setMode("done"); setRound((r) => r + 1);
  };
  const held: Held | null = mode === "wrap" || mode === "write" ? { phase: "turn", appearance: look } : mode === "placing" ? { phase: "place", appearance: look, slot } : null;
  const n = space.gifts.length;
  return (
    <main className="fixed inset-0 overflow-hidden">
      <Scene event={space.event} design={space.design} gifts={space.gifts} held={held} inset={held && mode !== "placing" ? sheetInset : wide ? {} : footInset} onSettled={() => land()} on3d={set3d} />
      <TopBar><SoundButton track={space.design.music} /></TopBar>
      <AnimatePresence>
        {(mode === "idle" || mode === "done") && (
          <motion.section ref={foot} key="foot" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 30 }}
            className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-night via-night/85 to-transparent px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-16 min-[900px]:right-auto min-[900px]:top-0 min-[900px]:flex min-[900px]:w-[30rem] min-[900px]:flex-col min-[900px]:justify-end min-[900px]:bg-gradient-to-r min-[900px]:pb-12 min-[900px]:pl-10">
            {mode === "done" ? <div>
              <h1 className="legible text-[2.3rem]">It’s {ev.where}.</h1>
              <p className="mt-2 text-frost/90">{space.anytime ? `${space.recipientName} can open it whenever they like.` : `${space.recipientName} can’t open it before ${formatInZone(space.unlockAt, space.timezone)}.`}</p>
              <p className="mt-3 text-mist">Keep your private link. It shows when your {ev.gift} is opened and any reply.</p>
              <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
                <button className="tag flex-1" onClick={async () => { try { await copy(keepsake); say("Your private link is copied"); } catch (e) { say((e as Error).message, "error"); } }}>Copy my link</button>
                <a className="quiet" href={keepsake} target="_blank" rel="noopener">See it</a>
                <button className="quiet" onClick={() => setMode("idle")}>Done</button>
              </div>
            </div> : <div>
              <h1 className="legible break-words text-[clamp(2.4rem,10vw,3.6rem)]">{spaceTitle(space.event, space.recipientName)}</h1>
              <Greeting text={space.greeting} />
              <p className="mt-4 font-semibold">{n === 0 ? `Nothing ${ev.where} yet. Be the first.` : `${countOf(space.event, n)} ${ev.where}`}</p>
              {space.anytime ? <p className="mt-1 text-mist">{space.recipientName} can open each one as soon as it arrives.</p> : space.unlocked ? <p className="mt-1 text-mist">Opened on {formatInZone(space.unlockAt, space.timezone)}.</p>
                : <><Countdown to={space.unlockAt} now={now} className="mt-2" /><p className="mt-1.5 text-sm text-mist">until {formatInZone(space.unlockAt, space.timezone)}</p></>}
              <div className="mt-5 flex items-center gap-6">
                {space.accepting ? <button className="tag flex-1" onClick={begin} disabled={busy}>Leave a {ev.gift}</button> : <p className="flex-1 text-mist">This space isn’t taking new {ev.gifts}.</p>}
                <Link to={space.isOwner ? "/my/" : "/"} className="quiet shrink-0">{space.isOwner ? "This is yours" : "Make yours"}</Link>
              </div>
            </div>}
          </motion.section>
        )}
      </AnimatePresence>
      <GiftForm key={round} space={space} step={mode === "wrap" || mode === "write" ? mode : null} look={look} onLook={setLook} onStep={setMode} onClose={() => { if (!busy) setMode("idle"); }} onSend={send} busy={busy} problem={problem} panelRef={sheet} />
    </main>
  );
}
