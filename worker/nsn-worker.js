/*
 * NSN 조회 중계 — Cloudflare Workers 에 통째로 붙여 넣어 씁니다.
 * 하는 일: 인증키를 숨긴 채 방위사업청 API 를 대신 부르고, XML 을 JSON 으로 바꿔 보드판에 돌려줍니다.
 * 비밀값(Secret): DATA_GO_KR_KEY = 공공데이터포털 인증키 (Encoding·Decoding 어느 쪽이든 됨)
 */
const API = "https://apis.data.go.kr/1690000/KDSISInfoService/getKDSISSpecNoList";
const ORIGINS = ["https://aviationkjs.github.io"];      // 이 화면에서 온 요청만 받음

/* Worker 는 이 값들을 스스로 붙이지 않습니다. 없으면 받아 주지 않는 기관 서버가 있어 직접 넣습니다. */
const HEADERS = {
  "User-Agent": "Mozilla/5.0 (compatible; SheetMetalBoard-NSN/1.0; +https://aviationkjs.github.io)",
  "Accept": "application/xml, text/xml, */*",
  "Accept-Language": "ko-KR,ko;q=0.9",
};
let lastDiag = 0;

export default {
  async fetch(req, env) {
    if (new URL(req.url).searchParams.get("by") === "diag") return diag(req, env);
    const origin = req.headers.get("Origin") || "";
    const allowed = ORIGINS.includes(origin);
    const send = (status, body) => new Response(JSON.stringify(body), {
      status,
      headers: {
        "Content-Type": "application/json; charset=utf-8", "Vary": "Origin", "Cache-Control": "no-store",
        ...(allowed ? { "Access-Control-Allow-Origin": origin } : {}),
      },
    });
    if (!allowed) return send(403, { error: "허용되지 않은 화면입니다." });
    if (req.method !== "GET") return send(405, { error: "GET 만 됩니다." });
    if (!env.DATA_GO_KR_KEY) return send(500, { error: "Worker 에 DATA_GO_KR_KEY 가 없습니다." });

    const p = new URL(req.url).searchParams;
    const by = p.get("by") || "nsn";
    const q = (p.get("q") || "").trim().slice(0, 60);
    const page = Math.min(999, Math.max(1, parseInt(p.get("page"), 10) || 1));
    if (q.length < 2) return send(400, { error: "두 글자 이상 넣어 주세요." });

    // 검색 종류별로 시도할 [변수, 값] — 재고번호는 줄표 없이 저장돼 있음
    let tries, niin = "";
    if (by === "nsn") {
      const d = q.replace(/\D/g, "");
      if (d.length === 9) {                              // 뒤 9자리(NIIN)만: 되는 형식이 나올 때까지 차례로
        niin = d;
        tries = [["scNsn", d], ["scIINbr4131", d.slice(2)]];   // 품목식별번호는 국가부호 두 자리를 뺀 7자리로 저장돼 있음
      } else if (d.length === 13) tries = [["scNsn", d]];
      else return send(400, { error: "재고번호는 13자리 또는 뒤 9자리입니다." });
    } else if (by === "pn") tries = [["scRefNbr3570", q]];
    else if (by === "name") tries = [[/[가-힣]/.test(q) ? "scShrtNmK122" : "scShrtNm2301", q]];
    else return send(400, { error: "검색 종류가 잘못됐습니다." });

    try {
      let r;
      for (const [k, v] of tries) {
        r = await call(env.DATA_GO_KR_KEY.trim(), k, v, page);
        if (niin && !r.error) {                          // 뒤 9자리가 정확히 같은 것만 남김
          r.items = r.items.filter(it => (it.nsn || "").replace(/\D/g, "").endsWith(niin));
          r.total = r.items.length;
        }
        if (r.error ? !(niin && /오류 10:/.test(r.error)) : r.items.length) break;
      }
      return send(r.error ? 502 : 200, r);
    } catch (e) {
      return send(504, { error: "방위사업청 API 가 응답하지 않습니다. 잠시 뒤 다시 해 주세요." });
    }
  },
};

async function call(key, name, value, page, headers = HEADERS) {
  const k = key.includes("%") ? key : encodeURIComponent(key);
  const url = `${API}?serviceKey=${k}&pageNo=${page}&numOfRows=20${name ? `&${name}=${encodeURIComponent(value)}` : ""}`;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
  return parse(await res.text());
}

/* 점검: 주소 뒤에 ?by=diag 를 붙여 열면 어디서 막히는지 글자로 보여 줍니다. 인증키는 나오지 않고, 한 번에 조회 5회를 씁니다. */
async function diag(req, env) {
  const text = s => new Response(s, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  if (!env.DATA_GO_KR_KEY) return text("DATA_GO_KR_KEY 가 없습니다.");
  if (Date.now() - lastDiag < 60000) return text("1분 뒤에 다시 열어 주세요.");
  lastDiag = Date.now();
  const list = [
    ["1 머리글 없이", "", "", {}], ["2 머리글 넣고", "", "", HEADERS], ["3 재고번호 13자리", "scNsn", "3020007171776", HEADERS],
    ["4 뒤 9자리", "scNsn", "007171776", HEADERS], ["5 식별번호 7자리", "scIINbr4131", "7171776", HEADERS],
  ];
  const out = [`NSN 점검 (실행 위치 ${(req.cf && req.cf.colo) || "?"})`];
  for (const [label, n, v, h] of list) {
    let s;
    try { const r = await call(env.DATA_GO_KR_KEY.trim(), n, v, 1, h); s = r.error || `정상 ${r.total}건 ${(r.items[0] && r.items[0].nsn) || ""}`; }
    catch (e) { s = "응답 없음 " + e.name; }
    out.push(`${label}: ${s}`);
  }
  return text(out.join("\n"));
}

const unesc = s => s.replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&").trim();
const tag = (xml, t) => { const m = xml.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)); return m ? unesc(m[1].trim()) : ""; };

export function parse(xml) {
  const reason = tag(xml, "returnReasonCode"), code = tag(xml, "resultCode");
  if (reason === "22" || code === "22") return { error: "오늘 조회 횟수를 다 썼습니다. 내일 다시 해 주세요." };
  if (["20", "30", "31"].includes(reason || code)) return { error: "인증키가 등록되지 않았거나 승인 전입니다." };
  if (reason || (code && !/^0+$/.test(code) && code !== "03"))
    return { error: `API 오류 ${reason || code}: ${tag(xml, "returnAuthMsg") || tag(xml, "resultMsg")}` };
  if (!code && !/<(items|totalCount)\b/.test(xml)) return { error: "API 가 알 수 없는 답을 보냈습니다." };
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => {
    const o = {};
    for (const f of m[1].matchAll(/<([\w]+)>([\s\S]*?)<\/\1>/g)) { const v = unesc(f[2].trim()); if (v) o[f[1]] = v; }
    return o;
  });
  return { total: Number(tag(xml, "totalCount")) || items.length, items };
}
