// Queen Aurora — pemberitahuan pembaruan: versi baru + daftar perubahan, "Apa yang baru", riwayat, notifikasi
import { A, $, esc, icon, sheet, toast } from './ui.js';
import { kv } from './db.js';
import { library } from './library.js';
import { t, LANG, LOCALE } from './i18n.js';

let reg = null, waiting = null, sheetShownFor = null, lastLatest = '';
const PERIODIC_TAG = 'qa-update-check';

export const cmpVer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
const fmtDate = (d) => { try { return new Date(d + 'T00:00:00').toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return d; } };

export async function fetchChangelog() {
  const r = await fetch('changelog.json?t=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return (await r.json()).releases || [];
}
/** Judul & daftar perubahan sesuai bahasa aktif (cadangan: bahasa Indonesia). */
export const relText = (r) => (LANG === 'en' && r.en) ? { title: r.en.title || r.title, items: r.en.items || r.items } : { title: r.title, items: r.items };
const releasesHTML = (list) => list.map(r => { const x = relText(r); return `<div class="rel"><div class="rel-head"><b>${esc(t('Versi {v}', { v: r.version }))}</b><span>${esc(x.title || '')}</span><small>${esc(fmtDate(r.date))}</small></div><ul>${(x.items || []).map(i => `<li>${esc(i)}</li>`).join('')}</ul></div>`; }).join('');

export function setRegistration(r) { reg = r; }

/** Dipanggil saat versi baru sudah terunduh dan siap dipasang. */
export async function onUpdateReady(worker) {
  waiting = worker;
  let rel = []; try { rel = await fetchChangelog(); } catch (e) {}
  const newer = rel.filter(x => cmpVer(x.version, A.version) > 0);
  const latest = newer[0]?.version || '';
  lastLatest = latest;
  document.getElementById('toast')?.classList.remove('show');
  showBanner(latest);
  if (document.hidden) systemNotify(latest, newer);
  if (sheetShownFor !== (latest || 'x') && !document.hidden) { sheetShownFor = latest || 'x'; updateSheet(latest, newer); }
}
export const updateWaiting = () => !!waiting;
/** Tampilkan lagi pita pembaruan bila sempat tertimpa pita lain (mis. pemindaian). */
export function reshowBanner() { if (waiting) showBanner(lastLatest); }

function showBanner(latest) {
  const b = $('#banner'); b.hidden = false; b.dataset.kind = 'update'; b.style.position = '';
  b.innerHTML = `${icon('refresh')}<span>${latest ? t('Versi baru <b>{v}</b> Queen Aurora tersedia.', { v: esc(latest) }) : t('Versi baru Queen Aurora tersedia.')}</span><button class="btn sm ghost" id="updInfo">${t('Lihat perubahan')}</button><button class="btn sm primary" id="upd">${t('Perbarui')}</button>`;
  $('#upd').onclick = applyUpdate;
  $('#updInfo').onclick = async () => { let rel = []; try { rel = await fetchChangelog(); } catch (e) {} const newer = rel.filter(x => cmpVer(x.version, A.version) > 0); updateSheet(newer[0]?.version || latest, newer); };
}

export function updateSheet(latest, newer) {
  const playing = A.player && A.player.playing;
  const s = sheet(`<p class="muted" style="margin-top:0">${t('Anda memakai versi {v}. Berikut yang baru:', { v: esc(A.version) })}</p>
    ${newer.length ? releasesHTML(newer) : `<p>${t('Perbaikan dan penyempurnaan.')}</p>`}
    ${playing ? `<p class="faint" style="font-size:12.5px">${t('Musik akan berhenti sebentar saat aplikasi dimuat ulang, lalu bisa dilanjutkan dari posisi terakhir.')}</p>` : ''}
    <div class="row-end"><button class="btn" data-later>${t('Nanti saja')}</button><button class="btn primary" data-now>${icon('refresh')}${t('Perbarui sekarang')}</button></div>`,
    { title: latest ? t('Queen Aurora {v} tersedia', { v: latest }) : t('Versi baru tersedia') });
  s.body.querySelector('[data-later]').onclick = () => { s.close(); toast(t('Anda bisa memperbarui kapan saja lewat pita di atas.')); };
  s.body.querySelector('[data-now]').onclick = () => { s.close(); applyUpdate(); };
}

export function applyUpdate() {
  try { A.player && A.player.saveState(); } catch (e) {}
  if (waiting) waiting.postMessage('skip-waiting'); else location.reload();
}

/** Setelah pembaruan: tampilkan "Apa yang baru" sekali. */
export async function whatsNew(newUser = false) {
  const last = await kv.get('lastSeenVersion', null);
  if (last === A.version) return;
  await kv.set('lastSeenVersion', A.version);
  if (!last && (newUser || !library.list().length)) return; // pengguna baru: tidak perlu catatan perubahan
  let rel; try { rel = await fetchChangelog(); } catch (e) { return; }
  const items = rel.filter(x => cmpVer(x.version, A.version) <= 0 && (!last || cmpVer(x.version, last) > 0)).slice(0, last ? 10 : 1);
  if (!items.length) return;
  const canAsk = notifSupported() && Notification.permission === 'default';
  const s = sheet(`${releasesHTML(items)}
    ${canAsk ? `<div class="note">${icon('info')}<span>${t('Ingin diberi tahu setiap ada pembaruan? Aktifkan notifikasi pembaruan.')}</span></div>` : ''}
    <div class="row-end">${canAsk ? `<button class="btn" data-notif>${t('Aktifkan notifikasi')}</button>` : ''}<button class="btn primary" data-ok>${t('Mengerti')}</button></div>`,
    { title: t('Apa yang baru di Queen Aurora {v}', { v: A.version }) });
  s.body.querySelector('[data-ok]').onclick = () => s.close();
  const n = s.body.querySelector('[data-notif]'); if (n) n.onclick = async () => { s.close(); const r = await enableNotifications(); toast(r.message, 5000); };
}

export async function historySheet() {
  let rel; try { rel = await fetchChangelog(); } catch (e) { toast(t('Riwayat pembaruan butuh koneksi internet.')); return; }
  sheet(`<p class="muted" style="margin-top:0">${t('Versi terpasang: <b>{v}</b>', { v: esc(A.version) })}</p>${releasesHTML(rel)}`, { title: t('Riwayat pembaruan') });
}

export async function checkNow() {
  if (!reg) { toast(t('Pemeriksaan pembaruan hanya tersedia di aplikasi yang dibuka dari alamat https.')); return; }
  toast(t('Memeriksa pembaruan…'));
  try { await reg.update(); } catch (e) { toast(t('Tidak dapat memeriksa pembaruan. Periksa koneksi internet.')); return; }
  if (reg.waiting) return onUpdateReady(reg.waiting);
  if (reg.installing) { toast(t('Versi baru sedang diunduh…')); return; }
  let rel = []; try { rel = await fetchChangelog(); } catch (e) {}
  if (rel[0] && cmpVer(rel[0].version, A.version) > 0) toast(t('Versi {v} sedang disiapkan. Coba lagi sebentar.', { v: rel[0].version }));
  else toast(t('Queen Aurora sudah versi terbaru ({v}).', { v: A.version }));
}

// ---------------------------------------------------------------- notifikasi pembaruan
export const notifSupported = () => 'Notification' in window && 'serviceWorker' in navigator;
const periodicSupported = () => !!(reg && 'periodicSync' in reg);

export async function notifStatus() {
  if (!notifSupported()) return { on: false, text: t('Perangkat atau browser ini tidak mendukung notifikasi. Pemberitahuan tetap muncul di dalam aplikasi.') };
  const want = await kv.get('updateNotify', false);
  if (Notification.permission === 'denied') return { on: false, text: t('Notifikasi diblokir di pengaturan browser/HP. Izinkan notifikasi untuk Queen Aurora di pengaturan situs, lalu aktifkan lagi di sini.') };
  if (!want || Notification.permission !== 'granted') return { on: false, text: t('Mati — pemberitahuan hanya muncul saat aplikasi dibuka.') };
  let periodic = false;
  try { periodic = periodicSupported() && (await reg.periodicSync.getTags()).includes(PERIODIC_TAG); } catch (e) {}
  return { on: true, text: periodic ? t('Aktif — aplikasi memeriksa pembaruan berkala di latar belakang (jadwal diatur browser, biasanya sekitar sekali sehari) dan saat dibuka.') : t('Aktif saat aplikasi terbuka atau berjalan di latar belakang. Pemeriksaan otomatis saat aplikasi tertutup tidak didukung di perangkat ini.') };
}

export async function enableNotifications() {
  if (!notifSupported()) return { ok: false, message: t('Notifikasi tidak didukung di perangkat ini.') };
  const p = await Notification.requestPermission();
  if (p !== 'granted') return { ok: false, message: t('Izin notifikasi tidak diberikan. Pemberitahuan tetap muncul di dalam aplikasi.') };
  await kv.set('updateNotify', true);
  let periodic = false;
  try {
    if (periodicSupported()) {
      const st = await navigator.permissions.query({ name: 'periodic-background-sync' });
      if (st.state === 'granted') { await reg.periodicSync.register(PERIODIC_TAG, { minInterval: 12 * 60 * 60 * 1000 }); periodic = true; }
    }
  } catch (e) {}
  return { ok: true, message: periodic ? t('Notifikasi pembaruan aktif, termasuk pemeriksaan di latar belakang.') : t('Notifikasi pembaruan aktif saat aplikasi terbuka atau berjalan di latar belakang.') };
}
export async function disableNotifications() {
  await kv.set('updateNotify', false);
  try { if (periodicSupported()) await reg.periodicSync.unregister(PERIODIC_TAG); } catch (e) {}
}

async function systemNotify(latest, newer) {
  try {
    if (!reg || !latest || Notification.permission !== 'granted' || !(await kv.get('updateNotify', false))) return;
    const meta = await caches.open('qa-meta'); const seen = await meta.match('notified');
    if (seen && (await seen.text()) === latest) return;
    const x = newer[0] ? relText(newer[0]) : {};
    const body = (x.items || []).slice(0, 3).join(' · ') || t('Perbaikan dan penyempurnaan.');
    await reg.showNotification(t('Queen Aurora {v} tersedia', { v: latest }), { body: `${x.title ? x.title + ': ' : ''}${body}`, icon: 'icons/icon-192.png', badge: 'icons/favicon-64.png', tag: 'qa-update', data: { url: './?update=1' } });
    await meta.put('notified', new Response(latest));
  } catch (e) {}
}
