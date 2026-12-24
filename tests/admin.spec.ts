import { expect, test, type Page } from "@playwright/test";
import { account, anon, leave, space, sql, wait } from "./helpers";

const promote = (id: string) => sql(`insert into private.admins(user_id) values ('${id}')`);
const allOn = () => sql("update private.occasions set enabled = true");
test.describe.configure({ mode: "serial" });
test.beforeAll(() => { sql("truncate private.rate_limits"); allOn(); });
test.afterAll(allOn);

test("ordinary people and visitors can't use, see or grant admin powers", async () => {
  const me = await account(), victim = await account(), s = await space(victim.c);
  const calls: [string, object][] = [["admin_overview", {}], ["admin_spaces", {}], ["admin_users", {}], ["admin_set_occasion", { p_event: "christmas", p_on: false }], ["admin_space_pictures", { p_id: s.id }], ["admin_set_limit", { p_key: "message", p_value: 500 }], ["admin_set_privacy", { p_sections: [{ title: "x", text: "y" }] }], ["admin_remove_space", { p_id: s.id }], ["admin_set_blocked", { p_user: victim.id, p_on: true }]];
  for (const [f, a] of calls) { expect((await me.c.rpc(f, a)).error?.hint, f).toBe("not_admin"); expect((await anon().rpc(f, a)).error, f).not.toBeNull(); }
  expect((await me.c.rpc("am_i_admin")).data).toBe(false);
  for (const t of ["admins", "occasions", "admin_log"]) { expect((await me.c.from(t).select("*")).error).not.toBeNull(); expect((await me.c.schema("private").from(t).insert({ user_id: me.id })).error).not.toBeNull(); }
  // Claiming to be an admin in your own profile does nothing.
  await me.c.auth.updateUser({ data: { role: "admin", is_admin: true } }); expect((await me.c.rpc("am_i_admin")).data).toBe(false);
  expect((await anon().rpc("get_space", { p_slug: s.slug })).data.state).toBe("ok");
});

test("an admin can't read messages, names or pictures", async () => {
  const boss = await account(), owner = await account(), s = await space(owner.c, { openAnytime: true }), v = anon(); promote(boss.id);
  const ticket = (await v.rpc("start_gift", { p_slug: s.slug })).data; await wait(2600);
  const path = (await v.rpc("start_upload", { p_slug: s.slug, p_ticket: ticket })).data, png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  await v.storage.from("gift-images").upload(path, png, { contentType: "image/png" });
  await v.rpc("leave_gift", { p_slug: s.slug, p_ticket: ticket, p_visitor: crypto.randomUUID(), p_message: "KEEP-THIS-PRIVATE", p_from: "Farah", p_image_path: path, p_appearance: { shape: "cube", wrap: "matte", color: "#112233", ribbon: "simple", ribbonColor: "#445566" } });
  const id = (await owner.c.from("gifts").select("id")).data![0].id; await owner.c.rpc("open_gift", { p_id: id });
  const seen = [await boss.c.rpc("admin_overview"), await boss.c.rpc("admin_spaces"), await boss.c.rpc("admin_users"), await boss.c.from("gift_secrets").select("*"), await boss.c.from("gifts").select("*"), await boss.c.rpc("opened_gifts", { p_space: s.id }), await boss.c.rpc("open_gift", { p_id: id }), await boss.c.rpc("owner_space", { p_id: s.id })];
  expect(JSON.stringify(seen)).not.toMatch(/KEEP-THIS|Farah/);
  const box = boss.c.storage.from("gift-images"); expect((await box.download(path)).error).not.toBeNull(); expect((await box.createSignedUrl(path, 60)).error).not.toBeNull(); expect((await box.list(s.id)).data).toEqual([]);
  // Removing the space takes its pictures along.
  expect((await boss.c.rpc("admin_space_pictures", { p_id: s.id })).data).toEqual([path]); expect((await box.remove([path])).data).toHaveLength(1);
  expect((await boss.c.rpc("admin_remove_space", { p_id: s.id })).error).toBeNull();
  expect((await v.rpc("get_space", { p_slug: s.slug })).data).toEqual({ state: "missing" }); expect(sql(`select count(*) from public.gift_secrets where message = 'KEEP-THIS-PRIVATE'`)).toBe("0");
});

