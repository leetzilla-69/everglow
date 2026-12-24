import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Design } from "@/lib/design";
import { Fairy } from "./Fairy";
import { GOLDEN, glowTexture, lerp, once, quality, rng } from "./util";

type Shape = Design["tree"]["shape"];
export const treeHeight = (h: number) => 2.7 + h * 1.5;

function radiusAt(shape: Shape, t: number, a: number) {
  const base = 1.32;
  switch (shape) {
    case "spruce": return base * 0.68 * (1 - t) ** 0.85;
    case "layered": { const k = t * 6; return base * (1.02 * (1 - t) ** 0.9) * (0.62 + 0.5 * (1 - (k % 1))); }
    case "round": return base * 0.98 * Math.sqrt(Math.max(0, 1 - t ** 1.9)) * (0.9 + 0.1 * Math.sin(t * 9));
    case "spiral": { const ph = (((a / (Math.PI * 2) - t * 4.5) % 1) + 1) % 1; return base * (1 - t) ** 0.85 * (0.5 + 0.55 * Math.sin(ph * Math.PI) ** 0.6); }
    default: return base * (1 - t) ** 0.88;
  }
}

/** A twig with needles; thousands of these make the tree. */
const sprig = () => once("sprig", () => {
  const r = rng(3), pos: number[] = [], nor: number[] = [], col: number[] = [];
  const N = 28, L = 0.34;
  for (let i = 0; i < N; i++) {
    const t = i / N, a = i * GOLDEN, len = 0.115 * (1 - t * 0.55) * (0.8 + r() * 0.4), y = t * L;
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), dir = out.clone().multiplyScalar(0.8).setY(0.75).normalize();
    const side = new THREE.Vector3().crossVectors(dir, out).normalize().multiplyScalar(0.0125);
    const b = new THREE.Vector3(0, y, 0), tip = b.clone().addScaledVector(dir, len);
    for (const [p, c] of [[b.clone().add(side), 0.42], [b.clone().sub(side), 0.42], [tip, 1.12]] as const) {
      pos.push(p.x, p.y, p.z); nor.push(out.x * 0.75, 0.65, out.z * 0.75); col.push(c, c, c * 0.94);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
});

const needleMaterial = () => once("needles", () => {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: "#0b1712" });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aSnow;")
      .replace("#include <color_vertex>", `#include <color_vertex>
        { vec3 up = normalize(mat3(instanceMatrix) * position + vec3(0.,.0001,0.)); float cover = aSnow * smoothstep(.05,.55, up.y * length(position) * 6. );
          vColor.rgb = mix(vColor.rgb, vec3(.86,.93,1.), clamp(cover,0.,1.)); }`);
  };
  return m;
});

/** Maps an even sequence to heights so branch density stays constant over the surface. */
function spread(shape: Shape, u: number) {
  const table = once(`spread:${shape}`, () => {
    const acc = [0];
    for (let i = 0; i < 200; i++) acc.push(acc[i] + 0.22 + (shape === "spiral" ? 1.32 * (1 - i / 200) : radiusAt(shape, i / 200, 0)));
    return acc.map((v) => v / acc[200]);
  });
  const i = Math.max(1, table.findIndex((v) => v >= u));
  return (i - 1 + (u - table[i - 1]) / (table[i] - table[i - 1])) / 200;
}

