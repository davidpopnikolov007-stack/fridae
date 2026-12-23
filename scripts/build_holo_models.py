"""Blender 4.3 procedural hard-surface sculpting script for Fridae's 10 Stark Holographic Workshop models.
Run: /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/build_holo_models.py
Outputs: ui/src/graph3d/holoMeshes.ts (base64 Int16 vertices + Uint16 indices for Three.js WebGL).
"""
import bpy
import bmesh
import math
import json
import struct
import base64
import os
from mathutils import Vector, Matrix, Euler

OUT_TS = "/Users/davidpopnikolov/Documents/Fridae Studios/fridae/ui/src/graph3d/holoMeshes.ts"


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_obj(name, bm):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def add_bevel(obj, width=0.025, segments=2):
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(32)


def add_subsurf(obj, levels=1):
    mod = obj.modifiers.new("Subsurf", "SUBSURF")
    mod.levels = levels
    mod.render_levels = levels


def bm_box(bm, sx, sy, sz, loc=(0, 0, 0), rot=(0, 0, 0)):
    m = Matrix.Translation(loc) @ Euler(rot, "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((sx, sy, sz, 1.0))
    bmesh.ops.create_cube(bm, size=1.0, matrix=m)


def bm_cyl(bm, r1, r2, depth, segs=24, loc=(0, 0, 0), rot=(0, 0, 0), cap=True):
    m = Matrix.Translation(loc) @ Euler(rot, "XYZ").to_matrix().to_4x4()
    bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth, matrix=m)


def bm_sphere(bm, rx, ry, rz, u=20, v=12, loc=(0, 0, 0), rot=(0, 0, 0)):
    m = Matrix.Translation(loc) @ Euler(rot, "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((rx, ry, rz, 1.0))
    bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=1.0, matrix=m)


def bm_torus(bm, major_r, minor_r, maj_segs=28, min_segs=10, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    m = Matrix.Translation(loc) @ Euler(rot, "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
    verts = []
    for i in range(maj_segs):
        theta = (i / maj_segs) * math.tau
        ct, st = math.cos(theta), math.sin(theta)
        ring = []
        for j in range(min_segs):
            phi = (j / min_segs) * math.tau
            cp, sp = math.cos(phi), math.sin(phi)
            r = major_r + minor_r * cp
            p = m @ Vector((r * ct, r * st, minor_r * sp))
            ring.append(bm.verts.new(p))
        verts.append(ring)
    for i in range(maj_segs):
        ni = (i + 1) % maj_segs
        for j in range(min_segs):
            nj = (j + 1) % min_segs
            bm.faces.new((verts[i][j], verts[ni][j], verts[ni][nj], verts[i][nj]))


def bm_tube_curve(bm, points, radius=0.025, segs=8):
    rings = []
    n = len(points)
    for i, pt in enumerate(points):
        p = Vector(pt)
        if i == 0:
            tan = (Vector(points[1]) - p).normalized()
        elif i == n - 1:
            tan = (p - Vector(points[i - 1])).normalized()
        else:
            tan = (Vector(points[i + 1]) - Vector(points[i - 1])).normalized()
        up = Vector((0, 0, 1)) if abs(tan.z) < 0.9 else Vector((1, 0, 0))
        side = tan.cross(up).normalized()
        binorm = side.cross(tan).normalized()
        r_now = radius[i] if isinstance(radius, (list, tuple)) else radius
        ring = []
        for j in range(segs):
            a = (j / segs) * math.tau
            v = p + (side * math.cos(a) + binorm * math.sin(a)) * r_now
            ring.append(bm.verts.new(v))
        rings.append(ring)
    for i in range(n - 1):
        for j in range(segs):
            nj = (j + 1) % segs
            bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][nj], rings[i][nj]))


def eval_to_arrays(objs):
    """Evaluate modifiers, merge objects, triangulate, and convert Blender Z-up -> Three.js Y-up."""
    deps = bpy.context.evaluated_depsgraph_get()
    all_verts = []
    all_indices = []
    for obj in objs:
        eo = obj.evaluated_get(deps)
        mesh = eo.to_mesh()
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bm.verts.ensure_lookup_table()
        base = len(all_verts)
        mw = obj.matrix_world
        for v in bm.verts:
            p = mw @ v.co
            # Blender (X right, Y forward, Z up) -> Three.js (X right, Y up, Z forward = -Y)
            all_verts.append((p.x, p.z, -p.y))
        for f in bm.faces:
            if len(f.verts) == 3:
                all_indices.extend((base + f.verts[0].index, base + f.verts[1].index, base + f.verts[2].index))
        bm.free()
        eo.to_mesh_clear()
    # Quantize positions to Int16 (range -4..+4 -> scale 8000) for super-compact TS bundle
    SCALE = 8000.0
    v_bytes = bytearray()
    for x, y, z in all_verts:
        qx = max(-32767, min(32767, int(round(x * SCALE))))
        qy = max(-32767, min(32767, int(round(y * SCALE))))
        qz = max(-32767, min(32767, int(round(z * SCALE))))
        v_bytes.extend(struct.pack("<hhh", qx, qy, qz))
    i_bytes = bytearray()
    for idx in all_indices:
        i_bytes.extend(struct.pack("<H", idx))
    return (
        base64.b64encode(bytes(v_bytes)).decode("ascii"),
        base64.b64encode(bytes(i_bytes)).decode("ascii"),
        len(all_verts),
        len(all_indices) // 3,
    )


def build_part(pid, name, color, home, exploded, builder_fn):
    clear_scene()
    objs = builder_fn()
    v_b64, i_b64, nv, nt = eval_to_arrays(objs)
    return {
        "id": pid, "name": name, "color": color,
        "home": home, "exploded": exploded,
        "v": v_b64, "i": i_b64, "nv": nv, "nt": nt,
    }


