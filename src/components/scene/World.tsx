import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Design } from "@/lib/design";
import { Flames } from "./Centrepieces";
import { OBJECT_SPOTS } from "./placement";
import { canvasTexture, glowTexture, lerp, once, reducedMotion, rng, shade } from "./util";

type Env = Design["environment"];
const SKY: Record<Env, { top: string; mid: string; low: string; stars: number; aurora: number; moon: number; nebula: number }> = {
  forest: { top: "#040817", mid: "#0c1a38", low: "#2a4468", stars: 0.9, aurora: 0, moon: 1, nebula: 0 },
  aurora: { top: "#030a18", mid: "#08233a", low: "#1d4d5b", stars: 1, aurora: 1, moon: 0, nebula: 0 },
  hearth: { top: "#0d0806", mid: "#1b100b", low: "#2b190f", stars: 0, aurora: 0, moon: 0, nebula: 0 },
  city: { top: "#05071a", mid: "#141536", low: "#4b3560", stars: 0.35, aurora: 0, moon: 0, nebula: 0 },
  dusk: { top: "#160d2c", mid: "#4a2150", low: "#c4677a", stars: 0.5, aurora: 0, moon: 0, nebula: 0.15 },
  cosmos: { top: "#03040f", mid: "#0a0c2b", low: "#1a1b4a", stars: 1.6, aurora: 0, moon: 0, nebula: 1 },
};
export function skyColors(d: Design) {
  const s = SKY[d.environment];
  return d.skyTint ? { ...s, top: shade(d.skyTint, -0.82), mid: shade(d.skyTint, -0.5), low: shade(d.skyTint, 0.02) } : s;
}

function Sky({ design }: { design: Design }) {
  const mat = once("sky", () => new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { t: { value: 0 }, top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, low: { value: new THREE.Color() }, stars: { value: 1 }, aurora: { value: 0 }, moon: { value: 0 }, nebula: { value: 0 } },
    vertexShader: "varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader: `
      varying vec3 d; uniform vec3 top, mid, low; uniform float t, stars, aurora, moon, nebula;
      float h(vec3 p){ p = fract(p*.3183+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float n(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
        return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y), mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y), f.z); }
      float fbm(vec3 p){ return n(p)*.54+n(p*2.1)*.29+n(p*4.3)*.17; }
      void main(){
        vec3 v = normalize(d); float y = clamp(v.y,0.,1.);
        vec3 c = mix(low, mid, smoothstep(0.,.3,y)); c = mix(c, top, smoothstep(.22,.85,y));
        vec3 g = floor(v*150.); vec3 f = fract(v*150.)-.5; float s = h(g);
        float tw = .65+.35*sin(t*(1.+s*3.)+s*40.);
        c += vec3(.85,.92,1.)*stars*smoothstep(.985,1.,s)*smoothstep(.42,.0,length(f))*tw*smoothstep(.03,.25,v.y);
        if (nebula>0.){ float k = fbm(v*3.+vec3(0.,0.,2.)), q = fbm(v*5.-3.); c += nebula*(vec3(.34,.18,.62)*pow(k,3.)*1.6 + vec3(.1,.35,.6)*pow(q,4.)*1.8)*smoothstep(-.1,.4,v.y); }
        if (aurora>0.){ for (int i=0;i<3;i++){ float fi=float(i); float a = atan(v.x,-v.z);
          float w = n(vec3(a*2.6+fi*4., t*.05+fi, 0.))*.2+.05+fi*.05; float b = v.y-w;
          float ray = .55+.45*n(vec3(a*26.+fi*9., t*.35, fi)); float e = smoothstep(0.,.02,b)*exp(-b*7.)*ray;
          c += aurora*e*mix(vec3(.12,.95,.58), vec3(.45,.3,.95), clamp(b*4.,0.,1.))*(.62-fi*.14); } }
        if (moon>0.){ vec3 m = normalize(vec3(-.1,.17,-1.)); float a = dot(v,m); c += vec3(1.,.95,.84)*smoothstep(.9996,.99968,a)*(.75+.25*n(v*60.)); c += vec3(.42,.55,.85)*pow(max(a,0.),600.)*.6+vec3(.2,.3,.5)*pow(max(a,0.),14.)*.18; }
        gl_FragColor = vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  }));
  const s = skyColors(design), u = mat.uniforms;
  u.top.value.set(s.top); u.mid.value.set(s.mid); u.low.value.set(s.low);
  u.stars.value = s.stars; u.aurora.value = s.aurora; u.moon.value = s.moon; u.nebula.value = s.nebula;
  const still = reducedMotion();
  useFrame(({ clock }) => { if (!still) u.t.value = clock.elapsedTime; });
  return <mesh material={mat} renderOrder={-10} frustumCulled={false}><sphereGeometry args={[60, 40, 24]} /></mesh>;
}

