/* 3D WebGL space renderer: spectral stars, diffraction spikes, animated constellation pulses, volumetric nebulae, orbital astrolabe rings, galactic dust, camera easing, and HTML labels. */
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage,
  Euler, LineSegments, Matrix4, Mesh, MeshBasicMaterial, NormalBlending, PerspectiveCamera,
  Plane, PlaneGeometry, Points, Raycaster, Scene, ShaderMaterial, Sprite, SpriteMaterial, Texture, Vector2, Vector3, WebGLRenderer,
} from "three";
import { OrbitControls } from "../../vendor/three/addons/OrbitControls.js";
import { buildBrainShell } from "./brain";
import { HoloHands3D } from "./holoHands";
import { cloudTexture, glowTexture, light, nebulaSwirlTexture, prng, ringTexture, type RGB } from "./look";
import type { HandData } from "../stark/handTracker";

export type Hooks = {
  seen(): boolean; still(): boolean; density(): number; step(now: number): number;
  pulsing(): boolean; pick(i: number): void; hover(i: number): void;
  pull?(i: number, active: boolean, strength: number): void;
  labels?(): Label[]; label?(key: string): void;
};
export type Label = { i: number; text: string; cls: string; rank: number; p?: ArrayLike<number>; pr?: number; o?: number; key?: string; title?: string; color?: string; sub?: string };

const pointVert = (node: boolean) => `attribute float size,alpha,seed${node ? ",shape" : ""};attribute vec3 color;attribute vec2 fx;
uniform float uTime,uScale,uStill,uPr,uTw,uBootY,uBootBand,uWaveR,uWaveAmp;uniform vec3 uWaveOrigin;
varying vec3 vColor;varying float vAlpha,vRing,vSeed,vFlare${node ? ",vShape,vPx" : ""};
void main(){vec4 mv=modelViewMatrix*vec4(position,1.);float p=fx.x*(uStill>.5?.6:.5+.5*sin(uTime*2.2+seed*6.2832));
float tw=uTw*(1.-uStill)*${node ? ".26" : ".32"}*sin(uTime*(${node ? "1.05" : ".85"}+fract(seed*7.31)*2.4)+seed*6.2832);
float bootVis=uBootBand>.001?smoothstep(uBootY+uBootBand,uBootY-uBootBand*0.35,position.y):1.;
float bootCrest=uBootBand>.001?exp(-pow((position.y-uBootY)/max(uBootBand*0.55,1.),2.)):0.;
float wd=length(position-uWaveOrigin);
float wave=uWaveAmp>0.001?uWaveAmp*exp(-pow((wd-uWaveR)/max(uBootBand*0.9,28.),2.)):0.;
float flare=clamp(bootCrest*1.15+wave*1.1,0.,1.5);
gl_PointSize=clamp(size*(1.+.48*p+tw+flare*.42)*uScale/max(-mv.z,.001),${node ? "4.0" : "1.6"}*uPr,${node ? "190." : "130."}*uPr);
vColor=color;vAlpha=alpha*bootVis*(1.+.52*p+flare*.85)*(1.+${node ? ".65*" : ".9*"}tw);vRing=fx.y;vSeed=seed;vFlare=flare;${node ? "vShape=shape;vPx=gl_PointSize/uPr;" : ""}gl_Position=projectionMatrix*mv;}`;

const SFRAG = `uniform sampler2D uMap;uniform float uLight;varying vec3 vColor;varying float vAlpha,vRing,vSeed,vFlare;
void main(){vec2 q=gl_PointCoord-.5;float r=length(q)*2.;if(r>1.)discard;
float glow=texture2D(uMap,gl_PointCoord).a,core=smoothstep(.34,.18,r),ring=vRing*smoothstep(.09,0.,abs(r-.7));
if(uLight<.5){
  float c2=exp(-r*r*22.),halo=exp(-r*4.2)*.42;
  float glint=step(.82,vSeed)*.55*(exp(-abs(q.x)*62.)*exp(-abs(q.y)*6.5)+exp(-abs(q.y)*62.)*exp(-abs(q.x)*6.5));
  vec3 base=mix(vColor,vec3(0.45,0.95,1.),clamp(vFlare*0.65,0.,1.));
  vec3 col=mix(base,vec3(1.),clamp(c2*.78+glint*.6+vFlare*.4,0.,1.));
  float a=min(1.,(c2+halo+glint)*(1.-smoothstep(.76,1.,r)))*vAlpha;
  gl_FragColor=vec4(col,a);return;
}
vec3 col=mix(vColor,vec3(1.),core*.22*(1.-uLight));float a=max(core,glow*.35);
gl_FragColor=vec4(mix(col,vColor*.55,ring*.7),min(1.,(a+ring)*vAlpha));}`;

const FRAG = `uniform sampler2D uMap;uniform float uLight,uTime,uStill;varying vec3 vColor;varying float vAlpha,vRing,vSeed,vFlare,vShape,vPx;
void main(){vec2 q=gl_PointCoord-.5;float r=vShape>.5?(abs(q.x)+abs(q.y))*1.7:length(q)*2.;if(r>1.)discard;
float soft=texture2D(uMap,vec2(.5+.5*r,.5)).a,small=clamp((12.-vPx)/8.,0.,1.),core=smoothstep(.5+.45*small,.36+.4*small,r),ring=vRing*smoothstep(.09,0.,abs(r-.72));
if(uLight<.5){
  r=length(q)*2.;
  float c2=exp(-r*r*24.);
  float innerHalo=exp(-r*r*5.2)*.58;
  float outerCorona=exp(-r*3.1)*.26;
  float big=smoothstep(14.,44.,vPx);
  float sp4=(vShape>.5?.92:.36+.46*big+vFlare*.35)*(exp(-abs(q.x)*74.)*exp(-abs(q.y)*5.2)+exp(-abs(q.y)*74.)*exp(-abs(q.x)*5.2));
  vec2 qr=vec2(q.x+q.y,q.y-q.x)*.70710678;
  float sp8=(vShape>.5?.58:.18*big)*(exp(-abs(qr.x)*82.)*exp(-abs(qr.y)*7.0)+exp(-abs(qr.y)*82.)*exp(-abs(qr.x)*7.0));
  float diamond=vShape>.5?smoothstep(.24,.09,(abs(q.x)+abs(q.y))*1.7)*.55:0.;
  float ang=atan(q.y,q.x);
  float shimmer=uStill>.5?1.:(.76+.24*sin(ang*4.-uTime*2.6+vSeed*6.2832));
  float orbRing=vRing*(smoothstep(.085,0.,abs(r-.72))*shimmer+smoothstep(.055,0.,abs(r-.88))*.35);
  vec3 hot=mix(vColor,vec3(1.,0.99,0.97),.32);
  vec3 coronaCol=mix(vColor*vec3(0.85,0.92,1.15),hot,clamp(innerHalo,0.,1.));
  vec3 star=mix(coronaCol,vec3(1.),clamp(c2*.9+sp4*.65+sp8*.45+diamond+vFlare*.55,0.,1.));
  float energy=(c2*1.1+innerHalo+outerCorona+sp4+sp8+diamond)*(1.-smoothstep(.76,1.,r));
  gl_FragColor=vec4(mix(star,vec3(1.),orbRing*.78),min(1.,(energy+orbRing)*vAlpha));return;
}
gl_FragColor=vec4(mix(vColor,vColor*.55,ring*.7),min(1.,(max(core,soft*.12)+ring)*vAlpha));}`;

