/* Procedural 3D anatomical brain geometry: sculpted left/right hemispheres with deep gyri/sulci folds,
   organic cortical pathways, corpus callosum, striated cerebellum, and glowing descending brainstem. */
import { prng } from "./look";

export type BrainCloudData = {
  positions: Float32Array;
  colors: Float32Array;
  sizes: Float32Array;
  alphas: Float32Array;
  fx: Float32Array;
  seeds: Float32Array;
  linePos: Float32Array;
  lineCol: Float32Array;
  lineProg: Float32Array;
  lineSeed: Float32Array;
};

/* Map a unit hemisphere direction (nx, ny, nzAbs >= 0) onto a sculpted 3D cerebral hemisphere.
   X = posterior/occipital (-1) to anterior/frontal (+1)
   Y = inferior (-1) to superior (+1)
   Z = medial fissure (0) to lateral (+hemi). */
export function cortexPoint(nx: number, ny: number, nzAbs: number, hemi: -1 | 1, scale: number): [number, number, number] {
  // Anatomical ovoid proportions
  let x = nx * 1.32;
  let y = ny * 0.88;
  let z = nzAbs * 0.66;

  // Clear medial longitudinal fissure with beveled crown lip
  const medial = 1 - Math.exp(-nzAbs * 6.5);
  const fissureBevel = Math.exp(-nzAbs * 9.0) * 0.085 * (ny > 0 ? 1 : 0.4);
  z = 0.075 + z * (0.85 + 0.15 * medial);
  y -= fissureBevel;

  // Frontal lobe (right, +X): broad rounded forehead; Occipital lobe (left, -X): tapers and lifts over cerebellum
  if (x > 0) {
    y += 0.06 * Math.sin(x * 1.3) * (1 - Math.abs(ny) * 0.6);
    z *= 1 - 0.16 * x * x;
  } else {
    const back = -x;
    y += 0.09 * back * (1 - back * 0.55);
    z *= 1 - 0.22 * back * back;
  }

  // Distinct temporal lobe bulge on lower-lateral sides + Sylvian fissure indent above it
  const tempMask = Math.exp(-Math.pow((nx - 0.04) / 0.48, 2)) * Math.exp(-Math.pow((ny + 0.38) / 0.32, 2)) * medial;
  z += 0.21 * tempMask;
  y -= 0.15 * tempMask;

  // Subtle Sylvian fissure crease separating frontal/parietal from temporal lobe
  const sylvian = Math.exp(-Math.pow((ny + 0.06 - nx * 0.22) / 0.09, 2)) * Math.exp(-Math.pow((nx - 0.1) / 0.55, 2)) * medial;
  z -= 0.065 * sylvian;

  // Concave base under frontal orbital plate & under occipital lobe (for cerebellum)
  if (ny < 0) {
    const low = -ny;
    if (nx > 0.28) y += 0.26 * low * Math.min(1, (nx - 0.28) * 1.5);
    if (nx < -0.18) y += 0.34 * low * Math.min(1, (-nx - 0.18) * 1.45);
  }

  // Deep organic gyri / sulci cortical folding
  const f1 = Math.sin(x * 9.5 + Math.sin(y * 7.2 + hemi * 0.9) * 1.8 + Math.cos(z * 8.1) * 1.3);
  const f2 = Math.cos(y * 10.4 + Math.sin(x * 7.8 - z * 6.4) * 1.6);
  const f3 = Math.sin((x + y) * 13.0 + Math.cos(z * 11.0) * 1.2) * 0.35;
  const ridge = (f1 * f2 + f3) * 0.056 * (0.28 + 0.72 * medial);

  x += nx * ridge;
  y += ny * ridge;
  z += nzAbs * ridge;

  return [x * scale, y * scale, hemi * z * scale];
}

/* Generate the 3D holographic brain shell:
   - Sculpted bioluminescent cortical surface + gyri ridges
   - Organic neural cortical pathways (winding gyri ribbons instead of rigid sphere grid)
   - Corpus callosum bridge connecting hemispheres
   - Striated cerebellum under the occipital lobe
   - Luminous descending brainstem with ascending nerve tracts */
