// Perhitungan keuangan. Semua fungsi murni: menerima data, mengembalikan hasil.
import { ASSET_GROUPS } from './schema.js';
import { addDays, addMonths, daysBetween, fmtMoney, monthRange, round2, shiftMonth } from './util.js';

const list = (table) => Object.values(table);

// Jenis transaksi yang membuat uang masuk ke dompet; selain ini berarti uang keluar.
export const INFLOW = new Set(['income', 'debtIn', 'assetSell']);

// Pengaruh satu transaksi terhadap saldo satu dompet.
export function walletEffect(tx, walletId) {
  let v = 0;
  if (tx.walletId === walletId) v += INFLOW.has(tx.type) ? tx.amount : -tx.amount;
  if (tx.type === 'transfer' && tx.toWalletId === walletId) v += tx.amount;
  return v;
}
// Saldo tiap dompet, sampai dengan tanggal tertentu (inklusif) bila diisi.
export function balances(data, until = '') {
  const out = {};
  for (const w of list(data.wallets)) out[w.id] = w.initial;
  const add = (id, v) => { if (id in out) out[id] += v; };
  for (const tx of list(data.transactions)) {
    if (until && tx.date > until) continue;
    add(tx.walletId, INFLOW.has(tx.type) ? tx.amount : -tx.amount);
    if (tx.type === 'transfer') add(tx.toWalletId, tx.amount);
  }
  for (const id in out) out[id] = round2(out[id]);
  return out;
}
export function totalBalance(data, until = '') {
  const b = balances(data, until);
  return round2(list(data.wallets).filter((w) => !w.excluded).reduce((s, w) => s + b[w.id], 0));
}

// ---------- Pecah kategori ----------
// Satu struk campuran disimpan sebagai beberapa transaksi biasa dengan splitId yang sama, jadi saldo,
// anggaran, laporan, dan rumus Excel menghitungnya tanpa aturan khusus.
// Bagian yang tanggal atau dompetnya diubah lewat Excel tidak lagi dianggap satu struk.
export const splitKey = (t) => (t.splitId && t.type === 'expense' ? [t.splitId, t.date, t.walletId].join('|') : '');
const byCreated = (a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1);

// Semua struk yang dipecah: kunci -> daftar bagiannya, sesuai urutan saat dicatat.
export function splitIndex(data) {
  const out = new Map();
  for (const t of list(data.transactions)) {
    const k = splitKey(t);
    if (k) (out.get(k) || out.set(k, []).get(k)).push(t);
  }
  for (const [k, parts] of out) if (parts.length < 2) out.delete(k); else parts.sort(byCreated);
  return out;
}
export const splitTotal = (parts) => round2(parts.reduce((s, t) => s + t.amount, 0));

// Pembagian yang sedang diisi di formulir. Satu bagian boleh dikosongkan; isinya menjadi sisa total.
// parts: [{ categoryId, text, amount }]. Baris yang kosong sama sekali diabaikan.
export function splitPlan(total, parts) {
  const rows = parts.filter((p) => p.categoryId || p.text), empty = rows.filter((p) => !p.text);
  const left = round2((total || 0) - rows.reduce((s, p) => s + (p.amount || 0), 0));
  const rest = empty.length === 1 && left > 0 ? empty[0] : null;
  let error = '';
  if (rows.some((p) => p.text && p.amount === null)) error = 'Hitungannya belum lengkap.';
  else if (rows.some((p) => p.text && !(p.amount > 0))) error = 'Isi jumlah lebih dari 0.';
  else if (rows.length < 2) error = 'Isi sedikitnya dua kategori.';
  else if (rows.some((p) => !p.categoryId)) error = 'Pilih kategori untuk setiap bagian.';
  else if (left < 0) error = `Pembagiannya kelebihan ${fmtMoney(-left)} dari total struk.`;
  else if (empty.length > 1) error = 'Hanya satu jumlah yang boleh dikosongkan.';
  else if (empty.length && !rest) error = 'Totalnya sudah habis dibagi. Isi atau hapus bagian yang kosong.';
  else if (left > 0 && !rest) error = `Masih ada ${fmtMoney(left)} yang belum dibagi.`;
  return { rows: rows.map((p) => (p === rest ? { ...p, amount: left } : p)), left, rest, error };
}

