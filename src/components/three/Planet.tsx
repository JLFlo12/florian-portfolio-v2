import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { orbitFit, planetState } from './planetState';
import { makeSatelliteKit, metalEnvironment } from './satellites';
import { moonTextures } from './moonTexture';
import { useTheme } from '@/contexts/ThemeContext';
import { gpuTier } from '@/components/three/webgl';

/* ═══════════════════════════════════════════════════════════════
   PLANÈTE 3D (React Three Fiber)
   - noyau avec relief procédural + halo orange sur les bords
     (noire en thème sombre, ivoire et pêche en thème clair)
   - continents en points lumineux (façon hologramme)
   - anneau + poussière d'anneau, lune en orbite, étoiles
   - liaisons réseau lumineuses parcourues par des "paquets"
   - balise sur La Réunion avec étiquette HTML qui la suit
   - satellites du menu en orbite (accueil, ordinateur), avec leurs liens HTML
   ═══════════════════════════════════════════════════════════════ */

const ACCENT = new THREE.Color('#ff6a1f');
const CREAM = new THREE.Color('#ffe2c4');
const BASE = new THREE.Color('#150c07');

/* ——— Palettes : sombre (planète noire, néon additif) et claire (planète ivoire et pêche) ———
   Les shaders écrivent leur couleur telle quelle : en mode clair on leur donne
   directement les valeurs sRGB (raw) pour obtenir exactement les teintes voulues. */
const raw = (hex: string) => new THREE.Color(hex).convertLinearToSRGB();

interface Palette {
  light: boolean;
  accent: THREE.Color; dots: THREE.Color;              // bord du noyau, continents (sombre → éclairé)
  ocean: THREE.Color; ocean2: THREE.Color; land: THREE.Color; land2: THREE.Color;
  shade: THREE.Vector2; rim: number;                   // éclairage : ambiant + diffus, liseré orange
  halo: THREE.Color;
  ringA: THREE.Color; ringB: THREE.Color;
  linkA: THREE.Color; linkB: THREE.Color;              // liaisons depuis La Réunion / autres
  points: string; pointsOpacity: number; beacon: string;
}

const DARK: Palette = {
  light: false,
  accent: ACCENT, dots: CREAM,
  ocean: BASE, ocean2: BASE.clone().multiplyScalar(1.7), land: BASE.clone().multiplyScalar(2.4), land2: BASE.clone().multiplyScalar(3.6),
  shade: new THREE.Vector2(0.22, 1.05), rim: 0.6,
  halo: ACCENT,
  ringA: ACCENT, ringB: CREAM,
  linkA: CREAM, linkB: ACCENT,
  points: '#ffe2c4', pointsOpacity: 0.55, beacon: '#ffe2c4',
};

const LIGHT: Palette = {
  light: true,
  accent: raw('#ea580c'), dots: raw('#9a3412'),
  ocean: raw('#f8ecdf'), ocean2: raw('#f1dfcb'), land: raw('#f8c9a2'), land2: raw('#ef9d66'),
  shade: new THREE.Vector2(0.72, 0.36), rim: 0.5,
  halo: raw('#fb923c'),
  ringA: raw('#f97316'), ringB: raw('#fdba74'),
  linkA: raw('#9a3412'), linkB: raw('#ea580c'),
  points: '#c2410c', pointsOpacity: 0.4, beacon: '#9a3412',
};

/* Bruit simplex 3D (Ashima Arts / Stefan Gustavson, licence MIT) */
const NOISE = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1./289.))*289.;}
vec4 mod289(vec4 x){return x-floor(x*(1./289.))*289.;}
vec4 permute(vec4 x){return mod289(((x*34.)+1.)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1./6.,1./3.); const vec4 D=vec4(0.,.5,1.,2.);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.,i1.z,i2.z,1.))+i.y+vec4(0.,i1.y,i2.y,1.))+i.x+vec4(0.,i1.x,i2.x,1.));
  float n_=.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.+1.; vec4 s1=floor(b1)*2.+1.; vec4 sh=-step(h,vec4(0.));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
  vec4 m=max(.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.); m=m*m;
  return 42.*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
