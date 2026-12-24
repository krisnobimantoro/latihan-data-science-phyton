// Neraca kekayaan: harta, kewajiban, dan kekayaan bersih pada satu tanggal, dibanding tanggal lain.
import { icon } from '../icons.js';
import { ASSET_TYPES } from '../schema.js';
import { assetGain, assetTxs, assetValuations, assetValue, balanceSheet, healthRatios, wealthChange } from '../logic.js';
import { chart } from '../charts.js';
import { store } from '../store.js';
import { daysBetween, fmtDate, fmtMoney, fmtMonth, fmtMonthShort, fmtNumber, fmtPercent, html, monthOf, monthRange, shiftMonth, today } from '../util.js';
import { byNewest, empty, get, link, list, section, txRow } from './common.js';
import { monthNav } from './transaksi.js';

const one = (n) => fmtNumber(Math.round(n * 10) / 10); // satu angka di belakang koma
const signed = (n) => (n > 0 ? '+' : '') + fmtMoney(n);
// Nilai emas dan surat berharga cepat berubah; rumah dan kendaraan cukup ditinjau setahun sekali.
const FRESH_DAYS = { gold: 45, securities: 45, crypto: 45 };
const lastValued = (a) => [...assetValuations(store.data, a.id), ...assetTxs(store.data, a.id)].reduce((m, x) => (x.date > m ? x.date : m), '');
const isStale = (a) => daysBetween(lastValued(a), today()) > (FRESH_DAYS[a.type] || 365);

const COMPARE = { bulan: 'Bulan lalu', tahun: 'Awal tahun', setahun: 'Setahun lalu' };
function compareDate(key, ym) {
  if (key === 'tahun') return `${ym.slice(0, 4) - 1}-12-31`;
  return monthRange(shiftMonth(ym, key === 'setahun' ? -12 : -1)).to;
}

