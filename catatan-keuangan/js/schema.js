// Bentuk data aplikasi sekaligus bentuk sheet di Excel.
//
// Menambah kolom baru cukup menambah satu baris di "fields": kolom itu otomatis
// ikut tersimpan di perangkat, tertulis ke Excel, dan terbaca kembali.
import { hash, isDate, round2 } from './util.js';

export const TX_TYPES = {
  expense: 'Pengeluaran',
  income: 'Pemasukan',
  transfer: 'Transfer',
  debtIn: 'Pinjaman Masuk',
  debtOut: 'Pinjaman Keluar',
  assetBuy: 'Beli Aset',
  assetSell: 'Jual Aset',
};
export const CATEGORY_KINDS = { expense: 'Pengeluaran', income: 'Pemasukan' };
export const WALLET_TYPES = {
  cash: 'Tunai', bank: 'Rekening Bank', ewallet: 'E-Wallet', credit: 'Kartu Kredit', goal: 'Target Tabungan', other: 'Lainnya',
};
// Urutan ini juga menjadi urutan bagian di halaman Anggaran.
export const BUDGET_PERIODS = {
  daily: 'Harian', weekly: 'Mingguan', monthly: 'Bulanan', quarterly: '3 Bulanan', semester: '6 Bulanan', yearly: 'Tahunan', triennial: '3 Tahunan',
  interval: 'Atur Sendiri', custom: 'Tanggal Khusus', inherit: 'Ikut Induk',
};
export const BUDGET_SCOPES = { category: 'Kategori', all: 'Semua Pengeluaran', subs: 'Gabungan Sub-anggaran' };
export const TIME_UNITS = { day: 'Hari', week: 'Minggu', month: 'Bulan', year: 'Tahun' };
export const DEBT_KINDS = { debt: 'Hutang', loan: 'Piutang' };
// Jenis aset dan kelompoknya di neraca.
export const ASSET_TYPES = {
  deposit: 'Deposito', gold: 'Emas & Logam Mulia', securities: 'Saham & Reksa Dana', crypto: 'Kripto', pension: 'Dana Pensiun & JHT',
  rental: 'Properti Investasi', business: 'Usaha', home: 'Rumah & Tanah', vehicle: 'Kendaraan', valuable: 'Barang Berharga', other: 'Aset Lain',
};
export const ASSET_GROUPS = {
  liquid: { label: 'Aset lancar', types: ['deposit'] },
  invest: { label: 'Aset investasi', types: ['gold', 'securities', 'crypto', 'pension', 'rental', 'business'] },
  personal: { label: 'Aset yang dipakai', types: ['home', 'vehicle', 'valuable', 'other'] },
};
export const FREQUENCIES = { daily: 'Harian', weekly: 'Mingguan', monthly: 'Bulanan', yearly: 'Tahunan' };