test("blocking stops a live session, sign-in and visitors, and can be undone", async () => {
  const boss = await account(), bad = await account(), s = await space(bad.c); promote(boss.id);
  expect((await boss.c.rpc("admin_set_blocked", { p_user: bad.id, p_on: true })).error).toBeNull();
  await expect(space(bad.c)).rejects.toMatchObject({ hint: "blocked" });
  expect((await anon().auth.signInWithPassword({ email: bad.email, password: bad.password })).error?.code).toBe("user_banned");
  expect((await anon().rpc("get_space", { p_slug: s.slug })).data).toEqual({ state: "closed" }); expect((await leave(s.slug)).error).not.toBeNull();
  expect((await boss.c.rpc("admin_set_blocked", { p_user: boss.id, p_on: true })).error?.hint).toBe("is_admin");
  await boss.c.rpc("admin_set_blocked", { p_user: bad.id, p_on: false });
  expect((await anon().auth.signInWithPassword({ email: bad.email, password: bad.password })).error).toBeNull(); expect((await anon().rpc("get_space", { p_slug: s.slug })).data.state).toBe("ok");
});

test("an occasion that's off can't be made, old ones keep working, and one always stays on", async () => {
  const boss = await account(), me = await account(), s = await space(me.c, { event: "valentine" }); promote(boss.id);
  await boss.c.rpc("admin_set_occasion", { p_event: "valentine", p_on: false });
  expect((await anon().rpc("get_occasions")).data).not.toContain("valentine");
  await expect(space(me.c, { event: "valentine" })).rejects.toMatchObject({ hint: "occasion" });
  expect((await leave(s.slug)).error).toBeNull();
  const rest = (await anon().rpc("get_occasions")).data as string[];
  const results = await Promise.all(rest.map((e) => boss.c.rpc("admin_set_occasion", { p_event: e, p_on: false })));
  expect(results.filter((r) => r.error?.hint === "last")).toHaveLength(1); expect((await anon().rpc("get_occasions")).data).toHaveLength(1); allOn();
});

test("text limits can be changed within safe bounds, and the database enforces them", async () => {
  const boss = await account(), me = await account(); promote(boss.id);
  expect((await anon().rpc("get_limits")).data).toEqual({ greeting: 5000, message: 100000 });
  for (const v of [999_999_999, 100_001, 99, 0, -5, null]) expect((await boss.c.rpc("admin_set_limit", { p_key: "message", p_value: v })).error?.hint, String(v)).toBe("range");
  const long = await space(me.c, { greeting: "g".repeat(4800) }), text = "Long message. ".repeat(7000).trim();
  expect((await anon().rpc("get_space", { p_slug: long.slug })).data.greeting).toHaveLength(4800); expect((await leave(long.slug, { p_message: text })).error).toBeNull();
  await boss.c.rpc("admin_set_limit", { p_key: "message", p_value: 300 }); await boss.c.rpc("admin_set_limit", { p_key: "greeting", p_value: 100 });
  expect((await leave(long.slug, { p_message: "z".repeat(301) })).error?.message).toBe("That message is over 300 characters."); expect((await leave(long.slug, { p_message: "z".repeat(300) })).error).toBeNull();
  const short = await space(me.c, { greeting: "g".repeat(4800) }); expect((await anon().rpc("get_space", { p_slug: short.slug })).data.greeting).toHaveLength(100);
  // Saving decorations must not cut a greeting written under the old limit.
  await me.c.rpc("update_space", { p_id: long.id, p: { greeting: "g".repeat(4800) } }); expect((await anon().rpc("get_space", { p_slug: long.slug })).data.greeting).toHaveLength(4800);
  await boss.c.rpc("admin_set_limit", { p_key: "message", p_value: 100000 }); await boss.c.rpc("admin_set_limit", { p_key: "greeting", p_value: 5000 });
});

