// 자재 분석 월별 요약(stats / stats_test) 공용 규칙
// 테스트 데이터 도구, 분석 페이지, 자재청구·자재소모 누적 코드가 모두 이 파일을 씁니다.
// 구조: {ROOT}/monthly/{YYYY-MM}/{req|use}/{공정_PN_구분}
//   { process, pn, category('성능'|'수명'|'미분류'), unit, count, qty,
//     days: { "01": 건수, ... }, users: { 이름: { count, qty } }, updatedAt }
//       {ROOT}/info = { createdBy, createdAt, updatedAt, version, groups }

export const STATS_ROOT = "stats";            // 실데이터
export const STATS_TEST_ROOT = "stats_test";  // 테스트 자료 (통째로 넣고 통째로 지움)
export const KINDS = { req: "청구", use: "소모" };
export const CATEGORIES = ["성능", "수명", "미분류"];
export const STATS_VERSION = 1;

// Firebase 키에 못 쓰는 문자 . # $ [ ] / 와 공백을 정리
const safe = s => String(s ?? "").trim().replace(/[.#$\[\]\/\s]+/g, "_");

// PN 비교용: 대문자, 공백·대시·밑줄 제거 → 같은 부품이 다르게 적혀도 한 묶음
export const normPn = pn => String(pn ?? "").toUpperCase().replace(/[\s\-_]+/g, "");

// 공정 비교용: 앞뒤 공백 제거, 숫자만이면 3자리로 맞춤 ("40" → "040")
export function normProcess(p) {
  const s = String(p ?? "").trim();
  return /^\d{1,3}$/.test(s) ? s.padStart(3, "0") : s;
}

export const normCategory = c => (c === "성능" || c === "수명") ? c : "미분류";

// 타임스탬프(ms) → "2026-01", "05" (한국 시간 기준)
export function ymd(ts) {
  const d = new Date(ts + 9 * 3600e3);                       // KST
  const y = d.getUTCFullYear(), m = String(d.getUTCMonth() + 1).padStart(2, "0"),
        day = String(d.getUTCDate()).padStart(2, "0");
  return { ym: `${y}-${m}`, day };
}

export const groupKey = (process, pn, category) =>
  `${safe(normProcess(process))}_${safe(normPn(pn))}_${normCategory(category)}`;

export const userKey = name => safe(name).slice(0, 40) || "이름없음";

export const groupPath = (root, ym, kind, key) => `${root}/monthly/${ym}/${kind}/${key}`;

// ===== 원장(ledger): 청구·소모 한 건 = 한 줄, 지우지 않고 보관 =====
// {원장 위치}/{YYYY-MM}/{id} = { k:'req'|'use', ts, no, process, pn, cat, unit, qty, user, reason, hAt?, res? }
export const LEDGER_ROOT = "ledger";                     // 실데이터
export const LEDGER_TEST_ROOT = "stats_test/ledger";     // 테스트
export const REASONS = ["정상", "재작업", "파손", "시험"];
export const CONFIG_PATH = "analyticsConfig";
export const ledgerPath = (root, ts, id) => `${root}/${ymd(ts).ym}/${id}`;

// 넘버 → 기체. cfg = { acMode:'sep'|'prefix'|'map', acSep:'-', acLen:4, map:{넘버:기체} }
// 연결표(map)에 있으면 그것이 우선, 없으면 규칙으로 잘라냄
export function acOf(no, cfg) {
  const s = String(no ?? "").trim();
  if (!s) return "";
  const m = cfg && cfg.map;
  if (m) { const hit = m[safeKey(s)]; if (hit) return hit; }
  const mode = (cfg && cfg.acMode) || "sep";
  if (mode === "prefix") return s.slice(0, Math.max(1, Number(cfg.acLen) || 4)).toUpperCase();
  if (mode === "map") return "";
  const sep = (cfg && cfg.acSep) || "-";
  return s.split(sep)[0].trim().toUpperCase();
}
export const safeKey = s => String(s ?? "").trim().replace(/[.#$\[\]\/]/g, "_").slice(0, 40);
