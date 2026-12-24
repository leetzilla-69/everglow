import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { api, messageOf } from "@/lib/api";
import { formatDay } from "@/lib/time";
import type { OpenedGift } from "@/lib/types";
import { Icon } from "./icons";
import { useToast } from "./Toast";

/** Pictures come from private storage, so they're fetched with the owner's session. */
export function Picture({ path, className, alt }: { path: string; className?: string; alt: string }) {
  const [src, set] = useState(""), [bad, setBad] = useState(false);
  useEffect(() => {
    let url = "", live = true;
    api.picture(path).then((b) => { if (live) { url = URL.createObjectURL(b); set(url); } }).catch(() => live && setBad(true));
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [path]);
  if (bad) return <p className="py-4 text-[0.95rem] opacity-70">The picture couldn’t be loaded.</p>;
  return src ? <img src={src} alt={alt} className={className} /> : <div className={`${className} aspect-[4/3] bg-sepia/10`} aria-busy="true" />;
}

/** The message, unfolding out of the box. */
export function Letter({ gift, onClose, onNext, onChange }: { gift: OpenedGift; onClose: () => void; onNext?: () => void; onChange: (g: OpenedGift) => void }) {
  const say = useToast(), box = useRef<HTMLDivElement>(null);
  const [writing, setWriting] = useState(false), [text, setText] = useState(gift.reply ?? ""), [busy, setBusy] = useState(false);
  useEffect(() => {
    box.current?.focus({ preventScroll: true });
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, [onClose]);
  async function fav() {
    const on = !gift.favourite; onChange({ ...gift, favourite: on });
    try { await api.favourite(gift.id, on); } catch (e) { onChange(gift); say(messageOf(e), "error"); }
  }
  async function reply(e: React.FormEvent) {
    e.preventDefault(); if (!text.trim()) return; setBusy(true);
    try { await api.reply(gift.id, text.trim()); onChange({ ...gift, reply: text.trim() }); setWriting(false); say("Reply sent"); } catch (err) { say(messageOf(err), "error"); }
    setBusy(false);
  }
  const from = gift.from ?? "someone who’d rather not say";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-night/40 px-4 py-[max(1.5rem,env(safe-area-inset-top))]" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <motion.article ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Message from ${from}`}
        initial={{ opacity: 0, y: 130, scaleY: 0.12, scaleX: 0.6 }} animate={{ opacity: 1, y: 0, scaleY: 1, scaleX: 1 }} transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
        className="paper relative m-auto w-full max-w-lg px-7 pb-6 pt-7 shadow-[0_0_110px_-8px_rgb(255_194_122/0.6)] outline-none">
        <span aria-hidden="true" className="absolute inset-x-0 top-1/3 h-px bg-gradient-to-r from-transparent via-sepia/12 to-transparent" />
        <span aria-hidden="true" className="absolute inset-x-0 top-2/3 h-px bg-gradient-to-r from-transparent via-sepia/12 to-transparent" />
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.55, duration: 0.9 }}>
          <button type="button" onClick={onClose} aria-label="Close" className="absolute right-2 top-2 grid size-11 place-items-center"><Icon name="close" /></button>
          {gift.imagePath && <Picture path={gift.imagePath} alt={`Picture from ${from}`} className="mx-auto mb-6 mt-4 max-h-[46dvh] w-auto max-w-full -rotate-1 border-[10px] border-b-[30px] border-white object-contain shadow-lg" />}
          <p className="whitespace-pre-wrap break-words pr-6 font-display text-[1.22rem] leading-[1.62]" dir="auto">{gift.message}</p>
          <p className={`mt-6 break-words ${gift.from ? "font-hand text-[2.3rem] leading-tight" : "font-display text-lg italic"}`} dir="auto">{gift.from ?? "From someone who’d rather not say"}</p>
          <p className="mt-1 text-sm text-sepia/70">Left on {formatDay(gift.createdAt)}</p>
          {gift.reply && !writing && <div className="mt-5 border-l-2 border-[#a3182a] pl-4"><p className="text-sm font-semibold">Your reply</p><p className="whitespace-pre-wrap break-words" dir="auto">{gift.reply}</p></div>}
          {writing && (
            <form onSubmit={reply} className="mt-5">
              <label className="text-sm font-semibold" htmlFor="reply">Reply to {gift.from ?? "them"}</label>
              <textarea id="reply" autoFocus rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} className="mt-1 w-full resize-none border-b-[1.5px] border-sepia/40 bg-transparent py-2 outline-none focus:border-[#a3182a]" />
              <p className="mt-1 text-sm text-sepia/70">They’ll see it on the private page they got when they sent this.</p>
              <div className="mt-3 flex gap-5"><button disabled={busy || !text.trim()} className="min-h-11 bg-sepia px-6 font-semibold text-paper disabled:opacity-50">{busy ? "Sending…" : "Send reply"}</button><button type="button" className="min-h-11 underline underline-offset-4" onClick={() => setWriting(false)}>Cancel</button></div>
            </form>
          )}
          {!writing && (
            <div className="mt-6 flex flex-wrap items-center gap-x-5 border-t border-sepia/20 pt-3 font-semibold">
              <button type="button" onClick={fav} aria-pressed={gift.favourite} className="flex min-h-11 items-center gap-2"><span className={gift.favourite ? "text-[#a3182a]" : ""}><Icon name="heart" fill={gift.favourite} /></span>{gift.favourite ? "Favourite" : "Keep as favourite"}</button>
              <button type="button" onClick={() => setWriting(true)} className="min-h-11">{gift.reply ? "Edit reply" : "Reply"}</button>
              {onNext && <button type="button" onClick={onNext} className="ml-auto min-h-11 text-[#a3182a]">Next one</button>}
            </div>
          )}
        </motion.div>
      </motion.article>
    </div>
  );
}
