// Halaman pengelolaan: dompet, target tabungan, kategori, hutang, transaksi berulang, acara, dan menu Lainnya.
import { icon } from '../icons.js';
import { CATEGORY_KINDS, FREQUENCIES, WALLET_TYPES } from '../schema.js';
import { debtStatus, isDue, isFinished, summary, totalBalance } from '../logic.js';
import { store } from '../store.js';
import { daysBetween, fmtDate, fmtMoney, fmtRelative, html, today } from '../util.js';
import { currentBalances, dueText, empty, link, list, meter, money, section, sortedCategories, txTitle, walletInfo } from './common.js';

export function dompet() {
  const saldo = currentBalances();
  const all = list('wallets');
  const groups = Object.entries(WALLET_TYPES).map(([type, label]) => ({ label, items: all.filter((w) => w.type === type && !w.archived) })).filter((g) => g.items.length);
  const archived = all.filter((w) => w.archived);
  const row = (w) => html`<li><button type="button" class="row" data-act="wallet-menu" data-id="${w.id}"><span class="emoji">${w.icon}</span><span class="grow"><b>${w.name}</b>${w.excluded && html`<small>Di luar total</small>`}</span><span class="num">${fmtMoney(saldo[w.id])}</span></button></li>`;
  return {
    title: 'Dompet', action: { act: 'new-wallet', label: 'Dompet baru' },
    body: html`<p class="figure lead"><small>Total saldo</small>${fmtMoney(totalBalance(store.data, today()))}</p>
      <div class="grid">${groups.map((g) => section(g.label, html`<ul class="rows">${g.items.map(row)}</ul>`))}${archived.length > 0 && section('Diarsipkan', html`<ul class="rows">${archived.map(row)}</ul>`)}</div>`,
  };
}

export function target() {
  const saldo = currentBalances();
  const goals = list('wallets').filter((w) => w.type === 'goal' && !w.archived);
  return {
    title: 'Target Tabungan', action: { act: 'new-goal', label: 'Target baru' },
    body: goals.length ? html`<div class="grid">${goals.map((w) => {
      const has = saldo[w.id], left = w.goalAmount - has;
      const months = w.goalDate ? Math.max(1, Math.ceil(daysBetween(today(), w.goalDate) / 30.4)) : 0;
      const plan = left <= 0 ? 'Target tercapai.' : !w.goalDate ? `Kurang ${fmtMoney(left)} lagi.`
        : w.goalDate < today() ? `Kurang ${fmtMoney(left)}, dan tanggal targetnya sudah lewat.`
        : `Sisihkan ${fmtMoney(Math.ceil(left / months / 1000) * 1000)} per bulan agar tercapai ${fmtDate(w.goalDate)}.`;
      return html`<section class="card budget"><header><span class="emoji">${w.icon}</span><span class="grow"><b>${w.name}</b><small>Target ${fmtMoney(w.goalAmount)}</small></span><button type="button" class="icon-btn" data-act="edit-wallet" data-id="${w.id}" aria-label="Ubah ${w.name}">${icon('edit', 18)}</button></header>
        <div class="bar-line"><b class="num">${fmtMoney(has)}</b><span class="level">${Math.round((has / (w.goalAmount || 1)) * 100)}%</span></div>${meter(has / (w.goalAmount || 1))}<p class="sub">${plan}</p>
        <div class="actions"><button type="button" class="btn small primary" data-act="save-goal" data-id="${w.id}">Tambah tabungan</button><a class="btn small" href="${link('transaksi', { dompet: w.id })}">Riwayat</a></div></section>`;
    })}</div>` : empty('Buat target untuk dana darurat, liburan, atau barang impian. Menabung dicatat sebagai transfer, jadi tidak dihitung sebagai pengeluaran.', html`<button type="button" class="btn primary" data-act="new-goal">Buat target</button>`),
  };
}

