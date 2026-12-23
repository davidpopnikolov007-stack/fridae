/* In-Fursdae 3D Brain Single-Photo Memory Projector & Any-Password Vault:
   - Zero previews or lock badges prior to picking up a node — the brain stays cleanly labelled
     by subcategories (Family, Friends, Food, Selfies, Memories, Places, School, etc.).
   - Picking up (hand pinch-pull) or clicking a node reveals 1 single photo directly on that node
     (mixing the user's local camera roll with candid phone-shot online images), OR opens an
     in-Fursdae password prompt where ANY typed text + Enter immediately reveals 1 photo.
   - NEVER opens a gallery overlay and NEVER launches an external app.
   - Hand tracking pinch on top of a photo's top-right X button closes that photo preview cleanly. */
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { api } from "../api";
import { at } from "../remote/route";
import type { KnowledgeMap } from "../overview/kmap";
import type { HandData } from "./handTracker";
import { CANDID_ONLINE_PHOTOS, MIND_CATEGORIES, isMindEncryptedNode, mindCategoryOf } from "./brainMind";
import { cipherSignature } from "./cipher";
import { playBoot, playComplete, playScan, playTick } from "./sfx";

export type GalleryItem = {
  id: string | number;
  url: string;
  name: string;
  category?: string;
};

type Props = {
  map: KnowledgeMap;
  active: boolean;
  machine?: string;
  pickGuardRef?: { current: ((i: number) => boolean) | null };
  handInterceptRef?: { current: ((hands: HandData[]) => HandData[]) | null };
  onOpenNote?: (i: number) => void;
};

function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

/* Interleave local camera roll items and candid online photos 50/50 so both show up naturally. */
function interleaveMixed(localList: GalleryItem[], onlineList: GalleryItem[]): GalleryItem[] {
  const loc = shuffle(localList);
  const web = shuffle(onlineList);
  const out: GalleryItem[] = [];
  const n = Math.max(loc.length, web.length);
  for (let i = 0; i < n; i++) {
    if (i < loc.length) out.push(loc[i]);
    if (i < web.length) out.push(web[i]);
  }
  return out;
}

