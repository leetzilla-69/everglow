import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import type { Design } from "@/lib/design";
import { reducedMotion } from "./util";

const PATTERN = { steady: 0, twinkle: 1, chase: 2, breathe: 3, off: 4 } as const;

/** Glowing bulbs, animated on the GPU. One draw call for any number of lights. */
export function Fairy({ points, lights, size = 1 }: { points: THREE.Vector3[]; lights: Design["lights"]; size?: number }) {
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry().setFromPoints(points);
    g.setAttribute("aSeed", new THREE.Float32BufferAttribute(points.map((_, i) => i), 1));
    return g;
  }, [points]);
  const mat = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { t: { value: 0 }, mode: { value: 0 }, px: { value: 1 }, cols: { value: Array.from({ length: 5 }, () => new THREE.Color()) }, n: { value: 1 } },
    vertexShader: `
      attribute float aSeed; uniform float t, px; uniform int mode; uniform vec3 cols[5]; uniform float n; varying vec3 c; varying float b;
      float h(float x){ return fract(sin(x*91.17)*4375.5); }
      void main(){
        int k = int(mod(aSeed, n)); c = cols[0]; for (int i=0;i<5;i++) if (i==k) c = cols[i];
        b = 1.0;
        if (mode==1) b = .35 + .65*pow(.5+.5*sin(t*(1.2+h(aSeed)*2.6)+h(aSeed+3.)*6.28), 2.);
        else if (mode==2) b = .18 + .95*pow(.5+.5*sin(aSeed*.42 - t*3.2), 4.);
        else if (mode==3) b = .3 + .7*(.5+.5*sin(t*1.3));
        vec4 p = modelViewMatrix * vec4(position,1.);
        gl_Position = projectionMatrix * p; gl_PointSize = px * (.75+.5*h(aSeed+9.)) * (.7+.3*b) / -p.z;
      }`,
    fragmentShader: `
      varying vec3 c; varying float b;
      void main(){ float d = length(gl_PointCoord-.5)*2.; float core = smoothstep(.2,.03,d); float halo = pow(max(0.,1.-d),2.6);
        gl_FragColor = vec4(mix(c, vec3(1.), core*.75)*(core*1.8+halo*1.05)*b, 1.); }`,
  }), []);
  useEffect(() => () => geo.dispose(), [geo]);
  useEffect(() => () => mat.dispose(), [mat]);
  mat.uniforms.mode.value = PATTERN[lights.pattern];
  mat.uniforms.n.value = lights.colors.length;
  lights.colors.forEach((c, i) => mat.uniforms.cols.value[i].set(c));
  const still = reducedMotion();
  useFrame(({ clock, size: s, gl }) => {
    mat.uniforms.t.value = still ? 1 : clock.elapsedTime;
    mat.uniforms.px.value = s.height * gl.getPixelRatio() * 0.62 * size;
  });
  if (lights.pattern === "off") return null;
  return <points geometry={geo} material={mat} frustumCulled={false} renderOrder={3} />;
}
