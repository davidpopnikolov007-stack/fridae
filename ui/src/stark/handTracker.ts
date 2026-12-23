/* Lightweight opt-in 2-hand 3D landmark & gesture tracker powered by offline MediaPipe HandLandmarker.
   - Strictly uses the built-in laptop webcam (FaceTime HD / Built-in / MacBook) and rejects iPhone/Continuity cameras
   - Runs on CPU delegate with aspect-preserving downscaled capture & throttled ~22 FPS inference (zero UI lag)
   - Zero video preview shown — emits smoothed 3D skeletal frames directly to WebGL holographic hands. */
import { cell } from "../store";

export type HandData = {
  id: number;
  handedness: "Left" | "Right";
  landmarks: [number, number, number][]; // 21 mirrored normalized points (x:0..1, y:0..1, z:~-0.2..0.2)
  pinching: boolean;
  pinchStrength: number; // 0..1
  pinchPoint: [number, number, number];
  palmCenter: [number, number, number];
  palmNormal: [number, number, number];
  palmSize: number;
  openness: number; // 0 (fist) .. 1 (open palm)
  rollAngle: number; // wrist roll in radians
};

export type HandFrame = {
  hands: HandData[];
  ts: number;
  active: boolean;
};

export type HandStatus = {
  on: boolean;
  phase: "off" | "loading" | "active" | "error";
  error: string;
  handCount: number;
  cameraLabel: string;
};

export const handStatus = cell<HandStatus>({ on: false, phase: "off", error: "", handCount: 0, cameraLabel: "" });

type Listener = (frame: HandFrame) => void;
const listeners = new Set<Listener>();

let landmarker: any = null;
let loadPromise: Promise<any> | null = null;
let stream: MediaStream | null = null;
let video: HTMLVideoElement | null = null;
let workCanvas: HTMLCanvasElement | null = null;
let workCtx: CanvasRenderingContext2D | null = null;
let rafId = 0;
let lastDetectAt = 0;
let lastMpTs = 0;
let demoHands: HandData[] | null = null;

// ~22 Hz throttled CPU inference on downscaled aspect-correct frame keeps WebGL locked at 60 FPS
const DETECT_INTERVAL_MS = 45;
const WORK_MAX_W = 320;

const PHONE_CAM_RE = /iphone|ipad|continuity|desk\s*view|epoccam|camo|iriun|droidcam|obs\s*virtual|virtual\s*cam|ndi/i;
const LAPTOP_CAM_RE = /facetime|built[- ]?in|macbook|integrated|internal|isight/i;
const CAM_ID_KEY = "fridae.hand.laptopCamId";

// Per-hand adaptive smoothing & pinch hysteresis state keyed stably by handedness
const smoothState = new Map<string, { pts: [number, number, number][]; pinching: boolean; seenAt: number }>();

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function dist3(a: [number, number, number], b: [number, number, number]) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] - b[2]) * 0.55);
}

export function pickLaptopCamera(devices: MediaDeviceInfo[]): MediaDeviceInfo | null {
  const cams = devices.filter((d) => d.kind === "videoinput" && d.deviceId);
  const nonPhone = cams.filter((d) => !PHONE_CAM_RE.test(d.label || ""));
  const builtIn = nonPhone.find((d) => LAPTOP_CAM_RE.test(d.label || ""));
  if (builtIn) return builtIn;
  return nonPhone.find((d) => (d.label || "").trim().length > 0) || null;
}

async function openDeviceById(deviceId: string): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { deviceId: { exact: deviceId }, width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
  } catch {
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: deviceId } },
        audio: false,
      });
    } catch {
      return await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { ideal: deviceId } },
        audio: false,
      });
    }
  }
}

async function openProbeWebcam(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
      audio: false,
    });
  } catch {
    return await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
  }
}

