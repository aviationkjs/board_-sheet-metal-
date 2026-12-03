// 자재 분석용 테스트 자료 v2 (2026-01 ~ 2026-11)
// 원장(한 건 = 한 줄) 1,000줄 이상을 만들고, 월별 요약과 재고 기준 품목도 그 원장에서 계산합니다.
// 같은 씨앗(SEED)이면 몇 번을 만들어도 똑같은 자료가 나옵니다.
import { STATS_VERSION, groupKey, userKey, ymd, normCategory, normProcess } from "./stats-keys.js?v=20261202b";
import { ymdOf, workAdd, workDiff, addDays, isWeekend, template, taskId, DEFAULT_STD, PROC_CAT } from "./gantt-engine.js?v=20261203";

const SEED = 20261202;
const START = Date.parse("2026-01-01T00:00:00+09:00");
const END   = Date.parse("2026-11-30T23:59:59+09:00");
const DAY = 864e5;

export const TEST_VERSION = 4;   // v3: 작업일정(gantt) 함께 · v4: 작업 인력(crew)·근무 일정·사역·공구통 기록
export const PROCS = { "010": "성능", "020": "수명", "030": "성능", "040": "수명", "050": "성능", "060": "수명", "070": "성능", "080": "수명" };
export const TEST_USERS = {
  성능: ["테스트A", "테스트B", "테스트C", "테스트D", "테스트E", "테스트F"],
  수명: ["테스트G", "테스트H", "테스트I", "테스트J", "테스트K", "테스트L"],
};
const MIXED = { 성능: ["테스트H", "테스트L"], 수명: ["테스트C", "테스트L"] };   // 양쪽 작업

// PN 목록 (w = 쓰이는 비중 → 상위 4개가 대부분: 파레토 확인용)
const PNS = [
  { pn: "T-MS20470AD4-4", unit: "EA", q: [20, 100], w: 30 },
  { pn: "T-MS20426AD4-5", unit: "EA", q: [20, 80],  w: 22 },
  { pn: "T-NAS1097AD4-4", unit: "EA", q: [10, 60],  w: 15 },
  { pn: "T-CR3213-4-2",   unit: "EA", q: [10, 50],  w: 12 },
  { pn: "T-NUT-08",  unit: "EA", q: [5, 20], w: 4 },  { pn: "T-BOLT-12", unit: "EA", q: [2, 10], w: 4 },
  { pn: "T-WASH-04", unit: "EA", q: [5, 20], w: 3 },  { pn: "T-CLIP-06", unit: "EA", q: [2, 6],  w: 3 },
  { pn: "T-SHIM-03", unit: "EA", q: [1, 5],  w: 2 },  { pn: "T-BRKT-11", unit: "EA", q: [1, 2],  w: 2 },
  { pn: "T-DBLR-05", unit: "EA", q: [1, 2],  w: 2 },  { pn: "T-SKIN-21", unit: "EA", q: [1, 1],  w: 1 },
  { pn: "T-PRIMER",  unit: "EA", q: [1, 3],  w: 2 },  { pn: "T-SEAL-01", unit: "FT", q: [5, 20], w: 3 },
  { pn: "T-SEAL-07", unit: "FT", q: [3, 10], w: 2 },  { pn: "T-TAPE-02", unit: "ROLL", q: [1, 1], w: 2 },
];

