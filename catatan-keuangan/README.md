# Catatan Keuangan

Aplikasi pencatatan keuangan pribadi untuk laptop dan HP. Semua catatan tersimpan dalam satu file Excel di Google Drive Anda sendiri.

- **Laptop dan HP bersamaan.** Keduanya bisa mencatat pada waktu yang sama, lalu hasilnya digabung.
- **Tetap jalan tanpa internet.** Catatan disimpan di perangkat dulu, lalu dikirim ke Drive saat online.
- **Excel yang bisa Anda olah.** File boleh dibuka dan diedit langsung, atau dibaca dengan pandas.
- **Tanpa server.** Data hanya ada di perangkat dan Google Drive Anda.

Fitur: pecah satu struk ke beberapa kategori, neraca kekayaan, anggaran dan sub-anggaran, dompet, transfer dengan biaya admin, kategori dan subkategori, tagihan dan transaksi berulang, hutang/piutang, target tabungan, acara, laporan, pencarian, mode gelap.

## 1. Coba di laptop

Butuh Python 3, tanpa memasang paket apa pun.

```
cd catatan-keuangan
python jalankan.py
```

Browser terbuka di `http://localhost:8080/`. Aplikasi sudah bisa dipakai; datanya tersimpan di browser itu sampai Google Drive dihubungkan.

## 2. Menghubungkan Google Drive

Dilakukan sekali saja, gratis. Google sesekali mengganti nama menunya, jadi yang Anda lihat bisa sedikit berbeda.