export function buildBrainShell(scale: number): BrainCloudData {
  const { rnd } = prng(202609);
  const pts: number[] = [], cols: number[] = [], szs: number[] = [], als: number[] = [], fxs: number[] = [], sds: number[] = [];
  const lpos: number[] = [], lcol: number[] = [], lprog: number[] = [], lseed: number[] = [];

  const pushPt = (p: [number, number, number], c: [number, number, number], sz: number, al: number, pulse = 0) => {
    pts.push(p[0], p[1], p[2]);
    cols.push(c[0], c[1], c[2]);
    szs.push(sz);
    als.push(al);
    fxs.push(pulse, 0);
    sds.push(rnd());
  };

  const pushSeg = (a: [number, number, number], b: [number, number, number], c: [number, number, number], al: number, prog0 = 0, prog1 = 1, sd = rnd()) => {
    lpos.push(a[0], a[1], a[2], b[0], b[1], b[2]);
    lcol.push(c[0], c[1], c[2], al, c[0], c[1], c[2], al);
    lprog.push(prog0, prog1);
    lseed.push(sd, sd);
  };

  // 1. Sculpted cerebral hemispheres: winding organic gyri contour ribbons + sparse connectome mesh
  const U = 30, V = 16;
  for (let hi = 0; hi < 2; hi++) {
    const hemi: -1 | 1 = hi === 0 ? -1 : 1;
    const hGrid: [number, number, number][][] = [];
    for (let iu = 0; iu <= U; iu++) {
      const row: [number, number, number][] = [];
      const theta = (iu / U) * Math.PI * 2;
      for (let iv = 0; iv <= V; iv++) {
        const phi = 0.04 + (iv / V) * (Math.PI * 0.5 - 0.04);
        // Subtle organic warp so grid lines follow wavy gyri instead of looking geometric
        const warp = Math.sin(theta * 5 + iv * 0.9 + hemi) * 0.055;
        const nz = Math.sin(Math.min(Math.PI * 0.5, Math.max(0.02, phi + warp)));
        const rxy = Math.cos(Math.min(Math.PI * 0.5, Math.max(0.02, phi + warp)));
        const nx = Math.cos(theta) * rxy;
        const ny = Math.sin(theta) * rxy;
        const p = cortexPoint(nx, ny, nz, hemi, scale);
        row.push(p);

        const ridgeTone = 0.5 + 0.5 * Math.sin(nx * 11 + ny * 9.5 + nz * 7);
        const col: [number, number, number] = [
          0.22 + 0.42 * (nx * 0.5 + 0.5) + 0.12 * ridgeTone,
          0.62 + 0.28 * ridgeTone,
          1.0,
        ];
        pushPt(p, col, (3.8 + ridgeTone * 4.8) * (scale / 180), 0.18 + 0.28 * ridgeTone, ridgeTone > 0.86 ? 0.4 : 0);
      }
      hGrid.push(row);
    }

    // Winding gyri filaments along the cortex
    for (let iu = 0; iu < U; iu++) {
      for (let iv = 0; iv < V; iv++) {
        const a = hGrid[iu][iv], b = hGrid[iu + 1][iv], c = hGrid[iu][iv + 1];
        const t = iv / V;
        const col: [number, number, number] = [0.24 + 0.40 * (1 - t), 0.68 + 0.24 * t, 1.0];
        if (iv > 0 && (iv % 2 === 0 || (iu + iv) % 3 === 0)) {
          pushSeg(a, b, col, 0.11 + 0.11 * Math.sin(t * Math.PI), iu / U, (iu + 1) / U, iv / V);
        }
        if (iu % 2 === 0 && iv > 0) {
          pushSeg(a, c, [0.52, 0.46, 1.0], 0.085 + 0.08 * t, iv / V, (iv + 1) / V, iu / U);
        }
      }
    }

    // 22 sweeping long-range cortical neural pathways (sulci streams) per hemisphere
    for (let pIdx = 0; pIdx < 22; pIdx++) {
      const steps = 26;
      const baseLat = (pIdx / 22 - 0.5) * 1.45;
      const freq = 3.5 + rnd() * 4.0, phase = rnd() * 6.2832;
      const sd = rnd();
      const col: [number, number, number] = pIdx % 3 === 0
        ? [0.36, 0.88, 1.0]
        : pIdx % 3 === 1
          ? [0.74, 0.46, 1.0]
          : [0.42, 0.68, 1.0];
      let prev: [number, number, number] | null = null;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const lon = -Math.PI * 0.88 + t * Math.PI * 1.76;
        const lat = Math.max(-1.25, Math.min(1.25, baseLat + Math.sin(t * freq * Math.PI + phase) * 0.22));
        const nx = Math.cos(lat) * Math.cos(lon);
        const ny = Math.sin(lat);
        const nz = Math.abs(Math.cos(lat) * Math.sin(lon)) * 0.92 + 0.06;
        const pt = cortexPoint(nx, ny, Math.min(1, nz), hemi, scale * 1.008);
        if (prev) pushSeg(prev, pt, col, 0.22 * Math.sin(t * Math.PI), t - 1 / steps, t, sd);
        prev = pt;
      }
    }
  }

  // 2. Dense bioluminescent cortical dust (2,400 sparkling synaptic nodes across the folded cortex)
  for (let i = 0; i < 2400; i++) {
    const hemi: -1 | 1 = i % 2 === 0 ? -1 : 1;
    const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    const nx = Math.cos(a) * s, ny = u, nz = Math.abs(Math.sin(a) * s);
    const jitter = 0.96 + rnd() * 0.055;
    const p = cortexPoint(nx, ny, nz, hemi, scale * jitter);
    const tint = rnd();
    const col: [number, number, number] = tint < 0.52
      ? [0.34, 0.84, 1.0]
      : tint < 0.80
        ? [0.68, 0.46, 1.0]
        : [1.0, 0.50, 0.88];
    pushPt(p, col, (3.0 + rnd() * 5.2) * (scale / 180), 0.16 + rnd() * 0.32, rnd() > 0.90 ? 0.55 : 0);
  }

  // 3. Corpus callosum bridge arcs connecting left and right hemispheres across the fissure
  for (let i = 0; i < 32; i++) {
    const f = (i / 31) * 2 - 1;
    const x = f * 0.66 * scale;
    const y = (0.16 - f * f * 0.18) * scale;
    const zSpan = (0.30 + 0.12 * (1 - Math.abs(f))) * scale;
    const segs = 8, sd = rnd();
    let prev: [number, number, number] | null = null;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs, ang = (t - 0.5) * Math.PI;
      const p: [number, number, number] = [x, y + Math.cos(ang) * 0.12 * scale, Math.sin(ang) * zSpan];
      if (prev) pushSeg(prev, p, [0.58, 0.88, 1.0], 0.22, (s - 1) / segs, t, sd);
      prev = p;
    }
  }

  // 4. Striated Cerebellum tucked neatly under the occipital lobe
  const cRings = 12, cSegs = 26;
  const cGrid: [number, number, number][][] = [];
  for (let ir = 0; ir <= cRings; ir++) {
    const row: [number, number, number][] = [];
    const lat = (ir / cRings - 0.5) * Math.PI;
    for (let is = 0; is <= cSegs; is++) {
      const lon = (is / cSegs) * Math.PI * 2;
      const folia = 1 + 0.06 * Math.sin(lat * 26);
      const lobeSplit = 1 - 0.12 * Math.exp(-Math.pow(Math.sin(lon) * 4, 2));
      const cx = (-0.68 + Math.cos(lat) * Math.cos(lon) * 0.40 * folia) * scale;
      const cy = (-0.54 + Math.sin(lat) * 0.27 * folia) * scale;
      const cz = (Math.cos(lat) * Math.sin(lon) * 0.52 * folia * lobeSplit) * scale;
      const p: [number, number, number] = [cx, cy, cz];
      row.push(p);
      pushPt(p, [0.64, 0.50, 1.0], 3.8 * (scale / 180), 0.30, 0);
    }
    cGrid.push(row);
  }
  for (let ir = 0; ir < cRings; ir++) {
    for (let is = 0; is < cSegs; is++) {
      pushSeg(cGrid[ir][is], cGrid[ir][is + 1], [0.68, 0.50, 1.0], 0.22, is / cSegs, (is + 1) / cSegs, ir / cRings);
      if (is % 3 === 0) pushSeg(cGrid[ir][is], cGrid[ir + 1][is], [0.46, 0.68, 1.0], 0.11, ir / cRings, (ir + 1) / cRings, is / cSegs);
    }
  }

  // 5. Luminous Brainstem & Pons descending cleanly from the midbrain
  const sRings = 10, sSegs = 16;
  const sGrid: [number, number, number][][] = [];
  for (let ir = 0; ir <= sRings; ir++) {
    const row: [number, number, number][] = [];
    const t = ir / sRings;
    const ponsBulge = Math.exp(-Math.pow((t - 0.28) / 0.18, 2)) * 0.075;
    const rad = (0.18 - t * 0.08 + ponsBulge) * scale;
    const cx = (-0.16 - t * 0.22 + ponsBulge * 0.7) * scale;
    const cy = (-0.36 - t * 0.74) * scale;
    for (let is = 0; is <= sSegs; is++) {
      const a = (is / sSegs) * Math.PI * 2;
      const p: [number, number, number] = [cx + Math.cos(a) * rad * 0.95, cy, Math.sin(a) * rad];
      row.push(p);
      pushPt(p, [0.36, 0.82, 1.0], 3.8 * (scale / 180), 0.36 * (1 - t * 0.45), t < 0.6 ? 0.3 : 0);
    }
    sGrid.push(row);
  }
  for (let ir = 0; ir < sRings; ir++) {
    const fade = 1 - (ir / sRings) * 0.5;
    for (let is = 0; is < sSegs; is++) {
      pushSeg(sGrid[ir][is], sGrid[ir + 1][is], [0.36, 0.84, 1.0], 0.30 * fade, ir / sRings, (ir + 1) / sRings, is / sSegs);
      if (ir % 2 === 0) pushSeg(sGrid[ir][is], sGrid[ir][is + 1], [0.54, 0.62, 1.0], 0.18 * fade, is / sSegs, (is + 1) / sSegs, ir / sRings);
    }
  }

  return {
    positions: Float32Array.from(pts),
    colors: Float32Array.from(cols),
    sizes: Float32Array.from(szs),
    alphas: Float32Array.from(als),
    fx: Float32Array.from(fxs),
    seeds: Float32Array.from(sds),
    linePos: Float32Array.from(lpos),
    lineCol: Float32Array.from(lcol),
    lineProg: Float32Array.from(lprog),
    lineSeed: Float32Array.from(lseed),
  };
}

