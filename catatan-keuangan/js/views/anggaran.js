import { icon } from '../icons.js';
import { BUDGET_PERIODS } from '../schema.js';
import { budgetStatus } from '../logic.js';
import { store } from '../store.js';
import { fmtDate, fmtMoney, fmtMonth, html, monthOf, today } from '../util.js';
import { catInfo, empty, link, list, meter, walletInfo } from './common.js';

export function anggaran() {
  const now = today();
  const rows = list('budgets').map((b) => ({ b, s: budgetStatus(store.data, b, now) }));
  const order = { over: 0, near: 1, ok: 2 };
  const active = rows.filter(({ s }) => now <= s.to).sort((a, b) => order[a.s.level] - order[b.s.level] || b.s.ratio - a.s.ratio);
  const past = rows.filter(({ s }) => now > s.to);
  const label = ({ b, s }) => (b.period === 'monthly' ? fmtMonth(monthOf(s.from)) : b.period === 'yearly' ? s.from.slice(0, 4) : `${fmtDate(s.from)} – ${fmtDate(s.to)}`);

  const card = (r) => {
    const { b, s } = r;
    const c = b.categoryId ? catInfo(b.categoryId) : { name: 'Semua pengeluaran', icon: '🧮' };
    const running = now >= s.from && now <= s.to;
    const advice = s.level === 'over' ? `Sudah lewat ${fmtMoney(-s.remaining)} dari batas.`
      : !running ? (now < s.from ? 'Belum dimulai.' : `Selesai dengan sisa ${fmtMoney(s.remaining)}.`)
      : s.projected > b.amount ? `Dengan kecepatan sekarang, akhir periode mencapai ${fmtMoney(Math.round(s.projected / 1000) * 1000)}. Agar cukup, tahan di ${fmtMoney(Math.floor(s.perDay / 100) * 100)} per hari.`
      : `Aman sampai ${fmtMoney(Math.floor(s.perDay / 100) * 100)} per hari untuk ${s.daysLeft} hari lagi.`;
    return html`<section class="card budget"><header><span class="emoji">${c.icon}</span><span class="grow"><b>${c.name}</b><small>${BUDGET_PERIODS[b.period]} · ${label(r)}${b.walletId && ` · ${walletInfo(b.walletId).name}`}</small></span>
        <button type="button" class="icon-btn" data-act="edit-budget" data-id="${b.id}" aria-label="Ubah anggaran ${c.name}">${icon('edit', 18)}</button></header>
      <div class="bar-line"><span><b class="num">${fmtMoney(s.spent)}</b> <small>dari ${fmtMoney(b.amount)}</small></span><span class="level ${s.level}">${s.level !== 'ok' && icon('alert', 15)}${Math.round(s.ratio * 100)}%</span></div>
      ${meter(s.ratio, s.level, running ? s.timeRatio : undefined)}
      <p class="sub">${advice}</p>
      <a class="more-link" href="${link('transaksi', { bulan: monthOf(running ? now : s.from), kategori: b.categoryId, dompet: b.walletId, jenis: 'expense' })}">Lihat transaksi${icon('right', 16)}</a></section>`;
  };
  return {
    title: 'Anggaran',
    action: { act: 'new-budget', label: 'Anggaran baru' },
    body: rows.length
      ? html`${active.length > 0 && html`<p class="note">Garis tegak pada bilah menandai seberapa jauh periode sudah berjalan.</p><div class="grid">${active.map(card)}</div>`}
        ${past.length > 0 && html`<h2 class="group-title">Sudah berakhir</h2><div class="grid">${past.map(card)}</div>`}`
      : empty('Anggaran membatasi pengeluaran per kategori atau keseluruhan, dan memberi tahu berapa yang aman dipakai per hari.', html`<button type="button" class="btn primary" data-act="new-budget">Buat anggaran</button>`),
  };
}
