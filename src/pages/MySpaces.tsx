import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Page } from "@/components/ui/Header";
import { useServerNow } from "@/hooks";
import { api, messageOf } from "@/lib/api";
import { EVENTS, countOf, spaceTitle } from "@/lib/events";
import { asset } from "@/lib/supabase";
import { formatDay, split } from "@/lib/time";
import type { SpaceSummary } from "@/lib/types";

function Row({ s, now }: { s: SpaceSummary; now: number }) {
  const t = split(new Date(s.unlockAt).getTime() - now), left = s.count - s.opened;
  const when = s.unlocked ? (s.count === 0 ? s.anytime ? "Waiting for the first one" : `The day was ${formatDay(s.unlockAt, s.timezone)}` : left ? `${countOf(s.event, left)} to open` : "All opened")
    : t.days ? `Opens in ${t.days} ${t.days === 1 ? "day" : "days"}` : `Opens in ${t.hours} h ${t.minutes} min`;
  return (
    <li className="border-b border-line/50">
      <Link to={`/my/space/?id=${s.id}`} className="group flex items-center gap-5 py-4">
        <img src={asset(`scenes/${s.event}.jpg`)} alt="" loading="lazy" className="h-32 w-24 shrink-0 object-cover object-[50%_60%] transition-transform duration-500 group-hover:scale-[1.03] min-[900px]:h-44 min-[900px]:w-36" />
        <span className="min-w-0">
          <span className="block break-words font-display text-[1.65rem] leading-tight min-[900px]:text-[2.2rem]">{spaceTitle(s.event, s.recipientName)}</span>
          <span className={`mt-1.5 block font-semibold ${s.unlocked && left ? "text-candle" : ""}`}>{when}</span>
          <span className="block text-mist">{countOf(s.event, s.count)}{s.forOther && !s.claimed ? `, waiting to be handed to ${s.recipientName}` : ""}</span>
        </span>
      </Link>
    </li>
  );
}
export default function MySpaces() {
  const [list, set] = useState<SpaceSummary[] | null>(null), [error, setError] = useState("");
  const load = () => { setError(""); api.mySpaces().then(set, (e) => setError(messageOf(e))); };
  useEffect(load, []);
  const now = useServerNow(list?.[0]?.serverNow ?? new Date().toISOString());
  return (
    <Page wide nav={<Link to="/account/" className="quiet">Account</Link>}>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5"><h1 className="text-[clamp(2.6rem,9vw,4rem)]">My spaces</h1>{Boolean(list?.length) && <Link to="/create/" className="tag">Make another</Link>}</div>
      {error ? <div className="mt-10"><p>{error}</p><button className="outline-btn mt-4" onClick={load}>Try again</button></div>
        : !list ? <div className="min-h-[50vh]" aria-busy="true" />
        : list.length ? <ul className="mt-7 border-t border-line/50">{list.map((s) => <Row key={s.id} s={s} now={now} />)}</ul>
        : <div className="mt-8 max-w-md"><p className="text-[1.0625rem] text-frost/85">{EVENTS.christmas.line}</p><Link to="/create/" className="tag mt-7">Make your first</Link></div>}
    </Page>
  );
}