/** Painted horizon wrapped around the scene. */
function Horizon({ kind, layer, color }: { kind: "pines" | "hills" | "city" | "peaks"; layer: number; color: string }) {
  const tex = useMemo(() => canvasTexture(2048, 512, (g) => {
    const r = rng(30 + layer * 7);
    g.fillStyle = "#fff";
    if (kind === "pines") {
      g.fillRect(0, 440, 2048, 72);
      for (let i = 0; i < 90; i++) {
        const x = r() * 2048, h = (130 + r() * 230) * (layer ? 0.72 : 1), w = h * 0.2;
        for (const o of [-2048, 0, 2048]) { g.beginPath(); g.moveTo(x + o, 460 - h); for (let k = 1; k <= 9; k++) { g.lineTo(x + o + w * (k / 9) * (0.85 + r() * 0.3), 460 - h + (h * k) / 9); g.lineTo(x + o + w * (k / 9) * 0.55, 460 - h + (h * k) / 9 - 4); } g.lineTo(x + o, 470); for (let k = 9; k >= 1; k--) { g.lineTo(x + o - w * (k / 9) * 0.55, 460 - h + (h * k) / 9 - 4); g.lineTo(x + o - w * (k / 9) * (0.85 + r() * 0.3), 460 - h + (h * k) / 9); } g.fill(); }
      }
    } else if (kind === "city") {
      for (let x = 0; x < 2048;) { const w = 34 + r() * 80, h = 90 + r() ** 2 * (layer ? 190 : 330); g.fillStyle = "#fff"; g.globalAlpha = 1; g.fillRect(x, 512 - h, w, h); if (r() > 0.8) g.fillRect(x + w / 2 - 2, 512 - h - 40, 4, 40); x += w; }
    } else {
      const amp = kind === "peaks" ? 190 : 80; g.beginPath(); g.moveTo(0, 512);
      for (let x = 0; x <= 2048; x += 8) { const a = (x / 2048) * Math.PI * 2; let y = 0; for (const [f, k] of [[3, 0.5], [7, 0.28], [13, 0.16], [29, 0.07]] as const) y += (kind === "peaks" ? 1 - Math.abs(Math.sin(a * f * 0.5 + layer * 2 + f)) * 1.4 : Math.sin(a * f + layer * 2 + f)) * k; g.lineTo(x, 360 - layer * 40 - y * amp); }
      g.lineTo(2048, 512); g.fill();
    }
  }), [kind, layer]);
  const lit = useMemo(() => kind !== "city" ? null : canvasTexture(2048, 512, (g) => {
    const r = rng(30 + layer * 7), q = rng(99); 
    for (let x = 0; x < 2048;) { const w = 34 + r() * 80, h = 90 + r() ** 2 * (layer ? 190 : 330); r(); for (let y = 512 - h + 8; y < 505; y += 11) for (let k = x + 5; k < x + w - 6; k += 9) if (q() > 0.62) { g.fillStyle = q() > 0.25 ? "#ffcf87" : "#a9c8ff"; g.globalAlpha = 0.35 + q() * 0.65; g.fillRect(k, y, 4, 6); } x += w; }
  }), [kind, layer]);
  for (const t of [tex, lit]) if (t) { t.repeat.x = 3; t.wrapT = THREE.ClampToEdgeWrapping; }
  useEffect(() => () => { tex.dispose(); lit?.dispose(); }, [tex, lit]);
  const R = layer ? 40 : 30, H = R * (kind === "city" ? 0.42 : kind === "pines" ? 0.27 : 0.36);
  return (
    <group rotation={[0, layer * 1.3, 0]}>
      <mesh position={[0, H / 2 - 1.2, 0]} renderOrder={-9 + (1 - layer)}><cylinderGeometry args={[R, R, H, 64, 1, true]} /><meshBasicMaterial map={tex} color={color} transparent side={THREE.BackSide} depthWrite={false} fog={false} /></mesh>
      {lit && <mesh position={[0, H / 2 - 1.2, 0]} renderOrder={-8.5 + (1 - layer)}><cylinderGeometry args={[R - 0.1, R - 0.1, H, 64, 1, true]} /><meshBasicMaterial map={lit} transparent side={THREE.BackSide} depthWrite={false} fog={false} blending={THREE.AdditiveBlending} /></mesh>}
    </group>
  );
}

