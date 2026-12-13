# Audio Metamaterial Calculator

**Design 3D-printable broadband acoustic metamaterial absorbers in your browser.**

Enter a diameter and a frequency band — the calculator designs an array of
quarter-wave channels folded into a spiral maze (the same principle as KEF's
Metamaterial Absorption Technology), predicts its absorption curve from
first-principles visco-thermal acoustics, and exports a printable STL.

Built for the DIY audio community. No server, no build step: a plain static
web page, styled and behaving like the
[JMLC horn calculator](https://github.com/sylvain-wq/JMLC-horn-calculator)
(AudioAtrium branding, configurator on the left, results on the right,
bilingual French/English interface).

![Maze preview](docs/screenshot-maze.png)

## Features

- **JMLC-calculator-style interface**: configurator on the left, results on
  the right, automatic recomputation when parameters change, and a
  French/English language toggle covering the whole UI including dynamic
  results and warnings.
- **Three result views**: predicted absorption curve, 2D maze preview, and
  an **interactive 3D view** (orbit/zoom/pan) with a **construction cutaway
  slider** that slices through the layers — pierced face plate, channel
  maze, bottom plate — to look inside the part.
- **Two configurations**
  - *Duct-loaded disc* — an absorber terminating a duct, e.g. behind a
    tweeter or compression driver (KEF-MAT-like). Impedance is matched to
    the duct cross-section; the disc provides folding room.
  - *Normal-incidence panel* — a supercell of unique channels tiling a
    face (room or enclosure lining, after Yang et al. 2017).
- **First-principles physics**, not curve fitting:
  - visco-thermal losses in square channels (Stinson 1991 modal model,
    semi-analytic form),
  - quarter-wave resonators with radiation end corrections,
  - parallel-array surface impedance and normal-incidence absorption,
  - log-spaced resonance tuning (Yang, Chen, Fu & Sheng, *Optimal
    sound-absorbing structures*, Mater. Horiz. 4, 673, 2017),
  - the **causality limit** — the minimum thickness any passive absorber
    needs for a given band — is computed and enforced as a design guard.
- **FDM-aware**: minimum printable channel width, wall thickness, bed and
  height limits, and a loss factor accounting for print roughness
  (roughness *adds* useful acoustic resistance).
- **Spiral maze folding** with exact channel lengths and per-channel
  mouths, rendered live and exported as a watertight binary STL.

## Quick start

Open `index.html` in any modern browser. That's it.

For the automated tests (Node.js):

```bash
node test/test.js          # physics parity vs the Python reference engine
node test/test_layout.js   # folding + STL integrity (writes a sample STL)
```

## Validation

The physics engine is a line-by-line port of a Python research prototype
that was validated against published measurements:

| Reference | Check | Result |
|---|---|---|
| Cai, Guo, Hu & Yang, APL 105, 121901 (2014) | critical-coupling tube radius (cell R = 30 mm, 400 Hz) | 4.82 mm vs 4.85 mm published (0.6 %) |
| Gao et al., Sci. Rep. 10, 10705 (2020) | peak frequencies of 4 folded channels | within 4 % of measured peaks |
| Yang et al., Mater. Horiz. 4, 673 (2017) | 16-channel panel: empty-tube valleys 50–80 %, foam-damped mean > 0.9, causal d_min | reproduced |

The JavaScript port is held to the Python engine by `test/reference.json`
(relative error < 0.01 % on absorption values, identical optimizer output).

As a sanity check of the whole chain: asked for a duct-loaded disc
(Ø 14 mm duct, Ø 100 mm disc, 620–5000 Hz), the calculator converges on
**35 × 2 mm channels, ~2.4 m folded track, single ~4.4 mm layer,
predicted mean α = 0.95** — closely mirroring the real KEF MAT disc
(30 × 2 mm channels, 2 layers, 11 mm, ≈95 % reported for empty tubes).

## How it works (short version)

1. Each channel is a rigid-backed quarter-wave resonator:
   `f_n = c₀ / 4(L_n + ΔL)`.
2. Narrow channels dissipate through visco-thermal boundary layers; the
   complex effective density and bulk modulus follow Stinson's modal
   solution for rectangular ducts.
3. N resonances are log-spaced across the band,
   `f_n = f₁ · exp(2φ(n−1)/N)`; higher-order modes (3f, 5f…) of the long
   channels extend coverage upward.
4. The array's parallel surface impedance is matched to the incident
   medium (critical coupling) and `α = 1 − |R|²` is predicted.
5. Causality bounds the thickness: `d ≥ (B_eff/B₀)·|∫ln(1−A)dλ|/4π²`.
   The UI warns whenever a request is physically impossible — and
   explains the trade-off instead of silently failing.
6. Channel lengths are laid along an Archimedean spiral of pitch
   (width + wall), segmented by partition walls, each segment opening
   through the face plate.

See `docs/PHYSICS.md` for the full equations and references.

## Project structure

```
index.html            single-page app (French source language)
css/style.css         AudioAtrium dark theme (JMLC-calculator style)
css/mouse.css         a small secret, borrowed from the JMLC calculator
js/engine.js          complex arithmetic + visco-thermal physics
js/generator.js       parametric designer (duct / panel modes)
js/layout.js          spiral maze folding
js/stl.js             triangulation (earcut) + binary STL writer
js/viewer3d.js        three.js viewer with construction cutaway slider
js/i18n.js            French/English toggle (tr() + text-node walker)
js/app.js             UI glue, auto-update, tabs, charts, canvas preview
js/mouse.js           keep an eye out for little green mice…
vendor/               earcut (ISC), three.js r128 (MIT) — see *.LICENSE.txt
test/                 Node parity & integrity tests + Python reference data
python/               original research prototype (reference engine)
```

## Printing notes

- PLA or PETG, layer height ≤ 0.2 mm (taller layers leak between beads
  and kill the resonator Q), 2-perimeter walls, 100 % infill not needed
  if walls are solid.
- Print roughness is not a defect here: it adds acoustic resistance.
  Start with the default loss factor 1.5 and calibrate against your
  printer with measurements if you can.
- The exported part is three stacked coplanar solids (bottom plate,
  channel layer, pierced face plate); all common slicers merge them.

## Roadmap

- STL export for the normal-incidence panel (serpentine supercell).
- Multi-layer stacking with vertical feed shafts for low frequencies.
- Oblique-incidence / diffuse-field predictions.
- A measurement guide (DIY impedance tube, ISO 10534-2).
- Integration into [audioatrium.com](https://audioatrium.com).

## References

- M. R. Stinson, "The propagation of plane sound waves in narrow and wide
  circular tubes, and generalization to uniform tubes of arbitrary
  cross-sectional shape", *J. Acoust. Soc. Am.* 89, 550 (1991).
- M. Yang, S. Chen, C. Fu, P. Sheng, "Optimal sound-absorbing structures",
  *Mater. Horiz.* 4, 673 (2017). [arXiv:1609.09561](https://arxiv.org/abs/1609.09561)
- X. Cai, Q. Guo, G. Hu, J. Yang, "Ultrathin low-frequency sound absorbing
  panels based on coplanar spiral tubes or coplanar Helmholtz resonators",
  *Appl. Phys. Lett.* 105, 121901 (2014).
- N. Gao et al., "Broadband thin sound absorber based on hybrid
  labyrinthine metastructures", *Sci. Rep.* 10, 10705 (2020).
- N. Jiménez, V. Romero-García, V. Pagneux, J.-P. Groby,
  "Rainbow-trapping absorbers", *Sci. Rep.* 7, 13595 (2017).
- S. Degraeve, J. Oclee-Brown, "Metamaterial Absorber for Loudspeaker
  Enclosures", AES Convention 148 (2020).
- Acoustic Metamaterials Group patent WO 2018/047153 A1.

## Disclaimer

Predictions are theoretical (normal incidence, ideal geometry). Print
tolerances, assembly gaps and material porosity shift real-world results.
This project is not affiliated with KEF or AMG; it implements the openly
published physics.

## License

MIT — see [LICENSE](LICENSE).
