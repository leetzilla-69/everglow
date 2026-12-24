import * as THREE from "three";
import { mergeGeometries, toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Appearance } from "@/lib/design";
import { canvasTexture, once, rng, shade } from "./util";

type ShapeId = Appearance["shape"];
type RibbonId = Appearance["ribbon"];

const DIMS: Record<Exclude<ShapeId, "envelope">, { w: number; d: number; h: number; lid: number }> = {
  cube: { w: 1, d: 1, h: 0.86, lid: 0.22 },
  tall: { w: 0.78, d: 0.78, h: 1.3, lid: 0.26 },
  flat: { w: 1.3, d: 0.95, h: 0.36, lid: 0.15 },
  round: { w: 1.12, d: 1.12, h: 0.74, lid: 0.2 },
  hex: { w: 1.18, d: 1.18, h: 0.72, lid: 0.2 },
  heart: { w: 1.25, d: 1.15, h: 0.5, lid: 0.18 },
};
export const giftHeight = (s: ShapeId) => (s === "envelope" ? 0.9 : DIMS[s].h);

function outline(shape: Exclude<ShapeId, "envelope">, grow = 0): THREE.Vector2[] {
  const { w, d } = DIMS[shape];
  const pts: THREE.Vector2[] = [];
  if (shape === "round") {
    for (let i = 0; i < 48; i++) pts.push(new THREE.Vector2(Math.cos((i / 48) * Math.PI * 2), Math.sin((i / 48) * Math.PI * 2)).multiplyScalar(w / 2 + grow));
  } else if (shape === "hex") {
    for (let i = 0; i < 6; i++) pts.push(new THREE.Vector2(Math.cos((i / 6) * Math.PI * 2), Math.sin((i / 6) * Math.PI * 2)).multiplyScalar(w / 2 + grow * 1.15));
  } else if (shape === "heart") {
    for (let i = 0; i < 56; i++) {
      const t = (i / 56) * Math.PI * 2;
      const x = 16 * Math.sin(t) ** 3, y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      const k = 1 + grow * 1.9;
      pts.push(new THREE.Vector2((-x / 34) * w * k, ((y + 2.5) / 31) * d * k));
    }
  } else {
    const x = w / 2 + grow, y = d / 2 + grow;
    pts.push(new THREE.Vector2(x, y), new THREE.Vector2(-x, y), new THREE.Vector2(-x, -y), new THREE.Vector2(x, -y));
  }
  return pts;
}

/** Prism standing on y = 0, with soft edges and texture coordinates in world units. */
function prism(pts: THREE.Vector2[], h: number, bevel: number) {
  const shape = new THREE.Shape(pts.map((p) => p.clone()));
  let g: THREE.BufferGeometry = new THREE.ExtrudeGeometry(shape, {
    depth: h - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 1,
  });
  g.rotateX(-Math.PI / 2).translate(0, bevel, 0);
  g = toCreasedNormals(g, 0.6);
  return projectUv(g);
}
function projectUv(g: THREE.BufferGeometry) {
  const p = g.attributes.position, n = g.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ay > ax && ay > az) { uv[i * 2] = x; uv[i * 2 + 1] = z; }
    else if (ax > az) { uv[i * 2] = z; uv[i * 2 + 1] = y; }
    else { uv[i * 2] = x; uv[i * 2 + 1] = y; }
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Flat ribbon swept along points, `width` wide along `across`. */
function strip(points: THREE.Vector3[], across: THREE.Vector3, width: number, notch = false) {
  const n = points.length, pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const a = across.clone().normalize();
  points.forEach((p, i) => {
    const tan = points[Math.min(n - 1, i + 1)].clone().sub(points[Math.max(0, i - 1)]).normalize();
    const normal = tan.clone().cross(a).normalize();
    for (const s of [-1, 0, 1]) {
      const q = p.clone().addScaledVector(a, (s * width) / 2);
      if (notch && i === n - 1 && s === 0) q.addScaledVector(tan, -width * 0.45);
      // A slight cup across the width catches light the way satin does.
      q.addScaledVector(normal, s === 0 ? width * 0.06 : 0);
      pos.push(q.x, q.y, q.z);
      const nn = normal.clone().addScaledVector(a, s * 0.35).normalize();
      nor.push(nn.x, nn.y, nn.z);
      uv.push((s + 1) / 2, i / n);
    }
    if (i < n - 1) for (const k of [0, 1]) { const o = i * 3 + k; idx.push(o, o + 1, o + 3, o + 1, o + 4, o + 3); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g.toNonIndexed();
}
const v = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);

function loop(len: number, lift: number, width: number) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 22; i++) {
    const t = (i / 22) * Math.PI * 2;
    const r = (1 - Math.cos(t)) / 2;
    pts.push(v(r * len, Math.sin(t) * -len * 0.27 * (0.55 + r * 0.45) + r * lift));
  }
  return strip(pts, v(0, 0, 1), width);
}
function tail(len: number, width: number, drop: number) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(v(t * len, 0.05 + Math.sin(t * Math.PI) * 0.08 - t * drop + Math.sin(t * 7) * 0.012)); }
  return strip(pts, v(0, 0, 1), width, true);
}

