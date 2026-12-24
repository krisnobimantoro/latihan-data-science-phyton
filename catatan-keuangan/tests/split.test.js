import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import { merge3, sameData } from '../js/merge.js';
import { normalize, upgrade } from '../js/schema.js';
import { ExcelJS, clone, excel, sample } from './helpers.js';

const part = (categoryId, text = '', amount = text ? Number(text) : null) => ({ categoryId, text, amount });
const put = (d, r, at = '2026-03-20T08:00:00.000Z') => { d.transactions[r.id] = normalize('transactions', { ...r, updatedAt: at }); };
const base = { date: '2026-03-20', type: 'expense', walletId: 'w-bca', note: 'Belanja bulanan', splitId: 's-1' };
function withSplit() {
  const d = sample();
  put(d, { ...base, id: 'p-1', categoryId: 'cat-dapur', amount: 600000, createdAt: '2026-03-20T08:00:00.000Z' });
  put(d, { ...base, id: 'p-2', categoryId: 'cat-belanja', amount: 300000, createdAt: '2026-03-20T08:00:00.001Z' });
  put(d, { ...base, id: 'p-3', categoryId: 'cat-kesehatan', amount: 100000, createdAt: '2026-03-20T08:00:00.002Z' });
  return d;
}
const total = (d) => L.splitTotal(Object.values(d.transactions).filter((t) => t.splitId === 's-1'));

test('jumlah yang dikosongkan terisi sisa total', () => {
  const p = L.splitPlan(1000000, [part('a', '600000'), part('b', '300000'), part('c')]);
  assert.deepEqual([p.error, p.left, p.rows.map((r) => r.amount)], ['', 100000, [600000, 300000, 100000]]);
  assert.equal(L.splitPlan(0.3, [part('a', '0.1'), part('b', '0.2')]).error, '');
  assert.equal(L.splitPlan(100, [part('a', '60'), part('b', '40'), part('')]).rows.length, 2); // baris kosong diabaikan
});

test('pembagian yang tidak pas ditolak', () => {
  const error = (t, ...parts) => L.splitPlan(t, parts).error;
  assert.match(error(100, part('a', '60'), part('b', '30')), /10 yang belum dibagi/);
  assert.match(error(100, part('a', '60'), part('b', '50')), /kelebihan/);
  assert.match(error(100, part('a', '60'), part('b'), part('c')), /Hanya satu/);
  assert.match(error(100, part('a', '100'), part('b')), /sudah habis/);
  assert.match(error(100, part('a', '60'), part('', '40')), /Pilih kategori/);
  assert.match(error(100, part('a')), /dua kategori/);
  assert.match(error(100, part('a', '60'), part('b', '5+', null)), /belum lengkap/);
  assert.match(error(100, part('a', '110'), part('b', '0', 0)), /lebih dari 0/);
});

test('struk yang dipecah dihitung ke saldo dan anggaran masing-masing kategori', () => {
  const d = withSplit();
  assert.equal(L.balances(d)['w-bca'], 8500000 - 1000000);
  assert.equal(L.budgetStatus(d, d.budgets['b-1'], '2026-03-25').spent, 45500.5 + 600000);
  assert.deepEqual([...L.splitIndex(d).values()].map((x) => x.map((t) => t.id)), [['p-1', 'p-2', 'p-3']]);
  d.transactions['p-3'].date = '2026-03-21'; // diubah lewat Excel: menjadi transaksi sendiri
  assert.deepEqual([...L.splitIndex(d).values()].map((x) => x.length), [2]);
});

test('pecahan kembali utuh dari Excel, dan baris salinan tidak ikut struknya', async () => {
  const d = withSplit(), bytes = await excel.build(d);
  const back = await excel.parse(bytes, null);
  assert.ok(sameData(d, back.data) && !back.dirty);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes);
  const ws = wb.getWorksheet('Transaksi');
  ws.getRow(ws.actualRowCount + 1).values = ws.getRow(ws.actualRowCount).values;
  const { data } = await excel.parse(await wb.xlsx.writeBuffer(), d);
  assert.equal(Object.keys(data.transactions).length, 8);
  assert.equal(total(data), 1000000);
});

test('file dari versi lama tanpa kolom struk tidak memutus pecahan yang sudah dikenal', async () => {
  const d = withSplit(), wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await excel.build(d));
  const ws = wb.getWorksheet('Transaksi');
  ws.getRow(1).eachCell((c, i) => { if (c.value === 'Struk (ID)') ws.getColumn(i).eachCell((x) => { x.value = null; }); });
  const bytes = await wb.xlsx.writeBuffer();
  assert.ok(sameData(d, (await excel.parse(bytes, d)).data));
  assert.equal(L.balances((await excel.parse(bytes, null)).data)['w-bca'], 7500000);
});

test('data versi lama tidak berubah saat aplikasi diperbarui', () => {
  const now = sample(), old = clone(now);
  for (const t of Object.values(old.transactions)) delete t.splitId;
  assert.deepEqual(upgrade(old).transactions, now.transactions);
});

test('struk yang diubah di dua perangkat diambil utuh dari yang terbaru', () => {
  const b = withSplit(), hp = clone(b), laptop = clone(b);
  put(hp, { ...hp.transactions['p-1'], amount: 500000 }, '2026-03-21T01:00:00.000Z');
  put(hp, { ...hp.transactions['p-2'], amount: 400000 }, '2026-03-21T01:00:00.000Z');
  put(laptop, { ...laptop.transactions['p-2'], amount: 200000 }, '2026-03-21T02:00:00.000Z');
  put(laptop, { ...laptop.transactions['p-3'], amount: 200000 }, '2026-03-21T02:00:00.000Z');
  for (const out of [merge3(b, hp, laptop), merge3(b, laptop, hp)]) {
    assert.equal(total(out), 1000000);
    assert.equal(out.transactions['p-1'].amount, 600000);
  }
});

test('struk yang dihapus di satu perangkat dan diubah di perangkat lain tetap utuh', () => {
  const b = withSplit(), hp = clone(b), laptop = clone(b);
  for (const id of ['p-1', 'p-2', 'p-3']) delete hp.transactions[id];
  assert.equal(total(merge3(b, hp, b)), 0);
  put(laptop, { ...laptop.transactions['p-1'], note: 'Belanja Desember' }, '2026-03-21T02:00:00.000Z');
  for (const out of [merge3(b, hp, laptop), merge3(b, laptop, hp)]) assert.equal(total(out), 1000000);
});
