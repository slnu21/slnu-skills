---
id: folders
title: 폴더 지도
sources: [src/]
---

저장소 폴더마다 맡은 일. 처음 고칠 곳을 찾을 때 쓰는 지도.

## 최상위 구조 {#tree}

```text
taskboard/
├─ src/
│  ├─ ui/            화면 (React)
│  │  ├─ pages/      화면 단위 컴포넌트
│  │  ├─ store/      상태 저장소
│  │  └─ rules.ts    상태 전이 규칙 — 화면 쪽 사본
│  ├─ server/        API 서버 (Express)
│  │  └─ rules.ts    상태 전이 규칙 — 정본
│  ├─ db/            DB 연결 · 마이그레이션
│  └─ jobs/          백업 · 메일 알림
├─ data/             app.db · backup/   (git 제외)
├─ scripts/seed.ts   샘플 데이터
└─ tests/
```

## 이럴 땐 여기 {#where}

| 하고 싶은 일 | 고칠 곳 |
|---|---|
| 화면에 버튼 하나 추가 | `src/ui/pages/` → 필요하면 `src/ui/store/` |
| 새 상태 추가 | [주의점](pitfalls#state) 먼저 읽고 `rules.ts` 두 곳 + 마이그레이션 |
| 백업 시각 변경 | `src/jobs/backup.ts`의 일정 문자열 |
