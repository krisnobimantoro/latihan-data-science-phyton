# Catatan Keuangan

Aplikasi pencatatan keuangan pribadi untuk laptop dan HP. Semua catatan tersimpan dalam satu file Excel di Google Drive Anda sendiri.

- **Laptop dan HP bersamaan.** Keduanya bisa mencatat pada waktu yang sama, lalu hasilnya digabung.
- **Tetap jalan tanpa internet.** Catatan disimpan di perangkat dulu, lalu dikirim ke Drive saat online.
- **Excel yang bisa Anda olah.** File boleh dibuka dan diedit langsung, atau dibaca dengan pandas.
- **Tanpa server.** Data hanya ada di perangkat dan Google Drive Anda.

Fitur: dompet, transfer dengan biaya admin, kategori dan subkategori, anggaran, tagihan dan transaksi berulang, hutang/piutang, target tabungan, acara, laporan, pencarian, mode gelap.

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
5. Di bagian **Clients**, buat client baru jenis **Web application**. Pada **Authorized redirect URIs**, tambahkan kedua alamat ini persis, termasuk garis miring di akhir:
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

## Mengedit file Excel langsung

Boleh menambah, mengubah, atau menghapus baris. Aplikasi membacanya saat sinkron berikutnya.

- Baris baru cukup diisi **Tanggal, Jumlah, Kategori, Dompet**. Nama kategori atau dompet yang belum ada akan dibuatkan.
- Jangan mengubah judul kolom, nama sheet, atau kolom tersembunyi.
- Tutup file setelah selesai, supaya tidak menimpa catatan yang masuk dari HP.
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
| Perhitungan saldo, anggaran, laporan | `js/logic.js` |
| Formulir | `js/forms.js` |
| Halaman | `js/views/`, didaftarkan di `js/app.js` |
| Warna dan tata letak | `css/app.css` |
| Aturan penggabungan | `js/merge.js`, `js/sync.js` |

Contoh menambah kolom "Lokasi" pada transaksi: tambahkan `{ key: 'location', label: 'Lokasi', type: 'text', width: 20 }` ke `transactions` di `js/schema.js`, lalu `{ key: 'location', label: 'Lokasi', type: 'text', more: true }` ke `transactionForm` di `js/forms.js`. Kolomnya otomatis ikut ke Excel dan perangkat lain.

File JavaScript baru perlu ditambahkan ke daftar `FILES` di `sw.js` agar tersedia saat offline.

Tes (butuh Node.js 22 ke atas): `npm test`

## Lisensi pihak ketiga

[ExcelJS](https://github.com/exceljs/exceljs) (MIT), [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans) (OFL), [Lucide](https://lucide.dev) (ISC).