export function kategori(p) {
  const kind = p.jenis === 'income' ? 'income' : 'expense';
  const item = (c, child) => html`<li><button type="button" class="row${child ? ' child' : ''}" data-act="edit-category" data-id="${c.id}"><span class="emoji">${c.icon}</span><span class="grow"><b>${c.name}</b></span>${icon('right', 18)}</button></li>`;
  return {
    title: 'Kategori', action: { act: 'new-category', label: 'Kategori baru', data: kind },
    body: html`<div class="segmented links">${Object.entries(CATEGORY_KINDS).map(([k, l]) => html`<a href="${link('kategori', { jenis: k })}" class="${k === kind ? 'on' : ''}">${l}</a>`)}</div>
      <section class="card"><ul class="rows">${sortedCategories(kind).flatMap((c) => [item(c), ...c.children.map((x) => item(x, true))])}</ul></section>`,
  };
}

export function hutang() {
  const rows = list('debts').map((d) => ({ d, s: debtStatus(store.data, d) }));
  const block = (kind, title, note) => {
    const items = rows.filter(({ d, s }) => d.kind === kind && !s.settled).sort((a, b) => ((a.d.dueDate || '9') < (b.d.dueDate || '9') ? -1 : 1));
    const total = items.reduce((t, { s }) => t + s.remaining, 0);
    return section(title, items.length ? html`<p class="figure">${fmtMoney(total)}</p><ul class="debts">${items.map(({ d, s }) => html`<li>
        <div class="bar-line"><b>${d.person}</b><b class="num">${fmtMoney(s.remaining)}</b></div>${meter(s.paid / s.principal)}
        <p class="sub${d.dueDate && d.dueDate < today() ? ' late' : ''}">${[d.dueDate && dueText(d.dueDate), s.paid > 0 && `sudah ${kind === 'debt' ? 'dibayar' : 'diterima'} ${fmtMoney(s.paid)}`, d.note].filter(Boolean).join(' · ')}</p>
        <div class="actions"><button type="button" class="btn small primary" data-act="pay-debt" data-id="${d.id}">${kind === 'debt' ? 'Bayar' : 'Terima pembayaran'}</button><button type="button" class="btn small" data-act="debt-history" data-id="${d.id}">Riwayat</button><button type="button" class="btn small" data-act="edit-debt" data-id="${d.id}">Ubah</button></div></li>`)}</ul>` : empty(note));
  };
  const done = rows.filter(({ s }) => s.settled);
  return {
    title: 'Hutang & Piutang', action: { act: 'new-debt', label: 'Catat baru' },
    body: html`<div class="grid">${block('debt', 'Hutang saya', 'Tidak ada hutang yang belum lunas.')}${block('loan', 'Dipinjam orang lain', 'Tidak ada uang yang sedang dipinjam orang.')}</div>
      ${done.length > 0 && section('Sudah lunas', html`<ul class="rows">${done.map(({ d, s }) => html`<li><button type="button" class="row" data-act="debt-history" data-id="${d.id}"><span class="emoji">✅</span><span class="grow"><b>${d.person}</b><small>${d.kind === 'debt' ? 'Hutang' : 'Piutang'}</small></span><span class="num">${fmtMoney(s.principal)}</span></button></li>`)}</ul>`)}`,
  };
}

