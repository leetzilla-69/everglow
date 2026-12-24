import { useEffect, useState } from "react";
import { Field } from "@/components/ui/controls";
import { useToast } from "@/components/ui/Toast";
import { api, messageOf } from "@/lib/api";
import { DEFAULT_PRIVACY } from "@/lib/privacy";
import type { PageSection } from "@/lib/types";

type Row = PageSection & { key: number };
let next = 1;
const rows = (s: PageSection[]): Row[] => s.map((x) => ({ ...x, key: next++ }));
const plain = (r: Row[]) => r.map(({ title, text }) => ({ title: title.trim(), text: text.trim() }));

export function PrivacyEditor({ changed }: { changed: () => Promise<void> }) {
  const [list, set] = useState<Row[] | null>(null), [saved, setSaved] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(""), [ask, setAsk] = useState(false), say = useToast();
  useEffect(() => { api.privacy().then((p) => { const r = rows(p?.sections ?? DEFAULT_PRIVACY); set(r); setSaved(JSON.stringify(plain(r))); }, (e) => setError(messageOf(e))); }, []);
  if (!list) return error ? <p>{error}</p> : <div className="min-h-40" aria-busy="true" />;
  const dirty = JSON.stringify(plain(list)) !== saved;
  const edit = (key: number, p: Partial<PageSection>) => { set(list.map((r) => (r.key === key ? { ...r, ...p } : r))); setError(""); };
  const move = (i: number, d: number) => { const n = [...list]; [n[i], n[i + d]] = [n[i + d], n[i]]; set(n); };
  const save = async (sections: PageSection[] | null) => {
    setBusy(true); setError("");
    try { await api.admin.setPrivacy(sections); const r = sections ? list : rows(DEFAULT_PRIVACY); set(r); setSaved(JSON.stringify(plain(r))); setAsk(false); say(sections ? "Privacy page saved" : "Original text is back"); await changed(); } catch (e) { setError(messageOf(e)); }
    setBusy(false);
  };
  return <div>
    <p className="text-mist">Everything here is yours to change. Keep it true to how the site works, because people rely on it.</p>
    <form onSubmit={(e) => { e.preventDefault(); void save(plain(list)); }}>
      <ol>{list.map((r, i) => (
        <li key={r.key} className="border-b border-line/50 py-4">
          <Field label={`Section ${i + 1} title`}>{(id) => <input id={id} className="field font-display text-xl" value={r.title} maxLength={80} required onChange={(e) => edit(r.key, { title: e.target.value })} />}</Field>
          <Field label="Text" hint={`${(3000 - r.text.length).toLocaleString("en")} characters left`}>{(id, by) => <textarea id={id} aria-describedby={by} className="field resize-y" rows={4} value={r.text} maxLength={3000} required onChange={(e) => edit(r.key, { text: e.target.value })} />}</Field>
          <div className="flex flex-wrap gap-x-6"><button type="button" className="quiet" disabled={!i} onClick={() => move(i, -1)}>Move up</button><button type="button" className="quiet" disabled={i === list.length - 1} onClick={() => move(i, 1)}>Move down</button><button type="button" className="quiet text-alarm" disabled={list.length === 1} onClick={() => set(list.filter((x) => x.key !== r.key))}>Delete section</button></div>
        </li>))}</ol>
      <p role="alert" className="min-h-6 pt-2 text-alarm">{error}</p>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 pb-3">
        <button className="tag" disabled={busy || !dirty}>{busy ? "Saving…" : "Save the page"}</button>
        <button type="button" className="outline-btn" disabled={list.length >= 20} onClick={() => set([...list, { title: "", text: "", key: next++ }])}>Add a section</button>
        <a className="quiet" href={`${import.meta.env.BASE_URL}privacy/`} target="_blank" rel="noopener">View the page</a>
      </div>
    </form>
    {ask ? <div className="pt-2"><p>Replace your text with the original?</p><div className="flex gap-6"><button className="quiet text-alarm" disabled={busy} onClick={() => save(null)}>Put it back</button><button className="quiet" onClick={() => setAsk(false)}>Cancel</button></div></div> : <button className="quiet text-mist" onClick={() => setAsk(true)}>Use the original text</button>}
  </div>;
}
