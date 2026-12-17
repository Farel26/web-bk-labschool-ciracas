/**
 * Apps Script untuk Web BK SMP Labschool Ciracas.
 * Pasang di Google Sheet "Data Web BK Labschool Ciracas":
 *   Ekstensi > Apps Script > tempel file ini > Simpan
 *   Pertama kali : Terapkan > Deployment baru > Aplikasi web
 *                  (Jalankan sebagai: Saya, Yang memiliki akses: Siapa saja)
 *   Setelah update: Terapkan > Kelola deployment > edit (pensil)
 *                  > Versi: Versi baru > Terapkan   (URL tetap sama)
 *
 * Kalender pendidikan (kaldik) disalin otomatis dari file kaldik sekolah
 * ke tab "Kaldik" setiap jam. Sekali saja: jalankan fungsi pasangPemicuKaldik
 * dari editor (Run) dan izinkan aksesnya. Butuh layanan lanjutan Drive API
 * (Services > + > Drive API).
 */

var TZ = 'Asia/Jakarta';
var MAX_LEN = 3000;
var KALDIK_FILE_ID = '1SRkVqbJFPiJTBWi4tItt7LEzRKZ28c4-';   // Kalender Pendidikan SMP Labscira (PUBLIC).xlsx
var KALDIK_TAB = 'Kaldik';

// Untuk setiap formulir: judul kolom di sheet -> nama isian dari web.
// Kolom yang tidak disebut di sini dibiarkan kosong (untuk diisi guru BK).
var FORMS = {
  Konseling: {
    'Kode': 'kode', 'Nama': 'nama', 'Kelas': 'kelas', 'Topik': 'topik',
    'Waktu yang diinginkan': 'waktu', 'Cerita singkat': 'cerita',
    'Harapan dari sesi': 'harapan', 'Sudah cerita ke': 'sudahCerita', 'Seberapa mengganggu (1-5)': 'ganggu',
    'Persetujuan asas konseling': 'setuju'
  },
  // Kotak curhat anonim ditutup sejak 7 Des 2026: kiriman form=Curhat ditolak
  // ("Formulir tidak dikenal"). Tab Curhat tetap ada sebagai arsip; balasan
  // untuk curhat lama masih bisa dicek lewat CEK di bawah.
  LaporanPerundungan: {
    'Kode': 'kode', 'Pelapor sebagai': 'pelapor', 'Kelas pelapor (opsional)': 'kelas',
    'Jenis perundungan': 'jenis', 'Apa yang terjadi': 'kejadian', 'Tempat': 'tempat',
    'Kapan terjadi': 'kapan', 'Siapa yang terlibat': 'terlibat',
    'Masih berlangsung?': 'berlangsung', 'Nama/kontak pelapor (opsional)': 'kontak'
  },
  JanjiOrangTua: {
    'Nama orang tua/wali': 'nama_ortu', 'Nama siswa': 'nama_siswa', 'Kelas': 'kelas',
    'Nomor WhatsApp': 'wa', 'Keperluan': 'keperluan', 'Waktu yang diinginkan': 'waktu'
  },
  Survei: {
    'Kelas (opsional)': 'kelas', 'Layanan yang diterima': 'layanan',
    'Seberapa terbantu (1-5)': 'terbantu', 'Seberapa nyaman (1-5)': 'nyaman',
    'Mau datang lagi?': 'kembali', 'Saran': 'saran'
  }
};

// Tab yang bisa dicek balasannya lewat kode: kolom balasan yang boleh tampil di web.
var CEK = {
  Curhat: 'Balasan untuk siswa (tampil di web)',
  LaporanPerundungan: 'Balasan untuk pelapor (tampil di web)',
  Konseling: 'Pesan untuk siswa (tampil di web)'
};
var CEK_JENIS = { Curhat: 'Curhat', LaporanPerundungan: 'Laporan perundungan', Konseling: 'Pengajuan konseling' };

/* ---------------- Tab & kolom untuk fitur portal ----------------
 * Tab baru dibuat otomatis, dan kolom yang belum ada ditambahkan di ujung kanan,
 * saat web pertama kali dipanggil setelah Code.gs diperbarui. Data lama tidak diubah.
 * Kolom pertama setiap tab penting: "Waktu masuk" untuk kotak masuk, "ID" untuk catatan bernomor.
 */
var SKEMA_VERSI = '2026-12-15-recap-2';
var RUJUKAN_TAB = 'RujukanWaliKelas';
var AKUN_WALI_TAB = 'AkunWaliKelas';
var AKUN_SISWA_TAB = 'AkunSiswa';
var TARGET_TAB = 'TargetSiswa';
var JURNAL_TAB = 'JurnalHarian';
var SKEMA = {
  Konseling: ['Kode', 'Akun siswa', 'Jadwal sesi', 'Jam sesi', 'Tempat sesi', 'Pesan untuk siswa (tampil di web)',
    'Harapan dari sesi', 'Sudah cerita ke', 'Seberapa mengganggu (1-5)', 'Persetujuan asas konseling', 'Bentuk sesi', 'Tautan sesi daring', 'Ditugaskan ke'],
  RujukanWaliKelas: ['Waktu masuk', 'Kode', 'Nama wali kelas', 'Akun wali kelas', 'Nama siswa', 'Kelas', 'Alasan rujukan',
    'Tingkat urgensi', 'Yang diamati', 'Upaya wali kelas', 'Sudah dibicarakan dengan orang tua?', 'Status',
    'Jadwal sesi', 'Jam sesi', 'Tempat sesi', 'Tanggapan untuk wali kelas (tampil di portal)', 'Catatan internal guru BK', 'Ditangani oleh',
    'Bentuk sesi', 'Ditugaskan ke'],
  AkunWaliKelas: ['Email', 'Nama', 'Kelas perwalian', 'Salt', 'Hash password', 'Aktif', 'Terakhir masuk', 'Dibuat oleh', 'Waktu dibuat'],
  AkunSiswa: ['ID', 'Nama', 'Kelas', 'Email', 'Salt', 'Hash PIN', 'Aktif', 'Waktu aktivasi', 'Terakhir masuk'],
  TargetSiswa: ['ID', 'Waktu input', 'Akun siswa', 'Nama', 'Kelas', 'Target', 'Bidang', 'Tenggat', 'Selesai', 'Waktu selesai'],
  JurnalHarian: ['ID', 'Waktu input', 'Tanggal', 'Jam', 'Jenis kegiatan', 'Sasaran', 'Uraian kegiatan', 'Hasil', 'Tindak lanjut', 'Diinput oleh'],
  CatatanPerkembangan: ['Sesi ke', 'Pendekatan/teknik', 'Pemahaman baru siswa', 'Perasaan siswa', 'Rencana tindakan siswa',
    'Pikiran otomatis', 'Pikiran alternatif', 'Skala kemajuan (1-5)'],
  CheckinEmosi: ['ID', 'Waktu input', 'Tanggal', 'Akun siswa', 'Nama', 'Kelas', 'Skor (1-5)', 'Perasaan', 'Catatan siswa',
    'Ingin ngobrol', 'Ditindaklanjuti oleh', 'Waktu tindak lanjut'],
  FormulirSiswa: ['ID', 'Waktu input', 'Judul', 'Keterangan', 'Link', 'Sasaran', 'Tenggat', 'Aktif', 'Dibuat oleh'],
  FormulirTerisi: ['ID formulir', 'Akun siswa', 'Nama', 'Kelas', 'Waktu'],
  HasilPsikotes: ['ID', 'Waktu input', 'Akun siswa', 'Nama siswa', 'Kelas', 'Jenis tes', 'Tanggal tes', 'Catatan untuk siswa',
    'Tampil untuk siswa', 'Nama file asli', 'Ukuran (KB)', 'Link file (khusus pengelola)', 'File ID (jangan diubah)', 'Diunggah oleh'],
  PesanChat: ['ID', 'Waktu', 'Akun siswa', 'Nama', 'Kelas', 'Dari', 'Nama pengirim', 'Isi', 'Dibaca'],
  LaporanKejadian: ['Kode pelanggaran', 'Poin'],
  KatalogPoin: ['Kode', 'Kelompok', 'Pelanggaran', 'Poin', 'Aktif', 'Aspek', 'Kategori', 'Bentuk sanksi', 'Keterangan', 'Pembinaan/tindak lanjut'],
  MutasiSiswa: ['ID', 'Waktu input', 'Tanggal', 'Jenis', 'Nama', 'Kelas', 'Sekolah asal/tujuan', 'Alasan', 'Nomor surat', 'Diinput oleh'],
  AnggaranBK: ['ID', 'Waktu input', 'Tahun ajaran', 'Kebutuhan', 'Harga satuan', 'Jumlah', 'Satuan', 'Total', 'Keterangan', 'Diinput oleh'],
  TugasPembinaan: ['ID', 'Waktu input', 'Nama siswa', 'Kelas', 'Tugas pembinaan', 'Keterangan', 'Tenggat', 'Jam tenggat', 'Status',
    'Waktu dikumpulkan', 'Undangan kalender', 'ID acara kalender', 'Dibuat oleh', 'File tugas ID (jangan diubah)', 'Nama file tugas',
    'Waktu unggah', 'Catatan guru', 'ID RECAP', 'Paket pembinaan', 'LKPD', 'Tindakan guru']
};
var CHECKIN_TAB = 'CheckinEmosi', FORM_TAB = 'FormulirSiswa', FORM_ISI_TAB = 'FormulirTerisi', HASIL_TAB = 'HasilPsikotes', CHAT_TAB = 'PesanChat';

function pastikanSkema_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('SKEMA_VERSI') === SKEMA_VERSI) return;
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (props.getProperty('SKEMA_VERSI') === SKEMA_VERSI) return;
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    Object.keys(SKEMA).forEach(function (tab) {
      var sh = ss.getSheetByName(tab) || ss.insertSheet(tab);
      var n = sh.getLastColumn();
      var ada = n ? sh.getRange(1, 1, 1, n).getValues()[0].map(function (h) { return String(h).trim(); }) : [];
      var kurang = SKEMA[tab].filter(function (h) { return ada.indexOf(h) < 0; });
      if (kurang.length) sh.getRange(1, n + 1, 1, kurang.length).setValues([kurang]).setFontWeight('bold');
      if (!n) sh.setFrozenRows(1);
    });
    props.setProperty('SKEMA_VERSI', SKEMA_VERSI);
  } finally {
    lock.releaseLock();
  }
}

/* ---------------- Terima isian formulir ---------------- */
function doPost(e) {
  pastikanSkema_();
  // Permintaan dari dashboard guru BK, portal wali kelas, dan portal siswa dikirim sebagai JSON.
  // Ketiganya memakai sesi yang terpisah: token wali kelas/siswa tidak bisa membuka data guru BK.
  var raw = e && e.postData && e.postData.contents;
  if (raw && raw.charAt(0) === '{') {
    try {
      var q = JSON.parse(raw);
      if (q.peran === 'wali') return json_(waliApi_(q));
      if (q.peran === 'siswa') return json_(siswaApi_(q));
      return json_(guruApi_(q));
    }
    catch (err) { return json_({ ok: false, error: 'Permintaan tidak valid.' }); }
  }
  var p = (e && e.parameter) || {};
  if (p.website) return json_({ ok: true });          // jebakan bot
  var map = FORMS[p.form];
  if (!map) return json_({ ok: false, error: 'Formulir tidak dikenal' });

  if (map['Kode'] && !/^BK-[A-Z0-9]{6}$/.test(p.kode || '')) p.kode = newCode_();

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(p.form);
    var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    var row = headers.map(function (h) {
      h = String(h).trim();
      if (h === 'Waktu masuk') return new Date();
      if (h === 'Status') return 'Baru';
      if (map[h]) {
        var v = clean_(p[map[h]]);
        return /\(1-5\)$/.test(h) && v !== '' ? Number(v) : v;
      }
      return '';
    });
    sh.appendRow(row);
  } finally {
    lock.releaseLock();
  }

  notify_(p.form, p);
  return json_({ ok: true, kode: p.kode || '' });
}

/* ---------------- Data untuk web ----------------
 *  ?action=data              -> agenda & pengumuman
 *  ?action=cek&kode=BK-XXXXXX -> status & balasan curhat/laporan
 *  ?action=kaldik             -> kalender pendidikan per bulan
 */
function doGet(e) {
  pastikanSkema_();
  var p = (e && e.parameter) || {};
  if (p.action === 'cek') return json_(cek_(String(p.kode || '').trim().toUpperCase()));
  if (p.action === 'kaldik') return json_(kaldik_());
  if (p.action === 'hasilMinat') return json_(riasecHasil_(String(p.kode || '').trim().toUpperCase()));
  return json_(data_());
}

function data_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');

  var bk = ss.getSheetByName('Agenda').getDataRange().getValues().slice(1)
    .filter(function (r) { return r[0] && String(r[4]).trim().toUpperCase() === 'YA'; })
    .map(function (r) {
      return { mulai: ymd_(r[0]), selesai: r[1] ? ymd_(r[1]) : ymd_(r[0]), judul: String(r[2]), keterangan: String(r[3] || '') };
    });
  var sekolah = kaldikRows_()
    .filter(function (k) { return k.jenis === 'Kegiatan' && k.mulai; })
    .map(function (k) { return { mulai: k.mulai, selesai: k.selesai || k.mulai, judul: k.judul.replace(/^Perkiraan\s+/i, ''), keterangan: /^Perkiraan/i.test(k.judul) ? 'Perkiraan' : '' }; });
  var agenda = bk.concat(sekolah)
    .filter(function (a) { return (a.selesai || a.mulai) >= today; })
    .sort(function (a, b) { return a.mulai < b.mulai ? -1 : 1; });
  var seen = {};
  agenda = agenda.filter(function (a) { var k = a.judul.toLowerCase(); if (seen[k]) return false; seen[k] = true; return true; }).slice(0, 4);

  var info = ss.getSheetByName('Pengumuman').getDataRange().getValues().slice(1)
    .filter(function (r) { return r[0] && String(r[2]).trim().toUpperCase() === 'YA'; })[0];

  return { agenda: agenda, pengumuman: info ? { teks: String(info[0]), link: String(info[1] || '') } : null };
}

function cek_(kode) {
  if (!/^BK-[A-Z0-9]{6}$/.test(kode)) return { found: false };
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  for (var tab in CEK) {
    var sh = ss.getSheetByName(tab);
    if (!sh) continue;
    var v = sh.getDataRange().getValues();
    var h = v[0].map(function (x) { return String(x).trim(); });
    var iKode = h.indexOf('Kode'), iStatus = h.indexOf('Status'), iBalas = h.indexOf(CEK[tab]), iWaktu = h.indexOf('Waktu masuk');
    if (iKode < 0) continue;
    for (var r = 1; r < v.length; r++) {
      if (String(v[r][iKode]).trim().toUpperCase() === kode) {
        var out = {
          found: true,
          jenis: CEK_JENIS[tab],
          dikirim: v[r][iWaktu] instanceof Date ? Utilities.formatDate(v[r][iWaktu], TZ, 'd MMM yyyy') : String(v[r][iWaktu]),
          status: String(v[r][iStatus] || 'Baru'),
          balasan: iBalas >= 0 ? String(v[r][iBalas] || '') : ''
        };
        if (tab === 'Konseling') {
          var ambil = function (k) { var i = h.indexOf(k); return i < 0 ? '' : v[r][i]; };
          out.topik = String(ambil('Topik') || '');
          out.jadwal = { tanggal: tglKey_(ambil('Jadwal sesi')), jam: teks_(ambil('Jam sesi')), tempat: teks_(ambil('Tempat sesi')),
            bentuk: teks_(ambil('Bentuk sesi')) || 'Tatap muka', tautan: out.status === 'Dijadwalkan' ? teks_(ambil('Tautan sesi daring')) : '' };
        }
        return out;
      }
    }
  }
  return { found: false };
}


/* ---------------- Kalender pendidikan ---------------- */
// Salin kaldik dari file xlsx sekolah ke tab "Kaldik". Dipanggil pemicu tiap jam.
function syncKaldik() {
  var file = DriveApp.getFileById(KALDIK_FILE_ID);
  var props = PropertiesService.getScriptProperties();
  var stamp = String(file.getLastUpdated().getTime());
  if (props.getProperty('KALDIK_STAMP') === stamp) return 'tidak berubah';

  var tmp = Drive.Files.create({ name: 'tmp-kaldik-web-bk', mimeType: 'application/vnd.google-apps.spreadsheet' }, file.getBlob());
  try {
    var src = SpreadsheetApp.openById(tmp.id);
    var sh = src.getSheetByName('Public') || src.getSheets()[0];
    var months = parseKaldik_(sh.getDataRange().getValues());
    var rows = [];
    months.forEach(function (b) {
      b.kegiatan.forEach(function (k) { rows.push([b.bulan, b.key, b.hbe, b.mingguEfektif, 'Kegiatan', k.tgl, k.judul, k.mulai, k.selesai]); });
      b.libur.forEach(function (k) { rows.push([b.bulan, b.key, b.hbe, b.mingguEfektif, 'Libur', k.tgl, k.nama, k.mulai, k.selesai]); });
      if (!b.kegiatan.length && !b.libur.length) rows.push([b.bulan, b.key, b.hbe, b.mingguEfektif, '', '', '', '', '']);
    });
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var out = ss.getSheetByName(KALDIK_TAB) || ss.insertSheet(KALDIK_TAB);
    out.clearContents();
    out.getRange(1, 1, 1, 9).setValues([['Bulan', 'Kunci', 'HBE', 'Minggu efektif', 'Jenis', 'Tanggal', 'Kegiatan', 'Mulai', 'Selesai']]);
    if (rows.length) out.getRange(2, 1, rows.length, 9).setNumberFormat('@').setValues(rows.map(function (r) { return r.map(String); }));
    props.setProperty('KALDIK_STAMP', stamp);
    props.setProperty('KALDIK_SYNC', Utilities.formatDate(new Date(), TZ, 'd MMM yyyy HH:mm'));
    return rows.length + ' baris';
  } finally {
    DriveApp.getFileById(tmp.id).setTrashed(true);
  }
}

// Jalankan SEKALI dari editor: memasang pemicu tiap jam lalu menyalin kaldik pertama kali.
function pasangPemicuKaldik() {
  ScriptApp.getProjectTriggers().forEach(function (tr) {
    if (tr.getHandlerFunction() === 'syncKaldik') ScriptApp.deleteTrigger(tr);
  });
  ScriptApp.newTrigger('syncKaldik').timeBased().everyHours(1).create();
  PropertiesService.getScriptProperties().deleteProperty('KALDIK_STAMP');
  return syncKaldik();
}

function kaldikRows_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(KALDIK_TAB);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 9).getDisplayValues().map(function (r) {
    return { bulan: r[0], key: Number(r[1]), hbe: r[2], mingguEfektif: r[3], jenis: r[4], tgl: r[5], judul: r[6], mulai: r[7], selesai: r[8] };
  });
}

function kaldik_() {
  var map = {}, list = [];
  kaldikRows_().forEach(function (r) {
    var b = map[r.key];
    if (!b) { b = map[r.key] = { bulan: r.bulan, key: r.key, hbe: r.hbe, mingguEfektif: r.mingguEfektif, kegiatan: [], libur: [] }; list.push(b); }
    if (r.jenis === 'Kegiatan') b.kegiatan.push({ tgl: r.tgl, judul: r.judul, mulai: r.mulai, selesai: r.selesai });
    if (r.jenis === 'Libur') b.libur.push({ tgl: r.tgl, nama: r.judul, mulai: r.mulai, selesai: r.selesai });
  });
  list.sort(function (a, b) { return a.key - b.key; });
  return {
    bulan: list,
    diperbarui: PropertiesService.getScriptProperties().getProperty('KALDIK_SYNC') || '',
    sumber: 'https://docs.google.com/spreadsheets/d/' + KALDIK_FILE_ID + '/edit'
  };
}

/* ---------------- Parser kalender pendidikan ---------------- */
var BULAN_ID = ['JANUARI','FEBRUARI','MARET','APRIL','MEI','JUNI','JULI','AGUSTUS','SEPTEMBER','OKTOBER','NOVEMBER','DESEMBER'];
var BULAN_SINGKAT = ['jan','feb','mar','apr','mei','jun','jul','agu','sep','okt','nov','des'];
var HARI = ['minggu','senin','selasa','rabu','kamis','jumat','sabtu'];

function isDate_(v) { return Object.prototype.toString.call(v) === '[object Date]'; }

// Sel tanggal bisa berupa angka, teks ("14-18", "28 - 1 Okt") atau tanggal
// yang salah terbaca Excel ("10-11" menjadi 10 Nov). Ubah semuanya ke teks.
function tglText_(v) {
  if (isDate_(v)) return v.getDate() + ' - ' + (v.getMonth() + 1);
  if (typeof v === 'number') return String(Math.round(v));
  return String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
}
function txt_(v) { return String(v == null ? '' : v).replace(/\s*\n\s*-?\s*/g, '; ').replace(/^[-;\s]+/, '').replace(/\s+/g, ' ').trim(); }

// Hitung tanggal mulai & selesai (yyyy-mm-dd) dari teks tanggal dalam bulan tertentu.
// Contoh: "14-18", "28 - 1 Okt", "28 Sep - 2 Okt", "26 - 9 Juli".
function bulanDari_(s) {
  s = (s || '').toLowerCase();
  for (var i = 0; i < 12; i++) if (s.indexOf(BULAN_SINGKAT[i]) === 0) return i;
  return -1;
}
function rentang_(t, year, month) {
  if (/pekan/i.test(t)) return null;
  var m = t.match(/^(\d{1,2})\s*([A-Za-z]+)?\s*(?:[-\u2013]\s*(\d{1,2})\s*([A-Za-z]+)?)?/);
  if (!m) return null;
  var d1 = Number(m[1]), d2 = m[3] ? Number(m[3]) : d1;
  if (d1 < 1 || d1 > 31 || d2 < 1 || d2 > 31) return null;
  var m1 = bulanDari_(m[2]), m2 = bulanDari_(m[4]);
  if (m1 < 0) m1 = month;
  if (m2 < 0) m2 = m[3] ? (d2 < d1 && m1 === month ? month + 1 : m1) : m1;
  function fix(mi) {
    var y = year;
    if (mi > 11) { mi -= 12; y++; }
    else if (mi - month > 6) y--;
    else if (month - mi > 6) y++;
    return [y, mi];
  }
  function f(a, d) { return a[0] + '-' + ('0' + (a[1] + 1)).slice(-2) + '-' + ('0' + d).slice(-2); }
  return { mulai: f(fix(m1), d1), selesai: f(fix(m2), d2) };
}

function parseKaldik_(g) {
  var months = [];
  [1, 11].forEach(function (o) {
    for (var r = 0; r < g.length; r++) {
      var head = txt_(g[r][o]).toUpperCase();
      var mm = head.match(/^([A-Z]+)\s+(\d{4})$/);
      if (!mm || BULAN_ID.indexOf(mm[1]) < 0 || txt_(g[r][o + 7]).toUpperCase() !== 'TANGGAL') continue;
      var month = BULAN_ID.indexOf(mm[1]), year = Number(mm[2]);
      var prev = g[r - 1] || [];
      var b = { bulan: mm[1].charAt(0) + mm[1].slice(1).toLowerCase() + ' ' + year, key: year * 100 + month + 1,
                hbe: txt_(prev[o]).replace(/^HBE:\s*/i, ''), mingguEfektif: txt_(prev[o + 8]).replace(/^Minggu Efektif:\s*/i, ''),
                kegiatan: [], libur: [] };
      for (var k = r + 1; k < g.length; k++) {
        var row = g[k] || [];
        if (/^HBE:/i.test(txt_(row[o])) || (k > r + 1 && /^[A-Z]+\s+\d{4}$/.test(txt_(row[o]).toUpperCase()) && BULAN_ID.indexOf(txt_(row[o]).toUpperCase().split(/\s+/)[0]) >= 0)) break;
        var t = tglText_(row[o + 7]), keg = txt_(row[o + 8]);
        if (keg && t.toUpperCase() !== 'TANGGAL' && keg.toUpperCase() !== 'KEGIATAN') {
          var rg = rentang_(t, year, month);
          b.kegiatan.push({ tgl: t, judul: keg, mulai: rg ? rg.mulai : '', selesai: rg ? rg.selesai : '' });
        }
        var a = row[o], nm = row[o + 1];
        if ((typeof a === 'number' || isDate_(a) || /^\d/.test(txt_(a))) && typeof nm === 'string' && nm.trim().length > 3 &&
            HARI.indexOf(nm.trim().toLowerCase()) < 0) {
          var tl = tglText_(a), rl = rentang_(tl, year, month);
          b.libur.push({ tgl: tl, nama: txt_(nm), mulai: rl ? rl.mulai : '', selesai: rl ? rl.selesai : '' });
        }
      }
      b.kegiatan.sort(function (x, y) { return (x.mulai || '9') < (y.mulai || '9') ? -1 : 1; });
      b.libur.sort(function (x, y) { return (x.mulai || '9') < (y.mulai || '9') ? -1 : 1; });
      months.push(b);
    }
  });
  months.sort(function (x, y) { return x.key - y.key; });
  return months;
}


/* ================= Dashboard guru BK (login) ================= */
// Akun ada di tab "AkunGuruBK": Username | Nama | Salt | Hash password | Aktif | Terakhir masuk.
// Password tidak pernah disimpan apa adanya, hanya hash-nya.
var AKUN_TAB = 'AkunGuruBK';
var CATATAN_TAB = 'CatatanPerkembangan';
var RIASEC_TAB = 'TesMinatKarier';         // tes minat karier RIASEC dari halaman tes-minat.html
var RIASEC_KUNCI = 'RIASECRACEISSRCEAIESIRACCIASERARISCERCISAE';
var RIASEC_URUT = ['R', 'I', 'A', 'S', 'E', 'C'];
var RIASEC_NAMA = { R: 'Realistis', I: 'Investigatif', A: 'Artistik', S: 'Sosial', E: 'Wirausaha', C: 'Konvensional' };   // catatan perkembangan kasus (dipakai juga di profil siswa)
var SESI_DETIK = 6 * 60 * 60;          // sesi login berlaku 6 jam
var MAKS_GAGAL = 5;                    // 5x salah password -> dikunci 15 menit
var KUNCI_DETIK = 15 * 60;

var KEJADIAN_KATEGORI = ['Pelanggaran ringan', 'Pelanggaran sedang', 'Pelanggaran berat', 'Konflik antarsiswa', 'Perundungan', 'Masalah pribadi/emosi', 'Masalah belajar', 'Lainnya'];

function guruApi_(q) {
  if (q.action === 'login') return login_(String(q.username || ''), String(q.password || ''));
  if (q.action === 'simpanRiasec') return riasecSimpan_(q.data || {});   // tes minat karier: publik, tanpa login
  var u = sesi_(q.token);
  if (!u) return { ok: false, auth: false, error: 'Sesi berakhir. Silakan masuk lagi.' };
  switch (q.action) {
    case 'logout': CacheService.getScriptCache().remove('tok_' + q.token); return { ok: true };
    case 'cekSesi': return { ok: true, nama: u.nama, username: u.username, kategori: KEJADIAN_KATEGORI };
    case 'simpanKejadian': return simpanKejadian_(u, q.data || {});
    case 'simpanPerjanjian': return simpanPerjanjian_(u, q.data || {});
    case 'simpanSurat': return simpanSurat_(u, q.data || {});
    case 'daftar': return daftar_(String(q.jenis || ''));
    case 'gantiPassword': return gantiPassword_(u, String(q.lama || ''), String(q.baru || ''));
    case 'akunGuru': return akunGuru_(u);
    case 'resetPasswordGuru': return resetPasswordGuru_(u, String(q.username || ''));
    case 'profil': return profil_(String(q.nama || ''));
    case 'namaSiswa': return namaSiswa_();
    case 'inbox': return inbox_(String(q.jenis || ''), q.semua === true);
    case 'perbarui': return perbarui_(u, String(q.jenis || ''), String(q.ref || ''), q.data || {});
    case 'statistik': return statistik_(String(q.dari || ''), String(q.sampai || ''));
    case 'infoBackup': return infoBackup_();
    case 'unggahScan': return unggahScan_(u, q.data || {});
    case 'cariNomor': return cariNomor_(String(q.nomor || ''));
    case 'daftarNomor': return daftarNomor_();
    case 'pemantauan': return pemantauan_(q.semua === true);
    case 'tambahCatatan': return tambahCatatan_(u, q.data || {});
    case 'laporanBulanan': return laporanBulanan_(String(q.bulan || ''));
    case 'daftarMinat': return riasecDaftar_(String(q.kelas || ''));
    case 'daftarScan': return daftarScan_(String(q.cari || ''));
    case 'lihatScan': return lihatScan_(String(q.id || ''));
    case 'hapusScan': return hapusScan_(u, String(q.id || ''));
    case 'simpanJurnal': return simpanJurnal_(u, q.data || {});
    case 'daftarJurnal': return daftarJurnal_(String(q.dari || ''), String(q.sampai || ''));
    case 'hapusJurnal': return hapusJurnal_(String(q.id || ''));
    case 'daftarAkunWali': return daftarAkunWali_();
    case 'simpanAkunWali': return simpanAkunWali_(u, q.data || {});
    case 'resetAkunWali': return resetAkunWali_(String(q.email || ''));
    case 'aktifAkunWali': return aktifAkunWali_(String(q.email || ''), q.aktif === true);
    case 'daftarAkunSiswa': return daftarAkunSiswa_(String(q.cari || ''));
    case 'resetPinSiswa': return resetPinSiswa_(String(q.id || ''));
    case 'aktifAkunSiswa': return aktifAkunSiswa_(String(q.id || ''), q.aktif === true);
    case 'checkinRingkas': return checkinRingkas_();
    case 'tandaiCheckin': return tandaiCheckin_(u, String(q.akun || ''));
    case 'simpanFormulir': return simpanFormulir_(u, q.data || {});
    case 'daftarFormulir': return daftarFormulir_();
    case 'aktifFormulir': return aktifFormulir_(String(q.id || ''), q.aktif === true);
    case 'unggahHasil': return unggahHasil_(u, q.data || {});
    case 'daftarHasil': return daftarHasil_(String(q.cari || ''));
    case 'lihatHasil': return lihatHasil_(String(q.id || ''), null);
    case 'tampilHasil': return tampilHasil_(String(q.id || ''), q.tampil === true);
    case 'hapusHasil': return hapusHasil_(String(q.id || ''));
    case 'chatDaftar': return chatDaftar_();
    case 'chatAmbil': return chatAmbil_(String(q.akun || ''), Number(q.sejak) || 0, 'guru');
    case 'chatKirim': return chatKirim_(String(q.akun || ''), String(q.isi || ''), 'Guru BK', u.nama);
    case 'hapusDataSiswa': return hapusDataSiswa_(String(q.id || ''));
    case 'bersihkanAlumni': return bersihkanAlumni_(q.jalankan === true);
    case 'angketRekap': return angketRekap_(String(q.kelas || ''));
    case 'catatIzinOrtu': return catatIzinOrtu_(u, String(q.akun || ''), q.izin === true);
    case 'bukaUlangAngket': return bukaUlangAngket_(String(q.akun || ''), String(q.jenis || ''));
    case 'aturAngket': return aturAngket_(q.wajibOrtu === true);
    case 'dataSiswaGuru': return dataSiswaGuru_();
    case 'dasbor': return dasbor_();
    case 'katalogPoin': return katalogPoin_();
    case 'rekapPoin': return rekapPoin_(String(q.kelas || ''), String(q.dari || ''), String(q.sampai || ''));
    case 'simpanMutasi': return simpanMutasi_(u, q.data || {});
    case 'daftarMutasi': return daftarMutasi_();
    case 'hapusMutasi': return hapusBarisId_(MUTASI_TAB, String(q.id || ''), 'Catatan mutasi tidak ditemukan.');
    case 'simpanAnggaran': return simpanAnggaran_(u, q.data || {});
    case 'daftarAnggaran': return daftarAnggaran_();
    case 'hapusAnggaran': return hapusBarisId_(ANGGARAN_TAB, String(q.id || ''), 'Baris anggaran tidak ditemukan.');
    case 'penerimaPembinaan': return penerimaPembinaan_(String(q.nama || ''), String(q.kelas || ''));
    case 'simpanPembinaan': return simpanPembinaan_(u, q.data || {});
    case 'daftarPembinaan': return daftarPembinaan_();
    case 'statusPembinaan': return statusPembinaan_(String(q.id || ''), String(q.status || ''), String(q.catatan || ''));
    case 'lihatFilePembinaan': return lihatFilePembinaan_(String(q.id || ''));
    case 'drafRecap': return drafRecap_();
    case 'putuskanRecap': return putuskanRecap_(u, q.data || {});
    case 'paketRecap': return paketRecap_();
    case 'buatDrafRecap': return buatDrafRecap_(u, q.data || {});
  }
  return { ok: false, error: 'Aksi tidak dikenal.' };
}

function hash_(salt, pw) {
  function hex(bytes) { return bytes.map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join(''); }
  var h = hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ':' + pw, Utilities.Charset.UTF_8));
  for (var i = 0; i < 300; i++) h = hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + salt, Utilities.Charset.UTF_8));
  return h;
}

function akun_(username) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(AKUN_TAB);
  var v = sh.getDataRange().getDisplayValues();
  for (var r = 1; r < v.length; r++) {
    if (String(v[r][0]).trim().toLowerCase() === username) {
      return { row: r + 1, username: username, nama: v[r][1], salt: v[r][2], hash: v[r][3], aktif: String(v[r][4]).trim().toUpperCase() === 'YA', sh: sh };
    }
  }
  return null;
}

function login_(username, password) {
  username = username.trim().toLowerCase();
  var cache = CacheService.getScriptCache();
  var kFail = 'fail_' + username;
  var gagal = Number(cache.get(kFail) || 0);
  if (gagal >= MAKS_GAGAL) return { ok: false, error: 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.' };
  var a = username ? akun_(username) : null;
  if (!a || !a.aktif || !password || hash_(a.salt, password) !== a.hash) {
    cache.put(kFail, String(gagal + 1), KUNCI_DETIK);
    Utilities.sleep(600);
    return { ok: false, error: 'Username atau password salah.' };
  }
  cache.remove(kFail);
  var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  cache.put('tok_' + token, JSON.stringify({ username: a.username, nama: a.nama }), SESI_DETIK);
  a.sh.getRange(a.row, 6).setValue(Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'));
  return { ok: true, token: token, nama: a.nama, username: a.username, kategori: KEJADIAN_KATEGORI };
}

function sesi_(token) {
  if (!token || !/^[a-f0-9]{64}$/.test(String(token))) return null;
  var s = CacheService.getScriptCache().get('tok_' + token);
  return s ? JSON.parse(s) : null;
}

function gantiPassword_(u, lama, baru) {
  var a = akun_(u.username);
  if (!a || hash_(a.salt, lama) !== a.hash) return { ok: false, error: 'Password lama salah.' };
  if (baru.length < 8) return { ok: false, error: 'Password baru minimal 8 karakter.' };
  var salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  a.sh.getRange(a.row, 3, 1, 2).setNumberFormat('@').setValues([[salt, hash_(salt, baru)]]);
  return { ok: true };
}

// Admin (akun "farel") bisa membuat password sementara untuk guru BK lain yang lupa password.
// Password asli tidak bisa dilihat karena hanya hash-nya yang disimpan.
var ADMIN_GURU = ['farel'];
function akunGuru_(u) {
  var t = tabel_(AKUN_TAB);
  return { ok: true, admin: ADMIN_GURU.indexOf(u.username) >= 0, items: t.rows.filter(function (r) { return String(r[0] || '').trim(); }).map(function (r) {
    return { username: teks_(r[0]), nama: teks_(sel_(t, r, 'Nama')), aktif: String(sel_(t, r, 'Aktif')).trim().toUpperCase() === 'YA', saya: String(r[0]).trim().toLowerCase() === u.username };
  }) };
}
function resetPasswordGuru_(u, username) {
  if (ADMIN_GURU.indexOf(u.username) < 0) return { ok: false, error: 'Hanya admin yang bisa membuat password sementara untuk guru lain.' };
  username = username.trim().toLowerCase();
  if (!username || username === u.username) return { ok: false, error: 'Untuk akun sendiri, pakai Ganti password.' };
  var a = akun_(username);
  if (!a) return { ok: false, error: 'Akun guru tidak ditemukan.' };
  var pw = passwordSementara_(), salt = saltBaru_();
  a.sh.getRange(a.row, 3, 1, 2).setNumberFormat('@').setValues([[salt, hash_(salt, pw)]]);
  CacheService.getScriptCache().remove('fail_' + username);
  return { ok: true, password: pw, username: username, nama: a.nama };
}

function nextId_(sh, prefix) {
  var today = Utilities.formatDate(new Date(), TZ, 'yyyyMMdd');
  var n = 0, ids = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues() : [];
  ids.forEach(function (r) { if (String(r[0]).indexOf(prefix + '-' + today) === 0) n++; });
  return prefix + '-' + today + '-' + ('00' + (n + 1)).slice(-3);
}

function tulisBaris_(tab, nilai, prefix) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(tab);
    var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
    nilai['ID'] = nextId_(sh, prefix || (tab === 'LaporanKejadian' ? 'KJ' : 'SP'));
    nilai['Waktu input'] = new Date();
    sh.appendRow(headers.map(function (h) { return nilai.hasOwnProperty(h) ? nilai[h] : ''; }));
    return nilai['ID'];
  } finally {
    lock.releaseLock();
  }
}

function wajib_(d, keys) {
  for (var i = 0; i < keys.length; i++) if (!String(d[keys[i]] || '').trim()) return keys[i];
  return '';
}

function simpanKejadian_(u, d) {
  var kurang = wajib_(d, ['tanggal', 'nama', 'kelas', 'deskripsi', 'tindakLanjut']);
  if (kurang) return { ok: false, error: 'Kolom wajib belum diisi.' };
  var butir = butirPoin_(d.kodePoin);
  if (d.kodePoin && !butir) return { ok: false, error: 'Butir pelanggaran tidak ada di daftar poin.' };
  var id = tulisBaris_('LaporanKejadian', {
    'Kode pelanggaran': butir ? butir.kode + ' ' + butir.nama : '', 'Poin': butir ? butir.poin : '',
    'Tanggal kejadian': clean_(d.tanggal), 'Nama siswa': clean_(d.nama), 'Kelas': clean_(d.kelas),
    'Kategori': KEJADIAN_KATEGORI.indexOf(d.kategori) >= 0 ? d.kategori : 'Lainnya',
    'Deskripsi kejadian': clean_(d.deskripsi), 'Tindak lanjut guru BK': clean_(d.tindakLanjut),
    'Status': ['Dalam pendampingan', 'Selesai', 'Dirujuk/alih tangan'].indexOf(d.status) >= 0 ? d.status : 'Dalam pendampingan',
    'Diinput oleh': u.nama, 'Pantau berikutnya': /^\d{4}-\d{2}-\d{2}$/.test(d.pantau || '') && d.status !== 'Selesai' ? d.pantau : ''
  });
  return { ok: true, id: id };
}

