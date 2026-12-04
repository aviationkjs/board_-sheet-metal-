// 인력 현황 계산 — 날짜별 '일할 수 있는 사람' vs '일에 필요한 사람'. 화면 없음.
// 가용 = 소속 인원 − 근무 일정(휴가·교육·출장·부재 1, 반차 0.5) − 사역 당번 0.5 · 필요 = 그날 작업마다 담당 수(없으면 표준 2명)
import { ymdOf, addDays, isWeekend, toNum, bufEnd, workAdd } from "./gantt-engine.js?v=20261203";
import { awayMap, AWAY } from "./test-gen-crew.js?v=20261204b";

export const TEAMS = ["성능", "수명"];
export const DEFAULT_NEED = 2;
export { awayMap, AWAY };

// 회원 → [{name, team}] (admin·소속 없는 사람 제외)
export function membersOf(users) {
  return Object.entries(users || {}).filter(([n, u]) => n !== "admin" && u && TEAMS.includes(u.team))
    .map(([n, u]) => ({ name: n, team: u.team })).sort((a, b) => a.name.localeCompare(b.name, "ko"));
}

// 사역 당번: 지난날은 완료 이력, 오늘은 지금 순번, 앞날은 근무일마다 한 명씩 돈다고 봄
export function dutyFn(duty, now = Date.now()) {
  const today = ymdOf(now);
  const past = new Map();
  for (const h of Object.values(duty?.history || {})) if (h && h.action === "DUTY_COMPLETE" && h.target) past.set(ymdOf(h.timestamp), h.target);
  const mem = (duty?.members || []).map(m => m && m.name).filter(Boolean);
  const cur = Number(duty?.currentIndex) || 0;
  return ymd => {
    if (isWeekend(ymd)) return null;
    if (toNum(ymd) < toNum(today)) return past.get(ymd) || null;
    if (!mem.length) return null;
    let k = 0; for (let d = today; toNum(d) < toNum(ymd); d = addDays(d, 1)) if (!isWeekend(d)) k++;
    return mem[(cur + k) % mem.length];
  };
}

// 그날 하는 작업: 완료 버튼이 있으면 [시작, 완료], 없으면 [계획 시작, 버퍼 끝] (시작했는데 늦으면 오늘까지)
export function activeOn(t, ymd, today) {
  if (!t || !t.start) return false;
  const s = t.startAt ? ymdOf(t.startAt) : t.start;
  let e = t.doneAt ? ymdOf(t.doneAt) : bufEnd(t);
  if (!t.doneAt && t.startAt && toNum(today) > toNum(e) && toNum(ymd) <= toNum(today)) e = today;
  return toNum(ymd) >= toNum(s) && toNum(ymd) <= toNum(e);
}
export const needOf = t => Number(t.need) || (t.crew ? Object.keys(t.crew).length : 0) || DEFAULT_NEED;

// 날짜별 표
export function crewDays({ members, events, duty, tasks, now = Date.now(), from = null, days = 10 }) {
  const today = ymdOf(now);
  const away = awayMap(events);
  const dutyOn = dutyFn(duty, now);
  const team = new Map(members.map(m => [m.name, m.team]));
  const list = Object.entries(tasks || {}).map(([id, t]) => ({ id, ...t }));
  const out = [];
  let d = from || today, k = 0;
  while (k < days) {
    if (!isWeekend(d)) {
      k++;
      const aw = away.get(d) || new Map();
      const dn = dutyOn(d);
      const row = { d, today: d === today, duty: dn, teams: {}, away: [], tasks: [], people: new Map() };
      for (const tm of TEAMS) row.teams[tm] = { all: 0, avail: 0, need: 0 };
      for (const m of members) {
        const w = aw.get(m.name) || 0, dw = dn === m.name ? 0.5 : 0;
        const T = row.teams[m.team]; T.all++; T.avail += Math.max(0, 1 - w - dw);
        if (w) row.away.push({ name: m.name, w });
        row.people.set(m.name, { away: w, duty: !!dw, tasks: [] });
      }
      for (const t of list) {
        if (!activeOn(t, d, today)) continue;
        const tm = TEAMS.includes(t.cat) ? t.cat : "성능";
        const crew = Object.keys(t.crew || {});
        row.tasks.push({ ...t, crewList: crew, need: needOf(t) });
        row.teams[tm].need += needOf(t);
        for (const n of crew) { const p = row.people.get(n); if (p) p.tasks.push(t.no); }
      }
      row.need = TEAMS.reduce((s, tm) => s + row.teams[tm].need, 0);
      row.avail = TEAMS.reduce((s, tm) => s + row.teams[tm].avail, 0);
      row.level = row.need > row.avail ? "bad" : row.need > row.avail * 0.9 ? "warn" : "good";
      for (const tm of TEAMS) { const T = row.teams[tm]; T.level = T.need > T.avail ? "bad" : T.need > T.avail * 0.9 ? "warn" : "good"; }
      const rank = { good: 0, warn: 1, bad: 2 };                     // 날짜 색 = 전체·소속 중 가장 나쁜 것
      for (const tm of TEAMS) if (rank[row.teams[tm].level] > rank[row.level]) row.level = row.teams[tm].level;
      // 일이 겹친 사람(같은 날 3개 이상), 빠지는 날인데 배정된 사람
      row.over = [...row.people.entries()].filter(([, p]) => p.tasks.length >= 3).map(([n, p]) => ({ name: n, n: p.tasks.length }));
      row.conflict = [...row.people.entries()].filter(([, p]) => p.away >= 1 && p.tasks.length).map(([n, p]) => ({ name: n, tasks: p.tasks }));
      row.unassigned = row.tasks.filter(t => !t.crewList.length);
      out.push(row);
    }
    d = addDays(d, 1);
  }
  return out;
}