const UNIT = { daily: 'hari', weekly: 'minggu', monthly: 'bulan', yearly: 'tahun' };
export function berulang() {
  const now = today();
  const all = list('recurring').sort((a, b) => (a.next < b.next ? -1 : 1));
  const due = all.filter((r) => !r.auto && isDue(r, now));
  const rest = all.filter((r) => !due.includes(r));
  const name = (r) => r.note || txTitle(r).title;
  const often = (r) => (r.interval > 1 ? `Setiap ${r.interval} ${UNIT[r.freq]}` : FREQUENCIES[r.freq]);
  return {
    title: 'Berulang & Tagihan', action: { act: 'new-recurring', label: 'Jadwal baru' },
    body: all.length ? html`${due.length > 0 && section('Perlu dibayar', html`<ul class="debts">${due.map((r) => html`<li><div class="bar-line"><b>${txTitle(r).icon} ${name(r)}</b>${money(r.amount, r.type)}</div><p class="sub${r.next < now ? ' late' : ''}">${dueText(r.next)} · ${walletInfo(r.walletId).name}</p>
        <div class="actions"><button type="button" class="btn small primary" data-act="pay-bill" data-id="${r.id}">Bayar</button><button type="button" class="btn small" data-act="skip-bill" data-id="${r.id}">Lewati kali ini</button></div></li>`)}</ul>`)}
      ${rest.length > 0 && section('Jadwal', html`<ul class="rows">${rest.map((r) => html`<li><button type="button" class="row" data-act="edit-recurring" data-id="${r.id}"><span class="emoji">${txTitle(r).icon}</span><span class="grow"><b>${name(r)}</b><small>${often(r)} · ${r.paused ? 'dijeda' : isFinished(r) ? 'sudah berakhir' : fmtRelative(r.next, now).replace(/^[A-Z]/, (c) => c.toLowerCase())}${r.auto && ' · otomatis'}</small></span>${money(r.amount, r.type)}</button></li>`)}</ul>`)}`
      : empty('Gaji, cicilan, langganan, dan tagihan cukup diatur sekali. Pilih dicatat otomatis atau diingatkan saat jatuh tempo.', html`<button type="button" class="btn primary" data-act="new-recurring">Buat jadwal</button>`),
  };
}

export function acara() {
  const row = (e) => {
    const s = summary(list('transactions').filter((t) => t.eventId === e.id));
    return html`<li class="row static"><a class="row-link" href="${link('transaksi', { acara: e.id })}"><span class="emoji">${e.icon}</span><span class="grow"><b>${e.name}</b><small>${[e.end && `Sampai ${fmtDate(e.end)}`, s.income > 0 && `masuk ${fmtMoney(s.income)}`].filter(Boolean).join(' · ') || 'Lihat transaksi'}</small></span><span class="num">${fmtMoney(s.expense)}</span></a>
      <button type="button" class="icon-btn" data-act="edit-event" data-id="${e.id}" aria-label="Ubah ${e.name}">${icon('edit', 18)}</button></li>`;
  };
  const all = list('events'), active = all.filter((e) => !e.done), done = all.filter((e) => e.done);
  return {
    title: 'Acara', action: { act: 'new-event', label: 'Acara baru' },
    body: all.length ? html`${active.length > 0 && section('Berjalan', html`<ul class="rows">${active.map(row)}</ul>`)}${done.length > 0 && section('Selesai', html`<ul class="rows">${done.map(row)}</ul>`)}`
      : empty('Kelompokkan pengeluaran satu acara, misalnya mudik atau liburan, untuk melihat total biayanya.', html`<button type="button" class="btn primary" data-act="new-event">Buat acara</button>`),
  };
}

export const MENU = [
  ['neraca', 'balance', 'Neraca Kekayaan', 'Aset, hutang, dan kekayaan bersih'],
  ['laporan', 'chart', 'Laporan', 'Kategori dan tren bulanan'],
  ['dompet', 'wallet', 'Dompet', 'Tunai, rekening, dan e-wallet'],
  ['target', 'goal', 'Target Tabungan', 'Dana darurat, liburan, dan lainnya'],
  ['hutang', 'debt', 'Hutang & Piutang', 'Pinjaman dan pembayarannya'],
  ['berulang', 'repeat', 'Berulang & Tagihan', 'Gaji, cicilan, dan langganan'],
  ['acara', 'event', 'Acara', 'Total biaya per acara'],
  ['kategori', 'tag', 'Kategori', 'Ubah nama, ikon, dan subkategori'],
  ['pengaturan', 'gear', 'Pengaturan', 'Google Drive, Excel, dan tampilan'],
];
export const lainnya = () => ({
  title: 'Lainnya',
  body: html`<section class="card"><ul class="rows">${MENU.map(([path, ic, label, sub]) => html`<li><a class="row" href="#/${path}"><span class="emoji line">${icon(ic)}</span><span class="grow"><b>${label}</b><small>${sub}</small></span>${icon('right', 18)}</a></li>`)}</ul></section>`,
});
