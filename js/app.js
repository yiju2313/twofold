import * as S from './store.js';
import * as C from './calc.js';
import * as A from './actions.js';
import * as Y from './sync.js';
import { I, closeAll, isOpen, toast } from './ui.js';
import { quickStart } from './quick.js';
import { installDrag } from './drag.js';
import * as P from './photos.js';
import * as K from './calsync.js';
import * as CO from './carry.js';
import { ymd, clock, esc } from './util.js';
import * as today from './views/today.js';
import * as goals from './views/goals.js';
import * as habits from './views/habits.js';
import * as calendar from './views/calendar.js';
import * as insights from './views/insights.js';
import * as diary from './views/diary.js';
import * as settings from './views/settings.js';
import * as widget from './views/widget.js';

const ROUTES = { today, goals, habits, calendar, insights, diary, settings, widget };
const NAV = [
  ['today', '今天', I.home], ['goals', '目標', I.flag], ['habits', '習慣', I.habit],
  ['calendar', '日曆', I.cal], ['insights', '洞察', I.chart], ['diary', '五年日記', I.book]
];
const TABS = [['today', '今天', I.home], ['goals', '目標', I.flag], ['calendar', '日曆', I.cal], ['insights', '洞察', I.chart], ['diary', '日記', I.book]];

const ctx = {
  date: ymd(),
  setDate(d) { ctx.date = d; }
};
let lastToday = ymd();

const acts = { ...today.acts };
const change = {};
const enter = { ...today.enter };
[goals, habits, calendar, insights, diary, settings, widget].forEach((m) => { Object.assign(acts, m.acts || {}); Object.assign(change, m.change || {}); Object.assign(enter, m.enter || {}); });
Object.assign(acts, {
  'pick-date'(el) { ctx.setDate(el.dataset.date); },
  'quick-start'() { quickStart(); },
  'fab'() { if (C.running()) acts.stop(); else quickStart(); }
});

// Links like #/start?cat=play, #/start?habit=<id>, #/start?title=讀書&cat=life, #/stop
// let an iPhone Shortcut or a bookmark start/stop a timer in one tap.
function deepLink() {
  const h = location.hash.replace(/^#\/?/, '');
  const [name, q] = h.split('?');
  if (name !== 'start' && name !== 'stop') return false;
  const p = new URLSearchParams(q || '');
  if (name === 'stop') { const e = A.stopTimer(); toast(e ? '已停止計時' : '沒有在計時'); }
  else {
    const hb = p.get('habit') && S.get('habits', p.get('habit'));
    const cat = p.get('cat') && S.get('cats', p.get('cat'));
    if (hb) A.startFromHabit(hb);
    else if (cat || p.get('title')) A.startTimer({ title: p.get('title') || cat.name, catId: cat ? cat.id : '' });
    else { toast('連結裡找不到這個分類或習慣'); }
    if (hb || cat || p.get('title')) toast('開始計時：' + (hb ? hb.name : p.get('title') || cat.name));
  }
  const next = p.get('then') || (document.body.dataset.entry === 'widget' ? 'widget' : 'today');
  history.replaceState(null, '', '#/' + next);
  return true;
}

function route() {
  const r = (location.hash.replace(/^#\/?/, '') || (document.body.dataset.entry === 'widget' ? 'widget' : 'today')).split('?')[0];
  return ROUTES[r] ? r : 'today';
}

function shell() {
  document.getElementById('app').innerHTML = `
    <nav class="side" aria-label="主選單">
      <div class="brand">${I.logo()}<span>Twofold</span></div>
      ${NAV.map(([k, l, ic]) => `<a class="navlink" href="#/${k}" data-nav="${k}">${ic}${l}</a>`).join('')}
      <div class="spacer"></div>
      <div id="side-timer"></div>
      <a class="navlink" href="#/settings" data-nav="settings">${I.gear}設定</a>
      <span id="sync-badge" class="muted" style="font-size:11px;padding:4px 12px"></span>
    </nav>
    <main id="main" tabindex="-1"></main>
    <nav class="tabs" aria-label="主選單">${TABS.map(([k, l, ic]) => `<a href="#/${k}" data-tab="${k}">${ic}${l}</a>`).join('')}</nav>
    <button type="button" class="fab" id="fab" data-act="fab"></button>`;
}

function isEditing() {
  const a = document.activeElement;
  return a && a.closest && a.closest('#main') && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !['button', 'checkbox', 'radio', 'file'].includes(a.type)));
}

let dirty = false;
function render(force) {
  if (!force && isEditing()) { dirty = true; return; }
  dirty = false;
  C.clearCache();
  const r = route();
  const v = ROUTES[r];
  const main = document.getElementById('main');
  document.body.classList.toggle('widget-mode', r === 'widget');
  main.innerHTML = v.render(ctx);
  v.afterRender && v.afterRender(ctx, main);
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === r));
  document.querySelectorAll('[data-tab]').forEach((a) => a.classList.toggle('on', a.dataset.tab === r || (a.dataset.tab === 'goals' && r === 'habits')));
  renderFab();
  renderSync();
}

