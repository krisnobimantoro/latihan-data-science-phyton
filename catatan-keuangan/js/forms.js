// Semua formulir pencatatan. Setiap fungsi membuka lembar, menyimpan, lalu menutupnya.
import { BUDGET_PERIODS, CATEGORY_KINDS, DEBT_KINDS, FREQUENCIES, WALLET_TYPES } from './schema.js';
import { debtStatus, nextAfter } from './logic.js';
import { store } from './store.js';
import { addDays, fmtDate, fmtMoney, round2, today, uid } from './util.js';
import { confirmSheet, formSheet, pick, toast } from './ui.js';
import { activeWallets, catInfo, categoryOptions, currentBalances, eventOptions, get, list, sortedCategories, walletOptions } from './views/common.js';

const entries = (o) => Object.entries(o).map(([value, label]) => ({ value, label }));
const lastWallet = () => {
  const id = localStorage.getItem('dompet-terakhir');
  return get('wallets', id) && !get('wallets', id).archived ? id : activeWallets().find((w) => w.type !== 'goal')?.id || activeWallets()[0]?.id || '';
};
const known = (id, fallback = '') => (get('categories', id) ? id : fallback);

// Menghapus dengan kesempatan membatalkan.
export async function removeWithUndo(message, records) {
  const saved = records.map(([table, id]) => [table, get(table, id)]).filter(([, r]) => r);
  await store.commit(({ remove }) => saved.forEach(([t, r]) => remove(t, r.id)));
  toast(message, { label: 'Urungkan', run: () => store.commit(({ put }) => saved.forEach(([t, r]) => put(t, r))) });
}

const categoryField = (kindOf) => ({
  key: 'categoryId', label: 'Kategori', type: 'pick', layout: 'chips', empty: '', required: 'Pilih kategori.',
  options: (v) => categoryOptions(kindOf(v)), createLabel: 'Kategori baru', onCreate: (v) => categoryForm({ kind: kindOf(v) }),
});