export function buildTree(shape: Shape, height: number, density: number) {
  return once(`tree:${shape}:${height.toFixed(2)}:${density.toFixed(2)}`, () => {
    const r = rng(42), H = treeHeight(height), y0 = 0.42;
    const mats: THREE.Matrix4[] = [], depth: number[] = [], jitter: number[] = [];
    const tips: { p: THREE.Vector3; a: number; t: number }[] = [];
    const branches = Math.round((190 + density * 250) * (0.8 + height * 0.35));
    const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), d = new THREE.Vector3(), sc = new THREE.Vector3();
    for (let i = 0; i < branches; i++) {
      const a = i * GOLDEN + r() * 0.3;
      let t = spread(shape, (i + 0.5) / branches) * 0.985;
      const tiers = 17; t = lerp(t, Math.round(t * tiers) / tiers, 0.4);
      const R = Math.max(0.09, radiusAt(shape, t, a) * (0.86 + r() * 0.24));
      const y = y0 + t * (H - y0), rise = lerp(-0.16, 0.75, t ** 1.4);
      const along = (k: number) => new THREE.Vector3(Math.cos(a) * R * k, y + rise * R * k - 0.13 * R * Math.sin(k * 2.2) + k ** 3 * 0.07, Math.sin(a) * R * k);
      const steps = Math.max(2, Math.round(R * 7.5));
      for (let s = 0; s <= steps; s++) {
        const k = lerp(R > 0.5 ? 0.3 : 0.05, 0.94, s / steps), p = along(k), n = along(Math.min(1.05, k + 0.06)).sub(p).normalize();
        const sides = s === steps ? [0, 0.55, -0.55] : [0.85, -0.85];
        for (const w of sides) {
          d.copy(n).applyAxisAngle(up, w + (r() - 0.5) * 0.4); d.y += (r() - 0.45) * 0.35; d.normalize();
          q.setFromUnitVectors(up, d); sc.setScalar((0.72 + r() * 0.42) * (0.7 + 0.35 * Math.min(1, R)));
          mats.push(new THREE.Matrix4().compose(p, q.clone(), sc)); depth.push(k); jitter.push(r());
        }
      }
      tips.push({ p: along(0.99), a, t });
    }
    // Leader shoots close the crown.
    for (let i = 0; i < 16; i++) {
      d.set(Math.cos(i * GOLDEN) * 0.3, 1, Math.sin(i * GOLDEN) * 0.3).normalize(); q.setFromUnitVectors(up, d);
      mats.push(new THREE.Matrix4().compose(new THREE.Vector3(0, H - 0.34 + i * 0.012, 0), q.clone(), new THREE.Vector3(0.75, 0.9, 0.75))); depth.push(1); jitter.push(r());
    }
    // Shuffled together, so drawing fewer twigs thins the tree evenly.
    for (let i = mats.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); for (const a of [mats, depth, jitter] as unknown[][]) [a[i], a[j]] = [a[j], a[i]]; }
    const surface = (t: number, a: number, k: number) => {
      const R = radiusAt(shape, t, a) * k, rise = lerp(-0.16, 0.75, t ** 1.4);
      return new THREE.Vector3(Math.cos(a) * R, y0 + t * (H - y0) + rise * R * 0.9, Math.sin(a) * R);
    };
    return { mats, depth, jitter, tips, H, surface };
  });
}

export function star5(outer: number, inner: number, depth: number, points = 5) {
  const s = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) { const a = (i * Math.PI) / points, q = i % 2 ? inner : outer; if (i) s.lineTo(Math.sin(a) * q, Math.cos(a) * q); else s.moveTo(0, outer); }
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: depth * 0.2, bevelEnabled: true, bevelSize: outer * 0.2, bevelThickness: depth, bevelOffset: -outer * 0.2, bevelSegments: 1 }).translate(0, 0, -depth * 0.1);
}
export const heartShape = (w: number) => {
  const s = new THREE.Shape();
  for (let i = 0; i <= 40; i++) {
    const t = (i / 40) * Math.PI * 2, x = (16 * Math.sin(t) ** 3 * w) / 34, y = ((13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * w) / 34;
    if (i) s.lineTo(x, y); else s.moveTo(x, y);
  }
  return s;
};

const ornamentGeometry = (kind: Design["ornaments"]["kind"]) => once(`orn:${kind}`, () => {
  switch (kind) {
    case "stars": return star5(0.115, 0.05, 0.03);
    case "hearts": return new THREE.ExtrudeGeometry(heartShape(0.2), { depth: 0.03, bevelEnabled: true, bevelSize: 0.018, bevelThickness: 0.025, bevelSegments: 3 }).translate(0, 0, -0.02);
    case "candy": {
      const pts = [new THREE.Vector3(0, -0.15, 0), new THREE.Vector3(0, 0.06, 0)];
      for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI; pts.push(new THREE.Vector3(0.05 - Math.cos(a) * 0.05, 0.08 + Math.sin(a) * 0.06, 0)); }
      const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.018, 7), c = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < c.length / 3; i++) { const w = Math.floor(i / 8 / 3 + ((i % 8) / 8)) % 2; c.set(w ? [1, 1, 1] : [2.4, 2.4, 2.4], i * 3); }
      g.setAttribute("color", new THREE.BufferAttribute(c, 3));
      return g;
    }
    case "icicles": return new THREE.ConeGeometry(0.024, 0.34, 6).rotateX(Math.PI).translate(0, -0.1, 0);
    default: {
      const ball = new THREE.SphereGeometry(0.105, 24, 18).toNonIndexed(), cap = new THREE.CylinderGeometry(0.022, 0.026, 0.035, 10).toNonIndexed().translate(0, 0.115, 0);
      return mergeGeometries([ball, cap])!;
    }
  }
});

