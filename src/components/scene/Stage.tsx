import { Environment, Lightformer, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { OrbitControls as OrbitImpl } from "three-stdlib";
import { WRAPS, type Design } from "@/lib/design";
import type { EventId } from "@/lib/events";
import type { StageGift } from "@/lib/types";
import { Centrepiece, focusHeight } from "./Centrepieces";
import { HeldGift, RestingGift, handLights, type Held } from "./Gift";
import { giftMerged, ribbonMaterial, wrapMaterial } from "./gift-geometry";
import { World } from "./World";
import { clamp01, quality, reducedMotion, smooth } from "./util";

export type StageProps = {
  event: EventId;
  design: Design;
  gifts: StageGift[];
  held?: Held | null;
  /** Screen space covered by panels, in CSS pixels; the scene centres itself in what is left. */
  inset?: { top?: number; bottom?: number; right?: number; left?: number };
  onPick?: (g: StageGift) => void;
  onSettled?: () => void;
  onOpened?: () => void;
  /** Bumps to launch the all-gifts-opened finale. */
  finale?: number;
  /** Lets other code photograph the scene. */
  shutter?: React.RefObject<Shutter | null>;
  /** Called with the occasion once its scene is compiled and on screen. */
  onReady?: (event: EventId) => void;
  /** False while no page shows the scene. Drawing stops; the compiled scene is kept. */
  active?: boolean;
};
export type Shutter = (w: number, h: number) => HTMLCanvasElement;

const FOV = 32;

function Rig({ event, design, inset, held }: Pick<StageProps, "event" | "design" | "inset" | "held">) {
  const { camera, size } = useThree();
  const controls = useRef<OrbitImpl>(null);
  const cur = useRef({ t: 0, b: 0, r: 0, l: 0, ready: false, dist: 0, touched: false, intro: 0 });
  const H = focusHeight(event, design);
  const still = reducedMotion();
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05), c = cur.current, o = controls.current, cam = camera as THREE.PerspectiveCamera;
    if (!o) return;
    const go = (a: number, b: number) => (c.ready ? THREE.MathUtils.damp(a, b, 5, dt) : b);
    c.t = go(c.t, inset?.top ?? 0); c.b = go(c.b, inset?.bottom ?? 0); c.r = go(c.r, inset?.right ?? 0); c.l = go(c.l, inset?.left ?? 0);
    const w = Math.max(160, size.width - c.r - c.l), h = Math.max(180, size.height - c.t - c.b);
    // Far enough that both the height and a useful width fit in the free area.
    const tan = Math.tan((FOV * Math.PI) / 360);
    const fitH = ((H + 0.9) / 2 / tan) * (size.height / h), fitW = (3.55 / 2 / tan) * (size.height / w);
    const dist = Math.min(24, Math.max(fitH, fitW));
    c.intro = Math.min(1, c.intro + dt / 2.6);
    const zoomIn = still ? 1 : 1 + (1 - smooth(0, 1, c.intro)) * 0.35;
    c.dist = go(c.dist, dist);
    o.minDistance = o.maxDistance = c.dist * zoomIn;
    if (!c.ready) { cam.position.set(0, H * 0.5 + 1.1, 10); c.ready = true; }
    o.target.set(0, H * 0.46, 0);
    o.enabled = !held;
    o.autoRotate = !held && !c.touched && !still;
    const az = o.getAzimuthalAngle();
    if (Math.abs(az) > 0.42) o.autoRotateSpeed = az > 0 ? Math.abs(o.autoRotateSpeed) : -Math.abs(o.autoRotateSpeed);
    cam.setViewOffset(size.width, size.height, (c.r - c.l) / 2, (c.b - c.t) / 2, size.width, size.height);
    o.update();
  }, -1);
  return (
    <OrbitControls ref={controls} makeDefault enablePan={false} enableZoom={false} enableDamping dampingFactor={0.06} rotateSpeed={0.55} autoRotateSpeed={0.35}
      minPolarAngle={0.95} maxPolarAngle={1.5} minAzimuthAngle={event === "friendship" ? -0.9 : -Infinity} maxAzimuthAngle={event === "friendship" ? 0.9 : Infinity}
      onStart={() => { cur.current.touched = true; }} />
  );
}