function Hearth() {
  const brick = once("brick", () => canvasTexture(512, 512, (g) => {
    const r = rng(12); g.fillStyle = "#1b1412"; g.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 16; y++) for (let x = -1; x < 8; x++) { const s = 0.7 + r() * 0.6; g.fillStyle = `rgb(${92 * s},${48 * s},${38 * s})`; g.fillRect(x * 64 + (y % 2) * 32 + 2, y * 32 + 2, 60, 28); }
  }));
  const paper = once("wallpaper", () => { const t = canvasTexture(256, 256, (g) => {
    g.fillStyle = "#24302c"; g.fillRect(0, 0, 256, 256); g.strokeStyle = "rgba(196,164,104,.22)"; g.lineWidth = 2;
    for (const [x, y] of [[64, 64], [192, 192]]) { for (let k = 0; k < 6; k++) { g.save(); g.translate(x, y); g.rotate((k * Math.PI) / 3); g.beginPath(); g.ellipse(0, -26, 9, 24, 0, 0, 7); g.stroke(); g.restore(); } }
  }); t.repeat.set(9, 5); return t; });
  const night = once("window", () => canvasTexture(256, 384, (g) => {
    const k = g.createLinearGradient(0, 0, 0, 384); k.addColorStop(0, "#081230"); k.addColorStop(1, "#3c5a86"); g.fillStyle = k; g.fillRect(0, 0, 256, 384);
    const r = rng(5); g.fillStyle = "#fff"; for (let i = 0; i < 90; i++) { g.globalAlpha = 0.3 + r() * 0.6; g.beginPath(); g.arc(r() * 256, r() * 384, 1 + r() * 2.2, 0, 7); g.fill(); }
    g.globalAlpha = 1; g.fillStyle = "#0b1a2e"; for (let i = 0; i < 9; i++) { const x = i * 32, h = 70 + r() * 90; g.beginPath(); g.moveTo(x - 26, 384); g.lineTo(x, 384 - h); g.lineTo(x + 26, 384); g.fill(); }
  }, false));
  const timber = <meshStandardMaterial color="#4a2d1b" roughness={0.6} />;
  return (
    <group position={[0, 0, -4.6]}>
      <mesh position={[0, 4, 0]} receiveShadow><planeGeometry args={[34, 9]} /><meshStandardMaterial map={paper} roughness={0.95} /></mesh>
      <mesh position={[0, 0.45, 0.04]}><boxGeometry args={[34, 0.9, 0.08]} />{timber}</mesh>
      <mesh position={[0, 0.93, 0.09]}><boxGeometry args={[34, 0.08, 0.16]} />{timber}</mesh>
      <group position={[-2.7, 0, 0.3]}>
        <mesh position={[0, 3.6, 0]} receiveShadow><boxGeometry args={[2.3, 7.2, 0.6]} /><meshStandardMaterial map={brick} roughness={0.9} /></mesh>
        <mesh position={[0, 0.85, 0.31]}><planeGeometry args={[1.35, 1.35]} /><meshBasicMaterial color="#0a0504" /></mesh>
        <mesh position={[0, 1.78, 0.42]} castShadow><boxGeometry args={[2.7, 0.16, 0.6]} />{timber}</mesh>
        {[0, 0.16].map((x, i) => <mesh key={x} position={[x - 0.05, 0.3 + i * 0.12, 0.42]} rotation={[0, 0.2 - i * 0.5, Math.PI / 2]}><cylinderGeometry args={[0.09, 0.1, 0.95, 10]} /><meshStandardMaterial color="#2b170c" emissive="#ff5a14" emissiveIntensity={0.6} roughness={1} /></mesh>)}
        <Flames size={0.85} points={[-0.3, -0.05, 0.22, 0.4].map((x, i) => new THREE.Vector3(x, 0.32 + (i % 2) * 0.06, 0.46))} />
      </group>
      <group position={[2.9, 3.1, 0.08]}>
        <mesh><planeGeometry args={[1.9, 2.9]} /><meshBasicMaterial map={night} toneMapped={false} /></mesh>
        {[[0, 1.48, 2.1, 0.14], [0, -1.48, 2.3, 0.2], [0, 0, 1.9, 0.06]].map(([x, y, w, h], i) => <mesh key={i} position={[x, y, 0.04]}><boxGeometry args={[w, h, 0.12]} /><meshStandardMaterial color="#e5dbc6" roughness={0.6} /></mesh>)}
        {[[-0.98, 0.12], [0.98, 0.12], [0, 0.06]].map(([x, w]) => <mesh key={x} position={[x, 0, 0.04]}><boxGeometry args={[w, 3, 0.12]} /><meshStandardMaterial color="#e5dbc6" roughness={0.6} /></mesh>)}
      </group>
    </group>
  );
}