export function neraca(p) {
  const now = today(), current = monthOf(now);
  const ym = p.di && p.di < current ? p.di : current;
  const date = ym === current ? now : monthRange(ym).to;
  const compare = Object.hasOwn(COMPARE, p.banding) ? p.banding : 'bulan', before = compareDate(compare, ym);
  const sheet = balanceSheet(store.data, date), prev = balanceSheet(store.data, before);
  const change = wealthChange(store.data, before, date);
  const assets = list('assets');
  const stale = ym === current ? assets.filter((a) => assetValue(store.data, a.id) > 0 && isStale(a)) : [];

  const old = new Map([...prev.assets, ...prev.liabilities].flatMap((g) => g.items).map((x) => [x.kind + x.id, x.value]));
  const href = (x) => (x.kind === 'wallet' ? link('transaksi', { dompet: x.id }) : x.kind === 'asset' ? link('aset', { id: x.id }) : '#/hutang');
  const row = (x) => {
    const diff = x.value - (old.get(x.kind + x.id) || 0);
    const sub = x.kind === 'asset' ? ASSET_TYPES[x.type] : x.kind === 'debt' && get('debts', x.id)?.kind === 'loan' ? 'Piutang' : '';
    return html`<li><a class="row" href="${href(x)}"><span class="emoji">${x.icon}</span><span class="grow"><b>${x.name}</b>${sub && html`<small>${sub}</small>`}</span><span class="value"><span class="num">${fmtMoney(x.value)}</span>${Math.abs(diff) >= 1 && html`<small class="num">${signed(diff)}</small>`}</span></a></li>`;
  };
  const side = (title, groups, total, note, action) => html`<section class="card statement"><header class="card-head"><h2>${title}</h2>${action}</header>
    ${groups.map((g) => html`<div class="group"><div class="bar-line"><h3>${g.label}</h3><span class="num">${fmtMoney(g.total)}</span></div><ul class="rows">${g.items.map(row)}</ul></div>`)}
    ${!groups.length && html`<p class="sub">${note}</p>`}
    <div class="total bar-line"><b>Total ${title.toLowerCase()}</b><b class="num">${fmtMoney(total)}</b></div></section>`;
  const add = (act, label, ic = 'plus') => html`<button type="button" class="more-link" data-act="${act}">${icon(ic, 16)}${label}</button>`;

  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(ym, i - 11));
  const trend = months.map((m) => balanceSheet(store.data, m === ym ? date : monthRange(m).to));

  return {
    title: 'Neraca Kekayaan', action: { act: 'new-asset', label: 'Aset baru' },
    body: html`<div class="toolbar">${monthNav(ym, (m) => link('neraca', { ...p, di: m }), current)}</div>
      <section class="hero"><div class="hero-top"><span>Kekayaan bersih per ${fmtDate(date)}</span></div><p class="hero-total">${fmtMoney(sheet.netWorth)}</p>
        <p class="hero-sub">${change.total === 0 ? 'Tidak berubah' : `${change.total > 0 ? 'Naik' : 'Turun'} ${fmtMoney(Math.abs(change.total))}${prev.netWorth > 0 && Math.abs(change.total) <= prev.netWorth ? ` (${one(Math.abs((change.total / prev.netWorth) * 100))}%)` : ''}`} sejak ${fmtDate(before)}</p>
        <dl><div><dt>Total aset</dt><dd>${fmtMoney(sheet.totalAssets)}</dd></div><div><dt>Total kewajiban</dt><dd>${fmtMoney(sheet.totalLiabilities)}</dd></div></dl></section>
      ${!assets.length && html`<section class="card start"><h2>Lengkapi neraca Anda</h2><p class="sub">Saldo dompet, hutang, dan piutang terisi sendiri dari catatan Anda. Yang perlu ditambahkan hanya harta dan hutang yang sudah ada sebelumnya.</p><ol>
        <li><a href="#/dompet">Periksa saldo tunai, rekening, dan e-wallet${icon('right', 18)}</a></li>
        <li><button type="button" data-act="new-asset">Tambah aset: rumah, kendaraan, emas, investasi${icon('right', 18)}</button></li>
        <li><button type="button" data-act="old-debt">Catat hutang atau cicilan yang sedang berjalan${icon('right', 18)}</button></li></ol></section>`}
      ${stale.length > 0 && html`<section class="card nudge"><span class="grow"><b>${stale.length === 1 ? `Nilai ${stale[0].name} sudah lama tidak diperbarui` : `${stale.length} aset sudah lama tidak diperbarui nilainya`}</b><small>Neraca memakai nilai terakhir yang Anda isi.</small></span><button type="button" class="btn small primary" data-act="revalue">Perbarui</button></section>`}
      <div class="compare"><span>Dibanding</span><div class="segmented links">${Object.entries(COMPARE).map(([k, l]) => html`<a href="${link('neraca', { ...p, banding: k })}" class="${k === compare ? 'on' : ''}">${l}</a>`)}</div></div>
      <div class="columns even"><div>${side('Aset', sheet.assets, sheet.totalAssets, 'Belum ada aset yang tercatat.', assets.length > 0 && add('revalue', 'Perbarui nilai', 'edit'))}</div>
        <div>${side('Kewajiban', sheet.liabilities, sheet.totalLiabilities, 'Tidak ada hutang yang belum lunas.', add('old-debt', 'Tambah hutang'))}
        ${section('Yang mengubah kekayaan Anda', html`<p class="sub">Sejak ${fmtDate(before)}</p><ul class="lines">
          <li class="bar-line"><span>Pemasukan dikurangi pengeluaran</span><span class="num">${signed(change.saved)}</span></li>
          <li class="bar-line"><span>Naik turunnya nilai aset</span><span class="num">${signed(change.revalued)}</span></li>
          <li class="bar-line"><span>Harta dan hutang lama yang baru dicatat, dan lainnya</span><span class="num">${signed(change.other)}</span></li>
          <li class="bar-line total"><b>Perubahan kekayaan bersih</b><b class="num">${signed(change.total)}</b></li></ul>`)}</div></div>
      <div class="columns even"><div>${section('Kekayaan bersih, 12 bulan', chart('lines', { labels: months.map(fmtMonthShort), titles: months.map(fmtMonth), height: 200, series: [{ name: 'Kekayaan bersih', color: 'var(--series-in)', values: trend.map((t) => t.netWorth), area: true }], extra: [{ name: 'Aset', values: trend.map((t) => t.totalAssets) }, { name: 'Kewajiban', values: trend.map((t) => t.totalLiabilities) }] }))}</div>
        <div>${health(date)}</div></div>`,
  };
}