function Dimmer({ on }: { on: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ camera }, dt) => {
    const m = ref.current; if (!m) return;
    const mat = m.material as THREE.MeshBasicMaterial;
    mat.opacity = THREE.MathUtils.damp(mat.opacity, on ? 0.72 : 0, 5, dt); m.visible = mat.opacity > 0.01;
    m.quaternion.copy(camera.quaternion); m.position.copy(camera.position).add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(6));
  });
  return <mesh ref={ref} visible={false} renderOrder={20}><planeGeometry args={[40, 40]} /><meshBasicMaterial color="#03050d" transparent opacity={0} depthWrite={false} toneMapped={false} fog={false} /></mesh>;
}

/** Everything in the hand draws over the dimmed scene. */
function OnTop({ children }: { children: React.ReactNode }) {
  const g = useRef<THREE.Group>(null);
  useLayoutEffect(() => { g.current?.traverse((o) => { o.renderOrder = o instanceof THREE.Sprite || o instanceof THREE.Points ? 32 : 30; }); });
  return <group ref={g}>{children}</group>;
}

const BURSTS = 7, PER = 130;
function Finale({ run, colors }: { run: number; colors: string[] }) {
  const mat = useRef<THREE.ShaderMaterial>(null), start = useRef(-1), pts = useRef<THREE.Points>(null);
  const [geo] = useState(() => {
    const g = new THREE.BufferGeometry(), p = new Float32Array(BURSTS * PER * 3), s = new Float32Array(BURSTS * PER * 4);
    for (let b = 0; b < BURSTS; b++) {
      const ox = (b % 2 ? 1 : -1) * (0.3 + Math.random() * 2.2), oy = 3.6 + Math.random() * 1.9, oz = -2.4 - Math.random();
      for (let i = 0; i < PER; i++) { const k = b * PER + i, z = Math.random() * 2 - 1, a = Math.random() * 6.283, r = Math.sqrt(1 - z * z); p.set([ox, oy, oz], k * 3); s.set([Math.cos(a) * r, Math.sin(a) * r, z, b], k * 4); }
    }
    g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("aDir", new THREE.BufferAttribute(s, 4)); return g;
  });
  useEffect(() => { if (run) start.current = 0; }, [run]);
  useFrame(({ size, gl }, dt) => {
    if (start.current < 0 || !mat.current) return;
    start.current += Math.min(dt, 0.05); mat.current.uniforms.t.value = start.current; mat.current.uniforms.px.value = size.height * gl.getPixelRatio();
    pts.current!.visible = start.current < 14; if (start.current > 14) start.current = -1;
  });
  const [uniforms] = useState(() => ({ t: { value: 0 }, px: { value: 1 }, a: { value: new THREE.Color(colors[0]) }, b: { value: new THREE.Color(colors[1] ?? "#ffd9a0") } }));
  return (
    <points ref={pts} geometry={geo} visible={false} frustumCulled={false} renderOrder={5}>
      <shaderMaterial ref={mat} transparent depthWrite={false} blending={THREE.AdditiveBlending} uniforms={uniforms}
        vertexShader={`attribute vec4 aDir; uniform float t, px; uniform vec3 a,b; varying vec3 c; varying float o;
          void main(){ float l = mod(t - aDir.w*.75, 5.25); float on = step(0., t-aDir.w*.75)*step(t,12.5); float e = 1.-exp(-l*2.1); vec3 p = position + aDir.xyz*e*1.55; p.y -= l*l*.13;
          o = on*exp(-l*.95)*(.6+.4*sin(l*22.+aDir.x*40.)); c = mix(mix(a,b,fract(aDir.w*.5)*2.), vec3(1.,.92,.75), exp(-l*3.)+.15);
          vec4 q = modelViewMatrix*vec4(p,1.); gl_Position = projectionMatrix*q; gl_PointSize = px*.13/-q.z; }`}
        fragmentShader="varying vec3 c; varying float o; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(c*1.7*(pow(max(0.,1.-d),2.)+smoothstep(.25,.0,d)),o); }" />
    </points>
  );
}

/** What decides which shaders are needed. When it changes, drawing waits for them; the last frame stays up meanwhile. */
const recipe = (p: StageProps) => [p.event, p.design.environment, p.design.floor, p.design.falling.kind, p.design.ornaments.kind, p.design.topper, p.design.objects.join()].join("|");

/** Three.js drops a shader when its last user goes. Holding one extra use keeps it for the next scene. */
function pin(gl: THREE.WebGLRenderer) {
  for (const prog of (gl.info.programs ?? []) as unknown as { usedTimes: number; pinned?: boolean }[]) if (!prog.pinned) { prog.pinned = true; prog.usedTimes++; }
}

