/* 3D view theme color resolution, cosmic nebula palettes, PRNG, and procedural canvas textures. */
import { CanvasTexture } from "three";

export type RGB = [number, number, number];
export type NebulaPalette = { core: RGB; nebula: RGB; accent: RGB };
export const light = () => document.documentElement.dataset.appearance === "light";

export function prng(seed: number) {
  let x = (seed | 0) || 1;
  if (x < 0) x = -x;
  const rnd = () => ((x = (x * 16807) % 2147483647) / 2147483647);
  const gauss = () => { let u = 0; while (!u) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * rnd()); };
  return { rnd, gauss };
}

export function mixRgb(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/* Curated deep-space spectral palettes: each category becomes its own distinct celestial nebula system. */
export const NEBULA_PALETTES: NebulaPalette[] = [
  { core: [0.42, 0.88, 1.00], nebula: [0.16, 0.56, 0.98], accent: [0.45, 0.36, 0.98] }, // Orion Cyan / Sapphire
  { core: [1.00, 0.56, 0.88], nebula: [0.82, 0.28, 0.94], accent: [0.44, 0.26, 0.96] }, // Carina Magenta / Violet
  { core: [1.00, 0.84, 0.44], nebula: [0.98, 0.48, 0.16], accent: [0.88, 0.20, 0.42] }, // Helix Gold / Solar Amber
  { core: [0.38, 0.96, 0.82], nebula: [0.08, 0.76, 0.58], accent: [0.10, 0.62, 0.94] }, // Lagoon Aurora / Emerald
  { core: [0.78, 0.68, 1.00], nebula: [0.54, 0.34, 0.98], accent: [0.92, 0.32, 0.68] }, // Veil Astral / Indigo-Rose
  { core: [1.00, 0.66, 0.72], nebula: [0.96, 0.28, 0.42], accent: [0.98, 0.62, 0.18] }, // Rosette Crimson / Coral
  { core: [0.64, 0.84, 1.00], nebula: [0.24, 0.54, 0.98], accent: [0.12, 0.84, 0.92] }, // Pleiades Glacier / Ice
  { core: [0.76, 0.96, 0.44], nebula: [0.18, 0.82, 0.42], accent: [0.10, 0.74, 0.72] }, // Crab Quasar / Jade
];

export function paletteFor(index: number): NebulaPalette {
  const n = NEBULA_PALETTES.length;
  return NEBULA_PALETTES[((index % n) + n) % n];
}

function cssRgb(prop: string): RGB {
  const fb = light() ? "39,39,42" : "236,236,237";
  const fn = (window as any).resolveCssRgb as ((p: string, f: string) => string) | undefined;
  const parts = (fn ? fn(prop, fb) : fb).split(",").map(Number);
  return parts.length === 3 && parts.every(isFinite) ? [parts[0] / 255, parts[1] / 255, parts[2] / 255] : [0.925, 0.925, 0.929];
}
export const inkColor = (): RGB => cssRgb("--text");
export const accentColor = (): RGB => cssRgb("--accent");

/* Multi-layered filamentous nebula cloud with ionized tendrils and bright dust knots. */
export function cloudTexture(seed: number) {
  const s = 256, cv = document.createElement("canvas"); cv.width = cv.height = s;
  const c = cv.getContext("2d")!, { rnd, gauss } = prng(seed * 7919 + 17);
  // Broad soft emission base
  for (let i = 0; i < 48; i++) {
    const cx = s / 2 + gauss() * s * 0.14, cy = s / 2 + gauss() * s * 0.14, r = s * (0.08 + rnd() * 0.22);
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, "rgba(255,255,255,0.12)"); g.addColorStop(0.55, "rgba(255,255,255,0.04)"); g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g; c.fillRect(0, 0, s, s);
  }
  // Anisotropic wispy filaments stretched along curved arcs
  for (let i = 0; i < 24; i++) {
    c.save();
    const ang = rnd() * Math.PI * 2, dist = rnd() * s * 0.18;
    c.translate(s / 2 + Math.cos(ang) * dist, s / 2 + Math.sin(ang) * dist);
    c.rotate(ang + (rnd() - 0.5) * 1.1);
    c.scale(1.8 + rnd() * 1.6, 0.35 + rnd() * 0.35);
    const r = s * (0.07 + rnd() * 0.11);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, "rgba(255,255,255,0.16)"); g.addColorStop(0.5, "rgba(255,255,255,0.05)"); g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill();
    c.restore();
  }
  c.globalCompositeOperation = "destination-in";
  const m = c.createRadialGradient(s / 2, s / 2, s * 0.12, s / 2, s / 2, s / 2);
  m.addColorStop(0, "rgba(0,0,0,1)"); m.addColorStop(0.7, "rgba(0,0,0,0.65)"); m.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = m; c.fillRect(0, 0, s, s);
  const t = new CanvasTexture(cv); t.needsUpdate = true;
  return t;
}

