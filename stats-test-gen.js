// 자재 분석용 테스트 자료 v2 (2026-01 ~ 2026-11)
// 원장(한 건 = 한 줄) 1,000줄 이상을 만들고, 월별 요약과 재고 기준 품목도 그 원장에서 계산합니다.
// 같은 씨앗(SEED)이면 몇 번을 만들어도 똑같은 자료가 나옵니다.
import { STATS_VERSION, groupKey, userKey, ymd, normCategory, normProcess } from "./stats-keys.js?v=20261201";

const SEED = 20261202;
const START = Date.parse("2026-01-01T00:00:00+09:00");
const END   = Date.parse("2026-11-30T23:59:59+09:00");
const DAY = 864e5;

export const TEST_VERSION = 2;
export const PROCS = { "010": "성능", "020": "수명", "030": "성능", "040": "수명", "050": "성능", "060": "수명", "070": "성능", "080": "수명" };
export const TEST_USERS = {
  성능: ["테스트A", "테스트B", "테스트C", "테스트D", "테스트E", "테스트F"],
  수명: ["테스트G", "테스트H", "테스트I", "테스트J", "테스트K", "테스트L"],
};
const MIXED = { 성능: ["테스트H", "테스트L"], 수명: ["테스트C", "테스트L"] };   // 양쪽 작업
export const AIRCRAFT = Array.from({ length: 10 }, (_, i) => `K${101 + i}`);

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

// 화면에 보여 줄 '심어 둔 무늬'
export const PLAN = [
  { what: "공정 070", note: "테스트D 한 사람이 70% 넘게 씀 → J 도넛" },
  { what: "테스트B · 테스트J", note: "청구는 많은데 소모는 절반 → K 산점도 대각선 아래" },
  { what: "11월 공정 050 · 테스트K", note: "평소의 2배 넘게 → M 이상 신호" },
  { what: "공정 030", note: "재작업 사유 30% → P 사유 막대" },
  { what: "월·금요일", note: "청구가 몰림 → N 요일·달력" },
  { what: "리벳 4종", note: "사용량의 대부분 → L 파레토" },
  { what: "기체 K107 · 공정 040", note: "다른 기체의 3배 → R 기체×공정 히트맵" },
  { what: "공정 060", note: "처리까지 오래 걸림(7~18일) → O 처리 소요일" },
  { what: "넘버 형식", note: "기체-공정 (예: K103-040) → 기체는 '-' 앞" },
  { what: "입력 흔들림", note: "같은 PN 다른 표기·단위 섞임·공정 '40' → 데이터 품질 문장" },
  { what: "품목 T-OLD-99", note: "90일 넘게 안 씀 → 안 쓰는 재고 문장" },
];

