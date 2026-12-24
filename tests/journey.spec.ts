import { expect, test, type Page } from "@playwright/test";
import { sql, unlock } from "./helpers";

const SHOTS = process.env.SHOTS;
const shot = async (p: Page, name: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png`, timeout: 90_000 }); };
const phone = { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 };
const watch = (p: Page, errors: string[]) => {
  p.on("pageerror", (e) => errors.push(`page: ${e.message}`));
  p.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()} ${m.location().url}`); });
};
// Software rendering is slow: draw the scene small, and let animations catch up with the clock.
const fast = (p: Page) => p.addInitScript(() => { (globalThis as { __everglowStep?: number }).__everglowStep = 1.5; Object.defineProperty(window, "devicePixelRatio", { value: 0.4 }); });

test("the whole journey on a phone: make, share, leave gifts, wait, open, keep", async ({ browser }) => {
  sql("truncate private.rate_limits");
  const errors: string[] = [], email = `j${Date.now()}@example.com`;
  const ownerCtx = await browser.newContext(phone), owner = await ownerCtx.newPage(); watch(owner, errors); await fast(owner);
  await owner.goto("./"); await expect(owner.getByRole("heading", { level: 1 })).toBeVisible();
  await owner.getByRole("radio", { name: "Christmas tree" }).waitFor(); await owner.waitForTimeout(6000); await shot(owner, "01-landing");
  await owner.getByRole("link", { name: "Make a tree" }).click();

  await owner.getByLabel("Your name").fill("Aina"); await owner.waitForTimeout(3000); await shot(owner, "02-studio");
  await owner.getByRole("tab", { name: "Tree" }).click();
  await owner.getByRole("radio", { name: "Spiral" }).check(); await owner.getByRole("group", { name: "Shape" }).getByLabel("Fir").check();
  await expect(owner.getByRole("button", { name: "Undo" })).toBeEnabled();
  await owner.getByRole("button", { name: "Undo" }).click(); await expect(owner.getByRole("radio", { name: "Spiral" })).toBeChecked();
  await owner.getByRole("button", { name: "Redo" }).click(); await expect(owner.getByRole("group", { name: "Shape" }).getByLabel("Fir")).toBeChecked();
  await owner.getByRole("button", { name: "Surprise me" }).click(); await owner.getByRole("button", { name: "Reset the decorations" }).click();
  await owner.getByRole("button", { name: "Save and get the link" }).click();
  const auth = owner.getByRole("dialog", { name: "Keep it safe" });
  await auth.getByLabel("Your name").fill("Aina"); await auth.getByLabel("Email").fill(email); await auth.getByLabel("Password").fill("correct-horse-9"); await shot(owner, "03-account");
  await auth.getByRole("button", { name: "Create account" }).click();
  const invite = owner.getByRole("dialog", { name: "Invite people" }); await invite.waitFor({ timeout: 30_000 });
  const link = await invite.getByLabel("Invitation link").inputValue(); expect(link).toMatch(/\/everglow\/t\/christmas\/\?s=[a-z0-9]{12}$/);
  await expect(invite.getByRole("link", { name: "Send on WhatsApp" })).toHaveAttribute("href", /wa\.me\/\?text=/);
  await expect(invite.getByAltText("Your invitation card")).toBeVisible({ timeout: 90_000 }); await owner.waitForTimeout(1500); await shot(owner, "04-share");
  const card = owner.waitForEvent("download"); await invite.getByRole("button", { name: "Save tall card" }).click();
  const file = await card; if (SHOTS) await file.saveAs(`${SHOTS}/card.png`);
  await invite.getByRole("button", { name: "Close" }).click();

  // Two visitors, one with a photo.
  for (const [i, who] of ["Ben", ""].entries()) {
    const ctx = await browser.newContext(phone), v = await ctx.newPage(); watch(v, errors); await fast(v);
    await v.goto(link); await expect(v.getByRole("heading", { name: "Aina’s tree" })).toBeVisible(); await v.waitForTimeout(3500); if (!i) await shot(v, "05-visit");
    await v.getByRole("button", { name: "Leave a gift" }).click();
    await v.getByRole("button", { name: i ? "Old velvet" : "Midnight foil" }).click(); if (i) await v.getByRole("radio", { name: "Heart" }).check();
    await v.waitForTimeout(3500); if (!i) await shot(v, "06-wrap");
    await v.getByRole("button", { name: "Write the message" }).click();
    await v.getByRole("button", { name: "Seal and leave it" }).click(); await expect(v.getByText("Write a message first.")).toBeVisible();
    await v.getByLabel("Your message").fill(i ? "You were kind to me when it counted. 🎄" : "Aina,\n\nRemember the night the power went out and we ate all the ice cream before it melted? I think about that whenever things go wrong.\n\nHappy Christmas. Selamat Hari Natal!");
    if (who) { await v.getByLabel("From", { exact: true }).fill(who); await v.getByLabel("Choose a photo").setInputFiles("public/og/christmas.jpg"); await expect(v.getByAltText("Your photo")).toBeVisible(); }
    else await v.getByRole("switch", { name: /Send anonymously/ }).check({ force: true });
    if (!i) { await v.waitForTimeout(800); await shot(v, "07-write"); }
    await v.getByRole("button", { name: "Seal and leave it" }).click();
    await expect(v.getByRole("heading", { name: "It’s under the tree." })).toBeVisible({ timeout: 60_000 }); await v.waitForTimeout(2500); if (!i) await shot(v, "08-left");
    const keep = await v.getByRole("link", { name: "See it" }).getAttribute("href"); if (!i) test.info().annotations.push({ type: "keep", description: keep! });
    if (!i) { await v.getByRole("button", { name: "Done" }).click(); await v.getByRole("button", { name: "Leave a gift" }).click(); await v.getByRole("button", { name: "Write the message" }).click(); await v.getByLabel("Your message").fill("Another"); await v.getByLabel("From", { exact: true }).fill("Ben"); await v.waitForTimeout(2600); await v.getByRole("button", { name: "Seal and leave it" }).click(); await expect(v.getByText("You’ve already left a gift here.")).toBeVisible(); }
    await ctx.close();
  }

  // Sealed: the owner sees gifts but no words.
  await owner.reload(); await expect(owner.getByText("2 gifts under the tree")).toBeVisible(); await owner.waitForTimeout(3000);
  await owner.getByRole("button", { name: "See all" }).click(); await owner.getByRole("button", { name: /Gift 1/ }).click();
  await expect(owner.getByText("Sealed", { exact: true })).toBeVisible(); await expect(owner.getByRole("button", { name: "Untie the ribbon" })).toHaveCount(0); await owner.waitForTimeout(3000); await shot(owner, "09-sealed");
  expect(await owner.content()).not.toContain("ice cream"); await owner.getByRole("button", { name: "Put it back" }).click();
  await owner.getByRole("button", { name: "Settings" }).click(); await owner.waitForTimeout(700); await shot(owner, "10-settings"); await owner.keyboard.press("Escape");

  unlock(new URL(owner.url()).searchParams.get("id")!); await owner.reload();
  await owner.getByRole("button", { name: "Open a gift" }).click(); await owner.getByRole("button", { name: "Untie the ribbon" }).click({ timeout: 30_000 });
  const letter = owner.getByRole("dialog", { name: "Message from Ben" }); await expect(letter).toContainText("ice cream", { timeout: 30_000 });
  await expect(letter.getByAltText("Picture from Ben")).toBeVisible(); await owner.waitForTimeout(2200); await shot(owner, "11-letter");
  await letter.getByRole("button", { name: "Keep as favourite" }).click(); await letter.getByRole("button", { name: "Reply" }).click();
  await letter.getByLabel("Reply to Ben").fill("I still owe you a tub."); await letter.getByRole("button", { name: "Send reply" }).click(); await expect(letter).toContainText("Your reply");
  await letter.getByRole("button", { name: "Next one" }).click(); await owner.getByRole("button", { name: "Untie the ribbon" }).click({ timeout: 30_000 });
  await expect(owner.getByRole("dialog", { name: /Message from someone/ })).toContainText("kind to me", { timeout: 30_000 });
  await owner.getByRole("button", { name: "Close" }).click(); await expect(owner.getByRole("heading", { name: "That’s every last one." })).toBeVisible(); await owner.waitForTimeout(1800); await shot(owner, "12-finale");

  await owner.getByRole("link", { name: "Open the memory book" }).click(); await expect(owner.getByText("ice cream")).toBeVisible(); await owner.waitForTimeout(1200); await shot(owner, "13-book");
  await owner.getByRole("button", { name: "Favourites" }).click(); await expect(owner.getByText("kind to me")).toHaveCount(0);
  await owner.getByRole("button", { name: "All", exact: true }).click(); await owner.getByLabel("Search messages").fill("kind"); await expect(owner.getByText("ice cream")).toHaveCount(0); await owner.getByLabel("Search messages").fill("");
  const pdf = owner.waitForEvent("download"); await owner.getByRole("button", { name: "Save as PDF" }).click(); const book = await pdf; expect(book.suggestedFilename()).toBe("everglow-aina-memories.pdf"); if (SHOTS) await book.saveAs(`${SHOTS}/book.pdf`);

  const keepUrl = test.info().annotations.find((a) => a.type === "keep")!.description!, sender = await (await browser.newContext(phone)).newPage();
  await sender.goto(keepUrl); await expect(sender.getByRole("heading", { name: "Aina opened your gift" })).toBeVisible(); await expect(sender.getByText("I still owe you a tub.")).toBeVisible(); await shot(sender, "14-keepsake");

  // Account and clean-up.
  await owner.goto("my/"); await expect(owner.getByText("All opened")).toBeVisible(); await shot(owner, "15-spaces");
  await owner.goto("account/"); await owner.getByRole("button", { name: "Delete my account" }).click(); await owner.getByLabel("Type DELETE to confirm").fill("DELETE"); await owner.getByRole("button", { name: "Delete everything" }).click();
  await expect(owner.getByText("Your account is gone")).toBeVisible({ timeout: 20_000 });
  expect(sql(`select count(*) from auth.users where email = '${email}'`)).toBe("0"); expect(sql("select count(*) from storage.objects o where not exists (select 1 from public.gifts g where g.image_path = o.name) and o.created_at > now() - interval '5 minutes' and o.owner_id is null and o.metadata->>'mimetype' = 'image/webp'")).toBe("0");
  expect(errors).toEqual([]);
});

test("every route survives a refresh, and unknown ones explain themselves", async ({ page }) => {
  for (const r of ["", "create/", "privacy/", "login/", "k/", "claim/", "t/newyear/?s=doesnotexist"]) { const res = await page.goto(`./${r}`); expect(res!.status(), r).toBe(200); await expect(page.locator("h1").first()).toBeVisible({ timeout: 20_000 }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${r} overflows`).toBe(true); }
  await expect(page.getByText("Nothing lives here")).toBeVisible();
  await page.goto("./my/"); await expect(page).toHaveURL(/login\/\?next=/);
  const miss = await page.goto("./nope/"); expect(miss!.status()).toBe(404); await expect(page.getByText("There’s no page here")).toBeVisible();
});
