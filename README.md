# Audio Metamaterial Calculator

**Explore designs for 3D-printed broadband acoustic metamaterial absorbers in your browser.**

Enter absorber face dimensions and a frequency band or custom frequency targets to explore an array of
quarter-wave channels opening into the air inside a loudspeaker enclosure.
Its calculated absorption is an ideal normal-incidence panel approximation,
not the response of the enclosure or driver. The diffusion tool is a placeholder
for future work and does not perform a simulation.

**[Open the calculator](https://sylvain-wq.github.io/Audio-metamaterial-calculator/)**

## Recent developments

- Circular, square and rectangular plate assemblies, up to 24 inches per
  square or rectangular side, with automatic or feasibility-filtered manual channel widths.
- Up to ten custom frequency targets with adjustable Q and bandwidth; the graph
  distinguishes the illustrative red targets from the calculated green response.
- Adaptive asymmetric alignment pins, depth-limited sockets, and automatic
  omission of the rear cap when the last channel plate closes the stack.
- Individual plate STL downloads and a cancellable ZIP export containing
  individual STEP parts and a pin model named with the required quantity.

The **assembled-plate absorption prototype** supports circular, square and
rectangular faces. Square and rectangular sides are limited to 609.6 mm
(24 inches), including the raised marks. The print bed needs enough additional
clearance for the chosen slicer and printer. The prototype searches a limited set of widths and channel counts, and optionally
rejects stacks above the entered assembly-depth limit. Isolated folded paths
run through separately printed plates; the panel absorption curve uses their
actual routed centreline lengths. If no candidate reaches the 0.9 ideal-panel
target, the best tested candidate within the depth limit is shown instead.
Neither this search nor the selected depth is globally optimal.

Download each numbered plate individually as STL, print it flat with the
grooves upwards, and, if a separate rear cap is present, print it with its
solid face on the bed.
Assemble in order, flipping even-numbered channel plates around their X axis
and flipping the cap, if present, regardless of its number. Match the raised arrows and
numbers on the rim. Each joint has at least three asymmetric sockets for separate
3 mm diameter, 4 mm long pins (not supplied). The STEP ZIP includes one
nominal pin model whose filename gives the total number to print, for example
`pion-12-to-be-printed.step`. The nominal socket
diameter is 3.4 mm, a 0.4 mm diametral clearance; calibrate the fit for the
printer and PLA or PETG before producing the full stack. The number of pins
increases with plate size to keep adjacent positions at most 100 mm apart
along the outer contour; the interface shows the count per joint and total.
Their asymmetric arrangement is checked against rotated and reflected fits
within nominal clearance. Every mating face has a 2.1 mm deep blind socket,
so a 4 mm pin is limited to 1.9–2.1 mm engagement in each side when the
plates meet. The 0.2 mm total axial play means it is not precisely
self-centering. Interior plates retain at least 0.6 mm between opposed sockets
and therefore require at least 4.8 mm overall thickness; end plates and the
cap have only one socket per pin. The front still has acoustic inlet holes.
Socket fit, bridging over the downward-facing sockets and the thin web must be
tested on the actual printer; the nominal dimensions are not a guarantee of
strength or airtightness.
When the final channel plate already has a closed rear face, the separate cap
and its joint are omitted; otherwise a cap adds at least 4 mm to the depth.
The 3D view shows the pins at the interfaces;
they move with the lower plate in the exploded view. Glue and seal the interfaces
and pin holes without obstructing the channels. Inspect all layers in the slicer, check
printer fit and assembly tolerances, including the raised rim marks, and verify clearance and ventilation
around the driver. Parts and airtightness have not been print-tested. The 3D
view builds the plate CAD meshes in a worker and shows an assembled or exploded
stack; schematic centrelines and a plate-by-plate progress indicator remain visible
while it builds. The indicated outer
envelope volume is not the displaced or effective acoustic volume.
The model does not include bends, layer connections, leaks or the enclosure.
The default example uses a 220 mm face, 800–1,600 Hz, 1.6 mm walls, 2 mm bases,
a 305 mm bed and no depth limit. It yields six plates at 54 mm total depth.
Its ideal panel absorption is not a
predicted speaker-box response, and the outer envelope occupies cabinet space.

The monolithic prototype and the earlier spiral and section exporters remain
in the codebase for research but are not exposed by the current interface.
The separate [two-disc prototype](prototypes/deux-disques-350hz/LISEZ-MOI.txt)
provides a single-path test part, not a broadband absorber. It uses integrated
pins and is different from the current application's separate-pin design.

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
- **Custom peak targets**: choose the peak mode, click the graph to add up to
  ten targets and drag their numbered markers horizontally. Frequency, Q and
  bandwidth can also be edited with keyboard-accessible numeric fields;
  Q = centre frequency / bandwidth in Hz. Red curves are illustrative target
  peaks with a height of 1 and a half-height width of frequency / Q; green
  is the calculated panel response. The red shapes are guides, not curves
  imposed on the search. Click height is ignored. The search favors all requested
  windows without penalizing absorption outside them; reported centre and mean
  absorption use the routed lengths. Requested Q describes the target window,
  not a guaranteed Q or shape of the resulting resonance. The search is
  bounded, and real performance requires measurement.
- **Length units**: switch dimensions and the 2D annotations between
  millimetres and inches without changing the physical design. STL coordinates
  remain millimetres regardless of the display unit.
- **Parallel acoustic optimization**: enabled by default, using up to four
  local Web Workers where the browser provides multiple logical processors.
  Disable it to run sequentially. Fixed channel widths use one worker;
  performance depends on the device. CAD construction and export use their
  own worker and are not accelerated by this setting.
- **Three result views**: predicted absorption curve, 2D maze preview, and
  an **interactive 3D view** (orbit/zoom/pan) with a **construction cutaway
  slider**. The 2D view displays either face of a selected plate using its CAD
  mesh in assembled orientation, with the selection linked to STL export.
  It shows the nominal face dimensions, selected plate or cap thickness, and
  total assembled depth in the chosen length unit. Check raised marks in the slicer.
  The 3D view defaults to the actual plate solids and their alignment pins; its
  view selector also offers schematic theoretical channel centrelines. A separate
  slider separates or reassembles the plates without changing the exported STL.
- **Enclosure absorber**: channels open directly into the enclosure.
  Their total opening fraction is `N × width² / face area`; the face can be
  circular, up to 1,000 mm in diameter, or square or rectangular, up to
  609.6 mm per side.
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
  as an uncalibrated sensitivity parameter. More loss does not necessarily
  improve absorption. Printer constraints are
  enabled by default and can be changed or disabled in the collapsed settings.
  The disc prototype tests widths of 4, 6 and 8 mm and counts from 1 to 256
  in powers of two by default. Manual mode offers only 0.5 mm increments from
  1 to 8 mm for which the current routing search finds a candidate within the
  maximum depth and checks the minimum thickness needed for blind alignment
  sockets (4.8 mm for a plate with sockets on both sides).
  With printer constraints enabled it also checks minimum channel width and
  print-bed size, including raised marks.
  Some intermediate widths may be unavailable. These checks do not prove
  printability or acoustic performance. When constraints are
  disabled, the geometric assumptions are 0.8 mm walls and 1.2 mm plates.
- **Disc exports**: download a selected numbered plate as STL, or download a
  compressed ZIP containing one STEP file per plate (including the cap when
  present) and one nominal 3 × 4 mm pin model. Plate STEP files have the
  same print orientation as their STL counterparts; duplicate the pin model
  for the total number stated in its filename. The local OpenCascade worker reports
  progress and can be cancelled. Geometry is not sent to a service. Inspect
  the parts in CAD and the slicer; physical validation remains necessary.

## Quick start

Open `index.html` in a recent browser. CAD generation runs in a browser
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
`js/monolith-optimizer.js`, `js/disc-stack-spec.js`, `js/disc-stack-routing.js`
or `js/design-worker.js`, regenerate the local
optimization worker with `npm run vendor:design`.
It is bundled so parallel calculation also works when opening `index.html`
directly without a local server. Changes to `js/disc-stack-spec.js`,
`js/disc-stack-cad.js` or `js/step-worker.js` also require
`npm run vendor:cad`.
When publishing, increment the query-string version in `index.html` for each
changed browser asset. The dynamically loaded CAD worker URL in `js/app.js`
must also be versioned when `vendor/occt-worker.js` changes, so browsers do not
mix cached code from different releases.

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
node test/test_disc_stack_routing.js # disc paths, depth and manual width constraints
node test/test_disc_stack_cad.js # disc solids, alignment pins and channel clearance
node test/test_disc_face_preview.js # worker previews and STEP ZIP protocol
node test/test_disc_face_view.js # front/rear projection and depth shading
node test/test_step.js     # STEP guards, solids, volumes and round-trip (npm install required)
```

`js/stacked-routing.js` is an earlier monolithic research prototype, not exposed
in the current interface. It assigns each channel an isolated footprint and folds its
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

The JavaScript acoustic calculations are checked against historical Python
reference data in `test/reference.json` (relative tolerance 0.01% on selected
absorption values). This checks implementation parity, not physical accuracy:
both implementations share model assumptions. The historical
`python/validation.py` contains approximate literature comparisons with
case-specific assumptions; they are not independent validation of the current
optimizer or printed geometry. No measured validation of the current assembly
or coupled loudspeaker enclosure is provided.

The [scientific validation guide](docs/VALIDATION.md) documents a reproducible
benchmark, evidence gaps, uncertainty and a proposed independent test protocol.

## How it works (short version)

1. Each channel is a rigid-backed quarter-wave resonator:
   `f_n = c₀ / 4(L_n + ΔL)`.
2. Narrow channels dissipate through visco-thermal boundary layers; the
   complex effective density and bulk modulus follow Stinson's modal
   solution for rectangular ducts.
3. Nominal tunings follow `f_n = min(f₂, f₁ · exp(2φ(n−1)/N))`;
   higher-order modes (3f, 5f…) of the long channels can contribute.
4. The array's parallel surface impedance is matched to the incident
   medium (critical coupling) and `α = 1 − |R|²` is predicted.
5. A flat-target causal estimate is computed for the ideal panel under
   an assumed effective bulk modulus; it is not an enclosure simulation.
6. Each channel is folded across separately printed plates within an isolated
   footprint. Acoustic calculations use the routed centreline length.

See [the physics notes](docs/PHYSICS.md) for the implemented equations and
[the validation guide](docs/VALIDATION.md) for the proposed review protocol.

## Project structure

```
index.html            single-page app (French source language)
css/style.css         AudioAtrium dark theme (JMLC-calculator style)
css/mouse.css         a small secret, borrowed from the JMLC calculator
js/engine.js          complex arithmetic + visco-thermal physics
js/generator.js       face-based enclosure absorber designer
js/design-worker.js   local acoustic optimization worker
js/disc-stack-spec.js shared pin and socket dimensions
js/disc-stack-routing.js disc-stack paths and bounded candidate search
js/disc-stack-cad.js  individual disc solids, pin sockets and rim marks
js/disc-face-view.js  front/rear projections of selected disc meshes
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
prototypes/           separate experimental two-disc test part
test/                 Node parity & integrity tests + Python reference data
python/               historical research prototype (not the current optimizer)
```

## Printing notes

- PLA or PETG, layer height ≤ 0.2 mm (taller layers leak between beads
  and kill the resonator Q), 2-perimeter walls, 100 % infill not needed
  if walls are solid.
- The default loss factor of 1.5 is an uncalibrated modeling assumption,
  not a measured printer property or guarantee that roughness improves
  absorption. Calibrate on separate samples and test on held-out samples.
- The current interface exports individual plates as STL, including a rear
  cap when needed, and all parts as separate STEP files in a ZIP. The pin
  model represents one of the identical alignment pins, which must be made
  separately in the indicated quantity. Inspect
  each plate's grooves and openings in the slicer before printing.
- The retained legacy STEP and three-section exporters are not available in
  the current interface.
- `occt-wasm` and its bundled OpenCascade carry the licenses and source notices
  included under `vendor/occt-*`; OpenCascade is LGPL-2.1-only with the
  OCCT exception.
- ZIP compression uses `fflate`; its MIT license is included in
  `vendor/fflate-LICENSE.txt`.

## Roadmap

- Print and leak-test the plate assembly, then measure its acoustic response.
- Model and measure bends, inter-disc transitions and enclosure coupling.
- Develop the diffusion tool and validate its physical model.
- Oblique-incidence / diffuse-field predictions.
- Carry out the proposed independent measurement protocol and publish raw data.
- Expand the existing project-card integration on [audioatrium.com](https://audioatrium.com).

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
