import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Design } from "@/lib/design";
import type { EventId } from "@/lib/events";
import { Fairy } from "./Fairy";
import { SHELF, cork } from "./placement";
import { Tree } from "./Tree";
import { GOLDEN, canvasTexture, glowTexture, lerp, once, rng, shade } from "./util";

type P = { design: Design; count: number };

const rose = () => once("rose", () => {
  const petals: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 15; i++) {
    const k = i / 15, g = new THREE.SphereGeometry(0.035 + k * 0.075, 7, 5, -0.95, 1.9, 0.35, 1.25).toNonIndexed();
    g.scale(1, 1.15 - k * 0.35, 1).rotateX(k * 0.55).translate(0, 0.02 - k * 0.03, k * 0.012).rotateY(i * GOLDEN);
    const c = new Float32Array(g.attributes.position.count * 3), p = g.attributes.position;
    for (let j = 0; j < p.count; j++) { const v = 0.22 + k * 0.4 + Math.max(0, p.getY(j)) * 4; c.set([v, v, v], j * 3); }
    g.setAttribute("color", new THREE.BufferAttribute(c, 3)); petals.push(g);
  }
  const m = mergeGeometries(petals)!; m.computeVertexNormals(); return m;
});
const leaf = () => once("leaf", () => {
  const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(0.055, 0.08, 0, 0.19); s.quadraticCurveTo(-0.055, 0.08, 0, 0);
  const g = new THREE.ShapeGeometry(s, 5), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, -Math.abs(p.getX(i)) * 0.5 + p.getY(i) ** 2 * 0.8);
  g.computeVertexNormals(); return g;
});

/** Roses and leaves clustered along a curve. */
function Garland({ at, colors, thickness = 0.16, roses = 180 }: { at: (t: number) => THREE.Vector3; colors: string[]; thickness?: number; roses?: number }) {
  const a = useRef<THREE.InstancedMesh>(null), b = useRef<THREE.InstancedMesh>(null);
  const leaves = Math.round(roses * 2.6);
  useLayoutEffect(() => {
    const r = rng(21), d = new THREE.Object3D(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0), out = new THREE.Vector3();
    const put = (m: THREE.InstancedMesh, i: number, n: number, far: number, scale: number) => {
      const p = at((i + r() * 0.8) / n), z = r() * 2 - 1, th = r() * 6.28, q = Math.sqrt(1 - z * z);
      out.set(q * Math.cos(th), q * Math.sin(th), z * 0.9 + 0.25).normalize();
      d.position.copy(p).addScaledVector(out, thickness * far); d.quaternion.setFromUnitVectors(up, out); d.rotateY(r() * 6.28); d.scale.setScalar(scale * (0.65 + r() * 0.65)); d.updateMatrix(); m.setMatrixAt(i, d.matrix);
    };
    for (let i = 0; i < roses; i++) { put(a.current!, i, roses, 0.75, 1.12); c.set(colors[Math.floor(r() * colors.length)]).multiplyScalar(0.8 + r() * 0.4); a.current!.setColorAt(i, c); }
    for (let i = 0; i < leaves; i++) { put(b.current!, i, leaves, 0.62, 1.15); c.set("#2c5138").multiplyScalar(0.55 + r() * 0.8); b.current!.setColorAt(i, c); }
    for (const m of [a.current!, b.current!]) { m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; }
  }, [at, colors, roses, leaves, thickness]);
  return (
    <>
      <instancedMesh ref={a} args={[rose(), undefined, roses]} frustumCulled={false} castShadow>
        <meshPhysicalMaterial vertexColors roughness={0.7} sheen={0.25} sheenColor="#ffb9b9" side={THREE.DoubleSide} envMapIntensity={0.7} />
      </instancedMesh>
      <instancedMesh ref={b} args={[leaf(), undefined, leaves]} frustumCulled={false}>
        <meshStandardMaterial roughness={0.6} side={THREE.DoubleSide} />
      </instancedMesh>
    </>
  );
}

