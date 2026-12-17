import {
  ACESFilmicToneMapping,
  BoxGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  PointLight,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

// The buyer home's hero house: a low-poly modern villa on a round lawn, built from boxes in code so
// there is no model file to download. The camera orbits a still house, so the one shadow map is drawn
// once and every frame after that is a single cheap pass. Frames are capped at 30 a second and stop
// whenever the hero is off screen or the tab is hidden.

export type Anchor = { pos: [number, number, number]; normal: [number, number, number] };
export type Projected = { x: number; y: number; vis: number };
export type HouseOptions = {
  dark: boolean;
  reduced: boolean;
  accent: string;
  anchors: Anchor[];
  onProject?: (points: Projected[]) => void;
  onFirstDrag?: () => void;
};
export type HouseController = { setDark: (dark: boolean) => void; dispose: () => void };

const G = 0.12; // top of the lawn
const SPIN = 0.13; // radians a second
const FRAME = 1 / 30;

type Look = {
  plinth: string;
  grass: string;
  glass: string;
  glow: string;
  glowI: number;
  waterGlowI: number;
  lampI: number;
  bulbI: number;
  sky: string;
  ground: string;
  hemiI: number;
  sun: string;
  sunI: number;
  envI: number;
  exposure: number;
};

const DAY: Look = { plinth: "#e4e2db", grass: "#a8b78b", glass: "#71879a", glow: "#000000", glowI: 0, waterGlowI: 0, lampI: 0, bulbI: 0.3, sky: "#ffffff", ground: "#b9b4a8", hemiI: 1.35, sun: "#fff1d8", sunI: 2.7, envI: 0.55, exposure: 1 };
const DUSK: Look = { plinth: "#34332f", grass: "#7f8f67", glass: "#2b2824", glow: "#ffb453", glowI: 1.35, waterGlowI: 0.8, lampI: 18, bulbI: 4, sky: "#7180ad", ground: "#2a2622", hemiI: 0.5, sun: "#a9b7e6", sunI: 0.55, envI: 0.16, exposure: 1.08 };

export function mountHouse(canvas: HTMLCanvasElement, host: HTMLElement, opts: HouseOptions): HouseController {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  pmrem.dispose();

  const camera = new PerspectiveCamera(26, 1, 0.5, 140);
  const target = new Vector3(0.4, 2.6, 0);

  // ------------------------------------------------------------------ materials
  const std = (color: string, roughness = 0.85, metalness = 0, flat = false) => new MeshStandardMaterial({ color, roughness, metalness, flatShading: flat });
  const accent = new Color("#f2c230");
  try {
    if (opts.accent) accent.setStyle(opts.accent);
  } catch {
    /* keep the default yellow */
  }
  const M = {
    concrete: std("#efeee9", 0.9),
    frame: std("#2b2a27", 0.6, 0.2),
    stone: std("#55534d", 0.95),
    wood: std("#a9754a", 0.7),
    glass: std("#71879a", 0.08, 0.55),
    grass: std("#a8b78b", 1, 0, true),
    plinth: std("#e4e2db", 0.95),
    rim: std("#d3d0c7", 0.9),
    water: std("#4f7fae", 0.12, 0.3),
    leafA: std("#8ea671", 0.9, 0, true),
    leafB: std("#6d8a57", 0.9, 0, true),
    trunk: std("#6b5a48", 1),
    accent: new MeshStandardMaterial({ color: accent, roughness: 0.55, emissive: accent, emissiveIntensity: 0.08 }),
    bulb: new MeshStandardMaterial({ color: "#fff3d6", emissive: "#ffcf7a", emissiveIntensity: 0.3 }),
  };

  // ------------------------------------------------------------------ geometry
  const house = new Group();
  scene.add(house);
  const geos: BufferGeometry[] = [];
  const keep = <T extends BufferGeometry>(g: T) => (geos.push(g), g);
  const put = (geo: BufferGeometry, mat: MeshStandardMaterial, x: number, y: number, z: number, shadow = true) => {
    const m = new Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = true;
    house.add(m);
    return m;
  };
  const box = (w: number, h: number, d: number, mat: MeshStandardMaterial, x: number, y: number, z: number, shadow = true) => put(keep(new BoxGeometry(w, h, d)), mat, x, y, z, shadow);

  // base: a round stone plinth with a lawn on top
  put(keep(new CylinderGeometry(9.4, 9.9, 1.2, 72)), M.plinth, 0, -0.6, 0, false);
  put(keep(new CylinderGeometry(9.1, 9.1, 0.12, 72)), M.grass, 0, 0.06, 0, false);

  // ground floor: concrete core, wall of glass, wood slats, a yellow front door
  box(7.2, 3, 5.2, M.concrete, -0.4, G + 1.5, -0.2);
  box(4.6, 2.6, 0.06, M.glass, -0.3, G + 1.35, 2.43);
  const mullion = keep(new BoxGeometry(0.07, 2.6, 0.1));
  for (const x of [-2.6, -1.45, -0.3, 0.85, 2.0]) put(mullion, M.frame, x, G + 1.35, 2.47);
  const slat = keep(new BoxGeometry(0.07, 3, 0.14));
  for (let x = -3.95; x <= -2.74; x += 0.17) put(slat, M.wood, x, G + 1.5, 2.47);
  box(0.95, 2.3, 0.08, M.accent, 2.62, G + 1.15, 2.45);
  box(0.06, 0.5, 0.1, M.frame, 2.32, G + 1.2, 2.52, false);

  // upper floor: a cantilevered concrete frame with a wood ceiling and full-height glass
  const ux = 1.0;
  const top = G + 5.9;
  box(9.4, 0.32, 5.8, M.concrete, ux, G + 3.16, 0);
  box(9.4, 0.32, 5.8, M.concrete, ux, top - 0.16, 0);
  box(0.32, 2.9, 5.8, M.concrete, ux - 4.54, G + 4.45, 0);
  box(0.32, 2.9, 5.8, M.concrete, ux + 4.54, G + 4.45, 0);
  box(8.76, 0.05, 5.4, M.wood, ux, top - 0.345, 0, false);
  box(8.76, 2.26, 0.06, M.glass, ux, G + 4.45, 2.2);
  box(8.76, 2.26, 0.2, M.concrete, ux, G + 4.45, -2.6);
  const umul = keep(new BoxGeometry(0.07, 2.26, 0.1));
  for (const dx of [-3.3, -1.1, 1.1, 3.3]) put(umul, M.frame, ux + dx, G + 4.45, 2.24);
  box(9.4, 0.07, 0.03, M.accent, ux, top - 0.05, 2.915, false);
  box(1.2, 0.06, 0.5, M.bulb, ux - 1.6, top - 0.4, 0.6, false);
  box(1.2, 0.06, 0.5, M.bulb, ux + 2.0, top - 0.4, 0.6, false);

  // stone tower on the left with a slit window
  box(1.8, 6.6, 4.6, M.stone, -4.9, G + 3.3, -0.4);
  box(0.32, 4.8, 0.06, M.glass, -4.9, G + 3.5, 1.92);

  // deck, pool, path, garden lamps
  box(4.2, 0.1, 2.6, M.wood, -1.6, G + 0.05, 3.9);
  box(5.6, 0.18, 2.8, M.rim, 2.4, G + 0.09, 4.6);
  box(5.0, 0.04, 2.2, M.water, 2.4, G + 0.19, 4.6, false);
  const paver = keep(new BoxGeometry(1.0, 0.06, 0.55));
  for (const z of [5.8, 6.6, 7.4]) put(paver, M.rim, -1.6, G + 0.03, z, false);
  const post = keep(new CylinderGeometry(0.05, 0.06, 0.6, 8));
  const bulb = keep(new SphereGeometry(0.11, 12, 8));
  for (const [x, z] of [[-2.6, 5.6], [-0.6, 5.6], [-2.6, 7.2], [-0.6, 7.2]] as const) {
    put(post, M.frame, x, G + 0.3, z, false);
    put(bulb, M.bulb, x, G + 0.66, z, false);
  }

  // the LEADS touch: a yellow board on the lawn
  const sign = new Group();
  sign.position.set(-5.6, G, 4.5);
  sign.rotation.y = 0.55;
  const sp = new Mesh(keep(new BoxGeometry(0.09, 1.35, 0.09)), M.frame);
  sp.position.y = 0.67;
  sp.castShadow = true;
  const sb = new Mesh(keep(new BoxGeometry(1.3, 0.78, 0.07)), M.accent);
  sb.position.set(0, 1.2, 0.07);
  sb.castShadow = true;
  sign.add(sp, sb);
  house.add(sign);

  // trees and shrubs
  const trunk = keep(new CylinderGeometry(0.1, 0.15, 1, 7));
  const crown = keep(new IcosahedronGeometry(1, 1));
  const shrub = keep(new IcosahedronGeometry(0.45, 0));
  for (const [x, z, s] of [[-7.2, -2.6, 1.2], [6.9, -3.4, 1.4], [-6.9, 2.8, 0.9], [7.3, 1.6, 1.0], [-1.5, -7.2, 1.3], [3.6, -6.9, 1.0], [6.0, 5.6, 0.8]] as const) {
    const t = put(trunk, M.trunk, x, G + 0.7 * s, z);
    t.scale.set(1, 1.4 * s, 1);
    const a = put(crown, M.leafA, x, G + 2.1 * s, z);
    a.scale.setScalar(1.15 * s);
    const b = put(crown, M.leafB, x + 0.45 * s, G + 1.6 * s, z + 0.3 * s);
    b.scale.setScalar(0.72 * s);
  }
  for (const [x, z] of [[-3.4, 3.1], [3.9, 2.95], [5.5, 3.4], [-4.6, 2.6], [0.6, 7.6], [-3.6, -3.4]] as const) put(shrub, M.leafB, x, G + 0.3, z);

  // ------------------------------------------------------------------ light
  const hemi = new HemisphereLight("#ffffff", "#b9b4a8", 1.35);
  const sun = new DirectionalLight("#fff1d8", 2.7);
  sun.position.set(9, 15, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 45 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 3;
  const lampA = new PointLight("#ffbd66", 0, 10, 2);
  lampA.position.set(-0.3, G + 1.6, 4.2);
  const lampB = new PointLight("#ffbd66", 0, 10, 2);
  lampB.position.set(ux, G + 4.4, 3.8);
  scene.add(hemi, sun, lampA, lampB);

  function applyLook(dark: boolean) {
    const L = dark ? DUSK : DAY;
    M.plinth.color.set(L.plinth);
    M.grass.color.set(L.grass);
    M.glass.color.set(L.glass);
    M.glass.emissive.set(L.glow);
    M.glass.emissiveIntensity = L.glowI;
    M.water.emissive.set(dark ? "#1d4677" : "#000000");
    M.water.emissiveIntensity = L.waterGlowI;
    M.bulb.emissiveIntensity = L.bulbI;
    M.accent.emissiveIntensity = dark ? 0.28 : 0.08;
    lampA.intensity = L.lampI;
    lampB.intensity = L.lampI * 0.7;
    hemi.color.set(L.sky);
    hemi.groundColor.set(L.ground);
    hemi.intensity = L.hemiI;
    sun.color.set(L.sun);
    sun.intensity = L.sunI;
    scene.environmentIntensity = L.envI;
    renderer.toneMappingExposure = L.exposure;
    renderer.shadowMap.needsUpdate = true;
  }

  // ------------------------------------------------------------------ camera, input, loop
  let az = 0.62;
  let vel = 0;
  let radius = 31;
  let dragging = false;
  let dragX = 0;
  let dragT = 0;
  let dragged = false;
  const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  const anchors = opts.anchors.map((a) => ({ p: new Vector3(...a.pos), n: new Vector3(...a.normal) }));
  const tmp = new Vector3();
  const toCam = new Vector3();
  let w = 1;
  let h = 1;

  function place() {
    const r = host.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height)));
    const a = az + ptr.x * 0.14;
    const R = radius * (1 + p * 0.12);
    camera.position.set(target.x + R * Math.sin(a), 10.5 - ptr.y * 1.4 + p * 6, target.z + R * Math.cos(a));
    camera.lookAt(target.x, target.y - p * 1.2, target.z);
  }

  function draw() {
    place();
    renderer.render(scene, camera);
    if (!opts.onProject) return;
    opts.onProject(
      anchors.map(({ p, n }) => {
        tmp.copy(p).project(camera);
        toCam.copy(camera.position).sub(p).normalize();
        const facing = n.dot(toCam);
        return { x: ((tmp.x + 1) / 2) * w, y: ((1 - tmp.y) / 2) * h, vis: Math.min(1, Math.max(0, (facing - 0.15) * 3)) };
      }),
    );
  }

  let raf = 0;
  let last = 0;
  let acc = 0;
  let visible = true;
  const moving = () => dragging || Math.abs(vel) > 0.002 || Math.abs(ptr.tx - ptr.x) > 0.002 || Math.abs(ptr.ty - ptr.y) > 0.002;

  function frame(now: number) {
    raf = 0;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    if (acc >= FRAME) {
      const step = acc;
      acc = 0;
      if (!dragging) {
        az += (opts.reduced ? 0 : SPIN) * step + vel * step;
        vel *= Math.pow(0.05, step);
      }
      const k = Math.min(1, step * 4);
      ptr.x += (ptr.tx - ptr.x) * k;
      ptr.y += (ptr.ty - ptr.y) * k;
      draw();
    }
    if (visible && !document.hidden && (!opts.reduced || moving())) raf = requestAnimationFrame(frame);
  }
  function wake() {
    if (raf || !visible || document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function resize() {
    w = Math.max(1, host.clientWidth);
    h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    radius = 31 * Math.max(1, Math.min(1.7, 1.25 / camera.aspect));
    camera.updateProjectionMatrix();
    draw();
  }

  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    dragging = true;
    dragX = e.clientX;
    dragT = e.timeStamp;
    vel = 0;
    canvas.setPointerCapture(e.pointerId);
    host.classList.add("grabbing");
    wake();
  };
  const onDrag = (e: PointerEvent) => {
    if (!dragging) return;
    const d = (e.clientX - dragX) * 0.008;
    const t = Math.max(8, e.timeStamp - dragT) / 1000;
    az -= d;
    vel = Math.max(-4, Math.min(4, -d / t));
    dragX = e.clientX;
    dragT = e.timeStamp;
    if (!dragged && Math.abs(d) > 0) {
      dragged = true;
      opts.onFirstDrag?.();
    }
  };
  const onUp = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    if (e.timeStamp - dragT > 90) vel = 0;
    host.classList.remove("grabbing");
    wake();
  };
  const onHover = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    const r = host.getBoundingClientRect();
    ptr.tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
    ptr.ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
    wake();
  };
  const onLeave = () => {
    ptr.tx = 0;
    ptr.ty = 0;
    wake();
  };
  const onScroll = () => {
    if (opts.reduced) return;
    wake();
  };
  const onVis = () => wake();

  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onDrag);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  host.addEventListener("pointermove", onHover);
  host.addEventListener("pointerleave", onLeave);
  window.addEventListener("scroll", onScroll, { passive: true });
  document.addEventListener("visibilitychange", onVis);
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  const io = new IntersectionObserver(([e]) => {
    visible = !!e?.isIntersecting;
    if (visible) wake();
  });
  io.observe(host);

  applyLook(opts.dark);
  resize();
  wake();

  return {
    setDark(dark) {
      applyLook(dark);
      draw();
    },
    dispose() {
      cancelAnimationFrame(raf);
      raf = 0;
      visible = false;
      ro.disconnect();
      io.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onDrag);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      host.removeEventListener("pointermove", onHover);
      host.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVis);
      for (const g of geos) g.dispose();
      for (const m of Object.values(M)) m.dispose();
      env.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
