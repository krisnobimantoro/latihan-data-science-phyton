import { icon } from '../icons.js';
import { byCategory, inRange, monthlySeries, summary, totalBalance } from '../logic.js';
import { chart } from '../charts.js';
import { store } from '../store.js';
import { daysBetween, fmtMoney, fmtMonth, fmtMonthShort, html, monthOf, monthRange, today } from '../util.js';
import { catInfo, categoryBars, empty, link, list, section } from './common.js';
import { monthNav } from './transaksi.js';

export function laporan(p) {
  const now = today();
  const yearly = p.per === 'tahun';
  const at = p.di || (yearly ? now.slice(0, 4) : monthOf(now));
  const year = at.slice(0, 4), ym = yearly ? `${year}-12` : at;
  const range = yearly ? { from: `${year}-01-01`, to: `${year}-12-31` } : monthRange(ym);
  const type = p.jenis === 'income' ? 'income' : 'expense';
  const txs = list('transactions').filter((t) => inRange(t, range));
  const sum = summary(txs);
  const cats = byCategory(store.data, txs, type);
  const end = range.to < now ? range.to : now;
  const days = end >= range.from ? daysBetween(range.from, end) + 1 : 1;

  const series = monthlySeries(store.data, ym, 12);
  const labels = series.map((s) => fmtMonthShort(s.month)), titles = series.map((s) => fmtMonth(s.month));
  const nowMonth = monthOf(now);
  const worth = series.map((s) => (s.month > nowMonth ? null : totalBalance(store.data, s.month === nowMonth ? now : monthRange(s.month).to)));
  const seg = (label, on, href) => html`<a href="${href}" class="${on ? 'on' : ''}" ${on ? html`aria-current="true"` : ''}>${label}</a>`;
  const yearNav = html`<nav class="month-nav" aria-label="Pilih tahun"><a class="icon-btn" href="${link('laporan', { ...p, di: String(year - 1) })}" aria-label="Tahun sebelumnya">${icon('left')}</a><b>${year}</b><a class="icon-btn" href="${link('laporan', { ...p, di: String(Number(year) + 1) })}" aria-label="Tahun berikutnya">${icon('right')}</a></nav>`;

  return {
    title: 'Laporan',
    body: html`<div class="toolbar"><div class="segmented links">${seg('Bulanan', !yearly, link('laporan', { jenis: p.jenis, di: yearly ? (year === now.slice(0, 4) ? nowMonth : `${year}-12`) : at }))}${seg('Tahunan', yearly, link('laporan', { per: 'tahun', jenis: p.jenis, di: year }))}</div>
        ${yearly ? yearNav : monthNav(ym, (m) => link('laporan', { ...p, di: m }))}</div>
      <dl class="stats four"><div><dt>Masuk</dt><dd class="in">${fmtMoney(sum.income)}</dd></div><div><dt>Keluar</dt><dd class="out">${fmtMoney(sum.expense)}</dd></div><div><dt>Selisih</dt><dd>${fmtMoney(sum.net)}</dd></div><div><dt>Rata-rata keluar per hari</dt><dd>${fmtMoney(Math.round(sum.expense / days))}</dd></div></dl>
      <div class="columns even"><div>
        ${section('Per kategori', html`<div class="segmented links">${seg('Pengeluaran', type === 'expense', link('laporan', { ...p, jenis: '' }))}${seg('Pemasukan', type === 'income', link('laporan', { ...p, jenis: 'income' }))}</div>
          ${cats.rows.length ? categoryBars(cats.rows, { href: (r) => link('transaksi', { bulan: yearly ? 'semua' : ym, kategori: r.id, jenis: type }) }) : empty(`Tidak ada ${type === 'expense' ? 'pengeluaran' : 'pemasukan'} di periode ini.`)}`)}
        ${cats.rows.some((r) => r.children.length > 1) && section('Rincian subkategori', html`<ul class="breakdown">${cats.rows.filter((r) => r.children.length > 1).map((r) => html`<li><b>${catInfo(r.id).icon} ${catInfo(r.id).name}</b><ul>${r.children.map(([id, v]) => html`<li class="bar-line"><span>${id === r.id ? 'Tanpa subkategori' : catInfo(id).name}</span><span class="num">${fmtMoney(v)}</span></li>`)}</ul></li>`)}</ul>`)}
      </div><div>
        ${section('Masuk dan keluar, 12 bulan', chart('columns', { labels, titles, height: 220, series: [{ name: 'Masuk', color: 'var(--series-in)', values: series.map((s) => s.income) }, { name: 'Keluar', color: 'var(--series-out)', values: series.map((s) => s.expense) }] }))}
        ${section('Total saldo di akhir bulan', chart('lines', { labels, titles, height: 200, series: [{ name: 'Total saldo', color: 'var(--series-in)', values: worth, area: true }] }))}
      </div></div>`,
  };
}