function health(date) {
  const r = healthRatios(store.data, date);
  const item = (title, value, level, text) => html`<li><div class="bar-line"><b>${title}</b>${value === null ? html`<small>Belum cukup data</small>` : html`<span class="verdict ${level}">${icon(level === 'ok' ? 'check' : 'alert', 15)}${{ ok: 'Baik', near: 'Perlu perhatian', over: 'Berisiko' }[level]}</span>`}</div>
    ${value !== null && html`<p class="figure">${value}</p>`}<p class="sub">${text}</p></li>`;
  return section('Kesehatan keuangan', html`<ul class="health">
    ${item('Dana darurat', r.emergency === null ? null : `${one(r.emergency)} bulan`, r.emergency >= 3 ? 'ok' : r.emergency >= 1 ? 'near' : 'over', 'Lama kas dan deposito mencukupi pengeluaran bila pemasukan berhenti. Patokan umum: 3 sampai 6 bulan.')}
    ${item('Hutang terhadap aset', r.debt === null ? null : fmtPercent(r.debt), r.debt <= 0.5 ? 'ok' : r.debt <= 1 ? 'near' : 'over', 'Bagian harta yang dibiayai hutang. Patokan umum: di bawah 50%.')}
    ${item('Porsi yang ditabung', r.saving === null ? null : fmtPercent(r.saving), r.saving >= 0.1 ? 'ok' : r.saving >= 0 ? 'near' : 'over', 'Pemasukan yang tidak dibelanjakan selama 90 hari terakhir. Patokan umum: minimal 10%.')}</ul>`);
}

export function aset(p) {
  const a = get('assets', p.id);
  if (!a) return { title: 'Aset', back: '#/neraca', body: empty('Aset ini tidak ditemukan.', html`<a class="btn small" href="#/neraca">Kembali ke neraca</a>`) };
  const now = today(), value = assetValue(store.data, a.id), g = assetGain(store.data, a);
  const values = assetValuations(store.data, a.id).reverse(), txs = assetTxs(store.data, a.id).sort(byNewest);
  const first = [...values, ...txs].reduce((m, x) => (x.date < m ? x.date : m), now);
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(monthOf(now), i - 11)).filter((m) => m >= monthOf(first));
  return {
    title: a.name, back: '#/neraca',
    body: html`<div class="columns even"><div>
        <section class="card budget"><header><span class="emoji">${a.icon}</span><span class="grow"><b>${ASSET_TYPES[a.type]}</b><small>Terakhir diperbarui ${fmtDate(lastValued(a) || now)}</small></span><button type="button" class="icon-btn" data-act="edit-asset" data-id="${a.id}" aria-label="Ubah aset">${icon('edit', 18)}</button></header>
          <p class="figure">${fmtMoney(value)}</p>
          ${g && html`<p class="sub">${g.gain >= 0 ? 'Untung' : 'Rugi'} ${fmtMoney(Math.abs(g.gain))} (${one(Math.abs(g.ratio) * 100)}%) dari modal ${fmtMoney(g.bought)}${g.sold > 0 && `, sudah termasuk ${fmtMoney(g.sold)} dari penjualan`}.</p>`}
          ${a.note && html`<p class="sub">${a.note}</p>`}
          <div class="actions"><button type="button" class="btn small primary" data-act="value-asset" data-id="${a.id}">Perbarui nilai</button><button type="button" class="btn small" data-act="buy-asset" data-id="${a.id}">Beli lagi</button>${value > 0 && html`<button type="button" class="btn small" data-act="sell-asset" data-id="${a.id}">Jual</button>`}</div></section>
        ${months.length > 1 && section('Nilai per akhir bulan', chart('lines', { labels: months.map(fmtMonthShort), titles: months.map(fmtMonth), height: 180, series: [{ name: a.name, color: 'var(--series-in)', values: months.map((m) => assetValue(store.data, a.id, m === monthOf(now) ? now : monthRange(m).to)), area: true }] }))}
      </div><div>
        ${txs.length > 0 && section('Jual beli', html`<ul class="rows">${txs.map((t) => txRow(t, { showDate: true }))}</ul>`)}
        ${section('Riwayat penilaian', values.length ? html`<ul class="rows">${values.map((v) => html`<li><button type="button" class="row" data-act="edit-valuation" data-id="${v.id}"><span class="grow"><b>${fmtDate(v.date)}</b>${v.note && html`<small>${v.note}</small>`}</span><span class="num">${fmtMoney(v.amount)}</span>${icon('right', 18)}</button></li>`)}</ul>` : html`<p class="sub">Belum pernah dinilai ulang. Nilainya masih sama dengan harga beli.</p>`)}
      </div></div>`,
  };
}
