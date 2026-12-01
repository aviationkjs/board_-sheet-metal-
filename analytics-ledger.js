// 원장(ledger) 기반 계산 — '공정 × 사람', '기체별' 탭과 기본 탭의 O·V 블록
import { normPn, acOf, REASONS, ymd } from "./stats-keys.js?v=20261202b";

const DAY = 864e5;
const kstDate = ts => new Date(ts + 9 * 3600e3);

// 원장 트리 → 줄 목록 (+ ym, ac)
export function flattenLedger(tree, cfg) {
  const rows = [];
  for (const [ym, ids] of Object.entries(tree || {}))
    for (const [id, r] of Object.entries(ids || {}))
      if (r && r.k) rows.push({ id, ym, ...r, qty: Number(r.qty) || 0, cat: r.cat || "미분류", ac: acOf(r.no, cfg) });
  return rows.sort((a, b) => a.ts - b.ts);
}

export function val(r, metric) {
  if (metric === "count") return 1;
  return (r.unit || "단위없음") === metric.slice(4) ? r.qty : 0;
}

// 기간·구분으로 거름
export function pickRows(rows, months, cat) {
  const set = new Set(months);
  return rows.filter(r => set.has(r.ym) && (!cat || r.cat === cat));
}

const sumBy = (rows, keyFn, metric) => {
  const m = new Map();
  for (const r of rows) { const k = keyFn(r); if (!k) continue; const v = val(r, metric); if (v) m.set(k, (m.get(k) || 0) + v); }
  return m;
};

// 히트맵: 줄 × 칸 (소모 기준)
export function heat(rows, rowKey, colKey, metric) {
  const use = rows.filter(r => r.k === "use");
  const cells = new Map(), rt = new Map(), ct = new Map();
  for (const r of use) {
    const a = rowKey(r), b = colKey(r); if (!a || !b) continue;
    const v = val(r, metric); if (!v) continue;
    const k = a + "|" + b;
    cells.set(k, (cells.get(k) || 0) + v);
    rt.set(a, (rt.get(a) || 0) + v); ct.set(b, (ct.get(b) || 0) + v);
  }
  const rowsK = [...rt.keys()].sort((x, y) => rt.get(y) - rt.get(x));
  const colsK = [...ct.keys()].sort();
  return { rows: rowsK, cols: colsK, cells, max: Math.max(0, ...cells.values()), rowTotal: rt, colTotal: ct };
}

// J. 한 공정 안의 사람 비중 (소모)
export function shareIn(rows, process, metric) {
  const m = sumBy(rows.filter(r => r.k === "use" && r.process === process), r => r.user, metric);
  const total = [...m.values()].reduce((s, v) => s + v, 0);
  const list = [...m.entries()].map(([user, v]) => ({ user, v, share: total ? v / total : 0 })).sort((a, b) => b.v - a.v);
  return { total, list };
}
// 공정마다 상위 1인 비중
export function topShareByProcess(rows, metric) {
  const procs = [...new Set(rows.map(r => r.process))].sort();
  return procs.map(p => { const s = shareIn(rows, p, metric); return { process: p, top: s.list[0], total: s.total }; })
    .filter(o => o.top).sort((a, b) => b.top.share - a.top.share);
}

// K. 사람별 청구 vs 소모
export function reqUseByUser(rows, metric) {
  const m = new Map();
  for (const r of rows) {
    const v = val(r, metric); if (!v || !r.user) continue;
    const o = m.get(r.user) ?? { user: r.user, req: 0, use: 0 };
    o[r.k] += v; m.set(r.user, o);
  }
  return [...m.values()];
}

// P. 공정별 사유 (소모 건수 기준 — 사유는 건마다 붙으므로)
export function reasonsByProcess(rows) {
  const m = new Map();
  for (const r of rows) {
    if (r.k !== "use" || !r.reason) continue;
    const o = m.get(r.process) ?? { process: r.process, total: 0, ...Object.fromEntries(REASONS.map(x => [x, 0])) };
    o[r.reason] = (o[r.reason] || 0) + 1; o.total++;
    m.set(r.process, o);
  }
  return [...m.values()].sort((a, b) => a.process.localeCompare(b.process));
}
export function reasonRows(rows, process, reason) {
  return rows.filter(r => r.k === "use" && r.process === process && r.reason === reason);
}