export const inRange = (tx, { from, to }) => tx.date >= from && tx.date <= to;

// Pemasukan dan pengeluaran saja. Transfer, hutang/piutang, dan jual beli aset bukan penghasilan atau belanja.
export function summary(txs) {
  let income = 0, expense = 0;
  for (const tx of txs) {
    if (tx.type === 'income') income += tx.amount;
    else if (tx.type === 'expense') expense += tx.amount;
  }
  return { income: round2(income), expense: round2(expense), net: round2(income - expense) };
}

export const rootCategory = (data, id) => {
  const c = data.categories[id];
  return c && c.parentId && data.categories[c.parentId] ? c.parentId : id;
};
export const categoryFamily = (data, id) =>
  new Set([id, ...list(data.categories).filter((c) => c.parentId === id).map((c) => c.id)]);

// Total per kategori induk, terbesar dulu, lengkap dengan rincian subkategori.
export function byCategory(data, txs, type) {
  const groups = new Map();
  let total = 0;
  for (const tx of txs) {
    if (tx.type !== type) continue;
    const root = rootCategory(data, tx.categoryId);
    if (!groups.has(root)) groups.set(root, { id: root, amount: 0, count: 0, children: new Map() });
    const g = groups.get(root);
    g.amount += tx.amount;
    g.count++;
    g.children.set(tx.categoryId, (g.children.get(tx.categoryId) || 0) + tx.amount);
    total += tx.amount;
  }
  return {
    total: round2(total),
    rows: [...groups.values()]
      .map((g) => ({ ...g, amount: round2(g.amount), share: total ? g.amount / total : 0, children: [...g.children].sort((a, b) => b[1] - a[1]) }))
      .sort((a, b) => b.amount - a.amount),
  };
}

export function monthlySeries(data, endMonth, count, filter = () => true) {
  const months = Array.from({ length: count }, (_, i) => shiftMonth(endMonth, i - count + 1));
  const idx = new Map(months.map((m, i) => [m, i]));
  const rows = months.map((month) => ({ month, income: 0, expense: 0 }));
  for (const tx of list(data.transactions)) {
    const i = idx.get(tx.date.slice(0, 7));
    if (i !== undefined && (tx.type === 'income' || tx.type === 'expense') && filter(tx)) rows[i][tx.type] += tx.amount;
  }
  return rows.map((r) => ({ month: r.month, income: round2(r.income), expense: round2(r.expense) }));
}

// Pengeluaran kumulatif per hari dalam satu bulan.
export function cumulativeExpense(data, ym, until = '') {
  const { from, to } = monthRange(ym);
  const days = Number(to.slice(8));
  const daily = Array(days).fill(0);
  for (const tx of list(data.transactions)) if (tx.type === 'expense' && tx.date >= from && tx.date <= to) daily[Number(tx.date.slice(8)) - 1] += tx.amount;
  let sum = 0;
  return daily.map((v, i) => {
    sum += v;
    return until && `${ym}-${String(i + 1).padStart(2, '0')}` > until ? null : round2(sum);
  });
}

// ---------- Anggaran ----------
// Panjang satu periode, dalam hari atau bulan.
const CYCLES = { daily: { days: 1 }, weekly: { days: 7 }, monthly: { months: 1 }, quarterly: { months: 3 }, semester: { months: 6 }, yearly: { months: 12 }, triennial: { months: 36 } };
function cycleOf(b) {
  if (b.period !== 'interval') return CYCLES[b.period];
  const n = Math.max(1, Math.round(b.every || 1));
  return { day: { days: n }, week: { days: n * 7 }, month: { months: n }, year: { months: n * 12 } }[b.unit];
}