function renderFab() {
  const fab = document.getElementById('fab');
  const r = C.running();
  if (r) {
    fab.className = 'fab';
    fab.setAttribute('aria-label', '停止計時 ' + (r.title || ''));
    fab.innerHTML = `<span style="display:flex;flex-direction:column;align-items:flex-start"><span class="ttl">${esc(r.title || C.cat(r.catId).name)}</span><span class="clk" data-tick="${r.start}">${clock(Date.now() - r.start)}</span></span><span class="stop">${I.stop}</span>`;
  } else {
    fab.className = 'fab idle';
    fab.setAttribute('aria-label', '開始計時');
    fab.innerHTML = `${I.timer}計時`;
  }
  const side = document.getElementById('side-timer');
  if (side) side.innerHTML = r && route() !== 'today'
    ? `<button type="button" class="timer-card" data-act="stop" style="width:100%;border:none;text-align:left;padding:10px 12px;margin-bottom:8px" aria-label="停止計時"><span class="grow" style="min-width:0"><span class="lbl" style="display:block">計時中</span><span class="ttl" style="display:block;font-size:14px">${esc(r.title || '')}</span></span><span class="clk" style="font-size:16px" data-tick="${r.start}">${clock(Date.now() - r.start)}</span></button>`
    : '';
}

function renderSync() {
  const b = document.getElementById('sync-badge');
  if (b) { const s = Y.getStatus(); b.textContent = s.state === 'off' ? '' : '☁ ' + s.text; }
}

function tick() {
  document.querySelectorAll('[data-tick]').forEach((el) => { el.textContent = clock(Date.now() - Number(el.dataset.tick)); });
}

function init() {
  shell();
  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-act]');
    if (!el) return;
    const fn = acts[el.dataset.act];
    if (!fn) return;
    if (el.tagName === 'A' && el.getAttribute('href') === '#') ev.preventDefault();
    ev.stopPropagation();
    const res = fn(el, ev, ctx);
    if (res === 'keep') return;
    if (res && res.then) res.then(() => render()); else render();
  });
  document.addEventListener('keydown', (ev) => {
    const el = ev.target;
    if (ev.key === 'Enter' && el.dataset && el.dataset.enter && enter[el.dataset.enter]) {
      ev.preventDefault();
      const id = el.id;
      enter[el.dataset.enter](el, ctx);
      render(true);
      if (id) document.getElementById(id)?.focus();
      return;
    }
    if ((ev.key === 'Enter' || ev.key === ' ') && el.getAttribute && el.getAttribute('role') === 'button' && el.dataset.act) { ev.preventDefault(); el.click(); }
  });
  document.addEventListener('change', (ev) => {
    const el = ev.target;
    if (el.dataset && el.dataset.change && change[el.dataset.change]) { change[el.dataset.change](el, ctx); setTimeout(render, 0); }
  });
  // Re-render that was held back while typing. Wait until any press finishes so the
  // element being tapped isn't replaced between pointerdown and click.
  let pressing = false;
  const flushDirty = () => setTimeout(() => { if (dirty && !pressing && !isEditing()) render(); }, 0);
  document.addEventListener('pointerdown', () => { pressing = true; }, true);
  document.addEventListener('pointerup', () => { pressing = false; flushDirty(); }, true);
  document.addEventListener('pointercancel', () => { pressing = false; flushDirty(); }, true);
  document.addEventListener('focusout', flushDirty);
  window.addEventListener('hashchange', () => { closeAll(); deepLink(); render(); document.getElementById('main').scrollTop = 0; window.scrollTo(0, 0); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { const a = document.activeElement; if (a && a.blur) a.blur(); }
    else { render(); setTimeout(CO.check, 1500); }
  });
  installDrag();
  S.subscribe(render);
  P.subscribe(render);
  K.onChange(() => { if (route() === 'settings') render(); });
  Y.onStatus(renderSync);
  setInterval(tick, 1000);
  setInterval(() => {
    // New day while the app stays open: follow it if the user was on "today".
    const t = ymd();
    if (t !== lastToday) { if (ctx.date === lastToday) ctx.date = t; lastToday = t; setTimeout(CO.check, 1000); }
    if (!isOpen()) render();
  }, 60000);
  deepLink();
  render();
  Y.init();
  K.start();
  // Ask about yesterday's unfinished plans once synced data has had a moment to arrive.
  if (route() !== 'widget') setTimeout(CO.check, 2500);
}

init();