function simpanPerjanjian_(u, d) {
  var kurang = wajib_(d, ['tanggal', 'nama', 'kelas', 'poin']);
  if (kurang) return { ok: false, error: 'Kolom wajib belum diisi.' };
  if (d.setuju !== true) return { ok: false, error: 'Persetujuan siswa belum dicentang.' };
  var poin = String(d.poin).split(/\n+/).map(function (s) { return s.trim(); }).filter(String);
  var id = tulisBaris_('SuratPerjanjian', {
    'Tanggal perjanjian': clean_(d.tanggal), 'Nama siswa': clean_(d.nama), 'Kelas': clean_(d.kelas),
    'Nama orang tua/wali': clean_(d.ortu), 'Poin kesepakatan': clean_(poin.join('\n')),
    'Disetujui siswa': 'YA', 'Diinput oleh': u.nama
  });
  return { ok: true, id: id, guru: u.nama };
}

// 15 data terbaru untuk ditampilkan di dashboard (hanya untuk guru yang login).
function daftar_(jenis) {
  var tab = jenis === 'perjanjian' ? 'SuratPerjanjian' : jenis === 'surat' ? SURAT_TAB : 'LaporanKejadian';
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(tab);
  if (sh.getLastRow() < 2) return { ok: true, rows: [] };
  var v = sh.getDataRange().getDisplayValues();
  var h = v[0];
  var rows = v.slice(1).filter(function (r) { return r[0]; }).slice(-15).reverse().map(function (r) {
    var o = {}; h.forEach(function (k, i) { o[k] = r[i]; }); return o;
  });
  var jumlahScan = scanPerNomor_();
  rows.forEach(function (o) { o._scan = jumlahScan[String(o['ID'] || '').toUpperCase()] || 0; });
  return { ok: true, rows: rows };
}

/* ---------------- Surat lain: panggilan, rujukan, home visit ---------------- */
var SURAT_TAB = 'SuratLain';
var SURAT_JENIS = {
  panggilan: { nama: 'Surat panggilan orang tua', prefix: 'PG',
    isian: [['hariTanggal', 'Hari/tanggal pertemuan'], ['waktu', 'Waktu'], ['tempat', 'Tempat'], ['keperluan', 'Keperluan']] },
  rujukan: { nama: 'Surat rujukan (alih tangan kasus)', prefix: 'RJ',
    isian: [['tujuan', 'Dirujuk kepada'], ['masalah', 'Permasalahan'], ['upaya', 'Upaya yang sudah dilakukan'], ['alasan', 'Alasan rujukan']] },
  homevisit: { nama: 'Berita acara home visit', prefix: 'HV',
    isian: [['alamat', 'Alamat yang dikunjungi'], ['ditemui', 'Pihak yang ditemui'], ['hasil', 'Hasil kunjungan'], ['kesepakatan', 'Kesepakatan/tindak lanjut']] }
};

function simpanSurat_(u, d) {
  var j = SURAT_JENIS[d.jenis];
  if (!j) return { ok: false, error: 'Jenis surat tidak dikenal.' };
  var kurang = wajib_(d, ['tanggal', 'nama', 'kelas'].concat(j.isian.map(function (f) { return f[0]; })));
  if (kurang) return { ok: false, error: 'Kolom wajib belum diisi.' };
  var rinci = { jenis: d.jenis }, baris = [];
  j.isian.forEach(function (f) { rinci[f[0]] = String(d[f[0]]).trim().slice(0, MAX_LEN); baris.push(f[1] + ': ' + rinci[f[0]]); });
  var id = tulisBaris_(SURAT_TAB, {
    'Jenis surat': j.nama, 'Tanggal surat': clean_(d.tanggal), 'Nama siswa': clean_(d.nama), 'Kelas': clean_(d.kelas),
    'Nama orang tua/wali': clean_(d.ortu), 'Rincian': clean_(baris.join('\n')), 'Diinput oleh': u.nama,
    'Data cetak (jangan diubah)': JSON.stringify(rinci)
  }, j.prefix);
  return { ok: true, id: id, guru: u.nama };
}

/* ---------------- Bantuan baca sheet ---------------- */
function tabel_(tab) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(tab);
  if (!sh || sh.getLastRow() < 2) return { h: [], rows: [], sh: sh };
  var v = sh.getDataRange().getValues();
  return { h: v[0].map(function (x) { return String(x).trim(); }), rows: v.slice(1), sh: sh };
}
function kol_(t, nama) { return t.h.indexOf(nama); }
function sel_(t, r, nama) { var i = t.h.indexOf(nama); return i < 0 ? '' : r[i]; }
function teks_(v) {
  if (isDate_(v)) return Utilities.formatDate(v, TZ, 'd MMM yyyy HH:mm');
  return String(v == null ? '' : v).replace(/^'/, '');
}
// Tanggal apa pun -> yyyy-MM-dd (untuk urut & filter).
function tglKey_(v) {
  if (isDate_(v)) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  var s = String(v || '').trim(), m;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return m[0];
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  return '';
}
function norm_(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }

/* ---------------- Profil siswa ---------------- */
// Satu nama -> semua catatan tentang siswa itu dari beberapa tab.
var PROFIL_SUMBER = [
  { tab: 'LaporanKejadian', jenis: 'Laporan kejadian', nama: 'Nama siswa', tgl: 'Tanggal kejadian', judul: 'Kategori',
    isi: ['Deskripsi kejadian', 'Tindak lanjut guru BK', 'Catatan tambahan'], status: 'Status', oleh: 'Diinput oleh' },
  { tab: 'SuratPerjanjian', jenis: 'Surat perjanjian', nama: 'Nama siswa', tgl: 'Tanggal perjanjian',
    isi: ['Poin kesepakatan', 'Nama orang tua/wali', 'Catatan tambahan'], oleh: 'Diinput oleh' },
  { tab: SURAT_TAB, jenisKol: 'Jenis surat', nama: 'Nama siswa', tgl: 'Tanggal surat', isi: ['Rincian', 'Nama orang tua/wali'], oleh: 'Diinput oleh' },
  { tab: 'Konseling', jenis: 'Permintaan konseling', nama: 'Nama', tgl: 'Waktu masuk', judul: 'Topik',
    isi: ['Cerita singkat', 'Catatan tindak lanjut'], status: 'Status', oleh: 'Ditangani oleh' },
  { tab: CATATAN_TAB, jenis: 'Catatan perkembangan', nama: 'Nama siswa', tgl: 'Tanggal', judul: 'Nomor kasus',
    isi: ['Catatan perkembangan', 'Rencana tindak lanjut', 'Pantau berikutnya'], status: 'Status kasus', oleh: 'Diinput oleh' },
  { tab: 'ArsipScan', jenisKol: 'Jenis dokumen', jenisAwal: 'Scan: ', nama: 'Nama siswa', tgl: 'Tanggal dokumen',
    isi: ['Nomor terkait', 'Keterangan'], oleh: 'Diunggah oleh' },
  { tab: RIASEC_TAB, jenis: 'Tes minat karier (RIASEC)', nama: 'Nama', tgl: 'Waktu masuk', judul: 'Kode minat',
    isi: ['Kode', 'R', 'I', 'A', 'S', 'E', 'C', 'Cita-cita', 'Rencana setelah SMP'] },
  { tab: 'JanjiOrangTua', jenis: 'Janji temu orang tua', nama: 'Nama siswa', tgl: 'Waktu masuk', judul: 'Keperluan',
    isi: ['Nama orang tua/wali', 'Catatan guru BK'], status: 'Status' },
  { tab: RUJUKAN_TAB, jenis: 'Rujukan wali kelas', nama: 'Nama siswa', tgl: 'Waktu masuk', judul: 'Alasan rujukan',
    isi: ['Nama wali kelas', 'Tingkat urgensi', 'Yang diamati', 'Upaya wali kelas', 'Tanggapan untuk wali kelas (tampil di portal)', 'Catatan internal guru BK'],
    status: 'Status', oleh: 'Ditangani oleh' },
  { tab: 'HasilPsikotes', jenis: 'Hasil psikotes', nama: 'Nama siswa', tgl: 'Tanggal tes', judul: 'Jenis tes',
    isi: ['Catatan untuk siswa', 'Tampil untuk siswa'], oleh: 'Diunggah oleh' }
];

function cocok_(nama, q) { var n = ' ' + norm_(nama) + ' '; return n.indexOf(' ' + q) >= 0; }

function profil_(cari) {
  var q = norm_(cari);
  if (q.length < 3) return { ok: false, error: 'Ketik minimal 3 huruf nama siswa.' };
  var items = [], siswa = {};
  PROFIL_SUMBER.forEach(function (s) {
    var t = tabel_(s.tab);
    t.rows.forEach(function (r) {
      var nama = String(sel_(t, r, s.nama) || '').trim();
      if (!nama || !cocok_(nama, q)) return;
      var kelas = String(sel_(t, r, 'Kelas') || '').trim();
      siswa[norm_(nama) + '|' + kelas.toUpperCase()] = { nama: nama, kelas: kelas };
      items.push({
        sumber: s.tab, jenis: s.jenisKol ? (s.jenisAwal || '') + String(sel_(t, r, s.jenisKol)) : s.jenis, id: teks_(sel_(t, r, 'ID')),
        tanggal: tglKey_(sel_(t, r, s.tgl)), nama: nama, kelas: kelas, judul: s.judul ? teks_(sel_(t, r, s.judul)) : '',
        status: s.status ? teks_(sel_(t, r, s.status)) : '', oleh: s.oleh ? teks_(sel_(t, r, s.oleh)) : '',
        isi: s.isi.map(function (k) { return { label: k, teks: teks_(sel_(t, r, k)) }; }).filter(function (x) { return x.teks; })
      });
    });
  });
  // Laporan perundungan tidak punya kolom nama; cari nama di kolom "Siapa yang terlibat".
  if (q.length >= 4) {
    var t = tabel_('LaporanPerundungan');
    t.rows.forEach(function (r) {
      if (!cocok_(sel_(t, r, 'Siapa yang terlibat'), q)) return;
      items.push({
        sumber: 'LaporanPerundungan', jenis: 'Disebut dalam laporan perundungan', id: teks_(sel_(t, r, 'Kode')),
        tanggal: tglKey_(sel_(t, r, 'Waktu masuk')), nama: '', kelas: '', judul: teks_(sel_(t, r, 'Jenis perundungan')),
        status: teks_(sel_(t, r, 'Status')), oleh: teks_(sel_(t, r, 'Ditangani oleh')),
        isi: ['Siapa yang terlibat', 'Apa yang terjadi', 'Tindak lanjut (internal)'].map(function (k) { return { label: k, teks: teks_(sel_(t, r, k)) }; })
          .filter(function (x) { return x.teks; })
      });
    });
  }
  items.sort(function (a, b) { return a.tanggal < b.tanggal ? 1 : a.tanggal > b.tanggal ? -1 : 0; });
  return { ok: true, siswa: Object.keys(siswa).map(function (k) { return siswa[k]; }), items: items.slice(0, 200) };
}

// Daftar siswa resmi (tab DataSiswa) + nama lain yang pernah tercatat. Nama kapital semua dirapikan.
var SISWA_TAB = 'DataSiswa';
function rapiNama_(n) {
  n = String(n || '').replace(/\s+/g, ' ').trim();
  if (n && n === n.toUpperCase()) n = n.toLowerCase().replace(/(^|[\s.-])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); });
  return n;
}
function namaSiswa_() {
  var map = {}, out = [];
  var t = tabel_(SISWA_TAB);
  t.rows.forEach(function (r) {
    var n = rapiNama_(r[0]), k = String(r[1] || '').trim().toUpperCase();
    if (!n) return;
    var key = norm_(n);
    if (!map[key]) { map[key] = { nama: n, kelas: k, resmi: true }; out.push(map[key]); }
  });
  PROFIL_SUMBER.forEach(function (s) {
    var tb = tabel_(s.tab), i = kol_(tb, s.nama), ik = kol_(tb, 'Kelas');
    if (i < 0) return;
    tb.rows.forEach(function (r) {
      var n = String(r[i] || '').trim(), key = norm_(n);
      if (n && !map[key]) { map[key] = { nama: n, kelas: ik >= 0 ? String(r[ik] || '').trim() : '', resmi: false }; out.push(map[key]); }
    });
  });
  out.sort(function (a, b) { return a.nama.localeCompare(b.nama); });
  return { ok: true, siswa: out.slice(0, 3000), nama: out.map(function (x) { return x.nama; }).slice(0, 3000) };
}

/* ---------------- Kotak masuk: curhat, laporan, konseling, janji ---------------- */
var INBOX = {
  curhat: { tab: 'Curhat', status: ['Baru', 'Dibaca', 'Dibalas', 'Selesai'], judul: 'Topik',
    balas: 'Balasan untuk siswa (tampil di web)', catatan: 'Catatan internal guru BK',
    tampil: ['Kode', 'Jenjang kelas (opsional)', 'Topik', 'Isi curhat', 'Ingin dihubungi guru BK?', 'Nama/kontak (jika ingin dihubungi)'] },
  laporan: { tab: 'LaporanPerundungan', status: ['Baru', 'Ditangani', 'Selesai'], judul: 'Jenis perundungan',
    balas: 'Balasan untuk pelapor (tampil di web)', catatan: 'Tindak lanjut (internal)', oleh: 'Ditangani oleh',
    tampil: ['Kode', 'Pelapor sebagai', 'Kelas pelapor (opsional)', 'Jenis perundungan', 'Apa yang terjadi', 'Tempat', 'Kapan terjadi', 'Siapa yang terlibat', 'Masih berlangsung?', 'Nama/kontak pelapor (opsional)'] },
  konseling: { tab: 'Konseling', status: ['Baru', 'Dijadwalkan', 'Selesai', 'Dibatalkan'], judul: 'Topik',
    balas: 'Pesan untuk siswa (tampil di web)', catatan: 'Catatan tindak lanjut', oleh: 'Ditangani oleh', jadwal: true, daring: true, tugas: true,
    namaKol: 'Nama', tampil: ['Kode', 'Nama', 'Kelas', 'Topik', 'Waktu yang diinginkan', 'Cerita singkat',
      'Seberapa mengganggu (1-5)', 'Harapan dari sesi', 'Sudah cerita ke', 'Persetujuan asas konseling'] },
  rujukan: { tab: RUJUKAN_TAB, status: ['Baru', 'Diterima', 'Dijadwalkan', 'Dalam pendampingan', 'Selesai'], judul: ['Nama siswa', 'Alasan rujukan'],
    balas: 'Tanggapan untuk wali kelas (tampil di portal)', catatan: 'Catatan internal guru BK', oleh: 'Ditangani oleh', jadwal: true, tugas: true,
    namaKol: 'Nama siswa', urgensi: 'Tingkat urgensi',
    tampil: ['Kode', 'Nama siswa', 'Kelas', 'Alasan rujukan', 'Tingkat urgensi', 'Yang diamati', 'Upaya wali kelas', 'Sudah dibicarakan dengan orang tua?', 'Nama wali kelas'] },
  janji: { tab: 'JanjiOrangTua', status: ['Baru', 'Dijadwalkan', 'Selesai'], judul: 'Keperluan',
    catatan: 'Catatan guru BK',
    tampil: ['Nama orang tua/wali', 'Nama siswa', 'Kelas', 'Nomor WhatsApp', 'Keperluan', 'Waktu yang diinginkan'] }
};
function judulInbox_(t, row, c) {
  return [].concat(c.judul).map(function (k) { return teks_(sel_(t, row, k)); }).filter(String).join(' · ');
}

function stamp_(v) { return isDate_(v) ? String(v.getTime()) : String(v); }

function hitungBaru_() {
  var out = {};
  Object.keys(INBOX).forEach(function (k) {
    var t = tabel_(INBOX[k].tab), i = kol_(t, 'Status');
    out[k] = t.rows.filter(function (r) { return r[0] !== '' && (i < 0 || !String(r[i]).trim() || String(r[i]).trim() === 'Baru'); }).length;
  });
  return out;
}

function inbox_(jenis, semua) {
  var c = INBOX[jenis];
  if (!c) return { ok: false, error: 'Kotak masuk tidak dikenal.' };
  var t = tabel_(c.tab), iS = kol_(t, 'Status'), list = [];
  for (var r = t.rows.length - 1; r >= 0 && list.length < 60; r--) {
    var row = t.rows[r];
    if (row[0] === '') continue;
    var st = iS >= 0 ? String(row[iS] || '').trim() || 'Baru' : 'Baru';
    if (!semua && st === 'Selesai') continue;
    var item = {
      ref: (r + 2) + '|' + stamp_(row[0]), waktu: teks_(row[0]), status: st, judul: judulInbox_(t, row, c),
      isi: c.tampil.map(function (k) { return { label: k, teks: teks_(sel_(t, row, k)) }; }).filter(function (x) { return x.teks; }),
      balasan: c.balas ? teks_(sel_(t, row, c.balas)) : null, catatan: teks_(sel_(t, row, c.catatan)),
      oleh: c.oleh ? teks_(sel_(t, row, c.oleh)) : '', kode: teks_(sel_(t, row, 'Kode'))
    };
    if (c.jadwal) item.jadwal = { tanggal: tglKey_(sel_(t, row, 'Jadwal sesi')), jam: teks_(sel_(t, row, 'Jam sesi')), tempat: teks_(sel_(t, row, 'Tempat sesi')),
      bentuk: teks_(sel_(t, row, 'Bentuk sesi')) || 'Tatap muka', tautan: c.daring ? teks_(sel_(t, row, 'Tautan sesi daring')) : '' };
    if (c.tugas) item.tugas = teks_(sel_(t, row, 'Ditugaskan ke'));
    if (c.namaKol) { item.nama = teks_(sel_(t, row, c.namaKol)); item.kelas = teks_(sel_(t, row, 'Kelas')); }
    if (c.urgensi) item.urgensi = teks_(sel_(t, row, c.urgensi));
    if (jenis === 'konseling') item.akunSiswa = !!teks_(sel_(t, row, 'Akun siswa'));
    list.push(item);
  }
  return { ok: true, items: list, pilihanStatus: c.status, adaBalasan: !!c.balas, adaJadwal: !!c.jadwal, adaDaring: !!c.daring,
    adaTugas: !!c.tugas, guru: c.tugas ? namaGuru_() : [], baru: hitungBaru_() };
}

function perbarui_(u, jenis, ref, d) {
  var c = INBOX[jenis];
  if (!c) return { ok: false, error: 'Kotak masuk tidak dikenal.' };
  if (c.status.indexOf(d.status) < 0) return { ok: false, error: 'Status tidak valid.' };
  if (d.jadwal && d.jadwal.bentuk === 'Daring' && d.jadwal.tautan && !/^https:\/\/\S+$/.test(String(d.jadwal.tautan).trim()))
    return { ok: false, error: 'Tautan sesi daring harus diawali https://' };
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var t = tabel_(c.tab), p = ref.split('|'), r = Number(p[0]) - 2;
    // Baris bisa bergeser kalau ada yang dihapus: pastikan cocok lewat waktu masuk.
    if (!t.rows[r] || stamp_(t.rows[r][0]) !== p[1]) {
      r = -1;
      for (var i = 0; i < t.rows.length; i++) if (stamp_(t.rows[i][0]) === p[1]) { r = i; break; }
      if (r < 0) return { ok: false, error: 'Data tidak ditemukan. Muat ulang kotak masuk.' };
    }
    var row = r + 2;
    function tulis(kolom, nilai, teks) {
      var i = kol_(t, kolom); if (i < 0) return;
      var sel = t.sh.getRange(row, i + 1);
      if (teks) sel.setNumberFormat('@');
      sel.setValue(nilai);
    }
    tulis('Status', d.status);
    if (c.balas && d.balasan != null) tulis(c.balas, clean_(d.balasan));
    if (d.catatan != null) tulis(c.catatan, clean_(d.catatan));
    var rowLama = t.rows[row - 2], statusLama = teks_(sel_(t, rowLama, 'Status')), jadwalLama = tglKey_(sel_(t, rowLama, 'Jadwal sesi')) + teks_(sel_(t, rowLama, 'Jam sesi')) + teks_(sel_(t, rowLama, 'Tempat sesi'));
    var jadwalBaru = jadwalLama;
    if (c.jadwal && d.jadwal) {
      var tg = String(d.jadwal.tanggal || '');
      tulis('Jadwal sesi', /^\d{4}-\d{2}-\d{2}$/.test(tg) ? tg : '', true);
      tulis('Jam sesi', clean_(String(d.jadwal.jam || '').slice(0, 60)), true);
      tulis('Tempat sesi', clean_(String(d.jadwal.tempat || '').slice(0, 120)), true);
      tulis('Bentuk sesi', d.jadwal.bentuk === 'Daring' ? 'Daring' : 'Tatap muka', true);
      if (c.daring) {
        var link = String(d.jadwal.tautan || '').trim();
        tulis('Tautan sesi daring', d.jadwal.bentuk === 'Daring' ? link.slice(0, 300) : '', true);
      }
      jadwalBaru = (/^\d{4}-\d{2}-\d{2}$/.test(tg) ? tg : '') + clean_(String(d.jadwal.jam || '').slice(0, 60)) + clean_(String(d.jadwal.tempat || '').slice(0, 120));
    }
    if (c.tugas && d.tugas != null) tulis('Ditugaskan ke', namaGuru_().indexOf(d.tugas) >= 0 ? d.tugas : '', true);
    if (c.oleh) tulis(c.oleh, u.nama);
    if (d.status !== statusLama || jadwalBaru !== jadwalLama) kabariPerubahan_(jenis, t, rowLama, d.status);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/* ---------------- Statistik ---------------- */
function awalTahunAjaran_() {
  var now = new Date(), y = now.getFullYear(), m = now.getMonth();
  return (m >= 6 ? y : y - 1) + '-07-01';
}

function statistik_(dari, sampai) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dari)) dari = awalTahunAjaran_();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sampai)) sampai = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  function dalam(k) { return k && k >= dari && k <= sampai; }
  var SUMBER = [
    ['Konseling', 'Konseling individu (permintaan web)', 'Waktu masuk'],
    ['Curhat', 'Curhat anonim', 'Waktu masuk'],
    ['LaporanPerundungan', 'Laporan perundungan', 'Waktu masuk'],
    ['JanjiOrangTua', 'Janji temu orang tua', 'Waktu masuk'],
    [RUJUKAN_TAB, 'Rujukan wali kelas', 'Waktu masuk'],
    ['LaporanKejadian', 'Laporan kejadian', 'Tanggal kejadian'],
    ['SuratPerjanjian', 'Surat perjanjian', 'Tanggal perjanjian'],
    [SURAT_TAB, '', 'Tanggal surat'],
    [CATATAN_TAB, 'Catatan perkembangan kasus', 'Tanggal'],
    [RIASEC_TAB, 'Tes minat karier', 'Waktu masuk'],
    ['Survei', 'Survei kepuasan', 'Waktu masuk']
  ];
  var layanan = {}, urutan = [], bulan = {};
  function tambah(label, key) {
    if (!(label in layanan)) { layanan[label] = 0; urutan.push(label); }
    layanan[label]++;
    var b = key.slice(0, 7); bulan[b] = (bulan[b] || 0) + 1;
  }
  SUMBER.forEach(function (s) {
    var t = tabel_(s[0]);
    if (s[1]) { layanan[s[1]] = 0; urutan.push(s[1]); }
    t.rows.forEach(function (r) {
      var k = tglKey_(sel_(t, r, s[2]));
      if (!dalam(k)) return;
      tambah(s[1] || String(sel_(t, r, 'Jenis surat') || 'Surat lain'), k);
    });
  });

  var kej = tabel_('LaporanKejadian'), kategori = {}, tingkat = {}, statusKej = {};
  KEJADIAN_KATEGORI.forEach(function (k) { kategori[k] = 0; });
  kej.rows.forEach(function (r) {
    if (!dalam(tglKey_(sel_(kej, r, 'Tanggal kejadian')))) return;
    var k = String(sel_(kej, r, 'Kategori') || 'Lainnya'); kategori[k] = (kategori[k] || 0) + 1;
    var m = String(sel_(kej, r, 'Kelas')).match(/[789]/); var tk = m ? 'Kelas ' + m[0] : 'Tidak diketahui';
    tingkat[tk] = (tingkat[tk] || 0) + 1;
    var st = String(sel_(kej, r, 'Status') || '-'); statusKej[st] = (statusKej[st] || 0) + 1;
  });

  var lap = tabel_('LaporanPerundungan'), jenisLap = {};
  lap.rows.forEach(function (r) {
    if (!dalam(tglKey_(sel_(lap, r, 'Waktu masuk')))) return;
    String(sel_(lap, r, 'Jenis perundungan') || 'Tidak disebut').split(/\s*,\s*/).forEach(function (j) { if (j) jenisLap[j] = (jenisLap[j] || 0) + 1; });
  });

  var sv = tabel_('Survei'), n = 0, t1 = 0, t2 = 0, ya = 0;
  sv.rows.forEach(function (r) {
    if (!dalam(tglKey_(sel_(sv, r, 'Waktu masuk')))) return;
    n++; t1 += Number(sel_(sv, r, 'Seberapa terbantu (1-5)')) || 0; t2 += Number(sel_(sv, r, 'Seberapa nyaman (1-5)')) || 0;
    if (String(sel_(sv, r, 'Mau datang lagi?')).trim() === 'Ya') ya++;
  });

  var tm = tabel_(RIASEC_TAB), dominan = {};
  RIASEC_URUT.forEach(function (k) { dominan[RIASEC_NAMA[k]] = 0; });
  tm.rows.forEach(function (r) {
    if (!dalam(tglKey_(sel_(tm, r, 'Waktu masuk')))) return;
    var k = String(sel_(tm, r, 'Kode minat') || '').charAt(0);
    if (RIASEC_NAMA[k]) dominan[RIASEC_NAMA[k]]++;
  });

  // Kegiatan jurnal harian dihitung terpisah agar tidak dobel dengan layanan di atas.
  var jr = tabel_(JURNAL_TAB), jurnal = {};
  JURNAL_JENIS.forEach(function (k) { jurnal[k] = 0; });
  jr.rows.forEach(function (r) {
    if (!r[0] || !dalam(tglKey_(sel_(jr, r, 'Tanggal')))) return;
    var k = String(sel_(jr, r, 'Jenis kegiatan') || 'Lainnya'); jurnal[k] = (jurnal[k] || 0) + 1;
  });

  function arr(o, urut) { return (urut || Object.keys(o)).map(function (k) { return { label: k, n: o[k] || 0 }; }); }
  var bulanArr = Object.keys(bulan).sort().map(function (k) { return { label: k, n: bulan[k] }; });
  return {
    ok: true, dari: dari, sampai: sampai,
    layanan: arr(layanan, urutan), perBulan: bulanArr,
    kategori: arr(kategori).sort(function (a, b) { return b.n - a.n; }),
    tingkat: arr(tingkat).sort(function (a, b) { return a.label < b.label ? -1 : 1; }),
    statusKejadian: arr(statusKej), jenisPerundungan: arr(jenisLap).sort(function (a, b) { return b.n - a.n; }),
    survei: { n: n, terbantu: n ? Math.round(t1 / n * 10) / 10 : 0, nyaman: n ? Math.round(t2 / n * 10) / 10 : 0, kembaliPersen: n ? Math.round(ya / n * 100) : 0 },
    minat: arr(dominan),
    jurnal: arr(jurnal),
    baru: hitungBaru_()
  };
}

/* ---------------- Folder Drive ---------------- */
// Semua folder web (backup, arsip scan) dibuat di folder yang sama dengan sheet ini,
// yaitu "BK SMP LABSCIRA > WEB BK (website)", supaya tidak tercecer.
function subfolder_(nama) {
  var parents = DriveApp.getFileById(SpreadsheetApp.getActiveSpreadsheet().getId()).getParents();
  var induk = parents.hasNext() ? parents.next() : DriveApp.getRootFolder();
  var it = induk.getFoldersByName(nama);
  return it.hasNext() ? it.next() : induk.createFolder(nama);
}

/* ---------------- Backup otomatis ---------------- */
// Salinan seluruh sheet ke folder "Backup Data Web BK" (di sebelah sheet ini), setiap Minggu malam.
// 8 salinan terbaru disimpan; yang lebih lama dipindah ke Sampah.
var BACKUP_FOLDER = 'Backup Data Web BK';
var BACKUP_SIMPAN = 8;

function backupMingguan() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var folder = subfolder_(BACKUP_FOLDER);
  var waktu = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HHmm');
  var nama = 'Backup ' + ss.getName() + ' ' + waktu;
  DriveApp.getFileById(ss.getId()).makeCopy(nama, folder);
  var files = [], fi = folder.getFiles();
  while (fi.hasNext()) { var f = fi.next(); if (f.getName().indexOf('Backup ') === 0) files.push(f); }
  files.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  files.slice(BACKUP_SIMPAN).forEach(function (f) { f.setTrashed(true); });
  var props = PropertiesService.getScriptProperties();
  props.setProperty('BACKUP_TERAKHIR', Utilities.formatDate(new Date(), TZ, 'd MMM yyyy HH:mm'));
  props.setProperty('BACKUP_JUMLAH', String(Math.min(files.length, BACKUP_SIMPAN)));
  return nama;
}

// Jalankan SEKALI dari editor: memasang pemicu mingguan lalu membuat backup pertama.
function pasangPemicuBackup() {
  ScriptApp.getProjectTriggers().forEach(function (tr) {
    if (tr.getHandlerFunction() === 'backupMingguan') ScriptApp.deleteTrigger(tr);
  });
  ScriptApp.newTrigger('backupMingguan').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(21).create();
  return backupMingguan();
}

function infoBackup_() {
  var p = PropertiesService.getScriptProperties();
  return { ok: true, terakhir: p.getProperty('BACKUP_TERAKHIR') || '', jumlah: Number(p.getProperty('BACKUP_JUMLAH') || 0) };
}

/* ---------------- Catatan perkembangan & pemantauan kasus ---------------- */
// Setiap laporan kejadian (KJ-) bisa diberi catatan perkembangan bertanggal dan jadwal pantau berikutnya.
var STATUS_KASUS = ['Dalam pendampingan', 'Dirujuk/alih tangan', 'Selesai'];

function hariIni_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function tambahHari_(ymd, n) {
  var p = ymd.split('-'), d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + n);
  return Utilities.formatDate(d, TZ, 'yyyy-MM-dd');
}

function pemantauan_(semua) {
  var kej = tabel_('LaporanKejadian'), cat = tabel_(CATATAN_TAB), riwayat = {};
  cat.rows.forEach(function (r) {
    var no = String(sel_(cat, r, 'Nomor kasus') || '').toUpperCase();
    if (!no) return;
    (riwayat[no] = riwayat[no] || []).push({
      id: teks_(sel_(cat, r, 'ID')), tanggal: tglKey_(sel_(cat, r, 'Tanggal')), catatan: teks_(sel_(cat, r, 'Catatan perkembangan')),
      rencana: teks_(sel_(cat, r, 'Rencana tindak lanjut')), status: teks_(sel_(cat, r, 'Status kasus')), oleh: teks_(sel_(cat, r, 'Diinput oleh')),
      sesi: teks_(sel_(cat, r, 'Sesi ke')), teknik: teks_(sel_(cat, r, 'Pendekatan/teknik')),
      paham: teks_(sel_(cat, r, 'Pemahaman baru siswa')), rasa: teks_(sel_(cat, r, 'Perasaan siswa')), tindakan: teks_(sel_(cat, r, 'Rencana tindakan siswa')),
      pikiran: teks_(sel_(cat, r, 'Pikiran otomatis')), alternatif: teks_(sel_(cat, r, 'Pikiran alternatif')),
      kemajuan: teks_(sel_(cat, r, 'Skala kemajuan (1-5)'))
    });
  });
  var today = hariIni_(), minggu = tambahHari_(today, 7), items = [], terlambat = 0, segera = 0, aktif = 0;
  kej.rows.forEach(function (r) {
    var no = String(r[0] || '').trim().toUpperCase();
    if (!no) return;
    var st = String(sel_(kej, r, 'Status') || 'Dalam pendampingan');
    var pantau = tglKey_(sel_(kej, r, 'Pantau berikutnya'));
    if (st !== 'Selesai') {
      aktif++;
      if (pantau && pantau < today) terlambat++;
      else if (pantau && pantau <= minggu) segera++;
    }
    if (!semua && st === 'Selesai') return;
    items.push({
      nomor: no, tanggal: tglKey_(sel_(kej, r, 'Tanggal kejadian')), nama: teks_(sel_(kej, r, 'Nama siswa')), kelas: teks_(sel_(kej, r, 'Kelas')),
      kategori: teks_(sel_(kej, r, 'Kategori')), status: st, pantau: st === 'Selesai' ? '' : pantau,
      deskripsi: teks_(sel_(kej, r, 'Deskripsi kejadian')), tindak: teks_(sel_(kej, r, 'Tindak lanjut guru BK')),
      oleh: teks_(sel_(kej, r, 'Diinput oleh')),
      riwayat: (riwayat[no] || []).sort(function (a, b) { return a.tanggal < b.tanggal ? -1 : 1; })
    });
  });
  // Yang paling mendesak di atas: terlambat, lalu tanggal pantau terdekat, lalu yang belum dijadwalkan.
  items.sort(function (a, b) {
    var pa = a.pantau || '9999', pb = b.pantau || '9999';
    if (a.status === 'Selesai' && b.status !== 'Selesai') return 1;
    if (b.status === 'Selesai' && a.status !== 'Selesai') return -1;
    return pa < pb ? -1 : pa > pb ? 1 : (a.tanggal < b.tanggal ? 1 : -1);
  });
  return { ok: true, items: items.slice(0, 150), hariIni: today, terlambat: terlambat, segera: segera, aktif: aktif, pilihanStatus: STATUS_KASUS, pilihanTeknik: TEKNIK_KONSELING };
}

// Pendekatan yang bisa dipilih saat menulis catatan sesi. "Pikiran otomatis/alternatif" dipakai untuk CBT dan REBT.
var TEKNIK_KONSELING = ['Konseling Kognitif-Perilaku (CBT)', 'Rational Emotive Behavior Therapy (REBT)', 'Konseling Singkat Berfokus Solusi (SFBC)',
  'Konseling Berpusat pada Pribadi', 'Konseling Behavioral', 'Konseling Realita', 'Mediasi', 'Lainnya'];

function tambahCatatan_(u, d) {
  var nomor = String(d.nomor || '').trim().toUpperCase();
  if (wajib_(d, ['nomor', 'tanggal', 'catatan'])) return { ok: false, error: 'Isi tanggal dan catatan perkembangan.' };
  if (STATUS_KASUS.indexOf(d.status) < 0) return { ok: false, error: 'Status tidak valid.' };
  var pantau = /^\d{4}-\d{2}-\d{2}$/.test(d.pantau || '') && d.status !== 'Selesai' ? d.pantau : '';
  var kej = tabel_('LaporanKejadian'), r = -1;
  for (var i = 0; i < kej.rows.length; i++) if (String(kej.rows[i][0]).trim().toUpperCase() === nomor) { r = i; break; }
  if (r < 0) return { ok: false, error: 'Laporan ' + nomor + ' tidak ditemukan.' };
  var row = kej.rows[r];
  // Nomor sesi: dari isian guru, atau otomatis (jumlah catatan sebelumnya + 1).
  var sesi = Math.round(Number(d.sesi));
  if (!(sesi >= 1 && sesi <= 99)) {
    var cat = tabel_(CATATAN_TAB), n = 0;
    cat.rows.forEach(function (x) { if (String(sel_(cat, x, 'Nomor kasus')).trim().toUpperCase() === nomor) n++; });
    sesi = n + 1;
  }
  var maju = Math.round(Number(d.kemajuan));
  var id = tulisBaris_(CATATAN_TAB, {
    'Nomor kasus': nomor, 'Tanggal': clean_(d.tanggal), 'Nama siswa': String(sel_(kej, row, 'Nama siswa')), 'Kelas': String(sel_(kej, row, 'Kelas')),
    'Catatan perkembangan': clean_(d.catatan), 'Rencana tindak lanjut': clean_(d.rencana), 'Pantau berikutnya': pantau,
    'Status kasus': d.status, 'Diinput oleh': u.nama,
    'Sesi ke': sesi, 'Pendekatan/teknik': TEKNIK_KONSELING.indexOf(d.teknik) >= 0 ? d.teknik : '',
    'Pemahaman baru siswa': clean_(d.paham), 'Perasaan siswa': clean_(d.rasa), 'Rencana tindakan siswa': clean_(d.tindakan),
    'Pikiran otomatis': clean_(d.pikiran), 'Pikiran alternatif': clean_(d.alternatif),
    'Skala kemajuan (1-5)': maju >= 1 && maju <= 5 ? maju : ''
  }, 'CP');
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var t = tabel_('LaporanKejadian'), rr = -1;
    for (var j = 0; j < t.rows.length; j++) if (String(t.rows[j][0]).trim().toUpperCase() === nomor) { rr = j; break; }
    if (rr >= 0) {
      var iS = kol_(t, 'Status'), iP = kol_(t, 'Pantau berikutnya');
      if (iS >= 0) t.sh.getRange(rr + 2, iS + 1).setValue(d.status);
      if (iP >= 0) t.sh.getRange(rr + 2, iP + 1).setNumberFormat('@').setValue(pantau);
    }
  } finally {
    lock.releaseLock();
  }
  return { ok: true, id: id };
}

// Email pengingat setiap Senin pagi ke pemilik sheet: kasus yang jadwal pantaunya lewat atau minggu ini.
// Isi email hanya nomor kasus, kelas, kategori, dan inisial siswa.
function inisial_(n) {
  return String(n || '').trim().split(/\s+/).filter(String).map(function (w) { return w.charAt(0).toUpperCase() + '.'; }).join(' ');
}
function pengingatPemantauan() {
  var p = pemantauan_(false), batas = tambahHari_(p.hariIni, 7);
  var due = p.items.filter(function (x) { return x.pantau && x.pantau <= batas; });
  if (!due.length) return 'tidak ada';
  var baris = due.map(function (x) {
    return (x.pantau < p.hariIni ? '[TERLAMBAT] ' : '') + x.pantau + '  ' + x.nomor + '  ' + inisial_(x.nama) + ' (' + x.kelas + ')  ' + x.kategori;
  });
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), '[Web BK] ' + due.length + ' kasus perlu dipantau minggu ini',
    'Kasus yang jadwal pemantauannya sudah lewat atau jatuh dalam 7 hari ke depan:\n\n' + baris.join('\n') +
    '\n\nBuka dashboard guru BK > Pemantauan untuk menulis catatan perkembangan:\nhttps://farel26.github.io/web-bk-labschool-ciracas/guru.html');
  return due.length + ' kasus';
}
// Jalankan SEKALI dari editor: memasang pengingat setiap Senin pukul 06.00.
function pasangPemicuPengingat() {
  ScriptApp.getProjectTriggers().forEach(function (tr) {
    if (tr.getHandlerFunction() === 'pengingatPemantauan') ScriptApp.deleteTrigger(tr);
  });
  ScriptApp.newTrigger('pengingatPemantauan').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(6).create();
  return 'terpasang';
}

