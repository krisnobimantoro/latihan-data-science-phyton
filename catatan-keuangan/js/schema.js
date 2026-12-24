// Bentuk data aplikasi sekaligus bentuk sheet di Excel.
//
// Menambah kolom baru cukup menambah satu baris di "fields": kolom itu otomatis
// ikut tersimpan di perangkat, tertulis ke Excel, dan terbaca kembali.
import { round2, isDate } from './util.js';

export const TX_TYPES = {
  expense: 'Pengeluaran',
  income: 'Pemasukan',
  transfer: 'Transfer',
  debtIn: 'Pinjaman Masuk',
  debtOut: 'Pinjaman Keluar',
};
export const CATEGORY_KINDS = { expense: 'Pengeluaran', income: 'Pemasukan' };
export const WALLET_TYPES = {
  cash: 'Tunai', bank: 'Rekening Bank', ewallet: 'E-Wallet', credit: 'Kartu Kredit', goal: 'Target Tabungan', other: 'Lainnya',
};
export const BUDGET_PERIODS = { weekly: 'Mingguan', monthly: 'Bulanan', yearly: 'Tahunan', custom: 'Tanggal Khusus' };
export const DEBT_KINDS = { debt: 'Hutang', loan: 'Piutang' };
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
      { key: 'recurringId', label: 'Berulang (ID)', type: 'text', hidden: true },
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
    fields: [
      { key: 'categoryId', label: 'Kategori', type: 'ref', table: 'categories', width: 24 }, // kosong = semua pengeluaran
      { key: 'amount', label: 'Batas', type: 'number', width: 16, required: true },
      { key: 'period', label: 'Periode', type: 'enum', options: BUDGET_PERIODS, default: 'monthly', width: 16 },
      { key: 'start', label: 'Mulai', type: 'date', width: 12 },
      { key: 'end', label: 'Selesai', type: 'date', width: 12 },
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
  out.updatedAt = rec.updatedAt || '';
  return out;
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
