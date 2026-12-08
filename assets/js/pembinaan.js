// Tugas pembinaan untuk guru BK: beri tugas + tenggat, kirim undangan Google Calendar ke wali kelas dan siswa,
// pantau siapa yang sudah mengumpulkan.
(function () {
  "use strict";
  var URL_API = ((window.BK_CONFIG || {}).SCRIPT_URL || "").trim(), KEY = "bk_guru_sesi";
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  var HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  var sesi = null, dimulai = false, SISWA = null, DATA = [], filter = "aktif", penerima = null, minta = 0;

  function tglPanjang(iso) {
    var p = String(iso || "").split("-"); if (p.length !== 3) return iso || "";
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    return HARI[d.getDay()] + ", " + d.getDate() + " " + BULAN[d.getMonth()] + " " + d.getFullYear();
  }
  function isoHari(d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function sisaHari(iso) {
    var p = String(iso || "").split("-"); if (p.length !== 3) return null;
    var a = new Date(); a.setHours(0, 0, 0, 0);
    return Math.round((new Date(+p[0], +p[1] - 1, +p[2]) - a) / 864e5);
  }
  function status(msg, type) { var el = $("pembinaan-status"); el.textContent = msg || ""; el.className = "form-status" + (type ? " " + type : ""); }
  function api(action, extra) {
    var body = { action: action, token: sesi && sesi.token };
    for (var k in extra || {}) body[k] = extra[k];
    return fetch(URL_API, { method: "POST", body: JSON.stringify(body) })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d && d.auth === false) { try { sessionStorage.removeItem(KEY); } catch (e) {} location.reload(); throw new Error("auth"); } return d; });
  }
  function sibuk(btn, on, teks) {
    if (on) { btn.dataset.label = btn.textContent; btn.textContent = teks; btn.disabled = true; }
    else { btn.textContent = btn.dataset.label || btn.textContent; btn.disabled = false; }
  }
  var urutKelas = function (a, b) { return (parseInt(a, 10) - parseInt(b, 10)) || (a < b ? -1 : a > b ? 1 : 0); };

  /* ---------- Formulir ---------- */
  function muatSiswa() {
    return api("namaSiswa").then(function (d) {
      if (!d.ok) return;
      SISWA = {};
      (d.siswa || []).forEach(function (s) {
        if (!s.resmi || !s.kelas) return;
        var k = s.kelas.replace(/[^A-Z0-9]/gi, "").toUpperCase();
        (SISWA[k] = SISWA[k] || []).push(s.nama);
      });
      var sel = $("pb-kelas");
      sel.innerHTML = '<option value="">Pilih kelas</option>' + Object.keys(SISWA).sort(urutKelas).map(function (k) { return "<option>" + esc(k) + "</option>"; }).join("");
    });
  }
  $("pb-kelas").addEventListener("change", function () {
    var k = this.value, sel = $("pb-nama"), daftar = (SISWA && SISWA[k]) || [];
    daftar.sort(function (a, b) { return a.localeCompare(b, "id"); });
    sel.innerHTML = '<option value="">' + (k ? "Pilih nama siswa" : "Pilih kelas dulu") + "</option>" + daftar.map(function (n) { return '<option value="' + esc(n) + '">' + esc(n) + "</option>"; }).join("");
    sel.disabled = !k;
    gambarPenerima(null);
  });
  $("pb-nama").addEventListener("change", function () { cekPenerima(); });

  function cekPenerima() {
    var k = $("pb-kelas").value, n = $("pb-nama").value, no = ++minta;
    if (!k || !n) { gambarPenerima(null); return; }
    $("pb-penerima").innerHTML = '<p class="muted" style="margin:0;font-size:14px">Memeriksa email wali kelas dan siswa…</p>';
    api("penerimaPembinaan", { kelas: k, nama: n }).then(function (d) {
      if (no !== minta) return;
      gambarPenerima(d.ok ? d : { wali: [], siswa: "" });
    }).catch(function (err) { if (err.message !== "auth" && no === minta) gambarPenerima({ wali: [], siswa: "" }); });
  }
  function gambarPenerima(d) {
    penerima = d;
    var box = $("pb-penerima");
    if (!d) { box.innerHTML = '<p class="muted" style="margin:0;font-size:14px">Pilih siswa dulu untuk melihat siapa yang akan diundang.</p>'; return; }
    var w = d.wali || [];
    box.innerHTML = '<div style="display:flex;flex-direction:column;gap:10px">' +
      (w.length
        ? '<label class="check"><input type="checkbox" id="pb-kirim-wali" checked> <span>Wali kelas ' + esc($("pb-kelas").value) + ": " + w.map(function (x) { return "<strong>" + esc(x.nama) + "</strong> (" + esc(x.email) + ")"; }).join(", ") + "</span></label>"
        : '<p class="rg-warnbox" style="margin:0">Kelas ini belum punya akun wali kelas yang aktif, jadi wali kelas tidak mendapat undangan kalender. Buat akunnya di menu Akun dan password.</p>') +
      '<label class="check"><input type="checkbox" id="pb-kirim-siswa" checked> <span>Siswa' + (d.siswa ? ": <strong>" + esc(d.siswa) + "</strong> (email akun Portal Siswa)" : "") + "</span></label>" +
      '<div class="field" id="pb-email-wrap"' + (d.siswa ? " hidden" : "") + '><label for="pb-email">Email Google siswa</label><input id="pb-email" type="email" autocapitalize="none" spellcheck="false" placeholder="mis. nama@gmail.com"><span class="hint">Siswa ini belum punya akun Portal Siswa. Isi email Google-nya agar pengingat masuk ke kalendernya; kosongkan bila tidak ada.</span></div>' +
      "</div>";
  }
  $("pb-penerima").addEventListener("change", function (e) {
    if (e.target.id === "pb-kirim-siswa" && penerima && !penerima.siswa) $("pb-email-wrap").hidden = !e.target.checked;
  });

  $("form-pembinaan").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = this, btn = f.querySelector("button[type=submit]"), bad = null;
    ["pb-kelas", "pb-nama", "pb-tugas", "pb-tenggat", "pb-jam"].forEach(function (id) {
      var el = $(id), kosong = !String(el.value || "").trim();
      el.setAttribute("aria-invalid", kosong ? "true" : "false");
      if (kosong && !bad) bad = el;
    });
    if (bad) { status("Isi kelas, nama siswa, tugas, dan tenggat.", "err"); bad.focus(); return; }
    var batas = new Date($("pb-tenggat").value + "T" + $("pb-jam").value);
    if (batas < new Date()) { status("Tenggat sudah lewat. Pilih tanggal dan jam yang akan datang.", "err"); $("pb-tenggat").focus(); return; }
    var cbW = $("pb-kirim-wali"), cbS = $("pb-kirim-siswa"), em = $("pb-email");
    var emailSiswa = em && !$("pb-email-wrap").hidden ? em.value.trim() : "";
    if (emailSiswa && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailSiswa)) { status("Email siswa belum benar.", "err"); em.focus(); return; }
    sibuk(btn, true, "Menyimpan dan mengirim…"); status("");
    api("simpanPembinaan", { data: { kelas: $("pb-kelas").value, nama: $("pb-nama").value, tugas: $("pb-tugas").value, keterangan: $("pb-ket").value,
      tenggat: $("pb-tenggat").value, jam: $("pb-jam").value, kirimWali: cbW ? cbW.checked : false, kirimSiswa: cbS ? cbS.checked : false, emailSiswa: emailSiswa } })
      .then(function (d) {
        if (!d.ok) { status(d.error, "err"); return; }
        var msg = "Tugas tersimpan (" + d.id + ").";
        if (d.kalender) msg += " Undangan Google Calendar terkirim ke " + d.undangan.length + " orang: " + d.undangan.join(", ") + ".";
        else msg += " " + (d.pesanKalender || "Undangan kalender tidak dikirim.") + " Tugas tetap tampil di Portal Siswa dan Portal Wali Kelas.";
        status(msg, d.kalender ? "ok" : "err");
        $("pb-tugas").value = ""; $("pb-ket").value = ""; $("pb-nama").value = ""; gambarPenerima(null);
        return muatDaftar();
      }).catch(function (err) { if (err.message !== "auth") status("Koneksi bermasalah. Coba lagi.", "err"); })
      .finally(function () { sibuk(btn, false); });
  });

  /* ---------- Daftar ---------- */
  function muatDaftar() {
    var box = $("pembinaan-list");
    if (!DATA.length) box.innerHTML = '<p class="muted">Memuat…</p>';
    return api("daftarPembinaan").then(function (d) {
      if (!d.ok) { box.innerHTML = '<p class="form-status err">' + esc(d.error) + "</p>"; return; }
      DATA = d.items || []; gambarDaftar();
    }).catch(function (err) { if (err.message !== "auth") box.innerHTML = '<p class="muted">Gagal memuat. Coba lagi.</p>'; });
  }
  function cocok(x) {
    if (filter === "aktif") return x.status === "Belum dikumpulkan";
    if (filter === "lewat") return x.terlambat;
    if (filter === "selesai") return x.status === "Sudah dikumpulkan";
    return true;
  }
  function gambarDaftar() {
    var lewat = DATA.filter(function (x) { return x.terlambat; }).length;
    var b = $("badge-pembinaan"); if (b) { b.hidden = !lewat; b.textContent = lewat; }
    var list = DATA.filter(cocok), box = $("pembinaan-list");
    if (!list.length) {
      box.innerHTML = '<div class="kosong"><strong>' + (filter === "aktif" ? "Tidak ada tugas yang menunggu dikumpulkan." : filter === "lewat" ? "Tidak ada tugas yang lewat tenggat." : filter === "selesai" ? "Belum ada tugas yang dikumpulkan." : "Belum ada tugas pembinaan.") +
        "</strong><span>Beri tugas lewat formulir di atas.</span></div>";
      return;
    }
    box.innerHTML = '<ul class="daftar-ajuan">' + list.map(function (x) {
      var sisa = sisaHari(x.tenggat), pill;
      if (x.status === "Sudah dikumpulkan") pill = '<span class="pill ok">Sudah dikumpulkan</span>';
      else if (x.status === "Dibatalkan") pill = '<span class="pill">Dibatalkan</span>';
      else if (x.terlambat) pill = '<span class="pill warn">Lewat tenggat</span>';
      else pill = '<span class="pill wait">' + (sisa === 0 ? "Tenggat hari ini" : sisa === 1 ? "Tenggat besok" : sisa + " hari lagi") + "</span>";
      var aksi = x.status === "Belum dikumpulkan"
        ? '<button type="button" class="btn-mini" data-pb="' + esc(x.id) + '" data-st="Sudah dikumpulkan">Tandai sudah dikumpulkan</button><button type="button" class="btn-mini" data-pb="' + esc(x.id) + '" data-st="Dibatalkan">Batalkan tugas</button>'
        : '<button type="button" class="btn-mini" data-pb="' + esc(x.id) + '" data-st="Belum dikumpulkan">Buka lagi</button>';
      return "<li><div class=\"ajuan-kepala\"><div><h3>" + esc(x.nama) + " · " + esc(x.kelas) + "</h3><p>" + esc(x.tugas) + "</p></div>" + pill + "</div>" +
        (x.keterangan ? '<p style="margin:0;font-size:14px;color:#3B4568">' + esc(x.keterangan) + "</p>" : "") +
        '<p class="muted" style="margin:0;font-size:14px">Tenggat ' + esc(tglPanjang(x.tenggat)) + (x.jam ? " pukul " + esc(x.jam) : "") +
        (x.dikumpulkan ? " · dikumpulkan " + esc(x.dikumpulkan) : "") + " · " + esc(x.id) + " · oleh " + esc(x.oleh) + "</p>" +
        '<p class="muted" style="margin:0;font-size:13px">' + (x.kalender ? "Pengingat kalender: " + esc(x.undangan) : x.undangan ? "Undangan kalender gagal dikirim ke: " + esc(x.undangan) : "Tanpa undangan kalender") + "</p>" +
        '<div class="tombol-baris">' + aksi + "</div></li>";
    }).join("") + "</ul>";
  }
  $("pb-filter").addEventListener("click", function (e) {
    var b = e.target.closest("[data-f]"); if (!b) return;
    filter = b.dataset.f;
    this.querySelectorAll("[data-f]").forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
    gambarDaftar();
  });
  $("pembinaan-muat").addEventListener("click", muatDaftar);
  $("pembinaan-list").addEventListener("click", function (e) {
    var b = e.target.closest("[data-pb]"); if (!b) return;
    var x = DATA.filter(function (y) { return y.id === b.dataset.pb; })[0], st = b.dataset.st;
    if (st === "Dibatalkan" && !confirm("Batalkan tugas pembinaan " + x.nama + "? Acara di Google Calendar wali kelas dan siswa ikut dihapus.")) return;
    sibuk(b, true, "Menyimpan…");
    api("statusPembinaan", { id: x.id, status: st }).then(function (d) {
      if (!d.ok) { alert(d.error); return; }
      if (d.pesan) alert(d.pesan);
      return muatDaftar();
    }).catch(function () {}).finally(function () { sibuk(b, false); });
  });

  window.BK_PANEL = window.BK_PANEL || {};
  window.BK_PANEL.pembinaan = function () {
    try { sesi = JSON.parse(sessionStorage.getItem(KEY) || "null"); } catch (e) { sesi = null; }
    if (!sesi || !URL_API) return;
    if (!dimulai) {
      dimulai = true;
      var t = new Date(); t.setDate(t.getDate() + 3);
      if (!$("pb-tenggat").value) $("pb-tenggat").value = isoHari(t);
      $("pb-tenggat").min = isoHari(new Date());
      muatSiswa(); muatDaftar();
    } else muatDaftar();
  };
  (window.BK_PANEL_RESET = window.BK_PANEL_RESET || []).push(function () {
    dimulai = false; SISWA = null; DATA = []; filter = "aktif"; penerima = null;
    $("pembinaan-list").innerHTML = ""; $("form-pembinaan").reset(); gambarPenerima(null); status("");
    $("pb-nama").disabled = true;
    var b = $("badge-pembinaan"); if (b) b.hidden = true;
  });
})();
