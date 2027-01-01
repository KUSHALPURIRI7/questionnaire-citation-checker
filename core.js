/* Questionnaire Citation Checker core: parsing, column detection and status heuristics.
   Works in the browser (window.QCC) and in Node (module.exports). No network access. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.QCC = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function clean(v) {
    if (v == null) return "";
    return String(v).replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  }

  /* Minimal RFC 4180 CSV parser (handles quotes, escaped quotes, CRLF, BOM). */
  function parseCsv(text) {
    text = String(text).replace(/^\ufeff/, "");
    var rows = [], row = [], field = "", i = 0, inQ = false;
    // Detect delimiter: comma, semicolon or tab, from the first line outside quotes.
    var delim = ",";
    var firstLine = text.split(/\r?\n/)[0] || "";
    var counts = { ",": 0, ";": 0, "\t": 0 }, q = false;
    for (i = 0; i < firstLine.length; i++) {
      var ch = firstLine[i];
      if (ch === '"') q = !q;
      else if (!q && counts.hasOwnProperty(ch)) counts[ch]++;
    }
    if (counts[";"] > counts[delim]) delim = ";";
    if (counts["\t"] > counts[delim]) delim = "\t";
    i = 0;
    while (i < text.length) {
      var c = text[i];
      if (inQ) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
          inQ = false; i++; continue;
        }
        field += c; i++; continue;
      }
      if (c === '"') { inQ = true; i++; continue; }
      if (c === delim) { row.push(field); field = ""; i++; continue; }
      if (c === "\r") { i++; continue; }
      if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; i++; continue; }
      field += c; i++;
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  var SYN = {
    id: [/^id$/, /^#$/, /^no\.?$/, /^ref(erence)?$/, /^question (id|no|number|ref)$/, /^control (id|ref|number)$/, /^item( id)?$/, /^q ?#$/],
    question: [/question/, /requirement/, /\bprompt\b/, /control (description|objective|activity)/, /^control$/, /criteria/, /inquiry/],
    answer: [/answer/, /response/, /reply/, /vendor (comment|statement)/, /supplier (comment|statement)/, /^comments?$/],
    citation: [/citation/, /evidence/, /source/, /reference/, /supporting (document|doc|policy|material)/, /policy (document|reference|name)/, /document/, /attachment/, /proof/]
  };

  function headerScore(cell, kind) {
    var h = clean(cell).toLowerCase().replace(/[_\-]+/g, " ");
    if (!h || h.length > 80) return 0;
    var list = SYN[kind];
    for (var i = 0; i < list.length; i++) if (list[i].test(h)) return 100 - i;
    return 0;
  }

  /* Find the header row within the first 25 rows and map columns. */
  function detectHeader(rows) {
    var best = null;
    var limit = Math.min(rows.length, 25);
    for (var r = 0; r < limit; r++) {
      var row = rows[r] || [];
      var nonEmpty = row.filter(function (c) { return clean(c) !== ""; }).length;
      if (nonEmpty < 2) continue;
      var cand = { row: r, id: -1, question: -1, answer: -1, citation: -1, score: 0 };
      var used = {};
      ["question", "answer", "citation", "id"].forEach(function (kind) {
        var bestCol = -1, bestScore = 0;
        for (var c = 0; c < row.length; c++) {
          if (used[c]) continue;
          var s = headerScore(row[c], kind);
          // "Evidence/Citation" should not be taken as the answer; "Question ID" is an id.
          var h = clean(row[c]).toLowerCase();
          if (kind === "question" && /\b(id|no\.?|number|ref)\b/.test(h) && !/\?/.test(h)) s = 0;
          if (kind === "answer" && /(citation|evidence)/.test(h)) s = 0;
          if (kind === "id" && /(question|control)\s*(id|no|number|ref)/.test(h)) s = 120;
          if (kind === "citation" && /^id$/.test(h)) s = 0;
          if (s > bestScore) { bestScore = s; bestCol = c; }
        }
        if (bestCol >= 0) { cand[kind] = bestCol; used[bestCol] = true; cand.score += bestScore; }
      });
      var found = (cand.question >= 0 ? 1 : 0) + (cand.answer >= 0 ? 1 : 0) + (cand.citation >= 0 ? 1 : 0);
      cand.found = found;
      if (found >= 2 && (!best || cand.found > best.found || (cand.found === best.found && cand.score > best.score))) best = cand;
    }
    return best;
  }

  function isFooterOrInstruction(cells) {
    var joined = cells.map(clean).join(" ").toLowerCase();
    if (!joined) return true;
    if (/questionnaire generated with|please answer each question|generated with the free builder/.test(joined)) return true;
    return false;
  }

  function extractRows(rows, headerRow, map) {
    var out = [];
    for (var r = headerRow + 1; r < rows.length; r++) {
      var row = rows[r] || [];
      if (isFooterOrInstruction(row)) continue;
      var q = map.question >= 0 ? clean(row[map.question]) : "";
      var a = map.answer >= 0 ? clean(row[map.answer]) : "";
      var c = map.citation >= 0 ? clean(row[map.citation]) : "";
      var id = map.id >= 0 ? clean(row[map.id]) : "";
      if (!q && !a && !c) continue;
      // Section heading rows: only a domain label, nothing else.
      if (q && !a && !c && !id && row.filter(function (x) { return clean(x) !== ""; }).length === 1 && q.length < 60 && !/[?.]$/.test(q) && !/\s(is|are|do|does|how|what|which|when|who)\s/i.test(" " + q + " ")) {
        // keep it only if it looks like a question; otherwise treat as a heading
        if (!/^(do|does|is|are|how|what|which|when|who|where|can|will|have|has|describe|list|please)\b/i.test(q)) continue;
      }
      out.push({ row: r + 1, id: id, question: q, answer: a, citation: c });
    }
    return out;
  }

  var YES_NO = /^(yes|no|y|n|yeah|yep|nope|true|false|ok|okay|done|confirmed|compliant|agreed|sure|affirmative|negative|implemented|in place|yes we do|yes we are|yes we have|yes it is|yes,? we do|we do|we have|we are compliant|fully compliant|partially|partial)$/i;
  var NA = /^(n\/?a|na|n\.a\.?|not applicable|none|nil|-+|\u2014|\u2013|tbd|\?)$/i;
  var NA_START = /^(n\/?a|na|not applicable|none)\b/i;
  var PLACEHOLDER = /^(see (attached|above|below|document|policy|evidence)|as above|same as above|refer to (attached|above|document)|attached|see)$/i;

  function words(s) { return clean(s).split(" ").filter(Boolean).length; }

  function hasCitation(c) {
    c = clean(c);
    if (!c) return false;
    if (NA.test(c) || /^see answer$/i.test(c)) return false;
    return true;
  }

  /* Returns { status, reason, cited } */
  function classify(answer, citation) {
    var a = clean(answer), c = clean(citation);
    var cited = hasCitation(c);
    if (!a) return { status: "empty", reason: "No answer given", cited: false };
    if (NA.test(a)) return { status: "vague", reason: "Marked N/A without a reason", cited: cited };
    if (NA_START.test(a) && words(a) <= 3) return { status: "vague", reason: "Marked N/A without a reason", cited: cited };
    if (YES_NO.test(a.replace(/[.!]+$/, ""))) return { status: "vague", reason: "One-word answer with no detail", cited: cited };
    if (PLACEHOLDER.test(a.replace(/[.!]+$/, ""))) return { status: "vague", reason: "Refers elsewhere without detail", cited: cited };
    if (/^(yes|no)\b/i.test(a) && words(a) <= 3) return { status: "vague", reason: "Yes/no answer with almost no detail", cited: cited };
    if (cited) return { status: "cited", reason: "Answer cites a source", cited: true };
    return { status: "uncited", reason: "Answer has no citation or evidence", cited: false };
  }

  function analyse(items) {
    var counts = { cited: 0, uncited: 0, empty: 0, vague: 0 };
    var withCitation = 0, answered = 0;
    var rows = items.map(function (it) {
      var res = classify(it.answer, it.citation);
      counts[res.status]++;
      if (clean(it.answer)) answered++;
      if (res.cited) withCitation++;
      return { row: it.row, id: it.id, question: it.question, answer: it.answer, citation: it.citation, status: res.status, reason: res.reason, cited: res.cited };
    });
    var total = rows.length;
    return {
      rows: rows,
      total: total,
      answered: answered,
      withCitation: withCitation,
      counts: counts,
      pctCitedOfAll: total ? Math.round((withCitation / total) * 1000) / 10 : 0,
      pctCitedOfAnswered: answered ? Math.round((withCitation / answered) * 1000) / 10 : 0
    };
  }

  var LABELS = { cited: "Cited", uncited: "Uncited", empty: "Empty answer", vague: "Vague answer" };

  function csvEscape(v) {
    v = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; // neutralise spreadsheet formulas from uploaded content
    return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }

  function reportCsv(result, onlyFlagged) {
    var head = ["Row", "ID", "Question", "Vendor Answer", "Evidence/Citation", "Status", "Reason"];
    var lines = [head.map(csvEscape).join(",")];
    result.rows.forEach(function (r) {
      if (onlyFlagged && r.status === "cited") return;
      lines.push([r.row, r.id, r.question, r.answer, r.citation, LABELS[r.status], r.reason].map(csvEscape).join(","));
    });
    return "\ufeff" + lines.join("\r\n") + "\r\n";
  }

  return {
    clean: clean, parseCsv: parseCsv, detectHeader: detectHeader, extractRows: extractRows,
    classify: classify, analyse: analyse, reportCsv: reportCsv, hasCitation: hasCitation, LABELS: LABELS
  };
});
