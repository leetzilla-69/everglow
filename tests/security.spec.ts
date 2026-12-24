import { expect, test } from "@playwright/test";
import { account, anon, inMinutes, leave, look, space, sql, unlock, wait } from "./helpers";

test.describe.configure({ mode: "parallel" });
test.beforeAll(() => { sql("truncate private.rate_limits"); });

test("a sealed message can't be read by anyone, by any route", async () => {
  const me = await account(), s = await space(me.c), secret = "PINEAPPLE-SUBMARINE";
  expect((await leave(s.slug, { p_message: secret })).error).toBeNull();
  const g = (await me.c.rpc("owner_space", { p_id: s.id })).data, gift = g.gifts[0];
  const open = await me.c.rpc("open_gift", { p_id: gift.id });
  expect(open.error?.hint).toBe("sealed");
  const stranger = await account(), visitor = anon();
  const seen: unknown[] = [g, open];
  for (const c of [me.c, stranger.c, visitor]) {
    for (const t of ["gift_secrets", "gifts", "spaces"]) seen.push(await c.from(t).select("*"));
    seen.push(await c.rpc("get_space", { p_slug: s.slug }), await c.rpc("opened_gifts", { p_space: s.id }), await c.rpc("open_gift", { p_id: gift.id }));
    seen.push(await c.from("gifts").select("*, gift_secrets(*)"));
  }
  expect(JSON.stringify(seen)).not.toContain(secret);
  expect(JSON.stringify(seen)).not.toContain("Ben");
  expect((await me.c.from("gift_secrets").select("*")).data).toEqual([]);
  expect((await visitor.from("gifts").select("*")).error).not.toBeNull();
});

test("the owner can't move a sealed date earlier, or write to tables directly", async () => {
  const me = await account(), s = await space(me.c);
  expect((await me.c.rpc("update_space", { p_id: s.id, p: { unlockLocal: inMinutes(300), timezone: "UTC" } })).error).toBeNull();
  await leave(s.slug);
  expect((await me.c.rpc("update_space", { p_id: s.id, p: { unlockLocal: inMinutes(5), timezone: "UTC" } })).error?.hint).toBe("date_sealed");
  // The same wall-clock time in an earlier zone is an earlier instant.
  expect((await me.c.rpc("update_space", { p_id: s.id, p: { unlockLocal: inMinutes(300), timezone: "Asia/Kuala_Lumpur" } })).error).not.toBeNull();
  expect((await me.c.rpc("update_space", { p_id: s.id, p: { unlockLocal: inMinutes(900), timezone: "UTC" } })).error).toBeNull();
  expect((await me.c.from("spaces").update({ unlock_at: "2020-01-01" }).eq("id", s.id)).error).not.toBeNull();
  const g = (await me.c.from("gifts").select("id")).data![0];
  expect((await me.c.from("gifts").update({ opened_at: "2020-01-01" }).eq("id", g.id)).error).not.toBeNull();
  expect(() => sql(`update public.gifts set opened_at = now() where id = '${g.id}'`)).toThrow(/still sealed/);
});

test("after the opening time only the owner can open, reply and favourite", async () => {
  const me = await account(), other = await account(), s = await space(me.c);
  const left = await leave(s.slug, { p_message: "Hello <script>alert(1)</script> வணக்கம் 🎄" }); unlock(s.id);
  const id = (await me.c.from("gifts").select("id")).data![0].id;
  expect((await other.c.rpc("open_gift", { p_id: id })).error?.hint).toBe("not_found");
  expect((await anon().rpc("open_gift", { p_id: id })).error).not.toBeNull();
  expect((await me.c.from("gift_secrets").select("*")).data).toEqual([]); // unlocked but not opened yet
  const o = await me.c.rpc("open_gift", { p_id: id });
  expect(o.data).toMatchObject({ from: "Ben", message: "Hello <script>alert(1)</script> வணக்கம் 🎄" });
  expect((await me.c.rpc("set_favourite", { p_id: id, p_on: true })).error).toBeNull();
  expect((await me.c.rpc("reply_to_gift", { p_id: id, p_text: "Thank you!" })).error).toBeNull();
  expect((await other.c.rpc("reply_to_gift", { p_id: id, p_text: "Hacked" })).error).not.toBeNull();
  expect((await me.c.rpc("opened_gifts", { p_space: s.id })).data).toHaveLength(1);
  expect((await other.c.rpc("opened_gifts", { p_space: s.id })).data).toEqual([]);
  const k = (await anon().rpc("get_keepsake", { p_token: left.data.keepsake })).data;
  expect(k).toMatchObject({ opened: true, reply: "Thank you!" });
  expect(JSON.stringify(k)).not.toContain("script");
});

