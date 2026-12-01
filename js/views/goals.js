// 目標: goals with their habits / plans / to-dos, weekly planned vs actual time.
import * as S from '../store.js';
import * as C from '../calc.js';
import * as A from '../actions.js';
import * as F from '../forms.js';
import { I, toast } from '../ui.js';
import { esc, ymd, addDays, startOfWeek, fmtDate, WD, parseYmd, dur, daysBetween } from '../util.js';
import { tone } from '../store.js';

export function goalsSeg(on) {
  return `<div class="seg" role="group" aria-label="切換"><a href="#/goals" class="${on === 'goals' ? 'on' : ''}">目標</a><a href="#/habits" class="${on === 'habits' ? 'on' : ''}">習慣</a></div>`;
}

function dotStyle(kind, color) {
  switch (kind) {
    case 'done': return `background:${color};color:#fff`;
    case 'partial': return `background:#fff;border:3px solid ${color};color:${color}`;
    case 'today': return `background:#fff;border:1.5px solid ${color};color:${color}`;
    case 'future': return `background:#EEEBE3;color:#4A5550`;
    case 'miss': return `background:#F5F3EE;color:#A9B0AC;border:1px dashed #D9D5CA`;
    default: return `background:transparent;color:#C9CCC9`;
  }
}

function habitDots(h, ws) {
  let s = '';
  for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i);
    const k = C.habitStatus(h, d);
    s += `<span title="${fmtDate(d)} ${k}" style="${dotStyle(k, h.color)}">${WD[parseYmd(d).getDay()]}</span>`;
  }
  return `<div class="dots7" role="img" aria-label="${esc(h.name)} 本週">${s}</div>`;
}

function planDots(p, ws, color) {
  let s = '', n = 0, done = 0;
  const today = ymd();
  for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i);
    let k = 'off';
    if (C.planOccursOn(p, d)) {
      n++;
      const has = C.entriesOn(d).some((en) => en.entry.planId === p.id);
      if (has) { k = 'done'; done++; }
      else k = d > today ? 'future' : d === today ? 'today' : 'miss';
    }
    s += `<span style="${dotStyle(k, color)}">${WD[parseYmd(d).getDay()]}</span>`;
  }
  return { html: `<div class="dots7" role="img" aria-label="${esc(p.title)} 本週 ${done}/${n}">${s}</div>`, n, done };
}

