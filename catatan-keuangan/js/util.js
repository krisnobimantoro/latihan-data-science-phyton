// Fungsi bantu: HTML aman, tanggal, dan angka. Tidak bergantung pada browser
// supaya bisa dipakai juga di Web Worker dan di tes.
import { CONFIG } from '../config.js';

// ---------- HTML ----------
// Semua nilai yang disisipkan lewat html`...` otomatis di-escape,
// jadi catatan berisi "<b>" tampil apa adanya dan tidak pernah dijalankan.
class Html {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}
export const raw = (s) => new Html(String(s));
export const esc = (v) =>
  String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const toHtml = (v) => {
  if (v === null || v === undefined || v === false || v === true) return '';
  if (v instanceof Html) return v.s;
  if (Array.isArray(v)) return v.map(toHtml).join('');
  return esc(v);
};
export function html(strings, ...values) {
  return new Html(strings.reduce((out, s, i) => out + s + (i < values.length ? toHtml(values[i]) : ''), ''));
}

// ---------- ID ----------
export function uid(prefix = '') {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return prefix + '-' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
// Hash pendek yang selalu sama untuk teks yang sama (cyrb53).
export function hash(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// ---------- Tanggal ----------
// Tanggal selalu berupa teks 'YYYY-MM-DD', sehingga bebas dari masalah zona waktu
// dan bisa langsung dibandingkan dengan < dan >.
const pad = (n) => String(n).padStart(2, '0');
export const today = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const utc = (s) => new Date(s + 'T00:00:00Z');
const iso = (d) => d.toISOString().slice(0, 10);

export function isDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = utc(s);
  return !Number.isNaN(d.getTime()) && iso(d) === s;
}
export function addDays(s, n) {
  const d = utc(s);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}
export const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m: 1..12
// Tanggal 31 Januari + 1 bulan = 28/29 Februari, bukan 3 Maret.
export function addMonths(s, n) {
  const [y, m, d] = s.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12), nm = (total % 12) + 1;
  return `${ny}-${pad(nm)}-${pad(Math.min(d, lastDay(ny, nm)))}`;
}
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 86400000);
export const monthOf = (s) => s.slice(0, 7);
export const shiftMonth = (ym, n) => addMonths(ym + '-01', n).slice(0, 7);
export function monthRange(ym) {
  const [y, m] = ym.split('-').map(Number);
  return { from: `${ym}-01`, to: `${ym}-${pad(lastDay(y, m))}` };
}

const dfmt = (opts) => {
  const f = new Intl.DateTimeFormat(CONFIG.lokal, { timeZone: 'UTC', ...opts });
  return (s) => f.format(utc(s));
};
export const fmtDate = dfmt({ day: 'numeric', month: 'short', year: 'numeric' });
const fRange = new Intl.DateTimeFormat(CONFIG.lokal, { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
export const fmtRange = (from, to) => fRange.formatRange(utc(from), utc(to));
export const fmtDayName = dfmt({ weekday: 'long' });
const fMonthYear = dfmt({ month: 'long', year: 'numeric' });
export const fmtMonth = (ym) => fMonthYear(ym + '-01');
const fMonthShort = dfmt({ month: 'short' });
export const fmtMonthShort = (ym) => fMonthShort(ym + '-01');
export function fmtRelative(s, now = today()) {
  const n = daysBetween(now, s);
  if (n === 0) return 'Hari ini';
  if (n === -1) return 'Kemarin';
  if (n === 1) return 'Besok';
  if (n > 1 && n <= 30) return `${n} hari lagi`;
  if (n < 0 && n >= -30) return `${-n} hari lalu`;
  return fmtDate(s);
}

// ---------- Angka ----------
const money = new Intl.NumberFormat(CONFIG.lokal, {
  style: 'currency', currency: CONFIG.mataUang, minimumFractionDigits: 0, maximumFractionDigits: 2,
});
const plain = new Intl.NumberFormat(CONFIG.lokal, { maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat(CONFIG.lokal, { notation: 'compact', maximumFractionDigits: 1 });
export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
export const fmtMoney = (n) => money.format(round2(n)).replace(/^-/, '−');
export const fmtNumber = (n) => plain.format(round2(n));
export const fmtCompact = (n) => compact.format(n).replace(/^-/, '−');
export const fmtPercent = (x) => `${Math.round(x * 100)}%`;

// Kolom jumlah menerima hitungan sederhana, misalnya "25.000 + 12.500".
// Titik dianggap pemisah ribuan dan koma pemisah desimal.
const OPS = { '×': '*', x: '*', X: '*', '÷': '/', ':': '/', '−': '-', '–': '-' };
export function parseAmount(text) {
  const s = String(text).replace(/rp/gi, '').replace(/[×xX÷:−–]/g, (c) => OPS[c]).replace(/\s/g, '');
  if (!s) return null;
  const tokens = s.match(/[\d.]*\d(?:,\d*)?|[+\-*/]|./g) || [];
  let pos = 0;
  const number = () => {
    let sign = 1;
    while (tokens[pos] === '-' || tokens[pos] === '+') if (tokens[pos++] === '-') sign = -sign;
    const t = tokens[pos++];
    if (t === undefined || !/^\d|^\.\d/.test(t)) throw new Error('angka');
    return sign * Number(t.replace(/\./g, '').replace(',', '.'));
  };
  const term = () => {
    let v = number();
    while (tokens[pos] === '*' || tokens[pos] === '/') v = tokens[pos++] === '*' ? v * number() : v / number();
    return v;
  };
  try {
    let v = term();
    while (tokens[pos] === '+' || tokens[pos] === '-') v = tokens[pos++] === '+' ? v + term() : v - term();
    if (pos !== tokens.length || !Number.isFinite(v)) return null;
    return round2(v);
  } catch {
    return null;
  }
}
// Merapikan ketikan pengguna: "25000+12500" menjadi "25.000 + 12.500".
export function formatAmountInput(text) {
  return String(text)
    .replace(/[^\d,.+\-*/×÷−xX:]/g, '')
    .replace(/[*xX]/g, '×').replace(/[/:]/g, '÷').replace(/-/g, '−')
    .split(/([+−×÷])/)
    .map((part) => {
      if (/^[+−×÷]$/.test(part)) return ` ${part} `;
      const [int, ...dec] = part.split(',');
      const digits = int.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
      const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
      return dec.length ? `${grouped || '0'},${dec.join('').replace(/\D/g, '').slice(0, 2)}` : grouped;
    })
    .join('')
    .replace(/^ /, '');
}
