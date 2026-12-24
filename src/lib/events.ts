import type { Appearance, Design } from "./design";

export const EVENT_IDS = [
  "christmas", "valentine", "birthday", "newyear", "anniversary", "friendship", "graduation", "farewell",
] as const;
export type EventId = (typeof EVENT_IDS)[number];

export type EventDef = {
  id: EventId;
  /** Name in the occasion picker */
  name: string;
  /** What the space is called, after the recipient's name */
  noun: string;
  gift: string;
  gifts: string;
  where: string;
  line: string;
  greeting: string;
  prompt: string;
  /** Month (1-12) and day the space opens by default; null means a week from now */
  date: [number, number] | null;
  design: Design;
  gifting: Appearance;
};

const base: Design = {
  tree: { shape: "fir", height: 0.7, density: 0.85, color: "#1f5a3a" },
  branchSnow: 0.12,
  ornaments: { kind: "baubles", amount: 0.7, colors: ["#a3182a", "#d9a441", "#f3ead8"] },
  lights: { colors: ["#ffb765"], pattern: "twinkle", amount: 0.95 },
  topper: "star",
  tint: "#a3182a",
  falling: { kind: "snow", amount: 0.5 },
  environment: "forest",
  skyTint: null,
  floor: "snow",
  objects: ["lanterns"],
  music: "musicbox",
};

export const EVENTS: Record<EventId, EventDef> = {
  christmas: {
    id: "christmas", name: "Christmas tree", noun: "tree", gift: "gift", gifts: "gifts", where: "under the tree",
    line: "Friends leave wrapped gifts under your tree. Nobody can open one before the day.",
    greeting: "Leave something under my tree. I promise not to shake it.",
    prompt: "Something you’d say by the tree",
    date: [12, 25], design: base,
    gifting: { shape: "cube", wrap: "satin", color: "#8f1627", ribbon: "classic", ribbonColor: "#d2a24a" },
  },
  valentine: {
    id: "valentine", name: "Love letters", noun: "love letters", gift: "letter", gifts: "letters", where: "beneath the heart",
    line: "Sealed letters gather beneath a heart of roses until Valentine’s Day.",
    greeting: "Write me something you’d fold twice.",
    prompt: "Begin with the thing you never say out loud",
    date: [2, 14],
    design: { ...base, environment: "dusk", falling: { kind: "petals", amount: 0.45 }, floor: "velvet", tint: "#a3182a", lights: { colors: ["#ff8fa6", "#ffc9a3"], pattern: "breathe", amount: 0.7 }, objects: ["candles"], music: "piano" },
    gifting: { shape: "envelope", wrap: "matte", color: "#d98295", ribbon: "simple", ribbonColor: "#9c1a2d" },
  },
  birthday: {
    id: "birthday", name: "Birthday room", noun: "birthday room", gift: "present", gifts: "presents", where: "around the cake",
    line: "Presents pile up around the cake. The candles burn until the birthday.",
    greeting: "Come in, put your present by the cake.",
    prompt: "A wish, a memory, an inside joke",
    date: null,
    design: { ...base, environment: "hearth", falling: { kind: "confetti", amount: 0.35 }, floor: "wood", tint: "#d4667f", lights: { colors: ["#ffb765"], pattern: "steady", amount: 0.8 }, objects: [], music: "waltz" },
    gifting: { shape: "tall", wrap: "stripes", color: "#256a78", ribbon: "rosette", ribbonColor: "#e79aab" },
  },
  newyear: {
    id: "newyear", name: "Wish jar", noun: "wish jar", gift: "wish", gifts: "wishes", where: "in the jar",
    line: "Each wish becomes a light in the jar. The lid comes off at midnight.",
    greeting: "Put a wish in the jar for the year ahead.",
    prompt: "What do you wish for them this year?",
    date: [1, 1],
    design: { ...base, environment: "city", falling: { kind: "sparks", amount: 0.5 }, floor: "marble", tint: "#d08a2e", lights: { colors: ["#ffd9a0", "#cfe0ff"], pattern: "twinkle", amount: 0.8 }, objects: [], music: "night" },
    gifting: { shape: "hex", wrap: "stars", color: "#1f356f", ribbon: "simple", ribbonColor: "#d2a24a" },
  },
  anniversary: {
    id: "anniversary", name: "Anniversary arch", noun: "anniversary", gift: "memory", gifts: "memories", where: "under the arch",
    line: "The people who were there leave memories under a flowered arch.",
    greeting: "Tell us a story about us.",
    prompt: "A moment with them you still think about",
    date: null,
    design: { ...base, environment: "dusk", falling: { kind: "petals", amount: 0.3 }, floor: "marble", tint: "#d9d3c7", lights: { colors: ["#ffb765"], pattern: "breathe", amount: 0.9 }, objects: ["lanterns"], music: "waltz" },
    gifting: { shape: "round", wrap: "marble", color: "#e9e2d5", ribbon: "classic", ribbonColor: "#d2a24a" },
  },
  friendship: {
    id: "friendship", name: "Friendship wall", noun: "wall", gift: "note", gifts: "notes", where: "on the wall",
    line: "Notes and parcels fill the shelves, one from every friend.",
    greeting: "Find a free spot on the shelf.",
    prompt: "The thing about them you’re glad of",
    date: [7, 30],
    design: { ...base, environment: "hearth", falling: { kind: "none", amount: 0.2 }, floor: "wood", tint: "#5f7f4d", lights: { colors: ["#ffb765"], pattern: "steady", amount: 0.8 }, objects: [], music: "piano" },
    gifting: { shape: "envelope", wrap: "kraft", color: "#b58a5a", ribbon: "twine", ribbonColor: "#9c1a2d" },
  },
  graduation: {
    id: "graduation", name: "Graduation", noun: "graduation", gift: "message", gifts: "messages", where: "around the books",
    line: "Teachers, family and classmates leave words for the morning after.",
    greeting: "I made it. Say something for the road.",
    prompt: "Advice, pride, or a story from class",
    date: null,
    design: { ...base, environment: "cosmos", falling: { kind: "confetti", amount: 0.4 }, floor: "marble", tint: "#2c4a94", lights: { colors: ["#ffd9a0"], pattern: "twinkle", amount: 0.6 }, objects: [], music: "piano" },
    gifting: { shape: "flat", wrap: "satin", color: "#1f356f", ribbon: "classic", ribbonColor: "#f1eadc" },
  },
  farewell: {
    id: "farewell", name: "Farewell box", noun: "farewell box", gift: "keepsake", gifts: "keepsakes", where: "around the trunk",
    line: "Colleagues and friends pack a trunk, to be opened once you’ve gone.",
    greeting: "Pack me something for the journey.",
    prompt: "What should they take with them?",
    date: null,
    design: { ...base, environment: "aurora", falling: { kind: "none", amount: 0.2 }, floor: "wood", tint: "#2f7f8f", lights: { colors: ["#ffb765"], pattern: "breathe", amount: 0.7 }, objects: ["lanterns"], music: "night" },
    gifting: { shape: "flat", wrap: "kraft", color: "#b58a5a", ribbon: "twine", ribbonColor: "#1f5540" },
  },
};

export const possessive = (name: string) => `${name}’s`;
export const spaceTitle = (event: EventId, name: string) => `${possessive(name)} ${EVENTS[event].noun}`;
export const countOf = (event: EventId, n: number) => `${n} ${n === 1 ? EVENTS[event].gift : EVENTS[event].gifts}`;
