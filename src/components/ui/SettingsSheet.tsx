import { useState } from "react";
import { useNavigate } from "react-router";
import { api, messageOf } from "@/lib/api";
import { EVENTS, spaceTitle } from "@/lib/events";
import { utcToZoned } from "@/lib/time";
import type { OwnerSpace } from "@/lib/types";
import { Choices, Field, Group, Toggle } from "./controls";
import { DateFields, OpeningFields } from "./DateFields";
import { Sheet } from "./Sheet";
import { useToast } from "./Toast";

export function SettingsSheet({ open, onClose, space, onSaved }: { open: boolean; onClose: () => void; space: OwnerSpace; onSaved: () => Promise<unknown> }) {
  const say = useToast(), go = useNavigate(), ev = EVENTS[space.event];
  const [local, setLocal] = useState(utcToZoned(space.unlockAt, space.timezone)), [zone, setZone] = useState(space.timezone), [anytime, setAnytime] = useState(space.anytime);
  const [code, setCode] = useState(""), [asking, setAsking] = useState(false), [vis, setVis] = useState(space.visibility), [sure, setSure] = useState(false), [busy, setBusy] = useState(false);
  const save = async (p: Record<string, unknown>, done: string) => { setBusy(true); try { await api.updateSpace(space.id, p); await onSaved(); say(done); } catch (e) { say(messageOf(e), "error"); setVis(space.visibility); } setBusy(false); };
  const changed = local !== utcToZoned(space.unlockAt, space.timezone) || zone !== space.timezone || anytime !== space.anytime;
  return (
    <Sheet open={open} onClose={onClose} title="Settings" tall>
      <Group label="Who can visit?">
        <Choices name="visibility" value={vis} options={[["link", "Anyone with the link"], ["passcode", "Link and passcode"], ["closed", "Only me"]] as const}
          onChange={(v) => { setVis(v); if (v === "passcode" && !space.hasPasscode) setAsking(true); else { setAsking(false); void save({ visibility: v }, "Saved"); } }} />
        {vis === "passcode" && (asking || !space.hasPasscode ? (
          <form className="mt-2" onSubmit={async (e) => { e.preventDefault(); await save({ visibility: "passcode", passcode: code }, "Passcode set"); setAsking(false); setCode(""); }}>
            <Field label="Passcode" hint="4 characters or more. Tell your visitors separately.">{(id, by) => <input id={id} aria-describedby={by} className="field" minLength={4} maxLength={40} required autoComplete="off" autoCapitalize="none" value={code} onChange={(e) => setCode(e.target.value)} />}</Field>
            <button className="outline-btn" disabled={busy}>Set passcode</button>
          </form>) : <button className="quiet mt-1" onClick={() => setAsking(true)}>Change the passcode</button>)}
      </Group>
      {!(space.unlocked && space.dateSealed) && <form className="border-t border-line/50" onSubmit={(e) => { e.preventDefault(); void save(anytime ? { openAnytime: true } : { ...(space.anytime ? { openAnytime: false } : {}), unlockLocal: local, timezone: zone }, "Opening time saved"); }}>
        {space.dateSealed ? <DateFields local={local} zone={zone} onLocal={setLocal} onZone={setZone} />
          : <OpeningFields anytime={anytime} onAnytime={setAnytime} name={space.forOther ? space.recipientName : "You"} local={local} zone={zone} onLocal={setLocal} onZone={setZone} />}
        {space.dateSealed && <p className="pb-2 text-[0.9rem] text-mist">Someone has left a {ev.gift}, so this can move later but not earlier.</p>}
        {changed && <button className="outline-btn mb-4" disabled={busy}>Save opening time</button>}
      </form>}
      <div className="border-t border-line/50">
        <Toggle label={`Taking new ${ev.gifts}`} checked={space.accepting} disabled={busy} onChange={(accepting) => save({ accepting }, accepting ? "Visitors can leave gifts" : "Closed to new gifts")} />
        {!space.anytime && <Toggle label="Welcome latecomers" hint="Keep accepting after the opening time." checked={space.acceptLate} disabled={busy} onChange={(acceptLate) => save({ acceptLate }, "Saved")} />}
        <Toggle label="Names on tags" hint={`Visitors can see who left each new ${ev.gift}. Ones already left keep their secret.`} checked={space.namesOnTags} disabled={busy} onChange={(namesOnTags) => save({ namesOnTags }, "Saved")} />
      </div>
      <Group label={`${ev.gifts[0].toUpperCase()}${ev.gifts.slice(1)} per visitor`}><Choices name="limit" value={String(space.giftsPerVisitor)} options={[["1", "One"], ["3", "Three"], ["20", "As many as they like"]] as const} onChange={(v) => save({ giftsPerVisitor: Number(v) }, "Saved")} /></Group>
      <div className="mt-3 border-t border-line/50 pt-4">
        {sure ? <div><p className="font-semibold">Delete “{spaceTitle(space.event, space.recipientName)}”?</p><p className="mt-1 text-mist">Every {ev.gift} and message in it goes too. This can’t be undone.</p>
          <div className="mt-3 flex gap-5"><button className="outline-btn border-garnet text-alarm" disabled={busy} onClick={async () => { setBusy(true); try { await api.deleteSpace(space); go("/my/"); say("Space deleted"); } catch (e) { say(messageOf(e), "error"); setBusy(false); } }}>{busy ? "Deleting…" : "Delete for good"}</button><button className="quiet" onClick={() => setSure(false)}>Keep it</button></div></div>
          : <button className="quiet text-alarm" onClick={() => setSure(true)}>Delete this space</button>}
      </div>
    </Sheet>
  );
}
