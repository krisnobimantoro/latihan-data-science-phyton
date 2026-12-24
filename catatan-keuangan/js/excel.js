// Menerjemahkan data aplikasi <-> workbook Excel.
// ExcelJS diterima sebagai parameter supaya modul ini bisa berjalan di Web Worker dan di tes.
import { TABLES, TABLE_NAMES, TX_TYPES, budgetTitle, emptyData, normalize } from './schema.js';
import { INFLOW, assetValue, balanceSheet, balances, budgetLimit, budgetStatus, debtStatus, monthlySeries, nextAfter, rootCategory } from './logic.js';
import { addDays, fmtDate, hash, isDate, monthOf, monthRange, parseAmount, shiftMonth, today } from './util.js';

const SUMMARY = 'Ringkasan';
const BALANCE = 'Neraca';
const APP_SHEETS = new Set([SUMMARY, BALANCE, ...TABLE_NAMES.map((t) => TABLES[t].sheet)]);
const GREEN = 'FF0E5A43';
const MONEY = '#,##0;[Red]-#,##0';
const DATE = 'dd/mm/yyyy';
const MONEY_LABELS = new Set(['Jumlah', 'Saldo Awal', 'Saldo Saat Ini', 'Target', 'Batas', 'Sisa', 'Terpakai', 'Nilai', 'Nilai Sekarang', 'Harga Beli Awal', 'Aset Total', 'Kewajiban Total', 'Kekayaan Bersih', 'Pemasukan', 'Pengeluaran', 'Selisih', 'Saldo']);

export class ExcelError extends Error {
  constructor(message) { super(message); this.name = 'ExcelError'; }
}

// Kolom yang dihitung aplikasi. Ditulis untuk memudahkan Anda membaca, diabaikan saat dibaca kembali.
const COMPUTED = {
  transactions: [{ after: 'categoryId', label: 'Kategori Induk', width: 20 }],
  wallets: [{ after: 'initial', label: 'Saldo Saat Ini', width: 17, numFmt: MONEY }],
  budgets: [
    { after: 'auto', label: 'Terpakai', width: 16, numFmt: MONEY },
    { after: 'auto', label: 'Sisa', width: 16, numFmt: MONEY },
    { after: 'end', label: 'Periode Dari', width: 14, numFmt: DATE },
    { after: 'end', label: 'Periode Sampai', width: 15, numFmt: DATE },
  ],
  assets: [{ after: 'cost', label: 'Nilai Sekarang', width: 18, numFmt: MONEY }],
  debts: [{ after: 'kind', label: 'Sisa', width: 16, numFmt: MONEY }],
};
const idLabel = (f) => `${f.label} (ID)`;

function columnsOf(table) {
  const { fields } = TABLES[table];
  const cols = [];
  for (const f of fields.filter((x) => !x.hidden)) {
    cols.push({ label: f.label, field: f, width: f.width, numFmt: { number: f.key === 'interval' || f.key === 'every' ? '0' : MONEY, date: DATE, text: '@' }[f.type] });
    for (const c of COMPUTED[table] || []) if (c.after === f.key) cols.push({ ...c, computed: true });
  }
  const visible = cols.length;
  cols.push({ label: 'ID', id: true, hidden: true });
  for (const f of fields) if (f.type === 'ref') cols.push({ label: idLabel(f), refId: f, hidden: true });
  for (const f of fields) if (f.hidden) cols.push({ label: f.label, field: f, hidden: true });
  cols.push({ label: 'Diubah', updatedAt: true, hidden: true });
  return { cols, visible };
}
const letter = (n) => (n > 26 ? String.fromCharCode(64 + Math.floor((n - 1) / 26)) : '') + String.fromCharCode(65 + ((n - 1) % 26));
const colRef = (table, label) => {
  const L = letter(columnsOf(table).cols.findIndex((c) => c.label === label) + 1);
  return `${TABLES[table].sheet}!$${L}:$${L}`;
};
const quote = (s) => (/\s/.test(s) ? `'${s}'` : s);

