/* Minimalist frameless Holographic Workshop:
   - Zero boxy HUD cards, zero webcam overhead
   - One slim floating glass capsule at bottom-center to switch between the 3D Neural Brain and
     10 sculpted 3D assemblies with 5-dot lock progress, Assemble/Explode, and Fullscreen controls. */
import { useEffect, useRef, useState } from "preact/hooks";
import { load3d } from "../overview/load3d";
import type { KnowledgeMap } from "../overview/kmap";
import type { HoloStage3D } from "../graph3d/index";
import { HOLO_MODELS } from "./holoModels";
import { labMode, toggleLabMode } from "./StarkHud";
import { playBoot, playComplete, playScan, playTick } from "./sfx";

function HoloStageHost({
  modelId,
  actionRef,
  onLocked,
}: {
  modelId: string;
  actionRef: { current: { explode(): void; assemble(): void; activate(): void } };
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

export function HoloWorkshop({ map: _map, hideRight }: { map: KnowledgeMap; hideRight: boolean }) {
  // Index -1 = 3D Neural Brain; 0..9 = the 10 Blender-sculpted 3D assemblies
  const [idx, setIdx] = useState(-1);
  const [menuOpen, setMenuOpen] = useState(false);
  const [lockedIds, setLockedIds] = useState<string[]>([]);
  const lab = labMode.use();
  const actionRef = useRef({ explode: () => {}, assemble: () => {}, activate: () => {} });
  const dockRef = useRef<HTMLDivElement>(null);

  const activeModel = idx >= 0 ? HOLO_MODELS[idx] : null;
  const totalItems = HOLO_MODELS.length + 1;
  const allLocked = !!activeModel && lockedIds.length === activeModel.parts.length;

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
          <HoloStageHost modelId={activeModel.id} actionRef={actionRef} onLocked={setLockedIds} />
        </div>
      )}

      {!hideRight && (
        <div ref={dockRef} class="wk-dock-wrap">
          {menuOpen && (
            <div class="wk-pop" role="menu">
              <button
                type="button"
                class={"wk-pop-item" + (idx === -1 ? " on" : "")}
                onClick={() => { playTick(); setIdx(-1); setMenuOpen(false); }}
              >
                <span>Neural Cortex</span>
                <small>SYNAPSE</small>
              </button>
              {HOLO_MODELS.map((m, i) => (
                <button
                  key={m.id}
                  type="button"
                  class={"wk-pop-item" + (idx === i ? " on" : "")}
                  onClick={() => { playTick(); setIdx(i); setMenuOpen(false); }}
                >
                  <span>{m.name}</span>
                  <small>{m.code}</small>
                </button>
              ))}
            </div>
          )}

          <div class="wk-dock" role="toolbar" aria-label="Hologram switcher">
            <button type="button" class="wk-ico" aria-label="Previous assembly" onClick={() => step(-1)}>‹</button>
            <button type="button" class="wk-pick" onClick={() => { playTick(); setMenuOpen((v) => !v); }}>
              <span>{activeModel ? activeModel.name : "Neural Cortex"}</span>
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
