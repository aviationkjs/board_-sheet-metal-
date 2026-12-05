// 공구 분석 (공구1~7, 진단 X16·X18·X19·X20) — 자동 공구통 기록에서 계산. 화면 없음.
// 공구통 기록 한 줄 = { ts 일시, toolId 공구ID, outBy 불출자, inBy 반납자, work 작업현황(넘버), endTs 종료일시, box 공구통 }
import { DAY, ymdOf, tsOf, addDays, isWeekend, toNum, diffDays, planEnd, bufEnd } from "./gantt-engine.js?v=20261203";

export const WORK_START = 8, WORK_END = 17;              // 근무 시간 (KST 08~17시)
const SLOT = 15 * 60e3, SLOTS_PER_DAY = (WORK_END - WORK_START) * 4;
const H = 3600e3;
export const typeOf = id => String(id || "").split("-")[0];
export const procOf = work => { const m = /^[A-Za-z0-9]+-(\d{3})$/.exec(work || ""); return m ? m[1] : null; };
export const acOf = work => { const m = /^([A-Za-z0-9]+)-\d{3}$/.exec(work || ""); return m ? m[1] : null; };
export const fmtTs = ts => { if (!ts) return ""; const d = new Date(ts + 9 * H).toISOString(); return `${d.slice(5, 10).replace("-", "/")} ${d.slice(11, 16)}`; };
export const hoursStr = h => h >= 24 ? `${Math.floor(h / 24)}일 ${Math.round(h % 24)}시간` : `${Math.round(h * 10) / 10}시간`;

export function flattenLog(tree) {
  return Object.entries(tree || {}).map(([k, x]) => ({ k, ...x })).filter(x => x && x.ts && x.toolId).sort((a, b) => a.ts - b.ts);
}
// 종류별 묶음 (이름은 공구 목록에서)
export function typesOf(items) {
  const m = new Map();
  for (const [id, it] of Object.entries(items || {})) {
    const t = typeOf(id), g = m.get(t) || { type: t, name: it.name || t, kind: it.kind || "일반", ids: [] };
    g.ids.push(id); m.set(t, g);
  }
  return m;
}
const dayStart = ymd => tsOf(ymd) - 9 * H + WORK_START * H;          // 그날 08:00 KST
const isCalExpired = (it, ts) => it && it.calDue && ts > tsOf(it.calDue) + 15 * H;   // 만료일 하루가 끝난 뒤

/* ── 지금 ── */
export function current(items, log, now = Date.now()) {
  const out = log.filter(x => !x.endTs || x.endTs > now);
  const today = ymdOf(now);
  const cal = Object.entries(items || {}).filter(([, it]) => it.calDue).map(([id, it]) => ({ id, ...it, left: diffDays(today, it.calDue) }))
    .sort((a, b) => a.left - b.left);
  return {
    out: out.map(x => ({ ...x, hours: (now - x.ts) / H, long: now - x.ts > 24 * H })).sort((a, b) => a.ts - b.ts),
    expired: cal.filter(c => c.left < 0), soon: cal.filter(c => c.left >= 0 && c.left <= 20), cal,
    total: Object.keys(items || {}).length,
  };
}