// ===== 테스트 세트 3가지 — 특징이 다른 현장. 데이터 관리 화면에서 골라 넣고 바꿉니다 =====
export const TEST_SETS = {
  1: {
    name: "고른 현장", seed: 20261202, aircraft: 10,
    desc: "무늬가 골고루 섞인 기본 세트 — 그래프·문장이 한 번씩 다 나오는지 볼 때",
    conc: { "070": ["테스트D", 0.8] }, lowUsers: ["테스트B", "테스트J"], ratio: [0.9, 1.1],
    rework: { base: [0.08, 0.04, 0.03], "030": [0.30, 0.06] }, lead: [1, 6], slow: { "060": [7, 18] }, unhandled: 0,
    uncls: 0.03, noNo: 0, skew: 0.35, monthEnd: 0, hot: [["K107", "040", 4]],
    spikes: [{ proc: "050", n: 20 }, { proc: "060", n: 20, user: "테스트K", useOnly: true }], noise: 1,
    plan: [
      ["공정 070", "테스트D 한 사람이 80% 가까이 씀 → J 도넛 · P7"],
      ["테스트B · 테스트J", "청구는 많은데 소모는 절반 → K 산점도 · U2"],
      ["11월 공정 050 · 060", "평소의 몇 배 → M 이상 신호 · P4"],
      ["공정 030", "재작업 사유 30% → P 사유 막대 · Q1"],
      ["월·금요일", "청구가 몰림 → N 요일 · T1"],
      ["기체 K107 · 공정 040", "다른 기체의 몇 배 → R 히트맵 · A2"],
      ["공정 060", "처리까지 7~18일 → O 처리 소요일 · R1"],
      ["입력 흔들림", "PN 표기·단위 섞임·공정 '40' → 데이터 품질"],
    ],
  },
  2: {
    name: "문제 많은 현장", seed: 77, aircraft: 12,
    desc: "주의 문장이 많이 뜨는 세트 — 쌓임·재작업·느린 처리·입력 누락이 겹친 현장",
    conc: { "070": ["테스트D", 0.85], "030": ["테스트A", 0.75], "060": ["테스트K", 0.8] }, lowUsers: ["테스트B", "테스트J", "테스트F", "테스트H"], low: [0.3, 0.15], ratio: [0.6, 1.5],
    rework: { base: [0.20, 0.10, 0.05], "030": [0.40, 0.12], "040": [0.35, 0.10] }, lead: [3, 20], slow: { "060": [10, 30], "020": [8, 25] }, unhandled: 0.18,
    uncls: 0.15, noNo: 0.3, skew: 0.6, monthEnd: 0.35, hot: [["K103", "030", 4], ["K107", "040", 4], ["K109", "060", 3]],
    spikes: [{ proc: "050", n: 30 }, { proc: "020", n: 25 }, { proc: "060", n: 25, user: "테스트K", useOnly: true }, { proc: "010", n: 15, user: "테스트B" }], noise: 3,
    plan: [
      ["공정 070 · 030 · 060", "한 사람이 75~85% 씀 → P7 여러 개"],
      ["테스트B·F·H·J", "청구해 두고 덜 씀 → U2 · K 산점도 아래쪽"],
      ["11월 공정 050·020·060·010", "동시에 급증 → P4·U3·M8"],
      ["공정 030 · 040", "재작업·파손 40% 안팎 → Q1"],
      ["처리", "전체가 느리고 060·020은 한 달 가까이, 18%는 미처리 → R1·R2"],
      ["입력 품질", "구분 없음 15%, 넘버 없는 소모 30%, 표기 흔들림 많음 → D1·D2·D4·D5"],
      ["월말", "청구의 35%가 월말 5일에 몰림 → T2"],
      ["재고", "기준 품목 대부분이 최소 아래·지금 주문 → M2·M4"],
      ["기체 K103·K107·K109", "특정 공정만 몇 배 → A2 여러 개"],
    ],
  },
  3: {
    name: "안정된 현장", seed: 33, aircraft: 16,
    desc: "좋은 신호 위주 세트 — 주의 문장이 거의 없을 때 화면이 어떻게 보이는지 볼 때",
    conc: {}, lowUsers: [], ratio: [0.97, 1.03],
    rework: { base: [0.02, 0.01, 0.01] }, lead: [0, 2], slow: {}, unhandled: 0,
    uncls: 0, noNo: 0, skew: 0, monthEnd: 0, hot: [], spikes: [], noise: 0, stable: true,
    plan: [
      ["청구 = 소모", "모든 공정이 청구한 만큼 씀 → G1"],
      ["처리", "0~2일 안에 처리 → G2·G6"],
      ["재작업", "3% 안팎 → 사유 문장 없음"],
      ["분담", "작업이 여러 사람에게 고르게 → 몰림 문장 없음"],
      ["입력", "구분·넘버·사유 빠짐 없음 → G7"],
      ["재고", "기준 품목 모두 한 달 넘게 여유 → G3"],
    ],
  },
};
// 예전 화면 호환: 기본 세트의 무늬
export const PLAN = TEST_SETS[1].plan.map(([what, note]) => ({ what, note }));