// ---------- Transaksi ----------
export function transactionForm(preset = {}, { after } = {}) {
  const editing = !!preset.id;
  const debt = preset.type === 'debtIn' || preset.type === 'debtOut';
  const value = { type: 'expense', date: today(), walletId: lastWallet(), categoryId: '', toWalletId: '', note: '', eventId: '', repeat: '', fee: 0, ...preset };
  const isTransfer = (v) => v.type === 'transfer';
  const save = async (v) => {
    const rec = { ...preset, ...v, id: preset.id || uid('t'), createdAt: preset.createdAt || new Date().toISOString() };
    delete rec.repeat;
    delete rec.fee;
    await store.commit(({ put }) => {
      put('transactions', rec);
      if (isTransfer(v) && v.fee > 0) put('transactions', { id: uid('t'), date: v.date, type: 'expense', amount: v.fee, categoryId: known('cat-admin', known('cat-lain')), walletId: v.walletId, note: 'Biaya transfer', createdAt: rec.createdAt });
      if (v.repeat) {
        const rule = { id: uid('r'), type: v.type, amount: v.amount, categoryId: v.categoryId, walletId: v.walletId, toWalletId: v.toWalletId, note: v.note, freq: v.repeat, interval: 1, start: v.date, auto: true };
        // Tanggal yang sudah lewat tidak diisi mundur; jadwal dimulai dari yang berikutnya.
        put('recurring', { ...rule, next: nextAfter(rule, v.date < today() ? addDays(today(), -1) : v.date) });
      }
      after?.({ put, rec });
    });
    if (v.type === 'expense' || v.type === 'income') localStorage.setItem('dompet-terakhir', v.walletId);
  };
  return formSheet({
    title: editing ? 'Ubah transaksi' : debt ? 'Pembayaran' : 'Catat transaksi',
    value,
    fields: [
      { key: 'type', label: 'Jenis', type: 'segmented', showIf: () => !debt, options: [{ value: 'expense', label: 'Pengeluaran' }, { value: 'income', label: 'Pemasukan' }, { value: 'transfer', label: 'Transfer' }] },
      { key: 'amount', label: 'Jumlah', type: 'amount', required: true },
      { ...categoryField((v) => v.type), showIf: (v) => !debt && !isTransfer(v) },
      { key: 'walletId', label: (v) => (isTransfer(v) ? 'Dari dompet' : 'Dompet'), type: 'pick', options: () => walletOptions(preset.walletId), required: debt ? false : 'Pilih dompet.', empty: debt ? 'Tidak memengaruhi saldo dompet' : undefined, createLabel: 'Dompet baru', onCreate: () => walletForm() },
      { key: 'toWalletId', label: 'Ke dompet', type: 'pick', showIf: isTransfer, options: () => walletOptions(preset.toWalletId), required: 'Pilih dompet tujuan.', check: (v) => (v.toWalletId === v.walletId ? 'Dompet asal dan tujuan harus berbeda.' : ''), createLabel: 'Dompet baru', onCreate: () => walletForm() },
      { key: 'fee', label: 'Biaya admin (bila ada)', type: 'amount', showIf: (v) => isTransfer(v) && !editing },
      { key: 'date', label: 'Tanggal', type: 'date', required: true, quick: true },
      { key: 'note', label: 'Catatan', type: 'text', placeholder: 'Misalnya: makan siang dengan tim' },
      ...(debt ? [] : [
        { key: 'eventId', label: 'Acara', type: 'pick', more: true, empty: 'Tidak ada', options: () => eventOptions(preset.eventId), createLabel: 'Acara baru', onCreate: () => eventForm() },
        ...(editing || after ? [] : [{ key: 'repeat', label: 'Ulangi otomatis', type: 'select', more: true, options: [{ value: '', label: 'Tidak diulang' }, { value: 'daily', label: 'Setiap hari' }, { value: 'weekly', label: 'Setiap minggu' }, { value: 'monthly', label: 'Setiap bulan' }, { value: 'yearly', label: 'Setiap tahun' }] }]),
      ]),
    ],
    onSubmit: async (v) => { await save(v); toast(editing ? 'Perubahan disimpan.' : 'Transaksi dicatat.'); },
    extra: editing
      ? [{ label: 'Hapus', icon: 'trash', style: 'danger-text', run: () => removeWithUndo('Transaksi dihapus.', [['transactions', preset.id]]) }]
      : debt || after ? [] : [{ label: 'Simpan & tambah lagi', run: async (v, { validate, reset }) => { if (validate()) { await save(v); toast('Transaksi dicatat.'); reset({ amount: 0, note: '', fee: 0 }); } return false; } }],
  });
}

