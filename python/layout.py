# -*- coding: utf-8 -*-
"""
Repliement géométrique : disposition des canaux quart d'onde dans un disque
sous forme de spirale d'Archimède segmentée (aspect « labyrinthe » du MAT),
puis export STL imprimable et aperçu 2D.

Principe :
- une piste en spirale de pas (w + paroi) court du bord extérieur vers le
  moyeu ;
- chaque canal occupe un segment consécutif de la piste, séparé du suivant
  par une cloison ;
- la bouche de chaque canal est un trou carré (w x w) percé dans la plaque
  de face au début du segment ;
- la pièce = plaque de fond + couche de canaux + plaque de face percée.

Le STL empile trois extrusions étanches (fond, couche, face) ; les
trancheurs fusionnent les solides coplanaires sans difficulté.
"""

from dataclasses import dataclass, field

import numpy as np
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
import trimesh

from generator import Design, Printer


# ---------------------------------------------------------------------------
# Piste en spirale
# ---------------------------------------------------------------------------

def spiral_track(R_out: float, R_in: float, pitch: float,
                 pts_per_turn: int = 240) -> np.ndarray:
    """Points (x, y) d'une spirale d'Archimède du rayon R_out vers R_in,
    de pas radial donné. Renvoie un tableau [n, 2]."""
    n_turns = (R_out - R_in) / pitch
    theta_max = 2.0 * np.pi * n_turns
    n_pts = max(int(pts_per_turn * n_turns), 16)
    theta = np.linspace(0.0, theta_max, n_pts)
    r = R_out - pitch * theta / (2.0 * np.pi)
    return np.column_stack([r * np.cos(theta), r * np.sin(theta)])


def _cumlen(pts: np.ndarray) -> np.ndarray:
    seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    return np.concatenate([[0.0], np.cumsum(seg)])


def _sub_polyline(pts: np.ndarray, s: np.ndarray, s0: float,
                  s1: float) -> np.ndarray:
    """Sous-polyligne entre les abscisses curvilignes s0 et s1."""
    i0, i1 = np.searchsorted(s, [s0, s1])
    i0 = max(i0, 1)
    p0 = pts[i0 - 1] + (pts[i0] - pts[i0 - 1]) * \
        ((s0 - s[i0 - 1]) / (s[i0] - s[i0 - 1]))
    p1 = pts[i1 - 1] + (pts[i1] - pts[i1 - 1]) * \
        ((s1 - s[i1 - 1]) / (s[i1] - s[i1 - 1]))
    return np.vstack([p0, pts[i0:i1], p1])


# ---------------------------------------------------------------------------
# Disposition
# ---------------------------------------------------------------------------

@dataclass
class Layout:
    """Disposition 2D des canaux dans le disque."""
    design: Design
    R_out: float
    R_in: float
    slots: list                    # polygones shapely des canaux
    mouths: list                   # centres (x, y) des bouches
    track_length: float
    used_length: float
    warnings: list = field(default_factory=list)


def layout_disc(design: Design, printer: Printer = Printer(),
                hub_radius: float = 6e-3,
                rim: float = 1.6e-3) -> Layout:
    """Dispose les canaux du design le long d'une spirale segmentée.

    Les canaux sont placés du plus long (extérieur) au plus court (centre).
    """
    w = design.channel_width
    t = printer.wall
    pitch = w + t
    R_out = design.D / 2.0 - rim - w / 2.0   # rayon de la ligne médiane
    R_in = hub_radius + w / 2.0
    if R_out <= R_in:
        raise ValueError("disque trop petit pour la spirale")

    pts = spiral_track(R_out, R_in, pitch)
    s = _cumlen(pts)
    track = s[-1]

    lengths = np.sort(design.lengths)[::-1]   # plus long d'abord
    needed = lengths.sum() + len(lengths) * t
    warnings = []
    if needed > track:
        warnings.append(
            f"les canaux ({needed*1e2:.0f} cm avec cloisons) dépassent la "
            f"piste disponible ({track*1e2:.0f} cm) : "
            f"{int(np.searchsorted(np.cumsum(lengths + t), track))} canaux "
            f"placés seulement — augmentez D ou réduisez N")

    slots, mouths = [], []
    cursor = 0.0
    used = 0.0
    for L in lengths:
        if cursor + L > track:
            break
        sub = _sub_polyline(pts, s, cursor, cursor + L)
        slot = LineString(sub).buffer(w / 2.0, cap_style="flat",
                                      join_style="round")
        slots.append(slot)
        mouths.append(tuple(sub[0]))          # bouche au début du segment
        used += L
        cursor += L + t                        # cloison entre canaux
    return Layout(design=design, R_out=design.D / 2.0, R_in=hub_radius,
                  slots=slots, mouths=mouths, track_length=track,
                  used_length=used, warnings=warnings)


