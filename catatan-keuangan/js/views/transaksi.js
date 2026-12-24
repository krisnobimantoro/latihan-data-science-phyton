import { icon } from '../icons.js';
import { budgetMatcher, categoryFamily, inRange, splitIndex, splitKey, splitTotal, summary, walletEffect } from '../logic.js';
import { store } from '../store.js';
import { addDays, fmtMoney, fmtMonth, fmtRange, html, monthOf, monthRange, shiftMonth, today } from '../util.js';
import { pick } from '../ui.js';
import { byNewest, catInfo, categoryOptions, dayGroups, empty, get, link, list, walletInfo, walletOptions } from './common.js';

const PAGE = 200;
let shown = PAGE, lastKey = '';
const TYPES = { expense: 'Pengeluaran', income: 'Pemasukan', transfer: 'Transfer', debt: 'Hutang & piutang', asset: 'Jual beli aset' };

export function filterTx(p) {
  const family = p.kategori && categoryFamily(store.data, p.kategori);
  const budget = get('budgets', p.anggaran), inBudget = budget && budgetMatcher(store.data, budget);
  const q = (p.cari || '').trim().toLowerCase();
  const digits = q.replace(/\./g, '');
  // Mencari jumlah juga mencocokkan total struk yang dipecah.
  const splits = /^\d+$/.test(digits) ? splitIndex(store.data) : null;
  const hasAmount = (t) => !!splits && [t.amount, splitTotal(splits.get(splitKey(t)) || [])].some((n) => n && String(n).includes(digits));
  return list('transactions').filter((t) =>
    (!p.dompet || t.walletId === p.dompet || t.toWalletId === p.dompet) &&
    (!family || family.has(t.categoryId)) &&
    (!p.acara || t.eventId === p.acara) &&
    (!p.jenis || t.type === p.jenis || (['debt', 'asset'].includes(p.jenis) && t.type.startsWith(p.jenis))) &&
    (!inBudget || inBudget(t)) &&
    (!p.dari || t.date >= p.dari) && (!p.sampai || t.date <= p.sampai) &&
    (!q || t.note.toLowerCase().includes(q) || catInfo(t.categoryId).name.toLowerCase().includes(q) || (get('debts', t.debtId)?.person || '').toLowerCase().includes(q) || (get('assets', t.assetId)?.name || '').toLowerCase().includes(q) || hasAmount(t)));
}

