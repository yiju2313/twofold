// Local-first store. Every collection is a map id -> item; every item carries `u` (last update, ms).
// Deletions are tombstones ({del:true}) so they survive syncing between devices.
import { uid } from './util.js';

const KEY = 'twofold:v1';
export const COLLECTIONS = ['cats', 'plans', 'entries', 'todos', 'habits', 'checks', 'goals', 'diary', 'reviews', 'meta'];

export const PALETTE = ['#8C918E', '#B4669E', '#3F6FD8', '#2E9E5B', '#2F7D7A', '#6D5BB8', '#A0662A', '#C2410C', '#B8941F', '#1B2420'];

// Soft background + readable text for each palette color.
const TONES = {
  '#8C918E': ['#ECEBE6', '#3C413E'], '#B4669E': ['#F4E4EF', '#6B2C59'], '#3F6FD8': ['#E3EAFA', '#1E3C86'],
  '#2E9E5B': ['#DCF0E3', '#1A5A35'], '#2F7D7A': ['#DDEFEE', '#1C4F4D'], '#6D5BB8': ['#ECE8F7', '#3E2F80'],
  '#A0662A': ['#F3E6D6', '#6A3F12'], '#C2410C': ['#FCE6D8', '#8A2E06'], '#B8941F': ['#F6EED2', '#6B5410'],
  '#1B2420': ['#E2E4E3', '#1B2420']
};
// Any #RRGGBB works: known palette colours use hand-tuned tints, others get a computed pale
// background and a dark enough text colour (≥ 4.5:1 on that background).
const hexRe = /^#?([0-9a-f]{6})$/i;
function rgb(h) { const n = parseInt(h.replace('#', ''), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function hex(c) { return '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase(); }
export function mix(a, b, t) { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); }
function lum(h) { return rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0); }
export function contrast(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
export function normColor(c) { const m = hexRe.exec((c || '').trim()); return m ? '#' + m[1].toUpperCase() : null; }
const toneCache = {};
export function tone(color) {
  const c = normColor(color) || '#8C918E';
  if (TONES[c]) return { bd: c, bg: TONES[c][0], fg: TONES[c][1] };
  if (!toneCache[c]) {
    const bg = mix(c, '#FFFFFF', 0.84);
    let fg = c, t = 0;
    while (contrast(fg, bg) < 4.8 && t < 1) { t += 0.08; fg = mix(c, '#000000', t); }
    toneCache[c] = { bd: c, bg, fg };
  }
  return toneCache[c];
}

let state = load();
const listeners = new Set();
const changeHooks = new Set(); // (col, item) for local edits -> sync

function empty() {
  const s = {};
  COLLECTIONS.forEach((c) => (s[c] = {}));
  return s;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      COLLECTIONS.forEach((c) => (s[c] = s[c] || {}));
      return s;
    }
  } catch (e) { console.warn('load failed', e); }
  return seedDefaults(empty());
}

function seedDefaults(s) {
  const now = Date.now();
  [['life', 'Life', '#8C918E'], ['play', 'Play', '#B4669E'], ['assign', 'Assignments', '#3F6FD8'], ['school', 'School', '#2E9E5B']]
    .forEach(([id, name, color], i) => (s.cats[id] = { id, name, color, order: i, u: now }));
  s.meta.main = { id: 'main', diaryStartYear: new Date().getFullYear(), u: now };
  return s;
}

let saveTimer = null;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('save failed', e); }
  }, 120);
}

let emitQueued = false;
function emit() {
  if (emitQueued) return;
  emitQueued = true;
  queueMicrotask(() => { emitQueued = false; listeners.forEach((fn) => fn()); });
}

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function onLocalChange(fn) { changeHooks.add(fn); return () => changeHooks.delete(fn); }

export function all(col) {
  return Object.values(state[col]).filter((x) => !x.del);
}
export function get(col, id) {
  const x = state[col][id];
  return x && !x.del ? x : null;
}
export function raw(col) { return state[col]; }

export function put(col, obj) {
  const item = { ...obj, id: obj.id || uid(), u: Math.max(Date.now(), (state[col][obj.id]?.u || 0) + 1) };
  delete item.del;
  state[col][item.id] = item;
  persist(); emit();
  changeHooks.forEach((fn) => fn(col, item));
  return item;
}

export function patch(col, id, fields) {
  const cur = state[col][id];
  if (!cur) return null;
  return put(col, { ...cur, ...fields });
}

export function remove(col, id) {
  const cur = state[col][id];
  if (!cur) return;
  const item = { id, del: true, u: Math.max(Date.now(), (cur.u || 0) + 1) };
  state[col][id] = item;
  persist(); emit();
  changeHooks.forEach((fn) => fn(col, item));
}

// Remote item arrives: keep whichever is newer. Returns true if local changed.
export function mergeRemote(col, item) {
  if (!state[col] || !item || !item.id) return false;
  const cur = state[col][item.id];
  if (cur && (cur.u || 0) >= (item.u || 0)) return false;
  state[col][item.id] = item;
  persist(); emit();
  return true;
}

export function meta() { return state.meta.main || { id: 'main' }; }
export function setMeta(fields) { return put('meta', { ...meta(), ...fields, id: 'main' }); }

export function exportJSON() { return JSON.stringify({ app: 'twofold', v: 1, at: new Date().toISOString(), state }, null, 1); }

export function importJSON(text) {
  const data = JSON.parse(text);
  const s = data.state || data;
  let n = 0;
  COLLECTIONS.forEach((c) => Object.values(s[c] || {}).forEach((item) => {
    const cur = state[c][item.id];
    if (!cur || (cur.u || 0) < (item.u || 0)) { state[c][item.id] = item; n++; changeHooks.forEach((fn) => fn(c, item)); }
  }));
  persist(); emit();
  return n;
}

export function resetAll() {
  state = seedDefaults(empty());
  persist(); emit();
}

export function forEachItem(fn) {
  COLLECTIONS.forEach((c) => Object.values(state[c]).forEach((item) => fn(c, item)));
}