function Heart({ design }: P) {
  const at = useMemo(() => (t: number) => {
    const a = t * Math.PI * 2, k = 0.082;
    return new THREE.Vector3(16 * Math.sin(a) ** 3 * k, 2.12 + (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) * k, 0);
  }, []);
  const colors = useMemo(() => [design.tint, shade(design.tint, -0.25), shade(design.tint, 0.35)], [design.tint]);
  const bulbs = useMemo(() => { const r = rng(2); return Array.from({ length: Math.round(40 + design.lights.amount * 90) }, (_, i, ) => at(i * 0.618).add(new THREE.Vector3((r() - 0.5) * 0.34, (r() - 0.5) * 0.34, 0.12 + r() * 0.12))); }, [at, design.lights.amount]);
  return (
    <group>
      <Garland at={at} colors={colors} roses={230} thickness={0.17} />
      <Fairy points={bulbs} lights={design.lights} size={0.8} />
      <mesh position={[0, 0.4, 0]} castShadow><cylinderGeometry args={[0.035, 0.05, 0.85, 10]} /><meshStandardMaterial color="#6b4a24" metalness={0.8} roughness={0.35} /></mesh>
      <mesh position={[0, 0.04, 0]} castShadow receiveShadow><cylinderGeometry args={[0.5, 0.56, 0.08, 40]} /><meshStandardMaterial color="#8a5b2c" metalness={0.8} roughness={0.3} /></mesh>
      <sprite position={[0, 2.1, -0.3]} scale={5}><spriteMaterial map={glowTexture()} color={design.tint} opacity={0.2} transparent depthWrite={false} blending={THREE.AdditiveBlending} /></sprite>
      <pointLight position={[0, 2, 1.4]} intensity={3 * design.lights.amount} distance={5} color="#ffd2b0" />
    </group>
  );
}