// ---------- Menulis ----------
export async function buildWorkbook(ExcelJS, data, templateBytes = null, now = today()) {
  const wb = new ExcelJS.Workbook();
  // Sheet tambahan buatan Anda dipertahankan dengan memulai dari file lama.
  if (templateBytes) await wb.xlsx.load(templateBytes);
  for (const ws of [...wb.worksheets]) if (APP_SHEETS.has(ws.name)) wb.removeWorksheet(ws.id);
  const extras = [...wb.worksheets];
  wb.creator = 'Catatan Keuangan';
  wb.calcProperties = { fullCalcOnLoad: true };

  const order = [writeSummary(wb, data, now), writeBalance(wb, data, now), ...TABLE_NAMES.map((t) => writeTable(wb, data, t, now)), ...extras];
  order.forEach((ws, i) => { ws.orderNo = i + 1; });
  wb.views = [{ x: 0, y: 0, width: 20000, height: 12000, firstSheet: 0, activeTab: 0, visibility: 'visible' }];
  return wb.xlsx.writeBuffer();
}

function styleHeader(row, count) {
  for (let i = 1; i <= count; i++) {
    const c = row.getCell(i);
    if (c.value === null || c.value === undefined) continue;
    c.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN } };
    c.alignment = { vertical: 'middle', horizontal: MONEY_LABELS.has(c.value) ? 'right' : 'left' };
    c.numFmt = 'General';
  }
  row.height = 22;
}

