// Small UI kit: icons, modal, popover, toast, form pieces.
import { esc } from './util.js';
import { PALETTE, normColor } from './store.js';

const P = (d, extra = '') => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;
export const I = {
  home: P('<path d="M4 10.5 12 4l8 6.5V20H4z"/>'),
  flag: P('<path d="M5 21V4M5 4h12l-2.5 4.5L17 13H5"/>'),
  habit: P('<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><path d="m14 16.5 2 2 3.5-4"/>'),
  cal: P('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>'),
  chart: P('<path d="M5 20V11M12 20V4M19 20v-7"/>'),
  book: P('<path d="M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h10"/>'),
  gear: P('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  plus: P('<path d="M12 5v14M5 12h14"/>'),
  left: P('<path d="m15 6-6 6 6 6"/>'),
  right: P('<path d="m9 6 6 6-6 6"/>'),
  x: P('<path d="M6 6l12 12M18 6 6 18"/>'),
  check: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  play: '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>',
  stop: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
  timer: P('<circle cx="12" cy="13" r="7"/><path d="M12 13V9.5M10 3h4"/>'),
  star: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/></svg>',
  starO: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/></svg>',
  logo: (c = 'var(--accent)') => `<svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><rect x="2" y="2" width="16" height="16" rx="5" fill="none" stroke="${c}" stroke-width="2.5"/><rect x="10" y="10" width="16" height="16" rx="5" fill="${c}"/></svg>`
};

const overlay = () => document.getElementById('overlay');

// ---------- modal ----------
let modalCleanup = null;
export function modal(html, { onMount, onClose } = {}) {
  closeAll();
  const root = overlay();
  root.innerHTML = `<div class="scrim" data-scrim><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
  const box = root.querySelector('.modal');
  root.querySelector('[data-scrim]').addEventListener('mousedown', (e) => { if (e.target.hasAttribute('data-scrim')) closeAll(); });
  const onKey = (e) => { if (e.key === 'Escape') closeAll(); };
  document.addEventListener('keydown', onKey);
  modalCleanup = () => { document.removeEventListener('keydown', onKey); onClose && onClose(); };
  onMount && onMount(box);
  const f = box.querySelector('[autofocus]') || box.querySelector('input,select,textarea');
  if (f && window.matchMedia('(min-width: 900px)').matches) setTimeout(() => f.focus(), 30);
  return box;
}

// ---------- popover near a point ----------
export function popover(x, y, html, { onMount } = {}) {
  closeAll();
  const root = overlay();
  root.innerHTML = `<div class="scrim clear" data-scrim></div><div class="pop" role="dialog">${html}</div>`;
  const pop = root.querySelector('.pop');
  root.querySelector('[data-scrim]').addEventListener('mousedown', closeAll);
  root.querySelector('[data-scrim]').addEventListener('touchstart', closeAll, { passive: true });
  const onKey = (e) => { if (e.key === 'Escape') closeAll(); };
  document.addEventListener('keydown', onKey);
  modalCleanup = () => document.removeEventListener('keydown', onKey);
  const r = pop.getBoundingClientRect();
  const vw = window.innerWidth, vh = window.innerHeight;
  let left = Math.min(Math.max(12, x - r.width / 2), vw - r.width - 12);
  let top = y + 12;
  if (top + r.height > vh - 12) top = Math.max(12, y - r.height - 12);
  pop.style.left = left + 'px';
  pop.style.top = top + 'px';
  onMount && onMount(pop);
  return pop;
}

export function closeAll() {
  const root = overlay();
  if (root) root.innerHTML = '';
  if (modalCleanup) { const f = modalCleanup; modalCleanup = null; f(); }
}
export function isOpen() { return !!overlay()?.firstChild; }

// ---------- toast ----------
let toastT;
export function toast(msg) {
  let el = document.querySelector('.toast');
  if (!el) { el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = msg;
  el.style.display = 'block';
  clearTimeout(toastT);
  toastT = setTimeout(() => (el.style.display = 'none'), 2200);
}

export function confirmBox(msg, okLabel = '確定') {
  return new Promise((resolve) => {
    const box = modal(`<h2>${esc(msg)}</h2><div class="modal-actions"><button class="btn" data-no>取消</button><button class="btn primary" data-yes>${esc(okLabel)}</button></div>`, { onClose: () => resolve(false) });
    box.querySelector('[data-no]').onclick = () => closeAll();
    box.querySelector('[data-yes]').onclick = () => { resolve(true); modalCleanup = null; closeAll(); };
  });
}

// ---------- form bits ----------
export function swatches(name, value) {
  const v = normColor(value) || PALETTE[0];
  const custom = !PALETTE.includes(v);
  return `<div class="swatches-wrap" data-swatch="${name}">
    <div class="swatches">${PALETTE.map((c) => `<button type="button" aria-label="顏色 ${c}" class="${c === v ? 'on' : ''}" data-c="${c}" style="background:${c}"></button>`).join('')}</div>
    <div class="row hex-row">
      <input type="color" value="${v}" aria-label="自訂顏色" class="${custom ? 'on' : ''}">
      <label class="sr" for="hex-${name}">色碼</label><input id="hex-${name}" type="text" class="hex-in" value="${v}" maxlength="7" placeholder="#1F5C45" spellcheck="false" autocapitalize="characters">
      <span class="hex-err" hidden>請輸入 # 加 6 碼，例如 #1F5C45</span>
    </div>
    <input type="hidden" name="${name}" value="${v}"></div>`;
}
export function daysPicker(name, days) {
  const order = [1, 2, 3, 4, 5, 6, 0], lbl = ['日', '一', '二', '三', '四', '五', '六'];
  return `<div class="days" data-days="${name}">${order.map((d) => `<button type="button" data-d="${d}" class="${days.includes(d) ? 'on' : ''}" aria-pressed="${days.includes(d)}">${lbl[d]}</button>`).join('')}<input type="hidden" name="${name}" value="${days.join(',')}"></div>`;
}
export function wireForm(box) {
  box.querySelectorAll('[data-swatch]').forEach((w) => {
    const hidden = w.querySelector('input[type=hidden]'), picker = w.querySelector('input[type=color]'), txt = w.querySelector('.hex-in'), err = w.querySelector('.hex-err');
    const setColor = (c, from) => {
      hidden.value = c;
      w.querySelectorAll('button[data-c]').forEach((x) => x.classList.toggle('on', x.dataset.c === c));
      picker.classList.toggle('on', !PALETTE.includes(c));
      if (from !== 'picker') picker.value = c;
      if (from !== 'text') txt.value = c;
      err.hidden = true; txt.classList.remove('bad');
    };
    w.addEventListener('click', (e) => { const b = e.target.closest('button[data-c]'); if (b) setColor(b.dataset.c); });
    picker.addEventListener('input', () => setColor(picker.value.toUpperCase(), 'picker'));
    txt.addEventListener('input', () => {
      let s = txt.value.trim();
      if (s && s[0] !== '#') s = '#' + s;
      const c = normColor(s);
      if (c) setColor(c, 'text'); else { err.hidden = s.length < 7; txt.classList.toggle('bad', s.length >= 7); }
    });
    txt.addEventListener('blur', () => { if (!normColor(txt.value.startsWith('#') ? txt.value : '#' + txt.value)) { txt.value = hidden.value; err.hidden = true; txt.classList.remove('bad'); } });
  });
  box.querySelectorAll('[data-days]').forEach((w) => w.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-d]'); if (!b) return;
    b.classList.toggle('on'); b.setAttribute('aria-pressed', b.classList.contains('on'));
    w.querySelector('input').value = [...w.querySelectorAll('button.on')].map((x) => x.dataset.d).join(',');
  }));
}
export function formData(box) {
  const o = {};
  box.querySelectorAll('[name]').forEach((el) => { o[el.name] = el.type === 'checkbox' ? el.checked : el.value; });
  return o;
}
export function options(list, value, emptyLabel) {
  return (emptyLabel !== undefined ? `<option value="">${esc(emptyLabel)}</option>` : '') +
    list.map((x) => `<option value="${esc(x.id)}" ${x.id === value ? 'selected' : ''}>${esc(x.name || x.title)}</option>`).join('');
}
