// 분석 화면: '공정 × 사람', '기체별' 탭과 기본 탭의 O(처리 소요일)·V(재청구 예측) 블록
// 모든 막대·점·칸에 data-k 를 달아 두어 값이 바뀔 때 부드럽게 움직입니다 (analytics-motion.js).
import * as L from "./analytics-ledger.js?v=20261202b";
import { REASONS } from "./stats-keys.js?v=20261202b";

export const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
export const nf = v => Number.isInteger(v) ? v.toLocaleString("ko-KR") : v.toLocaleString("ko-KR", { maximumFractionDigits: 1 });
export const C = {
  req: "var(--color-border-emphasized)", use: "var(--color-accent)", ink: "var(--color-text-primary)",
  quiet: "var(--color-text-secondary)", grid: "var(--color-border)", warn: "var(--color-text-error)",
  orange: "var(--note-orange-line)", red: "var(--color-error)", surface: "var(--color-background-surface)",
};
const REASON_COLOR = { 정상: "var(--color-border-emphasized)", 재작업: "var(--note-orange-line)", 파손: "var(--color-error)", 시험: "var(--note-purple-line)" };
const CAT_COLOR = { 성능: "var(--color-accent)", 수명: "var(--note-orange-line)", 미분류: "var(--color-border-emphasized)" };
export const T = (x, y, s, o = {}) => `<text class="chart-text"${o.k ? ` data-k="${esc(o.k)}"` : ""} x="${x}" y="${y}" font-size="${o.size || 12}" fill="${o.fill || C.ink}" text-anchor="${o.anchor || "start"}" font-weight="${o.weight || 400}">${esc(s)}</text>`;
const cut = (s, n) => (s = String(s ?? "")).length > n ? s.slice(0, n - 1) + "…" : s;
export const card = (id, title, sub, body) => `<div class="card" id="${id}" data-k="${id}"><h2>${title}</h2>${sub ? `<div class="sub">${sub}</div>` : ""}${body}</div>`;
export const empty = msg => `<div class="empty">${msg}</div>`;
const legend = items => `<div class="legend">${items.map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join("")}</div>`;
export const listTable = (head, rows) => `<div class="table-wrapper" style="box-shadow:none;margin-top:12px"><table class="nowrap" style="min-width:0"><thead><tr>${head.map(h => `<th${h.num ? ' class="num"' : ""}>${h.t || h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;

/* ===== 공용 히트맵 (I, R) ===== */
function heatmap(h, W, o) {
  const { prefix, rowLabel, sel } = o;
  if (!h.rows.length) return empty("이 조건의 소모 기록이 없습니다.");
  const LW = Math.min(96, Math.round(W * 0.28)), top = 22, ch = 28, gap = 3;
  const cw = Math.max(18, (W - LW - 44) / h.cols.length);
  const H = top + h.rows.length * (ch + gap);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.aria)}">`;
  h.cols.forEach((c, j) => { s += T(LW + j * cw + cw / 2, 14, c, { size: 11, anchor: "middle", fill: C.quiet, k: `${prefix}-col-${c}` }); });
  s += T(W, 14, "합계", { size: 11, anchor: "end", fill: C.quiet });
  h.rows.forEach((rk, i) => {
    const y = top + i * (ch + gap);
    const onRow = sel && sel.row === rk;
    s += T(0, y + ch / 2 + 4, cut(rowLabel(rk), 9), { size: 12, weight: onRow ? 700 : 400, fill: onRow ? "var(--color-text-accent)" : C.ink, k: `${prefix}-rl-${rk}` });
    h.cols.forEach((c, j) => {
      const v = h.cells.get(rk + "|" + c) || 0;
      const a = v ? 0.1 + 0.85 * v / h.max : 0.03;
      const on = sel && sel.row === rk && sel.col === c;
      const x = LW + j * cw;
      s += `<rect class="hcell" data-k="${prefix}-${esc(rk)}-${esc(c)}" data-row="${esc(rk)}" data-col="${esc(c)}" x="${x + 1}" y="${y}" width="${cw - 2}" height="${ch}" rx="4" fill="${v ? C.use : C.grid}" fill-opacity="${a.toFixed(3)}" stroke="${on ? C.ink : "none"}" stroke-width="2" style="cursor:pointer"><title>${esc(rowLabel(rk))} · ${esc(c)} 공정: ${nf(v)}${o.unit}</title></rect>`;
      if (v && cw >= 30) s += T(x + cw / 2, y + ch / 2 + 4, v >= 1000 ? (v / 1000).toFixed(1) + "k" : nf(v), { size: 10, anchor: "middle", fill: a > 0.55 ? "#fff" : C.ink, k: `${prefix}-v-${rk}-${c}` });
    });
    s += T(W, y + ch / 2 + 4, nf(h.rowTotal.get(rk) || 0), { size: 11, anchor: "end", fill: C.quiet, k: `${prefix}-t-${rk}` });
  });
  return s + "</svg>";
}