function goalCard(g, ws) {
  const w = C.goalWeek(g, ws);
  const t = tone(g.color);
  const max = Math.max(w.planned, w.actual, 1);
  const left = g.deadline ? daysBetween(ymd(), g.deadline) : null;
  let rows = '';
  w.hs.forEach((h) => {
    const r = C.habitRange(h, ws, 7);
    rows += `<div class="item" style="flex-wrap:wrap;gap:8px 14px">
      <div class="body" data-act="habit-edit" data-id="${h.id}" style="flex:1 1 160px"><span class="name">${esc(h.name)}</span><span class="meta">習慣 · 每次 ${h.target || 0} 分鐘${h.days?.length ? ' · 每週 ' + h.days.length + ' 天' : ' · 每天'}</span></div>
      ${habitDots(h, ws)}<span class="num muted" style="width:52px;text-align:right;font-size:13px">${r.done}/${r.sched || 0}</span></div>`;
  });
  w.ps.forEach((p) => {
    const pd = planDots(p, ws, g.color);
    if (!pd.n) return;
    rows += `<div class="item" style="flex-wrap:wrap;gap:8px 14px">
      <div class="body" data-act="plan-edit" data-id="${p.id}" style="flex:1 1 160px"><span class="name">${esc(p.title)}</span><span class="meta">計畫 · ${p.start}–${p.end}${p.rep ? ' · 重複' : ''}</span></div>
      ${pd.html}<span class="num muted" style="width:52px;text-align:right;font-size:13px">${pd.done}/${pd.n}</span></div>`;
  });
  w.ts.filter((x) => !x.done || (x.doneAt && x.doneAt >= parseYmd(ws).getTime())).forEach((x) => {
    rows += `<div class="item ${x.done ? 'done' : ''}"><button class="check ${x.done ? 'on' : ''}" data-act="todo-toggle" data-id="${x.id}" aria-label="完成 ${esc(x.title)}"><span>${x.done ? I.check : ''}</span></button>
      <div class="body" data-act="todo-edit" data-id="${x.id}"><span class="name">${esc(x.title)}</span><span class="meta">待辦 · ${x.date ? fmtDate(x.date) : '隨時'}</span></div>
      ${!x.done ? `<button class="play-btn" data-act="go-todo" data-id="${x.id}" aria-label="開始計時 ${esc(x.title)}">${I.play}</button>` : ''}</div>`;
  });
  if (!rows) rows = `<p class="empty" style="padding:12px 0">還沒有連結任何習慣、計畫或待辦。</p>`;
  return `<section class="card" aria-label="${esc(g.name)}" style="display:flex;flex-direction:column;gap:14px">
    <div class="row" style="gap:14px">
      <span class="goal-icon" style="background:${t.bg};color:${g.color}">${I.flag}</span>
      <div class="grow" data-act="goal-edit" data-id="${g.id}" style="cursor:pointer"><h2 style="font-size:18px;font-weight:700">${esc(g.name)}</h2><span class="muted" style="font-size:13px">${esc(g.note || '')}${g.deadline ? (g.note ? ' · ' : '') + '到 ' + fmtDate(g.deadline, false) + (left !== null ? (left >= 0 ? `（剩 ${left} 天）` : '（已過期）') : '') : ''}</span></div>
      <span class="num" style="font-size:14px;font-weight:700;padding:6px 12px;border-radius:20px;background:var(--bg)">${w.doneCount} / ${w.totalCount}</span>
    </div>
    <div style="background:#F7F6F2;border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:6px">
      <div class="row wrap" style="justify-content:space-between;font-size:13px;color:var(--ink2)"><span>本週時間 預計 <b style="color:var(--ink)">${dur(w.planned)}</b> · 實際 <b style="color:var(--ink)">${dur(w.actual)}</b></span>
        <span style="font-size:12px;font-weight:600;color:${w.actual ? g.color : 'var(--muted)'}">${w.planned ? Math.round(w.actual / w.planned * 100) + '%' : ''}</span></div>
      <div class="bar" style="background:#fff"><div class="plan" style="width:${w.planned / max * 100}%;border-color:${g.color}"></div></div>
      <div class="bar" style="background:#fff"><div style="width:${w.actual / max * 100}%;background:${g.color}"></div></div>
    </div>
    <div>${rows}</div>
    <div class="row wrap"><button class="btn sm ghost" data-act="goal-add-habit" data-id="${g.id}">＋ 習慣</button><button class="btn sm ghost" data-act="goal-add-plan" data-id="${g.id}">＋ 計畫</button><button class="btn sm ghost" data-act="goal-add-todo" data-id="${g.id}">＋ 待辦</button></div>
  </section>`;
}

