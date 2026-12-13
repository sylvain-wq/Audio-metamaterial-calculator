# Physics

This document gathers the design equations implemented by the calculator.
For a reproducible numerical example, evidence status and a proposed independent
measurement protocol, see [VALIDATION.md](VALIDATION.md).
Time convention: $e^{+j\omega t}$; propagating waves $e^{-j k x}$; losses
imply $\mathrm{Im}(k) < 0$. Air at 20 °C: $\rho_0 = 1.204$ kg/m³,
$c_0 = 343$ m/s, $\eta = 1.813\times10^{-5}$ Pa·s, $\gamma = 1.4$,
$\mathrm{Pr} = 0.71$, $P_0 = 101325$ Pa, $Z_0 = \rho_0 c_0$.
Dimensions in the equations and engine are in SI units. $Z_c$, $Z_n$,
$Z_\mathrm{surf}$ and $Z_0$ are **specific** impedances in Pa·s/m, not
volume-velocity impedances. The UI accepts dimensions in mm or inches and
converts them to metres.

## 1. Quarter-wave resonator

The nominal lossless quarter-wave tuning of a rigid-backed channel of
geometric length $L$ is

$$f_n = \frac{c_0}{4\,(L + \Delta L)}$$

The implemented approximate radiation end correction for a mouth of
equivalent-area radius $r$ in an array of total open fraction $\phi$ is:

$$\Delta L = 0.82\,\left(1 - 1.35\sqrt{\phi} + 0.31\,\phi^{3/2}\right) r .$$

For a square mouth of width $w$, $r=w/\sqrt{\pi}$. This expression uses a
single global open fraction; it does not calculate the mutual impedance
between the actual, non-periodic mouths. Its precise source and applicability
to this geometry need independent verification. The implemented correction
is a series inertance, not an actual added length of lossy duct. The
quarter-wave expression is a tuning heuristic: the absorption maximum can
shift because of losses and coupling.

## 2. Visco-thermal losses in a square channel (Stinson 1991)

For a rectangular duct of half-widths $a, b$, the complex effective
density and bulk modulus follow from the modal solution. With
$s_v = j\omega/\nu$ and $s_t = j\omega\,\mathrm{Pr}/\nu$
($\nu = \eta/\rho_0$):

$$F(s) = \frac{4s}{a^2 b^2} \sum_{j\ge 0} \frac{1}{\alpha_j^2\,c_j}
\left[\frac{b^2}{2} - \frac{b}{2\sqrt{c_j}}\tanh\!\big(b\sqrt{c_j}\big)\right],
\qquad c_j = \alpha_j^2 + s,\quad \alpha_j = \frac{(j+\tfrac12)\pi}{a}$$

