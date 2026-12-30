# Firebase 실시간 데이터베이스 규칙 — 복사·붙여넣기용

`저장에 실패했습니다` 오류는 **콘솔에 배포된 규칙에 그 경로가 없어서** 납니다.
Realtime Database 는 규칙에 선언되지 않은 경로에 대한 쓰기를 전부 거부합니다.

> **2026-12-30 — NSN 조회.** `nsnConfig/key`(인증키)와 `nsnAccess`(PIN 확인된 기기) 추가. 지금 콘솔에는 `auth != null` 판이 게시돼 있으므로 `docs/database.rules.auth.json` 을 게시하세요.
> **2026-12-04 — 인력·공구 테스트 데이터(v4).** `tools`(자동 공구통 기록: items · log · need), `events` 에 `type`·`people`, 작업일정 작업에 `crew`·`need`, `stats_test` 아래 `tools`·`events`·`duty` 를 추가했습니다. **머지 전에 먼저 게시**하세요.
> **2026-12-04 — 조달자료 링크 게시판.** `links/{id}` = { title, url(http/https), memo, cat(카탈로그·견적·기타), author(바꿀 수 없음), createdAt, updatedAt } 를 추가했습니다. **머지 전에 먼저 게시**하세요.

> **2026-12-03 — 작업 간트(17~22단계).** 학습 간트 `gantt` 경로를 지우고 `workGantt`(작업 간트 계획·실적 버튼)와 `stats_test/gantt`(가짜 간트)를 추가했습니다. **머지 전에 먼저 게시**하세요. 게시 뒤 콘솔 데이터 탭에서 남아 있는 `gantt` 노드(학습 자료)를 지우면 깔끔합니다.

> **2026-12-02 (2) — 테스트 세트 3가지** `stats_test/info` 에 `set`·`setName` 추가. 세트를 넣기 전에 다시 게시하세요.

> **2026-12-02 — AI 인사이트 기준값** `analyticsConfig/insight` 추가. 데이터 관리 화면에서 기준을 저장하려면 다시 게시하세요 (게시 전에도 인사이트는 기본값으로 나옴).

> **2026-12-01 (3) — 자재 분석 7~12단계.** `ledger`(원장), `analyticsConfig`(넘버→기체 규칙), `stats_test/ledger`·`stats_test/items`, 청구 `reason` 추가. **머지 전에 먼저 게시**하세요 (추가만 해서 지금 앱에는 영향 없음).

> **2026-12-01 (2) — 자재 분석 실데이터 연결.** 자재청구에 `statsAt`, 회원에 `team`(성능/수명) 칸이 생겼습니다. **다시 게시하지 않으면 새 청구 저장이 거부됩니다.**

> **2026-12-01 — 자재 분석(대시보드)용 `stats`·`stats_test` 경로를 추가했습니다.** 실데이터 월별 요약은 `stats`, 테스트 자료는 `stats_test`(통째로 넣고 통째로 지움).
> 지금 게시된 규칙이 A안이면 A안을, `auth != null` 규칙(`docs/database.rules.auth.json`)을 게시했다면 그 파일 전체를 다시 붙여넣고 게시하세요.

> **2026-12-16 — 단체 주문을 추가했습니다.** `order` 경로가 새로 필요합니다. 규칙을 다시 게시하지 않으면 **주문판 열기와 주문이 거부**됩니다.
> 지금 콘솔의 규칙에 `auth != null` 이 보이면 `docs/database.rules.auth.json` 을, 없으면 `database.rules.json` 을 게시하세요.

> **2026-11-30 — 로그인한 앱만 읽고 쓰기(`auth != null`) 준비 완료.** 모든 페이지가 DB 를 쓰기 전에 Firebase 익명 로그인을 합니다(`auth-ready.js`).
> 저녁 게시 순서: ① 콘솔 **Authentication → Sign-in method → 익명(Anonymous) 사용 설정** → ② 앱을 한 번 열어 **Authentication → Users** 에 익명 사용자가 생기는지 확인
> → ③ `docs/database.rules.auth.json` 전체를 규칙에 붙여넣고 게시 → ④ 문제가 생기면 `database.rules.json`(지금 규칙)을 다시 게시해 되돌림.
> ①을 하기 전에 ③을 게시하면 앱 전체가 멈춥니다.

> **2026-11-24 — 공지·답글·달력·투표를 추가했습니다.** `notices`(투표 `poll`·`votes` 포함) / `replies` / `events` 경로가 새로 필요합니다.
> 아래 A안을 다시 붙여넣고 게시하지 않으면 **공지 작성·답글·일정 저장이 전부 거부**됩니다.

