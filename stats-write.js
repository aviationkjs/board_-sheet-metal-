// 실데이터 월별 요약(stats) 누적 — 자재청구·자재소모가 생기거나 취소될 때 부릅니다.
// 청구·소모 원본이 30일 정리나 이력 초기화로 지워져도 여기 쌓인 요약은 남습니다.
import { ref, runTransaction } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";
import { STATS_ROOT, groupKey, groupPath, userKey, ymd, normCategory, normProcess } from "./stats-keys.js?v=20261201";

/**
 * e = { kind:'req'|'use', ts, process, pn, category, unit, qty, user }
 * sign = +1 (더하기) / -1 (빼기: 청구 취소·수정 전 값)
 * 실패해도 원래 작업(청구·소모)은 막지 않도록 에러는 콘솔에만 남깁니다.
 */
export async function addStat(db, e, sign = 1) {
  try {
    if (!e || !e.process || !e.pn || !(Number(e.qty) > 0)) return false;
    const { ym, day } = ymd(e.ts || Date.now());
    const key = groupKey(e.process, e.pn, e.category);
    const qty = Number(e.qty) * sign, cnt = sign;
    const uk = userKey(e.user);
    await runTransaction(ref(db, groupPath(STATS_ROOT, ym, e.kind, key)), g => {
      g = g || { process: normProcess(e.process).slice(0, 30), pn: String(e.pn).trim().slice(0, 40),
                 category: normCategory(e.category), unit: String(e.unit || "").slice(0, 30),
                 count: 0, qty: 0, days: {}, users: {} };
      g.days = g.days || {}; g.users = g.users || {};
      g.count = Math.max(0, (Number(g.count) || 0) + cnt);
      g.qty = Math.max(0, (Number(g.qty) || 0) + qty);
      const d = Math.max(0, (Number(g.days[day]) || 0) + cnt);
      if (d) g.days[day] = d; else delete g.days[day];
      const u = g.users[uk] || { count: 0, qty: 0 };
      u.count = Math.max(0, (Number(u.count) || 0) + cnt);
      u.qty = Math.max(0, (Number(u.qty) || 0) + qty);
      if (u.count) g.users[uk] = u; else delete g.users[uk];
      g.updatedAt = Date.now();
      return g.count > 0 ? g : null;          // 다 빠지면 묶음을 지움
    });
    return true;
  } catch (err) {
    console.error("stats 누적 실패:", err);
    return false;
  }
}

// 자재청구 한 건 → 이벤트
export const reqEvent = r => ({
  kind: "req", ts: r.createdAt, process: r.process, pn: r.pn, category: r.category,
  unit: r.unit, qty: r.qty, user: r.requester || r.createdBy,
});
