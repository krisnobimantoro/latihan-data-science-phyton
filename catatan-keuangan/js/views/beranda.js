import { icon } from '../icons.js';
import { balanceSheet, budgetStatus, byCategory, cumulativeExpense, inRange, isDue, summary, totalBalance } from '../logic.js';
import { chart } from '../charts.js';
import { auth } from '../drive.js';
import { store } from '../store.js';
import { fmtCompact, fmtMoney, fmtMonth, html, monthRange, shiftMonth, today } from '../util.js';
import { activeWallets, byNewest, categoryBars, currentBalances, dueText, empty, link, list, meter, more, section, txRow, txTitle } from './common.js';

const hidden = () => localStorage.getItem('sembunyi') === 'ya';
export const toggleHidden = () => localStorage.setItem('sembunyi', hidden() ? 'tidak' : 'ya');
const secret = (n) => (hidden() ? 'Rp •••••' : fmtMoney(n));

export function beranda() {
  const now = today(), ym = now.slice(0, 7), prev = shiftMonth(ym, -1);
  const txs = list('transactions');
  const month = txs.filter((t) => inRange(t, monthRange(ym)));
  const sum = summary(month);
  const saldo = currentBalances();
  const due = list('recurring').filter((r) => !r.auto && isDue(r, now)).sort((a, b) => (a.next < b.next ? -1 : 1));
  const budgets = list('budgets').map((b) => ({ b, s: budgetStatus(store.data, b, now) })).filter(({ s }) => s.state === 'running' && s.limit).sort((a, b) => b.s.ratio - a.s.ratio);
  const { netWorth } = balanceSheet(store.data, now), total = totalBalance(store.data, now);
  const cats = byCategory(store.data, month, 'expense');
  const recent = txs.filter((t) => t.date <= now).sort(byNewest).slice(0, 6);

  const thisMonth = cumulativeExpense(store.data, ym, now), lastMonth = cumulativeExpense(store.data, prev);
  const days = Math.max(thisMonth.length, lastMonth.length);
  const pad = (a, fill) => Array.from({ length: days }, (_, i) => (i < a.length ? a[i] : fill));
  const day = Number(now.slice(8));
  const before = lastMonth[Math.min(day, lastMonth.length) - 1];
  const spent = thisMonth[day - 1]; // sampai hari ini, tanpa transaksi bertanggal nanti
  const diff = spent - before;

  return {
    title: 'Beranda',
    body: html`<section class="hero">
        <div class="hero-top"><span>Total saldo</span><button type="button" class="icon-btn" data-act="toggle-hidden" aria-label="${hidden() ? 'Tampilkan saldo' : 'Sembunyikan saldo'}">${icon(hidden() ? 'eyeOff' : 'eye')}</button></div>
        <p class="hero-total">${secret(total)}</p>
        <dl><div><dt>Masuk bulan ini</dt><dd>${secret(sum.income)}</dd></div><div><dt>Keluar bulan ini</dt><dd>${secret(sum.expense)}</dd></div>${netWorth !== total && html`<div><dt>Kekayaan bersih</dt><dd><a href="#/neraca">${secret(netWorth)}</a></dd></div>`}</dl>
      </section>
      ${!txs.length && html`<section class="card start"><h2>Mulai dari sini</h2><ol>
        <li><button type="button" data-act="edit-wallet" data-id="${activeWallets()[0]?.id}">Isi saldo dompet Tunai${icon('right', 18)}</button></li>
        <li><button type="button" data-act="new-wallet">Tambah rekening atau e-wallet${icon('right', 18)}</button></li>
        <li><a href="#/neraca">Susun neraca: aset dan hutang yang sudah ada${icon('right', 18)}</a></li>
        <li><button type="button" data-act="new-tx">Catat transaksi pertama${icon('right', 18)}</button></li>
        ${!auth.connected && html`<li><a href="#/pengaturan">Hubungkan ke Google Drive${icon('right', 18)}</a></li>`}</ol></section>`}
      ${due.length > 0 && section('Tagihan jatuh tempo', html`<ul class="rows">${due.map((r) => html`<li class="row static"><span class="emoji">${txTitle(r).icon}</span><span class="grow"><b>${r.note || txTitle(r).title}</b><small>${fmtMoney(r.amount)} · ${dueText(r.next)}</small></span><button type="button" class="btn small primary" data-act="pay-bill" data-id="${r.id}">Bayar</button></li>`)}</ul>`, more('#/berulang'))}
      <div class="${txs.length ? 'columns' : 'grid'}">${txs.length > 0 && html`<div>
        ${section('Pengeluaran bulan ini', html`<p class="figure">${fmtMoney(spent)}</p>
          <p class="sub">${!before && !spent ? 'Belum ada pengeluaran.' : diff === 0 ? 'Sama dengan bulan lalu di tanggal yang sama.' : html`${fmtMoney(Math.abs(diff))} ${diff > 0 ? 'lebih banyak' : 'lebih sedikit'} dari bulan lalu di tanggal yang sama.`}</p>
          ${chart('lines', {
            labels: Array.from({ length: days }, (_, i) => String(i + 1)), titles: Array.from({ length: days }, (_, i) => `Tanggal ${i + 1}`), tableHead: 'Sampai', xEvery: 7, height: 180,
            series: [{ name: fmtMonth(prev), color: 'var(--series-rest)', values: pad(lastMonth, null) }, { name: fmtMonth(ym), color: 'var(--series-out)', values: pad(thisMonth, null), area: true }],
          })}`)}
        ${cats.rows.length > 0 && section('Paling banyak keluar', categoryBars(cats.rows, { max: 5, href: (r) => link('transaksi', { bulan: ym, kategori: r.id, jenis: 'expense' }) }), more(link('laporan', { di: ym }), 'Laporan'))}
        ${recent.length > 0 && section('Transaksi terakhir', html`<ul class="rows">${recent.map((t) => txRow(t, { showDate: true }))}</ul>`, more('#/transaksi'))}
      </div>`}<div class="stack wide-gap">
        ${section('Dompet', html`<ul class="rows">${activeWallets().map((w) => html`<li><a class="row" href="${link('transaksi', { dompet: w.id })}"><span class="emoji">${w.icon}</span><span class="grow"><b>${w.name}</b>${w.excluded && html`<small>Di luar total</small>`}</span><span class="num">${secret(saldo[w.id])}</span></a></li>`)}</ul>`, more('#/dompet', 'Kelola'))}
        ${section('Anggaran', budgets.length ? html`<ul class="budget-mini">${budgets.slice(0, 4).map(({ b, s }) => html`<li><div class="bar-line"><b>${b.name}</b><small>${s.remaining >= 0 ? `sisa ${fmtCompact(s.remaining)}` : `lewat ${fmtCompact(-s.remaining)}`}</small></div>${meter(s.ratio, s.level, s.totalDays > 1 ? s.timeRatio : undefined)}</li>`)}</ul>`
          : empty('Tetapkan batas belanja, harian sampai tahunan, supaya terlihat sisa uang yang aman dipakai.', html`<button type="button" class="btn small" data-act="new-budget">Buat anggaran</button>`), budgets.length > 0 && more('#/anggaran'))}
      </div></div>`,
  };
}
