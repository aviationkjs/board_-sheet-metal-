// 자재 분석 화면의 작업 간트 카드: W(다음 2주 필요 자재 · 기본 탭), Y(공정별 계획 vs 실제 작업일) · Z(지연·보류 원인) (기체별 탭)
// 계산은 work-schedule.js, 여기서는 그리기만.
import { esc, nf, C, T, card, empty, listTable } from "./analytics-tabs.js?v=20261203";
import { readyLevel } from "./work-schedule.js?v=20261203";

const md = ymd => ymd ? `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8))}` : "-";
const noGantt = `작업 간트에 일정이 없습니다. <a href="gantt.html">작업 간트</a>에서 기체와 입고일을 넣으면 여기에 나옵니다.`;

/* W. 다음 2주 필요 자재 (키트) */
export function cardW(S) {
  if (!S || !S.list.length) return card("cardW", "W. 다음 2주 필요 자재", "작업 간트 × 소모 기록", empty(noGantt));
  const { tasks, pns } = S.up;
  if (!tasks.length) return card("cardW", "W. 다음 2주 필요 자재", "작업 간트에서 14일 안에 시작할 작업 기준", empty("14일 안에 시작할 작업이 없습니다."));
  const badge = r => {
    const lv = readyLevel(r);
    return lv === "none" ? '<span class="badge">재고 정보 없음</span>' : `<span class="badge ${lv === "good" ? "badge-success" : lv === "warn" ? "badge-warning" : "badge-error"}">${Math.round(r * 100)}%</span>`;
  };
  const tRows = tasks.map(o => `<tr data-k="W-t-${esc(o.id)}"><td>${esc(o.no)}</td><td class="num">${md(o.start)}</td><td>${o.gate}</td><td>${o.kitAt ? '<span class="badge badge-success">키트 준비</span>' : badge(o.kit.ready)}</td></tr>`);
  const pRows = pns.slice(0, 10).map(p => `<tr data-k="W-p-${esc(p.pn)}"><td>${esc(p.pn)}</td><td class="num">${nf(p.need)} ${esc(p.unit)}</td><td class="num">${p.stock === null ? "-" : nf(p.stock)}</td><td class="num">${p.short === null ? "-" : p.short ? `<b style="color:var(--color-text-error)">${nf(p.short)}</b>` : "0"}</td></tr>`);
  return card("cardW", "W. 다음 2주 필요 자재", `작업 간트에서 14일 안에 시작할 작업 ${tasks.length}개 · 같은 공정 다른 넘버의 평균 소모로 예상 · 재고는 먼저 시작하는 작업부터 나눔`,
    listTable(["넘버", { t: "시작", num: 1 }, "게이트", "키트 준비율"], tRows)
    + (pRows.length ? listTable(["PN", { t: "예상 필요", num: 1 }, { t: "재고", num: 1 }, { t: "부족", num: 1 }], pRows) : "")
    + `<div class="note">키트 준비가 끝나면 작업 간트에서 막대를 눌러 [키트 준비]를 누르세요. 그 작업은 합계에서 빠집니다.</div>`);
}

