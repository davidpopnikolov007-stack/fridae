/* Volumetric 3D WebGL Holographic Cyber-Hands Overlay:
   - 24 real 3D Fresnel-glowing tapered phalanx bone cylinders per hand (never skinny 1px lines!)
   - 21 glowing 3D cyber-knuckle spheres + bright plasma fingertip star halos
   - Translucent volumetric holographic palm plate + glowing wrist telemetry cuff + rotating palm gyro ring
   - Blazing gold-white pinch ignition core + multi-strand 3D energy arc to grabbed part
   - Dual-hand volumetric plasma tether + midpoint calibration ring when spreading/compressing */
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide,
  DynamicDrawUsage, Group, Line, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial,
  PerspectiveCamera, PlaneGeometry, Points, Quaternion, RingGeometry, Scene, ShaderMaterial,
  SphereGeometry, Vector3,
} from "three";
import { glowTexture, ringTexture } from "./look";
import type { HandData } from "../stark/handTracker";

const BONE_PAIRS: [number, number, number][] = [
  // [jointA, jointB, thicknessMultiplier]
  [0, 1, 1.15], [1, 2, 1.05], [2, 3, 0.92], [3, 4, 0.78],       // Thumb
  [0, 5, 1.05], [5, 6, 0.95], [6, 7, 0.82], [7, 8, 0.68],       // Index
  [0, 9, 1.08], [9, 10, 0.98], [10, 11, 0.84], [11, 12, 0.70],  // Middle
  [0, 13, 1.02], [13, 14, 0.92], [14, 15, 0.78], [15, 16, 0.66],// Ring
  [0, 17, 0.98], [17, 18, 0.86], [18, 19, 0.74], [19, 20, 0.62],// Pinky
  [5, 9, 0.86], [9, 13, 0.86], [13, 17, 0.84], [1, 5, 0.88],    // Palm metacarpal arch
];

const PALM_TRIS = [0, 1, 5, 0, 5, 9, 0, 9, 13, 0, 13, 17];
const TIPS = new Set([4, 8, 12, 16, 20]);

const HOLO_BONE_VERT = `
varying vec3 vNorm, vView;
varying float vY;
void main() {
  vY = position.y;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vNorm = normalize(mat3(modelMatrix) * normal);
  vView = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const HOLO_BONE_FRAG = `
