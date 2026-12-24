import test from 'node:test';
import assert from 'node:assert/strict';
import { sameData } from '../js/merge.js';
import { ExcelJS, clone, excel, richSample, sample } from './helpers.js';

async function edit(bytes, fn) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes);
  await fn(wb);
  return wb.xlsx.writeBuffer();
}
const tx = (wb) => wb.getWorksheet('Transaksi');
const col = (ws, label) => { let n; ws.getRow(1).eachCell((c, i) => { if (c.value === label) n = i; }); return n; };
const newRow = (ws, obj) => { const r = ws.getRow(ws.actualRowCount + 1); for (const k in obj) r.getCell(col(ws, k)).value = obj[k]; r.commit(); };

test('data kembali utuh setelah ditulis dan dibaca', async () => {
  const d = sample();
  const { data, dirty, extras } = await excel.parse(await excel.build(d), d);
  assert.deepEqual(data.transactions['t-2'], d.transactions['t-2']);
  assert.ok(sameData(d, data));
  assert.deepEqual([dirty, extras], [false, false]);
});

test('sub-anggaran, aset, dan riwayat nilainya kembali utuh', async () => {
  const d = richSample();
  const bytes = await excel.build(d);
  const { data, dirty } = await excel.parse(bytes, d);
  assert.ok(sameData(d, data) && !dirty);
  assert.ok(sameData(d, (await excel.parse(bytes, null)).data));
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes);
  const neraca = {};
  wb.getWorksheet('Neraca').eachRow((r) => { for (const [a, b] of [[1, 2], [4, 5]]) { const v = r.getCell(b).value; if (r.getCell(a).value) neraca[r.getCell(a).value] = v?.result ?? v; } });
  assert.equal(neraca['Emas Antam'], 11200000);
  assert.equal(neraca['Total aset'], neraca['Kekayaan bersih']);
});

test('anggaran induk dan aset yang hanya ditulis namanya di Excel dibuatkan', async () => {
  const d = sample();
  const bytes = await edit(await excel.build(d), (wb) => {
    newRow(wb.getWorksheet('Anggaran'), { Kategori: 'Listrik', Batas: 500000, 'Bagian Dari': 'Rumah', Periode: '3 Bulanan' });
    newRow(wb.getWorksheet('Nilai Aset'), { Tanggal: '1/3/2026', Aset: 'Motor', Nilai: 12000000 });
  });
  const { data } = await excel.parse(bytes, d);
  const listrik = Object.values(data.budgets).find((b) => b.name === 'Listrik');
  assert.deepEqual([listrik.period, listrik.scope, data.budgets[listrik.parentId].name, data.budgets[listrik.parentId].auto], ['quarterly', 'category', 'Rumah', true]);
  assert.equal(Object.values(data.assets)[0].name, 'Motor');
  await assert.rejects(excel.parse(await edit(bytes, (wb) => newRow(wb.getWorksheet('Nilai Aset'), { Tanggal: '1/3/2026', Nilai: 1 })), d), /kolom Aset masih kosong/);
  await assert.rejects(excel.parse(await edit(bytes, (wb) => newRow(wb.getWorksheet('Anggaran'), { Kategori: 'Air' })), d), /kolom Batas masih kosong/);
});

test('baris yang diketik manual di Excel terbaca, dengan ID yang sama di semua perangkat', async () => {
  const d = sample();
  const bytes = await edit(await excel.build(d), (wb) => {
    newRow(tx(wb), { Tanggal: '7/3/2026', Kategori: 'bensin', Jumlah: '50.000', Dompet: 'bca' });
    newRow(tx(wb), { Tanggal: new Date('2026-03-08T00:00:00Z'), Jenis: 'Pengeluaran', Kategori: 'Hewan Peliharaan', Jumlah: 75000, Dompet: 'GoPay' });
  });
  const a = await excel.parse(bytes, d), b = await excel.parse(bytes, null);
  const fresh = Object.values(a.data.transactions).filter((t) => t.id.startsWith('x-'));
  assert.equal(fresh.length, 2);
  assert.ok(a.dirty);
  assert.deepEqual(Object.keys(a.data.transactions).sort(), Object.keys(b.data.transactions).sort());
  const bensin = fresh.find((t) => t.amount === 50000);
  assert.deepEqual([bensin.date, bensin.type, bensin.categoryId, bensin.walletId], ['2026-03-07', 'expense', 'cat-bensin', 'w-bca']);
  const pet = fresh.find((t) => t.amount === 75000);
  assert.equal(a.data.categories[pet.categoryId].name, 'Hewan Peliharaan');
  assert.equal(a.data.wallets[pet.walletId].name, 'GoPay');
  // Setelah ditulis balik, ID menetap.
  const again = await excel.parse(await excel.build(a.data), a.data);
  assert.ok(sameData(a.data, again.data) && !again.dirty);
});

