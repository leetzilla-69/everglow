import { appearanceSchema, designSchema, type Appearance, type Design } from "./design";
import { EVENTS, type EventId } from "./events";
import { NOT_CONNECTED, supabase } from "./supabase";
import type { AdminOverview, AdminSpace, AdminUser, Keepsake, OpenedGift, OwnerSpace, PageSection, SpaceSummary, Visit } from "./types";

export class ApiError extends Error {
  constructor(message: string, public code?: string) { super(message); }
}
export const messageOf = (e: unknown) => (e instanceof ApiError ? e.message : "That didn’t work. Try again in a moment.");
export const client = () => { if (!supabase) throw new ApiError(NOT_CONNECTED, "not_connected"); return supabase; };

async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await client().rpc(fn, args);
  if (!error) return data as T;
  // P0001 is a message our own SQL wrote for people. Anything else is internal.
  if (error.code === "P0001") throw new ApiError(error.message, error.hint ?? undefined);
  if (/fetch|network|load failed/i.test(error.message)) throw new ApiError("You seem to be offline. Check your connection and try again.", "offline");
  console.error(fn, error);
  throw new ApiError("Something failed on our side. Try again in a moment.", error.code);
}

/** Stored settings are checked again before they reach the 3D scene. */
const safeDesign = (d: unknown, event: EventId): Design => { const r = designSchema.safeParse(d); return r.success ? r.data : EVENTS[event].design; };
const safeLook = (a: unknown, event: EventId): Appearance => { const r = appearanceSchema.safeParse(a); return r.success ? r.data : EVENTS[event].gifting; };
const withLooks = <T extends { appearance: unknown }>(list: T[], event: EventId) => list.map((g) => ({ ...g, appearance: safeLook(g.appearance, event) }));

const PASS = (slug: string) => `everglow-access-${slug}`, VISITOR = "everglow-visitor";
let memoryVisitor = "";
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch {} } };
/** A label for "one gift per visitor". The database also limits by address, message and ticket. */
function visitor() {
  let v = store.get(VISITOR) ?? memoryVisitor;
  if (!/^[0-9a-f-]{36}$/.test(v)) { v = crypto.randomUUID(); memoryVisitor = v; store.set(VISITOR, v); }
  return v;
}
const access = (slug: string) => store.get(PASS(slug));

