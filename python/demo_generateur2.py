# -*- coding: utf-8 -*-
"""
Démonstration du générateur : trois conceptions types.

Exemple 1 — « type KEF MAT » (mode duct) : conduit Ø 14 mm, disque Ø 100 mm,
            620-5000 Hz. Référence réelle : 30 canaux de 2 mm, 11 mm
            d'épaisseur (2 couches), 99 % intégré / ~95 % tubes vides.
Exemple 2 — panneau type Yang (mode panel) : 400-4000 Hz.
Exemple 3 — panneau basse fréquence DIY (mode panel) : 250-1200 Hz.
"""

import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

from generator import design_absorber

freqs = np.linspace(100, 7000, 3000)
cases = []

print("=" * 72)
print("EXEMPLE 1 : type KEF MAT — conduit Ø 14 mm, disque Ø 100 mm, "
      "620-5000 Hz")
print("=" * 72)
d1 = design_absorber(620.0, 5000.0, mode="duct", D=100e-3,
                     duct_diameter=14e-3, loss_factor=1.5)
print(d1.summary())
cases.append(("Ex. 1 : type MAT (conduit Ø 14 mm)", d1, (620, 5000),
              "tab:blue"))

print()
print("=" * 72)
print("EXEMPLE 2 : panneau type Yang — 400-4000 Hz")
print("=" * 72)
d2 = design_absorber(400.0, 4000.0, mode="panel", D=200e-3,
                     loss_factor=1.5)
print(d2.summary())
cases.append(("Ex. 2 : panneau 400-4000 Hz", d2, (400, 4000), "tab:green"))

print()
print("=" * 72)
print("EXEMPLE 3 : panneau basse fréquence — 250-1200 Hz")
print("=" * 72)
d3 = design_absorber(250.0, 1200.0, mode="panel", D=200e-3,
                     loss_factor=1.5)
print(d3.summary())
cases.append(("Ex. 3 : panneau 250-1200 Hz", d3, (250, 1200), "tab:red"))

fig, axes = plt.subplots(len(cases), 1, figsize=(8.5, 10), sharex=True)
for ax, (title, d, (fa, fb), color) in zip(axes, cases):
    a = d.absorption(freqs)
    m = a[(freqs >= fa) & (freqs <= fb)].mean()
    print(f"\n{title} -> alpha moyen en bande = {m:.3f}")
    ax.semilogx(freqs, a, color=color)
    ax.axvspan(fa, fb, color=color, alpha=0.08)
    ax.set_title(f"{title} — {len(d.lengths)} canaux de "
                 f"{d.channel_width*1e3:.1f} mm, ~{d.thickness*1e3:.0f} mm, "
                 f"alpha moy. {m:.2f}")
    ax.set_ylabel("absorption")
    ax.set_ylim(0, 1.02)
    ax.grid(alpha=0.3, which="both")
axes[-1].set_xlabel("fréquence [Hz]")
fig.tight_layout()
fig.savefig("demo_generateur.png", dpi=130)
print("\nFigure : demo_generateur.png")
