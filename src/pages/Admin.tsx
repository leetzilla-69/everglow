import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { PrivacyEditor } from "@/components/admin/PrivacyEditor";
import { Page } from "@/components/ui/Header";
import { Icon } from "@/components/ui/icons";
import { Notice } from "@/components/ui/Notice";
import { Field, Toggle } from "@/components/ui/controls";
import { useToast } from "@/components/ui/Toast";
import { refreshLimits } from "@/hooks/useLimits";
import { refreshOccasions } from "@/hooks/useOccasions";
import { ApiError, api, messageOf } from "@/lib/api";
import { EVENTS, EVENT_IDS, countOf, spaceTitle, type EventId } from "@/lib/events";
import { asset, inviteUrl } from "@/lib/supabase";
import { formatDay } from "@/lib/time";
import type { AdminOverview, AdminSpace, AdminUser } from "@/lib/types";

const PAGE = 25;
/** A searchable list that loads a page at a time. */
function useList<T>(fetcher: (q: string, offset: number) => Promise<T[]>) {
  const [q, setQ] = useState(""), [items, setItems] = useState<T[] | null>(null), [more, setMore] = useState(false), [error, setError] = useState(""), turn = useRef(0);
  const load = useCallback(async (offset: number) => {
    const me = ++turn.current;
    try { const got = await fetcher(q, offset); if (me !== turn.current) return; setItems((old) => (offset ? [...(old ?? []), ...got] : got)); setMore(got.length === PAGE); setError(""); }
    catch (e) { if (me === turn.current) setError(messageOf(e)); }
  }, [q, fetcher]);
  useEffect(() => { const t = setTimeout(() => void load(0), q ? 300 : 0); return () => clearTimeout(t); }, [load, q]);
  return { q, setQ, items, more, error, reload: () => load(0), next: () => load(items?.length ?? 0) };
}
type List<T> = ReturnType<typeof useList<T>>;

function Search<T>({ list, label }: { list: List<T>; label: string }) {
  return <label className="flex items-center gap-2 border-b-[1.5px] border-line focus-within:border-candle"><Icon name="search" size={20} /><span className="sr-only">{label}</span>
    <input type="search" value={list.q} onChange={(e) => list.setQ(e.target.value)} placeholder={label} className="min-h-12 w-full bg-transparent outline-none placeholder:text-[#7886a8]" /></label>;
}
function Foot<T>({ list, none }: { list: List<T>; none: string }) {
  if (list.error) return <p className="py-6">{list.error} <button className="quiet" onClick={list.reload}>Try again</button></p>;
  if (!list.items) return <div className="min-h-40" aria-busy="true" />;
  if (!list.items.length) return <p className="py-6 text-mist">{list.q ? "Nothing matches. Try another word." : none}</p>;
  return list.more ? <button className="outline-btn mt-5" onClick={list.next}>Show more</button> : null;
}

function Spaces({ changed }: { changed: () => void }) {
  const list = useList<AdminSpace>(api.admin.spaces), say = useToast(), [sure, setSure] = useState(""), [busy, setBusy] = useState(false);
  const remove = async (s: AdminSpace) => { setBusy(true); try { await api.admin.removeSpace(s.id); say("Space removed"); setSure(""); await list.reload(); changed(); } catch (e) { say(messageOf(e), "error"); } setBusy(false); };
  return <div>
    <Search list={list} label="Search by name, greeting, owner’s email or link code" />
    <ul>{list.items?.map((s) => (
      <li key={s.id} className="flex gap-4 border-b border-line/50 py-4">
        <img src={asset(`scenes/${s.event}.jpg`)} alt="" loading="lazy" className="h-20 w-16 shrink-0 object-cover object-[50%_60%]" />
        <div className="min-w-0 flex-1">
          <p className="break-words font-display text-[1.35rem] leading-tight">{spaceTitle(s.event, s.recipientName)}</p>
          {s.greeting && <p className="mt-1 break-words">{s.greeting}</p>}
          <p className="mt-1 break-words text-[0.95rem] text-mist">{s.owner}, made {formatDay(s.createdAt)}. {countOf(s.event, s.count)}, {s.anytime ? "opens any time" : `opens ${formatDay(s.unlockAt, s.timezone)}`}{s.visibility === "passcode" ? ", has a passcode" : s.visibility === "closed" ? ", closed to visitors" : ""}.</p>
          {sure === s.id ? <div className="mt-2"><p>Remove it with everything inside? This can’t be undone, and its owner isn’t told.</p><div className="flex gap-6"><button className="quiet text-alarm" disabled={busy} onClick={() => remove(s)}>{busy ? "Removing…" : "Remove for good"}</button><button className="quiet" onClick={() => setSure("")}>Keep it</button></div></div>
            : <div className="mt-1 flex gap-6">{s.visibility === "link" && <a className="quiet" href={inviteUrl(s.event, s.slug)} target="_blank" rel="noopener">View</a>}<button className="quiet text-alarm" onClick={() => setSure(s.id)}>Remove</button></div>}
        </div>
      </li>))}</ul>
    <Foot list={list} none="Nobody has made a space yet." />
  </div>;
}

