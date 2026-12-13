/*
 * Audio Metamaterial Calculator — physics engine.
 *
 * Port of the validated Python engine (metamat_engine.py).
 * Time convention: e^{+j·omega·t} (propagating waves e^{-j·k·x},
 * losses => Im(k) < 0).
 *
 * References:
 * - Stinson, JASA 89, 550 (1991): visco-thermal losses in rectangular ducts
 *   (semi-analytic modal sum).
 * - Yang, Chen, Fu, Sheng, Mater. Horiz. 4, 673 (2017): log-spaced tuning
 *   rule, causality limit for passive absorbers.
 * - Jiménez, Groby, Romero-García (2021): end corrections.
 */
(function (global) {
  "use strict";

  /* ------------------------------------------------------------------ */
  /* Complex arithmetic ({re, im} plain objects)                         */
  /* ------------------------------------------------------------------ */
  const C = {
    make: (re, im) => ({ re: re, im: im || 0 }),
    add: (a, b) => ({ re: a.re + b.re, im: a.im + b.im }),
    sub: (a, b) => ({ re: a.re - b.re, im: a.im - b.im }),
    mul: (a, b) => ({ re: a.re * b.re - a.im * b.im,
                      im: a.re * b.im + a.im * b.re }),
    div: (a, b) => {
      const d = b.re * b.re + b.im * b.im;
      return { re: (a.re * b.re + a.im * b.im) / d,
               im: (a.im * b.re - a.re * b.im) / d };
    },
    scale: (a, s) => ({ re: a.re * s, im: a.im * s }),
    abs: (a) => Math.hypot(a.re, a.im),
    sqrt: (a) => {
      const r = Math.hypot(a.re, a.im);
      const re = Math.sqrt((r + a.re) / 2);
      const im = Math.sign(a.im || 1) * Math.sqrt((r - a.re) / 2);
      return { re: re, im: im };
    },
    // tanh with overflow guard (tanh(z) -> 1 for Re z >> 1)
    tanh: (a) => {
      if (a.re > 20) return { re: 1, im: 0 };
      if (a.re < -20) return { re: -1, im: 0 };
      const e2r = Math.exp(2 * a.re);
      const cos = Math.cos(2 * a.im), sin = Math.sin(2 * a.im);
      const den = e2r + 2 * cos + 1 / e2r;
      return { re: (e2r - 1 / e2r) / den, im: 2 * sin / den };
    },
    // cot(z) = cos(z)/sin(z)
    cot: (z) => {
      const sa = Math.sin(z.re), ca = Math.cos(z.re);
      const shb = Math.sinh(z.im), chb = Math.cosh(z.im);
      return C.div({ re: ca * chb, im: -sa * shb },
                   { re: sa * chb, im: ca * shb });
    },
  };

  /* ------------------------------------------------------------------ */
  /* Air properties (20 °C, 1 atm)                                       */
  /* ------------------------------------------------------------------ */
  const AIR = {
    rho0: 1.204,       // density [kg/m^3]
    c0: 343.0,         // speed of sound [m/s]
    eta: 1.813e-5,     // dynamic viscosity [Pa.s]
    gamma: 1.4,        // heat capacity ratio
    Pr: 0.71,          // Prandtl number
    P0: 101325.0,      // static pressure [Pa]
  };
  AIR.Z0 = AIR.rho0 * AIR.c0;
  AIR.nu = AIR.eta / AIR.rho0;

  /* ------------------------------------------------------------------ */
  /* Square duct visco-thermal model (Stinson, semi-analytic)            */
  /* Returns per-frequency {rho, K} for a square duct of side w.         */
  /* ------------------------------------------------------------------ */
  function ductSquare(omegaArr, w, air) {
    air = air || AIR;
    const a = w / 2, b = w / 2;
    const omegaMax = Math.max.apply(null, omegaArr);
    const sMax = omegaMax / air.nu;
    const nModes = Math.max(40, Math.ceil(4 * Math.sqrt(sMax) * a / Math.PI));
    const alpha2 = new Float64Array(nModes);
    for (let j = 0; j < nModes; j++) {
      const aj = (j + 0.5) * Math.PI / a;
      alpha2[j] = aj * aj;
    }
    const pref = 4 / (a * a * b * b);
    const halfB2 = b * b / 2;

    function F(s) {           // s complex
      let sum = { re: 0, im: 0 };
      for (let j = 0; j < nModes; j++) {
        const c = { re: alpha2[j] + s.re, im: s.im };
        const sq = C.sqrt(c);
        // inner = (1/c) * (b^2/2 - (b/(2 sq)) tanh(b sq))
        const t = C.tanh(C.scale(sq, b));
        const term2 = C.div(C.scale(t, b / 2), sq);
        const inner = C.div(C.sub({ re: halfB2, im: 0 }, term2), c);
        sum = C.add(sum, C.scale(inner, 1 / alpha2[j]));
      }
      return C.scale(C.mul(s, sum), pref);
    }

    const out = new Array(omegaArr.length);
    for (let i = 0; i < omegaArr.length; i++) {
      const om = omegaArr[i];
      const Fv = F({ re: 0, im: om / air.nu });
      const Ft = F({ re: 0, im: om * air.Pr / air.nu });
      const rho = C.div({ re: air.rho0, im: 0 }, Fv);
      // K = gamma P0 / (gamma - (gamma-1) Ft)
      const den = C.sub({ re: air.gamma, im: 0 },
                        C.scale(Ft, air.gamma - 1));
      const K = C.div({ re: air.gamma * air.P0, im: 0 }, den);
      out[i] = { rho: rho, K: K };
    }
    return out;
  }

  /* k (Im <= 0) and characteristic impedance Zc of the duct. */
  function waveNumber(om, rho, K) {
    let k = C.scale(C.sqrt(C.div(rho, K)), om);
    if (k.im > 0) k = { re: -k.re, im: -k.im };
    let Zc = C.sqrt(C.mul(rho, K));
    if (Zc.re < 0) Zc = { re: -Zc.re, im: -Zc.im };
    return { k: k, Zc: Zc };
  }

  /* End correction for a mouth of effective radius r in an array of
   * surface fraction phi (Jiménez/Groby 2021). */
  function endCorrection(r, phi) {
    const eps = Math.sqrt(phi);
    return 0.82 * (1 - 1.35 * eps + 0.31 * eps * eps * eps) * r;
  }

  function quarterWaveLength(f, dl, air) {
    air = air || AIR;
    return air.c0 / (4 * f) - (dl || 0);
  }

  /* ------------------------------------------------------------------ */
  /* Absorption of an array of identical-section square channels.        */
  /* lengths[n], phiEach[n]: per-channel surface fraction of the          */
  /* reference area. screen: normalized flow resistance R_s/Z0.           */
  /* ------------------------------------------------------------------ */
  function arrayAbsorption(freqs, w, lengths, phiEach, dl, lossFactor,
                           screen, air) {
    air = air || AIR;
    lossFactor = lossFactor || 1.0;
    screen = screen || 0.0;
    const omega = freqs.map((f) => 2 * Math.PI * f);
    const duct = ductSquare(omega, w, air);
    const alpha = new Float64Array(freqs.length);
    for (let i = 0; i < freqs.length; i++) {
      const om = omega[i];
      const wk = waveNumber(om, duct[i].rho, duct[i].K);
      let k = wk.k;
      if (lossFactor !== 1.0) k = { re: k.re, im: k.im * lossFactor };
      let invZ = { re: 0, im: 0 };
      for (let n = 0; n < lengths.length; n++) {
        const kL = C.scale(k, lengths[n]);
        // Z = -j Zc cot(kL) + j om rho0 dl
        const cot = C.cot(kL);
        const Zn = C.add(C.mul({ re: 0, im: -1 }, C.mul(wk.Zc, cot)),
                         { re: 0, im: om * air.rho0 * dl });
        invZ = C.add(invZ, C.scale(C.div({ re: 1, im: 0 }, Zn), phiEach[n]));
      }
      let Z = C.div({ re: 1, im: 0 }, invZ);
      Z = C.add(Z, { re: screen * air.Z0, im: 0 });
      const R = C.div(C.sub(Z, { re: air.Z0, im: 0 }),
                      C.add(Z, { re: air.Z0, im: 0 }));
      alpha[i] = 1 - (R.re * R.re + R.im * R.im);
    }
    return alpha;
  }

  /* ------------------------------------------------------------------ */
  /* Causality limit (Yang/Sheng 2017)                                   */
  /* ------------------------------------------------------------------ */
  function causalMinThicknessFlat(f1, f2, A, BeffOverB0, air) {
    air = air || AIR;
    BeffOverB0 = BeffOverB0 || 1.0;
    const lamMax = air.c0 / f1, lamMin = air.c0 / f2;
    return Math.abs(Math.log(1 - A)) * (lamMax - lamMin) * BeffOverB0 /
      (4 * Math.PI * Math.PI);
  }

  const MMC = global.MMC || (global.MMC = {});
  MMC.C = C;
  MMC.AIR = AIR;
  MMC.ductSquare = ductSquare;
  MMC.waveNumber = waveNumber;
  MMC.endCorrection = endCorrection;
  MMC.quarterWaveLength = quarterWaveLength;
  MMC.arrayAbsorption = arrayAbsorption;
  MMC.causalMinThicknessFlat = causalMinThicknessFlat;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = MMC;
  }
})(typeof window !== "undefined" ? window : globalThis);
