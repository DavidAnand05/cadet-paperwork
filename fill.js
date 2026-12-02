/* Fill a form: reads a fillable PDF (standard or Adobe LiveCycle) or a Word template in
   the browser, lists its blanks with Tongue and Quill guidance and writes the answers back. */
(function () {
  "use strict";
  const $ = s => document.querySelector(s);
  const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const XMLNS = "http://www.w3.org/XML/1998/namespace";
  const LIB = window.FORM_LIBRARY, DEFS = window.FORM_DEFS;
  const P = PDFLib;

  let formKey = "esss";
  let fileIdx = 0;      // which file of a multi-form package is open
  let loadToken = 0;    // ignore a slow load after the cadet has chosen another form
  let current = null;   // { kind: "acro"|"xfa"|"docx", name, bytes, items, def }
  let values = {};      // item id -> value
  let dirty = new Set(); // ids changed by the cadet or a preset; only these are written

  /* ---------- Dates and guidance ---------- */
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const now = () => new Date();
  const longDate = d => d.getDate() + " " + MONTHS[d.getMonth()] + " " + d.getFullYear();
  const shortDate = d => d.getDate() + " " + MONTHS[d.getMonth()].slice(0, 3) + " " + String(d.getFullYear()).slice(2);
  const isoDate = d => { const z = new Date(d); z.setMinutes(z.getMinutes() - z.getTimezoneOffset()); return z.toISOString().slice(0, 10); };

  function guidance(label) {
    const l = label.toLowerCase();
    if (/signature|signed/.test(l)) return { hint: "Leave this blank. Sign the completed form with your Common Access Card (CAC)." };
    if (/\bdate|dated\b/.test(l)) return { hint: "Write the date as day, month and year: " + longDate(now()) + ".", today: "long" };
    if (/grade|rank/.test(l)) return { hint: "Use the grade abbreviation, such as C1C, Capt, Maj or MSgt." };
    if (/symbol|organization|\borg\b|office|squadron|\bunit\b/.test(l)) return { hint: "Use capital letters for organizations and office symbols, such as CS-11/CC." };
    if (/subject/.test(l)) return { hint: "Use title case and keep it short." };
    if (/name/.test(l)) return { hint: "Match the format the form asks for, such as Last, First, MI. In a signature block, use all capital letters." };
    if (/narrative|remark|summary|discussion|comment|description|purpose|detail|justification|reason|statement|counsel/.test(l))
      return { hint: "Put the bottom line first. Use active voice, short sentences and specific facts: who, what, when and where.", long: true };
    if (/phone|dsn/.test(l)) return { hint: "Include the area code or Defense Switched Network (DSN) prefix." };
    return { hint: "" };
  }

  /* ---------- Choose the form ---------- */
  function renderFormChoices() {
    const box = $("#formChoices"); box.innerHTML = "";
    Object.entries(LIB).forEach(([k, F]) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "choice"; b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", String(k === formKey));
      b.innerHTML = '<span class="dot" aria-hidden="true"></span><strong></strong>';
      b.querySelector("strong").textContent = F.name;
      if (F.disabled) {
        // Shown but not selectable, with a note on when it will return.
        b.disabled = true;   // cannot be clicked, tabbed to or chosen with the keyboard
        b.setAttribute("aria-disabled", "true");
        const d = document.createElement("span"); d.className = "desc"; d.textContent = F.note || "Not available yet.";
        b.appendChild(d);
        box.appendChild(b);
        return;
      }
      b.addEventListener("click", () => selectForm(k));
      box.appendChild(b);
    });
    const F = LIB[formKey];
    $("#formSource").textContent = F.source;
    const lf = $("#libraryFiles"); lf.innerHTML = "";
    // A package of several forms gets one button per form; a single form loads as soon as it is chosen.
    if (F.files && F.files.length > 1) F.files.forEach((f, i) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "btn ghost pkg-btn"; b.textContent = f.label;
      b.setAttribute("aria-pressed", String(i === fileIdx));
      b.addEventListener("click", () => { fileIdx = i; renderFormChoices(); loadLibrary(f); });
      lf.appendChild(b);
    });
    (F.links || []).forEach(l => {
      const a = document.createElement("a");
      a.className = "btn ghost"; a.href = l.url; a.target = "_blank"; a.rel = "noopener"; a.textContent = l.label;
      lf.appendChild(a);
    });
    $("#uploadHeading").textContent = F.files ? "Upload your own copy instead" : "Upload your form or template";
    $("#uploadBox").open = !F.files;
    renderOconus(!!F.oconus);
    $("#formGuide").textContent = (current && current.def && current.def.output ? current.def.output + " " : "") +
      (F.guide || "Fill each blank. Blanks left empty stay as they are in the form.");
  }

  function selectForm(k) {
    if (k === formKey && current) return;
    formKey = k; fileIdx = 0;
    renderFormChoices();
    const F = LIB[k];
    if (F.files) loadLibrary(F.files[0]);
    else {
      loadToken++; current = null;
      $("#fillFieldsWrap").hidden = true; status("");
      window.FormPreview.message("Upload a fillable PDF to see it here. Word templates fill without a preview.");
    }
  }
  // Open the first form the first time someone visits Fill a form.
  document.querySelector('.doc-tab[data-doc="fill"]').addEventListener("click", () => {
    if (!current && LIB[formKey].files) loadLibrary(LIB[formKey].files[fileIdx]);
  });

  /* ---------- OCONUS steps ---------- */
  const OSTORE = "cadet-oconus-steps-v1";
  function renderOconus(show) {
    const box = $("#oconusGuide"); box.hidden = !show;
    if (!show) return;
    let done = {};
    try { done = JSON.parse(localStorage.getItem(OSTORE)) || {}; } catch (e) { /* storage unavailable */ }
    box.innerHTML = "<h4>Steps</h4>";
    const ol = document.createElement("ol"); ol.className = "steps";
    window.OCONUS_STEPS.forEach((s, i) => {
      const li = document.createElement("li");
      const lab = document.createElement("label"); lab.className = "check";
      const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = !!done[i];
      cb.addEventListener("change", () => { done[i] = cb.checked; try { localStorage.setItem(OSTORE, JSON.stringify(done)); } catch (e) { /* ignore */ } });
      const span = document.createElement("span"); span.textContent = s.text;
      lab.append(cb, span); li.appendChild(lab);
      if (s.link) { const a = document.createElement("a"); a.href = s.link; a.target = "_blank"; a.rel = "noopener"; a.textContent = s.linkText; li.appendChild(a); }
      ol.appendChild(li);
    });
    box.appendChild(ol);
    const d = document.createElement("details"); d.className = "howto";
    d.innerHTML = "<summary>Routing, itinerary and driving rules</summary>";
    const ul = document.createElement("ul");
    window.OCONUS_NOTES.forEach(n => { const li = document.createElement("li"); li.textContent = n; ul.appendChild(li); });
    d.appendChild(ul); box.appendChild(d);
  }

  /* ---------- Load ---------- */
  const status = msg => { $("#fillStatus").textContent = msg; };
  $("#fillFile").addEventListener("change", e => { if (e.target.files[0]) load(e.target.files[0]); e.target.value = ""; });
  const dz = $("#dropzone");
  ["dragenter", "dragover"].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add("over"); }));
  ["dragleave", "drop"].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove("over"); }));
  dz.addEventListener("drop", e => { const f = e.dataTransfer.files[0]; if (f) load(f); });

  async function loadLibrary(f) {
    const my = ++loadToken;
    status("Loading " + f.label.replace(/^\d+\.\s*/, "").replace(/^Load the /, "the ") + "...");
    try {
      const bytes = await window.Safe.fetchVerified(f.url);
      if (my !== loadToken) return;
      await load({ name: f.name, arrayBuffer: async () => bytes }, { def: f.def, preset: f.preset, token: my, builtin: true });
    } catch (err) { window.track && window.track(/integrity/.test(err.message) ? "form-refused-integrity" : "form-load-failed"); status("The site could not load the form: " + err.message + " Reload the page and try again."); }
  }

  async function load(file, opts = {}) {
    const my = opts.token || ++loadToken;
    $("#fillFieldsWrap").hidden = true;
    values = {}; dirty = new Set();
    status("Reading " + file.name + "...");
    try {
      const bytes = await file.arrayBuffer();
      const ext = file.name.toLowerCase().split(".").pop();
      let raw, kind, boxes = null;
      if (ext === "pdf") ({ raw, kind, boxes } = await pdfFields(bytes));
      else if (ext === "docx") { raw = await docxFields(bytes); kind = "docx"; }
      else { status("Upload a .pdf or .docx file. Save other formats as one of these first."); return; }
      if (!raw.length) {
        status(ext === "pdf"
          ? "This PDF has no fillable fields. If it is a scanned page, ask your squadron for the fillable version."
          : "This Word file has no marked blanks. Highlight each blank in yellow or type it in [square brackets], then upload it again.");
        return;
      }
      if (my !== loadToken) return;
      const def = opts.def ? DEFS[opts.def] : detectDef(raw);
      current = { kind, name: file.name, bytes, def, builtin: !!opts.builtin, items: buildItems(raw, def) };
      current.label = opts.builtin ? "form-" + (opts.def || "other") : "upload-" + kind;
      window.track && window.track(current.label);
      if (kind === "acro" && boxes) window.FormPreview.show(bytes, boxes).then(() => { if (current && current.bytes === bytes) syncPreview(); });
      else if (kind === "xfa") window.FormPreview.showXfa(bytes, boxes).then(() => { if (current && current.bytes === bytes) syncPreview(); });
      else window.FormPreview.message("Word templates fill without a preview. Your download keeps the template's layout.");
      prefill(raw, def, opts.preset);
      const n = current.items.filter(i => !i.group).length;
      status((def ? def.title : file.name) + ": " + n + (n === 1 ? " blank" : " blanks") + " to fill.");
      renderFields();
    } catch (err) {
      status("The site could not read " + file.name + ": " + err.message + " If the file is password protected, remove the password and try again.");
    }
  }

  function detectDef(raw) {
    const keys = new Set(raw.map(r => r.key));
    return Object.values(DEFS).find(d => d.fields.filter(f => f.keys).every(f => f.keys.every(k => keys.has(k)))) || null;
  }
  function buildItems(raw, def) {
    if (!def) return raw.map(r => Object.assign({ id: r.key, keys: [r.key] }, r));
    const used = new Set(def.fields.flatMap(f => f.keys || []));
    const rest = raw.filter(r => !used.has(r.key) && !(def.skip || []).some(rx => rx.test(r.key)));
    const items = def.fields.map(f => Object.assign({}, f));
    if (rest.length) items.push({ group: "Other fields" }, ...rest.map(r => Object.assign({ id: r.key, keys: [r.key] }, r)));
    return items;
  }
  function prefill(raw, def, preset) {
    const byKey = Object.fromEntries(raw.map(r => [r.key, r.value]));
    current.items.forEach(it => {
      if (it.group) return;
      if (it.type === "pick") { const o = it.options.find(o => byKey[o.key] === true); if (o) values[it.id] = o.label; return; }
      const v = byKey[it.keys[0]];
      if (v !== undefined && v !== "" && v !== false) values[it.id] = v;
    });
    if (def && preset && def.presets && def.presets[preset]) {
      Object.assign(values, def.presets[preset]);
      Object.keys(def.presets[preset]).forEach(k => dirty.add(k));
    }
  }

  /* ---------- Render the blanks ---------- */
  // Keys each item writes to; a pick writes to one box per option.
  const itemKeys = f => f.type === "pick" ? f.options.map(o => o.key) : (f.keys || []);
  function previewValue(f) {
    const v = values[f.id];
    if (f.type === "pick") { f.options.forEach(o => window.FormPreview.setValue(o.key, o.label === v ? "X" : "")); return; }
    const text = f.type === "check" ? (v ? "X" : "") : (v == null ? "" : String(v));
    itemKeys(f).forEach(k => window.FormPreview.setValue(k, text));
  }
  function syncPreview() { if (current) current.items.forEach(f => { if (!f.group) previewValue(f); }); }

  function renderFields() {
    const box = $("#fillFields"); box.innerHTML = "";
    let rowBox = null, rowNum = null;
    // The keys in each section, so focusing a blank can shade its whole section on the form.
    const sectionKeys = []; let sec = [];
    current.items.forEach(f => { if (f.group) { sec = []; } else { itemKeys(f).forEach(k => sec.push(k)); } f._sec = sec; });
    current.items.forEach((f, i) => {
      if (f.group) {
        const h = document.createElement("h4"); h.className = "field-group"; h.textContent = f.group;
        box.appendChild(h); rowBox = null; return;
      }
      const g = guidance(f.label);
      const wrap = document.createElement("div"); wrap.className = "fill-field";
      const id = "ff" + i;
      const lab = document.createElement("label"); lab.htmlFor = id; lab.textContent = f.label;
      wrap.appendChild(lab);
      const v = values[f.id];
      let input;
      if (f.type === "check") {
        input = document.createElement("input"); input.type = "checkbox"; input.checked = !!v;
        const row = document.createElement("div"); row.className = "check";
        row.appendChild(input); row.appendChild(document.createTextNode(" Checked"));
        wrap.appendChild(row);
        input.addEventListener("change", () => { values[f.id] = input.checked; dirty.add(f.id); });
      } else if (f.type === "choice" || f.type === "pick") {
        input = document.createElement("select");
        const opts = f.type === "pick" ? f.options.map(o => o.label) : f.options.slice(); if (v && !opts.includes(v)) opts.push(v);
        ["", ...opts].forEach(o => { const op = document.createElement("option"); op.value = o; op.textContent = o || "Select"; input.appendChild(op); });
        input.value = v || "";
        wrap.appendChild(input);
        input.addEventListener("change", () => { values[f.id] = input.value; dirty.add(f.id); });
      } else if (f.type === "isodate") {
        input = document.createElement("input"); input.type = "date"; input.value = v || "";
        wrap.appendChild(input);
        input.addEventListener("input", () => { values[f.id] = input.value; dirty.add(f.id); });
      } else {
        const long = f.type === "long" || f.multiline || (!f.type && g.long);
        input = document.createElement(long ? "textarea" : "input");
        if (!long) input.type = "text"; else input.className = "grow";
        if (long && f.rows) input.rows = f.rows;
        input.value = v || "";
        if (f.maxLength) input.maxLength = f.maxLength;
        wrap.appendChild(input);
        input.addEventListener("input", () => { values[f.id] = input.value; dirty.add(f.id); });
        const today = f.type === "date" ? "short" : (!f.type && g.today);
        if (today) {
          const t = document.createElement("button"); t.type = "button"; t.className = "icon-btn"; t.textContent = "Insert today's date";
          t.addEventListener("click", () => { input.value = today === "short" ? shortDate(now()) : longDate(now()); values[f.id] = input.value; dirty.add(f.id); previewValue(f); });
          wrap.appendChild(t);
        }
      }
      input.id = id;
      input.addEventListener("focus", () => window.FormPreview.focus(itemKeys(f), f._sec));
      input.addEventListener(input.tagName === "SELECT" || input.type === "checkbox" ? "change" : "input", () => previewValue(f));
      const baseHint = f.hint !== undefined ? f.hint : (f.type === "date" ? "Such as " + shortDate(now()) + "." : g.hint);
      const hintText = [baseHint, f.count > 1 ? "This blank appears " + f.count + " times. One entry fills all of them." : ""].filter(Boolean).join(" ");
      if (hintText) { const p = document.createElement("p"); p.className = "hint"; p.textContent = hintText; wrap.appendChild(p); }
      if (f.row) {
        if (!rowBox || rowNum !== f.row) { rowBox = document.createElement("div"); rowBox.className = "route-row"; box.appendChild(rowBox); rowNum = f.row; }
        rowBox.appendChild(wrap);
      } else { rowBox = null; box.appendChild(wrap); }
    });
    renderFormChoices();
    $("#fillFieldsWrap").hidden = false;
    $("#fillDownloadStatus").textContent = "";
    syncPreview();
    window.autoGrow($("#fillFields"));
  }

  /* ---------- PDF: standard fields and Adobe LiveCycle (XFA) data ---------- */
  function pdfLabel(field, tuCount) {
    try {
      const tu = field.acroField.dict.lookup(P.PDFName.of("TU"));
      if (tu && tu.decodeText) { const t = tu.decodeText().trim(); if (t && tuCount[t] === 1) return t; }
    } catch (e) { /* no tooltip */ }
    return field.getName().split(".").pop().replace(/\[\d+\]/g, "").replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").trim() || field.getName();
  }
  function tooltip(field) {
    try { const tu = field.acroField.dict.lookup(P.PDFName.of("TU")); return tu && tu.decodeText ? tu.decodeText().trim() : ""; } catch (e) { return ""; }
  }
  function xfaDatasets(pdf) { return xfaPacket(pdf, "datasets"); }
  function xfaPacket(pdf, packet) {
    const acro = pdf.catalog.lookup(P.PDFName.of("AcroForm"));
    if (!(acro instanceof P.PDFDict)) return null;
    const xfa = acro.lookup(P.PDFName.of("XFA"));
    if (!(xfa instanceof P.PDFArray)) return null;
    for (let i = 0; i < xfa.size(); i += 2) {
      const name = xfa.lookup(i);
      if (name && name.decodeText && name.decodeText() === packet) {
        const ref = xfa.get(i + 1);
        const stream = pdf.context.lookup(ref);
        const text = new TextDecoder().decode(P.decodePDFRawStream(stream).decode());
        return { ref, text };
      }
    }
    return null;
  }
  function xfaLeaves(xml) {
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    const data = Array.from(doc.getElementsByTagNameNS("*", "data"))[0];
    const out = [];
    if (!data) return { doc, out };
    (function walk(el, path) {
      const counts = {};
      Array.from(el.children).forEach(c => {
        const n = c.localName; const idx = counts[n] = (counts[n] === undefined ? 0 : counts[n] + 1);
        const p = path + (path ? "/" : "") + n + "[" + idx + "]";
        if (c.children.length) walk(c, p);
        else out.push({ key: p, el: c });
      });
    })(data, "");
    // Keys are reported relative to the top data group, e.g. "AF1768_unlocked/TOONE[0]".
    out.forEach(o => { o.key = o.key.replace(/^([^\[]+)\[0\]\//, "$1/"); });
    return { doc, out };
  }
  /* Where each blank sits on a LiveCycle form, from its design (template). Positions are summed through
     the subforms around each field and converted to points from the top left of the page. */
  function xfaBoxes(pdf) {
    const t = xfaPacket(pdf, "template");
    if (!t) return null;
    const doc = new DOMParser().parseFromString(t.text, "application/xml");
    const unit = v => { const m = /^(-?[\d.]+)(mm|in|pt|cm)?$/.exec((v || "0").trim()); if (!m) return 0; const n = parseFloat(m[1]);
      return m[2] === "mm" ? n * 72 / 25.4 : m[2] === "cm" ? n * 720 / 25.4 : m[2] === "in" ? n * 72 : n; };
    const boxes = new Map();
    let page = -1;
    (function walk(el, ox, oy, depth) {
      Array.from(el.children).forEach(c => {
        const tag = c.localName;
        if (tag === "pageSet" || tag === "proto") return;
        const x = ox + unit(c.getAttribute("x")), y = oy + unit(c.getAttribute("y"));
        if (tag === "subform") {
          if (depth === 1) page++;   // each subform directly under the root is a page
          walk(c, x, y, depth + 1);
        } else if (tag === "field" && c.getAttribute("name")) {
          const n = c.getAttribute("name");
          if (!boxes.has(n)) boxes.set(n, []);
          boxes.get(n).push({ page: Math.max(page, 0), x, y, w: unit(c.getAttribute("w")), h: unit(c.getAttribute("h")) });
        } else if (tag === "subformSet" || tag === "area" || tag === "exclGroup") walk(c, x, y, depth + 1);
      });
    })(doc.documentElement.querySelector("subform") ? doc.documentElement : doc.documentElement, 0, 0, 0);
    return boxes.size ? boxes : null;
  }

  // pdf-lib logs a notice each time it drops LiveCycle data, which this site handles on purpose.
  function quietForm(pdf) {
    const warn = console.warn;
    console.warn = (...a) => { if (!/XFA/.test(String(a[0]))) warn.apply(console, a); };
    try { return pdf.getForm(); } finally { console.warn = warn; }
  }
  async function pdfFields(bytes) {
    const pdf = await P.PDFDocument.load(bytes, { ignoreEncryption: true });
    // Read LiveCycle data and design positions before getForm(), which strips them.
    const ds = xfaDatasets(pdf);
    let xboxes = null;
    try { xboxes = ds ? xfaBoxes(pdf) : null; } catch (e) { /* no positions */ }
    let fields = [];
    try { fields = quietForm(pdf).getFields(); } catch (e) { fields = []; }
    if (fields.length) {
      const tuCount = {};
      fields.forEach(f => { const t = tooltip(f); if (t) tuCount[t] = (tuCount[t] || 0) + 1; });
      const raw = [];
      fields.forEach(f => {
        const key = f.getName();
        if (f.isReadOnly && f.isReadOnly()) return;
        const label = pdfLabel(f, tuCount);
        if (f instanceof P.PDFTextField) raw.push({ key, label, type: f.isMultiline() ? "long" : undefined, value: f.getText() || "", maxLength: f.getMaxLength() });
        else if (f instanceof P.PDFCheckBox) raw.push({ key, label, type: "check", value: f.isChecked() });
        else if (f instanceof P.PDFDropdown || f instanceof P.PDFOptionList) raw.push({ key, label, type: "choice", options: f.getOptions(), value: (f.getSelected() || [])[0] || "" });
        else if (f instanceof P.PDFRadioGroup) raw.push({ key, label, type: "choice", options: f.getOptions(), value: f.getSelected() || "" });
        // Signature fields and buttons stay untouched so the form can still be signed.
      });
      // Where each blank sits on the page, for the preview.
      const boxes = new Map();
      try {
        const refPage = new Map();
        pdf.getPages().forEach((pg, i) => { const a = pg.node.Annots(); if (a) for (let j = 0; j < a.size(); j++) refPage.set(String(a.get(j)), i); });
        fields.forEach(f => f.acroField.getWidgets().forEach(w => {
          const ref = pdf.context.getObjectRef(w.dict);
          const page = ref ? refPage.get(String(ref)) : undefined;
          if (page === undefined) return;
          const r = w.getRectangle();
          if (!boxes.has(f.getName())) boxes.set(f.getName(), []);
          boxes.get(f.getName()).push({ page, rect: [r.x, r.y, r.x + r.width, r.y + r.height] });
        }));
      } catch (e) { /* no preview boxes */ }
      return { raw, kind: "acro", boxes };
    }
    if (!ds) return { raw: [], kind: "acro" };
    const { out } = xfaLeaves(ds.text);
    return { raw: out.map(o => ({ key: o.key, label: o.key.split("/").pop().replace(/\[\d+\]$/, "").replace(/_/g, " "), value: o.el.textContent })), kind: "xfa", boxes: xboxes };
  }
  const winAnsiSafe = t => String(t).replace(/[‐-‒]/g, "-").replace(/[^\x00-\xFF–—‘’“”•…€]/g, "");
  async function fillPdf() {
    const pdf = await P.PDFDocument.load(current.bytes, { ignoreEncryption: true });
    // Uploaded files may carry scripts or hidden attachments; built-in forms were verified on load.
    if (!current.builtin) window.Safe.cleanPdf(pdf);
    if (current.kind === "xfa") {
      const ds = xfaDatasets(pdf);
      const { doc, out } = xfaLeaves(ds.text);
      const byKey = Object.fromEntries(out.map(o => [o.key, o.el]));
      current.items.forEach(it => {
        if (it.group || !dirty.has(it.id)) return;
        it.keys.forEach(k => { if (byKey[k]) byKey[k].textContent = String(values[it.id]); });
      });
      let xml = new XMLSerializer().serializeToString(doc);
      pdf.context.assign(ds.ref, pdf.context.flateStream(new TextEncoder().encode(xml)));
      // Editing the data invalidates Reader usage rights, so remove them rather than leave a broken signature.
      pdf.catalog.delete(P.PDFName.of("Perms"));
      return new Blob([await pdf.save({ useObjectStreams: false })], { type: "application/pdf" });
    }
    const form = quietForm(pdf);
    try { if (form.hasXFA()) form.deleteXFA(); } catch (e) { /* not XFA */ }
    const helv = await pdf.embedFont(P.StandardFonts.Helvetica);
    let acroDA = "";
    try { const d = pdf.catalog.getAcroForm().dict.lookup(P.PDFName.of("DA")); acroDA = d && d.decodeText ? d.decodeText() : ""; } catch (e) { /* none */ }
    current.items.forEach(it => {
      if (it.group || !dirty.has(it.id)) return;
      const v = values[it.id];
      if (it.type === "pick") {
        it.options.forEach(o => {
          try { const f = form.getCheckBox(o.key); o.label === v ? f.check() : f.uncheck(); }
          catch (e) { console.warn("Could not fill " + o.key, e); }
        });
        return;
      }
      it.keys.forEach(k => {
        try {
          const f = form.getField(k);
          if (f instanceof P.PDFTextField) {
            const text = winAnsiSafe(v);
            f.setText(text);
            setSize(f, fitSize(f, text, helv, acroDA));
          }
          else if (f instanceof P.PDFCheckBox) { v ? f.check() : f.uncheck(); }
          else if ((f instanceof P.PDFDropdown || f instanceof P.PDFOptionList || f instanceof P.PDFRadioGroup) && v) f.select(v);
        } catch (e) { console.warn("Could not fill " + k, e); }
      });
    });
    return new Blob([await pdf.save()], { type: "application/pdf" });
  }

  /* Text size. Many forms set "auto", which lets the PDF library pick the largest size that fits,
     so a short answer in a big box comes out huge. Some forms store their size with escaped
     characters (\057MyriadPro\055Regular 8\05600 Tf) that the library cannot read, which also
     falls back to auto. Use the form's own size when it has one, otherwise the standard 10 point,
     and shrink (to 6 point at the smallest) only when the answer would not fit its box. */
  const unescape = t => String(t || "").replace(/\\([0-7]{3})/g, (m, o) => String.fromCharCode(parseInt(o, 8)));
  function appearance(field, acroDA) {
    let da = "";
    try { da = field.acroField.getDefaultAppearance() || ""; } catch (e) { /* none */ }
    if (!da) { try { const w = field.acroField.getWidgets()[0]; da = (w && w.getDefaultAppearance && w.getDefaultAppearance()) || ""; } catch (e) { /* none */ } }
    return unescape(da || acroDA || "");
  }
  function setSize(field, size) {
    if (!size) return;
    const da = "/Helv " + size + " Tf 0 g";
    field.acroField.setDefaultAppearance(da);
    field.acroField.getWidgets().forEach(w => { try { w.setDefaultAppearance(da); } catch (e) { /* keep */ } });
  }
  function fitSize(field, text, font, acroDA) {
    const m = /([\d.]+)\s+Tf/.exec(appearance(field, acroDA));
    const own = m ? parseFloat(m[1]) : 0;
    const start = own > 0 ? Math.min(own, 12) : 10;
    const w = field.acroField.getWidgets()[0];
    if (!w) return start;
    const r = w.getRectangle();
    const width = Math.max(10, r.width - 4), height = Math.max(6, r.height - 2);
    const multi = field.isMultiline();
    const lines = s => {
      let n = 0;
      String(text).split(/\r\n|\r|\n/).forEach(par => {
        let line = 0; n++;
        par.split(/(\s+)/).forEach(word => {
          const ww = font.widthOfTextAtSize(word, s);
          if (line + ww > width && line > 0 && word.trim()) { n++; line = font.widthOfTextAtSize(word, s); }
          else line += ww;
        });
      });
      return n;
    };
    for (let s = start; s > 6; s -= 0.5) {
      if (multi ? lines(s) * s * 1.17 <= height : (font.widthOfTextAtSize(String(text), s) <= width && s * 1.1 <= height)) return s;
    }
    return 6;
  }

  /* ---------- Word ---------- */
  const PARTS = /^word\/(document|header\d*|footer\d*)\.xml$/;
  function paraRuns(p) {
    return Array.from(p.getElementsByTagNameNS(W, "r")).filter(r => {
      let n = r.parentNode; while (n && !(n.namespaceURI === W && n.localName === "p")) n = n.parentNode; return n === p;
    });
  }
  function segments(p) {
    const segs = []; let pos = 0;
    paraRuns(p).forEach(r => {
      Array.from(r.childNodes).forEach(c => {
        if (c.namespaceURI === W && c.localName === "t") { const len = c.textContent.length; segs.push({ node: c, run: r, start: pos, end: pos + len }); pos += len; }
      });
    });
    return segs;
  }
  const isHighlighted = r => {
    const h = r.getElementsByTagNameNS(W, "highlight")[0];
    return h && h.getAttributeNS(W, "val") !== "none";
  };
  const PH = /\[([^\[\]]{1,80})\]|\{\{([^{}]{1,80})\}\}/g;
  function findInParagraph(p) {
    const segs = segments(p); if (!segs.length) return [];
    const text = segs.map(s => s.node.textContent).join("");
    const found = [];
    let group = null;
    segs.forEach(s => {
      if (isHighlighted(s.run) && s.end > s.start) {
        if (group && group.end === s.start) { group.end = s.end; group.runs.push(s.run); }
        else { group = { start: s.start, end: s.end, runs: [s.run] }; found.push(group); }
      } else if (s.end > s.start) group = null;
    });
    found.forEach(g => { g.label = text.slice(g.start, g.end).trim().replace(/^\[|\]$/g, "").replace(/^\{\{|\}\}$/g, "").trim(); g.highlight = true; });
    let m; PH.lastIndex = 0;
    while ((m = PH.exec(text))) {
      const s = m.index, e = s + m[0].length;
      if (found.some(g => g.highlight && s < g.end && e > g.start)) continue;
      found.push({ start: s, end: e, label: (m[1] || m[2]).trim(), runs: [], highlight: false });
    }
    return found.filter(f => f.label);
  }
  async function docxParts(bytes) {
    const zip = await JSZip.loadAsync(bytes);
    const parts = [];
    for (const name of Object.keys(zip.files)) {
      if (!PARTS.test(name)) continue;
      const xml = await zip.file(name).async("string");
      parts.push({ name, doc: new DOMParser().parseFromString(xml, "application/xml") });
    }
    parts.sort((a, b) => (a.name === "word/document.xml" ? -1 : b.name === "word/document.xml" ? 1 : a.name.localeCompare(b.name)));
    return { zip, parts };
  }
  const docxKey = label => label.toLowerCase().replace(/\s+/g, " ");
  async function docxFields(bytes) {
    const { parts } = await docxParts(bytes);
    const byKey = new Map();
    parts.forEach(part => {
      Array.from(part.doc.getElementsByTagNameNS(W, "p")).forEach(p => {
        findInParagraph(p).forEach(f => {
          const key = docxKey(f.label);
          if (byKey.has(key)) byKey.get(key).count++;
          else byKey.set(key, { key, label: f.label, value: "", count: 1 });
        });
      });
    });
    return Array.from(byKey.values());
  }
  function setText(node, value) { node.textContent = value; node.setAttributeNS(XMLNS, "xml:space", "preserve"); }
  function replaceRange(p, start, end, value) {
    let inserted = false;
    segments(p).forEach(s => {
      const a = Math.max(start, s.start), b = Math.min(end, s.end);
      if (a >= b) return;
      const t = s.node.textContent;
      setText(s.node, t.slice(0, a - s.start) + (inserted ? "" : value) + t.slice(b - s.start));
      inserted = true;
    });
  }
  function splitLineBreaks(doc, p) {
    Array.from(p.getElementsByTagNameNS(W, "t")).forEach(t => {
      if (!/\n/.test(t.textContent)) return;
      const lines = t.textContent.split(/\r?\n/);
      setText(t, lines[0]);
      let ref = t;
      lines.slice(1).forEach(line => {
        const br = doc.createElementNS(W, "w:br");
        const nt = doc.createElementNS(W, "w:t"); setText(nt, line);
        ref.parentNode.insertBefore(br, ref.nextSibling); br.parentNode.insertBefore(nt, br.nextSibling);
        ref = nt;
      });
    });
  }
  async function fillDocx() {
    const { zip, parts } = await docxParts(current.bytes);
    parts.forEach(part => {
      Array.from(part.doc.getElementsByTagNameNS(W, "p")).forEach(p => {
        const blanks = findInParagraph(p).sort((a, b) => b.start - a.start);
        let changed = false;
        blanks.forEach(f => {
          const v = dirty.has(docxKey(f.label)) ? values[docxKey(f.label)] : undefined;
          if (v === undefined || String(v).trim() === "") return;
          replaceRange(p, f.start, f.end, String(v));
          f.runs.forEach(r => Array.from(r.getElementsByTagNameNS(W, "highlight")).forEach(h => h.parentNode.removeChild(h)));
          changed = true;
        });
        if (changed) splitLineBreaks(part.doc, p);
      });
      let xml = new XMLSerializer().serializeToString(part.doc);
      if (!xml.startsWith("<?xml")) xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' + xml;
      zip.file(part.name, xml, { createFolders: false });
    });
    if (!current.builtin) await window.Safe.cleanDocx(zip);
    return zip.generateAsync({ type: "blob", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  }

  /* ---------- Download ---------- */
  $("#fillDownload").addEventListener("click", async () => {
    const out = $("#fillDownloadStatus");
    if (!current) return;
    out.textContent = "Filling the form...";
    try {
      const blob = current.kind === "docx" ? await fillDocx() : await fillPdf();
      const ext = current.kind === "docx" ? "docx" : "pdf";
      const name = current.name.replace(/\.(pdf|docx)$/i, "") + "_completed." + ext;
      const result = await window.saveFile(blob, name);
      if (result === "declined") { out.textContent = "Download canceled."; return; }
      window.track && window.track("download-" + current.label);
      out.textContent = "Downloaded " + name + ". " + (current.def && current.def.output && /Acrobat/.test(current.def.output) ? "Open it in Adobe Acrobat or Reader, " : "Open it, ") + "proofread it and sign it.";
    } catch (err) {
      window.track && window.track("download-failed-" + current.label);
      out.textContent = "The download failed: " + err.message + " Reload the page and try again.";
    }
  });

  // Shared with the paperwork checker.
  window.FillKit = { pdfFields, detectDef, buildItems };

  renderFormChoices();
})();
