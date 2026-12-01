// 日曆: week (plan left half / actual right half per day) and month overview.
import * as C from '../calc.js';
import { tone } from '../store.js';
import { I } from '../ui.js';
import { esc, ymd, addDays, startOfWeek, parseYmd, WD, pad, monthDays, dur, fmtDate } from '../util.js';

let mode = 'week';

function weekHTML(date) {
  const ws = startOfWeek(date), today = ymd();
  const H0 = 6, H1 = 24, PXH = 40, PX = PXH / 60;
  const y = (m) => (m - H0 * 60) * PX;
  let head = '<div class="wk"><div style="width:44px;flex:none"></div>';
  let body = `<div class="wk"><div style="width:44px;flex:none;position:relative;height:${(H1 - H0) * PXH}px">`;
  for (let h = H0; h <= H1; h += 1) body += `<span class="muted num" style="position:absolute;right:8px;top:${y(h * 60) - 7}px;font-size:11px">${pad(h)}</span>`;
  body += '</div>';
  for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i);
    const st = C.dayStats(d);
    const isT = d === today;
    head += `<div class="wk-head ${isT ? 'today' : ''}" style="flex:1;min-width:0" data-act="open-day" data-date="${d}" role="button" tabindex="0"><span class="muted" style="font-size:12px">週${WD[parseYmd(d).getDay()]}</span><span class="n">${parseYmd(d).getDate()}</span><span class="muted num" style="font-size:11px;white-space:nowrap">${st.planned || st.actual ? '計 ' + dur(st.planned) + ' · 實 ' + dur(st.actual) : '—'}</span></div>`;
    body += `<div class="wk-col ${isT ? 'today' : ''}" style="height:${(H1 - H0) * PXH}px" data-act="open-day" data-date="${d}" data-drag data-h0="${H0}" data-pxh="${PXH}" data-split="0.5">`;
    for (let h = H0; h <= H1; h++) body += `<div class="tl-hour" style="top:${y(h * 60)}px"></div>`;
    st.occs.forEach((o) => {
      const t = tone(C.cat(o.plan.catId).color);
      body += `<div class="wk-blk" style="left:3px;width:calc(50% - 4px);top:${y(o.s)}px;height:${Math.max((o.e - o.s) * PX - 2, 12)}px;border:1.5px dashed ${t.bd};background:#fff;color:${t.fg}">${esc(o.plan.title)}</div>`;
    });
    st.ents.forEach((en) => {
      const t = tone(C.cat(en.entry.catId).color);
      const un = st.unplannedList.includes(en);
      body += `<div class="wk-blk" style="left:calc(50% + 1px);right:3px;top:${y(en.s)}px;height:${Math.max((en.e - en.s) * PX - 2, 10)}px;background:${t.bg};color:${t.fg};${un ? 'outline:1.5px solid ' + t.bd + ';outline-offset:-1.5px' : ''}">${esc(en.entry.title || '')}</div>`;
    });
    if (isT) { const n = new Date(); body += `<div class="tl-now" style="top:${y(n.getHours() * 60 + n.getMinutes())}px"></div>`; }
    body += '</div>';
  }
  return `<section class="card" style="overflow-x:auto;padding:12px">${head}</div><div class="tl-scroll" data-wkscroll style="max-height:calc(100dvh - 300px);min-width:760px">${body}</div></div></section>
    <div class="legend"><span><i class="lg-plan"></i>左半：計畫</span><span><i class="lg-act"></i>右半：實際</span><span>拖曳左半新增計畫、右半補記實際（手機：按住再拖）</span><span>點一下打開那天的時間軸</span></div>`;
}