test("duplicates, replays, bots and bad input are refused", async () => {
  const me = await account(), s = await space(me.c), v = crypto.randomUUID();
  const a = await leave(s.slug, { p_visitor: v, p_message: "Same words" }); expect(a.error).toBeNull();
  expect((await leave(s.slug, { p_visitor: v })).error?.hint).toBe("limit");
  expect((await anon().rpc("start_gift", { p_slug: s.slug, p_visitor: v })).error?.hint).toBe("limit");
  expect((await leave(s.slug, { p_message: " same   WORDS " })).error?.hint).toBe("duplicate");
  const again = { p_slug: s.slug, p_ticket: a.ticket, p_visitor: crypto.randomUUID(), p_message: "x", p_appearance: look, p_from: "B" };
  expect((await anon().rpc("leave_gift", again)).error?.hint).toBe("duplicate");
  expect((await anon().rpc("leave_gift", { ...again, p_ticket: "a.1.b" })).error?.hint).toBe("ticket");
  const quick = (await anon().rpc("start_gift", { p_slug: s.slug })).data;
  expect((await anon().rpc("leave_gift", { ...again, p_ticket: quick })).error?.hint).toBe("too_fast");
  await wait(2600);
  const t = { ...again, p_ticket: quick };
  expect((await anon().rpc("leave_gift", { ...t, p_website: "http://spam" })).error?.hint).toBe("spam");
  expect((await anon().rpc("leave_gift", { ...t, p_message: "y".repeat(100_001) })).error?.hint).toBe("message");
  expect((await anon().rpc("leave_gift", { ...t, p_appearance: { ...look, color: "red;}" } })).error?.hint).toBe("appearance");
  expect((await anon().rpc("leave_gift", { ...t, p_from: "  " })).error?.hint).toBe("from");
  const both = await Promise.all([anon().rpc("leave_gift", { ...t, p_message: "race 1" }), anon().rpc("leave_gift", { ...t, p_message: "race 2" })]);
  expect(both.filter((r) => !r.error)).toHaveLength(1);
});

test("anonymous means no name is stored; tags appear only when the owner allowed them first", async () => {
  const me = await account(), s = await space(me.c);
  await leave(s.slug, { p_from: "Farid" });
  await me.c.rpc("update_space", { p_id: s.id, p: { namesOnTags: true } });
  await leave(s.slug, { p_from: "Mei" }); await leave(s.slug, { p_from: "Hidden", p_anonymous: true });
  const tags = (await anon().rpc("get_space", { p_slug: s.slug })).data.gifts.map((g: { tag: string | null }) => g.tag);
  expect(tags).toEqual([null, "Mei", null]);
  expect(sql(`select count(*) from public.gift_secrets where sender = 'Hidden'`)).toBe("0");
});

test("passcodes and closed spaces keep visitors out, and guessing is limited", async () => {
  const me = await account(), s = await space(me.c), v = anon();
  await me.c.rpc("update_space", { p_id: s.id, p: { visibility: "passcode", passcode: "mistletoe" } });
  expect((await v.rpc("get_space", { p_slug: s.slug })).data).toEqual({ state: "passcode" });
  expect((await v.rpc("start_gift", { p_slug: s.slug })).error?.hint).toBe("private");
  expect((await v.rpc("enter_passcode", { p_slug: s.slug, p_passcode: "nope" })).data).toEqual({ ok: false });
  const ok = (await v.rpc("enter_passcode", { p_slug: s.slug, p_passcode: "mistletoe" })).data;
  expect((await v.rpc("get_space", { p_slug: s.slug, p_access: ok.access })).data.state).toBe("ok");
  expect((await leave(s.slug, { p_access: ok.access })).error).toBeNull();
  await me.c.rpc("update_space", { p_id: s.id, p: { passcode: "changed-it" } });
  expect((await v.rpc("get_space", { p_slug: s.slug, p_access: ok.access })).data.state).toBe("passcode");
  let last; for (let i = 0; i < 9; i++) last = await v.rpc("enter_passcode", { p_slug: s.slug, p_passcode: "x" });
  expect(last!.error?.hint).toBe("rate_limited");
  await me.c.rpc("update_space", { p_id: s.id, p: { visibility: "closed" } });
  expect((await v.rpc("get_space", { p_slug: s.slug })).data).toEqual({ state: "closed" });
});

test("a space made for someone else opens only for them", async () => {
  const maker = await account(), them = await account(), s = await space(maker.c, { forOther: true });
  await leave(s.slug); unlock(s.id);
  const id = (await maker.c.from("gifts").select("id")).data![0].id;
  expect((await maker.c.rpc("open_gift", { p_id: id })).error?.hint).toBe("unclaimed");
  const link = (await maker.c.rpc("make_claim_link", { p_id: s.id })).data;
  expect((await maker.c.rpc("claim_space", { p_token: link })).error?.hint).toBe("own_space");
  expect((await them.c.rpc("claim_space", { p_token: link })).data).toBe(s.id);
  expect((await them.c.rpc("claim_space", { p_token: link })).error?.hint).toBe("not_found");
  expect((await them.c.rpc("open_gift", { p_id: id })).data.from).toBe("Ben");
  expect((await maker.c.rpc("owner_space", { p_id: s.id })).data).toBeNull();
});

