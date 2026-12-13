# -*- coding: utf-8 -*-
"""
Démo complète : conception type MAT -> labyrinthe -> STL + aperçu.
Vérifie aussi que les longueurs posées correspondent aux longueurs conçues
et que le maillage STL est étanche (watertight par solide).
"""

import numpy as np

from generator import design_absorber
from layout import build_mesh, layout_disc, preview_png

print("1. Conception (type MAT : conduit Ø 14 mm, disque Ø 100 mm, "
      "620-5000 Hz)")
d = design_absorber(620.0, 5000.0, mode="duct", D=100e-3,
                    duct_diameter=14e-3, loss_factor=1.5)
print(d.summary())

print("\n2. Repliement en spirale segmentée")
lay = layout_disc(d)
print(f"   piste disponible : {lay.track_length*1e2:.0f} cm, "
      f"utilisée : {lay.used_length*1e2:.0f} cm, "
      f"canaux posés : {len(lay.slots)}/{len(d.lengths)}")
for w in lay.warnings:
    print(f"   [!] {w}")

# Vérification : les aires des fentes ~ longueur x largeur
areas = np.array([s.area for s in lay.slots])
expected = np.sort(d.lengths)[::-1][:len(areas)] * d.channel_width
err = np.abs(areas - expected) / expected
print(f"   écart aire fente vs longueur x largeur : max {err.max()*100:.1f} %"
      f" (coudes de la spirale)")

print("\n3. Aperçu 2D -> labyrinthe_mat.png")
preview_png(lay, "labyrinthe_mat.png")

print("\n4. Maillage STL -> absorbeur_mat.stl")
mesh = build_mesh(lay)
print(f"   {len(mesh.vertices)} sommets, {len(mesh.faces)} faces")
print(f"   emprise : {mesh.bounds[1] - mesh.bounds[0]} mm")
bodies = mesh.split(only_watertight=False)
wt = sum(1 for b in bodies if b.is_watertight)
print(f"   solides : {len(bodies)}, étanches : {wt}")
mesh.export("absorbeur_mat.stl")
print("   exporté : absorbeur_mat.stl")
