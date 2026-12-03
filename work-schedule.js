// 작업 간트 × 자재 원장 분석 (G1~G5, 진단 X11~X14). 화면 없음 — 간트 화면과 자재 분석이 같이 씁니다.
// 실적은 [시작][완료] 버튼 시각이 있으면 그것을, 없으면 원장의 그 넘버 첫·마지막 소모일을 씁니다.
import { normPn, normProcess } from "./stats-keys.js?v=20261202b";
import { DAY, ymdOf, toNum, workAdd, workDiff, diffDays, planEnd, bufEnd, criticalSet, addDays, tsOf } from "./gantt-engine.js?v=20261203";

export const HOLDS = ["자재", "공구", "인력", "결함발견", "서류", "기타"];
const STALE = 7 * DAY;                 // 마지막 소모 뒤 7일 넘게 기록이 없으면 끝난 것으로 봄 (완료 버튼이 없을 때)

const groupNo = rows => {
  const m = new Map();
  for (const r of rows) if (r.no) { if (!m.has(r.no)) m.set(r.no, []); m.get(r.no).push(r); }
  return m;
};

// 작업 하나의 실적
export function actualOf(t, rows, now, skip = true) {
  const today = ymdOf(now);
  const uses = rows.filter(r => r.k === "use").sort((a, b) => a.ts - b.ts);
  const reqs = rows.filter(r => r.k === "req");
  const startTs = t.startAt || (uses[0] && uses[0].ts) || null;
  const lastUse = uses.length ? uses.at(-1).ts : null;
  const pe = planEnd(t, skip), be = bufEnd(t, skip);
  const done = !!t.doneAt || (!!lastUse && now - lastUse > STALE && toNum(pe) < toNum(today));
  const endTs = t.doneAt || (done ? lastUse : null);
  const aStart = startTs ? ymdOf(startTs) : null;
  const aEnd = done ? ymdOf(endTs) : aStart ? today : null;
  let delay = 0;
  if (done) delay = Math.max(0, workDiff(be, aEnd, skip));
  else if (toNum(today) > toNum(be)) delay = workDiff(be, today, skip);       // 아직 안 끝났는데 계획(버퍼 포함)이 지남
  const lateStart = !aStart && toNum(today) > toNum(t.start) ? workDiff(t.start, today, skip) : 0;
  const status = done ? "완료" : t.hold ? "보류" : aStart ? "진행" : "계획";   // 끝난 작업의 hold 는 지연 사유 기록으로 남음
  // 예상 종료: 끝났으면 실제, 진행 중이면 계획과 오늘 중 늦은 쪽, 계획이면 계획
  const projEnd = done ? aEnd : toNum(today) > toNum(be) && status !== "계획" ? today : be;
  const actualDays = aStart && aEnd ? workDiff(aStart, aEnd, skip) + 1 : null;
  // 그 기간 처리 안 된(또는 계획 끝난 뒤에야 처리된) 청구
  // 계획 기간 안에 청구했는데 계획 끝날 때까지 처리 안 된 청구
  const beTs = tsOf(be) + DAY;
  const pendingReq = reqs.filter(r => r.ts <= beTs && (!r.hAt || r.hAt > beTs));
  return { uses, reqs, aStart, aEnd, done, delay, lateStart, status, projEnd, actualDays, pendingReq, planEnd: pe, bufEnd: be };
}

// 전체 일정 + 주경로
export function schedule(tasks, rows, now = Date.now(), skip = true) {
  const byNo = groupNo(rows);
  const list = Object.entries(tasks || {}).filter(([, t]) => t && t.start && t.ac).map(([id, t]) => {
    const a = actualOf(t, byNo.get(t.no) || [], now, skip);
    return { id, ...t, cat: t.cat || "", a };
  });
  const map = Object.fromEntries(list.map(o => [o.id, o]));
  const crit = criticalSet(map, id => map[id].a.projEnd, skip);
  list.forEach(o => { o.crit = crit.has(o.id); });
  return list.sort((x, y) => x.ac.localeCompare(y.ac) || (x.order ?? 0) - (y.order ?? 0) || x.process.localeCompare(y.process));
}

// 기체별 요약: 계획 종료 vs 예상 종료
export function aircraftSummary(list) {
  const m = new Map();
  for (const o of list) {
    const s = m.get(o.ac) || { ac: o.ac, start: o.start, planEnd: o.a.bufEnd, projEnd: o.a.projEnd, n: 0, done: 0, delayed: 0, hold: 0 };
    if (toNum(o.start) < toNum(s.start)) s.start = o.start;
    if (toNum(o.a.bufEnd) > toNum(s.planEnd)) s.planEnd = o.a.bufEnd;
    if (toNum(o.a.projEnd) > toNum(s.projEnd)) s.projEnd = o.a.projEnd;
    s.n++; if (o.a.done) s.done++; if (o.a.delay > 0) s.delayed++; if (o.hold) s.hold++;
    m.set(o.ac, s);
  }
  return [...m.values()].map(s => ({ ...s, slip: Math.max(0, diffDays(s.planEnd, s.projEnd)), complete: s.done === s.n }))
    .sort((a, b) => toNum(a.start) - toNum(b.start));
}