# ==============================================================================
# 1. IRON MAN HELMET (MK-LXXXV) — Sculpted Hard-Surface Armor
# ==============================================================================
def model_ironman_helmet():
    def cranium():
        bm = bmesh.new()
        # Sleek, athletic Mark 85 helmet proportions (narrower width, taller heroic crown, zero boxy protrusions)
        bm_sphere(bm, 0.58, 0.78, 0.84, u=26, v=16)
        for v in bm.verts:
            x, y, z = v.co
            # Carve recessed front face bay so faceplate sits flush
            if y < -0.28 and -0.45 < z < 0.48 and abs(x) < 0.48:
                v.co.y = -0.30
            # Sculpted central mohawk ridge tapering front-to-back
            if z > 0.30 and abs(x) < 0.16:
                v.co.z += (0.16 - abs(x)) * 0.38 * max(0.0, 1.0 - abs(y) * 0.7)
            # Sleek tapered temples & jawline tuck
            if z < 0.1:
                tuck = min(1.0, (0.1 - z) * 0.9)
                v.co.x *= 1.0 - 0.16 * tuck
            # Taper back of neck / occipital lobe smoothly
            if y > 0.25 and z < -0.15:
                v.co.z += (y - 0.25) * 0.28
                v.co.y *= 0.90
        obj = make_obj("cranium", bm)
        return [obj]

    def faceplate():
        bm = bmesh.new()
        # Chiseled Mark 85 faceplate: fierce V-brow, high cheekbones, recessed eye cutouts, tapered chin notch
        rows = [
            ( 0.58, 0.20, -0.42, -0.05, -0.06),  # Mohawk brow crown
            ( 0.40, 0.42, -0.55, -0.13, -0.10),  # Fierce V-brow upper edge
            ( 0.22, 0.48, -0.62, -0.08, -0.13),  # Angry brow overhang
            ( 0.06, 0.50, -0.65, -0.01, -0.14),  # Sculpted cheekbones
            (-0.16, 0.43, -0.63,  0.00, -0.14),  # Mid cheek taper
            (-0.36, 0.32, -0.59,  0.02, -0.12),  # Frowning mouth slit line
            (-0.54, 0.20, -0.53,  0.00, -0.09),  # Lower mandible lip
        ]
        cols = 9
        gf, gb = [], []
        for rz, hw, yd, dip, push in rows:
            rf, rb = [], []
            for ic in range(cols):
                t = (ic / (cols - 1)) * 2.0 - 1.0
                ax = abs(t)
                x = t * hw
                curve = math.cos(ax * math.pi * 0.5)
                y = yd + (1.0 - curve) * 0.26 + push * (1.0 - ax * 0.72)
                z = rz + dip * (1.0 - ax * 1.15)
                if 0.08 < rz < 0.28 and 0.18 < ax < 0.76:
                    y += 0.075
                rf.append(bm.verts.new((x, y, z)))
                rb.append(bm.verts.new((x * 0.93, y + 0.065, z)))
            gf.append(rf)
            gb.append(rb)
        for r in range(len(rows) - 1):
            for c in range(cols - 1):
                bm.faces.new((gf[r][c], gf[r][c+1], gf[r+1][c+1], gf[r+1][c]))
                bm.faces.new((gb[r][c], gb[r+1][c], gb[r+1][c+1], gb[r][c+1]))
        for c in range(cols - 1):
            bm.faces.new((gf[0][c], gb[0][c], gb[0][c+1], gf[0][c+1]))
            bm.faces.new((gf[-1][c], gf[-1][c+1], gb[-1][c+1], gb[-1][c]))
        for r in range(len(rows) - 1):
            bm.faces.new((gf[r][0], gf[r+1][0], gb[r+1][0], gb[r][0]))
            bm.faces.new((gf[r][-1], gb[r][-1], gb[r+1][-1], gf[r+1][-1]))
        # Iconic angled Iron Man frowning mouth slit bevel
        for sx in (-1, 1):
            bm_box(bm, 0.15, 0.05, 0.035, loc=(sx * 0.09, -0.68, -0.37), rot=(0, sx * 0.16, 0))
        return [make_obj("faceplate", bm)]

    def eyes():
        bm = bmesh.new()
        for sx in (-1, 1):
            # Fierce inward-slanted glowing trapezoidal Iron Man eye slits!
            # In Blender (X right, Z up, -Y front): positive Y-rot for +X tilts outer corner UP, inner corner DOWN!
            bm_box(bm, 0.21, 0.07, 0.048, loc=(sx * 0.19, -0.65, 0.15), rot=(0.12, sx * -0.24, sx * 0.20))
            bm_box(bm, 0.23, 0.03, 0.068, loc=(sx * 0.19, -0.61, 0.15), rot=(0.12, sx * -0.24, sx * 0.20))
        return [make_obj("eyes", bm)]

    def jaw():
        bm = bmesh.new()
        # Chiseled armored chin cup + sleek swept jawline plates (no bulky neck donut!)
        bm_box(bm, 0.28, 0.24, 0.16, loc=(0, -0.54, -0.58), rot=(0.24, 0, 0))
        for sx in (-1, 1):
            bm_box(bm, 0.12, 0.56, 0.19, loc=(sx * 0.36, -0.24, -0.44), rot=(0.32, sx * 0.22, sx * -0.36))
            bm_box(bm, 0.10, 0.36, 0.15, loc=(sx * 0.46, 0.06, -0.28), rot=(0.18, sx * 0.14, sx * -0.15))
        obj = make_obj("jaw", bm)
        add_bevel(obj, 0.018, 1)
        return [obj]

    def ears():
        bm = bmesh.new()
        for sx in (-1, 1):
            bm_cyl(bm, 0.19, 0.16, 0.10, segs=20, loc=(sx * 0.57, 0.02, -0.02), rot=(0, math.pi / 2, 0))
            bm_torus(bm, 0.17, 0.024, maj_segs=20, min_segs=8, loc=(sx * 0.61, 0.02, -0.02), rot=(0, math.pi / 2, 0))
        return [make_obj("ears", bm)]

    return {
        "id": "ironman-helmet", "name": "Iron Man Helmet", "code": "MK-LXXXV", "category": "ARMOR",
        "parts": [
            build_part("cranium", "Cranium Armor Dome", "#38bdf8", [0, 0.1, 0], [0, 0.92, -0.35], cranium),
            build_part("faceplate", "Gold-Ti Faceplate", "#fbbf24", [0, 0.1, 0], [0, 0.22, 1.08], faceplate),
            build_part("eyes", "Optical HUD Visors", "#e0f2fe", [0, 0.1, 0], [0, 0.52, 1.45], eyes),
            build_part("jaw", "Mandible Chin Guard", "#f43f5e", [0, 0.1, 0], [0, -0.88, 0.48], jaw),
            build_part("ears", "Acoustic Ear Pods", "#a78bfa", [0, 0.1, 0], [0.95, 0.05, -0.05], ears),
        ],
    }


