import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Page } from "@/components/ui/Header";
import { Icon } from "@/components/ui/icons";
import { Letter, Picture } from "@/components/ui/Letter";
import { Notice } from "@/components/ui/Notice";
import { useToast } from "@/components/ui/Toast";
import { api, messageOf } from "@/lib/api";
import { saveBlob } from "@/lib/card";
import { EVENTS, spaceTitle } from "@/lib/events";
import { formatDay } from "@/lib/time";
import type { OpenedGift, OwnerSpace } from "@/lib/types";

type Filter = "all" | "favourites" | "pictures" | "replied";
export default function MemoryBook() {
  const id = useSearchParams()[0].get("id") ?? "", say = useToast();
  const [space, setSpace] = useState<OwnerSpace | null | undefined>(undefined), [list, setList] = useState<OpenedGift[]>([]), [error, setError] = useState("");
  const [q, setQ] = useState(""), [filter, setFilter] = useState<Filter>("all"), [open, setOpen] = useState<OpenedGift | null>(null), [making, setMaking] = useState(0);
  const load = useCallback(async () => { try { const s = await api.space(id); if (s) setList(await api.openedGifts(id, s.event)); setSpace(s); setError(""); } catch (e) { setError(messageOf(e)); } }, [id]);
  useEffect(() => { void load(); }, [load]);
  const shown = useMemo(() => {
    const t = q.trim().toLocaleLowerCase();
    return list.filter((g) => (filter === "all" || (filter === "favourites" ? g.favourite : filter === "pictures" ? g.imagePath : g.reply)) && (!t || g.message.toLocaleLowerCase().includes(t) || (g.from ?? "anonymous").toLocaleLowerCase().includes(t)));
  }, [list, q, filter]);
  const close = useCallback(() => setOpen(null), []);
  if (error) return <Notice title="This didn’t load"><p>{error}</p><button className="tag mt-6" onClick={load}>Try again</button></Notice>;
  if (space === null) return <Notice title="This isn’t in your account"><Link to="/my/" className="tag mt-3">My spaces</Link></Notice>;
  if (!space) return <div className="min-h-dvh" aria-busy="true" />;
  const ev = EVENTS[space.event];
  async function pdf() {
    setMaking(1);
    try { const { buildBook } = await import("@/lib/pdf"); saveBlob(await buildBook(space!, shown, setMaking), `everglow-${space!.recipientName.replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase()}-memories.pdf`); say("Book saved"); } catch (e) { console.error(e); say("The PDF couldn’t be made. Try again.", "error"); }
    setMaking(0);
  }
  return (
    <Page wide nav={<Link to={`/my/space/?id=${space.id}`} className="quiet">Back to the {space.event === "christmas" ? "tree" : "space"}</Link>}>
      <h1 className="text-[clamp(2.6rem,9vw,4rem)]">Memory book</h1>
      <p className="mt-2 text-mist">{spaceTitle(space.event, space.recipientName)}{space.anytime ? "" : `, ${formatDay(space.unlockAt, space.timezone)}`}</p>
      {!list.length ? <div className="mt-8 max-w-md text-[1.0625rem]"><p>{space.unlocked ? `Each ${ev.gift} you open is kept here.` : `Nothing here until the day. Each ${ev.gift} you open is kept in this book.`}</p><Link to={`/my/space/?id=${space.id}`} className="tag mt-7">{space.unlocked ? `Open a ${ev.gift}` : "Go back"}</Link></div> : <>
        <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-3">
          <label className="flex min-w-[15rem] flex-1 items-center gap-2 border-b-[1.5px] border-line focus-within:border-candle"><Icon name="search" size={20} /><span className="sr-only">Search messages</span><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search names and messages" className="min-h-12 w-full bg-transparent outline-none placeholder:text-[#7886a8]" /></label>
          <button className="outline-btn" onClick={pdf} disabled={making > 0 || !shown.length}><Icon name="download" />{making ? `Page ${making} of ${shown.length}…` : "Save as PDF"}</button>
        </div>
        <div className="no-bar -mx-5 mt-2 flex gap-1 overflow-x-auto px-3" role="group" aria-label="Filter">
          {([["all", "All"], ["favourites", "Favourites"], ["pictures", "With pictures"], ["replied", "Replied to"]] as const).map(([v, l]) => <button key={v} aria-pressed={filter === v} onClick={() => setFilter(v)} className={`min-h-11 shrink-0 px-2.5 font-semibold ${filter === v ? "text-candle underline decoration-2 underline-offset-8" : "text-mist"}`}>{l}</button>)}
        </div>
        {shown.length ? <div className="mt-6 gap-6 min-[700px]:columns-2 min-[1000px]:columns-3">
          {shown.map((g) => <button key={g.id} onClick={() => setOpen(g)} className="paper mb-6 block w-full break-inside-avoid px-6 pb-5 pt-6 text-left transition-transform duration-300 hover:-translate-y-1">
            {g.imagePath && <Picture path={g.imagePath} alt="" className="mb-4 max-h-64 w-full border-[7px] border-white object-cover shadow" />}
            <span dir="auto" className="line-clamp-[9] whitespace-pre-wrap break-words font-display text-[1.1rem] leading-relaxed">{g.message}</span>
            <span className="mt-3 flex items-end justify-between gap-3"><span dir="auto" className={`min-w-0 break-words ${g.from ? "font-hand text-[1.75rem] leading-none" : "font-display italic"}`}>{g.from ?? "Anonymous"}</span>{g.favourite && <span className="text-[#a3182a]"><Icon name="heart" fill size={20} /></span>}</span>
          </button>)}
        </div> : <p className="mt-10 text-mist">Nothing matches. Try another word or filter.</p>}
      </>}
      {open && <Letter key={open.id} gift={open} onClose={close} onChange={(g) => { setOpen(g); setList((l) => l.map((x) => (x.id === g.id ? g : x))); }} />}
    </Page>
  );
}
