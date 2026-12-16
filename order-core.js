/*
 * 단체 주문 — 화면과 상관없는 계산만 모은 파일 (order.html · app.js 가 함께 씁니다)
 *
 * 저장 자리는 항상 같습니다. 새 주문을 열면 같은 자리에 덮어써서 용량이 늘지 않습니다.
 *   order/info                 회차·제목·설명·연 사람·마감 시각
 *   order/items/01~10          품목 (최대 10개)
 *   order/entries/{아이디}     한 사람의 주문 한 장 (lines 0~9) 또는 '이번엔 안 해요'
 */
export const MAX_ITEMS = 10, MAX_LINES = 10, MAX_QTY = 20;
export const SLOTS = Array.from({ length: MAX_ITEMS }, (_, i) => String(i + 1).padStart(2, "0"));
export const KINDS = { drink: "음료", meal: "식사", shirt: "티셔츠" };
/** 티셔츠 색과 사이즈. 주문 줄에는 opt 에 "검은색·L" 처럼 적습니다. */
// 저장할 때 순서(자리)로 적으므로, 색을 늘릴 때는 맨 뒤에만 붙이고 순서를 바꾸지 마세요. (최대 20색)
export const COLORS = ["검은색", "초록색", "갈색", "군청색", "흰색", "회색", "빨간색", "파란색", "하늘색", "노란색", "주황색", "분홍색", "보라색", "베이지색", "카키색"];
export const BASE_COLORS = COLORS.slice(0, 5);
/** 담당자가 이 품목에서 받기로 한 색 (따로 안 정했으면 기본 5색) */
export const colorsOf = it => it.colors && it.colors.length ? it.colors : BASE_COLORS;
export const SIZES = ["S", "M", "L", "XL", "2XL", "3XL"];
export const BIG_SIZES = ["2XL", "3XL"];                       // 추가금이 붙는 사이즈
export const TEMPS = { both: ["아이스", "HOT"], hot: ["HOT"], ice: ["아이스"] };
/** 화면과 복사 글에서 나누는 묶음. 아이스·HOT 둘 다 되는 음료는 양쪽에 나옵니다. */
export const GROUPS = [["아이스", "아이스 음료"], ["HOT", "HOT 음료"], ["", "그 밖의 음료"], ["meal", "식사"], ["shirt", "티셔츠"]];
export const groupsOf = it => it.kind === "meal" || it.kind === "shirt" ? [it.kind] : TEMPS[it.temp] || [""];
export const upLabel = kind => ({ drink: "큰 사이즈", meal: "곱빼기", shirt: "2XL 이상" }[kind]);

/*
 * 저장할 때 티셔츠는 kind "meal" + art "tshirt" 로 적습니다.
 * Firebase 규칙이 kind 를 drink/meal 만 받으므로, 규칙을 다시 게시하지 않아도 되게 하려는 것입니다.
 * 받을 색은 art 뒤에 붙입니다: "tshirt" 는 기본 5색, "tshirt1c" 처럼 뒤에 글자가 있으면 고른 색(비트를 36진수로).
 * 화면에서는 아래 두 함수로 바꿔 kind "shirt" + colors 로만 다룹니다.
 */
const colorCode = list => COLORS.reduce((m, c, i) => list.includes(c) ? m + 2 ** i : m, 0).toString(36);
export function toDb(it) {
  if (it.kind !== "shirt") return it;
  const { colors, ...rest } = it, code = colorCode(colorsOf(it));
  return { ...rest, kind: "meal", art: "tshirt" + (code === colorCode(BASE_COLORS) ? "" : code) };
}
export function fromDb(order) {
  if (!order || !order.items) return order;
  const items = Object.fromEntries(Object.entries(order.items).map(([s, it]) => {
    if (!it || !String(it.art || "").startsWith("tshirt")) return [s, it];
    const { art, ...rest } = it, m = parseInt(art.slice(6), 36) || 0, picked = COLORS.filter((_, i) => Math.floor(m / 2 ** i) % 2);
    return [s, { ...rest, kind: "shirt", colors: picked.length ? picked : BASE_COLORS }];
  }));
  return { ...order, items };
}
export const shirtOf = l => { const [color, size] = String(l.opt || "").split("·"); return { color, size }; };
/** 발주 글에서 품목 → 색 → 사이즈 순으로 놓기 위한 값 */
const shirtRank = l => { const { color, size } = shirtOf(l); return Number(l.item) * 100 + COLORS.indexOf(color) * 10 + SIZES.indexOf(size); };
/** 추가금이 붙는 주문인지, 지금 품목 기준 한 개 값이 얼마인지 */
const isUp = (l, item) => item.kind === "shirt" ? BIG_SIZES.includes(shirtOf(l).size) : !!l.opt;
export const priceNow = (l, item) => item.price + (isUp(l, item) ? item.up || 0 : 0);

