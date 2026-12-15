// Motion halus: kartu, foto, dan bagian halaman muncul pelan saat digulir ke layar.
// Hanya elemen yang awalnya di bawah layar yang disembunyikan, jadi tidak ada kedip saat halaman dibuka.
(function () {
  "use strict";
  if (!("IntersectionObserver" in window)) return;
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var SEL = "main section, main .card, .gal-head, .gal, .gal4, .photo-grid figure, .arsip-card, .key-grid > *, .tri-grid > *, .meta-grid > div, .g3 > *, .g4 > *, footer .wrap > *";
  function pasang() {
    var root = document.documentElement, batas = window.innerHeight;
    var calon = Array.prototype.slice.call(document.querySelectorAll(SEL)).filter(function (el) {
      if (el.closest(".dash-panel, .portal, [role=tabpanel], .site-header")) return false;   // dashboard & portal tidak diberi efek gulir
      if (el.parentElement && el.parentElement.closest(".mv-reveal")) return false;           // induknya sudah ditangani
      return el.getBoundingClientRect().top > batas;
    });
    if (!calon.length) return;
    root.classList.add("mv-on");
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add("mv-in"); io.unobserve(e.target);
      });
    }, { rootMargin: "0px", threshold: 0 });
    calon.forEach(function (el) {
      // anak-anak berjajar muncul bergantian (maks. 4 langkah x 60ms)
      var sib = el.parentElement ? Array.prototype.indexOf.call(el.parentElement.children, el) : 0;
      el.style.setProperty("--mv-delay", (sib % 4) * 60 + "ms");
      el.classList.add("mv-reveal"); io.observe(el);
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", pasang); else pasang();
})();
