import { z } from "zod";

export const TREE_SHAPES = ["fir", "spruce", "layered", "round", "spiral"] as const;
export const ORNAMENTS = ["baubles", "satin", "stars", "hearts", "candy", "icicles", "none"] as const;
export const LIGHT_PATTERNS = ["steady", "twinkle", "chase", "breathe", "off"] as const;
export const TOPPERS = ["star", "snowflake", "bow", "moon", "angel", "none"] as const;
export const FALLING = ["snow", "petals", "confetti", "sparks", "none"] as const;
export const ENVIRONMENTS = ["forest", "aurora", "hearth", "city", "dusk", "cosmos"] as const;
export const FLOORS = ["snow", "wood", "marble", "velvet"] as const;
export const OBJECTS = ["lanterns", "train", "snowman", "candles", "reindeer", "cottages"] as const;
export const MUSIC = ["musicbox", "piano", "night", "waltz", "none"] as const;

export const SHAPES = ["cube", "tall", "flat", "round", "hex", "heart", "envelope"] as const;
export const WRAPS = [
  "matte", "satin", "foil", "holographic", "velvet", "kraft",
  "stripes", "tartan", "dots", "snowflakes", "stars", "marble",
] as const;
export const RIBBONS = ["classic", "rosette", "simple", "twine"] as const;

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #aa3344");
const unit = z.number().min(0).max(1);

export const designSchema = z.strictObject({
  tree: z.strictObject({ shape: z.enum(TREE_SHAPES), height: unit, density: unit, color: hex }),
  branchSnow: unit,
  ornaments: z.strictObject({ kind: z.enum(ORNAMENTS), amount: unit, colors: z.array(hex).min(1).max(4) }),
  lights: z.strictObject({ colors: z.array(hex).min(1).max(5), pattern: z.enum(LIGHT_PATTERNS), amount: unit }),
  topper: z.enum(TOPPERS),
  tint: hex,
  falling: z.strictObject({ kind: z.enum(FALLING), amount: unit }),
  environment: z.enum(ENVIRONMENTS),
  skyTint: hex.nullable(),
  floor: z.enum(FLOORS),
  objects: z.array(z.enum(OBJECTS)).max(OBJECTS.length),
  music: z.enum(MUSIC),
});
export type Design = z.infer<typeof designSchema>;

export const appearanceSchema = z.strictObject({
  shape: z.enum(SHAPES),
  wrap: z.enum(WRAPS),
  color: hex,
  ribbon: z.enum(RIBBONS),
  ribbonColor: hex,
});
export type Appearance = z.infer<typeof appearanceSchema>;

export const TREE_COLORS = [
  ["Fir", "#1f5a3a"], ["Pine", "#16402f"], ["Blue spruce", "#3d6f78"], ["Sage", "#6d8a62"],
  ["Frost", "#cfdde2"], ["Blush", "#c98a94"], ["Gold", "#b08a3e"], ["Midnight", "#22315c"],
] as const;

export const ORNAMENT_PALETTES: [string, string[]][] = [
  ["Holly", ["#a3182a", "#d9a441", "#f3ead8"]],
  ["Brass", ["#d9a441", "#f0d9a0", "#8a5a1e"]],
  ["Frost", ["#cfe3f2", "#7fa6c9", "#f6fbff"]],
  ["Plum", ["#6d2348", "#c46a8e", "#e8c9a0"]],
  ["Emerald", ["#0f6b57", "#d9a441", "#e9efe6"]],
  ["Candy", ["#e8506a", "#ffd0d8", "#ffffff"]],
  ["Jewel", ["#a3182a", "#1f4fa3", "#0f6b57", "#d9a441"]],
];

export const LIGHT_PALETTES: [string, string[]][] = [
  ["Candle", ["#ffb765"]],
  ["Moon", ["#cfe0ff"]],
  ["Rose", ["#ff8fa6", "#ffc9a3"]],
  ["Classic", ["#ff5147", "#ffc145", "#4fd37b", "#5b9dff", "#e27bff"]],
  ["Sea", ["#6fe3e1", "#7fa8ff"]],
];

export const TINTS = [
  ["Garnet", "#a3182a"], ["Rose", "#d4667f"], ["Amber", "#d08a2e"], ["Moss", "#5f7f4d"],
  ["Lagoon", "#2f7f8f"], ["Ink", "#2c4a94"], ["Violet", "#7450a8"], ["Pearl", "#d9d3c7"],
] as const;