/* ── 키트: 같은 공정을 한 다른 넘버들의 평균 소모 → 이번 넘버 예상 필요량 ── */
export function stockMap(items) {
  const m = new Map();
  for (const it of Object.values(items || {})) if (it && it.partNo) m.set(normPn(it.partNo), { qty: Number(it.qty) || 0, unit: it.unit || "", minQty: Number(it.minQty) || 0 });
  return m;
}
export function kitFor(t, rows, stock, max = 8) {
  const proc = normProcess(t.process);
  const per = new Map();                       // no → Map(pn → qty)
  const unitOf = new Map(), label = new Map();
  for (const r of rows) {
    if (r.k !== "use" || !r.no || r.no === t.no || normProcess(r.process) !== proc) continue;
    const k = normPn(r.pn);
    if (!per.has(r.no)) per.set(r.no, new Map());
    per.get(r.no).set(k, (per.get(r.no).get(k) || 0) + r.qty);
    unitOf.set(k, r.unit || ""); if (!label.has(k)) label.set(k, r.pn);
  }
  const n = per.size;
  if (!n) return { n: 0, list: [], ready: null };
  const tot = new Map(), cnt = new Map();
  for (const m of per.values()) for (const [k, q] of m) { tot.set(k, (tot.get(k) || 0) + q); cnt.set(k, (cnt.get(k) || 0) + 1); }
  const list = [...tot.entries()].filter(([k]) => cnt.get(k) / n >= 0.3)
    .map(([k, q]) => {
      const need = Math.ceil(q / n), s = stock.get(k);
      return { pn: label.get(k), key: k, unit: unitOf.get(k), need, stock: s ? s.qty : null, ok: s ? s.qty >= need : null };
    })
    .sort((a, b) => b.need - a.need).slice(0, max);
  const known = list.filter(o => o.stock !== null);
  const needSum = known.reduce((s, o) => s + o.need, 0);
  const ready = t.kitAt ? 1 : known.length ? known.reduce((s, o) => s + Math.min(o.stock, o.need), 0) / needSum : null;
  return { n, list, ready };
}
export const readyLevel = r => r === null || r === undefined ? "none" : r >= 0.95 ? "good" : r >= 0.7 ? "warn" : "bad";

/* G1 · G2: 다음 N일 안에 시작할 작업과 키트, PN별 합계 */
export function upcoming(list, rows, items, now = Date.now(), days = 14) {
  const today = ymdOf(now), until = addDays(today, days);
  const stock = stockMap(items);
  // 재고는 먼저 시작하는 작업부터 차례로 나눠 줌 → 뒤 작업일수록 준비율이 떨어질 수 있음
  const left = new Map([...stock].map(([k, v]) => [k, { ...v }]));
  const tasks = list.filter(o => o.a.status === "계획" && toNum(o.start) >= toNum(today) && toNum(o.start) <= toNum(until))
    .sort((a, b) => toNum(a.start) - toNum(b.start) || (a.order ?? 0) - (b.order ?? 0))
    .map(o => {
      const kit = kitFor(o, rows, left);
      if (!o.kitAt) for (const k of kit.list) { const s = left.get(k.key); if (s) s.qty = Math.max(0, s.qty - k.need); }
      const dIn = diffDays(today, o.start);
      return { ...o, kit, dIn, gate: dIn <= 1 ? "D-1" : dIn <= 7 ? "D-7" : "D-14" };
    });
  const need = new Map();
  for (const o of tasks) {
    if (o.kitAt) continue;                     // 키트 준비 끝난 건 빼고
    for (const k of o.kit.list) {
      const g = need.get(k.key) || { pn: k.pn, unit: k.unit, need: 0, stock: stock.has(k.key) ? stock.get(k.key).qty : null, nos: [] };
      g.need += k.need; g.nos.push(o.no); need.set(k.key, g);
    }
  }
  const pns = [...need.values()].map(g => ({ ...g, short: g.stock === null ? null : Math.max(0, g.need - g.stock) }))
    .sort((a, b) => (b.short ?? -1) - (a.short ?? -1) || b.need - a.need);
  return { tasks, pns };
}

