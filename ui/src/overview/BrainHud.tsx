/*Frameless ambient EEG wave for the 3D Knowledge Brain — zero cards, borders, or text clutter. */
import { useEffect, useRef } from "preact/hooks";
import type { KnowledgeMap } from "./kmap";

export function BrainHud({ map, hideRight }: { map: KnowledgeMap; hideRight: boolean }) {
  const eegRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (hideRight) return;
    const cv = eegRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    let raf = 0, alive = true;
    const W = 160, H = 36;
    const pr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = W * pr; cv.height = H * pr;
    ctx.setTransform(pr, 0, 0, pr, 0, 0);

    const channels = [
      { color: "rgba(56, 189, 248, 0.52)", y: 10, freq: 2.4, speed: 2.8, base: 2.6 },
      { color: "rgba(167, 139, 250, 0.45)", y: 19, freq: 4.8, speed: 4.6, base: 2.2 },
      { color: "rgba(244, 114, 182, 0.42)", y: 28, freq: 7.8, speed: 7.4, base: 1.8 },
    ];

    const draw = (now: number) => {
      if (!alive) return;
      const t = now / 1000;
      const m = map.telemetry();
      const act = Math.min(1, m.busyChats * 0.55 + m.recentPulse * 0.75);
      ctx.clearRect(0, 0, W, H);
      for (let ci = 0; ci < channels.length; ci++) {
        const ch = channels[ci];
        const amp = ch.base + (ci === 0 ? 1.8 * act : ci === 1 ? 3.2 * act : 4.6 * (m.recentPulse + m.busyChats * 0.35));
        ctx.strokeStyle = ch.color;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let x = 0; x <= W; x += 2) {
          const u = x / W;
          const env = Math.sin(u * Math.PI);
          const yOff = (
            Math.sin(u * Math.PI * 2 * ch.freq - t * ch.speed + ci * 1.7) * 0.65 +
            Math.sin(u * Math.PI * 2 * (ch.freq * 1.7) + t * (ch.speed * 0.8)) * 0.35
          ) * amp * env;
          const py = ch.y + yOff;
          if (x === 0) ctx.moveTo(x, py); else ctx.lineTo(x, py);
        }
        ctx.stroke();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, [map, hideRight]);

  if (hideRight) return null;
  return <canvas ref={eegRef} class="bn-eeg-minimal" width="160" height="36" aria-hidden="true" />;
}
