// Queen Aurora — bahasa tampilan: Indonesia & Inggris.
// Teks ditulis dalam bahasa Indonesia di kode; t() mengembalikan terjemahan Inggris bila bahasa aktif Inggris.
// Bahasa otomatis mengikuti perangkat; bahasa lain yang belum didukung memakai bahasa Inggris.
import { EN } from './lang-en.js';

const KEY = 'qa-lang';
export const LANGS = [['auto', null], ['id', 'Bahasa Indonesia'], ['en', 'English']];

export function langPref() { try { return localStorage.getItem(KEY) || 'auto'; } catch (e) { return 'auto'; } }

export function detectLang(list = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en']) {
  for (const raw of list) {
    const c = String(raw || '').toLowerCase();
    if (c.startsWith('id') || c.startsWith('in-') || c === 'in') return 'id';
    if (c.startsWith('en')) return 'en';
  }
  return 'en';
}

const pref = langPref();
export const LANG = pref === 'id' || pref === 'en' ? pref : detectLang();
export const LOCALE = LANG === 'id' ? 'id-ID' : 'en-US';

/**
 * Terjemahkan teks. Variabel ditulis {nama}. Entri kamus berupa [tunggal, jamak] dipilih dari vars.n.
 * Awalan konteks 'nav|' membedakan arti yang sama dalam bahasa Indonesia (menu "Album" = Albums, label "Album" = Album).
 */
export function t(s, vars) {
  let r = LANG === 'en' ? (EN[s] ?? s) : s;
  if (r === s && /^[a-z]+\|/.test(s)) r = s.slice(s.indexOf('|') + 1); // konteks, mis. 'nav|Album'
  if (Array.isArray(r)) r = vars && Number(vars.n) === 1 ? r[0] : r[1];
  if (vars) r = r.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  return r;
}

export function setLang(p) {
  try { localStorage.setItem(KEY, p); } catch (e) {}
  location.reload();
}

/** Nama bahasa untuk pilihan "Otomatis", dalam bahasa aktif. */
export const langLabel = (code) => code === 'auto' ? t('Otomatis (ikuti perangkat)') : LANGS.find(x => x[0] === code)?.[1] || code;

/** Terjemahkan kerangka HTML statis: teks dan atribut yang cocok persis dengan kamus. */
export function translateStatic(root = document.body) {
  document.documentElement.lang = LANG;
  if (LANG === 'id') return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const s = n.nodeValue.trim();
    if (s && typeof EN[s] === 'string') n.nodeValue = n.nodeValue.replace(s, EN[s]);
  }
  for (const el of root.querySelectorAll('[placeholder],[aria-label],[title]')) {
    for (const a of ['placeholder', 'aria-label', 'title']) {
      const v = el.getAttribute(a);
      if (v && typeof EN[v] === 'string') el.setAttribute(a, EN[v]);
    }
  }
  const tt = document.title; if (typeof EN[tt] === 'string') document.title = EN[tt];
}
