// Merged plan-vs-actual day timeline (used by 今天).
import * as C from '../calc.js';
import { tone } from '../store.js';
import { esc, ymd, nowMin, min2hm, diffLabel } from '../util.js';
import { I } from '../ui.js';

export function hourRange(st) {
  let lo = 6, hi = 24;
  st.occs.forEach((o) => { lo = Math.min(lo, Math.floor(o.s / 60)); });
  st.ents.forEach((e) => { lo = Math.min(lo, Math.floor(e.s / 60)); });
  return [Math.max(0, lo), hi];
}

export function timelineHTML(date, pxh) {
  const st = C.dayStats(date);
  const [h0, h1] = hourRange(st);
  const PX = pxh / 60, base = h0 * 60;
  const y = (m) => (m - base) * PX;
  const H = (h1 - h0) * pxh;
  const isToday = date === ymd();
  let html = `<div class="tl" style="height:${H + 12}px" data-h0="${h0}" data-pxh="${pxh}"><div class="tl-axis">`;
  for (let h = h0; h <= h1; h++) html += `<span style="top:${y(h * 60) + 6}px">${h}${pxh >= 48 ? ':00' : ''}</span>`;
  html += `</div><div class="tl-track" data-act="tl-empty" data-drag data-date="${date}" data-h0="${h0}" data-pxh="${pxh}" data-split="0.38" style="margin-top:6px;height:${H}px">`;
  for (let h = h0; h <= h1; h++) html += `<div class="tl-hour" style="top:${y(h * 60)}px"></div>`;

  // Overlapping plans sit side by side in lanes.
  const lanes = [], laneOf = new Map(), cluster = new Map();
  let group = [], groupEnd = -1;
  const closeGroup = () => { const n = Math.max(1, ...group.map((g) => laneOf.get(g) + 1)); group.forEach((g) => cluster.set(g, n)); group = []; };
  st.occInfo.forEach((oi) => {
    const o = oi.occ;
    if (o.s >= groupEnd) { closeGroup(); lanes.length = 0; groupEnd = -1; }
    let l = lanes.findIndex((end) => end <= o.s);
    if (l < 0) { l = lanes.length; lanes.push(o.e); } else lanes[l] = o.e;
    laneOf.set(oi, l); group.push(oi); groupEnd = Math.max(groupEnd, o.e);
  });
  closeGroup();

  st.occInfo.forEach((oi) => {
    const o = oi.occ, t = tone(C.cat(o.plan.catId).color);
    const top = y(o.s), hgt = Math.max((o.e - o.s) * PX - 3, 14);
    const canGo = !oi.live;
    const n = cluster.get(oi) || 1, l = laneOf.get(oi) || 0;
    const pos = n > 1 ? `left:calc(4px + (100% - 8px) * ${l / n});right:auto;width:calc((100% - 8px) / ${n} - 3px);padding-right:${canGo ? 40 : 8}px;` : '';
    html += `<div class="blk-plan ${canGo ? 'has-go' : ''} ${n > 1 ? 'lane' : ''}" data-act="occ" data-key="${o.key}" role="button" tabindex="0" aria-label="計畫 ${esc(o.plan.title)} ${o.plan.start} 到 ${o.plan.end}"
      style="top:${top}px;height:${hgt}px;border-color:${t.bd};color:${t.fg};${pos}">
      <span class="t">${esc(o.plan.title)}</span>${hgt > 30 ? `<span class="s">計畫 ${o.plan.start}–${o.plan.end}</span>` : ''}
      ${canGo ? `<button type="button" class="go" data-act="go-occ" data-key="${o.key}" aria-label="依計畫開始計時 ${esc(o.plan.title)}" title="依計畫開始計時" style="background:${t.bd};top:${Math.max((hgt - 30) / 2 - 1.5, 0)}px">${I.play}</button>` : ''}
    </div>`;
  });

  st.ents.forEach((en) => {
    const e = en.entry, t = tone(C.cat(e.catId).color);
    const unplanned = st.unplannedList.includes(en);
    const top = y(en.s) + 3, hgt = Math.max((en.e - en.s) * PX - 6, 12);
    let chip = '';
    if (unplanned) chip = '<span class="chip over">計畫外</span>';
    else if (en.live) chip = '<span class="chip ok" style="background:#fff">計時中</span>';
    else {
      const oi = st.occInfo.find((x) => x.mine.includes(en));
      if (oi && oi.last === en && !oi.live) {
        const d = oi.last.e - oi.occ.e;
        if (Math.abs(d) >= 5) chip = `<span class="chip ${d > 0 ? 'over' : 'under'}" style="background:#fff">${diffLabel(d)}</span>`;
      }
    }
    html += `<button type="button" class="blk-act ${unplanned ? 'unplanned' : ''} ${en.live ? 'live' : ''}" data-act="ent" data-id="${e.id}" aria-label="實際 ${esc(e.title)}"
      style="top:${top}px;height:${hgt}px;background:${t.bg};color:${t.fg};${unplanned ? 'border-color:' + t.bd + ';' : ''}${en.live ? 'box-shadow:inset 0 -3px 0 ' + t.bd + ';' : ''}">
      <span class="t">${esc(e.title || C.cat(e.catId).name)}${hgt > 18 ? chip : ''}</span>${hgt > 30 ? `<span class="s">實際 ${min2hm(en.s)}–${en.live ? '…' : min2hm(en.e)}</span>` : ''}
    </button>`;
  });

  if (isToday) {
    const n = nowMin();
    html += `<div class="tl-now" style="top:${y(n)}px" data-now></div>`;
  }
  html += `</div>`;
  if (isToday) html += `<span class="tl-now-lbl" style="top:${y(nowMin()) + 6}px">${min2hm(nowMin())}</span>`;
  html += `</div>`;
  return { html, st, h0, pxh, nowY: isToday ? y(nowMin()) : null };
}