/* G3: 공정별 계획 작업일 vs 실제 작업일, 지연률 */
export function tat(list) {
  const m = new Map();
  for (const o of list) {
    if (!o.a.done || !o.a.actualDays) continue;
    const g = m.get(o.process) || { process: o.process, n: 0, plan: 0, act: 0, late: 0, delay: 0 };
    g.n++; g.plan += (o.days || 0) + (Number(o.buf) || 0); g.act += o.a.actualDays;
    if (o.a.delay > 0) { g.late++; g.delay += o.a.delay; }
    m.set(o.process, g);
  }
  return [...m.values()].map(g => ({ ...g, plan: g.plan / g.n, act: g.act / g.n, rate: g.late / g.n, avgDelay: g.late ? g.delay / g.late : 0 }))
    .sort((a, b) => a.process.localeCompare(b.process));
}

/* G4: 지연·보류 원인 파레토 + 그 기간 처리 안 된 청구와 겹침 */
export function holdReasons(list) {
  const late = list.filter(o => o.a.delay > 0 || o.hold);
  const cnt = new Map(HOLDS.map(h => [h, 0])); cnt.set("미기록", 0);
  let withReq = 0;
  for (const o of late) {
    cnt.set(o.hold || "미기록", cnt.get(o.hold || "미기록") + 1);
    if (o.a.pendingReq.length) withReq++;
  }
  const bars = [...cnt.entries()].map(([k, n]) => ({ k, n })).filter(o => o.n).sort((a, b) => b.n - a.n);
  return { n: late.length, bars, withReq, share: late.length ? withReq / late.length : 0 };
}

/* G5: 일정 밖 소모 — [시작][완료] 기록 앞뒤 3일을 넘어 찍힌 소모 (넘버 잘못 적었을 가능성) */
export function outside(list) {
  const out = [];
  for (const o of list) {
    const s = o.startAt ? o.startAt - 3 * DAY : null, e = o.doneAt ? o.doneAt + 3 * DAY : null;
    if (!s && !e) continue;
    for (const r of o.a.uses) if ((s && r.ts < s) || (e && r.ts > e)) out.push({ no: o.no, ts: r.ts, pn: r.pn, qty: r.qty, user: r.user, after: !!(e && r.ts > e) });
  }
  return out.sort((a, b) => b.ts - a.ts);
}

// 공정별 재작업·파손 비율 (X14 용)
function reworkShare(rows) {
  const m = new Map();
  for (const r of rows) {
    if (r.k !== "use") continue;
    const p = normProcess(r.process), g = m.get(p) || { n: 0, bad: 0 };
    g.n++; if (r.reason === "재작업" || r.reason === "파손") g.bad++; m.set(p, g);
  }
  return m;
}

/* 한 번에: 화면·진단이 쓰는 묶음 */
export function analyze(tasks, rows, items, now = Date.now(), skip = true) {
  const list = schedule(tasks, rows, now, skip);
  return { list, acs: aircraftSummary(list), up: upcoming(list, rows, items, now), tat: tat(list), hold: holdReasons(list), out: outside(list), rw: reworkShare(rows), now };
}