/* ---------------- Laporan bulanan ---------------- */
function laporanBulanan_(bulan) {
  if (!/^\d{4}-\d{2}$/.test(bulan)) bulan = Utilities.formatDate(new Date(), TZ, 'yyyy-MM');
  var p = bulan.split('-'), akhir = new Date(Number(p[0]), Number(p[1]), 0).getDate();
  var dari = bulan + '-01', sampai = bulan + '-' + ('0' + akhir).slice(-2);
  var st = statistik_(dari, sampai);
  var kej = tabel_('LaporanKejadian'), kasus = [];
  kej.rows.forEach(function (r) {
    var tg = tglKey_(sel_(kej, r, 'Tanggal kejadian'));
    if (!r[0] || tg < dari || tg > sampai) return;
    kasus.push({ nomor: teks_(r[0]), tanggal: tg, nama: teks_(sel_(kej, r, 'Nama siswa')), kelas: teks_(sel_(kej, r, 'Kelas')),
                 kategori: teks_(sel_(kej, r, 'Kategori')), status: teks_(sel_(kej, r, 'Status')) });
  });
  kasus.sort(function (a, b) { return a.tanggal < b.tanggal ? -1 : 1; });
  var pm = pemantauan_(false);
  return { ok: true, bulan: bulan, dari: dari, sampai: sampai, statistik: st, kasus: kasus,
           kasusAktif: pm.aktif, terlambat: pm.terlambat };
}

/* ---------------- Tes minat karier (RIASEC) ---------------- */
// Skor dihitung ulang di server dari 42 jawaban (1 = Ya), jadi tidak bisa dimanipulasi dari browser.
function riasecSkor_(jawaban) {
  var skor = { R: 0, I: 0, A: 0, S: 0, E: 0, C: 0 };
  for (var i = 0; i < 42; i++) if (jawaban.charAt(i) === '1') skor[RIASEC_KUNCI.charAt(i)]++;
  var urut = RIASEC_URUT.slice().sort(function (a, b) { return skor[b] - skor[a] || RIASEC_URUT.indexOf(a) - RIASEC_URUT.indexOf(b); });
  return { skor: skor, kode: urut.slice(0, 3).join(''), seri: skor[urut[2]] === skor[urut[3]] };
}

function riasecSimpan_(d) {
  if (d.website) return { ok: true };                                  // jebakan bot
  var kode = String(d.kode || '').toUpperCase();
  if (!/^RM-[A-Z0-9]{6}$/.test(kode)) return { ok: false, error: 'Kode tidak valid. Muat ulang halaman lalu coba lagi.' };
  if (d.setuju !== true) return { ok: false, error: 'Persetujuan belum diberikan.' };
  if (wajib_(d, ['nama', 'kelas', 'jk', 'usia'])) return { ok: false, error: 'Identitas belum lengkap.' };
  if (['Laki-laki', 'Perempuan'].indexOf(d.jk) < 0) return { ok: false, error: 'Jenis kelamin tidak valid.' };
  var usia = Number(d.usia);
  if (!(usia >= 9 && usia <= 20)) return { ok: false, error: 'Usia tidak valid.' };
  var jw = String(d.jawaban || '');
  if (!/^[01]{42}$/.test(jw)) return { ok: false, error: 'Jawaban belum lengkap.' };
  var h = riasecSkor_(jw);
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var t = tabel_(RIASEC_TAB);
    if (kol_(t, 'Kode') >= 0 && t.rows.some(function (r) { return String(sel_(t, r, 'Kode')).toUpperCase() === kode; })) return { ok: true, kode: kode, skor: h.skor, kodeMinat: h.kode, seri: h.seri, ulang: true };
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(RIASEC_TAB);
    var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (x) { return String(x).trim(); });
    var nilai = {
      'Waktu masuk': new Date(), 'Kode': kode, 'Nama': clean_(rapiNama_(d.nama)), 'Kelas': clean_(String(d.kelas).toUpperCase()),
      'Nomor absen': clean_(d.absen), 'Jenis kelamin': d.jk, 'Usia': usia, 'Cita-cita': clean_(d.cita), 'Rencana setelah SMP': clean_(d.rencana),
      'Persetujuan': 'YA', 'Kode minat': h.kode, 'Skor seri': h.seri ? 'YA' : '', 'Jawaban (1=Ya)': "'" + jw
    };
    RIASEC_URUT.forEach(function (k) { nilai[k] = h.skor[k]; });
    sh.appendRow(headers.map(function (x) { return nilai.hasOwnProperty(x) ? nilai[x] : ''; }));
  } finally {
    lock.releaseLock();
  }
  return { ok: true, kode: kode, skor: h.skor, kodeMinat: h.kode, seri: h.seri };
}

// Untuk membuka kembali hasil dengan kode RM-XXXXXX (tanpa login).
function riasecHasil_(kode) {
  if (!/^RM-[A-Z0-9]{6}$/.test(kode)) return { found: false };
  var t = tabel_(RIASEC_TAB);
  for (var r = t.rows.length - 1; r >= 0; r--) {
    var row = t.rows[r];
    if (String(sel_(t, row, 'Kode')).toUpperCase() !== kode) continue;
    var skor = {};
    RIASEC_URUT.forEach(function (k) { skor[k] = Number(sel_(t, row, k)) || 0; });
    var h = riasecSkor_(String(sel_(t, row, 'Jawaban (1=Ya)')).replace(/^'/, ''));
    return { found: true, kode: kode, nama: teks_(sel_(t, row, 'Nama')), kelas: teks_(sel_(t, row, 'Kelas')),
             tanggal: tglKey_(sel_(t, row, 'Waktu masuk')), skor: skor, kodeMinat: String(sel_(t, row, 'Kode minat')), seri: h.seri };
  }
  return { found: false };
}

function riasecDaftar_(kelas) {
  var t = tabel_(RIASEC_TAB), out = [], kelasAda = {};
  for (var r = t.rows.length - 1; r >= 0; r--) {
    var row = t.rows[r];
    if (!row[0]) continue;
    var k = String(sel_(t, row, 'Kelas') || '').toUpperCase();
    kelasAda[k] = true;
    if (kelas && k !== kelas.toUpperCase()) continue;
    var skor = {};
    RIASEC_URUT.forEach(function (x) { skor[x] = Number(sel_(t, row, x)) || 0; });
    if (out.length < 400) out.push({ kode: teks_(sel_(t, row, 'Kode')), tanggal: tglKey_(sel_(t, row, 'Waktu masuk')), nama: teks_(sel_(t, row, 'Nama')),
      kelas: k, jk: teks_(sel_(t, row, 'Jenis kelamin')), usia: teks_(sel_(t, row, 'Usia')), cita: teks_(sel_(t, row, 'Cita-cita')),
      rencana: teks_(sel_(t, row, 'Rencana setelah SMP')), kodeMinat: teks_(sel_(t, row, 'Kode minat')), seri: teks_(sel_(t, row, 'Skor seri')) === 'YA', skor: skor });
  }
  return { ok: true, items: out, kelas: Object.keys(kelasAda).filter(String).sort() };
}

/* ---------------- Arsip scan dokumen ---------------- */
// File hasil scan/foto disimpan di folder "Arsip Scan Web BK" (di sebelah sheet ini).
// Guru BK membukanya lewat dashboard (lihatScan) atau langsung dari folder Drive BK.
var SCAN_TAB = 'ArsipScan';
var SCAN_FOLDER = 'Arsip Scan Web BK';
var SCAN_MAKS = 10 * 1024 * 1024;
var SCAN_JENIS = ['Surat perjanjian', 'Laporan kejadian', 'Surat panggilan orang tua', 'Surat rujukan', 'Berita acara home visit', 'Lainnya'];
var SCAN_MIME = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

function folderScan_() { return subfolder_(SCAN_FOLDER); }

function scanPerNomor_() {
  var t = tabel_(SCAN_TAB), i = kol_(t, 'Nomor terkait'), out = {};
  if (i < 0) return out;
  t.rows.forEach(function (r) { var k = String(r[i] || '').trim().toUpperCase(); if (k) out[k] = (out[k] || 0) + 1; });
  return out;
}

// Nomor unik (KJ-/SP-/PG-/RJ-/HV-...) -> jenis, nama, kelas, tanggal dari tab asalnya.
var NOMOR_SUMBER = [
  { tab: 'LaporanKejadian', jenis: 'Laporan kejadian', tgl: 'Tanggal kejadian' },
  { tab: 'SuratPerjanjian', jenis: 'Surat perjanjian', tgl: 'Tanggal perjanjian' },
  { tab: SURAT_TAB, jenisKol: 'Jenis surat', tgl: 'Tanggal surat' }
];
var JENIS_SURAT_SCAN = { 'Surat rujukan (alih tangan kasus)': 'Surat rujukan' };

function cariNomor_(nomor) {
  nomor = String(nomor || '').trim().toUpperCase();
  if (!/^[A-Z]{2}-\d{8}-\d{3}$/.test(nomor)) return { ok: false, error: 'Format nomor seperti SP-20261029-001.' };
  for (var i = 0; i < NOMOR_SUMBER.length; i++) {
    var s = NOMOR_SUMBER[i], t = tabel_(s.tab);
    for (var r = 0; r < t.rows.length; r++) {
      if (String(t.rows[r][0]).trim().toUpperCase() !== nomor) continue;
      var row = t.rows[r], jenis = s.jenisKol ? String(sel_(t, row, s.jenisKol)) : s.jenis;
      return { ok: true, nomor: nomor, jenis: JENIS_SURAT_SCAN[jenis] || jenis, nama: teks_(sel_(t, row, 'Nama siswa')),
               kelas: teks_(sel_(t, row, 'Kelas')), tanggal: tglKey_(sel_(t, row, s.tgl)), scan: scanPerNomor_()[nomor] || 0 };
    }
  }
  return { ok: false, error: 'Nomor ' + nomor + ' tidak ditemukan. Periksa lagi nomor di surat atau laporan.' };
}

// Semua nomor dokumen (terbaru dulu) untuk pilihan dropdown di menu Arsip scan.
function daftarNomor_() {
  var scan = scanPerNomor_(), out = [];
  NOMOR_SUMBER.forEach(function (s) {
    var t = tabel_(s.tab);
    t.rows.forEach(function (row) {
      var nomor = String(row[0] || '').trim().toUpperCase();
      if (!nomor) return;
      var jenis = s.jenisKol ? String(sel_(t, row, s.jenisKol)) : s.jenis;
      var w = sel_(t, row, 'Waktu input');
      out.push({ nomor: nomor, jenis: JENIS_SURAT_SCAN[jenis] || jenis, nama: teks_(sel_(t, row, 'Nama siswa')),
                 kelas: teks_(sel_(t, row, 'Kelas')), tanggal: tglKey_(sel_(t, row, s.tgl)),
                 urut: isDate_(w) ? w.getTime() : 0, scan: scan[nomor] || 0 });
    });
  });
  out.sort(function (a, b) { return b.urut - a.urut || (a.nomor < b.nomor ? 1 : -1); });
  return { ok: true, items: out.slice(0, 500) };
}

function unggahScan_(u, d) {
  var rec = cariNomor_(d.nomor);
  if (!rec.ok) return rec;
  d.jenis = SCAN_JENIS.indexOf(rec.jenis) >= 0 ? rec.jenis : 'Lainnya';
  d.nama = rec.nama; d.kelas = rec.kelas; d.tanggal = rec.tanggal; d.nomor = rec.nomor;
  var f = d.file || {}, ext = SCAN_MIME[f.type];
  if (!ext) return { ok: false, error: 'Format file harus PDF, JPG, PNG, atau WEBP.' };
  var bytes;
  try { bytes = Utilities.base64Decode(String(f.data || '')); } catch (err) { return { ok: false, error: 'File rusak. Coba pilih ulang.' }; }
  if (!bytes.length) return { ok: false, error: 'File kosong.' };
  if (bytes.length > SCAN_MAKS) return { ok: false, error: 'Ukuran file maksimal 10 MB.' };
  var nomor = d.nomor;
  var file = folderScan_().createFile(Utilities.newBlob(bytes, f.type, 'upload.' + ext));
  var id = tulisBaris_(SCAN_TAB, {
    'Jenis dokumen': d.jenis, 'Nomor terkait': nomor, 'Tanggal dokumen': clean_(d.tanggal),
    'Nama siswa': clean_(d.nama), 'Kelas': clean_(d.kelas), 'Keterangan': clean_(d.keterangan),
    'Nama file asli': clean_(String(f.name || '').slice(0, 150)), 'Ukuran (KB)': Math.round(bytes.length / 1024),
    'Link file (khusus pengelola)': file.getUrl(), 'File ID (jangan diubah)': file.getId(), 'Diunggah oleh': u.nama
  }, 'SC');
  var aman = function (s) { return String(s || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60); };
  file.setName([nomor, aman(d.nama), aman(d.kelas), aman(d.jenis), id].join(' - ') + '.' + ext);
  file.setDescription('Diunggah lewat dashboard guru BK oleh ' + u.nama + (nomor ? ' · terkait ' + nomor : ''));
  return { ok: true, id: id };
}

function barisScan_(t, r) {
  return {
    id: teks_(sel_(t, r, 'ID')), jenis: teks_(sel_(t, r, 'Jenis dokumen')), nomor: teks_(sel_(t, r, 'Nomor terkait')),
    tanggal: tglKey_(sel_(t, r, 'Tanggal dokumen')), nama: teks_(sel_(t, r, 'Nama siswa')), kelas: teks_(sel_(t, r, 'Kelas')),
    keterangan: teks_(sel_(t, r, 'Keterangan')), ukuran: Number(sel_(t, r, 'Ukuran (KB)')) || 0,
    ext: String(teks_(sel_(t, r, 'Nama file asli'))).split('.').pop().toLowerCase(),
    oleh: teks_(sel_(t, r, 'Diunggah oleh')), waktu: teks_(sel_(t, r, 'Waktu input'))
  };
}

// Tanpa kata kunci: 30 terbaru. Dengan kata kunci: cocokkan nama siswa atau nomor terkait.
function daftarScan_(cari) {
  var t = tabel_(SCAN_TAB), q = norm_(cari), nomor = String(cari || '').trim().toUpperCase(), out = [];
  for (var r = t.rows.length - 1; r >= 0 && out.length < 60; r--) {
    var row = t.rows[r];
    if (!row[0]) continue;
    if (q && !cocok_(sel_(t, row, 'Nama siswa'), q) && String(sel_(t, row, 'Nomor terkait')).toUpperCase() !== nomor && String(row[0]).toUpperCase() !== nomor) continue;
    out.push(barisScan_(t, row));
    if (!q && out.length >= 30) break;
  }
  return { ok: true, items: out, jenis: SCAN_JENIS };
}

function cariScan_(id) {
  var t = tabel_(SCAN_TAB);
  for (var r = 0; r < t.rows.length; r++) if (String(t.rows[r][0]).toUpperCase() === id.toUpperCase()) return { t: t, r: r };
  return null;
}

function lihatScan_(id) {
  var s = cariScan_(id);
  if (!s) return { ok: false, error: 'Dokumen tidak ditemukan.' };
  var fid = String(sel_(s.t, s.t.rows[s.r], 'File ID (jangan diubah)'));
  try {
    var f = DriveApp.getFileById(fid);
    if (f.isTrashed()) return { ok: false, error: 'File sudah dihapus dari Drive.' };
    var b = f.getBlob();
    return { ok: true, nama: f.getName(), mime: b.getContentType(), data: Utilities.base64Encode(b.getBytes()) };
  } catch (err) {
    return { ok: false, error: 'File tidak dapat dibuka. Mungkin sudah dipindah atau dihapus dari Drive.' };
  }
}

// File dipindah ke Sampah Drive (masih bisa dipulihkan 30 hari), barisnya dihapus.
function hapusScan_(u, id) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var s = cariScan_(id);
    if (!s) return { ok: false, error: 'Dokumen tidak ditemukan.' };
    var fid = String(sel_(s.t, s.t.rows[s.r], 'File ID (jangan diubah)'));
    try { DriveApp.getFileById(fid).setTrashed(true); } catch (err) {}
    s.t.sh.deleteRow(s.r + 2);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/* ================= Jurnal harian guru BK ================= */
var JURNAL_JENIS = ['Layanan klasikal', 'Bimbingan kelompok', 'Konseling individual', 'Konseling kelompok', 'Konsultasi orang tua',
  'Konsultasi guru/wali kelas', 'Mediasi', 'Home visit', 'Asesmen/tes', 'Koordinasi/rapat', 'Administrasi BK', 'Lainnya'];

function simpanJurnal_(u, d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.tanggal || ''))) return { ok: false, error: 'Isi tanggal kegiatan.' };
  if (wajib_(d, ['uraian'])) return { ok: false, error: 'Isi uraian kegiatan.' };
  var id = tulisBaris_(JURNAL_TAB, {
    'Tanggal': d.tanggal, 'Jam': clean_(String(d.jam || '').slice(0, 40)),
    'Jenis kegiatan': JURNAL_JENIS.indexOf(d.jenis) >= 0 ? d.jenis : 'Lainnya',
    'Sasaran': clean_(String(d.sasaran || '').slice(0, 200)), 'Uraian kegiatan': clean_(d.uraian),
    'Hasil': clean_(d.hasil), 'Tindak lanjut': clean_(d.tindak), 'Diinput oleh': u.nama
  }, 'JH');
  return { ok: true, id: id };
}

function daftarJurnal_(dari, sampai) {
  var t = tabel_(JURNAL_TAB), out = [];
  t.rows.forEach(function (r) {
    if (!r[0]) return;
    var tg = tglKey_(sel_(t, r, 'Tanggal'));
    if ((dari && tg < dari) || (sampai && tg > sampai)) return;
    out.push({ id: teks_(r[0]), tanggal: tg, jam: teks_(sel_(t, r, 'Jam')), jenis: teks_(sel_(t, r, 'Jenis kegiatan')),
      sasaran: teks_(sel_(t, r, 'Sasaran')), uraian: teks_(sel_(t, r, 'Uraian kegiatan')), hasil: teks_(sel_(t, r, 'Hasil')),
      tindak: teks_(sel_(t, r, 'Tindak lanjut')), oleh: teks_(sel_(t, r, 'Diinput oleh')) });
  });
  out.sort(function (a, b) { return a.tanggal < b.tanggal ? -1 : a.tanggal > b.tanggal ? 1 : (a.jam < b.jam ? -1 : a.jam > b.jam ? 1 : (a.id < b.id ? -1 : 1)); });
  return { ok: true, items: out.slice(-500), jenis: JURNAL_JENIS };
}

function hapusJurnal_(id) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var t = tabel_(JURNAL_TAB);
    for (var r = 0; r < t.rows.length; r++) {
      if (String(t.rows[r][0]).toUpperCase() === id.toUpperCase()) { t.sh.deleteRow(r + 2); return { ok: true }; }
    }
    return { ok: false, error: 'Catatan jurnal tidak ditemukan.' };
  } finally {
    lock.releaseLock();
  }
}

/* ================= Akun wali kelas & siswa (bantuan bersama) ================= */
var SESI_PORTAL_DETIK = 6 * 60 * 60;

function cariBaris_(tab, kolom, nilai) {
  var t = tabel_(tab), i = kol_(t, kolom), v = String(nilai || '').trim().toLowerCase();
  if (i < 0 || !v) return null;
  for (var r = 0; r < t.rows.length; r++) {
    if (String(t.rows[r][i]).trim().toLowerCase() === v) return { t: t, r: r, baris: r + 2, row: t.rows[r] };
  }
  return null;
}
function tulisSel_(t, baris, kolom, nilai) {
  var i = kol_(t, kolom); if (i < 0) return;
  t.sh.getRange(baris, i + 1).setNumberFormat('@').setValue(nilai);
}
function tulisBarisKolom_(tab, nilai) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(tab);
  var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
  sh.appendRow(headers.map(function (h) { return nilai.hasOwnProperty(h) ? nilai[h] : ''; }));
}
function emailValid_(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 120; }
function acak_(abc, n) {
  var s = '', b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Math.random(), Utilities.Charset.UTF_8);
  for (var i = 0; i < n; i++) s += abc.charAt(((b[i] + 256) % 256) % abc.length);
  return s;
}
function saltBaru_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 16); }
function tokenBaru_() { return Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''); }
function sesiPortal_(awalan, token) {
  if (!token || !/^[a-f0-9]{64}$/.test(String(token))) return null;
  var s = CacheService.getScriptCache().get(awalan + token);
  return s ? JSON.parse(s) : null;
}
// Batas percobaan: 5x gagal -> tunggu 15 menit.
function terkunci_(kunci) { return Number(CacheService.getScriptCache().get(kunci) || 0) >= MAKS_GAGAL; }
function catatGagal_(kunci) {
  var c = CacheService.getScriptCache();
  c.put(kunci, String(Number(c.get(kunci) || 0) + 1), KUNCI_DETIK);
  Utilities.sleep(600);
}

// Kelas ditulis bermacam-macam ("7A", "VII A", "7 - A"): samakan dulu sebelum dibandingkan.
function normKelas_(k) {
  var s = String(k || '').toUpperCase().replace(/\bIX\b/, '9').replace(/\bVIII\b/, '8').replace(/\bVII\b/, '7');
  return s.replace(/[^A-Z0-9]/g, '');
}

// Daftar siswa resmi dari tab DataSiswa (kolom A nama, kolom B kelas; kolom berjudul NIS/NISN dipakai bila ada).
function dataSiswa_() {
  var t = tabel_(SISWA_TAB), iNis = -1, iIzin = -1;
  t.h.forEach(function (h, i) { if (iNis < 0 && /^NIS\b/i.test(h)) iNis = i; if (iIzin < 0 && /izin orang ?tua/i.test(h)) iIzin = i; });
  return t.rows.filter(function (r) { return String(r[0] || '').trim(); }).map(function (r) {
    return { nama: rapiNama_(r[0]), kelas: String(r[1] || '').trim().toUpperCase(), nis: iNis >= 0 ? String(r[iNis] || '').trim() : '',
      izin: iIzin < 0 ? null : /^(ya|y|sudah|setuju|1|true)$/i.test(String(r[iIzin]).trim()) };
  });
}
// Opsional: bila tab DataSiswa punya kolom "Izin orang tua", akun portal siswa hanya bisa dipakai bila isinya YA
// (UU 27/2022 Pasal 25). Tanpa kolom itu, semua siswa di DataSiswa bisa mengaktifkan akun.
function izinTercatat_(daftar) { return daftar.some(function (s) { return s.izin !== null; }); }

/* ================= Portal wali kelas ================= */
// Akun dibuat guru BK di dashboard (menu Akun). Wali kelas hanya melihat rujukan miliknya sendiri,
// status, jadwal, dan tanggapan guru BK. Catatan internal guru BK tidak pernah dikirim ke portal ini.
var RUJUKAN_ALASAN = ['Kehadiran/sering terlambat', 'Prestasi belajar menurun', 'Perilaku di kelas', 'Masalah pertemanan/konflik',
  'Dugaan perundungan', 'Perubahan emosi/sikap', 'Masalah keluarga', 'Karier/studi lanjut', 'Lainnya'];
var RUJUKAN_URGENSI = ['Biasa', 'Perlu segera (minggu ini)', 'Darurat (keselamatan siswa)'];

function waliApi_(q) {
  if (q.action === 'login') return loginWali_(String(q.email || ''), String(q.password || ''));
  var u = sesiPortal_('twk_', q.token);
  if (u) {   // akun yang dinonaktifkan guru BK langsung tidak bisa dipakai
    var a = cariBaris_(AKUN_WALI_TAB, 'Email', u.email);
    if (!a || String(sel_(a.t, a.row, 'Aktif')).trim().toUpperCase() !== 'YA') { CacheService.getScriptCache().remove('twk_' + q.token); u = null; }
    else u.kelas = teks_(sel_(a.t, a.row, 'Kelas perwalian'));
  }
  if (!u) return { ok: false, auth: false, error: 'Sesi berakhir. Silakan masuk lagi.' };
  switch (q.action) {
    case 'logout': CacheService.getScriptCache().remove('twk_' + q.token); return { ok: true };
    case 'cekSesi': return infoWali_(u);
    case 'kirimRujukan': return kirimRujukan_(u, q.data || {});
    case 'daftarRujukan': return daftarRujukan_(u);
    case 'gantiPassword': return gantiPasswordWali_(u, String(q.lama || ''), String(q.baru || ''));
    case 'kelasSaya': return kelasWali_(u);
    case 'siswaKelas': return siswaKelasWali_(q.kelas);
  }
  return { ok: false, error: 'Aksi tidak dikenal.' };
}

function urutKelas_(x, y) { return (parseInt(x, 10) - parseInt(y, 10)) || (x < y ? -1 : x > y ? 1 : 0); }

function infoWali_(u) {
  var k = normKelas_(u.kelas), ds = dataSiswa_(), kelas = {};
  ds.forEach(function (s) { if (s.kelas) kelas[normKelas_(s.kelas)] = 1; });
  var siswa = k ? ds.filter(function (s) { return normKelas_(s.kelas) === k; }).map(function (s) { return s.nama; }) : [];
  return { ok: true, nama: u.nama, email: u.email, kelas: u.kelas, siswa: siswa, daftarKelas: Object.keys(kelas).sort(urutKelas_),
    alasan: RUJUKAN_ALASAN, urgensi: RUJUKAN_URGENSI };
}

// Untuk form rujukan: hanya nama siswa satu kelas (tanpa NIS, NISN, atau data lain).
function siswaKelasWali_(kelas) {
  var k = normKelas_(kelas);
  if (!k) return { ok: false, error: 'Pilih kelas dulu.' };
  var nama = dataSiswa_().filter(function (s) { return normKelas_(s.kelas) === k; }).map(function (s) { return s.nama; });
  nama.sort(function (a, b) { return a.localeCompare(b, 'id'); });
  return { ok: true, kelas: k, siswa: nama };
}