/* ── 공구1 · 공구2: 근무 시간을 15분 칸으로 나눠 종류별 '나가 있는 개수'를 셈 ── */
export function occupancy(items, log, from, to, now = Date.now()) {
  const types = typesOf(items);
  const days = [];
  for (let d = from; toNum(d) <= toNum(to); d = addDays(d, 1)) if (!isWeekend(d)) days.push(d);
  const idx = new Map(days.map((d, i) => [d, i]));
  const N = days.length * SLOTS_PER_DAY;
  const cnt = new Map([...types.keys()].map(t => [t, new Uint8Array(N)]));
  const t0 = tsOf(from) - 9 * H;
  for (const x of log) {
    const c = cnt.get(typeOf(x.toolId)); if (!c) continue;
    const s = x.ts, e = Math.min(x.endTs || now, now, tsOf(to) + 15 * H);
    if (e <= tsOf(from) - 9 * H) continue;
    for (let t = Math.max(s, t0); t < e; t += SLOT) {
      const d = ymdOf(t), i = idx.get(d); if (i === undefined) continue;
      const hour = new Date(t + 9 * H).getUTCHours(), min = new Date(t + 9 * H).getUTCMinutes();
      if (hour < WORK_START || hour >= WORK_END) continue;
      c[i * SLOTS_PER_DAY + (hour - WORK_START) * 4 + Math.floor(min / 15)]++;
    }
  }
  const workH = days.length * (WORK_END - WORK_START);
  const qty = [...types.values()].map(g => {
    const c = cnt.get(g.type), n = g.ids.length;
    let max = 0, sat = 0, busy = 0;
    for (let i = 0; i < N; i++) { const v = Math.min(c[i], n); if (v > max) max = v; if (v >= n) sat++; busy += v; }
    const util = workH ? busy * 0.25 / (n * workH) : 0, satH = sat * 0.25;
    // 하나뿐인 공구는 쓰기만 해도 '다 나감'이라 기준을 높게 (20%), 여러 개면 10%
    const level = satH / Math.max(1, workH) >= (n === 1 ? 0.2 : 0.1) ? "부족" : util < 0.05 ? "남음" : "적정";
    return { ...g, n, max, util, satH, satShare: workH ? satH / workH : 0, level };
  }).sort((a, b) => (b.level === "부족") - (a.level === "부족") || b.satShare - a.satShare || b.util - a.util);
  // 요일(월~금) × 시간(8~16) 평균 나가 있는 개수 (전체)
  const heat = Array.from({ length: 5 }, () => Array(WORK_END - WORK_START).fill(0)), hn = Array(5).fill(0);
  days.forEach((d, i) => {
    const w = new Date(toNum(d) * DAY).getUTCDay() - 1; if (w < 0 || w > 4) return; hn[w]++;
    for (let s = 0; s < SLOTS_PER_DAY; s++) { let v = 0; for (const c of cnt.values()) v += c[i * SLOTS_PER_DAY + s]; heat[w][Math.floor(s / 4)] += v / 4; }
  });
  heat.forEach((row, w) => row.forEach((v, h) => { row[h] = hn[w] ? v / hn[w] : 0; }));
  return { qty, heat, days: days.length, workH };
}

/* ── 공구3: 공정 × 공구 종류 — 그 공정 넘버 중 몇 %가 썼나 → 필요 공구 제안 ── */
export function procProfile(log, items) {
  const types = typesOf(items);
  const byProc = new Map();
  for (const x of log) {
    const p = procOf(x.work); if (!p) continue;
    const g = byProc.get(p) || { proc: p, nos: new Set(), t: new Map() };
    g.nos.add(x.work);
    const t = typeOf(x.toolId), tt = g.t.get(t) || { type: t, nos: new Set(), n: 0, h: 0 };
    tt.nos.add(x.work); tt.n++; tt.h += ((x.endTs || x.ts + 2 * H) - x.ts) / H;
    g.t.set(t, tt); byProc.set(p, g);
  }
  return [...byProc.values()].sort((a, b) => a.proc.localeCompare(b.proc)).map(g => ({
    proc: g.proc, nos: g.nos.size,
    tools: [...g.t.values()].map(t => ({ type: t.type, name: types.get(t.type)?.name || t.type, share: t.nos.size / g.nos.size, n: t.n, h: t.h }))
      .sort((a, b) => b.share - a.share),
  })).map(g => ({ ...g, need: g.tools.filter(t => t.share >= 0.5).map(t => t.type) }));
}
// 저장된 필요 공구(tools/need)가 있으면 그것, 없으면 기록에서 뽑은 것
export function needMap(profile, saved) {
  const m = new Map(profile.map(p => [p.proc, p.need]));
  for (const [p, v] of Object.entries(saved || {})) m.set(p, Object.keys(v || {}).filter(k => v[k] > 0));
  return m;
}