float landField(vec3 p){ return snoise(p*1.45)*.62 + snoise(p*3.3)*.28 + snoise(p*8.)*.1; }
`;

const LIGHT_DIR = new THREE.Vector3(-0.9, 0.55, 0.85).normalize();

/* Position sur la sphère à partir d'une latitude / longitude (degrés) */
const latLon = (lat: number, lon: number, r = 1) => {
  const phi = THREE.MathUtils.degToRad(90 - lat);
  const theta = THREE.MathUtils.degToRad(lon + 180);
  return new THREE.Vector3(-Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta)).multiplyScalar(r);
};
const REUNION = latLon(-21.11, 55.53, 1.012);
/* Mise en orbite (fin du hero) : la planète se pose en globe entier, exactement comme le globe qui ouvre la station
   des outils juste après (fondu enchaîné : la planète du hero devient celle de la station). Position et échelle selon la
   forme de l'écran : orbitFit (planetState.ts), calculé d'après la caméra de la station. */
const ORBIT = { z: 0, tilt: 0.3 };
// progression de la mise en orbite lue par les éléments de la planète (même courbe que le système)
const orbitOf = () => THREE.MathUtils.smoothstep(planetState.dive, 0.06, 0.86);

/* ——— Noyau de la planète ——— */
function Core({ palette }: { palette: Palette }) {
  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uLight: { value: LIGHT_DIR }, uAccent: { value: ACCENT },
      uOcean: { value: DARK.ocean }, uOcean2: { value: DARK.ocean2 }, uLand: { value: DARK.land }, uLand2: { value: DARK.land2 },
      uShade: { value: DARK.shade }, uRim: { value: DARK.rim },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal; varying vec3 vPos; varying vec3 vView;
      void main(){
        vPos = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        vView = normalize(-mv.xyz);
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: NOISE + /* glsl */ `
      uniform vec3 uLight; uniform vec3 uAccent;
      uniform vec3 uOcean; uniform vec3 uOcean2; uniform vec3 uLand; uniform vec3 uLand2;
      uniform vec2 uShade; uniform float uRim;
      varying vec3 vNormal; varying vec3 vPos; varying vec3 vView;
      void main(){
        vec3 p = normalize(vPos);
        float n = landField(p);
        float isLand = smoothstep(.08, .14, n);
        float bands = sin(p.y * 22. + snoise(p * 2.) * 2.) * .5 + .5;
        vec3 ocean = mix(uOcean, uOcean2, bands * .35);
        vec3 ground = mix(uLand, uLand2, smoothstep(.14, .5, n));
        vec3 col = mix(ocean, ground, isLand * .85);
        float diff = max(dot(vNormal, normalize(uLight)), 0.);
        col *= uShade.x + diff * uShade.y;
        float fres = pow(1. - max(dot(vNormal, vView), 0.), 2.6);
        col += uAccent * fres * uRim;
        gl_FragColor = vec4(col, 1.);
      }`,
  }), []);
  // en orbite, le liseré orange s'atténue : l'horizon reste discret, comme celui de la station
  const rimBase = useRef(palette.rim);
  useFrame(() => { material.uniforms.uRim.value = rimBase.current * (1 - 0.45 * orbitOf()); });
  useEffect(() => {
    const u = material.uniforms;
    u.uAccent.value = palette.accent;
    u.uOcean.value = palette.ocean; u.uOcean2.value = palette.ocean2;
    u.uLand.value = palette.land; u.uLand2.value = palette.land2;
    u.uShade.value = palette.shade; u.uRim.value = palette.rim;
    rimBase.current = palette.rim;
  }, [material, palette]);
  return (
    <mesh material={material}>
      <sphereGeometry args={[1, 96, 96]} />
    </mesh>
  );
}

/* ——— Continents en points lumineux ——— */
function DotLand({ palette }: { palette: Palette }) {
  const gl = useThree((s) => s.gl);
  const { geometry, material } = useMemo(() => {
    const count = 11000;
    const positions = new Float32Array(count * 3);
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < count; i++) {
      const y = 1 - (i / (count - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const th = golden * i;
      positions.set([Math.cos(th) * r * 1.004, y * 1.004, Math.sin(th) * r * 1.004], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uSize: { value: 4.2 }, uPixelRatio: { value: 1 }, uLight: { value: LIGHT_DIR },
        uAccent: { value: ACCENT }, uCream: { value: CREAM },
      },
      vertexShader: NOISE + /* glsl */ `
        uniform float uSize; uniform float uPixelRatio; uniform vec3 uLight;
        varying float vLand; varying float vLit;
        void main(){
          vec3 p = normalize(position);
          vLand = smoothstep(.1, .15, landField(p));
          vec4 mv = modelViewMatrix * vec4(position, 1.);
          vec3 nrm = normalize(normalMatrix * p);
          vLit = max(dot(nrm, normalize(uLight)), 0.);
          gl_PointSize = uSize * uPixelRatio * vLand * (2. / -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uAccent; uniform vec3 uCream;
        varying float vLand; varying float vLit;
        void main(){
          if (vLand < .5) discard;
          vec2 c = gl_PointCoord - .5;
          if (dot(c, c) > .25) discard;
          vec3 col = mix(uAccent, uCream, smoothstep(.2, .75, vLit));
          gl_FragColor = vec4(col, .5 + vLit * .5);
        }`,
    });
    return { geometry: geo, material: mat };
  }, []);
  useEffect(() => { material.uniforms.uPixelRatio.value = gl.getPixelRatio(); }, [gl, material]);
  useEffect(() => {
    material.uniforms.uAccent.value = palette.accent;
    material.uniforms.uCream.value = palette.dots;
  }, [material, palette]);
  return <points geometry={geometry} material={material} />;
}

/* ——— Halo atmosphérique ———
   Sombre : lueur additive. Clair : voile pêche translucide (l'additif donnerait
   un néon criard et un liseré gris sur un fond clair). */
function Atmosphere({ palette }: { palette: Palette }) {
  const material = useMemo(() => new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: ACCENT }, uSoft: { value: 0 }, uK: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      void main(){ vNormal = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uSoft, uK; varying vec3 vNormal;
      void main(){
        float i = pow(max(.72 - dot(vNormal, vec3(0., 0., 1.)), 0.), 3.2) * uK;
        gl_FragColor = uSoft > .5 ? vec4(uColor, i * 1.1) : vec4(uColor * i * 2.4, i);
      }`,
  }), []);
  useEffect(() => {
    material.uniforms.uColor.value = palette.halo;
    material.uniforms.uSoft.value = palette.light ? 1 : 0;
    material.blending = palette.light ? THREE.NormalBlending : THREE.AdditiveBlending;
    material.needsUpdate = true;
  }, [material, palette]);
  // en orbite, le halo s'éteint presque : il ne reste qu'une fine lueur au-dessus de l'horizon
  useFrame(() => { material.uniforms.uK.value = 1 - 0.55 * orbitOf(); });
  return (
    <mesh material={material} scale={1.2}>
      <sphereGeometry args={[1, 64, 64]} />
    </mesh>
  );
}

