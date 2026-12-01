// 小組件: a compact page meant for a small window (Mac) or its own home-screen icon (iPhone).
// Left: what's left today, filterable by part of day, each with a timer button.
// Right: "Record" grid — one tap starts timing a category.
import * as S from '../store.js';
import * as C from '../calc.js';
import * as A from '../actions.js';
import { tone } from '../store.js';
import { I, toast } from '../ui.js';
import { esc, ymd, nowMin, clock, min2hm } from '../util.js';

let part = 'all'; // all | morning | afternoon | evening | anytime

const PARTS = [
  ['all', '今天', I.home],
  ['morning', '早上', '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 18h16M7 14a5 5 0 0 1 10 0M12 4v3M4.9 8.9l1.5 1.5M19.1 8.9l-1.5 1.5"/></svg>'],
  ['afternoon', '下午', '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>'],
  ['evening', '晚上', '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>'],
  ['anytime', '未排時間', '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 9h16M10 13h4"/></svg>']
];

const partOf = (m) => (m < 720 ? 'morning' : m < 1080 ? 'afternoon' : 'evening');

function items() {
  const today = ymd();
  const st = C.dayStats(today);
  const r = C.running();
  const out = [];
  st.occInfo.forEach((oi) => {
    const done = oi.mine.length && !oi.live;
    if (done) return;
    out.push({ kind: 'occ', key: oi.occ.key, name: oi.occ.plan.title, meta: oi.occ.plan.start + '–' + oi.occ.plan.end, part: partOf(oi.occ.s), live: oi.live, sort: oi.occ.s });
  });
  S.all('todos').filter((t) => !t.done && (!t.date || t.date === today)).forEach((t) => {
    out.push({ kind: 'todo', id: t.id, name: t.title, meta: '待辦', part: 'anytime', live: r && r.todoId === t.id, sort: 2000 });
  });
  C.habits().filter((h) => C.habitScheduled(h, today) && C.habitStatus(h, today) !== 'done').forEach((h) => {
    const m = C.habitMinutes(h, today);
    out.push({ kind: 'habit', id: h.id, name: h.name, meta: '習慣 · ' + (m ? Math.round(m) + '/' : '') + (h.target || 0) + ' 分', part: 'anytime', live: r && r.habitId === h.id, color: h.color, sort: 1500 });
  });
  return out.sort((a, b) => a.sort - b.sort);
}

function tileGlyph(c) {
  if (c.emoji) return `<span style="font-size:30px;line-height:1">${esc(c.emoji)}</span>`;
  return `<span style="font-size:22px;font-weight:700;color:${tone(c.color).fg}">${esc((c.name || '?').slice(0, 1))}</span>`;
}

export function render() {
  const r = C.running();
  const all = items();
  const list = part === 'all' ? all : all.filter((x) => x.part === part);
  const cats = C.cats().filter((c) => c.quick !== false);

  const runBar = r ? `<div class="w-run"><div class="grow" style="min-width:0"><div style="font-size:11px;opacity:.8">計時中</div><div class="w-run-t">${esc(r.title || C.cat(r.catId).name)}</div></div>
      <span class="num" style="font-size:20px;font-weight:700" data-tick="${r.start}">${clock(Date.now() - r.start)}</span>
      <button class="w-stop" data-act="stop" aria-label="停止計時">${I.stop}</button></div>` : '';

  const rows = list.map((x) => {
    const check = x.kind === 'todo' ? `<button class="check" data-act="todo-toggle" data-id="${x.id}" aria-label="完成 ${esc(x.name)}"><span></span></button>`
      : x.kind === 'habit' ? `<button class="check" data-act="habit-toggle" data-id="${x.id}" data-date="${ymd()}" aria-label="打卡 ${esc(x.name)}"><span style="border-color:${x.color}"></span></button>`
      : `<span class="check" aria-hidden="true"><span style="border-style:dashed"></span></span>`;
    const go = x.live ? `<button class="w-go live" data-act="stop" aria-label="停止 ${esc(x.name)}">${I.stop}</button>`
      : x.kind === 'occ' ? `<button class="w-go" data-act="go-occ" data-key="${x.key}" aria-label="開始計時 ${esc(x.name)}">${I.timer}</button>`
      : x.kind === 'todo' ? `<button class="w-go" data-act="go-todo" data-id="${x.id}" aria-label="開始計時 ${esc(x.name)}">${I.timer}</button>`
      : `<button class="w-go" data-act="go-habit" data-id="${x.id}" aria-label="開始計時 ${esc(x.name)}">${I.timer}</button>`;
    return `<div class="w-item">${check}<div class="grow" style="min-width:0"><div class="w-name">${esc(x.name)}</div>${x.meta ? `<div class="w-meta">${esc(x.meta)}</div>` : ''}</div>${go}</div>`;
  }).join('') || `<p class="empty" style="padding:16px 4px">${part === 'all' ? '今天都做完了' : '這個時段沒有東西'}</p>`;

  const tiles = cats.map((c) => {
    const t = tone(c.color);
    const live = r && r.catId === c.id && !r.planId && !r.habitId && !r.todoId;
    return `<button type="button" class="w-tile ${live ? 'live' : ''}" data-act="${live ? 'stop' : 'w-start-cat'}" data-id="${c.id}" aria-label="${live ? '停止' : '開始計時'} ${esc(c.name)}">
      <span class="w-circle" style="background:${t.bg};${live ? 'box-shadow:0 0 0 3px ' + c.color : ''}">${tileGlyph(c)}</span>
      <span class="w-label">${live ? `<span class="num" data-tick="${r.start}">${clock(Date.now() - r.start)}</span>` : esc(c.name)}</span></button>`;
  }).join('');

  return `<div class="widget">
    ${runBar}
    <div class="w-grid">
      <section class="w-card" aria-label="今天">
        <div class="w-head">
          <div class="w-parts" role="group" aria-label="時段">${PARTS.map(([k, l, ic]) => `<button type="button" data-act="w-part" data-p="${k}" class="${part === k ? 'on' : ''}" aria-pressed="${part === k}" aria-label="${l}" title="${l}">${ic}${part === k && k === 'all' ? '<span>今天</span>' : ''}</button>`).join('')}</div>
          <span class="w-count num" aria-label="剩下 ${list.length} 項">${list.length}</span>
        </div>
        <div class="w-list">${rows}</div>
      </section>
      <section class="w-card" aria-label="快速計時">
        <div class="w-head"><h2 style="font-size:15px;font-weight:700">Record</h2><a href="index.html#/settings" target="_blank" class="muted" style="font-size:12px;text-decoration:none">編輯</a></div>
        <div class="w-tiles">${tiles || '<p class="empty">到設定新增分類</p>'}</div>
      </section>
    </div>
    <div class="w-foot"><a href="index.html#/today" target="_blank">打開 Twofold</a><span class="muted">${min2hm(nowMin())}</span></div>
  </div>`;
}

export const acts = {
  'w-part'(el) { part = el.dataset.p; },
  'w-start-cat'(el) {
    const c = S.get('cats', el.dataset.id); if (!c) return;
    A.startTimer({ title: c.name, catId: c.id });
    toast('開始計時：' + c.name);
  }
};