// ---------- Dompet ----------
// Mengembalikan ID dompet yang disimpan, atau undefined bila dibatalkan.
export function walletForm(w = {}) {
  return new Promise((resolve) => {
    const id = w.id || uid('w');
    let saved;
    const dlg = formSheet({
      title: w.id ? 'Ubah dompet' : w.type === 'goal' ? 'Target tabungan baru' : 'Dompet baru',
      value: { type: 'bank', icon: w.type === 'goal' ? '🐷' : '🏦', name: '', initial: 0, goalAmount: 0, goalDate: '', excluded: false, archived: false, ...w },
      fields: [
        { key: 'name', label: 'Nama', type: 'text', required: true, placeholder: w.type === 'goal' ? 'Misalnya: Dana darurat' : 'Misalnya: BCA, GoPay', check: (v) => (list('wallets').some((x) => x.id !== id && x.name.toLowerCase() === v.name.trim().toLowerCase()) ? 'Nama ini sudah dipakai dompet lain.' : '') },
        { key: 'type', label: 'Jenis', type: 'select', options: entries(WALLET_TYPES) },
        { key: 'icon', label: 'Ikon', type: 'icon' },
        { key: 'initial', label: 'Saldo awal', type: 'amount', negative: true, hint: (v) => (v.type === 'credit' ? 'Untuk kartu kredit, isi tagihan berjalan sebagai angka minus.' : 'Saldo sebelum transaksi pertama yang Anda catat di sini.') },
        { key: 'goalAmount', label: 'Jumlah yang ingin dicapai', type: 'amount', required: true, showIf: (v) => v.type === 'goal' },
        { key: 'goalDate', label: 'Target tercapai pada', type: 'date', showIf: (v) => v.type === 'goal' },
        { key: 'excluded', label: 'Jangan hitung dalam total saldo', type: 'toggle' },
        { key: 'archived', label: 'Arsipkan', hint: 'Disembunyikan dari pilihan, riwayatnya tetap ada.', type: 'toggle', showIf: () => !!w.id },
      ],
      onSubmit: async (v) => { await store.commit(({ put }) => put('wallets', { ...w, ...v, name: v.name.trim(), id })); saved = id; toast('Dompet disimpan.'); },
      extra: w.id ? [{ label: 'Hapus', icon: 'trash', style: 'danger-text', run: () => deleteWallet(w) }] : [],
    });
    dlg.addEventListener('close', () => resolve(saved));
  });
}
async function deleteWallet(w) {
  const txs = list('transactions').filter((t) => t.walletId === w.id || t.toWalletId === w.id);
  const rules = list('recurring').filter((r) => r.walletId === w.id || r.toWalletId === w.id);
  const budgets = list('budgets').filter((b) => b.walletId === w.id);
  if (txs.length && !(await confirmSheet({
    title: `Hapus dompet ${w.name}?`,
    text: `${txs.length} transaksi di dompet ini ikut terhapus, termasuk transfer dari dan ke dompet lain. Kalau hanya ingin menyembunyikannya, pilih Arsipkan.`,
    ok: `Hapus dompet dan ${txs.length} transaksi`,
  }))) return false;
  await removeWithUndo('Dompet dihapus.', [['wallets', w.id], ...txs.map((t) => ['transactions', t.id]), ...rules.map((r) => ['recurring', r.id]), ...budgets.map((b) => ['budgets', b.id])]);
}
export function adjustForm(w) {
  const now = currentBalances()[w.id];
  formSheet({
    title: `Sesuaikan saldo ${w.name}`, value: { amount: 0 }, submit: 'Sesuaikan',
    fields: [{ key: 'amount', label: 'Saldo sebenarnya', type: 'amount', negative: true, hint: `Saldo tercatat sekarang ${fmtMoney(now)}. Selisihnya dicatat sebagai transaksi penyesuaian.` }],
    onSubmit: async (v) => {
      const diff = round2(v.amount - now);
      if (!diff) { toast('Saldo sudah sesuai.'); return; }
      const type = diff > 0 ? 'income' : 'expense';
      await store.commit(({ put }) => put('transactions', { id: uid('t'), date: today(), type, amount: Math.abs(diff), walletId: w.id, note: 'Penyesuaian saldo', createdAt: new Date().toISOString(), categoryId: type === 'income' ? known('cat-sesuai-masuk', known('cat-pendapatan-lain')) : known('cat-sesuai-keluar', known('cat-lain')) }));
      toast(`Saldo ${w.name} disesuaikan.`);
    },
  });
}