function loginWali_(email, pw) {
  email = email.trim().toLowerCase();
  var kunci = 'failw_' + email;
  if (terkunci_(kunci)) return { ok: false, error: 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.' };
  var a = email ? cariBaris_(AKUN_WALI_TAB, 'Email', email) : null;
  var aktif = a && String(sel_(a.t, a.row, 'Aktif')).trim().toUpperCase() === 'YA';
  if (!a || !aktif || !pw || hash_(String(sel_(a.t, a.row, 'Salt')), pw) !== String(sel_(a.t, a.row, 'Hash password'))) {
    catatGagal_(kunci);
    return { ok: false, error: 'Email atau password salah.' };
  }
  CacheService.getScriptCache().remove(kunci);
  var u = { email: email, nama: teks_(sel_(a.t, a.row, 'Nama')), kelas: teks_(sel_(a.t, a.row, 'Kelas perwalian')) };
  var token = tokenBaru_();
  CacheService.getScriptCache().put('twk_' + token, JSON.stringify(u), SESI_PORTAL_DETIK);
  tulisSel_(a.t, a.baris, 'Terakhir masuk', Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'));
  var info = infoWali_(u);
  info.token = token;
  return info;
}

function gantiPasswordWali_(u, lama, baru) {
  var a = cariBaris_(AKUN_WALI_TAB, 'Email', u.email);
  if (!a || hash_(String(sel_(a.t, a.row, 'Salt')), lama) !== String(sel_(a.t, a.row, 'Hash password'))) return { ok: false, error: 'Password lama salah.' };
  if (baru.length < 8) return { ok: false, error: 'Password baru minimal 8 karakter.' };
  var salt = saltBaru_();
  tulisSel_(a.t, a.baris, 'Salt', salt);
  tulisSel_(a.t, a.baris, 'Hash password', hash_(salt, baru));
  return { ok: true };
}

function kirimRujukan_(u, d) {
  if (wajib_(d, ['nama', 'kelas', 'alasan', 'urgensi', 'diamati'])) return { ok: false, error: 'Lengkapi kolom yang wajib diisi.' };
  if (RUJUKAN_ALASAN.indexOf(d.alasan) < 0 || RUJUKAN_URGENSI.indexOf(d.urgensi) < 0) return { ok: false, error: 'Pilihan tidak valid.' };
  var kode = 'RW-' + acak_('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 6);
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    tulisBarisKolom_(RUJUKAN_TAB, {
      'Waktu masuk': new Date(), 'Kode': kode, 'Nama wali kelas': u.nama, 'Akun wali kelas': u.email,
      'Nama siswa': clean_(rapiNama_(d.nama)), 'Kelas': clean_(String(d.kelas).toUpperCase().slice(0, 20)),
      'Alasan rujukan': d.alasan, 'Tingkat urgensi': d.urgensi, 'Yang diamati': clean_(d.diamati),
      'Upaya wali kelas': clean_(d.upaya), 'Sudah dibicarakan dengan orang tua?': d.ortu === 'Sudah' ? 'Sudah' : 'Belum', 'Status': 'Baru'
    });
  } finally {
    lock.releaseLock();
  }
  try {
    var darurat = d.urgensi !== 'Biasa';
    // Email hanya berisi kelas, alasan, dan urgensi. Nama siswa dan rinciannya dibaca di dashboard.
    MailApp.sendEmail(Session.getEffectiveUser().getEmail(),
      (darurat ? '[PENTING] ' : '[Web BK] ') + 'Rujukan wali kelas ' + kode + ' (' + d.urgensi + ')',
      'Ada rujukan baru dari wali kelas ' + u.nama + '.\n\nKelas    : ' + String(d.kelas).toUpperCase() + '\nAlasan   : ' + d.alasan +
      '\nUrgensi  : ' + d.urgensi + '\n\nBuka dashboard guru BK > Kotak masuk > Rujukan wali kelas:\nhttps://farel26.github.io/web-bk-labschool-ciracas/guru.html');
  } catch (err) { /* email opsional */ }
  return { ok: true, kode: kode };
}

function daftarRujukan_(u) {
  var t = tabel_(RUJUKAN_TAB), out = [];
  for (var r = t.rows.length - 1; r >= 0 && out.length < 100; r--) {
    var row = t.rows[r];
    if (!row[0] || String(sel_(t, row, 'Akun wali kelas')).trim().toLowerCase() !== u.email) continue;
    out.push({
      kode: teks_(sel_(t, row, 'Kode')), dikirim: tglKey_(row[0]), nama: teks_(sel_(t, row, 'Nama siswa')), kelas: teks_(sel_(t, row, 'Kelas')),
      alasan: teks_(sel_(t, row, 'Alasan rujukan')), urgensi: teks_(sel_(t, row, 'Tingkat urgensi')),
      status: teks_(sel_(t, row, 'Status')) || 'Baru',
      jadwal: { tanggal: tglKey_(sel_(t, row, 'Jadwal sesi')), jam: teks_(sel_(t, row, 'Jam sesi')), tempat: teks_(sel_(t, row, 'Tempat sesi')),
        bentuk: teks_(sel_(t, row, 'Bentuk sesi')) || 'Tatap muka' },
      tanggapan: teks_(sel_(t, row, 'Tanggapan untuk wali kelas (tampil di portal)')), oleh: teks_(sel_(t, row, 'Ditangani oleh'))
    });
  }
  return { ok: true, items: out };
}

/* ---------- Pengelolaan akun wali kelas (oleh guru BK) ---------- */
function passwordSementara_() { return acak_('abcdefghjkmnpqrstuvwxyz23456789', 4) + '-' + acak_('abcdefghjkmnpqrstuvwxyz23456789', 4) + '-' + acak_('23456789', 2); }

function daftarAkunWali_() {
  var t = tabel_(AKUN_WALI_TAB);
  return { ok: true, items: t.rows.filter(function (r) { return String(r[0] || '').trim(); }).map(function (r) {
    return { email: teks_(r[0]).toLowerCase(), nama: teks_(sel_(t, r, 'Nama')), kelas: teks_(sel_(t, r, 'Kelas perwalian')),
      aktif: teks_(sel_(t, r, 'Aktif')).toUpperCase() === 'YA', terakhir: teks_(sel_(t, r, 'Terakhir masuk')) };
  }).sort(function (a, b) { return normKelas_(a.kelas) < normKelas_(b.kelas) ? -1 : 1; }) };
}

function simpanAkunWali_(u, d) {
  var email = String(d.email || '').trim().toLowerCase();
  if (!emailValid_(email)) return { ok: false, error: 'Email tidak valid.' };
  if (wajib_(d, ['nama', 'kelas'])) return { ok: false, error: 'Isi nama dan kelas perwalian.' };
  var nama = clean_(String(d.nama).slice(0, 100)), kelas = clean_(String(d.kelas).toUpperCase().slice(0, 20));
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var a = cariBaris_(AKUN_WALI_TAB, 'Email', email);
    if (a) {   // akun sudah ada: perbarui nama & kelas saja, password tetap
      tulisSel_(a.t, a.baris, 'Nama', nama);
      tulisSel_(a.t, a.baris, 'Kelas perwalian', kelas);
      return { ok: true, baru: false };
    }
    var pw = passwordSementara_(), salt = saltBaru_();
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(AKUN_WALI_TAB);
    var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
    var nilai = { 'Email': email, 'Nama': nama, 'Kelas perwalian': kelas, 'Salt': salt, 'Hash password': hash_(salt, pw), 'Aktif': 'YA',
      'Dibuat oleh': u.nama, 'Waktu dibuat': Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm') };
    var baris = sh.getLastRow() + 1;
    sh.getRange(baris, 1, 1, headers.length).setNumberFormat('@').setValues([headers.map(function (h) { return nilai.hasOwnProperty(h) ? nilai[h] : ''; })]);
    return { ok: true, baru: true, password: pw };
  } finally {
    lock.releaseLock();
  }
}

function resetAkunWali_(email) {
  var a = cariBaris_(AKUN_WALI_TAB, 'Email', email);
  if (!a) return { ok: false, error: 'Akun tidak ditemukan.' };
  var pw = passwordSementara_(), salt = saltBaru_();
  tulisSel_(a.t, a.baris, 'Salt', salt);
  tulisSel_(a.t, a.baris, 'Hash password', hash_(salt, pw));
  tulisSel_(a.t, a.baris, 'Aktif', 'YA');
  CacheService.getScriptCache().remove('failw_' + email.trim().toLowerCase());
  return { ok: true, password: pw };
}

function aktifAkunWali_(email, aktif) {
  var a = cariBaris_(AKUN_WALI_TAB, 'Email', email);
  if (!a) return { ok: false, error: 'Akun tidak ditemukan.' };
  tulisSel_(a.t, a.baris, 'Aktif', aktif ? 'YA' : 'TIDAK');
  return { ok: true };
}

/* ================= Portal siswa ================= */
// Siswa mengaktifkan akun sendiri: nama lengkap + kelas harus cocok dengan tab DataSiswa
// (ditambah NIS bila tab itu punya kolom NIS). Satu nama hanya bisa diaktifkan satu kali.
// Masuk dengan email + PIN 6 angka. PIN disimpan sebagai hash, sama seperti password guru.
var TARGET_BIDANG = ['Belajar', 'Pribadi', 'Sosial', 'Karier'];
var TARGET_MAKS = 40;

function siswaApi_(q) {
  if (q.action === 'infoAktivasi') {
    var ds = dataSiswa_(), kelas = {};
    ds.forEach(function (s) { if (s.kelas) kelas[s.kelas] = 1; });
    // Hanya daftar kelas (mis. 7A) yang dikirim, tidak ada nama atau nomor siswa.
    var urut = Object.keys(kelas).sort(function (x, y) { return (parseInt(x, 10) - parseInt(y, 10)) || (x < y ? -1 : x > y ? 1 : 0); });
    return { ok: true, perluNis: ds.some(function (s) { return !!s.nis; }), dibuka: ds.length > 0, kelas: urut };
  }
  if (q.action === 'aktivasi') return aktivasiSiswa_(q.data || {});
  if (q.action === 'login') return loginSiswa_(String(q.email || ''), String(q.pin || ''));
  var u = sesiPortal_('tsk_', q.token);
  if (u && !akunSiswaAktif_('ID', u.id)) { CacheService.getScriptCache().remove('tsk_' + q.token); u = null; }   // akun dinonaktifkan guru BK
  if (!u) return { ok: false, auth: false, error: 'Sesi berakhir. Silakan masuk lagi.' };
  switch (q.action) {
    case 'logout': CacheService.getScriptCache().remove('tsk_' + q.token); return { ok: true };
    case 'cekSesi': return { ok: true, nama: u.nama, kelas: u.kelas };
    case 'ringkasan': return ringkasanSiswa_(u);
    case 'ajukanKonseling': return ajukanKonselingSiswa_(u, q.data || {});
    case 'simpanTarget': return simpanTarget_(u, q.data || {});
    case 'tandaiTarget': return ubahTarget_(u, String(q.id || ''), q.selesai === true ? 'selesai' : 'buka');
    case 'hapusTarget': return ubahTarget_(u, String(q.id || ''), 'hapus');
    case 'gantiPin': return gantiPin_(u, String(q.lama || ''), String(q.baru || ''));
    case 'checkin': return checkinSiswa_(u, q.data || {});
    case 'tandaiFormulir': return tandaiFormulir_(u, String(q.id || ''), q.selesai === true);
    case 'lihatHasil': return lihatHasil_(String(q.id || ''), u);
    case 'kumpulPembinaan': return kumpulPembinaan_(u, q.data || {});
    // Chat portal ditutup sejak 14 Des 2026 (diganti tombol WhatsApp guru BK). Riwayat tetap di tab PesanChat.
    case 'chatAmbil': case 'chatKirim': return { ok: false, error: 'Chat di portal sudah ditutup. Hubungi guru BK lewat WhatsApp.' };
    case 'angketStatus': return statusAngket_(u);
    case 'simpanPersetujuan': return simpanPersetujuan_(u, q.data || {});
    case 'simpanLatar': return simpanLatar_(u, q.data || {});
    case 'simpanAkpd': return simpanAkpd_(u, q.data || {});
    case 'simpanDcm': return simpanDcm_(u, q.data || {});
    case 'simpanSosio': return simpanSosio_(u, q.data || {});
    case 'dataSayaAngket': return dataSayaAngket_(u);
  }
  return { ok: false, error: 'Aksi tidak dikenal.' };
}

function aktivasiSiswa_(d) {
  if (d.website) return { ok: false, error: 'Permintaan tidak valid.' };     // jebakan bot
  var nama = String(d.nama || '').replace(/\s+/g, ' ').trim(), kelas = normKelas_(d.kelas);
  var email = String(d.email || '').trim().toLowerCase(), pin = String(d.pin || '');
  if (norm_(nama).length < 3 || !kelas) return { ok: false, error: 'Isi nama lengkap dan kelas.' };
  if (!emailValid_(email)) return { ok: false, error: 'Email tidak valid.' };
  if (!/^\d{6}$/.test(pin)) return { ok: false, error: 'PIN harus 6 angka.' };
  if (/^(\d)\1{5}$/.test(pin) || pin === '123456' || pin === '654321') return { ok: false, error: 'PIN terlalu mudah ditebak. Pilih 6 angka lain.' };
  if (d.setuju !== true) return { ok: false, error: 'Centang persetujuan terlebih dahulu.' };
  var kunci = 'faila_' + norm_(nama);
  if (terkunci_(kunci)) return { ok: false, error: 'Terlalu banyak percobaan. Coba lagi dalam 15 menit, atau minta bantuan guru BK.' };

  var daftar = dataSiswa_();
  if (!daftar.length) return { ok: false, error: 'Aktivasi belum dibuka. Tanyakan ke guru BK.' };
  var cocok = daftar.filter(function (s) { return norm_(s.nama) === norm_(nama) && normKelas_(s.kelas) === kelas; });
  if (cocok.length !== 1) {
    catatGagal_(kunci);
    return { ok: false, error: 'Nama dan kelas belum cocok dengan data sekolah. Tulis nama lengkap persis seperti di kartu pelajar, lalu periksa kelasnya.' };
  }
  var s = cocok[0];
  if (s.nis && String(d.nis || '').replace(/\D/g, '') !== s.nis.replace(/\D/g, '')) {
    catatGagal_(kunci);
    return { ok: false, error: 'NIS belum cocok dengan data sekolah. Lihat NIS di kartu pelajar atau rapor.' };
  }
  if (s.izin === false) return { ok: false, error: 'Izin orang tuamu untuk portal siswa belum tercatat. Minta surat persetujuan orang tua ke guru BK, lalu coba lagi setelah dikembalikan.' };
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var t = tabel_(AKUN_SISWA_TAB), sudah = false, emailDipakai = false;
    t.rows.forEach(function (r) {
      if (!r[0] || String(sel_(t, r, 'Aktif')).toUpperCase() === 'TIDAK') return;
      if (norm_(sel_(t, r, 'Nama')) === norm_(s.nama) && normKelas_(sel_(t, r, 'Kelas')) === normKelas_(s.kelas)) sudah = true;
      if (String(sel_(t, r, 'Email')).trim().toLowerCase() === email) emailDipakai = true;
    });
    if (sudah) return { ok: false, error: 'Akun untuk nama ini sudah aktif. Silakan masuk. Kalau kamu belum pernah mengaktifkannya, segera beri tahu guru BK.' };
    if (emailDipakai) return { ok: false, error: 'Email ini sudah dipakai akun lain. Gunakan email lain.' };
    var salt = saltBaru_();
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(AKUN_SISWA_TAB);
    var id = nextId_(sh, 'SW');
    var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
    var nilai = { 'ID': id, 'Nama': s.nama, 'Kelas': s.kelas, 'Email': email, 'Salt': salt, 'Hash PIN': hash_(salt, pin), 'Aktif': 'YA',
      'Waktu aktivasi': Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm') };
    var baris = sh.getLastRow() + 1;
    sh.getRange(baris, 1, 1, headers.length).setNumberFormat('@').setValues([headers.map(function (h) { return nilai.hasOwnProperty(h) ? nilai[h] : ''; })]);
  } finally {
    lock.releaseLock();
  }
  CacheService.getScriptCache().remove(kunci);
  return { ok: true, nama: s.nama, kelas: s.kelas };
}

function loginSiswa_(email, pin) {
  email = email.trim().toLowerCase();
  var kunci = 'fails_' + email;
  if (terkunci_(kunci)) return { ok: false, error: 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.' };
  var a = email ? akunSiswaAktif_('Email', email) : null;
  if (!a || !pin || hash_(String(sel_(a.t, a.row, 'Salt')), pin) !== String(sel_(a.t, a.row, 'Hash PIN'))) {
    catatGagal_(kunci);
    return { ok: false, error: 'Email atau PIN salah.' };
  }
  CacheService.getScriptCache().remove(kunci);
  var u = { id: teks_(sel_(a.t, a.row, 'ID')), nama: teks_(sel_(a.t, a.row, 'Nama')), kelas: teks_(sel_(a.t, a.row, 'Kelas')) };
  var semua = dataSiswa_(), sama = semua.filter(function (s) { return norm_(s.nama) === norm_(u.nama); });
  // Persetujuan orang tua dicabut (kolom Izin orang tua bukan YA) atau siswa sudah tidak terdaftar: akun tidak bisa dipakai.
  if (izinTercatat_(semua) && !sama.some(function (s) { return s.izin === true; }))
    return { ok: false, error: 'Akunmu sedang tidak aktif karena izin orang tua belum atau tidak lagi tercatat. Hubungi guru BK.' };
  // Naik kelas: ikuti kelas terbaru di DataSiswa bila namanya hanya satu.
  if (sama.length === 1 && sama[0].kelas && normKelas_(sama[0].kelas) !== normKelas_(u.kelas)) {
    u.kelas = sama[0].kelas;
    tulisSel_(a.t, a.baris, 'Kelas', u.kelas);
  }
  var token = tokenBaru_();
  CacheService.getScriptCache().put('tsk_' + token, JSON.stringify(u), SESI_PORTAL_DETIK);
  tulisSel_(a.t, a.baris, 'Terakhir masuk', Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'));
  return { ok: true, token: token, nama: u.nama, kelas: u.kelas };
}

function gantiPin_(u, lama, baru) {
  var a = cariBaris_(AKUN_SISWA_TAB, 'ID', u.id);
  if (!a || hash_(String(sel_(a.t, a.row, 'Salt')), lama) !== String(sel_(a.t, a.row, 'Hash PIN'))) return { ok: false, error: 'PIN lama salah.' };
  if (!/^\d{6}$/.test(baru)) return { ok: false, error: 'PIN baru harus 6 angka.' };
  if (/^(\d)\1{5}$/.test(baru) || baru === '123456' || baru === '654321') return { ok: false, error: 'PIN terlalu mudah ditebak. Pilih 6 angka lain.' };
  var salt = saltBaru_();
  tulisSel_(a.t, a.baris, 'Salt', salt);
  tulisSel_(a.t, a.baris, 'Hash PIN', hash_(salt, baru));
  return { ok: true };
}

function ringkasanSiswa_(u) {
  var k = tabel_('Konseling'), pengajuan = [];
  for (var r = k.rows.length - 1; r >= 0 && pengajuan.length < 30; r--) {
    var row = k.rows[r];
    if (!row[0] || String(sel_(k, row, 'Akun siswa')).trim() !== u.id) continue;
    pengajuan.push({ kode: teks_(sel_(k, row, 'Kode')), dikirim: tglKey_(row[0]), topik: teks_(sel_(k, row, 'Topik')),
      waktu: teks_(sel_(k, row, 'Waktu yang diinginkan')), status: teks_(sel_(k, row, 'Status')) || 'Baru',
      jadwal: { tanggal: tglKey_(sel_(k, row, 'Jadwal sesi')), jam: teks_(sel_(k, row, 'Jam sesi')), tempat: teks_(sel_(k, row, 'Tempat sesi')),
        bentuk: teks_(sel_(k, row, 'Bentuk sesi')) || 'Tatap muka', tautan: teks_(sel_(k, row, 'Tautan sesi daring')) },
      pesan: teks_(sel_(k, row, 'Pesan untuk siswa (tampil di web)')) });
  }
  var t = tabel_(TARGET_TAB), target = [];
  t.rows.forEach(function (row) {
    if (!row[0] || String(sel_(t, row, 'Akun siswa')).trim() !== u.id) return;
    target.push({ id: teks_(row[0]), target: teks_(sel_(t, row, 'Target')), bidang: teks_(sel_(t, row, 'Bidang')),
      tenggat: tglKey_(sel_(t, row, 'Tenggat')), selesai: teks_(sel_(t, row, 'Selesai')).toUpperCase() === 'YA' });
  });
  // Hasil tes minat dicocokkan lewat nama yang ditulis siswa saat mengerjakan tes.
  // Bila ada siswa lain dengan nama persis sama, kelasnya juga harus sama.
  var tm = tabel_(RIASEC_TAB), tes = [];
  var kembar = dataSiswa_().filter(function (s) { return norm_(s.nama) === norm_(u.nama); }).length > 1;
  tm.rows.forEach(function (row) {
    if (!row[0] || norm_(sel_(tm, row, 'Nama')) !== norm_(u.nama)) return;
    if (kembar && normKelas_(sel_(tm, row, 'Kelas')) !== normKelas_(u.kelas)) return;
    tes.push({ kode: teks_(sel_(tm, row, 'Kode')), tanggal: tglKey_(sel_(tm, row, 'Waktu masuk')), kodeMinat: teks_(sel_(tm, row, 'Kode minat')) });
  });
  tes.reverse();
  return { ok: true, nama: u.nama, kelas: u.kelas, pengajuan: pengajuan, target: target, tes: tes.slice(0, 5), bidang: TARGET_BIDANG,
    checkin: checkinSiswaRiwayat_(u), hariIni: hariIni_(), formulir: formulirUntuk_(u), hasil: hasilUntuk_(u, kembar), pembinaan: pembinaanUntuk_(u.nama, u.kelas),
    perasaan: PERASAAN };
}

function ajukanKonselingSiswa_(u, d) {
  var topik = ['Pribadi', 'Sosial / pertemanan', 'Belajar', 'Karier / pilih sekolah', 'Lainnya'];
  var waktu = ['Istirahat pertama', 'Istirahat kedua', '1 jam setelah pulang sekolah'];
  if (topik.indexOf(d.topik) < 0 || waktu.indexOf(d.waktu) < 0) return { ok: false, error: 'Pilih topik dan waktu.' };
  if (d.setuju !== true) return { ok: false, error: 'Baca dan centang kesepakatan konseling terlebih dahulu.' };
  var ganggu = Math.round(Number(d.ganggu));
  var kode = newCode_();
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    tulisBarisKolom_('Konseling', { 'Waktu masuk': new Date(), 'Kode': kode, 'Akun siswa': u.id, 'Nama': u.nama, 'Kelas': u.kelas,
      'Topik': d.topik, 'Waktu yang diinginkan': d.waktu, 'Cerita singkat': clean_(d.cerita), 'Status': 'Baru',
      'Harapan dari sesi': clean_(String(d.harapan || '').slice(0, 500)), 'Sudah cerita ke': clean_(String(d.sudahCerita || '').slice(0, 200)),
      'Seberapa mengganggu (1-5)': ganggu >= 1 && ganggu <= 5 ? ganggu : '', 'Persetujuan asas konseling': 'YA ' + Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm') });
  } finally {
    lock.releaseLock();
  }
  notify_('Konseling', {});
  return { ok: true, kode: kode };
}

function simpanTarget_(u, d) {
  var teks = String(d.target || '').trim();
  if (!teks) return { ok: false, error: 'Tulis targetmu dulu.' };
  if (d.tenggat && !/^\d{4}-\d{2}-\d{2}$/.test(String(d.tenggat))) return { ok: false, error: 'Tanggal tidak valid.' };
  var t = tabel_(TARGET_TAB), aktif = 0;
  t.rows.forEach(function (r) { if (r[0] && String(sel_(t, r, 'Akun siswa')) === u.id && String(sel_(t, r, 'Selesai')).toUpperCase() !== 'YA') aktif++; });
  if (aktif >= TARGET_MAKS) return { ok: false, error: 'Targetmu sudah ' + TARGET_MAKS + '. Selesaikan atau hapus beberapa dulu.' };
  var id = tulisBaris_(TARGET_TAB, { 'Akun siswa': u.id, 'Nama': u.nama, 'Kelas': u.kelas, 'Target': clean_(teks.slice(0, 200)),
    'Bidang': TARGET_BIDANG.indexOf(d.bidang) >= 0 ? d.bidang : 'Belajar', 'Tenggat': String(d.tenggat || ''), 'Selesai': '' }, 'TG');
  return { ok: true, id: id };
}

function ubahTarget_(u, id, aksi) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var t = tabel_(TARGET_TAB);
    for (var r = 0; r < t.rows.length; r++) {
      var row = t.rows[r];
      if (String(row[0]).toUpperCase() !== id.toUpperCase()) continue;
      if (String(sel_(t, row, 'Akun siswa')) !== u.id) return { ok: false, error: 'Target tidak ditemukan.' };
      if (aksi === 'hapus') { t.sh.deleteRow(r + 2); return { ok: true }; }
      tulisSel_(t, r + 2, 'Selesai', aksi === 'selesai' ? 'YA' : '');
      tulisSel_(t, r + 2, 'Waktu selesai', aksi === 'selesai' ? Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm') : '');
      return { ok: true };
    }
    return { ok: false, error: 'Target tidak ditemukan.' };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- Pengelolaan akun siswa (oleh guru BK) ---------- */
function daftarAkunSiswa_(cari) {
  var t = tabel_(AKUN_SISWA_TAB), q = norm_(cari), out = [], total = 0;
  t.rows.forEach(function (r) {
    if (!r[0]) return;
    total++;
    if (q && !cocok_(sel_(t, r, 'Nama'), q) && normKelas_(sel_(t, r, 'Kelas')) !== normKelas_(cari)) return;
    out.push({ id: teks_(r[0]), nama: teks_(sel_(t, r, 'Nama')), kelas: teks_(sel_(t, r, 'Kelas')), email: teks_(sel_(t, r, 'Email')),
      aktif: teks_(sel_(t, r, 'Aktif')).toUpperCase() === 'YA', aktivasi: teks_(sel_(t, r, 'Waktu aktivasi')), terakhir: teks_(sel_(t, r, 'Terakhir masuk')) });
  });
  out.sort(function (a, b) { return a.kelas === b.kelas ? a.nama.localeCompare(b.nama) : (normKelas_(a.kelas) < normKelas_(b.kelas) ? -1 : 1); });
  return { ok: true, items: out.slice(0, 200), total: total };
}

function resetPinSiswa_(id) {
  var a = cariBaris_(AKUN_SISWA_TAB, 'ID', id);
  if (!a) return { ok: false, error: 'Akun tidak ditemukan.' };
  var pin;
  do { pin = acak_('0123456789', 6); } while (/^(\d)\1{5}$/.test(pin));
  var salt = saltBaru_();
  tulisSel_(a.t, a.baris, 'Salt', salt);
  tulisSel_(a.t, a.baris, 'Hash PIN', hash_(salt, pin));
  CacheService.getScriptCache().remove('fails_' + String(sel_(a.t, a.row, 'Email')).trim().toLowerCase());
  return { ok: true, pin: pin, aktif: String(sel_(a.t, a.row, 'Aktif')).trim().toUpperCase() === 'YA' };
}

function aktifAkunSiswa_(id, aktif) {
  var a = cariBaris_(AKUN_SISWA_TAB, 'ID', id);
  if (!a) return { ok: false, error: 'Akun tidak ditemukan.' };
  if (aktif && bentrokSiswa_(a)) return { ok: false, error: 'Siswa ini (atau emailnya) sudah punya akun lain yang aktif. Nonaktifkan akun itu dulu.' };
  tulisSel_(a.t, a.baris, 'Aktif', aktif ? 'YA' : 'TIDAK');
  return { ok: true };
}

// Akun aktif dengan nilai kolom tertentu (akun lama yang dinonaktifkan dilewati).
function akunSiswaAktif_(kolom, nilai) {
  var t = tabel_(AKUN_SISWA_TAB), i = kol_(t, kolom), v = String(nilai || '').trim().toLowerCase();
  if (i < 0 || !v) return null;
  for (var r = 0; r < t.rows.length; r++) {
    var row = t.rows[r];
    if (String(row[i]).trim().toLowerCase() === v && String(sel_(t, row, 'Aktif')).trim().toUpperCase() === 'YA') return { t: t, r: r, baris: r + 2, row: row };
  }
  return null;
}
// Apakah ada akun AKTIF lain dengan nama+kelas atau email yang sama.
function bentrokSiswa_(a) {
  var nama = norm_(sel_(a.t, a.row, 'Nama')), kelas = normKelas_(sel_(a.t, a.row, 'Kelas')), email = String(sel_(a.t, a.row, 'Email')).trim().toLowerCase();
  return a.t.rows.some(function (r, i) {
    if (i === a.r || String(sel_(a.t, r, 'Aktif')).trim().toUpperCase() !== 'YA') return false;
    return (norm_(sel_(a.t, r, 'Nama')) === nama && normKelas_(sel_(a.t, r, 'Kelas')) === kelas) || String(sel_(a.t, r, 'Email')).trim().toLowerCase() === email;
  });
}

/* ================= Check-in emosi harian ================= */
// Siswa memilih suasana hati 1-5 sekali sehari (boleh diubah di hari yang sama).
// Guru BK melihat siswa yang perlu diperhatikan: skor 1-2 hari ini, minta ngobrol, atau 3 check-in terakhir rendah.
var PERASAAN = ['Senang', 'Tenang', 'Bersemangat', 'Lelah', 'Bosan', 'Cemas', 'Sedih', 'Marah', 'Bingung', 'Kesepian'];
var SKOR_LABEL = { 1: 'Sangat berat', 2: 'Kurang baik', 3: 'Biasa saja', 4: 'Baik', 5: 'Sangat baik' };

function checkinSiswa_(u, d) {
  var skor = Math.round(Number(d.skor));
  if (!(skor >= 1 && skor <= 5)) return { ok: false, error: 'Pilih suasana hatimu dulu.' };
  var rasa = [].concat(d.perasaan || []).filter(function (p) { return PERASAAN.indexOf(p) >= 0; }).slice(0, 4).join(', ');
  var ngobrol = d.ngobrol === true ? 'YA' : '';
  var today = hariIni_(), baru = true, sebelumnya = '';
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var t = tabel_(CHECKIN_TAB);
    for (var r = t.rows.length - 1; r >= 0; r--) {
      var row = t.rows[r];
      if (String(sel_(t, row, 'Akun siswa')) !== u.id || tglKey_(sel_(t, row, 'Tanggal')) !== today) continue;
      sebelumnya = String(sel_(t, row, 'Ingin ngobrol'));
      tulisSel_(t, r + 2, 'Skor (1-5)', skor);
      tulisSel_(t, r + 2, 'Perasaan', rasa);
      tulisSel_(t, r + 2, 'Catatan siswa', clean_(String(d.catatan || '').slice(0, 300)));
      tulisSel_(t, r + 2, 'Ingin ngobrol', ngobrol);
      if (skor <= 2 || ngobrol) { tulisSel_(t, r + 2, 'Ditindaklanjuti oleh', ''); tulisSel_(t, r + 2, 'Waktu tindak lanjut', ''); }
      baru = false;
      break;
    }
  } finally {
    lock.releaseLock();
  }
  if (baru) tulisBaris_(CHECKIN_TAB, { 'Tanggal': today, 'Akun siswa': u.id, 'Nama': u.nama, 'Kelas': u.kelas, 'Skor (1-5)': skor,
    'Perasaan': rasa, 'Catatan siswa': clean_(String(d.catatan || '').slice(0, 300)), 'Ingin ngobrol': ngobrol }, 'CE');
  // Email ke guru BK hanya untuk yang paling perlu, berisi inisial dan kelas saja.
  if ((skor === 1 || ngobrol) && !(sebelumnya === 'YA' && ngobrol)) {
    try {
      MailApp.sendEmail(Session.getEffectiveUser().getEmail(), '[Web BK] Check-in emosi perlu perhatian (' + u.kelas + ')',
        'Siswa ' + inisial_(u.nama) + ' (' + u.kelas + ') ' + (skor === 1 ? 'memilih suasana hati "Sangat berat"' : 'memilih skor ' + skor) +
        (ngobrol ? ' dan ingin ngobrol dengan guru BK' : '') + ' hari ini.\n\nBuka dashboard guru BK > Check-in emosi:\nhttps://farel26.github.io/web-bk-labschool-ciracas/guru.html');
    } catch (err) { /* email opsional */ }
  }
  return { ok: true, riwayat: checkinSiswaRiwayat_(u) };
}

function checkinSiswaRiwayat_(u) {
  var t = tabel_(CHECKIN_TAB), batas = tambahHari_(hariIni_(), -13), out = [];
  t.rows.forEach(function (row) {
    if (String(sel_(t, row, 'Akun siswa')) !== u.id) return;
    var tg = tglKey_(sel_(t, row, 'Tanggal'));
    if (tg < batas) return;
    out.push({ tanggal: tg, skor: Number(sel_(t, row, 'Skor (1-5)')) || 0, perasaan: teks_(sel_(t, row, 'Perasaan')),
      catatan: teks_(sel_(t, row, 'Catatan siswa')), ngobrol: teks_(sel_(t, row, 'Ingin ngobrol')) === 'YA' });
  });
  return out.sort(function (a, b) { return a.tanggal < b.tanggal ? -1 : 1; });
}

function checkinRingkas_() {
  var t = tabel_(CHECKIN_TAB), today = hariIni_(), batas = tambahHari_(today, -13), per = {}, kelas = {}, hariIniN = 0;
  t.rows.forEach(function (row, i) {
    if (!row[0]) return;
    var tg = tglKey_(sel_(t, row, 'Tanggal'));
    if (tg < batas) return;
    var akun = String(sel_(t, row, 'Akun siswa')), skor = Number(sel_(t, row, 'Skor (1-5)')) || 0, k = teks_(sel_(t, row, 'Kelas'));
    var s = per[akun] = per[akun] || { akun: akun, nama: teks_(sel_(t, row, 'Nama')), kelas: k, isi: [] };
    s.isi.push({ tanggal: tg, skor: skor, perasaan: teks_(sel_(t, row, 'Perasaan')), catatan: teks_(sel_(t, row, 'Catatan siswa')),
      ngobrol: teks_(sel_(t, row, 'Ingin ngobrol')) === 'YA', tindak: teks_(sel_(t, row, 'Ditindaklanjuti oleh')) });
    if (tg === today) hariIniN++;
    if (tg >= tambahHari_(today, -6)) { var kk = kelas[k] = kelas[k] || { kelas: k, n: 0, total: 0, rendah: 0 }; kk.n++; kk.total += skor; if (skor <= 2) kk.rendah++; }
  });
  var perhatian = [];
  Object.keys(per).forEach(function (a) {
    var s = per[a];
    s.isi.sort(function (x, y) { return x.tanggal < y.tanggal ? -1 : 1; });
    var akhir = s.isi[s.isi.length - 1], tiga = s.isi.slice(-3), alasan = [];
    var belum = s.isi.filter(function (x) { return !x.tindak && (x.skor <= 2 || x.ngobrol); });
    if (!belum.length) return;   // sudah ditindaklanjuti semua
    if (akhir.tanggal === today && akhir.skor <= 2) alasan.push('Hari ini: ' + SKOR_LABEL[akhir.skor].toLowerCase());
    if (belum.some(function (x) { return x.ngobrol; })) alasan.push('Ingin ngobrol dengan guru BK');
    if (tiga.length === 3 && tiga.every(function (x) { return x.skor <= 2; })) alasan.push('3 check-in terakhir rendah');
    if (!alasan.length) alasan.push('Skor rendah dalam 2 minggu terakhir');
    perhatian.push({ akun: s.akun, nama: s.nama, kelas: s.kelas, alasan: alasan, isi: s.isi.slice(-7), terakhir: akhir.tanggal,
      skorTerakhir: akhir.skor, darurat: belum.some(function (x) { return x.skor === 1; }) });
  });
  perhatian.sort(function (a, b) { return (b.darurat - a.darurat) || (a.terakhir < b.terakhir ? 1 : -1); });
  var perKelas = Object.keys(kelas).map(function (k) { var x = kelas[k]; return { kelas: k, n: x.n, rata: Math.round(x.total / x.n * 10) / 10, rendah: x.rendah }; })
    .sort(function (a, b) { return normKelas_(a.kelas) < normKelas_(b.kelas) ? -1 : 1; });
  return { ok: true, hariIni: hariIniN, perhatian: perhatian, perKelas: perKelas, label: SKOR_LABEL };
}

function tandaiCheckin_(u, akun) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var t = tabel_(CHECKIN_TAB), n = 0, waktu = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm');
    t.rows.forEach(function (row, i) {
      if (String(sel_(t, row, 'Akun siswa')) !== akun || teks_(sel_(t, row, 'Ditindaklanjuti oleh'))) return;
      tulisSel_(t, i + 2, 'Ditindaklanjuti oleh', u.nama); tulisSel_(t, i + 2, 'Waktu tindak lanjut', waktu); n++;
    });
    return { ok: true, n: n };
  } finally {
    lock.releaseLock();
  }
}

/* ================= Pembagian formulir (Google Form, angket, asesmen) ================= */
// Sasaran: "Semua", "Kelas 7"/"Kelas 8"/"Kelas 9", atau kelas tertentu seperti "7A". Boleh beberapa, dipisah koma.
// "Sudah mengisi" ditandai siswa sendiri di portal; jawaban aslinya tetap di Google Form.
function cocokSasaran_(sasaran, kelas) {
  var k = normKelas_(kelas);
  return String(sasaran || '').split(/\s*,\s*/).some(function (s) {
    s = String(s).trim(); if (!s) return false;
    if (/^semua/i.test(s)) return true;
    var m = s.match(/^kelas\s*([789])$/i) || s.match(/^([789])$/);
    if (m) return k.charAt(0) === m[1];
    return normKelas_(s) === k;
  });
}

function simpanFormulir_(u, d) {
  if (wajib_(d, ['judul', 'link', 'sasaran'])) return { ok: false, error: 'Isi judul, tautan, dan sasaran.' };
  var link = String(d.link).trim();
  if (!/^https:\/\/[^\s]+$/.test(link)) return { ok: false, error: 'Tautan harus diawali https://' };
  if (d.tenggat && !/^\d{4}-\d{2}-\d{2}$/.test(String(d.tenggat))) return { ok: false, error: 'Tanggal tenggat tidak valid.' };
  var id = tulisBaris_(FORM_TAB, { 'Judul': clean_(String(d.judul).slice(0, 150)), 'Keterangan': clean_(String(d.keterangan || '').slice(0, 500)),
    'Link': link.slice(0, 500), 'Sasaran': clean_(String(d.sasaran).slice(0, 200)), 'Tenggat': String(d.tenggat || ''), 'Aktif': 'YA', 'Dibuat oleh': u.nama }, 'FM');
  return { ok: true, id: id };
}

function formulirTerisi_() {
  var t = tabel_(FORM_ISI_TAB), out = {};
  t.rows.forEach(function (r) {
    var id = String(r[0] || '').toUpperCase(); if (!id) return;
    (out[id] = out[id] || []).push({ akun: String(sel_(t, r, 'Akun siswa')), nama: teks_(sel_(t, r, 'Nama')), kelas: teks_(sel_(t, r, 'Kelas')), waktu: teks_(sel_(t, r, 'Waktu')) });
  });
  return out;
}

function daftarFormulir_() {
  var t = tabel_(FORM_TAB), isi = formulirTerisi_(), siswa = dataSiswa_(), out = [];
  for (var r = t.rows.length - 1; r >= 0; r--) {
    var row = t.rows[r]; if (!row[0]) continue;
    var id = teks_(row[0]), sas = teks_(sel_(t, row, 'Sasaran'));
    out.push({ id: id, judul: teks_(sel_(t, row, 'Judul')), keterangan: teks_(sel_(t, row, 'Keterangan')), link: teks_(sel_(t, row, 'Link')),
      sasaran: sas, tenggat: tglKey_(sel_(t, row, 'Tenggat')), aktif: teks_(sel_(t, row, 'Aktif')).toUpperCase() === 'YA', oleh: teks_(sel_(t, row, 'Dibuat oleh')),
      target: siswa.filter(function (s) { return cocokSasaran_(sas, s.kelas); }).length,
      terisi: (isi[id.toUpperCase()] || []).sort(function (a, b) { return a.kelas === b.kelas ? a.nama.localeCompare(b.nama) : (a.kelas < b.kelas ? -1 : 1); }) });
  }
  return { ok: true, items: out.slice(0, 100) };
}

function aktifFormulir_(id, aktif) {
  var a = cariBaris_(FORM_TAB, 'ID', id);
  if (!a) return { ok: false, error: 'Formulir tidak ditemukan.' };
  tulisSel_(a.t, a.baris, 'Aktif', aktif ? 'YA' : 'TIDAK');
  return { ok: true };
}

function formulirUntuk_(u) {
  var t = tabel_(FORM_TAB), isi = formulirTerisi_(), out = [];
  t.rows.forEach(function (row) {
    if (!row[0] || teks_(sel_(t, row, 'Aktif')).toUpperCase() !== 'YA' || !cocokSasaran_(sel_(t, row, 'Sasaran'), u.kelas)) return;
    var id = teks_(row[0]);
    out.push({ id: id, judul: teks_(sel_(t, row, 'Judul')), keterangan: teks_(sel_(t, row, 'Keterangan')), link: teks_(sel_(t, row, 'Link')),
      tenggat: tglKey_(sel_(t, row, 'Tenggat')), selesai: (isi[id.toUpperCase()] || []).some(function (x) { return x.akun === u.id; }) });
  });
  return out.reverse();
}

function tandaiFormulir_(u, id, selesai) {
  if (!formulirUntuk_(u).some(function (f) { return f.id.toUpperCase() === id.toUpperCase(); })) return { ok: false, error: 'Formulir tidak ditemukan.' };
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var t = tabel_(FORM_ISI_TAB);
    for (var r = t.rows.length - 1; r >= 0; r--) {
      if (String(t.rows[r][0]).toUpperCase() === id.toUpperCase() && String(sel_(t, t.rows[r], 'Akun siswa')) === u.id) {
        if (!selesai) t.sh.deleteRow(r + 2);
        return { ok: true };
      }
    }
    if (selesai) tulisBarisKolom_(FORM_ISI_TAB, { 'ID formulir': id.toUpperCase(), 'Akun siswa': u.id, 'Nama': u.nama, 'Kelas': u.kelas,
      'Waktu': Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm') });
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/* ================= Hasil psikotes ================= */
// File hasil disimpan di folder Drive "Hasil Psikotes Web BK" (di sebelah sheet ini).
// Siswa hanya melihat hasil yang namanya cocok dengan akunnya DAN ditandai "Tampil untuk siswa".
var HASIL_FOLDER = 'Hasil Psikotes Web BK';
var HASIL_JENIS = ['Psikotes', 'Brain Assessment', 'Tes minat dan bakat', 'Lainnya'];

function unggahHasil_(u, d) {
  if (wajib_(d, ['nama', 'kelas'])) return { ok: false, error: 'Isi nama dan kelas siswa.' };
  var f = d.file || {}, ext = SCAN_MIME[f.type];
  if (!ext) return { ok: false, error: 'Format file harus PDF, JPG, PNG, atau WEBP.' };
  var bytes;
  try { bytes = Utilities.base64Decode(String(f.data || '')); } catch (err) { return { ok: false, error: 'File rusak. Coba pilih ulang.' }; }
  if (!bytes.length) return { ok: false, error: 'File kosong.' };
  if (bytes.length > SCAN_MAKS) return { ok: false, error: 'Ukuran file maksimal 10 MB.' };
  var nama = rapiNama_(d.nama), kelas = String(d.kelas).toUpperCase().trim().slice(0, 20);
  var jenis = HASIL_JENIS.indexOf(d.jenis) >= 0 ? d.jenis : 'Psikotes';
  var akun = akunSiswaAktif_('Nama', nama);
  var file = subfolder_(HASIL_FOLDER).createFile(Utilities.newBlob(bytes, f.type, 'upload.' + ext));
  var id = tulisBaris_(HASIL_TAB, {
    'Akun siswa': akun && normKelas_(sel_(akun.t, akun.row, 'Kelas')) === normKelas_(kelas) ? teks_(sel_(akun.t, akun.row, 'ID')) : '',
    'Nama siswa': clean_(nama), 'Kelas': clean_(kelas), 'Jenis tes': jenis,
    'Tanggal tes': /^\d{4}-\d{2}-\d{2}$/.test(String(d.tanggal || '')) ? d.tanggal : '', 'Catatan untuk siswa': clean_(String(d.catatan || '').slice(0, 500)),
    'Tampil untuk siswa': d.tampil === false ? 'TIDAK' : 'YA', 'Nama file asli': clean_(String(f.name || '').slice(0, 150)),
    'Ukuran (KB)': Math.round(bytes.length / 1024), 'Link file (khusus pengelola)': file.getUrl(), 'File ID (jangan diubah)': file.getId(), 'Diunggah oleh': u.nama
  }, 'HP');
  var aman = function (s) { return String(s || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60); };
  file.setName([id, aman(nama), aman(kelas), aman(jenis)].join(' - ') + '.' + ext);
  return { ok: true, id: id };
}

function barisHasil_(t, r) {
  return { id: teks_(r[0]), nama: teks_(sel_(t, r, 'Nama siswa')), kelas: teks_(sel_(t, r, 'Kelas')), jenis: teks_(sel_(t, r, 'Jenis tes')),
    tanggal: tglKey_(sel_(t, r, 'Tanggal tes')), catatan: teks_(sel_(t, r, 'Catatan untuk siswa')),
    tampil: teks_(sel_(t, r, 'Tampil untuk siswa')).toUpperCase() !== 'TIDAK', ukuran: Number(sel_(t, r, 'Ukuran (KB)')) || 0,
    oleh: teks_(sel_(t, r, 'Diunggah oleh')), akun: teks_(sel_(t, r, 'Akun siswa')) };
}

function daftarHasil_(cari) {
  var t = tabel_(HASIL_TAB), q = norm_(cari), out = [];
  for (var r = t.rows.length - 1; r >= 0 && out.length < 200; r--) {
    var row = t.rows[r]; if (!row[0]) continue;
    if (q && !cocok_(sel_(t, row, 'Nama siswa'), q) && normKelas_(sel_(t, row, 'Kelas')) !== normKelas_(cari)) continue;
    out.push(barisHasil_(t, row));
  }
  return { ok: true, items: out, jenis: HASIL_JENIS };
}

// Untuk siswa: cocok lewat akun, atau lewat nama (+ kelas bila ada nama kembar).
function hasilMilik_(t, row, u, kembar) {
  var akun = teks_(sel_(t, row, 'Akun siswa'));
  if (akun) return akun === u.id;
  if (norm_(sel_(t, row, 'Nama siswa')) !== norm_(u.nama)) return false;
  return !kembar || normKelas_(sel_(t, row, 'Kelas')) === normKelas_(u.kelas);
}
function hasilUntuk_(u, kembar) {
  var t = tabel_(HASIL_TAB), out = [];
  t.rows.forEach(function (row) {
    if (!row[0] || teks_(sel_(t, row, 'Tampil untuk siswa')).toUpperCase() === 'TIDAK' || !hasilMilik_(t, row, u, kembar)) return;
    var x = barisHasil_(t, row);
    out.push({ id: x.id, jenis: x.jenis, tanggal: x.tanggal, catatan: x.catatan });
  });
  return out.reverse();
}

function lihatHasil_(id, u) {
  var a = cariBaris_(HASIL_TAB, 'ID', id);
  if (!a) return { ok: false, error: 'Hasil tidak ditemukan.' };
  if (u) {   // siswa: hanya miliknya sendiri yang ditampilkan
    var kembar = dataSiswa_().filter(function (s) { return norm_(s.nama) === norm_(u.nama); }).length > 1;
    if (teks_(sel_(a.t, a.row, 'Tampil untuk siswa')).toUpperCase() === 'TIDAK' || !hasilMilik_(a.t, a.row, u, kembar)) return { ok: false, error: 'Hasil tidak ditemukan.' };
  }
  try {
    var f = DriveApp.getFileById(String(sel_(a.t, a.row, 'File ID (jangan diubah)')));
    if (f.isTrashed()) return { ok: false, error: 'File sudah dihapus dari Drive.' };
    var b = f.getBlob();
    return { ok: true, nama: f.getName(), mime: b.getContentType(), data: Utilities.base64Encode(b.getBytes()) };
  } catch (err) {
    return { ok: false, error: 'File tidak dapat dibuka. Hubungi guru BK.' };
  }
}

function tampilHasil_(id, tampil) {
  var a = cariBaris_(HASIL_TAB, 'ID', id);
  if (!a) return { ok: false, error: 'Hasil tidak ditemukan.' };
  tulisSel_(a.t, a.baris, 'Tampil untuk siswa', tampil ? 'YA' : 'TIDAK');
  return { ok: true };
}

function hapusHasil_(id) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var a = cariBaris_(HASIL_TAB, 'ID', id);
    if (!a) return { ok: false, error: 'Hasil tidak ditemukan.' };
    try { DriveApp.getFileById(String(sel_(a.t, a.row, 'File ID (jangan diubah)'))).setTrashed(true); } catch (err) {}
    a.t.sh.deleteRow(a.baris);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/* ================= Chat siswa - guru BK ================= */
// Pesan disimpan di tab PesanChat. Browser menanyakan pesan baru secara berkala (bukan real-time sungguhan),
// jadi balasan muncul dalam beberapa detik selama halaman terbuka.
var CHAT_MAKS = 1000, CHAT_BACA = 3000;

function chatBaris_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CHAT_TAB);
  if (!sh || sh.getLastRow() < 2) return { h: [], rows: [], awal: 2, sh: sh };
  var n = sh.getLastColumn(), h = sh.getRange(1, 1, 1, n).getValues()[0].map(function (x) { return String(x).trim(); });
  var awal = Math.max(2, sh.getLastRow() - CHAT_BACA + 1);   // cukup baca pesan terbaru
  return { h: h, rows: sh.getRange(awal, 1, sh.getLastRow() - awal + 1, n).getValues(), awal: awal, sh: sh };
}
function waktuMs_(v) { return isDate_(v) ? v.getTime() : (new Date(v)).getTime() || 0; }

function chatBelumDibaca_(akun, dari) {
  var t = chatBaris_(), n = 0;
  t.rows.forEach(function (r) { if (String(sel_(t, r, 'Akun siswa')) === akun && sel_(t, r, 'Dari') === dari && !sel_(t, r, 'Dibaca')) n++; });
  return n;
}

function chatAmbil_(akun, sejak, peran) {
  if (!akun) return { ok: false, error: 'Percakapan tidak dikenal.' };
  var t = chatBaris_(), out = [], lawan = peran === 'guru' ? 'Siswa' : 'Guru BK', tandai = [];
  t.rows.forEach(function (r, i) {
    if (String(sel_(t, r, 'Akun siswa')) !== akun) return;
    var ms = waktuMs_(sel_(t, r, 'Waktu'));
    if (sel_(t, r, 'Dari') === lawan && !sel_(t, r, 'Dibaca')) tandai.push(t.awal + i);
    if (ms <= sejak) return;
    out.push({ id: teks_(r[0]), waktu: ms, dari: teks_(sel_(t, r, 'Dari')), pengirim: teks_(sel_(t, r, 'Nama pengirim')), isi: teks_(sel_(t, r, 'Isi')) });
  });
  if (tandai.length) {
    var iB = kol_(t, 'Dibaca');
    tandai.forEach(function (row) { t.sh.getRange(row, iB + 1).setValue('YA'); });
  }
  return { ok: true, pesan: out.slice(-200), sekarang: Date.now() };
}

function chatKirim_(akun, isi, dari, pengirim) {
  isi = String(isi || '').trim();
  if (!isi) return { ok: false, error: 'Pesan kosong.' };
  if (isi.length > CHAT_MAKS) return { ok: false, error: 'Pesan terlalu panjang (maksimal ' + CHAT_MAKS + ' karakter).' };
  var a = akunSiswaAktif_('ID', akun);
  if (!a) return { ok: false, error: 'Akun siswa tidak ditemukan atau nonaktif.' };
  var waktu = new Date();
  tulisBaris_(CHAT_TAB, { 'Waktu': waktu, 'Akun siswa': akun, 'Nama': teks_(sel_(a.t, a.row, 'Nama')), 'Kelas': teks_(sel_(a.t, a.row, 'Kelas')),
    'Dari': dari, 'Nama pengirim': pengirim, 'Isi': clean_(isi), 'Dibaca': '' }, 'PC');
  return { ok: true, waktu: waktu.getTime() };
}

function chatKirimSiswa_(u, isi) {
  var c = CacheService.getScriptCache(), k = 'chatn_' + u.id, n = Number(c.get(k) || 0);
  if (n >= 20) return { ok: false, error: 'Kamu sudah mengirim banyak pesan. Tunggu balasan guru BK dulu, ya.' };
  var adaBelum = chatBelumDibaca_(u.id, 'Siswa') > 0;
  var hasil = chatKirim_(u.id, isi, 'Siswa', u.nama);
  if (!hasil.ok) return hasil;
  c.put(k, String(n + 1), 10 * 60);
  if (!adaBelum) {   // satu email per rangkaian pesan, berisi inisial & kelas saja
    try {
      MailApp.sendEmail(Session.getEffectiveUser().getEmail(), '[Web BK] Pesan baru dari siswa (' + u.kelas + ')',
        'Siswa ' + inisial_(u.nama) + ' (' + u.kelas + ') mengirim pesan lewat portal siswa.\n\nBalas di dashboard guru BK > Chat siswa:\nhttps://farel26.github.io/web-bk-labschool-ciracas/guru.html');
    } catch (err) { /* email opsional */ }
  }
  return hasil;
}

function chatDaftar_() {
  var t = chatBaris_(), per = {};
  t.rows.forEach(function (r) {
    var akun = String(sel_(t, r, 'Akun siswa')); if (!akun) return;
    var c = per[akun] = per[akun] || { akun: akun, nama: '', kelas: '', terakhir: 0, cuplikan: '', dari: '', belum: 0 };
    var ms = waktuMs_(sel_(t, r, 'Waktu'));
    c.nama = teks_(sel_(t, r, 'Nama')); c.kelas = teks_(sel_(t, r, 'Kelas'));
    if (ms >= c.terakhir) { c.terakhir = ms; c.cuplikan = teks_(sel_(t, r, 'Isi')).slice(0, 90); c.dari = teks_(sel_(t, r, 'Dari')); }
    if (sel_(t, r, 'Dari') === 'Siswa' && !sel_(t, r, 'Dibaca')) c.belum++;
  });
  var list = Object.keys(per).map(function (k) { return per[k]; }).sort(function (a, b) { return b.terakhir - a.terakhir; });
  return { ok: true, items: list.slice(0, 100), belum: list.reduce(function (s, c) { return s + c.belum; }, 0) };
}

/* ================= Disposisi, kabar perubahan, hapus data ================= */
function namaGuru_() {
  var t = tabel_(AKUN_TAB);
  return t.rows.filter(function (r) { return String(r[0] || '').trim() && String(sel_(t, r, 'Aktif')).trim().toUpperCase() === 'YA'; })
    .map(function (r) { return teks_(sel_(t, r, 'Nama')); }).filter(String);
}

// Saat status atau jadwal berubah: kabari siswa (bila pengajuan dari akun portal) atau wali kelas.
// Isi email sengaja umum, tanpa nama, topik, atau isi cerita, karena email bisa dibaca anggota keluarga lain.
function kabariPerubahan_(jenis, t, row, status) {
  try {
    var web = 'https://farel26.github.io/web-bk-labschool-ciracas/';
    if (jenis === 'konseling') {
      var akun = String(sel_(t, row, 'Akun siswa') || '');
      var a = akun && akunSiswaAktif_('ID', akun);
      if (!a) return;
      var email = String(sel_(a.t, a.row, 'Email')).trim();
      if (!emailValid_(email)) return;
      MailApp.sendEmail(email, 'Ada kabar dari guru BK untuk pengajuanmu',
        'Halo,\n\nGuru BK SMP Labschool Ciracas memperbarui pengajuan konselingmu (status: ' + status + ').\n' +
        'Masuk ke Portal Siswa untuk melihat jadwal dan pesannya:\n' + web + 'siswa.html\n\nEmail ini dikirim otomatis. Jangan balas email ini; gunakan chat di Portal Siswa.');
    } else if (jenis === 'rujukan') {
      var ew = String(sel_(t, row, 'Akun wali kelas') || '').trim();
      if (!emailValid_(ew)) return;
      MailApp.sendEmail(ew, '[Web BK] Rujukan ' + teks_(sel_(t, row, 'Kode')) + ': ' + status,
        'Guru BK memperbarui rujukan ' + teks_(sel_(t, row, 'Kode')) + ' (status: ' + status + ').\n' +
        'Lihat jadwal dan tanggapan di Portal Wali Kelas:\n' + web + 'wali.html');
    }
  } catch (err) { /* email opsional */ }
}

// Hak subjek data (UU 27/2022 Pasal 8 dan 43): hapus akun portal beserta data yang dibuat lewat portal.
// Catatan layanan BK (pengajuan, laporan, catatan sesi) tetap disimpan sebagai arsip BK, hanya diputus dari akun.
function hapusDataSiswa_(id) {
  if (!id) return { ok: false, error: 'Akun tidak dikenal.' };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var hasil = {};
    [[AKUN_SISWA_TAB, 'ID'], [TARGET_TAB, 'Akun siswa'], [CHECKIN_TAB, 'Akun siswa'], [CHAT_TAB, 'Akun siswa'], [FORM_ISI_TAB, 'Akun siswa'],
      [IZIN_TAB, 'Akun siswa'], [ORTU_TAB, 'Akun siswa'], [LATAR_TAB, 'Akun siswa'], [AKPD_TAB, 'Akun siswa'], [DCM_TAB, 'Akun siswa'], [SOSIO_TAB, 'Akun siswa']].forEach(function (x) {
      var t = tabel_(x[0]), i = kol_(t, x[1]), n = 0;
      if (i < 0) return;
      for (var r = t.rows.length - 1; r >= 0; r--) {
        if (String(t.rows[r][i]).trim() === id) { t.sh.deleteRow(r + 2); n++; }
      }
      hasil[x[0]] = n;
    });
    ['Konseling', HASIL_TAB].forEach(function (tab) {
      var t = tabel_(tab), i = kol_(t, 'Akun siswa');
      if (i < 0) return;
      t.rows.forEach(function (r, k) { if (String(r[i]).trim() === id) t.sh.getRange(k + 2, i + 1).setValue(''); });
    });
    if (!hasil[AKUN_SISWA_TAB]) return { ok: false, error: 'Akun tidak ditemukan.' };
    return { ok: true, terhapus: hasil };
  } finally {
    lock.releaseLock();
  }
}

// Akun siswa yang namanya sudah tidak ada di DataSiswa (lulus/pindah). jalankan=false hanya menghitung.
function bersihkanAlumni_(jalankan) {
  var ada = {};
  dataSiswa_().forEach(function (s) { ada[norm_(s.nama)] = 1; });
  var t = tabel_(AKUN_SISWA_TAB), daftar = [];
  t.rows.forEach(function (r) { if (r[0] && !ada[norm_(sel_(t, r, 'Nama'))]) daftar.push({ id: teks_(r[0]), nama: teks_(sel_(t, r, 'Nama')), kelas: teks_(sel_(t, r, 'Kelas')) }); });
  if (!jalankan) return { ok: true, items: daftar };
  daftar.forEach(function (x) { hapusDataSiswa_(x.id); });
  return { ok: true, items: daftar, dihapus: daftar.length };
}

/* ---------------- Email pemberitahuan ---------------- */
function notify_(form, p) {
  try {
    var to = Session.getEffectiveUser().getEmail();
    var url = SpreadsheetApp.getActiveSpreadsheet().getUrl();
    if (form === 'LaporanPerundungan') {
      MailApp.sendEmail(to,
        '[PENTING] Laporan perundungan baru ' + (p.kode || ''),
        'Ada laporan perundungan baru di web BK.\n\n' +
        'Pelapor sebagai : ' + (p.pelapor || '-') + '\n' +
        'Jenis           : ' + (p.jenis || '-') + '\n' +
        'Masih berlangsung: ' + (p.berlangsung || '-') + '\n\n' +
        'Detail lengkap ada di tab "LaporanPerundungan". Mohon ditindaklanjuti hari ini sesuai alur penanganan sekolah.\n' + url);
    } else if (form !== 'Survei') {
      MailApp.sendEmail(to, '[Web BK] Isian baru: ' + form,
        'Ada isian baru di tab "' + form + '".\nBuka sheet: ' + url);
    }
  } catch (err) { /* email opsional */ }
}

/* ---------------- Bantuan ---------------- */
function newCode_() {
  var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = 'BK-';
  for (var i = 0; i < 6; i++) s += abc.charAt(Math.floor(Math.random() * abc.length));
  return s;
}

function clean_(v) {
  v = String(v == null ? '' : v).trim().slice(0, MAX_LEN);
  return /^[=+\-@]/.test(v) ? "'" + v : v;   // cegah isian dibaca sebagai rumus
}

function ymd_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  return String(v).trim();
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* ================= Angket BK: persetujuan, latar belakang, AKPD, DCM, sosiometri =================
 * Siswa mengisi dari angket.html setelah masuk ke portal siswa. Nama dan kelas diambil dari akun
 * yang sedang masuk, bukan dari isian. Urutannya: persetujuan -> data diri -> angket.
 * Tiap isian hanya sekali. Guru BK bisa membuka ulang dari hasil-angket.html; baris lama tetap
 * tersimpan dengan kolom "Berlaku" = TIDAK.
 * Tab baru (dibuat otomatis): PersetujuanSiswa, IzinOrtuAngket, LatarBelakangSiswa, AngketAKPD,
 * AngketDCM, AngketSosiometri, dan ButirAngket (daftar pernyataan, untuk dibaca).
 */
var VERSI_PERSETUJUAN = '2026-11-draf';
var LATAR_KOLOM = [["tl","Tempat lahir",0],["tgl","Tanggal lahir",0],["jk","Jenis kelamin",0],["agama","Agama",0],["status","Status dalam keluarga",0],["anakke","Anak ke",0],["saudara","Jumlah saudara kandung",0],["alamat","Alamat lengkap",1],["hp","Nomor HP siswa",0],["asal","Sekolah asal",0],["ayah","Nama ayah",0],["kayah","Pekerjaan ayah",0],["ibu","Nama ibu",0],["kibu","Pekerjaan ibu",0],["hportu","Nomor HP orang tua",1],["wali","Nama wali (jika ada)",0],["tinggal","Tinggal bersama",0],["hobi","Hobi",0],["cita","Cita-cita",0],["kegiatan","Kegiatan di luar sekolah",0],["pesan","Hal yang ingin guru BK ketahui",0]];
var ANGKET_BUTIR = {"akpd":{"7":{"b":"PPPPPPPPPPPPPPPPPPPPSSSSSSSSSSSBBBBBBBBBBBKKKKKKKK","q":["Saya belum bersungguh-sungguh beribadah pada Tuhan YME","Kadang-kadang perbuatan saya tidak sesuai dengan yang diucapkan","Saya kadang lupa bersyukur atas nikmat dan karunia dari Tuhan YME","Saya merasa pernah menyontek pada waktu ulangan","Saya lebih senang budaya luar (asing) daripada budaya Indonesia","Saya merasa kurang memiliki rasa tanggung jawab","Saya gampang marah tanpa tahu penyebabnya","Saya merasa rendah diri","Saya merasa malu dengan kondisi fisik (jasmani) yang dimiliki","Saya merasa kurang mendapatkan perhatian dari orang tua","Saya belum tahu cara menjaga kesehatan yang baik dan benar","Saya belum tahu tentang potensi diri saya sendiri","Saya sering mengalami sakit / alergi","Saya belum memahami kelebihan dan kekurangan yang saya miliki","Orang tua saya tidak mempunyai penghasilan tetap","Saya merasa kesulitan mengatur waktu belajar dan bermain","Saya belum mengenal jati diri saya yang sebenarnya","Saya belum tahu perubahan apa saja yang terjadi pada masa remaja","Saya belum terbiasa disiplin dalam kehidupan","Saya belum tahu cara menjadi pribadi mandiri","Pemahaman saya masih sedikit tentang bahaya atau dampak rokok","Kata maaf, tolong dan terimakasih kadang lupa saya ucapkan dalam pergaulan","Saya merasa malu untuk berinteraksi dengan para guru dan karyawan di sekolah","Saya belum banyak mengenal lingkungan sekolah baru saya (guru, fasilitas, prestasi, dll)","Saya merasa sulit bergaul/kaku dengan teman-teman di sekolah","Saya ingin menyelesaikan masalah dengan teman bermain","Saya belum banyak teman atau sahabat","Saya belum tahu tentang bullying dan cara mensikapinya","Saya sering lupa waktu ketika bermain/membuka medsos (fb, wa, dll)","Saya merasa malu jika bergaul dengan teman yang beda jenis kelamin","Saya jarang bermain/berteman di lingkungan tempat saya tinggal","Orang tua saya tidak peduli dengan kegiatan belajar saya","Saya masih kesulitan dalam memahami pelajaran tertentu","Saya merasa tidak disiplin kalau belajar di rumah sendiri","Saya belajarnya jika akan ada ulangan atau ujian saja","Saya belajar di rumah kalau disuruh/diperintah orang tua","Saya sering menunda-nunda pekerjaan sekolah","Saya belum tahu cara meraih prestasi di sekolah","Saya selalu malas untuk belajar","Saya belum terbiasa belajar kelompok, biasanya saya selalu belajar sendiri","Saya belum paham cara yang baik belajar di sekolah baru (SMP/MTs)","Saya belum ada teman yang cocok untuk belajar bersama","Saya belum tahu cara memperoleh bantuan pendidikan (beasiswa)","Saya terpaksa harus bekerja untuk mencukupi kebutuhan hidup","Saya merasa bingung memilih kegiatan esktrakurikuler di sekolah","Saya merasa pesimis bisa naik kelas","Saya belum mempunyai cita-cita yang pasti","Saya belum banyak tahu tentang jenis-jenis pekerjaan di masyakarat","Saya belum tahu tentang osis dan kegiatannya","saya merasa belum paham hubungan antara hobi, bakat, minat dan kemampuan"]},"8":{"b":"PPPPPPPPPPPPPPPPSSSSSSSSSSSSSBBBBBBBBBBBBBBBBKKKKK","q":["Saya kadang lupa bersyukur atas nikmat dan karunia dari Tuhan YME","Saya kadang lupa untuk berprilaku sopan dan santun dalam kehidupan","Saya merasa belum paham etika yang baik dan benar dalam pergaulan teman sebaya","Saya merasa sulit mematuhi tata tertib di sekolah","Kadang-kadang saya masih suka menyontek pada waktu ulangan","Waktu saya banyak dihabiskan untuk bermain game atau games online","Saya sulit meminta maaf jika melakukan kesalahan terhadap orang lain","Saya masih merasa belum memiliki rasa percaya diri","Saya belum tahu cara mengendalikan emosi","Saya belum tahu cara melakukan eksplorasi bakat secara mandiri","Saya masih sering mengalami sakit / alergi","Kondisi keluarga saya sedang tidak harmonis","Saya sedang mempunyai masalah dengan anggauta keluarga di rumah","Saya merasa belum bisa menjadi pribadi yang mandiri","Saya sering lupa waktu ketika bermain/membuka media sosial (fb, wa, instagram, dll)","Saya merasa sulit mengendalikan ketergantungan dengan handphone","Saya merasa tidak betah tinggal di rumah sendiri","Saya merasa tidak pernah di perhatikan dari orang tua","Kata maaf, tolong dan terimakasih kadang lupa saya ucapkan dalam pergaulan","Saya belum tahu tentang bentuk-bentuk kenakalan remaja saat ini dan cara mensikapinya","Saya sering beda pendapat dengan orang lain","Saya sedang mempunyai masalah dengan teman di sekolah","Saya belum tahu cara untuk menjaga persahabatan agar tetap langgeng","Saya belum tahu tentang bullying dan cara mensikapinya","Saya sukar bergaul dengan teman-teman di sekolah","Saya merasa masih sedikit pemahaman tentang kesehatan reproduksi remaja","Saya belum banyak tahu tentang dampak dari pacaran","Saya malu jika membicarakan masalah seks dan pacar kepada orang tua","Saya merasa malu jika bergaul dengan teman yang beda jenis kelamin","Saya merasa takut bertanya atau menjawab di kelas","Saya belum paham yang harus dilakuan dengan adanya pemanasan global","Saya belum mengetahui banyak tentang jenis obat-obat terlarang serta dampaknya","Saya belum tahu cara memilih lembaga bimbingan belajar","Saya merasa tidak memiliki semangat belajar","Saya belum tahu cara meraih prestasi di sekolah","Saya belum paham tentang gaya belajar dan strategi yang sesuai dengannya","Saya merasa kesulitan dalam memahami pelajaran","Saya belum terbiasa belajar bersama atau kelompok","Saya merasa belum menenumkan cara belajar yang efektif","Saya selalu malas untuk belajar di rumah","Saya belajarnya jika akan ada ulangan atau ujian saja","Orang tua kurang peduli dengan kegiatan belajar saya","Saya belum bisa membuat peta pikiran (mind mapping)","Saya belum mengenal tentang macam-macam kecerdasan","Saya belum paham cara kerja otak kiri dan otak kanan","Saya sering dimarahi orang tua karena boros","Saya tidak terbiasa menabung","Saya kurang dapat menyalurkan bakat dan minat di sekolah","Saya belum tahu tentang prospek karir untuk setiap mapel","Saya belum banyak tahu tentang jenis-jenis profesi di masyarakat dan Prospeknya"]},"9":{"b":"PPPPPPPPPPPPPPPPPSSSSSSSSSSSSBBBBBBBBKKKKKKKKKKKKK","q":["Saya dalam menjalankan ibadah masih karena terpaksa","Saya merasa belum memiliki kebiasaan untuk berpikir dan bersikap positif","Kadang saya masih suka mencontek saat tes","Saya merasa tertekan (stress) menghadapi kehidupan/kegiatan","Saya masih sulit mengendalikan emosi","Saya belum mengenal macam-macam kepribadian manusia","Saya belum tahu cara menjaga kesehatan agar tetap fit menghadapi waktu ujian","Saya merasa masih sering membuang sampah tidak pada tempatnya","Saya jenuh dan enggan masuk sekolah","Saya meras sulit meninggalkan ketergantungan dengan media sosial (fc, wa, ig, dll)","Saya merasa sulit menghilangkan kebiasaan keluar malem (bermain,begadang)","Saya merasa khawatir/takut tidak dapat lulus sekolah","Saya sedang mempunyai masalah dengan anggota keluarga di rumah","Saya banyak menghabiskan waktu dengan main game atau games online","Saya merasa sulit mengendalikan ketergantungan dengan pada handphone","Saya masih merasa belum memiliki rasa percaya diri","Saya belum tahu cara menyelesaikan masalah (konflik)","Saya sering merasa tidak lancar dalam berkomunikasi dengan orang lain","Saya belum paham pentingnya nilai-nilai kehidupan di masyarakat","Saya belum memahami tentang etika berlalu lintas","Saya merasa belum paham tentang kiat sukses hidup bermasyarakat","Saya belum tahu lebih banyak akibat tawuran di kalangan pelajar","Saya masih belum bisa menjaga sebuah persahabatan agar tetap langgeng","Saya merasa sulit untuk antri","Saya belum tahu tentang bentuk-bentuk kenakalan remaja saat ini dan cara mensikapinya","Saya belum tahu membuat persahabatan yang baik melalui medsos","Saya kadang masih lupa mengucapkan kata maaf, tolong dan terimakasih dalam pergaulan","Saya belum tahu akibat nikah di usia dini","Saya belum banyak tahu dampak pacaran di kalangan remaja","Saya belum paham cara meningkatkan motivasi belajar","Saya belum bisa mengevaluasi hasil prestasi belajar","Saya belum tahu kiat sukses dalam menghadapi Ujian","Saya masih belum bisa belajar secara rutin","Saya masih memiliki kebiasaan belajar apabila akan ada tes/ujian","Saya belum tahu informasi syarat-syarat kelulusan","Saya belum paham cara meningkatkan konsentrasi belajar","Saya merasa kesulitan mempelajari dan memahami mata pelajaran tertentu","Saya berencana untuk indekos saat melanjutkan ke SLTA tetapi belum tahu cara mengelola keuangan","Saya mudah putus asa setiap menghadapi kegagalan","Cita-cita saya tidak sejalan dengan orang tua","Saya belum mengenal jenis-jenis organisasi di masyarakat","Saya sulit untuk mengambil keputusan pilihan karir","Saya masih ragu untuk melanjutkan sekolah ke jenjang SLTA","Saya belum tahu tentang cara atau strategi masuk sekolah favorit","Saya belum merencanaan karir masa depan","Saya kurang berminat memikirkan masa depan","Saya belum memahami tentang dunia kerja","Saya masih bingung memikirkan karir setelah lulus SMP/MTs","Saya belum paham masalah peminatan/jurusan di SMA/MA","Saya belum paham masalah peminatan/jurusan di SMK/MAK"]}},"dcm":[{"n":"I. Kesehatan","q":["Sering sakit ketika di SD","Sering sakit ketika di SMP","Jantung sering berdebar-debar","Sering keluar keringat dingin","Kesehatan saya sering terganggu","Pernah dioperasi","Merasa terlalu gemuk","Merasa terlalu kurus","Selalu kurang nafsu makan","Saya merasa kurang bahagia karena cacat tubuh","Sering kurang/tidak dapat tidur","Merasa lelah dan tidak bersemangat","Makanan saya kurang bergizi","Kurang makan sehingga sering merasa lapar","Sering merasa mengantuk","Penglihatan saya kurang jelas","Pendengaran saya kurang baik","Saya sering merasa pusing","Saya sering gugup","Kurang hawa segar"]},{"n":"II. Keadaan Ekonomi","q":["Uang saku saya kurang mencukupi","Kekurangan buku karena tidak mampu membeli","Ayah sudah pensiun dan tidak bekerja lagi","Ayah sudah meninggal dan ibu tidak bekerja","Saya terpaksa harus bekerja karena ekonomi tidak cukup","Orang tua tidak bekerja, sehingga saya harus bekerja","Banyak adik/kakak yang masih menjadi tanggungan orang tua","Tidak tahu bagaimana cara memberoleh tambahan biaya untuk sekolah","Saya sering pinjam uang","Tidak ingin melanjutkan sekolah karena soal biaya","Saya ingin mempunyai kamar sendiri","Penerangan lampu di rumah tidak cukup","Uang sekolah sering tidak dapat terbayar","Selalu berjalan kaki ke sekolah, padahal rumah jauh","Orang tua tidak mempunyai penghasilan tetap","Uang sekolah saya terlalu tinggi","Tidak ada uang cukup untuk membeli pakaian","Ibu harus bekerja untuk biaya sekolah saya","Saya mengharapkan memperoleh bea siswa","Saya ikut saudara yang penghasilannya pas-pasan"]},{"n":"III. Kehidupan keluarga","q":["Saya seorang anak tunggal","Saya hidup tidak bersama orang tua sendiri","Selalu bertengkar dengan adik/kakak","Ayah dan ibu pulang kerja terlalu sore","Tidak pernah bercengkerama (bergembira) dengan ayah dan ibu","Di rumah hampir tidak ada waktu untuk diri sendiri, selalu sibuk dengan tugas rumah","Pertengkaran ayah dan ibu di rumah mengganggu pikiran saya","Mata pencaharian orang tua mengganggu pikiran saya","Pendapat keluarga yang kolot menyebabkan saya tidak dapat meneruskan sekolah","Saya merasa kurang mendapatan perhatian orang tua","Orang tua saya terlalu banyak bepergian","Orang tua sering mencampuri urusan saya","Sukar menyesuaikan diri dengan orang tua","Saya merasa kurang merasa senang (tidak kerasan) di rumah","Kehidupan di rumah kurang teratur","Saya ingin mengadakan perubahan di rumah","Keluarga saya kurang tolong menolong","Ayah dan ibu hidup berpisah","Keluarga kami berantakan (broken home, tidak harmonis)","Saya mempunyai ayah/ibu tiri"]},{"n":"IV. Agama & Moral","q":["Saya masih meragukan adanya Tuhan","Saya tidak dapat bersungguh-sungguh dalam beribadah","Saya malas beribadah","Saya Ingin pindah agama","Sering berdusta/tidak jujur","Ucapan dan perbuatan saya sering tidak sesuai dengan norma agama","Sering terdorong untuk mengambil barang orang lain","Saya sering tidak mengembalikan barang pinjaman","Saya sering mempermainkan orang lain","Saya pernah melanggar kesusilaan","Saya merasa tidak berkewajiban untuk menghormati tiap-tiap agama","Saya merasa terganggu jika orang lain menjalankan ibadahnya","Tidak menyadari sebagai makhluk Tuhan","Merasa tidak berkewajiban dalam beribadah kepada Tuhan","Merasa tidak bebas dalam menganut agama","Selalu merasa bertentangan dengan ajaran yang saya anut","Hubungan antar manusia lebih penting bagi saya","Saya tidak menghormati pemeluk agama lain","Saya merasa berdosa sekali","Agama tidak merupakan kebutuhan bagi saya"]},{"n":"V. Rekreasi & Hoby","q":["Saya hampir tidak mempunyai waktu untuk bermain","Keinginan untuk rekreasi sering terhalang","Gemar melukis, tetapi tidak mempunyai alat","Pada waktu libur saya harus bekerja","Suka olah raga, tetapi tidak ada kesempatan","Tidak suka olah raga walaupun ada kesempatan","Hobi saya sering mengganggu belajar saya","Saya lebih suka membaca buku-buku hiburan daripada buku-buku pelajaran","Setiap malam saya selalu menonton film teve/sinetron","Senang menari tetapi tidak mempunyai waktu","Saya tidak dapat menggunakan waktu luang","Salah seorang anggota keluarga saya sering menghalangi hobi saya","Saya ingin belajar menari, tetapi tidak dijinkan orang tua","Kesenangan saya membaca majalah dan sering menghabiskan waktu belajar saya","Waktu saya habis untuk menonton televisi","Orang tuaku tidak pernah mengajak rekreasi","Setiap hari libur selalu rekreasi ke luar kota","Senang menyanyi tetapi tidak ada kesempatan","Teman-teman yang sering bertamu menghabiskan waktu belajar saya","Waktu belajar saya habis untuk bermain-main"]},{"n":"VI. Hub. Pribadi","q":["Tidak suka bergaul dengan orang yang kedudukannya lebih rendah","Tidak suka bergaul dengan orang yang kedudukannya lebih tinggi","Sering merasa malu bergaul dengan kawan lain jenis kelamin","Sering merasa iri hati atas prestasi orang lain","Sukar untuk mendapatkan kawan","Tidak suka bertamu","Enggan menerima tamu","Merasa harga diri kurang","Sering merasa curiga terhadap orang lain","Bersikap kaku dan tidak toleransi","Bersifat dingin dalam pergaulan","Sering menyesali diri sendiri","Sering ingin bunuh diri","Merasa tidak mempunyai harapan (pesimis)","Saya ingin tampak lebih menarik","Saya ingin sekali dikagumi","Saya ingin mempunyai kawan yang akrab","Saya merasa diri saya tidak sebaik orang lain","Saya mempunyai kebiasaan jelek","Saya ingin hidup lebih tenang"]},{"n":"VII. Kehidupan sosial & berorganisasi","q":["Tidak senang bermain dalam kelompok","Sering gagal dalam usaha mencari kawan dekat","Saya sukar bergaul","Merasa tidak disenangi kawan-kawan di luar sekolah","Saya sama sekali tidak berminat terhadap organisasi","Saya terlalu aktif dalam organisasi","Saya sukar menyesuaikan diri","Saya mudah tersinggung","Takut bergaul dengan orang yang lebih tua","Tidak pernah menjadi pemimpin","Tidak pernah mengemukakan pendapat","Sering bertentangan pendapat dengan orang lain","Sukar menerima kekalahan","Selalu ingin berkuasa dalam pergaulan","Saya sering bingung bila berhadapan dengan orang banyak","Merasa malu jika berhadapan dengan orang banyak","Mudah marah","Sering tidak sabar","Sering tidak menepati janji","Sering ditegur karena kurang sopan"]},{"n":"VIII. Masalah remaja","q":["Sering melamun memikirkan si dia","Saya tidak dapat belajar kalau si dia tidak berkirim surat","Saya ragu-ragu terhadap pacar saya","Pacarku selalu mengajakku ke luar rumah","Saya merasa kesepian karena belum mempunyai pacar","Saya merasa iri melihat kawan-kawan berpasangan","Saya menggunakan banyak waktu untuk bersolek","Memilih calon suami/istri sukar bagiku","Mudah mencintai, tetapi juga mudah putus cinta","Cinta saya sering ditolak","Pernah dibujuk orang tua untuk menikah","Karena patah hati, saya sukar untuk mencintai orang lain","Sukar bergaul dengan jenis kelamin lain","Saya sudah dijodohkan oleh orang tua","Saat ini saya dilarang berpacaran oleh orang tua","Saya mudah merasa cemburu terhadap teman putra/putri","Berpacaran merupakan kebutuhan penting bagi saya","Bergaul dengan teman sejenis lebih menyenangkan dari pada dengan lawan jenis","Pacar saya bersifat egois (mau menang sendiri/mementingkan diri sendiri)","Saya bersikap terbuka/jujur terhadap pacar saya"]},{"n":"IX. Penyesuaian thd sekolah","q":["Saya tidak suka masuk sekolah","Sekolah saya sekarang tidak sesuai dengan keinginan saya","Saya ingin pindah ke sekolah lain","Saya ingin pindah kelas lain","Merasa kurang dimengerti oleh guru","Peraturan sekolah terlalu menekan saya","Pribadi salah seorang guru menyebabkan saya merasa sebal terhadap pelajarannya dan saya enggan memperhatikan pelajarannya","Beberapa mata pelajaran saya anggap tidak penting","Saya tidak dapat memusatkan perhatian di sekolah","Saya sering melamun di dalam kelas","Saya sering datang terlambat","Saya sering absen (tidak masuk sekolah)","Saya merasa dibenci oleh kawan-kawan di sekolah","Seorang kawan selalu menjengkelkan saya","Tidak ada teman yang saya sukai untuk belajar bersama","Merasa salah memilih jurusan","Saya sering tidak dapat menyelesaikan tugas sekolah","Hubungan saya dengan guru kurang akrab","Catatan pelajaran tidak lengkap dan tidak teratur","Merasa diperlakukan tidak adil oleh guru"]},{"n":"X. Penyesuaian thd kurikulum","q":["Pelajaran sekolah terlalu berat bagi saya","Pelajaran di sekolah terlalu mudah bagi saya","Enggan mengikuti kegiatan-kegiatan di luar kelas","Sukar mendapatkan buku-buku pelajaran","Sulit mengerti isi buku pelajaran","Saya sering takut/cemas menghadapi ulangan","Saya merasa rendah diri karena pernah tidak naik kelas","Saya tidak suka belajar","Saya tidak tertarik dengan buku-buku pelajaran","Saya sering mendapat nilai rendah","Saya tidak senang belajar bersama (belajar kelompok)","Sukar menangkap dan mengikuti pelajaran Matematika dan Fisika","Sering kuatir kalau-kalau mendapat giliran mengerjakan soal di papan tulis","Sering mendapat kesukaran dalam menyelesaikan tugas pekerjaan rumah","Sukar mempelajari Biologi","Merasa kurang memiliki pengetahuan dasar (membaca, menulis, berhitung)","Sukar menyesuaikan diri dengan suasana belajar di kelas","Sulit mengerti isi buku pelajaran yang saya baca","Merasa beban pelajaran terlalu berat","Merasa pelajaran tidak ada gunanya"]},{"n":"XI. Kebiasaan Belajar","q":["Saya belajar kalaun ada ulangan","Saya belajar tidak teratur waktunya","Saya belajar hanya waktu malam hari","Saya belajar hanya waktu siang hari","Saya sukar memusatkan perhatian waktu belajar di rumah","Saya sukar memusatkan perhatian waktu mengikuti kegiatan belajar mengajar di kelas","Saya sukar mengingat pelajaran yang telah dihafal","Saya sulit memulai belajar","Kalau belajar saya sering mengantuk","Saya sering merasa malas belajar","Saya sering merasa terganggu saudara ketika belajar","Saya belajar dengan cara menghafal","Saya belajar dengan cara membanyangkan","Saya belajar dengan cara membuat ringkasan","Saya tidak dapat menerapkan cara belajar yang baik","Saya sering menyalin PR teman","Saya sering memperoleh nilai di bawah KKM setiap ulangan","Saya sering merasa terganggu kebisingan di sekitar rumah ketika belajar","Saya sering merasa terganggu ajakan teman untuk bermain ketika belajar","Saya sering merasa terganggu lampu penerangan rumah ketika belajar"]},{"n":"XII. Masa depan & Cita-cita","q":["Saya khawatir tidak dapat berdiri sendiri kelak","Saya tidak tahu berbuat apa setelah lulus","Saya ingin melanjutkan sekolah, tetapi juga ingin bekerja","Saya sukar untuk menetapkan pilihan SLTA/Perguruan Tinggi","Bagi saya sulit untuk memilih pekerjaan","Bagi saya sulit untuk menetapkan pilihan jurusan","Khawatir tidak diterima di SLTA/Perguruan Tinggi","Saya ingin mengetahui bakat dan kemampuan saya","Cita-citaku tidak sesuai dengan kemampuanku","Ingin melanjutkan sekolah, tetapi tidak ada biaya","Cita-citaku tidak sama dengan teman-temanku","Cita-citaku tidak disetujui oleh orang tua","Cita-citaku terganggu oleh hobi","Belum mempunyai cita-cita tertentu","Tidak ada orang yang membantu mengenali cita-citaku","Cita-citaku selalu goyah/berubah","Saya merasa, sekolah tidak menjamin masa depanku","Mudah terpengaruh cita-cita orang lain","Koneksi (KKN) adalah unsur yang menentukan masa depan saya","Masa depan saya tidak ditentukan oleh usaha saat sekarang"]}],"sos":{"A":["Teman Kelas paling dekat dengan saya (mis: sahabat, teman akrab)","Teman untuk mengikuti kegiatan organisasi/ekskur/sosial bersama saya","Teman Kelas yang paling saya sukai dalam belajar kelompok","Teman yang saya pilih untuk melanjutkan sekolah/kuliah bersama"],"B":["Teman Kelas paling ingin saya jauhi / mengganggu saya","Teman kegiatan organisasi/ekskur/sosial yang ingin saya hindari/jauhi","Teman Kelas yang ingin saya jauhi dalam belajar kelompok","Teman yang ingin saya jauhi dalam melanjutkan sekolah/kuliah bersama"]}};
var IZIN_TAB = 'PersetujuanSiswa', ORTU_TAB = 'IzinOrtuAngket', LATAR_TAB = 'LatarBelakangSiswa';
var AKPD_TAB = 'AngketAKPD', DCM_TAB = 'AngketDCM', SOSIO_TAB = 'AngketSosiometri', BUTIR_TAB = 'ButirAngket';
var BUTIR_VERSI = '2026-11-17';
var AKPD_BIDANG = { P: 'Pribadi', S: 'Sosial', B: 'Belajar', K: 'Karir' };
var ANGKET_TAB = { persetujuan: IZIN_TAB, latar: LATAR_TAB, akpd: AKPD_TAB, dcm: DCM_TAB, sosio: SOSIO_TAB };

(function () {
  var no = []; for (var i = 1; i <= 50; i++) no.push('No ' + i);
  var dj = [], dn = [];
  ANGKET_BUTIR.dcm.forEach(function (t) { dj.push(t.n + ' (jml)'); dn.push(t.n + ' (nomor)'); });
  var so = [];
  ['A', 'B'].forEach(function (g) { for (var k = 1; k <= 4; k++) so.push(g + k + (g === 'A' ? ' Dipilih' : ' Ditolak'), g + k + ' Alasan'); });
  SKEMA[IZIN_TAB] = ['Waktu', 'Akun siswa', 'Nama', 'Kelas', 'Keputusan', 'Versi teks', 'Berlaku'];
  SKEMA[ORTU_TAB] = ['Akun siswa', 'Nama', 'Kelas', 'Izin orang tua', 'Dicatat oleh', 'Waktu'];
  SKEMA[LATAR_TAB] = ['Waktu', 'Akun siswa', 'Nama', 'Kelas'].concat(LATAR_KOLOM.map(function (x) { return x[1]; })).concat(['Berlaku']);
  SKEMA[AKPD_TAB] = ['Waktu', 'Akun siswa', 'Nama', 'Kelas', 'Jenjang', 'Jumlah Ya', 'Pribadi', 'Sosial', 'Belajar', 'Karir', 'Nomor yang dijawab Ya', 'Berlaku'].concat(no);
  SKEMA[DCM_TAB] = ['Waktu', 'Akun siswa', 'Nama', 'Kelas', 'Jumlah masalah'].concat(dj).concat(dn)
    .concat(['241. Masalah yang belum tercantum', '242. Masalah yang paling menyusahkan', '243. Suka membicarakan kesulitan?', '243. Dengan siapa', 'Berlaku']);
  SKEMA[SOSIO_TAB] = ['Waktu', 'Akun siswa', 'Nama', 'Kelas'].concat(so).concat(['Berlaku']);
  SKEMA[BUTIR_TAB] = ['Angket', 'Jenjang', 'No', 'Bidang / Topik', 'Pernyataan'];
})();

// Daftar pernyataan ditulis sekali ke tab ButirAngket supaya angka di tab angket bisa dibaca artinya.
function pastikanButir_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('BUTIR_VERSI') === BUTIR_VERSI) return;
  var rows = [];
  ['7', '8', '9'].forEach(function (g) {
    ANGKET_BUTIR.akpd[g].q.forEach(function (q, k) { rows.push(['AKPD', 'Kelas ' + g, k + 1, AKPD_BIDANG[ANGKET_BUTIR.akpd[g].b.charAt(k)], q]); });
  });
  ANGKET_BUTIR.dcm.forEach(function (t, ti) { t.q.forEach(function (q, k) { rows.push(['DCM', 'Semua', ti * 20 + k + 1, t.n, q]); }); });
  ['A', 'B'].forEach(function (g) { ANGKET_BUTIR.sos[g].forEach(function (q, k) { rows.push(['Sosiometri', 'Semua', g + (k + 1), g === 'A' ? 'Memilih' : 'Menolak', q]); }); });
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(BUTIR_TAB);
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 5).clearContent();
    sh.getRange(2, 1, rows.length, 5).setValues(rows);
    props.setProperty('BUTIR_VERSI', BUTIR_VERSI);
  } finally {
    lock.releaseLock();
  }
}