export function render(ctx) {
  const ws = startOfWeek(ctx.date);
  const gs = C.goals();
  const today = ymd();
  const unlinked = C.habits().filter((h) => !h.goalId || !S.get('goals', h.goalId));
  const todayH = C.habits().filter((h) => C.habitScheduled(h, today));
  const doneH = todayH.filter((h) => C.habitStatus(h, today) === 'done').length;
  const d1 = parseYmd(ws);
  const weekNo = Math.ceil((d1.getDate()) / 7);
  return `
  <div class="page-head">
    <div class="row"><button class="icon-btn bare" data-act="pick-date" data-date="${addDays(ws, -7)}" aria-label="上一週">${I.left}</button>
      <div><h1>目標 · ${d1.getMonth() + 1}月 第${weekNo}週</h1><p class="sub">${fmtDate(ws, false)} – ${fmtDate(addDays(ws, 6), false)}</p></div>
      <button class="icon-btn bare" data-act="pick-date" data-date="${addDays(ws, 7)}" aria-label="下一週">${I.right}</button></div>
    <div class="row wrap">${goalsSeg('goals')}<button class="btn primary" data-act="goal-new">＋ 新增目標</button><a class="icon-btn bare show-phone" href="#/settings" aria-label="設定">${I.gear}</a></div>
  </div>
  <div class="cols">
    <div class="col-main">
      ${gs.map((g) => goalCard(g, ws)).join('') || `<section class="card"><p class="empty">還沒有目標。<br>建立一個目標，再把習慣、計畫連上去，就能看到每週投入了多少時間。</p><div class="row" style="justify-content:center"><button class="btn primary" data-act="goal-new">＋ 新增目標</button></div></section>`}
      ${unlinked.length ? `<section class="card" style="background:#FBFAF7;border:1.5px dashed #D9D5CA"><div class="card-head"><h2>未連結目標的習慣</h2></div>
        ${unlinked.map((h) => `<div class="item" style="flex-wrap:wrap;gap:8px 14px"><div class="body" data-act="habit-edit" data-id="${h.id}" style="flex:1 1 160px"><span class="name">${esc(h.name)}</span><span class="meta">點一下可連結到目標</span></div>${habitDots(h, ws)}</div>`).join('')}</section>` : ''}
    </div>
    <div class="col-side">
      <section class="card"><div class="card-head"><h2>今日實踐 · ${fmtDate(today, false)}</h2><span style="font-size:20px;font-weight:700;color:var(--accent)">${todayH.length ? Math.round(doneH / todayH.length * 100) : 0}%</span></div>
        <p class="muted" style="font-size:12px;margin-bottom:6px">按 ▶ 開始做，時間會同時記進「實際」和對應的目標。</p>
        ${todayH.map((h) => {
          const k = C.habitStatus(h, today), done = k === 'done';
          const g = S.get('goals', h.goalId);
          return `<div class="item ${done ? 'done' : ''}"><button class="check ${done ? 'on' : ''} ${k === 'partial' ? 'live' : ''}" data-act="habit-toggle" data-id="${h.id}" data-date="${today}" aria-label="打卡 ${esc(h.name)}"><span style="${done ? 'background:' + h.color + ';border-color:' + h.color : 'border-color:' + h.color}">${done ? I.check : ''}</span></button>
            <div class="body" data-act="habit-edit" data-id="${h.id}"><span class="name">${esc(h.name)}</span><span class="meta">${g ? esc(g.name) : '未連結目標'} · ${h.target || 0} 分鐘</span></div>
            ${!done ? `<button class="play-btn" data-act="go-habit" data-id="${h.id}" aria-label="開始計時 ${esc(h.name)}">${I.play}</button>` : ''}</div>`;
        }).join('') || '<p class="empty">今天沒有要做的習慣。</p>'}
      </section>
      ${gs.length ? `<section class="card"><div class="card-head"><h2>本週投入：預計 → 實際</h2></div>
        ${gs.map((g) => { const w = C.goalWeek(g, ws); return `<div class="row" style="font-size:13px;padding:6px 0"><span class="dot" style="background:${g.color}"></span><span class="grow">${esc(g.name)}</span><span class="num muted">${dur(w.planned)} → ${dur(w.actual)}</span></div>`; }).join('')}
        <a href="#/insights" style="font-size:13px;font-weight:600;text-decoration:none;display:inline-block;margin-top:8px">看完整洞察 →</a></section>` : ''}
    </div>
  </div>`;
}

export const acts = {
  'goal-new'() { F.editGoal(); },
  'goal-edit'(el) { F.editGoal(S.get('goals', el.dataset.id)); },
  'goal-add-habit'(el) { F.editHabit(null, { goalId: el.dataset.id, color: S.get('goals', el.dataset.id)?.color }); },
  'goal-add-plan'(el) { F.editPlan({ plan: null }); setTimeout(() => { const s = document.querySelector('#f-g'); if (s) s.value = el.dataset.id; }, 0); },
  'goal-add-todo'(el) { F.editTodo(null, { goalId: el.dataset.id }); },
  'plan-edit'(el) { F.editPlan({ plan: S.get('plans', el.dataset.id) }); }
};