function rng(seed) {                       // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeLedger() {
  const r = rng(SEED);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const pick = arr => arr[Math.floor(r() * arr.length)];
  const wsum = PNS.reduce((s, p) => s + p.w, 0);
  const pickPn = () => { let x = r() * wsum; for (const p of PNS) { x -= p.w; if (x < 0) return p; } return PNS[0]; };
  const kst = ts => new Date(ts + 9 * 3600e3);
  const workday = ts => {                         // 주말 피하고, 월·금에 몰리게
    let d = kst(ts).getUTCDay();
    if (d === 6) ts -= DAY; else if (d === 0) ts += DAY;
    d = kst(ts).getUTCDay();
    if ((d === 2 || d === 3 || d === 4) && r() < 0.35) ts += (d === 2 ? -1 : d === 4 ? 1 : (r() < 0.5 ? -2 : 2)) * DAY;
    return ts;
  };
  const people = cat => [...TEST_USERS[cat], ...MIXED[cat]];
  const rows = [];
  let n = 0;
  const id = () => "t" + String(++n).padStart(5, "0");
  const reasonOf = proc => {
    const x = r();
    if (proc === "030") return x < 0.30 ? "재작업" : x < 0.36 ? "파손" : "정상";
    return x < 0.85 ? "정상" : x < 0.93 ? "재작업" : x < 0.97 ? "파손" : "시험";
  };

  AIRCRAFT.forEach((ac, ai) => {
    const ws = START + (4 + ai * 31 + int(-3, 3)) * DAY + 9 * 3600e3;   // 입고일
    const we = ws + int(40, 55) * DAY;                                   // 출고일
    for (const [proc, pcat] of Object.entries(PROCS)) {
      let reqN = int(3, 6);
      const hot = ac === "K107" && proc === "040";
      if (hot) reqN *= 4;
      for (let i = 0; i < reqN; i++) {
        const ts = workday(ws + Math.floor(r() * (we - ws)));
        if (ts > END) continue;
        const p = hot ? PNS[int(0, 1)] : pickPn();
        let user = proc === "070" && r() < 0.78 ? "테스트D" : pick(people(pcat));
        const cat = r() < 0.03 ? "" : pcat;
        const qty = int(p.q[0], p.q[1]);
        const no = `${ac}-${proc}`;
        const slow = proc === "060";
        const hAt = ts + int(slow ? 7 : 1, slow ? 18 : 6) * DAY + int(1, 8) * 3600e3;
        const req = { id: id(), k: "req", ts, no, process: proc, pn: p.pn, cat, unit: p.unit, qty, user, reason: "" };
        if (hAt <= END) { req.hAt = hAt; const x = r(); req.res = x < 0.5 ? "FMS" : x < 0.8 ? "IR" : "BS"; }
        rows.push(req);
        // 소모: 청구 수량 × 비율을 1~3번에 나눠, 대부분 청구한 사람이
        const ratio = (user === "테스트B" || user === "테스트J") ? 0.5 : 0.9 + r() * 0.2;
        let left = Math.max(1, Math.round(qty * ratio));
        const parts = Math.min(left, int(1, 3));
        for (let j = 0; j < parts; j++) {
          const q = j === parts - 1 ? left : int(1, Math.max(1, left - (parts - 1 - j)));
          left -= q;
          const uts = workday(ts + int(0, 12) * DAY + int(1, 8) * 3600e3);
          if (uts > END) continue;
          const uu = proc === "070" ? (r() < 0.85 ? "테스트D" : pick(people(pcat))) : r() < 0.7 ? user : pick(people(pcat));
          rows.push({ id: id(), k: "use", ts: uts, no, process: proc, pn: p.pn, cat, unit: p.unit, qty: q, user: uu, reason: reasonOf(proc) });
        }
      }
    }
  });

  // 11월 급증: 공정 050 청구·소모, 테스트K 소모
  const octS = Date.parse("2026-11-02T09:00:00+09:00");
  for (let i = 0; i < 40; i++) {
    const ts = Math.min(END - 2 * DAY, workday(octS + int(0, 25) * DAY + int(0, 8) * 3600e3));
    const p = pickPn(), ac = pick(AIRCRAFT.slice(7)), qty = int(p.q[0], p.q[1]);
    const user = i < 20 ? pick(people("성능")) : "테스트K";
    const proc = i < 20 ? "050" : "060";
    const cat = PROCS[proc];
    if (i < 20) rows.push({ id: id(), k: "req", ts, no: `${ac}-${proc}`, process: proc, pn: p.pn, cat, unit: p.unit, qty, user, reason: "", hAt: ts + 2 * DAY, res: "FMS" });
    rows.push({ id: id(), k: "use", ts: ts + DAY, no: `${ac}-${proc}`, process: proc, pn: p.pn, cat, unit: p.unit, qty, user, reason: "정상" });
  }
  // 데이터 품질 문장 확인용: PN 표기 흔들림(D5), 단위 섞임(D4), 낯선 공정 값(D6)
  const mk = (ts, extra) => rows.push({ id: id(), k: "use", ts, no: "K105-020", process: "020", pn: "T-SEAL-01", cat: "수명", unit: "FT", qty: 3, user: "테스트I", reason: "정상", ...extra });
  mk(Date.parse("2026-06-10T10:00:00+09:00"), { pn: "t-ms20470ad4-4", unit: "EA", qty: 15 });
  mk(Date.parse("2026-07-15T10:00:00+09:00"), { pn: "T MS20470AD4 4", unit: "EA", qty: 12 });
  mk(Date.parse("2026-08-20T10:00:00+09:00"), { unit: "M", qty: 2 });
  mk(Date.parse("2026-09-03T10:00:00+09:00"), { process: "40", no: "K106-40", pn: "T-NUT-08", unit: "EA", qty: 6 });
  return rows.sort((a, b) => a.ts - b.ts);
}

// 원장 → 월별 요약(stats) 이벤트
export const toEvents = rows => rows.map(r => ({ kind: r.k, ts: r.ts, process: r.process, pn: r.pn, cat: r.cat, unit: r.unit, qty: r.qty, user: r.user }));
export const makeEvents = () => toEvents(makeLedger());

// 원장 트리 {YYYY-MM: {id: row}}
export function ledgerTree(rows) {
  const t = {};
  for (const { id, ...row } of rows) (t[ymd(row.ts).ym] ??= {})[id] = row;
  return t;
}

// 재고 기준이 있는 품목 (V 재청구 예측 확인용)
export function makeItems() {
  return {
    i1: { partNo: "T-MS20470AD4-4", stockNo: "S-001", qty: 900,  unit: "EA", minQty: 500, leadDays: 21 },
    i2: { partNo: "T-MS20426AD4-5", stockNo: "S-002", qty: 2600, unit: "EA", minQty: 400, leadDays: 30 },
    i3: { partNo: "T-NAS1097AD4-4", stockNo: "S-003", qty: 260,  unit: "EA", minQty: 200, leadDays: 14 },
    i4: { partNo: "T-CR3213-4-2",   stockNo: "S-004", qty: 700,  unit: "EA", minQty: 150, leadDays: 21 },
    i5: { partNo: "T-SEAL-01",      stockNo: "S-005", qty: 40,   unit: "FT", minQty: 30,  leadDays: 10 },
    i6: { partNo: "T-OLD-99",       stockNo: "S-006", qty: 30,   unit: "EA" },                       // 안 쓰는 재고(M5)
    i7: { partNo: "T-NUT-08",       stockNo: "S-007", qty: 80,   unit: "EA" },                       // 기준 없는 품목
  };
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