test("pictures stay private until opened, and only to reserved paths", async () => {
  const me = await account(), other = await account(), s = await space(me.c), v = anon(), png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const box = (c: typeof v) => c.storage.from("gift-images");
  expect((await box(v).upload(`${s.id}/mine.png`, png, { contentType: "image/png" })).error).not.toBeNull();
  const ticket = (await v.rpc("start_gift", { p_slug: s.slug })).data; await wait(2600);
  const path = (await v.rpc("start_upload", { p_slug: s.slug, p_ticket: ticket })).data;
  const send = { p_slug: s.slug, p_ticket: ticket, p_visitor: crypto.randomUUID(), p_message: "With a picture", p_appearance: look, p_from: "Ben", p_image_path: path };
  expect((await v.rpc("leave_gift", send)).error?.hint).toBe("image");
  expect((await box(v).upload(path, "<html>", { contentType: "text/html" })).error).not.toBeNull();
  expect((await box(v).upload(path, png, { contentType: "image/png" })).error).toBeNull();
  expect((await v.rpc("leave_gift", send)).error).toBeNull();
  for (const c of [me.c, other.c, v]) { expect((await box(c).download(path)).error).not.toBeNull(); expect((await box(c).createSignedUrl(path, 60)).error).not.toBeNull(); }
  expect((await box(me.c).list(s.id)).data).toEqual([]);
  unlock(s.id);
  const id = (await me.c.from("gifts").select("id")).data![0].id;
  expect((await box(me.c).download(path)).error).not.toBeNull();
  await me.c.rpc("open_gift", { p_id: id });
  expect((await box(me.c).download(path)).data!.size).toBe(png.length);
  expect((await box(other.c).download(path)).error).not.toBeNull();
  expect((await box(other.c).remove([path])).data ?? []).toEqual([]);
  expect((await box(me.c).remove([path])).data).toHaveLength(1);
});

test("a picture can be deleted with its gift while still sealed", async () => {
  const me = await account(), s = await space(me.c), v = anon(), png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const ticket = (await v.rpc("start_gift", { p_slug: s.slug })).data; await wait(2600);
  const path = (await v.rpc("start_upload", { p_slug: s.slug, p_ticket: ticket })).data;
  await v.storage.from("gift-images").upload(path, png, { contentType: "image/png" });
  await v.rpc("leave_gift", { p_slug: s.slug, p_ticket: ticket, p_visitor: crypto.randomUUID(), p_message: "Bye", p_appearance: look, p_from: "Ben", p_image_path: path });
  expect((await me.c.storage.from("gift-images").remove([path])).data).toHaveLength(1);
  expect((await me.c.from("gifts").delete().eq("space_id", s.id)).error).toBeNull();
  expect(sql(`select count(*) from storage.objects where name = '${path}'`)).toBe("0");
  expect(sql(`select count(*) from public.gift_secrets where message = 'Bye'`)).toBe("0");
});

test("deleting an account removes everything it owned", async () => {
  const me = await account(), s = await space(me.c); await leave(s.slug);
  expect((await me.c.rpc("delete_account")).error).toBeNull();
  expect((await anon().rpc("get_space", { p_slug: s.slug })).data).toEqual({ state: "missing" });
  expect(sql(`select count(*) from auth.users where id = '${me.id}'`)).toBe("0");
});

test("opening times follow the chosen time zone", async () => {
  const me = await account(), s = await space(me.c, { unlockLocal: "2027-07-01T00:00", timezone: "Asia/Kuala_Lumpur" });
  expect(new Date((await me.c.rpc("owner_space", { p_id: s.id })).data.unlockAt).toISOString()).toBe("2027-06-30T16:00:00.000Z");
  await expect(space(me.c, { timezone: "Mars/Base" })).rejects.toBeTruthy();
  await expect(space(me.c, { unlockLocal: "2020-01-01T00:00" })).rejects.toBeTruthy();
});

test("'any time' opens at once, only for the owner, and can't be used to break an existing seal", async () => {
  const me = await account(), other = await account(), s = await space(me.c, { openAnytime: true });
  expect((await anon().rpc("get_space", { p_slug: s.slug })).data).toMatchObject({ anytime: true, unlocked: true, accepting: true });
  expect((await leave(s.slug, { p_message: "Right now" })).error).toBeNull();
  const id = (await me.c.from("gifts").select("id")).data![0].id;
  expect((await other.c.rpc("open_gift", { p_id: id })).error?.hint).toBe("not_found");
  expect((await me.c.rpc("open_gift", { p_id: id })).data.message).toBe("Right now");
  const sealed = await space(me.c);
  expect((await me.c.rpc("update_space", { p_id: sealed.id, p: { openAnytime: true } })).error).toBeNull();
  expect((await me.c.rpc("update_space", { p_id: sealed.id, p: { openAnytime: false, unlockLocal: inMinutes(600), timezone: "UTC" } })).error).toBeNull();
  expect((await me.c.rpc("owner_space", { p_id: sealed.id })).data).toMatchObject({ anytime: false, unlocked: false });
  await leave(sealed.slug, { p_visitor: crypto.randomUUID() });
  expect((await me.c.rpc("update_space", { p_id: sealed.id, p: { openAnytime: true } })).error?.hint).toBe("date_sealed");
});