function Flames({ points, size = 0.16 }: { points: THREE.Vector3[]; size?: number }) {
  const refs = useRef<(THREE.Sprite | null)[]>([]);
  const mat = useMemo(() => new THREE.SpriteMaterial({ map: once("flame", () => canvasTexture(64, 128, (g) => {
    const r = g.createRadialGradient(32, 88, 2, 32, 74, 52);
    r.addColorStop(0, "rgba(255,255,240,1)"); r.addColorStop(0.28, "rgba(255,214,120,.95)"); r.addColorStop(0.6, "rgba(255,120,30,.45)"); r.addColorStop(1, "rgba(255,80,0,0)");
    g.fillStyle = r; g.beginPath(); g.moveTo(32, 4); g.bezierCurveTo(62, 60, 60, 118, 32, 122); g.bezierCurveTo(4, 118, 2, 60, 32, 4); g.fill();
  }, false)), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), []);
  useFrame(({ clock }) => refs.current.forEach((s, i) => s?.scale.set(size * 0.55 * (1 + Math.sin(clock.elapsedTime * 9 + i * 2) * 0.06), size * (1.1 + Math.sin(clock.elapsedTime * 11 + i * 1.7) * 0.09), 1)));
  return <>{points.map((p, i) => <group key={i} position={p}>
    <sprite ref={(s) => { refs.current[i] = s; }} material={mat} position={[0, size * 0.42, 0]} />
    <sprite scale={size * 4}><spriteMaterial map={glowTexture()} color="#ff9c40" opacity={0.35} transparent depthWrite={false} blending={THREE.AdditiveBlending} /></sprite>
  </group>)}</>;
}
export { Flames };

function Cake({ design }: P) {
  const cream = "#f4e7d3", tiers = [[1.05, 0.62, 0.32], [0.76, 0.56, 0.94], [0.48, 0.48, 1.5]] as const;
  const pearls = useRef<THREE.InstancedMesh>(null);
  const spots = useMemo(() => tiers.flatMap(([r, h, y]) => { const n = Math.round(r * 46); return Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 6.283) * r, y + 0.02, Math.sin((i / n) * 6.283) * r, h] as const); }), []); // eslint-disable-line
  useLayoutEffect(() => { const d = new THREE.Object3D(); spots.forEach(([x, y, z], i) => { d.position.set(x, y, z); d.updateMatrix(); pearls.current!.setMatrixAt(i, d.matrix); }); pearls.current!.instanceMatrix.needsUpdate = true; }, [spots]);
  const drips = useMemo(() => {
    const r = rng(8);
    return mergeGeometries(tiers.flatMap(([R, h, y]) => {
      const n = Math.round(R * 22), top = y + h;
      return [new THREE.CylinderGeometry(R + 0.012, R + 0.022, 0.06, 48).toNonIndexed().translate(0, top, 0), ...Array.from({ length: n }, (_, i) => {
        const a = (i / n) * 6.283, l = 0.08 + r() * 0.17;
        return new THREE.CapsuleGeometry(0.052, l, 4, 8).toNonIndexed().translate(Math.cos(a) * (R - 0.018), top - l / 2, Math.sin(a) * (R - 0.018));
      })];
    }))!;
  }, []); // eslint-disable-line
  const candles = useMemo(() => Array.from({ length: 7 }, (_, i) => i === 6 ? new THREE.Vector3(0, 1.98, 0) : new THREE.Vector3(Math.cos(i * 1.047) * 0.3, 1.98, Math.sin(i * 1.047) * 0.3)), []);
  const balloons = useRef<THREE.Group>(null);
  useFrame(({ clock }) => balloons.current?.children.forEach((b, i) => { b.position.y = Math.sin(clock.elapsedTime * 0.7 + i * 1.3) * 0.06; b.rotation.z = Math.sin(clock.elapsedTime * 0.5 + i) * 0.04; }));
  const cols = [design.tint, ...design.ornaments.colors];
  const bunting = useMemo(() => Array.from({ length: 17 }, (_, i) => { const t = i / 16; return new THREE.Vector3(lerp(-2.6, 2.6, t), 3.75 - Math.sin(t * Math.PI) * 0.55, -1.5); }), []);
  const bulbs = useMemo(() => Array.from({ length: Math.round(16 + design.lights.amount * 30) }, (_, i, ) => { const n = 16 + design.lights.amount * 30, t = i / n; return new THREE.Vector3(lerp(-2.7, 2.7, t), 4.05 - Math.sin(t * Math.PI) * 0.7, -1.55); }), [design.lights.amount]);
  const flag = useMemo(() => { const s = new THREE.Shape(); s.moveTo(-0.15, 0); s.lineTo(0.15, 0); s.lineTo(0, -0.34); return new THREE.ShapeGeometry(s); }, []);
  return (
    <group>
      <mesh position={[0, 0.27, 0]} castShadow receiveShadow><cylinderGeometry args={[1.28, 1.28, 0.05, 56]} /><meshPhysicalMaterial color="#e6d9c4" roughness={0.12} clearcoat={1} /></mesh>
      <mesh position={[0, 0.13, 0]} castShadow><cylinderGeometry args={[0.28, 0.56, 0.26, 40]} /><meshPhysicalMaterial color="#e6d9c4" roughness={0.12} clearcoat={1} /></mesh>
      {tiers.map(([r, h, y], i) => <mesh key={r} position={[0, y + h / 2, 0]} castShadow receiveShadow><cylinderGeometry args={[r, r, h, 56]} /><meshPhysicalMaterial color={i === 1 ? shade(design.tint, 0.55) : cream} roughness={0.55} sheen={0.4} /></mesh>)}
      <mesh geometry={drips} castShadow><meshPhysicalMaterial color={design.tint} roughness={0.22} clearcoat={0.7} /></mesh>
      <instancedMesh ref={pearls} args={[undefined, undefined, spots.length]}><sphereGeometry args={[0.038, 10, 8]} /><meshPhysicalMaterial color="#fffaf0" roughness={0.25} clearcoat={0.6} /></instancedMesh>
      {candles.map((p, i) => <mesh key={i} position={[p.x, p.y + 0.14, p.z]}><cylinderGeometry args={[0.022, 0.022, 0.3, 10]} /><meshStandardMaterial color={cols[i % cols.length]} roughness={0.5} /></mesh>)}
      <Flames points={candles.map((c) => c.clone().setY(c.y + 0.31))} />
      <pointLight position={[0, 2.6, 0.3]} color="#ffb060" intensity={7} distance={6} />
      <group ref={balloons}>
        {[[-1.75, 2.7, -0.9], [-2.15, 3.15, -1.2], [-1.45, 3.3, -1.3], [1.75, 2.85, -0.9], [2.15, 3.3, -1.2], [1.4, 3.4, -1.3]].map(([x, y, z], i) => (
          <group key={i}><group position={[x, y, z]}>
            <mesh scale={[1, 1.2, 1]}><sphereGeometry args={[0.33, 28, 22]} /><meshPhysicalMaterial color={cols[i % cols.length]} roughness={0.12} metalness={i % 3 === 0 ? 0.8 : 0} clearcoat={1} envMapIntensity={1.4} /></mesh>
            <mesh position={[0, -0.42, 0]}><coneGeometry args={[0.04, 0.06, 8]} /><meshStandardMaterial color={cols[i % cols.length]} /></mesh>
            <mesh position={[0, -(y + 0.42) / 2 - 0.2, 0]}><cylinderGeometry args={[0.004, 0.004, y - 0.4, 4]} /><meshBasicMaterial color="#cbbfa8" /></mesh>
          </group></group>
        ))}
      </group>
      {bunting.map((p, i) => <mesh key={i} geometry={flag} position={p} rotation={[0.08, 0, Math.cos((i / 16) * Math.PI) * -0.25]}><meshStandardMaterial color={cols[i % cols.length]} roughness={0.8} side={THREE.DoubleSide} /></mesh>)}
      <Fairy points={bulbs} lights={design.lights} size={1.2} />
    </group>
  );
}