/* ── 진단 X15 · X17 ── */
export function crewDx(rows, name = n => n) {
  if (!rows || !rows.length) return [];
  const cards = [];
  const ev = (grade, text) => ({ grade, text });
  const short = rows.filter(r => r.level === "bad" || TEAMS.some(t => r.teams[t].level === "bad"));
  if (short.length) {
    const r0 = short[0];
    const tm = TEAMS.filter(t => r0.teams[t].level === "bad");
    cards.push({ id: "X15", key: "crew-short", grade: "주의", title: "사람이 모자라는 날이 있어요",
      summary: `2주 안에 ${short.length}일이 필요 인원보다 일할 사람이 적어요. 가장 가까운 날: ${r0.d.slice(5).replace("-", "/")}${tm.length ? ` (${tm.join("·")})` : ""}.`,
      evidence: short.slice(0, 4).map(r => ev("주의", `${r.d.slice(5).replace("-", "/")}: 필요 ${r.need} / 가용 ${Math.round(r.avail * 10) / 10}명 · 빠짐 ${r.away.length}명`)),
      causes: ["휴가·교육·출장이 작업 많은 날에 겹침", "기체 두 대가 비슷한 때 들어옴"],
      checks: ["인력 현황에서 그날 빠지는 사람과 작업", "작업일정에서 그날 주경로 작업"],
      actions: ["주경로가 아닌 작업을 하루 미루기", "교육·휴가 날짜 조정 가능한지 확인", "다른 소속에서 지원"],
      go: { href: "people.html" }, score: 3 * (3 + Math.min(3, short.length)) });
  }
  const over = rows.flatMap(r => r.over.map(o => ({ ...o, d: r.d }))), conf = rows.flatMap(r => r.conflict.map(c => ({ ...c, d: r.d })));
  if (over.length || conf.length) {
    const who = new Map(); for (const o of over) who.set(o.name, (who.get(o.name) || 0) + 1);
    cards.push({ id: "X17", key: "crew-over", grade: "참고", title: "한 사람에게 일이 몰리거나 빠지는 날에 배정됐어요",
      summary: [who.size ? `${[...who.keys()].slice(0, 2).map(name).join(", ")} 등 ${who.size}명이 하루 작업 3개 이상` : "", conf.length ? `휴가·교육 날에 배정된 작업 ${conf.length}건` : ""].filter(Boolean).join(" · ") + ".",
      evidence: [...conf.slice(0, 3).map(c => ev("주의", `${c.d.slice(5).replace("-", "/")} ${name(c.name)}: 빠지는 날인데 ${c.tasks.join(", ")} 담당`)), ...over.slice(0, 2).map(o => ev("참고", `${o.d.slice(5).replace("-", "/")} ${name(o.name)}: 작업 ${o.n}개`))],
      causes: ["담당을 정할 때 근무 일정을 안 봄", "그 공정을 할 줄 아는 사람이 적음"],
      checks: ["인력 현황의 사람 × 날짜 표"],
      actions: ["그날 남는 사람에게 담당 나누기", "교차 교육으로 공정 담당 넓히기"],
      go: { href: "people.html" }, score: 2 * (2 + Math.min(3, over.length + conf.length)) });
  }
  return cards;
}