const LVERT = `attribute vec4 color;attribute float prog,seed;
uniform float uBootY,uBootBand,uWaveR,uWaveAmp;uniform vec3 uWaveOrigin;
varying vec4 vColor;varying float vProg,vSeed,vVis,vFlare;
void main(){
  vColor=color;vProg=prog;vSeed=seed;
  vVis=uBootBand>.001?smoothstep(uBootY+uBootBand,uBootY-uBootBand*0.35,position.y):1.;
  float bootCrest=uBootBand>.001?exp(-pow((position.y-uBootY)/max(uBootBand*0.55,1.),2.)):0.;
  float wd=length(position-uWaveOrigin);
  float wave=uWaveAmp>0.001?uWaveAmp*exp(-pow((wd-uWaveR)/max(uBootBand*0.9,28.),2.)):0.;
  vFlare=clamp(bootCrest*1.1+wave*1.1,0.,1.5);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;
const LFRAG = `uniform float uTime,uLight,uStill;varying vec4 vColor;varying float vProg,vSeed,vVis,vFlare;
void main(){
  if(vVis<=0.005)discard;
  if(uLight>.5||uStill>.5){gl_FragColor=vec4(vColor.rgb,vColor.a*vVis);return;}
  float speed=0.22+fract(vSeed*3.17)*0.24;
  float t=fract(vProg-uTime*speed+vSeed);
  float pulse=exp(-pow((t-0.5)*11.5,2.))*smoothstep(0.05,0.35,vColor.a);
  vec3 col=mix(vColor.rgb,vec3(0.65,0.97,1.),clamp(pulse*0.65+vFlare*0.75,0.,1.));
  col=mix(col,vec3(1.),clamp(pulse*0.4+vFlare*0.35,0.,1.));
  float a=min(1.,(vColor.a*(0.88+0.12*sin(vProg*3.14159))+pulse*0.42+vFlare*0.45)*vVis);
  gl_FragColor=vec4(col,a);
}`;

const mkMat = (vertexShader: string, fragmentShader: string, uniforms?: Record<string, { value: any }>) =>
  new ShaderMaterial({ vertexShader, fragmentShader, transparent: true, depthWrite: false, depthTest: false, ...(uniforms ? { uniforms } : {}) });
const setAttrs = (g: BufferGeometry, entries: [string, Float32Array, number][]) =>
  entries.forEach(([k, a, s]) => g.setAttribute(k, new BufferAttribute(a, s)));

export function box(el: HTMLElement) {
  const r = el.getBoundingClientRect(), z = parseFloat(document.documentElement.style.zoom) || 1;
  const ratio = el.offsetWidth ? r.width / el.offsetWidth : 1, up = Math.abs(ratio - z) <= Math.abs(ratio - 1) ? 1 : z;
  return { z, left: r.left * up, top: r.top * up, width: r.width * up / z, height: r.height * up / z };
}

function kth(a: Float64Array, n: number, k: number) {
  let lo = 0, hi = n - 1;
  while (lo < hi) {
    const x = a[(lo + hi) >> 1]; let i = lo, j = hi;
    while (i <= j) { while (a[i] < x) i++; while (a[j] > x) j--; if (i <= j) { const t = a[i]; a[i] = a[j]; a[j] = t; i++; j--; } }
    if (k <= j) hi = j; else if (k >= i) lo = i; else return a[k];
  }
  return a[k];
}
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

type CloudCluster = {
  g: number;
  core: Sprite;
  swirl: Sprite;
  ring: Mesh;
  ringMat: MeshBasicMaterial;
  ringOp: number;
  ringSpin: number;
  wisps: { s: Sprite; i: number; at: [number, number, number]; k: number; op: number; r: number; spin: number; accent: boolean }[];
};

export class Space {
  static FEW = 700;
  host: HTMLElement; canvas: HTMLCanvasElement; hooks: Hooks;
  renderer: WebGLRenderer; scene = new Scene(); camera: PerspectiveCamera; controls: any;
  n = 0; pos = new Float32Array(0); col = new Float32Array(0); size = new Float32Array(0); alpha = new Float32Array(0); fx = new Float32Array(0); shape = new Float32Array(0); seed = new Float32Array(0);
  pairs = new Uint32Array(0); lcol = new Float32Array(0); private lpos = new Float32Array(0);
  private vis = new Uint32Array(0); private nvis = 0; private dcol = new Float32Array(0);
  private lprog = new Float32Array(0); private lseed = new Float32Array(0);
  private pgeo = new BufferGeometry(); private lgeo = new BufferGeometry(); private sgeo = new BufferGeometry(); private dgeo = new BufferGeometry();
  private glow = glowTexture(); private ringTex = ringTexture(); private ringGeo = new PlaneGeometry(1, 1);
  private pmat: ShaderMaterial; private lmat: ShaderMaterial; private smat: ShaderMaterial; private dmat: ShaderMaterial;
  private points: Points; private lines: LineSegments; private stars: Points; private dust: Points;
  private bgeo: BufferGeometry | null = null; private blgeo: BufferGeometry | null = null;
  private bpts: Points | null = null; private blines: LineSegments | null = null;
  private brainScale = 0; private brainCenter = new Vector3();
  private bootStart = -1; private bootDur = 1350;
  private waveStart = -1; private waveDur = 1150; private waveAmp = 0; private waveOrigin = new Vector3();
  private backdrop: Sprite[] = [];
  private clouds: CloudCluster[] = [];
  private cloudMine: Int32Array[] = []; private cloudSized = 0; private cloudD = new Float64Array(0); private wasMoving = false;
  private cloudOf = new Int32Array(0); private cloudSig = ""; private cloudTex: Texture[] = []; private swirlTex: Texture[] = [];
  private starCol = new Float32Array(0); private starA = new Float32Array(0); private gone = false;
  private overlay: HTMLDivElement; private labels: Label[] = []; private tags = new Map<string, HTMLDivElement>();
  pointer: { x: number; y: number } | null = null; private lraf = 0; private hraf = 0;
  private anim: null | { t0: number; dur: number; t: [Vector3, Vector3]; p: [Vector3, Vector3] } = null;
  mine = false; private inset = 0; private insetTo = 0; private baseDamping = 0.12;
  raf = 0; private asked = false; private zoomGoal = 0; private then = 0; frames = 0; drawn = 0; private placed = 0;
  private down: null | { x: number; y: number; moved: boolean } = null; hovered = -1;
  private off: (() => void)[] = []; private v = new Vector3();
  private hands3d: HoloHands3D;
  private hands: HandData[] = [];
  private handMode: "none" | "pull" | "swivel" | "zoom" = "none";
  private handPrev = { x: 0, y: 0, hadPos: false, hadDual: false, dualDist: 0 };
  private handLostAt = 0;
  private handHover = -1;
  private pullHandIdx = -1;
  private ray = new Raycaster();
  private ndc = new Vector2();
  private pullIdx = -1;
  private pullRest = new Vector3();
  private pullPlane = new Plane();
  private pullOffset = new Vector3();
  private pullHit = new Vector3();
  private pullWorld = new Vector3();
  private pullCamDir = new Vector3();
  private stashedRest = new Map<number, [number, number, number]>();

  constructor(host: HTMLElement, hooks: Hooks) {
    this.host = host; this.hooks = hooks;
    this.canvas = Object.assign(document.createElement("canvas"), { className: "g3-canvas", tabIndex: -1 });
    this.overlay = Object.assign(document.createElement("div"), { className: "g3-labels" });
    host.prepend(this.overlay); host.prepend(this.canvas);
    try { this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: (window.devicePixelRatio || 1) < 2, alpha: true, powerPreference: "low-power" }); }
    catch (e) { this.canvas.remove(); this.overlay.remove(); throw e; }
    this.renderer.setClearColor(0x000000, 0);
    this.camera = new PerspectiveCamera(50, 1, 1, 40000);
    this.camera.position.set(0, 0, 600);
    const u = (still: number) => ({
      uMap: { value: this.glow }, uTime: { value: 0 }, uScale: { value: 300 }, uStill: { value: still }, uPr: { value: 1 }, uLight: { value: light() ? 1 : 0 }, uTw: { value: 0 },
      uBootY: { value: 1e6 }, uBootBand: { value: 0 }, uWaveOrigin: { value: new Vector3() }, uWaveR: { value: 0 }, uWaveAmp: { value: 0 },
    });
    this.pmat = mkMat(pointVert(true), FRAG, u(0));
    this.lmat = mkMat(LVERT, LFRAG, {
      uTime: { value: 0 }, uLight: { value: light() ? 1 : 0 }, uStill: { value: 0 },
      uBootY: { value: 1e6 }, uBootBand: { value: 0 }, uWaveOrigin: { value: new Vector3() }, uWaveR: { value: 0 }, uWaveAmp: { value: 0 },
    });
    this.smat = mkMat(pointVert(false), SFRAG, u(0));
    this.dmat = mkMat(pointVert(false), SFRAG, u(0));
    this.points = new Points(this.pgeo, this.pmat); this.lines = new LineSegments(this.lgeo, this.lmat);
    this.stars = new Points(this.sgeo, this.smat); this.dust = new Points(this.dgeo, this.dmat);
    for (const o of [this.points, this.lines, this.stars, this.dust]) o.frustumCulled = false;
    this.stars.renderOrder = -1.5; this.dust.renderOrder = -0.3; this.lines.renderOrder = 0; this.points.renderOrder = 1;
    this.scene.add(this.stars, this.dust, this.lines, this.points);
    this.hands3d = new HoloHands3D(this.scene);
    this.makeStars(); this.makeDust(); this.makeBackdrop(); this.theme();
    const c: any = this.controls = new OrbitControls(this.camera, this.canvas);
    Object.assign(c, { enableDamping: !hooks.still(), enableZoom: false, dampingFactor: 0.12, rotateSpeed: 0.7, zoomSpeed: 0.9, minDistance: 4, maxDistance: 30000 });
    c.addEventListener("change", () => this.need());
    c.addEventListener("start", () => { this.mine = true; this.anim = null; });
    this.events(); this.resize();
  }

  private makeStars() {
    const n = 7400, few = Space.FEW, p = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), alpha = new Float32Array(n), fx = new Float32Array(n * 2), ph = new Float32Array(n);
    this.starCol = new Float32Array(n * 3); this.starA = new Float32Array(n);
    const { rnd, gauss } = prng(7), tilt = new Matrix4().makeRotationFromEuler(new Euler(0.46, 0.12, 0.54)), v = new Vector3();
    for (let i = 0; i < n; i++) {
      const band = i >= few && rnd() < 0.48, r = 8500 + rnd() * 10500;
      if (band) { const a = rnd() * 6.2832, lat = gauss() * 0.11; v.set(Math.cos(a) * Math.cos(lat), Math.sin(lat), Math.sin(a) * Math.cos(lat)).applyMatrix4(tilt); }
      else { const u = rnd() * 2 - 1, a = rnd() * 6.2832, s = Math.sqrt(1 - u * u); v.set(Math.cos(a) * s, u, Math.sin(a) * s); }
      p[i * 3] = v.x * r; p[i * 3 + 1] = v.y * r; p[i * 3 + 2] = v.z * r;
      const bright = Math.pow(rnd(), band ? 6.5 : 3.8), w = rnd();
      size[i] = i < few ? 22 + rnd() * 54 : (band ? 13 : 16) + bright * 95;
      this.starA[i] = i < few ? 0.18 + rnd() * 0.38 : (band ? 0.11 : 0.14) + Math.min(0.86, bright * 1.35 + rnd() * 0.28);
      this.starCol.set(
        w < 0.08 ? [1.0, 0.72, 0.54]
          : w < 0.22 ? [1.0, 0.90, 0.74]
          : w < 0.38 ? [0.68, 0.86, 1.0]
          : w < 0.46 ? [0.82, 0.72, 1.0]
          : [0.97, 0.98, 1.0],
        i * 3,
      );
      ph[i] = rnd();
    }
    setAttrs(this.sgeo, [["position", p, 3], ["color", col, 3], ["size", size, 1], ["alpha", alpha, 1], ["fx", fx, 2], ["seed", ph, 1]]);
  }

  /* Midground ambient cosmic stardust motes floating in 3D volume for parallax depth. */
  private makeDust() {
    const n = 360, p = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), alpha = new Float32Array(n), fx = new Float32Array(n * 2), ph = new Float32Array(n);
    const { rnd, gauss } = prng(4099);
    for (let i = 0; i < n; i++) {
      p[i * 3] = gauss() * 920; p[i * 3 + 1] = gauss() * 620; p[i * 3 + 2] = gauss() * 920;
      const w = rnd();
      col.set(w < 0.35 ? [0.46, 0.82, 1.0] : w < 0.65 ? [0.76, 0.60, 1.0] : w < 0.85 ? [1.0, 0.76, 0.56] : [0.52, 0.98, 0.84], i * 3);
      size[i] = 3.5 + rnd() * 7.5;
      alpha[i] = 0.16 + rnd() * 0.34;
      fx[i * 2] = 0.35;
      ph[i] = rnd();
    }
    setAttrs(this.dgeo, [["position", p, 3], ["color", col, 3], ["size", size, 1], ["alpha", alpha, 1], ["fx", fx, 2], ["seed", ph, 1]]);
  }

  /* Subtle distant Milky Way galactic dust band framing the foreground clusters. */
  private makeBackdrop() {
    if (!this.cloudTex.length) this.cloudTex = [1, 2, 3, 4].map(cloudTexture);
    const { rnd, gauss } = prng(9103), tilt = new Matrix4().makeRotationFromEuler(new Euler(0.46, 0.12, 0.54)), v = new Vector3();
    const hues: RGB[] = [[0.14, 0.34, 0.88], [0.48, 0.22, 0.84], [0.10, 0.52, 0.78], [0.74, 0.28, 0.64], [0.22, 0.42, 0.92]];
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * 6.2832 + rnd() * 0.25, lat = gauss() * 0.14, dist = 12500 + rnd() * 3500;
      v.set(Math.cos(a) * Math.cos(lat), Math.sin(lat), Math.sin(a) * Math.cos(lat)).applyMatrix4(tilt).multiplyScalar(dist);
      const h = hues[i % hues.length];
      const mat = new SpriteMaterial({
        map: this.cloudTex[i % this.cloudTex.length],
        color: new Color(h[0], h[1], h[2]),
        transparent: true,
        opacity: 0.055 + rnd() * 0.04,
        blending: AdditiveBlending,
        depthWrite: false,
        depthTest: false,
      });
      mat.rotation = rnd() * 6.2832;
      const sp = new Sprite(mat);
      sp.position.copy(v);
      const sc = 4800 + rnd() * 4200;
      sp.scale.set(sc * 1.45, sc * 0.85, 1);
      sp.renderOrder = -2;
      sp.frustumCulled = false;
      this.scene.add(sp);
      this.backdrop.push(sp);
    }
  }

  private setU(k: string, v: number) {
    this.pmat.uniforms[k].value = this.smat.uniforms[k].value = this.dmat.uniforms[k].value = v;
    if (k in this.lmat.uniforms) this.lmat.uniforms[k].value = v;
  }

  theme() {
    const lit = light(), blend = lit ? NormalBlending : AdditiveBlending;
    for (const m of [this.smat, this.dmat, this.lmat, this.pmat]) { m.blending = blend; m.needsUpdate = true; }
    this.setU("uLight", lit ? 1 : 0); this.setU("uTw", lit ? 0 : 1);
    const sc = this.sgeo.getAttribute("color") as BufferAttribute, sa = this.sgeo.getAttribute("alpha") as BufferAttribute;
    for (let i = 0; i < sc.count; i++) {
      if (lit) sc.setXYZ(i, 0.35, 0.38, 0.5); else sc.setXYZ(i, this.starCol[i * 3], this.starCol[i * 3 + 1], this.starCol[i * 3 + 2]);
      sa.setX(i, lit && i >= Space.FEW ? 0 : this.starA[i]);
    }
    sc.needsUpdate = sa.needsUpdate = true;
    this.stars.visible = true;
    this.dust.visible = !lit;
    if (this.bpts) this.bpts.visible = !lit;
    if (this.blines) this.blines.visible = !lit;
    for (const b of this.backdrop) b.visible = !lit;
    this.host.classList.toggle("g3-space", !lit);
    for (const c of this.clouds) {
      c.core.visible = !lit; c.swirl.visible = !lit; c.ring.visible = !lit && !this.brainScale;
      for (const w of c.wisps) w.s.visible = !lit;
    }
    this.need();
  }

  /* Enable the 3D holographic neural brain shell around the Knowledge graph. */
  setBrainMode(scale: number, center?: [number, number, number]) {
    this.clearBrain();
    this.brainScale = scale;
    if (center) this.brainCenter.set(center[0], center[1], center[2]);
    else this.brainCenter.set(0, 0, 0);
    if (scale <= 0) return;
    const data = buildBrainShell(scale);
    this.bgeo = new BufferGeometry();
    setAttrs(this.bgeo, [
      ["position", data.positions, 3],
      ["color", data.colors, 3],
      ["size", data.sizes, 1],
      ["alpha", data.alphas, 1],
      ["fx", data.fx, 2],
      ["seed", data.seeds, 1],
    ]);
    this.bpts = new Points(this.bgeo, this.dmat);
    this.bpts.position.copy(this.brainCenter);
    this.bpts.renderOrder = -0.25;
    this.bpts.frustumCulled = false;
    this.bpts.visible = !light();
    this.scene.add(this.bpts);

    this.blgeo = new BufferGeometry();
    setAttrs(this.blgeo, [
      ["position", data.linePos, 3],
      ["color", data.lineCol, 4],
      ["prog", data.lineProg, 1],
      ["seed", data.lineSeed, 1],
    ]);
    this.blines = new LineSegments(this.blgeo, this.lmat);
    this.blines.position.copy(this.brainCenter);
    this.blines.renderOrder = -0.28;
    this.blines.frustumCulled = false;
    this.blines.visible = !light();
    this.scene.add(this.blines);

    // Hide planetary astrolabe rings in brain mode so the 3D brain silhouette is pure and unmistakable
    for (const c of this.clouds) c.ring.visible = false;
    // Set an iconic 3/4 profile camera angle showing both hemispheres + frontal/occipital/brainstem silhouette
    const dist = this.distFor(scale * 1.44);
    this.camera.position.set(this.brainCenter.x + dist * 0.18, this.brainCenter.y + dist * 0.14, this.brainCenter.z + dist * 0.97);
    this.controls.target.copy(this.brainCenter).add(new Vector3(0, -scale * 0.08, 0));
    this.controls.update();
    this.triggerBoot();
    this.need();
  }

  /* Replay the upward brainstem-to-cortex holographic boot sweep. */
  triggerBoot() {
    if (this.brainScale <= 0 || this.hooks.still()) {
      this.bootStart = -1;
      for (const m of [this.pmat, this.dmat, this.lmat]) { m.uniforms.uBootY.value = 1e6; m.uniforms.uBootBand.value = 0; }
      return;
    }
    this.bootStart = performance.now();
    this.need();
  }

  /* Fire a 3D spherical electrical cascade wave radiating from a brain lobe or neuron. */
  fireCascade(origin: ArrayLike<number>, intensity = 1) {
    if (this.hooks.still() || light()) return;
    this.waveOrigin.set(origin[0] || 0, origin[1] || 0, origin[2] || 0);
    this.waveStart = performance.now();
    this.waveAmp = Math.max(0.25, Math.min(1.5, intensity));
    for (const m of [this.pmat, this.dmat, this.lmat]) m.uniforms.uWaveOrigin.value.copy(this.waveOrigin);
    this.need();
  }

  private clearBrain() {
    if (this.bpts) { this.scene.remove(this.bpts); this.bpts = null; }
    if (this.blines) { this.scene.remove(this.blines); this.blines = null; }
    if (this.bgeo) { this.bgeo.dispose(); this.bgeo = null; }
    if (this.blgeo) { this.blgeo.dispose(); this.blgeo = null; }
  }

  setNodes(pos: any, n: number) {
    this.n = n; this.pos = pos;
    this.pullIdx = -1;
    this.pullHandIdx = -1;
    this.stashedRest.clear();
    if (this.col.length !== n * 3) { this.col = new Float32Array(n * 3); this.size = new Float32Array(n).fill(4); this.alpha = new Float32Array(n).fill(1); this.fx = new Float32Array(n * 2); this.shape = new Float32Array(n); }
    if (this.seed.length !== n) { this.seed = new Float32Array(n); for (let i = 0; i < n; i++) { const x = Math.sin(i * 12.9898 + 4.1414) * 43758.5453; this.seed[i] = x - Math.floor(x); } }
    setAttrs(this.pgeo, [["position", pos, 3], ["color", this.col, 3], ["size", this.size, 1], ["alpha", this.alpha, 1], ["fx", this.fx, 2], ["shape", this.shape, 1], ["seed", this.seed, 1]]);
    this.pgeo.setDrawRange(0, n); this.hovered = -1;
  }

  setLinks(pairs: ArrayLike<number>) {
    this.pairs = Uint32Array.from(pairs);
    const m = this.pairs.length / 2;
    this.lpos = new Float32Array(m * 6); this.lcol = new Float32Array(m * 8); this.dcol = new Float32Array(m * 8);
    this.lprog = new Float32Array(m * 2); this.lseed = new Float32Array(m * 2);
    for (let i = 0; i < m; i++) {
      this.lprog[i * 2] = 0; this.lprog[i * 2 + 1] = 1;
      const sd = Math.abs(Math.sin(i * 12.9898 + 1.234) * 43758.5453) % 1;
      this.lseed[i * 2] = sd; this.lseed[i * 2 + 1] = sd;
    }
    this.vis = new Uint32Array(m); this.nvis = 0;
    this.lgeo.setAttribute("position", new BufferAttribute(this.lpos, 3).setUsage(DynamicDrawUsage));
    this.lgeo.setAttribute("color", new BufferAttribute(this.dcol, 4).setUsage(DynamicDrawUsage));
    this.lgeo.setAttribute("prog", new BufferAttribute(this.lprog, 1));
    this.lgeo.setAttribute("seed", new BufferAttribute(this.lseed, 1));
    this.lgeo.setDrawRange(0, 0); this.moved();
  }

  moved() {
    const p = this.pos, L = this.pairs, lp = this.lpos, V = this.vis;
    for (let k = 0; k < this.nvis; k++) {
      const e = V[k], a = L[e * 2] * 3, b = L[e * 2 + 1] * 3, o = k * 6;
      lp[o] = p[a]; lp[o + 1] = p[a + 1]; lp[o + 2] = p[a + 2]; lp[o + 3] = p[b]; lp[o + 4] = p[b + 1]; lp[o + 5] = p[b + 2];
    }
    const pa = this.pgeo.getAttribute("position"), la = this.lgeo.getAttribute("position") as BufferAttribute;
    if (pa) pa.needsUpdate = true;
    if (la && this.nvis) { la.clearUpdateRanges(); la.addUpdateRange(0, this.nvis * 6); la.needsUpdate = true; }
    this.placeClouds();
  }

  private clearClouds() {
    for (const c of this.clouds) {
      this.scene.remove(c.core); c.core.material.dispose();
      this.scene.remove(c.swirl); c.swirl.material.dispose();
      this.scene.remove(c.ring); c.ringMat.dispose();
      for (const w of c.wisps) { this.scene.remove(w.s); w.s.material.dispose(); }
    }
    this.clouds = [];
  }

  setClouds(of: ArrayLike<number>, colors: RGB[], accents?: RGB[]) {
    let same = of.length === this.cloudOf.length;
    for (let i = 0; same && i < of.length; i++) if (of[i] !== this.cloudOf[i]) same = false;
    if (!same) { this.cloudOf = Int32Array.from(of); this.cloudMine = []; }
    const count = new Array(colors.length).fill(0), lim = Math.min(this.n, this.cloudOf.length);
    for (let i = 0; i < lim; i++) { const g = this.cloudOf[i]; if (g >= 0 && g < colors.length) count[g]++; }
    const sig = count.join(","), fresh = sig !== this.cloudSig;
    if (fresh) {
      this.cloudSig = sig; this.cloudMine = []; this.clearClouds();
      if (!this.cloudTex.length) this.cloudTex = [1, 2, 3, 4].map(cloudTexture);
      if (!this.swirlTex.length) this.swirlTex = [1, 2, 3].map(nebulaSwirlTexture);
      const lit = light(), sprite = (map: Texture, op: number, order = -0.5) => {
        const s = new Sprite(new SpriteMaterial({ map, transparent: true, opacity: op, blending: AdditiveBlending, depthWrite: false, depthTest: false }));
        s.renderOrder = order; s.visible = !lit; this.scene.add(s); return s;
      };
      const members: number[][] = count.map(() => []);
      for (let i = 0; i < lim; i++) { const g = this.cloudOf[i]; if (g >= 0 && g < colors.length) members[g].push(i); }
      count.forEach((m, g) => {
        if (!m) return;
        const { rnd, gauss } = prng(g * 7919 + 13), k = Math.min(48, 6 + Math.round(m / 8)), fade = 42 / (k * 4 + 20) + 0.62, wisps = [];
        for (let j = 0; j < k; j++) {
          const isAccent = j % 3 === 0;
          const op = (0.06 + rnd() * 0.06) * fade * (isAccent ? 1.15 : 1), s = sprite(this.cloudTex[j % 4], op, -0.5);
          s.material.rotation = rnd() * 6.2832;
          wisps.push({
            s, i: members[g][Math.floor(rnd() * m)],
            at: [gauss() * 0.36, gauss() * 0.26, gauss() * 0.36] as [number, number, number],
            k: (2.3 + rnd() * 1.9) * (isAccent ? 1.7 : 1.45), op, r: 40,
            spin: (rnd() < 0.5 ? -1 : 1) * (0.012 + rnd() * 0.02),
            accent: isAccent,
          });
        }
        const swirl = sprite(this.swirlTex[g % this.swirlTex.length], 0.16, -0.6);
        swirl.material.rotation = rnd() * 6.2832;
        const ringOp = m === 1 ? 0.42 : 0.26;
        const ringMat = new MeshBasicMaterial({ map: this.ringTex, transparent: true, opacity: ringOp, blending: AdditiveBlending, side: DoubleSide, depthWrite: false, depthTest: false });
        const ring = new Mesh(this.ringGeo, ringMat);
        ring.rotation.set(1.08 + (rnd() - 0.5) * 0.45, (rnd() - 0.5) * 0.5, rnd() * 6.2832);
        ring.renderOrder = -0.35; ring.frustumCulled = false; ring.visible = !lit && !this.brainScale;
        this.scene.add(ring);
        this.clouds.push({ g, core: sprite(this.glow, 0.13, -0.45), swirl, ring, ringMat, ringOp, ringSpin: (g % 2 ? -1 : 1) * (0.045 + rnd() * 0.03), wisps });
      });
    }
    const enrich = (g: RGB) => {
      const l = (g[0] + g[1] + g[2]) / 3, rich = (v: number) => Math.max(0, Math.min(1, l + (v - l) * 1.45));
      return new Color(rich(g[0]), rich(g[1]), rich(g[2]));
    };
    for (const c of this.clouds) {
      const pri = enrich(colors[c.g] || [0.4, 0.85, 1.0]);
      const acc = enrich((accents && accents[c.g]) || colors[c.g] || [0.5, 0.4, 1.0]);
      c.core.material.color.copy(pri).lerp(new Color(1, 1, 1), 0.18);
      c.swirl.material.color.copy(acc);
      c.ringMat.color.copy(pri).lerp(acc, 0.32);
      for (const w of c.wisps) w.s.material.color.copy(w.accent ? acc : pri);
    }
    if (!same || fresh) this.placeClouds(true);
    this.need();
  }

  private thin() {
    if (!this.clouds.length || light()) return;
    const cam = this.camera.position, fade = (pos: Vector3, scaleX: number) => Math.max(0, Math.min(1, (cam.distanceTo(pos) - scaleX * 0.12) / (scaleX * 0.5)));
    for (const c of this.clouds) {
      const f = fade(c.core.position, c.core.scale.x); c.core.material.opacity = 0.13 * f; c.core.visible = f > 0.01;
      const fs = fade(c.swirl.position, c.swirl.scale.x); c.swirl.material.opacity = 0.16 * fs; c.swirl.visible = fs > 0.01;
      const fr = fade(c.ring.position, c.ring.scale.x * 0.72); c.ringMat.opacity = c.ringOp * fr; c.ring.visible = !this.brainScale && fr > 0.01;
      for (const w of c.wisps) { const g = fade(w.s.position, w.s.scale.x); w.s.material.opacity = w.op * g; w.s.visible = g > 0.01; }
    }
  }

  private placeClouds(force = false) {
    if (!this.clouds.length) return;
    const G = this.clouds.reduce((m, c) => Math.max(m, c.g + 1), 0), sum = new Float64Array(G * 4), p = this.pos, of = this.cloudOf, n = Math.min(this.n, of.length);
    for (let i = 0; i < n; i++) { const g = of[i]; if (g >= 0 && g < G) { sum[g * 4] += p[i * 3]; sum[g * 4 + 1] += p[i * 3 + 1]; sum[g * 4 + 2] += p[i * 3 + 2]; sum[g * 4 + 3]++; } }
    const spread = new Float64Array(G);
    for (let i = 0; i < n; i++) {
      const g = of[i], m = g >= 0 && g < G ? sum[g * 4 + 3] : 0; if (!m) continue;
      spread[g] += (p[i * 3] - sum[g * 4] / m) ** 2 + (p[i * 3 + 1] - sum[g * 4 + 1] / m) ** 2 + (p[i * 3 + 2] - sum[g * 4 + 2] / m) ** 2;
    }
    const now = performance.now(), size = force || !this.cloudMine.length || now - this.cloudSized > 330;
    if (size) {
      this.cloudSized = now;
      if (this.cloudMine.length !== G) {
        const mine: number[][] = Array.from({ length: G }, () => []);
        for (let i = 0; i < n; i++) { const g = of[i]; if (g >= 0 && g < G) mine[g].push(i); }
        this.cloudMine = mine.map((l) => Int32Array.from(l));
      }
    }
    for (const c of this.clouds) {
      const m = sum[c.g * 4 + 3]; if (!m) continue;
      const cx = sum[c.g * 4] / m, cy = sum[c.g * 4 + 1] / m, cz = sum[c.g * 4 + 2] / m, s = Math.max(24, Math.sqrt(spread[c.g] / (3 * m)));
      const q = Math.min(m - 1, Math.max(6, Math.round(m / Math.max(1, c.wisps.length)))), list = this.cloudMine[c.g];
      let local = 0;
      if (this.cloudD.length < list.length) this.cloudD = new Float64Array(list.length);
      for (const w of c.wisps) {
        const a = w.i * 3;
        if (size) {
          const d = this.cloudD;
          for (let k = 0; k < list.length; k++) { const j = list[k] * 3; d[k] = (p[j] - p[a]) ** 2 + (p[j + 1] - p[a + 1]) ** 2 + (p[j + 2] - p[a + 2]) ** 2; }
          w.r = Math.max(40, Math.min(Math.max(40, s), Math.sqrt(kth(d, list.length, q)) * 0.72));
        }
        const r = w.r; local += r;
        w.s.position.set(p[a] + w.at[0] * r, p[a] + w.at[1] * r, p[a + 2] + w.at[2] * r);
        w.s.position.set(p[a] + w.at[0] * r, p[a + 1] + w.at[1] * r, p[a + 2] + w.at[2] * r);
        w.s.scale.set(w.k * r, w.k * r, 1);
      }
      const r = c.wisps.length ? local / c.wisps.length : s;
      const clusterSpan = Math.max(r * 1.45, s * 2.15);
      c.core.position.set(cx, cy, cz); c.core.scale.set(r * 2.8, r * 2.8, 1);
      c.swirl.position.set(cx, cy, cz); c.swirl.scale.set(clusterSpan * 2.5, clusterSpan * 2.5, 1);
      c.ring.position.set(cx, cy, cz); c.ring.scale.set(clusterSpan * 2.05, clusterSpan * 2.05, 1);
    }
  }

  sized() { const a = this.pgeo.getAttribute("size"); if (a) a.needsUpdate = true; this.need(); }
  looked() {
    for (const k of ["color", "size", "alpha", "fx", "shape"]) { const a = this.pgeo.getAttribute(k); if (a) a.needsUpdate = true; }
    const C = this.lcol, D = this.dcol, V = this.vis, m = this.pairs.length / 2; let k = 0;
    for (let e = 0; e < m; e++) {
      if (C[e * 8 + 3] <= 0.001 && C[e * 8 + 7] <= 0.001) continue;
      V[k] = e; for (let j = 0; j < 8; j++) D[k * 8 + j] = C[e * 8 + j]; k++;
    }
    this.nvis = k; this.lgeo.setDrawRange(0, k * 2);
    const lc = this.lgeo.getAttribute("color") as BufferAttribute;
    if (lc && k) { lc.clearUpdateRanges(); lc.addUpdateRange(0, k * 8); lc.needsUpdate = true; }
    this.moved(); this.need();
  }
  setLabels(list: Label[]) { this.labels = list.slice().sort((a, b) => a.rank - b.rank); this.need(); }

  at(i: number) {
    const a = this.project(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]);
    if (!a) return null;
    const f = this.host.clientHeight / (2 * Math.tan(this.camera.fov * Math.PI / 360));
    return { x: a.x, y: a.y, depth: a.depth, r: this.size[i] * 0.3 * f / a.depth };
  }
  project(x: number, y: number, z: number) {
    const v = this.v.set(x, y, z).applyMatrix4(this.camera.matrixWorldInverse), depth = -v.z;
    v.applyMatrix4(this.camera.projectionMatrix);
    if (depth <= 0 || v.z > 1) return null;
    return { x: (v.x + 1) / 2 * this.host.clientWidth, y: (1 - v.y) / 2 * this.host.clientHeight, depth };
  }
  screen(i: number) { const b = box(this.host), a = this.n > i ? this.at(i) : null; return a ? { x: a.x * b.z + b.left, y: a.y * b.z + b.top } : { x: 0, y: 0 }; }
  hit(x: number, y: number) {
    let best = -1, bd = 1e9;
    this.camera.updateMatrixWorld();
    for (let i = 0; i < this.n; i++) {
      if (this.alpha[i] <= 0.01) continue;
      const a = this.at(i); if (!a) continue;
      const d = Math.hypot(a.x - x, a.y - y), score = d + a.depth * 1e-4;
      if (d < Math.max(5, a.r) + 4 && score < bd) { bd = score; best = i; }
    }
    return best;
  }

  /* Generous fingertip hit-test for midair hand targeting & pulling brain nodes. */
  hitNear(x: number, y: number, maxRadius = 76) {
    let best = -1, bd = 1e9;
    this.camera.updateMatrixWorld();
    for (let i = 0; i < this.n; i++) {
      if (this.alpha[i] <= 0.01) continue;
      const a = this.at(i); if (!a) continue;
      const d = Math.hypot(a.x - x, a.y - y);
      const limit = Math.max(maxRadius, a.r + 20);
      if (d <= limit) {
        const score = d + a.depth * 0.008;
        if (score < bd) { bd = score; best = i; }
      }
    }
    return best;
  }

  setHands(hands: HandData[]) {
    const had = this.hands.length > 0;
    this.hands = hands;
    if (hands.length > 0 || had || this.pullIdx >= 0) this.need();
  }

  hasStashed(): boolean { return this.stashedRest.size > 0; }
  isStashed(i: number): boolean { return this.stashedRest.has(i); }
  stashedIndices(): number[] { return Array.from(this.stashedRest.keys()); }

  /* Reset all purely visual hand-moved nodes back to their exact original brain positions. */
  resetStashedNodes() {
    if (!this.stashedRest.size && this.pullIdx < 0) return;
    for (const [idx, rest] of this.stashedRest) {
      if (idx >= 0 && idx < this.n) {
        this.pos[idx * 3] = rest[0];
        this.pos[idx * 3 + 1] = rest[1];
        this.pos[idx * 3 + 2] = rest[2];
      }
    }
    this.stashedRest.clear();
    this.pullIdx = -1;
    this.pullHandIdx = -1;
    this.handMode = "none";
    this.moved();
  }

  private releasePulledNode() {
    if (this.pullIdx < 0) return;
    const idx = this.pullIdx;
    // Leave the node visually parked wherever the user placed it; if placed right back near home, snap cleanly home
    const rest = this.stashedRest.get(idx);
    if (rest && idx >= 0 && idx < this.n) {
      const o = idx * 3;
      if (Math.hypot(this.pos[o] - rest[0], this.pos[o + 1] - rest[1], this.pos[o + 2] - rest[2]) < 14) {
        this.pos[o] = rest[0]; this.pos[o + 1] = rest[1]; this.pos[o + 2] = rest[2];
        this.stashedRest.delete(idx);
        this.moved();
      }
    }
    this.pullIdx = -1;
    this.pullHandIdx = -1;
    this.hooks.pull?.(idx, false, 0);
  }

  /* Project the 3D brain ellipsoid onto the viewport to distinguish pinching the brain vs pinching the side. */
  private brainScreenBounds(): { cx: number; cy: number; rx: number; ry: number } | null {
    const s = this.brainScale;
    if (s <= 0) return null;
    this.camera.updateMatrixWorld();
    const bc = this.brainCenter;
    const ax = 1.32 * s, ay = 0.96 * s, az = 0.84 * s;
    const dx = ax * 0.76, dy = ay * 0.76, dz = az * 0.76;
    const samples: [number, number, number][] = [
      [ax, 0, 0], [-ax, 0, 0], [0, ay, 0], [0, -ay * 1.12, 0], [0, 0, az], [0, 0, -az],
      [dx, dy, dz], [dx, dy, -dz], [dx, -dy, dz], [dx, -dy, -dz],
      [-dx, dy, dz], [-dx, dy, -dz], [-dx, -dy, dz], [-dx, -dy, -dz],
    ];
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    let count = 0;
    for (const [ox, oy, oz] of samples) {
      const p = this.project(bc.x + ox, bc.y + oy, bc.z + oz);
      if (!p) continue;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
      count++;
    }
    if (count < 4) return null;
    return {
      cx: (minX + maxX) * 0.5,
      cy: (minY + maxY) * 0.5,
      rx: Math.max(44, (maxX - minX) * 0.5),
      ry: Math.max(44, (maxY - minY) * 0.5),
    };
  }

  private isOnBrain(px: number, py: number): { onBrain: boolean; radiusPx: number } {
    const b = this.brainScreenBounds();
    if (!b) return { onBrain: false, radiusPx: 76 };
    const nx = (px - b.cx) / b.rx;
    const ny = (py - b.cy) / b.ry;
    return { onBrain: nx * nx + ny * ny <= 1.0, radiusPx: Math.max(b.rx, b.ry) };
  }

  private applyHandGestures(dt: number) {
    const hands = this.hands;
    const now = performance.now();
    const sec = Math.min(0.05, Math.max(0.001, dt / 1000));

    if (!hands.length) {
      if (!this.handLostAt) this.handLostAt = now;
      if (now - this.handLostAt > 240) {
        this.releasePulledNode();
        if (this.handHover >= 0 && !this.pointer) {
          this.handHover = -1;
          if (this.hovered >= 0) { this.hovered = -1; this.hooks.hover(-1); }
        }
        this.handMode = "none";
        this.handPrev.hadPos = false;
        this.handPrev.hadDual = false;
      }
      return;
    }
    this.handLostAt = 0;

    // Collect currently pinching hands with their index into `hands`
    const pinched: { hand: HandData; idx: number }[] = [];
    for (let i = 0; i < hands.length; i++) {
      if (hands[i].pinching) pinched.push({ hand: hands[i], idx: i });
    }

    const c = this.controls;

    // 1. Not pinching (0 hands pinched): just render the holographic hands peacefully — zero swivel/zoom/pull
    if (pinched.length === 0) {
      this.releasePulledNode();
      this.handMode = "none";
      this.handPrev.hadPos = false;
      this.handPrev.hadDual = false;
      if (this.handHover >= 0 && !this.pointer) {
        this.handHover = -1;
        if (this.hovered >= 0) { this.hovered = -1; this.hooks.hover(-1); }
      }
      return;
    }

    // 2. Both hands pinched: hands closer together -> ZOOM IN, hands farther apart -> ZOOM OUT
    if (pinched.length >= 2) {
      this.releasePulledNode();
      this.handMode = "zoom";
      const h0 = pinched[0].hand, h1 = pinched[1].hand;
      const dist = Math.hypot(h1.pinchPoint[0] - h0.pinchPoint[0], h1.pinchPoint[1] - h0.pinchPoint[1]);
      if (this.handPrev.hadDual) {
        const dd = dist - this.handPrev.dualDist;
        if (Math.abs(dd) > 0.0015) {
          this.mine = true; this.anim = null;
          const cur = this.zoomGoal || this.camera.position.distanceTo(c.target);
          // dd < 0 (closer together) => factor < 1 => zoom IN; dd > 0 (farther apart) => factor > 1 => zoom OUT
          this.zoomGoal = Math.min(c.maxDistance, Math.max(c.minDistance, cur * Math.exp(dd * 2.6)));
        }
      }
      this.handPrev.dualDist = dist;
      this.handPrev.hadDual = true;
      this.handPrev.hadPos = false;
      return;
    }
    this.handPrev.hadDual = false;

    // 3. Single hand pinched:
    //    - Pinching on the brain model itself => grab & pull the nearest brain node
    //    - Pinching on the side of the screen (outside the brain) => swivel the brain smoothly
    const { hand: h, idx: hIdx } = pinched[0];
    const W = Math.max(1, this.host.clientWidth), H = Math.max(1, this.host.clientHeight);
    const px = h.pinchPoint[0] * W;
    const py = h.pinchPoint[1] * H;
    const nx = h.pinchPoint[0] * 2 - 1;
    const ny = -(h.pinchPoint[1] * 2 - 1);

    if (this.handMode === "none" || this.handMode === "zoom") {
      const { onBrain, radiusPx } = this.isOnBrain(px, py);
      // Generous directHit allows re-grabbing any node parked outside the brain!
      const directHit = this.hitNear(px, py, 58);
      const hit = directHit >= 0 ? directHit : onBrain ? this.hitNear(px, py, Math.max(96, radiusPx * 1.45)) : -1;
      if ((onBrain || directHit >= 0) && hit >= 0) {
        this.handMode = "pull";
        this.pullIdx = hit;
        this.pullHandIdx = hIdx;
        if (!this.stashedRest.has(hit)) {
          this.stashedRest.set(hit, [this.pos[hit * 3], this.pos[hit * 3 + 1], this.pos[hit * 3 + 2]]);
        }
        const orig = this.stashedRest.get(hit)!;
        this.pullRest.set(orig[0], orig[1], orig[2]);
        // Build drag plane through the node's CURRENT position so re-grabbing parked nodes has zero jump
        const curPos = new Vector3(this.pos[hit * 3], this.pos[hit * 3 + 1], this.pos[hit * 3 + 2]);
        this.camera.getWorldDirection(this.pullCamDir);
        this.pullPlane.setFromNormalAndCoplanarPoint(this.pullCamDir.clone().negate(), curPos);
        this.ndc.set(nx, ny);
        this.ray.setFromCamera(this.ndc, this.camera);
        if (this.ray.ray.intersectPlane(this.pullPlane, this.pullHit)) {
          this.pullOffset.set(
            curPos.x - this.pullHit.x,
            curPos.y - this.pullHit.y,
            curPos.z - this.pullHit.z,
          );
        } else {
          this.pullOffset.set(0, 0, 0);
        }
        this.handHover = hit;
        if (this.hovered !== hit) { this.hovered = hit; this.hooks.hover(hit); }
        this.fireCascade([curPos.x, curPos.y, curPos.z], 1.25);
        this.hooks.pull?.(hit, true, 0);
      } else {
        // Pinched on the side of the screen (outside the brain & not on a parked node) -> lock into swivel mode
        this.handMode = "swivel";
        this.handPrev.x = h.pinchPoint[0];
        this.handPrev.y = h.pinchPoint[1];
        this.handPrev.hadPos = true;
      }
      return;
    }

    if (this.handMode === "pull" && this.pullIdx >= 0) {
      this.pullHandIdx = hIdx;
      this.ndc.set(nx, ny);
      this.ray.setFromCamera(this.ndc, this.camera);
      if (this.ray.ray.intersectPlane(this.pullPlane, this.pullHit)) {
        const desired = this.pullHit.add(this.pullOffset);
        // Allow free 3D visual placement anywhere around/outside the brain with a generous outer safety bound
        const fromCenter = desired.clone().sub(this.brainCenter);
        const maxDist = Math.max(540, (this.brainScale || 160) * 3.8);
        const dist = fromCenter.length();
        if (dist > maxDist) {
          fromCenter.multiplyScalar(maxDist / dist);
          desired.copy(this.brainCenter).add(fromCenter);
        }
        const k = 1 - Math.exp(-sec * 20);
        const o = this.pullIdx * 3;
        this.pos[o] += (desired.x - this.pos[o]) * k;
        this.pos[o + 1] += (desired.y - this.pos[o + 1]) * k;
        this.pos[o + 2] += (desired.z - this.pos[o + 2]) * k;
        this.moved();
        const pullDist = Math.hypot(this.pos[o] - this.pullRest.x, this.pos[o + 1] - this.pullRest.y, this.pos[o + 2] - this.pullRest.z);
        this.hooks.pull?.(this.pullIdx, true, Math.min(1, pullDist / Math.max(120, this.brainScale || 160)));
      }
      return;
    }

    if (this.handMode === "swivel") {
      if (this.handPrev.hadPos) {
        const dx = h.pinchPoint[0] - this.handPrev.x;
        const dy = h.pinchPoint[1] - this.handPrev.y;
        if (Math.abs(dx) > 0.0012 || Math.abs(dy) > 0.0012) {
          this.mine = true; this.anim = null;
          const off = this.v.copy(this.camera.position).sub(c.target);
          const r = off.length() || 1;
          const theta = Math.atan2(off.x, off.z) - dx * 4.4;
          let phi = Math.acos(Math.max(-0.99, Math.min(0.99, off.y / r))) - dy * 3.1;
          phi = Math.max(0.18, Math.min(Math.PI - 0.18, phi));
          off.set(r * Math.sin(phi) * Math.sin(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.cos(theta));
          this.camera.position.copy(c.target).add(off);
        }
      }
      this.handPrev.x = h.pinchPoint[0];
      this.handPrev.y = h.pinchPoint[1];
      this.handPrev.hadPos = true;
    }
  }

  distFor(r: number) {
    const v = this.camera.fov * Math.PI / 360, hz = Math.atan(Math.tan(v) * this.camera.aspect);
    return Math.max(30, r / Math.sin(Math.min(v, hz)) * 1.18);
  }
  bounds() {
    if (this.brainScale > 0) return { c: this.brainCenter.clone(), r: this.brainScale * 1.48 };
    const p = this.pos, n = this.n;
    if (!n) return { c: new Vector3(), r: 100 };
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n; i++) for (let d = 0; d < 3; d++) { const v = p[i * 3 + d]; if (v < lo[d]) lo[d] = v; if (v > hi[d]) hi[d] = v; }
    const c = new Vector3((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2);
    let r = 0; for (let i = 0; i < n; i++) r = Math.max(r, Math.hypot(p[i * 3] - c.x, p[i * 3 + 1] - c.y, p[i * 3 + 2] - c.z) + this.size[i] * 0.3);
    return { c, r: Math.max(r, 20) };
  }
  private go(t: Vector3, dist: number, ms: number) {
    const c = this.controls, dir = this.camera.position.clone().sub(c.target);
    this.zoomGoal = 0;
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
    const p = t.clone().addScaledVector(dir.normalize(), dist);
    if (this.hooks.still() || ms <= 0) { c.target.copy(t); this.camera.position.copy(p); this.anim = null; c.update(); this.need(); return; }
    this.anim = { t0: performance.now(), dur: ms, t: [c.target.clone(), t.clone()], p: [this.camera.position.clone(), p] };
    this.need();
  }
  fit(ms = 700) { const b = this.bounds(); this.mine = false; this.go(b.c, this.distFor(b.r), ms); }
  frameAt(c: ArrayLike<number>, r: number, ms = 800) { this.mine = true; this.go(new Vector3(c[0], c[1], c[2]), this.distFor(r), ms); }
  orbit() { const t = this.controls.target; return { t: [t.x, t.y, t.z], d: this.camera.position.distanceTo(t), cam: [this.camera.position.x, this.camera.position.y, this.camera.position.z] }; }
  flyTo(i: number, ms = 900) {
    if (i < 0 || i >= this.n) return;
    this.mine = true;
    this.go(new Vector3(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]),
      Math.max(40, Math.min(this.camera.position.distanceTo(this.controls.target), this.distFor(this.bounds().r) * 0.28)), ms);
  }
  private follow(dt: number) {
    if (this.mine || this.anim || !this.n) return false;
    const b = this.bounds(), c = this.controls, want = this.distFor(b.r), dir = this.camera.position.clone().sub(c.target), d = dir.length() || 1;
    dir.divideScalar(d);
    const near = Math.abs(want - d) < want * 0.004 && c.target.distanceTo(b.c) < want * 0.002;
    const k = this.hooks.still() || near ? 1 : 1 - Math.pow(0.92, dt > 0 ? dt / 16.667 : 1);
    c.target.lerp(b.c, k); this.camera.position.copy(c.target).addScaledVector(dir, d + (want - d) * k);
    return !near;
  }

  setInset(px: number) { px = Math.max(0, Math.round(px)); if (px !== this.insetTo) { this.insetTo = px; this.need(); } }

  private slide(dt: number) {
    if (this.inset === this.insetTo) return false;
    const d = this.insetTo - this.inset, k = this.hooks.still() || Math.abs(d) < 0.5 ? 1 : 1 - Math.pow(0.85, dt > 0 ? dt / 16.667 : 1);
    this.inset = k === 1 ? this.insetTo : this.inset + d * k;
    this.view(); return this.inset !== this.insetTo;
  }
  private view() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    if (this.inset) this.camera.setViewOffset(w, h, this.inset / 2, 0, w, h); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  need() { this.asked = true; this.ask(); }
  private ask() { if (!this.raf && this.hooks.seen()) this.raf = requestAnimationFrame((t) => this.frame(t)); }
  needLabels() {
    if (this.raf || this.lraf || !this.hooks.seen()) return;
    this.lraf = requestAnimationFrame(() => { this.lraf = 0; if (!this.raf && this.hooks.seen()) { this.camera.updateMatrixWorld(); this.place(); } });
  }
  get waiting() { return !!this.raf; }
  sleep() { for (const id of [this.raf, this.lraf, this.hraf]) if (id) cancelAnimationFrame(id); this.raf = this.lraf = this.hraf = 0; }

  private frame(now: number) {
    this.raf = 0; this.frames++;
    const asked = this.asked; this.asked = false;
    const dt = Math.min(100, Math.max(0, now - (this.then || now))); this.then = now;
    if (!this.hooks.seen()) return;
    const still = this.hooks.still(); this.controls.enableDamping = !still;
    const st = this.hooks.step(now), moving = st > 0;
    if (moving) this.moved();
    if (!moving && this.wasMoving) this.placeClouds(true);
    this.wasMoving = moving;
    if (st === 2) { this.ask(); return; }
    let flying = false;
    if (this.anim) {
      const a = this.anim, t = Math.min(1, (now - a.t0) / a.dur), e = ease(t);
      this.controls.target.lerpVectors(a.t[0], a.t[1], e); this.camera.position.lerpVectors(a.p[0], a.p[1], e);
      if (t >= 1) this.anim = null; else flying = true;
    }
    const zooming = this.zoom(dt, still), easing = this.follow(dt) || this.slide(dt);
    this.applyHandGestures(dt);
    this.controls.dampingFactor = still ? this.baseDamping : 1 - Math.pow(1 - this.baseDamping, (dt || 16.667) / 16.667);
    const turning = this.controls.update();
    const pulsing = !still && (!light() || this.hooks.pulsing());
    const busy = moving || flying || easing || turning || zooming || this.hands.length > 0 || this.pullIdx >= 0;
    this.draw(now, dt, busy || asked || !pulsing || now - this.placed > 250);
    if (busy || pulsing) this.ask();
  }

  private zoom(dt: number, still: boolean) {
    if (!this.zoomGoal) return false;
    const t = this.controls.target, v = this.v.copy(this.camera.position).sub(t), d = v.length() || 1, g = this.zoomGoal;
    let nd = still ? g : d + (g - d) * (1 - Math.exp(-dt / 70));
    if (Math.abs(nd - g) < g * 0.002) { nd = g; this.zoomGoal = 0; }
    this.camera.position.copy(t).addScaledVector(v, nd / d);
    return true;
  }
  private draw(now: number, dt: number, layout = true) {
    const still = this.hooks.still(), sec = dt / 1000;
    if (!still && !light()) {
      this.dust.rotation.y += sec * 0.008;
      for (const c of this.clouds) {
        c.swirl.material.rotation += sec * c.ringSpin * 0.4;
        c.ring.rotation.z += sec * c.ringSpin;
        for (const w of c.wisps) w.s.material.rotation += sec * w.spin;
      }
    }
    this.thin();
    // Update Cortex Boot sweep (brainstem upward to crown)
    if (this.bootStart >= 0 && this.brainScale > 0 && !still && !light()) {
      const p = Math.min(1, (now - this.bootStart) / this.bootDur);
      const e = 1 - Math.pow(1 - p, 3);
      const yLo = this.brainCenter.y - this.brainScale * 1.25;
      const yHi = this.brainCenter.y + this.brainScale * 1.25;
      const y = yLo + (yHi - yLo) * e;
      const band = this.brainScale * 0.22;
      for (const m of [this.pmat, this.dmat, this.lmat]) {
        m.uniforms.uBootY.value = p >= 1 ? 1e6 : y;
        m.uniforms.uBootBand.value = p >= 1 ? 0 : band;
      }
      if (p >= 1) this.bootStart = -1;
    } else if (this.bootStart >= 0) {
      this.bootStart = -1;
      for (const m of [this.pmat, this.dmat, this.lmat]) { m.uniforms.uBootY.value = 1e6; m.uniforms.uBootBand.value = 0; }
    }
    // Update spherical electrical cascade wave
    if (this.waveStart >= 0 && !still && !light()) {
      const p = Math.min(1, (now - this.waveStart) / this.waveDur);
      const span = Math.max(220, this.brainScale * 2.4);
      const r = span * p;
      const amp = this.waveAmp * Math.sin(p * Math.PI) * (1 - p * 0.35);
      for (const m of [this.pmat, this.dmat, this.lmat]) {
        m.uniforms.uWaveR.value = r;
        m.uniforms.uWaveAmp.value = p >= 1 ? 0 : amp;
      }
      if (p >= 1) this.waveStart = -1;
    } else if (this.waveStart >= 0) {
      this.waveStart = -1;
      for (const m of [this.pmat, this.dmat, this.lmat]) m.uniforms.uWaveAmp.value = 0;
    }
    this.setU("uTime", now / 1000); this.setU("uStill", still ? 1 : 0);
    let grabPt: Vector3 | null = null;
    if (this.pullIdx >= 0 && this.pullIdx < this.n) {
      const o = this.pullIdx * 3;
      grabPt = this.pullWorld.set(this.pos[o], this.pos[o + 1], this.pos[o + 2]);
    }
    const dualZooming = this.handMode === "zoom";
    this.hands3d.update(this.camera, this.hands, now / 1000, sec, this.host.clientHeight, grabPt, grabPt ? this.pullHandIdx : -1, dualZooming);
    this.renderer.render(this.scene, this.camera);
    if (layout) { this.place(); this.placed = now; }
    this.drawn++;
  }

  private place() {
    const taken: number[][] = [], seen = new Set<string>(), named = new Set<number>(), W = this.host.clientWidth, H = this.host.clientHeight;
    const f = H / (2 * Math.tan(this.camera.fov * Math.PI / 360));
    this.camera.updateMatrixWorld();
    const more = this.hooks.labels ? this.hooks.labels() : [];
    const all = more.length ? this.labels.concat(more).sort((a, b) => a.rank - b.rank) : this.labels;
    const prep: { l: Label; key: string; a: { x: number; y: number; depth: number; r?: number }; o: number; tag: HTMLDivElement }[] = [], needSize: HTMLDivElement[] = [];
    for (const l of all) {
      const o = l.o ?? 1;
      if (o < 0.02 || (!l.p && l.i >= this.n)) continue;
      const key = l.key || `${l.cls}|${l.i}`;
      if (seen.has(key) || (!l.p && named.has(l.i))) continue;
      const a = l.p ? this.project(l.p[0], l.p[1], l.p[2]) : this.at(l.i);
      if (!a || a.x < -200 || a.x > W + 200 || a.y < -100 || a.y > H + 100) continue;
      let tag = this.tags.get(key);
      if (!tag) { tag = document.createElement("div"); tag.style.opacity = "0"; tag.setAttribute("aria-hidden", "true"); this.overlay.appendChild(tag); this.tags.set(key, tag); }
      const cls = "g3-l " + l.cls.split(" ").map((c) => "l-" + c).join(" ") + (l.key && this.hooks.label ? " g3-hit" : "");
      const said = l.text + (l.sub ? "\n" + l.sub : "");
      if (tag.dataset.said !== said || tag.className !== cls) {
        tag.textContent = l.text; tag.dataset.said = said; tag.className = cls; tag.dataset.w = ""; if (l.key) tag.dataset.key = l.key; if (l.title) tag.title = l.title;
        if (l.sub) tag.appendChild(Object.assign(document.createElement("small"), { textContent: l.sub }));
        if (l.key && this.hooks.label) { tag.tabIndex = 0; tag.setAttribute("role", "button"); tag.removeAttribute("aria-hidden"); tag.setAttribute("aria-label", l.title || l.text); }
      }
      if (!tag.dataset.w) needSize.push(tag);
      seen.add(key); if (!l.p) named.add(l.i);
      prep.push({ l, key, a, o, tag });
    }
    for (const tag of needSize) { tag.dataset.w = String(tag.offsetWidth); tag.dataset.h = String(tag.offsetHeight); }
    const shown = new Set<string>();
    for (const { l, key, a, o, tag } of prep) {
      const w = +tag.dataset.w!, h = +tag.dataset.h!, x0 = a.x - w / 2, up = l.p && l.pr ? l.pr * f / a.depth : 0;
      const y0 = l.p ? (up && up < H * 0.28 ? a.y - up - h - 2 : a.y - h / 2) : a.y + Math.min(40, Math.max(3, (a as any).r)) + 4;
      if (l.rank > 0 && taken.some((t) => x0 < t[2] && x0 + w > t[0] && y0 < t[3] && y0 + h > t[1])) continue;
      taken.push([x0 - 8, y0 - 5, x0 + w + 8, y0 + h + 5]);
      tag.style.transform = `translate(${Math.round(x0)}px,${Math.round(y0)}px)`;
      if ((tag.style.getPropertyValue("--g3-cat") || "") !== (l.color || "")) {
        if (l.color) tag.style.setProperty("--g3-cat", l.color);
        else tag.style.removeProperty("--g3-cat");
      }
      const op = String(Math.round(o * 100) / 100);
      if (tag.style.opacity !== op) tag.style.opacity = op;
      shown.add(key);
    }
    for (const [key, tag] of this.tags) {
      if (shown.has(key)) continue;
      if (tag === document.activeElement) { if (tag.style.opacity !== "0") tag.style.opacity = "0"; continue; }
      tag.remove(); this.tags.delete(key);
    }
  }

  private lastW = 0;
  private lastH = 0;
  private lastPr = 0;

  private resize() {
    const cw = this.host.clientWidth, ch = this.host.clientHeight;
    if (!cw || !ch) return;
    const w = Math.max(1, cw), h = Math.max(1, ch), pr = Math.min(2, this.hooks.density());
    if (w === this.lastW && h === this.lastH && pr === this.lastPr) return;
    this.lastW = w; this.lastH = h; this.lastPr = pr;
    this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.view();
    const scale = h * pr / (2 * Math.tan(this.camera.fov * Math.PI / 360));
    this.setU("uScale", scale); this.setU("uPr", pr);
    this.need();
  }

  private events() {
    const on = (t: EventTarget, name: string, f: (ev: any) => void, how?: AddEventListenerOptions) => { t.addEventListener(name, f, how); this.off.push(() => t.removeEventListener(name, f, how)); };
    const where = (ev: MouseEvent) => { const b = box(this.host); return { x: (ev.clientX - b.left) / b.z, y: (ev.clientY - b.top) / b.z }; };
    const hitLabel = (ev: Event) => {
      const t = (ev.target as HTMLElement).closest?.(".g3-hit") as HTMLElement | null;
      if (t?.dataset.key && this.hooks.label) { ev.preventDefault(); this.hooks.label(t.dataset.key); }
    };
    on(this.canvas, "pointerdown", (ev: PointerEvent) => { if (ev.button === 0) this.down = { ...where(ev), moved: false }; });
    on(this.canvas, "pointermove", (ev: PointerEvent) => {
      const p = where(ev); this.pointer = p;
      if (this.down) { if (Math.hypot(p.x - this.down.x, p.y - this.down.y) > 4) this.down.moved = true; return; }
      if (ev.buttons) return;
      if (this.hooks.labels) this.needLabels();
      if (!this.hraf) this.hraf = requestAnimationFrame(() => {
        this.hraf = 0; const pt = this.pointer;
        if (!pt || this.down || this.gone) return;
        const i = this.hit(pt.x, pt.y);
        if (i !== this.hovered) { this.hovered = i; this.canvas.classList.toggle("over", i >= 0); this.hooks.hover(i); this.need(); }
      });
    });
    on(window, "pointerup", (ev: PointerEvent) => {
      const d = this.down; this.down = null;
      if (!d || d.moved || ev.button !== 0 || ev.target !== this.canvas) return;
      const p = where(ev), i = this.hit(p.x, p.y); if (i >= 0) this.hooks.pick(i);
    });
    on(window, "blur", () => { this.down = null; });
    on(this.overlay, "click", hitLabel);
    on(this.overlay, "keydown", (ev: KeyboardEvent) => { if (ev.key === "Enter" || ev.key === " ") hitLabel(ev); });
    on(this.overlay, "focusout", () => this.needLabels());
    on(this.overlay, "dblclick", (ev: MouseEvent) => { if ((ev.target as HTMLElement).closest?.(".g3-hit")) ev.stopPropagation(); });
    on(this.overlay, "wheel", (ev: WheelEvent) => { ev.preventDefault(); this.canvas.dispatchEvent(new WheelEvent("wheel", ev)); }, { passive: false });
    on(this.canvas, "pointerleave", () => {
      this.pointer = null; if (this.hooks.labels) this.needLabels();
      if (this.hovered >= 0 && !this.down) { this.hovered = -1; this.canvas.classList.remove("over"); this.hooks.hover(-1); this.need(); }
    });
    on(this.canvas, "dblclick", () => this.fit());
    on(this.canvas, "wheel", (ev: WheelEvent) => {
      ev.preventDefault(); ev.stopPropagation(); this.mine = true; this.anim = null;
      const dy = ev.deltaY * (ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 100 : 1) * (ev.ctrlKey ? 10 : 1);
      if (!dy) return;
      const c = this.controls, now = this.zoomGoal || this.camera.position.distanceTo(c.target);
      this.zoomGoal = Math.min(c.maxDistance, Math.max(c.minDistance, now * Math.pow(0.95, -c.zoomSpeed * dy * 0.01)));
      this.need();
    }, { passive: false });
    const ro = new ResizeObserver(() => this.resize()); ro.observe(this.host); this.off.push(() => ro.disconnect());
    on(window, "themechange", () => this.theme());
    let mq: MediaQueryList | null = null;
    const moved = () => { this.resize(); density(); };
    const density = () => { mq?.removeEventListener("change", moved); mq = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`); mq.addEventListener("change", moved); };
    density(); this.off.push(() => { mq?.removeEventListener("change", moved); mq = null; });
  }

  dispose() {
    this.gone = true; this.sleep();
    this.off.forEach((f) => f()); this.off = [];
    this.controls.dispose(); this.hands3d.dispose(); this.glow.dispose(); this.ringTex.dispose(); this.ringGeo.dispose();
    this.clearBrain();
    this.clearClouds();
    for (const b of this.backdrop) { this.scene.remove(b); b.material.dispose(); }
    this.backdrop = [];
    this.cloudTex.forEach((t) => t.dispose()); this.cloudTex = [];
    this.swirlTex.forEach((t) => t.dispose()); this.swirlTex = [];
    for (const g of [this.pgeo, this.lgeo, this.sgeo, this.dgeo]) g.dispose();
    for (const m of [this.pmat, this.lmat, this.smat, this.dmat]) m.dispose();
    this.renderer.dispose(); this.renderer.forceContextLoss();
    this.canvas.remove(); this.overlay.remove(); this.tags.clear();
  }
}
