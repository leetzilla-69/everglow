import { useEffect, useState } from "react";
import { Page } from "@/components/ui/Header";
import { api } from "@/lib/api";
import { DEFAULT_PRIVACY } from "@/lib/privacy";
import { supabase } from "@/lib/supabase";
import { formatDay } from "@/lib/time";
import type { PageSection } from "@/lib/types";

export default function Privacy() {
  const [page, set] = useState<{ sections: PageSection[]; updatedAt: string | null } | null>(supabase ? null : { sections: DEFAULT_PRIVACY, updatedAt: null });
  useEffect(() => { if (supabase) api.privacy().then((p) => set(p ?? { sections: DEFAULT_PRIVACY, updatedAt: null }), () => set({ sections: DEFAULT_PRIVACY, updatedAt: null })); }, []);
  return <Page><h1 className="pt-4 text-[2.8rem]">Privacy</h1>
    {page?.updatedAt && <p className="mt-1 text-mist">Last changed on {formatDay(page.updatedAt)}</p>}
    <dl className="mt-6 space-y-6">{page?.sections.map((s, i) => <div key={i}><dt dir="auto" className="break-words font-display text-[1.45rem]">{s.title}</dt><dd dir="auto" className="mt-1 whitespace-pre-wrap break-words text-frost/85">{s.text}</dd></div>)}</dl></Page>;
}
