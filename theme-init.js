/* Runs in <head> before the page draws.
   1. Refuse to run inside another site's frame, so nobody can overlay this page to trick clicks.
   2. Set the theme early so it never flashes. Auto follows the device. */
(function () {
  if (window.top !== window.self) {
    try { window.top.location = window.self.location.href; } catch (e) {}
    document.documentElement.style.display = "none";
    return;
  }
  var t = "auto";
  try { t = localStorage.getItem("cadet-theme") || "auto"; } catch (e) {}
  var dark = t === "dark" || (t !== "light" && window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
})();
