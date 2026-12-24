import type { EventId } from "@/lib/events";
import { once, rng } from "./util";

export type Place = { x: number; y: number; z: number; turn: number; scale: number };

/** Radius the centrepiece needs before gifts start. */
const BASE: Record<EventId, number> = {
  christmas: 1.35, valentine: 1.0, birthday: 1.45, newyear: 1.3, anniversary: 0.95, friendship: 1.5, graduation: 1.35, farewell: 1.45,
};
/** Spots kept free for decorative objects: angle from the front, radius, clearance. */
export const OBJECT_SPOTS: [number, number, number][] = [[-1.02, 2.35, 0.55], [1.02, 2.35, 0.55]];

/** The jar's cork: 1 while a wish is passing through the top. */
export const cork = { open: 0 };
export const JAR_TOP = 3.35;

export const SHELF = { rows: 4, cols: 6, w: 3.3, bottom: 0.62, step: 0.82 };

/** Layers of parcels piled inside the wish jar, from the bottom up; the front of each layer fills first. */
function insideJar(): Place[] {
  const r = rng(23), out: Place[] = [];
  for (let layer = 0; layer < 8; layer++) {
    const neck = layer === 7, spots: Place[] = [];
    for (const [radius, n] of neck ? [[0, 1], [0.34, 6]] : [[0, 1], [0.35, 6], [0.7, 12]])
      for (let i = 0; i < n; i++) {
        const a = ((i + (layer % 2) * 0.5) / n) * Math.PI * 2, k = radius + (r() - 0.5) * 0.05;
        spots.push({ x: Math.sin(a) * k, y: 0.07 + layer * 0.315 + r() * 0.03, z: Math.cos(a) * k, turn: r() * 6.28, scale: 0.25 + r() * 0.045 });
      }
    out.push(...spots.sort((a, b) => b.z - Math.abs(b.x) * 0.4 - (a.z - Math.abs(a.x) * 0.4)));
  }
  return out;
}

function build(event: EventId): Place[] {
  if (event === "newyear") return insideJar();
  const r = rng(11), out: (Place & { score: number })[] = [];
  const wall = event === "friendship";
  for (let ring = 0; ring < 7; ring++) {
    const radius = BASE[event] + ring * 0.56;
    const n = Math.floor((Math.PI * 2 * radius) / 0.62);
    for (let i = 0; i < n; i++) {
      let a = ((i + (ring % 2) * 0.5) / n) * Math.PI * 2;
      if (a > Math.PI) a -= Math.PI * 2;
      if (wall && Math.abs(a) > 1.25) continue;
      const rr = radius + (r() - 0.5) * 0.12, aa = a + (r() - 0.5) * 0.06;
      const x = Math.sin(aa) * rr, z = Math.cos(aa) * rr;
      if (OBJECT_SPOTS.some(([sa, sr, c]) => Math.hypot(Math.sin(sa) * sr - x, Math.cos(sa) * sr - z) < c)) continue;
      out.push({ x, y: 0, z, turn: aa * 0.7 + (r() - 0.5) * 0.9, scale: 0.4 + r() * 0.08, score: Math.abs(a) * 1.15 + ring * 0.42 + r() * 0.25 });
    }
  }
  out.sort((a, b) => a.score - b.score);
  if (!wall) return out;
  const shelf: Place[] = [];
  // Middle shelves fill first, from the centre outwards.
  for (const row of [2, 1, 3, 0]) for (const col of [2, 3, 1, 4, 0, 5])
    shelf.push({ x: (col - 2.5) * (SHELF.w / 6), y: SHELF.bottom + row * SHELF.step, z: -0.35 + r() * 0.06, turn: (r() - 0.5) * 0.5, scale: 0.36 + r() * 0.05 });
  return [...shelf, ...out];
}

export function placeFor(event: EventId, slot: number): Place {
  const all = once(`places:${event}`, () => build(event));
  const p = all[slot % all.length];
  if (event === "newyear") return p;
  return slot < all.length ? p : { ...p, y: p.y + 0.42 * Math.floor(slot / all.length), scale: p.scale * 0.85 };
}