# ---------------------------------------------------------------------------
# Export STL et aperçu
# ---------------------------------------------------------------------------

def _extrude(poly, height, z0):
    mesh = trimesh.creation.extrude_polygon(poly, height)
    mesh.apply_translation([0.0, 0.0, z0])
    return mesh


def build_mesh(layout: Layout, printer: Printer = Printer()) -> trimesh.Trimesh:
    """Construit la pièce : fond plein, couche de canaux (disque moins les
    fentes), face percée des bouches. Unités : mètres -> STL en mm."""
    design = layout.design
    w = design.channel_width
    disc = Point(0.0, 0.0).buffer(design.D / 2.0, resolution=256)

    # Couche de canaux : disque moins les fentes
    slots_union = unary_union(layout.slots)
    channel_layer = disc.difference(slots_union)

    # Plaque de face : disque moins les trous de bouche (carrés w x w)
    holes = []
    for (x, y) in layout.mouths:
        h = w / 2.0
        holes.append(Polygon([(x - h, y - h), (x + h, y - h),
                              (x + h, y + h), (x - h, y + h)]))
    face_plate = disc.difference(unary_union(holes))

    parts = []
    z = 0.0
    parts.append(_extrude(disc, printer.plate, z))              # fond
    z += printer.plate
    for geom in getattr(channel_layer, "geoms", [channel_layer]):
        parts.append(_extrude(geom, w, z))                      # canaux
    z += w
    parts.append(_extrude(face_plate, printer.plate, z))        # face
    mesh = trimesh.util.concatenate(parts)
    mesh.apply_scale(1000.0)                                    # m -> mm
    return mesh


def preview_png(layout: Layout, path: str):
    """Aperçu 2D du labyrinthe (matière en gris, canaux en blanc,
    bouches en rouge)."""
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.patches import Circle

    design = layout.design
    fig, ax = plt.subplots(figsize=(7, 7))
    disc = Circle((0, 0), design.D / 2.0 * 1e3, color="0.75", zorder=0)
    ax.add_patch(disc)
    for slot in layout.slots:
        xs, ys = slot.exterior.xy
        ax.fill(np.asarray(xs) * 1e3, np.asarray(ys) * 1e3, color="white",
                zorder=1)
    for (x, y) in layout.mouths:
        ax.plot(x * 1e3, y * 1e3, "s", color="tab:red",
                ms=design.channel_width * 1e3 * 0.9, zorder=2)
    lim = design.D / 2.0 * 1e3 * 1.05
    ax.set_xlim(-lim, lim); ax.set_ylim(-lim, lim)
    ax.set_aspect("equal")
    ax.set_title(
        f"Labyrinthe Ø {design.D*1e3:.0f} mm — {len(layout.slots)} canaux "
        f"de {design.channel_width*1e3:.1f} mm\n(bouches en rouge, "
        f"piste utilisée {layout.used_length*1e2:.0f}/"
        f"{layout.track_length*1e2:.0f} cm)")
    ax.set_xlabel("mm"); ax.set_ylabel("mm")
    fig.tight_layout()
    fig.savefig(path, dpi=140)
    plt.close(fig)