export const isOpen = (info, now) => !!info && now < info.closeAt;
export const won = n => Number(n || 0).toLocaleString("ko-KR") + "원";

/** 품목과 고른 옵션으로 주문 한 줄을 만듭니다. 이름·가격은 주문할 때 값을 그대로 적어 둡니다. */
export function makeLine(slot, item, pick) {
  if (item.sold) throw new Error("품절된 메뉴입니다. 다른 메뉴를 골라 주세요.");
  const qty = Math.floor(Number(pick.qty));
  if (!(qty >= 1 && qty <= MAX_QTY)) throw new Error(`수량은 1~${MAX_QTY}개로 넣어 주세요.`);
  const line = { item: slot, name: item.name, qty, price: item.price };
  const opts = [];
  if (item.kind === "drink" && TEMPS[item.temp]) {
    if (!TEMPS[item.temp].includes(pick.temp)) throw new Error("아이스 / HOT이 바뀌었습니다. 닫고 다시 골라 주세요.");
    line.temp = pick.temp;
  }
  if (item.kind === "shirt") {
    if (!colorsOf(item).includes(pick.color)) throw new Error("색을 골라 주세요.");
    if (!SIZES.includes(pick.size)) throw new Error("사이즈를 골라 주세요.");
    opts.push(pick.color, pick.size);
    if (BIG_SIZES.includes(pick.size)) line.price += item.up || 0;
  } else if (typeof item.up === "number" && pick.up) { opts.push(upLabel(item.kind)); line.price += item.up; }
  if (opts.length) line.opt = opts.join("·");
  const memo = String(pick.memo || "").trim().slice(0, 40);
  if (memo) line.memo = memo;
  return line;
}

export const linesOf = e => Object.entries((e && e.lines) || {}).filter(([, l]) => l).sort(([a], [b]) => a - b);

/**
 * 주문한 뒤 품목이 바뀌었는지 봅니다. 주문 줄에는 주문할 때의 이름·가격이 남아 있어서 저절로 바뀌지 않습니다.
 *   ok: 그대로 · changed: 이름/가격이 바뀜(본인이 확인하면 새 내용으로) · repick: 고른 옵션이 없어짐 · sold: 품절(합계에서 뺌)
 */
export function lineState(l, item) {
  if (!item || item.sold) return "sold";
  if ((l.temp || "") && !(TEMPS[item.temp] || []).includes(l.temp)) return "repick";
  if (!l.temp && item.kind === "drink" && TEMPS[item.temp]) return "repick";
  if (item.kind === "shirt") { const { color, size } = shirtOf(l); if (!colorsOf(item).includes(color)) return "sold"; if (!SIZES.includes(size)) return "repick"; }
  else if (l.opt && typeof item.up !== "number") return "repick";
  return l.name === item.name && l.price === priceNow(l, item) ? "ok" : "changed";
}
/** 품절을 뺀, 실제로 발주할 줄 */
export const liveLines = (e, items) => linesOf(e).filter(([, l]) => lineState(l, (items || {})[l.item]) !== "sold");
/** 본인이 다시 확인하거나 골라야 하는 주문인지 */
export const needsCheck = (e, items) => linesOf(e).some(([, l]) => lineState(l, (items || {})[l.item]) !== "ok");
/** 바뀐 내용을 받아들인 새 주문 줄들 */
export function acceptLine(lines, key, item) {
  const { [key]: l, ...rest } = lines;
  return addLine(rest, makeLine(l.item, item, { temp: l.temp, up: !!l.opt, ...shirtOf(l), qty: l.qty, memo: l.memo }));
}
export const entryTotal = (e, items) => liveLines(e, items).reduce((s, [, l]) => s + l.price * l.qty, 0);

/** 같은 품목·옵션·요청이면 수량만 더하고, 아니면 빈 줄에 넣습니다. */
export function addLine(lines, line) {
  const out = { ...(lines || {}) };
  for (const [k, l] of Object.entries(out)) {
    if (l && l.item === line.item && l.price === line.price && (l.temp || "") === (line.temp || "") && (l.opt || "") === (line.opt || "") && (l.memo || "") === (line.memo || "")) {
      if (l.qty + line.qty > MAX_QTY) throw new Error(`한 메뉴는 ${MAX_QTY}개까지 담을 수 있습니다.`);
      out[k] = { ...l, qty: l.qty + line.qty };
      return out;
    }
  }
  for (let i = 0; i < MAX_LINES; i++) if (!out[i]) { out[i] = line; return out; }
  throw new Error(`한 사람은 ${MAX_LINES}가지까지 담을 수 있습니다.`);
}

