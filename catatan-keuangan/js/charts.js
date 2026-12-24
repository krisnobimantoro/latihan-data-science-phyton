// Grafik SVG kecil tanpa pustaka tambahan. Setiap grafik punya tooltip dan tabel angkanya.
import { fmtCompact, fmtMoney, html } from './util.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (name, attrs = {}, text) => {
  const e = document.createElementNS(NS, name);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (text !== undefined) e.textContent = text;
  return e;
};

// Batas sumbu yang bulat: 0, 500 rb, 1 jt, ...
function niceTicks(min, max, count = 4) {
  if (max === min) max = min + 1;
  const rough = (max - min) / count, mag = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= rough);
  const ticks = [];
  for (let t = Math.floor(min / step) * step; ; t += step) { ticks.push(t); if (t >= max) return ticks; }
}

let tip;
function showTip(host, x, title, rows) {
  tip ??= Object.assign(document.createElement('div'), { className: 'chart-tip' });
  tip.replaceChildren(Object.assign(document.createElement('div'), { className: 'tip-title', textContent: title }));
  for (const r of rows) {
    const line = document.createElement('div');
    line.className = 'tip-row';
    const k = document.createElement('i');
    k.style.background = r.color;
    line.append(k, Object.assign(document.createElement('strong'), { textContent: r.value }), Object.assign(document.createElement('span'), { textContent: r.name }));
    tip.append(line);
  }
  host.append(tip);
  const w = tip.offsetWidth;
  tip.style.left = `${Math.max(0, Math.min(host.clientWidth - w, x < host.clientWidth / 2 ? x + 14 : x - w - 14))}px`;
}
const hideTip = () => tip?.remove();

function frame(host, { min = 0, max, height = 200, labels, xEvery, xCenter }) {
  const W = host.clientWidth, H = height;
  const ticks = niceTicks(Math.min(0, min), max);
  const lo = ticks[0], hi = ticks.at(-1);
  const m = { l: 8 + Math.max(...ticks.map((t) => fmtCompact(t).length)) * 6.6, r: xCenter ? 8 : 14, t: 10, b: 26 };
  const svg = el('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img' });
  const y = (v) => m.t + (1 - (v - lo) / (hi - lo)) * (H - m.t - m.b);
  const band = (W - m.l - m.r) / labels.length;
  const x = (i) => (xCenter ? m.l + band * (i + 0.5) : m.l + (labels.length > 1 ? (i * (W - m.l - m.r)) / (labels.length - 1) : 0));
  for (const t of ticks) {
    svg.append(el('line', { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t), class: t === 0 ? 'axis' : 'gridline' }));
    svg.append(el('text', { x: m.l - 8, y: y(t) + 4, class: 'tick', 'text-anchor': 'end' }, fmtCompact(t)));
  }
  labels.forEach((l, i) => {
    if (xEvery && i % xEvery !== 0) return;
    svg.append(el('text', { x: x(i), y: H - 7, class: 'tick', 'text-anchor': 'middle' }, l));
  });
  host.replaceChildren(svg);
  return { svg, x, y, band, W, H, m };
}

// Batang berkelompok. series: [{ name, color, values }]
// limit: { name, value } menggambar garis putus-putus sebagai batas.
function columns(host, { labels, titles = labels, series, height, limit }) {
  const max = Math.max(...series.flatMap((s) => s.values), (limit?.value || 0) * 1.12, 1);
  const slot = host.clientWidth / labels.length;
  const { svg, x, y, band, W, H, m } = frame(host, { max, height, labels, xCenter: true, xEvery: Math.ceil(34 / slot) });
  const bw = Math.min(24, Math.max(3, (band * 0.62 - 2 * (series.length - 1)) / series.length));
  const rows = (i) => [...series.map((s) => ({ name: s.name, color: s.color, value: fmtMoney(s.values[i]) })), ...(limit ? [{ name: limit.name, color: 'var(--ink-2)', value: fmtMoney(limit.value) }] : [])];
  labels.forEach((_, i) => {
    const g = el('g', { class: 'band', tabindex: 0, 'aria-label': `${titles[i]}: ${series.map((s) => `${s.name} ${fmtMoney(s.values[i])}`).join(', ')}` });
    g.append(el('rect', { x: x(i) - band / 2, y: m.t, width: band, height: H - m.t - m.b, class: 'hit' }));
    series.forEach((s, k) => {
      const v = s.values[i];
      if (!v) return;
      const left = x(i) - (bw * series.length + 2 * (series.length - 1)) / 2 + k * (bw + 2);
      const top = y(v), h = y(0) - top, r = Math.min(4, bw / 2, h);
      g.append(el('path', { d: `M${left},${y(0)}V${top + r}Q${left},${top} ${left + r},${top}H${left + bw - r}Q${left + bw},${top} ${left + bw},${top + r}V${y(0)}Z`, fill: s.color }));
    });
    const show = () => showTip(host, x(i), titles[i], rows(i));
    g.addEventListener('pointerenter', show);
    g.addEventListener('focus', show);
    g.addEventListener('pointerleave', hideTip);
    g.addEventListener('blur', hideTip);
    svg.append(g);
  });
  if (limit) {
    svg.append(el('line', { x1: m.l, x2: W - m.r, y1: y(limit.value), y2: y(limit.value), class: 'limit' }));
    svg.append(el('text', { x: W - m.r, y: y(limit.value) - 6, class: 'limit-label', 'text-anchor': 'end' }, `${limit.name} ${fmtCompact(limit.value)}`));
  }
}

