// Langkah sinkronisasi. Tidak menyentuh tampilan; semua ketergantungan diterima sebagai
// parameter sehingga bisa diuji dengan Google Drive tiruan (tests/sync.test.js).
import { emptyData } from './schema.js';
import { dropUnusedDefaults, merge3, sameData } from './merge.js';

const missing = (from, to) => Object.keys(from.transactions).filter((id) => !to.transactions[id]);

async function stillThere(drive, id) {
  try {
    const file = await drive.head(id);
    return file.trashed ? null : file;
  } catch (e) {
    if (e.kind === 'hilang') return null;
    throw e;
  }
}

// confirmDelete(jumlah) dipanggil bila sinkronisasi akan menghapus banyak transaksi di perangkat ini.
// Jawabannya: 'hapus', 'pulihkan', atau 'batal'.
export async function runSync({ drive, store, excel, confirmDelete }) {
  let justCreated = null;
  for (let round = 0; round < 8; round++) {
    const { data: local, base: savedBase, sync } = await store.readAll();
    // Hasil pencarian Drive kadang terlambat beberapa detik, jadi file yang sudah dikenal dicek langsung.
    let file = (await drive.locate()) || (sync.fileId && (await stillThere(drive, sync.fileId)));

    if (!file) {
      file = await drive.create(await excel.build(local));
      justCreated = file.id;
      await store.commitSync({ snapshot: local, merged: local, base: local, sync: { fileId: file.id, rev: file.rev, extras: false } });
      continue; // periksa lagi: bisa jadi perangkat lain membuat file pada saat yang sama
    }

    const sameFile = file.id === sync.fileId;
    const base = sameFile ? savedBase : null;
    const seen = sameFile && base && file.rev === sync.rev;
    if (seen && sameData(local, base)) return { file };

    // Ambil isi file, kecuali versi ini sudah kita kenal dan tidak ada sheet tambahan yang perlu dijaga.
    let remote = base, bytes = null, dirty = false, extras = !!sync.extras;
    if (!seen || extras) {
      bytes = await drive.download(file.id);
      if ((await drive.head(file.id)).rev !== file.rev) continue; // berubah di tengah unduhan
      ({ data: remote, dirty, extras } = await excel.parse(bytes, base));
    }

    const mine = base ? local : dropUnusedDefaults(local, remote);
    let ancestor = base || emptyData();
    let merged = merge3(ancestor, mine, remote);

    const lost = missing(local, merged);
    if (lost.length > 10 && lost.length > Object.keys(local.transactions).length * 0.2) {
      const answer = await confirmDelete(lost.length);
      if (answer === 'batal') return { file, cancelled: true };
      if (answer === 'pulihkan') {
        const transactions = { ...ancestor.transactions };
        lost.forEach((id) => delete transactions[id]);
        ancestor = { ...ancestor, transactions };
        merged = merge3(ancestor, mine, remote);
      }
    }

    if (!dirty && sameData(merged, remote)) {
      await store.commitSync({ snapshot: local, merged, base: remote, sync: { fileId: file.id, rev: file.rev, extras } });
    } else {
      const output = await excel.build(merged, extras ? bytes : null);
      if ((await drive.head(file.id)).rev !== file.rev) continue; // didahului perangkat lain, ulangi
      const saved = await drive.upload(file.id, output);

      // Drive tidak punya fitur "simpan hanya jika belum berubah". Bila perangkat lain sempat menyimpan
      // tepat sebelum kita, versinya tertimpa tetapi masih ada di riwayat: ambil dan gabungkan.
      const history = await drive.revisions(file.id);
      const parent = history.indexOf(file.rev), ours = history.indexOf(saved.rev);
      let final = merged;
      for (const rev of parent >= 0 && ours > parent ? history.slice(parent + 1, ours) : []) {
        const { data } = await excel.parse(await drive.downloadRevision(file.id, rev), remote);
        final = merge3(remote, final, data);
      }
      await store.commitSync({ snapshot: local, merged: final, base: merged, sync: { fileId: file.id, rev: saved.rev, extras } });
    }
    // Kembaran yang baru saja kita buat pada saat bersamaan dengan perangkat lain; isinya sudah tergabung.
    if (justCreated && justCreated !== file.id) {
      await drive.trash(justCreated);
      justCreated = null;
    }
  }
  throw new Error('File sedang sering berubah. Sinkronisasi akan dicoba lagi.');
}
