import { icon } from '../icons.js';
import { auth } from '../drive.js';
import { status } from '../syncer.js';
import { html, raw } from '../util.js';
import { section } from './common.js';

const saved = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
export const lastSync = () => {
  const t = saved('sinkron-terakhir');
  return t ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(t) : '';
};

export function pengaturan() {
  const file = saved('file');
  const theme = localStorage.getItem('tema') || 'auto';
  const silent = localStorage.getItem('masuk-otomatis') !== 'mati';

  const setup = html`<p>Data akan disimpan sebagai file Excel di Google Drive Anda. Aplikasi hanya bisa membuka file yang dibuatnya sendiri, bukan isi Drive lainnya.</p>
    <label class="field"><span class="label">Google Client ID</span><input type="text" id="client-id" value="${auth.clientId}" placeholder="123456-abc.apps.googleusercontent.com" autocomplete="off" spellcheck="false">
      <span class="hint">Dibuat sekali di Google Cloud Console. Langkahnya ada di README, bagian "Menghubungkan Google Drive".</span></label>
    <div class="field"><span class="label">Alamat yang perlu didaftarkan sebagai "Authorized redirect URI"</span><div class="copy-row"><code>${auth.redirectUri}</code><button type="button" class="icon-btn" data-act="copy" data-text="${auth.redirectUri}" aria-label="Salin alamat">${icon('copy', 18)}</button></div>
      ${!auth.originAllowed && html`<span class="hint warn">Google hanya menerima alamat HTTPS atau localhost, jadi login tidak akan berhasil dari alamat ini.</span>`}</div>
    <button type="button" class="btn primary" data-act="connect">${icon('login', 18)}Hubungkan Google Drive</button>`;

  const connected = html`<dl class="info"><div><dt>Akun</dt><dd>${auth.account?.email || '…'}</dd></div><div><dt>File</dt><dd>${file ? html`<a href="${file.link}" target="_blank" rel="noopener">${file.name} ${icon('open', 15)}</a>` : 'Dibuat saat sinkronisasi pertama'}</dd></div>
      <div><dt>Terakhir sinkron</dt><dd>${lastSync() || 'Belum pernah'}</dd></div></dl>
    ${status.state === 'galat' && html`<p class="alert">${icon('alert', 18)}<span>${status.message}</span></p>`}
    <div class="actions">${status.state === 'masuk' ? html`<button type="button" class="btn primary" data-act="connect">${icon('login', 18)}Masuk lagi</button>` : html`<button type="button" class="btn primary" data-act="sync-now">${icon('sync', 18)}Sinkronkan</button>`}<button type="button" class="btn" data-act="disconnect">Putuskan</button></div>
    <label class="toggle"><span>Masuk ulang otomatis<small>Izin Google berlaku satu jam. Bila aktif, aplikasi berpindah sekejap ke halaman Google untuk memperpanjangnya saat dibuka.</small></span><input type="checkbox" role="switch" data-setting="masuk-otomatis" ${silent ? raw('checked') : ''}></label>`;

  return {
    title: 'Pengaturan',
    body: html`<div class="narrow">
      ${section('Google Drive', html`<div class="prose">${auth.connected ? connected : setup}</div>`)}
      ${section('File Excel', html`<div class="prose"><p>Simpan salinan ke perangkat ini, atau gabungkan isi file Excel yang pernah diunduh dari aplikasi. Tidak perlu internet.</p>
        <div class="actions"><button type="button" class="btn" data-act="export">${icon('download', 18)}Unduh Excel</button><label class="btn">${icon('upload', 18)}Impor Excel<input type="file" id="import-file" accept=".xlsx" class="visually-hidden"></label></div></div>`)}
      ${section('Tampilan', html`<div class="segmented" role="radiogroup" aria-label="Tema">${[['auto', 'Otomatis'], ['light', 'Terang'], ['dark', 'Gelap']].map(([v, l]) => html`<label><input type="radio" name="tema" value="${v}" ${v === theme ? raw('checked') : ''}><span>${l}</span></label>`)}</div>`)}
      ${section('Data di perangkat ini', html`<div class="prose"><p>Menghapus semua catatan dari browser ini saja. File Excel di Google Drive tidak ikut terhapus.</p><button type="button" class="btn danger-text" data-act="reset">${icon('trash', 18)}Kosongkan perangkat ini</button></div>`)}</div>`,
  };
}
