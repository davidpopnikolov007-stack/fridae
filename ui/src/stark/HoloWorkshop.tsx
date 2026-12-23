/* Minimalist frameless Holographic Lab:
   - Single slim floating glass capsule at bottom-center to switch between the 3D Neural Brain and
     10 sculpted 3D assemblies, with opt-in lag-free CPU hand tracking.
   - In the Neural Brain view, pinching & pulling any node stretches it out on elastic neural tethers
     and displays a sleek floating callout with the node's name and a 1-sentence explanation of what it does. */
import { useEffect, useRef, useState } from "preact/hooks";
import { api } from "../api";
import { at } from "../remote/route";
import { load3d } from "../overview/load3d";
import type { KnowledgeMap, Note } from "../overview/kmap";
import type { HoloStage3D } from "../graph3d/index";
import { HOLO_MODELS } from "./holoModels";
import { labMode, toggleLabMode } from "./StarkHud";
import { handStatus, stopHands, subscribeHands, toggleHands, type HandData } from "./handTracker";
import { cipherSignature, useCipherStream, useCipherText } from "./cipher";
import { BrainGallery } from "./BrainGallery";
import { mindSentenceFor } from "./brainMind";
import { playBoot, playComplete, playScan, playTick } from "./sfx";

const summaryCache = new Map<string, string>();

function fallbackOneSentence(note: Note, place: { category: string; section: string; kind: string }, degree: number): string {
  const degText = degree === 1 ? "1 nearby node" : `${degree} connected nodes`;
  if (note.path === "memory://about/you") {
    return "Stores your personal context and preferences so Fursdae tailors every session to you.";
  }
  if (note.kind === "skill") {
    return `Reusable ${place.category.toLowerCase()} skill linked to ${degText} that guides specialized agent workflows.`;
  }
  if (note.path.startsWith("memory://")) {
    return `Saved ${place.category.toLowerCase()} memory connected to ${degText} that shapes how Fursdae behaves.`;
  }
  if (place.kind === "game") {
    return `Project knowledge node for ${place.section || place.category}, linked across ${degText}.`;
  }
  const loc = place.section ? `${place.category} (${place.section})` : place.category;
  return `Knowledge node in ${loc} linking ${degText} inside your neural graph.`;
}

export function extractOneSentence(raw: string, title: string): string | null {
  if (!raw || !raw.trim()) return null;
  const cleaned = raw
    .replace(/\r/g, "")
    .replace(/^---\n[\s\S]*?\n---\n?/, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!?\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/!?\[\[([^\]]+)\]\]/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");

  const titleLower = title.trim().toLowerCase();
  const lines = cleaned.split("\n");
  const paras: string[] = [];
  let buf: string[] = [];

  const flush = () => {
    if (!buf.length) return;
    const joined = buf.join(" ").replace(/\s+/g, " ").trim();
    buf = [];
    if (joined.length >= 16 && joined.toLowerCase() !== titleLower) paras.push(joined);
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || /^#{1,6}\s/.test(line) || /^[-*_]{3,}$/.test(line) || /^\|.*\|$/.test(line) || /^>\s*\[!\w+\]/.test(line)) {
      flush();
      continue;
    }
    const plain = line
      .replace(/^>\s*/, "")
      .replace(/^[-*+]\s+/, "")
      .replace(/^\d+\.\s+/, "")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/__([^_]+)__/g, "$1")
      .trim();
    if (!plain || plain === "*(No content)*") { flush(); continue; }
    buf.push(plain);
    if (buf.join(" ").length > 180) flush();
  }
  flush();

  const first = paras[0];
  if (!first) return null;

  // Extract the first complete sentence cleanly (avoid splitting on version numbers like 2.0 or e.g.)
  const match = first.match(/^(.{18,}?[.!?])(?:\s|$)/);
  let sent = (match ? match[1] : first).replace(/\s+/g, " ").trim();
  if (sent.length > 160) {
    const cut = sent.slice(0, 156);
    const sp = cut.lastIndexOf(" ");
    sent = (sp > 90 ? cut.slice(0, sp) : cut).replace(/[,;:\s]+$/, "") + "…";
  } else if (!/[.!?…]$/.test(sent)) {
    sent += ".";
  }
  return sent;
}

type PulledNodeInfo = {
  idx: number;
  title: string;
  tag: string;
  color: string;
  sentence: string;
  sig: string;
  pullSeq: number;
  active: boolean;
};