uniform vec3 uColor;
uniform float uOpacity, uTime;
varying vec3 vNorm, vView;
varying float vY;
void main() {
  float ndv = abs(dot(normalize(vNorm), normalize(vView)));
  float fresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), 1.45);
  float scan = 0.82 + 0.18 * sin(vY * 26.0 - uTime * 8.0);
  vec3 col = mix(uColor, vec3(0.86, 0.98, 1.0), clamp(fresnel * 0.72 + 0.16, 0.0, 1.0));
  float a = (0.28 + fresnel * 0.68) * scan * uOpacity;
  gl_FragColor = vec4(col, min(0.95, a));
}`;

const FLARE_VERT = `
attribute float aSize, aTip;
uniform float uScale, uPinch;
varying float vTip, vPinch;
void main() {
  vTip = aTip;
  vPinch = uPinch;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.05), 8.0, 74.0);
  gl_Position = projectionMatrix * mv;
}`;

const FLARE_FRAG = `
uniform sampler2D uMap;
uniform vec3 uColor, uPinchColor;
uniform float uOpacity;
varying float vTip, vPinch;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float r = length(q) * 2.0;
  if (r > 1.0) discard;
  float g = texture2D(uMap, gl_PointCoord).a;
  float core = exp(-r * r * 14.0);
  float ring = smoothstep(0.11, 0.0, abs(r - 0.72)) * (0.35 + 0.55 * vTip);
  float glint = vTip * 0.55 * (exp(-abs(q.x) * 34.0) * exp(-abs(q.y) * 5.0) + exp(-abs(q.y) * 34.0) * exp(-abs(q.x) * 5.0));
  vec3 base = mix(uColor, uPinchColor, clamp(vPinch * (0.35 + 0.65 * vTip), 0.0, 1.0));
  vec3 col = mix(base, vec3(1.0), clamp(core * 0.85 + glint * 0.65 + ring * 0.4, 0.0, 1.0));
  float a = min(1.0, (core * 1.05 + g * 0.62 + ring * 0.55 + glint * 0.7) * uOpacity);
  gl_FragColor = vec4(col, a);
}`;

type HandRig = {
  group: Group;
  boneMat: ShaderMaterial;
  boneMeshes: Mesh[];
  jointMeshes: Mesh[];
  wirePos: Float32Array;
  wireGeo: BufferGeometry;
  wireMat: LineBasicMaterial;
  palmPos: Float32Array;
  palmGeo: BufferGeometry;
  palmMat: MeshBasicMaterial;
  flarePos: Float32Array;
  flareGeo: BufferGeometry;
  flareMat: ShaderMaterial;
  palmRing: Mesh;
  palmRingMat: MeshBasicMaterial;
  wristCuff: Mesh;
  wristCuffMat: MeshBasicMaterial;
  pinchRing: Mesh;
  pinchRingMat: MeshBasicMaterial;
  pinchSpark: Points;
  pinchSparkPos: Float32Array;
  pinchSparkMat: ShaderMaterial;
  fade: number;
  pts3d: Vector3[];
};

const CYAN = new Color(0x38bdf8);
const ICE = new Color(0xa5f3fc);
const GOLD = new Color(0xfbbf24);
const Y_UP = new Vector3(0, 1, 0);
const Z_AXIS = new Vector3(0, 0, 1);

export class HoloHands3D {
  readonly root = new Group();
  private rigs: [HandRig, HandRig];
  private boneUnitGeo = new CylinderGeometry(0.76, 0.94, 1, 8, 1, false);
  private jointUnitGeo = new SphereGeometry(1, 10, 8);
  private grabArcPos = new Float32Array(28 * 3);
  private grabArcGeo: BufferGeometry;
  private grabArcMat: LineBasicMaterial;
  private grabArc: Line;
  private grabArc2Pos = new Float32Array(28 * 3);
  private grabArc2Geo: BufferGeometry;
  private grabArc2Mat: LineBasicMaterial;
  private grabArc2: Line;
  private dualPos = new Float32Array(24 * 3);
  private dualGeo: BufferGeometry;
  private dualMat: LineBasicMaterial;
  private dualBeam: Line;
  private dualPos2 = new Float32Array(24 * 3);
  private dualGeo2: BufferGeometry;
  private dualBeam2: Line;
  private dualRing: Mesh;
  private dualRingMat: MeshBasicMaterial;
  private glowTex = glowTexture();
  private ringTex = ringTexture();
  private tmpA = new Vector3();
  private tmpB = new Vector3();
  private tmpC = new Vector3();
  private tmpDir = new Vector3();
  private tmpN = new Vector3();
  private fwd = new Vector3();
  private right = new Vector3();
  private up = new Vector3();

  constructor(scene: Scene) {
    this.root.renderOrder = 999;
    this.rigs = [this.makeRig(), this.makeRig()];

    // Dual-strand curved electric energy arc from pinching fingertips to grabbed 3D part
    this.grabArcGeo = new BufferGeometry();
    this.grabArcGeo.setAttribute("position", new BufferAttribute(this.grabArcPos, 3).setUsage(DynamicDrawUsage));
    this.grabArcMat = new LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0, blending: AdditiveBlending, depthTest: false, depthWrite: false });
    this.grabArc = new Line(this.grabArcGeo, this.grabArcMat);
    this.grabArc.frustumCulled = false;
    this.grabArc.visible = false;

    this.grabArc2Geo = new BufferGeometry();
    this.grabArc2Geo.setAttribute("position", new BufferAttribute(this.grabArc2Pos, 3).setUsage(DynamicDrawUsage));
    this.grabArc2Mat = new LineBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0, blending: AdditiveBlending, depthTest: false, depthWrite: false });
    this.grabArc2 = new Line(this.grabArc2Geo, this.grabArc2Mat);
    this.grabArc2.frustumCulled = false;
    this.grabArc2.visible = false;

    // Two-hand dual-strand volumetric energy tether + midpoint gyro ring
    this.dualGeo = new BufferGeometry();
    this.dualGeo.setAttribute("position", new BufferAttribute(this.dualPos, 3).setUsage(DynamicDrawUsage));
    this.dualMat = new LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0, blending: AdditiveBlending, depthTest: false, depthWrite: false });
    this.dualBeam = new Line(this.dualGeo, this.dualMat);
    this.dualBeam.frustumCulled = false;
    this.dualBeam.visible = false;

    this.dualGeo2 = new BufferGeometry();
    this.dualGeo2.setAttribute("position", new BufferAttribute(this.dualPos2, 3).setUsage(DynamicDrawUsage));
    this.dualBeam2 = new Line(this.dualGeo2, this.dualMat);
    this.dualBeam2.frustumCulled = false;
    this.dualBeam2.visible = false;

    this.dualRingMat = new MeshBasicMaterial({
      map: this.ringTex, color: 0x7dd3fc, transparent: true, opacity: 0,
      blending: AdditiveBlending, side: DoubleSide, depthTest: false, depthWrite: false,
    });
    this.dualRing = new Mesh(new PlaneGeometry(1, 1), this.dualRingMat);
    this.dualRing.visible = false;

    this.root.add(this.rigs[0].group, this.rigs[1].group, this.grabArc, this.grabArc2, this.dualBeam, this.dualBeam2, this.dualRing);
    scene.add(this.root);
  }

  private makeRig(): HandRig {
    const group = new Group();
    group.visible = false;

    // Volumetric Fresnel holographic bone & joint shader material
    const boneMat = new ShaderMaterial({
      vertexShader: HOLO_BONE_VERT,
      fragmentShader: HOLO_BONE_FRAG,
      uniforms: { uColor: { value: CYAN.clone() }, uOpacity: { value: 0.9 }, uTime: { value: 0 } },
      transparent: true, blending: AdditiveBlending, side: DoubleSide, depthTest: false, depthWrite: false,
    });

    const boneMeshes: Mesh[] = [];
    for (let i = 0; i < BONE_PAIRS.length; i++) {
      const m = new Mesh(this.boneUnitGeo, boneMat);
      m.frustumCulled = false;
      boneMeshes.push(m);
      group.add(m);
    }

    const jointMeshes: Mesh[] = [];
    for (let i = 0; i < 21; i++) {
      const m = new Mesh(this.jointUnitGeo, boneMat);
      m.frustumCulled = false;
      jointMeshes.push(m);
      group.add(m);
    }

    // Crisp inner core wireframe lines inside the volumetric bones for razor-sharp CAD feel
    const wirePos = new Float32Array(BONE_PAIRS.length * 2 * 3);
    const wireGeo = new BufferGeometry();
    wireGeo.setAttribute("position", new BufferAttribute(wirePos, 3).setUsage(DynamicDrawUsage));
    const wireMat = new LineBasicMaterial({
      color: 0xe0f2fe, transparent: true, opacity: 0.65,
      blending: AdditiveBlending, depthTest: false, depthWrite: false,
    });
    const wire = new LineSegments(wireGeo, wireMat);
    wire.frustumCulled = false;

    // Translucent volumetric palm web triangles
    const palmPos = new Float32Array(PALM_TRIS.length * 3);
    const palmGeo = new BufferGeometry();
    palmGeo.setAttribute("position", new BufferAttribute(palmPos, 3).setUsage(DynamicDrawUsage));
    const palmMat = new MeshBasicMaterial({
      color: 0x38bdf8, transparent: true, opacity: 0.16,
      blending: AdditiveBlending, side: DoubleSide, depthTest: false, depthWrite: false,
    });
    const palm = new Mesh(palmGeo, palmMat);
    palm.frustumCulled = false;

    // Luminous star-flare sprites on all 21 joints (extra bright on fingertips!)
    const flarePos = new Float32Array(21 * 3);
    const flareSize = new Float32Array(21);
    const flareTip = new Float32Array(21);
    for (let i = 0; i < 21; i++) {
      const tip = TIPS.has(i);
      flareTip[i] = tip ? 1 : 0;
      flareSize[i] = tip ? 0.145 : i === 0 ? 0.115 : 0.068;
    }
    const flareGeo = new BufferGeometry();
    flareGeo.setAttribute("position", new BufferAttribute(flarePos, 3).setUsage(DynamicDrawUsage));
    flareGeo.setAttribute("aSize", new BufferAttribute(flareSize, 1));
    flareGeo.setAttribute("aTip", new BufferAttribute(flareTip, 1));
    const flareMat = new ShaderMaterial({
      vertexShader: FLARE_VERT, fragmentShader: FLARE_FRAG,
      uniforms: {
        uMap: { value: this.glowTex },
        uColor: { value: CYAN.clone() },
        uPinchColor: { value: GOLD.clone() },
        uScale: { value: 600 },
        uPinch: { value: 0 },
        uOpacity: { value: 0.95 },
      },
      transparent: true, blending: AdditiveBlending, depthTest: false, depthWrite: false,
    });
    const flares = new Points(flareGeo, flareMat);
    flares.frustumCulled = false;

    // Rotating holographic palm projector ring
    const palmRingMat = new MeshBasicMaterial({
      map: this.ringTex, color: 0x38bdf8, transparent: true, opacity: 0.65,
      blending: AdditiveBlending, side: DoubleSide, depthTest: false, depthWrite: false,
    });
    const palmRing = new Mesh(new PlaneGeometry(1, 1), palmRingMat);

    // Holographic wrist telemetry cuff ring
    const wristCuffMat = new MeshBasicMaterial({
      color: 0x7dd3fc, transparent: true, opacity: 0.55,
      blending: AdditiveBlending, side: DoubleSide, depthTest: false, depthWrite: false,
    });
    const wristCuff = new Mesh(new RingGeometry(0.76, 1.0, 28), wristCuffMat);

    // Pinch ignition reticle ring between thumb & index fingertips
    const pinchRingMat = new MeshBasicMaterial({
      color: 0xfbbf24, transparent: true, opacity: 0,
      blending: AdditiveBlending, side: DoubleSide, depthTest: false, depthWrite: false,
    });
    const pinchRing = new Mesh(new RingGeometry(0.68, 1.0, 32), pinchRingMat);

    // Blazing pinch plasma core orb
    const pinchSparkPos = new Float32Array(3);
    const psGeo = new BufferGeometry();
    psGeo.setAttribute("position", new BufferAttribute(pinchSparkPos, 3).setUsage(DynamicDrawUsage));
    psGeo.setAttribute("aSize", new BufferAttribute(Float32Array.from([0.22]), 1));
    psGeo.setAttribute("aTip", new BufferAttribute(Float32Array.from([1]), 1));
    const pinchSparkMat = new ShaderMaterial({
      vertexShader: FLARE_VERT, fragmentShader: FLARE_FRAG,
      uniforms: {
        uMap: { value: this.glowTex },
        uColor: { value: GOLD.clone() },
        uPinchColor: { value: new Color(0xffffff) },
        uScale: { value: 600 },
        uPinch: { value: 1 },
        uOpacity: { value: 0 },
      },
      transparent: true, blending: AdditiveBlending, depthTest: false, depthWrite: false,
    });
    const pinchSpark = new Points(psGeo, pinchSparkMat);
    pinchSpark.frustumCulled = false;

    group.add(palm, wire, flares, palmRing, wristCuff, pinchRing, pinchSpark);
    const pts3d = Array.from({ length: 21 }, () => new Vector3());
    return {
      group, boneMat, boneMeshes, jointMeshes, wirePos, wireGeo, wireMat,
      palmPos, palmGeo, palmMat, flarePos, flareGeo, flareMat,
      palmRing, palmRingMat, wristCuff, wristCuffMat,
      pinchRing, pinchRingMat, pinchSpark, pinchSparkPos, pinchSparkMat,
      fade: 0, pts3d,
    };
  }

  private projectToCam(
    camera: PerspectiveCamera,
    planeDist: number,
    halfH: number,
    halfW: number,
    lm: [number, number, number],
    out: Vector3,
  ) {
    const ndcX = lm[0] * 2 - 1;
    const ndcY = -(lm[1] * 2 - 1);
    const depth = planeDist + lm[2] * halfH * 1.15;
    out.copy(camera.position)
      .addScaledVector(this.fwd, depth)
      .addScaledVector(this.right, ndcX * halfW)
      .addScaledVector(this.up, ndcY * halfH);
    return out;
  }

  update(
    camera: PerspectiveCamera,
    hands: HandData[],
    t: number,
    dt: number,
    viewportHeightPx: number,
    grabTargetWorld?: Vector3 | null,
    grabHandIdx = -1,
    showDualTether = true,
  ) {
    camera.updateMatrixWorld();
    camera.getWorldDirection(this.fwd);
    this.right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    this.up.setFromMatrixColumn(camera.matrixWorld, 1).normalize();

    const planeDist = Math.max(camera.near * 4.5, Math.min(camera.far * 0.14, 2.35));
    const halfH = Math.tan((camera.fov * Math.PI) / 360) * planeDist;
    const halfW = halfH * camera.aspect;
    const unitScale = halfH * 1.25;
    const pointScale = viewportHeightPx * (window.devicePixelRatio || 1) * 0.52 * (planeDist / 2.35);

    const activePalms: Vector3[] = [];

    for (let hi = 0; hi < 2; hi++) {
      const rig = this.rigs[hi];
      const h = hands[hi];
      if (!h) {
        rig.fade = Math.max(0, rig.fade - dt * 6.5);
        if (rig.fade <= 0.01) { rig.group.visible = false; continue; }
      } else {
        rig.fade = Math.min(1, rig.fade + dt * 9.5);
        rig.group.visible = true;

        const baseRad = Math.max(0.008, h.palmSize * unitScale * 0.082);

        for (let j = 0; j < 21; j++) {
          const p = this.projectToCam(camera, planeDist, halfH, halfW, h.landmarks[j], rig.pts3d[j]);
          rig.flarePos[j * 3] = p.x;
          rig.flarePos[j * 3 + 1] = p.y;
          rig.flarePos[j * 3 + 2] = p.z;
          const jm = rig.jointMeshes[j];
          jm.position.copy(p);
          const jr = baseRad * (TIPS.has(j) ? 1.18 : j === 0 ? 1.65 : 1.05);
          jm.scale.set(jr, jr, jr);
        }
        (rig.flareGeo.getAttribute("position") as BufferAttribute).needsUpdate = true;

        // Position & orient all 24 volumetric 3D Fresnel bone cylinders + inner wireframe cores
        for (let b = 0; b < BONE_PAIRS.length; b++) {
          const [a, c, thick] = BONE_PAIRS[b];
          const pa = rig.pts3d[a], pc = rig.pts3d[c];
          const o = b * 6;
          rig.wirePos[o] = pa.x; rig.wirePos[o + 1] = pa.y; rig.wirePos[o + 2] = pa.z;
          rig.wirePos[o + 3] = pc.x; rig.wirePos[o + 4] = pc.y; rig.wirePos[o + 5] = pc.z;

          const bm = rig.boneMeshes[b];
          this.tmpDir.subVectors(pc, pa);
          const len = this.tmpDir.length();
          if (len > 1e-4) {
            bm.visible = true;
            bm.position.copy(pa).add(pc).multiplyScalar(0.5);
            this.tmpDir.divideScalar(len);
            bm.quaternion.setFromUnitVectors(Y_UP, this.tmpDir);
            const r = baseRad * thick;
            bm.scale.set(r, len, r);
          } else {
            bm.visible = false;
          }
        }
        (rig.wireGeo.getAttribute("position") as BufferAttribute).needsUpdate = true;

        for (let k = 0; k < PALM_TRIS.length; k++) {
          const p = rig.pts3d[PALM_TRIS[k]];
          rig.palmPos[k * 3] = p.x; rig.palmPos[k * 3 + 1] = p.y; rig.palmPos[k * 3 + 2] = p.z;
        }
        (rig.palmGeo.getAttribute("position") as BufferAttribute).needsUpdate = true;

        // Rotating palm gyro ring oriented to real 3D palm plane
        this.projectToCam(camera, planeDist, halfH, halfW, h.palmCenter, this.tmpA);
        activePalms.push(this.tmpA.clone());
        rig.palmRing.position.copy(this.tmpA);
        const rSz = Math.max(0.12, h.palmSize * unitScale * 1.48);
        rig.palmRing.scale.set(rSz, rSz, 1);
        this.tmpN
          .copy(this.right).multiplyScalar(h.palmNormal[0])
          .addScaledVector(this.up, -h.palmNormal[1])
          .addScaledVector(this.fwd, -Math.max(0.45, Math.abs(h.palmNormal[2])))
          .normalize();
        rig.palmRing.quaternion.setFromUnitVectors(Z_AXIS, this.tmpN);
        rig.palmRing.rotateZ(t * (hi === 0 ? 0.95 : -0.95));

        // Holographic wrist cuff encircling wrist joint #0 aligned along forearm axis (wrist -> middle MCP)
        rig.wristCuff.position.copy(rig.pts3d[0]);
        this.tmpDir.subVectors(rig.pts3d[9], rig.pts3d[0]).normalize();
        rig.wristCuff.quaternion.setFromUnitVectors(Z_AXIS, this.tmpDir);
        const cuffSz = Math.max(0.05, h.palmSize * unitScale * 0.42);
        rig.wristCuff.scale.set(cuffSz, cuffSz, 1);

        // Pinch plasma ignition between thumb tip #4 and index tip #8
        this.tmpB.copy(rig.pts3d[4]).add(rig.pts3d[8]).multiplyScalar(0.5);
        rig.pinchRing.position.copy(this.tmpB);
        rig.pinchRing.quaternion.copy(camera.quaternion);
        const ps = h.pinching ? 1 : Math.max(0, (h.pinchStrength - 0.5) * 2);
        const pr = unitScale * (0.068 + 0.035 * (1 - ps) + 0.01 * Math.sin(t * 14));
        rig.pinchRing.scale.set(pr, pr, 1);
        rig.pinchSparkPos[0] = this.tmpB.x; rig.pinchSparkPos[1] = this.tmpB.y; rig.pinchSparkPos[2] = this.tmpB.z;
        (rig.pinchSpark.geometry.getAttribute("position") as BufferAttribute).needsUpdate = true;

        // Dynamic cyan -> gold energy shift on pinch / grab
        const isGrabbing = hi === grabHandIdx && !!grabTargetWorld;
        const pMix = h.pinching ? 1 : h.pinchStrength * 0.45;
        rig.boneMat.uniforms.uColor.value.copy(CYAN).lerp(isGrabbing ? GOLD : ICE, pMix * 0.65);
        rig.boneMat.uniforms.uTime.value = t;
        rig.palmMat.color.copy(CYAN).lerp(GOLD, pMix * 0.45);
        rig.palmRingMat.color.copy(CYAN).lerp(GOLD, pMix * 0.72);
        rig.wristCuffMat.color.copy(CYAN).lerp(GOLD, pMix * 0.55);
        rig.flareMat.uniforms.uPinch.value = pMix;
        rig.pinchRingMat.opacity = ps * 0.90 * rig.fade;
        rig.pinchSparkMat.uniforms.uOpacity.value = ps * 0.98 * rig.fade;
      }

      rig.boneMat.uniforms.uOpacity.value = 0.60 * rig.fade;
      rig.wireMat.opacity = 0.36 * rig.fade;
      rig.palmMat.opacity = 0.085 * rig.fade;
      rig.palmRingMat.opacity = 0.54 * rig.fade;
      rig.wristCuffMat.opacity = 0.46 * rig.fade;
      rig.flareMat.uniforms.uOpacity.value = 0.90 * rig.fade;
      rig.flareMat.uniforms.uScale.value = pointScale;
      rig.pinchSparkMat.uniforms.uScale.value = pointScale * 1.25;
    }

    // Dual-strand curved electric energy arc from pinching fingertips to grabbed 3D object
    if (grabTargetWorld && grabHandIdx >= 0 && hands[grabHandIdx]) {
      const rig = this.rigs[grabHandIdx];
      this.tmpA.copy(rig.pts3d[4]).add(rig.pts3d[8]).multiplyScalar(0.5);
      // Project grab target onto the hand's camera depth plane so the crackling arc has full visual richness at any scene scale
      this.tmpDir.copy(grabTargetWorld).sub(camera.position);
      const targetDepth = Math.max(0.1, this.tmpDir.dot(this.fwd));
      if (targetDepth > planeDist * 3.5) {
        this.tmpB.copy(camera.position).addScaledVector(this.tmpDir, (planeDist * 1.04) / targetDepth);
      } else {
        this.tmpB.copy(grabTargetWorld);
      }
      const N = 28;
      for (let i = 0; i < N; i++) {
        const u = i / (N - 1);
        const arch = Math.sin(u * Math.PI);
        const j1 = arch * unitScale * 0.055;
        this.tmpC.lerpVectors(this.tmpA, this.tmpB, u)
          .addScaledVector(this.up, arch * unitScale * 0.085 + Math.sin(u * 15 - t * 18) * j1)
          .addScaledVector(this.right, Math.cos(u * 11 + t * 15) * j1 * 0.78);
        this.grabArcPos[i * 3] = this.tmpC.x; this.grabArcPos[i * 3 + 1] = this.tmpC.y; this.grabArcPos[i * 3 + 2] = this.tmpC.z;

        this.tmpC.lerpVectors(this.tmpA, this.tmpB, u)
          .addScaledVector(this.up, arch * unitScale * 0.055 - Math.cos(u * 13 - t * 14) * j1 * 0.82)
          .addScaledVector(this.right, -Math.sin(u * 12 + t * 16) * j1 * 0.68);
        this.grabArc2Pos[i * 3] = this.tmpC.x; this.grabArc2Pos[i * 3 + 1] = this.tmpC.y; this.grabArc2Pos[i * 3 + 2] = this.tmpC.z;
      }
      (this.grabArcGeo.getAttribute("position") as BufferAttribute).needsUpdate = true;
      (this.grabArc2Geo.getAttribute("position") as BufferAttribute).needsUpdate = true;
      this.grabArcMat.opacity = 0.94;
      this.grabArc2Mat.opacity = 0.72;
      this.grabArc.visible = true;
      this.grabArc2.visible = true;
    } else {
      this.grabArc.visible = false;
      this.grabArc2.visible = false;
    }

    // Two-hand dual-strand spread/compress plasma tether + midpoint calibration ring
    if (showDualTether && activePalms.length === 2) {
      const a = activePalms[0], b = activePalms[1];
      const N = 24;
      for (let i = 0; i < N; i++) {
        const u = i / (N - 1);
        const env = Math.sin(u * Math.PI);
        const w1 = env * Math.sin(u * 12 - t * 10) * unitScale * 0.032;
        const w2 = env * Math.cos(u * 10 + t * 9) * unitScale * 0.028;
        this.tmpC.lerpVectors(a, b, u).addScaledVector(this.up, w1);
        this.dualPos[i * 3] = this.tmpC.x; this.dualPos[i * 3 + 1] = this.tmpC.y; this.dualPos[i * 3 + 2] = this.tmpC.z;
        this.tmpC.lerpVectors(a, b, u).addScaledVector(this.up, -w2);
        this.dualPos2[i * 3] = this.tmpC.x; this.dualPos2[i * 3 + 1] = this.tmpC.y; this.dualPos2[i * 3 + 2] = this.tmpC.z;
      }
      (this.dualGeo.getAttribute("position") as BufferAttribute).needsUpdate = true;
      (this.dualGeo2.getAttribute("position") as BufferAttribute).needsUpdate = true;
      this.dualMat.opacity = 0.68;
      this.dualBeam.visible = true;
      this.dualBeam2.visible = true;

      this.dualRing.position.copy(a).add(b).multiplyScalar(0.5);
      this.dualRing.quaternion.copy(camera.quaternion);
      this.dualRing.rotateZ(-t * 1.1);
      const ds = Math.max(0.12, Math.min(unitScale * 0.54, a.distanceTo(b) * 0.28));
      this.dualRing.scale.set(ds, ds, 1);
      this.dualRingMat.opacity = 0.72;
      this.dualRing.visible = true;
    } else {
      this.dualBeam.visible = false;
      this.dualBeam2.visible = false;
      this.dualRing.visible = false;
    }
  }

  dispose() {
    this.boneUnitGeo.dispose();
    this.jointUnitGeo.dispose();
    for (const r of this.rigs) {
      r.boneMat.dispose();
      r.wireGeo.dispose(); r.wireMat.dispose();
      r.palmGeo.dispose(); r.palmMat.dispose();
      r.flareGeo.dispose(); r.flareMat.dispose();
      r.palmRing.geometry.dispose(); r.palmRingMat.dispose();
      r.wristCuff.geometry.dispose(); r.wristCuffMat.dispose();
      r.pinchRing.geometry.dispose(); r.pinchRingMat.dispose();
      r.pinchSpark.geometry.dispose(); r.pinchSparkMat.dispose();
    }
    this.grabArcGeo.dispose(); this.grabArcMat.dispose();
    this.grabArc2Geo.dispose(); this.grabArc2Mat.dispose();
    this.dualGeo.dispose(); this.dualGeo2.dispose(); this.dualMat.dispose();
    this.dualRing.geometry.dispose(); this.dualRingMat.dispose();
    this.glowTex.dispose(); this.ringTex.dispose();
    this.root.removeFromParent();
  }
}
