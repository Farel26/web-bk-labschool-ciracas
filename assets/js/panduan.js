/*!
 * panduan.js — tur panduan interaktif (spotlight) + tombol "? Panduan"
 * Dipakai bersama di web SMP Labschool Ciracas (Tracker Akademik, Web BK, Bina Talenta, Bina Prestasi, Buku BK, dll).
 * Tanpa dependensi. ES5. Satu panggilan: PanduanTur.mulai({...}).
 *
 * Opsi:
 *   app        : nama unik web (kunci penyimpanan)            versi : angka; naikkan agar tur tampil lagi untuk semua
 *   warna      : { utama:'#0B2A4A', aksen:'#FACC15' }
 *   teks       : { tombol, lanjut, kembali, selesai, lewati, langkah:'Langkah {i} dari {n}', dialog }
 *   tombol     : { tempat: selektor|fungsi -> elemen induk, cara:'append'|'prepend'|'before'|'after', kelas, gaya,
 *                ikonSaja:bool (ikon saja di layar <=600px), ikonSelalu:bool (ikon saja di semua layar) }
 *                tanpa tempat / tempat tidak ditemukan -> tombol melayang kanan bawah
 *   konteks    : fungsi -> kunci tur yang berlaku sekarang (mis. 'publik', 'guru'), atau null bila halaman belum siap
 *   pengguna   : fungsi -> id pengguna (mis. email) agar status "sudah lihat" per akun; opsional
 *   tur        : { kunci: [ { el, judul, teks, sebelum } ] }
 *                el: selektor CSS | daftar selektor | {teks:'Masuk', di:'a,button'} | fungsi -> elemen. Langkah tanpa elemen tampil di tengah.
 *                sebelum: fungsi dipanggil sebelum langkah (mis. membuka tab); boleh mengembalikan jeda ms
 *   otomatis   : true (default) — tampil sendiri sekali per konteks per pengguna
 *   syaratOtomatis: fungsi opsional -> false untuk menunda tampil otomatis (mis. modal sedang terbuka)
 */
