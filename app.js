(function () {
  "use strict";

  var CFG = window.APP_CONFIG || {};
  var DRAFT_KEY = "checklist-draft-v6";
  var INSPECTOR_KEY = "checklist-inspector";
  var PHOTO_MAX = 1280;      // longest side, px
  var PHOTO_QUALITY = 0.7;   // JPEG quality

  var $ = function (id) { return document.getElementById(id); };
  var form = $("checkForm");
  var photos = {};           // { itemId | "notes": [{ id, data, w, h }] }
  var photoTarget = null;
  var last = null;           // { report, pdf }

  // ---------- inspection types: snow or general ----------
  // Both checklists live in one list of sections, tagged with their kind;
  // only the chosen kind's sections are shown, checked and reported.
  var KINDS = CFG.inspectionTypes || { snow: { label: "Snow Inspection" } };
  var SECTIONS = [];
  [["snow", CFG.checklist, "s"], ["general", CFG.generalChecklist, "g"]].forEach(function (k) {
    (k[1] || []).forEach(function (sec, n) {
      SECTIONS.push(Object.assign({}, sec, { kind: k[0], prefix: k[2], num: sec.number || String(n + 1) }));
    });
  });

  function currentKind() { return $("inspectionKind").value; }
  function kindLabel(k) { return (KINDS[k] || {}).label || ""; }
  function kindPolicy(k) { return (k === "general" ? CFG.generalPolicy : CFG.policy) || []; }

  // Check buttons: a section's answers (config.js), then N/A. The second one
  // is the problem answer, unless an item says otherwise (problem: "Yes" for
  // "Check Engine Light On"). A problem answer needs a note and counts as a
  // failed item.
  var ANSWERS = { "Pass/Fail": ["Pass", "Fail"], "Yes/No": ["Yes", "No"] };
  function answersOf(sec) { return ANSWERS[sec.answers] || ANSWERS["Pass/Fail"]; }
  function problemAnswer(sec, def) { return def.problem || answersOf(sec)[1]; }

  // The kind of fill-in box an item is ("text", "caps", "notes", "photos"…),
  // or "" for a check with answer buttons.
  function fillInput(sec, def) { return def.input || (sec.info ? "text" : ""); }

  // A checklist with its own fill-in Vehicle information section (info: true
  // in config.js) uses that instead of the Vehicle & operators card.
  function usesVehicleCard(k) {
    return !SECTIONS.some(function (sec) { return sec.kind === k && sec.info; });
  }

  // Which kind a report is. Reports logged before this existed are snow.
  function reportKind(r) {
    var t = String(r.inspectionType || "");
    var match = Object.keys(KINDS).filter(function (k) { return kindLabel(k) === t; })[0];
    if (match) return match;
    return /general/i.test(r.subject || "") ? "general" : "snow";
  }

  // ---------- storage (wrapped: private mode can throw) ----------
  function store(key, val) {
    try {
      if (val === null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(val));
    } catch (e) { /* ignore */ }
  }
  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }

  // Photos are too big for localStorage, so they go in IndexedDB.
  // Stores: "kv" (draft photos) and "reports" (saved reports with their PDFs).
  function idb(storeName, mode, fn) {
    return new Promise(function (resolve, reject) {
      var open;
      try { open = indexedDB.open("checklist", 3); } catch (e) { return reject(e); }
      open.onupgradeneeded = function () {
        var db = open.result;
        if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
        if (!db.objectStoreNames.contains("reports")) db.createObjectStore("reports", { keyPath: "id" });
        if (!db.objectStoreNames.contains("drafts")) db.createObjectStore("drafts", { keyPath: "id" });
      };
      open.onerror = function () { reject(open.error); };
      open.onsuccess = function () {
        var tx = open.result.transaction(storeName, mode);
        var req = fn(tx.objectStore(storeName));
        tx.oncomplete = function () { resolve(req && req.result); };
        tx.onerror = function () { reject(tx.error); };
      };
    });
  }
  function savePhotos() {
    return idb("kv", "readwrite", function (s) { return s.put(photos, "photos"); }).catch(function () {});
  }
  function loadPhotos() {
    return idb("kv", "readonly", function (s) { return s.get("photos"); }).catch(function () { return null; });
  }

  // ---------- saved reports ----------
  var MAX_SAVED = 200;
  var savedReports = [];

  function loadReports() {
    return idb("reports", "readonly", function (s) { return s.getAll(); }).then(function (list) {
      savedReports = (list || []).sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; });
      renderReports();
    }).catch(function () { renderReports(); });
  }

  function putReport(rec) {
    var i = savedReports.findIndex(function (x) { return x.id === rec.id; });
    if (i >= 0) savedReports[i] = rec; else savedReports.unshift(rec);
    var drop = savedReports.splice(MAX_SAVED);
    renderReports();
    return idb("reports", "readwrite", function (s) {
      drop.forEach(function (d) { s.delete(d.id); });
      return s.put(rec);
    }).catch(function () {});
  }

  function deleteReport(id) {
    savedReports = savedReports.filter(function (x) { return x.id !== id; });
    renderReports();
    return idb("reports", "readwrite", function (s) { return s.delete(id); }).catch(function () {});
  }

  var STATUS_TEXT = {
    sent: "✓ Emailed to the office",
    sending: "Sending…",
    failed: "✗ Not emailed automatically",
    manual: "Saved — email it from your phone",
  };

  // Reports kept on this device that never reached the office (no signal, etc.).
  // Everything that was sent is in the shared list instead.
  function pendingReports() {
    return savedReports.filter(function (r) { return r.status !== "sent"; });
  }

  function updateCount() {
    var n = pendingReports().length + sharedReports.length;
    $("reportCount").textContent = n ? n : "";
  }

  function renderReports() {
    updateCount();
    updateKindSwitch();
    var list = pendingReports().filter(matchesFilters);
    var box = $("reportList");
    box.innerHTML = "";
    $("pendingBox").hidden = !list.length;

    list.forEach(function (r) {
      var el = document.createElement("div");
      el.className = "report";
      el.innerHTML =
        '<div class="report-top"><div><div class="report-title"></div><div class="report-meta"></div></div>' +
        '<span class="badge"></span></div>' +
        '<div class="report-status"></div>' +
        '<div class="report-actions">' +
          '<a class="btn ghost" data-act="open">Open PDF</a>' +
          '<button type="button" class="btn ghost" data-act="share">Share</button>' +
          '<button type="button" class="btn ghost" data-act="resend">Resend</button>' +
          '<button type="button" class="btn ghost" data-act="edit">Edit</button>' +
          '<button type="button" class="btn ghost danger" data-act="delete">Delete</button>' +
        '</div>';
      el.querySelector(".report-title").textContent = "Unit " + r.unit + " — " + r.vehicleType;
      el.querySelector(".report-meta").textContent = [r.company, r.inspector, new Date(r.createdAt).toLocaleString(undefined, {
        month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
      })].filter(Boolean).join(" · ");
      var badge = el.querySelector(".badge");
      badge.textContent = r.result;
      badge.className = "badge " + r.kind;
      var st = el.querySelector(".report-status");
      st.textContent = STATUS_TEXT[r.status] || "";
      st.className = "report-status " + (r.status === "sent" ? "sent" : r.status === "failed" ? "unsent" : "");

      var open = el.querySelector('[data-act="open"]');
      open.addEventListener("click", function () {
        var url = URL.createObjectURL(r.blob);
        open.href = url;
        open.download = r.filename;
        setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      });
      var share = el.querySelector('[data-act="share"]');
      var file = fileFor(r);
      share.hidden = !(file && navigator.canShare && navigator.canShare({ files: [file] }));
      share.addEventListener("click", function () {
        navigator.share({ files: [file], title: r.subject, text: r.subject }).catch(function () {});
      });
      var resend = el.querySelector('[data-act="resend"]');
      resend.hidden = !CFG.emailServiceUrl;
      resend.addEventListener("click", function () {
        if (!confirm("Email this report to the office again?")) return;
        resendReport(r, resend);
      });
      var editBtn = el.querySelector('[data-act="edit"]');
      editBtn.hidden = !r.state;   // reports from before editing existed can't be reopened
      editBtn.addEventListener("click", function () { editReport(r); });
      el.querySelector('[data-act="delete"]').addEventListener("click", function () {
        if (confirm("Delete the unsent report for unit " + r.unit + " from this device?")) deleteReport(r.id);
      });
      box.appendChild(el);
    });
  }

  function fileFor(r) {
    try { return new File([r.blob], r.filename, { type: "application/pdf" }); } catch (e) { return null; }
  }

  function blobToBase64(blob) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result).split(",")[1]); };
      fr.onerror = function () { reject(fr.error); };
      fr.readAsDataURL(blob);
    });
  }

  function resendReport(r, btn) {
    btn.disabled = true;
    btn.textContent = "Sending…";
    blobToBase64(r.blob).then(function (b64) {
      // Resend goes to the office list only, not to one-time contacts again.
      return sendAuto({ subject: r.subject, summary: r.summary, extraTo: [] }, { filename: r.filename, base64: b64 }, reportMeta(r), r.state);
    }).then(function () {
      r.status = "sent";
      putReport(r);
      toast("Report for unit " + r.unit + " was emailed to the office.");
      loadShared();
    }).catch(function () {
      alert("Couldn't send right now. Check your connection and try again.");
      btn.disabled = false;
      btn.textContent = "Resend";
    });
  }

  // Ask the browser not to clear saved reports to free up space.
  function keepStorage() {
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* ignore */ }
  }

  // Details the email sender logs alongside the saved PDF.
  function reportMeta(rec) {
    var meta = {
      createdAt: rec.createdAt, unit: rec.unit, company: rec.company, vehicleType: rec.vehicleType,
      result: rec.result, inspector: rec.inspector, kind: rec.kind, inspectionType: rec.inspectionType,
      reportId: rec.id, originalAt: rec.originalAt,
    };
    var details = rec.state ? summarizeData(rec.state.data, rec.state.translated) : null;
    if (details) Object.keys(details).forEach(function (k) { meta[k] = details[k]; });
    return meta;
  }

  // Operators, odometer, site, GPS ID and failed-item notes from saved form
  // answers (formData() shape), for the log and the Excel export. Notes are
  // in English where they were translated (see translateNotes).
  function summarizeData(data, translated) {
    if (!data) return null;
    var cat = data.vehicleCategory;
    var kind = data.inspectionKind || "snow";
    var active = function (x) { return (!x.kind || x.kind === kind) && (!x.onlyFor || x.onlyFor === cat); };
    var fails = [], gps = "";
    SECTIONS.forEach(function (sec, i) {
      if (!active(sec)) return;
      sec.items.forEach(function (x, j) {
        var def = itemDef(x);
        // Fill-in boxes hold whatever was typed, so only checks are answers.
        if (!active(def) || fillInput(sec, def)) return;
        var id = itemId(sec, i, j);
        if (data[id] === problemAnswer(sec, def)) {
          fails.push(def.name + ": " + noteIn(translated, id + "_note", (data[id + "_note"] || "").trim()).text);
        }
        if (def.passInDetails && data[id] === "Pass") gps = (data[id + "_pass"] || "").trim();
      });
    });
    var b = basicsOf(data);
    return {
      inspectionType: kindLabel(kind),
      operators: b.driver,
      odometer: b.mileage,
      site: b.site,
      gpsId: gps,
      failedCount: fails.length,
      failedNotes: fails.join("\n"),
    };
  }

  // Company, unit #, vehicle, driver(s), mileage and site from form answers
  // (formData() shape): what the report lists, email subject and Excel
  // report show. Snow inspections have them in the Vehicle & operators
  // card; general ones in the Vehicle information boxes with a role.
  function basicsOf(data) {
    var kind = data.inspectionKind || "snow";
    if (usesVehicleCard(kind)) {
      var other = (data.vehicleOther || "").trim();
      return {
        company: (data.company || "").trim(),
        unit: (data.unit || "").trim(),
        vehicle: !data.vehicleCategory ? "" : data.vehicleCategory + ": " +
          (data.vehicleType === "Other" && other ? "Other - " + other : data.vehicleType || ""),
        driver: (data.operators || []).map(function (o) { return o.name; }).filter(Boolean).join(", "),
        mileage: (data.odometer || "").trim(),
        site: (data.site || "").trim(),
      };
    }
    var b = { company: "", unit: "", vehicle: "", driver: "", mileage: "", site: "" };
    SECTIONS.forEach(function (sec, i) {
      if (sec.kind !== kind || !sec.info) return;
      sec.items.forEach(function (x, j) {
        var role = itemDef(x).role;
        if (role in b) b[role] = (data[itemId(sec, i, j)] || "").trim();
      });
    });
    return b;
  }

  function basics() { return basicsOf(formData()); }

  // ---------- filter & Excel export ----------
  function submittedAt(r) { return r.originalAt || r.createdAt; }

  function localDay(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return "";
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  // Sent reports shows one type at a time: Snow or General (remembered on this device).
  var REPORTS_KIND_KEY = "checklist-reports-kind";
  var reportsKind = KINDS[load(REPORTS_KIND_KEY)] ? load(REPORTS_KIND_KEY) : Object.keys(KINDS)[0];

  // Whether a report is shown: the chosen type, and it matches the search and filters.
  function matchesFilters(r) { return reportKind(r) === reportsKind && matchesSearchAndFilters(r); }

  // The search and filters, whatever the type (also used to count each side of the switch).
  function matchesSearchAndFilters(r) {
    if (!matchesSearch(r)) return false;
    var day = localDay(submittedAt(r));
    if ($("filterFrom").value && day < $("filterFrom").value) return false;
    if ($("filterTo").value && day > $("filterTo").value) return false;
    if ($("filterStatus").value && r.result !== $("filterStatus").value) return false;
    return true;
  }

  // The switch: which type is shown, and how many reports each has (with
  // the search and filters applied). Counts wait until the list has loaded.
  function updateKindSwitch() {
    var loaded = $("unlockForm").hidden && sharedVersion > 0;
    var all = pendingReports().concat(loaded ? sharedReports : []);
    $("reportKinds").querySelectorAll("label").forEach(function (l) {
      var input = l.querySelector("input");
      input.checked = input.value === reportsKind;
      var n = all.filter(function (r) { return reportKind(r) === input.value && matchesSearchAndFilters(r); }).length;
      l.querySelector("small").textContent = loaded || n ? n + " report" + (n === 1 ? "" : "s") : "";
    });
    $("sharedTitle").textContent = kindLabel(reportsKind) + " reports";
  }

  function updateFilterCount() {
    var unlocked = $("unlockForm").hidden && sharedVersion > 0;   // a list has loaded
    var n = sharedReports.filter(matchesFilters).length;
    $("exportBtn").disabled = !n;
    $("filterCount").textContent = !unlocked ? "Unlock All reports below to export."
      : n + (n === 1 ? " report matches" : " reports match") + " these filters.";
  }

  function exportExcel() {
    var list = sharedReports.filter(matchesFilters);
    if (!list.length) return;
    var btn = $("exportBtn");
    var label = btn.textContent;
    btn.disabled = true;
    // Reports logged before details were recorded: work them out from their saved answers.
    var need = list.filter(function (r) { return !r.hasDetails && r.hasState; });
    var done = 0;
    var chain = Promise.resolve();
    need.forEach(function (r) {
      chain = chain.then(function () {
        btn.textContent = "Preparing " + (++done) + " of " + need.length + "…";
        return sharedGet({ action: "state", id: r.reportId, passcode: load(PASS_KEY) || "" }).then(function (j) {
          if (j.ok && j.state) {
            var d = summarizeData(j.state.data, j.state.translated);
            Object.keys(d).forEach(function (k) { r[k] = d[k]; });
            r.hasDetails = true;
          }
        }).catch(function () { /* export it without details */ });
      });
    });
    chain.then(function () {
      var when = function (iso) { return iso ? formatWhen(iso) : ""; };
      // The columns, in each type's own words. Site / route and GPS ID are
      // snow-only (from the Vehicle & operators card and section 9).
      var card = usesVehicleCard(reportsKind);
      var field = function (k) { return function (r) { return r[k] || ""; }; };
      var cols = [
        ["Date submitted", function (r) { return when(submittedAt(r)); }, 20],
        ["Last updated", function (r) { return r.originalAt ? when(r.createdAt) : ""; }, 20],
        ["Company", field("company"), 22],
        [card ? "Vehicle type" : "Year / make / model", field("vehicleType"), 32],
        [card ? "Unit / vehicle #" : "Unit #", field("unit"), 14],
        [card ? "Operator(s)" : "Driver", field("operators"), 24],
        [card ? "Odometer" : "Mileage", field("odometer"), 12],
        card && ["Site / route assigned", field("site"), 24],
        ["Inspector", field("inspector"), 18],
        card && ["GPS ID", field("gpsId"), 14],
        ["Status", field("result"), 22],
        ["Failed items", function (r) { return r.hasDetails ? Number(r.failedCount) || 0 : ""; }, 10],
        ["Failed item notes", function (r) {
          return r.hasDetails ? (r.failedNotes || "") : "Details not available (submitted before they were recorded)";
        }, 60],
      ].filter(Boolean);
      var rows = [cols.map(function (c) { return c[0]; })];
      list.forEach(function (r) { rows.push(cols.map(function (c) { return c[1](r); })); });
      var from = $("filterFrom").value, to = $("filterTo").value, status = $("filterStatus").value;
      var name = "Inspection_Report_" + kindLabel(reportsKind).replace(/\s+/g, "-") +
        (from || to ? "_" + (from || "start") + "_to_" + (to || "today") : "_" + localDay(new Date().toISOString())) +
        (status ? "_" + status.replace(/\s+/g, "-") : "") + ".xlsx";
      downloadBlob(window.buildXlsx(rows, {
        sheetName: "Inspections",
        widths: cols.map(function (c) { return c[2]; }),
      }), name);
      toast("Excel report downloaded (" + list.length + " report" + (list.length === 1 ? "" : "s") + ").");
    }).catch(function (err) {
      alert("Couldn't create the Excel report: " + (err && err.message || err));
    }).then(function () {
      btn.textContent = label;
      updateFilterCount();
    });
  }

  // ---------- shared reports (Google Drive archive, all devices) ----------
  var PASS_KEY = "checklist-passcode";
  var sharedReports = [];
  var sharedPdfs = {};   // id -> Blob, once opened

  function sharedGet(params) {
    var q = Object.keys(params).map(function (k) { return k + "=" + encodeURIComponent(params[k]); }).join("&");
    return fetch(CFG.emailServiceUrl + "?" + q).then(function (res) { return res.json(); });
  }

  function setSharedState(state, msg) {
    var locked = state === "locked";
    $("unlockForm").hidden = !locked;
    $("sharedRefresh").hidden = locked;
    $("sharedError").hidden = !msg;
    $("sharedError").textContent = msg || "";
    if (state !== "ready") { $("sharedList").innerHTML = ""; $("sharedEmpty").hidden = state !== "loading"; }
    if (state === "loading") $("sharedEmpty").textContent = "Loading reports…";
    updateFilterCount();
    updateKindSwitch();
  }

  function loadShared() {
    if (!CFG.emailServiceUrl) { $("sharedCard").hidden = true; return; }
    var pass = load(PASS_KEY);
    if (!pass) { setSharedState("locked"); return; }
    setSharedState("loading");
    sharedGet({ action: "list", passcode: pass }).then(function (j) {
      if (j.ok && Array.isArray(j.reports)) {
        // Older script versions identify reports by their PDF file ID.
        sharedReports = j.reports.map(function (r) { r.reportId = r.reportId || r.id; return r; });
        sharedVersion = j.version || 3;
        setSharedState("ready");
        if (sharedVersion < 4) setSharedState("ready", "Update the Google email sender to turn on Resend, Edit and Delete here.");
        renderShared();
      } else if (j.ok) {
        setSharedState("error", "The Google email sender needs the latest update before reports can be shared between devices.");
      } else if (/passcode/i.test(j.error || "")) {
        store(PASS_KEY, null);
        setSharedState("locked", j.error);
      } else {
        setSharedState("error", j.error || "Couldn't load the reports.");
      }
    }).catch(function () {
      setSharedState("error", "Couldn't reach the reports. Check your connection and tap Refresh.");
    });
  }

  function matchesSearch(r) {
    var q = $("reportSearch").value.trim().toLowerCase();
    return !q || [r.unit, r.company, r.inspector, r.vehicleType, r.result].join(" ").toLowerCase().indexOf(q) >= 0;
  }

  function formatWhen(iso) {
    var d = new Date(iso);
    return isNaN(d) ? "" : d.toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  }

  var sharedVersion = 0;   // email sender script version that served the list

  function renderShared() {
    updateCount();
    updateFilterCount();
    updateKindSwitch();
    var list = sharedReports.filter(matchesFilters);
    var box = $("sharedList");
    box.innerHTML = "";
    if ($("unlockForm").hidden === false) return;
    $("sharedEmpty").hidden = list.length > 0;
    $("sharedEmpty").textContent = !sharedReports.length ? "No reports have been saved yet."
      : !sharedReports.some(function (r) { return reportKind(r) === reportsKind; }) ? "No " + kindLabel(reportsKind).toLowerCase() + " reports yet."
      : "No reports match your search or filters.";
    var canManage = sharedVersion >= 4;
    list.forEach(function (r) {
      var el = document.createElement("div");
      el.className = "report";
      el.innerHTML =
        '<div class="report-top"><div><div class="report-title"></div><div class="report-meta"></div></div>' +
        '<span class="badge"></span></div>' +
        '<div class="report-actions">' +
          '<button type="button" class="btn ghost" data-act="open">Open PDF</button>' +
          '<button type="button" class="btn ghost" data-act="share">Share</button>' +
          '<button type="button" class="btn ghost" data-act="resend">Resend</button>' +
          '<button type="button" class="btn ghost" data-act="edit">Edit</button>' +
          '<button type="button" class="btn ghost danger" data-act="delete">Delete</button>' +
        '</div>';
      el.querySelector(".report-title").textContent = "Unit " + r.unit + " — " + r.vehicleType;
      el.querySelector(".report-meta").textContent = [r.company, r.inspector, formatWhen(r.createdAt),
        r.originalAt ? "updated" : ""].filter(Boolean).join(" · ");
      var badge = el.querySelector(".badge");
      badge.textContent = r.result;
      badge.className = "badge " + (r.kind || "ok");

      var btns = {};
      ["open", "share", "resend", "edit", "delete"].forEach(function (k) { btns[k] = el.querySelector('[data-act="' + k + '"]'); });
      btns.share.hidden = !navigator.share;
      btns.resend.hidden = btns.delete.hidden = !canManage;
      btns.edit.hidden = !canManage || !r.hasState;

      btns.open.addEventListener("click", function () {
        busy(btns.open, "Loading…", sharedPdf(r).then(function (pdf) { downloadBlob(pdf.blob, pdf.filename); }));
      });
      btns.share.addEventListener("click", function () {
        busy(btns.share, "Loading…", sharedPdf(r).then(function (pdf) {
          var file = new File([pdf.blob], pdf.filename, { type: "application/pdf" });
          return navigator.share({ files: [file], title: r.subject || "Inspection report" }).catch(function (err) {
            // Some phones only allow sharing straight after a tap; the PDF is ready now.
            if (err && err.name === "NotAllowedError") toast("PDF ready. Tap Share again.");
          });
        }));
      });
      btns.resend.addEventListener("click", function () {
        if (!confirm("Email the report for unit " + r.unit + " to the office again?")) return;
        busy(btns.resend, "Sending…", sharedPost({ action: "resend", id: r.reportId }).then(function () {
          toast("Report for unit " + r.unit + " was emailed to the office.");
        }));
      });
      btns.edit.addEventListener("click", function () {
        if (formHasData() && !confirm("Replace the inspection on screen with this report to edit it? Anything not saved will be lost.")) return;
        busy(btns.edit, "Loading…", sharedGet({ action: "state", id: r.reportId, passcode: load(PASS_KEY) || "" }).then(function (j) {
          if (!j.ok) throw new Error(j.error || "Couldn't open this report.");
          openForEdit({ reportId: r.reportId, originalAt: r.originalAt || r.createdAt, unit: r.unit }, j.state);
        }));
      });
      btns.delete.addEventListener("click", function () {
        if (!confirm("Delete the report for unit " + r.unit + "? It will be removed from this list on every device. (The PDF stays in the Google Drive folder.)")) return;
        busy(btns.delete, "Deleting…", sharedPost({ action: "delete", id: r.reportId }).then(function () {
          sharedReports = sharedReports.filter(function (x) { return x.reportId !== r.reportId; });
          renderShared();
        }));
      });
      box.appendChild(el);
    });
  }

  // Runs a shared-report action, showing progress on its button and any error.
  function busy(btn, label, promise) {
    var text = btn.textContent;
    btn.disabled = true;
    btn.textContent = label;
    return promise.catch(function (err) {
      alert((err && err.message) || "Something went wrong. Check your connection and try again.");
    }).then(function () {
      btn.disabled = false;
      btn.textContent = text;
    });
  }

  function sharedPost(body) {
    body.passcode = load(PASS_KEY) || "";
    return fetch(CFG.emailServiceUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(body),
    }).then(function (res) { return res.json(); }).then(function (j) {
      if (!j.ok) throw new Error(j.error || "That didn't work.");
      return j;
    });
  }

  function sharedPdf(r) {
    var name = "Inspection_Unit-" + String(r.unit).replace(/[^A-Za-z0-9-]+/g, "-") + ".pdf";
    if (sharedPdfs[r.reportId]) return Promise.resolve(sharedPdfs[r.reportId]);
    return sharedGet({ action: "pdf", id: r.reportId, passcode: load(PASS_KEY) || "" }).then(function (j) {
      if (!j.ok) throw new Error(j.error || "Couldn't open the PDF.");
      var bytes = atob(j.pdfBase64);
      var arr = new Uint8Array(bytes.length);
      for (var i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
      sharedPdfs[r.reportId] = { blob: new Blob([arr], { type: "application/pdf" }), filename: j.filename || name };
      return sharedPdfs[r.reportId];
    });
  }

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }

  // ---------- save for later / edit submitted ----------
  // editing = { draftId?, reportId?, originalAt?, unit? }: what the form on screen came from.
  var EDITING_KEY = "checklist-editing";
  var editing = load(EDITING_KEY);
  var drafts = [];

  function setEditing(e) {
    editing = e;
    store(EDITING_KEY, e);
    var banner = $("editingBanner");
    banner.hidden = !e;
    if (!e) return;
    $("editingText").textContent = e.reportId
      ? "Editing submitted report — Unit " + (e.unit || "") + ". Submit to send the updated report."
      : "Continuing saved inspection — Unit " + (e.unit || "?");
  }

  function captureState() {
    return { data: formData(), photos: JSON.parse(JSON.stringify(photos)) };
  }

  function applyState(state) {
    store(DRAFT_KEY, state.data || null);
    photos = state.photos || {};
    savePhotos();
    restoreDraft();
    showExtraRows();
    renderAllPhotos();
    form.querySelectorAll(".missing, .invalid").forEach(function (el) { el.classList.remove("missing", "invalid"); });
    $("formError").hidden = true;
    closeSections();
    refresh();
  }

  function formHasData() {
    return !!($("company").value.trim() || $("unit").value.trim() ||
      form.querySelector('.item input[type="radio"]:checked') ||
      Array.prototype.some.call(form.querySelectorAll('.fill-input:not([type="date"])'), function (el) { return el.value.trim(); }));
  }

  function loadDrafts() {
    return idb("drafts", "readonly", function (s) { return s.getAll(); }).then(function (list) {
      drafts = (list || []).sort(function (a, b) { return a.savedAt < b.savedAt ? 1 : -1; });
      renderDrafts();
    }).catch(function () { renderDrafts(); });
  }

  function renderDrafts() {
    $("draftsCard").hidden = !drafts.length;
    var box = $("draftList");
    box.innerHTML = "";
    drafts.forEach(function (d) {
      var el = document.createElement("div");
      el.className = "report";
      el.innerHTML =
        '<div class="report-title"></div><div class="report-meta"></div>' +
        '<div class="report-actions">' +
          '<button type="button" class="btn primary" data-act="continue">Continue</button>' +
          '<button type="button" class="btn ghost danger" data-act="delete">Delete</button>' +
        '</div>';
      el.querySelector(".report-title").textContent = "Unit " + (d.unit || "(no unit yet)") + (d.vehicleType ? " — " + d.vehicleType : "");
      el.querySelector(".report-meta").textContent = [d.company, (d.reportId ? "Edit of submitted report · " : "") + "Saved " + formatWhen(d.savedAt)].filter(Boolean).join(" · ");
      el.querySelector('[data-act="continue"]').addEventListener("click", function () {
        if (formHasData() && !(editing && editing.draftId === d.id) &&
            !confirm("Replace the inspection on screen with this saved one? Anything not saved will be lost.")) return;
        applyState(d.state);
        setEditing({ draftId: d.id, reportId: d.reportId, originalAt: d.originalAt, unit: d.unit });
        window.scrollTo(0, 0);
      });
      el.querySelector('[data-act="delete"]').addEventListener("click", function () {
        if (!confirm("Delete this saved inspection?")) return;
        removeDraft(d.id);
        if (editing && editing.draftId === d.id) setEditing(Object.assign({}, editing, { draftId: null }));
      });
      box.appendChild(el);
    });
  }

  function removeDraft(id) {
    drafts = drafts.filter(function (x) { return x.id !== id; });
    renderDrafts();
    return idb("drafts", "readwrite", function (s) { return s.delete(id); }).catch(function () {});
  }

  function saveForLater() {
    var b = basics();
    var d = {
      id: (editing && editing.draftId) || Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      savedAt: new Date().toISOString(),
      unit: b.unit,
      company: b.company,
      vehicleType: b.vehicle,
      reportId: editing && editing.reportId,
      originalAt: editing && editing.originalAt,
      state: captureState(),
    };
    var i = drafts.findIndex(function (x) { return x.id === d.id; });
    if (i >= 0) drafts[i] = d; else drafts.unshift(d);
    keepStorage();
    return idb("drafts", "readwrite", function (s) { return s.put(d); }).then(function () {
      clearForm();
      renderDrafts();
      toast("Saved. Find it under \"Saved for later\" to finish it.");
    }).catch(function () {
      alert("Couldn't save on this phone. Please try again.");
    });
  }

  function editReport(r) {
    if (formHasData() && !confirm("Replace the inspection on screen with this report to edit it? Anything not saved will be lost.")) return;
    openForEdit({ reportId: r.id, originalAt: r.originalAt || r.createdAt, unit: r.unit }, r.state);
  }

  function openForEdit(ctx, state) {
    applyState(state);
    // They must re-confirm the inspection after making changes.
    $("certify").checked = false;
    saveDraft();
    setEditing(ctx);
    newTabView = "formView";
    showTab("new");
  }

  function toast(msg) {
    var t = document.createElement("div");
    t.className = "toast";
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 3500);
  }

  // ---------- tabs ----------
  var newTabView = "formView";   // which screen the New inspection tab shows
  function showTab(tab) {
    var reports = tab === "reports";
    $("tabNew").classList.toggle("active", !reports);
    $("tabReports").classList.toggle("active", reports);
    $("reportsView").hidden = !reports;
    $("formView").hidden = reports || newTabView !== "formView";
    $("doneView").hidden = reports || newTabView !== "doneView";
    $("progressText").parentNode.style.visibility = reports ? "hidden" : "";
    showBrand(reports ? reportsKind : currentKind());
    if (reports) { renderReports(); loadShared(); }
    window.scrollTo(0, 0);
  }

  // ---------- build the form ----------
  function secNumber(sec) { return sec.num; }
  function itemId(sec, i, j) { return sec.prefix + sec.num + "_" + j; }

  // Only the chosen inspection type's sections apply, and sections and items
  // marked onlyFor: "Truck" / "Machine" apply only to that category.
  function sectionActive(sec) {
    return (!sec.kind || sec.kind === currentKind()) &&
      (!sec.onlyFor || sec.onlyFor === valueOf("vehicleCategory"));
  }

  // Checklist items are a name, or { name, passInput, onlyFor }.
  // passInput asks for a value on Pass; onlyFor limits it to a category.
  function itemDef(x) { return typeof x === "string" ? { name: x } : x; }

  function build() {
    Object.keys(KINDS).forEach(function (k) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "btn primary";
      b.textContent = kindLabel(k);
      b.addEventListener("click", function () { setKind(k); });
      $("kindChoices").appendChild(b);

      // Its side of the Snow / General switch on Sent reports.
      var l = document.createElement("label");
      l.innerHTML = '<input type="radio" name="reportKind"><span><b></b><small></small></span>';
      l.querySelector("input").value = k;
      l.querySelector("b").textContent = KINDS[k].short || kindLabel(k);
      $("reportKinds").appendChild(l);
    });

    var cats = $("vehicleCategory");
    Object.keys(CFG.vehicleTypes || {}).forEach(function (c) {
      var l = document.createElement("label");
      l.innerHTML = '<input type="radio" name="vehicleCategory"><span></span>';
      l.querySelector("input").value = c;
      l.querySelector("span").textContent = c;
      cats.appendChild(l);
    });

    var root = $("checklist");
    SECTIONS.forEach(function (sec, i) {
      // Each section opens and closes by tapping its heading, which shows
      // how many of its items are done.
      var card = document.createElement("section");
      card.className = "card sec";
      card.dataset.section = i;
      card.innerHTML =
        '<h2><button type="button" class="sec-toggle" aria-expanded="false" aria-controls="secBody' + i + '">' +
          '<span class="sec-title"></span><span class="sec-count"></span>' +
        '</button></h2>' +
        '<div class="sec-body" id="secBody' + i + '" hidden></div>';
      card.querySelector(".sec-title").textContent = secNumber(sec) + ". " + sec.section;
      var body = card.querySelector(".sec-body");

      sec.items.forEach(function (x, j) {
        var def = itemDef(x);
        var name = def.name;
        var id = itemId(sec, i, j);
        var input = fillInput(sec, def);
        var answers = answersOf(sec).concat("N/A");
        var bad = problemAnswer(sec, def);
        var ask = bad === "Fail" ? "What failed?" : "What's wrong?";
        var item = document.createElement("div");
        item.className = "item";
        item.dataset.id = id;
        if (input === "photos") {
          // Just a place for extra photos.
          item.innerHTML =
            '<div class="item-name"></div>' +
            '<div class="photos" data-photos="' + id + '"></div>' +
            '<button type="button" class="photo-btn wide" data-add-photo="' + id + '">📷 Add photos<span class="count"></span></button>';
          item.querySelector(".item-name").textContent = name;
          body.appendChild(item);
          return;
        }
        item.innerHTML =
          '<div class="item-head">' +
            (input ? '<label class="item-name" for="' + id + '"></label>' : '<div class="item-name"></div>') +
            '<button type="button" class="photo-btn" data-add-photo="' + id + '" aria-label="Add photo">📷<span class="count"></span></button>' +
          '</div>' +
          (input
            ? '<div class="fill-row">' +
                (input === "notes"
                  ? '<textarea class="fill-input" id="' + id + '" name="' + id + '" rows="2"></textarea>'
                  : '<input class="fill-input" id="' + id + '" name="' + id + '" autocomplete="off">') +
                // A date always applies (and a date box can't hold "N/A").
                (input === "date" ? "" : '<button type="button" class="fill-na" data-na="' + id + '">N/A</button>') +
              '</div>'
            : '<div class="seg" role="radiogroup">' +
                // The problem answer turns red when picked, the other one green.
                answers.map(function (a) {
                  var cls = a === "N/A" ? "" : a === bad ? ' class="bad"' : ' class="good"';
                  return '<label' + cls + '><input type="radio" name="' + id + '" value="' + a + '"><span>' + a + '</span></label>';
                }).join("") +
              '</div>' +
              '<div class="item-note" hidden>' +
                '<input name="' + id + '_note" placeholder="' + ask + '" aria-label="' + ask + '">' +
              '</div>' +
              (def.passContacts
                ? '<div class="item-pass" hidden><span class="label"></span>' +
                    '<div class="contacts" data-contacts="' + id + '"></div>' +
                    '<button type="button" class="btn ghost small" data-add-contact="' + id + '">+ Add additional contact information</button>' +
                  '</div>'
                : def.passInput
                ? '<label class="item-pass" hidden><span class="label"></span>' +
                    (def.passMultiline
                      ? '<textarea name="' + id + '_pass" rows="3" autocomplete="off"></textarea>'
                      : '<input name="' + id + '_pass" autocomplete="off" autocapitalize="characters">') +
                  '</label>'
                : '')) +
          '<div class="photos" data-photos="' + id + '"></div>';
        item.querySelector(".item-name").textContent = name;
        if (input) {
          var box = item.querySelector(".fill-input");
          if (input === "phone") box.type = "tel";
          else if (input === "date") box.type = "date";
          else if (input === "number") box.setAttribute("inputmode", "decimal");
          else if (input === "caps") {
            box.setAttribute("autocapitalize", "characters");
            box.setAttribute("autocorrect", "off");
            box.spellcheck = false;
          } else if (input === "text") box.setAttribute("autocapitalize", "words");
          var na = item.querySelector(".fill-na");
          if (na) na.setAttribute("aria-label", name + ": N/A");
        }
        if (def.passInput) item.querySelector(".item-pass .label").textContent = def.passInput;
        if (def.passContacts) addContact(item.querySelector(".contacts"));
        if (!input) item.querySelector(".seg").setAttribute("aria-label", name);
        item.querySelector(".photo-btn").setAttribute("aria-label", "Add photo: " + name);
        body.appendChild(item);
      });
      root.appendChild(card);
    });
  }

  // Open or close a checklist section.
  function setSectionOpen(card, open) {
    if (!card) return;
    card.querySelector(".sec-toggle").setAttribute("aria-expanded", open ? "true" : "false");
    card.querySelector(".sec-body").hidden = !open;
  }

  function closeSections() {
    form.querySelectorAll("#checklist .sec").forEach(function (card) { setSectionOpen(card, false); });
  }

  // Each section's heading: how many of its items are done, a ✓ once they
  // all are, and red while one that was missed on Submit is still blank.
  function updateSectionHeads(items) {
    var counts = {};
    items.forEach(function (it) {
      var c = counts[it.sec] || (counts[it.sec] = { done: 0, total: 0 });
      c.total++;
      if (answerOf(it)) c.done++;
    });
    form.querySelectorAll("#checklist .sec").forEach(function (card) {
      var c = counts[card.dataset.section] || { done: 0, total: 0 };
      card.querySelector(".sec-count").textContent = c.total ? c.done + " / " + c.total : "";
      card.classList.toggle("done", c.total > 0 && c.done === c.total);
      card.classList.toggle("has-missing", !!card.querySelector(".item.missing:not([hidden])"));
    });
  }

  var shownKind = null;
  var LOGO = { src: $("topbarLogo").getAttribute("src"), alt: $("topbarLogo").alt };

  // The title and logo at the top for a type (config.js), or the usual ones.
  // They follow the inspection on the form, or the type shown on Sent reports.
  function showBrand(k) {
    var t = KINDS[k] || {};
    $("brandName").textContent = t.title || CFG.appTitle || "";
    $("topbarLogo").src = t.logo || LOGO.src;
    $("topbarLogo").alt = t.logoAlt || LOGO.alt;
  }
  // Title, type bar and policy text for the chosen inspection type.
  function showKind() {
    var k = currentKind();
    $("kindCard").hidden = !!k;
    form.hidden = !k;
    if (k === shownKind) return;
    shownKind = k;
    if ($("reportsView").hidden) showBrand(k);
    $("kindText").textContent = kindLabel(k);
    var pol = $("policy");
    pol.innerHTML = "";
    kindPolicy(k).forEach(function (t) {
      var p = document.createElement("p");
      p.textContent = t;
      pol.appendChild(p);
    });
    pol.hidden = !kindPolicy(k).length;
  }

  function setKind(k) {
    $("inspectionKind").value = k;
    // Date boxes start at today.
    allItems().forEach(function (it) {
      if (it.input === "date" && !fillValue(it.id)) form.elements[it.id].value = localDay(new Date().toISOString());
    });
    refresh();
    saveDraft();
    window.scrollTo(0, 0);
  }

  function allItems() {
    var out = [];
    SECTIONS.forEach(function (sec, i) {
      if (!sectionActive(sec)) return;
      sec.items.forEach(function (x, j) {
        var def = itemDef(x);
        var input = fillInput(sec, def);
        // A photos area has nothing to answer.
        if (!sectionActive(def) || input === "photos") return;
        out.push({ section: sec.section, sec: i, name: def.name, input: input, problem: input ? "" : problemAnswer(sec, def),
          info: !!sec.info, passInput: def.passInput, passContacts: def.passContacts, passInDetails: def.passInDetails, id: itemId(sec, i, j) });
      });
    });
    return out;
  }

  // What's typed in a fill-in box.
  function fillValue(id) { return form.elements[id].value.trim(); }

  // A box's answer as the report shows it, with dates written out.
  function fillText(id, input) {
    var v = fillValue(id);
    var d = input === "date" && v ? new Date(v + "T00:00") : null;
    return d && !isNaN(d) ? d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : v;
  }

  // An item's answer: what's typed in its box, or the button picked.
  function answerOf(it) { return it.input ? fillValue(it.id) : valueOf(it.id); }

  // Whether a check (from allItems()) was given its problem answer.
  function hasProblem(it) { return !it.input && valueOf(it.id) === it.problem; }

  function valueOf(name) {
    var el = form.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : "";
  }

  // ---------- contacts (name + number rows on some items) ----------
  function addContact(box, name, phone) {
    var row = document.createElement("div");
    row.className = "contact-row";
    row.innerHTML =
      '<input class="ct-name" name="ct_name" placeholder="Contact Name" aria-label="Contact name" autocomplete="off">' +
      '<input class="ct-phone" name="ct_phone" type="tel" inputmode="tel" placeholder="Contact Number" aria-label="Contact number" autocomplete="off">' +
      '<button type="button" class="op-remove" aria-label="Remove contact">×</button>';
    row.querySelector(".ct-name").value = name || "";
    row.querySelector(".ct-phone").value = phone || "";
    row.querySelector(".op-remove").addEventListener("click", function () {
      row.remove();
      updateContactButtons(box);
      saveDraft();
    });
    box.appendChild(row);
    updateContactButtons(box);
    return row;
  }

  function updateContactButtons(box) {
    var rows = box.querySelectorAll(".contact-row");
    rows.forEach(function (r) { r.querySelector(".op-remove").hidden = rows.length < 2; });
  }

  function contactBoxes() { return form.querySelectorAll("[data-contacts]"); }

  function getContacts(id) {
    var box = form.querySelector('[data-contacts="' + id + '"]');
    return Array.prototype.map.call(box.querySelectorAll(".contact-row"), function (r) {
      return { name: r.querySelector(".ct-name").value.trim(), phone: r.querySelector(".ct-phone").value.trim() };
    });
  }

  function resetContacts(saved) {
    contactBoxes().forEach(function (box) {
      var list = (saved && saved[box.dataset.contacts]) || [{}];
      box.innerHTML = "";
      list.forEach(function (c) { addContact(box, c.name, c.phone); });
    });
  }

  function contactsText(id) {
    return getContacts(id).filter(function (c) { return c.name || c.phone; })
      .map(function (c) { return c.name + " - " + c.phone; }).join("\n");
  }

  // ---------- operators ----------
  function newOpId() { return "op" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); }

  function addOperator(id, name) {
    id = id || newOpId();
    var row = document.createElement("div");
    row.className = "operator";
    row.dataset.op = id;
    row.innerHTML =
      '<div class="operator-row">' +
        '<input name="op_' + id + '" placeholder="Operator name" aria-label="Operator name" autocomplete="off">' +
        '<button type="button" class="op-remove" aria-label="Remove operator">×</button>' +
      '</div>' +
      '<div class="photos" data-photos="' + id + '"></div>' +
      '<button type="button" class="photo-btn wide" data-add-photo="' + id + '">📷 Add driver\'s license photo<span class="count"></span></button>';
    row.querySelector("input").value = name || "";
    row.querySelector(".op-remove").addEventListener("click", function () {
      var hasData = row.querySelector("input").value.trim() || (photos[id] && photos[id].length);
      if (hasData && !confirm("Remove this operator and their license photo?")) return;
      row.remove();
      if (photos[id]) { delete photos[id]; savePhotos(); }
      updateOperatorButtons();
      saveDraft();
    });
    $("operators").appendChild(row);
    renderPhotos(id);
    updateOperatorButtons();
    return row;
  }

  function updateOperatorButtons() {
    var rows = $("operators").querySelectorAll(".operator");
    rows.forEach(function (r) { r.querySelector(".op-remove").hidden = rows.length < 2; });
  }

  function getOperators() {
    return Array.prototype.map.call($("operators").querySelectorAll(".operator"), function (r) {
      return { id: r.dataset.op, name: r.querySelector("input").value.trim() };
    });
  }

  function resetOperators(list) {
    $("operators").innerHTML = "";
    (list && list.length ? list : [{}]).forEach(function (o) { addOperator(o.id, o.name); });
  }

  // ---------- photos ----------
  function renderPhotos(key) {
    var box = form.querySelector('[data-photos="' + key + '"]');
    if (!box) return;
    box.innerHTML = "";
    (photos[key] || []).forEach(function (ph) {
      var cell = document.createElement("div");
      cell.className = "photo";
      var img = document.createElement("img");
      img.src = ph.data;
      img.alt = "Photo";
      var del = document.createElement("button");
      del.type = "button";
      del.textContent = "×";
      del.setAttribute("aria-label", "Remove photo");
      del.addEventListener("click", function () {
        if (!confirm("Remove this photo?")) return;
        photos[key] = photos[key].filter(function (p) { return p.id !== ph.id; });
        if (!photos[key].length) delete photos[key];
        renderPhotos(key);
        savePhotos();
      });
      cell.appendChild(img);
      cell.appendChild(del);
      box.appendChild(cell);
    });
    var btn = form.querySelector('[data-add-photo="' + key + '"] .count');
    var n = photos[key] ? photos[key].length : 0;
    if (btn) btn.textContent = !n ? "" : btn.closest(".wide") ? " (" + n + ")" : " " + n;
  }

  function renderAllPhotos() {
    form.querySelectorAll("[data-photos]").forEach(function (box) { renderPhotos(box.dataset.photos); });
  }

  // Shrink to a sensible size so reports stay small enough to email.
  function processPhoto(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var scale = Math.min(1, PHOTO_MAX / Math.max(img.naturalWidth, img.naturalHeight));
        var w = Math.round(img.naturalWidth * scale);
        var h = Math.round(img.naturalHeight * scale);
        var c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        var ctx = c.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        resolve({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), data: c.toDataURL("image/jpeg", PHOTO_QUALITY), w: w, h: h });
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("Could not read photo")); };
      img.src = url;
    });
  }

  function addPhotos(key, files) {
    var btn = form.querySelector('[data-add-photo="' + key + '"]');
    if (btn) btn.classList.add("busy");
    var jobs = Array.prototype.map.call(files, function (f) {
      return processPhoto(f).catch(function () { return null; });
    });
    return Promise.all(jobs).then(function (list) {
      list = list.filter(Boolean);
      if (!list.length) return;
      photos[key] = (photos[key] || []).concat(list);
      renderPhotos(key);
      savePhotos();
    }).then(function () {
      if (btn) btn.classList.remove("busy");
    });
  }

  // ---------- UI updates ----------
  // ---------- one-time extra recipients ----------
  var EMAIL_RE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[A-Za-z]{2,}$/;

  function extraInputs() { return $("extraEmails").querySelectorAll("input"); }

  function showExtraRows() {
    var inputs = extraInputs();
    var last = 0;
    inputs.forEach(function (el, i) { if (el.value.trim()) last = i; });
    inputs.forEach(function (el, i) { if (i <= last) el.hidden = false; });
    updateAddEmailBtn();
  }

  function updateAddEmailBtn() {
    var hidden = Array.prototype.filter.call(extraInputs(), function (el) { return el.hidden; });
    $("addEmailBtn").hidden = !hidden.length;
  }

  // Valid, unique addresses not already on the office list.
  function extraEmails() {
    var office = (CFG.reportEmail || "").toLowerCase().split(",").map(function (a) { return a.trim(); });
    var out = [];
    extraInputs().forEach(function (el) {
      var a = el.value.trim().toLowerCase();
      if (a && office.indexOf(a) < 0 && out.indexOf(a) < 0) out.push(a);
    });
    return out;
  }

  // Fill the vehicle list for the chosen category (Truck / Machine),
  // keeping the current pick if it's still in the list.
  function populateTypes() {
    var cat = valueOf("vehicleCategory");
    var sel = $("vehicleType");
    var keep = sel.value;
    var list = (CFG.vehicleTypes || {})[cat] || [];
    sel.innerHTML = '<option value="">Select…</option>';
    list.forEach(function (t) {
      var o = document.createElement("option");
      o.textContent = t;
      sel.appendChild(o);
    });
    sel.value = list.indexOf(keep) >= 0 ? keep : "";
  }

  // Labels that change with Truck / Machine.
  function updateLabels() {
    var cat = valueOf("vehicleCategory");
    $("vehicleTypeLabel").textContent = (CFG.vehicleTypeLabels || {})[cat] || "Type of " + cat;
    $("vehicleOtherLabel").textContent = otherLabel();
    $("unitLabel").textContent = unitLabel();
  }

  function unitLabel() {
    return (CFG.unitLabels || {})[valueOf("vehicleCategory")] || "Unit / vehicle #";
  }

  function otherLabel() {
    return (CFG.vehicleOtherLabels || {})[valueOf("vehicleCategory")] || "Describe your vehicle";
  }

  function refresh() {
    showKind();
    updateLabels();
    $("vehicleTypeField").hidden = !valueOf("vehicleCategory");
    $("vehicleOtherField").hidden = $("vehicleTypeField").hidden || $("vehicleType").value !== "Other";
    $("vehicleCard").hidden = !usesVehicleCard(currentKind());
    SECTIONS.forEach(function (sec, i) {
      var card = form.querySelector('.card[data-section="' + i + '"]');
      card.hidden = !sectionActive(sec);
      sec.items.forEach(function (x, j) {
        card.querySelector('.item[data-id="' + itemId(sec, i, j) + '"]').hidden = !sectionActive(itemDef(x));
      });
    });
    var items = allItems();
    var done = 0;
    items.forEach(function (it) {
      var row = form.querySelector('.item[data-id="' + it.id + '"]');
      var v = answerOf(it);
      if (v) {
        done++;
        row.classList.remove("missing");
      }
      if (it.input) {
        var na = row.querySelector(".fill-na");
        if (na) na.classList.toggle("on", v.toUpperCase() === "N/A");
        return;
      }
      row.querySelector(".item-note").hidden = v !== it.problem;
      if (it.passInput) row.querySelector(".item-pass").hidden = v !== "Pass";
    });
    updateSectionHeads(items);
    $("progressText").textContent = currentKind() ? done + " / " + items.length : "";
  }

  // ---------- drafts ----------
  function saveDraft() {
    store(DRAFT_KEY, formData());
    if ($("inspector").value.trim()) store(INSPECTOR_KEY, $("inspector").value.trim());
  }

  // Everything typed or picked on the form (photos are kept separately).
  function formData() {
    var data = {};
    Array.prototype.forEach.call(form.elements, function (el) {
      var key = el.name || el.id;
      if (!key || el.type === "file" || key.indexOf("op_") === 0 || key.indexOf("ct_") === 0) return;
      if (el.type === "radio") { if (el.checked) data[key] = el.value; }
      else if (el.type === "checkbox") data[key] = el.checked;
      else data[key] = el.value;
    });
    data.operators = getOperators();
    data.contacts = {};
    contactBoxes().forEach(function (box) { data.contacts[box.dataset.contacts] = getContacts(box.dataset.contacts); });
    return data;
  }

  function restoreDraft() {
    var data = load(DRAFT_KEY);
    resetOperators(data && data.operators);
    resetContacts(data && data.contacts);
    if (data) {
      Array.prototype.forEach.call(form.elements, function (el) {
        var key = el.name || el.id;
        if (!key || !(key in data)) return;
        if (el.type === "radio") el.checked = data[key] === el.value;
        else if (el.type === "checkbox") el.checked = !!data[key];
        else el.value = data[key];
      });
      // The vehicle list only exists once a category is set.
      populateTypes();
      $("vehicleType").value = data.vehicleType || "";
    }
    // Inspections started before there was a choice are snow inspections.
    $("inspectionKind").value = !data ? "" : "inspectionKind" in data ? data.inspectionKind || "" : "snow";
    if (!$("inspector").value) $("inspector").value = load(INSPECTOR_KEY) || "";
  }

  // ---------- validation ----------
  function showError(msg, focusEl) {
    var e = $("formError");
    e.textContent = msg;
    e.hidden = false;
    if (focusEl) {
      // Open its section first, if it's in a closed one.
      setSectionOpen(focusEl.closest(".sec"), true);
      focusEl.scrollIntoView({ behavior: "smooth", block: "center" });
      if (focusEl.focus) setTimeout(function () { focusEl.focus({ preventScroll: true }); }, 300);
    }
  }

  // The Vehicle & operators card, on inspections that use it.
  function validateVehicleCard() {
    if (!$("company").value.trim()) {
      $("company").classList.add("invalid");
      showError("Please enter the company.", $("company"));
      return false;
    }

    if (!valueOf("vehicleCategory")) {
      showError("Please choose Truck or Machine.", $("vehicleCategory"));
      return false;
    }

    var fields = [
      [$("vehicleType"), "Please choose the vehicle type."],
      [$("vehicleOther"), "Please " + otherLabel().charAt(0).toLowerCase() + otherLabel().slice(1) + ".", $("vehicleType").value === "Other"],
      [$("unit"), "Please enter the " + unitLabel().toLowerCase() + "."],
    ];
    for (var k = 0; k < fields.length; k++) {
      var f = fields[k];
      if (f.length > 2 && !f[2]) continue;
      if (!f[0].value.trim()) {
        f[0].classList.add("invalid");
        showError(f[1], f[0]);
        return false;
      }
    }

    var opInputs = $("operators").querySelectorAll("input");
    var named = Array.prototype.filter.call(opInputs, function (i) { return i.value.trim(); });
    if (!named.length) {
      opInputs[0].classList.add("invalid");
      showError("Please enter at least one vehicle operator.", opInputs[0]);
      return false;
    }
    return true;
  }

  function validate() {
    $("formError").hidden = true;
    form.querySelectorAll(".invalid").forEach(function (el) { el.classList.remove("invalid"); });

    if (usesVehicleCard(currentKind()) && !validateVehicleCard()) return false;

    // Every box filled in (or N/A) and every check answered.
    var missing = allItems().filter(function (it) { return !answerOf(it); });
    missing.forEach(function (it) {
      form.querySelector('.item[data-id="' + it.id + '"]').classList.add("missing");
      if (it.input) form.elements[it.id].classList.add("invalid");
    });
    updateSectionHeads(allItems());
    if (missing.length) {
      var first = missing[0];
      if (first.input) showError("Please fill in " + first.name + (first.input === "date" ? "." : ", or tap N/A."), form.elements[first.id]);
      else showError(missing.length + " checklist item" + (missing.length > 1 ? "s" : "") + " not answered.",
        form.querySelector('.item[data-id="' + first.id + '"]'));
      return false;
    }

    var noNote = allItems().filter(function (it) {
      return hasProblem(it) && !form.elements[it.id + "_note"].value.trim();
    })[0];
    if (noNote) {
      var input = form.elements[noNote.id + "_note"];
      input.classList.add("invalid");
      showError((noNote.problem === "Fail" ? "Please describe what failed: " : "Please say what's wrong: ") + noNote.name, input);
      return false;
    }

    var contactItems = allItems().filter(function (it) { return it.passContacts && valueOf(it.id) === "Pass"; });
    for (var c = 0; c < contactItems.length; c++) {
      var box = form.querySelector('[data-contacts="' + contactItems[c].id + '"]');
      var rows = box.querySelectorAll(".contact-row");
      var complete = 0;
      for (var r = 0; r < rows.length; r++) {
        var nm = rows[r].querySelector(".ct-name"), ph = rows[r].querySelector(".ct-phone");
        if (nm.value.trim() && ph.value.trim()) { complete++; continue; }
        if (nm.value.trim() || ph.value.trim()) {
          var empty = nm.value.trim() ? ph : nm;
          empty.classList.add("invalid");
          showError("Please enter both a contact name and number.", empty);
          return false;
        }
      }
      if (!complete) {
        rows[0].querySelector(".ct-name").classList.add("invalid");
        showError("Please add at least one contact for: " + contactItems[c].name, rows[0].querySelector(".ct-name"));
        return false;
      }
    }

    var noPassValue = allItems().filter(function (it) {
      return it.passInput && !it.passContacts && valueOf(it.id) === "Pass" && !form.elements[it.id + "_pass"].value.trim();
    })[0];
    if (noPassValue) {
      var passInput = form.elements[noPassValue.id + "_pass"];
      passInput.classList.add("invalid");
      showError("Please fill in: " + noPassValue.passInput, passInput);
      return false;
    }

    if (!valueOf("result")) {
      showError("Please choose the inspection result: Approved, Conditional Approval, or Rejected.", $("resultField"));
      return false;
    }
    if (!$("inspector").value.trim()) {
      $("inspector").classList.add("invalid");
      showError("Please enter the name of the inspector.", $("inspector"));
      return false;
    }
    var badEmail = Array.prototype.filter.call(extraInputs(), function (el) {
      return el.value.trim() && !EMAIL_RE.test(el.value.trim());
    })[0];
    if (badEmail) {
      badEmail.classList.add("invalid");
      showError("Please check this email address: " + badEmail.value.trim(), badEmail);
      return false;
    }
    if (!$("certify").checked) {
      showError("Please tick the box confirming the inspection.", $("certify"));
      return false;
    }
    return true;
  }

  // ---------- report ----------
  function pad(n) { return (n < 10 ? "0" : "") + n; }

  // tr: translated notes, from translateNotes.
  function buildReport(tr) {
    var now = new Date();
    var when = now.toLocaleString(undefined, {
      year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
    });
    var isoDate = now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
    var items = allItems();
    var fails = items.filter(hasProblem);
    var result = valueOf("result");
    var b = basics();
    var unit = b.unit;
    var inspector = $("inspector").value.trim();
    var company = b.company;
    var card = usesVehicleCard(currentKind());
    var info = items.filter(function (it) { return it.info; });
    var operators = !card ? [] : getOperators().filter(function (o) { return o.name; });
    var operatorNames = operators.map(function (o) { return o.name; }).join(", ");
    var appName = CFG.companyName || "Fleet";
    var typeLabel = kindLabel(currentKind());
    var kind = result === "Rejected" ? "oos" : result === "Conditional Approval" ? "issues" : "ok";
    var flag = result.toUpperCase() +
      (fails.length ? " - " + fails.length + " FAILED ITEM" + (fails.length > 1 ? "S" : "") : "");

    // Up top: the Vehicle & operators card, or the Vehicle information boxes.
    var details = [["Inspection type", typeLabel]].concat(!card ? [] : [
      ["Company", company],
      ["Vehicle type", b.vehicle],
      [unitLabel(), unit],
      ["Vehicle operator" + (operators.length > 1 ? "s" : ""), operatorNames],
      ["Odometer", b.mileage],
      ["Site / route assigned", b.site],
    ], info.map(function (it) { return [it.name, fillText(it.id, it.input)]; }), [
      ["Inspector", inspector],
      // General reports have their own Date box, so this one is when it was sent.
      [card ? "Date" : "Submitted", when],
      ["Inspection result", result === "Conditional Approval" ? result + " (approved pending repairs)" : result],
    ]);
    // Their photos (the vehicle photo, or e.g. the VIN plate) go with them.
    var detailPhotos = card ? [{ label: "Vehicle", photos: photos.vehicle || [] }]
      : info.map(function (it) { return { label: it.name, photos: photos[it.id] || [] }; });
    // Values asked for on Pass (e.g. the GPS ID number) also go up top.
    items.forEach(function (it) {
      if (it.passInDetails && valueOf(it.id) === "Pass") details.push([it.passInput, form.elements[it.id + "_pass"].value.trim()]);
    });

    var sections = [];
    SECTIONS.forEach(function (sec, i) {
      if (!sectionActive(sec) || sec.info) return;
      sections.push({
        name: secNumber(sec) + ". " + sec.section,
        items: sec.items.map(function (x, j) {
          var def = itemDef(x);
          if (!sectionActive(def)) return null;
          var id = itemId(sec, i, j);
          var input = fillInput(sec, def);
          // A box shows what was written; a photos area only its photos, if any.
          if (input === "photos" && !(photos[id] || []).length) return null;
          if (input) {
            var typed = noteIn(tr, id, input === "photos" ? "" : fillText(id, input));
            return { name: def.name, fill: true, result: "", note: "", photos: photos[id] || [],
              detail: typed.text, detailOriginal: typed.from };
          }
          var result = valueOf(id);
          var problem = result === problemAnswer(sec, def);
          var note = noteIn(tr, id + "_note", problem ? form.elements[id + "_note"].value.trim() : "");
          var passValue = !def.passInput || result !== "Pass" ? ""
            : def.passContacts ? contactsText(id)
            : form.elements[id + "_pass"].value.trim();
          return {
            name: def.name,
            result: result,
            problem: problem,
            note: note.text,
            noteOriginal: note.from,
            detail: !passValue ? "" : def.passContacts ? def.passInput + ":\n" + passValue : def.passInput + ": " + passValue,
            photos: photos[id] || [],
          };
        }).filter(Boolean),
      });
    });

    // Plain-text summary for the email body.
    var L = [];
    L.push(appName + " - " + typeLabel);
    L.push("");
    L.push("STATUS: " + flag);
    details.forEach(function (d) { if (d[1]) L.push(d[0] + ": " + d[1]); });
    if (fails.length) {
      L.push("");
      L.push("FAILED ITEMS");
      fails.forEach(function (it) {
        var note = noteIn(tr, it.id + "_note", form.elements[it.id + "_note"].value.trim());
        L.push("  x " + it.name + " - " + note.text);
        if (note.from) L.push("    (Translated from: " + note.from + ")");
      });
    }
    var notes = noteIn(tr, "notes", $("notes").value.trim());
    if (notes.text) {
      L.push("");
      L.push("NOTES");
      L.push("  " + notes.text);
      if (notes.from) L.push("  (Translated from: " + notes.from + ")");
    }
    // Only photos that end up in the report (not ones on hidden sections).
    var photoCount = ["notes"].concat(operators.map(function (o) { return o.id; }))
      .reduce(function (n, k) { return n + (photos[k] || []).length; }, 0) +
      detailPhotos.reduce(function (n, g) { return n + g.photos.length; }, 0) +
      sections.reduce(function (n, sec) {
        return n + sec.items.reduce(function (m, it) { return m + it.photos.length; }, 0);
      }, 0);
    var licenseCount = operators.reduce(function (n, o) { return n + (photos[o.id] || []).length; }, 0);
    if (operators.length) L.push("License photos: " + licenseCount + " (in PDF)");
    var safeUnit = unit.replace(/[^A-Za-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "vehicle";
    var filename = (currentKind() === "general" ? "General_" : "Snow_") + "Inspection_Unit-" + safeUnit + "_" + isoDate + ".pdf";

    return {
      basics: b,
      subject: (editing && editing.reportId ? "[UPDATED] " : "") + "[" + flag + "] Unit " + unit + (company ? " (" + company + ")" : "") + " " + typeLabel.toLowerCase() + " - " + inspector + " - " + now.toLocaleDateString(),
      summary: L.join("\n"),
      photoCount: photoCount,
      outOfService: kind !== "ok" || fails.length > 0,
      extraTo: extraEmails(),
      filename: filename,
      pdfData: {
        title: typeLabel + " Report",
        company: appName,
        status: { kind: kind, label: flag },
        details: details,
        result: result,
        sections: sections,
        notes: notes.text,
        notesOriginal: notes.from,
        notesPhotos: photos.notes || [],
        detailPhotos: detailPhotos,
        policy: kindPolicy(currentKind()),
        inspector: inspector,
        operators: operators.map(function (o) { return { name: o.name, photos: photos[o.id] || [] }; }),
        dateStr: when,
        footer: appName + "  |  Unit " + unit + "  |  " + when,
        headerNote: editing && editing.reportId ? "UPDATED (originally submitted " + formatWhen(editing.originalAt) + ")" : "",
        filename: filename,
      },
    };
  }

  // Full text version, used only when the PDF can't be attached.
  function fullText(r) {
    var L = [r.summary, "", "FULL CHECKLIST"];
    r.pdfData.sections.forEach(function (s) {
      L.push("");
      L.push("[" + s.name + "]");
      s.items.forEach(function (it) {
        L.push("  " + (it.result.toUpperCase() + "    ").slice(0, 4) + "  " + it.name +
          (it.detail ? " (" + it.detail + ")" : ""));
      });
    });
    L.push("");
    L.push("Certified accurate by " + r.pdfData.inspector + ".");
    return L.join("\n");
  }

  // ---------- translating notes ----------
  // Drivers can type notes in Spanish (or any language). Before the PDF is
  // made, the email sender translates them, so the report shows them in
  // English with the driver's own words underneath. With no signal, no reply
  // in time, or an email sender older than version 7, notes go in as typed.
  var TRANSLATE_WAIT = 15000;

  // The typed notes that go into the report (failed-item notes, notes boxes
  // and the Notes at the bottom) as [field name, text], if they have words
  // (not just numbers, or N/A).
  function typedNotes() {
    var out = [];
    var add = function (name) {
      var t = form.elements[name] ? form.elements[name].value.trim() : "";
      if (/[A-Za-z\u00C0-\uFFFF]/.test(t) && !/^n\/?a\.?$/i.test(t)) out.push([name, t]);
    };
    allItems().forEach(function (it) {
      if (it.input === "notes") add(it.id);
      else if (hasProblem(it)) add(it.id + "_note");
    });
    add("notes");
    return out;
  }

  function canTranslate(notes) {
    return notes.length > 0 && !!CFG.emailServiceUrl && navigator.onLine !== false;
  }

  // Resolves to { field name: { from: what was typed, text: English } } for
  // the notes that translation changed. Never fails: {} means as typed.
  function translateNotes(notes) {
    if (!canTranslate(notes)) return Promise.resolve({});
    var texts = [];
    notes.forEach(function (n) { if (texts.indexOf(n[1]) < 0) texts.push(n[1]); });
    var ask = fetch(CFG.emailServiceUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "translate", texts: texts }),
    }).then(function (res) { return res.json(); }).then(function (j) {
      var out = {};
      if (!j || !j.ok || !Array.isArray(j.texts)) return out;
      notes.forEach(function (n) {
        var en = String(j.texts[texts.indexOf(n[1])] || "").trim();
        if (en && !sameWords(en, n[1])) out[n[0]] = { from: n[1], text: en };
      });
      return out;
    });
    var giveUp = new Promise(function (resolve) { setTimeout(function () { resolve({}); }, TRANSLATE_WAIT); });
    return Promise.race([ask, giveUp]).catch(function () { return {}; });
  }

  // English comes back as it was, give or take case and punctuation.
  function sameWords(a, b) {
    var words = function (s) { return String(s).toLowerCase().replace(/[\s!-\/:-@\[-`{-~¡¿]+/g, ""); };
    return words(a) === words(b);
  }

  // A typed note as the report shows it: in English if it was translated
  // (and hasn't changed since), with what was typed as `from`.
  function noteIn(tr, name, typed) {
    var t = tr && tr[name];
    return t && t.from === typed ? { text: t.text, from: typed } : { text: typed, from: "" };
  }

  // ---------- sending ----------
  function mailtoUrl(r, body) {
    var to = [CFG.reportEmail || ""].concat(r.extraTo || []).filter(Boolean).join(",");
    return "mailto:" + encodeURIComponent(to.replace(/\s+/g, "")).replace(/%2C/g, ",").replace(/%40/g, "@") +
      "?subject=" + encodeURIComponent(r.subject) +
      "&body=" + encodeURIComponent(body);
  }

  function pdfFile() {
    try {
      return new File([last.pdf.blob], last.pdf.filename, { type: "application/pdf" });
    } catch (e) { return null; }
  }

  function canSharePdf() {
    var f = pdfFile();
    return !!(f && navigator.canShare && navigator.canShare({ files: [f] }));
  }

  function sendAuto(r, pdf, meta, state) {
    // text/plain avoids a CORS preflight, which Apps Script can't answer.
    return fetch(CFG.emailServiceUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        to: CFG.reportEmail,
        extraTo: r.extraTo,
        subject: r.subject,
        body: r.summary + "\n\nThe full inspection report is attached as a PDF.",
        filename: pdf.filename,
        pdfBase64: pdf.base64,
        meta: meta || {},
        state: state,
      }),
    }).then(function (res) {
      return res.json().then(function (j) {
        if (!res.ok || !j.ok) throw new Error(j.error || "Send failed");
        return j;
      });
    });
  }

  function showDone(mode, result) {
    var r = last.report;
    newTabView = "doneView";
    $("formView").hidden = true;
    $("doneView").hidden = false;
    document.querySelector(".done").classList.toggle("warn", r.outOfService);

    var sharable = canSharePdf();
    var to = [CFG.reportEmail || ""].concat(r.extraTo).filter(Boolean).join(",");
    if (mode === "auto") {
      var extras = r.extraTo.join(", ");
      // An older email sender ignores extra addresses and doesn't report extraSent.
      var extrasMissed = r.extraTo.length && !(result && result.extraSent);
      $("doneIcon").textContent = "✓";
      $("doneTitle").textContent = "Report sent";
      $("doneMsg").textContent = "The PDF report for unit " + r.basics.unit + " has been emailed to the office" +
        (!r.extraTo.length ? "." : extrasMissed
          ? ". It could NOT be sent to " + extras + " because the email sender needs an update. Use Save PDF to phone to send it yourself."
          : " and to " + extras + ".");
      $("recipientBox").hidden = true;
      $("sharePdfBtn").hidden = true;
      $("mailtoBtn").hidden = true;
    } else {
      $("doneIcon").textContent = "✉";
      $("doneTitle").textContent = mode === "failed" ? "Couldn't send automatically" : "Send your report";
      $("doneMsg").textContent = (mode === "failed" ? "No connection or the email service didn't respond. " : "") +
        (sharable
          ? "Tap Email PDF report, pick your email app, and send it to:"
          : "Save the PDF, then email it as an attachment to:");
      $("recipientText").textContent = to.split(",").map(function (a) { return a.trim(); }).join("\n");
      $("recipientBox").hidden = !to;
      $("sharePdfBtn").hidden = !sharable;
      $("mailtoBtn").hidden = false;
    }
    $("downloadBtn").className = "btn " + (mode !== "auto" && !sharable ? "primary" : "ghost");
    window.scrollTo(0, 0);
  }

  // Anything unexpected while submitting is shown instead of failing silently.
  function reportProblem(err) {
    var btn = $("submitBtn");
    btn.disabled = false;
    btn.textContent = "Submit report";
    if (!$("formView").hidden) {
      showError("Something went wrong: " + (err && err.message || err) +
        ". Please take a screenshot of this and send it to the office (app " + (window.APP_VERSION || "?") + ").");
    }
  }

  function onSubmit(e) {
    e.preventDefault();
    try {
      submitReport();
    } catch (err) {
      reportProblem(err);
    }
  }

  function submitReport() {
    if (!validate()) return;
    saveDraft();
    var btn = $("submitBtn");
    btn.disabled = true;
    var notes = typedNotes();
    btn.textContent = canTranslate(notes) ? "Translating notes…" : "Creating report…";

    translateNotes(notes).then(function (tr) {
      btn.textContent = "Creating report…";
      // Let the button repaint before the PDF work blocks the page.
      setTimeout(function () {
        try {
          createAndSend(tr);
        } catch (err) {
          reportProblem(err);
        }
      }, 50);
    });
  }

  function createAndSend(tr) {
    var btn = $("submitBtn");
    var r = buildReport(tr);
    var pdf;
    try {
      pdf = window.buildPdfReport(r.pdfData);
    } catch (err) {
      btn.disabled = false;
      btn.textContent = "Submit report";
      showError("Couldn't create the PDF (" + err.message + "). Try removing some photos.");
      return;
    }
    last = { report: r, pdf: pdf };

    var rec = {
      // Editing a submitted report replaces it on this phone.
      id: (editing && editing.reportId) || Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      createdAt: new Date().toISOString(),
      originalAt: editing && editing.reportId ? editing.originalAt : undefined,
      state: captureState(),
      unit: r.basics.unit,
      company: r.basics.company,
      vehicleType: r.basics.vehicle,
      inspectionType: kindLabel(currentKind()),
      inspector: $("inspector").value.trim(),
      result: valueOf("result"),
      kind: r.pdfData.status.kind,
      subject: r.subject,
      summary: r.summary,
      extraTo: r.extraTo,
      filename: pdf.filename,
      blob: pdf.blob,
      status: "sending",
    };
    // Kept with the answers, for the log and the Excel report.
    if (Object.keys(tr).length) rec.state.translated = tr;
    keepStorage();
    // Once submitted, it's no longer a saved-for-later inspection.
    if (editing && editing.draftId) removeDraft(editing.draftId);

    if (CFG.emailServiceUrl && navigator.onLine !== false) {
      btn.textContent = "Sending…";
      putReport(rec);
      sendAuto(r, pdf, reportMeta(rec), rec.state).then(function (result) {
        rec.status = "sent";
        putReport(rec);
        showDone("auto", result);
        clearForm(true);
      }).catch(function () {
        rec.status = "failed";
        putReport(rec);
        showDone("failed");
      }).then(function () {
        btn.disabled = false;
        btn.textContent = "Submit report";
      });
    } else {
      rec.status = CFG.emailServiceUrl ? "failed" : "manual";
      putReport(rec);
      showDone(CFG.emailServiceUrl ? "failed" : "manual");
      btn.disabled = false;
      btn.textContent = "Submit report";
    }
  }

  function clearForm(keepView) {
    var inspector = $("inspector").value;
    form.reset();
    $("inspectionKind").value = "";
    $("inspector").value = inspector || load(INSPECTOR_KEY) || "";
    form.querySelectorAll(".missing, .invalid").forEach(function (el) {
      el.classList.remove("missing");
      el.classList.remove("invalid");
    });
    $("formError").hidden = true;
    closeSections();
    store(DRAFT_KEY, null);
    setEditing(null);
    photos = {};
    savePhotos();
    resetOperators();
    resetContacts();
    extraInputs().forEach(function (el, i) { el.hidden = i > 0; });
    updateAddEmailBtn();
    renderAllPhotos();
    refresh();
    if (!keepView) window.scrollTo(0, 0);
  }

  // ---------- wire up ----------
  build();
  restoreDraft();
  refresh();
  loadPhotos().then(function (p) {
    if (p && typeof p === "object") photos = p;
    renderAllPhotos();
  });

  form.addEventListener("change", function (e) {
    if (e.target.type === "file") return;
    if (e.target.name === "vehicleCategory") populateTypes();
    refresh();
    saveDraft();
  });
  form.addEventListener("input", function (e) {
    e.target.classList.remove("invalid");
    saveDraft();
  });
  form.addEventListener("submit", onSubmit);

  form.addEventListener("click", function (e) {
    var b = e.target.closest("[data-add-photo]");
    if (!b) return;
    photoTarget = b.dataset.addPhoto;
    $("photoInput").value = "";
    $("photoInput").click();
  });
  $("photoInput").addEventListener("change", function () {
    if (photoTarget && this.files.length) addPhotos(photoTarget, this.files);
  });

  showExtraRows();
  $("addEmailBtn").addEventListener("click", function () {
    var next = Array.prototype.filter.call(extraInputs(), function (el) { return el.hidden; })[0];
    if (next) { next.hidden = false; next.focus(); }
    updateAddEmailBtn();
  });

  form.addEventListener("click", function (e) {
    var b = e.target.closest("[data-add-contact]");
    if (!b) return;
    var row = addContact(form.querySelector('[data-contacts="' + b.dataset.addContact + '"]'));
    row.querySelector(".ct-name").focus();
    saveDraft();
  });

  form.addEventListener("click", function (e) {
    var t = e.target.closest(".sec-toggle");
    if (t) setSectionOpen(t.closest(".sec"), t.getAttribute("aria-expanded") !== "true");
  });

  form.addEventListener("click", function (e) {
    var b = e.target.closest("[data-na]");
    if (!b) return;
    var box = form.elements[b.dataset.na];
    box.value = "N/A";
    box.classList.remove("invalid");
    refresh();
    saveDraft();
  });

  $("addOperatorBtn").addEventListener("click", function () {
    var row = addOperator();
    row.querySelector("input").focus();
    saveDraft();
  });

  $("resetBtn").addEventListener("click", function () {
    if (confirm("Clear this checklist and all photos, and start over?")) clearForm();
  });

  $("newBtn").addEventListener("click", function () {
    newTabView = "formView";
    clearForm();
    $("doneView").hidden = true;
    $("formView").hidden = false;
    window.scrollTo(0, 0);
  });

  $("sharePdfBtn").addEventListener("click", function () {
    var f = pdfFile();
    if (!f) return;
    navigator.share({
      files: [f],
      title: last.report.subject,
      text: last.report.subject,
    }).catch(function () {});
  });

  $("downloadBtn").addEventListener("click", function () {
    var url = URL.createObjectURL(last.pdf.blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = last.pdf.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  });

  $("mailtoBtn").addEventListener("click", function () {
    location.href = mailtoUrl(last.report, fullText(last.report) +
      (last.report.photoCount ? "\n\n(" + last.report.photoCount + " photo(s) are in the PDF report.)" : ""));
  });

  $("copyBtn").addEventListener("click", function () {
    var t = CFG.reportEmail || "";
    var done = function () {
      $("copyBtn").textContent = "Copied";
      setTimeout(function () { $("copyBtn").textContent = "Copy"; }, 1500);
    };
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(done, function () {});
  });

  $("tabNew").addEventListener("click", function () { showTab("new"); });
  $("tabReports").addEventListener("click", function () { showTab("reports"); });
  $("reportSearch").addEventListener("input", function () { renderReports(); renderShared(); });
  $("unlockForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var pass = $("passcodeInput").value.trim();
    if (!pass) return;
    store(PASS_KEY, pass);
    $("passcodeInput").value = "";
    loadShared();
  });
  $("sharedRefresh").addEventListener("click", loadShared);
  ["filterFrom", "filterTo", "filterStatus"].forEach(function (id) {
    $(id).addEventListener("change", function () { renderReports(); renderShared(); });
  });
  $("reportKinds").addEventListener("change", function (e) {
    reportsKind = e.target.value;
    store(REPORTS_KIND_KEY, reportsKind);
    showBrand(reportsKind);
    renderReports();
    renderShared();
  });
  $("exportBtn").addEventListener("click", exportExcel);
  // Back to the snow / general choice. Answers stay, so picking it again loses nothing.
  $("kindChange").addEventListener("click", function () { setKind(""); });
  $("saveLaterBtn").addEventListener("click", saveForLater);
  $("editingCancel").addEventListener("click", function () {
    if (confirm("Clear this form and start a new inspection? Changes that weren't saved will be lost.")) clearForm();
  });
  setEditing(editing);
  loadDrafts();

  loadReports();

  $("appVersion").textContent = "App version " + (window.APP_VERSION || "");

  // Surface unexpected errors (e.g. in a promise) rather than failing silently.
  window.addEventListener("unhandledrejection", function (e) { reportProblem(e.reason); });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    });
  }
})();