async function openLaptopWebcam(): Promise<{ stream: MediaStream; label: string }> {
  // 1. Check enumerated devices first — if labels are visible, open built-in webcam directly so Continuity Camera is never triggered
  let devices = await navigator.mediaDevices.enumerateDevices().catch(() => [] as MediaDeviceInfo[]);
  const direct = pickLaptopCamera(devices);
  if (direct) {
    try {
      const cam = await openDeviceById(direct.deviceId);
      const trackLabel = cam.getVideoTracks()[0]?.label || direct.label || "Built-in Webcam";
      if (!PHONE_CAM_RE.test(trackLabel)) {
        try { localStorage.setItem(CAM_ID_KEY, direct.deviceId); } catch {}
        return { stream: cam, label: trackLabel };
      }
      cam.getTracks().forEach((t) => t.stop());
    } catch {}
  }

  // 2. If labels are hidden before permission grant, try cached built-in laptop camera deviceId
  let savedId = "";
  try { savedId = localStorage.getItem(CAM_ID_KEY) || ""; } catch {}
  if (savedId) {
    try {
      const cam = await openDeviceById(savedId);
      const trackLabel = cam.getVideoTracks()[0]?.label || "";
      if (!PHONE_CAM_RE.test(trackLabel)) {
        return { stream: cam, label: trackLabel || "Built-in Webcam" };
      }
      cam.getTracks().forEach((t) => t.stop());
    } catch {
      try { localStorage.removeItem(CAM_ID_KEY); } catch {}
    }
  }

  // 3. First-time permission unlock: probe once with soft constraints to reveal device labels,
  //    then immediately drop any phone/Continuity camera and lock onto the built-in laptop webcam
  const probe = await openProbeWebcam();
  const probeTrack = probe.getVideoTracks()[0];
  const probeLabel = probeTrack?.label || "";
  const probeId = probeTrack?.getSettings?.().deviceId || "";
  devices = await navigator.mediaDevices.enumerateDevices().catch(() => [] as MediaDeviceInfo[]);
  const laptop = pickLaptopCamera(devices);

  if (probeLabel && !PHONE_CAM_RE.test(probeLabel) && (LAPTOP_CAM_RE.test(probeLabel) || !laptop || laptop.deviceId === probeId)) {
    const keepId = probeId || laptop?.deviceId || "";
    if (keepId) { try { localStorage.setItem(CAM_ID_KEY, keepId); } catch {} }
    return { stream: probe, label: probeLabel };
  }

  // Never allow Continuity / iPhone camera: close probe and switch strictly to built-in laptop webcam
  probe.getTracks().forEach((t) => t.stop());
  if (!laptop) {
    throw new Error("Built-in laptop webcam not found (skipped phone camera).");
  }
  const cam = await openDeviceById(laptop.deviceId);
  const finalLabel = cam.getVideoTracks()[0]?.label || laptop.label || "Built-in Webcam";
  if (PHONE_CAM_RE.test(finalLabel)) {
    cam.getTracks().forEach((t) => t.stop());
    throw new Error("Skipped phone camera — built-in laptop webcam is unavailable.");
  }
  try { localStorage.setItem(CAM_ID_KEY, laptop.deviceId); } catch {}
  return { stream: cam, label: finalLabel };
}

