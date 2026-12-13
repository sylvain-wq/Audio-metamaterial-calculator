# Independent scientific review and validation

## Status and scope

This is an experimental **prediction**, not a demonstrated absorber
performance. The current model predicts the normal-incidence absorption of
an ideal rigid-backed panel in air; it does not predict the response of a
loudspeaker enclosure. No independent acoustic measurement of the current
plate assembly is supplied here. The following protocol is a proposal, not
evidence that any experiment has been performed or that a standard has been
met.

The [physics notes](PHYSICS.md) give the equations, conventions, air
properties and assumptions. The implementation is
[`engine.js`](../js/engine.js), [`generator.js`](../js/generator.js) and
[`disc-stack-routing.js`](../js/disc-stack-routing.js). Units are SI inside
the engine. The current assembled-plate optimizer uses the routed centreline
lengths in the one-dimensional acoustic model; it does not solve wave
propagation through the actual three-dimensional bends.

### What has and has not been checked

| Evidence | What it establishes | What it does not establish |
|---|---|---|
| `node test/test.js` and [`reference.json`](../test/reference.json) | Selected JavaScript absorption values agree with stored historical Python outputs to relative tolerance 0.01%. | The two implementations share assumptions; agreement is not an independent physics validation. The historical case B is not an example of the current UI geometry. |
| `node test/test_disc_stack_routing.js` | Selected routing, centreline-length, geometry and depth constraints are checked. | Actual channel connectivity, airtightness, printability or acoustic response. |
| [`python/validation.py`](../python/validation.py) | Historical approximate literature comparisons and internal consistency checks, with explicit per-case assumptions. | An independent reproduction of published full spectra, a validated uncertainty budget, or validation of current manufactured plates. The Gao comparison assumes zero end correction; the Yang comparison uses a different, channel-specific loss model. |
| Physical test of current assembled plates | **Not yet reported.** | Until measured, neither predicted spectral accuracy nor enclosure performance is established. |

The legacy Python script prints a summary and writes plots, but does not set a
failing exit code for failed scientific checks. Inspect its individual results
and assumptions instead of treating process exit as a validation verdict.

## Traceable model and review questions

For each frequency $f$, the implementation calculates effective duct
properties using a truncated rectangular-duct modal sum, evaluates
$k$ and specific $Z_c$, applies the empirical attenuation factor, and
computes each channel's input specific impedance:

$$Z_n=-iZ_c\cot(kL_n)+i\,2\pi f\rho_0\Delta L.$$

