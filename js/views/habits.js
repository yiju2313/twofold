// 習慣: monthly check-in grid, today's check-ins, planned vs actual minutes per session.
import * as S from '../store.js';
import * as C from '../calc.js';
import * as F from '../forms.js';
import { I } from '../ui.js';
import { esc, ymd, parseYmd, pad, monthDays, dur, diffLabel } from '../util.js';
import { goalsSeg } from './goals.js';

const soft = (c) => ({ '#2F7D7A': '#CFE6E5', '#3F6FD8': '#D6E1F8', '#A0662A': '#EFDCC6', '#6D5BB8': '#DDD6F1', '#B4669E': '#F0D5E7', '#2E9E5B': '#CBEBD7', '#C2410C': '#F8D5C0', '#B8941F': '#F1E4B5', '#8C918E': '#E2E3E0', '#1B2420': '#D5D8D6' }[c] || '#E4E1D8');

function cellStyle(k, color) {
  switch (k) {
    case 'done': return `background:${color}`;
    case 'partial': return `background:${soft(color)};border:2px solid ${color}`;
    case 'today': return `background:#fff;border:2px dashed ${color}`;
    case 'miss': return `background:#EEEBE3`;
    case 'future': return `background:#F7F6F2`;
    default: return `background:transparent;border:1px dashed #E4E1D8`;
  }
}