# ==============================================================================
# 2. ARC REACTOR (MK-VI) — Triangular Palladium Core + 10 Copper Toroidal Coils
# ==============================================================================
def model_arc_reactor():
    def prism():
        bm = bmesh.new()
        # Iconic inverted MK-VI triangular palladium core (pointing DOWN ▽ like Iron Man 2!)
        bm_cyl(bm, 0.40, 0.34, 0.22, segs=3, loc=(0, -0.08, 0), rot=(math.pi / 2, 0, 0))
        bm_cyl(bm, 0.23, 0.23, 0.28, segs=3, loc=(0, -0.12, 0), rot=(math.pi / 2, 0, 0))
        bm_torus(bm, 0.14, 0.035, maj_segs=18, min_segs=8, loc=(0, -0.18, 0), rot=(math.pi / 2, 0, 0))
        obj = make_obj("prism", bm)
        add_bevel(obj, 0.02, 1)
        return [obj]

    def coils():
        bm = bmesh.new()
        bm_torus(bm, 0.62, 0.095, maj_segs=32, min_segs=10, loc=(0, -0.02, 0), rot=(math.pi / 2, 0, 0))
        # 10 sculpted radial induction coil clamps around the torus
        for i in range(10):
            a = (i / 10) * math.tau
            x, z = math.cos(a) * 0.62, math.sin(a) * 0.62
            bm_box(bm, 0.14, 0.26, 0.18, loc=(x, -0.04, z), rot=(0, -a, 0))
        return [make_obj("coils", bm)]

    def housing():
        bm = bmesh.new()
        bm_torus(bm, 0.86, 0.11, maj_segs=32, min_segs=10, loc=(0, 0.08, 0), rot=(math.pi / 2, 0, 0))
        bm_cyl(bm, 0.90, 0.94, 0.14, segs=24, loc=(0, 0.18, 0), rot=(math.pi / 2, 0, 0))
        for i in range(6):
            a = (i / 6) * math.tau
            bm_box(bm, 0.22, 0.22, 0.12, loc=(math.cos(a) * 0.96, 0.08, math.sin(a) * 0.96), rot=(0, -a, 0))
        return [make_obj("housing", bm)]

    def emitters():
        bm = bmesh.new()
        bm_torus(bm, 0.44, 0.035, maj_segs=24, min_segs=8, loc=(0, -0.14, 0), rot=(math.pi / 2, 0, 0))
        for i in range(10):
            a = (i / 10) * math.tau + 0.314
            bm_box(bm, 0.08, 0.16, 0.24, loc=(math.cos(a) * 0.72, -0.12, math.sin(a) * 0.72), rot=(0, -a + math.pi / 2, 0))
        return [make_obj("emitters", bm)]

    def halo():
        bm = bmesh.new()
        bm_torus(bm, 1.05, 0.028, maj_segs=36, min_segs=8, loc=(0, -0.16, 0), rot=(math.pi / 2, 0, 0))
        for i in range(4):
            a = (i / 4) * math.tau + math.pi / 4
            bm_cyl(bm, 0.07, 0.07, 0.14, segs=10, loc=(math.cos(a) * 1.05, -0.16, math.sin(a) * 1.05), rot=(math.pi / 2, 0, 0))
        return [make_obj("halo", bm)]

    return {
        "id": "arc-reactor", "name": "Arc Reactor", "code": "MK-VI CORE", "category": "ENERGY",
        "parts": [
            build_part("prism", "Palladium Core Prism", "#e0f2fe", [0, 0, 0], [0, 0.05, 1.15], prism),
            build_part("coils", "10x Induction Coils", "#38bdf8", [0, 0, 0], [0, 0.82, 0.42], coils),
            build_part("housing", "Titanium Chassis", "#60a5fa", [0, 0, 0], [0, 0, -0.95], housing),
            build_part("emitters", "Radial Plasma Wedges", "#f472b6", [0, 0, 0], [0.92, -0.45, 0.45], emitters),
            build_part("halo", "Containment Field Ring", "#a78bfa", [0, 0, 0], [-0.92, 0.48, 0.55], halo),
        ],
    }


# ==============================================================================
# 3. QUANTUM TIME MACHINE (MÖBIUS-09) — Trefoil Quantum Core + Gyroscopes + Pylons
# ==============================================================================
def model_time_machine():
    def outer_gyro():
        bm = bmesh.new()
        bm_torus(bm, 1.02, 0.07, maj_segs=36, min_segs=10, loc=(0, 0, 0.18), rot=(math.pi / 2, 0, 0))
        for i in range(12):
            a = (i / 12) * math.tau
            bm_box(bm, 0.14, 0.18, 0.12, loc=(math.cos(a) * 1.02, 0, 0.18 + math.sin(a) * 1.02), rot=(0, -a, 0))
        return [make_obj("outer_gyro", bm)]

    def inner_gimbal():
        bm = bmesh.new()
        bm_torus(bm, 0.78, 0.052, maj_segs=32, min_segs=8, loc=(0, 0, 0.18), rot=(0.45, 0.72, 0))
        bm_torus(bm, 0.64, 0.036, maj_segs=28, min_segs=8, loc=(0, 0, 0.18), rot=(-0.55, -0.65, 0.3))
        return [make_obj("inner_gimbal", bm)]

    def mobius():
        bm = bmesh.new()
        # Sculpted 3D Trefoil Quantum Möbius Knot!
        pts = []
        N = 72
        for i in range(N + 1):
            t = (i / N) * math.tau
            x = (math.sin(t) + 2 * math.sin(2 * t)) * 0.155
            y = (math.cos(t) - 2 * math.cos(2 * t)) * 0.155
            z = (-math.sin(3 * t)) * 0.155 + 0.18
            pts.append((x, y, z))
        bm_tube_curve(bm, pts, radius=0.048, segs=10)
        bm_sphere(bm, 0.16, 0.16, 0.16, u=14, v=10, loc=(0, 0, 0.18))
        return [make_obj("mobius", bm)]

    def platform():
        bm = bmesh.new()
        bm_cyl(bm, 1.15, 1.24, 0.14, segs=8, loc=(0, 0, -0.82))
        bm_cyl(bm, 0.88, 0.96, 0.12, segs=16, loc=(0, 0, -0.70))
        bm_torus(bm, 0.72, 0.03, maj_segs=28, min_segs=8, loc=(0, 0, -0.63))
        return [make_obj("platform", bm)]

    def pylons():
        bm = bmesh.new()
        for i in range(3):
            a = (i / 3) * math.tau + math.pi / 6
            pts = []
            for s in range(9):
                t = s / 8.0
                r = 1.06 - math.sin(t * math.pi * 0.65) * 0.28
                z = -0.72 + t * 1.48
                pts.append((math.cos(a) * r, math.sin(a) * r, z))
            bm_tube_curve(bm, pts, radius=0.06, segs=8)
            bm_cyl(bm, 0.14, 0.05, 0.14, segs=10, loc=(math.cos(a) * 0.78, math.sin(a) * 0.78, 0.76), rot=(0, 0.6, a))
        return [make_obj("pylons", bm)]

    return {
        "id": "time-machine", "name": "Quantum Time Machine", "code": "MÖBIUS-09", "category": "QUANTUM",
        "parts": [
            build_part("outer-gyro", "Outer Chronos Gyro", "#38bdf8", [0, 0, 0], [0, 0.92, 0], outer_gyro),
            build_part("inner-gimbal", "Dual Tachyon Gimbals", "#a78bfa", [0, 0, 0], [0.98, 0.25, 0.2], inner_gimbal),
            build_part("mobius", "Inverted Möbius Knot", "#f472b6", [0, 0, 0], [0, 0.12, 1.05], mobius),
            build_part("platform", "Quantum Launch Pad", "#22d3ee", [0, 0, 0], [0, -1.15, 0], platform),
            build_part("pylons", "3x Temporal Emitter Pylons", "#fbbf24", [0, 0, 0], [-0.96, -0.35, 0.35], pylons),
        ],
    }


