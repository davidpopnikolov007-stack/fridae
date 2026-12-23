/* In-Fursdae 3D Brain Memory Projector & Any-Password Vault:
   - Zero previews or lock badges prior to picking up a node — the brain stays cleanly labelled
     by subcategories (Family, Friends, Food, Selfies, Memories, Places, School, etc.).
   - Most personal nodes are TEXT-ONLY memories ("Trip to Vienna with family", "Alex's house",
     "Grandma's cake", "Recipes", etc.) that open a sleek 3D-tracked holographic text card.
   - ONLY A FEW nodes pull up 1 photo (blending the user's local camera roll + candid phone-shot
     online images), and a few encrypted nodes prompt for any-text passkey -> 1 photo.
   - NEVER opens a gallery overlay and NEVER launches an external app.
   - Hand tracking pinch on top of any open card's top-right X button closes it cleanly. */
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { api } from "../api";
import { at } from "../remote/route";
import type { KnowledgeMap } from "../overview/kmap";
import type { HandData } from "./handTracker";
import {
  CANDID_ONLINE_PHOTOS,
  MIND_CATEGORIES,
  isMindEncryptedNode,
  isMindPhotoNode,
  isMindTextNode,
  mindCategoryOf,
  mindSpecFor,
} from "./brainMind";
import { cipherSignature } from "./cipher";
import { playBoot, playComplete, playScan, playTick } from "./sfx";

export type GalleryItem = {
  id: string | number;
  url: string;
  name: string;
  category?: string;
};

type ProjectedCard =
  | { kind: "photo"; pic: GalleryItem }
  | { kind: "text"; title: string; category: string; memo: string };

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

  // Active 3D-tracked holographic cards pinned onto picked-up brain nodes (single photo OR text memory)
  const [projected, setProjected] = useState<Record<number, ProjectedCard>>({});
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

  // Only a FEW nodes pull up photos or passwords; most personal mind nodes pull up text memories!
  const assignment = useMemo(() => {
    const notes = map.g.notes;
    const photoSet = new Set<number>();
    const lockSet = new Set<number>();
    const textSet = new Set<number>();
    const otherNodes: number[] = [];

    notes.forEach((note, i) => {
      if (note.path.startsWith("mind://")) {
        if (isMindEncryptedNode(note)) lockSet.add(i);
        else if (isMindPhotoNode(note)) photoSet.add(i);
        else if (isMindTextNode(note)) textSet.add(i);
      } else {
        otherNodes.push(i);
      }
    });

    // Only a couple of random workspace nodes get a surprise photo or password lock
    const shuffledOther = shuffle(otherNodes);
    const extraPhotos = Math.min(2, shuffledOther.length);
    const extraLocks = Math.min(2, Math.max(0, shuffledOther.length - extraPhotos));
    for (let k = 0; k < extraPhotos; k++) photoSet.add(shuffledOther[k]);
    for (let k = extraPhotos; k < extraPhotos + extraLocks; k++) lockSet.add(shuffledOther[k]);

    return { photoSet, lockSet, textSet };
  }, [map]);

  // Pick 1 photo for a photo/unlocked node: matching subcategory for mind lobes, random for workspace nodes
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

  const closeCard = (nodeIdx: number) => {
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
    setProjected((cur) => ({ ...cur, [nodeIdx]: { kind: "photo", pic } }));
  };

  const revealTextMemory = (nodeIdx: number) => {
    const note = map.g.notes[nodeIdx];
    if (!note) return;
    const spec = mindSpecFor(note.path);
    const cat = mindCategoryOf(note.path) || note.category || "Memory";
    const memo = spec?.memo || spec?.sentence || note.title;
    playTick();
    setProjected((cur) => ({
      ...cur,
      [nodeIdx]: { kind: "text", title: note.title, category: cat, memo },
    }));
  };

  // Hand-tracking pinch on top of any open card's top-right X button closes it cleanly!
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
      // their pinch even after the last card closes so closing X never swivels the brain!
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

        // Fresh pinch directly on top of the card's X button -> close preview & consume pinch!
        if (h.pinching && nearestNode >= 0) {
          consumedPinchIds.current.add(h.id);
          closeCard(nearestNode);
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

  // Intercept mouse clicks on mind nodes & special photo/locked nodes inside the Brain
  useEffect(() => {
    if (!pickGuardRef) return;
    if (!active) { pickGuardRef.current = null; return; }
    pickGuardRef.current = (nodeIdx: number) => {
      if (assignment.lockSet.has(nodeIdx)) {
        openPasswordFor(nodeIdx);
        return true;
      }
      if (assignment.photoSet.has(nodeIdx)) {
        revealSinglePhoto(nodeIdx);
        return true;
      }
      if (assignment.textSet.has(nodeIdx)) {
        revealTextMemory(nodeIdx);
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
      } else if (assignment.photoSet.has(nodeIdx)) {
        revealSinglePhoto(nodeIdx);
      } else if (assignment.textSet.has(nodeIdx)) {
        revealTextMemory(nodeIdx);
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

  // Track projected 3D node positions smoothly at 60 FPS so open cards stay glued to their brain node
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
      {/* 1. 3D-tracked holographic cards (single photo OR personal text memory) revealed ONLY after picking up a node */}
      {projectedKeys.map((nodeIdx) => {
        const card = projected[nodeIdx];
        const note = map.g.notes[nodeIdx];
        if (!card || !note) return null;
        const isMind = note.path.startsWith("mind://");

        if (card.kind === "text") {
          return (
            <div
              key={"proj-" + nodeIdx}
              ref={bindPin("proj-" + nodeIdx)}
              data-node={nodeIdx}
              class="bgal-proj bgal-proj-text"
              onClick={(ev) => ev.stopPropagation()}
            >
              <div class="bgal-proj-head">
                <span class="bgal-proj-sig">⟠ {card.category.toUpperCase()}</span>
                <div class="bgal-proj-acts">
                  <button
                    ref={bindCloseBtn(nodeIdx)}
                    type="button"
                    class="bgal-proj-x"
                    aria-label="Close memory note"
                    title="Click or pinch × to close"
                    onClick={() => closeCard(nodeIdx)}
                  >
                    ×
                  </button>
                </div>
              </div>
              <div class="bgal-memo-body">
                <strong class="bgal-memo-title">{card.title}</strong>
                <p class="bgal-memo-copy">{card.memo}</p>
              </div>
            </div>
          );
        }

        const badge = card.pic.category || mindCategoryOf(note.path) || "MEMORY";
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
                  onClick={() => closeCard(nodeIdx)}
                >
                  ×
                </button>
              </div>
            </div>
            <div class="bgal-proj-frame">
              <img src={card.pic.url} alt="" />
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