// ---------- Kategori ----------
export function categoryForm(c = {}) {
  return new Promise((resolve) => {
    const id = c.id || uid('c');
    const hasChildren = list('categories').some((x) => x.parentId === c.id);
    const used = c.id && categoryUsage(c.id).length > 0;
    let saved;
    const dlg = formSheet({
      title: c.id ? 'Ubah kategori' : 'Kategori baru',
      value: { kind: 'expense', icon: '📦', name: '', parentId: '', ...c },
      fields: [
        { key: 'kind', label: 'Jenis', type: 'segmented', options: entries(CATEGORY_KINDS), showIf: () => !used && !hasChildren },
        { key: 'name', label: 'Nama', type: 'text', required: true, check: (v) => (list('categories').some((x) => x.id !== id && x.kind === v.kind && x.name.toLowerCase() === v.name.trim().toLowerCase()) ? 'Nama ini sudah dipakai.' : '') },
        { key: 'icon', label: 'Ikon', type: 'icon' },
        { key: 'parentId', label: 'Bagian dari', type: 'pick', empty: 'Kategori utama', showIf: () => !hasChildren, options: (v) => sortedCategories(v.kind).filter((x) => x.id !== id).map((x) => ({ value: x.id, label: x.name, icon: x.icon })) },
      ],
      onSubmit: async (v) => { await store.commit(({ put }) => put('categories', { ...c, ...v, name: v.name.trim(), id })); saved = id; toast('Kategori disimpan.'); },
      extra: c.id ? [{ label: 'Hapus', icon: 'trash', style: 'danger-text', run: () => deleteCategory(c) }] : [],
    });
    dlg.addEventListener('close', () => resolve(saved));
  });
}
const categoryUsage = (id) => ['transactions', 'budgets', 'recurring'].flatMap((t) => list(t).filter((r) => r.categoryId === id).map((r) => [t, r]));
async function deleteCategory(c) {
  const usage = categoryUsage(c.id);
  let target = '';
  if (usage.length) {
    target = await pick({ title: `Pindahkan ${usage.length} catatan ke kategori…`, layout: 'chips', options: categoryOptions(c.kind).filter((o) => o.value !== c.id && o.group !== 'sering') });
    if (!target) return false;
  }
  await store.commit(({ put, remove }) => {
    usage.forEach(([t, r]) => put(t, { ...r, categoryId: target }));
    list('categories').filter((x) => x.parentId === c.id).forEach((x) => put('categories', { ...x, parentId: '' }));
    remove('categories', c.id);
  });
  toast(target ? `Kategori dihapus. Catatannya dipindah ke ${catInfo(target).name}.` : 'Kategori dihapus.');
}

// ---------- Anggaran ----------
export function budgetForm(b = {}) {
  formSheet({
    title: b.id ? 'Ubah anggaran' : 'Anggaran baru',
    value: { categoryId: '', amount: 0, period: 'monthly', start: '', end: '', walletId: '', ...b },
    fields: [
      { key: 'categoryId', label: 'Untuk kategori', type: 'pick', layout: 'chips', empty: 'Semua pengeluaran', options: () => categoryOptions('expense').filter((o) => o.group !== 'sering') },
      { key: 'amount', label: 'Batas pengeluaran', type: 'amount', required: true },
      { key: 'period', label: 'Periode', type: 'select', options: entries(BUDGET_PERIODS), hint: (v) => (v.period === 'custom' ? '' : 'Mulai lagi dari nol setiap periode baru.') },
      { key: 'start', label: 'Mulai', type: 'date', required: true, showIf: (v) => v.period === 'custom' },
      { key: 'end', label: 'Selesai', type: 'date', required: true, showIf: (v) => v.period === 'custom', check: (v) => (v.end < v.start ? 'Tanggal selesai harus setelah tanggal mulai.' : '') },
      { key: 'walletId', label: 'Hanya dari dompet', type: 'pick', empty: 'Semua dompet', more: true, options: () => walletOptions(b.walletId) },
    ],
    onSubmit: async (v) => { await store.commit(({ put }) => put('budgets', { ...b, ...v, id: b.id || uid('b') })); toast('Anggaran disimpan.'); },
    extra: b.id ? [{ label: 'Hapus', icon: 'trash', style: 'danger-text', run: () => removeWithUndo('Anggaran dihapus.', [['budgets', b.id]]) }] : [],
  });
}