export function rng(seed) {                // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeLedger(setNo = 1) {
  const P = TEST_SETS[setNo] || TEST_SETS[1];
  const r = rng(P.seed);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const pick = arr => arr[Math.floor(r() * arr.length)];
  const wsum = PNS.reduce((s, p) => s + p.w, 0);
  const pickPn = () => { let x = r() * wsum; for (const p of PNS) { x -= p.w; if (x < 0) return p; } return PNS[0]; };
  const kst = ts => new Date(ts + 9 * 3600e3);
  const workday = ts => {                         // 주말 피하고, 월·금 / 월말에 몰리게 (세트마다 정도가 다름)
    let d = kst(ts).getUTCDay();
    if (d === 6) ts -= DAY; else if (d === 0) ts += DAY;
    d = kst(ts).getUTCDay();
    if ((d === 2 || d === 3 || d === 4) && r() < P.skew) ts += (d === 2 ? -1 : d === 4 ? 1 : (r() < 0.5 ? -2 : 2)) * DAY;
    return ts;
  };
  const monthEnd = ts => {
    if (r() >= P.monthEnd) return ts;
    const d = kst(ts), last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), last - int(0, 4), 1) ;
    return Math.min(END, t);
  };
  const people = cat => [...TEST_USERS[cat], ...MIXED[cat]];
  const aircraft = Array.from({ length: P.aircraft }, (_, i) => `K${101 + i}`);
  const span = Math.floor(310 / P.aircraft);
  const rows = [];
  let n = 0;
  const id = () => "t" + String(++n).padStart(5, "0");
  const reasonOf = proc => {
    const [rw, ps, ts] = P.rework[proc] ? [...P.rework[proc], P.rework.base[2]] : P.rework.base;
    const x = r();
    return x < rw ? "재작업" : x < rw + ps ? "파손" : x < rw + ps + ts ? "시험" : "정상";
  };
  const conc = proc => P.conc[proc] && r() < P.conc[proc][1] ? P.conc[proc][0] : null;

  if (P.stable) {
    let rwk = 0;
    // 안정 세트: 공정마다 매주 한 번 고르게 청구하고, 청구한 만큼 바로 씀. 기체는 차례로 돌아가며.
    Object.entries(PROCS).forEach(([proc, pcat], pi) => {
      for (let w = 0; w < 48; w++) {
        const ts = Date.parse("2026-01-05T10:00:00+09:00") + (w * 7 + (pi + w) % 5) * DAY;   // 월~금에 고르게
        if (ts > END - 3 * DAY) break;
        const p = PNS[(pi + w) % 4], qty = 40;
        const user = TEST_USERS[pcat][(pi + w) % TEST_USERS[pcat].length];
        const ai = Math.floor((w - Math.floor(pi / 2)) / 3);              // v3: 3주씩 한 기체, 공정 두 개씩 1주 차이로 이어 받음
        if (ai < 0 || ai >= aircraft.length) continue;
        const ac = aircraft[ai], no = `${ac}-${proc}`;
        rows.push({ id: id(), k: "req", ts, no, process: proc, pn: p.pn, cat: pcat, unit: p.unit, qty, user, reason: "", hAt: ts + DAY, res: "FMS" });
        rows.push({ id: id(), k: "use", ts: ts + 2 * DAY, no, process: proc, pn: p.pn, cat: pcat, unit: p.unit, qty, user, reason: ++rwk % 33 === 0 ? "재작업" : "정상" });   // 3% 를 사람마다 고르게
      }
    });
    return rows.sort((a, b) => a.ts - b.ts);
  }

  aircraft.forEach((ac, ai) => {
    const ws = START + (4 + ai * span + int(-3, 3)) * DAY + 9 * 3600e3;   // 입고일
    const we = ws + int(40, 55) * DAY;                                     // 출고일
    for (const [proc, pcat] of Object.entries(PROCS)) {
      let reqN = P.stable ? 4 : int(3, 6);
      const hot = P.hot.find(h => h[0] === ac && h[1] === proc);
      if (hot) reqN *= hot[2];
      for (let i = 0; i < reqN; i++) {
        // v3: 공정마다 입고 기간의 다른 구간에서 (010 → 080 계단식으로 겹침) — 작업일정 막대가 실제 일정처럼 보이게
        const pi = Object.keys(PROCS).indexOf(proc);
        const L = we - ws, w0 = ws + L * pi / 10, wl = L * 0.3;
        const ts = monthEnd(workday(w0 + Math.floor(r() * wl)));
        if (ts > END) continue;
        const p = hot ? PNS[int(0, 1)] : P.stable ? PNS[(pi + i) % 4] : pickPn();     // 안정 세트: 공정마다 같은 PN 묶음
        const user = conc(proc) || (P.stable ? TEST_USERS[pcat][(pi + i) % TEST_USERS[pcat].length] : pick(people(pcat)));
        const cat = r() < P.uncls ? "" : pcat;
        const qty = P.stable ? Math.round((p.q[0] + p.q[1]) / 2) : int(p.q[0], p.q[1]);
        const no = `${ac}-${proc}`;
        const lr = P.slow[proc] || P.lead;
        const hAt = ts + int(lr[0], lr[1]) * DAY + int(1, 8) * 3600e3;
        const req = { id: id(), k: "req", ts, no, process: proc, pn: p.pn, cat, unit: p.unit, qty, user, reason: "" };
        if (hAt <= END && r() >= P.unhandled) { req.hAt = hAt; const x = r(); req.res = x < 0.5 ? "FMS" : x < 0.8 ? "IR" : "BS"; }
        rows.push(req);
        // 소모: 청구 수량 × 비율을 1~3번에 나눠, 대부분 청구한 사람이
        const ratio = P.lowUsers.includes(user) ? (P.low || [0.45, 0.15])[0] + r() * (P.low || [0.45, 0.15])[1] : P.ratio[0] + r() * (P.ratio[1] - P.ratio[0]);
        let left = Math.max(1, Math.round(qty * ratio));
        const parts = Math.min(left, int(1, 3));
        for (let j = 0; j < parts; j++) {
          const q = j === parts - 1 ? left : int(1, Math.max(1, left - (parts - 1 - j)));
          left -= q;
          const uts = workday(ts + int(0, 12) * DAY + int(1, 8) * 3600e3);
          if (uts > END) continue;
          const uu = conc(proc) || (P.stable || r() < 0.7 ? user : pick(people(pcat)));
          rows.push({ id: id(), k: "use", ts: uts, no: r() < P.noNo ? "" : no, process: proc, pn: p.pn, cat, unit: p.unit, qty: q, user: uu, reason: reasonOf(proc) });
        }
      }
    }
  });

  // 11월 급증
  const novS = Date.parse("2026-11-02T09:00:00+09:00");
  for (const sp of P.spikes) {
    for (let i = 0; i < sp.n; i++) {
      const ts = Math.min(END - 2 * DAY, workday(novS + int(0, 25) * DAY + int(0, 8) * 3600e3));
      const p = pickPn(), ac = pick(aircraft.slice(-3)), qty = int(p.q[0], p.q[1]);
      const cat = PROCS[sp.proc], user = sp.user || pick(people(cat)), no = `${ac}-${sp.proc}`;
      if (!sp.useOnly) rows.push({ id: id(), k: "req", ts, no, process: sp.proc, pn: p.pn, cat, unit: p.unit, qty, user, reason: "", hAt: ts + 2 * DAY, res: "FMS" });
      rows.push({ id: id(), k: "use", ts: ts + DAY, no, process: sp.proc, pn: p.pn, cat, unit: p.unit, qty, user, reason: "정상" });
    }
  }
  // 데이터 품질 문장 확인용: PN 표기 흔들림(D5), 단위 섞임(D4), 낯선 공정 값(D6)
  for (let k = 0; k < P.noise; k++) {
    const mk = (ts, extra) => rows.push({ id: id(), k: "use", ts: ts + k * 7 * DAY, no: "K105-020", process: "020", pn: "T-SEAL-01", cat: "수명", unit: "FT", qty: 3, user: "테스트I", reason: "정상", ...extra });
    mk(Date.parse("2026-06-10T10:00:00+09:00"), { pn: "t-ms20470ad4-4", unit: "EA", qty: 15 });
    mk(Date.parse("2026-07-15T10:00:00+09:00"), { pn: "T MS20470AD4 4", unit: "EA", qty: 12 });
    mk(Date.parse("2026-08-20T10:00:00+09:00"), { unit: "M", qty: 2 });
    mk(Date.parse("2026-09-03T10:00:00+09:00"), { process: k ? "4O" : "40", no: "K106-40", pn: "T-NUT-08", unit: "EA", qty: 6 });
  }
  return rows.sort((a, b) => a.ts - b.ts);
}

