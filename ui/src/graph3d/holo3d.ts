/* Three.js WebGL Iron Man Volumetric Hologram Stage:
   - Custom Fresnel + holographic scanline + volumetric glow shaders on Blender-sculpted meshes
   - Crisp CAD crease-edge wireframes (EdgesGeometry) + rising holographic light particles
   - Rotating Stark projector turntable + volumetric upward light cone
   - True 3D raycasted drag-and-snap part assembly + damped 360° OrbitControls */
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide,
  EdgesGeometry, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial,
  PerspectiveCamera, Plane, PlaneGeometry, Points, Raycaster, RingGeometry, Scene,
  ShaderMaterial, Vector2, Vector3, WebGLRenderer,
} from "three";
import { OrbitControls } from "../../vendor/three/addons/OrbitControls.js";
import { BAKED_HOLO_MODELS, HOLO_VERTEX_SCALE, type BakedModel, type BakedPart } from "./holoMeshes";
import { HoloHands3D } from "./holoHands";
import { glowTexture, prng, ringTexture } from "./look";
import type { HandData } from "../stark/handTracker";

const HOLO_VERT = `
varying vec3 vNorm, vViewDir, vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNorm = normalize(mat3(modelMatrix) * normal);
  vViewDir = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const HOLO_FRAG = `
uniform vec3 uColor;
uniform float uTime, uHover, uFlash, uLocked;
varying vec3 vNorm, vViewDir, vWorldPos;
void main() {
  float ndv = abs(dot(normalize(vNorm), normalize(vViewDir)));
  float fresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), 1.85);
  float scan = 0.72 + 0.28 * sin(vWorldPos.y * 46.0 - uTime * 5.4);
  float sweep = exp(-pow(fract(vWorldPos.y * 0.28 - uTime * 0.28) - 0.5, 2.0) * 90.0);
  float grid = 0.92 + 0.08 * sin(vWorldPos.x * 28.0) * sin(vWorldPos.z * 28.0);
  float baseAlpha = (0.10 + fresnel * 0.62 + sweep * 0.26) * scan * grid;
  float boost = uHover * 0.34 + uFlash * 0.95 + uLocked * 0.08;
  vec3 col = mix(uColor, vec3(0.75, 0.96, 1.0), clamp(fresnel * 0.55 + sweep * 0.45, 0.0, 1.0));
  col = mix(col, vec3(1.0, 0.98, 0.92), clamp(uHover * 0.35 + uFlash * 0.85, 0.0, 1.0));
  gl_FragColor = vec4(col, min(0.95, baseAlpha + boost));
}`;

const CONE_VERT = `
varying vec2 vUv; varying vec3 vNorm, vViewDir;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vNorm = normalize(mat3(modelMatrix) * normal);
  vViewDir = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const CONE_FRAG = `
uniform float uTime;
varying vec2 vUv; varying vec3 vNorm, vViewDir;
void main() {
  float edge = pow(1.0 - abs(dot(normalize(vNorm), normalize(vViewDir))), 1.5);
  float fadeY = smoothstep(0.0, 0.16, vUv.y) * (1.0 - smoothstep(0.42, 0.98, vUv.y));
  float scan = 0.82 + 0.18 * sin(vUv.y * 64.0 - uTime * 4.2);
  float a = (0.035 + edge * 0.13) * fadeY * scan;
  gl_FragColor = vec4(0.22, 0.78, 1.0, a);
}`;

const SPARK_VERT = `
attribute float size, phase;
uniform float uTime, uScale;
varying float vAlpha;
void main() {
  vec3 p = position;
  float life = fract(phase + uTime * 0.12);
  p.y = -1.28 + life * 2.75;
  p.x += sin(uTime * 0.9 + phase * 18.0) * 0.08;
  p.z += cos(uTime * 0.8 + phase * 15.0) * 0.08;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = clamp(size * uScale / max(-mv.z, 0.1), 2.0, 18.0);
  vAlpha = sin(life * 3.14159) * 0.72;
  gl_Position = projectionMatrix * mv;
}`;

const SPARK_FRAG = `
uniform sampler2D uMap;
varying float vAlpha;
void main() {
  float g = texture2D(uMap, gl_PointCoord).a;
  if (g < 0.02) discard;
  gl_FragColor = vec4(0.45, 0.90, 1.0, g * vAlpha);
}`;

function decodeGeometry(part: BakedPart): BufferGeometry {
  const vBin = atob(part.v), iBin = atob(part.i);
  const vBuf = new Uint8Array(vBin.length);
  for (let k = 0; k < vBin.length; k++) vBuf[k] = vBin.charCodeAt(k);
  const iBuf = new Uint8Array(iBin.length);
  for (let k = 0; k < iBin.length; k++) iBuf[k] = iBin.charCodeAt(k);
  const qv = new Int16Array(vBuf.buffer);
  const pos = new Float32Array(qv.length);
  for (let k = 0; k < qv.length; k++) pos[k] = qv[k] / HOLO_VERTEX_SCALE;
  const idx = new Uint16Array(iBuf.buffer);
  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(pos, 3));
  geo.setIndex(new BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  return geo;
}