// Jenis kolom: text | number | date | bool | enum (pakai options) | ref (menunjuk tabel lain).
// hidden: kolom disembunyikan di Excel. required: wajib terisi saat membaca Excel.
export const TABLES = {
  transactions: {
    sheet: 'Transaksi',
    fields: [
      { key: 'date', label: 'Tanggal', type: 'date', width: 12, required: true },
      { key: 'type', label: 'Jenis', type: 'enum', options: TX_TYPES, default: 'expense', width: 17 },
      { key: 'categoryId', label: 'Kategori', type: 'ref', table: 'categories', width: 24 },
      { key: 'amount', label: 'Jumlah', type: 'number', width: 16, required: true },
      { key: 'walletId', label: 'Dompet', type: 'ref', table: 'wallets', width: 18 },
      { key: 'toWalletId', label: 'Ke Dompet', type: 'ref', table: 'wallets', width: 18 },
      { key: 'note', label: 'Catatan', type: 'text', width: 40 },
      { key: 'eventId', label: 'Acara', type: 'ref', table: 'events', width: 18 },
      { key: 'debtId', label: 'Hutang/Piutang', type: 'ref', table: 'debts', width: 18 },
      { key: 'assetId', label: 'Aset', type: 'ref', table: 'assets', width: 18 },
      { key: 'recurringId', label: 'Berulang (ID)', type: 'text', hidden: true },
      { key: 'splitId', label: 'Struk (ID)', type: 'text', hidden: true }, // sama = bagian dari satu struk yang dipecah
      { key: 'createdAt', label: 'Dibuat', type: 'text', hidden: true },
    ],
  },
  wallets: {
    sheet: 'Dompet',
    nameKey: 'name',
    fields: [
      { key: 'name', label: 'Nama', type: 'text', width: 24, required: true },
      { key: 'type', label: 'Jenis', type: 'enum', options: WALLET_TYPES, default: 'cash', width: 18 },
      { key: 'initial', label: 'Saldo Awal', type: 'number', width: 16 },
      { key: 'icon', label: 'Ikon', type: 'text', width: 8, default: '👛' },
      { key: 'goalAmount', label: 'Target', type: 'number', width: 16 },
      { key: 'goalDate', label: 'Tanggal Target', type: 'date', width: 15 },
      { key: 'excluded', label: 'Di Luar Total', type: 'bool', width: 14 },
      { key: 'archived', label: 'Diarsipkan', type: 'bool', width: 12 },
    ],
  },
  categories: {
    sheet: 'Kategori',
    nameKey: 'name',
    fields: [
      { key: 'name', label: 'Nama', type: 'text', width: 26, required: true },
      { key: 'kind', label: 'Jenis', type: 'enum', options: CATEGORY_KINDS, default: 'expense', width: 16 },
      { key: 'parentId', label: 'Induk', type: 'ref', table: 'categories', width: 24 },
      { key: 'icon', label: 'Ikon', type: 'text', width: 8, default: '📦' },
    ],
  },
  budgets: {
    sheet: 'Anggaran',
    nameKey: 'name',
    fields: [
      { key: 'name', label: 'Nama', type: 'text', width: 26 },
      { key: 'parentId', label: 'Bagian Dari', type: 'ref', table: 'budgets', width: 24 }, // terisi = sub-anggaran
      { key: 'scope', label: 'Cakupan', type: 'enum', options: BUDGET_SCOPES, default: 'category', width: 23 },
      { key: 'categoryId', label: 'Kategori', type: 'ref', table: 'categories', width: 24 },
      { key: 'amount', label: 'Batas', type: 'number', width: 16 },
      { key: 'auto', label: 'Batas dari Sub', type: 'bool', width: 15 }, // batas = jumlah sub-anggarannya
      { key: 'period', label: 'Periode', type: 'enum', options: BUDGET_PERIODS, default: 'monthly', width: 16 },
      { key: 'every', label: 'Setiap', type: 'number', width: 8, default: 1 }, // hanya untuk periode Atur Sendiri
      { key: 'unit', label: 'Satuan', type: 'enum', options: TIME_UNITS, default: 'month', width: 10 },
      { key: 'start', label: 'Mulai', type: 'date', width: 12 }, // kosong = mengikuti kalender
      { key: 'end', label: 'Selesai', type: 'date', width: 12 }, // hanya untuk Tanggal Khusus
      { key: 'walletId', label: 'Dompet', type: 'ref', table: 'wallets', width: 18 }, // kosong = semua dompet
    ],
  },
  debts: {
    sheet: 'Hutang Piutang',
    nameKey: 'person',
    fields: [
      { key: 'person', label: 'Orang', type: 'text', width: 24, required: true },
      { key: 'kind', label: 'Jenis', type: 'enum', options: DEBT_KINDS, default: 'debt', width: 12 },
      { key: 'dueDate', label: 'Jatuh Tempo', type: 'date', width: 14 },
      { key: 'note', label: 'Catatan', type: 'text', width: 40 },
    ],
  },
  recurring: {
    sheet: 'Berulang',
    fields: [
      { key: 'type', label: 'Jenis', type: 'enum', options: TX_TYPES, default: 'expense', width: 17 },
      { key: 'categoryId', label: 'Kategori', type: 'ref', table: 'categories', width: 24 },
      { key: 'amount', label: 'Jumlah', type: 'number', width: 16, required: true },
      { key: 'walletId', label: 'Dompet', type: 'ref', table: 'wallets', width: 18 },
      { key: 'toWalletId', label: 'Ke Dompet', type: 'ref', table: 'wallets', width: 18 },
      { key: 'note', label: 'Catatan', type: 'text', width: 34 },
      { key: 'freq', label: 'Frekuensi', type: 'enum', options: FREQUENCIES, default: 'monthly', width: 12 },
      { key: 'interval', label: 'Setiap', type: 'number', width: 8, default: 1 },
      { key: 'start', label: 'Mulai', type: 'date', width: 12, required: true },
      { key: 'next', label: 'Berikutnya', type: 'date', width: 12 },
      { key: 'end', label: 'Berakhir', type: 'date', width: 12 },
      { key: 'auto', label: 'Catat Otomatis', type: 'bool', width: 15 },
      { key: 'paused', label: 'Dijeda', type: 'bool', width: 10 },
    ],
  },
  events: {
    sheet: 'Acara',
    nameKey: 'name',
    fields: [
      { key: 'name', label: 'Nama', type: 'text', width: 28, required: true },
      { key: 'icon', label: 'Ikon', type: 'text', width: 8, default: '🏝️' },
      { key: 'end', label: 'Selesai', type: 'date', width: 12 },
      { key: 'done', label: 'Sudah Selesai', type: 'bool', width: 14 },
    ],
  },
  assets: {
    sheet: 'Aset',
    nameKey: 'name',
    fields: [
      { key: 'name', label: 'Nama', type: 'text', width: 28, required: true },
      { key: 'type', label: 'Jenis', type: 'enum', options: ASSET_TYPES, default: 'other', width: 22 },
      { key: 'icon', label: 'Ikon', type: 'text', width: 8, default: '💎' },
      { key: 'cost', label: 'Harga Beli Awal', type: 'number', width: 18 }, // untuk aset yang sudah dimiliki sebelum mulai mencatat
      { key: 'note', label: 'Catatan', type: 'text', width: 36 },
    ],
  },
  // Riwayat nilai aset. Neraca memakai nilai terakhir sebelum tanggal yang dilihat.
  valuations: {
    sheet: 'Nilai Aset',
    fields: [
      { key: 'date', label: 'Tanggal', type: 'date', width: 12, required: true },
      { key: 'assetId', label: 'Aset', type: 'ref', table: 'assets', width: 28, required: true },
      { key: 'amount', label: 'Nilai', type: 'number', width: 18, required: true },
      { key: 'note', label: 'Catatan', type: 'text', width: 36 },
      { key: 'createdAt', label: 'Dibuat', type: 'text', hidden: true },
    ],
  },
};
export const TABLE_NAMES = Object.keys(TABLES);

