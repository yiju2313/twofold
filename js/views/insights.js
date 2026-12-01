// 洞察: plan vs actual by category, where the day drifted, accuracy trend.
import * as C from '../calc.js';
import * as S from '../store.js';
import { I } from '../ui.js';
import { esc, ymd, addDays, startOfWeek, parseYmd, pad, monthDays, dur, diffLabel, fmtDate, WD, min2hm } from '../util.js';

let range = 'day';

// 復盤: why the day drifted, and what to change. One review per day / week / month.
const REASONS = ['估太少', '估太多', '臨時插進來', '分心拖延', '太累', '計畫不實際', '其他'];
const devKey = (dv) => dv.kind + '|' + Math.round(dv.at) + '|' + dv.title;
const reviewId = (from) => (range === 'day' ? 'd:' : range === 'week' ? 'w:' : 'm:') + (range === 'month' ? from.slice(0, 7) : from);
function review(id) { return S.get('reviews', id) || { id }; }

function period(date) {
  const d = parseYmd(date);
  if (range === 'day') return { from: date, days: 1, label: fmtDate(date), prev: addDays(date, -1), next: addDays(date, 1) };
  if (range === 'week') { const ws = startOfWeek(date); return { from: ws, days: 7, label: fmtDate(ws, false) + ' – ' + fmtDate(addDays(ws, 6), false), prev: addDays(ws, -7), next: addDays(ws, 7) }; }
  const first = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-01';
  return { from: first, days: monthDays(d.getFullYear(), d.getMonth()), label: d.getFullYear() + '年' + (d.getMonth() + 1) + '月', prev: ymd(new Date(d.getFullYear(), d.getMonth() - 1, 1)), next: ymd(new Date(d.getFullYear(), d.getMonth() + 1, 1)) };
}