function Jar({ design, count }: P) {
  const profile = useMemo(() => [[0, 0.05], [0.82, 0.05], [0.95, 0.16], [0.98, 0.4], [0.98, 2.05], [0.9, 2.35], [0.68, 2.55], [0.66, 2.72], [0.74, 2.78]].map(([x, y]) => new THREE.Vector2(x, y)), []);
  const lid = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    const m = lid.current; if (!m) return;
    const k = THREE.MathUtils.damp(m.userData.k ?? 0, cork.open, 9, Math.min(dt, 0.1)); m.userData.k = k;
    m.position.set(k * 1.25, 2.93 + Math.sin(k * Math.PI * 0.5) * 0.75, 0); m.rotation.z = -k * 0.75;
  });
  const glass = useMemo(() => new THREE.LatheGeometry(new THREE.SplineCurve(profile).getPoints(60), 64), [profile]);
  const base = useMemo(() => { const r = rng(17); return Array.from({ length: 160 }, () => ({ a: r() * 6.28, r: Math.sqrt(r()) * 0.76, y: 0.35 + r() * 1.85, s: 0.4 + r(), p: r() * 6.28 })); }, []);
  const shown = Math.min(150, Math.max(count, 1));
  const geo = useMemo(() => new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(shown * 3), 3)), [shown]);
  useEffect(() => () => geo.dispose(), [geo]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime, a = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < shown; i++) { const b = base[i], w = b.a + t * 0.12 * b.s; a.setXYZ(i, Math.cos(w) * b.r, b.y + Math.sin(t * 0.5 * b.s + b.p) * 0.13, Math.sin(w) * b.r); }
    a.needsUpdate = true;
  });
  const ring = useMemo(() => Array.from({ length: Math.round(20 + design.lights.amount * 40) }, (_, i, ) => { const n = 20 + design.lights.amount * 40, a = (i / n) * 6.283 * 2; return new THREE.Vector3(Math.cos(a) * 1.03, 0.12 + (i / n) * 0.22 + Math.sin(a * 3) * 0.05, Math.sin(a) * 1.03); }), [design.lights.amount]);
  return (
    <group>
      <points geometry={geo} frustumCulled={false}><pointsMaterial map={glowTexture()} color={shade(design.tint, 0.45)} size={1.5} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} /></points>
      <mesh geometry={glass} renderOrder={2}><meshPhysicalMaterial color="#dcebff" transparent opacity={0.16} roughness={0.03} metalness={0.1} envMapIntensity={3} clearcoat={1} side={THREE.DoubleSide} depthWrite={false} /></mesh>
      <mesh geometry={glass} scale={1.004} renderOrder={2}>
        <shaderMaterial transparent depthWrite={false} blending={THREE.AdditiveBlending} vertexShader="varying float f; void main(){ vec3 n = normalize(normalMatrix*normal); vec4 p = modelViewMatrix*vec4(position,1.); f = pow(1.-abs(dot(n, normalize(-p.xyz))), 3.); gl_Position = projectionMatrix*p; }" fragmentShader="varying float f; void main(){ gl_FragColor = vec4(vec3(.75,.88,1.)*f*.75, 1.); }" />
      </mesh>
      <mesh ref={lid} position={[0, 2.93, 0]}><cylinderGeometry args={[0.72, 0.62, 0.42, 40]} /><meshStandardMaterial color="#a97c4c" roughness={0.95} /></mesh>
      <mesh position={[0, 2.62, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.7, 0.028, 10, 60]} /><meshStandardMaterial color={design.tint} roughness={0.6} /></mesh>
      <Fairy points={ring} lights={design.lights} size={0.7} />
      <pointLight position={[0, 1.2, 0]} color={design.tint} intensity={4 + Math.min(10, shown * 0.6)} distance={6} />
    </group>
  );
}

