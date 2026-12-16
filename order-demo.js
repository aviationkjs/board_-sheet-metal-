/*
 * 단체 주문 체험 화면 — Firebase 규칙을 게시하기 전에만 씁니다.
 * 실제 주문과 같은 모양의 자료를 이 휴대폰(localStorage)에만 두고, 서버에는 아무것도 보내지 않습니다.
 */
const KEY = "order.demo";
export const NAMES = ["예시1", "예시2", "예시3"];

export function sample(now) {
  const d = (name, price, x) => ({ kind: "drink", name, price, ...x }), m = (name, price, x) => ({ kind: "meal", name, price, ...x });
  const e = (by, lines) => ({ round: 1, state: "order", updatedAt: now, by, lines });
  return {
    info: { round: 1, title: "점심 주문 (예시)", desc: "메뉴와 가격은 예시입니다. 마음껏 눌러 보세요.", by: "예시", openedAt: now, closeAt: now + 3 * 3600000 },
    items: {
      "01": d("아메리카노", 3000, { temp: "both", up: 500 }), "02": d("카페라떼", 4000, { temp: "both" }),
      "03": d("자몽에이드", 4500, { temp: "ice" }), "04": d("유자차", 4000, { temp: "hot" }), "05": d("콜라", 2000),
      "06": m("제육덮밥", 9000, { up: 1000 }), "07": m("짬뽕", 9500, { up: 1000 }), "08": m("김치찌개", 8500), "09": m("김밥", 4000),
      "10": { kind: "shirt", name: "단체 티셔츠", price: 12000, up: 2000 }
    },
    entries: {
      "예시1": e("예시1", { 0: { item: "01", name: "아메리카노", temp: "아이스", qty: 1, price: 3000 }, 1: { item: "06", name: "제육덮밥", qty: 1, price: 9000 } }),
      "예시2": e("예시2", { 0: { item: "08", name: "김치찌개", qty: 1, price: 8500, memo: "덜 맵게" } })
    }
  };
}
export function load(now) {
  try {
    const o = JSON.parse(localStorage.getItem(KEY));
    if (o && o.info && o.items && now < o.info.closeAt + 3600000) return o;      // 마감하고 1시간이 지나면 새 예시로
  } catch (e) { /* 저장이 막힌 기기: 예시만 보여 줌 */ }
  return sample(now);
}
export function store(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* 새로고침하면 처음 예시로 */ } }
export function clear() { try { localStorage.removeItem(KEY); } catch (e) { /* 없음 */ } }

/** Firebase update() 와 같은 뜻: null 은 삭제, 서버 시각 자리는 지금 시각 */
export function apply(order, base, patch, now) {
  const root = JSON.parse(JSON.stringify({ order }));
  const val = v => v && typeof v === "object" ? (v[".sv"] ? now : Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null && x !== undefined).map(([k, x]) => [k, val(x)]))) : v;
  for (const [k, v] of Object.entries(patch)) {
    const path = [base, k].filter(Boolean).join("/").split("/"), last = path.pop();
    let o = root; for (const p of path) o = o[p] = o[p] && typeof o[p] === "object" ? o[p] : {};
    if (v === null) delete o[last]; else o[last] = val(v);
  }
  return root.order;
}