function PulledNodeCard({ pulled }: { pulled: PulledNodeInfo }) {
  const titleCipher = useCipherText(pulled.title, 320, pulled.pullSeq);
  const descCipher = useCipherText(pulled.sentence, 520, pulled.pullSeq);
  const busy = titleCipher.decrypting || descCipher.decrypting;

  return (
    <div class={"wk-node-card" + (pulled.active ? " pulling" : " fading") + (busy ? " decrypting" : "")} role="status" aria-live="polite">
      <div class="wk-node-cipher" aria-hidden="true">
        <span>{pulled.sig}</span>
        <span class={"wk-node-state" + (busy ? " busy" : "")}>{busy ? "DECRYPTING…" : pulled.active ? "DECRYPTED" : "STORED"}</span>
      </div>
      <div class="wk-node-head">
        <i class="wk-node-dot" style={{ background: pulled.color, boxShadow: `0 0 10px ${pulled.color}` }} />
        <strong class={"wk-node-title" + (titleCipher.decrypting ? " cipher-live" : "")}>{titleCipher.display}</strong>
        <span class="wk-node-tag">{pulled.tag}</span>
      </div>
      <p class={"wk-node-desc" + (descCipher.decrypting ? " cipher-live" : "")}>{descCipher.display}</p>
    </div>
  );
}

