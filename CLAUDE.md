# Cadet Paperwork Builder

A free, public, unofficial website that helps U.S. Air Force Academy cadets write Tongue and Quill memorandums and fill cadet forms. Built for CS-11; it works for any squadron.

- Repository: https://github.com/DavidAnand05/cadet-paperwork (public, branch `main`)
- Live site: https://davidanand05.github.io/cadet-paperwork/ (GitHub Pages from `main`, root folder; updates about a minute after each push)
- Owner: C1C David L. Anand (goes by Gabe), CS-11, Class of 2027

## Rules for working on this project

1. **Follow DAFH 33-337, The Tongue and Quill, in everything users read.** That includes site copy, hints, examples and generated documents:
   - Use "memorandum," not "memo." No contractions in site copy.
   - Use active voice and put the bottom line first.
   - Write dates as day, month and year: 23 November 2026.
   - Use open punctuation (no comma before the final "and"), which T&Q allows; stay consistent.
   - Spell out an acronym on first use.
   - Signature blocks: name in capitals, then grade and service (FIRSTNAME M. LASTNAME, C1C, USAFA), duty title on line 2, 4.5 inches from the left edge, on the 5th line below the text.
2. **Keep it public and private at the same time.** Everything runs in the browser, and nothing a cadet types or uploads is sent anywhere. Do not add servers or accounts. The one exception, approved by the owner on 2 December 2026, is GoatCounter usage counts (`analytics.js`): only a page view and short event names, no cookies, never typed or uploaded content. Do not add other analytics.
3. **Never publish real people's information.** Examples use fictional names (Taylor R. Morgan, Jordan A. Reyes, Casey M. Diaz, Jordan P. Lee). Hosted blank forms have staff names removed, and presets use office symbols only (CS-11/Exec, CS-11/AMT, CS-11/CC). A real CS-11 report naming cadets was deliberately left out; never add it.
4. **No build step.** Plain HTML, CSS and JavaScript. Libraries are vendored in `assets/`; do not add a bundler or a CDN dependency.
5. **Test before you push.** Run `python tests/smoke.py`; it must pass in both Chromium and WebKit (Safari's engine). Check any visual change at 390 px and 1400 px wide, in light and dark themes.
6. Ask the owner before deleting features or forms.

## Files

| File | Purpose |
|---|---|
| `index.html` | The page: four tabs (Write a memorandum, Fill a form, Check paperwork, Feedback). A Content Security Policy meta tag allows only the site's own scripts (no inline scripts, no outside connections). `theme-init.js` in the head sets `data-theme` before the page draws and hides the page if another site frames it. |
| `styles.css` | All styles. Design tokens at the top, with a dark theme on `:root[data-theme="dark"]`. Design concept "the correspondence desk" (made with the frontend-design skill): a quiet Bond canvas (#F3F5F8) where the memorandum page is the only raised object; Ink Navy #0B1F3A, Ultramarine #1B4DB1 (letterhead ink), Academy Silver #C3CAD4. Public Sans for the interface, Source Serif 4 (vendored, OFL in `assets/fonts/`) for titles. Numbered stepper because the steps are a real sequence; Next names the next step; Tongue and Quill tips sit as margin notes. Avoid all-caps labels and identical card-and-shadow panels. |
| `app.js` | Memorandum builder: 5 steps (Purpose, Recipient, You, Content, Review), state in localStorage (`cadet-mfr-builder-v1`), review checks, export, phone preview sheet. Exposes `window.MFRApp`. |
| `mfr-docx.js` | `MFR.buildBlocks(state)` builds the memorandum as neutral lines, used by the live preview and both exports. `MFR.exportDocx` writes them into the letterhead template; `MFR.exportPdf` draws the same layout with pdf-lib and adds digital signature fields above the author's and approver's signature blocks. |
| `examples.js` | Four finished example memorandums written to T&Q. |
| `fill.js` | Fill a form: choosing a form loads it at once (multi-form packages get one button per form; uploading your own copy is a secondary option). Reads standard PDF fields with their on-page boxes, Adobe LiveCycle (XFA) data and Word templates; renders the fields; writes them back. |
| `form-preview.js` | Draws the real PDF beside the blanks with pdf.js (vendored in `assets/pdfjs/`, Apache-2.0, loaded only on Fill a form; widgets not drawn so only the printed page shows). Focusing a blank outlines its box and shades its section; typed answers appear in the boxes. LiveCycle forms (eSSS) are drawn with pdf.js's XFA mode (`assets/pdfjs/xfa_layer.css`, loaded on demand); pdf.js misplaces their blanks, so it is used for the printed lines only and the boxes come from the form's LiveCycle design positions (`xfaBoxes` in `fill.js`). No preview for Word files. Phones open it with Show the form. |
| `forms-library.js` | Built-in form definitions (`FORM_DEFS`), the forms list (`FORM_LIBRARY`), eSSS presets and the OCONUS steps. |
| `checker.js` | Check paperwork tab: reads an uploaded .docx (paragraphs, highlights) or fillable PDF (field values, via `window.FillKit` from `fill.js`) and lists Tongue and Quill corrections and suggestions. Rule-based, in the browser. The smoke test requires the site's own exported examples to produce 0 corrections. |
| `feedback.js`, `site-config.js` | Feedback sends a prefilled GitHub issue (repo set in `site-config.js`). Set `feedbackEmail` there to show an email button. |
| `analytics.js` | GoatCounter usage counts. `window.track(name)` sends an event name such as `form-esss`, `download-memo-pdf` or `check-clean` (once per visit, downloads every time). Off when `goatcounter` in `site-config.js` is empty, on localhost, in automated browsers, and on devices that opened the site with `#nocount`. The GoatCounter address must also be in the Content-Security-Policy `img-src` and `connect-src` in `index.html`. The owner reads the counts on the GoatCounter dashboard. |
| `download.js` | `window.saveFile(blob, name)`: a normal browser download, or the host's save dialog inside a claude.ai preview. |
| `safety.js` | `window.Safe`: download protection. Built-in forms, the letterhead template and images are checked against `asset-hashes.js` before use (`fetchVerified`, `verifyAsset`). Uploaded PDFs (`cleanPdf`: scripts, auto-run and submit actions, attachments) and Word files (`cleanDocx`: macros, ActiveX, embedded objects, outside templates) are cleaned before download; built-in forms keep their official scripts. Patch uploads must really be PNG or JPEG. `saveFile` limits download names to plain characters and .pdf or .docx. |
| `asset-hashes.js` | Generated SHA-256 fingerprints of bundled files. Regenerate with `python tests/update_hashes.py` after adding or replacing any form, the template or an image; the smoke test fails if it is out of date. |
| `theme.js` | Auto, Light and Dark switch; Auto follows the device live. Saved as `cadet-theme`. |
| `assets/mfr-template.docx` | Letterhead template (Department of War seal, CS-11 patch). The export replaces the body and swaps the squadron number (the text ` 11` in `word/header3.xml`) and the patch. |
| `assets/mfr-template.docx.b64.txt` | Base64 copy of the template, used when a host will not serve .docx files. Regenerate it whenever the template changes: `base64 -w0 assets/mfr-template.docx > assets/mfr-template.docx.b64.txt`. |
| `assets/forms/` | Blank built-in forms: eSSS (AF Form 1768), AFCW IMT 99, AFCW IMT 10, CW Form 724 feedback worksheet and the OCONUS checklist, Force Protection Plan and itinerary. Also the AFCW Classification Directory (6 August 2025), a reference only, linked from the feedback worksheet; it is not a form to fill. |
| `tests/smoke.py` | End-to-end test in Chromium and WebKit, covering every download. |

## How the forms work

- **eSSS (AF Form 1768)** is a dynamic LiveCycle form with no standard fields. The site edits the XFA `datasets` XML directly, keyed like `AF1768_unlocked/TOONE[0]`, and removes `/Perms` (Reader usage rights), because editing the data invalidates them. The output opens only in Adobe Acrobat or Reader. The summary uses T&Q Chapter 18 headings: Purpose, Background, Discussion, Views of Others, Recommendation. Action terms: Coord, Appr, Sig, Info.
- **AFCW IMT 99** is a static LiveCycle form with standard fields named `TextField1[n]`. Labels were mapped by position, and the page has two identical copies, so each answer writes to both keys. The site deletes the XFA layer and fills the standard fields.
- **AFCW IMT 10** (Report of Conduct) is the same static LiveCycle layout as Form 99, one copy; labels mapped by position. Hosted blank was made from a filled, CAC-signed copy: values, signatures, certificates, XFA data and metadata removed, and rebuilt so no orphaned objects remain.
- **CW Form 724** (Cadet Comprehensive Assessment Worksheet, feedback) is a standard AcroForm. Field names do not match their printed questions (field `7 Do you have Wingmen...` sits under question 7 about high-risk activities), so labels come from position. Rating rows are checkbox sets handled by the `pick` field type (choose one; the site checks it and clears the others). The form links every Initial or Not-Rated box and the Initial assessment-type box into one field. Rich-text flags were cleared because pdf-lib cannot read empty rich-text fields.
- **Character letter** is a memorandum type in `app.js`, matched to the owner's template: MEMORANDUM FOR ALL REVIEWING AUTHORITIES, FROM: grade and name (no office symbol), SUBJECT: Character Letter for (grade and name), four paragraphs (who you are, relationship, opinion with examples and awareness of the allegations, conclusion with contact information).
- **AF Form 174** is a standard AcroForm made from the owner's CS-11 template; the template's guidance became the field hints (dash for SSN, AFSC and duty phone; counselee writes block 14 freely; send to the first sergeant).
- **AFCW IMT 311** (Bed Rest or Post Duty Rest Notification) is a standard AcroForm: name, signature, date and time entered, do not disturb until, and three box-meal checkboxes.
- **Before hosting any form a cadet supplies,** check field values, signatures (`/Sig` values hold CAC certificates with DoD ID numbers), XFA datasets, document metadata and orphaned objects for real names.
- **OCONUS package is paused** (owner's request, 24 November 2026): `disabled: true` in `FORM_LIBRARY.oconus` shows it grayed out with a "future update" note. Its forms, steps and eSSS preset stay in place; set `disabled` to false to bring it back.
- **OCONUS package:** the eSSS with an OCONUS preset, the checklist (15 rows of initials and dates), the Force Protection Plan (labels from tooltips) and the itinerary. The steps come from the CS-11 OCONUS Package Instruction Manual.
- **Any uploaded PDF or Word file:** PDF labels come from field tooltips when they are unique, otherwise from the field name. Word blanks are highlighted text, `[square brackets]` or `{{double braces}}`; the same text in several places fills together.
- A definition in `FORM_DEFS` also applies automatically when a cadet uploads their own copy of the same form (matched by field keys).

## Gotchas (each one has already caused a bug)

- **pdf-lib strips LiveCycle data the moment you call `getForm()`.** Read the XFA datasets and template (design positions) first (see `pdfFields` in `fill.js`).
- **Text size:** most forms set auto size, and some escape it (`\057MyriadPro\055Regular 8\05600 Tf`), which pdf-lib cannot read. `fitSize`/`setSize` in `fill.js` write an explicit size to the field and its widgets.
- **Only write PDF fields the cadet changed.** `fill.js` tracks a `dirty` set; re-saving untouched radio buttons changed their values.
- **Theme:** do not detect Auto with `:root:not([data-theme])` inside a media query. WebKit did not reapply it after reload. Script always sets `data-theme` to `light` or `dark`.
- **Regex edits to CSS:** a find-and-replace on `prop: value` once matched selectors like `li::before` and `.btn:hover` and broke 19 rules. Change declarations inside `{ }` only.
- **JSZip:** pass `{ createFolders: false }` to `zip.file()`, or the .docx gains folder entries that break cloud-hosted Word.
- **The memorandum preview is approximate.** The .docx export is the source of truth for spacing. Keep the preview paper white in both themes.
- **Content Security Policy:** no inline `<script>`, `onclick=` or `eval`. Put code in a .js file. Playwright's `wait_for_function` uses eval, so the smoke test uses its own `wait_js` helper.
- **Replacing a bundled file** (form, template, seal, patch) without running `python tests/update_hashes.py` makes the site refuse it.
- **Contrast:** text needs 4.5:1, and borders, focus rings and progress bars need 3:1, in both themes. Touch targets are 44 px on phones and tablets (`pointer: coarse`).

## Status and open items (23 November 2026)

- Done: memorandum builder, form filler, built-in forms, OCONUS guide, examples, feedback, dark mode, phone layout, accessibility pass. All smoke checks pass in Chromium and WebKit.
- Open one filled eSSS in Adobe Acrobat to confirm the LiveCycle output; it cannot be checked outside Adobe.
- Test on a physical iPhone in Safari; WebKit emulation passes.
- Choose a feedback email, if wanted (`site-config.js`).
- The owner is testing the site and will send feedback on changes and improvements.

## Local development

```bash
python -m http.server 8000          # then open http://localhost:8000
pip install playwright pypdf && python -m playwright install chromium webkit
python tests/smoke.py               # must print "All checks passed."
```