/** Bow pieces around the origin; each loop points along +x before `turn`. */
function bowParts(style: RibbonId): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, turn: number, tilt = 0, scale = 1) => { g.rotateZ(tilt).scale(scale, scale, scale).rotateY(turn); out.push(g); };
  const knot = (s: number, y = 0.05) => { const g = new THREE.SphereGeometry(s, 14, 10).toNonIndexed(); g.scale(1, 0.75, 1.1).translate(0, y, 0); out.push(g); };
  if (style === "classic") {
    for (const t of [0.35, Math.PI + 0.35]) add(loop(0.42, 0.1, 0.17), t, 0.22);
    for (const t of [-0.75, Math.PI - 0.75]) add(loop(0.33, 0.12, 0.15), t, 0.4);
    add(tail(0.52, 0.13, 0.03), 1.15); add(tail(0.5, 0.13, 0.03), Math.PI + 1.3);
    knot(0.075, 0.07);
  } else if (style === "rosette") {
    for (let i = 0; i < 9; i++) add(loop(0.4, 0.05, 0.13), (i / 9) * Math.PI * 2, 0.12);
    for (let i = 0; i < 7; i++) add(loop(0.31, 0.1, 0.12), (i / 7) * Math.PI * 2 + 0.3, 0.5);
    for (let i = 0; i < 5; i++) add(loop(0.2, 0.1, 0.1), (i / 5) * Math.PI * 2, 0.95);
    knot(0.05, 0.12);
  } else if (style === "simple") {
    for (const t of [0.6, 1.9, 0.6 + Math.PI, 1.9 + Math.PI]) add(tail(0.34, 0.1, 0.02), t);
    knot(0.085, 0.05);
  } else {
    const tube = (pts: THREE.Vector3[]) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.013, 5).toNonIndexed();
    for (const t of [0.3, Math.PI + 0.3]) add(tube([v(0, 0.03), v(0.18, 0.13), v(0.34, 0.11), v(0.33, 0.02), v(0.16, 0.02), v(0, 0.03)]), t);
    for (const t of [1.2, Math.PI + 1.0]) add(tube([v(0, 0.03), v(0.15, 0.05), v(0.3, 0.015), v(0.42, 0.02)]), t);
    knot(0.035, 0.03);
  }
  return out;
}

export type GiftParts = {
  body: THREE.BufferGeometry;
  lid: THREE.BufferGeometry;
  /** Height the lid rests at */
  lidY: number;
  /** Each band is modelled around its own hinge, so it can fall open. */
  bands: { geo: THREE.BufferGeometry; hinge: THREE.Vector3; axis: THREE.Vector3 }[];
  bow: THREE.BufferGeometry[];
  bowAt: THREE.Vector3;
  bowTilt: number;
  glow: THREE.BufferGeometry;
  glowY: number;
};