/* Sweeping spiral / vortex emission nebula texture for outer cluster halos. */
export function nebulaSwirlTexture(seed: number) {
  const s = 256, cv = document.createElement("canvas"); cv.width = cv.height = s;
  const c = cv.getContext("2d")!, { rnd } = prng(seed * 3571 + 29);
  const arms = 2 + (seed % 2), twist = 2.6 + rnd() * 1.4;
  for (let arm = 0; arm < arms; arm++) {
    const base = (arm / arms) * Math.PI * 2;
    for (let step = 0; step < 34; step++) {
      const f = step / 34, rad = s * (0.04 + f * 0.36);
      const ang = base + f * twist + (rnd() - 0.5) * 0.25;
      const x = s / 2 + Math.cos(ang) * rad, y = s / 2 + Math.sin(ang) * rad;
      const r = s * (0.05 + (1 - f * 0.45) * 0.11);
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      const a = 0.095 * (1 - f * 0.65);
      g.addColorStop(0, `rgba(255,255,255,${a.toFixed(3)})`); g.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }
  c.globalCompositeOperation = "destination-in";
  const m = c.createRadialGradient(s / 2, s / 2, s * 0.08, s / 2, s / 2, s / 2);
  m.addColorStop(0, "rgba(0,0,0,1)"); m.addColorStop(0.72, "rgba(0,0,0,0.55)"); m.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = m; c.fillRect(0, 0, s, s);
  const t = new CanvasTexture(cv); t.needsUpdate = true;
  return t;
}

/* Crisp astrolabe / orbital ring texture with fine concentric hairlines, soft bloom, and degree ticks. */
export function ringTexture() {
  const s = 512, cv = document.createElement("canvas"); cv.width = cv.height = s;
  const c = cv.getContext("2d")!, mid = s / 2;
  // Soft luminous equatorial dust band
  const band = c.createRadialGradient(mid, mid, s * 0.31, mid, mid, s * 0.48);
  band.addColorStop(0, "rgba(255,255,255,0)");
  band.addColorStop(0.42, "rgba(255,255,255,0.11)");
  band.addColorStop(0.55, "rgba(255,255,255,0.18)");
  band.addColorStop(0.70, "rgba(255,255,255,0.06)");
  band.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = band; c.fillRect(0, 0, s, s);

  // Primary fine orbital hairline
  c.strokeStyle = "rgba(255,255,255,0.72)";
  c.lineWidth = 1.6;
  c.beginPath(); c.arc(mid, mid, s * 0.405, 0, Math.PI * 2); c.stroke();

  // Secondary delicate outer dashed hairline
  c.save();
  c.strokeStyle = "rgba(255,255,255,0.34)";
  c.lineWidth = 1.0;
  c.setLineDash([6, 10]);
  c.beginPath(); c.arc(mid, mid, s * 0.445, 0, Math.PI * 2); c.stroke();
  c.restore();

  // Subtle inner hairline
  c.strokeStyle = "rgba(255,255,255,0.22)";
  c.lineWidth = 0.9;
  c.beginPath(); c.arc(mid, mid, s * 0.355, 0, Math.PI * 2); c.stroke();

  // Astrolabe cardinal & minor ticks + 2 bright orbital beads
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2, major = i % 12 === 0;
    const r0 = s * (major ? 0.39 : 0.398), r1 = s * (major ? 0.42 : 0.412);
    c.strokeStyle = major ? "rgba(255,255,255,0.85)" : "rgba(255,255,255,0.32)";
    c.lineWidth = major ? 1.5 : 0.9;
    c.beginPath(); c.moveTo(mid + Math.cos(a) * r0, mid + Math.sin(a) * r0); c.lineTo(mid + Math.cos(a) * r1, mid + Math.sin(a) * r1); c.stroke();
  }
  for (const a of [0.4, 3.54]) {
    const bx = mid + Math.cos(a) * s * 0.405, by = mid + Math.sin(a) * s * 0.405;
    const bg = c.createRadialGradient(bx, by, 0, bx, by, 10);
    bg.addColorStop(0, "rgba(255,255,255,1)"); bg.addColorStop(0.35, "rgba(255,255,255,0.5)"); bg.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = bg; c.beginPath(); c.arc(bx, by, 10, 0, Math.PI * 2); c.fill();
  }
  const t = new CanvasTexture(cv); t.needsUpdate = true;
  return t;
}

export function glowTexture() {
  const s = 128, cv = document.createElement("canvas"); cv.width = cv.height = s;
  const c = cv.getContext("2d")!, g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  for (const [at, a] of [[0, 1], [0.12, 0.92], [0.3, 0.42], [0.58, 0.11], [0.82, 0.025], [1, 0]]) g.addColorStop(at, `rgba(255,255,255,${a})`);
  c.fillStyle = g; c.fillRect(0, 0, s, s);
  const t = new CanvasTexture(cv); t.needsUpdate = true;
  return t;
}
