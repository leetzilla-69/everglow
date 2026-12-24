import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import type { Held } from "@/components/scene/Gift";
import type { Shutter } from "@/components/scene/Stage";
import { Countdown } from "@/components/ui/Countdown";
import { TopBar } from "@/components/ui/Header";
import { Icon } from "@/components/ui/icons";
import { Letter } from "@/components/ui/Letter";
import { Notice } from "@/components/ui/Notice";
import { Scene, SoundButton } from "@/components/ui/Scene";
import { SettingsSheet } from "@/components/ui/SettingsSheet";
import { ShareSheet } from "@/components/ui/ShareSheet";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { usePanelInset, useServerNow, useWide } from "@/hooks";
import { api, messageOf } from "@/lib/api";
import { EVENTS, countOf, spaceTitle } from "@/lib/events";
import { sound } from "@/lib/sound";
import { formatDay, formatInZone } from "@/lib/time";
import type { OpenedGift, OwnerGift, OwnerSpace } from "@/lib/types";

export default function OwnerSpacePage() {
  const id = useSearchParams()[0].get("id") ?? "";
  const [space, set] = useState<OwnerSpace | null | undefined>(undefined), [error, setError] = useState("");
  const load = useCallback(async () => { try { const s = await api.space(id); set(s); setError(""); return s; } catch (e) { setError(messageOf(e)); } }, [id]);
  useEffect(() => { void load(); }, [load]);
  if (space) return <Space key={space.id} space={space} setSpace={set} reload={load} />;
  if (error) return <Notice title="This didn’t load"><p>{error}</p><button className="tag mt-6" onClick={load}>Try again</button></Notice>;
  if (space === null) return <Notice title="This isn’t in your account"><p>It may belong to another account, or it was deleted.</p><Link to="/my/" className="tag mt-7">My spaces</Link></Notice>;
  return <div className="min-h-dvh" aria-busy="true" />;
}