/** Compiles off the main thread and uploads textures before the first frame, so nothing stalls once things move. */
function Warm({ stamp, onWarm }: { stamp: string; onWarm: (stamp: string) => void }) {
  const { gl, scene, camera } = useThree();
  useLayoutEffect(() => {
    let live = true;
    gl.debug.checkShaderErrors = import.meta.env.DEV; // Asking for errors forces a wait for each shader.
    void (async () => {
      await new Promise((r) => setTimeout(r)); // Let every part of the scene finish setting up: fog and lights change the shaders.
      if (!live) return;
      const late = new Promise((r) => setTimeout(r, 8000));
      await Promise.race([gl.compileAsync(scene, camera).catch(() => {}), late]);
      if (!live) return;
      const seen = new Set<THREE.Texture>();
      scene.traverse((o) => { for (const m of [(o as THREE.Mesh).material ?? []].flat()) for (const v of Object.values(m)) if (v instanceof THREE.CanvasTexture) seen.add(v); });
      for (const t of seen) { gl.initTexture(t); await new Promise((r) => setTimeout(r)); if (!live) return; }
      pin(gl); onWarm(stamp);
    })();
    return () => { live = false; };
  }, [stamp, gl, scene, camera, onWarm]);
  return null;
}

/** While nothing else is going on, prepares every kind of wrapping, so the first gift doesn't stutter. */
function Prewarm({ go }: { go: boolean }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    if (!go) return;
    const t = setTimeout(async () => {
      const group = new THREE.Group();
      for (const w of WRAPS) { const m = new THREE.Mesh(giftMerged("cube", "classic").wrap, wrapMaterial(w, "#1f356f")); m.castShadow = m.receiveShadow = true; group.add(m); await new Promise((r) => setTimeout(r, 30)); }
      for (const r of ["classic", "twine"] as const) group.add(new THREE.Mesh(giftMerged("cube", r).tie, ribbonMaterial(r, "#d2a24a")));
      await gl.compileAsync(group, camera, scene).catch(() => {}); pin(gl);
    }, 2500);
    return () => clearTimeout(t);
  }, [go, gl, scene, camera]);
  return null;
}

function Tools({ shutter, onReady, event }: Pick<StageProps, "shutter" | "onReady" | "event">) {
  const { gl, scene, camera } = useThree();
  const n = useRef(0);
  useLayoutEffect(() => { n.current = 0; }, [event]);
  useFrame(() => { if (++n.current === 3) onReady?.(event); });
  useEffect(() => {
    if (!shutter) return;
    shutter.current = (w, h) => {
      const cam = (camera as THREE.PerspectiveCamera).clone();
      cam.clearViewOffset(); cam.aspect = w / h;
      const tan = Math.tan((FOV * Math.PI) / 360), target = new THREE.Vector3(0, 1.75, 0);
      const dist = Math.max(5.6 / 2 / tan, 3.7 / 2 / tan / cam.aspect);
      cam.position.set(0, 2.5, dist); cam.lookAt(target); cam.updateProjectionMatrix();
      const size = gl.getSize(new THREE.Vector2()), pr = gl.getPixelRatio();
      gl.setPixelRatio(1); gl.setSize(w, h, false); gl.render(scene, cam);
      const out = document.createElement("canvas"); out.width = w; out.height = h; out.getContext("2d")!.drawImage(gl.domElement, 0, 0);
      gl.setPixelRatio(pr); gl.setSize(size.x, size.y, false); gl.render(scene, camera);
      return out;
    };
    return () => { shutter.current = null; };
  }, [gl, scene, camera, shutter]);
  return null;
}

/** Redraws the shadow map only when something that casts one has changed or is moving. */
function Shadows({ stamp, moving }: { stamp: unknown; moving: boolean }) {
  const { gl } = useThree(), left = useRef(0);
  useEffect(() => { gl.shadowMap.autoUpdate = false; return () => { gl.shadowMap.autoUpdate = true; }; }, [gl]);
  useEffect(() => { left.current = 20; }, [stamp, moving]);
  useFrame(() => { if (moving || left.current > 0) { left.current--; gl.shadowMap.needsUpdate = true; } });
  return null;
}