function denganKunci_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try { return fn(); } finally { lock.releaseLock(); }
}
function bukanTidak_(v) { return String(v).trim().toUpperCase() !== 'TIDAK'; }
// Baris terakhir milik akun ini yang masih berlaku.
function berlaku_(tab, akun) {
  var t = tabel_(tab), iA = kol_(t, 'Akun siswa'), iB = kol_(t, 'Berlaku');
  if (iA < 0) return null;
  for (var r = t.rows.length - 1; r >= 0; r--) {
    if (String(t.rows[r][iA]).trim() === akun && (iB < 0 || bukanTidak_(t.rows[r][iB]))) return { t: t, row: t.rows[r], baris: r + 2 };
  }
  return null;
}
function batalkan_(tab, akun) {
  var t = tabel_(tab), iA = kol_(t, 'Akun siswa'), iB = kol_(t, 'Berlaku'), n = 0;
  if (iA < 0 || iB < 0) return 0;
  t.rows.forEach(function (row, r) {
    if (String(row[iA]).trim() === akun && bukanTidak_(row[iB])) { t.sh.getRange(r + 2, iB + 1).setValue('TIDAK'); n++; }
  });
  return n;
}
function jenjang_(kelas) { var m = normKelas_(kelas).match(/^[789]/); return m ? m[0] : ''; }
function temanSekelas_(u) {
  var k = normKelas_(u.kelas), aku = norm_(u.nama);
  return dataSiswa_().filter(function (s) { return normKelas_(s.kelas) === k && norm_(s.nama) !== aku; })
    .map(function (s) { return s.nama; }).sort();
}
function wajibOrtu_() { return PropertiesService.getScriptProperties().getProperty('ANGKET_WAJIB_ORTU') === 'YA'; }
function izinOrtuAngket_(akun) {
  var b = cariBaris_(ORTU_TAB, 'Akun siswa', akun);
  return !!b && /^ya$/i.test(String(sel_(b.t, b.row, 'Izin orang tua')).trim());
}