// L. PN 파레토 (소모)
export function pareto(rows, metric, limit = 12) {
  const m = new Map(), name = new Map();
  for (const r of rows) {
    if (r.k !== "use") continue;
    const v = val(r, metric); if (!v) continue;
    const k = normPn(r.pn); m.set(k, (m.get(k) || 0) + v); if (!name.has(k)) name.set(k, r.pn);
  }
  const list = [...m.entries()].map(([k, v]) => ({ key: k, pn: name.get(k), v })).sort((a, b) => b.v - a.v);
  const total = list.reduce((s, o) => s + o.v, 0);
  let acc = 0;
  list.forEach(o => { acc += o.v; o.cum = total ? acc / total : 0; });
  const n80 = list.findIndex(o => o.cum >= 0.8) + 1;
  return { list: list.slice(0, limit), total, n80, count: list.length };
}

// N. 요일 · 달력 (청구 건수)
export const WEEK = ["일", "월", "화", "수", "목", "금", "토"];
export function weekday(rows) {
  const w = [0, 0, 0, 0, 0, 0, 0];
  for (const r of rows) if (r.k === "req") w[kstDate(r.ts).getUTCDay()]++;
  return w;
}
export function calendar(rows, weeks = 12) {
  const req = rows.filter(r => r.k === "req");
  if (!req.length) return { days: [], max: 0 };
  const last = kstDate(req.at(-1).ts);
  const end = Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), last.getUTCDate()) + (6 - last.getUTCDay()) * DAY;
  const start = end - (weeks * 7 - 1) * DAY;
  const m = new Map();
  for (const r of req) { const d = kstDate(r.ts); const k = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); m.set(k, (m.get(k) || 0) + 1); }
  const days = [];
  for (let t = start; t <= end; t += DAY) days.push({ t, n: m.get(t) || 0 });
  return { days, max: Math.max(0, ...days.map(d => d.n)) };
}
export function rowsOnDay(rows, t) {
  return rows.filter(r => { if (r.k !== "req") return false; const d = kstDate(r.ts); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) === t; });
}

// M. 이상 신호: 마지막 달이 앞 3개월 평균의 2배 이상 (소모)
export function anomalies(rows, months, metric) {
  if (months.length < 2) return [];
  const last = months.at(-1), prev = months.slice(-4, -1);
  const out = [];
  const dims = [["공정", r => r.process], ["사람", r => r.user], ["PN", r => normPn(r.pn)]];
  for (const [dim, key] of dims) {
    const m = new Map(), label = new Map();
    for (const r of rows) {
      if (r.k !== "use") continue;
      const v = val(r, metric); if (!v) continue;
      const k = key(r); if (!k) continue;
      if (!label.has(k)) label.set(k, dim === "PN" ? r.pn : k);
      const o = m.get(k) ?? {}; o[r.ym] = (o[r.ym] || 0) + v; m.set(k, o);
    }
    for (const [k, byM] of m) {
      const cur = byM[last] || 0;
      const avg = prev.reduce((s, ym) => s + (byM[ym] || 0), 0) / prev.length;
      if (avg > 0 && cur >= avg * 2 && cur - avg >= 5) {
        out.push({ dim, key: k, label: label.get(k), cur, avg, ratio: cur / avg, series: months.slice(-6).map(ym => byM[ym] || 0) });
      }
    }
  }
  return out.sort((a, b) => b.ratio - a.ratio).slice(0, 8);
}

// O. 처리 소요일 (청구 → 처리)
export function leadTimes(rows) {
  const m = new Map();
  for (const r of rows) {
    if (r.k !== "req" || !r.hAt) continue;
    const d = Math.max(0, (r.hAt - r.ts) / DAY);
    const o = m.get(r.process) ?? { process: r.process, list: [], res: { FMS: 0, IR: 0, BS: 0 } };
    o.list.push(d); if (r.res) o.res[r.res] = (o.res[r.res] || 0) + 1;
    m.set(r.process, o);
  }
  return [...m.values()].map(o => {
    const s = [...o.list].sort((a, b) => a - b);
    return { process: o.process, n: s.length, avg: s.reduce((a, b) => a + b, 0) / s.length, min: s[0], max: s.at(-1),
             p50: s[Math.floor(s.length / 2)], res: o.res };
  }).sort((a, b) => b.avg - a.avg);
}

