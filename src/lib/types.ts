import type { Appearance, Design } from "./design";
import type { EventId } from "./events";

export type StageGift = { key: string; slot: number; appearance: Appearance; tag?: string; opened?: boolean };

/** Everything a visitor's browser is ever given about a space. */
export type PublicSpace = {
  slug: string; event: EventId; recipientName: string; greeting: string; design: Design;
  unlockAt: string; timezone: string; serverNow: string; unlocked: boolean; anytime: boolean; accepting: boolean; namesOnTags: boolean; isOwner: boolean;
  gifts: StageGift[];
};
export type Visit = { state: "missing" | "passcode" | "closed" } | ({ state: "ok" } & PublicSpace);

export type OwnerGift = StageGift & { id: string; createdAt: string; opened: boolean; favourite: boolean; imagePath: string | null };
export type OwnerSpace = Omit<PublicSpace, "gifts" | "isOwner"> & {
  id: string; visibility: "link" | "passcode" | "closed"; hasPasscode: boolean; giftsPerVisitor: number; acceptLate: boolean;
  dateSealed: boolean; forOther: boolean; claimed: boolean; gifts: OwnerGift[];
};
export type SpaceSummary = { id: string; event: EventId; recipientName: string; unlockAt: string; timezone: string; serverNow: string; unlocked: boolean; anytime: boolean; forOther: boolean; claimed: boolean; count: number; opened: number };
export type OpenedGift = { id: string; slot: number; appearance: Appearance; from: string | null; message: string; imagePath: string | null; favourite: boolean; reply: string | null; createdAt: string; openedAt: string };
export type Keepsake = { event: EventId; recipientName: string; appearance: Appearance; slug: string; unlockAt: string; timezone: string; serverNow: string; opened: boolean; reply: string | null };
