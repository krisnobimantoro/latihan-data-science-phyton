import { icon } from '../icons.js';
import { BUDGET_PERIODS, TIME_UNITS } from '../schema.js';
import { budgetHistory, budgetPlan, budgetTree } from '../logic.js';
import { chart } from '../charts.js';
import { store } from '../store.js';
import { daysBetween, fmtDate, fmtMoney, fmtMonthShort, fmtRange, fmtRelative, html, today } from '../util.js';
import { catInfo, empty, get, link, mainBudgets, meter, more, section, walletInfo } from './common.js';

export const budgetIcon = (b) => (b.scope === 'category' ? catInfo(b.categoryId).icon : b.scope === 'all' ? '🧮' : '🗂️');
const floor100 = (n) => fmtMoney(Math.floor(n / 100) * 100);

function periodName(plan) {
  if (plan.period !== 'interval') return BUDGET_PERIODS[plan.period];
  return `Setiap ${plan.every > 1 ? plan.every + ' ' : ''}${TIME_UNITS[plan.unit].toLowerCase()}`;
}
// Saran belanja. Untuk periode panjang, batas per bulan lebih berguna daripada per hari.
function advice(s) {
  if (!s.limit) return 'Batasnya belum ada. Tambahkan sub-anggaran, atau isi batasnya.';
  if (s.state === 'upcoming') return `Dimulai ${fmtRelative(s.from).toLowerCase()}.`;
  if (s.level === 'over') return `Sudah lewat ${fmtMoney(-s.remaining)} dari batas.`;
  if (s.state === 'ended') return `Selesai dengan sisa ${fmtMoney(s.remaining)}.`;
  if (s.daysLeft === 1) return `Sisa ${fmtMoney(s.remaining)} untuk hari ini.`;
  const long = s.daysLeft > 60;
  const pace = long ? `${floor100(s.perDay * 30.4375)} per bulan` : `${floor100(s.perDay)} per hari`;
  if (s.projected > s.limit) return `Dengan kecepatan sekarang, akhir periode mencapai ${fmtMoney(Math.round(s.projected / 1000) * 1000)}. Agar cukup, tahan di ${pace}.`;
  return `Sisa ${fmtMoney(s.remaining)}. Aman sampai ${pace} untuk ${long ? Math.round(s.daysLeft / 30.4375) + ' bulan' : s.daysLeft + ' hari'} lagi.`;
}
const txLink = (b, s) => link('transaksi', { anggaran: b.id, dari: s.from, sampai: s.to });
const spentLine = (s) => html`<div class="bar-line"><span><b class="num">${fmtMoney(s.spent)}</b> <small>dari ${fmtMoney(s.limit)}</small></span><span class="level ${s.level}">${s.level !== 'ok' && icon('alert', 15)}${Math.round(s.ratio * 100)}%</span></div>
  ${meter(s.ratio, s.level, s.state === 'running' && s.totalDays > 1 ? s.timeRatio : undefined)}`;

function subRows(tree) {
  const { b, subs, outside, unallocated } = tree;
  if (!subs.length) return '';
  return html`<ul class="subs">${subs.map(({ b: x, s, share }) => {
      const plan = budgetPlan(store.data, x);
      const own = x.period !== 'inherit';
      return html`<li><button type="button" data-act="edit-budget" data-id="${x.id}"><span class="bar-line"><b>${budgetIcon(x)} ${x.name}</b><span class="level ${s.level}">${s.level !== 'ok' && icon('alert', 14)}<span class="num">${s.remaining >= 0 ? `sisa ${fmtMoney(s.remaining)}` : `lewat ${fmtMoney(-s.remaining)}`}</span></span></span>
        ${meter(s.ratio, s.level)}
        <small>${fmtMoney(s.spent)} dari ${fmtMoney(s.limit)}${own && ` · ${periodName(plan).toLowerCase()}${s.state === 'upcoming' ? `, mulai ${fmtDate(s.from)}` : s.totalDays > 1 ? `, ${fmtRange(s.from, s.to)}` : ', hari ini'}`}${own && share !== s.limit && ` · setara ${fmtMoney(share)} dalam periode induknya`}</small></button></li>`;
    })}
    ${outside > 0 && html`<li class="plain bar-line"><span>Pengeluaran di luar sub-anggaran</span><span class="num">${fmtMoney(outside)}</span></li>`}
    ${!b.auto && unallocated > 0 && html`<li class="plain bar-line"><span>Batas yang belum dibagi</span><span class="num">${fmtMoney(unallocated)}</span></li>`}
    ${!b.auto && unallocated < 0 && html`<li class="plain bar-line over"><span>${icon('alert', 15)}Jumlah sub-anggaran melebihi induknya</span><span class="num">${fmtMoney(-unallocated)}</span></li>`}</ul>`;
}