export const emptyData = () => Object.fromEntries(TABLE_NAMES.map((t) => [t, {}]));

const COERCE = {
  text: (v) => (v === null || v === undefined ? '' : String(v)),
  ref: (v) => (v ? String(v) : ''),
  number: (v, f) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? round2(Number(v)) : f.default ?? 0),
  date: (v) => (v && isDate(String(v)) ? String(v) : ''),
  bool: (v) => v === true,
  enum: (v, f) => (Object.hasOwn(f.options, v) ? v : f.default),
};
// Menyeragamkan satu baris data supaya versi dari Excel dan dari perangkat bisa dibandingkan.
export function normalize(table, rec) {
  const out = { id: String(rec.id) };
  for (const f of TABLES[table].fields) {
    const v = rec[f.key];
    out[f.key] = (v === undefined || v === null || v === '') && f.default !== undefined ? f.default : COERCE[f.type](v, f);
  }
  if (table === 'transactions' || table === 'recurring') {
    if (out.type !== 'expense' && out.type !== 'income') out.categoryId = '';
    if (out.type !== 'transfer') out.toWalletId = '';
  }
  if (table === 'transactions' && out.type !== 'expense') out.splitId = '';
  if (table === 'budgets') {
    if (out.scope === 'category' && !out.categoryId) out.scope = 'all';
    if (out.scope !== 'category') out.categoryId = '';
    if (out.parentId) out.auto = false; // hanya anggaran induk yang bisa dihitung dari sub-nya
    if (out.auto) out.amount = 0;
    if (out.period !== 'interval') Object.assign(out, { every: 1, unit: 'month' });
  }
  out.updatedAt = rec.updatedAt || '';
  return out;
}

