/* Audio Metamaterial Calculator — UI glue. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  let currentDesign = null;
  let currentLayout = null;

  $("mode").addEventListener("change", () => {
    $("ductField").style.display =
      $("mode").value === "duct" ? "" : "none";
  });

  $("designBtn").addEventListener("click", () => {
    $("status").textContent = "Computing…";
    $("designBtn").disabled = true;
    // Let the browser paint before the heavy computation.
    setTimeout(runDesign, 30);
  });

  function readPrinter() {
    return {
      minChannel: +$("minch").value * 1e-3,
      wall: +$("wall").value * 1e-3,
      plate: +$("plate").value * 1e-3,
      bed: +$("bed").value * 1e-3,
    };
  }

  function runDesign() {
    try {
      const mode = $("mode").value;
      const opt = {
        f1: +$("f1").value,
        f2: +$("f2").value,
        mode: mode,
        D: +$("discD").value * 1e-3,
        lossFactor: +$("loss").value,
        printer: readPrinter(),
      };
      if (+$("chw").value > 0) opt.channelWidth = +$("chw").value * 1e-3;
      if (mode === "duct") opt.ductDiameter = +$("ductD").value * 1e-3;
      if (opt.f2 <= opt.f1 * 1.1) {
        throw new Error("f2 must be well above f1.");
      }

      const d = MMC.designAbsorber(opt);
      currentDesign = d;
      showSummary(d);
      drawChart(d);
      $("results").hidden = false;

      if (mode === "duct") {
        currentLayout = MMC.layoutDisc(d);
        drawMaze(currentLayout);
        $("mazeInfo").textContent =
          `${currentLayout.placed}/${d.lengths.length} channels placed — ` +
          `track used ${(currentLayout.usedLength * 100).toFixed(0)}/` +
          `${(currentLayout.trackLength * 100).toFixed(0)} cm. ` +
          `Part: Ø ${(d.D * 1e3).toFixed(0)} mm × ` +
          `${((d.channelWidth + 2 * d.printer.plate) * 1e3).toFixed(1)} mm ` +
          `(single layer).`;
        showWarnings(d.warnings.concat(currentLayout.warnings));
        $("stlBtn").disabled = currentLayout.placed < d.lengths.length;
        $("geometry").hidden = false;
      } else {
        currentLayout = null;
        showWarnings(d.warnings.concat([
          "STL generation currently supports the duct-loaded disc only; " +
          "panel supercell export is on the roadmap."]));
        $("geometry").hidden = true;
      }
      $("status").textContent = "Done.";
    } catch (e) {
      $("status").textContent = "Error: " + e.message;
    } finally {
      $("designBtn").disabled = false;
    }
  }

  $("stlBtn").addEventListener("click", () => {
    if (!currentLayout) return;
    const buf = MMC.buildSTL(currentLayout);
    const blob = new Blob([buf], { type: "model/stl" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    const d = currentDesign;
    a.download = `metamaterial-absorber-D${(d.D * 1e3).toFixed(0)}mm-` +
      `${d.f1.toFixed(0)}-${d.f2.toFixed(0)}Hz.stl`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  /* ------------------------------------------------------------------ */

  function showSummary(d) {
    const L = d.lengths;
    const lines = [
      `Mode             : ${d.mode === "duct"
        ? "duct-loaded disc" : "normal-incidence panel"}`,
      `Band             : ${d.f1.toFixed(0)} – ${d.f2.toFixed(0)} Hz`,
      `Channels         : ${L.length} × square ` +
      `${(d.channelWidth * 1e3).toFixed(1)} mm   (φ = ` +
      `${d.phiTotal.toFixed(2)})`,
      `Lengths          : ${(Math.min.apply(null, L) * 1e3).toFixed(0)} – ` +
      `${(Math.max.apply(null, L) * 1e3).toFixed(0)} mm   ` +
      `(total ${(L.reduce((a, b) => a + b, 0) * 100).toFixed(0)} cm)`,
      `Tuning           : ${d.frequencies[0].toFixed(0)} – ` +
      `${d.frequencies[d.frequencies.length - 1].toFixed(0)} Hz ` +
      `(fundamentals, log-spaced)`,
      `Causal limit     : ${(d.dMinCausal * 1e3).toFixed(1)} mm minimum ` +
      `for flat absorption`,
      `Estimated part   : ${d.nLayers} layer(s), ` +
      `~${(d.thickness * 1e3).toFixed(1)} mm thick` +
      (d.supercell
        ? `, supercell ${(d.supercell * 1e3).toFixed(0)} mm`
        : ""),
      `Predicted α mean : ${d.score.toFixed(3)} over the band`,
    ];
    $("summary").textContent = lines.join("\n");
  }

  function showWarnings(list) {
    const div = $("warnings");
    div.innerHTML = "";
    for (const w of list) {
      const p = document.createElement("p");
      p.className = "warning";
      p.textContent = "⚠ " + w;
      div.appendChild(p);
    }
  }

  function drawChart(d) {
    const cv = $("chart"), ctx = cv.getContext("2d");
    const W = cv.width, H = cv.height;
    const mL = 52, mR = 16, mT = 14, mB = 40;
    ctx.fillStyle = "#0d1116";
    ctx.fillRect(0, 0, W, H);

    const fMin = Math.max(d.f1 * 0.4, 50);
    const fMax = Math.min(d.f2 * 1.6, 12000);
    const n = 400;
    const freqs = [];
    for (let i = 0; i < n; i++) {
      freqs.push(fMin * Math.pow(fMax / fMin, i / (n - 1)));
    }
    const alpha = d.absorption(freqs);
    const X = (f) => mL + (Math.log(f / fMin) / Math.log(fMax / fMin)) *
      (W - mL - mR);
    const Y = (a) => mT + (1 - a) * (H - mT - mB);

    // band shading
    ctx.fillStyle = "rgba(76,194,255,0.07)";
    ctx.fillRect(X(d.f1), mT, X(d.f2) - X(d.f1), H - mT - mB);

    // grid
    ctx.strokeStyle = "#2a323c";
    ctx.fillStyle = "#9aa7b4";
    ctx.font = "11px sans-serif";
    ctx.textAlign = "center";
    for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
      if (f < fMin || f > fMax) continue;
      ctx.beginPath();
      ctx.moveTo(X(f), mT); ctx.lineTo(X(f), H - mB); ctx.stroke();
      ctx.fillText(f >= 1000 ? (f / 1000) + "k" : f, X(f), H - mB + 16);
    }
    ctx.textAlign = "right";
    for (let a = 0; a <= 1.001; a += 0.25) {
      ctx.beginPath();
      ctx.moveTo(mL, Y(a)); ctx.lineTo(W - mR, Y(a)); ctx.stroke();
      ctx.fillText(a.toFixed(2), mL - 6, Y(a) + 4);
    }
    ctx.textAlign = "center";
    ctx.fillText("frequency [Hz]", (mL + W - mR) / 2, H - 6);
    ctx.save();
    ctx.translate(14, (mT + H - mB) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("absorption α", 0, 0);
    ctx.restore();

    // curve
    ctx.strokeStyle = "#4cc2ff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = X(freqs[i]), y = Y(Math.max(alpha[i], 0));
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.lineWidth = 1;
  }

  function drawMaze(layout) {
    const cv = $("maze"), ctx = cv.getContext("2d");
    const d = layout.design;
    const W = cv.width, H = cv.height;
    const R = d.D / 2;
    const S = (W / 2 - 10) / R;
    const tx = (x) => W / 2 + x * S;
    const ty = (y) => H / 2 - y * S;

    ctx.fillStyle = "#0d1116";
    ctx.fillRect(0, 0, W, H);

    // disc body
    ctx.fillStyle = "#5a6672";
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, R * S, 0, 2 * Math.PI);
    ctx.fill();

    // channel slots
    ctx.fillStyle = "#0d1116";
    for (const slot of layout.slots) {
      ctx.beginPath();
      ctx.moveTo(tx(slot[0][0]), ty(slot[0][1]));
      for (let i = 1; i < slot.length; i++) {
        ctx.lineTo(tx(slot[i][0]), ty(slot[i][1]));
      }
      ctx.closePath();
      ctx.fill();
    }

    // mouths
    ctx.fillStyle = "#ff5a5a";
    const mw = Math.max(d.channelWidth * S, 3);
    for (const m of layout.mouths) {
      ctx.fillRect(tx(m[0]) - mw / 2, ty(m[1]) - mw / 2, mw, mw);
    }
  }
})();
