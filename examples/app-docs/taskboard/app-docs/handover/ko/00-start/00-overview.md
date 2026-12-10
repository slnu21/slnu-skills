---
id: overview
title: 한눈에 보기
type: home
sources: [src/ui, src/server, src/jobs]
---

Taskboard 전체 구조를 그림 한 장으로 정리. 화면에서 시작한 요청이 DB까지 가는 길과, 그 옆에서 따로 도는 작업 두 가지.

## 전체 구조 {#map}

::: diagram overview "Taskboard 전체 구조"
1. **화면** — 사용자가 버튼을 누르면 화면 컴포넌트가 상태 저장소의 함수 호출. 화면은 서버를 직접 부르지 않음.
2. **상태 저장소** — API 서버에 HTTP 요청을 보내고, 응답을 받아 화면에 반영.
3. **API 서버** — 요청 검사 후 상태 전이 규칙 확인, 통과하면 DB에 기록.
4. **DB** — 모든 데이터가 SQLite 파일 하나에 저장. 구조 변경은 마이그레이션으로만.
5. **백업 작업** — 매일 03:00 DB 파일을 복사. 운영 절차는 설명서의 [백업과 복원](manual:backup).
6. **메일 알림** — 마감 하루 전 담당자에게 메일 발송. 접속 정보는 환경 변수 `SMTP_URL` — 값은 [이 문서에 싣지 않음](pitfalls#secrets).
:::

## 처음 볼 파일 {#first-files}

| 파일 | 하는 일 | 고칠 때 |
|---|---|---|
| `src/ui/pages/TaskList.tsx` | 할 일 목록 화면 | 설명서 [할 일 목록](manual:task-list#screen) 화면도 다시 캡처 |
| `src/ui/store/tasks.ts` | 할 일 상태 저장소 | API 응답 형식이 바뀌면 여기부터 |
| `src/server/rules.ts` | 상태 전이 규칙(정본) | `src/ui/rules.ts`와 반드시 함께 |
| `src/db/migrations/` | DB 구조 변경 스크립트 | 기존 파일 수정 금지, 새 번호로 추가 |

> [!CAUTION]
> 상태 전이 규칙이 서버와 화면 두 곳에 있음. 한쪽만 고치면 화면에서는 되는데 저장은 거절되는 문제 발생 — [고칠 때 주의할 점](pitfalls#state).