function Bokeh({ color }: { color: string }) {
  const pts = useMemo(() => { const r = rng(77), a: number[] = []; for (let i = 0; i < 46; i++) { const t = r() * 6.28, R = 14 + r() * 9; a.push(Math.sin(t) * R, 0.3 + r() * 6, Math.cos(t) * R); } return new Float32Array(a); }, []);
  return <points><bufferGeometry><bufferAttribute attach="attributes-position" args={[pts, 3]} /></bufferGeometry><pointsMaterial map={glowTexture()} size={1.5} color={color} opacity={0.32} transparent depthWrite={false} blending={THREE.AdditiveBlending} fog={false} /></points>;
}

function Floor({ design }: { design: Design }) {
  const { floor } = design, low = skyColors(design).low;
  const fade = once("fade", () => canvasTexture(256, 256, (g) => { const r = g.createRadialGradient(128, 128, 20, 128, 128, 128); r.addColorStop(0, "#fff"); r.addColorStop(0.45, "#fff"); r.addColorStop(1, "#000"); g.fillStyle = r; g.fillRect(0, 0, 256, 256); }, false));
  const geo = useMemo(() => {
    const g = new THREE.CircleGeometry(16, 90, 0, Math.PI * 2).rotateX(-Math.PI / 2);
    if (floor !== "snow") return g;
    const s = new THREE.PlaneGeometry(36, 36, 110, 110).rotateX(-Math.PI / 2), p = s.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z), k = Math.min(1, Math.max(0, (d - 3.6) / 5)); p.setY(i, (Math.sin(x * 0.7 + 1) * Math.cos(z * 0.6) * 0.4 + Math.sin(x * 1.9 - z * 1.3) * 0.11 + 0.25) * k - (d > 3.4 ? 0 : 0.002)); }
    s.computeVertexNormals(); return s;
  }, [floor]);
  useEffect(() => () => geo.dispose(), [geo]);
  const map = useMemo(() => {
    if (floor === "wood") { const t = once("boards", () => canvasTexture(1024, 1024, (g) => {
      const r = rng(14);
      for (let i = 0; i < 8; i++) { let y = -r() * 500; while (y < 1024) { const l = 380 + r() * 420, s = 0.75 + r() * 0.5; g.fillStyle = `rgb(${104 * s},${66 * s},${40 * s})`; g.fillRect(i * 128, y, 126, l - 3); for (let k = 0; k < 26; k++) { g.fillStyle = r() > 0.5 ? "#000" : "#ffd9a5"; g.globalAlpha = 0.04 + r() * 0.05; g.fillRect(i * 128 + r() * 124, y, 1 + r() * 2, l); } g.globalAlpha = 1; y += l; } }
    })); t.repeat.set(5, 5); return t; }
    if (floor === "marble") { const t = once("marbleFloor", () => canvasTexture(1024, 1024, (g) => {
      const r = rng(15); g.fillStyle = "#3b4157"; g.fillRect(0, 0, 1024, 1024);
      for (let i = 0; i < 60; i++) { g.strokeStyle = i % 9 ? "#8b93ad" : "#c59a52"; g.globalAlpha = 0.05 + r() * 0.16; g.lineWidth = 0.6 + r() * 4; let x = r() * 1024, y = r() * 1024; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 16; k++) { x += (r() - 0.3) * 80; y += (r() - 0.3) * 80; g.lineTo(x, y); } g.stroke(); }
      g.globalAlpha = 1; g.strokeStyle = "#07080d"; g.lineWidth = 4; for (const k of [0, 512]) { g.strokeRect(k, 0, 512, 1024); g.strokeRect(0, k, 1024, 512); }
    })); t.repeat.set(6, 6); return t; }
    return null;
  }, [floor]);
  const mat = { snow: { color: "#a9bbd8", roughness: 0.92 }, wood: { color: "#ffffff", roughness: 0.5 }, marble: { color: "#ffffff", roughness: 0.34, metalness: 0.05 }, velvet: { color: shade(design.tint, -0.78), roughness: 1 } }[floor];
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, floor === "snow" ? -0.9 : -0.05, 0]} renderOrder={-7}><circleGeometry args={[58, 48]} /><meshBasicMaterial color={shade(low, floor === "snow" ? -0.25 : -0.7)} fog={false} /></mesh>
      <mesh key={floor} geometry={geo} receiveShadow renderOrder={-6}>
        {floor === "snow" ? <meshLambertMaterial color={mat.color} />
          : floor === "velvet" ? <meshPhysicalMaterial {...mat} alphaMap={fade} transparent sheen={0.45} sheenColor={shade(design.tint, 0.2)} sheenRoughness={0.4} envMapIntensity={0.35} />
          : <meshStandardMaterial {...mat} map={map} alphaMap={fade} transparent envMapIntensity={floor === "marble" ? 1.1 : 0.35} />}
      </mesh>
      {floor === "velvet" && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, 0]}><ringGeometry args={[3.55, 3.66, 90]} /><meshStandardMaterial color="#c9973f" metalness={0.8} roughness={0.35} /></mesh>}
    </group>
  );
}

