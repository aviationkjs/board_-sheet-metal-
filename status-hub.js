// 전체 분석 '개요' — 작업일정을 막는 원인을 모아 등급을 매기고, 연관관계 그래프(원인 → 작업)로 묶음. 화면 없음.
// 등급: 1 오늘·내일 막힘 · 2 일정 밀림 · 3 품질·관리(교정 만료 등) · 4 일주일 안 위험 · 5 경향·개선
// 최우선 = 1~2 (빨강) · 주의 = 3~4 (노랑) · 5 는 위에 올리지 않음
import { toNum, diffDays, workDiff, ymdOf, snap } from "./gantt-engine.js?v=20261203";
import { toolReady, typeOf } from "./tool-analysis.js?v=20261204b";
import { TEAMS } from "./crew-calc.js?v=20261204";

export const GRADE_NAME = { 1: "오늘·내일 막힘", 2: "일정 밀림", 3: "품질·관리", 4: "일주일 안 위험", 5: "경향·개선" };
export const level = g => g <= 2 ? "bad" : g <= 4 ? "warn" : "info";
const md = d => d ? `${Number(d.slice(5, 7))}/${Number(d.slice(8))}` : "";
const DX_GRADE = { X16c: 3, X11: 2, X13: 2, X2: 2, X7: 4, X19: 4, X18: 5, X1: 5, X3: 5, X4: 5, X5: 5, X6: 4, X8: 5, X9: 5, X10: 5, X14: 5, X20: 5 };
const COVERED = new Set(["X12", "X15", "X16", "X17"]);   // 앞으로의 작업과 이어져 그래프로 이미 나오는 것
const AREA = { m: "자재", p: "인력", t: "공구", s: "작업일정" };
const GO = { m: "material_request.html", p: "people.html", t: "tools.html", s: "gantt.html" };