/* Y. 공정별 계획 vs 실제 작업일 */
export function cardY(S, W) {
  if (!S || !S.list.length) return card("cardY", "Y. 공정별 계획 vs 실제 작업일", "작업 간트 × 소모 기록", empty(noGantt));
  const g = S.tat;
  const done = S.list.filter(o => o.a.done), late = done.filter(o => o.a.delay > 0);
  const slip = S.acs.filter(a => !a.complete && a.slip > 0);
  const kpis = `<div class="kpis" data-k="Y-kpis">
    <div class="kpi"><b>${done.length ? Math.round(late.length / done.length * 100) : 0}%</b><span>끝난 작업 중 늦은 비율</span></div>
    <div class="kpi"><b>${late.length ? nf(Math.round(late.reduce((s, o) => s + o.a.delay, 0) / late.length * 10) / 10) : 0}일</b><span>늦은 작업 평균 지연</span></div>
    <div class="kpi"><b>${slip.length}</b><span>완료일이 밀릴 기체${slip.length ? ` · ${slip.slice(0, 2).map(a => `${esc(a.ac)} +${a.slip}`).join(", ")}` : ""}</span></div>
  </div>`;
  if (!g.length) return card("cardY", "Y. 공정별 계획 vs 실제 작업일", "끝난 작업 기준", kpis + empty("아직 끝난 작업이 없습니다."));
  const rowH = 46, bh = 11, R = 70;
  const max = Math.max(...g.flatMap(o => [o.plan, o.act]), 1);
  const X = v => (W - R) * v / max;
  let s = `<svg viewBox="0 0 ${W} ${g.length * rowH}" role="img" aria-label="공정별 계획과 실제 작업일">`;
  g.forEach((o, i) => {
    const y = i * rowH, b1 = y + 18, b2 = b1 + bh + 3;
    const warn = o.rate >= 0.3;
    s += T(0, y + 13, `${o.process} 공정 · ${o.n}건`, { size: 13, weight: 600, k: `Y-l-${o.process}` });
    s += T(W, y + 13, `늦음 ${Math.round(o.rate * 100)}%`, { size: 12, anchor: "end", fill: warn ? C.warn : C.quiet, weight: warn ? 600 : 400, k: `Y-r-${o.process}` });
    s += `<rect data-k="Y-p-${o.process}" x="0" y="${b1}" width="${Math.max(1, X(o.plan))}" height="${bh}" rx="3" fill="${C.req}"><title>계획 평균 ${nf(Math.round(o.plan * 10) / 10)}일 (버퍼 포함)</title></rect>`;
    s += T(X(o.plan) + 5, b1 + 9, nf(Math.round(o.plan * 10) / 10), { size: 11, fill: C.quiet, k: `Y-pv-${o.process}` });
    s += `<rect data-k="Y-a-${o.process}" x="0" y="${b2}" width="${Math.max(1, X(o.act))}" height="${bh}" rx="3" fill="${o.act > o.plan + 0.5 ? C.red : C.use}"><title>실제 평균 ${nf(Math.round(o.act * 10) / 10)}일</title></rect>`;
    s += T(X(o.act) + 5, b2 + 9, nf(Math.round(o.act * 10) / 10), { size: 11, weight: 600, k: `Y-av-${o.process}` });
  });
  return card("cardY", "Y. 공정별 계획 vs 실제 작업일 (TAT)", "전체 기간 · 끝난 작업 · 근무일 기준 · 위 = 계획(버퍼 포함), 아래 = 실제 (계획보다 길면 빨강)",
    kpis + `<div class="legend"><span><i class="sw-req"></i>계획</span><span><i style="background:var(--color-accent)"></i>실제</span><span><i style="background:var(--color-error)"></i>계획보다 김</span></div>` + s + "</svg>");
}

/* Z. 지연·보류 원인 + 일정 밖 소모 */
export function cardZ(S, W, name = n => n) {
  if (!S || !S.list.length) return "";
  const h = S.hold;
  if (!h.n) return card("cardZ", "Z. 지연·보류 원인", "", empty("늦어지거나 보류된 작업이 없습니다."));
  const rowH = 28, LW = 70, max = Math.max(...h.bars.map(o => o.n), 1);
  let s = `<svg viewBox="0 0 ${W} ${h.bars.length * rowH}" role="img" aria-label="지연 원인">`;
  h.bars.forEach((o, i) => {
    const y = i * rowH, w = (W - LW - 40) * o.n / max;
    s += T(0, y + 17, o.k, { size: 13, weight: i === 0 ? 700 : 400, fill: o.k === "미기록" ? C.quiet : C.ink, k: `Z-l-${o.k}` });
    s += `<rect data-k="Z-b-${o.k}" x="${LW}" y="${y + 6}" width="${Math.max(1, w)}" height="16" rx="3" fill="${o.k === "자재" ? C.red : o.k === "미기록" ? C.req : C.orange}"/>`;
    s += T(LW + w + 6, y + 18, `${o.n}건`, { size: 12, weight: 600, k: `Z-v-${o.k}` });
  });
  s += "</svg>";
  const out = S.out;
  const outRows = out.slice(0, 6).map(o => `<tr data-k="Z-o-${o.no}-${o.ts}"><td>${esc(o.no)}</td><td class="num">${md(new Date(o.ts + 9 * 3600e3).toISOString().slice(0, 10))}</td><td>${esc(o.pn)}</td><td>${esc(name(o.user))}</td><td>${o.after ? "완료 뒤" : "시작 전"}</td></tr>`);
  return card("cardZ", "Z. 지연·보류 원인", `늦어지거나 보류된 작업 ${h.n}개 · 작업 간트에서 고른 사유 · 미기록 = 사유를 안 고름`,
    s + `<div class="note">이 중 <b>${Math.round(h.share * 100)}%</b>는 계획 기간 안에 처리 안 된 청구가 있었어요 (자재 대기 의심).</div>`
    + (out.length ? `<div class="sub" style="margin-top:12px">일정 밖 소모 ${out.length}건 — [시작] 3일 전보다 이르거나 [완료] 3일 뒤에 찍힌 소모. 넘버를 잘못 적었을 수 있어요.</div>`
      + listTable(["넘버", { t: "날짜", num: 1 }, "PN", "작업자", "위치"], outRows) : ""));
}