function Ornaments({ o, tree }: { o: Design["ornaments"]; tree: ReturnType<typeof buildTree> }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const spots = useMemo(() => {
    const r = rng(9), want = Math.round((26 + o.amount * 74) * (tree.H / 3.8)), out: { p: THREE.Vector3; a: number; s: number }[] = [];
    for (let i = 0; i < want; i++) {
      const t = 1 - Math.sqrt(1 - ((i + 0.5) / want) * 0.93), a = i * GOLDEN * 1.0 + r() * 0.35, p = tree.surface(t, a, 0.98 + r() * 0.05);
      p.y -= 0.1; out.push({ p, a, s: lerp(1.2, 0.62, t) * (0.72 + r() * 0.5) });
    }
    return out;
  }, [o.amount, tree]);
  const material = useMemo(() => {
    const candy = o.kind === "candy";
    if (o.kind === "icicles") return new THREE.MeshPhysicalMaterial({ roughness: 0.06, transparent: true, opacity: 0.6, envMapIntensity: 2.2, clearcoat: 1 });
    return new THREE.MeshPhysicalMaterial(o.kind === "satin"
      ? { roughness: 0.42, metalness: 0.45, sheen: 0.4, envMapIntensity: 0.9 }
      : { roughness: candy ? 0.25 : 0.1, metalness: candy ? 0 : 0.72, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.5, vertexColors: candy });
  }, [o.kind]);
  useEffect(() => () => material.dispose(), [material]);
  useLayoutEffect(() => {
    const m = ref.current; if (!m) return;
    const d = new THREE.Object3D(), c = new THREE.Color();
    spots.forEach((s, i) => {
      d.position.copy(s.p); d.rotation.set(0, Math.PI / 2 - s.a, ((i % 5) - 2) * 0.05); d.scale.setScalar(s.s); d.updateMatrix();
      m.setMatrixAt(i, d.matrix); c.set(o.colors[i % o.colors.length]); if (o.kind === "icicles") c.lerp(new THREE.Color("#fff"), 0.7); m.setColorAt(i, c);
    });
    m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [spots, o]);
  if (o.kind === "none") return null;
  return <instancedMesh key={`${o.kind}${spots.length}`} ref={ref} args={[ornamentGeometry(o.kind), material, spots.length]} frustumCulled={false} />;
}

function Topper({ kind, y }: { kind: Design["topper"]; y: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => { if (ref.current) ref.current.rotation.y = Math.sin(clock.elapsedTime * 0.4) * 0.35; });
  const parts = useMemo(() => {
    const gold = new THREE.MeshPhysicalMaterial({ color: "#e8b75a", metalness: 0.85, roughness: 0.22, emissive: "#ff9d2e", emissiveIntensity: 0.55, envMapIntensity: 1.6, side: THREE.DoubleSide });
    const ice = new THREE.MeshPhysicalMaterial({ color: "#dff0ff", metalness: 0.3, roughness: 0.12, emissive: "#8fc4ff", emissiveIntensity: 0.6, side: THREE.DoubleSide });
    const red = new THREE.MeshPhysicalMaterial({ color: "#a3182a", roughness: 0.4, sheen: 1, sheenColor: new THREE.Color("#ff8a90"), side: THREE.DoubleSide });
    if (kind === "star") return [{ g: star5(0.3, 0.125, 0.07), m: gold, y: 0.14 }];
    if (kind === "moon") {
      const s = new THREE.Shape(); s.absarc(0, 0, 0.27, 0.5, Math.PI * 2 - 0.5, false); s.absarc(0.13, 0, 0.2, Math.PI * 2 - 0.75, 0.75, true);
      return [{ g: new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.025, curveSegments: 32 }).translate(0, 0, -0.02).rotateZ(0.35), m: gold, y: 0.2 }];
    }
    if (kind === "snowflake") {
      const bars: THREE.BufferGeometry[] = [];
      for (let k = 0; k < 6; k++) {
        const add = (l: number, x: number, y0: number, rot: number) => bars.push(new THREE.BoxGeometry(0.03, l, 0.03).translate(0, l / 2, 0).rotateZ(rot).translate(x, y0, 0).rotateZ((k * Math.PI) / 3));
        add(0.32, 0, 0, 0); for (const q of [0.14, 0.22]) { add(0.1, 0, q, 0.9); add(0.1, 0, q, -0.9); }
      }
      return [{ g: mergeGeometries(bars)!, m: ice, y: 0.18 }];
    }
    if (kind === "bow") {
      const loops: THREE.BufferGeometry[] = [];
      for (const s of [1, -1]) loops.push(new THREE.TorusGeometry(0.15, 0.05, 10, 28).scale(1.25, 0.8, 0.8).rotateZ(s * 0.3).translate(s * 0.19, 0.06, 0));
      for (const s of [1, -1]) loops.push(new THREE.BoxGeometry(0.09, 0.42, 0.02).rotateZ(s * 0.35).translate(s * 0.1, -0.2, 0.06));
      loops.push(new THREE.SphereGeometry(0.075, 16, 12));
      return [{ g: mergeGeometries(loops.map((l) => l.toNonIndexed()))!, m: red, y: 0.05 }];
    }
    if (kind === "angel") {
      const white = new THREE.MeshPhysicalMaterial({ color: "#f6efe2", roughness: 0.5, sheen: 1, emissive: "#ffcf8a", emissiveIntensity: 0.18, side: THREE.DoubleSide });
      const wing = new THREE.Shape(); wing.moveTo(0, 0); wing.bezierCurveTo(0.12, 0.26, 0.34, 0.26, 0.34, 0.12); wing.bezierCurveTo(0.3, -0.02, 0.14, -0.12, 0, -0.06);
      const w = new THREE.ShapeGeometry(wing, 16);
      return [
        { g: new THREE.ConeGeometry(0.16, 0.42, 24, 1, true), m: white, y: 0.1 },
        { g: new THREE.SphereGeometry(0.066, 20, 16).translate(0, 0.28, 0), m: new THREE.MeshStandardMaterial({ color: "#e0b48c", roughness: 0.6 }), y: 0.1 },
        { g: mergeGeometries([w.clone().rotateY(-0.35).translate(0.02, 0.12, -0.05), w.clone().scale(-1, 1, 1).rotateY(0.35).translate(-0.02, 0.12, -0.05)])!, m: white, y: 0.1 },
        { g: new THREE.TorusGeometry(0.07, 0.009, 8, 28).rotateX(1.35).translate(0, 0.39, 0), m: gold, y: 0.1 },
      ];
    }
    return [];
  }, [kind]);
  if (kind === "none") return null;
  return (
    <group position={[0, y, 0]}>
      <group ref={ref}>{parts.map((p, i) => <mesh key={i} geometry={p.g} material={p.m} position={[0, p.y, 0]} />)}</group>
      <sprite position={[0, 0.15, 0]} scale={kind === "bow" ? 0.001 : 1.7}>
        <spriteMaterial map={glowTexture()} color={kind === "snowflake" ? "#9fcaff" : "#ffb765"} opacity={0.5} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </sprite>
    </group>
  );
}