function reach(pts: THREE.Vector2[], axis: "x" | "y", sign: number) {
  const o = axis === "x" ? "y" : "x";
  let best = 0;
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    if ((p[o] <= 0 && q[o] >= 0) || (p[o] >= 0 && q[o] <= 0)) {
      const t = p[o] === q[o] ? 0 : p[o] / (p[o] - q[o]);
      best = Math.max(best, (p[axis] + (q[axis] - p[axis]) * t) * sign);
    }
  });
  return best;
}

function boxParts(shape: Exclude<ShapeId, "envelope">, style: RibbonId): GiftParts {
  const { h, lid } = DIMS[shape];
  const lidOutline = outline(shape, 0.028);
  const lidY = h - lid;
  const width = style === "twine" ? 0.028 : 0.15;
  const top = h + 0.012;
  const bands = ([["x", 1], ["x", -1], ["y", 1], ["y", -1]] as const).map(([axis, sign]) => {
    const e = reach(lidOutline, axis, sign) + 0.012;
    const along = axis === "x" ? v(sign, 0, 0) : v(0, 0, -sign);
    const hinge = along.clone().multiplyScalar(e);
    const pts = [v(0, top), v(0, top)];
    const path: THREE.Vector3[] = [];
    for (let i = 0; i <= 6; i++) path.push(along.clone().multiplyScalar(e * (i / 6)).setY(top));
    for (let i = 1; i <= 6; i++) path.push(along.clone().multiplyScalar(e).setY(top * (1 - i / 6)));
    void pts;
    const across = axis === "x" ? v(0, 0, 1) : v(1, 0, 0);
    const geo = strip(path, across, width);
    geo.translate(-hinge.x, 0, -hinge.z);
    // Rotating +axis tips the band outward.
    return { geo, hinge, axis: v(0, 1, 0).cross(along) };
  });
  return {
    body: prism(outline(shape), lidY + 0.04, 0.012),
    lid: prism(lidOutline, lid, 0.018),
    lidY, bands, bow: bowParts(style), bowAt: v(0, h + 0.01), bowTilt: 0,
    glow: new THREE.ShapeGeometry(new THREE.Shape(outline(shape, -0.05))).rotateX(-Math.PI / 2), glowY: lidY + 0.046,
  };
}

function envelopeParts(style: RibbonId): GiftParts {
  const w = 1.28, h = 0.88, t = 0.05;
  const body = projectUv(new THREE.BoxGeometry(w, h, t).toNonIndexed().translate(0, h / 2, 0));
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + 0.01, 0); s.lineTo(w / 2 - 0.01, 0); s.lineTo(0.08, -h * 0.56); s.quadraticCurveTo(0, -h * 0.62, -0.08, -h * 0.56); s.closePath();
  const lid = projectUv(new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 }));
  lid.translate(0, 0, t / 2 + 0.004);
  const width = style === "twine" ? 0.022 : 0.09;
  const z = t / 2 + 0.03;
  const seg = (a: THREE.Vector3, b: THREE.Vector3) => Array.from({ length: 6 }, (_, i) => a.clone().lerp(b, i / 5));
  const mid = h * 0.46;
  const mk = (to: THREE.Vector3, across: THREE.Vector3, axis: THREE.Vector3) => {
    const geo = strip(seg(v(0, mid, z), to), across, width);
    geo.translate(-to.x, -to.y, -to.z);
    return { geo, hinge: to, axis };
  };
  return {
    body, lid, lidY: h,
    bands: [
      mk(v(w / 2 + 0.005, mid, z), v(0, 1, 0), v(0, 1, 0)), mk(v(-w / 2 - 0.005, mid, z), v(0, -1, 0), v(0, -1, 0)),
      mk(v(0, 0, z), v(1, 0, 0), v(1, 0, 0)), mk(v(0, h, z), v(-1, 0, 0), v(-1, 0, 0)),
    ],
    bow: bowParts(style).map((g) => g.scale(0.62, 0.62, 0.62)), bowAt: v(0, mid, z + 0.005), bowTilt: Math.PI / 2,
    glow: new THREE.PlaneGeometry(w * 0.96, 0.03).translate(0, 0, 0), glowY: h + 0.01,
  };
}

