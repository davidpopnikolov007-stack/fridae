/* In-Fursdae 3D Brain Categorized Memory Gallery & Any-Password Encrypted Vault:
   - Personal memory lobes (Memories, Friends, Family, Selfies, Food, Places) display categorized
     real photos from the user's local gallery (/api/local-gallery) anchored live in 3D space.
   - Workspace vault nodes also show random unrelated photo previews & encrypted vault nodes.
   - Interacting with any encrypted node prompts for a password inside Fursdae where ANY typed text
     + Enter unlocks and opens the in-app categorized gallery to project ANY photo directly into
     the 3D brain model. Zero external apps are ever opened. */
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { api } from "../api";
import { at } from "../remote/route";
import type { KnowledgeMap } from "../overview/kmap";
import { MIND_CATEGORIES, isMindEncryptedNode, mindCategoryOf, type MindCategory } from "./brainMind";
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
  const [activeCat, setActiveCat] = useState<"All" | MindCategory>("All");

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

  // Fetch categorized local photo gallery from Fursdae's local-only /api/local-gallery endpoint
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

  // Group gallery items by subcategory for instant matching & counts
  const byCategory = useMemo(() => {
    const m = new Map<string, GalleryItem[]>();
    for (const c of MIND_CATEGORIES) m.set(c, []);
    for (const item of gallery) {
      const cat = item.category && m.has(item.category) ? item.category : "Memories";
      m.get(cat)!.push(item);
    }
    return m;
  }, [gallery]);

  // Assign brain nodes:
  // - Mind lobe nodes (Family, Friends, Selfies, Food, Memories, Places): categorized photo nodes + 1 encrypted vault node per lobe
  // - Other workspace nodes: random unrelated photo nodes + random encrypted vault nodes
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
    const otherPhotoCount = Math.min(12, Math.round(otherNodes.length * 0.22));
    const otherLockCount = Math.min(12, Math.round(otherNodes.length * 0.22));
    const otherPhotos = shuffledOther.slice(0, otherPhotoCount);
    const otherLocks = shuffledOther.slice(otherPhotoCount, otherPhotoCount + otherLockCount);

    const photoNodes = [...mindPhotoNodes, ...otherPhotos];
    const lockNodes = [...mindLockNodes, ...otherLocks];
    const lockSet = new Set<number>(lockNodes);

    // Pick 1 ambient floating photo thumbnail per human-memory lobe (Family, Friends, Selfies, Food, Memories, Places)
    // so the brain visibly showcases each personal memory category right in 3D space!
    const ambientPhotos: number[] = [];
    const seenMindCats = new Set<string>();
    for (const idx of shuffle(mindPhotoNodes)) {
      const cat = mindCategoryOf(notes[idx].path);
      if (cat && !seenMindCats.has(cat)) {
        seenMindCats.add(cat);
        ambientPhotos.push(idx);
      }
    }
    // If no mind nodes exist (e.g. standalone minimal graph), fall back to spread across lobes
    if (ambientPhotos.length === 0) {
      const seenCats = new Set<number>();
      for (const idx of photoNodes) {
        const c = map.catOf[idx] ?? 0;
        if (!seenCats.has(c) && ambientPhotos.length < 4) {
          seenCats.add(c);
          ambientPhotos.push(idx);
        }
      }
    }

    // Spread 4 ambient ENC lock badges cleanly across distinct lobes
    const ambientLocks: number[] = [];
    const seenLockCats = new Set<number>();
    for (const idx of shuffle(lockNodes)) {
      const c = map.catOf[idx] ?? 0;
      if (!seenLockCats.has(c) && ambientLocks.length < 4) {
        seenLockCats.add(c);
        ambientLocks.push(idx);
      }
    }

    return { photoNodes, lockNodes, lockSet, ambientPhotos, ambientLocks };
  }, [map]);

  // Bind each photo node:
  // - Mind lobe nodes get a REAL photo from that exact subcategory (Family/Friends/Selfies/Food/Memories/Places)!
  // - Workspace nodes get a completely random unrelated photo!
  const photoByNode = useMemo(() => {
    const m = new Map<number, GalleryItem>();
    if (!gallery.length) return m;
    const generalPool = shuffle(gallery);
    const catPools = new Map<string, GalleryItem[]>();
    const catCursors = new Map<string, number>();
    for (const c of MIND_CATEGORIES) {
      const list = byCategory.get(c) || [];
      catPools.set(c, list.length ? shuffle(list) : generalPool);
      catCursors.set(c, 0);
    }

    let genCursor = 0;
    for (const nodeIdx of assignment.photoNodes) {
      const note = map.g.notes[nodeIdx];
      const mCat = note ? mindCategoryOf(note.path) : null;
      if (mCat) {
        const pool = catPools.get(mCat) || generalPool;
        const k = catCursors.get(mCat) || 0;
        m.set(nodeIdx, pool[k % pool.length]);
        catCursors.set(mCat, k + 1);
      } else {
        m.set(nodeIdx, generalPool[genCursor % generalPool.length]);
        genCursor++;
      }
    }
    return m;
  }, [assignment, gallery, byCategory, map]);

  const openPasswordFor = (nodeIdx: number) => {
    playScan();
    setPickerNode(-1);
    setPwVal("");
    setPwGranted(false);
    setPwNode(nodeIdx);
    requestAnimationFrame(() => pwInputRef.current?.focus());
  };

  const openGalleryFor = (nodeIdx: number) => {
    const note = map.g.notes[nodeIdx];
    const mCat = note ? mindCategoryOf(note.path) : null;
    const catCount = mCat ? (byCategory.get(mCat)?.length || 0) : 0;
    setActiveCat(mCat && catCount > 0 ? mCat : "All");
    setGalleryPage(60);
    setDisplayOrder(gallery.length ? shuffle(gallery) : []);
    setPickerNode(nodeIdx);
  };

  const openPhotoFor = (nodeIdx: number, item?: GalleryItem) => {
    const pic = item || photoByNode.get(nodeIdx) || (gallery.length ? gallery[Math.floor(Math.random() * gallery.length)] : null);
    if (!pic) {
      openGalleryFor(nodeIdx);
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
      const pic = photoByNode.get(nodeIdx);
      if (pic) {
        openPhotoFor(nodeIdx, pic);
        return true;
      }
      // Purely visual mind nodes never open the markdown note panel
      if (map.g.notes[nodeIdx]?.path.startsWith("mind://")) {
        openGalleryFor(nodeIdx);
        return true;
      }
      return false;
    };
    return () => { if (pickGuardRef) pickGuardRef.current = null; };
  }, [active, assignment, photoByNode, gallery, pickGuardRef, map, byCategory]);

  // Also respond when the user pinches & pulls a photo node or password-locked node with hand tracking
  const lastTriggeredPull = useRef(-1);
  useEffect(() => {
    if (!active) return;
    const off = map.onNodePull((nodeIdx, pulling) => {
      if (nodeIdx < 0) {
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
      } else if (photoByNode.has(nodeIdx)) {
        openPhotoFor(nodeIdx, photoByNode.get(nodeIdx));
      }
    });
    return off;
  }, [active, map, assignment, photoByNode, gallery]);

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

  // Submit password: ANY typed text + Enter is ALWAYS accepted and opens the in-Fursdae gallery!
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
      openGalleryFor(targetNode);
    }, 240);
  };

  // Optional in-app file loader (never opens an external app; reads selected images right into memory)
  const onAddLocalFiles = (ev: Event) => {
    const input = ev.target as HTMLInputElement;
    const files = Array.from(input.files || []).filter((f) => f.type.startsWith("image/"));
    if (!files.length) return;
    const cat = activeCat === "All" ? "Memories" : activeCat;
    const added: GalleryItem[] = files.map((f, idx) => {
      const url = URL.createObjectURL(f);
      objUrls.current.push(url);
      return { id: `local-${Date.now()}-${idx}`, url, name: f.name.replace(/\.[^.]+$/, ""), category: cat };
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
        for (const [, el] of pinEls.current) {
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
  const filteredGallery = activeCat === "All"
    ? displayOrder
    : displayOrder.filter((item) => (item.category || "Memories") === activeCat);
  const visibleGallery = filteredGallery.slice(0, galleryPage);

  return (
    <div class="bgal-layer">
      {/* 1. Ambient categorized mini photo previews anchored to brain memory lobes */}
      {assignment.ambientPhotos.map((nodeIdx) => {
        if (projected[nodeIdx]) return null;
        const pic = photoByNode.get(nodeIdx);
        if (!pic) return null;
        const mCat = mindCategoryOf(map.g.notes[nodeIdx]?.path || "");
        return (
          <button
            key={"ap-" + nodeIdx}
            ref={bindPin("ap-" + nodeIdx)}
            data-node={nodeIdx}
            type="button"
            class="bgal-pin-photo"
            title={mCat ? `${mCat} · Preview memory frame` : "Preview memory frame"}
            onClick={(ev) => { ev.stopPropagation(); openPhotoFor(nodeIdx, pic); }}
          >
            <img src={pic.url} alt="" loading="lazy" decoding="async" />
            <span class="bgal-pin-scan" aria-hidden="true" />
          </button>
        );
      })}

      {/* 2. Ambient encrypted password-lock markers distributed across brain lobes */}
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
        const isMind = note.path.startsWith("mind://");
        const badge = pic.category || mindCategoryOf(note.path) || "ARCHIVE";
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
                <button
                  type="button"
                  title="Choose another photo from gallery"
                  onClick={() => { playTick(); openGalleryFor(nodeIdx); }}
                >
                  Gallery
                </button>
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
            <p class="bgal-pw-sub">Enter passkey to decrypt visual archive for <b>{activePwNote.title}</b>.</p>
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

      {/* 5. In-Fursdae Categorized Holographic Gallery Overlay (100% inside Fursdae — zero external apps!) */}
      {pickerNode >= 0 && activePickerNote && (
        <div class="bgal-backdrop" onClick={() => setPickerNode(-1)}>
          <div class="bgal-modal" onClick={(ev) => ev.stopPropagation()} role="dialog" aria-label="In-app photo gallery">
            <header class="bgal-mhead">
              <div>
                <div class="bgal-mcode">⟠ DECRYPTED GALLERY VAULT · {filteredGallery.length} PHOTOS</div>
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

            <div class="bgal-tabs" role="tablist" aria-label="Gallery subcategories">
              <button
                type="button"
                role="tab"
                aria-selected={activeCat === "All"}
                class={"bgal-tab" + (activeCat === "All" ? " on" : "")}
                onClick={() => { playTick(); setActiveCat("All"); setGalleryPage(60); }}
              >
                All <small>{gallery.length}</small>
              </button>
              {MIND_CATEGORIES.map((cat) => {
                const cnt = byCategory.get(cat)?.length || 0;
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={activeCat === cat}
                    class={"bgal-tab" + (activeCat === cat ? " on" : "")}
                    onClick={() => { playTick(); setActiveCat(cat); setGalleryPage(60); }}
                  >
                    {cat} <small>{cnt}</small>
                  </button>
                );
              })}
            </div>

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
                    title={`${item.category || "Memories"} · Project into brain`}
                    onClick={() => {
                      const target = pickerNode;
                      setPickerNode(-1);
                      openPhotoFor(target, item);
                    }}
                  >
                    <img src={item.url} alt="" loading="lazy" decoding="async" />
                    {activeCat === "All" && item.category && (
                      <span class="bgal-tile-cat">{item.category}</span>
                    )}
                  </button>
                ))}
                {galleryPage < filteredGallery.length && (
                  <div class="bgal-more">
                    <button
                      type="button"
                      class="bgal-mbtn"
                      onClick={() => setGalleryPage((p) => p + 60)}
                    >
                      Load more ({filteredGallery.length - galleryPage} remaining)
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div class="bgal-empty">
                <p>{galleryLoaded ? `No photos classified under ${activeCat} yet.` : "Scanning local photo archive…"}</p>
                <div style={{ display: "flex", gap: "8px" }}>
                  {activeCat !== "All" && (
                    <button type="button" class="bgal-mbtn" onClick={() => setActiveCat("All")}>
                      Show All Photos
                    </button>
                  )}
                  <button type="button" class="bgal-pw-go" onClick={() => fileInputRef.current?.click()}>
                    Load Photos into Fursdae
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