/* 작업마다 막는 원인을 찾아 edge 로 */
export function buildHub({ S, crewRows = [], T = null, toolItems = {}, dx = [], now = Date.now(), days = 14 }) {
  const today = ymdOf(now);
  const crewByDay = new Map(crewRows.map(r => [r.d, r]));
  const kitById = new Map((S?.up?.tasks || []).map(o => [o.id, o]));
  const causes = new Map(), edges = [], tasks = new Map();
  const cause = (key, kind, label, extra = {}) => { if (!causes.has(key)) causes.set(key, { key, kind, label, ...extra }); return key; };
  const link = (ck, o, grade, why) => { edges.push({ c: ck, t: o.id, grade, why }); tasks.set(o.id, o); };

  for (const o of S?.list || []) {
    const planned = o.a.status === "계획", active = o.a.status === "진행" || o.a.status === "보류";
    if (o.a.done) continue;
    const dIn = planned ? diffDays(today, o.start) : 0;
    if (planned && (dIn < 0 || dIn > days)) { if (!(dIn < 0 && o.a.lateStart)) continue; }
    const near = !planned || dIn <= 0 || workDiff(today, o.start) <= 2;     // 근무일 이틀 안
    const day = snap(planned && dIn > 0 ? o.start : today);
    // 자재: 키트 부족 (시작 전)
    const k = kitById.get(o.id);
    if (planned && k && !o.kitAt) for (const x of k.kit.list) if (x.ok === false) link(cause(`m:${x.key}`, "m", `${x.pn} 재고 부족`), o, near ? 1 : 4, `키트 ${x.need}${x.unit || ""} 필요`);
    // 자재: 진행 중 지연 + 처리 안 된 청구
    if (active && o.a.delay > 0) for (const r of o.a.pendingReq.slice(0, 3)) link(cause(`m:req:${r.pn}`, "m", `${r.pn} 청구 처리 안 됨`), o, 2, `${o.a.delay}일 지연 중`);
    // 인력: 담당이 그날 빠짐 / 소속 인원 부족 / 담당 미정
    const cr = crewByDay.get(day);
    const crew = Object.keys(o.crew || {});
    if (cr) {
      for (const n of crew) { const p = cr.people.get(n); if (p && p.away >= 1) link(cause(`p:${n}:${day}`, "p", `${n} ${md(day)} 빠짐`, { person: n }), o, near ? 1 : 4, "담당"); }
      const tm = cr.teams[TEAMS.includes(o.cat) ? o.cat : "성능"];
      if (tm && tm.level === "bad") link(cause(`p:short:${day}:${o.cat}`, "p", `${md(day)} ${o.cat || "성능"} 인원 부족`), o, near ? 1 : 4, `필요 ${tm.need} / 가용 ${Math.round(tm.avail * 10) / 10}`);
    }
    if (planned && !crew.length && crewRows.length) link(cause("p:none", "p", "담당 안 정해짐"), o, near ? 1 : 4, "담당 없음");
    // 공구: 쓸 수 있는 게 없음 → 막힘 / 교정 만료 → 3등급
    if (T) {
      const tr = toolReady(T, toolItems, o.process, day, o.a.bufEnd, now);
      for (const x of tr.list) {
        if (x.ok === 0) link(cause(`t:${x.type}`, "t", `${x.name} 쓸 수 있는 것 없음`), o, near ? 1 : 4, `${x.n}개 중 0개`);
        const expiredIds = Object.entries(toolItems).filter(([id, it]) => typeOf(id) === x.type && it.calDue && toNum(it.calDue) < toNum(o.a.bufEnd)).map(([id]) => id);
        if (expiredIds.length) link(cause(`t:cal:${x.type}`, "t", `${x.name} 교정 만료 (${expiredIds.join(", ")})`), o, 3, "작업 기간에 교정 만료");
      }
    }
    // 일정: 주경로 지연
    if (o.crit && o.a.delay > 0) link(cause(`s:${o.ac}`, "s", `${o.ac} 주경로 ${o.a.delay}일 지연`), o, 2, "기체 완료일이 밀림");
  }

  // 원인별로 묶어 이슈 만들기
  const issues = [];
  for (const c of causes.values()) {
    const es = edges.filter(e => e.c === c.key);
    const ts = [...new Set(es.map(e => e.t))].map(id => tasks.get(id)).sort((a, b) => toNum(a.start) - toNum(b.start));
    const grade = Math.min(...es.map(e => e.grade));
    const first = ts[0];
    issues.push({
      key: c.key, area: AREA[c.kind], kind: c.kind, grade, cause: c,
      title: `${c.label} → ${first.no}${ts.length > 1 ? ` 외 ${ts.length - 1}개 작업` : " 작업"}`,
      sub: es.find(e => e.t === first.id).why + ` · ${first.a.status === "계획" ? `${md(first.start)} 시작` : "진행 중"}`,
      action: ACTION[c.kind](c, grade), go: GO[c.kind], tasks: ts.map(t => t.id), date: ts.length ? (first.a.status === "계획" ? first.start : today) : today,
    });
  }
  // 작업과 안 이어지는 진단 카드 (재고 바닥, 수량 부족, 품질 반복 등)
  // 같은 진단(id)이 여러 개면 한 줄로 합침 (예: 재작업 반복 040 · 070)
  const byId = new Map();
  for (const d of dx) { if (!byId.has(d.id)) byId.set(d.id, []); byId.get(d.id).push(d); }
  for (const [id, arr] of byId) {
    const d = arr.length === 1 ? arr[0] : { ...arr[0], key: arr.map(x => x.key).join("+"), title: `${arr[0].title} 외 ${arr.length - 1}건`, summary: `${arr[0].summary} (같은 신호 ${arr.length}건)` };
    if (COVERED.has(d.id) || d.id === "X0") continue;
    if (d.id === "X16c" && causes.size && [...causes.keys()].some(k => k.startsWith("t:cal:"))) continue;   // 그래프에 이미 있음
    const g = DX_GRADE[d.id] || 5;
    issues.push({ key: `dx:${d.id}:${d.key}`, area: ["X16c", "X18", "X19", "X20"].includes(d.id) ? "공구" : ["X11", "X13"].includes(d.id) ? "작업일정" : "자재", kind: "dx", grade: g, title: d.title, sub: d.summary,
      action: (d.actions || [])[0] || "", go: d.go && d.go.href ? d.go.href : null, goDx: d.go && !d.go.href ? d.go : null, tasks: [], date: today, dx: d });
  }
  issues.sort((a, b) => a.grade - b.grade || toNum(a.date) - toNum(b.date) || b.tasks.length - a.tasks.length);
  return { issues, causes: [...causes.values()], edges, tasks: [...tasks.values()],
    counts: { top: issues.filter(i => i.grade <= 2).length, warn: issues.filter(i => i.grade >= 3 && i.grade <= 4).length } };
}