export const giftParts = (shape: ShapeId, ribbon: RibbonId) =>
  once(`parts:${shape}:${ribbon}`, () => (shape === "envelope" ? envelopeParts(ribbon) : boxParts(shape, ribbon)));

/** Two meshes per resting gift: everything paper, everything ribbon. */
export const giftMerged = (shape: ShapeId, ribbon: RibbonId) => once(`merged:${shape}:${ribbon}`, () => {
  const p = giftParts(shape, ribbon);
  const strip3 = (g: THREE.BufferGeometry) => {
    const c = (g.index ? g.toNonIndexed() : g.clone());
    for (const k of Object.keys(c.attributes)) if (!["position", "normal", "uv"].includes(k)) c.deleteAttribute(k);
    return c;
  };
  const wrap = mergeGeometries([strip3(p.body), strip3(p.lid).translate(0, p.lidY, 0)])!;
  const tie = mergeGeometries([
    ...p.bands.map((b) => strip3(b.geo).translate(b.hinge.x, b.hinge.y, b.hinge.z)),
    ...p.bow.map((g) => strip3(g).rotateX(p.bowTilt).translate(p.bowAt.x, p.bowAt.y, p.bowAt.z)),
  ])!;
  return { wrap, tie };
});

function pattern(kind: Appearance["wrap"], color: string) {
  const S = 512, light = shade(color, 0.62), deep = shade(color, -0.42), pale = shade(color, 0.82);
  return canvasTexture(S, S, (g) => {
    const r = rng(7);
    g.fillStyle = color; g.fillRect(0, 0, S, S);
    if (kind === "stripes") {
      g.fillStyle = pale;
      for (let i = 0; i < 8; i++) if (i % 2) { g.beginPath(); for (const o of [-S, 0, S]) { const x = (i * S) / 8 + o; g.moveTo(x, 0); g.lineTo(x + S / 8, 0); g.lineTo(x + S / 8 + S, S); g.lineTo(x + S, S); } g.fill(); }
    } else if (kind === "tartan") {
      const bars: [number, number, string][] = [[40, 90, deep], [160, 14, "#e8c46a"], [200, 14, "#e8c46a"], [300, 90, deep], [430, 10, "#f3ead8"]];
      g.globalAlpha = 0.55;
      for (const [x, w, c] of bars) { g.fillStyle = c; g.fillRect(x, 0, w, S); g.fillRect(0, x, S, w); }
      g.globalAlpha = 0.1; g.fillStyle = "#000";
      for (let i = 0; i < S; i += 6) g.fillRect(0, i, S, 2);
      g.globalAlpha = 1;
    } else if (kind === "dots") {
      g.fillStyle = pale;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.beginPath(); g.arc((x + (y % 2 ? 0.75 : 0.25)) * 64, (y + 0.5) * 64, 12, 0, 7); g.fill(); }
    } else if (kind === "snowflakes") {
      g.strokeStyle = light; g.lineCap = "round";
      for (let i = 0; i < 16; i++) {
        const x = ((i % 4) + (Math.floor(i / 4) % 2 ? 0.75 : 0.25)) * 128, y = (Math.floor(i / 4) + 0.5) * 128, s = 26 + (i % 3) * 11;
        g.lineWidth = 3;
        for (let k = 0; k < 6; k++) {
          g.save(); g.translate(x, y); g.rotate((k * Math.PI) / 3 + i);
          g.beginPath(); g.moveTo(0, 0); g.lineTo(0, s); for (const q of [0.45, 0.72]) { g.moveTo(0, s * q); g.lineTo(s * 0.24, s * (q + 0.2)); g.moveTo(0, s * q); g.lineTo(-s * 0.24, s * (q + 0.2)); }
          g.stroke(); g.restore();
        }
      }
    } else if (kind === "stars") {
      for (let i = 0; i < 46; i++) {
        const x = 24 + r() * (S - 48), y = 24 + r() * (S - 48), s = 3 + r() ** 2 * 17;
        g.fillStyle = "#e9c777"; g.beginPath();
        for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4, q = k % 2 ? s * 0.24 : s; g.lineTo(x + Math.sin(a) * q, y - Math.cos(a) * q); }
        g.fill();
      }
    } else if (kind === "marble") {
      for (let i = 0; i < 26; i++) {
        g.strokeStyle = i % 5 ? shade(color, -0.35) : "#b98d3f"; g.globalAlpha = i % 5 ? 0.1 + r() * 0.25 : 0.6; g.lineWidth = i % 5 ? 1 + r() * 6 : 2;
        let x = r() * S, y = -10; g.beginPath(); g.moveTo(x, y);
        while (y < S) { x += (r() - 0.35) * 60; y += 20 + r() * 40; g.lineTo(x, y); } g.stroke();
      }
      g.globalAlpha = 1;
    } else if (kind === "kraft") {
      for (let i = 0; i < 2600; i++) { g.fillStyle = r() > 0.5 ? "#fff" : "#3a220c"; g.globalAlpha = r() * 0.14; g.fillRect(r() * S, r() * S, 1 + r() * 12, 1); }
      g.globalAlpha = 1;
    }
  });
}