export function BrainGallery({ map, active, machine = "", pickGuardRef, handInterceptRef, onOpenNote }: Props) {
  const [localPhotos, setLocalPhotos] = useState<GalleryItem[]>([]);

  // Active holographic single-photo projections pinned onto 3D brain nodes (nodeIdx -> GalleryItem)
  const [projected, setProjected] = useState<Record<number, GalleryItem>>({});
  // Password modal state for locked vault nodes (unlocks straight into 1 photo — never a gallery!)
  const [pwNode, setPwNode] = useState<number>(-1);
  const [pwVal, setPwVal] = useState("");
  const [pwGranted, setPwGranted] = useState(false);

  const pwInputRef = useRef<HTMLInputElement>(null);
  const pinEls = useRef(new Map<string, HTMLElement>());
  const closeBtnEls = useRef(new Map<number, HTMLButtonElement>());
  const consumedPinchIds = useRef(new Set<number>());
  const pickCursor = useRef(new Map<string, number>());

  // Fetch local photo gallery from Fursdae's local-only /api/local-gallery endpoint
  useEffect(() => {
    let live = true;
    api(at(machine, "/api/local-gallery"))
      .then((r) => {
        if (!live) return;
        const list: GalleryItem[] = Array.isArray(r?.items)
          ? r.items.filter((x: any) => x && typeof x.url === "string")
          : [];
        setLocalPhotos(list);
      })
      .catch(() => {});
    return () => { live = false; };
  }, [machine]);

  // Build mixed pools (local camera roll + candid phone-shot online images) per subcategory & overall
  const { allMixed, byCategory } = useMemo(() => {
    const localByCat = new Map<string, GalleryItem[]>();
    const webByCat = new Map<string, GalleryItem[]>();
    for (const c of MIND_CATEGORIES) {
      localByCat.set(c, []);
      webByCat.set(c, []);
    }
    for (const item of localPhotos) {
      const cat = item.category && localByCat.has(item.category) ? item.category : "Memories";
      localByCat.get(cat)!.push(item);
    }
    for (const item of CANDID_ONLINE_PHOTOS) {
      webByCat.get(item.category)!.push(item);
    }

    const mixedByCat = new Map<string, GalleryItem[]>();
    for (const c of MIND_CATEGORIES) {
      mixedByCat.set(c, interleaveMixed(localByCat.get(c) || [], webByCat.get(c) || []));
    }
    const all = interleaveMixed(localPhotos, CANDID_ONLINE_PHOTOS);
    return { allMixed: all, byCategory: mixedByCat };
  }, [localPhotos]);

  // Classify which nodes show 1 photo on pickup vs which ask for a password first
  const assignment = useMemo(() => {
    const notes = map.g.notes;
    const mindPhotoNodes: number[] = [];
    const mindLockNodes: number[] = [];
    const otherNodes: number[] = [];

    notes.forEach((note, i) => {
      if (note.path.startsWith("mind://")) {
        if (isMindEncryptedNode(note)) mindLockNodes.push(i);
        else mindPhotoNodes.push(i);
      } else {
        otherNodes.push(i);
      }
    });

    const shuffledOther = shuffle(otherNodes);
    const otherPhotoCount = Math.min(12, Math.round(otherNodes.length * 0.25));
    const otherLockCount = Math.min(10, Math.round(otherNodes.length * 0.20));
    const otherPhotos = shuffledOther.slice(0, otherPhotoCount);
    const otherLocks = shuffledOther.slice(otherPhotoCount, otherPhotoCount + otherLockCount);

    const photoSet = new Set<number>([...mindPhotoNodes, ...otherPhotos]);
    const lockSet = new Set<number>([...mindLockNodes, ...otherLocks]);
    return { photoSet, lockSet };
  }, [map]);

  // Pick 1 photo for a node: matching subcategory for personal memory lobes, or random unrelated for workspace nodes
  const pickOnePhotoFor = (nodeIdx: number): GalleryItem | null => {
    const note = map.g.notes[nodeIdx];
    const mCat = note ? mindCategoryOf(note.path) : null;
    const pool = mCat && (byCategory.get(mCat)?.length || 0) > 0
      ? byCategory.get(mCat)!
      : allMixed;
    if (!pool.length) return null;
    const key = mCat || "__all__";
    const k = pickCursor.current.get(key) || 0;
    pickCursor.current.set(key, k + 1);
    return pool[k % pool.length];
  };

  const closePhoto = (nodeIdx: number) => {
    playTick();
    setProjected((cur) => {
      if (!(nodeIdx in cur)) return cur;
      const nxt = { ...cur };
      delete nxt[nodeIdx];
      return nxt;
    });
  };

  const openPasswordFor = (nodeIdx: number) => {
    playScan();
    setPwVal("");
    setPwGranted(false);
    setPwNode(nodeIdx);
    requestAnimationFrame(() => pwInputRef.current?.focus());
  };

  const revealSinglePhoto = (nodeIdx: number) => {
    const pic = pickOnePhotoFor(nodeIdx);
    if (!pic) return;
    playComplete();
    setProjected((cur) => ({ ...cur, [nodeIdx]: pic }));
  };

  // Hand-tracking pinch on top of any open photo's top-right X button closes that photo preview!
  useEffect(() => {
    if (!handInterceptRef) return;
    if (!active) {
      handInterceptRef.current = null;
      consumedPinchIds.current.clear();
      return;
    }

    const HIT_RADIUS_PX = 40;
    handInterceptRef.current = (hands: HandData[]) => {
      if (!hands.length) {
        for (const [, btn] of closeBtnEls.current) btn.classList.remove("pinch-hover");
        return hands;
      }

      // Always release consumed pinch IDs only once the user unpinches, and keep suppressing
      // their pinch even after the last photo closes so closing X never swivels the brain!
      const sp = map.space;
      const hostRect = sp ? sp.host.getBoundingClientRect() : null;
      const hoveredNodes = new Set<number>();
      let modified = false;
      const out = hands.map((h) => {
        if (!h.pinching) consumedPinchIds.current.delete(h.id);

        if (consumedPinchIds.current.has(h.id)) {
          modified = true;
          return { ...h, pinching: false };
        }

        if (!hostRect || closeBtnEls.current.size === 0) return h;

        const vx = hostRect.left + h.pinchPoint[0] * hostRect.width;
        const vy = hostRect.top + h.pinchPoint[1] * hostRect.height;

        let nearestNode = -1;
        let nearestDist = HIT_RADIUS_PX;
        for (const [nodeIdx, btn] of closeBtnEls.current) {
          const r = btn.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) continue;
          const cx = r.left + r.width * 0.5;
          const cy = r.top + r.height * 0.5;
          const d = Math.hypot(vx - cx, vy - cy);
          if (d <= nearestDist) {
            nearestDist = d;
            nearestNode = nodeIdx;
          }
        }

        if (nearestNode >= 0) hoveredNodes.add(nearestNode);

        // Fresh pinch directly on top of the photo's X button -> close preview & consume pinch!
        if (h.pinching && nearestNode >= 0) {
          consumedPinchIds.current.add(h.id);
          closePhoto(nearestNode);
          modified = true;
          return { ...h, pinching: false };
        }
        return h;
      });

      for (const [nodeIdx, btn] of closeBtnEls.current) {
        btn.classList.toggle("pinch-hover", hoveredNodes.has(nodeIdx));
      }
      return modified ? out : hands;
    };

    return () => {
      if (handInterceptRef) handInterceptRef.current = null;
      consumedPinchIds.current.clear();
    };
  }, [active, map, handInterceptRef]);

  // Intercept mouse clicks on locked vault nodes & photo nodes inside the Brain
  useEffect(() => {
    if (!pickGuardRef) return;
    if (!active) { pickGuardRef.current = null; return; }
    pickGuardRef.current = (nodeIdx: number) => {
      if (assignment.lockSet.has(nodeIdx)) {
        openPasswordFor(nodeIdx);
        return true;
      }
      if (assignment.photoSet.has(nodeIdx) || map.g.notes[nodeIdx]?.path.startsWith("mind://")) {
        revealSinglePhoto(nodeIdx);
        return true;
      }
      return false;
    };
    return () => { if (pickGuardRef) pickGuardRef.current = null; };
  }, [active, assignment, allMixed, byCategory, pickGuardRef, map]);

  // Respond when the user picks up (pinches & pulls) a node with hand tracking
  const lastTriggeredPull = useRef(-1);
  useEffect(() => {
    if (!active) return;
    const off = map.onNodePull((nodeIdx, pulling) => {
      if (nodeIdx < 0) {
        setProjected({});
        setPwNode(-1);
        lastTriggeredPull.current = -1;
        return;
      }
      if (!pulling) {
        lastTriggeredPull.current = -1;
        return;
      }
      if (lastTriggeredPull.current === nodeIdx) return;
      lastTriggeredPull.current = nodeIdx;

      if (assignment.lockSet.has(nodeIdx)) {
        openPasswordFor(nodeIdx);
      } else if (assignment.photoSet.has(nodeIdx) || map.g.notes[nodeIdx]?.path.startsWith("mind://")) {
        revealSinglePhoto(nodeIdx);
      }
    });
    return off;
  }, [active, map, assignment, allMixed, byCategory]);

  // Esc closes password prompt cleanly
  useEffect(() => {
    if (pwNode < 0) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        setPwNode(-1);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [pwNode]);

  // Submit password: ANY typed text + Enter is ALWAYS accepted and reveals 1 single photo directly (never a gallery!)
  const submitPassword = (ev: Event) => {
    ev.preventDefault();
    if (pwNode < 0 || pwGranted) return;
    const targetNode = pwNode;
    setPwGranted(true);
    playBoot();
    window.setTimeout(() => {
      setPwNode(-1);
      setPwGranted(false);
      setPwVal("");
      revealSinglePhoto(targetNode);
    }, 220);
  };

  // Track projected 3D node positions smoothly at 60 FPS so open single-photo frames stay glued to their brain node
  const projectedKeys = useMemo(() => Object.keys(projected).map(Number), [projected]);
  useEffect(() => {
    if (!active || projectedKeys.length === 0) return;
    let raf = 0;
    let alive = true;
    const syncPins = () => {
      if (!alive) return;
      const sp = map.space;
      if (sp) {
        const W = sp.host.clientWidth;
        const H = sp.host.clientHeight;
        for (const [, el] of pinEls.current) {
          const idx = Number(el.dataset.node);
          const a = Number.isFinite(idx) ? sp.at(idx) : null;
          if (!a || a.x < -140 || a.x > W + 140 || a.y < -140 || a.y > H + 140) {
            el.style.opacity = "0";
            el.style.pointerEvents = "none";
          } else {
            el.style.transform = `translate3d(${Math.round(a.x)}px, ${Math.round(a.y)}px, 0)`;
            el.style.opacity = "1";
            el.style.pointerEvents = "auto";
          }
        }
      }
      raf = requestAnimationFrame(syncPins);
    };
    raf = requestAnimationFrame(syncPins);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, [active, map, projectedKeys]);

  const bindPin = (key: string) => (el: HTMLElement | null) => {
    if (el) pinEls.current.set(key, el);
    else pinEls.current.delete(key);
  };

  const bindCloseBtn = (nodeIdx: number) => (el: HTMLButtonElement | null) => {
    if (el) closeBtnEls.current.set(nodeIdx, el);
    else closeBtnEls.current.delete(nodeIdx);
  };

  if (!active) return null;

  const activePwNote = pwNode >= 0 ? map.g.notes[pwNode] : null;

  return (
    <div class="bgal-layer">
      {/* 1. Single 3D-tracked holographic photo previews revealed ONLY after picking up / unlocking a node */}
      {projectedKeys.map((nodeIdx) => {
        const pic = projected[nodeIdx];
        const note = map.g.notes[nodeIdx];
        if (!pic || !note) return null;
        const isMind = note.path.startsWith("mind://");
        const badge = pic.category || mindCategoryOf(note.path) || "MEMORY";
        return (
          <div
            key={"proj-" + nodeIdx}
            ref={bindPin("proj-" + nodeIdx)}
            data-node={nodeIdx}
            class="bgal-proj"
            onClick={(ev) => ev.stopPropagation()}
          >
            <div class="bgal-proj-head">
              <span class="bgal-proj-sig">⟠ {badge.toUpperCase()}</span>
              <div class="bgal-proj-acts">
                {onOpenNote && !isMind && (
                  <button
                    type="button"
                    title="Open underlying note"
                    onClick={() => { playTick(); onOpenNote(nodeIdx); }}
                  >
                    Note
                  </button>
                )}
                <button
                  ref={bindCloseBtn(nodeIdx)}
                  type="button"
                  class="bgal-proj-x"
                  aria-label="Close photo preview"
                  title="Click or pinch × to close"
                  onClick={() => closePhoto(nodeIdx)}
                >
                  ×
                </button>
              </div>
            </div>
            <div class="bgal-proj-frame">
              <img src={pic.url} alt="" />
              <div class="bgal-proj-scan" aria-hidden="true" />
            </div>
          </div>
        );
      })}

      {/* 2. In-Fursdae Classified Password Prompt (ANY text + Enter unlocks straight into 1 photo — never a gallery!) */}
      {pwNode >= 0 && activePwNote && (
        <div class="bgal-backdrop" onClick={() => setPwNode(-1)}>
          <form
            class={"bgal-pw" + (pwGranted ? " granted" : "")}
            onClick={(ev) => ev.stopPropagation()}
            onSubmit={submitPassword}
          >
            <div class="bgal-pw-top">
              <span>{cipherSignature(activePwNote.path || activePwNote.title)}</span>
              <span class={"bgal-pw-badge" + (pwGranted ? " ok" : "")}>
                {pwGranted ? "ACCESS GRANTED" : "AUTH REQUIRED"}
              </span>
            </div>
            <h3 class="bgal-pw-title">Encrypted Vault Node</h3>
            <p class="bgal-pw-sub">Enter passkey to decrypt memory frame for <b>{activePwNote.title}</b>.</p>
            <div class="bgal-pw-row">
              <input
                ref={pwInputRef}
                type="password"
                class="bgal-pw-in"
                value={pwVal}
                placeholder="Enter passkey…"
                autocomplete="off"
                spellcheck={false}
                disabled={pwGranted}
                onInput={(ev) => setPwVal((ev.target as HTMLInputElement).value)}
              />
              <button type="submit" class="bgal-pw-go" disabled={pwGranted}>
                {pwGranted ? "Unlocking…" : "Unlock ↵"}
              </button>
            </div>
            <div class="bgal-pw-foot">
              <span>Press <kbd>↵</kbd> to authenticate · <kbd>esc</kbd> to cancel</span>
              {onOpenNote && !activePwNote.path.startsWith("mind://") && (
                <button
                  type="button"
                  class="bgal-link"
                  onClick={() => { const target = pwNode; setPwNode(-1); onOpenNote(target); }}
                >
                  Read note
                </button>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