# ==============================================================================
# 4. REPULSOR GAUNTLET (MK-XLII) — Sculpted Forearm + Articulated Repulsor Hand
# ==============================================================================
def model_repulsor_gauntlet():
    def forearm():
        bm = bmesh.new()
        bm_cyl(bm, 0.36, 0.24, 0.98, segs=16, loc=(-0.48, 0, 0), rot=(0, math.pi / 2, 0))
        # Sculpted dorsal armor ridge plates
        bm_box(bm, 0.76, 0.24, 0.14, loc=(-0.46, 0, 0.28), rot=(0, -0.08, 0))
        bm_torus(bm, 0.37, 0.045, maj_segs=20, min_segs=8, loc=(-0.92, 0, 0), rot=(0, math.pi / 2, 0))
        obj = make_obj("forearm", bm)
        add_bevel(obj, 0.02, 1)
        return [obj]

    def wrist():
        bm = bmesh.new()
        bm_cyl(bm, 0.26, 0.25, 0.24, segs=16, loc=(0.12, 0, 0), rot=(0, math.pi / 2, 0))
        bm_box(bm, 0.36, 0.22, 0.10, loc=(0.06, 0, 0.24))
        bm_cyl(bm, 0.04, 0.04, 0.28, segs=8, loc=(0.08, -0.06, 0.30), rot=(0, math.pi / 2, 0))
        bm_cyl(bm, 0.04, 0.04, 0.28, segs=8, loc=(0.08, 0.06, 0.30), rot=(0, math.pi / 2, 0))
        return [make_obj("wrist", bm)]

    def palm():
        bm = bmesh.new()
        # Full contoured armored hand chassis + recessed glowing Palm Repulsor Emitter
        bm_box(bm, 0.48, 0.20, 0.50, loc=(0.48, 0.0, 0.0))
        bm_torus(bm, 0.17, 0.035, maj_segs=22, min_segs=8, loc=(0.48, -0.12, 0.0), rot=(math.pi / 2, 0, 0))
        bm_cyl(bm, 0.12, 0.08, 0.08, segs=18, loc=(0.48, -0.14, 0.0), rot=(math.pi / 2, 0, 0))
        obj = make_obj("palm", bm)
        add_bevel(obj, 0.025, 1)
        return [obj]

    def fingers():
        bm = bmesh.new()
        # Connected, overlapping articulated armored fingers + cylindrical knuckle hinge pins (zero gaps!)
        specs = [
            ( 0.18, 0.48,  0.10),
            ( 0.06, 0.54,  0.03),
            (-0.06, 0.51, -0.04),
            (-0.18, 0.42, -0.11),
        ]
        for z_off, flen, spread in specs:
            pts = []
            radii = []
            for s in range(5):
                t = s / 4.0
                pts.append((0.70 + t * flen, -t * t * 0.09, z_off + t * spread))
                radii.append(0.056 - t * 0.016)
            bm_tube_curve(bm, pts, radius=radii, segs=8)
            # Knuckle armor rings along each phalanx joint
            for j in (0.15, 0.5, 0.82):
                jx = 0.70 + j * flen
                jz = z_off + j * spread
                jy = -j * j * 0.09
                bm_box(bm, 0.09, 0.095, 0.095, loc=(jx, jy, jz), rot=(0, -spread * 0.4, 0))
        # Connected articulated opposable thumb curving out from lower palm
        t_pts = [(0.44, -0.04, 0.24), (0.58, -0.07, 0.36), (0.72, -0.10, 0.44), (0.84, -0.12, 0.48)]
        bm_tube_curve(bm, t_pts, radius=[0.068, 0.060, 0.052, 0.040], segs=8)
        return [make_obj("fingers", bm)]

    def knuckles():
        bm = bmesh.new()
        bm_box(bm, 0.42, 0.08, 0.46, loc=(0.48, 0.12, 0.0))
        for z_off in (-0.18, -0.06, 0.06, 0.18):
            bm_cyl(bm, 0.048, 0.048, 0.11, segs=10, loc=(0.70, 0.04, z_off))
        return [make_obj("knuckles", bm)]

    return {
        "id": "repulsor-gauntlet", "name": "Repulsor Gauntlet", "code": "MK-XLII", "category": "WEAPON",
        "parts": [
            build_part("forearm", "Forearm Vambrace", "#f43f5e", [0, 0, 0], [-1.05, 0.2, 0], forearm),
            build_part("wrist", "Micro-Missile Wrist", "#fbbf24", [0, 0, 0], [0.1, 0.85, 0.15], wrist),
            build_part("palm", "Palm Repulsor Core", "#38bdf8", [0, 0, 0], [0.55, -0.15, 0.95], palm),
            build_part("fingers", "Articulated Fingers", "#a78bfa", [0, 0, 0], [1.22, 0.35, 0], fingers),
            build_part("knuckles", "Dorsal Knuckle Plate", "#22d3ee", [0, 0, 0], [0.42, 0.82, -0.58], knuckles),
        ],
    }