// Garis. series: [{ name, color, values (null = tidak ada data), area }]
function lines(host, { labels, titles = labels, series, height, xEvery }) {
  const all = series.flatMap((s) => s.values).filter((v) => v !== null);
  const { svg, x, y, W, H, m } = frame(host, { min: Math.min(...all, 0), max: Math.max(...all, 1), height, labels, xEvery });
  for (const s of series) {
    const pts = s.values.map((v, i) => (v === null ? null : [x(i), y(v)])).filter(Boolean);
    if (!pts.length) continue;
    const d = 'M' + pts.map((p) => p.map((n) => n.toFixed(1)).join(',')).join('L');
    if (s.area) svg.append(el('path', { d: `${d}L${pts.at(-1)[0]},${y(0)}L${pts[0][0]},${y(0)}Z`, fill: s.color, opacity: 0.1 }));
    svg.append(el('path', { d, fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    if (s.area) svg.append(el('circle', { cx: pts.at(-1)[0], cy: pts.at(-1)[1], r: 4, fill: s.color, class: 'dot' }));
  }
  const cross = el('line', { y1: m.t, y2: H - m.b, class: 'cross', visibility: 'hidden' });
  const hit = el('rect', { x: m.l, y: 0, width: W - m.l - m.r, height: H - m.b, class: 'hit', tabindex: 0, 'aria-label': 'Grafik garis. Gunakan panah kiri dan kanan untuk membaca nilainya.' });
  svg.append(cross, hit);
  let at = labels.length - 1;
  const show = (i) => {
    at = Math.max(0, Math.min(labels.length - 1, i));
    cross.setAttribute('x1', x(at));
    cross.setAttribute('x2', x(at));
    cross.setAttribute('visibility', 'visible');
    showTip(host, x(at), titles[at], series.filter((s) => s.values[at] !== null).map((s) => ({ name: s.name, color: s.color, value: fmtMoney(s.values[at]) })));
  };
  const hide = () => { cross.setAttribute('visibility', 'hidden'); hideTip(); };
  hit.addEventListener('pointermove', (e) => show(Math.round(((e.clientX - svg.getBoundingClientRect().left - m.l) / (W - m.l - m.r)) * (labels.length - 1))));
  hit.addEventListener('pointerleave', hide);
  hit.addEventListener('focus', () => show(at));
  hit.addEventListener('blur', hide);
  hit.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step) { e.preventDefault(); show(at + step); }
  });
}

// Tempat grafik di halaman. Gambarnya dibuat mountCharts() setelah lebarnya diketahui.
const pending = new Map();
let seq = 0;
export function chart(kind, opts) {
  const id = `g${++seq}`;
  pending.set(id, { kind, opts });
  const { series, titles = opts.labels, tableHead = 'Bulan', key } = opts;
  // extra: kolom yang hanya muncul di tabel.
  const cols = [...series, ...(opts.extra || []), ...(opts.limit ? [{ name: opts.limit.name, values: titles.map(() => opts.limit.value) }] : [])];
  return html`<figure class="chart">
    ${series.length > 1 && html`<div class="legend">${series.map((s) => html`<span><i class="${key || (kind === 'lines' ? 'line' : 'box')}" style="background:${s.color}"></i>${s.name}</span>`)}</div>`}
    <div class="chart-host" id="${id}" style="height:${opts.height || 200}px"></div>
    <details class="chart-table"><summary>Lihat sebagai tabel</summary><div class="table-wrap"><table>
      <thead><tr><th>${tableHead}</th>${cols.map((s) => html`<th>${s.name}</th>`)}</tr></thead>
      <tbody>${titles.map((t, i) => html`<tr><td>${t}</td>${cols.map((s) => html`<td>${s.values[i] === null ? '–' : fmtMoney(s.values[i])}</td>`)}</tr>`)}</tbody></table></div></details></figure>`;
}
const mounted = new Map();
const resize = new ResizeObserver((entries) => entries.forEach(({ target }) => {
  const m = mounted.get(target);
  if (m && target.clientWidth && target.clientWidth !== m.width) draw(target, m);
}));
function draw(host, m) {
  m.width = host.clientWidth;
  hideTip();
  (m.kind === 'lines' ? lines : columns)(host, m.opts);
}
export function mountCharts(root) {
  resize.disconnect();
  mounted.clear();
  for (const [id, m] of pending) {
    const host = root.querySelector('#' + id);
    if (host) { mounted.set(host, m); draw(host, m); resize.observe(host); }
  }
  pending.clear();
}