const ACTION = {
  m: (c, g) => c.key.startsWith("m:req:") ? "청구 처리 상태 확인하고 B/S 품목은 대체 확보" : g <= 2 ? "오늘 바로 청구하거나 다른 공정 재고 돌려쓰기" : "키트 목록으로 미리 청구",
  p: (c, g) => c.key === "p:none" ? "작업일정 막대에서 담당 두 명 정하기" : c.key.startsWith("p:short") ? "주경로 아닌 작업 하루 미루기 또는 다른 소속 지원" : "그날 일할 수 있는 사람으로 담당 바꾸기",
  t: (c, g) => c.key.startsWith("t:cal:") ? "교정 보내고 대체 공구로 작업" : "안 돌아온 공구 반납 요청, 다른 공구통에서 옮기기",
  s: () => "주경로 작업에 인력·자재 먼저 배정",
};

/* ── 연관관계 그래프 (SVG) ── 왼쪽 자재·인력, 가운데 작업, 오른쪽 공구·일정 */
const COLOR = { bad: "var(--color-error)", warn: "#E9AF08", info: "var(--color-border-emphasized)" };
export function graphSvg(hub, { W = 360, focus = null, all = false } = {}) {
  const pick = all ? hub.issues.filter(i => i.tasks.length && i.grade <= 4) : hub.issues.filter(i => i.tasks.length && i.grade <= 4).slice(0, 3);
  const ck = new Set(pick.map(i => i.key));
  const edges = hub.edges.filter(e => ck.has(e.c));
  const tIds = [...new Set(edges.map(e => e.t))].slice(0, all ? 16 : 8);
  const tSet = new Set(tIds);
  const E = edges.filter(e => tSet.has(e.t));
  const cs = hub.causes.filter(c => ck.has(c.key) && E.some(e => e.c === c.key));
  if (!tIds.length) return "";
  const two = W < 560;                                   // 휴대폰: 원인 | 작업 두 칸
  const order = { m: 0, p: 1, t: 2, s: 3 };
  const left = two ? [...cs].sort((a, b) => order[a.kind] - order[b.kind]) : cs.filter(c => c.kind === "m" || c.kind === "p");
  const right = two ? [] : cs.filter(c => c.kind === "t" || c.kind === "s");
  const tk = tIds.map(id => hub.tasks.find(t => t.id === id)).sort((a, b) => toNum(a.start) - toNum(b.start));
  const colW = two ? Math.floor((W - 36) / 2) : Math.floor((W - 40) / 3), bh = 32, gap = 10, top = 26;
  const H = top + Math.max(left.length, right.length, tk.length) * (bh + gap) + 6;
  const ysOf = list => { const tot = list.length * (bh + gap) - gap, y0 = top + (H - top - tot) / 2; return new Map(list.map((x, i) => [x.key || x.id, y0 + i * (bh + gap)])); };
  const yL = ysOf(left), yR = ysOf(right), yT = ysOf(tk);
  const xL = 0, xT = colW + (two ? 36 : 20), xR = 2 * colW + 40;
  // 글자 폭 대략: 한글 11px, 그 밖 6.5px → 상자 안에 들어가게 자름
  const cw = ch => /[ㄱ-힣]/.test(ch) ? 11 : 6.5;
  const cut = (str, room = colW - 20) => { let w = 0, out = ""; for (const ch of str) { w += cw(ch); if (w > room) return out + "…"; out += ch; } return out; };
  const worst = list => list.length ? level(Math.min(...list.map(e => e.grade))) : "info";
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const lit = focus ? new Set([focus, ...E.filter(e => e.c === focus || e.t === focus).flatMap(e => [e.c, e.t])]) : null;
  const dim = k => lit && !lit.has(k) ? ' opacity="0.18"' : "";
  let s = `<svg viewBox="0 0 ${W} ${H}" class="hubg" role="img" aria-label="원인과 작업 연결">`;
  s += two ? `<text x="${xL}" y="14" class="hh">원인</text><text x="${xT}" y="14" class="hh">앞으로 2주 작업</text>`
    : `<text x="${xL}" y="14" class="hh">자재 · 인력</text><text x="${xT}" y="14" class="hh">앞으로 2주 작업</text><text x="${xR}" y="14" class="hh">공구 · 일정</text>`;
  for (const e of E) {
    const c = cs.find(x => x.key === e.c); if (!c) continue;
    const onLeft = yL.has(c.key), yc = (onLeft ? yL : yR).get(c.key) + bh / 2, yt = yT.get(e.t) + bh / 2;
    const x1 = onLeft ? xL + colW : xR, x2 = onLeft ? xT : xT + colW, mx = (x1 + x2) / 2;
    s += `<path d="M${x1},${yc} C${mx},${yc} ${mx},${yt} ${x2},${yt}" fill="none" stroke="${COLOR[level(e.grade)]}" stroke-width="${e.grade <= 2 ? 2.4 : 1.6}"${e.grade >= 3 ? ' stroke-dasharray="5 3"' : ""}${dim(e.c) || dim(e.t)} data-ek="${esc(e.c)}|${esc(e.t)}"><title>${esc(e.why)}</title></path>`;
  }
  const node = (key, x, y, label, lv, kind, sub) => `<g class="hn" data-node="${esc(key)}" data-kind="${kind}"${dim(key)}>
    <rect x="${x}" y="${y}" width="${colW}" height="${bh}" rx="7" fill="var(--color-background-surface)" stroke="${COLOR[lv]}" stroke-width="${lv === "bad" ? 2 : 1.4}"/>
    ${lv === "bad" ? `<text x="${x + 7}" y="${y + 19}" class="hx">!</text>` : ""}
    <text x="${x + (lv === "bad" ? 16 : 8)}" y="${y + 13}" class="hl">${esc(cut(label))}</text>
    <text x="${x + (lv === "bad" ? 16 : 8)}" y="${y + 25}" class="hs">${esc(cut(sub))}</text><title>${esc(label)}</title></g>`;
  const kindName = { m: "자재", p: "인력", t: "공구", s: "일정" };
  for (const c of left) s += node(c.key, xL, yL.get(c.key), c.label, worst(E.filter(e => e.c === c.key)), c.kind, kindName[c.kind]);
  for (const c of right) s += node(c.key, xR, yR.get(c.key), c.label, worst(E.filter(e => e.c === c.key)), c.kind, c.kind === "t" ? "공구" : "일정");
  for (const t of tk) s += node(t.id, xT, yT.get(t.id), t.no, worst(E.filter(e => e.t === t.id)), "task", t.a.status === "계획" ? `${md(t.start)} 시작${t.crit ? " · 주경로" : ""}` : `진행 중${t.a.delay ? ` · ${t.a.delay}일 지연` : ""}`);
  return s + "</svg>";
}
