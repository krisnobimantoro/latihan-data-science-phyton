// Penggabungan tiga arah, cara yang sama dengan Git:
//   base   = isi file terakhir kali perangkat ini selesai sinkron
//   local  = isi perangkat ini sekarang
//   remote = isi file di Drive sekarang
// Dengan base, kita tahu siapa yang mengubah apa. Karena itu baris yang dihapus atau
// diedit langsung di Excel juga terbaca sebagai perubahan yang sah.
import { TABLES, TABLE_NAMES, emptyData, defaultData } from './schema.js';

export function sameRecord(table, a, b) {
  if (!a || !b) return !a && !b;
  return TABLES[table].fields.every((f) => a[f.key] === b[f.key]);
}
export function sameData(a, b) {
  return TABLE_NAMES.every((t) => {
    const x = a[t] || {}, y = b[t] || {};
    const ids = Object.keys(x);
    return ids.length === Object.keys(y).length && ids.every((id) => sameRecord(t, x[id], y[id]));
  });
}

const newer = (l, r) => (l.updatedAt > r.updatedAt ? l : r);

export function merge3(base, local, remote) {
  const out = emptyData();
  for (const t of TABLE_NAMES) {
    const B = base[t] || {}, L = local[t] || {}, R = remote[t] || {};
    for (const id of new Set([...Object.keys(R), ...Object.keys(L)])) {
      const b = B[id], l = L[id], r = R[id];
      let win;
      if (sameRecord(t, l, r)) win = newer(l, r);
      else if (sameRecord(t, l, b)) win = r; // hanya Drive yang berubah
      else if (sameRecord(t, r, b)) win = l; // hanya perangkat ini yang berubah
      else win = l && r ? newer(l, r) : l || r; // bentrok: terbaru menang; hapus vs edit: edit menang
      if (win) out[t][id] = win;
    }
  }
  mergeSplits(base.transactions || {}, local.transactions || {}, remote.transactions || {}, out.transactions);
  return out;
}

// Struk yang dipecah harus utuh. Bila dua perangkat mengubah struk yang sama, ambil seluruhnya dari yang
// terbaru; mencampur bagian dari keduanya bisa membuat jumlahnya tidak lagi cocok dengan struk.
function mergeSplits(B, L, R, out) {
  const splits = new Map();
  for (const side of [B, L, R]) for (const t of Object.values(side)) if (t.splitId) (splits.get(t.splitId) || splits.set(t.splitId, new Set()).get(t.splitId)).add(t.id);
  const latest = (side, ids) => ids.reduce((m, id) => (side[id]?.updatedAt > m ? side[id].updatedAt : m), '');
  for (const set of splits.values()) {
    const ids = [...set];
    const changed = (side) => ids.some((id) => !sameRecord('transactions', side[id], B[id]));
    if (!changed(L) || !changed(R) || ids.every((id) => sameRecord('transactions', L[id], R[id]))) continue;
    // Hapus vs edit: edit menang, sama seperti transaksi biasa.
    const gone = (side) => ids.every((id) => !side[id]);
    const win = gone(R) || (!gone(L) && latest(L, ids) > latest(R, ids)) ? L : R;
    for (const id of ids) if (win[id]) out[id] = win[id]; else delete out[id];
  }
}

// Saat perangkat baru pertama kali terhubung ke file yang sudah ada, kategori bawaan yang
// belum disentuh dan sudah tidak ada di file jangan dimunculkan lagi.
export function dropUnusedDefaults(local, remote) {
  const defaults = defaultData();
  const used = new Set();
  for (const t of ['transactions', 'budgets', 'recurring'])
    for (const r of Object.values(local[t])) [r.categoryId, r.walletId, r.toWalletId].forEach((id) => id && used.add(id));
  for (const c of Object.values(local.categories)) if (c.updatedAt && c.parentId) used.add(c.parentId);
  const out = { ...local };
  for (const t of ['wallets', 'categories']) {
    out[t] = Object.fromEntries(
      Object.entries(local[t]).filter(([id, r]) => !(defaults[t][id] && !r.updatedAt && !remote[t][id] && !used.has(id))),
    );
  }
  return out;
}
