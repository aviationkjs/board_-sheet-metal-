// 테스트 데이터 v4 — 작업 인력(근무 일정 · 사역) + 자동 공구통 기록
// 자재 원장 · 작업일정(makeGantt)과 같은 세트 seed 를 써서 신호가 서로 맞물립니다.
// 공구통 기록 한 줄 = { ts 일시, toolId 공구ID, outBy 불출자, inBy 반납자, work 작업현황(넘버), endTs 종료일시, box 공구통 }
import { TEST_SETS, TEST_USERS, rng } from "./stats-test-gen.js?v=20261204";
import { DAY, ymdOf, tsOf, addDays, workAdd, isWeekend, toNum } from "./gantt-engine.js?v=20261203";

export const WORK_TYPES = ["일반", "휴가", "반차", "교육", "출장", "당직", "부재"];
export const AWAY = { 휴가: 1, 교육: 1, 출장: 1, 부재: 1, 반차: 0.5 };          // 그날 빠지는 정도 (당직·일반은 0)
export const TYPE_COLOR = { 휴가: "green", 반차: "teal", 교육: "purple", 출장: "orange", 당직: "pink", 부재: "pink", 일반: "blue" };

/* ── 공구 목록 (40개) ── */
const T = (prefix, n, name, kind, box) => Array.from({ length: n }, (_, i) => ({ id: `${prefix}-${String(i + 1).padStart(2, "0")}`, prefix, name, kind, box }));
export const TOOL_LIST = [
  ...T("RG", 5, "리벳 건", "일반", "BOX-1"), ...T("BB", 5, "버킹 바", "일반", "BOX-1"),
  ...T("DR", 6, "에어 드릴", "일반", "BOX-2"), ...T("CP", 2, "클레코 플라이어", "일반", "BOX-2"), ...T("DB", 2, "디버링 툴", "일반", "BOX-2"),
  ...T("TQ", 4, "토크 렌치", "교정", "BOX-3"), ...T("TS", 2, "토크 드라이버", "교정", "BOX-3"), ...T("GG", 2, "그립 게이지", "교정", "BOX-3"),
  ...T("MC", 2, "마이크로미터", "교정", "BOX-3"), ...T("CT", 1, "케이블 텐션미터", "교정", "BOX-3"), ...T("PG", 1, "압력 게이지", "교정", "BOX-3"),
  ...T("SQ", 2, "리벳 스퀴저", "특수", "BOX-4"), ...T("CS", 2, "카운터싱크 케이지", "특수", "BOX-4"),
  ...T("HL", 2, "하이록 툴", "특수", "BOX-4"), ...T("FS", 2, "플렉스 샤프트 드릴", "특수", "BOX-4"),
];
// 공정마다 쓰는 공구 종류 (기록에서 자동으로 뽑히는지 확인하는 기준)
export const PROC_TOOLS = {
  "010": ["DR", "CS", "CP"], "020": ["RG", "BB", "CP"], "030": ["DR", "SQ", "DB"], "040": ["TQ", "HL"],
  "050": ["RG", "BB", "FS"], "060": ["TQ", "CT", "TS"], "070": ["DR", "CS", "MC"], "080": ["TQ", "GG", "PG"],
};
const ALL_USERS = [...TEST_USERS.성능, ...TEST_USERS.수명];

/* 공구 목록 + 교정 만료일 (세트마다 특징) */
export function makeToolItems(setNo = 1, now = Date.now()) {
  const r = rng((TEST_SETS[setNo] || TEST_SETS[1]).seed + 41);
  const today = ymdOf(now);
  const out = {};
  for (const t of TOOL_LIST) {
    const it = { name: t.name, kind: t.kind, box: t.box };
    if (t.kind === "교정") it.calDue = addDays(today, 30 + Math.floor(r() * 170));
    out[t.id] = it;
  }
  if (setNo === 1) out["TQ-02"].calDue = addDays(today, 12);                     // D-20 안 → 미리 알림
  if (setNo === 2) {
    out["TQ-03"].calDue = addDays(today, -45);                                    // 만료됐는데 계속 불출됨
    out["CT-01"].calDue = addDays(today, -8);
    out["TQ-01"].calDue = addDays(today, 8);
  }
  if (setNo === 3) for (const id in out) if (out[id].calDue) out[id].calDue = addDays(today, 60 + Math.floor(r() * 140));
  return out;
}