/* ===== 가로 막대 목록 (J 순위, L 파레토, T) ===== */
function hbars(list, W, o) {
  if (!list.length) return empty("자료가 없습니다.");
  const rowH = 30, LW = Math.min(o.labelW || 120, Math.round(W * 0.38)), RW = o.rightW || 70;
  const max = Math.max(...list.map(x => Math.max(x.v, x.avg || 0)), 1);
  const X = v => (W - LW - RW) * v / max;
  let s = `<svg viewBox="0 0 ${W} ${list.length * rowH}" role="img" aria-label="${esc(o.aria)}">`;
  list.forEach((x, i) => {
    const y = i * rowH, on = o.isOn && o.isOn(x);
    s += `<g class="${o.cls || ""}" data-key="${esc(x.key ?? x.label)}" style="cursor:${o.cls ? "pointer" : "default"}">`;
    s += `<rect data-k="${o.prefix}-bg-${esc(x.key ?? x.label)}" x="-4" y="${y}" width="${W + 8}" height="${rowH - 2}" rx="6" fill="${on ? "var(--color-accent-muted)" : "transparent"}"/>`;
    s += T(0, y + 18, cut(x.label, Math.floor(LW / 7.5)), { size: 12, weight: on ? 700 : 400, k: `${o.prefix}-l-${x.key ?? x.label}` });
    s += `<rect data-k="${o.prefix}-b-${esc(x.key ?? x.label)}" x="${LW}" y="${y + 8}" width="${Math.max(X(x.v), 1)}" height="12" rx="3" fill="${x.color || C.use}"><title>${esc(x.label)}: ${nf(x.v)}${o.unit || ""}</title></rect>`;
    if (x.avg) s += `<rect data-k="${o.prefix}-a-${esc(x.key ?? x.label)}" x="${LW + X(x.avg) - 1}" y="${y + 4}" width="2.5" height="20" fill="${C.ink}"><title>기체 평균 ${nf(Math.round(x.avg))}</title></rect>`;
    s += T(W, y + 18, x.right ?? nf(x.v), { size: 11, anchor: "end", fill: x.rightColor || C.quiet, weight: x.rightColor ? 600 : 400, k: `${o.prefix}-r-${x.key ?? x.label}` });
    s += "</g>";
  });
  return s + "</svg>";
}

/* ===== J 도넛 ===== */
function donut(share, W, name, selUser) {
  if (!share.list.length) return empty("이 공정의 소모 기록이 없습니다.");
  const R = 58, cx = W / 2, cy = 78, circ = 2 * Math.PI * R;
  let s = `<svg viewBox="0 0 ${W} 156" role="img" aria-label="공정 안 사람별 비중">`;
  s += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${C.grid}" stroke-width="22"/>`;
  let acc = 0;
  share.list.forEach((o, i) => {
    const len = Math.max(0.5, o.share * circ - 2);
    const on = selUser ? o.user === selUser : i === 0;
    const col = on ? (o.share >= 0.7 ? C.red : C.use) : C.req;
    const op = on ? 1 : Math.max(0.35, 1 - i * 0.12);
    s += `<circle data-k="J-s-${esc(o.user)}" cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${col}" stroke-opacity="${op.toFixed(2)}" stroke-width="22" stroke-dasharray="${len.toFixed(1)} ${(circ - len).toFixed(1)}" stroke-dashoffset="${(-acc).toFixed(1)}" transform="rotate(-90 ${cx} ${cy})"><title>${esc(name(o.user))} ${Math.round(o.share * 100)}%</title></circle>`;
    acc += o.share * circ;
  });
  const top = selUser ? share.list.find(o => o.user === selUser) || share.list[0] : share.list[0];
  s += T(cx, cy - 2, Math.round(top.share * 100) + "%", { size: 22, anchor: "middle", weight: 700, fill: top.share >= 0.7 ? C.warn : C.ink, k: "J-pct" });
  s += T(cx, cy + 18, cut(name(top.user), 10), { size: 12, anchor: "middle", fill: C.quiet, k: "J-who" });
  return s + "</svg>";
}