test("the admin page works on a phone, and hides itself from everyone else", async ({ browser }) => {
  const phone = { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true }, errors: string[] = [], name = `Zul${Date.now() % 1e6}`;
  const boss = await account(), other = await account(), s = await space(other.c, { recipientName: name }); promote(boss.id);
  const shot = async (p: Page, n: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }); };
  const open = async (who: typeof boss, to: string) => {
    const p = await (await browser.newContext(phone)).newPage(); p.on("pageerror", (e) => errors.push(e.message));
    await p.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, k: string, ...a: unknown[]) { return k.startsWith("webgl") ? null : (g as (...x: unknown[]) => unknown).call(this, k, ...a); } as typeof g; });
    await p.goto(`login/?next=${to}`); await p.getByLabel("Email").fill(who.email); await p.getByLabel("Password").fill(who.password); await p.getByRole("button", { name: "Sign in" }).click(); return p;
  };
  const p = await open(boss, "/account/"); await p.getByRole("link", { name: "Manage the site" }).click(); await expect(p.getByRole("heading", { name: "Manage the site" })).toBeVisible(); await shot(p, "20-admin");
  await p.getByRole("switch", { name: /Love letters/ }).click({ force: true }); await expect(p.getByText("Love letters is off")).toBeVisible();
  const v = await (await browser.newContext(phone)).newPage(); await v.goto("./"); await expect(v.getByRole("radio", { name: "Love letters" })).toHaveCount(0); await v.goto("create/?event=valentine"); await expect(v.getByRole("radio", { name: "Love letters" })).toHaveCount(0); await expect(v.getByRole("radio", { name: "Christmas tree" })).toBeChecked();
  await p.getByRole("tab", { name: "Spaces" }).click(); await p.getByLabel(/Search by name/).fill(name); await expect(p.getByText(`${name}’s tree`)).toBeVisible(); await shot(p, "21-admin-spaces");
  await expect(p.getByRole("tabpanel").getByRole("listitem")).toHaveCount(1); await p.getByRole("button", { name: "Remove", exact: true }).click(); await p.getByRole("button", { name: "Remove for good" }).click(); await expect(p.getByText("Nothing matches.")).toBeVisible();
  expect((await anon().rpc("get_space", { p_slug: s.slug })).data).toEqual({ state: "missing" });
  await p.getByRole("tab", { name: "People" }).click(); await p.getByLabel(/Search by email/).fill(other.email); await expect(p.getByRole("tabpanel").getByRole("listitem")).toHaveCount(1); await p.getByRole("button", { name: "Block", exact: true }).click(); await p.getByRole("button", { name: "Block this account" }).click(); await expect(p.getByText("Blocked", { exact: true })).toBeVisible(); await shot(p, "22-admin-people");
  await p.getByRole("button", { name: "Unblock" }).click(); await expect(p.getByText("Blocked", { exact: true })).toHaveCount(0);
  await p.getByRole("tab", { name: "Limits" }).click(); const box = p.getByLabel(/Gift message/); await box.fill("999999999"); await p.getByRole("button", { name: "Save" }).nth(1).click(); await expect(p.getByText("Choose a number from 100 to 100,000.")).toBeVisible();
  await box.fill("50000"); await p.getByRole("button", { name: "Save" }).nth(1).click(); await expect(p.getByText("Limit saved")).toBeVisible(); await expect(p.getByText(/From 100 to 100,000\./)).toBeVisible(); await shot(p, "23-admin-limits"); await boss.c.rpc("admin_set_limit", { p_key: "message", p_value: 100000 });
  const long = await space(other.c, { greeting: "Welcome to my tree, please read this. ".repeat(60) }); await v.goto(`t/christmas/?s=${long.slug}`); await v.getByRole("button", { name: "Read it all" }).click(); await v.waitForTimeout(500); await expect(v.getByRole("button", { name: "Leave a gift" })).toBeInViewport(); await shot(v, "24-long-greeting");
  await p.getByRole("tab", { name: "Privacy page" }).click(); await p.getByRole("button", { name: "Add a section" }).click(); await p.getByLabel(/^Section \d+ title/).last().fill("Contact"); await p.getByLabel("Text", { exact: true }).last().fill("Write to <b>me</b> any time."); await p.getByRole("button", { name: "Save the page" }).click(); await expect(p.getByText("Privacy page saved")).toBeVisible(); await shot(p, "27-privacy");
  await v.goto("privacy/"); await expect(v.getByText("Write to <b>me</b> any time.")).toBeVisible(); await expect(v.getByText(/Last changed on/)).toBeVisible();
  expect((await boss.c.rpc("admin_set_privacy", { p_sections: [] })).error?.hint).toBe("sections"); expect((await boss.c.rpc("admin_set_privacy", { p_sections: [{ title: "", text: "x" }] })).error?.hint).toBe("sections");
  await p.getByRole("button", { name: "Use the original text" }).click(); await p.getByRole("button", { name: "Put it back" }).click(); await expect(p.getByText("Original text is back")).toBeVisible(); await v.reload(); await expect(v.getByText("No tracking")).toBeVisible(); await expect(v.getByText("Contact")).toHaveCount(0);
  await p.getByRole("tab", { name: "History" }).click(); await expect(p.getByText("Turned off Love letters").first()).toBeVisible(); await expect(p.getByText(new RegExp(`Removed ${name}`))).toBeVisible();
  const o = await open(other, "/admin/"); await expect(o.getByText("There’s no page here")).toBeVisible(); await o.goto("account/"); await expect(o.getByRole("heading", { name: "Account" })).toBeVisible(); await wait(800); await expect(o.getByRole("link", { name: "Manage the site" })).toHaveCount(0);
  expect(errors).toEqual([]);
});