/* 근무 일정 (달력 events 형식 + type · people) */
export function makeCrewEvents(setNo = 1, now = Date.now()) {
  const P = TEST_SETS[setNo] || TEST_SETS[1];
  const r = rng(P.seed + 53);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const today = ymdOf(now), from = "2026-01-02", to = addDays(today, 42);
  const ev = [];
  const day = new Map();                                // ymd → 빠지는 사람 수 (세트 3: 하루 2명까지)
  const add = (type, names, start, days) => {
    const s = workAdd(start, 0), e = workAdd(s, Math.max(0, days - 1));
    if (setNo === 3) {
      for (let d = s; toNum(d) <= toNum(e); d = addDays(d, 1)) if ((day.get(d) || 0) + names.length > 2) return;
    }
    for (let d = s; toNum(d) <= toNum(e); d = addDays(d, 1)) day.set(d, (day.get(d) || 0) + names.length);
    ev.push({ type, people: Object.fromEntries(names.map(n => [n, true])), date: s, endDate: e,
      title: names.length > 1 ? `${type} (${names.length}명)` : `${names[0]} ${type}`, color: TYPE_COLOR[type] });
  };
  for (const u of ALL_USERS) {
    for (let d = addDays(from, int(0, 30)); toNum(d) < toNum(to); d = addDays(d, int(25, 45))) add("휴가", [u], d, r() < 0.3 ? 2 : 1);
    for (let d = addDays(from, int(10, 60)); toNum(d) < toNum(to); d = addDays(d, int(40, 70))) add("반차", [u], d, 1);
    for (let d = addDays(from, int(20, 120)); toNum(d) < toNum(to); d = addDays(d, int(150, 200))) add("교육", [u], d, 2);
    if (setNo !== 3 && r() < 0.5) add("출장", [u], addDays(from, int(30, 300)), int(1, 3));
  }
  // 세트 특징
  if (setNo === 1) add("휴가", ["테스트A", "테스트G", "테스트K"], workAdd(today, 7), 1);           // 다음 주 하루 빠듯
  if (setNo === 2) {                                                                                  // 기체 두 대 들어오는 주에 겹침
    add("교육", ["테스트A", "테스트B", "테스트C", "테스트D"], workAdd(today, 3), 2);
    add("휴가", ["테스트G", "테스트H"], workAdd(today, 4), 2);
    add("출장", ["테스트E"], workAdd(today, 5), 3);
  }
  const out = {};
  ev.sort((a, b) => a.date.localeCompare(b.date)).forEach((e, i) => {
    out[`t${String(i).padStart(4, "0")}`] = { ...e, author: "테스트", createdAt: tsOf(e.date) - 30 * DAY, updatedAt: tsOf(e.date) - 30 * DAY };
  });
  return out;
}

// 근무 일정 → ymd → Map(이름 → 빠지는 정도)
export function awayMap(events) {
  const m = new Map();
  for (const e of Object.values(events || {})) {
    const w = AWAY[e.type]; if (!w || !e.people || !e.date) continue;
    for (let d = e.date; toNum(d) <= toNum(e.endDate || e.date); d = addDays(d, 1)) {
      const x = m.get(d) || new Map();
      for (const n of Object.keys(e.people)) x.set(n, Math.min(1, (x.get(n) || 0) + w));
      m.set(d, x);
    }
  }
  return m;
}

/* 사역 순번 + 최근 60 근무일 완료 이력 (duty 형식) */
export function makeDuty(setNo = 1, now = Date.now()) {
  const members = [...ALL_USERS].sort();
  const today = ymdOf(now);
  const days = [];
  for (let d = workAdd(today, -60); toNum(d) < toNum(today); d = addDays(d, 1)) if (!isWeekend(d)) days.push(d);
  const history = {};
  const served = Object.fromEntries(members.map(n => [n, 0])), last = {};
  days.forEach((d, i) => {
    const n = members[i % members.length], ts = tsOf(d) + 8 * 3600e3;     // 그날 17시
    served[n]++; last[n] = ts;
    history[`h${d.replace(/-/g, "")}`] = { user: "테스트", action: "DUTY_COMPLETE", target: n, note: "", timestamp: ts };
  });
  return { members: members.map(n => ({ name: n, lastDone: last[n] || null, served: served[n] })), currentIndex: days.length % members.length, history };
}