/* ── 공구4: 작업(넘버)별 공구 사용 시간 ── */
export function byWork(log) {
  const m = new Map();
  for (const x of log) {
    if (!procOf(x.work)) continue;
    const g = m.get(x.work) || { no: x.work, ac: acOf(x.work), proc: procOf(x.work), h: 0, n: 0, first: x.ts, last: x.endTs || x.ts, tools: new Set(), people: new Set() };
    g.h += ((x.endTs || x.ts) - x.ts) / H; g.n++; g.tools.add(typeOf(x.toolId)); g.people.add(x.outBy);
    g.first = Math.min(g.first, x.ts); g.last = Math.max(g.last, x.endTs || x.ts);
    m.set(x.work, g);
  }
  return [...m.values()].map(g => ({ ...g, days: diffDays(ymdOf(g.first), ymdOf(g.last)) + 1, tools: [...g.tools], people: g.people.size }));
}

/* ── 공구5: 관리 점검 ── */
export function checks(items, log, now = Date.now()) {
  const out = [];
  for (const x of log) {
    const it = items?.[x.toolId];
    if (isCalExpired(it, x.ts)) out.push({ k: "교정 만료 뒤 불출", lv: "bad", x, note: `교정 만료 ${it.calDue}` });
    const dur = (x.endTs || now) - x.ts;
    if (!x.endTs && dur > 24 * H) out.push({ k: "안 돌아옴", lv: "bad", x, note: `${hoursStr(dur / H)}째` });
    else if (x.endTs && dur > 24 * H) out.push({ k: "24시간 넘김", lv: "warn", x, note: hoursStr(dur / H) });
    if (x.inBy && x.inBy !== x.outBy) out.push({ k: "인계 반납", lv: "info", x, note: `→ ${x.inBy}` });
    if (!x.work) out.push({ k: "작업현황 없음", lv: "warn", x, note: "" });
  }
  const order = { bad: 0, warn: 1, info: 2 };
  return out.sort((a, b) => order[a.lv] - order[b.lv] || b.x.ts - a.x.ts);
}

/* ── 작업일정에서 날짜별 '그날 할 작업' ── */
function activeTasks(tasks, ymd) {
  return Object.values(tasks || {}).filter(t => t && t.start && !t.doneAt && toNum(ymd) >= toNum(t.start) && toNum(ymd) <= toNum(bufEnd(t)));
}

/* ── 공구7: 다음 2주 날마다 필요한 공구 vs 쓸 수 있는 공구 ── */
export function demand(items, log, tasks, need, now = Date.now(), days = 14) {
  const types = typesOf(items);
  const today = ymdOf(now);
  const stillOut = new Map();                                  // 안 돌아온 공구 → 그 종류에서 빠짐
  for (const x of log) if (!x.endTs && now - x.ts > 24 * H) stillOut.set(x.toolId, true);
  const rows = [];
  for (let d = today, k = 0; k < days; d = addDays(d, 1)) {
    if (isWeekend(d)) continue; k++;
    const act = activeTasks(tasks, d);
    const req = new Map();
    for (const t of act) for (const ty of need.get(t.process) || []) req.set(ty, (req.get(ty) || 0) + 1);
    const cells = [...req.entries()].map(([ty, r]) => {
      const g = types.get(ty); if (!g) return null;
      const ok = g.ids.filter(id => !stillOut.has(id) && !isCalExpired(items[id], dayStart(d)));
      // 작업 하나가 하루 종일 쥐고 있지 않음 → 동시 필요 = 작업 수의 절반(올림)
      const want = Math.ceil(r / 2);
      return { type: ty, name: g.name, want, have: ok.length, short: Math.max(0, want - ok.length), tasks: r };
    }).filter(Boolean);
    rows.push({ d, n: act.length, cells });
  }
  return rows;
}

/* ── 공구6: 교정 일정 — 90일 안 만료, 그 전 주 중 수요가 가장 적은 주를 제안 ── */
export function calPlan(items, tasks, need, now = Date.now()) {
  const today = ymdOf(now);
  const out = [];
  for (const [id, it] of Object.entries(items || {})) {
    if (!it.calDue) continue;
    const left = diffDays(today, it.calDue);
    if (left > 90) continue;
    const ty = typeOf(id);
    const weeks = [];
    let w = addDays(today, 7 - ((new Date(toNum(today) * DAY).getUTCDay() + 6) % 7));  // 다음 주 월요일부터
    while (toNum(w) <= toNum(it.calDue) && weeks.length < 13) {
      let dem = 0;
      for (let i = 0; i < 5; i++) for (const t of activeTasks(tasks, addDays(w, i))) if ((need.get(t.process) || []).includes(ty)) dem++;
      weeks.push({ w, dem });
      w = addDays(w, 7);
    }
    const best = left < 7 ? null : [...weeks].sort((a, b) => a.dem - b.dem || toNum(a.w) - toNum(b.w))[0] || null;
    out.push({ id, name: it.name, calDue: it.calDue, left, weeks, best });
  }
  return out.sort((a, b) => a.left - b.left);
}

