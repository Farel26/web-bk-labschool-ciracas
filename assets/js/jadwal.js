// Tampilan status & jadwal sesi yang dipakai bersama oleh Cek Balasan, Portal Siswa, dan Portal Wali Kelas.
(function () {
  "use strict";
  var BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  var HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  function tgl(iso) { var p = String(iso || "").split("-"); return p.length === 3 ? new Date(+p[0], +p[1] - 1, +p[2]) : null; }
  function tglPanjang(iso, hari) {
    var d = tgl(iso); if (!d) return iso || "";
    return (hari ? HARI[d.getDay()] + ", " : "") + d.getDate() + " " + BULAN[d.getMonth()] + " " + d.getFullYear();
  }

  // Langkah status: Terkirim -> Dijadwalkan -> Selesai (konseling), atau versi rujukan.
  var ALUR = {
    konseling: { urut: ["Baru", "Dijadwalkan", "Selesai"], label: ["Terkirim", "Dijadwalkan", "Selesai"] },
    rujukan: { urut: ["Baru", "Diterima", "Dijadwalkan", "Dalam pendampingan", "Selesai"], label: ["Terkirim", "Diterima", "Dijadwalkan", "Didampingi", "Selesai"] }
  };
  var TEKS_STATUS = {
    konseling: { Baru: "Menunggu jadwal dari guru BK", Dijadwalkan: "Sudah dijadwalkan", Selesai: "Selesai", Dibatalkan: "Dibatalkan" },
    rujukan: { Baru: "Terkirim, belum dibaca", Diterima: "Diterima guru BK", Dijadwalkan: "Siswa sudah dijadwalkan", "Dalam pendampingan": "Dalam pendampingan guru BK", Selesai: "Selesai" }
  };
  function teksStatus(jenis, st) { return (TEKS_STATUS[jenis] || {})[st] || st || "Terkirim"; }

  function langkah(jenis, st) {
    var a = ALUR[jenis], i = a.urut.indexOf(st);
    if (st === "Dibatalkan") return '<p class="pill" style="margin:0;align-self:flex-start">Dibatalkan</p>';
    if (i < 0) i = 0;
    return '<ol class="langkah-mini" aria-label="Status: ' + esc(teksStatus(jenis, st)) + '">' + a.label.map(function (l, k) {
      var cls = k < i || (k === i && k === a.urut.length - 1) ? "selesai" : k === i ? "kini" : "";
      return '<li class="' + cls + '"' + (k === i ? ' aria-current="step"' : "") + "><span>" + (cls === "selesai" ? "✓" : k + 1) + "</span>" + esc(l) + "</li>";
    }).join("") + "</ol>";
  }

  function kartuJadwal(j, judul) {
    if (!j || !j.tanggal) return "";
    var d = tgl(j.tanggal);
    var sudahLewat = d && d < new Date(new Date().toDateString());
    return '<div class="jadwal-kartu' + (sudahLewat ? " lewat" : "") + '">' +
      '<span class="jadwal-tgl" aria-hidden="true">' + d.getDate() + "<small>" + BULAN[d.getMonth()].slice(0, 3).toUpperCase() + "</small></span>" +
      '<span class="jadwal-info"><span class="jadwal-label">' + esc(judul || "Jadwal bertemu guru BK") + "</span>" +
      "<strong>" + esc(tglPanjang(j.tanggal, true)) + "</strong>" +
      "<span>" + esc((j.bentuk === "Daring" ? ["Sesi daring", j.jam] : [j.jam, j.tempat]).filter(Boolean).join(" · ") || "Waktu dan tempat menyusul") + "</span>" +
      (j.bentuk === "Daring" && /^https:\/\/\S+$/.test(j.tautan || "") && !sudahLewat
        ? '<a class="gabung-daring" href="' + esc(j.tautan) + '" target="_blank" rel="noopener">Gabung sesi daring</a>' : "") + "</span></div>";
  }

  function pesan(judul, isi) {
    return isi ? '<div class="pesan-bk"><span class="jadwal-label">' + esc(judul) + "</span><p>" + esc(isi) + "</p></div>" : "";
  }

  // Hasil Cek Balasan untuk pengajuan konseling.
  function kartuCek(d) {
    return '<p style="margin:0;font-size:14px;color:#4A5A6E">' + esc(d.jenis) + (d.topik ? " · " + esc(d.topik) : "") + " · dikirim " + esc(d.dikirim) + "</p>" +
      '<h2 style="margin:0;font-family:Rubik,sans-serif;font-weight:800;font-size:22px">' + esc(teksStatus("konseling", d.status)) + "</h2>" +
      langkah("konseling", d.status) +
      (kartuJadwal(d.jadwal) || (d.status === "Baru" ? '<p style="margin:0;font-size:16px;line-height:1.6;color:#3A4A5E">Guru BK akan menentukan waktu dan tempatnya. Cek lagi besok, atau datang langsung ke ruang BK kalau mendesak.</p>' : "")) +
      pesan("Pesan guru BK", d.balasan);
  }

  // Tautan "Tambahkan ke Google Calendar" (tanpa login ke web BK): pengingat tenggat tugas pembinaan.
  function linkKalender(judul, iso, jam, detail) {
    var p = String(iso || "").split("-"); if (p.length !== 3) return "";
    var j = /^\d{2}:\d{2}$/.test(jam || "") ? jam : "14:00";
    var akhir = j.replace(":", "") + "00", mulaiMenit = +j.slice(0, 2) * 60 + +j.slice(3) - 30;
    if (mulaiMenit < 0) mulaiMenit = 0;
    var mulai = ("0" + Math.floor(mulaiMenit / 60)).slice(-2) + ("0" + (mulaiMenit % 60)).slice(-2) + "00", tgl = p.join("");
    return "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + encodeURIComponent(judul) +
      "&dates=" + tgl + "T" + mulai + "/" + tgl + "T" + akhir + "&ctz=Asia/Jakarta&details=" + encodeURIComponent(detail || "") +
      "&location=" + encodeURIComponent("Ruang BK SMP Labschool Ciracas");
  }
  function sisaHari(iso) {
    var p = String(iso || "").split("-"); if (p.length !== 3) return null;
    var a = new Date(); a.setHours(0, 0, 0, 0);
    return Math.round((new Date(+p[0], +p[1] - 1, +p[2]) - a) / 864e5);
  }
  // Satu kartu tugas pembinaan untuk Portal Siswa (nama disembunyikan, ada form unggah PDF) dan Portal Wali Kelas.
  function jamWaktu(w) { return w ? tglPanjang(w.slice(0, 10)) + (w.length > 10 ? " pukul " + w.slice(11, 16) : "") : ""; }
  function kartuPembinaan(x, untukWali) {
    var sisa = sisaHari(x.tenggat), pill, st = x.status;
    var P = function (bg, fg, t) { return '<span class="pill" style="background:' + bg + ";color:" + fg + '">' + t + "</span>"; };
    if (st === "Sudah dikumpulkan") pill = '<span class="pill pill-selesai">Sudah diterima</span>';
    else if (st === "Menunggu dicek") pill = P("#E4EBFF", "#1565C0", "Menunggu dicek");
    else if (st === "Perlu perbaikan") pill = P("#FFE3D6", "#8A2B12", "Perlu perbaikan");
    else if (x.terlambat) pill = P("#FFE3D6", "#8A2B12", "Lewat tenggat");
    else pill = P("#FFF4CC", "#7A520C", sisa < 0 ? "Lewat tenggat" : sisa === 0 ? "Tenggat hari ini" : sisa === 1 ? "Tenggat besok" : sisa + " hari lagi");
    var tenggat = esc(tglPanjang(x.tenggat, true)) + (x.jam ? " pukul " + esc(x.jam) : "");
    var sub = st === "Sudah dikumpulkan" ? "Diterima guru BK" + (x.dikumpulkan ? " · dikumpulkan " + esc(jamWaktu(x.dikumpulkan)) : "")
      : (x.terlambat ? "Lewat tenggat " : "Tenggat ") + tenggat;
    var judul = (untukWali ? "Tenggat tugas pembinaan: " + x.nama : "Kumpulkan tugas pembinaan") + " (BK)";
    var detail = "Tugas pembinaan: " + x.tugas + (x.keterangan ? "\n" + x.keterangan : "") + "\nKumpulkan PDF lewat Portal Siswa web BK SMP Labschool Ciracas." + (untukWali ? "\nSiswa: " + x.nama + " (" + x.kelas + ")" : "");
    var link = (st === "Belum dikumpulkan" || st === "Perlu perbaikan") && !x.terlambat ? linkKalender(judul, x.tenggat, x.jam, detail) : "";
    var info = "";
    if (x.unggah && st !== "Belum dikumpulkan")
      info += '<p style="margin:0;font-size:14px;color:#1565C0">' + (untukWali ? "Siswa mengunggah PDF " : "Kamu mengunggah ") + "<strong>" + esc(x.namaFile || "tugas.pdf") + "</strong> pada " + esc(jamWaktu(x.unggah)) +
        (x.unggahTerlambat ? ' <span style="color:#A1260D;font-weight:700">(setelah tenggat)</span>' : "") + (st === "Menunggu dicek" ? ". Menunggu dicek guru BK." : ".") + "</p>";
    if (x.catatan && (st === "Perlu perbaikan" || st === "Sudah dikumpulkan"))
      info += '<p class="rg-warnbox" style="margin:0"><strong>Catatan guru BK:</strong> ' + esc(x.catatan) + "</p>";
    var form = "";
    if (!untukWali && (st === "Belum dikumpulkan" || st === "Perlu perbaikan" || st === "Menunggu dicek")) {
      var fid = "pb-file-" + esc(x.id);
      form = '<form class="pb-unggah" data-id="' + esc(x.id) + '" novalidate style="display:flex;flex-direction:column;gap:8px;padding-top:4px">' +
        '<label for="' + fid + '" style="font-size:14px;font-weight:600;color:#0B2545">' + (st === "Menunggu dicek" ? "Salah file? Ganti dengan PDF baru" : st === "Perlu perbaikan" ? "Unggah PDF hasil perbaikan" : "Unggah tugas (PDF, maks 10 MB)") + "</label>" +
        '<input id="' + fid + '" type="file" accept="application/pdf,.pdf" required style="font-size:14px">' +
        '<div class="tombol-baris"><button type="submit" class="' + (st === "Menunggu dicek" ? "btn-line" : "btn-solid") + '">' + (st === "Menunggu dicek" ? "Ganti file" : "Kumpulkan PDF") + "</button></div>" +
        '<p class="form-status" role="status" aria-live="polite"></p></form>';
    }
    return "<li><div class=\"ajuan-kepala\"><div><h3>" + esc(untukWali ? x.nama : x.tugas) + "</h3><p" + (x.terlambat ? ' style="color:#A1260D;font-weight:700"' : "") + ">" + sub +
      "</p></div>" + pill + "</div>" +
      (untukWali ? '<p style="margin:0;font-size:15px;color:#3A4A5E">' + esc(x.tugas) + "</p>" : "") +
      (x.keterangan ? '<p style="margin:0;font-size:14px;color:#3A4A5E">' + esc(x.keterangan) + "</p>" : "") +
      (x.lkpd && x.lkpd.length ? '<div style="font-size:14px"><strong>LKPD yang dikerjakan</strong><ul style="margin:4px 0 0;padding-left:18px;display:flex;flex-direction:column;gap:4px">' + x.lkpd.map(function (l) {
        return "<li>" + (l.url ? '<a href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.nama) + "</a>" : esc(l.nama)) + "</li>"; }).join("") + "</ul></div>" : "") +
      (x.paket ? '<div style="font-size:14px"><strong>' + (untukWali ? "Tugas siswa yang dipilih guru BK" : "Yang harus kamu kerjakan") + '</strong><p style="margin:4px 0 0;white-space:pre-wrap;color:#3A4A5E">' + esc(x.paket) + "</p></div>" : "") +
      (untukWali && x.tindakan ? '<div style="font-size:14px"><strong>Tindakan guru BK / wali kelas</strong><p style="margin:4px 0 0;white-space:pre-wrap;color:#3A4A5E">' + esc(x.tindakan) + "</p></div>" : "") + info + form +
      (link ? '<div class="tombol-baris"><a class="btn-line" style="display:inline-flex;align-items:center;justify-content:center;text-align:center;text-decoration:none;min-height:44px;padding-top:8px;padding-bottom:8px" href="' + esc(link) + '" target="_blank" rel="noopener">Tambahkan ke Google Calendar</a></div>' : "") + "</li>";
  }

  window.BK_JADWAL = { esc: esc, tglPanjang: tglPanjang, teksStatus: teksStatus, langkah: langkah, kartuJadwal: kartuJadwal, pesan: pesan, kartuCek: kartuCek,
    linkKalender: linkKalender, kartuPembinaan: kartuPembinaan };
})();