/* 자동 공구통 기록 — 작업일정 실적 기간에 담당 인력이 그 공정 공구를 꺼냄 */
export function makeToolLog(setNo = 1, tasks = {}, events = {}, items = makeToolItems(setNo), now = Date.now()) {
  const P = TEST_SETS[setNo] || TEST_SETS[1];
  const r = rng(P.seed + 67);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const away = awayMap(events);
  const byPrefix = new Map();
  for (const t of TOOL_LIST) { if (!byPrefix.has(t.prefix)) byPrefix.set(t.prefix, []); byPrefix.get(t.prefix).push(t); }
  const busy = new Map();                               // toolId → 다시 꺼낼 수 있는 시각
  const log = [];
  let longLeft = setNo === 2 ? 3 : setNo === 1 ? 1 : 0;
  const p = setNo === 3 ? 0.5 : 0.6;
  const list = Object.values(tasks).filter(t => t.startAt && t.crew).sort((a, b) => a.startAt - b.startAt);
  // 날짜 순으로 만들어야 '꺼낼 수 있는지'가 맞음 → (날짜, 작업) 쌍을 모아서 정렬
  const slots = [];
  for (const t of list) {
    const s = ymdOf(t.startAt), e = ymdOf(Math.min(t.doneAt || now, now - DAY));
    for (let d = s; toNum(d) <= toNum(e); d = addDays(d, 1)) if (!isWeekend(d)) slots.push([d, t]);
  }
  slots.sort((a, b) => a[0].localeCompare(b[0]) || a[1].no.localeCompare(b[1].no));
  for (const [d, t] of slots) {
    const crew = Object.keys(t.crew);
    for (const u of crew) {
      const aw = away.get(d)?.get(u) || 0;
      if (aw >= 1 || r() > p * (1 - aw)) continue;
      const prefs = PROC_TOOLS[t.process] || ["DR"];
      let pref = prefs[Math.floor(r() * prefs.length)];
      const heavyTq = setNo === 2 && prefs.includes("TQ") && r() < 0.75;      // 세트 2: 토크 작업이 몰림 → 토크 렌치 부족
      if (heavyTq) pref = "TQ";
      const out = tsOf(d) - 3600e3 + int(0, 150) * 60e3;               // 08:00 ~ 10:30 KST
      const tool = (byPrefix.get(pref) || []).find(x => (busy.get(x.id) || 0) <= out);
      if (!tool) continue;                                               // 다 나가 있음 → 기다림 (기록 없음)
      let end = out + (heavyTq ? int(300, 480) : int(60, 420)) * 60e3;
      if (longLeft && now - out < 25 * DAY && ["TQ", "HL", "SQ", "RG"].includes(pref)) {
        longLeft--;
        end = setNo === 2 ? null : out + 30 * 3600e3;                     // 세트 2: 아직 안 돌아옴 · 세트 1: 하룻밤 넘김
      }
      busy.set(tool.id, end === null ? Infinity : end + 10 * 60e3);
      const inBy = end === null ? "" : r() < 0.06 && crew.length > 1 ? crew.find(c => c !== u) : u;
      log.push({ ts: out, toolId: tool.id, outBy: u, inBy, work: t.no, endTs: end, box: tool.box });
    }
    // 가끔 공구 점검·기타 (작업 넘버 없음)
    if (r() < 0.02) {
      const tool = TOOL_LIST[Math.floor(r() * TOOL_LIST.length)], out = tsOf(d) + int(4, 7) * 3600e3;
      if ((busy.get(tool.id) || 0) <= out) {
        const end = out + int(20, 90) * 60e3; busy.set(tool.id, end);
        const u = ALL_USERS[Math.floor(r() * ALL_USERS.length)];
        log.push({ ts: out, toolId: tool.id, outBy: u, inBy: u, work: "정비", endTs: end, box: tool.box });
      }
    }
  }
  const tree = {};
  for (const x of log.sort((a, b) => a.ts - b.ts)) {
    const k = `${toolKeyTime(x.ts)}_${x.toolId}`;
    const row = { ...x }; if (row.endTs === null) delete row.endTs; if (!row.inBy) delete row.inBy;
    tree[k] = row;
  }
  return tree;
}
// 20261112-0841 (한국 시각)
export const toolKeyTime = ts => { const d = new Date(ts + 9 * 3600e3); return d.toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-"); };
const fmt = ts => { if (!ts) return ""; const d = new Date(ts + 9 * 3600e3).toISOString(); return `${d.slice(0, 10)} ${d.slice(11, 16)}`; };

/* 공구통이 내보내는 CSV 형식 (일시,공구ID,불출자,반납자,작업현황,종료일시,공구통) */
export function toolCsv(logTree) {
  const q = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
  const rows = Object.values(logTree || {}).sort((a, b) => a.ts - b.ts)
    .map(x => [fmt(x.ts), x.toolId, x.outBy, x.inBy || "", x.work || "", fmt(x.endTs), x.box || ""].map(q).join(","));
  return "﻿일시,공구ID,불출자,반납자,작업현황,종료일시,공구통\n" + rows.join("\n") + "\n";
}

/* 한 번에: 세트 → { tools: {items, log}, events, duty } */
export function makeCrewTools(setNo, tasks, now = Date.now()) {
  const items = makeToolItems(setNo, now);
  const events = makeCrewEvents(setNo, now);
  const log = makeToolLog(setNo, tasks, events, items, now);
  return { tools: { items, log }, events, duty: makeDuty(setNo, now) };
}
