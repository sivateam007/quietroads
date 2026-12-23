import * as THREE from 'three';

/* ------------------------------------------------------------------
   Quiet Roads — an original, dependency-light endless driving toy.
   Geometry, worlds and vehicles are generated in code; surface textures and
   HDRI lighting come from CC0 Poly Haven assets (see assets/cc0/SOURCES.md).
------------------------------------------------------------------ */

/* Experimental combat/survival layer. Kept behind a flag while it is built in
   stages so the original driving game stays stable: add ?combat=1 to try it. */
const URL_PARAMS = new URLSearchParams(location.search);
const COMBAT_ENABLED = URL_PARAMS.get('combat') === '1';
const TOUCH_MEDIA = window.matchMedia('(hover: none) and (pointer: coarse)');

/* Device preferences. URL overrides keep the layouts testable from a desktop. */
const QUALITY_LEVELS = [
  { name: 'HIGH', pixelRatio: 2, shadows: true, bloom: 1 },
  { name: 'BALANCED', pixelRatio: 1.25, shadows: true, bloom: 0.65 },
  { name: 'LOW', pixelRatio: 1, shadows: false, bloom: 0 },
];
const SPEED_STEPS = [5, 10, 15];
// Scenery density follows the device preset so phones keep a playable frame rate.
const QUALITY_DENSITY = [1, 0.75, 0.5];
const COMPACT_MODES = ['AUTO', 'ON', 'OFF'];
const qualityParam = String(URL_PARAMS.get('quality') || '').toLowerCase();
let qualityIndex = qualityParam === 'low' ? 2 : qualityParam === 'balanced' ? 1
  : qualityParam === 'high' ? 0 : TOUCH_MEDIA.matches ? 1 : 0;
let speedStepIndex = 1;
let compactMode = URL_PARAMS.get('compact') === '1' ? 1 : URL_PARAMS.get('compact') === '0' ? 2 : 0;
let touchOverride = URL_PARAMS.get('mobile') === '1' ? true
  : URL_PARAMS.get('mobile') === '0' ? false : null;
let rotateHintDismissed = false;

const CFG = {
  step: 2.5,             // distance between road samples (metres)
  chunkLength: 250,      // must be an exact multiple of step
  halfWidth: 7,          // road half width
  behind: 1,             // chunks kept behind the car
  ahead: 5,              // chunks kept ahead of the car
  maxSpeed: 42,          // m/s (~150 km/h)
  fogNear: 70,
  fogFar: 520,
  worldHalfWidth: COMBAT_ENABLED ? 1200 : 420,
  roamHalfWidth: COMBAT_ENABLED ? 900 : 260,
};

/* Original seasonal presets. Only the numbers change — no borrowed art. */
const STYLES = [
  { name: 'SUNNY', warm: 0xffe9b8, snow: 0xe9f2f5, gravel: 0xc7b79b,
    leaf: 0xffffff, fog: 0xdbe8e6, sky: 0x5d9dc9, sun: 0xfff2da,
    dir: [-0.5, 0.77, -0.39], density: 0.0024, stars: 0, night: false },
  { name: 'AUTUMN', warm: 0xffc177, snow: 0xf0dfc2, gravel: 0xb69c78,
    leaf: 0xffb26b, fog: 0xe8dcc8, sky: 0x6f9fc4, sun: 0xffd9a0,
    dir: [-0.62, 0.68, -0.4], density: 0.0027, stars: 0, night: false },
  { name: 'WINTER', warm: 0xdfeaf2, snow: 0xffffff, gravel: 0xaeb9bd,
    leaf: 0xbdd2dd, fog: 0xe6eef2, sky: 0x7fa3bd, sun: 0xeaf2ff,
    dir: [-0.4, 0.82, -0.42], density: 0.0031, stars: 0, night: false },
  { name: 'DESERT', warm: 0xffd39a, snow: 0xf2e2c6, gravel: 0xd8ba8b,
    leaf: 0xc9b072, fog: 0xe9dcc4, sky: 0x78a9cf, sun: 0xffe6b0,
    dir: [-0.55, 0.84, -0.28], density: 0.0019, stars: 0, night: false },
  { name: 'MOON', warm: 0x8fa3ad, snow: 0xbccbd3, gravel: 0x74818a,
    leaf: 0x86969d, fog: 0x354b5c, sky: 0x16283a, sun: 0xd6e6f5,
    dir: [0.42, 0.40, -0.81], density: 0.0022, stars: 1, night: true },
  { name: 'SUNSET', warm: 0xffb27a, snow: 0xf4d9c0, gravel: 0xc99a77,
    leaf: 0xff9d68, fog: 0xe8bfa3, sky: 0x7c6a8c, sun: 0xffb06a,
    dir: [-0.82, 0.20, -0.53], density: 0.0028, stars: 0, night: false },
  { name: 'MIST', warm: 0xcad6d2, snow: 0xe4ecea, gravel: 0xaeb8b4,
    leaf: 0xaebdb5, fog: 0xc9d6d3, sky: 0x92a9a8, sun: 0xe6efeb,
    dir: [-0.35, 0.88, -0.32], density: 0.0052, stars: 0, night: false },
];
let styleIndex = 0;

/* Location presets change the terrain, vegetation and roadside character —
   the equivalent of choosing a world, without borrowing any world data. */
const WORLDS = [
  { name: 'HILLS', hill: 1.0, ridge: 0, trees: 230, broad: 0.34, grass: 260,
    bushes: 120, rocks: 20, ground: 0xffffff, road: 0xffffff, rail: false },
  { name: 'MOUNTAINS', hill: 2.5, ridge: 5.5, trees: 180, broad: 0.20, grass: 180,
    bushes: 80, rocks: 42, ground: 0xb9c2c4, road: 0xdfe3e2, rail: true },
  { name: 'WOODLAND', hill: 0.75, ridge: 0, trees: 340, broad: 0.58, grass: 360,
    bushes: 190, rocks: 12, ground: 0xa8bd9a, road: 0xe7e4d8, rail: false },
  { name: 'DESERT', hill: 1.35, ridge: 2.0, trees: 55, broad: 0.12, grass: 70,
    bushes: 45, rocks: 64, ground: 0xe0b98c, road: 0xf0dec0, rail: false },
];
let worldIndex = 0;

/* One-tap scenes for the phone HUD. These combine the independent location and
   sky/season menus into a small tour of the requested looks. */
const ENV_PRESETS = [
  { world: 0, style: 0, name: 'HILLS · SUNNY' },
  { world: 1, style: 0, name: 'MOUNTAINS' },
  { world: 3, style: 3, name: 'DESERT' },
  { world: 0, style: 4, name: 'MOONLIT HILLS' },
  { world: 2, style: 5, name: 'WOODLAND SUNSET' },
  { world: 1, style: 2, name: 'SNOWY PEAKS' },
];

/* Road-style presets reshape the same deterministic centreline rather than
   swapping in copied track data. */
const ROAD_STYLES = [
  { name: 'NORMAL', curve: 1.0, halfWidth: 7.0, bank: 1.0 },
  { name: 'WINDING', curve: 1.85, halfWidth: 6.2, bank: 1.25 },
  { name: 'STRAIGHT', curve: 0.34, halfWidth: 8.0, bank: 0.5 },
  { name: 'ALPINE', curve: 2.35, halfWidth: 5.8, bank: 1.6 },
];
let roadStyleIndex = 0;
let worldSeed = 'b87837d7';
let seedPhase = [0, 0, 0, 0];

/* Original vehicle presets. Each changes both the procedural geometry and
   the driving feel; none use meshes or data from another game. */
const VEHICLES = [
  {
    name: 'SEDAN', style: 'sedan', color: 0xb6523c, width: 2.02, length: 4.70,
    wheelZ: 1.42, wheelR: 0.48, wheelW: 0.31, roofY: 1.48,
    cabinFront: -0.76, cabinRear: 0.96, nose: -2.35, tail: 2.35,
    maxSpeed: 42, accel: 9.5, handling: 1.55, ride: 0.06,
    seatX: -0.45, seatY: 1.50, seatZ: 0.42, audio: 1.0,
  },
  {
    name: 'COUPE', style: 'coupe', color: 0x2e4c68, width: 1.98, length: 4.42,
    wheelZ: 1.34, wheelR: 0.46, wheelW: 0.32, roofY: 1.30,
    cabinFront: -0.58, cabinRear: 0.62, nose: -2.21, tail: 2.21,
    maxSpeed: 49, accel: 11.2, handling: 1.78, ride: 0.04,
    seatX: -0.43, seatY: 1.34, seatZ: 0.32, audio: 1.28,
  },
  {
    name: 'TOURER', style: 'tourer', color: 0xd9d2bd, width: 2.16, length: 4.92,
    wheelZ: 1.55, wheelR: 0.56, wheelW: 0.34, roofY: 1.86,
    cabinFront: -0.90, cabinRear: 1.28, nose: -2.46, tail: 2.46,
    maxSpeed: 36, accel: 8.2, handling: 1.32, ride: 0.09,
    seatX: -0.49, seatY: 1.82, seatZ: 0.48, audio: 0.82,
  },
  {
    name: 'MOTORBIKE', kind: 'bike', style: 'sportbike', color: 0xc9432f, width: 0.86, length: 2.30,
    wheelZ: 0.80, wheelR: 0.37, wheelW: 0.17, roofY: 1.95,
    cabinFront: -0.34, cabinRear: 0.42, nose: -1.16, tail: 1.16,
    maxSpeed: 45, accel: 12.8, handling: 2.05, ride: 0.02,
    seatX: 0, seatY: 1.86, seatZ: -0.04, audio: 1.55,
  },
  {
    name: 'BUS', kind: 'bus', style: 'bus', color: 0xe8b83f, width: 2.55, length: 10.8,
    wheelZ: 3.45, wheelR: 0.55, wheelW: 0.34, roofY: 3.24,
    cabinFront: -4.65, cabinRear: 4.85, nose: -5.40, tail: 5.40,
    maxSpeed: 27, accel: 5.2, handling: 0.86, ride: 0.07,
    seatX: -0.78, seatY: 2.20, seatZ: -3.80, audio: 0.52,
  },
  /* Indian-market-inspired originals. These are hand-authored primitive models
     with no manufacturer logos, decals, meshes or texture data. */
  {
    name: 'HERO SPLENDOR', kind: 'bike', style: 'commuter', color: 0x2a3134, width: 0.78, length: 1.98,
    wheelZ: 0.63, wheelR: 0.30, wheelW: 0.13, roofY: 1.78,
    cabinFront: -0.28, cabinRear: 0.34, nose: -1.00, tail: 0.98,
    maxSpeed: 30, accel: 9.2, handling: 1.90, ride: 0.02,
    seatX: 0, seatY: 1.64, seatZ: 0.02, audio: 1.05,
  },
  {
    name: 'BAJAJ PULSAR', kind: 'bike', style: 'sportbike', color: 0xc1272d, width: 0.86, length: 2.10,
    wheelZ: 0.72, wheelR: 0.34, wheelW: 0.16, roofY: 1.96,
    cabinFront: -0.30, cabinRear: 0.38, nose: -1.08, tail: 1.08,
    maxSpeed: 41, accel: 11.6, handling: 2.05, ride: 0.02,
    seatX: 0, seatY: 1.84, seatZ: -0.02, audio: 1.42,
  },
  {
    name: 'ROYAL ENFIELD', kind: 'bike', style: 'cruiser', color: 0x6b7351, width: 0.92, length: 2.32,
    wheelZ: 0.78, wheelR: 0.38, wheelW: 0.18, roofY: 1.85,
    cabinFront: -0.30, cabinRear: 0.45, nose: -1.18, tail: 1.18,
    maxSpeed: 31, accel: 8.4, handling: 1.42, ride: 0.04,
    seatX: 0, seatY: 1.70, seatZ: 0.12, audio: 0.66,
  },
  {
    name: 'TVS APACHE', kind: 'bike', style: 'racing', color: 0x245fa8, width: 0.84, length: 2.12,
    wheelZ: 0.71, wheelR: 0.33, wheelW: 0.16, roofY: 1.98,
    cabinFront: -0.28, cabinRear: 0.36, nose: -1.08, tail: 1.08,
    maxSpeed: 43, accel: 12.2, handling: 2.18, ride: 0.02,
    seatX: 0, seatY: 1.88, seatZ: -0.04, audio: 1.50,
  },
  {
    name: 'KTM DUKE', kind: 'bike', style: 'naked', color: 0xe36b17, width: 0.86, length: 2.02,
    wheelZ: 0.69, wheelR: 0.35, wheelW: 0.17, roofY: 1.90,
    cabinFront: -0.28, cabinRear: 0.34, nose: -1.02, tail: 1.02,
    maxSpeed: 44, accel: 12.6, handling: 2.20, ride: 0.02,
    seatX: 0, seatY: 1.80, seatZ: -0.02, audio: 1.48,
  },
  {
    name: 'TVS JUPITER', kind: 'bike', style: 'scooter', color: 0x8c3f86, width: 0.78, length: 1.82,
    wheelZ: 0.60, wheelR: 0.28, wheelW: 0.13, roofY: 1.66,
    cabinFront: -0.24, cabinRear: 0.30, nose: -0.92, tail: 0.92,
    maxSpeed: 27, accel: 8.4, handling: 2.00, ride: 0.02,
    seatX: 0, seatY: 1.50, seatZ: 0.10, audio: 1.05,
  },
  {
    name: 'BAJAJ DISCOVER', kind: 'bike', style: 'commuter', color: 0x1f4d45, width: 0.80, length: 2.00,
    wheelZ: 0.65, wheelR: 0.31, wheelW: 0.14, roofY: 1.76,
    cabinFront: -0.28, cabinRear: 0.36, nose: -1.02, tail: 1.00,
    maxSpeed: 32, accel: 9.6, handling: 1.96, ride: 0.02,
    seatX: 0, seatY: 1.62, seatZ: 0.04, audio: 1.10,
  },
  {
    name: 'MARUTI SWIFT', style: 'hatch', color: 0xb7c3c8, width: 1.94, length: 3.86,
    wheelZ: 1.22, wheelR: 0.44, wheelW: 0.30, roofY: 1.52,
    cabinFront: -0.78, cabinRear: 0.82, nose: -1.94, tail: 1.94,
    maxSpeed: 38, accel: 9.4, handling: 1.72, ride: 0.05,
    seatX: -0.44, seatY: 1.48, seatZ: 0.30, audio: 1.0,
  },
  {
    name: 'MAHINDRA THAR', style: 'suv', color: 0x66704c, width: 2.02, length: 4.18,
    wheelZ: 1.32, wheelR: 0.56, wheelW: 0.34, roofY: 1.94,
    cabinFront: -0.72, cabinRear: 1.36, nose: -2.10, tail: 2.10,
    maxSpeed: 34, accel: 8.6, handling: 1.30, ride: 0.14,
    seatX: -0.46, seatY: 1.86, seatZ: 0.42, audio: 0.78,
  },
  {
    name: 'SUZUKI BALENO', style: 'compact', color: 0x355d73, width: 2.00, length: 4.10,
    wheelZ: 1.30, wheelR: 0.45, wheelW: 0.30, roofY: 1.50,
    cabinFront: -0.80, cabinRear: 1.02, nose: -2.06, tail: 2.06,
    maxSpeed: 40, accel: 10.0, handling: 1.68, ride: 0.05,
    seatX: -0.45, seatY: 1.46, seatZ: 0.34, audio: 1.02,
  },
];
const AUTO_MODES = ['OFF', 'CRUISE', 'SPORT'];
const VIEW_NAMES = ['CHASE', 'HOOD', 'CABIN', 'DRONE'];
const TRAFFIC_LEVELS = [
  { name: 'OFF', count: 0 },
  { name: 'LIGHT', count: 7 },
  { name: 'BUSY', count: 13 },
  { name: 'RUSH', count: 20 },
];

const SAMPLES = Math.round(CFG.chunkLength / CFG.step);

/* ---------- tiny helpers ---------- */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}
function randomSeed() {
  const bytes = new Uint8Array(4);
  (window.crypto || window.msCrypto).getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function applySeed(seed) {
  worldSeed = String(seed || 'b87837d7').replace(/[^0-9a-f]/gi, '').slice(0, 8) || 'b87837d7';
  const r = mulberry(hashSeed(worldSeed));
  seedPhase = [r() * Math.PI * 2, r() * Math.PI * 2, r() * Math.PI * 2, r() * Math.PI * 2];
}

/* ---------- the road itself: deterministic functions of distance ---------- */
function centerAt(s) {
  const rs = ROAD_STYLES[roadStyleIndex];
  const w = WORLDS[worldIndex];
  const x = (
    Math.sin(s * 0.0021 + seedPhase[0]) * 70 +
    Math.sin(s * 0.00073 + seedPhase[1]) * 45 +
    Math.sin(s * 0.0049 + seedPhase[2]) * 12
  ) * rs.curve;
  const y = (
    3.0 * Math.sin(s * 0.012 + seedPhase[2]) +
    6.0 * Math.sin(s * 0.0031 + seedPhase[1]) +
    2.5 * Math.sin(s * 0.027 + seedPhase[3]) +
    w.ridge * Math.sin(s * 0.0011 + seedPhase[0])
  ) * w.hill;
  return new THREE.Vector3(x, y, -s);
}
function tangentAt(s) {
  const a = centerAt(s - 0.5);
  const b = centerAt(s + 0.5);
  return b.sub(a).normalize();
}
function normalAt(s) {
  const t = tangentAt(s);
  return new THREE.Vector3(-t.z, 0, t.x).normalize();
}
function headingAt(s) {
  const t = tangentAt(s);
  return Math.atan2(-t.x, -t.z);
}
function sidePoint(s, side, d) {
  const c = centerAt(s);
  const n = normalAt(s);
  return new THREE.Vector3(c.x + n.x * side * d, c.y, c.z + n.z * side * d);
}
function groundY(x, z, roadY, d) {
  const w = WORLDS[worldIndex];
  const hills = (
    2.4 * Math.sin(x * 0.019 + seedPhase[0]) * Math.cos(z * 0.015) +
    3.2 * Math.sin(x * 0.0075 + 1.3) * Math.sin(z * 0.0105 + seedPhase[1]) +
    w.ridge * 0.8 * Math.sin(x * 0.003 + z * 0.002 + seedPhase[0])
  ) * w.hill;
  const blend = smoothstep(CFG.halfWidth + 2, CFG.halfWidth + 110, d);
  return roadY + hills * blend;
}

/* ---------- scene ---------- */
const host = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
host.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const horizon = new THREE.Color(0xdbe8e6);
scene.fog = new THREE.FogExp2(horizon, 0.0024);

/* Reflections prefer real CC0 HDRI lighting. Until an HDRI has loaded — or if
   the CDN loader is unavailable — a generated outdoor environment keeps the
   same responsibility: believable sky/ground reflections on paint and glass.
   It is rebuilt when the season changes so reflections match the world. */
const pmrem = new THREE.PMREMGenerator(renderer);
const HDRI_FILES = { day: 'day.hdr', sunset: 'sunset.hdr', night: 'night.hdr' };
const HDRI = { day: null, sunset: null, night: null };
let envRT = null;

function useEnvironment(next) {
  envRT?.dispose();
  envRT = next;
  scene.environment = next.texture;
}

function refreshEnvironment() {
  const st = STYLES[styleIndex];
  const key = st.night ? 'night' : st.name === 'SUNSET' ? 'sunset' : 'day';
  if (HDRI[key]) {
    useEnvironment(pmrem.fromEquirectangular(HDRI[key]));
    return;
  }
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(
    new THREE.SphereGeometry(12, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(st.sky) },
        bottomColor: { value: new THREE.Color(st.fog) },
        sunDirection: { value: new THREE.Vector3(...st.dir).normalize() },
      },
      vertexShader: `varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `uniform vec3 topColor; uniform vec3 bottomColor;
        uniform vec3 sunDirection; varying vec3 vDir;
        void main() {
          float h = smoothstep(-0.12, 0.85, vDir.y);
          vec3 col = mix(bottomColor, topColor, h);
          float glow = pow(max(dot(normalize(vDir), normalize(sunDirection)), 0.0), 32.0);
          col += vec3(1.0, 0.85, 0.62) * glow * 0.9;
          gl_FragColor = vec4(col, 1.0);
        }`,
    })
  );
  envScene.add(envSky);
  const groundMat = new THREE.MeshBasicMaterial({
    color: st.night ? 0x1b2a34 : st.name === 'DESERT' ? 0xc59b6b : 0x6a7054,
    side: THREE.DoubleSide,
  });
  const groundGeo = new THREE.CircleGeometry(12, 40);
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -1.5;
  envScene.add(ground);

  useEnvironment(pmrem.fromScene(envScene, 0.04));
  envSky.geometry.dispose();
  envSky.material.dispose();
  groundGeo.dispose();
  groundMat.dispose();
}
refreshEnvironment();

/* Optional: load real HDR lighting from the same static site. If anything
   fails, the generated environment above remains active. */
(async () => {
  try {
    const { RGBELoader } = await import('three/addons/loaders/RGBELoader.js');
    const loader = new RGBELoader();
    await Promise.all(Object.entries(HDRI_FILES).map(async ([key, file]) => {
      const tex = await loader.loadAsync(`./assets/cc0/${file}`);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      HDRI[key] = tex;
    }));
    refreshEnvironment();
  } catch (_) {
    // Generated reflections are a complete fallback, so no error is user-visible.
  }
})();

/* Height-aware atmospheric haze.
   Three.js' stock fog is distance-only; patching its shader chunks lets the
   fog thicken near the ground, the way real haze behaves on a landscape. */
{
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex += '\nvarying float vFogWorldY;';
  C.fog_vertex += `
vFogWorldY = (modelMatrix *
#ifdef USE_INSTANCING
  instanceMatrix *
#endif
  vec4(position, 1.0)).y;`;
  C.fog_pars_fragment += '\nvarying float vFogWorldY;';
  C.fog_fragment = `
    #ifdef USE_FOG
      #ifdef FOG_EXP2
        float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
      #else
        float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
      #endif
      float above = vFogWorldY - cameraPosition.y;
      float groundHaze = 1.0 - smoothstep( 1.0, 26.0, above );
      float distanceFade = smoothstep( 30.0, 220.0, vFogDepth );
      fogFactor = clamp( fogFactor + groundHaze * distanceFade * 0.30, 0.0, 1.0 );
      gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
    #endif`;
}

const camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.2, 1600);

/* Optional post stack: loaded from the same CDN as Three.js and ignored if
   unavailable, so the static build still runs without a bundler or local files.
   Inspired by mrdoob/slop-newyork's cinematic grade (MIT): restrained bloom,
   contrast/saturation, warm highlights/cool shadows, and vignette. */
let composer = null;
let bloomPass = null;
let gradePass = null;
let bloomBase = 0.42;
const GRADE = {
  exposure: 1.0, contrast: 1.08, saturation: 1.06, vignette: 0.12,
  bloom: 0.34, threshold: 0.86, radius: 0.62,
  balance: new THREE.Vector3(1.0, 1.0, 1.0),
};
(async () => {
  try {
    const [ecMod, rpMod, bloomMod, outMod, smaaMod, shMod] = await Promise.all([
      import('three/addons/postprocessing/EffectComposer.js'),
      import('three/addons/postprocessing/RenderPass.js'),
      import('three/addons/postprocessing/UnrealBloomPass.js'),
      import('three/addons/postprocessing/OutputPass.js'),
      import('three/addons/postprocessing/SMAAPass.js'),
      import('three/addons/postprocessing/ShaderPass.js'),
    ]);
    composer = new ecMod.EffectComposer(renderer);
    composer.addPass(new rpMod.RenderPass(scene, camera));
    bloomPass = new bloomMod.UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight), GRADE.bloom, GRADE.radius, GRADE.threshold
    );
    composer.addPass(bloomPass);
    // Tone-map first, then grade in display space (like a camera LUT), then AA.
    composer.addPass(new outMod.OutputPass());
    gradePass = new shMod.ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        uExposure: { value: GRADE.exposure },
        uContrast: { value: GRADE.contrast },
        uSaturation: { value: GRADE.saturation },
        uVignette: { value: GRADE.vignette },
        uBalance: { value: GRADE.balance.clone() },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform float uExposure;
        uniform float uContrast;
        uniform float uSaturation;
        uniform float uVignette;
        uniform vec3 uBalance;
        varying vec2 vUv;
        void main() {
          vec3 col = texture2D(tDiffuse, vUv).rgb;
          col = max(col, 0.0) * uExposure * uBalance;
          float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
          // Saturation first, then a soft S-curve around middle grey.
          col = mix(vec3(luma), col, uSaturation);
          col = clamp((col - 0.5) * uContrast + 0.5, 0.0, 1.0);
          col = col * col * (3.0 - 2.0 * col) * 0.18 + col * 0.82;
          // Warm highlights / cool shadows, restrained like slop-newyork's grade.
          float hi = smoothstep(0.45, 0.95, luma);
          float lo = 1.0 - smoothstep(0.02, 0.40, luma);
          col *= mix(vec3(1.0), vec3(1.025, 1.0, 0.975), hi);
          col *= mix(vec3(1.0), vec3(0.975, 0.995, 1.025), lo * 0.6);
          // Vignette.
          vec2 d = vUv * 2.0 - 1.0;
          float r = dot(d, d);
          col *= 1.0 - smoothstep(0.30, 1.20, r) * uVignette;
          // Ordered-ish dither hides 8-bit banding in fog and night skies.
          float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
          col += (dither - 0.5) / 255.0;
          gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
        }
      `,
    });
    composer.addPass(gradePass);
    composer.addPass(new smaaMod.SMAAPass(window.innerWidth, window.innerHeight));
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(window.innerWidth, window.innerHeight);
    applyGrade();
    applyQuality();
  } catch (_) {
    composer = null; // direct rendering remains perfectly usable
  }
})();

/* sky with a warm sun glow, blended into the fog colour at the horizon */
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(900, 32, 16),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x5d9dc9) },
      bottomColor: { value: horizon.clone() },
      sunColor: { value: new THREE.Color(0xfff2da) },
      exponent: { value: 0.62 },
      sunDirection: { value: new THREE.Vector3(-0.5, 0.77, -0.39).normalize() },
      starIntensity: { value: 0 },
    },
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 bottomColor;
      uniform vec3 sunColor;
      uniform float exponent;
      uniform vec3 sunDirection;
      uniform float starIntensity;
      varying vec3 vWorld;
      float starHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      void main() {
        vec3 dir = normalize(vWorld);
        float h = dir.y;
        float f = pow(max(h, 0.0), exponent);
        vec3 col = mix(bottomColor, topColor, f);
        // Warm haze band sitting on the horizon.
        float band = pow(1.0 - max(h, 0.0), 9.0);
        col = mix(col, bottomColor, band * 0.40);
        float sun = max(dot(dir, normalize(sunDirection)), 0.0);
        float wideGlow = pow(sun, 7.0) * 0.16;
        float tightGlow = pow(sun, 90.0) * 0.38;
        float disc = smoothstep(0.99955, 0.99985, sun);
        float day = 1.0 - starIntensity;
        col += sunColor * (wideGlow + tightGlow) * day;
        col += sunColor * disc * 1.6 * day;
        if (starIntensity > 0.001) {
          vec3 cell = floor(dir * 260.0);
          float s = starHash(cell);
          float star = smoothstep(0.9970, 1.0, s) * smoothstep(0.02, 0.28, h);
          col += vec3(0.82, 0.90, 1.0) * star * starIntensity;
          // Moon glow opposite-ish to the sun direction.
          float moon = pow(max(dot(dir, -normalize(sunDirection)), 0.0), 320.0);
          col += vec3(0.72, 0.80, 0.95) * moon * 0.5 * starIntensity;
        }
        // Dither the sky gradient to avoid visible 8-bit bands.
        float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        col += (dither - 0.5) / 255.0;
        gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
      }`,
  })
);
scene.add(sky);

const hemi = new THREE.HemisphereLight(0xe8f4ff, 0x6a7054, 1.5);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2da, 2.1);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 420;
sun.shadow.camera.left = -85;
sun.shadow.camera.right = 85;
sun.shadow.camera.top = 85;
sun.shadow.camera.bottom = -85;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.025;
sun.shadow.radius = 2;
scene.add(sun);
scene.add(sun.target);

/* Device quality: pixel ratio, shadows and bloom can be lowered on phones
   without touching the world seed or gameplay state. */
function applyGrade() {
  const st = STYLES[styleIndex];
  const night = !!st.night;
  const desert = st.name === 'DESERT';
  const mist = st.name === 'MIST';
  const sunset = st.name === 'SUNSET';
  GRADE.exposure = night ? 1.01 : mist ? 0.99 : 1.0;
  GRADE.contrast = sunset ? 1.12 : night ? 1.06 : mist ? 1.02 : 1.08;
  GRADE.saturation = sunset ? 1.12 : night ? 1.02 : mist ? 0.93 : desert ? 1.04 : 1.06;
  GRADE.vignette = night ? 0.15 : mist ? 0.08 : 0.11;
  GRADE.bloom = sunset ? 0.32 : night ? 0.26 : mist ? 0.16 : 0.22;
  GRADE.threshold = night ? 1.0 : sunset ? 0.95 : mist ? 1.25 : 1.08;
  GRADE.radius = night ? 0.72 : 0.60;
  GRADE.balance.set(
    sunset ? 1.04 : night ? 0.985 : 1.01,
    1.0,
    sunset ? 0.96 : night ? 1.035 : 0.99
  );
  if (gradePass) {
    gradePass.uniforms.uExposure.value = GRADE.exposure;
    gradePass.uniforms.uContrast.value = GRADE.contrast;
    gradePass.uniforms.uSaturation.value = GRADE.saturation;
    gradePass.uniforms.uVignette.value = GRADE.vignette;
    gradePass.uniforms.uBalance.value.copy(GRADE.balance);
  }
  if (bloomPass) {
    bloomPass.threshold = GRADE.threshold;
    bloomPass.radius = GRADE.radius;
  }
}
function applyQuality() {
  const q = QUALITY_LEVELS[qualityIndex];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = q.shadows;
  renderer.shadowMap.needsUpdate = true;
  sun.castShadow = q.shadows;
  if (bloomPass) bloomPass.strength = bloomBase * q.bloom;
  if (composer) {
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(window.innerWidth, window.innerHeight);
  }
}
function renderScene() {
  if (composer && QUALITY_LEVELS[qualityIndex].bloom > 0) composer.render();
  else renderer.render(scene, camera);
}

/* ---------- surface textures ----------
   CC0 PBR maps from Poly Haven for asphalt, grass, sand, gravel and rock.
   Trees, paint, detail overlays and tyres stay original procedural WebP. */
const texLoader = new THREE.TextureLoader();
function texture(file, srgb = false) {
  const t = texLoader.load(`./assets/${file}`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const TEX = {
  road: texture('cc0/asphalt_diff.webp', true),
  roadN: texture('cc0/asphalt_nor.webp'),
  roadR: texture('cc0/asphalt_rough.webp'),
  grass: texture('cc0/grass_diff.webp', true),
  grassN: texture('cc0/grass_nor.webp'),
  grassR: texture('cc0/grass_rough.webp'),
  sand: texture('cc0/sand_diff.webp', true),
  sandN: texture('cc0/sand_nor.webp'),
  sandR: texture('cc0/sand_rough.webp'),
  gravel: texture('cc0/gravel_diff.webp', true),
  gravelN: texture('cc0/gravel_nor.webp'),
  detailNear: texture('ground_detail_near.webp', true),
  detailFar: texture('ground_detail_far.webp', true),
  paint: texture('road_paint.webp', true),
  noise: texture('noise.webp'),
  pine: texture('tree_pine.webp', true),
  pineN: texture('tree_pine_normal.webp'),
  broad: texture('tree_broadleaf.webp', true),
  broadN: texture('tree_broadleaf_normal.webp'),
  rock: texture('cc0/rock_diff.webp', true),
  rockN: texture('cc0/rock_nor.webp'),
  rockR: texture('cc0/rock_rough.webp'),
  grassCard: texture('grass_card.webp', true),
  bushCard: texture('bush_card.webp', true),
  clouds: texture('clouds.webp', true),
  moon: texture('moon.webp', true),
  tyre: texture('tyre.webp', true),
  tyreN: texture('tyre_normal.webp'),
};
for (const k of ['pine', 'pineN', 'broad', 'broadN', 'grassCard', 'bushCard', 'moon']) {
  TEX[k].wrapS = TEX[k].wrapT = THREE.ClampToEdgeWrapping;
}
TEX.clouds.wrapS = THREE.RepeatWrapping;
TEX.tyre.wrapS = TEX.tyre.wrapT = THREE.RepeatWrapping;
TEX.tyre.repeat.set(2, 3);
TEX.tyreN.wrapS = TEX.tyreN.wrapT = THREE.RepeatWrapping;
TEX.tyreN.repeat.set(2, 3);

/* ---------- sky layers ---------- */
const cloudsMesh = new THREE.Mesh(
  new THREE.SphereGeometry(860, 32, 16),
  new THREE.MeshBasicMaterial({
    map: TEX.clouds, transparent: true, opacity: 0.55,
    depthWrite: false, side: THREE.BackSide, fog: false,
  })
);
scene.add(cloudsMesh);

const moon = new THREE.Sprite(new THREE.SpriteMaterial({
  map: TEX.moon, transparent: true, depthWrite: false, fog: false,
}));
moon.scale.set(120, 120, 1);
scene.add(moon);

/* ---------- shared materials / geometries ---------- */
const matRoad = new THREE.MeshStandardMaterial({
  map: TEX.road, normalMap: TEX.roadN, roughnessMap: TEX.roadR,
  normalScale: new THREE.Vector2(0.85, 0.85),
  roughness: 0.98, metalness: 0,
});
const matShoulder = new THREE.MeshStandardMaterial({
  map: TEX.gravel, normalMap: TEX.gravelN,
  normalScale: new THREE.Vector2(0.9, 0.9),
  roughness: 1,
});
const matLine = new THREE.MeshStandardMaterial({ map: TEX.paint, roughness: 0.84 });
const matDash = new THREE.MeshStandardMaterial({ map: TEX.paint, roughness: 0.84 });
const matTerrain = new THREE.MeshStandardMaterial({
  map: TEX.grass, normalMap: TEX.grassN, roughnessMap: TEX.grassR,
  normalScale: new THREE.Vector2(1.0, 1.0),
  vertexColors: true, roughness: 1,
  /* Two original detail octaves, blended by view distance. They are mixed
     gently over the CC0 base map: crisp close up, soft far away, no moiré. */
  onBeforeCompile(shader) {
    shader.uniforms.detailNearMap = { value: TEX.detailNear };
    shader.uniforms.detailFarMap = { value: TEX.detailFar };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <map_pars_fragment>', `#include <map_pars_fragment>
        uniform sampler2D detailNearMap;
        uniform sampler2D detailFarMap;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        #ifdef USE_FOG
          float detailMix = smoothstep(45.0, 190.0, vFogDepth);
          vec3 detailNear = texture2D(detailNearMap, vMapUv * 2.2).rgb;
          vec3 detailFar = texture2D(detailFarMap, vMapUv * 0.6).rgb;
          diffuseColor.rgb *= mix(vec3(1.0), mix(detailNear, detailFar, detailMix), 0.35);
        #endif`);
  },
});
/* Alpha-cutout trees. A screen-space noise dither fades distant trees out
   gradually instead of letting whole rows pop into view. */
function treeMaterial(map, normalMap) {
  const m = new THREE.MeshStandardMaterial({
    map, normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1,
  });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.noiseMap = { value: TEX.noise };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vTreeDepth;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvTreeDepth = -mvPosition.z;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTreeDepth;\nuniform sampler2D noiseMap;')
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
        float treeFade = 1.0 - smoothstep(${COMBAT_ENABLED ? '420.0, 1150.0' : '200.0, 420.0'}, vTreeDepth);
        float treeNoise = texture2D(noiseMap, gl_FragCoord.xy / 256.0).r;
        if (treeNoise > treeFade) discard;`);
  };
  return m;
}
const matPine = treeMaterial(TEX.pine, TEX.pineN);
const matBroad = treeMaterial(TEX.broad, TEX.broadN);
const matRock = new THREE.MeshStandardMaterial({
  map: TEX.rock, normalMap: TEX.rockN, roughnessMap: TEX.rockR,
  normalScale: new THREE.Vector2(1.1, 1.1),
  color: 0xffffff, roughness: 1,
});
const matPost = new THREE.MeshStandardMaterial({ color: 0xf5f1e6, roughness: 0.8 });
const matStud = new THREE.MeshStandardMaterial({
  color: 0xffd9a0, emissive: 0xffa94d, emissiveIntensity: 0, roughness: 0.35,
});
const matLampPole = new THREE.MeshStandardMaterial({ color: 0x3e4848, roughness: 0.72, metalness: 0.35 });
const matStreetLamp = new THREE.MeshStandardMaterial({
  color: 0xffe4b0, emissive: 0xffc16a, emissiveIntensity: 0, roughness: 0.24,
});
const geoRailPost = new THREE.BoxGeometry(0.12, 0.96, 0.12);
const geoRailBeam = new THREE.BoxGeometry(0.13, 0.17, 21.8);
const matRail = new THREE.MeshStandardMaterial({
  color: 0xaeb7b5, roughness: 0.46, metalness: 0.62, envMapIntensity: 1.1,
});

/* Two crossed quads per tree give a cheap imposter that holds up from any
   driving angle without per-frame billboarding. */
function crossedTreeGeometry(w, h) {
  const pos = [], uv = [], idx = [];
  const corners = [[-w / 2, 0], [w / 2, 0], [-w / 2, h], [w / 2, h]];
  for (let k = 0; k < 2; k++) {
    const c = Math.cos(k * Math.PI / 2), s = Math.sin(k * Math.PI / 2);
    const base = k * 4;
    for (const [x, y] of corners) pos.push(x * c, y, -x * s);
    uv.push(0, 0, 1, 0, 0, 1, 1, 1);
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const geoPine = crossedTreeGeometry(7.2, 11);
const geoBroad = crossedTreeGeometry(8.4, 10);
const matGrassCard = treeMaterial(TEX.grassCard, null);
const matBushCard = treeMaterial(TEX.bushCard, null);
const geoGrassCard = crossedTreeGeometry(0.85, 0.9);
const geoBushCard = crossedTreeGeometry(1.7, 1.4);
const geoRock = new THREE.DodecahedronGeometry(1, 0);
const geoPost = new THREE.BoxGeometry(0.16, 1.0, 0.16);
const geoStud = new THREE.BoxGeometry(0.18, 0.06, 0.30);
const geoLampPole = new THREE.BoxGeometry(0.13, 5.4, 0.13);
const geoLampArm = new THREE.BoxGeometry(1.10, 0.11, 0.13);
const geoStreetLamp = new THREE.BoxGeometry(0.72, 0.13, 0.30);

/* Seeded open-country ruins. Shared geometry keeps the larger combat area cheap. */
const matRuin = new THREE.MeshStandardMaterial({ color: 0x9d968a, roughness: 0.94 });
const matRuinDark = new THREE.MeshStandardMaterial({ color: 0x5d5b55, roughness: 0.9 });
const geoRuinSlab = new THREE.BoxGeometry(8, 0.4, 8);
const geoRuinWall = new THREE.BoxGeometry(7.4, 2.6, 0.55);
const geoRuinTower = new THREE.CylinderGeometry(0.55, 0.92, 7.5, 6);

/* Original low-poly practice targets for the combat layer. Shared across all
   chunks, so no geometry is disposed when a chunk scrolls away. */
const dummyGeo = {
  base: new THREE.CylinderGeometry(0.42, 0.52, 0.10, 12),
  legs: new THREE.BoxGeometry(0.42, 0.82, 0.28),
  body: new THREE.BoxGeometry(0.58, 0.86, 0.32),
  arm: new THREE.BoxGeometry(0.16, 0.78, 0.18),
  head: new THREE.SphereGeometry(0.23, 12, 9),
  ring: new THREE.TorusGeometry(0.34, 0.045, 6, 16),
  visor: new THREE.BoxGeometry(0.30, 0.08, 0.06),
  weapon: new THREE.BoxGeometry(0.10, 0.10, 0.62),
  loot: new THREE.BoxGeometry(0.46, 0.46, 0.46),
};
const dummyMat = {
  base: new THREE.MeshStandardMaterial({ color: 0x30383b, roughness: 0.85 }),
  legs: new THREE.MeshStandardMaterial({ color: 0x39474b, roughness: 0.8 }),
  body: new THREE.MeshStandardMaterial({ color: 0xd98b42, roughness: 0.72 }),
  arm: new THREE.MeshStandardMaterial({ color: 0xb96f34, roughness: 0.75 }),
  head: new THREE.MeshStandardMaterial({ color: 0xf1e9d8, roughness: 0.65 }),
  ring: new THREE.MeshStandardMaterial({ color: 0xd94f3d, emissive: 0x6a1209, emissiveIntensity: 0.5, roughness: 0.6, side: THREE.DoubleSide }),
  loot: [
    new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xd98b42, emissiveIntensity: 0.7, roughness: 0.4 }),
    new THREE.MeshStandardMaterial({ color: 0xd8674f, emissive: 0x7a1e12, emissiveIntensity: 0.6, roughness: 0.4 }),
    new THREE.MeshStandardMaterial({ color: 0x6fa8bd, emissive: 0x1c5064, emissiveIntensity: 0.6, roughness: 0.4 }),
    new THREE.MeshStandardMaterial({ color: 0xa98bd8, emissive: 0x4b2e7a, emissiveIntensity: 0.6, roughness: 0.4 }),
  ],
};
const enemyMat = {
  base: new THREE.MeshStandardMaterial({ color: 0x2a2321, roughness: 0.85 }),
  legs: new THREE.MeshStandardMaterial({ color: 0x3b3430, roughness: 0.82 }),
  body: new THREE.MeshStandardMaterial({ color: 0x9b4734, roughness: 0.7 }),
  arm: new THREE.MeshStandardMaterial({ color: 0x72392e, roughness: 0.74 }),
  head: new THREE.MeshStandardMaterial({ color: 0x4a413a, roughness: 0.7 }),
  visor: new THREE.MeshBasicMaterial({ color: 0xff6a4a }),
  weapon: new THREE.MeshStandardMaterial({ color: 0x24292b, roughness: 0.45, metalness: 0.65 }),
};
const LOOT_KINDS = ['AMMO', 'HEALTH', 'ARMOUR', 'XP'];

let LAYERS = [];
function updateLayers() {
  LAYERS = [CFG.halfWidth, CFG.halfWidth + 3, CFG.halfWidth + 12, CFG.halfWidth + 38,
    CFG.halfWidth + 85, CFG.halfWidth + 165, CFG.halfWidth + 270];
  if (COMBAT_ENABLED) {
    LAYERS.push(CFG.halfWidth + 420, CFG.halfWidth + 620, CFG.halfWidth + 900,
      CFG.halfWidth + CFG.worldHalfWidth);
  } else {
    LAYERS.push(CFG.halfWidth + CFG.worldHalfWidth);
  }
}
const SIDES = [-1, 1];
const _warm = new THREE.Color(), _snow = new THREE.Color(), _gravel = new THREE.Color();
const _ground = new THREE.Color();

/* Vertex colours tint the grass texture instead of replacing it.
   The active style supplies the seasonal wash, snow line and shoulder grit. */
function terrainColor(s, d, y) {
  const st = STYLES[styleIndex];
  const season = 0.5 + 0.5 * Math.sin(s * 0.0007 + 0.8);
  const c = new THREE.Color(1, 1, 1).lerp(_warm.setHex(st.warm), season * 0.38);
  c.lerp(_ground.setHex(WORLDS[worldIndex].ground), 0.42);
  c.lerp(_snow.setHex(st.snow), smoothstep(7.5, 15, y) * 0.9);
  const shoulder = 1 - smoothstep(0, 5, d - CFG.halfWidth);
  c.lerp(_gravel.setHex(st.gravel), shoulder * 0.45);
  c.multiplyScalar(0.86 + 0.14 * smoothstep(0, 14, d - CFG.halfWidth));
  return c;
}

/* ---------- chunked world ---------- */
function quad(indices, a, b, c, d) {
  indices.push(a, b, c, b, d, c);
}
function meshFrom(pos, idx, material, colors, uv) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (colors) g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, material);
  m.receiveShadow = true;
  return m;
}

function buildChunk(index) {
  const start = index * CFG.chunkLength;
  const group = new THREE.Group();
  const owned = [];

  const roadPos = [], roadIdx = [], roadUV = [];
  const shoulderPos = [], shoulderIdx = [], shoulderUV = [];
  const linePos = [], lineIdx = [], lineUV = [];
  const dashPos = [], dashIdx = [], dashUV = [];
  const terrPos = [], terrCol = [], terrIdx = [], terrUV = [];

  for (let i = 0; i <= SAMPLES; i++) {
    const s = start + i * CFG.step;
    const c = centerAt(s);
    const n = normalAt(s);

    // asphalt ribbon
    for (const side of [-1, 1]) {
      roadPos.push(c.x + n.x * side * CFG.halfWidth, c.y + 0.03, c.z + n.z * side * CFG.halfWidth);
      roadUV.push(side < 0 ? 0 : 1, s * 0.08);
    }
    if (i < SAMPLES) {
      const a = i * 2;
      quad(roadIdx, a, a + 1, a + 2, a + 3);
    }

    // gravel shoulder strips, tucked just below the asphalt surface
    for (const side of SIDES) {
      const outer = CFG.halfWidth + 1.3;
      const w0 = side < 0 ? outer : CFG.halfWidth;
      const w1 = side < 0 ? CFG.halfWidth : outer;
      [w0, w1].forEach((w, j) => {
        shoulderPos.push(c.x + n.x * side * w, c.y + 0.018, c.z + n.z * side * w);
        shoulderUV.push(j, s * 0.12);
      });
      if (i < SAMPLES) {
        const a = i * 4 + (side < 0 ? 0 : 2);
        const b = (i + 1) * 4 + (side < 0 ? 0 : 2);
        if (side < 0) quad(shoulderIdx, a, b, a + 1, b + 1);
        else quad(shoulderIdx, a, a + 1, b, b + 1);
      }
    }

    // edge lines (two thin ribbons in one geometry)
    for (const side of [-1, 1]) {
      [CFG.halfWidth - 0.62, CFG.halfWidth - 0.38].forEach((w, j) => {
        linePos.push(c.x + n.x * side * w, c.y + 0.06, c.z + n.z * side * w);
        lineUV.push(j, s * 0.08);
      });
      if (i < SAMPLES) {
        const a = i * 4 + (side < 0 ? 0 : 2);
        const b = (i + 1) * 4 + (side < 0 ? 0 : 2);
        if (side < 0) quad(lineIdx, a, b, a + 1, b + 1);
        else quad(lineIdx, a, a + 1, b, b + 1);
      }
    }

    // terrain strips per sample, one row of offsets for each side of the road
    for (const side of SIDES) {
      for (const d of LAYERS) {
        const x = c.x + n.x * side * d;
        const z = c.z + n.z * side * d;
        const y = groundY(x, z, c.y, d);
        terrPos.push(x, y, z);
        terrUV.push(side * d * 0.055, s * 0.055);
        const col = terrainColor(s, d, y);
        terrCol.push(col.r, col.g, col.b);
      }
    }
    if (i < SAMPLES) {
      const perSample = LAYERS.length * 2;
      for (let side = 0; side < 2; side++) {
        const off = side * LAYERS.length;
        const base = i * perSample + off;
        const next = (i + 1) * perSample + off;
        for (let j = 0; j < LAYERS.length - 1; j++) {
          if (side === 0) quad(terrIdx, base + j, next + j, base + j + 1, next + j + 1);
          else quad(terrIdx, base + j, base + j + 1, next + j, next + j + 1);
        }
      }
    }
  }

  const road = meshFrom(roadPos, roadIdx, matRoad, null, roadUV);
  group.add(road);
  const shoulder = meshFrom(shoulderPos, shoulderIdx, matShoulder, null, shoulderUV);
  group.add(shoulder);
  const lines = meshFrom(linePos, lineIdx, matLine, null, lineUV);
  lines.receiveShadow = false;
  group.add(lines);

  // dashed centre line, aligned to a global grid so chunks join seamlessly
  for (let s = Math.ceil(start / 12) * 12; s < start + CFG.chunkLength; s += 12) {
    const e = Math.min(s + 4.2, start + CFG.chunkLength);
    const a = sidePoint(s, 1, 0.13);
    const b = sidePoint(s, -1, 0.13);
    const c = sidePoint(e, 1, 0.13);
    const d = sidePoint(e, -1, 0.13);
    const base = dashPos.length / 3;
    for (const p of [a, b, c, d]) dashPos.push(p.x, p.y + 0.065, p.z);
    dashUV.push(0, 0, 1, 0, 0, 1, 1, 1);
    quad(dashIdx, base, base + 2, base + 1, base + 3);
  }
  if (dashIdx.length) {
    const dash = meshFrom(dashPos, dashIdx, matDash, null, dashUV);
    dash.receiveShadow = false;
    group.add(dash);
  }

  const terrain = meshFrom(terrPos, terrIdx, matTerrain, terrCol, terrUV);
  group.add(terrain);
  terrain.castShadow = false;

  /* Layered forest: alpha-cutout imposters clustered into stands with open
     clearings, instanced so the extra density stays cheap to draw. */
  const w = WORLDS[worldIndex];
  const rand = mulberry(index * 7919 + 1337 + hashSeed(worldSeed));
  const density = QUALITY_DENSITY[qualityIndex] ?? 1;
  const TREE_COUNT = Math.round(w.trees * (COMBAT_ENABLED ? 1.6 : 1.3) * density);
  const maxDepth = COMBAT_ENABLED ? 760 : Math.min(CFG.roamHalfWidth + 60, 300);
  const nearDepth = COMBAT_ENABLED ? 300 : 150;
  const pines = new THREE.InstancedMesh(geoPine, matPine, TREE_COUNT);
  const broads = new THREE.InstancedMesh(geoBroad, matBroad, TREE_COUNT);
  const dummy = new THREE.Object3D();
  const season = 0.5 + 0.5 * Math.sin(start * 0.0007 + 0.8);
  const stands = 5 + Math.floor(rand() * 6);
  const stand = [];
  for (let c = 0; c < stands; c++) {
    stand.push({
      s: start + rand() * CFG.chunkLength,
      side: rand() < 0.5 ? -1 : 1,
      d: CFG.halfWidth + 14 + rand() * nearDepth * 0.78,
    });
  }
  let pineN = 0, broadN = 0;

  for (let i = 0; i < TREE_COUNT; i++) {
    let s, side, d;
    if (rand() < 0.72) {
      const c = stand[Math.floor(rand() * stand.length)];
      s = c.s + (rand() + rand() - 1) * 52;
      side = c.side;
      d = c.d + (rand() + rand() - 1) * 44;
    } else {
      s = start + rand() * CFG.chunkLength;
      side = rand() < 0.5 ? -1 : 1;
      // Bias the scattered layer toward the road so the verge reads as forest.
      d = CFG.halfWidth + 10 + rand() * rand() * maxDepth;
    }
    s = clamp(s, start, start + CFG.chunkLength);
    d = clamp(d, CFG.halfWidth + 8, maxDepth);
    const p = sidePoint(s, side, d);
    p.y = groundY(p.x, p.z, p.y, d);
    const scale = 0.55 + rand() * 0.95 + (rand() < 0.12 ? 0.45 : 0);
    const broadleaf = rand() < w.broad;
    const mesh = broadleaf ? broads : pines;
    const slot = broadleaf ? broadN++ : pineN++;

    dummy.position.set(p.x, p.y, p.z);
    dummy.scale.setScalar(scale);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(slot, dummy.matrix);

    const tint = new THREE.Color(1, 1, 1)
      .lerp(_warm.setHex(STYLES[styleIndex].leaf), season * 0.45)
      .multiplyScalar(0.78 + rand() * 0.34);
    mesh.setColorAt(slot, tint);
  }
  for (const [m, count] of [[pines, pineN], [broads, broadN]]) {
    m.count = count;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    // Alpha-tested imposters in the shadow pass are expensive; the terrain and
    // vehicles keep shadows while the forest stays cheap enough for phones.
    m.castShadow = false;
    m.receiveShadow = false;
    group.add(m);
  }

  /* fine ground cover: grass and bush cards close to the verge */
  const GRASS = Math.round(w.grass * density), BUSHES = Math.round(w.bushes * density);
  const grasses = new THREE.InstancedMesh(geoGrassCard, matGrassCard, GRASS);
  const bushes = new THREE.InstancedMesh(geoBushCard, matBushCard, BUSHES);
  for (let i = 0; i < GRASS; i++) {
    const s = start + rand() * CFG.chunkLength;
    const side = rand() < 0.5 ? -1 : 1;
    const d = CFG.halfWidth + 1.5 + rand() * rand() * 58;
    const p = sidePoint(s, side, d);
    p.y = groundY(p.x, p.z, p.y, d);
    dummy.position.set(p.x, p.y, p.z);
    dummy.scale.setScalar(0.7 + rand() * 0.8);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.updateMatrix();
    grasses.setMatrixAt(i, dummy.matrix);
    grasses.setColorAt(i, new THREE.Color(0.82 + rand() * 0.3, 0.85 + rand() * 0.25, 0.78 + rand() * 0.3));
  }
  for (let i = 0; i < BUSHES; i++) {
    const s = start + rand() * CFG.chunkLength;
    const side = rand() < 0.5 ? -1 : 1;
    const d = CFG.halfWidth + 4 + rand() * rand() * 90;
    const p = sidePoint(s, side, d);
    p.y = groundY(p.x, p.z, p.y, d);
    dummy.position.set(p.x, p.y, p.z);
    dummy.scale.setScalar(0.7 + rand() * 0.9);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.updateMatrix();
    bushes.setMatrixAt(i, dummy.matrix);
    bushes.setColorAt(i, new THREE.Color(0.8 + rand() * 0.3, 0.82 + rand() * 0.3, 0.78 + rand() * 0.25));
  }
  for (const m of [grasses, bushes]) {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.castShadow = false;
    m.receiveShadow = false;
    group.add(m);
  }

  const ROCKS = Math.round(w.rocks * (COMBAT_ENABLED ? 3 : 1));
  const rocks = new THREE.InstancedMesh(geoRock, matRock, ROCKS);
  for (let i = 0; i < ROCKS; i++) {
    const s = start + rand() * CFG.chunkLength;
    const side = rand() < 0.5 ? -1 : 1;
    const d = CFG.halfWidth + 6 + rand() * (COMBAT_ENABLED ? 880 : 120);
    const p = sidePoint(s, side, d);
    p.y = groundY(p.x, p.z, p.y, d);
    const sc = 0.5 + rand() * 1.8;
    dummy.position.set(p.x, p.y + sc * 0.45, p.z);
    dummy.scale.set(sc, sc * 0.7, sc);
    dummy.rotation.set(rand(), rand() * 6.28, rand());
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
    const g = 0.42 + rand() * 0.18;
    rocks.setColorAt(i, new THREE.Color(g, g * 1.02, g * 0.98));
  }
  rocks.instanceMatrix.needsUpdate = true;
  rocks.castShadow = true;
  group.add(rocks);
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;

  /* Combat open area: sparse instanced ruins give the wider country landmarks
     without adding per-building draw calls to every chunk. */
  if (COMBAT_ENABLED) {
    const RUINS = 2 + Math.floor(rand() * 3);
    const slabs = new THREE.InstancedMesh(geoRuinSlab, matRuin, RUINS);
    const walls = new THREE.InstancedMesh(geoRuinWall, matRuin, RUINS * 4);
    const towers = new THREE.InstancedMesh(geoRuinTower, matRuinDark, RUINS);
    let wallN = 0;
    for (let i = 0; i < RUINS; i++) {
      const s = start + 24 + rand() * (CFG.chunkLength - 48);
      const side = rand() < 0.5 ? -1 : 1;
      const d = CFG.halfWidth + 140 + rand() * (CFG.roamHalfWidth - 200);
      const p = sidePoint(s, side, d);
      const baseY = groundY(p.x, p.z, p.y, d);
      const angle = rand() * Math.PI * 2;
      const scale = 0.75 + rand() * 0.9;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const place = (localX, localZ, y, ry, sx = scale, sy = scale, sz = scale) => {
        dummy.position.set(
          p.x + localX * cos + localZ * sin, y,
          p.z - localX * sin + localZ * cos
        );
        dummy.rotation.set(0, ry, 0);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        return dummy.matrix;
      };
      slabs.setMatrixAt(i, place(0, 0, baseY + 0.2 * scale, angle));
      const wallY = baseY + 1.3 * scale;
      walls.setMatrixAt(wallN++, place(0, -3.7 * scale, wallY, angle));
      walls.setMatrixAt(wallN++, place(0, 3.7 * scale, wallY, angle));
      walls.setMatrixAt(wallN++, place(-3.7 * scale, 0, wallY, angle + Math.PI / 2));
      walls.setMatrixAt(wallN++, place(3.7 * scale, 0, wallY, angle + Math.PI / 2));
      const towerScale = 0.8 + rand() * 0.6;
      towers.setMatrixAt(i, place(0, 0, baseY + 3.75 * scale * towerScale, angle,
        scale * 0.9, scale * towerScale, scale * 0.9));
    }
    walls.count = wallN;
    for (const m of [slabs, walls, towers]) {
      m.instanceMatrix.needsUpdate = true;
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    }
  }

  const POSTS = Math.ceil(CFG.chunkLength / 22) * 2;
  const posts = new THREE.InstancedMesh(geoPost, matPost, POSTS);
  let pi = 0;
  for (let s = Math.ceil(start / 22) * 22; s < start + CFG.chunkLength && pi < POSTS; s += 22) {
    for (const side of SIDES) {
      const p = sidePoint(s, side, CFG.halfWidth + 1.5);
      dummy.position.set(p.x, p.y + 0.5, p.z);
      dummy.scale.setScalar(1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      posts.setMatrixAt(pi++, dummy.matrix);
    }
  }
  posts.count = pi;
  posts.instanceMatrix.needsUpdate = true;
  group.add(posts);

  /* Mountain roads get real guardrails: instanced posts and continuous beams
     that follow the centreline and sit on the sloped ground. */
  if (w.rail) {
    const railMax = Math.ceil(CFG.chunkLength / 22) * 2 + 2;
    const railPosts = new THREE.InstancedMesh(geoRailPost, matRail, railMax);
    const railBeams = new THREE.InstancedMesh(geoRailBeam, matRail, railMax);
    let ri = 0;
    for (let s = Math.ceil(start / 22) * 22; s < start + CFG.chunkLength && ri < railMax; s += 22) {
      const hdg = headingAt(s);
      for (const side of SIDES) {
        const p = sidePoint(s, side, CFG.halfWidth + 2.2);
        p.y = groundY(p.x, p.z, p.y, CFG.halfWidth + 2.2);
        dummy.position.set(p.x, p.y + 0.48, p.z);
        dummy.rotation.set(0, hdg, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        railPosts.setMatrixAt(ri, dummy.matrix);
        dummy.position.y = p.y + 0.94;
        dummy.updateMatrix();
        railBeams.setMatrixAt(ri, dummy.matrix);
        ri++;
      }
    }
    railPosts.count = railBeams.count = ri;
    railPosts.instanceMatrix.needsUpdate = true;
    railBeams.instanceMatrix.needsUpdate = true;
    railPosts.castShadow = true;
    railBeams.castShadow = true;
    group.add(railPosts, railBeams);
  }

  /* Night-only road studs and simple lamp posts. They use emissive materials
     and instancing, so the glow costs no extra dynamic shadow lights. */
  const nightLights = new THREE.Group();
  const studMax = Math.ceil(CFG.chunkLength / 18) * 2 + 2;
  const studs = new THREE.InstancedMesh(geoStud, matStud, studMax);
  let studN = 0;
  for (let s = Math.ceil(start / 18) * 18; s < start + CFG.chunkLength && studN < studMax; s += 18) {
    for (const side of SIDES) {
      const p = sidePoint(s, side, CFG.halfWidth + 0.45);
      dummy.position.set(p.x, p.y + 0.08, p.z);
      dummy.rotation.set(0, headingAt(s), 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      studs.setMatrixAt(studN++, dummy.matrix);
    }
  }
  studs.count = studN;
  studs.instanceMatrix.needsUpdate = true;
  nightLights.add(studs);

  const lampMax = Math.ceil(CFG.chunkLength / 70) * 2 + 2;
  const poles = new THREE.InstancedMesh(geoLampPole, matLampPole, lampMax);
  const arms = new THREE.InstancedMesh(geoLampArm, matLampPole, lampMax);
  const heads = new THREE.InstancedMesh(geoStreetLamp, matStreetLamp, lampMax);
  let lampN = 0;
  for (let s = Math.ceil(start / 70) * 70, k = 0; s < start + CFG.chunkLength && lampN < lampMax; s += 70, k++) {
    const side = k % 2 ? 1 : -1;
    const p = sidePoint(s, side, CFG.halfWidth + 2.1);
    p.y = groundY(p.x, p.z, p.y, CFG.halfWidth + 2.1);
    const n = normalAt(s);
    const hdg = headingAt(s);

    dummy.position.set(p.x, p.y + 2.7, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    poles.setMatrixAt(lampN, dummy.matrix);

    dummy.position.set(p.x - n.x * side * 0.52, p.y + 5.22, p.z - n.z * side * 0.52);
    dummy.rotation.set(0, hdg, 0);
    dummy.updateMatrix();
    arms.setMatrixAt(lampN, dummy.matrix);

    dummy.position.set(p.x - n.x * side * 1.00, p.y + 5.12, p.z - n.z * side * 1.00);
    dummy.updateMatrix();
    heads.setMatrixAt(lampN, dummy.matrix);
    lampN++;
  }
  for (const m of [poles, arms, heads]) {
    m.count = lampN;
    m.instanceMatrix.needsUpdate = true;
    nightLights.add(m);
  }
  nightLights.visible = STYLES[styleIndex].night;
  group.add(nightLights);

  if (combat.enabled) {
    buildCombatDummies(group, index, start, rand);
    buildCombatEnemies(group, index, start, rand);
  }
  if (survival.active) buildPoiChunk(group, index);

  scene.add(group);
  return { group, owned, nightLights, index };
}

const chunks = new Map();
const SHARED_GEO = new Set([
  geoPine, geoBroad, geoGrassCard, geoBushCard, geoRock, geoPost,
  geoRailPost, geoRailBeam, geoStud, geoLampPole, geoLampArm, geoStreetLamp,
  geoRuinSlab, geoRuinWall, geoRuinTower,
  ...Object.values(dummyGeo),
]);
function disposeChunk(chunk) {
  removeChunkDummies(chunk.index);
  removeChunkEnemies(chunk.index);
  clearPoiChunk(chunk.index);
  scene.remove(chunk.group);
  chunk.group.traverse((o) => {
    if (o.isMesh && o.geometry && !SHARED_GEO.has(o.geometry)) o.geometry.dispose();
  });
}
function ensureChunks(s) {
  const current = Math.floor(s / CFG.chunkLength);
  for (let i = current - CFG.behind; i <= current + CFG.ahead; i++) {
    if (!chunks.has(i)) chunks.set(i, buildChunk(i));
  }
  for (const [i, chunk] of chunks) {
    if (i < current - CFG.behind - 1 || i > current + CFG.ahead + 1) {
      disposeChunk(chunk);
      chunks.delete(i);
    }
  }
}
function clearChunks() {
  for (const chunk of chunks.values()) disposeChunk(chunk);
  chunks.clear();
}
function applyStyle() {
  const st = STYLES[styleIndex];
  refreshEnvironment();
  matRoad.color.setHex(WORLDS[worldIndex].road);
  const desertSurface = WORLDS[worldIndex].name === 'DESERT' || st.name === 'DESERT';
  matTerrain.map = desertSurface ? TEX.sand : TEX.grass;
  matTerrain.normalMap = desertSurface ? TEX.sandN : TEX.grassN;
  matTerrain.roughnessMap = desertSurface ? TEX.sandR : TEX.grassR;
  matTerrain.normalScale.setScalar(desertSurface ? 0.70 : 1.0);
  // Cinematic fog/sky tuning (inspired by slop-newyork presets, adapted to WebGL).
  scene.fog.color.setHex(st.fog);
  scene.fog.density = st.density * (COMBAT_ENABLED ? 0.72 : 1);
  sky.material.uniforms.topColor.value.setHex(st.sky);
  sky.material.uniforms.bottomColor.value.setHex(st.fog);
  sky.material.uniforms.sunColor.value.setHex(st.sun);
  sky.material.uniforms.sunDirection.value.set(...st.dir).normalize();
  sun.color.setHex(st.sun);
  sun.intensity = st.night ? 0.50 : st.name === 'SUNSET' ? 1.65 : st.name === 'MIST' ? 1.20 : 2.25;
  sun.position.set(st.dir[0] * 120, st.dir[1] * 120, st.dir[2] * 120);
  hemi.color.setHex(st.sky);
  hemi.groundColor.setHex(st.night ? 0x1b2a34 : st.name === 'DESERT' ? 0xc59b6b : 0x6a7054);
  hemi.intensity = st.night ? 0.48 : st.name === 'MIST' ? 1.10 : 1.40;
  renderer.toneMappingExposure = st.night ? 0.90 : st.name === 'DESERT' ? 1.08 : st.name === 'MIST' ? 1.0 : 1.06;
  sky.material.uniforms.starIntensity.value = st.stars;
  moon.visible = st.night;
  moon.material.opacity = st.night ? 0.96 : 0;
  cloudsMesh.material.opacity = st.night ? 0.16 : st.name === 'DESERT' ? 0.26 : st.name === 'MIST' ? 0.72 : 0.50;
  matStud.emissiveIntensity = st.night ? 2.4 : 0;
  matStreetLamp.emissiveIntensity = st.night ? 2.2 : 0;
  // Night/wet-road feel: darker, smoother asphalt picks reflections.
  const wet = st.night ? 0.55 : st.name === 'MIST' ? 0.35 : 0.12;
  matRoad.roughness = 0.92 - wet * 0.28;
  matRoad.metalness = 0.02 + wet * 0.06;
  matRoad.envMapIntensity = 0.55 + wet * 0.55;
  matRoad.color.setHex(st.night ? 0x7d8385 : WORLDS[worldIndex].road);
  matLine.roughness = st.night ? 0.72 : 0.84;
  matDash.roughness = st.night ? 0.72 : 0.84;
  bloomBase = st.night ? 0.50 : st.name === 'SUNSET' ? 0.46 : 0.34;
  applyCarNight(st);
  applyGrade();
  applyQuality();
  for (const v of cars) {
    for (const hl of v.userData.headlights) hl.intensity = st.night ? 13 : 0;
  }
  clearChunks();
  ensureChunks(state.s);
  for (const chunk of chunks.values()) chunk.nightLights.visible = st.night;
  if (survival.active) {
    clearPickups();
    ensurePickups(state.s);
    placeBeacon(survival.mission?.targetS ?? state.s);
  }
  syncUI();
}

/* ---------- the cars ---------- */
function roundedBoxGeometry(w, h, d, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  const bevel = Math.min(r * 0.35, 0.04);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: d, bevelEnabled: true, bevelThickness: bevel,
    bevelSize: bevel, bevelSegments: 3, curveSegments: 6,
  });
  geo.translate(0, 0, -d / 2);
  return geo;
}
function roundedBox(w, h, d, r, material) {
  const m = new THREE.Mesh(roundedBoxGeometry(w, h, d, r), material);
  m.castShadow = true;
  return m;
}

/* Soft elliptical contact shadow, drawn in code so there is no extra asset. */
let _contactTex = null;
function contactTexture() {
  if (_contactTex) return _contactTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 3, 64, 64, 62);
  grad.addColorStop(0, 'rgba(8,12,13,0.72)');
  grad.addColorStop(0.55, 'rgba(8,12,13,0.26)');
  grad.addColorStop(1, 'rgba(8,12,13,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  _contactTex = new THREE.CanvasTexture(c);
  return _contactTex;
}
function addContactShadow(g, width, length, opacity = 0.42) {
  const s = new THREE.Mesh(
    new THREE.PlaneGeometry(width, length),
    new THREE.MeshBasicMaterial({
      map: contactTexture(), transparent: true, opacity,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
    })
  );
  s.rotation.x = -Math.PI / 2;
  s.position.y = 0.028;
  g.add(s);
}
/* Car materials are registered so the night preset can damp reflections and
   clearcoat instead of turning every vehicle into a bright mirror under bloom. */
const carPaintMats = new Set();
const carGlassMats = new Set();
const carChromeMats = new Set();
const carLampMats = new Set();
const carTailMats = new Set();
function trackCarMat(set, mat) {
  mat.userData.dayLook = {
    envMapIntensity: mat.envMapIntensity ?? 1,
    roughness: mat.roughness,
    clearcoatRoughness: mat.clearcoatRoughness,
    opacity: mat.opacity,
    emissiveIntensity: mat.emissiveIntensity ?? 0,
    color: mat.color ? mat.color.clone() : null,
  };
  set.add(mat);
  return mat;
}
function applyCarNight(st) {
  const night = !!st.night;
  for (const m of carPaintMats) {
    const b = m.userData.dayLook;
    m.envMapIntensity = night ? 0.42 : b.envMapIntensity;
    m.roughness = night ? 0.40 : b.roughness;
    if (m.clearcoatRoughness !== undefined) m.clearcoatRoughness = night ? 0.32 : b.clearcoatRoughness;
    // Moonlight should not turn white cars into glowing boxes.
    if (b.color) m.color.copy(b.color).multiplyScalar(night ? 0.52 : 1);
  }
  for (const m of carGlassMats) {
    const b = m.userData.dayLook;
    m.envMapIntensity = night ? 0.55 : b.envMapIntensity;
    m.roughness = night ? 0.14 : b.roughness;
    if (m.transparent) m.opacity = night ? Math.min(0.60, b.opacity + 0.12) : b.opacity;
  }
  for (const m of carChromeMats) {
    const b = m.userData.dayLook;
    m.envMapIntensity = night ? 0.60 : b.envMapIntensity;
    m.roughness = night ? 0.36 : b.roughness;
    if (b.color) m.color.copy(b.color).multiplyScalar(night ? 0.62 : 1);
  }
  for (const m of carLampMats) {
    const b = m.userData.dayLook;
    m.envMapIntensity = night ? 0.40 : b.envMapIntensity;
    m.emissiveIntensity = night ? b.emissiveIntensity * 2.2 : b.emissiveIntensity;
  }
  for (const m of carTailMats) {
    const b = m.userData.dayLook;
    m.emissiveIntensity = night ? b.emissiveIntensity * 2.0 : b.emissiveIntensity;
  }
}
function vehicleMaterials(sp) {
  return {
    paint: trackCarMat(carPaintMats, new THREE.MeshPhysicalMaterial({
      color: sp.color, roughness: 0.28, metalness: 0.35,
      clearcoat: 0.90, clearcoatRoughness: 0.14, envMapIntensity: 1.0,
    })),
    glass: trackCarMat(carGlassMats, new THREE.MeshStandardMaterial({
      color: 0x1d2a30, roughness: 0.06, metalness: 0.20,
      transparent: true, opacity: 0.46, side: THREE.DoubleSide,
      depthWrite: false, envMapIntensity: 1.2,
    })),
    dark: new THREE.MeshStandardMaterial({ color: 0x14181a, roughness: 0.85, envMapIntensity: 0.4 }),
    carbon: new THREE.MeshStandardMaterial({ color: 0x101516, roughness: 0.54, metalness: 0.24, envMapIntensity: 0.7 }),
    chrome: trackCarMat(carChromeMats, new THREE.MeshStandardMaterial({
      color: 0xc3c9ca, roughness: 0.20, metalness: 0.92, envMapIntensity: 1.6,
    })),
    tyreMat: new THREE.MeshStandardMaterial({
      map: TEX.tyre, normalMap: TEX.tyreN,
      normalScale: new THREE.Vector2(0.85, 0.85),
      color: 0xffffff, roughness: 0.98,
    }),
    lamp: trackCarMat(carLampMats, new THREE.MeshStandardMaterial({
      color: 0xfff6d8, emissive: 0xffecbb, emissiveIntensity: 0.45,
      roughness: 0.18, metalness: 0.12, envMapIntensity: 1.2,
    })),
    tail: trackCarMat(carTailMats, new THREE.MeshStandardMaterial({
      color: 0x9b241b, emissive: 0x6e120b, emissiveIntensity: 0.5, roughness: 0.32,
    })),
    amber: new THREE.MeshStandardMaterial({ color: 0xd48327, emissive: 0x7a3c08, emissiveIntensity: 0.35 }),
    cluster: new THREE.MeshStandardMaterial({
      color: 0x14252b, emissive: 0x2aa4b8, emissiveIntensity: 0.65, roughness: 0.22,
    }),
  };
}
/* Small original details that make the procedural bodies read as real 3D
   objects from every camera: driver, belts, wipers, vents and rear hardware. */
function addCarInteriorDetail(g, sp, M, hood) {
  const { dark, carbon, chrome, glass, tail, cluster } = M;
  const skin = new THREE.MeshStandardMaterial({ color: 0x9a7055, roughness: 0.82 });
  const cloth = new THREE.MeshStandardMaterial({ color: 0x30383a, roughness: 0.94 });
  const sx = sp.seatX;

  /* Keep the driver fully under the roofline; seatY is also the cabin-camera
     height, so lower the meshes relative to roofY instead of changing the spec. */
  const torso = roundedBox(0.46, 0.54, 0.28, 0.12, cloth);
  torso.position.set(sx, sp.roofY - 0.72, sp.seatZ + 0.10);
  torso.rotation.x = -0.08;
  g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), skin);
  head.position.set(sx, sp.roofY - 0.38, sp.seatZ + 0.16);
  head.castShadow = true;
  g.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.162, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), dark);
  hair.position.copy(head.position);
  hair.position.y += 0.012;
  g.add(hair);
  g.add(tubeBetween(
    new THREE.Vector3(sx - 0.16, sp.roofY - 0.74, sp.seatZ - 0.04),
    new THREE.Vector3(sx + 0.10, sp.roofY - 0.44, sp.seatZ + 0.14), 0.018, carbon, 6
  ));

  for (const side of [-1, 1]) {
    const vent = roundedBox(0.18, 0.07, 0.035, 0.02, carbon);
    vent.position.set(side * sp.width * 0.18, hood + 0.40, sp.cabinFront + 0.04);
    g.add(vent);
    const wiper = tubeBetween(
      new THREE.Vector3(side * 0.10, hood + 0.24, sp.cabinFront + 0.10),
      new THREE.Vector3(side * 0.50, hood + 0.32, sp.cabinFront + 0.13), 0.012, dark, 6
    );
    g.add(wiper);
  }
  const lightBar = roundedBox(sp.width * 0.56, 0.07, 0.045, 0.025, tail);
  lightBar.position.set(0, hood - 0.04, sp.tail + 0.09);
  g.add(lightBar);
  const cameraPod = roundedBox(0.14, 0.09, 0.12, 0.03, cluster);
  cameraPod.position.set(0, sp.roofY - 0.10, sp.cabinFront + 0.34);
  g.add(cameraPod);
  for (const side of [-1, 1]) {
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.32, 12), chrome);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(side * sp.width * 0.30, 0.24, sp.tail + 0.16);
    g.add(exhaust);
  }
}

function makeCar(sp) {
  const g = new THREE.Group();
  const M = vehicleMaterials(sp);
  const { paint, glass, dark, carbon, chrome, tyreMat, lamp, tail, amber, cluster } = M;

  const hood = sp.roofY * 0.49;
  const sill = sp.wheelR * 0.6 + 0.07;
  const arch = sp.wheelR + 0.13;

  /* A single extruded side profile with real wheel-arch cutouts: the body is
     one continuous shell rather than a stack of rectangular blocks. */
  const profile = new THREE.Shape();
  profile.moveTo(sp.nose, sill);
  profile.lineTo(sp.nose, hood - 0.16);
  profile.quadraticCurveTo(sp.nose + 0.05, hood + 0.02, sp.nose + 0.34, hood + 0.04);
  profile.lineTo(sp.cabinFront, hood + 0.10);
  profile.lineTo(sp.cabinRear + 0.34, hood + 0.11);
  profile.lineTo(sp.tail - 0.18, hood + 0.03);
  profile.quadraticCurveTo(sp.tail, hood, sp.tail, sill + 0.02);
  profile.lineTo(sp.tail, sill);
  profile.lineTo(sp.wheelZ + arch, sill);
  profile.absarc(sp.wheelZ, sill, arch, 0, Math.PI, false);
  profile.lineTo(-sp.wheelZ + arch, sill);
  profile.absarc(-sp.wheelZ, sill, arch, 0, Math.PI, false);
  profile.lineTo(sp.nose, sill);
  profile.closePath();
  const bodyGeo = new THREE.ExtrudeGeometry(profile, {
    depth: sp.width, bevelEnabled: true, bevelThickness: 0.09,
    bevelSize: 0.07, bevelSegments: 2, curveSegments: 5,
  });
  bodyGeo.rotateY(-Math.PI / 2);
  bodyGeo.translate(sp.width / 2, 0, 0);
  /* Taper the extruded shell: narrow the greenhouse and the bumper ends so the
     car reads as a rounded body instead of a slab with a roof. */
  {
    const pos = bodyGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const upper = smoothstep(hood - 0.04, sp.roofY, y);
      const end = Math.max(
        smoothstep(0.0, 0.85, Math.abs(z - sp.nose)),
        smoothstep(0.0, 0.85, Math.abs(sp.tail - z))
      );
      pos.setX(i, x * (1 - 0.17 * upper) * (1 - 0.07 * end));
    }
    pos.needsUpdate = true;
    bodyGeo.computeVertexNormals();
  }
  const body = new THREE.Mesh(bodyGeo, paint);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  /* Separate greenhouse above the beltline: painted pillars/roof with real
     glazing, instead of a solid slab that swallows the windows. */
  const belt = hood + 0.10;
  const cabinW = sp.width * 0.86;
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(sp.cabinFront - 0.02, belt);
  cabinShape.lineTo(sp.cabinFront + 0.32, sp.roofY);
  cabinShape.lineTo(sp.cabinRear - 0.18, sp.roofY + 0.02);
  cabinShape.lineTo(sp.cabinRear + 0.36, belt);
  cabinShape.closePath();
  const cabinGeo = new THREE.ExtrudeGeometry(cabinShape, {
    depth: cabinW, bevelEnabled: true, bevelThickness: 0.05,
    bevelSize: 0.05, bevelSegments: 2, curveSegments: 4,
  });
  cabinGeo.rotateY(-Math.PI / 2);
  cabinGeo.translate(cabinW / 2, 0, 0);
  const cabin = new THREE.Mesh(cabinGeo, glass);
  cabin.castShadow = false;
  g.add(cabin);
  const cabinX = cabinW / 2;
  const cabinRise = Math.max(0.2, sp.roofY - belt);
  // Painted roof cap and B-pillars break up the glass canopy.
  const roofCap = roundedBox(cabinW * 0.96, 0.07, Math.max(0.2, (sp.cabinRear - 0.18) - (sp.cabinFront + 0.32)), 0.03, carbon);
  roofCap.position.set(0, sp.roofY + 0.03, (sp.cabinFront + 0.32 + sp.cabinRear - 0.18) / 2);
  g.add(roofCap);
  for (const side of [-1, 1]) {
    const pillar = roundedBox(0.055, cabinRise * 0.88, 0.10, 0.02, carbon);
    pillar.position.set(side * cabinX, belt + cabinRise * 0.44, sp.cabinRear - 0.18);
    g.add(pillar);
  }

  /* Dark arch liners give the wheel openings depth instead of a flat cut-out,
     and a fine shoulder line breaks up the large painted surfaces. */
  const archGeo = new THREE.TorusGeometry(arch, 0.052, 6, 16, Math.PI);
  const shoulderLen = Math.max(0.5, sp.tail - sp.nose - 0.44);
  for (const side of [-1, 1]) {
    for (const z of [-sp.wheelZ, sp.wheelZ]) {
      const liner = new THREE.Mesh(archGeo, dark);
      liner.position.set(side * (sp.width / 2 + 0.025), sill, z);
      liner.rotation.y = Math.PI / 2;
      g.add(liner);
    }
    const shoulder = roundedBox(0.018, 0.026, shoulderLen, 0.01, chrome);
    shoulder.position.set(side * (sp.width / 2 + 0.02), hood + 0.035, (sp.nose + sp.tail) / 2);
    g.add(shoulder);
  }

  /* Bonnet creases, grille, intake, bumpers and side furniture. */
  for (const x of [-sp.width * 0.24, sp.width * 0.24]) {
    const crease = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.018, 1.0), chrome);
    crease.position.set(x, hood + 0.085, sp.nose + 0.72);
    g.add(crease);
  }
  const grille = roundedBox(sp.width * 0.56, 0.25, 0.07, 0.05, carbon);
  grille.position.set(0, hood - 0.20, sp.nose - 0.04);
  g.add(grille);
  for (let i = -1; i <= 1; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(sp.width * 0.50, 0.018, 0.03), chrome);
    slat.position.set(0, hood - 0.20 + i * 0.075, sp.nose - 0.09);
    g.add(slat);
  }
  const intake = roundedBox(sp.width * 0.68, 0.16, 0.10, 0.05, carbon);
  intake.position.set(0, sill + 0.08, sp.nose - 0.10);
  g.add(intake);
  const frontLip = roundedBox(sp.width * 0.96, 0.17, 0.20, 0.05, paint);
  frontLip.position.set(0, sill + 0.07, sp.nose - 0.08);
  g.add(frontLip);
  const rearBumper = roundedBox(sp.width * 0.96, 0.22, 0.18, 0.06, paint);
  rearBumper.position.set(0, sill + 0.06, sp.tail + 0.07);
  g.add(rearBumper);

  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, sp.wheelZ * 1.55), carbon);
    skirt.position.set(side * (sp.width / 2 + 0.01), sill + 0.02, 0);
    g.add(skirt);

    const mirrorArm = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.035, 0.08), dark);
    mirrorArm.position.set(side * (cabinX + 0.10), hood + 0.22, sp.cabinFront + 0.10);
    g.add(mirrorArm);
    const mirror = roundedBox(0.22, 0.13, 0.28, 0.05, paint);
    mirror.position.set(side * (cabinX + 0.22), hood + 0.24, sp.cabinFront + 0.10);
    g.add(mirror);

    const doorSeam = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.62, 0.018), carbon);
    doorSeam.position.set(side * (sp.width / 2 + 0.015), hood + 0.26, -0.05);
    g.add(doorSeam);
    for (const z of [-0.22, 0.70]) {
      const handle = roundedBox(0.045, 0.05, 0.22, 0.02, chrome);
      handle.position.set(side * (sp.width / 2 + 0.03), hood + 0.10, z);
      g.add(handle);
    }
  }
  if (sp.style === 'coupe') {
    for (const x of [-0.36, 0.36]) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.018, 0.38), carbon);
      vent.position.set(x, hood + 0.09, sp.nose + 1.05);
      g.add(vent);
    }
    const wing = roundedBox(sp.width * 0.88, 0.055, 0.30, 0.025, carbon);
    wing.position.set(0, hood + 0.34, sp.tail - 0.20);
    g.add(wing);
  }
  if (sp.style === 'tourer' || sp.style === 'suv') {
    for (const x of [-sp.width * 0.32, sp.width * 0.32]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.06, sp.cabinRear - sp.cabinFront), chrome);
      rail.position.set(x, sp.roofY + 0.06, (sp.cabinFront + sp.cabinRear) / 2);
      g.add(rail);
    }
  }
  if (sp.style === 'suv') {
    const spare = new THREE.Mesh(new THREE.CylinderGeometry(sp.wheelR * 0.86, sp.wheelR * 0.86, 0.20, 20), tyreMat);
    spare.rotation.z = Math.PI / 2;
    spare.position.set(0, hood + 0.12, sp.tail + 0.18);
    spare.castShadow = true;
    g.add(spare);
    const step = roundedBox(sp.width * 0.92, 0.08, 0.26, 0.03, dark);
    step.position.set(0, sill - 0.02, 0.05);
    g.add(step);
    const snorkel = tubeBetween(
      new THREE.Vector3(sp.width * 0.48, sill + 0.10, sp.cabinFront - 0.24),
      new THREE.Vector3(sp.width * 0.52, hood + 0.48, sp.cabinFront - 0.30), 0.045, dark, 8
    );
    g.add(snorkel);
    for (const side of [-1, 1]) {
      const lampPod = roundedBox(0.28, 0.20, 0.10, 0.05, lamp);
      lampPod.position.set(side * sp.width * 0.32, hood + 0.38, sp.nose - 0.02);
      g.add(lampPod);
    }
  }
  if (sp.style === 'hatch') {
    const wing = roundedBox(sp.width * 0.86, 0.055, 0.22, 0.025, paint);
    wing.position.set(0, sp.roofY + 0.02, sp.cabinRear + 0.08);
    g.add(wing);
    const wiper = tubeBetween(
      new THREE.Vector3(-0.28, (hood + sp.roofY) / 2, sp.cabinRear + 0.10),
      new THREE.Vector3(0.28, (hood + sp.roofY) / 2 + 0.04, sp.cabinRear + 0.10), 0.012, dark, 6
    );
    g.add(wiper);
  }
  if (sp.style === 'compact') {
    for (const side of [-1, 1]) {
      const chromeLine = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.022, sp.cabinRear - sp.cabinFront), chrome);
      chromeLine.position.set(side * (sp.width / 2 + 0.035), hood + 0.18, (sp.cabinFront + sp.cabinRear) / 2);
      g.add(chromeLine);
    }
  }

  /* Glazing. */

  /* Wheels: tread, sidewall, multi-spoke rims, brake disc and caliper. */
  const tyreGeo = new THREE.CylinderGeometry(sp.wheelR, sp.wheelR, sp.wheelW, 28);
  tyreGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(sp.wheelR * 0.63, sp.wheelR * 0.63, 0.05, 24);
  rimGeo.rotateZ(Math.PI / 2);
  const discGeo = new THREE.CylinderGeometry(sp.wheelR * 0.70, sp.wheelR * 0.70, 0.035, 24);
  discGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.028, sp.wheelR * 0.52, 0.055);
  const hubGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.07, 12);
  hubGeo.rotateZ(Math.PI / 2);
  const caliperMat = new THREE.MeshStandardMaterial({ color: 0xa6412f, roughness: 0.5, metalness: 0.3 });
  const wheels = [];
  for (const x of [-sp.width / 2 + 0.04, sp.width / 2 - 0.04]) {
    for (const z of [-sp.wheelZ, sp.wheelZ]) {
      const pivot = new THREE.Group();
      pivot.position.set(x, sp.wheelR, z);
      const w = new THREE.Mesh(tyreGeo, tyreMat);
      w.castShadow = true;
      pivot.add(w);

      const out = Math.sign(x);
      const disc = new THREE.Mesh(discGeo, carbon);
      disc.position.x = out * (sp.wheelW / 2 + 0.01);
      w.add(disc);
      const rim = new THREE.Mesh(rimGeo, chrome);
      rim.position.x = out * (sp.wheelW / 2 + 0.04);
      w.add(rim);
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3;
        const spoke = new THREE.Mesh(spokeGeo, chrome);
        spoke.position.set(out * (sp.wheelW / 2 + 0.07), Math.cos(a) * sp.wheelR * 0.30, Math.sin(a) * sp.wheelR * 0.30);
        spoke.rotation.x = a;
        w.add(spoke);
      }
      const hub = new THREE.Mesh(hubGeo, chrome);
      hub.position.x = out * (sp.wheelW / 2 + 0.08);
      w.add(hub);

      const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.10), caliperMat);
      caliper.position.set(out * (sp.wheelW / 2 + 0.02), sp.wheelR * 0.46, 0);
      pivot.add(caliper);
      g.add(pivot);
      wheels.push({ pivot, wheel: w, front: z < 0 });
    }
  }

  /* Lights and headlight beams. */
  const headlights = [];
  for (const side of [-1, 1]) {
    const x = side * sp.width * 0.33;
    const head = roundedBox(0.50, 0.17, 0.09, 0.05, lamp);
    head.position.set(x, hood - 0.07, sp.nose - 0.07);
    g.add(head);
    const projector = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.022, 8, 18), chrome);
    projector.position.set(x, hood - 0.07, sp.nose - 0.14);
    g.add(projector);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 8), lamp);
    bulb.position.set(x, hood - 0.07, sp.nose - 0.15);
    g.add(bulb);
    const indicator = roundedBox(0.13, 0.12, 0.08, 0.03, amber);
    indicator.position.set(side * sp.width * 0.45, hood - 0.07, sp.nose - 0.06);
    g.add(indicator);
    const back = roundedBox(0.50, 0.16, 0.08, 0.04, tail);
    back.position.set(x, hood - 0.06, sp.tail + 0.06);
    g.add(back);

    const beam = new THREE.SpotLight(0xfff1cd, 0, 170, Math.PI / 6, 0.6, 1.1);
    beam.position.set(x, hood - 0.12, sp.nose - 0.05);
    beam.target.position.set(x, 0.30, sp.nose - 26);
    g.add(beam);
    g.add(beam.target);
    headlights.push(beam);
  }
  const plate = roundedBox(0.50, 0.16, 0.035, 0.02, chrome);
  plate.position.set(0, sill + 0.34, sp.tail + 0.10);
  g.add(plate);
  const plateInset = roundedBox(0.42, 0.11, 0.02, 0.01, carbon);
  plateInset.position.set(0, sill + 0.34, sp.tail + 0.12);
  g.add(plateInset);
  for (const side of [-1, 1]) {
    const reflector = roundedBox(0.14, 0.055, 0.035, 0.015, tail);
    reflector.position.set(side * sp.width * 0.38, sill + 0.18, sp.tail + 0.12);
    g.add(reflector);
  }
  const diffuser = roundedBox(sp.width * 0.70, 0.10, 0.14, 0.03, carbon);
  diffuser.position.set(0, sill - 0.02, sp.tail + 0.10);
  g.add(diffuser);
  const trunkSeam = roundedBox(sp.width * 0.74, 0.012, 0.025, 0.005, dark);
  trunkSeam.position.set(0, hood + 0.12, sp.cabinRear + 0.52);
  g.add(trunkSeam);
  if (sp.style === 'sedan' || sp.style === 'tourer' || sp.style === 'compact') {
    const antennaBase = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.04, 10), dark);
    antennaBase.position.set(sp.width * 0.28, sp.roofY + 0.03, sp.cabinRear - 0.20);
    g.add(antennaBase);
    g.add(tubeBetween(
      new THREE.Vector3(sp.width * 0.28, sp.roofY + 0.05, sp.cabinRear - 0.20),
      new THREE.Vector3(sp.width * 0.28, sp.roofY + 0.52, sp.cabinRear - 0.34), 0.009, dark, 6
    ));
  }

  /* Driver's view: dash, instruments, screen, console, wheel, seats. */
  const interior = new THREE.Group();
  const dash = roundedBox(sp.width * 0.88, 0.26, 0.46, 0.06, dark);
  dash.position.set(0, hood + 0.22, sp.cabinFront + 0.02);
  dash.rotation.x = -0.12;
  interior.add(dash);
  const dials = roundedBox(0.62, 0.18, 0.05, 0.03, cluster);
  dials.position.set(sp.seatX, hood + 0.44, sp.cabinFront + 0.10);
  interior.add(dials);
  const screen = roundedBox(0.40, 0.23, 0.035, 0.025, cluster);
  screen.position.set(sp.seatX * -0.35, hood + 0.46, sp.cabinFront + 0.07);
  interior.add(screen);
  const consoleBox = roundedBox(0.36, 0.20, 0.90, 0.06, dark);
  consoleBox.position.set(0, hood + 0.11, sp.cabinFront + 0.62);
  interior.add(consoleBox);
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.034, 9, 26), dark);
  wheelRim.position.set(sp.seatX, hood + 0.40, sp.cabinFront + 0.22);
  wheelRim.rotation.x = 0.42;
  interior.add(wheelRim);
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3 + Math.PI / 2;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.24, 0.022), chrome);
    spoke.position.set(sp.seatX + Math.cos(a) * 0.11, hood + 0.40 + Math.sin(a) * 0.11, sp.cabinFront + 0.22);
    spoke.rotation.z = -a;
    interior.add(spoke);
  }
  const hub = new THREE.Mesh(hubGeo, chrome);
  hub.rotation.y = Math.PI / 2;
  hub.position.set(sp.seatX, hood + 0.40, sp.cabinFront + 0.25);
  interior.add(hub);
  for (const sx of [-Math.abs(sp.seatX), Math.abs(sp.seatX)]) {
    const cushion = roundedBox(0.70, 0.15, 0.66, 0.06, dark);
    cushion.position.set(sx, sp.roofY - 0.80, sp.seatZ);
    interior.add(cushion);
    const backrest = roundedBox(0.70, 0.66, 0.16, 0.07, dark);
    backrest.position.set(sx, sp.roofY - 0.48, sp.seatZ + 0.32);
    backrest.rotation.x = -0.10;
    interior.add(backrest);
    const headrest = roundedBox(0.24, 0.13, 0.10, 0.04, dark);
    headrest.position.set(sx, sp.roofY - 0.32, sp.seatZ + 0.18);
    interior.add(headrest);
  }
  const mirrorGlass = roundedBox(0.34, 0.10, 0.05, 0.02, chrome);
  mirrorGlass.position.set(0, sp.roofY - 0.14, sp.cabinFront + 0.30);
  interior.add(mirrorGlass);
  g.add(interior);
  addCarInteriorDetail(g, sp, M, hood);

  addContactShadow(g, sp.width * 1.7, sp.length * 1.3);

  g.userData.spec = sp;
  g.userData.wheels = wheels;
  g.userData.tail = tail;
  g.userData.lamp = lamp;
  g.userData.headlights = headlights;
  g.userData.interior = interior;
  return g;
}

function tubeBetween(a, b, r, material, segments = 10) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, dir.length(), segments), material);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  m.castShadow = true;
  return m;
}

/* Extra mechanical detail for the bike silhouettes: discs, chain, gaiters,
   footpegs and instruments. All geometry is authored here from primitives. */
function addBikeDetail(g, sp, M, ay, barY, barZ, isCruiser, isScooter) {
  const { carbon, chrome, dark, cluster, tail } = M;
  const frontDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(sp.wheelR * 0.52, sp.wheelR * 0.52, 0.025, 18), chrome
  );
  frontDisc.rotation.z = Math.PI / 2;
  frontDisc.position.set(0.09, ay, -sp.wheelZ);
  g.add(frontDisc);
  const caliper = roundedBox(0.07, 0.16, 0.12, 0.025, dark);
  caliper.position.set(0.12, ay + sp.wheelR * 0.38, -sp.wheelZ + 0.06);
  g.add(caliper);

  if (!isScooter) {
    for (const side of [-1, 1]) {
      g.add(tubeBetween(
        new THREE.Vector3(side * 0.08, ay + 0.18, sp.wheelZ - 0.06),
        new THREE.Vector3(side * 0.08, ay + 0.22, 0.16), 0.018, dark, 6
      ));
      const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 8), chrome);
      peg.rotation.z = Math.PI / 2;
      peg.position.set(side * 0.23, ay + 0.16, 0.16);
      g.add(peg);
    }
  }
  for (const side of [-1, 1]) {
    for (const y of [ay + 0.58, ay + 0.70]) {
      const gaiter = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.014, 5, 10), dark);
      gaiter.rotation.x = Math.PI / 2;
      gaiter.position.set(side * 0.11, y, -sp.wheelZ + 0.10);
      g.add(gaiter);
    }
  }
  const dashPod = roundedBox(0.26, 0.13, 0.09, 0.035, cluster);
  dashPod.position.set(0, barY + 0.11, barZ + 0.07);
  g.add(dashPod);
  for (const side of [-1, 1]) {
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.035, 14), chrome);
    dial.position.set(side * 0.06, barY + 0.11, barZ + 0.125);
    g.add(dial);
  }
  const plate = roundedBox(0.24, 0.12, 0.035, 0.02, carbon);
  plate.position.set(0, ay + (isCruiser ? 0.56 : 0.68), sp.tail + 0.07);
  g.add(plate);
  const tailGlow = roundedBox(0.12, 0.05, 0.03, 0.015, tail);
  tailGlow.position.set(0, ay + (isCruiser ? 0.70 : 0.82), sp.tail + 0.02);
  g.add(tailGlow);
}

/* A compact sportbike: visible frame, fork, engine, rider and treaded wheels.
   It is authored here from primitives, not imported from another game. */
function makeBike(sp) {
  const g = new THREE.Group();
  const M = vehicleMaterials(sp);
  const { paint, glass, dark, carbon, chrome, tyreMat, lamp, tail, amber, cluster } = M;
  const ay = sp.wheelR;
  const style = sp.style || 'sportbike';
  const isCommuter = style === 'commuter';
  const isCruiser = style === 'cruiser';
  const isScooter = style === 'scooter';
  const isNaked = style === 'naked';
  const isRacing = style === 'racing';
  const rear = new THREE.Vector3(0, ay, sp.wheelZ);
  const front = new THREE.Vector3(0, ay, -sp.wheelZ);
  const head = new THREE.Vector3(0, ay + (isCommuter || isScooter ? 0.70 : 0.78), -0.48);
  const seatNode = new THREE.Vector3(0, ay + (isCruiser ? 0.64 : 0.72), 0.22);
  const engineNode = new THREE.Vector3(0, ay + (isScooter ? 0.18 : 0.28), 0.10);

  if (!isScooter) {
    for (const [a, b, r, mat] of [
      [rear, seatNode, 0.055, paint], [seatNode, head, 0.06, paint],
      [head, engineNode, 0.07, paint], [engineNode, rear, 0.05, chrome],
      [head, front, 0.045, chrome],
    ]) g.add(tubeBetween(a, b, r, mat));
  }

  for (const x of [-0.11, 0.11]) {
    g.add(tubeBetween(
      new THREE.Vector3(x, head.y + 0.04, head.z),
      new THREE.Vector3(x, front.y, front.z), 0.032, chrome
    ));
  }
  const engine = roundedBox(0.44, 0.36, 0.54, 0.09, carbon);
  engine.position.copy(engineNode);
  g.add(engine);
  const pipe = tubeBetween(
    new THREE.Vector3(0.18, ay + 0.24, 0.34),
    new THREE.Vector3(0.18, ay + 0.40, sp.tail - 0.05), 0.065, chrome
  );
  g.add(pipe);

  // Sculpted tank rather than a sphere, so the silhouette reads as a bike from behind.
  const tank = roundedBox(
    isCruiser ? 0.52 : isCommuter ? 0.40 : isScooter ? 0.34 : 0.48,
    isCruiser ? 0.22 : isCommuter ? 0.20 : isScooter ? 0.16 : 0.26,
    isCruiser ? 0.98 : isCommuter ? 0.66 : isScooter ? 0.50 : 0.76,
    0.10, paint
  );
  tank.position.set(0, ay + (isScooter ? 0.56 : isCruiser ? 0.70 : 0.78), -0.20);
  tank.castShadow = true;
  g.add(tank);
  const tankCap = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.035, 12), chrome);
  tankCap.position.set(0, ay + (isScooter ? 0.64 : isCruiser ? 0.81 : 0.91), -0.24);
  g.add(tankCap);
  const seat = roundedBox(
    isCruiser ? 0.46 : 0.36, isCruiser ? 0.15 : 0.11,
    isCommuter || isCruiser || isScooter ? 0.76 : 0.58, 0.05, dark
  );
  seat.position.set(0, ay + (isCruiser ? 0.76 : isScooter ? 0.72 : 0.86), isScooter ? 0.28 : 0.48);
  g.add(seat);
  if (!isScooter) {
    const cowl = roundedBox(0.34, 0.24, 0.50, 0.09, paint);
    cowl.position.set(0, ay + (isCommuter ? 0.70 : 0.78), sp.tail - 0.24);
    g.add(cowl);
  }
  if (isRacing || !isCommuter && !isCruiser && !isNaked && !isScooter) {
    const fairing = roundedBox(isRacing ? 0.64 : 0.56, 0.38, isRacing ? 0.34 : 0.24, 0.11, paint);
    fairing.position.set(0, ay + 0.92, -0.72);
    g.add(fairing);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.36, isRacing ? 0.34 : 0.26), glass);
    screen.position.set(0, ay + 1.20, -0.62);
    screen.rotation.x = -0.42;
    g.add(screen);
  }
  if (isRacing) {
    for (const side of [-1, 1]) {
      const winglet = roundedBox(0.16, 0.05, 0.28, 0.02, carbon);
      winglet.position.set(side * 0.30, ay + 0.88, -0.74);
      winglet.rotation.y = side * 0.24;
      g.add(winglet);
    }
  }
  if (isNaked) {
    const radiator = roundedBox(0.52, 0.30, 0.10, 0.04, carbon);
    radiator.position.set(0, ay + 0.56, -0.56);
    g.add(radiator);
  }
  if (isCruiser) {
    for (const side of [-1, 1]) {
      g.add(tubeBetween(
        new THREE.Vector3(side * 0.20, ay + 0.22, sp.tail - 0.14),
        new THREE.Vector3(side * 0.18, ay + 0.62, sp.tail - 0.08), 0.035, chrome, 8
      ));
    }
  }
  if (isCommuter) {
    const rack = roundedBox(0.34, 0.05, 0.42, 0.025, chrome);
    rack.position.set(0, ay + 0.86, sp.tail - 0.12);
    g.add(rack);
    for (const side of [-1, 1]) {
      const panel = roundedBox(0.035, 0.30, 0.34, 0.03, paint);
      panel.position.set(side * 0.19, ay + 0.30, 0.12);
      g.add(panel);
    }
  }
  if (isScooter) {
    const floor = roundedBox(0.48, 0.08, 0.66, 0.04, dark);
    floor.position.set(0, ay + 0.02, 0.16);
    g.add(floor);
    const apron = roundedBox(0.54, 0.58, 0.18, 0.09, paint);
    apron.position.set(0, ay + 0.36, -0.52);
    g.add(apron);
    const underSeat = roundedBox(0.50, 0.42, 0.72, 0.12, paint);
    underSeat.position.set(0, ay + 0.42, 0.38);
    g.add(underSeat);
  }

  const barY = ay + (isCommuter || isCruiser || isScooter ? 1.18 : isNaked ? 1.12 : 1.08);
  const barZ = isScooter ? -0.50 : -0.54;
  const barHalf = isCruiser ? 0.42 : isCommuter || isScooter ? 0.32 : 0.34;
  const bar = tubeBetween(
    new THREE.Vector3(-barHalf, barY, barZ),
    new THREE.Vector3(barHalf, barY, barZ), 0.026, chrome
  );
  g.add(bar);
  for (const side of [-1, 1]) {
    const grip = roundedBox(0.12, 0.07, 0.07, 0.03, dark);
    grip.position.set(side * (barHalf - 0.02), barY, barZ);
    g.add(grip);
    g.add(tubeBetween(
      new THREE.Vector3(side * 0.18, barY + 0.02, barZ - 0.02),
      new THREE.Vector3(side * (barHalf + 0.02), barY + 0.22, barZ), 0.014, chrome, 8
    ));
    const mirror = roundedBox(0.16, 0.09, 0.05, 0.03, dark);
    mirror.position.set(side * (barHalf + 0.04), barY + 0.24, barZ);
    g.add(mirror);
  }

  /* Leaning rider completes the silhouette in chase and side views. */
  const upright = isCommuter || isCruiser || isScooter;
  const torso = roundedBox(0.42, 0.60, 0.30, 0.13, dark);
  torso.position.set(0, ay + (upright ? 1.20 : 1.25), upright ? 0.24 : 0.20);
  torso.rotation.x = upright ? -0.14 : -0.38;
  torso.castShadow = true;
  g.add(torso);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 14), paint);
  helmet.position.set(0, ay + (upright ? 1.62 : 1.63), upright ? 0.02 : -0.04);
  helmet.castShadow = true;
  g.add(helmet);
  const visor = roundedBox(0.32, 0.10, 0.06, 0.03, glass);
  visor.position.set(0, ay + (upright ? 1.62 : 1.63), upright ? -0.17 : -0.23);
  g.add(visor);
  for (const side of [-1, 1]) {
    g.add(tubeBetween(
      new THREE.Vector3(side * 0.18, ay + 1.40, upright ? 0.04 : -0.02),
      new THREE.Vector3(side * (barHalf - 0.02), barY, barZ), 0.045, dark, 8
    ));
    g.add(tubeBetween(
      new THREE.Vector3(side * 0.17, ay + 1.02, 0.28),
      new THREE.Vector3(side * 0.24, ay + 0.22, 0.36), 0.062, dark, 8
    ));
  }

  const tyreGeo = new THREE.CylinderGeometry(sp.wheelR, sp.wheelR, sp.wheelW, 24);
  tyreGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(sp.wheelR * 0.68, sp.wheelR * 0.68, 0.055, 20);
  rimGeo.rotateZ(Math.PI / 2);
  const discGeo = new THREE.CylinderGeometry(sp.wheelR * 0.78, sp.wheelR * 0.78, 0.02, 20);
  discGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.018, sp.wheelR * 1.25, 0.022);
  const wheels = [];
  for (const z of [-sp.wheelZ, sp.wheelZ]) {
    const pivot = new THREE.Group();
    pivot.position.set(0, sp.wheelR, z);
    const w = new THREE.Mesh(tyreGeo, tyreMat);
    w.castShadow = true;
    pivot.add(w);
    const disc = new THREE.Mesh(discGeo, carbon);
    disc.position.x = 0.02;
    w.add(disc);
    const rim = new THREE.Mesh(rimGeo, chrome);
    rim.position.x = 0.05;
    w.add(rim);
    for (let i = 0; i < 5; i++) {
      const spoke = new THREE.Mesh(spokeGeo, chrome);
      spoke.position.x = 0.07;
      spoke.rotation.x = i * Math.PI / 5;
      w.add(spoke);
    }
    g.add(pivot);
    wheels.push({ pivot, wheel: w, front: z < 0 });
  }

  const headlamp = roundedBox(0.30, 0.20, 0.08, 0.04, lamp);
  headlamp.position.set(0, ay + 0.94, sp.nose + 0.02);
  g.add(headlamp);
  if (isCommuter || isCruiser || isScooter || isNaked) {
    const roundLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.07, 20), lamp);
    roundLamp.rotation.x = Math.PI / 2;
    roundLamp.position.set(0, ay + 0.86, sp.nose - 0.02);
    g.add(roundLamp);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.018, 8, 20), chrome);
    bezel.position.set(0, ay + 0.86, sp.nose - 0.06);
    g.add(bezel);
  }
  const back = roundedBox(0.20, 0.10, 0.05, 0.03, tail);
  back.position.set(0, ay + 0.82, sp.tail - 0.02);
  g.add(back);
  const rearFender = new THREE.Mesh(new THREE.TorusGeometry(sp.wheelR * 1.02, 0.035, 5, 14, Math.PI), paint);
  rearFender.position.set(0, sp.wheelR, sp.wheelZ);
  rearFender.rotation.y = Math.PI / 2;
  g.add(rearFender);
  const bikePlate = roundedBox(0.20, 0.11, 0.02, 0.01, chrome);
  bikePlate.position.set(0, ay + 0.52, sp.tail + 0.01);
  g.add(bikePlate);
  const chainGuard = roundedBox(0.035, 0.10, 0.52, 0.02, carbon);
  chainGuard.position.set(0.16, ay + 0.22, 0.24);
  g.add(chainGuard);
  for (const side of [-1, 1]) {
    const ind = roundedBox(0.10, 0.08, 0.06, 0.02, amber);
    ind.position.set(side * 0.18, ay + 0.86, -0.44);
    g.add(ind);
  }
  const beam = new THREE.SpotLight(0xfff1cd, 0, 150, Math.PI / 7, 0.55, 1.1);
  beam.position.set(0, ay + 0.94, sp.nose);
  beam.target.position.set(0, 0.32, sp.nose - 26);
  g.add(beam);
  g.add(beam.target);

  const interior = new THREE.Group();
  const dash = roundedBox(0.24, 0.13, 0.05, 0.02, cluster);
  dash.position.set(0, ay + 1.10, -0.52);
  interior.add(dash);
  g.add(interior);
  addBikeDetail(g, sp, M, ay, barY, barZ, isCruiser, isScooter);
  addContactShadow(g, sp.width * 1.7, sp.length * 1.25, 0.36);

  g.userData.spec = sp;
  g.userData.wheels = wheels;
  g.userData.tail = tail;
  g.userData.lamp = lamp;
  g.userData.headlights = [beam];
  g.userData.interior = interior;
  return g;
}

/* A city bus with glazed sides, driver cab, rows of seats and three axles. */
function makeBus(sp) {
  const g = new THREE.Group();
  const { paint, glass, dark, carbon, chrome, tyreMat, lamp, tail, amber, cluster } = vehicleMaterials(sp);
  const baseY = 0.58;
  const bodyH = sp.roofY - baseY - 0.16;
  const body = roundedBox(sp.width, bodyH, sp.length, 0.30, paint);
  body.position.set(0, baseY + bodyH / 2, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  const roof = roundedBox(sp.width * 0.94, 0.14, sp.length * 0.97, 0.05, paint);
  roof.position.set(0, sp.roofY - 0.02, 0);
  g.add(roof);

  for (const side of [-1, 1]) {
    const glassSide = roundedBox(0.035, 0.98, sp.length * 0.78, 0.06, glass);
    glassSide.position.set(side * (sp.width / 2 + 0.01), baseY + bodyH * 0.66, 0.30);
    g.add(glassSide);
    for (let z = -3.7; z <= 4.1; z += 1.65) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 1.06, 0.07), paint);
      pillar.position.set(side * (sp.width / 2 + 0.03), baseY + bodyH * 0.66, z);
      g.add(pillar);
    }
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.18, sp.length * 0.86), chrome);
    stripe.position.set(side * (sp.width / 2 + 0.03), baseY + 0.34, 0);
    g.add(stripe);
  }
  const wind = roundedBox(sp.width * 0.82, 1.02, 0.05, 0.06, glass);
  wind.position.set(0, baseY + bodyH * 0.66, sp.nose + 0.02);
  g.add(wind);
  const rearWin = roundedBox(sp.width * 0.78, 0.86, 0.05, 0.05, glass);
  rearWin.position.set(0, baseY + bodyH * 0.66, sp.tail - 0.02);
  g.add(rearWin);
  const sign = roundedBox(sp.width * 0.46, 0.22, 0.05, 0.04, cluster);
  sign.position.set(0, sp.roofY - 0.36, sp.nose - 0.01);
  g.add(sign);
  const door = roundedBox(0.05, 1.55, 0.92, 0.04, glass);
  door.position.set(sp.width / 2 + 0.03, baseY + 0.82, -3.05);
  g.add(door);
  const seam = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.58, 0.03), dark);
  seam.position.set(sp.width / 2 + 0.05, baseY + 0.82, -2.58);
  g.add(seam);

  for (const z of [sp.nose - 0.04, sp.tail + 0.04]) {
    const bumper = roundedBox(sp.width * 0.98, 0.26, 0.22, 0.06, carbon);
    bumper.position.set(0, baseY + 0.12, z);
    g.add(bumper);
  }

  const tyreGeo = new THREE.CylinderGeometry(sp.wheelR, sp.wheelR, sp.wheelW, 24);
  tyreGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(sp.wheelR * 0.62, sp.wheelR * 0.62, 0.055, 20);
  rimGeo.rotateZ(Math.PI / 2);
  const wheels = [];
  for (const z of [-sp.wheelZ, 0.95, sp.wheelZ]) {
    for (const x of [-sp.width / 2 + 0.08, sp.width / 2 - 0.08]) {
      const pivot = new THREE.Group();
      pivot.position.set(x, sp.wheelR, z);
      const w = new THREE.Mesh(tyreGeo, tyreMat);
      w.castShadow = true;
      pivot.add(w);
      const out = Math.sign(x);
      const rim = new THREE.Mesh(rimGeo, chrome);
      rim.position.x = out * (sp.wheelW / 2 + 0.04);
      w.add(rim);
      for (let i = 0; i < 5; i++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.025, sp.wheelR * 1.05, 0.05), chrome);
        spoke.position.x = out * (sp.wheelW / 2 + 0.07);
        spoke.rotation.x = i * Math.PI / 5;
        w.add(spoke);
      }
      g.add(pivot);
      wheels.push({ pivot, wheel: w, front: z < 0 });
    }
  }

  const headlights = [];
  for (const side of [-1, 1]) {
    const x = side * sp.width * 0.34;
    const head = roundedBox(0.46, 0.22, 0.08, 0.04, lamp);
    head.position.set(x, baseY + 0.28, sp.nose - 0.05);
    g.add(head);
    const back = roundedBox(0.42, 0.24, 0.08, 0.04, tail);
    back.position.set(x, baseY + 0.30, sp.tail + 0.05);
    g.add(back);
    const ind = roundedBox(0.14, 0.16, 0.07, 0.03, amber);
    ind.position.set(side * sp.width * 0.47, baseY + 0.28, sp.nose - 0.04);
    g.add(ind);
    const beam = new THREE.SpotLight(0xfff1cd, 0, 180, Math.PI / 7, 0.6, 1.1);
    beam.position.set(x, baseY + 0.24, sp.nose - 0.06);
    beam.target.position.set(x, 0.35, sp.nose - 30);
    g.add(beam);
    g.add(beam.target);
    headlights.push(beam);
  }

  const interior = new THREE.Group();
  const dash = roundedBox(sp.width * 0.86, 0.28, 0.48, 0.06, dark);
  dash.position.set(0, sp.seatY - 0.42, sp.cabinFront + 0.06);
  interior.add(dash);
  const dials = roundedBox(0.66, 0.20, 0.05, 0.03, cluster);
  dials.position.set(sp.seatX, sp.seatY - 0.18, sp.cabinFront + 0.12);
  interior.add(dials);
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.30, 0.035, 9, 26), dark);
  wheelRim.position.set(sp.seatX, sp.seatY - 0.22, sp.cabinFront + 0.26);
  wheelRim.rotation.x = 0.36;
  interior.add(wheelRim);
  const driverSeat = roundedBox(0.68, 0.92, 0.66, 0.10, dark);
  driverSeat.position.set(sp.seatX, sp.seatY - 0.62, sp.seatZ);
  interior.add(driverSeat);
  for (let z = -2.2; z <= 4.2; z += 1.25) {
    for (const x of [-0.72, 0.72]) {
      const cushion = roundedBox(0.62, 0.12, 0.62, 0.05, dark);
      cushion.position.set(x, baseY + 0.48, z);
      interior.add(cushion);
      const back = roundedBox(0.62, 0.72, 0.13, 0.06, dark);
      back.position.set(x, baseY + 0.86, z + 0.30);
      interior.add(back);
    }
  }
  const mirror = roundedBox(0.38, 0.12, 0.05, 0.03, chrome);
  mirror.position.set(0, sp.seatY + 0.16, sp.cabinFront + 0.30);
  interior.add(mirror);
  g.add(interior);
  addContactShadow(g, sp.width * 1.5, sp.length * 1.12, 0.48);

  g.userData.spec = sp;
  g.userData.wheels = wheels;
  g.userData.tail = tail;
  g.userData.lamp = lamp;
  g.userData.headlights = headlights;
  g.userData.interior = interior;
  return g;
}

const cars = VEHICLES.map((sp) => sp.kind === 'bike' ? makeBike(sp) : sp.kind === 'bus' ? makeBus(sp) : makeCar(sp));
cars.forEach((v, i) => { v.visible = i === 0; scene.add(v); });
let car = cars[0];

/* A small original procedural walker used only by survival mode. It is kept
   outside the vehicle list so cruise mode never pays for or displays it. */
function makeWalker() {
  const g = new THREE.Group();
  const coat = new THREE.MeshStandardMaterial({ color: 0x3f5d5a, roughness: 0.88 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xd7a884, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a3133, roughness: 0.9 });
  const packMat = new THREE.MeshStandardMaterial({ color: 0xc08a4a, roughness: 0.76 });
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.76, 0.32), coat);
  torso.position.y = 1.16;
  torso.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.20, 12, 9), skin);
  head.position.y = 1.72;
  head.castShadow = true;
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.48, 0.22), packMat);
  pack.position.set(0, 1.20, 0.27);
  const limbs = {};
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.15, 0.78, 0);
    const legMesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.78, 0.20), dark);
    legMesh.position.y = -0.39;
    legMesh.castShadow = true;
    leg.add(legMesh);
    const arm = new THREE.Group();
    arm.position.set(side * 0.38, 1.48, 0);
    const armMesh = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.64, 0.17), coat);
    armMesh.position.y = -0.32;
    arm.add(armMesh);
    g.add(leg, arm);
    limbs[side < 0 ? 'legL' : 'legR'] = leg;
    limbs[side < 0 ? 'armL' : 'armR'] = arm;
  }
  g.add(torso, head, pack);
  g.userData = { ...limbs, bob: 0 };
  g.visible = false;
  scene.add(g);
  return g;
}
const walker = makeWalker();
const walkerState = {
  active: false, x: 0, y: 0, z: 0, yaw: 0, speed: 0, lookPitch: 0,
  carS: 0, carT: 0, carYaw: 0, carY: 0, dragging: false,
};
const walkInput = { fwd: 0, strafe: 0, look: 0, sprint: false };

/* ---------- game state & input ---------- */
const state = {
  s: 0, t: 0, speed: 0, yaw: 0, running: false,
  camMode: 0, vehicle: 0, autoMode: 0, muted: false, offroad: false,
  throttle: 0, steer: 0, shake: 0, collisions: 0, cruise: null, onFoot: false,
};

/* Weapon definitions are shared by the HUD and the firing system added in the
   next stage. Nothing spawns or fires yet — this stage is the foundation. */
const WEAPONS = [
  { name: 'PISTOL', mag: 12, reserve: 72, damage: 24, rpm: 360, reload: 1.4, range: 120, spread: 0.020, auto: false },
  { name: 'SMG', mag: 30, reserve: 180, damage: 16, rpm: 720, reload: 1.9, range: 95, spread: 0.040, auto: true },
  { name: 'RIFLE', mag: 24, reserve: 144, damage: 32, rpm: 480, reload: 2.2, range: 190, spread: 0.012, auto: true },
];
const COMBAT_MISSIONS = [
  { kind: 'PURGE', need: (l) => 3 + Math.floor(l / 2), xp: (l) => 90 + l * 30, ammo: (l) => 25 + l * 4, armour: (l) => 12 + l * 2 },
  { kind: 'HEADSHOT', need: (l) => 3 + Math.floor(l / 3), xp: (l) => 110 + l * 30, ammo: (l) => 35 + l * 5, armour: () => 0 },
  { kind: 'WAVE', need: () => 2, xp: (l) => 150 + l * 40, ammo: (l) => 45 + l * 5, armour: (l) => 20 + l * 3 },
  { kind: 'SCAVENGE', need: (l) => 3 + Math.floor(l / 4), xp: (l) => 100 + l * 25, ammo: (l) => 15 + l * 3, armour: (l) => 12 + l * 2 },
  { kind: 'PATROL', need: (l) => 600 + l * 180, xp: (l) => 120 + l * 30, ammo: (l) => 25 + l * 4, armour: (l) => 10 + l * 2 },
];
const combat = {
  enabled: COMBAT_ENABLED,
  sandbox: COMBAT_ENABLED,
  health: 100, maxHealth: 100,
  armour: 0, maxArmour: 100,
  weapon: 0,
  ammo: WEAPONS.map((w) => w.mag),
  reserve: WEAPONS.map((w) => w.reserve),
  reloading: false, reloadTimer: 0, fireCooldown: 0,
  autoFire: false, firing: false, aiming: false, kills: 0,
  target: null, damageDir: '', damageTimer: 0,
  dummies: [], enemies: [], loot: [],
  wave: 0, waveTimer: 7, waveActive: false, waveQuota: 0, waveKills: 0,
  deaths: 0, bestWave: 0, dead: false, deathTimer: 0, respawnGrace: 0,
  levelBannerTimer: 0, mission: null, missionStep: 0, missionCooldown: 0,
};
if (combat.enabled) document.body.classList.add('combat-on');

/* Survival mode turns the combat systems on at runtime, but keeps the wider
   ?combat=1 sandbox (world size, waves, full combat mission panel) separate. */
function setCombatEnabled(on) {
  if (combat.enabled === on) return;
  if (!on) {
    for (const e of [...combat.enemies]) removeEnemy(e);
    clearCombatLoot();
    resetDummies();
    resetEnemies();
    clearCombatFx();
    combat.dead = false;
    combat.firing = false;
    combat.aiming = false;
    combat.autoFire = false;
    combat.target = null;
    combat.waveActive = false;
    combat.wave = 0;
  }
  combat.enabled = on;
  document.body.classList.toggle('combat-on', on);
  if (on) {
    resetCombat();
    combat.waveTimer = combat.sandbox ? 7 : 22;
  }
  syncCombatUI();
}

const keys = Object.create(null);
const pad = { steer: 0, throttle: 0, brake: 0, prev: {} };
const hud = document.getElementById('hud');
const overlay = document.getElementById('overlay');
const speedEl = document.getElementById('speed-num');
const distEl = document.getElementById('trip-dist');
const gearEl = document.getElementById('gear-val');
const speedControl = document.getElementById('speed-control');
const speedTargetEl = document.getElementById('speed-target');
const $ = (id) => document.getElementById(id);

/* ---------- survival, missions and road map ---------- */
const MISSION_KINDS = [
  'REACH', 'RACE', 'COLLECT', 'FUEL RUN', 'CHASE', 'ENDURANCE', 'CLEAN DRIVE', 'LONG HAUL',
];
const PICKUP_INFO = {
  fuel: { color: 0xd05a3a, label: 'FUEL CAN' },
  repair: { color: 0x4f9b78, label: 'REPAIR KIT' },
  supply: { color: 0xd2a13f, label: 'SUPPLY CRATE' },
};
const survival = {
  active: false, level: 1, xp: 0, maxFuel: 100, fuel: 100, condition: 100,
  mapVisible: true, missionStep: 0, mission: null, distance: 0,
  pickupChunks: new Map(), stranded: false, mapClock: 0,
};
const mapCanvas = $('minimap');
const mapCtx = mapCanvas.getContext('2d');
const toastEl = $('toast');
const pickupMats = {
  fuel: new THREE.MeshStandardMaterial({ color: 0xc94c32, roughness: 0.42, metalness: 0.22 }),
  repair: new THREE.MeshStandardMaterial({ color: 0x4b9874, roughness: 0.46, metalness: 0.18 }),
  supply: new THREE.MeshStandardMaterial({ color: 0xc99a43, roughness: 0.68 }),
  metal: new THREE.MeshStandardMaterial({ color: 0x9aa3a1, roughness: 0.32, metalness: 0.72 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x232c2e, roughness: 0.7 }),
};
const glowMats = Object.fromEntries(Object.entries(PICKUP_INFO).map(([key, info]) => [
  key, new THREE.MeshBasicMaterial({ color: info.color, transparent: true, opacity: 0.62 }),
]));
const racing = { gates: [], rival: null, rivalSpeed: 0, gap: 0 };

let toastTimer = 0;
function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  toastTimer = 2.4;
}

/* ---------- local profile, daily goals and achievements ----------
   Everything is stored in this browser only; the static site needs no server. */
const PROFILE_KEY = 'quietroads.profile.v1';
const DAY_MS = 86400000;
const DAILY_GOALS = [
  { id: 'distance', kind: 'LONG DRIVE', metric: 'distance', target: 5000, xp: 120, text: 'Drive 5 km.' },
  { id: 'offroad', kind: 'OFF ROAD', metric: 'offroad', target: 1000, xp: 100, text: 'Roam 1 km off-road.' },
  { id: 'missions', kind: 'COURIER', metric: 'missions', target: 2, xp: 150, text: 'Complete 2 missions.' },
  { id: 'races', kind: 'RACE DAY', metric: 'races', target: 1, xp: 140, text: 'Win a checkpoint race.' },
  { id: 'kills', kind: 'PURGE', metric: 'kills', target: 12, xp: 220, text: 'Down 12 targets in combat mode.' },
  { id: 'waves', kind: 'HOLD THE LINE', metric: 'waves', target: 2, xp: 240, text: 'Clear 2 raider waves in combat mode.' },
];
const ACHIEVEMENTS = [
  { id: 'first-drive', label: 'FIRST MILE', detail: 'Drive 1 km', xp: 60, test: p => p.totalDistance >= 1000 },
  { id: 'long-haul', label: 'LONG HAULER', detail: 'Drive 25 km', xp: 180, test: p => p.totalDistance >= 25000 },
  { id: 'missions-5', label: 'ROAD RUNNER', detail: 'Clear 5 missions', xp: 120, test: p => p.totalMissions >= 5 },
  { id: 'race-1', label: 'CHECKPOINT', detail: 'Win a race', xp: 140, test: p => p.totalRaces >= 1 },
  { id: 'kills-25', label: 'CLEAN SHOT', detail: 'Down 25 targets', xp: 160, test: p => p.totalKills >= 25 },
  { id: 'waves-5', label: 'WAVE SURVIVOR', detail: 'Clear 5 waves', xp: 250, test: p => p.totalWaves >= 5 },
  { id: 'level-5', label: 'VETERAN', detail: 'Reach level 5', xp: 200, test: p => p.bestLevel >= 5 },
  { id: 'streak-3', label: 'REGULAR', detail: '3-day streak', xp: 200, test: p => p.streak >= 3 },
];
function freshProfile() {
  return {
    version: 1, totalDistance: 0, totalDriveTime: 0, bestSpeed: 0,
    totalXp: 0, bestLevel: 1, totalMissions: 0, totalRaces: 0,
    totalKills: 0, totalWaves: 0, totalDeaths: 0,
    streak: 0, lastPlayedKey: '', dayKey: '', achievements: {},
    daily: { distance: 0, offroad: 0, missions: 0, races: 0, kills: 0, waves: 0, claimed: false },
  };
}
function loadProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return freshProfile();
    const saved = JSON.parse(raw);
    const base = freshProfile();
    const merged = {
      ...base, ...saved,
      achievements: { ...base.achievements, ...(saved.achievements || {}) },
      daily: { ...base.daily, ...(saved.daily || {}) },
    };
    return merged.version === 1 ? merged : base;
  } catch (_) { return freshProfile(); }
}
const profile = loadProfile();
let profileDirty = false;
let profileSaveClock = 0;
let profileUiClock = 0;
let sessionCounted = false;
function dayKey() { return new Date().toISOString().slice(0, 10); }
function currentDailyGoal() {
  const key = dayKey();
  let hash = 7;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return DAILY_GOALS[hash % DAILY_GOALS.length];
}
function ensureDaily() {
  const key = dayKey();
  if (profile.dayKey === key) return;
  profile.dayKey = key;
  profile.daily = freshProfile().daily;
  markProfile();
}
function markProfile() { profileDirty = true; }
function flushProfile() {
  if (!profileDirty) return;
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); } catch (_) { /* private browsing */ }
  profileDirty = false;
}
function recordSession() {
  ensureDaily();
  if (sessionCounted) return;
  sessionCounted = true;
  const key = dayKey();
  if (profile.lastPlayedKey !== key) {
    const gap = profile.lastPlayedKey
      ? Math.round((Date.parse(key) - Date.parse(profile.lastPlayedKey)) / DAY_MS) : 0;
    profile.streak = gap === 1 ? profile.streak + 1 : 1;
    profile.lastPlayedKey = key;
    markProfile();
    if (profile.streak > 1) toast(`WELCOME BACK · ${profile.streak}-DAY STREAK`);
    else toast('DAILY RUN READY');
    checkAchievements();
  }
  syncProfileUI();
  updateDailyUI();
}
function recordProfileXp(amount) {
  profile.totalXp += amount;
  checkAchievements();
  markProfile();
}
function checkAchievements() {
  let unlocked = false;
  for (const a of ACHIEVEMENTS) {
    if (!profile.achievements[a.id] && a.test(profile)) {
      profile.achievements[a.id] = Date.now();
      profile.totalXp += a.xp;
      unlocked = true;
      toast(`ACHIEVEMENT · ${a.label} · +${a.xp} XP`);
    }
  }
  if (unlocked) { markProfile(); syncProfileUI(); }
}
function dailyProgress(goal) { return clamp(profile.daily[goal.metric] || 0, 0, goal.target); }
function updateDailyUI() {
  const goal = currentDailyGoal();
  const value = dailyProgress(goal);
  const kind = $('daily-kind');
  if (!kind) return;
  kind.textContent = goal.kind;
  $('daily-text').textContent = goal.text;
  $('daily-progress').textContent = `${Math.floor(value)} / ${goal.target}`;
  $('daily-bar').style.width = `${value / goal.target * 100}%`;
  $('daily-reward').textContent = profile.daily.claimed ? 'CLAIMED' : `+${goal.xp} XP`;
  $('daily-streak').textContent = `DAY ${Math.max(1, profile.streak)}`;
}
function syncProfileUI() {
  const set = (id, value) => { const el = $(id); if (el) el.textContent = value; };
  set('profile-distance', `${(profile.totalDistance / 1000).toFixed(2)} km`);
  set('profile-time', `${Math.floor(profile.totalDriveTime / 60)} min`);
  set('profile-speed', `${Math.round(profile.bestSpeed)} km/h`);
  set('profile-xp', String(profile.totalXp));
  set('profile-level', String(profile.bestLevel));
  set('profile-missions', String(profile.totalMissions));
  set('profile-races', String(profile.totalRaces));
  set('profile-kills', String(profile.totalKills));
  set('profile-waves', String(profile.totalWaves));
  set('profile-deaths', String(profile.totalDeaths));
  set('profile-streak', String(profile.streak));
  const goal = currentDailyGoal();
  set('profile-daily', `${goal.kind} · ${Math.floor(dailyProgress(goal))}/${goal.target}${profile.daily.claimed ? ' · DONE' : ''}`);
  const list = $('profile-achievements');
  if (list) {
    list.replaceChildren(...ACHIEVEMENTS.map((a) => {
      const el = document.createElement('div');
      el.className = `achievement${profile.achievements[a.id] ? ' unlocked' : ''}`;
      el.innerHTML = `<b>${a.label}</b><span>${a.detail} · ${a.xp} XP</span>`;
      return el;
    }));
  }
}
function claimDaily() {
  ensureDaily();
  const goal = currentDailyGoal();
  if (profile.daily.claimed || profile.daily[goal.metric] < goal.target) return false;
  profile.daily.claimed = true;
  recordProfileXp(goal.xp);
  if (survival.active || combat.enabled) applySurvivalXp(goal.xp);
  toast(`DAILY COMPLETE · +${goal.xp} XP`);
  syncProfileUI();
  updateDailyUI();
  markProfile();
  return true;
}
function trackDriving(dt) {
  if (!state.running || (combat.enabled && combat.dead)) return;
  const moved = Math.abs(state.speed) * dt;
  if (moved <= 0) return;
  ensureDaily();
  profile.totalDistance += moved;
  profile.totalDriveTime += dt;
  profile.daily.distance += moved;
  if (state.offroad) profile.daily.offroad += moved;
  profile.bestSpeed = Math.max(profile.bestSpeed, Math.abs(state.speed) * 3.6);
  markProfile();
  claimDaily();
}
function trackKill() {
  ensureDaily();
  profile.totalKills++;
  profile.daily.kills++;
  if (survival.active && openworld.data) {
    openworld.data.stats.kills++;
    advanceQuest('kills', 1);
  }
  markProfile();
  claimDaily();
  syncProfileUI();
}
function trackMission(kind) {
  ensureDaily();
  profile.totalMissions++;
  profile.daily.missions++;
  if (kind === 'RACE') { profile.totalRaces++; profile.daily.races++; }
  markProfile();
  claimDaily();
  syncProfileUI();
}
function trackWave() {
  ensureDaily();
  profile.totalWaves++;
  profile.daily.waves++;
  markProfile();
  claimDaily();
  syncProfileUI();
}
function trackDeath() {
  profile.totalDeaths++;
  markProfile();
  syncProfileUI();
}
function updateProfileClocks(dt) {
  profileSaveClock += dt;
  profileUiClock += dt;
  if (profileSaveClock > 5) { flushProfile(); profileSaveClock = 0; }
  if (profileUiClock > 0.5) { syncProfileUI(); updateDailyUI(); profileUiClock = 0; }
}

/* ---------- open-world survival ----------
   Needs, landmarks, camps and gear are saved in this browser per world seed.
   Nothing here runs in normal driving mode; P switches the whole layer on. */
const OPENWORLD_KEY = 'quietroads.openworld.v1';
const POI_TYPES = {
  cache: { color: '#d2a13f', label: 'SUPPLY CACHE', icon: '◆' },
  garage: { color: '#d05a3a', label: 'GARAGE', icon: 'G' },
  camp: { color: '#5f9c7d', label: 'SURVIVOR CAMP', icon: 'T' },
  wreck: { color: '#8a918e', label: 'CRASH SITE', icon: 'X' },
  bunker: { color: '#a45b8c', label: 'BUNKER', icon: 'B' },
  tower: { color: '#4f7f9a', label: 'LOOKOUT', icon: '▲' },
  shop: { color: '#d98b42', label: 'SHOP', icon: 'S' },
  water: { color: '#4f8fa8', label: 'WATER TANK', icon: 'W' },
  clinic: { color: '#c76b73', label: 'CLINIC', icon: '+' },
  farm: { color: '#86a45a', label: 'FARMHOUSE', icon: 'F' },
  checkpoint: { color: '#b0a05a', label: 'CHECKPOINT', icon: 'C' },
  quarry: { color: '#7f8a8c', label: 'QUARRY', icon: 'Q' },
};
const POI_BAG = [
  'cache', 'cache', 'cache', 'garage', 'garage', 'camp', 'wreck', 'wreck',
  'bunker', 'tower', 'shop', 'shop', 'water', 'water',
  'clinic', 'farm', 'checkpoint', 'quarry',
];
const CAMP_UPGRADES = [
  { key: 'water', label: 'WATER COLLECTOR', cost: 6 },
  { key: 'garden', label: 'GARDEN', cost: 10 },
  { key: 'workshop', label: 'WORKSHOP', cost: 14 },
];
const SURVIVAL_QUESTS = [
  { kind: 'SCAVENGE', text: 'Search 3 landmarks', need: 3, metric: 'pois', xp: 90 },
  { kind: 'SUPPLIES', text: 'Collect 10 scrap', need: 10, metric: 'scrap', xp: 110 },
  { kind: 'CRAFT', text: 'Craft 3 items', need: 3, metric: 'crafted', xp: 120 },
  { kind: 'BASE', text: 'Build and rest at a camp', need: 1, metric: 'rests', xp: 150 },
  { kind: 'DEFEND', text: 'Down 3 raiders', need: 3, metric: 'kills', xp: 180 },
  { kind: 'EXPLORE', text: 'Search a bunker or lookout', need: 1, metric: 'deep', xp: 200 },
  { kind: 'UPGRADE', text: 'Install 2 gear upgrades', need: 2, metric: 'upgrades', xp: 220 },
];
const RECIPES = {
  fuelCan: { scrap: 3, label: 'FUEL CAN' },
  repairKit: { scrap: 4, label: 'REPAIR KIT' },
  bandage: { scrap: 2, label: 'BANDAGE' },
};
const GEAR_UPGRADES = {
  tank: { scrap: 8, label: 'FUEL TANK' },
  tyres: { scrap: 7, label: 'ALL-TERRAIN TYRES' },
  armour: { scrap: 9, label: 'ARMOUR PLATING' },
  weapon: { scrap: 11, label: 'WEAPON UPGRADE' },
};
const poiBaseMat = new THREE.MeshStandardMaterial({ color: 0x4a4f4d, roughness: 0.92 });
const poiLightMat = new THREE.MeshStandardMaterial({ color: 0xc8c9bd, roughness: 0.86 });
const poiAccentMats = Object.fromEntries(Object.entries(POI_TYPES).map(([key, info]) => [
  key, new THREE.MeshStandardMaterial({
    color: new THREE.Color(info.color), roughness: 0.55, metalness: 0.18,
    emissive: new THREE.Color(info.color), emissiveIntensity: 0.10,
  }),
]));
const poiGlowMats = Object.fromEntries(Object.entries(POI_TYPES).map(([key, info]) => [
  key, new THREE.MeshBasicMaterial({
    color: new THREE.Color(info.color), transparent: true, opacity: 0.55,
  }),
]));
const openworld = {
  data: null, dirty: false, saveClock: 0, uiClock: 0, posClock: 0,
  poiChunks: new Map(), campMesh: null, near: null, packOpen: false,
  guideHidden: false, recovered: false, saveError: false, lastSavedAt: 0,
};

function worldKey() { return `${worldSeed}-W${worldIndex}-R${roadStyleIndex}`; }
function freshWorld(key) {
  return {
    version: 1, key, clock: 6 * 60, day: 1, fuel: 100, condition: 100,
    needs: { hunger: 100, thirst: 100, warmth: 100, health: 100 },
    inventory: {
      food: 4, water: 4, scrap: 6, fuelCan: 1, repairKit: 1, bandage: 1, core: 0,
    },
    gear: { tank: 0, armour: 0, tyres: 0, weapon: 0, tier: 1 },
    stats: {
      pois: 0, camps: 0, raids: 0, nights: 0, crafted: 0, rests: 0,
      kills: 0, deep: 0, upgrades: 0, scrapFound: 0, walked: 0, objectives: 0,
    },
    quest: { kind: 'SCAVENGE', progress: 0, target: 3, xp: 90, scrap: 6, step: 0, done: false, core: 0 },
    campBuild: { water: 0, garden: 0, workshop: 0 },
    flags: { tutorial: 0, firstRaid: false },
    poi: {}, camp: null,
    pos: {
      s: 0, t: 0, onFoot: false, carS: 0, carT: 0, carYaw: 0,
      x: 0, y: 0, z: 0, yaw: 0,
    },
  };
}
function safeNumber(value, fallback, min, max) {
  return Number.isFinite(value) ? clamp(value, min, max) : fallback;
}
function safeObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}
function sanitizeWorld(raw, key) {
  const base = freshWorld(key);
  if (!raw || raw.version !== 1) {
    if (raw) openworld.recovered = true;
    return base;
  }
  const needs = safeObject(raw.needs), inv = safeObject(raw.inventory);
  const gear = safeObject(raw.gear), stats = safeObject(raw.stats);
  const pos = safeObject(raw.pos), quest = safeObject(raw.quest);
  const build = safeObject(raw.campBuild), flags = safeObject(raw.flags);
  for (const k of Object.keys(base.needs)) base.needs[k] = safeNumber(needs[k], 100, 0, 100);
  for (const k of Object.keys(base.inventory)) base.inventory[k] = safeNumber(inv[k], base.inventory[k], 0, 9999);
  for (const k of ['tank', 'armour', 'tyres', 'weapon']) {
    base.gear[k] = Math.floor(safeNumber(gear[k], 0, 0, 3));
  }
  base.gear.tier = Math.floor(safeNumber(gear.tier, 1, 1, 4));
  for (const k of Object.keys(base.stats)) base.stats[k] = safeNumber(stats[k], 0, 0, 1000000);
  base.clock = safeNumber(raw.clock, 360, 0, 1439);
  base.day = Math.floor(safeNumber(raw.day, 1, 1, 9999));
  base.fuel = safeNumber(raw.fuel, 100, 0, 260);
  base.condition = safeNumber(raw.condition, 100, 0, 100);
  const poi = safeObject(raw.poi);
  for (const [id, entry] of Object.entries(poi)) {
    if (entry && Number.isFinite(entry.respawnS)) {
      base.poi[id] = { respawnS: entry.respawnS, visits: Math.floor(safeNumber(entry.visits, 0, 0, 999)) };
    } else openworld.recovered = true;
  }
  const camp = safeObject(raw.camp);
  if (Number.isFinite(camp.s) && Number.isFinite(camp.d)) {
    base.camp = {
      s: camp.s, side: camp.side < 0 ? -1 : 1, d: safeNumber(camp.d, 40, 0, CFG.roamHalfWidth),
    };
  } else if (raw.camp) openworld.recovered = true;
  for (const k of Object.keys(base.campBuild)) {
    base.campBuild[k] = Math.floor(safeNumber(build[k], 0, 0, 3));
  }
  base.flags.tutorial = Math.floor(safeNumber(flags.tutorial, 0, 0, 8));
  base.flags.firstRaid = !!flags.firstRaid;
  base.quest.kind = typeof quest.kind === 'string' ? quest.kind.slice(0, 12) : base.quest.kind;
  base.quest.progress = safeNumber(quest.progress, 0, 0, 100);
  base.quest.target = safeNumber(quest.target, 3, 1, 100);
  base.quest.xp = safeNumber(quest.xp, 90, 0, 9999);
  base.quest.scrap = safeNumber(quest.scrap, 6, 0, 999);
  base.quest.step = Math.floor(safeNumber(quest.step, 0, 0, 9999));
  base.quest.done = !!quest.done;
  base.quest.core = Math.floor(safeNumber(quest.core, 0, 0, 9));
  for (const k of Object.keys(base.pos)) {
    if (k === 'onFoot') base.pos[k] = !!pos[k];
    else base.pos[k] = safeNumber(pos[k], base.pos[k], -1e7, 1e7);
  }
  if (!Number.isFinite(pos.carS) && Number.isFinite(pos.s)) base.pos.carS = pos.s;
  if (!Number.isFinite(pos.carT) && Number.isFinite(pos.t)) base.pos.carT = pos.t;
  base.pos.s = Math.max(0, base.pos.s);
  base.pos.t = clamp(base.pos.t, -CFG.roamHalfWidth, CFG.roamHalfWidth);
  base.pos.carS = Math.max(0, base.pos.carS);
  base.pos.carT = clamp(base.pos.carT, -CFG.roamHalfWidth, CFG.roamHalfWidth);
  return base;
}
function loadWorldForSeed() {
  const key = worldKey();
  let all = {};
  try { all = safeObject(JSON.parse(localStorage.getItem(OPENWORLD_KEY) || '{}')); } catch (_) { /* private mode */ }
  openworld.recovered = false;
  const base = sanitizeWorld(all[key], key);
  openworld.data = base;
  openworld.near = null;
  if (openworld.recovered) openworld.dirty = true;
  if (survival.active) {
    survival.maxFuel = maxFuel();
    survival.fuel = clamp(base.fuel, 0, survival.maxFuel);
    survival.condition = clamp(base.condition, 0, 100);
    combat.health = clamp(base.needs.health, 1, combat.maxHealth);
    syncOpenWorldUI();
  }
  syncCampMesh();
  return base;
}
function markWorld() {
  openworld.dirty = true;
  openworld.saveClock = 0;
  syncSaveIndicator();
}
function saveWorld() { openworld.saveClock = 0; flushWorld(); }
function flushWorld() {
  if (!openworld.dirty || !openworld.data) return;
  let all = {};
  try { all = safeObject(JSON.parse(localStorage.getItem(OPENWORLD_KEY) || '{}')); } catch (_) { /* private mode */ }
  all[openworld.data.key] = openworld.data;
  try {
    localStorage.setItem(OPENWORLD_KEY, JSON.stringify(all));
    openworld.dirty = false;
    openworld.saveError = false;
    openworld.lastSavedAt = performance.now();
  } catch (_) {
    openworld.saveError = true;
  }
  syncSaveIndicator();
}
function syncSaveIndicator() {
  const el = $('save-status');
  if (!el) return;
  el.classList.toggle('error', openworld.saveError);
  el.textContent = openworld.saveError ? 'SAVE FAILED · RETRY'
    : openworld.dirty ? 'SAVING…'
      : openworld.recovered ? 'SAVE REPAIRED'
        : openworld.lastSavedAt ? 'SAVED' : 'SAVE READY';
}
function maxFuel() { return 100 + (survival.level - 1) * 8 + (openworld.data?.gear.tank || 0) * 25; }
function clockText(minutes) {
  const m = Math.floor(minutes) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
function isNight() {
  const m = (openworld.data?.clock || 0) % 1440;
  return m >= 1200 || m < 360;
}
function actorPosition() { return walkerState.active ? walker.position : car.position; }
function playerPosition() { return actorPosition(); }
function actorHeading() {
  return walkerState.active ? walkerState.yaw : headingAt(state.s) + state.yaw;
}
function nearCamp() {
  const camp = openworld.data?.camp;
  if (!camp) return false;
  const p = sidePoint(camp.s, camp.side, camp.d);
  const actor = actorPosition();
  return Math.hypot(actor.x - p.x, actor.z - p.z) < 26;
}
function syncCampMesh() {
  if (openworld.campMesh) {
    scene.remove(openworld.campMesh);
    openworld.campMesh.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    openworld.campMesh = null;
  }
  const camp = openworld.data?.camp;
  if (!camp) return;
  const p = sidePoint(camp.s, camp.side, camp.d);
  const group = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 0.3, 12), poiBaseMat);
  base.position.y = 0.15;
  const tent = new THREE.Mesh(new THREE.ConeGeometry(3.4, 4.6, 4), poiAccentMats.camp);
  tent.position.y = 2.4;
  tent.rotation.y = Math.PI / 4;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 6, 6), poiBaseMat);
  pole.position.set(4.2, 3, 0);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), poiGlowMats.camp);
  flag.position.set(5.4, 5.2, 0);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(8.2, 0.16, 5, 28), poiGlowMats.camp);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.25;
  group.add(base, tent, pole, flag, ring);
  const build = openworld.data?.campBuild || {};
  if (build.water) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 2.4, 10), poiAccentMats.water);
    tank.position.set(-5, 1.4, 0);
    group.add(tank);
  }
  if (build.garden) {
    for (let i = -1; i <= 1; i++) {
      const planter = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.4, 3.2), poiAccentMats.farm);
      planter.position.set(-5 + i * 1.7, 0.3, 4);
      group.add(planter);
    }
  }
  if (build.workshop) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.4, 1.4), poiAccentMats.garage);
    bench.position.set(5.4, 1.0, 2.4);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), poiGlowMats.garage);
    lamp.position.set(5.4, 2.6, 2.4);
    group.add(bench, lamp);
  }
  group.position.set(p.x, groundY(p.x, p.z, p.y, camp.d), p.z);
  scene.add(group);
  openworld.campMesh = group;
}
function updateWorldClocks(dt) {
  openworld.saveClock += dt;
  openworld.uiClock += dt;
  if (openworld.saveClock > 2.5) { flushWorld(); openworld.saveClock = 0; }
  if (openworld.uiClock > 0.25) {
    syncOpenWorldUI();
    syncSaveIndicator();
    openworld.uiClock = 0;
  }
}
function updateOpenWorld(dt) {
  if (!survival.active || !openworld.data) return;
  const d = openworld.data;
  if (d.flags.tutorial === 0 && (Math.abs(state.s) > 16 || d.stats.walked > 4)) {
    advanceTutorial('start');
  }
  const night = isNight();
  const safe = nearCamp();
  const clockBefore = d.clock;
  const clockNext = d.clock + dt * 4;
  d.clock = clockNext % 1440;
  if (clockNext >= 1440) {
    d.day++;
    markWorld();
    advanceQuest('dawn', 1);
    toast(`DAY ${d.day} · DAWN`);
  } else if (Math.floor(clockBefore / 60) !== Math.floor(d.clock / 60)) {
    if (isNight()) { d.stats.nights++; toast('NIGHTFALL · CAMP FIRE WARMTH'); }
    else toast('DAWN · THE ROAD OPENS UP');
  }
  d.needs.hunger = clamp(d.needs.hunger - dt * 0.08, 0, 100);
  d.needs.thirst = clamp(d.needs.thirst - dt * 0.12, 0, 100);
  d.needs.warmth = clamp(
    d.needs.warmth + dt * (night ? (safe ? 0.8 : -0.18) : 0.25), 0, 100
  );
  if (safe && d.campBuild.water) d.needs.thirst = clamp(d.needs.thirst + dt * 0.16, 0, 100);
  if (safe && d.campBuild.garden) d.needs.hunger = clamp(d.needs.hunger + dt * 0.12, 0, 100);
  let health = combat.health;
  if (d.needs.hunger <= 0 || d.needs.thirst <= 0) health -= dt * 0.5;
  if (d.needs.warmth <= 0) health -= dt * 0.4;
  if (safe && d.needs.hunger > 20 && d.needs.thirst > 20) health += dt * 0.8;
  health = clamp(health, 0, 100);
  d.needs.health = health;
  combat.health = health;
  if (health <= 0 && !combat.dead) onCombatDeath();

  for (const chunk of openworld.poiChunks.values()) {
    for (const poi of chunk) {
      if (!poi.looted || state.s < poi.respawnS) continue;
      delete d.poi[poi.id];
      poi.looted = false;
      poi.respawnS = 0;
      refreshPoi(poi);
      markWorld();
    }
  }

  const actor = actorPosition();
  let best = null, bestDist = Infinity;
  for (const chunk of openworld.poiChunks.values()) {
    for (const poi of chunk) {
      if (poi.looted) continue;
      const dist = Math.hypot(actor.x - poi.mesh.position.x, actor.z - poi.mesh.position.z);
      const range = walkerState.active ? poi.radius + 8 : 24;
      if (dist < range && dist < bestDist) { best = poi; bestDist = dist; }
    }
  }
  openworld.near = best ? { kind: 'poi', poi: best } : safe ? { kind: 'camp' } : null;
  if (openworld.near?.kind === 'poi' &&
      Math.hypot(actor.x - car.position.x, actor.z - car.position.z) < 5 && !walkerState.active) {
    openworld.near.carAlsoClose = true;
  }

  openworld.posClock += dt;
  if (openworld.posClock > 1.5) {
    openworld.posClock = 0;
    savePlayerPosition();
    d.fuel = survival.fuel;
    d.condition = survival.condition;
    markWorld();
  }
}
function savePlayerPosition() {
  const d = openworld.data;
  if (!d) return;
  d.pos = {
    s: state.s, t: state.t, onFoot: walkerState.active,
    carS: walkerState.carS || state.s, carT: walkerState.carT || state.t,
    carYaw: walkerState.carYaw || state.yaw,
    x: walkerState.x, y: walkerState.y, z: walkerState.z, yaw: walkerState.yaw,
  };
}
function refreshPoi(poi) {
  poi.halo.visible = !poi.looted;
  if (poi.cue) poi.cue.visible = !poi.looted;
  poi.mesh.scale.setScalar(poi.looted ? 0.86 : 1);
}
function clearPoiChunk(index) {
  const chunk = openworld.poiChunks.get(index);
  if (!chunk) return;
  for (const poi of chunk) {
    if (openworld.near?.poi === poi) openworld.near = null;
  }
  openworld.poiChunks.delete(index);
}
function buildPoiChunk(group, index) {
  if (openworld.poiChunks.has(index)) return;
  const rand = mulberry((index * 15485863 + 48271 + hashSeed(worldSeed)) >>> 0);
  const start = index * CFG.chunkLength;
  const items = [];
  const count = 2 + Math.floor(rand() * 3);
  for (let i = 0; i < count; i++) {
    const type = POI_BAG[Math.floor(rand() * POI_BAG.length)];
    const s = start + 24 + i * ((CFG.chunkLength - 52) / count) + rand() * 16;
    const side = rand() < 0.5 ? -1 : 1;
    const d = i === 0 ? 8 + rand() * 12
      : 16 + rand() * rand() * Math.min(112, CFG.roamHalfWidth - 42);
    const id = `${index}-${type}-${i}`;
    const tier = Math.min(4, 1 + Math.floor(rand() * 3) +
      (type === 'bunker' || type === 'tower' || type === 'checkpoint' ? 1 : 0));
    const p = sidePoint(s, side, d);
    const y = groundY(p.x, p.z, p.y, d);
    const node = new THREE.Group();
    const platform = new THREE.Mesh(new THREE.CylinderGeometry(7.4, 7.4, 0.35, 10), poiBaseMat);
    platform.position.y = 0.18;
    node.add(platform);
    const accent = poiAccentMats[type];
    const box = (w, h, depth, x, height, z, mat = accent, ry = 0) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), mat);
      mesh.position.set(x, height, z);
      mesh.rotation.y = ry;
      mesh.castShadow = true;
      node.add(mesh);
      return mesh;
    };
    const cyl = (r, h, x, height, z, mat = accent, seg = 10) => {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat);
      mesh.position.set(x, height, z);
      mesh.castShadow = true;
      node.add(mesh);
      return mesh;
    };
    if (type === 'cache') {
      box(3.4, 2.0, 2.6, 0, 1.2, 0);
      box(1.8, 1.2, 1.6, 2.4, 0.8, 2.0, poiBaseMat, 0.5);
      box(1.4, 1.0, 1.4, -2.5, 0.7, -1.8, poiBaseMat, -0.3);
    } else if (type === 'wreck') {
      box(5.4, 1.4, 2.8, 0, 0.9, 0, poiBaseMat, 0.4);
      box(2.6, 0.9, 2.4, 2.8, 0.8, 1.6, accent, -0.5);
      cyl(0.45, 0.3, -2.6, 0.45, 1.7, poiBaseMat);
    } else if (type === 'garage') {
      box(7, 0.4, 5, 0, 3.2, 0);
      box(1, 2.2, 1, -2, 1.4, 0);
      box(3.6, 1.4, 1.8, 1.6, 0.9, 1.8, poiBaseMat);
      for (const x of [-3, 3]) box(0.35, 3.2, 0.35, x, 1.7, 0, poiBaseMat);
    } else if (type === 'camp') {
      const tent = new THREE.Mesh(new THREE.ConeGeometry(2.8, 3.8, 4), accent);
      tent.position.y = 2;
      tent.rotation.y = Math.PI / 4;
      tent.castShadow = true;
      node.add(tent);
      cyl(2.0, 0.25, 3.6, 0.2, 2.6, poiBaseMat, 12);
      box(1.6, 1.2, 1.2, -3.2, 0.7, 2.2, poiBaseMat, 0.4);
    } else if (type === 'bunker') {
      box(6, 3, 5, 0, 1.5, 0);
      cyl(1.2, 0.4, 0, 3.2, 0, poiBaseMat);
      box(0.25, 5, 0.25, 2.4, 5.2, 1.8, poiBaseMat);
      box(1.4, 0.5, 1.4, 2.4, 7.6, 1.8, accent);
    } else if (type === 'tower') {
      cyl(0.22, 8, 0, 4, 0, poiBaseMat, 6);
      box(4, 0.4, 4, 0, 7, 0);
      box(2.8, 0.3, 0.3, 0, 8.6, 0, poiBaseMat);
      box(0.18, 6.4, 0.18, 1.8, 3.4, 0, poiBaseMat);
    } else if (type === 'shop') {
      box(6, 3.4, 4.6, 0, 1.7, 0, poiLightMat);
      box(6.6, 0.35, 2.2, 0, 2.9, -2.6);
      box(2.6, 1.4, 0.3, 0, 1.5, -2.4, accent);
      box(1.2, 1.0, 1.0, 2.0, 0.7, 3.4, poiBaseMat);
    } else if (type === 'water') {
      cyl(2.2, 4.2, 0, 2.3, 0, accent, 12);
      cyl(0.3, 3.4, -3.0, 1.8, 0, poiBaseMat);
      box(4.2, 0.3, 0.3, -1.5, 3.2, 0, poiBaseMat);
      box(1.2, 0.8, 1.2, 3.2, 0.5, 1.4, poiBaseMat);
    } else if (type === 'clinic') {
      box(6.4, 3.2, 4.4, 0, 1.6, 0, poiLightMat);
      box(1.8, 0.5, 0.25, 0, 2.2, -2.3, accent);
      box(0.5, 1.8, 0.25, 0, 2.2, -2.3, accent);
      box(1.0, 1.6, 1.0, 3.4, 0.9, 0.8, accent);
    } else if (type === 'farm') {
      box(7, 4, 5, 0, 2, 0, accent);
      box(7.8, 0.4, 5.8, 0, 4.1, 0, poiBaseMat);
      cyl(1.5, 6, 4.8, 3, 1.4, poiLightMat, 12);
      box(1.6, 1.2, 1.4, -3.6, 0.7, 2.6, poiBaseMat);
    } else if (type === 'checkpoint') {
      box(0.5, 3.6, 0.5, -3.4, 1.8, 0, poiBaseMat);
      box(8, 0.35, 0.35, 0, 3.2, 0, accent);
      box(2.4, 2.0, 2.2, 4.4, 1.0, 1.6, poiLightMat);
      box(1.2, 0.6, 0.3, -2.0, 1.4, -1.6, accent);
    } else {
      for (let r = 0; r < 4; r++) {
        const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(1.2 + rand() * 1.4, 0), r % 2 ? accent : poiBaseMat);
        rock.position.set((rand() - 0.5) * 9, 0.9 + rand(), (rand() - 0.5) * 8);
        rock.castShadow = true;
        node.add(rock);
      }
      box(4.2, 1.6, 2.4, 2.4, 1.4, 2.0, poiBaseMat, 0.3);
      box(0.4, 5, 0.4, -3.4, 2.5, -2.2, accent);
    }
    const n = normalAt(s);
    const cue = new THREE.Group();
    cue.position.set(-n.x * side * 7.6, 0, -n.z * side * 7.6);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.14, 7, 6), poiBaseMat);
    pole.position.y = 3.5;
    const sign = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.2, 0.16), accent);
    sign.position.y = 6.6;
    sign.rotation.y = Math.atan2(n.x * side, n.z * side);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), poiGlowMats[type]);
    lamp.position.y = 7.4;
    cue.add(pole, sign, lamp);
    cue.userData.lamp = lamp;
    node.add(cue);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(8.2, 0.16, 5, 26), poiGlowMats[type]);
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 0.3;
    node.add(halo);
    node.position.set(p.x, y, p.z);
    group.add(node);
    const saved = openworld.data?.poi[id];
    const poi = {
      id, type, s, side, d, tier, radius: type === 'bunker' || type === 'tower' ? 14 : 12,
      mesh: node, chunk: index, halo, cue, visits: saved?.visits || 0,
      looted: !!saved && state.s < saved.respawnS,
      respawnS: saved?.respawnS || 0,
    };
    refreshPoi(poi);
    items.push(poi);
  }
  openworld.poiChunks.set(index, items);
}
function updatePoiCues(dt) {
  if (!survival.active) return;
  const t = performance.now() * 0.003;
  for (const chunk of openworld.poiChunks.values()) {
    for (const poi of chunk) {
      if (poi.looted || !poi.cue) continue;
      const lamp = poi.cue.userData.lamp;
      if (lamp) lamp.scale.setScalar(0.88 + Math.sin(t + poi.s * 0.01) * 0.14);
    }
  }
}
function scavengeNearby() {
  if (!state.running || !survival.active) return;
  const near = openworld.near;
  if (!near) {
    toast(walkerState.active ? 'WALK UP TO A SIGNED LANDMARK' : 'STOP AT A SIGNED LANDMARK · F TO WALK');
    return;
  }
  if (near.kind === 'camp') { restAtCamp(); return; }
  const poi = near.poi;
  if (poi.looted) { toast('NOTHING LEFT HERE'); return; }
  if (!walkerState.active && Math.abs(state.speed) > 8) { toast('STOP TO SCAVENGE'); return; }
  const d = openworld.data;
  const deep = walkerState.active;
  const rand = mulberry((hashSeed(poi.id) + poi.visits * 7919 + Math.floor(state.s)) >>> 0);
  const inv = d.inventory;
  const tier = Math.min(4, poi.tier + (deep ? 1 : 0));
  const loot = (key, min, spread) => {
    const amount = min + Math.floor(rand() * spread) + (deep ? 1 : 0) + Math.floor((tier - 1) / 2);
    inv[key] = (inv[key] || 0) + amount;
    return amount;
  };
  let xp = 16 + tier * 6 + (deep ? 12 : 0);
  let scrapGain = 0;
  let extra = '';
  let deepSite = false;
  if (poi.type === 'cache') {
    loot('food', 1, 2); loot('water', 1, 2);
    scrapGain = loot('scrap', 2, 3);
  } else if (poi.type === 'garage') {
    loot('fuelCan', 1, 1); loot('repairKit', 1, 1);
    scrapGain = loot('scrap', 1, 3);
    survival.fuel = Math.min(survival.maxFuel, survival.fuel + (deep ? 32 : 18));
  } else if (poi.type === 'camp') {
    loot('food', 2, 2); loot('water', 2, 2); loot('bandage', 1, 1);
    scrapGain = loot('scrap', 1, 2);
  } else if (poi.type === 'wreck') {
    scrapGain = loot('scrap', 3, 4);
    if (rand() > 0.45) loot('repairKit', 1, 1);
  } else if (poi.type === 'bunker') {
    scrapGain = loot('scrap', 4, 4);
    if (deep || tier >= 3) loot('core', 1, 1);
    addAmmo(-1, 30 + tier * 8);
    const upgrades = Object.keys(GEAR_UPGRADES);
    const upgrade = upgrades[Math.floor(rand() * upgrades.length)];
    if (d.gear[upgrade] < 3 && (deep || rand() > 0.5)) {
      d.gear[upgrade]++;
      if (upgrade === 'tank') {
        survival.maxFuel = maxFuel();
        survival.fuel = clamp(survival.fuel, 0, survival.maxFuel);
      }
      extra = ` · ${GEAR_UPGRADES[upgrade].label}+`;
      d.stats.upgrades++;
      advanceQuest('upgrades', 1);
    }
    d.stats.raids++;
    deepSite = true;
    if (!d.flags.firstRaid) {
      d.flags.firstRaid = true;
      combat.waveTimer = Math.min(combat.waveTimer, 12);
      toast('AMBUSH WARNINGS ON · SEEK COVER');
    } else toast('BUNKER ALARM · RAIDERS ALERTED');
    xp += 34;
  } else if (poi.type === 'tower' || poi.type === 'checkpoint') {
    scrapGain = loot('scrap', 3, 3);
    if (deep) loot('core', 1, 1);
    addAmmo(-1, 20);
    deepSite = true;
    xp += 18;
  } else if (poi.type === 'shop') {
    loot('food', 2, 2); loot('water', 2, 2);
    scrapGain = loot('scrap', 2, 3);
  } else if (poi.type === 'water') {
    loot('water', 3, 3); loot('bandage', 1, 1);
    scrapGain = loot('scrap', 1, 2);
  } else if (poi.type === 'clinic') {
    loot('bandage', 2, 2); loot('food', 1, 1);
    scrapGain = loot('scrap', 1, 2);
  } else if (poi.type === 'farm') {
    loot('food', 3, 3); loot('water', 2, 2);
    scrapGain = loot('scrap', 2, 3);
  } else {
    scrapGain = loot('scrap', 4, 4);
    loot('repairKit', 1, 1);
  }
  d.poi[poi.id] = {
    respawnS: state.s + 1800 + Math.floor(rand() * 1400), visits: poi.visits + 1,
  };
  poi.visits++;
  d.stats.pois++;
  d.stats.scrapFound += scrapGain;
  if (deepSite) d.stats.deep++;
  advanceQuest('pois', 1);
  advanceQuest('scrap', scrapGain);
  if (deepSite) advanceQuest('deep', 1);
  poi.looted = true;
  poi.respawnS = d.poi[poi.id].respawnS;
  refreshPoi(poi);
  advanceTutorial('loot');
  markWorld();
  addXp(xp);
  saveWorld();
  syncOpenWorldUI();
  syncSurvivalUI();
  toast(`${deep ? 'DEEP SEARCH · ' : ''}${POI_TYPES[poi.type].label} · +${scrapGain} SCRAP · +${xp} XP${extra}`);
}
function restAtCamp() {
  const d = openworld.data;
  if (!survival.active || !d || !d.camp) return;
  d.clock = (d.clock + 90) % 1440;
  d.needs.hunger = clamp(d.needs.hunger - 6, 0, 100);
  d.needs.thirst = clamp(d.needs.thirst - 8, 0, 100);
  d.needs.warmth = 100;
  combat.health = clamp(combat.health + 55, 0, combat.maxHealth);
  d.needs.health = combat.health;
  if (d.campBuild.garden) {
    d.inventory.food += 2;
    d.inventory.water += 1;
  }
  if (d.campBuild.water) d.inventory.water += 2;
  d.stats.rests++;
  advanceQuest('rests', 1);
  advanceTutorial('camp');
  markWorld();
  saveWorld();
  syncOpenWorldUI();
  syncSurvivalUI();
  toast('RESTED · +90 MIN · HEALTH RESTORED');
}
function placeCamp() {
  const d = openworld.data;
  if (!survival.active || !d) return;
  if (!walkerState.active && Math.abs(state.speed) > 6) { toast('STOP TO BUILD CAMP'); return; }
  if (d.inventory.scrap < 4) { toast('CAMP NEEDS 4 SCRAP'); return; }
  d.inventory.scrap -= 4;
  d.camp = { s: state.s, side: Math.sign(state.t) || 1, d: Math.abs(state.t) };
  d.stats.camps++;
  syncCampMesh();
  advanceTutorial('camp');
  markWorld();
  saveWorld();
  syncOpenWorldUI();
  toast('CAMP BUILT · REST WITH ENTER OR E');
}
function consumeItem(item) {
  const d = openworld.data;
  if (!survival.active || !d) return;
  if (!d.inventory[item] || d.inventory[item] <= 0) { toast('NONE LEFT'); return; }
  d.inventory[item]--;
  if (item === 'food') {
    d.needs.hunger = clamp(d.needs.hunger + 45, 0, 100);
    toast('RATIONS EATEN');
  } else if (item === 'water') {
    d.needs.thirst = clamp(d.needs.thirst + 50, 0, 100);
    toast('WATER DRUNK');
  } else if (item === 'bandage') {
    combat.health = clamp(combat.health + 45, 0, combat.maxHealth);
    d.needs.health = combat.health;
    toast('WOUNDS BANDAGED');
  } else if (item === 'fuelCan') {
    survival.maxFuel = maxFuel();
    survival.fuel = clamp(survival.fuel + 55, 0, survival.maxFuel);
    d.fuel = survival.fuel;
    toast('FUEL CAN USED');
  } else if (item === 'repairKit') {
    survival.condition = clamp(survival.condition + 50, 0, 100);
    d.condition = survival.condition;
    toast('REPAIR KIT USED');
  }
  advanceTutorial('consume');
  savePlayerPosition();
  markWorld();
  saveWorld();
  syncOpenWorldUI();
  syncSurvivalUI();
}
function craftCost(amount) {
  const d = openworld.data;
  return Math.max(1, amount - (d?.campBuild.workshop ? 1 : 0));
}
function craftItem(item) {
  const d = openworld.data;
  const recipe = RECIPES[item];
  if (!survival.active || !d || !recipe) return;
  const cost = craftCost(recipe.scrap);
  if (d.inventory.scrap < cost) {
    toast(`NEED ${cost} SCRAP`);
    return;
  }
  d.inventory.scrap -= cost;
  d.inventory[item]++;
  d.stats.crafted++;
  advanceQuest('crafted', 1);
  advanceTutorial('craft');
  markWorld();
  saveWorld();
  syncOpenWorldUI();
  toast(`CRAFTED ${recipe.label}`);
}
function upgradeCost(amount) {
  return craftCost(amount);
}
function upgradeGear(part) {
  const d = openworld.data;
  const spec = GEAR_UPGRADES[part];
  if (!survival.active || !d || !spec) return;
  const cap = Math.min(3, d.gear.tier);
  if (d.gear[part] >= cap) {
    toast(cap < 3 ? `RAISE GEAR TIER FIRST · G${d.gear.tier}` : `${spec.label} MAXED`);
    return;
  }
  const cost = upgradeCost(spec.scrap + d.gear[part] * 2);
  if (d.inventory.scrap < cost) {
    toast(`NEED ${cost} SCRAP`);
    return;
  }
  if (d.gear[part] >= 1 && d.inventory.core < 1) {
    toast('NEED 1 TECH CORE · SEARCH BUNKERS');
    return;
  }
  d.inventory.scrap -= cost;
  if (d.gear[part] >= 1) d.inventory.core--;
  d.gear[part]++;
  if (part === 'tank') {
    survival.maxFuel = maxFuel();
    survival.fuel = clamp(survival.fuel, 0, survival.maxFuel);
  }
  d.stats.upgrades++;
  advanceQuest('upgrades', 1);
  advanceTutorial('upgrade');
  markWorld();
  saveWorld();
  syncOpenWorldUI();
  syncSurvivalUI();
  toast(`${spec.label} ${d.gear[part]}/3 · TIER ${d.gear.tier}`);
}
function upgradeGearTier() {
  const d = openworld.data;
  if (!survival.active || !d) return;
  if (d.gear.tier >= 4) { toast('GEAR TIER MAXED'); return; }
  const cost = 5 + d.gear.tier * 3;
  if (d.inventory.core < 1 || d.inventory.scrap < cost) {
    toast(`NEED 1 CORE + ${cost} SCRAP`);
    return;
  }
  d.inventory.core--;
  d.inventory.scrap -= cost;
  d.gear.tier++;
  d.stats.upgrades++;
  advanceQuest('upgrades', 1);
  markWorld();
  saveWorld();
  syncOpenWorldUI();
  toast(`GEAR TIER ${d.gear.tier} · HIGHER UPGRADES UNLOCKED`);
}
function upgradeCamp(part) {
  const d = openworld.data;
  const spec = CAMP_UPGRADES.find((u) => u.key === part);
  if (!survival.active || !d || !spec) return;
  if (!d.camp) { toast('BUILD A CAMP FIRST · 7'); return; }
  if (d.campBuild[part] >= 3) { toast(`${spec.label} MAXED`); return; }
  const cost = spec.cost + d.campBuild[part] * 4;
  if (d.inventory.scrap < cost) { toast(`NEED ${cost} SCRAP`); return; }
  d.inventory.scrap -= cost;
  d.campBuild[part]++;
  syncCampMesh();
  advanceTutorial('upgrade');
  markWorld();
  saveWorld();
  syncOpenWorldUI();
  toast(`${spec.label} ${d.campBuild[part]}/3`);
}
function applySavedPosition() {
  const pos = openworld.data?.pos;
  if (!pos) return;
  walkerState.active = false;
  walker.visible = false;
  const carS = Math.max(0, Number.isFinite(pos.carS) ? pos.carS : pos.s);
  const carT = clamp(Number.isFinite(pos.carT) ? pos.carT : pos.t, -CFG.roamHalfWidth, CFG.roamHalfWidth);
  state.s = carS;
  state.t = carT;
  state.yaw = Number.isFinite(pos.carYaw) ? pos.carYaw : 0;
  state.speed = 0;
  state.cruise = null;
  ensureChunks(carS);
  updateCar(0);
  walkerState.carS = carS;
  walkerState.carT = carT;
  walkerState.carYaw = state.yaw;
  walkerState.carY = car.position.y;
  if (pos.onFoot) {
    state.s = Math.max(0, Number.isFinite(pos.s) ? pos.s : carS);
    state.t = clamp(Number.isFinite(pos.t) ? pos.t : carT, -CFG.roamHalfWidth, CFG.roamHalfWidth);
    state.yaw = 0;
    const derived = sidePoint(state.s, Math.sign(state.t) || 1, Math.abs(state.t));
    const hasWorld = Number.isFinite(pos.x) && Number.isFinite(pos.z) && (pos.x !== 0 || pos.z !== 0);
    walkerState.x = hasWorld ? pos.x : derived.x;
    walkerState.z = hasWorld ? pos.z : derived.z;
    walkerState.y = hasWorld && Number.isFinite(pos.y) ? pos.y
      : groundY(derived.x, derived.z, derived.y, Math.abs(state.t));
    walkerState.yaw = Number.isFinite(pos.yaw) ? pos.yaw : headingAt(state.s);
    walkerState.active = true;
    walker.visible = true;
    ensureChunks(state.s);
    walker.position.set(walkerState.x, walkerState.y, walkerState.z);
    walker.rotation.y = walkerState.yaw;
  }
  setCamInstant();
}
function resetWorldState() {
  if (walkerState.active) enterVehicle(true);
  state.s = 0; state.t = 0; state.speed = 0; state.yaw = 0;
  ensureChunks(0);
  updateCar(0);
  try {
    const all = JSON.parse(localStorage.getItem(OPENWORLD_KEY) || '{}');
    delete all[worldKey()];
    localStorage.setItem(OPENWORLD_KEY, JSON.stringify(all));
  } catch (_) { /* private mode */ }
  openworld.data = freshWorld(worldKey());
  openworld.near = null;
  openworld.packOpen = false;
  openworld.guideHidden = false;
  openworld.recovered = false;
  survival.maxFuel = maxFuel();
  survival.fuel = survival.maxFuel;
  survival.condition = 100;
  combat.health = combat.maxHealth;
  markWorld();
  saveWorld();
  syncCampMesh();
  syncOpenWorldUI();
  syncSurvivalUI();
  toast('SURVIVAL WORLD RESET');
}
const QUEST_METRIC = {
  SCAVENGE: 'pois', SUPPLIES: 'scrap', CRAFT: 'crafted', BASE: 'rests',
  DEFEND: 'kills', EXPLORE: 'deep', UPGRADE: 'upgrades',
};
const TUTORIAL_STEPS = [
  { id: 'start', title: 'WELCOME TO THE ROAD', text: 'Drive to a signed landmark, stop, then press E or Enter to search it. Press F to get out and walk for a deeper search.' },
  { id: 'loot', title: 'GOOD FIND', text: 'Scrap crafts supplies. Eat, drink and build a camp with 7. Press Tab to open the pack.' },
  { id: 'camp', title: 'SAFE BASE', text: 'Rest at your camp with E or Enter. Use the pack to add water, a garden and a workshop.' },
  { id: 'craft', title: 'SUPPLY CHAIN', text: 'Craft fuel cans and repair kits from scrap. Workshops make every craft cheaper.' },
  { id: 'consume', title: 'STAY STEADY', text: 'Needs drain slowly, but thirst runs first. Watch the HUD and keep a water bottle ready.' },
  { id: 'upgrade', title: 'GEAR PROGRESSION', text: 'Search bunkers and towers for tech cores. Raise gear tier, then install tank, tyres, armour and weapon upgrades.' },
];
function questDef(kind) { return SURVIVAL_QUESTS.find((q) => q.kind === kind) || SURVIVAL_QUESTS[0]; }
function questMetric(d) { return QUEST_METRIC[d.quest.kind] || 'pois'; }
function startQuest() {
  const d = openworld.data;
  if (!d) return;
  const def = SURVIVAL_QUESTS[d.quest.step % SURVIVAL_QUESTS.length];
  const waves = Math.floor(d.quest.step / SURVIVAL_QUESTS.length);
  d.quest = {
    kind: def.kind, progress: 0, target: def.need + waves,
    xp: def.xp + waves * 40, scrap: 4 + waves * 2, step: d.quest.step + 1,
    done: false, core: waves > 0 ? 1 : 0,
  };
  markWorld();
  syncOpenWorldUI();
}
function completeQuest() {
  const d = openworld.data;
  if (!d || d.quest.done) return;
  const q = d.quest;
  q.done = true;
  d.inventory.scrap += q.scrap;
  if (q.core) d.inventory.core += q.core;
  d.stats.objectives++;
  addXp(q.xp);
  toast(`OBJECTIVE COMPLETE · +${q.xp} XP · +${q.scrap} SCRAP${q.core ? ' · +1 CORE' : ''}`);
  saveWorld();
  startQuest();
}
function advanceQuest(metric, amount = 1) {
  const d = openworld.data;
  if (!survival.active || !d || d.quest.done || questMetric(d) !== metric) return;
  d.quest.progress = Math.min(d.quest.target, d.quest.progress + amount);
  if (d.quest.progress >= d.quest.target) completeQuest();
  else { markWorld(); syncOpenWorldUI(); }
}
function advanceTutorial(id) {
  const d = openworld.data;
  if (!d || d.flags.tutorial >= TUTORIAL_STEPS.length) return;
  if (TUTORIAL_STEPS[d.flags.tutorial].id !== id) return;
  d.flags.tutorial++;
  markWorld();
  syncGuideUI();
}
function toggleGuide() {
  if (!survival.active) return;
  openworld.guideHidden = !openworld.guideHidden;
  syncGuideUI();
}
function syncGuideUI() {
  const guide = $('ow-guide');
  if (!guide) return;
  const d = openworld.data;
  const show = survival.active && !openworld.guideHidden && d &&
    d.flags.tutorial < TUTORIAL_STEPS.length;
  guide.classList.toggle('ui-hidden', !show);
  if (!show) return;
  const step = TUTORIAL_STEPS[d.flags.tutorial];
  $('ow-guide-title').textContent = `${d.flags.tutorial + 1}/${TUTORIAL_STEPS.length} · ${step.title}`;
  $('ow-guide-text').textContent = step.text;
}
function syncOpenWorldUI() {
  const d = openworld.data;
  document.body.classList.toggle('survival-on', survival.active);
  document.body.classList.toggle('walker-on', survival.active && walkerState.active);
  $('surv-pack').classList.toggle('ui-hidden', !survival.active || !openworld.packOpen);
  syncGuideUI();
  if (!d) return;
  const need = (name, valEl, barEl) => {
    const v = Math.round(d.needs[name]);
    $(valEl).textContent = `${v}%`;
    $(barEl).style.width = `${v}%`;
  };
  need('hunger', 'hunger-val', 'hunger-bar');
  need('thirst', 'thirst-val', 'thirst-bar');
  need('warmth', 'warmth-val', 'warmth-bar');
  $('surv-clock').textContent = `DAY ${d.day} · ${clockText(d.clock)}${isNight() ? ' NIGHT' : ''}`;
  syncSaveIndicator();
  const q = d.quest;
  const qdef = questDef(q.kind);
  const qtext = `${q.kind} ${Math.floor(q.progress)}/${Math.floor(q.target)}`;
  $('ow-quest').textContent = `OBJECTIVE · ${qtext} · +${q.xp} XP`;
  $('ow-quest-bar').style.width = `${clamp(q.progress / q.target * 100, 0, 100)}%`;
  $('ow-quest-pack').textContent = `OBJECTIVE · ${qdef.text} · ${qtext} · +${q.xp} XP${q.core ? ' · +1 CORE' : ''}`;
  const inv = d.inventory;
  $('ow-food').textContent = inv.food;
  $('ow-water').textContent = inv.water;
  $('ow-scrap').textContent = inv.scrap;
  $('ow-fuel-can').textContent = inv.fuelCan;
  $('ow-repair-kit').textContent = inv.repairKit;
  $('ow-bandage').textContent = inv.bandage;
  $('ow-core').textContent = inv.core;
  $('ow-gear').textContent = `TIER ${d.gear.tier} · TANK ${d.gear.tank} · TYRES ${d.gear.tyres} · ARMOUR ${d.gear.armour} · WEAPON ${d.gear.weapon}`;
  $('ow-camp').textContent = `CAMP · WATER ${d.campBuild.water} · GARDEN ${d.campBuild.garden} · WORKSHOP ${d.campBuild.workshop}`;
  $('ow-stats').textContent = `SITES ${d.stats.pois} · CAMPS ${d.stats.camps} · RAIDS ${d.stats.raids} · NIGHTS ${d.stats.nights} · OBJECTIVES ${d.stats.objectives}`;
  $('ow-clock').textContent = `${clockText(d.clock)} · DAY ${d.day}`;
  $('ow-clock-val').textContent = clockText(d.clock);
  let objective = qdef.text;
  if (d.needs.thirst < 30) objective = 'THIRST LOW · 5 DRINK OR FIND WATER';
  else if (d.needs.hunger < 30) objective = 'HUNGER LOW · 4 EAT OR FIND FOOD';
  else if (isNight() && d.needs.warmth < 45 && !d.camp) objective = 'COLD NIGHT · BUILD A CAMP · 7';
  else if (!d.camp && inv.scrap >= 4) objective = 'BUILD A CAMP · 7';
  $('surv-objective').textContent = objective;
  const prompt = $('surv-prompt');
  const nearCar = Math.hypot(actorPosition().x - car.position.x, actorPosition().z - car.position.z) < 7;
  if (walkerState.active && nearCar) prompt.textContent = 'F · DRIVE';
  else if (openworld.near?.kind === 'camp') prompt.textContent = 'E / ENTER · REST AT CAMP';
  else if (openworld.near?.kind === 'poi' && (walkerState.active || Math.abs(state.speed) <= 8)) {
    const poi = openworld.near.poi;
    prompt.textContent = `${walkerState.active ? 'E / ENTER · DEEP SEARCH' : 'ENTER · QUICK SCAVENGE'} · ${POI_TYPES[poi.type].label}`;
  } else prompt.textContent = '';
  prompt.classList.toggle('show', !!prompt.textContent);
}
function togglePack() {
  if (!survival.active) return;
  openworld.packOpen = !openworld.packOpen;
  syncOpenWorldUI();
}

function xpNeeded(level) { return 120 + level * 80; }

function combatLevelUp(level) {
  const health = 24 + Math.min(24, level * 3);
  const armour = 18 + Math.min(22, level * 3);
  const ammo = 20 + level * 5;
  combat.health = Math.min(combat.maxHealth, combat.health + health);
  combat.armour = Math.min(combat.maxArmour, combat.armour + armour);
  WEAPONS.forEach((w, i) => {
    combat.reserve[i] = Math.min(w.reserve * 2, combat.reserve[i] + ammo + i * 6);
  });
  const banner = $('level-banner');
  if (banner) {
    banner.textContent = `LEVEL ${level} · +${health} HEALTH · +${armour} ARMOUR · +${ammo} AMMO`;
    banner.classList.remove('show');
    void banner.offsetWidth;
    banner.classList.add('show');
    clearTimeout(combat.levelBannerTimer);
    combat.levelBannerTimer = setTimeout(() => banner.classList.remove('show'), 2500);
  }
}
function applySurvivalXp(amount) {
  survival.xp += amount;
  while (survival.xp >= xpNeeded(survival.level)) {
    survival.xp -= xpNeeded(survival.level);
    survival.level++;
    survival.maxFuel = maxFuel();
    survival.fuel = survival.maxFuel;
    survival.condition = Math.min(100, survival.condition + 28);
    profile.bestLevel = Math.max(profile.bestLevel, survival.level);
    markProfile();
    if (combat.enabled) combatLevelUp(survival.level);
    else toast(`LEVEL ${survival.level} · FULL SERVICE`);
  }
  if (combat.enabled) syncCombatUI();
  checkAchievements();
}
function addXp(amount) {
  applySurvivalXp(amount);
  recordProfileXp(amount);
}

/* ---------- combat foundation (HUD, health, weapons, reload) ---------- */
const DAMAGE_LABELS = {
  front: 'HIT · FRONT', rear: 'HIT · REAR',
  left: 'HIT · LEFT', right: 'HIT · RIGHT',
};

function syncCombatUI() {
  $('combat-hud').classList.toggle('ui-hidden', !combat.enabled);
  if (!combat.enabled) return;
  const w = WEAPONS[combat.weapon];
  $('combat-level').textContent = `LV ${survival.level}`;
  $('health-val').textContent = `${Math.round(combat.health)}%`;
  $('armour-val').textContent = `${Math.round(combat.armour)}%`;
  $('health-bar').style.width = `${clamp(combat.health / combat.maxHealth * 100, 0, 100)}%`;
  $('armour-bar').style.width = `${clamp(combat.armour / combat.maxArmour * 100, 0, 100)}%`;
  $('weapon-val').textContent = w.name;
  $('ammo-val').textContent = combat.ammo[combat.weapon];
  $('reserve-val').textContent = combat.reserve[combat.weapon];
  $('reload-val').textContent = combat.reloading ? 'RELOADING' : 'READY';
  const wave = $('wave-val');
  if (wave) wave.textContent = combat.wave;
  const hostiles = $('hostiles-val');
  if (hostiles) {
    hostiles.textContent = combat.enemies.filter((e) => !e.dead && e.mesh.parent).length;
  }
  $('kills-val').textContent = combat.kills;
  $('best-wave-val').textContent = combat.bestWave;
  $('deaths-val').textContent = combat.deaths;
  $('combat-xp-bar').style.width = `${clamp(survival.xp / xpNeeded(survival.level) * 100, 0, 100)}%`;
  const autoBtn = $('auto-fire-btn');
  autoBtn.textContent = `AUTO FIRE · ${combat.autoFire ? 'ON' : 'OFF'}`;
  autoBtn.classList.toggle('on', combat.autoFire);
  document.querySelectorAll('#combat-hud [data-weapon]').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.weapon) === combat.weapon);
  });
  updateCombatMissionUI();
}

function combatMissionMessage(m) {
  if (!m) return 'Next mission deploying.';
  const progress = m.kind === 'PATROL'
    ? `${Math.round(m.progress)} / ${m.need} m`
    : `${Math.floor(m.progress)} / ${m.need}`;
  switch (m.kind) {
    case 'PURGE': return `Down hostile raiders · ${progress}`;
    case 'HEADSHOT': return `Land headshots on raiders · ${progress}`;
    case 'WAVE': return `Clear hostile waves · ${progress}`;
    case 'SCAVENGE': return `Collect supply drops · ${progress}`;
    case 'PATROL': return `Drive under fire · ${progress}`;
    default: return `Complete objective · ${progress}`;
  }
}
function updateCombatMissionUI() {
  if (!combat.enabled) return;
  const panel = $('combat-mission');
  if (!panel) return;
  const m = combat.mission;
  panel.classList.toggle('ui-hidden', survival.active || !m);
  if (!m || survival.active) return;
  $('combat-mission-kind').textContent = m.kind;
  $('combat-mission-text').textContent = combatMissionMessage(m);
  $('combat-mission-bar').style.width = `${clamp(m.progress / m.need * 100, 0, 100)}%`;
  const rewards = [`+${m.xp} XP`];
  if (m.ammo) rewards.push(`+${m.ammo} AMMO`);
  if (m.armour) rewards.push(`+${m.armour} ARMOUR`);
  $('combat-mission-reward').textContent = rewards.join(' · ');
}
function startCombatMission(forceKind = null, silent = false) {
  if (!combat.enabled) return;
  const def = COMBAT_MISSIONS[combat.missionStep % COMBAT_MISSIONS.length];
  combat.missionStep++;
  const level = survival.level;
  combat.mission = {
    kind: forceKind || def.kind,
    need: def.need(level), progress: 0, uiClock: 0,
    xp: def.xp(level), ammo: def.ammo(level), armour: def.armour(level),
  };
  combat.missionCooldown = 0;
  updateCombatMissionUI();
  if (!silent) toast(`COMBAT MISSION · ${combat.mission.kind}`);
}
function completeCombatMission() {
  const m = combat.mission;
  if (!m) return;
  combat.mission = null;
  combat.missionCooldown = 3.5;
  updateCombatMissionUI();
  addXp(m.xp);
  trackMission('COMBAT');
  if (m.ammo) addAmmo(-1, m.ammo);
  if (m.armour) addArmour(m.armour);
  toast(`MISSION COMPLETE · +${m.xp} XP`);
}
function advanceCombatMission(kind, amount = 1) {
  const m = combat.mission;
  if (!combat.enabled || !m || m.kind !== kind || m.progress >= m.need) return;
  m.progress = Math.min(m.need, m.progress + amount);
  updateCombatMissionUI();
  if (m.progress >= m.need) completeCombatMission();
}
function updateCombatMission(dt) {
  if (!combat.enabled || combat.dead) return;
  if (!combat.mission) {
    if (combat.missionCooldown > 0) {
      combat.missionCooldown -= dt;
      if (combat.missionCooldown <= 0) startCombatMission();
    }
    return;
  }
  const m = combat.mission;
  if (m.kind !== 'PATROL' || Math.abs(state.speed) <= 1) return;
  m.progress = Math.min(m.need, m.progress + Math.abs(state.speed) * dt);
  m.uiClock += dt;
  if (m.uiClock >= 0.15) {
    m.uiClock = 0;
    updateCombatMissionUI();
  }
  if (m.progress >= m.need) completeCombatMission();
}

function selectWeapon(index) {
  if (!combat.enabled || index < 0 || index >= WEAPONS.length) return;
  combat.weapon = index;
  combat.reloading = false;
  combat.reloadTimer = 0;
  syncCombatUI();
}

function toggleAutoFire() {
  if (!combat.enabled) return;
  combat.autoFire = !combat.autoFire;
  syncCombatUI();
}

function startReload() {
  if (!combat.enabled || combat.reloading) return;
  const w = WEAPONS[combat.weapon];
  if (combat.ammo[combat.weapon] >= w.mag || combat.reserve[combat.weapon] <= 0) return;
  combat.reloading = true;
  combat.reloadTimer = w.reload;
  syncCombatUI();
}

function finishReload() {
  const w = WEAPONS[combat.weapon];
  const need = w.mag - combat.ammo[combat.weapon];
  const take = Math.min(need, combat.reserve[combat.weapon]);
  combat.ammo[combat.weapon] += take;
  combat.reserve[combat.weapon] -= take;
  combat.reloading = false;
  combat.reloadTimer = 0;
  syncCombatUI();
}

function showDamageDirection(dir) {
  if (!combat.enabled) return;
  const el = $('damage-dir');
  el.textContent = DAMAGE_LABELS[dir] || 'HIT · IMPACT';
  el.dataset.dir = dir || 'front';
  el.classList.add('show');
  combat.damageDir = dir || 'front';
  combat.damageTimer = 1.1;
}

function damagePlayer(amount, dir = 'front') {
  if (!combat.enabled || combat.dead || combat.respawnGrace > 0 || amount <= 0) return;
  let incoming = amount * Math.max(0.55, 1 - 0.12 * (openworld.data?.gear.armour || 0));
  if (combat.armour > 0) {
    const absorbed = Math.min(combat.armour, incoming * 0.65);
    combat.armour -= absorbed;
    incoming -= absorbed;
  }
  combat.health = Math.max(0, combat.health - incoming);
  showDamageDirection(dir);
  syncCombatUI();
  if (combat.health <= 0) onCombatDeath();
}

function healPlayer(amount) {
  if (!combat.enabled) return;
  combat.health = Math.min(combat.maxHealth, combat.health + amount);
  syncCombatUI();
}

function addArmour(amount) {
  if (!combat.enabled) return;
  combat.armour = Math.min(combat.maxArmour, combat.armour + amount);
  syncCombatUI();
}

function addAmmo(index, amount) {
  if (!combat.enabled) return;
  if (index < 0) {
    WEAPONS.forEach((w, i) => { combat.reserve[i] = Math.min(w.reserve * 2, combat.reserve[i] + amount); });
  } else if (index < WEAPONS.length) {
    combat.reserve[index] = Math.min(WEAPONS[index].reserve * 2, combat.reserve[index] + amount);
  }
  syncCombatUI();
}

function resetCombat() {
  if (!combat.enabled) return;
  combat.health = combat.maxHealth;
  combat.armour = 0;
  combat.weapon = 0;
  WEAPONS.forEach((w, i) => { combat.ammo[i] = w.mag; combat.reserve[i] = w.reserve; });
  combat.reloading = false;
  combat.reloadTimer = 0;
  combat.fireCooldown = 0;
  combat.autoFire = false;
  combat.firing = false;
  combat.aiming = false;
  combat.target = null;
  combat.kills = 0;
  combat.damageTimer = 0;
  combat.wave = 0;
  combat.waveTimer = combat.sandbox ? 7 : 22;
  combat.waveActive = false;
  combat.waveQuota = 0;
  combat.waveKills = 0;
  combat.deaths = 0;
  combat.bestWave = 0;
  combat.dead = false;
  combat.deathTimer = 0;
  combat.respawnGrace = 0;
  combat.mission = null;
  combat.missionStep = 0;
  combat.missionCooldown = 0;
  startCombatMission(null, true);
  clearTimeout(combat.levelBannerTimer);
  $('level-banner').classList.remove('show');
  clearCombatFx();
  clearCombatLoot();
  for (const e of [...combat.enemies]) if (e.wave) removeEnemy(e);
  resetDummies();
  resetEnemies();
  $('damage-dir').classList.remove('show');
  $('target-marker').classList.remove('active');
  $('damage-numbers').replaceChildren();
  $('hit-marker').classList.remove('show');
  $('combat-death').classList.add('ui-hidden');
  syncCombatUI();
}

function updateDeathScreen() {
  if (!combat.enabled) return;
  $('combat-death').classList.toggle('ui-hidden', !combat.dead);
  if (!combat.dead) return;
  $('death-kills').textContent = combat.kills;
  $('death-wave').textContent = combat.bestWave;
  $('death-deaths').textContent = combat.deaths;
  $('respawn-count').textContent = `RESPAWN IN ${Math.max(1, Math.ceil(combat.deathTimer))}`;
}

function onCombatDeath() {
  if (combat.dead) return;
  combat.dead = true;
  combat.deaths++;
  trackDeath();
  combat.deathTimer = 5;
  combat.bestWave = Math.max(combat.bestWave, combat.wave);
  combat.firing = false;
  combat.aiming = false;
  combat.autoFire = false;
  combat.target = null;
  state.speed = 0;
  state.cruise = null;
  if (speedControl) speedControl.value = '0';
  if (speedTargetEl) speedTargetEl.textContent = 'OFF';
  for (const e of [...combat.enemies]) {
    if (e.wave || e.mesh.position.distanceTo(actorPosition()) < 120) removeEnemy(e);
  }
  combat.waveActive = false;
  combat.waveTimer = 6;
  combat.waveKills = 0;
  $('damage-dir').classList.remove('show');
  $('target-marker').classList.remove('active');
  updateDeathScreen();
  syncCombatUI();
  toast('DOWN · RESPAWNING');
}

function respawnPlayer() {
  if (!combat.enabled || !combat.dead) return;
  const lostXp = Math.floor(survival.xp * 0.25);
  survival.xp -= lostXp;
  WEAPONS.forEach((w, i) => {
    combat.reserve[i] = Math.floor(combat.reserve[i] * 0.65);
  });
  if (survival.active) survival.condition = Math.max(10, survival.condition - (combat.sandbox ? 12 : 4));
  combat.health = combat.maxHealth;
  combat.armour = 0;
  combat.reloading = false;
  combat.reloadTimer = 0;
  combat.fireCooldown = 0;
  combat.dead = false;
  combat.deathTimer = 0;
  combat.respawnGrace = 2.5;
  combat.waveTimer = 6;
  state.speed = 0;
  state.cruise = null;
  if (speedControl) speedControl.value = '0';
  if (speedTargetEl) speedTargetEl.textContent = 'OFF';
  updateDeathScreen();
  syncUI();
  toast(`RESPAWN · -${lostXp} XP · AMMO LOST`);
}

function updateCombatDeath(dt) {
  if (!combat.dead) return;
  combat.deathTimer -= dt;
  updateDeathScreen();
  if (combat.deathTimer <= 0) respawnPlayer();
}

/* ---------- roadside practice dummies and loot ----------
   Dummies are seeded per chunk, so they regenerate as chunks scroll in and
   disappear with them. Each zone mesh carries its own hit multiplier. */
const DUMMY_HP = 100;
function buildCombatDummies(group, index, start, rand) {
  for (let i = 0; i < 3; i++) {
    const s = start + 55 + i * 68 + rand() * 18;
    const side = rand() < 0.5 ? -1 : 1;
    const offset = CFG.halfWidth + 6.5 + rand() * 7;
    const p = sidePoint(s, side, offset);
    p.y = groundY(p.x, p.z, p.y, offset);
    const n = normalAt(s);
    const toRoad = new THREE.Vector3(-n.x * side, 0, -n.z * side).normalize();

    const target = new THREE.Group();
    target.position.set(p.x, p.y, p.z);
    target.rotation.y = Math.atan2(-toRoad.x, -toRoad.z);
    target.userData.combatAimY = 1.12;

    const base = new THREE.Mesh(dummyGeo.base, dummyMat.base);
    base.position.y = 0.05;
    target.add(base);

    const legs = new THREE.Mesh(dummyGeo.legs, dummyMat.legs);
    legs.position.y = 0.48;
    legs.userData.combatZone = 'legs';
    legs.castShadow = true;
    target.add(legs);

    const body = new THREE.Mesh(dummyGeo.body, dummyMat.body);
    body.position.y = 1.08;
    body.userData.combatZone = 'body';
    body.castShadow = true;
    target.add(body);

    for (const sideX of [-1, 1]) {
      const arm = new THREE.Mesh(dummyGeo.arm, dummyMat.arm);
      arm.position.set(sideX * 0.42, 1.08, 0);
      arm.rotation.z = sideX * 0.16;
      arm.userData.combatZone = 'body';
      target.add(arm);
    }

    const head = new THREE.Mesh(dummyGeo.head, dummyMat.head);
    head.position.y = 1.78;
    head.userData.combatZone = 'head';
    head.castShadow = true;
    target.add(head);

    const ring = new THREE.Mesh(dummyGeo.ring, dummyMat.ring);
    ring.position.set(0, 1.12, -0.19);
    ring.userData.combatZone = 'body';
    target.add(ring);

    const record = {
      mesh: target, chunk: index, hp: DUMMY_HP, dead: false, fall: 0,
      baseY: p.y, s, t: side * offset, index: i, loot: null,
    };
    target.userData.combatTarget = { type: 'dummy', object: target, ref: record };
    combat.dummies.push(record);
    group.add(target);
  }
}

const RAIDER_HP = 120;
function createRaider(group, index, slot, s, side, offset, rand, wave = false) {
  const p = sidePoint(s, side, offset);
  p.y = groundY(p.x, p.z, p.y, offset);
  const n = normalAt(s);
  const toRoad = new THREE.Vector3(-n.x * side, 0, -n.z * side).normalize();
  const along = new THREE.Vector3(-toRoad.z, 0, toRoad.x);
  const jitter = (rand() - 0.5) * 2.2;
  const coverPos = p.clone().addScaledVector(toRoad, 0.95).addScaledVector(along, jitter);
  const stand = p.clone().addScaledVector(toRoad, -0.75).addScaledVector(along, jitter);

  const cover = new THREE.Mesh(geoRock, dummyMat.base);
  cover.position.set(coverPos.x, p.y + 0.36, coverPos.z);
  cover.scale.set(1.45, 0.45, 0.95);
  cover.rotation.y = rand() * Math.PI;
  cover.castShadow = true;
  group.add(cover);

  const raider = new THREE.Group();
  raider.position.copy(stand);
  raider.rotation.y = Math.atan2(-toRoad.x, -toRoad.z);
  raider.userData.combatAimY = 1.12;

  const base = new THREE.Mesh(dummyGeo.base, enemyMat.base);
  base.position.y = 0.05;
  raider.add(base);

  const legs = new THREE.Mesh(dummyGeo.legs, enemyMat.legs);
  legs.position.y = 0.48;
  legs.userData.combatZone = 'legs';
  legs.castShadow = true;
  raider.add(legs);

  const body = new THREE.Mesh(dummyGeo.body, enemyMat.body);
  body.position.y = 1.08;
  body.userData.combatZone = 'body';
  body.castShadow = true;
  raider.add(body);

  for (const sideX of [-1, 1]) {
    const arm = new THREE.Mesh(dummyGeo.arm, enemyMat.arm);
    arm.position.set(sideX * 0.42, 1.08, 0);
    arm.rotation.z = sideX * 0.16;
    arm.userData.combatZone = 'body';
    raider.add(arm);
  }

  const head = new THREE.Mesh(dummyGeo.head, enemyMat.head);
  head.position.y = 1.78;
  head.userData.combatZone = 'head';
  head.castShadow = true;
  raider.add(head);

  const visor = new THREE.Mesh(dummyGeo.visor, enemyMat.visor);
  visor.position.set(0, 1.79, -0.22);
  visor.userData.combatZone = 'head';
  raider.add(visor);

  const weapon = new THREE.Mesh(dummyGeo.weapon, enemyMat.weapon);
  weapon.position.set(0.28, 1.12, -0.38);
  weapon.rotation.x = -0.10;
  weapon.userData.combatZone = 'body';
  raider.add(weapon);

  const bonus = wave ? Math.min(60, (combat.wave - 1) * 18) : 0;
  const hp = RAIDER_HP + bonus;
  const record = {
    mesh: raider, chunk: wave ? -1 : index, hp, maxHp: hp, dead: false, fall: 0,
    baseY: stand.y, s, t: side * offset, index: slot, loot: null, wave,
    home: p.clone(), spawn: stand.clone(), cover: coverPos.clone(), coverStand: stand.clone(),
    coverMesh: cover, toRoad: toRoad.clone(), roadY: centerAt(s).y, d: offset,
    state: 'patrol', sense: rand() * 0.2, los: false, alert: 0,
    fireCooldown: 1.3 + rand() * 0.8, burst: 0, burstTimer: 0,
    patrolPhase: rand() * Math.PI * 2, speed: 3.0 + rand() * 0.8 + (wave ? 0.3 : 0),
    accuracy: clamp(0.80 + rand() * 0.10 + (wave ? Math.min(0.08, (combat.wave - 1) * 0.015) : 0), 0, 0.92),
  };
  raider.userData.combatTarget = { type: 'enemy', object: raider, ref: record };
  combat.enemies.push(record);
  group.add(raider);
  return record;
}
function buildCombatEnemies(group, index, start, rand) {
  for (let i = 0; i < 2; i++) {
    createRaider(group, index, i, start + 118 + i * 76 + rand() * 20,
      rand() < 0.5 ? -1 : 1, CFG.halfWidth + 9 + rand() * 6, rand);
  }
}
function spawnWaveEnemy(i) {
  const side = i % 2 === 0 ? -1 : 1;
  const ahead = 48 + (i % 3) * 17 + Math.random() * 14;
  createRaider(scene, -1, i, state.s + ahead, side,
    CFG.halfWidth + 8 + Math.random() * 7, Math.random, true);
}

function removeLoot(loot) {
  scene.remove(loot.mesh);
  const i = combat.loot.indexOf(loot);
  if (i >= 0) combat.loot.splice(i, 1);
  if (loot.owner?.loot === loot) loot.owner.loot = null;
}
function clearCombatLoot() {
  for (const loot of [...combat.loot]) removeLoot(loot);
}
function removeChunkDummies(index) {
  for (let i = combat.dummies.length - 1; i >= 0; i--) {
    const d = combat.dummies[i];
    if (d.chunk !== index) continue;
    if (d.loot) removeLoot(d.loot);
    combat.dummies.splice(i, 1);
  }
}
function resetDummies() {
  for (const d of combat.dummies) {
    if (d.loot) removeLoot(d.loot);
    d.hp = DUMMY_HP;
    d.dead = false;
    d.fall = 0;
    d.mesh.rotation.x = 0;
    d.mesh.position.y = d.baseY;
  }
}

function removeEnemy(e, keepLoot = false) {
  const i = combat.enemies.indexOf(e);
  if (i >= 0) combat.enemies.splice(i, 1);
  if (e.loot) {
    if (keepLoot) { e.loot.owner = null; e.loot = null; }
    else removeLoot(e.loot);
  }
  e.mesh.parent?.remove(e.mesh);
  if (e.wave && e.coverMesh?.parent) e.coverMesh.parent.remove(e.coverMesh);
}
function removeChunkEnemies(index) {
  for (const e of [...combat.enemies]) if (e.chunk === index) removeEnemy(e);
}
function resetEnemies() {
  for (const e of combat.enemies) {
    if (e.loot) removeLoot(e.loot);
    e.hp = e.maxHp ?? RAIDER_HP;
    e.dead = false;
    e.fall = 0;
    e.mesh.rotation.set(0, Math.atan2(-e.toRoad.x, -e.toRoad.z), 0);
    e.mesh.position.copy(e.spawn);
    e.state = 'patrol';
    e.sense = 0;
    e.los = false;
    e.alert = 0;
    e.fireCooldown = 1.3;
    e.burst = 0;
    e.burstTimer = 0;
  }
}

const LOOT_AMOUNTS = {
  AMMO: (t) => 25 + t * 15,
  HEALTH: (t) => 18 + t * 12,
  ARMOUR: (t) => 18 + t * 12,
  XP: (t) => 30 + t * 25,
};
function lootTier(d) {
  const step = d.wave ? combat.wave : survival.level;
  return clamp(1 + Math.floor(Math.max(0, step - 1) / 2), 1, 3);
}
function chooseLootKind(d) {
  const needs = [];
  if (combat.health < 55) needs.push('HEALTH', 'HEALTH');
  if (combat.armour < 30) needs.push('ARMOUR');
  if (combat.reserve[combat.weapon] < WEAPONS[combat.weapon].mag * 2) needs.push('AMMO', 'AMMO');
  if (d.wave && combat.wave % 3 === 0) needs.push('XP');
  if (!needs.length) needs.push(...LOOT_KINDS, LOOT_KINDS[d.index % LOOT_KINDS.length]);
  return needs[Math.floor(Math.random() * needs.length)];
}
function dropLoot(kind, tier, position, owner = null) {
  if (!combat.enabled) return null;
  const slot = LOOT_KINDS.indexOf(kind);
  const mesh = new THREE.Mesh(dummyGeo.loot, dummyMat.loot[slot]);
  mesh.position.copy(position);
  mesh.position.y += 0.45;
  mesh.scale.setScalar(1 + (tier - 1) * 0.16);
  mesh.userData.combatFx = true;
  scene.add(mesh);
  const loot = {
    mesh, kind, tier, amount: LOOT_AMOUNTS[kind](tier),
    baseY: mesh.position.y, life: 22 + tier * 8, clock: 0, pickupDelay: 1.2,
    chunk: owner?.chunk ?? -1, owner,
  };
  combat.loot.push(loot);
  if (owner) owner.loot = loot;
  return loot;
}
function spawnLoot(d) {
  if (!combat.enabled || d.loot) return null;
  return dropLoot(chooseLootKind(d), lootTier(d), d.mesh.position, d);
}
function collectLoot(loot) {
  if (loot.kind === 'AMMO') addAmmo(-1, loot.amount);
  else if (loot.kind === 'HEALTH') healPlayer(loot.amount);
  else if (loot.kind === 'ARMOUR') addArmour(loot.amount);
  else addXp(loot.amount);
  toast(`LOOT · ${loot.kind} +${Math.round(loot.amount)}`);
  advanceCombatMission('SCAVENGE');
}
function updateCombatLoot(dt) {
  for (let i = combat.loot.length - 1; i >= 0; i--) {
    const loot = combat.loot[i];
    loot.life -= dt;
    loot.clock += dt;
    loot.mesh.rotation.y += dt * 2.2;
    loot.mesh.rotation.x += dt * 0.7;
    loot.mesh.position.y = loot.baseY + Math.sin(loot.clock * 3.2) * 0.10;
    const collected = loot.clock > loot.pickupDelay && actorPosition().distanceTo(loot.mesh.position) < 5.5;
    if (collected) collectLoot(loot);
    if (collected || loot.life <= 0) removeLoot(loot);
  }
}
function updateDummies(dt) {
  for (const d of combat.dummies) {
    if (!d.mesh.parent || !d.dead || d.fall >= 1) continue;
    d.fall = Math.min(1, d.fall + dt * 2.4);
    const eased = 1 - Math.pow(1 - d.fall, 3);
    d.mesh.rotation.x = -Math.PI * 0.48 * eased;
    d.mesh.position.y = d.baseY - 0.06 * eased;
  }
}

/* ---------- weapon effects and firing ---------- */
const combatRaycaster = new THREE.Raycaster();
combatRaycaster.camera = camera;
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const combatFx = { ready: false, group: null, tracers: [], sparks: [], shells: [], flashes: [] };

function ensureCombatFx() {
  if (combatFx.ready) return;
  const group = new THREE.Group();
  group.userData.combatFx = true;
  scene.add(group);
  combatFx.group = group;

  for (let i = 0; i < 24; i++) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 3));
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({
      color: 0xffd08a, transparent: true, opacity: 0.9,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    line.visible = false;
    group.add(line);
    combatFx.tracers.push({ line, life: 0, maxLife: 0.09 });
  }

  const sparkGeo = new THREE.SphereGeometry(0.055, 6, 5);
  for (let i = 0; i < 48; i++) {
    const mesh = new THREE.Mesh(sparkGeo, new THREE.MeshBasicMaterial({
      color: 0xffc46a, transparent: true, opacity: 0.95,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    mesh.visible = false;
    group.add(mesh);
    combatFx.sparks.push({ mesh, life: 0, maxLife: 0.4, vel: new THREE.Vector3() });
  }

  const shellGeo = new THREE.BoxGeometry(0.035, 0.035, 0.09);
  const shellMat = new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.35, metalness: 0.8 });
  for (let i = 0; i < 24; i++) {
    const mesh = new THREE.Mesh(shellGeo, shellMat);
    mesh.visible = false;
    group.add(mesh);
    combatFx.shells.push({ mesh, life: 0, maxLife: 0.8, vel: new THREE.Vector3(), spin: new THREE.Vector3() });
  }

  const flashGeo = new THREE.SphereGeometry(0.22, 8, 6);
  for (let i = 0; i < 12; i++) {
    const mesh = new THREE.Mesh(flashGeo, new THREE.MeshBasicMaterial({
      color: 0xffe4a3, transparent: true, opacity: 1,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    mesh.visible = false;
    group.add(mesh);
    combatFx.flashes.push({ mesh, life: 0, maxLife: 0.06 });
  }
  combatFx.ready = true;
}

function takeFx(pool) { return pool.find((p) => p.life <= 0) || pool[0]; }

function spawnTracer(from, to, color = 0xffd08a) {
  ensureCombatFx();
  const fx = takeFx(combatFx.tracers);
  fx.line.material.color.setHex(color);
  const pos = fx.line.geometry.attributes.position;
  pos.setXYZ(0, from.x, from.y, from.z);
  pos.setXYZ(1, to.x, to.y, to.z);
  pos.needsUpdate = true;
  fx.line.geometry.computeBoundingSphere();
  fx.line.material.opacity = 0.9;
  fx.line.visible = true;
  fx.life = fx.maxLife;
}

function spawnMuzzleFlash(pos) {
  ensureCombatFx();
  const fx = takeFx(combatFx.flashes);
  fx.mesh.position.copy(pos);
  fx.mesh.scale.setScalar(0.8 + Math.random() * 0.6);
  fx.mesh.material.opacity = 1;
  fx.mesh.visible = true;
  fx.life = fx.maxLife;
}

function spawnSparks(point, count = 6) {
  ensureCombatFx();
  for (let i = 0; i < count; i++) {
    const fx = takeFx(combatFx.sparks);
    fx.mesh.position.copy(point);
    fx.mesh.material.opacity = 0.95;
    fx.mesh.scale.setScalar(0.7 + Math.random() * 0.8);
    fx.mesh.visible = true;
    fx.life = fx.maxLife;
    fx.vel.set(
      (Math.random() - 0.5) * 5,
      Math.random() * 3.2,
      (Math.random() - 0.5) * 5
    );
  }
}

function spawnShell(pos, dir, heavy = false) {
  ensureCombatFx();
  const fx = takeFx(combatFx.shells);
  const right = new THREE.Vector3().crossVectors(dir, WORLD_UP).normalize();
  if (right.lengthSq() < 0.001) right.set(1, 0, 0);
  fx.mesh.position.copy(pos).addScaledVector(right, (Math.random() - 0.5) * 0.22);
  fx.mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
  fx.mesh.visible = true;
  fx.mesh.scale.setScalar(heavy ? 1.25 : 1);
  fx.life = fx.maxLife;
  fx.vel.copy(right).multiplyScalar((Math.random() < 0.5 ? -1 : 1) * (1.4 + Math.random() * 1.6))
    .addScaledVector(dir, -0.6);
  fx.vel.y = 1.8 + Math.random() * 1.4;
  fx.spin.set(Math.random() * 14 + 4, Math.random() * 14 + 4, Math.random() * 14 + 4);
}

function clearCombatFx() {
  if (!combatFx.ready) return;
  for (const pool of [combatFx.tracers, combatFx.sparks, combatFx.shells, combatFx.flashes]) {
    for (const fx of pool) { fx.life = 0; fx.mesh ? (fx.mesh.visible = false) : (fx.line.visible = false); }
  }
}

function updateCombatFx(dt) {
  if (!combatFx.ready) return;
  for (const fx of combatFx.tracers) {
    if (fx.life <= 0) continue;
    fx.life -= dt;
    fx.line.material.opacity = 0.9 * clamp(fx.life / fx.maxLife, 0, 1);
    if (fx.life <= 0) fx.line.visible = false;
  }
  for (const fx of combatFx.sparks) {
    if (fx.life <= 0) continue;
    fx.life -= dt;
    fx.vel.y -= 9.5 * dt;
    fx.mesh.position.addScaledVector(fx.vel, dt);
    fx.mesh.material.opacity = 0.95 * clamp(fx.life / fx.maxLife, 0, 1);
    fx.mesh.scale.setScalar(0.35 + 0.65 * clamp(fx.life / fx.maxLife, 0, 1));
    if (fx.life <= 0) fx.mesh.visible = false;
  }
  for (const fx of combatFx.shells) {
    if (fx.life <= 0) continue;
    fx.life -= dt;
    fx.vel.y -= 11 * dt;
    fx.mesh.position.addScaledVector(fx.vel, dt);
    fx.mesh.rotation.x += fx.spin.x * dt;
    fx.mesh.rotation.y += fx.spin.y * dt;
    fx.mesh.rotation.z += fx.spin.z * dt;
    if (fx.mesh.position.y < 0.06) {
      fx.mesh.position.y = 0.06;
      fx.vel.y = Math.abs(fx.vel.y) * 0.28;
      fx.vel.x *= 0.72; fx.vel.z *= 0.72;
    }
    if (fx.life <= 0) fx.mesh.visible = false;
  }
  for (const fx of combatFx.flashes) {
    if (fx.life <= 0) continue;
    fx.life -= dt;
    fx.mesh.scale.multiplyScalar(1 + dt * 4);
    fx.mesh.material.opacity = clamp(fx.life / fx.maxLife, 0, 1);
    if (fx.life <= 0) fx.mesh.visible = false;
  }
}

function isIgnoredCombatObject(obj) {
  let o = obj;
  while (o) {
    if (cars.includes(o) || o === sky || o === cloudsMesh || o === moon || o === sun || o === beacon) return true;
    if (o.isSprite) return true;
    if (o.userData?.combatFx) return true;
    o = o.parent;
  }
  return false;
}
function isDescendant(obj, ancestor) {
  let o = obj;
  while (o) { if (o === ancestor) return true; o = o.parent; }
  return false;
}
function combatRaycast(origin, dir, far, allow = null, ignore = null) {
  combatRaycaster.near = 0.15;
  combatRaycaster.far = far;
  combatRaycaster.set(origin, dir);
  const hits = combatRaycaster.intersectObjects(scene.children, true);
  for (const hit of hits) {
    if (ignore && isDescendant(hit.object, ignore)) continue;
    if (allow && isDescendant(hit.object, allow)) return hit;
    if (!isIgnoredCombatObject(hit.object)) return hit;
  }
  return null;
}

function muzzlePosition() {
  if (walkerState.active) {
    const h = walkerState.yaw;
    const f = new THREE.Vector3(-Math.sin(h), 0, -Math.cos(h));
    const r = new THREE.Vector3(Math.cos(h), 0, -Math.sin(h));
    return walker.position.clone()
      .addScaledVector(f, 0.55)
      .addScaledVector(r, 0.22)
      .add(new THREE.Vector3(0, 1.25, 0));
  }
  const spec = car.userData.spec;
  const h = headingAt(state.s) + state.yaw;
  const forward = new THREE.Vector3(-Math.sin(h), 0, -Math.cos(h));
  const right = new THREE.Vector3(Math.cos(h), 0, -Math.sin(h));
  const nose = Math.abs(spec.nose ?? spec.length * 0.5) + 0.28;
  const side = spec.kind === 'bike' ? 0 : spec.width * 0.32;
  return car.position.clone()
    .addScaledVector(forward, nose)
    .addScaledVector(right, side)
    .add(new THREE.Vector3(0, spec.kind === 'bike' ? 1.25 : spec.roofY * 0.72, 0));
}

function targetPoint(t) {
  const p = new THREE.Vector3();
  t.object.getWorldPosition(p);
  const aimY = t.object.userData.combatAimY ?? (t.object.userData.length > 5 ? 1.55 : 1.05);
  p.y += aimY;
  return p;
}
function combatTargets() {
  const out = [];
  if (traffic.enabled) {
    for (const v of traffic.vehicles) {
      if (v.mesh.userData.combatTarget) out.push(v.mesh.userData.combatTarget);
    }
  }
  for (const d of combat.dummies) {
    if (!d.dead && d.mesh.parent && d.mesh.userData.combatTarget) {
      out.push(d.mesh.userData.combatTarget);
    }
  }
  for (const e of combat.enemies) {
    if (!e.dead && e.mesh.parent && e.mesh.userData.combatTarget) {
      out.push(e.mesh.userData.combatTarget);
    }
  }
  return out;
}
function nearestCombatTarget() {
  const range = WEAPONS[combat.weapon].range;
  const from = muzzlePosition();
  const h = actorHeading();
  const facing = new THREE.Vector3(-Math.sin(h), 0, -Math.cos(h));
  let best = null;
  let bestScore = Infinity;
  for (const t of combatTargets()) {
    const p = targetPoint(t);
    const delta = p.clone().sub(from);
    const dist = delta.length();
    const score = dist - (t.type === 'enemy' ? 20 : 0);
    if (dist < 4 || dist > range) continue;
    const dir = delta.clone().normalize();
    if (dir.dot(facing) < 0.05) continue;
    const hit = combatRaycast(from, dir, Math.max(0.5, dist - 0.6), t.object);
    if (hit && !isDescendant(hit.object, t.object)) continue;
    if (score < bestScore) { bestScore = score; best = { ...t, dist }; }
  }
  return best;
}

function applySpread(dir, spread) {
  if (spread <= 0) return dir;
  const right = new THREE.Vector3().crossVectors(dir, WORLD_UP).normalize();
  if (right.lengthSq() < 0.001) right.set(1, 0, 0);
  const up = new THREE.Vector3().crossVectors(right, dir).normalize();
  dir.addScaledVector(right, (Math.random() - 0.5) * spread)
    .addScaledVector(up, (Math.random() - 0.5) * spread)
    .normalize();
  return dir;
}

function applyCombatHit(hit, damage, point) {
  const zone = hit.object.userData?.combatZone || 'body';
  const multiplier = zone === 'head' ? 2.0 : zone === 'legs' ? 0.65 : 1.0;
  const dealt = damage * multiplier;
  let o = hit.object;
  while (o) {
    const t = o.userData?.combatTarget;
    if (t) {
      if (t.type === 'dummy') hitDummy(t.ref, dealt, zone, point);
      else if (t.type === 'enemy') hitEnemy(t.ref, dealt, zone, point);
      else if (t.type === 'traffic') {
        t.ref.combatHp = Math.max(0, (t.ref.combatHp ?? 100) - dealt);
        showDamageNumber(point, dealt, zone);
        if (t.ref.combatHp <= 0 && !t.ref.combatWrecked) {
          t.ref.combatWrecked = true;
          toast('TRAFFIC DISABLED');
        }
      }
      showHitMarker(zone, dealt);
      if (typeof o.userData.combatDamage === 'function') o.userData.combatDamage(dealt, point, zone);
      return true;
    }
    o = o.parent;
  }
  return false;
}

function ensureShotBuffer() {
  if (audio.shotBuf) return;
  const len = Math.floor(audio.ctx.sampleRate * 0.09);
  const buf = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  audio.shotBuf = buf;
}
function playGunshot(name) {
  if (!audio || state.muted) return;
  const ctx = audio.ctx;
  const now = ctx.currentTime;
  ensureShotBuffer();
  const loud = name === 'RIFLE' ? 0.17 : name === 'SMG' ? 0.10 : 0.13;
  const osc = ctx.createOscillator();
  osc.type = 'square';
  osc.frequency.setValueAtTime(name === 'RIFLE' ? 185 : 150, now);
  osc.frequency.exponentialRampToValueAtTime(52, now + 0.07);
  const og = ctx.createGain();
  og.gain.setValueAtTime(loud, now);
  og.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
  osc.connect(og); og.connect(audio.master);
  osc.start(now); osc.stop(now + 0.10);

  const noise = ctx.createBufferSource();
  noise.buffer = audio.shotBuf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'highpass'; filter.frequency.value = 700;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(loud * 0.85, now);
  ng.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
  noise.connect(filter); filter.connect(ng); ng.connect(audio.master);
  noise.start(now); noise.stop(now + 0.09);
}

function worldToScreen(point) {
  const p = point.clone().project(camera);
  if (p.z > 1 || Math.abs(p.x) > 1.2 || Math.abs(p.y) > 1.2) return null;
  return {
    x: (p.x * 0.5 + 0.5) * window.innerWidth,
    y: (-p.y * 0.5 + 0.5) * window.innerHeight,
  };
}
function showDamageNumber(point, amount, zone) {
  if (!combat.enabled) return;
  const at = worldToScreen(point);
  if (!at) return;
  const el = document.createElement('div');
  el.className = `damage-number ${zone}`;
  el.textContent = `-${Math.round(amount)}`;
  el.style.left = `${at.x + (Math.random() - 0.5) * 22}px`;
  el.style.top = `${at.y + (Math.random() - 0.5) * 14}px`;
  $('damage-numbers').appendChild(el);
  setTimeout(() => el.remove(), 900);
}
function playHitSound(zone) {
  if (!audio || state.muted) return;
  const ctx = audio.ctx;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(zone === 'head' ? 1250 : 880, now);
  osc.frequency.exponentialRampToValueAtTime(zone === 'head' ? 700 : 520, now + 0.06);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.10, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
  osc.connect(gain); gain.connect(audio.master);
  osc.start(now); osc.stop(now + 0.10);
}
function showHitMarker(zone, amount) {
  if (!combat.enabled) return;
  const el = $('hit-marker');
  const critical = zone === 'head' || amount >= 45;
  el.textContent = critical ? 'CRITICAL' : 'HIT';
  el.classList.toggle('critical', critical);
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  playHitSound(zone);
}
function hitDummy(d, dealt, zone, point) {
  if (d.dead) return;
  showDamageNumber(point, dealt, zone);
  d.hp = Math.max(0, d.hp - dealt);
  if (d.hp <= 0) {
    d.dead = true;
    d.fall = 0;
    combat.kills++;
    trackKill();
    spawnLoot(d);
    addXp(18);
    toast('TARGET DOWN · SUPPLIES DROPPED');
  }
}
function hitEnemy(e, dealt, zone, point) {
  if (e.dead) return;
  showDamageNumber(point, dealt, zone);
  e.hp = Math.max(0, e.hp - dealt);
  e.alert = 8;
  const headshot = zone === 'head';
  const killed = e.hp <= 0;
  if (killed) {
    e.dead = true;
    e.fall = 0;
    e.burst = 0;
    combat.kills++;
    trackKill();
    if (e.wave) combat.waveKills++;
    spawnLoot(e);
    addXp(32);
    toast('RAIDER DOWN · SUPPLIES DROPPED');
  }
  if (headshot) advanceCombatMission('HEADSHOT');
  if (killed) advanceCombatMission('PURGE');
}

function fireWeapon(target = null) {
  if (!combat.enabled || combat.reloading || combat.fireCooldown > 0) return false;
  const w = WEAPONS[combat.weapon];
  if (combat.ammo[combat.weapon] <= 0) { startReload(); return false; }

  combat.ammo[combat.weapon]--;
  combat.fireCooldown = 60 / w.rpm;
  const muzzle = muzzlePosition();
  const dir = new THREE.Vector3();
  let hit = null;
  if (target) {
    dir.copy(targetPoint(target)).sub(muzzle).normalize();
    applySpread(dir, w.spread * (combat.aiming ? 0.45 : 1));
    hit = combatRaycast(muzzle, dir, w.range, target.object);
  } else {
    camera.getWorldDirection(dir);
    applySpread(dir, w.spread * (combat.aiming ? 0.40 : 1));
    hit = combatRaycast(camera.position, dir, w.range);
  }
  const end = hit
    ? hit.point.clone()
    : dir.clone().multiplyScalar(w.range).add(target ? muzzle : camera.position);

  spawnTracer(muzzle, end);
  spawnMuzzleFlash(muzzle);
  spawnShell(muzzle, dir, w.name === 'RIFLE');
  if (hit) {
    spawnSparks(hit.point, w.name === 'RIFLE' ? 10 : 6);
    applyCombatHit(hit, w.damage * (1 + 0.22 * (openworld.data?.gear.weapon || 0)), hit.point);
  }
  playGunshot(w.name);
  state.shake = Math.min(1, state.shake + (w.name === 'RIFLE' ? 0.12 : w.name === 'SMG' ? 0.055 : 0.075));
  if (combat.ammo[combat.weapon] === 0) startReload();
  syncCombatUI();
  return true;
}

function updateTargetMarker() {
  const marker = $('target-marker');
  if (!combat.enabled || !combat.target) { marker.classList.remove('active'); return; }
  const p = targetPoint(combat.target).project(camera);
  if (p.z > 1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1) {
    marker.classList.remove('active');
    return;
  }
  marker.style.left = `${(p.x * 0.5 + 0.5) * window.innerWidth}px`;
  marker.style.top = `${(-p.y * 0.5 + 0.5) * window.innerHeight}px`;
  marker.classList.add('active');
}

/* ---------- hostile raider AI ---------- */
function enemyEye(e) {
  return e.mesh.position.clone().add(new THREE.Vector3(0, 1.62, 0));
}
function enemyMuzzle(e) {
  const rot = e.mesh.rotation.y;
  const forward = new THREE.Vector3(-Math.sin(rot), 0, -Math.cos(rot));
  return e.mesh.position.clone()
    .addScaledVector(forward, 0.62)
    .add(new THREE.Vector3(0, 1.15, 0));
}
function enemyHasLOS(e) {
  const from = enemyEye(e);
  const to = actorPosition().clone();
  to.y += walkerState.active ? 1.3 : 1.0;
  const delta = to.clone().sub(from);
  const dist = delta.length();
  if (dist < 1 || dist > 115) return false;
  const hit = combatRaycast(from, delta.clone().normalize(), dist - 0.6,
    walkerState.active ? walker : car, e.mesh);
  return !!hit;
}
function damageDirFrom(from) {
  const h = actorHeading();
  const forward = new THREE.Vector3(-Math.sin(h), 0, -Math.cos(h));
  const right = new THREE.Vector3(Math.cos(h), 0, -Math.sin(h));
  const incoming = actorPosition().clone().sub(from).setY(0).normalize();
  const f = incoming.dot(forward);
  const r = incoming.dot(right);
  if (Math.abs(f) >= Math.abs(r)) return f < 0 ? 'front' : 'rear';
  return r < 0 ? 'right' : 'left';
}
function playEnemyShot() {
  if (!audio || state.muted) return;
  ensureShotBuffer();
  const ctx = audio.ctx;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'square';
  osc.frequency.setValueAtTime(120, now);
  osc.frequency.exponentialRampToValueAtTime(45, now + 0.06);
  const og = ctx.createGain();
  og.gain.setValueAtTime(0.05, now);
  og.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
  osc.connect(og); og.connect(audio.master);
  osc.start(now); osc.stop(now + 0.09);

  const noise = ctx.createBufferSource();
  noise.buffer = audio.shotBuf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'highpass'; filter.frequency.value = 520;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.035, now);
  ng.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
  noise.connect(filter); filter.connect(ng); ng.connect(audio.master);
  noise.start(now); noise.stop(now + 0.07);
}
function enemyShoot(e) {
  const from = enemyMuzzle(e);
  const to = actorPosition().clone();
  to.y += walkerState.active ? 1.3 : 1.05;
  const delta = to.clone().sub(from);
  const dist = delta.length();
  const speedPenalty = walkerState.active ? 0 : Math.min(0.22, Math.abs(state.speed) * 0.0018);
  const coverPenalty = e.state === 'cover' ? 0.08 : 0;
  const chance = clamp(e.accuracy - dist * 0.0025 - speedPenalty - coverPenalty, 0.18, 0.82);
  const hits = Math.random() < chance;
  const end = hits ? to.clone() : to.clone().add(new THREE.Vector3(
    (Math.random() - 0.5) * 4.5,
    (Math.random() - 0.5) * 2.6,
    (Math.random() - 0.5) * 4.5
  ));
  spawnTracer(from, end, 0xff6a4a);
  spawnMuzzleFlash(from);
  playEnemyShot();
  if (hits) {
    spawnSparks(to, 5);
    const base = survival.active && !combat.sandbox ? 3 : 5;
    damagePlayer(base + Math.round(e.accuracy * 4) + (e.index === 1 ? 1 : 0), damageDirFrom(from));
  }
  state.shake = Math.min(1, state.shake + 0.02);
}
function faceToward(e, point) {
  const dx = point.x - e.mesh.position.x;
  const dz = point.z - e.mesh.position.z;
  if (dx * dx + dz * dz > 0.04) e.mesh.rotation.y = Math.atan2(-dx, -dz);
}
function moveEnemy(e, target, speed, dt) {
  const p = e.mesh.position;
  const delta = target.clone().sub(p);
  delta.y = 0;
  const dist = delta.length();
  if (dist > 0.25) p.addScaledVector(delta.normalize(), Math.min(dist, speed * dt));
  const homeDelta = p.clone().sub(e.home);
  homeDelta.y = 0;
  if (homeDelta.length() > 26) {
    homeDelta.setLength(26);
    p.x = e.home.x + homeDelta.x;
    p.z = e.home.z + homeDelta.z;
  }
  p.y = groundY(p.x, p.z, e.roadY, e.d);
}
function updateEnemies(dt) {
  for (const e of combat.enemies) {
    if (!e.mesh.parent) continue;
    if (e.dead) {
      if (e.fall < 1) {
        e.fall = Math.min(1, e.fall + dt * 2.4);
        const eased = 1 - Math.pow(1 - e.fall, 3);
        e.mesh.rotation.x = -Math.PI * 0.48 * eased;
        e.mesh.position.y = e.baseY - 0.06 * eased;
      }
      continue;
    }

    e.sense -= dt;
    e.fireCooldown = Math.max(0, e.fireCooldown - dt);
    e.alert = Math.max(0, e.alert - dt);
    const dist = e.mesh.position.distanceTo(actorPosition());
    if (e.sense <= 0) {
      e.los = dist < 115 && enemyHasLOS(e);
      e.sense = 0.18 + Math.random() * 0.12;
    }

    const engaged = dist < 95 && (e.los || e.alert > 0);
    if (!engaged) {
      e.state = 'patrol';
      e.burst = 0;
      e.patrolPhase += dt * 0.55;
      const patrol = e.home.clone().add(new THREE.Vector3(
        Math.cos(e.patrolPhase) * 2.8, 0, Math.sin(e.patrolPhase) * 2.8
      ));
      moveEnemy(e, patrol, 1.5, dt);
      faceToward(e, patrol);
      continue;
    }

    e.alert = 7;
    if (dist < 13 || !e.los || dist > 48) {
      e.state = 'chase';
      moveEnemy(e, actorPosition(), e.speed, dt);
      faceToward(e, actorPosition());
    } else {
      e.state = 'cover';
      moveEnemy(e, e.coverStand, 2.2, dt);
      faceToward(e, actorPosition());
    }

    if (e.los && dist < 90 && combat.respawnGrace <= 0) {
      if (e.burst > 0) {
        e.burstTimer -= dt;
        if (e.burstTimer <= 0) {
          enemyShoot(e);
          e.burst--;
          e.burstTimer = 0.16;
          if (e.burst <= 0) e.fireCooldown = 1.5 + Math.random() * 0.8;
        }
      } else if (e.fireCooldown <= 0) {
        e.burst = 2;
        e.burstTimer = 0;
      }
    } else {
      e.burst = 0;
    }
  }
}

/* ---------- escalating waves ---------- */
function activeWaveEnemies() {
  return combat.enemies.filter((e) => e.wave && !e.dead && e.mesh.parent);
}
function startWave() {
  combat.wave++;
  combat.bestWave = Math.max(combat.bestWave, combat.wave);
  combat.waveActive = true;
  combat.waveKills = 0;
  combat.waveQuota = Math.min(6, 2 + Math.floor((combat.wave + survival.level - 1) / 2));
  if (survival.active && !combat.sandbox) combat.waveQuota = Math.min(4, combat.waveQuota);
  for (let i = 0; i < combat.waveQuota; i++) spawnWaveEnemy(i);
  toast(`WAVE ${combat.wave} · ${combat.waveQuota} RAIDERS`);
  syncCombatUI();
}
function finishWave() {
  for (const e of [...combat.enemies]) if (e.wave && e.dead) removeEnemy(e, true);
  combat.waveActive = false;
  combat.waveTimer = 6 + Math.min(4, combat.wave * 0.4);
  const bonus = 25 + combat.wave * 15;
  addXp(bonus);
  trackWave();
  const h = headingAt(state.s) + state.yaw;
  const forward = new THREE.Vector3(-Math.sin(h), 0, -Math.cos(h));
  const pos = actorPosition().clone().addScaledVector(forward, 8.5);
  dropLoot(combat.wave % 2 === 0 ? 'ARMOUR' : 'HEALTH',
    clamp(1 + Math.floor(combat.wave / 2), 1, 3), pos);
  toast(`WAVE ${combat.wave} CLEAR · +${bonus} XP`);
  advanceCombatMission('WAVE');
  syncCombatUI();
}
function updateWaves(dt) {
  if (!combat.enabled || !state.running) return;
  for (const e of [...combat.enemies]) {
    if (!e.wave || e.dead || !e.mesh.parent) continue;
    if (e.mesh.position.distanceTo(actorPosition()) > 220) removeEnemy(e, true);
  }
  if (!combat.waveActive) {
    combat.waveTimer -= dt;
    if (combat.waveTimer <= 0) startWave();
    return;
  }
  const active = activeWaveEnemies().length;
  const missing = combat.waveQuota - combat.waveKills - active;
  for (let i = 0; i < missing; i++) {
    spawnWaveEnemy(combat.waveKills + active + i);
  }
  if (combat.waveKills >= combat.waveQuota) finishWave();
}

function updateCombat(dt) {
  if (!combat.enabled || combat.dead) return;
  combat.respawnGrace = Math.max(0, combat.respawnGrace - dt);
  updateCombatMission(dt);
  combat.fireCooldown = Math.max(0, combat.fireCooldown - dt);
  if (combat.reloading) {
    combat.reloadTimer -= dt;
    if (combat.reloadTimer <= 0) finishReload();
  }

  if (combat.autoFire) {
    combat.target = nearestCombatTarget();
    if (combat.target) fireWeapon(combat.target);
  } else if (combat.firing || combat.aiming) {
    combat.target = nearestCombatTarget();
    if (combat.firing) fireWeapon(null);
  } else {
    combat.target = null;
  }

  updateTargetMarker();
  updateWaves(dt);
  updateDummies(dt);
  updateEnemies(dt);
  const wave = $('wave-val');
  if (wave) wave.textContent = combat.wave;
  const hostiles = $('hostiles-val');
  if (hostiles) hostiles.textContent = combat.enemies.filter((e) => !e.dead && e.mesh.parent).length;
  updateCombatLoot(dt);
  updateCombatFx(dt);
  if (combat.damageTimer > 0) {
    combat.damageTimer -= dt;
    if (combat.damageTimer <= 0) {
      combat.damageDir = '';
      $('damage-dir').classList.remove('show');
    }
  }
}

function missionText(m) {
  if (!m) return 'Drive to the beacon.';
  const left = Math.max(0, m.targetS - state.s);
  switch (m.kind) {
    case 'REACH': return `Reach the beacon · ${(left / 1000).toFixed(2)} km left.`;
    case 'RACE': return `Clear the glowing gates · ${m.got}/${m.need} checked.`;
    case 'COLLECT': return `Collect roadside supplies · ${m.got}/${m.need}.`;
    case 'FUEL RUN': return `Find fuel cans before they run out · ${m.got}/${m.need}.`;
    case 'CHASE': return `Stay close to the convoy car · ${Math.round(m.progress * 100)}% complete.`;
    case 'ENDURANCE': return `Keep the vehicle above 15% · ${(left / 1000).toFixed(2)} km left.`;
    case 'CLEAN DRIVE': return `Reach the marker without impacts · ${(left / 1000).toFixed(2)} km left.`;
    default: return `Complete a long haul · ${(left / 1000).toFixed(2)} km left.`;
  }
}
function missionExtra(m) {
  if (!m) return '';
  if (m.kind === 'RACE') {
    const gap = racing.rival ? Math.round(racing.gap) : 0;
    return `${m.elapsed.toFixed(1)}s · ${m.missed || 0} missed · RIVAL ${gap >= 0 ? '+' : ''}${gap}m`;
  }
  if (m.kind === 'CHASE') return `GAP ${Math.max(0, Math.round(racing.gap))}m · STAY UNDER 70m`;
  if (m.kind === 'CLEAN DRIVE') return `IMPACTS ${state.collisions}`;
  if (m.kind === 'REACH' || m.kind === 'ENDURANCE' || m.kind === 'LONG HAUL') {
    return `${(Math.max(0, m.targetS - state.s) / 1000).toFixed(2)} KM TO GO`;
  }
  return 'ROADSIDE PICKUPS MARKED ON MAP';
}
function newMission(forceKind = null) {
  clearRace();
  const level = survival.level;
  const step = survival.missionStep++;
  const kind = forceKind || MISSION_KINDS[step % MISSION_KINDS.length];
  const distance = kind === 'RACE' ? 1500 + level * 220
    : kind === 'CHASE' ? 900 + level * 120
      : 520 + level * 170 + (step % 3) * 140;
  survival.mission = {
    kind, startS: state.s, targetS: state.s + distance,
    need: kind === 'COLLECT' ? 3 : kind === 'FUEL RUN' ? 2
      : kind === 'RACE' ? 5 + Math.min(3, Math.floor(level / 3)) : 0,
    got: 0, progress: 0, xp: 80 + level * 25 + step * 10,
    elapsed: 0, missed: 0, duration: kind === 'CHASE' ? 32 + level * 3 : 0,
  };
  if (kind === 'RACE') setupRaceMission(survival.mission);
  if (kind === 'CHASE') setupChaseMission(survival.mission);
  if (survival.active) toast(`NEW MISSION · ${kind}`);
  syncSurvivalUI();
}
function completeMission() {
  const m = survival.mission;
  const speedBonus = m.kind === 'RACE' ? Math.max(0, 140 - m.elapsed * 6) : 0;
  const cleanBonus = m.kind === 'CLEAN DRIVE' && state.collisions === 0 ? 90 : 0;
  const reward = Math.round(m.xp + speedBonus + cleanBonus);
  clearRace();
  addXp(reward);
  trackMission(m.kind);
  survival.fuel = Math.min(survival.maxFuel, survival.fuel + 22);
  survival.condition = Math.min(100, survival.condition + 12);
  toast(`MISSION COMPLETE · +${reward} XP`);
  state.collisions = 0;
  newMission();
}

function makePickup(type) {
  const g = new THREE.Group();
  if (type === 'fuel') {
    const can = roundedBox(0.46, 0.62, 0.28, 0.07, pickupMats.fuel);
    can.position.y = 0.32;
    g.add(can);
    const handle = tubeBetween(
      new THREE.Vector3(-0.12, 0.66, 0), new THREE.Vector3(0.12, 0.66, 0), 0.035, pickupMats.metal, 8
    );
    g.add(handle);
    const spout = roundedBox(0.16, 0.12, 0.14, 0.03, pickupMats.metal);
    spout.position.set(0.19, 0.52, 0);
    g.add(spout);
  } else if (type === 'repair') {
    const box = roundedBox(0.62, 0.38, 0.38, 0.07, pickupMats.repair);
    box.position.y = 0.20;
    g.add(box);
    const bandA = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.40, 0.40), pickupMats.dark);
    bandA.position.y = 0.20;
    g.add(bandA);
    const bandB = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.14, 0.40), pickupMats.dark);
    bandB.position.y = 0.20;
    g.add(bandB);
  } else {
    const crate = roundedBox(0.56, 0.52, 0.52, 0.05, pickupMats.supply);
    crate.position.y = 0.28;
    g.add(crate);
    for (const z of [-0.20, 0.20]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.055, 0.08), pickupMats.dark);
      strap.position.set(0, 0.28, z);
      g.add(strap);
    }
  }
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.035, 6, 22), glowMats[type]);
  halo.rotation.x = Math.PI / 2;
  halo.position.y = -0.14;
  g.add(halo);
  g.userData.halo = halo;
  return g;
}

function buildPickupChunk(index) {
  const group = new THREE.Group();
  const items = [];
  const rand = mulberry(index * 104729 + 917 + hashSeed(worldSeed));
  const count = 2 + (rand() < 0.4 ? 1 : 0);
  for (let i = 0; i < count; i++) {
    const s = index * CFG.chunkLength + 24 + rand() * (CFG.chunkLength - 48);
    const side = rand() < 0.5 ? -1 : 1;
    const d = CFG.halfWidth - 0.5 + rand() * 7.5;
    const p = sidePoint(s, side, d);
    p.y = groundY(p.x, p.z, p.y, d) + 0.55;
    const type = ['fuel', 'repair', 'supply'][Math.floor(rand() * 3)];
    const mesh = makePickup(type);
    mesh.position.copy(p);
    group.add(mesh);
    items.push({ mesh, s, side, d, type, collected: false, baseY: p.y });
  }
  scene.add(group);
  return { group, items };
}
function disposePickupChunk(chunk) {
  scene.remove(chunk.group);
  chunk.group.traverse((o) => {
    if (o.isMesh && o.geometry) o.geometry.dispose();
  });
}
function ensurePickups(s) {
  if (!survival.active) return;
  const current = Math.floor(s / CFG.chunkLength);
  for (let i = current - 1; i <= current + 2; i++) {
    if (!survival.pickupChunks.has(i)) survival.pickupChunks.set(i, buildPickupChunk(i));
  }
  for (const [i, chunk] of survival.pickupChunks) {
    if (i < current - 2 || i > current + 3) {
      disposePickupChunk(chunk);
      survival.pickupChunks.delete(i);
    }
  }
}
function clearPickups() {
  for (const chunk of survival.pickupChunks.values()) disposePickupChunk(chunk);
  survival.pickupChunks.clear();
}

/* A tall floating ring marks the mission destination in the 3D world. */
const beacon = new THREE.Group();
{
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(2.3, 0.12, 8, 34),
    new THREE.MeshBasicMaterial({ color: 0xffcf79, transparent: true, opacity: 0.82 })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.35;
  beacon.add(ring);
  const column = new THREE.Mesh(
    new THREE.CylinderGeometry(0.10, 0.10, 9, 8),
    new THREE.MeshBasicMaterial({ color: 0xffcf79, transparent: true, opacity: 0.22, depthWrite: false })
  );
  column.position.y = 4.5;
  beacon.add(column);
  beacon.userData.ring = ring;
  beacon.visible = false;
  scene.add(beacon);
}
function placeBeacon(s) {
  if (!survival.active || !survival.mission) { beacon.visible = false; return; }
  const m = survival.mission;
  let target = s;
  if (m.kind === 'COLLECT' || m.kind === 'FUEL RUN') {
    const wanted = m.kind === 'FUEL RUN' ? 'fuel' : 'supply';
    let nearest = null;
    let best = Infinity;
    for (const chunk of survival.pickupChunks.values()) {
      for (const item of chunk.items) {
        if (item.collected || item.type !== wanted) continue;
        const delta = Math.abs(item.s - state.s);
        if (delta < best) { best = delta; nearest = item; }
      }
    }
    if (nearest) target = nearest.s;
  }
  const p = centerAt(target);
  beacon.position.set(p.x, p.y + 0.4, p.z);
  beacon.visible = true;
  beacon.userData.ring.rotation.z += 0.015;
}

function collectPickup(item) {
  const info = PICKUP_INFO[item.type];
  let bonus = '';
  if (item.type === 'fuel') {
    survival.fuel = Math.min(survival.maxFuel, survival.fuel + 30);
    bonus = ' · FUEL +30';
  } else if (item.type === 'repair') {
    survival.condition = Math.min(100, survival.condition + 32);
    bonus = ' · CONDITION +32';
  } else {
    survival.condition = Math.min(100, survival.condition + 8);
    addXp(18);
    bonus = ' · XP +18';
  }
  toast(`${info.label} FOUND${bonus}`);
  addXp(10);
  const m = survival.mission;
  if (m && ((m.kind === 'COLLECT' && item.type === 'supply') ||
            (m.kind === 'FUEL RUN' && item.type === 'fuel'))) {
    m.got++;
    m.progress = m.got / m.need;
    if (m.got >= m.need) completeMission();
  }
}

function updatePickups(dt) {
  const t = performance.now() * 0.002;
  for (const chunk of survival.pickupChunks.values()) {
    for (const item of chunk.items) {
      if (item.collected) continue;
      item.mesh.rotation.y += dt * 0.9;
      item.mesh.position.y = item.baseY + Math.sin(t + item.s * 0.01) * 0.08;
      if (Math.abs(state.s - item.s) < 12 && Math.abs(state.t - item.side * item.d) < 12) {
        item.collected = true;
        item.mesh.visible = false;
        collectPickup(item);
      }
    }
  }
}
function updateMission(dt) {
  const m = survival.mission;
  if (!m) return;
  if (m.kind === 'RACE') {
    updateRaceMission(dt, m);
  } else if (m.kind === 'CHASE') {
    updateChaseMission(dt, m);
  } else if (m.kind === 'REACH' || m.kind === 'ENDURANCE' || m.kind === 'LONG HAUL' || m.kind === 'CLEAN DRIVE') {
    m.progress = clamp((state.s - m.startS) / (m.targetS - m.startS), 0, 1);
    if (state.s >= m.targetS) {
      if (m.kind === 'ENDURANCE' && survival.condition < 15) {
        m.targetS += 350;
        toast('CONDITION TOO LOW · NEW WAYPOINT');
      } else {
        completeMission();
        return;
      }
    }
  }
  placeBeacon(m.targetS);
}
function updateSurvival(dt) {
  if (!survival.active) return;
  const spec = car.userData.spec;
  const speedAbs = Math.abs(state.speed);
  if (!walkerState.active) {
    const load = clamp(Math.abs(state.throttle || 0), 0, 1);
    const burn = (0.045 + load * 0.09 + (speedAbs / spec.maxSpeed) * 0.07) * dt *
      (spec.kind === 'bus' ? 1.2 : 1);
    survival.fuel = clamp(survival.fuel - burn, 0, survival.maxFuel);
    if (state.offroad && speedAbs > 2) {
      const toughness = spec.style === 'suv' ? 0.55 : spec.kind === 'bike' ? 1.2 : 1;
      const grip = Math.max(0.5, 1 - 0.16 * (openworld.data?.gear.tyres || 0));
      survival.condition = clamp(
        survival.condition - dt * (0.22 + speedAbs * 0.014) * toughness * grip, 0, 100
      );
    }
    if (Math.abs(state.yaw) > 0.62 && speedAbs > 18) {
      survival.condition = clamp(survival.condition - dt * 0.20, 0, 100);
    }
    survival.stranded = survival.fuel <= 0 || survival.condition <= 0;
    if (survival.stranded) {
      const decay = Math.min(speedAbs, 5 * dt);
      state.speed -= Math.sign(state.speed) * decay;
    }
    survival.distance += speedAbs * dt;
  } else {
    survival.stranded = false;
  }
  ensurePickups(state.s);
  updatePickups(dt);
  updateMission(dt);
  updateOpenWorld(dt);
  syncSurvivalUI();
}

function drawMap() {
  if ((!survival.active && !combat.enabled) || !survival.mapVisible) return;
  const ctx = mapCtx, w = mapCanvas.width, h = mapCanvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(236,238,231,0.80)';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(35,43,45,0.06)';
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 38) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
  for (let y = 0; y < h; y += 38) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

  const player = actorPosition();
  const hdg = actorHeading();
  const fx = -Math.sin(hdg), fz = -Math.cos(hdg);
  const rx = Math.cos(hdg), rz = -Math.sin(hdg);
  const mx = combat.enabled ? 0.11 : 0.32;
  const my = combat.enabled ? 0.09 : 0.24;
  const project = (p) => {
    const dx = p.x - player.x, dz = p.z - player.z;
    return [w / 2 + (dx * rx + dz * rz) * mx, h * 0.66 - (dx * fx + dz * fz) * my];
  };

  ctx.beginPath();
  for (let s = state.s - 700; s <= state.s + 900; s += 20) {
    const [x, y] = project(centerAt(s));
    if (s === state.s - 700) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = 'rgba(55,66,68,0.55)';
  ctx.lineWidth = combat.enabled ? 8 : 15;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.strokeStyle = 'rgba(250,248,240,0.95)';
  ctx.lineWidth = combat.enabled ? 2 : 3;
  ctx.stroke();

  if (combat.enabled) {
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = 'rgba(120,105,80,0.38)';
    ctx.lineWidth = 1;
    for (const edge of [-CFG.roamHalfWidth, CFG.roamHalfWidth]) {
      ctx.beginPath();
      for (let s = state.s - 700; s <= state.s + 900; s += 25) {
        const [x, y] = project(sidePoint(s, Math.sign(edge), Math.abs(edge)));
        if (s === state.s - 700) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  for (const chunk of survival.pickupChunks.values()) {
    for (const item of chunk.items) {
      if (item.collected) continue;
      const [x, y] = project(item.mesh.position);
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = `#${PICKUP_INFO[item.type].color.toString(16).padStart(6, '0')}`;
      ctx.fill();
    }
  }
  if (survival.active) {
    for (const chunk of openworld.poiChunks.values()) {
      for (const poi of chunk) {
        if (poi.looted) continue;
        const [x, y] = project(poi.mesh.position);
        if (x < -8 || x > w + 8 || y < -8 || y > h + 8) continue;
        ctx.fillStyle = POI_TYPES[poi.type].color;
        ctx.beginPath();
        ctx.moveTo(x, y - 6); ctx.lineTo(x + 6, y); ctx.lineTo(x, y + 6); ctx.lineTo(x - 6, y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#232b2d';
        ctx.font = 'bold 7px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(POI_TYPES[poi.type].icon, x, y + 2.5);
        ctx.textAlign = 'left';
      }
    }
    if (openworld.data?.camp) {
      const c = openworld.data.camp;
      const [x, y] = project(sidePoint(c.s, c.side, c.d));
      ctx.fillStyle = '#5f9c7d';
      ctx.fillRect(x - 5, y - 5, 10, 10);
      ctx.strokeStyle = 'rgba(243,241,234,.85)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 5, y - 5, 10, 10);
    }
  }
  for (const v of traffic.vehicles) {
    const [x, y] = project(v.mesh.position);
    if (x < -10 || x > w + 10 || y < -10 || y > h + 10) continue;
    ctx.fillStyle = v.dir < 0 ? '#c2543e' : '#3f5f78';
    ctx.fillRect(x - 3, y - 2, 6, 4);
  }
  for (const gate of racing.gates) {
    if (gate.checked) continue;
    const p = sidePoint(gate.s, 0, gate.t);
    const [x, y] = project(p);
    ctx.strokeStyle = '#2fa6b2';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 6, y);
    ctx.lineTo(x + 6, y);
    ctx.stroke();
  }
  if (combat.enabled) {
    for (const d of combat.dummies) {
      if (d.dead || !d.mesh.parent) continue;
      const [x, y] = project(d.mesh.position);
      if (x < -8 || x > w + 8 || y < -8 || y > h + 8) continue;
      ctx.fillStyle = 'rgba(120,130,126,0.75)';
      ctx.fillRect(x - 2, y - 2, 4, 4);
    }
    for (const e of combat.enemies) {
      if (e.dead || !e.mesh.parent) continue;
      const [x, y] = project(e.mesh.position);
      if (x < -8 || x > w + 8 || y < -8 || y > h + 8) continue;
      ctx.fillStyle = '#c2543e';
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const loot of combat.loot) {
      const [x, y] = project(loot.mesh.position);
      if (x < -8 || x > w + 8 || y < -8 || y > h + 8) continue;
      ctx.fillStyle = '#d9b16c';
      ctx.fillRect(x - 3, y - 3, 6, 6);
    }
  }
  if (survival.mission && beacon.visible) {
    const [x, y] = project(beacon.position);
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.strokeStyle = '#d98b42';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y - 11); ctx.lineTo(x, y + 11);
    ctx.moveTo(x - 11, y); ctx.lineTo(x + 11, y);
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(w / 2, h * 0.66);
  ctx.beginPath();
  ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7);
  ctx.closePath();
  ctx.fillStyle = '#232b2d';
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#6b7472';
  ctx.font = '10px monospace';
  ctx.fillText('N', w - 18, 16);
  $('map-dist').textContent = `${(Math.abs(state.s) / 1000).toFixed(2)} km`;
}

function syncSurvivalUI() {
  const on = survival.active;
  const mapOn = (on || combat.enabled) && survival.mapVisible;
  $('survival').classList.toggle('ui-hidden', !on);
  $('mission').classList.toggle('ui-hidden', !on);
  $('minimap-wrap').classList.toggle('ui-hidden', !mapOn);
  document.body.classList.toggle('map-on', mapOn);
  document.body.classList.toggle('map-off', !mapOn);
  $('mode-val').textContent = on ? 'SURVIVAL' : 'CRUISE';
  $('mode-config-val').textContent = on ? 'SURVIVAL' : 'CRUISE';
  $('map-val').textContent = survival.mapVisible ? 'ON' : 'OFF';
  $('map-config-val').textContent = survival.mapVisible ? 'ON' : 'OFF';
  $('surv-level').textContent = `LV ${survival.level}`;
  const fuel = Math.round(survival.fuel), cond = Math.round(survival.condition);
  $('fuel-val').textContent = `${fuel}/${Math.round(survival.maxFuel)}`;
  $('condition-val').textContent = `${cond}%`;
  $('fuel-bar').style.width = `${clamp(fuel / survival.maxFuel * 100, 0, 100)}%`;
  $('condition-bar').style.width = `${cond}%`;
  $('xp-bar').style.width = `${clamp(survival.xp / xpNeeded(survival.level) * 100, 0, 100)}%`;
  if (survival.mission) {
    const m = survival.mission;
    $('mission-type').textContent = m.kind;
    $('mission-text').textContent = missionText(m);
    $('mission-extra').textContent = missionExtra(m);
    $('mission-bar').style.width = `${clamp(m.progress * 100, 0, 100)}%`;
    $('mission-reward').textContent = `+${m.xp} XP`;
    $('mission-config-val').textContent = m.kind;
    $('race-config-val').textContent = m.kind === 'RACE' ? 'ACTIVE' : 'READY';
  }
  syncOpenWorldUI();
}
function setSurvival(on) {
  if (survival.active === on) return;
  survival.active = on;
  setCombatEnabled(on || combat.sandbox);
  if (on) {
    const d = loadWorldForSeed();
    openworld.guideHidden = false;
    survival.maxFuel = maxFuel();
    survival.fuel = clamp(survival.fuel, 0, survival.maxFuel);
    combat.health = clamp(d.needs.health, 1, combat.maxHealth);
    if (!survival.mission) newMission();
    beacon.visible = true;
    ensurePickups(state.s);
    placeBeacon(survival.mission.targetS);
    rebuildWorld();
    applySavedPosition();
    toast('OPEN-WORLD SURVIVAL · SCAVENGE AND SURVIVE');
  } else {
    if (walkerState.active) enterVehicle(true);
    saveWorld();
    beacon.visible = false;
    clearPickups();
    clearRace();
    if (survival.mission?.kind === 'RACE' || survival.mission?.kind === 'CHASE') {
      survival.mission = null;
    }
    rebuildWorld();
    toast('CRUISE MODE');
  }
  syncUI();
  syncHash();
}
function toggleMap() {
  survival.mapVisible = !survival.mapVisible;
  syncSurvivalUI();
  if (survival.mapVisible) drawMap();
}
function resetSurvival() {
  survival.level = 1;
  survival.xp = 0;
  survival.maxFuel = maxFuel();
  survival.fuel = survival.maxFuel;
  survival.condition = 100;
  survival.missionStep = 0;
  survival.stranded = false;
  survival.distance = 0;
  state.collisions = 0;
  clearPickups();
  clearRace();
  newMission();
  if (survival.active) {
    ensurePickups(state.s);
    placeBeacon(survival.mission.targetS);
  }
  syncSurvivalUI();
}

/* ---------- AI traffic, collisions and racing ---------- */
const traffic = { enabled: true, density: 2, vehicles: [], rand: mulberry(1), spawnClock: 0 };
const TRAFFIC_SHAPES = {
  hatch: { w: 1.82, l: 3.90, r: 0.38, tw: 0.24, body: 0.72, cabH: 0.58, cabL: 1.80 },
  sedan: { w: 1.96, l: 4.70, r: 0.42, tw: 0.26, body: 0.76, cabH: 0.56, cabL: 2.10 },
  van: { w: 2.06, l: 5.30, r: 0.44, tw: 0.27, body: 1.20, cabH: 0.72, cabL: 1.55 },
  truck: { w: 2.36, l: 8.40, r: 0.55, tw: 0.34, body: 1.35, cabH: 1.28, cabL: 1.90 },
  bike: { w: 0.82, l: 2.00, r: 0.32, tw: 0.14, body: 0.34, cabH: 0.38, cabL: 0.80 },
  auto: { w: 1.46, l: 2.90, r: 0.34, tw: 0.18, body: 0.62, cabH: 0.82, cabL: 1.45 },
};
const TRAFFIC_KINDS = Object.keys(TRAFFIC_SHAPES);
const TRAFFIC_COLORS = [0xe7e3d8, 0x394752, 0xb84036, 0xd7ad43, 0x4d6f68, 0x27323b, 0xe0a45d];
/* Rounded shared geometries per traffic kind: one build, reused by every car. */
const trafficRounded = {};
for (const kind of TRAFFIC_KINDS) {
  const sp = TRAFFIC_SHAPES[kind];
  trafficRounded[kind] = {
    body: roundedBoxGeometry(sp.w, sp.body, sp.l, Math.min(0.18, sp.body * 0.35)),
    cab: roundedBoxGeometry(sp.w * 0.88, sp.cabH, sp.cabL, Math.min(0.14, sp.cabH * 0.35)),
    glass: roundedBoxGeometry(sp.w * 0.90, sp.cabH * 0.52, sp.cabL * 0.90, 0.05),
    roof: roundedBoxGeometry(sp.w * 0.90, 0.07, sp.cabL * 0.92, 0.025),
    bumper: roundedBoxGeometry(sp.w * 0.98, 0.13, 0.14, 0.045),
  };
}
const trafficGeo = {
  box: new THREE.BoxGeometry(1, 1, 1),
  wheel: new THREE.CylinderGeometry(1, 1, 1, 14),
  rider: new THREE.SphereGeometry(0.22, 12, 9),
  helmet: new THREE.SphereGeometry(0.17, 12, 9),
};
trafficGeo.wheel.rotateZ(Math.PI / 2);
const trafficMats = {
  glass: trackCarMat(carGlassMats, new THREE.MeshStandardMaterial({ color: 0x26363e, roughness: 0.12, metalness: 0.32, envMapIntensity: 1.4 })),
  dark: new THREE.MeshStandardMaterial({ color: 0x1a2022, roughness: 0.78 }),
  chrome: trackCarMat(carChromeMats, new THREE.MeshStandardMaterial({ color: 0xb9c1c2, roughness: 0.24, metalness: 0.88, envMapIntensity: 1.4 })),
  lamp: trackCarMat(carLampMats, new THREE.MeshStandardMaterial({ color: 0xfff1cc, emissive: 0xffd798, emissiveIntensity: 0.85, roughness: 0.2 })),
  tail: trackCarMat(carTailMats, new THREE.MeshStandardMaterial({ color: 0x9a2a1f, emissive: 0x681108, emissiveIntensity: 0.7, roughness: 0.3 })),
};
const trafficPaintCache = new Map();
function trafficPaint(hex) {
  if (!trafficPaintCache.has(hex)) {
    trafficPaintCache.set(hex, trackCarMat(carPaintMats, new THREE.MeshPhysicalMaterial({
      color: hex, roughness: 0.30, metalness: 0.28,
      clearcoat: 0.70, clearcoatRoughness: 0.18, envMapIntensity: 1.05,
    })));
  }
  return trafficPaintCache.get(hex);
}
// Build every cached paint variant up front so night tuning reaches them all.
TRAFFIC_COLORS.forEach((hex) => trafficPaint(hex));
function makeTrafficMesh(kind, color) {
  const sp = TRAFFIC_SHAPES[kind];
  const paint = trafficPaint(color);
  const g = new THREE.Group();
  const wheels = [];
  const rg = trafficRounded[kind];
  const body = new THREE.Mesh(rg.body, paint);
  body.position.y = sp.r + sp.body / 2 + 0.06;
  body.castShadow = true;
  g.add(body);

  if (kind === 'bike') {
    const rider = new THREE.Mesh(trafficGeo.rider, trafficMats.dark);
    rider.scale.set(0.95, 1.25, 0.85);
    rider.position.set(0, sp.r + 0.80, 0.16);
    rider.castShadow = true;
    g.add(rider);
    const helmet = new THREE.Mesh(trafficGeo.helmet, paint);
    helmet.position.set(0, sp.r + 1.12, 0.04);
    g.add(helmet);
  } else {
    const cabZ = kind === 'van' || kind === 'truck' ? -sp.l * 0.20 : sp.l * 0.06;
    const cabY = sp.r + sp.body + sp.cabH / 2 - 0.04;
    // Painted cabin with a wrap-around glass band and a solid roof cap.
    const cab = new THREE.Mesh(rg.cab, paint);
    cab.position.set(0, cabY, cabZ);
    cab.castShadow = true;
    g.add(cab);
    const glassBand = new THREE.Mesh(rg.glass, trafficMats.glass);
    glassBand.position.set(0, cabY + sp.cabH * 0.09, cabZ);
    g.add(glassBand);
    const roof = new THREE.Mesh(rg.roof, paint);
    roof.position.set(0, cabY + sp.cabH / 2, cabZ);
    g.add(roof);
    for (const front of [true, false]) {
      const bumper = new THREE.Mesh(rg.bumper, trafficMats.dark);
      bumper.position.set(0, sp.r + 0.24, (front ? -1 : 1) * (sp.l / 2 + 0.03));
      g.add(bumper);
    }
  }
  for (const z of [-sp.l / 2 - 0.02, sp.l / 2 + 0.02]) {
    const front = z < 0;
    const lights = new THREE.Mesh(trafficGeo.box, front ? trafficMats.lamp : trafficMats.tail);
    lights.scale.set(sp.w * 0.52, 0.12, 0.06);
    lights.position.set(0, sp.r + sp.body * (front ? 0.66 : 0.58), z);
    g.add(lights);
  }
  const wheelSpots = kind === 'auto'
    ? [[0, -sp.l * 0.34], [-sp.w * 0.48, sp.l * 0.31], [sp.w * 0.48, sp.l * 0.31]]
    : [[-sp.w * 0.49, -sp.l * 0.32], [sp.w * 0.49, -sp.l * 0.32],
       [-sp.w * 0.49, sp.l * 0.32], [sp.w * 0.49, sp.l * 0.32]];
  for (const [x, z] of wheelSpots) {
    const pivot = new THREE.Group();
    pivot.position.set(x, sp.r, z);
    const w = new THREE.Mesh(trafficGeo.wheel, trafficMats.dark);
    w.scale.set(sp.tw, sp.r, sp.r);
    w.castShadow = true;
    pivot.add(w);
    const hub = new THREE.Mesh(trafficGeo.wheel, trafficMats.chrome);
    hub.scale.set(sp.tw * 0.48, sp.r * 0.56, sp.r * 0.56);
    hub.position.x = Math.sign(x || 1) * sp.tw * 0.42;
    w.add(hub);
    g.add(pivot);
    wheels.push({ wheel: w, pivot });
  }
  g.userData = { wheels, width: sp.w, length: sp.l, ride: 0.02 };
  return g;
}
function placeTrafficEntity(v, dt = 0, spin = true) {
  const c = centerAt(v.s);
  const n = normalAt(v.s);
  const x = c.x + n.x * v.t;
  const z = c.z + n.z * v.t;
  const d = Math.abs(v.t);
  const terrainY = groundY(x, z, c.y, d);
  const blend = smoothstep(CFG.halfWidth + 1, CFG.halfWidth + 9, d);
  const surfaceY = c.y + (terrainY - c.y) * blend;
  v.mesh.position.set(x, surfaceY + (v.mesh.userData.ride || 0.02), z);
  v.mesh.rotation.set(0, headingAt(v.s) + (v.dir < 0 ? Math.PI : 0), 0, 'YXZ');
  if (spin && dt) {
    const radius = Math.max(0.25, v.mesh.userData.length * 0.09);
    for (const w of v.mesh.userData.wheels) w.wheel.rotation.x -= v.speed * dt / radius;
  }
}
function canSpawnTraffic(s, t) {
  for (const v of traffic.vehicles) {
    if (Math.abs(v.s - s) < 20 && Math.abs(v.t - t) < 3.8) return false;
  }
  return true;
}
function spawnTraffic() {
  const kind = TRAFFIC_KINDS[Math.floor(traffic.rand() * TRAFFIC_KINDS.length)];
  const color = TRAFFIC_COLORS[Math.floor(traffic.rand() * TRAFFIC_COLORS.length)];
  const ahead = traffic.rand() < 0.82;
  const s = state.s + (ahead ? 90 + traffic.rand() * 620 : -70 - traffic.rand() * 170);
  const dir = ahead && traffic.rand() < 0.30 ? -1 : 1;
  const t = (dir > 0 ? 1 : -1) * (traffic.rand() < 0.76 ? 2.9 : -2.9);
  if (!canSpawnTraffic(s, t)) return false;
  const base = kind === 'truck' ? 10 : kind === 'van' ? 13 : kind === 'bike' ? 17 : 14;
  const speed = base + traffic.rand() * (dir < 0 ? 8 : 11);
  const mesh = makeTrafficMesh(kind, color);
  scene.add(mesh);
  const v = { mesh, kind, s, t, dir, speed, cooldown: 0 };
  mesh.userData.combatTarget = { type: 'traffic', object: mesh, ref: v };
  placeTrafficEntity(v, 0, false);
  traffic.vehicles.push(v);
  return true;
}
function removeTraffic(v) {
  scene.remove(v.mesh);
}
function clearTraffic() {
  for (const v of traffic.vehicles) removeTraffic(v);
  traffic.vehicles.length = 0;
}
function resetTraffic() {
  clearTraffic();
  traffic.rand = mulberry((hashSeed(worldSeed) + 31991) >>> 0);
  traffic.spawnClock = 0;
  for (let i = 0; i < TRAFFIC_LEVELS[traffic.density].count; i++) spawnTraffic();
}
function trafficHit(v, closing) {
  if (v.cooldown > 0 || closing < 4) return;
  const plating = Math.max(0.55, 1 - 0.12 * (openworld.data?.gear.armour || 0));
  const damage = clamp(4 + closing * 0.65, 5, 30) * plating;
  if (survival.active) survival.condition = clamp(survival.condition - damage, 0, 100);
  state.speed *= 0.36;
  state.t = clamp(state.t + (state.t >= v.t ? 1 : -1) * 1.1,
    -CFG.roamHalfWidth, CFG.roamHalfWidth);
  state.shake = 0.55;
  state.collisions++;
  v.cooldown = 2.2;
  flashImpact();
  toast(`IMPACT · CONDITION -${Math.round(damage)}`);
}
function checkTrafficCollision(v) {
  if (v.cooldown > 0 || walkerState.active) return;
  const halfS = (car.userData.spec.length + v.mesh.userData.length) * 0.5 + 1.0;
  const halfT = (car.userData.spec.width + v.mesh.userData.width) * 0.5 + 0.45;
  if (Math.abs(state.s - v.s) < halfS && Math.abs(state.t - v.t) < halfT) {
    trafficHit(v, Math.abs(state.speed - v.dir * v.speed));
  }
}
function updateTraffic(dt) {
  if (!traffic.enabled || traffic.density === 0) return;
  for (let i = traffic.vehicles.length - 1; i >= 0; i--) {
    const v = traffic.vehicles[i];
    v.s += v.dir * v.speed * dt;
    v.cooldown = Math.max(0, v.cooldown - dt);
    placeTrafficEntity(v, dt);
    checkTrafficCollision(v);
    if (v.s < state.s - 280 || v.s > state.s + 900) {
      removeTraffic(v);
      traffic.vehicles.splice(i, 1);
    }
  }
  const target = TRAFFIC_LEVELS[traffic.density].count;
  traffic.spawnClock -= dt;
  if (traffic.vehicles.length < target && traffic.spawnClock <= 0) {
    if (spawnTraffic()) traffic.spawnClock = 0.35 + traffic.rand() * 0.55;
    else traffic.spawnClock = 0.12;
  }
}
function syncTrafficUI() {
  const name = !traffic.enabled || traffic.density === 0 ? 'OFF' : TRAFFIC_LEVELS[traffic.density].name;
  $('traffic-val').textContent = name;
  $('traffic-config-val').textContent = name;
  $('traffic-density-val').textContent = TRAFFIC_LEVELS[traffic.density].name;
}
function setTrafficEnabled(on) {
  traffic.enabled = !!on;
  if (!traffic.enabled) clearTraffic();
  else if (!traffic.vehicles.length) resetTraffic();
  syncUI();
  syncHash();
}
function cycleTrafficDensity(dir = 1) {
  traffic.density = (traffic.density + dir + TRAFFIC_LEVELS.length) % TRAFFIC_LEVELS.length;
  traffic.enabled = traffic.density > 0;
  resetTraffic();
  syncUI();
  syncHash();
}

/* Racing gates and a rival car are created only while a race/chase is active. */
function clearRace() {
  for (const gate of racing.gates) {
    scene.remove(gate.mesh);
    gate.mesh.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose();
        if (o.material !== trafficMats.dark) o.material.dispose();
      }
    });
  }
  racing.gates.length = 0;
  if (racing.rival) {
    scene.remove(racing.rival.mesh);
    racing.rival = null;
  }
  racing.gap = 0;
}
function makeGate(s, t) {
  const mat = new THREE.MeshBasicMaterial({
    color: 0x67d9e2, transparent: true, opacity: 0.78,
    depthWrite: false, side: THREE.DoubleSide,
  });
  const g = new THREE.Group();
  const arc = new THREE.Mesh(new THREE.TorusGeometry(
    Math.max(3.2, CFG.halfWidth * 0.82), 0.11, 8, 34, Math.PI
  ), mat);
  arc.position.y = 0.16;
  g.add(arc);
  const base = new THREE.Mesh(new THREE.BoxGeometry(CFG.halfWidth * 1.64, 0.09, 0.09), mat);
  base.position.y = 0.13;
  g.add(base);
  const p = sidePoint(s, 0, t);
  g.position.set(p.x, p.y + 0.05, p.z);
  g.rotation.y = headingAt(s);
  g.userData.mat = mat;
  scene.add(g);
  return { mesh: g, s, t, checked: false, mat };
}
function createRival(startS, level, kind) {
  const mesh = makeTrafficMesh(kind, kind === 'hatch' ? 0xf04d2d : 0xd7ad43);
  scene.add(mesh);
  const rival = {
    mesh, s: startS + (kind === 'hatch' ? 55 : 90), t: 0,
    dir: 1, speed: kind === 'hatch' ? 20 + level * 1.1 : 15 + level * 0.7,
    cooldown: 0, rival: true,
  };
  placeTrafficEntity(rival, 0, false);
  return rival;
}
function setupRaceMission(m) {
  clearRace();
  const spacing = (m.targetS - m.startS) / (m.need + 1);
  for (let i = 0; i < m.need; i++) {
    const t = (i % 2 ? 1 : -1) * CFG.halfWidth * 0.34;
    racing.gates.push(makeGate(m.startS + spacing * (i + 1), t));
  }
  racing.rival = createRival(m.startS, survival.level, 'hatch');
}
function setupChaseMission(m) {
  clearRace();
  racing.rival = createRival(m.startS, survival.level, 'van');
}
function updateRival(dt) {
  const r = racing.rival;
  if (!r) return;
  r.s += r.speed * dt;
  const targetT = racing.gates.length
    ? (racing.gates.find((g) => !g.checked)?.t || 0)
    : clamp(state.t * 0.6, -CFG.halfWidth * 0.4, CFG.halfWidth * 0.4);
  r.t += (targetT - r.t) * Math.min(1, dt * 0.20);
  r.cooldown = Math.max(0, r.cooldown - dt);
  placeTrafficEntity(r, dt);
  racing.gap = r.s - state.s;
  checkTrafficCollision(r);
}
function updateRaceMission(dt, m) {
  m.elapsed += dt;
  updateRival(dt);
  for (const gate of racing.gates) {
    if (gate.checked || state.s < gate.s) continue;
    gate.checked = true;
    const clean = Math.abs(state.t - gate.t) < CFG.halfWidth * 0.95;
    gate.mat.color.setHex(clean ? 0x73e5a2 : 0xe2765c);
    if (clean) {
      m.got++;
      addXp(6);
      toast(`GATE ${m.got}/${m.need}`);
    } else {
      m.missed++;
      toast('GATE MISSED');
    }
  }
  m.progress = clamp(m.got / m.need, 0, 1);
  if (m.got >= m.need) completeMission();
}
function updateChaseMission(dt, m) {
  updateRival(dt);
  const gap = racing.gap;
  if (gap > -12 && gap < 70) m.progress = clamp(m.progress + dt / m.duration, 0, 1);
  else m.progress = clamp(m.progress - dt * 0.016, 0, 1);
  if (m.progress >= 1) completeMission();
}
function startRaceMission() {
  if (!survival.active) setSurvival(true);
  newMission('RACE');
  ensurePickups(state.s);
  placeBeacon(survival.mission.targetS);
  syncUI();
}
const impactEl = $('impact');
let impactTimer = 0;
function flashImpact() {
  impactEl.classList.add('show');
  impactTimer = 0.16;
}
function updateImpact(dt) {
  if (impactTimer > 0) {
    impactTimer -= dt;
    if (impactTimer <= 0) impactEl.classList.remove('show');
  }
  state.shake *= Math.exp(-dt * 5);
}

/* ---------- procedural audio (no external files) ---------- */
let audio = null;
function initAudio() {
  if (audio) { audio.ctx.resume().catch(() => {}); return; }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  const ctx = new Ctx();
  ctx.resume().catch(() => {});
  const master = ctx.createGain();
  master.gain.value = state.muted ? 0 : 0.34;
  master.connect(ctx.destination);

  const len = Math.floor(ctx.sampleRate * 2);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource();
  noise.buffer = buf; noise.loop = true; noise.start();

  const engineFilter = ctx.createBiquadFilter();
  engineFilter.type = 'lowpass'; engineFilter.frequency.value = 820;
  const engineGain = ctx.createGain(); engineGain.gain.value = 0;
  engineFilter.connect(engineGain); engineGain.connect(master);
  const oscs = [];
  for (const type of ['sawtooth', 'triangle']) {
    const osc = ctx.createOscillator();
    osc.type = type; osc.start();
    osc.connect(engineFilter);
    oscs.push(osc);
  }

  const windFilter = ctx.createBiquadFilter();
  windFilter.type = 'bandpass'; windFilter.frequency.value = 680; windFilter.Q.value = 0.6;
  const windGain = ctx.createGain(); windGain.gain.value = 0;
  noise.connect(windFilter); windFilter.connect(windGain); windGain.connect(master);

  const rollFilter = ctx.createBiquadFilter();
  rollFilter.type = 'lowpass'; rollFilter.frequency.value = 340;
  const rollGain = ctx.createGain(); rollGain.gain.value = 0;
  noise.connect(rollFilter); rollFilter.connect(rollGain); rollGain.connect(master);

  audio = { ctx, master, engineFilter, engineGain, windGain, rollGain, osc: oscs };
}
function updateAudio() {
  if (!audio) return;
  const t = audio.ctx.currentTime;
  const spec = car.userData.spec;
  const sp = walkerState.active ? clamp(walkerState.speed / 6, 0, 1)
    : clamp(Math.abs(state.speed) / spec.maxSpeed, 0, 1.2);
  const tone = spec.audio;
  audio.osc[0].frequency.setTargetAtTime((52 + sp * 185) * tone, t, 0.08);
  audio.osc[1].frequency.setTargetAtTime((78 + sp * 278) * tone, t, 0.08);
  const throttleOn = Math.abs(state.throttle) > 0.05;
  audio.engineGain.gain.setTargetAtTime(0.05 + sp * 0.10 + (throttleOn ? 0.045 : 0), t, 0.12);
  audio.windGain.gain.setTargetAtTime(sp * sp * 0.10, t, 0.22);
  audio.rollGain.gain.setTargetAtTime(sp * (state.offroad ? 0.11 : 0.05), t, 0.16);
}
function toggleMute() {
  state.muted = !state.muted;
  if (audio) audio.master.gain.setTargetAtTime(state.muted ? 0 : 0.34, audio.ctx.currentTime, 0.05);
  syncUI();
}

function setRunning(on) {
  const wasRunning = state.running;
  state.running = on;
  if (on) {
    initAudio();
    if (!wasRunning) recordSession();
  }
  document.body.classList.toggle('running', on);
  overlay.classList.toggle('hidden', on);
  hud.classList.toggle('on', on);
}
document.getElementById('begin').addEventListener('click', () => setRunning(true));

/* ---------- settings, share codes and UI ---------- */
const settings = $('settings');
function touchActive() {
  return touchOverride === null ? TOUCH_MEDIA.matches : touchOverride;
}
function syncLayout() {
  const autoCompact = location.search.includes('compact=1') ||
    window.matchMedia('(orientation: landscape) and (max-height: 800px)').matches;
  const compact = compactMode === 1 ? true : compactMode === 2 ? false : autoCompact;
  const mobile = touchActive();
  document.body.classList.toggle('compact-landscape', compact);
  document.body.classList.toggle('mobile-ui', mobile);
  document.body.classList.toggle('touch-off', !mobile);
  document.body.classList.toggle('portrait-hint',
    mobile && window.innerHeight > window.innerWidth && !rotateHintDismissed);
}
function setTouchUI(on) {
  touchOverride = !!on;
  syncLayout();
  syncUI();
  toast(`TOUCH CONTROLS · ${on ? 'ON' : 'OFF'}`);
}
function toggleTouchUI() { setTouchUI(!touchActive()); }
function cycleQuality(dir = 1) {
  qualityIndex = (qualityIndex + dir + QUALITY_LEVELS.length) % QUALITY_LEVELS.length;
  applyQuality();
  // Scenery density is baked per chunk, so rebuild the nearby world once.
  clearChunks();
  ensureChunks(state.s);
  syncUI();
  toast(`GRAPHICS · ${QUALITY_LEVELS[qualityIndex].name}`);
}
function cycleSpeedStep(dir = 1) {
  speedStepIndex = (speedStepIndex + dir + SPEED_STEPS.length) % SPEED_STEPS.length;
  speedControl.step = String(SPEED_STEPS[speedStepIndex]);
  syncUI();
  toast(`SPEED STEP · ${SPEED_STEPS[speedStepIndex]} KM/H`);
}
function cycleCompact(dir = 1) {
  compactMode = (compactMode + dir + COMPACT_MODES.length) % COMPACT_MODES.length;
  syncLayout();
  syncUI();
  toast(`COMPACT HUD · ${COMPACT_MODES[compactMode]}`);
}
syncLayout();
speedControl.step = String(SPEED_STEPS[speedStepIndex]);

function shareCode() {
  const w = WORLDS[worldIndex], r = ROAD_STYLES[roadStyleIndex];
  const mode = survival.active ? 1 : 0;
  const level = traffic.enabled ? traffic.density : 0;
  return `QR-${w.name[0]}${worldIndex + 1}-${r.name[0]}${roadStyleIndex + 1}-S${styleIndex + 1}-V${state.vehicle + 1}-${worldSeed}-M${mode}-T${level}`;
}
function syncHash() {
  try { history.replaceState(null, '', `#${shareCode()}`); } catch (_) { /* file:// */ }
}
function syncUI() {
  const st = STYLES[styleIndex], w = WORLDS[worldIndex], r = ROAD_STYLES[roadStyleIndex];
  const view = VIEW_NAMES[state.camMode];
  $('style-val').textContent = st.name;
  $('style-config-val').textContent = st.name;
  $('style-config-2').textContent = st.name;
  $('world-val').textContent = w.name;
  $('world-config-val').textContent = w.name;
  $('road-val').textContent = r.name;
  $('road-config-val').textContent = r.name;
  $('vehicle-val').textContent = car.userData.spec.name;
  $('vehicle-config-val').textContent = car.userData.spec.name;
  $('view-val').textContent = view;
  $('view-config-val').textContent = view;
  $('auto-val').textContent = AUTO_MODES[state.autoMode];
  $('auto-config-val').textContent = AUTO_MODES[state.autoMode];
  $('sky-val').textContent = st.night ? 'MOON' : 'SUN';
  $('place-val').textContent = w.name;
  speedTargetEl.textContent = state.cruise === null
    ? 'OFF' : `${Math.round(state.cruise * 3.6)} KM/H`;
  $('sound-val').textContent = state.muted ? 'OFF' : 'ON';
  $('sound-config-val').textContent = state.muted ? 'OFF' : 'ON';
  $('race-val').textContent = survival.mission?.kind === 'RACE' ? 'RACE' : 'NEW';
  $('seed-code').value = shareCode();
  $('touch-config-val').textContent = touchActive() ? 'ON' : 'OFF';
  $('quality-config-val').textContent = QUALITY_LEVELS[qualityIndex].name;
  $('speed-step-val').textContent = `${SPEED_STEPS[speedStepIndex]} KM/H`;
  $('compact-config-val').textContent = COMPACT_MODES[compactMode];
  syncSurvivalUI();
  syncTrafficUI();
  syncCombatUI();
  syncProfileUI();
  updateDailyUI();
}
function parseCode(code) {
  const m = /^QR-([A-Z])(\d+)-([A-Z])(\d+)-S(\d+)-V(\d+)-([0-9a-f]{8})(?:-M([01]))?(?:-T([0-3]))?$/i.exec(String(code || '').trim());
  if (!m) return null;
  const p = {
    wi: Number(m[2]) - 1, ri: Number(m[4]) - 1,
    si: Number(m[5]) - 1, vi: Number(m[6]) - 1,
    seed: m[7].toLowerCase(), mode: m[8] === '1',
    traffic: m[9] === undefined ? null : Number(m[9]),
  };
  if (p.wi < 0 || p.wi >= WORLDS.length || p.ri < 0 || p.ri >= ROAD_STYLES.length ||
      p.si < 0 || p.si >= STYLES.length || p.vi < 0 || p.vi >= cars.length) return null;
  const worldLetters = p.wi === 3 ? ['D', 'B'] : [WORLDS[p.wi].name[0]];
  if (!worldLetters.includes(m[1].toUpperCase()) ||
      ROAD_STYLES[p.ri].name[0] !== m[3].toUpperCase()) return null;
  return p;
}
function applyCode(code) {
  const p = parseCode(code);
  if (!p) { syncUI(); return false; }
  worldIndex = p.wi; roadStyleIndex = p.ri; styleIndex = p.si; state.vehicle = p.vi;
  CFG.halfWidth = ROAD_STYLES[roadStyleIndex].halfWidth;
  applySeed(p.seed);
  if (p.traffic !== null) {
    traffic.density = p.traffic;
    traffic.enabled = p.traffic > 0;
  }
  applyStyle();
  resetTraffic();
  setVehicle(state.vehicle);
  if (survival.active !== p.mode) setSurvival(p.mode);
  else rebuildWorld();
  return true;
}
function rebuildWorld() {
  if (walkerState.active) enterVehicle(true);
  saveWorld();
  const loaded = survival.active && (!openworld.data || openworld.data.key !== worldKey());
  if (loaded) loadWorldForSeed();
  updateLayers();
  clearChunks();
  ensureChunks(state.s);
  clearRace();
  resetTraffic();
  if (survival.active) {
    if (survival.mission?.kind === 'RACE' || survival.mission?.kind === 'CHASE') {
      newMission(survival.mission.kind);
    }
    clearPickups();
    ensurePickups(state.s);
    placeBeacon(survival.mission?.targetS ?? state.s);
    if (loaded) applySavedPosition();
  }
}
function setWorld(index) {
  worldIndex = (index + WORLDS.length) % WORLDS.length;
  matRoad.color.setHex(WORLDS[worldIndex].road);
  rebuildWorld();
  syncUI();
  syncHash();
}
function cycleWorld(dir = 1) { setWorld(worldIndex + dir); }
function setRoadStyle(index) {
  roadStyleIndex = (index + ROAD_STYLES.length) % ROAD_STYLES.length;
  CFG.halfWidth = ROAD_STYLES[roadStyleIndex].halfWidth;
  rebuildWorld();
  syncUI();
  syncHash();
}
function cycleRoad(dir = 1) { setRoadStyle(roadStyleIndex + dir); }
function setStyle(index) {
  styleIndex = (index + STYLES.length) % STYLES.length;
  applyStyle();
  syncHash();
}
function cycleStyle(dir = 1) { setStyle(styleIndex + dir); }
function cycleEnvironment(dir = 1) {
  const found = ENV_PRESETS.findIndex(p => p.world === worldIndex && p.style === styleIndex);
  const current = found < 0 ? (dir > 0 ? -1 : 0) : found;
  const next = (current + dir + ENV_PRESETS.length) % ENV_PRESETS.length;
  const preset = ENV_PRESETS[next];
  setWorld(preset.world);
  setStyle(preset.style);
  toast(`ENV · ${preset.name}`);
}
function toggleSky() {
  if (STYLES[styleIndex].night) setStyle(0);
  else setStyle(4);
}
function setCruise(kmh) {
  const value = clamp(Number(kmh) || 0, -40, 150);
  state.cruise = value / 3.6;
  speedControl.value = String(value);
  speedTargetEl.textContent = `${Math.round(value)} KM/H`;
}
function toggleReverse() {
  const reversing = state.cruise !== null && state.cruise < 0;
  setCruise(reversing ? 0 : -25);
  toast(reversing ? 'REVERSE OFF' : 'REVERSE · 25 KM/H');
}
function cycleView(dir = 1) {
  state.camMode = (state.camMode + dir + VIEW_NAMES.length) % VIEW_NAMES.length;
  syncUI();
  syncHash();
}
function setVehicle(index) {
  state.vehicle = (index + cars.length) % cars.length;
  cars.forEach((v, i) => { v.visible = i === state.vehicle; });
  car = cars[state.vehicle];
  setCamInstant();
  syncUI();
  syncHash();
}
function cycleVehicle(dir = 1) { setVehicle(state.vehicle + dir); }
function cycleAuto(dir = 1) {
  state.autoMode = (state.autoMode + dir + AUTO_MODES.length) % AUTO_MODES.length;
  syncUI();
  syncHash();
}
function setSettings(on) { settings.classList.toggle('hidden', !on); }

document.querySelectorAll('#combat-hud [data-weapon]').forEach((btn) => {
  btn.addEventListener('click', () => selectWeapon(Number(btn.dataset.weapon)));
});
$('auto-fire-btn').addEventListener('click', toggleAutoFire);
$('combat-reload-btn').addEventListener('click', startReload);
$('respawn-now-btn').addEventListener('click', respawnPlayer);
$('death-restart-btn').addEventListener('click', restart);

const fireBtn = $('combat-fire-btn');
const releaseFire = (e) => {
  e.preventDefault();
  combat.firing = false;
  fireBtn.classList.remove('active');
  try {
    if (fireBtn.hasPointerCapture?.(e.pointerId)) fireBtn.releasePointerCapture(e.pointerId);
  } catch (_) { /* pointer already gone */ }
};
fireBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (!combat.enabled) return;
  try { fireBtn.setPointerCapture?.(e.pointerId); } catch (_) { /* fine without capture */ }
  combat.firing = true;
  fireBtn.classList.add('active');
  if (!state.running) setRunning(true);
});
fireBtn.addEventListener('pointerup', releaseFire);
fireBtn.addEventListener('pointercancel', releaseFire);
fireBtn.addEventListener('lostpointercapture', releaseFire);

let viewPointer = null;
let viewDragX = 0, viewDragY = 0;
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (!state.running) return;
  if (walkerState.active) {
    viewPointer = e.pointerId;
    viewDragX = e.clientX;
    viewDragY = e.clientY;
    walkerState.dragging = true;
    try { renderer.domElement.setPointerCapture?.(e.pointerId); } catch (_) { /* fine without capture */ }
    return;
  }
  if (!combat.enabled) return;
  if (e.button === 0) combat.firing = true;
  if (e.button === 2) combat.aiming = true;
});
window.addEventListener('pointermove', (e) => {
  if (!walkerState.active || !walkerState.dragging || e.pointerId !== viewPointer) return;
  const dx = e.clientX - viewDragX, dy = e.clientY - viewDragY;
  viewDragX = e.clientX;
  viewDragY = e.clientY;
  walkerState.yaw -= dx * 0.005;
  walkerState.lookPitch = clamp(walkerState.lookPitch - dy * 0.004, -0.85, 0.85);
});
window.addEventListener('pointerup', (e) => {
  if (e.pointerId === viewPointer) {
    walkerState.dragging = false;
    viewPointer = null;
  }
  if (e.button === 0) combat.firing = false;
  if (e.button === 2) combat.aiming = false;
});
window.addEventListener('contextmenu', (e) => { if (combat.enabled) e.preventDefault(); });

document.querySelectorAll('#panel button').forEach((btn) => {
  btn.addEventListener('click', () => {
    switch (btn.dataset.act) {
      case 'config': setSettings(true); break;
      case 'world': cycleWorld(1); break;
      case 'road': cycleRoad(1); break;
      case 'style': cycleStyle(1); break;
      case 'view': cycleView(1); break;
      case 'vehicle': cycleVehicle(1); break;
      case 'auto': cycleAuto(1); break;
      case 'sound': toggleMute(); break;
      case 'mode': setSurvival(!survival.active); break;
      case 'map': toggleMap(); break;
      case 'traffic': setTrafficEnabled(!traffic.enabled); break;
      case 'race': startRaceMission(); break;
    }
  });
});

document.querySelectorAll('#settings .tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    const name = tab.dataset.tab;
    document.querySelectorAll('#settings .tab').forEach((t) => t.classList.toggle('active', t === tab));
    document.querySelectorAll('#settings .tabpage').forEach((p) => p.classList.toggle('active', p.dataset.page === name));
  });
});
document.querySelectorAll('#settings [data-set]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const dir = Number(btn.dataset.dir) || 0;
    switch (btn.dataset.set) {
      case 'world': cycleWorld(dir); break;
      case 'road': cycleRoad(dir); break;
      case 'style': cycleStyle(dir); break;
      case 'vehicle': cycleVehicle(dir); break;
      case 'view': cycleView(dir); break;
      case 'auto': cycleAuto(dir); break;
      case 'sound': toggleMute(); break;
      case 'mode': setSurvival(!survival.active); break;
      case 'map': toggleMap(); break;
      case 'traffic': setTrafficEnabled(!traffic.enabled); break;
      case 'traffic-density': cycleTrafficDensity(dir); break;
      case 'touch': toggleTouchUI(); break;
      case 'quality': cycleQuality(dir); break;
      case 'speed-step': cycleSpeedStep(dir); break;
      case 'compact': cycleCompact(dir || 1); break;
    }
  });
});
document.querySelectorAll('[data-ow]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const action = btn.dataset.ow;
    if (action === 'eat') consumeItem('food');
    else if (action === 'drink') consumeItem('water');
    else if (action === 'bandage') consumeItem('bandage');
    else if (action === 'use-fuel') consumeItem('fuelCan');
    else if (action === 'use-repair') consumeItem('repairKit');
    else if (action === 'camp') placeCamp();
    else if (action === 'scavenge') interactWorld();
    else if (action === 'vehicle') toggleVehicle();
    else if (action === 'guide') toggleGuide();
    else if (action === 'tier') upgradeGearTier();
    else if (action.startsWith('camp-')) upgradeCamp(action.slice(5));
    else if (action === 'pack') togglePack();
    else if (action === 'craft-fuel') craftItem('fuelCan');
    else if (action === 'craft-repair') craftItem('repairKit');
    else if (action === 'craft-bandage') craftItem('bandage');
    else if (GEAR_UPGRADES[action]) upgradeGear(action);
    else if (action === 'reset-world' && confirm('Reset survival progress for this world?')) {
      resetWorldState();
      rebuildWorld();
      syncUI();
    }
  });
});

for (const id of ['mission-new', 'mission-new-2']) {
  $(id).addEventListener('click', () => {
    newMission();
    if (survival.active) {
      ensurePickups(state.s);
      placeBeacon(survival.mission.targetS);
    }
    syncUI();
  });
}
for (const id of ['race-new', 'race-new-2']) {
  $(id).addEventListener('click', startRaceMission);
}
speedControl.addEventListener('input', () => setCruise(speedControl.value));
$('reverse-btn').addEventListener('click', toggleReverse);
$('sky-btn').addEventListener('click', toggleSky);
$('place-btn').addEventListener('click', () => cycleEnvironment(1));
$('settings-close').addEventListener('click', () => setSettings(false));
$('rotate-dismiss').addEventListener('click', () => {
  rotateHintDismissed = true;
  syncLayout();
});
$('seed-generate').addEventListener('click', () => {
  applySeed(randomSeed());
  rebuildWorld();
  syncUI();
  syncHash();
});
$('seed-copy').addEventListener('click', () => {
  const code = shareCode();
  navigator.clipboard?.writeText(code).catch(() => {
    $('seed-code').select();
    document.execCommand?.('copy');
  });
  $('seed-copy').textContent = 'COPIED';
  setTimeout(() => { $('seed-copy').textContent = 'COPY'; }, 1200);
});
$('seed-code').addEventListener('change', (e) => applyCode(e.target.value));

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'backspace', 'f4'].includes(k)) e.preventDefault();
  keys[k] = true;
  if (e.repeat) return;
  if (k === 'tab') { e.preventDefault(); togglePack(); return; }
  if (combat.enabled && combat.dead) {
    if (k === 'enter' || k === 'r') respawnPlayer();
    else if (k === 'backspace') restart();
    return;
  }
  if (k === 'escape') {
    if (!settings.classList.contains('hidden')) setSettings(false);
    else setRunning(!state.running);
    return;
  }
  if (k === 'enter' && !state.running) setRunning(true);
  if (k === 'c') cycleView(1);
  if (k === 'v') cycleVehicle(1);
  if (k === 'z') cycleWorld(-1);
  if (k === 'x' || k === 'o') cycleWorld(1);
  if (k === 'i') cycleEnvironment(1);
  if (k === 'b') cycleRoad(1);
  if (k === 'n') cycleRoad(-1);
  if (k === 'e') { if (survival.active) interactWorld(); else cycleStyle(1); }
  if (k === 'q') cycleStyle(-1);
  if (k === 'u') toggleSky();
  if (k === 'shift') toggleReverse();
  if (k === 'f') { if (survival.active) toggleVehicle(); else cycleAuto(1); }
  if (k === 'g') { if (survival.active) toggleGuide(); else cycleAuto(-1); }
  if (combat.enabled && k === '1') selectWeapon(0);
  if (combat.enabled && k === '2') selectWeapon(1);
  if (combat.enabled && k === '3') selectWeapon(2);
  if (combat.enabled && k === 'y') toggleAutoFire();
  if (combat.enabled && k === ' ') combat.firing = true;
  if (k === 't' || k === 'f4') setSettings(settings.classList.contains('hidden'));
  if (k === 'm') toggleMute();
  if (k === 'p') setSurvival(!survival.active);
  if (k === 'h') toggleMap();
  if (k === 'l') setTrafficEnabled(!traffic.enabled);
  if (k === 'j') newMission();
  if (k === 'k') startRaceMission();
  if (survival.active) {
    if (k === '4') consumeItem('food');
    if (k === '5') consumeItem('water');
    if (k === '6') consumeItem('bandage');
    if (k === '7') placeCamp();
    if (k === '8') craftItem('fuelCan');
    if (k === '9') craftItem('repairKit');
    if (k === '0') craftItem('bandage');
    if (k === 'enter') interactWorld();
  }
  if (k === 'r' && combat.enabled) startReload();
  else if (k === 'r') restart();
  if (k === 'backspace') restart();
});
window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  keys[k] = false;
  if (k === ' ') combat.firing = false;
});
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

/* Pointer capture keeps touch controls alive when a thumb slides off a button. */
document.querySelectorAll('.tbtn').forEach((btn) => {
  const key = btn.dataset.key;
  const release = (e) => {
    e.preventDefault();
    keys[key] = false;
    btn.classList.remove('active');
    try {
      if (btn.hasPointerCapture?.(e.pointerId)) btn.releasePointerCapture(e.pointerId);
    } catch (_) { /* pointer already gone */ }
  };
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { btn.setPointerCapture?.(e.pointerId); } catch (_) { /* fine without capture */ }
    keys[key] = true;
    btn.classList.add('active');
    if (!state.running) setRunning(true);
  });
  btn.addEventListener('pointerup', release);
  btn.addEventListener('pointercancel', release);
  btn.addEventListener('lostpointercapture', release);
});

/* Standard gamepad: sticks/triggers drive; buttons cycle the same settings. */
function pollGamepad() {
  const list = navigator.getGamepads ? navigator.getGamepads() : [];
  const gp = Array.from(list).find((p) => p && p.connected);
  if (!gp) {
    pad.steer = pad.throttle = pad.brake = 0;
    return;
  }
  const down = (i) => !!gp.buttons[i]?.pressed;
  pad.steer = Math.abs(gp.axes[0] || 0) > 0.12 ? gp.axes[0] : 0;
  pad.throttle = gp.buttons[7]?.value || 0;
  pad.brake = gp.buttons[6]?.value || 0;
  if (walkerState.active) {
    walkInput.fwd = Math.abs(gp.axes[1] || 0) > 0.12 ? -(gp.axes[1] || 0) : 0;
    walkInput.strafe = pad.steer;
    walkInput.look = Math.abs(gp.axes[2] || 0) > 0.16 ? (gp.axes[2] || 0) : 0;
    walkInput.sprint = down(10) || down(5);
  } else {
    walkInput.fwd = walkInput.strafe = walkInput.look = 0;
    walkInput.sprint = false;
  }
  const edge = (name, i, fn) => {
    if (down(i) && !pad.prev[name]) fn();
    pad.prev[name] = down(i);
  };
  edge('a', 0, () => {
    if (survival.active && walkerState.active && state.running) interactWorld();
    else if (!state.running) setRunning(true);
  });
  edge('y', 3, () => { if (survival.active) interactWorld(); else cycleView(1); });
  edge('x', 2, () => { if (survival.active) toggleVehicle(); else cycleStyle(1); });
  edge('b', 1, () => { if (survival.active) togglePack(); else cycleAuto(1); });
  edge('rb', 5, () => { if (survival.active) placeCamp(); else cycleVehicle(1); });
  edge('lb', 4, () => { if (survival.active) toggleGuide(); else cycleWorld(1); });
  edge('dpup', 12, () => { if (survival.active) consumeItem('food'); else setTrafficEnabled(!traffic.enabled); });
  edge('dpdown', 13, () => { if (survival.active) consumeItem('water'); else cycleTrafficDensity(1); });
  edge('dpleft', 14, () => cycleRoad(-1));
  edge('dpright', 15, () => { if (survival.active) consumeItem('bandage'); else cycleRoad(1); });
  edge('back', 8, () => setSurvival(!survival.active));
  edge('ls', 10, () => toggleMap());
  edge('rs', 11, () => startRaceMission());
  edge('start', 9, () => setRunning(!state.running));
}

function restart() {
  state.s = 0; state.t = 0; state.speed = 0; state.yaw = 0;
  state.collisions = 0; state.shake = 0;
  state.cruise = null;
  if (speedControl) speedControl.value = '0';
  if (speedTargetEl) speedTargetEl.textContent = 'OFF';
  ensureChunks(0);
  clearRace();
  resetTraffic();
  resetCombat();
  if (survival.active) {
    const d = openworld.data;
    survival.maxFuel = maxFuel();
    survival.fuel = clamp(d?.fuel ?? survival.maxFuel, 0, survival.maxFuel);
    survival.condition = clamp(d?.condition ?? 100, 0, 100);
    survival.stranded = false;
    clearPickups();
    ensurePickups(0);
    newMission();
    placeBeacon(survival.mission.targetS);
    applySavedPosition();
  }
  updateCar(0);
  setCamInstant();
}

/* ---------- on-foot survival ----------
   The walker reuses the road-relative s/t model so chunks, missions and the
   map keep following the player. The car stays parked where it was left. */
function roadCoordsFromWorld(x, z, guessS) {
  let bestS = guessS, bestD = Infinity;
  for (let ds = -90; ds <= 90; ds += 6) {
    const s = guessS + ds, c = centerAt(s);
    const dist = (c.x - x) ** 2 + (c.z - z) ** 2;
    if (dist < bestD) { bestD = dist; bestS = s; }
  }
  /* Sub-metre refinement matters: a walker covers <0.3 m per frame, so an
     integer-only projection would snap every step back to the same point. */
  for (let ds = -5; ds <= 5; ds += 0.25) {
    const s = bestS + ds, c = centerAt(s);
    const dist = (c.x - x) ** 2 + (c.z - z) ** 2;
    if (dist < bestD) { bestD = dist; bestS = s; }
  }
  const c = centerAt(bestS), n = normalAt(bestS);
  const t = (x - c.x) * n.x + (z - c.z) * n.z;
  return { s: bestS, t: clamp(t, -CFG.roamHalfWidth, CFG.roamHalfWidth) };
}
function syncWalkerToRoad() {
  const coords = roadCoordsFromWorld(walkerState.x, walkerState.z, state.s);
  state.s = coords.s;
  state.t = coords.t;
  const p = sidePoint(state.s, Math.sign(state.t) || 1, Math.abs(state.t));
  walkerState.x = p.x;
  walkerState.z = p.z;
  walkerState.y = groundY(p.x, p.z, p.y, Math.abs(state.t));
}
function exitVehicle(force = false) {
  if (!survival.active || walkerState.active) return;
  if (!force && Math.abs(state.speed) > 4) { toast('SLOW DOWN BEFORE EXITING · F'); return; }
  if (combat.dead) return;
  const spec = car.userData.spec;
  const h = headingAt(state.s) + state.yaw;
  const f = new THREE.Vector3(-Math.sin(h), 0, -Math.cos(h));
  const r = new THREE.Vector3(Math.cos(h), 0, -Math.sin(h));
  walkInput.fwd = walkInput.strafe = walkInput.look = 0;
  walkerState.carS = state.s;
  walkerState.carT = state.t;
  walkerState.carYaw = state.yaw;
  walkerState.carY = car.position.y;
  walkerState.x = car.position.x + r.x * ((spec.width || 1.8) * 0.5 + 1.4) - f.x * 0.6;
  walkerState.z = car.position.z + r.z * ((spec.width || 1.8) * 0.5 + 1.4) - f.z * 0.6;
  walkerState.yaw = h;
  walkerState.speed = 0;
  walkerState.lookPitch = 0;
  walkerState.active = true;
  walker.visible = true;
  state.speed = 0;
  state.cruise = null;
  state.throttle = 0;
  if (speedControl) speedControl.value = '0';
  if (speedTargetEl) speedTargetEl.textContent = 'OFF';
  syncWalkerToRoad();
  walker.position.set(walkerState.x, walkerState.y, walkerState.z);
  walker.rotation.y = walkerState.yaw;
  savePlayerPosition();
  markWorld();
  saveWorld();
  setCamInstant();
  syncOpenWorldUI();
  toast('ON FOOT · E USE · F DRIVE');
}
function enterVehicle(force = false) {
  if (!walkerState.active) return;
  const dist = Math.hypot(walkerState.x - car.position.x, walkerState.z - car.position.z);
  if (!force && dist > 9) { toast('RETURN TO YOUR VEHICLE · F'); return; }
  walkerState.active = false;
  walkerState.speed = 0;
  walker.visible = false;
  walkerState.dragging = false;
  state.s = walkerState.carS;
  state.t = clamp(walkerState.carT, -CFG.roamHalfWidth, CFG.roamHalfWidth);
  state.yaw = walkerState.carYaw;
  state.speed = 0;
  state.cruise = null;
  state.throttle = 0;
  walkInput.fwd = walkInput.strafe = walkInput.look = 0;
  ensureChunks(state.s);
  updateCar(0);
  setCamInstant();
  savePlayerPosition();
  markWorld();
  saveWorld();
  syncOpenWorldUI();
  toast('BACK IN THE VEHICLE');
}
function toggleVehicle() {
  if (!survival.active) return;
  if (walkerState.active) enterVehicle();
  else exitVehicle();
}
function updateWalker(dt) {
  if (!walkerState.active) return;
  const forwardKey = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0);
  const strafeKey = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
  const fwd = clamp(forwardKey + walkInput.fwd, -1, 1);
  const strafe = clamp(strafeKey + walkInput.strafe, -1, 1);
  walkerState.yaw -= walkInput.look * dt * 2.4;
  const h = walkerState.yaw;
  const fx = -Math.sin(h), fz = -Math.cos(h);
  const rx = Math.cos(h), rz = -Math.sin(h);
  let vx = fx * fwd + rx * strafe;
  let vz = fz * fwd + rz * strafe;
  const mag = Math.hypot(vx, vz);
  if (mag > 1) { vx /= mag; vz /= mag; }
  const speed = 5.4 * (walkInput.sprint ? 1.65 : 1);
  const moved = mag > 0.02 ? speed * dt : 0;
  walkerState.speed = moved / Math.max(dt, 0.001);
  walkerState.x += vx * moved;
  walkerState.z += vz * moved;
  syncWalkerToRoad();
  walker.position.set(walkerState.x, walkerState.y + Math.sin(walker.userData.bob) * 0.045, walkerState.z);
  walker.rotation.y = h;
  if (moved > 0) {
    walker.userData.bob += dt * 11;
    const swing = Math.sin(walker.userData.bob) * 0.45;
    walker.userData.legL.rotation.x = swing;
    walker.userData.legR.rotation.x = -swing;
    walker.userData.armL.rotation.x = -swing * 0.7;
    walker.userData.armR.rotation.x = swing * 0.7;
    openworld.data.stats.walked += moved;
  } else {
    walker.userData.bob *= 0.9;
    for (const part of ['legL', 'legR', 'armL', 'armR']) {
      walker.userData[part].rotation.x *= 0.82;
    }
  }
  state.speed = 0;
  state.throttle = 0;
}
function interactWorld() {
  if (!survival.active || !state.running) return;
  if (walkerState.active) {
    const dist = Math.hypot(walkerState.x - car.position.x, walkerState.z - car.position.z);
    if (dist < 7 && !openworld.near) { enterVehicle(); return; }
  }
  scavengeNearby();
}

/* ---------- simulation ---------- */
function updateCar(dt) {
  if (walkerState.active) return;
  const spec = car.userData.spec;
  const speedAbs = Math.abs(state.speed);
  const authority = spec.handling * smoothstep(0, 9, speedAbs);
  const travel = state.speed < -0.2 ? -1 : 1;
  const curvature = (headingAt(state.s + 1.5) - headingAt(state.s - 1.5)) / 3;

  /* Manual keys always win. The mobile speed slider fills the throttle only
     when the player is not actively pressing a pedal. */
  let throttle = clamp(
    (keys.w || keys.arrowup ? 1 : 0) + pad.throttle -
    ((keys.s || keys.arrowdown ? 1 : 0) + pad.brake), -1, 1
  );
  if (throttle === 0 && state.cruise !== null) {
    const error = state.cruise - state.speed;
    throttle = Math.abs(error) < 0.5 ? 0 : clamp(error * 0.42, -1, 1);
  }
  let steer = clamp(
    (keys.a || keys.arrowleft ? 1 : 0) - (keys.d || keys.arrowright ? 1 : 0) - pad.steer,
    -1, 1
  );

  /* Autodrive only fills in inputs the player is not using, so taking the
     wheel at any moment is instant. CRUISE is relaxed; SPORT runs hotter. */
  if (state.autoMode > 0) {
    if (throttle === 0 && state.cruise === null) {
      const target = spec.maxSpeed * (state.autoMode === 1 ? 0.58 : 0.84);
      const error = target - state.speed;
      throttle = error > 1 ? 1 : error < -2 ? -0.85 : 0.34;
    }
    if (steer === 0) {
      const feedForward = curvature * state.speed / Math.max(authority, 0.25);
      steer = clamp(state.t * 0.035 - state.yaw * 0.85 + feedForward, -1, 1);
    }
  }

  const stalled = survival.active && (survival.fuel <= 0 || survival.condition <= 0);
  if (stalled) throttle = 0;
  state.throttle = throttle;
  state.steer = steer;

  /* Signed speed: brake past a stop becomes reverse, and the speed slider can
     command a negative target. Coasting always decays toward zero. */
  const v = state.speed;
  let accel;
  if (stalled) accel = -Math.sign(v) * Math.min(2.5, speedAbs * 3);
  else if (throttle > 0) accel = v < -0.5 ? 16 : spec.accel * throttle;
  else if (throttle < 0) accel = v > 0.5 ? -17 : -spec.accel * 0.55;
  else accel = -Math.sign(v) * Math.min(2.4, speedAbs * 3);

  state.offroad = Math.abs(state.t) > CFG.halfWidth - 0.9;
  const speedLimit = state.offroad ? spec.maxSpeed * 0.62 : spec.maxSpeed;
  const reverseLimit = Math.min(14, spec.maxSpeed * 0.32);
  state.speed = clamp(v + accel * dt, -reverseLimit, speedLimit);
  if (state.offroad) state.speed *= Math.exp(-dt * 0.32);

  const heading = headingAt(state.s);
  state.yaw += (steer * authority * travel - curvature * state.speed) * dt;
  if (steer === 0) state.yaw *= Math.exp(-dt * 0.75);
  state.yaw = clamp(state.yaw, -0.85, 0.85);

  state.s += state.speed * Math.cos(state.yaw) * dt;
  state.t -= state.speed * Math.sin(state.yaw) * dt;
  state.t = clamp(state.t, -CFG.roamHalfWidth, CFG.roamHalfWidth);

  const c = centerAt(state.s);
  const n = normalAt(state.s);
  const d = Math.abs(state.t);
  const x = c.x + n.x * state.t;
  const z = c.z + n.z * state.t;
  const terrainY = groundY(x, z, c.y, d);
  const surfaceBlend = smoothstep(CFG.halfWidth + 1, CFG.halfWidth + 9, d);
  const surfaceY = c.y + (terrainY - c.y) * surfaceBlend;
  const slope = (centerAt(state.s + 3).y - centerAt(state.s - 3).y) / 6;
  const bank = clamp(curvature * state.speed * 0.022 * ROAD_STYLES[roadStyleIndex].bank, -0.10, 0.10);
  const lean = spec.kind === 'bike'
    ? clamp(-state.yaw * 0.42 - curvature * state.speed * 0.16, -0.34, 0.34)
    : -state.yaw * 0.08 + bank;
  car.position.set(x, surfaceY + spec.ride, z);
  car.rotation.set(-Math.atan(slope) * 0.55, heading + state.yaw, lean, 'YXZ');

  const spin = state.speed * dt / spec.wheelR;
  for (const w of car.userData.wheels) {
    w.wheel.rotation.x -= spin;
    w.pivot.rotation.y = w.front ? -state.yaw * 0.55 : 0;
  }
  car.userData.tail.emissiveIntensity = throttle < 0 || state.speed < -0.2 ? 1.8 : 0.5;
}

/* ---------- camera ---------- */
const lookAt = new THREE.Vector3();
const desired = new THREE.Vector3();
function cameraTargets() {
  if (walkerState.active) {
    const h = walkerState.yaw;
    const f = new THREE.Vector3(-Math.sin(h), 0, -Math.cos(h));
    const r = new THREE.Vector3(Math.cos(h), 0, -Math.sin(h));
    desired.copy(walker.position)
      .addScaledVector(f, -4.4)
      .addScaledVector(r, 0.9)
      .add(new THREE.Vector3(0, 2.0 + walkerState.lookPitch * 0.8, 0));
    lookAt.copy(walker.position)
      .addScaledVector(f, 7)
      .add(new THREE.Vector3(0, 1.45 + walkerState.lookPitch * 3.2, 0));
    return;
  }
  const spec = car.userData.spec;
  const h = headingAt(state.s) + state.yaw;
  const f = new THREE.Vector3(-Math.sin(h), 0, -Math.cos(h));
  const r = new THREE.Vector3(Math.cos(h), 0, -Math.sin(h));
  if (state.camMode === 1) {
    const y = spec.kind === 'bus' ? spec.seatY - 0.06 : spec.roofY * 0.49 + 0.80;
    const fwd = Math.max(0.35, -spec.cabinFront - 0.12);
    desired.copy(car.position).addScaledVector(f, fwd).add(new THREE.Vector3(0, y, 0));
    lookAt.copy(car.position).addScaledVector(f, 30).add(new THREE.Vector3(0, y + 0.10, 0));
  } else if (state.camMode === 2) {
    desired.copy(car.position)
      .addScaledVector(r, spec.seatX)
      .addScaledVector(f, -spec.seatZ)
      .add(new THREE.Vector3(0, spec.seatY, 0));
    lookAt.copy(car.position).addScaledVector(f, 30).add(new THREE.Vector3(0, spec.seatY + 0.22, 0));
  } else if (state.camMode === 3) {
    const dist = clamp(spec.length * 1.25 + 6.5, 10, 19);
    desired.copy(car.position).addScaledVector(f, -dist).add(new THREE.Vector3(0, spec.roofY + 6.4, 0));
    lookAt.copy(car.position).addScaledVector(f, 17).add(new THREE.Vector3(0, 1.2, 0));
  } else {
    const dist = clamp(spec.length * 0.92 + 3.9, 6.2, 13.5);
    const y = spec.roofY + (spec.kind === 'bike' ? 1.0 : 1.35);
    desired.copy(car.position).addScaledVector(f, -dist).add(new THREE.Vector3(0, y, 0));
    lookAt.copy(car.position).addScaledVector(f, spec.kind === 'bus' ? 6 : 5)
      .add(new THREE.Vector3(0, spec.roofY * 0.78, 0));
  }
}
function setCamInstant() {
  cameraTargets();
  camera.position.copy(desired);
  camera.lookAt(lookAt);
}
function updateCamera(dt) {
  cameraTargets();
  if (walkerState.active || state.camMode === 0 || state.camMode === 3) {
    const rate = walkerState.active ? 7.5 : state.camMode === 3 ? 2.8 : 4.5;
    camera.position.lerp(desired, 1 - Math.exp(-dt * rate));
  } else {
    // Interior cameras must stay locked to the driver's seat; a smoothed
    // chase camera would lag behind the car and reveal the body exterior.
    camera.position.copy(desired);
  }
  const targetFov = walkerState.active ? 68 : 62 + (state.camMode === 3 ? 6 : 2) *
    clamp(Math.abs(state.speed) / Math.max(8, car.userData.spec.maxSpeed), 0, 1);
  if (Math.abs(camera.fov - targetFov) > 0.02) {
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 3);
    camera.updateProjectionMatrix();
  }
  camera.lookAt(lookAt);
  if (state.shake > 0.002) {
    camera.position.x += (Math.random() - 0.5) * state.shake;
    camera.position.y += (Math.random() - 0.5) * state.shake * 0.6;
  }
}

/* ---------- loop ---------- */
updateLayers();
CFG.halfWidth = ROAD_STYLES[roadStyleIndex].halfWidth;
const initial = parseCode(location.hash.slice(1));
if (initial) {
  worldIndex = initial.wi; roadStyleIndex = initial.ri;
  styleIndex = initial.si; state.vehicle = initial.vi;
  CFG.halfWidth = ROAD_STYLES[roadStyleIndex].halfWidth;
  applySeed(initial.seed);
  if (initial.traffic !== null) {
    traffic.density = initial.traffic;
    traffic.enabled = initial.traffic > 0;
  }
} else {
  applySeed('b87837d7');
}
applyStyle();
restart();
setVehicle(state.vehicle);
if (initial?.mode) setSurvival(true);
syncHash();
ensureDaily();
syncProfileUI();
updateDailyUI();
syncOpenWorldUI();
window.addEventListener('pagehide', () => { savePlayerPosition(); flushProfile(); flushWorld(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { savePlayerPosition(); flushProfile(); flushWorld(); }
});
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  pollGamepad();
  updateImpact(dt);
  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) toastEl.classList.remove('show');
  }
  updateProfileClocks(dt);
  updateWorldClocks(dt);
  if (state.running) {
    if (combat.enabled && combat.dead) {
      updateCombatDeath(dt);
    } else {
      if (walkerState.active) updateWalker(dt);
      else updateCar(dt);
      trackDriving(dt);
      updateSurvival(dt);
      updateCombat(dt);
      updateTraffic(dt);
      survival.mapClock += dt;
      if (survival.mapClock > 0.1) {
        drawMap();
        survival.mapClock = 0;
      }
    }
  }
  ensureChunks(state.s);
  updatePoiCues(dt);
  updateCamera(dt);

  sky.position.copy(camera.position);
  cloudsMesh.position.copy(camera.position);
  cloudsMesh.rotation.y += dt * 0.003;
  const sd = sky.material.uniforms.sunDirection.value;
  moon.position.copy(camera.position).addScaledVector(sd, 620);
  const actor = actorPosition();
  sun.position.set(
    actor.x + sd.x * 180,
    actor.y + sd.y * 180,
    actor.z + sd.z * 180
  );
  sun.target.position.copy(actor);
  sun.target.updateMatrixWorld();
  updateAudio();

  const speedAbs = Math.abs(state.speed);
  gearEl.textContent = speedAbs < 0.3 ? 'N' : state.speed < 0 ? 'R' : 'D';
  speedEl.textContent = Math.round(speedAbs * 3.6);
  distEl.textContent = `${(Math.abs(state.s) / 1000).toFixed(2)} km`;
  renderScene();
}
requestAnimationFrame(frame);

window.addEventListener('resize', () => {
  syncLayout();
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  applyQuality();
});
window.addEventListener('orientationchange', syncLayout);