/* ===== K 산점도 ===== */
function scatter(list, W, name, selUser, unit) {
  if (!list.length) return empty("자료가 없습니다.");
  const H = Math.min(W, 340), pad = 36;
  const max = Math.max(...list.flatMap(o => [o.req, o.use]), 1);
  const X = v => pad + (W - pad - 12) * v / max, Y = v => H - pad + 8 - (H - pad - 12) * v / max;
  let s = `<svg viewBox="0 0 ${W} ${H + 10}" role="img" aria-label="사람별 청구 대비 소모">`;
  s += `<line x1="${X(0)}" y1="${Y(0)}" x2="${X(max)}" y2="${Y(max)}" stroke="${C.quiet}" stroke-dasharray="5 4"/>`;
  s += `<line x1="${X(0)}" y1="${Y(0)}" x2="${X(max)}" y2="${Y(0)}" stroke="${C.grid}"/><line x1="${X(0)}" y1="${Y(0)}" x2="${X(0)}" y2="${Y(max)}" stroke="${C.grid}"/>`;
  s += T(W - 12, Y(0) + 24, "청구 →", { size: 11, anchor: "end", fill: C.quiet });
  s += T(X(0) + 4, 14, "↑ 소모", { size: 11, fill: C.quiet });
  s += T(X(max * 0.62), Y(max * 0.62) - 8, "청구 = 소모", { size: 10, anchor: "end", fill: C.quiet });
  list.forEach(o => {
    const low = o.req > 0 && o.use / o.req < 0.7, on = o.user === selUser;
    const col = on ? C.ink : low ? C.red : C.use;
    s += `<g class="kpt" data-key="${esc(o.user)}" style="cursor:pointer"><circle data-k="K-${esc(o.user)}" cx="${X(o.req).toFixed(1)}" cy="${Y(o.use).toFixed(1)}" r="${on ? 9 : 7}" fill="${col}" fill-opacity="${on ? 1 : 0.8}" stroke="${C.surface}" stroke-width="2"><title>${esc(name(o.user))}: 청구 ${nf(o.req)} · 소모 ${nf(o.use)}${unit} (${o.req ? Math.round(o.use / o.req * 100) : 0}%)</title></circle>`;
    if (low || on) s += T(X(o.req) + 10, Y(o.use) + 4, `${cut(name(o.user), 8)} ${o.req ? Math.round(o.use / o.req * 100) : 0}%`, { size: 11, weight: 600, fill: on ? C.ink : C.warn, k: `K-l-${o.user}` });
    s += "</g>";
  });
  return s + "</svg>";
}

/* ===== 100% 누적 막대 (P 사유, Q 기체 구분) ===== */
function stack100(list, keys, colors, W, o) {
  if (!list.length) return empty(o.emptyMsg || "자료가 없습니다.");
  const rowH = 44, bh = 16;
  let s = `<svg viewBox="0 0 ${W} ${list.length * rowH}" role="img" aria-label="${esc(o.aria)}">`;
  list.forEach((r, i) => {
    const y = i * rowH, tot = keys.reduce((a, k) => a + (r[k] || 0), 0) || 1;
    s += T(0, y + 13, o.label(r), { size: 13, weight: 600, k: `${o.prefix}-n-${r[o.id]}` });
    s += T(W, y + 13, o.right(r, tot), { size: 12, anchor: "end", fill: o.rightColor ? o.rightColor(r, tot) : C.quiet, k: `${o.prefix}-r-${r[o.id]}` });
    let x = 0;
    keys.forEach(k => {
      const w = W * (r[k] || 0) / tot;
      const on = o.sel && o.sel.id === r[o.id] && o.sel.key === k;
      s += `<rect class="${o.cls || ""}" data-id="${esc(r[o.id])}" data-key="${esc(k)}" data-k="${o.prefix}-${esc(r[o.id])}-${esc(k)}" x="${x.toFixed(1)}" y="${y + 20}" width="${Math.max(w - 1.5, 0).toFixed(1)}" height="${bh}" rx="3" fill="${colors[k]}" stroke="${on ? C.ink : "none"}" stroke-width="2" style="cursor:${o.cls ? "pointer" : "default"}"><title>${esc(o.label(r))} ${k} ${nf(r[k] || 0)} (${Math.round((r[k] || 0) / tot * 100)}%)</title></rect>`;
      x += w;
    });
  });
  return s + "</svg>";
}

/* ===== N 요일 막대 + 달력 ===== */
function weekdayChart(w, W) {
  const order = [1, 2, 3, 4, 5, 6, 0], max = Math.max(...w, 1), H = 140, bw = (W - 20) / 7;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="요일별 청구 건수">`;
  order.forEach((d, i) => {
    const h = (H - 40) * w[d] / max, x = 10 + i * bw;
    const peak = w[d] === max;
    s += `<rect data-k="N-w-${d}" x="${x + bw * 0.18}" y="${H - 22 - h}" width="${bw * 0.64}" height="${Math.max(h, 1)}" rx="4" fill="${peak ? C.use : C.req}"><title>${L.WEEK[d]}요일 ${w[d]}건</title></rect>`;
    s += T(x + bw / 2, H - 22 - h - 6, w[d], { size: 11, anchor: "middle", fill: peak ? C.ink : C.quiet, weight: peak ? 600 : 400, k: `N-wv-${d}` });
    s += T(x + bw / 2, H - 6, L.WEEK[d], { size: 12, anchor: "middle", fill: C.quiet });
  });
  return s + "</svg>";
}
function calendarChart(cal, W, selDay) {
  if (!cal.days.length) return "";
  const weeks = Math.ceil(cal.days.length / 7), LW = 22, gap = 3;
  const cs = Math.min(26, (W - LW) / weeks - gap);
  const H = 7 * (cs + gap) + 20;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="최근 12주 날짜별 청구">`;
  ["월", "수", "금"].forEach((t, i) => { s += T(0, 20 + (i * 2) * (cs + gap) + cs / 2 + 4, t, { size: 10, fill: C.quiet }); });
  cal.days.forEach((d, i) => {
    const wk = Math.floor(i / 7), dow = (new Date(d.t).getUTCDay() + 6) % 7;     // 월=0
    const x = LW + wk * (cs + gap), y = 20 + dow * (cs + gap);
    const a = d.n ? 0.15 + 0.85 * d.n / cal.max : 0;
    const dt = new Date(d.t);
    if (dt.getUTCDate() <= 7 && dow === 0) s += T(x, 12, `${dt.getUTCMonth() + 1}월`, { size: 10, fill: C.quiet, k: `N-m-${d.t}` });
    s += `<rect class="calcell" data-t="${d.t}" data-k="N-c-${d.t}" x="${x}" y="${y}" width="${cs}" height="${cs}" rx="3" fill="${d.n ? C.use : C.grid}" fill-opacity="${d.n ? a.toFixed(2) : 1}" stroke="${selDay === d.t ? C.ink : "none"}" stroke-width="2" style="cursor:${d.n ? "pointer" : "default"}"><title>${dt.getUTCMonth() + 1}/${dt.getUTCDate()} 청구 ${d.n}건</title></rect>`;
  });
  return s + "</svg>";
}