export function render(ctx) {
  const p = period(ctx.date);
  const rs = C.rangeStats(p.from, p.days);
  const acc = rs.accuracy === null ? '—' : Math.round(rs.accuracy * 100) + '%';
  const nPlans = rs.days.reduce((t, d) => t + d.occs.length, 0);
  const nUn = rs.days.reduce((t, d) => t + d.unplannedList.length, 0);

  // categories
  const cats = Object.entries(rs.byCat).map(([id, v]) => ({ c: C.cat(id), ...v })).sort((a, b) => Math.max(b.p, b.a) - Math.max(a.p, a.a));
  const max = Math.max(1, ...cats.map((x) => Math.max(x.p, x.a)));
  const catRows = cats.map((x) => {
    const d = x.a - x.p, big = Math.abs(d) >= Math.max(5, x.p * 0.1);
    return `<div style="display:grid;grid-template-columns:minmax(90px,130px) minmax(0,1fr) auto;gap:14px;align-items:center;padding:6px 0">
      <span class="row" style="min-width:0"><span class="dot" style="background:${x.c.color}"></span><span style="font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(x.c.name)}</span></span>
      <div style="display:flex;flex-direction:column;gap:5px"><div class="bar"><div class="plan" style="width:${x.p / max * 100}%;border-color:${x.c.color}"></div></div><div class="bar"><div style="width:${x.a / max * 100}%;background:${x.c.color}"></div></div></div>
      <span class="row" style="justify-content:flex-end"><span class="num muted" style="font-size:12px;white-space:nowrap">${dur(x.p)} → ${dur(x.a)}</span><span class="chip ${!big ? 'ok' : d > 0 ? 'over' : 'under'}" style="min-width:46px;text-align:center">${diffLabel(d)}</span></span>
    </div>`;
  }).join('') || '<p class="empty">這段期間還沒有計畫或紀錄。</p>';

  // deviations
  let devHTML = '';
  if (range === 'day') {
    const devs = rs.days[0].devs;
    const rv = review('d:' + p.from);
    devHTML = devs.map((dv) => {
      const k = devKey(dv), cur = rv.reasons?.[k];
      return `<div class="item" style="align-items:flex-start;padding:8px 0"><span class="num muted" style="width:44px;flex:none;font-size:12px;padding-top:2px">${min2hm(dv.at)}</span><div class="grow"><div style="font-size:14px;font-weight:600">${esc(dv.title)}</div><div class="muted" style="font-size:13px">${esc(dv.note)}</div>
        <div class="reason-chips" role="group" aria-label="原因">${REASONS.map((r) => `<button type="button" class="${cur === r ? 'on' : ''}" aria-pressed="${cur === r}" data-act="rev-reason" data-date="${p.from}" data-k="${esc(k)}" data-r="${r}">${r}</button>`).join('')}</div></div></div>`;
    }).join('') || '<p class="empty">目前都照計畫走。</p>';
  } else {
    const ranked = rs.days.filter((d) => d.accuracy !== null).sort((a, b) => a.accuracy - b.accuracy).slice(0, 5);
    devHTML = ranked.map((d) => `<div class="item" data-act="open-day" data-date="${d.date}" style="cursor:pointer"><span class="grow"><span style="font-size:14px;font-weight:600">${fmtDate(d.date)}</span><br><span class="muted" style="font-size:12px">計畫 ${dur(d.planned)} · 實際 ${dur(d.actual)} · 計畫外 ${dur(d.unplanned)}</span></span><span class="chip ${d.accuracy < 0.6 ? 'over' : d.accuracy < 0.85 ? 'under' : 'ok'}">${Math.round(d.accuracy * 100)}%</span></div>`).join('') || '<p class="empty">還沒有可以比較的日子。</p>';
  }

  // strip (day)
  let strip = '';
  if (range === 'day') {
    const st = rs.days[0];
    const seg = (s, e, color, plan) => `<div style="position:absolute;top:3px;bottom:3px;left:${(s - 420) / 1020 * 100}%;width:calc(${(e - s) / 1020 * 100}% - 2px);border-radius:4px;${plan ? 'border:1.5px dashed ' + color + ';background:#fff' : 'background:' + color}"></div>`;
    strip = `<section class="card"><div class="card-head"><h2>時段對照 7:00 – 24:00</h2></div>
      <div style="display:grid;grid-template-columns:40px minmax(0,1fr);gap:10px 12px;align-items:center">
        <span class="muted" style="font-size:13px">計畫</span><div style="position:relative;height:26px;background:var(--bg);border-radius:6px">${st.occs.map((o) => seg(Math.max(o.s, 420), o.e, C.cat(o.plan.catId).color, true)).join('')}</div>
        <span class="muted" style="font-size:13px">實際</span><div style="position:relative;height:26px;background:var(--bg);border-radius:6px">${st.ents.filter((e) => e.e > 420).map((e) => seg(Math.max(e.s, 420), e.e, C.cat(e.entry.catId).color)).join('')}</div>
        <span></span><div class="row num muted" style="justify-content:space-between;font-size:11px"><span>07</span><span>10</span><span>13</span><span>16</span><span>19</span><span>22</span><span>24</span></div>
      </div></section>`;
  }

  // trend
  const tFrom = range === 'month' ? p.from : addDays(range === 'week' ? p.from : ctx.date, range === 'week' ? 0 : -6);
  const tDays = range === 'month' ? p.days : 7;
  const tr = [];
  for (let i = 0; i < tDays; i++) { const d = addDays(tFrom, i); tr.push({ d, st: C.dayStats(d) }); }
  const withAcc = tr.filter((x) => x.st.accuracy !== null);
  const trend = `<section class="card"><div class="card-head"><h2>準確度趨勢</h2><span class="muted" style="font-size:12px">${withAcc.length < 3 ? '再多記錄幾天，趨勢會更清楚' : '平均 ' + Math.round(withAcc.reduce((t, x) => t + x.st.accuracy, 0) / withAcc.length * 100) + '%'}</span></div>
    <div style="display:flex;align-items:flex-end;gap:${tDays > 7 ? 3 : 10}px;height:110px;padding-top:10px">
      ${tr.map((x) => { const a = x.st.accuracy; return `<button type="button" data-act="open-day" data-date="${x.d}" title="${fmtDate(x.d)} ${a === null ? '無資料' : Math.round(a * 100) + '%'}" style="flex:1;min-width:0;height:100%;border:none;background:transparent;padding:0;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:4px"><span class="num" style="font-size:10px;color:var(--muted)">${a === null || tDays > 7 ? '' : Math.round(a * 100)}</span><span style="width:100%;max-width:26px;border-radius:5px;height:${a === null ? 6 : Math.max(6, a * 70)}px;background:${a === null ? '#EEEBE3' : x.d === ymd() ? 'var(--accent)' : '#6E9C88'}"></span><span style="font-size:10px;color:var(--muted)">${tDays > 7 ? (parseYmd(x.d).getDate() % 5 === 0 || parseYmd(x.d).getDate() === 1 ? parseYmd(x.d).getDate() : '') : WD[parseYmd(x.d).getDay()]}</span></button>`; }).join('')}
    </div></section>`;

  return `<div class="page-head">
    <div class="row"><button class="icon-btn bare" data-act="pick-date" data-date="${p.prev}" aria-label="上一段">${I.left}</button><div><h1>洞察</h1><p class="sub">${p.label} · 計畫與實際的差距</p></div><button class="icon-btn bare" data-act="pick-date" data-date="${p.next}" aria-label="下一段">${I.right}</button></div>
    <div class="row"><div class="seg" role="group" aria-label="期間">${['day', 'week', 'month'].map((r, i) => `<button data-act="ins-range" data-r="${r}" class="${range === r ? 'on' : ''}">${['天', '週', '月'][i]}</button>`).join('')}</div><a class="icon-btn bare show-phone" href="#/settings" aria-label="設定">${I.gear}</a></div>
  </div>
  <div class="kpis">
    <div class="kpi"><span class="k">計畫時間</span><span class="v">${dur(rs.planned)}</span><span class="s">${nPlans} 個行程</span></div>
    <div class="kpi"><span class="k">實際紀錄</span><span class="v">${dur(rs.actual)}</span><span class="s" style="${rs.actual - rs.planned > 0 ? 'color:var(--over);font-weight:600' : ''}">比計畫${rs.actual >= rs.planned ? '多' : '少'} ${dur(Math.abs(rs.actual - rs.planned))}</span></div>
    <div class="kpi"><span class="k">計畫準確度</span><span class="v" style="color:var(--accent)">${acc}</span><span class="s">實際落在計畫裡的比例</span></div>
    <div class="kpi"><span class="k">計畫外活動</span><span class="v" style="color:var(--over)">${dur(rs.unplanned)}</span><span class="s">${nUn} 段</span></div>
  </div>
  <div class="cols">
    <section class="card col-main"><div class="card-head"><h2>分類對照：預計 vs 實際</h2><div class="legend"><span><i class="lg-plan"></i>預計</span><span><i class="lg-act"></i>實際</span></div></div>${catRows}</section>
    <section class="card col-side"><div class="card-head"><h2>${range === 'day' ? (p.from === ymd() ? '今天' : '這天') + '哪裡偏了' : '最偏離計畫的幾天'}</h2></div>${devHTML}</section>
  </div>
  ${reflectHTML(p, rs)}
  ${strip}${trend}`;
}

