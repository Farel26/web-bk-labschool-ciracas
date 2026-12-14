(function () {
  "use strict";
  var URL_API = ((window.BK_CONFIG || {}).SCRIPT_URL || "").trim();
  var KEY = "bk_guru_sesi";
  var sesi = null;
  var WAKASEK = "Drs. Dedi Hadi Rizki";

  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  var BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  var tglPanjang = function (iso) {
    var p = String(iso || "").split("-");
    return p.length === 3 ? +p[2] + " " + BULAN[+p[1] - 1] + " " + p[0] : iso;
  };
  var bulanLabel = function (ym) { var p = String(ym).split("-"); return p.length === 2 ? BULAN[+p[1] - 1].slice(0, 3) + " " + p[0] : ym; };
  var isoLokal = function (d) {
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
  };
  var hariIni = function () { return isoLokal(new Date()); };

  function simpanSesi(s) { sesi = s; try { s ? sessionStorage.setItem(KEY, JSON.stringify(s)) : sessionStorage.removeItem(KEY); } catch (e) {} }
  function bacaSesi() { try { return JSON.parse(sessionStorage.getItem(KEY) || "null"); } catch (e) { return null; } }

  function api(action, extra) {
    var body = { action: action };
    if (sesi && sesi.token) body.token = sesi.token;
    for (var k in extra || {}) body[k] = extra[k];
    return fetch(URL_API, { method: "POST", body: JSON.stringify(body) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d && d.auth === false) { keluar(d.error); throw new Error("auth"); }
        return d;
      });
  }
  var gagalKoneksi = function (el, teks) {
    return function (err) { if (err.message !== "auth") status(el, teks || "Koneksi bermasalah. Coba lagi.", "err"); };
  };

  function status(el, msg, type) { el.textContent = msg || ""; el.className = "form-status" + (type ? " " + type : ""); }

  function tandaiWajib(form) {
    var bad = null;
    form.querySelectorAll("[required]").forEach(function (f) {
      if (f.offsetParent === null && f.type !== "checkbox") return;
      var kosong = f.type === "checkbox" ? !f.checked : !String(f.value || "").trim();
      f.setAttribute("aria-invalid", kosong ? "true" : "false");
      if (kosong && !bad) bad = f;
      f.addEventListener("input", function () { f.setAttribute("aria-invalid", "false"); }, { once: true });
      f.addEventListener("change", function () { f.setAttribute("aria-invalid", "false"); }, { once: true });
    });
    return bad;
  }

  function sibuk(btn, on, teks) {
    if (!btn) return;
    if (on) { btn.dataset.label = btn.textContent; btn.textContent = teks || "Memproses…"; btn.disabled = true; }
    else { btn.textContent = btn.dataset.label || btn.textContent; btn.disabled = false; }
  }

  /* ---------- Tampilan umum ---------- */
  // Butir pelanggaran dan poinnya (tab KatalogPoin di Sheet) untuk formulir Laporan kejadian.
  var KATALOG = {};
  function muatKatalogPoin() {
    var sel = $("k-poin");
    if (sel.options.length > 1) return;
    api("katalogPoin").then(function (d) {
      if (!d.ok || sel.options.length > 1) return;
      var grup = {};
      d.items.forEach(function (x) {
        KATALOG[x.kode] = x;
        var label = (x.aspek ? x.aspek + " · " : "") + (x.kelompok || "Lainnya");
        var g = grup[label] || (grup[label] = document.createElement("optgroup"));
        if (!g.label) { g.label = label; sel.appendChild(g); }
        var nama = x.nama.length > 90 ? x.nama.slice(0, 88).replace(/\s+\S*$/, "") + "…" : x.nama;
        var o = document.createElement("option"); o.value = x.kode;
        o.textContent = x.kode + " · " + nama + " (" + x.poin + " poin" + (x.kategori ? ", " + x.kategori : "") + ")";
        o.title = x.nama; g.appendChild(o);
      });
    }).catch(function () {});
  }
  function infoButirPoin() {
    var x = KATALOG[$("k-poin").value], box = $("k-poin-info");
    if (!x) { box.hidden = true; box.innerHTML = ""; return; }
    box.innerHTML = "<strong>" + esc(x.kode) + " · " + x.poin + " poin" + (x.kategori ? " · " + esc(x.kategori) : "") + "</strong><br>" + esc(x.nama) +
      (x.sanksi ? "<br><strong>Bentuk sanksi:</strong> " + esc(x.sanksi) : "") +
      (x.tindak ? "<br><strong>Pembinaan/tindak lanjut:</strong> " + esc(x.tindak) : "") +
      (x.keterangan ? "<br><strong>Keterangan:</strong> " + esc(x.keterangan) : "");
    box.hidden = false;
  }
  $("k-poin").addEventListener("change", infoButirPoin);

  function tampilDashboard() {
    $("panel-login").hidden = true;
    $("panel-dash").hidden = false;
    $("nama-guru").textContent = sesi.nama;
    var sel = $("k-kategori");
    if (sel.options.length <= 1 && sesi.kategori) {
      sesi.kategori.forEach(function (k) { var o = document.createElement("option"); o.textContent = k; sel.appendChild(o); });
    }
    ["k-tanggal", "p-tanggal", "sl-tanggal", "j-tanggal"].forEach(function (id) { if (!$(id).value) $(id).value = hariIni(); });
    muatKatalogPoin();
    var awal = (location.hash || "").replace("#", "");
    pilihTab(awal && document.getElementById("tab-" + awal) && document.getElementById("t-" + awal) ? awal : "dasbor");
    muatNamaSiswa();
    muatPantau(true);
    muatChatDaftar(true); muatCheckin(true);
  }

  function keluar(pesan) {
    if (sesi && sesi.token && !pesan) api("logout").catch(function () {});
    simpanSesi(null);
    $("panel-dash").hidden = true;
    $("panel-login").hidden = false;
    $("form-login").reset();
    $("inbox-list").innerHTML = ""; $("profil-hasil").innerHTML = ""; $("statistik-isi").innerHTML = "";
    $("jurnal-list").innerHTML = ""; $("wali-list").innerHTML = ""; $("akun-siswa-list").innerHTML = "";
    $("wali-sandi").hidden = true; $("siswa-sandi").hidden = true; dimuat = {};
    chatGuruBerhenti(); cg.akun = ""; $("chat-isi-guru").innerHTML = ""; $("chat-daftar").innerHTML = "";
    $("checkin-list").innerHTML = ""; $("hasil-list").innerHTML = ""; $("formulir-list").innerHTML = "";
    (window.BK_PANEL_RESET || []).forEach(function (f) { try { f(); } catch (e) {} });
    status($("login-status"), pesan || "", pesan ? "err" : "");
    $("l-user").focus();
  }

  var dimuat = {};
  function pilihTab(nama) {
    document.querySelectorAll(".dash-tab").forEach(function (b) {
      var on = b.dataset.tab === nama;
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.tabIndex = on ? 0 : -1;
    });
    document.querySelectorAll(".dash-panel").forEach(function (p) { p.hidden = p.id !== "tab-" + nama; });
    if (nama === "inbox") muatInbox();
    if (nama === "riwayat") muatRiwayat();
    if (nama === "statistik" && !dimuat.statistik) muatStatistik();
    if (nama === "akun") { muatBackup(); muatAkunWali(); if (!dimuat.akunSiswa) muatAkunSiswa(); }
    if (nama === "jurnal" && !dimuat.jurnal) muatJurnal();
    if (nama === "chat") { muatChatDaftar(); chatGuruJadwal(); } else chatGuruBerhenti();
    if (nama === "checkin") muatCheckin();
    if (nama === "hasil" && !dimuat.hasil) muatHasil();
    if (nama === "formulir" && !dimuat.formulir) muatFormulir();
    if (nama === "pantau") muatPantau();
    if (nama === "minat" && !dimuat.minat) muatMinat();
    if (nama === "scan" && !dimuat.scan) muatScan();
    if (nama === "scan" && !dimuat.nomor) muatNomor();
    if (window.BK_PANEL && window.BK_PANEL[nama]) window.BK_PANEL[nama]();
    try { history.replaceState(null, "", "#" + nama); } catch (e) {}
  }
  window.addEventListener("hashchange", function () {
    var h = (location.hash || "").replace("#", "");
    if (!$("panel-dash").hidden && h && document.getElementById("tab-" + h) && document.getElementById("t-" + h)) pilihTab(h);
  });
  window.BK_PILIH_TAB = function (nama) {
    if (!document.getElementById("tab-" + nama)) return;
    pilihTab(nama);
    var t = document.getElementById("t-" + nama); if (t) t.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  };

  /* ---------- Login ---------- */
  $("form-login").addEventListener("submit", function (e) {
    e.preventDefault();
    var st = $("login-status"), btn = this.querySelector("button[type=submit]");
    if (tandaiWajib(this)) { status(st, "Isi username dan password.", "err"); return; }
    if (!URL_API) { status(st, "Layanan belum tersambung.", "err"); return; }
    sibuk(btn, true, "Masuk…"); status(st, "");
    api("login", { username: $("l-user").value, password: $("l-pass").value })
      .then(function (d) {
        if (!d.ok) { status(st, d.error || "Gagal masuk.", "err"); $("l-pass").value = ""; $("l-pass").focus(); return; }
        simpanSesi({ token: d.token, nama: d.nama, username: d.username, kategori: d.kategori });
        tampilDashboard();
      })
      .catch(function () { status(st, "Koneksi bermasalah. Coba lagi.", "err"); })
      .finally(function () { sibuk(btn, false); });
  });

  $("btn-keluar").addEventListener("click", function () { keluar(); });

  document.querySelectorAll(".dash-tab").forEach(function (b, i, all) {
    b.addEventListener("click", function () { pilihTab(b.dataset.tab); });
    b.addEventListener("keydown", function (e) {
      var maju = e.key === "ArrowRight" || e.key === "ArrowDown", mundur = e.key === "ArrowLeft" || e.key === "ArrowUp";
      if (!maju && !mundur) return;
      e.preventDefault();
      var n = all[(i + (maju ? 1 : all.length - 1)) % all.length];
      n.focus(); pilihTab(n.dataset.tab);
    });
  });

  // Daftar siswa resmi: saran nama saat mengetik, dan kelas terisi otomatis.
  var petaSiswa = {};
  function muatNamaSiswa() {
    api("namaSiswa").then(function (d) {
      if (!d.ok) return;
      var list = d.siswa || (d.nama || []).map(function (n) { return { nama: n, kelas: "" }; });
      petaSiswa = {};
      list.forEach(function (x) { petaSiswa[x.nama.toLowerCase()] = x; });
      $("dl-siswa").innerHTML = list.map(function (x) {
        return '<option value="' + esc(x.nama) + '"' + (x.kelas ? ' label="' + esc(x.kelas) + '"' : "") + ">";
      }).join("");
    }).catch(function () {});
  }
  [["k-nama", "k-kelas"], ["p-nama", "p-kelas"], ["sl-nama", "sl-kelas"]].forEach(function (pas) {
    var n = $(pas[0]), k = $(pas[1]);
    function isiKelas() {
      var x = petaSiswa[n.value.trim().toLowerCase()];
      if (x && x.kelas && (!k.value.trim() || k.dataset.auto === "1")) {
        k.value = x.kelas; k.dataset.auto = "1"; k.setAttribute("aria-invalid", "false");
      }
    }
    n.addEventListener("input", isiKelas);
    n.addEventListener("change", isiKelas);
    k.addEventListener("input", function () { k.dataset.auto = ""; });
  });

  /* ---------- Kotak masuk ---------- */
  var INBOX_LABEL = {
    curhat: { balas: "Balasan untuk siswa", catatan: "Catatan internal (tidak tampil di web)" },
    laporan: { balas: "Balasan untuk pelapor", catatan: "Tindak lanjut (internal, tidak tampil di web)" },
    konseling: { balas: "Pesan untuk siswa", catatan: "Catatan tindak lanjut (internal)" },
    rujukan: { balas: "Tanggapan untuk wali kelas", catatan: "Catatan internal (tidak tampil di portal wali kelas)" },
    janji: { catatan: "Catatan guru BK" }
  };
  var inboxJenis = "konseling", inboxData = [];

  function setBadge(baru) {
    if (!baru) return;
    var total = 0;
    Object.keys(baru).forEach(function (k) {
      total += baru[k];
      var b = $("b-" + k); if (!b) return;
      b.hidden = !baru[k]; b.textContent = baru[k]; b.setAttribute("aria-label", baru[k] + " baru");
    });
    var t = $("badge-inbox"); t.hidden = !total; t.textContent = total; t.setAttribute("aria-label", total + " belum ditangani");
  }

  var inboxMinta = 0;
  function muatInbox() {
    var box = $("inbox-list"), ke = ++inboxMinta;   // abaikan jawaban lama bila guru sudah pindah kotak masuk
    box.innerHTML = '<p class="muted">Memuat…</p>';
    api("inbox", { jenis: inboxJenis, semua: $("inbox-semua").checked }).then(function (d) {
      if (ke !== inboxMinta) return;
      if (!d.ok) { box.innerHTML = '<p class="muted">' + esc(d.error) + "</p>"; return; }
      setBadge(d.baru);
      inboxData = d.items;
      $("inbox-saya-w").hidden = !d.adaTugas;
      if (!d.items.length) {
        box.innerHTML = '<div class="kosong"><strong>Tidak ada yang perlu ditangani.</strong><span>Semua isian di sini sudah berstatus Selesai. Centang "Tampilkan juga yang sudah selesai" untuk melihat arsipnya.</span></div>';
        return;
      }
      var L = INBOX_LABEL[inboxJenis];
      box.innerHTML = d.items.map(function (it, i) {
        var opsi = d.pilihanStatus.map(function (s) { return "<option" + (s === it.status ? " selected" : "") + ">" + esc(s) + "</option>"; }).join("");
        var urg = it.urgensi ? (/^Darurat/.test(it.urgensi) ? "pill-darurat" : /^Perlu/.test(it.urgensi) ? "pill-segera" : "") : "";
        var j = it.jadwal || {};
        return '<details class="inbox-item"' + (it.status === "Baru" || urg === "pill-darurat" ? ' data-baru="1"' : "") + ">" +
          "<summary><span class=\"pill pill-" + esc(it.status.toLowerCase().split(" ")[0]) + '">' + esc(it.status) + "</span>" +
          '<span class="inbox-judul">' + (urg ? '<span class="pill ' + urg + '" style="margin-right:8px">' + esc(it.urgensi.split(" (")[0]) + "</span>" : "") + esc(it.judul || "(tanpa judul)") +
          (j.tanggal && it.status !== "Selesai" ? ' <span class="muted" style="font-weight:600;font-size:13px">· sesi ' + esc(tglPanjang(j.tanggal)) + (j.bentuk === "Daring" ? " (daring)" : "") + "</span>" : "") +
          (it.tugas ? ' <span class="muted" style="font-weight:600;font-size:13px">· ' + (it.tugas === sesi.nama ? "tugas Anda" : esc(it.tugas.split(",")[0])) + "</span>" : "") +
          '</span><span class="inbox-waktu">' + esc(it.waktu) + "</span></summary>" +
          '<dl class="isian">' + it.isi.map(function (x) { return "<dt>" + esc(x.label) + "</dt><dd>" + esc(x.teks) + "</dd>"; }).join("") +
          (it.oleh ? "<dt>Ditangani oleh</dt><dd>" + esc(it.oleh) + "</dd>" : "") + "</dl>" +
          '<form class="inbox-form" data-i="' + i + '" novalidate>' +
          '<div class="field"><label for="ib-st-' + i + '">Status</label><select id="ib-st-' + i + '">' + opsi + "</select></div>" +
          (d.adaJadwal ? '<div class="jadwal-form">' +
            '<div class="field"><label for="ib-tg-' + i + '">Tanggal sesi</label><input id="ib-tg-' + i + '" type="date" value="' + esc(j.tanggal || "") + '"></div>' +
            '<div class="field"><label for="ib-jm-' + i + '">Jam</label><input id="ib-jm-' + i + '" type="text" list="dl-jam" placeholder="mis. Istirahat kedua" value="' + esc(j.jam || "") + '"></div>' +
            '<div class="field"><label for="ib-tp-' + i + '">Tempat</label><input id="ib-tp-' + i + '" type="text" list="dl-tempat" placeholder="mis. Ruang BK lantai 1" value="' + esc(j.tempat || "") + '"></div>' +
            '<div class="field"><label for="ib-bt-' + i + '">Bentuk sesi</label><select id="ib-bt-' + i + '" data-bentuk="' + i + '"><option' + (j.bentuk !== "Daring" ? " selected" : "") + '>Tatap muka</option><option' + (j.bentuk === "Daring" ? " selected" : "") + ">Daring</option></select></div>" +
            (d.adaDaring ? '<div class="field" id="ib-lk-w-' + i + '"' + (j.bentuk === "Daring" ? "" : " hidden") + '><label for="ib-lk-' + i + '">Tautan sesi daring</label><input id="ib-lk-' + i + '" type="url" placeholder="https://meet.google.com/…" value="' + esc(j.tautan || "") + '"><span class="hint">Pakai Google Meet akun sekolah, kunci ruang, dan pastikan siswa berada di tempat yang privat.</span></div>' : "") +
            (d.adaTugas ? '<div class="field"><label for="ib-tg2-' + i + '">Ditugaskan ke</label><select id="ib-tg2-' + i + '"><option value="">Belum ditugaskan</option>' +
              (d.guru || []).map(function (gname) { return "<option" + (gname === it.tugas ? " selected" : "") + ">" + esc(gname) + "</option>"; }).join("") + "</select></div>" : "") +
            "</div>" : "") +
          (d.adaBalasan ? '<div class="field"><label for="ib-bl-' + i + '">' + L.balas + '</label><textarea id="ib-bl-' + i + '" rows="3">' + esc(it.balasan) + '</textarea><span class="hint">' + petunjukBalas(it) + "</span></div>" : "") +
          '<div class="field"><label for="ib-ct-' + i + '">' + L.catatan + '</label><textarea id="ib-ct-' + i + '" rows="3">' + esc(it.catatan) + "</textarea></div>" +
          '<div class="tombol-baris"><button type="submit" class="btn-solid">Simpan</button>' +
          (it.nama !== undefined ? '<button type="button" class="btn-line" data-kasus="' + i + '">Buat laporan kasus</button>' : "") + "</div>" +
          '<p class="form-status" role="status" aria-live="polite"></p></form></details>';
      }).join("");
    }).catch(function (err) { if (err.message !== "auth") box.innerHTML = '<p class="muted">Gagal memuat. Coba lagi.</p>'; });
  }

  function petunjukBalas(it) {
    if (inboxJenis === "konseling") return it.kode
      ? "Tampil bersama jadwal di halaman Cek Balasan (kode " + esc(it.kode) + ")" + (it.akunSiswa ? " dan di Portal Siswa" : "") + ". Jangan tulis nama siswa lain."
      : "Pengajuan lama ini tidak punya kode, jadi pesan dan jadwal tidak tampil untuk siswa. Hubungi siswa langsung.";
    if (inboxJenis === "rujukan") return "Tampil di Portal Wali Kelas. Tulis hal yang perlu diketahui wali kelas saja, bukan isi konseling.";
    return "Tampil di halaman Cek Balasan untuk pemegang kode " + esc(it.kode || "") + ". Jangan tulis nama siswa lain.";
  }

  document.querySelectorAll(".seg-btn").forEach(function (b) {
    b.addEventListener("click", function () {
      document.querySelectorAll(".seg-btn").forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
      inboxJenis = b.dataset.jenis; muatInbox();
    });
  });
  $("inbox-semua").addEventListener("change", muatInbox);
  // Disposisi: saring tampilan tanpa memuat ulang (indeks data-i tetap sama).
  function saringTugas() {
    var saya = $("inbox-saya").checked && !$("inbox-saya-w").hidden;
    document.querySelectorAll("#inbox-list details.inbox-item").forEach(function (el, i) {
      el.hidden = saya && (inboxData[i] || {}).tugas !== sesi.nama;
    });
  }
  $("inbox-saya").addEventListener("change", saringTugas);
  new MutationObserver(saringTugas).observe($("inbox-list"), { childList: true });
  $("inbox-muat").addEventListener("click", muatInbox);

  $("inbox-list").addEventListener("submit", function (e) {
    var f = e.target.closest(".inbox-form"); if (!f) return;
    e.preventDefault();
    var i = +f.dataset.i, it = inboxData[i], st = f.querySelector(".form-status"), btn = f.querySelector("button[type=submit]");
    var data = { status: $("ib-st-" + i).value, catatan: $("ib-ct-" + i).value };
    if ($("ib-bl-" + i)) data.balasan = $("ib-bl-" + i).value;
    if (inboxJenis === "curhat" && data.balasan && data.balasan.trim() && data.status === "Baru") { data.status = "Dibalas"; $("ib-st-" + i).value = "Dibalas"; }
    if ($("ib-tg-" + i)) {
      data.jadwal = { tanggal: $("ib-tg-" + i).value, jam: $("ib-jm-" + i).value.trim(), tempat: $("ib-tp-" + i).value.trim(),
        bentuk: $("ib-bt-" + i).value, tautan: $("ib-lk-" + i) ? $("ib-lk-" + i).value.trim() : "" };
      if ($("ib-tg2-" + i)) data.tugas = $("ib-tg2-" + i).value;
      if (data.jadwal.bentuk === "Daring" && data.jadwal.tautan && !/^https:\/\/\S+$/.test(data.jadwal.tautan)) { status(st, "Tautan sesi daring harus diawali https://", "err"); $("ib-lk-" + i).focus(); return; }
      // Mengisi tanggal sesi pada isian baru berarti sudah dijadwalkan.
      if (data.jadwal.tanggal && (data.status === "Baru" || data.status === "Diterima")) { data.status = "Dijadwalkan"; $("ib-st-" + i).value = "Dijadwalkan"; }
      if (data.status === "Dijadwalkan" && !data.jadwal.tanggal) { status(st, "Isi tanggal sesi untuk status Dijadwalkan.", "err"); $("ib-tg-" + i).focus(); return; }
    }
    sibuk(btn, true, "Menyimpan…"); status(st, "");
    api("perbarui", { jenis: inboxJenis, ref: it.ref, data: data }).then(function (d) {
      if (!d.ok) { status(st, d.error || "Gagal menyimpan.", "err"); return; }
      status(st, "Tersimpan.", "ok");
      // Simpan perubahan di data lokal agar penyaring "tugas saya" langsung benar tanpa memuat ulang.
      if (data.tugas !== undefined) it.tugas = data.tugas;
      if (data.jadwal) it.jadwal = data.jadwal;
      it.status = data.status;
      saringTugas();
      var pill = f.closest("details").querySelector(".pill");
      pill.textContent = data.status; pill.className = "pill pill-" + data.status.toLowerCase().split(" ")[0];
      f.closest("details").removeAttribute("data-baru");
    }).catch(gagalKoneksi(st, "Gagal menyimpan karena koneksi. Coba lagi.")).finally(function () { sibuk(btn, false); });
  });

  // Dari permintaan konseling/rujukan: buka form Laporan kejadian yang sudah terisi, agar kasus bisa dipantau per sesi.
  var KATEGORI_DARI = { "Sosial / pertemanan": "Konflik antarsiswa", "Masalah pertemanan/konflik": "Konflik antarsiswa", "Dugaan perundungan": "Perundungan",
    "Belajar": "Masalah belajar", "Prestasi belajar menurun": "Masalah belajar", "Kehadiran/sering terlambat": "Pelanggaran ringan",
    "Pribadi": "Masalah pribadi/emosi", "Perubahan emosi/sikap": "Masalah pribadi/emosi", "Masalah keluarga": "Masalah pribadi/emosi" };
  $("inbox-list").addEventListener("change", function (e) {
    var bt = e.target.closest("select[data-bentuk]"); if (!bt) return;
    var w = $("ib-lk-w-" + bt.dataset.bentuk); if (w) w.hidden = bt.value !== "Daring";
  });
  $("inbox-list").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-kasus]"); if (!b) return;
    var it = inboxData[+b.dataset.kasus], ambil = function (lbl) { return ((it.isi.filter(function (x) { return x.label === lbl; })[0]) || {}).teks || ""; };
    var dari = inboxJenis === "rujukan" ? "Rujukan wali kelas " + it.kode + " (" + ambil("Nama wali kelas") + "): " + ambil("Yang diamati") : "Pengajuan konseling" + (it.kode ? " " + it.kode : "") + ": " + (ambil("Cerita singkat") || ambil("Topik"));
    var topik = inboxJenis === "rujukan" ? ambil("Alasan rujukan") : ambil("Topik");
    pilihTab("kejadian");
    $("k-nama").value = it.nama || ""; $("k-kelas").value = it.kelas || ""; $("k-deskripsi").value = dari;
    if (KATEGORI_DARI[topik]) $("k-kategori").value = KATEGORI_DARI[topik];
    $("k-tindak").focus();
    status($("kejadian-status"), "Data dari kotak masuk sudah diisi. Lengkapi tindak lanjut lalu simpan.", "ok");
  });

  /* ---------- Profil siswa ---------- */
  $("cari-nama").addEventListener("input", function () { this.setAttribute("aria-invalid", "false"); });
  $("form-profil").addEventListener("submit", function (e) {
    e.preventDefault();
    var st = $("profil-status"), btn = this.querySelector("button[type=submit]"), q = $("cari-nama").value.trim();
    if (q.length < 3) { status(st, "Ketik minimal 3 huruf nama siswa.", "err"); $("cari-nama").setAttribute("aria-invalid", "true"); $("cari-nama").focus(); return; }
    sibuk(btn, true, "Mencari…"); status(st, "");
    api("profil", { nama: q }).then(function (d) {
      if (!d.ok) { status(st, d.error, "err"); return; }
      tampilProfil(q, d);
    }).catch(gagalKoneksi(st)).finally(function () { sibuk(btn, false); });
  });

  function tampilProfil(q, d) {
    var box = $("profil-hasil");
    if (!d.items.length) {
      box.innerHTML = '<div class="kosong"><strong>Belum ada catatan untuk "' + esc(q) + '".</strong><span>Periksa ejaan nama, atau coba nama depan saja.</span></div>';
      return;
    }
    var hitung = {};
    d.items.forEach(function (it) { hitung[it.jenis] = (hitung[it.jenis] || 0) + 1; });
    var siswa = d.siswa.length
      ? d.siswa.map(function (s) { return '<span class="chip">' + esc(s.nama) + (s.kelas ? " · " + esc(s.kelas) : "") + "</span>"; }).join("")
      : "";
    box.innerHTML =
      '<div class="profil-ringkas">' +
      (d.siswa.length > 1 ? '<p class="muted" style="margin:0 0 8px">Ditemukan beberapa siswa dengan nama mirip. Periksa nama dan kelas di setiap catatan.</p>' : "") +
      '<div class="chips">' + siswa + "</div>" +
      '<ul class="hitung">' + Object.keys(hitung).map(function (k) { return "<li><strong>" + hitung[k] + "</strong> " + esc(k.toLowerCase()) + "</li>"; }).join("") + "</ul></div>" +
      '<ol class="timeline">' + d.items.map(function (it) {
        return "<li><div class=\"tl-head\"><span class=\"tl-tgl\">" + esc(it.tanggal ? tglPanjang(it.tanggal) : "-") + "</span>" +
          '<span class="tl-jenis">' + esc(it.jenis) + "</span>" + (it.id ? '<span class="tl-id">' + esc(it.id) + "</span>" : "") + "</div>" +
          '<p class="tl-sub">' + [it.nama && it.nama + (it.kelas ? " (" + it.kelas + ")" : ""), it.judul, it.status && "Status: " + it.status, it.oleh && "oleh " + it.oleh]
            .filter(Boolean).map(esc).join(" · ") + "</p>" +
          '<dl class="isian">' + it.isi.map(function (x) { return "<dt>" + esc(x.label) + "</dt><dd>" + esc(x.teks) + "</dd>"; }).join("") + "</dl>" +
          (it.sumber === "ArsipScan" ? '<button type="button" class="btn-mini" data-lihat="' + esc(it.id) + '" style="margin-top:10px">Lihat scan</button>' : "") +
          (it.sumber === "HasilPsikotes" ? '<button type="button" class="btn-mini" data-lihat-hasil="' + esc(it.id) + '" style="margin-top:10px">Lihat hasil</button>' : "") +
          (it.sumber === "TesMinatKarier" ? '<a class="btn-mini" style="display:inline-flex;align-items:center;text-decoration:none;margin-top:10px" target="_blank" rel="noopener" href="tes-minat.html?kode=' + encodeURIComponent(((it.isi.filter(function (x) { return x.label === "Kode"; })[0]) || {}).teks || "") + '">Lihat hasil tes</a>' : "") + "</li>";
      }).join("") + "</ol>";
  }

  $("profil-hasil").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-lihat]"); if (b) lihatScan(b.dataset.lihat, b);
    var h = e.target.closest("button[data-lihat-hasil]"); if (h) lihatHasil(h.dataset.lihatHasil, h);
  });

  /* ---------- Pemantauan kasus ---------- */
  var dataPantau = [], pilihanStatusKasus = ["Dalam pendampingan", "Dirujuk/alih tangan", "Selesai"], pilihanTeknik = [];
  var pakaiPikiran = function (t) { return /CBT|REBT/.test(t || ""); };
  // Ringkasan evaluasi satu sesi (laiseg: pemahaman, perasaan, rencana tindakan).
  function evalRingkas(c) {
    var rows = [["Pendekatan", c.teknik], ["Pemahaman baru", c.paham], ["Perasaan siswa", c.rasa], ["Rencana tindakan", c.tindakan],
      ["Pikiran otomatis", c.pikiran], ["Pikiran alternatif", c.alternatif], ["Skala kemajuan", c.kemajuan ? c.kemajuan + " dari 5" : ""]].filter(function (r) { return r[1]; });
    return rows.length ? '<dl class="eval-ringkas">' + rows.map(function (r) { return "<dt>" + esc(r[0]) + "</dt><dd>" + esc(r[1]) + "</dd>"; }).join("") + "</dl>" : "";
  }
  function setBadgePantau(n) { var b = $("badge-pantau"); b.hidden = !n; b.textContent = n; b.setAttribute("aria-label", n + " kasus perlu dipantau"); }
  function labelJadwal(x, today) {
    if (x.status === "Selesai") return { cls: "pill-selesai", teks: "Selesai" };
    if (!x.pantau) return { cls: "", teks: "Belum dijadwalkan" };
    var minggu = isoLokal(new Date(Date.now() + 7 * 864e5));
    if (x.pantau < today) return { cls: "pill-telat", teks: "Terlambat · " + tglPanjang(x.pantau) };
    if (x.pantau <= minggu) return { cls: "pill-baru", teks: "Pantau " + tglPanjang(x.pantau) };
    return { cls: "", teks: "Pantau " + tglPanjang(x.pantau) };
  }
  function muatPantau(diam) {
    var box = $("pantau-list");
    if (!diam) box.innerHTML = '<p class="muted">Memuat…</p>';
    return api("pemantauan", { semua: $("pantau-semua").checked }).then(function (d) {
      if (!d.ok) { if (!diam) box.innerHTML = '<p class="muted">' + esc(d.error) + "</p>"; return; }
      setBadgePantau(d.terlambat + d.segera);
      if (diam) return;
      dataPantau = d.items; pilihanStatusKasus = d.pilihanStatus || pilihanStatusKasus; pilihanTeknik = d.pilihanTeknik || pilihanTeknik;
      $("pantau-ringkas").innerHTML = '<div class="tiles tiles-3">' +
        '<div class="tile"><span class="tile-n">' + d.aktif + '</span><span class="tile-l">Kasus masih didampingi</span></div>' +
        '<div class="tile' + (d.terlambat ? " tile-alert" : "") + '"><span class="tile-n">' + d.terlambat + '</span><span class="tile-l">Melewati jadwal pantau</span></div>' +
        '<div class="tile"><span class="tile-n">' + d.segera + '</span><span class="tile-l">Jadwal pantau 7 hari ke depan</span></div></div>';
      if (!d.items.length) {
        box.innerHTML = '<div class="kosong"><strong>Tidak ada kasus yang sedang didampingi.</strong><span>Kasus muncul di sini setelah laporan kejadian disimpan dengan status "Dalam pendampingan" atau "Dirujuk/alih tangan".</span></div>';
        return;
      }
      box.innerHTML = d.items.map(function (x, i) {
        var lj = labelJadwal(x, d.hariIni);
        var opsi = pilihanStatusKasus.map(function (s) { return "<option" + (s === x.status ? " selected" : "") + ">" + esc(s) + "</option>"; }).join("");
        return '<details class="inbox-item"' + (lj.cls === "pill-telat" ? ' data-baru="1"' : "") + "><summary>" +
          '<span class="pill ' + lj.cls + '">' + esc(lj.teks) + "</span>" +
          '<span class="inbox-judul">' + esc(x.nama) + " (" + esc(x.kelas) + ") · " + esc(x.kategori) + "</span>" +
          '<span class="inbox-waktu">' + esc(x.nomor) + "</span></summary>" +
          '<dl class="isian"><dt>Tanggal kejadian</dt><dd>' + esc(tglPanjang(x.tanggal)) + "</dd><dt>Status</dt><dd>" + esc(x.status) + "</dd>" +
          "<dt>Deskripsi</dt><dd>" + esc(x.deskripsi) + "</dd><dt>Tindak lanjut awal</dt><dd>" + esc(x.tindak) + "</dd><dt>Dicatat oleh</dt><dd>" + esc(x.oleh) + "</dd></dl>" +
          '<div class="riwayat-kasus"><h3>Catatan perkembangan</h3>' + (x.riwayat.length
            ? '<ol class="tl-mini">' + x.riwayat.map(function (c) {
                return "<li><strong>" + (c.sesi ? "Sesi " + esc(c.sesi) + " · " : "") + esc(tglPanjang(c.tanggal)) + "</strong> · " + esc(c.status) + " · oleh " + esc(c.oleh) + '<p class="pre-wrap">' + esc(c.catatan) + "</p>" +
                  (c.rencana ? '<p class="muted pre-wrap" style="margin:4px 0 0">Rencana: ' + esc(c.rencana) + "</p>" : "") + evalRingkas(c) + "</li>";
              }).join("") + "</ol>"
            : '<p class="muted" style="margin:0">Belum ada catatan perkembangan.</p>') +
          '<div class="tombol-baris" style="margin-top:12px"><button type="button" class="btn-mini" data-rekam="' + i + '">Cetak rekam kasus</button></div></div>' +
          '<form class="inbox-form pantau-form" data-i="' + i + '" novalidate>' +
          '<div class="g2" style="gap:14px"><div class="field"><label for="pc-tgl-' + i + '">Tanggal</label><input id="pc-tgl-' + i + '" type="date" value="' + d.hariIni + '" required></div>' +
          '<div class="field"><label for="pc-st-' + i + '">Status kasus</label><select id="pc-st-' + i + '">' + opsi + "</select></div></div>" +
          '<div class="field"><label for="pc-cat-' + i + '">Catatan perkembangan</label><textarea id="pc-cat-' + i + '" rows="3" required></textarea><span class="hint">Apa yang dilakukan dan bagaimana perkembangan siswa.</span></div>' +
          '<div class="field"><label for="pc-ren-' + i + '">Rencana tindak lanjut (opsional)</label><textarea id="pc-ren-' + i + '" rows="2"></textarea></div>' +
          '<fieldset class="eval-sesi"><legend>Evaluasi sesi (opsional)</legend>' +
          '<p class="hint-blok">Penilaian segera (laiseg) setelah sesi: apa yang dipahami siswa, perasaannya, dan apa yang akan ia lakukan.</p>' +
          '<div class="g2" style="gap:14px"><div class="field"><label for="pc-ses-' + i + '">Sesi ke</label><input id="pc-ses-' + i + '" type="number" min="1" max="99" value="' + (x.riwayat.length + 1) + '"></div>' +
          '<div class="field"><label for="pc-tek-' + i + '">Pendekatan/teknik</label><select id="pc-tek-' + i + '"><option value="">Pilih pendekatan</option>' +
            pilihanTeknik.map(function (t) { return "<option>" + esc(t) + "</option>"; }).join("") + "</select></div></div>" +
          '<div class="field"><label for="pc-pah-' + i + '">Pemahaman baru siswa</label><textarea id="pc-pah-' + i + '" rows="2" placeholder="mis. Marah boleh, tapi tidak harus dibalas dengan memukul."></textarea></div>' +
          '<div class="g2" style="gap:14px"><div class="field"><label for="pc-ras-' + i + '">Perasaan siswa setelah sesi</label><textarea id="pc-ras-' + i + '" rows="2"></textarea></div>' +
          '<div class="field"><label for="pc-tin-' + i + '">Rencana tindakan siswa</label><textarea id="pc-tin-' + i + '" rows="2"></textarea></div></div>' +
          '<div class="g2 pikiran-blok" style="gap:14px" hidden><div class="field"><label for="pc-pik-' + i + '">Pikiran otomatis yang ditemukan</label><textarea id="pc-pik-' + i + '" rows="2" placeholder="mis. Semua orang meremehkan aku."></textarea></div>' +
          '<div class="field"><label for="pc-alt-' + i + '">Pikiran alternatif yang disepakati</label><textarea id="pc-alt-' + i + '" rows="2"></textarea></div></div>' +
          '<div class="field"><span id="pc-skl-l-' + i + '" style="font-size:14px;font-weight:600;color:#12204F">Skala kemajuan dibanding sesi sebelumnya</span><div class="skala" role="radiogroup" aria-labelledby="pc-skl-l-' + i + '">' +
            [1, 2, 3, 4, 5].map(function (n) { return '<label><input type="radio" name="pc-skl-' + i + '" value="' + n + '">' + n + "</label>"; }).join("") +
          '</div><span class="hint">1 = belum ada perubahan, 5 = target konseling tercapai.</span></div></fieldset>' +
          '<div class="field" style="max-width:320px"><label for="pc-pan-' + i + '">Jadwal pantau berikutnya</label><input id="pc-pan-' + i + '" type="date"><span class="hint">Kosongkan bila kasus selesai.</span></div>' +
          '<div class="tombol-baris"><button type="submit" class="btn-solid">Simpan catatan</button></div>' +
          '<p class="form-status" role="status" aria-live="polite"></p></form></details>';
      }).join("");
    }).catch(function (err) { if (err.message !== "auth" && !diam) box.innerHTML = '<p class="muted">Gagal memuat. Coba lagi.</p>'; });
  }
  $("pantau-semua").addEventListener("change", function () { muatPantau(); });
  $("pantau-muat").addEventListener("click", function () { muatPantau(); });
  $("pantau-list").addEventListener("change", function (e) {
    var tek = e.target.closest("select[id^=pc-tek-]");
    if (tek) { var blk = tek.closest("form").querySelector(".pikiran-blok"); blk.hidden = !pakaiPikiran(tek.value); return; }
    var sel = e.target.closest("select[id^=pc-st-]"); if (!sel) return;
    var pan = $("pc-pan-" + sel.id.slice(6)); pan.disabled = sel.value === "Selesai"; if (pan.disabled) pan.value = "";
  });
  $("pantau-list").addEventListener("submit", function (e) {
    var f = e.target.closest(".pantau-form"); if (!f) return;
    e.preventDefault();
    var i = +f.dataset.i, x = dataPantau[i], st = f.querySelector(".form-status"), btn = f.querySelector("button[type=submit]");
    var bad = tandaiWajib(f);
    if (bad) { status(st, "Isi tanggal dan catatan perkembangan.", "err"); bad.focus(); return; }
    var skl = f.querySelector("input[name=pc-skl-" + i + "]:checked");
    var data = { nomor: x.nomor, tanggal: $("pc-tgl-" + i).value, status: $("pc-st-" + i).value, catatan: $("pc-cat-" + i).value,
      rencana: $("pc-ren-" + i).value, pantau: $("pc-pan-" + i).value,
      sesi: $("pc-ses-" + i).value, teknik: $("pc-tek-" + i).value, paham: $("pc-pah-" + i).value, rasa: $("pc-ras-" + i).value,
      tindakan: $("pc-tin-" + i).value, kemajuan: skl ? skl.value : "" };
    if (pakaiPikiran(data.teknik)) { data.pikiran = $("pc-pik-" + i).value; data.alternatif = $("pc-alt-" + i).value; }
    if (data.status !== "Selesai" && !data.pantau) {
      if (f.dataset.ingat !== "1") { f.dataset.ingat = "1"; status(st, "Jadwal pantau berikutnya belum diisi. Tekan Simpan sekali lagi bila memang belum dijadwalkan.", "err"); $("pc-pan-" + i).focus(); return; }
    }
    sibuk(btn, true, "Menyimpan…"); status(st, "");
    api("tambahCatatan", { data: data }).then(function (d) {
      if (!d.ok) { status(st, d.error || "Gagal menyimpan.", "err"); return; }
      dimuat.statistik = false;
      return muatPantau().then(function () {
        var item = dataPantau.map(function (y) { return y.nomor; }).indexOf(x.nomor);
        var det = $("pantau-list").querySelectorAll("details")[item];
        if (det) { det.open = true; var s2 = det.querySelector(".form-status"); status(s2, "Catatan " + d.id + " tersimpan.", "ok"); }
      });
    }).catch(gagalKoneksi(st, "Gagal menyimpan karena koneksi. Coba lagi.")).finally(function () { sibuk(btn, false); });
  });

  $("pantau-list").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-rekam]"); if (!b) return;
    siapkanSurat("rekamKasus", dataPantau[+b.dataset.rekam]); cetak();
  });

  /* ---------- Laporan kejadian ---------- */
  $("form-kejadian").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = this, st = $("kejadian-status"), btn = f.querySelector("button[type=submit]");
    var bad = tandaiWajib(f);
    if (bad) { status(st, "Lengkapi kolom yang wajib diisi.", "err"); bad.focus(); return; }
    var lampiran = ambilFile("k-scan");
    sibuk(btn, true, "Menyimpan…"); status(st, "");
    api("simpanKejadian", { data: {
      tanggal: $("k-tanggal").value, nama: $("k-nama").value, kelas: $("k-kelas").value, kategori: $("k-kategori").value,
      deskripsi: $("k-deskripsi").value, tindakLanjut: $("k-tindak").value, status: $("k-status").value, pantau: $("k-pantau").value, kodePoin: $("k-poin").value } })
      .then(function (d) {
        if (!d.ok) { status(st, d.error || "Gagal menyimpan.", "err"); return; }
        f.reset(); infoButirPoin(); $("k-tanggal").value = hariIni(); dimuat.statistik = false;
        status(st, "Tersimpan dengan nomor " + d.id + ".", "ok");
        return lampirkan(d.id, lampiran, st);
      })
      .catch(gagalKoneksi(st, "Gagal menyimpan karena koneksi. Data belum terkirim, coba lagi."))
      .finally(function () { sibuk(btn, false); });
  });

  /* ---------- Cetak surat ---------- */
  var p = function (s) { return "<p>" + esc(s) + "</p>"; };
  var blok = function (s) { return '<p class="pre">' + esc(s) + "</p>"; };
  var ttd = function (jabatan, nama) { return "<div><span>" + jabatan + '</span><span class="garis">' + esc(nama || "(..................................)") + "</span></div>"; };
  var identitas = function (rows) {
    return '<table class="surat-identitas">' + rows.map(function (r) { return "<tr><td>" + esc(r[0]) + "</td><td>: " + esc(r[1]) + "</td></tr>"; }).join("") + "</table>";
  };
  var judul = function (t, id) { return '<h2 class="surat-judul">' + esc(t) + '</h2><p class="surat-no">' + (id ? "No. " + esc(id) : "") + "</p>"; };
  var tempatTgl = function (iso) { return '<p class="surat-tgl">Jakarta, ' + esc(tglPanjang(iso)) + "</p>"; };
  var mengetahui = "Mengetahui,<br>Wakil Kepala Sekolah Bidang Kesiswaan";

  var TEMPLATE = {
    perjanjian: function (d) {
      return judul("SURAT PERJANJIAN SISWA", d.id) + p("Yang bertanda tangan di bawah ini:") +
        identitas([["Nama", d.nama], ["Kelas", d.kelas]]) +
        p("dengan kesadaran sendiri dan tanpa paksaan dari pihak mana pun, menyatakan bersedia untuk:") +
        "<ol>" + String(d.poin).split(/\n+/).map(function (s) { return s.trim(); }).filter(String).map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") + "</ol>" +
        p("Apabila saya tidak menepati perjanjian ini, saya bersedia mengikuti pembinaan lanjutan sesuai tata tertib SMP Labschool Ciracas.") +
        tempatTgl(d.tanggal) + '<div class="ttd">' + ttd("Siswa,", d.nama) + ttd("Orang tua/wali,", d.ortu) + ttd("Guru BK,", d.guru) + ttd(mengetahui, WAKASEK) + "</div>";
    },
    panggilan: function (d) {
      return judul("SURAT PANGGILAN ORANG TUA/WALI", d.id) +
        p("Kepada Yth.") + p((/^(bapak|ibu|bpk|pak|bu)\b/i.test(d.ortu || "") ? d.ortu : "Bapak/Ibu " + (d.ortu || "orang tua/wali")) + ", orang tua/wali dari " + d.nama + " (kelas " + d.kelas + ")") + p("di tempat") +
        p("Dengan hormat,") + p("Kami mengharapkan kehadiran Bapak/Ibu di sekolah untuk bertemu dengan guru Bimbingan dan Konseling pada:") +
        identitas([["Hari/tanggal", d.hariTanggal], ["Waktu", d.waktu], ["Tempat", d.tempat], ["Keperluan", d.keperluan]]) +
        p("Mengingat pentingnya pertemuan ini, kami mohon Bapak/Ibu dapat hadir tepat waktu. Atas perhatian dan kerja sama Bapak/Ibu, kami ucapkan terima kasih.") +
        tempatTgl(d.tanggal) + '<div class="ttd">' + ttd(mengetahui, WAKASEK) + ttd("Guru BK,", d.guru) + "</div>";
    },
    rujukan: function (d) {
      return judul("SURAT RUJUKAN (ALIH TANGAN KASUS)", d.id) +
        p("Kepada Yth.") + p(d.tujuan) + p("di tempat") + p("Dengan hormat,") +
        p("Bersama ini kami merujuk siswa berikut untuk mendapatkan penanganan lebih lanjut:") +
        identitas([["Nama", d.nama], ["Kelas", d.kelas], ["Orang tua/wali", d.ortu || "-"]]) +
        "<h3>Permasalahan</h3>" + blok(d.masalah) + "<h3>Upaya yang sudah dilakukan sekolah</h3>" + blok(d.upaya) + "<h3>Alasan rujukan</h3>" + blok(d.alasan) +
        p("Informasi dalam surat ini bersifat rahasia dan hanya digunakan untuk kepentingan penanganan siswa. Kami mohon hasil penanganan dapat dikomunikasikan kembali kepada guru BK. Atas kerja samanya kami ucapkan terima kasih.") +
        tempatTgl(d.tanggal) + '<div class="ttd">' + ttd("Mengetahui,<br>Kepala SMP Labschool Ciracas", "") + ttd("Guru BK,", d.guru) + "</div>";
    },
    homevisit: function (d) {
      return judul("BERITA ACARA KUNJUNGAN RUMAH (HOME VISIT)", d.id) +
        p("Pada tanggal " + tglPanjang(d.tanggal) + ", guru Bimbingan dan Konseling SMP Labschool Ciracas telah melakukan kunjungan rumah dengan keterangan sebagai berikut:") +
        identitas([["Nama siswa", d.nama], ["Kelas", d.kelas], ["Alamat", d.alamat], ["Pihak yang ditemui", d.ditemui]]) +
        "<h3>Hasil kunjungan</h3>" + blok(d.hasil) + "<h3>Kesepakatan/tindak lanjut</h3>" + blok(d.kesepakatan) +
        p("Demikian berita acara ini dibuat dengan sebenar-benarnya untuk dipergunakan sebagaimana mestinya.") +
        tempatTgl(d.tanggal) + '<div class="ttd">' + ttd("Orang tua/wali,", d.ortu || d.ditemui) + ttd("Guru BK,", d.guru) + ttd(mengetahui, WAKASEK) + "</div>";
    }
  };

  // Rekam kasus: laporan awal + semua sesi beserta evaluasinya. Dokumen rahasia untuk arsip BK.
  TEMPLATE.rekamKasus = function (x) {
    var baris = function (rows) {
      rows = rows.filter(function (r) { return r[1]; });
      return rows.length ? '<table class="eval-cetak">' + rows.map(function (r) { return "<tr><th>" + esc(r[0]) + '</th><td class="pre">' + esc(r[1]) + "</td></tr>"; }).join("") + "</table>" : "";
    };
    return '<p class="rahasia">RAHASIA · Hanya untuk arsip Bimbingan dan Konseling</p>' + judul("REKAM KASUS KONSELING", x.nomor) +
      identitas([["Nama siswa", x.nama], ["Kelas", x.kelas], ["Kategori", x.kategori], ["Tanggal kejadian", tglPanjang(x.tanggal)], ["Status saat ini", x.status]]) +
      "<h3>Deskripsi awal</h3>" + blok(x.deskripsi) + "<h3>Tindak lanjut awal</h3>" + blok(x.tindak) +
      "<h3>Catatan sesi</h3>" + (x.riwayat.length ? x.riwayat.map(function (c, k) {
        return "<h3>" + esc("Sesi " + (c.sesi || k + 1) + " · " + tglPanjang(c.tanggal) + " · " + c.oleh) + "</h3>" +
          baris([["Catatan perkembangan", c.catatan], ["Pendekatan/teknik", c.teknik], ["Pemahaman baru siswa", c.paham], ["Perasaan siswa", c.rasa],
            ["Rencana tindakan siswa", c.tindakan], ["Pikiran otomatis", c.pikiran], ["Pikiran alternatif", c.alternatif],
            ["Skala kemajuan", c.kemajuan ? c.kemajuan + " dari 5" : ""], ["Rencana tindak lanjut guru BK", c.rencana], ["Status setelah sesi", c.status]]);
      }).join("") : p("Belum ada catatan sesi.")) +
      tempatTgl(hariIni()) + '<div class="ttd">' + ttd("Mengetahui,<br>Koordinator BK", "") + ttd("Guru BK,", sesi.nama) + "</div>";
  };

  function siapkanSurat(jenis, d) { $("surat-isi").innerHTML = TEMPLATE[jenis](d); }
  function cetak() { document.body.classList.add("mode-cetak"); window.print(); }
  window.addEventListener("afterprint", function () { document.body.classList.remove("mode-cetak", "mode-cetak-stat"); });

  /* ---------- Surat perjanjian ---------- */
  var suratTerakhir = null;
  $("form-perjanjian").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = this, st = $("perjanjian-status"), btn = f.querySelector("button[type=submit]");
    var bad = tandaiWajib(f);
    if (bad) { status(st, bad.type === "checkbox" ? "Centang persetujuan siswa terlebih dahulu." : "Lengkapi kolom yang wajib diisi.", "err"); bad.focus(); return; }
    var data = { tanggal: $("p-tanggal").value, nama: $("p-nama").value, kelas: $("p-kelas").value, ortu: $("p-ortu").value,
      poin: $("p-poin").value, setuju: $("p-setuju").checked };
    var lampiran = ambilFile("p-scan");
    sibuk(btn, true, "Menyimpan…"); status(st, "");
    api("simpanPerjanjian", { data: data })
      .then(function (d) {
        if (!d.ok) { status(st, d.error || "Gagal menyimpan.", "err"); return; }
        data.id = d.id; data.guru = d.guru; suratTerakhir = ["perjanjian", data];
        f.reset(); $("p-tanggal").value = hariIni(); dimuat.statistik = false;
        status(st, "Tersimpan dengan nomor " + d.id + ".", "ok");
        $("btn-cetak-baru").hidden = false; $("btn-scan-perjanjian").hidden = false;
        return lampirkan(d.id, lampiran, st);
      })
      .catch(gagalKoneksi(st, "Gagal menyimpan karena koneksi. Data belum terkirim, coba lagi."))
      .finally(function () { sibuk(btn, false); });
  });
  $("btn-cetak-baru").addEventListener("click", function () { siapkanSurat("perjanjian", suratTerakhir[1]); cetak(); });
  $("btn-scan-perjanjian").addEventListener("click", function () {
    keScan(suratTerakhir[1].id);
  });

  /* ---------- Surat lain ---------- */
  var SURAT = {
    panggilan: { tanggal: "Tanggal surat", ortuWajib: false, isian: [
      ["hariTanggal", "Hari/tanggal pertemuan", "input", "mis. Senin, 9 November 2026"], ["waktu", "Waktu", "input", "mis. 09.00 WIB"],
      ["tempat", "Tempat", "input", "mis. Ruang BK SMP Labschool Ciracas"], ["keperluan", "Keperluan", "textarea", "Tulis secara umum, mis. membicarakan perkembangan belajar dan kehadiran ananda."]] },
    rujukan: { tanggal: "Tanggal surat", ortuWajib: false, isian: [
      ["tujuan", "Dirujuk kepada", "input", "mis. Psikolog Puskesmas Kecamatan Ciracas"], ["masalah", "Permasalahan", "textarea", ""],
      ["upaya", "Upaya yang sudah dilakukan sekolah", "textarea", ""], ["alasan", "Alasan rujukan", "textarea", "mis. di luar kewenangan dan keahlian guru BK."]] },
    homevisit: { tanggal: "Tanggal kunjungan", ortuWajib: false, isian: [
      ["alamat", "Alamat yang dikunjungi", "input", ""], ["ditemui", "Pihak yang ditemui", "input", "mis. Ibu kandung (Ibu Sari)"],
      ["hasil", "Hasil kunjungan", "textarea", ""], ["kesepakatan", "Kesepakatan/tindak lanjut", "textarea", ""]] }
  };
  function jenisSurat() { return (document.querySelector("input[name=sl-jenis]:checked") || {}).value || "panggilan"; }
  function gambarIsianSurat() {
    var j = SURAT[jenisSurat()], simpan = {};
    $("sl-isian").querySelectorAll("[data-k]").forEach(function (el) { simpan[el.dataset.k] = el.value; });
    $("sl-tanggal-label").textContent = j.tanggal;
    $("sl-isian").innerHTML = j.isian.map(function (f) {
      var id = "sl-" + f[0];
      var input = f[2] === "textarea"
        ? '<textarea id="' + id + '" data-k="' + f[0] + '" rows="4" required></textarea>'
        : '<input id="' + id + '" data-k="' + f[0] + '" type="text" required>';
      return '<div class="field"><label for="' + id + '">' + esc(f[1]) + "</label>" + input + (f[3] ? '<span class="hint">' + esc(f[3]) + "</span>" : "") + "</div>";
    }).join("");
    $("sl-isian").querySelectorAll("[data-k]").forEach(function (el) { if (simpan[el.dataset.k]) el.value = simpan[el.dataset.k]; });
  }
  document.querySelectorAll("input[name=sl-jenis]").forEach(function (r) {
    r.addEventListener("change", function () { gambarIsianSurat(); $("btn-cetak-surat").hidden = true; $("btn-scan-surat").hidden = true; status($("surat-status"), ""); });
  });
  gambarIsianSurat();

  var suratLainTerakhir = null;
  $("form-surat").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = this, st = $("surat-status"), btn = f.querySelector("button[type=submit]");
    var bad = tandaiWajib(f);
    if (bad) { status(st, "Lengkapi kolom yang wajib diisi.", "err"); bad.focus(); return; }
    var data = { jenis: jenisSurat(), tanggal: $("sl-tanggal").value, nama: $("sl-nama").value, kelas: $("sl-kelas").value, ortu: $("sl-ortu").value };
    $("sl-isian").querySelectorAll("[data-k]").forEach(function (el) { data[el.dataset.k] = el.value; });
    var lampiran = ambilFile("sl-scan");
    sibuk(btn, true, "Menyimpan…"); status(st, "");
    api("simpanSurat", { data: data }).then(function (d) {
      if (!d.ok) { status(st, d.error || "Gagal menyimpan.", "err"); return; }
      data.id = d.id; data.guru = d.guru; suratLainTerakhir = data; dimuat.statistik = false;
      ["sl-nama", "sl-kelas", "sl-ortu", "sl-scan"].forEach(function (id) { $(id).value = ""; });
      $("sl-isian").querySelectorAll("[data-k]").forEach(function (el) { el.value = ""; });
      status(st, "Tersimpan dengan nomor " + d.id + ".", "ok");
      $("btn-cetak-surat").hidden = false; $("btn-scan-surat").hidden = false;
      return lampirkan(d.id, lampiran, st);
    }).catch(gagalKoneksi(st, "Gagal menyimpan karena koneksi. Data belum terkirim, coba lagi.")).finally(function () { sibuk(btn, false); });
  });
  $("btn-cetak-surat").addEventListener("click", function () { siapkanSurat(suratLainTerakhir.jenis, suratLainTerakhir); cetak(); });
  $("btn-scan-surat").addEventListener("click", function () {
    keScan(suratLainTerakhir.id);
  });

  /* ---------- Arsip scan ---------- */
  // Setiap scan disambungkan ke satu nomor dokumen (KJ-/SP-/PG-/RJ-/HV-...).
  // Beberapa foto digabung menjadi satu PDF sebelum diunggah.
  var MAKS_FILE = 10 * 1024 * 1024;
  var POLA_NOMOR = /^[A-Z]{2}-\d{8}-\d{3}$/;
  var dataScan = [];

  function ambilFile(id) { return Array.prototype.slice.call(($(id) || {}).files || []); }

  function keScan(nomor) {
    dimuat.nomor = false;
    pilihTab("scan");
    status($("scan-status"), "");
    muatNomor(nomor).then(function () { $("sc-file").focus(); });
  }

  function bacaBase64(blob) {
    return new Promise(function (ok, gagal) {
      var r = new FileReader();
      r.onload = function () { ok(String(r.result).split(",")[1] || ""); };
      r.onerror = function () { gagal(new Error("baca")); };
      r.readAsDataURL(blob);
    });
  }

  // Foto dari HP biasanya besar: perkecil ke sisi terpanjang 2000 px, format JPG.
  function perkecilFoto(file) {
    return new Promise(function (ok, gagal) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var skala = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement("canvas");
        c.width = Math.round(img.naturalWidth * skala); c.height = Math.round(img.naturalHeight * skala);
        var g = c.getContext("2d"); g.fillStyle = "#FFFFFF"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? ok({ blob: b, w: c.width, h: c.height }) : gagal(new Error("foto")); }, "image/jpeg", 0.82);
      };
      img.onerror = function () { URL.revokeObjectURL(url); gagal(new Error("foto")); };
      img.src = url;
    });
  }

  var jsPdfSiap = null;
  function muatJsPdf() {
    if (window.jspdf) return Promise.resolve();
    if (jsPdfSiap) return jsPdfSiap;
    jsPdfSiap = new Promise(function (ok, gagal) {
      var sc = document.createElement("script");
      sc.src = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";
      sc.onload = function () { ok(); };
      sc.onerror = function () { jsPdfSiap = null; gagal(new Error("Penggabung PDF gagal dimuat. Periksa koneksi lalu coba lagi.")); };
      document.head.appendChild(sc);
    });
    return jsPdfSiap;
  }

  // Semua foto -> satu PDF (satu foto per halaman A4). File PDF tetap apa adanya.
  function siapkanBerkas(files) {
    var foto = files.filter(function (f) { return /^image\//.test(f.type); });
    var pdf = files.filter(function (f) { return f.type === "application/pdf"; });
    var lain = files.filter(function (f) { return foto.indexOf(f) < 0 && pdf.indexOf(f) < 0; });
    if (lain.length) return Promise.reject(new Error(lain[0].name + " bukan PDF atau foto."));
    var besar = pdf.filter(function (f) { return f.size > MAKS_FILE; });
    if (besar.length) return Promise.reject(new Error(besar[0].name + " lebih dari 10 MB. Scan ulang dengan resolusi lebih rendah."));
    var hasil = pdf.map(function (f) { return bacaBase64(f).then(function (b64) { return { name: f.name, type: "application/pdf", data: b64 }; }); });
    if (foto.length === 1 && !pdf.length) {
      hasil.push(perkecilFoto(foto[0]).then(function (x) { return bacaBase64(x.blob); })
        .then(function (b64) { return { name: foto[0].name.replace(/\.[^.]+$/, "") + ".jpg", type: "image/jpeg", data: b64 }; }));
    } else if (foto.length) {
      hasil.push(muatJsPdf().then(function () {
        return Promise.all(foto.map(perkecilFoto));
      }).then(function (hal) {
        var doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4", compress: true });
        return hal.reduce(function (p, x, i) {
          return p.then(function () { return bacaBase64(x.blob); }).then(function (b64) {
            if (i) doc.addPage();
            var W = 210, H = 297, m = 8, sk = Math.min((W - 2 * m) / x.w, (H - 2 * m) / x.h);
            var w = x.w * sk, h = x.h * sk;
            doc.addImage("data:image/jpeg;base64," + b64, "JPEG", (W - w) / 2, (H - h) / 2, w, h);
          });
        }, Promise.resolve()).then(function () {
          var blob = doc.output("blob");
          if (blob.size > MAKS_FILE) throw new Error("Gabungan foto lebih dari 10 MB. Kurangi jumlah foto lalu coba lagi.");
          return bacaBase64(blob).then(function (b64) { return { name: "gabungan " + foto.length + " halaman.pdf", type: "application/pdf", data: b64 }; });
        });
      }));
    }
    return Promise.all(hasil).catch(function (err) {
      throw /foto/.test(err.message) && err.message.length < 8 ? new Error("Ada foto yang tidak bisa dibaca. Simpan sebagai JPG lalu coba lagi.") : err;
    });
  }

  // Unggah berkas untuk satu nomor. Dipakai form Arsip scan dan lampiran di setiap form.
  function unggahUntuk(nomor, files, keterangan, st) {
    if (!files.length) return Promise.resolve([]);
    status(st, "Menyiapkan file…", "");
    return siapkanBerkas(files).then(function (berkas) {
      var ids = [];
      return berkas.reduce(function (p, b, i) {
        return p.then(function () {
          status(st, berkas.length > 1 ? "Mengunggah " + (i + 1) + " dari " + berkas.length + "…" : "Mengunggah scan…", "");
          return api("unggahScan", { data: { nomor: nomor, keterangan: keterangan || "", file: b } });
        }).then(function (d) { if (!d.ok) throw new Error(d.error || "Gagal mengunggah."); ids.push(d.id); });
      }, Promise.resolve()).then(function () { dimuat.scan = false; return ids; });
    });
  }

  // Setelah laporan/surat tersimpan: lampirkan scan ke nomornya (jika ada file).
  function lampirkan(nomor, files, st) {
    dimuat.nomor = false;
    if (!files.length) return;
    return unggahUntuk(nomor, files, "", st).then(function () {
      status(st, "Tersimpan dengan nomor " + nomor + ", scan terlampir.", "ok");
    }).catch(function (err) {
      if (err.message === "auth") throw err;
      status(st, "Tersimpan dengan nomor " + nomor + ", tetapi scan gagal diunggah (" + (err.message === "Failed to fetch" ? "koneksi terputus" : err.message) + "). Unggah ulang lewat menu Arsip scan dengan nomor ini.", "err");
    });
  }

  // Dropdown nomor dokumen: dikelompokkan per jenis, terbaru di atas.
  var dataNomor = [], janjiNomor = null;
  var URUT_JENIS = ["Laporan kejadian", "Surat perjanjian", "Surat panggilan orang tua", "Surat rujukan", "Berita acara home visit"];
  function muatNomor(pilih) {
    var sel = $("sc-nomor"), lama = pilih || sel.value;
    if (dimuat.nomor && janjiNomor) return janjiNomor.then(function () { if (lama) { sel.value = lama; infoNomor(); } });
    sel.innerHTML = '<option value="">Memuat daftar nomor…</option>';
    janjiNomor = api("daftarNomor").then(function (d) {
      dataNomor = (d && d.items) || [];
      dimuat.nomor = true;
      if (!dataNomor.length) { sel.innerHTML = '<option value="">Belum ada laporan atau surat</option>'; infoNomor(); return; }
      var grup = {};
      dataNomor.forEach(function (x) { (grup[x.jenis] = grup[x.jenis] || []).push(x); });
      var urut = URUT_JENIS.filter(function (j) { return grup[j]; }).concat(Object.keys(grup).filter(function (j) { return URUT_JENIS.indexOf(j) < 0; }));
      sel.innerHTML = '<option value="">Pilih nomor dokumen</option>' + urut.map(function (j) {
        return '<optgroup label="' + esc(j) + '">' + grup[j].map(function (x) {
          return '<option value="' + esc(x.nomor) + '">' + esc(x.nomor + " · " + x.nama + " (" + x.kelas + ")" + (x.scan ? " · ✓ " + x.scan + " scan" : "")) + "</option>";
        }).join("") + "</optgroup>";
      }).join("");
      if (lama) sel.value = lama;
      infoNomor();
    }).catch(function (err) {
      dimuat.nomor = false;
      if (err.message !== "auth") sel.innerHTML = '<option value="">Gagal memuat daftar. Buka ulang menu ini.</option>';
    });
    return janjiNomor;
  }
  function infoNomor() {
    var v = $("sc-nomor").value, info = $("sc-info");
    var x = dataNomor.filter(function (d) { return d.nomor === v; })[0];
    if (!x) { info.textContent = "Pilih laporan atau surat yang akan dilampiri scan. Yang terbaru ada di atas."; info.className = "hint"; return; }
    info.textContent = "✓ " + x.jenis + " · " + x.nama + " (" + x.kelas + ") · " + (x.tanggal ? tglPanjang(x.tanggal) : "-") + (x.scan ? " · sudah ada " + x.scan + " scan" : " · belum ada scan");
    info.className = "hint hint-ok";
  }
  $("sc-nomor").addEventListener("change", infoNomor);

  var ukuranTeks = function (b) { return b > 1048576 ? (b / 1048576).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(b / 1024)) + " KB"; };
  $("sc-file").addEventListener("change", function () {
    var files = ambilFile("sc-file"), ul = $("sc-pilihan"), nFoto = files.filter(function (f) { return /^image\//.test(f.type); }).length;
    if (files.length && /file/.test($("scan-status").textContent)) status($("scan-status"), "");
    ul.hidden = !files.length;
    ul.innerHTML = files.map(function (f, i) {
      return "<li>" + (files.length > 1 ? "Hal. " + (i + 1) + ": " : "") + esc(f.name) + ' <span class="muted">(' + ukuranTeks(f.size) + ")</span></li>";
    }).join("") + (nFoto > 1 ? '<li class="muted">' + nFoto + " foto akan digabung menjadi satu PDF.</li>" : "");
  });

  $("form-scan").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = this, st = $("scan-status"), btn = f.querySelector("button[type=submit]");
    var bad = tandaiWajib(f);
    if (bad) { status(st, bad.type === "file" ? "Pilih file yang akan diunggah." : "Pilih nomor dokumen.", "err"); bad.focus(); return; }
    var nomor = $("sc-nomor").value;
    if (!POLA_NOMOR.test(nomor)) { status(st, "Pilih nomor dokumen dari daftar.", "err"); $("sc-nomor").focus(); return; }
    sibuk(btn, true, "Mengunggah…");
    unggahUntuk(nomor, ambilFile("sc-file"), $("sc-ket").value.trim(), st).then(function (ids) {
      f.reset(); $("sc-pilihan").hidden = true; $("sc-pilihan").innerHTML = "";
      dimuat.nomor = false; muatNomor(nomor);
      status(st, "Tersimpan untuk " + nomor + " (" + ids.join(", ") + ").", "ok");
      $("cari-scan").value = nomor; muatScan();
    }).catch(function (err) {
      if (err.message === "auth") return;
      status(st, (err.message === "Failed to fetch" ? "Koneksi terputus saat mengunggah." : err.message) + " Coba lagi.", "err");
    }).finally(function () { sibuk(btn, false); });
  });

  function muatScan() {
    var box = $("scan-list"), q = $("cari-scan").value.trim();
    box.innerHTML = '<p class="muted">Memuat…</p>';
    api("daftarScan", { cari: q }).then(function (d) {
      dimuat.scan = true;
      dataScan = d.items || [];
      if (!dataScan.length) {
        box.innerHTML = '<div class="kosong"><strong>' + (q ? 'Tidak ada dokumen untuk "' + esc(q) + '".' : "Belum ada dokumen yang diunggah.") + "</strong><span>" +
          (q ? "Periksa ejaan nama atau nomor." : "Unggah scan surat perjanjian atau laporan lewat formulir di atas.") + "</span></div>";
        return;
      }
      box.innerHTML = '<div class="table-wrap"><table><thead><tr><th scope=col>Tanggal</th><th scope=col>Dokumen</th><th scope=col>Siswa</th><th scope=col>Oleh</th><th scope=col><span class=sr-only>Aksi</span></th></tr></thead><tbody>' +
        dataScan.map(function (x, i) {
          return "<tr><td>" + esc(x.tanggal ? tglPanjang(x.tanggal) : "-") + "</td><td><strong>" + esc(x.jenis) + "</strong><br><span class=muted>" + esc([x.id, x.nomor && "terkait " + x.nomor, x.keterangan].filter(Boolean).join(" · ")) + "</span></td><td>" +
            esc(x.nama) + " (" + esc(x.kelas) + ")</td><td>" + esc(x.oleh) + '</td><td class="sel-scan"><button type="button" class="btn-mini" data-lihat="' + esc(x.id) + '">Lihat</button> <button type="button" class="btn-mini btn-hapus" data-hapus="' + esc(x.id) + '">Hapus</button></td></tr>';
        }).join("") + "</tbody></table></div>";
    }).catch(function (err) { if (err.message !== "auth") box.innerHTML = '<p class="muted">Gagal memuat. Coba lagi.</p>'; });
  }
  $("form-cari-scan").addEventListener("submit", function (e) { e.preventDefault(); muatScan(); });

  var urlLihat = null;
  function lihatScan(id, btn) {
    sibuk(btn, true, "Membuka…");
    api("lihatScan", { id: id }).then(function (d) {
      if (!d.ok) { alertSingkat(btn, d.error); return; }
      var bin = atob(d.data), arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      if (urlLihat) URL.revokeObjectURL(urlLihat);
      urlLihat = URL.createObjectURL(new Blob([arr], { type: d.mime }));
      var v = $("scan-viewer");
      $("scan-viewer-judul").textContent = d.nama;
      $("scan-unduh").href = urlLihat; $("scan-unduh").setAttribute("download", d.nama);
      $("scan-viewer-isi").innerHTML = /^image\//.test(d.mime)
        ? '<img src="' + urlLihat + '" alt="' + esc(d.nama) + '">'
        : '<iframe src="' + urlLihat + '" title="' + esc(d.nama) + '"></iframe><p class="muted" style="margin:8px 0 0">PDF tidak tampil? Tekan Unduh untuk membukanya.</p>';
      v.hidden = false;
      v.scrollIntoView({ behavior: "smooth", block: "start" });
      $("scan-viewer-judul").focus({ preventScroll: true });
    }).catch(function (err) { if (err.message !== "auth") alertSingkat(btn, "Gagal membuka. Coba lagi."); })
      .finally(function () { sibuk(btn, false); });
  }
  function alertSingkat(btn, pesan) {
    var p = document.createElement("span"); p.className = "form-status err"; p.setAttribute("role", "status"); p.textContent = " " + pesan;
    btn.insertAdjacentElement("afterend", p); setTimeout(function () { p.remove(); }, 5000);
  }
  $("scan-tutup").addEventListener("click", function () {
    $("scan-viewer").hidden = true; $("scan-viewer-isi").innerHTML = "";
    if (urlLihat) { URL.revokeObjectURL(urlLihat); urlLihat = null; }
  });

  $("scan-list").addEventListener("click", function (e) {
    var l = e.target.closest("button[data-lihat]"); if (l) { lihatScan(l.dataset.lihat, l); return; }
    var h = e.target.closest("button[data-hapus]"); if (!h) return;
    if (h.dataset.yakin !== "1") {
      h.dataset.yakin = "1"; h.textContent = "Yakin hapus " + h.dataset.hapus + "?";
      setTimeout(function () { if (h.isConnected && h.dataset.yakin === "1") { h.dataset.yakin = ""; h.textContent = "Hapus"; } }, 6000);
      return;
    }
    sibuk(h, true, "Menghapus…");
    api("hapusScan", { id: h.dataset.hapus }).then(function (d) {
      if (!d.ok) { sibuk(h, false); h.dataset.yakin = ""; h.textContent = "Hapus"; alertSingkat(h, d.error); return; }
      muatScan();
    }).catch(function (err) { if (err.message !== "auth") { sibuk(h, false); h.dataset.yakin = ""; h.textContent = "Hapus"; alertSingkat(h, "Gagal menghapus."); } });
  });

  /* ---------- Tes minat karier (RIASEC) ---------- */
  var NAMA_TIPE = { R: ["Realistis", "#C2410C"], I: ["Investigatif", "#1D4ED8"], A: ["Artistik", "#7C3AED"], S: ["Sosial", "#15803D"], E: ["Wirausaha", "#B91C1C"], C: ["Konvensional", "#0F766E"] };
  function hurufKode(k) {
    return '<span class="kode-minat">' + String(k || "").split("").map(function (h) { var t = NAMA_TIPE[h]; return t ? '<b style="background:' + t[1] + '" title="' + t[0] + '">' + h + "</b>" : ""; }).join("") + "</span>";
  }
  function muatMinat() {
    var box = $("minat-isi"), sel = $("minat-kelas"), kelas = sel.value;
    box.innerHTML = '<p class="muted">Memuat…</p>';
    api("daftarMinat", { kelas: kelas }).then(function (d) {
      if (!d.ok) { box.innerHTML = '<p class="muted">' + esc(d.error) + "</p>"; return; }
      dimuat.minat = true;
      var ada = [].slice.call(sel.options).map(function (o) { return o.value; });
      (d.kelas || []).forEach(function (k) { if (ada.indexOf(k) < 0) { var o = document.createElement("option"); o.value = k; o.textContent = k; sel.appendChild(o); } });
      sel.value = kelas;
      if (!d.items.length) {
        box.innerHTML = '<div class="kosong"><strong>' + (kelas ? "Belum ada siswa kelas " + esc(kelas) + " yang mengerjakan tes." : "Belum ada siswa yang mengerjakan tes minat.") + '</strong><span>Bagikan tautan tes kepada siswa, misalnya saat layanan klasikal karier.</span></div>';
        return;
      }
      var dom = {}; Object.keys(NAMA_TIPE).forEach(function (k) { dom[k] = 0; });
      d.items.forEach(function (x) { var k = x.kodeMinat.charAt(0); if (dom[k] !== undefined) dom[k]++; });
      box.innerHTML = '<div class="tiles tiles-3"><div class="tile"><span class="tile-n">' + d.items.length + '</span><span class="tile-l">Siswa mengerjakan tes' + (kelas ? " (kelas " + esc(kelas) + ")" : "") + "</span></div></div>" +
        bars("Tipe minat terkuat", Object.keys(dom).map(function (k) { return { label: k + " · " + NAMA_TIPE[k][0], n: dom[k] }; }), { nol: true }) +
        '<div class="table-wrap" style="margin-top:16px"><table><thead><tr><th scope=col>Tanggal</th><th scope=col>Siswa</th><th scope=col>Kode minat</th><th scope=col>Skor R-I-A-S-E-C</th><th scope=col>Rencana / cita-cita</th><th scope=col><span class=sr-only>Aksi</span></th></tr></thead><tbody>' +
        d.items.map(function (x) {
          return "<tr><td>" + esc(x.tanggal ? tglPanjang(x.tanggal) : "-") + "</td><td>" + esc(x.nama) + " (" + esc(x.kelas) + ")<br><span class=muted>" + esc([x.jk, x.usia && x.usia + " th"].filter(Boolean).join(", ")) + "</span></td><td>" + hurufKode(x.kodeMinat) + (x.seri ? '<br><span class="muted">ada skor seri</span>' : "") +
            "</td><td>" + ["R", "I", "A", "S", "E", "C"].map(function (k) { return x.skor[k]; }).join("-") + "</td><td>" + esc([x.rencana, x.cita].filter(Boolean).join(" · ") || "-") +
            '</td><td><a class="btn-mini" style="display:inline-flex;align-items:center;text-decoration:none" target="_blank" rel="noopener" href="tes-minat.html?kode=' + encodeURIComponent(x.kode) + '">Lihat hasil</a></td></tr>';
        }).join("") + "</tbody></table></div>";
    }).catch(function (err) { if (err.message !== "auth") box.innerHTML = '<p class="muted">Gagal memuat. Coba lagi.</p>'; });
  }
  $("minat-kelas").addEventListener("change", muatMinat);
  $("minat-muat").addEventListener("click", muatMinat);

  /* ---------- Laporan bulanan ---------- */
  (function () { var d = new Date(); $("lb-bulan").value = d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2); })();
  function inisial(n) { return String(n || "").trim().split(/\s+/).filter(String).map(function (w) { return w.charAt(0).toUpperCase() + "."; }).join(" "); }
  function tabelLap(kepala, baris) {
    return '<table class="lap"><thead><tr>' + kepala.map(function (k) { return "<th>" + esc(k) + "</th>"; }).join("") + "</tr></thead><tbody>" +
      baris.map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + esc(c) + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table>";
  }
  TEMPLATE.bulanan = function (d) {
    var st = d.statistik, namaBulan = BULAN[+d.bulan.slice(5) - 1] + " " + d.bulan.slice(0, 4);
    var lay = st.layanan.filter(function (r) { return r.label !== "Survei kepuasan"; });
    var catPerk = (lay.filter(function (r) { return r.label === "Catatan perkembangan kasus"; })[0] || {}).n || 0;
    var kat = st.kategori.filter(function (r) { return r.n; });
    var h = '<h2 class="surat-judul">LAPORAN BULANAN LAYANAN BIMBINGAN DAN KONSELING</h2><p class="surat-no">Bulan ' + esc(namaBulan) + "</p>" +
      p("Periode " + tglPanjang(d.dari) + " sampai " + tglPanjang(d.sampai) + ". Data diambil otomatis dari web BK dan dashboard guru BK SMP Labschool Ciracas.") +
      "<h3>A. Ringkasan layanan</h3>" + tabelLap(["Jenis layanan atau catatan", "Jumlah"], lay.map(function (r) { return [r.label, r.n]; })) +
      "<h3>B. Laporan kejadian per kategori</h3>" + (kat.length ? tabelLap(["Kategori", "Jumlah"], kat.map(function (r) { return [r.label, r.n]; })) : p("Tidak ada laporan kejadian pada bulan ini.")) +
      (st.tingkat.length ? tabelLap(["Tingkat", "Jumlah kasus"], st.tingkat.map(function (r) { return [r.label, r.n]; })) : "") +
      "<h3>C. Daftar kasus bulan ini</h3>" + (d.kasus.length
        ? tabelLap(["No", "Nomor", "Tanggal", "Siswa", "Kelas", "Kategori", "Status"], d.kasus.map(function (k, i) {
            return [i + 1, k.nomor, tglPanjang(k.tanggal), d.namaLengkap ? k.nama : inisial(k.nama), k.kelas, k.kategori, k.status];
          }))
        : p("Tidak ada kasus baru pada bulan ini.")) +
      "<h3>D. Pemantauan kasus</h3>" + p("Kasus yang masih didampingi saat laporan ini dibuat: " + d.kasusAktif + (d.terlambat ? " (" + d.terlambat + " melewati jadwal pantau)" : "") + ". Catatan perkembangan yang ditulis pada bulan ini: " + catPerk + ".") +
      "<h3>E. Survei kepuasan layanan</h3>" + (st.survei.n
        ? p(st.survei.n + " responden. Rata-rata merasa terbantu " + String(st.survei.terbantu).replace(".", ",") + " dari 5, merasa nyaman " + String(st.survei.nyaman).replace(".", ",") + " dari 5, dan " + st.survei.kembaliPersen + "% bersedia datang lagi.")
        : p("Belum ada survei pada bulan ini.")) +
      "<h3>F. Kegiatan harian guru BK (jurnal)</h3>" + ((st.jurnal || []).some(function (r) { return r.n; })
        ? tabelLap(["Jenis kegiatan", "Jumlah"], st.jurnal.filter(function (r) { return r.n; }).map(function (r) { return [r.label, r.n]; }))
        : p("Belum ada kegiatan yang dicatat di jurnal harian bulan ini.")) +
      (d.catatan ? "<h3>G. Catatan dan rencana bulan depan</h3>" + blok(d.catatan) : "") +
      tempatTgl(hariIni()) + '<div class="ttd">' + ttd("Mengetahui,<br>Kepala SMP Labschool Ciracas", d.kepsek) + ttd("Guru BK,", d.guru) + "</div>";
    return h;
  };
  $("form-bulanan").addEventListener("submit", function (e) {
    e.preventDefault();
    var st = $("bulanan-status"), btn = this.querySelector("button[type=submit]");
    if (!$("lb-bulan").value) { status(st, "Pilih bulan laporan.", "err"); $("lb-bulan").focus(); return; }
    sibuk(btn, true, "Menyiapkan…"); status(st, "");
    api("laporanBulanan", { bulan: $("lb-bulan").value }).then(function (d) {
      if (!d.ok) { status(st, d.error || "Gagal menyiapkan laporan.", "err"); return; }
      d.namaLengkap = $("lb-nama").checked; d.catatan = $("lb-catatan").value.trim(); d.kepsek = $("lb-kepsek").value.trim(); d.guru = sesi.nama;
      siapkanSurat("bulanan", d);
      status(st, "Laporan siap. Jendela cetak terbuka; pilih Simpan sebagai PDF bila ingin menyimpan file.", "ok");
      cetak();
    }).catch(gagalKoneksi(st)).finally(function () { sibuk(btn, false); });
  });

  /* ---------- Statistik ---------- */
  var statTerakhir = null;
  (function () {
    var d = new Date(), y = d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1;
    $("st-dari").value = y + "-07-01"; $("st-sampai").value = hariIni();
  })();

  function bars(judulTeks, rows, opsi) {
    opsi = opsi || {};
    var data = rows.filter(function (r) { return opsi.nol || r.n > 0; });
    if (!data.length) return '<section class="stat-blok"><h3>' + esc(judulTeks) + '</h3><p class="muted">Belum ada data pada periode ini.</p></section>';
    var max = Math.max.apply(null, data.map(function (r) { return r.n; })) || 1;
    return '<section class="stat-blok"><h3>' + esc(judulTeks) + '</h3><ul class="sbars">' + data.map(function (r) {
      var lab = opsi.label ? opsi.label(r.label) : r.label;
      return '<li title="' + esc(lab) + ": " + r.n + '"><span class="sbar-label">' + esc(lab) + '</span><span class="sbar-track"><span class="sbar-fill" style="width:' +
        Math.max(r.n ? 2 : 0, Math.round(r.n / max * 100)) + '%"></span></span><span class="sbar-n">' + r.n + "</span></li>";
    }).join("") + "</ul></section>";
  }

  function muatStatistik() {
    var st = $("statistik-status"), box = $("statistik-isi");
    status(st, ""); box.innerHTML = '<p class="muted">Menghitung…</p>';
    api("statistik", { dari: $("st-dari").value, sampai: $("st-sampai").value }).then(function (d) {
      if (!d.ok) { status(st, d.error, "err"); box.innerHTML = ""; return; }
      dimuat.statistik = true; statTerakhir = d; setBadge(d.baru);
      var total = d.layanan.filter(function (r) { return r.label !== "Survei kepuasan"; }).reduce(function (a, r) { return a + r.n; }, 0);
      var kej = (d.layanan.filter(function (r) { return r.label === "Laporan kejadian"; })[0] || {}).n || 0;
      var belum = Object.keys(d.baru).reduce(function (a, k) { return a + d.baru[k]; }, 0);
      box.innerHTML =
        '<p class="stat-periode">Periode ' + esc(tglPanjang(d.dari)) + " – " + esc(tglPanjang(d.sampai)) + "</p>" +
        '<div class="tiles">' +
        '<div class="tile"><span class="tile-n">' + total + '</span><span class="tile-l">Layanan & catatan BK</span></div>' +
        '<div class="tile"><span class="tile-n">' + kej + '</span><span class="tile-l">Laporan kejadian</span></div>' +
        '<div class="tile"><span class="tile-n">' + belum + '</span><span class="tile-l">Isian web belum ditangani (semua waktu)</span></div>' +
        '<div class="tile"><span class="tile-n">' + (d.survei.n ? d.survei.terbantu.toString().replace(".", ",") : "–") + '</span><span class="tile-l">Rata-rata "terbantu" dari 5 (' + d.survei.n + " survei)</span></div>" +
        "</div>" +
        '<div class="stat-grid">' +
        bars("Layanan dan catatan per jenis", d.layanan.filter(function (r) { return r.label !== "Survei kepuasan"; }), { nol: true }) +
        bars("Jumlah per bulan", d.perBulan, { label: bulanLabel }) +
        bars("Laporan kejadian per kategori", d.kategori) +
        bars("Laporan kejadian per tingkat kelas", d.tingkat) +
        bars("Jenis perundungan yang dilaporkan", d.jenisPerundungan) +
        (d.minat ? bars("Tipe minat terkuat (tes minat karier)", d.minat) : "") +
        (d.jurnal ? bars("Kegiatan di jurnal harian", d.jurnal) : "") +
        '<section class="stat-blok"><h3>Survei kepuasan</h3>' + (d.survei.n
          ? '<dl class="isian"><dt>Jumlah responden</dt><dd>' + d.survei.n + "</dd><dt>Rata-rata merasa terbantu</dt><dd>" + d.survei.terbantu.toString().replace(".", ",") + " dari 5</dd><dt>Rata-rata merasa nyaman</dt><dd>" + d.survei.nyaman.toString().replace(".", ",") + " dari 5</dd><dt>Mau datang lagi</dt><dd>" + d.survei.kembaliPersen + "%</dd></dl>"
          : '<p class="muted">Belum ada survei pada periode ini.</p>') + "</section>" +
        "</div>";
    }).catch(function (err) { if (err.message !== "auth") { box.innerHTML = ""; status(st, "Gagal memuat statistik. Coba lagi.", "err"); } });
  }
  $("form-statistik").addEventListener("submit", function (e) {
    e.preventDefault();
    if ($("st-dari").value && $("st-sampai").value && $("st-dari").value > $("st-sampai").value) { status($("statistik-status"), "Tanggal awal harus sebelum tanggal akhir.", "err"); return; }
    muatStatistik();
  });
  $("st-cetak").addEventListener("click", function () { if (!statTerakhir) return; document.body.classList.add("mode-cetak-stat"); window.print(); });
  $("st-salin").addEventListener("click", function () {
    var d = statTerakhir, st = $("statistik-status");
    if (!d) return;
    var baris = ["Rekap layanan BK SMP Labschool Ciracas", "Periode " + tglPanjang(d.dari) + " – " + tglPanjang(d.sampai), ""];
    baris.push("Layanan dan catatan:"); d.layanan.forEach(function (r) { baris.push("- " + r.label + ": " + r.n); });
    var kat = d.kategori.filter(function (r) { return r.n; });
    if (kat.length) { baris.push("", "Laporan kejadian per kategori:"); kat.forEach(function (r) { baris.push("- " + r.label + ": " + r.n); }); }
    if (d.tingkat.length) { baris.push("", "Laporan kejadian per tingkat:"); d.tingkat.forEach(function (r) { baris.push("- " + r.label + ": " + r.n); }); }
    if (d.survei.n) baris.push("", "Survei kepuasan (" + d.survei.n + " responden): terbantu " + d.survei.terbantu + "/5, nyaman " + d.survei.nyaman + "/5, mau datang lagi " + d.survei.kembaliPersen + "%");
    var teks = baris.join("\n");
    (navigator.clipboard ? navigator.clipboard.writeText(teks) : Promise.reject())
      .then(function () { status(st, "Ringkasan disalin. Tempel di laporan Anda.", "ok"); })
      .catch(function () { status(st, "Tidak bisa menyalin otomatis di browser ini.", "err"); });
  });

  /* ---------- Riwayat ---------- */
  var dataRiwayat = { kejadian: [], perjanjian: [], surat: [] };
  var KEPALA = {
    kejadian: "<tr><th scope=col>Tanggal</th><th scope=col>Siswa</th><th scope=col>Kategori</th><th scope=col>Status</th><th scope=col>Oleh</th><th scope=col>Scan</th></tr>",
    perjanjian: "<tr><th scope=col>Tanggal</th><th scope=col>Siswa</th><th scope=col>Poin</th><th scope=col>Oleh</th><th scope=col>Scan</th><th scope=col><span class=sr-only>Aksi</span></th></tr>",
    surat: "<tr><th scope=col>Tanggal</th><th scope=col>Jenis</th><th scope=col>Siswa</th><th scope=col>Oleh</th><th scope=col>Scan</th><th scope=col><span class=sr-only>Aksi</span></th></tr>"
  };
  function barisRiwayat(j, r, i) {
    var siswa = "<td>" + esc(r["Nama siswa"]) + " (" + esc(r["Kelas"]) + ")</td>";
    var btn = '<td><button type="button" class="btn-mini" data-j="' + j + '" data-i="' + i + '">Cetak</button></td>';
    var scan = '<td class="sel-scan">' + (r._scan ? '<button type="button" class="btn-mini" data-lihat-nomor="' + esc(r["ID"]) + '">' + r._scan + " file</button> " : "") +
      '<button type="button" class="btn-mini" data-scan-j="' + j + '" data-i="' + i + '">Unggah</button></td>';
    if (j === "kejadian") return "<tr><td>" + esc(r["Tanggal kejadian"]) + "</td>" + siswa + "<td>" + esc(r["Kategori"]) + "</td><td>" + esc(r["Status"]) + "</td><td>" + esc(r["Diinput oleh"]) + "</td>" + scan + "</tr>";
    if (j === "perjanjian") return "<tr><td>" + esc(r["Tanggal perjanjian"]) + "</td>" + siswa + "<td>" + String(r["Poin kesepakatan"]).split("\n").length + " poin</td><td>" + esc(r["Diinput oleh"]) + "</td>" + scan + btn + "</tr>";
    return "<tr><td>" + esc(r["Tanggal surat"]) + "</td><td>" + esc(r["Jenis surat"]) + "</td>" + siswa + "<td>" + esc(r["Diinput oleh"]) + "</td>" + scan + btn + "</tr>";
  }
  function muatRiwayat() {
    ["kejadian", "perjanjian", "surat"].forEach(function (j) {
      var box = $("riwayat-" + j);
      box.innerHTML = '<p class="muted">Memuat…</p>';
      api("daftar", { jenis: j }).then(function (d) {
        dataRiwayat[j] = d.rows || [];
        if (!dataRiwayat[j].length) { box.innerHTML = '<p class="muted">Belum ada data.</p>'; return; }
        box.innerHTML = '<div class="table-wrap"><table><thead>' + KEPALA[j] + "</thead><tbody>" +
          dataRiwayat[j].map(function (r, i) { return barisRiwayat(j, r, i); }).join("") + "</tbody></table></div>";
      }).catch(function (err) { if (err.message !== "auth") box.innerHTML = '<p class="muted">Gagal memuat. Coba lagi.</p>'; });
    });
  }
  $("tab-riwayat").addEventListener("click", function (e) {
    var sb = e.target.closest("button[data-scan-j]");
    if (sb) {
      keScan(dataRiwayat[sb.dataset.scanJ][+sb.dataset.i]["ID"]);
      return;
    }
    var lb = e.target.closest("button[data-lihat-nomor]");
    if (lb) { $("cari-scan").value = lb.dataset.lihatNomor; dimuat.scan = false; pilihTab("scan"); return; }
    var b = e.target.closest("button[data-j]"); if (!b) return;
    var r = dataRiwayat[b.dataset.j][+b.dataset.i];
    if (b.dataset.j === "perjanjian") {
      siapkanSurat("perjanjian", { id: r["ID"], nama: r["Nama siswa"], kelas: r["Kelas"], tanggal: r["Tanggal perjanjian"], poin: r["Poin kesepakatan"], ortu: r["Nama orang tua/wali"], guru: r["Diinput oleh"] });
    } else {
      var x = {}; try { x = JSON.parse(r["Data cetak (jangan diubah)"] || "{}"); } catch (err) {}
      if (!TEMPLATE[x.jenis]) return;
      x.id = r["ID"]; x.nama = r["Nama siswa"]; x.kelas = r["Kelas"]; x.tanggal = r["Tanggal surat"]; x.ortu = r["Nama orang tua/wali"]; x.guru = r["Diinput oleh"];
      siapkanSurat(x.jenis, x);
    }
    cetak();
  });
  $("btn-muat-ulang").addEventListener("click", muatRiwayat);

  /* ---------- Jurnal harian ---------- */
  var JURNAL_JENIS = ["Layanan klasikal", "Bimbingan kelompok", "Konseling individual", "Konseling kelompok", "Konsultasi orang tua",
    "Konsultasi guru/wali kelas", "Mediasi", "Home visit", "Asesmen/tes", "Koordinasi/rapat", "Administrasi BK", "Lainnya"];
  $("j-jenis").innerHTML = JURNAL_JENIS.map(function (j) { return "<option>" + esc(j) + "</option>"; }).join("");
  (function () { var d = new Date(); $("jl-bulan").value = d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2); })();
  var dataJurnal = [];

  function rentangBulan(ym) {
    var p2 = String(ym || "").split("-"); if (p2.length !== 2) return null;
    var akhir = new Date(+p2[0], +p2[1], 0).getDate();
    return { dari: ym + "-01", sampai: ym + "-" + ("0" + akhir).slice(-2) };
  }
  function jurnalTersaring() {
    var g = $("jl-guru").value;
    return dataJurnal.filter(function (x) { return !g || x.oleh === g; });
  }
  function gambarJurnal() {
    var box = $("jurnal-list"), list = jurnalTersaring();
    if (!list.length) {
      box.innerHTML = '<div class="kosong"><strong>Belum ada kegiatan di bulan ini.</strong><span>Catat kegiatan lewat formulir di atas. Jurnal bisa diisi di hari yang sama atau menyusul.</span></div>';
      return;
    }
    box.innerHTML = '<div class="table-wrap"><table><thead><tr><th scope=col>Tanggal</th><th scope=col>Kegiatan</th><th scope=col>Uraian dan hasil</th><th scope=col>Oleh</th><th scope=col><span class=sr-only>Aksi</span></th></tr></thead><tbody>' +
      list.map(function (x) {
        return "<tr><td>" + esc(tglPanjang(x.tanggal)) + (x.jam ? "<br><span class=muted>" + esc(x.jam) + "</span>" : "") + "</td><td><strong>" + esc(x.jenis) + "</strong>" +
          (x.sasaran ? "<br><span class=muted>" + esc(x.sasaran) + "</span>" : "") + '</td><td class="pre-wrap">' + esc(x.uraian) +
          (x.hasil ? '<br><span class="muted">Hasil: ' + esc(x.hasil) + "</span>" : "") + (x.tindak ? '<br><span class="muted">Tindak lanjut: ' + esc(x.tindak) + "</span>" : "") +
          "</td><td>" + esc(x.oleh) + '</td><td><button type="button" class="btn-mini btn-hapus" data-hapus-jurnal="' + esc(x.id) + '">Hapus</button></td></tr>';
      }).join("") + "</tbody></table></div>";
  }
  function muatJurnal() {
    var r = rentangBulan($("jl-bulan").value), box = $("jurnal-list"), st = $("jurnal-lihat-status");
    if (!r) { status(st, "Pilih bulan.", "err"); return Promise.resolve(); }
    box.innerHTML = '<p class="muted">Memuat…</p>'; status(st, "");
    return api("daftarJurnal", { dari: r.dari, sampai: r.sampai }).then(function (d) {
      if (!d.ok) { box.innerHTML = ""; status(st, d.error, "err"); return; }
      dimuat.jurnal = true; dataJurnal = d.items || [];
      var guru = {}, sel = $("jl-guru"), pilih = sel.value;
      dataJurnal.forEach(function (x) { if (x.oleh) guru[x.oleh] = 1; });
      if (sesi && sesi.nama) guru[sesi.nama] = 1;
      sel.innerHTML = '<option value="">Semua guru BK</option>' + Object.keys(guru).sort().map(function (g) { return "<option>" + esc(g) + "</option>"; }).join("");
      sel.value = pilih;
      gambarJurnal();
    }).catch(function (err) { if (err.message !== "auth") { box.innerHTML = ""; status(st, "Gagal memuat jurnal. Coba lagi.", "err"); } });
  }
  $("form-jurnal").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = this, st = $("jurnal-status"), btn = f.querySelector("button[type=submit]");
    var bad = tandaiWajib(f);
    if (bad) { status(st, "Isi tanggal dan uraian kegiatan.", "err"); bad.focus(); return; }
    var data = { tanggal: $("j-tanggal").value, jenis: $("j-jenis").value, jam: $("j-jam").value, sasaran: $("j-sasaran").value,
      uraian: $("j-uraian").value, hasil: $("j-hasil").value, tindak: $("j-tindak").value };
    sibuk(btn, true, "Menyimpan…"); status(st, "");
    api("simpanJurnal", { data: data }).then(function (d) {
      if (!d.ok) { status(st, d.error || "Gagal menyimpan.", "err"); return; }
      ["j-jam", "j-sasaran", "j-uraian", "j-hasil", "j-tindak"].forEach(function (id) { $(id).value = ""; });
      status(st, "Tersimpan di jurnal (" + d.id + ").", "ok"); dimuat.statistik = false;
      $("jl-bulan").value = data.tanggal.slice(0, 7);
      return muatJurnal();
    }).catch(gagalKoneksi(st, "Gagal menyimpan karena koneksi. Coba lagi.")).finally(function () { sibuk(btn, false); });
  });
  $("form-jurnal-lihat").addEventListener("submit", function (e) { e.preventDefault(); muatJurnal(); });
  $("jl-guru").addEventListener("change", gambarJurnal);
  $("jurnal-list").addEventListener("click", function (e) {
    var h = e.target.closest("button[data-hapus-jurnal]"); if (!h) return;
    if (h.dataset.yakin !== "1") {
      h.dataset.yakin = "1"; h.textContent = "Yakin hapus?";
      setTimeout(function () { if (h.isConnected && h.dataset.yakin === "1") { h.dataset.yakin = ""; h.textContent = "Hapus"; } }, 6000);
      return;
    }
    sibuk(h, true, "Menghapus…");
    api("hapusJurnal", { id: h.dataset.hapusJurnal }).then(function (d) {
      if (!d.ok) { sibuk(h, false); alertSingkat(h, d.error); return; }
      dimuat.statistik = false; muatJurnal();
    }).catch(function (err) { if (err.message !== "auth") { sibuk(h, false); alertSingkat(h, "Gagal menghapus."); } });
  });
  TEMPLATE.jurnal = function (d) {
    var nb = BULAN[+d.bulan.slice(5) - 1] + " " + d.bulan.slice(0, 4);
    return '<h2 class="surat-judul">JURNAL HARIAN GURU BIMBINGAN DAN KONSELING</h2><p class="surat-no">Bulan ' + esc(nb) + (d.guru ? " · " + esc(d.guru) : "") + "</p>" +
      (d.items.length ? tabelLap(["No", "Tanggal", "Jam", "Kegiatan", "Sasaran", "Uraian", "Hasil", "Tindak lanjut"].concat(d.guru ? [] : ["Guru BK"]), d.items.map(function (x, k) {
        return [k + 1, tglPanjang(x.tanggal), x.jam, x.jenis, x.sasaran, x.uraian, x.hasil, x.tindak].concat(d.guru ? [] : [x.oleh]);
      })) : p("Tidak ada kegiatan yang dicatat pada bulan ini.")) +
      tempatTgl(hariIni()) + '<div class="ttd">' + ttd("Mengetahui,<br>Kepala SMP Labschool Ciracas", "") + ttd("Guru BK,", d.guru || sesi.nama) + "</div>";
  };
  $("jl-cetak").addEventListener("click", function () {
    var st = $("jurnal-lihat-status");
    if (!dimuat.jurnal) { status(st, "Tampilkan jurnal bulan yang ingin dicetak dulu.", "err"); return; }
    siapkanSurat("jurnal", { bulan: $("jl-bulan").value, guru: $("jl-guru").value, items: jurnalTersaring() });
    cetak();
  });

  /* ---------- Akun wali kelas ---------- */
  var dataWali = [];
  function tampilSandi(el, judulTeks, nilai, catatan) {
    el.innerHTML = "<span>" + esc(judulTeks) + '</span><strong class="nilai">' + esc(nilai) + "</strong><span>" + esc(catatan) + "</span>";
    el.hidden = false; el.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  // Pilihan kelas perwalian diambil dari tab DataSiswa (hanya kode kelas, tanpa data siswa).
  var janjiKelas = null;
  function daftarKelas() {
    if (!janjiKelas) janjiKelas = fetch(URL_API, { method: "POST", body: JSON.stringify({ peran: "siswa", action: "infoAktivasi" }) })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (!d || !d.ok || !(d.kelas || []).length) throw new Error("kosong"); return d.kelas; })
      .catch(function (e) { janjiKelas = null; throw e; });
    return janjiKelas;
  }
  function urutKelas(a, b) { return (parseInt(a, 10) - parseInt(b, 10)) || (a < b ? -1 : a > b ? 1 : 0); }
  function isiPilihanKelasWali() {
    var sel = $("w-kelas");
    return daftarKelas().catch(function () { return []; }).then(function (kelas) {
      var dipakai = {};
      dataWali.forEach(function (w) { if (w.kelas && w.aktif) dipakai[w.kelas] = w.nama; });
      var semua = kelas.slice();
      dataWali.forEach(function (w) { if (w.kelas && semua.indexOf(w.kelas) < 0) semua.push(w.kelas); });
      semua.sort(urutKelas);
      var nilai = sel.value;
      sel.innerHTML = '<option value="">' + (semua.length ? "Pilih kelas" : "Daftar kelas gagal dimuat") + "</option>" + semua.map(function (k) {
        return '<option value="' + esc(k) + '">' + esc(k) + (dipakai[k] ? " (sudah: " + esc(dipakai[k]) + ")" : "") + "</option>";
      }).join("");
      sel.value = nilai;
    });
  }
  function pilihKelasWali(k) {
    var sel = $("w-kelas");
    if (k && !Array.prototype.some.call(sel.options, function (o) { return o.value === k; })) {
      var o = document.createElement("option"); o.value = k; o.textContent = k; sel.appendChild(o);
    }
    sel.value = k || "";
  }
  function muatAkunWali() {
    var box = $("wali-list");
    box.innerHTML = '<p class="muted">Memuat…</p>';
    return api("daftarAkunWali").then(function (d) {
      dataWali = d.items || [];
      isiPilihanKelasWali();
      if (!dataWali.length) { box.innerHTML = '<div class="kosong"><strong>Belum ada akun wali kelas.</strong><span>Isi nama, email, dan kelas perwalian di atas. Password sementara muncul sekali setelah disimpan.</span></div>'; return; }
      box.innerHTML = '<div class="table-wrap"><table><thead><tr><th scope=col>Kelas</th><th scope=col>Wali kelas</th><th scope=col>Terakhir masuk</th><th scope=col><span class=sr-only>Aksi</span></th></tr></thead><tbody>' +
        dataWali.map(function (w, i) {
          return '<tr class="akun-baris"><td><strong>' + esc(w.kelas) + "</strong></td><td>" + esc(w.nama) + '<br><span class="muted">' + esc(w.email) + '</span> <span class="status-akun' + (w.aktif ? "" : " mati") + '">' + (w.aktif ? "Aktif" : "Nonaktif") + "</span></td><td>" + esc(w.terakhir || "Belum pernah") +
            '</td><td><button type="button" class="btn-mini" data-ubah-wali="' + i + '">Ubah</button> <button type="button" class="btn-mini" data-reset-wali="' + i + '">Password baru</button> ' +
            '<button type="button" class="btn-mini' + (w.aktif ? " btn-hapus" : "") + '" data-aktif-wali="' + i + '">' + (w.aktif ? "Nonaktifkan" : "Aktifkan") + "</button></td></tr>";
        }).join("") + "</tbody></table></div>";
    }).catch(function (err) { if (err.message !== "auth") box.innerHTML = '<p class="muted">Gagal memuat. Coba lagi.</p>'; });
  }
  $("form-wali").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = this, st = $("wali-status"), btn = f.querySelector("button[type=submit]");
    var bad = tandaiWajib(f);
    if (bad) { status(st, "Isi nama, email, dan kelas perwalian.", "err"); bad.focus(); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test($("w-email").value.trim())) { status(st, "Email belum benar.", "err"); $("w-email").setAttribute("aria-invalid", "true"); $("w-email").focus(); return; }
    sibuk(btn, true, "Menyimpan…"); status(st, ""); $("wali-sandi").hidden = true;
    api("simpanAkunWali", { data: { nama: $("w-nama").value, email: $("w-email").value, kelas: $("w-kelas").value } }).then(function (d) {
      if (!d.ok) { status(st, d.error || "Gagal menyimpan.", "err"); return; }
      var nama = $("w-nama").value, email = $("w-email").value.trim().toLowerCase();
      ["w-nama", "w-email", "w-kelas"].forEach(function (id) { $(id).value = ""; });
      if (d.baru) {
        status(st, "Akun " + email + " dibuat.", "ok");
        tampilSandi($("wali-sandi"), "Password sementara untuk " + nama, d.password,
          "Sampaikan langsung atau lewat pesan pribadi bersama alamat Portal Wali Kelas (wali.html). Password ini tidak bisa dilihat lagi; minta wali kelas menggantinya setelah masuk.");
      } else status(st, "Data akun " + email + " diperbarui. Password tidak berubah.", "ok");
      return muatAkunWali();
    }).catch(gagalKoneksi(st)).finally(function () { sibuk(btn, false); });
  });
  $("wali-list").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    var st = $("wali-status");
    if (b.dataset.ubahWali) {
      var w = dataWali[+b.dataset.ubahWali];
      $("w-nama").value = w.nama; $("w-email").value = w.email; pilihKelasWali(w.kelas); $("w-nama").focus();
      status(st, "Ubah nama atau kelas lalu tekan Simpan akun. Email dipakai sebagai pengenal akun.", "");
      return;
    }
    if (b.dataset.resetWali) {
      var wr = dataWali[+b.dataset.resetWali];
      if (b.dataset.yakin !== "1") { b.dataset.yakin = "1"; b.textContent = "Yakin buat password baru?"; setTimeout(function () { if (b.isConnected) { b.dataset.yakin = ""; b.textContent = "Password baru"; } }, 6000); return; }
      sibuk(b, true, "Membuat…");
      api("resetAkunWali", { email: wr.email }).then(function (d) {
        if (!d.ok) { alertSingkat(b, d.error); return; }
        tampilSandi($("wali-sandi"), "Password baru untuk " + wr.nama, d.password, "Password lama tidak berlaku lagi. Sampaikan password ini langsung kepada wali kelas.");
        return muatAkunWali();
      }).catch(function (err) { if (err.message !== "auth") alertSingkat(b, "Gagal. Coba lagi."); }).finally(function () { sibuk(b, false); });
      return;
    }
    if (b.dataset.aktifWali) {
      var wa = dataWali[+b.dataset.aktifWali];
      sibuk(b, true, "Menyimpan…");
      api("aktifAkunWali", { email: wa.email, aktif: !wa.aktif }).then(function (d) {
        if (!d.ok) { alertSingkat(b, d.error); return; }
        status(st, "Akun " + wa.email + (wa.aktif ? " dinonaktifkan dan langsung keluar dari portal." : " diaktifkan lagi."), "ok");
        return muatAkunWali();
      }).catch(function (err) { if (err.message !== "auth") alertSingkat(b, "Gagal. Coba lagi."); }).finally(function () { sibuk(b, false); });
    }
  });

  /* ---------- Akun siswa ---------- */
  var dataAkunSiswa = [];
  function muatAkunSiswa() {
    var box = $("akun-siswa-list"), st = $("akun-siswa-status"), q = $("as-cari").value.trim();
    box.innerHTML = '<p class="muted">Memuat…</p>';
    return api("daftarAkunSiswa", { cari: q }).then(function (d) {
      dimuat.akunSiswa = true; dataAkunSiswa = d.items || [];
      status(st, d.total ? d.total + " akun siswa sudah diaktifkan." : "", "");
      if (!dataAkunSiswa.length) {
        box.innerHTML = '<div class="kosong"><strong>' + (q ? 'Tidak ada akun untuk "' + esc(q) + '".' : "Belum ada siswa yang mengaktifkan akun.") + "</strong><span>Bagikan alamat Portal Siswa (siswa.html) saat layanan klasikal. Siswa butuh NIS dari kartu pelajar.</span></div>";
        return;
      }
      box.innerHTML = '<div class="table-wrap"><table><thead><tr><th scope=col>Siswa</th><th scope=col>Email</th><th scope=col>Terakhir masuk</th><th scope=col><span class=sr-only>Aksi</span></th></tr></thead><tbody>' +
        dataAkunSiswa.map(function (x, i) {
          return '<tr class="akun-baris"><td><strong>' + esc(x.nama) + "</strong> (" + esc(x.kelas) + ') <span class="status-akun' + (x.aktif ? "" : " mati") + '">' + (x.aktif ? "Aktif" : "Nonaktif") + "</span></td><td>" + esc(x.email) + "</td><td>" + esc(x.terakhir || "Belum pernah") +
            '</td><td><button type="button" class="btn-mini" data-chat-siswa="' + i + '">Chat</button> <button type="button" class="btn-mini" data-pin="' + i + '">PIN baru</button> <button type="button" class="btn-mini btn-hapus" data-hapus-siswa="' + i + '">Hapus akun & data</button> <button type="button" class="btn-mini' + (x.aktif ? " btn-hapus" : "") + '" data-aktif-siswa="' + i + '">' + (x.aktif ? "Nonaktifkan" : "Aktifkan") + "</button></td></tr>";
        }).join("") + "</tbody></table></div>";
    }).catch(function (err) { if (err.message !== "auth") box.innerHTML = '<p class="muted">Gagal memuat. Coba lagi.</p>'; });
  }
  $("form-akun-siswa").addEventListener("submit", function (e) { e.preventDefault(); $("siswa-sandi").hidden = true; muatAkunSiswa(); });
  $("akun-siswa-list").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.dataset.chatSiswa) { var cs = dataAkunSiswa[+b.dataset.chatSiswa]; bukaChat(cs.id, cs.nama, cs.kelas); return; }
    if (b.dataset.hapusSiswa) {
      var hs = dataAkunSiswa[+b.dataset.hapusSiswa];
      if (b.dataset.yakin !== "1") {
        b.dataset.yakin = "1"; b.textContent = "Yakin? Check-in, chat, dan target ikut terhapus";
        setTimeout(function () { if (b.isConnected) { b.dataset.yakin = ""; b.textContent = "Hapus akun & data"; } }, 8000);
        return;
      }
      sibuk(b, true, "Menghapus…");
      api("hapusDataSiswa", { id: hs.id }).then(function (d) {
        if (!d.ok) { alertSingkat(b, d.error); sibuk(b, false); return; }
        return muatAkunSiswa().then(function () {
          status($("akun-siswa-status"), "Akun " + hs.nama + " beserta check-in, chat, target, dan tanda formulirnya sudah dihapus. Catatan layanan BK tetap tersimpan sebagai arsip.", "ok");
        });
      }).catch(function (err) { if (err.message !== "auth") { sibuk(b, false); alertSingkat(b, "Gagal. Coba lagi."); } });
      return;
    }
    if (b.dataset.pin) {
      var x = dataAkunSiswa[+b.dataset.pin];
      if (b.dataset.yakin !== "1") { b.dataset.yakin = "1"; b.textContent = "Yakin buat PIN baru?"; setTimeout(function () { if (b.isConnected) { b.dataset.yakin = ""; b.textContent = "PIN baru"; } }, 6000); return; }
      sibuk(b, true, "Membuat…");
      api("resetPinSiswa", { id: x.id }).then(function (d) {
        if (!d.ok) { alertSingkat(b, d.error); return; }
        tampilSandi($("siswa-sandi"), "PIN baru untuk " + x.nama + " (" + x.kelas + ")", d.pin,
          "Sampaikan langsung kepada siswa, jangan lewat grup. Siswa masuk dengan email " + x.email + " lalu bisa mengganti PIN-nya." + (d.aktif ? "" : " Akun ini masih nonaktif; aktifkan dulu agar bisa dipakai."));
      }).catch(function (err) { if (err.message !== "auth") alertSingkat(b, "Gagal. Coba lagi."); }).finally(function () { sibuk(b, false); b.dataset.yakin = ""; b.textContent = "PIN baru"; });
      return;
    }
    if (b.dataset.aktifSiswa) {
      var y = dataAkunSiswa[+b.dataset.aktifSiswa];
      sibuk(b, true, "Menyimpan…");
      api("aktifAkunSiswa", { id: y.id, aktif: !y.aktif }).then(function (d) {
        if (!d.ok) { alertSingkat(b, d.error); return; }
        return muatAkunSiswa().then(function () {
          status($("akun-siswa-status"), "Akun " + y.nama + (y.aktif ? " dinonaktifkan dan langsung keluar dari portal." : " diaktifkan lagi."), "ok");
        });
      }).catch(function (err) { if (err.message !== "auth") alertSingkat(b, "Gagal. Coba lagi."); }).finally(function () { sibuk(b, false); });
    }
  });

  /* ---------- Chat siswa ---------- */
  var cg = { akun: "", nama: "", sejak: 0, pesan: [], timer: null, pertama: false };
  var jamPesan = function (ms) {
    var d = new Date(ms), t = ("0" + d.getHours()).slice(-2) + "." + ("0" + d.getMinutes()).slice(-2);
    return d.toDateString() === new Date().toDateString() ? t : d.getDate() + "/" + (d.getMonth() + 1) + " " + t;
  };
  function setBadgeChat(n) { var b = $("badge-chat"); b.hidden = !n; b.textContent = n; b.setAttribute("aria-label", n + " pesan belum dibaca"); }
  var chatDaftarData = [];
  function muatChatDaftar(diam) {
    var box = $("chat-daftar");
    if (!diam && !chatDaftarData.length) box.innerHTML = '<p class="muted" style="padding:12px">Memuat…</p>';
    return api("chatDaftar").then(function (d) {
      if (!d.ok) return;
      setBadgeChat(d.belum); chatDaftarData = d.items;
      if (diam && $("tab-chat").hidden) return;
      box.innerHTML = d.items.length ? d.items.map(function (c) {
        return '<button type="button" class="chat-item' + (c.akun === cg.akun ? " aktif" : "") + '" data-akun="' + esc(c.akun) + '" data-nama="' + esc(c.nama) + '" data-kelas="' + esc(c.kelas) + '">' +
          '<span class="chat-item-atas"><strong>' + esc(c.nama) + '</strong><span class="muted" style="font-size:12px">' + esc(jamPesan(c.terakhir)) + "</span></span>" +
          '<span class="chat-item-bawah"><span>' + esc(c.kelas) + " · " + (c.dari === "Guru BK" ? "Anda: " : "") + esc(c.cuplikan) + "</span>" + (c.belum ? '<span class="badge">' + c.belum + "</span>" : "") + "</span></button>";
      }).join("") : '<div class="kosong" style="margin:12px"><strong>Belum ada pesan.</strong><span>Pesan muncul di sini saat siswa menulis lewat Portal Siswa. Anda juga bisa memulai chat dari menu Check-in emosi atau Akun siswa.</span></div>';
    }).catch(function () {});
  }
  function gambarChatGuru() {
    var box = $("chat-isi-guru"), bawah = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    box.innerHTML = cg.pesan.length ? cg.pesan.map(function (m) {
      var aku = m.dari === "Guru BK";
      return '<div class="gelembung' + (aku ? " aku" : "") + '"><p>' + esc(m.isi) + "</p><span>" + (aku ? esc(m.pengirim) + " · " : "") + jamPesan(m.waktu) + "</span></div>";
    }).join("") : '<p class="muted chat-kosong">Belum ada pesan dengan siswa ini. Tulis sapaan untuk memulai.</p>';
    if (bawah || cg.pertama) { box.scrollTop = box.scrollHeight; cg.pertama = false; }
  }
  function tarikChatGuru() {
    if (!cg.akun) return Promise.resolve();
    var akun = cg.akun;
    return api("chatAmbil", { akun: akun, sejak: cg.sejak }).then(function (d) {
      if (!d.ok || akun !== cg.akun) return;
      if (d.pesan.length) {
        var ada = {}; cg.pesan.forEach(function (m) { ada[m.id] = 1; });
        d.pesan.forEach(function (m) { if (!ada[m.id]) cg.pesan.push(m); });
        cg.sejak = cg.pesan[cg.pesan.length - 1].waktu;
      }
      gambarChatGuru();
    }).catch(function () {});
  }
  function bukaChat(akun, nama, kelas) {
    if ($("tab-chat").hidden) pilihTab("chat");
    cg.akun = akun; cg.nama = nama; cg.sejak = 0; cg.pesan = []; cg.pertama = true;
    $("chat-judul").textContent = nama + (kelas ? " (" + kelas + ")" : "");
    $("chat-teks-guru").disabled = false; $("form-chat-guru").querySelector("button").disabled = false;
    document.querySelector(".chat-guru").classList.add("buka");
    document.querySelectorAll(".chat-item").forEach(function (b) { b.classList.toggle("aktif", b.dataset.akun === akun); });
    $("chat-isi-guru").innerHTML = '<p class="muted chat-kosong">Memuat…</p>';
    tarikChatGuru().then(function () { muatChatDaftar(true); });
    $("chat-teks-guru").focus({ preventScroll: true });
  }
  function chatGuruJadwal() {
    clearTimeout(cg.timer);
    // Percakapan terbuka: cek tiap 10 detik; daftar: tiap 30 detik. Berhenti saat tab browser disembunyikan.
    cg.timer = setTimeout(function () {
      if ($("tab-chat").hidden) return;
      var p = document.hidden ? Promise.resolve() : Promise.all([tarikChatGuru(), (cg.ke = (cg.ke || 0) + 1) % 3 === 0 ? muatChatDaftar(true) : null]);
      p.then(chatGuruJadwal);
    }, 10000);
  }
  function chatGuruBerhenti() { clearTimeout(cg.timer); }
  $("chat-daftar").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-akun]"); if (b) bukaChat(b.dataset.akun, b.dataset.nama, b.dataset.kelas);
  });
  $("chat-kembali").addEventListener("click", function () { document.querySelector(".chat-guru").classList.remove("buka"); muatChatDaftar(); });
  $("form-chat-guru").addEventListener("submit", function (e) {
    e.preventDefault();
    var isi = $("chat-teks-guru").value.trim(), st = $("chat-guru-status"), btn = this.querySelector("button");
    if (!isi || !cg.akun) return;
    sibuk(btn, true, "…"); status(st, "");
    api("chatKirim", { akun: cg.akun, isi: isi }).then(function (d) {
      if (!d.ok) { status(st, d.error, "err"); return; }
      $("chat-teks-guru").value = "";
      return tarikChatGuru().then(function () { muatChatDaftar(true); });
    }).catch(gagalKoneksi(st, "Belum terkirim karena koneksi. Coba lagi.")).finally(function () { sibuk(btn, false); });
  });
  $("chat-teks-guru").addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("form-chat-guru").requestSubmit(); }
  });

  /* ---------- Check-in emosi ---------- */
  var dataCheckin = [], LABEL_SKOR = { 1: "Sangat berat", 2: "Kurang baik", 3: "Biasa saja", 4: "Baik", 5: "Sangat baik" };
  function setBadgeCheckin(n) { var b = $("badge-checkin"); b.hidden = !n; b.textContent = n; b.setAttribute("aria-label", n + " siswa perlu diperhatikan"); }
  function stripSkor(isi) {
    return '<span class="skor-strip" aria-label="Skor 7 check-in terakhir: ' + isi.map(function (x) { return x.skor; }).join(", ") + '">' + isi.map(function (x) {
      return '<i class="s' + x.skor + '" title="' + esc(tglPanjang(x.tanggal) + ": " + LABEL_SKOR[x.skor]) + '">' + x.skor + "</i>";
    }).join("") + "</span>";
  }
  function muatCheckin(diam) {
    var box = $("checkin-list");
    if (!diam) box.innerHTML = '<p class="muted">Memuat…</p>';
    return api("checkinRingkas").then(function (d) {
      if (!d.ok) return;
      setBadgeCheckin(d.perhatian.length); dataCheckin = d.perhatian;
      if (diam) return;
      $("checkin-ringkas").innerHTML = '<div class="tiles tiles-3"><div class="tile"><span class="tile-n">' + d.hariIni + '</span><span class="tile-l">Siswa check-in hari ini</span></div>' +
        '<div class="tile' + (d.perhatian.length ? " tile-alert" : "") + '"><span class="tile-n">' + d.perhatian.length + '</span><span class="tile-l">Perlu diperhatikan</span></div>' +
        '<div class="tile"><span class="tile-n">' + d.perhatian.filter(function (x) { return x.alasan.some(function (a) { return /ngobrol/.test(a); }); }).length + '</span><span class="tile-l">Minta ngobrol dengan guru BK</span></div></div>';
      box.innerHTML = d.perhatian.length ? '<ul class="daftar-ajuan">' + d.perhatian.map(function (x, i) {
        var akhir = x.isi[x.isi.length - 1];
        return '<li' + (x.darurat ? ' class="li-darurat"' : "") + '><div class="ajuan-kepala"><div><h3>' + esc(x.nama) + " · " + esc(x.kelas) + "</h3><p>Check-in terakhir " + esc(tglPanjang(x.terakhir)) +
          (akhir.perasaan ? " · " + esc(akhir.perasaan) : "") + "</p></div>" + stripSkor(x.isi) + "</div>" +
          '<p style="margin:0;display:flex;flex-wrap:wrap;gap:6px">' + x.alasan.map(function (a) { return '<span class="pill ' + (/sangat berat/.test(a) ? "pill-darurat" : "pill-segera") + '">' + esc(a) + "</span>"; }).join("") + "</p>" +
          (akhir.catatan ? '<p class="pre-wrap" style="margin:0;font-size:15px;color:#3B4568">“' + esc(akhir.catatan) + "”</p>" : "") +
          '<div class="tombol-baris"><button type="button" class="btn-solid" style="min-height:44px" data-ci-chat="' + i + '">Chat siswa</button>' +
          '<button type="button" class="btn-line" data-ci-profil="' + i + '">Lihat profil</button><button type="button" class="btn-line" data-ci-tandai="' + i + '">Sudah ditindaklanjuti</button></div></li>';
      }).join("") + "</ul>" : '<div class="kosong"><strong>Tidak ada siswa yang perlu diperhatikan saat ini.</strong><span>Daftar ini terisi dari check-in emosi di Portal Siswa.</span></div>';
      $("checkin-kelas").innerHTML = d.perKelas.length ? '<div class="table-wrap"><table><thead><tr><th scope=col>Kelas</th><th scope=col>Check-in</th><th scope=col>Rata-rata skor</th><th scope=col>Skor 1–2</th></tr></thead><tbody>' +
        d.perKelas.map(function (k) { return "<tr><td><strong>" + esc(k.kelas) + "</strong></td><td>" + k.n + "</td><td>" + String(k.rata).replace(".", ",") + " dari 5</td><td>" + k.rendah + "</td></tr>"; }).join("") + "</tbody></table></div>"
        : '<p class="muted">Belum ada check-in dalam 7 hari terakhir.</p>';
    }).catch(function (err) { if (err.message !== "auth" && !diam) box.innerHTML = '<p class="muted">Gagal memuat. Coba lagi.</p>'; });
  }
  $("checkin-muat").addEventListener("click", function () { muatCheckin(); });
  $("checkin-list").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.dataset.ciChat) { var c = dataCheckin[+b.dataset.ciChat]; bukaChat(c.akun, c.nama, c.kelas); return; }
    if (b.dataset.ciProfil) { pilihTab("siswa"); $("cari-nama").value = dataCheckin[+b.dataset.ciProfil].nama; $("form-profil").requestSubmit(); return; }
    if (b.dataset.ciTandai) {
      var x = dataCheckin[+b.dataset.ciTandai];
      sibuk(b, true, "Menyimpan…");
      api("tandaiCheckin", { akun: x.akun }).then(function () { return muatCheckin(); })
        .catch(function (err) { if (err.message !== "auth") alertSingkat(b, "Gagal. Coba lagi."); }).finally(function () { sibuk(b, false); });
    }
  });

  /* ---------- Hasil psikotes ---------- */
  var antreHasil = [], dataHasil = [];
  function normNama(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }
  // Nama file -> nama siswa: buang ekstensi, angka urut di depan, dan garis bawah.
  function namaDariFile(n) { return String(n).replace(/\.[^.]+$/, "").replace(/[_\-.]+/g, " ").replace(/^\s*\d+\s*/, "").replace(/\s+/g, " ").trim(); }
  function cariSiswa(nama) {
    var q = normNama(nama), hasil = null;
    Object.keys(petaSiswa).forEach(function (k) { if (normNama(k) === q) hasil = petaSiswa[k]; });
    return hasil;
  }
  function gambarAntre() {
    var box = $("hs-cocok");
    if (!antreHasil.length) { box.innerHTML = ""; return; }
    var cocok = antreHasil.filter(function (x) { return x.kelas; }).length;
    box.innerHTML = '<p class="hint' + (cocok === antreHasil.length ? " hint-ok" : "") + '" style="margin:0 0 8px">' + cocok + " dari " + antreHasil.length + " file sudah cocok dengan data siswa. Periksa atau lengkapi sebelum mengunggah.</p>" +
      '<div class="table-wrap"><table><thead><tr><th scope=col>File</th><th scope=col>Nama siswa</th><th scope=col>Kelas</th><th scope=col><span class=sr-only>Status</span></th></tr></thead><tbody>' +
      antreHasil.map(function (x, i) {
        return "<tr><td>" + esc(x.file.name) + '</td><td><input class="in-tabel" data-hs-nama="' + i + '" list="dl-siswa" value="' + esc(x.nama) + '" aria-label="Nama siswa untuk ' + esc(x.file.name) + '"></td>' +
          '<td><input class="in-tabel" style="max-width:80px" data-hs-kelas="' + i + '" value="' + esc(x.kelas) + '" aria-label="Kelas untuk ' + esc(x.file.name) + '"></td><td>' + (x.selesai ? '<span class="pill pill-selesai">Terunggah</span>' : x.gagal ? '<span class="pill pill-telat">' + esc(x.gagal) + "</span>" : "") + "</td></tr>";
      }).join("") + "</tbody></table></div>";
  }
  $("hs-file").addEventListener("change", function () {
    antreHasil = ambilFile("hs-file").map(function (f) {
      var nama = namaDariFile(f.name), s2 = cariSiswa(nama);
      return { file: f, nama: s2 ? s2.nama : nama, kelas: s2 ? s2.kelas : "" };
    });
    status($("hasil-status"), ""); gambarAntre();
  });
  $("hs-cocok").addEventListener("input", function (e) {
    var n = e.target.closest("[data-hs-nama]"), k = e.target.closest("[data-hs-kelas]");
    if (n) { var x = antreHasil[+n.dataset.hsNama]; x.nama = n.value; var s2 = cariSiswa(n.value); if (s2 && s2.kelas) { x.kelas = s2.kelas; var ik = document.querySelector('[data-hs-kelas="' + n.dataset.hsNama + '"]'); if (ik) ik.value = s2.kelas; } }
    if (k) antreHasil[+k.dataset.hsKelas].kelas = k.value;
  });
  $("form-hasil").addEventListener("submit", function (e) {
    e.preventDefault();
    var st = $("hasil-status"), btn = this.querySelector("button[type=submit]");
    var sisa = antreHasil.filter(function (x) { return !x.selesai; });
    if (!sisa.length) { status(st, "Pilih file hasil terlebih dahulu.", "err"); $("hs-file").focus(); return; }
    var kurang = sisa.filter(function (x) { return !String(x.nama).trim() || !String(x.kelas).trim(); });
    if (kurang.length) { status(st, "Lengkapi nama dan kelas untuk " + kurang.length + " file.", "err"); return; }
    var besar = sisa.filter(function (x) { return x.file.size > MAKS_FILE; });
    if (besar.length) { status(st, besar[0].file.name + " lebih dari 10 MB.", "err"); return; }
    var opsi = { jenis: $("hs-jenis").value, tanggal: $("hs-tanggal").value, catatan: $("hs-catatan").value, tampil: $("hs-tampil").checked };
    sibuk(btn, true, "Mengunggah…");
    sisa.reduce(function (p2, x, i) {
      return p2.then(function () {
        status(st, "Mengunggah " + (i + 1) + " dari " + sisa.length + "…", "");
        return bacaBase64(x.file).then(function (b64) {
          return api("unggahHasil", { data: { nama: x.nama, kelas: x.kelas, jenis: opsi.jenis, tanggal: opsi.tanggal, catatan: opsi.catatan, tampil: opsi.tampil,
            file: { name: x.file.name, type: x.file.type, data: b64 } } });
        }).then(function (d) { if (d.ok) { x.selesai = true; x.gagal = ""; } else x.gagal = d.error; gambarAntre(); });
      });
    }, Promise.resolve()).then(function () {
      var gagal = antreHasil.filter(function (x) { return x.gagal; }).length;
      status(st, gagal ? gagal + " file gagal. Perbaiki lalu tekan Unggah lagi." : "Semua hasil terunggah.", gagal ? "err" : "ok");
      if (!gagal) { antreHasil = []; $("hs-file").value = ""; setTimeout(gambarAntre, 1500); }
      dimuat.hasil = false; muatHasil();
    }).catch(gagalKoneksi(st, "Koneksi terputus saat mengunggah. Tekan Unggah lagi untuk melanjutkan.")).finally(function () { sibuk(btn, false); });
  });
  function muatHasil() {
    var box = $("hasil-list"), q = $("cari-hasil").value.trim();
    box.innerHTML = '<p class="muted">Memuat…</p>';
    return api("daftarHasil", { cari: q }).then(function (d) {
      dimuat.hasil = true; dataHasil = d.items || [];
      if (!dataHasil.length) { box.innerHTML = '<div class="kosong"><strong>' + (q ? 'Tidak ada hasil untuk "' + esc(q) + '".' : "Belum ada hasil psikotes yang diunggah.") + "</strong><span>Unggah file lewat formulir di atas.</span></div>"; return; }
      box.innerHTML = '<div class="table-wrap"><table><thead><tr><th scope=col>Siswa</th><th scope=col>Tes</th><th scope=col>Untuk siswa</th><th scope=col><span class=sr-only>Aksi</span></th></tr></thead><tbody>' +
        dataHasil.map(function (x, i) {
          return "<tr><td><strong>" + esc(x.nama) + "</strong> (" + esc(x.kelas) + ")" + (x.akun ? "" : '<br><span class="muted" style="font-size:13px">Belum punya akun portal</span>') + "</td><td>" + esc(x.jenis) +
            (x.tanggal ? "<br><span class=muted>" + esc(tglPanjang(x.tanggal)) + "</span>" : "") + '</td><td><span class="status-akun' + (x.tampil ? "" : " mati") + '">' + (x.tampil ? "Ditampilkan" : "Disembunyikan") + "</span></td>" +
            '<td class="sel-scan"><button type="button" class="btn-mini" data-hs-lihat="' + i + '">Lihat</button> <button type="button" class="btn-mini" data-hs-tampil="' + i + '">' + (x.tampil ? "Sembunyikan" : "Tampilkan") + '</button> <button type="button" class="btn-mini btn-hapus" data-hs-hapus="' + i + '">Hapus</button></td></tr>';
        }).join("") + "</tbody></table></div>";
    }).catch(function (err) { if (err.message !== "auth") box.innerHTML = '<p class="muted">Gagal memuat. Coba lagi.</p>'; });
  }
  $("form-cari-hasil").addEventListener("submit", function (e) { e.preventDefault(); muatHasil(); });
  function lihatHasil(id, btn) {
    sibuk(btn, true, "Membuka…");
    api("lihatHasil", { id: id }).then(function (d) {
      if (!d.ok) { alertSingkat(btn, d.error); return; }
      var bin = atob(d.data), arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      if (urlLihat) URL.revokeObjectURL(urlLihat);
      urlLihat = URL.createObjectURL(new Blob([arr], { type: d.mime }));
      $("scan-viewer-judul").textContent = d.nama;
      $("scan-unduh").href = urlLihat; $("scan-unduh").setAttribute("download", d.nama);
      $("scan-viewer-isi").innerHTML = /^image\//.test(d.mime) ? '<img src="' + urlLihat + '" alt="' + esc(d.nama) + '">'
        : '<iframe src="' + urlLihat + '" title="' + esc(d.nama) + '"></iframe><p class="muted" style="margin:8px 0 0">PDF tidak tampil? Tekan Unduh untuk membukanya.</p>';
      $("scan-viewer").hidden = false; $("scan-viewer").scrollIntoView({ behavior: "smooth", block: "start" });
    }).catch(function (err) { if (err.message !== "auth") alertSingkat(btn, "Gagal membuka. Coba lagi."); }).finally(function () { sibuk(btn, false); });
  }
  $("hasil-list").addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.dataset.hsLihat) { lihatHasil(dataHasil[+b.dataset.hsLihat].id, b); return; }
    if (b.dataset.hsTampil) {
      var x = dataHasil[+b.dataset.hsTampil]; sibuk(b, true, "Menyimpan…");
      api("tampilHasil", { id: x.id, tampil: !x.tampil }).then(function () { return muatHasil(); }).catch(function () { sibuk(b, false); });
      return;
    }
    if (b.dataset.hsHapus) {
      if (b.dataset.yakin !== "1") { b.dataset.yakin = "1"; b.textContent = "Yakin hapus?"; setTimeout(function () { if (b.isConnected) { b.dataset.yakin = ""; b.textContent = "Hapus"; } }, 6000); return; }
      sibuk(b, true, "Menghapus…");
      api("hapusHasil", { id: dataHasil[+b.dataset.hsHapus].id }).then(function (d) { if (!d.ok) { sibuk(b, false); alertSingkat(b, d.error); return; } muatHasil(); })
        .catch(function () { sibuk(b, false); });
    }
  });

  /* ---------- Formulir siswa ---------- */
  var dataFormulir = [];
  function muatFormulir() {
    var box = $("formulir-list");
    box.innerHTML = '<p class="muted">Memuat…</p>';
    return api("daftarFormulir").then(function (d) {
      dimuat.formulir = true; dataFormulir = d.items || [];
      if (!dataFormulir.length) { box.innerHTML = '<div class="kosong"><strong>Belum ada formulir yang dibagikan.</strong><span>Bagikan angket atau asesmen lewat formulir di atas.</span></div>'; return; }
      box.innerHTML = '<ul class="daftar-ajuan">' + dataFormulir.map(function (f, i) {
        var persen = f.target ? Math.round(f.terisi.length / f.target * 100) : 0;
        return "<li><div class=\"ajuan-kepala\"><div><h3>" + esc(f.judul) + "</h3><p>Untuk " + esc(f.sasaran) + (f.tenggat ? " · tenggat " + esc(tglPanjang(f.tenggat)) : "") + " · oleh " + esc(f.oleh) + "</p></div>" +
          '<span class="status-akun' + (f.aktif ? "" : " mati") + '">' + (f.aktif ? "Tampil di portal" : "Disembunyikan") + "</span></div>" +
          '<div><p style="margin:0 0 6px;font-size:14px;color:#3B4568"><strong>' + f.terisi.length + "</strong> dari " + f.target + " siswa sasaran menandai sudah mengisi</p>" +
          '<div class="progres"><span style="width:' + Math.min(100, persen) + '%"></span></div></div>' +
          (f.terisi.length ? "<details><summary style=\"cursor:pointer;font-weight:700;color:#1D3FAE;font-size:14px\">Lihat siapa saja</summary><p class=\"muted\" style=\"margin:8px 0 0;font-size:14px\">" +
            f.terisi.map(function (x) { return esc(x.nama) + " (" + esc(x.kelas) + ")"; }).join(", ") + "</p></details>" : "") +
          '<div class="tombol-baris"><a class="btn-mini" style="display:inline-flex;align-items:center;text-decoration:none" href="' + esc(f.link) + '" target="_blank" rel="noopener">Buka formulir</a>' +
          '<button type="button" class="btn-mini" data-fm-aktif="' + i + '">' + (f.aktif ? "Sembunyikan dari portal" : "Tampilkan lagi") + "</button></div></li>";
      }).join("") + '</ul><p class="muted" style="font-size:13px;margin-top:10px">Hitungan berasal dari tanda "sudah mengisi" di Portal Siswa. Siswa tanpa akun portal tidak terhitung; cek jawaban lengkap di Google Form.</p>';
    }).catch(function (err) { if (err.message !== "auth") box.innerHTML = '<p class="muted">Gagal memuat. Coba lagi.</p>'; });
  }
  $("formulir-muat").addEventListener("click", muatFormulir);
  $("formulir-list").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-fm-aktif]"); if (!b) return;
    var f = dataFormulir[+b.dataset.fmAktif]; sibuk(b, true, "Menyimpan…");
    api("aktifFormulir", { id: f.id, aktif: !f.aktif }).then(function () { return muatFormulir(); }).catch(function () { sibuk(b, false); });
  });
  $("form-formulir").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = this, st = $("formulir-status"), btn = f.querySelector("button[type=submit]");
    var bad = tandaiWajib(f);
    if (bad) { status(st, "Isi judul dan tautan formulir.", "err"); bad.focus(); return; }
    if (!/^https:\/\/\S+$/.test($("fm-link").value.trim())) { status(st, "Tautan harus diawali https://", "err"); $("fm-link").focus(); return; }
    var sasaran = [].slice.call(document.querySelectorAll("#fm-tingkat input:checked")).map(function (x) { return x.value; })
      .concat($("fm-kelas").value.split(",").map(function (x) { return x.trim().toUpperCase(); }).filter(String));
    if (!sasaran.length) { status(st, "Pilih sasaran: semua siswa, tingkat, atau kelas tertentu.", "err"); return; }
    sibuk(btn, true, "Membagikan…"); status(st, "");
    api("simpanFormulir", { data: { judul: $("fm-judul").value, link: $("fm-link").value.trim(), sasaran: sasaran.join(", "), tenggat: $("fm-tenggat").value, keterangan: $("fm-ket").value } }).then(function (d) {
      if (!d.ok) { status(st, d.error, "err"); return; }
      f.reset(); status(st, "Formulir dibagikan. Siswa sasaran melihatnya di Portal Siswa.", "ok");
      return muatFormulir();
    }).catch(gagalKoneksi(st)).finally(function () { sibuk(btn, false); });
  });

  /* ---------- Data alumni & surat izin orang tua ---------- */
  $("btn-alumni").addEventListener("click", function () {
    var b = this, box = $("alumni-box");
    sibuk(b, true, "Memeriksa…");
    api("bersihkanAlumni", { jalankan: false }).then(function (d) {
      if (!d.items.length) { box.innerHTML = '<p class="form-status ok" style="margin:0">Semua akun siswa masih terdaftar di tab DataSiswa.</p>'; return; }
      box.innerHTML = '<div class="sandi-sekali" style="background:#FFF4F0;border-color:#A1260D;box-shadow:4px 4px 0 #E9C9C0;color:#5B3A30"><strong style="color:#8A2B12">' + d.items.length +
        ' akun siswa tidak lagi ada di tab DataSiswa</strong><span>' + d.items.slice(0, 30).map(function (x) { return esc(x.nama) + " (" + esc(x.kelas) + ")"; }).join(", ") + (d.items.length > 30 ? ", …" : "") +
        '</span><span>Pastikan DataSiswa sudah diperbarui untuk tahun ajaran ini. Menghapus juga menghapus check-in, chat, dan target mereka. Catatan layanan BK tetap tersimpan.</span>' +
        '<div class="tombol-baris"><button type="button" class="btn-mini btn-hapus" id="btn-alumni-hapus">Hapus ' + d.items.length + " akun ini</button></div></div>";
    }).catch(function (err) { if (err.message !== "auth") box.innerHTML = '<p class="muted">Gagal memeriksa. Coba lagi.</p>'; }).finally(function () { sibuk(b, false); });
  });
  $("alumni-box").addEventListener("click", function (e) {
    var b = e.target.closest("#btn-alumni-hapus"); if (!b) return;
    if (b.dataset.yakin !== "1") { b.dataset.yakin = "1"; b.textContent = "Yakin? Tidak bisa dibatalkan"; return; }
    sibuk(b, true, "Menghapus…");
    api("bersihkanAlumni", { jalankan: true }).then(function (d) {
      $("alumni-box").innerHTML = '<p class="form-status ok" style="margin:0">' + d.dihapus + " akun alumni beserta data portalnya sudah dihapus.</p>";
      return muatAkunSiswa();
    }).catch(function (err) { if (err.message !== "auth") alertSingkat(b, "Gagal. Coba lagi."); });
  });
  TEMPLATE.izinOrtu = function () {
    var li = function (arr) { return '<ul style="margin:4px 0 10px;padding-left:20px">' + arr.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>"; };
    return judul("SURAT PERSETUJUAN ORANG TUA/WALI", "") +
      '<p style="text-align:center;margin-top:-8px">Penggunaan Portal Siswa Bimbingan dan Konseling SMP Labschool Ciracas</p>' +
      p("Yth. Bapak/Ibu Orang Tua/Wali Murid,") +
      p("Unit Bimbingan dan Konseling (BK) SMP Labschool Ciracas menyediakan Portal Siswa di web BK sekolah. Sesuai Undang-Undang Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi, pemrosesan data pribadi anak memerlukan persetujuan orang tua/wali. Mohon Bapak/Ibu membaca keterangan berikut sebelum memberi persetujuan.") +
      "<h3>A. Layanan di Portal Siswa</h3>" + li(["Pengajuan konseling dan informasi jadwal bertemu guru BK, termasuk sesi daring bila diperlukan.",
        "Pesan (chat) dengan guru BK.", "Check-in suasana hati harian yang bersifat sukarela.", "Target belajar dan pengatur waktu fokus.",
        "Formulir atau angket dari guru BK (misalnya asesmen kebutuhan).", "Hasil tes atau asesmen, ditampilkan setelah dibahas bersama guru BK."]) +
      "<h3>B. Data yang disimpan</h3>" + li(["Nama, kelas, dan NIS (untuk mencocokkan dengan data sekolah).", "Alamat email dan PIN dalam bentuk tersandi.",
        "Isian yang ditulis anak di portal: pengajuan, chat, check-in suasana hati, target, dan tanda formulir."]) +
      "<h3>C. Siapa yang dapat membaca</h3>" + p("Hanya guru BK SMP Labschool Ciracas. Data disimpan di Google Sheet dan Google Drive milik unit BK. Wali kelas dan guru lain tidak dapat membaca isi konseling, chat, maupun check-in.") +
      "<h3>D. Kerahasiaan dan batasnya</h3>" + p("Guru BK menjaga kerahasiaan sesuai kode etik profesi bimbingan dan konseling. Guru BK akan menghubungi Bapak/Ibu, pimpinan sekolah, atau pihak berwenang bila ada bahaya bagi keselamatan anak atau orang lain, kekerasan atau perundungan serius, atau bila diwajibkan hukum.") +
      "<h3>E. Lama penyimpanan dan hak Bapak/Ibu</h3>" + li(["Data portal disimpan selama anak bersekolah di SMP Labschool Ciracas dan dihapus setelah anak lulus atau pindah.",
        "Catatan layanan BK disimpan sebagai arsip sekolah sesuai ketentuan.", "Bapak/Ibu berhak menanyakan, meminta perbaikan, menarik persetujuan kapan saja, dan meminta penghapusan data portal melalui guru BK."]) +
      "<h3>Pernyataan</h3>" + p("Saya yang bertanda tangan di bawah ini, orang tua/wali dari:") +
      identitas([["Nama siswa", "...................................................."], ["Kelas", "............"], ["NIS", "...................."]]) +
      '<p style="margin-top:10px">&#9744; <strong>MENYETUJUI</strong> &nbsp;&nbsp;&nbsp; &#9744; <strong>TIDAK MENYETUJUI</strong></p>' +
      p("anak saya menggunakan Portal Siswa BK SMP Labschool Ciracas sebagaimana dijelaskan di atas.") +
      '<p class="surat-tgl">Jakarta, ............................................</p>' +
      '<div class="ttd">' + ttd("Mengetahui,<br>Guru BK", "") + ttd("Orang tua/wali,", "") + "</div>";
  };
  $("btn-surat-izin").addEventListener("click", function () { siapkanSurat("izinOrtu", {}); cetak(); });

  /* ---------- Akun ---------- */
  function muatBackup() {
    api("infoBackup").then(function (d) {
      $("info-backup").textContent = d.terakhir
        ? "Cadangan terakhir: " + d.terakhir + " (" + d.jumlah + " salinan tersimpan)."
        : "Cadangan otomatis belum berjalan.";
    }).catch(function () { $("info-backup").textContent = "Info cadangan tidak dapat dimuat."; });
  }

  $("form-password").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = this, st = $("password-status"), btn = f.querySelector("button[type=submit]");
    if (tandaiWajib(f)) { status(st, "Isi semua kolom.", "err"); return; }
    if ($("pw-baru").value.length < 8) { status(st, "Password baru minimal 8 karakter.", "err"); $("pw-baru").focus(); return; }
    if ($("pw-baru").value !== $("pw-ulang").value) { status(st, "Konfirmasi password tidak sama.", "err"); $("pw-ulang").focus(); return; }
    sibuk(btn, true, "Menyimpan…");
    api("gantiPassword", { lama: $("pw-lama").value, baru: $("pw-baru").value })
      .then(function (d) { if (!d.ok) { status(st, d.error, "err"); return; } f.reset(); status(st, "Password berhasil diganti.", "ok"); })
      .catch(gagalKoneksi(st))
      .finally(function () { sibuk(btn, false); });
  });

  /* ---------- Mulai ---------- */
  var lama = bacaSesi();
  if (lama && lama.token && URL_API) {
    sesi = lama;
    api("cekSesi").then(function (d) { if (d.ok) { sesi.kategori = d.kategori; tampilDashboard(); } }).catch(function () {});
  }
})();
