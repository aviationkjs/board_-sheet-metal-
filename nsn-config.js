/*
 * NSN 조회 설정 — 여기만 고치면 조회 주소와 화면 항목이 바뀝니다.
 * API: 방위사업청_국방표준종합서비스_GW (공공데이터포털 15158490)
 */

/* Cloudflare Worker 주소. 비어 있으면 예시 자료만 보여 줍니다. 예) "https://nsn.내이름.workers.dev"
   ★ 인증키는 여기 적지 마세요 (저장소가 공개입니다). Worker 의 비밀값에만 넣습니다. */
export const NSN_API = "https://nsn.aviationkjs.workers.dev";

/* 화면 항목: [API 이름, 화면 이름, 처음부터 보일지]. 순서가 기본 표시 순서입니다. */
export const FIELDS = [
  ["refNbr_3570", "참조번호(P/N)", true],
  ["cageCd_9250", "생산자부호(CAGE)", true],
  ["fsgFsc", "군급(FSC)", true],
  ["ncbCd_4130", "국가부호", true],
  ["assndDt_2180", "부여일자", true],
  ["shrtNm2301", "지정품명(영문)", true],
  ["shrtNmK122", "지정품명(한글)", false],
  ["EntprzHanglItmnm", "업체품명(한글)", false],
  ["EntprzEnglshItmnm", "업체품명(영문)", false],
  ["prptnDsgntnHanglItmnm", "비지정품명(한글)", false],
  ["prptnDsgntnEnglshItmnm", "비지정품명(영문)", false],
  ["inc_4080", "품명부호(INC)", false],
  ["IINbr_4131", "임시재고번호", false],
  ["niinStatCd_2670", "품목상태부호", false],
  ["itemDvsCd", "작성구분", false],
  ["rqstOrgan_2074", "요청기관", false],
];

/* 부호 옆에 붙이는 풀이 (자주 쓰는 것만) */
export const FSC = {
  1560: "기체 구조 부품", 1680: "항공기 기타 부속", 5110: "수공구(날)", 5120: "수공구(날 없음)", 5133: "드릴 비트",
  5305: "스크루", 5306: "볼트", 5307: "스터드", 5310: "너트·와셔", 5315: "핀·키", 5320: "리벳", 5325: "체결 장치",
  5330: "패킹·개스킷", 5340: "하드웨어", 5365: "부싱·링·심", 8030: "방부·실링제", 8040: "접착제",
};
export const NCB = { "00": "미국", "01": "미국", 12: "독일", 14: "프랑스", 15: "이탈리아", 21: "캐나다", 37: "대한민국", 66: "호주", 99: "영국" };