export function render(ctx) {
  const d = parseYmd(ctx.date);
  const y = d.getFullYear(), m = d.getMonth();
  const n = monthDays(y, m);
  const first = y + '-' + pad(m + 1) + '-01';
  const today = ymd();
  const hs = C.habits();
  const prev = ymd(new Date(y, m - 1, 1)), next = ymd(new Date(y, m + 1, 1));

  let totDone = 0, totSched = 0, totMin = 0, totPlan = 0, best = null;
  const rows = hs.map((h) => {
    const r = C.habitRange(h, first, n);
    totDone += r.done; totSched += r.sched; totMin += r.minSum; totPlan += (h.target || 0) * r.sched;
    const streak = C.habitStreak(h);
    if (!best || streak > best.streak) best = { h, streak };
    let cells = '';
    for (let i = 1; i <= n; i++) {
      const ds = y + '-' + pad(m + 1) + '-' + pad(i);
      const k = C.habitStatus(h, ds);
      cells += `<span title="${m + 1}/${i}" style="${cellStyle(k, h.color)}" ${ds <= today ? `data-act="habit-cell" data-id="${h.id}" data-date="${ds}"` : ''}></span>`;
    }
    const diff = r.avg !== null ? r.avg - (h.target || 0) : null;
    return { h, r, streak, cells, diff };
  });

  const todayRows = hs.filter((h) => C.habitScheduled(h, today));
  const doneToday = todayRows.filter((h) => C.habitStatus(h, today) === 'done').length;
  const maxMin = Math.max(1, ...rows.map((x) => Math.max(x.h.target || 0, x.r.avg || 0)));

  return `
  <div class="page-head">
    <div class="row"><button class="icon-btn bare" data-act="pick-date" data-date="${prev}" aria-label="上個月">${I.left}</button>
      <div><h1>習慣 · ${y}年${m + 1}月</h1><p class="sub">打勾之外，也看每次實際花了多久</p></div>
      <button class="icon-btn bare" data-act="pick-date" data-date="${next}" aria-label="下個月">${I.right}</button></div>
    <div class="row wrap">${goalsSeg('habits')}<button class="btn primary" data-act="habit-new">＋ 新增習慣</button><a class="icon-btn bare show-phone" href="#/settings" aria-label="設定">${I.gear}</a></div>
  </div>
  ${hs.length ? `
  <div class="kpis">
    <div class="kpi"><span class="k">今天</span><span class="v">${doneToday} / ${todayRows.length}</span><span class="s">${todayRows.length - doneToday ? '還有 ' + (todayRows.length - doneToday) + ' 個沒做' : '全部完成'}</span></div>
    <div class="kpi"><span class="k">本月完成率</span><span class="v" style="color:var(--accent)">${totSched ? Math.round(totDone / totSched * 100) + '%' : '—'}</span><span class="s">含時間不足的打勾</span></div>
    <div class="kpi"><span class="k">目前最長連續</span><span class="v">${best ? best.streak : 0} 天</span><span class="s">${best ? esc(best.h.name) : ''}</span></div>
    <div class="kpi"><span class="k">本月投入時間</span><span class="v">${dur(totMin)}</span><span class="s">預計 ${dur(totPlan)}</span></div>
  </div>
  <section class="card"><div class="card-head"><h2>本月打卡</h2>
    <div class="legend"><span><i style="width:13px;height:13px;border-radius:4px;background:#4A5550"></i>完成</span><span><i style="width:13px;height:13px;border-radius:4px;background:#E4E1D8;border:2px solid #4A5550"></i>時間不足</span><span><i style="width:13px;height:13px;border-radius:4px;background:#EEEBE3"></i>沒做</span></div></div>
    <div class="htable"><div style="min-width:640px">
      <div class="hrow head"><span>習慣</span><div class="hgrid" style="grid-template-columns:repeat(${n},minmax(0,1fr))">${Array.from({ length: n }, (_, i) => `<span style="aspect-ratio:auto;text-align:center;${i + 1 === d.getDate() && ctx.date.slice(0, 7) === today.slice(0, 7) ? 'color:var(--accent);font-weight:700' : ''}">${i === 0 || (i + 1) % 5 === 0 ? i + 1 : ''}</span>`).join('')}</div><span style="text-align:right">連續</span><span style="text-align:right">完成率</span><span style="text-align:right">每次 預計→實際</span></div>
      ${rows.map(({ h, r, streak, cells, diff }) => `<div class="hrow">
        <div class="row" style="min-width:0;cursor:pointer" data-act="habit-edit" data-id="${h.id}"><span class="dot" style="background:${h.color}"></span><div style="min-width:0"><div style="font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(h.name)}</div><div class="muted" style="font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(S.get('goals', h.goalId)?.name || '未連結目標')}</div></div></div>
        <div class="hgrid" style="grid-template-columns:repeat(${n},minmax(0,1fr))" role="img" aria-label="${esc(h.name)} ${m + 1}月 ${r.done}/${r.sched} 天">${cells}</div>
        <span class="num" style="text-align:right;font-weight:600">${streak} 天</span>
        <span class="num" style="text-align:right">${r.rate === null ? '—' : Math.round(r.rate * 100) + '%'}</span>
        <span class="num" style="text-align:right;font-size:13px;${diff !== null && diff < -2 ? 'color:var(--under);font-weight:600' : 'color:var(--ink2)'}">${h.target || 0}m → ${r.avg === null ? '—' : Math.round(r.avg) + 'm'}</span>
      </div>`).join('')}
    </div></div>
    <p class="muted" style="font-size:12px;margin-top:8px">點格子可以補打卡或取消。</p>
  </section>
  <div class="cols">
    <section class="card col-side" style="max-width:none;flex:1 1 320px"><div class="card-head"><h2>今天打卡 · ${today.slice(5).replace('-', '/')}</h2></div>
      <p class="muted" style="font-size:12px;margin-bottom:6px">直接勾掉，或按 ▶ 計時；計時到目標時間會自動打勾。</p>
      ${todayRows.map((h) => { const k = C.habitStatus(h, today), done = k === 'done', mins = C.habitMinutes(h, today);
        return `<div class="item ${done ? 'done' : ''}"><button class="check ${done ? 'on' : ''} ${k === 'partial' ? 'live' : ''}" data-act="habit-toggle" data-id="${h.id}" data-date="${today}" aria-label="打卡 ${esc(h.name)}"><span style="${done ? 'background:' + h.color + ';border-color:' + h.color : 'border-color:' + h.color}">${done ? I.check : ''}</span></button>
        <div class="body" data-act="habit-edit" data-id="${h.id}"><span class="name">${esc(h.name)}</span><span class="meta">目標 ${h.target || 0} 分鐘${mins ? ' · 已 ' + Math.round(mins) + ' 分鐘' : ''} · 連續 ${C.habitStreak(h)} 天</span></div>
        ${!done ? `<button class="play-btn" data-act="go-habit" data-id="${h.id}" aria-label="開始計時 ${esc(h.name)}">${I.play}</button>` : ''}</div>`; }).join('') || '<p class="empty">今天沒有排定的習慣。</p>'}
    </section>
    <section class="card col-main"><div class="card-head"><h2>每次時長：預計 vs 實際平均</h2><div class="legend"><span><i class="lg-plan"></i>預計</span><span><i class="lg-act"></i>實際</span></div></div>
      ${rows.map(({ h, r, diff }) => `<div style="display:grid;grid-template-columns:80px minmax(0,1fr) 56px;gap:12px;align-items:center;padding:6px 0">
        <span style="font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(h.name)}</span>
        <div style="display:flex;flex-direction:column;gap:4px"><div class="bar"><div class="plan" style="width:${(h.target || 0) / maxMin * 100}%;border-color:${h.color}"></div></div><div class="bar"><div style="width:${(r.avg || 0) / maxMin * 100}%;background:${h.color}"></div></div></div>
        ${diff === null ? '<span class="muted" style="font-size:12px;text-align:center">—</span>' : `<span class="chip ${diff > 2 ? 'over' : diff < -2 ? 'under' : 'ok'}" style="text-align:center">${diffLabel(diff)}</span>`}
      </div>`).join('')}
    </section>
  </div>` : `<section class="card"><p class="empty">還沒有習慣。<br>例如每天背單字 20 分鐘、Duolingo 15 分鐘。</p><div class="row" style="justify-content:center"><button class="btn primary" data-act="habit-new">＋ 新增習慣</button></div></section>`}`;
}

export const acts = {
  'habit-new'() { F.editHabit(); },
  'habit-cell'(el) {
    const id = el.dataset.id + '|' + el.dataset.date;
    const cur = S.get('checks', id);
    S.put('checks', { id, done: !cur?.done });
  }
};