type Panel = "share" | "settings" | "list" | null;
type Stage = "lifting" | "ready" | "opening";
function Space({ space, setSpace, reload }: { space: OwnerSpace; setSpace: (s: OwnerSpace) => void; reload: () => Promise<unknown> }) {
  const [params, setParams] = useSearchParams(), fresh = params.get("new") === "1";
  const ev = EVENTS[space.event], say = useToast(), wide = useWide(), now = useServerNow(space.serverNow);
  const [panel, setPanel] = useState<Panel>(fresh ? "share" : null);
  const [pick, setPick] = useState<{ gift: OwnerGift; stage: Stage } | null>(null), [letter, setLetter] = useState<OpenedGift | null>(null), [removing, setRemoving] = useState(false);
  const [has3d, set3d] = useState(true), [finale, setFinale] = useState(0), [party, setParty] = useState(false);
  const [foot, footInset] = usePanelInset(), [share, shareInset] = usePanelInset(panel === "share");
  const shutter = useRef<Shutter | null>(null), pending = useRef<Promise<OpenedGift> | null>(null);

  useEffect(() => { document.title = `${spaceTitle(space.event, space.recipientName)} · Everglow`; if (fresh) setParams({ id: space.id }, { replace: true }); }, []); // eslint-disable-line
  useEffect(() => { if (pick || letter) return; const t = setInterval(() => { if (!document.hidden) void reload(); }, 25_000); return () => clearInterval(t); }, [pick, letter, reload]);
  const due = !space.unlocked && now >= new Date(space.unlockAt).getTime();
  useEffect(() => { if (due) { const t = setTimeout(reload, 1200); return () => clearTimeout(t); } }, [due, reload]);

  const unopened = space.gifts.filter((g) => !g.opened), blocked = space.forOther && !space.claimed, canOpen = space.unlocked && !blocked, n = space.gifts.length;

  const choose = async (g: OwnerGift) => {
    setPanel(null); setRemoving(false);
    if (g.opened) { try { setLetter(await api.openGift(g.id)); } catch (e) { say(messageOf(e), "error"); } return; }
    setPick({ gift: g, stage: has3d ? "lifting" : "ready" });
    if (has3d) setTimeout(() => setPick((p) => (p?.gift.id === g.id && p.stage === "lifting" ? { ...p, stage: "ready" } : p)), 4000);
  };
  const reveal = async (g: OwnerGift) => {
    try {
      const l = await pending.current!; pending.current = null;
      setSpace({ ...space, gifts: space.gifts.map((x) => (x.id === g.id ? { ...x, opened: true } : x)) });
      setLetter(l); setPick(null);
    } catch (e) { setPick(null); say(messageOf(e), "error"); void reload(); }
  };
  const untie = () => {
    if (!pick) return;
    sound.fx("ribbon"); setTimeout(() => sound.fx("lid"), 1500);
    pending.current = api.openGift(pick.gift.id); pending.current.catch(() => {});
    const g = pick.gift; setPick({ gift: g, stage: "opening" });
    setTimeout(() => { if (pending.current) void reveal(g); }, has3d ? 12_000 : 0);
  };
  const closeLetter = useCallback(() => {
    setLetter(null);
    if (space.gifts.length > 0 && space.gifts.every((g) => g.opened) && !party) {
      let seen = false; try { seen = sessionStorage.getItem(`finale-${space.id}`) === "1"; sessionStorage.setItem(`finale-${space.id}`, "1"); } catch {}
      if (!seen) { setParty(true); setFinale((f) => f + 1); sound.fx("finale"); }
    }
  }, [space, party]);
  const next = () => { const g = unopened[0]; setLetter(null); if (g) void choose(g); };
  const remove = async (g: OwnerGift) => { try { await api.deleteGift(g); setPick(null); setRemoving(false); await reload(); say("Removed"); } catch (e) { say(messageOf(e), "error"); } };

  const held: Held | null = pick ? { appearance: pick.gift.appearance, slot: pick.gift.slot, phase: pick.stage === "opening" ? "open" : "lift" } : null;
  const line = n === 0 ? `Nothing ${ev.where} yet.` : canOpen ? (unopened.length ? `${countOf(space.event, unopened.length)} to open` : `All ${n} opened`) : `${countOf(space.event, n)} ${ev.where}`;
  return (
    <main className="fixed inset-0 overflow-hidden">
      <Scene event={space.event} design={space.design} gifts={space.gifts} held={held} inset={panel === "share" ? shareInset : wide ? {} : footInset} onPick={panel || letter ? undefined : (g) => { const x = space.gifts.find((y) => y.slot === g.slot); if (x) void choose(x); }}
        onSettled={() => setPick((p) => p && p.stage === "lifting" ? { ...p, stage: "ready" } : p)} onOpened={() => { if (pick && pending.current) void reveal(pick.gift); }} finale={finale} shutter={shutter} on3d={set3d} />
      <TopBar left={<Link to="/my/" className="icon-btn" aria-label="My spaces"><Icon name="back" /></Link>}>
        <SoundButton track={space.design.music} />
        {!pick && <>
          <button className="icon-btn" aria-label="Invite people" title="Invite people" onClick={() => setPanel("share")}><Icon name="share" /></button>
          <Link className="icon-btn" aria-label="Change decorations" title="Change decorations" to={`/my/edit/?id=${space.id}`}><Icon name="brush" /></Link>
          {!blocked && <Link className="icon-btn" aria-label="Memory book" title="Memory book" to={`/my/book/?id=${space.id}`}><Icon name="book" /></Link>}
          <button className="icon-btn" aria-label="Settings" title="Settings" onClick={() => setPanel("settings")}><Icon name="settings" /></button>
        </>}
      </TopBar>
      <AnimatePresence mode="wait">
        {!pick && !letter && panel !== "share" && (
          <motion.section ref={foot} key="info" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 30 }} className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-night via-night/85 to-transparent px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-16 min-[900px]:right-auto min-[900px]:top-0 min-[900px]:flex min-[900px]:w-[30rem] min-[900px]:flex-col min-[900px]:justify-end min-[900px]:bg-gradient-to-r min-[900px]:pb-12 min-[900px]:pl-10">
            <h1 className="legible break-words text-[clamp(2.3rem,9.5vw,3.4rem)]">{party ? "That’s every last one." : spaceTitle(space.event, space.recipientName)}</h1>
            <p className="mt-3 font-semibold">{party ? `They’re all kept in your memory book.` : line}</p>
            {!space.unlocked ? <><Countdown to={space.unlockAt} now={now} className="mt-2" /><p className="mt-1.5 text-sm text-mist">until {formatInZone(space.unlockAt, space.timezone)}</p></>
              : blocked ? <p className="mt-1 text-mist">It’s open, but only {space.recipientName} can look inside. Send them their private link.</p> : null}
            <div className="mt-5 flex items-center gap-6">
              {canOpen && unopened.length > 0 ? <button className="tag flex-1" onClick={() => choose(unopened[0])}>Open a {ev.gift}</button>
                : canOpen && n > 0 ? <Link className="tag flex-1" to={`/my/book/?id=${space.id}`}>Open the memory book</Link>
                : <button className="tag flex-1" onClick={() => setPanel("share")}>{blocked && space.unlocked ? `Hand it to ${space.recipientName}` : "Invite people"}</button>}
              {n > 0 && <button className="quiet shrink-0" onClick={() => setPanel("list")}>See all</button>}
            </div>
          </motion.section>
        )}
        {pick && pick.stage !== "opening" && (
          <motion.section key="pick" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-night via-night/85 to-transparent px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-20 text-center [&>*]:mx-auto [&>*]:max-w-lg">
            {canOpen ? <button className="tag w-full" disabled={pick.stage !== "ready"} onClick={untie}>Untie the ribbon</button>
              : <div><p className="flex items-center justify-center gap-2 text-[1.15rem] font-semibold"><Icon name="lock" />{space.unlocked ? `Only ${space.recipientName} can open this` : "Sealed"}</p>{!space.unlocked && <div className="mt-2 flex justify-center"><Countdown to={space.unlockAt} now={now} /></div>}</div>}
            <p className="mt-3 text-sm text-mist">Left on {formatDay(pick.gift.createdAt)}{pick.gift.imagePath ? ", with a picture inside" : ""}. Drag to turn it.</p>
            {removing ? <div className="mt-2"><p>Remove this {ev.gift} without reading it? It can’t be undone.</p><div className="flex justify-center gap-6"><button className="quiet text-alarm" onClick={() => remove(pick.gift)}>Remove it</button><button className="quiet" onClick={() => setRemoving(false)}>Keep it</button></div></div>
              : <div className="mt-1 flex justify-center gap-8"><button className="quiet" onClick={() => setPick(null)}>Put it back</button><button className="quiet text-mist" onClick={() => setRemoving(true)}>Remove</button></div>}
          </motion.section>
        )}
      </AnimatePresence>
      {letter && <Letter key={letter.id} gift={letter} onClose={closeLetter} onNext={unopened.length ? next : undefined} onChange={(g) => { setLetter(g); setSpace({ ...space, gifts: space.gifts.map((x) => (x.id === g.id ? { ...x, opened: true, favourite: g.favourite } : x)) }); }} />}
      <ShareSheet open={panel === "share"} onClose={() => setPanel(null)} space={space} shutter={shutter} panelRef={share} />
      <SettingsSheet key={`${space.unlockAt}${space.timezone}${space.visibility}`} open={panel === "settings"} onClose={() => setPanel(null)} space={space} onSaved={reload} />
      <Sheet open={panel === "list"} onClose={() => setPanel(null)} title={countOf(space.event, n)} tall>
        <ul>{space.gifts.map((g, i) => (
          <li key={g.id} className="border-b border-line/50"><button className="flex min-h-16 w-full items-center gap-4 py-2 text-left" onClick={() => choose(g)}>
            <span className="relative size-10 shrink-0 overflow-hidden rounded-[3px]" style={{ background: g.appearance.color }}>{!g.opened && <><i className="absolute inset-y-0 left-1/2 w-1.5 -translate-x-1/2" style={{ background: g.appearance.ribbonColor }} /><i className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2" style={{ background: g.appearance.ribbonColor }} /></>}</span>
            <span className="min-w-0 flex-1"><span className="block font-semibold">{g.tag ? `From ${g.tag}` : `${ev.gift[0].toUpperCase()}${ev.gift.slice(1)} ${i + 1}`}</span><span className="block text-sm text-mist">{formatDay(g.createdAt)}</span></span>
            {g.favourite && <span className="text-garnet"><Icon name="heart" fill size={18} /></span>}
            <span className="text-sm text-mist">{g.opened ? "Opened" : "Sealed"}</span></button></li>))}</ul>
      </Sheet>
    </main>
  );
}