const FALL = { snow: 0, petals: 1, confetti: 2, sparks: 3, none: -1 } as const;
function Falling({ design }: { design: Design }) {
  const { kind, amount } = design.falling, count = Math.round((kind === "snow" ? 900 : 260) * amount);
  const geo = useMemo(() => {
    const g = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(1, 1), r = rng(1);
    g.index = p.index; g.setAttribute("position", p.attributes.position); g.setAttribute("uv", p.attributes.uv);
    g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: 900 * 4 }, () => r())), 4));
    return g;
  }, []);
  geo.instanceCount = count;
  const mat = once("falling", () => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { t: { value: 0 }, kind: { value: 0 }, tint: { value: new THREE.Color() }, tint2: { value: new THREE.Color() } },
    vertexShader: `attribute vec4 aSeed; uniform float t; uniform int kind; varying vec2 u; varying float s; varying float lit;
      mat3 rx(float a){float c=cos(a),d=sin(a);return mat3(1,0,0,0,c,d,0,-d,c);} mat3 ry(float a){float c=cos(a),d=sin(a);return mat3(c,0,-d,0,1,0,d,0,c);}
      void main(){ u=uv; s=aSeed.w; float sp = kind==0 ? .32+aSeed.z*.45 : kind==3 ? -.28-aSeed.z*.3 : .3+aSeed.z*.35;
        vec3 c = vec3(aSeed.x*13.-6.5, 0., aSeed.z*aSeed.y*1.*13.-6.5+ (aSeed.y-.5)*3.); c.z = fract(aSeed.y*7.3+aSeed.x)*13.-6.5;
        c.y = mod(aSeed.y*8. - t*sp, 8.); c.x += sin(t*.5+aSeed.w*20.)*.35*(kind==0?.7:1.4); c.z += cos(t*.37+aSeed.z*20.)*.3; lit = 1.;
        if (kind==0||kind==3){ float sz = kind==0 ? .022+aSeed.w*.045 : .03+aSeed.w*.05; vec4 p = modelViewMatrix*vec4(c,1.); p.xy += position.xy*sz; gl_Position = projectionMatrix*p; lit = smoothstep(8.,6.8,c.y)*(kind==3? .5+.5*sin(t*3.+s*40.):1.); }
        else { float sz = kind==1? .13+aSeed.w*.08 : .07+aSeed.w*.05; vec3 q = position*vec3(1.,kind==1?1.:.55,1.)*sz; if(kind==1) q.z += (position.x*position.x)*sz*1.3; float a=t*(.6+aSeed.z*1.5)+aSeed.w*30.; mat3 m = ry(a*.7)*rx(a); q = m*q; lit = .55+.6*abs((m*vec3(0,0,1)).y); gl_Position = projectionMatrix*modelViewMatrix*vec4(c+q,1.); } }`,
    fragmentShader: `uniform int kind; uniform vec3 tint, tint2; varying vec2 u; varying float s; varying float lit;
      void main(){ vec2 p=u-.5; float d=length(p); vec3 c; float a=1.;
        if(kind==0){ c=vec3(.92,.96,1.); a=smoothstep(.5,.08,d)*.85*lit; } else if(kind==3){ c=mix(tint2,vec3(1.,.85,.6),.6)*1.5; a=smoothstep(.5,.0,d)*lit; }
        else if(kind==1){ float w = .5*sqrt(max(0.,1.-pow(p.y*2.,2.)))*(.72+p.y*.5); if(abs(p.x)>w) discard; c=mix(tint,vec3(1.,.86,.86),.25+s*.35)*lit; }
        else { c = s<.33? tint : s<.66 ? tint2 : vec3(.95,.8,.5); c*=lit*1.1; }
        gl_FragColor=vec4(c,a);
        #include <colorspace_fragment>
      }`,
  }));
  useEffect(() => () => geo.dispose(), [geo]);
  mat.uniforms.kind.value = FALL[kind]; mat.uniforms.tint.value.set(design.tint); mat.uniforms.tint2.value.set(design.ornaments.colors[1] ?? design.lights.colors[0]);
  mat.blending = kind === "sparks" ? THREE.AdditiveBlending : THREE.NormalBlending;
  const still = reducedMotion();
  useFrame(({ clock }) => { mat.uniforms.t.value = clock.elapsedTime * (still ? 0.12 : 1); });
  if (kind === "none") return null;
  return <mesh geometry={geo} material={mat} frustumCulled={false} renderOrder={4} />;
}

