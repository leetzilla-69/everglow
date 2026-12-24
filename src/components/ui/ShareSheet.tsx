import { useEffect, useMemo, useState } from "react";
import type { Shutter } from "@/components/scene/Stage";
import { EVENTS, spaceTitle } from "@/lib/events";
import { formatInZone } from "@/lib/time";
import type { OwnerSpace } from "@/lib/types";
import { api, messageOf } from "@/lib/api";
import { drawInvitation, saveBlob } from "@/lib/card";
import { inviteUrl, siteUrl } from "@/lib/supabase";
import { Icon } from "./icons";
import { Sheet } from "./Sheet";
import { useToast } from "./Toast";

export const whatsapp = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;
export async function copy(text: string) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const t = document.createElement("textarea"); t.value = text; t.style.cssText = "position:fixed;opacity:0"; document.body.append(t); t.select();
    const ok = document.execCommand("copy"); t.remove(); if (!ok) throw new Error("Copying is blocked here. Press and hold the link to copy it.");
  }
}

export function ShareSheet({ open, onClose, space, shutter, panelRef }: { open: boolean; onClose: () => void; space: OwnerSpace; shutter: React.RefObject<Shutter | null>; panelRef?: (el: HTMLElement | null) => void }) {
  const say = useToast(), ev = EVENTS[space.event];
  const url = inviteUrl(space.event, space.slug), title = spaceTitle(space.event, space.recipientName);
  const text = `${title}\n${space.greeting ? `${space.greeting.length > 300 ? `${space.greeting.slice(0, 300).trimEnd()}…` : space.greeting}\n` : ""}Leave a ${ev.gift} here. ${space.anytime ? `Only ${space.recipientName} can open it.` : `Nobody can open it before ${formatInZone(space.unlockAt, space.timezone)}.`}\n${url}`;
  const [story, setStory] = useState<File | null>(null), [square, setSquare] = useState<Blob | null>(null), [claim, setClaim] = useState("");
  const preview = useMemo(() => (story ? URL.createObjectURL(story) : ""), [story]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => {
    if (!open) return;
    let live = true; setStory(null); setSquare(null);
    // Drawn ahead of time: phones only allow sharing files straight after a tap.
    const t = setTimeout(async () => {
      try {
        const a = await drawInvitation(shutter.current, { ...space, url }, "story"), b = await drawInvitation(shutter.current, { ...space, url }, "square");
        if (live) { setStory(new File([a], `everglow-${space.slug}-story.png`, { type: "image/png" })); setSquare(b); }
      } catch (e) { if (live) say(messageOf(e), "error"); }
    }, 500);
    return () => { live = false; clearTimeout(t); };
  }, [open]);

  const doCopy = async (t: string, done: string) => { try { await copy(t); say(done); } catch (e) { say(messageOf(e), "error"); } };
  async function toStory() {
    if (!story) return;
    if (navigator.canShare?.({ files: [story] })) {
      try { await copy(url).catch(() => {}); await navigator.share({ files: [story] }); return; } catch (e) { if ((e as Error).name === "AbortError") return; }
    }
    saveBlob(story, story.name); say("Card saved and link copied. Add the picture to your story, then paste the link as a sticker."); await copy(url).catch(() => {});
  }
  async function handover() {
    try { setClaim(siteUrl(`claim/#${await api.claimLink(space.id)}`)); } catch (e) { say(messageOf(e), "error"); }
  }
  const row = "flex min-h-14 w-full items-center gap-4 border-b border-line/50 text-left font-medium transition-colors hover:text-candle disabled:opacity-50";
  return (
    <Sheet open={open} onClose={onClose} title="Invite people" panelRef={panelRef} modal={false}>
      <p className="text-mist">{space.visibility === "closed" ? "This space is closed, so the link won’t work for anyone else. Change that in Settings." : `Anyone with this link${space.visibility === "passcode" ? " and the passcode" : ""} can leave a ${ev.gift}.`}</p>
      <div className="mt-4 flex items-center gap-2 border-b-[1.5px] border-line">
        <input readOnly aria-label="Invitation link" value={url} onFocus={(e) => e.target.select()} className="min-w-0 flex-1 bg-transparent py-3 text-[0.95rem] outline-none" />
        <button type="button" className="quiet shrink-0" onClick={() => doCopy(url, "Link copied")}>Copy link</button>
      </div>
      <div className="mt-4 flex gap-5">
        <div className="min-w-0 flex-1">
          <a className={row} href={whatsapp(text)} target="_blank" rel="noopener noreferrer"><Icon name="chat" />Send on WhatsApp</a>
          <button type="button" className={row} disabled={!story} onClick={toStory}><Icon name="story" />Instagram Story</button>
          <button type="button" className={row} disabled={!story} onClick={() => story && saveBlob(story, story.name)}><Icon name="download" />Save tall card</button>
          <button type="button" className={row} disabled={!square} onClick={() => square && saveBlob(square, `everglow-${space.slug}-square.png`)}><Icon name="download" />Save square card</button>
        </div>
        <div className="w-28 shrink-0 self-start bg-dusk" style={{ aspectRatio: "9/16" }}>
          {preview ? <img src={preview} alt="Your invitation card" className="size-full object-cover" /> : <p className="grid size-full place-items-center px-2 text-center text-sm text-mist">Drawing the card…</p>}
        </div>
      </div>
      {space.forOther && !space.claimed && (
        <section className="mt-7 border-t border-line/50 pt-5">
          <h3 className="text-xl">Hand it to {space.recipientName}</h3>
          <p className="mt-2 text-mist">Only {space.recipientName} will be able to open the {ev.gifts}. This private link gives them the space and removes it from your account. It works once.</p>
          {claim ? <div className="mt-3 flex flex-wrap items-center gap-x-6">
            <input readOnly aria-label="Private handover link" value={claim} onFocus={(e) => e.target.select()} className="field text-[0.95rem]" />
            <button type="button" className="quiet" onClick={() => doCopy(claim, "Private link copied")}>Copy private link</button>
            <a className="quiet" href={whatsapp(`I made this for you: ${claim}`)} target="_blank" rel="noopener noreferrer">Send on WhatsApp</a>
          </div> : <button type="button" className="outline-btn mt-4" onClick={handover}>Make the private link</button>}
        </section>
      )}
    </Sheet>
  );
}
