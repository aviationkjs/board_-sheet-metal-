# 자재 분석 대시보드 — 1단계: 월별 요약 저장 구조

기획서: https://claude.ai/artifact/6X61bfoJU34RWxmJtQhndd

## 결정
- 분석 페이지는 로그인한 모두가 본다.
- 실데이터 요약은 `stats`, 테스트 자료는 `stats_test` 에 **같은 구조로 따로** 둔다.
  테스트 자료는 admin 이 통째로 넣고 통째로 지운다. 화면은 읽는 위치만 바꾼다.

## 구조
```
{ROOT}/monthly/{YYYY-MM}/{req|use}/{공정_PN_구분}
  process   "040"            공정 (숫자만이면 3자리로 맞춤)
  pn        "AB-1234"        표시용 원래 PN (키는 대문자·대시/공백 제거)
  category  "성능"|"수명"|"미분류"
  unit      "EA"
  count     12               그 달 건수
  qty       30               그 달 수량 (단위가 같은 묶음끼리만 합산)
  days      { "03": 2, "17": 1 }      일자별 건수 → 주기 계산
  users     { "홍길동": { count, qty } } 사람별
  updatedAt 1764556800000
{ROOT}/info = { createdBy, createdAt, updatedAt, version, groups }
```
- `req` = 자재청구(청구일 기준), `use` = 자재소모(소모 확인 기준)
- 키 만들기·정규화 규칙은 `stats-keys.js` 하나로 통일
- 규칙: `stats` 는 묶음(`$key`)·`info` 단위로만 쓰기, `stats_test` 는 루트 통째 쓰기/삭제 허용.
  둘 다 정해진 칸 외(`$other`)는 거부.

## 한계
- 지금 규칙은 익명 로그인 기준이라 "admin 만 쓰기"를 규칙으로는 막지 못한다. 화면에서 admin 에게만 버튼을 보인다.

## 다음 단계
2. 테스트 데이터 넣기/지우기 도구 (admin, 2026-01~11)
3. analytics.html 블록 A~D → 4. 블록 E~H
5. 실데이터 누적 연결 → 6. logs 복원, `stats_test` 삭제
