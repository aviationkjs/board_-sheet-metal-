// 자재 분석 계산 (화면과 분리 — 숫자만 다룹니다)
import { normPn } from "./stats-keys.js?v=20261202b";

const DAY = 864e5;

// monthly 트리 → 한 줄씩 { ym, kind, key, process, pn, category, unit, count, qty, days, users }
export function flatten(monthly) {
  const rows = [];
  for (const [ym, kinds] of Object.entries(monthly || {}))
    for (const [kind, groups] of Object.entries(kinds || {}))
      for (const [key, g] of Object.entries(groups || {}))
        rows.push({ ym, kind, key, ...g, count: Number(g.count) || 0, qty: Number(g.qty) || 0 });
  return rows;
}

export const monthsOf = rows => [...new Set(rows.map(r => r.ym))].sort();
export const unitsOf = rows => [...new Set(rows.map(r => r.unit || "단위없음"))].sort();

// 최근 n개월 (자료가 있는 마지막 달 기준). n=0 이면 전체
export function periodMonths(allMonths, n) {
  if (!allMonths.length) return [];
  if (!n) return allMonths;
  const [y, m] = allMonths.at(-1).split("-").map(Number);
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

// metric: "count" 또는 "qty:EA" 처럼 단위가 붙은 수량 (단위가 다른 묶음은 빼고 셈)
export function valueOf(r, metric) {
  if (metric === "count") return r.count;
  const unit = metric.slice(4);
  return (r.unit || "단위없음") === unit ? r.qty : 0;
}

const inCat = (r, cat) => !cat || r.category === cat;

// A. 공정별 청구 vs 소모
export function byProcess(rows, months, metric, cat) {
  const set = new Set(months), m = new Map();
  for (const r of rows) {
    if (!set.has(r.ym) || !inCat(r, cat)) continue;
    const v = valueOf(r, metric);
    if (!v) continue;
    const o = m.get(r.process) ?? { process: r.process, req: 0, use: 0 };
    o[r.kind] += v;
    m.set(r.process, o);
  }
  return [...m.values()].sort((a, b) => (b.req + b.use) - (a.req + a.use) || a.process.localeCompare(b.process));
}

// B. 월별 추이 (process 가 비면 전체)
export function trend(rows, months, metric, cat, process) {
  const idx = new Map(months.map((ym, i) => [ym, i]));
  const out = months.map(ym => ({ ym, req: 0, use: 0 }));
  for (const r of rows) {
    if (!idx.has(r.ym) || !inCat(r, cat) || (process && r.process !== process)) continue;
    out[idx.get(r.ym)][r.kind] += valueOf(r, metric);
  }
  return out;
}

// C·D. 청구 주기 — 같은 공정 + 같은 PN(정규화) 의 청구일 간격. 구분과 기간 필터는 적용 안 함(전체 기간)
export const MIN_REQ = 3;
export function cycles(rows, now = Date.now()) {
  const m = new Map();
  for (const r of rows) {
    if (r.kind !== "req") continue;
    const id = `${r.process}|${normPn(r.pn)}`;
    const o = m.get(id) ?? { process: r.process, pn: r.pn, dates: new Set(), count: 0 };
    for (const [d, c] of Object.entries(r.days || {})) {
      o.dates.add(Date.parse(`${r.ym}-${d}T00:00:00+09:00`));
      o.count += Number(c) || 0;
    }
    m.set(id, o);
  }
  const ok = [], short = [];
  for (const o of m.values()) {
    const ds = [...o.dates].sort((a, b) => a - b);
    const base = { process: o.process, pn: o.pn, n: ds.length, count: o.count, last: ds.at(-1) };
    if (ds.length < MIN_REQ) { short.push(base); continue; }
    const gaps = ds.slice(1).map((t, i) => Math.round((t - ds[i]) / DAY));
    const avg = (ds.at(-1) - ds[0]) / DAY / (ds.length - 1);
    const next = ds.at(-1) + Math.round(avg) * DAY;
    ok.push({ ...base, avg, min: Math.min(...gaps), max: Math.max(...gaps), next, daysLeft: Math.floor((next - now) / DAY) });
  }
  ok.sort((a, b) => a.avg - b.avg);
  short.sort((a, b) => a.process.localeCompare(b.process));
  return { ok, short };
}

export const catCount = (rows, months) => {
  const set = new Set(months), c = { 성능: 0, 수명: 0, 미분류: 0 };
  for (const r of rows) if (set.has(r.ym)) c[r.category] = (c[r.category] || 0) + r.count;
  return c;
};

// 사람 한 명의 값: 묶음 안 users[이름] 의 count / qty (단위가 다르면 0)
function userValue(r, u, metric) {
  if (metric === "count") return Number(u.count) || 0;
  return (r.unit || "단위없음") === metric.slice(4) ? Number(u.qty) || 0 : 0;
}

// E·F. 구분 하나(성능/수명)의 사람별 청구·소모
export function byUser(rows, months, metric, cat) {
  const set = new Set(months), m = new Map();
  for (const r of rows) {
    if (!set.has(r.ym) || r.category !== cat) continue;
    for (const [name, u] of Object.entries(r.users || {})) {
      const v = userValue(r, u, metric);
      if (!v) continue;
      const o = m.get(name) ?? { name, req: 0, use: 0 };
      o[r.kind] += v;
      m.set(name, o);
    }
  }
  return [...m.values()].sort((a, b) => (b.use + b.req) - (a.use + a.req) || a.name.localeCompare(b.name));
}

// G. 공정별 성능·수명·미분류 몫 (청구+소모 합)
export function catByProcess(rows, months, metric) {
  const set = new Set(months), m = new Map();
  for (const r of rows) {
    if (!set.has(r.ym)) continue;
    const v = valueOf(r, metric);
    if (!v) continue;
    const o = m.get(r.process) ?? { process: r.process, 성능: 0, 수명: 0, 미분류: 0 };
    o[r.category] = (o[r.category] || 0) + v;
    m.set(r.process, o);
  }
  return [...m.values()].sort((a, b) => a.process.localeCompare(b.process));
}

// H. 한 사람의 공정·PN·구분별 내역
export function personDetail(rows, months, metric, name) {
  const set = new Set(months), m = new Map();
  for (const r of rows) {
    if (!set.has(r.ym)) continue;
    const u = r.users && r.users[name];
    if (!u) continue;
    const v = userValue(r, u, metric);
    if (!v) continue;
    const id = `${r.process}|${r.pn}|${r.category}`;
    const o = m.get(id) ?? { process: r.process, pn: r.pn, category: r.category, req: 0, use: 0 };
    o[r.kind] += v;
    m.set(id, o);
  }
  return [...m.values()].sort((a, b) => (b.req + b.use) - (a.req + a.use));
}

// 데이터 품질: 미분류가 있는 공정, 단위가 섞인 공정·PN
export function quality(rows, months) {
  const set = new Set(months), unc = new Map(), units = new Map();
  for (const r of rows) {
    if (!set.has(r.ym)) continue;
    if (r.category === "미분류") unc.set(r.process, (unc.get(r.process) || 0) + r.count);
    const k = `${r.process} · ${r.pn}`;
    (units.get(k) ?? units.set(k, new Set()).get(k)).add(r.unit || "단위없음");
  }
  return {
    unclassified: [...unc.entries()].sort().map(([process, count]) => ({ process, count })),
    mixedUnits: [...units.entries()].filter(([, s]) => s.size > 1).map(([k, s]) => ({ key: k, units: [...s] })),
  };
}
