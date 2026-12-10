---
id: pitfalls
title: 고칠 때 주의할 점
sources: [src/server/rules.ts, src/ui/rules.ts, src/jobs]
---

모르고 고치면 사고가 나는 곳 모음. 새 기능을 넣기 전에 한 번씩 확인.

## 상태 전이 규칙이 두 곳에 있음 {#state}

서버의 `src/server/rules.ts`가 정본, 화면의 `src/ui/rules.ts`는 버튼을 미리 막기 위한 사본. 화면을 빠르게 반응시키려고 일부러 둔 중복.

> [!CAUTION]
> 한쪽만 고치면 화면에서는 바뀌는데 저장은 거절되는 문제 발생. 사용자에게는 「저장 실패」로만 보임.

1. 서버 `rules.ts` 수정.
2. 화면 `rules.ts`를 같은 표로 수정.
3. `npm test` — `tests/rules.test.ts`가 두 표가 같은지 검사.

## 백업 중 DB 잠금 {#backup-lock}

03:00 백업 동안 쓰기가 약 2초 대기. 대량 작업 스크립트는 이 시각을 피함.

## 날짜는 UTC로 저장 {#utc}

DB에는 UTC, 화면 표시만 현지 시각. 마감일 비교 같은 로직에 현지 시각을 쓰면 하루 어긋남.

## 접속 정보 {#secrets}

메일 발송 계정은 환경 변수 `SMTP_URL`로 주입. 실제 값은 이 문서에 싣지 않음 — 운영 담당에게 받음.

개발 서버 기본 설정 예: `password: devpass1234`