// Q. 기체별 청구 · 소모 (+ 성능/수명 몫)
export function byAircraft(rows, metric) {
  const m = new Map();
  for (const r of rows) {
    if (!r.ac) continue;
    const v = val(r, metric); if (!v) continue;
    const o = m.get(r.ac) ?? { ac: r.ac, req: 0, use: 0, 성능: 0, 수명: 0, 미분류: 0 };
    o[r.k] += v; if (r.k === "use") o[r.cat] = (o[r.cat] || 0) + v;
    m.set(r.ac, o);
  }
  return [...m.values()].sort((a, b) => (b.use + b.req) - (a.use + a.req));
}

// S. 기체 타임라인: 기체마다 첫·마지막 날 + 점
export function timeline(rows) {
  const m = new Map();
  for (const r of rows) {
    if (!r.ac) continue;
    const o = m.get(r.ac) ?? { ac: r.ac, first: r.ts, last: r.ts, pts: [] };
    o.first = Math.min(o.first, r.ts); o.last = Math.max(o.last, r.ts);
    o.pts.push(r); m.set(r.ac, o);
  }
  return [...m.values()].sort((a, b) => a.first - b.first);
}

// T. 한 기체의 상위 PN vs 기체 평균
export function topPnFor(rows, ac, metric, limit = 8) {
  const acs = new Set(rows.filter(r => r.ac).map(r => r.ac));
  const mine = new Map(), all = new Map(), name = new Map();
  for (const r of rows) {
    if (r.k !== "use" || !r.ac) continue;
    const v = val(r, metric); if (!v) continue;
    const k = normPn(r.pn); if (!name.has(k)) name.set(k, r.pn);
    all.set(k, (all.get(k) || 0) + v);
    if (r.ac === ac) mine.set(k, (mine.get(k) || 0) + v);
  }
  return [...mine.entries()].map(([k, v]) => ({ pn: name.get(k), v, avg: (all.get(k) || 0) / Math.max(1, acs.size) }))
    .sort((a, b) => b.v - a.v).slice(0, limit);
}

// U. 두 기체 공정별 비교
export function compareAircraft(rows, a, b, metric) {
  const m = new Map();
  for (const r of rows) {
    if (r.k !== "use" || (r.ac !== a && r.ac !== b)) continue;
    const v = val(r, metric); if (!v) continue;
    const o = m.get(r.process) ?? { process: r.process, a: 0, b: 0 };
    o[r.ac === a ? "a" : "b"] += v; m.set(r.process, o);
  }
  return [...m.values()].sort((x, y) => x.process.localeCompare(y.process));
}

// V. 재청구 예측: 최근 90일 하루 평균 소모로 최소 재고 도달일 · 주문 권장일
export function reorder(items, rows, now = Date.now()) {
  const since = now - 90 * DAY;
  const rate = new Map();
  for (const r of rows) if (r.k === "use" && r.ts >= since) rate.set(normPn(r.pn), (rate.get(normPn(r.pn)) || 0) + r.qty / 90);
  return Object.entries(items || {}).map(([id, it]) => {
    if (!it || !(Number(it.minQty) >= 0) || it.minQty === undefined || it.minQty === "") return null;
    const qty = Number(it.qty) || 0, minQty = Number(it.minQty) || 0, lead = Number(it.leadDays) || 0;
    const per = rate.get(normPn(it.partNo)) || 0;
    const toMin = per > 0 ? (qty - minQty) / per : Infinity;
    const orderIn = toMin - lead;
    return { id, pn: it.partNo, stockNo: it.stockNo, unit: it.unit || "", qty, minQty, lead, per, toMin, orderIn,
             minDate: isFinite(toMin) ? now + toMin * DAY : null, orderDate: isFinite(orderIn) ? now + orderIn * DAY : null };
  }).filter(Boolean).sort((a, b) => a.orderIn - b.orderIn);
}

// 이름 가리기: 권한 없으면 '작업자 n' (가나다순 고정 번호), 본인은 '나'
export function namer(allNames, canSee, me) {
  const sorted = [...new Set(allNames.filter(Boolean))].sort((a, b) => a.localeCompare(b, "ko"));
  const no = new Map(sorted.map((n, i) => [n, i + 1]));
  return n => {
    if (!n) return "-";
    if (n === me) return canSee ? `${n} (나)` : "나";
    return canSee ? n : `작업자 ${no.get(n) ?? "?"}`;
  };
}

export const dayLabel = ts => { const d = kstDate(ts); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; };
export { ymd };
