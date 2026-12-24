// Membaca dan menulis Excel di latar belakang supaya layar tidak tersendat.
import '../vendor/exceljs.min.js';
import { buildWorkbook, parseWorkbook } from './excel.js';

const jobs = {
  build: ({ data, template }) => buildWorkbook(self.ExcelJS, data, template),
  parse: ({ bytes, base }) => parseWorkbook(self.ExcelJS, bytes, base),
};
self.onmessage = async ({ data: { id, job, args } }) => {
  try {
    self.postMessage({ id, result: await jobs[job](args) });
  } catch (e) {
    self.postMessage({ id, error: { name: e.name, message: e.message } });
  }
};
