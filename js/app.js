/* Audio Metamaterial Calculator — UI glue.
 * JMLC-style behaviour: the design recomputes automatically when any
 * parameter changes (debounced); results re-render on language change. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  let currentDesign = null;
  let currentLayout = null;
  let currentRouting = null;
  let currentMonolith = false;
  let currentDiscStack = false;
  let debounceTimer = null;
  let viewerReady = false;
  let stepWorker = null;
  let stepBusy = false;
  let stepOperation = null;
  let stepGeneration = 0;
  let stepResources = null;
  let routingWorker = null;
  let routingGeneration = 0;
  let routingSolids = null;
  let discViewWorker = null;
  let discViewGeneration = 0;
  let discViewState = null;
  let designGeneration = 0;
  let designJob = null;
  let designPending = true;
  let manualWidth = null;
  let manualWidths = [];
  let manualWidthsKey = null;
  let manualWidthStatus = "pending";
  const peaks = [];
  const peakRowOwners = new WeakMap();
  let draggedPeak = null;
  let chartCache = null;
  const lengthIds = ["discD", "faceWidth", "faceHeight",
                     "minch", "wall", "plate", "bed", "stack_depth"];
  const lengthFields = MMCUnits.createLengthFields(
    Object.fromEntries(lengthIds.map((id) => [id, $(id)])));
  const lengthUnit = () => document.querySelector('input[name="length_unit"]:checked').value;
  const lastInputValues = {};
  const unitLabel = () => lengthUnit() === "mm" ? "mm" : tr("po", "in");
  const noDiscStackCandidate = () => tr(
    "Aucun trajet testé ne respecte les contraintes de surface, de profondeur et d'épaisseur des plaques pour les logements borgnes.",
    "No tested path meets the face, depth and plate thickness constraints for blind sockets.");
  function length(value, mmDigits = 1) {
    return lengthUnit() === "mm"
      ? (value * 1000).toFixed(mmDigits) + " mm"
      : (value / 0.0254).toFixed(4) + " " + unitLabel();
  }
  function longLength(value) {
    return lengthUnit() === "mm" ? (value * 100).toFixed(0) + " cm" : length(value);
  }

  const manualWidthMode = () =>
    document.querySelector('input[name="channel_width_mode"]:checked').value === "manual";

  function updateChannelWidthControl() {
    const slider = $("channel_width_slider");
    $("channel_width_manual").hidden = !manualWidthMode();
    slider.disabled = manualWidthStatus !== "ready" || !manualWidths.length;
    if (manualWidthStatus === "ready" && manualWidths.length) {
      slider.max = manualWidths.length - 1;
      slider.value = manualWidths.indexOf(manualWidth);
      const selected = length(manualWidth);
      $("channel_width_value").textContent = selected;
      slider.setAttribute("aria-valuetext", selected);
      $("channel_width_note").textContent = tr(
        `Largeurs compatibles testées : de ${length(manualWidths[0])} à ${length(manualWidths[manualWidths.length - 1])}, par pas de 0,5 mm ; les valeurs incompatibles sont omises. Vérifiez le tranchage et l'impression.`,
        `Tested compatible widths: ${length(manualWidths[0])} to ${length(manualWidths[manualWidths.length - 1])}, in 0.5 mm steps; incompatible values are omitted. Check slicing and printing.`);
    } else {
      $("channel_width_value").textContent = "";
      slider.removeAttribute("aria-valuetext");
      $("channel_width_note").textContent = manualWidthStatus === "pending"
        ? tr("Vérification des largeurs possibles…", "Checking possible widths…")
        : tr("Aucune largeur disponible : vérifiez les paramètres et le message d'erreur.",
             "No width available: check the settings and error message.");
    }
  }

  function updateUnitLabels() {
    for (const label of document.querySelectorAll(".length-unit")) {
      label.textContent = "(" + unitLabel() + ")";
    }
    $("unconstrained_note").textContent = tr(
      `Prototype : largeurs automatiques ${length(0.004)}, ${length(0.006)} ou ${length(0.008)} ; recherche limitée à 256 canaux. La largeur minimale est respectée si les contraintes sont activées.`,
      `Prototype: automatic widths ${length(0.004)}, ${length(0.006)} or ${length(0.008)}; search limited to 256 channels. The minimum width applies when printer constraints are enabled.`);
    $("wall_note").textContent = tr(
      `${length(0.0008)} = deux passes de buse ${length(0.0004)}.`,
      `${length(0.0008)} = two passes of a ${length(0.0004)} nozzle.`);
    updateChannelWidthControl();
  }

  for (const radio of document.querySelectorAll('input[name="length_unit"]')) {
    radio.addEventListener("change", () => {
      lengthFields.setUnit(lengthUnit());
      for (const id of lengthIds) lastInputValues[id] = $(id).value;
      updateUnitLabels();
      if (currentDesign) {
        showSummary(currentDesign);
        showWarnings(currentDesign.uiWarnings || []);
        drawMaze(currentLayout);
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Warning messages (bilingual, from warning codes)                    */
  /* ------------------------------------------------------------------ */
  const WARNING_TEXT = {
    channelBelowPrintable: (w) => tr(
      `Canal de ${length(w.w)} sous la limite imprimable (${length(w.min)}).`,
      `Channel width ${length(w.w)} is below the printable limit (${length(w.min)}).`),
    highFrequencyModel: () => tr(
      "Au-delà de 12 kHz, les prédictions sont extrapolées et n'ont pas été validées expérimentalement ; la diffraction et les jonctions ne sont pas modélisées.",
      "Above 12 kHz, predictions are extrapolated and have not been experimentally validated; diffraction and junctions are not modelled."),
    channelModeCutoff: (w) => tr(
      `La bande atteint la première fréquence de coupure transversale théorique des canaux carrés (~${Math.round(w.cutoff)} Hz) ; le modèle à onde plane devient insuffisant.`,
      `The band reaches the theoretical first transverse cutoff of the square channels (~${Math.round(w.cutoff)} Hz); the plane-wave model becomes insufficient.`),
    lengthClamped: (w) => tr(
      `${w.count} canaux atteignent la longueur minimale de 3 largeurs : leurs accords calculés sont inférieurs aux fréquences cibles.`,
      `${w.count} channels reach the minimum length of 3 widths: their calculated tunings are below their target frequencies.`),
    longestExceedsLayer: (w) => tr(
      `Le canal le plus long (${longLength(w.maxLen)}) dépasse la capacité d'une couche (${longLength(w.perLayer)}) : repliement multi-couches nécessaire.`,
      `Longest channel (${longLength(w.maxLen)}) exceeds one layer's capacity (${longLength(w.perLayer)}): multi-layer folding needed.`),
    belowCausalPanel: (w) => tr(
      `Épaisseur estimée (${length(w.thickness, 0)}) sous la borne causale du panneau idéal (${length(w.dMin, 0)}) : vérifiez la cohérence.`,
      `Estimated thickness (${length(w.thickness, 0)}) is below the ideal panel causal estimate (${length(w.dMin, 0)}): check consistency.`),
    tooTall: (w) => tr(
      `Épaisseur estimée de ${length(w.thickness, 0)} au-delà de la hauteur d'impression (${length(w.maxHeight, 0)}) ; vérifiez aussi les dimensions du routage 3D.`,
      `Estimated thickness ${length(w.thickness, 0)} exceeds the printer height (${length(w.maxHeight, 0)}); also check the 3D routing dimensions.`),
    tooWide: (w) => tr(
      `Dimension de ${length(w.D, 0)} au-delà du plateau (${length(w.bed, 0)}) : vérifiez la faisabilité d'impression.`,
      `Dimension ${length(w.D, 0)} exceeds the bed (${length(w.bed, 0)}): check print feasibility.`),
    belowTarget: (w) => tr(
      `Absorption moyenne idéale du panneau ${w.score.toFixed(2)} sous la cible ${w.target.toFixed(2)} ; ce calcul ne modélise pas le caisson.`,
      `Ideal mean panel absorption ${w.score.toFixed(2)} is below the target ${w.target.toFixed(2)}; this calculation does not model the enclosure.`),
    peakBelowTarget: (w) => tr(
      `La plus faible moyenne échantillonnée dans les zones demandées (${w.score.toFixed(2)}) est sous la cible de recherche ${w.target.toFixed(2)}. Les pics et leur Q ne sont pas garantis.`,
      `The lowest sampled mean in the requested regions (${w.score.toFixed(2)}) is below the search target ${w.target.toFixed(2)}. Peak shapes and Q are not guaranteed.`),
    trackOverflow: (w) => tr(
      `Dans l'aperçu spiralé 2D, les canaux (${longLength(w.needed)} avec cloisons) dépassent la piste disponible (${longLength(w.track)}).`,
      `In the 2D spiral preview, channels (${longLength(w.needed)} incl. walls) exceed the available track (${longLength(w.track)}).`),
    mouthCollision: () => tr(
      "Dans l'aperçu spiralé 2D, une bouche communique avec un autre canal : exports STL et STEP désactivés.",
      "In the 2D spiral preview, a mouth intersects another channel: STL and STEP exports are disabled."),
    routingPreview: (w) => tr(
      `Routage 3D expérimental : ${w.count} trajets isolés, sur ${length(w.depth)} de profondeur hors plaques. Les sections CAO restent à valider pour la fabrication ; le modèle acoustique ignore les coudes et le caisson. Exports désactivés.`,
      `Experimental 3D routing: ${w.count} isolated paths over ${length(w.depth)} depth excluding plates. The CAD sections remain unvalidated for fabrication; the acoustic model omits bends and the enclosure. Exports are disabled.`),
    routingNoRoom: () => tr(
      "Pas assez de surface pour les trajets 3D isolés ; l'aperçu reste monocouche et les exports sont désactivés.",
      "Insufficient face area for isolated 3D paths; the preview remains single-layer and exports are disabled."),
    experimentalShape: () => tr(
      "Forme expérimentale : la spirale utilise seulement une partie de la face. La géométrie n'est pas validée et les exports STL et STEP sont désactivés.",
      "Experimental shape: the spiral uses only part of the face. The geometry is unvalidated and STL and STEP exports are disabled."),
    monolithPreview: () => tr(
      "Prototype monobloc : recherche limitée, trajets schématiques non validés pour fabrication ; exports désactivés. Le modèle acoustique ignore les coudes et le caisson.",
      "Monolithic prototype: limited search, schematic paths not validated for fabrication; exports disabled. The acoustic model omits bends and the enclosure."),
    monolithNoTarget: () => tr(
      "Aucun candidat testé n'atteint la cible : le meilleur candidat acoustique parmi les trajets calculés est affiché.",
      "No tested candidate reaches the target: the best acoustic candidate among the calculated paths is shown."),
    discStackPreview: () => tr(
      "Plaques expérimentales : vérifiez chaque STL dans le trancheur et testez l'étanchéité. Le modèle ignore les coudes, les jonctions et le caisson. Le dégagement et la ventilation du haut-parleur restent à vérifier.",
      "Experimental plates: inspect each STL in the slicer and test for leaks. The model omits bends, junctions and the enclosure. Driver clearance and ventilation must be checked."),
  };

  /* ------------------------------------------------------------------ */
  /* Auto-update wiring                                                  */
  /* ------------------------------------------------------------------ */
  const INPUT_IDS = ["shape", "f1", "f2", "discD", "faceWidth", "faceHeight", "loss",
                     "minch", "wall", "plate", "bed", "stack_depth"];
  const FREQ_MIN = 50, FREQ_MAX = 20000, SLIDER_STEPS = 1000;
  const peakMode = () => document.querySelector('input[name="target_mode"]:checked').value === "peaks";
  const toSlider = (f) => SLIDER_STEPS * Math.log(f / FREQ_MIN) / Math.log(FREQ_MAX / FREQ_MIN);
  const toFrequency = (v) => Math.round(FREQ_MIN * Math.pow(FREQ_MAX / FREQ_MIN, v / SLIDER_STEPS));
  function renderPeakControls() {
    const list = $("peaks_list");
    const invalidValues = new Map();
    for (const row of list.children) {
      const inputs = Array.from(row.querySelectorAll("input"));
      const invalid = inputs.map((input) =>
        input.value === "" || !input.validity.valid ? input.value : null);
      if (invalid.some((value) => value !== null)) invalidValues.set(peakRowOwners.get(row), invalid);
    }
    list.replaceChildren();
    peaks.forEach((peak, index) => {
      const row = document.createElement("div");
      row.className = "peak-row";
      peakRowOwners.set(row, peak);
      const title = document.createElement("strong");
      title.textContent = tr(`Pic ${index + 1}`, `Peak ${index + 1}`);
      row.appendChild(title);
      const fields = {};
      function addField(key, label, value, min, max) {
        const wrapper = document.createElement("label");
        wrapper.textContent = label;
        const input = document.createElement("input");
        input.type = "number";
        input.step = "any";
        input.required = true;
        input.min = min;
        input.max = max;
        input.value = value;
        input.setAttribute("aria-label", title.textContent + " — " + label);
        wrapper.appendChild(input);
        row.appendChild(wrapper);
        fields[key] = input;
      }
      addField("frequency", tr("Fréquence (Hz)", "Frequency (Hz)"), peak.frequency, FREQ_MIN, FREQ_MAX);
      addField("q", "Q", peak.q, 0.5, 50);
      addField("bandwidth", tr("Largeur (Hz)", "Bandwidth (Hz)"),
        peak.frequency / peak.q, peak.frequency / 50, peak.frequency / 0.5);
      const invalid = invalidValues.get(peak);
      if (invalid) {
        ["frequency", "q", "bandwidth"].forEach((key, i) => {
          if (invalid[i] !== null) fields[key].value = invalid[i];
        });
      }
      for (const key of ["frequency", "q", "bandwidth"]) {
        fields[key].addEventListener("input", () => {
          const input = fields[key];
          if (input.value !== "" && input.validity.valid) {
            if (key === "frequency") peak.frequency = input.valueAsNumber;
            if (key === "q") peak.q = input.valueAsNumber;
            if (key === "bandwidth") peak.q = Math.max(0.5, Math.min(50, peak.frequency / input.valueAsNumber));
            fields.bandwidth.min = peak.frequency / 50;
            fields.bandwidth.max = peak.frequency / 0.5;
            if (key !== "bandwidth") fields.bandwidth.value = peak.frequency / peak.q;
            if (key === "bandwidth") fields.q.value = peak.q;
          }
          scheduleUpdate();
        });
      }
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = tr("Supprimer", "Remove");
      remove.setAttribute("aria-label", tr(`Supprimer le pic ${index + 1}`, `Remove peak ${index + 1}`));
      remove.addEventListener("click", () => {
        peaks.splice(index, 1);
        renderPeakControls();
        scheduleUpdate();
      });
      row.appendChild(remove);
      list.appendChild(row);
    });
    $("add_peak").disabled = peaks.length >= 10;
  }
  function addPeak(frequency) {
    if (peaks.length >= 10) {
      $("status").textContent = tr("Maximum de 10 pics atteint.", "Maximum of 10 peaks reached.");
      return;
    }
    peaks.push({ frequency, q: 4 });
    renderPeakControls();
    scheduleUpdate();
  }
  $("add_peak").addEventListener("click", () =>
    addPeak(peaks.length ? Math.min(FREQ_MAX, Math.round(peaks[peaks.length - 1].frequency * 1.5)) : 1000));
  for (const radio of document.querySelectorAll('input[name="target_mode"]')) {
    radio.addEventListener("change", () => {
      $("band_controls").hidden = peakMode();
      $("peak_controls").hidden = !peakMode();
      $("peak_chart_note").hidden = !peakMode();
      $("chart").classList.toggle("peak-editing", peakMode());
      if (peakMode()) document.querySelector('[data-tab="tab_curve"]').click();
      renderPeakControls();
      scheduleUpdate();
    });
  }
  function syncFrequencyBand() {
    for (const id of ["f1", "f2"]) {
      const number = $(id), slider = $(id + "_slider");
      if (number.value !== "" && number.validity.valid) {
        slider.value = toSlider(+number.value);
        slider.setAttribute("aria-valuetext", number.value + " Hz");
      }
    }
    const band = document.querySelector(".frequency-band");
    band.style.setProperty("--band-start", (+$("f1_slider").value / 10) + "%");
    band.style.setProperty("--band-end", (+$("f2_slider").value / 10) + "%");
  }
  for (const id of ["f1", "f2"]) {
    const number = $(id);
    const slider = $(id + "_slider");
    slider.addEventListener("input", () => {
      let value = toFrequency(+slider.value);
      const other = $(id === "f1" ? "f2" : "f1");
      if (id === "f1" && other.value !== "" && other.validity.valid) {
        value = Math.min(value, Math.ceil(+other.value / 1.1) - 1);
      } else if (id === "f2") {
        value = Math.max(value, 200);
        if (other.value !== "" && other.validity.valid) {
          value = Math.max(value, Math.floor(+other.value * 1.1) + 1);
        }
        value = Math.min(value, FREQ_MAX);
      }
      number.value = value;
      syncFrequencyBand();
      scheduleUpdate();
    });
    number.addEventListener("input", syncFrequencyBand);
  }
  syncFrequencyBand();
  for (const id of INPUT_IDS) {
    lastInputValues[id] = $(id).value;
    $(id).addEventListener("input", () => {
      lastInputValues[id] = $(id).value;
      scheduleUpdate();
    });
    $(id).addEventListener("change", () => {
      if ($(id).value !== lastInputValues[id]) {
        lastInputValues[id] = $(id).value;
        scheduleUpdate();
      }
    });
  }
  $("shape").addEventListener("change", () => {
    const shape = $("shape").value;
    $("diameter_field").hidden = shape !== "circle";
    $("width_field").hidden = shape === "circle";
    $("height_field").hidden = shape !== "rectangle";
  });
  $("printer_enabled").addEventListener("change", () => {
    const enabled = $("printer_enabled").checked;
    $("printer_controls").disabled = !enabled;
    updateUnitLabels();
    scheduleUpdate();
  });
  $("parallel_enabled").addEventListener("change", scheduleUpdate);
  for (const radio of document.querySelectorAll('input[name="channel_width_mode"]')) {
    radio.addEventListener("change", () => {
      if (manualWidthMode() && manualWidth === null && currentDesign) {
        manualWidth = currentDesign.channelWidth;
      }
      updateChannelWidthControl();
      scheduleUpdate();
    });
  }
  $("channel_width_slider").addEventListener("input", () => {
    manualWidth = manualWidths[+$("channel_width_slider").value];
    updateChannelWidthControl();
    scheduleUpdate(true);
  });
  for (const radio of document.querySelectorAll('input[name="tool_mode"]')) {
    radio.addEventListener("change", () => {
      const absorption = radio.value === "absorption" && radio.checked;
      $("absorption_panel").hidden = !absorption;
      $("absorption_intro").hidden = !absorption;
      $("absorption_footer").hidden = !absorption;
      $("diffusion_panel").hidden = absorption;
      if (absorption && viewerReady) MMC.viewer3d.resize();
    });
  }

  function optimizeInWorkers(options, monolith, discStack) {
    return new Promise((resolve, reject) => {
      const widths = monolith || discStack ? MMC.monolithWidths(options) : MMC.channelWidths(options);
      if (!widths.length) {
        reject(new Error("No channel configuration fits the absorber face."));
        return;
      }
      const count = Math.min(widths.length, Math.max(1, Math.min(4, navigator.hardwareConcurrency || 2)));
      const results = new Array(count);
      let completed = 0;
      let settled = false;
      const workers = [];
      function finish(error, result) {
        if (settled) return;
        settled = true;
        for (const worker of workers) worker.terminate();
        if (designJob && designJob.workers === workers) designJob = null;
        if (error) reject(error); else resolve(result);
      }
      designJob = { workers, cancel: () => finish(new Error("Calculation cancelled.")) };
      let workerUrl;
      try {
        if (typeof globalThis.MMC_DESIGN_WORKER_SOURCE !== "string") {
          throw new Error("Local optimization worker source is missing.");
        }
        workerUrl = URL.createObjectURL(new Blob([globalThis.MMC_DESIGN_WORKER_SOURCE],
          { type: "text/javascript" }));
        for (let i = 0; i < count; i++) {
          const worker = new Worker(workerUrl);
          workers.push(worker);
          const subset = widths.filter((_, index) => index % count === i);
          worker.onmessage = ({ data }) => {
            if (!data || typeof data !== "object") {
              finish(new Error("Invalid optimization worker result."));
              return;
            }
            if (data.error) {
              finish(new Error(data.error));
              return;
            }
            if (monolith || discStack) {
              if (!data.result || !Number.isInteger(data.result.tested)) {
                finish(new Error("Invalid optimization worker result."));
                return;
              }
              results[i] = data.result;
              if (++completed === count) {
                const merged = MMC.mergeMonolithResults(results, options.ATarget === undefined ? 0.9 : options.ATarget);
                const candidate = merged.best || merged.bestAttempt;
                if (!candidate) finish(new Error(discStack
                  ? noDiscStackCandidate()
                  : "No channel configuration fits the absorber face."));
                else {
                  MMC.restoreDesign(candidate.design, options.air);
                  finish(null, { ...candidate, feasible: merged.feasible });
                }
              }
              return;
            }
            if (!data.empty && (!data.design || !Number.isFinite(data.design.score) ||
                !subset.includes(data.design.channelWidth))) {
              finish(new Error("Invalid optimization worker result."));
              return;
            }
            results[i] = data.design || null;
            if (++completed === count) {
              const best = results.reduce((a, b) => b && (!a || b.score > a.score ||
                (b.score === a.score && widths.indexOf(b.channelWidth) < widths.indexOf(a.channelWidth)))
                ? b : a, null);
              if (!best) finish(new Error("No channel configuration fits the absorber face."));
              else finish(null, MMC.restoreDesign(best, options.air));
            }
          };
          worker.onerror = (event) => {
            event.preventDefault();
            finish(new Error(event.message || "Optimization worker failed."));
          };
          worker.onmessageerror = () => finish(new Error("Invalid optimization worker message."));
          worker.postMessage({ options, widths: subset,
            operation: discStack ? "disc-stack" : monolith ? "monolith" : "design", counts: MMC.MONOLITH_COUNTS });
        }
      } catch (error) {
        finish(error);
      } finally {
        if (workerUrl) URL.revokeObjectURL(workerUrl);
      }
    });
  }

  function scheduleUpdate(fromWidthSlider = false) {
    clearTimeout(debounceTimer);
    designGeneration++;
    if (designJob) designJob.cancel();
    if (manualWidthMode() && fromWidthSlider !== true) {
      manualWidthStatus = "pending";
      updateChannelWidthControl();
    }
    routingGeneration++;
    if (routingWorker) routingWorker.terminate();
    routingWorker = null;
    routingSolids = null;
    clearDiscView();
    designPending = true;
    updateDiscProgress();
    currentDesign = null;
    currentLayout = null;
    currentRouting = null;
    currentMonolith = false;
    currentDiscStack = false;
    if (viewerReady) MMC.viewer3d.clearPart();
    $("summary").hidden = true;
    $("warnings").innerHTML = "";
    $("route3d_note").hidden = true;
    $("single_channel_field").hidden = true;
    drawMaze(null);
    if (peakMode()) drawChart(null);
    else {
      const chart = $("chart");
      chart.getContext("2d").clearRect(0, 0, chart.width, chart.height);
    }
    if (stepBusy) {
      const cancelled = stepOperation;
      stepGeneration++;
      if (stepWorker) stepWorker.terminate();
      stepWorker = null;
      stepBusy = false;
      stepOperation = null;
      if (cancelled === "disc-step") {
        $("disc_step_note").textContent = tr("Export STEP annulé : paramètres modifiés.",
                                            "STEP export cancelled: parameters changed.");
      } else if (cancelled === "disc-stl") {
        $("disc_note").textContent = tr("Export STL annulé : paramètres modifiés.",
                                       "STL export cancelled: parameters changed.");
      } else {
        $("step_note").textContent = tr("Export STEP annulé : paramètres modifiés.",
                                        "STEP export cancelled: parameters changed.");
      }
    } else {
      $("step_note").textContent = "";
      $("disc_step_note").textContent = "";
    }
    $("disc_step_progress").hidden = true;
    $("discStepCancel").hidden = true;
    $("stlBtn").disabled = true;
    $("stepBtn").disabled = true;
    $("discBtn").disabled = true;
    $("discStepBtn").disabled = true;
    $("disc_export").hidden = false;
    $("disc_pin_count").textContent = "";
    $("status").textContent = tr("Calcul en cours…", "Computing…");
    debounceTimer = setTimeout(runDesign, 450);
  }

  function readPrinter() {
    return {
      minChannel: lengthFields.readMm("minch") * 1e-3,
      wall: lengthFields.readMm("wall") * 1e-3,
      plate: lengthFields.readMm("plate") * 1e-3,
      bed: lengthFields.readMm("bed") * 1e-3,
    };
  }

  function findManualWidths(options) {
    if (!$("parallel_enabled").checked) {
      return Promise.resolve(MMC.feasibleDiscStackWidths(options, MMC.MONOLITH_COUNTS));
    }
    return new Promise((resolve, reject) => {
      let worker, url;
      let settled = false;
      function finish(error, widths) {
        if (settled) return;
        settled = true;
        if (worker) worker.terminate();
        if (designJob && designJob.worker === worker) designJob = null;
        if (error) reject(error); else resolve(widths);
      }
      try {
        if (typeof globalThis.MMC_DESIGN_WORKER_SOURCE !== "string") {
          throw new Error("Local optimization worker source is missing.");
        }
        url = URL.createObjectURL(new Blob([globalThis.MMC_DESIGN_WORKER_SOURCE],
          { type: "text/javascript" }));
        worker = new Worker(url);
        designJob = { worker, cancel: () => finish(new Error("Calculation cancelled.")) };
        worker.onmessage = ({ data }) => {
          if (!data || data.error) {
            finish(new Error(data && data.error ? data.error : "Invalid width search result."));
          } else if (!Array.isArray(data.widths) || data.widths.some((width, index) =>
            !Number.isFinite(width) || width < 0.001 || width > 0.008 ||
            (index > 0 && width <= data.widths[index - 1]))) {
            finish(new Error("Invalid width search result."));
          } else {
            finish(null, data.widths);
          }
        };
        worker.onerror = (event) => {
          event.preventDefault();
          finish(new Error(event.message || "Width search worker failed."));
        };
        worker.onmessageerror = () => finish(new Error("Invalid width search worker message."));
        worker.postMessage({ operation: "disc-stack-widths", options, counts: MMC.MONOLITH_COUNTS });
      } catch (error) {
        finish(error);
      } finally {
        if (url) URL.revokeObjectURL(url);
      }
    });
  }

  async function runDesign() {
    const generation = designGeneration;
    try {
      if (peakMode() && !peaks.length) {
        designPending = false;
        if (manualWidthMode()) {
          manualWidthStatus = "unavailable";
          updateChannelWidthControl();
        }
        updateDiscProgress();
        $("status").textContent = tr("Ajoutez au moins un pic sur le graphique ou avec le bouton.",
                                     "Add at least one peak on the graph or with the button.");
        return;
      }
      if (peakMode() && Array.from($("peaks_list").querySelectorAll("input")).some(
        (input) => input.value === "" || !input.validity.valid)) {
        throw new Error(tr("Vérifiez les fréquences, Q et largeurs des pics.",
                           "Check the peak frequencies, Q values and bandwidths."));
      }
      const shape = $("shape").value;
      const dimensions = shape === "circle" ? ["discD"] :
        shape === "square" ? ["faceWidth"] : ["faceWidth", "faceHeight"];
      if (!dimensions.every((id) => $(id).value !== "" && $(id).validity.valid)) {
        throw new Error(tr("Les dimensions doivent respecter les limites indiquées.",
                           "Dimensions must be within the specified limits."));
      }
      const opt = {
        f1: +$("f1").value,
        f2: +$("f2").value,
        mode: "enclosure",
        shape: shape,
        D: lengthFields.readMm("discD") * 1e-3,
        faceWidth: lengthFields.readMm("faceWidth") * 1e-3,
        faceHeight: lengthFields.readMm("faceHeight") * 1e-3,
        lossFactor: +$("loss").value,
        enforcePrinterConstraints: $("printer_enabled").checked,
      };
      if (peakMode()) opt.peaks = peaks.map((peak) => ({ ...peak }));
      if (opt.enforcePrinterConstraints) {
        if (!["minch", "wall", "plate", "bed"].every((id) => $(id).value !== "" && $(id).validity.valid)) {
          throw new Error(tr("Les contraintes d'impression doivent respecter les limites indiquées.",
                             "Printer constraints must be within the specified limits."));
        }
        opt.printer = readPrinter();
      }
      if ($("loss").value === "" || !$("loss").validity.valid) {
        throw new Error(tr("Le facteur de pertes doit respecter les limites indiquées.",
                           "Loss factor must be within the specified limits."));
      }
      if (!peakMode() && !["f1", "f2"].every((id) => $(id).value !== "" && $(id).validity.valid)) {
        throw new Error(tr("Les fréquences doivent respecter les limites indiquées.",
                           "Frequencies must be within the specified limits."));
      }
      if (!peakMode() && (!(opt.f1 > 0) || !(opt.f2 > opt.f1 * 1.1))) {
        throw new Error(tr("f2 doit être nettement supérieure à f1.",
                           "f2 must be well above f1."));
      }

      const monolith = false;
      const discStack = true;
      if (discStack) {
        if ($("stack_depth").value === "" || !$("stack_depth").validity.valid) {
          throw new Error(tr("La profondeur maximale est invalide.", "Maximum depth is invalid."));
        }
        opt.maxStackDepth = lengthFields.readMm("stack_depth") * 1e-3;
      }
      if (manualWidthMode()) {
        const key = JSON.stringify(opt);
        if (key !== manualWidthsKey) {
          const widths = await findManualWidths(opt);
          if (generation !== designGeneration) return;
          manualWidths = widths;
          manualWidthsKey = key;
        }
        if (!manualWidths.length) {
          throw new Error(tr(
            "Aucune largeur testée ne respecte le routage, la profondeur, le plateau et l'épaisseur des plaques pour les logements borgnes.",
            "No tested width meets the routing, depth, print bed and plate thickness constraints for blind sockets."));
        }
        const desired = manualWidth === null ? 0.004 : manualWidth;
        manualWidth = manualWidths.reduce((best, width) =>
          Math.abs(width - desired) < Math.abs(best - desired) ? width : best);
        manualWidthStatus = "ready";
        updateChannelWidthControl();
        opt.channelWidth = manualWidth;
      }
      let candidate;
      if ($("parallel_enabled").checked) {
        try {
          candidate = await optimizeInWorkers(opt, monolith, discStack);
        } catch (error) {
          if (generation !== designGeneration) return;
          if (error.message === "No channel configuration fits the absorber face." ||
              (discStack && error.message === noDiscStackCandidate())) throw error;
          throw new Error(tr("Calcul parallèle impossible ; désactivez-le pour réessayer : ",
                             "Parallel calculation failed; disable it to retry: ") + error.message);
        }
      } else {
        if (monolith || discStack) {
          const result = discStack
            ? MMC.optimizeDiscStack(opt, MMC.monolithWidths(opt), MMC.MONOLITH_COUNTS)
            : MMC.optimizeMonolith(opt, MMC.monolithWidths(opt), MMC.MONOLITH_COUNTS);
          const chosen = result.best || result.bestAttempt;
          if (!chosen) throw new Error(discStack
            ? noDiscStackCandidate()
            : "No channel configuration fits the absorber face.");
          candidate = { ...chosen, feasible: result.feasible };
        } else {
          candidate = MMC.designAbsorber(opt);
        }
      }
      if (generation !== designGeneration) return;
      currentMonolith = monolith || discStack;
      currentDiscStack = discStack;
      currentDesign = currentMonolith ? candidate.design : candidate;
      const warnings = currentDesign.warnings.slice();
      currentRouting = null;

      if (currentMonolith) {
        currentRouting = candidate.route;
        currentLayout = null;
        const irrelevant = ["longestExceedsLayer", "belowCausalPanel", "tooTall"];
        for (let i = warnings.length - 1; i >= 0; i--) {
          if (irrelevant.includes(warnings[i].code)) warnings.splice(i, 1);
        }
        if (monolith && opt.enforcePrinterConstraints && currentRouting.totalHeight > currentDesign.printer.maxHeight) {
          warnings.push({ code: "tooTall", thickness: currentRouting.totalHeight,
            maxHeight: currentDesign.printer.maxHeight });
        }
        warnings.push({ code: discStack ? "discStackPreview" : "monolithPreview" });
        if (!candidate.feasible) warnings.push({ code: "monolithNoTarget" });
        $("stlBtn").disabled = true;
        $("stepBtn").disabled = true;
        $("stl_note").textContent = "";
        if (discStack) {
          $("disc_export").hidden = false;
          $("disc_index").max = currentRouting.discCount;
          $("disc_index").value = 1;
          $("disc_view_index").max = currentRouting.discCount;
          $("disc_view_index").value = 1;
          $("discBtn").disabled = false;
          $("discStepBtn").disabled = false;
          $("disc_note").textContent = "";
        }
      } else {
        currentLayout = MMC.layoutDisc(currentDesign);
        warnings.push.apply(warnings, currentLayout.warnings);
        const mouthCollision = MMC.mouthCollisions(currentLayout);
        if (mouthCollision) warnings.push({ code: "mouthCollision" });
        if (currentDesign.nLayers > 1) {
          try {
            currentRouting = MMC.routeChannels3D(currentDesign);
            warnings.push({ code: "routingPreview", count: currentRouting.channels.length,
                            depth: currentRouting.depth });
          } catch (error) {
            if (error.message !== "Not enough face area for isolated 3D channels.") throw error;
            warnings.push({ code: "routingNoRoom" });
          }
        }
        if (shape !== "circle") warnings.push({ code: "experimentalShape" });
        $("stlBtn").disabled =
          currentLayout.placed < currentDesign.lengths.length || currentDesign.nLayers > 1 ||
          shape !== "circle" || mouthCollision;
        $("stepBtn").disabled = $("stlBtn").disabled;
        $("stl_note").textContent = "";
      }
      currentDesign.uiWarnings = warnings;

      designPending = false;
      renderResults();
      $("status").textContent = "";
    } catch (e) {
      if (generation !== designGeneration) return;
      if (manualWidthMode() && manualWidthStatus === "pending") {
        manualWidthStatus = "unavailable";
        updateChannelWidthControl();
      }
      currentDesign = null;
      currentLayout = null;
      currentRouting = null;
      designPending = false;
      updateDiscProgress();
      $("stlBtn").disabled = true;
      $("stepBtn").disabled = true;
      $("discBtn").disabled = true;
      $("discStepBtn").disabled = true;
      if (viewerReady) MMC.viewer3d.clearPart();
      $("summary").hidden = true;
      $("warnings").innerHTML = "";
      drawMaze(null);
      if (peakMode()) drawChart(null);
      else {
        const chart = $("chart");
        chart.getContext("2d").clearRect(0, 0, chart.width, chart.height);
      }
      let message = e.message;
      if (message === "Face too small or too elongated for the spiral.") {
        message = tr("La face est trop petite ou trop allongée pour la spirale.",
                     "Face too small or too elongated for the spiral.");
      } else if (message === "No channel configuration fits the absorber face.") {
        message = tr("Aucune configuration de canaux ne tient sur la face de l'absorbeur.",
                     message);
      }
      $("status").textContent = tr("Erreur : ", "Error: ") + message;
    }
  }

  function renderResults() {
    if (!currentDesign) return;
    if (currentDiscStack) {
      const count = MMC.discStackPins(currentDesign.faceWidth, currentDesign.faceHeight, currentDesign.shape).length;
      const total = count * (currentRouting.discCount - 1);
      $("disc_pin_count").textContent = tr(
        `${count} pions par jonction, ${total} au total ; espacement maximal sur le contour : 100 mm.`,
        `${count} pins per joint, ${total} total; maximum spacing along the perimeter: 100 mm.`);
    }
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
      tr("Application      : absorbeur dans un caisson", "Application      : enclosure absorber"),
      tr("Face             : ", "Face             : ") +
      (d.shape === "circle"
        ? tr("cercle Ø ", "circle Ø ") + length(d.D)
        : (d.shape === "square" ? tr("carré ", "square ") : tr("rectangle ", "rectangle ")) +
          (lengthUnit() === "mm" ? (d.faceWidth * 1000).toFixed(1) : (d.faceWidth / 0.0254).toFixed(4)) +
          " × " + length(d.faceHeight)),
      d.peaks ? tr("Objectif         : pics personnalisés", "Objective        : custom peaks") :
        tr("Bande            : ", "Band             : ") + `${d.f1.toFixed(0)} – ${d.f2.toFixed(0)} Hz`,
      tr("Canaux           : ", "Channels         : ") +
      `${L.length} × ${length(d.channelWidth)}` +
      tr(" (carrés, φ = ", " (square, φ = ") + d.phiTotal.toFixed(2) + ")",
      tr("Longueurs        : ", "Lengths          : ") +
      `${length(Math.min.apply(null, L), 0)} – ` +
      `${length(Math.max.apply(null, L), 0)}` +
      tr(" (total ", " (total ") + longLength(sum) + ")",
      tr("Accords          : ", "Tuning           : ") +
      `${d.frequencies[0].toFixed(0)} – ` +
      `${d.frequencies[d.frequencies.length - 1].toFixed(0)} Hz` +
      (currentDiscStack ? tr(" (fondamentaux approximatifs)", " (approximate fundamentals)") :
        tr(" (fondamentaux, espacement log)", " (fundamentals, log-spaced)")),
      d.peaks ? "" : tr("Borne théorique (incidence normale) : ", "Theoretical bound (normal incidence) : ") +
        length(d.dMinCausal) +
        tr(" minimum pour une absorption plate", " minimum for flat absorption"),
      currentMonolith
        ? (currentDiscStack ? (d.shape === "circle" ? tr("Disques assemblés : ", "Assembled discs: ") :
          tr("Plaques assemblées : ", "Assembled plates: ")) :
          tr("Monobloc expérimental : ", "Experimental monolith: ")) +
          length(currentRouting.totalHeight) +
          tr(" de profondeur, ", " deep, ") + (currentDiscStack ? currentRouting.discCount : currentRouting.layerCount) +
          (currentDiscStack ? (d.shape === "circle" ? tr(" disques", " discs") :
            tr(" plaques", " plates")) : tr(" niveaux de trajet", " path levels"))
        : (d.nLayers > 1
          ? tr("Estimation du modèle (hors trajet 3D) : ", "Model estimate (not the 3D path) : ")
          : tr("Pièce estimée    : ", "Estimated part   : ")) +
          d.nLayers + tr(" couche(s), ~", " layer(s), ~") +
          length(d.thickness) + tr(" d'épaisseur", " thick"),
      d.peaks
        ? tr("Plus faible α moyen échantillonné des zones : ", "Lowest sampled mean α among target regions: ") + d.score.toFixed(3)
        : tr("α moyen idéal du panneau : ", "Ideal mean panel α : ") +
          d.score.toFixed(3) + tr(" sur la bande", " over the band"),
    ].filter(Boolean);
    if (d.peaks) {
      d.peakResults.forEach((peak, i) => lines.push(
        tr(`Pic ${i + 1} demandé : `, `Requested peak ${i + 1}: `) +
        `${peak.frequency.toFixed(1)} Hz, Q ${peak.q.toFixed(2)}, Δf ${peak.bandwidth.toFixed(1)} Hz` +
        tr(" ; α calculé au centre / moyen échantillonné : ", "; calculated centre / sampled mean α: ") +
        `${peak.centerAbsorption.toFixed(3)} / ${peak.meanAbsorption.toFixed(3)}`));
    }
    if (currentDiscStack) {
      const area = d.shape === "circle" ? Math.PI * (d.D / 2) ** 2 : d.faceWidth * d.faceHeight;
      const litres = area * currentRouting.totalHeight * 1000;
      lines.push(tr("Volume enveloppe : ", "Envelope volume: ") + litres.toFixed(2) +
        (d.shape === "circle"
          ? tr(" L (cylindre extérieur, non corrigé des canaux)", " L (outer cylinder, channels not subtracted)")
          : tr(" L (pavé extérieur, non corrigé des canaux)", " L (outer box, channels not subtracted)")));
    }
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

    const fMin = peakMode() ? FREQ_MIN : Math.max(d.f1 * 0.4, 50);
    const fMax = peakMode() ? FREQ_MAX : Math.min(d.f2 * 1.6, d.f2 > 12000 ? 20000 : 12000);
    const n = peakMode() ? 1600 : 400;
    const freqs = [];
    for (let i = 0; i < n; i++) {
      freqs.push(fMin * Math.pow(fMax / fMin, i / (n - 1)));
    }
    if (d && (!chartCache || chartCache.design !== d || chartCache.fMin !== fMin ||
        chartCache.fMax !== fMax || chartCache.n !== n)) {
      chartCache = { design: d, fMin, fMax, n, alpha: d.absorption(freqs) };
    }
    const alpha = d ? chartCache.alpha : null;
    const X = (f) => mL + (Math.log(f / fMin) / Math.log(fMax / fMin)) *
      (W - mL - mR);
    const Y = (a) => mT + (1 - a) * (H - mT - mB);

    if (peakMode()) {
      ctx.fillStyle = "rgba(255, 90, 90, 0.08)";
      for (const band of peaks.length ? MMC.peakBands(peaks) : []) {
        ctx.fillRect(X(band.low), mT, X(band.high) - X(band.low), H - mT - mB);
      }
    } else {
      ctx.fillStyle = "rgba(165, 207, 45, 0.07)";
      ctx.fillRect(X(d.f1), mT, X(d.f2) - X(d.f1), H - mT - mB);
    }

    ctx.strokeStyle = "#343a34";
    ctx.fillStyle = "#a7ada5";
    ctx.font = "11px Arial";
    ctx.textAlign = "center";
    for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]) {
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

    if (peakMode() && peaks.length) {
      const targetFreqs = freqs.concat(peaks.map((peak) => peak.frequency)).sort((a, b) => a - b);
      ctx.strokeStyle = "#ff5a5a";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 4]);
      ctx.beginPath();
      targetFreqs.forEach((f, i) => {
        const target = Math.max(...peaks.map((peak) => {
          const ratio = f / peak.frequency;
          return 1 / (1 + (peak.q * (ratio - 1 / ratio)) ** 2);
        }));
        if (i === 0) ctx.moveTo(X(f), Y(target)); else ctx.lineTo(X(f), Y(target));
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (alpha) {
      ctx.strokeStyle = "#a5cf2d";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const x = X(freqs[i]), y = Y(Math.max(alpha[i], 0));
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.lineWidth = 1;
    if (peakMode()) {
      ctx.fillStyle = "#ff5a5a";
      ctx.strokeStyle = "#ff5a5a";
      peaks.forEach((peak, i) => {
        const x = X(peak.frequency);
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(x, mT + 16); ctx.lineTo(x, H - mB); ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(x, mT + 8, 7, 0, 2 * Math.PI);
        ctx.fill();
        ctx.fillStyle = "#151515";
        ctx.font = "bold 9px Arial";
        ctx.fillText(String(i + 1), x, mT + 11);
        ctx.fillStyle = "#ff5a5a";
      });
    }
  }

  function chartPointerPosition(event) {
    const canvas = $("chart"), rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * canvas.width / rect.width,
      y: (event.clientY - rect.top) * canvas.height / rect.height };
  }
  function chartFrequency(x) {
    const canvas = $("chart"), fraction = Math.max(0, Math.min(1, (x - 56) / (canvas.width - 72)));
    return Math.round(FREQ_MIN * Math.pow(FREQ_MAX / FREQ_MIN, fraction));
  }
  $("chart").addEventListener("pointerdown", (event) => {
    if (!peakMode() || event.button !== 0) return;
    const canvas = $("chart"), point = chartPointerPosition(event);
    if (point.x < 56 || point.x > canvas.width - 16 || point.y < 14 || point.y > canvas.height - 44) return;
    const index = peaks.findIndex((peak) => {
      const x = 56 + Math.log(peak.frequency / FREQ_MIN) / Math.log(FREQ_MAX / FREQ_MIN) * (canvas.width - 72);
      return Math.hypot(point.x - x, point.y - 22) <= 14;
    });
    if (index >= 0) {
      draggedPeak = { index, pointerId: event.pointerId };
      canvas.setPointerCapture(event.pointerId);
    } else {
      addPeak(chartFrequency(point.x));
    }
    event.preventDefault();
  });
  $("chart").addEventListener("pointermove", (event) => {
    if (!draggedPeak || draggedPeak.pointerId !== event.pointerId) return;
    peaks[draggedPeak.index].frequency = chartFrequency(chartPointerPosition(event).x);
    renderPeakControls();
    drawChart(currentDesign);
  });
  function finishPeakDrag(event) {
    if (!draggedPeak || draggedPeak.pointerId !== event.pointerId) return;
    draggedPeak = null;
    scheduleUpdate();
  }
  $("chart").addEventListener("pointerup", finishPeakDrag);
  $("chart").addEventListener("pointercancel", finishPeakDrag);

  function clearDiscView() {
    discViewGeneration++;
    if (discViewWorker) discViewWorker.terminate();
    discViewWorker = null;
    discViewState = null;
    MMC.discFaceView.clear();
  }

  function updateDiscFace() {
    const input = $("disc_view_index");
    const index = Number(input.value) - 1;
    if (input.value === "" || !input.validity.valid || !Number.isInteger(index) ||
        index < 0 || index >= currentRouting.discCount) {
      clearDiscView();
      $("disc_dimensions").hidden = true;
      $("mazeInfo").textContent = tr("Numéro de plaque invalide.", "Invalid plate number.");
      return;
    }
    const cap = index === currentRouting.layerCount;
    const faceDimensions = currentDesign.shape === "circle"
      ? tr("Diamètre nominal : ", "Nominal diameter: ") + length(currentDesign.D)
      : tr("Face nominale : ", "Nominal face: ") +
        length(currentDesign.faceWidth) + " × " + length(currentDesign.faceHeight);
    $("disc_dimensions").textContent = [
      faceDimensions,
      (cap ? tr("Épaisseur du couvercle : ", "Cap thickness: ") :
        tr("Épaisseur de la plaque : ", "Plate thickness: ")) +
        length(cap ? currentRouting.capThickness : currentRouting.width + currentRouting.plate),
      tr("Profondeur assemblée : ", "Assembled depth: ") + length(currentRouting.totalHeight),
      tr("Vérifiez les repères en relief au tranchage.", "Check raised marks in the slicer."),
    ].join("\n");
    $("disc_dimensions").hidden = false;
    if (!$("tab_maze").classList.contains("active")) return;
    const cached = routingSolids && routingSolids.meshes && routingSolids.meshes[index];
    if (cached && (!discViewState || discViewState.mesh !== cached)) {
      clearDiscView();
      discViewState = { index, mesh: cached };
    }
    if (!discViewState || discViewState.index !== index) {
      clearDiscView();
      discViewState = { index, loading: true };
      startDiscFace(index);
    }
    if (discViewState.loading) {
      $("mazeInfo").textContent = tr("Construction CAO de la plaque en cours…", "Building the plate CAD view…");
    } else if (discViewState.error) {
      $("mazeInfo").textContent = tr("Échec de la vue de la plaque : ", "Plate view failed: ") + discViewState.error;
    } else {
      try {
        MMC.discFaceView.show($("disc_face_canvas"), discViewState.mesh, currentDesign.D, $("disc_view_face").value);
        $("mazeInfo").textContent = tr(
          "Vue CAO dans l'orientation assemblée : les zones plus profondes sont assombries ; les pions séparés ne sont pas représentés.",
          "CAD view in assembled orientation: deeper areas are darker; separate pins are not shown.");
      } catch (error) {
        clearDiscView();
        discViewState = { index, error: error.message || String(error) };
        $("mazeInfo").textContent = tr("Échec de la vue de la plaque : ", "Plate view failed: ") + discViewState.error;
      }
    }
  }

  async function startDiscFace(index) {
    const generation = discViewGeneration;
    const design = { shape: currentDesign.shape, faceWidth: currentDesign.faceWidth,
      faceHeight: currentDesign.faceHeight };
    const routing = currentRouting;
    try {
      await loadStepResources();
      if (generation !== discViewGeneration) return;
      const url = URL.createObjectURL(new Blob([globalThis.MMC_STEP_WORKER_SOURCE],
        { type: "text/javascript" }));
      try {
        discViewWorker = new Worker(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      const worker = discViewWorker;
      function finish(result) {
        if (generation !== discViewGeneration) return;
        worker.terminate();
        discViewWorker = null;
        discViewState = { index, ...result };
        if (currentDiscStack && currentRouting) updateDiscFace();
      }
      worker.onmessage = ({ data }) => {
        if (data && data.error) finish({ error: data.error });
        else if (data && data.mesh && data.mesh.positions && data.mesh.indices &&
                 data.mesh.positions.length && data.mesh.indices.length) finish({ mesh: data.mesh });
        else finish({ error: "Invalid CAD disc view result." });
      };
      worker.onerror = (event) => {
        event.preventDefault();
        finish({ error: event.message || "CAD worker failed." });
      };
      worker.onmessageerror = () => finish({ error: "Invalid CAD disc view message." });
      worker.postMessage({ operation: "disc-stack-face-preview", design, routing, index,
        binary: globalThis.MMC_OCCT_BASE64 });
    } catch (error) {
      if (generation !== discViewGeneration) return;
      if (discViewWorker) discViewWorker.terminate();
      discViewWorker = null;
      discViewState = { index, error: error.message || String(error) };
      updateDiscFace();
    }
  }

  function drawMaze(layout) {
    const cv = $("maze"), ctx = cv.getContext("2d");
    ctx.fillStyle = "#0c0e0d";
    ctx.fillRect(0, 0, cv.width, cv.height);
    $("disc_view_controls").hidden = !currentDiscStack;
    $("disc_face_canvas").hidden = !currentDiscStack;
    cv.hidden = currentDiscStack;
    if (currentDiscStack && currentRouting) {
      $("side_view").hidden = true;
      updateDiscFace();
      return;
    }
    if (currentMonolith && currentRouting) {
      const d = currentDesign, route = currentRouting;
      const S = Math.min((cv.width - 80) / d.faceWidth, (cv.height - 80) / d.faceHeight);
      const tx = (x) => cv.width / 2 + x * S;
      const ty = (y) => cv.height / 2 - y * S;
      ctx.strokeStyle = "#899989";
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (d.shape === "circle") ctx.arc(cv.width / 2, cv.height / 2, d.faceWidth * S / 2, 0, 2 * Math.PI);
      else ctx.rect(tx(-d.faceWidth / 2), ty(d.faceHeight / 2), d.faceWidth * S, d.faceHeight * S);
      ctx.stroke();
      const z = (currentDiscStack ? route.pathHeight : route.totalHeight) - route.plate - route.width / 2;
      ctx.strokeStyle = "#a5cf2d";
      ctx.lineWidth = Math.max(1, route.width * S / 3);
      for (const channel of route.channels) {
        ctx.beginPath();
        for (let i = 1; i < channel.points.length; i++) {
          const a = channel.points[i - 1], b = channel.points[i];
          if (Math.abs(a[2] - z) < 1e-10 && Math.abs(b[2] - z) < 1e-10) {
            ctx.moveTo(tx(a[0]), ty(a[1]));
            ctx.lineTo(tx(b[0]), ty(b[1]));
          }
        }
        ctx.stroke();
      }
      $("side_view").hidden = true;
      $("mazeInfo").textContent = tr("Trajets du premier niveau uniquement ; les autres sont reliés en profondeur.",
        "First-level paths only; other levels are connected in depth.");
      return;
    }
    if (!layout) {
      $("side_view").hidden = true;
      $("mazeInfo").textContent = tr(
        "Aucun labyrinthe 2D disponible.",
        "No 2D maze is available.");
      return;
    }
    const d = layout.design;
    const W = cv.width, H = cv.height;
    const S = Math.min((W - 120) / d.faceWidth, (H - 110) / d.faceHeight);
    const tx = (x) => W / 2 + x * S;
    const ty = (y) => H / 2 - y * S;

    ctx.fillStyle = "#49544a";
    ctx.beginPath();
    if (d.shape === "circle") {
      ctx.arc(W / 2, H / 2, d.D * S / 2, 0, 2 * Math.PI);
    } else {
      ctx.rect(tx(-d.faceWidth / 2), ty(d.faceHeight / 2), d.faceWidth * S, d.faceHeight * S);
    }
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
    const left = tx(-d.faceWidth / 2), right = tx(d.faceWidth / 2);
    const top = ty(d.faceHeight / 2), bottom = ty(-d.faceHeight / 2);
    ctx.strokeStyle = "#d5dbc9";
    ctx.fillStyle = "#d5dbc9";
    ctx.lineWidth = 1;
    ctx.font = "14px Arial";
    ctx.textAlign = "center";
    ctx.beginPath();
    ctx.moveTo(left, bottom + 12); ctx.lineTo(left, bottom + 30);
    ctx.moveTo(right, bottom + 12); ctx.lineTo(right, bottom + 30);
    ctx.moveTo(left, bottom + 22); ctx.lineTo(right, bottom + 22);
    ctx.stroke();
    ctx.fillText((d.shape === "circle" ? "Ø " : "") + length(d.faceWidth),
      (left + right) / 2, bottom + 42);
    if (d.shape !== "circle") {
      ctx.beginPath();
      ctx.moveTo(left - 30, top); ctx.lineTo(left - 12, top);
      ctx.moveTo(left - 30, bottom); ctx.lineTo(left - 12, bottom);
      ctx.moveTo(left - 22, top); ctx.lineTo(left - 22, bottom);
      ctx.stroke();
      ctx.save();
      ctx.translate(left - 32, (top + bottom) / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(length(d.faceHeight), 0, 0);
      ctx.restore();
    }
    $("mazeInfo").textContent =
      `${layout.placed}/${d.lengths.length}` +
      tr(" canaux posés — piste utilisée ", " channels placed — track used ") +
      `${longLength(layout.usedLength)}/` +
      `${longLength(layout.trackLength)}` +
      tr(" — bouches en vert.", " — mouths in green.");
    drawSide(d);
  }

  function drawSide(d) {
    const plate = d.printer.plate;
    const channel = d.channelWidth;
    const total = 2 * plate + channel;
    $("side_view").hidden = false;
    $("sideInfo").textContent = tr(
      "Vue de côté de l'aperçu monocouche — épaisseur totale : ",
      "Side view of the single-layer preview — total thickness: ") +
      length(total) + tr(" (échelles indépendantes).", " (independent scales).");
    const cv = $("side_canvas"), ctx = cv.getContext("2d");
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = "#0c0e0d";
    ctx.fillRect(0, 0, cv.width, cv.height);
    const top = 35, height = 110, left = 75, width = 220;
    ctx.strokeStyle = "#d5dbc9";
    ctx.fillStyle = "#d5dbc9";
    ctx.font = "14px Arial";
    ctx.textAlign = "center";
    ctx.beginPath();
    ctx.moveTo(left - 30, top); ctx.lineTo(left - 12, top);
    ctx.moveTo(left - 30, top + height); ctx.lineTo(left - 12, top + height);
    ctx.moveTo(left - 22, top); ctx.lineTo(left - 22, top + height);
    ctx.stroke();
    ctx.save();
    ctx.translate(left - 32, top + height / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(length(total), 0, 0);
    ctx.restore();
    const layers = [
      { size: plate, color: "#5a6672", name: tr("Face", "Face") },
      { size: channel, color: "#8fc638", name: tr("Canaux", "Channels") },
      { size: plate, color: "#4a5568", name: tr("Fond", "Bottom") },
    ];
    let y = top;
    ctx.font = "14px Arial";
    ctx.textAlign = "left";
    layers.forEach((layer, i) => {
      const h = height * layer.size / total;
      ctx.fillStyle = layer.color;
      ctx.fillRect(left, y, width, h);
      ctx.strokeStyle = "#d5dbc9";
      ctx.strokeRect(left, y, width, h);
      const labelY = 48 + i * 44;
      ctx.beginPath();
      ctx.moveTo(left + width, y + h / 2);
      ctx.lineTo(316, labelY);
      ctx.lineTo(326, labelY);
      ctx.stroke();
      ctx.fillStyle = "#d5dbc9";
      ctx.fillText(layer.name + " : " + length(layer.size), 332, labelY + 5);
      y += h;
    });
  }

  function updateDiscProgress() {
    const loading = currentDiscStack && $("viewer_mode_parts").checked &&
      routingSolids && routingSolids.loading;
    $("disc_progress_container").hidden = !loading && !designPending;
    if (designPending && !loading) {
      $("disc_progress").removeAttribute("value");
      $("disc_progress_label").textContent = tr(
        "Calcul de la conception en cours…", "Calculating the design…");
      return;
    }
    if (!loading) return;
    const { completed, total } = routingSolids;
    const percent = Math.floor(completed * 100 / total);
    $("disc_progress").max = total;
    $("disc_progress").value = completed;
    $("disc_progress_label").textContent = tr(
      `Construction de la vue 3D : ${completed}/${total} plaques (${percent} %)`,
      `Building the 3D view: ${completed}/${total} plates (${percent}%)`);
  }

  function update3D() {
    updateDiscProgress();
    if (currentDiscStack && currentRouting) {
      if (!$("tab_3d").classList.contains("active")) return;
      if (!viewerReady) {
        MMC.viewer3d.init($("view3d"));
        viewerReady = true;
      }
      $("route3d_note").hidden = false;
      if ($("viewer_mode_paths").checked) {
        $("route3d_note").textContent = tr(
          "Vue théorique des trajets : lignes centrales schématiques, pas des parois ni des pièces imprimables.",
          "Theoretical path view: schematic centrelines, not walls or printable parts.");
        $("single_channel_field").hidden = false;
        $("separation_slider").hidden = true;
        $("separation_slider").disabled = true;
        document.querySelector('label[for="separation_slider"]').hidden = true;
        document.querySelector(".layer-legend").style.display = "none";
        MMC.viewer3d.setMonolithPreview(currentRouting, currentDesign.faceWidth,
          currentDesign.faceHeight, currentDesign.shape === "circle", $("single_channel").checked);
        MMC.viewer3d.setCut(+$("cut_slider").value / 100);
        MMC.viewer3d.resize();
        return;
      }
      $("single_channel_field").hidden = true;
      $("separation_slider").hidden = false;
      document.querySelector('label[for="separation_slider"]').hidden = false;
      document.querySelector(".layer-legend").style.display = "none";
      if (routingSolids && routingSolids.meshes) {
        $("route3d_note").textContent = tr(
          "Plaques CAO assemblées ; utilisez le curseur pour les séparer. L'impression et l'étanchéité restent à vérifier.",
          "Assembled CAD plates; use the slider to separate them. Printability and sealing still require verification.");
        $("separation_slider").disabled = false;
        const framingSize = currentDesign.shape === "circle" ? currentDesign.D :
          Math.hypot(currentDesign.faceWidth, currentDesign.faceHeight);
        MMC.viewer3d.setPart(routingSolids.meshes, framingSize, true, true, routingSolids.pins);
        MMC.viewer3d.setCut(+$("cut_slider").value / 100);
        MMC.viewer3d.setSeparation(+$("separation_slider").value / 100);
      } else {
        $("separation_slider").disabled = true;
        $("route3d_note").textContent = routingSolids && routingSolids.error
          ? tr("Échec de la construction CAO : ", "CAD construction failed: ") + routingSolids.error
          : tr("Construction des plaques CAO en cours ; trajets schématiques affichés en attendant.",
               "Building CAD plates; schematic paths are shown meanwhile.");
        MMC.viewer3d.setMonolithPreview(currentRouting, currentDesign.faceWidth, currentDesign.faceHeight,
          currentDesign.shape === "circle", false);
        MMC.viewer3d.setCut(+$("cut_slider").value / 100);
        if (!routingSolids) startDiscStackSolids();
      }
      MMC.viewer3d.resize();
      return;
    }
    if (currentMonolith && currentRouting) {
      if (!$("tab_3d").classList.contains("active")) return;
      if (!viewerReady) {
        MMC.viewer3d.init($("view3d"));
        viewerReady = true;
      }
      $("route3d_note").hidden = false;
      $("route3d_note").textContent = tr(
        currentDiscStack ? "Vue schématique des trajets assemblés ; chaque STL doit être vérifié avant impression." :
          "Vue schématique transparente des trajets dans le monobloc ; ce n'est pas un solide CAO ni une pièce validée pour impression.",
        currentDiscStack ? "Schematic assembled paths; each STL must be checked before printing." :
          "Transparent schematic of paths inside the monolith; this is not a CAD solid or a print-validated part.");
      $("single_channel_field").hidden = false;
      $("separation_slider").hidden = true;
      document.querySelector('label[for="separation_slider"]').hidden = true;
      document.querySelector(".layer-legend").style.display = "none";
      MMC.viewer3d.setMonolithPreview(currentRouting, currentDesign.faceWidth, currentDesign.faceHeight,
        currentDesign.shape === "circle", $("single_channel").checked);
      MMC.viewer3d.setCut(+$("cut_slider").value / 100);
      MMC.viewer3d.resize();
      return;
    }
    if (!currentLayout) {
      if (viewerReady) MMC.viewer3d.clearPart();
      $("route3d_note").hidden = true;
      return;
    }
    if (!$("tab_3d").classList.contains("active")) return;
    $("single_channel_field").hidden = true;
    $("separation_slider").hidden = false;
    document.querySelector('label[for="separation_slider"]').hidden = false;
    if (!viewerReady) {
      MMC.viewer3d.init($("view3d"));
      viewerReady = true;
    }
    const routingPreview = Boolean(currentRouting);
    $("route3d_note").hidden = !routingPreview;
    if (routingPreview) {
      if (routingSolids && routingSolids.meshes) {
        $("route3d_note").textContent = tr(
          "Trois sections CAO expérimentales de même épaisseur, séparables. Bouches ouvertes dans le caisson ; non validées pour la fabrication. Exports désactivés.",
          "Three equally thick separable experimental CAD sections. Mouths open into the enclosure; not validated for fabrication. Exports are disabled.");
        const framingSize = Math.max(Math.hypot(currentDesign.faceWidth, currentDesign.faceHeight),
          currentRouting.depth + 2 * currentRouting.plate);
        MMC.viewer3d.setPart(routingSolids.meshes, framingSize, true);
      } else {
        $("route3d_note").textContent = routingSolids && routingSolids.error
          ? tr("Échec de la construction CAO : ", "CAD construction failed: ") + routingSolids.error
          : tr("Construction des sections CAO expérimentales en cours ; trajets théoriques affichés en attendant.",
               "Building experimental CAD sections; theoretical paths are shown meanwhile.");
        MMC.viewer3d.setRoutingPreview(currentRouting, currentDesign.faceWidth,
          currentDesign.faceHeight, currentDesign.shape === "circle");
        if (!routingSolids) startRoutingSolids();
      }
    } else {
      const framingSize = currentDesign.shape === "circle" ? currentDesign.D :
        Math.hypot(currentDesign.faceWidth, currentDesign.faceHeight);
      MMC.viewer3d.setPart(MMC.buildSolids(currentLayout), framingSize);
    }
    $("separation_slider").disabled = routingPreview && !(routingSolids && routingSolids.meshes);
    document.querySelector(".layer-legend").style.display = routingPreview ? "none" : "";
    MMC.viewer3d.setCut(+$("cut_slider").value / 100);
    MMC.viewer3d.setSeparation(+$("separation_slider").value / 100);
    MMC.viewer3d.resize();
  }

  async function startDiscStackSolids() {
    const generation = routingGeneration;
    const design = { shape: currentDesign.shape, faceWidth: currentDesign.faceWidth,
      faceHeight: currentDesign.faceHeight };
    const routing = currentRouting;
    const meshes = new Array(routing.discCount);
    let completed = 0;
    routingSolids = { loading: true, completed: 0, total: routing.discCount };
    updateDiscProgress();
    try {
      await loadStepResources();
      if (generation !== routingGeneration) return;
      const url = URL.createObjectURL(new Blob([globalThis.MMC_STEP_WORKER_SOURCE],
        { type: "text/javascript" }));
      try {
        routingWorker = new Worker(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      routingWorker.onmessage = ({ data }) => {
        if (generation !== routingGeneration) return;
        if (data.error) {
          routingWorker.terminate();
          routingWorker = null;
          routingSolids = { error: data.error };
          update3D();
        } else if (data.complete) {
          routingWorker.terminate();
          routingWorker = null;
          const expectedPins = MMC.discStackPins(design.faceWidth, design.faceHeight, design.shape);
          const validPins = Array.isArray(data.pins) && data.pins.length === expectedPins.length &&
            data.pins.every((pin, i) => Array.isArray(pin) && pin.length === 2 &&
              pin.every((coordinate, axis) => coordinate === expectedPins[i][axis]));
          routingSolids = completed === routing.discCount && validPins
            ? { meshes, pins: data.pins } : { error: "Incomplete CAD disc preview." };
          update3D();
        } else if (Number.isInteger(data.index) && data.index >= 0 &&
                   data.index < meshes.length && !meshes[data.index] &&
                   data.mesh && data.mesh.positions && data.mesh.indices) {
          meshes[data.index] = data.mesh;
          completed++;
          routingSolids.completed = completed;
          updateDiscProgress();
        } else {
          routingWorker.terminate();
          routingWorker = null;
          routingSolids = { error: "Invalid CAD disc preview result." };
          update3D();
        }
      };
      routingWorker.onerror = (event) => {
        if (generation !== routingGeneration) return;
        routingWorker.terminate();
        routingWorker = null;
        routingSolids = { error: event.message || "CAD worker failed." };
        update3D();
      };
      routingWorker.postMessage({ operation: "disc-stack-preview", design, routing,
        binary: globalThis.MMC_OCCT_BASE64 });
    } catch (error) {
      if (generation !== routingGeneration) return;
      if (routingWorker) routingWorker.terminate();
      routingWorker = null;
      routingSolids = { error: error.message };
      update3D();
    }
  }

  async function startRoutingSolids() {
    const generation = routingGeneration;
    const design = {
      mode: currentDesign.mode, shape: currentDesign.shape,
      faceWidth: currentDesign.faceWidth, faceHeight: currentDesign.faceHeight,
    };
    const routing = currentRouting;
    routingSolids = { loading: true };
    try {
      await loadStepResources();
      if (generation !== routingGeneration) return;
      const url = URL.createObjectURL(new Blob([globalThis.MMC_STEP_WORKER_SOURCE],
                                               { type: "text/javascript" }));
      try {
        routingWorker = new Worker(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      routingWorker.onmessage = (event) => {
        if (generation !== routingGeneration) return;
        routingWorker.terminate();
        routingWorker = null;
        routingSolids = event.data.error ? { error: event.data.error } :
          Array.isArray(event.data.meshes) && event.data.meshes.length === 3
            ? { meshes: event.data.meshes }
            : { error: "Invalid CAD preview result." };
        update3D();
      };
      routingWorker.onerror = (event) => {
        if (generation !== routingGeneration) return;
        routingWorker.terminate();
        routingWorker = null;
        routingSolids = { error: event.message || "CAD worker failed." };
        update3D();
      };
      routingWorker.postMessage({
        operation: "routing-preview", design, routing, layerCount: 3,
        binary: globalThis.MMC_OCCT_BASE64,
      });
    } catch (error) {
      if (generation !== routingGeneration) return;
      routingSolids = { error: error.message };
      update3D();
    }
  }

  $("cut_slider").addEventListener("input", () => {
    MMC.viewer3d.setCut(+$("cut_slider").value / 100);
  });
  $("separation_slider").addEventListener("input", () => {
    MMC.viewer3d.setSeparation(+$("separation_slider").value / 100);
  });
  $("single_channel").addEventListener("change", update3D);
  for (const radio of document.querySelectorAll('input[name="viewer_mode"]')) {
    radio.addEventListener("change", update3D);
  }
  for (const [source, target] of [["disc_view_index", "disc_index"], ["disc_index", "disc_view_index"]]) {
    $(source).addEventListener("input", () => {
      $(target).value = $(source).value;
      clearDiscView();
      if (currentDiscStack && currentRouting) updateDiscFace();
    });
  }
  $("disc_view_face").addEventListener("change", () => {
    if (currentDiscStack && currentRouting) updateDiscFace();
  });

  for (const checkbox of document.querySelectorAll(".layer-legend input")) {
    checkbox.addEventListener("change", () => {
      MMC.viewer3d.setLayerVisibility(Number(checkbox.dataset.layer), checkbox.checked);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Tabs                                                                */
  /* ------------------------------------------------------------------ */
  for (const btn of document.querySelectorAll(".tab-button")) {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-button").forEach(
        (b) => b.classList.toggle("active", b === btn));
      document.querySelectorAll(".tab-content").forEach(
        (c) => c.classList.toggle("active", c.id === btn.dataset.tab));
      if (btn.dataset.tab === "tab_3d" && (currentLayout || currentRouting)) update3D();
      if (btn.dataset.tab === "tab_maze" && currentDiscStack && currentRouting) drawMaze(currentLayout);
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

  function loadStepResources() {
    if (!stepResources) {
      const load = (src) => new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = src;
        script.onload = resolve;
        script.onerror = () => reject(new Error(tr("Impossible de charger le moteur CAO local.",
                                                  "Could not load the local CAD engine.")));
        document.head.appendChild(script);
      });
      stepResources = Promise.all([load("vendor/occt-worker.js?v=2"), load("vendor/occt-binary.js")])
        .catch((error) => { stepResources = null; throw error; });
    }
    return stepResources;
  }

  function updateDiscExportButtons() {
    const disabled = !currentDiscStack || !currentRouting || stepBusy;
    $("discBtn").disabled = disabled;
    $("discStepBtn").disabled = disabled;
  }

  $("discBtn").addEventListener("click", async () => {
    if (!currentDiscStack || !currentRouting || stepBusy) return;
    const index = +$("disc_index").value - 1;
    if (!Number.isInteger(index) || index < 0 || index >= currentRouting.discCount) {
      $("disc_note").textContent = tr("Numéro de plaque invalide.", "Invalid plate number.");
      return;
    }
    stepBusy = true;
    stepOperation = "disc-stl";
    const generation = ++stepGeneration;
    updateDiscExportButtons();
    $("disc_note").textContent = tr("Génération CAO en cours…", "Generating CAD…");
    try {
      await loadStepResources();
      if (generation !== stepGeneration) return;
      const url = URL.createObjectURL(new Blob([globalThis.MMC_STEP_WORKER_SOURCE],
        { type: "text/javascript" }));
      try {
        stepWorker = new Worker(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      stepWorker.onmessage = ({ data }) => {
        if (generation !== stepGeneration) return;
        stepWorker.terminate();
        stepWorker = null;
        stepBusy = false;
        stepOperation = null;
        updateDiscExportButtons();
        if (!data || data.error || !data.stl) {
          $("disc_note").textContent = tr("Échec de l'export STL : ", "STL export failed: ") +
            (data && data.error ? data.error : "Invalid CAD result.");
          return;
        }
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([data.stl], { type: "model/stl" }));
        const partName = currentDesign.shape === "circle" ? "disque" : "plaque";
        a.download = `absorbeur-${partName}-${index + 1}-sur-${currentRouting.discCount}.stl`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        $("disc_note").textContent = tr("Fichier téléchargé. Vérifiez-le dans le trancheur.",
          "File downloaded. Inspect it in the slicer.");
      };
      stepWorker.onerror = (event) => {
        if (generation !== stepGeneration) return;
        event.preventDefault();
        stepWorker.terminate();
        stepWorker = null;
        stepBusy = false;
        stepOperation = null;
        updateDiscExportButtons();
        $("disc_note").textContent = tr("Échec de l'export STL : ", "STL export failed: ") + event.message;
      };
      stepWorker.onmessageerror = () => {
        if (generation !== stepGeneration) return;
        stepWorker.terminate();
        stepWorker = null;
        stepBusy = false;
        stepOperation = null;
        updateDiscExportButtons();
        $("disc_note").textContent = tr("Échec de l'export STL : message CAO invalide.",
                                        "STL export failed: invalid CAD message.");
      };
      stepWorker.postMessage({ operation: "disc-stack-stl",
        design: { shape: currentDesign.shape, faceWidth: currentDesign.faceWidth,
          faceHeight: currentDesign.faceHeight },
        routing: currentRouting, index, binary: globalThis.MMC_OCCT_BASE64 });
    } catch (error) {
      if (generation !== stepGeneration) return;
      if (stepWorker) stepWorker.terminate();
      stepWorker = null;
      stepBusy = false;
      stepOperation = null;
      updateDiscExportButtons();
      $("disc_note").textContent = tr("Échec de l'export STL : ", "STL export failed: ") + error.message;
    }
  });

  $("discStepCancel").addEventListener("click", () => {
    if (!stepBusy || stepOperation !== "disc-step") return;
    stepGeneration++;
    if (stepWorker) stepWorker.terminate();
    stepWorker = null;
    stepBusy = false;
    stepOperation = null;
    $("discStepCancel").hidden = true;
    $("disc_step_progress").hidden = true;
    $("disc_step_note").textContent = tr("Export STEP annulé.", "STEP export cancelled.");
    updateDiscExportButtons();
  });

  $("discStepBtn").addEventListener("click", async () => {
    if (!currentDiscStack || !currentRouting || stepBusy) return;
    const routing = currentRouting;
    const design = { shape: currentDesign.shape, faceWidth: currentDesign.faceWidth,
      faceHeight: currentDesign.faceHeight };
    const total = routing.discCount + 1;
    let completed = 0;
    stepBusy = true;
    stepOperation = "disc-step";
    const generation = ++stepGeneration;
    updateDiscExportButtons();
    $("discStepCancel").hidden = false;
    $("disc_step_progress").max = total;
    $("disc_step_progress").value = 0;
    $("disc_step_progress").hidden = false;
    $("disc_step_note").textContent = tr("Chargement du moteur CAO…", "Loading the CAD engine…");
    function finish(error) {
      if (generation !== stepGeneration) return;
      if (stepWorker) stepWorker.terminate();
      stepWorker = null;
      stepBusy = false;
      stepOperation = null;
      $("discStepCancel").hidden = true;
      $("disc_step_progress").hidden = true;
      updateDiscExportButtons();
      $("disc_step_note").textContent = error
        ? tr("Échec de l'export STEP : ", "STEP export failed: ") + error
        : tr("Archive STEP téléchargée. Vérifiez les pièces dans votre logiciel CAO.",
             "STEP archive downloaded. Inspect the parts in your CAD software.");
    }
    try {
      await loadStepResources();
      if (generation !== stepGeneration) return;
      const url = URL.createObjectURL(new Blob([globalThis.MMC_STEP_WORKER_SOURCE],
        { type: "text/javascript" }));
      try {
        stepWorker = new Worker(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      stepWorker.onmessage = ({ data }) => {
        if (generation !== stepGeneration) return;
        if (!data || typeof data !== "object" || data.error) {
          finish(data && data.error ? data.error : "Invalid CAD worker result.");
          return;
        }
        if (data.progress !== undefined) {
          if (data.total !== total || data.progress !== completed + 1 || data.progress > total) {
            finish("Invalid CAD progress.");
            return;
          }
          completed = data.progress;
          $("disc_step_progress").value = completed;
          $("disc_step_note").textContent = tr(
            `Génération STEP : ${completed}/${total} fichiers…`,
            `Generating STEP: ${completed}/${total} files…`);
          return;
        }
        if (!(data.zip instanceof Blob) || !data.zip.size || completed !== total) {
          finish("Invalid ZIP archive result.");
          return;
        }
        let downloadUrl;
        try {
          downloadUrl = URL.createObjectURL(data.zip);
          const a = document.createElement("a");
          a.href = downloadUrl;
          a.download = `absorbeur-${routing.discCount}-plaques-step.zip`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(downloadUrl), 60000);
          finish(null);
        } catch (error) {
          if (downloadUrl) URL.revokeObjectURL(downloadUrl);
          finish(error.message || String(error));
        }
      };
      stepWorker.onerror = (event) => {
        event.preventDefault();
        finish(event.message || "CAD worker failed.");
      };
      stepWorker.onmessageerror = () => finish("Invalid CAD worker message.");
      stepWorker.postMessage({ operation: "disc-stack-step-zip", design, routing,
        binary: globalThis.MMC_OCCT_BASE64 });
    } catch (error) {
      finish(error.message || String(error));
    }
  });

  $("stepBtn").addEventListener("click", async () => {
    if (!currentLayout || stepBusy) return;
    stepBusy = true;
    stepOperation = "step";
    const generation = ++stepGeneration;
    const layout = {
      design: {
        mode: currentDesign.mode,
        shape: currentDesign.shape,
        nLayers: currentDesign.nLayers,
        lengths: currentDesign.lengths,
        D: currentDesign.D,
        channelWidth: currentDesign.channelWidth,
        printer: { plate: currentDesign.printer.plate },
      },
      placed: currentLayout.placed,
      slots: currentLayout.slots,
      mouths: currentLayout.mouths,
    };
    const part = $("step_part").value;
    const d = currentDesign;
    const filename = `metamaterial-absorber-D${(d.D * 1e3).toFixed(0)}mm-` +
      `${d.f1.toFixed(0)}-${d.f2.toFixed(0)}Hz-${part}.step`;
    $("stepBtn").disabled = true;
    $("step_note").textContent = tr("Génération CAO en cours, cela peut prendre plusieurs minutes…",
                                    "Generating CAD, this may take several minutes…");
    try {
      await loadStepResources();
      if (generation !== stepGeneration) return;
      const workerUrl = URL.createObjectURL(new Blob([globalThis.MMC_STEP_WORKER_SOURCE],
                                                     { type: "text/javascript" }));
      try {
        stepWorker = new Worker(workerUrl);
      } finally {
        URL.revokeObjectURL(workerUrl);
      }
      stepWorker.onmessage = (event) => {
        stepWorker.terminate();
        stepWorker = null;
        stepBusy = false;
        stepOperation = null;
        $("stepBtn").disabled = false;
        if (event.data.error) {
          $("step_note").textContent = tr("Échec de l'export STEP : ", "STEP export failed: ") + event.data.error;
          return;
        }
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([event.data.step], { type: "application/step" }));
        a.download = filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        $("step_note").textContent = tr("Fichier STEP téléchargé.", "STEP file downloaded.");
      };
      stepWorker.onerror = (event) => {
        stepWorker.terminate();
        stepWorker = null;
        stepBusy = false;
        stepOperation = null;
        $("stepBtn").disabled = false;
        $("step_note").textContent = tr("Échec de l'export STEP : ", "STEP export failed: ") + event.message;
      };
      stepWorker.postMessage({ layout, part, binary: globalThis.MMC_OCCT_BASE64 });
    } catch (error) {
      if (generation !== stepGeneration) return;
      if (stepWorker) stepWorker.terminate();
      stepWorker = null;
      stepBusy = false;
      stepOperation = null;
      $("stepBtn").disabled = false;
      $("step_note").textContent = tr("Échec de l'export STEP : ", "STEP export failed: ") + error.message;
    }
  });

  document.addEventListener("languagechange", () => {
    updateUnitLabels();
    updateDiscProgress();
    if (peakMode()) {
      const inputs = Array.from($("peaks_list").querySelectorAll("input"));
      const invalid = inputs.some((input) => input.value === "" || !input.validity.valid);
      renderPeakControls();
      if (invalid) {
        $("status").textContent = tr("Erreur : Vérifiez les fréquences, Q et largeurs des pics.",
                                     "Error: Check the peak frequencies, Q values and bandwidths.");
      }
      if (!currentDesign) {
        drawChart(null);
        if (!peaks.length) $("status").textContent = tr(
          "Ajoutez au moins un pic sur le graphique ou avec le bouton.",
          "Add at least one peak on the graph or with the button.");
      }
    }
    renderResults();
  });

  /* First run */
  document.addEventListener("DOMContentLoaded", () => {
    updateUnitLabels();
    updateDiscProgress();
    $("status").textContent = tr("Calcul en cours…", "Computing…");
    debounceTimer = setTimeout(runDesign, 60);
  });
})();