function statusAngket_(u) {
  var p = berlaku_(IZIN_TAB, u.id), setuju = !!p && String(sel_(p.t, p.row, 'Keputusan')).trim() === 'Setuju';
  var latar = !!berlaku_(LATAR_TAB, u.id), wajib = wajibOrtu_(), ortu = izinOrtuAngket_(u.id);
  var siap = setuju && latar && (!wajib || ortu);
  var o = { ok: true, nama: u.nama, kelas: u.kelas, jenjang: jenjang_(u.kelas),
    persetujuan: p ? { keputusan: String(sel_(p.t, p.row, 'Keputusan')).trim(), waktu: tglKey_(p.row[0]) } : null,
    latar: latar, wajibOrtu: wajib, ortu: ortu, siap: siap,
    akpd: !!berlaku_(AKPD_TAB, u.id), dcm: !!berlaku_(DCM_TAB, u.id), sosio: !!berlaku_(SOSIO_TAB, u.id) };
  if (siap) o.teman = temanSekelas_(u);
  return o;
}
function dasar_(u) { return { 'Waktu': new Date(), 'Akun siswa': u.id, 'Nama': u.nama, 'Kelas': u.kelas, 'Berlaku': 'YA' }; }

function simpanPersetujuan_(u, d) {
  return denganKunci_(function () {
    var p = berlaku_(IZIN_TAB, u.id);
    if (p && String(sel_(p.t, p.row, 'Keputusan')).trim() === 'Setuju') return { ok: false, error: 'Persetujuanmu sudah tercatat.' };
    if (p) batalkan_(IZIN_TAB, u.id);
    var n = dasar_(u);
    n['Keputusan'] = d.setuju === true ? 'Setuju' : 'Belum setuju';
    n['Versi teks'] = VERSI_PERSETUJUAN;
    tulisBarisKolom_(IZIN_TAB, n);
    return statusAngket_(u);
  });
}

function simpanLatar_(u, d) {
  return denganKunci_(function () {
    var s = statusAngket_(u);
    if (!s.persetujuan || s.persetujuan.keputusan !== 'Setuju') return { ok: false, error: 'Isi persetujuan terlebih dahulu.' };
    if (s.latar) return { ok: false, error: 'Data dirimu sudah tercatat. Bila perlu diubah, sampaikan ke guru BK.' };
    var n = dasar_(u), kurang = '';
    LATAR_KOLOM.forEach(function (x) {
      var v = clean_(d[x[0]]).slice(0, 500);
      if (x[2] && !v && !kurang) kurang = x[1];
      n[x[1]] = v;
    });
    if (kurang) return { ok: false, error: 'Bagian "' + kurang + '" belum diisi.' };
    tulisBarisKolom_(LATAR_TAB, n);
    return statusAngket_(u);
  });
}

function bolehIsi_(u, jenis) {
  var s = statusAngket_(u);
  if (!s.siap) return 'Angket belum dibuka. Selesaikan persetujuan dan data diri terlebih dahulu.';
  if (s[jenis]) return 'Angket ini sudah kamu kirim.';
  return '';
}

function simpanAkpd_(u, d) {
  return denganKunci_(function () {
    var galat = bolehIsi_(u, 'akpd');
    if (galat) return { ok: false, error: galat };
    var g = jenjang_(u.kelas), butir = ANGKET_BUTIR.akpd[g], j = d.jawaban;
    if (!butir) return { ok: false, error: 'Angket untuk kelasmu belum tersedia. Hubungi guru BK.' };
    if (!Array.isArray(j) || j.length !== 50 || j.some(function (v) { return v !== true && v !== false; })) return { ok: false, error: 'Semua pernyataan harus dijawab Ya atau Tidak.' };
    var n = dasar_(u), jml = { P: 0, S: 0, B: 0, K: 0 }, ya = [];
    j.forEach(function (v, k) { n['No ' + (k + 1)] = v ? 'Ya' : 'Tidak'; if (v) { jml[butir.b.charAt(k)]++; ya.push(k + 1); } });
    n['Jenjang'] = 'Kelas ' + g; n['Jumlah Ya'] = ya.length;
    n['Pribadi'] = jml.P; n['Sosial'] = jml.S; n['Belajar'] = jml.B; n['Karir'] = jml.K;
    n['Nomor yang dijawab Ya'] = ya.join(', ');
    tulisBarisKolom_(AKPD_TAB, n);
    return statusAngket_(u);
  });
}

function simpanDcm_(u, d) {
  return denganKunci_(function () {
    var galat = bolehIsi_(u, 'dcm');
    if (galat) return { ok: false, error: galat };
    if (!Array.isArray(d.nomor)) return { ok: false, error: 'Jawaban tidak terbaca. Coba kirim lagi.' };
    var ada = {}, per = ANGKET_BUTIR.dcm.map(function () { return []; });
    d.nomor.forEach(function (x) { x = Number(x); if (x >= 1 && x <= 240 && x === Math.floor(x)) ada[x] = 1; });
    var semua = Object.keys(ada).map(Number).sort(function (a, b) { return a - b; });
    semua.forEach(function (x) { per[Math.floor((x - 1) / 20)].push(x); });
    var n = dasar_(u), isi = d.isian || {};
    n['Jumlah masalah'] = semua.length;
    ANGKET_BUTIR.dcm.forEach(function (t, i) { n[t.n + ' (jml)'] = per[i].length; n[t.n + ' (nomor)'] = per[i].join(', '); });
    n['241. Masalah yang belum tercantum'] = clean_(isi.a).slice(0, 1000);
    n['242. Masalah yang paling menyusahkan'] = clean_(isi.b).slice(0, 1000);
    n['243. Suka membicarakan kesulitan?'] = /^(Suka|Tidak suka)$/.test(String(isi.c || '')) ? isi.c : '';
    n['243. Dengan siapa'] = clean_(isi.d).slice(0, 200);
    tulisBarisKolom_(DCM_TAB, n);
    return statusAngket_(u);
  });
}

function simpanSosio_(u, d) {
  return denganKunci_(function () {
    var galat = bolehIsi_(u, 'sosio');
    if (galat) return { ok: false, error: galat };
    var teman = temanSekelas_(u), n = dasar_(u);
    var pilih = d.pilih || [], tolak = d.tolak || [], ap = d.alasanPilih || [], at = d.alasanTolak || [];
    for (var k = 0; k < 4; k++) {
      var a = String(pilih[k] || ''), b = String(tolak[k] || '');
      if (teman.indexOf(a) < 0) return { ok: false, error: 'Pertanyaan A nomor ' + (k + 1) + ' belum diisi dengan nama teman sekelas.' };
      if (b && teman.indexOf(b) < 0) return { ok: false, error: 'Nama pada pertanyaan B nomor ' + (k + 1) + ' tidak ada di kelasmu.' };
      if (b && a === b) return { ok: false, error: 'Pada nomor ' + (k + 1) + ', teman yang dipilih dan yang dijauhi tidak boleh orang yang sama.' };
      n['A' + (k + 1) + ' Dipilih'] = a; n['A' + (k + 1) + ' Alasan'] = clean_(ap[k]).slice(0, 300);
      n['B' + (k + 1) + ' Ditolak'] = b; n['B' + (k + 1) + ' Alasan'] = b ? clean_(at[k]).slice(0, 300) : '';
    }
    tulisBarisKolom_(SOSIO_TAB, n);
    return statusAngket_(u);
  });
}

// Persetujuan dan data diri milik siswa sendiri (hanya untuk dibaca).
function dataSayaAngket_(u) {
  var s = statusAngket_(u), b = berlaku_(LATAR_TAB, u.id), data = [];
  if (b) LATAR_KOLOM.forEach(function (x) { data.push([x[1], teks_(sel_(b.t, b.row, x[1]))]); });
  return { ok: true, persetujuan: s.persetujuan, data: data };
}

/* ---- Sisi guru BK ---- */
function angketRekap_(kelas) {
  pastikanButir_();
  var ds = dataSiswa_(), kls = {};
  ds.forEach(function (s) { if (s.kelas) kls[s.kelas] = 1; });
  var urut = Object.keys(kls).sort(function (x, y) { return (parseInt(x, 10) - parseInt(y, 10)) || (x < y ? -1 : x > y ? 1 : 0); });
  var pilih = kelas && kls[kelas] ? kelas : (urut[0] || ''), k = normKelas_(pilih);
  function ambil(tab, fn) {
    var t = tabel_(tab), iB = kol_(t, 'Berlaku'), iK = kol_(t, 'Kelas'), out = [];
    t.rows.forEach(function (row) {
      if (!row[0] || iK < 0 || normKelas_(row[iK]) !== k) return;
      if (iB >= 0 && !bukanTidak_(row[iB])) return;
      var o = fn(t, row);
      o.akun = String(sel_(t, row, 'Akun siswa')).trim(); o.nama = teks_(sel_(t, row, 'Nama'));
      out.push(o);
    });
    return out;
  }
  var a = tabel_(AKUN_SISWA_TAB), akun = [];
  a.rows.forEach(function (r) {
    if (r[0] && String(sel_(a, r, 'Aktif')).trim().toUpperCase() === 'YA' && normKelas_(sel_(a, r, 'Kelas')) === k) akun.push({ id: teks_(sel_(a, r, 'ID')), nama: teks_(sel_(a, r, 'Nama')) });
  });
  var o = tabel_(ORTU_TAB), ortu = {};
  o.rows.forEach(function (r) { if (/^ya$/i.test(String(sel_(o, r, 'Izin orang tua')).trim())) ortu[String(sel_(o, r, 'Akun siswa')).trim()] = true; });
  return { ok: true, kelas: urut, kelasDipilih: pilih, jenjang: jenjang_(pilih), wajibOrtu: wajibOrtu_(),
    daftar: ds.filter(function (s) { return normKelas_(s.kelas) === k; }).map(function (s) { return s.nama; }).sort(),
    akun: akun, ortu: ortu,
    persetujuan: ambil(IZIN_TAB, function (t, r) { return { keputusan: String(sel_(t, r, 'Keputusan')).trim(), waktu: tglKey_(r[0]) }; }),
    latar: ambil(LATAR_TAB, function (t, r) { return { data: LATAR_KOLOM.map(function (x) { return [x[1], teks_(sel_(t, r, x[1]))]; }) }; }),
    akpd: ambil(AKPD_TAB, function (t, r) {
      var j = []; for (var i = 1; i <= 50; i++) j.push(String(sel_(t, r, 'No ' + i)).trim() === 'Ya');
      return { jenjang: String(sel_(t, r, 'Jenjang')).replace(/\D/g, ''), jawaban: j, waktu: tglKey_(r[0]) };
    }),
    dcm: ambil(DCM_TAB, function (t, r) {
      var nomor = [];
      ANGKET_BUTIR.dcm.forEach(function (tp) { String(sel_(t, r, tp.n + ' (nomor)')).split(',').forEach(function (x) { x = Number(String(x).trim()); if (x >= 1 && x <= 240) nomor.push(x); }); });
      return { nomor: nomor, waktu: tglKey_(r[0]), isian: [teks_(sel_(t, r, '241. Masalah yang belum tercantum')), teks_(sel_(t, r, '242. Masalah yang paling menyusahkan')),
        teks_(sel_(t, r, '243. Suka membicarakan kesulitan?')), teks_(sel_(t, r, '243. Dengan siapa'))] };
    }),
    sosio: ambil(SOSIO_TAB, function (t, r) {
      var x = { pilih: [], alasanPilih: [], tolak: [], alasanTolak: [], waktu: tglKey_(r[0]) };
      for (var i = 1; i <= 4; i++) {
        x.pilih.push(teks_(sel_(t, r, 'A' + i + ' Dipilih'))); x.alasanPilih.push(teks_(sel_(t, r, 'A' + i + ' Alasan')));
        x.tolak.push(teks_(sel_(t, r, 'B' + i + ' Ditolak'))); x.alasanTolak.push(teks_(sel_(t, r, 'B' + i + ' Alasan')));
      }
      return x;
    }) };
}

function catatIzinOrtu_(u, akun, izin) {
  var a = cariBaris_(AKUN_SISWA_TAB, 'ID', akun);
  if (!a) return { ok: false, error: 'Akun siswa tidak ditemukan.' };
  return denganKunci_(function () {
    var b = cariBaris_(ORTU_TAB, 'Akun siswa', akun), waktu = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm');
    if (b) {
      tulisSel_(b.t, b.baris, 'Izin orang tua', izin ? 'YA' : 'TIDAK');
      tulisSel_(b.t, b.baris, 'Dicatat oleh', u.nama);
      tulisSel_(b.t, b.baris, 'Waktu', waktu);
    } else {
      tulisBarisKolom_(ORTU_TAB, { 'Akun siswa': akun, 'Nama': teks_(sel_(a.t, a.row, 'Nama')), 'Kelas': teks_(sel_(a.t, a.row, 'Kelas')),
        'Izin orang tua': izin ? 'YA' : 'TIDAK', 'Dicatat oleh': u.nama, 'Waktu': waktu });
    }
    return { ok: true };
  });
}

// Membuka ulang satu isian: baris lama tidak dihapus, hanya ditandai tidak berlaku.
function bukaUlangAngket_(akun, jenis) {
  var tab = ANGKET_TAB[jenis];
  if (!tab || !akun) return { ok: false, error: 'Permintaan tidak dikenal.' };
  return denganKunci_(function () { return { ok: true, dibatalkan: batalkan_(tab, akun) }; });
}

function aturAngket_(wajibOrtu) {
  PropertiesService.getScriptProperties().setProperty('ANGKET_WAJIB_ORTU', wajibOrtu ? 'YA' : 'TIDAK');
  return { ok: true, wajibOrtu: wajibOrtu_() };
}

/* =====================================================================
   ADMINISTRASI BK: poin pelanggaran (menempel pada Laporan kejadian),
   mutasi siswa, dan rencana anggaran BK.
   ===================================================================== */
var KATALOG_TAB = 'KatalogPoin', MUTASI_TAB = 'MutasiSiswa', ANGGARAN_TAB = 'AnggaranBK';
// Daftar butir pelanggaran tata tertib SMP Labschool Ciracas (Lampiran Jenis Pelanggaran, Bentuk Sanksi,
// Kategori & Poin; file "Daftar Pelanggaran Siswa dengan Poin", Des 2026). Dipakai untuk mengisi tab KatalogPoin
// bila kosong, atau lewat pasangKatalogPoinBaru(). Setelah itu yang dipakai web adalah isi tab KatalogPoin.
// Kolom: kode, kelompok, pelanggaran, poin, aspek, kategori, bentuk sanksi, keterangan, pembinaan/tindak lanjut.
var KATALOG_AWAL = [["A1", "Kerapian & Penampilan", "Atribut seragam tidak lengkap/tidak rapi: baju tidak dimasukkan, tanpa ikat pinggang/dasi, kaos kaki atau kerudung tidak sesuai jadwal hari, sepatu tidak sesuai ketentuan.", 2, "Kerapihan", "Ringan", "Merapikan saat itu juga; boleh mengikuti pelajaran setelah rapi.", "Dicek saat gerbang pagi dan di kelas. Pelanggaran ke-3 dalam satu semester naik ke kategori Sedang (5 poin) dan wajib mengganti/melengkapi atribut. (Draft lama No. 1)", "Teguran empatik secara pribadi (tidak di depan umum). Pelanggaran ke-3: walas menghubungi orang tua dan BK menggali kendala (mis. ketersediaan seragam). (PJ: Guru/Guru piket, Walas)"], ["A2", "Kerapian & Penampilan", "Memakai pakaian ketat, pendek, atau tembus pandang yang tidak sesuai norma kesopanan sekolah.", 3, "Kerapihan", "Ringan", "Mengganti/memakai pakaian pinjaman sekolah sebelum masuk kelas.", "Sekolah menyiapkan pakaian pinjaman di ruang kesiswaan. Pelanggaran ke-3 wajib mengganti dengan pakaian yang sesuai ketentuan. (Draft lama No. 2)", "Refleksi tertulis singkat tentang etika berpakaian dan citra diri pelajar. Berulang: komunikasi walas dengan orang tua. (PJ: Guru piket, Walas)"], ["A3", "Kerapian & Penampilan", "Seragam olahraga tidak sesuai ketentuan saat PJOK atau lari Jumat.", 2, "Kerapihan", "Ringan", "Mengikuti tugas alternatif PJOK yang tetap aktif (bukan hanya menonton) sampai atribut lengkap.", "Berlaku saat pelajaran PJOK dan lari Jumat. Siswa yang sakit wajib berdasarkan laporan perawat poli klinik sekolah. (Draft lama No. 3 + No. 25 (digabung))", "Dialog singkat dengan guru PJOK; berulang: walas mengingatkan orang tua untuk menyiapkan perlengkapan. (PJ: Guru PJOK, Walas)"], ["A4", "Kerapian & Penampilan", "Atribut upacara tidak lengkap (topi, dasi, ikat pinggang, dll.).", 2, "Kerapihan", "Ringan", "Ikut upacara di barisan yang ditentukan petugas; melengkapi atribut di hari berikutnya.", "Dicek sebelum upacara dimulai. Pelanggaran ke-3 naik ke kategori Sedang. (Draft lama No. 4 + No. 23 (digabung))", "Teguran lisan; berulang: diminta menjadi petugas persiapan upacara berikutnya. (PJ: Guru piket, Walas)"], ["A5", "Kerapian & Penampilan", "Memakai jaket/sweater/hoodie (termasuk jaket angkatan) atau topi non-sekolah selama jam pelajaran tanpa izin dan mengabaikan teguran.", 1, "Kerapihan", "Ringan", "Barang dititipkan ke wali kelas sampai jam pelajaran usai.", "Dikecualikan bila sakit atau kondisi kesehatan tertentu yang sudah diinformasikan ke walas. (Draft lama No. 5 + 6 + 7 (digabung))", "Teguran lisan. Kecuali alasan kesehatan yang disampaikan ke walas. (PJ: Guru mapel)"], ["A6", "Kerapian & Penampilan", "Tidak memakai alas kaki saat menuju tempat ibadah.", 1, "Kerapihan", "Ringan", "Kembali memakai alas kaki.", "Berlaku di area menuju dan di dalam masjid/tempat ibadah. (Draft lama No. 8)", "Pengingat lisan tentang kebersihan dan keselamatan. (PJ: Guru piket/Guru PAI)"], ["A7", "Kerapian & Penampilan", "Rambut tidak sesuai ketentuan (putra: panjang/gondrong/model ekstrem; putri: tidak rapi sesuai ketentuan).", 2, "Kerapihan", "Ringan", "Diberi tenggat 3 hari sekolah untuk merapikan.", "Tenggat 3 hari sekolah. Bila lewat tenggat, poin dikenakan dan orang tua dihubungi. (Draft lama No. 9)", "Jika lewat tenggat: walas menghubungi orang tua; poin dikenakan lagi. (PJ: Walas, Kesiswaan)"], ["A8", "Kerapian & Penampilan", "Rambut diwarnai/dicat, kuku dicat atau panjang, tato temporer.", 3, "Kerapihan", "Ringan", "Diberi tenggat 3 hari sekolah untuk mengembalikan sesuai ketentuan.", "Tenggat 3 hari sekolah untuk mengembalikan sesuai ketentuan. Pelanggaran ke-2 naik ke kategori Sedang. (Draft lama No. 10)", "Komunikasi walas dengan orang tua; berulang: naik ke kategori Sedang. (PJ: Walas, Kesiswaan)"], ["A9", "Kerapian & Penampilan", "Berhias atau memakai perhiasan/aksesori secara berlebihan.", 2, "Kerapihan", "Ringan", "Melepas/membersihkan; barang dititipkan ke walas.", "Aksesori dititipkan ke walas dan dapat diambil saat pulang. Sekolah tidak bertanggung jawab atas kehilangan barang berharga. (Draft lama No. 71)", "Teguran lisan dan dialog tentang kesederhanaan. (PJ: Guru, Walas)"], ["B1", "Kehadiran & Ketepatan Waktu", "Terlambat datang 1–10 menit.", 1, "Kerajinan", "Ringan", "Lapor ke guru piket, mendapat kartu izin masuk kelas, langsung masuk kelas.", "Batas waktu mengacu pada bel masuk. Siswa tetap boleh masuk kelas setelah lapor guru piket. (Draft lama No. 11)", "Tidak dikeluarkan dari pembelajaran. Siswa mengejar materi yang tertinggal. (PJ: Guru piket)"], ["B2", "Kehadiran & Ketepatan Waktu", "Terlambat datang 11–15 menit.", 2, "Kerajinan", "Ringan", "Lapor ke guru piket; refleksi singkat (penyebab & rencana) sebelum masuk kelas.", "Siswa tetap mengikuti pembelajaran setelah lapor guru piket dan menulis refleksi singkat. (Draft lama No. 12)", "Walas memantau pola keterlambatan. (PJ: Guru piket, Walas)"], ["B3", "Kehadiran & Ketepatan Waktu", "Terlambat datang lebih dari 15 menit.", 3, "Kerajinan", "Ringan", "Lapor ke guru piket; refleksi tertulis; masuk kelas dan mengejar materi.", "Siswa tetap mengikuti pembelajaran. Walas menghubungi orang tua bila tidak ada alasan yang jelas. (Draft lama No. 13)", "Walas menghubungi orang tua bila tanpa alasan jelas. (PJ: Guru piket, Walas)"], ["B4", "Kehadiran & Ketepatan Waktu", "Terlambat datang 3 kali atau lebih dalam satu bulan.", 5, "Kerajinan", "Sedang", "Konferensi siswa–walas–orang tua.", "Dihitung per bulan berjalan; poin ini ditambahkan di luar poin keterlambatan harian. (Butir baru)", "Menyusun rencana ketepatan waktu bersama orang tua; dipantau 2 minggu. (PJ: Walas, BK)"], ["B5", "Kehadiran & Ketepatan Waktu", "Terlambat masuk kelas setelah istirahat/pergantian jam lebih dari 5 menit tanpa alasan.", 2, "Kerajinan", "Ringan", "Dicatat guru mapel; mengejar materi yang tertinggal.", "Batas toleransi 5 menit setelah bel pergantian jam/istirahat. (Draft lama No. 17 (draft belum ada kode/poin)). Jika lebih dari 10 menit, siswa melakukan pembelajaran di luar kelas selama 1 jam pelajaran", "Teguran lisan; berulang: dilaporkan ke walas. (PJ: Guru mapel)"], ["B6", "Kehadiran & Ketepatan Waktu", "Tidak hadir tanpa keterangan (alpa).", 5, "Kerajinan", "Sedang", "Walas menghubungi orang tua di hari yang sama.", "Izin sakit/keperluan keluarga wajib diinformasikan orang tua ke walas paling lambat pukul 08.00 di hari yang sama. (Butir baru)", "Mengejar materi dan tugas yang tertinggal; BK menggali penyebab bila berulang. (PJ: Walas, BK)"], ["B7", "Kehadiran & Ketepatan Waktu", "Bolos sekolah (berangkat dari rumah tetapi tidak sampai sekolah) atau pulang sebelum waktunya tanpa izin.", 10, "Kerajinan", "Sedang", "Pemanggilan orang tua.", "Dihitung sejak siswa tidak berada di sekolah tanpa izin walas/guru piket. Pelanggaran ke-2 naik ke kategori Berat. (Draft lama No. 19 (poin dinaikkan 5→10))", "Konseling BK; kontrak kehadiran; mengganti tugas/materi yang terlewat. (PJ: Walas, BK, Kesiswaan)"], ["B8", "Kehadiran & Ketepatan Waktu", "Tidak mengikuti jam pelajaran tertentu/berada di luar kelas tanpa izin (bolos jam pelajaran).", 5, "Kerajinan", "Sedang", "Kembali ke kelas; mengerjakan tugas pengganti materi yang terlewat.", "Berlaku untuk setiap jam pelajaran yang ditinggalkan tanpa izin guru mapel. (Draft lama No. 16)", "Dialog dengan guru mapel; berulang: konseling BK. (PJ: Guru mapel, Walas)"], ["B9", "Kehadiran & Ketepatan Waktu", "Keluar kelas saat pelajaran tanpa izin dan tanpa membawa KILAS.", 2, "Kerajinan", "Ringan", "Kembali ke kelas.", "KILAS diambil dari guru mapel yang sedang mengajar. (Draft lama No. 18)", "Teguran lisan; berulang: dilaporkan ke walas. (PJ: Guru mapel)"], ["B10", "Kehadiran & Ketepatan Waktu", "Keluar lingkungan sekolah saat jam sekolah tanpa izin.", 10, "Kerajinan", "Sedang", "Dijemput/dikembalikan ke sekolah; orang tua diberi tahu hari itu.", "Izin keluar sekolah hanya sah dengan surat izin dari guru piket/walas dan diketahui orang tua. (Butir baru)", "Konseling BK tentang keselamatan diri; kontrak perilaku. (PJ: Kesiswaan, Walas, Satpam)"], ["B11", "Kehadiran & Ketepatan Waktu", "Melompat pagar sekolah.", 10, "Kerajinan", "Sedang", "Orang tua diberi tahu hari itu.", "Berlaku untuk masuk maupun keluar lingkungan sekolah dengan melompat pagar. (Draft lama No. 69 (poin dinaikkan 4→10))", "Konseling BK; refleksi tentang risiko keselamatan. (PJ: Kesiswaan, BK)"], ["B12", "Kehadiran & Ketepatan Waktu", "Berada di sekolah pukul 17.30–18.00 WIB tanpa kegiatan resmi.", 1, "Kerajinan", "Ringan", "Lapor ke satpam/guru piket; orang tua dihubungi.", "Tidak berlaku bagi siswa yang mengikuti ekskul/kegiatan resmi sekolah sesuai jadwal. (Draft lama No. 14)", "Pengingat lisan dari walas. (PJ: Satpam, Guru piket, Walas)"], ["B13", "Kehadiran & Ketepatan Waktu", "Berada di sekolah lewat pukul 18.00 WIB tanpa kegiatan resmi.", 2, "Kerajinan", "Ringan", "Lapor ke satpam/guru piket; orang tua dihubungi untuk menjemput.", "Tidak berlaku bagi siswa yang mengikuti ekskul/kegiatan resmi sekolah sesuai jadwal. Berulang 3 kali naik ke kategori Sedang. (Draft lama No. 15)", "Walas berdiskusi dengan orang tua tentang pola penjemputan. (PJ: Satpam, Guru piket, Walas)"], ["C1", "Kegiatan Wajib Sekolah", "Tidak mengikuti upacara bendera tanpa keterangan jelas/izin walas.", 2, "Kerajinan", "Ringan", "Dicatat petugas upacara/guru piket dan Membuat poster manual terkait nasionalisme", "Bila melakukan pelanggaran 2x akan diminta membuat poster, 3x tercatat dalam catatan kejadian.", "Refleksi singkat makna upacara; berulang: menjadi petugas upacara berikutnya. (PJ: Guru piket, Walas)"], ["C2", "Kegiatan Wajib Sekolah", "Tidak tertib saat upacara (berbicara, bercanda, mengganggu barisan).", 2, "Kerajinan", "Ringan", "Ditegur dan dipindahkan barisan oleh petugas.", "Dicatat oleh guru piket/petugas upacara. (Draft lama No. 23)", "Berulang: menjadi petugas pengatur barisan pada upacara berikutnya. (PJ: Guru piket)"], ["C3", "Kegiatan Wajib Sekolah", "Tidak mengikuti olahraga Jumat tanpa izin.", 2, "Kerajinan", "Ringan", "Dicatat guru PJOK/piket.", "Siswa yang berhalangan wajib membawa surat keterangan dari orang tua/dokter. (Draft lama No. 24)", "Mengganti kegiatan olahraga di jadwal yang ditentukan guru PJOK. (PJ: Guru PJOK)"], ["C4", "Kegiatan Wajib Sekolah", "Tidak tertib saat olahraga Jumat (terlambat, keluar dari rute).", 2, "Kerajinan", "Ringan", "Ditegur; kembali ke rute yang ditentukan.", "Rute dan waktu mengacu pada ketentuan guru PJOK. (Draft lama No. 25)", "Berulang: membantu panitia/guru PJOK pada kegiatan berikutnya. (PJ: Guru PJOK)"], ["C5", "Kegiatan Wajib Sekolah", "Tidak melaksanakan piket harian kelas tanpa keterangan.", 2, "Kerajinan", "Ringan", "Menjalankan piket selama 3 hari berturut-turut", "Jadwal piket mengacu pada kesepakatan kelas yang dibuat bersama walas. (Draft lama No. 21)", "Kesepakatan kelas dibahas ulang bersama walas. (PJ: Walas)"], ["C6", "Kegiatan Wajib Sekolah", "Tidak mengikuti kegiatan wajib sekolah (kokurikuler/P5) tanpa izin.", 5, "Kerajinan", "Sedang", "Walas menghubungi orang tua.", "Izin wajib diajukan orang tua ke walas sebelum kegiatan berlangsung. (Butir baru)", "Mengerjakan tugas pengganti sesuai capaian kegiatan. (PJ: Walas, Penanggung jawab kegiatan)"], ["D1", "Ibadah & Karakter Religius", "Tidak mengikuti kegiatan keagamaan terjadwal yang diselenggarakan sekolah tanpa alasan.", 2, "Kerajinan", "Ringan", "Dicatat guru agama/guru piket.", "Berlaku untuk kegiatan keagamaan sesuai agama masing-masing siswa. (Draft lama No. 26)", "Dialog dengan guru agama; berulang: komunikasi dengan orang tua. (PJ: Guru agama, Walas)"], ["D2", "Ibadah & Karakter Religius", "Dengan sengaja tidak mengikuti salat Zuhur berjamaah (bagi siswa Muslim).", 3, "Kerajinan", "Ringan", "Melaksanakan salat dengan pendampingan guru PAI.", "Dikecualikan bagi siswi yang sedang berhalangan dan siswa yang sedang sakit. Pelanggaran ke-3 naik ke kategori Sedang (5 poin). (Draft lama No. 27 (poin disesuaikan 5→3 + eskalasi))", "Mentoring ibadah oleh guru PAI; pelanggaran ke-3 naik ke kategori Sedang (5). (PJ: Guru PAI, Walas)"], ["D3", "Ibadah & Karakter Religius", "Tidak membawa kitab suci/perlengkapan ibadah pada jadwal ibadah atau tadarus.", 1, "Kerajinan", "Ringan", "Meminjam perlengkapan yang disediakan sekolah.", "Sekolah menyediakan perlengkapan pinjaman terbatas. (Draft lama No. 28)", "Pengingat lisan. (PJ: Guru agama)"], ["D4", "Ibadah & Karakter Religius", "Tidak khidmat saat berdoa di awal/akhir pembelajaran.", 1, "Kerajinan", "Ringan", "Ditegur secara lembut oleh guru.", "Berlaku pada doa awal dan akhir pembelajaran di kelas. (Draft lama No. 32)", "Berulang: diminta memimpin doa kelas pada pertemuan berikutnya. (PJ: Guru mapel)"], ["D5", "Ibadah & Karakter Religius", "Bermain, bercanda, atau mengganggu orang lain saat ibadah berlangsung.", 3, "Kerajinan", "Ringan", "Ditegur dan dipisahkan dari kelompok.", "Berlaku pada seluruh kegiatan ibadah yang diselenggarakan sekolah. (Draft lama No. 33 (rumusan diperjelas))", "Refleksi bersama guru agama tentang adab beribadah. (PJ: Guru agama)"], ["E1", "Pembelajaran & Integritas Akademik", "Membuat kegaduhan atau mengganggu jalannya pembelajaran.", 3, "Perilaku", "Ringan", "Ditegur; dipindahkan tempat duduk bila perlu.", "Guru mapel mencatat; berulang 3 kali dalam satu mapel dilaporkan ke walas. (Draft lama No. 64)", "Dialog dengan guru setelah kelas; berulang: kontrak perilaku kelas bersama walas. (PJ: Guru mapel, Walas)"], ["E2", "Pembelajaran & Integritas Akademik", "Mengerjakan tugas mapel lain atau kegiatan lain yang tidak terkait saat pembelajaran.", 1, "Perilaku", "Ringan", "Barang/tugas disimpan sampai pelajaran usai.", "Barang/tugas dikembalikan setelah pelajaran usai. (Draft lama No. 20 + No. 60 (digabung))", "Teguran lisan. (PJ: Guru mapel)"], ["E3", "Pembelajaran & Integritas Akademik", "Makan atau minum (selain air putih) saat pembelajaran tanpa izin guru.", 2, "Perilaku", "Ringan", "Makanan disimpan sampai jam istirahat.", "Air putih boleh diminum kapan saja. Makan hanya di waktu istirahat atau atas izin guru. (Draft lama No. 65 (poin disesuaikan 5→2, kategori Sedang→Ringan))", "Teguran lisan. (PJ: Guru mapel)"], ["E4", "Pembelajaran & Integritas Akademik", "Tidak mengerjakan/mengumpulkan tugas 3 kali atau lebih pada satu mapel tanpa alasan.", 2, "Perilaku", "Ringan", "Menyelesaikan tugas pada sesi pendampingan yang ditentukan guru.", "Dihitung per mapel dalam satu semester; guru mapel menginformasikan ke walas. (Butir baru)", "Guru menginformasikan ke walas; BK menggali kendala belajar. (PJ: Guru mapel, Walas, BK)"], ["E5", "Pembelajaran & Integritas Akademik", "Menyontek atau bekerja sama secara tidak sah saat asesmen (catatan, HP, teman, dll.).", 15, "Perilaku", "Berat", "Hasil asesmen dibatalkan; mengikuti asesmen ulang dengan bentuk soal berbeda.", "Berlaku untuk asesmen harian, ASTS, AAS, maupun asesmen lainnya. Pemberi dan penerima contekan sama-sama dikenai poin. (Draft lama No. 50 (kategori tetap Berat, poin 8→15))", "Refleksi tentang kejujuran akademik; komunikasi dengan orang tua. (PJ: Guru mapel, Walas, Kurikulum)"], ["E6", "Pembelajaran & Integritas Akademik", "Plagiarisme: menyalin karya orang lain atau menyerahkan hasil AI generatif secara utuh sebagai karya sendiri tanpa izin guru.", 10, "Perilaku", "Sedang", "Tugas tidak dinilai dan wajib dikerjakan ulang.", "Penggunaan AI diperbolehkan bila diizinkan guru dan sumbernya dicantumkan. Pelanggaran ke-2 naik ke kategori Berat. (Butir baru)", "Pembelajaran ulang tentang etika sumber & penggunaan AI; berulang: naik ke Berat. (PJ: Guru mapel, Walas)"], ["E7", "Pembelajaran & Integritas Akademik", "Menggunakan jasa joki atau mengerjakan tugas/ujian orang lain (termasuk berbayar).", 15, "Perilaku", "Berat", "Tugas/asesmen dibatalkan dan diulang; orang tua dipanggil.", "Pengguna dan penyedia jasa joki sama-sama dikenai poin. (Butir baru)", "Konseling BK; berlaku untuk pengguna maupun penyedia jasa. (PJ: Guru mapel, Walas, BK)"], ["E8", "Pembelajaran & Integritas Akademik", "Menyebarkan dan/atau memperjualbelikan soal atau kunci asesmen tanpa persetujuan guru.", 20, "Perilaku", "Berat", "Asesmen terkait dibatalkan; pemanggilan orang tua.", "Termasuk membagikan foto soal melalui media sosial atau grup chat. (Draft lama No. 51 (poin 10→20))", "Konseling BK; sidang kasus oleh Kesiswaan & Kurikulum. (PJ: Kesiswaan, Kurikulum, BK)"], ["E9", "Pembelajaran & Integritas Akademik", "Memalsukan tanda tangan orang tua/guru, surat izin, atau dokumen sekolah.", 20, "Perilaku", "Berat", "Dokumen dinyatakan tidak berlaku; pemanggilan orang tua.", "Berlaku untuk dokumen fisik maupun digital (surat izin, tanda tangan, nilai, dll.). (Butir baru)", "Konseling BK tentang kejujuran dan tanggung jawab. (PJ: Walas, BK, Kesiswaan)"], ["E10", "Pembelajaran & Integritas Akademik", "Berbohong atau membuat keterangan/kesaksian palsu untuk menghindari tanggung jawab.", 5, "Perilaku", "Sedang", "Klarifikasi bersama pihak terkait.", "Poin dapat ditambah bila kebohongan merugikan orang lain. (Draft lama No. 37)", "Restitusi: meminta maaf dan memperbaiki dampak kebohongan; refleksi bersama BK. (PJ: Walas, BK)"], ["E11", "Pembelajaran & Integritas Akademik", "Merayakan ulang tahun dengan cara yang mengotori atau membahayakan (lempar telur/tepung, menyiram, dll.).", 5, "Perilaku", "Sedang", "Membersihkan area yang dikotori bersama.", "Perayaan ulang tahun di kelas hanya dengan izin walas dan tetap menjaga kebersihan. (Draft lama No. 66 (poin 2→5))", "Refleksi bersama walas; dicek apakah ada unsur paksaan/perundungan. (PJ: Walas)"], ["F1", "Gawai & Etika Digital", "Tidak menyimpan HP di storage box yang disediakan.", 2, "Perilaku", "Ringan", "HP disimpan di storage box/meja guru sampai pelajaran usai.", "Storage box disiapkan di setiap kelas; HP diambil kembali saat istirahat/pulang sesuai ketentuan. (Draft lama No. 62)", "Teguran lisan. (PJ: Guru mapel)"], ["F2", "Gawai & Etika Digital", "Menggunakan HP/gawai saat pembelajaran tanpa izin (menerima telepon, chatting, bermain gim, dll.).", 5, "Perilaku", "Sedang", "Gawai disimpan walas dan dikembalikan saat pulang; pelanggaran ke-2 diambil oleh orang tua.", "Penggunaan HP untuk pembelajaran hanya atas instruksi guru.\n- Pelanggaran 1 HP dapat diambil oleh siswa saat jam pulang sekolah\n- Pelanggaran 2 HP disita oleh wali kelas selama 2 hari\n- Pelanggaran 3 HP disita oleh tim kesiswaan selama 3 hari\n- Pelanggaran lebih dari 3 kali HP disimpan oleh wakil kepala sekolah bidang kesiswaan dan diambil oleh orang tua\n(Draft lama No. 61 + No. 63 (digabung))", "Kesepakatan penggunaan gawai ditandatangani siswa & orang tua. (PJ: Guru mapel, Walas)"], ["F3", "Gawai & Etika Digital", "Mengakses situs/konten tidak pantas (non-pornografi) atau gim daring menggunakan jaringan/perangkat sekolah.", 5, "Perilaku", "Sedang", "Akses jaringan sekolah dibatasi sementara.", "Jaringan dan perangkat sekolah hanya untuk keperluan pembelajaran. (Butir baru)", "Edukasi kewargaan digital bersama guru TIK/BK. (PJ: Guru TIK, Walas)"], ["F4", "Gawai & Etika Digital", "Memotret/merekam warga sekolah tanpa izin dan/atau menyebarkannya.", 10, "Perilaku", "Sedang", "Konten wajib dihapus dari semua tempat yang diunggah.", "Termasuk merekam guru/teman tanpa izin dan mengunggahnya ke media sosial atau grup chat. (Butir baru)", "Restitusi: meminta maaf kepada pihak yang direkam; edukasi privasi digital. (PJ: Walas, BK, Kesiswaan)"], ["F5", "Gawai & Etika Digital", "Mengunggah konten yang menghina atau mencemarkan nama baik warga sekolah/sekolah di media sosial.", 15, "Perilaku", "Berat", "Konten wajib dihapus; pemanggilan orang tua.", "Berlaku untuk akun pribadi maupun akun anonim; konten wajib dihapus maksimal 1x24 jam. (Butir baru)", "Restitusi: permintaan maaf secara terbuka sesuai kesepakatan dengan korban; konseling BK. (PJ: Kesiswaan, BK)"], ["F6", "Gawai & Etika Digital", "Membuat akun palsu, menyamar, meretas, atau mengakses akun/perangkat orang lain tanpa izin.", 15, "Perilaku", "Berat", "Akun dinonaktifkan/dihapus; pemanggilan orang tua.", "Termasuk membuat akun atas nama teman/guru/sekolah tanpa izin. (Butir baru)", "Konseling BK; edukasi etika dan hukum digital (UU ITE). (PJ: Kesiswaan, Guru TIK, BK)"], ["G1", "Etika & Sikap Sosial", "Berkata kasar/kotor atau memaki (tidak ditujukan untuk merendahkan orang tertentu).", 3, "Perilaku", "Ringan", "Ditegur langsung.", "Pelanggaran ke-3 naik ke kategori Sedang. (Butir baru)", "Refleksi bersama guru tentang bahasa santun; berulang: naik ke kategori Sedang. (PJ: Guru, Walas)"], ["G2", "Etika & Sikap Sosial", "Menghina atau merendahkan orang lain dengan kata-kata kasar.", 7, "Perilaku", "Sedang", "Klarifikasi dengan pihak yang dirugikan.", "Bila dilakukan berulang kepada orang yang sama, diproses sebagai perundungan (H3). (Draft lama No. 35 (kategori Berat→Sedang agar konsisten))", "Restitusi: meminta maaf dan memperbaiki hubungan (dimediasi walas/BK); berulang → diproses sebagai perundungan. (PJ: Walas, BK)"], ["G3", "Etika & Sikap Sosial", "Bersikap tidak hormat, melawan, atau membantah guru/tenaga kependidikan dengan cara tidak santun.", 5, "Perilaku", "Sedang", "Dialog pribadi dengan guru terkait setelah emosi reda.", "Ditangani dengan dialog setelah situasi tenang; tidak dilakukan di depan kelas. (Draft lama No. 34 (sebagian))", "Restitusi: meminta maaf; BK membantu pengelolaan emosi bila berulang. (PJ: Guru, Walas, BK)"], ["G4", "Etika & Sikap Sosial", "Membentuk kelompok/geng eksklusif yang mengucilkan atau menekan siswa lain.", 10, "Perilaku", "Sedang", "Dialog kelompok bersama walas/BK.", "Dipantau walas dan BK terhadap kemungkinan perundungan. (Draft lama No. 43 (poin 4→10))", "Kegiatan kolaborasi lintas kelompok; dipantau terhadap unsur perundungan. (PJ: Walas, BK)"], ["G5", "Etika & Sikap Sosial", "Menunjukkan kemesraan atau kontak fisik berlebihan dengan lawan jenis (pacaran) di lingkungan sekolah.", 10, "Perilaku", "Sedang", "Ditegur dan dipisahkan.", "Mengabaikan teguran lebih dari 1 kali → pemanggilan orang tua. (Draft lama No. 44)", "Konseling BK tentang relasi sehat; mengabaikan teguran lebih dari 1 kali → pemanggilan orang tua. (PJ: Walas, BK)"], ["G6", "Etika & Sikap Sosial", "Berjualan atau memperjualbelikan barang di sekolah tanpa izin.", 2, "Perilaku", "Ringan", "Barang dititipkan ke walas dan dikembalikan ke orang tua.", "Kegiatan jual-beli hanya diperbolehkan dalam program kewirausahaan resmi sekolah. (Butir baru)", "Diarahkan ke kegiatan kewirausahaan resmi sekolah bila berminat. (PJ: Walas, Kesiswaan)"], ["G7", "Etika & Sikap Sosial", "Mengemudikan sendiri kendaraan bermotor ke sekolah.", 10, "Perilaku", "Sedang", "Orang tua dihubungi hari itu; kendaraan dijemput orang tua.", "Siswa SMP belum cukup umur untuk memiliki SIM. Berlaku juga bila kendaraan diparkir di sekitar sekolah. (Draft lama No. 70 (poin 6→10))", "Surat pernyataan orang tua; edukasi keselamatan berlalu lintas (belum cukup umur untuk SIM). (PJ: Kesiswaan, Walas)"], ["H1", "Perundungan, Kekerasan & Diskriminasi", "Bercanda/bermain fisik yang membahayakan sehingga orang lain cedera.", 15, "Perilaku", "Berat", "Penanganan korban terlebih dahulu; orang tua kedua pihak diberi tahu.", "Poin dapat ditambah sesuai tingkat cedera korban. (Draft lama No. 67)", "Restitusi: meminta maaf dan bertanggung jawab atas dampak; refleksi keselamatan bersama BK. (PJ: Walas, BK, UKS)"], ["H2", "Perundungan, Kekerasan & Diskriminasi", "Mengancam atau mengintimidasi orang lain (lisan, tulisan, atau daring).", 15, "Perilaku", "Berat", "Pengamanan korban; pemanggilan orang tua.", "Termasuk ancaman melalui chat, media sosial, atau surat. Berulang → diproses sebagai perundungan. (Draft lama No. 42 (poin 5→15) + No. 34)", "Konseling BK; mediasi bila korban bersedia. Bila berulang → diproses sebagai perundungan oleh TPPK. (PJ: BK, Kesiswaan, TPPK)"], ["H3", "Perundungan, Kekerasan & Diskriminasi", "Melakukan perundungan (fisik, verbal, sosial, atau siber) secara berulang.", 30, "Perilaku", "Sangat Berat", "Dilaporkan ke TPPK; pelindungan dan pendampingan korban; pemanggilan orang tua pelaku.", "Mengacu pada Permendikbudristek 46/2023: kekerasan fisik/psikis yang dilakukan berulang karena ketimpangan relasi kuasa. Ditangani TPPK. (Draft lama No. 34 + No. 42 (dipertegas sesuai PPKSP))", "Program pemulihan sesuai keputusan TPPK & sidang dewan guru; tahap sanksi ditentukan sidang tanpa menunggu akumulasi poin. (PJ: TPPK, Kesiswaan, BK, Kepala Sekolah)"], ["H4", "Perundungan, Kekerasan & Diskriminasi", "Ujaran atau tindakan diskriminatif/intoleran berbasis SARA, kondisi fisik, atau disabilitas.", 25, "Perilaku", "Berat", "Dilaporkan ke TPPK; pemanggilan orang tua.", "Mengacu pada Permendikbudristek 46/2023 tentang diskriminasi dan intoleransi. Ditangani TPPK. (Draft lama No. 36 (poin 8→25))", "Restitusi kepada korban; pembinaan toleransi & keberagaman bersama BK/guru agama. (PJ: TPPK, BK, Kesiswaan)"], ["H5", "Perundungan, Kekerasan & Diskriminasi", "Melakukan pemalakan/pemerasan terhadap siswa lain.", 25, "Perilaku", "Berat", "Barang/uang dikembalikan; pemanggilan orang tua.", "Uang/barang wajib dikembalikan kepada korban. (Butir baru)", "Konseling BK; dipantau TPPK. (PJ: Kesiswaan, BK, TPPK)"], ["H6", "Perundungan, Kekerasan & Diskriminasi", "Perpeloncoan atau penyalahgunaan senioritas (memaksa, menyuruh, atau mempermalukan adik kelas).", 25, "Perilaku", "Berat", "Kegiatan dihentikan; pemanggilan orang tua.", "Berlaku dalam kegiatan MPLS, OSIS/MPK, ekskul, maupun kegiatan informal. (Butir baru)", "Restitusi kepada korban; peran kepemimpinan (OSIS/MPK/ekskul) dapat ditinjau ulang. (PJ: Kesiswaan, Pembina OSIS, BK, TPPK)"], ["H7", "Perundungan, Kekerasan & Diskriminasi", "Menjadi provokator perkelahian atau permusuhan.", 20, "Perilaku", "Berat", "Pemanggilan orang tua.", "Termasuk memprovokasi melalui media sosial atau grup chat. (Draft lama No. 47 (poin 10→20))", "Konseling BK; mediasi pihak yang berkonflik. (PJ: Kesiswaan, BK)"], ["H8", "Perundungan, Kekerasan & Diskriminasi", "Berkelahi dengan sesama siswa.", 25, "Perilaku", "Berat", "Dipisahkan; penanganan cedera; pemanggilan orang tua kedua pihak.", "Kedua pihak yang berkelahi dikenai poin; poin dapat dibedakan setelah klarifikasi. (Draft lama No. 48 (poin 10→25))", "Mediasi restoratif; konseling pengelolaan emosi; dipantau TPPK. (PJ: Kesiswaan, BK, TPPK)"], ["H9", "Perundungan, Kekerasan & Diskriminasi", "Berkelahi dengan siswa sekolah lain atau terlibat tawuran.", 50, "Perilaku", "Sangat Berat", "Pemanggilan orang tua; koordinasi dengan sekolah terkait dan, bila perlu, pihak berwajib.", "Diproses langsung melalui sidang dewan guru tanpa menunggu akumulasi poin. (Draft lama No. 49 (poin 15→50))", "Sidang dewan guru; pembinaan khusus bersama orang tua. (PJ: Kepala Sekolah, Kesiswaan, TPPK)"], ["H10", "Perundungan, Kekerasan & Diskriminasi", "Membawa senjata tajam, senjata api, atau benda berbahaya (termasuk petasan/bahan peledak).", 50, "Perilaku", "Sangat Berat", "Barang disita dan diserahkan ke orang tua/pihak berwajib; pemanggilan orang tua.", "Diproses langsung melalui sidang dewan guru tanpa menunggu akumulasi poin. (Draft lama No. 45 (poin 15→50))", "Sidang dewan guru; konseling BK. (PJ: Kepala Sekolah, Kesiswaan)"], ["H11", "Perundungan, Kekerasan & Diskriminasi", "Mengancam atau melukai orang lain dengan senjata/benda berbahaya.", 50, "Perilaku", "Sangat Berat", "Penanganan korban; pemanggilan orang tua; koordinasi dengan pihak berwajib.", "Diproses langsung melalui sidang dewan guru; dapat berujung dikembalikan kepada orang tua.", "Sidang dewan guru; dapat berujung dikembalikan kepada orang tua. (PJ: Kepala Sekolah, Kesiswaan, TPPK)"], ["H12", "Perundungan, Kekerasan & Diskriminasi", "Mencuri barang milik orang lain atau sekolah.", 30, "Perilaku", "Berat", "Barang dikembalikan/diganti; pemanggilan orang tua.", "Barang wajib dikembalikan atau diganti. Pelanggaran ke-2 naik ke kategori Sangat Berat. (Draft lama No. 38 (poin 15→30))", "Restitusi kepada korban; konseling BK untuk menggali penyebab. (PJ: Kesiswaan, BK)"], ["I1", "Kesusilaan", "Mengucapkan, menuliskan, atau menyebarkan kata/gambar tidak senonoh.", 20, "Perilaku", "Berat", "Konten dihapus; pemanggilan orang tua.", "Berlaku untuk ucapan, tulisan, maupun unggahan digital. (Draft lama No. 39)", "Konseling BK; berulang atau ditujukan pada orang tertentu → diproses sebagai kekerasan seksual. (PJ: BK, Kesiswaan)"], ["I2", "Kesusilaan", "Membawa, menyimpan, menonton, atau menyebarkan konten pornografi (cetak maupun digital).", 30, "Perilaku", "Berat", "Konten/perangkat diamankan dan diserahkan ke orang tua.", "Perangkat diserahkan langsung kepada orang tua. (Draft lama No. 40 + No. 41 (digabung, poin 15→30))", "Konseling BK; edukasi kesehatan reproduksi & literasi digital. (PJ: Kesiswaan, BK)"], ["I3", "Kesusilaan", "Kekerasan seksual dalam bentuk apa pun (pelecehan verbal, nonverbal, fisik, atau daring; mengintip; menyentuh tanpa persetujuan; mengirim konten seksual).", 75, "Perilaku", "Sangat Berat", "Dilaporkan ke TPPK; pelindungan dan pemulihan korban diutamakan; pemanggilan orang tua.", "Mengacu pada Permendikbudristek 46/2023. Identitas korban dirahasiakan; diproses langsung oleh TPPK dan sidang dewan guru. (Butir baru)", "Penanganan sesuai Permendikbudristek 46/2023; sidang dewan guru. (PJ: TPPK, Kepala Sekolah, BK)"], ["J1", "Rokok, Miras, NAPZA & Judi", "Membawa dan/atau mengisap rokok/vape di lingkungan sekolah atau saat berseragam.", 25, "Perilaku", "Berat", "Barang disita; pemanggilan orang tua.", "Berlaku di lingkungan sekolah, kegiatan sekolah, dan saat berseragam di luar sekolah. (Draft lama No. 53 (poin 15→25))", "Konseling BK; edukasi bahaya rokok bersama UKS/puskesmas. (PJ: Kesiswaan, BK)"], ["J2", "Rokok, Miras, NAPZA & Judi", "Menjual atau mengedarkan rokok/vape.", 30, "Perilaku", "Berat", "Barang disita; pemanggilan orang tua.", "Berlaku di lingkungan sekolah maupun kepada sesama siswa di luar sekolah. (Draft lama No. 55 (sebagian, poin 15→30))", "Sidang kasus; konseling BK. (PJ: Kesiswaan, BK)"], ["J3", "Rokok, Miras, NAPZA & Judi", "Membawa dan/atau meminum minuman keras.", 50, "Perilaku", "Sangat Berat", "Barang disita; pemanggilan orang tua.", "Diproses langsung melalui sidang dewan guru tanpa menunggu akumulasi poin. (Draft lama No. 54 (poin 15→50))", "Sidang dewan guru; rujukan pendampingan bila diperlukan. (PJ: Kepala Sekolah, Kesiswaan, BK)"], ["J4", "Rokok, Miras, NAPZA & Judi", "Membawa dan/atau menggunakan NAPZA, atau menyalahgunakan obat.", 75, "Perilaku", "Sangat Berat", "Pemanggilan orang tua; koordinasi dengan BNN/puskesmas untuk asesmen.", "Diproses langsung melalui sidang dewan guru; sekolah berkoordinasi dengan BNN/puskesmas untuk asesmen. (Draft lama No. 56 (poin 20→75))", "Sidang dewan guru; rehabilitasi/pendampingan sesuai rekomendasi ahli. (PJ: Kepala Sekolah, Kesiswaan, BK)"], ["J5", "Rokok, Miras, NAPZA & Judi", "Mengedarkan NAPZA atau minuman keras.", 100, "Perilaku", "Sangat Berat", "Pemanggilan orang tua; koordinasi dengan pihak berwajib.", "Diproses langsung melalui sidang dewan guru; dikembalikan kepada orang tua. (Draft lama No. 57 + No. 55 (poin 20→100))", "Sidang dewan guru; dikembalikan kepada orang tua. (PJ: Kepala Sekolah)"], ["J6", "Rokok, Miras, NAPZA & Judi", "Membawa kartu/domino atau alat lain untuk berjudi.", 5, "Perilaku", "Sedang", "Barang disita dan diserahkan ke orang tua.", "Barang diserahkan kepada orang tua. (Draft lama No. 58 (poin 6→5))", "Teguran dan edukasi singkat. (PJ: Walas, Kesiswaan)"], ["J7", "Rokok, Miras, NAPZA & Judi", "Berjudi atau bertaruh dalam bentuk apa pun, termasuk judi online.", 25, "Perilaku", "Berat", "Pemanggilan orang tua.", "Termasuk judi online, taruhan pertandingan, dan sejenisnya. (Draft lama No. 59 (poin 10→25))", "Konseling BK; edukasi bahaya judi online. (PJ: Kesiswaan, BK)"], ["K1", "Kebersihan, Lingkungan & Sarana", "Membuang sampah tidak pada tempatnya.", 2, "Kebersihan", "Ringan", "Memungut dan membuang sampah dengan benar.", "Pelanggaran ke-3 naik ke kategori Sedang. (Draft lama No. 72)", "Berulang: aksi kebersihan area yang ditentukan walas. (PJ: Guru, Walas)"], ["K2", "Kebersihan, Lingkungan & Sarana", "Menyimpan sisa makanan/minuman, alat makan, atau sampah di laci meja/loker.", 2, "Kebersihan", "Ringan", "Membersihkan laci/loker saat itu juga.", "Dicek berkala oleh walas dan petugas kebersihan kelas. (Draft lama No. 73)", "Pengingat lisan. (PJ: Walas)"], ["K3", "Kebersihan, Lingkungan & Sarana", "Mencoret-coret meja, kursi, tembok, atau fasilitas lain.", 5, "Kebersihan", "Sedang", "Membersihkan/mengecat ulang bagian yang dicoret.", "Wajib membersihkan/memperbaiki bagian yang dicoret. (Draft lama No. 74)", "Restitusi langsung pada objek yang dirusak. (PJ: Walas, Sarpras)"], ["K4", "Kebersihan, Lingkungan & Sarana", "Merusak fasilitas/sarana sekolah dengan sengaja (vandalisme), di dalam maupun di luar sekolah.", 15, "Kebersihan", "Berat", "Mengganti/memperbaiki kerusakan; pemanggilan orang tua.", "Biaya perbaikan/penggantian ditanggung siswa/orang tua. (Draft lama No. 52 + No. 68 (digabung))", "Restitusi; kerja sosial bersama tim sarpras. (PJ: Kesiswaan, Sarpras)"], ["K5", "Kebersihan, Lingkungan & Sarana", "Menghilangkan atau tidak mengembalikan barang pinjaman sekolah.", 5, "Kebersihan", "Sedang", "Mengganti barang yang hilang.", "Wajib mengganti barang dengan jenis dan kualitas yang setara. (Draft lama No. 29)", "Walas memberi tahu orang tua. (PJ: Walas, Sarpras)"], ["K6", "Kebersihan, Lingkungan & Sarana", "Terlambat mengembalikan barang pinjaman sekolah.", 1, "Kebersihan", "Ringan", "Segera mengembalikan.", "Batas waktu pengembalian sesuai ketentuan peminjaman. (Draft lama No. 30 (poin 2→1))", "Pengingat lisan. (PJ: Sarpras/Perpustakaan)"], ["K7", "Kebersihan, Lingkungan & Sarana", "Menghilangkan kunci loker.", 1, "Kebersihan", "Ringan", "Mengganti biaya pembuatan kunci.", "Biaya pembuatan kunci ditanggung siswa. (Draft lama No. 31 (poin 2→1))", "Pengingat lisan. (PJ: Walas, Sarpras)"]];
var KATALOG_KOLOM = ['Kode', 'Kelompok', 'Pelanggaran', 'Poin', 'Aspek', 'Kategori', 'Bentuk sanksi', 'Keterangan', 'Pembinaan/tindak lanjut'];
// Sisa poin dari kuota 100 (Buku Panduan Akademik dan Kesiswaan, hlm. 84).
var POIN_KUOTA = 100;
var POIN_TAHAP = [[0, 'Dikeluarkan'], [30, 'SP 3, skorsing 3 hari, pembinaan dari orang tua'], [50, 'SP 2 dan pemanggilan orang tua'], [70, 'SP 1']];