/* ——— Liaisons réseau entre points (dont La Réunion) avec paquets lumineux ——— */
function Links({ palette }: { palette: Palette }) {
  const arcs = useMemo(() => {
    const rand = (seed: number) => { const x = Math.sin(seed * 9301.1) * 49297.3; return x - Math.floor(x); };
    const point = (s: number) => latLon(rand(s) * 140 - 70, rand(s + 7.3) * 360 - 180, 1.005);
    const list: { geometry: THREE.TubeGeometry; material: THREE.ShaderMaterial }[] = [];
    for (let i = 0; i < 12; i++) {
      const a = i < 6 ? REUNION.clone() : point(i * 3.1 + 1);
      const b = point(i * 5.7 + 11);
      const mid = a.clone().add(b).normalize().multiplyScalar(1 + a.distanceTo(b) * 0.38);
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      const material = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uOffset: { value: rand(i + 3.3) }, uColor: { value: i < 6 ? CREAM : ACCENT }, uFade: { value: 1 } },
        vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
        fragmentShader: /* glsl */ `
          uniform float uTime; uniform float uOffset; uniform vec3 uColor; uniform float uFade; varying vec2 vUv;
          void main(){
            float head = fract(uTime * .22 + uOffset);
            float d = vUv.x - head;
            float trail = smoothstep(-.22, 0., d) * (1. - smoothstep(0., .015, d));
            float a = .1 + trail * 1.3;
            gl_FragColor = vec4(uColor * (.6 + trail) * uFade, a * uFade);
          }`,
      });
      list.push({ geometry: new THREE.TubeGeometry(curve, 72, 0.0045, 6, false), material });
    }
    return list;
  }, []);
  useEffect(() => {
    arcs.forEach(({ material }, i) => {
      material.uniforms.uColor.value = i < 6 ? palette.linkA : palette.linkB;
      material.blending = palette.light ? THREE.NormalBlending : THREE.AdditiveBlending;
      material.needsUpdate = true;
    });
  }, [arcs, palette]);
  useFrame((state) => {
    // Les liaisons s'effacent pendant la plongée (sinon elles deviennent d'énormes faisceaux)
    const fade = 1 - THREE.MathUtils.smoothstep(planetState.dive, 0.18, 0.42);
    arcs.forEach(({ material }) => { material.uniforms.uTime.value = state.clock.elapsedTime; material.uniforms.uFade.value = fade; });
  });
  return <group>{arcs.map((arc, i) => <mesh key={i} geometry={arc.geometry} material={arc.material} />)}</group>;
}

