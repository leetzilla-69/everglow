import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Appearance } from "@/lib/design";
import type { EventId } from "@/lib/events";
import type { StageGift } from "@/lib/types";
import { giftHeight, giftMerged, giftParts, ribbonMaterial, wrapMaterial } from "./gift-geometry";
import { JAR_TOP, cork, placeFor } from "./placement";
import { canvasTexture, clamp01, glowTexture, lerp, once, outBack, reducedMotion, smooth } from "./util";

const blob = () => once("blob", () => canvasTexture(64, 64, (g) => {
  const r = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  r.addColorStop(0, "rgba(0,0,0,.75)"); r.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
}, false));
const blobMaterial = () => once("blobMat", () => new THREE.MeshBasicMaterial({ map: blob(), transparent: true, depthWrite: false, opacity: 0.8 }));
const plane = () => once("plane", () => new THREE.PlaneGeometry(1, 1));

function tagTexture(name: string) {
  return once(`tag:${name}`, () => canvasTexture(256, 96, (g) => {
    g.fillStyle = "#f3ead8"; g.beginPath(); g.moveTo(26, 0); g.lineTo(256, 0); g.lineTo(256, 96); g.lineTo(26, 96); g.lineTo(0, 48); g.fill();
    g.fillStyle = "#3a2a1c"; g.textAlign = "center"; g.textBaseline = "middle";
    let size = 46;
    do g.font = `600 ${size--}px "Brygada 1918 Variable", serif`; while (g.measureText(name).width > 200 && size > 16);
    g.fillText(name, 138, 50, 206);
  }, false));
}

/** A wrapped gift at rest. */
export function RestingGift({ gift, event, hidden, onPick }: { gift: StageGift; event: EventId; hidden?: boolean; onPick?: (g: StageGift) => void }) {
  const { shape, wrap, color, ribbon, ribbonColor } = gift.appearance;
  const geo = giftMerged(shape, ribbon);
  const p = placeFor(event, gift.slot);
  const letter = shape === "envelope";
  const ref = useRef<THREE.Group>(null);
  const hover = useRef(0);
  const want = useRef(0);
  const invalidateCursor = (on: boolean) => { want.current = on ? 1 : 0; document.body.style.cursor = on ? "pointer" : ""; };
  useEffect(() => () => { document.body.style.cursor = ""; }, []);
  useFrame((_, dt) => {
    if (!onPick || !ref.current || Math.abs(hover.current - want.current) < 0.001) return;
    hover.current = THREE.MathUtils.damp(hover.current, want.current, 9, dt);
    ref.current.position.y = p.y + hover.current * 0.09;
    ref.current.rotation.z = Math.sin(hover.current * 6) * 0.03 * hover.current;
  });
  return (
    <group visible={!hidden}>
      <group ref={ref} position={[p.x, p.y, p.z]} rotation={[letter ? -0.2 : 0, p.turn, 0]} scale={p.scale}
        onClick={onPick && !hidden ? (e) => { if (e.delta < 8) { e.stopPropagation(); onPick(gift); } } : undefined}
        onPointerOver={onPick ? (e) => { e.stopPropagation(); invalidateCursor(true); } : undefined}
        onPointerOut={onPick ? () => invalidateCursor(false) : undefined}>
        <mesh geometry={geo.wrap} material={wrapMaterial(wrap, color)} castShadow receiveShadow />
        {!gift.opened && <mesh geometry={geo.tie} material={ribbonMaterial(ribbon, ribbonColor)} castShadow />}
        {gift.tag && (
          <mesh position={[0.18, letter ? 0.2 : giftHeight(shape) * 0.55, letter ? 0.09 : 0.62]} rotation={[letter ? 0 : -0.12, 0, -0.14]}>
            <planeGeometry args={[0.62, 0.23]} />
            <meshStandardMaterial map={tagTexture(gift.tag)} transparent roughness={0.9} side={THREE.DoubleSide} />
          </mesh>
        )}
      </group>
      <mesh geometry={plane()} material={blobMaterial()} position={[p.x, p.y + 0.012, p.z]} rotation={[-Math.PI / 2, 0, 0]} scale={letter ? [0.75, 0.35, 1] : p.scale * 1.9} />
    </group>
  );
}

export type Held = {
  appearance: Appearance;
  /** turn: shown in the hand. place: flies to its slot. open: comes from its slot, waits, then opens. */
  phase: "turn" | "place" | "lift" | "open";
  slot?: number;
};

