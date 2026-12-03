// AI 인사이트 (규칙 기반) — 분석 화면이 이미 계산한 숫자를 규칙으로 읽어 문장으로 만듭니다.
// 외부 AI 를 부르지 않습니다. 문장 목록·조건·기준값은 기획서 'AI 인사이트' 탭과 같습니다 (ID 도 같음).
import * as L from "./analytics-ledger.js?v=20261202b";
import { normPn } from "./stats-keys.js?v=20261202b";

const DAY = 864e5;
export const INSIGHT_DEFAULTS = {
  minN: 5,          // 비율 문장을 내는 최소 건수
  spike: 2,         // 급증 배수 (앞 3개월 평균 대비)
  drop: 0.4,        // 급감 비율
  minAvg: 5,        // 급증·급감을 보는 최소 평균
  lowRatio: 0.8, highRatio: 1.2,   // 공정 청구 대비 소모
  userLow: 0.7,     // 사람 청구 대비 소모
  conc: 0.7,        // 한 사람 몰림
  rework: 0.25,     // 재작업·파손
  acRatio: 2,       // 기체 × 공정 이상 배수
  slowDays: 7,      // 처리 느림
  staleDays: 7,     // 미처리·대기 오래됨
  orderSoon: 7,     // 주문 임박
  idleDays: 90,     // 안 쓰는 재고
  overDays: 180,    // 과다 재고
  silentDays: 14,   // 입력 없음 경고
  perGrade: 5,      // 등급(주의·참고·좋음·정보)마다 보일 최대 개수
};
export const INSIGHT_LABELS = {
  minN: "비율 문장을 내는 최소 건수", spike: "급증 배수", drop: "급감 비율 (0~1)", minAvg: "급증·급감 최소 평균",
  lowRatio: "청구 대비 소모 낮음 (0~1)", highRatio: "청구 대비 소모 높음", userLow: "사람 청구 대비 소모 낮음 (0~1)",
  conc: "한 사람 몰림 (0~1)", rework: "재작업·파손 높음 (0~1)", acRatio: "기체 × 공정 이상 배수", slowDays: "처리 느림 (일)",
  staleDays: "미처리·대기 오래됨 (일)", orderSoon: "주문 임박 (일)", idleDays: "안 쓰는 재고 (일)", overDays: "과다 재고 (일치)",
  silentDays: "입력 없음 경고 (일)", perGrade: "등급마다 보일 최대 개수",
};
const GRADE_W = { 주의: 3, 참고: 2, 좋음: 1.5, 정보: 1 };
export const AREA = { S: "전체", P: "공정", U: "사람", A: "기체·넘버", M: "PN·재고", C: "청구 주기", R: "청구 처리", Q: "사유·품질", T: "시기", J: "성능·수명", D: "데이터 품질", G: "좋은 신호" };

const pct = v => Math.round(v * 100);
const r1 = v => Math.round(v * 10) / 10;
const nf = v => (Math.round(v * 10) / 10).toLocaleString("ko-KR");
const kst = ts => new Date(ts + 9 * 3600e3);
const mon = ym => `${Number(ym.slice(5))}월`;
const clamp = (v, a = 1, b = 5) => Math.max(a, Math.min(b, v));
const group = (rows, key) => { const m = new Map(); for (const r of rows) { const k = key(r); if (k === undefined || k === null || k === "") continue; (m.get(k) || m.set(k, []).get(k)).push(r); } return m; };
const sumV = (rows, metric) => rows.reduce((s, r) => s + L.val(r, metric), 0);
const josa = (w, a, b) => { const c = String(w).charCodeAt(String(w).length - 1); if (c < 0xac00 || c > 0xd7a3) return /[013678lmnr]$/i.test(String(w)) ? a : b; return (c - 0xac00) % 28 ? a : b; };
const 이가 = w => w + josa(w, "이", "가"), 은는 = w => w + josa(w, "은", "는"), 을를 = w => w + josa(w, "을", "를"), 과와 = w => w + josa(w, "과", "와");

/**
 * ctx = { all (원장 전체), rows (기간·구분 거른 원장), months, allMonths, metric, unit, name, canSee, me, items,
 *         pendingReq [{ts,no,pn}], pendingUse [{ts}], users {id:{team}}, statsTotal, cyc (stats 주기), isTest, tab, cfg, now }
 */
