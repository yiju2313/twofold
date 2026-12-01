// Diary photos. Images are too big for localStorage, so they live in IndexedDB,
// shrunk to a JPEG (long side ≤ 1600px, under ~700KB) so each one also fits in a Firestore document.
// Record: { id, date, dataUrl, w, h, u, del? }
import { uid } from './util.js';

const DB = 'twofold-photos', STORE = 'photos';
let dbp = null;
const cache = new Map();          // id -> record (or null while loading)
const hooks = new Set();          // local change -> sync
const listeners = new Set();      // something loaded / changed -> re-render

function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
    t.onerror = () => rej(t.error);
  });
}

export function onLocalChange(fn) { hooks.add(fn); }
export function subscribe(fn) { listeners.add(fn); }
const emit = () => listeners.forEach((f) => f());

// Synchronous read for rendering; kicks off a load if needed.
// Returns the record, LOADING while it's being read, or null if it doesn't exist (yet) here.
export const LOADING = 'loading';
export function peek(id) {
  if (cache.has(id)) return cache.get(id);
  cache.set(id, LOADING);
  tx('readonly', (s) => s.get(id)).then((rec) => { cache.set(id, rec && !rec.del ? rec : null); emit(); }).catch(() => cache.set(id, null));
  return LOADING;
}

async function save(rec) {
  await tx('readwrite', (s) => s.put(rec));
  cache.set(rec.id, rec.del ? null : rec);
}

export async function get(id) { const r = await tx('readonly', (s) => s.get(id)); return r && !r.del ? r : null; }

export async function all() { return (await tx('readonly', (s) => s.getAll())) || []; }

export async function add(file, date) {
  const { dataUrl, w, h } = await shrink(file);
  const rec = { id: uid(), date, dataUrl, w, h, u: Date.now() };
  await save(rec);
  hooks.forEach((f) => f(rec));
  return rec;
}

export async function remove(id) {
  const rec = { id, del: true, u: Date.now() };
  await save(rec);
  hooks.forEach((f) => f(rec));
  emit();
}

export async function mergeRemote(rec) {
  if (!rec || !rec.id) return;
  const cur = await tx('readonly', (s) => s.get(rec.id));
  if (cur && (cur.u || 0) >= (rec.u || 0)) return;
  await save(rec);
  emit();
}

async function loadImage(file) {
  if (window.createImageBitmap) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch {}
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}

async function shrink(file) {
  const img = await loadImage(file);
  const W0 = img.width, H0 = img.height;
  let max = 1600, q = 0.82, dataUrl = '', w = W0, h = H0;
  for (let i = 0; i < 6; i++) {
    const k = Math.min(1, max / Math.max(W0, H0));
    w = Math.round(W0 * k); h = Math.round(H0 * k);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    dataUrl = c.toDataURL('image/jpeg', q);
    if (dataUrl.length < 700000) break;
    if (q > 0.6) q -= 0.1; else max = Math.round(max * 0.8);
  }
  if (img.close) img.close();
  return { dataUrl, w, h };
}
