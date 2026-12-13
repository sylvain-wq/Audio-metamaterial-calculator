# Audio Metamaterial Calculator

**Explore designs for 3D-printed broadband acoustic metamaterial absorbers in your browser.**

Enter absorber face dimensions and a frequency band to explore an array of
quarter-wave channels opening into the air inside a loudspeaker enclosure.
Its calculated absorption is an ideal normal-incidence panel approximation,
not the response of the enclosure or driver. Experimental STL and STEP exports
are available only for eligible single-layer circular layouts.

The default **monolithic prototype** searches a limited set of channel widths
and counts for the shallowest routed design meeting ideal mean absorption
0.9. If none meets the target, it shows the best acoustic candidate found
with a warning. The 2D and 3D views show schematic paths, not a CAD solid.
Monolithic STL/STEP export is disabled.

With the monolithic prototype switched off, when the design estimates multiple layers, the 3D view first shows experimental
channel centrelines, then constructs three separable CAD sections when possible.
These sections are not validated for fabrication.
Their candidate depth differs from the original layer-count estimate. The 2D
view still shows the single-layer spiral preview; multilayer STL/STEP export is disabled.
Neither these previews nor the exports have been
validated for fabrication or for agreement with the acoustic predictions.
Square and rectangular faces are experimental: the 2D preview uses an
inscribed spiral rather than filling the corners, and export for these shapes
is disabled.