// 원장 → 월별 요약(stats) 이벤트
export const toEvents = rows => rows.map(r => ({ kind: r.k, ts: r.ts, process: r.process, pn: r.pn, cat: r.cat, unit: r.unit, qty: r.qty, user: r.user }));
export const makeEvents = (setNo = 1) => toEvents(makeLedger(setNo));

// 원장 트리 {YYYY-MM: {id: row}}
export function ledgerTree(rows) {
  const t = {};
  for (const { id, ...row } of rows) (t[ymd(row.ts).ym] ??= {})[id] = row;
  return t;
}

// 재고 기준이 있는 품목 (V 재청구 예측 확인용)
export function makeItems(setNo = 1) {
  const base = {
    i1: { partNo: "T-MS20470AD4-4", stockNo: "S-001", qty: 900,  unit: "EA", minQty: 500, leadDays: 21 },
    i2: { partNo: "T-MS20426AD4-5", stockNo: "S-002", qty: 2600, unit: "EA", minQty: 400, leadDays: 30 },
    i3: { partNo: "T-NAS1097AD4-4", stockNo: "S-003", qty: 260,  unit: "EA", minQty: 200, leadDays: 14 },
    i4: { partNo: "T-CR3213-4-2",   stockNo: "S-004", qty: 700,  unit: "EA", minQty: 150, leadDays: 21 },
    i5: { partNo: "T-SEAL-01",      stockNo: "S-005", qty: 40,   unit: "FT", minQty: 30,  leadDays: 10 },
    i6: { partNo: "T-OLD-99",       stockNo: "S-006", qty: 30,   unit: "EA" },                       // 안 쓰는 재고(M5)
    i7: { partNo: "T-NUT-08",       stockNo: "S-007", qty: 80,   unit: "EA" },                       // 기준 없는 품목
  };
  if (setNo === 2) {                       // 재고가 바닥: 최소 아래·지금 주문
    base.i1.qty = 220; base.i2.qty = 300; base.i3.qty = 60; base.i4.qty = 160; base.i5.qty = 18;
  }
  if (setNo === 3) {                       // 두세 달 쓸 만큼 넉넉한 재고, 안 쓰는 품목 없음
    base.i1.qty = 1800; base.i2.qty = 1500; base.i3.qty = 900; base.i4.qty = 800;
    delete base.i5; delete base.i6; delete base.i7;
  }
  return base;
}