// Anggaran hanya dua tingkat. Induk yang terhapus atau berlapis diabaikan, sehingga sub-nya berdiri sendiri.
export function budgetParent(data, b) {
  const p = b.parentId && b.parentId !== b.id && data.budgets[b.parentId];
  return p && !p.parentId ? p : null;
}
export const budgetSubs = (data, b) => (b.parentId ? [] : list(data.budgets).filter((x) => x.parentId === b.id));

// Aturan yang benar-benar berlaku, setelah "Ikut Induk" dan dompet induk diterapkan.
export function budgetPlan(data, b) {
  const p = budgetParent(data, b);
  const src = b.period !== 'inherit' ? b : p || { period: 'monthly' };
  return { ...b, period: src.period === 'inherit' ? 'monthly' : src.period, every: src.every, unit: src.unit, start: src.start || '', end: src.end || '', walletId: b.walletId || p?.walletId || '' };
}

// Rentang tanggal periode yang sedang berjalan pada tanggal `now`. shift -1 = periode sebelumnya, dst.
// Tanpa tanggal mulai, periode mengikuti kalender: Senin, tanggal 1, triwulan Januari/April/..., dst.
export function budgetRange(b, now, shift = 0) {
  if (b.period === 'custom') return { from: b.start || now, to: b.end || b.start || now };
  const c = cycleOf(b);
  const anchor = b.start || (c.days ? '2024-01-01' : '2001-01-01'); // Senin / awal triwulan, semester, dan tahun
  const at = (k) => (c.days ? addDays(anchor, k * c.days) : addMonths(anchor, k * c.months));
  let k = c.days ? Math.floor(daysBetween(anchor, now) / c.days) : Math.floor(((now.slice(0, 4) - anchor.slice(0, 4)) * 12 + (now.slice(5, 7) - anchor.slice(5, 7))) / c.months);
  while (at(k) > now) k--;
  if (b.start && k < 0) k = 0; // belum dimulai
  return { from: at(k + shift), to: addDays(at(k + shift + 1), -1) };
}

// Fungsi penentu apakah sebuah transaksi termasuk anggaran ini.
export function budgetMatcher(data, b) {
  const { walletId } = budgetPlan(data, b);
  let match = () => true;
  if (b.scope === 'category') {
    const family = categoryFamily(data, b.categoryId);
    match = (t) => family.has(t.categoryId);
  } else if (b.scope === 'subs') {
    const parts = budgetSubs(data, b).map((s) => budgetMatcher(data, s));
    match = (t) => parts.some((m) => m(t));
  }
  return (t) => t.type === 'expense' && (!walletId || t.walletId === walletId) && match(t);
}

// Batas sub-anggaran bila dihitung dalam periode induknya: 50 ribu per hari di anggaran bulanan
// 31 hari = 1,55 juta; pajak 3,6 juta per tahun = 300 ribu per bulan.
export function subShare(data, sub, parent, now) {
  const s = budgetPlan(data, sub), p = budgetPlan(data, parent);
  if (sub.period === 'inherit') return sub.amount;
  const range = budgetRange(p, now), days = daysBetween(range.from, range.to) + 1;
  if (s.period === 'custom') {
    const own = budgetRange(s, now);
    const from = own.from > range.from ? own.from : range.from, to = own.to < range.to ? own.to : range.to;
    return from > to ? 0 : Math.round((sub.amount * (daysBetween(from, to) + 1)) / (daysBetween(own.from, own.to) + 1));
  }
  const cs = cycleOf(s), cp = p.period === 'custom' ? { days } : cycleOf(p);
  if (cs.months) return Math.round((sub.amount * (cp.months || days / 30.4375)) / cs.months);
  return Math.round((sub.amount * days) / cs.days);
}
export const budgetLimit = (data, b, now) =>
  b.auto && !budgetParent(data, b) ? budgetSubs(data, b).reduce((sum, s) => sum + subShare(data, s, b, now), 0) : b.amount;

