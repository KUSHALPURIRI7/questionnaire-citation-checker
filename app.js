/* Questionnaire Citation Checker UI. All processing happens in this browser tab. */
(function () {
  "use strict";
  var Q = window.QCC;
  var $ = function (id) { return document.getElementById(id); };
  var state = { sheets: [], sheetIndex: 0, rows: [], header: null, map: null, result: null, filter: "all", fileName: "" };

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function colName(i) { var s = ""; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }

  function setError(msg) { var e = $("error"); e.textContent = msg || ""; e.hidden = !msg; }

  function readFile(file) {
    setError("");
    if (!file) return;
    var name = file.name || "file";
    var ext = name.toLowerCase().split(".").pop();
    if (["xlsx", "xlsm", "xls", "csv", "tsv", "txt"].indexOf(ext) < 0) { setError("Please choose an .xlsx, .xls or .csv file."); return; }
    if (file.size > 25 * 1024 * 1024) { setError("That file is larger than 25 MB. Please upload the questionnaire sheet only."); return; }
    state.fileName = name;
    var reader = new FileReader();
    reader.onerror = function () { setError("The file could not be read."); };
    reader.onload = function () {
      try {
        var sheets = [];
        if (ext === "csv" || ext === "tsv" || ext === "txt") {
          sheets.push({ name: name, rows: Q.parseCsv(String(reader.result)) });
        } else {
          if (!window.XLSX) { setError("The spreadsheet library did not load. Please save the file as CSV and try again."); return; }
          var wb = XLSX.read(new Uint8Array(reader.result), { type: "array" });
          wb.SheetNames.forEach(function (n) {
            sheets.push({ name: n, rows: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: "" }) });
          });
        }
        if (!sheets.length || sheets.every(function (s) { return !s.rows.length; })) { setError("The file appears to be empty."); return; }
        state.sheets = sheets;
        // Pick the sheet where header detection finds the most columns.
        var bestIdx = 0, bestFound = -1;
        sheets.forEach(function (s, i) { var h = Q.detectHeader(s.rows); var f = h ? h.found : 0; if (f > bestFound) { bestFound = f; bestIdx = i; } });
        loadSheet(bestIdx);
      } catch (err) {
        setError("The file could not be read as a spreadsheet. Please check that it is an .xlsx or .csv file.");
      }
    };
    if (ext === "csv" || ext === "tsv" || ext === "txt") reader.readAsText(file); else reader.readAsArrayBuffer(file);
  }

  function loadSheet(i) {
    state.sheetIndex = i;
    state.rows = state.sheets[i].rows;
    state.header = Q.detectHeader(state.rows);
    var h = state.header;
    state.map = h ? { headerRow: h.row, id: h.id, question: h.question, answer: h.answer, citation: h.citation } : { headerRow: 0, id: -1, question: -1, answer: -1, citation: -1 };
    $("results").hidden = false;
    $("file-info").textContent = "Loaded " + state.fileName + (state.sheets.length > 1 ? " (sheet: " + state.sheets[i].name + ")" : "");
    buildSheetPicker();
    buildMapping();
    var complete = h && h.question >= 0 && h.answer >= 0;
    $("mapping").open = !complete;
    if (!complete) $("detect-note").textContent = "The question and answer columns could not be detected automatically. Please choose them below.";
    else if (h.citation < 0) $("detect-note").textContent = "Detected the question and answer columns. No citation column was found, so every answer will count as uncited unless you choose one below.";
    else $("detect-note").textContent = "Detected columns automatically. Check them below if anything looks wrong.";
    run();
    $("results").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function buildSheetPicker() {
    var wrap = $("sheet-wrap");
    if (state.sheets.length < 2) { wrap.hidden = true; return; }
    wrap.hidden = false;
    var sel = $("sheet");
    sel.innerHTML = state.sheets.map(function (s, i) { return '<option value="' + i + '"' + (i === state.sheetIndex ? " selected" : "") + ">" + esc(s.name) + "</option>"; }).join("");
  }

  function columnOptions(selected, allowNone) {
    var width = 0;
    state.rows.slice(0, 50).forEach(function (r) { width = Math.max(width, (r || []).length); });
    var headerRow = state.rows[state.map.headerRow] || [];
    var html = allowNone ? '<option value="-1"' + (selected < 0 ? " selected" : "") + ">(none)</option>" : '<option value="-1"' + (selected < 0 ? " selected" : "") + ">Choose a column</option>";
    for (var c = 0; c < width; c++) {
      var label = Q.clean(headerRow[c]);
      html += '<option value="' + c + '"' + (c === selected ? " selected" : "") + ">" + colName(c) + (label ? ": " + esc(label.slice(0, 50)) : "") + "</option>";
    }
    return html;
  }

  function buildMapping() {
    var hr = $("header-row");
    var opts = "";
    for (var r = 0; r < Math.min(state.rows.length, 25); r++) {
      var preview = (state.rows[r] || []).map(Q.clean).filter(Boolean).join(" | ").slice(0, 70);
      opts += '<option value="' + r + '"' + (r === state.map.headerRow ? " selected" : "") + ">Row " + (r + 1) + (preview ? ": " + esc(preview) : "") + "</option>";
    }
    hr.innerHTML = opts;
    $("col-id").innerHTML = columnOptions(state.map.id, true);
    $("col-question").innerHTML = columnOptions(state.map.question, false);
    $("col-answer").innerHTML = columnOptions(state.map.answer, false);
    $("col-citation").innerHTML = columnOptions(state.map.citation, true);
  }

  function run() {
    var m = state.map;
    if (m.question < 0 || m.answer < 0) {
      $("output").hidden = true;
      $("map-needed").hidden = false;
      return;
    }
    $("map-needed").hidden = true;
    $("output").hidden = false;
    var items = Q.extractRows(state.rows, m.headerRow, m);
    state.result = Q.analyse(items);
    renderStats();
    renderTable();
  }

  function renderStats() {
    var r = state.result;
    $("stat-pct").textContent = r.pctCitedOfAll + "%";
    $("bar").style.width = r.pctCitedOfAll + "%";
    $("stat-total").textContent = r.total;
    $("stat-cited").textContent = r.counts.cited;
    $("stat-uncited").textContent = r.counts.uncited;
    $("stat-vague").textContent = r.counts.vague;
    $("stat-empty").textContent = r.counts.empty;
    $("stat-note").textContent = r.total ? r.withCitation + " of " + r.total + " questions have a citation in the citation column (" + r.withCitation + " of " + r.answered + " answered questions, " + r.pctCitedOfAnswered + "%)." : "No question rows were found with this column mapping.";
    $("n-all").textContent = r.total;
    $("n-flagged").textContent = r.total - r.counts.cited;
  }

  function renderTable() {
    var r = state.result, f = state.filter;
    var rows = r.rows.filter(function (x) {
      if (f === "all") return true;
      if (f === "flagged") return x.status !== "cited";
      return x.status === f;
    });
    $("tbody").innerHTML = rows.map(function (x) {
      return "<tr><td class=\"nowrap\">" + x.row + "</td><td class=\"nowrap\">" + esc(x.id) + "</td><td>" + esc(x.question) + "</td><td>" + esc(x.answer) + "</td><td>" + esc(x.citation) + '</td><td class="nowrap"><span class="pill s-' + x.status + '">' + Q.LABELS[x.status] + '</span><br><span class="note">' + esc(x.reason) + "</span></td></tr>";
    }).join("") || '<tr><td colspan="6">No rows match this filter.</td></tr>';
    document.querySelectorAll(".filters button").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.filter === f ? "true" : "false"); });
  }

  function save(text, name) {
    var blob = new Blob([text], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  function baseName() { return (state.fileName || "vendor-answers").replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "-"); }

  document.addEventListener("DOMContentLoaded", function () {
    var drop = $("drop"), input = $("file");
    ["dragenter", "dragover"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("over"); }); });
    ["dragleave", "drop"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove("over"); }); });
    drop.addEventListener("drop", function (e) { var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; readFile(f); });
    input.addEventListener("change", function () { readFile(input.files[0]); input.value = ""; });
    $("sheet").addEventListener("change", function () { loadSheet(Number(this.value)); });
    $("header-row").addEventListener("change", function () { state.map.headerRow = Number(this.value); buildMapping(); run(); });
    [["col-id", "id"], ["col-question", "question"], ["col-answer", "answer"], ["col-citation", "citation"]].forEach(function (p) {
      $(p[0]).addEventListener("change", function () { state.map[p[1]] = Number(this.value); run(); });
    });
    document.querySelectorAll(".filters button").forEach(function (b) { b.addEventListener("click", function () { state.filter = b.dataset.filter; renderTable(); }); });
    $("dl-flagged").addEventListener("click", function () { if (state.result) save(Q.reportCsv(state.result, true), baseName() + "-flagged-report.csv"); });
    $("dl-all").addEventListener("click", function () { if (state.result) save(Q.reportCsv(state.result, false), baseName() + "-citation-report.csv"); });
    $("reset").addEventListener("click", function () { state.result = null; $("results").hidden = true; setError(""); window.scrollTo({ top: 0, behavior: "smooth" }); });
  });

  window.QCC_UI = { readFile: readFile, state: state };
})();