/* Anatomical lobe anchor positions (normalized to brain scale = 1) spread generously across the cortex. */
const LOBE_SLOTS: [number, number, number][] = [
  [0.06, 0.16, 0.20],    // 0: Central fronto-parietal cortex
  [0.74, 0.10, -0.22],   // 1: Prefrontal cortex (anterior right)
  [-0.68, 0.02, -0.22],  // 2: Occipital-temporal cortex (posterior left)
  [0.18, -0.34, 0.44],   // 3: Right temporal lobe
  [-0.18, -0.34, -0.44], // 4: Left temporal lobe
  [0.54, 0.38, 0.26],    // 5: Superior frontal lobe
  [-0.62, -0.46, 0.18],  // 6: Cerebellar region
  [-0.34, 0.42, 0.26],   // 7: Superior parietal lobule
  [0.76, -0.18, 0.22],   // 8: Inferior frontal / orbital cortex
  [-0.78, 0.24, 0.18],   // 9: Superior occipital lobe
  [0.34, 0.44, -0.24],   // 10: Medial frontal crown
  [-0.42, -0.24, 0.42],  // 11: Posterior temporal lobe
];

export function brainLobeAnchors(radii: number[]): { at: Float64Array; scale: number } {
  const N = radii.length, at = new Float64Array(N * 3);
  const maxR = Math.max(45, ...radii);
  const totalVol = radii.reduce((s, r) => s + r * r, 0);
  const scale = Math.max(180, maxR * 1.92, Math.sqrt(totalVol) * 1.5);
  const order = radii.map((_, i) => i).sort((a, b) => radii[b] - radii[a]);
  order.forEach((catIdx, rank) => {
    const slot = LOBE_SLOTS[rank % LOBE_SLOTS.length];
    const ringBoost = rank >= LOBE_SLOTS.length ? 0.85 : 1;
    at[catIdx * 3] = slot[0] * scale * ringBoost;
    at[catIdx * 3 + 1] = slot[1] * scale * ringBoost;
    at[catIdx * 3 + 2] = slot[2] * scale * ringBoost;
  });
  return { at, scale };
}