function monthHTML(date) {
  const d = parseYmd(date), y = d.getFullYear(), m = d.getMonth();
  const first = y + '-' + pad(m + 1) + '-01';
  const start = startOfWeek(first), today = ymd();
  const n = monthDays(y, m);
  const cells = [];
  let maxMin = 60;
  const total = Math.ceil((new Date(y, m, 1).getDay() + 6) % 7 + n) > 35 ? 42 : 35;
  for (let i = 0; i < total; i++) {
    const ds = addDays(start, i);
    const st = C.dayStats(ds);
    maxMin = Math.max(maxMin, st.planned, st.actual);
    cells.push({ ds, st });
  }
  let h = `<section class="card" style="padding:12px"><div class="mgrid" style="margin-bottom:6px">${['一', '二', '三', '四', '五', '六', '日'].map((w) => `<span class="muted" style="text-align:center;font-size:12px">${w}</span>`).join('')}</div><div class="mgrid">`;
  cells.forEach(({ ds, st }) => {
    const out = ds.slice(0, 7) !== first.slice(0, 7);
    const has = st.planned || st.actual;
    h += `<button type="button" class="mcell ${out ? 'out' : ''} ${ds === today ? 'today' : ''}" data-act="open-day" data-date="${ds}" aria-label="${fmtDate(ds)}">
      <span class="n" style="${ds === today ? 'color:var(--accent)' : ''}">${parseYmd(ds).getDate()}</span>
      ${has ? `<span style="display:flex;flex-direction:column;gap:2px;width:100%"><span style="height:4px;border:1px dashed #6F7672;border-radius:2px;width:${st.planned / maxMin * 100}%;${st.planned ? '' : 'opacity:0'}"></span><span style="height:5px;border-radius:2px;background:var(--accent);width:${st.actual / maxMin * 100}%"></span></span>
      <span class="num" style="font-size:10px;color:var(--muted)">${dur(st.actual)}${st.accuracy !== null ? ' · ' + Math.round(st.accuracy * 100) + '%' : ''}</span>` : ''}
    </button>`;
  });
  h += `</div><div class="legend" style="margin-top:10px;justify-content:center"><span><i style="width:14px;height:4px;border:1px dashed #6F7672;border-radius:2px"></i>計畫時數</span><span><i style="width:14px;height:5px;background:var(--accent);border-radius:2px"></i>實際時數</span><span>% = 計畫準確度</span></div></section>`;
  return h;
}

export function render(ctx) {
  const d = parseYmd(ctx.date);
  const ws = startOfWeek(ctx.date);
  const title = mode === 'week' ? `${fmtDate(ws, false)} – ${fmtDate(addDays(ws, 6), false)}` : `${d.getFullYear()}年${d.getMonth() + 1}月`;
  const prev = mode === 'week' ? addDays(ctx.date, -7) : ymd(new Date(d.getFullYear(), d.getMonth() - 1, 1));
  const next = mode === 'week' ? addDays(ctx.date, 7) : ymd(new Date(d.getFullYear(), d.getMonth() + 1, 1));
  return `<div class="page-head">
    <div class="row"><button class="icon-btn bare" data-act="pick-date" data-date="${prev}" aria-label="上一頁">${I.left}</button><h1 style="font-size:24px">${title}</h1><button class="icon-btn bare" data-act="pick-date" data-date="${next}" aria-label="下一頁">${I.right}</button></div>
    <div class="row"><div class="seg" role="group" aria-label="範圍"><button data-act="cal-mode" data-m="week" class="${mode === 'week' ? 'on' : ''}">週</button><button data-act="cal-mode" data-m="month" class="${mode === 'month' ? 'on' : ''}">月</button></div>
    <button class="btn sm" data-act="pick-date" data-date="${ymd()}">今天</button><a class="icon-btn bare show-phone" href="#/settings" aria-label="設定">${I.gear}</a></div>
  </div>${mode === 'week' ? weekHTML(ctx.date) : monthHTML(ctx.date)}`;
}

let scrolled = false;
export function afterRender(ctx, root) {
  const sc = root.querySelector('[data-wkscroll]');
  if (sc && !scrolled) { sc.scrollTop = 40 * 1.5; scrolled = true; }
}

export const acts = {
  'cal-mode'(el) { mode = el.dataset.m; },
  'open-day'(el, ev, ctx) { ctx.setDate(el.dataset.date); location.hash = '#/today'; }
};