export function buildInsights(ctx) {
  const c = { ...INSIGHT_DEFAULTS, ...(ctx.cfg || {}) };
  const { all, rows, metric, unit, name, canSee, me } = ctx;
  const now = ctx.now || Date.now();
  const months = ctx.months, allM = ctx.allMonths;
  const last = allM.at(-1), prev3 = allM.slice(-4, -1), prevM = allM.at(-2);
  const U = unit === "건" ? "건" : unit;          // " EA" 처럼 앞에 빈칸, 건수 기준이면 "건"
  const out = [];
  const add = (id, grade, text, o = {}) => out.push({ id, area: id.replace(/\d+/g, ""), grade, text, mag: clamp(o.mag ?? 1), rec: o.rec ?? 0.8,
    target: o.target ?? id, go: o.go || null, who: o.who || "all", d: o.d || {} });
  const use = rows.filter(r => r.k === "use"), req = rows.filter(r => r.k === "req");
  const allUse = all.filter(r => r.k === "use"), allReq = all.filter(r => r.k === "req");
  const range = months.length > 1 ? `${months[0]} ~ ${months.at(-1)}` : (months[0] || "");
  const monthSum = (list, ym) => sumV(list.filter(r => r.ym === ym), metric);
  const avgPrev = list => prev3.length ? prev3.reduce((s, ym) => s + monthSum(list, ym), 0) / prev3.length : 0;
  const personal = (user, text, me_text) => user === me ? { who: "self", text: me_text } : canSee ? { who: "priv", text } : null;

  if (ctx.isTest) add("D11", "정보", "지금은 테스트 데이터예요. 아래 문장은 실제 수치가 아니에요.", { mag: 5, rec: 1 });
  if (!rows.length && !all.length) return finish();

  /* ---------- S 전체 ---------- */
  const reqQ = sumV(req, metric), useQ = sumV(use, metric);
  add("S1", "정보", `${range} 동안 청구 ${req.length}건·${nf(reqQ)}${U}, 소모 ${use.length}건·${nf(useQ)}${U}${reqQ ? `, 청구 대비 소모 ${pct(useQ / reqQ)}%예요.` : "예요."}`, { mag: 5, rec: 1 });
  if (prevM) {
    const a = monthSum(allUse, prevM), b = monthSum(allUse, last);
    if (a > 0 && Math.abs(b - a) / a >= 0.3) add("S2", "참고", `지난달보다 소모가 ${pct(Math.abs(b - a) / a)}% ${b > a ? "늘었어요" : "줄었어요"} (${nf(a)} → ${nf(b)}${U}).`, { mag: Math.abs(b - a) / a * 3, rec: 1, go: { tab: "basic", card: "cardB" } });
  }
  if (months.length >= 3) {
    const ms = months.map(ym => [ym, monthSum(use, ym)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
    if (ms.length >= 3) add("S3", "정보", `가장 많이 쓴 달은 ${mon(ms[0][0])}(${nf(ms[0][1])}${U}), 가장 적게 쓴 달은 ${mon(ms.at(-1)[0])}(${nf(ms.at(-1)[1])}${U})이에요.`, { go: { tab: "basic", card: "cardB" } });
  }
  const lastUseTs = allUse.length ? allUse.at(-1).ts : 0, lastReqTs = allReq.length ? allReq.at(-1).ts : 0;
  if (!ctx.isTest && lastUseTs && now - lastUseTs > c.silentDays * DAY) add("S4", "주의", `최근 ${c.silentDays}일 동안 소모 기록이 없어요. 입력이 빠지고 있지 않은지 확인해 보세요.`, { mag: 3, rec: 1 });
  if (!ctx.isTest && lastReqTs && now - lastReqTs > c.silentDays * DAY) add("S5", "참고", `최근 ${c.silentDays}일 동안 청구가 없어요.`, { mag: 2, rec: 1 });

  /* ---------- P 공정 ---------- */
  const byProcUse = group(use, r => r.process), byProcReq = group(req, r => r.process), allProcUse = group(allUse, r => r.process);
  const procTot = [...byProcUse].map(([p, l]) => [p, sumV(l, metric)]).sort((a, b) => b[1] - a[1]);
  if (procTot.length && useQ) add("P1", "정보", `${procTot[0][0]} 공정이 전체 소모의 ${pct(procTot[0][1] / useQ)}%로 가장 많아요.`, { target: "P:" + procTot[0][0], go: { tab: "basic", card: "cardA" } });
  const procs = new Set([...byProcUse.keys(), ...byProcReq.keys()]);
  const goodProcs = [];
  for (const p of procs) {
    const rl = byProcReq.get(p) || [], ul = byProcUse.get(p) || [];
    const rq = sumV(rl, metric), uq = sumV(ul, metric);
    const go = { tab: "basic", card: "cardA" };
    if (rl.length >= c.minN && rq > 0) {
      const ratio = uq / rq;
      if (uq === 0) add("P9", "주의", `${p} 공정은 청구 ${rl.length}건이 있는데 소모 기록이 없어요.`, { mag: 3, target: "P:" + p, go });
      else if (ratio < c.lowRatio) add("P2", "주의", `${p} 공정은 청구한 양의 ${pct(ratio)}%만 썼어요. 남는 자재가 쌓이고 있을 수 있어요.`, { d: { proc: p, ratio }, mag: (c.lowRatio - ratio) * 10, target: "P:" + p, go });
      else if (ratio > c.highRatio) add("P3", "주의", `${p} 공정은 청구보다 ${pct(ratio - 1)}% 더 썼어요. 재고에서 꺼내 쓰고 있어요.`, { d: { proc: p, ratio }, mag: (ratio - c.highRatio) * 10, target: "P:" + p, go });
      else if (ratio >= 0.9 && ratio <= 1.1) goodProcs.push([p, ratio]);
    }
  }
  for (const [p, l] of allProcUse) {
    const cur = monthSum(l, last), avg = avgPrev(l), go = { tab: "cross", card: "cardM" };
    if (avg >= c.minAvg && cur >= avg * c.spike) add("P4", "주의", `${p} 공정 소모가 ${mon(last)}에 평소의 ${r1(cur / avg)}배예요 (${nf(avg)} → ${nf(cur)}${U}).`, { d: { proc: p, x: cur / avg }, mag: cur / avg, rec: 1, target: "P:" + p, go: { ...go, sel: { proc: p } } });
    else if (avg >= c.minAvg && cur <= avg * c.drop) add("P5", "참고", `${p} 공정 소모가 평소의 ${pct(cur / avg)}%로 줄었어요 (${nf(avg)} → ${nf(cur)}${U}).`, { mag: (1 - cur / avg) * 4, rec: 1, target: "P:" + p, go: { tab: "basic", card: "cardB" } });
    const s = allM.slice(-4).map(ym => monthSum(l, ym));
    if (s.length === 4 && s[0] > 0 && s[1] > s[0] && s[2] > s[1] && s[3] > s[2]) add("P6", "참고", `${p} 공정 소모가 3개월 연속 늘고 있어요 (${nf(s[0])} → ${nf(s[3])}${U}).`, { mag: s[3] / s[0], rec: 1, target: "P:" + p, go: { tab: "basic", card: "cardB" } });
  }
  for (const o of L.topShareByProcess(rows, metric)) {
    if (o.top.share >= c.conc && (byProcUse.get(o.process) || []).length >= c.minN)
      add("P7", "주의", `${o.process} 공정은 ${이가(name(o.top.user))} ${pct(o.top.share)}%를 써요. 작업이 한 사람에게 몰려 있어요.`, { d: { proc: o.process, user: o.top.user, share: o.top.share }, mag: o.top.share * 4, target: "P:" + o.process, go: { tab: "cross", card: "cardJ", sel: { proc: o.process } } });
  }
  for (const [p, l] of byProcUse) {
    const t = sumV(l, metric); if (!t) continue;
    const a = sumV(l.filter(r => r.cat === "성능"), metric) / t, b = sumV(l.filter(r => r.cat === "수명"), metric) / t;
    if (a >= 0.3 && b >= 0.3) add("P8", "참고", `${p} 공정은 성능 ${pct(a)}% · 수명 ${pct(b)}%로 섞여 있어요.`, { mag: 2, target: "P:" + p, go: { tab: "basic", card: "cardG" } });
  }

  /* ---------- U 사람 ---------- */
  const byUserUse = group(use, r => r.user), byUserReq = group(req, r => r.user), allUserUse = group(allUse, r => r.user);
  const userTot = [...byUserUse].map(([u, l]) => [u, sumV(l, metric)]).sort((a, b) => b[1] - a[1]);
  if (userTot.length && useQ) add("U1", "정보", `${이가(name(userTot[0][0]))} 가장 많이 썼어요 (${nf(userTot[0][1])}${U}, 전체의 ${pct(userTot[0][1] / useQ)}%).`, { target: "U:" + userTot[0][0], go: { tab: "cross", card: "cardI", sel: { user: userTot[0][0] } } });
  for (const [u, rl] of byUserReq) {
    const rq = sumV(rl, metric), uq = sumV(byUserUse.get(u) || [], metric);
    if (rl.length >= c.minN && rq > 0 && uq / rq < c.userLow) {
      const p = personal(u, `${은는(name(u))} 청구한 양의 ${pct(uq / rq)}%만 썼어요.`, `내가 청구한 양의 ${pct(uq / rq)}%만 썼어요.`);
      if (p) add("U2", "주의", p.text, { d: { user: u, ratio: uq / rq }, mag: (c.userLow - uq / rq) * 10, target: "U:" + u, who: p.who, go: { tab: "cross", card: "cardK", sel: { user: u } } });
    }
  }
  for (const [u, l] of allUserUse) {
    const cur = monthSum(l, last), avg = avgPrev(l);
    if (avg >= c.minAvg && cur >= avg * c.spike) {
      const p = personal(u, `${name(u)}의 ${mon(last)} 소모가 평소의 ${r1(cur / avg)}배예요 (${nf(avg)} → ${nf(cur)}${U}).`, `내 ${mon(last)} 소모가 평소의 ${r1(cur / avg)}배예요.`);
      if (p) add("U3", "주의", p.text, { d: { user: u, x: cur / avg }, mag: cur / avg, rec: 1, target: "U:" + u, who: p.who, go: { tab: "cross", card: "cardI", sel: { user: u } } });
    }
  }
  for (const [u, l] of byUserUse) {
    const t = sumV(l, metric); if (!t || l.length < c.minN) continue;
    const bp = [...group(l, r => r.process)].map(([p, x]) => [p, sumV(x, metric)]).sort((a, b) => b[1] - a[1]);
    if (bp[0] && bp[0][1] / t >= 0.9) add("U4", "참고", `${은는(name(u))} 거의 ${bp[0][0]} 공정만 맡고 있어요 (${pct(bp[0][1] / t)}%).`, { d: { user: u, proc: bp[0][0] }, mag: 2, target: "U:" + u, go: { tab: "cross", card: "cardI", sel: { user: u } } });
    if (bp.length > 5) add("U5", "정보", `${은는(name(u))} ${bp.length}개 공정을 오가며 써요.`, { target: "U:" + u, go: { tab: "cross", card: "cardI", sel: { user: u } } });
    const rs = l.filter(r => r.reason);
    if (rs.length >= c.minN) {
      const s = rs.filter(r => r.reason === "재작업" || r.reason === "파손").length / rs.length;
      if (s >= c.rework) { const p = personal(u, `${name(u)}의 소모 중 재작업·파손이 ${pct(s)}%예요.`, `내 소모 중 재작업·파손이 ${pct(s)}%예요.`); if (p) add("U6", "주의", p.text, { d: { user: u, s }, mag: s * 8, target: "U:" + u, who: p.who, go: { tab: "cross", card: "cardP" } }); }
    }
    const team = ctx.users && ctx.users[u] && ctx.users[u].team;
    if (team) {
      const other = team === "성능" ? "수명" : "성능";
      const s = sumV(l.filter(r => r.cat === other), metric) / t;
      if (s >= 0.3) add("U7", "참고", `${은는(name(u))} ${team} 소속인데 ${other} 작업이 ${pct(s)}%예요.`, { mag: 2, target: "U:" + u, go: { tab: "basic", card: "cardE" } });
    }
  }
  if (months.length) {
    const firstSeen = new Map(); for (const r of all) if (r.user && !firstSeen.has(r.user)) firstSeen.set(r.user, r.ym);
    const fresh = [...firstSeen].filter(([, ym]) => ym >= months[0] && ym !== allM[0]).length;
    if (fresh) add("U8", "정보", `이번 기간에 처음 기록된 작업자가 ${fresh}명 있어요.`);
  }

  /* ---------- A 기체 · 넘버 ---------- */
  const acRows = rows.filter(r => r.ac), acUse = acRows.filter(r => r.k === "use");
  if (acRows.length) {
    const Q = L.byAircraft(acRows, metric);
    const avgAc = Q.reduce((s, o) => s + o.use, 0) / Q.length;
    if (Q[0] && avgAc) add("A1", "정보", `${이가(Q[0].ac)} 가장 많이 썼어요 (${nf(Q[0].use)}${U}${Q[0].use / avgAc >= 1.2 ? `, 기체 평균의 ${r1(Q[0].use / avgAc)}배` : ""}).`, { target: "A:" + Q[0].ac, go: { tab: "ac", card: "cardQ", sel: { ac: Q[0].ac } } });
    const H = L.heat(acRows, r => r.ac, r => r.process, metric);
    for (const p of H.cols) {
      const vals = H.rows.map(a => H.cells.get(a + "|" + p) || 0), avg = vals.reduce((s, v) => s + v, 0) / vals.length;
      H.rows.forEach((a, i) => {
        const v = vals[i], others = (avg * vals.length - v) / Math.max(1, vals.length - 1);
        if (others > 0 && v >= c.minAvg && v >= others * c.acRatio)
          add("A2", "주의", `${a}의 ${p} 공정 소모가 다른 기체 평균의 ${r1(v / others)}배예요. 구조 상태 차이가 있는지 확인해 보세요.`, { d: { ac: a, proc: p, x: v / others }, mag: v / others, target: "A:" + a, go: { tab: "ac", card: "cardR", sel: { ac: a, rCell: { row: a, col: p } } } });
      });
    }
    for (const o of Q) {
      const top = L.topPnFor(acRows, o.ac, metric, 3).find(x => x.avg && x.v >= x.avg * c.acRatio && x.v >= c.minAvg);
      if (top) add("A3", "참고", `${은는(o.ac)} ${을를(top.pn)} 평균의 ${r1(top.v / top.avg)}배 썼어요.`, { mag: top.v / top.avg, target: "A:" + o.ac, go: { tab: "ac", card: "cardT", sel: { ac: o.ac } } });
    }
    const tl = L.timeline(all.filter(r => r.ac));
    const active = tl.filter(o => now - o.last <= 7 * DAY).map(o => o.ac);
    if (active.length) add("A4", "정보", `지금 작업 중인 기체: ${active.join(", ")} (${active.length}대).`, { go: { tab: "ac", card: "cardS" } });
    const spans = tl.map(o => (o.last - o.first) / DAY), avgSpan = spans.reduce((s, v) => s + v, 0) / Math.max(1, spans.length);
    tl.forEach((o, i) => { if (tl.length >= 3 && spans[i] >= avgSpan * 1.5 && spans[i] >= 14) add("A5", "참고", `${은는(o.ac)} 첫 기록부터 마지막 기록까지 ${Math.round(spans[i])}일이에요. 평균(${Math.round(avgSpan)}일)보다 길어요.`, { mag: spans[i] / avgSpan, target: "A:" + o.ac, go: { tab: "ac", card: "cardS", sel: { ac: o.ac } } }); });
    const byNo = [...group(acUse, r => r.no)].map(([n, l]) => [n, sumV(l, metric), l[0].ac, l[0].process]);
    const avgNo = byNo.reduce((s, x) => s + x[1], 0) / Math.max(1, byNo.length);
    byNo.filter(x => byNo.length >= 5 && x[1] >= avgNo * 3).sort((a, b) => b[1] - a[1]).slice(0, 2)
      .forEach(x => add("A6", "참고", `넘버 ${x[0]}의 소모가 넘버 평균의 ${r1(x[1] / avgNo)}배예요 (${nf(x[1])}${U}).`, { mag: x[1] / avgNo, target: "A:" + x[2], go: { tab: "ac", card: "cardR", sel: { ac: x[2], rCell: { row: x[2], col: x[3] } } } }));
    let best = null;
    for (const p of H.cols) {
      const v = H.rows.map(a => [a, H.cells.get(a + "|" + p) || 0]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
      if (v.length >= 2) { const r = v[0][1] / v.at(-1)[1]; if (r >= 3 && v.at(-1)[1] >= c.minAvg && (!best || r > best.r)) best = { r, a: v[0][0], b: v.at(-1)[0], p }; }
    }
    if (best) add("A7", "참고", `${과와(best.a)} ${은는(best.b)} ${best.p} 공정에서 ${r1(best.r)}배 차이가 나요.`, { mag: best.r / 2, target: "A7", go: { tab: "ac", card: "cardU", sel: { cmpA: best.a, cmpB: best.b } } });
    for (const [a, l] of group(acUse, r => r.ac)) {
      const rs = l.filter(r => r.reason); if (rs.length < c.minN) continue;
      const s = rs.filter(r => r.reason === "재작업" || r.reason === "파손").length / rs.length;
      if (s >= c.rework) add("A8", "주의", `${a}에서 재작업·파손 사유가 ${pct(s)}%예요.`, { d: { ac: a, s }, mag: s * 8, target: "A:" + a, go: { tab: "ac", card: "cardQ", sel: { ac: a } } });
    }
    const usedNo = new Set(all.filter(r => r.k === "use" && r.no).map(r => r.no));
    const waitNo = [...group(all.filter(r => r.k === "req" && r.no), r => r.no)].filter(([n, l]) => !usedNo.has(n) && now - l[0].ts > 14 * DAY);
    if (waitNo.length) add("A9", "참고", `청구 후 14일이 지났는데 소모 기록이 없는 넘버가 ${waitNo.length}개예요 (예: ${waitNo.slice(0, 3).map(x => x[0]).join(", ")}).`, { mag: Math.min(5, waitNo.length / 3) });
  }

  /* ---------- M PN · 재고 ---------- */
  const par = L.pareto(rows, metric, 999);
  if (par.list.length) add("M1", "정보", `PN ${par.count}개 중 ${par.n80}개가 사용량의 80%예요. 이 PN 재고를 먼저 챙기세요: ${par.list.slice(0, par.n80).slice(0, 4).map(o => o.pn).join(", ")}.`, { go: { tab: "cross", card: "cardL" } });
  const ro = L.reorder(ctx.items, all, now);
  for (const o of ro) {
    const go = { tab: "basic", card: "cardV" };
    if (isFinite(o.orderIn) && o.orderIn <= 0) add("M2", "주의", `${은는(o.pn)} 지금 주문해야 최소 재고(${nf(o.minQty)}) 아래로 안 내려가요. 조달 ${o.lead}일.`, { d: { pn: o.pn }, mag: 5, rec: 1, target: "M2", go });
    else if (isFinite(o.orderIn) && o.orderIn <= c.orderSoon) add("M3", "주의", `${은는(o.pn)} ${Math.ceil(o.orderIn)}일 안에 주문하세요 (${L.dayLabel(o.orderDate)}까지).`, { d: { pn: o.pn }, mag: 4, rec: 1, target: "M3", go });
    if (o.qty <= o.minQty) add("M4", "주의", `${o.pn} 재고가 최소 기준 아래예요 (현재 ${nf(o.qty)} / 최소 ${nf(o.minQty)}).`, { d: { pn: o.pn }, mag: 4, rec: 1, target: "M:" + normPn(o.pn), go });
    if (o.per > 0 && o.qty / o.per > c.overDays) add("M6", "참고", `${o.pn} 재고는 지금 속도로 ${Math.round(o.qty / o.per)}일 쓸 양이에요.`, { mag: 2, target: "M:" + normPn(o.pn), go });
  }
  const recentUse = new Set(all.filter(r => r.k === "use" && now - r.ts <= c.idleDays * DAY).map(r => normPn(r.pn)));
  for (const it of Object.values(ctx.items || {})) {
    if (!it || !(Number(it.qty) > 0) || !all.length) continue;
    if (!recentUse.has(normPn(it.partNo))) add("M5", "참고", `${은는(it.partNo)} ${c.idleDays}일 동안 안 썼어요. 재고 ${nf(Number(it.qty))}${it.unit ? " " + it.unit : ""}가 그대로예요.`, { mag: 2, target: "M:" + normPn(it.partNo), go: { tab: "basic", card: "cardV" } });
  }
  const hasStd = new Set(Object.values(ctx.items || {}).filter(it => it && it.minQty !== undefined && it.minQty !== null && it.minQty !== "").map(it => normPn(it.partNo)));
  const itemSet = new Set(Object.values(ctx.items || {}).filter(Boolean).map(it => normPn(it.partNo)));
  par.list.slice(0, par.n80).filter(o => itemSet.has(o.key) && !hasStd.has(o.key)).slice(0, 2)
    .forEach(o => add("M7", "참고", `많이 쓰는 ${o.pn}에 재고 기준이 없어요. 자재소모의 [기준]을 넣으면 주문 시점을 알려 드려요.`, { mag: 2, target: "M:" + o.key }));
  for (const a of L.anomalies(all.filter(r => !ctx.cat || r.cat === ctx.cat), allM, metric).filter(a => a.dim === "PN"))
    add("M8", "주의", `${a.label} 소모가 평소의 ${r1(a.ratio)}배예요 (${nf(a.avg)} → ${nf(a.cur)}${U}).`, { d: { pn: a.label, x: a.ratio }, mag: a.ratio, rec: 1, target: "M:" + a.key, go: { tab: "cross", card: "cardM" } });
  if (months.length && allM.length > months.length) {
    const first = new Map(); for (const r of all) { const k = normPn(r.pn); if (!first.has(k)) first.set(k, [r.ym, r.pn]); }
    const fresh = [...first.values()].filter(([ym]) => ym >= months[0]);
    if (fresh.length) add("M9", "정보", `이번 기간에 처음 쓰인 PN이 ${fresh.length}개 있어요: ${fresh.slice(0, 3).map(x => x[1]).join(", ")}${fresh.length > 3 ? " 외" : ""}.`);
  }
  if (itemSet.size) {
    const reqPn = [...group(req, r => normPn(r.pn))].filter(([k, l]) => !itemSet.has(k) && l.length >= c.minN).sort((a, b) => b[1].length - a[1].length);
    if (reqPn.length) add("M10", "참고", `${은는(reqPn[0][1][0].pn)} 자주 청구하는데(${reqPn[0][1].length}건) 자재소모 품목에 없어요. 재고 관리 대상인지 확인해 보세요.`, { mag: 2, target: "M:" + reqPn[0][0] });
  }

  /* ---------- C 청구 주기 ---------- */
  const cyc = ctx.cyc || { ok: [] };
  cyc.ok.filter(o => o.daysLeft < 0 && o.n >= 4 && -o.daysLeft >= o.avg * 0.5).sort((a, b) => a.daysLeft - b.daysLeft).slice(0, 3)
    .forEach(o => add("C1", "주의", `${o.process} · ${은는(o.pn)} 보통 ${Math.round(o.avg)}일마다 청구하는데 마지막 청구 후 ${Math.round((now - o.last) / DAY)}일이 지났어요.`, { d: { proc: o.process, pn: o.pn }, mag: 2 + Math.min(3, -o.daysLeft / o.avg), rec: 1, target: "C1", go: { tab: "basic", card: "cardD" } }));
  const soon = cyc.ok.filter(o => o.daysLeft >= 0 && o.daysLeft <= 7);
  if (soon.length) add("C2", "참고", `이번 주에 청구가 예상되는 자재가 ${soon.length}개예요: ${soon.slice(0, 3).map(o => `${o.process} ${o.pn}`).join(", ")}${soon.length > 3 ? " 외" : ""}.`, { mag: 2, rec: 1, go: { tab: "basic", card: "cardD" } });
  for (const [k, l] of group(allReq, r => r.process + "|" + normPn(r.pn))) {
    const ds = [...new Set(l.map(r => { const d = kst(r.ts); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); }))].sort((a, b) => a - b);
    if (ds.length < 6) continue;
    const gaps = ds.slice(1).map((t, i) => (t - ds[i]) / DAY), avg = gaps.reduce((s, v) => s + v, 0) / gaps.length, rec3 = gaps.slice(-3).reduce((s, v) => s + v, 0) / 3;
    const pn = l[0].pn, tgt = "C:" + l[0].process + pn;
    if (rec3 <= avg * 0.6) add("C3", "참고", `${pn} 청구 간격이 ${Math.round(avg)}일 → ${Math.round(rec3)}일로 짧아졌어요.`, { d: { pn }, mag: avg / Math.max(1, rec3), rec: 1, target: tgt, go: { tab: "basic", card: "cardC" } });
    else if (rec3 >= avg * 1.6) add("C4", "정보", `${pn} 청구 간격이 ${Math.round(avg)}일 → ${Math.round(rec3)}일로 길어졌어요.`, { target: tgt, go: { tab: "basic", card: "cardC" } });
    const mn = Math.max(1, Math.min(...gaps)), mx = Math.max(...gaps);
    if (mx / mn >= 4 && mx >= 14) add("C5", "참고", `${은는(pn)} 청구 간격이 ${Math.round(mn)}~${Math.round(mx)}일로 들쭉날쭉해요. 미리 쌓아 두기 어려운 자재예요.`, { mag: 1.5, target: tgt, go: { tab: "basic", card: "cardC" } });
  }

  /* ---------- R 청구 처리 ---------- */
  const lt = L.leadTimes(rows);
  const handled = req.filter(r => r.hAt), allAvg = handled.length ? handled.reduce((s, r) => s + (r.hAt - r.ts) / DAY, 0) / handled.length : 0;
  for (const o of lt) {
    if (o.n >= c.minN && (o.avg >= c.slowDays || (allAvg && o.avg >= allAvg * 2)))
      add("R1", "주의", `${o.process} 공정 청구는 처리까지 평균 ${r1(o.avg)}일 걸려요 (전체 평균 ${r1(allAvg)}일).`, { d: { proc: o.process, days: o.avg }, mag: o.avg / Math.max(1, allAvg), target: "P:" + o.process, go: { tab: "basic", card: "cardO" } });
    const tot = (o.res.FMS || 0) + (o.res.IR || 0) + (o.res.BS || 0);
    if (tot >= c.minN && (o.res.BS || 0) / tot >= 0.3) add("R4", "참고", `${o.process} 공정은 B/S 처리가 ${pct(o.res.BS / tot)}%예요.`, { d: { proc: o.process }, mag: 2, target: "R4:" + o.process, go: { tab: "basic", card: "cardO" } });
  }
  const pend = (ctx.pendingReq || []).filter(r => now - r.ts > c.staleDays * DAY).sort((a, b) => a.ts - b.ts);
  if (pend.length) add("R2", "주의", `처리 안 된 청구가 ${pend.length}건이고, 가장 오래된 건은 ${Math.floor((now - pend[0].ts) / DAY)}일째예요${pend[0].no ? ` (${pend[0].no} · ${pend[0].pn})` : ""}.`, { d: { n: pend.length }, mag: Math.min(5, 2 + pend.length / 3), rec: 1 });
  const ltOf = list => { const h = list.filter(r => r.hAt); return h.length ? h.reduce((s, r) => s + (r.hAt - r.ts) / DAY, 0) / h.length : null; };
  const ltNow = ltOf(allReq.filter(r => r.ym === last)), ltPrev = ltOf(allReq.filter(r => prev3.includes(r.ym)));
  if (ltNow !== null && ltPrev !== null) {
    if (ltNow - ltPrev >= 3) add("R3", "참고", `청구 처리가 평소보다 ${r1(ltNow - ltPrev)}일 늦어졌어요 (${r1(ltPrev)}일 → ${r1(ltNow)}일).`, { mag: 2, rec: 1, go: { tab: "basic", card: "cardO" } });
    if (ltPrev - ltNow >= 2) add("G2", "좋음", `청구 처리가 평소보다 ${r1(ltPrev - ltNow)}일 빨라졌어요 (${r1(ltPrev)}일 → ${r1(ltNow)}일).`, { mag: 2, rec: 1, go: { tab: "basic", card: "cardO" } });
  }
  const resShare = (list, k) => { const h = list.filter(r => r.res); return h.length ? h.filter(r => r.res === k).length / h.length : null; };
  for (const k of ["FMS", "IR", "BS"]) {
    const a = resShare(allReq.filter(r => prev3.includes(r.ym)), k), b = resShare(allReq.filter(r => r.ym === last), k);
    if (a !== null && b !== null && Math.abs(b - a) >= 0.15) add("R5", "참고", `${k === "BS" ? "B/S" : k} 처리 비율이 ${pct(a)}% → ${pct(b)}%로 바뀌었어요.`, { mag: Math.abs(b - a) * 8, rec: 1, target: "R5" });
  }
  const dup = [...group(req.filter(r => r.no), r => r.no + "|" + normPn(r.pn) + "|" + L.dayLabel(r.ts))].filter(([, l]) => l.length >= 2);
  if (dup.length) add("R6", "참고", `같은 날 같은 넘버·PN 청구가 ${dup.length}묶음 있어요 (예: ${dup[0][1][0].no} · ${dup[0][1][0].pn} ${dup[0][1].length}건). 중복 청구인지 확인해 보세요.`, { mag: 2 });

  /* ---------- Q 사유 · 품질 ---------- */
  for (const o of L.reasonsByProcess(rows)) {
    const s = (o.재작업 + o.파손) / o.total;
    if (o.total >= c.minN && s >= c.rework) add("Q1", "주의", `${o.process} 공정 소모의 ${pct(s)}%가 재작업·파손이에요. 실수 방지(미스테이크 프루핑) 대상으로 볼 만해요.`, { d: { proc: o.process, s }, mag: s * 8, target: "Q:" + o.process, go: { tab: "cross", card: "cardP" } });
  }
  const rsOf = list => { const x = list.filter(r => r.reason); return x.length >= c.minN ? x.filter(r => r.reason === "재작업" || r.reason === "파손").length / x.length : null; };
  const rwOf = list => { const x = list.filter(r => r.reason); return x.length >= c.minN ? x.filter(r => r.reason === "재작업").length / x.length : null; };
  const rwA = rwOf(allUse.filter(r => prev3.includes(r.ym))), rwB = rwOf(allUse.filter(r => r.ym === last));
  if (rwA !== null && rwB !== null && rwB - rwA >= 0.1) add("Q2", "주의", `재작업 비율이 ${pct(rwA)}% → ${pct(rwB)}%로 늘었어요.`, { mag: (rwB - rwA) * 15, rec: 1, go: { tab: "cross", card: "cardP" } });
  const rsA = rsOf(allUse.filter(r => prev3.includes(r.ym))), rsB = rsOf(allUse.filter(r => r.ym === last));
  if (rsA !== null && rsB !== null && rsA - rsB >= 0.1) add("Q5", "좋음", `재작업·파손 비율이 ${pct(rsA)}% → ${pct(rsB)}%로 줄었어요.`, { mag: (rsA - rsB) * 15, rec: 1, go: { tab: "cross", card: "cardP" } });
  for (const [k, l] of group(use.filter(r => r.reason === "파손"), r => normPn(r.pn)))
    if (l.length >= 3) add("Q3", "주의", `${이가(l[0].pn)} 파손 사유로 ${l.length}번 쓰였어요. 다루는 방법이나 보관을 확인해 보세요.`, { d: { pn: l[0].pn, n: l.length }, mag: Math.min(5, l.length / 1.5), target: "M:" + k, go: { tab: "cross", card: "cardP" } });
  const testQ = sumV(use.filter(r => r.reason === "시험"), metric);
  if (useQ && testQ / useQ >= 0.1) add("Q4", "참고", `시험 사유 소모가 ${pct(testQ / useQ)}%예요 (${nf(testQ)}${U}).`, { mag: 2, go: { tab: "cross", card: "cardP" } });

  /* ---------- T 시기 ---------- */
  const wd = L.weekday(rows), wk = [1, 2, 3, 4, 5].map(d => wd[d]), wkAvg = wk.reduce((s, v) => s + v, 0) / 5;
  if (req.length >= c.minN * 4 && wkAvg) {
    const top = [1, 2, 3, 4, 5].filter(d => wd[d] >= wkAvg * 1.5);
    if (top.length) add("T1", "참고", `청구가 ${top.map(d => L.WEEK[d]).join("·")}요일에 몰려요 (평일 평균의 ${r1(Math.max(...top.map(d => wd[d])) / wkAvg)}배).`, { mag: 2, go: { tab: "cross", card: "cardN" } });
  }
  if (req.length >= c.minN * 4) {
    const endM = req.filter(r => { const d = kst(r.ts); const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); return d.getUTCDate() > lastDay - 5; }).length;
    if (endM / req.length >= 0.35) add("T2", "참고", `청구의 ${pct(endM / req.length)}%가 월말 5일에 몰려요. 월말에 한꺼번에 청구하는 흐름인지 확인해 보세요.`, { d: { s: endM / req.length }, mag: 2, go: { tab: "cross", card: "cardN" } });
  }
  const weekend = rows.filter(r => { const d = kst(r.ts).getUTCDay(); return d === 0 || d === 6; }).length;
  if (weekend) add("T3", "정보", `주말에 기록이 ${weekend}건 있어요.`, { go: { tab: "cross", card: "cardN" } });
  const firstUse = new Map(); for (const r of allUse) { if (!r.no) continue; const k = r.no + "|" + normPn(r.pn); if (!firstUse.has(k)) firstUse.set(k, r.ts); }
  const lags = []; const longLag = [];
  for (const r of req) { if (!r.no) continue; const u = firstUse.get(r.no + "|" + normPn(r.pn)); if (u && u >= r.ts) { const d = (u - r.ts) / DAY; lags.push(d); if (d > 30) longLag.push([r, d]); } }
  if (lags.length >= c.minN) add("T4", "정보", `청구한 자재는 평균 ${r1(lags.reduce((s, v) => s + v, 0) / lags.length)}일 뒤에 쓰여요.`);
  if (longLag.length) { const [r, d] = longLag.sort((a, b) => b[1] - a[1])[0]; add("T5", "참고", `${r.no} · ${은는(r.pn)} 청구 후 ${Math.round(d)}일 뒤에야 쓰였어요${longLag.length > 1 ? ` (이런 건 ${longLag.length}개)` : ""}. 너무 일찍 청구한 건 아닌지 확인해 보세요.`, { mag: 2 }); }

  /* ---------- J 성능 · 수명 ---------- */
  if (useQ) {
    const a = sumV(use.filter(r => r.cat === "성능"), metric) / useQ, b = sumV(use.filter(r => r.cat === "수명"), metric) / useQ;
    add("J1", "정보", `성능 ${pct(a)}% · 수명 ${pct(b)}%로 썼어요.`, { go: { tab: "basic", card: "cardG" } });
    const shareOf = list => { const t = sumV(list, metric); return t ? sumV(list.filter(r => r.cat === "수명"), metric) / t : null; };
    const sA = shareOf(allUse.filter(r => prev3.includes(r.ym))), sB = shareOf(allUse.filter(r => r.ym === last));
    if (sA !== null && sB !== null && Math.abs(sB - sA) >= 0.15) add("J2", "참고", `수명 쪽 비율이 ${pct(sA)}% → ${pct(sB)}%로 바뀌었어요.`, { mag: Math.abs(sB - sA) * 8, rec: 1, go: { tab: "basic", card: "cardG" } });
    const per = cat => { const l = use.filter(r => r.cat === cat), n = new Set(l.map(r => r.user)).size; return n ? sumV(l, metric) / n : 0; };
    const pa = per("성능"), pb = per("수명");
    if (pa && pb && Math.max(pa, pb) / Math.min(pa, pb) >= 2) add("J3", "참고", `1인당 성능은 ${nf(pa)}, 수명은 ${nf(pb)}${U}를 써요.`, { mag: 1.5, go: { tab: "basic", card: "cardE" } });
    for (const cat of ["성능", "수명"]) {
      const l = use.filter(r => r.cat === cat), t = sumV(l, metric); if (!t) continue;
      const top = [...group(l, r => r.user)].map(([u, x]) => [u, sumV(x, metric)]).sort((a, b) => b[1] - a[1])[0];
      if (top && top[1] / t >= 0.5) { const p = personal(top[0], `${cat} 쪽은 ${이가(name(top[0]))} ${pct(top[1] / t)}%를 써요.`, `${cat} 쪽은 내가 ${pct(top[1] / t)}%를 써요.`); if (p) add("J4", "참고", p.text, { mag: 2, who: p.who, target: "U:" + top[0], go: { tab: "basic", card: cat === "성능" ? "cardE" : "cardF" } }); }
    }
  }

  /* ---------- D 데이터 품질 ---------- */
  const dq = [];
  if (rows.length) {
    const unc = rows.filter(r => r.cat === "미분류");
    if (unc.length / rows.length >= 0.05) { const mp = [...group(unc, r => r.process)].sort((a, b) => b[1].length - a[1].length)[0]; dq.push(add("D1", "참고", `구분(성능/수명)이 없는 기록이 ${pct(unc.length / rows.length)}%예요. 주로 ${mp[0]} 공정이에요.`, { mag: 2, go: { tab: "basic", card: "cardDQ" } })); }
    if (use.length >= c.minN && use.filter(r => !r.no).length / use.length >= 0.2) dq.push(add("D2", "참고", `소모의 ${pct(use.filter(r => !r.no).length / use.length)}%에 넘버가 없어 기체별 분석에서 빠져요.`, { mag: 2 }));
    const lost = [...new Set(rows.filter(r => r.no && !r.ac).map(r => r.no))];
    if (lost.length) dq.push(add("D3", "주의", `넘버 ${lost.length}개에서 기체를 못 찾았어요 (예: ${lost.slice(0, 2).join(", ")}). 데이터 관리에서 규칙을 확인해 주세요.`, { mag: 3 }));
    for (const [, l] of group(rows, r => normPn(r.pn))) {
      const units = [...new Set(l.map(r => r.unit || "단위없음"))];
      if (units.length > 1) { dq.push(add("D4", "참고", `${이가(l[0].pn)} ${units.join("·")}로 섞여 적혀 있어요. 수량 합계가 나뉘어 보여요.`, { mag: 1.5, target: "D4:" + normPn(l[0].pn), go: { tab: "basic", card: "cardDQ" } })); }
      const raws = [...new Set(l.map(r => r.pn))];
      if (raws.length > 1) dq.push(add("D5", "정보", `${이가(raws[0])} ${raws.length}가지로 적혀 있어요 (${raws.slice(0, 3).join(" / ")}). 분석은 하나로 묶었어요.`, { target: "D5:" + normPn(raws[0]) }));
    }
    const badProc = [...new Set(rows.map(r => r.process).filter(p => !/^\d{3}$/.test(p)))];
    if (badProc.length) dq.push(add("D6", "참고", `낯선 공정 값이 ${badProc.length}개 있어요: ${badProc.slice(0, 4).join(", ")}. 오타인지 확인해 보세요.`, { mag: 1.5 }));
    if (canSee && ctx.users) {
      const noTeam = [...new Set(rows.map(r => r.user))].filter(u => ctx.users[u] && !ctx.users[u].team);
      if (noTeam.length) dq.push(add("D7", "참고", `소속(성능/수명)이 없는 작업자가 ${noTeam.length}명이에요. 회원 관리에서 지정해 주세요.`, { mag: 1.5, who: "priv" }));
    }
    const recentUseRows = use.filter(r => r.ts >= Date.parse("2026-12-01T00:00:00+09:00"));
    if (recentUseRows.length >= c.minN && recentUseRows.filter(r => !r.reason).length / recentUseRows.length >= 0.3) dq.push(add("D9", "참고", `소모의 ${pct(recentUseRows.filter(r => !r.reason).length / recentUseRows.length)}%에 사유가 없어요.`, { mag: 1.5 }));
  }
  const pu = (ctx.pendingUse || []).filter(r => now - r.ts > c.staleDays * DAY).sort((a, b) => a.ts - b.ts);
  if (pu.length) dq.push(add("D8", "주의", `확인·감산 안 된 소모 대기가 ${pu.length}건, 가장 오래된 건은 ${Math.floor((now - pu[0].ts) / DAY)}일째예요. 확인이 늦으면 재고와 분석이 늦게 반영돼요.`, { mag: 3, rec: 1 }));
  if (me === "admin" && !ctx.isTest && ctx.statsTotal && all.length) {
    const lc = all.length, diff = Math.abs(lc - ctx.statsTotal) / ctx.statsTotal;
    if (diff > 0.05) add("D10", "참고", `원장(${lc}줄)과 월별 요약(${ctx.statsTotal}건)의 합계가 ${pct(diff)}% 달라요. 데이터 관리에서 원장 복원을 다시 해 보세요.`, { mag: 1.5, who: "priv" });
  }

  /* ---------- G 좋은 신호 ---------- */
  goodProcs.sort((a, b) => Math.abs(1 - a[1]) - Math.abs(1 - b[1])).slice(0, 1)
    .forEach(([p, r]) => add("G1", "좋음", `${p} 공정은 청구한 만큼 거의 정확히 썼어요 (${pct(r)}%).`, { mag: 2, go: { tab: "basic", card: "cardA" } }));
  if (ro.length && ro.every(o => !isFinite(o.orderIn) || o.orderIn > 30)) add("G3", "좋음", "재고 기준이 있는 품목은 모두 한 달 넘게 여유가 있어요.", { mag: 2, go: { tab: "basic", card: "cardV" } });
  if (all.length && !out.some(o => ["P4", "U3", "M8"].includes(o.id))) add("G4", "좋음", "이번 달은 크게 튄 곳이 없어요.", { mag: 1.5 });
  if (!ctx.isTest && (ctx.pendingReq || []).length + (ctx.pendingUse || []).length > 0 && !pend.length && !pu.length) add("G6", "좋음", "청구·소모 대기가 모두 제때 처리되고 있어요.", { mag: 1.5 });
  if (rows.length && !out.some(o => o.area === "D" && o.id !== "D5" && o.id !== "D11")) add("G7", "좋음", "입력이 깔끔해요 — 구분·넘버·단위가 빠진 기록이 거의 없어요.", { mag: 1.5 });
  if (cyc.ok.length && !cyc.ok.some(o => o.daysLeft < 0)) add("G8", "좋음", "예상일을 넘긴 청구가 없어요.", { mag: 1.5 });

  return finish();

  function finish() {
    const boost = { cross: ["P", "U", "Q"], ac: ["A"] }[ctx.tab] || [];
    out.forEach(o => { o.score = GRADE_W[o.grade] * o.mag * o.rec * (boost.includes(o.area) ? 1.5 : 1); });
    out.sort((a, b) => b.score - a.score);
    return out;
  }
}

// 보일 것 고르기: 요약(S1)·테스트 표시(D11)는 고정, 등급마다 점수 순 최대 n개 (같은 대상은 하나만)
export const GRADES = ["주의", "참고", "좋음", "정보"];
export function pickInsights(list, perGrade = INSIGHT_DEFAULTS.perGrade) {
  const pinned = list.filter(o => o.id === "D11" || o.id === "S1").sort((a, b) => (a.id === "D11" ? -1 : 1));
  const byGrade = {};
  for (const g of GRADES) {
    const seen = new Set(), pick = [];
    for (const o of list) {
      if (o.grade !== g || o.id === "S1" || o.id === "D11" || seen.has(o.target)) continue;
      seen.add(o.target); pick.push(o);
      if (pick.length >= perGrade) break;
    }
    byGrade[g] = { list: pick, total: list.filter(o => o.grade === g && o.id !== "S1" && o.id !== "D11").length };
  }
  return { pinned, byGrade, warn: byGrade["주의"].total };
}