export function Tree({ design }: { design: Design }) {
  const { shape, height, density, color } = design.tree;
  const tree = useMemo(() => buildTree(shape, Math.round(height * 20) / 20, Math.round(density * 10) / 10), [shape, height, density]);
  const mesh = useRef<THREE.InstancedMesh>(null);
  useFrame(() => { if (mesh.current) mesh.current.count = Math.round(tree.mats.length * quality.twigs); });
  const geo = useMemo(() => {
    const g = sprig().clone();
    g.setAttribute("aSnow", new THREE.InstancedBufferAttribute(new Float32Array(tree.mats.length), 1));
    return g;
  }, [tree]);
  useEffect(() => () => geo.dispose(), [geo]);
  useLayoutEffect(() => {
    tree.mats.forEach((m, i) => mesh.current!.setMatrixAt(i, m));
    mesh.current!.instanceMatrix.needsUpdate = true;
  }, [tree]);
  useLayoutEffect(() => {
    const base = new THREE.Color(color), c = new THREE.Color(), hsl = { h: 0, s: 0, l: 0 }, snow = geo.attributes.aSnow as THREE.InstancedBufferAttribute;
    base.getHSL(hsl);
    tree.depth.forEach((k, i) => {
      const j = tree.jitter[i];
      c.setHSL(hsl.h + (j - 0.5) * 0.025, hsl.s * (0.9 + j * 0.2), hsl.l * (0.8 + j * 0.45)).multiplyScalar(lerp(0.22, 1.35, k ** 1.6));
      mesh.current!.setColorAt(i, c);
      snow.setX(i, design.branchSnow ** 1.3 * (0.35 + ((i * 7919) % 100) / 100) * 1.35 * (k > 0.55 ? 1 : 0.35));
    });
    mesh.current!.instanceColor!.needsUpdate = true; snow.needsUpdate = true;
  }, [tree, color, design.branchSnow, geo]);

  const bulbs = useMemo(() => {
    const n = Math.round(60 + design.lights.amount * 190), turns = 9, out: THREE.Vector3[] = [], r = rng(5);
    for (let i = 0; i < n; i++) { const t = 1 - Math.sqrt(1 - ((i + 0.5) / n) * 0.965); out.push(tree.surface(t, t * turns * Math.PI * 2 + r() * 0.2, 0.93 + r() * 0.08).add(new THREE.Vector3(0, -0.03, 0))); }
    return out;
  }, [tree, design.lights.amount]);
  const warm = design.lights.colors[0], on = design.lights.pattern !== "off";
  return (
    <group>
      <mesh position={[0, tree.H * 0.45, 0]} castShadow>
        <cylinderGeometry args={[0.02, 0.1, tree.H * 0.9, 10]} /><meshStandardMaterial color="#2e1c10" roughness={1} />
      </mesh>
      <instancedMesh key={tree.mats.length} ref={mesh} args={[geo, needleMaterial(), tree.mats.length]} frustumCulled={false} receiveShadow />
      {/* Stands in for thousands of needles in the shadow pass. */}
      <mesh position={[0, tree.H * 0.5 + 0.2, 0]} castShadow>
        <coneGeometry args={[shape === "spruce" ? 0.7 : 1.05, tree.H * 0.86, 18]} /><meshBasicMaterial colorWrite={false} depthWrite={false} />
      </mesh>
      <mesh position={[0, 0.13, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.27, 0.2, 0.27, 28]} /><meshStandardMaterial color="#8a5b2c" metalness={0.75} roughness={0.35} />
      </mesh>
      <Ornaments o={design.ornaments} tree={tree} />
      <Fairy points={bulbs} lights={design.lights} size={1.3} />
      {on && [0.7, 3.6].map((a, i) => (
        <pointLight key={a} position={[Math.cos(a) * 1.7, 0.9 + i * 0.75, Math.sin(a) * 1.7]} color={design.lights.colors[i % design.lights.colors.length] ?? warm} intensity={2.2 * design.lights.amount} distance={3.6} />
      ))}
      <Topper kind={design.topper} y={tree.H} />
    </group>
  );
}