/** Warm light on the ground. A real light would be charged to every pixel in the scene. */
const FloorGlow = ({ size }: { size: number }) => (
  <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} scale={size}><planeGeometry /><meshBasicMaterial map={glowTexture()} color="#ff9440" opacity={0.55} transparent depthWrite={false} blending={THREE.AdditiveBlending} /></mesh>
);

function Objects({ list }: { list: Design["objects"] }) {
  const train = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!train.current) return;
    train.current.children.forEach((c, i) => { const a = -clock.elapsedTime * 0.28 + i * 0.145; c.position.set(Math.cos(a) * 3.95, 0.1, Math.sin(a) * 3.95); c.rotation.y = -a + Math.PI; });
  });
  const track = useMemo(() => Array.from({ length: 84 }, (_, i) => (i / 84) * Math.PI * 2), []);
  const has = (o: Design["objects"][number]) => list.includes(o);
  const spot = (i: number, r = OBJECT_SPOTS[i][1], da = 0): [number, number, number] => { const a = OBJECT_SPOTS[i][0] + da; return [Math.sin(a) * r, 0, Math.cos(a) * r]; };
  const iron = <meshStandardMaterial color="#23252c" metalness={0.8} roughness={0.4} />;
  return (
    <group>
      {has("lanterns") && [0, 1].map((i) => (
        <group key={i} position={spot(i)} rotation={[0, 0.4 - i, 0]} scale={i ? 0.92 : 1.15}>
          {[0.03, 0.58].map((y) => <mesh key={y} position={[0, y, 0]} castShadow><boxGeometry args={[0.38, 0.05, 0.38]} />{iron}</mesh>)}
          {[-1, 1].flatMap((x) => [-1, 1].map((z) => <mesh key={`${x}${z}`} position={[x * 0.16, 0.3, z * 0.16]}><boxGeometry args={[0.03, 0.55, 0.03]} />{iron}</mesh>))}
          <mesh position={[0, 0.7, 0]} rotation={[0, Math.PI / 4, 0]} castShadow><coneGeometry args={[0.27, 0.2, 4]} />{iron}</mesh>
          <mesh position={[0, 0.86, 0]}><torusGeometry args={[0.07, 0.012, 8, 20]} />{iron}</mesh>
          <mesh position={[0, 0.17, 0]}><cylinderGeometry args={[0.075, 0.075, 0.22, 20]} /><meshStandardMaterial color="#f5e6c8" emissive="#ff9a3c" emissiveIntensity={0.35} /></mesh>
          <Flames points={[new THREE.Vector3(0, 0.29, 0)]} size={0.2} />
          <FloorGlow size={2.6} />
        </group>
      ))}
      {has("candles") && [0, 1].map((i) => <group key={i} position={spot(i, 2.95, i ? 0.12 : -0.12)}>
        {[[0, 0.52, 0], [0.2, 0.34, 0.1], [-0.13, 0.24, 0.19]].map(([x, h, z], k) => <mesh key={k} position={[x, h / 2, z]} castShadow><cylinderGeometry args={[0.085, 0.09, h, 22]} /><meshPhysicalMaterial color="#f3e7cf" roughness={0.55} emissive="#ffb066" emissiveIntensity={0.12} /></mesh>)}
        <Flames points={[new THREE.Vector3(0, 0.53, 0), new THREE.Vector3(0.2, 0.35, 0.1), new THREE.Vector3(-0.13, 0.25, 0.19)]} />
        <FloorGlow size={2.4} />
      </group>)}
      {has("snowman") && <group position={spot(1, 3.3, 0.18)} rotation={[0, 0.7, 0]}>
        {[[0.42, 0.36], [0.31, 0.93], [0.22, 1.36]].map(([r, y]) => <mesh key={y} position={[0, y, 0]} castShadow receiveShadow><sphereGeometry args={[r, 32, 24]} /><meshStandardMaterial color="#eef4ff" roughness={0.9} /></mesh>)}
        <mesh position={[0, 1.36, 0.29]} rotation={[Math.PI / 2, 0, 0]}><coneGeometry args={[0.035, 0.22, 10]} /><meshStandardMaterial color="#e0752a" /></mesh>
        {[[-0.08, 1.43, 0.195], [0.08, 1.43, 0.195], [0, 1.05, 0.29], [0, 0.92, 0.31]].map((p, i) => <mesh key={i} position={p as [number, number, number]}><sphereGeometry args={[0.025, 10, 8]} /><meshStandardMaterial color="#111" /></mesh>)}
        <mesh position={[0, 1.18, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.21, 0.055, 10, 28]} /><meshStandardMaterial color="#a3182a" roughness={0.9} /></mesh>
        <mesh position={[0.14, 1.0, 0.24]} rotation={[-0.2, 0, 0.1]}><boxGeometry args={[0.1, 0.34, 0.03]} /><meshStandardMaterial color="#a3182a" roughness={0.9} /></mesh>
        <mesh position={[0, 1.55, 0]}><cylinderGeometry args={[0.28, 0.28, 0.025, 28]} /><meshStandardMaterial color="#17181f" /></mesh><mesh position={[0, 1.7, 0]} castShadow><cylinderGeometry args={[0.17, 0.18, 0.28, 28]} /><meshStandardMaterial color="#17181f" /></mesh>
        {[1, -1].map((s) => <mesh key={s} position={[s * 0.46, 1.08, 0]} rotation={[0, 0, s * -0.95]}><cylinderGeometry args={[0.013, 0.02, 0.55, 6]} /><meshStandardMaterial color="#3b2616" /></mesh>)}
      </group>}
      {has("reindeer") && <group position={spot(0, 3.35, -0.2)} rotation={[0, 0.55, 0]} scale={1.05}>
        {(() => { const m = <meshStandardMaterial color="#a8794a" roughness={0.7} />; return <>
          <mesh position={[0, 0.72, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><capsuleGeometry args={[0.16, 0.5, 8, 20]} />{m}</mesh>
          {[-0.26, 0.26].flatMap((x) => [-0.08, 0.08].map((z) => <mesh key={`${x}${z}`} position={[x, 0.3, z]} castShadow><cylinderGeometry args={[0.03, 0.022, 0.62, 8]} />{m}</mesh>))}
          <mesh position={[0.4, 0.98, 0]} rotation={[0, 0, -0.5]} castShadow><capsuleGeometry args={[0.075, 0.34, 6, 14]} />{m}</mesh>
          <mesh position={[0.56, 1.2, 0]} rotation={[0, 0, 1.25]} castShadow><capsuleGeometry args={[0.08, 0.17, 6, 14]} />{m}</mesh>
          <mesh position={[0.7, 1.15, 0]}><sphereGeometry args={[0.04, 14, 10]} /><meshStandardMaterial color="#b3202e" emissive="#ff2a2a" emissiveIntensity={0.6} /></mesh>
          {[1, -1].map((s) => <group key={s} position={[0.49, 1.28, s * 0.05]} rotation={[s * 0.45, 0, 0.12]}>{[[0, 0.2, 0, 0.42], [0.07, 0.24, -0.7, 0.18], [-0.07, 0.33, 0.7, 0.2]].map(([x, y, r, l], i) => <mesh key={i} position={[x, y, 0]} rotation={[0, 0, r]}><cylinderGeometry args={[0.01, 0.015, l, 6]} /><meshStandardMaterial color="#6b4726" /></mesh>)}</group>)}
        </>; })()}
      </group>}
      {has("cottages") && [[-1.75, 4.3, 0.95], [1.62, 4.4, 0.8], [2.35, 4.2, 1.05]].map(([a, r, s], i) => <group key={i} position={[Math.sin(a) * r, 0, Math.cos(a) * r]} rotation={[0, a + Math.PI, 0]} scale={s}>
        <mesh position={[0, 0.32, 0]} castShadow><boxGeometry args={[0.9, 0.65, 0.7]} /><meshStandardMaterial color={["#7a3b2c", "#48596b", "#6b5a3a"][i]} roughness={0.9} /></mesh>
        {[1, -1].map((k) => <mesh key={k} position={[0, 0.85, k * 0.21]} rotation={[k * 0.85, 0, 0]} castShadow><boxGeometry args={[1.06, 0.07, 0.66]} /><meshStandardMaterial color="#eaf1fb" roughness={0.95} /></mesh>)}
        <mesh position={[0.25, 1.08, 0]}><boxGeometry args={[0.12, 0.3, 0.12]} /><meshStandardMaterial color="#4a2c22" /></mesh>
        {[-0.24, 0.24].map((x) => <mesh key={x} position={[x, 0.38, -0.356]} rotation={[0, Math.PI, 0]}><planeGeometry args={[0.18, 0.22]} /><meshBasicMaterial color="#ffc777" toneMapped={false} /></mesh>)}
      </group>)}
      {has("train") && <group>
        {[3.86, 4.04].map((r) => <mesh key={r} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}><ringGeometry args={[r, r + 0.022, 120]} /><meshStandardMaterial color="#b9bec8" metalness={0.9} roughness={0.3} side={THREE.DoubleSide} /></mesh>)}
        {track.map((a) => <mesh key={a} position={[Math.cos(a) * 3.96, 0.018, Math.sin(a) * 3.96]} rotation={[0, -a, 0]}><boxGeometry args={[0.32, 0.03, 0.06]} /><meshStandardMaterial color="#5b3a22" roughness={0.9} /></mesh>)}
        <group ref={train}>
          {["#9c1a2d", "#1f5540", "#d2a24a", "#22397a"].map((c, i) => <group key={c}>
            <mesh position={[0, i ? 0.16 : 0.2, 0]}><boxGeometry args={i ? [0.26, 0.2, 0.44] : [0.26, 0.28, 0.46]} /><meshPhysicalMaterial color={c} roughness={0.3} clearcoat={0.8} /></mesh>
            {i === 0 && <><mesh position={[0, 0.4, 0.13]}><boxGeometry args={[0.28, 0.14, 0.2]} /><meshPhysicalMaterial color="#1d1f27" roughness={0.3} /></mesh><mesh position={[0, 0.42, -0.14]}><cylinderGeometry args={[0.055, 0.035, 0.18, 14]} /><meshStandardMaterial color="#1d1f27" /></mesh></>}
            {[-0.13, 0.13].flatMap((x) => [-0.13, 0.13].map((z) => <mesh key={`${x}${z}`} position={[x, 0.04, z]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.06, 0.06, 0.03, 16]} /><meshStandardMaterial color="#c9973f" metalness={0.8} roughness={0.35} /></mesh>))}
          </group>)}
        </group>
      </group>}
    </group>
  );
}

