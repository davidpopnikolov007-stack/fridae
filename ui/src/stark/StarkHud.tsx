/* Minimalist Fullscreen Lab Mode controller (Cmd+Shift+F) + subtle task-completion chime.
   Zero permanent chrome or boxy overlays on the main workspace. */
import { useEffect, useRef } from "preact/hooks";
import { cell, useStore } from "../store";
import { host } from "../host";
import { ovMode } from "../overview/mode";
import { playComplete, playScan, playTick } from "./sfx";
import "./stark.css";

export const labMode = cell(false);

export function toggleLabMode(force?: boolean) {
  const next = typeof force === "boolean" ? force : !labMode.get();
  labMode.set(next);
  document.body.classList.toggle("stark-lab", next);
  if (next) {
    playScan();
    ovMode.set("knowledge");
    host.showAll();
  } else {
    playTick();
  }
}

export function StarkHud() {
  const busyCount = useStore((s) => s.chats.filter((c) => c.busy).length);
  const prevBusy = useRef(busyCount);

  useEffect(() => {
    if (prevBusy.current > 0 && busyCount < prevBusy.current) playComplete();
    prevBusy.current = busyCount;
  }, [busyCount]);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.shiftKey && ev.key.toLowerCase() === "f") {
        ev.preventDefault();
        toggleLabMode();
      } else if (ev.key === "Escape" && labMode.get()) {
        ev.preventDefault();
        toggleLabMode(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return null;
}