function People({ changed }: { changed: () => void }) {
  const list = useList<AdminUser>(api.admin.users), say = useToast(), [sure, setSure] = useState(""), [busy, setBusy] = useState(false);
  const block = async (u: AdminUser, on: boolean) => { setBusy(true); try { await api.admin.setBlocked(u.id, on); say(on ? "Account blocked" : "Account unblocked"); setSure(""); await list.reload(); changed(); } catch (e) { say(messageOf(e), "error"); } setBusy(false); };
  return <div>
    <Search list={list} label="Search by email or name" />
    <ul>{list.items?.map((u) => (
      <li key={u.id} className="border-b border-line/50 py-4">
        <div className="flex flex-wrap items-start justify-between gap-x-6">
          <div className="min-w-0"><p className="break-all font-semibold">{u.email}{u.admin && <span className="ml-2 text-candle">Admin</span>}{u.blocked && <span className="ml-2 text-alarm">Blocked</span>}</p>
            <p className="break-words text-[0.95rem] text-mist">{u.name ? `${u.name}, ` : ""}{u.spaces} {u.spaces === 1 ? "space" : "spaces"}, joined {formatDay(u.createdAt)}{u.lastSeen ? `, last signed in ${formatDay(u.lastSeen)}` : ""}</p></div>
          {!u.admin && (u.blocked ? <button className="quiet" disabled={busy} onClick={() => block(u, false)}>Unblock</button> : sure !== u.id && <button className="quiet text-alarm" onClick={() => setSure(u.id)}>Block</button>)}
        </div>
        {sure === u.id && <div className="mt-2"><p>They won’t be able to sign in, and their spaces will close to visitors. Nothing is deleted, and you can undo it.</p><div className="flex gap-6"><button className="quiet text-alarm" disabled={busy} onClick={() => block(u, true)}>{busy ? "Blocking…" : "Block this account"}</button><button className="quiet" onClick={() => setSure("")}>Cancel</button></div></div>}
      </li>))}</ul>
    <Foot list={list} none="Nobody has signed up yet." />
  </div>;
}

const occasion = (e: string) => EVENTS[e as EventId]?.name ?? e;
const ACTIONS: Record<string, (t: string) => string> = {
  privacy_edited: () => "Changed the privacy page", privacy_reset: () => "Put back the original privacy page",
  limit_greeting: (t) => `Set greetings to ${t} characters`, limit_message: (t) => `Set messages to ${t} characters`,
  occasion_on: (t) => `Turned on ${occasion(t)}`, occasion_off: (t) => `Turned off ${occasion(t)}`,
  space_removed: (t) => `Removed ${t}`, user_blocked: (t) => `Blocked ${t}`, user_unblocked: (t) => `Unblocked ${t}`,
};

const LIMITS = { greeting: ["Greeting for visitors", "Shown to everyone who opens a space."], message: ["Gift message", "What each visitor can write inside a gift."] } as const;
function Limit({ limit, changed }: { limit: AdminOverview["limits"][number]; changed: () => Promise<void> }) {
  const [v, setV] = useState(String(limit.value)), [busy, setBusy] = useState(false), [error, setError] = useState(""), say = useToast(), [label, about] = LIMITS[limit.key];
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    try { await api.admin.setLimit(limit.key, Number(v)); void refreshLimits(); await changed(); say("Limit saved"); } catch (err) { setError(messageOf(err)); }
    setBusy(false);
  };
  return <form onSubmit={save} noValidate className="border-b border-line/50 py-2">
    <Field label={`${label}, in characters`} error={error} hint={`${about} From ${limit.lowest.toLocaleString("en")} to ${limit.highest.toLocaleString("en")}.`}>{(id, by) => <div className="flex items-end gap-4"><input id={id} aria-describedby={by} type="number" inputMode="numeric" min={limit.lowest} max={limit.highest} value={v} onChange={(e) => { setV(e.target.value); setError(""); }} className="field max-w-48 text-xl tabular-nums" /><button className="outline-btn" disabled={busy || Number(v) === limit.value}>{busy ? "Saving…" : "Save"}</button></div>}</Field>
  </form>;
}

