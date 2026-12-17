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
  var SELESAI = ["Sudah dikumpulkan", "Dibatalkan"];
  function cocok(x) {
    if (filter === "aktif") return SELESAI.indexOf(x.status) < 0;
    if (filter === "dicek") return x.status === "Menunggu dicek";
    if (filter === "lewat") return x.terlambat;
    if (filter === "selesai") return x.status === "Sudah dikumpulkan";
    return true;
  }
  function waktu(w) { return w ? tglPanjang(w.slice(0, 10)) + (w.length > 10 ? " pukul " + w.slice(11, 16) : "") : ""; }
  function tombol(x, st, label) { return '<button type="button" class="btn-mini" data-pb="' + esc(x.id) + '" data-st="' + st + '">' + label + "</button>"; }
  function gambarDaftar() {
    gambarBadge();
    var list = DATA.filter(cocok), box = $("pembinaan-list");
    if (!list.length) {
      box.innerHTML = '<div class="kosong"><strong>' + ({ aktif: "Semua tugas pembinaan sudah selesai.", dicek: "Tidak ada kiriman PDF yang menunggu dicek.", lewat: "Tidak ada tugas yang lewat tenggat.", selesai: "Belum ada tugas yang diterima." }[filter] || "Belum ada tugas pembinaan.") +
        "</strong><span>Beri tugas lewat formulir di atas.</span></div>";
      return;
    }
    box.innerHTML = '<ul class="daftar-ajuan">' + list.map(function (x) {
      var sisa = sisaHari(x.tenggat), pill, st = x.status;
      if (st === "Sudah dikumpulkan") pill = '<span class="pill ok">Sudah diterima</span>';
      else if (st === "Dibatalkan") pill = '<span class="pill">Dibatalkan</span>';
      else if (st === "Menunggu dicek") pill = '<span class="pill wait">Perlu dicek</span>';
      else if (st === "Perlu perbaikan") pill = '<span class="pill warn">' + (x.terlambat ? "Perbaikan lewat tenggat" : "Menunggu perbaikan") + "</span>";
      else if (x.terlambat) pill = '<span class="pill warn">Lewat tenggat</span>';
      else pill = '<span class="pill wait">' + (sisa < 0 ? "Lewat tenggat" : sisa === 0 ? "Tenggat hari ini" : sisa === 1 ? "Tenggat besok" : sisa + " hari lagi") + "</span>";
      var aksi = "";
      if (x.file) aksi += '<button type="button" class="btn-mini" data-lihat-pb="' + esc(x.id) + '">Lihat PDF</button>';
      if (st === "Menunggu dicek") aksi += tombol(x, "Sudah dikumpulkan", "Terima") + tombol(x, "Perlu perbaikan", "Minta perbaikan");
      if (st === "Belum dikumpulkan" || st === "Perlu perbaikan") aksi += tombol(x, "Sudah dikumpulkan", "Tandai sudah dikumpulkan (langsung)");
      if (SELESAI.indexOf(st) < 0) aksi += tombol(x, "Dibatalkan", "Batalkan tugas");
      else aksi += tombol(x, "Belum dikumpulkan", "Buka lagi");
      return "<li><div class=\"ajuan-kepala\"><div><h3>" + esc(x.nama) + " · " + esc(x.kelas) + "</h3><p>" + esc(x.tugas) + "</p></div>" + pill + "</div>" +
        (x.keterangan ? '<p style="margin:0;font-size:14px;color:#3A4A5E">' + esc(x.keterangan) + "</p>" : "") +
        (x.paket || x.tindakan || (x.lkpd && x.lkpd.length) ? '<details><summary style="cursor:pointer;font-weight:600">Tugas, tindakan, dan LKPD' + (x.recap ? " (dari RECAP)" : "") + '</summary>' +
          (x.paket ? '<p style="margin:8px 0 0;white-space:pre-wrap;font-size:14px;color:#3A4A5E"><strong>Tugas siswa</strong>\n' + esc(x.paket) + "</p>" : "") +
          (x.tindakan ? '<p style="margin:8px 0 0;white-space:pre-wrap;font-size:14px;color:#3A4A5E"><strong>Tindakan guru/wali kelas</strong>\n' + esc(x.tindakan) + "</p>" : "") + lkpdHtml(x.lkpd) + "</details>" : "") +
        (x.unggah ? '<p style="margin:0;font-size:14px;color:#1565C0">PDF diunggah siswa: <strong>' + esc(x.namaFile || "tugas.pdf") + "</strong> · " + esc(waktu(x.unggah)) +
          (x.unggahTerlambat ? ' <span style="color:#A1260D;font-weight:700">(setelah tenggat)</span>' : "") + "</p>" : "") +
        (x.catatan ? '<p style="margin:0;font-size:14px;color:#3A4A5E"><strong>Catatan untuk siswa:</strong> ' + esc(x.catatan) + "</p>" : "") +
        '<p class="muted" style="margin:0;font-size:14px">Tenggat ' + esc(tglPanjang(x.tenggat)) + (x.jam ? " pukul " + esc(x.jam) : "") +
        (x.dikumpulkan ? " · diterima, dikumpulkan " + esc(waktu(x.dikumpulkan)) : "") + " · " + esc(x.id) + " · oleh " + esc(x.oleh) + "</p>" +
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
  var urlPdf = null;
  $("pembinaan-list").addEventListener("click", function (e) {
    var l = e.target.closest("[data-lihat-pb]");
    if (l) {
      // Buka tab baru saat diklik (agar tidak diblokir browser), lalu isi setelah file datang.
      var w = window.open("", "_blank");
      sibuk(l, true, "Membuka…");
      api("lihatFilePembinaan", { id: l.dataset.lihatPb }).then(function (d) {
        if (!d.ok) { if (w) w.close(); alert(d.error); return; }
        var bin = atob(d.data), arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        if (urlPdf) URL.revokeObjectURL(urlPdf);
        urlPdf = URL.createObjectURL(new Blob([arr], { type: "application/pdf" }));
        if (w) w.location.href = urlPdf;
        else { var a = document.createElement("a"); a.href = urlPdf; a.download = d.nama; document.body.appendChild(a); a.click(); a.remove(); }
      }).catch(function (err) { if (w) w.close(); if (err.message !== "auth") alert("Gagal membuka. Coba lagi."); })
        .finally(function () { sibuk(l, false); });
      return;
    }
    var b = e.target.closest("[data-pb]"); if (!b) return;
    var x = DATA.filter(function (y) { return y.id === b.dataset.pb; })[0], st = b.dataset.st, catatan = "";
    if (st === "Dibatalkan" && !confirm("Batalkan tugas pembinaan " + x.nama + "? Acara di Google Calendar wali kelas dan siswa ikut dihapus.")) return;
    if (st === "Perlu perbaikan") {
      catatan = prompt("Apa yang perlu diperbaiki " + x.nama + "? Catatan ini tampil di Portal Siswa dan Portal Wali Kelas.", "");
      if (catatan === null) return;
      if (!catatan.trim()) { alert("Tulis catatan perbaikannya dulu."); return; }
    }
    sibuk(b, true, "Menyimpan…");
    api("statusPembinaan", { id: x.id, status: st, catatan: catatan }).then(function (d) {
      if (!d.ok) { alert(d.error); return; }
      if (d.pesan) alert(d.pesan);
      return muatDaftar();
    }).catch(function () {}).finally(function () { sibuk(b, false); });
  });

  /* ---------- Draf dari RECAP COUNSELING ---------- */
  var RECAP = [], recapPutus = 0, PAKET = null;
  function statusRecap(msg, type) { var el = $("recap-status"); el.textContent = msg || ""; el.className = "form-status" + (type ? " " + type : ""); }
  function muatRecap() {
    var box = $("recap-list");
    if (!RECAP.length) box.innerHTML = '<p class="muted">Memuat draf dari RECAP COUNSELING…</p>';
    return api("drafRecap").then(function (d) {
      if (!d.ok) { box.innerHTML = '<p class="form-status err">' + esc(d.error) + "</p>"; return; }
      RECAP = d.items || []; recapPutus = d.diputuskan || 0; gambarRecap(); gambarBadge();
    }).catch(function (err) { if (err.message !== "auth") box.innerHTML = '<p class="muted">Gagal memuat draf. Coba lagi.</p>'; });
  }
  function opsi(arr, pilih) { return arr.map(function (v) { return '<option' + (v === pilih ? " selected" : "") + ">" + esc(v) + "</option>"; }).join(""); }
  function lkpdHtml(arr) {
    if (!arr || !arr.length) return "";
    return '<p style="margin:8px 0 4px;font-weight:700">LKPD</p><ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:4px">' + arr.map(function (l) {
      return "<li>" + (l.url ? '<a href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.nama) + "</a>" : esc(l.nama)) + "</li>";
    }).join("") + "</ul>";
  }
  // Paket di Data Paket berbentuk "JUDUL BAGIAN:" lalu baris "• ...". Pecah jadi bagian + butir (butir kembar dibuang).
  function pecahPaket(teks) {
    var bagian = [], kini = null, ada = {};
    String(teks || "").split(/\n/).forEach(function (b) {
      b = b.trim(); if (!b) return;
      if (/^[•\-*]/.test(b)) {
        var isi = b.replace(/^[•\-*]\s*/, "").trim(); if (!isi || ada[isi]) return; ada[isi] = 1;
        if (!kini) { kini = { judul: "", butir: [] }; bagian.push(kini); }
        kini.butir.push(isi);
      } else { kini = { judul: b.replace(/:\s*$/, ""), butir: [] }; bagian.push(kini); }
    });
    return bagian.filter(function (g) { return g.butir.length; });
  }
  function pilihanPaket(x, i) {
    // Server sudah memetakan butir (LKPD + tindakan guru); bila belum ada, pecah teks paket di browser.
    var bagian = [], n = 0, pilB = (x.dipilih && x.dipilih.butir) || [], pilL = (x.dipilih && x.dipilih.lkpd) || [];
    if (x.butir && x.butir.length) x.butir.forEach(function (b) {
      var g = bagian[bagian.length - 1];
      if (!g || g.judul !== b.judul) { g = { judul: b.judul, butir: [] }; bagian.push(g); }
      g.butir.push(b);
    });
    else bagian = pecahPaket(x.paket).map(function (g) { return { judul: g.judul, butir: g.butir.map(function (t) { return { teks: t, lkpd: [], guru: false }; }) }; });
    var html = bagian.map(function (g) {
      return (g.judul ? '<p style="margin:10px 0 4px;font-size:13px;font-weight:700;letter-spacing:.02em;color:#5A6A7E">' + esc(g.judul) + "</p>" : "") +
        g.butir.map(function (b) { var id = "rc-b-" + i + "-" + (n++);
          return '<label class="check" for="' + id + '" style="align-items:flex-start;font-size:14px"><input type="checkbox" id="' + id + '" data-butir value="' + esc(b.teks) + '" data-guru="' + (b.guru ? 1 : 0) + '" data-lk="' + esc(JSON.stringify(b.lkpd || [])) + '"' + (pilB.indexOf(b.teks) >= 0 ? " checked" : "") + '> <span>' + esc(b.teks) +
            (b.guru ? ' <span class="pill" style="font-size:12px;padding:2px 8px;background:#EEF2F6;color:#3A4A5E">tindakan guru/wali kelas</span>' : "") +
            (b.lkpd && b.lkpd.length ? ' <span class="pill" style="font-size:12px;padding:2px 8px;background:#E3F0FC;color:#0D4A94">' + b.lkpd.length + " LKPD</span>" : "") + "</span></label>"; }).join("");
    }).join("");
    if (!html) html = '<p class="muted" style="margin:0">' + esc(x.paket || "Paket belum ada di Data Paket.") + "</p>";
    var lk = (x.lkpd || []).map(function (l, j) { var id = "rc-l-" + i + "-" + j;
      return '<label class="check" for="' + id + '" style="align-items:flex-start;font-size:14px"><input type="checkbox" id="' + id + '" data-lkpd value="' + esc(l.nama) + '"' + (pilL.indexOf(l.nama) >= 0 ? " checked" : "") + '> <span>' +
        (l.url ? '<a href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.nama) + "</a>" : esc(l.nama)) + "</span></label>"; }).join("");
    return '<div class="rc-pilih" style="display:flex;flex-direction:column;gap:6px;border:1px solid #D6EAFB;border-radius:14px;padding:12px 14px">' +
      '<p style="margin:0;font-weight:700">Pilih tugas dari paket' + (x.durasi ? " · " + esc(x.durasi) : "") + (x.pemantau ? " · dipantau " + esc(x.pemantau) : "") + "</p>" +
      '<div class="tombol-baris" style="margin:2px 0"><button type="button" class="btn-mini" data-rc-auto>Pilih otomatis</button><button type="button" class="btn-mini" data-rc-kosong>Kosongkan</button></div>' +
      '<p class="hint" style="margin:0;font-size:13px;color:#5A6A7E"><em>Pilih otomatis</em> mencentang tindakan guru/wali kelas dan tugas siswa yang punya LKPD (bila tidak ada, semua tugas siswa). Centang hanya butir yang memang dijalankan untuk siswa ini. LKPD pasangan butir ikut tercentang otomatis. Butir bertanda <em>tindakan guru/wali kelas</em> tidak ditampilkan ke siswa.</p>' + html +
      (lk ? '<p style="margin:10px 0 4px;font-size:13px;font-weight:700;color:#5A6A7E">LKPD</p>' + lk : "") +
      '<p class="hint rc-jumlah" style="margin:6px 0 0;font-size:13px;color:#5A6A7E">' + ringkasPilih(pilB.length, pilL.length) + "</p></div>";
  }
  function ringkasPilih(b, l) { return b || l ? b + " butir tugas dan " + l + " LKPD dipilih." : "Belum ada yang dipilih."; }
  function hitungPilihan(li) {
    var el = li.querySelector(".rc-jumlah");
    if (el) el.textContent = ringkasPilih(li.querySelectorAll("[data-butir]:checked").length, li.querySelectorAll("[data-lkpd]:checked").length);
  }
  function lkDari(c) { try { return JSON.parse(c.dataset.lk || "[]"); } catch (e) { return []; } }
  // Saran otomatis: semua tindakan guru/wali kelas + tugas siswa yang punya LKPD (bila tidak ada, semua tugas siswa),
  // ditambah LKPD pasangannya dan LKPD paket yang tidak terpasang ke butir mana pun.
  function autoPilih(w) {
    var bs = Array.prototype.slice.call(w.querySelectorAll("[data-butir]")), ls = w.querySelectorAll("[data-lkpd]");
    var siswa = bs.filter(function (c) { return c.dataset.guru !== "1"; });
    var berLk = siswa.filter(function (c) { return lkDari(c).length; });
    var pilih = bs.filter(function (c) { return c.dataset.guru === "1"; }).concat(berLk.length ? berLk : siswa);
    var dipakai = {}, terpasang = {};
    bs.forEach(function (c) { lkDari(c).forEach(function (n) { terpasang[n] = 1; }); c.checked = pilih.indexOf(c) >= 0; if (c.checked) lkDari(c).forEach(function (n) { dipakai[n] = 1; }); });
    ls.forEach(function (c) { c.checked = !!dipakai[c.value] || !terpasang[c.value]; });
    hitungPilihan(w);
  }
  function kosongkan(w) { w.querySelectorAll("[data-butir],[data-lkpd]").forEach(function (c) { c.checked = false; }); hitungPilihan(w); }
  function gambarRecap() {
    var box = $("recap-list");
    if (!RECAP.length) {
      box.innerHTML = '<div class="kosong"><strong>Tidak ada draf yang menunggu keputusan.</strong><span>' + (recapPutus ? recapPutus + " draf sudah diputuskan. " : "") + "Draf baru muncul otomatis setiap ada kasus pelanggaran di RECAP COUNSELING.</span></div>";
      return;
    }
    box.innerHTML = '<p class="muted" style="margin:0 0 8px">' + RECAP.length + " draf menunggu keputusan" + (recapPutus ? " · " + recapPutus + " sudah diputuskan" : "") + ".</p>" +
      '<div class="materi-penting" style="margin:0 0 16px;display:flex;flex-direction:column;gap:10px"><strong>Putuskan sekaligus</strong>' +
      '<div class="g3f"><div class="field"><label for="rc-massal-tg">Tenggat untuk draf yang tenggatnya kosong</label><input id="rc-massal-tg" type="date" min="' + isoHari(new Date()) + '"><span class="hint">Dipakai hanya bila kolom Tenggat di draf masih kosong (misalnya usulan sudah lewat).</span></div>' +
      '<div class="field" style="grid-column:span 2"><label for="rc-massal-al">Alasan (wajib untuk Tolak semua)</label><input id="rc-massal-al" type="text" maxlength="500" placeholder="mis. Kasus sudah ditangani langsung bersama orang tua"></div></div>' +
      '<p class="hint" style="margin:0">Setujui semua memakai isian di tiap draf. Draf yang namanya belum dipilih, belum ada tugas/LKPD yang dicentang, tenggatnya kosong, atau tingkatnya diubah tanpa alasan dilewati dan tetap di daftar.</p>' +
      '<div class="tombol-baris"><button type="button" class="btn-line" id="rc-auto-semua">Pilih otomatis untuk draf yang belum dipilih</button></div>' +
      '<div class="tombol-baris"><button type="button" class="btn-solid" id="rc-setujui-semua">Setujui dan kirim semua (' + RECAP.length + ')</button><button type="button" class="btn-line" id="rc-tolak-semua">Tolak semua (' + RECAP.length + ")</button></div>" +
      '<p class="form-status" id="rc-massal-status" role="status" aria-live="polite"></p></div><ul class="daftar-ajuan">' + RECAP.map(function (x, i) {
      var namaPilih = x.namaWeb
        ? '<input type="hidden" data-r="nama" value="' + esc(x.namaWeb) + '">'
        : '<div class="field"><label for="rc-nama-' + i + '">Nama di Data siswa</label><select id="rc-nama-' + i + '" data-r="nama"><option value="">Pilih nama</option>' +
          (x.calon.length ? opsi(x.calon) : "") + (x.semua.length ? opsi(x.semua) : "") + '</select><span class="hint">Di RECAP tertulis “' + esc(x.nama) + "”. Pilih nama resminya agar tugas sampai ke akun yang benar.</span></div>";
      var tenggatAwal = x.usulLewat ? "" : x.tenggatUsul;
      var usulTeks = x.tenggatUsul ? "Usulan " + tglPanjang(x.tenggatUsul) + (x.usulLewat ? " (sudah lewat; isi tanggal baru)" : "") : "Paket ini tanpa tenggat usulan; isi sendiri";
      return '<li class="rc-wadah" data-recap="' + esc(x.id) + '"><div class="ajuan-kepala"><div><h3>' + esc(x.namaWeb || x.nama) + " · " + esc(x.kelas) + "</h3><p>" + esc(x.jenis) + " (" + esc(x.kode) + ")" +
        (x.baris === "Pelanggaran lain" ? " · pelanggaran lain" : "") + (x.ke ? " · kejadian ke-" + esc(x.ke) : "") + (x.tanggal ? " · " + esc(/^\d{4}-/.test(x.tanggal) ? tglPanjang(x.tanggal) : x.tanggal) : "") +
        '</p></div><span class="pill wait">' + (x.web ? "Dibuat di web · " : "Usulan ") + esc(x.tingkatUsul || "-") + "</span></div>" +
        (x.catatan ? (x.web ? '<p class="muted" style="margin:0;font-size:13px">' + esc(x.catatan) + "</p>" : '<p class="rg-warnbox" style="margin:0">' + esc(x.catatan) + "</p>") : "") + namaPilih +
        '<div class="g3f"><div class="field"><label for="rc-tk-' + i + '">Tingkat</label><select id="rc-tk-' + i + '" data-r="tingkat">' + opsi(["Ringan", "Sedang", "Berat"], x.tingkat) + "</select></div>" +
        '<div class="field"><label for="rc-tg-' + i + '">Tenggat</label><input id="rc-tg-' + i + '" type="date" data-r="tenggat" value="' + esc(tenggatAwal) + '" min="' + isoHari(new Date()) + '"><span class="hint">' + esc(usulTeks) + "</span></div>" +
        '<div class="field"><label for="rc-jam-' + i + '">Jam</label><input id="rc-jam-' + i + '" type="time" data-r="jam" value="14:00"></div></div>' +
        pilihanPaket(x, i) +
        '<div class="field"><label for="rc-al-' + i + '">Alasan (wajib bila tingkat/tenggat diubah atau draf ditolak)</label><textarea id="rc-al-' + i + '" data-r="alasan" rows="2" maxlength="500"></textarea></div>' +
        '<div class="tombol-baris"><button type="button" class="btn-solid" data-recap-aksi="setujui">Setujui dan kirim</button><button type="button" class="btn-line" data-recap-aksi="tolak">Tolak</button></div></li>';
    }).join("") + "</ul>";
  }
  $("recap-muat").addEventListener("click", muatRecap);
  function saatCentang(e) {
    var li = e.target.closest(".rc-wadah"); if (!li) return;
    if (e.target.matches("[data-butir]")) {
      var pas = []; try { pas = JSON.parse(e.target.dataset.lk || "[]"); } catch (er) {}
      if (!pas.length && e.target.checked) { // cadangan bila peta belum ada: cocokkan nama LKPD di teks butir
        var teks = e.target.value.toLowerCase();
        li.querySelectorAll("[data-lkpd]").forEach(function (c) { var nm = c.value.replace(/\s*\(L-\d+\)\s*$/, "").toLowerCase(); if (nm.length > 5 && teks.indexOf(nm) >= 0) c.checked = true; });
      }
      li.querySelectorAll("[data-lkpd]").forEach(function (c) {
        if (pas.indexOf(c.value) < 0) return;
        if (e.target.checked) c.checked = true;
        else { // lepas LKPD bila tidak ada butir tercentang lain yang memakainya
          var dipakai = Array.prototype.some.call(li.querySelectorAll("[data-butir]:checked"), function (o) { try { return JSON.parse(o.dataset.lk || "[]").indexOf(c.value) >= 0; } catch (er) { return false; } });
          if (!dipakai) c.checked = false;
        }
      });
    }
    if (e.target.matches("[data-butir],[data-lkpd]")) hitungPilihan(li);
  }
  $("recap-list").addEventListener("change", saatCentang);
  $("recap-baru").addEventListener("change", saatCentang);

  /* ---------- Buat draf baru ---------- */
  function muatPaket() {
    if (PAKET) return Promise.resolve(PAKET);
    return api("paketRecap").then(function (d) { if (!d.ok) throw new Error(d.error); PAKET = d.items || []; return PAKET; });
  }
  function bukaDrafBaru() {
    var box = $("recap-baru");
    if (!box.hidden) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = '<p class="muted">Memuat Data Paket dari RECAP…</p>';
    Promise.all([muatPaket(), SISWA ? Promise.resolve() : muatSiswa()]).then(function () { gambarDrafBaru(); })
      .catch(function (err) { if (err.message !== "auth") box.innerHTML = '<p class="form-status err">' + esc(err.message || "Gagal memuat Data Paket.") + "</p>"; });
  }
  function gambarDrafBaru() {
    var box = $("recap-baru"), bidang = {}, kodeAda = {};
    PAKET.forEach(function (p) { if (kodeAda[p.kode]) return; kodeAda[p.kode] = 1; (bidang[p.bidang || "Lainnya"] = bidang[p.bidang || "Lainnya"] || []).push(p); });
    var kelas = Object.keys(SISWA || {}).sort(urutKelas);
    box.innerHTML = '<div class="materi-penting rc-wadah" data-rc-baru style="margin:12px 0 16px;display:flex;flex-direction:column;gap:10px">' +
      '<strong>Buat draf baru</strong><p class="hint" style="margin:0">Untuk kasus yang belum tercatat di tab kelas RECAP. Draf masuk ke tab "Tugas Pembinaan" di RECAP dan tetap menunggu Setujui atau Tolak.</p>' +
      '<div class="g3f"><div class="field"><label for="rb-kelas">Kelas</label><select id="rb-kelas"><option value="">Pilih kelas</option>' + kelas.map(function (k) { return "<option>" + esc(k) + "</option>"; }).join("") + "</select></div>" +
      '<div class="field"><label for="rb-nama">Nama siswa</label><select id="rb-nama" disabled><option value="">Pilih kelas dulu</option></select></div>' +
      '<div class="field"><label for="rb-tgl">Tanggal kejadian</label><input id="rb-tgl" type="date" value="' + isoHari(new Date()) + '" max="' + isoHari(new Date()) + '"></div></div>' +
      '<div class="g3f"><div class="field" style="grid-column:span 2"><label for="rb-kode">Pelanggaran</label><select id="rb-kode"><option value="">Pilih pelanggaran</option>' +
      Object.keys(bidang).sort().map(function (b) { return '<optgroup label="' + esc(b) + '">' + bidang[b].map(function (p) { return '<option value="' + esc(p.kode) + '">' + esc(p.jenis) + " (" + esc(p.kode) + ")</option>"; }).join("") + "</optgroup>"; }).join("") + "</select></div>" +
      '<div class="field"><label for="rb-tk">Tingkat</label><select id="rb-tk" disabled><option value="">Pilih pelanggaran dulu</option></select></div></div>' +
      '<p class="hint" id="rb-ciri" style="margin:0"></p><div id="rb-paket"></div>' +
      '<div class="field"><label for="rb-cat">Catatan (opsional)</label><input id="rb-cat" type="text" maxlength="300" placeholder="mis. Dilaporkan wali kelas lewat WhatsApp"></div>' +
      '<div class="tombol-baris"><button type="button" class="btn-solid" id="rb-simpan">Simpan sebagai draf</button><button type="button" class="btn-line" id="rb-batal">Batal</button></div>' +
      '<p class="form-status" id="rb-status" role="status" aria-live="polite"></p></div>';
  }
  function paketTerpilih() {
    var k = ($("rb-kode") || {}).value, t = ($("rb-tk") || {}).value;
    return (PAKET || []).filter(function (p) { return p.kode === k && p.tingkat === t; })[0] || null;
  }
  function gambarPaketBaru() {
    var p = paketTerpilih();
    $("rb-ciri").textContent = p && p.ciri ? "Ciri tingkat " + p.tingkat + ": " + p.ciri : "";
    $("rb-paket").innerHTML = p ? pilihanPaket(p, "baru") : "";
    if (p) autoPilih($("recap-baru").querySelector("[data-rc-baru]"));
  }
  $("recap-baru-buka").addEventListener("click", bukaDrafBaru);
  $("recap-baru").addEventListener("change", function (e) {
    if (e.target.id === "rb-kelas") {
      var daftar = ((SISWA && SISWA[e.target.value]) || []).slice().sort(function (a, b) { return a.localeCompare(b, "id"); }), sel = $("rb-nama");
      sel.innerHTML = '<option value="">' + (e.target.value ? "Pilih nama siswa" : "Pilih kelas dulu") + "</option>" + daftar.map(function (n) { return '<option value="' + esc(n) + '">' + esc(n) + "</option>"; }).join("");
      sel.disabled = !e.target.value;
    } else if (e.target.id === "rb-kode") {
      var tk = (PAKET || []).filter(function (p) { return p.kode === e.target.value; }).map(function (p) { return p.tingkat; }), s2 = $("rb-tk");
      s2.innerHTML = tk.length ? opsi(tk, tk[0]) : '<option value="">Pilih pelanggaran dulu</option>'; s2.disabled = !tk.length;
      gambarPaketBaru();
    } else if (e.target.id === "rb-tk") gambarPaketBaru();
  });
  $("recap-baru").addEventListener("click", function (e) {
    var w = $("recap-baru").querySelector("[data-rc-baru]"); if (!w) return;
    if (e.target.closest("[data-rc-auto]")) autoPilih(w);
    else if (e.target.closest("[data-rc-kosong]")) kosongkan(w);
    else if (e.target.id === "rb-batal") { $("recap-baru").hidden = true; }
    else if (e.target.id === "rb-simpan") simpanDrafBaru(e.target, w);
  });
  function simpanDrafBaru(btn, w) {
    var st = $("rb-status"), salah = function (msg, id) { st.textContent = msg; st.className = "form-status err"; if (id) $(id).focus(); };
    var data = { kelas: $("rb-kelas").value, nama: $("rb-nama").value, tanggal: $("rb-tgl").value, kode: $("rb-kode").value, tingkat: $("rb-tk").value,
      catatan: $("rb-cat").value.trim(), butir: pilihan(w, "butir"), lkpd: pilihan(w, "lkpd") };
    if (!data.kelas) return salah("Pilih kelas.", "rb-kelas");
    if (!data.nama) return salah("Pilih nama siswa.", "rb-nama");
    if (!data.tanggal) return salah("Isi tanggal kejadian.", "rb-tgl");
    if (!data.kode) return salah("Pilih pelanggaran.", "rb-kode");
    if (!paketTerpilih()) return salah("Pilih tingkat.", "rb-tk");
    sibuk(btn, true, "Menyimpan…"); st.textContent = ""; st.className = "form-status";
    api("buatDrafRecap", { data: data }).then(function (d) {
      if (!d.ok) return salah(d.error);
      $("recap-baru").hidden = true;
      statusRecap("Draf " + data.nama + " dibuat dan tercatat di RECAP. Periksa lalu setujui di daftar bawah.", "ok");
      muatRecap();
    }).catch(function (err) { if (err.message !== "auth") salah("Koneksi bermasalah. Coba lagi."); })
      .finally(function () { sibuk(btn, false); });
  }

  // Putuskan semua draf yang tampil, satu per satu (tiap persetujuan mengirim undangan kalender sendiri).
  function dataKartu(li, x, aksi, alasanMassal, tgMassal) {
    var ambil = function (k) { var el = li.querySelector('[data-r="' + k + '"]'); return el ? String(el.value || "").trim() : ""; };
    var d = { id: x.id, aksi: aksi, nama: ambil("nama"), tingkat: ambil("tingkat"), tenggat: ambil("tenggat") || tgMassal || "", jam: ambil("jam"), alasan: ambil("alasan") || alasanMassal || "", butir: pilihan(li, "butir"), lkpd: pilihan(li, "lkpd") };
    if (aksi === "tolak") return d.alasan ? { d: d } : { err: "alasan kosong" };
    if (!d.nama) return { err: "nama belum dipilih" };
    if (!d.butir.length && !d.lkpd.length) return { err: "tugas belum dipilih" };
    if (!d.tenggat) return { err: "tenggat kosong" };
    if (new Date(d.tenggat + "T" + (d.jam || "14:00")) < new Date()) return { err: "tenggat sudah lewat" };
    var beda = d.tingkat !== x.tingkatUsul || (x.tenggatUsul && !x.usulLewat && d.tenggat !== x.tenggatUsul);
    if (beda && !d.alasan) return { err: "perlu alasan" };
    return { d: d };
  }
  function putuskanSemua(aksi) {
    var alasan = ($("rc-massal-al") || {}).value || "", tg = ($("rc-massal-tg") || {}).value || "", st = $("rc-massal-status");
    alasan = alasan.trim();
    if (aksi === "tolak" && !alasan) { st.textContent = "Tulis alasan dulu untuk Tolak semua."; st.className = "form-status err"; $("rc-massal-al").focus(); return; }
    var antre = [], lewati = {};
    RECAP.forEach(function (x) {
      var li = $("recap-list").querySelector('[data-recap="' + (window.CSS && CSS.escape ? CSS.escape(x.id) : x.id) + '"]'); if (!li) return;
      var h = dataKartu(li, x, aksi, alasan, tg);
      if (h.err) lewati[h.err] = (lewati[h.err] || 0) + 1; else antre.push({ x: x, d: h.d });
    });
    if (!antre.length) { st.textContent = "Tidak ada draf yang siap diproses. " + ringkasLewati(lewati); st.className = "form-status err"; return; }
    var tanya = aksi === "tolak" ? "Tolak " + antre.length + " draf dengan alasan: \"" + alasan + "\"?"
      : "Setujui dan kirim " + antre.length + " tugas? Siswa dan wali kelas masing-masing mendapat undangan Google Calendar.";
    if (!confirm(tanya + (Object.keys(lewati).length ? "\n\nDilewati: " + ringkasLewati(lewati) : ""))) return;
    var tombol = $("recap-list").querySelectorAll("button"); tombol.forEach(function (b) { b.disabled = true; });
    var ok = 0, gagal = [], i = 0;
    st.className = "form-status";
    function lanjut() {
      if (i >= antre.length) {
        st.textContent = (aksi === "tolak" ? ok + " draf ditolak." : ok + " tugas dikirim.") + " Semua tercatat di RECAP." +
          (gagal.length ? " Gagal: " + gagal.join("; ") + "." : "") + (Object.keys(lewati).length ? " Dilewati: " + ringkasLewati(lewati) + "." : "");
        st.className = "form-status " + (gagal.length ? "err" : "ok");
        var simpan = st.textContent;
        muatRecap().then(function () { var s2 = $("rc-massal-status"); if (s2) { s2.textContent = simpan; s2.className = "form-status " + (gagal.length ? "err" : "ok"); } });
        if (aksi !== "tolak" && ok) muatDaftar();
        return;
      }
      var a = antre[i++];
      st.textContent = (aksi === "tolak" ? "Menolak" : "Mengirim") + " " + i + " dari " + antre.length + ": " + (a.d.nama || a.x.nama) + "…";
      api("putuskanRecap", { data: a.d }).then(function (d) {
        if (d.ok) ok++; else gagal.push((a.d.nama || a.x.nama) + " (" + d.error + ")");
      }).catch(function (err) { if (err.message === "auth") throw err; gagal.push((a.d.nama || a.x.nama) + " (koneksi)"); }).then(lanjut);
    }
    lanjut();
  }
  function pilihan(li, jenis) { return Array.prototype.map.call(li.querySelectorAll("[data-" + jenis + "]:checked"), function (c) { return c.value; }); }
  function ringkasLewati(l) { return Object.keys(l).map(function (k) { return l[k] + " " + k; }).join(", "); }
  $("recap-list").addEventListener("click", function (e) {
    if (e.target.id === "rc-auto-semua") {
      var n = 0;
      $("recap-list").querySelectorAll("[data-recap]").forEach(function (li) { if (!li.querySelector("[data-butir]:checked,[data-lkpd]:checked")) { autoPilih(li); n++; } });
      var st = $("rc-massal-status"); st.textContent = n ? n + " draf diisi pilihan otomatis. Periksa sebelum menyetujui." : "Semua draf sudah punya pilihan."; st.className = "form-status ok";
    }
    else if (e.target.closest("[data-rc-auto]")) autoPilih(e.target.closest(".rc-wadah"));
    else if (e.target.closest("[data-rc-kosong]")) kosongkan(e.target.closest(".rc-wadah"));
    else if (e.target.id === "rc-setujui-semua") putuskanSemua("setujui");
    else if (e.target.id === "rc-tolak-semua") putuskanSemua("tolak");
  });
  $("recap-list").addEventListener("click", function (e) {
    var b = e.target.closest("[data-recap-aksi]"); if (!b) return;
    var li = b.closest("[data-recap]"), id = li.dataset.recap, x = RECAP.filter(function (y) { return y.id === id; })[0];
    var ambil = function (k) { var el = li.querySelector('[data-r="' + k + '"]'); return el ? String(el.value || "").trim() : ""; };
    var aksi = b.dataset.recapAksi, data = { id: id, aksi: aksi, nama: ambil("nama"), tingkat: ambil("tingkat"), tenggat: ambil("tenggat"), jam: ambil("jam"), alasan: ambil("alasan"), butir: pilihan(li, "butir"), lkpd: pilihan(li, "lkpd") };
    var fokus = function (k) { var el = li.querySelector('[data-r="' + k + '"]'); if (el) { el.setAttribute("aria-invalid", "true"); el.focus(); } };
    if (aksi === "tolak") {
      if (!data.alasan) { statusRecap("Tulis alasan penolakan untuk " + x.nama + ".", "err"); fokus("alasan"); return; }
    } else {
      if (!data.nama) { statusRecap("Pilih nama siswa yang sesuai Data siswa.", "err"); fokus("nama"); return; }
      if (!data.butir.length && !data.lkpd.length) { statusRecap("Pilih minimal satu butir tugas atau LKPD untuk " + x.nama + ".", "err"); var c1 = li.querySelector("[data-butir],[data-lkpd]"); if (c1) c1.focus(); return; }
      if (!data.tenggat) { statusRecap("Isi tenggat untuk " + x.nama + ".", "err"); fokus("tenggat"); return; }
      if (new Date(data.tenggat + "T" + (data.jam || "14:00")) < new Date()) { statusRecap("Tenggat sudah lewat. Pilih tanggal yang akan datang.", "err"); fokus("tenggat"); return; }
      var beda = data.tingkat !== x.tingkatUsul || (x.tenggatUsul && !x.usulLewat && data.tenggat !== x.tenggatUsul);
      if (beda && !data.alasan) { statusRecap("Tulis alasan karena tingkat atau tenggat berbeda dari usulan.", "err"); fokus("alasan"); return; }
    }
    li.querySelectorAll("button").forEach(function (y) { y.disabled = true; });
    sibuk(b, true, aksi === "tolak" ? "Menolak…" : "Mengirim…"); statusRecap("");
    api("putuskanRecap", { data: data }).then(function (d) {
      if (!d.ok) { statusRecap(d.error, "err"); return; }
      var msg = aksi === "tolak" ? "Draf " + x.nama + " ditolak dan tercatat di RECAP." :
        "Tugas " + (data.nama || x.nama) + " dikirim (" + d.id + ") dan tercatat di RECAP." + (d.kalender ? " Undangan kalender ke " + d.undangan.length + " orang." : " " + (d.pesanKalender || ""));
      if (d.pesanRecap) msg += " " + d.pesanRecap;
      statusRecap(msg, d.pesanRecap ? "err" : "ok");
      RECAP = RECAP.filter(function (y) { return y.id !== id; }); recapPutus++; gambarRecap(); gambarBadge();
      if (aksi !== "tolak") muatDaftar();
    }).catch(function (err) { if (err.message !== "auth") statusRecap("Koneksi bermasalah. Coba lagi.", "err"); })
      .finally(function () { sibuk(b, false); li.querySelectorAll("button").forEach(function (y) { y.disabled = false; }); });
  });
  function gambarBadge() {
    var perlu = DATA.filter(function (x) { return x.terlambat || x.status === "Menunggu dicek"; }).length + RECAP.length;
    var b = $("badge-pembinaan"); if (b) { b.hidden = !perlu; b.textContent = perlu; }
  }

  window.BK_PANEL = window.BK_PANEL || {};
  window.BK_PANEL.pembinaan = function () {
    try { sesi = JSON.parse(sessionStorage.getItem(KEY) || "null"); } catch (e) { sesi = null; }
    if (!sesi || !URL_API) return;
    if (!dimulai) {
      dimulai = true;
      var t = new Date(); t.setDate(t.getDate() + 3);
      if (!$("pb-tenggat").value) $("pb-tenggat").value = isoHari(t);
      $("pb-tenggat").min = isoHari(new Date());
      muatSiswa(); muatDaftar(); muatRecap();
    } else { muatDaftar(); muatRecap(); }
  };
  (window.BK_PANEL_RESET = window.BK_PANEL_RESET || []).push(function () {
    dimulai = false; SISWA = null; DATA = []; RECAP = []; recapPutus = 0; PAKET = null;
    $("recap-baru").hidden = true; $("recap-baru").innerHTML = ""; filter = "aktif"; penerima = null;
    $("recap-list").innerHTML = ""; statusRecap("");
    $("pembinaan-list").innerHTML = ""; $("form-pembinaan").reset(); gambarPenerima(null); status("");
    $("pb-nama").disabled = true;
    var b = $("badge-pembinaan"); if (b) b.hidden = true;
  });
})();