# ==============================================================================
# 5. IRON MAN CHESTPLATE (MK-VII TORSO) — Sculpted Pectorals + Reactor + Wing Flaps
# ==============================================================================
def model_chest_armor():
    def pectorals():
        bm = bmesh.new()
        # Sculpted lofted V-tapered Mark 85 upper cuirass shell wrapping smoothly from chest to back
        sections = [
            ( 0.56, 0.66, 0.30, -0.04),
            ( 0.36, 0.74, 0.38, -0.08),
            ( 0.12, 0.68, 0.36, -0.08),
            (-0.06, 0.56, 0.30, -0.04),
        ]
        rings = []
        for sz, hw, hd, yc in sections:
            pts = [
                (0.0, yc - hd * 1.06, sz), (hw * 0.62, yc - hd * 0.92, sz), (hw, yc - hd * 0.18, sz),
                (hw * 0.86, yc + hd * 0.78, sz), (0.0, yc + hd * 0.92, sz),
                (-hw * 0.86, yc + hd * 0.78, sz), (-hw, yc - hd * 0.18, sz), (-hw * 0.62, yc - hd * 0.92, sz),
            ]
            rings.append([bm.verts.new(p) for p in pts])
        for i in range(len(rings) - 1):
            for j in range(8):
                nj = (j + 1) % 8
                bm.faces.new((rings[i][j], rings[i][nj], rings[i+1][nj], rings[i+1][j]))
        # Sculpted raised pectoral armor plates framing the sternum reactor
        for sx in (-1, 1):
            bm_box(bm, 0.44, 0.14, 0.32, loc=(sx * 0.36, -0.40, 0.28), rot=(0.12, sx * -0.10, sx * 0.26))
        obj = make_obj("pectorals", bm)
        add_bevel(obj, 0.022, 1)
        return [obj]

    def socket():
        bm = bmesh.new()
        bm_torus(bm, 0.22, 0.052, maj_segs=24, min_segs=10, loc=(0, -0.47, 0.28), rot=(math.pi / 2, 0, 0))
        bm_cyl(bm, 0.16, 0.12, 0.10, segs=3, loc=(0, -0.49, 0.28), rot=(math.pi / 2, 0, 0))
        return [make_obj("socket", bm)]

    def collar():
        bm = bmesh.new()
        bm_torus(bm, 0.34, 0.065, maj_segs=24, min_segs=8, loc=(0, -0.04, 0.64), rot=(0.18, 0, 0))
        # Sleek layered curved deltoid armor pauldrons (not round footballs!)
        for sx in (-1, 1):
            bm_box(bm, 0.36, 0.44, 0.12, loc=(sx * 0.84, -0.04, 0.46), rot=(0.06, sx * 0.52, sx * -0.08))
            bm_box(bm, 0.30, 0.38, 0.10, loc=(sx * 0.94, -0.04, 0.32), rot=(0.06, sx * 0.68, sx * -0.08))
        obj = make_obj("collar", bm)
        add_bevel(obj, 0.024, 1)
        return [obj]

    def ribs():
        bm = bmesh.new()
        # Sleek V-tapered lofted waist + overlapping chevron ab plates
        sections = [
            (-0.06, 0.54, 0.28, -0.04),
            (-0.28, 0.48, 0.25, -0.03),
            (-0.50, 0.42, 0.22, -0.02),
            (-0.68, 0.36, 0.19, -0.01),
        ]
        rings = []
        for sz, hw, hd, yc in sections:
            pts = [
                (0.0, yc - hd * 1.08, sz), (hw * 0.6, yc - hd * 0.88, sz), (hw, yc, sz),
                (hw * 0.8, yc + hd * 0.82, sz), (-hw * 0.8, yc + hd * 0.82, sz), (-hw, yc, sz), (-hw * 0.6, yc - hd * 0.88, sz),
            ]
            rings.append([bm.verts.new(p) for p in pts])
        for i in range(len(rings) - 1):
            for j in range(7):
                nj = (j + 1) % 7
                bm.faces.new((rings[i][j], rings[i][nj], rings[i+1][nj], rings[i+1][j]))
        for row in range(3):
            z = -0.18 - row * 0.18
            bm_box(bm, 0.36 - row * 0.04, 0.08, 0.12, loc=(0, -0.31 + row * 0.03, z), rot=(0.1, 0, 0))
        return [make_obj("ribs", bm)]

    def spine():
        bm = bmesh.new()
        # Dorsal spine + deployed aerodynamic Stark flight flaps!
        for k in range(5):
            bm_box(bm, 0.22, 0.14, 0.16, loc=(0, 0.32, 0.44 - k * 0.22))
        for sx in (-1, 1):
            bm_box(bm, 0.46, 0.08, 0.62, loc=(sx * 0.46, 0.46, 0.22), rot=(0.24, sx * 0.22, sx * -0.45))
        obj = make_obj("spine", bm)
        add_bevel(obj, 0.018, 1)
        return [obj]

    return {
        "id": "chest-armor", "name": "Iron Man Chestplate", "code": "MK-VII TORSO", "category": "ARMOR",
        "parts": [
            build_part("pectorals", "Pectoral Armor Plates", "#f43f5e", [0, 0, 0], [0, 0.45, 0.92], pectorals),
            build_part("socket", "Chest Arc Reactor", "#38bdf8", [0, 0, 0], [0, 0.24, 1.32], socket),
            build_part("collar", "Pauldrons & Collar", "#fbbf24", [0, 0, 0], [0, 1.05, 0], collar),
            build_part("ribs", "Segmented Ab Plates", "#a78bfa", [0, 0, 0], [0, -0.92, 0.38], ribs),
            build_part("spine", "Dorsal Flight Flaps", "#22d3ee", [0, 0, 0], [0, 0.15, -1.08], spine),
        ],
    }


# ==============================================================================
# 6. PLASMA LIGHTSABER (KYBER-X1) — Detailed Crown Emitter + Cutaway Kyber Crystal
# ==============================================================================
def model_plasma_blade():
    def blade():
        bm = bmesh.new()
        bm_cyl(bm, 0.068, 0.032, 1.42, segs=16, loc=(0, 0, 0.66))
        bm_sphere(bm, 0.032, 0.032, 0.08, u=12, v=6, loc=(0, 0, 1.37))
        return [make_obj("blade", bm)]

    def emitter():
        bm = bmesh.new()
        bm_cyl(bm, 0.16, 0.22, 0.16, segs=18, loc=(0, 0, -0.06))
        # 4 sculpted emitter crown shrouds + 5 cooling radiator fins
        for i in range(4):
            a = (i / 4) * math.tau
            bm_box(bm, 0.06, 0.06, 0.26, loc=(math.cos(a) * 0.18, math.sin(a) * 0.18, 0.08), rot=(0, 0, a))
        for k in range(5):
            bm_torus(bm, 0.17, 0.018, maj_segs=20, min_segs=6, loc=(0, 0, -0.16 - k * 0.045))
        return [make_obj("emitter", bm)]

    def kyber():
        bm = bmesh.new()
        # Faceted hexagonal Kyber crystal suspended inside cutaway crystal chamber
        bm_cyl(bm, 0.075, 0.01, 0.14, segs=6, loc=(0, 0, -0.34))
        bm_cyl(bm, 0.01, 0.075, 0.14, segs=6, loc=(0, 0, -0.48))
        for i in range(3):
            a = (i / 3) * math.tau
            bm_cyl(bm, 0.02, 0.02, 0.34, segs=6, loc=(math.cos(a) * 0.14, math.sin(a) * 0.14, -0.41))
        return [make_obj("kyber", bm)]

    def hilt():
        bm = bmesh.new()
        bm_cyl(bm, 0.125, 0.125, 0.52, segs=18, loc=(0, 0, -0.78))
        for i in range(8):
            a = (i / 8) * math.tau
            bm_box(bm, 0.028, 0.04, 0.42, loc=(math.cos(a) * 0.135, math.sin(a) * 0.135, -0.78), rot=(0, 0, a))
        bm_box(bm, 0.08, 0.10, 0.16, loc=(0.14, 0, -0.62))
        return [make_obj("hilt", bm)]

    def pommel():
        bm = bmesh.new()
        bm_cyl(bm, 0.145, 0.11, 0.18, segs=16, loc=(0, 0, -1.10))
        for i in range(6):
            a = (i / 6) * math.tau
            bm_box(bm, 0.04, 0.06, 0.14, loc=(math.cos(a) * 0.145, math.sin(a) * 0.145, -1.08), rot=(0, 0, a))
        bm_torus(bm, 0.07, 0.016, maj_segs=14, min_segs=6, loc=(0, 0, -1.24), rot=(math.pi / 2, 0, 0))
        return [make_obj("pommel", bm)]

    return {
        "id": "plasma-blade", "name": "Plasma Lightsaber", "code": "KYBER-X1", "category": "ENERGY",
        "parts": [
            build_part("blade", "Focused Plasma Beam", "#38bdf8", [0, 0, 0], [0, 1.15, 0], blade),
            build_part("emitter", "Crown Emitter Shroud", "#fbbf24", [0, 0, 0], [0.82, 0.25, 0.2], emitter),
            build_part("kyber", "Kyber Crystal Core", "#f472b6", [0, 0, 0], [-0.85, -0.15, 0.35], kyber),
            build_part("hilt", "T-Track Alloy Hilt", "#94a3b8", [0, 0, 0], [0, -0.95, -0.25], hilt),
            build_part("pommel", "Resonance Pommel", "#a78bfa", [0, 0, 0], [0.68, -1.12, 0], pommel),
        ],
    }


