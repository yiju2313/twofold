// 今天: merged timeline (left) + to-dos (right).
import * as S from '../store.js';
import * as C from '../calc.js';
import * as A from '../actions.js';
import * as F from '../forms.js';
import { timelineHTML } from './timeline.js';
import { quickStart } from '../quick.js';
import * as K from '../calsync.js';
import { I, popover, closeAll, toast } from '../ui.js';
import { esc, ymd, addDays, startOfWeek, fmtDate, WD, parseYmd, dur, diffLabel, min2hm, clock, nowMin } from '../util.js';

let lastScroll = {}; // date -> scrollTop

export function weekStrip(date, act = 'pick-date') {
  const ws = startOfWeek(date), today = ymd();
  let h = `<div class="row" style="gap:4px"><button class="icon-btn bare hide-phone" data-act="${act}" data-date="${addDays(date, -7)}" aria-label="上一週">${I.left}</button><div class="weekstrip" role="group" aria-label="選擇日期">`;
  for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i);
    h += `<button type="button" data-act="${act}" data-date="${d}" class="${d === date ? 'on' : ''} ${d === today ? 'today' : ''}" aria-pressed="${d === date}"><span>${WD[parseYmd(d).getDay()]}</span><span>${parseYmd(d).getDate()}</span></button>`;
  }
  return h + `</div><button class="icon-btn bare hide-phone" data-act="${act}" data-date="${addDays(date, 7)}" aria-label="下一週">${I.right}</button></div>`;
}

export function timerCardHTML() {
  const r = C.running();
  if (!r) return `<section class="timer-card idle" aria-label="計時"><div class="grow"><div class="lbl">沒有在計時</div><div class="ttl">要開始做什麼？</div></div><button class="stop" data-act="quick-start" aria-label="開始計時">${I.play}</button></section>`;
  const p = r.planId && S.get('plans', r.planId);
  return `<section class="timer-card" aria-label="進行中的計時"><div class="grow" style="min-width:0"><div class="lbl">計時中${p ? ' · 計畫到 ' + p.end : ' · 計畫外'}</div><div class="ttl">${esc(r.title || C.cat(r.catId).name)}</div></div>
    <span class="clk" data-tick="${r.start}">${clock(Date.now() - r.start)}</span><button class="stop" data-act="stop" aria-label="停止計時">${I.stop}</button></section>`;
}