Built for the DIY audio community. No server or build step is needed: the
calculator and STEP engine are local static files. The interface is styled and behaves like the
[JMLC horn calculator](https://github.com/sylvain-wq/JMLC-horn-calculator)
(AudioAtrium branding, configurator on the left, results on the right,
bilingual French/English interface).

![Maze preview](docs/screenshot-maze.png)

## Features

- **JMLC-calculator-style interface**: configurator on the left, results on
  the right, automatic recomputation when parameters change, and a
  French/English language toggle covering the whole UI including dynamic
  results and warnings. Set the frequency band with sliders or precise
  numeric inputs. The shared logarithmic slider covers 50 Hz–20 kHz; the
  lower and upper limits can also be entered numerically.
- **Length units**: switch dimensions and the 2D annotations between
  millimetres and inches without changing the physical design. STL coordinates
  and STEP units remain millimetres regardless of the display unit.
- **Parallel acoustic optimization**: enabled by default, using up to four
  local Web Workers where the browser provides multiple logical processors.
  Disable it to run sequentially. Fixed channel widths use one worker;
  performance depends on the device. CAD construction and export use their
  own worker and are not accelerated by this setting.
- **Three result views**: predicted absorption curve, 2D maze preview, and
  an **interactive 3D view** (orbit/zoom/pan) with a **construction cutaway
  slider**. In the monolithic prototype the 2D view shows the first level,
  the 3D view shows the wireframe envelope and channel centrelines, and a
  checkbox isolates the longest path. With the prototype switched off,
  the slider slices through the layers — pierced face plate, channel
  maze, bottom plate — to look inside the part. Use the layer checkboxes to
  show or hide each layer independently of the cutaway slider. A separate
  slider separates or reassembles the displayed elements; this is a view-only
  effect and does not change the exported STL.
  The 2D view also shows face dimensions and a side diagram with the actual
  preview thicknesses; its horizontal and vertical scales are independent.
- **Enclosure absorber**: channels open directly into the enclosure.
  Their total opening fraction is `N × width² / face area`; the face can be
  circular, square or rectangular, up to 1,000 mm per side or diameter.
  This supports a 609.6 mm (24 inch) face, but the nominal driver diameter
  is not automatically the absorber size. Allow for cone travel and ventilation.
- **First-principles physics**, not curve fitting:
  - visco-thermal losses in square channels (Stinson 1991 modal model,
    semi-analytic form),
  - quarter-wave resonators with radiation end corrections,
  - parallel-array surface impedance and normal-incidence absorption,
  - log-spaced resonance tuning (Yang, Chen, Fu & Sheng, *Optimal
    sound-absorbing structures*, Mater. Horiz. 4, 673, 2017),
  - a **causality estimate** for a flat target absorption under the ideal
    panel assumptions, using `B_eff/B_0 = 1/0.8`, is shown as a warning,
    not as a proven minimum for an actual loudspeaker enclosure.
  Predictions above 12 kHz are extrapolations, not experimentally validated.
  The model omits diffraction, junctions and higher-order transverse modes;
  warnings appear when the ideal square-channel transverse cutoff is reached.
- **FDM-aware**: minimum printable channel width, wall thickness, bed and
  height limits, and a loss factor accounting for print roughness
  (roughness *adds* useful acoustic resistance). Printer constraints are
  optional and disabled by default; enable them in the collapsed settings.
  Without them, the original automatic search uses 1–6 mm in 0.5 mm steps.
  The monolithic prototype tests widths of 4, 6 and 8 mm and counts from
  1 to 256 in powers of two, or the user's fixed channel width.
  The calculation has a numerical limit of 1,000 channels, with or without
  printer constraints. Wall and plate thicknesses still use geometric assumptions
  of 0.8 mm and 1.2 mm, respectively.
- **Spiral maze folding** with per-channel mouths, rendered live and
  exported as binary STL or STEP when the current circular single-layer layout
  is complete and no mouth overlaps another mouth or channel. These checks do
  not establish channel connectivity or validate the acoustic model.
  STEP offers the assembled three solids (not fused), or each
  of the three elements individually. It uses OpenCascade locally and extrudes
  the same polygonal contours as the preview, not the STL mesh. The disc edge
  and curved channels are approximated by straight segments.
- **Experimental 3D routing preview** for designs estimated to need more
  than one layer. It reserves a separate footprint for each channel and shows
  orthogonal centrelines at the target lengths. It tries up to four columns per
  channel, reducing that count when necessary at the cost of greater depth.
  Three experimental CAD sections are generated in a local worker when the 3D
  view is opened and can be separated in the viewer. They are not manufacturing
  geometry. This alternate layout is not the 2D spiral, is not included in
  STL/STEP export and is not validated acoustically. It may be unavailable if
  the face is too small.

## Quick start

Open `index.html` in a recent browser. STEP generation runs in a browser
worker on your computer, including when opened from `file://`; geometry is not
sent to a service. The bundled engine loads on first export and adds roughly
29 MB to the application. It needs WebAssembly SIMD, tail calls and exception
handling. Large exports may take minutes and produce large files. If the
browser is unsupported, the interface reports an error.

To regenerate the bundled engine after changes to its worker or dependencies:

```bash
npm install
npm run vendor:cad
```

After changing `js/engine.js`, `js/generator.js`, `js/stacked-routing.js`,
`js/monolith-optimizer.js` or `js/design-worker.js`, regenerate the local
optimization worker with `npm run vendor:design`.
It is bundled so parallel calculation also works when opening `index.html`
directly without a local server.

For the automated tests (Node.js):

```bash
node test/test.js          # physics parity vs the Python reference engine
node test/test_design_worker.js # parallel optimization worker protocol and parity
node test/test_layout.js   # folding + STL integrity
node test/test_viewer.js   # 3D layer visibility and rebuilds
node test/test_units.js    # length conversion, boundaries and precision
node test/test_route3d.js  # experimental centreline length and isolation
node test/test_stacked_routing.js # separate multilayer routing prototype
node test/test_stacked_solid.js # small experimental monolithic CAD sample
node test/test_monolith_optimizer.js # bounded depth/absorption search
node test/test_step.js     # STEP guards, solids, volumes and round-trip (npm install required)
```

`js/stacked-routing.js` is a research prototype used by the optional monolithic
interface. It assigns each channel an isolated footprint and folds its
centreline across successive levels in a single block. It searches a limited
grid of footprints, so it does not prove a minimum thickness. A small CAD test
checks one monolithic solid and open bends; this does not establish FDM
printability, sealed channels, or acoustic behavior. Its geometry and acoustic
trade-offs and printability must be validated before enabling exports.
`js/monolith-optimizer.js` searches supplied channel-width and count candidates
for the shallowest routed design meeting a normal-incidence absorption target.
If none meets it, the search reports no feasible result and the best attempt.
It is a prototype, not an exhaustive optimizer; no target-meeting candidate in
the sampled grid does not prove that no solution exists.

## Validation

The physics engine is a line-by-line port of a Python research prototype
that was validated against published measurements:

| Reference | Check | Result |
|---|---|---|
| Cai, Guo, Hu & Yang, APL 105, 121901 (2014) | critical-coupling tube radius (cell R = 30 mm, 400 Hz) | 4.82 mm vs 4.85 mm published (0.6 %) |
| Gao et al., Sci. Rep. 10, 10705 (2020) | peak frequencies of 4 folded channels | within 4 % of measured peaks |
| Yang et al., Mater. Horiz. 4, 673 (2017) | 16-channel panel: empty-tube valleys 50–80 %, foam-damped mean > 0.9, causal d_min | reproduced |

The low-level JavaScript acoustic calculations are checked against the
historical Python reference data in `test/reference.json` (relative error
below 0.01% on the tested absorption values). The current face-based
optimizer differs from the historical Python generator and is not validated
against enclosure measurements.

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
5. A flat-target causal estimate is computed for the ideal panel under
   an assumed effective bulk modulus; it is not an enclosure simulation.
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
js/generator.js       face-based enclosure absorber designer
js/design-worker.js   local acoustic optimization worker
js/stacked-routing.js experimental folded monolithic channel routing
js/monolith-optimizer.js bounded depth and absorption search
js/layout.js          spiral maze folding
js/route3d.js         experimental isolated 3D channel centrelines
js/stl.js             triangulation (earcut) + binary STL writer
js/export-validation.js shared geometry export restrictions
js/step.js            OpenCascade STEP construction from layout contours
js/step-worker.js     local background STEP generation (bundled by vendor:cad)
js/viewer3d.js        three.js viewer with construction cutaway slider
js/i18n.js            French/English toggle (tr() + text-node walker)
js/units.js           length field conversion and precision preservation
js/app.js             UI glue, auto-update, tabs, charts, canvas preview
js/mouse.js           keep an eye out for little green mice…
vendor/               earcut (ISC), three.js r128 (MIT) — see *.LICENSE.txt
tools/                build script for the locally bundled STEP engine
test/                 Node parity & integrity tests + Python reference data
python/               historical research prototype (not the current optimizer)
```

## Printing notes

- PLA or PETG, layer height ≤ 0.2 mm (taller layers leak between beads
  and kill the resonator Q), 2-perimeter walls, 100 % infill not needed
  if walls are solid.
- Print roughness is not a defect here: it adds acoustic resistance.
  Start with the default loss factor 1.5 and calibrate against your
  printer with measurements if you can.
- The exported part contains three stacked coplanar solids (bottom plate,
  channel layer, pierced face plate). Slicer merging and channel connectivity
  have not been verified; inspect and validate before attempting a print.
- STEP's assembled option likewise contains three touching, unfused solids;
  separate exports retain their original positions. Neither option implements
  multilayer channel routing or validates acoustic performance.
- `occt-wasm` and its bundled OpenCascade carry the licenses and source notices
  included under `vendor/occt-*`; OpenCascade is LGPL-2.1-only with the
  OCCT exception.

## Roadmap

- Validate multilayer geometry and its acoustic behavior before enabling export.
- Validate square and rectangular layouts and exports.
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