# ==============================================================================
# 7. STARK QUINJET (AV-7 VTOL) — Chined Stealth Aircraft with Swept Delta Wings
# ==============================================================================
def model_quinjet():
    def fuselage():
        bm = bmesh.new()
        # Sleek stealth chined nose -> mid fuselage -> aft cargo body (nose points -Y -> +Z in Three.js)
        sections = [
            (-1.18, 0.04, 0.03, -0.02),
            (-0.78, 0.22, 0.12,  0.00),
            (-0.30, 0.38, 0.20,  0.04),
            ( 0.35, 0.42, 0.22,  0.05),
            ( 0.88, 0.30, 0.16,  0.04),
            ( 1.08, 0.18, 0.08,  0.02),
        ]
        rings = []
        for sy, w, h, zc in sections:
            pts = [(-w, sy, zc), (-w * 0.65, sy, zc + h), (w * 0.65, sy, zc + h), (w, sy, zc), (w * 0.72, sy, zc - h * 0.7), (-w * 0.72, sy, zc - h * 0.7)]
            rings.append([bm.verts.new(p) for p in pts])
        for i in range(len(rings) - 1):
            for j in range(6):
                nj = (j + 1) % 6
                bm.faces.new((rings[i][j], rings[i][nj], rings[i+1][nj], rings[i+1][j]))
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
        return [make_obj("fuselage", bm)]

    def canopy():
        bm = bmesh.new()
        bm_sphere(bm, 0.22, 0.46, 0.16, u=12, v=8, loc=(0, -0.44, 0.22))
        for sx in (-1, 1):
            bm_box(bm, 0.03, 0.56, 0.04, loc=(sx * 0.14, -0.44, 0.28), rot=(0.15, 0, sx * 0.15))
        return [make_obj("canopy", bm)]

    def wings():
        bm = bmesh.new()
        for sx in (-1, 1):
            # Swept cranked delta wings with angled wingtips
            pts = [
                (sx * 0.34, -0.34, 0.04), (sx * 1.46, 0.28, -0.04), (sx * 1.34, 0.62, -0.04), (sx * 0.34, 0.56, 0.04),
                (sx * 0.34, -0.34, -0.04), (sx * 1.46, 0.28, -0.09), (sx * 1.34, 0.62, -0.09), (sx * 0.34, 0.56, -0.04),
            ]
            vs = [bm.verts.new(p) for p in pts]
            bm.faces.new((vs[0], vs[1], vs[2], vs[3]))
            bm.faces.new((vs[7], vs[6], vs[5], vs[4]))
            for k in range(4):
                nk = (k + 1) % 4
                bm.faces.new((vs[k], vs[nk], vs[nk + 4], vs[k + 4]))
            # Wingtip vertical winglets
            bm_box(bm, 0.04, 0.36, 0.24, loc=(sx * 1.42, 0.44, 0.06), rot=(0, sx * -0.25, 0))
        return [make_obj("wings", bm)]

    def vtol():
        bm = bmesh.new()
        for sx in (-1, 1):
            # Wing-embedded VTOL lift fans + twin aft thruster nacelles
            bm_torus(bm, 0.24, 0.045, maj_segs=20, min_segs=8, loc=(sx * 0.78, 0.20, 0.02))
            for b in range(6):
                a = (b / 6) * math.tau
                bm_box(bm, 0.42, 0.035, 0.02, loc=(sx * 0.78, 0.20, 0.02), rot=(0.25, 0, a))
            bm_cyl(bm, 0.14, 0.18, 0.42, segs=14, loc=(sx * 0.26, 0.92, 0.04), rot=(math.pi / 2, 0, 0))
        return [make_obj("vtol", bm)]

    def tail():
        bm = bmesh.new()
        for sx in (-1, 1):
            bm_box(bm, 0.05, 0.44, 0.46, loc=(sx * 0.34, 0.76, 0.26), rot=(-0.35, sx * 0.35, 0))
        return [make_obj("tail", bm)]

    return {
        "id": "quinjet", "name": "Stark Quinjet", "code": "AV-7 VTOL", "category": "AERO",
        "parts": [
            build_part("fuselage", "Stealth Chined Fuselage", "#38bdf8", [0, 0, 0], [0, 0.15, 0.92], fuselage),
            build_part("canopy", "Tactical Cockpit Canopy", "#e0f2fe", [0, 0, 0], [0, 0.92, 0.45], canopy),
            build_part("wings", "Swept Delta Wings", "#60a5fa", [0, 0, 0], [0, -0.78, -0.15], wings),
            build_part("vtol", "VTOL Turbines & Jets", "#f472b6", [0, 0, 0], [0.95, 0.55, -0.35], vtol),
            build_part("tail", "Twin V-Tail Stabilizers", "#a78bfa", [0, 0, 0], [-0.82, 0.78, -0.95], tail),
        ],
    }


