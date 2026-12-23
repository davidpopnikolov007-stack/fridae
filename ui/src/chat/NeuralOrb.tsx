/* 3D Ferrofluid / Neural Plasma Waveform Orb: reacts in real time to mic FFT frequencies,
   hands-free voice bars, or live AI streaming cadence. */
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { voiceLevel, voiceSpectrum } from "./voiceNote";
import "./neuralOrb.css";

const PASSIVE_KEY = "fridae.neuralOrb.passive";

// Precompute 160 Fibonacci-sphere unit directions for smooth 3D ferrofluid surface deformation
const N_PTS = 160;
const SPHERE: [number, number, number][] = [];
const PHI = Math.PI * (3 - Math.sqrt(5));
for (let i = 0; i < N_PTS; i++) {
  const y = 1 - (i / (N_PTS - 1)) * 2;
  const r = Math.sqrt(Math.max(0, 1 - y * y));
  const th = PHI * i;
  SPHERE.push([Math.cos(th) * r, y, Math.sin(th) * r]);
}

type OrbProps = {
  size?: number;
  mode: "voice" | "streaming" | "passive";
  bars?: number[];
  className?: string;
};

export function NeuralOrb({ size = 54, mode, bars, className = "" }: OrbProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const barsRef = useRef<number[] | undefined>(bars);
  barsRef.current = bars;

  useLayoutEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;

    const pr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = size * pr; cv.height = size * pr;
    ctx.setTransform(pr, 0, 0, pr, 0, 0);

    const samples = new Float32Array(1024);
    const bins = new Uint8Array(128);
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0, last = performance.now();
    let eBass = 0, eMid = 0, eHigh = 0;

    const draw = (now: number) => {
      const dt = Math.min(60, now - last);
      last = now;
      const t = still.matches ? 1.2 : now / 1000;

      // Compute target frequency energy from real mic FFT, hands-free bars, or live AI streaming cadence
      let tBass = 0.14, tMid = 0.12, tHigh = 0.08;
      if (mode === "voice") {
        const b = barsRef.current;
        if (b && b.length) {
          const avg = b.reduce((a, v) => a + v, 0) / b.length;
          tBass = Math.min(1, avg * 0.9);
          tMid = Math.min(1, (b[Math.floor(b.length / 2)] || avg) * 1.1);
          tHigh = Math.min(1, (b[b.length - 1] || avg) * 1.0);
        } else {
          const lvl = voiceLevel(samples);
          const sp = voiceSpectrum(bins);
          tBass = Math.max(lvl * 0.75, sp.bass);
          tMid = Math.max(lvl * 0.9, sp.mid);
          tHigh = Math.max(lvl * 0.65, sp.high);
        }
      } else if (mode === "streaming") {
        // Organic pulsing cadence simulating live neural token output
        tBass = 0.34 + 0.24 * Math.sin(t * 3.8) * Math.cos(t * 1.7);
        tMid = 0.42 + 0.32 * Math.abs(Math.sin(t * 6.2 + Math.sin(t * 2.3)));
        tHigh = 0.28 + 0.30 * Math.abs(Math.sin(t * 11.4));
      } else {
        tBass = 0.14 + 0.06 * Math.sin(t * 1.6);
        tMid = 0.12 + 0.05 * Math.sin(t * 2.4 + 1);
        tHigh = 0.08 + 0.04 * Math.sin(t * 3.2 + 2);
      }

      const k = 1 - Math.exp(-dt / 55);
      eBass += (tBass - eBass) * k;
      eMid += (tMid - eMid) * k;
      eHigh += (tHigh - eHigh) * k;

      const cx = size / 2, cy = size / 2;
      const baseR = size * 0.285 * (1 + eBass * 0.22);
      ctx.clearRect(0, 0, size, size);

      // Outer atmospheric plasma aura
      const aura = ctx.createRadialGradient(cx, cy, baseR * 0.3, cx, cy, size * 0.49);
      const hot = mode === "streaming" ? "217, 70, 239" : "56, 189, 248";
      aura.addColorStop(0, `rgba(${hot}, ${(0.28 + eMid * 0.25).toFixed(3)})`);
      aura.addColorStop(0.55, `rgba(99, 102, 241, ${(0.14 + eBass * 0.16).toFixed(3)})`);
      aura.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = aura;
      ctx.beginPath(); ctx.arc(cx, cy, size * 0.49, 0, Math.PI * 2); ctx.fill();

      // Tilted magnetic orbital ring behind sphere
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * 0.55);
      ctx.scale(1, 0.34);
      ctx.strokeStyle = `rgba(125, 211, 252, ${(0.26 + eHigh * 0.45).toFixed(3)})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.arc(0, 0, baseR * 1.38, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();

      // Deep obsidian-indigo ferrofluid core
      const core = ctx.createRadialGradient(cx - baseR * 0.28, cy - baseR * 0.28, baseR * 0.08, cx, cy, baseR * 1.05);
      core.addColorStop(0, "rgba(186, 230, 253, 0.92)");
      core.addColorStop(0.28, mode === "streaming" ? "rgba(139, 92, 246, 0.88)" : "rgba(37, 99, 235, 0.88)");
      core.addColorStop(0.72, "rgba(15, 23, 48, 0.95)");
      core.addColorStop(1, "rgba(56, 189, 248, 0.45)");
      ctx.fillStyle = core;
      ctx.beginPath(); ctx.arc(cx, cy, baseR * 0.92, 0, Math.PI * 2); ctx.fill();

      // Project 3D deformed ferrofluid spikes & neural plasma nodes
      const rotY = t * (0.9 + eMid * 1.4), rotX = 0.45 + Math.sin(t * 0.7) * 0.35;
      const cyR = Math.cos(rotY), syR = Math.sin(rotY), cxR = Math.cos(rotX), sxR = Math.sin(rotX);

      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < N_PTS; i++) {
        const [ox, oy, oz] = SPHERE[i];
        // 3D spherical harmonic ferrofluid displacement
        const h1 = Math.sin(ox * 4.5 + t * 3.4) * Math.cos(oy * 4.5 - t * 2.8) * Math.sin(oz * 4.5 + t * 2.2);
        const h2 = Math.sin((ox + oy) * 8.0 - t * 6.5) * Math.cos((oy - oz) * 7.5 + t * 5.1);
        const disp = 1 + h1 * (0.14 + eMid * 0.42) + h2 * (0.04 + eHigh * 0.22);

        const x0 = ox * disp, y0 = oy * disp, z0 = oz * disp;
        const x1 = x0 * cyR - z0 * syR, z1 = x0 * syR + z0 * cyR;
        const y2 = y0 * cxR - z1 * sxR, z2 = y0 * sxR + z1 * cxR;

        const depth = (z2 + 1.5) / 2.6;
        if (depth < 0.08) continue;
        const px = cx + x1 * baseR, py = cy + y2 * baseR;
        const peak = Math.max(0, disp - 1);
        const ptR = Math.max(0.7, (0.85 + peak * 2.6) * depth * (size / 54));

        // Color shifts from electric cyan -> violet -> hot magenta/white on high peaks
        const r = Math.round(56 + peak * 260 + (mode === "streaming" ? 75 : 0));
        const g = Math.round(180 + peak * 120 - (mode === "streaming" ? 35 : 0));
        const b = 255;
        ctx.fillStyle = `rgba(${Math.min(255, r)},${Math.min(255, Math.max(80, g))},${b},${Math.min(0.95, (0.28 + depth * 0.55 + peak * 0.9)).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(px, py, ptR, 0, Math.PI * 2); ctx.fill();
      }

      // Second counter-rotating plasma ring in front
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-t * 0.8 + 0.9);
      ctx.scale(1, 0.28);
      ctx.strokeStyle = `rgba(244, 114, 182, ${(0.24 + eMid * 0.5).toFixed(3)})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.arc(0, 0, baseR * 1.24, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      ctx.globalCompositeOperation = "source-over";

      if (!still.matches) raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [size, mode]);

  return <canvas ref={ref} class={"no-orb " + className} style={{ width: size + "px", height: size + "px" }} aria-hidden="true" />;
}

/* Floating compact Neural Waveform Orb dock above the composer: activates automatically while AI streams,
   or stays on passively with Cmd+Shift+O. */
export function NeuralOrbDock({ busy, voiceOn }: { busy: boolean; voiceOn: boolean }) {
  const [passive, setPassive] = useState(() => {
    try { return localStorage.getItem(PASSIVE_KEY) === "1"; } catch { return false; }
  });

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.shiftKey && ev.key.toLowerCase() === "o") {
        ev.preventDefault();
        setPassive((v) => {
          const next = !v;
          try { localStorage.setItem(PASSIVE_KEY, next ? "1" : "0"); } catch {}
          return next;
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (voiceOn || (!busy && !passive)) return null;

  return (
    <div class={"no-dock" + (busy ? " busy" : "")} role="status" aria-label={busy ? "Neural link streaming" : "Neural orb active"}>
      <NeuralOrb size={34} mode={busy ? "streaming" : "passive"} />
      <span class="no-dock-txt">{busy ? "NEURAL STREAM · ACTIVE" : "CORTEX STANDBY"}</span>
      <button type="button" class="no-dock-x" title="Toggle passive Neural Orb (⌘⇧O)" onClick={() => {
        setPassive(false);
        try { localStorage.setItem(PASSIVE_KEY, "0"); } catch {}
      }}>{busy ? "LIVE" : "×"}</button>
    </div>
  );
}