function buildHandData(
  id: number,
  handedness: "Left" | "Right",
  smoothKey: string,
  raw: { x: number; y: number; z: number }[],
  now: number,
): HandData {
  // Mirror X so moving your hand right moves the holographic hand right on screen
  const mirrored: [number, number, number][] = raw.map((p) => [1 - p.x, p.y, p.z]);
  let st = smoothState.get(smoothKey);
  if (!st || now - st.seenAt > 600) {
    st = { pts: mirrored.map((p) => [p[0], p[1], p[2]]), pinching: false, seenAt: now };
    smoothState.set(smoothKey, st);
  } else {
    st.seenAt = now;
    // Adaptive low-pass filter: crisp when moving fast, buttery steady when hovering/pinching
    for (let i = 0; i < 21; i++) {
      const prev = st.pts[i], cur = mirrored[i];
      const speed = Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
      const alpha = clamp(0.26 + speed * 4.2, 0.26, 0.80);
      prev[0] += (cur[0] - prev[0]) * alpha;
      prev[1] += (cur[1] - prev[1]) * alpha;
      prev[2] += (cur[2] - prev[2]) * alpha;
    }
  }
  const pts = st.pts.map((p) => [p[0], p[1], p[2]] as [number, number, number]);

  // Palm reference frame (wrist #0, index MCP #5, middle MCP #9, ring MCP #13, pinky MCP #17)
  const w = pts[0], iMcp = pts[5], mMcp = pts[9], rMcp = pts[13], pMcp = pts[17];
  const palmCenter: [number, number, number] = [
    (w[0] + iMcp[0] + mMcp[0] + rMcp[0] + pMcp[0]) / 5,
    (w[1] + iMcp[1] + mMcp[1] + rMcp[1] + pMcp[1]) / 5,
    (w[2] + iMcp[2] + mMcp[2] + rMcp[2] + pMcp[2]) / 5,
  ];
  const palmSize = Math.max(0.06, Math.hypot(mMcp[0] - w[0], mMcp[1] - w[1]));

  // Palm normal via cross product (wrist->indexMCP x wrist->pinkyMCP)
  const ax = iMcp[0] - w[0], ay = iMcp[1] - w[1], az = iMcp[2] - w[2];
  const bx = pMcp[0] - w[0], by = pMcp[1] - w[1], bz = pMcp[2] - w[2];
  let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl; ny /= nl; nz /= nl;
  if (handedness === "Left") { nx = -nx; ny = -ny; nz = -nz; }

  // Scale-invariant pinch distance (thumb tip #4 to index tip #8 relative to palm size)
  const thumb = pts[4], index = pts[8];
  const pinchRatio = dist3(thumb, index) / palmSize;
  const engage = 0.46, release = 0.65;
  st.pinching = st.pinching ? pinchRatio < release : pinchRatio < engage;
  const pinchStrength = clamp(1 - (pinchRatio - 0.24) / 0.56, 0, 1);
  const pinchPoint: [number, number, number] = [
    (thumb[0] + index[0]) * 0.5,
    (thumb[1] + index[1]) * 0.5,
    (thumb[2] + index[2]) * 0.5,
  ];

  // Hand openness: calibrated average fingertip distance from palm center relative to palm size
  const tipAvg = ([8, 12, 16, 20].reduce((acc, idx) => acc + dist3(pts[idx], palmCenter), 0) / 4) / palmSize;
  const openness = clamp((tipAvg - 0.68) / 0.56, 0, 1);

  // Wrist roll angle from index MCP to pinky MCP
  const rollAngle = Math.atan2(pMcp[1] - iMcp[1], pMcp[0] - iMcp[0]);

  return {
    id, handedness, landmarks: pts, pinching: st.pinching, pinchStrength,
    pinchPoint, palmCenter, palmNormal: [nx, ny, nz], palmSize, openness, rollAngle,
  };
}

async function ensureLandmarker() {
  if (landmarker) return landmarker;
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    const mp: any = await import("mediapipe");
    const fileset = {
      wasmLoaderPath: "/chunks/mp-vision_wasm_internal.js",
      wasmBinaryPath: "/chunks/mp-vision_wasm_internal.wasm",
    };
    const opts = {
      baseOptions: { modelAssetPath: "/chunks/mp-hand_landmarker.task", delegate: "CPU" as const },
      runningMode: "VIDEO" as const,
      numHands: 2,
      minHandDetectionConfidence: 0.30,
      minHandPresenceConfidence: 0.30,
      minTrackingConfidence: 0.30,
    };
    landmarker = await mp.HandLandmarker.createFromOptions(fileset, opts);
    return landmarker;
  })();
  try {
    return await loadPromise;
  } catch (e) {
    loadPromise = null;
    throw e;
  }
}

function emit(frame: HandFrame) {
  for (const fn of listeners) {
    try { fn(frame); } catch {}
  }
}