type PartNode = {
  def: BakedPart;
  group: Group;
  mesh: Mesh;
  holoMat: ShaderMaterial;
  edgeMat: LineBasicMaterial;
  tether: LineSegments;
  tetherPos: Float32Array;
  socket: Mesh;
  shockwave: Mesh;
  shockMat: MeshBasicMaterial;
  home: Vector3;
  exploded: Vector3;
  locked: boolean;
  flash: number;
  hover: number;
  centroid: Vector3;
};

export type HoloCallbacks = {
  onStatus(lockedIds: string[], msg: string): void;
  onAngles(a: { yaw: number; pitch: number; zoom: number }): void;
  onSnap(allDone: boolean): void;
  onGrab(): void;
};

export class HoloStage3D {
  host: HTMLElement;
  canvas: HTMLCanvasElement;
  tagEl: HTMLDivElement;
  renderer: WebGLRenderer;
  scene = new Scene();
  camera: PerspectiveCamera;
  controls: any;
  cb: HoloCallbacks;

  private model: BakedModel | null = null;
  private root = new Group();
  private parts: PartNode[] = [];
  private baseGroup = new Group();
  private baseRings: Mesh[] = [];
  private coneMat: ShaderMaterial;
  private sparkMat: ShaderMaterial;
  private ringTex = ringTexture();
  private glowTex = glowTexture();
  private ray = new Raycaster();
  private ndc = new Vector2();
  private dragPlane = new Plane();
  private dragOffset = new Vector3();
  private hitPt = new Vector3();
  private dragIdx = -1;
  private hoverIdx = -1;
  private tagFocusIdx = -1;
  private tagFocusAt = 0;
  private hands3d: HoloHands3D;
  private hands: HandData[] = [];
  private handDragIdx = -1;
  private handDragOwner = -1;
  private handLostAt = 0;
  private handDragPlane = new Plane();
  private handDragOffset = new Vector3();
  private prevHand: { x: number; y: number; roll: number } | null = null;
  private dualActive = false;
  private prevDualMidX = 0;
  private spinVelY = 0;
  private grabWorld = new Vector3();
  private autoBuild = false;
  private activated = false;
  private visorOpen = 0;
  private visorTarget = 0;
  private raf = 0;
  private then = 0;
  private lastReport = 0;
  private disposed = false;
  private off: (() => void)[] = [];

  constructor(host: HTMLElement, cb: HoloCallbacks) {
    this.host = host;
    this.cb = cb;
    this.canvas = Object.assign(document.createElement("canvas"), { className: "wk-canvas" });
    this.tagEl = Object.assign(document.createElement("div"), { className: "wk-3d-tag" });
    this.tagEl.style.opacity = "0";
    host.appendChild(this.canvas);
    host.appendChild(this.tagEl);

    this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x000000, 0);
    this.camera = new PerspectiveCamera(42, 1, 0.05, 100);
    this.camera.position.set(1.85, 1.15, 4.95);