export function budgetStatus(data, b, now, shift = 0) {
  const range = budgetRange(budgetPlan(data, b), now, shift);
  const limit = budgetLimit(data, b, now), match = budgetMatcher(data, b);
  let spent = 0;
  for (const t of list(data.transactions)) if (inRange(t, range) && match(t)) spent += t.amount;
  spent = round2(spent);
  const totalDays = daysBetween(range.from, range.to) + 1;
  const elapsed = Math.min(totalDays, Math.max(0, daysBetween(range.from, now) + 1));
  const state = now < range.from ? 'upcoming' : now > range.to ? 'ended' : 'running';
  const daysLeft = totalDays - elapsed + (state === 'running' ? 1 : 0); // termasuk hari ini
  const remaining = round2(limit - spent);
  const ratio = limit ? spent / limit : 0;
  return {
    ...range, state, limit, spent, remaining, ratio, totalDays, daysLeft,
    timeRatio: elapsed / totalDays,
    perDay: daysLeft && remaining > 0 ? remaining / daysLeft : 0,
    // Perkiraan baru berarti setelah seperempat periode; di awal, satu tagihan besar membuatnya menyesatkan.
    projected: totalDays > 1 && elapsed / totalDays >= 0.25 ? round2((spent / elapsed) * totalDays) : null,
    level: ratio > 1 ? 'over' : ratio >= 0.8 ? 'near' : 'ok',
  };
}

// Anggaran induk lengkap dengan sub-anggaran, pembagian batas, dan pengeluaran yang belum tercakup sub mana pun.
export function budgetTree(data, b, now) {
  const status = budgetStatus(data, b, now);
  const subs = budgetSubs(data, b).map((x) => ({ b: x, s: budgetStatus(data, x, now), share: subShare(data, x, b, now) }));
  const allocated = subs.reduce((t, x) => t + x.share, 0);
  const match = budgetMatcher(data, b), parts = subs.map((x) => budgetMatcher(data, x.b));
  let outside = 0;
  for (const t of list(data.transactions)) if (inRange(t, status) && match(t) && !parts.some((m) => m(t))) outside += t.amount;
  return { b, s: status, subs, allocated, unallocated: round2(status.limit - allocated), outside: subs.length ? round2(outside) : 0 };
}

// Pemakaian beberapa periode terakhir, terlama dulu. Dimulai dari periode yang sudah punya transaksi.
export function budgetHistory(data, b, now, count = 6) {
  const plan = budgetPlan(data, b);
  if (plan.period === 'custom') return [];
  const first = list(data.transactions).reduce((m, t) => (t.date < m ? t.date : m), now);
  return Array.from({ length: count }, (_, i) => budgetStatus(data, b, now, i - count + 1)).filter((s) => s.to >= first && (!plan.start || s.from >= plan.start));
}

// Rata-rata belanja 90 hari terakhir untuk cakupan ini, disetarakan ke periodenya. null bila datanya belum sebulan.
export function usualSpending(data, b, now) {
  const match = budgetMatcher(data, b), from = addDays(now, -89);
  const first = list(data.transactions).reduce((m, t) => (t.date < m ? t.date : m), now);
  const days = daysBetween(first > from ? first : from, now) + 1;
  if (days < 30) return null;
  const spent = list(data.transactions).reduce((s, t) => (t.date >= from && t.date <= now && match(t) ? s + t.amount : s), 0);
  const range = budgetRange(budgetPlan(data, b), now);
  return Math.round((spent / days) * (daysBetween(range.from, range.to) + 1));
}

// ---------- Hutang & piutang ----------
export function debtStatus(data, debt, until = '') {
  const txs = list(data.transactions).filter((t) => t.debtId === debt.id && (!until || t.date <= until)).sort((a, b) => (a.date < b.date ? -1 : 1));
  let into = 0, out = 0;
  for (const t of txs) {
    if (t.type === 'debtIn') into += t.amount;
    else if (t.type === 'debtOut') out += t.amount;
  }
  const [principal, paid] = debt.kind === 'debt' ? [into, out] : [out, into];
  const remaining = round2(principal - paid);
  return { txs, principal: round2(principal), paid: round2(paid), remaining, settled: remaining <= 0 };
}

