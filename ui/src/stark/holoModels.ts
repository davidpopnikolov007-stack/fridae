/* Lightweight metadata catalog for the 10 Blender-sculpted 3D Holographic Workshop assemblies.
   Full quantized 3D triangle geometry (26,508 tris) lives in lazy-loaded ui/src/graph3d/holoMeshes.ts. */

export type HoloPartMeta = { id: string; name: string; color: string };
export type HoloModelMeta = { id: string; name: string; code: string; category: string; parts: HoloPartMeta[] };

export const HOLO_MODELS: HoloModelMeta[] = [
  {
    id: "ironman-helmet", name: "Cranial Telemetry Shell", code: "QX-85R", category: "NEURO-AERO",
    parts: [
      { id: "cranium", name: "Parietal Carbon-Ti Manifold", color: "#38bdf8" },
      { id: "faceplate", name: "Bi-Axial Optical Shroud", color: "#fbbf24" },
      { id: "eyes", name: "Retinal LiDAR Waveguide", color: "#e0f2fe" },
      { id: "jaw", name: "Sub-Mandibular Resonance Baffle", color: "#f43f5e" },
      { id: "ears", name: "Dual-Phase Acoustic Transducers", color: "#a78bfa" },
    ],
  },
  {
    id: "arc-reactor", name: "Toroidal Muon-Flux Core", code: "TF-604", category: "PLASMA",
    parts: [
      { id: "prism", name: "Cryogenic Tritium Lattice", color: "#e0f2fe" },
      { id: "coils", name: "10x Helical Superconductors", color: "#38bdf8" },
      { id: "housing", name: "Vacuum Containment Stator", color: "#60a5fa" },
      { id: "emitters", name: "Radial Cherenkov Injectors", color: "#f472b6" },
      { id: "halo", name: "Poloidal Flux Stabilizer", color: "#a78bfa" },
    ],
  },
  {
    id: "time-machine", name: "Non-Abelian Chronon Array", code: "CTC-09", category: "METRIC",
    parts: [
      { id: "outer-gyro", name: "Outer Kerr-Metric Gimbal", color: "#38bdf8" },
      { id: "inner-gimbal", name: "Orthogonal Lorentz Rotors", color: "#a78bfa" },
      { id: "mobius", name: "Topological Manifold Knot", color: "#f472b6" },
      { id: "platform", name: "Zero-Point Isolation Plinth", color: "#22d3ee" },
      { id: "pylons", name: "Tri-Phase Casimir Emitters", color: "#fbbf24" },
    ],
  },
  {
    id: "repulsor-gauntlet", name: "Haptic Myoelectric Actuator", code: "HMX-42", category: "CYBERNETICS",
    parts: [
      { id: "forearm", name: "Brachial Load-Bearing Sleeve", color: "#f43f5e" },
      { id: "wrist", name: "Micro-Pulse Capacitor Array", color: "#fbbf24" },
      { id: "palm", name: "Collimated Ion Aperture", color: "#38bdf8" },
      { id: "fingers", name: "5-DOF Tendon Manipulators", color: "#a78bfa" },
      { id: "knuckles", name: "Dorsal Telemetry Bridge", color: "#22d3ee" },
    ],
  },
  {
    id: "chest-armor", name: "Thoracic Exoskeleton Rig", code: "EXO-7V", category: "BIOMECH",
    parts: [
      { id: "pectorals", name: "Ceramic-Matrix Sternum Plates", color: "#f43f5e" },
      { id: "socket", name: "Central Magnetic Bus Core", color: "#38bdf8" },
      { id: "collar", name: "Clavicular Load Yoke", color: "#fbbf24" },
      { id: "ribs", name: "Articulated Thoracic Lamellae", color: "#a78bfa" },
      { id: "spine", name: "Dorsal Vectoring Louvers", color: "#22d3ee" },
    ],
  },
  {
    id: "plasma-blade", name: "Coherent Plasma Collimator", code: "FEL-X1", category: "PHOTONICS",
    parts: [
      { id: "blade", name: "Confined Ionization Column", color: "#38bdf8" },
      { id: "emitter", name: "Magnetic Pinch Nozzle", color: "#fbbf24" },
      { id: "kyber", name: "YIG Harmonic Resonator", color: "#f472b6" },
      { id: "hilt", name: "Cryo-Cooled Waveguide Chassis", color: "#94a3b8" },
      { id: "pommel", name: "Inductive Counter-Cell", color: "#a78bfa" },
    ],
  },
  {
    id: "quinjet", name: "Hypersonic Mach-7 Airframe", code: "X-77V", category: "AEROSPACE",
    parts: [
      { id: "fuselage", name: "Low-Observable Chined Hull", color: "#38bdf8" },
      { id: "canopy", name: "Electro-Optical Flight Deck", color: "#e0f2fe" },
      { id: "wings", name: "Variable-Sweep Delta Aero", color: "#60a5fa" },
      { id: "vtol", name: "Vectored MPD Thruster Pods", color: "#f472b6" },
      { id: "tail", name: "Canted Yaw-Control Fins", color: "#a78bfa" },
    ],
  },
  {
    id: "portal-gate", name: "Einstein-Rosen Aperture", code: "ERB-07", category: "METRIC",
    parts: [
      { id: "outer", name: "Superconducting Solenoid Torus", color: "#38bdf8" },
      { id: "chevrons", name: "9x Phase-Lock Interlocks", color: "#fbbf24" },
      { id: "glyphs", name: "Harmonic Indexing Stator", color: "#a78bfa" },
      { id: "vortex", name: "Metric Singularity Membrane", color: "#f472b6" },
      { id: "pedestal", name: "Gravitometric Alignment Ramp", color: "#22d3ee" },
    ],
  },
  {
    id: "neural-implant", name: "Cortical ASIC Interface", code: "BCI-64", category: "NEURO-IC",
    parts: [
      { id: "housing", name: "Hermetic Sapphire Cranial Seal", color: "#94a3b8" },
      { id: "wafer", name: "3nm Neuromorphic Spike Die", color: "#38bdf8" },
      { id: "transceiver", name: "Sub-THz Inductive Telemetry", color: "#f472b6" },
      { id: "threads", name: "64-Ch Polyimide Micro-Probes", color: "#fbbf24" },
      { id: "halo", name: "Stereotaxic Alignment Ring", color: "#a78bfa" },
    ],
  },
  {
    id: "hover-cycle", name: "Maglev Vector Interceptor", code: "MLV-3K", category: "PROPULSION",
    parts: [
      { id: "chassis", name: "Monocoque Carbon Aero-Shell", color: "#38bdf8" },
      { id: "front-wheel", name: "Forward Flux-Pinning Rotor", color: "#22d3ee" },
      { id: "rear-wheel", name: "Aft Flux-Pinning Rotor", color: "#22d3ee" },
      { id: "cockpit", name: "Inertial Guidance Console", color: "#fbbf24" },
      { id: "thrusters", name: "Twin Hall-Effect Thrusters", color: "#f472b6" },
    ],
  },
];
