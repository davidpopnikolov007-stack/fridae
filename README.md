<div align="center">

<img src="ui/fridae-icon.png" width="96" alt="Fursdae" />

# Fursdae — UI Update for Fridae

**A refreshed, frameless futuristic UI update for the original [Fridae](https://github.com/aprilfridae/fridae) desktop app.**

Built directly on top of the original Rust + Preact Fridae workspace with a cleaner, clutter-free dark glass aesthetic, an interactive 3D Neural Knowledge Map, 10 Blender-sculpted 3D holographic models with drag-and-snap assembly, and a single minimalist floating dock.

A fork of [aprilfridae/fridae](https://github.com/aprilfridae/fridae) (clean-room Rust + Preact fork of [T3 Code](https://github.com/pingdotgg/t3code); see [`THIRD_PARTY.md`](THIRD_PARTY.md)).

![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-111112?style=flat-square)
![macOS](https://img.shields.io/badge/macOS-Apple%20Silicon-111112?style=flat-square)
![Linux](https://img.shields.io/badge/Linux-x86__64-111112?style=flat-square)
![Made with Rust](https://img.shields.io/badge/made%20with-Rust-111112?style=flat-square)

</div>

## What's in this UI update

- **Minimalist Frameless Interface** — Consolidated floating glass capsule controls, reduced HUD clutter, and Fullscreen Lab Mode (`⌘⇧F`).
- **3D Neural Cortex** — Interactive Three.js 3D Knowledge Map with live cortical firing waves, smooth orbit controls, and opt-in lightweight CPU hand tracking to pinch-pull brain nodes and inspect a one-sentence summary of each node.
- **3D Holographic Workshop** — 10 sculpted 3D holographic assemblies with exploded views, drag-and-snap part sockets, opt-in hand gestures, and Fresnel/scanline WebGL shaders.
- **Tactical Command Palette & Micro-SFX** — Upgraded `⌘K` palette styling with subtle Web Audio UI feedback.

## Build the UI

```bash
python3 ui/build.py
```

## Build a plugin

[Plugin SDK and quickstart](official-plugins/README.md) · [TypeScript controls](official-plugins/sdk/index.ts) · [Rust backend](official-plugins/sdk/backend.rs)