function Arch({ design }: P) {
  const at = useMemo(() => (t: number) => {
    const w = 1.5, h = 2.15, half = (Math.PI * w) / 2, total = h * 2 + half * 2; let d = t * total;
    if (d < h) return new THREE.Vector3(-w, d, 0);
    d -= h; if (d < half * 2) { const a = Math.PI - d / w; return new THREE.Vector3(Math.cos(a) * w, h + Math.sin(a) * w, 0); }
    return new THREE.Vector3(w, h - (d - half * 2), 0);
  }, []);
  const colors = useMemo(() => [design.tint, shade(design.tint, 0.4), "#f2d9cf", shade(design.tint, -0.12)], [design.tint]);
  const bulbs = useMemo(() => {
    const out: THREE.Vector3[] = [], cols = 13, r = rng(4), rows = Math.round(6 + design.lights.amount * 11);
    for (let c = 0; c < cols; c++) { const x = lerp(-1.25, 1.25, c / (cols - 1)), top = 2.15 + Math.sqrt(1.5 ** 2 - x * x) - 0.15, len = 1.1 + r() * 1.2; for (let i = 0; i < rows; i++) out.push(new THREE.Vector3(x, top - (i / rows) * len, -0.05)); }
    return out;
  }, [design.lights.amount]);
  return (
    <group>
      <Garland at={at} colors={colors} roses={260} thickness={0.2} />
      <Fairy points={bulbs} lights={design.lights} size={0.75} />
      {[-1.5, 1.5].map((x) => <mesh key={x} position={[x, 0.08, 0]} castShadow receiveShadow><cylinderGeometry args={[0.3, 0.36, 0.16, 32]} /><meshStandardMaterial color="#cfc6b4" roughness={0.5} /></mesh>)}
      {([[-0.17, "#f0e7d8"], [0.17, "#1c2030"]] as const).map(([x, c]) => (
        <group key={x} position={[x, 0.1, 0]} rotation={[0, 0, x > 0 ? 0.05 : -0.05]}>
          <mesh position={[0, 0.3, 0]} castShadow><coneGeometry args={[x < 0 ? 0.24 : 0.14, 0.62, 28]} /><meshPhysicalMaterial color={c} roughness={0.45} clearcoat={0.5} /></mesh>
          <mesh position={[0, 0.68, 0]} castShadow><sphereGeometry args={[0.1, 20, 16]} /><meshStandardMaterial color="#c99b78" roughness={0.6} /></mesh>
        </group>
      ))}
      <mesh position={[0, 0.05, 0]} receiveShadow castShadow><cylinderGeometry args={[0.55, 0.62, 0.1, 40]} /><meshPhysicalMaterial color="#eee5d6" roughness={0.35} clearcoat={0.5} /></mesh>
      <pointLight position={[0, 2.4, 0.9]} color={design.lights.colors[0]} intensity={7 * design.lights.amount} distance={6} />
    </group>
  );
}

const wood = (tone: string) => once(`wood:${tone}`, () => canvasTexture(512, 512, (g) => {
  const r = rng(6); g.fillStyle = tone; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i++) { g.strokeStyle = r() > 0.5 ? "#000" : "#ffdfb0"; g.globalAlpha = 0.03 + r() * 0.09; g.lineWidth = 0.6 + r() * 2.4; const y = r() * 512; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(160, y + r() * 16 - 8, 340, y + r() * 16 - 8, 512, y); g.stroke(); }
}));

