/* Procedural subtle UI micro-SFX synthesizer (Web Audio API, zero external audio files). */
import { cell } from "../store";

const SFX_KEY = "fridae.stark.sfx";
const initialOn = (() => { try { return localStorage.getItem(SFX_KEY) !== "0"; } catch { return true; } })();
export const sfxOn = cell(initialOn);

export function toggleSfx() {
  const next = !sfxOn.get();
  sfxOn.set(next);
  try { localStorage.setItem(SFX_KEY, next ? "1" : "0"); } catch {}
  if (next) playTick();
}

let actx: AudioContext | null = null;
function ctx(): AudioContext | null {
  if (!sfxOn.get() || typeof window === "undefined") return null;
  if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
  const AC = window.AudioContext || (window as any).webkitAudioContext;
  if (!AC) return null;
  if (!actx) {
    try { actx = new AC(); } catch { return null; }
  }
  if (actx.state === "suspended") void actx.resume().catch(() => {});
  return actx;
}

function tone(c: AudioContext, freq0: number, freq1: number, dur: number, gain: number, type: OscillatorType = "sine", delay = 0) {
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator(), g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq0, t0);
  if (freq1 !== freq0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq1), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + Math.min(0.012, dur * 0.25));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g); g.connect(c.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}

/* Crisp glass click for Cmd+K selection / HUD buttons. */
export function playTick() {
  const c = ctx(); if (!c) return;
  tone(c, 2200, 1550, 0.032, 0.022, "sine");
  tone(c, 4400, 3200, 0.018, 0.01, "triangle");
}

/* Subtle tactical sonar ping when opening Cmd+K Palette. */
export function playRadar() {
  const c = ctx(); if (!c) return;
  tone(c, 880, 1320, 0.13, 0.024, "sine");
  tone(c, 1760, 1760, 0.09, 0.012, "sine", 0.04);
}

/* Harmonic Cortex power-up hum. */
export function playBoot() {
  const c = ctx(); if (!c) return;
  tone(c, 110, 165, 0.42, 0.032, "sine");
  tone(c, 220, 440, 0.36, 0.02, "triangle", 0.03);
  tone(c, 660, 990, 0.28, 0.014, "sine", 0.1);
}

/* Holographic schematic / Lab Mode sweep. */
export function playScan() {
  const c = ctx(); if (!c) return;
  tone(c, 520, 1180, 0.18, 0.024, "sine");
  tone(c, 1040, 1560, 0.14, 0.012, "triangle", 0.05);
}

/* Resonant confirmation chime when an AI finishes a turn. */
export function playComplete() {
  const c = ctx(); if (!c) return;
  tone(c, 784, 784, 0.14, 0.026, "sine");
  tone(c, 1175, 1175, 0.24, 0.024, "sine", 0.09);
  tone(c, 1568, 1568, 0.2, 0.01, "triangle", 0.14);
}
