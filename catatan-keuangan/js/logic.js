// Perhitungan keuangan. Semua fungsi murni: menerima data, mengembalikan hasil.
import { addDays, addMonths, daysBetween, monthRange, round2, shiftMonth, weekday } from './util.js';

const list = (table) => Object.values(table);

// Pengaruh satu transaksi terhadap saldo satu dompet.
export function walletEffect(tx, walletId) {
  let v = 0;
  if (tx.walletId === walletId) v += tx.type === 'income' || tx.type === 'debtIn' ? tx.amount : -tx.amount;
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
    add(tx.walletId, tx.type === 'income' || tx.type === 'debtIn' ? tx.amount : -tx.amount);
    if (tx.type === 'transfer') add(tx.toWalletId, tx.amount);
  }
  for (const id in out) out[id] = round2(out[id]);
  return out;
}
export function totalBalance(data, until = '') {
  const b = balances(data, until);
  return round2(list(data.wallets).filter((w) => !w.excluded).reduce((s, w) => s + b[w.id], 0));
}

export const inRange = (tx, { from, to }) => tx.date >= from && tx.date <= to;

// Pemasukan dan pengeluaran saja. Transfer serta hutang/piutang bukan penghasilan atau belanja.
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
export function budgetRange(b, now) {
  if (b.period === 'custom') return { from: b.start || now, to: b.end || b.start || now };
  if (b.period === 'weekly') {
    const from = addDays(now, -((weekday(now) + 6) % 7)); // Senin
    return { from, to: addDays(from, 6) };
  }
  if (b.period === 'yearly') return { from: `${now.slice(0, 4)}-01-01`, to: `${now.slice(0, 4)}-12-31` };
  return monthRange(now.slice(0, 7));
}
export function budgetStatus(data, b, now) {
  const range = budgetRange(b, now);
  const family = b.categoryId ? categoryFamily(data, b.categoryId) : null;
  let spent = 0;
  for (const tx of list(data.transactions))
    if (tx.type === 'expense' && inRange(tx, range) && (!family || family.has(tx.categoryId)) && (!b.walletId || tx.walletId === b.walletId)) spent += tx.amount;
  spent = round2(spent);
  const totalDays = daysBetween(range.from, range.to) + 1;
  const elapsed = Math.min(totalDays, Math.max(0, daysBetween(range.from, now) + 1));
  const daysLeft = Math.max(0, totalDays - elapsed + (now >= range.from && now <= range.to ? 1 : 0)); // termasuk hari ini
  const remaining = round2(b.amount - spent);
  const ratio = b.amount ? spent / b.amount : 0;
  return {
    ...range, spent, remaining, ratio, daysLeft,
    timeRatio: elapsed / totalDays,
    perDay: daysLeft && remaining > 0 ? remaining / daysLeft : 0,
    projected: elapsed ? round2((spent / elapsed) * totalDays) : 0,
    level: ratio > 1 ? 'over' : ratio >= 0.8 ? 'near' : 'ok',
  };
}

// ---------- Hutang & piutang ----------
export function debtStatus(data, debt) {
  const txs = list(data.transactions).filter((t) => t.debtId === debt.id).sort((a, b) => (a.date < b.date ? -1 : 1));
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
