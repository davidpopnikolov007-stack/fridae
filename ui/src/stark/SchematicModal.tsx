/* Interactive 3D Holographic Code Schematic Inspector (Stark Lab Blueprint Modal).
   Pulls the active project's live /api/codemap and renders a rotatable 3D cyan blueprint call-graph. */
import { useEffect, useRef, useState } from "preact/hooks";
import { api } from "../api";
import { cell, store } from "../store";
import { playScan, playTick } from "./sfx";

export const schematicOpen = cell(false);
export function openSchematic() { schematicOpen.set(true); }
export function closeSchematic() { playTick(); schematicOpen.set(false); }

type Node = { id: string; label: string; kind: string; x: number; y: number; z: number };
type Edge = [number, number];

const FALLBACK_FILES = [
  "app-rs/main.rs", "app-rs/server.rs", "app-rs/update.rs", "ui/graph3d/brain.ts",
  "ui/graph3d/space.ts", "ui/overview/BrainHud.tsx", "ui/chat/NeuralOrb.tsx",
  "ui/palette/Palette.tsx", "ui/stark/StarkHud.tsx", "ui/stark/sfx.ts",
  "python/rbxpaths.py", "vault/sync.rs",
];

function buildLayout(files: { id: string; label: string; kind?: string }[], rawLinks: [string, string, ...any[]][]): { nodes: Node[]; edges: Edge[] } {
  const list = files.length ? files.slice(0, 48) : FALLBACK_FILES.map((f) => ({ id: f, label: f, kind: f.endsWith(".rs") ? "remote" : "file" }));
  const n = list.length;
  const idx = new Map(list.map((f, i) => [f.id, i]));
  const phi = Math.PI * (3 - Math.sqrt(5));
  const nodes: Node[] = list.map((f, i) => {
    const y = 1 - (i / Math.max(1, n - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const th = phi * i;
    const ring = f.kind === "remote" ? 0.55 : 0.95;
    return { id: f.id, label: f.label, kind: f.kind || "file", x: Math.cos(th) * r * ring, y: y * 0.72, z: Math.sin(th) * r * ring };
  });
  const edges: Edge[] = [];
  for (const l of rawLinks) {
    const a = idx.get(l[0]), b = idx.get(l[1]);
    if (a !== undefined && b !== undefined && a !== b) edges.push([a, b]);
  }
  if (!edges.length) {
    for (let i = 0; i < n; i++) {
      edges.push([i, (i + 1) % n]);
      if (i % 2 === 0) edges.push([i, (i + 3) % n]);
    }
  }
  return { nodes, edges };
}

export function SchematicModal() {
  const open = schematicOpen.use();
  const [title, setTitle] = useState("FRIDAE CORE SCHEMATIC");
  const [counts, setCounts] = useState({ nodes: 0, edges: 0 });
  const [hovered, setHovered] = useState("");
  const dataRef = useRef<{ nodes: Node[]; edges: Edge[] }>({ nodes: [], edges: [] });
  const cvRef = useRef<HTMLCanvasElement>(null);

  // Global hotkey: Cmd+Shift+H toggles Hologram Schematic
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.shiftKey && ev.key.toLowerCase() === "h") {
        ev.preventDefault();
        if (schematicOpen.get()) closeSchematic();
        else { playScan(); openSchematic(); }
      } else if (ev.key === "Escape" && schematicOpen.get()) {
        ev.preventDefault();
        closeSchematic();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Load active project codemap when opened
  useEffect(() => {
    if (!open) return;
    let live = true;
    const s = store.get();
    const proj = s.projects.find((p) => p.path === s.nav.project) || s.projects[0];
    setTitle((proj?.name || "FRIDAE CORE").toUpperCase() + " · 3D BLUEPRINT");
    const apply = (files: any[], links: any[]) => {
      if (!live) return;
      const g = buildLayout(files || [], links || []);
      dataRef.current = g;
      setCounts({ nodes: g.nodes.length, edges: g.edges.length });
    };
    if (proj?.path) {
      api("/api/codemap?path=" + encodeURIComponent(proj.path))
        .then((r: any) => apply(r?.files || [], r?.links || []))
        .catch(() => apply([], []));
    } else {
      apply([], []);
    }
    return () => { live = false; };
  }, [open]);

  // Interactive 3D wireframe hologram renderer
  useEffect(() => {
    if (!open) return;
    const cv = cvRef.current; if (!cv) return;
    const ctx = cv.getContext("2d"); if (!ctx) return;

    let raf = 0, yaw = 0.5, pitch = 0.28, drag: { x: number; y: number } | null = null;
    let ptr: { x: number; y: number } | null = null;

    const onDown = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY }; };
    const onUp = () => { drag = null; };
    const onMove = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      ptr = { x: e.clientX - r.left, y: e.clientY - r.top };
      if (drag) {
        yaw += (e.clientX - drag.x) * 0.008;
        pitch = Math.max(-1.1, Math.min(1.1, pitch + (e.clientY - drag.y) * 0.008));
        drag = { x: e.clientX, y: e.clientY };
      }
    };
    cv.addEventListener("pointerdown", onDown);
    window.addEventListener("pointerup", onUp);
    cv.addEventListener("pointermove", onMove);

    const draw = (now: number) => {
      const W = cv.clientWidth || 820, H = cv.clientHeight || 460;
      const pr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(W * pr) || cv.height !== Math.round(H * pr)) {
        cv.width = Math.round(W * pr); cv.height = Math.round(H * pr);
      }
      ctx.setTransform(pr, 0, 0, pr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      if (!drag) yaw += 0.0045;
      const t = now / 1000, cx = W / 2, cy = H / 2, sc = Math.min(W, H) * 0.37;
      const cyw = Math.cos(yaw), syw = Math.sin(yaw), cph = Math.cos(pitch), sph = Math.sin(pitch);

      const proj = (x: number, y: number, z: number) => {
        const x1 = x * cyw - z * syw, z1 = x * syw + z * cyw;
        const y2 = y * cph - z1 * sph, z2 = y * sph + z1 * cph;
        const k = 2.8 / (3.1 - z2);
        return { x: cx + x1 * sc * k, y: cy + y2 * sc * k, z: z2, k };
      };

      // Perspective blueprint floor grid
      ctx.strokeStyle = "rgba(56, 189, 248, 0.11)";
      ctx.lineWidth = 1;
      for (let g = -4; g <= 4; g++) {
        const a = proj(g * 0.34, 0.92, -1.36), b = proj(g * 0.34, 0.92, 1.36);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        const c = proj(-1.36, 0.92, g * 0.34), d = proj(1.36, 0.92, g * 0.34);
        ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.stroke();
      }

      // Outer Stark orbital scanner ring
      ctx.strokeStyle = "rgba(56, 189, 248, 0.24)";
      ctx.beginPath();
      for (let i = 0; i <= 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        const p = proj(Math.cos(a) * 1.18, 0, Math.sin(a) * 1.18);
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();

      const { nodes, edges } = dataRef.current;
      const pts = nodes.map((nd) => ({ nd, ...proj(nd.x, nd.y, nd.z) }));

      // Laser dependency beams + traveling data packets
      for (let i = 0; i < edges.length; i++) {
        const [ia, ib] = edges[i], a = pts[ia], b = pts[ib];
        if (!a || !b) continue;
        ctx.strokeStyle = "rgba(56, 189, 248, 0.26)";
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        const u = (t * 0.45 + i * 0.19) % 1;
        const px = a.x + (b.x - a.x) * u, py = a.y + (b.y - a.y) * u;
        ctx.fillStyle = "rgba(244, 114, 182, 0.9)";
        ctx.beginPath(); ctx.arc(px, py, 1.7, 0, Math.PI * 2); ctx.fill();
      }

      // Holographic module nodes + hover hit-testing
      let best = "", bd = 26;
      for (const p of pts) {
        const isCore = p.nd.kind === "remote";
        const r = (isCore ? 5.2 : 3.6) * p.k;
        ctx.fillStyle = isCore ? "rgba(244, 114, 182, 0.95)" : "rgba(125, 211, 252, 0.92)";
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = isCore ? "rgba(244, 114, 182, 0.45)" : "rgba(56, 189, 248, 0.4)";
        ctx.beginPath(); ctx.arc(p.x, p.y, r + 3.5, 0, Math.PI * 2); ctx.stroke();

        if (p.z > 0.35 || isCore) {
          ctx.fillStyle = "rgba(224, 242, 254, 0.84)";
          ctx.font = "500 10px ui-monospace, SFMono-Regular, Menlo, monospace";
          ctx.fillText(p.nd.label.slice(0, 26), p.x + r + 6, p.y + 3);
        }
        if (ptr) {
          const d = Math.hypot(p.x - ptr.x, p.y - ptr.y);
          if (d < bd) { bd = d; best = p.nd.label; }
        }
      }
      setHovered(best);
      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      cv.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      cv.removeEventListener("pointermove", onMove);
    };
  }, [open]);

  if (!open) return null;

  return (
    <div class="sk-schem-wrap" onMouseDown={(e) => { if (e.target === e.currentTarget) closeSchematic(); }}>
      <div class="sk-schem" role="dialog" aria-modal="true" aria-label={title}>
        <span class="pal-corner tl" aria-hidden="true" />
        <span class="pal-corner tr" aria-hidden="true" />
        <span class="pal-corner bl" aria-hidden="true" />
        <span class="pal-corner br" aria-hidden="true" />
        <header class="sk-schem-head">
          <i class="sk-dot" />
          <span>{title}</span>
          <span class="sk-schem-sub">{counts.nodes} MODULES · {counts.edges} LINKS</span>
          <button type="button" class="sk-btn" onClick={closeSchematic}>CLOSE · ESC</button>
        </header>
        <canvas ref={cvRef} class="sk-schem-cv" />
        <footer class="sk-schem-foot">
          <span>{hovered ? `TARGET LOCKED · ${hovered}` : "DRAG TO ORBIT · ⌘⇧H TO TOGGLE"}</span>
          <span>HOLOGRAM SCHEMATIC · LIVE</span>
        </footer>
      </div>
    </div>
  );
}
