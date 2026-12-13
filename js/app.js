/* Audio Metamaterial Calculator — UI glue.
 * JMLC-style behaviour: the design recomputes automatically when any
 * parameter changes (debounced); results re-render on language change. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  let currentDesign = null;
  let currentLayout = null;
  let debounceTimer = null;
  let viewerReady = false;

  /* ------------------------------------------------------------------ */
  /* Warning messages (bilingual, from warning codes)                    */
  /* ------------------------------------------------------------------ */
  const mm = (v) => (v * 1e3).toFixed(0);
  const cm = (v) => (v * 100).toFixed(0);
  const WARNING_TEXT = {
    channelBelowPrintable: (w) => tr(
      `Canal de ${(w.w * 1e3).toFixed(1)} mm sous la limite imprimable (${(w.min * 1e3).toFixed(1)} mm).`,
      `Channel width ${(w.w * 1e3).toFixed(1)} mm is below the printable limit (${(w.min * 1e3).toFixed(1)} mm).`),
    longestExceedsLayer: (w) => tr(
      `Le canal le plus long (${cm(w.maxLen)} cm) dépasse la capacité d'une couche (${cm(w.perLayer)} cm) : repliement multi-couches nécessaire.`,
      `Longest channel (${cm(w.maxLen)} cm) exceeds one layer's capacity (${cm(w.perLayer)} cm): multi-layer folding needed.`),
    belowCausalDuct: (w) => tr(
      `Épaisseur équivalente (${mm(w.dEquiv)} mm de volume par section de conduit) sous la limite causale (${mm(w.dMin)} mm) : vérifiez la cohérence.`,
      `Equivalent thickness (${mm(w.dEquiv)} mm of volume per duct section) is below the causal limit (${mm(w.dMin)} mm): check consistency.`),
    belowCausalPanel: (w) => tr(
      `Épaisseur estimée (${mm(w.thickness)} mm) sous la limite causale (${mm(w.dMin)} mm) : vérifiez la cohérence.`,
      `Estimated thickness (${mm(w.thickness)} mm) is below the causal limit (${mm(w.dMin)} mm): check consistency.`),
    faceSmallerSupercell: (w) => tr(
      `La face est plus petite que la supercellule (${mm(w.supercell)} mm) : réduisez N ou agrandissez le diamètre.`,
      `Face is smaller than the supercell (${mm(w.supercell)} mm): reduce N or enlarge the diameter.`),
    tooTall: (w) => tr(
      `Épaisseur de ${mm(w.thickness)} mm au-delà de la hauteur d'impression (${mm(w.maxHeight)} mm) : pièce en plusieurs parties.`,
      `Thickness ${mm(w.thickness)} mm exceeds the printer height (${mm(w.maxHeight)} mm): split the part.`),
    tooWide: (w) => tr(
      `Diamètre de ${mm(w.D)} mm au-delà du plateau (${mm(w.bed)} mm) : impression en secteurs.`,
      `Diameter ${mm(w.D)} mm exceeds the bed (${mm(w.bed)} mm): print in sectors.`),
    belowTarget: (w) => tr(
      `Absorption moyenne prédite ${w.score.toFixed(2)} sous la cible ${w.target.toFixed(2)} : voile résistif/mousse, bande plus étroite ou pièce plus épaisse recommandés.`,
      `Predicted mean absorption ${w.score.toFixed(2)} is below the target ${w.target.toFixed(2)}: consider a resistive screen/foam, a narrower band or a thicker part.`),
    trackOverflow: (w) => tr(
      `Les canaux (${cm(w.needed)} cm avec cloisons) dépassent la piste disponible (${cm(w.track)} cm) : agrandissez le disque ou réduisez la bande.`,
      `Channels (${cm(w.needed)} cm incl. walls) exceed the available track (${cm(w.track)} cm): enlarge the disc or reduce the band.`),
    panelNoStl: () => tr(
      "L'export STL couvre pour l'instant le disque en bout de conduit ; le panneau est sur la feuille de route.",
      'STL export currently covers the duct-loaded disc; the panel is on the roadmap.'),
  };

  /* ------------------------------------------------------------------ */
  /* Auto-update wiring                                                  */
  /* ------------------------------------------------------------------ */
  const INPUT_IDS = ["mode", "f1", "f2", "discD", "ductD", "loss", "chw",
                     "minch", "wall", "plate", "bed"];
  for (const id of INPUT_IDS) {
    $(id).addEventListener("input", scheduleUpdate);
    $(id).addEventListener("change", scheduleUpdate);
  }
  $("mode").addEventListener("change", () => {
    $("duct_field").style.display = $("mode").value === "duct" ? "" : "none";
  });

  function scheduleUpdate() {
    clearTimeout(debounceTimer);
    $("status").textContent = tr("Calcul en cours…", "Computing…");
    debounceTimer = setTimeout(runDesign, 450);
  }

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
      if (!(opt.f1 > 0) || !(opt.f2 > opt.f1 * 1.1)) {
        throw new Error(tr("f2 doit être nettement supérieure à f1.",
                           "f2 must be well above f1."));
      }

      currentDesign = MMC.designAbsorber(opt);
      const warnings = currentDesign.warnings.slice();

      if (mode === "duct") {
        currentLayout = MMC.layoutDisc(currentDesign);
        warnings.push.apply(warnings, currentLayout.warnings);
        $("stlBtn").disabled =
          currentLayout.placed < currentDesign.lengths.length;
        $("stl_note").textContent = "";
      } else {
        currentLayout = null;
        warnings.push({ code: "panelNoStl" });
        $("stlBtn").disabled = true;
      }
      currentDesign.uiWarnings = warnings;

      renderResults();
      $("status").textContent = "";
    } catch (e) {
      currentDesign = null;
      currentLayout = null;
      $("summary").hidden = true;
      $("warnings").innerHTML = "";
      $("status").textContent = tr("Erreur : ", "Error: ") + e.message;
    }
  }

  function renderResults() {
    if (!currentDesign) return;
    showSummary(currentDesign);
    showWarnings(currentDesign.uiWarnings || []);
    drawChart(currentDesign);
    drawMaze(currentLayout);
    update3D();
  }

  /* ------------------------------------------------------------------ */
  /* Rendering                                                           */
  /* ------------------------------------------------------------------ */
  function showSummary(d) {
    const L = d.lengths;
    const sum = L.reduce((a, b) => a + b, 0);
    const lines = [
      tr("Mode             : ", "Mode             : ") +
      (d.mode === "duct"
        ? tr("disque en bout de conduit", "duct-loaded disc")
        : tr("panneau en incidence normale", "normal-incidence panel")),
      tr("Bande            : ", "Band             : ") +
      `${d.f1.toFixed(0)} – ${d.f2.toFixed(0)} Hz`,
      tr("Canaux           : ", "Channels         : ") +
      `${L.length} × ${(d.channelWidth * 1e3).toFixed(1)} mm` +
      tr(" (carrés, φ = ", " (square, φ = ") + d.phiTotal.toFixed(2) + ")",
      tr("Longueurs        : ", "Lengths          : ") +
      `${(Math.min.apply(null, L) * 1e3).toFixed(0)} – ` +
      `${(Math.max.apply(null, L) * 1e3).toFixed(0)} mm` +
      tr(" (total ", " (total ") + (sum * 100).toFixed(0) + " cm)",
      tr("Accords          : ", "Tuning           : ") +
      `${d.frequencies[0].toFixed(0)} – ` +
      `${d.frequencies[d.frequencies.length - 1].toFixed(0)} Hz` +
      tr(" (fondamentaux, espacement log)", " (fundamentals, log-spaced)"),
      tr("Limite causale   : ", "Causal limit     : ") +
      (d.dMinCausal * 1e3).toFixed(1) +
      tr(" mm minimum pour une absorption plate",
         " mm minimum for flat absorption"),
      tr("Pièce estimée    : ", "Estimated part   : ") +
      d.nLayers + tr(" couche(s), ~", " layer(s), ~") +
      (d.thickness * 1e3).toFixed(1) + tr(" mm d'épaisseur", " mm thick"),
      tr("α moyen prédit   : ", "Predicted mean α : ") +
      d.score.toFixed(3) + tr(" sur la bande", " over the band"),
    ];
    $("summary").textContent = lines.join("\n");
    $("summary").hidden = false;
  }

  function showWarnings(list) {
    const div = $("warnings");
    div.innerHTML = "";
    for (const w of list) {
      const p = document.createElement("p");
      p.className = "warning-box";
      const render = WARNING_TEXT[w.code];
      p.textContent = "⚠ " + (render ? render(w) : w.code);
      div.appendChild(p);
    }
  }

  function drawChart(d) {
    const cv = $("chart"), ctx = cv.getContext("2d");
    const W = cv.width, H = cv.height;
    const mL = 56, mR = 16, mT = 14, mB = 44;
    ctx.fillStyle = "#0c0e0d";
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

    ctx.fillStyle = "rgba(165, 207, 45, 0.07)";
    ctx.fillRect(X(d.f1), mT, X(d.f2) - X(d.f1), H - mT - mB);

    ctx.strokeStyle = "#343a34";
    ctx.fillStyle = "#a7ada5";
    ctx.font = "11px Arial";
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
    ctx.fillText(tr("fréquence [Hz]", "frequency [Hz]"),
                 (mL + W - mR) / 2, H - 6);
    ctx.save();
    ctx.translate(14, (mT + H - mB) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(tr("absorption α", "absorption α"), 0, 0);
    ctx.restore();

    ctx.strokeStyle = "#a5cf2d";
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
    ctx.fillStyle = "#0c0e0d";
    ctx.fillRect(0, 0, cv.width, cv.height);
    if (!layout) {
      $("mazeInfo").textContent = tr(
        "Le labyrinthe 2D est disponible pour le disque en bout de conduit.",
        "The 2D maze is available for the duct-loaded disc.");
      return;
    }
    const d = layout.design;
    const W = cv.width, H = cv.height;
    const R = d.D / 2;
    const S = (W / 2 - 10) / R;
    const tx = (x) => W / 2 + x * S;
    const ty = (y) => H / 2 - y * S;

    ctx.fillStyle = "#49544a";
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, R * S, 0, 2 * Math.PI);
    ctx.fill();

    ctx.fillStyle = "#0c0e0d";
    for (const slot of layout.slots) {
      ctx.beginPath();
      ctx.moveTo(tx(slot[0][0]), ty(slot[0][1]));
      for (let i = 1; i < slot.length; i++) {
        ctx.lineTo(tx(slot[i][0]), ty(slot[i][1]));
      }
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = "#a5cf2d";
    const mw = Math.max(d.channelWidth * S, 3);
    for (const m of layout.mouths) {
      ctx.fillRect(tx(m[0]) - mw / 2, ty(m[1]) - mw / 2, mw, mw);
    }
    $("mazeInfo").textContent =
      `${layout.placed}/${d.lengths.length}` +
      tr(" canaux posés — piste utilisée ", " channels placed — track used ") +
      `${(layout.usedLength * 100).toFixed(0)}/` +
      `${(layout.trackLength * 100).toFixed(0)} cm` +
      tr(" — bouches en vert.", " — mouths in green.");
  }

  function update3D() {
    if (!currentLayout) return;
    if (!viewerReady) {
      MMC.viewer3d.init($("view3d"));
      viewerReady = true;
    }
    MMC.viewer3d.setPart(MMC.buildSolids(currentLayout), currentDesign.D);
    MMC.viewer3d.setCut(+$("cut_slider").value / 100);
    MMC.viewer3d.resize();
  }

  $("cut_slider").addEventListener("input", () => {
    MMC.viewer3d.setCut(+$("cut_slider").value / 100);
  });

  /* ------------------------------------------------------------------ */
  /* Tabs                                                                */
  /* ------------------------------------------------------------------ */
  for (const btn of document.querySelectorAll(".tab-button")) {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-button").forEach(
        (b) => b.classList.toggle("active", b === btn));
      document.querySelectorAll(".tab-content").forEach(
        (c) => c.classList.toggle("active", c.id === btn.dataset.tab));
      if (btn.dataset.tab === "tab_3d" && currentLayout) update3D();
    });
  }

  /* ------------------------------------------------------------------ */
  /* STL download                                                        */
  /* ------------------------------------------------------------------ */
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
    $("stl_note").textContent = tr("Fichier téléchargé.", "File downloaded.");
  });

  document.addEventListener("languagechange", renderResults);

  /* First run */
  document.addEventListener("DOMContentLoaded", () => {
    $("status").textContent = tr("Calcul en cours…", "Computing…");
    setTimeout(runDesign, 60);
  });
})();