function todoListHTML(date, st) {
  const today = ymd();
  const isToday = date === today;
  const r = C.running();
  let h = `<section class="card todo-card" aria-label="行程與待辦"><div class="card-head" style="margin-bottom:4px"><h2 style="color:var(--accent)">行程 · 待辦</h2><button class="icon-btn bare" data-act="add-menu" aria-label="新增">${I.plus}</button></div>`;

  // to-dos: undated (隨時) + dated for this day
  const todos = S.all('todos').filter((t) => (t.date === date) || (!t.date && (!t.done || (t.doneAt && ymd(new Date(t.doneAt)) === date))))
    .sort((a, b) => (a.done - b.done) || a.u - b.u);
  const habits = C.habits().filter((hb) => C.habitScheduled(hb, date));
  if (todos.length || habits.length) h += `<h3 class="list-h">尚未安排時間</h3>`;
  todos.forEach((t) => {
    const live = r && r.todoId === t.id;
    h += `<div class="item ${t.done ? 'done' : ''}">
      <button class="check ${t.done ? 'on' : ''} ${live ? 'live' : ''}" data-act="todo-toggle" data-id="${t.id}" aria-label="${t.done ? '取消完成' : '完成'} ${esc(t.title)}"><span>${t.done ? I.check : ''}</span></button>
      <div class="body" data-act="todo-edit" data-id="${t.id}"><span class="name">${esc(t.title)}</span><span class="meta">${live ? '計時中' : t.date ? '今天' : '隨時'}${t.goalId && S.get('goals', t.goalId) ? ' · ' + esc(S.get('goals', t.goalId).name) : ''}</span></div>
      ${!t.done && !live && isToday ? `<button class="play-btn" data-act="go-todo" data-id="${t.id}" aria-label="開始計時 ${esc(t.title)}">${I.play}</button>` : ''}
    </div>`;
  });
  habits.forEach((hb) => {
    const s = C.habitStatus(hb, date), m = C.habitMinutes(hb, date);
    const live = r && r.habitId === hb.id;
    const done = s === 'done';
    h += `<div class="item ${done ? 'done' : ''}">
      <button class="check ${done ? 'on' : ''} ${live || s === 'partial' ? 'live' : ''}" data-act="habit-toggle" data-id="${hb.id}" data-date="${date}" aria-label="打卡 ${esc(hb.name)}"><span style="${done ? 'background:' + hb.color + ';border-color:' + hb.color : 'border-color:' + hb.color}">${done ? I.check : ''}</span></button>
      <div class="body" data-act="habit-edit" data-id="${hb.id}"><span class="name">${esc(hb.name)}</span><span class="meta">${live ? '計時中 · ' : ''}習慣 · ${m > 0 ? Math.round(m) + ' / ' : ''}${hb.target || 0} 分鐘</span></div>
      ${!done && !live && isToday ? `<button class="play-btn" data-act="go-habit" data-id="${hb.id}" aria-label="開始計時 ${esc(hb.name)}">${I.play}</button>` : ''}
    </div>`;
  });

  // scheduled plans
  if (st.occInfo.length) h += `<h3 class="list-h">${isToday ? '今天' : fmtDate(date, false)}的行程</h3>`;
  st.occInfo.forEach((oi) => {
    const o = oi.occ;
    const done = oi.mine.length > 0 && !oi.live;
    const missed = !oi.mine.length && oi.started && (date < today || nowMin() >= o.e);
    let meta = '計 ' + o.plan.start + '–' + o.plan.end, chip = '';
    if (oi.live) meta += ' · 計時中';
    else if (done) {
      const d = oi.actualMin - (o.e - o.s);
      meta = '實 ' + min2hm(oi.first.s) + '–' + min2hm(oi.last.e) + ' · 計 ' + o.plan.start + '–' + o.plan.end;
      chip = Math.abs(d) >= 5 ? `<span class="chip ${d > 0 ? 'over' : 'under'}">${diffLabel(d)}</span>` : '<span class="chip ok">準時</span>';
    } else if (missed) chip = '<span class="chip under">沒做</span>';
    h += `<div class="item ${done ? 'done' : ''}">
      <button class="check ${done ? 'on' : ''} ${oi.live ? 'live' : ''}" data-act="occ" data-key="${o.key}" aria-label="${esc(o.plan.title)} 選項"><span>${done ? I.check : ''}</span></button>
      <div class="body" data-act="occ" data-key="${o.key}"><span class="name">${esc(o.plan.title)}</span><span class="meta">${meta}</span>${chip ? `<span style="display:flex">${chip}</span>` : ''}</div>
      ${!done && !oi.live && isToday ? `<button class="play-btn" data-act="go-occ" data-key="${o.key}" aria-label="依計畫開始計時 ${esc(o.plan.title)}">${I.play}</button>` : ''}
    </div>`;
  });

  if (st.unplannedList.length) {
    h += `<h3 class="list-h">計畫外</h3>`;
    st.unplannedList.forEach((en) => {
      h += `<div class="item"><span class="check on" style="cursor:default"><span style="background:${C.cat(en.entry.catId).color};border-color:${C.cat(en.entry.catId).color}">${I.check}</span></span>
        <div class="body" data-act="ent" data-id="${en.entry.id}"><span class="name">${esc(en.entry.title || C.cat(en.entry.catId).name)}</span><span class="meta">${min2hm(en.s)}–${en.live ? '…' : min2hm(en.e)}</span><span style="display:flex"><span class="chip over">+${dur(en.e - en.s)}</span></span></div></div>`;
    });
  }
  if (!todos.length && !habits.length && !st.occInfo.length && !st.unplannedList.length) h += `<p class="empty">這天還沒有東西。<br>按 ＋ 新增計畫或待辦。</p>`;
  h += `<label class="sr" for="newTodo">新增待辦事項</label><input id="newTodo" class="add-input" type="text" placeholder="+ 輸入待辦事項…" data-enter="add-todo" data-date="${date}" enterkeyhint="done"></section>`;
  return h;
}