/* ── 진단 X11~X14 (analytics-diagnose.js 형식의 카드) ── */
export function scheduleDx(S) {
  if (!S || !S.list.length) return [];
  const cards = [];
  const nos = arr => arr.slice(0, 4).map(o => o.no).join(", ") + (arr.length > 4 ? ` 외 ${arr.length - 4}건` : "");
  const ev = (grade, text) => ({ grade, text });

  // X11 자재 때문에 일정 지연
  const mat = S.list.filter(o => o.a.delay > 0 && (o.hold === "자재" || (!o.hold && o.a.pendingReq.length)));
  if (mat.length) {
    const pns = [...new Set(mat.flatMap(o => o.a.pendingReq.map(r => r.pn)))].slice(0, 4);
    const avg = mat.reduce((s, o) => s + o.a.delay, 0) / mat.length;
    cards.push({ id: "X11", key: "mat", grade: "주의", title: "자재 때문에 일정이 밀리고 있어요",
      summary: `${mat.length}개 작업이 평균 ${Math.round(avg * 10) / 10}일 늦었고, 그 기간 처리 안 된 청구가 겹쳐요.`,
      evidence: [ev("주의", `지연 넘버: ${nos(mat)}`), ...(pns.length ? [ev("주의", `걸린 PN: ${pns.join(", ")}`)] : []),
                 ev("참고", `지연·보류 작업 중 그 기간 처리 안 된 청구가 있던 비율 ${Math.round(S.hold.share * 100)}%`)],
      causes: ["작업 시작 직전에야 청구 (청구~처리 기간보다 늦게 시작)", "최소 재고가 실제 소모 속도보다 낮음", "B/S 처리처럼 조달이 긴 품목이 섞임"],
      checks: ["지연 넘버의 청구일과 처리일 (근거 → O 처리까지 걸린 날)", "걸린 PN의 최소 재고와 조달 기간 (V 재청구 예측)"],
      actions: ["공정 시작 D-14에 키트 목록으로 미리 청구", "걸린 PN의 최소 재고를 올리고 조달 기간을 다시 입력"],
      go: { tab: "ac", card: "cardY" }, score: 3 * (3 + Math.min(3, mat.length)) });
  }
  // X12 키트 미준비 착수 위험
  const risk = S.up.tasks.filter(o => o.dIn <= 7 && !o.kitAt && o.kit.ready !== null && o.kit.ready < 0.95);
  if (risk.length) {
    const short = S.up.pns.filter(p => p.short > 0).slice(0, 4);
    cards.push({ id: "X12", key: "kit", grade: "주의", title: "일주일 안에 시작할 작업의 자재가 모자라요",
      summary: `${risk.length}개 작업의 키트 준비율이 95% 아래예요. ${short.length ? `부족: ${short.map(p => `${p.pn} ${p.short}${p.unit}`).join(", ")}` : ""}`,
      evidence: risk.slice(0, 4).map(o => ev("주의", `${o.no} · ${o.start} 시작 · 준비율 ${Math.round(o.kit.ready * 100)}%`)),
      causes: ["다음 작업 자재를 일정 기준으로 미리 보지 않음", "재고가 최소 재고 근처"],
      checks: ["작업 간트 → 막대를 눌러 키트 목록 확인", "현장·개인 보관 중인 남은 자재"],
      actions: ["키트 목록 그대로 오늘 청구", "준비가 끝나면 막대에서 [키트 준비] 누르기"],
      go: { tab: "basic", card: "cardW" }, score: 3 * (3 + Math.min(3, risk.length)) });
  }
  // X13 주경로 밀림 → 기체 완료일 이동
  const slip = S.acs.filter(a => !a.complete && a.slip > 0);
  if (slip.length) {
    const crit = S.list.filter(o => o.crit && o.a.delay > 0 && slip.some(a => a.ac === o.ac));
    cards.push({ id: "X13", key: "crit", grade: "주의", title: "주경로 작업이 밀려 기체 완료일이 늦어져요",
      summary: slip.slice(0, 3).map(a => `${a.ac} ${a.slip}일`).join(", ") + " 늦어질 것으로 보여요.",
      evidence: crit.slice(0, 4).map(o => ev("주의", `${o.no} ${o.a.delay}일 지연 (주경로)`)),
      causes: ["앞 공정 지연이 뒤 공정에 그대로 전파", "주경로 공정에 인력·자재가 먼저 배정되지 않음"],
      checks: ["작업 간트의 굵은 테두리(주경로) 막대", "뒤 공정 중 앞당길 수 있는 준비 작업"],
      actions: ["주경로 공정에 인력·자재 먼저 배정", "뒤 공정 자재를 지금 키트로 준비해 착수 지연 막기"],
      go: { tab: "ac", card: "cardY" }, score: 3 * (2 + Math.min(3, slip.length)) });
  }
  // X14 재작업 많은데 버퍼 없는 공정
  const buf = S.tat.filter(g => g.avgDelay >= 1 && g.rate >= 0.3 && (S.rw.get(g.process)?.bad || 0) / (S.rw.get(g.process)?.n || 1) >= 0.18)
    .filter(g => !S.list.some(o => o.process === g.process && Number(o.buf) > 0));
  if (buf.length) {
    cards.push({ id: "X14", key: "buf", grade: "참고", title: "재작업이 잦은 공정에 여유일이 없어요",
      summary: [...buf].sort((a, b) => b.avgDelay - a.avgDelay).slice(0, 3).map(g => `${g.process} 공정 평균 ${Math.round(g.avgDelay)}일 지연`).join(", ") + (buf.length > 3 ? ` 외 ${buf.length - 3}개` : "") + ". 비계획 작업을 흡수할 버퍼가 없어요.",
      evidence: buf.map(g => ev("참고", `${g.process}: 재작업·파손 ${Math.round(S.rw.get(g.process).bad / S.rw.get(g.process).n * 100)}% · 지연률 ${Math.round(g.rate * 100)}%`)),
      causes: ["계획 작업일을 정상 작업 기준으로만 잡음", "결함 발견·재작업 시간을 일정에 넣지 않음"],
      checks: ["그 공정의 결함 발견·재작업 기록"],
      actions: buf.map(g => `${g.process} 공정 버퍼 ${Math.max(1, Math.round(g.avgDelay))}일 (또는 기체 끝에 모아서)`),
      go: { tab: "ac", card: "cardY" }, score: 2 * (2 + Math.min(3, buf.length)) });
  }
  return cards;
}
