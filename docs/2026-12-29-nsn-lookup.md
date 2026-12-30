# NSN 조회

보드판 → Cloudflare Worker(인증키 보관, XML→JSON) → 방위사업청 국방표준종합서비스 API.
전체 자료를 내려받지 않고, 찾을 때마다 한 건씩 조회합니다.

## 연결 순서
1. 공공데이터포털에서 `방위사업청_국방표준종합서비스_GW` 활용신청 (무료·자동승인): https://www.data.go.kr/data/15158490/openapi.do
2. Cloudflare 에서 Worker 를 만들고 `worker/nsn-worker.js` 내용을 통째로 붙여 넣어 배포
3. Worker 의 비밀값(Secret)에 `DATA_GO_KR_KEY` 이름으로 인증키 저장. **저장소에는 올리지 않기** (공개 저장소)
4. Worker 주소를 `nsn-config.js` 의 `NSN_API` 에 넣고 `sw.js` 의 VERSION 올리기

## 알아 둘 것
- 개발계정은 하루 100회. 13자리 조회는 1회, 뒤 9자리(NIIN) 조회는 최대 2회. Worker 주소 뒤에 ?by=diag 를 붙이면 점검 결과가 나옴 (5회 사용)
- Worker 는 보드판 주소에서 온 요청만 받지만, 로그인까지 확인하지는 않음
- 화면 항목은 `nsn-config.js` 의 `FIELDS` 에서 고침
- 다른 화면에서 바로 열기: `nsn.html?nsn=재고번호`, `nsn.html?pn=부품번호`