const same = (a: object = {}, b: object = {}) => { const x = a as Record<string, unknown>, y = b as Record<string, unknown>; return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => x[k] === y[k]); };
/** Typing in a form or a ticking clock must not re-render the scene. Callbacks go through a ref, so they are always current. */
export default function Stage(p: StageProps) {
  const now = useRef(p);
  useEffect(() => { now.current = p; });
  const calls = useMemo(() => ({ onPick: (g: StageGift) => now.current.onPick?.(g), onSettled: () => now.current.onSettled?.(), onOpened: () => now.current.onOpened?.(), onReady: (e: EventId) => now.current.onReady?.(e) }), []);
  return <View {...p} {...calls} onPick={p.onPick ? calls.onPick : undefined} />;
}
const View = memo(function View(p: StageProps) {
  const placing = p.held?.phase === "place";
  const [dpr, setDpr] = useState(() => Math.min(window.devicePixelRatio, 1.5));
  const stamp = recipe(p), [warm, setWarm] = useState(""), [hidden, setHidden] = useState(() => document.hidden);
  useEffect(() => { const f = () => setHidden(document.hidden); document.addEventListener("visibilitychange", f); return () => document.removeEventListener("visibilitychange", f); }, []);
  const run = warm === stamp && p.active !== false && !hidden;
  return (
    <Canvas shadows="percentage" frameloop={run ? "always" : "never"} dpr={dpr} camera={{ fov: FOV, near: 0.1, far: 140, position: [0, 3, 12] }} gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.12; }} style={{ touchAction: "pan-y" }}>
      <Governor lower={() => { if (dpr <= 1) quality.twigs = 0.65; setDpr((d) => Math.min(d, Math.max(0.75, d - 0.25))); }} />
      <Rig event={p.event} design={p.design} inset={p.inset} held={p.held} />
      <Environment resolution={128} frames={1}>
        <color attach="background" args={["#0a0f1e"]} />
        <Lightformer intensity={5} color="#ffdcb0" position={[4, 4, 4]} scale={[3, 3, 1]} target={[0, 0, 0]} />
        <Lightformer intensity={2.6} color="#9dbcff" position={[-5, 3, -2]} scale={[2, 6, 1]} target={[0, 0, 0]} />
        <Lightformer intensity={2} color="#ffffff" position={[0, 7, 0]} rotation-x={Math.PI / 2} scale={[4, 4, 1]} />
        <Lightformer form="ring" intensity={3} color="#ffc98a" position={[-3, 1, 5]} scale={1.4} target={[0, 0, 0]} />
        {[...Array(9)].map((_, i) => <Lightformer key={i} form="circle" intensity={7} color="#ffd9a0" position={[Math.sin(i * 0.7) * 6, -0.5 + (i % 3) * 1.2, Math.cos(i * 0.7) * 6]} scale={0.3} target={[0, 0, 0]} />)}
      </Environment>
      <World design={p.design} />
      <Centrepiece event={p.event} design={p.design} count={p.gifts.length} />
      {p.gifts.map((g) => <RestingGift key={g.key} gift={g} event={p.event} hidden={Boolean(p.held) && p.held!.slot === g.slot} onPick={p.held ? undefined : p.onPick} />)}
      <primitive object={handLights().group} />
      <Dimmer on={Boolean(p.held) && !placing} />
      {p.held && <OnTop><HeldGift held={p.held} event={p.event} onSettled={p.onSettled} onOpened={p.onOpened} /></OnTop>}
      <Finale run={p.finale ?? 0} colors={[p.design.lights.colors[0], p.design.ornaments.colors[0]]} />
      <Shadows stamp={p} moving={placing} />
      <Tools shutter={p.shutter} onReady={p.onReady} event={p.event} />
      <Prewarm go={run} />
      <Warm stamp={stamp} onWarm={setWarm} />
    </Canvas>
  );
}, (a, b) => a.event === b.event && a.design === b.design && a.gifts === b.gifts && a.finale === b.finale && a.active === b.active && a.shutter === b.shutter && Boolean(a.onPick) === Boolean(b.onPick) && same(a.inset, b.inset) && (a.held === b.held || (Boolean(a.held) === Boolean(b.held) && same(a.held ?? {}, b.held ?? {}))));

/** Drops resolution a step at a time if the device can't hold a steady frame rate. */
function Governor({ lower }: { lower: () => void }) {
  const s = useRef({ t: 0, n: 0, skip: 30 });
  useFrame((_, dt) => {
    const c = s.current; if (c.skip-- > 0 || dt > 0.3) return;
    c.t += dt; c.n++;
    if (c.t > 1.5) { if (c.n / c.t < 48) lower(); c.t = 0; c.n = 0; }
  });
  return null;
}
export { clamp01 };
