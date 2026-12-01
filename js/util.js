// Date / time helpers. Dates are 'YYYY-MM-DD' strings in local time; times are minutes from midnight.

export const pad = (n) => String(n).padStart(2, '0');

export function ymd(d = new Date()) {
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

export function parseYmd(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s, n) {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

export function weekday(s) { return parseYmd(s).getDay(); } // 0 = Sun

export function startOfWeek(s) { // Monday
  const wd = weekday(s);
  return addDays(s, wd === 0 ? -6 : 1 - wd);
}

export function daysBetween(a, b) {
  return Math.round((parseYmd(b) - parseYmd(a)) / 86400000);
}

export function monthDays(year, month) { // month 0-based
  return new Date(year, month + 1, 0).getDate();
}

export const WD = ['日', '一', '二', '三', '四', '五', '六'];

export function fmtDate(s, withWd = true) {
  const d = parseYmd(s);
  return (d.getMonth() + 1) + '月' + d.getDate() + '日' + (withWd ? ' 週' + WD[d.getDay()] : '');
}

export function hm2min(s) {
  if (!s) return 0;
  const [h, m] = s.split(':').map(Number);
  return h * 60 + (m || 0);
}

export function min2hm(m) {
  m = Math.round(m);
  return Math.floor(m / 60) + ':' + pad(((m % 60) + 60) % 60);
}

export function dur(m) { // 95 -> "1h35", 40 -> "40m"
  m = Math.round(m);
  if (m <= 0) return '0m';
  const h = Math.floor(m / 60), r = m % 60;
  if (!h) return r + 'm';
  return h + 'h' + (r ? pad(r) : '');
}

export function diffLabel(d) {
  d = Math.round(d);
  if (Math.abs(d) < 1) return '±0';
  return (d > 0 ? '+' : '−') + dur(Math.abs(d));
}

export function clock(ms) { // elapsed -> 1:05:09
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h + ':' + pad(m) + ':' + pad(sec);
}

export function dayStartMs(s) { return parseYmd(s).getTime(); }

export function msToMin(ms, dayS) { return (ms - dayStartMs(dayS)) / 60000; }

export function nowMin() { const d = new Date(); return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60; }

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function overlap(a1, a2, b1, b2) { return Math.max(0, Math.min(a2, b2) - Math.max(a1, b1)); }

export function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