export function render(ctx) {
  const date = ctx.date;
  const phone = !window.matchMedia('(min-width: 900px)').matches;
  const tl = timelineHTML(date, phone ? 34 : 56);
  const st = tl.st;
  const acc = st.accuracy === null ? '—' : Math.round(st.accuracy * 100) + '%';
  const isToday = date === ymd();
  return `
  <div class="page-head">
    <div><h1>${isToday ? '今天' : fmtDate(date, false)}</h1><p class="sub">${fmtDate(date)}${isToday ? '' : ` · <a href="#" data-act="pick-date" data-date="${ymd()}">回到今天</a>`}</p></div>
    <div class="row">${weekStrip(date)}<a class="icon-btn bare show-phone" href="#/settings" aria-label="設定">${I.gear}</a></div>
  </div>
  <div class="cols today-cols">
    <section class="card tl-card col-main" aria-label="計畫與實際時間軸">
      <div class="tl-summary">
        <span>計畫 <b>${dur(st.planned)}</b> · 實際 <b>${dur(st.actual)}</b> · 計畫外 <b style="color:var(--over)">${dur(st.unplanned)}</b> · 準確度 <b style="color:var(--accent)">${acc}</b></span>
        <span class="legend"><span><i class="lg-plan"></i>計畫</span><span><i class="lg-act"></i>實際</span><span class="hide-phone muted">拖曳空白處：左邊新增計畫、右邊補記</span></span>
      </div>
      <div class="tl-scroll" data-scroll="${date}">${tl.html}</div>
    </section>
    <div class="col-side">
      ${timerCardHTML()}
      ${todoListHTML(date, st)}
    </div>
  </div>`;
}

export function afterRender(ctx, root) {
  const sc = root.querySelector('.tl-scroll');
  if (!sc) return;
  const key = ctx.date;
  if (lastScroll[key] !== undefined) sc.scrollTop = lastScroll[key];
  else {
    const now = sc.querySelector('[data-now]');
    const first = sc.querySelector('.blk-plan, .blk-act');
    const target = now ? now.offsetTop - sc.clientHeight / 2 : first ? first.offsetTop - 40 : 0;
    sc.scrollTop = Math.max(0, target);
  }
  sc.addEventListener('scroll', () => { lastScroll[key] = sc.scrollTop; }, { passive: true });
}

// ---------- interactions ----------
function findOcc(key) {
  const [pid, date] = key.split('@');
  return C.dayStats(date).occInfo.find((x) => x.occ.plan.id === pid);
}