function reflectHTML(p, rs) {
  const id = reviewId(p.from);
  const rv = review(id);
  const word = range === 'day' ? (p.from === ymd() ? '今天' : '這天') : range === 'week' ? '這週' : '這個月';
  // facts to reflect on
  const cats = Object.entries(rs.byCat).map(([cid, v]) => ({ c: C.cat(cid), d: v.a - v.p })).filter((x) => Math.abs(x.d) >= 5).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 3);
  const facts = [
    `計畫 ${dur(rs.planned)} · 實際 ${dur(rs.actual)}${rs.accuracy !== null ? ' · 準確度 ' + Math.round(rs.accuracy * 100) + '%' : ''}`,
    rs.unplanned ? `計畫外 ${dur(rs.unplanned)}` : '',
    cats.length ? '差最多：' + cats.map((x) => esc(x.c.name) + ' ' + diffLabel(x.d)).join('、') : ''
  ].filter(Boolean);
  // reasons tagged on each day's deviations, tallied for the period
  const tally = {};
  rs.days.forEach((d) => Object.values(review('d:' + d.date).reasons || {}).forEach((r) => { tally[r] = (tally[r] || 0) + 1; }));
  const tallyList = Object.entries(tally).sort((a, b) => b[1] - a[1]);
  const maxT = Math.max(1, ...tallyList.map((x) => x[1]));
  // shorter reviews of the days in this week / month
  const dayNotes = range === 'day' ? [] : rs.days.map((d) => ({ d: d.date, r: review('d:' + d.date) })).filter((x) => x.r.good || x.r.why || x.r.next);
  const field = (key, label, ph) => `<div class="field"><label for="rv-${key}">${label}</label><textarea id="rv-${key}" rows="3" data-change="rev-text" data-id="${id}" data-f="${key}" placeholder="${ph}" style="min-height:76px">${esc(rv[key] || '')}</textarea></div>`;
  return `<section class="card" aria-label="復盤反思" style="display:flex;flex-direction:column;gap:14px">
    <div class="card-head" style="margin:0"><h2>復盤反思 · ${esc(p.label)}</h2>${rv.u ? `<span class="muted" style="font-size:12px">已儲存 ${new Date(rv.u).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>` : ''}</div>
    <div style="background:#F7F6F2;border-radius:12px;padding:12px 14px;font-size:13px;color:var(--ink2);line-height:1.7">${facts.map((f) => `<div>${f}</div>`).join('') || '還沒有資料'}</div>
    ${tallyList.length ? `<div><div class="list-h" style="margin-top:0">${word}偏離的原因</div>${tallyList.map(([r, n]) => `<div class="row" style="font-size:13px;padding:3px 0"><span style="width:84px">${r}</span><span class="grow" style="height:8px;background:var(--bg);border-radius:4px;position:relative"><span style="position:absolute;left:0;top:0;bottom:0;width:${n / maxT * 100}%;background:var(--accent);border-radius:4px"></span></span><span class="num muted" style="width:28px;text-align:right">${n}</span></div>`).join('')}</div>`
      : range === 'day' ? '<p class="muted" style="font-size:12px;margin:0">在上面「今天哪裡偏了」每一項點一個原因，週和月的復盤會幫你統計。</p>' : ''}
    <div class="cols" style="gap:12px">
      <div class="grow" style="flex:1 1 220px">${field('good', word + '做得好的', '例如：早上準時開始寫作業')}</div>
      <div class="grow" style="flex:1 1 220px">${field('why', '為什麼偏離計畫', '例如：吃完飯順手玩了一小時')}</div>
      <div class="grow" style="flex:1 1 220px">${field('next', '下次怎麼調整', '例如：Play 先排進計畫，設 45 分鐘')}</div>
    </div>
    ${dayNotes.length ? `<div><div class="list-h" style="margin-top:0">這段期間每天的復盤</div>${dayNotes.map((x) => `<div class="item" data-act="rev-open-day" data-date="${x.d}" style="cursor:pointer;align-items:flex-start;padding:8px 0"><span class="muted" style="width:86px;flex:none;font-size:12px;padding-top:2px">${fmtDate(x.d)}</span><span class="grow" style="font-size:13px;line-height:1.5">${[x.r.good && '<b>好</b> ' + esc(x.r.good), x.r.why && '<b>偏</b> ' + esc(x.r.why), x.r.next && '<b>改</b> ' + esc(x.r.next)].filter(Boolean).join('<br>')}</span></div>`).join('')}</div>` : ''}
  </section>`;
}

// Writing a review for today ticks a habit called 復盤, if there is one.
function tickReviewHabit(id) {
  if (id !== 'd:' + ymd()) return;
  const h = C.habits().find((x) => /復盤|复盘|review/i.test(x.name));
  if (h) S.put('checks', { id: h.id + '|' + ymd(), done: true });
}

export const acts = {
  'ins-range'(el) { range = el.dataset.r; },
  'rev-reason'(el) {
    const id = 'd:' + el.dataset.date;
    const rv = review(id);
    const reasons = { ...(rv.reasons || {}) };
    if (reasons[el.dataset.k] === el.dataset.r) delete reasons[el.dataset.k]; else reasons[el.dataset.k] = el.dataset.r;
    S.put('reviews', { ...rv, id, reasons });
  },
  'rev-open-day'(el, ev, ctx) { ctx.setDate(el.dataset.date); range = 'day'; }
};

export const change = {
  'rev-text'(el) {
    const rv = review(el.dataset.id);
    if ((rv[el.dataset.f] || '') === el.value) return;
    S.put('reviews', { ...rv, id: el.dataset.id, [el.dataset.f]: el.value });
    if (el.value.trim()) tickReviewHabit(el.dataset.id);
  }
};