function Wall({ design }: P) {
  const { rows, w, bottom, step } = SHELF, W = w + 0.3, H = bottom + rows * step + 0.1;
  const tex = wood("#5b3a22");
  const bulbs = useMemo(() => Array.from({ length: rows }, (_, r) => Array.from({ length: Math.round(8 + design.lights.amount * 16) }, (_, i, ) => { const n = 7 + design.lights.amount * 16, t = i / n; return new THREE.Vector3(lerp(-W / 2 + 0.1, W / 2 - 0.1, t), bottom + (r + 1) * step - 0.09 - Math.sin(((t * 4) % 1) * Math.PI) * 0.07, 0.02); })).flat(), [rows, W, bottom, step, design.lights.amount]);
  const mat = <meshStandardMaterial map={tex} roughness={0.65} />;
  return (
    <group>
      <mesh position={[0, H / 2, -0.72]} receiveShadow><boxGeometry args={[W, H, 0.05]} /><meshStandardMaterial color={shade(design.tint, -0.45)} roughness={0.9} /></mesh>
      {[-W / 2, W / 2].map((x) => <mesh key={x} position={[x, H / 2, -0.37]} castShadow receiveShadow><boxGeometry args={[0.09, H, 0.74]} />{mat}</mesh>)}
      {Array.from({ length: rows + 1 }, (_, i) => <mesh key={i} position={[0, bottom + i * step - 0.035, -0.36]} castShadow receiveShadow><boxGeometry args={[W, 0.07, 0.76]} />{mat}</mesh>)}
      <mesh position={[0, bottom / 2 - 0.03, -0.38]} castShadow receiveShadow><boxGeometry args={[W - 0.05, bottom - 0.08, 0.7]} />{mat}</mesh>
      {[-0.83, 0.83].map((x) => <group key={x} position={[x, bottom / 2 - 0.03, -0.02]}><mesh><boxGeometry args={[1.55, bottom - 0.2, 0.03]} /><meshStandardMaterial map={tex} color="#c9a789" roughness={0.6} /></mesh><mesh position={[0, 0, 0.03]}><sphereGeometry args={[0.035, 14, 10]} /><meshStandardMaterial color="#d2a24a" metalness={0.9} roughness={0.25} /></mesh></group>)}
      <Fairy points={bulbs} lights={design.lights} size={0.75} />
      {/* A plant and two frames on top keep the shelf from looking bare. */}
      <group position={[-1.2, H + 0.02, -0.36]}>
        <mesh position={[0, 0.14, 0]} castShadow><cylinderGeometry args={[0.17, 0.12, 0.28, 24]} /><meshStandardMaterial color="#b4683f" roughness={0.8} /></mesh>
        {Array.from({ length: 26 }, (_, i) => <mesh key={i} geometry={leaf()} position={[0, 0.26, 0]} rotation={[0.35 + (i % 5) * 0.27, i * GOLDEN, 0, "YXZ"]} scale={2 + (i % 4) * 0.45}><meshStandardMaterial color={i % 2 ? "#3f6b45" : "#5d8a55"} side={THREE.DoubleSide} roughness={0.6} /></mesh>)}
      </group>
      {([[0.35, 0.5, 0.62], [1.05, 0.62, 0.46]] as const).map(([x, fw, fh], i) => <group key={x} position={[x, H + fh / 2 + 0.02, -0.42]} rotation={[-0.12, i ? -0.18 : 0.1, 0]}>
        <mesh castShadow><boxGeometry args={[fw, fh, 0.04]} /><meshStandardMaterial color="#c79a4b" metalness={0.8} roughness={0.35} /></mesh>
        <mesh position={[0, 0, 0.022]}><planeGeometry args={[fw - 0.1, fh - 0.1]} /><meshStandardMaterial map={once(`photo${i}`, () => canvasTexture(128, 128, (g) => { const k = g.createLinearGradient(0, 0, 0, 128); k.addColorStop(0, i ? "#f0b27a" : "#7fa6c9"); k.addColorStop(1, i ? "#8f4a5e" : "#e8d7b0"); g.fillStyle = k; g.fillRect(0, 0, 128, 128); g.fillStyle = "rgba(20,20,40,.75)"; g.beginPath(); g.moveTo(0, 128); g.lineTo(40, 70); g.lineTo(70, 100); g.lineTo(100, 60); g.lineTo(128, 96); g.lineTo(128, 128); g.fill(); }, false))} /></mesh>
      </group>)}
      <pointLight position={[0, 2.6, 1.6]} color={design.lights.colors[0]} intensity={9 * design.lights.amount} distance={6} />
    </group>
  );
}