const sortKey = {
  transactions: (a, b) => cmp(a.date, b.date) || cmp(a.createdAt, b.createdAt) || cmp(a.id, b.id),
  valuations: (a, b) => cmp(a.date, b.date) || cmp(a.createdAt, b.createdAt) || cmp(a.id, b.id),
  // Setiap induk langsung diikuti sub-anggarannya.
  budgets: (a, b, data) => {
    const top = (x) => (data.budgets[x.parentId] || x), A = top(a), B = top(b);
    return cmp(A.name, B.name) || cmp(A.id, B.id) || cmp(a !== A, b !== B) || cmp(a.name, b.name) || cmp(a.id, b.id);
  },
};
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function writeTable(wb, data, table, now) {
  const { sheet, fields } = TABLES[table];
  const { cols, visible } = columnsOf(table);
  const ws = wb.addWorksheet(sheet, { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = cols.map((c) => ({ header: c.label, width: c.width || 14, hidden: !!c.hidden, style: { ...(c.numFmt && { numFmt: c.numFmt }), alignment: { horizontal: c.numFmt === MONEY ? 'right' : 'left', indent: c.numFmt === MONEY ? 1 : 0 } } }));

  const recs = Object.values(data[table]);
  if (sortKey[table]) recs.sort((a, b) => sortKey[table](a, b, data));
  const computed = computeColumns(data, table, now);
  recs.forEach((rec, i) => {
    ws.addRow(cols.map((c) => {
      if (c.id) return rec.id;
      if (c.updatedAt) return rec.updatedAt;
      if (c.refId) return rec[c.refId.key] || null;
      if (c.computed) return computed(rec, i + 2, c.label);
      if (table === 'budgets' && c.field.key === 'amount') return budgetLimit(data, rec, now);
      if (table === 'budgets' && rec.period !== 'interval' && ['every', 'unit'].includes(c.field.key)) return null;
      return toCell(data, c.field, rec[c.field.key]);
    }));
  });

  const last = recs.length + 500; // sisakan ruang untuk baris yang Anda tambahkan sendiri
  cols.slice(0, visible).forEach((c, i) => {
    const L = letter(i + 1);
    let list = null;
    if (c.field?.type === 'enum') list = `"${Object.values(c.field.options).join(',')}"`;
    else if (c.field?.type === 'bool') list = '"Ya,Tidak"';
    else if (c.field?.type === 'ref') list = `${quote(TABLES[c.field.table].sheet)}!$A$2:$A$500`;
    // 'warning': nilai di luar daftar tetap boleh, karena dompet/kategori baru akan dibuatkan otomatis.
    if (list) ws.dataValidations.add(`${L}2:${L}${last}`, { type: 'list', allowBlank: true, formulae: [list], showErrorMessage: true, errorStyle: 'warning', errorTitle: 'Tidak ada di daftar', error: 'Nilai ini belum ada di daftar. Tetap gunakan?' });
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: recs.length + 1, column: visible } };
  styleHeader(ws.getRow(1), cols.length);
  return ws;
}

const toDate = (s) => (s ? new Date(s + 'T00:00:00Z') : null);
function toCell(data, f, v) {
  if (f.type === 'date') return toDate(v);
  if (f.type === 'enum') return f.options[v];
  if (f.type === 'bool') return v ? 'Ya' : null;
  if (f.type === 'number') return v === 0 && !f.required && f.key !== 'initial' ? null : v;
  if (f.type === 'ref') return data[f.table][v]?.[TABLES[f.table].nameKey] || null;
  return v || null;
}

function computeColumns(data, table, now) {
  if (table === 'transactions') return (r) => data.categories[rootCategory(data, r.categoryId)]?.name || null;
  if (table === 'debts') return (r) => debtStatus(data, r).remaining;
  if (table === 'assets') return (r) => assetValue(data, r.id, now);
  if (table === 'budgets') {
    return (r, row, label) => {
      const s = budgetStatus(data, r, now);
      return { Terpakai: s.spent, Sisa: s.remaining, 'Periode Dari': toDate(s.from), 'Periode Sampai': toDate(s.to) }[label];
    };
  }
  if (table === 'wallets') {
    const saldo = balances(data, now); // transaksi bertanggal nanti belum dihitung, sama seperti di aplikasi
    const names = Object.values(data.wallets).map((w) => w.name.toLowerCase());
    const amount = colRef('transactions', 'Jumlah'), kind = colRef('transactions', 'Jenis');
    const date = colRef('transactions', 'Tanggal'), from = colRef('transactions', 'Dompet'), to = colRef('transactions', 'Ke Dompet');
    const sum = (col, row, type) => `SUMIFS(${amount},${col},$A${row},${kind},"${TX_TYPES[type]}",${date},"<="&TODAY())`;
    return (r, row) => {
      // Rumus memakai nama dompet; bila ada nama kembar, tulis angkanya langsung agar tidak salah hitung.
      if (names.filter((n) => n === r.name.toLowerCase()).length > 1) return saldo[r.id];
      return {
        formula: `$C${row}+${sum(to, row, 'transfer')}${Object.keys(TX_TYPES).map((t) => (INFLOW.has(t) ? '+' : '-') + sum(from, row, t)).join('')}`,
        result: saldo[r.id],
      };
    };
  }
  return () => null;
}

function writeSummary(wb, data, now) {
  const ws = wb.addWorksheet(SUMMARY, { views: [{ state: 'frozen', ySplit: 4 }] });
  ws.columns = [{ width: 20 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 4 }, { width: 24 }, { width: 18 }];
  ws.getCell('A1').value = 'Ringkasan Keuangan';
  ws.getCell('A1').font = { name: 'Calibri', bold: true, size: 16, color: { argb: GREEN } };
  ws.getCell('A2').value = 'Dihitung otomatis dari sheet Transaksi. Sheet ini ditulis ulang oleh aplikasi, jadi jangan menambah catatan di sini.';
  ws.getCell('A2').font = { name: 'Calibri', size: 11, italic: true, color: { argb: 'FF666666' } };
  ws.getRow(4).values = ['Bulan', 'Pemasukan', 'Pengeluaran', 'Selisih', null, 'Dompet', 'Saldo'];
  styleHeader(ws.getRow(4), 7);

  const months = Object.values(data.transactions).map((t) => monthOf(t.date));
  const first = months.reduce((a, b) => (b < a ? b : a), monthOf(now));
  const last = months.reduce((a, b) => (b > a ? b : a), monthOf(now));
  const [y1, m1] = first.split('-').map(Number), [y2, m2] = last.split('-').map(Number);
  const count = Math.min(120, (y2 - y1) * 12 + m2 - m1 + 1);
  const amount = colRef('transactions', 'Jumlah'), date = colRef('transactions', 'Tanggal'), kind = colRef('transactions', 'Jenis');
  monthlySeries(data, last, count).reverse().forEach((m, i) => {
    const r = i + 5;
    const sum = (type) => `SUMIFS(${amount},${date},">="&$A${r},${date},"<"&EDATE($A${r},1),${kind},"${TX_TYPES[type]}")`;
    ws.getCell(`A${r}`).value = new Date(m.month + '-01T00:00:00Z');
    ws.getCell(`A${r}`).numFmt = 'mmmm yyyy';
    ws.getCell(`A${r}`).alignment = { horizontal: 'left' };
    ws.getCell(`B${r}`).value = { formula: sum('income'), result: m.income };
    ws.getCell(`C${r}`).value = { formula: sum('expense'), result: m.expense };
    ws.getCell(`D${r}`).value = { formula: `B${r}-C${r}`, result: m.income - m.expense };
    for (const c of 'BCD') ws.getCell(`${c}${r}`).numFmt = MONEY;
  });
  const saldo = balances(data, now);
  const saldoCol = letter(columnsOf('wallets').cols.findIndex((c) => c.label === 'Saldo Saat Ini') + 1);
  Object.values(data.wallets).forEach((w, i) => {
    ws.getCell(`F${i + 5}`).value = { formula: `${TABLES.wallets.sheet}!$A$${i + 2}`, result: w.name };
    ws.getCell(`G${i + 5}`).value = { formula: `${TABLES.wallets.sheet}!$${saldoCol}$${i + 2}`, result: saldo[w.id] };
    ws.getCell(`G${i + 5}`).numFmt = MONEY;
  });
  return ws;
}

function writeBalance(wb, data, now) {
  const ws = wb.addWorksheet(BALANCE, { views: [{ state: 'frozen', ySplit: 4 }] });
  ws.columns = [{ width: 32 }, { width: 19 }, { width: 3 }, { width: 32 }, { width: 19 }, { width: 3 }, { width: 18 }, { width: 19 }, { width: 19 }, { width: 19 }];
  ws.getCell('A1').value = 'Neraca Kekayaan';
  ws.getCell('A1').font = { name: 'Calibri', bold: true, size: 16, color: { argb: GREEN } };
  ws.getCell('A2').value = `Posisi per ${fmtDate(now)}. Sheet ini ditulis ulang oleh aplikasi dari sheet Dompet, Aset, dan Hutang Piutang.`;
  ws.getCell('A2').font = { name: 'Calibri', size: 11, italic: true, color: { argb: 'FF666666' } };
  ws.getRow(4).values = ['Aset', 'Nilai', null, 'Kewajiban', 'Nilai', null, 'Akhir Bulan', 'Aset Total', 'Kewajiban Total', 'Kekayaan Bersih'];
  styleHeader(ws.getRow(4), 10);

  const sheet = balanceSheet(data, now);
  const line = (L, V, r, label, value, bold, indent = 0) => {
    ws.getCell(`${L}${r}`).value = label;
    ws.getCell(`${L}${r}`).alignment = { indent };
    ws.getCell(`${V}${r}`).value = value;
    ws.getCell(`${V}${r}`).numFmt = MONEY;
    if (bold) for (const c of [L, V]) ws.getCell(`${c}${r}`).font = { name: 'Calibri', size: 11, bold: true };
  };
  const side = (L, V, groups) => {
    let r = 5;
    const subtotals = [];
    for (const g of groups) {
      line(L, V, r, g.label, { formula: `SUM(${V}${r + 1}:${V}${r + g.items.length})`, result: g.total }, true);
      subtotals.push(`${V}${r}`);
      g.items.forEach((x, i) => line(L, V, r + 1 + i, x.name, x.value, false, 1));
      r += g.items.length + 2;
    }
    return { next: r, sum: subtotals.join('+') || '0' };
  };
  const left = side('A', 'B', sheet.assets), right = side('D', 'E', sheet.liabilities);
  const end = Math.max(left.next, right.next);
  line('A', 'B', end, 'Total aset', { formula: left.sum, result: sheet.totalAssets }, true);
  line('D', 'E', end, 'Total kewajiban', { formula: right.sum, result: sheet.totalLiabilities }, true);
  line('D', 'E', end + 1, 'Kekayaan bersih', { formula: `B${end}-E${end}`, result: sheet.netWorth }, true);

  const first = [...Object.values(data.transactions), ...Object.values(data.valuations)].reduce((m, x) => (x.date < m ? x.date : m), now);
  for (let i = 0, ym = monthOf(now); i < 36 && ym >= monthOf(first); i++, ym = shiftMonth(ym, -1)) {
    const s = i ? balanceSheet(data, monthRange(ym).to) : sheet, r = i + 5;
    line('G', 'H', r, toDate(ym + '-01'), s.totalAssets);
    ws.getCell(`G${r}`).numFmt = 'mmmm yyyy';
    ws.getCell(`G${r}`).alignment = { horizontal: 'left' };
    ws.getCell(`I${r}`).value = s.totalLiabilities;
    ws.getCell(`J${r}`).value = { formula: `H${r}-I${r}`, result: s.netWorth };
    for (const c of 'IJ') ws.getCell(`${c}${r}`).numFmt = MONEY;
  }
  return ws;
}

// ---------- Membaca ----------
function plainValue(v) {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'object' || v instanceof Date) return v;
  if (v.richText) return v.richText.map((p) => p.text).join('');
  if ('result' in v || 'formula' in v || 'sharedFormula' in v) return plainValue(v.result ?? null);
  if ('text' in v) return plainValue(v.text);
  return null; // sel berisi #N/A dan sejenisnya
}
const text = (v) => (v === null ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim());
const key = (s) => text(s).toLowerCase();

function readDate(v) {
  if (v === null || v === '') return '';
  if (v instanceof Date) return new Date(v.getTime() + 30000).toISOString().slice(0, 10);
  if (typeof v === 'number') return new Date(Math.round((v - 25569) * 86400) * 1000 + 30000).toISOString().slice(0, 10);
  const s = text(v);
  if (isDate(s.slice(0, 10))) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[/\-. ](\d{1,2})[/\-. ](\d{4})$/); // urutan Indonesia: hari/bulan/tahun
  const d = m && `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return d && isDate(d) ? d : null;
}
function readNumber(v) {
  if (v === null || v === '') return '';
  if (typeof v === 'number') return v;
  const s = text(v);
  if (/^-?\d+\.\d{1,2}$/.test(s)) return Number(s); // "1250.5" dari program berformat Inggris
  return parseAmount(s);
}
const readBool = (v) => v === true || ['ya', 'y', 'yes', 'true', '1', 'benar'].includes(key(v));

const equalText = (a, b) => key(a) === key(b);

export async function parseWorkbook(ExcelJS, bytes, base = null, now = today()) {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(bytes);
  } catch {
    throw new ExcelError('File tidak bisa dibuka sebagai Excel (.xlsx).');
  }
  const sheets = {};
  for (const t of TABLE_NAMES) {
    sheets[t] = wb.worksheets.find((ws) => equalText(ws.name, TABLES[t].sheet));
    // Sheet yang hilang tidak boleh dianggap "semua datanya dihapus".
    if (!sheets[t] && (t === 'transactions' || (base && Object.keys(base[t] || {}).length)))
      throw new ExcelError(`Sheet "${TABLES[t].sheet}" tidak ditemukan. Kembalikan nama sheet-nya, atau pulihkan lewat Riwayat Versi di Google Drive.`);
  }

  const problems = [];
  const data = emptyData();
  const rows = {};
  let dirty = false; // true bila hasil baca perlu ditulis balik (ada ID atau nama baru)

  for (const t of TABLE_NAMES) rows[t] = sheets[t] ? readRows(t, sheets[t], base) : [];

  // Tahap 1: semua kolom selain rujukan ke tabel lain.
  for (const t of TABLE_NAMES) {
    const { fields, sheet } = TABLES[t];
    const taken = new Set(rows[t].map((r) => r.id).filter(Boolean));
    const seen = new Set();
    for (const row of rows[t]) {
      const rec = {};
      for (const f of fields) {
        if (f.type === 'ref') continue;
        const cell = row.cells[f.key];
        if (cell === undefined) { rec[f.key] = base?.[t]?.[row.id]?.[f.key]; continue; } // kolomnya tidak ada di sheet
        let v;
        if (f.type === 'date') v = readDate(cell);
        else if (f.type === 'number') v = readNumber(cell);
        else if (f.type === 'bool') v = readBool(cell);
        else if (f.type === 'enum') v = readEnum(f, cell);
        else v = text(cell);
        const bad = v === null ? `isi "${text(cell)}" tidak dikenali` : f.required && v === '' ? 'masih kosong' : '';
        if (bad) problems.push(`${sheet} baris ${row.number}: kolom ${f.label} ${bad}`);
        rec[f.key] = v;
      }
      // Baris yang diketik langsung di Excel belum punya ID; baris yang disalin punya ID kembar.
      // ID baru dihitung dari isinya, supaya laptop dan HP menghasilkan ID yang sama.
      if (row.id && !seen.has(row.id)) rec.id = row.id;
      else {
        delete rec.splitId; // salinan bagian struk menjadi transaksi sendiri
        const content = t + JSON.stringify([rec, row.refs]);
        let n = 0;
        do rec.id = `x-${hash(content + n++)}`; while (taken.has(rec.id));
        taken.add(rec.id);
        dirty = true;
      }
      seen.add(rec.id);
      rec.updatedAt = rec.id === row.id ? row.updatedAt : '';
      row.rec = rec;
      data[t][rec.id] = rec;
    }
  }

  // Tahap 2: ubah nama kategori/dompet/dll. menjadi ID.
  const find = (table, name, kind) =>
    Object.values(data[table]).find((r) => equalText(r[TABLES[table].nameKey], name) && (!kind || r.kind === kind));
  const resolve = (table, { id, name }, kind) => {
    const { nameKey } = TABLES[table];
    const current = data[table][id];
    if (!text(name)) return id && !current ? id : '';
    if (current && equalText(current[nameKey], name)) return id;
    dirty = true;
    const old = base?.[table]?.[id]?.[nameKey];
    if (current && old && equalText(old, name)) return id; // namanya diganti di sheet induknya
    const match = find(table, name, kind);
    if (match) return match.id;
    if (current && !base) return id;
    // Nama yang belum dikenal: buatkan, jangan dibuang.
    const rec = { id: `x-${hash(table + (kind || '') + key(name))}`, [nameKey]: text(name), updatedAt: '' };
    if (kind) rec.kind = kind;
    if (table === 'budgets') Object.assign(rec, { scope: 'subs', auto: true });
    data[table][rec.id] = normalize(table, rec);
    return rec.id;
  };
  for (const t of TABLE_NAMES) {
    for (const row of rows[t]) {
      const { rec } = row;
      if ((t === 'transactions' || t === 'recurring') && !rec.type) rec.type = find('categories', row.refs.categoryId?.name)?.kind || 'expense';
      for (const f of TABLES[t].fields) {
        if (f.type !== 'ref') continue;
        const ref = row.refs[f.key];
        if (!ref) { rec[f.key] = base?.[t]?.[rec.id]?.[f.key]; continue; }
        let kind;
        if (f.table === 'categories') kind = t === 'categories' ? rec.kind || 'expense' : t === 'budgets' ? 'expense' : rec.type;
        if (f.table === 'categories' && kind !== 'expense' && kind !== 'income') { rec[f.key] = ''; continue; }
        rec[f.key] = resolve(f.table, ref, kind);
      }
      for (const f of TABLES[t].fields)
        if (f.type === 'ref' && f.required && !rec[f.key]) problems.push(`${TABLES[t].sheet} baris ${row.number}: kolom ${f.label} masih kosong`);
      if (t === 'budgets') {
        if (rec.amount === '' && !rec.auto) problems.push(`${TABLES[t].sheet} baris ${row.number}: kolom Batas masih kosong`);
        if (!rec.name) { rec.name = budgetTitle(data, { ...rec, scope: rec.scope || 'category' }); dirty = true; }
      }
      if (t === 'transactions' || t === 'recurring') checkWallet(t, row, rec);
      if (t === 'recurring' && rec.start && !rec.next) { rec.next = nextAfter({ freq: 'monthly', ...rec }, addDays(now, -1)); dirty = true; }
    }
  }
  function checkWallet(t, row, rec) {
    if (rec.walletId || rec.type === 'debtIn' || rec.type === 'debtOut') return;
    const all = Object.keys(data.wallets);
    if (all.length === 1) { rec.walletId = all[0]; dirty = true; } else problems.push(`${TABLES[t].sheet} baris ${row.number}: kolom Dompet masih kosong`);
  }

  if (problems.length) {
    const more = problems.length > 3 ? ` (dan ${problems.length - 3} lainnya)` : '';
    throw new ExcelError(`${problems.slice(0, 3).join('. ')}${more}. Lengkapi di Excel, lalu sinkronkan lagi.`);
  }
  for (const t of TABLE_NAMES) for (const id in data[t]) data[t][id] = normalize(t, data[t][id]);
  return { data, dirty, extras: wb.worksheets.some((ws) => !APP_SHEETS.has(ws.name)) };
}

function readEnum(f, cell) {
  if (cell === null || text(cell) === '') return '';
  const hit = Object.entries(f.options).find(([k, label]) => equalText(label, cell) || equalText(k, cell));
  return hit ? hit[0] : null;
}

function readRows(table, ws, base) {
  const { fields, sheet } = TABLES[table];
  const at = new Map();
  ws.getRow(1).eachCell((c, i) => { const k = key(plainValue(c.value)); if (k && !at.has(k)) at.set(k, i); });
  const col = (label) => at.get(label.toLowerCase());
  for (const f of fields) if (f.required && !col(f.label)) throw new ExcelError(`Kolom "${f.label}" di sheet "${sheet}" tidak ditemukan. Judul kolom di baris pertama jangan diubah.`);
  if (base && !col('ID') && Object.keys(base[table]).length) throw new ExcelError(`Kolom tersembunyi "ID" di sheet "${sheet}" hilang. Pulihkan lewat Riwayat Versi di Google Drive.`);

  const out = [];
  ws.eachRow((r, number) => {
    if (number === 1) return;
    const get = (label) => (col(label) ? plainValue(r.getCell(col(label)).value) : undefined);
    // Baris yang isinya dikosongkan dianggap dihapus, walau ID tersembunyinya masih ada.
    if (fields.every((f) => f.hidden || text(get(f.label) ?? null) === '')) return;
    const cells = {}, refs = {};
    for (const f of fields) {
      if (f.type !== 'ref') cells[f.key] = get(f.label);
      else if (col(f.label)) refs[f.key] = { name: get(f.label), id: text(get(idLabel(f)) ?? null) };
    }
    out.push({ number, id: text(get('ID') ?? null), updatedAt: text(get('Diubah') ?? null), cells, refs });
  });
  return out;
}
