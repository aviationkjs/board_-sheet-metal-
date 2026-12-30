/*
 * NSN 조회 — 방위사업청 국방표준종합서비스 API 를 화면에서 직접 부릅니다.
 * (Cloudflare Worker 를 거치면 해외에서 나가 오류 05 로 막혀서, 쓰는 사람 기기에서 바로 부르는 방식으로 바꿈)
 */
const API = "https://apis.data.go.kr/1690000/KDSISInfoService/getKDSISSpecNoList";
export const PER = 20;                                   // 한 쪽에 보이는 건수
const digits = s => String(s || "").replace(/\D/g, "");

/* 돌려주는 값: { total, items } 또는 { error, code } */
export async function search(key, by, q, page = 1) {
  const d = digits(q), niin = by === "nsn" && d.length === 9 ? d : "";
  const tries = niin ? [["scNsn", d], ["scIINbr4131", d.slice(2)]]   // 품목식별번호는 국가부호 두 자리를 뺀 7자리
    : by === "nsn" ? [["scNsn", d]]
    : by === "pn" ? [["scRefNbr3570", q]]
    : [[/[가-힣]/.test(q) ? "scShrtNmK122" : "scShrtNm2301", q]];
  let r;
  for (const [name, value] of tries) {
    r = await call(key, name, value, page);
    if (r.error) break;
    if (niin) { r.items = r.items.filter(it => digits(it.nsn).endsWith(niin)); r.total = r.items.length; }
    if (r.items.length) break;
  }
  return r;
}

async function call(key, name, value, page) {
  const k = key.includes("%") ? key : encodeURIComponent(key);        // Encoding · Decoding 키 둘 다 됨
  try {
    const res = await fetch(`${API}?serviceKey=${k}&pageNo=${page}&numOfRows=${PER}&${name}=${encodeURIComponent(value)}`,
      { signal: AbortSignal.timeout(20000) });
    return parse(await res.text());
  } catch (e) {
    return { error: navigator.onLine === false ? "인터넷에 연결되어 있지 않습니다." : "공공데이터포털에 연결하지 못했습니다. 잠시 뒤 다시 해 주세요." };
  }
}

export function parse(xml) {
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  const t = n => (doc.getElementsByTagName(n)[0]?.textContent || "").trim();
  const code = t("returnReasonCode") || t("resultCode");
  if (code === "22") return { code, error: "오늘 조회 횟수를 다 썼습니다. 내일 다시 해 주세요." };
  if (["20", "30", "31"].includes(code)) return { code, error: "인증키가 맞지 않거나 사용 기한이 지났습니다. 관리자에게 알려 주세요." };
  if (/^0?5$/.test(code)) return { code, error: "방위사업청 서버가 응답하지 않습니다 (오류 05). 나중에 다시 조회해 주세요." };
  if (!code) return { error: "API 가 알 수 없는 답을 보냈습니다. 잠시 뒤 다시 해 주세요." };
  if (!/^0+$/.test(code) && code !== "03") return { code, error: `API 오류 ${code}: ${t("returnAuthMsg") || t("resultMsg")}` };
  const items = [...doc.getElementsByTagName("item")].map(el =>
    Object.fromEntries([...el.children].map(c => [c.tagName, c.textContent.trim()]).filter(x => x[1])));
  return { total: Number(t("totalCount")) || items.length, items };
}