test('baris yang disalin mendapat ID sendiri', async () => {
  const d = sample();
  const bytes = await edit(await excel.build(d), (wb) => { const ws = tx(wb); ws.getRow(6).values = ws.getRow(2).values; ws.getRow(7).values = ws.getRow(2).values; });
  const { data } = await excel.parse(bytes, d);
  assert.equal(Object.values(data.transactions).filter((t) => t.note === 'Gaji Maret').length, 3);
});

test('baris yang dikosongkan dianggap dihapus', async () => {
  const d = sample();
  const bytes = await edit(await excel.build(d), (wb) => { const ws = tx(wb); for (let i = 1; i <= 10; i++) ws.getRow(2).getCell(i).value = null; });
  const { data } = await excel.parse(bytes, d);
  assert.equal(Object.keys(data.transactions).length, 3);
});

test('mengganti nama kategori di sheet Kategori tidak membuat kategori ganda', async () => {
  const d = sample();
  const bytes = await edit(await excel.build(d), (wb) => { wb.getWorksheet('Kategori').eachRow((r) => { if (r.getCell(1).value === 'Kafe & Restoran') r.getCell(1).value = 'Jajan'; }); });
  const { data } = await excel.parse(bytes, d);
  assert.equal(data.transactions['t-2'].categoryId, 'cat-kafe');
  assert.equal(data.categories['cat-kafe'].name, 'Jajan');
  assert.equal(Object.keys(data.categories).length, Object.keys(d.categories).length);
});

test('mengganti kategori pada satu baris terbaca lewat namanya', async () => {
  const d = sample();
  const bytes = await edit(await excel.build(d), (wb) => { const ws = tx(wb); ws.eachRow((r) => { if (r.getCell(col(ws, 'Kategori')).value === 'Kafe & Restoran') r.getCell(col(ws, 'Kategori')).value = 'Hiburan'; }); });
  assert.equal((await excel.parse(bytes, d)).data.transactions['t-2'].categoryId, 'cat-hiburan');
});

test('kerusakan pada file ditolak, bukan dianggap penghapusan', async () => {
  const d = sample();
  const good = await excel.build(d);
  const cases = [
    [(wb) => wb.removeWorksheet(tx(wb).id), /Sheet "Transaksi" tidak ditemukan/],
    [(wb) => wb.removeWorksheet(wb.getWorksheet('Dompet').id), /Sheet "Dompet" tidak ditemukan/],
    [(wb) => { tx(wb).getCell(1, col(tx(wb), 'Jumlah')).value = 'Total'; }, /Kolom "Jumlah"/],
    [(wb) => { tx(wb).getCell(1, col(tx(wb), 'ID')).value = null; }, /"ID"/],
    [(wb) => newRow(tx(wb), { Tanggal: '1/1/2026', Dompet: 'BCA' }), /baris 6: kolom Jumlah masih kosong/],
    [(wb) => newRow(tx(wb), { Tanggal: '31/2/2026', Jumlah: 1, Dompet: 'BCA' }), /"31\/2\/2026" tidak dikenali/],
  ];
  for (const [fn, message] of cases) await assert.rejects(excel.parse(await edit(good, fn), d), message);
  await assert.rejects(excel.parse(new Uint8Array([1, 2, 3]).buffer, d), /tidak bisa dibuka/);
});

test('sheet tambahan buatan pengguna dipertahankan', async () => {
  const d = sample();
  const bytes = await edit(await excel.build(d), (wb) => { const ws = wb.addWorksheet('Analisis Saya'); ws.getCell('A1').value = 'catatan'; ws.getCell('A2').value = { formula: 'SUM(Transaksi!E:E)', result: 1 }; });
  const parsed = await excel.parse(bytes, d);
  assert.ok(parsed.extras);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await excel.build(parsed.data, bytes));
  assert.deepEqual(wb.worksheets.map((w) => w.name), ['Ringkasan', 'Neraca', 'Transaksi', 'Dompet', 'Kategori', 'Anggaran', 'Hutang Piutang', 'Berulang', 'Acara', 'Aset', 'Nilai Aset', 'Analisis Saya']);
  assert.equal(wb.getWorksheet('Analisis Saya').getCell('A2').value.formula, 'SUM(Transaksi!E:E)');
  assert.ok(sameData(d, (await excel.parse(await excel.build(clone(d), bytes), d)).data));
});