/** Always in the scene at zero intensity: adding a light later would recompile every material mid-animation. */
export const handLights = () => once("hand", () => {
  const light = new THREE.PointLight("#fff0dc", 0, 7, 1.4);
  return { light, group: new THREE.Group().add(light) };
});

/** Slow frames must not skip through an animation. Tests on software renderers raise this. */
const stepLimit = () => (globalThis as { __everglowStep?: number }).__everglowStep ?? 0.05;
const N = 90;
/** The gift in the visitor's or owner's hands, with every part able to move. */
export function HeldGift({ held, event, onSettled, onOpened }: { held: Held; event: EventId; onSettled?: () => void; onOpened?: () => void }) {
  const { shape, wrap, color, ribbon, ribbonColor } = held.appearance;
  const parts = giftParts(shape, ribbon);
  const { camera, gl } = useThree();
  const root = useRef<THREE.Group>(null), spin = useRef<THREE.Group>(null), lid = useRef<THREE.Group>(null), body = useRef<THREE.Mesh>(null);
  const bow = useRef<THREE.Group>(null), bands = useRef<(THREE.Group | null)[]>([]), glow = useRef<THREE.Mesh>(null), halo = useRef<THREE.Sprite>(null);
  const sparks = useRef<THREE.Points>(null);
  const s = useRef({ t: 0, phase: "" as string, yaw: -0.5, vel: 0, pitch: 0.32, drag: false, done: false, from: new THREE.Vector3(), fromScale: 0.4, pop: 0, seen: 0 });
  const letter = shape === "envelope", jar = event === "newyear";
  const quick = reducedMotion();

  const seeds = useMemo(() => Array.from({ length: N }, () => ({ a: Math.random() * 6.28, r: 0.2 + Math.random() * 0.9, up: 1 + Math.random() * 2.2, d: Math.random() * 0.5 })), []);
  const sparkGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    return g;
  }, []);
  useEffect(() => () => sparkGeo.dispose(), [sparkGeo]);
  useEffect(() => () => { cork.open = 0; }, []);
  useEffect(() => () => { handLights().light.intensity = 0; }, []);
  useEffect(() => { s.current.pop = 1; }, [shape, ribbon, wrap]);

  useEffect(() => {
    const el = gl.domElement;
    let x = 0, y = 0;
    const down = (e: PointerEvent) => { s.current.drag = true; x = e.clientX; y = e.clientY; };
    const move = (e: PointerEvent) => {
      if (!s.current.drag) return;
      s.current.vel = (e.clientX - x) * 0.012; s.current.yaw += s.current.vel;
      s.current.pitch = THREE.MathUtils.clamp(s.current.pitch + (e.clientY - y) * 0.005, -0.15, 1.0);
      x = e.clientX; y = e.clientY;
    };
    const up = () => { s.current.drag = false; };
    el.addEventListener("pointerdown", down); window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
    return () => { el.removeEventListener("pointerdown", down); window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
  }, [gl]);

  const tmp = useMemo(() => ({ hand: new THREE.Vector3(), top: new THREE.Vector3(), dir: new THREE.Vector3(), up: new THREE.Vector3(), q: new THREE.Quaternion(), slotQ: new THREE.Quaternion(), e: new THREE.Euler() }), []);

  useFrame(({ clock }, rawDt) => {
    const st = s.current, dt = Math.min(rawDt, stepLimit()), g = root.current;
    if (!g || !spin.current) return;
    if (st.phase !== held.phase) { st.phase = held.phase; st.t = 0; st.done = false; st.from.copy(g.position); st.fromScale = g.scale.x || 0.4; }
    st.t += dt * (quick ? 3 : 1);
    st.seen += dt;

    // A point in front of the camera, sized so the gift fills the same share of any screen.
    const cam = camera as THREE.PerspectiveCamera;
    const dist = 4.2, visH = 2 * dist * Math.tan((cam.fov * Math.PI) / 360), visW = visH * cam.aspect;
    const size = Math.min(visW * 0.42, visH * 0.24, 0.95);
    cam.getWorldDirection(tmp.dir);
    tmp.up.set(0, 1, 0).applyQuaternion(cam.quaternion);
    const h = giftHeight(shape);
    tmp.hand.copy(cam.position).addScaledVector(tmp.dir, dist).addScaledVector(tmp.up, -h * size * 0.5 + Math.sin(clock.elapsedTime * 1.1) * 0.03);
    tmp.q.copy(cam.quaternion);
    const place = placeFor(event, held.slot ?? 0);
    st.pop = Math.max(0, st.pop - dt * 3.2);
    const pop = 1 + Math.sin(st.pop * Math.PI) * 0.06;

    if (!st.drag) { st.vel *= Math.exp(-3 * dt); st.yaw += st.vel + (held.phase === "turn" && !quick ? dt * 0.22 : 0); }

    if (held.phase === "turn") {
      const k = smooth(0, 0.7, st.seen);
      g.position.copy(tmp.hand).addScaledVector(tmp.up, (1 - k) * -1.5); g.quaternion.copy(tmp.q); g.scale.setScalar(size * lerp(0.6, 1, k) * pop);
    } else if (jar && held.phase !== "open") {
      // Through the top: hand to jar when leaving a wish, jar to hand when opening one.
      const into = held.phase === "place", k = smooth(0, into ? 1.9 : 1.5, st.t);
      if (!into && st.t < 0.06) { st.from.set(place.x, place.y, place.z); st.fromScale = place.scale; }
      const a = st.from, b = into ? tmp.dir.set(place.x, place.y, place.z) : tmp.hand, turn = 0.5, small = place.scale;
      tmp.top.set(0, JAR_TOP, 0);
      if (k < turn) g.position.lerpVectors(a, tmp.top, smooth(0, turn, k)); else g.position.lerpVectors(tmp.top, b, smooth(turn, 1, k));
      const atTop = lerp(small, st.fromScale, 0.15), s1 = into ? st.fromScale : small, s2 = into ? small : size;
      g.scale.setScalar(k < turn ? lerp(s1, atTop, smooth(0, turn, k)) : lerp(atTop, s2, smooth(turn, 1, k)));
      tmp.slotQ.setFromEuler(tmp.e.set(0, place.turn, 0));
      if (into) g.quaternion.copy(tmp.q).slerp(tmp.slotQ, k); else g.quaternion.copy(tmp.slotQ).slerp(tmp.q, k);
      cork.open = k > 0.02 && k < (into ? 0.96 : 0.8) ? 1 : 0;
      if (into) { st.yaw = lerp(st.yaw, 0, clamp01(dt * 5 * k)); st.pitch = lerp(st.pitch, 0, clamp01(dt * 5 * k)); if (k === 1) { st.yaw = 0; st.pitch = 0; } } else st.yaw = lerp(st.yaw, -0.45, dt * 2);
      if (k >= 1 && !st.done) { st.done = true; onSettled?.(); }
    } else if (held.phase === "lift" || held.phase === "open") {
      const k = held.phase === "lift" ? smooth(0, 1.1, st.t) : 1;
      if (held.phase === "lift" && st.t < 0.06) { st.from.set(place.x, place.y, place.z); st.fromScale = place.scale; }
      g.position.lerpVectors(held.phase === "lift" ? st.from : tmp.hand, tmp.hand, k);
      g.position.y += Math.sin(k * Math.PI) * 0.4;
      g.quaternion.copy(tmp.slotQ.setFromEuler(tmp.e.set(0, place.turn, 0))).slerp(tmp.q, k);
      g.scale.setScalar(lerp(st.fromScale, size, k));
      if (held.phase === "lift") st.yaw = lerp(st.yaw, -0.45, dt * 2);
      if (held.phase === "lift" && k >= 1 && !st.done) { st.done = true; onSettled?.(); }
    } else {
      const k = smooth(0, 1.35, st.t), land = clamp01((st.t - 1.25) / 0.45);
      g.position.lerpVectors(st.from, tmp.dir.set(place.x, place.y, place.z), k);
      g.position.y += Math.sin(k * Math.PI) * 0.9 + Math.sin(land * Math.PI) * 0.1 * (land < 1 ? 1 : 0);
      g.quaternion.copy(tmp.q).slerp(tmp.slotQ.setFromEuler(tmp.e.set(letter ? -0.2 : 0, place.turn, 0)), k);
      const squash = land > 0 && land < 1 ? Math.sin(land * Math.PI * 2) * 0.08 : 0;
      const sc = lerp(st.fromScale, place.scale, k);
      g.scale.set(sc * (1 + squash), sc * (1 - squash), sc * (1 + squash));
      st.yaw = lerp(st.yaw, 0, clamp01(dt * 5 * k)); st.pitch = lerp(st.pitch, 0, clamp01(dt * 5 * k));
      if (st.t > 1.25 && !st.done) { st.done = true; onSettled?.(); }
      if (k === 1) { st.yaw = 0; st.pitch = 0; }
    }
    spin.current.rotation.set(st.pitch, st.yaw, 0);

    // Opening: loops pull through the knot, bands fall away, the lid lifts, light comes out.
    const o = held.phase === "open" ? st.t : 0;
    const pull = smooth(0.05, 0.95, o), fall = smooth(0.8, 1.7, o), lift = smooth(1.55, 2.7, o);
    if (bow.current) {
      const n = bow.current.children.length;
      bow.current.children.forEach((c, i) => { const q = smooth(i / n * 0.45, i / n * 0.45 + 0.5, pull); c.scale.set(1 - q, 1 - q * 0.9, 1 - q); });
      bow.current.visible = pull < 0.999;
    }
    bands.current.forEach((b, i) => {
      if (!b) return;
      const q = smooth(i * 0.08, 0.76 + i * 0.08, fall);
      b.quaternion.setFromAxisAngle(parts.bands[i].axis, q * (letter ? 1.9 : 1.75));
      b.position.copy(parts.bands[i].hinge); b.position.y -= q * q * (letter ? 0.8 : 0.5);
      b.scale.setScalar(Math.max(0.001, 1 - smooth(0.7, 1, q)));
    });
    if (lid.current) {
      if (letter) lid.current.rotation.x = -lift * 2.9;
      else {
        lid.current.position.set(lift * 0.35, parts.lidY + outBack(lift) * 0.95 * lift, -lift * 0.75);
        lid.current.rotation.set(-lift * 0.7, lift * 0.5, -lift * 0.28);
      }
    }
    const shine = smooth(1.6, 2.6, o);
    if (glow.current) { glow.current.visible = shine > 0.001; (glow.current.material as THREE.MeshBasicMaterial).opacity = shine; }
    if (halo.current) { halo.current.visible = shine > 0.001; halo.current.material.opacity = shine * 0.85; halo.current.scale.setScalar(1.4 + shine * 2.6 + Math.sin(clock.elapsedTime * 2) * 0.08); }
    const L = handLights(), front = held.phase === "place" ? 0 : 1;
    // Starts beside the viewer, then sinks into the box as the lid comes off.
    L.light.position.copy(g.position).lerp(cam.position, 0.55 * (1 - shine)).addScaledVector(tmp.up, lerp(0.9, (parts.glowY + 0.35) * g.scale.x, shine)); L.light.position.x -= 0.7 * (1 - shine);
    L.light.color.setRGB(1, lerp(0.87, 0.6, shine), lerp(0.72, 0.26, shine));
    L.light.intensity = THREE.MathUtils.damp(L.light.intensity, front * 9, 4, dt);
    if (sparks.current) {
      const t = o - 1.75;
      sparks.current.visible = t > 0;
      if (t > 0) {
        const a = sparkGeo.attributes.position as THREE.BufferAttribute;
        seeds.forEach((q, i) => {
          const k = Math.max(0, t - q.d), y = parts.glowY + q.up * k - 0.42 * k * k;
          a.setXYZ(i, Math.cos(q.a + k) * q.r * Math.min(1, k * 1.4), y, Math.sin(q.a + k) * q.r * Math.min(1, k * 1.4));
        });
        a.needsUpdate = true;
        (sparks.current.material as THREE.PointsMaterial).opacity = clamp01(1.6 - t * 0.45);
      }
    }
    if (o > 2.75 && !st.done) { st.done = true; onOpened?.(); }
  });

  const wm = wrapMaterial(wrap, color), rm = ribbonMaterial(ribbon, ribbonColor);
  return (
    <group ref={root}>
      <group ref={spin}>
        <mesh ref={body} geometry={parts.body} material={wm} castShadow />
        <mesh ref={glow} geometry={parts.glow} position={[0, parts.glowY, 0]} visible={false}>
          <meshBasicMaterial color="#ffdca6" transparent toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
        <group ref={lid} position={[0, parts.lidY, 0]}><mesh geometry={parts.lid} material={wm} castShadow /></group>
        {parts.bands.map((b, i) => (
          <group key={i} ref={(el) => { bands.current[i] = el; }} position={b.hinge}><mesh geometry={b.geo} material={rm} /></group>
        ))}
        <group position={parts.bowAt} rotation={[parts.bowTilt, 0, 0]} ref={bow}>
          {parts.bow.map((g, i) => <mesh key={i} geometry={g} material={rm} castShadow />)}
        </group>
        <sprite ref={halo} position={[0, parts.glowY + 0.15, 0]} visible={false}>
          <spriteMaterial map={glowTexture()} color="#ffbf73" transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
        </sprite>
        <points ref={sparks} geometry={sparkGeo} visible={false} frustumCulled={false}>
          <pointsMaterial map={glowTexture()} size={0.09} color="#ffd79a" transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
        </points>
      </group>
    </group>
  );
}
