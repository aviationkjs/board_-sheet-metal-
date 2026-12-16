/*
 * 단체 주문 그림 — 사진 없이 코드(SVG)로 그립니다. 저장 용량과 다운로드가 들지 않습니다.
 * 품목 이름을 보고 모양과 색을 고르고, 담당자가 모양을 직접 정할 수도 있습니다. (품목의 art 값)
 */
export const ARTS = {
  drink: { coffee: "커피", latte: "라떼", tea: "차", ade: "에이드·주스", bottle: "병·캔" },
  meal:  { rice: "밥", noodle: "면", soup: "국·찌개", snack: "분식·빵" },
  shirt: {}                                                    // 모양은 하나, 색은 주문할 때 고름
};
const has = (s, ...w) => w.some(x => s.includes(x));

export function guessArt(kind, name) {
  const s = String(name || "").replace(/\s/g, "").toLowerCase();
  if (kind === "meal") {
    if (has(s, "국밥", "찌개", "탕", "전골", "해장국", "미역국", "설렁", "수프") && !has(s, "탕수육", "탕면")) return "soup";
    if (has(s, "면", "국수", "파스타", "우동", "짬뽕", "소바", "스파게티")) return "noodle";
    if (has(s, "김밥", "떡볶이", "샌드", "버거", "토스트", "빵", "피자", "만두", "핫도그")) return "snack";
    return "rice";
  }
  if (has(s, "콜라", "사이다", "생수", "캔", "병", "이온", "탄산수")) return "bottle";
  if (has(s, "라떼", "라테", "모카", "카푸치노", "마끼아또", "마키아토", "밀크", "우유", "초코", "코코아")) return "latte";
  if (has(s, "에이드", "주스", "쥬스", "스무디", "요거트", "레모네이드")) return "ade";
  if (has(s, "녹차", "홍차", "유자", "캐모마일", "페퍼민트", "얼그레이", "아이스티", "차") ) return "tea";
  return "coffee";
}

function tint(art, name) {
  const s = String(name || "");
  if (has(s, "딸기", "베리")) return "#F27C93";
  if (has(s, "자몽", "복숭아")) return "#F58A63";
  if (has(s, "레몬", "유자", "망고", "파인")) return "#F7C736";
  if (has(s, "오렌지", "감귤")) return "#F79A2B";
  if (has(s, "녹차", "말차", "청포도", "매실", "키위")) return "#93B84A";
  if (has(s, "초코", "모카", "코코아")) return "#8A5A3C";
  if (has(s, "콜라")) return "#5A3421";
  if (has(s, "사이다")) return "#7CC67F";
  if (has(s, "블루", "소다", "이온")) return "#5AB4E8";
  return { coffee: "#5A3421", latte: "#C99A6B", tea: "#D9913A", ade: "#F7C736", bottle: "#5AB4E8" }[art];
}

const L = "#33424F";                                          // 윤곽선
const steam = `<path d="M24 14c-3-3 3-5 0-9M33 14c-3-3 3-5 0-9M42 14c-3-3 3-5 0-9" fill="none" stroke="#9AA8B5" stroke-width="2.5" stroke-linecap="round"/>`;
const bowl = `<path d="M8 34h48c0 12-8 20-17 21H25C16 54 8 46 8 34z" fill="#E5533D" stroke="${L}" stroke-width="2" stroke-linejoin="round"/><path d="M13 42h38" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".7"/>`;