function tulisKatalog_(sh) {
  var head = SKEMA.KatalogPoin;
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
  var data = KATALOG_AWAL.map(function (x) {
    var o = {}; KATALOG_KOLOM.forEach(function (k, i) { o[k] = x[i]; }); o.Aktif = 'YA';
    return head.map(function (h) { return o[h] === undefined ? '' : o[h]; });
  });
  sh.getRange(2, 1, data.length, head.length).setValues(data);
}

// Jalankan sekali dari editor untuk mengganti isi tab KatalogPoin dengan daftar di atas.
// Poin yang sudah tercatat di Laporan kejadian tidak berubah, karena poinnya disimpan per laporan.
function pasangKatalogPoinBaru() {
  denganKunci_(function () {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(KATALOG_TAB) || ss.insertSheet(KATALOG_TAB);
    sh.clearContents();
    tulisKatalog_(sh);
    sh.setFrozenRows(1);
  });
  Logger.log('KatalogPoin diisi ' + KATALOG_AWAL.length + ' butir.');
}

function katalogPoin_() {
  var t = tabel_(KATALOG_TAB);
  if (!t.rows.length) {
    denganKunci_(function () {
      var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(KATALOG_TAB);
      if (sh.getLastRow() > 1) return;
      tulisKatalog_(sh);
    });
    t = tabel_(KATALOG_TAB);
  }
  var out = [];
  t.rows.forEach(function (r) {
    var kode = teks_(sel_(t, r, 'Kode')), poin = Number(sel_(t, r, 'Poin'));
    if (!kode || !bukanTidak_(sel_(t, r, 'Aktif')) || !(poin >= 0)) return;
    out.push({ kode: kode, kelompok: teks_(sel_(t, r, 'Kelompok')), nama: teks_(sel_(t, r, 'Pelanggaran')), poin: poin,
      aspek: teks_(sel_(t, r, 'Aspek')), kategori: teks_(sel_(t, r, 'Kategori')), sanksi: teks_(sel_(t, r, 'Bentuk sanksi')),
      // catatan asal butir ("Draft lama No. ...", "Butir baru") hanya untuk penyusun, tidak ditampilkan
      keterangan: teks_(sel_(t, r, 'Keterangan')).replace(/\s*\((Draft lama[^)]*\)?|Butir baru)\)/g, '').replace(/\.\./g, '.').trim(),
      tindak: teks_(sel_(t, r, 'Pembinaan/tindak lanjut')) });
  });
  return { ok: true, items: out };
}
function butirPoin_(kode) {
  kode = String(kode || '').trim();
  if (!kode) return null;
  var k = katalogPoin_().items.filter(function (x) { return x.kode === kode; });
  return k.length ? k[0] : null;
}

function rekapPoin_(kelas, dari, sampai) {
  var t = tabel_('LaporanKejadian'), k = normKelas_(kelas), map = {}, kls = {};
  dataSiswa_().forEach(function (s) { if (s.kelas) kls[s.kelas] = 1; });
  t.rows.forEach(function (r) {
    var poin = Number(sel_(t, r, 'Poin')), nama = teks_(sel_(t, r, 'Nama siswa')), kl = teks_(sel_(t, r, 'Kelas'));
    if (!r[0] || !(poin > 0) || !nama) return;
    if (kl) kls[normKelas_(kl)] = 1;
    var tg = tglKey_(sel_(t, r, 'Tanggal kejadian'));
    if ((k && normKelas_(kl) !== k) || (dari && tg < dari) || (sampai && tg > sampai)) return;
    var key = norm_(nama) + '|' + normKelas_(kl), o = map[key] || (map[key] = { nama: nama, kelas: normKelas_(kl), total: 0, catatan: [] });
    o.total += poin;
    o.catatan.push({ id: teks_(r[0]), tanggal: tg, kode: teks_(sel_(t, r, 'Kode pelanggaran')), poin: poin, uraian: teks_(sel_(t, r, 'Deskripsi kejadian')).slice(0, 200) });
  });
  var out = Object.keys(map).map(function (x) { return map[x]; });
  out.forEach(function (o) {
    o.catatan.sort(function (a, b) { return a.tanggal < b.tanggal ? 1 : -1; });
    o.sisa = POIN_KUOTA - o.total;
    o.tahap = '';
    POIN_TAHAP.some(function (t) { if (o.sisa <= t[0]) { o.tahap = t[1]; return true; } return false; });
  });
  out.sort(function (a, b) { return b.total - a.total || (a.nama < b.nama ? -1 : 1); });
  var urut = Object.keys(kls).sort(function (x, y) { return (parseInt(x, 10) - parseInt(y, 10)) || (x < y ? -1 : x > y ? 1 : 0); });
  return { ok: true, kelas: urut, items: out, kuota: POIN_KUOTA, tahap: POIN_TAHAP };
}

function hapusBarisId_(tab, id, pesan) {
  return denganKunci_(function () {
    var t = tabel_(tab);
    for (var r = 0; r < t.rows.length; r++) {
      if (id && String(t.rows[r][0]).toUpperCase() === String(id).toUpperCase()) { t.sh.deleteRow(r + 2); return { ok: true }; }
    }
    return { ok: false, error: pesan };
  });
}

var MUTASI_JENIS = ['Masuk', 'Keluar'];
function simpanMutasi_(u, d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.tanggal || ''))) return { ok: false, error: 'Isi tanggal mutasi.' };
  if (MUTASI_JENIS.indexOf(d.jenis) < 0) return { ok: false, error: 'Pilih jenis mutasi.' };
  if (wajib_(d, ['nama', 'kelas'])) return { ok: false, error: 'Isi nama dan kelas siswa.' };
  var id = tulisBaris_(MUTASI_TAB, { 'Tanggal': d.tanggal, 'Jenis': d.jenis, 'Nama': clean_(d.nama).slice(0, 120), 'Kelas': normKelas_(d.kelas),
    'Sekolah asal/tujuan': clean_(d.sekolah).slice(0, 200), 'Alasan': clean_(d.alasan), 'Nomor surat': clean_(d.surat).slice(0, 120), 'Diinput oleh': u.nama }, 'MT');
  return { ok: true, id: id };
}
function daftarMutasi_() {
  var t = tabel_(MUTASI_TAB), out = [];
  t.rows.forEach(function (r) {
    if (!r[0]) return;
    out.push({ id: teks_(r[0]), tanggal: tglKey_(sel_(t, r, 'Tanggal')), jenis: teks_(sel_(t, r, 'Jenis')), nama: teks_(sel_(t, r, 'Nama')), kelas: teks_(sel_(t, r, 'Kelas')),
      sekolah: teks_(sel_(t, r, 'Sekolah asal/tujuan')), alasan: teks_(sel_(t, r, 'Alasan')), surat: teks_(sel_(t, r, 'Nomor surat')), oleh: teks_(sel_(t, r, 'Diinput oleh')) });
  });
  out.sort(function (a, b) { return a.tanggal < b.tanggal ? 1 : a.tanggal > b.tanggal ? -1 : 0; });
  return { ok: true, items: out.slice(0, 500) };
}

function simpanAnggaran_(u, d) {
  var harga = Number(d.harga), jumlah = Number(d.jumlah), ta = String(d.tahun || '').trim();
  if (!/^\d{4}\/\d{4}$/.test(ta)) return { ok: false, error: 'Tulis tahun ajaran seperti 2026/2027.' };
  if (wajib_(d, ['kebutuhan'])) return { ok: false, error: 'Isi nama kebutuhan.' };
  if (!(harga >= 0) || !(jumlah > 0) || harga > 1e10 || jumlah > 1e6) return { ok: false, error: 'Harga satuan dan jumlah harus berupa angka.' };
  var id = tulisBaris_(ANGGARAN_TAB, { 'Tahun ajaran': ta, 'Kebutuhan': clean_(d.kebutuhan).slice(0, 200), 'Harga satuan': harga, 'Jumlah': jumlah,
    'Satuan': clean_(d.satuan).slice(0, 40), 'Total': harga * jumlah, 'Keterangan': clean_(d.ket), 'Diinput oleh': u.nama }, 'AG');
  return { ok: true, id: id };
}
function daftarAnggaran_() {
  var t = tabel_(ANGGARAN_TAB), out = [];
  t.rows.forEach(function (r) {
    if (!r[0]) return;
    var h = Number(sel_(t, r, 'Harga satuan')) || 0, j = Number(sel_(t, r, 'Jumlah')) || 0;
    out.push({ id: teks_(r[0]), tahun: teks_(sel_(t, r, 'Tahun ajaran')).replace(/^'/, ''), kebutuhan: teks_(sel_(t, r, 'Kebutuhan')), harga: h, jumlah: j,
      satuan: teks_(sel_(t, r, 'Satuan')), total: h * j, ket: teks_(sel_(t, r, 'Keterangan')) });
  });
  return { ok: true, items: out };
}

/* =====================================================================
   RUANG GURU BK: data siswa lengkap dan dasbor ringkasan.
   NISN dan data diri hanya dikirim ke sesi guru BK (guruApi_). Portal siswa
   dan wali kelas tidak pernah menerima kolom ini.
   ===================================================================== */
function idxKolom_(t, pola) { for (var i = 0; i < t.h.length; i++) if (pola.test(t.h[i])) return i; return -1; }

// Baris terakhir yang masih berlaku per akun siswa, dari satu tab angket/persetujuan.
function petaBerlaku_(tab) {
  var t = tabel_(tab), iA = kol_(t, 'Akun siswa'), iB = kol_(t, 'Berlaku'), out = {};
  if (iA < 0) return { t: t, peta: out };
  t.rows.forEach(function (r) {
    var a = String(r[iA] || '').trim();
    if (!a || (iB >= 0 && !bukanTidak_(r[iB]))) return;
    out[a] = r;
  });
  return { t: t, peta: out };
}

function dataSiswaGuru_() {
  var t = tabel_(SISWA_TAB);
  var iJk = idxKolom_(t, /^(L\s*\/\s*P|jenis kelamin|JK)$/i), iNis = idxKolom_(t, /^NIS\b/i), iNisn = idxKolom_(t, /^NISN\b/i);
  var a = tabel_(AKUN_SISWA_TAB), akun = {};
  a.rows.forEach(function (r) {
    if (!r[0]) return;
    var key = norm_(sel_(a, r, 'Nama')) + '|' + normKelas_(sel_(a, r, 'Kelas'));
    var aktif = String(sel_(a, r, 'Aktif')).trim().toUpperCase() === 'YA';
    if (akun[key] && akun[key].aktif && !aktif) return;   // utamakan akun yang aktif
    akun[key] = { id: teks_(sel_(a, r, 'ID')), email: teks_(sel_(a, r, 'Email')), aktif: aktif, terakhir: tglKey_(sel_(a, r, 'Terakhir masuk')) };
  });
  var setuju = petaBerlaku_(IZIN_TAB), latar = petaBerlaku_(LATAR_TAB), akpd = petaBerlaku_(AKPD_TAB), dcm = petaBerlaku_(DCM_TAB), sosio = petaBerlaku_(SOSIO_TAB);
  var o = tabel_(ORTU_TAB), ortu = {};
  o.rows.forEach(function (r) { if (/^ya$/i.test(String(sel_(o, r, 'Izin orang tua')).trim())) ortu[String(sel_(o, r, 'Akun siswa')).trim()] = true; });
  var items = [];
  t.rows.forEach(function (r) {
    var nama = rapiNama_(r[0]);
    if (!nama) return;
    var kelas = normKelas_(r[1]), ak = akun[norm_(nama) + '|' + kelas] || null, id = ak ? ak.id : '';
    var x = { nama: nama, kelas: kelas, jk: iJk >= 0 ? teks_(r[iJk]).toUpperCase() : '', nis: iNis >= 0 ? teks_(r[iNis]) : '', nisn: iNisn >= 0 ? teks_(r[iNisn]) : '',
      akun: ak, setuju: '', latar: null, akpd: false, dcm: false, sosio: false, ortu: false };
    if (id) {
      var p = setuju.peta[id]; if (p) x.setuju = String(sel_(setuju.t, p, 'Keputusan')).trim();
      var l = latar.peta[id]; if (l) x.latar = LATAR_KOLOM.map(function (k) { return [k[1], teks_(sel_(latar.t, l, k[1]))]; });
      x.akpd = !!akpd.peta[id]; x.dcm = !!dcm.peta[id]; x.sosio = !!sosio.peta[id]; x.ortu = !!ortu[id];
    }
    items.push(x);
  });
  var kls = {}; items.forEach(function (x) { kls[x.kelas] = 1; });
  return { ok: true, items: items, kelas: Object.keys(kls).sort(function (p, q) { return (parseInt(p, 10) - parseInt(q, 10)) || (p < q ? -1 : p > q ? 1 : 0); }) };
}

function dasbor_() {
  var d = dataSiswaGuru_(), jenjang = {};
  d.items.forEach(function (x) {
    var j = String(parseInt(x.kelas, 10) || '?'), s = jenjang[j] || (jenjang[j] = { siswa: 0, akun: 0, setuju: 0, latar: 0, akpd: 0, dcm: 0, sosio: 0 });
    s.siswa++; if (x.akun && x.akun.aktif) s.akun++; if (x.setuju === 'Setuju') s.setuju++; if (x.latar) s.latar++;
    if (x.akpd) s.akpd++; if (x.dcm) s.dcm++; if (x.sosio) s.sosio++;
  });
  var perhatian = [], baru = hitungBaru_();
  var NAMA_INBOX = { curhat: 'curhat', laporan: 'laporan perundungan', konseling: 'permintaan konseling', rujukan: 'rujukan wali kelas', janji: 'janji orang tua' };
  Object.keys(baru).forEach(function (k) { if (baru[k]) perhatian.push({ judul: baru[k] + ' ' + (NAMA_INBOX[k] || k) + ' belum ditangani', tab: 'inbox', jenis: k, tingkat: k === 'laporan' ? 2 : 1 }); });
  var p = pemantauan_(false);
  if (p.terlambat) perhatian.push({ judul: p.terlambat + ' kasus lewat jadwal pemantauan', tab: 'pantau', tingkat: 2 });
  if (p.segera) perhatian.push({ judul: p.segera + ' kasus perlu dipantau minggu ini', tab: 'pantau', tingkat: 1 });
  var c = checkinRingkas_();
  (c.perhatian || []).slice(0, 6).forEach(function (x) {
    perhatian.push({ judul: x.nama + ' (' + x.kelas + ')', ket: 'Check-in: ' + x.alasan.join(', '), tab: 'checkin', tingkat: x.darurat ? 2 : 1 });
  });
  var ch = chatDaftar_();
  if (ch.belum) perhatian.push({ judul: ch.belum + ' pesan chat siswa belum dibaca', tab: 'chat', tingkat: 1 });
  perhatian.sort(function (a, b) { return b.tingkat - a.tingkat; });
  var poin = rekapPoin_('', '', '').items.slice(0, 5).map(function (x) { return { nama: x.nama, kelas: x.kelas, total: x.total }; });
  var akunAktif = d.items.filter(function (x) { return x.akun && x.akun.aktif; }).length;
  return { ok: true, siswa: d.items.length, akunAktif: akunAktif, kasusAktif: p.aktif, jenjang: jenjang, perhatian: perhatian, poin: poin,
    belumDitangani: Object.keys(baru).reduce(function (s, k) { return s + (baru[k] || 0); }, 0) };
}

/* =====================================================================
   PORTAL WALI KELAS: daftar kelas dan rekap poin kelas perwalian.
   Hanya status (sudah/belum) dan poin pelanggaran. Tidak dikirim: NISN,
   isi angket, data diri, uraian kejadian, catatan BK, curhat, konseling.
   ===================================================================== */
function kelasWali_(u) {
  var k = normKelas_(u.kelas);
  if (!k) return { ok: false, error: 'Kelas perwalian belum diisi. Hubungi guru BK.' };
  var siswa = dataSiswaGuru_().items.filter(function (x) { return x.kelas === k; }).map(function (x) {
    return { nama: x.nama, nis: x.nis, jk: x.jk, akun: !x.akun ? 'Belum aktivasi' : x.akun.aktif ? 'Aktif' : 'Nonaktif',
      setuju: x.setuju || '', latar: !!x.latar, akpd: x.akpd, dcm: x.dcm, sosio: x.sosio };
  });
  var poin = rekapPoin_(k, '', '').items.map(function (x) {
    return { nama: x.nama, total: x.total, catatan: x.catatan.map(function (c) { return { tanggal: c.tanggal, kode: c.kode, poin: c.poin }; }) };
  });
  return { ok: true, kelas: k, siswa: siswa, poin: poin, pembinaan: pembinaanUntuk_('', k) };
}


/* ================= Tugas pembinaan + pengingat Google Calendar =================
 * Guru BK mencatat tugas pembinaan untuk satu siswa beserta tenggat pengumpulannya.
 * Web lalu membuat 2 acara di kalender "BK Labschool Ciracas - Pembinaan" milik akun pemilik Apps Script
 * dan mengundang wali kelas (email akun portal wali) serta siswa (email akun portal siswa, atau email
 * yang diketik guru). Undangan otomatis masuk ke Google Calendar mereka:
 *   1) Pengingat H-1 pukul 07.00, 2) Tenggat pada jam yang ditentukan.
 * Isi acara hanya nama tugas, tenggat, dan keterangan dari guru BK; uraian pelanggaran tidak ikut.
 * Sekali saja: pemilik script menjalankan izinkanKalender() di editor lalu klik Izinkan (akses Google Calendar).
 */
var PEMBINAAN_TAB = 'TugasPembinaan';
// 0-2 dipakai sejak awal; 3-4 untuk tugas yang dikumpulkan siswa sebagai PDF lewat Portal Siswa.
var PEMBINAAN_STATUS = ['Belum dikumpulkan', 'Sudah dikumpulkan', 'Dibatalkan', 'Menunggu dicek', 'Perlu perbaikan'];
var PEMBINAAN_FOLDER = 'Tugas Pembinaan Web BK';
var KALENDER_PEMBINAAN = 'BK Labschool Ciracas - Pembinaan';

function izinkanKalender() {
  var k = kalenderPembinaan_();
  Logger.log('Kalender siap: ' + k.getName());
}

function kalenderPembinaan_() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('KALENDER_PEMBINAAN_ID');
  var k = id ? CalendarApp.getCalendarById(id) : null;
  if (!k) {
    k = CalendarApp.getCalendarsByName(KALENDER_PEMBINAAN)[0] || CalendarApp.createCalendar(KALENDER_PEMBINAAN, { color: CalendarApp.Color.ORANGE });
    props.setProperty('KALENDER_PEMBINAAN_ID', k.getId());
  }
  return k;
}