(the inner modal sum has been evaluated in closed form — this is exactly
Stinson's double sum, accelerated), then

$$\rho_\mathrm{eff} = \frac{\rho_0}{F(s_v)}, \qquad
K_\mathrm{eff} = \frac{\gamma P_0}{\gamma - (\gamma-1)\,F(s_t)} .$$

Wavenumber and characteristic impedance:
$k = \omega\sqrt{\rho_\mathrm{eff}/K_\mathrm{eff}}$ (branch with
$\mathrm{Im}\,k \le 0$), $Z_c = \sqrt{\rho_\mathrm{eff} K_\mathrm{eff}}$.

The implementation truncates the sum at
$N_\mathrm{modes}=\max(40,\lceil 4\sqrt{\omega_{max}/\nu}\,a/\pi\rceil)$,
where $\omega_\mathrm{max}$ is the largest frequency in the evaluation batch.
This is a numerical heuristic, not a demonstrated convergence bound;
independent mode-count and frequency-grid convergence studies are needed.
The calculation now samples design
bands up to 20 kHz, but its predictions above 12 kHz have not been
experimentally validated. Diffraction and coupling at the junctions are not
included in this one-dimensional model.

The plane-wave approximation cannot represent transverse acoustic modes.
For a rigid square channel of side $w$, its first transverse cutoff is
approximately $c_0/(2w)$. The application
warns when the requested band reaches this cutoff; predictions
below the cutoff are not thereby validated.

A user-specified **loss factor** $\ell$ multiplies only
$\mathrm{Im}(k)$; the real part of $k$ and $Z_c$ are left unchanged.
The UI defaults to 1.5. This is an empirical sensitivity parameter, not a
measured roughness or foam model; it is not guaranteed to preserve the
physical dispersion relation. It requires calibration and independent
validation for each construction. Extra loss does not necessarily increase
absorption at every frequency.

## 3. Channel input impedance and array absorption

$$Z_n = -j\,Z_c \cot(k L_n) + j\omega\rho_0 \Delta L$$

$$Z_\mathrm{surf} = \Big(\sum_n \frac{\phi_n}{Z_n}\Big)^{-1} + R_s Z_0,
\qquad R = \frac{Z_\mathrm{surf} - Z_0}{Z_\mathrm{surf} + Z_0},
\qquad \alpha = 1 - |R|^2$$

where $\phi_n = w^2/S$ is each square mouth's fraction of the absorber face
area $S$ and $R_s$ is an optional thin resistive screen (normalized flow
resistance; zero in the current designer). Thus $\phi_\mathrm{total}=Nw^2/S$.
This area-weighted admittance assumes a common surface pressure and independent
channels. The reflected power relation assumes a plane wave in the same medium
and no transmitted power through the rigid backing. The returned array is not
clipped to $[0,1]$; values outside that interval should be investigated as
numerical or model failures, not treated as physical results.
This ideal normal-incidence panel model does not model enclosure modes, driver
coupling, the absorber's location or the sound field inside the enclosure.

## 4. Tuning rules

### Frequency band (Yang / Sheng 2017)

Resonances are log-spaced from the design cutoff $f_1$:

$$f_n = \min\!\left(f_2,\ f_1\,\exp\!\Big(\frac{2\varphi\,(n-1)}{N}\Big)\right), \qquad
\varphi = 0.832$$

This heuristic is inspired by the literature; the clamp to $f_2$ is part of
this implementation. Odd higher-order modes may also contribute, but the
resulting band coverage depends on the selected array and losses.

Channel lengths are limited to at least three channel widths:
$L_n=\max[c_0/(4f_n)-\Delta L,3w]$. When this limit increases a length
above the quarter-wave target, the reported nominal tuning is calculated
from the resulting length and a warning is displayed.

The active assembled-plate search tests widths 4, 6 and 8 mm in automatic
mode, filtered by the minimum printer width, and counts 1, 2, 4, …, 256.
Manual widths are restricted to feasible 0.5 mm increments between 1 and
8 mm. Candidates are routed, then rescored using the actual centreline
lengths. For band mode, the score is the arithmetic mean of absorption at
the in-band points of a 500-point linearly spaced grid from $0.85f_1$ to
$\min(1.15f_2,20000)$ Hz. The shallowest tested route with score at least
0.9 wins; ties favor the higher score. Otherwise the highest-scoring
feasible route is returned. The threshold is a sampled **mean**, not a
guarantee that every frequency reaches 0.9.

### Custom targets

Each of one to ten targets has a centre $f_0$ between 50 and 20,000 Hz
and $Q$ between 0.5 and 50. Its requested bandwidth is $\Delta f=f_0/Q$.
The window edges $f_-$ and $f_+$ have geometric centre $f_0$ and satisfy
$f_+-f_-=\Delta f$; the window is clipped to 50–20,000 Hz for the search.
This window is not a measured or predicted half-power width of a resonance.
The red graph is an illustrative guide with value
$1/[1+Q^2(f/f_0-f_0/f)^2]$; its full width at half height is $\Delta f$.
For overlapping targets, the graph shows the largest guide value at each
frequency. This curve is not the objective function and does not penalize
absorption outside the target windows.

The bounded candidate search divides the available channels as evenly as
possible between the targets, requiring at least one per target. For each
target, it spreads their nominal quarter-wave tunings logarithmically over
the clipped window (a single channel is tuned at the centre), then applies
the minimum-length constraint. After routing, it samples the panel absorption
at seven logarithmically spaced frequencies in each window and scores the
candidate by the **lowest** of the window means. Centre absorption is also
reported separately. Absorption outside the requested windows does not
lower this score. The shallowest tested route scoring at least 0.9 is chosen,
or otherwise the highest-scoring tested route. A different allocation,
width, channel count or tuning could perform better; this is not a global
optimizer. Overlapping windows are evaluated separately. Neither target Q,
the existence of distinct response peaks, nor real-world absorption is
guaranteed. The flat-band causality estimate is not shown for this mode.

## 5. Causality limit

Under the assumptions of the cited passive, rigidly backed panel bound, the
thickness $d$ obeys

$$d \ge d_\mathrm{min} = \frac{1}{4\pi^2}\,\frac{B_\mathrm{eff}}{B_0}
\left|\int_0^\infty \ln\!\big(1 - A(\lambda)\big)\, d\lambda\right|$$

(Yang et al. 2017). For a flat absorption $A$ over $[f_1, f_2]$:

$$d_\mathrm{min} = \frac{|\ln(1-A)|\,(\lambda_1 - \lambda_2)}{4\pi^2}
\cdot \frac{B_\mathrm{eff}}{B_0}, \qquad
\frac{B_\mathrm{eff}}{B_0} \approx \frac{1}{\phi}.$$

The flat-band expression assumes zero absorption outside the specified band.
The calculator uses the illustrative assumption $B_\mathrm{eff}/B_0=1/0.8$
for this flat-target estimate. It is not derived from the designed opening
fraction and is not a proven minimum for the real enclosure. The layer count
and thickness used in its warning are also packing estimates, not the
experimental 3D route's actual dimensions.

## 6. Critical coupling (channel sizing)

Perfect absorption at resonance requires the loss rate to equal the leak
rate ($\mathrm{Re}\,Z = Z_0$, $\mathrm{Im}\,Z = 0$). For a single wide
tube ($r \gg \delta_v$) in a cell of radius $R_0$ this reduces to

$$r^3 = R_0^2\,\frac{K_t}{4}\sqrt{\frac{\pi\eta}{\rho_0 f}}, \qquad
K_t = 1 + \frac{\gamma - 1}{\sqrt{\mathrm{Pr}}} \approx 1.475,$$

The historical Python prototype compares this estimate with Cai et al.
(2014); it is not the active plate optimizer. In dense graded arrays this single-channel criterion is not sufficient.
The current plate designer instead evaluates a bounded set of widths and
counts, then selects using the routed-depth and sampled-score rules above.

## 7. Folding

The active assembled-plate routing supports circular, square and rectangular
faces and reserves two adjacent lanes for each
channel and joins successive layers at their ends. It recalculates the
acoustic response from the routed centreline lengths; when a target would end
inside an inter-disc transition, the path instead stops in the preceding
groove. The final flipped channel plate closes the rear when its base faces
outwards; otherwise a separate cap is included. This does not model bend or transition impedance, leakage, glue,
surface roughness beyond the assumed loss factor, or the cabinet. The disc
count and depth arise from a bounded search rather than a global optimum.
The 3D interface can show either the experimental plate CAD meshes or the
schematic centrelines. Neither is evidence of physical printability or sealing.

The earlier monolithic prototype, retained in the code but not exposed in the
interface, searches a limited grid of channel counts and widths. Each path is
assigned an isolated footprint and folds across successive levels of one block.
It selects the shallowest tested route reaching the ideal mean panel target, or
the best tested acoustic candidate if none does.

In the earlier spiral prototype, channels are laid along an Archimedean spiral of pitch (width + wall)
running from the rim to the hub. Each channel occupies an exact arc-length
segment, closed by a partition wall, with a square mouth through the face
plate at the segment start. Extra spacing is reserved for the square mouths.
Export is disabled if a mouth intersects another mouth or channel; this is
not a complete connectivity or manufacturing validation. An experimental 3D
preview uses isolated orthogonal centrelines rather than the spiral, then cuts
their square sweeps from three CAD sections. Some small test designs have been
checked for channel continuity and solid validity, but the sections are not
validated for manufacture. Their mouths open into the enclosure; there is no
separate feed. The one-dimensional acoustic model does not model the bends.
Effective acoustic length and corner effects must be determined for the
actual geometry; cancellation of bend and end corrections is not assumed.

## References

See README.md.