# ==============================================================================
# 8. QUANTUM PORTAL GATE (CHEVRON-07) — Monumental Stargate + 9 Chevrons + Vortex
# ==============================================================================
def model_portal_gate():
    def outer():
        bm = bmesh.new()
        bm_torus(bm, 1.02, 0.11, maj_segs=36, min_segs=10, loc=(0, 0, 0.08), rot=(math.pi / 2, 0, 0))
        return [make_obj("outer", bm)]

    def chevrons():
        bm = bmesh.new()
        for i in range(9):
            a = (i / 9) * math.tau + math.pi / 2
            x, z = math.cos(a) * 1.04, 0.08 + math.sin(a) * 1.04
            bm_box(bm, 0.18, 0.28, 0.22, loc=(x, 0, z), rot=(0, -a, 0))
            bm_box(bm, 0.12, 0.32, 0.10, loc=(math.cos(a) * 0.94, 0, 0.08 + math.sin(a) * 0.94), rot=(0, -a, 0))
        return [make_obj("chevrons", bm)]

    def glyphs():
        bm = bmesh.new()
        bm_torus(bm, 0.84, 0.055, maj_segs=36, min_segs=8, loc=(0, 0, 0.08), rot=(math.pi / 2, 0, 0))
        for i in range(24):
            a = (i / 24) * math.tau
            bm_box(bm, 0.04, 0.14, 0.06, loc=(math.cos(a) * 0.84, 0, 0.08 + math.sin(a) * 0.84), rot=(0, -a, 0))
        return [make_obj("glyphs", bm)]

    def vortex():
        bm = bmesh.new()
        # Rippling dimensional event horizon surface
        rings = 6
        segs = 24
        grid = []
        for ir in range(1, rings + 1):
            r = (ir / rings) * 0.78
            y = math.sin(ir * 1.45) * 0.12 * (1.0 - ir / (rings + 1))
            row = []
            for s in range(segs):
                a = (s / segs) * math.tau
                row.append(bm.verts.new((math.cos(a) * r, y, 0.08 + math.sin(a) * r)))
            grid.append(row)
        center = bm.verts.new((0, 0.14, 0.08))
        for s in range(segs):
            ns = (s + 1) % segs
            bm.faces.new((center, grid[0][s], grid[0][ns]))
        for ir in range(len(grid) - 1):
            for s in range(segs):
                ns = (s + 1) % segs
                bm.faces.new((grid[ir][s], grid[ir+1][s], grid[ir+1][ns], grid[ir][ns]))
        return [make_obj("vortex", bm)]

    def pedestal():
        bm = bmesh.new()
        bm_box(bm, 1.56, 0.64, 0.20, loc=(0, 0, -0.94))
        bm_box(bm, 0.78, 1.12, 0.12, loc=(0, -0.26, -0.82), rot=(0.14, 0, 0))
        for sx in (-1, 1):
            bm_box(bm, 0.24, 0.42, 0.36, loc=(sx * 0.64, 0, -0.78), rot=(0, sx * -0.35, 0))
        obj = make_obj("pedestal", bm)
        add_bevel(obj, 0.02, 1)
        return [obj]

    return {
        "id": "portal-gate", "name": "Quantum Portal Gate", "code": "CHEVRON-07", "category": "QUANTUM",
        "parts": [
            build_part("outer", "Monumental Outer Ring", "#38bdf8", [0, 0, 0], [0, 0.85, 0], outer),
            build_part("chevrons", "9x Locking Chevrons", "#fbbf24", [0, 0, 0], [-0.95, 0.42, 0.35], chevrons),
            build_part("glyphs", "Rotating Glyph Track", "#a78bfa", [0, 0, 0], [0.95, 0.15, 0.4], glyphs),
            build_part("vortex", "Event Horizon Vortex", "#f472b6", [0, 0, 0], [0, 0.12, 1.08], vortex),
            build_part("pedestal", "Gravitic Boarding Ramp", "#22d3ee", [0, 0, 0], [0, -1.15, 0], pedestal),
        ],
    }


# ==============================================================================
# 9. NEURALINK BCI IMPLANT (N1-CORTEX) — Precision Surgical Capsule + 24 Neural Threads
# ==============================================================================
def model_neural_implant():
    def housing():
        bm = bmesh.new()
        bm_cyl(bm, 0.74, 0.78, 0.16, segs=28, loc=(0, 0, 0.24))
        bm_torus(bm, 0.78, 0.055, maj_segs=28, min_segs=8, loc=(0, 0, 0.30))
        bm_sphere(bm, 0.72, 0.72, 0.24, u=22, v=10, loc=(0, 0, 0.32))
        return [make_obj("housing", bm)]

    def wafer():
        bm = bmesh.new()
        bm_cyl(bm, 0.62, 0.62, 0.09, segs=24, loc=(0, 0, 0.10))
        bm_box(bm, 0.48, 0.48, 0.08, loc=(0, 0, 0.17))
        for k in range(-3, 4):
            bm_box(bm, 0.44, 0.025, 0.05, loc=(0, k * 0.065, 0.22))
        return [make_obj("wafer", bm)]

    def transceiver():
        bm = bmesh.new()
        bm_torus(bm, 0.44, 0.032, maj_segs=28, min_segs=8, loc=(0, 0, 0.46))
        bm_sphere(bm, 0.22, 0.22, 0.16, u=16, v=8, loc=(0, 0, 0.48))
        return [make_obj("transceiver", bm)]

    def threads():
        bm = bmesh.new()
        # 20 gracefully curving 3D micro-electrode neural threads fanning downward
        for i in range(20):
            a = (i / 20) * math.tau
            r0 = 0.16 + (i % 3) * 0.14
            pts = []
            for s in range(7):
                t = s / 6.0
                r = r0 + t * 0.24 + math.sin(t * 4.0 + i) * 0.04
                ang = a + t * 0.35
                z = 0.08 - t * 0.96
                pts.append((math.cos(ang) * r, math.sin(ang) * r, z))
            bm_tube_curve(bm, pts, radius=0.016, segs=6)
        return [make_obj("threads", bm)]

    def halo():
        bm = bmesh.new()
        bm_torus(bm, 1.02, 0.028, maj_segs=32, min_segs=8, loc=(0, 0, 0.22))
        for i in range(4):
            a = (i / 4) * math.tau
            bm_box(bm, 0.22, 0.08, 0.12, loc=(math.cos(a) * 0.96, math.sin(a) * 0.96, 0.22), rot=(0, 0, a))
        return [make_obj("halo", bm)]

    return {
        "id": "neural-implant", "name": "Neuralink BCI Chip", "code": "N1-CORTEX", "category": "BIO-TECH",
        "parts": [
            build_part("housing", "Titanium Cranial Dome", "#94a3b8", [0, 0, 0], [0, 0.92, 0], housing),
            build_part("wafer", "Neural ASIC Silicon Stack", "#38bdf8", [0, 0, 0], [0.85, 0.32, 0.35], wafer),
            build_part("transceiver", "Optical Telemetry Core", "#f472b6", [0, 0, 0], [0, 1.25, 0.45], transceiver),
            build_part("threads", "64-Ch Neural Threads", "#fbbf24", [0, 0, 0], [0, -0.95, 0], threads),
            build_part("halo", "Stereotaxic Lock Ring", "#a78bfa", [0, 0, 0], [-0.95, 0.15, -0.25], halo),
        ],
    }