function Books({ design }: P) {
  const cols = [design.tint, "#7a2433", shade(design.tint, 0.3), "#c9862b", "#24483b"];
  const books = [[2.1, 1.5, 0.42, 0.06], [1.95, 1.42, 0.36, -0.2], [1.85, 1.3, 0.46, 0.16], [1.65, 1.2, 0.34, -0.1], [1.5, 1.12, 0.4, 0.28]] as const;
  let y = 0;
  const tassel = useRef<THREE.Group>(null);
  useFrame(({ clock }) => { if (tassel.current) tassel.current.rotation.z = Math.sin(clock.elapsedTime * 1.1) * 0.06; });
  const H = books.reduce((a, b) => a + b[2], 0);
  const bulbs = useMemo(() => { const n = Math.round(30 + design.lights.amount * 70); return Array.from({ length: n }, (_, i) => { const t = i / n, a = t * 6.283 * 3.2; return new THREE.Vector3(Math.cos(a) * 1.28, 0.1 + t * 2, Math.sin(a) * 1.05); }); }, [design.lights.amount]);
  const cloth = <meshPhysicalMaterial color="#14161f" roughness={0.75} sheen={0.8} sheenColor="#5b6484" />;
  return (
    <group>
      {books.map(([w, d, h, r], i) => {
        const at = y + h / 2; y += h;
        return <group key={i} position={[0, at, 0]} rotation={[0, r, 0]}>
          <mesh castShadow receiveShadow><boxGeometry args={[w - 0.08, h - 0.07, d - 0.08]} /><meshStandardMaterial color="#e9dcc0" roughness={0.95} map={once("pages", () => canvasTexture(8, 128, (g) => { g.fillStyle = "#fff"; g.fillRect(0, 0, 8, 128); g.fillStyle = "#b7a480"; for (let k = 0; k < 128; k += 4) g.fillRect(0, k, 8, 1); }))} /></mesh>
          {[1, -1].map((s) => <mesh key={s} position={[0, (s * (h - 0.045)) / 2, 0]} castShadow receiveShadow><boxGeometry args={[w, 0.045, d]} /><meshStandardMaterial color={cols[i]} roughness={0.55} /></mesh>)}
          <mesh position={[0, 0, d / 2 - 0.01]} castShadow><boxGeometry args={[w, h, 0.05]} /><meshStandardMaterial color={cols[i]} roughness={0.55} /></mesh>
          {[-0.36, 0.36].map((x) => <mesh key={x} position={[x * w, 0, d / 2 + 0.018]}><boxGeometry args={[0.035, h * 0.94, 0.01]} /><meshStandardMaterial color="#d2a24a" metalness={0.9} roughness={0.3} /></mesh>)}
          <mesh position={[0, 0, d / 2 + 0.018]}><boxGeometry args={[w * 0.4, h * 0.2, 0.008]} /><meshStandardMaterial color="#d2a24a" metalness={0.9} roughness={0.3} /></mesh>
        </group>;
      })}
      <group position={[0, H, 0]} rotation={[0.1, 0.5, -0.07]}>
        <mesh position={[0, 0.2, 0]} castShadow><cylinderGeometry args={[0.46, 0.5, 0.4, 40]} />{cloth}</mesh>
        <mesh position={[0, 0.43, 0]} castShadow><boxGeometry args={[1.5, 0.05, 1.5]} />{cloth}</mesh>
        <mesh position={[0, 0.47, 0]}><sphereGeometry args={[0.05, 16, 10]} /><meshStandardMaterial color="#d2a24a" metalness={0.7} roughness={0.35} /></mesh>
        <mesh position={[0.37, 0.468, 0.37]} rotation={[0, -Math.PI / 4, 0]}><boxGeometry args={[1.05, 0.014, 0.022]} /><meshStandardMaterial color="#d2a24a" roughness={0.6} /></mesh>
        <group position={[0.75, 0.47, 0.75]} ref={tassel}>
          <mesh position={[0, -0.18, 0]}><cylinderGeometry args={[0.011, 0.011, 0.36, 6]} /><meshStandardMaterial color="#d2a24a" roughness={0.6} /></mesh>
          <mesh position={[0, -0.5, 0]}><coneGeometry args={[0.06, 0.32, 12]} /><meshStandardMaterial color="#d2a24a" roughness={0.75} /></mesh>
        </group>
      </group>
      <Fairy points={bulbs} lights={design.lights} size={0.75} />
      <pointLight position={[0.5, 3.4, 1.8]} color="#ffd9a0" intensity={8} distance={6} />
    </group>
  );
}

