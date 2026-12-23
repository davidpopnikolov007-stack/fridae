/* Glyph-decode ("decryption") text scramble hook for titles, status headers, and telemetry labels. */
import { useEffect, useRef, useState } from "preact/hooks";

const GLYPHS = "0123456789ABCDEF░▒▓◇◈⟡";

export function useGlyphDecode(target: string, ms = 190): string {
  const [shown, setShown] = useState(target);
  const prev = useRef(target);

  useEffect(() => {
    if (target === prev.current) return;
    prev.current = target;
    if (!target || (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches)) {
      setShown(target);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / ms);
      if (p >= 1) { setShown(target); return; }
      const locked = Math.floor(target.length * p);
      let out = target.slice(0, locked);
      for (let i = locked; i < target.length; i++) {
        const ch = target[i];
        out += ch === " " || ch === "·" ? ch : GLYPHS[(i * 7 + Math.floor(now / 26)) % GLYPHS.length];
      }
      setShown(out);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);

  return shown;
}