function tick() {
  if (!handStatus.get().on && !demoHands) return;
  rafId = requestAnimationFrame(tick);
  const now = performance.now();

  if (demoHands) {
    emit({ hands: demoHands, ts: now, active: true });
    return;
  }

  if (!video || !landmarker || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) return;
  if (now - lastDetectAt < DETECT_INTERVAL_MS) return;
  lastDetectAt = now;

  try {
    let source: HTMLVideoElement | HTMLCanvasElement = video;
    if (workCanvas && workCtx) {
      const targetW = Math.min(WORK_MAX_W, video.videoWidth);
      const targetH = Math.max(120, Math.round(targetW * (video.videoHeight / video.videoWidth)));
      if (workCanvas.width !== targetW || workCanvas.height !== targetH) {
        workCanvas.width = targetW;
        workCanvas.height = targetH;
      }
      workCtx.drawImage(video, 0, 0, targetW, targetH);
      source = workCanvas;
    }
    const mpTs = Math.max(lastMpTs + 1, Math.round(now));
    lastMpTs = mpTs;
    const res = landmarker.detectForVideo(source, mpTs);
    const rawHands: { x: number; y: number; z: number }[][] = res?.landmarks || [];
    const cats: { categoryName?: string }[][] = res?.handedness || [];
    const hands: HandData[] = [];
    const usedKeys = new Set<string>();
    for (let i = 0; i < rawHands.length; i++) {
      // Because we mirrored X, MediaPipe's camera-space "Left" corresponds to user's visual right hand
      const rawName = cats[i]?.[0]?.categoryName || (i === 0 ? "Right" : "Left");
      const hName: "Left" | "Right" = rawName === "Left" ? "Right" : "Left";
      const sKey = usedKeys.has(hName) ? `${hName}_2` : hName;
      usedKeys.add(sKey);
      hands.push(buildHandData(i, hName, sKey, rawHands[i], now));
    }
    const cur = handStatus.get();
    if (cur.handCount !== hands.length) {
      handStatus.set({ ...cur, handCount: hands.length });
    }
    emit({ hands, ts: now, active: true });
  } catch {}
}

export function subscribeHands(fn: Listener): () => void {
  listeners.add(fn);
  if (demoHands) fn({ hands: demoHands, ts: performance.now(), active: true });
  return () => { listeners.delete(fn); };
}

export async function startHands(): Promise<boolean> {
  const cur = handStatus.get();
  if (cur.on && cur.phase === "active") return true;
  if (cur.phase === "loading") return false;
  if (!navigator.mediaDevices?.getUserMedia) {
    handStatus.set({ on: false, phase: "error", error: "Camera unavailable in this window.", handCount: 0, cameraLabel: "" });
    return false;
  }

  handStatus.set({ on: true, phase: "loading", error: "", handCount: 0, cameraLabel: "" });
  try {
    const [lm, camInfo] = await Promise.all([
      ensureLandmarker(),
      openLaptopWebcam(),
    ]);
    if (!handStatus.get().on) {
      camInfo.stream.getTracks().forEach((t) => t.stop());
      return false;
    }
    landmarker = lm;
    stream = camInfo.stream;
    video = document.createElement("video");
    video.srcObject = camInfo.stream;
    video.muted = true;
    video.autoplay = true;
    video.playsInline = true;
    video.setAttribute("playsinline", "");
    video.setAttribute("muted", "");
    video.setAttribute("aria-hidden", "true");
    // Attach tiny offscreen video in DOM so macOS WKWebView keeps decoding live frames reliably
    Object.assign(video.style, {
      position: "fixed", left: "-4px", top: "-4px", width: "2px", height: "2px",
      opacity: "0.001", pointerEvents: "none", zIndex: "-1",
    });
    document.body.appendChild(video);
    await video.play();
    if (!workCanvas) {
      workCanvas = document.createElement("canvas");
      workCanvas.width = WORK_MAX_W;
      workCanvas.height = 180;
      workCtx = workCanvas.getContext("2d", { willReadFrequently: true });
    }
    lastDetectAt = 0;
    smoothState.clear();
    handStatus.set({ on: true, phase: "active", error: "", handCount: 0, cameraLabel: camInfo.label });
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(tick);
    return true;
  } catch (err: any) {
    stopHands();
    const denied = err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError";
    const msg = denied
      ? "Allow camera access in macOS Privacy & Security, then reopen Fursdae."
      : err?.message || "Could not start hand tracking.";
    handStatus.set({ on: false, phase: "error", error: msg, handCount: 0, cameraLabel: "" });
    return false;
  }
}

export function stopHands() {
  cancelAnimationFrame(rafId);
  rafId = 0;
  if (video) {
    try { video.pause(); } catch {}
    video.srcObject = null;
    try { video.remove(); } catch {}
    video = null;
  }
  if (stream) {
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
  }
  smoothState.clear();
  if (!demoHands) {
    handStatus.set({ on: false, phase: "off", error: "", handCount: 0, cameraLabel: "" });
    emit({ hands: [], ts: performance.now(), active: false });
  }
}

export async function toggleHands(): Promise<boolean> {
  if (handStatus.get().on) {
    stopHands();
    return false;
  }
  return startHands();
}

