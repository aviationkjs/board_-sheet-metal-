// 자재 분석용 테스트 자료 만들기 (2026-01 ~ 2026-11)
// 같은 씨앗(SEED)이면 몇 번을 만들어도 똑같은 자료가 나옵니다.
// 그래프 확인용으로 일부러 무늬를 심었습니다 (아래 PLAN 의 note 참고).
import { STATS_VERSION, groupKey, userKey, ymd, normCategory, normProcess } from "./stats-keys.js?v=20261201";

const SEED = 20261201;
const START = Date.parse("2026-01-01T00:00:00+09:00");
const END   = Date.parse("2026-11-30T23:59:59+09:00");
const DAY = 864e5;

export const TEST_USERS = {
  성능: ["테스트A", "테스트B", "테스트C", "테스트D"],
  수명: ["테스트E", "테스트F", "테스트G", "테스트H"],
};
// 테스트C·테스트G 는 양쪽 작업을 섞어서 함
const MIXED = { 성능: ["테스트G"], 수명: ["테스트C"] };

// cycle: 평균 청구 간격(일) / irregular: 간격을 크게 흔듦 / useRatio: 청구 대비 소모 비율
export const PLAN = [
  { process: "010", pn: "T-1010-A", cat: "성능", unit: "EA",   cycle: 14, qty: [2, 6], useRatio: 0.6, note: "14일 주기 · 청구 > 소모" },
  { process: "010", pn: "T-1010-B", cat: "성능", unit: "EA",   cycle: 30, qty: [1, 4], useRatio: 0.6, note: "30일 주기 · 청구 > 소모" },
  { process: "020", pn: "T-2020-A", cat: "수명", unit: "EA",   cycle: 45, qty: [2, 5], useRatio: 1.4, note: "45일 주기 · 소모 > 청구" },
  { process: "020", pn: "T-2020-B", cat: "수명", unit: "FT",   cycle: 25, irregular: true, qty: [5, 20], useRatio: 1.3, note: "들쭉날쭉 · 단위 FT" },
  { process: "030", pn: "T-3030-A", cat: "성능", unit: "EA",   cycle: 21, summerBoost: true, qty: [1, 4], useRatio: 1.0, note: "5~7월 급증" },
  { process: "030", pn: "T-3030-B", cat: "성능", unit: "EA",   cycle: 30, qty: [1, 3], useRatio: 0.9, note: "30일 주기" },
  { process: "040", pn: "T-4040-A", cat: "수명", unit: "EA",   cycle: 14, qty: [1, 3], useRatio: 1.0, note: "14일 주기" },
  { process: "040", pn: "T-4040-B", cat: "수명", unit: "EA",   only: ["2026-03-10", "2026-08-22"], qty: [2, 2], useRatio: 1.0, note: "청구 2번뿐 → 데이터 부족" },
  { process: "040", pn: "T-4040-C", cat: "수명", unit: "ROLL", cycle: 60, qty: [1, 1], useRatio: 1.0, note: "60일 주기 · 단위 ROLL" },
  { process: "050", pn: "T-5050-A", cat: "성능", unit: "EA",   cycle: 30, qty: [2, 4], useRatio: 1.0, note: "같은 PN 성능" },
  { process: "050", pn: "T-5050-A", cat: "수명", unit: "EA",   cycle: 30, offset: 15, qty: [2, 4], useRatio: 1.0, note: "같은 PN 수명" },
  { process: "060", pn: "T-6060-A", cat: "성능", unit: "EA",   cycle: 20, qty: [1, 5], useRatio: 1.0, unclassified: 0.3, note: "일부 구분 빠짐 → 미분류" },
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

// 이벤트 목록 { kind:'req'|'use', ts, process, pn, cat, unit, qty, user }
export function makeEvents() {
  const r = rng(SEED);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const pick = arr => arr[Math.floor(r() * arr.length)];
  const people = cat => [...TEST_USERS[cat], ...MIXED[cat]];
  const ev = [];

  for (const p of PLAN) {
    const dates = [];
    if (p.only) {
      p.only.forEach(d => dates.push(Date.parse(d + "T10:00:00+09:00")));
    } else {
      let t = START + (p.offset ?? int(0, p.cycle - 1)) * DAY + 9 * 3600e3;
      while (t <= END) {
        dates.push(t);
        let gap = p.irregular ? int(5, p.cycle * 2.4) : p.cycle + int(-2, 2);
        const m = new Date(t + 9 * 3600e3).getUTCMonth() + 1;
        if (p.summerBoost && m >= 5 && m <= 7) gap = Math.max(5, Math.round(gap / 2.5));
        t += gap * DAY;
      }
    }
    for (const ts of dates) {
      const cat = p.unclassified && r() < p.unclassified ? "미분류" : p.cat;
      const qty = int(p.qty[0], p.qty[1]);
      ev.push({ kind: "req", ts, process: p.process, pn: p.pn, cat, unit: p.unit, qty, user: pick(people(p.cat)) });
      // 소모: 청구 수량 × 비율을 1~3번에 나눠 0~10일 안에
      let left = Math.max(1, Math.round(qty * p.useRatio));
      const parts = Math.min(left, int(1, 3));
      for (let i = 0; i < parts; i++) {
        const q = i === parts - 1 ? left : int(1, Math.max(1, left - (parts - 1 - i)));
        left -= q;
        const uts = ts + int(0, 10) * DAY + int(1, 8) * 3600e3;
        if (uts > END) continue;
        ev.push({ kind: "use", ts: uts, process: p.process, pn: p.pn, cat, unit: p.unit, qty: q, user: pick(people(p.cat)) });
      }
    }
  }
  return ev.sort((a, b) => a.ts - b.ts);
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