function emailWaliKelas_(kelas) {
  var t = tabel_(AKUN_WALI_TAB), k = normKelas_(kelas), out = [];
  t.rows.forEach(function (r) {
    var email = String(r[0] || '').trim().toLowerCase();
    if (!emailValid_(email) || normKelas_(sel_(t, r, 'Kelas perwalian')) !== k) return;
    if (String(sel_(t, r, 'Aktif')).trim().toUpperCase() !== 'YA') return;
    out.push({ email: email, nama: teks_(sel_(t, r, 'Nama')) });
  });
  return out;
}

function emailAkunSiswa_(nama, kelas) {
  var t = tabel_(AKUN_SISWA_TAB), n = norm_(nama), k = normKelas_(kelas);
  for (var r = 0; r < t.rows.length; r++) {
    var row = t.rows[r];
    if (norm_(sel_(t, row, 'Nama')) !== n || normKelas_(sel_(t, row, 'Kelas')) !== k) continue;
    if (String(sel_(t, row, 'Aktif')).trim().toUpperCase() !== 'YA') continue;
    var e = String(sel_(t, row, 'Email')).trim().toLowerCase();
    if (emailValid_(e) && !/@example\.(com|org|net)$/.test(e)) return e;
  }
  return '';
}

// Untuk formulir guru: siapa saja yang akan diundang sebelum disimpan.
function penerimaPembinaan_(nama, kelas) {
  if (!kelas) return { ok: false, error: 'Pilih kelas dulu.' };
  return { ok: true, wali: emailWaliKelas_(kelas), siswa: nama ? emailAkunSiswa_(nama, kelas) : '' };
}

function waktuTenggat_(tgl, jam) {
  return Utilities.parseDate(tgl + ' ' + jam, TZ, 'yyyy-MM-dd HH:mm');
}

function simpanPembinaan_(u, d) {
  var nama = rapiNama_(d.nama), kelas = normKelas_(d.kelas), tugas = String(d.tugas || '').trim();
  if (!nama || !kelas || !tugas) return { ok: false, error: 'Isi kelas, nama siswa, dan tugas pembinaan.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.tenggat || ''))) return { ok: false, error: 'Isi tanggal tenggat.' };
  var jam = /^\d{2}:\d{2}$/.test(String(d.jam || '')) ? String(d.jam) : '14:00';
  var batas = waktuTenggat_(d.tenggat, jam);
  if (batas.getTime() < Date.now()) return { ok: false, error: 'Tenggat sudah lewat. Pilih tanggal dan jam yang akan datang.' };
  if (!dataSiswa_().some(function (s) { return norm_(s.nama) === norm_(nama) && normKelas_(s.kelas) === kelas; }))
    return { ok: false, error: 'Nama siswa tidak ada di Data siswa kelas ' + kelas + '.' };

  var undang = [];
  if (d.kirimWali !== false) emailWaliKelas_(kelas).forEach(function (w) { undang.push(w.email); });
  var es = String(d.emailSiswa || '').trim().toLowerCase();
  if (es && !emailValid_(es)) return { ok: false, error: 'Email siswa tidak valid.' };
  if (d.kirimSiswa !== false) { es = es || emailAkunSiswa_(nama, kelas); if (es) undang.push(es); }
  undang = undang.filter(function (e, i) { return undang.indexOf(e) === i; });

  var ket = clean_(String(d.keterangan || '').slice(0, 500));
  var id = tulisBaris_(PEMBINAAN_TAB, { 'Nama siswa': nama, 'Kelas': kelas, 'Tugas pembinaan': clean_(tugas.slice(0, 200)), 'Keterangan': ket,
    'Tenggat': d.tenggat, 'Jam tenggat': "'" + jam, 'Status': PEMBINAAN_STATUS[0], 'Undangan kalender': undang.join(', '), 'Dibuat oleh': u.nama }, 'PB');

  var kal = { ok: false, pesan: 'Tidak ada email untuk diundang.' };
  if (undang.length) kal = buatAcaraPembinaan_(id, nama, kelas, tugas, ket, d.tenggat, jam, undang, u.nama);
  if (kal.ok) {
    var a = cariBaris_(PEMBINAAN_TAB, 'ID', id);
    if (a) tulisSel_(a.t, a.baris, 'ID acara kalender', kal.ids.join(','));
  }
  return { ok: true, id: id, undangan: undang, kalender: kal.ok, pesanKalender: kal.ok ? '' : kal.pesan };
}

function buatAcaraPembinaan_(id, nama, kelas, tugas, ket, tgl, jam, undang, oleh) {
  try {
    var k = kalenderPembinaan_(), batas = waktuTenggat_(tgl, jam), ids = [];
    var desk = 'Tugas pembinaan: ' + tugas + (ket ? '\n' + ket : '') +
      '\n\nSiswa: ' + nama + ' (' + kelas + ')\nTenggat: ' + Utilities.formatDate(batas, TZ, 'EEEE, d MMMM yyyy') + ' pukul ' + jam + ' WIB' +
      '\nDikumpulkan ke guru BK (' + oleh + ').\n\nCek juga di Portal Siswa / Portal Wali Kelas web BK SMP Labschool Ciracas.\nNo. ' + id;
    var opsi = { description: desk, location: 'Ruang BK SMP Labschool Ciracas', guests: undang.join(','), sendInvites: true };
    var h1 = Utilities.parseDate(Utilities.formatDate(new Date(batas.getTime() - 864e5), TZ, 'yyyy-MM-dd') + ' 07:00', TZ, 'yyyy-MM-dd HH:mm');
    if (h1.getTime() > Date.now() + 15 * 60000) {
      var e1 = k.createEvent('Pengingat: besok tenggat tugas pembinaan ' + nama + ' (' + kelas + ')', h1, new Date(h1.getTime() + 15 * 60000), opsi);
      e1.removeAllReminders(); e1.addPopupReminder(10);
      ids.push(e1.getId());
    }
    var e2 = k.createEvent('Tenggat tugas pembinaan: ' + nama + ' (' + kelas + ')', new Date(batas.getTime() - 30 * 60000), batas, opsi);
    e2.removeAllReminders(); e2.addPopupReminder(120); e2.addPopupReminder(30);
    ids.push(e2.getId());
    return { ok: true, ids: ids };
  } catch (err) {
    return { ok: false, pesan: 'Undangan kalender belum terkirim: ' + String(err && err.message || err).slice(0, 160) };
  }
}

function barisPembinaan_(t, row) {
  var tgl = tglKey_(sel_(t, row, 'Tenggat')), jamV = sel_(t, row, 'Jam tenggat');
  var jam = isDate_(jamV) ? Utilities.formatDate(jamV, TZ, 'HH:mm') : teks_(jamV);
  var st = teks_(sel_(t, row, 'Status')) || PEMBINAAN_STATUS[0];
  var lewat = false, batas = null, unggah = teks_(sel_(t, row, 'Waktu unggah'));
  if (tgl) { try { batas = waktuTenggat_(tgl, /^\d{2}:\d{2}$/.test(jam) ? jam : '23:59'); } catch (e) {} }
  if (batas && (st === PEMBINAAN_STATUS[0] || st === PEMBINAAN_STATUS[4])) lewat = batas.getTime() < Date.now();
  var unggahTelat = false;
  if (batas && unggah) { try { unggahTelat = Utilities.parseDate(unggah, TZ, 'yyyy-MM-dd HH:mm').getTime() > batas.getTime(); } catch (e) {} }
  return { id: teks_(row[0]), nama: teks_(sel_(t, row, 'Nama siswa')), kelas: teks_(sel_(t, row, 'Kelas')), tugas: teks_(sel_(t, row, 'Tugas pembinaan')),
    keterangan: teks_(sel_(t, row, 'Keterangan')), tenggat: tgl, jam: jam, status: st, terlambat: lewat,
    dikumpulkan: teks_(sel_(t, row, 'Waktu dikumpulkan')), oleh: teks_(sel_(t, row, 'Dibuat oleh')),
    file: !!teks_(sel_(t, row, 'File tugas ID (jangan diubah)')), namaFile: teks_(sel_(t, row, 'Nama file tugas')), unggah: unggah,
    unggahTerlambat: unggahTelat, catatan: teks_(sel_(t, row, 'Catatan guru')),
    lkpd: lkpdDaftar_(teks_(sel_(t, row, 'LKPD'))), paket: teks_(sel_(t, row, 'Paket pembinaan')), tindakan: teks_(sel_(t, row, 'Tindakan guru')),
    recap: !!teks_(sel_(t, row, 'ID RECAP')) };
}

// "Nama LKPD — https://drive..." per baris menjadi [{nama, url}]; hanya tautan https yang dipakai.
function lkpdDaftar_(teks) {
  return String(teks || '').split(/\n+/).map(function (b) {
    var m = b.match(/^(.*?)\s+\u2014\s+(https:\/\/\S+)\s*$/);
    return m ? { nama: m[1].trim(), url: m[2] } : (b.trim() ? { nama: b.trim(), url: '' } : null);
  }).filter(Boolean).slice(0, 10);
}

function daftarPembinaan_() {
  var t = tabel_(PEMBINAAN_TAB), out = [];
  for (var r = t.rows.length - 1; r >= 0 && out.length < 300; r--) {
    var row = t.rows[r]; if (!row[0]) continue;
    var x = barisPembinaan_(t, row);
    x.undangan = teks_(sel_(t, row, 'Undangan kalender'));
    x.kalender = !!teks_(sel_(t, row, 'ID acara kalender'));
    out.push(x);
  }
  return { ok: true, items: out };
}

// Untuk portal: siswa melihat tugasnya sendiri (nama + kelas); wali kelas melihat satu kelas (nama kosong).
function pembinaanUntuk_(nama, kelas) {
  var t = tabel_(PEMBINAAN_TAB), n = norm_(nama), k = normKelas_(kelas), out = [];
  t.rows.forEach(function (row) {
    if (!row[0] || normKelas_(sel_(t, row, 'Kelas')) !== k) return;
    if (n && norm_(sel_(t, row, 'Nama siswa')) !== n) return;
    var x = barisPembinaan_(t, row);
    if (x.status === 'Dibatalkan') return;
    delete x.oleh;
    if (n) delete x.tindakan; // tindakan guru/wali kelas tidak ditampilkan ke siswa
    out.push(x);
  });
  return out.sort(function (a, b) {
    var sa = a.status !== PEMBINAAN_STATUS[1], sb = b.status !== PEMBINAAN_STATUS[1];
    if (sa !== sb) return sa ? -1 : 1;
    return (a.tenggat + a.jam) < (b.tenggat + b.jam) ? (sa ? -1 : 1) : (sa ? 1 : -1);
  }).slice(0, 50);
}

function statusPembinaan_(id, status, catatan) {
  if ([0, 1, 2, 4].map(function (i) { return PEMBINAAN_STATUS[i]; }).indexOf(status) < 0) return { ok: false, error: 'Status tidak dikenal.' };
  var a = cariBaris_(PEMBINAAN_TAB, 'ID', id);
  if (!a) return { ok: false, error: 'Tugas pembinaan tidak ditemukan.' };
  catatan = clean_(String(catatan || '').trim().slice(0, 300));
  if (status === PEMBINAAN_STATUS[4] && !catatan) return { ok: false, error: 'Tulis apa yang perlu diperbaiki siswa.' };
  var lama = teks_(sel_(a.t, a.row, 'Status'));
  tulisSel_(a.t, a.baris, 'Status', status);
  tulisSel_(a.t, a.baris, 'Waktu dikumpulkan', status === PEMBINAAN_STATUS[1] ? (teks_(sel_(a.t, a.row, 'Waktu unggah')) || Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm')) : '');
  if (status === PEMBINAAN_STATUS[4] || status === PEMBINAAN_STATUS[1]) tulisSel_(a.t, a.baris, 'Catatan guru', catatan);
  var pesan = '';
  var ids = teks_(sel_(a.t, a.row, 'ID acara kalender')).split(',').filter(String);
  if (ids.length && lama !== status) {
    try {
      var k = kalenderPembinaan_();
      ids.forEach(function (eid) {
        var ev = k.getEventById(eid); if (!ev) return;
        var judul = ev.getTitle().replace(/^\[(Sudah dikumpulkan|Dibatalkan|Perlu perbaikan)\] /, '');
        if (status === PEMBINAAN_STATUS[2]) ev.deleteEvent();
        else ev.setTitle(status === PEMBINAAN_STATUS[1] ? '[Sudah dikumpulkan] ' + judul : status === PEMBINAAN_STATUS[4] ? '[Perlu perbaikan] ' + judul : judul);
      });
      if (status === PEMBINAAN_STATUS[2]) tulisSel_(a.t, a.baris, 'ID acara kalender', '');
    } catch (err) { pesan = 'Status tersimpan, tetapi acara kalender belum ikut diperbarui.'; }
  }
  var idRecap = teks_(sel_(a.t, a.row, 'ID RECAP'));
  if (idRecap && lama !== status) {
    var stR = status === PEMBINAAN_STATUS[1] ? 'Selesai' : status === PEMBINAAN_STATUS[2] ? 'Dibatalkan' : 'Disetujui';
    try { tulisRecap_(idRecap, { 'Status': stR }); } catch (err) { pesan = (pesan ? pesan + ' ' : '') + 'Status di RECAP COUNSELING belum ikut diperbarui.'; }
  }
  return { ok: true, pesan: pesan };
}

/* ================= Sambungan ke RECAP COUNSELING =================
 * Draf pembinaan dibuat otomatis di spreadsheet RECAP COUNSELING (tab "Tugas Pembinaan").
 * Guru BK memutuskan draf di web; hasilnya ditulis balik ke RECAP dan, bila disetujui,
 * menjadi tugas pembinaan web (undangan kalender + unggah PDF siswa). */
var RECAP_ID = '1widPoh5kw-9HJrHutGU4FWXVExCFNeLiV8XkQL9kONE';
var RECAP_TAB = 'Tugas Pembinaan';
var RECAP_TINGKAT = ['Ringan', 'Sedang', 'Berat'];

function tabelRecap_() {
  var sh = SpreadsheetApp.openById(RECAP_ID).getSheetByName(RECAP_TAB);
  if (!sh) throw new Error('Tab "' + RECAP_TAB + '" belum ada di RECAP COUNSELING.');
  var v = sh.getDataRange().getValues(), h = v.shift().map(function (x) { return String(x).trim(); });
  return { sh: sh, h: h, rows: v, i: function (k) { return h.indexOf(k); } };
}
function tglRecap_(v) {
  if (isDate_(v)) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  var s = String(v || '').trim(), m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : '';
}
function tulisRecap_(id, nilai) {
  var t = tabelRecap_(), iId = t.i('ID');
  for (var r = 0; r < t.rows.length; r++) {
    if (String(t.rows[r][iId]) !== id) continue;
    Object.keys(nilai).forEach(function (k) { var c = t.i(k); if (c >= 0) t.sh.getRange(r + 2, c + 1).setValue(nilai[k]); });
    return true;
  }
  throw new Error('Baris RECAP tidak ditemukan.');
}

// Nama di RECAP kadang ditulis singkat/berbeda ejaan: cari nama resmi di Data siswa pada kelas yang sama.
function cocokNama_(nama, kelas, siswa) {
  var k = normKelas_(kelas), n = norm_(nama), sekelas = siswa.filter(function (s) { return normKelas_(s.kelas) === k; });
  var persis = sekelas.filter(function (s) { return norm_(s.nama) === n; })[0];
  if (persis) return { nama: persis.nama, calon: [] };
  var kata = n.split(' ').filter(function (w) { return w.length > 1; });
  var calon = sekelas.map(function (s) {
    var sn = norm_(s.nama), skor = 0;
    kata.forEach(function (w) { if ((' ' + sn + ' ').indexOf(' ' + w + ' ') >= 0) skor += 2; else if (sn.indexOf(w) >= 0) skor += 1; });
    return { nama: s.nama, skor: skor };
  }).filter(function (c) { return c.skor > 0; }).sort(function (a, b) { return b.skor - a.skor; });
  return { nama: '', calon: calon.slice(0, 5).map(function (c) { return c.nama; }), semua: calon.length ? [] : sekelas.map(function (s) { return s.nama; }) };
}

// Butir paket dipetakan otomatis: LKPD mana yang dipakai butir itu, dan apakah butir itu tindakan guru/wali kelas
// (dicatat, pemanggilan orang tua, HP disita, dst.) atau tugas yang dikerjakan siswa.
var STOP_LKPD = ['lembar','lkpd','dan','kerja','form','siswa','setelah','untuk','yang','di','ke','dengan','versi','sesuai','pelanggaran','dari','the'];
function normTeks_(s) { return String(s || '').toLowerCase().replace(/\(l-\d+\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim(); }
function cocokLkpd_(butir, nama) {
  var b = ' ' + normTeks_(butir) + ' ', n = normTeks_(nama);
  if (n.length > 6 && b.indexOf(' ' + n + ' ') >= 0) return true;
  // Frasa awal butir (3 kata pertama setelah "No. N") muncul utuh di nama LKPD, mis. "Rencana pengelolaan emosi".
  var awal = normTeks_(butir).replace(/^no \d+( \d+)* /, '').split(' ').slice(0, 3);
  if (awal.length === 3 && awal.join(' ').length > 14 && (' ' + n + ' ').indexOf(' ' + awal.join(' ') + ' ') >= 0) return true;
  var tok = n.split(' ').filter(function (w) { return w.length > 2 && STOP_LKPD.indexOf(w) < 0; });
  if (tok.length < 2) return false;
  var kena = tok.filter(function (w) { return b.indexOf(' ' + w + ' ') >= 0; }).length;
  return kena / tok.length >= 0.75;
}
var RE_GURU = /^(no\.?\s*[\d&\s]+\s*)?(dicatat|ditegur|teguran|pemanggilan|pemantauan|masuk kelas setelah izin|koordinasi)|disita|dipisah|dibatasi|pencabutan|pembekuan|time-out|sidang|dihubungi|dilaporkan|disimpan|dikembalikan ke orang tua|interaksi sosial/i;
var RE_SISWA = /^(no\.?\s*[\d&\s]+\s*)?(mengganti|menulis|membuat|surat|lembar|lkpd|wajib|merangkum|mengkaji|kultum|piket|membantu|meminta maaf|melengkapi|absensi|presentasi|volunteering|proyek|catatan|rencana|form)/i;
function petaButir_(paket, lkpd) {
  var out = [], judul = '', ada = {};
  String(paket || '').split(/\n/).forEach(function (b) {
    b = b.trim(); if (!b) return;
    if (!/^[•\-*]/.test(b)) { judul = b.replace(/:\s*$/, ''); return; }
    var t = b.replace(/^[•\-*]\s*/, '').trim(); if (!t || ada[t]) return; ada[t] = 1;
    out.push({ teks: t, judul: judul, guru: RE_GURU.test(t) && !RE_SISWA.test(t), lkpd: (lkpd || []).filter(function (l) { return cocokLkpd_(t, l.nama); }).map(function (l) { return l.nama; }) });
  });
  return out;
}

function drafRecap_() {
  var t;
  try { t = tabelRecap_(); } catch (err) { return { ok: false, error: 'RECAP COUNSELING belum bisa dibuka: ' + String(err.message || err).slice(0, 120) }; }
  var g = function (row, k) { var c = t.i(k); return c < 0 ? '' : row[c]; };
  var siswa = dataSiswa_(), hariIni = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'), out = [], putus = 0;
  t.rows.forEach(function (row) {
    var id = teks_(g(row, 'ID')); if (!id) return;
    var st = teks_(g(row, 'Status'));
    if (st !== 'Draf') { if (st) putus++; return; }
    var nama = teks_(g(row, 'Nama siswa')), kelas = teks_(g(row, 'Kelas')), cocok = cocokNama_(nama, kelas, siswa);
    var usul = tglRecap_(g(row, 'Tenggat usulan'));
    out.push({ id: id, nama: nama, kelas: kelas, namaWeb: cocok.nama, calon: cocok.calon, semua: cocok.semua || [],
      tanggal: tglRecap_(g(row, 'Tanggal kejadian')) || teks_(g(row, 'Tanggal kejadian')), kode: teks_(g(row, 'Kode')),
      jenis: teks_(g(row, 'Jenis pelanggaran')), baris: teks_(g(row, 'Baris')), ke: teks_(g(row, 'Kejadian ke-')),
      tingkatUsul: teks_(g(row, 'Tingkat usulan')), tingkat: teks_(g(row, 'Tingkat')) || teks_(g(row, 'Tingkat usulan')),
      paket: teks_(g(row, 'Paket pembinaan')), lkpd: lkpdDaftar_(teks_(g(row, 'LKPD'))), durasi: teks_(g(row, 'Durasi')),
      butir: petaButir_(teks_(g(row, 'Paket pembinaan')), lkpdDaftar_(teks_(g(row, 'LKPD')))),
      pemantau: teks_(g(row, 'Pemantau')), tenggatUsul: usul, usulLewat: !!usul && usul < hariIni,
      tenggat: tglRecap_(g(row, 'Tenggat')),
      web: teks_(g(row, 'Sumber')) === RECAP_SUMBER_WEB,
      dipilih: { butir: butirDipilih_(teks_(g(row, 'Tugas dipilih'))), lkpd: teks_(g(row, 'LKPD dipilih')).split(/\n+/).map(function (x) { return x.trim(); }).filter(String) },
      catatan: teks_(g(row, 'Catatan sistem')) });
  });
  return { ok: true, items: out, diputuskan: putus };
}

/* ---------- Draf baru dari web ----------
 * Guru BK membuat draf sendiri (kasus yang belum/tidak tercatat di tab kelas RECAP). Draf ditulis ke tab
 * "Tugas Pembinaan" dengan Sumber "Web BK" lalu ikut alur yang sama: tetap menunggu Setujui/Tolak. */
var RECAP_SUMBER_WEB = 'Web BK';

function butirDipilih_(teks) {
  return String(teks || '').split(/\n+/).map(function (b) { return b.trim(); })
    .filter(function (b) { return /^[•\-*]/.test(b); }).map(function (b) { return b.replace(/^[•\-*]\s*/, '').trim(); }).filter(String);
}

// Baca tab "Data Paket" RECAP: satu baris per kode|tingkat.
function dataPaketRecap_() {
  var sh = SpreadsheetApp.openById(RECAP_ID).getSheetByName('Data Paket');
  if (!sh) throw new Error('Tab "Data Paket" tidak ada di RECAP COUNSELING.');
  var v = sh.getDataRange().getValues(), h = v.shift().map(function (x) { return String(x).trim(); });
  var c = function (k) { return h.indexOf(k); }, out = [];
  v.forEach(function (r) {
    var kode = teks_(r[c('Kode')]), tingkat = teks_(r[c('Tingkat')]);
    if (!kode || RECAP_TINGKAT.indexOf(tingkat) < 0) return;
    var dp = teks_(r[c('Durasi & Pemantau')]).split(/\s*·\s*/), lkpd = [];
    for (var i = 1; i <= 10; i++) {
      var n = c('LKPD ' + i), l = c('Link LKPD ' + i); if (n < 0) break;
      var nama = teks_(r[n]); if (nama) lkpd.push({ nama: nama, url: /^https:\/\//.test(teks_(r[l])) ? teks_(r[l]) : '' });
    }
    out.push({ kode: kode, jenis: teks_(r[c('Jenis')]), bidang: teks_(r[c('Bidang')]), tingkat: tingkat, ciri: teks_(r[c('Ciri')]),
      paket: teks_(r[c('Paket Pembinaan')]), durasi: dp[0] || '', pemantau: dp.slice(1).join(' · '), lkpd: lkpd });
  });
  return out;
}

function paketRecap_() {
  var data;
  try { data = dataPaketRecap_(); } catch (err) { return { ok: false, error: 'Data Paket RECAP belum bisa dibuka: ' + String(err.message || err).slice(0, 120) }; }
  return { ok: true, items: data.map(function (p) { p.butir = petaButir_(p.paket, p.lkpd); return p; }) };
}

// Tenggat usulan = tanggal kejadian + durasi paket (rentang memakai batas atas; Sabtu/Minggu digeser ke Senin).
function tenggatUsul_(tgl, durasi) {
  var d = String(durasi || '').toLowerCase(), m = d.match(/(\d+)\s*(?:[–\-]\s*(\d+))?\s*(hari|minggu|pekan|bulan)/), t;
  var p = String(tgl).split('-'); t = new Date(+p[0], +p[1] - 1, +p[2]);
  if (/hari itu|hari yang sama/.test(d) && !m) { /* hari itu juga */ }
  else if (m) {
    var n = +(m[2] || m[1]);
    if (m[3] === 'bulan') t.setMonth(t.getMonth() + n); else t.setDate(t.getDate() + n * (m[3] === 'hari' ? 1 : 7));
  } else return '';
  if (t.getDay() === 6) t.setDate(t.getDate() + 2); else if (t.getDay() === 0) t.setDate(t.getDate() + 1);
  return Utilities.formatDate(t, TZ, 'yyyy-MM-dd');
}

function buatDrafRecap_(u, d) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var kelas = normKelas_(d.kelas), nama = rapiNama_(d.nama);
    if (!dataSiswa_().some(function (s) { return norm_(s.nama) === norm_(nama) && normKelas_(s.kelas) === kelas; }))
      return { ok: false, error: 'Pilih nama siswa sesuai Data siswa.' };
    var tgl = String(d.tanggal || ''), hariIni = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tgl)) return { ok: false, error: 'Isi tanggal kejadian.' };
    if (tgl > hariIni) return { ok: false, error: 'Tanggal kejadian tidak boleh setelah hari ini.' };
    var p = dataPaketRecap_().filter(function (x) { return x.kode === String(d.kode || '') && x.tingkat === String(d.tingkat || ''); })[0];
    if (!p) return { ok: false, error: 'Pilih pelanggaran dan tingkat yang ada di Data Paket.' };
    var peta = petaButir_(p.paket, p.lkpd), teksButir = peta.map(function (b) { return b.teks; });
    var butir = (Array.isArray(d.butir) ? d.butir : []).map(String).filter(function (b, i, a) { return teksButir.indexOf(b) >= 0 && a.indexOf(b) === i; });
    var lkpd = (Array.isArray(d.lkpd) ? d.lkpd : []).map(String).filter(function (n) { return p.lkpd.some(function (l) { return l.nama === n; }); });
    var guru = {}; peta.forEach(function (b) { guru[b.teks] = b.guru; });
    var siswaB = butir.filter(function (b) { return !guru[b]; }), guruB = butir.filter(function (b) { return guru[b]; });
    var tugasDipilih = [siswaB.map(function (b) { return '\u2022 ' + b; }).join('\n'),
      guruB.length ? 'Tindakan guru/wali kelas:\n' + guruB.map(function (b) { return '\u2022 ' + b; }).join('\n') : ''].filter(String).join('\n');
    var usul = tenggatUsul_(tgl, p.durasi), kini = new Date();
    var tg = function (iso) { return iso ? Utilities.parseDate(iso, TZ, 'yyyy-MM-dd') : ''; };
    var catatan = clean_(String(d.catatan || '').trim().slice(0, 300));
    var id = 'Web|' + Utilities.formatDate(kini, TZ, 'yyyyMMddHHmmss') + '|' + p.kode;
    var nilai = { 'ID': id, 'Sumber': RECAP_SUMBER_WEB, 'No': '', 'Nama siswa': nama, 'Kelas': kelas, 'Tanggal kejadian': tg(tgl),
      'Kode': p.kode, 'Jenis pelanggaran': p.jenis, 'Baris': 'Utama', 'Kejadian ke-': '', 'Tingkat usulan': p.tingkat, 'Tingkat': p.tingkat,
      'Paket pembinaan': p.paket, 'LKPD': p.lkpd.map(function (l) { return l.nama + (l.url ? ' \u2014 ' + l.url : ''); }).join('\n'),
      'Durasi': p.durasi, 'Pemantau': p.pemantau, 'Tenggat usulan': tg(usul), 'Tenggat': tg(usul), 'Status': 'Draf',
      'Catatan sistem': 'Dibuat di web BK oleh ' + u.nama + (catatan ? '. Catatan: ' + catatan : '') + (usul ? '' : '. Durasi paket tanpa tenggat usulan; isi sendiri.'),
      'Pertama muncul': kini, 'Tugas dipilih': tugasDipilih, 'LKPD dipilih': lkpd.join('\n') };
    var t = tabelRecap_();
    t.sh.appendRow(t.h.map(function (k) { return nilai.hasOwnProperty(k) ? nilai[k] : ''; }));
    try { t.sh.setRowHeightsForced(t.sh.getLastRow(), 1, 42); } catch (err) {}
    return { ok: true, id: id };
  } finally {
    lock.releaseLock();
  }
}

function putuskanRecap_(u, d) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var id = String(d.id || ''), aksi = String(d.aksi || ''), alasan = clean_(String(d.alasan || '').trim().slice(0, 500));
    var t = tabelRecap_(), iId = t.i('ID'), r = -1;
    for (var i = 0; i < t.rows.length; i++) if (String(t.rows[i][iId]) === id) { r = i; break; }
    if (r < 0) return { ok: false, error: 'Draf tidak ditemukan di RECAP COUNSELING.' };
    var row = t.rows[r], g = function (k) { var c = t.i(k); return c < 0 ? '' : row[c]; };
    if (teks_(g('Status')) !== 'Draf') return { ok: false, error: 'Draf ini sudah diputuskan (' + teks_(g('Status')) + ').' };
    var kini = new Date();
    if (aksi === 'tolak') {
      if (!alasan) return { ok: false, error: 'Tulis alasan penolakan.' };
      tulisRecap_(id, { 'Status': 'Ditolak', 'Disetujui oleh': u.nama, 'Waktu keputusan': kini, 'Alasan perubahan/penolakan': alasan, 'Catatan sistem': 'Ditolak lewat web BK.' });
      return { ok: true };
    }
    if (aksi !== 'setujui') return { ok: false, error: 'Aksi tidak dikenal.' };
    var kelas = normKelas_(g('Kelas')), nama = rapiNama_(d.nama);
    if (!dataSiswa_().some(function (s) { return norm_(s.nama) === norm_(nama) && normKelas_(s.kelas) === kelas; }))
      return { ok: false, error: 'Pilih nama siswa sesuai Data siswa kelas ' + kelas + '.' };
    var tingkat = RECAP_TINGKAT.indexOf(d.tingkat) >= 0 ? d.tingkat : '';
    if (!tingkat) return { ok: false, error: 'Pilih tingkat.' };
    var usul = tglRecap_(g('Tenggat usulan')), tenggat = String(d.tenggat || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tenggat)) return { ok: false, error: 'Isi tenggat.' };
    var hariIni = Utilities.formatDate(kini, TZ, 'yyyy-MM-dd');
    var alasanOtomatis = [];
    if (tenggat !== usul && usul && usul < hariIni) alasanOtomatis.push('Tenggat usulan (' + usul + ') sudah lewat saat disetujui.');
    if (tenggat !== usul && !usul) alasanOtomatis.push('Paket tidak punya tenggat usulan.');
    var perluAlasan = (tingkat !== teks_(g('Tingkat usulan'))) || (tenggat !== usul && !alasanOtomatis.length);
    if (perluAlasan && !alasan) return { ok: false, error: 'Tulis alasan karena tingkat atau tenggat berbeda dari usulan.' };
    var semuaAlasan = [alasan].concat(alasanOtomatis).filter(String).join(' ');
    // Guru BK memilih butir paket dan LKPD yang benar-benar dikerjakan (paket lengkap terlalu banyak untuk satu siswa).
    var paketAsli = teks_(g('Paket pembinaan'));
    var butir = (Array.isArray(d.butir) ? d.butir : []).map(function (b) { return String(b || '').trim().slice(0, 300); })
      .filter(function (b, i, a) { return b && paketAsli.indexOf(b) >= 0 && a.indexOf(b) === i; }).slice(0, 40);
    var pilihL = (Array.isArray(d.lkpd) ? d.lkpd : []).map(String);
    var lkpdPilih = lkpdDaftar_(teks_(g('LKPD'))).filter(function (l) { return pilihL.indexOf(l.nama) >= 0; });
    if (!butir.length && !lkpdPilih.length) return { ok: false, error: 'Pilih minimal satu butir tugas atau LKPD dari paket.' };
    var jenis = teks_(g('Jenis pelanggaran')), pemantau = teks_(g('Pemantau'));
    var lkpd = lkpdPilih.map(function (l) { return l.nama + (l.url ? ' \u2014 ' + l.url : ''); }).join('\n');
    var peta = {}; petaButir_(paketAsli, []).forEach(function (p) { peta[p.teks] = p.guru; });
    var paketPilih = butir.filter(function (b) { return !peta[b]; }).map(function (b) { return '\u2022 ' + b; }).join('\n');
    var tindakan = butir.filter(function (b) { return peta[b]; }).map(function (b) { return '\u2022 ' + b; }).join('\n');
    var ket = 'Tingkat ' + tingkat + (pemantau ? ' · dipantau ' + pemantau : '') + '. Kerjakan tugas yang dipilih guru BK dan LKPD di bawah, lalu kumpulkan sebagai PDF.';
    var hasil = simpanPembinaan_(u, { nama: nama, kelas: kelas, tugas: 'Pembinaan: ' + jenis, keterangan: ket, tenggat: tenggat,
      jam: /^\d{2}:\d{2}$/.test(String(d.jam || '')) ? d.jam : '14:00', kirimWali: true, kirimSiswa: true });
    if (!hasil.ok) return hasil;
    var a = cariBaris_(PEMBINAAN_TAB, 'ID', hasil.id);
    if (a) {
      tulisSel_(a.t, a.baris, 'ID RECAP', id);
      tulisSel_(a.t, a.baris, 'Paket pembinaan', paketPilih.slice(0, 4000));
      tulisSel_(a.t, a.baris, 'LKPD', lkpd.slice(0, 4000));
      tulisSel_(a.t, a.baris, 'Tindakan guru', tindakan.slice(0, 4000));
    }
    try {
      tulisRecap_(id, { 'Tingkat': tingkat, 'Tenggat': Utilities.parseDate(tenggat, TZ, 'yyyy-MM-dd'), 'Status': 'Disetujui',
        'Disetujui oleh': u.nama, 'Waktu keputusan': kini, 'Alasan perubahan/penolakan': semuaAlasan,
        'Tugas dipilih': [paketPilih, tindakan ? 'Tindakan guru/wali kelas:\n' + tindakan : ''].filter(String).join('\n'), 'LKPD dipilih': lkpdPilih.map(function (l) { return l.nama; }).join('\n'),
        'Catatan sistem': 'Tugas web BK ' + hasil.id + (nama !== teks_(g('Nama siswa')) ? ' (nama web: ' + nama + ')' : '') });
    } catch (err) {
      hasil.pesanRecap = 'Tugas web tersimpan, tetapi RECAP belum ikut diperbarui. Ubah statusnya manual di RECAP.';
    }
    return hasil;
  } finally {
    lock.releaseLock();
  }
}

// Siswa mengumpulkan tugas pembinaan sebagai PDF (maks 10 MB). File disimpan privat di folder
// "Tugas Pembinaan Web BK" (di sebelah sheet ini); hanya guru BK yang bisa membukanya lewat dashboard.
function kumpulPembinaan_(u, d) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var a = cariBaris_(PEMBINAAN_TAB, 'ID', String(d.id || ''));
    if (!a || norm_(sel_(a.t, a.row, 'Nama siswa')) !== norm_(u.nama) || normKelas_(sel_(a.t, a.row, 'Kelas')) !== normKelas_(u.kelas))
      return { ok: false, error: 'Tugas tidak ditemukan.' };
    var st = teks_(sel_(a.t, a.row, 'Status'));
    if (st === PEMBINAAN_STATUS[1]) return { ok: false, error: 'Tugas ini sudah diterima guru BK.' };
    if (st === PEMBINAAN_STATUS[2]) return { ok: false, error: 'Tugas ini sudah dibatalkan guru BK.' };
    var f = d.file || {}, bytes;
    if (f.type !== 'application/pdf' && !/\.pdf$/i.test(String(f.name || ''))) return { ok: false, error: 'File harus PDF.' };
    try { bytes = Utilities.base64Decode(String(f.data || '')); } catch (err) { return { ok: false, error: 'File rusak. Coba pilih ulang.' }; }
    if (!bytes.length) return { ok: false, error: 'File kosong.' };
    if (bytes.length > SCAN_MAKS) return { ok: false, error: 'Ukuran file maksimal 10 MB.' };
    if (String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== '%PDF') return { ok: false, error: 'File ini bukan PDF. Simpan atau ekspor tugasmu sebagai PDF dulu.' };
    var lamaId = teks_(sel_(a.t, a.row, 'File tugas ID (jangan diubah)'));
    var id = teks_(a.row[0]), waktu = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm');
    var aman = function (x) { return String(x || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60); };
    var file = subfolder_(PEMBINAAN_FOLDER).createFile(Utilities.newBlob(bytes, 'application/pdf',
      [id, aman(u.nama), aman(u.kelas), waktu.replace(/[: ]/g, '-')].join(' - ') + '.pdf'));
    file.setDescription('Tugas pembinaan ' + id + ' dikumpulkan lewat Portal Siswa oleh ' + u.nama + ' (' + u.kelas + ')');
    if (lamaId) { try { DriveApp.getFileById(lamaId).setTrashed(true); } catch (err) {} }   // versi lama ke Sampah Drive
    tulisSel_(a.t, a.baris, 'File tugas ID (jangan diubah)', file.getId());
    tulisSel_(a.t, a.baris, 'Nama file tugas', clean_(String(f.name || 'tugas.pdf').slice(0, 150)));
    tulisSel_(a.t, a.baris, 'Waktu unggah', waktu);
    tulisSel_(a.t, a.baris, 'Status', PEMBINAAN_STATUS[3]);
    return { ok: true, waktu: waktu };
  } finally {
    lock.releaseLock();
  }
}

function lihatFilePembinaan_(id) {
  var a = cariBaris_(PEMBINAAN_TAB, 'ID', id);
  if (!a) return { ok: false, error: 'Tugas tidak ditemukan.' };
  var fid = teks_(sel_(a.t, a.row, 'File tugas ID (jangan diubah)'));
  if (!fid) return { ok: false, error: 'Siswa belum mengunggah file.' };
  try {
    var f = DriveApp.getFileById(fid);
    if (f.isTrashed()) return { ok: false, error: 'File sudah dihapus dari Drive.' };
    var b = f.getBlob();
    return { ok: true, nama: f.getName(), mime: 'application/pdf', data: Utilities.base64Encode(b.getBytes()) };
  } catch (err) {
    return { ok: false, error: 'File tidak dapat dibuka. Mungkin sudah dipindah atau dihapus dari Drive.' };
  }
}
