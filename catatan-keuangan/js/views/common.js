// Potongan tampilan dan daftar pilihan yang dipakai banyak halaman.
import { icon } from '../icons.js';
import { balances, budgetParent } from '../logic.js';
import { store } from '../store.js';
import { daysBetween, fmtDate, fmtDayName, fmtMoney, fmtMonth, fmtRelative, html, today } from '../util.js';

export const list = (table) => Object.values(store.data[table]);
export const get = (table, id) => store.data[table][id];
export const currentBalances = () => balances(store.data, today());

export const catInfo = (id) => get('categories', id) || { name: id ? 'Kategori terhapus' : 'Tanpa kategori', icon: '❔' };
export const walletInfo = (id) => get('wallets', id) || { name: id ? 'Dompet terhapus' : 'Tanpa dompet', icon: '👛' };
export const activeWallets = () => list('wallets').filter((w) => !w.archived);

// ---------- Pilihan untuk formulir ----------
export const walletOptions = (keep = '') => {
  const saldo = currentBalances();
  return list('wallets').filter((w) => !w.archived || w.id === keep).map((w) => ({ value: w.id, label: w.name, icon: w.icon, meta: fmtMoney(saldo[w.id]) }));
};
export function sortedCategories(kind) {
  const all = list('categories').filter((c) => c.kind === kind);
  const ids = new Set(all.map((c) => c.id));
  return all.filter((c) => !ids.has(c.parentId)).map((c) => ({ ...c, children: all.filter((x) => x.parentId === c.id) }));
}
export function categoryOptions(kind) {
  // Kategori yang paling sering dipakai 90 hari terakhir ditaruh paling atas.
  const count = {};
  for (const t of list('transactions')) if (t.type === kind && daysBetween(t.date, today()) <= 90) count[t.categoryId] = (count[t.categoryId] || 0) + 1;
  const frequent = Object.entries(count).filter(([id, n]) => n > 1 && get('categories', id)).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const opt = (c, group, child) => ({ value: c.id, label: c.name, icon: c.icon, group, child });
  let loose = 0;
  return [
    ...frequent.map(([id]) => opt(get('categories', id), 'sering')),
    ...sortedCategories(kind).flatMap((c) => {
      if (!c.children.length) return [opt(c, `lepas-${loose}`)];
      loose++;
      return [opt(c, c.id), ...c.children.map((x) => opt(x, c.id, true))];
    }),
  ];
}
// Semua anggaran utama (bukan sub-anggaran).
export const mainBudgets = () => list('budgets').filter((b) => !budgetParent(store.data, b));
export const eventOptions = (keep = '') => list('events').filter((e) => !e.done || e.id === keep).map((e) => ({ value: e.id, label: e.name, icon: e.icon }));

// ---------- Potongan tampilan ----------
export const money = (n, type = '') => {
  const cls = type === 'income' || type === 'debtIn' ? 'in' : type === 'expense' || type === 'debtOut' ? 'out' : '';
  const sign = cls === 'in' ? '+' : cls === 'out' ? '−' : '';
  return html`<span class="num ${cls}">${sign}${fmtMoney(n)}</span>`;
};
export const empty = (text, action) => html`<div class="empty"><p>${text}</p>${action}</div>`;
export const section = (title, body, link) => html`<section class="card"><header class="card-head"><h2>${title}</h2>${link}</header>${body}</section>`;
export const more = (href, label = 'Lihat semua') => html`<a class="more-link" href="${href}">${label}${icon('right', 16)}</a>`;

export function txTitle(t) {
  if (t.type === 'transfer') return { icon: '🔁', title: `${walletInfo(t.walletId).name} → ${walletInfo(t.toWalletId).name}` };
  if (t.type === 'debtIn' || t.type === 'debtOut') {
    const d = get('debts', t.debtId);
    const who = d ? d.person : 'pinjaman';
    const loan = d?.kind === 'loan';
    const title = t.type === 'debtIn' ? (loan ? `${who} membayar` : `Pinjam dari ${who}`) : loan ? `Dipinjam ${who}` : `Bayar hutang ke ${who}`;
    return { icon: '🤝', title };
  }
  if (t.type === 'assetBuy' || t.type === 'assetSell') {
    const a = get('assets', t.assetId) || { icon: '💎', name: 'aset' };
    return { icon: a.icon, title: `${t.type === 'assetBuy' ? 'Beli' : 'Jual'} ${a.name}` };
  }
  const c = catInfo(t.categoryId);
  return { icon: c.icon, title: c.name };
}
export function txRow(t, { showDate = false } = {}) {
  const { icon: ic, title } = txTitle(t);
  const ev = t.eventId && get('events', t.eventId);
  const sub = [showDate && fmtRelative(t.date), t.type !== 'transfer' && walletInfo(t.walletId).name, t.note, ev && `${ev.icon} ${ev.name}`].filter(Boolean).join(' · ');
  return html`<li><button type="button" class="row" data-act="edit-tx" data-id="${t.id}">
    <span class="emoji">${ic}</span><span class="grow"><b>${title}</b><small>${sub}</small></span>${money(t.amount, t.type)}</button></li>`;
}
export const byNewest = (a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.createdAt < b.createdAt ? 1 : -1);

export function dayGroups(txs) {
  const days = new Map();
  for (const t of txs) (days.get(t.date) || days.set(t.date, []).get(t.date)).push(t);
  return [...days].map(([date, items]) => {
    const net = items.reduce((s, t) => s + (t.type === 'income' ? t.amount : t.type === 'expense' ? -t.amount : 0), 0);
    return html`<section class="day"><header><span class="day-num">${Number(date.slice(8))}</span>
      <span class="grow"><b>${fmtDayName(date)}</b><small>${fmtMonth(date.slice(0, 7))}${date > today() ? ' · akan datang' : ''}</small></span><span class="num muted">${fmtMoney(net)}</span></header>
      <ul class="rows">${items.map((t) => txRow(t))}</ul></section>`;
  });
}

// Bilah kemajuan. mark: posisi waktu berjalan (0–1), misalnya "bulan ini sudah lewat 60%".
export const meter = (ratio, level = 'ok', mark) => html`<div class="meter ${level}" role="img" aria-label="${Math.round(ratio * 100)} persen"><i style="width:${Math.max(ratio > 0 ? 1.5 : 0, Math.min(100, ratio * 100))}%"></i>${mark !== undefined && html`<b style="left:${Math.min(100, mark * 100)}%"></b>`}</div>`;

// Peringkat kategori sebagai batang mendatar.
export function categoryBars(rows, { href, max = Infinity }) {
  const top = rows[0]?.amount || 1;
  return html`<ul class="bars">${rows.slice(0, max).map((r) => {
    const c = catInfo(r.id);
    return html`<li><a href="${href(r)}"><span class="emoji">${c.icon}</span><span class="grow"><span class="bar-line"><b>${c.name}</b><span class="num">${fmtMoney(r.amount)}</span></span>
      <span class="bar-line"><span class="bar"><i style="width:${Math.max(1, (r.amount / top) * 100)}%"></i></span><small class="num">${Math.round(r.share * 100)}%</small></span></span></a></li>`;
  })}</ul>`;
}
export const dueText = (date) => {
  const n = daysBetween(today(), date);
  return n < 0 ? `Lewat ${-n} hari` : n === 0 ? 'Jatuh tempo hari ini' : n <= 30 ? `Jatuh tempo ${n} hari lagi` : `Jatuh tempo ${fmtDate(date)}`;
};
export const link = (path, params = {}) => {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  return `#/${path}${q.size ? '?' + q : ''}`;
};