/* Synthetic hand pose generator for automated headless WebGL testing */
export function makeSyntheticHand(
  handedness: "Left" | "Right",
  pinchX: number,
  pinchY: number,
  scale: number,
  pinching: boolean,
  tilt = 0,
): HandData {
  const s = handedness === "Right" ? 1 : -1;
  const c = Math.cos(tilt), si = Math.sin(tilt);
  // Offset wrist so the thumb-index pinch point lands cleanly at (pinchX, pinchY)
  const anchorX = pinchX + s * 0.24 * scale;
  const anchorY = pinchY + 0.66 * scale;
  const pt = (dx: number, dy: number, dz = 0): [number, number, number] => {
    const rx = (dx * s) * c - dy * si;
    const ry = (dx * s) * si + dy * c;
    return [anchorX + rx * scale, anchorY + ry * scale, dz * scale];
  };
  const gap = pinching ? 0.015 : 0.16;
  const landmarks: [number, number, number][] = [
    pt(0, 0.32, 0.02),                                          // 0 wrist
    pt(-0.22, 0.16, -0.02), pt(-0.34, -0.04, -0.05),            // 1, 2 thumb
    pt(-0.32, -0.26, -0.08), pt(-0.24 - gap * 0.5, -0.66 + gap * 0.2, -0.10), // 3, 4 thumb tip
    pt(-0.14, -0.10, -0.01), pt(-0.22, -0.34, -0.04),           // 5, 6 index
    pt(-0.24, -0.52, -0.07), pt(-0.24 + gap * 0.5, -0.66 - gap * 0.2, -0.09), // 7, 8 index tip
    pt(0.01, -0.14, 0.0), pt(0.02, -0.44, -0.02),               // 9, 10 middle
    pt(0.03, -0.68, -0.04), pt(0.04, -0.88, -0.05),             // 11, 12 middle tip
    pt(0.16, -0.10, 0.01), pt(0.20, -0.38, -0.01),              // 13, 14 ring
    pt(0.22, -0.60, -0.02), pt(0.24, -0.78, -0.03),             // 15, 16 ring tip
    pt(0.30, -0.02, 0.02), pt(0.36, -0.26, 0.01),               // 17, 18 pinky
    pt(0.40, -0.44, 0.0), pt(0.43, -0.60, -0.01),               // 19, 20 pinky tip
  ];
  const palmCenter: [number, number, number] = [
    (landmarks[0][0] + landmarks[5][0] + landmarks[9][0] + landmarks[13][0] + landmarks[17][0]) / 5,
    (landmarks[0][1] + landmarks[5][1] + landmarks[9][1] + landmarks[13][1] + landmarks[17][1]) / 5,
    (landmarks[0][2] + landmarks[5][2] + landmarks[9][2] + landmarks[13][2] + landmarks[17][2]) / 5,
  ];
  const palmSize = Math.max(0.06, Math.hypot(landmarks[9][0] - landmarks[0][0], landmarks[9][1] - landmarks[0][1]));
  return {
    id: handedness === "Right" ? 0 : 1,
    handedness,
    landmarks,
    pinching,
    pinchStrength: pinching ? 0.96 : 0.08,
    pinchPoint: [
      (landmarks[4][0] + landmarks[8][0]) * 0.5,
      (landmarks[4][1] + landmarks[8][1]) * 0.5,
      (landmarks[4][2] + landmarks[8][2]) * 0.5,
    ],
    palmCenter,
    palmNormal: [0, 0, -1],
    palmSize,
    openness: pinching ? 0.35 : 0.88,
    rollAngle: tilt,
  };
}

export function setDemoHands(hands: HandData[] | null) {
  demoHands = hands;
  if (hands && hands.length) {
    handStatus.set({ on: true, phase: "active", error: "", handCount: hands.length, cameraLabel: "FaceTime HD Camera" });
    emit({ hands, ts: performance.now(), active: true });
    if (!rafId) rafId = requestAnimationFrame(tick);
  } else {
    cancelAnimationFrame(rafId);
    rafId = 0;
    handStatus.set({ on: false, phase: "off", error: "", handCount: 0, cameraLabel: "" });
    emit({ hands: [], ts: performance.now(), active: false });
  }
}
