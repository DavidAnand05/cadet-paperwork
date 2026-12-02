/* Download safety. Every file the site hands back is only the original form or template plus
   what the person typed:
   - Built-in forms and the memo template must match the SHA-256 fingerprints in asset-hashes.js,
     so a damaged or swapped file is refused instead of filled.
   - Uploaded PDFs and Word files are cleaned before download: scripts, auto-run actions, hidden
     attachments, macros and links to outside templates are removed.
   - Uploaded patch images must really be PNG or JPEG.
   - Download names are limited to plain characters and the right extension. */
(function () {
  "use strict";

  async function sha256(bytes) {
    const d = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(d), b => b.toString(16).padStart(2, "0")).join("");
  }

  // Checks bytes for a bundled file against its fingerprint. Throws if they differ or it is not listed.
  async function verifyAsset(path, bytes) {
    const key = String(path).replace(/^\.?\//, "").split(/[?#]/)[0];
    const want = (window.ASSET_HASHES || {})[key];
    if (!want) throw new Error("The site has no fingerprint for " + key + ", so it will not use it.");
    if (await sha256(bytes) !== want) throw new Error(key + " failed its integrity check, so the site will not use it.");
    return bytes;
  }

  // Fetches a bundled file and checks it.
  async function fetchVerified(path) {
    const r = await fetch(path);
    if (!r.ok) throw new Error("The site could not load " + path + " (the server answered " + r.status + ").");
    return verifyAsset(path, await r.arrayBuffer());
  }

  /* ---------- PDF cleaning (uploaded files only; built-in forms are verified instead) ---------- */
  // Actions that run code, open other files or programs, or send the form's data somewhere.
  const BAD_ACTIONS = ["JavaScript", "Launch", "ImportData", "GoToE", "SubmitForm", "RichMediaExecute", "Rendition", "Movie", "Sound"];
  const BAD_ANNOTS = ["FileAttachment", "RichMedia", "Screen", "Movie", "Sound"];
  const DROP_KEYS = ["JavaScript", "EmbeddedFiles", "EF", "RichMediaContent"];

  function cleanPdf(pdf) {
    const P = window.PDFLib, N = n => P.PDFName.of(n);
    const badS = new Set(BAD_ACTIONS.map(N)), badSub = new Set(BAD_ANNOTS.map(N));
    const ctx = pdf.context;
    const dictOf = o => o instanceof P.PDFDict ? o : o instanceof P.PDFStream ? o.dict : null;
    const isBad = o => {
      const d = dictOf(o); if (!d) return false;
      if (badS.has(d.get(N("S")))) return true;
      if (badSub.has(d.get(N("Subtype")))) return true;
      const t = d.get(N("Type"));
      return t === N("EmbeddedFile") || t === N("Filespec") && d.has(N("EF"));
    };
    // 1. Delete every stand-alone object that is a bad action, attachment or media annotation.
    const gone = new Set();
    for (const [ref, obj] of ctx.enumerateIndirectObjects()) if (isBad(obj)) gone.add(ref.toString());
    let removed = gone.size;
    gone.forEach(s => { const [n, g] = s.split(" "); ctx.delete(P.PDFRef.of(+n, +g)); });
    // 2. Strip links to them and inline copies from everything left.
    const dropRef = v => v instanceof P.PDFRef && gone.has(v.toString());
    const seen = new Set();
    function scrub(o) {
      if (!o || seen.has(o)) return; seen.add(o);
      if (o instanceof P.PDFArray) {
        for (let i = o.size() - 1; i >= 0; i--) {
          const v = o.get(i);
          if (dropRef(v) || isBad(v)) { o.remove(i); removed++; } else scrub(v);
        }
        return;
      }
      const d = dictOf(o); if (!d) return;
      for (const [k, v] of d.entries()) {
        const name = k.decodeText();
        if (DROP_KEYS.includes(name) || dropRef(v) || isBad(v)) { d.delete(k); removed++; continue; }
        scrub(v);
      }
    }
    for (const [, obj] of ctx.enumerateIndirectObjects()) scrub(obj);
    return removed;
  }

  /* ---------- Word cleaning (uploaded files only) ---------- */
  const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml";
  const RISKY_PART = /^(word\/(vbaProject\.bin|vbaData\.xml|activeX\/|embeddings\/)|customUI\/|userCustomization\/)/i;
  const RISKY_REL = /\/(attachedTemplate|oleObject|package|control|subDocument|frame|vbaProject|wordVbaData|activeXControlBinary|keyMapCustomizations)$/;

  async function cleanDocx(zip) {
    let removed = 0;
    for (const name of Object.keys(zip.files)) if (RISKY_PART.test(name)) { zip.remove(name); removed++; }
    // Relationship files: drop links to outside templates or programs, and to the parts removed above.
    for (const name of Object.keys(zip.files)) {
      if (!/\.rels$/i.test(name)) continue;
      const doc = new DOMParser().parseFromString(await zip.file(name).async("string"), "application/xml");
      let changed = false;
      Array.from(doc.getElementsByTagName("Relationship")).forEach(r => {
        const type = r.getAttribute("Type") || "", target = r.getAttribute("Target") || "";
        const external = r.getAttribute("TargetMode") === "External";
        const isLink = /\/hyperlink$/.test(type);
        if (RISKY_REL.test(type) || external && !isLink || /vbaProject|activeX\/|embeddings\//i.test(target)) {
          r.parentNode.removeChild(r); changed = true; removed++;
        }
      });
      if (changed) zip.file(name, new XMLSerializer().serializeToString(doc));
    }
    // A macro-enabled file renamed to .docx: mark it as a plain document again.
    const ct = zip.file("[Content_Types].xml");
    if (ct) {
      const doc = new DOMParser().parseFromString(await ct.async("string"), "application/xml");
      let changed = false;
      Array.from(doc.getElementsByTagName("Override")).forEach(o => {
        const part = (o.getAttribute("PartName") || "").replace(/^\//, "");
        if (RISKY_PART.test(part)) { o.parentNode.removeChild(o); changed = true; }
        else if (/macroEnabled|template\.main/i.test(o.getAttribute("ContentType") || "") && part === "word/document.xml") {
          o.setAttribute("ContentType", DOCX_TYPE); changed = true; removed++;
        }
      });
      Array.from(doc.getElementsByTagName("Default")).forEach(d => {
        if (/vbaProject|activeX/i.test(d.getAttribute("ContentType") || "")) { d.parentNode.removeChild(d); changed = true; }
      });
      if (changed) zip.file("[Content_Types].xml", new XMLSerializer().serializeToString(doc));
    }
    return removed;
  }

  /* ---------- Images and names ---------- */
  function imageType(bytes) {
    const b = new Uint8Array(bytes.slice(0, 8));
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "image/png";
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
    return null;
  }

  const TYPES = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
  // Plain letters, digits, dash, underscore and dot; one known extension; at most 100 characters.
  function safeName(name, blob) {
    let ext = (String(name).match(/\.(pdf|docx)$/i) || [])[1];
    ext = ext ? ext.toLowerCase() : Object.keys(TYPES).find(k => TYPES[k] === blob.type) || "pdf";
    let base = String(name).replace(/\.[^.]*$/, "").replace(/[^A-Za-z0-9_.-]+/g, "_").replace(/^[._-]+|[._-]+$/g, "").replace(/\.{2,}/g, ".").slice(0, 100);
    return (base || "document") + "." + ext;
  }
  // The blob saved is exactly the file built, typed to match its extension.
  function safeBlob(blob, name) {
    const type = TYPES[name.split(".").pop()];
    return blob.type === type ? blob : new Blob([blob], { type });
  }

  window.Safe = { sha256, verifyAsset, fetchVerified, cleanPdf, cleanDocx, imageType, safeName, safeBlob };
})();
