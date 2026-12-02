/* Privacy-friendly usage counts with GoatCounter (https://www.goatcounter.com).
   Sends only a page view and short event names such as "form-esss" or "download-memo-pdf".
   Never sends anything a person types or uploads, sets no cookies and stores no visitor ID.
   Off when site-config.js has no goatcounter code, on localhost, in automated browsers,
   and on any device that opened the site with #nocount (the owner's own visits). #count turns it back on. */
(function () {
  "use strict";
  const code = (window.SITE || {}).goatcounter || "";
  const KEY = "cadet-no-count";
  try {
    if (location.hash === "#nocount") localStorage.setItem(KEY, "1");
    if (location.hash === "#count") localStorage.removeItem(KEY);
  } catch (e) { /* storage unavailable */ }
  let optedOut = false;
  try { optedOut = localStorage.getItem(KEY) === "1"; } catch (e) { /* storage unavailable */ }
  const off = !/^[a-z0-9-]+$/.test(code) || optedOut || navigator.webdriver ||
    location.protocol === "file:" || /^(localhost|127\.|\[::1\])/.test(location.hostname);
  const endpoint = "https://" + code + ".goatcounter.com/count";

  function send(params) {
    if (off) return;
    params.rnd = Math.random().toString(36).slice(2);
    const url = endpoint + "?" + new URLSearchParams(params);
    try { if (navigator.sendBeacon && navigator.sendBeacon(url)) return; } catch (e) { /* fall back */ }
    new Image().src = url;
  }

  // Each event counts once per visit, except downloads, which count every time.
  const sent = new Set();
  window.track = function (name) {
    name = String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
    if (!name) return;
    if (!/^download-/.test(name)) { if (sent.has(name)) return; sent.add(name); }
    send({ p: name, t: name, e: "true" });
  };

  // Page view: which site sent the visitor (GroupMe, Teams, email) and the screen size, for phone versus computer.
  let ref = "";
  try { const r = new URL(document.referrer); if (r.host !== location.host) ref = r.origin + r.pathname; } catch (e) { /* none */ }
  send({ p: location.pathname, t: document.title, r: ref, s: [screen.width, screen.height, window.devicePixelRatio || 1].join(",") });

  // Count that a script error happened, never its message (it could contain typed text).
  window.addEventListener("error", () => window.track("js-error"));
  window.addEventListener("unhandledrejection", () => window.track("js-error"));
})();