    this.controls = new OrbitControls(this.camera, this.canvas);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.09, minDistance: 1.6, maxDistance: 11.0, rotateSpeed: 0.75 });
    this.controls.target.set(0, 0.02, 0);
    this.controls.update();

    this.coneMat = new ShaderMaterial({
      vertexShader: CONE_VERT, fragmentShader: CONE_FRAG,
      uniforms: { uTime: { value: 0 } },
      transparent: true, blending: AdditiveBlending, side: DoubleSide, depthWrite: false,
    });
    this.sparkMat = new ShaderMaterial({
      vertexShader: SPARK_VERT, fragmentShader: SPARK_FRAG,
      uniforms: { uMap: { value: this.glowTex }, uTime: { value: 0 }, uScale: { value: 260 } },
      transparent: true, blending: AdditiveBlending, depthWrite: false,
    });

    this.scene.add(this.baseGroup, this.root);
    this.hands3d = new HoloHands3D(this.scene);
    this.buildProjectorBase();
    this.bindEvents();
    this.resize();
    this.raf = requestAnimationFrame((t) => this.loop(t));
  }

  private buildProjectorBase() {
    // Rotating Stark calibration rings on the workshop floor
    const specs: [number, number, number][] = [[3.3, -1.32, 0.42], [2.1, -1.30, 0.58], [1.15, -1.28, 0.75]];
    for (const [sz, y, op] of specs) {
      const m = new Mesh(
        new PlaneGeometry(sz, sz),
        new MeshBasicMaterial({ map: this.ringTex, color: 0x38bdf8, transparent: true, opacity: op, blending: AdditiveBlending, side: DoubleSide, depthWrite: false }),
      );
      m.rotation.x = -Math.PI / 2;
      m.position.y = y;
      this.baseGroup.add(m);
      this.baseRings.push(m);
    }

    // Subtle glowing radial blueprint grid floor
    const gridVerts: number[] = [];
    for (let g = -6; g <= 6; g++) {
      const d = g * 0.45;
      gridVerts.push(d, -1.33, -2.7, d, -1.33, 2.7, -2.7, -1.33, d, 2.7, -1.33, d);
    }
    const gGeo = new BufferGeometry();
    gGeo.setAttribute("position", new BufferAttribute(Float32Array.from(gridVerts), 3));
    this.baseGroup.add(new LineSegments(gGeo, new LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.13, blending: AdditiveBlending, depthWrite: false })));

    // Upward volumetric cyan projection light cone emitting from the circular floor projector ring
    const cone = new Mesh(new CylinderGeometry(2.35, 0.86, 3.1, 48, 1, true), this.coneMat);
    cone.position.y = 0.22;
    this.baseGroup.add(cone);

    // 220 rising holographic energy motes
    const N = 220, pos = new Float32Array(N * 3), sz = new Float32Array(N), ph = new Float32Array(N);
    const { rnd } = prng(8585);
    for (let i = 0; i < N; i++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 1.45;
      pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = -1.2 + rnd() * 2.5; pos[i * 3 + 2] = Math.sin(a) * r;
      sz[i] = 0.06 + rnd() * 0.14; ph[i] = rnd();
    }
    const sGeo = new BufferGeometry();
    sGeo.setAttribute("position", new BufferAttribute(pos, 3));
    sGeo.setAttribute("size", new BufferAttribute(sz, 1));
    sGeo.setAttribute("phase", new BufferAttribute(ph, 1));
    const sparks = new Points(sGeo, this.sparkMat);
    sparks.frustumCulled = false;
    this.baseGroup.add(sparks);
  }

  private clearModel() {
    for (const p of this.parts) {
      this.root.remove(p.group, p.tether, p.socket, p.shockwave);
      p.mesh.geometry.dispose();
      p.holoMat.dispose();
      p.edgeMat.dispose();
      p.tether.geometry.dispose();
      (p.tether.material as LineBasicMaterial).dispose();
      p.socket.geometry.dispose();
      (p.socket.material as MeshBasicMaterial).dispose();
      p.shockwave.geometry.dispose();
      p.shockMat.dispose();
    }
    this.parts = [];
    this.dragIdx = -1;
    this.handDragIdx = -1;
    this.handDragOwner = -1;
    this.hoverIdx = -1;
    this.autoBuild = false;
    this.activated = false;
    this.visorOpen = 0;
    this.visorTarget = 0;
  }

  loadModel(modelId: string) {
    const def = BAKED_HOLO_MODELS.find((m) => m.id === modelId) || BAKED_HOLO_MODELS[0];
    if (!def) return;
    this.clearModel();
    this.model = def;

    for (const pd of def.parts) {
      const geo = decodeGeometry(pd);
      geo.computeBoundingBox();
      const centroid = new Vector3();
      geo.boundingBox?.getCenter(centroid);

      const col = new Color(pd.color);
      const holoMat = new ShaderMaterial({
        vertexShader: HOLO_VERT, fragmentShader: HOLO_FRAG,
        uniforms: {
          uColor: { value: col },
          uTime: { value: 0 },
          uHover: { value: 0 },
          uFlash: { value: 0 },
          uLocked: { value: 0 },
        },
        transparent: true, blending: AdditiveBlending, side: DoubleSide, depthWrite: false,
      });
      const mesh = new Mesh(geo, holoMat);

      // Razor-sharp glowing Stark CAD crease edges overlaid on the sculpted Blender mesh
      const edgesGeo = new EdgesGeometry(geo, 16);
      const edgeMat = new LineBasicMaterial({ color: col.clone().lerp(new Color(0xffffff), 0.35), transparent: true, opacity: 0.72, blending: AdditiveBlending, depthWrite: false });
      const edges = new LineSegments(edgesGeo, edgeMat);

      const group = new Group();
      group.add(mesh, edges);
      const home = new Vector3(...pd.home);
      const exploded = new Vector3(...pd.exploded);
      group.position.copy(exploded);
      this.root.add(group);

      // Glowing 3D laser tether from part centroid to target socket
      const tetherPos = new Float32Array(6);
      const tGeo = new BufferGeometry();
      tGeo.setAttribute("position", new BufferAttribute(tetherPos, 3));
      const tether = new LineSegments(tGeo, new LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45, blending: AdditiveBlending, depthWrite: false }));
      this.root.add(tether);

      // Pulsing 3D target socket ring
      const socket = new Mesh(
        new RingGeometry(0.06, 0.085, 24),
        new MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.6, blending: AdditiveBlending, side: DoubleSide, depthWrite: false }),
      );
      socket.position.copy(home).add(centroid);
      this.root.add(socket);

      // Expanding 3D lock-in shockwave ring
      const shockMat = new MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0, blending: AdditiveBlending, side: DoubleSide, depthWrite: false });
      const shockwave = new Mesh(new RingGeometry(0.12, 0.17, 32), shockMat);
      shockwave.visible = false;
      this.root.add(shockwave);

      this.parts.push({ def: pd, group, mesh, holoMat, edgeMat, tether, tetherPos, socket, shockwave, shockMat, home, exploded, locked: false, flash: 0, hover: 0, centroid });
    }

    this.cb.onStatus([], `DRAG ${def.parts.length} SCULPTED 3D PARTS INTO SOCKETS`);
  }

  setHands(hands: HandData[]) {
    this.hands = hands;
  }

  explode() {
    if (!this.model) return;
    this.autoBuild = false;
    this.activated = false;
    this.visorTarget = 0;
    for (const p of this.parts) {
      p.group.position.copy(p.exploded);
      p.group.rotation.set(0, 0, 0);
      p.locked = false;
      p.flash = 0;
      p.holoMat.uniforms.uLocked.value = 0;
      p.tether.visible = true;
      p.socket.visible = true;
    }
    this.cb.onStatus([], `${this.model.name.toUpperCase()} EXPLODED · DRAG PARTS TO ASSEMBLE`);
  }

  toggleActivate() {
    if (!this.model) return;
    const allLocked = this.parts.length > 0 && this.parts.every((p) => p.locked);
    if (!allLocked) {
      this.assemble();
      this.activated = true;
      this.visorTarget = 1;
      return;
    }
    if (this.model.id === "ironman-helmet") {
      this.visorTarget = this.visorTarget > 0.5 ? 0 : 1;
      this.activated = true;
    } else {
      this.activated = !this.activated;
      if (!this.activated) {
        for (const p of this.parts) { p.group.rotation.set(0, 0, 0); p.group.position.copy(p.home); }
      }
    }
  }

  assemble() {
    if (!this.model) return;
    this.autoBuild = true;
    this.cb.onStatus(this.parts.filter((p) => p.locked).map((p) => p.def.id), `AUTO-ASSEMBLING ${this.model.code}…`);
  }

  resetView() {
    this.camera.position.set(1.85, 1.15, 4.95);
    this.controls.target.set(0, 0.02, 0);
    this.controls.update();
  }

  private pickPartByNdc(nx: number, ny: number, magnetic = false): number {
    this.ndc.set(nx, ny);
    this.ray.setFromCamera(this.ndc, this.camera);
    const meshes = this.parts.map((p) => p.mesh);
    const hits = this.ray.intersectObjects(meshes, false);
    if (hits.length) {
      const hitMesh = hits[0].object;
      const exact = this.parts.findIndex((p) => p.mesh === hitMesh);
      if (exact >= 0) return exact;
    }
    if (!magnetic) return -1;
    // Generous magnetic grab radius in NDC so mid-air finger pinching feels effortless
    let best = -1, bestDist = 0.22;
    this.root.updateMatrixWorld();
    const tmp = new Vector3();
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];
      tmp.copy(p.group.position).add(p.centroid).applyMatrix4(this.root.matrixWorld).project(this.camera);
      const d = Math.hypot(tmp.x - nx, tmp.y - ny);
      if (d < bestDist) { bestDist = d; best = i; }
    }
    return best;
  }

  private pickPart(ev: PointerEvent): number {
    const r = this.canvas.getBoundingClientRect();
    return this.pickPartByNdc(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1, false);
  }

  private applyHandGestures(dt: number) {
    const hands = this.hands;
    const now = performance.now();
    if (!hands.length) {
      // 220ms drop-grace so a single dropped camera frame doesn't drop a grabbed 3D part
      if (!this.handLostAt) this.handLostAt = now;
      if (now - this.handLostAt > 220) {
        if (this.handDragIdx >= 0) { this.handDragIdx = -1; this.handDragOwner = -1; }
        this.prevHand = null;
        this.dualActive = false;
      }
      return;
    }
    this.handLostAt = 0;

    // Two hands: spread apart to explode continuously, bring together to magnetic-assemble, shift to orbit
    if (hands.length >= 2) {
      if (this.handDragIdx >= 0) { this.handDragIdx = -1; this.handDragOwner = -1; }
      this.prevHand = null;
      const h0 = hands[0], h1 = hands[1];
      const dist = Math.hypot(h1.palmCenter[0] - h0.palmCenter[0], h1.palmCenter[1] - h0.palmCenter[1]);
      const midX = (h0.palmCenter[0] + h1.palmCenter[0]) * 0.5;
      if (!this.dualActive) {
        this.dualActive = true;
        this.prevDualMidX = midX;
      } else {
        const dx = midX - this.prevDualMidX;
        this.prevDualMidX = midX;
        this.root.rotation.y += dx * 3.8;
      }

      if (dist > 0.34) {
        this.autoBuild = false;
        this.activated = false;
        this.visorTarget = 0;
        const spread = Math.max(0, Math.min(1.38, (dist - 0.24) / 0.36));
        const targetPos = new Vector3();
        let unlockedAny = false;
        for (const p of this.parts) {
          if (p.locked) {
            p.locked = false;
            p.holoMat.uniforms.uLocked.value = 0;
            p.tether.visible = true;
            p.socket.visible = true;
            p.group.rotation.set(0, 0, 0);
            unlockedAny = true;
          }
          targetPos.lerpVectors(p.home, p.exploded, spread);
          p.group.position.lerp(targetPos, 1 - Math.exp(-dt * 9.5));
        }
        if (unlockedAny) {
          this.cb.onStatus([], `${this.model?.code || "MODEL"} EXPANDED`);
        }
      } else if (dist < 0.22 && !this.autoBuild && this.parts.some((p) => !p.locked)) {
        this.assemble();
      }
      return;
    }

    // Single hand: pinch to grab/drag/snap parts (or orbit empty air), open palm/wrist twist to spin
    this.dualActive = false;
    const h = hands[0];
    const nx = h.pinchPoint[0] * 2 - 1;
    const ny = -(h.pinchPoint[1] * 2 - 1);

    if (h.pinching) {
      if (this.handDragIdx < 0) {
        const hit = this.pickPartByNdc(nx, ny, true);
        if (hit >= 0) {
          this.handDragIdx = hit;
          this.handDragOwner = 0;
          this.autoBuild = false;
          const p = this.parts[hit];
          if (p.locked) {
            p.locked = false;
            this.activated = false;
            this.visorTarget = 0;
            p.group.rotation.set(0, 0, 0);
            p.holoMat.uniforms.uLocked.value = 0;
            p.tether.visible = true;
            p.socket.visible = true;
            this.cb.onStatus(this.parts.filter((x) => x.locked).map((x) => x.def.id), `DETACHED ${p.def.name.toUpperCase()}`);
          }
          const camDir = new Vector3();
          this.camera.getWorldDirection(camDir);
          this.root.updateMatrixWorld();
          const worldCenter = p.group.position.clone().add(p.centroid).applyMatrix4(this.root.matrixWorld);
          this.handDragPlane.setFromNormalAndCoplanarPoint(camDir.negate(), worldCenter);
          this.ndc.set(nx, ny);
          this.ray.setFromCamera(this.ndc, this.camera);
          if (this.ray.ray.intersectPlane(this.handDragPlane, this.hitPt)) {
            const localHit = this.root.worldToLocal(this.hitPt.clone());
            this.handDragOffset.copy(p.group.position).sub(localHit);
          } else {
            this.handDragOffset.set(0, 0, 0);
          }
          this.cb.onGrab();
        } else if (this.prevHand) {
          // Pinch empty air to directly grab & rotate the hologram space
          const dx = h.palmCenter[0] - this.prevHand.x;
          const dy = h.palmCenter[1] - this.prevHand.y;
          this.root.rotation.y += dx * 5.2;
          this.spinVelY = Math.max(-5, Math.min(5, dx * 24));
          this.camera.position.y = Math.max(-0.8, Math.min(2.8, this.camera.position.y + dy * 3.4));
        }
      } else {
        // Actively dragging grabbed part through 3D space
        this.ndc.set(nx, ny);
        this.ray.setFromCamera(this.ndc, this.camera);
        if (this.ray.ray.intersectPlane(this.handDragPlane, this.hitPt)) {
          const p = this.parts[this.handDragIdx];
          const localTarget = this.root.worldToLocal(this.hitPt.clone()).add(this.handDragOffset);
          p.group.position.lerp(localTarget, 1 - Math.exp(-dt * 18));
          if (p.group.position.distanceTo(p.home) < 0.36) {
            this.lockPart(p);
            this.handDragIdx = -1;
            this.handDragOwner = -1;
          }
        }
      }
    } else {
      if (this.handDragIdx >= 0) {
        this.handDragIdx = -1;
        this.handDragOwner = -1;
      }
      // Highlight nearest hoverable part under open index/pinch point
      const hHit = this.pickPartByNdc(nx, ny, true);
      if (this.dragIdx < 0) this.hoverIdx = hHit;
      // Open-hand sweep / wrist twist spins the 3D hologram smoothly
      if (this.prevHand) {
        const dx = h.palmCenter[0] - this.prevHand.x;
        let dRoll = h.rollAngle - this.prevHand.roll;
        if (dRoll > Math.PI) dRoll -= Math.PI * 2;
        if (dRoll < -Math.PI) dRoll += Math.PI * 2;
        if (Math.abs(dx) > 0.0055 || Math.abs(dRoll) > 0.025) {
          this.spinVelY = Math.max(-4.2, Math.min(4.2, this.spinVelY * 0.72 + dx * 18 + dRoll * 1.4));
        }
      }
    }
    this.prevHand = { x: h.palmCenter[0], y: h.palmCenter[1], roll: h.rollAngle };
  }

  private bindEvents() {
    const on = (t: EventTarget, name: string, f: (e: any) => void) => { t.addEventListener(name, f); this.off.push(() => t.removeEventListener(name, f)); };

    on(this.canvas, "pointerdown", (ev: PointerEvent) => {
      if (ev.button !== 0) return;
      const idx = this.pickPart(ev);
      if (idx < 0) return;
      ev.stopPropagation();
      this.dragIdx = idx;
      this.autoBuild = false;
      this.controls.enabled = false;
      const p = this.parts[idx];
      if (p.locked) {
        p.locked = false;
        this.activated = false;
        this.visorTarget = 0;
        p.group.rotation.set(0, 0, 0);
        p.holoMat.uniforms.uLocked.value = 0;
        p.tether.visible = true;
        p.socket.visible = true;
        this.cb.onStatus(this.parts.filter((x) => x.locked).map((x) => x.def.id), `DETACHED ${p.def.name.toUpperCase()}`);
      }
      const camDir = new Vector3();
      this.camera.getWorldDirection(camDir);
      const worldCenter = p.group.position.clone().add(p.centroid);
      this.dragPlane.setFromNormalAndCoplanarPoint(camDir.negate(), worldCenter);
      if (this.ray.ray.intersectPlane(this.dragPlane, this.hitPt)) {
        this.dragOffset.copy(p.group.position).sub(this.hitPt);
      } else {
        this.dragOffset.set(0, 0, 0);
      }
      this.canvas.setPointerCapture(ev.pointerId);
      this.cb.onGrab();
    });

    on(window, "pointermove", (ev: PointerEvent) => {
      if (this.disposed) return;
      if (this.dragIdx >= 0) {
        const r = this.canvas.getBoundingClientRect();
        this.ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
        this.ray.setFromCamera(this.ndc, this.camera);
        if (this.ray.ray.intersectPlane(this.dragPlane, this.hitPt)) {
          const p = this.parts[this.dragIdx];
          p.group.position.copy(this.hitPt).add(this.dragOffset);
          // Magnetic snap into socket!
          if (p.group.position.distanceTo(p.home) < 0.28) {
            this.lockPart(p);
            this.dragIdx = -1;
            this.controls.enabled = true;
          }
        }
        return;
      }
      if (ev.target === this.canvas) {
        const hit = this.pickPart(ev);
        this.hoverIdx = hit;
        this.canvas.style.cursor = hit >= 0 ? "grab" : "move";
      } else {
        this.hoverIdx = -1;
      }
    });

    on(window, "pointerup", () => {
      if (this.dragIdx >= 0) {
        this.dragIdx = -1;
        this.controls.enabled = true;
      }
    });

    const ro = new ResizeObserver(() => this.resize());
    ro.observe(this.host);
    this.off.push(() => ro.disconnect());
  }

  private lockPart(p: PartNode) {
    p.group.position.copy(p.home);
    p.group.rotation.set(0, 0, 0);
    p.locked = true;
    p.flash = 1.0;
    p.holoMat.uniforms.uLocked.value = 1;
    p.tether.visible = false;
    p.socket.visible = false;
    p.shockwave.position.copy(p.home).add(p.centroid);
    p.shockwave.visible = true;
    const lockedIds = this.parts.filter((x) => x.locked).map((x) => x.def.id);
    const all = lockedIds.length === this.parts.length;
    if (all) this.activated = true;
    this.cb.onSnap(all);
    this.cb.onStatus(
      lockedIds,
      all
        ? `${this.model?.name.toUpperCase()} · ASSEMBLY COMPLETE (100%)`
        : `${p.def.name.toUpperCase()} LOCKED · ${lockedIds.length}/${this.parts.length} ASSEMBLED`,
    );
  }

  private resize() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    const pr = Math.min(2, window.devicePixelRatio || 1);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.sparkMat.uniforms.uScale.value = h * pr * 0.42;
  }

  private loop(now: number) {
    if (this.disposed) return;
    this.raf = requestAnimationFrame((t) => this.loop(t));
    const dt = Math.min(0.05, (now - (this.then || now)) / 1000);
    this.then = now;
    const t = now / 1000;

    // Gentle Stark turntable rotation + auto-orbit when idle
    this.baseRings[0].rotation.z = t * 0.14;
    this.baseRings[1].rotation.z = -t * 0.24;
    this.baseRings[2].rotation.z = t * 0.36;
    this.coneMat.uniforms.uTime.value = t;
    this.sparkMat.uniforms.uTime.value = t;

    this.applyHandGestures(dt);

    if (Math.abs(this.spinVelY) > 0.002) {
      this.root.rotation.y += this.spinVelY * dt;
      this.spinVelY *= Math.exp(-dt * 4.8);
    } else if (this.dragIdx < 0 && this.handDragIdx < 0 && !this.controls._isDragging && !this.hands.length) {
      this.root.rotation.y += dt * 0.18;
    }

    // Smooth J.A.R.V.I.S. Auto-Assemble animation
    if (this.autoBuild) {
      let allDone = true;
      for (const p of this.parts) {
        if (!p.locked) {
          p.group.position.lerp(p.home, 1 - Math.exp(-dt * 6.5));
          if (p.group.position.distanceTo(p.home) < 0.025) this.lockPart(p);
          else allDone = false;
        }
      }
      if (allDone) this.autoBuild = false;
    }

    // Live mechanical & energy animations once all parts are assembled!
    const allLocked = this.parts.length > 0 && this.parts.every((p) => p.locked);
    if (allLocked && this.activated && this.model) {
      const mid = this.model.id;
      this.visorOpen += (this.visorTarget - this.visorOpen) * Math.min(1, dt * 7);
      for (const p of this.parts) {
        const pid = p.def.id;
        if (mid === "ironman-helmet") {
          if (pid === "faceplate") {
            p.group.rotation.x = -this.visorOpen * 0.82;
            p.group.position.set(p.home.x, p.home.y + this.visorOpen * 0.44, p.home.z - this.visorOpen * 0.12);
          } else if (pid === "eyes") {
            p.holoMat.uniforms.uHover.value = 0.5 + 0.4 * Math.sin(t * 4.0);
          }
        } else if (mid === "arc-reactor") {
          if (pid === "emitters") p.group.rotation.z = t * 0.75;
          else if (pid === "halo") p.group.rotation.z = -t * 0.45;
          else if (pid === "prism") p.holoMat.uniforms.uHover.value = 0.45 + 0.35 * Math.sin(t * 5.0);
        } else if (mid === "time-machine") {
          if (pid === "outer-gyro") p.group.rotation.z = t * 0.55;
          else if (pid === "inner-gimbal") { p.group.rotation.x = t * 0.85; p.group.rotation.y = t * 0.65; }
          else if (pid === "mobius") { p.group.rotation.z = -t * 1.3; p.group.rotation.y = t * 0.9; p.holoMat.uniforms.uHover.value = 0.5; }
        } else if (mid === "portal-gate") {
          if (pid === "glyphs") p.group.rotation.z = t * 0.55;
          else if (pid === "vortex") p.holoMat.uniforms.uHover.value = 0.35 + 0.3 * Math.sin(t * 3.8);
        } else if (mid === "plasma-blade") {
          if (pid === "kyber") p.group.rotation.y = t * 1.8;
          else if (pid === "blade") p.holoMat.uniforms.uHover.value = 0.45 + 0.35 * Math.sin(t * 14.0);
        } else if (mid === "quinjet" || mid === "hover-cycle") {
          p.group.position.y = p.home.y + Math.sin(t * 2.1) * 0.055;
          if (pid === "vtol" || pid === "thrusters") p.holoMat.uniforms.uHover.value = 0.45 + 0.35 * Math.sin(t * 8.0);
        } else if (mid === "chest-armor") {
          if (pid === "socket") p.holoMat.uniforms.uHover.value = 0.5 + 0.35 * Math.sin(t * 4.5);
          else if (pid === "spine") p.group.position.z = p.home.z - 0.04 * (0.5 + 0.5 * Math.sin(t * 2.0));
        } else if (mid === "repulsor-gauntlet") {
          if (pid === "palm") p.holoMat.uniforms.uHover.value = 0.55 + 0.4 * Math.sin(t * 5.2);
        } else if (mid === "neural-implant") {
          if (pid === "halo") p.group.rotation.y = t * 0.65;
          else if (pid === "threads") p.holoMat.uniforms.uHover.value = 0.35 + 0.35 * Math.sin(t * 4.2);
        }
      }
    }

    // Update shader uniforms, laser tethers, sockets & lock-in shockwaves
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];
      const targetHover = i === this.dragIdx || i === this.handDragIdx || i === this.hoverIdx ? 1 : 0;
      p.hover += (targetHover - p.hover) * Math.min(1, dt * 14);
      if (p.flash > 0) p.flash = Math.max(0, p.flash - dt * 1.6);

      p.holoMat.uniforms.uTime.value = t;
      p.holoMat.uniforms.uHover.value = p.hover;
      p.holoMat.uniforms.uFlash.value = p.flash;
      p.edgeMat.opacity = p.locked ? 0.84 : 0.56 + p.hover * 0.42;

      if (!p.locked) {
        const cur = p.group.position.clone().add(p.centroid);
        const dst = p.home.clone().add(p.centroid);
        p.tetherPos[0] = cur.x; p.tetherPos[1] = cur.y; p.tetherPos[2] = cur.z;
        p.tetherPos[3] = dst.x; p.tetherPos[4] = dst.y; p.tetherPos[5] = dst.z;
        (p.tether.geometry.getAttribute("position") as BufferAttribute).needsUpdate = true;
        (p.tether.material as LineBasicMaterial).color.setHex(i === this.dragIdx ? 0xfbbf24 : 0x38bdf8);
        p.socket.lookAt(this.camera.position);
        const sPulse = 1 + 0.18 * Math.sin(t * 4.5 + i);
        p.socket.scale.set(sPulse, sPulse, 1);
      }

      if (p.shockwave.visible) {
        p.shockwave.lookAt(this.camera.position);
        const sc = 1 + (1 - p.flash) * 6.5;
        p.shockwave.scale.set(sc, sc, 1);
        p.shockMat.opacity = p.flash * 0.85;
        if (p.flash <= 0.01) p.shockwave.visible = false;
      }
    }

    // Whisper-clean encrypted-decrypting borderless label on the hovered/dragged 3D part
    const focusIdx = this.dragIdx >= 0 ? this.dragIdx : this.handDragIdx >= 0 ? this.handDragIdx : this.hoverIdx;
    if (focusIdx >= 0 && this.parts[focusIdx] && (!this.parts[focusIdx].locked || this.dragIdx >= 0 || this.handDragIdx >= 0)) {
      const p = this.parts[focusIdx];
      if (focusIdx !== this.tagFocusIdx) {
        this.tagFocusIdx = focusIdx;
        this.tagFocusAt = now;
      }
      const wp = p.group.position.clone().add(p.centroid).applyMatrix4(this.root.matrixWorld).project(this.camera);
      const sx = (wp.x * 0.5 + 0.5) * this.host.clientWidth;
      const sy = (-wp.y * 0.5 + 0.5) * this.host.clientHeight;
      const hexId = (((focusIdx + 1) * 43 + (this.model?.code.charCodeAt(0) || 65)) & 0xff).toString(16).toUpperCase().padStart(2, "0");
      const fullLabel = `0x${hexId} · ${p.def.name}`;
      const prog = Math.min(1, (now - this.tagFocusAt) / 220);
      if (prog < 1) {
        const glyphs = "0123456789ABCDEF⟁⟠⌬∆Ω#";
        const lock = Math.floor(fullLabel.length * prog);
        let scr = "";
        for (let k = 0; k < fullLabel.length; k++) {
          const ch = fullLabel[k];
          scr += k < lock || ch === " " || ch === "·" ? ch : glyphs[(k * 13 + Math.floor(now / 28)) % glyphs.length];
        }
        this.tagEl.textContent = scr;
      } else {
        this.tagEl.textContent = fullLabel;
      }
      this.tagEl.style.transform = `translate(${Math.round(sx + 14)}px, ${Math.round(sy - 12)}px)`;
      this.tagEl.style.opacity = "1";
    } else if (this.tagEl.style.opacity !== "0") {
      this.tagFocusIdx = -1;
      this.tagEl.style.opacity = "0";
    }

    this.controls.update();
    let grabPt: Vector3 | null = null;
    if (this.handDragIdx >= 0 && this.parts[this.handDragIdx]) {
      const p = this.parts[this.handDragIdx];
      this.root.updateMatrixWorld();
      grabPt = this.grabWorld.copy(p.group.position).add(p.centroid).applyMatrix4(this.root.matrixWorld);
    }
    this.hands3d.update(this.camera, this.hands, t, dt, this.host.clientHeight, grabPt, this.handDragOwner);
    this.renderer.render(this.scene, this.camera);

    if (now - this.lastReport > 220) {
      this.lastReport = now;
      const dist = this.camera.position.distanceTo(this.controls.target);
      const yaw = Math.round(((Math.atan2(this.camera.position.x, this.camera.position.z) + this.root.rotation.y) * 180) / Math.PI) % 360;
      const pitch = Math.round((Math.asin(Math.max(-1, Math.min(1, this.camera.position.y / Math.max(0.1, dist)))) * 180) / Math.PI);
      this.cb.onAngles({ yaw, pitch, zoom: Math.round((3.9 / Math.max(0.5, dist)) * 100) });
    }
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.off.forEach((f) => f());
    this.off = [];
    this.clearModel();
    this.hands3d.dispose();
    this.controls.dispose();
    this.coneMat.dispose();
    this.sparkMat.dispose();
    this.ringTex.dispose();
    this.glowTex.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
    this.tagEl.remove();
  }
}

export { BAKED_HOLO_MODELS };