// stats 구조로 묶기 → { monthly: {...}, info: {...} }
export function buildStats(events, createdBy) {
  const now = Date.now();
  const monthly = {};
  let groups = 0;
  for (const e of events) {
    const { ym, day } = ymd(e.ts);
    const key = groupKey(e.process, e.pn, e.cat);
    const kinds = (monthly[ym] ??= {});
    const g = ((kinds[e.kind] ??= {})[key] ??= (groups++, {
      process: normProcess(e.process), pn: e.pn, category: normCategory(e.cat), unit: e.unit,
      count: 0, qty: 0, days: {}, users: {}, updatedAt: now,
    }));
    g.count += 1;
    g.qty += e.qty;
    g.days[day] = (g.days[day] || 0) + 1;
    const u = (g.users[userKey(e.user)] ??= { count: 0, qty: 0 });
    u.count += 1;
    u.qty += e.qty;
  }
  return {
    monthly,
    info: { createdBy, createdAt: now, updatedAt: now, version: STATS_VERSION, groups },
  };
}

// 미리보기: 월별 청구·소모 건수
export function summarize(events) {
  const m = {};
  for (const e of events) {
    const { ym } = ymd(e.ts);
    const s = (m[ym] ??= { req: 0, use: 0, reqQty: 0, useQty: 0 });
    s[e.kind] += 1;
    s[e.kind + "Qty"] += e.qty;
  }
  return Object.entries(m).sort(([a], [b]) => a.localeCompare(b));
}

