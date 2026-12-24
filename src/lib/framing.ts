import type { Design } from "./design";
import type { EventId } from "./events";

/** Where the camera stands. Shared by the 3D scene and the still picture, so one can replace the other unnoticed. */
export const FOV = 32;
const TAN = Math.tan((FOV * Math.PI) / 360);
export type Inset = { top?: number; bottom?: number; right?: number; left?: number };

/** Height the camera should frame, in scene units. */
export const focusHeight = (event: EventId, design: Design) =>
  event === "christmas" ? 3.0 + design.tree.height * 1.5 : { valentine: 3.4, birthday: 3.7, newyear: 3.2, anniversary: 3.9, friendship: 4.4, graduation: 3.0, farewell: 3.0 }[event];

export function frame(event: EventId, design: Design, width: number, height: number, i: Required<Inset>) {
  const H = focusHeight(event, design), w = Math.max(160, width - i.right - i.left), h = Math.max(180, height - i.top - i.bottom);
  // Far enough that both the height and a useful width fit in the free area.
  const dist = Math.min(24, Math.max(((H + 0.9) / 2 / TAN) * (height / h), (3.55 / 2 / TAN) * (height / w)));
  return { H, dist, offX: (i.right - i.left) / 2, offY: (i.bottom - i.top) / 2, perUnit: height / (2 * dist * TAN) };
}
/** Unit vector from the point looked at to the camera, at rest. */
export const startDirection = (H: number) => { const y = 0.04 * H + 1.1, l = Math.hypot(y, 10); return [0, y / l, 10 / l] as const; };

/** The still pictures: taken 12 units away, covering 16 by 11 units around the point looked at. */
export const STILL = { dist: 12, width: 16, height: 11 };