/* ── 한 번에 ── */
export function analyzeTools({ items, logTree, tasks, savedNeed, now = Date.now(), months = 3 }) {
  const log = flattenLog(logTree);
  const to = ymdOf(now), from = addDays(to, -30 * months);
  const inRange = log.filter(x => x.ts >= tsOf(from) - 9 * H);
  const profile = procProfile(inRange.length ? inRange : log, items);
  const need = needMap(profile, savedNeed);
  return {
    log, inRange, from, to, now,
    cur: current(items, log, now),
    occ: occupancy(items, inRange, from, to, now),
    profile, need,
    work: byWork(inRange),
    checks: checks(items, inRange, now),
    demand: demand(items, log, tasks, need, now),
    cal: calPlan(items, tasks, need, now),
  };
}

/* ── 진단 X16 · X18 · X19 · X20 (analytics-diagnose 카드 형식) ── */
export function toolDx(T, S) {
  if (!T || !T.log.length) return [];
  const cards = [];
  const ev = (grade, text) => ({ grade, text });
  // X16 7일 안 작업에 필요한 공구를 못 씀 (교정 만료·안 돌아옴·수량)
  const soon = T.demand.slice(0, 5).flatMap(r => r.cells.filter(c => c.short > 0).map(c => ({ ...c, d: r.d })));
  const expNeed = T.cur.expired.filter(c => [...T.need.values()].some(v => v.includes(typeOf(c.id))));
  if (soon.length) {
    const types = [...new Set(soon.map(c => c.name))];
    cards.push({ id: "X16", key: "tool-start", grade: "주의", title: "공구 때문에 작업을 시작 못 할 수 있어요",
      summary: `${types.slice(0, 3).join(", ")}이(가) 일주일 안에 모자라요.`,
      evidence: soon.slice(0, 4).map(c => ev("주의", `${c.d.slice(5)} ${c.name}: 필요 ${c.want} / 쓸 수 있는 것 ${c.have}`)),
      causes: ["안 돌아온 공구가 있음", "같은 날 같은 공구를 쓰는 작업이 겹침", "교정 만료로 빠진 공구"],
      checks: ["공구 현황 → 지금 밖에 있는 공구", "작업일정에서 그 날짜 작업"],
      actions: ["안 돌아온 공구 반납 요청", "겹치는 작업 하나를 하루 미루기", "다른 공구통에서 옮기기"],
      go: { href: "tools.html#an" }, score: 3 * (3 + Math.min(3, soon.length)) });
  }
  // X16c 교정 만료 (3등급: 대체 공구가 있으면 작업은 안 막힘)
  if (expNeed.length) {
    cards.push({ id: "X16c", key: "tool-cal", grade: "참고", title: "작업에 쓰는 공구의 교정이 지났어요",
      summary: `${expNeed.map(c => `${c.id} ${c.name}`).join(", ")} — 교정 보내고 대체 공구로 작업하세요.`,
      evidence: expNeed.slice(0, 3).map(c => ev("참고", `${c.id} 교정 만료 ${c.calDue}`)),
      causes: ["교정 일정 관리 누락"], checks: ["공구 현황 → 교정 일정", "공구5 관리 점검(만료 뒤 불출)"],
      actions: ["바로 교정 보내기", "대체 공구 확보"], go: { href: "tools.html#an" }, score: 2 * (1 + Math.min(3, expNeed.length)) });
  }
  // X19 수량이 모자라는 공구
  const lack = T.occ.qty.filter(q => q.level === "부족");
  if (lack.length) {
    cards.push({ id: "X19", key: "tool-qty", grade: "주의", title: "수량이 모자라는 공구가 있어요",
      summary: lack.slice(0, 3).map(q => `${q.name}(${q.n}개)는 근무 시간의 ${Math.round(q.satShare * 100)}% 동안 다 나가 있었어요`).join(", ") + ".",
      evidence: lack.slice(0, 3).map(q => ev("주의", `${q.name}: 보유 ${q.n} · 최대 동시 ${q.max} · 가동률 ${Math.round(q.util * 100)}%`)),
      causes: ["작업이 몰리는 시간에 같은 공구가 필요함", "쓰고 바로 반납하지 않음"],
      checks: ["공구2 붐비는 시간", "공구4 작업별 사용 시간"],
      actions: [`${lack[0].name} 1~2개 추가`, "다른 공구통의 같은 공구 옮기기", "작업 시작 시간을 나눠 몰림 줄이기"],
      go: { href: "tools.html#an" }, score: 3 * (2 + Math.min(3, lack.length)) });
  }
  // X18 공구가 숨은 지연 원인
  if (S && S.list) {
    const lackTypes = new Set(lack.map(q => q.type));
    const late = S.list.filter(o => o.a.delay > 0 && (o.hold === "공구" || (T.need.get(o.process) || []).some(t => lackTypes.has(t))));
    if (late.length) cards.push({ id: "X18", key: "tool-delay", grade: "참고", title: "공구가 지연 원인일 수 있어요",
      summary: `늦어진 작업 ${late.length}개가 '공구' 사유이거나 모자라는 공구가 필요한 공정이에요.`,
      evidence: late.slice(0, 4).map(o => ev("참고", `${o.no} ${o.a.delay}일 지연${o.hold ? ` · 사유 ${o.hold}` : ""}`)),
      causes: ["공구 대기가 '자재'나 '인력' 지연으로 묻힘"],
      checks: ["그 작업 기간의 공구 '다 나간 시간'"],
      actions: ["보류 사유를 '공구'로 정확히 남기기", "부족 공구 수량 늘리기"],
      go: { tab: "ac", card: "cardZ" }, score: 1 + Math.min(3, late.length) });
  }
  // X20 놀고 있는 공구
  const idle = T.occ.qty.filter(q => q.level === "남음" && (q.n >= 2 || q.kind === "교정"));
  if (idle.length) cards.push({ id: "X20", key: "tool-idle", grade: "참고", title: "거의 안 쓰는 공구가 있어요",
    summary: idle.slice(0, 3).map(q => `${q.name}(${q.n}개) 가동률 ${Math.round(q.util * 100)}%`).join(", ") + ".",
    evidence: idle.slice(0, 4).map(q => ev("참고", `${q.name}: 최대 동시 ${q.max} / 보유 ${q.n}${q.kind === "교정" ? " · 교정비 나감" : ""}`)),
    causes: ["필요보다 많이 보유", "다른 공구로 대체됨"],
    checks: ["최근 6개월로 넓혀서 다시 보기"],
    actions: ["수량 줄이거나 다른 팀과 공유", "교정 공구는 '사용 전 교정'으로 바꿔 교정비 줄이기"],
    go: { href: "tools.html#an" }, score: 2 * (1 + Math.min(3, idle.length)) });
  return cards;
}

/* 작업 하나의 공구 준비: 필요 공구 종류마다 [시작일]에 쓸 수 있는 개수 (교정 만료·안 돌아온 공구 제외) */
export function toolReady(T, items, proc, start, end, now = Date.now()) {
  const types = typesOf(items);
  const still = new Set(T.log.filter(x => !x.endTs && now - x.ts > 24 * H).map(x => x.toolId));
  const list = (T.need.get(proc) || []).map(ty => {
    const g = types.get(ty); if (!g) return null;
    const okStart = g.ids.filter(id => !still.has(id) && !isCalExpired(items[id], dayStart(start)));
    const okEnd = okStart.filter(id => !isCalExpired(items[id], dayStart(end)));
    return { type: ty, name: g.name, n: g.ids.length, ok: okStart.length, okEnd: okEnd.length };
  }).filter(Boolean);
  const level = !list.length ? "none" : list.some(x => x.ok === 0) ? "bad" : list.some(x => x.okEnd < x.ok || x.ok < x.n) ? "warn" : "good";
  return { list, level };
}