function card(tree) {
  const { b, s } = tree;
  const scope = b.scope === 'all' ? 'Semua kategori' : b.scope === 'subs' ? `${tree.subs.length} sub-anggaran` : catInfo(b.categoryId).name;
  return html`<section class="card budget"><header><span class="emoji">${budgetIcon(b)}</span><a class="grow" href="${link('anggaran', { id: b.id })}"><b>${b.name}</b><small>${[scope !== b.name && scope, b.walletId && walletInfo(b.walletId).name, fmtRange(s.from, s.to)].filter(Boolean).join(' · ')}</small></a>
      <button type="button" class="icon-btn" data-act="edit-budget" data-id="${b.id}" aria-label="Ubah anggaran ${b.name}">${icon('edit', 18)}</button></header>
    ${spentLine(s)}<p class="sub">${advice(s)}</p>${subRows(tree)}
    <div class="actions"><button type="button" class="btn small" data-act="new-sub" data-id="${b.id}">${icon('plus', 16)}Sub-anggaran</button><a class="btn small" href="${link('anggaran', { id: b.id })}">Rincian</a></div></section>`;
}

export function anggaran(p) {
  if (p.id && get('budgets', p.id)) return rincian(get('budgets', p.id));
  const now = today();
  const trees = mainBudgets().map((b) => ({ ...budgetTree(store.data, b, now), plan: budgetPlan(store.data, b) }));
  const rank = { over: 0, near: 1, ok: 2 };
  const live = trees.filter((t) => t.s.state !== 'ended'), past = trees.filter((t) => t.s.state === 'ended');
  const groups = Object.keys(BUDGET_PERIODS).map((period) => ({ period, items: live.filter((t) => t.plan.period === period).sort((a, b) => rank[a.s.level] - rank[b.s.level] || b.s.ratio - a.s.ratio) })).filter((g) => g.items.length);
  return {
    title: 'Anggaran', action: { act: 'new-budget', label: 'Anggaran baru' },
    body: trees.length
      ? html`${groups.map((g) => html`<h2 class="group-title">${BUDGET_PERIODS[g.period]}</h2><div class="grid">${g.items.map(card)}</div>`)}
        ${past.length > 0 && html`<h2 class="group-title">Sudah berakhir</h2><div class="grid">${past.map(card)}</div>`}
        <p class="note">Garis tegak pada bilah menandai seberapa jauh periode sudah berjalan.</p>`
      : empty('Buat anggaran utama, lalu pecah menjadi sub-anggaran. Periodenya bisa harian sampai 3 tahunan, dan sub boleh berbeda dari induknya.', html`<button type="button" class="btn primary" data-act="new-budget">Buat anggaran</button>`),
  };
}

function rincian(b) {
  const now = today();
  const tree = budgetTree(store.data, b, now), { s } = tree, plan = budgetPlan(store.data, b);
  const past = budgetHistory(store.data, b, now, plan.period === 'daily' ? 14 : 6);
  const label = (x) => (x.totalDays >= 360 ? x.from.slice(0, 4) : x.totalDays >= 28 ? fmtMonthShort(x.from.slice(0, 7)) : String(Number(x.from.slice(8))));
  const average = past.length > 1 && past.slice(0, -1).reduce((t, x) => t + x.spent, 0) / (past.length - 1);
  return {
    title: b.name, back: '#/anggaran', action: { act: 'new-sub', label: 'Sub-anggaran', data: b.id },
    body: html`<div class="columns even"><div>
        <section class="card budget"><header><span class="emoji">${budgetIcon(b)}</span><span class="grow"><b>${periodName(plan)}</b><small>${fmtRange(s.from, s.to)}${s.state === 'running' && s.totalDays > 1 && ` · hari ke-${daysBetween(s.from, now) + 1} dari ${s.totalDays}`}</small></span>
          <button type="button" class="icon-btn" data-act="edit-budget" data-id="${b.id}" aria-label="Ubah anggaran">${icon('edit', 18)}</button></header>
          ${spentLine(s)}<p class="sub">${advice(s)}</p>${more(txLink(b, s), 'Lihat transaksi')}</section>
        ${tree.subs.length > 0 && section('Sub-anggaran', subRows(tree))}
      </div><div>
        ${past.length > 1 && section('Periode sebelumnya', html`<p class="sub">Rata-rata ${fmtMoney(Math.round(average))} per periode, tidak termasuk yang sedang berjalan.</p>${chart('columns', { labels: past.map(label), titles: past.map((x) => fmtRange(x.from, x.to)), tableHead: 'Periode', height: 210, limit: { name: 'Batas', value: s.limit }, series: [{ name: 'Terpakai', color: 'var(--series-in)', values: past.map((x) => x.spent) }] })}`)}
      </div></div>`,
  };
}