// ---------- Hutang & piutang ----------
export function debtForm(d = {}) {
  const isNew = !d.id;
  formSheet({
    title: isNew ? 'Hutang atau piutang baru' : 'Ubah catatan',
    value: { kind: 'debt', person: '', amount: 0, walletId: lastWallet(), date: today(), dueDate: '', note: '', ...d },
    fields: [
      { key: 'kind', label: 'Jenis', type: 'segmented', showIf: () => isNew, options: [{ value: 'debt', label: 'Saya berhutang' }, { value: 'loan', label: 'Saya meminjamkan' }] },
      { key: 'person', label: (v) => (v.kind === 'debt' ? 'Berhutang kepada' : 'Dipinjam oleh'), type: 'text', required: true, list: [...new Set(list('debts').map((x) => x.person))] },
      { key: 'amount', label: 'Jumlah', type: 'amount', required: true, showIf: () => isNew },
      { key: 'walletId', label: (v) => (v.kind === 'debt' ? 'Uang masuk ke' : 'Uang diambil dari'), type: 'pick', showIf: () => isNew, options: () => walletOptions(), empty: 'Tidak memengaruhi saldo dompet' },
      { key: 'date', label: 'Tanggal pinjam', type: 'date', required: true, quick: true, showIf: () => isNew },
      { key: 'dueDate', label: 'Jatuh tempo', type: 'date' },
      { key: 'note', label: 'Catatan', type: 'text' },
    ],
    onSubmit: async (v) => {
      const id = d.id || uid('d');
      await store.commit(({ put }) => {
        put('debts', { ...d, person: v.person.trim(), kind: v.kind, dueDate: v.dueDate, note: v.note, id });
        if (isNew) put('transactions', { id: uid('t'), date: v.date, type: v.kind === 'debt' ? 'debtIn' : 'debtOut', amount: v.amount, walletId: v.walletId, debtId: id, note: v.note, createdAt: new Date().toISOString() });
      });
      toast('Catatan disimpan.');
    },
    extra: isNew ? [] : [{ label: 'Hapus', icon: 'trash', style: 'danger-text', run: async () => {
      const { txs } = debtStatus(store.data, d);
      if (!(await confirmSheet({ title: `Hapus ${DEBT_KINDS[d.kind].toLowerCase()} ${d.person}?`, text: `${txs.length} transaksi pinjaman dan pembayarannya ikut terhapus, sehingga saldo dompet berubah.`, ok: 'Hapus' }))) return false;
      await removeWithUndo('Catatan dihapus.', [['debts', d.id], ...txs.map((t) => ['transactions', t.id])]);
    } }],
  });
}
export function debtPayForm(d) {
  const { remaining } = debtStatus(store.data, d);
  transactionForm({ type: d.kind === 'debt' ? 'debtOut' : 'debtIn', amount: Math.max(0, remaining), debtId: d.id, note: '' });
}