export function transaksi(p) {
  const ranged = !!(p.dari && p.sampai); // rentang tanggal bebas, dipakai dari halaman Anggaran
  const wide = ranged || !!p.cari || !!p.acara || p.bulan === 'semua'; // pencarian dan acara menembus semua bulan
  const ym = p.bulan && p.bulan !== 'semua' ? p.bulan : monthOf(today());
  const key = JSON.stringify(p);
  if (key !== lastKey) { shown = PAGE; lastKey = key; }

  const matching = filterTx(p);
  const range = monthRange(ym);
  const txs = (wide ? matching : matching.filter((t) => inRange(t, range))).sort(byNewest);
  const sum = summary(txs);
  let end = shown;
  while (end < txs.length && splitKey(txs[end]) && splitKey(txs[end]) === splitKey(txs[end - 1])) end++; // jangan memotong struk di tengah
  const visible = txs.slice(0, end);

  let balance = '';
  if (p.dompet && !wide && !p.kategori && !p.jenis && get('wallets', p.dompet)) {
    const upTo = (d) => list('transactions').reduce((s, t) => (t.date <= d ? s + walletEffect(t, p.dompet) : s), get('wallets', p.dompet).initial);
    balance = html`<dl class="stats two"><div><dt>Saldo awal bulan</dt><dd>${fmtMoney(upTo(addDays(range.from, -1)))}</dd></div><div><dt>Saldo akhir bulan</dt><dd>${fmtMoney(upTo(range.to))}</dd></div></dl>`;
  }
  const chip = (name, label, on) => html`<span class="chip-pair${on ? ' on' : ''}"><button type="button" class="chip" data-act="filter" data-name="${name}">${label}${!on && icon('down', 16)}</button>${on && html`<button type="button" class="chip-x" data-act="clear-filter" data-name="${name}" aria-label="Hapus filter ${label}">${icon('close', 14)}</button>`}</span>`;
  const filtered = ['dompet', 'kategori', 'jenis', 'acara', 'cari', 'dari'].some((k) => p[k]);

  return {
    title: 'Transaksi',
    body: html`<div class="toolbar">
        ${!wide && monthNav(ym, (m) => link('transaksi', { ...p, bulan: m }))}
        <label class="search">${icon('search', 18)}<input type="search" id="cari" value="${p.cari || ''}" placeholder="Cari catatan, kategori, atau jumlah" aria-label="Cari transaksi"></label></div>
      <div class="chips">
        ${ranged && chip('dari', `${get('budgets', p.anggaran)?.name || 'Tanggal'}, ${fmtRange(p.dari, p.sampai)}`, true)}
        ${chip('dompet', p.dompet ? walletInfo(p.dompet).name : 'Dompet', p.dompet)}
        ${chip('kategori', p.kategori ? catInfo(p.kategori).name : 'Kategori', p.kategori)}
        ${chip('jenis', TYPES[p.jenis] || 'Jenis', p.jenis)}
        ${(p.acara || list('events').length > 0) && chip('acara', p.acara ? get('events', p.acara)?.name || 'Acara' : 'Acara', p.acara)}</div>
      <dl class="stats"><div><dt>Masuk</dt><dd class="in">${fmtMoney(sum.income)}</dd></div><div><dt>Keluar</dt><dd class="out">${fmtMoney(sum.expense)}</dd></div><div><dt>Selisih</dt><dd>${fmtMoney(sum.net)}</dd></div></dl>
      ${balance}
      ${visible.length ? dayGroups(visible) : empty(filtered ? 'Tidak ada transaksi yang cocok.' : `Belum ada transaksi di ${fmtMonth(ym)}.`, filtered ? html`<a class="btn small" href="#/transaksi">Hapus semua filter</a>` : html`<button type="button" class="btn small primary" data-act="new-tx">Catat transaksi</button>`)}
      ${txs.length > end && html`<button type="button" class="btn" data-act="show-more">Tampilkan ${Math.min(PAGE, txs.length - end)} lagi</button>`}`,
  };
}
export const showMore = () => { shown += PAGE; };

// last: bulan terakhir yang boleh dibuka.
export const monthNav = (ym, href, last = '9999-12') => html`<nav class="month-nav" aria-label="Pilih bulan"><a class="icon-btn" href="${href(shiftMonth(ym, -1))}" aria-label="Bulan sebelumnya">${icon('left')}</a>
  <b>${fmtMonth(ym)}</b>${ym < last ? html`<a class="icon-btn" href="${href(shiftMonth(ym, 1))}" aria-label="Bulan berikutnya">${icon('right')}</a>` : html`<span class="icon-btn off">${icon('right')}</span>`}</nav>`;

export async function askFilter(name, p) {
  const both = () => [...categoryOptions('expense'), ...categoryOptions('income')].filter((o) => o.group !== 'sering');
  const sets = {
    dompet: ['Pilih dompet', () => walletOptions(p.dompet)],
    kategori: ['Pilih kategori', () => (p.jenis === 'income' || p.jenis === 'expense' ? categoryOptions(p.jenis).filter((o) => o.group !== 'sering') : both()), 'chips'],
    jenis: ['Pilih jenis', () => Object.entries(TYPES).map(([value, label]) => ({ value, label, icon: { expense: '↗', income: '↙', transfer: '⇄', debt: '🤝', asset: '💎' }[value] }))],
    acara: ['Pilih acara', () => list('events').map((e) => ({ value: e.id, label: e.name, icon: e.icon }))],
  };
  const [title, options, layout] = sets[name];
  return pick({ title, options: options(), selected: p[name], layout });
}