/* ——— Balise La Réunion + étiquette HTML qui la suit ——— */
function Beacon({ label, palette }: { label: React.RefObject<HTMLDivElement>; palette: Palette }) {
  const group = useRef<THREE.Group>(null);
  const pulse = useRef<THREE.Mesh>(null);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const tmp = useMemo(() => ({ world: new THREE.Vector3(), center: new THREE.Vector3(), toCam: new THREE.Vector3(), normal: new THREE.Vector3() }), []);
  // Oriente la balise vers l'extérieur de la planète (axe Z local = normale au sol)
  const orientation = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), REUNION.clone().normalize()), []);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (pulse.current) {
      const k = (t * 0.8) % 1;
      pulse.current.scale.setScalar(1 + k * 3);
      (pulse.current.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.9;
    }
    if (!group.current || !label.current) return;
    // La balise disparaît quand on fonce dessus
    group.current.scale.setScalar(Math.max(0.001, 1 - THREE.MathUtils.smoothstep(planetState.dive, 0.18, 0.4)));
    group.current.getWorldPosition(tmp.world);
    group.current.parent!.getWorldPosition(tmp.center);
    tmp.normal.copy(tmp.world).sub(tmp.center).normalize();
    tmp.toCam.copy(camera.position).sub(tmp.world).normalize();
    const facing = THREE.MathUtils.smoothstep(tmp.normal.dot(tmp.toCam), 0.05, 0.35);
    const v = tmp.world.clone().project(camera);
    label.current.style.transform = `translate3d(${(v.x * 0.5 + 0.5) * size.width}px, ${(-v.y * 0.5 + 0.5) * size.height}px, 0)`;
    const diveFade = 1 - THREE.MathUtils.smoothstep(planetState.dive, 0.02, 0.18);
    label.current.style.opacity = String(facing * diveFade * (planetState.ready ? 1 : 0));
  });

  return (
    <group position={REUNION}>
      <group ref={group} quaternion={orientation}>
        <mesh><sphereGeometry args={[0.02, 16, 16]} /><meshBasicMaterial color={palette.beacon} toneMapped={false} /></mesh>
        <mesh ref={pulse}><ringGeometry args={[0.022, 0.03, 40]} /><meshBasicMaterial color={ACCENT} transparent side={THREE.DoubleSide} depthWrite={false} toneMapped={false} /></mesh>
        <mesh position={[0, 0, 0.07]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.003, 0.003, 0.14, 6]} /><meshBasicMaterial color={palette.beacon} toneMapped={false} /></mesh>
      </group>
    </group>
  );
}

