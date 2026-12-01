// Carry-over: the first time the app opens on a new day, offer to move yesterday's unfinished
// one-off plans and to-dos to today. Repeating plans (classes etc.) are left alone — they come back anyway.
// The original plan stays where it was, so 洞察 still shows it as missed; today gets a copy.
import * as S from './store.js';
import * as C from './calc.js';
import { modal, closeAll, toast } from './ui.js';
import { esc, ymd, addDays, fmtDate } from './util.js';

const MAX_BACK = 7;

function candidates(today) {
  const m = S.meta();
  // Start from the day after we last asked (shared across devices through sync), at most a week back.
  let from = m.carryAsked ? addDays(m.carryAsked, 1) : addDays(today, -1);
  if (from < addDays(today, -MAX_BACK)) from = addDays(today, -MAX_BACK);
  // Already carried (maybe on another device before this one synced) → don't offer again.
  const carried = new Set([...S.all('plans'), ...S.all('todos')].map((p) => p.carriedFrom).filter(Boolean));
  const plans = [];
  for (let d = from; d < today; d = addDays(d, 1)) {
    C.dayStats(d).occInfo.forEach((oi) => {
      const p = oi.occ.plan;
      if (p.rep || oi.mine.length || carried.has(oi.occ.key)) return;
      plans.push({ kind: 'plan', key: oi.occ.key, date: d, plan: p });
    });
  }
  const todos = S.all('todos').filter((t) => !t.done && t.date && t.date < today && t.date >= addDays(today, -30))
    .map((t) => ({ kind: 'todo', key: 't:' + t.id, date: t.date, todo: t }));
  return { from, items: [...plans, ...todos] };
}

let asking = false;
export function check() {
  const today = ymd();
  if (asking || S.meta().carryAsked === addDays(today, -1) || S.meta().carryAsked >= today) return;
  if (document.getElementById('overlay')?.firstChild) return; // something else is open; try later
  const { from, items } = candidates(today);
  if (!items.length) { S.setMeta({ carryAsked: addDays(today, -1) }); return; }
  asking = true;
  const one = from === addDays(today, -1);
  const label = (it) => it.kind === 'plan'
    ? `${it.plan.start}–${it.plan.end}${one ? '' : ' · ' + fmtDate(it.date, false)}`
    : '待辦' + (one ? '' : ' · ' + fmtDate(it.date, false));
  const choices = (it) => it.kind === 'plan'
    ? [['today', '今天同時段'], ['todo', '放進待辦'], ['skip', '不要了']]
    : [['today', '移到今天'], ['anytime', '改成隨時'], ['skip', '不要了']];
  const box = modal(`<form><h2>${one ? '昨天' : '前幾天'}還沒完成的事</h2>
    <p class="muted" style="font-size:13px;margin:0">要不要加進今天？原本的計畫會留著，洞察裡仍算「沒做」。</p>
    <div style="display:flex;flex-direction:column">
      ${items.map((it, i) => {
        const t = it.kind === 'plan' ? it.plan : it.todo;
        const c = C.cat(t.catId);
        return `<div class="item" style="flex-wrap:wrap;gap:6px 10px;padding:8px 0">
          <span class="dot" style="background:${c.color}"></span>
          <div class="grow" style="min-width:140px"><div class="name" style="font-size:14px;font-weight:600">${esc(t.title)}</div><div class="meta">${esc(label(it))}</div></div>
          <div class="seg carry-seg" role="group" aria-label="${esc(t.title)} 要怎麼處理" data-i="${i}">${choices(it).map(([v, l], j) => `<button type="button" data-v="${v}" class="${j === 0 ? 'on' : ''}" aria-pressed="${j === 0}">${l}</button>`).join('')}</div>
        </div>`;
      }).join('')}
    </div>
    <div class="modal-actions"><button type="button" class="btn left" data-skipall>全部不要</button><button type="submit" class="btn primary">確定</button></div></form>`,
  { onClose: () => { asking = false; S.setMeta({ carryAsked: addDays(today, -1) }); } });
  box.classList.add('carry-modal');
  box.querySelectorAll('.carry-seg').forEach((g) => g.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]'); if (!b) return;
    g.querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
  }));
  box.querySelector('[data-skipall]').onclick = () => closeAll();
  box.querySelector('form').onsubmit = (e) => {
    e.preventDefault();
    let moved = 0;
    items.forEach((it, i) => {
      const v = box.querySelector(`.carry-seg[data-i="${i}"] button.on`)?.dataset.v || 'skip';
      if (it.kind === 'plan') {
        const p = it.plan;
        if (v === 'today') {
          S.put('plans', { title: p.title, catId: p.catId, goalId: p.goalId || null, date: today, start: p.start, end: p.end, rep: null, until: null, skip: [], carriedFrom: it.key });
          moved++;
        } else if (v === 'todo') {
          S.put('todos', { title: p.title, catId: p.catId, goalId: p.goalId || null, date: today, done: false, carriedFrom: it.key });
          moved++;
        }
      } else if (v === 'today') { S.patch('todos', it.todo.id, { date: today }); moved++; }
      else if (v === 'anytime') { S.patch('todos', it.todo.id, { date: null }); moved++; }
    });
    closeAll();
    if (moved) toast('已加進今天 ' + moved + ' 項');
  };
}
