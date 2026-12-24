import { AnimatePresence, motion } from "motion/react";
import { createContext, useCallback, useContext, useRef, useState } from "react";

type Say = (text: string, tone?: "ok" | "error") => void;
const Ctx = createContext<Say>(() => {});
export const useToast = () => useContext(Ctx);

export function ToastHost({ children }: { children: React.ReactNode }) {
  const [t, set] = useState<{ id: number; text: string; tone: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const say = useCallback<Say>((text, tone = "ok") => {
    clearTimeout(timer.current); set({ id: Date.now(), text, tone });
    timer.current = setTimeout(() => set(null), tone === "error" ? 6000 : 3200);
  }, []);
  return (
    <Ctx value={say}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+4.5rem)] z-[90] flex justify-center px-5">
        <AnimatePresence mode="wait">
          {t && (
            <motion.p key={t.id} initial={{ y: -16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -10, opacity: 0 }}
              className={`paper max-w-md px-5 py-3 text-[0.95rem] font-medium shadow-2xl ${t.tone === "error" ? "border-l-4 border-garnet" : ""}`}>{t.text}</motion.p>
          )}
        </AnimatePresence>
      </div>
    </Ctx>
  );
}