/* ===== 미니 추이선 ===== */
function spark(series, w = 90, h = 26, hot = true) {
  const max = Math.max(...series, 1), n = series.length;
  const pts = series.map((v, i) => `${(2 + (w - 4) * i / Math.max(1, n - 1)).toFixed(1)},${(h - 3 - (h - 6) * v / max).toFixed(1)}`).join(" ");
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="vertical-align:middle"><polyline points="${pts}" fill="none" stroke="${hot ? C.red : C.use}" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
}

/* ===== S 기체 타임라인 ===== */
function timelineChart(tl, W, selAc) {
  if (!tl.length) return empty("넘버(기체)가 있는 기록이 없습니다.");
  const LW = 52, rowH = 26, top = 22;
  const t0 = Math.min(...tl.map(o => o.first)), t1 = Math.max(...tl.map(o => o.last));
  const X = t => LW + (W - LW - 8) * (t - t0) / Math.max(1, t1 - t0);
  const H = top + tl.length * rowH;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="기체별 자재 사용 시기">`;
  const d0 = new Date(t0 + 9 * 3600e3);
  for (let m = 0; m < 14; m++) {
    const t = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + m, 1) - 9 * 3600e3;
    if (t < t0 || t > t1) continue;
    s += `<line x1="${X(t)}" x2="${X(t)}" y1="${top - 4}" y2="${H}" stroke="${C.grid}"/>`;
    s += T(X(t) + 2, 12, `${new Date(t + 9 * 3600e3).getUTCMonth() + 1}월`, { size: 10, fill: C.quiet });
  }
  tl.forEach((o, i) => {
    const y = top + i * rowH + rowH / 2, on = o.ac === selAc;
    s += `<g class="tlrow" data-key="${esc(o.ac)}" style="cursor:pointer">`;
    s += `<rect data-k="S-bg-${esc(o.ac)}" x="0" y="${y - rowH / 2 + 1}" width="${W}" height="${rowH - 2}" rx="5" fill="${on ? "var(--color-accent-muted)" : "transparent"}"/>`;
    s += T(0, y + 4, o.ac, { size: 12, weight: on ? 700 : 400, k: `S-l-${o.ac}` });
    s += `<line data-k="S-span-${esc(o.ac)}" x1="${X(o.first)}" x2="${X(o.last)}" y1="${y}" y2="${y}" stroke="${C.req}" stroke-width="6" stroke-linecap="round"/>`;
    const byDay = new Map();
    o.pts.forEach(p => { const k = Math.round(X(p.ts)) + p.k; byDay.set(k, (byDay.get(k) || 0) + p.qty); });
    for (const [k, q] of byDay) {
      const x = parseInt(k, 10), isReq = k.endsWith("req");
      s += isReq ? `<circle cx="${x}" cy="${y}" r="3.2" fill="${C.surface}" stroke="${C.quiet}" stroke-width="1.3"/>`
                 : `<circle cx="${x}" cy="${y}" r="${Math.min(6, 2 + Math.sqrt(q) / 3).toFixed(1)}" fill="${C.use}" fill-opacity="0.75"/>`;
    }
    s += "</g>";
  });
  return s + "</svg>";
}

/* ===== U 두 기체 마주 보기 ===== */
function butterfly(list, W, a, b, unit) {
  if (!list.length) return empty("두 기체의 소모 기록이 없습니다.");
  const mid = W / 2, LW = 40, rowH = 28, max = Math.max(...list.flatMap(o => [o.a, o.b]), 1);
  const X = v => (mid - LW / 2 - 40) * v / max;
  let s = `<svg viewBox="0 0 ${W} ${24 + list.length * rowH}" role="img" aria-label="두 기체 공정별 비교">`;
  s += T(mid - LW / 2 - 4, 14, a, { size: 12, anchor: "end", weight: 700, fill: "var(--color-text-accent)" });
  s += T(mid + LW / 2 + 4, 14, b, { size: 12, weight: 700, fill: C.orange });
  list.forEach((o, i) => {
    const y = 24 + i * rowH;
    s += T(mid, y + 16, o.process, { size: 12, anchor: "middle", weight: 600 });
    s += `<rect data-k="U-a-${o.process}" x="${mid - LW / 2 - X(o.a)}" y="${y + 6}" width="${Math.max(X(o.a), 1)}" height="14" rx="3" fill="${C.use}"><title>${esc(a)} ${o.process}: ${nf(o.a)}${unit}</title></rect>`;
    s += `<rect data-k="U-b-${o.process}" x="${mid + LW / 2}" y="${y + 6}" width="${Math.max(X(o.b), 1)}" height="14" rx="3" fill="${C.orange}"><title>${esc(b)} ${o.process}: ${nf(o.b)}${unit}</title></rect>`;
    s += T(mid - LW / 2 - X(o.a) - 4, y + 17, nf(o.a), { size: 10, anchor: "end", fill: C.quiet, k: `U-av-${o.process}` });
    s += T(mid + LW / 2 + X(o.b) + 4, y + 17, nf(o.b), { size: 10, fill: C.quiet, k: `U-bv-${o.process}` });
  });
  return s + "</svg>";
}

/* ===== O 처리 소요일 (기본 탭) ===== */
function leadChart(list, W) {
  const rowH = 46, pad = 8;
  const max = Math.max(...list.map(o => o.max), 7), end = Math.ceil(max / 7) * 7;
  const X = d => pad + (W - 2 * pad) * d / end;
  let s = `<svg viewBox="0 0 ${W} ${22 + list.length * rowH}" role="img" aria-label="공정별 처리까지 걸린 날">`;
  for (let d = 0; d <= end; d += 7) { s += `<line x1="${X(d)}" x2="${X(d)}" y1="18" y2="${22 + list.length * rowH}" stroke="${C.grid}"/>`; s += T(X(d), 12, d + "일", { size: 10, anchor: d === 0 ? "start" : d === end ? "end" : "middle", fill: C.quiet }); }
  list.forEach((o, i) => {
    const y = 22 + i * rowH, slow = o.avg >= 7;
    const tot = (o.res.FMS || 0) + (o.res.IR || 0) + (o.res.BS || 0) || 1;
    s += T(0, y + 14, `${o.process} 공정 · ${o.n}건`, { size: 13, weight: 600, k: `O-n-${o.process}` });
    s += T(W, y + 14, `평균 ${o.avg.toFixed(1)}일 · FMS ${Math.round((o.res.FMS || 0) / tot * 100)}% IR ${Math.round((o.res.IR || 0) / tot * 100)}% B/S ${Math.round((o.res.BS || 0) / tot * 100)}%`, { size: 11, anchor: "end", fill: slow ? C.warn : C.quiet, weight: slow ? 600 : 400, k: `O-r-${o.process}` });
    s += `<line data-k="O-w-${o.process}" x1="${X(o.min)}" x2="${X(o.max)}" y1="${y + 30}" y2="${y + 30}" stroke="${slow ? C.red : C.use}" stroke-opacity="0.3" stroke-width="8" stroke-linecap="round"/>`;
    s += `<circle data-k="O-d-${o.process}" cx="${X(o.avg)}" cy="${y + 30}" r="6" fill="${slow ? C.red : C.use}"><title>평균 ${o.avg.toFixed(1)}일 · 중간값 ${o.p50.toFixed(1)}일 · ${o.min.toFixed(0)}~${o.max.toFixed(0)}일</title></circle>`;
  });
  return s + "</svg>";
}

/* ================= 탭: 기본 탭에 붙는 O · V ================= */
export function basicExtra(ctx) {
  const { rows, W, items, now } = ctx;
  const lt = L.leadTimes(rows);
  const ro = L.reorder(items, ctx.allRows, now);
  const md = ts => ts ? L.dayLabel(ts) : "-";
  const roRows = ro.map(o => {
    const badge = !isFinite(o.orderIn) ? '<span class="badge">소모 없음</span>'
      : o.orderIn <= 0 ? `<span class="badge badge-error">지금 주문</span>`
      : o.orderIn <= 7 ? `<span class="badge badge-warning">${Math.ceil(o.orderIn)}일 안에</span>`
      : `<span class="badge">${Math.ceil(o.orderIn)}일 뒤</span>`;
    return `<tr data-k="V-${esc(o.id)}"><td>${esc(o.pn)}</td><td>${badge}</td><td class="num">${md(o.orderDate)}</td><td class="num">${nf(o.qty)} / ${nf(o.minQty)}</td><td class="num">${o.per ? nf(+o.per.toFixed(1)) : "-"}</td><td class="num">${o.lead}일</td></tr>`;
  });
  return card("cardO", "O. 처리까지 걸린 날", `${ctx.range} · 청구 → FMS·IR·B/S 처리 · 평균 7일 이상이면 빨강`,
      lt.length ? leadChart(lt, W) : empty("처리된 청구 기록이 원장에 없습니다."))
    + card("cardV", "V. 재청구 예측", "최근 90일 하루 평균 소모로 최소 재고에 닿는 날 − 조달 기간 = 주문 권장일",
      ro.length ? listTable(["PN", "상태", { t: "주문 권장일", num: 1 }, { t: "현재고 / 최소", num: 1 }, { t: "하루 소모", num: 1 }, { t: "조달", num: 1 }], roRows)
        : empty("최소 재고·조달 기간이 입력된 품목이 없습니다.<br>자재소모 화면에서 담당자가 품목마다 [기준]을 눌러 넣습니다."));
}

/* ================= 탭: 공정 × 사람 ================= */
export function crossTab(ctx) {
  const { rows, allRows, months, metric, unit, W, name, sel } = ctx;
  if (!rows.length) return card("cardX0", "공정 × 사람", "", empty("원장 기록이 없습니다. 청구·소모가 들어오면 쌓이고, 데이터 관리에서 과거분을 복원할 수 있습니다."));
  const h = L.heat(rows, r => r.user, r => r.process, metric);
  const tops = L.topShareByProcess(rows, metric);
  const proc = sel.proc || (tops[0] && tops[0].process) || "";
  const share = L.shareIn(rows, proc, metric);
  const ru = L.reqUseByUser(rows, metric);
  const an = L.anomalies(allRows.filter(r => !ctx.cat || r.cat === ctx.cat), ctx.allMonths, metric);
  const rs = L.reasonsByProcess(rows);
  const par = L.pareto(rows, metric);
  const wd = L.weekday(rows), cal = L.calendar(rows);
  const procTotals = [...h.colTotal.entries()].sort((a, b) => b[1] - a[1]);

  // 요약 카드
  const hot = tops.filter(o => o.top.share >= 0.7);
  let html = `<div class="kpis" data-k="X-kpis">
    <div class="kpi"><b>${procTotals[0] ? esc(procTotals[0][0]) : "-"}</b><span>가장 많이 쓴 공정${procTotals[0] ? ` · ${nf(procTotals[0][1])}${unit}` : ""}</span></div>
    <div class="kpi"><b>${hot.length}</b><span>한 사람이 70%↑ 쓰는 공정</span></div>
    <div class="kpi"><b>${an.length}</b><span>이상 신호 (${ctx.allMonths.length ? Number(ctx.allMonths.at(-1).slice(5)) + "월" : "-"})</span></div>
  </div>`;

  // I
  html += card("cardI", "I. 공정 × 사람 (소모)", `${ctx.range}${ctx.cat ? " · " + ctx.cat : ""} · 진할수록 많이 씀 · 칸을 누르면 아래 J·K가 그 공정·사람으로`,
    heatmap(h, W, { prefix: "I", rowLabel: name, unit, aria: "사람과 공정별 소모량", sel: sel.user || sel.proc ? { row: sel.user, col: sel.proc } : null })
    + (sel.user || sel.proc ? `<div class="note">고른 것: ${sel.user ? esc(name(sel.user)) : "모든 사람"} · ${sel.proc ? esc(sel.proc) + " 공정" : "모든 공정"} <button class="link-mini" id="clearSel">선택 풀기</button></div>` : ""));

  // J
  const jList = share.list.slice(0, 6).map(o => ({ key: o.user, label: name(o.user), v: o.v, right: `${Math.round(o.share * 100)}%`, rightColor: o.share >= 0.7 ? C.warn : null }));
  html += card("cardJ", `J. ${esc(proc)} 공정 — 사람별 비중`, `소모 ${nf(share.total)}${unit} · 한 사람이 70% 넘으면 빨강`,
    `<div class="chips" id="jChips">${tops.map(o => `<button data-p="${esc(o.process)}" class="${o.process === proc ? "on" : ""}${o.top.share >= 0.7 ? " hot" : ""}">${esc(o.process)} ${Math.round(o.top.share * 100)}%</button>`).join("")}</div>`
    + donut(share, W, name, sel.user) + hbars(jList, W, { prefix: "J", unit, aria: "공정 안 사람 순위", cls: "jrow", isOn: x => x.key === sel.user }));

  // K
  const kUser = sel.user;
  const kDetail = kUser ? (() => {
    const m = new Map();
    rows.filter(r => r.user === kUser).forEach(r => { const v = L.val(r, metric); if (!v) return; const o = m.get(r.process) ?? { p: r.process, req: 0, use: 0 }; o[r.k] += v; m.set(r.process, o); });
    const list = [...m.values()].sort((a, b) => a.p.localeCompare(b.p));
    return list.length ? listTable(["공정", { t: "청구", num: 1 }, { t: "소모", num: 1 }, { t: "소모/청구", num: 1 }],
      list.map(o => `<tr><td>${esc(o.p)}</td><td class="num">${nf(o.req)}</td><td class="num">${nf(o.use)}</td><td class="num">${o.req ? Math.round(o.use / o.req * 100) + "%" : "-"}</td></tr>`)) : "";
  })() : "";
  html += card("cardK", "K. 청구 vs 소모 — 사람별", `${ctx.range} · 대각선 아래(소모 70% 미만)는 빨강 = 청구해 두고 덜 쓰는 사람 · 점을 누르면 공정별 내역`,
    scatter(ru, W, name, kUser, unit) + (kUser ? `<div class="sub" style="margin-top:8px"><b>${esc(name(kUser))}</b> 공정별</div>` + kDetail : ""));

  // M
  html += card("cardM", "M. 이상 신호", `${ctx.allMonths.length ? ctx.allMonths.at(-1) : ""} 소모가 앞 3개월 평균의 2배 이상 · 줄을 누르면 위 히트맵에서 고름`,
    an.length ? `<div class="alist">${an.map(o => `<button class="arow" data-k="M-${esc(o.dim)}-${esc(o.key)}" data-dim="${esc(o.dim)}" data-key="${esc(o.key)}">
      <span class="badge ${o.dim === "사람" ? "badge-info" : o.dim === "공정" ? "badge-warning" : ""}">${o.dim}</span>
      <span class="alabel">${esc(o.dim === "사람" ? name(o.key) : o.label)}</span>
      <span class="aval"><b>${o.ratio.toFixed(1)}배</b> <small>${nf(Math.round(o.avg))} → ${nf(o.cur)}</small></span>
      ${spark(o.series)}</button>`).join("")}</div>` : empty("이번 달은 크게 튄 곳이 없습니다."));

  // P
  const selR = sel.reason;
  const rList = selR ? L.reasonRows(rows, selR.id, selR.key) : [];
  html += card("cardP", "P. 사유별 — 공정마다 (소모 건수)", "재작업·파손이 많은 공정이 실수 방지(미스테이크 프루핑) 대상 · 조각을 누르면 그 건 목록",
    legend(REASONS.map(k => [REASON_COLOR[k], k]))
    + stack100(rs, REASONS, REASON_COLOR, W, { prefix: "P", id: "process", aria: "공정별 사유 비율", cls: "pseg", sel: selR, emptyMsg: "사유가 적힌 소모 기록이 없습니다.",
        label: r => r.process + " 공정",
        right: (r, t) => `재작업 ${Math.round(r.재작업 / t * 100)}% · 파손 ${Math.round(r.파손 / t * 100)}%`,
        rightColor: (r, t) => (r.재작업 + r.파손) / t >= 0.25 ? C.warn : C.quiet })
    + (selR ? `<div class="sub" style="margin-top:8px"><b>${esc(selR.id)} 공정 · ${esc(selR.key)}</b> ${rList.length}건</div>`
      + listTable(["날짜", "넘버", "PN", { t: "수량", num: 1 }, "사람"], rList.slice(-15).reverse().map(r => `<tr><td>${L.dayLabel(r.ts)}</td><td>${esc(r.no)}</td><td>${esc(r.pn)}</td><td class="num">${nf(r.qty)}</td><td>${esc(name(r.user))}</td></tr>`)) : ""));

  // L
  const lList = par.list.map((o, i) => ({ key: o.key, label: o.pn, v: o.v, color: i < par.n80 ? C.use : C.req, right: `누적 ${Math.round(o.cum * 100)}%` }));
  html += card("cardL", "L. PN 파레토 (소모)", `PN ${par.count}개 중 <b>${par.n80}개</b>가 사용량 80% · 파란 막대가 재고 관리를 가장 신경 쓸 PN`,
    hbars(lList, W, { prefix: "L", unit, aria: "PN별 사용량과 누적 비율", labelW: 140, rightW: 70 }));

  // N
  const dayRows = sel.day ? L.rowsOnDay(rows, sel.day) : [];
  html += card("cardN", "N. 요일 · 날짜별 청구", "가장 높은 요일이 파랑 · 아래는 최근 12주, 칸을 누르면 그날 청구 목록",
    weekdayChart(wd, W) + calendarChart(cal, W, sel.day)
    + (sel.day ? listTable(["넘버", "공정", "PN", { t: "수량", num: 1 }, "사람"], dayRows.map(r => `<tr><td>${esc(r.no)}</td><td>${esc(r.process)}</td><td>${esc(r.pn)}</td><td class="num">${nf(r.qty)}</td><td>${esc(name(r.user))}</td></tr>`)) : ""));
  return html;
}

/* ================= 탭: 기체별 ================= */
export function aircraftTab(ctx) {
  const { rows, metric, unit, W, sel } = ctx;
  const withAc = rows.filter(r => r.ac);
  if (!withAc.length) return card("cardQ0", "기체별", "", empty("넘버가 적힌 기록이 없거나, 넘버에서 기체를 찾지 못했습니다.<br>데이터 관리 화면의 '넘버 → 기체 규칙'을 확인하세요."));
  const Q = L.byAircraft(withAc, metric);
  const acs = Q.map(o => o.ac);
  const ac = sel.ac && acs.includes(sel.ac) ? sel.ac : acs[0];
  const R = L.heat(withAc, r => r.ac, r => r.process, metric);
  R.rows.sort();
  const tl = L.timeline(withAc);
  const top = L.topPnFor(withAc, ac, metric);
  const a = sel.cmpA && acs.includes(sel.cmpA) ? sel.cmpA : acs[0];
  const b = sel.cmpB && acs.includes(sel.cmpB) && sel.cmpB !== a ? sel.cmpB : acs.find(x => x !== a) || a;
  const U = L.compareAircraft(withAc, a, b, metric);

  let html = `<div class="kpis" data-k="Q-kpis">
    <div class="kpi"><b>${acs.length}</b><span>기체 수</span></div>
    <div class="kpi"><b>${esc(Q[0].ac)}</b><span>가장 많이 쓴 기체 · ${nf(Q[0].use)}${unit}</span></div>
    <div class="kpi"><b>${nf(Math.round(Q.reduce((s, o) => s + o.use, 0) / Q.length))}</b><span>기체 평균 소모${unit}</span></div>
  </div>`;

  // Q
  html += card("cardQ", "Q. 기체별 소모 · 성능/수명", `${ctx.range} · 막대 = 소모(성능·수명 색), 오른쪽 = 청구 대비 · 기체를 누르면 아래 T가 그 기체로`,
    legend([[CAT_COLOR.성능, "성능"], [CAT_COLOR.수명, "수명"], [CAT_COLOR.미분류, "미분류"]])
    + (() => {
      const rowH = 34, LW = 52, RW = 78, max = Math.max(...Q.map(o => o.use), 1), X = v => (W - LW - RW) * v / max;
      let s = `<svg viewBox="0 0 ${W} ${Q.length * rowH}" role="img" aria-label="기체별 소모">`;
      Q.forEach((o, i) => {
        const y = i * rowH, on = o.ac === ac;
        s += `<g class="qrow" data-key="${esc(o.ac)}" style="cursor:pointer"><rect data-k="Q-bg-${esc(o.ac)}" x="-4" y="${y}" width="${W + 8}" height="${rowH - 2}" rx="6" fill="${on ? "var(--color-accent-muted)" : "transparent"}"/>`;
        s += T(0, y + 20, o.ac, { size: 13, weight: on ? 700 : 600, k: `Q-l-${o.ac}` });
        let x = LW;
        ["성능", "수명", "미분류"].forEach(k => { const w = X(o[k] || 0); s += `<rect data-k="Q-${esc(o.ac)}-${k}" x="${x.toFixed(1)}" y="${y + 9}" width="${Math.max(w, 0).toFixed(1)}" height="14" fill="${CAT_COLOR[k]}"><title>${esc(o.ac)} ${k} ${nf(o[k] || 0)}${unit}</title></rect>`; x += w; });
        const ratio = o.req ? Math.round(o.use / o.req * 100) : null;
        s += T(W, y + 20, `${nf(o.use)} · ${ratio === null ? "청구 없음" : ratio + "%"}`, { size: 11, anchor: "end", fill: C.quiet, k: `Q-r-${o.ac}` });
        s += "</g>";
      });
      return s + "</svg>";
    })());

  // R
  html += card("cardR", "R. 기체 × 공정 (소모)", "같은 공정인데 유독 진한 칸 = 그 기체만 많이 씀 (구조 상태 차이 신호) · 칸을 누르면 그 넘버의 기록",
    heatmap(R, W, { prefix: "R", rowLabel: x => x, unit, aria: "기체와 공정별 소모량", sel: sel.rCell })
    + (sel.rCell ? (() => {
      const list = withAc.filter(r => r.ac === sel.rCell.row && r.process === sel.rCell.col);
      return `<div class="sub" style="margin-top:8px"><b>${esc(sel.rCell.row)} · ${esc(sel.rCell.col)} 공정</b> ${list.length}건</div>`
        + listTable(["날짜", "구분", "PN", { t: "수량", num: 1 }, "사람"], list.slice(-15).reverse().map(r => `<tr><td>${L.dayLabel(r.ts)}</td><td>${r.k === "req" ? "청구" : "소모"}</td><td>${esc(r.pn)}</td><td class="num">${nf(r.qty)}</td><td>${esc(ctx.name(r.user))}</td></tr>`))
        + (list.length > 15 ? `<div class="note">최근 15건만 보여 줍니다.</div>` : "");
    })() : ""));

  // S
  html += card("cardS", "S. 기체 타임라인", "기체마다 첫 기록~마지막 기록 · ○ 청구 · ● 소모(클수록 많이) · 줄을 누르면 그 기체 선택",
    timelineChart(tl, W, ac));

  // T
  const tList = top.map(o => ({ key: o.pn, label: o.pn, v: o.v, avg: o.avg, right: o.avg ? `평균의 ${(o.v / o.avg).toFixed(1)}배` : "", rightColor: o.avg && o.v / o.avg >= 2 ? C.warn : null }));
  html += card("cardT", `T. ${esc(ac)} — 많이 쓴 PN`, "검은 눈금 = 기체 평균 · 평균의 2배 이상이면 빨강",
    hbars(tList, W, { prefix: "T", unit, aria: "기체의 PN별 사용량과 평균", labelW: 140, rightW: 86 }));

  // U
  const opt = v => acs.map(x => `<option value="${esc(x)}" ${x === v ? "selected" : ""}>${esc(x)}</option>`).join("");
  html += card("cardU", "U. 두 기체 비교 — 공정별 소모", "비슷한 작업인데 어디서 차이가 나는지",
    `<div class="filters" style="margin-bottom:8px"><select class="field" id="cmpA">${opt(a)}</select><span class="muted">vs</span><select class="field" id="cmpB">${opt(b)}</select></div>`
    + butterfly(U, W, a, b, unit));
  return html;
}
