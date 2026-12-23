/* In-Fursdae 3D Brain Photo Gallery Previews & Any-Password Encrypted Vault:
   - Random brain nodes (completely unrelated to the node's note) display live 3D-tracked holographic
     previews of random photos from the user's local gallery (/api/local-gallery).
   - Other random nodes are encrypted vault nodes: interacting prompts for a password inside Fursdae
     where ANY typed text + Enter unlocks and opens the in-app gallery to project ANY photo directly
     into the 3D brain model. Zero external apps are ever opened. */
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { api } from "../api";
import { at } from "../remote/route";
import type { KnowledgeMap } from "../overview/kmap";
import { cipherSignature } from "./cipher";
import { playBoot, playComplete, playScan, playTick } from "./sfx";

export type GalleryItem = {
  id: string | number;
  url: string;
  name: string;
};

type Props = {
  map: KnowledgeMap;
  active: boolean; // true only while viewing the 3D Neural Brain (idx === -1 && !hideRight)
  machine?: string;
  pickGuardRef?: { current: ((i: number) => boolean) | null };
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

export function BrainGallery({ map, active, machine = "", pickGuardRef, onOpenNote }: Props) {
  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [galleryLoaded, setGalleryLoaded] = useState(false);
  const [galleryPage, setGalleryPage] = useState(60);

  // Active holographic photo projections pinned onto 3D brain nodes (nodeIdx -> GalleryItem)
  const [projected, setProjected] = useState<Record<number, GalleryItem>>({});
  // Password modal state for locked vault nodes
  const [pwNode, setPwNode] = useState<number>(-1);
  const [pwVal, setPwVal] = useState("");
  const [pwGranted, setPwGranted] = useState(false);
  // In-Fursdae Gallery picker overlay state (target nodeIdx to project chosen photo onto)
  const [pickerNode, setPickerNode] = useState<number>(-1);
  const [displayOrder, setDisplayOrder] = useState<GalleryItem[]>([]);

  const pwInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pinEls = useRef(new Map<string, HTMLElement>());
  const objUrls = useRef<string[]>([]);

  // Fetch the user's local photo gallery from Fursdae's local-only /api/local-gallery endpoint
  useEffect(() => {
    let live = true;
    api(at(machine, "/api/local-gallery"))
      .then((r) => {
        if (!live) return;
        const list: GalleryItem[] = Array.isArray(r?.items)
          ? r.items.filter((x: any) => x && typeof x.url === "string")
          : [];
        setGallery(list);
        setDisplayOrder(list);
        setGalleryLoaded(true);
      })
      .catch(() => {
        if (live) setGalleryLoaded(true);
      });
    return () => { live = false; };
  }, [machine]);

  // Clean up any local object URLs added manually via the in-app file picker
  useEffect(() => () => {
    for (const u of objUrls.current) { try { URL.revokeObjectURL(u); } catch {} }
    objUrls.current = [];
  }, []);

  // Randomly assign disjoint subsets of brain nodes (completely unrelated to the node's content!)
  // Spread ambient floating pins across distinct brain lobes so they never clump on top of each other
  const assignment = useMemo(() => {
    const n = map.g.notes.length;
    const indices = shuffle(Array.from({ length: n }, (_, i) => i));
    const photoCount = Math.min(24, Math.max(Math.min(4, Math.floor(n / 2)), Math.round(n * 0.30)));
    const lockCount = Math.min(24, Math.max(Math.min(4, Math.floor(n - photoCount)), Math.round(n * 0.30)));
    const photoNodes = indices.slice(0, photoCount);
    const lockNodes = indices.slice(photoCount, photoCount + lockCount);
    const lockSet = new Set<number>(lockNodes);

    const spreadAcrossLobes = (pool: number[], maxCount: number): number[] => {
      const picked: number[] = [];
      const byCat = new Map<number, number[]>();
      for (const idx of pool) {
        const c = map.catOf[idx] ?? 0;
        const arr = byCat.get(c);
        if (arr) arr.push(idx); else byCat.set(c, [idx]);
      }
      const buckets = shuffle(Array.from(byCat.values()));
      let round = 0;
      while (picked.length < maxCount && buckets.length > 0) {
        let added = false;
        for (const b of buckets) {
          if (round < b.length && picked.length < maxCount) {
            picked.push(b[round]);
            added = true;
          }
        }
        if (!added) break;
        round++;
      }
      return picked;
    };

    const ambientPhotos = spreadAcrossLobes(photoNodes, Math.min(4, photoNodes.length));
    const ambientLocks = spreadAcrossLobes(lockNodes, Math.min(4, lockNodes.length));
    return { photoNodes, lockNodes, lockSet, ambientPhotos, ambientLocks };
  }, [map]);

  // Bind each photo node to a completely random photo from the user's gallery
  const randomPhotoByNode = useMemo(() => {
    const m = new Map<number, GalleryItem>();
    if (!gallery.length) return m;
    const pool = shuffle(gallery);
    assignment.photoNodes.forEach((nodeIdx, k) => {
      m.set(nodeIdx, pool[k % pool.length]);
    });
    return m;
  }, [assignment, gallery]);

  const openPasswordFor = (nodeIdx: number) => {
    playScan();
    setPickerNode(-1);
    setPwVal("");
    setPwGranted(false);
    setPwNode(nodeIdx);
    requestAnimationFrame(() => pwInputRef.current?.focus());
  };

  const openPhotoFor = (nodeIdx: number, item?: GalleryItem) => {
    const pic = item || randomPhotoByNode.get(nodeIdx) || (gallery.length ? gallery[Math.floor(Math.random() * gallery.length)] : null);
    if (!pic) {
      // If local gallery has 0 photos yet, open the in-app gallery overlay so user can load photos
      setPickerNode(nodeIdx);
      return;
    }
    playComplete();
    setProjected((cur) => ({ ...cur, [nodeIdx]: pic }));
  };

  // Intercept mouse clicks on locked vault nodes & photo nodes inside the Brain
  useEffect(() => {
    if (!pickGuardRef) return;
    if (!active) { pickGuardRef.current = null; return; }
    pickGuardRef.current = (nodeIdx: number) => {
      if (assignment.lockSet.has(nodeIdx)) {
        openPasswordFor(nodeIdx);
        return true;
      }
      const pic = randomPhotoByNode.get(nodeIdx);
      if (pic) {
        openPhotoFor(nodeIdx, pic);
        return true;
      }
      return false;
    };
    return () => { if (pickGuardRef) pickGuardRef.current = null; };
  }, [active, assignment, randomPhotoByNode, gallery, pickGuardRef]);

  // Also respond when the user pinches & pulls a photo node or password-locked node with hand tracking
  const lastTriggeredPull = useRef(-1);
  useEffect(() => {
    if (!active) return;
    const off = map.onNodePull((nodeIdx, pulling) => {
      if (nodeIdx < 0) {
        // Tab switched away -> reset purely visual overlays
        setProjected({});
        setPwNode(-1);
        setPickerNode(-1);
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
      } else if (randomPhotoByNode.has(nodeIdx)) {
        openPhotoFor(nodeIdx, randomPhotoByNode.get(nodeIdx));
      }
    });
    return off;
  }, [active, map, assignment, randomPhotoByNode, gallery]);

  // Esc closes password prompt or gallery overlay cleanly
  useEffect(() => {
    if (pwNode < 0 && pickerNode < 0) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        setPwNode(-1);
        setPickerNode(-1);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [pwNode, pickerNode]);

  // Submit password: ANY input + Enter is ALWAYS accepted and opens the in-Fursdae gallery!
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
      setGalleryPage(60);
      setDisplayOrder(gallery.length ? shuffle(gallery) : []);
      setPickerNode(targetNode);
    }, 240);
  };

  // Optional in-app file loader (never opens an external app; reads selected images right into memory)
  const onAddLocalFiles = (ev: Event) => {
    const input = ev.target as HTMLInputElement;
    const files = Array.from(input.files || []).filter((f) => f.type.startsWith("image/"));
    if (!files.length) return;
    const added: GalleryItem[] = files.map((f, idx) => {
      const url = URL.createObjectURL(f);
      objUrls.current.push(url);
      return { id: `local-${Date.now()}-${idx}`, url, name: f.name.replace(/\.[^.]+$/, "") };
    });
    setGallery((cur) => [...added, ...cur]);
    setDisplayOrder((cur) => [...added, ...cur]);
    input.value = "";
  };

  // Track projected 3D node positions smoothly at 60 FPS so floating photos & lock pins stay glued to brain nodes!
  const projectedKeys = useMemo(() => Object.keys(projected).map(Number), [projected]);
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    let alive = true;
    const syncPins = () => {
      if (!alive) return;
      const sp = map.space;
      if (sp) {
        const W = sp.host.clientWidth;
        const H = sp.host.clientHeight;
        for (const [key, el] of pinEls.current) {
          const idx = Number(el.dataset.node);
          const a = Number.isFinite(idx) ? sp.at(idx) : null;
          if (!a || a.x < -120 || a.x > W + 120 || a.y < -120 || a.y > H + 120) {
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
  }, [active, map, projectedKeys, assignment, gallery]);

  const bindPin = (key: string) => (el: HTMLElement | null) => {
    if (el) pinEls.current.set(key, el);
    else pinEls.current.delete(key);
  };

  if (!active) return null;

  const activePwNote = pwNode >= 0 ? map.g.notes[pwNode] : null;
  const activePickerNote = pickerNode >= 0 ? map.g.notes[pickerNode] : null;
  const visibleGallery = displayOrder.slice(0, galleryPage);

  return (
    <div class="bgal-layer">
      {/* 1. Ambient random gallery mini-previews anchored directly to random brain nodes */}
      {assignment.ambientPhotos.map((nodeIdx) => {
        if (projected[nodeIdx]) return null;
        const pic = randomPhotoByNode.get(nodeIdx);
        if (!pic) return null;
        return (
          <button
            key={"ap-" + nodeIdx}
            ref={bindPin("ap-" + nodeIdx)}
            data-node={nodeIdx}
            type="button"
            class="bgal-pin-photo"
            title="Preview memory frame"
            onClick={(ev) => { ev.stopPropagation(); openPhotoFor(nodeIdx, pic); }}
          >
            <img src={pic.url} alt="" loading="lazy" decoding="async" />
            <span class="bgal-pin-scan" aria-hidden="true" />
          </button>
        );
      })}

      {/* 2. Ambient encrypted password-lock markers on random vault nodes */}
      {assignment.ambientLocks.map((nodeIdx) => {
        if (projected[nodeIdx]) return null;
        return (
          <button
            key={"al-" + nodeIdx}
            ref={bindPin("al-" + nodeIdx)}
            data-node={nodeIdx}
            type="button"
            class="bgal-pin-lock"
            title="Encrypted node — enter passkey to unlock gallery"
            onClick={(ev) => { ev.stopPropagation(); openPasswordFor(nodeIdx); }}
          >
            <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="3.2" y="7.2" width="9.6" height="6.8" rx="1.8" />
              <path d="M5.4 7.2V5.2a2.6 2.6 0 0 1 5.2 0v2" />
            </svg>
            <span>ENC</span>
          </button>
        );
      })}

      {/* 3. Expanded 3D-tracked holographic photo previews projected directly into the brain */}
      {projectedKeys.map((nodeIdx) => {
        const pic = projected[nodeIdx];
        const note = map.g.notes[nodeIdx];
        if (!pic || !note) return null;
        const sig = cipherSignature(`${note.path}:${pic.id}`);
        return (
          <div
            key={"proj-" + nodeIdx}
            ref={bindPin("proj-" + nodeIdx)}
            data-node={nodeIdx}
            class="bgal-proj"
            onClick={(ev) => ev.stopPropagation()}
          >
            <div class="bgal-proj-head">
              <span class="bgal-proj-sig">{sig.slice(0, 19)}</span>
              <div class="bgal-proj-acts">
                <button
                  type="button"
                  title="Choose another photo from gallery"
                  onClick={() => { playTick(); setDisplayOrder(gallery.length ? shuffle(gallery) : []); setPickerNode(nodeIdx); }}
                >
                  Gallery
                </button>
                {onOpenNote && (
                  <button
                    type="button"
                    title="Open underlying note"
                    onClick={() => { playTick(); onOpenNote(nodeIdx); }}
                  >
                    Note
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Close photo preview"
                  onClick={() => {
                    playTick();
                    setProjected((cur) => {
                      const nxt = { ...cur };
                      delete nxt[nodeIdx];
                      return nxt;
                    });
                  }}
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

      {/* 4. In-Fursdae Classified Password Prompt (ANY text + Enter unlocks!) */}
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
            <p class="bgal-pw-sub">Enter passkey to decrypt local visual archive for <b>{activePwNote.title}</b>.</p>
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
              {onOpenNote && (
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

      {/* 5. In-Fursdae Holographic Photo Gallery Overlay (100% inside Fursdae — never opens Photos.app!) */}
      {pickerNode >= 0 && activePickerNote && (
        <div class="bgal-backdrop" onClick={() => setPickerNode(-1)}>
          <div class="bgal-modal" onClick={(ev) => ev.stopPropagation()} role="dialog" aria-label="In-app photo gallery">
            <header class="bgal-mhead">
              <div>
                <div class="bgal-mcode">⟠ DECRYPTED GALLERY VAULT · {gallery.length} LOCAL PHOTOS</div>
                <h3>Project Photo into Brain · <span>{activePickerNote.title}</span></h3>
              </div>
              <div class="bgal-macts">
                <button
                  type="button"
                  class="bgal-mbtn"
                  onClick={() => { playTick(); setDisplayOrder(shuffle(gallery)); }}
                >
                  Shuffle
                </button>
                <button
                  type="button"
                  class="bgal-mbtn"
                  onClick={() => fileInputRef.current?.click()}
                >
                  + Add Photos
                </button>
                <button
                  type="button"
                  class="bgal-mbtn bgal-mx"
                  aria-label="Close gallery"
                  onClick={() => setPickerNode(-1)}
                >
                  ×
                </button>
              </div>
            </header>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={onAddLocalFiles}
            />

            {visibleGallery.length > 0 ? (
              <div class="bgal-grid">
                {visibleGallery.map((item) => (
                  <button
                    key={String(item.id)}
                    type="button"
                    class="bgal-tile"
                    title="Project this photo onto the brain node"
                    onClick={() => {
                      const target = pickerNode;
                      setPickerNode(-1);
                      openPhotoFor(target, item);
                    }}
                  >
                    <img src={item.url} alt="" loading="lazy" decoding="async" />
                  </button>
                ))}
                {galleryPage < displayOrder.length && (
                  <div class="bgal-more">
                    <button
                      type="button"
                      class="bgal-mbtn"
                      onClick={() => setGalleryPage((p) => p + 60)}
                    >
                      Load more ({displayOrder.length - galleryPage} remaining)
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div class="bgal-empty">
                <p>{galleryLoaded ? "No local photos found in Pictures yet." : "Scanning local photo archive…"}</p>
                <button type="button" class="bgal-pw-go" onClick={() => fileInputRef.current?.click()}>
                  Load Photos into Fursdae
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