export const api = {
  async visit(slug: string): Promise<Visit> {
    const s = await call<Visit>("get_space", { p_slug: slug, p_access: access(slug) });
    return s.state === "ok" ? { ...s, design: safeDesign(s.design, s.event), gifts: withLooks(s.gifts, s.event) } : s;
  },
  async passcode(slug: string, code: string) {
    const r = await call<{ ok: boolean; access?: string }>("enter_passcode", { p_slug: slug, p_passcode: code });
    if (!r.ok) throw new ApiError("That isn’t the passcode. Check with whoever sent you the link.", "wrong");
    store.set(PASS(slug), r.access!);
  },
  startGift: (slug: string) => call<string>("start_gift", { p_slug: slug, p_access: access(slug), p_visitor: visitor() }),
  async leaveGift(g: { slug: string; ticket: string; from: string; message: string; anonymous: boolean; appearance: Appearance; image: Blob | null; website: string }) {
    let path: string | null = null;
    if (g.image) {
      path = await call<string>("start_upload", { p_slug: g.slug, p_ticket: g.ticket, p_access: access(g.slug) });
      const { error } = await client().storage.from("gift-images").upload(path, g.image, { contentType: g.image.type, cacheControl: "0" });
      if (error) throw new ApiError("The picture couldn’t be uploaded. Try again, or send the gift without it.", "image");
    }
    return call<{ slot: number; keepsake: string }>("leave_gift", {
      p_slug: g.slug, p_ticket: g.ticket, p_visitor: visitor(), p_message: g.message, p_appearance: g.appearance,
      p_from: g.anonymous ? null : g.from, p_anonymous: g.anonymous, p_image_path: path, p_access: access(g.slug), p_website: g.website,
    });
  },
  async keepsake(token: string) {
    const k = await call<Keepsake | null>("get_keepsake", { p_token: token });
    return k && { ...k, appearance: safeLook(k.appearance, k.event) };
  },
  mySpaces: () => call<SpaceSummary[]>("my_spaces"),
  async space(id: string): Promise<OwnerSpace | null> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const s = await call<OwnerSpace | null>("owner_space", { p_id: id });
    return s && { ...s, design: safeDesign(s.design, s.event), gifts: withLooks(s.gifts, s.event) };
  },
  createSpace: (p: { event: EventId; forOther: boolean; recipientName: string; greeting: string; design: Design; openAnytime: boolean; unlockLocal: string; timezone: string }) => call<string>("create_space", { p }),
  updateSpace: (id: string, p: Record<string, unknown>) => call<void>("update_space", { p_id: id, p }),
  async deleteSpace(s: OwnerSpace) {
    await removePictures(s.gifts.flatMap((g) => g.imagePath ?? []));
    const { error } = await client().from("spaces").delete().eq("id", s.id);
    if (error) throw new ApiError("The space couldn’t be deleted. Try again.");
  },
  async deleteGift(g: { id: string; imagePath: string | null }) {
    if (g.imagePath) await removePictures([g.imagePath]);
    const { error } = await client().from("gifts").delete().eq("id", g.id);
    if (error) throw new ApiError("The gift couldn’t be removed. Try again.");
  },
  openGift: (id: string) => call<OpenedGift>("open_gift", { p_id: id }),
  favourite: (id: string, on: boolean) => call<void>("set_favourite", { p_id: id, p_on: on }),
  reply: (id: string, text: string) => call<void>("reply_to_gift", { p_id: id, p_text: text }),
  async openedGifts(id: string, event: EventId) { return withLooks(await call<OpenedGift[]>("opened_gifts", { p_space: id }), event); },
  claimLink: (id: string) => call<string>("make_claim_link", { p_id: id }),
  claim: (token: string) => call<string>("claim_space", { p_token: token }),
  occasions: () => call<string[]>("get_occasions"),
  limits: () => call<{ greeting: number; message: number }>("get_limits"),
  privacy: () => call<{ sections: PageSection[]; updatedAt: string } | null>("get_privacy"),
  amIAdmin: () => call<boolean>("am_i_admin"),
  admin: {
    overview: () => call<AdminOverview>("admin_overview"),
    spaces: (search: string, offset: number) => call<AdminSpace[]>("admin_spaces", { p_search: search, p_offset: offset }),
    users: (search: string, offset: number) => call<AdminUser[]>("admin_users", { p_search: search, p_offset: offset }),
    setOccasion: (event: string, on: boolean) => call<void>("admin_set_occasion", { p_event: event, p_on: on }),
    setLimit: (key: string, value: number) => call<void>("admin_set_limit", { p_key: key, p_value: value }),
    setPrivacy: (sections: PageSection[] | null) => call<void>("admin_set_privacy", { p_sections: sections }),
    setBlocked: (id: string, on: boolean) => call<void>("admin_set_blocked", { p_user: id, p_on: on }),
    async removeSpace(id: string) { await removePictures(await call<string[]>("admin_space_pictures", { p_id: id })); await call<void>("admin_remove_space", { p_id: id }); },
  },
  async deleteAccount() {
    for (const s of await api.mySpaces()) { const full = await api.space(s.id); if (full) await removePictures(full.gifts.flatMap((g) => g.imagePath ?? [])); }
    await call<void>("delete_account");
    await client().auth.signOut({ scope: "local" });
  },
  async picture(path: string) {
    const { data, error } = await client().storage.from("gift-images").download(path);
    if (error || !data) throw new ApiError("The picture couldn’t be loaded.");
    return data;
  },
};
async function removePictures(paths: string[]) {
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await client().storage.from("gift-images").remove(paths.slice(i, i + 100));
    if (error) throw new ApiError("The pictures couldn’t be removed. Try again.");
  }
}

/** Shrinks and re-encodes a photo, which also drops location data. */
export async function preparePhoto(file: File): Promise<Blob> {
  const bad = new ApiError("That file isn’t a picture we can read. Use a JPEG, PNG or WebP.");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    if (!img.width) throw bad;
    const c = document.createElement("canvas"), k = Math.min(1, 1400 / Math.max(img.width, img.height));
    c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    const enc = (type: string, q: number) => new Promise<Blob | null>((ok) => c.toBlob(ok, type, q));
    let out = await enc("image/webp", 0.82);
    if (out?.type !== "image/webp") out = await enc("image/jpeg", 0.84); // Safari can't write WebP.
    if (out && out.size > 2_000_000) out = await enc("image/jpeg", 0.6);
    if (!out || out.size > 2_000_000) throw new ApiError("That picture is too large. Choose a smaller one.");
    return out;
  } catch (e) { throw e instanceof ApiError ? e : bad; } finally { URL.revokeObjectURL(url); }
}