/** The fireplace's light. It stays in every scene, dark when there is no fire, so the light count never changes. */
function FireLight({ on }: { on: boolean }) {
  const ref = useRef<THREE.PointLight>(null);
  useFrame(({ clock: { elapsedTime: t } }) => { if (ref.current) ref.current.intensity = on ? 26 + Math.sin(t * 9) * 2.5 + Math.sin(t * 23) * 1.8 : 0; });
  return <pointLight ref={ref} position={[-2.7, 1, -3]} color="#ff8436" intensity={0} distance={11} decay={1.7} />;
}

export function World({ design }: { design: Design }) {
  const { scene } = useThree();
  const c = skyColors(design), env = design.environment;
  useLayoutEffect(() => { scene.fog = new THREE.Fog(shade(c.low, -0.35), 11, 34); return () => { scene.fog = null; }; }, [scene, c.low]);
  const inside = env === "hearth";
  const far = shade(c.low, -0.45), near = shade(c.mid, -0.55);
  return (
    <>
      <Sky design={design} />
      {env === "forest" && <><Horizon kind="pines" layer={1} color={far} /><Horizon kind="pines" layer={0} color={near} /></>}
      {env === "aurora" && <><Horizon kind="peaks" layer={1} color={far} /><Horizon kind="pines" layer={0} color={near} /></>}
      {env === "city" && <><Horizon kind="city" layer={1} color={far} /><Horizon kind="city" layer={0} color={near} /><Bokeh color="#ffb06a" /></>}
      {env === "dusk" && <><Horizon kind="hills" layer={1} color={far} /><Horizon kind="hills" layer={0} color={near} /><Bokeh color="#ff9db0" /></>}
      {env === "cosmos" && <Horizon kind="peaks" layer={0} color={near} />}
      {inside && <Hearth />}
      <FireLight on={inside} />
      <Floor design={design} />
      <Falling design={design} />
      <Objects list={design.objects} />
      <hemisphereLight args={[inside ? "#ffd9b0" : c.low, inside ? "#1a0f08" : c.mid, inside ? 0.55 : 0.85]} />
      <directionalLight position={[-5, 6, -6]} color={inside ? "#ffb27a" : env === "dusk" ? "#ff9fae" : "#8fb4ff"} intensity={inside ? 0.4 : 1.5} />
      <spotLight position={[3.6, 7.4, 6.4]} angle={0.42} penumbra={1} color="#ffe2bd" intensity={135} distance={22} shadow-mapSize={[1024, 1024]} shadow-bias={-0.0006} shadow-normalBias={0.03} shadow-radius={5} />
    </>
  );
}
export { lerp };