1. Buka [console.cloud.google.com](https://console.cloud.google.com/) dan buat proyek baru.
2. Buka **APIs & Services > Library**, cari **Google Drive API**, tekan **Enable**.
3. Buka **Google Auth Platform** (dulu bernama OAuth consent screen). Isi nama aplikasi dan email Anda, pilih audiens **External**.
4. Di bagian **Audience**, tekan **Publish app**. Kalau tetap berstatus *Testing*, tambahkan email Anda sebagai **Test user**; izinnya mungkin perlu diulang tiap minggu.
5. Di bagian **Clients**, buat client baru jenis **Web application**.
   - **Authorized JavaScript origins**, tanpa garis miring di akhir:
     ```
     http://localhost:8080
     https://krisnobimantoro.github.io
     ```
   - **Authorized redirect URIs**, dengan garis miring di akhir:
     ```
     http://localhost:8080/
     https://krisnobimantoro.github.io/latihan-data-science-phyton/catatan-keuangan/
     ```
6. Salin **Client ID** ke `config.js`, pada `googleClientId`.
7. Buka aplikasi, masuk ke **Pengaturan**, tekan **Hubungkan Google Drive**.

Client ID memang bersifat publik dan aman disimpan di repo. **Client secret tidak dipakai**, jadi jangan disimpan di sini.

Izin yang diminta hanya `drive.file`: aplikasi cuma bisa melihat file yang dibuatnya sendiri.

## 3. Memasang di HP

HP membutuhkan alamat HTTPS. Yang termudah adalah GitHub Pages:

1. Gabungkan kode ini ke branch `main`.
2. Di GitHub, buka **Settings > Pages**, pilih **Deploy from a branch**, branch `main`, folder `/ (root)`.
3. Tunggu satu dua menit, lalu buka di HP:
   `https://krisnobimantoro.github.io/latihan-data-science-phyton/catatan-keuangan/`
4. Pasang sebagai aplikasi. Android (Chrome): menu titik tiga > **Tambahkan ke layar utama**. iPhone (Safari): tombol Bagikan > **Tambah ke Layar Utama**.
5. Hubungkan Google Drive dengan akun yang sama seperti di laptop.

Yang dipublikasikan hanya kode aplikasinya. Catatan keuangan Anda tidak pernah masuk ke GitHub.

## Pecah kategori

Untuk satu struk yang isinya bercampur, misalnya belanja bulanan:

1. Tekan **Catat transaksi**, isi total struk, lalu tekan **Pecah ke beberapa kategori**.
2. Pilih kategori dan isi jumlah tiap bagian. Hitungan seperti `25.000 + 12.500` boleh dipakai.
3. Kosongkan satu jumlah. Aplikasi mengisinya dengan sisa total.

Transaksi hanya bisa disimpan bila pembagiannya pas dengan total. Transaksi lama juga bisa dipecah: buka, lalu tekan tombol yang sama.

Di Excel, tiap bagian menjadi satu baris biasa di sheet **Transaksi** dengan kategorinya sendiri, jadi rumus dan pandas tetap menghitung dengan benar. Bila tanggal atau dompet satu bagian diubah di Excel, bagian itu menjadi transaksi terpisah.

## Neraca kekayaan

Kekayaan bersih = semua harta dikurangi semua kewajiban, pada tanggal yang Anda pilih.

| Bagian | Asalnya |
| --- | --- |
| Aset lancar | Saldo dompet dan piutang (otomatis), ditambah deposito |
| Aset investasi | Emas, saham, reksa dana, kripto, dana pensiun, properti sewa, usaha |
| Aset yang dipakai | Rumah, kendaraan, barang berharga |
| Kewajiban jangka pendek | Kartu kredit dan dompet minus, hutang yang jatuh tempo dalam setahun atau tanpa jatuh tempo |
| Kewajiban jangka panjang | Hutang yang jatuh tempo lebih dari setahun lagi, misalnya KPR |

- **Aset yang sudah dimiliki:** tambahkan dengan nilai sekarang. **Aset yang baru dibeli:** pilih dompet asal uangnya. Saldo dompet berkurang, tetapi tidak dihitung sebagai pengeluaran karena uang hanya berubah bentuk.
- **Hutang yang sudah berjalan:** pakai **Tambah hutang** di halaman Neraca dan isi sisa pokoknya. Saat membayar cicilan, isi pokok dan bunga terpisah: pokok mengurangi hutang, bunga menjadi pengeluaran.
- **Nilai aset** tidak berubah sendiri. Tekan **Perbarui nilai** sebulan sekali, atau saat aplikasi mengingatkan. Riwayatnya disimpan, jadi neraca bulan-bulan lalu tetap benar.
- Dompet bertanda "Jangan hitung dalam total saldo" tidak masuk neraca.

## Anggaran dan sub-anggaran

- **Cakupan:** satu kategori, semua pengeluaran, atau gabungan bebas berisi beberapa sub-anggaran.
- **Periode:** harian, mingguan, bulanan, 3 bulanan, 6 bulanan, tahunan, 3 tahunan, atur sendiri (misalnya setiap 10 hari), atau tanggal khusus sekali saja.
- **Awal periode** boleh digeser, misalnya bulanan mulai tanggal 25 mengikuti gajian.
- **Sub boleh berbeda periode dari induknya.** Batasnya disetarakan otomatis: Rp 50.000 per hari di dalam anggaran bulan Desember dihitung Rp 1.550.000, dan pajak Rp 3.600.000 per tahun dihitung Rp 300.000 per bulan.
- Batas induk bisa diisi sendiri atau otomatis dari jumlah sub-nya. Aplikasi menunjukkan batas yang belum dibagi, dan pengeluaran di luar sub mana pun.

## Mengedit file Excel langsung

Boleh menambah, mengubah, atau menghapus baris. Aplikasi membacanya saat sinkron berikutnya.

- Baris baru cukup diisi **Tanggal, Jumlah, Kategori, Dompet**. Nama kategori atau dompet yang belum ada akan dibuatkan.
- Nilai aset bisa ditambah di sheet **Nilai Aset**, cukup Tanggal, Aset, dan Nilai. Sub-anggaran bisa ditambah di sheet **Anggaran** dengan mengisi kolom **Bagian Dari**.
- Jangan mengubah judul kolom, nama sheet, atau kolom tersembunyi.
- Tutup file setelah selesai, supaya tidak menimpa catatan yang masuk dari HP.
- Sheet **Ringkasan** dan **Neraca** ditulis ulang oleh aplikasi, jadi jangan menambah catatan di sana.
- Sheet tambahan buatan Anda dipertahankan, tetapi **grafik dan pivot table hilang** saat aplikasi menulis ulang file. Buat analisis seperti itu di file terpisah.
- Kolom tambahan di dalam sheet bawaan aplikasi tidak dipertahankan.

Salah hapus? Di Google Drive, klik kanan file > **Informasi file > Kelola versi**. Google menyimpan versi lama sekitar 30 hari.

Membaca dengan pandas:

```python
import pandas as pd

tx = pd.read_excel("Catatan Keuangan.xlsx", sheet_name="Transaksi")
keluar = tx[tx["Jenis"] == "Pengeluaran"]
print(keluar.groupby([keluar["Tanggal"].dt.to_period("M"), "Kategori Induk"])["Jumlah"].sum())
```

## Cara sinkronisasi bekerja

Setiap perangkat mengingat isi file saat terakhir sinkron. Dengan pembanding itu, aplikasi tahu apa yang berubah di mana, lalu menggabungkannya. Bila baris yang sama diubah di dua perangkat, perubahan terbaru yang dipakai. Sinkron berjalan beberapa detik setelah mencatat dan tiap 45 detik selama aplikasi terbuka.

Izin Google berlaku satu jam. Setelah itu aplikasi memperpanjangnya sendiri saat dibuka, atau menampilkan tombol **Masuk lagi**. Selama menunggu, Anda tetap bisa mencatat.

## Mengembangkan sendiri

Tidak ada proses build. Ubah file, muat ulang browser, selesai.

| Ingin mengubah | Buka |
| --- | --- |
| Client ID, nama file, mata uang | `config.js` |
| Kolom data dan sheet Excel, kategori bawaan | `js/schema.js` |
| Perhitungan saldo, anggaran, neraca, laporan | `js/logic.js` |
| Formulir | `js/forms.js`, `js/split.js` |
| Halaman | `js/views/`, didaftarkan di `js/app.js` |
| Warna dan tata letak | `css/app.css` |
| Aturan penggabungan | `js/merge.js`, `js/sync.js` |

Contoh menambah kolom "Lokasi" pada transaksi: tambahkan `{ key: 'location', label: 'Lokasi', type: 'text', width: 20 }` ke `transactions` di `js/schema.js`, lalu `{ key: 'location', label: 'Lokasi', type: 'text', more: true }` ke `transactionForm` di `js/forms.js`. Kolomnya otomatis ikut ke Excel dan perangkat lain.

File JavaScript baru perlu ditambahkan ke daftar `FILES` di `sw.js` agar tersedia saat offline.

Tes (butuh Node.js 22 ke atas): `npm test`

## Lisensi pihak ketiga

[ExcelJS](https://github.com/exceljs/exceljs) (MIT), [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans) (OFL), [Lucide](https://lucide.dev) (ISC).