export const budgetTitle = (data, b) =>
  b.name || (b.categoryId ? data.categories[b.categoryId]?.name : '') || (b.scope === 'subs' ? 'Anggaran' : 'Semua pengeluaran');

// Menyesuaikan data yang disimpan versi lama aplikasi dengan kolom versi sekarang.
export const SCHEMA_ID = hash(JSON.stringify(TABLE_NAMES.map((t) => [t, TABLES[t].fields.map((f) => f.key)])));
export function upgrade(old) {
  const data = emptyData();
  for (const t of TABLE_NAMES) for (const id in old[t]) data[t][id] = normalize(t, old[t][id]);
  for (const b of Object.values(data.budgets)) b.name = budgetTitle(data, b);
  return data;
}

// Data awal. ID-nya tetap supaya laptop dan HP tidak membuat kategori ganda.
const cat = (id, name, icon, kind = 'expense', parentId = '') => ({ id: `cat-${id}`, name, icon, kind, parentId: parentId && `cat-${parentId}` });
export function defaultData() {
  const data = emptyData();
  const put = (table, recs) => recs.forEach((r) => { data[table][r.id] = normalize(table, r); });
  put('wallets', [{ id: 'dompet-tunai', name: 'Tunai', type: 'cash', icon: '💵' }]);
  put('categories', [
    cat('makan', 'Makan & Minum', '🍜'),
    cat('dapur', 'Belanja Dapur', '🥬', 'expense', 'makan'),
    cat('kafe', 'Kafe & Restoran', '☕', 'expense', 'makan'),
    cat('transport', 'Transportasi', '🛵'),
    cat('bensin', 'Bensin', '⛽', 'expense', 'transport'),
    cat('parkir', 'Parkir & Tol', '🅿️', 'expense', 'transport'),
    cat('ojek', 'Ojek & Taksi', '🚕', 'expense', 'transport'),
    cat('tagihan', 'Tagihan', '🧾'),
    cat('listrik', 'Listrik', '💡', 'expense', 'tagihan'),
    cat('air', 'Air', '🚿', 'expense', 'tagihan'),
    cat('internet', 'Internet & Pulsa', '📶', 'expense', 'tagihan'),
    cat('sewa', 'Sewa Rumah', '🏠', 'expense', 'tagihan'),
    cat('belanja', 'Belanja', '🛍️'),
    cat('kesehatan', 'Kesehatan', '💊'),
    cat('pendidikan', 'Pendidikan', '🎓'),
    cat('hiburan', 'Hiburan', '🎬'),
    cat('keluarga', 'Keluarga', '👪'),
    cat('sedekah', 'Sedekah & Hadiah', '🎁'),
    cat('cicilan', 'Cicilan & Asuransi', '💳'),
    cat('admin', 'Biaya Admin', '🏦'),
    cat('lain', 'Pengeluaran Lain', '📦'),
    cat('sesuai-keluar', 'Penyesuaian Saldo', '⚖️'),
    cat('gaji', 'Gaji', '💼', 'income'),
    cat('bonus', 'Bonus & THR', '🎉', 'income'),
    cat('usaha', 'Usaha', '🏪', 'income'),
    cat('investasi', 'Bunga & Investasi', '📈', 'income'),
    cat('pemberian', 'Pemberian', '🎁', 'income'),
    cat('pendapatan-lain', 'Pendapatan Lain', '💰', 'income'),
    cat('sesuai-masuk', 'Penyesuaian Saldo', '⚖️', 'income'),
  ]);
  return data;
}