// ---------- Transaksi berulang ----------
// Dihitung dari tanggal mulai (bukan dari kejadian terakhir), supaya jadwal tanggal 31
// kembali ke tanggal 31 setelah melewati Februari.
export function occurrence(rule, n) {
  const k = n * Math.max(1, Math.round(rule.interval || 1));
  if (rule.freq === 'daily') return addDays(rule.start, k);
  if (rule.freq === 'weekly') return addDays(rule.start, k * 7);
  if (rule.freq === 'yearly') return addMonths(rule.start, k * 12);
  return addMonths(rule.start, k);
}
export function nextAfter(rule, date) {
  const step = Math.max(1, Math.round(rule.interval || 1));
  const days = daysBetween(rule.start, date);
  const approx = { daily: 1, weekly: 7, monthly: 31, yearly: 366 }[rule.freq] * step;
  let n = Math.max(0, Math.floor(days / approx) - 1);
  while (occurrence(rule, n) <= date) n++;
  return occurrence(rule, n);
}
export const isDue = (rule, now) => !rule.paused && !!rule.next && rule.next <= now && (!rule.end || rule.next <= rule.end);
export const isFinished = (rule) => !!rule.end && rule.next > rule.end;

// Transaksi dari aturan otomatis yang sudah jatuh tempo. ID-nya diturunkan dari aturan dan
// tanggal, jadi bila laptop dan HP sama-sama memprosesnya hasilnya tetap satu transaksi.
export function materialize(rule, now) {
  const created = [];
  let next = rule.next || rule.start;
  while (created.length < 1000 && isDue({ ...rule, next }, now)) {
    created.push({
      id: `ulang-${rule.id}-${next}`, date: next, type: rule.type, amount: rule.amount, categoryId: rule.categoryId,
      walletId: rule.walletId, toWalletId: rule.toWalletId, note: rule.note, recurringId: rule.id,
    });
    next = nextAfter(rule, next);
  }
  return { created, next };
}

// ---------- Aset & neraca ----------
// Urutan kejadian: tanggal dulu, lalu waktu dicatat untuk yang tanggalnya sama.
const after = (a, b) => a.date > b.date || (a.date === b.date && a.createdAt > b.createdAt);
const assetFlow = (t) => (t.type === 'assetBuy' ? t.amount : t.type === 'assetSell' ? -t.amount : 0);

export const assetTxs = (data, id) => list(data.transactions).filter((t) => t.assetId === id && assetFlow(t));
export const assetValuations = (data, id) => list(data.valuations).filter((v) => v.assetId === id).sort((a, b) => (after(a, b) ? 1 : -1));

// Nilai aset = penilaian terakhir + pembelian - penjualan setelah penilaian itu.
export function assetValue(data, id, until = '9999-12-31') {
  const last = assetValuations(data, id).filter((v) => v.date <= until).at(-1);
  const flow = assetTxs(data, id).reduce((s, t) => (t.date <= until && (!last || after(t, last)) ? s + assetFlow(t) : s), 0);
  return Math.max(0, round2((last?.amount || 0) + flow));
}
// Untung atau rugi dibanding modal. null bila modalnya tidak diketahui.
export function assetGain(data, a) {
  const txs = assetTxs(data, a.id), first = assetValuations(data, a.id)[0];
  if (!a.cost && (!txs.length || (first && txs.every((t) => after(t, first))))) return null;
  const bought = a.cost + txs.reduce((s, t) => s + (t.type === 'assetBuy' ? t.amount : 0), 0);
  const sold = txs.reduce((s, t) => s + (t.type === 'assetSell' ? t.amount : 0), 0);
  const gain = round2(assetValue(data, a.id) + sold - bought);
  return { bought: round2(bought), sold: round2(sold), gain, ratio: bought ? gain / bought : 0 };
}