// ===== 작업일정 (v3) — 원장에서 거꾸로 만듦: 실적 = 넘버별 첫·마지막 소모, 계획 = 세트 특징만큼 짧게 =====
// 앞으로 6주 안에 들어올 기체 2대는 '계획'만 (키트·D-14 게이트 확인용). now 기준이라 언제 넣어도 미래.
export function makeGantt(setNo = 1, rows = makeLedger(setNo), now = Date.now()) {
  const P = TEST_SETS[setNo] || TEST_SETS[1];
  const r = rng(P.seed + 7);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const pick = arr => arr[Math.floor(r() * arr.length)];
  const hot = no => P.hot.some(([ac, proc]) => no === `${ac}-${proc}`);
  const uses = new Map();
  for (const x of rows) if (x.k === "use" && /^K\d{3}-0[1-8]0$/.test(x.no || "")) { if (!uses.has(x.no)) uses.set(x.no, []); uses.get(x.no).push(x.ts); }
  const tasks = {};
  let outsideLeft = setNo === 2 ? 2 : 0;
  for (const [no, list] of [...uses.entries()].sort()) {
    list.sort((a, b) => a - b);
    const [ac, proc] = no.split("-");
    const f = list[0], l = list.at(-1);
    let aS = ymdOf(f); while (isWeekend(aS)) aS = addDays(aS, -1);   // 주말에 시작한 실적은 계획을 금요일로
    const aE = ymdOf(l);
    const aDays = Math.max(1, workDiff(aS, aE) + 1);
    let d = 0, hold = "", buf = 0;
    if (setNo === 3) { buf = Math.min(2, aDays - 1); d = 0; }
    else if (setNo === 2) { if (hot(no)) { d = int(5, 10); hold = "자재"; } else if (r() < 0.35) { d = int(1, 4); hold = pick(["자재", "인력", "결함발견", "공구", ""]); } }
    else { if (hot(no)) { d = 6; hold = "결함발견"; } else if (r() < 0.2) { d = int(2, 3); hold = pick(["인력", "결함발견", "공구"]); } }
    const days = Math.max(1, aDays - d - buf + (setNo === 3 && r() < 0.5 ? 1 : 0));
    const t = { no, ac, process: proc, cat: PROC_CAT[proc] || "", start: aS, days, order: Number(proc) / 10, startAt: f, by: "테스트", updatedAt: now };
    if (buf) t.buf = buf;
    if (hold && days + buf < aDays) t.hold = hold;
    if (setNo === 3 || now - l > 5 * 864e5) t.doneAt = l;   // 최근까지 쓴 건 진행 중 (안정 세트는 완료 버튼까지 잘 누름)
    if (t.doneAt && outsideLeft && list.length >= 3) { t.doneAt = l - 6 * 864e5; outsideLeft--; }   // 일정 밖 소모(G5) 확인용
    const kitP = setNo === 3 ? 1 : setNo === 1 ? 0.7 : 0.25;
    if (r() < kitP) t.kitAt = f - 3 * 864e5;
    tasks[taskId(ac, proc)] = t;
  }
  // v4: 담당 인력 = 그 넘버에 소모를 가장 많이 남긴 두 명 (r() 를 쓰지 않아 일정은 v3 과 같음)
  const byNo = new Map();
  for (const x of rows) if (x.k === "use" && x.no && x.user) { const m = byNo.get(x.no) || new Map(); m.set(x.user, (m.get(x.user) || 0) + 1); byNo.set(x.no, m); }
  for (const t of Object.values(tasks)) {
    const m = byNo.get(t.no); if (!m) continue;
    const top = [...m.entries()].filter(([u]) => /^테스트[A-L]$/.test(u)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 2);
    if (top.length) t.crew = Object.fromEntries(top.map(([u]) => [u, true]));
  }
  // 앞으로 들어올 기체 2대
  const today = ymdOf(now);
  const next = n => `K${101 + P.aircraft + n}`;
  const futures = [[next(0), workAdd(today, 3)], [next(1), workAdd(today, setNo === 2 ? 4 : 10)]];   // 문제 세트: 두 대가 붙어서 들어옴 → 재고 부족
  futures.forEach(([ac, start], i) => {
    const tpl = template(ac, start, DEFAULT_STD, { buf: setNo === 3 ? 1 : 0, by: "테스트", now });
    for (const [id, t] of Object.entries(tpl)) {
      if (setNo === 3 || (setNo === 1 && i === 0 && t.order === 0)) t.kitAt = now - 864e5;
      const team = TEST_USERS[t.cat] || TEST_USERS.성능, k = (t.order + i * 3) % team.length;
      t.crew = { [team[k]]: true, [team[(k + 1) % team.length]]: true };   // 앞으로 할 작업: 소속 안에서 돌아가며 두 명
      tasks[id] = t;
    }
  });
  return tasks;
}