/* ——— Anneau + poussière ——— */
function Ring({ palette }: { palette: Palette }) {
  const dust = useRef<THREE.Points>(null);
  const material = useMemo(() => new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: false,
    uniforms: { uAccent: { value: ACCENT }, uCream: { value: CREAM }, uFade: { value: 1 } },
    vertexShader: /* glsl */ `varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: NOISE + /* glsl */ `
      uniform vec3 uAccent; uniform vec3 uCream; uniform float uFade; varying vec3 vPos;
      void main(){
        float t = (length(vPos.xy) - 1.5) / .85;
        float bands = .5 + .5 * sin(t * 70.) * .5 + snoise(vec3(t * 18., 0., 0.)) * .3;
        float a = smoothstep(0., .08, t) * (1. - smoothstep(.82, 1., t)) * (.18 + bands * .32);
        a *= 1. - (smoothstep(.44, .47, t) * (1. - smoothstep(.53, .56, t))) * .85;
        gl_FragColor = vec4(mix(uAccent, uCream, t), a * uFade);
      }`,
  }), []);
  const dustGeometry = useMemo(() => {
    const count = 2200;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.55 + Math.random() * 0.75;
      arr.set([Math.cos(a) * r, Math.sin(a) * r, (Math.random() - 0.5) * 0.03], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    return g;
  }, []);
  useEffect(() => {
    material.uniforms.uAccent.value = palette.ringA;
    material.uniforms.uCream.value = palette.ringB;
  }, [material, palette]);
  const ring = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (dust.current) dust.current.rotation.z += dt * 0.03;
    // l'anneau s'efface quand la caméra monte en orbite
    const fade = 1 - THREE.MathUtils.smoothstep(planetState.dive, 0.08, 0.4);
    material.uniforms.uFade.value = fade;
    if (dust.current) (dust.current.material as THREE.PointsMaterial).opacity = palette.pointsOpacity * fade;
    if (ring.current) ring.current.visible = fade > 0.005;
  });
  return (
    <group ref={ring} rotation={[-Math.PI / 2 + 0.36, 0, 0.28]}>
      <mesh material={material}><ringGeometry args={[1.5, 2.35, 180, 1]} /></mesh>
      <points ref={dust} geometry={dustGeometry}>
        <pointsMaterial color={palette.points} size={1.4} sizeAttenuation={false} transparent opacity={palette.pointsOpacity} depthWrite={false} />
      </points>
    </group>
  );
}

/* ——— Lune en orbite : mers, cratères et relief dessinés au chargement (moonTexture) ; comme la nôtre, elle montre
   toujours la même face à sa planète ——— */
function Moon() {
  const ref = useRef<THREE.Mesh>(null);
  const { map, bumpMap } = useMemo(moonTextures, []);
  useEffect(() => () => { map.dispose(); bumpMap.dispose(); }, [map, bumpMap]);
  useFrame((state) => {
    const t = state.clock.elapsedTime * 0.18;
    const m = ref.current;
    if (!m) return;
    m.position.set(Math.cos(t) * 3.1, Math.sin(t) * 0.55, Math.sin(t) * 3.1);
    m.rotation.y = -t + Math.PI;   // rotation synchrone : la même face tournée vers la planète
    m.scale.setScalar(Math.max(0.001, 1 - THREE.MathUtils.smoothstep(planetState.dive, 0, 0.3)));
  });
  return (
    <mesh ref={ref}>
      <sphereGeometry args={[0.1, 48, 32]} />
      <meshStandardMaterial map={map} bumpMap={bumpMap} bumpScale={2.5} roughness={1} metalness={0} />
    </mesh>
  );
}

/* ——— Étoiles ——— */
function Stars({ palette }: { palette: Palette }) {
  const geometry = useMemo(() => {
    const count = 900;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(9 + Math.random() * 12);
      arr.set([v.x, v.y, v.z], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    return g;
  }, []);
  const ref = useRef<THREE.Points>(null);
  useFrame((_, dt) => {
    if (!ref.current) return;
    ref.current.rotation.y += dt * 0.004;
    // en orbite, elles s'effacent : au fondu enchaîné, le ciel est le fond du site, comme au début de la station
    (ref.current.material as THREE.PointsMaterial).opacity = palette.pointsOpacity * (1 - orbitOf());
  });
  return (
    <points ref={ref} geometry={geometry}>
      <pointsMaterial color={palette.points} size={1.2} sizeAttenuation={false} transparent opacity={palette.pointsOpacity} depthWrite={false} />
    </points>
  );
}

/* ——— Satellites du menu en orbite (accueil, ordinateur) ———
   Au repos, ils entourent la planète en arc, du haut à gauche jusqu'en bas à droite (le bas à gauche
   est pris par le titre) — p : position, en rayons de planète, x vers la droite, y vers le haut,
   z vers le visiteur. Au scroll (plongée), chacun tourne autour d'elle sur sa propre orbite (il part
   vers w ; turn : angle parcouru), tous dans le même sens : Accueil passe devant la planète, Projets
   descend à gauche, À propos puis Jarvis passent derrière, Contact passe dessous ; puis ils
   s'effacent quand la caméra fonce vers La Réunion.
   Les liens HTML (OrbitNav, via planetState.sats) suivent leur position à l'écran. */
const ORBITS: { p: [number, number, number]; w: [number, number, number]; turn: number; s: number; rz: number }[] = [
  { p: [-1.52, 0.88, 0.35], w: [0.3, -0.4, 1], turn: 2.6, s: 1, rz: 0.08 },      // Accueil : en haut à gauche
  { p: [-0.39, 1.45, -0.25], w: [-1, 0, -0.6], turn: 2.8, s: 0.85, rz: -0.12 },   // Projets : au-dessus
  { p: [0.82, 1.38, 0.2], w: [0.6, -0.2, -1], turn: 3.0, s: 0.9, rz: 0.05 },      // À propos : en haut à droite
  { p: [1.58, 0.28, 0.45], w: [-0.2, -1, 0.3], turn: 2.6, s: 0.85, rz: -0.07 },   // Contact : à droite
  { p: [1.13, -1.13, 0.3], w: [-1, -0.3, -0.8], turn: 3.0, s: 0.95, rz: 0.1 },    // Jarvis : en bas à droite
];
const SAT_SIZE = 0.011; // taille des modèles (environ 45 unités de large) en rayons de planète

function OrbitSatellites({ system }: { system: React.RefObject<THREE.Group> }) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const root = useRef<THREE.Group>(null);
  const { kit, env, rigs, orbits } = useMemo(() => {
    const env = metalEnvironment(gl);
    const kit = makeSatelliteKit(env.texture);
    const rigs = ORBITS.map((_, i) => kit.rig(i));
    const orbits = ORBITS.map((o) => {
      const p = new THREE.Vector3(...o.p);
      return { ...o, p, axis: p.clone().cross(new THREE.Vector3(...o.w)).normalize() };
    });
    return { kit, env, rigs, orbits };
  }, [gl]);
  useEffect(() => () => { kit.dispose(); env.dispose(); }, [kit, env]);
  const st = useRef({ dive: 0, appear: 0, on: true, moving: false, hidden: [] as boolean[] });
  const tmp = useMemo(() => ({ q: new THREE.Quaternion(), world: new THREE.Vector3(), center: new THREE.Vector3(), toSat: new THREE.Vector3(), toCenter: new THREE.Vector3() }), []);

  useFrame((state, dt) => {
    const sys = system.current;
    const group = root.current;
    if (!sys || !group) return;
    const { damp, smoothstep, clamp } = THREE.MathUtils;
    const s = st.current;
    const t = state.clock.elapsedTime;
    s.dive = damp(s.dive, planetState.dive, 7, dt);
    if (planetState.ready) s.appear = Math.min(1, s.appear + dt / 2.4);
    const d = s.dive;
    const vanish = 1 - smoothstep(d, 0.07, 0.17);   // partis avant que le manifeste apparaisse (0,14) : ils passaient sur ses mots
    const run = Math.pow(clamp(d / 0.6, 0, 1), 1.15);

    // Les orbites suivent la planète (position, taille ; pendant la plongée, elles grandissent moins
    // vite qu'elle : les satellites restent à l'écran), avec un léger parallaxe à la souris
    group.position.copy(sys.position);
    const grow = sys.scale.x;
    group.scale.setScalar(grow <= 1 ? grow : 1 + (grow - 1) * 0.5);
    const free = 1 - smoothstep(d, 0, 0.32);
    group.rotation.set(planetState.py * 0.08 * free, planetState.px * 0.12 * free, 0);
    sys.getWorldPosition(tmp.center);
    const radius = sys.scale.x;
    kit.blink(t);

    rigs.forEach((r, i) => {
      const o = orbits[i];
      kit.animate(r, dt, t, i === 0, planetState.satHover === i);
      tmp.q.setFromAxisAngle(o.axis, o.turn * run + Math.sin(t * 0.25 + i * 1.9) * 0.035);
      r.holder.position.copy(o.p).applyQuaternion(tmp.q);
      r.holder.position.y += Math.sin(t * 1.1 + i * 0.9) * 0.025;
      const pop = smoothstep(s.appear, 0.25 + i * 0.1, 0.55 + i * 0.1);
      r.holder.scale.setScalar(Math.max(0.0001, SAT_SIZE * o.s * pop * vanish * (1.04 + r.h * 0.18)));
      r.tilt.rotation.x = 0.28 + Math.sin(t * 0.8 + i) * 0.1 - r.h * 0.15;
      r.tilt.rotation.z = o.rz + Math.sin(t * 0.6 + i * 1.7) * 0.08;

      // Lien HTML posé sur le satellite ; masqué quand le satellite passe derrière la planète
      const link = planetState.sats[i];
      if (!link) return;
      r.holder.getWorldPosition(tmp.world);
      tmp.toSat.copy(tmp.world).sub(camera.position);
      const dist = tmp.toSat.length();
      tmp.toSat.divideScalar(dist);
      tmp.toCenter.copy(tmp.center).sub(camera.position);
      const along = tmp.toCenter.dot(tmp.toSat);
      const off = Math.sqrt(Math.max(0, tmp.toCenter.lengthSq() - along * along));
      const behind = off < radius && dist > along - Math.sqrt(radius * radius - off * off);
      const hidden = behind || pop * vanish < 0.5;
      if (hidden !== s.hidden[i]) { s.hidden[i] = hidden; link.dataset.hidden = String(hidden); }
      const v = tmp.world.project(camera);
      link.style.transform = `translate3d(${(v.x * 0.5 + 0.5) * size.width}px, ${(-v.y * 0.5 + 0.5) * size.height}px, 0)`;
    });

    // Tant que les satellites sont dans le ciel : pas de pilule en verre liquide, boutons 3D dans l'en-tête
    const on = vanish > 0.5;
    if (on !== s.on) { s.on = on; document.documentElement.toggleAttribute('data-orbit-nav', on); }
    // Dès qu'on scrolle, le nom de la page en cours ne reste plus affiché (seulement au survol)
    const moving = d > 0.04;
    if (moving !== s.moving) { s.moving = moving; planetState.sats[0]?.parentElement?.toggleAttribute('data-moving', moving); }
  });

  return <group ref={root}>{rigs.map((r, i) => <primitive key={i} object={r.holder} />)}</group>;
}

/* ——— Assemblage + mouvements (intro, souris, scroll) ——— */
function System({ system, label, reduced, palette }: { system: React.RefObject<THREE.Group>; label: React.RefObject<HTMLDivElement>; reduced: boolean; palette: Palette }) {
  const spin = useRef<THREE.Group>(null);
  const intro = useRef(reduced ? 1 : 0);
  const dive = useRef(0);
  const freeSpin = useRef(0);
  const size = useThree((s) => s.size);

  useFrame((_, dt) => {
    if (!system.current || !spin.current) return;
    const { damp, clamp, lerp, smoothstep } = THREE.MathUtils;
    if (planetState.ready && intro.current < 1) intro.current = Math.min(1, intro.current + dt / 2.2);
    const i = 1 - Math.pow(1 - intro.current, 3);
    const aspect = size.width / size.height;
    const fit = clamp(aspect / 1.15, 0.62, 1);

    // Mise en orbite : 0 = hero, 1 = la caméra est en orbite, la planète est un horizon en bas de l'écran
    dive.current = damp(dive.current, planetState.dive, 6, dt);
    const o = smoothstep(dive.current, 0.06, 0.86);   // orbite atteinte avant le fondu vers la station (0,88 → 1)
    if (!reduced) freeSpin.current += dt * (0.07 - 0.045 * o);
    spin.current.rotation.y = freeSpin.current;
    planetState.spin = freeSpin.current;
    planetState.spinAt = performance.now();

    const free = 1 - o;
    system.current.rotation.x = damp(system.current.rotation.x, lerp(0.18 + planetState.py * 0.22, ORBIT.tilt, o), 4, dt);
    system.current.rotation.y = damp(system.current.rotation.y, (planetState.px * 0.35 - (1 - i) * 1.2) * free, 3, dt);
    system.current.rotation.z = -0.32 * free;
    const heroX = aspect > 1 ? 1.25 * fit : 0;
    // écran en hauteur (téléphone) : planète remontée, pour que son anneau ne passe pas derrière le nom
    const heroY = aspect < 0.9 ? 0.55 + (0.9 - aspect) * 1.35 : 0;
    // un grand horizon sous le manifeste, qui descend : à la fin, un liseré en bas de l'écran
    const end = orbitFit(aspect);
    system.current.position.set(lerp(heroX, 0, o), lerp(heroY, end.y, o), lerp(0, ORBIT.z, o));
    const base = (0.55 + i * 0.45) * fit;
    system.current.scale.setScalar(Math.max(0.001, lerp(base, end.scale, o)));
  });

  return (
    <group ref={system} rotation={[0.18, 0, -0.32]}>
      <group ref={spin}>
        <Core palette={palette} />
        <DotLand palette={palette} />
        <Links palette={palette} />
        <Beacon label={label} palette={palette} />
      </group>
      <Atmosphere palette={palette} />
      <Ring palette={palette} />
      <Moon />
    </group>
  );
}

const Planet = ({ label, visible, orbit }: { label: React.RefObject<HTMLDivElement>; visible: boolean; orbit: boolean }) => {
  const { theme } = useTheme();
  const system = useRef<THREE.Group>(null);
  const palette = theme === 'light' ? LIGHT : DARK;
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  return (
    <Canvas
      dpr={[1, gpuTier() === 'low' ? 1 : coarse ? 1.3 : 1.6]}
      gl={{ antialias: !coarse && gpuTier() === 'high', alpha: true, powerPreference: 'high-performance' }}
      camera={{ fov: 35, near: 0.1, far: 100, position: [0, 0, 7] }}
      frameloop={reduced ? 'demand' : visible ? 'always' : 'never'}
    >
      <ambientLight intensity={0.25} />
      <directionalLight position={[-6, 4, 5]} intensity={2.2} />
      <Stars palette={palette} />
      <System system={system} label={label} reduced={reduced} palette={palette} />
      {/* Après System : ses mouvements sont calculés avant ceux des satellites, à chaque image */}
      {orbit && !reduced && <OrbitSatellites system={system} />}
    </Canvas>
  );
};

export default Planet;