type Tab = "privacy" | "limits" | "occasions" | "spaces" | "people" | "history";
export default function Admin() {
  const [data, set] = useState<AdminOverview | null>(null), [error, setError] = useState<ApiError | null>(null), [tab, setTab] = useState<Tab>("occasions"), [busy, setBusy] = useState(""), say = useToast();
  const load = useCallback(async () => { try { set(await api.admin.overview()); setError(null); } catch (e) { setError(e instanceof ApiError ? e : new ApiError(messageOf(e))); } }, []);
  useEffect(() => { void load(); }, [load]);
  if (error?.code === "not_admin") return <Notice title="There’s no page here"><p>The address may have a typo.</p><Link to="/" className="tag mt-7">Go to the start</Link></Notice>;
  if (error && !data) return <Notice title="This didn’t load"><p>{error.message}</p><button className="tag mt-6" onClick={load}>Try again</button></Notice>;
  if (!data) return <div className="min-h-dvh" aria-busy="true" />;
  async function flip(event: EventId, on: boolean) {
    setBusy(event); set((d) => d && { ...d, occasions: d.occasions.map((o) => (o.event === event ? { ...o, enabled: on } : o)) });
    try { await api.admin.setOccasion(event, on); say(`${EVENTS[event].name} is ${on ? "on" : "off"}`); void refreshOccasions(); } catch (e) { say(messageOf(e), "error"); }
    await load(); setBusy("");
  }
  const byEvent = new Map(data.occasions.map((o) => [o.event, o]));
  const figures: [number, string, number][] = [[data.users, data.users === 1 ? "person" : "people", data.usersWeek], [data.spaces, data.spaces === 1 ? "space" : "spaces", data.spacesWeek], [data.gifts, data.gifts === 1 ? "gift" : "gifts", data.giftsWeek]];
  return (
    <Page wide nav={<Link to="/my/" className="quiet">My spaces</Link>}>
      <h1 className="text-[clamp(2.4rem,9vw,3.8rem)]">Manage the site</h1>
      <dl className="mt-6 flex flex-wrap gap-x-10 gap-y-4 min-[900px]:gap-x-16">{figures.map(([n, label, week]) => (
        <div key={label} className="flex flex-col-reverse"><dt className="text-mist">{label}{week > 0 && `, ${week} this week`}</dt><dd className="font-display text-[2.4rem] leading-tight tabular-nums">{n.toLocaleString("en")}</dd></div>))}</dl>
      <div role="tablist" className="no-bar -mx-5 mt-7 flex gap-1 overflow-x-auto border-b border-line/50 px-3">
        {([["occasions", "Occasions"], ["spaces", "Spaces"], ["people", "People"], ["limits", "Limits"], ["privacy", "Privacy page"], ["history", "History"]] as const).map(([id, l]) => <button key={id} role="tab" id={`at-${id}`} aria-selected={tab === id} aria-controls="apanel" onClick={() => setTab(id)} className={`relative min-h-13 shrink-0 px-2.5 font-semibold ${tab === id ? "text-candle after:absolute after:inset-x-2.5 after:bottom-0 after:h-[2px] after:bg-candle" : "text-mist hover:text-frost"}`}>{l}</button>)}
      </div>
      <div role="tabpanel" id="apanel" aria-labelledby={`at-${tab}`} className="mt-5 max-w-3xl">
        {tab === "occasions" && <>
          <p className="text-mist">Turning one off hides it from anyone making something new. Spaces already made keep working.</p>
          <div className="mt-2 divide-y divide-line/50">{EVENT_IDS.map((e) => { const o = byEvent.get(e); return o && <Toggle key={e} label={EVENTS[e].name} hint={`${o.spaces} made so far`} checked={o.enabled} disabled={busy !== ""} onChange={(on) => void flip(e, on)} />; })}</div>
        </>}
        {tab === "spaces" && <Spaces changed={load} />}
        {tab === "people" && <People changed={load} />}
        {tab === "limits" && <><p className="text-mist">Lowering a limit doesn’t shorten anything already written.</p>{data.limits.map((l) => <Limit key={l.key} limit={l} changed={load} />)}</>}
        {tab === "privacy" && <PrivacyEditor changed={load} />}
        {tab === "history" && (data.log.length ? <ul>{data.log.map((l) => <li key={l.id} className="flex flex-wrap justify-between gap-x-6 border-b border-line/50 py-3"><span className="min-w-0 break-words">{(ACTIONS[l.action] ?? ((t: string) => `${l.action}: ${t}`))(l.target)}</span><span className="text-mist">{formatDay(l.at)}</span></li>)}</ul> : <p className="text-mist">Nothing yet. What you change here is listed, so you can look back.</p>)}
      </div>
    </Page>
  );
}