export const wrapMaterial = (wrap: Appearance["wrap"], color: string) => once(`wrap:${wrap}:${color}`, () => {
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.6, envMapIntensity: 0.9 });
  if (["stripes", "tartan", "dots", "snowflakes", "stars", "marble", "kraft"].includes(wrap)) { m.map = pattern(wrap, color); m.color.set("#ffffff"); }
  switch (wrap) {
    case "matte": m.roughness = 0.85; break;
    case "satin": m.roughness = 0.3; m.clearcoat = 0.55; m.clearcoatRoughness = 0.25; break;
    case "foil": m.metalness = 0.95; m.roughness = 0.2; m.color.lerp(new THREE.Color("#ffffff"), 0.12); break;
    case "holographic": m.metalness = 0.85; m.roughness = 0.14; m.iridescence = 1; m.iridescenceIOR = 1.9; m.iridescenceThicknessMinimum = 180; m.iridescenceThicknessMaximum = 620; m.color.lerp(new THREE.Color("#ffffff"), 0.45); break;
    case "velvet": m.roughness = 1; m.sheen = 1; m.sheenRoughness = 0.35; m.sheenColor.set(shade(color, 0.15)); m.envMapIntensity = 0.4; break;
    case "stars": m.roughness = 0.4; m.clearcoat = 0.4; break;
    case "marble": m.roughness = 0.22; m.clearcoat = 0.6; break;
    case "kraft": m.roughness = 0.95; break;
    default: m.roughness = 0.45; m.clearcoat = 0.25;
  }
  return m;
});
export const ribbonMaterial = (style: RibbonId, color: string) => once(`ribbon:${style === "twine"}:${color}`, () =>
  new THREE.MeshPhysicalMaterial(style === "twine"
    ? { color, roughness: 0.95, side: THREE.DoubleSide }
    : { color, roughness: 0.38, metalness: 0.45, sheen: 0.15, sheenRoughness: 0.4, sheenColor: new THREE.Color(color), side: THREE.DoubleSide, envMapIntensity: 0.9 }));
