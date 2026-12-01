// 6단계: 활동 로그(logs)와 남아 있는 청구로 과거 청구를 stats 에 한 번 복원합니다.
// 소모는 예전 기록에 공정·구분이 없어서 복원하지 않습니다.
import { ref, runTransaction } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";
import { STATS_ROOT, groupKey, groupPath, userKey, ymd, normCategory, normProcess } from "./stats-keys.js?v=20261202b";

/**
 * logs: logs 노드 값, items: materialRequests/items 값
 * 돌려줌: { events, markIds, skipped: { already, cancelled, noProcess }, byMonth }
 *  - 남아 있는 청구(statsAt 없음) → 지금 값 그대로 (수정 반영됨), 복원 후 statsAt 표시(markIds)
 *  - 지워진 청구 → 생성 로그 + 마지막 수정 로그. 취소·삭제 로그가 있으면 뺌 (30일 정리로 지운 건 넣음)
 */
export function planBackfill(logs, items) {
  const L = Object.values(logs || {}).filter(l => l && l.details && l.details.id).sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
  const created = new Map(), updated = new Map(), deleted = new Set();
  for (const l of L) {
    const d = l.details;
    if (l.action === "MATREQ_CREATE") created.set(d.id, { ...d, createdAt: l.timestamp, createdBy: l.user });
    else if (l.action === "MATREQ_UPDATE") updated.set(d.id, { ...(updated.get(d.id) || {}), ...d });
    else if (l.action === "MATREQ_DELETE") deleted.add(d.id);
  }
  const events = [], markIds = [], skipped = { already: 0, cancelled: 0, noProcess: 0 };
  const push = (r, id) => {
    if (!r.process || !r.pn || !(Number(r.qty) > 0)) { skipped.noProcess++; return; }
    events.push({ kind: "req", ts: r.createdAt, process: r.process, pn: r.pn, category: r.category,
                  unit: r.unit || "", qty: Number(r.qty), user: r.requester || r.createdBy || "" });
    if (id) markIds.push(id);
  };
  for (const [id, r] of Object.entries(items || {})) {
    if (!r) continue;
    if (r.statsAt) { skipped.already++; continue; }
    push(r, id);
  }
  for (const [id, c] of created) {
    if (items && items[id]) continue;                      // 위에서 처리
    if (deleted.has(id)) { skipped.cancelled++; continue; }
    push({ ...c, ...(updated.get(id) || {}) }, null);
  }
  const byMonth = {};
  for (const e of events) { const { ym } = ymd(e.ts); byMonth[ym] = (byMonth[ym] || 0) + 1; }
  return { events, markIds, skipped, byMonth };
}

// 이벤트를 묶음으로 모은 뒤 묶음마다 트랜잭션 한 번씩 더함
export async function applyEvents(db, events, onProgress) {
  const groups = new Map();
  for (const e of events) {
    const { ym, day } = ymd(e.ts);
    const path = groupPath(STATS_ROOT, ym, e.kind, groupKey(e.process, e.pn, e.category));
    const g = groups.get(path) ?? { process: normProcess(e.process).slice(0, 30), pn: String(e.pn).trim().slice(0, 40),
      category: normCategory(e.category), unit: String(e.unit || "").slice(0, 30), count: 0, qty: 0, days: {}, users: {} };
    g.count++; g.qty += e.qty; g.days[day] = (g.days[day] || 0) + 1;
    const u = (g.users[userKey(e.user)] ??= { count: 0, qty: 0 });
    u.count++; u.qty += e.qty;
    groups.set(path, g);
  }
  let done = 0;
  for (const [path, add] of groups) {
    await runTransaction(ref(db, path), g => {
      if (!g) return { ...add, updatedAt: Date.now() };
      g.count = (Number(g.count) || 0) + add.count;
      g.qty = (Number(g.qty) || 0) + add.qty;
      g.days = g.days || {}; g.users = g.users || {};
      for (const [d, c] of Object.entries(add.days)) g.days[d] = (Number(g.days[d]) || 0) + c;
      for (const [n, u] of Object.entries(add.users)) {
        const o = g.users[n] || { count: 0, qty: 0 };
        g.users[n] = { count: (Number(o.count) || 0) + u.count, qty: (Number(o.qty) || 0) + u.qty };
      }
      g.updatedAt = Date.now();
      return g;
    });
    onProgress && onProgress(++done, groups.size);
  }
  return groups.size;
}

// ===== 원장 복원 (여러 번 해도 같은 결과: 청구 id·이력 id 로 덮어씀) =====
// items: materialRequests/items, history: materialConsumption/history, mcItems: materialConsumption/items
export function planLedger(logs, items, history, mcItems) {
  const L = Object.values(logs || {}).filter(l => l && l.details && l.details.id).sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
  const created = new Map(), updated = new Map(), deleted = new Set(), status = new Map();
  for (const l of L) {
    const d = l.details;
    if (l.action === "MATREQ_CREATE") created.set(d.id, { ...d, createdAt: l.timestamp, createdBy: l.user });
    else if (l.action === "MATREQ_UPDATE") updated.set(d.id, { ...(updated.get(d.id) || {}), ...d });
    else if (l.action === "MATREQ_DELETE") deleted.add(d.id);
    else if (l.action === "MATREQ_UPDATE_STATUS") status.set(d.id, { to: d.to, at: l.timestamp });
  }
  const rows = [];
  const DONE = ["FMS", "IR", "BS"];
  const req = (id, r, st) => {
    if (!r.process || !r.pn || !(Number(r.qty) > 0) || !r.createdAt) return;
    const row = { id, k: "req", ts: r.createdAt, no: r.no || "", process: r.process, pn: r.pn, cat: r.category || "",
                  unit: r.unit || "", qty: Number(r.qty), user: r.requester || r.createdBy || "", reason: r.reason || "" };
    if (st && DONE.includes(st.to)) { row.hAt = st.at; row.res = st.to; }
    rows.push(row);
  };
  for (const [id, r] of Object.entries(items || {})) {
    if (!r) continue;
    req(id, r, DONE.includes(r.status) ? { to: r.status, at: r.handledAt } : null);
  }
  for (const [id, c] of created) {
    if ((items && items[id]) || deleted.has(id)) continue;
    req(id, { ...c, ...(updated.get(id) || {}) }, status.get(id));
  }
  for (const [hid, h] of Object.entries(history || {})) {
    if (!h || !h.process || !(Number(h.qty) > 0)) continue;
    const it = (mcItems || {})[h.itemId] || {};
    rows.push({ id: "h" + hid, k: "use", ts: h.requestedAt || h.timestamp, no: h.no || "", process: h.process, pn: h.partNo || it.partNo || "",
                cat: h.category || "", unit: it.unit || "", qty: Number(h.qty), user: h.worker || "", reason: h.reason || "" });
  }
  return rows.filter(r => r.pn && r.ts);
}