// ---------- Berulang & tagihan ----------
export function recurringForm(r = {}) {
  const isTransfer = (v) => v.type === 'transfer';
  formSheet({
    title: r.id ? 'Ubah transaksi berulang' : 'Transaksi berulang baru',
    value: { type: 'expense', amount: 0, categoryId: '', walletId: lastWallet(), toWalletId: '', note: '', freq: 'monthly', interval: 1, start: today(), end: '', auto: false, paused: false, ...r },
    fields: [
      { key: 'type', label: 'Jenis', type: 'segmented', options: [{ value: 'expense', label: 'Pengeluaran' }, { value: 'income', label: 'Pemasukan' }, { value: 'transfer', label: 'Transfer' }] },
      { key: 'note', label: 'Nama', type: 'text', placeholder: 'Misalnya: Tagihan listrik' },
      { key: 'amount', label: 'Jumlah', type: 'amount', required: true },
      { ...categoryField((v) => v.type), showIf: (v) => !isTransfer(v) },
      { key: 'walletId', label: (v) => (isTransfer(v) ? 'Dari dompet' : 'Dompet'), type: 'pick', options: () => walletOptions(r.walletId), required: 'Pilih dompet.' },
      { key: 'toWalletId', label: 'Ke dompet', type: 'pick', showIf: isTransfer, options: () => walletOptions(r.toWalletId), required: 'Pilih dompet tujuan.', check: (v) => (v.toWalletId === v.walletId ? 'Dompet asal dan tujuan harus berbeda.' : '') },
      { key: 'freq', label: 'Frekuensi', type: 'select', options: entries(FREQUENCIES) },
      { key: 'interval', label: (v) => `Setiap berapa ${{ daily: 'hari', weekly: 'minggu', monthly: 'bulan', yearly: 'tahun' }[v.freq]}`, type: 'number', required: true, check: (v) => (Number.isInteger(v.interval) && v.interval >= 1 ? '' : 'Isi angka 1 atau lebih.') },
      { key: 'start', label: 'Mulai tanggal', type: 'date', required: true, hint: (v) => (v.start && v.interval >= 1 ? `Berikutnya ${fmtDate(nextDate(r, v))}` : '') },
      { key: 'end', label: 'Berakhir (boleh kosong)', type: 'date', check: (v) => (v.end && v.end < v.start ? 'Tanggal berakhir harus setelah tanggal mulai.' : '') },
      { key: 'auto', label: 'Catat otomatis', hint: 'Bila dimatikan, muncul sebagai tagihan yang Anda tandai lunas sendiri.', type: 'toggle' },
      { key: 'paused', label: 'Jeda', type: 'toggle', showIf: () => !!r.id },
    ],
    onSubmit: async (v) => { await store.commit(({ put }) => put('recurring', { ...r, ...v, id: r.id || uid('r'), next: nextDate(r, v) })); toast('Jadwal disimpan.'); },
    extra: r.id ? [{ label: 'Hapus', icon: 'trash', style: 'danger-text', run: () => removeWithUndo('Jadwal dihapus.', [['recurring', r.id]]) }] : [],
  });
}
// Jadwal lama mempertahankan tanggal berikutnya selama polanya tidak diubah.
function nextDate(r, v) {
  if (r.id && r.freq === v.freq && r.interval === v.interval && r.start === v.start) return r.next;
  return nextAfter(v, addDays(today(), -1));
}
export const skipBill = (r) => store.commit(({ put }) => put('recurring', { ...r, next: nextAfter(r, r.next) }));
export function payBill(r) {
  transactionForm(
    { type: r.type, amount: r.amount, categoryId: r.categoryId, walletId: r.walletId, toWalletId: r.toWalletId, note: r.note, recurringId: r.id },
    { after: ({ put }) => put('recurring', { ...r, next: nextAfter(r, r.next) }) },
  );
}

// ---------- Acara ----------
export function eventForm(ev = {}) {
  return new Promise((resolve) => {
    const id = ev.id || uid('e');
    let saved;
    const dlg = formSheet({
      title: ev.id ? 'Ubah acara' : 'Acara baru',
      value: { name: '', icon: '🏝️', end: '', done: false, ...ev },
      fields: [
        { key: 'name', label: 'Nama', type: 'text', required: true, placeholder: 'Misalnya: Mudik Lebaran', check: (v) => (list('events').some((x) => x.id !== id && x.name.toLowerCase() === v.name.trim().toLowerCase()) ? 'Nama ini sudah dipakai.' : '') },
        { key: 'icon', label: 'Ikon', type: 'icon' },
        { key: 'end', label: 'Berakhir (boleh kosong)', type: 'date' },
        { key: 'done', label: 'Sudah selesai', hint: 'Tidak lagi muncul di pilihan saat mencatat.', type: 'toggle', showIf: () => !!ev.id },
      ],
      onSubmit: async (v) => { await store.commit(({ put }) => put('events', { ...ev, ...v, name: v.name.trim(), id })); saved = id; toast('Acara disimpan.'); },
      extra: ev.id ? [{ label: 'Hapus', icon: 'trash', style: 'danger-text', run: async () => {
        const linked = list('transactions').filter((t) => t.eventId === ev.id);
        await store.commit(({ put, remove }) => { linked.forEach((t) => put('transactions', { ...t, eventId: '' })); remove('events', ev.id); });
        toast('Acara dihapus. Transaksinya tetap ada.');
      } }] : [],
    });
    dlg.addEventListener('close', () => resolve(saved));
  });
}