function iceCup(c, art) {                                      // 투명 컵 · 얼음 · 빨대
  return `<path d="M39 22 44 4l7-1" fill="none" stroke="#E5533D" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M15 16h34l-4 43H19z" fill="#fff" opacity=".9"/>
    <path d="M16 25h32l-3.2 34H19.2z" fill="${c}"/>
    ${art === "latte" ? `<path d="M16 25h32l-1 10c-6 5-9-2-15 1s-10 2-15-1z" fill="#FFF3E2"/>` : ""}
    <g fill="#fff" fill-opacity=".62" stroke="#fff" stroke-width="1.2"><rect x="20" y="28" width="10" height="10" rx="2" transform="rotate(-12 25 33)"/><rect x="33" y="27" width="10" height="10" rx="2" transform="rotate(14 38 32)"/><rect x="27" y="39" width="9" height="9" rx="2" transform="rotate(8 31 43)"/></g>
    ${art === "ade" ? `<g fill="#fff" opacity=".8"><circle cx="24" cy="52" r="1.6"/><circle cx="31" cy="54" r="1.3"/><circle cx="39" cy="50" r="1.8"/></g>` : ""}
    <path d="M15 16h34l-4 43H19z" fill="none" stroke="${L}" stroke-width="2" stroke-linejoin="round"/><path d="M12 16h40" stroke="${L}" stroke-width="3" stroke-linecap="round"/>`;
}
function hotCup(c, art) {                                      // 머그잔 · 김
  return `${steam}<path d="M46 28h5a7 7 0 0 1 0 17h-6" fill="none" stroke="${L}" stroke-width="3.5"/>
    <path d="M11 22h36v22c0 8-5 13-12 13H23c-7 0-12-5-12-13z" fill="#fff" stroke="${L}" stroke-width="2" stroke-linejoin="round"/>
    <ellipse cx="29" cy="23" rx="18" ry="5" fill="${c}" stroke="${L}" stroke-width="2"/>
    ${art === "latte" ? `<path d="M29 27c-5-2-6-5-3-5 2 0 3 1 3 1s1-1 3-1c3 0 2 3-3 5z" fill="#FFF3E2"/>` : ""}
    ${art === "tea" ? `<path d="M20 26v10" stroke="${L}" stroke-width="1.5"/><rect x="15" y="36" width="10" height="9" rx="1.5" fill="#93B84A"/>` : `<path d="M11 40h36v4c0 2 0 4-1 5H12c-1-1-1-3-1-5z" fill="${c}" opacity=".35"/>`}`;
}
const bottle = c => `<rect x="26" y="4" width="12" height="7" rx="2" fill="#E5533D" stroke="${L}" stroke-width="2"/>
    <path d="M27 11h10v6c0 4 7 6 7 13v25c0 3-2 5-5 5H25c-3 0-5-2-5-5V30c0-7 7-9 7-13z" fill="${c}" stroke="${L}" stroke-width="2" stroke-linejoin="round"/><path d="M21 34h22v13H21z" fill="#fff" opacity=".9"/><path d="M25 40h14" stroke="${c}" stroke-width="3" stroke-linecap="round"/>`;

const MEAL = {
  rice: `<path d="M12 34c0-12 9-19 20-19s20 7 20 19z" fill="#fff" stroke="${L}" stroke-width="2"/><path d="M19 27c4-9 22-9 26 0-5 5-20 5-26 0z" fill="#B5522E"/><circle cx="27" cy="23" r="2" fill="#6FA843"/><circle cx="36" cy="25" r="2" fill="#6FA843"/><circle cx="33" cy="20" r="1.6" fill="#F7C736"/>${bowl}`,
  noodle: `<path d="M38 30 56 8M44 31 60 12" stroke="#B47B45" stroke-width="3" stroke-linecap="round"/><ellipse cx="32" cy="33" rx="23" ry="8" fill="#F6D58B" stroke="${L}" stroke-width="2"/><path d="M15 32c5-6 9 4 14-1s9 4 14-1M20 35c4-4 8 3 12-1s7 2 10-1" fill="none" stroke="#D29A35" stroke-width="2" stroke-linecap="round"/><circle cx="24" cy="29" r="4" fill="#fff" stroke="${L}" stroke-width="1.5"/><circle cx="24" cy="29" r="1.8" fill="#F7C736"/>${bowl}`,
  soup: `${steam}<path d="M5 33h6M53 33h6" stroke="${L}" stroke-width="5" stroke-linecap="round"/><path d="M10 27h44v16c0 9-6 14-14 14H24c-8 0-14-5-14-14z" fill="#4A5763" stroke="${L}" stroke-width="2"/><ellipse cx="32" cy="27" rx="22" ry="7" fill="#D9482B" stroke="${L}" stroke-width="2"/><rect x="21" y="23" width="8" height="5" rx="1" fill="#fff"/><rect x="34" y="25" width="8" height="5" rx="1" fill="#fff"/><path d="M29 22h7" stroke="#6FA843" stroke-width="2.5" stroke-linecap="round"/>`,
  snack: `<path d="M9 28c0-11 10-17 23-17s23 6 23 17z" fill="#E7A550" stroke="${L}" stroke-width="2" stroke-linejoin="round"/><g fill="#FFF3E2"><ellipse cx="24" cy="19" rx="2" ry="1.2"/><ellipse cx="34" cy="17" rx="2" ry="1.2"/><ellipse cx="42" cy="22" rx="2" ry="1.2"/></g><path d="M7 31c4-4 8 3 12 0s8 3 13 0 9 3 13 0 8 3 12 0v5H7z" fill="#7FB44B"/><rect x="8" y="36" width="48" height="7" rx="3" fill="#8A4A2C" stroke="${L}" stroke-width="1.5"/><path d="M9 43h46v4c0 5-4 8-9 8H18c-5 0-9-3-9-8z" fill="#E7A550" stroke="${L}" stroke-width="2" stroke-linejoin="round"/>`
};