export const qtyKey = (slot, temp) => slot + "|" + (temp || "");
/** 이번 회차 주문만 셉니다. */
export function summary(entries, round, items) {
  const s = { people: 0, skip: 0, qty: {} };
  for (const e of Object.values(entries || {})) {
    if (!e || e.round !== round) continue;
    if (e.state === "skip") { s.skip++; continue; }
    const ls = liveLines(e, items);
    if (!ls.length) continue;
    s.people++;
    for (const [, l] of ls) { const k = qtyKey(l.item, l.temp); s.qty[k] = (s.qty[k] || 0) + l.qty; }
  }
  return s;
}

export function leftText(ms) {
  if (ms <= 0) return "마감";
  const m = Math.floor(ms / 60000), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60);
  if (d) return `${d}일 ${h}시간 남음`;
  if (h) return `${h}시간 ${m % 60}분 남음`;
  if (m) return `${m}분 남음`;
  return `${Math.ceil(ms / 1000)}초 남음`;
}

const p2 = n => String(n).padStart(2, "0");
/** 오늘이면 '15:00', 다른 날이면 '12/17 15:00' */
export function timeText(ts, now = Date.now()) {
  const d = new Date(ts), t = `${p2(d.getHours())}:${p2(d.getMinutes())}`;
  return d.toDateString() === new Date(now).toDateString() ? t : `${d.getMonth() + 1}/${d.getDate()} ${t}`;
}
/** <input type="datetime-local"> 에 넣는 값 */
export function toLocalInput(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

/* ---------- 정리된 내역: 복사해서 옮길 수 있는 글자만 ---------- */
export const lineName = l => (l.temp ? l.temp + " " : "") + l.name + (l.opt ? ` (${l.opt})` : "");
const head = (info, now) => `[${info.title}]${isOpen(info, now) ? " 마감 전 중간 집계" : ""}`;
const current = order => Object.entries(order.entries || {}).filter(([, e]) => e && e.round === order.info.round);

/** 품목별: 업체에 보내는 글. 주문한 사람 이름은 넣지 않습니다. */
export function itemText(order, now) {
  const groups = Object.fromEntries(GROUPS.map(([g]) => [g, new Map()]));
  let qty = 0, sum = 0;
  for (const [, e] of current(order)) for (const [, l] of liveLines(e, order.items)) {
    const it = (order.items || {})[l.item], g = groups[it && it.kind !== "drink" ? it.kind : l.temp || ""], k = lineName(l);
    if (!g.has(k)) g.set(k, { qty: 0, memo: new Map(), rank: it && it.kind === "shirt" ? shirtRank(l) : 0 });
    const r = g.get(k); r.qty += l.qty; qty += l.qty; sum += l.price * l.qty;
    if (l.memo) r.memo.set(l.memo, (r.memo.get(l.memo) || 0) + l.qty);
  }
  const out = [head(order.info, now)];
  for (const [kind, label] of GROUPS) {
    if (!groups[kind].size) continue;
    out.push("", label);
    for (const [k, r] of [...groups[kind]].sort(([a, x], [b, y]) => x.rank - y.rank || a.localeCompare(b, "ko"))) {
      out.push(`- ${k} ${r.qty}개`);
      for (const [m, n] of r.memo) out.push(`   요청: ${m} ${n}개`);
    }
  }
  out.push("", `합계 ${qty}개 / ${won(sum)}`);
  return out.join("\n");
}

/** 사람별: 나눠 주고 돈을 걷을 때 쓰는 글. members 는 보드판 회원 아이디 */
export function peopleText(order, members, now) {
  const all = current(order), by = ([a], [b]) => a.localeCompare(b, "ko"), out = [head(order.info, now), ""];
  const ordered = all.filter(([, e]) => liveLines(e, order.items).length).sort(by);
  let sum = 0;
  for (const [u, e] of ordered) {
    sum += entryTotal(e, order.items);
    out.push(`${u}: ${liveLines(e, order.items).map(([, l]) => `${lineName(l)} ${l.qty}${l.memo ? ` [${l.memo}]` : ""}`).join(", ")} / ${won(entryTotal(e, order.items))}`);
  }
  out.push("", `주문 ${ordered.length}명 / ${won(sum)}`);
  const skip = all.filter(([, e]) => e.state === "skip").map(([u]) => u), done = new Set(all.map(([u]) => u));
  const check = all.filter(([, e]) => needsCheck(e, order.items)).sort(by).map(([u]) => u);
  const none = (members || []).filter(u => u !== "admin" && !done.has(u));
  if (skip.length) out.push(`안 함 ${skip.length}명: ${skip.join(", ")}`);
  if (check.length) out.push(`다시 확인할 사람 ${check.length}명: ${check.join(", ")}`);
  if (none.length) out.push(`미응답 ${none.length}명: ${none.join(", ")}`);
  return out.join("\n");
}