(function (w, d) {
  'use strict';
  if (w.PanduanTur) return;
  var O = null, TR = { on: false, i: 0, langkah: null, el: null, kunci: null }, timer = null;

  function ls(k, v) {
    try { if (v === undefined) return w.localStorage.getItem(k); w.localStorage.setItem(k, v); } catch (e) { return null; }
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function tampak(el) {
    if (!el || !d.contains(el)) return false;
    var r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    var cs = w.getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  }
  function cari(spec) {
    if (!spec) return null;
    if (typeof spec === 'function') { try { var f = spec(); return tampak(f) ? f : null; } catch (e) { return null; } }
    if (Object.prototype.toString.call(spec) === '[object Array]') {
      for (var a = 0; a < spec.length; a++) { var x = cari(spec[a]); if (x) return x; }
      return null;
    }
    if (typeof spec === 'object' && spec.teks) {
      var re = spec.teks instanceof RegExp ? spec.teks : new RegExp('^\\s*' + String(spec.teks).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$', 'i');
      var kand = d.querySelectorAll(spec.di || 'a,button,[role=tab],[role=button],h1,h2,h3,label');
      for (var j = 0; j < kand.length; j++) {
        var t = (kand[j].innerText || kand[j].textContent || '').replace(/\s+/g, ' ');
        if ((re.test(t) || (!(spec.teks instanceof RegExp) && t.toLowerCase().indexOf(String(spec.teks).toLowerCase()) >= 0 && spec.longgar)) && tampak(kand[j])) return spec.naik ? (kand[j].closest(spec.naik) || kand[j]) : kand[j];
      }
      return null;
    }
    try {
      var els = d.querySelectorAll(spec);
      for (var k = 0; k < els.length; k++) if (tampak(els[k])) return els[k];
    } catch (e2) { }
    return null;
  }
  function kunciLihat(ktx) {
    var u = ''; try { u = O.pengguna ? (O.pengguna() || '') : ''; } catch (e) { }
    return 'panduan_' + O.app + '_v' + (O.versi || 1) + '_' + ktx + (u ? '_' + String(u).toLowerCase() : '');
  }
  function konteks() { try { return O.konteks ? O.konteks() : 'utama'; } catch (e) { return null; } }

  function css() {
    if (d.getElementById('panduan-css')) return;
    var u = (O.warna && O.warna.utama) || '#0B2A4A', a = (O.warna && O.warna.aksen) || '#FACC15';
    var s = d.createElement('style'); s.id = 'panduan-css';
    s.textContent =
      '#pdTour{position:fixed;inset:0;z-index:2147483000;font-family:inherit}' +
      '#pdTour .pd-block{position:absolute;inset:0}' +
      '#pdTour .pd-shade{position:absolute;border-radius:14px;box-shadow:0 0 0 9999px rgba(15,23,42,.62);transition:all .25s ease;pointer-events:none;outline:2px solid ' + a + ';outline-offset:2px}' +
      '#pdTour .pd-card{position:absolute;background:#fff;color:#1e293b;border-radius:18px;padding:18px;width:min(380px,calc(100vw - 24px));box-shadow:0 20px 50px rgba(0,0,0,.35);box-sizing:border-box;text-align:left;line-height:1.5}' +
      '#pdTour .pd-card h3{margin:0 0 6px;color:' + u + ';font-size:17px;font-weight:800;line-height:1.3}' +
      '#pdTour .pd-card p{margin:0;font-size:14px;color:#334155}' +
      '#pdTour .pd-foot{display:flex;gap:8px;align-items:center;margin-top:14px}' +
      '#pdTour .pd-dots{display:flex;gap:5px;flex:1;flex-wrap:wrap}' +
      '#pdTour .pd-dots i{width:7px;height:7px;border-radius:50%;background:#cbd5e1;display:block}' +
      '#pdTour .pd-dots i.on{background:' + u + ';width:18px;border-radius:99px}' +
      '#pdTour .pd-btn{font:inherit;font-size:13px;font-weight:700;border-radius:999px;padding:8px 14px;min-height:38px;cursor:pointer;border:1px solid #cbd5e1;background:#fff;color:' + u + '}' +
      '#pdTour .pd-btn[disabled]{opacity:.45;cursor:default}' +
      '#pdTour .pd-btn.pd-pri{background:' + u + ';border-color:' + u + ';color:#fff}' +
      '#pdTour .pd-btn:focus-visible,#pdTour .pd-link:focus-visible,.pd-tombol:focus-visible{outline:3px solid ' + a + ';outline-offset:2px}' +
      '#pdTour .pd-bawah{margin-top:8px;display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#64748b}' +
      '#pdTour .pd-link{font:inherit;font-size:13px;background:none;border:0;color:#64748b;text-decoration:underline;cursor:pointer;padding:6px 4px}' +
      '.pd-tombol{display:inline-flex;align-items:center;gap:6px;font:inherit;font-size:13px;font-weight:700;line-height:1;border-radius:999px;padding:9px 14px;min-height:38px;cursor:pointer;border:1px solid rgba(148,163,184,.55);background:#fff;color:' + u + ';white-space:nowrap;box-sizing:border-box}' +
      '.pd-tombol svg{width:16px;height:16px;flex:none}' +
      '.pd-tombol:hover{border-color:' + u + '}' +
      '.pd-melayang{position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:2147482000;box-shadow:0 8px 24px rgba(15,23,42,.22)}' +
      '.pd-tombol.pd-ikon .pd-lbl{display:none}.pd-tombol.pd-ikon{padding:9px 11px}' +
      '@media (max-width:600px){.pd-tombol.pd-kecil .pd-lbl{display:none}.pd-tombol.pd-kecil{padding:9px 11px}}' +
      '@media (prefers-reduced-motion:reduce){#pdTour .pd-shade{transition:none}}';
    d.head.appendChild(s);
  }

  var IKON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/></svg>';

  function pasangTombol() {
    if (O.tombol === false) return;
    var t = O.tombol || {}, ada = d.getElementById('pdTombol');
    var induk = null;
    if (t.tempat) { try { induk = typeof t.tempat === 'function' ? t.tempat() : d.querySelector(t.tempat); } catch (e) { induk = null; } }
    if (ada) {
      var melayang = ada.classList.contains('pd-melayang');
      if ((induk && !melayang && d.contains(ada) && ada._induk === induk) || (!induk && melayang)) return;
      ada.parentNode && ada.parentNode.removeChild(ada);
    }
    var b = d.createElement('button');
    b.type = 'button'; b.id = 'pdTombol';
    b.className = 'pd-tombol' + (t.ikonSaja ? ' pd-kecil' : '') + (t.ikonSelalu && induk ? ' pd-ikon' : '') + (t.kelas ? ' ' + t.kelas : '') + (induk ? '' : ' pd-melayang');
    if (t.gaya && induk) b.setAttribute('style', t.gaya);
    var lbl = (O.teks && O.teks.tombol) || 'Panduan';
    b.setAttribute('aria-label', lbl);
    b.innerHTML = IKON + '<span class="pd-lbl">' + esc(lbl) + '</span>';
    b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); mulaiTur(true); });
    b._induk = induk;
    if (!induk) { d.body.appendChild(b); return; }
    var cara = t.cara || 'append';
    if (cara === 'prepend') induk.insertBefore(b, induk.firstChild);
    else if (cara === 'before') induk.parentNode.insertBefore(b, induk);
    else if (cara === 'after') induk.parentNode.insertBefore(b, induk.nextSibling);
    else induk.appendChild(b);
  }

  function T(k, def) { return (O.teks && O.teks[k]) || def; }

  function mulaiTur(ulang) {
    var ktx = konteks();
    var langkah = ktx && O.tur[ktx];
    if (!langkah || !langkah.length) {
      // konteks belum siap: pakai tur pertama yang punya elemen terlihat
      for (var k in O.tur) { if (O.tur.hasOwnProperty(k) && O.tur[k].some(function (s) { return cari(s.el); })) { ktx = k; langkah = O.tur[k]; break; } }
    }
    if (!langkah || !langkah.length || TR.on) return;
    TR.on = true; TR.i = 0; TR.langkah = langkah; TR.kunci = ktx; TR.ulang = ulang;
    TR.fokusLama = d.activeElement;
    var box = d.createElement('div');
    box.id = 'pdTour'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', T('dialog', 'Panduan singkat'));
    box.innerHTML = '<div class="pd-block"></div><div class="pd-shade"></div><div class="pd-card" tabindex="-1"></div>';
    d.body.appendChild(box);
    box.addEventListener('click', klik);
    w.addEventListener('resize', posisi); w.addEventListener('scroll', posisi, true); d.addEventListener('keydown', tombolKey, true);
    tampil();
  }
  function klik(e) {
    var a = e.target.closest && e.target.closest('[data-pd]');
    if (!a) return;
    e.preventDefault(); e.stopPropagation();
    var x = a.getAttribute('data-pd');
    if (x === 'lanjut') pergi(1); else if (x === 'kembali') pergi(-1); else if (x === 'lewati') akhiri();
  }
  function tombolKey(e) {
    if (!TR.on) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); akhiri(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); pergi(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); pergi(-1); }
    else if (e.key === 'Tab') {
      var f = d.querySelectorAll('#pdTour button:not([disabled])');
      if (!f.length) return;
      var ix = Array.prototype.indexOf.call(f, d.activeElement);
      e.preventDefault();
      f[(ix + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  }
  function tampil() {
    var st = TR.langkah[TR.i], jeda = 0;
    if (st.sebelum) { try { jeda = st.sebelum() || 0; } catch (e) { } }
    var coba = 0;
    setTimeout(function tunggu() {
      if (!TR.on) return;
      var el = cari(st.el);
      if (!el && st.el && coba++ < 20) { setTimeout(tunggu, 120); return; }
      TR.el = el;
      if (el) { try { el.scrollIntoView({ block: 'center', behavior: 'auto' }); } catch (e) { el.scrollIntoView(); } }
      gambar();
    }, jeda);
  }
  function gambar() {
    var st = TR.langkah[TR.i], n = TR.langkah.length, card = d.querySelector('#pdTour .pd-card');
    if (!card) return;
    var dots = ''; for (var i = 0; i < n; i++) dots += '<i class="' + (i === TR.i ? 'on' : '') + '"></i>';
    card.innerHTML = '<h3>' + esc(st.judul) + '</h3><p>' + esc(st.teks) + '</p>' +
      '<div class="pd-foot"><div class="pd-dots" aria-hidden="true">' + dots + '</div>' +
      '<button type="button" class="pd-btn" data-pd="kembali"' + (TR.i === 0 ? ' disabled' : '') + '>' + esc(T('kembali', 'Kembali')) + '</button>' +
      '<button type="button" class="pd-btn pd-pri" data-pd="lanjut">' + esc(TR.i === n - 1 ? T('selesai', 'Selesai') : T('lanjut', 'Lanjut')) + '</button></div>' +
      '<div class="pd-bawah"><span aria-live="polite">' + esc(T('langkah', 'Langkah {i} dari {n}').replace('{i}', TR.i + 1).replace('{n}', n)) + '</span>' +
      '<button type="button" class="pd-link" data-pd="lewati">' + esc(T('lewati', 'Lewati')) + '</button></div>';
    posisi();
    var b = card.querySelector('[data-pd=lanjut]'); if (b) try { b.focus({ preventScroll: true }); } catch (e) { b.focus(); }
  }
  function posisi() {
    if (!TR.on) return;
    var sh = d.querySelector('#pdTour .pd-shade'), card = d.querySelector('#pdTour .pd-card'), blk = d.querySelector('#pdTour .pd-block');
    if (!sh || !card) return;
    var el = TR.el, vw = w.innerWidth, vh = w.innerHeight, cw = card.offsetWidth, ch = card.offsetHeight;
    if (el && d.contains(el) && tampak(el)) {
      blk.style.background = 'transparent';
      var r = el.getBoundingClientRect(), pad = 6, top = Math.max(4, r.top - pad), left = Math.max(4, r.left - pad),
        wd = Math.min(vw - 8 - left, r.width + pad * 2), h = Math.min(r.height + pad * 2, vh - 8 - top);
      sh.style.display = 'block'; sh.style.top = top + 'px'; sh.style.left = left + 'px'; sh.style.width = wd + 'px'; sh.style.height = h + 'px';
      var cl = Math.min(Math.max(12, left), vw - cw - 12), ct;
      if (top + h + 12 + ch < vh - 8) ct = top + h + 12; else if (top - 12 - ch > 8) ct = top - 12 - ch; else ct = Math.max(8, vh - ch - 12);
      card.style.left = cl + 'px'; card.style.top = ct + 'px';
    } else {
      sh.style.display = 'none'; blk.style.background = 'rgba(15,23,42,.62)';
      card.style.left = Math.max(12, (vw - cw) / 2) + 'px'; card.style.top = Math.max(12, (vh - ch) / 2) + 'px';
    }
  }
  function pergi(dlt) {
    var n = TR.i + dlt;
    if (n < 0) return;
    if (n >= TR.langkah.length) { akhiri(); return; }
    TR.i = n; tampil();
  }
  function akhiri() {
    if (!TR.on) return;
    TR.on = false;
    var box = d.getElementById('pdTour'); if (box) box.parentNode.removeChild(box);
    w.removeEventListener('resize', posisi); w.removeEventListener('scroll', posisi, true); d.removeEventListener('keydown', tombolKey, true);
    if (TR.kunci) ls(kunciLihat(TR.kunci), '1');
    if (O.selesai) try { O.selesai(TR.kunci); } catch (e) { }
    var b = d.getElementById('pdTombol');
    try { (b || TR.fokusLama || d.body).focus({ preventScroll: true }); } catch (e2) { }
  }
  function detak() {
    try { pasangTombol(); } catch (e) { }
    if (TR.on || O.otomatis === false) return;
    var ktx = konteks();
    if (!ktx || !O.tur[ktx] || ls(kunciLihat(ktx))) return;
    if (O.syaratOtomatis) { try { if (O.syaratOtomatis(ktx) === false) return; } catch (e3) { return; } }
    var langkah = O.tur[ktx];
    if (!cari(langkah[0].el) && langkah[0].el) return;     // tunggu sampai langkah pertama terlihat
    mulaiTur(false);
  }

  w.PanduanTur = {
    mulai: function (opsi) {
      O = opsi; O.tur = O.tur || {};
      var go = function () { css(); detak(); timer = setInterval(detak, 900); };
      if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', go); else go();
    },
    putar: function () { mulaiTur(true); },
    tutup: function () { akhiri(); },
    aktif: function () { return TR.on; }
  };
})(window, document);