붙여넣는 곳: [Firebase 콘솔](https://console.firebase.google.com/) → 프로젝트 `board-sheet-metal`
→ 왼쪽 **Realtime Database** → 상단 **규칙(Rules)** 탭 → 전체 선택 후 덮어쓰기 → **게시(Publish)**

---

## A안 — 지금 바로 (권장 · 현재 앱 그대로 동작)

저장소의 `database.rules.json` 과 **똑같은 완성본**입니다. 아래 전체를 그대로 복사해 붙여넣고 게시하면 저장이 됩니다.
**코드는 하나도 바꾸지 않아도 됩니다.**

```json
{
  "rules": {
    "users": {
      ".read": true,
      "$id": {
        ".write": true,
        "createdAt": { ".validate": "newData.isNumber()" },
        "lastLogin": { ".validate": "newData.isNumber()" },
        "hasPin":    { ".validate": "newData.isBoolean()" },
        "team":      { ".validate": "newData.val() === '성능' || newData.val() === '수명'" }
      }
    },
    "secrets": {
      ".read": false,
      "$id": {
        "pinHash": {
          ".write": "!data.exists() || !newData.exists()",
          ".validate": "newData.isString() && newData.val().length === 64"
        },
        "loginProbe": {
          ".write": "newData.val() === data.parent().child('pinHash').val()"
        }
      }
    },
    "notes":               { ".read": true, ".write": true },
    "notices": {
      ".read": true,
      "$id": {
        ".write": true,
        "title":      { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 60" },
        "body":       { ".validate": "newData.isString() && newData.val().length <= 2000" },
        "author":     { ".validate": "newData.isString() && newData.val().length <= 40 && (!data.exists() || data.val() === newData.val())" },
        "level":      { ".validate": "newData.val() === 'normal' || newData.val() === 'important'" },
        "pinned":     { ".validate": "newData.isBoolean()" },
        "archived":   { ".validate": "newData.isBoolean()" },
        "dateFrom":   { ".validate": "newData.isString() && newData.val().matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)" },
        "dateTo":     { ".validate": "newData.isString() && newData.val().matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)" },
        "createdAt":  { ".validate": "newData.isNumber()" },
        "updatedAt":  { ".validate": "newData.isNumber()" },
        "replyCount": { ".validate": "newData.isNumber() && newData.val() >= 0" },
        "readers": {
          "$user": { ".validate": "newData.isNumber()" }
        },
        "poll": {
          "closed":  { ".validate": "newData.isBoolean()" },
          "options": {
            "$oid": { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 30" }
          },
          "$other": { ".validate": true }
        },
        "votes": {
          "$user": { ".validate": "newData.isString() && newData.val().length <= 20" }
        },
        "$other": { ".validate": true }
      }
    },
    "replies": {
      ".read": true,
      "$noticeId": {
        "$id": {
          ".write": true,
          "user":      { ".validate": "newData.isString() && newData.val().length <= 40 && (!data.exists() || data.val() === newData.val())" },
          "text":      { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 500" },
          "createdAt": { ".validate": "newData.isNumber()" },
          "$other":    { ".validate": true }
        }
      }
    },
    "events": {
      ".read": true,
      "$id": {
        ".write": true,
        "title":     { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 40" },
        "date":      { ".validate": "newData.isString() && newData.val().matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)" },
        "endDate":   { ".validate": "newData.isString() && newData.val().matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)" },
        "color":     { ".validate": "newData.isString() && newData.val().length <= 10" },
        "author":    { ".validate": "newData.isString() && newData.val().length <= 40 && (!data.exists() || data.val() === newData.val())" },
        "createdAt": { ".validate": "newData.isNumber()" },
        "updatedAt": { ".validate": "newData.isNumber()" },
        "type":      { ".validate": "newData.val() === '일반' || newData.val() === '휴가' || newData.val() === '반차' || newData.val() === '교육' || newData.val() === '출장' || newData.val() === '당직' || newData.val() === '부재'" },
        "people":    { "$n": { ".validate": "$n.length <= 40 && newData.val() === true" } },
        "$other":    { ".validate": true }
      }
    },
    "links": {
      ".read": true,
      "$id": {
        ".write": true,
        ".validate": "newData.hasChildren(['title', 'url', 'author', 'createdAt'])",
        "title":     { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 60" },
        "url":       { ".validate": "newData.isString() && newData.val().length <= 500 && newData.val().matches(/^https?:\\/\\/.+/)" },
        "memo":      { ".validate": "newData.isString() && newData.val().length <= 200" },
        "cat":       { ".validate": "newData.val() === '카탈로그' || newData.val() === '견적' || newData.val() === '기타'" },
        "author":    { ".validate": "newData.isString() && newData.val().length <= 40 && (!data.exists() || data.val() === newData.val())" },
        "createdAt": { ".validate": "newData.isNumber()" },
        "updatedAt": { ".validate": "newData.isNumber()" },
        "$other":    { ".validate": false }
      }
    },
    "duty":                { ".read": true, ".write": true },
    "logs":                { ".read": true, ".write": true },
    "materialConsumption": { ".read": true, ".write": true },
    "materialRequests": {
      ".read": true,
      "pnPrefixes": {
        ".write": true,
        "$g": {
          "name":  { ".validate": "newData.isString() && newData.val().length <= 20" },
          "codes": {
            "$i": { ".validate": "newData.isString() && newData.val().matches(/^[A-Z0-9][A-Z0-9-]{0,19}$/)" }
          },
          "$other": { ".validate": false }
        }
      },
      "items": {
        ".indexOn": ["status", "createdAt", "handledAt"],
        "$id": {
          ".write": true,
          ".validate": "newData.hasChildren(['no', 'process', 'pn', 'qty', 'status', 'requester', 'createdAt'])",
          "no":        { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 30" },
          "category":  { ".validate": "newData.val() === '성능' || newData.val() === '수명'" },
          "process":   { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 30" },
          "pn":        { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 40" },
          "qty":       { ".validate": "newData.isNumber() && newData.val() > 0" },
          "unit":      { ".validate": "newData.isString() && newData.val().length <= 30" },
          "status":    { ".validate": "newData.val() === 'pending' || newData.val() === 'FMS' || newData.val() === 'IR' || newData.val() === 'BS'" },
          "note":      { ".validate": "newData.isString() && newData.val().length <= 200" },
          "requester": { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 40" },
          "createdBy": { ".validate": "newData.isString() && newData.val().length <= 40 && (!data.exists() || data.val() === newData.val())" },
          "createdAt": { ".validate": "newData.isNumber()" },
          "updatedAt": { ".validate": "newData.isNumber()" },
          "handler":   { ".validate": "newData.isString() && newData.val().length <= 40" },
          "handledAt": { ".validate": "newData.isNumber()" },
          "statsAt":   { ".validate": "newData.isNumber()" },
          "reason":    { ".validate": "newData.val() === '정상' || newData.val() === '재작업' || newData.val() === '파손' || newData.val() === '시험'" },
          "$other":    { ".validate": false }
        }
      }
    },
    "stats": {
      ".read": true,
      "monthly": {
        "$ym": {
          ".validate": "$ym.matches(/^20[0-9]{2}-(0[1-9]|1[0-2])$/)",
          "$kind": {
            ".validate": "$kind === 'req' || $kind === 'use'",
            "$key": {
              ".write": true,
              ".validate": "newData.hasChildren(['process', 'pn', 'category', 'count', 'qty'])",
              "process":   { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 30" },
              "pn":        { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 40" },
              "category":  { ".validate": "newData.val() === '성능' || newData.val() === '수명' || newData.val() === '미분류'" },
              "unit":      { ".validate": "newData.isString() && newData.val().length <= 30" },
              "count":     { ".validate": "newData.isNumber() && newData.val() >= 0" },
              "qty":       { ".validate": "newData.isNumber() && newData.val() >= 0" },
              "days": {
                "$d": { ".validate": "$d.matches(/^(0[1-9]|[12][0-9]|3[01])$/) && newData.isNumber() && newData.val() >= 0" }
              },
              "users": {
                "$u": {
                  ".validate": "$u.length <= 40 && newData.hasChildren(['count', 'qty'])",
                  "count":  { ".validate": "newData.isNumber() && newData.val() >= 0" },
                  "qty":    { ".validate": "newData.isNumber() && newData.val() >= 0" },
                  "$other": { ".validate": false }
                }
              },
              "updatedAt": { ".validate": "newData.isNumber()" },
              "$other":    { ".validate": false }
            }
          }
        }
      },
      "info": {
        ".write": true,
        "createdBy": { ".validate": "newData.isString() && newData.val().length <= 40" },
        "createdAt": { ".validate": "newData.isNumber()" },
        "updatedAt": { ".validate": "newData.isNumber()" },
        "version":   { ".validate": "newData.isNumber()" },
        "groups":    { ".validate": "newData.isNumber() && newData.val() >= 0" },
        "$other":    { ".validate": false }
      },
      "$other": { ".validate": false }
    },
    "stats_test": {
      ".read": true,
      ".write": true,
      "monthly": {
        "$ym": {
          ".validate": "$ym.matches(/^20[0-9]{2}-(0[1-9]|1[0-2])$/)",
          "$kind": {
            ".validate": "$kind === 'req' || $kind === 'use'",
            "$key": {
              ".validate": "newData.hasChildren(['process', 'pn', 'category', 'count', 'qty'])",
              "process":   { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 30" },
              "pn":        { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 40" },
              "category":  { ".validate": "newData.val() === '성능' || newData.val() === '수명' || newData.val() === '미분류'" },
              "unit":      { ".validate": "newData.isString() && newData.val().length <= 30" },
              "count":     { ".validate": "newData.isNumber() && newData.val() >= 0" },
              "qty":       { ".validate": "newData.isNumber() && newData.val() >= 0" },
              "days": {
                "$d": { ".validate": "$d.matches(/^(0[1-9]|[12][0-9]|3[01])$/) && newData.isNumber() && newData.val() >= 0" }
              },
              "users": {
                "$u": {
                  ".validate": "$u.length <= 40 && newData.hasChildren(['count', 'qty'])",
                  "count":  { ".validate": "newData.isNumber() && newData.val() >= 0" },
                  "qty":    { ".validate": "newData.isNumber() && newData.val() >= 0" },
                  "$other": { ".validate": false }
                }
              },
              "updatedAt": { ".validate": "newData.isNumber()" },
              "$other":    { ".validate": false }
            }
          }
        }
      },
      "info": {
        "createdBy": { ".validate": "newData.isString() && newData.val().length <= 40" },
        "createdAt": { ".validate": "newData.isNumber()" },
        "updatedAt": { ".validate": "newData.isNumber()" },
        "version":   { ".validate": "newData.isNumber()" },
        "groups":    { ".validate": "newData.isNumber() && newData.val() >= 0" },
        "set":       { ".validate": "newData.isNumber() && newData.val() >= 1 && newData.val() <= 9" },
        "setName":   { ".validate": "newData.isString() && newData.val().length <= 30" },
        "$other":    { ".validate": false }
      },
      "ledger": {
        "$ym": {
          ".validate": "$ym.matches(/^20[0-9]{2}-(0[1-9]|1[0-2])$/)",
          "$id": {
            ".validate": "newData.hasChildren(['k', 'ts', 'process', 'pn', 'qty'])",
            "k":       { ".validate": "newData.val() === 'req' || newData.val() === 'use'" },
            "ts":      { ".validate": "newData.isNumber()" },
            "no":      { ".validate": "newData.isString() && newData.val().length <= 30" },
            "process": { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 30" },
            "pn":      { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 40" },
            "cat":     { ".validate": "newData.val() === '성능' || newData.val() === '수명' || newData.val() === ''" },
            "unit":    { ".validate": "newData.isString() && newData.val().length <= 30" },
            "qty":     { ".validate": "newData.isNumber() && newData.val() > 0" },
            "user":    { ".validate": "newData.isString() && newData.val().length <= 40" },
            "reason":  { ".validate": "newData.val() === '정상' || newData.val() === '재작업' || newData.val() === '파손' || newData.val() === '시험' || newData.val() === ''" },
            "hAt":     { ".validate": "newData.isNumber()" },
            "res":     { ".validate": "newData.val() === 'FMS' || newData.val() === 'IR' || newData.val() === 'BS'" },
            "$other":  { ".validate": false }
          }
        }
      },
      "items": {
        "$id": {
          "partNo":   { ".validate": "newData.isString() && newData.val().length <= 40" },
          "stockNo":  { ".validate": "newData.isString() && newData.val().length <= 40" },
          "qty":      { ".validate": "newData.isNumber() && newData.val() >= 0" },
          "unit":     { ".validate": "newData.isString() && newData.val().length <= 30" },
          "minQty":   { ".validate": "newData.isNumber() && newData.val() >= 0" },
          "leadDays": { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 365" },
          "$other":   { ".validate": false }
        }
      },
      "gantt": {
        "tasks": {
          "$id": {
            ".validate": "newData.hasChildren(['no', 'ac', 'process', 'start', 'days'])",
            "no":        { ".validate": "newData.isString() && newData.val().matches(/^[A-Za-z0-9-]{1,20}$/)" },
            "ac":        { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 20" },
            "process":   { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 10" },
            "cat":       { ".validate": "newData.val() === '성능' || newData.val() === '수명' || newData.val() === ''" },
            "start":     { ".validate": "newData.isString() && newData.val().matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)" },
            "days":      { ".validate": "newData.isNumber() && newData.val() >= 1 && newData.val() <= 365" },
            "buf":       { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 60" },
            "order":     { ".validate": "newData.isNumber()" },
            "deps": {
              "$d": { ".validate": "$d.length <= 30 && newData.isNumber() && newData.val() >= 0 && newData.val() <= 365" }
            },
            "hold":      { ".validate": "newData.val() === '자재' || newData.val() === '공구' || newData.val() === '인력' || newData.val() === '결함발견' || newData.val() === '서류' || newData.val() === '기타' || newData.val() === ''" },
            "startAt":   { ".validate": "newData.isNumber()" },
            "doneAt":    { ".validate": "newData.isNumber()" },
            "crew": {
              "$u": { ".validate": "$u.length <= 40 && newData.val() === true" }
            },
            "need": { ".validate": "newData.isNumber() && newData.val() >= 1 && newData.val() <= 20" },
            "kitAt":     { ".validate": "newData.isNumber()" },
            "by":        { ".validate": "newData.isString() && newData.val().length <= 40" },
            "updatedAt": { ".validate": "newData.isNumber()" },
            "$other": { ".validate": false }
          }
        }
      },
      "tools": {
        "items": {
          "$id": {
            ".validate": "$id.length <= 20 && newData.hasChildren(['name', 'kind'])",
            "name":   { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 40" },
            "kind":   { ".validate": "newData.val() === '일반' || newData.val() === '교정' || newData.val() === '특수' || newData.val() === '키트'" },
            "box":    { ".validate": "newData.isString() && newData.val().length <= 20" },
            "calDue": { ".validate": "newData.isString() && newData.val().matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)" },
            "$other": { ".validate": false }
          }
        },
        "log": {
          "$id": {
            ".validate": "$id.length <= 40 && newData.hasChildren(['ts', 'toolId', 'outBy'])",
            "ts":     { ".validate": "newData.isNumber()" },
            "toolId": { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 20" },
            "outBy":  { ".validate": "newData.isString() && newData.val().length <= 40" },
            "inBy":   { ".validate": "newData.isString() && newData.val().length <= 40" },
            "work":   { ".validate": "newData.isString() && newData.val().length <= 20" },
            "endTs":  { ".validate": "newData.isNumber()" },
            "box":    { ".validate": "newData.isString() && newData.val().length <= 20" },
            "$other": { ".validate": false }
          }
        },
        "need": {
          "$proc": {
            "$tool": { ".validate": "$proc.length <= 10 && $tool.length <= 20 && newData.isNumber() && newData.val() >= 0 && newData.val() <= 20" }
          }
        },
        "$other": { ".validate": false }
      },
      "events": {
        "$id": {
          ".validate": "newData.hasChildren(['title', 'date'])",
          "title":     { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 40" },
          "date":      { ".validate": "newData.isString() && newData.val().matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)" },
          "endDate":   { ".validate": "newData.isString() && newData.val().matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)" },
          "color":     { ".validate": "newData.isString() && newData.val().length <= 10" },
          "type":      { ".validate": "newData.val() === '일반' || newData.val() === '휴가' || newData.val() === '반차' || newData.val() === '교육' || newData.val() === '출장' || newData.val() === '당직' || newData.val() === '부재'" },
          "people":    { "$n": { ".validate": "$n.length <= 40 && newData.val() === true" } },
          "author":    { ".validate": "newData.isString() && newData.val().length <= 40" },
          "createdAt": { ".validate": "newData.isNumber()" },
          "updatedAt": { ".validate": "newData.isNumber()" },
          "$other":    { ".validate": false }
        }
      },
      "duty": { ".validate": "newData.hasChildren(['members'])" },
      "$other": { ".validate": false }
    },
    "ledger": {
      ".read": true,
      "$ym": {
        ".validate": "$ym.matches(/^20[0-9]{2}-(0[1-9]|1[0-2])$/)",
        "$id": {
          ".write": true,
          ".validate": "newData.hasChildren(['k', 'ts', 'process', 'pn', 'qty'])",
          "k":       { ".validate": "newData.val() === 'req' || newData.val() === 'use'" },
          "ts":      { ".validate": "newData.isNumber()" },
          "no":      { ".validate": "newData.isString() && newData.val().length <= 30" },
          "process": { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 30" },
          "pn":      { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 40" },
          "cat":     { ".validate": "newData.val() === '성능' || newData.val() === '수명' || newData.val() === ''" },
          "unit":    { ".validate": "newData.isString() && newData.val().length <= 30" },
          "qty":     { ".validate": "newData.isNumber() && newData.val() > 0" },
          "user":    { ".validate": "newData.isString() && newData.val().length <= 40" },
          "reason":  { ".validate": "newData.val() === '정상' || newData.val() === '재작업' || newData.val() === '파손' || newData.val() === '시험' || newData.val() === ''" },
          "hAt":     { ".validate": "newData.isNumber()" },
          "res":     { ".validate": "newData.val() === 'FMS' || newData.val() === 'IR' || newData.val() === 'BS'" },
          "$other":  { ".validate": false }
        }
      }
    },
    "analyticsConfig": {
      ".read": true,
      ".write": true,
      "acMode":  { ".validate": "newData.val() === 'sep' || newData.val() === 'prefix' || newData.val() === 'map'" },
      "acSep":   { ".validate": "newData.isString() && newData.val().length >= 1 && newData.val().length <= 3" },
      "acLen":   { ".validate": "newData.isNumber() && newData.val() >= 1 && newData.val() <= 20" },
      "map": {
        "$no": { ".validate": "newData.isString() && newData.val().length <= 20" }
      },
      "ledgerBackfillAt": { ".validate": "newData.isNumber()" },
      "insight": {
        "$k": { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 1000" }
      },
      "updatedAt": { ".validate": "newData.isNumber()" },
      "$other":  { ".validate": false }
    },
    "workGantt": {
      ".read": true,
      "tasks": {
        "$id": {
          ".write": true,
          ".validate": "newData.hasChildren(['no', 'ac', 'process', 'start', 'days'])",
          "no":        { ".validate": "newData.isString() && newData.val().matches(/^[A-Za-z0-9-]{1,20}$/)" },
          "ac":        { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 20" },
          "process":   { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 10" },
          "cat":       { ".validate": "newData.val() === '성능' || newData.val() === '수명' || newData.val() === ''" },
          "start":     { ".validate": "newData.isString() && newData.val().matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)" },
          "days":      { ".validate": "newData.isNumber() && newData.val() >= 1 && newData.val() <= 365" },
          "buf":       { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 60" },
          "order":     { ".validate": "newData.isNumber()" },
          "deps": {
            "$d": { ".validate": "$d.length <= 30 && newData.isNumber() && newData.val() >= 0 && newData.val() <= 365" }
          },
          "hold":      { ".validate": "newData.val() === '자재' || newData.val() === '공구' || newData.val() === '인력' || newData.val() === '결함발견' || newData.val() === '서류' || newData.val() === '기타' || newData.val() === ''" },
          "startAt":   { ".validate": "newData.isNumber()" },
          "doneAt":    { ".validate": "newData.isNumber()" },
          "crew": {
            "$u": { ".validate": "$u.length <= 40 && newData.val() === true" }
          },
          "need": { ".validate": "newData.isNumber() && newData.val() >= 1 && newData.val() <= 20" },
          "kitAt":     { ".validate": "newData.isNumber()" },
          "by":        { ".validate": "newData.isString() && newData.val().length <= 40" },
          "updatedAt": { ".validate": "newData.isNumber()" },
          "$other": { ".validate": false }
        }
      },
      "settings": {
        ".write": true,
        "std": {
          "$proc": { ".validate": "$proc.length <= 10 && newData.isNumber() && newData.val() >= 1 && newData.val() <= 60" }
        },
        "skipWeekend": { ".validate": "newData.isBoolean()" },
        "$other": { ".validate": false }
      },
      "$other": { ".validate": false }
    },
    "tools": {
      ".read": true,
      ".write": true,
      "items": {
        "$id": {
          ".validate": "$id.length <= 20 && newData.hasChildren(['name', 'kind'])",
          "name":   { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 40" },
          "kind":   { ".validate": "newData.val() === '일반' || newData.val() === '교정' || newData.val() === '특수' || newData.val() === '키트'" },
          "box":    { ".validate": "newData.isString() && newData.val().length <= 20" },
          "calDue": { ".validate": "newData.isString() && newData.val().matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)" },
          "$other": { ".validate": false }
        }
      },
      "log": {
        "$id": {
          ".validate": "$id.length <= 40 && newData.hasChildren(['ts', 'toolId', 'outBy'])",
          "ts":     { ".validate": "newData.isNumber()" },
          "toolId": { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 20" },
          "outBy":  { ".validate": "newData.isString() && newData.val().length <= 40" },
          "inBy":   { ".validate": "newData.isString() && newData.val().length <= 40" },
          "work":   { ".validate": "newData.isString() && newData.val().length <= 20" },
          "endTs":  { ".validate": "newData.isNumber()" },
          "box":    { ".validate": "newData.isString() && newData.val().length <= 20" },
          "$other": { ".validate": false }
        }
      },
      "need": {
        "$proc": {
          "$tool": { ".validate": "$proc.length <= 10 && $tool.length <= 20 && newData.isNumber() && newData.val() >= 0 && newData.val() <= 20" }
        }
      },
      "$other": { ".validate": false }
    },
    "order": {
      ".read": true,
      "info": {
        ".write": "newData.exists()",
        ".validate": "newData.hasChildren(['round', 'title', 'by', 'openedAt', 'closeAt'])",
        "round":    { ".validate": "newData.isNumber() && (!data.exists() || newData.val() === data.val() || (newData.val() === data.val() + 1 && data.parent().child('closeAt').val() <= now))" },
        "title":    { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 40" },
        "desc":     { ".validate": "newData.isString() && newData.val().length <= 300" },
        "by":       { ".validate": "newData.isString() && newData.val().length <= 40" },
        "openedAt": { ".validate": "newData.isNumber()" },
        "closeAt":  { ".validate": "newData.isNumber() && newData.val() <= now + 1296000000" },
        "$other":   { ".validate": false }
      },
      "items": {
        ".write": true,
        "$slot": {
          ".validate": "$slot.matches(/^(0[1-9]|10)$/) && newData.hasChildren(['kind', 'name', 'price'])",
          "kind":      { ".validate": "newData.val() === 'drink' || newData.val() === 'meal'" },
          "name":      { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 30" },
          "price":     { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 999999" },
          "desc":      { ".validate": "newData.isString() && newData.val().length <= 80" },
          "temp":      { ".validate": "newData.val() === 'both' || newData.val() === 'hot' || newData.val() === 'ice'" },
          "up":        { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 999999" },
          "art":       { ".validate": "newData.isString() && newData.val().length <= 10" },
          "sold":      { ".validate": "newData.isBoolean()" },
          "updatedAt": { ".validate": "newData.isNumber()" },
          "$other":    { ".validate": false }
        }
      },
      "entries": {
        ".write": "!newData.exists() && newData.parent().child('info/round').val() !== data.parent().child('info/round').val()",
        "$user": {
          ".write": "newData.parent().parent().child('info/closeAt').val() > now && root.child('users').child($user).exists()",
          ".validate": "newData.hasChildren(['round', 'state', 'updatedAt', 'by']) && newData.child('round').val() === newData.parent().parent().child('info/round').val()",
          "round":     { ".validate": "newData.isNumber()" },
          "state":     { ".validate": "newData.val() === 'order' || newData.val() === 'skip'" },
          "updatedAt": { ".validate": "newData.isNumber()" },
          "by":        { ".validate": "newData.isString() && newData.val().length <= 40" },
          "lines": {
            "$n": {
              ".validate": "$n.matches(/^[0-9]$/) && newData.hasChildren(['item', 'name', 'qty', 'price'])",
              "item":  { ".validate": "newData.isString() && newData.val().matches(/^(0[1-9]|10)$/)" },
              "name":  { ".validate": "newData.isString() && newData.val().length <= 30" },
              "qty":   { ".validate": "newData.isNumber() && newData.val() >= 1 && newData.val() <= 20" },
              "price": { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 1999998" },
              "temp":  { ".validate": "newData.val() === '아이스' || newData.val() === 'HOT'" },
              "opt":   { ".validate": "newData.isString() && newData.val().length <= 30" },
              "memo":  { ".validate": "newData.isString() && newData.val().length <= 40" },
              "$other": { ".validate": false }
            }
          },
          "$other": { ".validate": false }
        }
      },
      "checks": {
        ".write": true,
        "$user": {
          ".validate": "root.child('users').child($user).exists()",
          "paid":     { ".validate": "newData.isBoolean()" },
          "received": { ".validate": "newData.isBoolean()" },
          "by":       { ".validate": "newData.isString() && newData.val().length <= 40" },
          "$other":   { ".validate": false }
        }
      },
      "$other": { ".validate": false }
    },
    "takryu_scores": {
      ".read": true,
      "$key": {
        ".write": "root.child('users').child($key).exists()"
      }
    },
    "drill_rows": {
      ".read": true,
      ".write": true,
      "$id": {
        "inch":  { ".validate": "newData.isNumber() && newData.val() > 0 && newData.val() <= 4" },
        "inchMax":  { ".validate": "!newData.exists() || (newData.isNumber() && newData.val() > 0 && newData.val() <= 4)" },
        "no":    { ".validate": "!newData.exists() || (newData.isNumber() && newData.val() >= 1 && newData.val() <= 200)" },
        "frac":  { ".validate": "!newData.exists() || (newData.isString() && newData.val().length <= 12)" },
        "memo":  { ".validate": "!newData.exists() || (newData.isString() && newData.val().length <= 200)" },
        "nose":  { ".validate": "!newData.exists() || (newData.isString() && newData.val().length <= 60)" },
        "gun":   { ".validate": "!newData.exists() || (newData.isString() && newData.val().length <= 60)" },
        "cleco": { ".validate": "!newData.exists() || newData.val() === 'silver' || newData.val() === 'copper' || newData.val() === 'black' || newData.val() === 'brass'" },
        "photo": { ".validate": "!newData.exists() || (newData.isString() && newData.val().length <= 120)" },
        "$other": { ".validate": true }
      }
    },
    "drill_overrides": {
      ".read": true,
      ".write": true,
      "$key": {
        "hidden": { ".validate": "!newData.exists() || newData.isBoolean()" },
        "inch":   { ".validate": "!newData.exists() || (newData.isNumber() && newData.val() > 0 && newData.val() <= 4)" },
        "inchMax":  { ".validate": "!newData.exists() || (newData.isNumber() && newData.val() > 0 && newData.val() <= 4)" },
        "no":     { ".validate": "!newData.exists() || (newData.isNumber() && newData.val() >= 1 && newData.val() <= 200)" },
        "frac":   { ".validate": "!newData.exists() || (newData.isString() && newData.val().length <= 12)" },
        "memo":   { ".validate": "!newData.exists() || (newData.isString() && newData.val().length <= 200)" },
        "nose":   { ".validate": "!newData.exists() || (newData.isString() && newData.val().length <= 60)" },
        "gun":    { ".validate": "!newData.exists() || (newData.isString() && newData.val().length <= 60)" },
        "cleco":  { ".validate": "!newData.exists() || newData.val() === 'silver' || newData.val() === 'copper' || newData.val() === 'black' || newData.val() === 'brass'" },
        "photo":  { ".validate": "!newData.exists() || (newData.isString() && newData.val().length <= 120)" },
        "$other": { ".validate": true }
      }
    }
  }
}
```

> 이 저장소의 `database.rules.json` 과 **같은 내용**입니다. 파일을 열어 복사해도 됩니다.

### A안의 한계 (솔직하게)

**쓰기 권한이 서버에서 막혀 있지 않습니다.** `notes` · `duty` · `logs` · `materialConsumption` 과 마찬가지로 누구나 쓸 수 있고, "관리자만"은 브라우저(localStorage 사용자명)에서만 판별합니다. DB 주소를 아는 사람은 API 로 직접 쓸 수 있습니다.

사내 도구 수준에서는 기존 페이지들과 동일한 수준이며, 값 범위 검증(`inch` 0~4, 클리코 4색 등)만 규칙에서 막습니다. **진짜 권한 통제가 필요하면 B안으로 갑니다.**

---

## B안 — Firebase Auth 도입 후 (관리자만 변경)

**⚠️ 이 규칙을 먼저 붙여넣으면 앱 전체가 멈춥니다.** 아래 §B-1 코드 변경과 §B-2 콘솔 설정을 마친 뒤에 게시하세요.

```json
{
  "rules": {
    "admins": {
      ".read": "auth != null",
      ".write": false
    },
    "users": {
      ".read": "auth != null",
      "$id": {
        ".write": "auth != null",
        "createdAt": { ".validate": "newData.isNumber()" },
        "lastLogin": { ".validate": "newData.isNumber()" },
        "hasPin":    { ".validate": "newData.isBoolean()" }
      }
    },
    "secrets": {
      ".read": false,
      "$id": {
        "pinHash": {
          ".write": "auth != null && (!data.exists() || !newData.exists())",
          ".validate": "newData.isString() && newData.val().length === 64"
        },
        "loginProbe": {
          ".write": "auth != null && newData.val() === data.parent().child('pinHash').val()"
        }
      }
    },
    "notes":               { ".read": "auth != null", ".write": "auth != null" },
    "duty":                { ".read": "auth != null", ".write": "auth != null" },
    "logs":                { ".read": "auth != null", ".write": "auth != null" },
    "materialConsumption": { ".read": "auth != null", ".write": "auth != null" },
    "fighterjet_scores":   { ".read": "auth != null", ".write": "auth != null" },
    "drill_rows": {
      ".read": true,
      ".write": "auth != null && root.child('admins').child(auth.uid).val() === true",
      "$id": {
        "inch":  { ".validate": "newData.isNumber() && newData.val() > 0 && newData.val() <= 4" },
        "no":    { ".validate": "!newData.exists() || (newData.isNumber() && newData.val() >= 1 && newData.val() <= 200)" },
        "frac":  { ".validate": "!newData.exists() || (newData.isString() && newData.val().length <= 12)" },
        "memo":  { ".validate": "!newData.exists() || (newData.isString() && newData.val().length <= 200)" },
        "cleco": { ".validate": "!newData.exists() || newData.val() === 'silver' || newData.val() === 'copper' || newData.val() === 'black' || newData.val() === 'brass'" },
        "photo": { ".validate": "!newData.exists() || (newData.isString() && newData.val().length <= 120)" },
        "$other": { ".validate": true }
      }
    },
    "drill_overrides": {
      ".read": true,
      ".write": "auth != null && root.child('admins').child(auth.uid).val() === true",
      "$key": {
        "hidden": { ".validate": "!newData.exists() || newData.isBoolean()" },
        "inch":   { ".validate": "!newData.exists() || (newData.isNumber() && newData.val() > 0 && newData.val() <= 4)" },
        "no":     { ".validate": "!newData.exists() || (newData.isNumber() && newData.val() >= 1 && newData.val() <= 200)" },
        "frac":   { ".validate": "!newData.exists() || (newData.isString() && newData.val().length <= 12)" },
        "memo":   { ".validate": "!newData.exists() || (newData.isString() && newData.val().length <= 200)" },
        "cleco":  { ".validate": "!newData.exists() || newData.val() === 'silver' || newData.val() === 'copper' || newData.val() === 'black' || newData.val() === 'brass'" },
        "photo":  { ".validate": "!newData.exists() || (newData.isString() && newData.val().length <= 120)" },
        "$other": { ".validate": true }
      }
    }
  }
}
```

핵심은 `drill_rows` 한 줄입니다.

```
".write": "auth != null && root.child('admins').child(auth.uid).val() === true"
```

→ **DB 의 `admins/{uid}` 에 등록된 사람만** 드릴 표를 고칠 수 있습니다 (`drill_rows` · `drill_overrides` 동일). `admins` 자체는 `.write: false` 라 **콘솔에서만** 손댈 수 있고, 앱 코드로는 자기를 관리자로 올릴 수 없습니다. 표 읽기는 `.read: true` 라 로그인 없이도 계속 보입니다.

### B-1. 필요한 코드 변경 (아직 안 되어 있음)

익명 인증(Anonymous Auth)을 쓰면 **기존 아이디 + 4자리 PIN 로그인 화면을 그대로 두고** 서버 권한만 얻을 수 있습니다.

1. `auth.html` · `app.js` · `info.html` · `remove_list.html` · `duty_roster.html` · `game.js` 등 **DB 를 쓰는 모든 페이지**에서, DB 호출 **전에** 익명 로그인을 먼저 한다.
   ```js
   import { getAuth, signInAnonymously, onAuthStateChanged }
     from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
   const auth = getAuth(app);
   await signInAnonymously(auth);      // 이 줄이 끝난 뒤에 DB 접근
   ```
2. `info.html` 관리자 화면에 **자기 uid 를 보여주는 자리**를 만든다 (콘솔에 등록할 때 필요).
3. PIN 로그인 순서를 `익명 로그인 → PIN 검증` 으로 바꾼다. (`secrets/loginProbe` 쓰기에도 `auth != null` 이 필요해짐)

> 말씀 주시면 이 코드 변경을 진행하겠습니다. **모든 페이지를 건드리는 작업**이라 별도로 확인받고 하는 게 안전합니다.

### B-2. 콘솔 설정

1. Firebase 콘솔 → **Authentication** → **Sign-in method** → **익명(Anonymous)** 사용 설정
2. 관리자 폰/PC 에서 앱을 한 번 열고, 화면에 뜬 **uid** 를 복사
3. Realtime Database → **데이터** 탭에서 다음을 손으로 추가

   ```
   admins
     └ 복사한_uid : true
   ```
4. 그 다음에 위 B안 규칙을 게시

### B-3. 알아둘 점

| 항목 | 내용 |
|------|------|
| 기기별 uid | 익명 uid 는 **브라우저마다 다릅니다.** 관리자가 폰·PC 둘 다 쓰면 uid 를 두 개 등록해야 합니다 |
| 저장소 비우면 | 브라우저 데이터를 지우면 uid 가 새로 발급됩니다 → 재등록 필요 |
| 기존 로그인 | PIN 방식은 **그대로 유지**됩니다. 사용자가 다시 가입할 필요 없습니다 |
| 더 튼튼하게 | uid 대신 아이디·비밀번호(이메일/비밀번호 provider)로 가면 기기가 바뀌어도 같은 uid 를 씁니다. 대신 **기존 사용자 전원이 재가입**해야 합니다 |

---

## 확인 방법

규칙을 게시한 뒤 `admin` 으로 로그인해 드릴 표에서 행을 추가해 보세요.

| 증상 | 원인 | 조치 |
|------|------|------|
| `권한이 없습니다 — … drill_rows / drill_overrides …` | 규칙 미배포 | A안 붙여넣기 |
| `저장에 실패했습니다 (네트워크)` | 오프라인·차단 | 통신 확인 |
| 관리자 바 자체가 안 보임 | `localStorage.username !== "admin"` 또는 Firebase 미연결 | `admin` 으로 로그인 |