function Trunk({ design }: P) {
  const leather = useMemo(() => new THREE.MeshPhysicalMaterial({ color: shade(design.tint, -0.3), roughness: 0.55, clearcoat: 0.25 }), [design.tint]);
  useEffect(() => () => leather.dispose(), [leather]);
  const box = useMemo(() => new RoundedBoxGeometry(2.3, 1.05, 1.35, 4, 0.07), []);
  const brass = <meshStandardMaterial color="#c9973f" metalness={0.9} roughness={0.28} />;
  const planes = useRef<THREE.Group>(null);
  useFrame(({ clock }) => planes.current?.children.forEach((p, i) => {
    const a = clock.elapsedTime * (0.22 + i * 0.03) + i * 2.1, r = 1.9 + i * 0.35;
    p.position.set(Math.cos(a) * r, 2.5 + i * 0.45 + Math.sin(a * 2) * 0.2, Math.sin(a) * r * 0.7); p.rotation.set(Math.cos(a * 2) * 0.12, -a, 0.2);
  }));
  const paper = useMemo(() => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0.3, 0.2, 0.05, -0.2, 0.02, 0, -0.2, 0, 0, 0.3, -0.02, 0, -0.2, -0.2, 0.05, -0.2, 0, 0, 0.3, 0.02, 0, -0.2, 0, -0.09, -0.2, 0, 0, 0.3, 0, -0.09, -0.2, -0.02, 0, -0.2], 3)); g.computeVertexNormals(); return g; }, []);
  const bulbs = useMemo(() => { const r = rng(3); return Array.from({ length: Math.round(20 + design.lights.amount * 60) }, () => new THREE.Vector3((r() - 0.5) * 1.9, 1.1 + r() * 0.28, (r() - 0.5) * 1.0)); }, [design.lights.amount]);
  const sticker = (i: number) => once(`sticker${i}`, () => canvasTexture(128, 128, (g) => {
    const c = ["#d9a441", "#cf3a2e", "#e9e2d5", "#7fa6c9"][i]; g.fillStyle = c; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill(); g.strokeStyle = "rgba(20,20,30,.75)"; g.lineWidth = 4; g.beginPath(); g.arc(64, 64, 48, 0, 7); g.stroke();
    g.beginPath(); if (i % 2) { g.moveTo(24, 84); g.lineTo(52, 42); g.lineTo(72, 72); g.lineTo(84, 56); g.lineTo(104, 84); } else { g.arc(64, 64, 20, 0, 7); g.moveTo(16, 64); g.lineTo(112, 64); g.moveTo(64, 16); g.lineTo(64, 112); } g.stroke();
  }, false));
  return (
    <group>
      <mesh geometry={box} material={leather} position={[0, 0.56, 0]} castShadow receiveShadow />
      {[-0.7, 0.7].map((x) => <mesh key={x} position={[x, 0.56, 0]}><boxGeometry args={[0.14, 1.07, 1.38]} /><meshStandardMaterial color="#6b4326" roughness={0.6} /></mesh>)}
      {[-1.1, 1.1].flatMap((x) => [0.12, 1.0].map((y) => <mesh key={`${x}${y}`} position={[x, y, 0.62]}><boxGeometry args={[0.17, 0.17, 0.17]} />{brass}</mesh>))}
      <mesh position={[0, 0.96, 0.69]}><boxGeometry args={[0.26, 0.2, 0.05]} />{brass}</mesh>
      <mesh position={[0, 1.092, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[2.1, 1.15]} /><meshBasicMaterial color="#ffb765" toneMapped={false} transparent opacity={0.75} /></mesh>
      <group position={[0, 1.08, -0.66]} rotation={[-1.05, 0, 0]}>
        <mesh geometry={box} material={leather} scale={[1, 0.36, 1]} position={[0, 0.2, 0.67]} castShadow />
        <mesh position={[0, 0.005, 0.67]} rotation={[Math.PI / 2, 0, 0]}><planeGeometry args={[2.1, 1.15]} /><meshStandardMaterial color="#d8b98a" roughness={1} side={THREE.DoubleSide} emissive="#a35f22" emissiveIntensity={0.35} /></mesh>
      </group>
      {([[-0.3, 0.62, 0.2, 0], [0.36, 0.42, -0.25, 1], [1.02, 0.55, 0.3, 2], [-1.0, 0.45, -0.3, 3]] as const).map(([x, y, r, i]) => <mesh key={i} position={[x, y, 0.681 + (Math.abs(x) > 0.6 && Math.abs(x) < 0.8 ? 0.02 : 0)]} rotation={[0, 0, r]}><planeGeometry args={[0.34, 0.34]} /><meshStandardMaterial map={sticker(i)} transparent roughness={0.8} /></mesh>)}
      <Fairy points={bulbs} lights={design.lights} size={0.7} />
      <group ref={planes}>{[0, 1, 2].map((i) => <mesh key={i} geometry={paper}><meshStandardMaterial color="#f4efe4" side={THREE.DoubleSide} roughness={0.9} flatShading /></mesh>)}</group>
      <pointLight position={[0, 1.7, 0.2]} color="#ffb765" intensity={9} distance={5} />
    </group>
  );
}

const MAP: Record<EventId, (p: P) => React.ReactNode> = {
  christmas: Tree, valentine: Heart, birthday: Cake, newyear: Jar, anniversary: Arch, friendship: Wall, graduation: Books, farewell: Trunk,
};
export function Centrepiece({ event, ...p }: P & { event: EventId }) {
  const C = MAP[event];
  return <C {...p} />;
}