export const GIFT_COLORS = [
  ["Garnet", "#8f1627"], ["Poppy", "#cf3a2e"], ["Rose", "#d98295"], ["Amber", "#c9862b"],
  ["Pine", "#1c4a38"], ["Sage", "#8da182"], ["Lagoon", "#256a78"], ["Ink", "#1f356f"],
  ["Violet", "#5e4390"], ["Plum", "#532344"], ["Pearl", "#e9e2d5"], ["Coal", "#23252e"],
] as const;

export const RIBBON_COLORS = [
  ["Brass", "#d2a24a"], ["Silver", "#c3ccd6"], ["Pearl", "#f1eadc"], ["Garnet", "#9c1a2d"],
  ["Rose", "#e79aab"], ["Pine", "#1f5540"], ["Ink", "#22397a"], ["Coal", "#1d1f27"],
] as const;

/** Finished wrappings, chosen as a set. */
export const GIFT_SETS: [string, Omit<Appearance, "shape">][] = [
  ["Midnight foil", { wrap: "stars", color: "#1f356f", ribbon: "classic", ribbonColor: "#d2a24a" }],
  ["Old velvet", { wrap: "velvet", color: "#8f1627", ribbon: "rosette", ribbonColor: "#d2a24a" }],
  ["Highland", { wrap: "tartan", color: "#1c4a38", ribbon: "classic", ribbonColor: "#9c1a2d" }],
  ["First frost", { wrap: "snowflakes", color: "#256a78", ribbon: "classic", ribbonColor: "#f1eadc" }],
  ["Peppermint", { wrap: "stripes", color: "#cf3a2e", ribbon: "rosette", ribbonColor: "#f1eadc" }],
  ["Oil slick", { wrap: "holographic", color: "#5e4390", ribbon: "simple", ribbonColor: "#c3ccd6" }],
  ["Post office", { wrap: "kraft", color: "#b58a5a", ribbon: "twine", ribbonColor: "#9c1a2d" }],
  ["Carrara", { wrap: "marble", color: "#e9e2d5", ribbon: "classic", ribbonColor: "#1d1f27" }],
];

export const LABELS: Record<string, string> = {
  fir: "Fir", spruce: "Slim spruce", layered: "Layered", round: "Bushy", spiral: "Spiral",
  baubles: "Glass baubles", satin: "Satin", stars: "Stars", hearts: "Hearts", candy: "Candy canes", icicles: "Icicles",
  steady: "Steady", twinkle: "Twinkle", chase: "Chase", breathe: "Breathe", off: "Off",
  star: "Star", snowflake: "Snowflake", bow: "Bow", moon: "Moon", angel: "Angel", none: "None",
  snow: "Snow", petals: "Petals", confetti: "Confetti", sparks: "Sparks",
  forest: "Night forest", aurora: "Aurora", hearth: "By the fire", city: "City roof", dusk: "Rose dusk", cosmos: "Deep sky",
  wood: "Oak boards", marble: "Marble", velvet: "Velvet",
  lanterns: "Lanterns", train: "Toy train", snowman: "Snowman", candles: "Candles", reindeer: "Reindeer", cottages: "Cottages",
  musicbox: "Music box", piano: "Soft piano", night: "Night air", waltz: "Little waltz",
  cube: "Cube", tall: "Tall", flat: "Flat", round_box: "Hatbox", hex: "Hexagon", heart: "Heart", envelope: "Letter",
  matte: "Matte", foil: "Foil", holographic: "Holographic", kraft: "Kraft",
  stripes: "Stripes", tartan: "Tartan", dots: "Dots", snowflakes: "Snowflakes",
  classic: "Bow", rosette: "Rosette", simple: "Knot", twine: "Twine",
};

const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];
export function randomDesign(isTree: boolean, prev: Design): Design {
  return {
    tree: isTree
      ? { shape: pick(TREE_SHAPES), height: 0.35 + Math.random() * 0.65, density: 0.55 + Math.random() * 0.45, color: pick(TREE_COLORS)[1] }
      : prev.tree,
    branchSnow: isTree ? pick([0, 0, 0.3, 0.6, 0.9]) : prev.branchSnow,
    ornaments: { kind: pick(ORNAMENTS.slice(0, 6)), amount: 0.4 + Math.random() * 0.6, colors: pick(ORNAMENT_PALETTES)[1] },
    lights: { colors: pick(LIGHT_PALETTES)[1], pattern: pick(LIGHT_PATTERNS.slice(0, 4)), amount: 0.5 + Math.random() * 0.5 },
    topper: pick(TOPPERS.slice(0, 5)),
    tint: pick(TINTS)[1],
    falling: { kind: pick(FALLING), amount: 0.25 + Math.random() * 0.6 },
    environment: pick(ENVIRONMENTS),
    skyTint: null,
    floor: pick(FLOORS),
    objects: OBJECTS.filter(() => Math.random() < 0.3),
    music: prev.music,
  };
}
