// Drag on an empty part of a day column to plan directly.
// Zones carry data-drag plus data-date, data-h0 (first hour), data-pxh (px per hour), data-split (0–1).
// Left of the split = new plan, right of it = log actual time (補記).
// Mouse: press and drag. Touch: press and hold ~0.35s, then drag (a quick swipe still scrolls).
import * as F from './forms.js';

const SNAP = 15;
let d = null;            // current drag
let swallowUntil = 0;    // ignore the click that follows a drag

// A press on a block doesn't start a drag — except on the right (actual) side of a plan's
// dashed box, which is empty space for logging what really happened.
function isBlock(t, zone, clientX) {
  if (t.closest('.blk-act,.wk-blk,button,a,input')) return true;
  if (t.closest('.blk-plan')) {
    const r = zone.getBoundingClientRect();
    return (clientX - r.left) / r.width < Number(zone.dataset.split || 0.5);
  }
  return false;
}

function minuteAt(zone, clientY) {
  const r = zone.getBoundingClientRect();
  const h0 = Number(zone.dataset.h0), pxh = Number(zone.dataset.pxh);
  return h0 * 60 + ((clientY - r.top) / pxh) * 60;
}

function begin(zone, clientX, clientY) {
  const r = zone.getBoundingClientRect();
  const split = Number(zone.dataset.split || 0.5);
  const kind = (clientX - r.left) / r.width < split ? 'plan' : 'actual';
  const m = Math.floor(minuteAt(zone, clientY) / SNAP) * SNAP;
  const ghost = document.createElement('div');
  ghost.className = 'drag-ghost ' + kind;
  if (kind === 'plan') { ghost.style.left = '4px'; ghost.style.width = `calc(${split * 100}% - 6px)`; }
  else { ghost.style.left = `calc(${split * 100}% + 2px)`; ghost.style.right = '4px'; }
  zone.appendChild(ghost);
  d = { zone, kind, a: m, b: m + SNAP, ghost, active: true };
  paint();
}

function move(clientY) {
  if (!d) return;
  const m = minuteAt(d.zone, clientY);
  const anchor = d.anchor ?? d.a;
  d.anchor = anchor;
  if (m >= anchor) { d.a = anchor; d.b = Math.max(anchor + SNAP, Math.ceil(m / SNAP) * SNAP); }
  else { d.a = Math.floor(m / SNAP) * SNAP; d.b = anchor + SNAP; }
  d.a = Math.max(0, d.a); d.b = Math.min(24 * 60, d.b);
  paint();
}

function paint() {
  const h0 = Number(d.zone.dataset.h0), pxh = Number(d.zone.dataset.pxh);
  d.ghost.style.top = ((d.a - h0 * 60) * pxh / 60) + 'px';
  d.ghost.style.height = ((d.b - d.a) * pxh / 60) + 'px';
  const f = (m) => Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0');
  d.ghost.textContent = f(d.a) + '–' + f(d.b) + (d.kind === 'plan' ? ' 新增計畫' : ' 補記實際');
}

function finish() {
  if (!d) return;
  const { zone, kind, a, b, ghost } = d;
  d = null;
  swallowUntil = Date.now() + 400;
  const date = zone.dataset.date;
  // Keep the ghost visible until the editor opens, then let the next render clear it.
  setTimeout(() => ghost.remove(), 50);
  if (kind === 'plan') F.editPlan({ date, start: a, end: b });
  else F.editEntry({ date, start: a, end: b });
}

function cancel() { if (d) { d.ghost.remove(); d = null; } }

export function installDrag() {
  // Swallow the click that a finished drag would otherwise produce (popover / open-day).
  document.addEventListener('click', (e) => { if (Date.now() < swallowUntil && e.target.closest('[data-drag]')) { e.stopPropagation(); e.preventDefault(); } }, true);

  // ---- mouse / pen ----
  let press = null;
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' || e.button !== 0) return;
    const zone = e.target.closest('[data-drag]');
    if (!zone || isBlock(e.target, zone, e.clientX)) return;
    press = { zone, x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    if (press && !d && Math.abs(e.clientY - press.y) > 6) {
      begin(press.zone, press.x, press.y);
      document.body.classList.add('dragging');
    }
    if (d) { e.preventDefault(); move(e.clientY); }
  });
  document.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'touch') return;
    press = null;
    document.body.classList.remove('dragging');
    if (d) finish();
  });

  // ---- touch: long-press then drag ----
  let hold = null;
  document.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) { clearTimeout(hold?.t); hold = null; cancel(); return; }
    const t = e.touches[0];
    const zone = e.target.closest('[data-drag]');
    if (!zone || isBlock(e.target, zone, t.clientX)) return;
    hold = { zone, x: t.clientX, y: t.clientY };
    hold.t = setTimeout(() => {
      if (!hold) return;
      begin(hold.zone, hold.x, hold.y);
      if (navigator.vibrate) try { navigator.vibrate(10); } catch {}
    }, 350);
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    const t = e.touches[0];
    if (d) { e.preventDefault(); move(t.clientY); return; }
    if (hold && (Math.abs(t.clientY - hold.y) > 8 || Math.abs(t.clientX - hold.x) > 8)) { clearTimeout(hold.t); hold = null; }
  }, { passive: false });
  const end = () => { if (hold) { clearTimeout(hold.t); hold = null; } if (d) finish(); };
  document.addEventListener('touchend', end);
  document.addEventListener('touchcancel', () => { if (hold) { clearTimeout(hold.t); hold = null; } cancel(); });
  // Long-press would otherwise open the iOS callout / context menu.
  document.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-drag]')) e.preventDefault(); });
}