# ==============================================================================
# 10. STARK REPULSOR HOVER-CYCLE (MK-III LIGHTCYCLE) — Aero Fairing + Hubless Wheels
# ==============================================================================
def model_hover_cycle():
    def chassis():
        bm = bmesh.new()
        # Sleek aggressive Tron/Stark monocoque fairing along X axis (front +X)
        sections = [
            (-1.05, 0.14, 0.10, 0.16),
            (-0.55, 0.24, 0.18, 0.10),
            ( 0.05, 0.30, 0.26, 0.14),
            ( 0.58, 0.26, 0.24, 0.24),
            ( 1.05, 0.12, 0.12, 0.12),
        ]
        rings = []
        for sx, hy, hz, zc in sections:
            pts = [(sx, -hy, zc), (sx, -hy * 0.55, zc + hz), (sx, hy * 0.55, zc + hz), (sx, hy, zc), (sx, hy * 0.6, zc - hz * 0.7), (sx, -hy * 0.6, zc - hz * 0.7)]
            rings.append([bm.verts.new(p) for p in pts])
        for i in range(len(rings) - 1):
            for j in range(6):
                nj = (j + 1) % 6
                bm.faces.new((rings[i][j], rings[i][nj], rings[i+1][nj], rings[i+1][j]))
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
        return [make_obj("chassis", bm)]

    def front_wheel():
        bm = bmesh.new()
        # Massive hubless Tron/Stark glowing repulsor wheel
        bm_torus(bm, 0.44, 0.11, maj_segs=28, min_segs=10, loc=(0.86, 0, -0.22), rot=(math.pi / 2, 0, 0))
        bm_torus(bm, 0.34, 0.032, maj_segs=24, min_segs=8, loc=(0.86, 0, -0.22), rot=(math.pi / 2, 0, 0))
        for sy in (-0.15, 0.15):
            bm_box(bm, 0.38, 0.05, 0.10, loc=(0.64, sy, 0.02), rot=(0, 0.65, 0))
        return [make_obj("front_wheel", bm)]

    def rear_wheel():
        bm = bmesh.new()
        bm_torus(bm, 0.46, 0.135, maj_segs=28, min_segs=10, loc=(-0.84, 0, -0.22), rot=(math.pi / 2, 0, 0))
        bm_torus(bm, 0.34, 0.035, maj_segs=24, min_segs=8, loc=(-0.84, 0, -0.22), rot=(math.pi / 2, 0, 0))
        for sy in (-0.18, 0.18):
            bm_box(bm, 0.46, 0.06, 0.10, loc=(-0.56, sy, -0.14), rot=(0, -0.2, 0))
        return [make_obj("rear_wheel", bm)]

    def cockpit():
        bm = bmesh.new()
        bm_sphere(bm, 0.32, 0.20, 0.16, u=12, v=6, loc=(0.48, 0, 0.42), rot=(0, 0.4, 0))
        bm_cyl(bm, 0.028, 0.028, 0.78, segs=10, loc=(0.44, 0, 0.42), rot=(math.pi / 2, 0, 0))
        bm_box(bm, 0.46, 0.24, 0.08, loc=(-0.20, 0, 0.34), rot=(0, -0.14, 0))
        return [make_obj("cockpit", bm)]

    def thrusters():
        bm = bmesh.new()
        for sy in (-0.22, 0.22):
            bm_cyl(bm, 0.13, 0.09, 0.44, segs=14, loc=(-0.78, sy, 0.16), rot=(0, math.pi / 2, 0))
            bm_torus(bm, 0.12, 0.025, maj_segs=16, min_segs=6, loc=(-1.02, sy, 0.16), rot=(0, math.pi / 2, 0))
        return [make_obj("thrusters", bm)]

    return {
        "id": "hover-cycle", "name": "Stark Repulsor Bike", "code": "MK-III CYCLE", "category": "AERO",
        "parts": [
            build_part("chassis", "Aero Monocoque Cowl", "#38bdf8", [0, 0, 0], [0, 0.78, 0], chassis),
            build_part("front-wheel", "Front Hubless Repulsor", "#22d3ee", [0, 0, 0], [1.28, -0.35, 0.2], front_wheel),
            build_part("rear-wheel", "Rear Hubless Repulsor", "#22d3ee", [0, 0, 0], [-1.28, -0.35, -0.2], rear_wheel),
            build_part("cockpit", "HUD Visor & Controls", "#fbbf24", [0, 0, 0], [0.55, 1.05, 0.25], cockpit),
            build_part("thrusters", "Twin Ion Afterburners", "#f472b6", [0, 0, 0], [-1.15, 0.65, 0], thrusters),
        ],
    }


def main():
    builders = [
        model_ironman_helmet,
        model_arc_reactor,
        model_time_machine,
        model_repulsor_gauntlet,
        model_chest_armor,
        model_plasma_blade,
        model_quinjet,
        model_portal_gate,
        model_neural_implant,
        model_hover_cycle,
    ]
    models = []
    total_tris = 0
    for fn in builders:
        m = fn()
        mtris = sum(p["nt"] for p in m["parts"])
        total_tris += mtris
        print(f"Sculpted {m['name']} ({m['code']}): {len(m['parts'])} parts, {mtris} tris")
        models.append(m)

    os.makedirs(os.path.dirname(OUT_TS), exist_ok=True)
    with open(OUT_TS, "w", encoding="utf-8") as f:
        f.write("/* Auto-generated by Blender 4.3 (scripts/build_holo_models.py). Quantized Int16 vertices (scale=8000) + Uint16 indices. */\n")
        f.write("export type BakedPart = { id: string; name: string; color: string; home: [number, number, number]; exploded: [number, number, number]; v: string; i: string; nv: number; nt: number };\n")
        f.write("export type BakedModel = { id: string; name: string; code: string; category: string; parts: BakedPart[] };\n")
        f.write("export const HOLO_VERTEX_SCALE = 8000;\n")
        f.write("export const BAKED_HOLO_MODELS: BakedModel[] = ")
        json.dump(models, f, separators=(",", ":"))
        f.write(";\n")
    kb = os.path.getsize(OUT_TS) / 1024
    print(f"Wrote {OUT_TS} ({kb:.1f} KB, {total_tris} total triangles across {len(models)} models)")


if __name__ == "__main__":
    main()