export const acts = {
  'occ'(el, ev, ctx) {
    const oi = findOcc(el.dataset.key);
    if (!oi) return;
    const o = oi.occ, isToday = o.date === ymd();
    let sub = '計畫 ' + o.plan.start + '–' + o.plan.end + (o.plan.rep ? '（重複）' : '');
    const link = K.linkFor(o.plan.id);
    if (link) {
      const cal = (K.config().calendars || []).find((c) => c.url === link.cal);
      sub += '\n行事曆：' + (cal ? cal.name : 'Twofold') + (link.readonly ? '（只匯入，改了不會寫回）' : '');
    }
    if (oi.mine.length) sub += '\n實際 ' + min2hm(oi.first.s) + '–' + (oi.live ? '計時中' : min2hm(oi.last.e)) + ' · ' + dur(oi.actualMin);
    const p = popover(ev.clientX, ev.clientY, `<div class="t">${esc(o.plan.title)}</div><div class="s">${esc(sub)}</div>
      ${!oi.live && isToday ? `<button class="btn primary" data-a="go">${I.play} 依計畫開始計時</button>` : ''}
      ${oi.live ? `<button class="btn primary" data-a="stop">${I.stop} 停止計時</button>` : ''}
      <button class="btn" data-a="log">補記實際時間</button>
      <div class="row"><button class="btn sm grow" data-a="edit">編輯計畫</button><button class="btn sm danger grow" data-a="del">${o.plan.rep ? '刪這一天' : '刪除'}</button></div>`);
    p.onclick = (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
      closeAll();
      if (a === 'go') { A.startFromOcc(o); toast('開始計時：' + o.plan.title); }
      if (a === 'stop') A.stopTimer();
      if (a === 'log') F.editEntry({ date: o.date, start: o.s, end: o.e, planId: o.plan.id, title: o.plan.title, catId: o.plan.catId });
      if (a === 'edit') F.editPlan({ plan: o.plan, date: o.date });
      if (a === 'del') { A.deleteOccurrence(o, false); toast('已刪除'); }
    };
    return 'keep';
  },
  'go-occ'(el) { const oi = findOcc(el.dataset.key); if (oi) { A.startFromOcc(oi.occ); toast('開始計時：' + oi.occ.plan.title); } },
  'ent'(el, ev) {
    const en = S.get('entries', el.dataset.id); if (!en) return;
    const d = ymd(new Date(en.start));
    const s = new Date(en.start), e = en.end ? new Date(en.end) : null;
    const t = (x) => x.getHours() + ':' + String(x.getMinutes()).padStart(2, '0');
    const p = S.get('plans', en.planId);
    const p2 = popover(ev.clientX, ev.clientY, `<div class="t">${esc(en.title || C.cat(en.catId).name)}</div>
      <div class="s">實際 ${t(s)}–${e ? t(e) : '計時中'} · ${dur(((en.end || Date.now()) - en.start) / 60000)}\n${p ? '對應計畫：' + esc(p.title) : '計畫外'}</div>
      ${!en.end ? `<button class="btn primary" data-a="stop">${I.stop} 停止計時</button>` : ''}
      <div class="row"><button class="btn sm grow" data-a="edit">編輯</button><button class="btn sm danger grow" data-a="del">刪除</button></div>`);
    p2.onclick = (ev2) => {
      const a = ev2.target.closest('[data-a]')?.dataset.a; if (!a) return;
      closeAll();
      if (a === 'stop') A.stopTimer();
      if (a === 'edit') F.editEntry({ entry: en, date: d });
      if (a === 'del') { S.remove('entries', en.id); toast('已刪除紀錄'); }
    };
    return 'keep';
  },
  'tl-empty'(el, ev, ctx) {
    const tl = el.closest('.tl');
    const h0 = Number(tl.dataset.h0), pxh = Number(tl.dataset.pxh);
    const rect = el.getBoundingClientRect();
    const m = h0 * 60 + ((ev.clientY - rect.top) / pxh) * 60;
    const snapped = Math.floor(m / 15) * 15;
    const date = ctx.date, isToday = date === ymd();
    const ghost = document.createElement('div');
    ghost.className = 'tl-ghost';
    ghost.style.top = ((snapped - h0 * 60) * pxh / 60) + 'px';
    ghost.style.height = (pxh) + 'px';
    el.appendChild(ghost);
    const p = popover(ev.clientX, ev.clientY, `<div class="t">${min2hm(snapped)} – ${min2hm(snapped + 60)}</div><div class="s">${isToday && snapped <= nowMin() + 15 && snapped + 60 >= nowMin() - 15 ? '現在附近的時段' : '這段還沒有東西'}</div>
      ${isToday ? `<button class="btn primary" data-a="now">${I.play} 從現在開始計時</button>` : ''}
      <button class="btn" data-a="plan">在這裡新增計畫</button>
      <button class="btn" data-a="log">補記這段實際時間</button>`, { });
    const cleanup = () => ghost.remove();
    document.getElementById('overlay').querySelector('[data-scrim]').addEventListener('mousedown', cleanup);
    p.onclick = (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
      cleanup(); closeAll();
      if (a === 'now') quickStart();
      if (a === 'plan') F.editPlan({ date, start: snapped, end: snapped + 60 });
      if (a === 'log') F.editEntry({ date, start: snapped, end: snapped + 60 });
    };
    return 'keep';
  },
  'stop'() { const e = A.stopTimer(); toast(e ? '已停止，記下 ' + dur((e.end - e.start) / 60000) : '少於 30 秒，沒有記錄'); },
  'todo-toggle'(el) { const t = S.get('todos', el.dataset.id); if (t) A.toggleTodo(t); },
  'todo-edit'(el) { F.editTodo(S.get('todos', el.dataset.id)); },
  'go-todo'(el) { const t = S.get('todos', el.dataset.id); if (t) { A.startFromTodo(t); toast('開始計時：' + t.title); } },
  'habit-toggle'(el) { const h = S.get('habits', el.dataset.id); if (h) A.toggleHabit(h, el.dataset.date); },
  'habit-edit'(el) { F.editHabit(S.get('habits', el.dataset.id)); },
  'go-habit'(el) { const h = S.get('habits', el.dataset.id); if (h) { A.startFromHabit(h); toast('開始計時：' + h.name); } },
  'add-menu'(el, ev, ctx) {
    const p = popover(ev.clientX, ev.clientY, `<div class="t">新增</div>
      <button class="btn" data-a="plan">計畫（排進時間軸）</button><button class="btn" data-a="todo">待辦事項</button>
      <button class="btn" data-a="log">補記實際時間</button><button class="btn" data-a="habit">習慣</button>`);
    p.onclick = (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
      closeAll();
      if (a === 'plan') F.editPlan({ date: ctx.date });
      if (a === 'todo') F.editTodo(null, { date: ctx.date === ymd() ? null : ctx.date });
      if (a === 'log') F.editEntry({ date: ctx.date, start: Math.max(0, Math.floor(nowMin() / 15) * 15 - 60), end: Math.floor(nowMin() / 15) * 15 });
      if (a === 'habit') F.editHabit();
    };
    return 'keep';
  }
};

export const enter = {
  'add-todo'(el) {
    const v = el.value.trim(); if (!v) return;
    S.put('todos', { title: v, catId: '', goalId: null, date: el.dataset.date === ymd() ? null : el.dataset.date, done: false });
    el.value = '';
  }
};
