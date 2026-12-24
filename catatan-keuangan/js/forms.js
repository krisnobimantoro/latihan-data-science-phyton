// Semua formulir pencatatan. Setiap fungsi membuka lembar, menyimpan, lalu menutupnya.
import { ASSET_TYPES, BUDGET_PERIODS, CATEGORY_KINDS, DEBT_KINDS, FREQUENCIES, normalize, TIME_UNITS, WALLET_TYPES } from './schema.js';
import { assetTxs, assetValue, assetValuations, budgetPlan, budgetRange, budgetSubs, categoryFamily, debtStatus, nextAfter, splitIndex, splitKey, splitPlan, splitTotal, subShare, usualSpending } from './logic.js';
import { partsOf, splitField } from './split.js';
import { store } from './store.js';
import { addDays, fmtDate, fmtMoney, fmtRange, round2, today, uid } from './util.js';
import { choose, confirmSheet, formSheet, pick, toast } from './ui.js';
import { activeWallets, catInfo, categoryOptions, currentBalances, eventOptions, get, list, mainBudgets, sortedCategories, walletOptions } from './views/common.js';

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
  const asset = preset.type === 'assetBuy' || preset.type === 'assetSell' ? get('assets', preset.assetId) || { name: 'aset' } : null;
  const special = debt || !!asset;
  const value = { type: 'expense', date: today(), walletId: lastWallet(), categoryId: '', toWalletId: '', note: '', eventId: '', repeat: '', fee: 0, soldOut: false, parts: null, ...preset };
  const isTransfer = (v) => v.type === 'transfer';
  // Struk yang dipecah dibuka utuh, dari bagian mana pun yang ditekan.
  const siblings = (data) => (editing && splitIndex(data).get(splitKey(preset))) || [];
  const opened = siblings(store.data);
  if (opened.length) Object.assign(value, { amount: splitTotal(opened), parts: partsOf(opened) });
  const isSplit = (v) => v.type === 'expense' && !!v.parts;
  // Membayar hutang sendiri, atau menerima pembayaran piutang: bunganya dicatat terpisah dari pokok.
  const owner = debt && get('debts', preset.debtId);
  const repayment = !editing && owner && (owner.kind === 'debt') === (preset.type === 'debtOut');
  const feeRecord = (v) => {
    if (isTransfer(v)) return { type: 'expense', categoryId: known('cat-admin', known('cat-lain')), note: 'Biaya transfer' };
    if (owner?.kind === 'loan') return { type: 'income', categoryId: known('cat-investasi', known('cat-pendapatan-lain')), note: `Bunga dari ${owner.person}` };
    return { type: 'expense', categoryId: known('cat-cicilan', known('cat-lain')), note: `Bunga dan biaya ${owner?.person || ''}`.trim() };
  };
  const save = async (v) => {
    const rec = { ...preset, ...v, id: preset.id || uid('t'), createdAt: preset.createdAt || new Date().toISOString(), splitId: '' };
    for (const k of ['repeat', 'fee', 'soldOut', 'parts']) delete rec[k];
    await store.commit(({ put, remove, data }) => {
      const before = siblings(data);
      const recs = isSplit(v) ? splitRecords(rec, v, before) : [rec];
      before.forEach((t) => remove('transactions', t.id));
      recs.forEach((x) => put('transactions', x));
      if (v.fee > 0 && (isTransfer(v) || repayment)) put('transactions', { ...feeRecord(v), id: uid('t'), date: v.date, amount: v.fee, walletId: v.walletId, createdAt: rec.createdAt });
      // Terjual habis: nilainya ditutup menjadi nol walau harga jual berbeda dari nilai tercatat.
      if (v.soldOut) put('valuations', valuation(preset.assetId, v.date, 0, 'Terjual habis', 1));
      if (v.repeat && !isSplit(v)) {
        const rule = { id: uid('r'), type: v.type, amount: v.amount, categoryId: v.categoryId, walletId: v.walletId, toWalletId: v.toWalletId, note: v.note, freq: v.repeat, interval: 1, start: v.date, auto: true };
        // Tanggal yang sudah lewat tidak diisi mundur; jadwal dimulai dari yang berikutnya.
        put('recurring', { ...rule, next: nextAfter(rule, v.date < today() ? addDays(today(), -1) : v.date) });
      }
      after?.({ put, rec });
    });
    if (v.type === 'expense' || v.type === 'income') localStorage.setItem('dompet-terakhir', v.walletId);
  };
  const splitRecords = (rec, v, before) => {
    const splitId = (before.length && preset.splitId) || uid('s');
    const start = Date.parse(before[0]?.createdAt || rec.createdAt) || Date.now();
    const { rows } = splitPlan(v.amount, v.parts);
    // Transaksi biasa yang baru dipecah tetap memakai ID-nya untuk bagian pertama.
    const ids = rows.map((p, i) => p.id || (i === 0 && editing && !opened.length ? preset.id : uid('t')));
    return rows.map((p, i) => {
      const old = before.find((t) => t.id === p.id);
      const note = old && old.note !== preset.note && v.note === preset.note ? old.note : v.note; // catatan per bagian dari Excel
      return { ...rec, id: ids[i], categoryId: p.categoryId, amount: p.amount, note, splitId, createdAt: new Date(start + i).toISOString() }; // selisih 1 ms menjaga urutan
    });
  };
  return formSheet({
    title: asset ? `${preset.type === 'assetBuy' ? 'Beli' : 'Jual'} ${asset.name}` : editing ? 'Ubah transaksi' : debt ? 'Pembayaran' : 'Catat transaksi',
    value,
    fields: [
      { key: 'type', label: 'Jenis', type: 'segmented', showIf: () => !special, options: [{ value: 'expense', label: 'Pengeluaran' }, { value: 'income', label: 'Pemasukan' }, { value: 'transfer', label: 'Transfer' }] },
      { key: 'amount', label: (v) => (repayment ? 'Pokok' : isSplit(v) ? 'Total struk' : 'Jumlah'), type: 'amount', required: true },
      { ...categoryField((v) => v.type), showIf: (v) => !special && !isTransfer(v) && !isSplit(v) },
      splitField({ showIf: (v) => !special && v.type === 'expense', options: (v) => categoryOptions(v.type), onCreate: (v) => categoryForm({ kind: v.type }) }),
      { key: 'walletId', label: (v) => (isTransfer(v) || v.type === 'assetBuy' ? 'Dari dompet' : v.type === 'assetSell' ? 'Uang masuk ke' : 'Dompet'), type: 'pick', options: () => walletOptions(preset.walletId), required: debt ? false : 'Pilih dompet.', empty: debt ? 'Tidak memengaruhi saldo dompet' : undefined, createLabel: 'Dompet baru', onCreate: () => walletForm() },
      { key: 'toWalletId', label: 'Ke dompet', type: 'pick', showIf: isTransfer, options: () => walletOptions(preset.toWalletId), required: 'Pilih dompet tujuan.', check: (v) => (v.toWalletId === v.walletId ? 'Dompet asal dan tujuan harus berbeda.' : ''), createLabel: 'Dompet baru', onCreate: () => walletForm() },
      { key: 'fee', label: (v) => (isTransfer(v) ? 'Biaya admin (bila ada)' : 'Bunga dan biaya (bila ada)'), type: 'amount', compact: true, showIf: (v) => (isTransfer(v) && !editing) || repayment, hint: (v) => (repayment ? `Dicatat sebagai ${owner.kind === 'debt' ? 'pengeluaran' : 'pemasukan'}, tidak mengurangi ${owner.kind === 'debt' ? 'hutang' : 'piutang'}.` : '') },
      { key: 'soldOut', label: 'Semuanya terjual', hint: 'Nilai aset ini menjadi nol.', type: 'toggle', showIf: (v) => v.type === 'assetSell' && !editing },
      { key: 'date', label: 'Tanggal', type: 'date', required: true, quick: true },
      { key: 'note', label: 'Catatan', type: 'text', placeholder: 'Misalnya: makan siang dengan tim' },
      ...(special ? [] : [
        { key: 'eventId', label: 'Acara', type: 'pick', more: true, empty: 'Tidak ada', options: () => eventOptions(preset.eventId), createLabel: 'Acara baru', onCreate: () => eventForm() },
        ...(editing || after ? [] : [{ key: 'repeat', label: 'Ulangi otomatis', type: 'select', more: true, showIf: (v) => !isSplit(v), options: [{ value: '', label: 'Tidak diulang' }, { value: 'daily', label: 'Setiap hari' }, { value: 'weekly', label: 'Setiap minggu' }, { value: 'monthly', label: 'Setiap bulan' }, { value: 'yearly', label: 'Setiap tahun' }] }]),
      ]),
    ],
    onSubmit: async (v) => { await save(v); toast(editing ? 'Perubahan disimpan.' : 'Transaksi dicatat.'); },
    extra: editing
      ? [{ label: 'Hapus', icon: 'trash', style: 'danger-text', run: () => removeWithUndo('Transaksi dihapus.', (opened.length ? opened : [preset]).map((t) => ['transactions', t.id])) }]
      : special || after ? [] : [{ label: 'Simpan & tambah lagi', run: async (v, { validate, reset }) => { if (validate()) { await save(v); toast('Transaksi dicatat.'); reset({ amount: 0, note: '', fee: 0, parts: null }); } return false; } }],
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
  const now = today();
  const kids = b.id ? budgetSubs(store.data, b) : [];
  const parent = (v) => get('budgets', v.parentId);
  const byCategory = (v) => !!v.parentId || v.scope === 'category';
  const draft = (v) => normalize('budgets', { ...v, id: b.id || 'baru', scope: v.parentId ? 'category' : v.scope });
  const categories = (v) => {
    const all = categoryOptions('expense').filter((o) => o.group !== 'sering');
    const p = parent(v);
    if (p?.scope !== 'category') return all;
    const family = categoryFamily(store.data, p.categoryId); // sub dari anggaran Tagihan hanya boleh subkategori Tagihan
    return all.filter((o) => o.value !== p.categoryId && family.has(o.value));
  };
  const periodHint = (v) => {
    if (v.period === 'custom') return '';
    const d = draft(v), p = parent(v), notes = [];
    if (v.period !== 'daily') notes.push(`Sekarang berjalan ${fmtRange(...Object.values(budgetRange(budgetPlan(store.data, d), now)))}.`);
    if (p && v.period !== 'inherit' && v.amount > 0) notes.push(`Setara ${fmtMoney(subShare(store.data, d, p, now))} dalam periode ${p.name}.`);
    return notes.join(' ');
  };
  const nameOf = (v) => {
    if (v.name.trim()) return v.name.trim();
    const base = byCategory(v) ? catInfo(v.categoryId).name : 'Semua pengeluaran';
    const taken = !v.parentId && mainBudgets().some((x) => x.id !== b.id && x.name.toLowerCase() === base.toLowerCase());
    return taken ? `${base} (${BUDGET_PERIODS[v.period].toLowerCase()})` : base;
  };
  formSheet({
    title: b.id ? 'Ubah anggaran' : b.parentId ? `Sub-anggaran ${parent(b).name}` : 'Anggaran baru',
    value: { name: '', parentId: '', scope: 'category', categoryId: '', amount: 0, auto: false, period: b.parentId ? 'inherit' : 'monthly', every: 1, unit: 'month', start: '', end: '', walletId: '', ...b },
    onChange: (v, key) => { if (key === 'scope') v.auto = v.scope === 'subs'; },
    fields: [
      { key: 'scope', label: 'Cakupan', type: 'segmented', showIf: (v) => !v.parentId, options: [{ value: 'category', label: 'Kategori' }, { value: 'all', label: 'Semua' }, { value: 'subs', label: 'Gabungan' }],
        hint: (v) => ({ category: 'Satu kategori beserta subkategorinya.', all: 'Seluruh pengeluaran, apa pun kategorinya.', subs: 'Kelompok bebas berisi beberapa sub-anggaran, misalnya "Kebutuhan rumah".' }[v.scope]) },
      { key: 'categoryId', label: 'Kategori', type: 'pick', layout: 'chips', required: 'Pilih kategori.', showIf: byCategory, options: categories, createLabel: 'Kategori baru',
        onCreate: (v) => categoryForm({ kind: 'expense', parentId: parent(v)?.scope === 'category' ? parent(v).categoryId : '' }),
        check: (v) => (v.parentId && budgetSubs(store.data, parent(v)).some((x) => x.id !== b.id && x.categoryId === v.categoryId) ? 'Kategori ini sudah punya sub-anggaran di sini.' : '') },
      { key: 'name', label: 'Nama', type: 'text', placeholder: 'Boleh kosong, mengikuti kategori', check: (v) => {
        const name = v.name.trim().toLowerCase();
        if (!name) return !v.parentId && v.scope === 'subs' ? 'Beri nama untuk kelompok ini.' : '';
        return !v.parentId && mainBudgets().some((x) => x.id !== b.id && x.name.toLowerCase() === name) ? 'Nama ini sudah dipakai.' : '';
      } },
      { key: 'auto', label: 'Batas = jumlah sub-anggaran', hint: 'Batasnya ikut berubah saat sub-anggaran ditambah atau diubah.', type: 'toggle', showIf: (v) => !v.parentId },
      { key: 'amount', label: 'Batas pengeluaran', type: 'amount', required: true, showIf: (v) => !v.auto || !!v.parentId, hint: (v) => {
        const usual = byCategory(v) && !v.categoryId ? null : v.scope === 'subs' && !v.parentId && !kids.length ? null : usualSpending(store.data, draft(v), now);
        return usual ? `Kebiasaan Anda sekitar ${fmtMoney(Math.round(usual / 1000) * 1000)} per periode.` : '';
      } },
      { key: 'period', label: 'Periode', type: 'select', hint: periodHint, options: (v) => entries(BUDGET_PERIODS).filter((o) => (o.value === 'inherit' ? !!v.parentId : true)).map((o) => ({ ...o, label: { inherit: `Sama dengan ${parent(v)?.name || 'induk'}`, interval: 'Atur sendiri, berulang', custom: 'Tanggal khusus, sekali saja' }[o.value] || o.label })).sort((x, y) => (y.value === 'inherit') - (x.value === 'inherit')) },
      { key: 'every', label: 'Diulang setiap', type: 'number', showIf: (v) => v.period === 'interval', check: (v) => (Number.isInteger(v.every) && v.every >= 1 ? '' : 'Isi angka 1 atau lebih.') },
      { key: 'unit', label: 'Satuan', type: 'select', options: entries(TIME_UNITS), showIf: (v) => v.period === 'interval' },
      { key: 'start', label: (v) => (v.period === 'custom' || v.period === 'interval' ? 'Mulai' : 'Awal periode (boleh kosong)'), type: 'date', showIf: (v) => v.period !== 'daily' && v.period !== 'inherit',
        hint: (v) => (v.period === 'custom' || v.period === 'interval' ? '' : 'Isi bila tidak mengikuti kalender, misalnya tanggal gajian.'),
        check: (v) => (!v.start && (v.period === 'custom' || v.period === 'interval') ? 'Pilih tanggal mulai.' : '') },
      { key: 'end', label: 'Selesai', type: 'date', required: true, showIf: (v) => v.period === 'custom', check: (v) => (v.end < v.start ? 'Tanggal selesai harus setelah tanggal mulai.' : '') },
      { key: 'parentId', label: 'Bagian dari', type: 'pick', more: true, empty: 'Anggaran utama', showIf: () => !kids.length, options: () => mainBudgets().filter((x) => x.id !== b.id).map((x) => ({ value: x.id, label: x.name, icon: x.categoryId ? catInfo(x.categoryId).icon : '🗂️' })) },
      { key: 'walletId', label: 'Hanya dari dompet', type: 'pick', empty: 'Semua dompet', more: true, options: () => walletOptions(b.walletId) },
    ],
    onSubmit: async (v) => {
      const id = b.id || uid('b');
      await store.commit(({ put }) => put('budgets', { ...draft(v), name: nameOf(v), id }));
      const target = v.parentId || id;
      toast(v.parentId ? 'Sub-anggaran disimpan.' : 'Anggaran disimpan.', b.id ? undefined : { label: v.parentId ? 'Tambah lagi' : 'Tambah sub-anggaran', run: () => budgetForm({ parentId: target }) });
    },
    extra: b.id ? [{ label: 'Hapus', icon: 'trash', style: 'danger-text', run: () => deleteBudget(b, kids) }] : [],
  });
}
async function deleteBudget(b, kids) {
  let answer = 'semua';
  if (kids.length) {
    answer = await choose({ title: `Hapus ${b.name}?`, text: `Anggaran ini punya ${kids.length} sub-anggaran. Transaksinya tidak ikut terhapus.`, choices: [
      { value: 'semua', label: `Hapus beserta ${kids.length} sub-anggaran`, style: 'danger' }, { value: 'lepas', label: 'Hapus induknya saja' }, { value: '', label: 'Batal' }] });
    if (!answer) return false;
  }
  if (answer === 'semua') { await removeWithUndo('Anggaran dihapus.', [b, ...kids].map((x) => ['budgets', x.id])); return; }
  await store.commit(({ put, remove }) => {
    kids.forEach((x) => { const p = budgetPlan(store.data, x); put('budgets', { ...x, parentId: '', period: p.period, every: p.every, unit: p.unit, start: p.start, end: p.end, walletId: p.walletId }); });
    remove('budgets', b.id);
  });
  toast('Induk dihapus. Sub-anggarannya kini berdiri sendiri.');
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
      { key: 'amount', label: d.walletId === '' ? 'Sisa pokok sekarang' : 'Jumlah', type: 'amount', required: true, showIf: () => isNew },
      { key: 'walletId', label: (v) => (v.kind === 'debt' ? 'Uang masuk ke' : 'Uang diambil dari'), type: 'pick', showIf: () => isNew, options: () => walletOptions(), empty: 'Tidak memengaruhi saldo dompet', hint: 'Untuk pinjaman yang sudah ada sebelum Anda mulai mencatat, pilih "Tidak memengaruhi saldo dompet".' },
      { key: 'date', label: 'Tanggal pinjam', type: 'date', required: true, quick: true, showIf: () => isNew },
      { key: 'dueDate', label: 'Jatuh tempo atau lunas pada', type: 'date', hint: 'Lebih dari setahun lagi berarti kewajiban jangka panjang di neraca.' },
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

// ---------- Aset ----------
const ASSET_ICONS = { deposit: '🏦', gold: '🪙', securities: '📈', crypto: '🔗', pension: '🛡️', rental: '🏘️', business: '🏪', home: '🏠', vehicle: '🚗', valuable: '💍', other: '💎' };
// Satu penilaian per aset per hari. ID tetap, jadi memperbarui dua kali sehari menimpa yang lama.
const valuation = (assetId, date, amount, note = '', later = 0) => ({ id: `nilai-${assetId}-${date}`, assetId, date, amount, note, createdAt: new Date(Date.now() + later).toISOString() });

export function assetForm(a = {}) {
  const id = a.id || uid('a'), isNew = !a.id;
  formSheet({
    title: isNew ? 'Aset baru' : 'Ubah aset',
    value: { name: '', type: 'gold', icon: ASSET_ICONS[a.type || 'gold'], amount: 0, date: today(), walletId: '', cost: 0, note: '', ...a },
    onChange: (v, key) => { if (key === 'type' && Object.values(ASSET_ICONS).includes(v.icon)) v.icon = ASSET_ICONS[v.type]; },
    fields: [
      { key: 'type', label: 'Jenis', type: 'select', options: entries(ASSET_TYPES) },
      { key: 'name', label: 'Nama', type: 'text', required: true, placeholder: 'Misalnya: Emas Antam 25 gram', check: (v) => (list('assets').some((x) => x.id !== id && x.name.toLowerCase() === v.name.trim().toLowerCase()) ? 'Nama ini sudah dipakai.' : '') },
      { key: 'amount', label: (v) => (v.walletId ? 'Harga beli' : 'Nilai sekarang'), type: 'amount', required: true, showIf: () => isNew, hint: 'Perkiraan harga bila dijual. Boleh dihitung, misalnya 25 × 1.450.000.' },
      { key: 'date', label: (v) => (v.walletId ? 'Tanggal beli' : 'Per tanggal'), type: 'date', required: true, quick: true, showIf: () => isNew },
      { key: 'walletId', label: 'Cara memperoleh', type: 'pick', showIf: () => isNew, empty: 'Sudah dimiliki sebelumnya', options: () => walletOptions(), hint: (v) => (v.walletId ? 'Saldo dompet ini berkurang, tetapi tidak dihitung sebagai pengeluaran.' : 'Pilih dompet bila baru dibeli dengan uang dari sana.') },
      { key: 'cost', label: 'Harga beli dulu (boleh kosong)', type: 'amount', compact: true, more: true, showIf: (v) => !v.walletId, hint: 'Untuk menghitung untung atau rugi.' },
      { key: 'icon', label: 'Ikon', type: 'icon', more: true },
      { key: 'note', label: 'Catatan', type: 'text', more: true },
    ],
    onSubmit: async (v) => {
      await store.commit(({ put }) => {
        put('assets', { ...a, id, name: v.name.trim(), type: v.type, icon: v.icon, note: v.note, cost: isNew && v.walletId ? 0 : v.cost });
        if (isNew && v.walletId) put('transactions', { id: uid('t'), date: v.date, type: 'assetBuy', amount: v.amount, walletId: v.walletId, assetId: id, createdAt: new Date().toISOString() });
        else if (isNew) put('valuations', valuation(id, v.date, v.amount));
      });
      toast('Aset disimpan.', isNew ? { label: 'Tambah lagi', run: () => assetForm() } : undefined);
    },
    extra: isNew ? [] : [{ label: 'Hapus', icon: 'trash', style: 'danger-text', run: async () => {
      const txs = assetTxs(store.data, id), values = assetValuations(store.data, id);
      if (!(await confirmSheet({ title: `Hapus ${a.name}?`, text: `Riwayat nilainya${txs.length ? ` dan ${txs.length} transaksi jual belinya ikut terhapus, sehingga saldo dompet berubah` : ' ikut terhapus'}. Kalau aset ini dijual, pakai tombol Jual supaya riwayatnya tetap ada.`, ok: 'Hapus' }))) return false;
      location.hash = '#/neraca';
      await removeWithUndo('Aset dihapus.', [['assets', id], ...values.map((x) => ['valuations', x.id]), ...txs.map((x) => ['transactions', x.id])]);
    } }],
  });
}

export function valuationForm(a, v) {
  formSheet({
    title: v ? 'Ubah penilaian' : `Nilai ${a.name}`,
    value: { amount: assetValue(store.data, a.id), date: today(), note: '', ...v },
    fields: [
      { key: 'amount', label: 'Nilai', type: 'amount', filled: true, hint: 'Boleh dihitung, misalnya 25 × 1.450.000.' },
      { key: 'date', label: 'Per tanggal', type: 'date', required: true, quick: true, hint: 'Isi tanggal lampau untuk melengkapi riwayat.' },
      { key: 'note', label: 'Catatan', type: 'text' },
    ],
    onSubmit: async (x) => {
      await store.commit(({ put, remove }) => { if (v) remove('valuations', v.id); put('valuations', valuation(a.id, x.date, x.amount, x.note)); });
      toast('Nilai aset disimpan.');
    },
    extra: v ? [{ label: 'Hapus', icon: 'trash', style: 'danger-text', run: () => removeWithUndo('Penilaian dihapus.', [['valuations', v.id]]) }] : [],
  });
}

// Memperbarui nilai semua aset sekaligus, cocok dilakukan sebulan sekali.
export function revalueForm() {
  const owned = list('assets').map((a) => ({ a, value: assetValue(store.data, a.id) })).filter((x) => x.value > 0);
  formSheet({
    title: 'Perbarui nilai aset', submit: 'Simpan semua',
    value: { date: today(), ...Object.fromEntries(owned.map((x) => [x.a.id, x.value])) },
    fields: [
      { key: 'info', type: 'note', label: 'Biarkan angka yang masih sama. Semuanya dicatat sebagai nilai per tanggal ini.' },
      { key: 'date', label: 'Per tanggal', type: 'date', required: true },
      ...owned.map(({ a }) => ({ key: a.id, label: `${a.icon} ${a.name}`, type: 'amount', compact: true, filled: true })),
    ],
    onSubmit: async (v) => {
      await store.commit(({ put }) => owned.forEach(({ a }) => put('valuations', valuation(a.id, v.date, v[a.id]))));
      toast('Nilai semua aset diperbarui.');
    },
  });
}
