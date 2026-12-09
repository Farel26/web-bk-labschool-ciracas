/* Panduan interaktif Web BK SMP Labschool Ciracas — memakai assets/js/panduan.js.
 * Tur dipilih otomatis sesuai halaman (dan sesuai sudah masuk atau belum di portal). */
(function () {
  "use strict";
  if (!window.PanduanTur) return;
  var halaman = (location.pathname.split("/").pop() || "index.html").replace(/\.html$/, "") || "index";
  var q = function (s) { return document.querySelector(s); };
  var tampak = function (s) { var e = q(s); if (!e) return false; var r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.hidden; };
  var sek = function (id) { return function () { var h = document.getElementById(id); return h ? (h.closest("section,form,.card-form,.kartu-stk") || h) : null; }; };
  var hp = function () { return window.matchMedia("(max-width: 860px)").matches; };

  var TUR = {
    index: [
      { el: "#beranda", judul: "Selamat datang di Web BK", teks: "Ini ruang layanan Bimbingan dan Konseling SMP Labschool Ciracas. Semua yang kamu ceritakan ke guru BK dijaga kerahasiaannya." },
      { el: "#layanan", judul: "Pilih layanan", teks: "Ada konseling pribadi, belajar, sosial, dan karier. Pilih yang paling sesuai dengan yang sedang kamu alami." },
      { el: ["#form-konseling", "#konsultasi"], judul: "Atur jadwal konseling", teks: "Isi nama, kelas, topik, dan waktu yang kamu mau. Setelah terkirim kamu mendapat kode untuk mengecek balasan dan jadwal di halaman Cek." },
      { el: "#ruang-bk", judul: "Waktu, lokasi, dan kerahasiaan", teks: "Lihat kapan ruang BK buka dan bagaimana asas kerahasiaan dijalankan." },
      { el: "#materi", judul: "Materi dan tes", teks: "Baca bekal masa SMP dari Buku BK Kelas 7 dan coba Tes Minat Karier untuk lebih mengenal dirimu." },
      { el: "#lapor", judul: "Lapor perundungan", teks: "Mengalami atau melihat perundungan? Laporkan di sini, boleh tanpa nama. Laporan langsung diterima guru BK." },
      { el: function () { return hp() ? q("#menu-btn") : q('#nav-utama a[href="masuk.html"]'); }, judul: "Masuk ke portal", teks: "Siswa, wali kelas, dan guru BK masuk lewat tombol Masuk. Di portal siswa ada check-in perasaan, chat dengan guru BK, dan jadwal konseling." }
    ],
    masuk: [
      { el: '[role="tablist"], #t-siswa', judul: "Pilih peranmu", teks: "Pilih Siswa, Guru BK, atau Wali kelas. Formulir di bawahnya berganti sesuai peran." },
      { el: ["#s-masuk", "#g-masuk", "#w-masuk"], judul: "Masuk dengan akunmu", teks: "Siswa masuk memakai email dan PIN. Setelah berhasil, kamu langsung dibawa ke portal yang sesuai." },
      { el: "#s-aktivasi", judul: "Belum punya akun?", teks: "Siswa baru cukup aktivasi sekali: isi kelas, nama, dan NIS sesuai data sekolah, lalu buat PIN sendiri." }
    ],
    "siswa-masuk": [
      { el: "#form-masuk", judul: "Masuk ke Ruang BK", teks: "Masukkan email dan PIN yang kamu buat saat aktivasi." },
      { el: "#form-aktivasi", judul: "Aktivasi akun", teks: "Belum punya akun? Isi kelas, nama, dan NIS persis seperti data sekolah, lalu buat PIN. Cukup sekali." }
    ],
    "siswa-portal": [
      { el: "#form-checkin", judul: "Check-in perasaan", teks: "Pilih ekspresi yang paling menggambarkan perasaanmu hari ini. Guru BK melihatnya untuk tahu siapa yang mungkin butuh ditemani." },
      { el: sek("h-ajuan"), judul: "Pengajuan konselingku", teks: "Ajukan konseling dan pantau statusnya di sini, termasuk jadwal dan tautan sesi daring bila ada." },
      { el: "#sek-chat", judul: "Chat dengan guru BK", teks: "Kirim pesan langsung ke guru BK. Balasan muncul di sini juga." },
      { el: sek("h-target"), judul: "Target belajar", teks: "Tulis target belajarmu dan centang kalau sudah tercapai." },
      { el: sek("h-fokus"), judul: "Waktu fokus", teks: "Pakai pengatur waktu ini untuk belajar fokus dengan jeda istirahat." },
      { el: sek("h-tes"), judul: "Tes dan hasilku", teks: "Hasil tes minat dan psikotes yang sudah dibagikan guru BK bisa kamu lihat di sini." }
    ],
    "wali-masuk": [
      { el: "#form-masuk", judul: "Portal Wali Kelas", teks: "Masuk dengan akun wali kelas dari guru BK untuk merujuk siswa dan memantau tindak lanjutnya." }
    ],
    "wali-portal": [
      { el: "#wali-tabs", judul: "Menu wali kelas", teks: "Rujukan untuk merujuk siswa ke guru BK, Daftar kelas, Poin kelas, dan Tugas pembinaan siswa kelas Anda." },
      { el: "#form-rujukan", judul: "Kirim rujukan", teks: "Pilih siswa, alasan, dan tingkat urgensi. Rujukan darurat langsung diberi tanda untuk guru BK." },
      { el: ["#daftar-rujukan", "#h-rujukan-saya"], judul: "Pantau status rujukan", teks: "Lihat status, jadwal, dan tanggapan guru BK. Isi catatan konseling tetap rahasia dan tidak ditampilkan." },
      { el: "#form-password", judul: "Ganti password", teks: "Ganti password akun wali kelas Anda di sini." }
    ],
    "guru-masuk": [
      { el: "#form-login", judul: "Dashboard Guru BK", teks: "Khusus guru BK. Data yang dicatat bersifat rahasia dan hanya tersimpan di Google Sheet BK." }
    ],
    "guru-portal": [
      { el: ".rg-nav", judul: "Menu Ruang Guru BK", teks: "Semua pekerjaan BK ada di menu ini. Angka merah menandai hal yang menunggu tindak lanjut." },
      { el: "#t-inbox", judul: "Kotak masuk", teks: "Pengajuan konseling, laporan perundungan, janji orang tua, dan rujukan wali kelas masuk ke sini. Jadwalkan sesi dan buat disposisi dari sini." },
      { el: "#t-chat", judul: "Chat siswa", teks: "Balas pesan siswa dari portal mereka." },
      { el: "#t-checkin", judul: "Check-in emosi", teks: "Pantau perasaan siswa per kelas dan temukan yang mungkin perlu ditemani lebih dulu." },
      { el: "#t-pantau", judul: "Pemantauan kasus", teks: "Ikuti perkembangan kasus dan catat evaluasi setiap sesi." },
      { el: "#t-jurnal", judul: "Jurnal harian", teks: "Catat kegiatan harian guru BK dan cetak jurnal untuk laporan." },
      { el: "#t-akun", judul: "Akun siswa dan wali", teks: "Kelola akun wali kelas dan siswa, reset sandi, dan cetak surat persetujuan orang tua." },
      { el: "#t-statistik", judul: "Statistik", teks: "Rekap layanan per bulan untuk laporan, bisa disalin atau dicetak." }
    ],
    lapor: [
      { el: "form.js-form, form", judul: "Ceritakan kejadiannya", teks: "Isi jenis, tempat, waktu, dan apa yang terjadi. Kamu boleh tidak menulis nama." },
      { el: "#l-kontak", judul: "Kontak (opsional)", teks: "Tinggalkan kontak kalau ingin dihubungi. Setelah terkirim kamu mendapat kode untuk mengecek tindak lanjut." }
    ],
    cek: [
      { el: "#form-cek", judul: "Cek balasan dan jadwal", teks: "Masukkan kode yang kamu dapat saat mengirim konseling atau laporan untuk melihat balasan dan jadwal dari guru BK." }
    ],
    "janji-orang-tua": [
      { el: "form", judul: "Janji temu orang tua", teks: "Isi nama orang tua dan siswa, kelas, nomor WhatsApp, keperluan, dan waktu yang diinginkan. Guru BK akan menghubungi untuk konfirmasi." }
    ],
    materi: [
      { el: "#materi-bab", judul: "Bekal masa SMP", teks: "Enam bab dari Buku BK Kelas 7: Dunia SMP, AKM, Masa Remaja, Teman, NAPZA, serta Minat dan Bakat." },
      { el: "#ref-1", judul: "Permainan refleksi", teks: "Setiap bab punya kartu refleksi acak. Tekan tombolnya untuk mendapat pertanyaan baru yang bisa kamu renungkan." }
    ],
    "tes-minat": [
      { el: "#tm-persetujuan", judul: "Tes Minat Karier RIASEC", teks: "Baca penjelasan dan beri persetujuan dulu. Tes berisi 42 pernyataan dan butuh sekitar 10 menit." },
      { el: "#form-buka", judul: "Sudah pernah tes?", teks: "Masukkan kode hasil untuk membuka lagi hasil tesmu kapan saja." }
    ],
    kaldik: [
      { el: ["#kaldik-terdekat-wrap", "main h1"], judul: "Kegiatan terdekat", teks: "Daftar kegiatan sekolah yang paling dekat dari hari ini." },
      { el: "#kaldik-grid", judul: "Kalender setahun", teks: "Kalender pendidikan 2026/2027 lengkap, diambil otomatis dari kaldik resmi sekolah." }
    ],
    survei: [
      { el: "form", judul: "Survei kepuasan", teks: "Beri penilaian layanan BK yang baru kamu terima. Masukanmu membantu guru BK memperbaiki layanan." }
    ],
    psb: [
      { el: "main", judul: "Informasi PSB", teks: "Informasi Penerimaan Siswa Baru SMP Labschool Ciracas: jadwal, biaya, psikotes, dan persyaratan. Isinya diperbarui langsung oleh sekolah." }
    ],
    angket: [
      { el: "#ak-main", judul: "Angket BK", teks: "Jawab setiap pernyataan dengan jujur. Hasilnya membantu guru BK memahami kebutuhan layananmu." }
    ],
    "alur-penanganan": [
      { el: "main", judul: "Alur penanganan pelanggaran", teks: "Tahapan yang dijalankan sekolah saat menangani pelanggaran, dari laporan sampai pembinaan." }
    ],
    arsip: [
      { el: "main", judul: "Arsip kegiatan", teks: "Dokumentasi kegiatan BK dan sekolah. Buka salah satu kegiatan untuk melihat tujuan, hasil, evaluasi, dan fotonya." }
    ]
  };

  function konteks() {
    if (halaman === "siswa" || halaman === "wali" || halaman === "guru") {
      var portal = halaman === "guru" ? "#panel-dash" : "#panel-portal";
      var masuk = halaman === "guru" ? "#panel-login" : "#panel-masuk";
      if (tampak(portal)) return halaman + "-portal";
      if (tampak(masuk)) return halaman + "-masuk";
      return null;
    }
    if (/^arsip-/.test(halaman)) return null;
    return TUR[halaman] ? halaman : null;
  }

  PanduanTur.mulai({
    app: "webbk", versi: 1,
    warna: { utama: "#1D3FAE", aksen: "#E4A93A" },
    teks: { tombol: "Panduan" },
    tombol: {
      tempat: function () {
        if (hp() || halaman === "index") return null;   // HP dan beranda: tombol melayang di kanan bawah agar header tetap lega
        return q(".site-header.sub-header > a:last-child");
      },
      cara: "before",
      gaya: "margin-left:auto;margin-right:12px"
    },
    konteks: konteks,
    syaratOtomatis: function () { return !document.querySelector("dialog[open], .modal.is-open"); },
    tur: TUR
  });
})();