function HoloStageHost({
  modelId,
  actionRef,
  stageOutRef,
  onLocked,
}: {
  modelId: string;
  actionRef: { current: { explode(): void; assemble(): void; activate(): void } };
  stageOutRef: { current: HoloStage3D | null };
  onLocked(ids: string[]): void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HoloStage3D | null>(null);
  const cbRef = useRef(onLocked);
  cbRef.current = onLocked;

  useEffect(() => {
    let live = true;
    load3d().then((m) => {
      if (!live || !hostRef.current) return;
      const st = new m.HoloStage3D(hostRef.current, {
        onStatus: (ids) => cbRef.current(ids),
        onAngles: () => {},
        onSnap: (all) => { if (all) playBoot(); else playComplete(); },
        onGrab: () => playTick(),
      });
      stageRef.current = st;
      stageOutRef.current = st;
      actionRef.current = {
        explode: () => { playScan(); st.explode(); },
        assemble: () => { playBoot(); st.assemble(); },
        activate: () => { playScan(); st.toggleActivate(); },
      };
      st.loadModel(modelId);
    }).catch(() => {});
    return () => {
      live = false;
      stageRef.current?.dispose();
      stageRef.current = null;
      stageOutRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (stageRef.current) {
      stageRef.current.loadModel(modelId);
      playScan();
    }
  }, [modelId]);

  return <div ref={hostRef} class="wk-stage-host" />;
}

export function HoloWorkshop({
  map,
  hideRight,
  machine = "",
  pickGuardRef,
  onOpenNote,
}: {
  map: KnowledgeMap;
  hideRight: boolean;
  machine?: string;
  pickGuardRef?: { current: ((i: number) => boolean) | null };
  onOpenNote?: (i: number) => void;
}) {
  // Index -1 = 3D Neural Brain; 0..9 = the 10 Blender-sculpted 3D assemblies
  const [idx, setIdx] = useState(-1);
  const [menuOpen, setMenuOpen] = useState(false);
  const [lockedIds, setLockedIds] = useState<string[]>([]);
  const [pulled, setPulled] = useState<PulledNodeInfo | null>(null);
  const [hint, setHint] = useState("");
  const lab = labMode.use();
  const hStat = handStatus.use();
  const actionRef = useRef({ explode: () => {}, assemble: () => {}, activate: () => {} });
  const stageRef = useRef<HoloStage3D | null>(null);
  const handInterceptRef = useRef<((hands: HandData[]) => HandData[]) | null>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const idxRef = useRef(idx);
  idxRef.current = idx;
  const releaseTimer = useRef(0);
  const pullSeq = useRef(0);

  const activeModel = idx >= 0 ? HOLO_MODELS[idx] : null;
  const totalItems = HOLO_MODELS.length + 1;
  const allLocked = !!activeModel && lockedIds.length === activeModel.parts.length;
  const dockTitle = useCipherText(activeModel ? activeModel.name : "Neural Cortex", 260, idx);
  const cipherStream = useCipherStream(!hideRight);

  // Route hand tracking frames directly to whichever 3D canvas is active (Brain or 3D Model)
  useEffect(() => {
    const off = subscribeHands((frame) => {
      let hands: HandData[] = frame.active ? frame.hands : [];
      if (idxRef.current < 0) {
        if (handInterceptRef.current) hands = handInterceptRef.current(hands);
        map.space?.setHands(hands);
        stageRef.current?.setHands([]);
      } else {
        map.space?.setHands([]);
        stageRef.current?.setHands(hands);
      }
    });
    return () => {
      off();
      map.space?.setHands([]);
      stageRef.current?.setHands([]);
    };
  }, [map]);

  // Clear hand vectors on the inactive canvas when switching between Brain and 3D models
  useEffect(() => {
    if (idx < 0) {
      stageRef.current?.setHands([]);
    } else {
      map.space?.setHands([]);
      setPulled(null);
    }
  }, [idx, map]);

  // Stop camera automatically when leaving the Lab so it never runs in the background
  useEffect(() => () => { stopHands(); }, []);

  // Listen for brain node pull gestures and resolve node name + 1-sentence explanation
  useEffect(() => {
    const off = map.onNodePull((nodeIdx, active) => {
      window.clearTimeout(releaseTimer.current);
      if (nodeIdx < 0) {
        setPulled(null);
        return;
      }
      if (!active) {
        setPulled((cur) => (cur ? { ...cur, active: false } : null));
        releaseTimer.current = window.setTimeout(() => setPulled(null), 3200);
        return;
      }
      const note = map.g.notes[nodeIdx];
      if (!note) return;
      const place = map.place(nodeIdx);
      const deg = map.degree[nodeIdx] || 0;
      const color = map.colour(nodeIdx);
      const tag = note.kind === "skill" ? "Skill" : place.section || place.category;
      const mindSent = mindSentenceFor(note.path);
      const cached = mindSent || summaryCache.get(note.path);
      const initialSentence = cached || fallbackOneSentence(note, place, deg);

      const sig = cipherSignature(note.path || note.title);
      setHint("");
      setPulled((prev) => {
        const fresh = !prev || prev.idx !== nodeIdx || !prev.active;
        if (fresh) playTick();
        const seq = fresh ? (prev?.pullSeq || 0) + 1 : prev.pullSeq;
        return { idx: nodeIdx, title: note.title, tag, color, sentence: initialSentence, sig, pullSeq: seq, active: true };
      });

      if (!cached) {
        const mySeq = ++pullSeq.current;
        api(at(machine, "/api/knowledge-note?path=" + encodeURIComponent(note.path)))
          .then((r) => {
            const parsed = r?.ok && typeof r.text === "string" ? extractOneSentence(r.text, note.title) : null;
            const finalSent = parsed || initialSentence;
            summaryCache.set(note.path, finalSent);
            if (pullSeq.current === mySeq) {
              setPulled((cur) => (cur && cur.idx === nodeIdx ? { ...cur, sentence: finalSent } : cur));
            }
          })
          .catch(() => {});
      }
    });
    return () => {
      off();
      window.clearTimeout(releaseTimer.current);
    };
  }, [map, machine]);

  // Brief whisper-hint when hand tracking activates or errors
  useEffect(() => {
    if (hStat.phase === "error" && hStat.error) {
      setHint(hStat.error);
      const t = window.setTimeout(() => setHint(""), 4800);
      return () => window.clearTimeout(t);
    }
    if (hStat.phase === "active") {
      const camPrefix = hStat.cameraLabel ? `${hStat.cameraLabel} · ` : "";
      setHint(idx < 0 ? `${camPrefix}Pinch a node to move & store anywhere · Pinch side to swivel · Pinch both to zoom` : `${camPrefix}Pinch parts to assemble · Spread both hands to explode`);
      const t = window.setTimeout(() => setHint(""), 4600);
      return () => window.clearTimeout(t);
    }
    if (hStat.phase === "off") setHint("");
  }, [hStat.phase, hStat.error, idx]);

  const step = (dir: -1 | 1) => {
    playTick();
    setMenuOpen(false);
    setIdx((cur) => {
      const pos = cur + 1;
      const next = (pos + dir + totalItems) % totalItems;
      return next - 1;
    });
  };

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (dockRef.current && !dockRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, [menuOpen]);

  return (
    <div class={"wk-root" + (activeModel ? " has-stage" : "")}>
      {activeModel && (
        <div class="wk-stage">
          <HoloStageHost modelId={activeModel.id} actionRef={actionRef} stageOutRef={stageRef} onLocked={setLockedIds} />
        </div>
      )}

      <BrainGallery
        map={map}
        active={!activeModel && !hideRight}
        machine={machine}
        pickGuardRef={pickGuardRef}
        handInterceptRef={handInterceptRef}
        onOpenNote={onOpenNote}
      />

      {!hideRight && (
        <div class="wk-cipher-stamp" aria-hidden="true">
          <div class="wk-cipher-hex">⟠ {cipherStream.hash}</div>
          <div class="wk-cipher-meta">{cipherStream.key} · CLASSIFIED</div>
        </div>
      )}

      {!hideRight && (
        <div ref={dockRef} class="wk-dock-wrap">
          {pulled && idx < 0 && <PulledNodeCard pulled={pulled} />}

          {!pulled && hint && (
            <div class={"wk-hint" + (hStat.phase === "error" ? " err" : "")} role="status">{hint}</div>
          )}

          {menuOpen && (
            <div class="wk-pop" role="menu">
              <button
                type="button"
                class={"wk-pop-item" + (idx === -1 ? " on" : "")}
                onClick={() => { playTick(); setIdx(-1); setMenuOpen(false); }}
              >
                <span>Neural Cortex</span>
                <small>⟠ SYN-00</small>
              </button>
              {HOLO_MODELS.map((m, i) => (
                <button
                  key={m.id}
                  type="button"
                  class={"wk-pop-item" + (idx === i ? " on" : "")}
                  onClick={() => { playTick(); setIdx(i); setMenuOpen(false); }}
                >
                  <span>{m.name}</span>
                  <small>⟠ {m.code}</small>
                </button>
              ))}
            </div>
          )}

          <div class="wk-dock" role="toolbar" aria-label="Hologram switcher">
            <button type="button" class="wk-ico" aria-label="Previous assembly" onClick={() => step(-1)}>‹</button>
            <button type="button" class="wk-pick" onClick={() => { playTick(); setMenuOpen((v) => !v); }}>
              <span class={dockTitle.decrypting ? "cipher-live" : ""}>{dockTitle.display}</span>
            </button>
            <button type="button" class="wk-ico" aria-label="Next assembly" onClick={() => step(1)}>›</button>

            {activeModel && (
              <>
                <span class="wk-div" aria-hidden="true" />
                <span class="wk-dots" title={`${lockedIds.length} of ${activeModel.parts.length} modules locked`}>
                  {activeModel.parts.map((p) => (
                    <i key={p.id} class={lockedIds.includes(p.id) ? "on" : ""} />
                  ))}
                </span>
                <button
                  type="button"
                  class="wk-act"
                  onClick={() => (allLocked ? actionRef.current.explode() : actionRef.current.assemble())}
                >
                  {allLocked ? "Explode" : "Assemble"}
                </button>
                {activeModel.id === "ironman-helmet" && allLocked && (
                  <button type="button" class="wk-act" onClick={() => actionRef.current.activate()}>Shroud</button>
                )}
              </>
            )}

            <span class="wk-div" aria-hidden="true" />
            <button
              type="button"
              class={"wk-ico wk-hand" + (hStat.on ? " on" : "") + (hStat.phase === "loading" ? " busy" : "") + (hStat.handCount > 0 ? " live" : "")}
              title={hStat.on ? "Disable Hand Tracking" : "Enable Hand Tracking (Pull brain nodes & grab 3D models)"}
              aria-label={hStat.on ? "Disable Hand Tracking" : "Enable Hand Tracking"}
              aria-pressed={hStat.on}
              onClick={() => { playTick(); void toggleHands(); }}
            >
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
                <path d="M5.5 8.5V3.6a.9.9 0 0 1 1.8 0V7.5M7.3 7.5V2.8a.9.9 0 0 1 1.8 0V7.5M9.1 7.5V3.9a.9.9 0 0 1 1.8 0v4.2M10.9 7.8V5.6a.9.9 0 0 1 1.8 0v4.2a4.4 4.4 0 0 1-4.4 4.4H7.6a4 4 0 0 1-3.3-1.8L2.6 9.6a1 1 0 0 1 1.5-1.3l1.4 1.2" />
              </svg>
            </button>

            <button
              type="button"
              class={"wk-ico wk-fs" + (lab ? " on" : "")}
              title={lab ? "Exit Fullscreen (Esc)" : "Fullscreen (⌘⇧F)"}
              aria-label={lab ? "Exit Fullscreen" : "Fullscreen"}
              onClick={() => toggleLabMode()}
            >
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round">
                {lab
                  ? <path d="M4 1.5v2.5H1.5M8 1.5v2.5h2.5M4 10.5V8H1.5M8 10.5V8h2.5" />
                  : <path d="M1.5 4V1.5H4M8 1.5h2.5V4M1.5 8v2.5H4M8 10.5h2.5V8" />}
              </svg>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
