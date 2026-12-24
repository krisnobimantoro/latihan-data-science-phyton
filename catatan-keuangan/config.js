// Pengaturan aplikasi yang boleh Anda ubah.
export const CONFIG = {
  // OAuth Client ID dari Google Cloud Console (lihat README, langkah 2).
  // Client ID memang bersifat publik, jadi aman disimpan di sini.
  // Jangan pernah menaruh "Client secret" di file ini; aplikasi tidak membutuhkannya.
  googleClientId: '337167653243-9a48ggvk8uomcpr90uhctms70kn5t9nf.apps.googleusercontent.com',

  // Nama file Excel saat pertama kali dibuat di Google Drive.
  // Setelah dibuat, file boleh diganti nama atau dipindah folder langsung di Drive.
  namaFile: 'Catatan Keuangan.xlsx',

  // Mata uang dan format angka.
  mataUang: 'IDR',
  lokal: 'id-ID',
};
