/* Sleek high-security cipher-decrypt text utility for Fursdae Lab.
   - Smooth left-to-right glyph decryption wave on text changes (zero layout shift)
   - Deterministic hex clearance codes & live mutating quantum cipher stream. */
import { useEffect, useRef, useState } from "preact/hooks";

const GLYPHS = "0123456789ABCDEF⟁⟠⌬⍙⍚∆ΩΣ§#░▒";
const HEX = "0123456789ABCDEF";

export function scrambleString(target: string, progress: number, tick: number): string {
  if (!target || progress >= 1) return target;
  const len = target.length;
  const lockedCount = Math.floor(len * progress);
  let out = "";
  for (let i = 0; i < len; i++) {
    const ch = target[i];
    if (ch === " " || ch === "\n" || ch === "·" || ch === "/") {
      out += ch;
    } else if (i < lockedCount) {
      out += ch;
    } else if (i < lockedCount + 14) {
      // Active decryption frontier: crisp cycling cipher glyphs
      const idx = Math.abs((i * 17 + tick * 7 + ch.charCodeAt(0) * 3)) % GLYPHS.length;
      out += GLYPHS[idx];
    } else {
      // Still encrypted tail: compact hex/cipher blocks
      const idx = Math.abs((i * 13 + tick * 3)) % GLYPHS.length;
      out += GLYPHS[idx];
    }
  }
  return out;
}

/* Deterministic classified hex signature for any node path or title */
export function cipherSignature(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i++) {
    const c = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i * 31), 0x85ebca6b) >>> 0;
  }
  const b = (n: number) => n.toString(16).toUpperCase().padStart(4, "0").slice(0, 4);
  const tier = (h1 % 4) + 3;
  return `ENC//${b(h1 >>> 16)}·${b(h1 & 0xffff)}·${b(h2 >>> 16)}  [CL-${tier}]`;
}

/* Hook that smoothly decrypts `text` whenever it changes (or when `trigger` increments). */
export function useCipherText(text: string, durationMs = 380, trigger?: string | number): { display: string; decrypting: boolean } {
  const [state, setState] = useState({ display: text, decrypting: false });
  const rafRef = useRef(0);

  useEffect(() => {
    cancelAnimationFrame(rafRef.current);
    if (!text) {
      setState({ display: "", decrypting: false });
      return;
    }
    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced || durationMs <= 0) {
      setState({ display: text, decrypting: false });
      return;
    }
    const t0 = performance.now();
    let tick = 0;
    setState({ display: scrambleString(text, 0.04, 1), decrypting: true });

    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / durationMs);
      // Ease-out curve so initial cipher flash is super readable and lands crisply
      const eased = 1 - Math.pow(1 - p, 2.2);
      tick++;
      if (p >= 1) {
        setState({ display: text, decrypting: false });
        return;
      }
      setState({ display: scrambleString(text, eased, tick), decrypting: true });
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafRef.current);
  }, [text, durationMs, trigger]);

  return state;
}

/* Subtle live mutating quantum cipher stream for frameless corner telemetry */
export function useCipherStream(active: boolean): { hash: string; key: string } {
  const [stream, setStream] = useState(() => ({
    hash: "7A4F·9C0E·D18B·3E22",
    key: "Q-AES512 // Ω-4",
  }));

  useEffect(() => {
    if (!active) return;
    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    const chars = Array.from("7A4F9C0ED18B3E22");
    const keys = ["Q-AES512 // Ω-4", "RSA-8192 // Ω-4", "XCHACHA // Ω-4", "KYBER-1K // Ω-4"];
    let step = 0;
    const id = window.setInterval(() => {
      step++;
      // Mutate 3 hex characters per tick so it feels alive without distracting
      for (let k = 0; k < 3; k++) {
        const pos = (step * 5 + k * 7) % chars.length;
        const nextHex = HEX[(step * 11 + k * 13 + pos * 3) % HEX.length];
        chars[pos] = nextHex;
      }
      const s = chars.join("");
      const formatted = `${s.slice(0, 4)}·${s.slice(4, 8)}·${s.slice(8, 12)}·${s.slice(12, 16)}`;
      setStream({
        hash: formatted,
        key: keys[Math.floor(step / 9) % keys.length],
      });
    }, 340);
    return () => window.clearInterval(id);
  }, [active]);

  return stream;
}
