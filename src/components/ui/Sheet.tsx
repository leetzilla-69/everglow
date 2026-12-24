import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef } from "react";
import { useWide } from "@/hooks";
import { Icon } from "./icons";

/** Bottom sheet on phones, side panel on wide screens. */
export function Sheet({ open, onClose, title, children, footer, panelRef, modal = true, tall }: {
  open: boolean; onClose: () => void; title: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode;
  panelRef?: (el: HTMLElement | null) => void; modal?: boolean; tall?: boolean;
}) {
  const wide = useWide(), id = useId(), box = useRef<HTMLDivElement | null>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); close.current(); }
      if (e.key !== "Tab" || !modal || !box.current) return;
      const f = [...box.current.querySelectorAll<HTMLElement>("a[href],button:not(:disabled),input:not([tabindex='-1']),textarea,select")].filter((x) => x.offsetParent);
      if (!f.length) return;
      if (e.shiftKey && (document.activeElement === f[0] || document.activeElement === box.current)) { e.preventDefault(); f.at(-1)!.focus(); }
      else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
    };
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); before?.focus?.({ preventScroll: true }); };
  }, [open, modal]);
  const hidden = wide ? { x: "100%" } : { y: "100%" };
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-40" style={{ pointerEvents: modal ? "auto" : "none" }}>
          {modal && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-night/55" onClick={onClose} />}
          <motion.div ref={(el) => { box.current = el; panelRef?.(el); }} role="dialog" aria-modal={modal} aria-labelledby={id} tabIndex={-1}
            initial={hidden} animate={{ x: 0, y: 0 }} exit={hidden} transition={{ type: "spring", stiffness: 320, damping: 36 }}
            className={`sheet pointer-events-auto absolute bottom-0 flex flex-col outline-none ${wide ? "right-0 top-0 w-[26.5rem] border-l border-line/60" : `inset-x-0 rounded-t-2xl border-t border-line/70 ${tall ? "h-[88dvh]" : "max-h-[min(58dvh,34rem)]"}`}`}>
            <header className="flex items-start justify-between gap-4 pb-1 pl-6 pr-3 pt-4">
              <h2 id={id} className="pt-1.5 text-[1.65rem]">{title}</h2>
              <button type="button" className="icon-btn shrink-0" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-6 pt-2">{children}</div>
            {footer && <div className="border-t border-line/50 px-6 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