// Posisi harta dan kewajiban pada akhir suatu hari. Dompet yang ditandai "di luar total" tidak ikut.
export function balanceSheet(data, date) {
  const cash = [], shortTerm = [], longTerm = [], receivable = [];
  const saldo = balances(data, date);
  for (const w of list(data.wallets)) {
    if (w.excluded || !saldo[w.id]) continue;
    const item = { kind: 'wallet', id: w.id, name: w.name, icon: w.icon, value: Math.abs(saldo[w.id]) };
    (saldo[w.id] > 0 ? cash : shortTerm).push(item);
  }
  const nextYear = addMonths(date, 12);
  for (const d of list(data.debts)) {
    const { remaining } = debtStatus(data, d, date);
    if (remaining <= 0) continue;
    const item = { kind: 'debt', id: d.id, name: d.person, icon: '🤝', value: remaining };
    if (d.kind === 'loan') receivable.push(item);
    else (d.dueDate > nextYear ? longTerm : shortTerm).push({ ...item, icon: '📄' });
  }
  const owned = list(data.assets).map((a) => ({ kind: 'asset', type: a.type, id: a.id, name: a.name, icon: a.icon, value: assetValue(data, a.id, date) })).filter((a) => a.value > 0);
  const group = (key, label, items) => ({ key, label, items: items.sort((a, b) => b.value - a.value), total: round2(items.reduce((s, x) => s + x.value, 0)) });
  const assets = Object.entries(ASSET_GROUPS).map(([key, g]) => group(key, g.label, [...(key === 'liquid' ? [...cash, ...receivable] : []), ...owned.filter((a) => g.types.includes(a.type))])).filter((g) => g.items.length);
  const liabilities = [group('short', 'Jangka pendek', shortTerm), group('long', 'Jangka panjang', longTerm)].filter((g) => g.items.length);
  const sum = (groups) => round2(groups.reduce((s, g) => s + g.total, 0));
  const totalAssets = sum(assets), totalLiabilities = sum(liabilities);
  return { date, assets, liabilities, totalAssets, totalLiabilities, netWorth: round2(totalAssets - totalLiabilities) };
}

// Penyebab perubahan kekayaan bersih antara dua tanggal. Ketiga bagian selalu berjumlah sama dengan total.
export function wealthChange(data, from, to) {
  const total = round2(balanceSheet(data, to).netWorth - balanceSheet(data, from).netWorth);
  const during = (x) => x.date > from && x.date <= to;
  const { net: saved } = summary(list(data.transactions).filter((t) => during(t) && data.wallets[t.walletId] && !data.wallets[t.walletId].excluded));
  let revalued = 0;
  for (const a of list(data.assets)) {
    const txs = assetTxs(data, a.id), first = assetValuations(data, a.id)[0];
    // Penilaian pertama tanpa pembelian = aset lama yang baru dicatat, bukan kenaikan nilai.
    const recorded = first && during(first) && txs.every((t) => after(t, first)) ? first.amount : 0;
    revalued += assetValue(data, a.id, to) - assetValue(data, a.id, from) - txs.reduce((s, t) => (during(t) ? s + assetFlow(t) : s), 0) - recorded;
  }
  revalued = round2(revalued);
  return { total, saved, revalued, other: round2(total - saved - revalued) };
}

// Ukuran kesehatan keuangan dari 90 hari terakhir. Nilai null berarti datanya belum cukup.
export function healthRatios(data, date) {
  const sheet = balanceSheet(data, date);
  const from = addDays(date, -89);
  const flows = list(data.transactions).filter((t) => t.date <= date && (t.type === 'income' || t.type === 'expense'));
  const first = flows.reduce((m, t) => (t.date < m ? t.date : m), date);
  const days = daysBetween(first > from ? first : from, date) + 1;
  const { income, expense } = summary(flows.filter((t) => t.date >= from));
  const enough = days >= 28;
  const ready = sheet.assets.find((g) => g.key === 'liquid')?.items.filter((x) => x.kind !== 'debt').reduce((s, x) => s + x.value, 0) || 0;
  return {
    emergency: enough && expense > 0 ? ready / ((expense / days) * 30.4375) : null,
    debt: sheet.totalAssets > 0 ? sheet.totalLiabilities / sheet.totalAssets : null,
    saving: enough && income > 0 ? (income - expense) / income : null,
  };
}