/** 티셔츠: [몸판, 그늘, 바느질선] */
const SHIRT = {
  "검은색": ["#25272B", "#111214", "#70757D"], "초록색": ["#2F8A50", "#216A3B", "#A5DDB8"], "갈색": ["#85552F", "#653E20", "#DDB48F"],
  "군청색": ["#25407F", "#182C5C", "#93ABE3"], "흰색": ["#FFFFFF", "#E3E8ED", "#A3AFBA"],
  "회색": ["#9AA3AC", "#7B848D", "#E2E6EA"], "빨간색": ["#D5303A", "#A8202A", "#FFB9BD"], "파란색": ["#2D73E0", "#1F57B0", "#B5D0FF"],
  "하늘색": ["#8CCBF2", "#67AEDA", "#3F84AE"], "노란색": ["#FAD53C", "#DDB61F", "#9A7B08"], "주황색": ["#F58A2A", "#D06D13", "#FFDDBE"],
  "분홍색": ["#F7A5C0", "#E2819F", "#B34D6F"], "보라색": ["#7A4CB8", "#5C3592", "#D5BEF3"], "베이지색": ["#E8D7B8", "#CFBB97", "#957F58"], "카키색": ["#6F6F42", "#54542F", "#CFCFA3"]
};
function shirt(color) {
  const [c, dark, seam] = SHIRT[color] || SHIRT["검은색"];
  return `<path d="M23 8 10 14 2 28l10 6 4-6v28c0 2 1 3 3 3h26c2 0 3-1 3-3V28l4 6 10-6-8-14-13-6c-3 6-15 6-18 0z" fill="${c}"/>
    <path d="M48 28v28c0 2-1 3-3 3h-7c5-9 5-22 4-35z" fill="${dark}" opacity=".75"/>
    <path d="M23 8c3 6 15 6 18 0l2 1c-3 9-19 9-22 0z" fill="${dark}"/>
    <path d="M5 26.5l9 5.2M59 26.5l-9 5.2M17 55h30" fill="none" stroke="${seam}" stroke-width="1.2" stroke-dasharray="2 1.5"/>
    <path d="M16 28c0-4-.5-7-2-10M48 28c0-4 .5-7 2-10" fill="none" stroke="${seam}" stroke-width="1.2" stroke-linecap="round"/>
    <path d="M23 8 10 14 2 28l10 6 4-6v28c0 2 1 3 3 3h26c2 0 3-1 3-3V28l4 6 10-6-8-14-13-6c-3 6-15 6-18 0z" fill="none" stroke="${L}" stroke-width="2" stroke-linejoin="round"/>`;
}

/** temp: "아이스" | "HOT" | "" — 온도 구분이 없는 음료는 차가운 컵으로 그립니다 */
export function art(item, temp, color) {
  if (item.kind === "shirt") return svg(shirt(color || (item.colors && item.colors[0])));
  const list = ARTS[item.kind] || ARTS.drink, k = list[item.art] ? item.art : guessArt(item.kind, item.name);
  const body = item.kind === "meal" ? MEAL[k] : k === "bottle" ? bottle(tint(k, item.name)) : temp === "HOT" ? hotCup(tint(k, item.name), k) : iceCup(tint(k, item.name), k);
  return svg(body);
}
const svg = body => `<svg class="art" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${body}</svg>`;
