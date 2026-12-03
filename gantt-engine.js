// 작업 간트 엔진 — 날짜 계산 · 선후행 전파 · 주경로 · 공정 템플릿 (화면 없음, node 로도 시험 가능)
// 날짜는 항상 'YYYY-MM-DD' 문자열. 계산은 UTC 일수로 해서 시간대 영향을 받지 않습니다.

export const DAY = 864e5;
const pad = n => String(n).padStart(2, "0");
export const toNum = ymd => { const [y, m, d] = ymd.split("-").map(Number); return Math.round(Date.UTC(y, m - 1, d) / DAY); };
export const toYmd = n => { const t = new Date(n * DAY); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`; };
export const addDays = (ymd, k) => toYmd(toNum(ymd) + k);
export const diffDays = (a, b) => toNum(b) - toNum(a);
export const dow = ymd => new Date(toNum(ymd) * DAY).getUTCDay();          // 0=일, 6=토
export const isWeekend = ymd => { const w = dow(ymd); return w === 0 || w === 6; };
// 타임스탬프 → 한국 날짜
export const ymdOf = ts => { const d = new Date(ts + 9 * 3600e3); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
export const tsOf = ymd => toNum(ymd) * DAY;                               // 그날 09:00 KST (= UTC 0시)
export const todayYmd = (now = Date.now()) => ymdOf(now);

// 근무일 k 일 뒤 (skip=true 면 주말 건너뜀). k 가 음수면 앞으로.
export function workAdd(ymd, k, skip = true) {
  if (!skip) return addDays(ymd, k);
  let c = ymd, n = Math.abs(k), s = k < 0 ? -1 : 1;
  while (isWeekend(c)) c = addDays(c, s);
  while (n > 0) { c = addDays(c, s); if (!isWeekend(c)) n--; }
  return c;
}
// a → b 사이 근무일 수 (b 가 뒤면 +)
export function workDiff(a, b, skip = true) {
  if (!skip) return diffDays(a, b);
  const s = toNum(a) <= toNum(b) ? 1 : -1;
  let c = a, n = 0;
  while (c !== b) { c = addDays(c, s); if (!isWeekend(c)) n += s; }
  return n;
}
export const snap = (ymd, skip = true) => { let c = ymd; if (skip) while (isWeekend(c)) c = addDays(c, 1); return c; };
// 계획 종료일(마지막 근무일) · 버퍼 포함 종료일
export const planEnd = (t, skip = true) => workAdd(snap(t.start, skip), Math.max(0, (t.days || 1) - 1), skip);
export const bufEnd = (t, skip = true) => workAdd(planEnd(t, skip), Number(t.buf) || 0, skip);

/* ── 선후행 전파 ─────────────────────────────────────
   deps = { 선행id: 간격(근무일) }. 후속 시작 = 선행 (버퍼 포함) 종료 다음 근무일 + 간격.
   push: 겹칠 때만 뒤로 민다(앞당기지는 않음). */
export function topoOrder(src) {
  const ids = Object.keys(src), deg = {}, adj = {};
  ids.forEach(id => { deg[id] = 0; adj[id] = []; });
  ids.forEach(id => Object.keys(src[id].deps || {}).forEach(dep => { if (src[dep]) { adj[dep].push(id); deg[id]++; } }));
  const q = ids.filter(id => deg[id] === 0).sort((a, b) => (src[a].order || 0) - (src[b].order || 0));
  const out = [];
  while (q.length) { const id = q.shift(); out.push(id); adj[id].forEach(nx => { if (--deg[nx] === 0) q.push(nx); }); }
  return out.length === ids.length ? out : null;               // null = 순환
}
export function propagate(src, anchorId, skip = true) {
  const next = JSON.parse(JSON.stringify(src));
  const ord = topoOrder(next);
  if (!ord) return next;
  for (const id of ord) {
    if (id === anchorId) continue;
    let earliest = null;
    for (const [dep, lag] of Object.entries(next[id].deps || {})) {
      if (!next[dep]) continue;
      const cand = workAdd(bufEnd(next[dep], skip), 1 + (Number(lag) || 0), skip);
      if (earliest === null || toNum(cand) > toNum(earliest)) earliest = cand;
    }
    if (earliest !== null && toNum(next[id].start) < toNum(earliest)) next[id].start = earliest;
  }
  return next;
}
// 바뀐 작업만 {id: {start}} 로
export function changed(before, after) {
  const out = {};
  for (const id of Object.keys(after)) if (before[id] && before[id].start !== after[id].start) out[id] = after[id].start;
  return out;
}

/* ── 주경로: 기체마다 가장 늦게 끝나는 작업에서 거꾸로, 빈틈없이 붙은 선행을 따라감 ── */
export function criticalSet(tasks, endOf, skip = true) {
  const crit = new Set();
  const byAc = new Map();
  for (const [id, t] of Object.entries(tasks)) { if (!byAc.has(t.ac)) byAc.set(t.ac, []); byAc.get(t.ac).push(id); }
  for (const ids of byAc.values()) {
    const end = id => toNum(endOf(id));
    const last = Math.max(...ids.map(end));
    const stack = ids.filter(id => end(id) === last);
    while (stack.length) {
      const id = stack.pop();
      if (crit.has(id)) continue;
      crit.add(id);
      for (const [dep, lag] of Object.entries(tasks[id].deps || {})) {
        if (!tasks[dep]) continue;
        const tight = workAdd(endOf(dep), 1 + (Number(lag) || 0), skip) === snap(tasks[id].start, skip);
        if (tight) stack.push(dep);
      }
    }
  }
  return crit;
}

/* ── 공정 템플릿: 기체 하나 + 입고일 → 공정 8개를 표준 작업일로 순서대로 ── */
export const DEFAULT_STD = { "010": 5, "020": 5, "030": 6, "040": 6, "050": 5, "060": 5, "070": 4, "080": 4 };
export const PROC_CAT = { "010": "성능", "020": "수명", "030": "성능", "040": "수명", "050": "성능", "060": "수명", "070": "성능", "080": "수명" };
export const taskId = (ac, proc) => `${ac}-${proc}`.replace(/[.#$\[\]\/]/g, "_");
export function template(ac, startYmd, std = DEFAULT_STD, opt = {}) {
  const { skip = true, buf = 0, by = "", now = Date.now(), chain = true } = opt;
  const procs = Object.keys(std).sort();
  const out = {};
  let cur = snap(startYmd, skip), prev = null;
  procs.forEach((p, i) => {
    const id = taskId(ac, p);
    const t = { no: `${ac}-${p}`, ac, process: p, cat: PROC_CAT[p] || "", start: chain ? cur : snap(startYmd, skip),
                days: Math.max(1, Number(std[p]) || 5), buf, order: i, by, updatedAt: now };
    if (chain && prev) t.deps = { [prev]: 0 };
    out[id] = t;
    if (chain) cur = workAdd(bufEnd(t, skip), 1, skip);
    prev = id;
  });
  return out;
}
