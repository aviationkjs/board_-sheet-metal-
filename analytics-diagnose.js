// 진단 (인사이트 ①단계): 따로 뜬 신호 여러 개를 엮어 "무슨 일인지 · 왜일 수 있는지 · 무엇을 확인하고 할지"로 말합니다.
// 신호(인사이트)는 analytics-insight.js 가 만들고, 여기서는 그 신호들의 조합만 봅니다. 외부 AI 없음.
// 원인 후보·할 일 문장은 현장 지식으로 계속 다듬을 초안입니다.
import { normPn } from "./stats-keys.js?v=20261202b";
import { scheduleDx } from "./work-schedule.js?v=20261204";
import { toolDx } from "./tool-analysis.js?v=20261204b";
import { crewDx } from "./crew-calc.js?v=20261204";

const pct = v => Math.round(v * 100);
const r1 = v => Math.round(v * 10) / 10;

export function diagnose(ins, ctx) {
  const { name, rows } = ctx;
  const by = id => ins.filter(o => o.id === id);
  const has = (id, f = () => true) => ins.find(o => o.id === id && f(o.d || {}));
  const out = [];
  const used = new Set();            // 한 신호는 진단 하나에만 근거로
  const take = list => list.filter(Boolean).filter(o => !used.has(o)).map(o => (used.add(o), o));
  const push = (o) => out.push({ grade: "주의", ...o, score: (o.grade === "참고" ? 2 : 3) * (o.evidence.length + 1) });

  /* 1. 특정 기체·공정에 자재가 몰림 → 기체 상태 / 작업 범위 / 재작업 */
  for (const a2 of by("A2").slice(0, 3)) {
    const { ac, proc, x } = a2.d;
    const q1 = has("Q1", d => d.proc === proc), a8 = has("A8", d => d.ac === ac), p4 = has("P4", d => d.proc === proc);
    const ev = take([a2, q1, a8, p4]); if (!ev.length) continue;
    const rw = q1 || a8;
    push({ id: "X1", key: ac + proc, title: `${ac}의 ${proc} 공정에 자재가 몰려 있어요`,
      summary: `같은 공정을 한 다른 기체보다 ${r1(x)}배 썼어요${rw ? ". 재작업·파손 사유도 함께 높아요" : ""}.`,
      evidence: ev,
      causes: [
        `${ac} 해당 구역의 손상(부식·균열) 범위가 다른 기체보다 큼`,
        "추가 결함 발견이나 작업 범위 확대(추가 지시·SB 적용 등)",
        rw ? "같은 작업을 다시 한 재작업 반복 (홀 가공·체결 불량 등)" : "청구 단위가 커서 남은 자재까지 소모로 잡힘",
      ],
      checks: [`${ac} ${proc} 공정 결함 기록과 작업 지시 범위`, `넘버 ${ac}-${proc}의 청구·소모 내역 (날짜·사람·PN)`, "같은 구역의 다른 기체 이력과 비교"],
      actions: ["다음 입고 기체의 같은 구역 사전 점검 범위를 넓혀 미리 자재 확보", rw ? "재작업 원인을 확인해 실수 방지 대상으로 등록" : "구역별 표준 소요량을 정해 이상치 기준으로 사용"],
      go: a2.go });
  }

  /* 2. 재작업·파손이 반복되는 공정 → 절차 / 숙련 / 자재 */
  for (const q1 of by("Q1")) {
    if (used.has(q1)) continue;
    const { proc, s } = q1.d;
    const p7 = has("P7", d => d.proc === proc), q3 = has("Q3");
    const ev = take([q1, p7, q3]);
    push({ id: "X2", key: "Q" + proc, title: `${proc} 공정은 재작업이 반복돼요`,
      summary: `소모의 ${pct(s)}%가 재작업·파손이에요${p7 ? `. 작업이 ${name(p7.d.user)}에게 몰려 있어 개인 방식 영향일 수 있어요` : ""}.`,
      evidence: ev,
      causes: ["작업 절차나 지그·공구가 실수를 쉽게 허용함", p7 ? "한 사람 방식에 의존 (숙련·습관 차이)" : "작업자마다 방식이 달라 품질이 고르지 않음", q3 ? `특정 자재(${q3.d.pn})가 다루기 어렵거나 보관 중 손상` : "자재 불량이나 규격 혼동"],
      checks: ["재작업 건의 날짜·사람·PN 분포 (근거 → P 사유 막대)", "작업 지침서 해당 단계와 실제 방법 차이", "재작업 전후 검사 기록"],
      actions: ["실수 방지(미스테이크 프루핑) 대상으로 선정해 원인 단계에 확인 장치 추가", "작업 전 점검표 한 줄 추가 (예: 홀 지름·간격 게이지 확인)"],
      go: q1.go });
  }

  /* 3. 청구해 두고 덜·늦게 씀 → 미리 청구 / 청구 단위 / 개인 보관 */
  const p2 = by("P2"), u2 = by("U2"), t2 = has("T2"), t5 = has("T5");
  if (p2.length || u2.length) {
    const ev = take([...p2.slice(0, 2), ...u2.slice(0, 2), t2, t5]);
    if (ev.length) push({ id: "X3", key: "stock", title: "청구해 두고 덜 쓰거나 늦게 쓰는 흐름이 있어요",
      summary: [p2.length ? `${p2.map(o => o.d.proc).join("·")} 공정` : "", u2.length ? `${u2.length}명` : ""].filter(Boolean).join(", ") + `에서 청구량보다 소모가 적어요${t2 ? ". 월말에 청구가 몰려요" : ""}.`,
      evidence: ev,
      causes: ["다음 작업에 대비해 미리 넉넉히 청구 (작업 현장 보관)", t2 ? "월말에 몰아서 한꺼번에 청구하는 습관" : "청구 단위(포장 단위)가 실제 사용량보다 큼", "남은 자재 반납 절차가 번거로워 그대로 둠"],
      checks: ["현장·개인 보관 중인 남은 자재", "청구~첫 소모까지 걸린 날 (T4·T5)", "포장 단위와 1회 사용량"],
      actions: ["남은 자재 반납 칸(또는 '반납' 버튼) 만들기", "자주 쓰는 PN은 주간 단위로 나눠 청구"],
      go: (p2[0] || u2[0]).go });
  }

  /* 4. 청구보다 더 씀 → 공용 재고 사용 / 청구 누락 */
  for (const p3 of by("P3").slice(0, 2)) {
    if (used.has(p3)) continue;
    const ev = take([p3]);
    push({ id: "X4", key: "P3" + p3.d.proc, grade: "참고", title: `${p3.d.proc} 공정은 청구 없이 꺼내 쓴 자재가 있어요`,
      summary: `청구보다 ${pct(p3.d.ratio - 1)}% 더 썼어요. 청구와 소모 기록이 어긋나 있어요.`,
      evidence: ev,
      causes: ["공용 재고에서 바로 꺼내 쓰고 청구는 하지 않음", "다른 공정·넘버로 청구한 자재를 이 공정에 씀", "청구 입력 누락"],
      checks: ["그 공정 넘버별 청구 기록과 소모 기록", "공용 재고 출고 기록"],
      actions: ["소모할 때 넘버를 꼭 적도록 안내 (청구와 이어짐)", "공용 재고 사용도 청구로 남기는 규칙 정하기"],
      go: p3.go });
  }

  /* 5. 한 사람에게 의존 → 부재 시 공백 위험 */
  for (const p7 of by("P7").slice(0, 2)) {
    if (used.has(p7)) continue;
    const { proc, user, share } = p7.d;
    const ev = take([p7, has("U4", d => d.user === user)]);
    push({ id: "X5", key: "P7" + proc, grade: "참고", title: `${proc} 공정이 한 사람에게 의존해요`,
      summary: `${name(user)}이(가) ${pct(share)}%를 맡고 있어요. 그 사람이 빠지면 작업과 자재 판단이 멈출 수 있어요.`,
      evidence: ev,
      causes: ["숙련자 전담 배치", "작업 방법이 문서보다 경험에 의존"],
      checks: ["이 공정을 할 수 있는 다른 인원", "작업 지침서가 실제 방법을 담고 있는지"],
      actions: ["다른 인원과 짝 작업으로 교차 교육", "전담자의 방법을 사진·순서로 표준화"],
      go: p7.go });
  }

  /* 6. 급증 → 입고 기체 / 작업 범위 / 일시 재작업 */
  const p4 = by("P4").filter(o => !used.has(o)), m8 = by("M8").filter(o => !used.has(o)), u3 = by("U3").filter(o => !used.has(o));
  if (p4.length) {
    const ev = take([...p4.slice(0, 2), ...m8.slice(0, 1), ...u3.slice(0, 1), has("M9"), has("A4")]);
    push({ id: "X6", key: "spike", title: `${p4.map(o => o.d.proc).slice(0, 2).join("·")} 공정 소모가 갑자기 늘었어요`,
      summary: `평소의 ${r1(Math.max(...p4.map(o => o.d.x)))}배까지 늘었어요. 일시적인지, 계속될지가 재고 판단의 핵심이에요.`,
      evidence: ev,
      causes: ["그 공정 작업이 많은 기체가 들어옴 (입고 일정)", has("M9") ? "새 PN이 쓰이기 시작함 → 작업 범위·설계 변경" : "작업 범위 변경이나 추가 지시", "일시적인 재작업·불량"],
      checks: ["그 달 넘버(기체)별 소모 (근거 → 기체별 R)", "새로 쓰인 PN과 작업 지시", "다음 달 입고 예정 기체"],
      actions: ["계속될 것 같으면 해당 PN 최소 재고를 올림", "일시적이면 원인 건만 기록하고 기준 유지"],
      go: p4[0].go });
  }

  /* 7. 재고 바닥 위험 → 사용 증가 + 조달 기간 */
  const stock = [...by("M2"), ...by("M4"), ...by("M3")].filter(o => !used.has(o));
  const seen = new Set();
  for (const m of stock) {
    const k = normPn(m.d.pn); if (seen.has(k) || seen.size >= 2) continue; seen.add(k);
    const sp = has("M8", d => normPn(d.pn) === k), c3 = has("C3", d => normPn(d.pn) === k);
    const ev = take([...stock.filter(o => normPn(o.d.pn) === k), sp, c3]);
    push({ id: "X7", key: "M" + k, title: `${m.d.pn} 재고가 버티지 못할 수 있어요`,
      summary: `${sp ? "사용이 평소보다 늘었고, " : ""}${c3 ? "청구 간격도 짧아졌어요. " : ""}지금 속도로는 조달 기간 안에 최소 재고 아래로 내려가요.`,
      evidence: ev,
      causes: [sp ? "최근 사용량 증가 (급증 신호와 같은 원인일 가능성)" : "평소 사용 속도 대비 최소 재고가 낮게 잡힘", "조달 기간이 김"],
      checks: ["현재고 실물 확인", "다음 달 입고 기체의 예상 사용량", "대체 가능한 PN"],
      actions: ["지금 주문", "최소 재고를 '하루 사용량 × (조달 기간 + 7일)'로 다시 잡기"],
      go: m.go });
  }

  /* 8. 처리 병목 → 조달 경로 / 담당 / 재고 없음 */
  const r1s = by("R1").filter(o => !used.has(o)), r2 = has("R2");
  if (r1s.length || (r2 && !used.has(r2))) {
    const ev = take([...r1s.slice(0, 2), ...by("R4").slice(0, 1), r2]);
    if (ev.length) push({ id: "X8", key: "lead", title: "청구 처리가 막히는 곳이 있어요",
      summary: `${r1s.length ? `${r1s.slice(0, 3).map(o => o.d.proc).join("·")}${r1s.length > 3 ? ` 등 ${r1s.length}개` : ""} 공정 처리가 느리고` : ""}${r2 ? `${r1s.length ? ", " : ""}처리 안 된 청구가 ${r2.d.n}건 쌓여 있어요` : ""}.`,
      evidence: ev,
      causes: [has("R4") ? "B/S(구매) 경로라 조달이 오래 걸림" : "재고가 없어 구매로 넘어감", "처리 담당자 한 명에게 몰림", "오래된 청구가 처리 완료로 바뀌지 않고 남음 (입력 누락)"],
      checks: ["미처리 목록 중 오래된 것 (실제로 끝났는데 안 바꾼 건인지)", "느린 공정의 처리결과 비율(FMS·IR·B/S)"],
      actions: ["자주 B/S로 가는 PN은 미리 재고로 확보", "주 1회 미처리 청구 정리 시간 두기"],
      go: (r1s[0] || r2).go });
  }

  /* 9. 주기 이탈 → 청구 누락 의심 */
  const c1 = by("C1").filter(o => !used.has(o));
  if (c1.length) {
    const ev = take(c1.slice(0, 3));
    push({ id: "X9", key: "cycle", grade: "참고", title: "주기대로라면 벌써 청구됐을 자재가 있어요",
      summary: `${c1.map(o => o.d.pn).slice(0, 2).join(", ")} 등 ${c1.length}건이 평소 주기를 넘겼어요.`,
      evidence: ev,
      causes: ["그 공정 작업이 끝났거나 일정이 바뀜", "청구 입력이 빠짐 (다른 경로로 받아 씀)", "남은 재고로 버티는 중"],
      checks: ["해당 공정의 다음 작업 일정", "현장 재고"],
      actions: ["끝난 작업이면 그대로 두기 (다음 입고 때 다시 시작)", "입력 누락이면 청구 등록 안내"],
      go: c1[0].go });
  }

  /* 10. 입력 품질 → 분석 신뢰도 */
  const dq = ins.filter(o => ["D1", "D2", "D3", "D4", "D6", "D8", "D9"].includes(o.id) && !used.has(o));
  if (dq.length >= 2) {
    const ev = take(dq.slice(0, 3));
    push({ id: "X10", key: "dq", grade: "참고", title: "입력이 빠져서 분석이 틀어질 수 있어요",
      summary: `입력 문제 신호가 ${dq.length}개예요. 위 진단들도 이만큼 덜 정확해요.`,
      evidence: ev,
      causes: ["넘버·구분 칸을 비워도 저장됨", "같은 PN을 사람마다 다르게 적음"],
      checks: ["빠진 칸이 많은 사람·공정"],
      actions: ["넘버·구분을 필수 칸으로 바꾸기", "PN은 목록에서 고르게 하기"],
      go: dq[0].go });
  }

  /* 11~14. 작업일정 × 자재 (일정 지연·키트·주경로·버퍼) */
  for (const c of scheduleDx(ctx.sched)) out.push(c);
  /* 15~20. 인력·공구 */
  for (const c of crewDx(ctx.crew, ctx.name)) out.push(c);
  for (const c of toolDx(ctx.tools, ctx.sched)) out.push(c);

  // 아무 진단도 없으면 안정 상태 한 줄
  if (!out.length) {
    const good = ins.filter(o => o.grade === "좋음").slice(0, 3);
    out.push({ id: "X0", key: "ok", grade: "좋음", title: "지금은 엮어서 볼 만한 문제가 없어요", summary: "주의 신호가 서로 겹치지 않아요. 잘 되는 점을 유지하면 돼요.",
      evidence: good, causes: [], checks: [], actions: ["좋은 신호에 나온 방식(청구=소모, 빠른 처리)을 기준으로 삼기"], go: null, score: 0 });
  }
  return out.sort((a, b) => b.score - a.score);
}
