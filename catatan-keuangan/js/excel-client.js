// Pemanggil excel-worker.js. Worker baru dimuat saat pertama kali dibutuhkan.
import { ExcelError } from './excel.js';

let worker, seq = 0;
const waiting = new Map();

function start() {
  worker = new Worker(new URL('./excel-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data: { id, result, error } }) => {
    const job = waiting.get(id);
    waiting.delete(id);
    if (!error) job.resolve(result);
    else job.reject(error.name === 'ExcelError' ? new ExcelError(error.message) : new Error(error.message));
  };
  worker.onerror = () => {
    for (const job of waiting.values()) job.reject(new Error('Pembaca Excel gagal dimuat. Muat ulang aplikasi saat ada internet.'));
    waiting.clear();
    worker = null;
  };
}
const run = (job, args) => new Promise((resolve, reject) => {
  if (!worker) start();
  waiting.set(++seq, { resolve, reject });
  worker.postMessage({ id: seq, job, args });
});

export const excel = {
  build: (data, template = null) => run('build', { data, template }),
  parse: (bytes, base = null) => run('parse', { bytes, base }),
};