It adds the area-weighted admittances, computes the surface reflection
coefficient $R=(Z_s-Z_0)/(Z_s+Z_0)$ and returns
$\alpha=1-|R|^2$. See [sections 1–3 of PHYSICS.md](PHYSICS.md#1-quarter-wave-resonator)
for definitions, complex-sign convention, the actual modal sum and
end-correction expression. For band design, a finite candidate grid is
searched and the shallowest route meeting a **sampled mean** target is
selected; this is not a global optimum. Peak-mode targets specify search
windows rather than guaranteed measured Q or peak shape.

External reviewers are invited to examine in particular:

1. The modal sum, complex branches, units and its convergence over the actual
   width/frequency range, including the batch-dependent mode count.
2. The origin and applicability of the end-correction coefficients to
   square, non-periodic mouths and the use of an equivalent-area radius.
   The source cited in older code comments has not yet been verified.
3. Whether a common-pressure parallel-admittance approximation is adequate
   for the actual mouth positions, panel size and measurement fixture.
4. The empirical multiplication of only $\operatorname{Im}(k)$: its physical
   consistency and sensitivity, and whether a separately calibrated model
   of roughness, bends, transitions and leaks is needed.
5. Differences between a straight-duct centreline approximation and the
   manufactured path, including junctions, corners, dead ends, wall
   vibrations and leakage. Round corners are not represented by this model.
6. Grid density, search bias, nominal versus manufactured dimensions,
   parameter identifiability and uncertainty propagation.

Below the first transverse cutoff the plane-wave model is still an
approximation, not a validation. Above it the model cannot capture transverse
modes. The nominal square-duct cutoff is $c_0/(2w)$; the fixture itself can
have a lower cutoff. Additional assumptions include linear acoustics,
uniform air properties, rigid walls, no transmission through the backing, and
a uniform square cross-section. The open-fraction and causal-bound formulas
are idealizations; they do not prove a minimum thickness for an enclosure.

## Reproducible computational example

This benchmark describes the default circular example at source commit
`24f2f03e7d29ea2d1f59d4a4062e7825c82b6cbf` and uses only Node.js. From
the repository root, run:

```javascript
// Save as benchmark.cjs in the repository root, then run: node benchmark.cjs
const MMC = require("./js/disc-stack-routing.js");
require("./js/monolith-optimizer.js");

const options = {
  mode: "enclosure", shape: "circle",
  D: 0.22, faceWidth: 0.22, faceHeight: 0.22,
  f1: 800, f2: 1600, lossFactor: 1.5,
  enforcePrinterConstraints: true, maxStackDepth: 0,
  printer: { minChannel: 0.002, wall: 0.0016, plate: 0.002, bed: 0.305 },
};
const result = MMC.optimizeDiscStack(options, MMC.monolithWidths(options),
                                     MMC.MONOLITH_COUNTS);
const selected = result.best || result.bestAttempt;
if (!selected) throw new Error("No routable candidate.");
const { design, route } = selected;
console.log("target reached:", result.feasible);
console.log("width, count, open fraction, end correction:",
  design.channelWidth, design.lengths.length, design.phiTotal, design.endCorrection);
console.log("channel layers, total plates, depth, sampled score:",
  route.layerCount, route.discCount, route.totalHeight, design.score);
const frequencies = [800, 1000, 1200, 1400, 1600];
const absorption = design.absorption(frequencies);
for (const [i, f] of frequencies.entries()) {
  console.log(f, absorption[i]);
}
```

In Node.js v26.15.0 this evaluates 27 candidate combinations, of which five
are unroutable; none reaches the default 0.9 sampled-mean target. The best
attempt has $w=0.008$ m, 64 channels, $\phi=0.1077518425$,
$\Delta L=0.0021015474$ m, five channel layers and one cap, total depth
0.054 m, and sampled band score 0.3500437. Routed centreline lengths range
from approximately 0.0428 to 0.1051 m. Five *separately evaluated* points
are:

| Frequency (Hz) | Predicted ideal panel absorption |
|---:|---:|
| 800 | 0.176559 |
| 1000 | 0.352280 |
| 1200 | 0.426895 |
| 1400 | 0.408053 |
| 1600 | 0.106618 |

Rounding and implementation differences can affect the final digits.
The five values are not the 500-point score. This is a regression example,
not experimental evidence. Preserve the exact source revision and all input
parameters in any comparison. The script creates no files besides the
optional local `benchmark.cjs`, which can be removed after use.

## Proposed staged independent validation

Before making a sample, record a test plan, source revision, CAD/STL files,
all nominal geometry and material properties, environmental conditions,
frequency range, calibration procedure, data exclusions, uncertainty
method and acceptance criteria. Share the plan with the independent
laboratory before seeing test results.

1. **Numerical verification.** Independently implement the equations using
   a trusted complex-arithmetic library. Compare complex $k$, $Z_c$, each
   $Z_n$, $Z_s$ and $R$, not only $\alpha$, for straight single channels
   and small arrays. Check signs, units, passive bounds and limiting cases.
   Double the modal count and refine the frequency grid until changes are
   below predeclared tolerances over the whole frequency range. Vary width,
   length, open fraction and loss factor. The existing engine does not expose
   a mode-count parameter, so a separate reference implementation or a
   documented experimental branch is needed for this convergence study.
2. **Single-channel calibration.** Measure a straight, rigid-backed printed
   channel with known dimensions, then a folded path with the same nominal
   cross-section. Compare complex impedance and resonant frequencies; this
   isolates losses and bend effects better than fitting a complete array.
   Characterize the actual printed width, depth, lengths and wall roughness.
   Fit any correction only to designated calibration samples.
3. **Array validation.** Fabricate independent, sealed plate assemblies;
   include repeat prints and repeat assembly/removal. Measure and document
   the full face, mouth area, channel geometry, depth, mating surfaces and
   leakage. Run the prediction using the measured geometry and parameters
   fixed *before* evaluating held-out samples. Do not silently refit the
   loss factor to each validation spectrum. If individual path lengths
   differ, pass measured or reconstructed lengths to
   `MMC.arrayAbsorption` with the corresponding areas and disclose how
   unmeasurable dimensions were estimated.
4. **Separate enclosure experiment.** Only after panel tests, compare a
   loudspeaker enclosure with and without the absorber, controlling driver,
   microphone positions, cabinet, leakage and other damping. Measure
   repeatability and report the full configuration. Such measurements
   test the application, not the normal-incidence panel model directly.

### Measurement fixture and frequency range

An impedance tube using the two-microphone method in
[ISO 10534-2:2023](https://www.iso.org/standard/81294.html) can measure
normal-incidence reflection, surface impedance and absorption under its
applicable plane-wave conditions. Follow the actual standard and instrument
manufacturer's calibration, microphone-spacing, sample mounting,
reference-plane and uncertainty requirements; this document does not replace
the standard. Seal the sample perimeter without blocking mouths and verify
the backing. Report leakage controls and mounting effects.

The sample must match the tube cross-section and the prediction's **same
reference area, mouth distribution and backing**. A smaller or repeated unit
is a different geometry and requires its own prediction; do not directly
compare it with the 220 mm example. For a rigid circular tube, the
approximate first transverse cutoff is $1.841c_0/(\pi D_\mathrm{tube})$.
A 220 mm tube at 343 m/s has a cutoff near 914 Hz, so it cannot validate
the entire 800–1600 Hz example as a plane-wave tube measurement. Use a
separately designed smaller specimen with its own prediction and a suitable
fixture, or another independently justified measurement method. Account for
all other upper and lower frequency limits; the cutoff alone does not define
the usable range. Oblique/diffuse-field results are not directly equivalent
to normal-incidence tube results.

### Metrics, uncertainty and reporting

Evaluate at identical frequencies after applying a documented reference-plane
correction. Publish complex reflection magnitude and phase, impedance,
absorption, and their uncertainty; phase and impedance should be omitted or
flagged where measurement signal-to-noise or inversion makes them unreliable.
Report frequency-wise residuals, mean absolute and root-mean-square absorption
error, and peak frequency, height and bandwidth errors where a peak is
resolvable. Do not force one-to-one matching of nonexistent peaks. Compare
both average and worst deviations and report frequencies outside the valid
range separately.

Estimate uncertainty from microphone calibration, positioning and spacing,
temperature and humidity, fixture/reference plane, signal-to-noise,
repeatability, sample geometry, material variation and leaks. Propagate
uncertainties to $R$, impedance and absorption using a documented method;
include correlation where relevant. Report fitting parameters and uncertainty,
calibration/validation split, raw and processed data, rejected runs and
reproducible scripts. Repeat samples and independent assembly runs are needed
to distinguish manufacturing variability from instrument repeatability.

As an **illustrative proposal only**, reviewers could preregister a
band-mean absolute absorption error of at most 0.10 and peak-frequency
errors of at most 5% on resolvable peaks, with uncertainty intervals and
all exceptions reported. These values are not ISO limits and do not alone
demonstrate model validity; choose criteria appropriate to the application,
instrument uncertainty, sample and intended band before measurements.

## Sources

- M. R. Stinson, “The propagation of plane sound waves in narrow and wide
  circular tubes, and generalization to uniform tubes of arbitrary
  cross-sectional shape,” *JASA* 89, 550–558 (1991),
  [doi:10.1121/1.400379](https://doi.org/10.1121/1.400379).
- M. Yang, S. Chen, C. Fu and P. Sheng, “Optimal sound-absorbing structures,”
  *Materials Horizons* 4, 673–680 (2017),
  [doi:10.1039/C7MH00129K](https://doi.org/10.1039/C7MH00129K).
- N. Gao et al., “Broadband thin sound absorber based on hybrid labyrinthine
  metastructures with optimally designed parameters,” *Scientific Reports*
  10, 10705 (2020),
  [doi:10.1038/s41598-020-67688-x](https://doi.org/10.1038/s41598-020-67688-x).
- ISO 10534-2:2023, “Acoustics — Determination of acoustic properties in
  impedance tubes — Part 2: Two-microphone technique for normal sound
  absorption coefficient and normal surface impedance”:
  [ISO overview](https://www.iso.org/standard/81294.html).

These publications motivate model components and methods; citing them does
not validate this particular implementation or its printed geometries.
